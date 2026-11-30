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
 const row=(await ref(db,owner,request.scopeId,request.scopeRevision).get()).data();
 if(!row)return null;
 if(row.ownerId!==owner||row.scopeId!==request.scopeId||row.scopeRevision!==request.scopeRevision||row.state?.binding!==binding||row.state?.version!==P.VERSION)fail();
 return row.state;
}
async function loadMetrics(db,session,owner,request){
 const scope=await session.read('scope',request.scopeId);
 if(!scope||scope.ownerId!==owner||scope.revision!==request.scopeRevision)fail();
 const state=await loadState(db,session,owner,request,P.scopeBinding(scope))??fresh(scope);
 return Mastery.progress(scope,state,0).concepts;
}
async function progress(tx,db,owner,scope,at){
 const {state}=await read(tx,db,owner,scope);
 return Mastery.progress(scope,state,at);
}
async function admissible(tx,db,owner,scope,q,quality){
 const {state}=await read(tx,db,owner,scope),row=state.rows[q.primaryConceptId],v=Mastery.metric(row?.learning);
 if(Math.abs(q.difficulty-v.recommendedDifficulty)>1)return false;
 const fp=Governance.fingerprints(q,quality);
 // Never serve a cosmetic variant of an unresolved mistake, even after the
 // rolling dedup window has elapsed. Only the selected scope's evidence is used.
 return q.conceptIds.every(id=>Mastery.distinct(state.rows[id]?.learning?.wrongVariant,{questionId:q.questionId,structure:fp.structure,reasoning:fp.reasoning}));
}
module.exports={presented,terminal,loadState,loadMetrics,progress,admissible};
