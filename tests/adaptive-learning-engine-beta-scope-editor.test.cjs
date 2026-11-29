'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {setup}=require('./helpers/d1-db.cjs');
const {createStore}=require('../adaptive-learning-engine-beta-store.cjs');
const E=require('../adaptive-learning-engine-beta-scope-editor.cjs');
const math={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'};
async function fixture(){const {db}=setup();await db.doc('users/u1').set({uid:'u1'});await db.doc('users/u2').set({uid:'u2'});const store=createStore({db,verify:async r=>r.uid});return {db,store,one:await store.forRequest({uid:'u1'}),two:await store.forRequest({uid:'u2'}),editor:E.createEditor({now:()=>1000,uuid:()=> 'scope-fixture'})};}
const body=(p,ids,extra={})=>({scopeId:null,expectedRevision:0,selection:math,selectedIds:ids,exclusionText:'',graphHash:p.graphHash,...extra});
test('scope editor previews real textbook hierarchy without claiming evidence',async()=>{
 const editor=E.createEditor(),p=await editor.preview(math);
 a.equal(p.graph.status,'uncertain');a.ok(p.graph.chapters.length);a.ok(p.graph.concepts.some(n=>n.key==='coordinate-dot'));a.ok(p.graph.concepts.every(n=>n.status==='uncertain'));a.deepEqual(p.graph.confirmedConceptIds,[]);
 a.ok(E.books(math.grade,math.subject).some(b=>b.bookId===math.bookId));await a.rejects(editor.preview({...math,ownerId:'u2'}));
});
test('scope editor saves private immutable drafts, natural exclusions and undo as new revision',async()=>{
 const {editor,one,two}=await fixture(),p=await editor.preview(math),n=p.graph.concepts.find(n=>n.key==='coordinate-dot'),m=p.graph.concepts.find(n=>n.key==='orthogonal');
 const v1=await editor.save(one,'u1',body(p,[n.id,m.id]));a.equal(v1.revision,1);a.equal(v1.resolutionStatus,'draft');a.deepEqual(v1.confirmedConceptIds,[]);
 a.equal((await two.listScopes()).scopes.length,0);a.equal(await two.readScopeRevision(v1.scopeId,1),null);
 const v2=await editor.save(one,'u1',body(p,[n.id,m.id],{scopeId:v1.scopeId,expectedRevision:1,exclusionText:'不考垂直判定'}));
 a.deepEqual(v2.editor.selectedIds,[n.id]);a.equal(v2.revision,2);a.equal((await one.readScopeRevision(v1.scopeId,1)).editor.selectedIds.length,2);
 const v3=await editor.undo(one,'u1',{scopeId:v1.scopeId,expectedRevision:2});a.equal(v3.revision,3);a.deepEqual(v3.editor.selectedIds,[n.id,m.id]);
 a.equal((await one.listScopes()).scopes[0].revision,3);
 await a.rejects(editor.save(two,'u2',body(p,[n.id],{scopeId:v1.scopeId,expectedRevision:3})),e=>e.status===409);
 await a.rejects(editor.undo(one,'u1',{scopeId:v1.scopeId,expectedRevision:2}),e=>e.status===409);
});
test('scope editor unknown exclusions stay draft and stale graph/forged leaf fail closed',async()=>{
 const {one,editor}=await fixture(),p=await editor.preview(math),n=p.graph.concepts.find(n=>n.key==='coordinate-dot');
 const v=await editor.save(one,'u1',body(p,[n.id],{exclusionText:'不要某個未知觀念'}));a.deepEqual(v.editor.unresolvedExclusions,['不要某個未知觀念']);a.deepEqual(v.confirmedConceptIds,[]);
 await a.rejects(editor.save(one,'u1',body(p,['unknown'])),e=>e.code==='unknown-or-nonleaf-concept');
 await a.rejects(editor.save(one,'u1',body(p,[n.id],{graphHash:'x'})),e=>e.code==='scope-graph-changed');
 await a.rejects(editor.save(one,'u1',{...body(p,[n.id]),confirmedConceptIds:[n.id]}));
});
test('scope editor old queued jobs invisible after immutable scope head advances',async()=>{
 const {one}=await fixture();
 const scope={schemaVersion:1,createdAt:1,ownerId:'u1',scopeId:'old',revision:1,confirmedConceptIds:['c1'],conceptVersions:[{conceptId:'c1',revision:1}],assessmentModes:['計算'],personalExclusions:[],editionIds:['ed'],resolutionStatus:'confirmed',rawInput:'fixture',locale:'zh-TW'};
 const j={schemaVersion:1,createdAt:1,ownerId:'u1',id:'j1',scopeId:'old',scopeRevision:1,sessionId:'ss',conceptIds:['c1'],assessmentMode:'計算',difficulty:1,state:'queued',idempotencyKey:'j1',traceId:'t1',priority:1,retryCount:0,leaseUntil:null,updatedAt:1};
 await one.append('scope',scope);await one.append('job',j);a.ok(await one.read('job','j1'));await one.append('scope',{...scope,revision:2});a.equal(await one.read('job','j1'),null);await a.rejects(one.append('job',{...j,id:'j2'}),e=>e.status===409);
});
test('scope editor handler denies disabled gate before identity, client owner or bad action',async()=>{
 const response=()=>({code:200,set(k,v){this[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}});
 const run=async(options,body)=>{const r=response();await E.createHandler(options)({body},r);a.equal(r['Cache-Control'],'private, no-store');return r;};
 a.equal((await run({env:{},verify:()=>a.fail('auth')},{action:'catalog'})).code,404);
 const env={NODE_ENV:'test',ADAPTIVE_LEARNING_ENGINE_BETA:'1'};
 a.equal((await run({env,verify:()=>null},{action:'catalog'})).code,401);
 a.equal((await run({env,verify:()=> 'u1'},{action:'catalog'})).body.ok,true);
});
