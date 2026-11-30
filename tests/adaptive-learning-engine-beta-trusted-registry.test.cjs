'use strict';
const test=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const {setup}=require('./helpers/d1-db.cjs');
const T=require('../adaptive-learning-engine-beta-trusted-registry.cjs');
const Q=require('../adaptive-learning-engine-beta-queue.cjs');
const Cur=require('../adaptive-learning-engine-beta-curriculum.cjs');
const K=require('../adaptive-learning-engine-beta-knowledge.cjs');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
const key=publicKey.export({type:'spki',format:'pem'}),now=()=>1000;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function sign(kind,id,payload,revision=1,revoked=false){
 const body=JSON.stringify({schema:1,kind,id,revision,issuedAt:900,validUntil:2000,revoked,payload});
 return {body,signature:crypto.sign(null,Buffer.from(body),privateKey).toString('base64')};
}
const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'};
function doc(name){
 const bytes=Buffer.from('fixture '+name),canonicalURL='https://school.edu.tw/'+name,contentHash=crypto.createHash('sha256').update(bytes).digest('hex');
 return {documentId:hash([canonicalURL,contentHash]),canonicalURL,contentHash,bytesBase64:bytes.toString('base64'),byteLength:bytes.length,contentType:'text/plain',retrievedAt:100};
}
function review(d,fields){return {canonicalURL:d.canonicalURL,contentHash:d.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'fixture',reviewEvidence:'fixture',rightsEvidence:'fixture',locator:'p1',reviewedAt:200,...fields};}
test('trusted curriculum: signed fixture, dry run, hash binding, revocation and stale replay',async()=>{
 const {db,sql}=setup();try{
  const r=T.createTrustedRegistry({db,key,now}),book=Cur.findBook(selection),d=doc('toc');
  const toc={documentId:d.documentId,review:review(d,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:Cur.identity(book),sections:Cur.sections(book).map(x=>({...x,locator:'p'+x.ordinal}))})};
  const graph=K.createKnowledgeBuilder()({target:{grade:selection.grade,subject:selection.subject,start:null,end:null},selection:{bookIds:[selection.bookId],startSection:null,endSection:null},records:[{document:{...d,bytes:Buffer.from(d.bytesBase64,'base64')},review:toc.review}]});
  const n=graph.concepts.find(x=>x.key==='coordinate-dot'),bd=doc('boundary');
  const payload={selection,documents:[d,bd],records:[toc],boundaryRecords:[{documentId:bd.documentId,review:review(bd,{kind:'concept-boundary',conceptId:n.id,sectionId:n.sectionId,scopeAuthorityVerified:true,descriptorHash:n.descriptorHash,tocEvidenceHash:n.tocEvidenceHash})}]};
  const packet=sign('curriculum',selection.bookId,payload);
  a.equal((await r.importPacket(packet)).status,'validated-no-write');
  a.deepEqual(await r.resolveEvidence(selection),{records:[],boundaryRecords:[]});
  await a.rejects(r.importPacket({...packet,body:packet.body.replace('fixture','tampered')},{apply:true}));
  await r.importPacket(packet,{apply:true});
  a.equal((await r.resolveEvidence(selection)).boundaryRecords.length,1);
  a.equal((await r.importPacket(packet,{apply:true})).status,'already-imported');
  await r.importPacket(sign('curriculum',selection.bookId,null,2,true),{apply:true});
  a.deepEqual(await r.resolveEvidence(selection),{records:[],boundaryRecords:[]});
  await a.rejects(r.importPacket(packet,{apply:true}));
 }finally{sql.close();}
});
test('model receipt is independently signed, account-bound, explicitly enabled and revocable; no model requests',async()=>{
 const {db,sql}=setup();try{
  const p={provider:'gemini',accountBinding:'fixture-account',evidenceId:'fixture-receipt',educationContractVerified:true,minorSafetyVerified:true,privacyVerified:true,permissions:{education:true,questionGeneration:true,questionValidation:true,blindSolve:true,qualityReview:true,referenceGeneration:false}};
  const make=(opt={})=>T.createTrustedRegistry({db,key,now,accountBinding:'fixture-account',...opt}),r=make({modelEnabled:true}),req={operation:'prefetch-model'};
  a.equal(await r.modelAuthorize(req),false);
  await r.importPacket(sign('model','current',p),{apply:true});
  a.equal(await make().modelAuthorize(req),false);
  a.equal(await make({modelEnabled:true,accountBinding:'different'}).modelAuthorize(req),false);
  a.equal((await r.modelAuthorize(req)).referenceGeneration,false);
  await r.importPacket(sign('model','current',null,2,true),{apply:true});
  a.equal(await r.modelAuthorize(req),false);
 }finally{sql.close();}
});
test('candidate import cannot create an approved head; invalid supply and missing signature fail',async()=>{
 const {db,sql}=setup();try{
  const r=T.createTrustedRegistry({db,key,now});
  const q={schemaVersion:1,createdAt:1,questionId:'fixture-q',language:'zh-TW',type:'numeric',stem:'1+1',options:[],answer:{value:2,tolerance:0,unit:''},solution:'2',conceptIds:['c1'],primaryConceptId:'c1',assessmentMode:'計算',difficulty:1,prerequisiteSkills:[],sourceKind:'verified_original_no_reference',referenceIds:[],structureFingerprint:'a'.repeat(64),validationStatus:'pending',generatorVersion:'fixture-gen',validatorVersion:null,scopeCompatibility:[],revision:1};
  const p={pendingQuestion:q,templateProof:null,referenceProofs:[],reviews:[],qualityAssessment:null,independentReviewEvidenceId:'fixture-review',privacyVerified:true};
  await r.importPacket(sign('candidate',q.questionId,p),{apply:true});
  a.equal((await Q.registryRef(db,'independentCandidate',q.questionId).get()).exists,true);
  a.equal((await Q.registryRef(db,'question',q.questionId).get()).exists,false);
  a.equal((await Q.registryRef(db,'rights',q.questionId).get()).exists,false);
  await a.rejects(r.importPacket(sign('supply',q.questionId,{entry:{question:q,approval:{validUntil:1900}},rights:{validUntil:1900}}),{apply:true}));
  await a.rejects(r.importPacket({body:'{}',signature:''},{apply:true}));
  a.equal((await Q.registryRef(db,'question',q.questionId).get()).exists,false);
 }finally{sql.close();}
});
