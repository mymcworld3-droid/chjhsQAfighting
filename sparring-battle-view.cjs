'use strict';
// Only the authenticated viewer's pending question/review is projected.
// Combat board is persisted in the independent match, never recreated on poll.
const Q=require('./sparring-quiz-rules.cjs');
function project(match,quiz,uid,now){
  const own=Q.view(quiz,uid),board=quiz.board;
  // Explicitly strip internal/ordinary PvP receipt/question storage. Actual
  // board contains no quiz bodies; B7 private data stays in quiz.players.
  const {pending,pendingFollowup,receipts,rewarded,analyticsCombat,...battle}=board;
  return {...own,battle:{...battle,sparringPreview:true,viewerUid:uid,revision:quiz.revision,
    serverNowMs:now,question:own.question,review:own.review,...(match.status==='finished'?{settlement:match.result}:{})}};
}
module.exports={project};
