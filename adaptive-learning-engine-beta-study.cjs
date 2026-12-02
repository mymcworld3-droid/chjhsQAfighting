'use strict';
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Q=require('./adaptive-learning-engine-beta-queue.cjs');
const {createWorker}=require('./adaptive-learning-engine-beta-prefetch.cjs');
const {createEditor}=require('./adaptive-learning-engine-beta-scope-editor.cjs');
const Ledger=require('./adaptive-learning-engine-beta-study-ledger.cjs');
const {createReferenceCacheService}=require('./adaptive-learning-engine-beta-reference-cache.cjs');
const {betaEnabled,betaConfiguration,productionStorageConfigured}=require('./adaptive-learning-engine-beta-api.cjs');
const {resolveCleanupStore}=require('./adaptive-learning-engine-beta-privacy.cjs');
const {createHash}=require('node:crypto');
const path='/api/adaptive-learning-engine-beta/study';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const err=(code,status)=>Object.assign(Error(code),{code,status});
// Preview uses real registry only. Do not mint approvals or enable paid model calls.
// Full governed reference/model repository injection remains a trusted server task.
function createPreviewService({db,verify,editor=createEditor(),workerFactory=createWorker,referenceRegistry=null,signedStudySupply=null,trustedRegistry=null,strictProduction=false,modelAuthorize=()=>false,router,teacherReader,transactionalTeacherReader,runtimeOriginals=false}){
 const authorize=async({operation})=>['dispatch','enqueue','worker','prefetch'].includes(operation);
 const registryVerifier=runtimeOriginals?require('./adaptive-learning-engine-beta-runtime.cjs').verifyPrivateReview:strictProduction?(trustedRegistry?.verifyDelivery??(()=>{throw err('queue-signed-evidence-unavailable',409);})):undefined;
 const editorForTransaction=strictProduction?trustedRegistry?.editorForTransaction:undefined;
 const reviewerAuthorize=strictProduction?(trustedRegistry?.reviewerAuthorize??(()=>null)):undefined;
 const queue=Q.createQueue({db,verify,authorize,editor,editorForTransaction,registryVerifier,reviewerAuthorize,transactionalTeacherReader});
 const registry=(kind,id)=>Q.registryRef(db,kind,id);
 const readRegistry=async(kind,id)=>(await registry(kind,id).get()).data();
 // Independent, server-authored reference registry only; missing receipts deny access.
 const references=referenceRegistry??{
  authorize:async()=>{const p=await readRegistry('patternAuthorization','current');return p?.revoked===false&&Number.isSafeInteger(p.validUntil)&&p.validUntil>Date.now()?p.permissions:null;},
  readRevision:async target=>(await readRegistry('patternCatalog',hash(target)))?.revision,
  loadApproved:async(target,revision)=>{
   const x=await readRegistry('patternCatalog',hash(target));
   if(x?.revision!==revision||!Array.isArray(x.rows)||x.rows.length>24)throw err('study-reference-unavailable',503);
   return {revision,complete:x.complete===true,rows:x.rows.map(row=>({...row,document:{...row.document,bytes:Buffer.from(row.document.bytesBase64??'','base64')}}))};
  },
  lookupSource:id=>readRegistry('source',id),lookupReview:id=>readRegistry('patternReview',id),lookupPatternReview:id=>readRegistry('patternSemantic',id)
 };
 const cache=createReferenceCacheService({editor,teacherReader,...references});
 const repo={
  readPolicy:strictProduction?(trustedRegistry?.readPolicy??(()=>null)):async()=>(await registry('policy','current').get()).data(),
  lookupRights:strictProduction?(trustedRegistry?.lookupRights??(()=>null)):async(id)=>(await registry('rights',id).get()).data(),
  loadPool:async()=>{
   const rows=await db.collection('adaptiveEngineBetaV1_registry').where('question.validationStatus','==','approved').limit(257).get();
   if(rows.size>256)throw err('study-pool-capacity',503);
   return {revision:1,entries:rows.docs.map(x=>x.data())};
  },
  loadHistory:async(_session,owner)=>(await db.collection('adaptiveEngineBetaV1_dispatchState').doc(hash([owner,'recent'])).get()).data()??{revision:0,recent:[]},
  loadState:(session,owner,request,binding)=>Ledger.loadState(db,session,owner,request,binding),loadMetrics:(session,owner,request)=>Ledger.loadMetrics(db,session,owner,request),loadSupply:signedStudySupply??(async(targets,modes)=>{
   // A trusted registry supplies abstract scheduler descriptors only, never client-provided or raw reference text.
   const pool=await readRegistry('studySupply','current');
   if(!pool||pool.revoked!==false||!Number.isSafeInteger(pool.validUntil)||pool.validUntil<=Date.now()||!Array.isArray(pool.candidates)||pool.candidates.length>512)return [];
   return pool.candidates.filter(c=>Array.isArray(c?.links)&&c.links.every(l=>targets.some(t=>t.conceptId===l.conceptId&&t.revision===l.revision&&t.graphHash===l.graphHash))&&modes.includes(c.assessmentMode));
  }),
  loadTiming:async(_session,owner,scope)=>{
   const page=await db.collection('adaptiveEngineBetaV1_attempt').where('ownerId','==',owner).where('scopeId','==',scope.scopeId).where('scopeRevision','==',scope.scopeRevision).orderBy('createdAt','desc').limit(20).get();
   const times=page.docs.map(x=>x.data()).filter(x=>['correct','incorrect'].includes(x.result)&&Number.isSafeInteger(x.durationMs)&&x.durationMs>0).map(x=>Math.min(120000,x.durationMs)).sort((a,b)=>a-b);
   return {answerMs:times.length?times[Math.floor(times.length/2)]:15000,prepareMs:15000};
  }
 };
 const worker=workerFactory({db,verify,authorize,editor,editorForTransaction,registryVerifier,teacherReader,transactionalTeacherReader,cache,repo,modelAuthorize,router,runtimeOriginals});
 return {queue,worker};
}
function createProductionService({env=process.env,verify,db,router:injectedRouter}={}){
 if(env.GAME_DATA_BACKEND!=='d1'||env.GAME_DATA_MAINTENANCE==='1'||(env.NODE_ENV==='production'&&!productionStorageConfigured(env)))throw err('beta-storage-not-configured',503);
 db=db??resolveCleanupStore(env);const trusted=require('./adaptive-learning-engine-beta-trusted-registry.cjs');
 const registry=trusted.productionRegistry(env,db);
 const {createTeacherReader,createTransactionalTeacherReader}=require('./adaptive-learning-engine-beta-scope-inputs.cjs');
 const teacherReader=createTeacherReader({resolve:()=>db}),transactionalTeacherReader=createTransactionalTeacherReader({db});
 const runtime=require('./adaptive-learning-engine-beta-runtime.cjs'),editor=trusted.productionEditor(env);
 const router=injectedRouter??(registry?trusted.productionModelRouter(env):require('./ai-router.js'));
 const referenceRegistry=registry?.referenceRegistry??{authorize:()=>false,readRevision:()=>null,loadApproved:()=>null,lookupSource:()=>null,lookupReview:()=>null,lookupPatternReview:()=>null};
 return createPreviewService({db,verify,editor,referenceRegistry,trustedRegistry:registry,strictProduction:true,router,teacherReader,transactionalTeacherReader,runtimeOriginals:!registry,signedStudySupply:registry?.referenceRegistry.loadStudySupply??((...args)=>runtime.loadSupply(editor,...args)),modelAuthorize:registry?registry.modelAuthorize:()=>runtime.permission(env)});
}
function createHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req),serviceFactory=()=>createProductionService({env,verify})}={}){
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!betaEnabled(env))return res.status(404).json({ok:false});
  try{
   const owner=await verify(req);if(!C.isUid(owner))throw err('study-unauthenticated',401);
   const b=req.body,common=['action','scopeId','scopeRevision'];
   if(['review-list','review-task','review-vote'].includes(b?.action)){
    const fields=['action','questionHash','issueType'];if(!exact(b,b.action==='review-vote'?[...fields,'decision','reason','globalIsolation']:b.action==='review-list'?['action']:fields))throw err('study-request-invalid',400);
    const {queue}=await serviceFactory(),result=await queue.reviewStudy(req,b);
    if(!betaEnabled(env)||await verify(req)!==owner)throw err('study-unauthenticated',403);
    return res.json({ok:true,...result});
   }
   if(!b||!C.isId(b.scopeId)||!Number.isSafeInteger(b.scopeRevision)||b.scopeRevision<1)throw err('study-request-invalid',400);
   if(!((['next','prefetch','history','undo-exclusion'].includes(b.action)&&exact(b,common))||(b.action==='report'&&exact(b,[...common,'presentationId','issueType','description']))||(b.action==='report-status'&&exact(b,[...common,'reportId']))||(b.action==='exclude'&&exact(b,[...common,'reportId','conceptId','phrase']))||(b.action==='answer'&&exact(b,[...common,'presentationId','submission']))||(['skip','hint'].includes(b.action)&&exact(b,[...common,'presentationId']))))throw err('study-request-invalid',400);
   const {queue,worker}=await serviceFactory(),session=await queue.forRequest(req);
   let result;
   const preparationReason=()=>{const configuration=betaConfiguration(env);return !configuration.modelConfigured?'model-configuration-missing':null;};
   if(b.action==='next'){
    result=await session.nextStudy(b.scopeId,b.scopeRevision);
    if(result.status==='preparing'){
     const prepared=await worker.tick([{req,scopeId:b.scopeId,scopeRevision:b.scopeRevision,sessionId:Q.studySessionId(b.scopeId,b.scopeRevision)}]);
     result=await session.nextStudy(b.scopeId,b.scopeRevision);
     if(result.status==='preparing')result={...result,preparationStatus:prepared?.[0]?.status??'preparing',...(env.NODE_ENV==='production'?{configurationNotice:preparationReason()}:{})};
    }
   }else if(b.action==='prefetch'){
    await worker.tick([{req,scopeId:b.scopeId,scopeRevision:b.scopeRevision,sessionId:Q.studySessionId(b.scopeId,b.scopeRevision)}]);
    result={status:'requested'};
   }else if(b.action==='history')result=await session.studyHistory(b.scopeId,b.scopeRevision);
   else if(b.action==='hint')result=await session.studyHint(b.scopeId,b.scopeRevision,b.presentationId);
   else if(b.action==='report')result=await session.studyReport(b.scopeId,b.scopeRevision,b.presentationId,b.issueType,b.description);
   else if(b.action==='report-status')result=await session.studyReportStatus(b.scopeId,b.scopeRevision,b.reportId);
   else if(b.action==='exclude')result=await session.studyExclude(b.scopeId,b.scopeRevision,b.reportId,b.conceptId,b.phrase);
   else if(b.action==='undo-exclusion')result=await session.studyUndoScope(b.scopeId,b.scopeRevision);
   else result=await session.finishStudy(b.scopeId,b.scopeRevision,b.presentationId,b.action,b.action==='answer'?b.submission:null);
   if(!betaEnabled(env)||await verify(req)!==owner)throw err('study-unauthenticated',403);
   return res.json({ok:true,...result});
  }catch(e){
   const status=[400,401,403,404,409,429].includes(e?.status)?e.status:503;
   return res.status(status).json({ok:false,error:status===503?(e?.code==='beta-storage-not-configured'?e.code:'study-unavailable'):typeof e?.code==='string'?e.code:'study-request-failed'});
  }
 };
}
function register(app,options){app.post(path,createHandler(options));}
module.exports={path,createHandler,createPreviewService,createProductionService,register};
