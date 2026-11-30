'use strict';
const test=require('node:test'),a=require('node:assert/strict'),zlib=require('node:zlib'),crypto=require('node:crypto');
const V=require('../adaptive-learning-engine-beta-scope-image.cjs'),I=require('../adaptive-learning-engine-beta-scope-inputs.cjs'),E=require('../adaptive-learning-engine-beta-scope-editor.cjs'),C=require('../adaptive-learning-engine-beta-contract.cjs');
const {setup}=require('./helpers/d1-db.cjs'),{createStore}=require('../adaptive-learning-engine-beta-store.cjs');
const math={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'},chem={grade:'高中二年級',subject:'化學',bookId:'longteng-108-chemistry-ii'};
function png({width=1,raw=Buffer.from([0,1,2,3]),metadata=true}={}){
 const h=Buffer.alloc(13);h.writeUInt32BE(width,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),V.chunk('IHDR',h),...(metadata?[V.chunk('tEXt',Buffer.from('name\\0private'))]:[]),V.chunk('IDAT',zlib.deflateSync(raw)),V.chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
test('stage8 PNG strips metadata, rejects oversized dimensions, malformed pixels and trailing bytes',()=>{
 const v=V.sanitizePNG(png());a.equal(v.width,1);a.ok(!Buffer.from(v.data,'base64').includes(Buffer.from('private')));
 for(const x of ['data:image/png;base64,'+png(),png({width:1601}),png({raw:Buffer.alloc(100)}),png({raw:Buffer.from([5,1,2,3])}),Buffer.concat([Buffer.from(png(),'base64'),Buffer.from('tail')]).toString('base64')])a.throws(()=>V.sanitizePNG(x));
});
test('stage8 photo inference is private Gemini-only consent and permission gated, never search',async()=>{
 let calls=0;const router={buildTaskProviders:(task,o)=>{a.equal(o.geminiOnly,true);return [{type:'gemini',model:'gemini-fixture'}];},requestGeminiHigh:async(p,prompt,imgs,opts)=>{calls++;a.equal(imgs.length,1);a.ok(!Buffer.from(imgs[0].data,'base64').includes(Buffer.from('private')));a.ok(opts.signal);return JSON.stringify({lines:[{text:'反應速率 3-1',confidence:'uncertain'}]});}};
 await a.rejects(V.createVision({router})({image:png(),consent:true}),e=>e.code==='gemini-private-image-unverified');a.equal(calls,0);
 const run=V.createVision({router,authorize:()=>({education:true,privateImage:true})});
 await a.rejects(run({image:png(),consent:false}));const r=await run({image:png(),consent:true});a.equal(calls,1);a.equal(r.lowConfidence,true);a.equal(r.requiresConfirmation,true);a.deepEqual(r.confirmedConceptIds,[]);
 a.throws(()=>V.normalizeVision({lines:[],verified:true}));a.equal(V.normalizeVision({lines:[{text:'姓名：測試',confidence:'clear'}]}).transcript,'[已隱藏]');
});
async function fixture(){
 const {db}=setup();for(const uid of ['u1','u2','teacher'])await db.doc('users/'+uid).set({uid});
 const store=createStore({db,verify:async r=>r.uid}),one=await store.forRequest({uid:'u1'}),two=await store.forRequest({uid:'u2'}),editor=E.createEditor();
 const p=await editor.preview(math),q=await editor.preview(chem),n=p.graph.concepts.find(x=>x.key==='coordinate-dot'),m=q.graph.concepts.find(x=>x.key==='initial-rate');
 const part=(p,n)=>({selection:p.selection,selectedIds:[n.id],exclusionText:'',graphHash:p.graphHash});
 const parts=[part(p,n),part(q,m)];
 return {db,one,two,editor,p,q,n,m,parts,inputs:I.createInputs({editor,resolveClassroom:()=>db,teacherReader:I.createTeacherReader({resolve:()=>db,now:()=>10})})};
}
test('stage8 multi-subject composite commits one immutable draft and isolates accounts',async()=>{
 const {one,two,inputs,parts}=await fixture(),b={scopeId:null,expectedRevision:0,parts,teacher:null};
 const v=await inputs.save(one,'u1',b);a.equal(v.bundle.parts.length,2);a.equal(v.resolutionStatus,'draft');a.deepEqual(v.confirmedConceptIds,[]);a.equal(await two.read('scope',v.scopeId),null);
 const v2=await inputs.save(one,'u1',{...b,scopeId:v.scopeId,expectedRevision:1,parts:[parts[0]]});a.equal(v2.revision,2);
 const v3=await inputs.undo(one,'u1',{scopeId:v.scopeId,expectedRevision:2});a.equal(v3.revision,3);a.equal(v3.bundle.parts.length,2);
 await a.rejects(inputs.save(two,'u2',{...b,scopeId:v.scopeId,expectedRevision:3}));
 await a.rejects(inputs.save(one,'u1',{...b,parts:[parts[0],parts[0]]}));
 a.throws(()=>C.validate('scope',{...v,resolutionStatus:'confirmed'}));
});
test('stage8 exact incremental proposal preserves unknown text and never mutates original parts',async()=>{
 const {inputs,parts,p}=await fixture(),original=structuredClone(parts);
 const r=await inputs.increment(parts,'新增兩平面向量夾角；排除二維坐標內積計算');
 a.equal(r.applicable,true);a.ok(r.parts[0].selectedIds.includes(p.graph.concepts.find(n=>n.key==='angle').id));a.deepEqual(parts,original);
 const bad=await inputs.increment(parts,'新增整個宇宙');a.equal(bad.applicable,false);a.deepEqual(bad.unresolved,['新增整個宇宙']);
});
test('stage8 teacher scope uses published assignment points and current member, cannot broaden or forge version',async()=>{
 const {db,one,two,inputs,parts,n}=await fixture();
 await db.doc('classrooms/class1').set({id:'class1',ownerUid:'teacher',status:'active',members:[{uid:'u1'}],assignmentIds:['a1']});
 await db.doc('classroomTeacherAccounts/teacher').set({status:'approved'});
 await db.doc('classroomAssignments/a1').set({id:'a1',classId:'class1',teacherUid:'teacher',status:'published',subject:'數學A',version:1,questions:[{question:'private',answerIndex:0,knowledge_points:[n.name]}]});
 const teacher={classId:'class1',assignmentId:'a1',version:1},r=await inputs.teacher('u1',teacher);
 a.deepEqual(r.points,[n.name]);a.ok(!JSON.stringify(r).includes('private'));await a.rejects(inputs.teacher('u2',teacher),e=>e.status===403);
 await a.rejects(inputs.save(one,'u1',{scopeId:null,expectedRevision:0,parts,teacher}),e=>e.code==='outside-teacher-scope');
 const v=await inputs.save(one,'u1',{scopeId:null,expectedRevision:0,parts:[parts[0]],teacher});a.deepEqual(v.bundle.teacher,teacher);
 await a.rejects(inputs.teacher('u1',{...teacher,version:2}),e=>e.status===409);
 await db.doc('classroomTeacherAccounts/teacher').set({status:'revoked'});await a.rejects(inputs.teacher('u1',teacher),e=>e.status===403);
});
test('stage8 wrong question lookup owner-scoped and intersects current confirmed scope',async()=>{
 const {db,one,two}=await fixture();
 const s={schemaVersion:1,createdAt:1,ownerId:'u1',scopeId:'s1',revision:1,confirmedConceptIds:['c1'],conceptVersions:[{conceptId:'c1',revision:1}],assessmentModes:['計算'],personalExclusions:[],editionIds:['ed'],resolutionStatus:'confirmed',rawInput:'fixture',locale:'zh-TW'};
 await one.append('scope',s);
 const attempt={schemaVersion:1,createdAt:2,ownerId:'u1',id:'a1',scopeId:'s1',scopeRevision:1,sessionId:'session',questionId:'q1',questionRevision:1,idempotencyKey:'a1',conceptIds:['c1','outside'],difficulty:2,result:'incorrect',hintCount:0,durationMs:null};
 await db.doc('adaptiveEngineBetaV1_attempt/a1').set(attempt);
 await db.doc('adaptiveEngineBetaV1_attempt/a2').set({...attempt,id:'a2',ownerId:'u2',conceptIds:['secret']});
 a.deepEqual((await one.wrongConcepts('s1',1)).conceptIds,['c1']);await a.rejects(two.wrongConcepts('s1',1),e=>e.status===409);
 await one.append('scope',{...s,revision:2});await a.rejects(one.wrongConcepts('s1',1),e=>e.status===409);
});
test('stage8 explicitly disabled route blocks auth and image operation',async()=>{
 const res={code:200,set(){},status(n){this.code=n;return this;},json(x){this.body=x;return this;}};
 await I.createHandler({env:{NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'0'},verify:()=>a.fail('auth invoked'),vision:()=>a.fail('image invoked')})({body:{action:'image',image:png(),consent:true}},res);
 a.equal(res.code,404);
});

test('stage8 teacher explicitly designates precise catalog selections without trusting broad classroom classifications',async()=>{
 const {db,one,inputs,parts,n}=await fixture();
 await db.doc('classrooms/class1').set({id:'class1',name:'fixture',ownerUid:'teacher',status:'active',members:[{uid:'u1'}],assignmentIds:['a1']});
 await db.doc('classroomProfiles/u1').set({classIds:['class1']});await db.doc('classroomProfiles/teacher').set({classIds:['class1']});
 await db.doc('classroomTeacherAccounts/teacher').set({status:'approved'});
 const questions=[{question:'private',answerIndex:1,knowledge_points:[{id:'math-5',subject:'數學',name:'幾何與向量'}]}];
 await db.doc('classroomAssignments/a1').set({id:'a1',title:'fixture',classId:'class1',teacherUid:'teacher',status:'published',subject:'數學',version:1,questions});
 const ref={classId:'class1',assignmentId:'a1',version:1};
 a.deepEqual((await inputs.teacher('u1',ref)).points,['幾何與向量']);
 a.equal((await inputs.classes('u1'))[0].role,'student');a.equal((await inputs.classes('teacher'))[0].role,'teacher');a.equal((await inputs.assignments('u1','class1')).assignments[0].assignmentId,'a1');
 await a.rejects(inputs.designate('u1',ref,[parts[0]]),e=>e.status===403);
 await a.rejects(inputs.designate('teacher',ref,parts),e=>e.code==='teacher-subject-mismatch');
 const d=await inputs.designate('teacher',ref,[parts[0]]);a.equal(d.version,2);
 a.deepEqual((await db.doc('classroomAssignments/a1').get()).data().questions,questions);
 const next={...ref,version:2};const teacher=await inputs.teacher('u1',next);a.deepEqual(teacher.parts[0].selectedIds,[n.id]);
 const v=await inputs.save(one,'u1',{scopeId:null,expectedRevision:0,parts:[parts[0]],teacher:next});
 a.deepEqual(v.bundle.teacherUnresolved,[]);a.equal(v.resolutionStatus,'draft');
 await a.rejects(inputs.teacher('u1',ref),e=>e.status===409);
});
test('stage8 verified composite confirmation preserves per-book evidence and blocks premature job dispatch',async()=>{
 const {db,one,editor,parts,p,q}=await fixture();
 // Synthetic Stage 7 boundary result: this test checks aggregate contracts,
 // not publisher evidence (the actual stage7 evidence verifier is separately tested).
 const synthetic={preview:editor.preview,save:async(session,owner,b)=>{
  const v=await editor.save(session,owner,b);
  return {...v,confirmedConceptIds:[...v.editor.selectedIds],conceptVersions:v.editor.selectedIds.map(conceptId=>({conceptId,revision:1})),assessmentModes:['計算'],editionIds:[b.selection.bookId],resolutionStatus:'confirmed'};
 }};
 const inputs=I.createInputs({editor:synthetic});
 const v=await inputs.save(one,'u1',{scopeId:null,expectedRevision:0,parts,teacher:null});
 a.equal(v.resolutionStatus,'confirmed');a.equal(v.confirmedConceptIds.length,2);a.equal(v.editionIds.length,2);
 const job={schemaVersion:1,createdAt:1,ownerId:'u1',id:'j1',scopeId:v.scopeId,scopeRevision:1,sessionId:'ss',conceptIds:[v.confirmedConceptIds[0]],assessmentMode:'計算',difficulty:1,state:'queued',idempotencyKey:'j1',traceId:'t1',priority:1,retryCount:0,leaseUntil:null,updatedAt:1};
 await a.rejects(one.append('job',job),e=>e.status===409);
 a.throws(()=>C.validate('scope',{...v,confirmedConceptIds:['forged'],conceptVersions:[{conceptId:'forged',revision:1}]}));
});

test('teacher assignment reader reuses the caller transaction and denies changed membership, version or teacher approval',async()=>{
 const {db,n}=await fixture();
 await db.doc('classrooms/class1').set({id:'class1',ownerUid:'teacher',status:'active',members:[{uid:'u1'}],assignmentIds:['a1']});
 await db.doc('classroomTeacherAccounts/teacher').set({status:'approved'});
 await db.doc('classroomAssignments/a1').set({id:'a1',classId:'class1',teacherUid:'teacher',status:'published',subject:'數學A',version:1,questions:[{question:'private fixture',answerIndex:0,knowledge_points:[n.name]}]});
 const ref={classId:'class1',assignmentId:'a1',version:1},reader=I.createTransactionalTeacherReader({db,now:()=>10});
 const run=(owner,r=ref)=>db.runTransaction(async tx=>{const result=await reader(tx,owner,r);await tx.assertReadVersions();return result;});
 a.deepEqual((await run('u1')).points,[n.name]);a.ok(!JSON.stringify(await run('u1')).includes('private fixture'));
 await a.rejects(run('u2'),e=>e.status===403);await a.rejects(run('u1',{...ref,version:2}),e=>e.status===409);
 await db.doc('classroomTeacherAccounts/teacher').set({status:'revoked'});await a.rejects(run('u1'),e=>e.status===403);
});

test('open production scope inputs keep teacher data and photo processing individually guarded',async()=>{
 const env={NODE_ENV:'production'},r={code:200,set(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};
 const handler=I.createHandler({env,verify:()=> 'u1',inputs:{classes:()=>a.fail('teacher storage touched')},storeFactory:()=>a.fail('private store touched')});
 await handler({body:{action:'classes'}},r);a.equal(r.code,503);a.equal(r.body.error,'beta-storage-not-configured');
 await handler({body:{action:'image',image:png(),consent:true}},r);a.equal(r.code,503);a.equal(r.body.error,'gemini-private-image-unverified');
});
