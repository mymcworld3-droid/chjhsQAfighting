'use strict';
// Durable stage21 adapter. Scope binding matches the existing stage13 planner.
// Stage22 learning evidence is folded into the same durable ledger atomically.
const P=require('./adaptive-learning-engine-beta-scheduler.cjs');
const Mastery=require('./adaptive-learning-engine-beta-mastery.cjs');
const Governance=require('./adaptive-learning-engine-beta-governance.cjs');
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=()=>{throw Object.assign(Error('study-scheduler-invalid'),{code:'study-scheduler-invalid',status:409});};
const ref=(db,owner,scopeId,revision)=>db.collection('adaptiveEngineBetaV1_studyScheduler').doc(hash([owner,scopeId+':'+revision]));
function fresh(scope){
 const parts=scope.bundle?.parts??(scope.editor?[scope.editor]:[]);
 return P.newState({binding:P.scopeBinding(scope),targets:scope.conceptVersions.map(c=>({...c,graphHash:parts.find(p=>p.selectedIds.includes(c.conceptId))?.graphHash,modes:[]}))});
}
async function read(tx,db,owner,scope){
 const target=ref(db,owner,scope.scopeId,scope.revision),row=(await tx.get(target)).data();
 if(row&&(row.ownerId!==owner||row.scopeId!==scope.scopeId||row.scopeRevision!==scope.revision||row.state?.binding!==P.scopeBinding(scope)||row.state?.version!==P.VERSION))fail();
 return {target,state:row?.state??fresh(scope)};
}
function write(tx,target,owner,scope,state){
 tx.set(target,{ownerId:owner,scopeId:scope.scopeId,scopeRevision:scope.revision,state});
}
async function presented(tx,db,owner,scope,work,question,at){
 const {target,state}=await read(tx,db,owner,scope);
 const selection=work.schedulerSelection,sequence=state.nextSequence;
 if(!Number.isSafeInteger(sequence)||sequence>=Number.MAX_SAFE_INTEGER||state.active.length>=P.CAPACITY)fail();
 const role=selection?.role??'coverage',route=selection?.route??(work.candidate?.question.sourceKind==='parametric_verified'?'parametric':'verified-pool');
 if(!['coverage','weakness','challenge','review'].includes(role)||!['verified-pool','parametric','reference-guided','original'].includes(route))fail();
 const next=structuredClone(state);next.nextSequence++;
 next.active.push({sequence,role,route,candidateId:selection?.candidateId??question.questionId,conceptIds:[...work.conceptIds],assessmentMode:work.assessmentMode,questionType:question.type,state:'reserved'});
 const value=P.observe(next,{binding:next.binding,sequence,kind:'presented',at});
 write(tx,target,owner,scope,value);return sequence;
}
async function terminal(tx,db,owner,scope,sequence,kind,at,results,evidence){
 if(sequence==null)return; // active receipts from the previous deployment can finish, but were not reserved
 const {target,state}=await read(tx,db,owner,scope);
 if(!state.active.some(x=>x.sequence===sequence))fail();
 write(tx,target,owner,scope,P.observe(state,{binding:state.binding,sequence,kind,at,results,evidence}));
}
async function loadState(db,session,owner,request,binding){
 const scope=await session.read('scope',request.scopeId);
 if(!scope||scope.ownerId!==owner||scope.revision!==request.scopeRevision||P.scopeBinding(scope)!==binding)fail();
 const marker=(await db.collection('adaptiveEngineBetaV1_studyRebuild').doc(hash([owner,request.scopeId+':'+request.scopeRevision])).get()).data();
 const epoch=(await db.collection('adaptiveEngineBetaV1_registry').doc(hash(['studyWrongEpoch','current'])).get()).data()?.revision??0;
 if(marker&&(marker.ownerId!==owner||marker.scopeId!==request.scopeId||marker.scopeRevision!==request.scopeRevision||marker.dirty||!marker.complete||marker.epoch!==epoch)||!marker&&epoch>0)throw Object.assign(Error('study-correction-pending'),{code:'study-correction-pending',status:409});
 const row=(await ref(db,owner,request.scopeId,request.scopeRevision).get()).data();
 if(!row)return null;
 if(row.ownerId!==owner||row.scopeId!==request.scopeId||row.scopeRevision!==request.scopeRevision||row.state?.binding!==binding||row.state?.version!==P.VERSION)fail();
 return row.state;
}
async function loadMetrics(db,session,owner,request){
 const scope=await session.read('scope',request.scopeId);
 if(!scope||scope.ownerId!==owner||scope.revision!==request.scopeRevision)fail();
 const state=await loadState(db,session,owner,request,P.scopeBinding(scope))??fresh(scope);
 const row=(await feedbackRef(db,owner,scope).get()).data();
 if(row&&(row.ownerId!==owner||row.scopeId!==scope.scopeId||row.scopeRevision!==scope.revision||!Array.isArray(row.entries)||row.entries.length>40))fail();
 return Mastery.progress(scope,state,0).concepts.map(x=>({...x,...preference(row?.entries??[],x.conceptId)}));
}
async function progress(tx,db,owner,scope,at){
 const {state}=await read(tx,db,owner,scope);
 return Mastery.progress(scope,state,at);
}
async function admissible(tx,db,owner,scope,q,quality){
 const {state}=await read(tx,db,owner,scope),row=state.rows[q.primaryConceptId],v=Mastery.metric(row?.learning);
 if(Math.abs(q.difficulty-v.recommendedDifficulty)>1)return false;
 const fp=Governance.fingerprints(q,quality),feedbackRow=(await tx.get(feedbackRef(db,owner,scope))).data();
 if(feedbackRow&&(feedbackRow.ownerId!==owner||feedbackRow.scopeId!==scope.scopeId||feedbackRow.scopeRevision!==scope.revision||!Array.isArray(feedbackRow.entries)||feedbackRow.entries.length>40))fail();
 if(q.conceptIds.some(id=>preference(feedbackRow?.entries??[],id).duplicateStructures.includes(fp.structure)))return false;
 // Never serve a cosmetic variant of an unresolved mistake, even after the
 // rolling dedup window has elapsed. Only the selected scope's evidence is used.
 return q.conceptIds.every(id=>Mastery.distinct(state.rows[id]?.learning?.wrongVariant,{questionId:q.questionId,structure:fp.structure,reasoning:fp.reasoning}));
}
// Replay valid terminal evidence only. Exposure and in-flight reservations
// stay intact. Do not fabricate pre-stage22 evidence or subtract a posterior
// delta from the difficulty/review state machine.
async function beginCorrection(tx,db,owner,scope){
 const {state}=await read(tx,db,owner,scope);
 const next=structuredClone(state);next.validAnswers=0;next.recentRoles=[];
 for(const row of Object.values(next.rows)){row.attemptedCount=0;row.correctCount=0;row.lastAttemptAt=null;row.lastAttemptIndex=0;delete row.learning;}
 return next;
}
function replay(next,events,invalidIds){
 for(const ev of events){
  if(ev.kind!=='answered'||invalidIds.has(ev.presentationId))continue;
  if(!Array.isArray(ev.results)||!ev.results.length||ev.results.some(x=>!next.rows[x.conceptId]||typeof x.correct!=='boolean'))fail();
  next.validAnswers++;next.recentRoles=[...next.recentRoles,ev.role??'coverage'].slice(-40);
  for(const x of ev.results){
   const row=next.rows[x.conceptId];row.attemptedCount++;row.correctCount+=Number(x.correct);row.lastAttemptAt=ev.at;row.lastAttemptIndex=next.validAnswers;
   if(ev.structureFingerprint)row.learning=Mastery.update(row.learning,{correct:x.correct,conceptCount:ev.results.length,hintCount:ev.hintCount??0,difficulty:ev.difficulty,at:ev.at,index:next.validAnswers,questionId:ev.questionId,structure:ev.structureFingerprint,reasoning:ev.reasoningFingerprint??null});
  }
 }
 if(Object.values(next.rows).some(r=>r.attemptedCount>r.presentedCount))fail();
 return next;
}
async function finishCorrection(tx,db,owner,scope,next){
 const {target,state}=await read(tx,db,owner,scope);
 if(next.binding!==state.binding||next.nextSequence!==state.nextSequence||JSON.stringify(next.active)!==JSON.stringify(state.active))fail();
 write(tx,target,owner,scope,next);return next;
}
const feedbackRef=(db,owner,s)=>db.collection('adaptiveEngineBetaV1_studyFeedback').doc(hash([owner,s.scopeId+':'+s.revision]));
async function feedback(tx,db,owner,s,{issue,questionHash,conceptIds,structure}){
 const target=feedbackRef(db,owner,s),row=(await tx.get(target)).data()??{ownerId:owner,scopeId:s.scopeId,scopeRevision:s.revision,entries:[]};
 if(row.ownerId!==owner||row.scopeId!==s.scopeId||row.scopeRevision!==s.revision||!Array.isArray(row.entries)||row.entries.length>40)fail();
 if(!row.entries.some(x=>x.questionHash===questionHash&&x.issue===issue))tx.set(target,{...row,entries:[...row.entries,{issue,questionHash,conceptIds,structure}].slice(-40)});
}
function preference(entries,id){
 const rows=entries.filter(x=>x.conceptIds.includes(id)),votes=new Map();
 for(const x of rows)if(x.issue==='too-easy'||x.issue==='too-hard'){
  const old=votes.get(x.questionHash),sign=x.issue==='too-easy'?1:-1;
  votes.set(x.questionHash,old===undefined?sign:old===sign?old:0);
 }
 const net=[...votes.values()].reduce((a,b)=>a+b,0);
 return {preferenceOffset:net>=2?1:net<=-2?-1:0,duplicateStructures:[...new Set(rows.filter(x=>x.issue==='duplicate').map(x=>x.structure))]};
}
module.exports={presented,terminal,loadState,loadMetrics,progress,admissible,beginCorrection,replay,finishCorrection,feedback,preference};
