'use strict';
// Only trusted game code supplies a room binding and transaction.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Q=require('./adaptive-learning-engine-beta-queue.cjs');
const {createStore}=require('./adaptive-learning-engine-beta-store.cjs');
const {betaEnabled}=require('./adaptive-learning-engine-beta-api.cjs');
const {createProductionService}=require('./adaptive-learning-engine-beta-study.cjs');
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const binding=(uid,kind,...parts)=>createHash('sha256').update(JSON.stringify([uid,kind,...parts])).digest('hex');
function createBridge({env=process.env,serviceFactory=createProductionService,verifyFactory=uid=>async()=>uid}={}){
 function service(db,uid,req){
  if(!betaEnabled(env))fail('自適應出題目前停用');
  const verify=verifyFactory(uid,req);
  return {verify,service:serviceFactory({env,db,verify})};
 }
 async function prepare(db,uid,req,context){
  const {verify,service:svc}=service(db,uid,req);
  const authReq=req??{uid},store=await createStore({db,verify}).forRequest(authReq);
  const active=await store.activeMode(),s=active.scope;
  if(active.mode!=='adaptive'||!s||!['confirmed','partial'].includes(s.resolutionStatus))fail('請先啟用已確認的自適應學習範圍');
  const api=await svc.queue.forRequest(authReq);
  const take=async()=>{try{return await api.nextStudy(s.scopeId,s.revision,context.binding);}catch(e){if(e.code==='study-game-type-unsupported')fail('目前待答題為多選或數值題，請先在修行完成該題，再返回戰場');throw e;}};
  let result=await take();
  if(result.status==='preparing'){
   await svc.worker.tick([{req:authReq,scopeId:s.scopeId,scopeRevision:s.revision,sessionId:Q.studySessionId(s.scopeId,s.revision)}]);
   result=await take();
  }
  if(result.status!=='presented')fail('自適應單選題供應不足或仍待獨立審核，請稍後重試');
  const p=result.question,d=result.gameDetails;
  if(!p||p.type!=='single'||p.options.length<2||p.options.length>4||!d||!C.isId(p.presentationId))fail('戰場目前僅支援自適應單選題');
  const part=s.editor??s.bundle?.parts.find(x=>d.conceptIds.every(id=>x.selectedIds.includes(id)));
  if(!part?.selection)fail('自適應教材範圍無法核對');
  return {id:'beta-'+p.presentationId.split(':').at(-1),q:p.stem,opts:[...p.options],subject:part.selection.subject,
   topic:d.assessmentMode,learningTopic:d.assessmentMode,level:part.selection.grade,difficulty:d.difficulty<=2?'easy':d.difficulty===3?'medium':'hard',
   scopeKey:context.scopeKey,meta:{},beta:{scopeId:s.scopeId,revision:s.revision,presentationId:p.presentationId,binding:context.binding},createdAtMs:Date.now()};
 }
 async function finish(db,tx,uid,q,choice,expectedBinding){
  if(!q.beta||q.beta.binding!==expectedBinding)fail('自適應待答題已失效，請重新取得題目');
  const {service:svc}=service(db,uid),api=await svc.queue.forRequest({uid});
  let result;try{result=await api.finishStudy(q.beta.scopeId,q.beta.revision,q.beta.presentationId,'answer',{indices:[choice]},{tx,binding:expectedBinding});}
  catch(e){if(e.code==='aborted')throw e;if(e.status)fail('自適應待答題或授權已變更，請重新取得題目',e.status);throw e;}
  if(!['correct','incorrect'].includes(result.result)||!Array.isArray(result.answer?.indices)||result.answer.indices.length!==1||result.reward)fail('自適應題目已失效，請重新取得題目');
  const answerIndex=result.answer.indices[0];
  if(!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>=q.opts.length||(choice===answerIndex)!==(result.result==='correct'))fail('自適應批改資料不一致');
  return {...q,answerIndex,explanation:result.solution,serverLearningEvidence:result.learningEvidence};
 }
 async function report(db,uid,q,issueType,description){
  const {service:svc}=service(db,uid),api=await svc.queue.forRequest({uid});
  const r=await api.studyReport(q.beta.scopeId,q.beta.revision,q.beta.presentationId,issueType,description);
  return {status:r.report.status,valid:false,compensated:false,submitted:true,reason:'已送交自適應獨立審核；結果可在自適應學習紀錄查看。'};
 }
 return {prepare,finish,report};
}
module.exports={binding,createBridge,...createBridge()};
