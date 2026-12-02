'use strict';
// Stage 25 server-only ingestion of independently signed evidence. No approval
// producer, model calls, player API, or implicit activation.
const {createHash,createPublicKey,verify}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Cur=require('./adaptive-learning-engine-beta-curriculum.cjs');
const K=require('./adaptive-learning-engine-beta-knowledge.cjs');
const Q=require('./adaptive-learning-engine-beta-queue.cjs');
const {requireD1}=require('./adaptive-learning-engine-beta-store.cjs');
const {verifyRegistryEvidence}=require('./adaptive-learning-engine-beta-registry-evidence.cjs');
const G=require('./adaptive-learning-engine-beta-governance.cjs');
const References=require('./adaptive-learning-engine-beta-trusted-references.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=()=>{throw Object.assign(Error('trusted-evidence-denied'),{code:'trusted-evidence-denied',status:409});};
const kinds=['curriculum','candidate','policy','supply','model','withdraw','reference-access','reference-catalog','source-withdraw','study-supply','study-reviewer'];
const MAX=1350000;
function decode(packet,key,at=Date.now()){
 if(!exact(packet,['body','signature'])||typeof packet.body!=='string'||Buffer.byteLength(packet.body)>MAX||typeof packet.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(packet.signature)||!key||!int(at))fail();
 const publicKey=createPublicKey(key);
 const signature=Buffer.from(packet.signature,'base64');
 if(signature.length!==64||signature.toString('base64')!==packet.signature||publicKey.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(packet.body),publicKey,signature))fail();
 const b=JSON.parse(packet.body);
 if(!exact(b,['schema','kind','id','revision','issuedAt','validUntil','revoked','payload'])||b.schema!==1||!kinds.includes(b.kind)||!C.isId(b.id)||!int(b.revision,1)||!int(b.issuedAt)||b.issuedAt>at||!int(b.validUntil,at+1)||b.validUntil<=b.issuedAt||typeof b.revoked!=='boolean')fail();
 if(b.revoked&&(!['curriculum','model','reference-access','study-supply','study-reviewer','policy'].includes(b.kind)||b.payload!==null))fail();
 return b;
}
function curriculum(b){
 const p=b.payload;
 if(!exact(p,['selection','documents','records','boundaryRecords','allowEvidenceStorage','privacyVerified'])||p.allowEvidenceStorage!==true||p.privacyVerified!==true||!exact(p.selection,['grade','subject','bookId'])||p.selection.bookId!==b.id||!Array.isArray(p.documents)||!p.documents.length||p.documents.length>64||!Array.isArray(p.records)||p.records.length>20||!Array.isArray(p.boundaryRecords)||p.boundaryRecords.length>500)fail();
 const book=Cur.findBook(p.selection),docs=new Map();
 for(const x of p.documents){
  if(!exact(x,['documentId','canonicalURL','bytesBase64','contentHash','byteLength','contentType','retrievedAt'])||!hex(x.documentId)||docs.has(x.documentId)||typeof x.bytesBase64!=='string')fail();
  const {documentId,bytesBase64,...d}=x,bytes=Buffer.from(bytesBase64,'base64');
  if(bytes.toString('base64')!==bytesBase64||documentId!==hash([d.canonicalURL,d.contentHash]))fail();
  docs.set(documentId,{...d,bytes});
 }
 const used=new Set();
 const materialize=(rows,kind)=>rows.map(x=>{
  if(!exact(x,['documentId','review'])||x.review?.kind!==kind||!docs.has(x.documentId)||!Cur.validDocument(docs.get(x.documentId),x.review)||x.review.reviewedAt>b.issuedAt)fail();
  used.add(x.documentId);return {document:docs.get(x.documentId),review:x.review};
 });
 const records=materialize(p.records,'textbook-toc'),boundaryRecords=materialize(p.boundaryRecords,'concept-boundary');
 if(used.size!==docs.size||Cur.verifiedBook(book,records).status!=='verified')fail();
 const graph=K.createKnowledgeBuilder()({target:{grade:p.selection.grade,subject:p.selection.subject,start:null,end:null},selection:{bookIds:[b.id],startSection:null,endSection:null},records},boundaryRecords);
 if(graph.status!=='verified'||graph.conceptStatus==='conflict'||boundaryRecords.some(x=>!graph.concepts.some(n=>n.id===x.review.conceptId&&n.sectionId===x.review.sectionId&&n.status==='verified'&&n.descriptorHash===x.review.descriptorHash&&n.tocEvidenceHash===x.review.tocEvidenceHash)))fail();
 return {records,boundaryRecords};
}
const roles=['education','questionGeneration','questionValidation','blindSolve','qualityReview','referenceGeneration'];
function model(b,binding,credentialHash=null){
 const p=b.payload;
 if(b.id!=='current'||!exact(p,['provider','accountBinding','evidenceId','educationContractVerified','minorSafetyVerified','privacyVerified','permissions',...(credentialHash?['credentialHash']:[])])||(credentialHash&&p.credentialHash!==credentialHash)||p.provider!=='gemini'||!C.isId(p.accountBinding)||p.accountBinding!==binding||!C.isId(p.evidenceId)||p.educationContractVerified!==true||p.minorSafetyVerified!==true||p.privacyVerified!==true||!exact(p.permissions,roles)||!roles.every(k=>typeof p.permissions[k]==='boolean')||p.permissions.education!==true)fail();
 return {...p.permissions};
}
function candidate(b){
 const p=b.payload;
 if(!exact(p,['pendingQuestion','templateProof','referenceProofs','reviews','qualityAssessment','independentReviewEvidenceId','privacyVerified'])||!C.isId(p.independentReviewEvidenceId)||p.privacyVerified!==true)fail();
 const q=C.validate('question',p.pendingQuestion);
 if(q.validationStatus!=='pending'||q.validatorVersion!==null||!['parametric_verified','verified_original_no_reference','reference_guided_original'].includes(q.sourceKind)||b.id!==q.questionId||b.revision!==q.revision||!Array.isArray(p.referenceProofs)||p.referenceProofs.length!==q.referenceIds.length||new Set(p.referenceProofs.map(x=>x.referenceId)).size!==q.referenceIds.length||!p.referenceProofs.every(x=>exact(x,['referenceId','snapshotHash'])&&q.referenceIds.includes(x.referenceId)&&hex(x.snapshotHash))||!Array.isArray(p.reviews)||p.reviews.length>3||new Set(p.reviews.map(x=>x.stage)).size!==p.reviews.length)fail();
 if(q.sourceKind==='parametric_verified'?!(exact(p.templateProof,['templateId','templateVersion','seed'])&&C.isId(p.templateProof.templateId)&&p.templateProof.templateVersion===q.generatorVersion&&hex(p.templateProof.seed)):p.templateProof!==null)fail();
 for(const r of p.reviews){C.validate('review',r);if(r.questionId!==q.questionId||r.questionRevision!==q.revision||r.questionHash!==hash(q))fail();}
 return p;
}
function reviewer(b){
 const p=b.payload;
 if(!hex(b.id)||!exact(p,['ownerId','evidenceId','independenceVerified','privacyVerified','allowReview'])||!C.isUid(p.ownerId)||hash(p.ownerId)!==b.id||!C.isId(p.evidenceId)||p.independenceVerified!==true||p.privacyVerified!==true||p.allowReview!==true)fail();
 return p;
}
function policy(b){
 const p=b.payload;
 if(b.id!=='current'||!exact(p,['revision','validatorVersion','generatorVersions','reviewerVersions'])||p.revision!==b.revision||!C.isId(p.validatorVersion)||!Array.isArray(p.generatorVersions)||!p.generatorVersions.length||p.generatorVersions.length>50||!p.generatorVersions.every(C.isId)||!exact(p.reviewerVersions,['deterministic','blind-solve','quality'])||!Object.values(p.reviewerVersions).every(C.isId)||new Set(Object.values(p.reviewerVersions)).size!==3)fail();
 return p;
}
// Strict production dispatch: canonical data is an index, not authority.
// Re-read all externally signed evidence through the SAME transaction lookup.
async function verifySignedRegistry(lookup,c,ch,at,key){
 const v=await verifyRegistryEvidence(lookup,c,ch,at),id=v.question.questionId;
 const deny=()=>{throw Object.assign(Error('queue-signed-evidence-unavailable'),{code:'queue-signed-evidence-unavailable',status:409});};
 const envelope=async(kind,storage,id)=>{
  try{const packet=await lookup(storage,id),b=decode(packet,key,at);
   if(b.kind!==kind||b.id!==id||b.revoked)deny();
   return {b,digest:hash(packet)};
  }catch{deny();}
 };
 const pp=await envelope('policy','trustedPolicy','current'),sp=await envelope('supply','trustedSupply',id),cp=await envelope('candidate','independentCandidate',id);
 try{
  if(await lookup('trustedImport','withdraw:'+id)||hash(policy(pp.b))!==hash(await lookup('policy','current'))||sp.b.revision!==v.question.revision||cp.b.revision!==v.question.revision||hash(sp.b.payload?.entry)!==hash(v.e)||hash(sp.b.payload?.rights)!==hash(await lookup('rights',id)))deny();
  const p=candidate(cp.b);
  if(!['pendingQuestion','templateProof','referenceProofs','reviews','qualityAssessment'].every(k=>hash(p[k])===hash(v.e[k]))||sp.b.payload.entry.approval.validUntil>sp.b.validUntil||sp.b.payload.rights.validUntil>sp.b.validUntil)deny();
 }catch{deny();}
 const digests=[pp.digest,sp.digest,cp.digest];
 if(c.referenceProofs.length){
  const ap=await envelope('reference-access','trustedReferenceAccess','current');
  try{if(References.access(ap.b).referenceGeneration!==true)deny();}catch{deny();}
  digests.push(ap.digest);
  const catalogs=new Map();
  for(const proof of c.referenceProofs){
   const r=await lookup('reference',proof.referenceId);
   if(!hex(r?.catalogId)||await lookup('trustedImport','source-withdraw:'+r.sourceId))deny();
   if(!catalogs.has(r.catalogId)){
    const ep=await envelope('reference-catalog','trustedReferenceCatalog',r.catalogId);
    try{catalogs.set(r.catalogId,References.catalog(ep.b,at));}catch{deny();}
    digests.push(ep.digest);
   }
   const row=catalogs.get(r.catalogId).rows.find(x=>x.reference.referenceId===proof.referenceId);
   if(!row||hash(row.reference)!==hash(r)||hash(row.source)!==hash(await lookup('source',r.sourceId))||hash(row.review)!==hash(await lookup('patternReview',proof.referenceId))||hash(row.semantic)!==hash(await lookup('patternSemantic',proof.referenceId)))deny();
  }
 }
 return {...v,evidenceHash:hash([v.evidenceHash,digests])};
}
function createTrustedRegistry({db,key,accountBinding,credentialHash=null,requireCredentialBinding=false,modelEnabled=false,now=Date.now}={}){
 requireD1(db);
 const ref=(k,id)=>Q.registryRef(db,k,id);
 const read=async(k,id)=>(await ref(k,id).get()).data()??null;
 async function resolveEvidence(selection,lookup=read){
  if(!key)return {records:[],boundaryRecords:[]};
  const packet=await lookup('trustedCurriculum',selection.bookId);
  if(!packet)return {records:[],boundaryRecords:[]};
  try{const b=decode(packet,key,now());if(b.kind!=='curriculum'||b.id!==selection.bookId||b.revoked)return {records:[],boundaryRecords:[]};
   const a=Cur.identity(Cur.findBook(selection)),s=Cur.identity(Cur.findBook(b.payload.selection));
   if(hash(a)!==hash(s))fail();return curriculum(b);
  }catch{return {records:[],boundaryRecords:[]};}
 }
 async function modelAuthorize({operation}={}){
  if(!key||!modelEnabled||!accountBinding||operation!=='prefetch-model')return false;
  try{const b=decode(await read('trustedModel','current'),key,now());return b.kind==='model'&&!b.revoked?model(b,accountBinding,credentialHash):false;}catch{return false;}
 }
 async function importPacket(packet,{apply=false}={}){
  const b=decode(packet,key,now());
  if(b.kind==='curriculum'&&!b.revoked)curriculum(b);
  if(b.kind==='model'&&!b.revoked){if(requireCredentialBinding&&!credentialHash)fail();model(b,accountBinding,credentialHash);}
  if(b.kind==='candidate')candidate(b);
  if(b.kind==='policy'&&!b.revoked)policy(b);
  if(b.kind==='study-reviewer'){if(!hex(b.id))fail();if(!b.revoked)reviewer(b);}
  if(b.kind==='supply'&&(!exact(b.payload,['entry','rights'])||!exact(b.payload.entry,['question','pendingQuestion','templateProof','referenceProofs','reviews','qualityAssessment','approval','governance'])||!exact(b.payload.rights,['questionId','questionRevision','questionHash','sourceKind','revoked','groundingDerived','rightsVerified','allowDelivery','evidenceId','validUntil','referenceIds'])||b.payload.entry?.question?.questionId!==b.id||b.payload.entry.question.revision!==b.revision||!int(b.payload.entry.approval?.validUntil)||b.payload.entry.approval.validUntil>b.validUntil||!int(b.payload.rights?.validUntil)||b.payload.rights.validUntil>b.validUntil))fail();
  if(b.kind==='withdraw'&&(!exact(b.payload,['questionRevision','questionHash','expectedGovernanceRevision','evidenceId'])||!int(b.payload.questionRevision,1)||!hex(b.payload.questionHash)||!int(b.payload.expectedGovernanceRevision,1)||b.revision!==b.payload.expectedGovernanceRevision+1||!C.isId(b.payload.evidenceId)))fail();
  return db.runTransaction(async tx=>{
   if(!int(b.validUntil,now()+1))fail();
   const get=async(k,id)=>(await tx.get(ref(k,id))).data()??null;
   const receipt=ref('trustedImport',b.kind+':'+b.id),previous=(await tx.get(receipt)).data()??null,digest=hash(packet);
   if(previous?.digest===digest)return {status:'already-imported',kind:b.kind,id:b.id,releaseApproved:false};
   if(previous&&(!int(previous.revision,1)||b.revision<=previous.revision))fail();
   const writes=[];
   if(['reference-access','reference-catalog','source-withdraw','study-supply'].includes(b.kind))writes.push(...await References.prepare(b,packet,get,ref,now(),decode));
   if(b.kind==='curriculum'||b.kind==='model')writes.push([ref(b.kind==='curriculum'?'trustedCurriculum':'trustedModel',b.id),packet]);
   if(b.kind==='candidate')writes.push([ref('independentCandidate',b.id),packet]);
   if(b.kind==='policy'){
    const old=await get('policy','current');if(old&&(!int(old.revision,1)||old.revision>=b.revision))fail();
    if(b.id!=='current')fail();
    writes.push([ref('policy','current'),b.revoked?{revision:b.revision,revoked:true}:b.payload],[ref('trustedPolicy','current'),packet]);
   }
   if(b.kind==='study-reviewer')writes.push([ref('trustedReviewer',b.id),packet]);
   if(b.kind==='supply'){
    const {entry,rights}=b.payload,prior=decode(await get('independentCandidate',b.id),key,now());
    if(prior.kind!=='candidate'||prior.revoked||prior.revision!==b.revision)fail();
    const p=candidate(prior);
    if(!['pendingQuestion','templateProof','referenceProofs','reviews','qualityAssessment'].every(k=>hash(p[k])===hash(entry[k])))fail();
    // Never replace/revive a canonical head; withdrawal uses existing governance.
    if(await get('question',b.id)||await get('rights',b.id))fail();
    const c={question:p.pendingQuestion,templateProof:p.templateProof,referenceProofs:p.referenceProofs};
    await verifySignedRegistry((k,id)=>k==='question'&&id===b.id?entry:k==='rights'&&id===b.id?rights:k==='trustedSupply'&&id===b.id?packet:get(k,id),c,hash([c.question,c.templateProof,c.referenceProofs]),now(),key);
    writes.push([ref('question',b.id),entry],[ref('rights',b.id),rights],[ref('trustedSupply',b.id),packet]);
   }
   if(b.kind==='withdraw'){
    const p=b.payload,e=await get('question',b.id),rights=await get('rights',b.id);
    if(!e||!rights||e.question?.revision!==p.questionRevision||hash(e.question)!==p.questionHash||rights.questionHash!==p.questionHash||rights.revoked!==false)fail();
    const governance=G.isolate(e.governance,{expectedRevision:p.expectedGovernanceRevision,questionHash:p.questionHash,kind:'source-withdrawn',evidenceId:p.evidenceId});
    writes.push([ref('question',b.id),{...e,governance}],[ref('rights',b.id),{...rights,revoked:true}]);
   }
   if(apply===true){for(const [r,v] of writes)tx.set(r,v);tx.set(receipt,{revision:b.revision,digest,kind:b.kind,id:b.id,issuedAt:b.issuedAt});}
   return {status:apply===true?'imported':'validated-no-write',kind:b.kind,id:b.id,releaseApproved:false};
  });
 }
 const verifyDelivery=(lookup,c,ch,at)=>verifySignedRegistry(lookup,c,ch,at,key);
 const reviewerAuthorize=async(lookup,owner,at)=>{try{const packet=await lookup('trustedReviewer',hash(owner)),b=decode(packet,key,at);return b.kind==='study-reviewer'&&!b.revoked&&reviewer(b).ownerId===owner?hash(packet):null;}catch{return null;}};
 const editorForTransaction=tx=>require('./adaptive-learning-engine-beta-scope-editor.cjs').createEditor({resolveEvidence:selection=>resolveEvidence(selection,async(k,id)=>(await tx.get(ref(k,id))).data()??null),now});
 const readPolicy=async()=>{try{const b=decode(await read('trustedPolicy','current'),key,now()),p=await read('policy','current');return b.kind==='policy'&&b.id==='current'&&hash(policy(b))===hash(p)?p:null;}catch{return null;}};
 const lookupRights=async id=>{try{const e=await read('question',id);if(!e||e.question?.questionId!==id)return null;const c={question:e.pendingQuestion,templateProof:e.templateProof,referenceProofs:e.referenceProofs};await verifyDelivery(read,c,hash([c.question,c.templateProof,c.referenceProofs]),now());return read('rights',id);}catch{return null;}};
 return {resolveEvidence,modelAuthorize,importPacket,verifyDelivery,editorForTransaction,readPolicy,lookupRights,reviewerAuthorize,referenceRegistry:References.readers({read,decode,key,now})};
}
// Dedicated key only. No legacy game keys, no alternate providers, and no
// fallback to non-Lite models. Receipt must bind the exact credential bytes.
const LITE_MODELS=Object.freeze(['gemini-3.5-flash-lite','gemini-3.1-flash-lite']);
function dedicatedCredential(env){
 const key=env.ADAPTIVE_BETA_GEMINI_API_KEY;
 if(typeof key!=='string'||key.length<16||key.length>512||/\s/.test(key))return null;
 const general=[env.GEMINI_API_KEY,env.GEMINI_API_KEYS].flatMap(v=>String(v||'').split(',').map(x=>x.trim()));
 if(general.includes(key))return null;
 return {key,digest:createHash('sha256').update(key).digest('hex')};
}
function productionModelRouter(env=process.env,base=require('./ai-router.js')){
 const initial=dedicatedCredential(env),current=()=>{const c=dedicatedCredential(env);return c&&initial&&c.digest===initial.digest?c:null;};
 return Object.freeze({
  buildTaskProviders(task,options={}){
   const c=current();if(!c)return [];
   const models=task==='quiz-review'?[...LITE_MODELS].reverse():LITE_MODELS;
   return models.filter(model=>!(options.excludeModels||[]).includes(model)).map(model=>({type:'gemini',name:'adaptive-beta-'+model,model,key:c.key}));
  },
  async requestGeminiHigh(provider,prompt,images,options){
   const c=current();
   if(!c||provider?.type!=='gemini'||!LITE_MODELS.includes(provider.model)||provider.key!==c.key||images?.length!==0)fail();
   return base.requestGeminiHigh(provider,prompt,images,options);
  }
 });
}
function productionRegistry(env=process.env,db){
 const key=env.ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY;
 if(!require('./adaptive-learning-engine-beta-api.cjs').productionTrustConfigured(env))return null;
 if(env.GAME_DATA_BACKEND!=='d1'||env.GAME_DATA_MAINTENANCE==='1')fail();
 db??=require('./adaptive-learning-engine-beta-privacy.cjs').resolveCleanupStore(env);
 const credential=dedicatedCredential(env);
 return createTrustedRegistry({db,key,accountBinding:env.ADAPTIVE_BETA_GEMINI_AUTHORIZATION_ID,credentialHash:credential?.digest??null,requireCredentialBinding:true,modelEnabled:!!credential&&env.ADAPTIVE_BETA_GEMINI_AUTHORIZED==='1'});
}
function productionEditor(env=process.env){
 // Lazy resolution: disabled deployments/catalog previews never need D1.
 return require('./adaptive-learning-engine-beta-scope-editor.cjs').createEditor({catalogPractice:!require('./adaptive-learning-engine-beta-api.cjs').productionTrustConfigured(env),resolveEvidence:async selection=>{if(env.NODE_ENV==='production'&&!require('./adaptive-learning-engine-beta-api.cjs').productionStorageConfigured(env))return {records:[],boundaryRecords:[]};const r=productionRegistry(env);return r?r.resolveEvidence(selection):{records:[],boundaryRecords:[]};}});
}
module.exports={decode,verifySignedRegistry,createTrustedRegistry,productionRegistry,productionEditor,productionModelRouter};
