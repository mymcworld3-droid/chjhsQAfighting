'use strict';
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Q=require('./adaptive-learning-engine-beta-queue.cjs');
const {createWorker}=require('./adaptive-learning-engine-beta-prefetch.cjs');
const {createEditor}=require('./adaptive-learning-engine-beta-scope-editor.cjs');
const {betaEnabled}=require('./adaptive-learning-engine-beta-api.cjs');
const {resolveCleanupStore}=require('./adaptive-learning-engine-beta-privacy.cjs');
const {createHash}=require('node:crypto');
const path='/api/adaptive-learning-engine-beta/study';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const err=(code,status)=>Object.assign(Error(code),{code,status});
// Preview uses real registry only. Do not mint approvals or enable paid model calls.
// Full governed reference/model repository injection remains a trusted server task.
function createPreviewService({db,verify,editor=createEditor(),workerFactory=createWorker}){
 const authorize=async({operation})=>['dispatch','enqueue','worker','prefetch'].includes(operation);
 const queue=Q.createQueue({db,verify,authorize,editor});
 const registry=(kind,id)=>Q.registryRef(db,kind,id);
 const repo={
  readPolicy:async()=>(await registry('policy','current').get()).data(),
  lookupRights:async(id)=>(await registry('rights',id).get()).data(),
  loadPool:async()=>{
   const rows=await db.collection('adaptiveEngineBetaV1_registry').where('question.validationStatus','==','approved').limit(257).get();
   if(rows.size>256)throw err('study-pool-capacity',503);
   return {revision:1,entries:rows.docs.map(x=>x.data())};
  },
  loadHistory:async(_session,owner)=>(await db.collection('adaptiveEngineBetaV1_dispatchState').doc(hash([owner,'recent'])).get()).data()??{revision:0,recent:[]},
  loadState:async()=>null,loadMetrics:async()=>[],loadSupply:async()=>[],
  loadTiming:async(_session,owner,scope)=>{
   const page=await db.collection('adaptiveEngineBetaV1_attempt').where('ownerId','==',owner).where('scopeId','==',scope.scopeId).where('scopeRevision','==',scope.scopeRevision).orderBy('createdAt','desc').limit(20).get();
   const times=page.docs.map(x=>x.data()).filter(x=>['correct','incorrect'].includes(x.result)&&Number.isSafeInteger(x.durationMs)&&x.durationMs>0).map(x=>Math.min(120000,x.durationMs)).sort((a,b)=>a-b);
   return {answerMs:times.length?times[Math.floor(times.length/2)]:15000,prepareMs:15000};
  }
 };
 const worker=workerFactory({db,verify,authorize,editor,repo,modelAuthorize:()=>false});
 return {queue,worker};
}
function createHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req),serviceFactory=()=>{
 if(env.GAME_DATA_BACKEND!=='d1'||env.ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED!=='1')throw err('study-storage-unavailable',503);
 return createPreviewService({db:resolveCleanupStore(env),verify});
}}={}){
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!betaEnabled(env))return res.status(404).json({ok:false});
  try{
   const owner=await verify(req);if(!C.isUid(owner))throw err('study-unauthenticated',401);
   const b=req.body,common=['action','scopeId','scopeRevision'];
   if(!b||!C.isId(b.scopeId)||!Number.isSafeInteger(b.scopeRevision)||b.scopeRevision<1)throw err('study-request-invalid',400);
   if(!((['next','prefetch','history'].includes(b.action)&&exact(b,common))||(b.action==='answer'&&exact(b,[...common,'presentationId','submission']))||(b.action==='skip'&&exact(b,[...common,'presentationId']))))throw err('study-request-invalid',400);
   const {queue,worker}=await serviceFactory(),session=await queue.forRequest(req);
   let result;
   if(b.action==='next'){
    result=await session.nextStudy(b.scopeId,b.scopeRevision);
    if(result.status==='preparing'){
     await worker.tick([{req,scopeId:b.scopeId,scopeRevision:b.scopeRevision,sessionId:Q.studySessionId(b.scopeId,b.scopeRevision)}]);
     result=await session.nextStudy(b.scopeId,b.scopeRevision);
    }
   }else if(b.action==='prefetch'){
    await worker.tick([{req,scopeId:b.scopeId,scopeRevision:b.scopeRevision,sessionId:Q.studySessionId(b.scopeId,b.scopeRevision)}]);
    result={status:'requested'};
   }else if(b.action==='history')result=await session.studyHistory(b.scopeId,b.scopeRevision);
   else result=await session.finishStudy(b.scopeId,b.scopeRevision,b.presentationId,b.action,b.action==='answer'?b.submission:null);
   if(!betaEnabled(env)||await verify(req)!==owner)throw err('study-unauthenticated',403);
   return res.json({ok:true,...result});
  }catch(e){
   const status=[400,401,403,404,409,429].includes(e?.status)?e.status:503;
   return res.status(status).json({ok:false,error:status===503?'study-unavailable':typeof e?.code==='string'?e.code:'study-request-failed'});
  }
 };
}
function register(app,options){app.post(path,createHandler(options));}
module.exports={path,createHandler,createPreviewService,register};
