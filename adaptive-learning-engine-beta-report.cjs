'use strict';
// Report text is private, never a search query or approval. Only a separately
// authenticated governance worker may publish a two-reviewer evidence receipt.
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const issues=Object.freeze(['answer','wording','render','scope','too-easy','too-hard','duplicate']);
const quality=new Set(['answer','wording','render']);
const fail=(code,status=409)=>{throw Object.assign(Error(code),{code,status});};
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function description(x){if(typeof x!=='string'||x.trim().length<6||x.length>1200||/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(x))fail('study-report-description',400);return x.trim();}
const reportId=(presentationId,issue)=>'report:'+hash([presentationId,issue]);
function reviewEvidence(v,questionHash,issue,at){
 if(!v||v.version!==1||v.questionHash!==questionHash||v.issueType!==issue||!quality.has(issue)||v.revoked!==false||!C.isId(v.id)||!Number.isSafeInteger(v.reviewedAt)||v.reviewedAt>at||!['confirmed','rejected'].includes(v.status)||typeof v.globalIsolation!=='boolean'||v.globalIsolation&&v.status!=='confirmed'||!Array.isArray(v.reviews)||v.reviews.length!==2||new Set(v.reviews.map(x=>x?.reviewerId)).size!==2||v.reviews.some(x=>!C.isId(x?.reviewerId)||!C.isId(x.evidenceId)||x.decision!==v.status||typeof x.reason!=='string'||!x.reason.trim()||x.reason.length>1200)||new Set(v.reviews.map(x=>x.evidenceId)).size!==2)return null;
 return v;
}
const normalize=x=>x.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
// A new immutable scope version may narrow only a single explicitly identified
// leaf or its already verified hard boundary. Never infer a wider exclusion.
async function revise(s,editor,conceptId,phrase,at){
 if(!C.isId(conceptId)||!s.confirmedConceptIds.includes(conceptId)||typeof phrase!=='string'||!phrase.trim()||phrase.length>200)fail('study-exclusion-invalid',400);
 const parts=s.bundle?.parts??(s.editor?[s.editor]:[]),p=parts.find(x=>x.selectedIds.includes(conceptId));
 if(!p)fail('study-exclusion-invalid');
 const graph=await editor.preview(p.selection),node=graph.graph.concepts.find(n=>n.id===conceptId);
 if(graph.graphHash!==p.graphHash||node?.status!=='verified'||node.level!=='skill')fail('study-exclusion-evidence');
 const key=normalize(phrase),leaf=[node.name,...node.aliases].some(x=>normalize(x)===key);
 const boundary=node.excludedContent.some(x=>normalize(x)===key)||(key==='三維向量'&&['plane-dot','plane-projection'].includes(node.kind));
 if(!leaf&&!boundary)fail('study-exclusion-unresolved',400);
 const skill=leaf?node.name:phrase.trim(),next=structuredClone(s);
 if(next.personalExclusions.some(x=>x.conceptId===conceptId&&normalize(x.skill)===normalize(skill)))fail('study-exclusion-exists');
 next.personalExclusions.push({conceptId,skill});
 if(leaf){
  const part=next.bundle?.parts.find(x=>x.selectedIds.includes(conceptId))??next.editor;
  part.selectedIds=part.selectedIds.filter(x=>x!==conceptId);
  next.confirmedConceptIds=next.confirmedConceptIds.filter(x=>x!==conceptId);
  next.conceptVersions=next.conceptVersions.filter(x=>x.conceptId!==conceptId);
  const modes=new Set(),editions=new Set();
  for(const item of next.bundle?.parts??[next.editor]){
   const v=await editor.preview(item.selection);
   if(v.graphHash!==item.graphHash)fail('study-exclusion-evidence');
   for(const id of item.selectedIds.filter(id=>next.confirmedConceptIds.includes(id))){const n=v.graph.concepts.find(n=>n.id===id);if(!n||n.status!=='verified')fail('study-exclusion-evidence');n.assessmentModes.forEach(x=>modes.add(x));editions.add(item.selection.bookId);}
  }
  next.assessmentModes=[...modes];next.editionIds=[...editions];
  const selected=(next.bundle?.parts??[next.editor]).reduce((n,p)=>n+p.selectedIds.length,0);
  next.resolutionStatus=next.confirmedConceptIds.length?(selected===next.confirmedConceptIds.length?'confirmed':'partial'):'draft';
 }
 next.createdAt=at;next.revision++;
 return C.validate('scope',next);
}
module.exports={issues,quality,description,reportId,reviewEvidence,revise,validHash};
