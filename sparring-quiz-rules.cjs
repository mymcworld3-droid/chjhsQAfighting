'use strict';
const S=require('./sparring-contract.cjs'),R=S.RULES.turnBased;
const Rules=require('./public/cultivation/tactical-rules.js');
const ABSOLUTE_MS=90000;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const clone=x=>JSON.parse(JSON.stringify(x));
function validateMatch(match){
  if(match?.status!=='pending'||match.settings?.battleMode!=='turnBased'||match.powerSnapshotVersion!==1||
    !Array.isArray(match.powerSnapshots)||match.powerSnapshots.length!==2||!Array.isArray(match.teams)||match.teams.length!==2||
    match.teams.some((t,i)=>t.team!==i||t.uid!==match.powerSnapshots[i].uid||match.powerSnapshots[i].team!==i)||
    new Set(match.teams.map(t=>t.uid)).size!==2)fail('場次戰力快照無效');
}
function initial(match,now){
  validateMatch(match);
  const board=Rules.create({id:match.id,mode:'pvp',map:match.settings.mapId,players:match.powerSnapshots.map(p=>p.actor),now,simultaneous:true});
  board.sparringCombat=true;board.actionRevision=0;board.analyticsCombat={version:1,startedAtMs:now,players:{}};
  for(const a of board.actors){const p=match.powerSnapshots.find(p=>p.uid===a.uid);a.realm=p.realm;a.sparringSkillStats=clone(p.skillStats);}
  const s={version:1,board,round:1,revision:0,phase:'answer',initiativeUid:null,turnUid:null,
    answerDeadlineMs:now+ABSOLUTE_MS,actionDeadlineMs:null,windows:0,sharedQuestions:null,
    players:match.teams.map(t=>({uid:t.uid,team:t.team,stamina:R.initialStamina,answered:0,totalAnswered:0,
      expired:false,acted:false,pending:null,lease:null,review:null,history:[]}))};
  syncBoard(s);return s;
}
function player(s,uid){const p=s.players.find(p=>p.uid===uid);if(!p)fail('非切磋成員',403);return p;}
const ready=p=>p.answered===R.questionsPerPlayer||p.expired;
function syncBoard(s){
  const b=s.board;if(!b||b.sparringCombat!==true)fail('舊版切磋預覽需重新建立房間');
  Object.assign(b,{quizRound:s.round,turn:s.windows+1,phase:s.phase,turnUid:s.turnUid||'',initiativeUid:s.initiativeUid||'',actedUids:s.players.filter(p=>p.acted).map(p=>p.uid),deadlineMs:s.actionDeadlineMs||0,answerDeadlineMs:s.answerDeadlineMs||0});
  for(const p of s.players){const a=b.actors.find(a=>a.uid===p.uid);if(!a)fail('切磋戰場角色無效');Object.assign(a,{stamina:p.stamina,questions:p.answered,answered:p.totalAnswered,quizExpired:p.expired});}
}
function finish(s){s.phase='finished';s.turnUid=null;s.actionDeadlineMs=null;s.answerDeadlineMs=null;for(const p of s.players){p.pending=null;p.lease=null;}syncBoard(s);}
function begin(s,p,now){s.phase='action';s.turnUid=p.uid;s.actionDeadlineMs=now+R.actionMs;syncBoard(s);s.board=Rules.sparringStartWindow(s.board,p.uid,now);if(s.board.status==='finished')finish(s);}
function nextRound(s,now){
  s.sharedQuestions=null;s.round++;s.phase='answer';s.initiativeUid=null;s.turnUid=null;s.answerDeadlineMs=now+ABSOLUTE_MS;s.actionDeadlineMs=null;
  for(const p of s.players){p.answered=0;p.expired=false;p.acted=false;p.pending=null;p.lease=null;p.review=null;}
  syncBoard(s);
}
function endWindow(s,now,alreadyClosed=false){
  const p=player(s,s.turnUid);
  if(!alreadyClosed)s.board=Rules.sparringCloseWindow(s.board,p.uid,now);
  p.acted=true;s.windows++;s.turnUid=null;s.actionDeadlineMs=null;
  if(s.board.status==='finished'){finish(s);return;}
  if(s.windows>=R.turnLimit)fail('切磋回合結算不一致');
  const other=s.players.find(p=>!p.acted);
  if(!other)nextRound(s,now);
  else if(ready(other))begin(s,other,now);
  else {s.phase='waiting-answer';syncBoard(s);}
}
function advance(state,now){
  const s=clone(state);syncBoard(s);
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
    syncBoard(s);s.revision++;
  }
  return s;
}
function canAnswer(s,uid,round){const p=player(s,uid);if(s.round!==round||s.phase==='finished'||ready(p))fail('本輪答題已結束');return p;}
function answer(s,uid,correct,now){
  const p=canAnswer(s,uid,s.round),before=p.stamina;
  p.stamina=Math.min(R.maxStamina,p.stamina+(correct?R.correct:R.wrong));p.answered++;p.totalAnswered++;
  s.board=Rules.sparringCharge(s.board,uid,p.stamina,p.stamina-before,correct,now);syncBoard(s);
  if(ready(p)){
    if(!s.initiativeUid){s.initiativeUid=uid;s.answerDeadlineMs=Math.min(s.answerDeadlineMs,now+R.answerMs);begin(s,p,now);}
    else if(s.phase==='waiting-answer')begin(s,p,now);
  }
  syncBoard(s);s.revision++;return p.stamina-before;
}
function end(s,uid,round,now){
  if(s.round!==round||s.phase!=='action'||s.turnUid!==uid)fail('不是你的行動時段');
  endWindow(s,now);s.revision++;
}
function command(s,uid,round,input,now){
  if(s.round!==round||s.phase!=='action'||s.turnUid!==uid||now>=s.actionDeadlineMs)fail('不是你的行動時段');
  // The board action revision ignores independent opponent quiz changes.
  if(input.type==='end'){end(s,uid,round,now);return;}
  const b=Rules.apply(s.board,uid,input,now);s.board=b;
  for(const p of s.players)p.stamina=b.actors.find(a=>a.uid===p.uid).stamina;
  if(b.status==='finished')finish(s);
  else if(b.phase!=='action')endWindow(s,now,true); // fist-focus auto-end
  syncBoard(s);s.revision++;
}
function publicQuestion(q){return q?{id:q.id,q:q.q,opts:[...q.opts],subject:q.subject,topic:q.topic,learningDifficulty:q.difficulty,adaptiveMode:!!q.beta}:null;}
function view(s,uid){
  const p=player(s,uid);
  return {round:s.round,revision:s.revision,phase:s.phase,initiativeUid:s.initiativeUid,turnUid:s.turnUid,
    answerDeadlineMs:s.answerDeadlineMs,actionDeadlineMs:s.actionDeadlineMs,windows:s.windows,
    players:s.players.map(x=>({uid:x.uid,team:x.team,stamina:x.stamina,answered:x.answered,expired:x.expired,acted:x.acted})),
    question:publicQuestion(p.pending),review:p.review?clone(p.review):null};
}
module.exports={ABSOLUTE_MS,validateMatch,initial,advance,player,canAnswer,answer,end,command,view,publicQuestion,fail};
