'use strict';
// Stage19: D1 A document transactions; internal API, no provider calls,
// no approval producer, no client route. All inputs are trusted orchestration.
const {createHash,randomUUID}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const {requireD1}=require('./adaptive-learning-engine-beta-store.cjs');
const G=require('./adaptive-learning-engine-beta-governance.cjs');
const {verifyRegistryEvidence}=require('./adaptive-learning-engine-beta-registry-evidence.cjs');
const S=require('./adaptive-learning-engine-beta-reference-search.cjs');
const K=require('./adaptive-learning-engine-beta-knowledge.cjs');
const Cache=require('./adaptive-learning-engine-beta-reference-cache.cjs');
const {grade}=require('./adaptive-learning-engine-beta-grading.cjs');
const Ledger=require('./adaptive-learning-engine-beta-study-ledger.cjs');
const Reports=require('./adaptive-learning-engine-beta-report.cjs');
const {betaCompensation}=require('./question-report-api.cjs');
const Gold=require('./public/cultivation/answer-gold-rules.js');
const Growth=require('./public/cultivation/nascent-growth.js');
const Manuals=require('./public/cultivation/manual-rules.js');
const AnswerBonus=require('./public/cultivation/answer-cultivation-bonus.js');
const Quest=require('./public/cultivation/quest-rules.js');
const RealmGate=require('./realm-dungeon-gate.cjs');
const withdrawn=e=>['queue-governance-unavailable','queue-rights-unavailable','queue-evidence-changed','queue-reference-withdrawn','queue-source-withdrawn','queue-question-boundary-mismatch','queue-question-scope-mismatch','queue-signed-evidence-unavailable','scope-graph-changed','reference-evidence-changed','reference-personal-boundary','reference-concept-unconfirmed','reference-concept-unresolved','teacher-scope-changed','teacher-scope-forbidden','teacher-scope-unavailable'].includes(e?.code);
const VERSION='beta-queue-v1',LEASE_MS=60000,MAX_RETRIES=3,MAX_ACTIVE=10;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const studySessionId=(scopeId,revision)=>'study:'+hash([scopeId,revision]);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(i=>Object.hasOwn(x,i));
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const fail=(code,status=409)=>{throw Object.assign(Error(code),{code,status});};
const col=k=>'adaptiveEngineBetaV1_'+k;
const privateRef=(db,k,owner,id)=>db.collection(col(k)).doc(hash([owner,id]));
// Fixed server-owned registry heads; missing/unverified/expired records deny.
// Writers for real approved receipts are NOT implemented by this module.
const registryRef=(db,k,id)=>db.collection(col('registry')).doc(hash([k,id]));
const active=['queued','fetching','generating','validating','ready'];
const leased=['fetching','generating','validating'];
const read=async(tx,ref)=>(await tx.get(ref)).data()??null;
const meta=w=>({id:w.id,state:w.state,scopeId:w.scopeId,scopeRevision:w.scopeRevision,sessionId:w.sessionId,retryCount:w.retryCount,leaseUntil:w.leaseUntil,updatedAt:w.updatedAt});
function reset(w,at,reason){
 const retry=w.retryCount<MAX_RETRIES;
 return {...w,state:retry?'queued':'failed',retryCount:retry?w.retryCount+1:w.retryCount,lease:null,leaseUntil:null,claimKey:null,lastOp:null,updatedAt:at,failure:reason};
}
function createQueue({db,verify,authorize=()=>false,editor,editorForTransaction,registryVerifier=verifyRegistryEvidence,reviewerAuthorize,transactionalTeacherReader,now=Date.now,uuid=randomUUID}={}){
 requireD1(db);
 if(typeof verify!=='function'||typeof authorize!=='function'||typeof now!=='function'||typeof uuid!=='function')throw TypeError('trusted queue dependencies required');
 const clock=()=>{const t=now();if(!int(t)||t>Number.MAX_SAFE_INTEGER-LEASE_MS)fail('queue-clock-invalid',503);return t;};
 const ref=(k,o,id)=>privateRef(db,k,o,id);
 const currentEditor=tx=>editorForTransaction?editorForTransaction(tx):editor;
 async function permission(req,owner,operation){
  if(await verify(req)!==owner||await authorize({operation,owner})!==true)fail('queue-not-authorized',403);
 }
 async function player(tx,owner){
  if(!(await tx.get(db.collection('users').doc(owner))).exists||(await tx.get(db.collection(col('deletionFence')).doc(hash(['delete',owner])))).exists)fail('queue-owner-unavailable',403);
 }
 async function scope(tx,owner,id,revision){
  const h=await read(tx,ref('scopeHead',owner,id));
  if(h?.schemaVersion!==C.VERSION||h.ownerId!==owner||h.scopeId!==id||!int(h.revision,1)||(revision!=null&&h.revision!==revision))fail('queue-stale-scope');
  const s=C.validate('scope',await read(tx,ref('scope',owner,id+':'+h.revision)));
  if(s.ownerId!==owner||s.scopeId!==id||s.revision!==h.revision||!['confirmed','partial'].includes(s.resolutionStatus))fail('queue-scope-invalid');
  return s;
 }
 async function work(tx,owner,id){
  if(!C.isId(id))fail('queue-invalid-id',400);
  const w=await read(tx,ref('work',owner,id));
  if(!w||w.ownerId!==owner||w.id!==id||w.version!==VERSION||!C.isId(w.scopeId)||!int(w.scopeRevision,1)||!C.isId(w.sessionId))fail('queue-work-unavailable',404);
  return w;
 }
 async function targets(tx,owner,s,ids,mode){
  const session={read:async(k,id)=>k==='scope'&&id===s.scopeId?structuredClone(s):null};
  const teacherReader=async(o,assignment)=>{
   if(o!==owner||typeof transactionalTeacherReader!=='function')fail('queue-teacher-evidence-unavailable',503);
   // Must use tx reads against authoritative D1 A records, never external API.
   return transactionalTeacherReader(tx,o,assignment);
  };
  const values=[];
  for(const conceptId of ids)values.push(await S.resolveTarget(session,owner,{scopeId:s.scopeId,scopeRevision:s.revision,conceptId,assessmentMode:mode},{editor:currentEditor(tx),teacherReader,allowCatalogPractice:true}));
  return values;
 }
 async function checkScope(tx,owner,s,w,q=null,quality=null){
  if(!Array.isArray(w.conceptIds)||new Set(w.conceptIds).size!==w.conceptIds.length||w.conceptIds.length<1||w.conceptIds.length>4||!w.conceptIds.every(i=>s.confirmedConceptIds.includes(i))||!s.assessmentModes.includes(w.assessmentMode))fail('queue-outside-scope');
  const ts=await targets(tx,owner,s,w.conceptIds,w.assessmentMode);
  if(!q)return;
  if(!same(q.conceptIds,w.conceptIds)||q.assessmentMode!==w.assessmentMode||q.difficulty!==w.difficulty||q.prerequisiteSkills.length>12||new Set(ts.map(t=>t.book.bookId)).size!==1||!q.scopeCompatibility.some(c=>c.editionId===ts[0].book.bookId&&c.concepts.length===ts.length&&c.concepts.every(x=>q.conceptIds.includes(x.conceptId)&&s.conceptVersions.some(v=>v.conceptId===x.conceptId&&v.revision===x.revision))))fail('queue-question-scope-mismatch');
  const tools=[];
  for(const id of q.prerequisiteSkills){
   let found=null;
   for(const mode of s.assessmentModes){try{found=(await targets(tx,owner,s,[id],mode))[0];break;}catch(e){if(!['reference-concept-unconfirmed','reference-personal-boundary','reference-concept-unresolved'].includes(e?.code))throw e;}}
   if(!found)fail('queue-prerequisite-mismatch');tools.push(found);
  }
  const nodes=[...new Map([...ts,...tools].flatMap(t=>[t.node,t.parent]).map(n=>[n.id,n])).values()];
  if(!ts.every(t=>K.checkBoundary({concepts:nodes},{skillId:t.node.id,confirmedIds:[...q.conceptIds,...q.prerequisiteSkills],assessmentMode:q.assessmentMode,requiredConceptIds:[...q.conceptIds,...q.prerequisiteSkills],text:[q.stem,...q.options,q.solution].join('\n')}).allowed))fail('queue-question-boundary-mismatch');
  if(quality&&!quality.prerequisiteTools.every(x=>[...ts,...tools].some(t=>t.node.prerequisiteTools.includes(x))))fail('queue-prerequisite-mismatch');
 }
 function candidate(input){
  if(!exact(input,['question','templateProof','referenceProofs']))fail('queue-candidate-invalid',400);
  const q=C.validate('question',input.question),t=input.templateProof,r=input.referenceProofs;
  if(q.validationStatus!=='pending'||q.validatorVersion!==null||!['reference_guided_original','parametric_verified','verified_original_no_reference'].includes(q.sourceKind)||!Array.isArray(r)||r.length>3||!same(r.map(x=>x?.referenceId),q.referenceIds)||!r.every(x=>exact(x,['referenceId','snapshotHash'])&&hex(x.referenceId)&&hex(x.snapshotHash))||(q.sourceKind==='parametric_verified'?!(exact(t,['templateId','templateVersion','seed'])&&C.isId(t.templateId)&&t.templateVersion===q.generatorVersion&&hex(t.seed)):t!==null))fail('queue-candidate-invalid',400);
  return {question:q,templateProof:structuredClone(t),referenceProofs:structuredClone(r)};
 }
 const candidateHash=c=>hash([c.question,c.templateProof,c.referenceProofs]);
 async function registry(tx,w,at){
  const c=w.candidate;
  if(!c||candidateHash(candidate(c))!==w.candidateHash)fail('queue-candidate-corrupt');
  return registryVerifier((kind,id)=>read(tx,registryRef(db,kind,id)),c,w.candidateHash,at,w.reviewEvidence??null);
 }
 function assertLease(w,token,at){
  if(!leased.includes(w.state)||w.lease!==token||!C.isId(token)||!int(w.leaseUntil,at+1))fail('queue-lease-lost');
 }
 async function forRequest(req){
  const owner=await verify(req);if(!C.isUid(owner))fail('queue-not-authorized',403);
  // Verify on every transaction retry; no model/network side effects in callbacks.
  const run=(operation,fn)=>db.runTransaction(async tx=>{
   await permission(req,owner,operation);await player(tx,owner);
   let result;
   try{result=await fn(tx);}
   catch(e){
    if(e?.code!=='aborted')await tx.assertReadVersions();
    throw e;
   }
   // A no-write return must also describe a consistent snapshot. In
   // particular an empty ready queue can race with another device's dispatch.
   if(!tx.writes.length)await tx.assertReadVersions();
   return result;
  });
  const reportRef=id=>ref('report',owner,id);
  const metaRef=id=>ref('studyReportMeta',owner,id);
  const correctionRef=id=>ref('studyCorrection',owner,id);
  const wrongRef=qh=>registryRef(db,'studyWrongQuestion',qh);
  async function historicalScope(tx,id,revision){
   const value=await read(tx,ref('scope',owner,id+':'+revision));
   if(!value||value.ownerId!==owner||value.scopeId!==id||value.revision!==revision)fail('study-scope-invalid',404);
   return C.validate('scope',value);
  }
  async function studyReceipt(tx,id,revision,pid){
   const target=ref('delivery',owner,pid),receipt=await read(tx,target);
   if(!receipt||receipt.ownerId!==owner||receipt.scopeId!==id||receipt.scopeRevision!==revision||receipt.sessionId!==studySessionId(id,revision)||receipt.id!==pid)fail('study-presentation-unavailable',404);
   const w=await work(tx,owner,receipt.workId);
   if(w.scopeId!==id||w.scopeRevision!==revision||w.dispatchKey!==pid||!w.candidate?.question||w.candidate.question.questionId!==receipt.questionId||w.candidate.question.revision!==receipt.questionRevision)fail('study-presentation-unavailable',404);
   return {target,receipt,w};
  }
  async function confirmedWrong(tx,receipt){
   const proof=await read(tx,wrongRef(receipt.questionHash));
   return proof?.questionHash===receipt.questionHash&&proof.questionId===receipt.questionId&&proof.questionRevision===receipt.questionRevision&&Reports.reviewEvidence(proof.evidence,receipt.questionHash,proof.evidence?.issueType,clock())?.status==='confirmed';
  }
  // Bounded durable replay. Each page atomically corrects receipts and saves
  // its cursor + partial model. The public model is replaced only at completion.
  // Global epoch changes restart replay; an interrupted request resumes safely.
  const PAGE=64,MAX_PAGES=4;
  const rebuildRef=s=>ref('studyRebuild',owner,s.scopeId+':'+s.revision);
  async function epoch(tx){const v=await read(tx,registryRef(db,'studyWrongEpoch','current'));if(v&&!int(v.revision))fail('study-correction-evidence');return v?.revision??0;}
  async function rebuildRow(tx,s){
   const target=rebuildRef(s),row=await read(tx,target);
   if(row&&(row.ownerId!==owner||row.scopeId!==s.scopeId||row.scopeRevision!==s.revision||!int(row.epoch)))fail('study-correction-evidence');
   return {target,row};
  }
  async function ensureReconciled(tx,s){
   const {row}=await rebuildRow(tx,s);
   if(!row||row.dirty||!row.complete||row.epoch!==await epoch(tx))fail('study-correction-pending',409);
  }
  async function reconcilePage(tx,s){
   const {target,row}=await rebuildRow(tx,s),revision=await epoch(tx);
   if(row?.complete&&!row.dirty&&row.epoch===revision)return true;
   const resume=row&&!row.dirty&&!row.complete&&row.epoch===revision;
   const next=resume?structuredClone(row.partial):await Ledger.beginCorrection(tx,db,owner,s);
   const phase=resume?(row.phase??'legacy'):'legacy',order=phase==='legacy'?'at':'sequence';
   // Stage22 did not persist sequence; its events predate stage23. Preserve
   // deterministic legacy time ordering, then use true ledger sequence.
   let query=db.collection(col('studyEvent')).where('ownerId','==',owner).where('scopeId','==',s.scopeId).where('scopeRevision','==',s.revision).where('kind','==','answered').where('sequence',phase==='legacy'?'==':'>',phase==='legacy'?null:0).orderBy(order).orderBy('__name__').limit(PAGE);
   if(resume&&row.cursor)query=query.startAfter(...row.cursor);
   const page=await tx.get(query),invalidIds=new Set(),events=[];
   for(const doc of page.docs){
    const ev=doc.data();
    if(ev.ownerId!==owner||ev.scopeId!==s.scopeId||ev.scopeRevision!==s.revision||!C.isId(ev.presentationId)||!int(ev.at))fail('study-correction-evidence');
    const aRef=ref('attempt',owner,ev.presentationId),a=C.validate('attempt',await read(tx,aRef));
    const receiptRef=ref('delivery',owner,ev.presentationId),receipt=await read(tx,receiptRef);
    if(a.ownerId!==owner||a.scopeId!==s.scopeId||a.scopeRevision!==s.revision||a.id!==ev.presentationId||a.questionId!==ev.questionId||a.questionRevision!==ev.questionRevision||!receipt||receipt.ownerId!==owner||receipt.scopeId!==s.scopeId||receipt.scopeRevision!==s.revision||receipt.id!==a.id||receipt.questionId!==a.questionId||receipt.questionRevision!==a.questionRevision||receipt.terminal?.result!==a.result)fail('study-correction-evidence');
    if(a.result==='invalid'){invalidIds.add(a.id);continue;}
    if(!['correct','incorrect'].includes(a.result)||a.result!==ev.result)fail('study-correction-evidence');
    const local=await read(tx,ref('studyLocalWrong',owner,a.id));
    if(local&&(local.ownerId!==owner||local.scopeId!==s.scopeId||local.scopeRevision!==s.revision||local.questionHash!==receipt.questionHash))fail('study-correction-evidence');
    if(local||await confirmedWrong(tx,receipt)){
     invalidIds.add(a.id);
     const cr=correctionRef(a.id);if(await read(tx,cr))fail('study-correction-conflict');
     tx.set(cr,{version:1,ownerId:owner,id:a.id,scopeId:s.scopeId,scopeRevision:s.revision,questionHash:receipt.questionHash,originalResult:a.result,originalTerminal:receipt.terminal,createdAt:clock()});
     tx.set(aRef,{...a,result:'invalid'});tx.set(receiptRef,{...receipt,terminal:{...receipt.terminal,result:'invalid'}});
     continue;
    }
    if(!ev.role){const w=await read(tx,ref('work',owner,receipt.workId));ev.role=w?.schedulerSelection?.role??'coverage';}
    events.push(ev);
   }
   Ledger.replay(next,events,invalidIds);
   const hr=ref('dispatchState',owner,'recent'),history=await read(tx,hr);
   if(invalidIds.size&&history?.ownerId===owner&&Array.isArray(history.recent)&&history.recent.some(x=>invalidIds.has(x.presentationId)&&x.outcome!=='invalid'))tx.set(hr,{...history,revision:history.revision+1,recent:history.recent.map(x=>invalidIds.has(x.presentationId)?{...x,outcome:'invalid'}:x)});
   const exhausted=page.size<PAGE,complete=exhausted&&phase==='sequenced',last=page.docs.at(-1);
   if(complete)await Ledger.finishCorrection(tx,db,owner,s,next);
   tx.set(target,{ownerId:owner,scopeId:s.scopeId,scopeRevision:s.revision,epoch:revision,complete,dirty:false,phase:exhausted?'sequenced':phase,cursor:exhausted?null:[last.data()[order],last.id],partial:complete?null:next});
   return complete;
  }
  async function reconcileCurrent(id,revision,historical=false){
   for(let i=0;i<MAX_PAGES;i++){
    const done=await run('dispatch',async tx=>{const s=historical?await historicalScope(tx,id,revision):await scope(tx,owner,id,revision);return reconcilePage(tx,s);});
    if(done)return true;
   }
   return false;
  }
  async function markLocalWrong(tx,s,receipt){
   const target=ref('studyLocalWrong',owner,receipt.id);
   if(await read(tx,target))return;
   tx.set(target,{ownerId:owner,scopeId:s.scopeId,scopeRevision:s.revision,questionHash:receipt.questionHash});
   const {target:checkpoint,row}=await rebuildRow(tx,s);
   tx.set(checkpoint,{ownerId:owner,scopeId:s.scopeId,scopeRevision:s.revision,epoch:row?.epoch??0,complete:false,dirty:true,cursor:null,partial:null});
  }
  async function replaceScope(tx,s,next){
   const target=ref('scope',owner,s.scopeId+':'+next.revision);
   if(await read(tx,target))fail('queue-stale-scope');
   const headRef=ref('studyHead',owner,studySessionId(s.scopeId,s.revision)),head=await read(tx,headRef);
   if(head?.active){
    const {target:receiptRef,receipt,w}=await studyReceipt(tx,s.scopeId,s.revision,head.active.presentationId);
    await invalidateStudy(tx,s,w,head,headRef,receipt,receiptRef,clock());
   }
   const rows=await tx.get(db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',s.scopeId).where('scopeRevision','==',s.revision).where('state','in',active).limit(MAX_ACTIVE+1));
   if(rows.size>MAX_ACTIVE)fail('queue-capacity');
   for(const row of rows.docs){const w=row.data();tx.set(row.ref,{...w,state:'cancelled',lease:null,leaseUntil:null,claimKey:null,lastOp:null,updatedAt:clock(),failure:'stale-scope'});}
   tx.set(target,next);tx.set(ref('scopeHead',owner,s.scopeId),{schemaVersion:C.VERSION,ownerId:owner,scopeId:s.scopeId,revision:next.revision});
   return next;
  }
  async function dispatchTx(tx,id,key,study=false,gameBinding=undefined){
     const w=await work(tx,owner,id),s=await scope(tx,owner,w.scopeId,w.scopeRevision),at=clock();
     if(!['ready','presented'].includes(w.state))fail('queue-not-ready');
     const verified=await registry(tx,w,at),q=verified.question;
     if(w.readyEvidence!==verified.evidenceHash)fail('queue-evidence-changed');
     await checkScope(tx,owner,s,w,q,verified.e.qualityAssessment);
     const receiptId='dispatch:'+hash([owner,w.scopeId,w.scopeRevision,w.sessionId,key]),receiptRef=ref('delivery',owner,receiptId),previous=await read(tx,receiptRef);
     const historyRef=ref('dispatchState',owner,'recent'),h=await read(tx,historyRef)??{version:VERSION,ownerId:owner,revision:0,recent:[]};
     if(h.ownerId!==owner||h.version!==VERSION||!int(h.revision)||!Array.isArray(h.recent)||h.recent.length>20||h.recent.some(x=>!C.isId(x.questionId)||!int(x.questionRevision,1)||!hex(x.questionHash)||!G.validFingerprint(x.fingerprints)))fail('queue-history-invalid');
     const output={presentationId:receiptId,questionId:q.questionId,questionRevision:q.revision,type:q.type,stem:q.stem,options:[...q.options]};
     if(previous){
      if(previous.ownerId!==owner||previous.id!==receiptId||previous.workId!==w.id||previous.questionHash!==verified.questionHash||previous.evidenceHash!==verified.evidenceHash||w.state!=='presented'||w.dispatchKey!==receiptId)fail('queue-idempotency-conflict');
      tx.set(receiptRef,gameBinding===undefined?previous:{...previous,gameBinding});return output;
     }
     if(w.state!=='ready'||w.dispatchKey!==null)fail('queue-already-presented');
     if(study&&!await Ledger.admissible(tx,db,owner,s,q,verified.e.qualityAssessment))fail('study-replan-needed');
     if(!G.recentDecision(q,verified.e.qualityAssessment,h,at).allowed)fail('queue-recent-duplicate');
     const row={questionId:q.questionId,questionRevision:q.revision,questionHash:verified.questionHash,structureFingerprint:q.structureFingerprint,stemHashes:Cache.stemFingerprints(q.stem),fingerprints:G.fingerprints(q,verified.e.qualityAssessment),outcome:'presented',presentationId:receiptId,scopeId:w.scopeId,scopeRevision:w.scopeRevision,sessionId:w.sessionId,at};
     const next={...h,revision:h.revision+1,recent:[...h.recent,row].slice(-20)};
     if(h.reviewIntent?.questionHash===verified.questionHash)delete next.reviewIntent;
     tx.set(historyRef,next);
     tx.set(receiptRef,{version:VERSION,ownerId:owner,id:receiptId,workId:w.id,scopeId:w.scopeId,scopeRevision:w.scopeRevision,sessionId:w.sessionId,questionId:q.questionId,questionRevision:q.revision,questionHash:verified.questionHash,evidenceHash:verified.evidenceHash,createdAt:at,...(gameBinding===undefined?{}:{gameBinding})});
     tx.set(ref('work',owner,id),{...w,state:'presented',dispatchKey:receiptId,updatedAt:at});
     return output;
  }
  async function invalidateStudy(tx,s,w,head,headRef,receipt,receiptRef,at){
   if(receipt.terminal)return;
   const eventId=receipt.id+':terminal',eventRef=ref('studyEvent',owner,eventId);
   if(await read(tx,eventRef))fail('study-event-conflict');
   await Ledger.terminal(tx,db,owner,s,head.active?.sequence,'invalid',at,[]);
   const durationMs=Math.max(0,at-receipt.createdAt);
   const attempt=C.validate('attempt',{schemaVersion:C.VERSION,createdAt:at,ownerId:owner,id:receipt.id,scopeId:w.scopeId,scopeRevision:w.scopeRevision,sessionId:w.sessionId,questionId:receipt.questionId,questionRevision:receipt.questionRevision,idempotencyKey:receipt.id,conceptIds:w.conceptIds,difficulty:w.difficulty,result:'invalid',hintCount:0,durationMs});
   const attemptRef=ref('attempt',owner,receipt.id);
   if(await read(tx,attemptRef))fail('study-attempt-conflict');
   tx.set(attemptRef,attempt);
   tx.set(eventRef,{version:1,ownerId:owner,id:eventId,kind:'invalid',scopeId:w.scopeId,scopeRevision:w.scopeRevision,sessionId:w.sessionId,presentationId:receipt.id,questionId:receipt.questionId,questionRevision:receipt.questionRevision,conceptIds:w.conceptIds,assessmentMode:w.assessmentMode,difficulty:w.difficulty,questionType:w.candidate.question.type,at,result:'invalid',durationMs,results:[]});
   tx.set(receiptRef,{...receipt,terminal:{result:'invalid',durationMs,at}});
   tx.set(ref('work',owner,w.id),{...w,state:'cancelled',failure:'study-evidence-withdrawn',updatedAt:at});
   tx.set(headRef,{...head,active:null});
   const hr=ref('dispatchState',owner,'recent'),h=await read(tx,hr);
   if(h?.ownerId===owner&&Array.isArray(h.recent))tx.set(hr,{...h,revision:h.revision+1,recent:h.recent.map(x=>x.presentationId===receipt.id?{...x,outcome:'invalid'}:x)});
  }
  return Object.freeze({
   async enqueue(input,selection=null){
    if(!exact(input,['scopeId','scopeRevision','sessionId','conceptIds','assessmentMode','difficulty','idempotencyKey'])||![input.scopeId,input.sessionId,input.idempotencyKey].every(C.isId)||!int(input.scopeRevision,1)||!int(input.difficulty,1)||input.difficulty>5||!Array.isArray(input.conceptIds)||input.conceptIds.length<1||input.conceptIds.length>4||!input.conceptIds.every(C.isId)||new Set(input.conceptIds).size!==input.conceptIds.length||typeof input.assessmentMode!=='string'||input.assessmentMode.length>200)fail('queue-enqueue-invalid',400);
    if(selection!==null&&(!C.isId(selection.candidateId)||!['coverage','weakness','challenge','review'].includes(selection.role)||!['verified-pool','parametric','reference-guided','original'].includes(selection.route)||!same(selection.conceptIds,input.conceptIds)||selection.assessmentMode!==input.assessmentMode||selection.difficulty!==input.difficulty))fail('queue-selection-invalid',400);
    const schedulerSelection=selection===null?null:{candidateId:selection.candidateId,role:selection.role,route:selection.route};
    const spec=structuredClone(input),id='work:'+hash([owner,spec.scopeId,spec.scopeRevision,spec.sessionId,spec.idempotencyKey]);
    return run('enqueue',async tx=>{
     const s=await scope(tx,owner,spec.scopeId,spec.scopeRevision);await checkScope(tx,owner,s,spec);
     const target=ref('work',owner,id),prior=await read(tx,target);
     if(prior){if(prior.ownerId!==owner||prior.id!==id||prior.specHash!==hash(spec)||hash(prior.schedulerSelection??null)!==hash(schedulerSelection))fail('queue-idempotency-conflict');return meta(prior);}
     const jobs=await tx.get(db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',spec.scopeId).where('scopeRevision','==',spec.scopeRevision).where('state','in',active).limit(MAX_ACTIVE));
     if(jobs.size>=MAX_ACTIVE)fail('queue-capacity',429);
     const at=clock(),w={version:VERSION,ownerId:owner,id,...spec,specHash:hash(spec),schedulerSelection,state:'queued',retryCount:0,lease:null,leaseUntil:null,claimKey:null,lastOp:null,candidate:null,candidateHash:null,readyEvidence:null,dispatchKey:null,createdAt:at,updatedAt:at,failure:null};
     tx.set(target,w);return meta(w);
    });
   },
   // Trusted worker inventory: metadata only, never candidate text or answers.
   async inventory(scopeId,revision,sessionId){
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(sessionId))fail('queue-inventory-invalid',400);
    return run('worker',async tx=>{
     await scope(tx,owner,scopeId,revision);
     const rows=await tx.get(db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',scopeId).where('scopeRevision','==',revision).where('state','in',active).limit(MAX_ACTIVE+1));
     if(rows.size>MAX_ACTIVE)fail('queue-capacity');
     return rows.docs.map(row=>row.data()).filter(w=>w.sessionId===sessionId).map(w=>({...meta(w),notBefore:w.notBefore??0,conceptIds:w.conceptIds,assessmentMode:w.assessmentMode,difficulty:w.difficulty,questionId:w.candidate?.question.questionId??null,hasCandidate:Boolean(w.candidate),awaitingGovernance:Boolean(w.reviewEvidence)}));
    });
   },
   async claim(id,claimKey){
    if(!C.isId(claimKey))fail('queue-claim-invalid',400);
    const token=uuid();if(!C.isId(token))fail('queue-token-invalid',503);
    return run('worker',async tx=>{
     let w=await work(tx,owner,id);const s=await scope(tx,owner,w.scopeId,w.scopeRevision);await checkScope(tx,owner,s,w);
     const at=clock(),target=ref('work',owner,id);
     if(leased.includes(w.state)&&w.leaseUntil>at){
      if(w.claimKey!==claimKey)fail('queue-already-leased');
      // Write guard on replay: D1 read-only transactions have no commit fence.
      tx.set(target,w);return {...meta(w),lease:w.lease,candidate:w.candidate,reviewEvidence:w.reviewEvidence??null};
     }
     if(leased.includes(w.state))w=reset(w,at,'lease-expired');
     if(w.state==='failed'){tx.set(target,w);return meta(w);}
     if(w.state!=='queued'||(w.notBefore??0)>at)fail('queue-not-claimable');
     w={...w,state:w.candidate?'validating':'fetching',lease:token,leaseUntil:at+LEASE_MS,claimKey,lastOp:null,updatedAt:at};
     tx.set(target,w);return {...meta(w),lease:token,candidate:w.candidate,reviewEvidence:w.reviewEvidence??null};
    });
   },
   async advance(id,token,action,input=null){
    if(!['generate','validate','renew','retry','reject','ready','review','defer'].includes(action))fail('queue-action-invalid',400);
    if(!['validate','review'].includes(action)&&input!==null)fail('queue-action-invalid',400);
    const c=action==='validate'?candidate(input):null,op=hash([token,action,c,action==='review'?input:null]);
    return run('worker',async tx=>{
     let w=await work(tx,owner,id);const s=await scope(tx,owner,w.scopeId,w.scopeRevision),target=ref('work',owner,id),at=clock();
     if(action!=='renew'&&w.lastOp===op){tx.set(target,w);return meta(w);}
     assertLease(w,token,at);
     if(action==='generate'&&w.state==='fetching')w={...w,state:'generating'};
     else if(action==='validate'&&['fetching','generating'].includes(w.state)){
      await checkScope(tx,owner,s,w,c.question);
      if(w.candidate&&w.candidateHash!==candidateHash(c))fail('queue-candidate-immutable');
      // Concurrent preparations cannot reserve equivalent pending content.
      const others=await tx.get(db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',w.scopeId).where('scopeRevision','==',w.scopeRevision).where('state','in',active).limit(MAX_ACTIVE+1));
      const recent=others.docs.map(x=>x.data()).filter(x=>x.id!==w.id&&x.candidate).map(x=>({questionId:x.candidate.question.questionId,structureFingerprint:x.candidate.question.structureFingerprint,fingerprints:G.fingerprints(x.candidate.question)}));
      // The queue may have two identical verified pool reservations under the
      // existing stage19 contract; dispatch remains the final atomic dedup gate.
      if(w.idempotencyKey.startsWith('prefetch:')&&!G.recentDecision(c.question,null,{recent},at).allowed)fail('queue-prefetch-duplicate');
      w={...w,state:'validating',candidate:c,candidateHash:candidateHash(c)};
     }else if(action==='review'&&w.state==='validating'){
      if(!input||input.status!=='pending-governance'||input.candidateHash!==w.candidateHash||input.questionHash!==hash(w.candidate.question)||input.usableForDelivery!==false||!Array.isArray(input.reviews)||input.reviews.length!==3||!same(input.reviews.map(x=>x.stage),['deterministic','blind-solve','quality'])||!input.reviews.every(x=>C.validate('review',x).decision==='passed'&&x.questionHash===input.questionHash)||hash(input.qualityAssessment)!==input.qualityAssessmentHash)fail('queue-review-invalid');
      // A review is NOT an approval. Preserve only the known result fields.
      const evidence={status:input.status,candidateHash:input.candidateHash,questionHash:input.questionHash,reviews:input.reviews,qualityAssessment:input.qualityAssessment,qualityAssessmentHash:input.qualityAssessmentHash,usableForDelivery:false};
      if(w.reviewEvidence&&hash(w.reviewEvidence)!==hash(evidence))fail('queue-review-immutable');
      w={...w,reviewEvidence:evidence};
     }else if(action==='defer'&&w.idempotencyKey.startsWith('prefetch:')){
      w={...w,state:'queued',lease:null,leaseUntil:null,claimKey:null,notBefore:at+60000};
     }else if(action==='renew')w={...w,leaseUntil:at+LEASE_MS};
     else if(action==='retry'){w=reset(w,at,'worker-retry');if(w.idempotencyKey.startsWith('prefetch:'))w.notBefore=at+Math.min(60000,1000*2**w.retryCount);}
     else if(action==='reject')w={...w,state:'rejected',lease:null,leaseUntil:null,claimKey:null,failure:'validation-rejected'};
     else if(action==='ready'&&w.state==='validating'){
      const verified=await registry(tx,w,at);await checkScope(tx,owner,s,w,verified.question,verified.e.qualityAssessment);
      w={...w,state:'ready',readyEvidence:verified.evidenceHash,lease:null,leaseUntil:null,claimKey:null};
     }else fail('queue-transition-invalid');
     w={...w,lastOp:op,updatedAt:at};tx.set(target,w);return meta(w);
    });
   },
   async cancel(id){
    return run('enqueue',async tx=>{
     const w=await work(tx,owner,id);await scope(tx,owner,w.scopeId,w.scopeRevision);
     if(w.state==='cancelled')return meta(w);
     if(!active.includes(w.state))fail('queue-not-cancellable');
     const next={...w,state:'cancelled',lease:null,leaseUntil:null,claimKey:null,lastOp:null,updatedAt:clock()};tx.set(ref('work',owner,id),next);return meta(next);
    });
   },
   async recover(scopeId){
    if(!C.isId(scopeId))fail('queue-scope-invalid',400);
    return run('worker',async tx=>{
     const s=await scope(tx,owner,scopeId,null),at=clock();
     // Bounded stale and expired scans. Current live jobs cannot hide old work.
     const collection=db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',scopeId);
     const stale=await tx.get(collection.where('scopeRevision','<',s.revision).where('state','in',active).limit(20));
     const expired=await tx.get(collection.where('scopeRevision','==',s.revision).where('state','in',leased).where('leaseUntil','<=',at).limit(20));
     for(const row of stale.docs){const w=row.data();if(w.ownerId!==owner||w.scopeId!==scopeId)fail('queue-owner-mismatch');tx.set(row.ref,{...w,state:'cancelled',lease:null,leaseUntil:null,claimKey:null,lastOp:null,updatedAt:at,failure:'stale-scope'});}
     for(const row of expired.docs){const w=row.data();if(w.ownerId!==owner||w.scopeId!==scopeId)fail('queue-owner-mismatch');tx.set(row.ref,reset(w,at,'lease-expired'));}
     const queued=await tx.get(collection.where('scopeRevision','==',s.revision).where('state','==','queued').limit(MAX_ACTIVE));
     return {cancelled:stale.size,recovered:expired.size,queued:[...queued.docs.map(x=>meta(x.data())),...expired.docs.map(x=>reset(x.data(),at,'lease-expired')).filter(x=>x.state==='queued').map(meta)],more:stale.size===20||expired.size===20};
    });
   },
   async dispatch(id,key){
    if(!C.isId(key))fail('queue-dispatch-invalid',400);
    return run('dispatch',tx=>dispatchTx(tx,id,key));
   },
   // One server-selected active presentation per owner and immutable scope version.
   async nextStudy(scopeId,revision,gameBinding=null){
    if(gameBinding!==null&&!hex(gameBinding))fail('study-game-binding-invalid',400);
    const compatible=q=>q?.type==='single'&&q.options.length>=2&&q.options.length<=4;
    const gameDetails=w=>gameBinding?{gameDetails:{conceptIds:w.conceptIds,difficulty:w.difficulty,assessmentMode:w.assessmentMode}}:{};
    if(!C.isId(scopeId)||!int(revision,1))fail('study-scope-invalid',400);
    const sessionId=studySessionId(scopeId,revision);
    if(!await reconcileCurrent(scopeId,revision))fail('study-correction-pending',409);
    return run('dispatch',async tx=>{
     const s=await scope(tx,owner,scopeId,revision);await ensureReconciled(tx,s);
     const headRef=ref('studyHead',owner,sessionId),head=await read(tx,headRef);
     if(head){
      if(head.ownerId!==owner||head.scopeId!==scopeId||head.scopeRevision!==revision||head.sessionId!==sessionId)fail('study-head-invalid');
      if(head.active){
       const w=await work(tx,owner,head.active.workId);
       if(w.scopeId!==scopeId||w.scopeRevision!==revision||w.sessionId!==sessionId||w.dispatchKey!==head.active.presentationId||w.state!=='presented')fail('study-head-invalid');
       try{
        if(gameBinding&&!compatible(w.candidate?.question))fail('study-game-type-unsupported');
        const question=await dispatchTx(tx,w.id,w.id,false,gameBinding);
        tx.set(headRef,head);return {status:'presented',question,...gameDetails(w)};
       }catch(e){
        if(!withdrawn(e))throw e;
        const receiptRef=ref('delivery',owner,head.active.presentationId),receipt=await read(tx,receiptRef);
        if(!receipt||receipt.ownerId!==owner||receipt.workId!==w.id||receipt.id!==head.active.presentationId)fail('study-head-invalid');
        await invalidateStudy(tx,s,w,head,headRef,receipt,receiptRef,clock());
        // Commit the invalid terminal first; next request may safely dispatch another.
        return {status:'preparing'};
       }
      }
     }
     const rows=await tx.get(db.collection(col('work')).where('ownerId','==',owner).where('scopeId','==',scopeId).where('scopeRevision','==',revision).where('state','==','ready').limit(MAX_ACTIVE+1));
     const candidates=rows.docs.map(x=>x.data()).filter(w=>w.sessionId===sessionId&&(!gameBinding||compatible(w.candidate?.question))).sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
     for(const w of candidates){
      let question;
      try{question=await dispatchTx(tx,w.id,w.id,true,gameBinding);}
      catch(e){if(withdrawn(e)||['queue-recent-duplicate','study-replan-needed'].includes(e.code)){tx.set(ref('work',owner,w.id),{...w,state:'cancelled',failure:e.code,updatedAt:clock()});continue;}throw e;}
      const at=clock(),eventId=question.presentationId+':presented',sequence=await Ledger.presented(tx,db,owner,s,w,question,at);
      const event={version:1,ownerId:owner,id:eventId,kind:'presented',scopeId,scopeRevision:revision,sessionId,presentationId:question.presentationId,questionId:question.questionId,questionRevision:question.questionRevision,conceptIds:w.conceptIds,assessmentMode:w.assessmentMode,difficulty:w.difficulty,questionType:question.type,at,sequence,role:w.schedulerSelection?.role??'coverage'};
      tx.set(ref('studyEvent',owner,eventId),event);
      tx.set(headRef,{version:1,ownerId:owner,scopeId,scopeRevision:revision,sessionId,active:{workId:w.id,presentationId:question.presentationId,sequence}});
      return {status:'presented',question,...gameDetails(w)};
     }
     return {status:'preparing'};
    });
   },
   async studyHint(scopeId,revision,presentationId){
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(presentationId))fail('study-request-invalid',400);
    const sessionId=studySessionId(scopeId,revision);
    return run('dispatch',async tx=>{
     const s=await scope(tx,owner,scopeId,revision),at=clock(),receiptRef=ref('delivery',owner,presentationId),receipt=await read(tx,receiptRef);
     if(!receipt||receipt.ownerId!==owner||receipt.scopeId!==scopeId||receipt.scopeRevision!==revision||receipt.sessionId!==sessionId||receipt.id!==presentationId||receipt.terminal)fail('study-presentation-unavailable',404);
     const w=await work(tx,owner,receipt.workId),head=await read(tx,ref('studyHead',owner,sessionId));
     if(head?.ownerId!==owner||head.active?.workId!==w.id||head.active?.presentationId!==presentationId||w.state!=='presented'||w.dispatchKey!==presentationId)fail('study-not-active');
     const v=await registry(tx,w,at),question=v.question;
     if(receipt.questionHash!==v.questionHash||receipt.evidenceHash!==v.evidenceHash||w.readyEvidence!==v.evidenceHash)fail('queue-evidence-changed');
     await checkScope(tx,owner,s,w,question,v.e.qualityAssessment);
     // Generic, question-type strategy only. Never use the solution, answer,
     // options or external model for a hint. One receipt across all devices.
     const hints={single:'先確認題目問的是正確或錯誤的敘述，再逐一排除不符合條件的選項。',multiple:'每個選項獨立判斷，逐一核對題目條件；不要假設正確選項的數量。',numeric:'先列出已知量與要求量，確認關係式及單位，再代入計算。'};
     tx.set(receiptRef,{...receipt,hintCount:1});
     return {presentationId,hint:hints[question.type],hintCount:1};
    });
   },
   async finishStudy(scopeId,revision,presentationId,action,submission=null,game=null){
    if(game&&(!hex(game.binding)||game.tx?.db!==db||action!=='answer'))fail('study-game-binding-invalid',400);
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(presentationId)||!['answer','skip'].includes(action)||(action==='skip'&&submission!==null))fail('study-request-invalid',400);
    const sessionId=studySessionId(scopeId,revision);
    if(!game&&!await reconcileCurrent(scopeId,revision))fail('study-correction-pending',409);
    const settle=async tx=>{
     const s=await scope(tx,owner,scopeId,revision),at=clock(),receiptRef=ref('delivery',owner,presentationId),receipt=await read(tx,receiptRef);
     await ensureReconciled(tx,s);
     if(!receipt||receipt.ownerId!==owner||receipt.scopeId!==scopeId||receipt.scopeRevision!==revision||receipt.sessionId!==sessionId||receipt.id!==presentationId)fail('study-presentation-unavailable',404);
     if((receipt.gameBinding??null)!==(game?.binding??null))fail('study-game-binding-changed');
     if(game){
      if(receipt.terminal)fail('study-game-already-settled');
      const user=await read(tx,db.collection('users').doc(owner));
      if(user?.gameSettings?.sourceMode!=='adaptive'||user.gameSettings.adaptiveScopeId!==scopeId)fail('study-game-binding-changed');
     }
     const w=await work(tx,owner,receipt.workId);
     if(w.scopeId!==scopeId||w.scopeRevision!==revision||w.sessionId!==sessionId||w.dispatchKey!==presentationId||!['presented','answered','skipped','cancelled'].includes(w.state))fail('study-presentation-unavailable',404);
     if(receipt.terminal?.result==='invalid')return {presentationId,result:'invalid',durationMs:receipt.terminal.durationMs};
     let v;
     try{
      v=await registry(tx,w,at);
      if(receipt.questionHash!==v.questionHash||receipt.evidenceHash!==v.evidenceHash||w.readyEvidence!==v.evidenceHash)fail('queue-evidence-changed');
      await checkScope(tx,owner,s,w,v.question,v.e.qualityAssessment);
     }catch(e){
      if(!withdrawn(e))throw e;
      // Confirmed wrong historical receipts were corrected before this transaction; other withdrawal reasons do not imply a wrong answer.
      if(receipt.terminal)throw e;
      const headRef=ref('studyHead',owner,sessionId),head=await read(tx,headRef);
      if(head?.ownerId!==owner||head.active?.workId!==w.id||head.active?.presentationId!==presentationId||w.state!=='presented')fail('study-not-active');
      await invalidateStudy(tx,s,w,head,headRef,receipt,receiptRef,at);
      return {presentationId,result:'invalid',durationMs:Math.max(0,at-receipt.createdAt)};
     }
     const q=v.question;
     const g=action==='answer'?grade(q,submission):null,operationHash=hash([action,g?.normalized??null]);
     const result=action==='skip'?'skipped':g.correct?'correct':'incorrect';
     const output=a=>({presentationId,result:a.result,durationMs:a.durationMs,...(a.result==='skipped'?{}:{answer:q.answer,solution:q.solution}),...(a.reward?{reward:a.reward}:{}),...(game?{learningEvidence:require('./learning-evidence.cjs').betaMetadata(q,s,null,at,receipt.hintCount??0)}:{})});
     if(receipt.terminal){
      if(receipt.terminal.operationHash!==operationHash)fail('study-idempotency-conflict');
      tx.set(receiptRef,receipt);return output(receipt.terminal);
     }
     const headRef=ref('studyHead',owner,sessionId),head=await read(tx,headRef);
     if(!head||head.ownerId!==owner||head.scopeId!==scopeId||head.scopeRevision!==revision||head.sessionId!==sessionId||head.active?.presentationId!==presentationId||head.active?.workId!==w.id||w.state!=='presented')fail('study-not-active');
     const durationMs=Math.max(0,at-receipt.createdAt),attempt=C.validate('attempt',{schemaVersion:C.VERSION,createdAt:at,ownerId:owner,id:presentationId,scopeId,scopeRevision:revision,sessionId,questionId:q.questionId,questionRevision:q.revision,idempotencyKey:presentationId,conceptIds:q.conceptIds,difficulty:q.difficulty,result,hintCount:receipt.hintCount??0,durationMs});
     const attemptRef=ref('attempt',owner,presentationId);
     if(await read(tx,attemptRef))fail('study-attempt-conflict');
     const eventId=presentationId+':terminal',eventRef=ref('studyEvent',owner,eventId);
     if(await read(tx,eventRef))fail('study-event-conflict');
     const historyRef=ref('dispatchState',owner,'recent'),history=await read(tx,historyRef);
     const fp=G.fingerprints(q,v.e.qualityAssessment),hintCount=receipt.hintCount??0;
     // Game-bound attempts are projected by their authoritative battle transaction, not twice.
     const evidenceUser=action==='answer'&&!game?await read(tx,db.collection('users').doc(owner)):null;
     const evidenceAllowed=!!evidenceUser&&require('./learning-evidence.cjs').allowed(evidenceUser)&&await require('./analytics-privacy.cjs').mayWriteOwnerAnalytics(tx,db,owner);
     await Ledger.terminal(tx,db,owner,s,head.active.sequence,action==='skip'?'skipped':'answered',at,action==='skip'?[]:q.conceptIds.map(conceptId=>({conceptId,correct:g.correct})),{difficulty:q.difficulty,hintCount,questionId:q.questionId,structure:fp.structure,reasoning:fp.reasoning});
     // The selected mode and private scope head were verified in this same
     // transaction. Only the first terminal answer can grant base cultivation.
     // No browser-supplied reward amounts or combat claims are accepted.
     let reward;
     if(action==='answer'&&!game){
      const userRef=db.collection('users').doc(owner),user=await read(tx,userRef);
      if(user?.gameSettings?.sourceMode==='adaptive'&&user.gameSettings.adaptiveScopeId===scopeId){
       const creditCelebration=await require('./launch-celebration-store.cjs').prepareActivity(tx,db,owner,{
        now:at,question:q.stem,receipt:'adaptive:'+presentationId,user
       });
       const stats=user.stats||{},number=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0,score=number(stats.totalScore);
       let cultivation=0;
       const gold=g.correct?Gold.perCorrect(score):0,patch={};
       // Reuse account-wide bonuses rather than a second adaptive-only counter.
       // These reads and the quest/bonus writes share the terminal receipt's
       // D1 CAS transaction; the replay path above never consumes them again.
       if(g.correct){
        const manual=await read(tx,db.collection('tacticalManuals').doc(owner));
        const base=(score>=80?2:1)+Growth.cultivation(user,'solo');
        const bonus=AnswerBonus.award(stats.answerCultivationV1,base,true,AnswerBonus.maxedWeapons(manual,Manuals,stats));
        cultivation=bonus.gain;
        patch['stats.answerCultivationV1']=bonus.state;
        patch.questProgress=Quest.recordEvent(user.questProgress,'solo',Quest.dateKey(new Date(at)));
       }
       // Do not bypass the existing weapon-dungeon realm gate through a
       // different question mode. Excess cultivation remains in its reserve.
       const desired=score+cultivation;
       if(g.correct){
        const pointer=RealmGate.needsRead(stats,desired)?await read(tx,db.collection('tacticalBattlePlayers').doc(owner)):null;
        const quests=RealmGate.needsRead(stats,desired)?await read(tx,db.collection('questStates').doc(owner)):null;
        Object.assign(patch,RealmGate.patch(stats,desired,pointer,quests||{}));
       }else patch['stats.totalScore']=score;
       reward={cultivation,gold};
       // Incorrect adaptive answers still do not deduct resources. Mastery
       // lives in the adaptive ledger, not a duplicate legacy learning ledger.
       creditCelebration();
       tx.update(userRef,{...patch,'stats.gold':number(stats.gold)+gold,
        'stats.totalAnswered':number(stats.totalAnswered)+1,'stats.totalCorrect':number(stats.totalCorrect)+(g.correct?1:0)});
      }
     }
     const terminal={operationHash,result,durationMs,at,...(reward?{reward}:{})};
     if(evidenceAllowed)require('./player-analytics-api.cjs').writeVerifiedSample(tx,db,owner,presentationId,'adaptive','verified_answer',g.correct,at,null,require('./learning-evidence.cjs').betaMetadata(q,s,evidenceUser,at,hintCount));
     tx.set(attemptRef,attempt);
     tx.set(eventRef,{version:1,ownerId:owner,id:eventId,kind:action==='skip'?'skipped':'answered',scopeId,scopeRevision:revision,sessionId,presentationId,questionId:q.questionId,questionRevision:q.revision,conceptIds:q.conceptIds,assessmentMode:q.assessmentMode,difficulty:q.difficulty,questionType:q.type,at,result,durationMs,sequence:head.active.sequence??null,role:w.schedulerSelection?.role??'coverage',hintCount,structureFingerprint:fp.structure,reasoningFingerprint:fp.reasoning,results:action==='skip'?[]:q.conceptIds.map(conceptId=>({conceptId,correct:g.correct}))});
     tx.set(receiptRef,{...receipt,terminal});
     tx.set(ref('work',owner,w.id),{...w,state:action==='skip'?'skipped':'answered',updatedAt:at});
     tx.set(headRef,{...head,active:null});
     if(history?.ownerId===owner&&Array.isArray(history.recent))tx.set(historyRef,{...history,revision:history.revision+1,recent:history.recent.map(x=>x.presentationId===presentationId?{...x,outcome:result}:x)});
     // Terminal receipt and any base reward commit together; replay cannot grant twice.
     return output(terminal);
    };
    if(game){await permission(req,owner,'dispatch');await player(game.tx,owner);return settle(game.tx);}
    return run('dispatch',settle);
   },
   async studyReport(scopeId,revision,presentationId,issueType,description){
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(presentationId)||!Reports.issues.includes(issueType))fail('study-report-invalid',400);
    const reason=Reports.description(description),id=Reports.reportId(presentationId,issueType);
    return run('dispatch',async tx=>{
     const s=await historicalScope(tx,scopeId,revision);
     const {receipt,w}=await studyReceipt(tx,scopeId,revision,presentationId),target=reportRef(id),old=await read(tx,target);
     if(old){if(old.ownerId!==owner||old.scopeId!==scopeId||old.scopeRevision!==revision)fail('study-report-invalid');return {report:old,conceptIds:w.conceptIds};}
     const value=C.validate('report',{schemaVersion:C.VERSION,createdAt:clock(),ownerId:owner,id,scopeId,scopeRevision:revision,questionId:receipt.questionId,questionRevision:receipt.questionRevision,issueType,description:reason,status:'pending'});
     tx.set(target,value);tx.set(metaRef(id),{version:1,ownerId:owner,id,scopeId,scopeRevision:revision,presentationId,questionHash:receipt.questionHash,conceptIds:w.conceptIds,createdAt:clock()});
     if(['too-easy','too-hard','duplicate'].includes(issueType))await Ledger.feedback(tx,db,owner,s,{issue:issueType,questionHash:receipt.questionHash,conceptIds:w.conceptIds,structure:w.candidate.question.structureFingerprint});
     if(Reports.quality.has(issueType)){const task=registryRef(db,'studyReviewTask',hash([receipt.questionHash,issueType]));if(!await read(tx,task))tx.set(task,{version:1,recordKind:'studyReviewTask',questionId:receipt.questionId,questionRevision:receipt.questionRevision,questionHash:receipt.questionHash,issueType,createdAt:clock()});}
     return {report:value,conceptIds:w.conceptIds};
    });
   },
   async studyReportStatus(scopeId,revision,id){
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(id))fail('study-report-invalid',400);
    if(!await reconcileCurrent(scopeId,revision,true))fail('study-correction-pending');
    const result=await run('dispatch',async tx=>{
     const s=await historicalScope(tx,scopeId,revision),target=reportRef(id),report=await read(tx,target),meta=await read(tx,metaRef(id));
     if(!report||!meta||report.ownerId!==owner||meta.ownerId!==owner||report.scopeId!==scopeId||report.scopeRevision!==revision||meta.scopeId!==scopeId||meta.scopeRevision!==revision)fail('study-report-unavailable',404);
     const {receipt,w,target:receiptRef}=await studyReceipt(tx,scopeId,revision,meta.presentationId);
     if(receipt.questionHash!==meta.questionHash||receipt.questionId!==report.questionId||receipt.questionRevision!==report.questionRevision)fail('study-report-invalid');
     if(report.status!=='pending'||!Reports.quality.has(report.issueType))return {report,compensation:meta.compensation??null,conceptIds:meta.conceptIds};
     const proof=Reports.reviewEvidence(await read(tx,registryRef(db,'studyReportReview',hash([receipt.questionHash,report.issueType]))),receipt.questionHash,report.issueType,clock());
     if(!proof)return {report,compensation:null,conceptIds:meta.conceptIds};
     const next={...report,status:proof.status},compensation=proof.status==='confirmed'?betaCompensation(owner,w.candidate.question.stem):null;
     if(proof.status==='confirmed'){
      if(proof.globalIsolation&&!await confirmedWrong(tx,receipt))fail('study-review-evidence');
      if(receipt.terminal){if(!proof.globalIsolation)await markLocalWrong(tx,s,receipt);}
      else{
       const headRef=ref('studyHead',owner,receipt.sessionId),head=await read(tx,headRef);
       if(head?.active?.presentationId!==receipt.id)fail('study-not-active');
       await ensureReconciled(tx,s);
       await invalidateStudy(tx,s,w,head,headRef,receipt,receiptRef,clock());
      }
     }
     tx.set(target,next);tx.set(metaRef(id),{...meta,reviewId:proof.id,compensation});
     return {report:next,compensation,conceptIds:meta.conceptIds};
    });
    if(result.report.status==='confirmed'&&Reports.quality.has(result.report.issueType))await reconcileCurrent(scopeId,revision,true);
    return result;
   },
   async studyExclude(scopeId,revision,id,conceptId,phrase){
    if(!C.isId(scopeId)||!int(revision,1)||!C.isId(id))fail('study-exclusion-invalid',400);
    return run('dispatch',async tx=>{
     const s=await scope(tx,owner,scopeId,revision),report=await read(tx,reportRef(id)),meta=await read(tx,metaRef(id));
     await ensureReconciled(tx,s);
     if(!report||!meta||report.ownerId!==owner||meta.ownerId!==owner||report.scopeId!==scopeId||report.scopeRevision!==revision||report.issueType!=='scope'||!meta.conceptIds.includes(conceptId))fail('study-exclusion-invalid',403);
     const {w}=await studyReceipt(tx,scopeId,revision,meta.presentationId);
     await targets(tx,owner,s,[conceptId],w.assessmentMode);
     const next=await Reports.revise(s,currentEditor(tx),conceptId,phrase,clock());
     await replaceScope(tx,s,next);tx.set(reportRef(id),{...report,status:'confirmed'});tx.set(metaRef(id),{...meta,scopeRevisionCreated:next.revision});
     return {scope:next};
    });
   },
   async studyUndoScope(scopeId,revision){
    if(!C.isId(scopeId)||!int(revision,2))fail('study-exclusion-invalid',400);
    if(!await reconcileCurrent(scopeId,revision,true))fail('study-correction-pending');
    return run('dispatch',async tx=>{
     const head=await read(tx,ref('scopeHead',owner,scopeId));
     if(head?.ownerId!==owner||head.revision!==revision)fail('queue-stale-scope');
     const s=await historicalScope(tx,scopeId,revision),old=await historicalScope(tx,scopeId,revision-1);
     await ensureReconciled(tx,s);
     // Only undo a report-driven scope change here. General editor undo is unchanged.
     const reports=await tx.get(db.collection(col('studyReportMeta')).where('ownerId','==',owner).where('scopeId','==',scopeId).where('scopeRevisionCreated','==',revision).limit(2));
     if(reports.size!==1)fail('study-exclusion-undo-unavailable');
     for(const part of old.bundle?.parts??[old.editor]){if(!part|| (await currentEditor(tx).preview(part.selection)).graphHash!==part.graphHash)fail('study-exclusion-evidence');}
     for(const id of old.confirmedConceptIds){let ok=false;for(const mode of old.assessmentModes){try{await targets(tx,owner,old,[id],mode);ok=true;break;}catch(e){if(!['reference-concept-unconfirmed','reference-personal-boundary','reference-concept-unresolved'].includes(e.code))throw e;}}if(!ok)fail('study-exclusion-evidence');}
     const next=C.validate('scope',{...old,revision:revision+1,createdAt:clock()});await replaceScope(tx,s,next);return {scope:next};
    });
   },
   async studyHistory(scopeId,revision){
    if(!C.isId(scopeId)||!int(revision,1))fail('study-scope-invalid',400);
    if(!await reconcileCurrent(scopeId,revision))fail('study-correction-pending',409);
    return run('dispatch',async tx=>{
     const s=await scope(tx,owner,scopeId,revision);await ensureReconciled(tx,s);
     const page=await tx.get(db.collection(col('attempt')).where('ownerId','==',owner).where('scopeId','==',scopeId).where('scopeRevision','==',revision).orderBy('createdAt','desc').limit(51));
     const attempts=page.docs.slice(0,50).map(row=>{const a=C.validate('attempt',row.data());if(a.ownerId!==owner||a.scopeId!==scopeId||a.scopeRevision!==revision)fail('study-history-invalid');return {presentationId:a.id,questionId:a.questionId,conceptIds:a.conceptIds,difficulty:a.difficulty,result:a.result,durationMs:a.durationMs,hintCount:a.hintCount,createdAt:a.createdAt};});
     const reports=await tx.get(db.collection(col('report')).where('ownerId','==',owner).where('scopeId','==',scopeId).where('scopeRevision','==',revision).orderBy('createdAt','desc').limit(50));
     return {attempts,truncated:page.docs.length>50,progress:await Ledger.progress(tx,db,owner,s,clock()),reports:reports.docs.map(x=>C.validate('report',x.data()))};
    });
   }
  });
 }
 // Durable CAS for trusted admin withdrawal; no reactivation or approval writer.
 async function isolate(req,questionId,event){
  const owner=await verify(req);
  if(!C.isUid(owner)||!C.isId(questionId))fail('queue-not-authorized',403);
  return db.runTransaction(async tx=>{
   await permission(req,owner,'governance');await player(tx,owner);
   const target=registryRef(db,'question',questionId),e=await read(tx,target);
   if(!e||e.question?.questionId!==questionId||hash(e.question)!==e.governance?.questionHash)fail('queue-governance-unavailable');
   const next=G.isolate(e.governance,event);tx.set(target,{...e,governance:next});return {status:next.status,revision:next.revision};
  });
 }
 // Internal governance-only adapter. No client route or automatic approval
 // writer; the independent reviewer evidence is supplied by trusted operators.
 async function publishReview(tx,proof){
   const target=registryRef(db,'studyReportReview',hash([proof.questionHash,proof.issueType])),old=await read(tx,target);
   if(old){if(hash(old)!==hash(proof))fail('study-review-conflict');return {status:old.status};}
   if(proof.globalIsolation){
    const entries=await tx.get(db.collection(col('registry')).where('governance.questionHash','==',proof.questionHash).limit(2));
    if(entries.size!==1)fail('study-review-question-unavailable');
    const row=entries.docs[0],entry=row.data(),question=entry.question;
    if(!question||hash(question)!==proof.questionHash||entry.governance?.questionHash!==proof.questionHash)fail('study-review-question-unavailable');
    if(entry.governance.status==='active')tx.set(row.ref,{...entry,governance:G.isolate(entry.governance,{expectedRevision:entry.governance.revision,questionHash:proof.questionHash,kind:'wrong-question',evidenceId:proof.id})});
    tx.set(registryRef(db,'studyWrongQuestion',proof.questionHash),{questionHash:proof.questionHash,questionId:question.questionId,questionRevision:question.revision,evidence:proof});
    const epochRef=registryRef(db,'studyWrongEpoch','current'),epoch=await read(tx,epochRef);
    if(epoch&&!int(epoch.revision))fail('study-correction-evidence');
    tx.set(epochRef,{revision:(epoch?.revision??0)+1});
   }
   tx.set(target,proof);return {status:proof.status};
 }
 async function registerStudyReview(req,evidence){
  const owner=await verify(req);if(!C.isUid(owner))fail('queue-not-authorized',403);
  return db.runTransaction(async tx=>{
   await permission(req,owner,'governance');await player(tx,owner);
   const proof=Reports.reviewEvidence(evidence,evidence?.questionHash,evidence?.issueType,clock());
   if(!proof||!Reports.validHash(proof.questionHash))fail('study-review-evidence',400);
   return publishReview(tx,proof);
  });
 }
 // Actual reviewer workflow: server-maintained, expiring reviewer allowlist.
 // Voters never see each other's reasons or reporter identity/description.
 async function reviewStudy(req,input){
  const owner=await verify(req);if(!C.isUid(owner))fail('queue-not-authorized',403);
  if(!input||!['review-list','review-task','review-vote'].includes(input.action)||(input.action!=='review-list'&&(!Reports.validHash(input.questionHash)||!Reports.quality.has(input.issueType))))fail('study-review-evidence',400);
  return db.runTransaction(async tx=>{
   if(await verify(req)!==owner)fail('queue-not-authorized',403);
   await player(tx,owner);
   const at=clock(),lookup=(kind,id)=>read(tx,registryRef(db,kind,id));
   const roleFor=async uid=>{
    if(reviewerAuthorize)return reviewerAuthorize(lookup,uid,at);
    const r=await lookup('studyReviewer',uid);
    return r?.ownerId===uid&&r.revoked===false&&int(r.validUntil,at+1)&&r.allowReview===true?hash(r):null;
   };
   const authorizationHash=await roleFor(owner);
   if(!authorizationHash)fail('queue-not-authorized',403);
   if(input.action==='review-list'){
    const rows=await tx.get(db.collection(col('registry')).where('recordKind','==','studyReviewTask').orderBy('createdAt','desc').limit(50));
    return {tasks:rows.docs.map(x=>{const v=x.data();return {questionHash:v.questionHash,issueType:v.issueType,createdAt:v.createdAt};})};
   }
   const reported=await tx.get(db.collection(col('studyReportMeta')).where('ownerId','==',owner).where('questionHash','==',input.questionHash).limit(1));
   if(reported.size)fail('queue-not-authorized',403);
   if(reviewerAuthorize&&(await tx.get(db.collection(col('delivery')).where('ownerId','==',owner).where('questionHash','==',input.questionHash).limit(1))).size)fail('queue-not-authorized',403);
   const key=hash([input.questionHash,input.issueType]),task=await read(tx,registryRef(db,'studyReviewTask',key));
   if(!task||task.questionHash!==input.questionHash||task.issueType!==input.issueType)fail('study-review-question-unavailable',404);
   const entry=await read(tx,registryRef(db,'question',task.questionId)),question=entry?.question;
   if(!question||question.revision!==task.questionRevision||hash(question)!==task.questionHash)fail('study-review-question-unavailable',404);
   const proof=await read(tx,registryRef(db,'studyReportReview',key));
   if(proof)return {status:proof.status};
   if(reviewerAuthorize){
    const c=candidate({question:entry.pendingQuestion,templateProof:entry.templateProof,referenceProofs:entry.referenceProofs});
    await registryVerifier(lookup,c,candidateHash(c),at);
   }
   const voteRef=registryRef(db,'studyReviewVotes',key),record=await read(tx,voteRef)??{votes:[]};
   if(!Array.isArray(record.votes)||record.votes.length>2)fail('study-review-evidence');
   const own=record.votes.find(x=>x.reviewerId===owner);
   if(input.action==='review-task')return {status:own?'submitted':record.votes.length===2?'disputed':'pending',question:{questionId:question.questionId,revision:question.revision,type:question.type,stem:question.stem,options:question.options,answer:question.answer,solution:question.solution},issueType:task.issueType};
   if(!['confirmed','rejected'].includes(input.decision)||typeof input.globalIsolation!=='boolean'||input.globalIsolation&&input.decision!=='confirmed')fail('study-review-evidence',400);
   const reason=Reports.description(input.reason);
   const vote={reviewerId:owner,evidenceId:'vote:'+hash([key,owner]),decision:input.decision,reason,globalIsolation:input.globalIsolation,authorizationHash};
   if(own){if(hash(own)!==hash(vote))fail('study-review-conflict');return {status:record.votes.length===2?'disputed':'submitted'};}
   if(record.votes.length===2)fail('study-review-disputed');
   const votes=[...record.votes,vote];
   if(votes.length===2&&votes[0].decision===votes[1].decision){
    // Recheck both authorizations before publishing a joint result.
    for(const v of votes){const digest=await roleFor(v.reviewerId);if(!digest||digest!==v.authorizationHash)fail('queue-not-authorized',403);}
    const result={version:1,id:'review:'+key,questionHash:task.questionHash,issueType:task.issueType,revoked:false,reviewedAt:at,status:vote.decision,globalIsolation:votes.every(v=>v.globalIsolation),reviews:votes.map(({globalIsolation,authorizationHash,...v})=>v)};
    if(!Reports.reviewEvidence(result,task.questionHash,task.issueType,at))fail('study-review-evidence');
    await publishReview(tx,result);
   }
   tx.set(voteRef,{version:1,votes});return {status:votes.length===1?'submitted':votes[0].decision===votes[1].decision?vote.decision:'disputed'};
  });
 }
 return Object.freeze({forRequest,isolate,registerStudyReview,reviewStudy});
}
module.exports={VERSION,LEASE_MS,MAX_RETRIES,MAX_ACTIVE,createQueue,registryRef,studySessionId};
