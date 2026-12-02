'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/d1-db.cjs');
const Scope=require('../adaptive-learning-engine-beta-scope-editor.cjs');
const Study=require('../adaptive-learning-engine-beta-study.cjs');
const Privacy=require('../adaptive-learning-engine-beta-privacy.cjs');
const Quality=require('../adaptive-learning-engine-beta-quality.cjs');
const Runtime=require('../adaptive-learning-engine-beta-runtime.cjs');
const {createHash}=require('node:crypto');
const env={NODE_ENV:'production',GAME_DATA_BACKEND:'d1',D1_WORKER_URL:'https://gateway.example.invalid',D1_SERVICE_TOKEN:'x'.repeat(32),FIREBASE_A_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:'question-learning',private_key:'fixture PRIVATE KEY',client_email:'fixture@example.invalid'}),GEMINI_API_KEY:'fixture-existing-gemini-key'};
const verify=async req=>req.uid;
function response(){return {code:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
async function call(handler,uid,body){const res=response();await handler({uid,body},res);return res;}
function ok(res){assert.equal(res.code,200,JSON.stringify(res.body));assert.equal(res.body.ok,true);return res.body;}
const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'};
function fixtureRouter({bad=false,unverified=false}={}){
 let draft,calls=[];
 return {calls,buildTaskProviders:(task,o)=>{assert.equal(o.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiHigh:async(p,prompt,images,o)=>{
  calls.push(o.maxOutputTokens);assert.deepEqual(images,[]);assert.ok(o.signal);
  if(o.maxOutputTokens===4096){
   const d=JSON.parse(prompt.slice(prompt.lastIndexOf('\n')+1));
   if(unverified)assert.equal(d.targets[0].textbookEvidence,'unverified');
   draft={scopeFit:true,stem:unverified?'平面向量 (1,2) 加上 (2,1) 的結果為何？':'求平面向量 (1,2) 與 (2,1) 的內積。',options:unverified?['(3,3)','(1,1)','(2,2)','(0,0)']:['4','5','6','7'],answer:{indices:[0]},solution:unverified?'對應坐標相加，得到 (3,3)。':'分量相乘後相加，得到 4。',conceptIds:d.conceptIds,difficulty:d.difficulty,type:d.type,assessmentMode:d.assessmentMode,reasoningSteps:['select-relation','compute'],stemStructure:'direct',dataPresentation:'numeric'};
   return JSON.stringify(draft);
  }
  if(o.maxOutputTokens===2048)return JSON.stringify({status:'solved',answer:{indices:[bad?1:0]},optionTruth:bad?[false,true,false,false]:[true,false,false,false],reasoning:['獨立計算內積']});
  if(o.maxOutputTokens===3072)return JSON.stringify({status:'reviewed',scores:Object.fromEntries(Quality.DIMENSIONS.map(k=>[k,k==='referenceRelevance'?null:4])),actualConcepts:[{conceptId:draft.conceptIds[0],reasoningSteps:draft.reasoningSteps}],prerequisiteConceptIds:[],prerequisiteTools:[],assessmentMode:draft.assessmentMode,difficulty:draft.difficulty,contextKind:'abstract',fatalIssues:[],optionChecks:[0,1,2,3].map(index=>({index,correct:index===0,misconception:index===0?null:'arithmetic-error',quality:4}))});
  assert.fail('Unexpected provider request');
 }};
}
async function harness(t,router,config=env,{unverified=false}={}){
 const {db,sql}=setup();t.after(()=>sql.close());
 await db.doc('users/u1').set({uid:'u1',gameSettings:{sourceMode:'focused'},stats:{totalScore:0,gold:0}});
 await db.doc('users/u2').set({uid:'u2',gameSettings:{sourceMode:'focused'},stats:{totalScore:0,gold:0}});
 const scopeHandler=()=>Scope.createHandler({env:config,verify,storeFactory:()=>Privacy.createProductionStore({env:config,verify,store:()=>db})});
 const studyHandler=()=>Study.createHandler({env:config,verify,serviceFactory:()=>Study.createProductionService({env:config,verify,db,router})});
 const chosen=unverified?{...selection,bookId:'book-78e39478c0faf40d0cbd'}:selection;
 const preview=ok(await call(scopeHandler(),'u1',{action:'preview',selection:chosen}));
 const n=unverified?preview.graph.concepts.find(n=>n.level==='skill'&&n.status==='catalog-practice'&&/向量加減/.test(n.name)):preview.graph.concepts.find(n=>n.kind==='plane-dot'&&n.key==='coordinate-dot');
 assert.ok(n);assert.equal(n.status,unverified?'catalog-practice':'verified');
 const saved=ok(await call(scopeHandler(),'u1',{action:'save',scope:{scopeId:null,expectedRevision:0,selection:chosen,selectedIds:[n.id],exclusionText:'',graphHash:preview.graphHash}})).scope;
 const binding={scopeId:saved.scopeId,scopeRevision:saved.revision};
 const active=ok(await call(scopeHandler(),'u1',{action:'activate',...binding}));
 assert.equal(active.mode,'adaptive');
 assert.equal((await db.doc('users/u1').get()).data().gameSettings.sourceMode,'adaptive');
 assert.equal(ok(await call(scopeHandler(),'u1',{action:'active'})).scope.scopeId,saved.scopeId);
 return {db,scopeHandler,studyHandler,binding};
}
test('ordinary adaptive practice: persist, fresh authenticated request, real queue generation/review, grade, mastery, replay and deletion',async t=>{
 const router=fixtureRouter(),{db,scopeHandler,studyHandler,binding}=await harness(t,router);
 assert.equal(ok(await call(scopeHandler(),'u2',{action:'active'})).mode,'focused');
 assert.ok((await call(studyHandler(),'u2',{action:'next',...binding})).code>=400);
 const next=ok(await call(studyHandler(),'u1',{action:'next',...binding}));
 assert.equal(next.status,'presented',JSON.stringify(next));
 assert.deepEqual(router.calls.slice().sort((a,b)=>a-b),[2048,3072,4096]);
 assert.ok(!Object.hasOwn(next.question,'answer'));assert.ok(!Object.hasOwn(next.question,'solution'));
 const repeat=ok(await call(studyHandler(),'u1',{action:'next',...binding}));
 assert.equal(repeat.question.presentationId,next.question.presentationId);assert.equal(router.calls.length,3);
 const answer={action:'answer',...binding,presentationId:next.question.presentationId,submission:{indices:[0]}};
 const r=ok(await call(studyHandler(),'u1',answer));assert.equal(r.result,'correct');
 const replay=ok(await call(studyHandler(),'u1',answer));assert.equal(replay.result,'correct');
 const history=ok(await call(studyHandler(),'u1',{action:'history',...binding}));
 assert.equal(history.attempts.length,1);assert.equal(history.progress.validAnswers,1);
 assert.equal(history.progress.concepts[0].samples,1);assert.equal(history.progress.concepts[0].mastery,0.6);
 const work=(await db.collection('adaptiveEngineBetaV1_work').where('ownerId','==','u1').get()).docs[0].data();
 const bad=structuredClone(work.reviewEvidence);bad.reviews[0].decision='rejected';
 await assert.rejects(()=>Runtime.verifyPrivateReview(async()=>null,work.candidate,work.candidateHash,Date.now(),bad));
 assert.equal((await db.collection('adaptiveEngineBetaV1_registry').get()).size,0);
 const cleaned=ok(await call(Privacy.createCleanupHandler({env,verify,store:()=>db}),'u1',{}));assert.equal(cleaned.complete,true);
 assert.ok((await call(studyHandler(),'u1',{action:'history',...binding})).code>=400);
 assert.equal(ok(await call(scopeHandler(),'u2',{action:'active'})).mode,'focused');
});
test('blind disagreement never presents a question or records an answer',async t=>{
 const router=fixtureRouter({bad:true}),{studyHandler,binding}=await harness(t,router);
 const next=ok(await call(studyHandler(),'u1',{action:'next',...binding}));assert.equal(next.status,'preparing');assert.ok(!next.question);
 assert.ok(router.calls.includes(2048));const history=ok(await call(studyHandler(),'u1',{action:'history',...binding}));assert.equal(history.progress.validAnswers,0);
});
test('missing shared Gemini configuration keeps persisted range and blocks paid calls',async t=>{
 const router=fixtureRouter(),config={...env,GEMINI_API_KEY:''},{studyHandler,binding}=await harness(t,router,config);
 const next=ok(await call(studyHandler(),'u1',{action:'next',...binding}));assert.equal(next.status,'preparing');assert.equal(next.configurationNotice,'model-configuration-missing');assert.deepEqual(router.calls,[]);
});

test('ordinary players can practice a catalog section without independent textbook evidence',async t=>{
 const router=fixtureRouter({unverified:true}),{scopeHandler,studyHandler,binding}=await harness(t,router,env,{unverified:true});
 const preview=ok(await call(scopeHandler(),'u2',{action:'preview',selection:{...selection,bookId:'book-78e39478c0faf40d0cbd'}}));
 assert.ok(preview.graph.concepts.some(n=>n.status==='catalog-practice'&&n.evidenceRefs.length===0));
 const next=ok(await call(studyHandler(),'u1',{action:'next',...binding}));assert.equal(next.status,'presented',JSON.stringify(next));
 const r=ok(await call(studyHandler(),'u1',{action:'answer',...binding,presentationId:next.question.presentationId,submission:{indices:[0]}}));assert.equal(r.result,'correct');
 assert.equal(ok(await call(studyHandler(),'u1',{action:'history',...binding})).progress.validAnswers,1);
});
