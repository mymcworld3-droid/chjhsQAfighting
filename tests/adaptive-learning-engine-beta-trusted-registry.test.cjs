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
  const payload={selection,allowEvidenceStorage:true,privacyVerified:true,documents:[d,bd],records:[toc],boundaryRecords:[{documentId:bd.documentId,review:review(bd,{kind:'concept-boundary',conceptId:n.id,sectionId:n.sectionId,scopeAuthorityVerified:true,descriptorHash:n.descriptorHash,tocEvidenceHash:n.tocEvidenceHash})}]};
  const packet=sign('curriculum',selection.bookId,payload);
  await a.rejects(r.importPacket(sign('curriculum',selection.bookId,{...payload,allowEvidenceStorage:false}),{apply:true}));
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

test('synthetic externally signed supply uses existing governance/rights and withdrawal; cannot revive the head',async()=>{
 const {db,sql}=setup();try{
  const r=T.createTrustedRegistry({db,key,now}),G=require('../adaptive-learning-engine-beta-governance.cjs'),Quality=require('../adaptive-learning-engine-beta-quality.cjs');
  const {verifyRegistryEvidence}=require('../adaptive-learning-engine-beta-registry-evidence.cjs');
  const policy={revision:1,validatorVersion:'fixture-validator',generatorVersions:['fixture-gen'],reviewerVersions:{deterministic:'fixture-deterministic','blind-solve':'fixture-blind',quality:Quality.VERSION}};
  await r.importPacket(sign('policy','current',policy),{apply:true});
  const q={schemaVersion:1,createdAt:1,questionId:'fixture-positive',language:'zh-TW',type:'numeric',stem:'1+1',options:[],answer:{value:2,tolerance:0,unit:''},solution:'2',conceptIds:['c1'],primaryConceptId:'c1',assessmentMode:'計算',difficulty:1,prerequisiteSkills:[],sourceKind:'verified_original_no_reference',referenceIds:[],structureFingerprint:'a'.repeat(64),validationStatus:'pending',generatorVersion:'fixture-gen',validatorVersion:null,scopeCompatibility:[{editionId:'ed1',concepts:[{conceptId:'c1',revision:1}]}],revision:1};
  const qualityAssessment={rubricVersion:Quality.VERSION,scores:Object.fromEntries(Quality.DIMENSIONS.map(k=>[k,['distractorQuality','referenceRelevance'].includes(k)?null:4])),actualConcepts:[{conceptId:'c1',reasoningSteps:['compute']}],prerequisiteConceptIds:[],prerequisiteTools:[],assessmentMode:'計算',difficulty:1,contextKind:'abstract',optionChecks:[]};
  const questionHash=hash(q),reasons={'deterministic':'structure-only-passed','blind-solve':'blind-agreement-not-approval','quality':'quality-rubric-passed-not-approval:'+hash(qualityAssessment)};
  const reviews=Object.entries(reasons).map(([stage,reason])=>({schemaVersion:1,createdAt:2,id:'review:'+hash([policy.validatorVersion,questionHash,stage,'passed',reason]),questionId:q.questionId,questionRevision:1,questionHash,validatorVersion:policy.validatorVersion,stage,decision:'passed',reason,reviewerVersion:policy.reviewerVersions[stage]}));
  const p={pendingQuestion:q,templateProof:null,referenceProofs:[],reviews,qualityAssessment,independentReviewEvidenceId:'fixture-independent',privacyVerified:true};
  const question={...q,validationStatus:'approved',validatorVersion:policy.validatorVersion};
  const candidateHash=hash([q,null,[]]),approvedHash=hash(question);
  const approval={status:'approved',revoked:false,evidenceId:'fixture-approval',independentAuthorizationVerified:true,independentReviewsVerified:true,privacyVerified:true,scopeVerified:true,questionHash:approvedHash,pendingQuestionHash:questionHash,candidateHash,qualityAssessmentHash:hash(qualityAssessment),questionId:q.questionId,questionRevision:1,validatorVersion:policy.validatorVersion,policyRevision:1,validUntil:1800,reviewHashes:reviews.map(hash)};
  const governance={version:G.VERSION,status:'active',revision:1,questionId:q.questionId,questionRevision:1,questionHash:approvedHash,approvalHash:hash(approval)};
  const entry={question,pendingQuestion:q,templateProof:null,referenceProofs:[],reviews,qualityAssessment,approval,governance};
  const rights={questionId:q.questionId,questionRevision:1,questionHash:approvedHash,sourceKind:q.sourceKind,revoked:false,groundingDerived:false,rightsVerified:true,allowDelivery:true,evidenceId:'fixture-rights',validUntil:1800,referenceIds:[]};
  const supply=sign('supply',q.questionId,{entry,rights}),lookup=async(k,id)=>(await Q.registryRef(db,k,id).get()).data();
  a.equal(G.verifyEntry(entry,policy,now()),true);
  await a.rejects(r.importPacket(supply,{apply:true}));
  await r.importPacket(sign('candidate',q.questionId,p),{apply:true});
  await a.rejects(r.importPacket(sign('supply',q.questionId,{entry,rights:{...rights,allowDelivery:false}}),{apply:true}));
  a.equal((await r.importPacket(supply)).status,'validated-no-write');
  a.equal(await lookup('question',q.questionId),undefined);
  await r.importPacket(supply,{apply:true});
  const c={question:q,templateProof:null,referenceProofs:[]};
  a.equal((await verifyRegistryEvidence(lookup,c,candidateHash,now())).questionHash,approvedHash);
  const strict=()=>r.verifyDelivery(lookup,c,candidateHash,now());
  a.equal((await strict()).questionHash,approvedHash);
  const saved=await lookup('trustedSupply',q.questionId),ref=Q.registryRef(db,'trustedSupply',q.questionId);
  await ref.set({...saved,signature:'A'.repeat(86)+'=='});await a.rejects(strict,e=>e.code==='queue-signed-evidence-unavailable');
  await ref.set(saved);
  const policyRef=Q.registryRef(db,'trustedPolicy','current'),signedPolicy=await lookup('trustedPolicy','current');
  await policyRef.set({});await a.rejects(strict,e=>e.code==='queue-signed-evidence-unavailable');await policyRef.set(signedPolicy);
  await Q.registryRef(db,'rights',q.questionId).set({...rights,evidenceId:'altered-rights'});await a.rejects(strict,e=>e.code==='queue-signed-evidence-unavailable');
  await Q.registryRef(db,'rights',q.questionId).set(rights);
  a.equal((await strict()).questionHash,approvedHash);
  const withdrawal=sign('withdraw',q.questionId,{questionRevision:1,questionHash:approvedHash,expectedGovernanceRevision:1,evidenceId:'fixture-withdrawal'},2);
  await r.importPacket(withdrawal,{apply:true});
  await a.rejects(verifyRegistryEvidence(lookup,c,candidateHash,now()));
  a.equal((await lookup('rights',q.questionId)).revoked,true);
  a.equal((await lookup('question',q.questionId)).governance.status,'withdrawn');
  // Even restoring the old canonical rows cannot bypass the durable withdrawal receipt.
  await Q.registryRef(db,'question',q.questionId).set(entry);await Q.registryRef(db,'rights',q.questionId).set(rights);
  await a.rejects(strict,e=>e.code==='queue-signed-evidence-unavailable');
  await Q.registryRef(db,'rights',q.questionId).set({...rights,revoked:true});
  a.equal((await r.importPacket(supply,{apply:true})).status,'already-imported');
  a.equal((await lookup('rights',q.questionId)).revoked,true);
 }finally{sql.close();}
});

test('production Lite router and signed model receipt bind a dedicated key, never fall back to legacy pool',async()=>{
 const {db,sql}=setup();try{
  const isolated='fixture-isolated-key-123456789',legacy='fixture-legacy-key-123456789',digest=crypto.createHash('sha256').update(isolated).digest('hex');
  const env={ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED:'1',ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY:key,GAME_DATA_BACKEND:'d1',ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED:'1',ADAPTIVE_BETA_GEMINI_AUTHORIZED:'1',ADAPTIVE_BETA_GEMINI_AUTHORIZATION_ID:'fixture-account',GEMINI_API_KEY:legacy};
  let calls=0;const base={buildTaskProviders:()=>a.fail('legacy key pool'),requestGeminiHigh:async(p)=>{a.equal(p.key,isolated);calls++;return 'fixture';}};
  a.deepEqual(T.productionModelRouter(env,base).buildTaskProviders('quiz-generate'),[]);
  const p={provider:'gemini',accountBinding:'fixture-account',credentialHash:digest,evidenceId:'fixture-receipt',educationContractVerified:true,minorSafetyVerified:true,privacyVerified:true,permissions:{education:true,questionGeneration:true,questionValidation:true,blindSolve:true,qualityReview:true,referenceGeneration:false}};
  // Pure isolated D1 fixture with deterministic clock; no real credentials.
  const r=T.createTrustedRegistry({db,key,now,accountBinding:p.accountBinding,credentialHash:digest,modelEnabled:true});
  await a.rejects(r.importPacket(sign('model','current',{...p,credentialHash:'0'.repeat(64)}),{apply:true}));
  await r.importPacket(sign('model','current',p),{apply:true});
  a.equal((await r.modelAuthorize({operation:'prefetch-model'})).education,true);
  a.equal(await T.createTrustedRegistry({db,key,now,accountBinding:p.accountBinding,credentialHash:'0'.repeat(64),modelEnabled:true}).modelAuthorize({operation:'prefetch-model'}),false);
  a.deepEqual(T.productionModelRouter({...env,ADAPTIVE_BETA_GEMINI_API_KEY:legacy},base).buildTaskProviders('quiz-review'),[]);
  a.deepEqual(T.productionModelRouter({...env,GEMINI_API_KEYS:'other,'+isolated,ADAPTIVE_BETA_GEMINI_API_KEY:isolated},base).buildTaskProviders('quiz-review'),[]);
  const productionEnv={...env,ADAPTIVE_BETA_GEMINI_API_KEY:isolated};
  const router=T.productionModelRouter(productionEnv,base),providers=router.buildTaskProviders('quiz-review');
  a.deepEqual(providers.map(x=>x.model),['gemini-3.1-flash-lite','gemini-3.5-flash-lite']);
  await a.rejects(router.requestGeminiHigh({...providers[0],key:legacy},'fixture',[],{}));
  await a.rejects(router.requestGeminiHigh({...providers[0],model:'gemini-non-lite'},'fixture',[],{}));
  await a.rejects(router.requestGeminiHigh(providers[0],'fixture',[{}],{}));
  a.equal(calls,0);await router.requestGeminiHigh(providers[0],'fixture',[],{});a.equal(calls,1);
  productionEnv.ADAPTIVE_BETA_GEMINI_API_KEY='rotated-fixture-key-123456789';
  a.deepEqual(router.buildTaskProviders('quiz-review'),[]);await a.rejects(router.requestGeminiHigh(providers[0],'fixture',[],{}));a.equal(calls,1);
  const noCredential=T.createTrustedRegistry({db,key,now,accountBinding:p.accountBinding,requireCredentialBinding:true});
  const {credentialHash,...legacyReceipt}=p;
  await a.rejects(noCredential.importPacket(sign('model','current',legacyReceipt,2),{apply:true}));
 }finally{sql.close();}
});
