'use strict';
// Stage20: internal worker, D1 admission + provider accounting. No startup
// timer, public endpoint, approval writer, Grounding call or automatic release.
const {createHash,randomUUID}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Store=require('./adaptive-learning-engine-beta-store.cjs');
const Queue=require('./adaptive-learning-engine-beta-queue.cjs');
const Supply=require('./adaptive-learning-engine-beta-supply.cjs');
const Scheduler=require('./adaptive-learning-engine-beta-scheduler.cjs');
const Generator=require('./adaptive-learning-engine-beta-generator.cjs');
const Quality=require('./adaptive-learning-engine-beta-quality.cjs');
const {planSupply}=require('./adaptive-learning-engine-beta-supply-policy.cjs');
const VERSION='beta-prefetch-v1', SLOT_MS=180000;
const DEFAULTS=Object.freeze({globalSlots:8,ownerSlots:3,globalCalls:400,ownerCalls:40,globalMinute:20,ownerMinute:6,globalOutput:1600000,ownerOutput:160000,globalInputBytes:24000000,ownerInputBytes:2400000});
const CAPS={generate:4096,blind:2048,quality:3072};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const fail=(code,status=409)=>{throw Object.assign(Error(code),{code,status});};
const read=async(tx,ref)=>(await tx.get(ref)).data()??null;
const privateRef=(db,k,o,id)=>db.collection('adaptiveEngineBetaV1_'+k).doc(hash([o,id]));
const globalRef=db=>db.doc('adaptiveEngineBetaV1_prefetchGlobal/current');
const ownerRef=(db,o)=>privateRef(db,'prefetchControl',o,'quota');
const initial=()=>({version:VERSION,day:-1,minute:-1,dayCalls:0,dayOutput:0,dayInputBytes:0,minuteCalls:0,leases:[],lastAt:0,lastServedAt:0,failures:0,blockedUntil:0});
function normal(raw,at){
 const s=raw??initial();
 if(s.version!==VERSION||!Array.isArray(s.leases)||s.leases.length>100||!['dayCalls','dayOutput','dayInputBytes','minuteCalls','lastAt','lastServedAt','failures','blockedUntil'].every(k=>int(s[k]))||!int(s.day,-1)||!int(s.minute,-1)||s.leases.some(x=>!C.isId(x.id)||!int(x.until)||!Array.isArray(x.roles)||!Array.isArray(x.used)))fail('prefetch-budget-corrupt',503);
 if(at<s.lastAt)fail('prefetch-clock-regressed',503);
 const day=Math.floor(at/86400000),minute=Math.floor(at/60000);
 return {...s,day,minute,dayCalls:s.day===day?s.dayCalls:0,dayOutput:s.day===day?s.dayOutput:0,dayInputBytes:s.day===day?s.dayInputBytes:0,minuteCalls:s.minute===minute?s.minuteCalls:0,lastAt:at,leases:s.leases.filter(x=>x.until>at)};
}
function createAdmission({db,verify,authorize=()=>false,now=Date.now,uuid=randomUUID,limits={}}={}){
 Store.requireD1(db);const L={...DEFAULTS,...limits};
 if(Object.keys(L).length!==Object.keys(DEFAULTS).length||Object.keys(DEFAULTS).some(k=>!int(L[k],1,DEFAULTS[k])))throw TypeError('prefetch limits must be conservative positive integers');
 const clock=()=>{const t=now();if(!int(t,0,Number.MAX_SAFE_INTEGER-SLOT_MS))fail('prefetch-clock-invalid',503);return t;};
 async function fence(tx,req,owner,scope){
  if(await verify(req)!==owner||await authorize({operation:'prefetch',owner})!==true)fail('prefetch-not-authorized',403);
  if(!(await tx.get(db.doc('users/'+owner))).exists||(await tx.get(db.collection('adaptiveEngineBetaV1_deletionFence').doc(hash(['delete',owner])))).exists)fail('prefetch-owner-unavailable',403);
  if(scope){
   const h=await read(tx,privateRef(db,'scopeHead',owner,scope.scopeId));
   if(h?.ownerId!==owner||h.scopeId!==scope.scopeId||h.revision!==scope.scopeRevision||h.schemaVersion!==C.VERSION)fail('prefetch-stale-scope');
  }
 }
 async function change(req,owner,scope,fn){
  return db.runTransaction(async tx=>{
   await fence(tx,req,owner,scope);const at=clock(),gr=globalRef(db),or=ownerRef(db,owner),raw=await read(tx,or);
   if(raw&&raw.ownerId!==owner)fail('prefetch-owner-mismatch',403);
   const g=normal(await read(tx,gr),at),o={...normal(raw,at),ownerId:owner};
   const result=fn(g,o,at);tx.set(gr,g);tx.set(or,o);return result;
  });
 }
 const remaining=(g,o,at)=>at<g.blockedUntil?0:Math.max(0,Math.min(L.globalCalls-g.dayCalls,L.ownerCalls-o.dayCalls,L.globalMinute-g.minuteCalls,L.ownerMinute-o.minuteCalls));
 function lease(g,o,id){
  const x=g.leases.find(x=>x.id===id),y=o.leases.find(x=>x.id===id);
  if(!x||!y||hash(x)!==hash(y))fail('prefetch-slot-expired');return [x,y];
 }
 async function inspect(req,owner,scope){
  return change(req,owner,scope,(g,o,at)=>({available:Math.max(0,Math.min(L.globalSlots-g.leases.length,L.ownerSlots-o.leases.length)),remainingCalls:remaining(g,o,at),blockedUntil:g.blockedUntil,lastServedAt:o.lastServedAt,globalCalls:g.dayCalls,ownerCalls:o.dayCalls,globalOutput:g.dayOutput,globalInputBytes:g.dayInputBytes}));
 }
 async function acquire(req,owner,scope,ownerCap=L.ownerSlots){
  if(!int(ownerCap,1,3))fail('prefetch-concurrency-invalid');
  const id='slot:'+uuid();if(!C.isId(id))fail('prefetch-slot-invalid');
  return change(req,owner,scope,(g,o,at)=>{
   if(g.leases.length>=L.globalSlots||o.leases.length>=Math.min(ownerCap,L.ownerSlots))fail('prefetch-capacity',429);
   if(g.leases.some(x=>x.id===id))fail('prefetch-slot-collision');
   const x={id,until:at+SLOT_MS,roles:[],used:[],reservationDay:-1};
   g.leases.push({...x});o.leases.push({...x});o.lastServedAt=at;return id;
  });
 }
 async function reserve(req,owner,scope,id,roles){
  if(!Array.isArray(roles)||!roles.length||roles.length>3||new Set(roles).size!==roles.length||!roles.every(k=>Object.hasOwn(CAPS,k)))fail('prefetch-reservation-invalid');
  return change(req,owner,scope,(g,o,at)=>{
   const [x,y]=lease(g,o,id),output=roles.reduce((n,k)=>n+CAPS[k],0);
   if(x.roles.length)fail('prefetch-reservation-reused');
   if(remaining(g,o,at)<roles.length||g.dayOutput+output>L.globalOutput||o.dayOutput+output>L.ownerOutput)fail('prefetch-model-budget',429);
   // Charge reservations permanently for the UTC day, even if abandoned.
   for(const z of [g,o]){z.dayCalls+=roles.length;z.dayOutput+=output;}
   for(const z of [x,y]){z.roles=[...roles];z.reservationDay=g.day;}
  });
 }
 async function spend(req,owner,scope,id,role,bytes){
  if(!Object.hasOwn(CAPS,role)||!int(bytes,1,128000))fail('prefetch-prompt-budget',429);
  return change(req,owner,scope,(g,o,at)=>{
   const [x,y]=lease(g,o,id);
   if(x.reservationDay!==g.day||!x.roles.includes(role)||x.used.includes(role)||at<g.blockedUntil||g.minuteCalls>=L.globalMinute||o.minuteCalls>=L.ownerMinute||g.dayInputBytes+bytes>L.globalInputBytes||o.dayInputBytes+bytes>L.ownerInputBytes)fail('prefetch-model-budget',429);
   for(const z of [g,o]){z.minuteCalls++;z.dayInputBytes+=bytes;}
   for(const z of [x,y])z.used=[...z.used,role];
  });
 }
 async function report(req,owner,id,error){
  return change(req,owner,null,(g,o,at)=>{
   lease(g,o,id);
   if(!error){if(at>=g.blockedUntil)g.failures=0;return;}
   g.failures=Math.min(10,g.failures+1);
   const jitter=parseInt(hash([id,g.failures]).slice(0,4),16)%1000;
   const delay=error.httpStatus===429||g.failures>=3?Math.min(300000,60000*2**Math.min(2,g.failures-1))+jitter:1000*2**(g.failures-1)+jitter;
   g.blockedUntil=Math.max(g.blockedUntil,at+delay);
  });
 }
 async function release(req,owner,id){
  return change(req,owner,null,(g,o)=>{g.leases=g.leases.filter(x=>x.id!==id);o.leases=o.leases.filter(x=>x.id!==id);});
 }
 function guardedRouter(req,owner,scope,id,router,permission){
  return Object.freeze({
   buildTaskProviders(task,opt){return router.buildTaskProviders(task,{...opt,geminiOnly:true}).filter(p=>p.type==='gemini'&&/^gemini-/i.test(p.model));},
   async requestGeminiHigh(provider,prompt,images,opt){
    const role=Object.keys(CAPS).find(k=>CAPS[k]===opt?.maxOutputTokens);
    const a=await permission();
    if(!role||provider?.type!=='gemini'||!/^gemini-/i.test(provider.model)||images?.length!==0||typeof prompt!=='string'||a?.education!==true||(role==='generate'?a.questionGeneration!==true:role==='blind'?a.questionValidation!==true||a.blindSolve!==true:a.questionValidation!==true||a.qualityReview!==true))fail('prefetch-provider-denied',403);
    await spend(req,owner,scope,id,role,Buffer.byteLength(prompt));
    if(opt.signal?.aborted)fail('prefetch-provider-timeout',503);
    try{const raw=await router.requestGeminiHigh(provider,prompt,images,opt);await report(req,owner,id,null);return raw;}
    catch(e){await report(req,owner,id,e).catch(()=>{});throw e;}
   }
  });
 }
 return Object.freeze({inspect,acquire,reserve,spend,report,release,guardedRouter});
}
const scopedBudget=owner=>Object.freeze({async run(o,fn){if(o!==owner)fail('prefetch-owner-mismatch',403);return fn(k=>{if(k!=='search')fail('prefetch-role-invalid');});},coolDown(){}});
function createWorker({db,verify,authorize=()=>false,modelAuthorize=()=>false,editor,editorForTransaction,registryVerifier,teacherReader,transactionalTeacherReader,cache,repo,router=require('./ai-router.js'),now=Date.now,uuid=randomUUID,limits,runtimeOriginals=false}={}){
 if(!repo||!['loadPool','readPolicy','lookupRights','loadHistory','loadState','loadMetrics','loadSupply','loadTiming'].every(k=>typeof repo[k]==='function'))throw TypeError('trusted prefetch repositories required');
 const queue=Queue.createQueue({db,verify,authorize,editor,editorForTransaction,registryVerifier,transactionalTeacherReader,now,uuid}),store=Store.createStore({db,verify});
 const admission=createAdmission({db,verify,authorize,now,uuid,limits});
 const deps={editor,teacherReader,cache,now,loadState:repo.loadState,loadMetrics:repo.loadMetrics};
 const scopeOf=x=>({scopeId:x.scopeId,scopeRevision:x.scopeRevision});
 async function context(x){
  if(!x||!C.isId(x.scopeId)||!int(x.scopeRevision,1)||!C.isId(x.sessionId))fail('prefetch-request-invalid',400);
  const owner=await verify(x.req);if(!C.isUid(owner)||await authorize({operation:'prefetch',owner})!==true)fail('prefetch-not-authorized',403);
  const scope=scopeOf(x),api=await queue.forRequest(x.req),session=await store.forRequest(x.req);
  await api.recover(scope.scopeId);
  const rows=await api.inventory(scope.scopeId,scope.scopeRevision,x.sessionId),quota=await admission.inspect(x.req,owner,scope),t=await repo.loadTiming(session,owner,scope);
  const timing={answerMs:t?.answerMs??15000,prepareMs:t?.prepareMs??15000};
  const ready=rows.filter(w=>w.state==='ready').length,inFlight=rows.length-ready;
  // Local/pool work remains eligible even when the model circuit is open.
  const plan=planSupply({ready,inFlight,...timing,globalSlots:quota.available,remainingCalls:Math.max(0,quota.available*3)});
  return {x,owner,scope,api,session,rows,quota,plan,ready};
 }
 async function prepare(ctx){
  const {x,owner,scope,api,session,rows,quota,plan,ready}=ctx;
  const at=now(),due=rows.filter(w=>w.state==='queued'&&w.notBefore<=at).sort((a,b)=>Number(b.hasCandidate)-Number(a.hasCandidate)||a.updatedAt-b.updatedAt||a.id.localeCompare(b.id))[0];
  if(!due&&plan.generate===0&&!(ready===0&&rows.length<Queue.MAX_ACTIVE&&quota.available>0))return {status:ready?'buffered':'preparing',ready,target:plan.target};
  let slot=ctx.slot,work,token,attemptedModel=false;
  const opts={profile:x.profile??'balanced',difficultyMin:x.difficultyMin??1,difficultyMax:x.difficultyMax??5};
  const permission=()=>modelAuthorize({owner,operation:'prefetch-model'});
  const finish=async(reason)=>({status:reason,ready,target:plan.target});
  try{
   if(!slot)slot=await admission.acquire(x.req,owner,scope,plan.concurrency);
   const guarded=admission.guardedRouter(x.req,owner,scope,slot,router,permission),budget=scopedBudget(owner);
   let c=null,selection=null,route=null,aiCandidate=null;
   if(due?.hasCandidate)work=due;
   else{
    const pool=Supply.createSupplyService({...deps,loadPool:async(...args)=>{
     const p=await repo.loadPool(...args),seen=new Set(rows.map(w=>w.questionId).filter(Boolean));return {...p,entries:p.entries.filter(e=>!seen.has(e.question.questionId))};
    },readPolicy:repo.readPolicy,lookupRights:repo.lookupRights,loadHistory:repo.loadHistory});
    const target=due?{conceptIds:due.conceptIds,assessmentMode:due.assessmentMode,difficulty:due.difficulty}:null;
    const matches=z=>!target||z.assessmentMode===target.assessmentMode&&z.difficulty===target.difficulty&&z.links.length===target.conceptIds.length&&z.links.every(l=>target.conceptIds.includes(l.conceptId));
    const pick=async(routes)=>pool(session,owner,scope,{...opts,routes,target});
    let p=runtimeOriginals?{status:'no-supply'}:await pick(['verified-pool']);
    if(p.status==='verified-candidate'){
     const e=(await Queue.registryRef(db,'question',p.question.questionId).get()).data();
     if(!e||hash(e.question)!==hash(p.question)||hash(e.approval)!==p.approvalHash)return finish('pool-changed');
     c={question:e.pendingQuestion,templateProof:e.templateProof??null,referenceProofs:e.referenceProofs??[]};selection=p.selection;route='verified-pool';
    }else{
     const a=await permission();
     if(quota.remainingCalls<2||a?.education!==true||a.questionValidation!==true||a.blindSolve!==true||a.qualityReview!==true)return finish('supply-insufficient');
     // No search is performed here. Only the legal reference cache may guide AI.
     const candidates=async(...args)=>{
      const all=await repo.loadSupply(...args);
      return all.filter(z=>z.route==='reference-guided'&&matches(z)&&a.questionGeneration===true&&a.referenceGeneration===true&&cache);
     };
     const scheduler=Scheduler.createScheduler({...deps,loadSupply:candidates});
     let ai=quota.remainingCalls>=3?await scheduler(session,owner,scope,opts):null;
     if(ai?.selection){
      // Avoid paying for reference-guided generation when no legal reference remains.
      let found=false;
      for(const conceptId of ai.selection.conceptIds){
       const refs=await cache.getForGeneration(session,owner,{...scope,conceptId,assessmentMode:ai.selection.assessmentMode});
       if(refs.references.length)found=true;
      }
      if(!found)ai=null;
     }
     if(ai?.selection){selection=ai.selection;route='reference-guided';aiCandidate=candidates;}
     else{
      p=runtimeOriginals?{status:'no-supply'}:await pick(['parametric']);
      if(p.status==='pending-validation'){selection=p.selection;route='parametric';c={question:p.question,templateProof:p.templateProof,referenceProofs:[]};}
      else if(quota.remainingCalls>=3&&a.questionGeneration===true){
       const originals=async(...args)=>(await repo.loadSupply(...args)).filter(z=>z.route==='original'&&matches(z));
       const original=await Scheduler.createScheduler({...deps,loadSupply:originals})(session,owner,scope,opts);
       if(original.selection){selection=original.selection;route='original';aiCandidate=originals;}
      }
     }
    }
    if(!selection)return finish('supply-insufficient');
    work=due??await api.enqueue({...scope,sessionId:x.sessionId,conceptIds:selection.conceptIds,assessmentMode:selection.assessmentMode,difficulty:selection.difficulty,idempotencyKey:'prefetch:'+uuid()},selection);
   }
   const claim=await api.claim(work.id,'prefetch:'+uuid());token=claim.lease;
   if(!token)return finish('preparing');
   if(claim.candidate)c=claim.candidate;
   if(!c){
    if(!aiCandidate){await api.advance(work.id,token,'retry');return finish('preparing');}
    await admission.reserve(x.req,owner,scope,slot,['generate','blind','quality']);attemptedModel=true;
    await api.advance(work.id,token,'generate');
    const generate=Generator.createGenerator({...deps,authorize:permission,router:guarded,budget,loadSupply:async(...args)=>(await aiCandidate(...args)).filter(z=>z.id===selection.candidateId)});
    const result=await generate(session,owner,scope,opts);
    if(result.status!=='pending-validation'||!result.question){await api.advance(work.id,token,'reject');return finish('supply-insufficient');}
    c={question:result.question,templateProof:result.templateProof??null,referenceProofs:result.referenceProofs??[]};
   }
   if(!claim.candidate)await api.advance(work.id,token,'validate',c);
   // Already verified pool or a recovered, newly approved candidate can become
   // ready with zero model calls. Stage19 rechecks authoritative registry.
   try{await api.advance(work.id,token,'ready');return {status:'ready',ready:ready+1,target:plan.target,workId:work.id};}
   catch(e){if(!['queue-governance-unavailable','queue-signed-evidence-unavailable'].includes(e.code))throw e;}
   if(claim.reviewEvidence){await api.advance(work.id,token,'defer');return finish('awaiting-governance');}
   if(route==='verified-pool'){await api.advance(work.id,token,'reject');return finish('pool-changed');}
   if(!attemptedModel){try{await admission.reserve(x.req,owner,scope,slot,['blind','quality']);}catch(e){if(e.code!=='prefetch-model-budget')throw e;await api.advance(work.id,token,'defer');return finish('busy-or-budget');}}
   await api.advance(work.id,token,'renew');
   const validate=Quality.createQualityValidator({...deps,authorize:permission,router:guarded,budget,qualityBudget:budget,loadCandidate:async()=>structuredClone(c)});
   const result=await validate(session,owner,{...scope,questionId:c.question.questionId});
   if(result.status!=='pending-governance'){
    const uncertain=result.reviews?.some(v=>v.decision==='uncertain');
    await api.advance(work.id,token,uncertain?'retry':'reject');
    return finish(uncertain?'retry-later':'candidate-rejected');
   }
   await api.advance(work.id,token,'review',result);
   try{await api.advance(work.id,token,'ready');return {status:'ready',ready:ready+1,target:plan.target,workId:work.id};}
   catch(e){if(!['queue-governance-unavailable','queue-signed-evidence-unavailable'].includes(e.code))throw e;}
   await api.advance(work.id,token,'defer');return finish('awaiting-governance');
  }catch(e){
   if(work&&token)await api.advance(work.id,token,e.code==='queue-prefetch-duplicate'?'reject':'retry').catch(()=>{});
   return finish(['prefetch-capacity','queue-capacity','prefetch-model-budget'].includes(e.code)?'busy-or-budget':'retry-later');
  }finally{if(slot)await admission.release(x.req,owner,slot).catch(()=>{});}
 }
 async function tick(requests){
  if(!Array.isArray(requests)||requests.length>64)fail('prefetch-batch-invalid',400);
  const entries=[];for(const [i,x] of requests.entries()){try{entries.push({i,ctx:await context(x)});}catch{entries.push({i,error:true});}}
  const results=Array(requests.length),seen=new Set();
  const order=entries.filter(x=>!x.error).sort((a,b)=>Number(b.ctx.ready===0)-Number(a.ctx.ready===0)||Number(b.ctx.ready<4)-Number(a.ctx.ready<4)||a.ctx.quota.lastServedAt-b.ctx.quota.lastServedAt||a.i-b.i);
  for(const e of entries.filter(x=>x.error))results[e.i]={status:'unavailable'};
  // One first-pass preparation per owner; successive ticks refill the rest.
  // Concurrent workers share global + per-owner admission records in D1.
  const tasks=[];
  for(const e of order){
   if(seen.has(e.ctx.owner)){results[e.i]={status:'fairness-deferred'};continue;}
   seen.add(e.ctx.owner);
   const c=e.ctx,due=c.rows.some(w=>w.state==='queued'&&w.notBefore<=now());
   if(!due&&c.plan.generate===0&&!(c.ready===0&&c.rows.length<Queue.MAX_ACTIVE&&c.quota.available>0)){results[e.i]={status:c.ready?'buffered':'preparing',ready:c.ready,target:c.plan.target};continue;}
   try{c.slot=await admission.acquire(c.x.req,c.owner,c.scope,c.plan.concurrency);}
   catch{results[e.i]={status:'busy-or-budget',ready:c.ready,target:c.plan.target};continue;}
   tasks.push(prepare(c).then(v=>{results[e.i]=v;}));
  }
  await Promise.all(tasks);return results;
 }
 return Object.freeze({tick});
}
module.exports={VERSION,DEFAULTS,SLOT_MS,createAdmission,createWorker};
