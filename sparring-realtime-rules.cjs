'use strict';
// B11: independent clock and event timeline, no quiz/turn or combat executor.
// Only trusted server code can create/advance it. No per-second writes.
const S=require('./sparring-contract.cjs');
const Power=require('./sparring-power-snapshot.cjs');
const DURATION_MS=S.RULES.realtime.durationMs, VERSION=1;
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
    sequence:1,events:[{sequence:1,type:'start',atMs:now}],
    actors:power.map(p=>({uid:p.uid,team:p.team,name:p.name,realm:p.realm,maxHp:p.maxHp,hp:p.maxHp,shield:0,
      stamina:S.RULES.realtime.initialStamina,attack:p.attack}))};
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
      !Number.isInteger(a.stamina)||a.stamina<0||a.stamina>S.RULES.realtime.initialStamina)||
    !Array.isArray(s.events)||s.sequence!==s.events.length||s.sequence!==(s.phase==='active'?1:2)||
    s.events.some((e,i)=>e.sequence!==i+1||!safeTime(e.atMs)||e.atMs<s.startedAtMs||e.atMs>s.deadlineMs||
      (i===0&&(e.type!=='start'||e.atMs!==s.startedAtMs)))||
    (s.phase==='finished'&&(s.events[1]?.type!=='deadline'||s.events[1]?.atMs!==s.deadlineMs||s.finishedAtMs!==s.deadlineMs))||
    (s.phase==='cancelled'&&(s.events[1]?.type!=='cancel'||s.cancelledAtMs!==s.events[1]?.atMs||s.cancelledAtMs>=s.deadlineMs)))
    fail('即時切磋時間軸資料無效');
  return s;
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
  const s=clone(prior);append(s,'deadline',s.deadlineMs);
  s.phase='finished';s.finishedAtMs=s.deadlineMs;return s;
}
function cancel(match,now){
  const prior=validate(match);
  if(!safeTime(now)||prior.phase!=='active'||now>=prior.deadlineMs)fail('即時切磋已結束');
  const s=clone(prior),at=Math.max(now,s.startedAtMs);
  append(s,'cancel',at);s.phase='cancelled';s.cancelledAtMs=at;return s;
}
function winner(s){
  const [a,b]=s.actors,delta=a.hp/a.maxHp-b.hp/b.maxHp;
  return Math.abs(delta)<1e-9?'draw':delta>0?a.uid:b.uid;
}
function view(match,uid,now){
  const s=validate(match);
  if(!safeTime(now)||!s.actors.some(a=>a.uid===uid))fail('非即時切磋成員',403);
  const serverNowMs=Math.max(now,s.startedAtMs);
  const elapsedMs=s.phase==='cancelled'?s.cancelledAtMs-s.startedAtMs:
    s.phase==='finished'?DURATION_MS:Math.min(DURATION_MS,serverNowMs-s.startedAtMs);
  return {matchId:match.id,roomId:match.roomId,battleMode:'realtime',phase:s.phase,viewerUid:uid,
    revision:match.revision,sequence:s.sequence,startedAtMs:s.startedAtMs,deadlineMs:s.deadlineMs,
    durationMs:DURATION_MS,serverNowMs,elapsedMs,remainingMs:DURATION_MS-elapsedMs,
    actors:s.actors.map(a=>({...a})),events:s.events.map(e=>({...e})),
    ...(s.phase==='finished'?{settlement:clone(match.result)}:{})};
}
module.exports={VERSION,DURATION_MS,initial,validate,advance,cancel,winner,view,fail};
