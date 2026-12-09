'use strict';
// B11: independent clock and event timeline, no quiz/turn or combat executor.
// Only trusted server code can create/advance it. No per-second writes.
const S=require('./sparring-contract.cjs');
const Power=require('./sparring-power-snapshot.cjs');
const Rules=require('./public/cultivation/tactical-rules.js');
const Combat=require('./sparring-realtime-combat.cjs');
const Bow=require('./public/cultivation/bow-weapon-rules.js');
const {durationMs:DURATION_MS,regenMs:REGEN_MS,maxStamina:MAX_STAMINA}=S.RULES.realtime;
const VERSION=1, STAMINA_VERSION=1, MOVEMENT_VERSION=1;
const MOVE_COST=S.RULES.realtime.moveCost, MAX_MOVES=2*(MAX_STAMINA+Math.floor((DURATION_MS-1)/REGEN_MS));
const ATTACK_WINDOW_MS=100,MAX_EVENTS=5*MAX_MOVES+2;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const safeTime=n=>Number.isSafeInteger(n)&&n>=0;
const clone=x=>JSON.parse(JSON.stringify(x));
function snapshots(match){
  if(match?.mode!==S.MODE||match.rulesVersion!==S.VERSION||match.settings?.battleMode!=='realtime'||
    match.powerSnapshotVersion!==Power.VERSION||!Array.isArray(match.teams)||match.teams.length!==2||
    !Array.isArray(match.powerSnapshots)||match.powerSnapshots.length!==2||
    match.teams.some((t,i)=>t.team!==i||typeof t.uid!=='string'||!t.uid||match.powerSnapshots[i]?.uid!==t.uid||
      match.powerSnapshots[i]?.team!==i||match.powerSnapshots[i].actor?.uid!==t.uid||
      !Number.isSafeInteger(match.powerSnapshots[i].maxHp)||match.powerSnapshots[i].maxHp<1)||
    new Set(match.teams.map(t=>t.uid)).size!==2||match.quiz!=null)fail('即時切磋戰力或模式無效');
  return match.powerSnapshots;
}
function initial(match,now){
  const power=snapshots(match);
  if(match.status!=='pending'||match.realtime!=null||!safeTime(now)||now!==match.createdAtMs||
    !safeTime(now+DURATION_MS)||!safeTime(match.expiresAtMs)||match.expiresAtMs<=now+DURATION_MS)
    fail('房間剩餘有效期限不足，請重新建立即時切磋房間');
  const layout=geometry(match);
  return {version:VERSION,mode:'realtime',matchId:match.id,phase:'active',
    startedAtMs:now,deadlineMs:now+DURATION_MS,durationMs:DURATION_MS,
    movementVersion:MOVEMENT_VERSION,staminaVersion:STAMINA_VERSION,sequence:1,events:[{sequence:1,type:'start',atMs:now}],
    actors:power.map((p,i)=>({...layout.spawn[i],positionRevision:0,uid:p.uid,team:p.team,name:p.name,realm:p.realm,maxHp:p.maxHp,hp:p.maxHp,shield:0,
      stamina:S.RULES.realtime.initialStamina,staminaTickMs:now,attack:p.attack}))};
}
function validate(match){
  const power=snapshots(match),s=match.realtime;
  if(!s||s.version!==VERSION||s.mode!=='realtime'||s.matchId!==match.id||
    !['active','finished','cancelled'].includes(s.phase)||match.status!==s.phase||
    !safeTime(s.startedAtMs)||s.startedAtMs!==match.createdAtMs||
    !safeTime(s.deadlineMs)||s.deadlineMs!==s.startedAtMs+DURATION_MS||s.durationMs!==DURATION_MS||
    !safeTime(match.expiresAtMs)||match.expiresAtMs<=s.deadlineMs||
    !Array.isArray(s.actors)||s.actors.length!==2||
    s.actors.some((a,i)=>a.uid!==power[i].uid||a.team!==i||a.maxHp!==power[i].maxHp||
      a.attack!==power[i].attack||!Number.isSafeInteger(a.hp)||a.hp<0||a.hp>a.maxHp||
      !Number.isSafeInteger(a.shield)||a.shield<0||a.shield>a.maxHp||
      !Number.isInteger(a.stamina)||a.stamina<0||a.stamina>MAX_STAMINA)||
    !Array.isArray(s.events)||s.sequence!==s.events.length||s.sequence<1||s.sequence>MAX_EVENTS||
    s.events.some((e,i)=>!e||e.sequence!==i+1||!safeTime(e.atMs)||e.atMs<s.startedAtMs||e.atMs>s.deadlineMs||
      (i>0&&e.atMs<s.events[i-1].atMs)||(i===0&&(e.type!=='start'||e.atMs!==s.startedAtMs)))||
    (s.phase==='finished'&&(!safeTime(s.finishedAtMs)||s.finishedAtMs!==s.events.at(-1)?.atMs||
      (s.events.at(-1)?.type==='deadline'?s.finishedAtMs!==s.deadlineMs:
      s.events.at(-1)?.type!=='ko'||s.finishedAtMs>=s.deadlineMs||!s.actors.some(a=>a.hp===0))))||
    (s.phase==='cancelled'&&(s.events.at(-1)?.type!=='cancel'||s.cancelledAtMs!==s.events.at(-1)?.atMs||s.cancelledAtMs>=s.deadlineMs)))
    fail('即時切磋時間軸資料無效');
  if(s.phase==='active'&&s.actors.some(a=>a.hp===0))fail('即時切磋生命狀態無效');
  validateStamina(s);validateMovement(match,s);
  return s;
}
// B13: derive the exact existing legal PvP geometry, without its turn
// lifecycle, attack executor, quiz data or account rewards.
function geometry(match){
  if(!S.MAP_IDS.includes(match.settings?.mapId))fail('即時切磋地圖無效');
  const b=Rules.create({id:match.id,mode:'pvp',map:match.settings.mapId,
    players:match.powerSnapshots.map(p=>p.actor),now:match.createdAtMs,simultaneous:true});
  return {map:b.map,width:b.width,height:b.height,terrain:b.terrain,blocks:clone(b.blocks),
    spawn:b.actors.map(a=>({x:a.x,y:a.y}))};
}
const point=a=>({x:a.x,y:a.y});
const equalPoint=(a,b)=>a?.x===b?.x&&a?.y===b?.y;
function positions(match,s){
  const g=geometry(match);
  return {g,actors:s.actors.map((a,i)=>({...a,...(s.movementVersion===undefined?{...g.spawn[i],positionRevision:0}:{})}))};
}
function validateMovement(match,s){
  const {g,actors}=positions(match,s);
  if(s.movementVersion!==undefined&&s.movementVersion!==MOVEMENT_VERSION)fail('即時切磋移動版本無效');
  if(s.movementVersion===undefined&&s.actors.some(a=>a.x!==undefined||a.y!==undefined||a.positionRevision!==undefined))fail('即時切磋位置版本無效');
  const pos=g.spawn.map((p,i)=>({...p,uid:actors[i].uid,hp:1,positionRevision:0}));
  const end=s.phase==='active'?s.events.length:s.events.length-1;
  if(end<1||end-1>MAX_EVENTS-2)fail('即時切磋事件數量無效');
  let pending=[],lastVitals=null,focus=new Map();
  for(let i=1;i<end;i++){
    const e=s.events[i],a=pos.find(p=>p.uid===e.uid);
    if(e.type==='attack-intent'){
      if(!a||e.atMs>=s.deadlineMs||e.positionRevision!==a.positionRevision||!Rules.inside(g,e.target)||
        !Number.isInteger(e.cost)||e.cost<1||e.cost>MAX_STAMINA||
        (e.skillId!=='sword-move'&&e.cost!==(()=>{const sk=Combat.skill(match,e.uid,e.skillId);return (focus.get(e.uid)||0)>e.atMs&&sk.school==='body'&&sk.kind!=='fist-focus'?Math.ceil(sk.cost/2):sk.cost;})())||
        (e.skillId==='sword-move'&&Combat.skill(match,e.uid,e.skillId).kind!=='sword-move')||pending.length>=2||pending.some(q=>q.uid===e.uid))fail('即時切磋攻擊事件無效');
      pending.push(e);continue;
    }
    if(e.type==='attack-resolve'||e.type==='core-tick'||e.type==='bow-reaction'){
      if((e.type==='attack-resolve'?!pending.length:pending.length!==0||e.atMs>=s.deadlineMs)||!Array.isArray(e.intents)||!Array.isArray(e.changes)||e.changes.length!==2||
        JSON.stringify(e.intents)!==JSON.stringify(pending.map(q=>q.sequence))||
        e.changes.some((v,i)=>v.uid!==pos[i].uid||!Rules.inside(g,v)||Rules.blocked(g,v)||
          v.positionRevision!==pos[i].positionRevision+(equalPoint(v,pos[i])?0:1)||
          !Number.isSafeInteger(v.hp)||v.hp<0||v.hp>actors[i].maxHp||!Number.isSafeInteger(v.shield)||v.shield<0||v.shield>actors[i].maxHp)||
        (e.changes.every(v=>v.hp>0)&&equalPoint(e.changes[0],e.changes[1])))fail('即時切磋攻擊結果無效');
      for(let j=0;j<2;j++)Object.assign(pos[j],point(e.changes[j]),{positionRevision:e.changes[j].positionRevision});
      for(const q of pending)if(q.skillId==='dragon-roar')focus.set(q.uid,Math.min(s.deadlineMs,q.atMs+Combat.FOCUS_MS));
      lastVitals=e.changes;pending=[];continue;
    }
    if(pending.length||s.movementVersion!==MOVEMENT_VERSION||e.type!=='move'||!a||e.atMs>=s.deadlineMs||
      !Array.isArray(e.path)||e.path.length<2||e.path.length>MAX_STAMINA+1||
      e.cost!==(e.path.length-1)*MOVE_COST+(e.bowExtraCost||0)||!Number.isInteger(e.bowExtraCost||0)||(e.bowExtraCost||0)<0||e.cost>MAX_STAMINA||!equalPoint(e.path[0],a)||
      e.positionRevision!==a.positionRevision+1)fail('即時切磋移動事件無效');
    const board={...g,actors:pos};
    const seen=new Set([Rules.key(a)]);
    for(let j=1;j<e.path.length;j++){
      const n=e.path[j];
      if(!Rules.inside(board,n)||Rules.dist(e.path[j-1],n)!==1||
        seen.has(Rules.key(n))||!Rules.canOccupy(board,a,n))fail('即時切磋移動路徑無效');
      seen.add(Rules.key(n));
    }
    Object.assign(a,point(e.path.at(-1)),{positionRevision:e.positionRevision});
  }
  if(actors.some((a,i)=>!equalPoint(a,pos[i])||a.positionRevision!==pos[i].positionRevision))fail('即時切磋位置資料無效');
  if(lastVitals&&actors.some((a,i)=>a.hp!==lastVitals[i].hp||a.shield!==lastVitals[i].shield))fail('即時切磋生命事件不一致');
  if(actors.some(a=>(a.combat?.focusUntilMs||0)!==(focus.get(a.uid)||0)))fail('即時蓄勢時間不一致');
  const q=s.pendingAttack;
  if(pending.length!==(q?1:0)||q&&(s.phase!=='active'||q.sequence!==pending[0].sequence||q.uid!==pending[0].uid||
    q.resolveAtMs!==pending[0].atMs+ATTACK_WINDOW_MS||q.resolveAtMs>=s.deadlineMs||q.effect?.pairable!==true||q.effect.cost!==pending[0].cost||
    !Array.isArray(q.effect.effects)||q.effect.effects.length!==2||q.effect.effects.some((v,i)=>v.uid!==actors[i].uid||!equalPoint(v,actors[i])||
      !Number.isSafeInteger(v.hp)||v.hp<0||v.hp>actors[i].maxHp||!Number.isSafeInteger(v.shield)||v.shield<0||v.shield>actors[i].maxHp)))fail('即時切磋待結算攻擊無效');
}
function move(match,uid,input,now){
  const s=validate(match),{g,actors}=positions(match,s);
  if(s.pendingAttack)fail('尚有待結算攻擊');
  if(!safeTime(now)||now<s.events.at(-1).atMs||now>=s.deadlineMs||s.phase!=='active')fail('即時切磋行動時間無效');
  const a=actors.find(x=>x.uid===uid);
  if(!a||a.hp<=0)fail('非有效即時切磋成員',403);
  if(a.positionRevision!==input.expectedPositionRevision)fail('位置已變更，請重新整理');
  const target={x:input.x,y:input.y},board={...g,actors,weaponObjects:s.weaponObjects};
  if(!Rules.inside(board,target)||!Rules.canOccupy(board,a,target))fail('此地格無法到達');
  const route=Rules.path(board,a,target,uid);
  if(!route||route.length<2)fail('此地格無法到達');
  const slowed=(a.combat?.bowSlowUntilMs||0)>now;
  if(slowed&&route.length>3)fail('緩速中，本次最多移動 2 格');
  if(s.bowState?.zones?.length||slowed){
    const budget=staminaAt(s,a,now).stamina;
    if((route.length-1)*MOVE_COST>budget)fail('體力不足以走到這裡');
    const effect=Combat.bowMove(match,s,actors.map(v=>({...v,...staminaAt(s,v,now)})),uid,route,now,budget);
    const next=spendStamina(match,uid,effect.cost,now);
    next.movementVersion=MOVEMENT_VERSION;next.bowState=effect.bowState;
    const moved=next.actors.find(v=>v.uid===uid);
    Object.assign(moved,point(effect.path.at(-1)),{positionRevision:a.positionRevision+1});
    append(next,'move',now,{uid,path:effect.path,cost:effect.cost,bowExtraCost:effect.cost-(effect.path.length-1)*MOVE_COST,positionRevision:moved.positionRevision});
    const extra={bowReaction:true,uid};
    return resolveAttack(next,now,effect.effects,next.weaponObjects,[],extra,[effect.visuals]);
  }
  const cost=(route.length-1)*MOVE_COST;
  if(cost>MAX_STAMINA)fail('體力不足以走到這裡');
  const next=spendStamina(match,uid,cost,now);
  next.movementVersion=MOVEMENT_VERSION;
  next.actors=next.actors.map((v,i)=>({...v,...point(actors[i]),positionRevision:actors[i].positionRevision}));
  const moved=next.actors.find(v=>v.uid===uid);
  Object.assign(moved,target,{positionRevision:a.positionRevision+1});
  append(next,'move',now,{uid,path:route,cost,positionRevision:moved.positionRevision});
  visuals(next,[{id:'move',type:'move',actor:uid,path:route,text:moved.name+'移動 '+cost+' 格',animation:{kind:'move',style:'walk',changes:[{uid,hp:moved.hp,shield:moved.shield,stamina:moved.stamina,x:moved.x,y:moved.y}]}}]);
  return next;
}
// B14: simultaneous direct attacks share the pre-damage board; spatial
// and object mutations are serialized. No turn or cooldown is introduced.
function visuals(s,events,simultaneousGroup=null){
  const prefix='rt-'+s.sequence+':';
  const rows=(events||[]).filter(e=>e&&typeof e.id==='string').map(e=>{
    const v=clone(e);v.id=prefix+v.id;
    if(v.animation){
      v.animation.actionGroup=prefix+String(e.id).split(':')[0];
      if(simultaneousGroup)v.animation.simultaneousGroup=simultaneousGroup;
    }
    if(v.animation?.weaponGroup)v.animation.weaponGroup=prefix+v.animation.weaponGroup;
    return v;
  });
  s.visualEvents=[...(s.visualEvents||[]),...rows].slice(-64);
}
function resolveAttack(s,at,effects,objects,intents,extra={},frames=[]){
  s.pendingAttack=null;s.weaponObjects=clone(objects||{});
  s.actors=s.actors.map(a=>{
    const v=effects.find(v=>v.uid===a.uid);
    return {...a,...point(v),hp:v.hp,shield:v.shield,combat:clone(v.combat||{}),
      positionRevision:a.positionRevision+(equalPoint(a,v)?0:1)};
  });
  append(s,extra.bowReaction?'bow-reaction':extra.coreId?'core-tick':'attack-resolve',at,{...extra,intents,changes:s.actors.map(a=>({uid:a.uid,...point(a),hp:a.hp,shield:a.shield,positionRevision:a.positionRevision}))});
  for(const [i,frame] of frames.entries())visuals(s,(frame||[]).map(e=>({...e,id:i+':'+e.id,animation:e.animation?{...e.animation,...(e.animation.weaponGroup?{weaponGroup:i+':'+e.animation.weaponGroup}:{})}:undefined})),frames.length>1?'rt-'+s.sequence:null);
  if(s.actors.some(a=>a.hp===0)){
    checkpoint(s,at);append(s,'ko',at);s.phase='finished';s.finishedAtMs=at;
  }
  return s;
}
function flushAttack(s,now){
  const q=s.pendingAttack;if(!q)return s;
  const at=Math.min(q.resolveAtMs,Math.max(now,s.events.at(-1).atMs));
  return resolveAttack(s,at,q.effect.effects,q.effect.objects,[q.sequence],{},[q.effect.visuals]);
}
function attack(match,uid,input,now){
  const s=validate(match),{actors}=positions(match,s);
  if(!safeTime(now)||now<s.events.at(-1).atMs||now>=s.deadlineMs||s.phase!=='active')fail('即時切磋行動時間無效');
  const a=actors.find(a=>a.uid===uid);
  if(!a||a.hp<=0)fail('非有效即時切磋成員',403);
  if(a.positionRevision!==input.expectedPositionRevision)fail('位置已變更，請重新整理');
  const sk=Combat.skill(match,uid,input.skillId),cost=Combat.costFor(match,s,actors,uid,input,now);
  const next=spendStamina(match,uid,cost,now);
  next.movementVersion=MOVEMENT_VERSION;
  next.actors=next.actors.map((v,i)=>({...v,...point(actors[i]),positionRevision:actors[i].positionRevision}));
  const before=next.actors.map(v=>({...v,stamina:v.stamina+(v.uid===uid?cost:0)}));
  const effect=Combat.simulate(match,next,before,uid,input,now);
  if(s.pendingAttack&&(!effect.pairable||s.pendingAttack.uid===uid||now>=s.pendingAttack.resolveAtMs))return {flushFirst:true};
  append(next,'attack-intent',now,{uid,skillId:sk.id,target:{x:input.x,y:input.y},...(input.first?{first:point(input.first)}:{}),cost,positionRevision:a.positionRevision});
  const event=next.events.at(-1);
  if(s.pendingAttack){
    const q=s.pendingAttack;
    const combined=next.actors.map(v=>(v.uid===uid?q.effect:effect).effects.find(x=>x.uid===v.uid));
    resolveAttack(next,now,combined,effect.objects,[q.sequence,event.sequence],{},[q.effect.visuals,effect.visuals]);
  }else if(effect.pairable&&now+ATTACK_WINDOW_MS<next.deadlineMs){
    next.pendingAttack={uid,sequence:event.sequence,resolveAtMs:now+ATTACK_WINDOW_MS,effect};
  }else {
    if(effect.bowState)next.bowState=effect.bowState;
    for(const loss of effect.staminaLoss||[]){const v=next.actors.find(a=>a.uid===loss.uid);v.stamina=Math.max(0,v.stamina-loss.loss);}
    resolveAttack(next,now,effect.effects,effect.objects,[event.sequence],{},[effect.visuals]);
  }
  return {next,event};
}
// B12: one shared absolute tick grid anchored at the match start. Whole
// ticks are discarded at the cap; subsecond phase is preserved. No credits
// or timers are attached to a connection, tab, request, or process.
function stopAt(s){
  return s.phase==='cancelled'?s.cancelledAtMs:s.phase==='finished'?s.finishedAtMs:s.deadlineMs;
}
function tickAt(s,now){
  if(!safeTime(now))fail('伺服器時間異常',500);
  return s.startedAtMs+Math.floor((Math.max(s.startedAtMs,Math.min(now,stopAt(s)))-s.startedAtMs)/REGEN_MS)*REGEN_MS;
}
function validateStamina(s){
  // Hidden B11 fixtures could have existed before B12. Only the original
  // full, never-spent actors are compatible without checkpoints.
  if(s.staminaVersion===undefined){
    if(s.actors.some(a=>a.stamina!==MAX_STAMINA||a.staminaTickMs!==undefined))fail('即時切磋體力版本無效');
    return;
  }
  if(s.staminaVersion!==STAMINA_VERSION)fail('即時切磋體力版本無效');
  const limit=tickAt(s,stopAt(s));
  if(s.actors.some(a=>!safeTime(a.staminaTickMs)||a.staminaTickMs<s.startedAtMs||a.staminaTickMs>limit||
    (a.staminaTickMs-s.startedAtMs)%REGEN_MS!==0||
    (s.phase!=='active'&&a.staminaTickMs!==limit)))fail('即時切磋體力時間資料無效');
}
function staminaAt(s,a,now){
  const tick=Math.max(a.staminaTickMs??s.startedAtMs,tickAt(s,now));
  return {stamina:Math.min(MAX_STAMINA,a.stamina+(tick-(a.staminaTickMs??s.startedAtMs))/REGEN_MS),
    staminaTickMs:tick};
}
// Pure server-internal checkpoint for B13+ commands. The caller must use
// the authenticated actor, current transaction revision and operation
// receipt. This helper itself never writes or accepts a network request.
function spendStamina(match,uid,cost,now){
  const s=validate(match);
  if(!safeTime(now)||s.phase!=='active'||now<s.startedAtMs||now>=s.deadlineMs)fail('即時切磋行動時間無效');
  if(!Number.isInteger(cost)||cost<1||cost>MAX_STAMINA)fail('即時切磋體力消耗無效',400);
  const a=s.actors.find(x=>x.uid===uid);
  if(!a)fail('非即時切磋成員',403);
  if(s.actors.some(x=>now<(x.staminaTickMs??s.startedAtMs)))fail('即時切磋行動時間已過期');
  const next=clone(s);checkpoint(next,now);
  const actor=next.actors.find(x=>x.uid===uid);
  if(actor.stamina<cost)fail('體力不足');
  actor.stamina-=cost;
  return next;
}
function checkpoint(s,now){
  s.actors=s.actors.map(a=>({...a,...staminaAt(s,a,now)}));
  s.staminaVersion=STAMINA_VERSION;
}
function append(s,type,atMs,details={}){
  const last=s.events.at(-1);
  if(s.phase!=='active'||!safeTime(atMs)||atMs<last.atMs||atMs>s.deadlineMs)fail('即時切磋事件時間無效');
  s.sequence++;s.events.push({sequence:s.sequence,type,atMs,...details});
}
function advance(match,now,{flush=false}={}){
  const prior=validate(match);
  if(!safeTime(now))fail('伺服器時間異常',500);
  if(prior.phase!=='active')return prior;
  let s=prior;
  // Process scheduled effects in timestamp order, once per persisted object.
  // Core ticks never execute at/after the absolute deadline.
  for(;;){
    const job=Combat.nextCore(s),coreDue=job&&job.at<=now&&job.at<s.deadlineMs;
    const q=s.pendingAttack;
    if(q&&(flush||now>=q.resolveAtMs||coreDue)){
      if(s===prior)s=clone(prior);
      s=flushAttack(s,coreDue?Math.min(now,job.at):now);
      if(s.phase==='finished')return s;
      continue;
    }
    if(!coreDue)break;
    if(s===prior)s=clone(prior);
    const effect=Combat.tickCore(match,s,positions(match,s).actors,job);
    resolveAttack(s,job.at,effect.effects,effect.objects,[],{coreId:job.object.id,uid:job.object.ownerUid},[effect.visuals]);
    if(s.phase==='finished')return s;
  }
  if(s.bowState){const fresh=Bow.timed(s.bowState,now,Combat.BOW_WINDOW_MS);if(JSON.stringify(fresh)!==JSON.stringify(s.bowState)){if(s===prior)s=clone(prior);s.bowState=fresh;}}
  if(now<s.deadlineMs)return s;
  if(s===prior)s=clone(prior);
  checkpoint(s,s.deadlineMs);append(s,'deadline',s.deadlineMs);
  s.phase='finished';s.finishedAtMs=s.deadlineMs;return s;
}
function cancel(match,now){
  const prior=validate(match);
  if(!safeTime(now)||prior.phase!=='active'||now>=prior.deadlineMs)fail('即時切磋已結束');
  const s=clone(advance(match,now,{flush:true}));
  if(s.phase!=='active')fail('即時切磋已結束');
  const at=Math.max(now,s.startedAtMs,s.events.at(-1).atMs,...s.actors.map(a=>a.staminaTickMs??s.startedAtMs));
  checkpoint(s,at);append(s,'cancel',at);s.phase='cancelled';s.cancelledAtMs=at;return s;
}
function winner(s){
  const [a,b]=s.actors,delta=a.hp/a.maxHp-b.hp/b.maxHp;
  return Math.abs(delta)<1e-9?'draw':delta>0?a.uid:b.uid;
}
function view(match,uid,now){
  const s=validate(match);
  if(!safeTime(now)||!s.actors.some(a=>a.uid===uid))fail('非即時切磋成員',403);
  const {g,actors}=positions(match,s);
  const serverNowMs=Math.max(now,s.startedAtMs,s.events.at(-1).atMs,...s.actors.map(a=>a.staminaTickMs??s.startedAtMs));
  const elapsedMs=s.phase==='cancelled'?s.cancelledAtMs-s.startedAtMs:
    s.phase==='finished'?s.finishedAtMs-s.startedAtMs:Math.min(DURATION_MS,serverNowMs-s.startedAtMs);
  // A client need not poll an idle battlefield. The next actual server-clock
  // transition is the earliest deadline, effect, focus expiry or stamina tick.
  const due=[s.deadlineMs,s.pendingAttack?.resolveAtMs,Combat.nextCore(s)?.at,...(s.bowState?.zones||[]).map(z=>z.expiresAt),...(s.bowState?.marks||[]).map(m=>m.expiresAt)];
  for(const a of actors){
    const energy=staminaAt(s,a,serverNowMs);
    if(energy.stamina<MAX_STAMINA)due.push(energy.staminaTickMs+REGEN_MS);
    if((a.combat?.focusUntilMs||0)>serverNowMs)due.push(a.combat.focusUntilMs);
    if((a.combat?.bowSlowUntilMs||0)>serverNowMs)due.push(a.combat.bowSlowUntilMs);
  }
  const nextSyncAtMs=s.phase==='active'?Math.min(...due.filter(Number.isSafeInteger)):null;
  return {matchId:match.id,roomId:match.roomId,battleMode:'realtime',phase:s.phase,viewerUid:uid,nextSyncAtMs,
    revision:match.revision,sequence:s.sequence,startedAtMs:s.startedAtMs,deadlineMs:s.deadlineMs,
    durationMs:DURATION_MS,serverNowMs,elapsedMs,remainingMs:s.phase==='active'?DURATION_MS-elapsedMs:0,
    staminaRegenMs:REGEN_MS,maxStamina:MAX_STAMINA,moveCost:MOVE_COST,
    map:g.map,width:g.width,height:g.height,terrain:g.terrain,blocks:g.blocks,
    attackWindowMs:ATTACK_WINDOW_MS,focusDurationMs:Combat.FOCUS_MS,coreTickMs:Combat.CORE_TICK_MS,...(s.pendingAttack?{pendingAttack:{uid:s.pendingAttack.uid,sequence:s.pendingAttack.sequence,resolveAtMs:s.pendingAttack.resolveAtMs}}:{}),
    weaponObjects:clone(s.weaponObjects||{}),...(s.bowState?{bowState:s.phase==='active'?Bow.timed(s.bowState,serverNowMs,Combat.BOW_WINDOW_MS):Bow.fresh()}:{}),weaponEffectsActive:s.phase==='active',visualEvents:clone(s.visualEvents||[]),
    loadouts:match.powerSnapshots.map(p=>({uid:p.uid,manualWeaponIds:clone(p.actor.manualWeaponIds),manualSkills:clone(p.actor.manualSkills),sparringSkillStats:clone(p.skillStats),gender:p.gender})),
    actors:actors.map(({staminaTickMs,combat,...a})=>{
      const energy=staminaAt(s,{...a,staminaTickMs},s.phase==='active'?serverNowMs:stopAt(s));
      const next=energy.staminaTickMs+REGEN_MS;
      return {...a,...(combat?.flyingSword?{flyingSword:clone(combat.flyingSword)}:{}),focusUntilMs:s.phase==='active'&&(combat?.focusUntilMs||0)>serverNowMs?combat.focusUntilMs:null,...(combat?.bowSlowUntilMs>serverNowMs&&s.phase==='active'?{bowSlowUntilMs:combat.bowSlowUntilMs}:{}),stamina:energy.stamina,nextStaminaAtMs:s.phase==='active'&&
        energy.stamina<MAX_STAMINA&&next<=s.deadlineMs?next:null};
    }),events:clone(s.events),
    ...(s.phase==='finished'?{settlement:clone(match.result)}:{})};
}
module.exports={VERSION,DURATION_MS,REGEN_MS,MAX_STAMINA,initial,validate,advance,cancel,winner,view,spendStamina,move,attack,ATTACK_WINDOW_MS,fail};
