'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {describeTask}=require('../adaptive-learning-engine-beta-gemini-contract.cjs');
const {buildTaskProviders}=require('../ai-router.js');
test('Beta AI tasks are Gemini-only; search requires explicit grounding permission',()=>{
 for(const role of ['scope','analyze','generate','blindSolve','qualityReview','escalate']){
  const p=describeTask(role);assert.equal(p.provider,'gemini');assert.equal(p.geminiOnly,true);assert.equal(p.requiresEducationPermission,true);
 }
 const search=describeTask('search');assert.equal(search.provider,'gemini');assert.equal(search.tool,'google_search');assert.equal(search.requiresGroundingPermission,true);assert.equal(search.requiresEducationPermission,true);
 assert.throws(()=>describeTask('unknown'));
});
test('Gemini-only task routing fails closed when no Gemini credentials are configured',()=>{
 const names=['GEMINI_API_KEY','GEMINI_API_KEYS'];const old=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 try{for(const k of names)delete process.env[k];assert.deepEqual(buildTaskProviders('quiz-generate',{geminiOnly:true}),[]);}
 finally{for(const k of names){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});
