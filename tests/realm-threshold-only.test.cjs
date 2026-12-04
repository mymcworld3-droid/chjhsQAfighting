'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../realm-threshold-migration.cjs'),G=require('../realm-dungeon-gate.cjs');
const Q=require('../public/cultivation/quest-rules.js'),A=require('../public/cultivation/training-access-rules.js');
const all={pathClaimed:Q.PATH.map(q=>q.id)};
const p=clears=>({weaponDungeonV1:{clears:[clears]}});
test('dungeon objectives remain normal tasks and their receipt releases reserve',()=>{
 assert.deepEqual(Q.DUNGEON_GATES.map(x=>[x.score,x.clears]),[[80,1],[120,3],[240,6],[480,10],[840,15],[1320,21],[1920,28]]);
 const foundation=G.apply({totalScore:19},20,p(0),all);
 assert.equal(foundation.score,19);
 assert.equal(G.promote({totalScore:19,realmDungeonGateV1:foundation.state},all,'path-foundation').score,20);
 const pending={pathClaimed:all.pathClaimed.filter(id=>id!=='path-weapon-dungeon-first')};
 const r=G.apply({totalScore:79},90,p(1),pending);assert.equal(r.score,79);assert.equal(r.state.reserve,11);
 assert.equal(G.apply({totalScore:79,realmDungeonGateV1:r.state},79,p(0),all).score,79);
 assert.equal(G.promote({totalScore:79,realmDungeonGateV1:r.state},all,'path-golden').score,90);
});
test('old permanent gate/access receipts retain their corresponding realm',()=>{
 assert.equal(G.status({totalScore:10,realmDungeonGateV1:{version:1,highestScore:68}},p(0),all).next.realm,'化神');
 assert.equal(A.savedScore({trainingAccess:{version:1,highestRealmScore:188}}),240);
 assert.equal(A.hpBonus({trainingAccess:{version:1,highestRealmScore:188}}),300);
 assert.equal(A.record({stats:{totalScore:80}}).version,2);
});
test('old scores map into identical realm bands; assets are never part of the patch',()=>{
 for(let s=0;s<3000;s++){
  const rank=(a,b)=>a.findLastIndex(t=>t<=b);
  assert.equal(rank(M.OLD,s),rank(M.NEXT,M.mapScore(s)));
  assert.ok(M.mapScore(s)>=s);
 }
 const out=M.patch({stats:{totalScore:28,rankLevel:9,gold:100,realmDungeonGateV1:{version:1,highestScore:28,reserve:7}},trainingAccess:{version:1,highestRealmScore:68}});
 assert.equal(out['stats.totalScore'],80);assert.equal(out['stats.rankLevel'],9);
 assert.deepEqual(out['stats.realmDungeonGateV1'],{version:2,highestScore:80,reserve:7});
 assert.deepEqual(out.trainingAccess,{version:2,highestRealmScore:120});
 assert.equal(out['stats.gold'],undefined);
 assert.equal(M.patch({stats:{totalScore:80,realmDungeonGateV1:out['stats.realmDungeonGateV1']}}),null);
});
