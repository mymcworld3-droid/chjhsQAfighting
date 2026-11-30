'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {referenceEligible,planSupply}=require('../adaptive-learning-engine-beta-supply-policy.cjs');
const base={ready:0,inFlight:0,answerMs:15000,prepareMs:10000,globalSlots:10,remainingCalls:60};
test('cold first question is urgent, generation reserves both reviews',()=>{
 const p=planSupply(base);assert.equal(p.priority,'first');assert.ok(p.generate>0);assert.equal(p.reserveCalls,p.generate*3);
});
test('fast answering raises bounded target and concurrency',()=>{
 const fast=planSupply({...base,answerMs:1000});const slow=planSupply({...base,answerMs:60000});
 assert.ok(fast.target>slow.target);assert.ok(fast.generate>slow.generate);assert.equal(fast.concurrency,3);assert.equal(fast.target,10);
});
test('in-flight tasks, global capacity, and review budget cap new work',()=>{
 assert.equal(planSupply({...base,ready:6,inFlight:4}).generate,0);
 assert.equal(planSupply({...base,globalSlots:0}).generate,0);
 assert.equal(planSupply({...base,remainingCalls:2}).generate,0);
 assert.equal(planSupply({...base,remainingCalls:3}).generate,1);
});
test('search is separate and deduplicated without blocking first supply',()=>{
 const p=planSupply({...base,needsReference:true,searchSlots:1,remainingSearchCalls:1});
 assert.equal(p.search,1);assert.equal(p.generate,planSupply(base).generate);
 assert.equal(planSupply({...base,needsReference:true,searchSlots:1,remainingSearchCalls:1,searchInFlight:true}).search,0);
 assert.equal(planSupply({...base,needsReference:true,searchSlots:1,remainingSearchCalls:0}).search,0);
});
test('reject malformed counts, timing and over-capacity',()=>{
 for(const patch of [{ready:-1},{ready:8,inFlight:3},{answerMs:0},{prepareMs:Infinity},{remainingCalls:NaN},{needsReference:'yes'}])assert.throws(()=>planSupply({...base,...patch}));
});
const licensed={origin:'independently-licensed-example',rightsStatus:'verified',allowAnalysis:true,allowGeneration:true,allowSharedReuse:true,revoked:false,rightsEvidenceId:'fixture-rights'};
test('only separately authorized reference metadata is eligible',()=>{
 assert.equal(referenceEligible(licensed),true);
 for(const patch of [{origin:'google-grounding'},{origin:'google-grounding-derived'},{origin:'unknown'},{rightsStatus:'unknown'},{allowSharedReuse:false},{allowGeneration:false},{allowAnalysis:false},{revoked:true},{rightsEvidenceId:''}])assert.equal(referenceEligible({...licensed,...patch}),false);
 assert.equal(referenceEligible(null),false);
});

test('Beta maps five difficulty levels to Lite strengths without dropping review stages',()=>{
 const {thinkingForDifficulty}=require('../adaptive-learning-engine-beta-gemini-contract.cjs');
 assert.deepEqual([1,2,3,4,5].map(d=>thinkingForDifficulty(d)),['MINIMAL','LOW','MEDIUM','HIGH','HIGH']);
 assert.deepEqual([1,2,3,4,5].map(d=>thinkingForDifficulty(d,true)),['MEDIUM','MEDIUM','HIGH','HIGH','HIGH']);
 assert.throws(()=>thinkingForDifficulty(0));
 const p=planSupply({...base,ready:1,inFlight:2,answerMs:1000,prepareMs:30000});
 assert.equal(p.target,10);assert.equal(p.concurrency,3);assert.equal(p.generate,1);assert.equal(p.reserveCalls,3);
});
