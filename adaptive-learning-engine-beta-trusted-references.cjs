'use strict';
// Signed, independently reviewed reference catalog. No search, provider calls,
// approval producer or learner data. Reuses exact byte and semantic review gates.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const E=require('./adaptive-learning-engine-beta-document-evidence.cjs');
const A=require('./adaptive-learning-engine-beta-reference-patterns.cjs');
const Cache=require('./adaptive-learning-engine-beta-reference-cache.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min=1)=>Number.isSafeInteger(x)&&x>=min;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const fail=()=>{throw Object.assign(Error('trusted-reference-denied'),{code:'trusted-reference-denied',status:409});};
const permissions=['education','independentReferenceCache','referenceDiscovery','referenceExtraction','referenceAnalysis','referenceContentProcessing','referenceCache','referenceGeneration'];
function access(b){
 const p=b.payload;
 if(b.id!=='current'||!exact(p,['evidenceId','privacyVerified','independentRightsVerified','permissions'])||!C.isId(p.evidenceId)||p.privacyVerified!==true||p.independentRightsVerified!==true||!exact(p.permissions,permissions)||!permissions.every(k=>typeof p.permissions[k]==='boolean')||!permissions.filter(k=>k!=='referenceGeneration').every(k=>p.permissions[k]))fail();
 return {...p.permissions};
}
function target(p){
 if(!exact(p,['bookId','conceptId','graphHash','assessmentMode','descriptorHash','tocEvidenceHash']))fail();
 return Cache.publicTarget({book:{bookId:p.bookId},node:{id:p.conceptId,descriptorHash:p.descriptorHash,tocEvidenceHash:p.tocEvidenceHash},graphHash:p.graphHash,mode:p.assessmentMode});
}
function catalog(b,at){
 const p=b.payload;
 if(!exact(p,['target','rows','complete','allowEvidenceStorage','privacyVerified'])||p.allowEvidenceStorage!==true||p.privacyVerified!==true||typeof p.complete!=='boolean'||!Array.isArray(p.rows)||p.rows.length>24||b.revoked)fail();
 const t=target(p.target);if(b.id!==hash(t))fail();
 const seen=new Set(),sources=new Map();
 const rows=p.rows.map(row=>{
  if(!exact(row,['source','review','semantic','document','classification']))fail();
  const {source:s,review:r,semantic:a,document:d,classification}=row;
  if(!exact(d,['requestedURL','canonicalURL','redirects','bytesBase64','byteLength','contentHash','contentType'])||typeof d.bytesBase64!=='string'||!s||!r||!a||!E.sourceValid(s,s.url)||s.groundingDerived!==false||s.rightsVerified!==true||s.allowGeneration!==true||s.allowPatternGeneration!==true||s.allowGeminiProcessing!==true||s.allowIndependentPatternCache!==true||s.allowEvidenceStorage!==true||s.publicContentPrivacyVerified!==true||!C.isId(s.rightsEvidenceId)||!int(s.validUntil,at+1)||s.validUntil>b.validUntil||s.cacheValidUntil>s.validUntil||![s,r,a].every(v=>int(v.cacheValidUntil,at+1)&&v.cacheValidUntil<=b.validUntil))fail();
  const {bytesBase64,...fields}=d,bytes=Buffer.from(bytesBase64,'base64');
  if(bytes.toString('base64')!==bytesBase64)fail();
  const document={...fields,bytes},x=E.extract(document,s,{book:{bookId:t.bookId},node:{id:t.conceptId},graphHash:t.graphHash,mode:t.assessmentMode});
  if(!x||seen.has(x.fingerprint)||!E.reviewMatches(x,r)||r.allowGeminiProcessing!==true||r.publicContentPrivacyVerified!==true||r.allowIndependentPatternCache!==true||r.groundingDerived!==false||Date.parse(r.reviewedAt)>b.issuedAt)fail();
  // Same conservative PII screen used before model analysis. The external
  // privacy approval remains mandatory; this is not an anonymizer.
  const excerpt=Object.fromEntries(['question','answer','support'].filter(k=>x.binding.locator[k]).map(k=>[k,new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(...x.binding.locator[k])).trim()]));
  if(!A.safeExcerpt(excerpt))fail();
  const pattern=A.patternFor({...x,license:r.license,sourceType:r.officialSourceVerified===true?'official':'human-attributed'},classification);
  if(!pattern||a.status!=='approved'||a.revoked!==false||a.method!=='human-pattern-review'||a.origin!=='independently-licensed-example'||a.groundingDerived!==false||a.semanticVerified!==true||a.scopeVerified!==true||a.privacyVerified!==true||a.allowSharedPatternCache!==true||a.allowPatternGeneration!==true||a.sourceFingerprint!==x.fingerprint||a.patternHash!==hash(pattern)||a.sourceSnapshotHash!==hash(s)||a.reviewSnapshotHash!==hash(r)||typeof a.reviewEvidenceId!=='string'||!a.reviewEvidenceId.trim())fail();
  if(sources.has(s.sourceId)&&hash(sources.get(s.sourceId))!==hash(s))fail();
  sources.set(s.sourceId,s);seen.add(x.fingerprint);
  const reference={referenceId:x.fingerprint,snapshotHash:hash([b.revision,hash(s),hash(r),hash(a)]),sourceId:s.sourceId,sourceRevision:s.revision,revoked:false,groundingDerived:false,allowGeneration:true,allowSharedReuse:true,validUntil:Math.min(b.validUntil,s.validUntil,s.cacheValidUntil,r.cacheValidUntil,a.cacheValidUntil),catalogId:b.id};
  return {source:s,review:r,semantic:a,reference,cacheRow:{sourceId:s.sourceId,origin:'independently-licensed-example',groundingDerived:false,document,classification}};
 });
 return {target:t,rows,complete:p.complete};
}
function studySupply(b){
 const p=b.payload;
 if(b.id!=='current'||!exact(p,['evidenceId','scopeVerified','privacyVerified','candidates'])||!C.isId(p.evidenceId)||p.scopeVerified!==true||p.privacyVerified!==true||!Array.isArray(p.candidates)||p.candidates.length>512)fail();
 const ids=new Set();
 for(const c of p.candidates){
  if(!exact(c,['id','links','primaryConceptId','assessmentMode','difficulty','questionType','prerequisiteConceptIds','integrationVerified','route'])||!C.isId(c.id)||ids.has(c.id)||!['reference-guided','original'].includes(c.route)||!Array.isArray(c.links)||!c.links.length||c.links.length>4||new Set(c.links.map(l=>l.conceptId)).size!==c.links.length||!c.links.every(l=>exact(l,['conceptId','revision','graphHash'])&&C.isId(l.conceptId)&&int(l.revision)&&hex(l.graphHash))||!c.links.some(l=>l.conceptId===c.primaryConceptId)||typeof c.assessmentMode!=='string'||!c.assessmentMode.trim()||c.assessmentMode.length>150||!/^[\p{L}\p{N}（）()、・．－\- /ⅠⅡⅢⅣⅤ]+$/u.test(c.assessmentMode)||/\d{6,}/.test(c.assessmentMode)||!int(c.difficulty)||c.difficulty>5||!['single','multiple','numeric'].includes(c.questionType)||typeof c.integrationVerified!=='boolean'||c.links.length>1&&!c.integrationVerified||!Array.isArray(c.prerequisiteConceptIds)||c.prerequisiteConceptIds.length>12||new Set(c.prerequisiteConceptIds).size!==c.prerequisiteConceptIds.length||!c.prerequisiteConceptIds.every(C.isId))fail();
  ids.add(c.id);
 }
 return p.candidates;
}
function withdrawal(b){
 const p=b.payload;
 if(!exact(p,['expectedSourceRevision','evidenceId'])||!int(p.expectedSourceRevision)||b.revision!==p.expectedSourceRevision+1||!C.isId(p.evidenceId))fail();
 return p;
}
function indexOK(index,id){
 return index&&index.sourceId===id&&Array.isArray(index.catalogIds)&&index.catalogIds.length<=32&&new Set(index.catalogIds).size===index.catalogIds.length&&index.catalogIds.every(hex);
}
async function prepare(b,packet,get,ref,at,decode){
 if(b.kind==='reference-access'){
  if(b.id!=='current')fail();
  if(!b.revoked)access(b);
  return [[ref('trustedReferenceAccess','current'),packet]];
 }
 if(b.kind==='study-supply'){
  if(b.id!=='current')fail();if(!b.revoked)studySupply(b);
  return [[ref('trustedStudySupply','current'),packet]];
 }
 if(b.kind==='source-withdraw'){
  const p=withdrawal(b),s=await get('source',b.id);
  if(!s||s.sourceId!==b.id||s.revision!==p.expectedSourceRevision||s.revoked!==false)fail();
  const index=await get('trustedSourceIndex',b.id);
  const writes=[[ref('source',b.id),{...s,revision:b.revision,revoked:true,withdrawalEvidenceId:p.evidenceId}]];
  // A legacy source without the new index is disabled immediately, but its
  // historical storage needs independent retention review. New imports always
  // build the bounded index in the same transaction as the source.
  if(!indexOK(index,b.id)){
   if(index||s.allowEvidenceStorage===true)fail();
   writes.push([ref('trustedSourceWithdrawal',b.id),{storageCleanupPending:true,evidenceId:p.evidenceId}]);
   return writes;
  }
  for(const id of index.catalogIds){
   const head=await get('trustedReferenceHead',id);
   if(!head||!int(head.revision)||!Array.isArray(head.sourceIds)||!head.sourceIds.includes(b.id))fail();
   // Remove the signed document bytes as a unit. Never forge a modified
   // signature. Unaffected examples need a fresh independent catalog packet.
   writes.push([ref('trustedReferenceCatalog',id),{withdrawn:true,revision:head.revision,evidenceId:p.evidenceId}],
    [ref('trustedReferenceHead',id),{...head,inactive:true}]);
  }
  return writes;
 }
 if(b.kind!=='reference-catalog')fail();
 if(Buffer.byteLength(packet.body)>900000)fail();
 const next=catalog(b,at),old=await get('trustedReferenceCatalog',b.id),writes=[];
 // A durable index survives expiry; removed references stay withdrawn.
 const head=await get('trustedReferenceHead',b.id);
 if(Boolean(old)!==Boolean(head)||head&&(!int(head.revision)||head.revision>=b.revision||!Array.isArray(head.ids)||head.ids.length>24||!Array.isArray(head.sourceIds)||head.sourceIds.length>24))fail();
 const ids=next.rows.map(x=>x.reference.referenceId);
 for(const id of head?.ids??[]){
  if(ids.includes(id))continue;
  const r=await get('reference',id);if(!r||r.catalogId!==b.id)fail();
  writes.push([ref('reference',id),{...r,revoked:true}]);
 }
 const written=new Set();
 for(const x of next.rows){
  const s=x.source,id=x.reference.referenceId,existing=await get('source',s.sourceId),prior=await get('reference',id);
  if(existing&&hash(existing)!==hash(s)||prior&&(prior.revoked!==false||prior.catalogId!==b.id||!head?.ids.includes(id)))fail();
  if(!existing&&!written.has(s.sourceId)){writes.push([ref('source',s.sourceId),s]);written.add(s.sourceId);}
  for(const [kind,value] of [['patternReview',x.review],['patternSemantic',x.semantic]]){
   const old=await get(kind,id);if(old&&hash(old)!==hash(value))fail();
   if(!old)writes.push([ref(kind,id),value]);
  }
  writes.push([ref('reference',id),x.reference]);
 }
 const sourceIds=[...new Set(next.rows.map(x=>x.source.sourceId))];
 for(const id of new Set([...(head?.sourceIds??[]),...sourceIds])){
  const index=await get('trustedSourceIndex',id),present=sourceIds.includes(id);
  if(index&&!indexOK(index,id)||head?.sourceIds.includes(id)&&!index?.catalogIds.includes(b.id))fail();
  const catalogIds=(index?.catalogIds??[]).filter(x=>x!==b.id);
  if(present)catalogIds.push(b.id);
  if(catalogIds.length>32)fail();
  writes.push([ref('trustedSourceIndex',id),{sourceId:id,catalogIds}]);
 }
 writes.push([ref('trustedReferenceCatalog',b.id),packet],[ref('trustedReferenceHead',b.id),{revision:b.revision,ids,sourceIds,inactive:false}]);
 return writes;
}
function readers({read,decode,key,now}){
 async function current(t){
  const id=hash(target(t)),packet=await read('trustedReferenceCatalog',id),head=await read('trustedReferenceHead',id);
  if(!key||!packet||head?.inactive!==false)return null;
  try{const b=decode(packet,key,now());if(b.kind!=='reference-catalog'||b.id!==id||b.revision!==head.revision)return null;return {revision:b.revision,...catalog(b,now())};}catch{return null;}
 }
 return {
  authorize:async()=>{if(!key)return false;try{const b=decode(await read('trustedReferenceAccess','current'),key,now());return b.kind==='reference-access'&&!b.revoked?access(b):false;}catch{return false;}},
  loadStudySupply:async(targets,modes)=>{
   if(!key)return [];
   try{const b=decode(await read('trustedStudySupply','current'),key,now());if(b.kind!=='study-supply'||b.revoked)return [];
    return studySupply(b).filter(c=>modes.includes(c.assessmentMode)&&c.links.every(l=>targets.some(t=>t.conceptId===l.conceptId&&t.revision===l.revision&&t.graphHash===l.graphHash))&&c.prerequisiteConceptIds.every(id=>targets.some(t=>t.conceptId===id)));
   }catch{return [];}
  },
  readRevision:async t=>(await current(t))?.revision,
  loadApproved:async(t,revision)=>{
   const c=await current(t);if(!c||c.revision!==revision)fail();
   // Require the canonical reference head, not merely a signed stale catalog.
   const rows=[];for(const x of c.rows){const r=await read('reference',x.reference.referenceId);if(r&&hash(r)===hash(x.reference))rows.push(x.cacheRow);}
   return {revision,complete:c.complete&&rows.length===c.rows.length,rows};
  },
  lookupSource:id=>read('source',id),lookupReview:id=>read('patternReview',id),lookupPatternReview:id=>read('patternSemantic',id)
 };
}
module.exports={access,catalog,prepare,readers};
