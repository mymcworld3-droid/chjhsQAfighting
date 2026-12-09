#!/usr/bin/env node
'use strict';
// Phase 5.5: matched combat and account growth. No production balance mutation.
const assert=require('node:assert/strict'),fs=require('node:fs');
const M=require('../public/cultivation/manual-rules.js');
const R=require('../public/cultivation/tactical-rules.js');
const A=require('../public/cultivation/answer-cultivation-bonus.js');
const API=require('../tactical-combat-api.cjs').__test;
const {runBattle}=require('./accept-new-weapon-balance.cjs');
const tiers=['煉氣','築基','金丹'],weights=[100,125,160];
const round=n=>Math.round(n*10000)/10000;
const factor=id=>weights[tiers.indexOf(M.BY_BOOK[id].tierRealm)]/100;
const weighted=raw=>Math.round(Object.entries(M.normalize(raw).books).reduce((n,[id,b])=>n+M.levelForExp(b.exp)*factor(id),0));
const S=id=>M.BY_SKILL[id];
const hit=(id,key='power')=>S(id)[key];
const cycle=(name,ids,power,extra=0,notes='')=>{
 const stamina=ids.reduce((n,id)=>n+S(id).cost,extra);
 return {name,skills:ids,power:round(power),stamina,efficiency:round(power/stamina),notes};
};
// Conditions are explicit analytical fixtures, not measured combat or promises
// of full hits. Setup and travel count even if they do zero damage.
function profiles(){
 const rows={
 'sword-wind':[cycle('突進橫斬',['wind-step'],hit('wind-step')),cycle('遠線破擊',['wind-thousand'],hit('wind-thousand'))],
 'body-rock':[cycle('突進震拳',['rock-quake'],hit('rock-quake')),cycle('崩山拳',['rock-break'],hit('rock-break'))],
 'sword-flight':[cycle('召喚＋回擊',['flight-summon','flight-summon'],hit('flight-summon'),0,'首次召喚零傷害'),cycle('召喚＋回擊＋兩格移劍',['flight-summon','flight-summon'],hit('flight-summon')+hit('flight-summon','movePower'),1,'兩次路徑均命中'),cycle('遠線破擊',['flight-break'],hit('flight-break'))],
 'sword-sky':[cycle('交叉中心',['sky-cloud'],hit('sky-cloud','centerPower')),cycle('八方中心',['sky-sever'],hit('sky-sever','centerPower'))],
 'body-tiger':[cycle('踏步連拳',['tiger-step'],hit('tiger-step')),cycle('翻摔',['tiger-throw'],hit('tiger-throw')),cycle('翻摔落點受阻',['tiger-throw'],hit('tiger-throw','collisionPower'))],
 'body-dragon':[cycle('四步連推兩段',['dragon-guard'],2*hit('dragon-guard')),cycle('四步全中',['dragon-guard'],4*hit('dragon-guard')),cycle('蓄勢後六次直拳',['dragon-roar'],6*hit('dragon-strike'),6*Math.ceil(S('dragon-strike').cost/2),'理想兩回合各三擊；蓄勢成本全計')],
 'sword-prism':[cycle('初段＋法線反射',['prism-reflect'],Math.min(S('prism-reflect').maxTargetPower,S('prism-reflect').powers.initial+S('prism-reflect').powers.reflected)),cycle('漫射單體上限',['prism-scatter'],S('prism-scatter').maxTargetPower)],
 'body-bell':[cycle('震鐘',['bell-shock'],hit('bell-shock')),cycle('回響兩層',['bell-echo'],S('bell-echo').powers.first+S('bell-echo').powers.second),cycle('回響四層',['bell-echo'],Object.values(S('bell-echo').powers).reduce((n,v)=>n+v,0),0,'非固定目標且每次擊退後仍命中')],
 'sword-weave':[cycle('刻界兩次＋牽絲',['weave-mark','weave-mark','weave-thread'],2*hit('weave-mark')+hit('weave-thread')),cycle('刻界兩次＋兩痕織界',['weave-mark','weave-mark','weave-domain'],2*hit('weave-mark')+S('weave-domain').powers.two),cycle('刻界三次＋三角織界',['weave-mark','weave-mark','weave-mark','weave-domain'],3*hit('weave-mark')+S('weave-domain').powers.polygon)],
 'body-mirror':[cycle('召影＋本體與蜃影拳',['mirror-summon','mirror-strike'],hit('mirror-summon')+hit('mirror-strike')*1.3),cycle('召影＋虛實互換',['mirror-summon','mirror-swap'],hit('mirror-summon')+S('mirror-swap').maxTargetPower,0,'三段全中')],
 'sword-time':[cycle('刻時＋昔影',['time-slash','time-double'],hit('time-slash')+2*hit('time-double')),cycle('兩次刻時＋三世',['time-slash','time-slash','time-union'],2*hit('time-slash')+3*hit('time-union'),1,'兩次布置均命中，額外走一格')],
 'body-gravity':[cycle('兩波＋中距墜擊',['gravity-core','gravity-crash'],2*hit('gravity-core')+S('gravity-crash').powers.middle),cycle('五波＋近距墜擊',['gravity-core','gravity-crash'],5*hit('gravity-core')+S('gravity-crash').powers.near,0,'理想五波皆中')]
 };
 return M.BOOKS.filter(b=>b.school!=='bow').map(b=>{
  const skill=M.skillAtLevel(b.skills[0],1,0),base=skill.power/skill.cost;
  const advanced=b.skills.slice(1).map(s=>({id:s.id,kind:s.kind,cost:s.cost,power:s.power,powers:s.powers,centerPower:s.centerPower,collisionPower:s.collisionPower,movePower:s.movePower,maxTargetPower:s.maxTargetPower,hits:s.hits,steps:s.steps}));
  return {id:b.id,name:b.name,tier:b.tierRealm,school:b.school,base:round(base),target:round((b.school==='sword'?.6:.65)*factor(b.id)),advanced,cycles:rows[b.id]};
 });
}
// Fixed workload of verified-equipment ledgers, not simulated real-time battle.
// Each room has 3 source kills (one alternating source) and one successful
// clear, no gold, no drops, no other progression or player data writes.
function longGrowth(){
 const legacyBooks=M.BOOKS.filter(b=>b.school!=='bow');
 let raw=M.weaponize({books:Object.fromEntries(legacyBooks.map(b=>[b.id,{exp:0}])),weaponIds:[null,null]});
 let bonusState=null,answerCultivation=0,answers=0,rows=[];
 const realms=M.REALMS.map(r=>r.stage);
 for(let room=1;room<=720;room++){
  const stage=realms[Math.min(realms.length-1,Math.floor((room-1)/80))];
  const ordered=legacyBooks.filter(b=>M.levelForExp(raw.books[b.id].exp)<M.MAX_LEVEL);
  const pair=[...ordered,...legacyBooks.filter(b=>!ordered.includes(b))].slice(0,2).map(b=>b.id);
  raw=M.weaponize({...raw,weaponIds:pair});
  const exp={};
  for(let k=0;k<3;k++)for(const [id,n] of Object.entries(M.killExpAwards(stage,pair,pair[k%2])))exp[id]=(exp[id]||0)+n;
  for(const id of pair)exp[id]=(exp[id]||0)+2*M.expForBeast(stage);
  const s={manualExp:{u:exp}};
  raw=M.weaponize(API.applyManualKills(s,'u',raw).state);
  const replay=API.applyManualKills(s,'u',raw);
  assert.equal(replay.changed,false,'duplicate ledger');
  assert.deepEqual(replay.state,raw);
  for(let k=0;k<8;k++){
   const a=A.award(bonusState,2,k%4!==3,A.maxedWeapons(raw,M));
   bonusState=a.state;answerCultivation+=a.gain;answers++;
  }
  if([1,20,40,80,160,240,320,400,480,560,640,720].includes(room)){
   const current=M.manualAttackBonus(raw),proposed=weighted(raw);
   rows.push({room,stage,answers,answerCultivation,maxed:A.maxedWeapons(raw,M),current,proposed,attackCurrent:200+current,attackProposed:200+proposed});
  }
 }
 assert.equal(rows.at(-1).current,0);
 assert.equal(rows.at(-1).proposed,308);
 return {rows,assumptions:'all weapons owned at start, 3 kills and one clear per room; rotate unfinished pair, 8 answers per room (75% correct), base reward 2, no realm gate in this ledger sensitivity'};
}
function runShard(shard){
 assert.equal(M.BOOKS.length,12);assert(shard>=0&&shard<12&&Number.isInteger(shard));
 const book=M.BOOKS[shard],profile=profiles().find(p=>p.id===book.id),rows=[];
 for(const masteryLevel of [1,5,10])for(const scenario of [{mode:'trial',stage:5},{mode:'trial',stage:10},{mode:'trial',stage:20},{mode:'dungeon',difficulty:0,stage:5},{mode:'dungeon',difficulty:2,stage:20}]){
  for(const [seed,accuracy] of [['realm-a',.7],['realm-b',.9]]){
   const row=runBattle([book],scenario,{seed,accuracy},1,0,{masteryLevel,flightPolicy:true});
   assert(Number.isFinite(row.enemyHpDamage)&&row.staminaSpent>=0);
   rows.push(row);
  }
 }
 // Same base enemy attack, no stat mutation, isolate permanent attack difference.
 const late=[];
 for(const attack of [440,508])for(const scenario of [{mode:'trial',stage:150},{mode:'dungeon',difficulty:5,stage:110}]){
  const row=runBattle([book],scenario,{seed:'realm-late',accuracy:.7},5,5,{masteryLevel:20,flightPolicy:true,attack,enemyScaleAttack:200,maxHp:1700});
  late.push(row);
 }
 const single=[];
 for(const masteryLevel of [1,5,10])for(const terrain of ['open','wall'])for(const [seed,accuracy] of [['realm-a',.7],['realm-b',.9]]){
  const row=runBattle([book],{mode:'single-target',terrain},{seed,accuracy},1,0,{masteryLevel,flightPolicy:true});
  assert(row.enemyHpDamage<=2400&&row.initialEnemyHp===2400);
  single.push(row);
 }
 return {schema:2,shard,profile,rows,late,single,longGrowth:shard===0?longGrowth():null};
}
function aggregate(shards){
 assert.equal(shards.length,12);assert.equal(new Set(shards.map(s=>s.shard)).size,12);
 const rows=shards.flatMap(s=>s.rows),late=shards.flatMap(s=>s.late),single=shards.flatMap(s=>s.single);
 assert.equal(single.length,144);
 assert.equal(rows.length,360);assert.equal(late.length,48);
 function group(xs){
  const wins=xs.filter(x=>x.outcome==='win'),spent=xs.reduce((n,x)=>n+x.staminaSpent,0);
  return {battles:xs.length,wins:wins.length,answers:xs.reduce((n,x)=>n+x.answers,0),stamina:spent,damage:xs.reduce((n,x)=>n+x.enemyHpDamage,0),
    damagePerStamina:spent?round(xs.reduce((n,x)=>n+x.enemyHpDamage,0)/spent):null,
    setupSpent:xs.reduce((n,x)=>n+x.setupSpent,0),movementSpent:xs.reduce((n,x)=>n+x.movementSpent,0),
    winAnswerMean:wins.length?round(wins.reduce((n,x)=>n+x.answers,0)/wins.length):null};
 }
 const profiles=shards.map(s=>s.profile);
 const byTier={};
 for(const school of ['sword','body'])for(const masteryLevel of [1,5,10])for(const tier of tiers){
  const ids=profiles.filter(p=>p.school===school&&p.tier===tier).map(p=>p.id);
  byTier[[school,masteryLevel,tier].join(':')]=group(rows.filter(r=>ids.includes(r.weaponIds[0])&&r.masteryLevel===masteryLevel));
 }
 const singleByTier={},singleByWeapon={},byWeaponMastery={};
 for(const p of profiles){
  singleByWeapon[p.id]=group(single.filter(r=>r.weaponIds[0]===p.id));
  for(const masteryLevel of [1,5,10]){
   byWeaponMastery[p.id+':'+masteryLevel]=group(rows.filter(r=>r.weaponIds[0]===p.id&&r.masteryLevel===masteryLevel));
  }
 }
 for(const school of ['sword','body'])for(const masteryLevel of [1,5,10])for(const tier of tiers){
  const ids=profiles.filter(p=>p.school===school&&p.tier===tier).map(p=>p.id);
  singleByTier[[school,masteryLevel,tier].join(':')]=group(single.filter(r=>ids.includes(r.weaponIds[0])&&r.masteryLevel===masteryLevel));
 }
 const actionStatsByWeapon=Object.fromEntries(profiles.map(p=>{
  const totals={};
  for(const r of rows.filter(r=>r.weaponIds[0]===p.id))for(const [id,v] of Object.entries(r.actionStats)){
   const t=totals[id]||={casts:0,damage:0,stamina:0,hitActions:0};
   for(const k of Object.keys(t))t[k]+=v[k];
  }
  return [p.id,totals];
 }));
 return {schema:2,profiles,byTier,singleByTier,singleByWeapon,byWeaponMastery,actionStatsByWeapon,singleOverall:group(single),byWeapon:Object.fromEntries(profiles.map(p=>[p.id,group(rows.filter(r=>r.weaponIds[0]===p.id))])),
   late:{current:group(late.filter(r=>r.attack===440)),proposed:group(late.filter(r=>r.attack===508))},
   longGrowth:shards.find(s=>s.longGrowth).longGrowth,overall:group(rows)};
}
if(require.main===module){
 const [mode='0',dest='/tmp/realm-balance.json']=process.argv.slice(2);
 if(mode==='summary'){
  const path=require('node:path'),dir=dest;
  const shards=fs.readdirSync(dir,{recursive:true}).filter(p=>/^realm-balance-\d+\.json$/.test(path.basename(p))).map(p=>JSON.parse(fs.readFileSync(path.join(dir,p),'utf8')));
  const report=aggregate(shards);fs.writeFileSync('/tmp/realm-balance-summary.json',JSON.stringify(report,null,2)+'\n');console.log('REALM_SUMMARY '+JSON.stringify(report));
 }else{
  const result=runShard(Number(mode));fs.writeFileSync(dest,JSON.stringify(result,null,2)+'\n');console.log('REALM_SHARD '+JSON.stringify({...result,single:result.single.map(r=>({weaponIds:r.weaponIds,masteryLevel:r.masteryLevel,terrain:r.terrain,outcome:r.outcome,damagePerStamina:r.damagePerStamina})),rows:result.rows.map(r=>({weaponIds:r.weaponIds,masteryLevel:r.masteryLevel,stage:r.stage,mode:r.mode,outcome:r.outcome,damagePerStamina:r.damagePerStamina,answers:r.answers})),late:result.late.map(r=>({attack:r.attack,mode:r.mode,outcome:r.outcome,answers:r.answers,damagePerStamina:r.damagePerStamina}))}));
 }
}
module.exports={profiles,weighted,longGrowth,aggregate,runShard};
