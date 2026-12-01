'use strict';
// Read-only B8 projection: use the actual tactical map/actor constructor,
// never attach its PvP settlement or command path to sparring.
const Rules=require('./public/cultivation/tactical-rules.js'),Q=require('./sparring-quiz-rules.cjs');
function project(match,quiz,uid,now){
  const own=Q.view(quiz,uid);
  const battle=Rules.create({id:match.id,mode:'pvp',map:match.settings.mapId,players:match.powerSnapshots.map(p=>p.actor),now,simultaneous:true});
  battle.actors=battle.actors.map(a=>{
    const p=match.powerSnapshots.find(p=>p.uid===a.uid),q=quiz.players.find(q=>q.uid===a.uid);
    return {...a,realm:p.realm,atk:p.attack,hp:p.maxHp,maxHp:p.maxHp,shield:0,stamina:q.stamina,questions:q.answered,answered:q.totalAnswered,quizExpired:q.expired};
  });
  // In B8 the scene is a preview only. B9 will persist actual board state.
  return {...own,battle:{...battle,sparringPreview:true,viewerUid:uid,revision:quiz.revision,actionRevision:quiz.revision,
    quizRound:quiz.round,turn:quiz.windows+1,phase:quiz.phase,turnUid:quiz.turnUid||'',actedUids:quiz.players.filter(p=>p.acted).map(p=>p.uid),
    deadlineMs:quiz.actionDeadlineMs||0,answerDeadlineMs:quiz.answerDeadlineMs,
    status:quiz.phase==='finished'?'finished':'active',serverNowMs:now,question:own.question,review:own.review}};
}
module.exports={project};
