'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Shared=require('../sparring-shared-scope.cjs');
const focused=(units,level='高中二年級')=>({version:1,mode:'focused',level,source:'',units});
const unit=(topics=[],patch={})=>({path:'數學/高中二年級/第三冊/向量',detail:'平面向量',sub_topics:topics,...patch});
const random=level=>({version:1,mode:'random',level,source:'',units:[]});
const bank=source=>({...random('高中二年級'),mode:'bank',source});
test('intersection retains only common concepts and is symmetric',()=>{
  const a=focused([unit(['長度','內積'])]),b=focused([unit(['內積','夾角'])]);
  const s=Shared.intersect(a,b);assert.deepEqual(s.units[0].sub_topics,['內積']);assert.match(s.units[0].detail,/共同考點：內積/);
  assert.deepEqual(Shared.intersect(b,a),s);
  assert.throws(()=>Shared.intersect(focused([unit(['長度'])]),focused([unit(['內積'])])),/沒有交集/);
  assert.throws(()=>Shared.intersect(focused([unit()]),focused([unit([],{path:'數學/高中二年級/第三冊/機率'})])),/沒有交集/);
});
test('whole chapter intersected with selected concepts keeps the narrower selection and both exclusions',()=>{
  const a=focused([unit([],{sharedExclusions:['不要三維向量內積']})]),b=focused([unit(['內積'],{sharedExclusions:['不要空間向量']})]);
  const s=Shared.intersect(a,b);assert.deepEqual(s.units[0].sub_topics,['內積']);assert.deepEqual(s.units[0].sharedExclusions,['不要三維向量內積','不要空間向量']);
  assert.throws(()=>Shared.intersect(focused([unit([],{detail:'內積'})]),focused([unit([],{detail:'長度'})])),/沒有交集/);
});
test('matching curriculum editions retain only shared concept IDs; different editions are never silently combined',()=>{
  const curriculum={bookId:'math-book',edition:'南一版',term:'第一學期',schoolYear:115,conceptIds:['dot','length']};
  const a=focused([unit([],{curriculum})]),b=focused([unit([],{curriculum:{...curriculum,conceptIds:['dot','angle']}})]);
  assert.deepEqual(Shared.intersect(a,b).units[0].curriculum.conceptIds,['dot']);
  assert.throws(()=>Shared.intersect(a,focused([unit([],{curriculum:{...curriculum,schoolYear:114}})])),/沒有交集/);
  assert.throws(()=>Shared.intersect(a,focused([unit([],{curriculum:{...curriculum,conceptIds:['angle']}})])),/沒有交集/);
});
test('random range uses the lower grade and cannot broaden a focused selection beyond that grade',()=>{
  assert.equal(Shared.intersect(random('高中二年級'),random('國中二年級')).level,'國中二年級');
  const s=focused([unit(['內積']),unit(['一次方程式'],{path:'數學/七上/代數',detail:'一次方程式'})]);
  const r=Shared.intersect(s,random('國中一年級'));assert.equal(r.units.length,1);assert.match(r.units[0].path,/七上/);
  assert.throws(()=>Shared.intersect(focused([unit(['內積'])]),random('國中一年級')),/沒有可確認/);
  assert.throws(()=>Shared.intersect(focused([unit(['內積'],{path:'數學/未知年級/向量'})]),random('高中二年級')),/沒有可確認/);
});
test('bank intersections keep an exact shared file or narrower folder without widening sibling paths',()=>{
  assert.equal(Shared.intersect(bank('數學'),bank('數學/高中二年級/段考.json')).source,'數學/高中二年級/段考.json');
  assert.throws(()=>Shared.intersect(bank('數學/高一'),bank('數學/高二')),/沒有交集/);
  assert.throws(()=>Shared.intersect(bank('數學'),focused([unit()])),/無法確認交集/);
  assert.throws(()=>Shared.intersect(bank('數學'),bank('數學A')),/沒有交集/);
});
test('adaptive selections are resolved read-only from the exact owner and confirmed graph revision',async()=>{
  const {setup}=require('./helpers/d1-db.cjs'),{createStore}=require('../adaptive-learning-engine-beta-store.cjs');
  const Editor=require('../adaptive-learning-engine-beta-scope-editor.cjs');
  const {db}=setup(),uid='u1';await db.doc('users/'+uid).set({uid});
  const store=await createStore({db,verify:async()=>uid}).forRequest({uid});
  const editor=Editor.createEditor({catalogPractice:true,uuid:()=> 'scope-common',now:()=>1000});
  const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'},preview=await editor.preview(selection);
  const node=preview.graph.concepts.find(n=>n.key==='coordinate-dot');assert.ok(node);
  const saved=await editor.save(store,uid,{scopeId:null,expectedRevision:0,selection,selectedIds:[node.id],exclusionText:'',graphHash:preview.graphHash});
  const user={uid,profile:{educationLevel:'高中二年級'},gameSettings:{sourceMode:'adaptive',adaptiveScopeId:saved.scopeId}};
  const before=JSON.stringify(await db.collection('adaptiveEngineBetaV1_scope').get());
  const result=await db.runTransaction(tx=>Shared.snapshot(tx,db,user,uid,{preview:editor.preview}));
  assert.equal(result.scope.mode,'focused');assert.equal(result.scope.units.length,1);assert.deepEqual(result.scope.units[0].sub_topics,[node.name]);
  assert.equal(JSON.stringify(await db.collection('adaptiveEngineBetaV1_scope').get()),before);
  await assert.rejects(db.runTransaction(tx=>Shared.snapshot(tx,db,{...user,uid:'u2'},'u2',{preview:editor.preview})),/已變更/);
  await assert.rejects(db.runTransaction(tx=>Shared.snapshot(tx,db,user,uid,{preview:async()=>({...preview,graphHash:'different'})})),/教材範圍已更新/);
});

test('production generator preserves the trusted intersection instead of reselecting a personal focused scope',async()=>{
  const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
  const start=source.indexOf('    const sharedSparringQuestion='),end=source.indexOf('    // Tactics consume the same independently approved',start);
  assert.ok(start>0&&end>start);
  const run=new (async function(){}).constructor('tacticalContext','sparringMode','adaptiveLearning','ReadingScope',`
    const towerMode=false,towerContext=null,dungeonMode=false,dungeonContext=null,tacticalMode=true,req={body:{}},quizMode='sparring';
    let adaptiveContext=null,subject=tacticalContext.subject,level=tacticalContext.level,specificTopic=tacticalContext.topic,topic=specificTopic,difficulty='medium',knowledgeMap=null;
    const res={status(){return this},json(body){return {error:body.error}}};
    ${source.slice(start,end)}
    return {subject,level,topic};
  `);
  const readingScope=require('../public/cultivation/reading-scope.js');
  let called=0;const personal={prepare:async()=>{called++;throw Object.assign(Error('personal selection must not replace the intersection'),{status:409});}};
  const context={sharedQuestion:true,subject:'數學',level:'高中二年級',topic:'僅共同的向量內積',adaptiveScope:unit(['內積'])};
  assert.deepEqual(await run(context,true,personal,readingScope),{subject:context.subject,level:context.level,topic:context.topic});
  assert.equal(called,0);
  assert.match((await run({...context,sharedQuestion:false},false,personal,readingScope)).error,/personal selection/);assert.equal(called,1);
});

test('selection prefers exact intersection and falls back symmetrically to shared subject foundations',()=>{
  const a=focused([unit(['長度'],{sharedExclusions:['不要三維向量內積']})]);
  const b=focused([unit(['內積'],{sharedExclusions:['不要空間向量']})]);
  const s=Shared.select(a,b);
  assert.equal(s.sharedFallback,true);assert.equal(s.level,'高中一年級');
  assert.ok(s.units.every(u=>u.path.startsWith('數學/高中一年級/')&&u.detail.includes('共同基礎')));
  assert.deepEqual(s.units[0].sharedExclusions,['不要三維向量內積','不要空間向量'].sort());
  assert.deepEqual(Shared.select(b,a),s);
  assert.deepEqual(Shared.select(a,a),Shared.intersect(a,a));
});
test('different subjects, bank modes and grades use lower prior-grade general foundations',()=>{
  const a=focused([unit(['內積'])]);
  const b=focused([unit(['句型'],{path:'英文/國中一年級/第一冊/句型'})],'國中一年級');
  const s=Shared.select(a,b);
  assert.equal(s.level,'國小六年級');
  assert.deepEqual(new Set(s.units.map(u=>u.path.split('/')[0])),new Set(['數學','國文','英文']));
  assert.deepEqual(Shared.select(b,a),s);
  assert.equal(Shared.select(bank('數學/高一'),bank('數學/高二')).sharedFallback,true);
  assert.equal(Shared.select(bank('數學'),a).sharedFallback,true);
  assert.equal(Shared.select(a,random('國小一年級')).level,'國小一年級');
  assert.equal(Shared.select(random('高中二年級'),random('國中二年級')).sharedFallback,undefined);
});
