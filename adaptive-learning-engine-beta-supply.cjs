'use strict';
// Stage 15: trusted internal pool and fixed-code parameter candidates.
// No model execution, source-bank writes, approval, persistence or delivery.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const S=require('./adaptive-learning-engine-beta-reference-search.cjs');
const K=require('./adaptive-learning-engine-beta-knowledge.cjs');
const P=require('./adaptive-learning-engine-beta-scheduler.cjs');
const Mastery=require('./adaptive-learning-engine-beta-mastery.cjs');
const Cache=require('./adaptive-learning-engine-beta-reference-cache.cjs');
const Governance=require('./adaptive-learning-engine-beta-governance.cjs');
const VERSION='beta-parametric-v1';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const fail=(code,status=409)=>{throw Object.assign(Error(code),{code,status});};
const eq=(a,b)=>hash(a)===hash(b);
const stages=['deterministic','blind-solve','quality'];
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const allowedOrigins=['verified_original_no_reference','parametric_verified','reference_guided_original','licensed_original'];
const template=(id,kind,key,mode,difficulty,structure,build)=>Object.freeze({id,kind,key,mode,difficulty,structure,build});
const numeric=(stem,value,solution,unit='')=>({stem,options:[],answer:{value,tolerance:0,unit},solution,type:'numeric'});
// All constants, equations and branches are authored in source; never evaluate
// code, expressions, formulas or templates supplied by a model or a client.
const templates=Object.freeze([
 template('dot-direct','plane-dot','coordinate-dot','計算',2,'component-products-sum',pick=>{
  const a=pick(1,8),b=pick(1,8),c=pick(-8,-1),d=pick(1,8),v=a*c+b*d;
  return numeric('已知平面向量 u = ('+a+','+b+')、v = ('+c+','+d+')，求 u 與 v 的內積。',v,'內積 = '+a+' × ('+c+') + '+b+' × '+d+' = '+v+'。');
 }),
 template('dot-inverse','plane-dot','coordinate-dot','計算',3,'inverse-dot-component',pick=>{
  const a=pick(2,8),b=pick(1,8),c=pick(-8,8),x=pick(-8,8),v=a*x+b*c;
  return numeric('平面向量 u = ('+a+','+b+')、v = (x,'+c+') 的內積為 '+v+'，求 x。',x,'由 '+a+'x + '+b+' × ('+c+') = '+v+'，移項並除以非零係數 '+a+'，得 x = '+x+'。');
 }),
 template('gravity-force','gravity','force','計算',2,'inverse-square-force',pick=>{
  const r=pick(2,8),a=pick(2,8),b=pick(2,8),m=a*r*r,v=a*b;
  return numeric('兩質點質量分別為 '+m+' kg、'+b+' kg，相距 '+r+' m。取萬有引力常數 G = 6.67 × 10^-11 N·m²/kg²。若引力大小為 kG（以 SI 數值代入），求 k 的數值。',v,'F = Gm₁m₂/r²；k = '+m+' × '+b+' / '+r+'² = '+v+'。');
 }),
 template('gravity-ratio','gravity','ratio','比例推理',3,'relative-mass-and-distance',pick=>{
  const r=pick(2,5),a=pick(2,6),b=pick(2,6),m=a*r*r,v=a*b;
  return numeric('兩質點間引力原為 F。第一質點質量變為原本的 '+m+' 倍，第二質點質量變為原本的 '+b+' 倍，距離變為原本的 '+r+' 倍。求新引力與 F 的比值。',v,'F 與兩質量乘積成正比，與距離平方成反比。比值 = '+m+' × '+b+' / '+r+'² = '+v+'。');
 }),
 template('rate-stoichiometry','rate-basic','ratio','計算',2,'stoichiometric-forward-rate',pick=>{
  const n=pick(1,12),v=3*n;
  return numeric('在固定體積下，反應 N₂ + 3H₂ → 2NH₃。某時間內 N₂ 的平均消耗速率為 '+n+' mol/(L·s)，求 H₂ 的平均消耗速率大小，單位為 mol/(L·s)。',v,'依反應式係數，H₂ 消耗速率大小為 N₂ 的 3 倍，因此為 '+v+' mol/(L·s)。','mol/(L·s)');
 }),
 template('rate-inverse','rate-basic','ratio','計算',3,'infer-normalized-rate',pick=>{
  const n=pick(1,12),v=2*n;
  return numeric('在固定體積下，反應 N₂ + 3H₂ → 2NH₃。NH₃ 的平均生成速率為 '+v+' mol/(L·s)。依反應係數標準化，求此反應的平均反應速率，單位為 mol/(L·s)。',n,'反應速率 = NH₃ 生成速率除以係數 2，即 '+v+' / 2 = '+n+' mol/(L·s)。','mol/(L·s)');
 })
]);
const getTemplate=id=>templates.find(t=>t.id===id);
function instantiate(id,seed){
 const t=getTemplate(id);
 if(!t||typeof seed!=='string'||!hex(seed))fail('invalid-parametric-template-or-seed',400);
 let counter=0;
 const pick=(lo,hi)=>lo+parseInt(hash([VERSION,id,seed,counter++]).slice(0,8),16)%(hi-lo+1);
 const d=t.build(pick);
 if(!int(Math.abs(d.answer.value))||d.answer.tolerance!==0||d.options.length||!d.stem||!d.solution)fail('invalid-parametric-solution');
 return {...d,templateId:id,templateVersion:VERSION,structureFingerprint:hash([VERSION,t.kind,t.key,t.structure]),seed};
}
const questionHash=q=>hash(C.validate('question',q));
// No self-approval: require existing trusted immutable independent reviews,
// exact current hash and versions plus an independently authorized receipt.
function reviewed(entry,policy,now){return Governance.verifyEntry(entry,policy,now);}

function createSupplyService({editor,teacherReader,loadPool,readPolicy,lookupRights,loadHistory,loadState,loadMetrics,cache,now=Date.now}={}){
 if(![loadPool,readPolicy,lookupRights,loadHistory,loadState,loadMetrics,now].every(x=>typeof x==='function'))throw TypeError('trusted stage15 repositories required');
 const deps={editor,teacherReader};
 return async(session,owner,request,opt={})=>{
  if(!C.isUid(owner)||!C.isId(request?.scopeId)||!int(request?.scopeRevision,1))fail('invalid-supply-scope',400);
  const clock=()=>{const n=now();if(!int(n))fail('invalid-supply-clock',503);return n;};
  async function scope(){
   const s=await session.read('scope',request.scopeId);
   if(!s||s.ownerId!==owner||s.scopeId!==request.scopeId||s.revision!==request.scopeRevision)fail('stale-scope-revision');
   C.validate('scope',s);
   if(!['confirmed','partial'].includes(s.resolutionStatus))fail('supply-scope-unconfirmed');
   return s;
  }
  const initial=await scope(),scopeHash=hash(initial),parts=initial.bundle?.parts??(initial.editor?[initial.editor]:[]);
  const links=initial.conceptVersions.map(x=>({...x,graphHash:parts.find(p=>p.selectedIds.includes(x.conceptId))?.graphHash}));
  if(links.some(x=>!hex(x.graphHash)))fail('supply-scope-evidence-missing');
  async function resolve(link,mode){
   const t=await S.resolveTarget(session,owner,{scopeId:request.scopeId,scopeRevision:request.scopeRevision,conceptId:link.conceptId,assessmentMode:mode},deps);
   if(t.graphHash!==link.graphHash)fail('supply-scope-changed');
   return t;
  }
  const resolvers=new Map();
  async function target(link,mode,fresh=false){
   const key=JSON.stringify([link.conceptId,mode]);
   if(!fresh&&resolvers.has(key))return resolvers.get(key);
   let t;
   try{t=await resolve(link,mode);}catch(e){if(!['reference-concept-unconfirmed','reference-personal-boundary','reference-concept-unresolved'].includes(e?.code))throw e;t=null;}
   resolvers.set(key,t);return t;
  }
  async function policy(){
   const p=await readPolicy();
   if(!p||!int(p.revision,1)||!C.isId(p.validatorVersion)||!Array.isArray(p.generatorVersions)||!p.generatorVersions.length||p.generatorVersions.length>50||!p.generatorVersions.every(C.isId)||!stages.every(k=>C.isId(p.reviewerVersions?.[k])))fail('supply-policy-unavailable',503);
   return structuredClone(p);
  }
  async function history(){
   const h=await loadHistory(session,owner,request);
   if(!h||!int(h.revision)||!Array.isArray(h.recent)||h.recent.length>20||h.recent.some(x=>!C.isId(x.questionId)||!hex(x.structureFingerprint)||!Array.isArray(x.stemHashes)||x.stemHashes.length!==2||!x.stemHashes.every(hex)||(x.fingerprints!=null&&!Governance.validFingerprint(x.fingerprints))))fail('supply-history-unavailable',503);
   return structuredClone(h);
  }
  async function snapshot(){
   const p=await policy(),h=await history(),rows=await loadPool(links.map(x=>({...x})),[...initial.assessmentModes]);
   if(!rows||!int(rows.revision,1)||!Array.isArray(rows.entries)||rows.entries.length>256)fail('supply-pool-unavailable',503);
   const state=await loadState(session,owner,request,P.scopeBinding(initial));
   const variants=Object.fromEntries(links.map(l=>[l.conceptId,state?.rows?.[l.conceptId]?.learning?.wrongVariant??null]));
   const metrics=await loadMetrics(session,owner,request);
   const duplicates=Object.fromEntries(links.map(l=>[l.conceptId,metrics.find(x=>x.conceptId===l.conceptId&&x.conceptRevision===l.revision)?.duplicateStructures??[]]));
   return {p,h,rows,variants,duplicates};
  }
  const recentStructure=(h,k)=>h.recent.slice(-5).some(x=>x.structureFingerprint===k);
  const recentQuestion=(h,q)=>h.recent.some(x=>x.questionId===q.questionId||x.stemHashes.some((v,i)=>v===Cache.stemFingerprints(q.stem)[i]));
  async function rights(entry,targets){
   const q=entry.question,h=questionHash(q);
   if(q.sourceKind==='reference_guided_original'){
    if(typeof cache?.getForGeneration!=='function'||!Array.isArray(entry.referenceProofs)||entry.referenceProofs.length!==q.referenceIds.length||!sameSet(q.referenceIds,entry.referenceProofs.map(x=>x.referenceId)))return null;
    const refs=[];
    for(const t of targets){
     const found=await cache.getForGeneration(session,owner,{scopeId:request.scopeId,scopeRevision:request.scopeRevision,conceptId:t.node.id,assessmentMode:q.assessmentMode});
     refs.push(...found.references);
    }
    if(!entry.referenceProofs.every(x=>hex(x.snapshotHash)&&refs.some(r=>r.referenceId===x.referenceId&&r.snapshotHash===x.snapshotHash)))return null;
   }else if(q.sourceKind==='licensed_original'){
    if(!q.referenceIds.length)return null;
   }else if(q.referenceIds.length)return null;
   // Trusted independent rights registry, not an assertion from a question,
   // model or learner. Check even original/parametric ownership rights.
   const proof=await lookupRights(q.questionId,q.revision);
   if(!proof||proof.questionHash!==h||proof.sourceKind!==q.sourceKind||proof.revoked!==false||proof.groundingDerived!==false||proof.rightsVerified!==true||proof.allowDelivery!==true||!C.isId(proof.evidenceId)||!int(proof.validUntil,clock()+1)||!Array.isArray(proof.referenceIds)||!sameSet(proof.referenceIds,q.referenceIds))return null;
   if(q.sourceKind==='licensed_original'&&(proof.humanOriginalVerified!==true||proof.attributionReady!==true||proof.allowOriginalReuse!==true))return null;
   return hash(proof);
  }
  async function inventory(snap,fresh=false){
   const {p,h,rows,variants,duplicates}=snap,out=[],seen=new Set(),byId=new Map();
   const novel=(q,assessment)=>{const fp=Governance.fingerprints(q,assessment);return q.conceptIds.every(id=>!duplicates[id]?.includes(fp.structure)&&Mastery.distinct(variants[id],{questionId:q.questionId,structure:fp.structure,reasoning:fp.reasoning}));};
   // Current trusted registry must not expose competing heads for one identity.
   const heads=new Map();for(const e of rows.entries){const q=e?.question;if(C.isId(q?.questionId)){if(heads.has(q.questionId))fail('duplicate-pool-question');heads.set(q.questionId,q.revision);}}
   const linkMap=new Map(links.map(x=>[x.conceptId,x]));
   for(const e of rows.entries){
    if(!reviewed(e,p,clock()))continue;
    const q=e.question,duplicate=Governance.recentDecision(q,e.qualityAssessment,h,clock());
    if(!duplicate.allowed||!novel(q,e.qualityAssessment))continue;
    if(q.conceptIds.length>4||q.prerequisiteSkills.length>12||!q.conceptIds.every(id=>linkMap.has(id))||!q.prerequisiteSkills.every(id=>linkMap.has(id))||!initial.assessmentModes.includes(q.assessmentMode)||(duplicate.reason!=='due-wrong-review'&&(recentQuestion(h,q)||recentStructure(h,q.structureFingerprint))))continue;
    const targets=[];
    for(const id of q.conceptIds){const t=await target(linkMap.get(id),q.assessmentMode,fresh);if(t)targets.push(t);}
    if(targets.length!==q.conceptIds.length||new Set(targets.map(t=>t.book.bookId)).size!==1||!q.scopeCompatibility.some(c=>c.editionId===targets[0].book.bookId&&c.concepts.length===targets.length&&c.concepts.every(x=>q.conceptIds.includes(x.conceptId)&&linkMap.get(x.conceptId)?.revision===x.revision)))continue;
    const tools=[];
    for(const id of q.prerequisiteSkills){for(const mode of initial.assessmentModes){const t=await target(linkMap.get(id),mode,fresh);if(t){tools.push(t);break;}}}
    if(tools.length!==q.prerequisiteSkills.length||!e.qualityAssessment.prerequisiteTools.every(x=>[...targets,...tools].some(t=>t.node.prerequisiteTools.includes(x))))continue;
    const concepts=[...new Map([...targets,...tools].flatMap(t=>[t.node,t.parent]).map(x=>[x.id,x])).values()],text=[q.stem,...q.options,q.solution].join('\n');
    if(!targets.every(t=>K.checkBoundary({concepts},{skillId:t.node.id,confirmedIds:[...q.conceptIds,...q.prerequisiteSkills],assessmentMode:q.assessmentMode,requiredConceptIds:[...q.conceptIds,...q.prerequisiteSkills],text}).allowed))continue;
    const proof=await rights(e,targets);if(!proof)continue;
    const id='pool:'+hash([q.questionId,q.revision]);
    if(seen.has(id))fail('duplicate-pool-question');seen.add(id);
    out.push({id,links:q.conceptIds.map(id=>({...linkMap.get(id)})),primaryConceptId:q.primaryConceptId,assessmentMode:q.assessmentMode,difficulty:q.difficulty,questionType:q.type,prerequisiteConceptIds:[...q.prerequisiteSkills],integrationVerified:q.conceptIds.length>1,route:'verified-pool'});
    byId.set(id,{entry:e,proof});
   }
   for(const l of links)for(const mode of initial.assessmentModes){
    const t=await target(l,mode,fresh);if(!t)continue;
    for(const z of templates.filter(x=>x.kind===t.node.kind&&x.key===t.node.key&&x.mode===mode)){
     const seed=hash([VERSION,l.conceptId,l.revision,h.revision,z.id]),d=instantiate(z.id,seed);
     const preview={...d,questionId:'param:'+hash([d.templateId,d.seed,l.conceptId,l.revision]),conceptIds:[l.conceptId],assessmentMode:mode,validationStatus:'pending'};
     if(!novel(preview,null)||!Governance.recentDecision(preview,null,h,clock()).allowed||recentStructure(h,d.structureFingerprint)||h.recent.some(x=>x.stemHashes.some((v,i)=>v===Cache.stemFingerprints(d.stem)[i])))continue;
     if(!K.checkBoundary({concepts:[t.node,t.parent]},{skillId:t.node.id,confirmedIds:[l.conceptId],assessmentMode:mode,text:d.stem+'\n'+d.solution}).allowed)continue;
     const id='template:'+hash([z.id,l.conceptId,l.revision]);
     if(seen.has(id))fail('duplicate-template');seen.add(id);
     out.push({id,links:[{...l}],primaryConceptId:l.conceptId,assessmentMode:mode,difficulty:z.difficulty,questionType:d.type,prerequisiteConceptIds:[],integrationVerified:false,route:'parametric'});
     byId.set(id,{draft:d,target:t});
    }
   }
   if(out.length>512)fail('supply-capacity',503);
   return {out,byId};
  }
  const first=await snapshot(),inv=await inventory(first);
  // Reuse stage13 policy, not a competing concept/difficulty scheduler.
  const routes=opt.routes??['verified-pool','parametric'];
  if(!Array.isArray(routes)||!routes.length||routes.some(x=>!['verified-pool','parametric'].includes(x)))fail('invalid-supply-route',400);
  const selectionTarget=opt.target;
  if(selectionTarget!=null&&(!Array.isArray(selectionTarget.conceptIds)||!int(selectionTarget.difficulty,1,5)||typeof selectionTarget.assessmentMode!=='string'))fail('invalid-supply-selectionTarget',400);
  const scheduler=P.createScheduler({...deps,loadState,loadMetrics,loadSupply:async()=>inv.out.filter(x=>routes.includes(x.route)&&(!selectionTarget||x.difficulty===selectionTarget.difficulty&&x.assessmentMode===selectionTarget.assessmentMode&&sameSet(x.links.map(l=>l.conceptId),selectionTarget.conceptIds)))});
  const result=await scheduler(session,owner,request,{...opt,now:clock()});
  if(!result.selection)return {...result,question:null,usableForDelivery:false};
  const selected=inv.byId.get(result.selection.candidateId);
  const latest=await snapshot();
  if(!eq(first,latest)||hash(await scope())!==scopeHash)fail('supply-snapshot-changed');
  const current=await inventory(latest,true),row=current.byId.get(result.selection.candidateId);
  if(!row||!eq(row,selected))fail('supply-evidence-changed');
  if(hash(await scope())!==scopeHash||!eq(await policy(),first.p)||!eq(await history(),first.h))fail('supply-snapshot-changed');
  if(row.entry){
   return {status:'verified-candidate',selection:result.selection,question:structuredClone(row.entry.question),poolRevision:first.rows.revision,approvalHash:hash(row.entry.approval),rightsHash:row.proof,usableForDelivery:false};
  }
  const d=row.draft,t=row.target,l=result.selection.conceptVersions[0];
  const question=C.validate('question',{schemaVersion:C.VERSION,createdAt:clock(),questionId:'param:'+hash([d.templateId,d.seed,l.conceptId,l.revision]),language:'zh-TW',type:d.type,stem:d.stem,options:d.options,answer:d.answer,solution:d.solution,conceptIds:[l.conceptId],primaryConceptId:l.conceptId,assessmentMode:result.selection.assessmentMode,difficulty:result.selection.difficulty,prerequisiteSkills:[],sourceKind:'parametric_verified',referenceIds:[],structureFingerprint:d.structureFingerprint,validationStatus:'pending',generatorVersion:VERSION,validatorVersion:null,scopeCompatibility:[{editionId:t.book.bookId,concepts:[{conceptId:l.conceptId,revision:l.revision}]}],revision:1});
  return {status:'pending-validation',selection:result.selection,question,templateProof:{templateId:d.templateId,templateVersion:VERSION,seed:d.seed},requiredReviews:[...stages],usableForDelivery:false};
 };
}
function describeTemplate(id){const t=getTemplate(id);if(!t)fail('invalid-parametric-template-or-seed',400);const {kind,key,mode,difficulty}=t;return {kind,key,mode,difficulty};}
module.exports={VERSION,templateIds:Object.freeze(templates.map(t=>t.id)),instantiate,describeTemplate,questionHash,createSupplyService};
