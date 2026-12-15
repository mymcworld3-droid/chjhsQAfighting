'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../realm-dungeon-gate.cjs'),A=require('../public/cultivation/training-access-rules.js');
test('ordinary thresholds automatically advance without task evidence',()=>{
 for(const n of [20,80,120,240,480,840,1320,1920]){
  const r=G.apply({totalScore:n-1},n);
  assert.equal(r.score,n);assert.equal(r.state.highestScore,n);assert.equal(r.state.reserve,0);
  assert.equal(r.state.manualPromotion,false);assert.deepEqual(G.status({totalScore:n}).next?.missingTasks||[],[]);
 }
 assert.equal(G.needsRead(),false);
});
test('legacy banked score released once and can cross several realms',()=>{
 const old={totalScore:19,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:0,reserve:101}};
 const r=G.apply(old);assert.equal(r.score,120);assert.deepEqual(G.apply({totalScore:r.score,realmDungeonGateV1:r.state}),r);
 assert.equal(G.promote(old,{},'path-foundation'),null);
 assert.equal(A.score({stats:{totalScore:75,realmDungeonGateV1:r.state}}),120);
});
test('true immortal retains the separate leaderboard seat',()=>{
 assert.equal(G.status({totalScore:1920},{},{},false).currentId,'path-tribulation');
 assert.equal(G.status({totalScore:1920},{},{},true).currentId,'path-immortal');
});
