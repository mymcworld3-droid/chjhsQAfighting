'use strict';
// Ordinary self-contained AI exercises, not independent human/source approval.
// All evidence is private server-side work, subject to the same deterministic,
// blind-solve, quality, scope and D1 budget checks.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const G=require('./adaptive-learning-engine-beta-governance.cjs');
const V=require('./adaptive-learning-engine-beta-validator.cjs');
const Q=require('./adaptive-learning-engine-beta-quality.cjs');
const {GENERATOR_VERSION}=require('./adaptive-learning-engine-beta-generator.cjs');
const {existingModelConfigured}=require('./adaptive-learning-engine-beta-api.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=()=>{throw Object.assign(Error('queue-governance-unavailable'),{code:'queue-governance-unavailable',status:409});};
const versions={deterministic:V.DETERMINISTIC,'blind-solve':V.BLIND,quality:Q.VERSION};
function permission(env){
 return existingModelConfigured(env)?{education:true,questionGeneration:true,questionValidation:true,blindSolve:true,qualityReview:true,referenceGeneration:false}:false;
}
async function loadSupply(editor,targets,modes,{session,owner,request}={}){
 if(!session||!C.isUid(owner)||!C.isId(request?.scopeId))return [];
 const scope=await session.read('scope',request.scopeId);
 if(!scope||scope.ownerId!==owner||scope.revision!==request.scopeRevision)return [];
 const parts=scope.bundle?.parts??(scope.editor?[scope.editor]:[]),out=[];
 for(const part of parts){
  const p=await editor.preview(part.selection);
  if(p.graphHash!==part.graphHash||!['verified','catalog-practice'].includes(p.graph.status))continue;
  for(const link of targets.filter(t=>part.selectedIds.includes(t.conceptId)&&t.graphHash===p.graphHash)){
   const n=p.graph.concepts.find(n=>n.id===link.conceptId);
   if(!['verified','catalog-practice'].includes(n?.status)||n.level!=='skill')continue;
   const mode=n.assessmentModes.find(m=>modes.includes(m));if(!mode)continue;
   for(let difficulty=1;difficulty<=5;difficulty++)out.push({id:'local-original:'+hash([link,mode,difficulty]),links:[link],primaryConceptId:link.conceptId,assessmentMode:mode,difficulty,questionType:'single',prerequisiteConceptIds:[],integrationVerified:false,route:'original'});
  }
 }
 return out.slice(0,500);
}
async function verifyPrivateReview(lookup,c,ch,at,e){
 const p=c.question,ph=hash(p),rh=hash(e?.qualityAssessment??null);
 if(p.sourceKind!=='verified_original_no_reference'||p.generatorVersion!==GENERATOR_VERSION||p.validationStatus!=='pending'||p.validatorVersion!==null||p.referenceIds.length||c.referenceProofs.length||c.templateProof!==null||p.type!=='single'||p.conceptIds.length!==1||p.options.length>4||p.prerequisiteSkills.length||!e||e.status!=='pending-governance'||e.usableForDelivery!==false||ch!==hash([p,c.templateProof,c.referenceProofs])||e.candidateHash!==ch||e.questionHash!==ph||e.qualityAssessmentHash!==rh||!G.assessmentOK(p,e.qualityAssessment,{reviewerVersions:versions})||!Array.isArray(e.reviews)||e.reviews.length!==3)fail();
 const reasons={deterministic:'structure-only-passed','blind-solve':'blind-agreement-not-approval',quality:'quality-rubric-passed-not-approval:'+rh};
 const seen=new Set();
 for(const raw of e.reviews){
  const r=C.validate('review',raw);
  if(!Object.hasOwn(versions,r.stage)||seen.has(r.stage)||r.questionId!==p.questionId||r.questionRevision!==p.revision||r.questionHash!==ph||r.validatorVersion!==V.VERSION||r.reviewerVersion!==versions[r.stage]||r.decision!=='passed'||r.reason!==reasons[r.stage]||r.createdAt>at||r.id!=='review:'+hash([V.VERSION,ph,r.stage,r.decision,r.reason]))fail();
  seen.add(r.stage);
 }
 const question=C.validate('question',{...p,validationStatus:'approved',validatorVersion:V.VERSION}),questionHash=hash(question);
 const withdrawn=await lookup('studyWrongQuestion',questionHash);
 if(withdrawn?.questionHash===questionHash)fail();
 return {e:{qualityAssessment:e.qualityAssessment},question,questionHash,evidenceHash:hash(['private-runtime-reviewed-v1',ch,e])};
}
module.exports={permission,loadSupply,verifyPrivateReview};
