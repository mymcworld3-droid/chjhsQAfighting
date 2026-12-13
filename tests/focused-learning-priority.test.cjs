'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../focused-learning-priority.cjs'),R=require('../public/cultivation/adaptive-learning-rules.js');
const scopeId='a'.repeat(24);
const concepts=Array.from({length:4},(_,i)=>({id:'c_'+String(i+1).repeat(16),name:'觀念'+i}));
const facets=concepts.flatMap((c,i)=>[0,1].map(j=>({id:'f_'+String(2*i+j+1).repeat(16),conceptId:c.id,concept:c.name,name:'考法'+j,forms:['direct-application']})));
const plan={scopeId,concepts,facets};
const row=(n=0,u=n,uc=u,extra={})=>({n,c:uc,u,uc,w:0,recent:Array(Math.min(3,u)).fill(1),...extra});
const raw=(c={},f={},recent=[],answered=12)=>({scopes:{[scopeId]:{answered,concepts:c,facets:f,recent}}});
const stable=Object.fromEntries(concepts.map(c=>[c.id,row(4)]));
const allFacets=Object.fromEntries(facets.map(f=>[f.id,row(4)]));
test('unpracticed method is uncertainty rather than proven weakness; helped attempts do not raise coverage',()=>{
 const c=facets[0].conceptId,r=raw({[c]:row(4,0,0)},{[facets[0].id]:row(4,0,0)});
 const result=P.evidence(R.scopeState(r,scopeId),facets[0],plan,1);
 assert.equal(result.coverage,0);assert.equal(result.stableConcept,false);assert.equal(result.status,'尚無獨立作答證據');assert.equal(result.weak,false);
 assert.equal(P.evidence(R.scopeState(r,scopeId),facets[1],plan,1).status,'未練習');
});
test('cold start preserves medium diagnostic and parallel concept coverage',()=>{
 const d=P.decide(plan,null,{subject:'生物',now:1});
 assert.equal(d.role,'diagnostic');assert.equal(d.targets[0].difficulty,'medium');
 assert.equal(new Set(d.targets.slice(0,3).map(f=>f.conceptId)).size,3);
});
test('stable scope raises challenge frequency without suppressing all reviews and exploration',()=>{
 const base=P.decide(plan,raw(stable,allFacets),{subject:'數學',now:1});
 assert.equal(base.role,'challenge');assert(base.targets.every(f=>f.difficulty==='hard'));
 assert.equal(base.learningSummary.stableConcepts,4);
 const challenges=Array.from({length:8},(_,i)=>({role:'challenge',facetId:facets[i].id,conceptId:facets[i].conceptId,correct:true,help:0,difficulty:'hard'}));
 const mixed=P.decide(plan,raw(stable,allFacets,challenges),{subject:'數學',now:1});
 assert.equal(mixed.role,'reinforce');
 const due={...allFacets,[facets[0].id]:row(4,4,4,{dueAt:1})};
 assert.equal(P.decide(plan,raw(stable,due,challenges),{subject:'數學',now:2}).role,'review');
});
test('unobserved concepts and facets get priority; pending is not evidence',()=>{
 const recent=[{role:'challenge',facetId:facets[0].id,conceptId:facets[0].conceptId,correct:true,help:0,difficulty:'hard'}];
 const input=raw({[concepts[0].id]:row(1)},{[facets[0].id]:row(1)},recent);
 const d=P.decide(plan,input,{subject:'生物',now:1,pending:[{scopeId,conceptId:concepts[1].id,facetId:facets[2].id,role:'challenge',correct:true}]});
 assert.equal(d.learningSummary.stableConcepts,0);assert.equal(d.learningSummary.independentlyPracticedFacets,1);
 assert.equal(d.role,'reinforce');assert.notEqual(d.targets[0].id,facets[0].id);assert.notEqual(d.targets[0].id,facets[2].id);
 assert.equal(d.targets[0].learningEvidence.status,'未練習');
});
test('two errors keep recovery and early independent success keeps old challenge contract',()=>{
 const c=concepts[0].id,weak=row(2,2,0,{w:2,recent:[0,0]});
 const d=P.decide(plan,raw({[c]:weak},{[facets[0].id]:weak}),{subject:'化學',now:1});
 assert.equal(d.role,'reinforce');assert(d.targets.every(f=>f.conceptId===c&&f.difficulty==='easy'));
 const recent=facets.slice(0,2).map(f=>({role:'diagnostic',facetId:f.id,conceptId:f.conceptId,correct:true,help:0,difficulty:'medium'}));
 const early=P.decide(plan,raw({}, {},recent,2),{subject:'物理',now:1});
 assert.equal(early.role,'challenge');assert(early.targets.every(f=>f.difficulty==='hard'&&f.conceptId===c));
});
