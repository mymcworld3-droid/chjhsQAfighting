'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Report=require('../focused-ability-report.cjs'),R=require('../public/cultivation/adaptive-learning-rules.js');
const scopeId='a'.repeat(24),conceptId='c_'+'1'.repeat(16),f1='f_'+'1'.repeat(16),f2='f_'+'2'.repeat(16);
const scope={scopeId,subject:'數學',topic:'測試範圍',level:'高中二年級'};
const facets=[{id:f1,conceptId,concept:'向量',name:'角度',forms:['comparison']},{id:f2,conceptId,concept:'向量',name:'投影',forms:['comparison'],discovered:true}];
const plan={scopeId,concepts:[{id:conceptId,name:'向量',methods:facets}],facets};
const record=(raw,id,facetId,correct,help,extra={})=>R.record(raw,{scopeId,conceptId,facetId,questionId:id,role:'reinforce',difficulty:'medium',...extra},{correct,help,at:100});
test('empty or missing plan is not a zero mastery score',()=>{
 const a=Report.build(scope,null,null,{now:100});assert.equal(a.available,false);assert.equal(a.summary.coverage,undefined);
 const b=Report.build(scope,plan,null,{now:100});assert.equal(b.summary.accuracy,null);assert.equal(b.summary.coverage,0);assert.equal(b.counters.unpracticed,2);assert.equal(b.counters.unstable,0);
});
test('coverage counts independent observed methods; assisted and unmatched evidence stay distinct',()=>{
 let raw=record(null,'question_1',f1,true,1);raw=record(raw,'question_2',f2,false,0);raw=record(raw,'question_3',f2,false,0);
 const a=Report.build(scope,plan,raw,{now:100});
 assert.equal(a.summary.answered,3);assert.equal(a.summary.independent,2);assert.equal(a.summary.accuracy,0);assert.equal(a.summary.coverage,50);
 assert.equal(a.counters['assisted-only'],1);assert.equal(a.counters.unstable,1);assert.equal(a.summary.discovered,1);
 assert.equal(a.priorities[0].name,'投影');
 raw=record(raw,'question_4','f_'+'3'.repeat(16),true,0);
 assert.equal(Report.build(scope,plan,raw,{now:100}).summary.unmatched,1);
});
test('correction status is read without exposing anchor identifiers or question text',()=>{
 const raw=record(null,'question_5',f1,true,0,{focusedFollowup:{kind:'correction',anchorId:'original_1'}});
 const a=Report.build(scope,plan,raw,{now:100+3*86400000});
 assert.equal(a.followups[0].stage,'delayed');assert.equal(a.followups[0].due,true);
 assert.equal(a.recommendation.followup,'delayed');assert.doesNotMatch(JSON.stringify(a),/original_1|question_5/);
});
