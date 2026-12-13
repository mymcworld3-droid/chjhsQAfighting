'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const Rules=require('../public/cultivation/adaptive-learning-rules.js');
const Api=require('../adaptive-learning-api.cjs').__test;
const {createSparePool}=require('../quiz-spare-pool.cjs');
const unit={path:'物理/高中二年級/下學期/物理',detail:'鉛直圓面運動',sub_topics:[]};
const scope=Api.scopeFor(unit), plan=Api.normalizePlan({concepts:Api.seedConcepts(scope)},scope,'rules');
const meta=(facet=plan.facets[0], extra={})=>({questionId:'question_'+Math.random().toString(36).slice(2),scopeId:plan.scopeId,conceptId:facet.conceptId,facetId:facet.id,role:'diagnostic',...extra});
function observe(raw, facet, correct, extra={}) { return Rules.record(raw,meta(facet),{correct,at:1000,...extra}); }
function database(user={}) {
  const docs=new Map([['users/u1',structuredClone(user)]]);
  return {docs,collection:name=>({doc:id=>({get:async()=>({exists:docs.has(name+'/'+id),data:()=>structuredClone(docs.get(name+'/'+id))}),set:async value=>docs.set(name+'/'+id,structuredClone(value))})})};
}
function fixture({generate,clock=()=>1000,stats={}}={}) {
  const user={profile:{educationLevel:'國中一年級'},gameSettings:{sourceMode:'focused',focusedUnits:[unit],difficulty:'auto'},stats};
  const db=database(user), calls=[];
  const ai=generate|| (async(prompt,options)=>{calls.push(prompt);const data=prompt.includes('80～250字')?{explanation:'最高點張力與重力一起提供向心力，先釐清受力方向。',example:'示例：先畫出受力圖，再列徑向運動方程式，最後檢查張力不可為負。'}:{concepts:Api.seedConcepts(scope)};options.validate(data);return {data};});
  const api=Api.createAdaptiveLearning({resolve:()=>({db}),verify:async req=>{if(req.uid!=='u1')throw Object.assign(Error('unauthorized'),{status:401});return req.uid;},generate:ai,now:clock,logger:{warn(){}}});
  const req={uid:'u1',body:{adaptiveScope:unit}};
  return {api,db,user,calls,req};
}

test('vertical-circle scope separates all three positions and both quantities, with different workbook methods',()=>{
  assert.deepEqual(plan.concepts.map(x=>x.name),['最高點速率','最高點張力','水平位置（中點）速率','水平位置（中點）張力','最低點速率','最低點張力']);
  assert.equal(plan.facets.length,12);assert.equal(new Set(plan.facets.map(x=>x.id)).size,12);
  assert(plan.facets.every(x=>x.name.includes('求')));
  const merged=Api.normalizePlan({concepts:[{name:'最高點的速率',methods:[{name:'由能量與臨界條件反推最高點速率',forms:['inverse-reasoning']}]},{name:'繩子繃緊的臨界條件',methods:[{name:'判斷整圈繩子是否保持繃緊',forms:['comparison']},{name:'反推最低點初速門檻',forms:['inverse-reasoning']}]}]},scope);
  assert.equal(merged.concepts.length,7);assert.equal(merged.concepts[0].methods[0].name,'由能量與臨界條件反推最高點速率');
});
test('diagnosis covers untouched concepts before repeating a concept; pending questions reserve coverage too',()=>{
  let state;const selected=[];
  for(let i=0;i<3;i++){const decision=Rules.decide(plan,state),target=decision.targets[0];assert.equal(decision.role,'diagnostic');selected.push(target.conceptId);state=observe(state,target,true);}
  assert.equal(new Set(selected).size,3);assert.equal(Rules.scopeState(state,plan.scopeId).answered,3);
  const first=Rules.decide(plan,null).targets[0];
  const second=Rules.decide(plan,null,{pending:[meta(first)]}).targets[0];assert.notEqual(second.conceptId,first.conceptId);
  assert.equal(Rules.status(null),'待診斷');assert.equal(Rules.status(Rules.scopeState(state,plan.scopeId).concepts[first.conceptId]),'持續診斷');
});
test('diagnostic length is 2–3 and ten eligible practice slots contain six reinforcements, two reviews, two challenges',()=>{
  const short={...plan,concepts:plan.concepts.slice(0,2)},long={...plan,concepts:Array.from({length:20},()=>plan.concepts[0])};
  assert.equal(Rules.decide(short).diagnosticTarget,2);assert.equal(Rules.decide(long).diagnosticTarget,3);
  const row={n:10,c:10,u:10,uc:10,recent:[1,1,1,1,1],dueAt:1,level:0};
  const s={facets:Object.fromEntries(plan.facets.map(x=>[x.id,row])),concepts:Object.fromEntries(plan.concepts.map(x=>[x.id,row]))};
  const roles=[];
  for(let i=0;i<10;i++)roles.push(Rules.decide(plan,{scopes:{[plan.scopeId]:{...s,answered:3+i}}},{now:10}).role);
  assert.deepEqual(roles.reduce((a,k)=>(a[k]=(a[k]||0)+1,a),{}),{reinforce:6,review:2,challenge:2});
  const challenge=Rules.decide(plan,{scopes:{[plan.scopeId]:{...s,answered:3}}},{now:10});
  assert(challenge.targets.every(f=>f.forms.includes('concept-transfer')&&f.difficulty==='hard'));
  const capped=Rules.decide(plan,{scopes:{[plan.scopeId]:{...s,answered:3}}},{now:10,manualDifficulty:'easy'});
  assert(capped.targets.every(f=>f.difficulty==='hard')); // old preferences cannot cap adaptive decisions
  const absent=Rules.decide(plan,{scopes:{[plan.scopeId]:{answered:3}}});assert.equal(absent.requestedRole,'challenge');assert.equal(absent.role,'reinforce');
});
test('helped completion is retained without becoming independent mastery or passing a scheduled review',()=>{
  const f=plan.facets[0];let raw=observe(null,f,true,{at:0});
  raw=observe(raw,f,true,{help:2,at:Rules.DAY});const r=Rules.scopeState(raw,plan.scopeId).facets[f.id];
  assert.equal(r.n,2);assert.equal(r.c,2);assert.equal(r.h,1);assert.equal(r.u,1);assert.equal(r.uc,1);assert.equal(r.stage,0);assert.equal(r.dueAt,Rules.DAY);
});
test('two wrong answers across different methods of the same concept trigger a lesson and a new same-concept scenario',()=>{
  const [a,b]=plan.concepts[0].methods;let raw=observe(null,a,false);raw=observe(raw,plan.concepts[1].methods[0],true);raw=observe(raw,b,false);
  let state=Rules.scopeState(raw,plan.scopeId);assert(Rules.needsLesson(state,a.conceptId));
  const lessonMeta=meta(a);raw=Rules.record(raw,lessonMeta,{id:'lesson_observation_1',kind:'lesson',through:2,at:1500});
  state=Rules.scopeState(raw,plan.scopeId);assert(!Rules.needsLesson(state,a.conceptId));assert.equal(state.answered,3);
  const decision=Rules.decide(plan,raw);assert.equal(decision.role,'reinforce');assert(decision.targets.every(x=>x.conceptId===a.conceptId));
  raw=observe(raw,a,true);assert(!Rules.needsLesson(Rules.scopeState(raw,plan.scopeId),a.conceptId));
});
test('skip has no false incorrect evidence, and repeated transactions are idempotent',()=>{
  const m=meta(),event={id:'answer_retry_123',correct:false,skipped:true,at:0};
  const raw=Rules.record(null,m,event),state=Rules.scopeState(raw,plan.scopeId);
  assert.equal(state.skipped,1);assert.equal(state.answered,0);assert.equal(Object.keys(state.concepts).length,0);
  assert.equal(Rules.record(raw,m,event),raw);assert.equal(state.updatedAt,0);
});
test('two independent medium answers offer an early hard challenge across practiced concepts',()=>{
  const [a,b]=plan.concepts.map(c=>c.methods[0]);
  const answer=(raw,facet,help=0,correct=true)=>Rules.record(raw,meta(facet,{difficulty:'medium'}),{correct,help});
  assert.equal(Rules.decide(plan,null).targets[0].difficulty,'medium');
  const first=answer(null,a);
  assert.equal(Rules.decide(plan,first).role,'diagnostic');
  const helped=answer(first,b,1);
  assert.equal(Rules.decide(plan,helped).role,'diagnostic');
  const ready=answer(first,b);
  const challenge=Rules.decide(plan,ready);
  assert.equal(challenge.role,'challenge');
  assert(challenge.targets.every(t=>t.difficulty==='hard'&&[a.conceptId,b.conceptId].includes(t.conceptId)));
  const reserved=Rules.decide(plan,ready,{pending:[meta(challenge.targets[0],{role:'challenge'})]});
  assert.notEqual(reserved.role,'challenge');
  const wrong=answer(ready,b,0,false);
  const recovery=Rules.decide(plan,answer(wrong,b,0,false));
  assert.equal(recovery.role,'reinforce');
  assert(recovery.targets.every(t=>t.conceptId===b.conceptId&&t.difficulty==='easy'));
});

test('four independent attempts can promote medium to hard, with assistance and failures handled separately',()=>{
  const f=plan.facets[0],target=raw=>Rules.decide(plan,raw,{conceptId:f.conceptId}).targets[0];
  const answer=(raw,correct,help=0)=>Rules.record(raw,meta(f,{difficulty:'medium'}),{correct,help});
  let raw;
  for(const correct of [true,true,false,true])raw=answer(raw,correct);
  assert.equal(target(raw).difficulty,'hard');
  raw=answer(answer(raw,false),false);
  assert.equal(target(raw).difficulty,'easy');
  raw=answer(raw,true);
  assert.equal(target(raw).difficulty,'medium');
  let helped;
  for(let i=0;i<8;i++)helped=answer(helped,true,1);
  assert.equal(target(helped).difficulty,'medium');
});
test('review advances 1, 3, 7 days only after due independent answers; error resets the interval',()=>{
  const f=plan.facets[0],D=Rules.DAY;let raw=observe(null,f,true,{at:100});
  const row=()=>Rules.scopeState(raw,plan.scopeId).facets[f.id];assert.equal(row().dueAt,100+D);
  raw=observe(raw,f,true,{at:200});assert.equal(row().dueAt,100+D);assert.equal(row().stage,0);
  raw=observe(raw,f,true,{at:100+D});assert.equal(row().dueAt,100+4*D);assert.equal(row().stage,1);
  raw=observe(raw,f,true,{at:100+4*D});assert.equal(row().dueAt,100+11*D);assert.equal(row().stage,2);
  raw=observe(raw,f,false,{at:100+5*D});assert.equal(row().stage,0);assert.equal(row().dueAt,100+6*D);
});
test('records isolate different scopes and cap retained scopes and observation identifiers',()=>{
  let raw;const f=plan.facets[0];for(let i=1;i<=30;i++)raw=Rules.record(raw,meta(f,{scopeId:i.toString(16).padStart(24,'0')}),{correct:true,at:i});
  assert.equal(Object.keys(raw.scopes).length,24);assert(!raw.scopes['1'.padStart(24,'0')]);
  for(let i=0;i<140;i++)raw=observe(raw,f,true,{id:'bounded_event_'+i,at:1000+i});
  assert.equal(Rules.scopeState(raw,plan.scopeId).seen.length,128);assert.equal(Rules.scopeState(raw,plan.scopeId).recent.length,8);
  assert.equal(Rules.scopeState(raw,'f'.repeat(24)).answered,0);
});
test('scope analysis is authenticated and uses the exact saved range and its grade',async()=>{
  const f=fixture();await assert.rejects(f.api.prepare({uid:'other',body:f.req.body}),e=>e.status===401);
  await assert.rejects(f.api.prepare({uid:'u1',body:{adaptiveScope:{...unit,detail:'天體運動'}}}),e=>e.status===409);assert.equal(f.calls.length,0);
  const c=await f.api.prepare(f.req);assert.equal(c.scope.level,'高中二年級');assert.equal(c.scope.subject,'物理');assert.equal(c.plan.provisional,false);
  assert.equal(Api.scopeFor({path:'數學/八下/單元',detail:'幾何'}).level,'國中二年級');
  f.db.docs.get('users/u1').gameSettings.sourceMode='random';await assert.rejects(f.api.prepare(f.req),e=>e.status===409);
});
test('AI decomposition is singleflight, persisted and reused across requests and server instances',async()=>{
  const f=fixture();const [a,b]=await Promise.all([f.api.prepare(f.req),f.api.prepare(f.req)]);
  assert.equal(f.calls.length,1);assert.equal(a.plan.version,b.plan.version);assert(f.db.docs.has('adaptiveScopePlans/'+scope.scopeId));
  const other=Api.createAdaptiveLearning({resolve:()=>({db:f.db}),verify:async()=> 'u1',generate:async()=>{throw Error('should not call');},logger:{warn(){}}});
  assert.equal((await other.prepare(f.req)).plan.source,'ai');assert.equal(f.calls.length,1);
});
test('failed AI analysis has an honest provisional fallback and retries rather than persisting a false AI outline',async()=>{
  let clock=1000,calls=0;const f=fixture({clock:()=>clock,generate:async()=>{calls++;throw Error('offline');}});
  const a=await f.api.prepare(f.req);assert.equal(a.plan.source,'rules');assert.equal(a.plan.concepts.length,6);assert.equal(f.db.docs.size,1);
  await f.api.prepare(f.req);assert.equal(calls,1);clock+=60001;await f.api.prepare(f.req);assert.equal(calls,2);
});
test('malformed AI outlines are rejected, while names and IDs remain stable under normalization',()=>{
  assert.throws(()=>Api.normalizePlan({concepts:[]},scope));assert.throws(()=>Api.normalizePlan({concepts:[{name:'x'},{name:'y'}]},scope));
  const a=Api.normalizePlan({concepts:Api.seedConcepts(scope)},scope),b=Api.normalizePlan({concepts:a.concepts},scope);
  assert.equal(a.version,b.version);assert.equal(a.scopeId,b.scopeId);assert.equal(a.facets.length,b.facets.length);
});
test('parallel facets have strict scope, method and difficulty binding and metadata has no provider credentials',async()=>{
  const f=fixture(),c=await f.api.prepare(f.req),assigned=[0,1,2].map(i=>c.target(i));assert.equal(new Set(assigned.map(x=>x.id)).size,3);
  const data={adaptive_scope_id:c.scope.scopeId,adaptive_facet_id:assigned[1].id,adaptive_difficulty:assigned[1].difficulty};
  assert(f.api.validate(c,data,1));assert.throws(()=>f.api.validate(c,data,0));assert.throws(()=>f.api.validate(c,{...data,adaptive_difficulty:'hard'},1));
  const m=f.api.metadata(c,data);assert.equal(m.facetId,assigned[1].id);assert.equal(m.outline.length,6);assert.equal(m.difficulty,'medium');
  assert(!JSON.stringify(m).includes('apiKey'));assert.match(f.api.prompt(c,1),/繩／桿／軌道/);
});
test('lesson is eligible only for the wrong concept, cached, and contains no identity or invented diagnosis of the student',async()=>{
  const f=fixture();await assert.rejects(f.api.lesson({...f.req,body:{...f.req.body,conceptId:plan.concepts[0].id}}),e=>e.status===409);
  let raw=observe(null,plan.facets[0],false);raw=observe(raw,plan.facets[1],false);f.db.docs.get('users/u1').stats.adaptiveLearningV1=raw;
  const request={...f.req,body:{...f.req.body,conceptId:plan.concepts[0].id}};
  const [a,b]=await Promise.all([f.api.lesson(request),f.api.lesson(request)]);assert.equal(a.through,2);assert.equal(a.explanation,b.explanation);
  assert.equal(f.calls.length,2);assert(!f.calls[1].includes('u1'));assert.match(f.calls[1],/不猜測學生錯因/);
});
test('matching spare selection preserves other valid fine methods and rejects newly stale history',()=>{
  const pool=createSparePool({similar:(a,b)=>a===b}),key=pool.key({owner:'u1',subject:'物理',topic:'圓周'});
  const a={data:{q:'第一考法',adaptive_facet_id:'a',template_id:'a'}},b={data:{q:'第二考法',adaptive_facet_id:'b',template_id:'b'}};
  pool.offer(key,a);pool.offer(key,b);assert.equal(pool.takeMatching(key,()=>true,d=>d.adaptive_facet_id==='b'?0:-1),b);assert.equal(pool.count(key),1);
  assert.equal(pool.takeMatching(key,()=>false,()=>0),null);assert.equal(pool.count(key),0);assert.equal(pool.offer(key,b),false);
});

test('new custom ranges prepare immediately without an AI outline request and preserve exact saved scope',async()=>{
  const custom={path:'化學/高中三年級/自訂/化學',detail:'氧化還原反應與半反應式',sub_topics:['氧化數','半反應式']};
  const db=database({profile:{educationLevel:'高中三年級'},gameSettings:{sourceMode:'focused',focusedUnits:[custom]},stats:{}});
  let calls=0;
  const create=()=>Api.createAdaptiveLearning({resolve:()=>({db}),verify:async()=> 'u1',generate:async()=>{calls++;throw Error('custom first question must not require model analysis');},logger:{warn(){}}});
  const req={uid:'u1',body:{adaptiveScope:custom,focusedWarmup:true}};
  const api=create();
  const [a,b]=await Promise.all([api.prepare(req),api.prepare(req)]);
  assert.equal(calls,0);assert.equal(a.scope.topic,custom.detail);assert.equal(a.scope.level,'高中三年級');
  assert.deepEqual(a.plan.concepts.map(c=>c.name),['半反應式','氧化數']);
  assert.equal(a.plan.facets.length,6);assert.equal(a.plan.provisional,true);
  assert.equal(a.plan.version,b.plan.version);
  assert.equal((await create().prepare(req)).plan.version,a.plan.version);
  assert.match(api.prompt(a,0),/氧化還原反應與半反應式/);
  assert.equal(db.docs.size,1,'local plan is not falsely persisted as AI-reviewed');
  await assert.rejects(api.prepare({...req,body:{adaptiveScope:{...custom,detail:'化學平衡'}}}),e=>e.status===409);
});
test('previously saved custom AI outlines retain their exact IDs and existing mastery history',async()=>{
  const custom={path:'數學/高中二年級/自訂/數學',detail:'空間向量',sub_topics:[]};
  const user={profile:{educationLevel:'高中二年級'},gameSettings:{sourceMode:'focused',focusedUnits:[custom]},stats:{}};
  const db=database(user),scope=Api.scopeFor(custom,user.profile);
  const outline={concepts:Api.seedConcepts(scope)};
  db.docs.set('adaptiveScopePlans/'+scope.scopeId,{schema:1,outline});
  const api=Api.createAdaptiveLearning({resolve:()=>({db}),verify:async()=> 'u1',generate:async()=>{throw Error('stored plan must be used');}});
  const context=await api.prepare({uid:'u1',body:{adaptiveScope:custom}});
  assert.equal(context.plan.source,'ai');
  assert.equal(context.plan.version,Api.normalizePlan(outline,scope).version);
});


test('focused cold start remains medium even with a legacy warmup request',async()=>{
  const f=fixture();
  for(const slot of [0,1,2]){
    const c=await f.api.prepare({...f.req,body:{...f.req.body,focusedWarmup:true,focusedPrefetchSlot:slot}});
    assert.equal(c.target(0).difficulty,'medium');
    assert.match(f.api.prompt(c,0),/不能只是直接代入/);
  }
});
test('focused parallel prefetch keeps one easy recovery slot after consecutive mistakes',async()=>{
  const f=fixture();
  const target=plan.facets[0];
  let raw=Rules.record(null,meta(target,{difficulty:'medium'}),{correct:false,help:0,at:1000});
  raw=Rules.record(raw,meta(target,{difficulty:'medium'}),{correct:false,help:0,at:2000});
  f.db.docs.get('users/u1').stats.adaptiveLearningV1=raw;
  for(const slot of [0,1,2]){
    const c=await f.api.prepare({...f.req,body:{...f.req.body,focusedPrefetchSlot:slot}});
    assert.equal(c.target(0).conceptId,target.conceptId);
    assert.equal(c.target(0).difficulty,slot===0?'easy':'medium');
  }
});


test('focused evidence scheduling uses saved scope and leaves explicit shared practice overrides unchanged',async()=>{
 const f=fixture();
 const first=await f.api.prepare(f.req);
 assert.equal(first.decision.learningSummary.version,'focused-learning-priority-v1');
 assert.equal(first.decision.learningSummary.independentlyPracticedFacets,0);
 assert.equal(first.target(0).learningEvidence.status,'未練習');
 assert.equal(new Set([0,1,2].map(i=>first.target(i).conceptId)).size,3);
 const legacy=await f.api.prepare({...f.req,body:{...f.req.body,quizMode:'tactical'}},{adaptiveScope:unit});
 assert.equal(legacy.decision.learningSummary,undefined);
 assert.equal(legacy.plan.version,first.plan.version);
 const correction=await f.api.prepare({...f.req,body:{...f.req.body,adaptiveConceptId:first.target(0).conceptId}});
 assert.equal(correction.decision.learningSummary,undefined);
 assert(correction.decision.targets.every(t=>t.conceptId===first.target(0).conceptId));
 assert.equal(f.calls.length,1,'no extra AI calls for learning priorities');
});


test('persisted focused angle overlay is offered through real prepare/validate/metadata without changing shared combat plans',async()=>{
 const A=require('../focused-angle-expansion.cjs'),Catalog=require('../curriculum-catalog.cjs');
 const custom={path:'生物/高中二年級/自訂/生物',detail:'細胞分裂',sub_topics:['染色體數量','DNA含量']};
 const profile={educationLevel:'高中二年級'},selected=Api.scopeFor(custom,profile);
 const basePlan=Api.normalizePlan(Api.customOutline(selected),selected,'rules');
 const parent=basePlan.concepts[0],name='以不同時期比較染色體與DNA變化',id=A.facetId(parent.id,name);
 let raw=null;
 // Independent, unassisted observations on existing methods.
 for(let i=0;i<12;i++){
   const facet=basePlan.facets[i%basePlan.facets.length];
   raw=Rules.record(raw,{scopeId:basePlan.scopeId,conceptId:facet.conceptId,facetId:facet.id,questionId:'angle_fixture_'+i,difficulty:'medium',role:i===11?'challenge':'reinforce'},{correct:true,help:0,at:1000+i});
 }
 const db=database({profile,gameSettings:{sourceMode:'focused',focusedUnits:[custom]},stats:{adaptiveLearningV1:raw}});
 db.runTransaction=async()=>{throw Error('a cached overlay read must not write');};
 db.docs.set('adaptiveScopePlans/'+A.keyFor(basePlan,Catalog.revision),{
   schema:2,policy:A.VERSION,scopeId:basePlan.scopeId,baseVersion:basePlan.version,curriculumRevision:Catalog.revision,
   methods:[{id,conceptId:parent.id,name}],lastAttemptAt:2000,lease:'fixture'
 });
 const api=Api.createAdaptiveLearning({resolve:()=>({db}),verify:async()=> 'u1',generate:async()=>{throw Error('must not wait for model');},now:()=>2000,logger:{warn(){}}});
 const req={uid:'u1',body:{adaptiveScope:custom}};
 const initial=await api.prepare(req);
 assert.equal(initial.plan.facets.length,basePlan.facets.length);
 await new Promise(resolve=>setImmediate(resolve));
 const expanded=await api.prepare(req);
 assert.equal(expanded.plan.version,basePlan.version);
 assert.equal(expanded.plan.facets.length,basePlan.facets.length+1);
 assert.equal(expanded.plan.facets.at(-1).id,id);
 // The final recorded answer was a challenge, so the early-challenge
 // override has been satisfied; verify the new angle in the normal schedule.
 const index=expanded.decision.targets.findIndex(f=>f.id===id);
 assert(index>=0,'new learning angle participates in the scheduler');
 const target=expanded.target(index);
 const data={adaptive_scope_id:expanded.scope.scopeId,adaptive_facet_id:target.id,adaptive_difficulty:target.difficulty};
 assert.equal(api.validate(expanded,data,index),true);
 const metadata=api.metadata(expanded,data);
 assert.equal(metadata.facetId,id);assert.equal(metadata.conceptId,parent.id);
 assert(metadata.outline.some(c=>c.methods.some(m=>m.id===id)));
 const legacy=await api.prepare({...req,body:{...req.body,quizMode:'tactical'}},{adaptiveScope:custom});
 assert.equal(legacy.plan.facets.length,basePlan.facets.length);
 assert.equal(legacy.plan.version,basePlan.version);
 assert.equal(legacy.decision.learningSummary,undefined);
 assert.equal(db.docs.size,2);
});


test('ability report only reads selected scope and never generates or saves a learning plan',async()=>{
 const f=fixture();let writes=0;
 const original=f.db.collection;f.db.collection=name=>{const collection=original(name);return {doc:id=>{const ref=collection.doc(id);return {...ref,set:async()=>{writes++;throw Error('report must not write');}};}};};
 const empty=await f.api.report(f.req);
 assert.equal(empty.available,false);assert.equal(empty.summary.answered,0);assert.equal(f.calls.length,0);
 assert.equal(writes,0);
 await assert.rejects(f.api.report({...f.req,body:{adaptiveScope:{...unit,detail:'未選範圍'}}}),e=>e.status===409);
 const prepared=await fixture().api.prepare(f.req);
 const stored={schema:1,outline:{concepts:prepared.plan.concepts.map(c=>({name:c.name,methods:c.methods.map(m=>({name:m.name,forms:m.forms}))}))}};
 f.db.docs.set('adaptiveScopePlans/'+prepared.scope.scopeId,stored);
 const full=await f.api.report(f.req);assert.equal(full.available,true);
 assert.equal(full.summary.coverage,0);assert.equal(full.summary.accuracy,null);
 assert.equal(full.summary.knownMethods,prepared.plan.facets.length);assert.equal(writes,0);assert.equal(f.calls.length,0);
});
