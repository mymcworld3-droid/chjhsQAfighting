'use strict';
// Bounded projections only. All source rows originate in server-owned documents.
const Manuals=require('./public/cultivation/manual-rules.js');
const num=v=>Number.isFinite(v)&&v>=0?v:0;
const pct=(n,d)=>d?Math.round(n/d*1000)/10:null;
const avg=(n,d)=>d?Math.round(n/d*10)/10:null;
const known=(v,max=100)=>typeof v==='string'&&v.length<=max?v:null;
const integer=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const modeLabel={trial:'問道試煉',weaponDungeon:'武器副本',dungeon:'多人副本',sparring:'玩家切磋',duel:'戰棋鬥法',enlightenment:'悟道試煉',meditation:'閉關',tower:'試煉之塔',immortal:'化身問鼎'};
const getWeapon=(id,level,stars)=>Manuals.BY_BOOK[id]?{id,level:integer(level),stars:integer(stars)}:null;
function tacticalSummary(s,a){
  const t=s.analyticsCombat;if(t?.version!==1||!Number.isSafeInteger(t.startedAtMs)||s.updatedAtMs<t.startedAtMs||s.demonDomain)return null;
  const p=t.players?.[a.uid]||{};
  const weapons=[...new Set((a.manualWeaponIds||[]).filter(id=>Manuals.BY_BOOK[id]))].slice(0,2).map(id=>{
    const skill=(a.manualSkills||[]).find(sk=>Manuals.BY_SKILL[sk]?.manualId===id);
    return getWeapon(id,skill?a.manualSkillLevels?.[skill]||1:null,a.manualRefinements?.[id]||0);
  });
  return {version:1,realm:Manuals.realmForScore(a.trainingAccessScore).name,stage:integer(s.trial?.stage),dungeon:known(s.weaponDungeon?.id),difficulty:integer(s.weaponDungeon?.difficulty),
    variant:known(s.trial?.mode),durationMs:s.updatedAtMs-t.startedAtMs,retry:s.weaponDungeon?null:s.mode==='pve'?!!t.retry:null,
    reason:known(s.finishReason),weapons,skills:Object.values(p.skills||{}).slice(0,48),skillCoverage:true,partial:!!p.partial,
    damage:num(p.damage),taken:num(p.taken),stamina:num(p.stamina),deathCause:known(p.deathCause),enemies:p.enemies||{}};
}
function sparringSummary(match,e){
  const p=match.powerSnapshots.find(x=>x.uid===e.ownerUid),peer=match.powerSnapshots.find(x=>x.uid!==e.ownerUid);
  const board=match.quiz?.board,actor=board?.actors?.find(a=>a.uid===e.ownerUid),tracked=actor?tacticalSummary(board,actor):null;
  const rt=match.realtime?.phase==='finished'?match.realtime:null;
  const realtimeCasts={};let rtCost=0;
  for(const event of rt?.events||[]){if(event.uid!==e.ownerUid)continue;if(['attack-intent','move'].includes(event.type))rtCost+=num(event.cost);if(event.type!=='attack-intent')continue;const sk=Manuals.BY_SKILL[event.skillId];if(sk)realtimeCasts[sk.id]=(realtimeCasts[sk.id]||0)+1;}
  return {version:1,...(tracked||{}),...(rt?{realtimeCasts,stamina:rtCost}:{}),realm:known(p?.realm),durationMs:e.durationMs,powerMode:e.powerMode,battleMode:e.battleMode,map:known(e.mapId),
    weapons:(p?.weapons||[]).filter(Boolean).map(w=>getWeapon(w.id,w.effectiveLevel,w.effectiveStars)).filter(Boolean),
    skillCoverage:!!tracked,attackRatio:p&&peer?Math.max(p.attack,peer.attack)/Math.max(1,Math.min(p.attack,peer.attack)):null,
    hpRatio:p&&peer?Math.max(p.maxHp,peer.maxHp)/Math.max(1,Math.min(p.maxHp,peer.maxHp)):null,
    reason:known(match.result?.reason)};
}
function report({accounts=[],manuals=[],days=[],events=[],from,to,truncated=false,filters={}}){
  const active=new Set(days.map(d=>d.uid).filter(Boolean));
  const accepted=events.filter(e=>['verified_answer','verified_battle','verified_exit','battle_completed','dungeon_started','dungeon_exit'].includes(e.type)&&modeLabel[e.mode]&&e.uid);
  for(const e of accepted)active.add(e.uid);
  const modes=Object.entries(modeLabel).map(([key,label])=>{
    const all=accepted.filter(e=>e.mode===key),participants=new Set(all.map(e=>e.uid)).size;
    const settled=all.filter(e=>['verified_battle','battle_completed'].includes(e.type)),exits=all.filter(e=>['verified_exit','dungeon_exit'].includes(e.type));
    return {key,label,participants,rate:pct(participants,active.size),answers:all.filter(e=>e.type==='verified_answer').length,battles:settled.length,wins:settled.filter(e=>e.outcome==='win').length,losses:settled.filter(e=>e.outcome==='loss').length,exits:exits.length,starts:all.filter(e=>e.type==='dungeon_started').length};
  });
  const ids=new Set(accounts),inventory=Object.create(null),ownedAccounts=new Set();
  for(const row of manuals){if(!ids.has(row.uid))continue;ownedAccounts.add(row.uid);
    const m=Manuals.weaponize(row.raw);for(const id of Object.keys(m.books)){if(!Manuals.BY_BOOK[id])continue;const w=inventory[id]||=( {owned:0,equipped:0} );w.owned++;if(m.weaponIds.includes(id))w.equipped++;}}
  const battles=accepted.filter(e=>['verified_battle','verified_exit','battle_completed','dungeon_exit'].includes(e.type)&&e.balance?.version===1);
  const allowed=['mode','realm','difficulty','stage','dungeon','powerMode','level','stars'];
  const f=Object.fromEntries(allowed.filter(k=>filters[k]!==undefined&&filters[k]!==null&&filters[k]!=='').map(k=>[k,String(filters[k]).slice(0,100)]));
  const options=Object.fromEntries(allowed.map(k=>[k,[...new Set(battles.flatMap(e=>{
    if(k==='level'||k==='stars')return [...(e.balance.weapons||[]),...(e.balance.skills||[])].map(w=>w[k]).filter(v=>v!=null).map(String);
    const v=k==='mode'?e.mode:e.balance[k];return v==null?[]:[String(v)];
  }))].sort((a,b)=>a.localeCompare(b,'zh-TW',{numeric:true}))]));
  const dimMatch=(b,w)=>['level','stars'].every(k=>!f[k]||String(w[k])===f[k]);
  const selected=battles.filter(e=>allowed.filter(k=>!['level','stars'].includes(k)).every(k=>!f[k]||String(k==='mode'?e.mode:e.balance[k])===f[k])&&
    (!f.level&&!f.stars||[...(e.balance.weapons||[]),...(e.balance.skills||[])].some(w=>dimMatch(e.balance,w))));
  const realtimeCasts=Object.create(null);const weapons=Object.create(null),skills=Object.create(null),groups=Object.create(null),enemies=Object.create(null),causes=Object.create(null),pairs=Object.create(null);
  for(const e of selected){
    const b=e.balance,win=e.outcome==='win',exit=['verified_exit','dungeon_exit'].includes(e.type),loss=e.outcome==='loss';
    const k=JSON.stringify([e.mode,b.dungeon??null,b.difficulty??null,b.stage??null,b.variant??null,b.powerMode??null,b.battleMode??null]);
    const g=groups[k]||=( {mode:e.mode,dungeon:b.dungeon??null,difficulty:b.difficulty??null,stage:b.stage??null,variant:b.variant??null,powerMode:b.powerMode??null,battleMode:b.battleMode??null,attempts:0,wins:0,losses:0,draws:0,exits:0,clearMs:0,clearTimed:0,retries:0,retryObserved:0,stamina:0,staminaObserved:0} );
    g.attempts++;g.wins+=Number(win);g.losses+=Number(loss);g.draws+=Number(e.outcome==='draw');g.exits+=Number(exit);
    if(win&&Number.isFinite(b.durationMs)&&b.durationMs>=0){g.clearMs+=b.durationMs;g.clearTimed++;}if(typeof b.retry==='boolean'){g.retryObserved++;g.retries+=Number(b.retry);}
    if(Number.isFinite(b.stamina)){g.stamina+=b.stamina;g.staminaObserved++;}
    for(const [id,casts] of Object.entries(b.realtimeCasts||{})){if(Manuals.BY_SKILL[id]&&!f.level&&!f.stars)realtimeCasts[id]=(realtimeCasts[id]||0)+num(casts);}
    const equipped=new Set(),used=new Set();
    for(const w of b.weapons||[]){if(!Manuals.BY_BOOK[w.id]||!dimMatch(b,w)||equipped.has(w.id))continue;equipped.add(w.id);
      const r=weapons[w.id]||=( {equippedBattles:0,settled:0,wins:0,usedBattles:0} );
      r.equippedBattles++;if(!exit){r.settled++;r.wins+=Number(win);}
    }
    for(const sk of b.skills||[]){if(!Manuals.BY_SKILL[sk.id]||!dimMatch(b,sk))continue;
      const r=skills[sk.id]||=( {casts:0,damagingCasts:0,hits:0,damage:0,absorbed:0,stamina:0} );
      for(const key of Object.keys(r))r[key]+=num(sk[key]);
      if(sk.casts>0)used.add(sk.weapon);
    }
    for(const id of used){if(!Manuals.BY_BOOK[id])continue;const r=weapons[id]||=( {equippedBattles:0,settled:0,wins:0,usedBattles:0} );r.usedBattles++;}
    for(const [id,enemy] of Object.entries(b.enemies||{})){
      if(!/^\d{1,4}$/.test(id))continue;const r=enemies[id]||=( {damage:0,hits:0,deaths:0} );
      for(const key of Object.keys(r))r[key]+=num(enemy[key]);
    }
    if(b.deathCause)causes[b.deathCause]=(causes[b.deathCause]||0)+1;
    if(e.mode==='sparring'&&Number.isFinite(b.attackRatio)&&Number.isFinite(b.hpRatio)){
      const k=b.powerMode+':'+b.battleMode;const r=pairs[k]||=( {powerMode:b.powerMode,battleMode:b.battleMode,participants:0,attackRatio:0,hpRatio:0,largeGap:0,draws:0} );
      r.participants++;r.attackRatio+=b.attackRatio;r.hpRatio+=b.hpRatio;r.largeGap+=Number(Math.max(b.attackRatio,b.hpRatio)>=1.5);r.draws+=Number(e.outcome==='draw');
    }
  }
  const weaponRows=[...new Set([...Object.keys(inventory),...Object.keys(weapons)])].filter(id=>Manuals.BY_BOOK[id]).map(id=>{
    const i=inventory[id]||{owned:0,equipped:0},w=weapons[id]||{equippedBattles:0,settled:0,wins:0,usedBattles:0};
    return {id,name:Manuals.BY_BOOK[id].name,...i,...w,ownershipRate:pct(i.owned,ids.size),equipRate:pct(i.equipped,i.owned),winRate:pct(w.wins,w.settled),
      useRate:pct(w.usedBattles,selected.filter(e=>e.balance.skillCoverage).length),sampleWarning:w.settled<30};
  });
  return {from,to,truncated,active:active.size,modes,filters:f,options,accounts:ids.size,inventoryAccounts:ownedAccounts.size,
    coverage:{enriched:battles.length,selected:selected.length,skills:selected.filter(e=>e.balance.skillCoverage).length,partial:selected.filter(e=>e.balance.partial).length},
    realtimeCasts:Object.entries(realtimeCasts).map(([id,casts])=>({id,name:Manuals.BY_SKILL[id].name,casts})).sort((a,b)=>b.casts-a.casts),
    weapons:weaponRows,skills:Object.entries(skills).map(([id,r])=>({id,name:Manuals.BY_SKILL[id].name,...r,damageCastRate:pct(r.damagingCasts,r.casts),damagePerCast:avg(r.damage,r.casts)})).sort((a,b)=>b.casts-a.casts),
    stages:Object.values(groups).map(g=>({...g,clearRate:pct(g.wins,g.attempts),lossRate:pct(g.losses,g.attempts),exitRate:pct(g.exits,g.attempts),clearSeconds:avg(g.clearMs/1000,g.clearTimed),meanStamina:avg(g.stamina,g.staminaObserved)})).sort((a,b)=>b.attempts-a.attempts).slice(0,100),
    enemies:Object.entries(enemies).map(([id,r])=>({id,...r,damagePerHit:avg(r.damage,r.hits)})).sort((a,b)=>b.damage-a.damage),causes:Object.entries(causes).map(([cause,count])=>({cause,count})),
    pairs:Object.values(pairs).map(r=>({...r,meanAttackRatio:avg(r.attackRatio,r.participants),meanHpRatio:avg(r.hpRatio,r.participants),gapRate:pct(r.largeGap,r.participants),drawRate:pct(r.draws,r.participants)}))};
}
module.exports={tacticalSummary,sparringSummary,report};
