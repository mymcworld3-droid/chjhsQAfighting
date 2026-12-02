'use strict';
// Stage 13: private, deterministic planning only. No AI, question approval,
// provider calls, persistent reservations or player-facing routes.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Mastery=require('./adaptive-learning-engine-beta-mastery.cjs');
const S=require('./adaptive-learning-engine-beta-reference-search.cjs');
const VERSION=1,WINDOW=40,CAPACITY=10;
const ROLES=['coverage','weakness','challenge','review'];
const PROFILES=Object.freeze({balanced:Object.freeze([40,30,20,10]),weakness:Object.freeze([25,50,15,10]),exam:Object.freeze([25,20,45,10])});
const TYPES=['single','multiple','numeric'];
const ROUTES=['verified-pool','parametric','reference-guided','original'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const label=x=>typeof x==='string'&&x.trim()&&x.length<=200;
const unit=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const uniq=x=>new Set(x).size===x.length;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const empty=()=>({presentedCount:0,attemptedCount:0,correctCount:0,lastSeenAt:null,lastAttemptAt:null,lastAttemptIndex:0,modeCounts:{},typeCounts:{},lastMode:null,lastType:null});
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:0;
function targetMap(ctx){
 if(!hex(ctx?.binding)||!Array.isArray(ctx.targets)||ctx.targets.length>100||!uniq(ctx.targets.map(t=>t.conceptId)))fail('invalid-scheduler-context');
 const m=new Map();
 for(const t of ctx.targets){
  if(!C.isId(t.conceptId)||!int(t.revision,1)||!hex(t.graphHash)||!Array.isArray(t.modes)||t.modes.length>100||!t.modes.every(label)||!uniq(t.modes))fail('invalid-scheduler-target');
  m.set(t.conceptId,t);
 }
 return m;
}
function newState(ctx){
 const m=targetMap(ctx);
 return {version:VERSION,binding:ctx.binding,nextSequence:1,validAnswers:0,rows:Object.fromEntries([...m.keys()].map(id=>[id,empty()])),active:[],recentRoles:[],recentReady:[]};
}
function checkState(ctx,s,m){
 if(s?.version!==VERSION||s.binding!==ctx.binding||!int(s.nextSequence,1)||!int(s.validAnswers)||!s.rows||Object.keys(s.rows).length!==m.size||!Array.isArray(s.active)||s.active.length>CAPACITY||!Array.isArray(s.recentRoles)||s.recentRoles.length>WINDOW||s.recentRoles.some(r=>!ROLES.includes(r))||!Array.isArray(s.recentReady)||s.recentReady.length>WINDOW||!s.recentReady.every(C.isId))fail('stale-scheduler-state',409);
 for(const id of m.keys()){
  const r=Object.hasOwn(s.rows,id)?s.rows[id]:null;
  if(!r||!int(r.presentedCount)||!int(r.attemptedCount,0,r.presentedCount)||!int(r.correctCount,0,r.attemptedCount)||!int(r.lastAttemptIndex,0,s.validAnswers)||!r.modeCounts||!r.typeCounts)fail('invalid-scheduler-state',409);
 }
 if(!uniq(s.active.map(x=>x.sequence))||s.active.some(x=>!int(x.sequence,1,s.nextSequence-1)||!['reserved','presented'].includes(x.state)||!ROLES.includes(x.role)||!Array.isArray(x.conceptIds)||!x.conceptIds.length||!uniq(x.conceptIds)||x.conceptIds.some(id=>!m.has(id))||!C.isId(x.candidateId)||!ROUTES.includes(x.route)||!label(x.assessmentMode)||!TYPES.includes(x.questionType)))fail('invalid-scheduler-reservations',409);
}
const candidateKeys=['id','links','primaryConceptId','assessmentMode','difficulty','questionType','prerequisiteConceptIds','integrationVerified','route'];
function compatible(c,m,min,max){
 if(!exact(c,candidateKeys)||!C.isId(c.id)||!Array.isArray(c.links)||c.links.length<1||c.links.length>4||!uniq(c.links.map(x=>x?.conceptId))||!c.links.some(x=>x?.conceptId===c.primaryConceptId)||!label(c.assessmentMode)||!int(c.difficulty,min,max)||!TYPES.includes(c.questionType)||!ROUTES.includes(c.route)||typeof c.integrationVerified!=='boolean'||(c.links.length>1&&!c.integrationVerified)||!Array.isArray(c.prerequisiteConceptIds)||c.prerequisiteConceptIds.length>12||!uniq(c.prerequisiteConceptIds)||c.prerequisiteConceptIds.some(id=>!m.has(id)||!m.get(id).modes.length))return false;
 return c.links.every(x=>{const t=m.get(x?.conceptId);return exact(x,['conceptId','revision','graphHash'])&&t&&x.revision===t.revision&&x.graphHash===t.graphHash&&t.modes.includes(c.assessmentMode);});
}
function metricsFor(ctx,m){
 const out=new Map();
 if(!Array.isArray(ctx.metrics)||ctx.metrics.length>100||!uniq(ctx.metrics.map(x=>x?.conceptId)))fail('invalid-scheduler-metrics');
 for(const x of ctx.metrics){
  const t=m.get(x?.conceptId);
  if(t&&x.conceptRevision===t.revision&&unit(x.mastery)&&unit(x.confidence)&&(x.dueAt===null||int(x.dueAt)))out.set(x.conceptId,{mastery:x.mastery,confidence:x.confidence,dueAt:x.dueAt,...(int(x.recommendedDifficulty,1,5)?{recommendedDifficulty:x.recommendedDifficulty}:{}),...(int(x.variantDueIndex)?{variantDueIndex:x.variantDueIndex}:{}),...(typeof x.weak==='boolean'?{weak:x.weak}:{}),...(int(x.independentSamples)?{independentSamples:x.independentSamples}:{}),...([-1,0,1].includes(x.preferenceOffset)?{preferenceOffset:x.preferenceOffset}:{})});
 }
 return id=>out.get(id)??{mastery:.5,confidence:0,dueAt:null};
}
function options(o={}){
 const {now=Date.now(),profile='balanced',difficultyMin=1,difficultyMax=5}=o;
 if(!int(now)||!Object.hasOwn(PROFILES,profile)||!int(difficultyMin,1,5)||!int(difficultyMax,difficultyMin,5))fail('invalid-scheduler-options');
 return {now,profile,difficultyMin,difficultyMax};
}
function plan(ctx,state,opt){
 const m=targetMap(ctx),{now,profile,difficultyMin:min,difficultyMax:max}=options(opt);checkState(ctx,state,m);
 if(!Array.isArray(ctx.candidates)||ctx.candidates.length>512||!uniq(ctx.candidates.map(c=>c?.id)))fail('invalid-scheduler-supply');
 const metric=metricsFor(ctx,m),r=id=>state.rows[id],age=id=>state.validAnswers-r(id).lastAttemptIndex;
 const pending=new Map([...m.keys()].map(id=>[id,0]));
 for(const x of state.active)for(const id of x.conceptIds)pending.set(id,pending.get(id)+1);
 const readyActive=new Set(state.active.filter(x=>x.route==='verified-pool').map(x=>x.candidateId));
 const adaptiveLevel=id=>{const v=metric(id);return v.recommendedDifficulty==null?null:Math.max(min,Math.min(max,v.recommendedDifficulty));};
 const supply=ctx.candidates.filter(c=>compatible(c,m,min,max)&& (adaptiveLevel(c.primaryConceptId)===null||Math.abs(c.difficulty-adaptiveLevel(c.primaryConceptId))<=1));
 const available=new Set(supply.flatMap(c=>c.links.map(x=>x.conceptId)));
 const blocked=[...m.keys()].filter(id=>!available.has(id)).sort().map(conceptId=>({conceptId,reason:'no-compatible-supply',searchPriority:'high'}));
 const pool=supply.filter(c=>c.route!=='verified-pool'||!readyActive.has(c.id));
 const base={version:VERSION,blocked,coverageWindow:2*available.size,availableConcepts:available.size,usableForGeneration:false};
 if(state.active.length>=CAPACITY)return {...base,status:'capacity',selection:null};
 if(!pool.length)return {...base,status:'no-supply',selection:null};
 const ids=c=>c.links.map(x=>x.conceptId);
 const weak=id=>metric(id).weak??(r(id).attemptedCount>=2&&metric(id).confidence>=.25&&metric(id).mastery<.7);
 const variantDue=id=>metric(id).variantDueIndex!=null&&state.validAnswers>=metric(id).variantDueIndex;
 const due=id=>r(id).attemptedCount>0&&(variantDue(id)||metric(id).dueAt!==null&&metric(id).dueAt<=now);
 const stable=id=>(metric(id).independentSamples??r(id).attemptedCount)>=2&&metric(id).confidence>=.4&&metric(id).mastery>=.6;
 const eligible=(c,role)=>role==='coverage'||(role==='weakness'&&ids(c).some(weak))||(role==='review'&&ids(c).some(due))||(role==='challenge'&&c.links.length>1&&c.integrationVerified&&ids(c).every(stable));
 // Prefer unreserved concepts, but a narrow scope can still fill its queue.
 const overlap=c=>ids(c).reduce((sum,id)=>sum+pending.get(id),0);
 const fresh=pool.filter(c=>overlap(c)===0);
 let candidates=fresh.length?fresh:pool;
 // Begin earliest-deadline priority at C, leaving C more valid answers to
 // serve simultaneous debts. Guarantee is conditional on actual availability,
 // continued valid answers and no indefinitely outstanding reservations.
 const overdue=[...available].filter(id=>pending.get(id)===0&&age(id)>=available.size&&candidates.some(c=>ids(c).includes(id))).sort((a,b)=>age(b)-age(a)||a.localeCompare(b));
 if(overdue.length)candidates=candidates.filter(c=>ids(c).includes(overdue[0]));
 // Give due wrong variants a single-concept diagnostic when it is available,
 // without overriding the existing earliest-coverage deadline.
 else {const variants=candidates.filter(c=>c.links.length===1&&ids(c).some(variantDue));if(variants.length)candidates=variants;}
 const possible=ROLES.filter(role=>candidates.some(c=>eligible(c,role)));
 const weights=PROFILES[profile],total=possible.reduce((s,k)=>s+weights[ROLES.indexOf(k)],0);
 const recent=[...state.recentRoles,...state.active.map(x=>x.role)].slice(-WINDOW);
 const liveRecent=recent.filter(k=>possible.includes(k));
 const quota=Object.fromEntries(ROLES.map((k,i)=>[k,possible.includes(k)?weights[i]/total:0]));
 const deficits=Object.fromEntries(possible.map(k=>[k,quota[k]*(liveRecent.length+1)-liveRecent.filter(x=>x===k).length]));
 const role=possible.sort((a,b)=>deficits[b]-deficits[a]||ROLES.indexOf(a)-ROLES.indexOf(b))[0];
 const desired=id=>{
  const v=metric(id);
  if(v.recommendedDifficulty!=null)return Math.max(1,Math.min(5,v.recommendedDifficulty+(v.preferenceOffset??0)));
  if(role==='challenge')return v.mastery>=.85&&v.confidence>=.7?5:4;
  if(role==='weakness')return v.mastery<.4?1:2;
  if(v.confidence<.25)return 2;
  return v.mastery>=.85?4:v.mastery>=.65?3:2;
 };
 const targetScore=id=>{
  const v=metric(id),rr=r(id),coverage=age(id)/Math.max(1,available.size)+1/(1+rr.attemptedCount),weakness=(1-v.mastery)*v.confidence;
  if(role==='weakness')return (weak(id)?3:0)+2*weakness+.35*coverage;
  if(role==='review')return (variantDue(id)?7:due(id)?3+Math.min(3,(now-v.dueAt)/86400000):0)+.35*coverage;
  if(role==='challenge')return v.mastery+.5*coverage;
  return coverage+.2*weakness;
 };
 function score(c){
  const list=ids(c),p=c.primaryConceptId;
  const priority=Math.max(...list.map(targetScore));
  const repeat=list.reduce((sum,id)=>sum+(r(id).lastMode===c.assessmentMode?1:0)+(r(id).lastType===c.questionType?.toString()?0.3:0),0)/list.length;
  const modeUsage=list.reduce((sum,id)=>sum+own(r(id).modeCounts,c.assessmentMode),0)/list.length;
  const typeUsage=list.reduce((sum,id)=>sum+own(r(id).typeCounts,c.questionType),0)/list.length;
  const distance=Math.abs(c.difficulty-Math.max(min,Math.min(max,desired(p))));
  return [overlap(c),-priority,role!=='challenge'&&list.length>1?1:0,...(adaptiveLevel(p)!==null?[distance,modeUsage,repeat,typeUsage]:[modeUsage,repeat,typeUsage,distance]),c.route==='verified-pool'&&state.recentReady.includes(c.id)?1:0,ROUTES.indexOf(c.route)];
 }
 const ranked=candidates.filter(c=>eligible(c,role)).map(c=>({c,s:score(c)}));
 ranked.sort((a,b)=>{for(let i=0;i<a.s.length;i++)if(a.s[i]!==b.s[i])return a.s[i]-b.s[i];return a.c.id.localeCompare(b.c.id);});
 const c=ranked[0].c;
 return {...base,status:'planned',quota,role,deadlineOverride:overdue[0]??null,selection:{sequence:state.nextSequence,role,candidateId:c.id,conceptIds:ids(c),conceptVersions:structuredClone(c.links),primaryConceptId:c.primaryConceptId,assessmentMode:c.assessmentMode,difficulty:c.difficulty,questionType:c.questionType,prerequisiteConceptIds:[...c.prerequisiteConceptIds],route:c.route}};
}
function reserve(ctx,state,opt){
 const result=plan(ctx,state,opt);
 if(!result.selection)return {state,plan:result};
 if(!int(state.nextSequence,1,Number.MAX_SAFE_INTEGER-1))fail('scheduler-sequence-exhausted',409);
 const next=structuredClone(state);next.nextSequence++;next.active.push({...result.selection,state:'reserved'});
 return {state:next,plan:result};
}
// Trusted stage-21 event adapter only. Sequence tokens are scope-bound and
// never recycled within this ledger. Stage 19 provides durable atomicity.
function observe(state,{binding,sequence,kind,at,results,evidence}={}){
 if(state?.version!==VERSION||binding!==state.binding||!int(sequence,1)||!int(at)||!['presented','answered','skipped','invalid','cancelled'].includes(kind))fail('invalid-scheduler-event');
 const item=state.active.find(x=>x.sequence===sequence);
 if(!item)return state; // old/duplicate terminal receipt cannot be counted twice
 if(kind==='presented'&&item.state==='presented')return state;
 if(kind!=='presented'&&kind!=='cancelled'&&item.state!=='presented')fail('scheduler-not-presented',409);
 if(kind==='answered'&&(!Array.isArray(results)||results.length!==item.conceptIds.length||!uniq(results.map(x=>x?.conceptId))||results.some(x=>!exact(x,['conceptId','correct'])||!item.conceptIds.includes(x.conceptId)||typeof x.correct!=='boolean')))fail('invalid-concept-answer-evidence');
 const next=structuredClone(state),active=next.active.find(x=>x.sequence===sequence);
 if(kind==='presented'){
  active.state='presented';
  for(const id of active.conceptIds){const rr=next.rows[id];rr.presentedCount++;rr.lastSeenAt=Math.max(rr.lastSeenAt??0,at);rr.lastMode=active.assessmentMode;rr.lastType=active.questionType;Object.defineProperty(rr.modeCounts,active.assessmentMode,{value:own(rr.modeCounts,active.assessmentMode)+1,writable:true,enumerable:true,configurable:true});rr.typeCounts[active.questionType]=own(rr.typeCounts,active.questionType)+1;}
  if(active.route==='verified-pool')next.recentReady=[...next.recentReady,active.candidateId].slice(-WINDOW);
 }else{
  if(kind==='answered'){
   next.validAnswers++;next.recentRoles=[...next.recentRoles,active.role].slice(-WINDOW);
   for(const x of results){const rr=next.rows[x.conceptId];rr.attemptedCount++;rr.correctCount+=Number(x.correct);rr.lastAttemptIndex=next.validAnswers;rr.lastAttemptAt=Math.max(rr.lastAttemptAt??0,at);if(evidence)rr.learning=Mastery.update(rr.learning,{...evidence,correct:x.correct,conceptCount:active.conceptIds.length,at,index:next.validAnswers});}
  }
  next.active=next.active.filter(x=>x.sequence!==sequence);
 }
 return next;
}
async function readScope(session,owner,request){
 if(!C.isUid(owner)||!exact(request,['scopeId','scopeRevision'])||!C.isId(request.scopeId)||!int(request.scopeRevision,1))fail('invalid-scheduler-scope');
 const s=await session.read('scope',request.scopeId);
 if(!s||s.ownerId!==owner||s.scopeId!==request.scopeId||s.revision!==request.scopeRevision)fail('stale-scope-revision',409);
 C.validate('scope',s);
 if(!['confirmed','partial'].includes(s.resolutionStatus))fail('scheduler-scope-unconfirmed',409);
 return s;
}
const scopeBinding=s=>hash([VERSION,s.ownerId,s.scopeId,s.revision,s.conceptVersions,s.editor??null,s.bundle??null,s.assessmentModes,s.personalExclusions]);
// Only trusted server dependencies supply inventory and the private ledger.
// resolveTarget reuses scope/head, evidence, depth and teacher checks from 9.
// No client candidate input, no provider fallback, no shared learner data.
function createScheduler({editor,teacherReader,loadSupply,loadState,loadMetrics}={}){
 if(![loadSupply,loadState,loadMetrics].every(f=>typeof f==='function'))throw TypeError('trusted scheduler repositories required');
 const deps={editor,teacherReader,allowCatalogPractice:true};
 return async(session,owner,request,opt)=>{
  const s=await readScope(session,owner,request),binding=scopeBinding(s),parts=s.bundle?.parts??(s.editor?[s.editor]:[]);
  const targets=s.conceptVersions.map(x=>{const part=parts.find(p=>p.selectedIds.includes(x.conceptId));if(!part)fail('scheduler-scope-evidence-missing',409);return {...x,graphHash:part.graphHash,modes:[]};});
  const candidates=await loadSupply(targets.map(({conceptId,revision,graphHash})=>({conceptId,revision,graphHash})),[...s.assessmentModes],{session,owner,request});
  if(!Array.isArray(candidates)||candidates.length>512||!uniq(candidates.map(c=>c?.id)))fail('invalid-scheduler-supply');
  const verified=new Map(),map=new Map(targets.map(t=>[t.conceptId,t]));
  async function verify(id,mode,refresh=false){
   const key=JSON.stringify([id,mode]);
   if(!refresh&&verified.has(key))return verified.get(key);
   const t=map.get(id);if(!t||!s.assessmentModes.includes(mode))return false;
   try{const v=await S.resolveTarget(session,owner,{...request,conceptId:id,assessmentMode:mode},deps);if(v.graphHash!==t.graphHash)fail('scope-graph-changed',409);}
   catch(e){if(['reference-concept-unconfirmed','reference-personal-boundary','reference-concept-unresolved'].includes(e?.code)){verified.set(key,false);return false;}throw e;}
   if(!t.modes.includes(mode))t.modes.push(mode);
   verified.set(key,true);return true;
  }
  // Bound resolver work; no unbounded candidate-provided mode expansion.
  if(targets.length*s.assessmentModes.length>400)fail('scheduler-scope-too-complex',409);
  for(const t of targets)for(const mode of s.assessmentModes)await verify(t.conceptId,mode);
  const ctx={binding,targets,candidates,metrics:await loadMetrics(session,owner,request)};
  const state=await loadState(session,owner,request,binding)??newState(ctx);
  const out=plan(ctx,state,opt);
  if(out.selection){
   for(const id of out.selection.conceptIds)if(!await verify(id,out.selection.assessmentMode,true))fail('scheduler-target-changed',409);
   for(const id of out.selection.prerequisiteConceptIds){const modes=map.get(id)?.modes??[];let ok=false;for(const mode of modes)if(await verify(id,mode,true)){ok=true;break;}if(!ok)fail('scheduler-prerequisite-changed',409);}
  }
  if(scopeBinding(await readScope(session,owner,request))!==binding)fail('scheduler-scope-changed',409);
  return out;
 };
}
module.exports={VERSION,PROFILES,WINDOW,CAPACITY,newState,plan,reserve,observe,createScheduler,scopeBinding};
