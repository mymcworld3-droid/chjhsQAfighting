'use strict';
// Bounded, aggregate-only report. No private collections or report reviewers
// are fetched. No registry writes or approvals; scope-specific checks remain
// in the existing delivery path. Only approved question records are inspected.
const {createHash}=require('node:crypto');
const {verifyRegistryEvidence}=require('../adaptive-learning-engine-beta-registry-evidence.cjs');
const {verifySignedRegistry}=require('../adaptive-learning-engine-beta-trusted-registry.cjs');
const C=require('../adaptive-learning-engine-beta-contract.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const COLLECTION='adaptiveEngineBetaV1_registry',MAX=256;
const pathFor=(kind,id)=>COLLECTION+'/'+hash([kind,id]);
async function inspectSupply({list,lookup,now=Date.now,requireSignatures=false,key}){
 const rows=await list();
 if(!Array.isArray(rows)||rows.length>MAX)return {status:'capacity-or-invalid',approvedRecords:0,registryVerified:0};
 const out={status:'empty-registry',approvedRecords:rows.length,registryVerified:0,invalid:0,duplicateHeads:0,byOrigin:{parametric_verified:0,verified_original_no_reference:0,reference_guided_original:0},scopeCompatibilityVerified:false,releaseApproved:false};
 if(!rows.length)return out;
 if(requireSignatures&&!key)return {...out,status:'signature-key-not-configured',invalid:rows.length};
 const seen=new Set();const at=now();
 if(!Number.isSafeInteger(at)||at<0)throw Error('invalid-audit-clock');
 for(const entry of rows){
  const id=entry?.question?.questionId;
  if(!C.isId(id)){out.invalid++;continue;}
  if(seen.has(id)){out.duplicateHeads++;continue;}seen.add(id);
  try{
   // The canonical registry head, not just the list row, must match.
   const current=await lookup('question',id);
   if(!current||hash(current)!==hash(entry))throw Error('head-mismatch');
   const c={question:entry.pendingQuestion,templateProof:entry.templateProof??null,referenceProofs:entry.referenceProofs??[]};
   const ch=hash([c.question,c.templateProof,c.referenceProofs]);
   const verified=requireSignatures?await verifySignedRegistry(lookup,c,ch,at,key):await verifyRegistryEvidence(lookup,c,ch,at);
   const origin=verified.question.sourceKind;
   if(!Object.hasOwn(out.byOrigin,origin))throw Error('unsupported-origin');
   out.byOrigin[origin]++;out.registryVerified++;
  }catch{out.invalid++;}
 }
 out.status=out.registryVerified&&!out.invalid&&!out.duplicateHeads?'registry-evidence-confirmed-not-release-approval':'registry-evidence-incomplete';
 return out;
}
// The query function is fixed to the exact shared registry collection in A.
// Only linked, hashed policy/question/rights/reference/source keys are read.
async function cloudflareSupply({query,now=Date.now,requireSignatures=false,key}){
 const raw=await query("SELECT path,data FROM documents WHERE namespace='A' AND collection_path=? AND json_extract(data,'$.question.validationStatus')='approved' LIMIT 257",[COLLECTION]);
 if(!Array.isArray(raw)||raw.length>MAX)return {status:'capacity-or-invalid',approvedRecords:0,registryVerified:0};
 const entries=raw.map(x=>{const v=JSON.parse(x.data);if(!C.isId(v?.question?.questionId)||x.path!==pathFor('question',v.question.questionId))throw Error('noncanonical-head');return v;});
 const cache=new Map(raw.map(x=>[x.path,JSON.parse(x.data)]));
 async function batch(keys){
  const paths=[...new Set(keys.map(([kind,id])=>pathFor(kind,id)))].filter(p=>!cache.has(p));
  for(let i=0;i<paths.length;i+=64){
   const chunk=paths.slice(i,i+64);
   const rows=await query("SELECT path,data FROM documents WHERE namespace='A' AND collection_path=? AND path IN (SELECT value FROM json_each(?)) LIMIT 64",[COLLECTION,JSON.stringify(chunk)]);
   if(!Array.isArray(rows)||rows.some(x=>!chunk.includes(x.path))||new Set(rows.map(x=>x.path)).size!==rows.length)throw Error('invalid-registry-query');
   for(const p of chunk)cache.set(p,null);
   for(const x of rows)cache.set(x.path,JSON.parse(x.data));
  }
 }
 if(entries.length&&(!requireSignatures||key)){
  const keys=[['policy','current']];
  for(const e of entries){
   keys.push(['rights',e.question.questionId]);
   if(Array.isArray(e.referenceProofs)&&e.referenceProofs.length<=3)for(const x of e.referenceProofs)if(C.isId(x?.referenceId))keys.push(['reference',x.referenceId]);
  }
  await batch(keys);
  const sources=[];
  for(const [kind,id] of keys)if(kind==='reference'){
   const ref=cache.get(pathFor(kind,id));if(C.isId(ref?.sourceId))sources.push(['source',ref.sourceId]);
   if(C.isId(ref?.catalogId))sources.push(['trustedReferenceHead',ref.catalogId],['patternReview',id],['patternSemantic',id]);
  }
  await batch(sources);
  if(requireSignatures){
   const signed=[['trustedPolicy','current'],['trustedReferenceAccess','current']];
   for(const e of entries){const id=e.question.questionId;signed.push(['trustedSupply',id],['independentCandidate',id],['trustedImport','withdraw:'+id]);}
   for(const [kind,id] of keys)if(kind==='reference'){const r=cache.get(pathFor(kind,id));if(C.isId(r?.catalogId))signed.push(['trustedReferenceCatalog',r.catalogId]);if(C.isId(r?.sourceId))signed.push(['trustedImport','source-withdraw:'+r.sourceId]);}
   // Large signed envelopes: smaller batches bound the readonly response.
   for(let i=0;i<signed.length;i+=4)await batch(signed.slice(i,i+4));
  }
 }
 return inspectSupply({list:async()=>entries,lookup:async(kind,id)=>cache.get(pathFor(kind,id))??null,now,requireSignatures,key});
}
module.exports={inspectSupply,cloudflareSupply,pathFor};
