'use strict';
// Stage 18: server-only pure governance and bounded private dedup. No issuance,
// storage mutation, human approval, provider calls or public endpoint.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Q=require('./adaptive-learning-engine-beta-quality.cjs');
const A=require('./adaptive-learning-engine-beta-reference-patterns.cjs');
const VERSION='beta-governance-v1',WINDOW=20,STRUCTURE_WINDOW=5;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const stages=['deterministic','blind-solve','quality'];
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[−–—]/gu,'-').replace(/[×∙⋅]/gu,'*').replace(/[\p{Z}\s。！？、；：!?;:「」『』“”‘’]/gu,'').replace(/(?<!\d)\.|\.(?!\d)/gu,'');
const numeric=s=>norm(s.normalize('NFKC').replace(/[−–—]/gu,'-').replace(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/gu,'#'));
function fingerprints(q,assessment=null){
 const stem=norm(q.stem),shape=numeric(q.stem),opts=q.options.map(norm).sort(),numberOpts=q.options.map(numeric).sort();
 const chars=Array.from(shape),grams=new Set();
 for(let i=0;i+2<chars.length;i++)grams.add(hash(chars.slice(i,i+3).join('')));
 const reasoning=assessment?.actualConcepts?.map(x=>[x.conceptId,x.reasoningSteps]).sort((a,b)=>a[0].localeCompare(b[0]));
 return {version:VERSION,exact:hash([q.type,stem,opts]),numbers:hash([q.type,shape,numberOpts]),stem:hash(stem),numberStem:hash(shape),structure:q.structureFingerprint,
  semanticGroup:hash([[...q.conceptIds].sort(),q.assessmentMode,q.type]),reasoning:reasoning?hash([q.assessmentMode,q.type,reasoning,assessment.contextKind]):null,
  grams:[...grams].sort().slice(0,512)};
}
function validFingerprint(f){
 return exact(f,['version','exact','numbers','stem','numberStem','structure','semanticGroup','reasoning','grams'])&&f.version===VERSION&&['exact','numbers','stem','numberStem','structure','semanticGroup'].every(k=>hex(f[k]))&&(f.reasoning===null||hex(f.reasoning))&&Array.isArray(f.grams)&&f.grams.length<=512&&new Set(f.grams).size===f.grams.length&&f.grams.every(hex);
}
function similarity(a,b){
 if(!a.length||!b.length)return 0;
 const y=new Set(b),n=a.filter(x=>y.has(x)).length;
 return n/(a.length+b.length-n);
}
function dueReview(q,h,now){
 const t=h.reviewIntent;
 return q.validationStatus==='approved'&&t?.status==='unresolved'&&t.questionId===q.questionId&&t.questionRevision===q.revision&&t.questionHash===hash(q)&&int(t.dueAt)&&t.dueAt<=now&&h.recent.some(x=>x.questionId===q.questionId&&x.questionRevision===q.revision&&x.questionHash===t.questionHash&&x.outcome==='incorrect');
}
function recentDecision(q,assessment,h,now){
 if(!h||!Array.isArray(h.recent)||h.recent.length>WINDOW||!int(now))return {allowed:false,reason:'invalid-history'};
 const f=fingerprints(q,assessment),rows=h.recent;
 if(rows.some(x=>!x||!C.isId(x.questionId)||!hex(x.structureFingerprint)||(x.fingerprints!=null&&(!validFingerprint(x.fingerprints)||x.fingerprints.structure!==x.structureFingerprint))))return {allowed:false,reason:'invalid-history'};
 const review=dueReview(q,h,now);
 for(const [i,row] of rows.entries()){
  const x=row.fingerprints,near=i>=rows.length-STRUCTURE_WINDOW;
  let reason=row.questionId===q.questionId?'same-question':null;
  if(x){
   if(f.exact===x.exact||f.stem===x.stem)reason='exact-repeat';
   else if(f.numbers===x.numbers||f.numberStem===x.numberStem)reason='number-variant';
   else if(f.semanticGroup===x.semanticGroup&&Math.min(f.grams.length,x.grams.length)>=12&&similarity(f.grams,x.grams)>=.80)reason='lexical-near-repeat';
   else if(near&&f.reasoning&&f.reasoning===x.reasoning)reason='reasoning-repeat';
  }
  if(!reason&&near&&row.structureFingerprint===f.structure)reason='structure-repeat';
  if(reason&&!review)return {allowed:false,reason};
  // Exception only for the exact, due, independently verified wrong question.
  // Never an exception for a different near-duplicate candidate.
 }
 return {allowed:true,reason:review?'due-wrong-review':'novel'};
}
function assessmentOK(q,a,policy){
 const ks=['rubricVersion','scores','actualConcepts','prerequisiteConceptIds','prerequisiteTools','assessmentMode','difficulty','contextKind','optionChecks'];
 if(!exact(a,ks)||a.rubricVersion!==Q.VERSION||a.rubricVersion!==policy.reviewerVersions.quality||!exact(a.scores,Q.DIMENSIONS)||!Q.DIMENSIONS.every(k=>((k==='distractorQuality'&&q.type==='numeric')||(k==='referenceRelevance'&&q.sourceKind!=='reference_guided_original'))?a.scores[k]===null:int(a.scores[k],4)&&a.scores[k]<=5)||a.assessmentMode!==q.assessmentMode||a.difficulty!==q.difficulty||!['abstract','authentic-application','self-contained-hypothetical'].includes(a.contextKind))return false;
 if(!Array.isArray(a.actualConcepts)||!same(a.actualConcepts.map(x=>x?.conceptId),q.conceptIds)||!a.actualConcepts.every(x=>exact(x,['conceptId','reasoningSteps'])&&Array.isArray(x.reasoningSteps)&&x.reasoningSteps.length>=1&&x.reasoningSteps.length<=10&&x.reasoningSteps.every(v=>A.vocabulary.reasoningSteps.includes(v)))||!same(a.prerequisiteConceptIds,q.prerequisiteSkills)||!Array.isArray(a.prerequisiteTools)||a.prerequisiteTools.length>40||new Set(a.prerequisiteTools).size!==a.prerequisiteTools.length||!a.prerequisiteTools.every(x=>typeof x==='string'&&x.length<=200)||!Array.isArray(a.optionChecks))return false;
 if(q.type==='numeric')return a.optionChecks.length===0;
 return a.optionChecks.length===q.options.length&&new Set(a.optionChecks.map(x=>x?.index)).size===q.options.length&&a.optionChecks.every(x=>exact(x,['index','correct','misconception','quality'])&&int(x.index)&&x.index<q.options.length&&typeof x.correct==='boolean'&&x.correct===q.answer.indices.includes(x.index)&&int(x.quality,4)&&x.quality<=5&&(x.correct?x.misconception===null:A.vocabulary.distractorMisconceptions.includes(x.misconception)));
}
// Registry receipts are supplied only by trusted server repositories. Passing
// the three model/code checks never creates a receipt or mutates pending bytes.
function verifyEntry(entry,policy,now){
 try{
  const q=C.validate('question',entry.question),p=C.validate('question',entry.pendingQuestion);
  if(!int(now)||!int(policy?.revision,1)||q.validationStatus!=='approved'||p.validationStatus!=='pending'||p.validatorVersion!==null||q.validatorVersion!==policy.validatorVersion||!policy.generatorVersions.includes(q.generatorVersion)||!['reference_guided_original','verified_original_no_reference','parametric_verified'].includes(q.sourceKind))return false;
  const projected={...p,validationStatus:'approved',validatorVersion:policy.validatorVersion};
  if(hash(projected)!==hash(q))return false;
  const ph=hash(p),ah=hash(q),rubric=entry.qualityAssessment,rh=hash(rubric);
  if(!assessmentOK(p,rubric,policy)||!Array.isArray(entry.reviews)||entry.reviews.length!==3)return false;
  const refs=entry.referenceProofs??[],template=entry.templateProof??null;
  if(!Array.isArray(refs)||!same(refs.map(x=>x?.referenceId),p.referenceIds)||!refs.every(x=>exact(x,['referenceId','snapshotHash'])&&hex(x.referenceId)&&hex(x.snapshotHash)))return false;
  if(p.sourceKind==='parametric_verified'?!(exact(template,['templateId','templateVersion','seed'])&&C.isId(template.templateId)&&template.templateVersion===p.generatorVersion&&hex(template.seed)):template!==null)return false;
  const candidateHash=hash([p,template,refs]),seen=new Set(),ids=new Set();
  for(const raw of entry.reviews){
   const v=C.validate('review',raw);
   if(v.decision!=='passed'||v.questionId!==p.questionId||v.questionRevision!==p.revision||v.questionHash!==ph||v.validatorVersion!==policy.validatorVersion||v.reviewerVersion!==policy.reviewerVersions[v.stage]||seen.has(v.stage)||ids.has(v.id)||v.id!=='review:'+hash([v.validatorVersion,ph,v.stage,v.decision,v.reason]))return false;
   if(v.stage==='quality'&&v.reason!=='quality-rubric-passed-not-approval:'+rh)return false;
   if(v.stage==='blind-solve'&&v.reason!=='blind-agreement-not-approval')return false;
   if(v.stage==='deterministic'&&v.reason!==(p.sourceKind==='parametric_verified'?'template-and-structure-passed':'structure-only-passed'))return false;
   seen.add(v.stage);ids.add(v.id);
  }
  const a=entry.approval,g=entry.governance;
  return stages.every(x=>seen.has(x))&&new Set(Object.values(policy.reviewerVersions)).size===3&&a?.status==='approved'&&a.revoked===false&&C.isId(a.evidenceId)&&a.independentAuthorizationVerified===true&&a.independentReviewsVerified===true&&a.privacyVerified===true&&a.scopeVerified===true&&a.questionHash===ah&&a.pendingQuestionHash===ph&&a.candidateHash===candidateHash&&a.qualityAssessmentHash===rh&&a.questionId===q.questionId&&a.questionRevision===q.revision&&a.validatorVersion===policy.validatorVersion&&a.policyRevision===policy.revision&&int(a.validUntil,now+1)&&hash(a.reviewHashes)===hash(entry.reviews.map(hash))&&
   g?.version===VERSION&&g.status==='active'&&int(g.revision,1)&&g.questionId===q.questionId&&g.questionRevision===q.revision&&g.questionHash===ah&&g.approvalHash===hash(a);
 }catch{return false;}
}
// Pure state event. The durable compare-and-set and trusted admin authorization
// are stage 19/23 work. Terminal states cannot be reactivated; a new question
// revision needs a separate pending candidate, reviews and receipt.
function isolate(state,event){
 if(state?.version!==VERSION||state.status!=='active'||!int(state.revision,1)||!C.isId(state.questionId)||!int(state.questionRevision,1)||!hex(state.questionHash)||!hex(state.approvalHash)||!exact(event,['expectedRevision','questionHash','kind','evidenceId'])||event.expectedRevision!==state.revision||event.questionHash!==state.questionHash||!C.isId(event.evidenceId)||!['wrong-question','source-withdrawn','superseded'].includes(event.kind)||state.revision===Number.MAX_SAFE_INTEGER)throw Error('invalid-governance-transition');
 return Object.freeze({...state,revision:state.revision+1,status:event.kind==='wrong-question'?'quarantined':event.kind==='source-withdrawn'?'withdrawn':'superseded',eventEvidenceId:event.evidenceId});
}
module.exports={VERSION,WINDOW,STRUCTURE_WINDOW,fingerprints,validFingerprint,recentDecision,assessmentOK,verifyEntry,isolate};
