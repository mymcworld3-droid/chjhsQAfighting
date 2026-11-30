'use strict';
// Shared, read-only registry validation used by dispatch and release audit.
// No approval producer, no scope bypass, no provider call.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const G=require('./adaptive-learning-engine-beta-governance.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const fail=code=>{throw Object.assign(Error(code),{code,status:409});};
async function verifyRegistryEvidence(lookup,c,candidateHash,at){
  const p=await lookup('policy','current'),q=c.question;
  const e=await lookup('question',q.questionId);
  if(!G.verifyEntry(e,p,at)||e.question.revision!==q.revision||e.approval.candidateHash!==candidateHash||hash(e.pendingQuestion)!==hash(q))fail('queue-governance-unavailable');
  const approved=e.question,qh=hash(approved),rights=await lookup('rights',q.questionId);
  if(!rights||rights.questionId!==q.questionId||rights.questionRevision!==q.revision||rights.questionHash!==qh||rights.sourceKind!==q.sourceKind||rights.revoked!==false||rights.groundingDerived!==false||rights.rightsVerified!==true||rights.allowDelivery!==true||!C.isId(rights.evidenceId)||!int(rights.validUntil,at+1)||!same(rights.referenceIds,q.referenceIds))fail('queue-rights-unavailable');
  const sourceHashes=[];
  for(const x of c.referenceProofs){
   const r=await lookup('reference',x.referenceId);
   if(!r||r.referenceId!==x.referenceId||r.snapshotHash!==x.snapshotHash||r.revoked!==false||r.groundingDerived!==false||r.allowGeneration!==true||r.allowSharedReuse!==true||!C.isId(r.sourceId)||!int(r.sourceRevision,1)||!int(r.validUntil,at+1))fail('queue-reference-withdrawn');
   const source=await lookup('source',r.sourceId);
   if(!source||source.sourceId!==r.sourceId||source.revision!==r.sourceRevision||source.revoked!==false||source.groundingDerived!==false||source.rightsVerified!==true||source.allowGeneration!==true||!int(source.validUntil,at+1))fail('queue-source-withdrawn');
   if(r.catalogId!==undefined){
    if(!C.isId(r.catalogId))fail('queue-reference-withdrawn');
    const head=await lookup('trustedReferenceHead',r.catalogId),review=await lookup('patternReview',r.referenceId),semantic=await lookup('patternSemantic',r.referenceId);
    if(!int(head?.revision,1)||head.inactive!==false||!Array.isArray(head.ids)||head.ids.length>24||!head.ids.includes(r.referenceId)||review?.revoked!==false||review?.groundingDerived!==false||review?.allowGeneration!==true||review?.allowSharedReuse!==true||review?.rightsVerified!==true||!int(review.cacheValidUntil,at+1)||semantic?.revoked!==false||semantic?.groundingDerived!==false||semantic?.allowPatternGeneration!==true||semantic?.semanticVerified!==true||!int(semantic.cacheValidUntil,at+1)||!int(source.cacheValidUntil,at+1)||semantic.sourceSnapshotHash!==hash(source)||semantic.reviewSnapshotHash!==hash(review)||r.snapshotHash!==hash([head.revision,hash(source),hash(review),hash(semantic)]))fail('queue-reference-withdrawn');
    sourceHashes.push(hash([r,source,head,review,semantic]));
   }else sourceHashes.push(hash([r,source]));
  }
  return {e,question:approved,questionHash:qh,evidenceHash:hash([p,e.approval,e.governance,rights,sourceHashes])};
}
module.exports={verifyRegistryEvidence};
