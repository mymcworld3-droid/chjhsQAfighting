'use strict';
const S=require('./sparring-contract.cjs'),R=S.RULES.turnBased;
const ABSOLUTE_MS=90000;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const clone=x=>JSON.parse(JSON.stringify(x));
function initial(match,now){
  if(match?.status!=='pending'||match.settings?.battleMode!=='turnBased'||match.powerSnapshotVersion!==1||
    !Array.isArray(match.powerSnapshots)||match.powerSnapshots.length!==2||!Array.isArray(match.teams)||match.teams.length!==2||
    match.teams.some((t,i)=>t.team!==i||t.uid!==match.powerSnapshots[i].uid||match.powerSnapshots[i].team!==i)||
    new Set(match.teams.map(t=>t.uid)).size!==2)fail('場次戰力快照無效');
  return {version:1,round:1,revision:0,phase:'answer',initiativeUid:null,turnUid:null,
    answerDeadlineMs:now+ABSOLUTE_MS,actionDeadlineMs:null,windows:0,
    players:match.teams.map(t=>({uid:t.uid,team:t.team,stamina:R.initialStamina,answered:0,totalAnswered:0,
      expired:false,acted:false,pending:null,lease:null,review:null,history:[]}))};
}
function player(s,uid){const p=s.players.find(p=>p.uid===uid);if(!p)fail('非切磋成員',403);return p;}
const ready=p=>p.answered===R.questionsPerPlayer||p.expired;
function begin(s,p,now){s.phase='action';s.turnUid=p.uid;s.actionDeadlineMs=now+R.actionMs;}
function nextRound(s,now){
  s.round++;s.phase='answer';s.initiativeUid=null;s.turnUid=null;s.answerDeadlineMs=now+ABSOLUTE_MS;s.actionDeadlineMs=null;
  for(const p of s.players){p.answered=0;p.expired=false;p.acted=false;p.pending=null;p.lease=null;p.review=null;}
}
function endWindow(s,now){
  const p=player(s,s.turnUid);p.acted=true;s.windows++;s.turnUid=null;s.actionDeadlineMs=null;
  if(s.windows>=R.turnLimit){s.phase='finished';return;}
  const other=s.players.find(p=>!p.acted);
  if(!other)nextRound(s,now);
  else if(ready(other))begin(s,other,now);
  else s.phase='waiting-answer';
}
function advance(state,now){
  const s=clone(state);
  // Lazy chronological resolution; at most 60 action windows, no timers or
  // writes per second. The absolute question clock also works if both idle.
  for(let i=0;i<2*R.turnLimit+2&&s.phase!=='finished';i++){
    const q=s.players.some(p=>!ready(p))?s.answerDeadlineMs:Infinity;
    const a=s.phase==='action'?s.actionDeadlineMs:Infinity,due=Math.min(q,a);
    if(!Number.isFinite(due)||now<due)break;
    if(q<=a){
      for(const p of s.players.filter(p=>!ready(p))){p.expired=true;p.pending=null;p.lease=null;}
      if(!s.initiativeUid){const first=s.players[(s.round-1)%2];s.initiativeUid=first.uid;begin(s,first,due);}
      else if(s.phase==='waiting-answer')begin(s,s.players.find(p=>!p.acted),due);
    }else endWindow(s,due);
    s.revision++;
  }
  return s;
}
function canAnswer(s,uid,round){const p=player(s,uid);if(s.round!==round||s.phase==='finished'||ready(p))fail('本輪答題已結束');return p;}
function answer(s,uid,correct,now){
  const p=canAnswer(s,uid,s.round),before=p.stamina;
  p.stamina=Math.min(R.maxStamina,p.stamina+(correct?R.correct:R.wrong));p.answered++;p.totalAnswered++;
  if(ready(p)){
    if(!s.initiativeUid){s.initiativeUid=uid;s.answerDeadlineMs=Math.min(s.answerDeadlineMs,now+R.answerMs);begin(s,p,now);}
    else if(s.phase==='waiting-answer')begin(s,p,now);
  }
  s.revision++;return p.stamina-before;
}
function end(s,uid,round,now){
  if(s.round!==round||s.phase!=='action'||s.turnUid!==uid)fail('不是你的行動時段');
  endWindow(s,now);s.revision++;
}
function publicQuestion(q){return q?{id:q.id,q:q.q,opts:[...q.opts],subject:q.subject,topic:q.topic,learningDifficulty:q.difficulty,adaptiveMode:!!q.beta}:null;}
function view(s,uid){
  const p=player(s,uid);
  return {round:s.round,revision:s.revision,phase:s.phase,initiativeUid:s.initiativeUid,turnUid:s.turnUid,
    answerDeadlineMs:s.answerDeadlineMs,actionDeadlineMs:s.actionDeadlineMs,windows:s.windows,
    players:s.players.map(x=>({uid:x.uid,team:x.team,stamina:x.stamina,answered:x.answered,expired:x.expired,acted:x.acted})),
    question:publicQuestion(p.pending),review:p.review?clone(p.review):null};
}
module.exports={ABSOLUTE_MS,initial,advance,player,canAnswer,answer,end,view,publicQuestion,fail};
