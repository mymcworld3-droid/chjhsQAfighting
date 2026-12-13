'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../focused-angle-expansion.cjs'),P=require('../focused-learning-priority.cjs'),Rules=require('../public/cultivation/adaptive-learning-rules.js');
const scopeId='a'.repeat(24),conceptId='c_'+'1'.repeat(16);
const facets=['基本定義','適用條件','直接關係'].map(name=>({id:A.facetId(conceptId,name),conceptId,concept:'主要觀念',name,forms:['direct-application']}));
const plan={scopeId,version:'base-plan',concepts:[{id:conceptId,name:'主要觀念',methods:facets}],facets};
const newName='逆向推論成立條件',newId=A.facetId(conceptId,newName);
const evidence={scopes:{[scopeId]:{answered:8,concepts:{[conceptId]:{n:8,c:8,u:8,uc:8,w:0,recent:[1,1,1]}},facets:Object.fromEntries(facets.map(f=>[f.id,{n:3,c:3,u:3,uc:3,w:0,recent:[1,1,1]}]))}}};
function dbFixture(){
 const docs=new Map();let reads=0,writes=0,tail=Promise.resolve();
 const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const snap=key=>({exists:docs.has(key),data:()=>clone(docs.get(key))});
 const db={collection:collection=>({doc:id=>({key:collection+'/'+id,get:async()=>{reads++;return snap(collection+'/'+id);}})}),
 runTransaction:fn=>{const work=tail.then(async()=>{const mutations=[];const result=await fn({get:async ref=>{reads++;return snap(ref.key);},set:(ref,value)=>mutations.push([ref.key,clone(value)])});
 for(const [key,value] of mutations){docs.set(key,value);writes++;}return result;});tail=work.catch(()=>{});return work;}};
 return {db,docs,reads:()=>reads,writes:()=>writes};
}
const context=(db,raw=evidence)=>({db,uid:'private-uid',scope:{scopeId,subject:'數學',level:'高中二年級',topic:'指定觀念'},plan,user:{stats:{adaptiveLearningV1:raw}}});
const proposal={methods:[{conceptId,name:newName}]};
function fakeGenerator(calls){
 return async(prompt,options)=>{calls.push({prompt,task:options.task});const data=options.task==='quiz-generate'?proposal:{approvedIndices:[0],reason:'mock independent verification'};options.validate(data);return {data,model:'fixture'};};
}
test('append-only overlay preserves all old IDs and allows more than three angles per concept',()=>{
 const accepted=A.sanitize(plan,[{conceptId,name:newName},{conceptId,name:'逆向推論 成立條件'},{conceptId,name:facets[0].name},{conceptId:'c_unknown',name:'不相關考法'},{id:'bad',conceptId,name:'不同角度'}]);
 assert.equal(accepted.length,1);assert.equal(accepted[0].id,newId);
 const expanded=A.merge(plan,accepted);
 assert.equal(expanded.version,plan.version);assert.equal(expanded.scopeId,plan.scopeId);
 assert.equal(expanded.concepts[0].id,conceptId);assert.equal(expanded.facets.length,4);assert.equal(expanded.concepts[0].methods.length,4);
 assert.deepEqual(expanded.facets.slice(0,3),plan.facets);assert.equal(plan.facets.length,3);
 assert.equal(expanded.facets[3].discovered,true);assert.equal(A.merge(plan,accepted).extensionVersion,expanded.extensionVersion);
 assert.notEqual(A.keyFor(plan,'a'),A.keyFor(plan,'b'));
 assert.notEqual(A.keyFor(plan,'a'),A.keyFor({...plan,version:'changed'},'a'));
 assert.equal(A.sanitize(plan,Array.from({length:60},(_,i)=>({conceptId,name:'不同學習角度 '+i}))).length,A.LIMIT);
});
test('independent practice threshold excludes assisted attempts and controls further discovery',()=>{
 assert.equal(A.eligible(plan,undefined),false);
 const assisted={scopes:{[scopeId]:{answered:100,concepts:{[conceptId]:{n:100,c:100,u:0}},facets:{}}}};
 assert.equal(A.eligible(plan,assisted),false);
 assert.equal(A.eligible(plan,evidence),true);
 const rows=A.sanitize(plan,proposal.methods);
 assert.equal(A.readyForMore(plan,rows,evidence),false);
 const updated=JSON.parse(JSON.stringify(evidence));updated.scopes[scopeId].facets[newId]={n:1,u:1,c:1,uc:1};
 assert.equal(A.readyForMore(plan,rows,updated),true);
 const d=P.decide(A.merge(plan,rows),evidence,{now:1,subject:'數學'});
 assert(d.targets.some(f=>f.id===newId&&f.learningEvidence.status==='未練習'));
});
test('candidate validation rejects malformed review and unknown parents; empty approval is valid',()=>{
 assert.throws(()=>A.proposal({methods:Array.from({length:7},()=>({conceptId,name:newName}))},plan,48));
 assert.deepEqual(A.proposal({methods:[{conceptId:'wrong',name:newName}]},plan,48),[]);
 const items=A.sanitize(plan,proposal.methods);
 for(const value of [{approvedIndices:[1],reason:'bad'},{approvedIndices:[0,0],reason:'bad'},{approvedIndices:[0],reason:''}])assert.throws(()=>A.verdict(value,items));
 assert.deepEqual(A.verdict({approvedIndices:[],reason:'reject'},items),[]);
});
test('cold and low-stock calls never wait or invoke AI; later stocked calls append and persist approved angles',async()=>{
 const fixture=dbFixture(),calls=[];let clock=1000000;
 const options={generate:fakeGenerator(calls),now:()=>clock,catalogRevision:'revision-a',logger:{warn(){}}};
 const api=A.createExpansion(options),c=context(fixture.db);
 assert.equal(api.current(context(fixture.db,{}),{allowDiscovery:true}),plan);await api.drain();assert.equal(fixture.reads(),0);
 assert.equal(api.current(c),plan);await api.drain();assert.equal(calls.length,0);assert.equal(fixture.writes(),0);
 clock+=60001;
 assert.equal(api.current(c,{allowDiscovery:true}),plan);
 api.current(c,{allowDiscovery:true});
 await api.drain();assert.equal(calls.length,2);assert.equal(fixture.writes(),2);
 const expanded=api.current(c,{allowDiscovery:true});
 assert.equal(expanded.facets.at(-1).id,newId);assert.equal(expanded.facets.length,4);
 const persisted=[...fixture.docs.values()][0];
 assert.equal(persisted.schema,2);assert.equal(persisted.methods.length,1);
 assert(!JSON.stringify(persisted).includes('private-uid'));assert(!JSON.stringify(persisted).includes('answered'));
 const restarted=A.createExpansion(options);
 assert.equal(restarted.current(c),plan);await restarted.drain();
 assert.equal(restarted.current(c).facets.at(-1).id,newId);assert.equal(calls.length,2);
});
test('separate processes share durable daily lease and rejected proposals do not enter the plan',async()=>{
 const fixture=dbFixture(),calls=[];let clock=1000000;
 const options={generate:async(prompt,options)=>{calls.push(options.task);const data=options.task==='quiz-generate'?proposal:{approvedIndices:[],reason:'not in selected scope'};options.validate(data);return {data};},now:()=>clock,catalogRevision:'revision-b',logger:{warn(){}}};
 const a=A.createExpansion(options),b=A.createExpansion(options),c=context(fixture.db);
 a.current(c,{allowDiscovery:true});b.current(c,{allowDiscovery:true});await Promise.all([a.drain(),b.drain()]);
 assert.equal(calls.length,2);assert.equal(fixture.writes(),1);
 assert.equal(a.current(c).facets.length,3);assert.equal(b.current(c).facets.length,3);
 clock+=600001;const restarted=A.createExpansion(options);
 restarted.current(c,{allowDiscovery:true});await restarted.drain();assert.equal(calls.length,2);
 assert.equal([...fixture.docs.values()][0].methods.length,0);
});
test('failed reviewer is not cached as a valid extension and does not disrupt ordinary supply',async()=>{
 const fixture=dbFixture(),calls=[];let clock=1000000;
 const api=A.createExpansion({generate:async(_prompt,options)=>{calls.push(options.task);if(options.task==='quiz-review')throw Error('unavailable');return {data:proposal};},now:()=>clock,logger:{warn(){}}});
 const c=context(fixture.db);assert.equal(api.current(c,{allowDiscovery:true}),plan);await api.drain();
 assert.equal(api.current(c),plan);assert.equal(calls.length,2);assert.equal(fixture.writes(),1);
 assert.deepEqual([...fixture.docs.values()][0].methods,[]);
});
