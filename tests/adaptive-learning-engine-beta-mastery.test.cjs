'use strict';
const test=require('node:test'),a=require('node:assert/strict'),M=require('../adaptive-learning-engine-beta-mastery.cjs'),P=require('../adaptive-learning-engine-beta-scheduler.cjs');
const ev=(p={})=>({correct:true,hintCount:0,conceptCount:1,difficulty:2,at:1000,index:1,questionId:'q1',structure:'a'.repeat(64),reasoning:'b'.repeat(64),...p});
test('stage22 prior, assisted and integrated weights, confidence and no false mastery',()=>{
 const cold=M.metric();a.equal(cold.mastery,.5);a.equal(cold.confidence,0);a.equal(cold.mastered,false);
 let r=M.update(undefined,ev({hintCount:1}));a.equal(M.metric(r).effectiveSamples,.5);a.equal(r.independentSamples,0);
 r=M.update(r,ev({conceptCount:4,correct:false,index:2}));a.equal(M.metric(r).effectiveSamples,.625);a.equal(r.beta,2.125);a.equal(r.recommendedDifficulty,2);a.equal(M.metric(r).weak,false);
});
test('stage22 difficulty requires four comparable independent answers, one level per window',()=>{
 let r;for(let i=1;i<=4;i++)r=M.update(r,ev({index:i}));
 a.equal(r.recommendedDifficulty,3);
 r=M.update(r,ev({index:5,difficulty:3,correct:false}));a.equal(r.recommendedDifficulty,3);
 for(let i=6;i<=8;i++)r=M.update(r,ev({index:i,difficulty:3,correct:false}));
 a.equal(r.recommendedDifficulty,2);a.equal(r.window.length,0);
 for(let i=9;i<=16;i++)r=M.update(r,ev({index:i,hintCount:1,difficulty:2}));
 a.equal(r.recommendedDifficulty,2);
});
test('stage22 review intervals advance only on due independent correct answers; errors reset',()=>{
 let r=M.update(undefined,ev());a.equal(r.dueAt,1000+M.DAY);
 r=M.update(r,ev({index:2,at:2000}));a.equal(r.dueAt,1000+M.DAY);
 r=M.update(r,ev({index:3,at:r.dueAt,hintCount:1}));a.equal(r.reviewStep,0);
 for(const [i,n] of [3,7,14,14].entries()){const at=r.dueAt;r=M.update(r,ev({index:4+i,at}));a.equal(r.dueAt,at+n*M.DAY);}
 const at=r.dueAt;r=M.update(r,ev({index:8,at,correct:false}));a.equal(r.reviewStep,0);a.equal(r.dueAt,at+M.DAY);
 a.equal(r.wrongVariant.afterIndex,10);a.equal(M.distinct(r.wrongVariant,{questionId:'q2',structure:'a'.repeat(64),reasoning:'c'.repeat(64)}),false);
 r=M.update(r,ev({index:10,at:at+1,questionId:'q2',structure:'c'.repeat(64),reasoning:'d'.repeat(64)}));a.ok(r.wrongVariant);
 r=M.update(r,ev({index:11,at:at+2,questionId:'q3',structure:'e'.repeat(64),reasoning:'f'.repeat(64)}));a.equal(r.wrongVariant,null);
});
test('stage22 uses original scheduler and terminal sequence, preserves coverage distinction',()=>{
 const binding='a'.repeat(64),targets=[{conceptId:'c1',revision:1,graphHash:'b'.repeat(64),modes:['calc']}],candidate=d=>({id:'q'+d,links:[{conceptId:'c1',revision:1,graphHash:targets[0].graphHash}],primaryConceptId:'c1',assessmentMode:'calc',difficulty:d,questionType:'numeric',prerequisiteConceptIds:[],integrationVerified:false,route:'verified-pool'});
 const ctx={binding,targets,candidates:[candidate(1),candidate(2),candidate(3),candidate(5)],metrics:[{conceptId:'c1',conceptRevision:1,...M.metric()}]};
 const reserved=P.reserve(ctx,P.newState(ctx),{now:1000}),sequence=reserved.plan.selection.sequence;
 a.equal(reserved.plan.selection.difficulty,2);
 const presented=P.observe(reserved.state,{binding,sequence,kind:'presented',at:1000});
 const scope={scopeId:'scope',revision:1,conceptVersions:[{conceptId:'c1',revision:1}]};
 a.equal(M.progress(scope,presented,1000).coverage,0);a.equal(M.progress(scope,presented,1000).exposed,1);
 const event={binding,sequence,kind:'answered',at:1000,results:[{conceptId:'c1',correct:false}],evidence:ev()};
 const done=P.observe(presented,event);a.equal(P.observe(done,event),done);
 const progress=M.progress(scope,done,1000);a.equal(progress.coverage,1);a.equal(progress.concepts[0].mastery,.4);
 const next=P.reserve(ctx,done,{now:1001}),skipped=P.observe(P.observe(next.state,{binding,sequence:next.plan.selection.sequence,kind:'presented',at:1001}),{binding,sequence:next.plan.selection.sequence,kind:'skipped',at:1002});
 a.equal(M.progress(scope,skipped,1002).concepts[0].samples,1);
 a.equal(P.plan({...ctx,candidates:[candidate(5)]},skipped,{now:1003}).status,'no-supply');
});
