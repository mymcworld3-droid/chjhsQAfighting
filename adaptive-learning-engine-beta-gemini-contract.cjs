'use strict';
// Beta provider contract only. No network, credentials, live routes or release switch.
// All roles use Gemini; production integration is deferred until authorized.
const TASKS=Object.freeze({
  scope:'general',
  analyze:'quiz-review',
  generate:'quiz-generate',
  blindSolve:'quiz-review',
  qualityReview:'quiz-review',
  escalate:'quiz-escalate'
});
function describeTask(role){
  if(role==='search')return Object.freeze({provider:'gemini',api:'interactions',tool:'google_search',requiresGroundingPermission:true,requiresEducationPermission:true});
  if(!Object.hasOwn(TASKS,role))throw new RangeError('unknown-beta-ai-role');
  return Object.freeze({provider:'gemini',api:'generateContent',task:TASKS[role],geminiOnly:true,requiresEducationPermission:true});
}
// This contract has no executable live search or inference path. The existing
// router will be integrated at the relevant development stages; any live
// authorization must be checked server-side, never taken from model/player data.
// Translate the Beta scheduler's existing five levels without changing its selection.
function thinkingForDifficulty(difficulty, review=false){
  if(!Number.isInteger(difficulty)||difficulty<1||difficulty>5)throw new RangeError('invalid-beta-difficulty');
  return review ? (difficulty<=2?'MEDIUM':'HIGH') : ['MINIMAL','LOW','MEDIUM','HIGH','HIGH'][difficulty-1];
}
module.exports={describeTask,thinkingForDifficulty};
