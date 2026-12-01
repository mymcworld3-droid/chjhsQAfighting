'use strict';
// B11: independent clock and event timeline, no quiz/turn or combat executor.
// Only trusted server code can create/advance it. No per-second writes.
const S=require('./sparring-contract.cjs');
const Power=require('./sparring-power-snapshot.cjs');
const {durationMs:DURATION_MS,regenMs:REGEN_MS,maxStamina:MAX_STAMINA}=S.RULES.realtime;
const VERSION=1, STAMINA_VERSION=1;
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
  return {version:VERSION,mode:'realtime',matchId:match.id,phase:'active',
    startedAtMs:now,deadlineMs:now+DURATION_MS,durationMs:DURATION_MS,
    staminaVersion:STAMINA_VERSION,sequence:1,events:[{sequence:1,type:'start',atMs:now}],
    actors:power.map(p=>({uid:p.uid,team:p.team,name:p.name,realm:p.realm,maxHp:p.maxHp,hp:p.maxHp,shield:0,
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
    !Array.isArray(s.events)||s.sequence!==s.events.length||s.sequence!==(s.phase==='active'?1:2)||
    s.events.some((e,i)=>e.sequence!==i+1||!safeTime(e.atMs)||e.atMs<s.startedAtMs||e.atMs>s.deadlineMs||
      (i===0&&(e.type!=='start'||e.atMs!==s.startedAtMs)))||
    (s.phase==='finished'&&(s.events[1]?.type!=='deadline'||s.events[1]?.atMs!==s.deadlineMs||s.finishedAtMs!==s.deadlineMs))||
    (s.phase==='cancelled'&&(s.events[1]?.type!=='cancel'||s.cancelledAtMs!==s.events[1]?.atMs||s.cancelledAtMs>=s.deadlineMs)))
    fail('即時切磋時間軸資料無效');
  validateStamina(s);
  return s;
}
// B12: one shared absolute tick grid anchored at the match start. Whole
// ticks are discarded at the cap; subsecond phase is preserved. No credits
// or timers are attached to a connection, tab, request, or process.
function stopAt(s){
  return s.phase==='cancelled'?s.cancelledAtMs:s.deadlineMs;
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
function append(s,type,atMs){
  const last=s.events.at(-1);
  if(s.phase!=='active'||!safeTime(atMs)||atMs<last.atMs||atMs>s.deadlineMs)fail('即時切磋事件時間無效');
  s.sequence++;s.events.push({sequence:s.sequence,type,atMs});
}
function advance(match,now){
  const prior=validate(match);
  if(!safeTime(now))fail('伺服器時間異常',500);
  if(prior.phase!=='active'||now<prior.deadlineMs)return prior;
  const s=clone(prior);checkpoint(s,s.deadlineMs);append(s,'deadline',s.deadlineMs);
  s.phase='finished';s.finishedAtMs=s.deadlineMs;return s;
}
function cancel(match,now){
  const prior=validate(match);
  if(!safeTime(now)||prior.phase!=='active'||now>=prior.deadlineMs)fail('即時切磋已結束');
  const s=clone(prior),at=Math.max(now,s.startedAtMs,...s.actors.map(a=>a.staminaTickMs??s.startedAtMs));
  checkpoint(s,at);append(s,'cancel',at);s.phase='cancelled';s.cancelledAtMs=at;return s;
}
function winner(s){
  const [a,b]=s.actors,delta=a.hp/a.maxHp-b.hp/b.maxHp;
  return Math.abs(delta)<1e-9?'draw':delta>0?a.uid:b.uid;
}
function view(match,uid,now){
  const s=validate(match);
  if(!safeTime(now)||!s.actors.some(a=>a.uid===uid))fail('非即時切磋成員',403);
  const serverNowMs=Math.max(now,s.startedAtMs,...s.actors.map(a=>a.staminaTickMs??s.startedAtMs));
  const elapsedMs=s.phase==='cancelled'?s.cancelledAtMs-s.startedAtMs:
    s.phase==='finished'?DURATION_MS:Math.min(DURATION_MS,serverNowMs-s.startedAtMs);
  return {matchId:match.id,roomId:match.roomId,battleMode:'realtime',phase:s.phase,viewerUid:uid,
    revision:match.revision,sequence:s.sequence,startedAtMs:s.startedAtMs,deadlineMs:s.deadlineMs,
    durationMs:DURATION_MS,serverNowMs,elapsedMs,remainingMs:DURATION_MS-elapsedMs,
    staminaRegenMs:REGEN_MS,maxStamina:MAX_STAMINA,
    actors:s.actors.map(({staminaTickMs,...a})=>{
      const energy=staminaAt(s,{...a,staminaTickMs},s.phase==='active'?serverNowMs:stopAt(s));
      const next=energy.staminaTickMs+REGEN_MS;
      return {...a,stamina:energy.stamina,nextStaminaAtMs:s.phase==='active'&&
        energy.stamina<MAX_STAMINA&&next<=s.deadlineMs?next:null};
    }),events:s.events.map(e=>({...e})),
    ...(s.phase==='finished'?{settlement:clone(match.result)}:{})};
}
module.exports={VERSION,DURATION_MS,REGEN_MS,MAX_STAMINA,initial,validate,advance,cancel,winner,view,spendStamina,fail};
