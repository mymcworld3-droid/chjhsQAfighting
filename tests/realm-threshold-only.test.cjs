'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../realm-threshold-migration.cjs'),G=require('../realm-dungeon-gate.cjs');
const Q=require('../public/cultivation/quest-rules.js'),A=require('../public/cultivation/training-access-rules.js');
const all={pathClaimed:Q.PATH.map(q=>q.id)};
const p=clears=>({weaponDungeonV1:{clears:[clears]}});
test('dungeon objectives remain independent tasks while earned cultivation advances automatically',()=>{
 assert.deepEqual(Q.DUNGEON_GATES.map(x=>[x.score,x.clears]),[[80,1],[120,3],[240,6],[480,10],[840,15],[1320,21],[1920,28]]);
 const foundation=G.apply({totalScore:19},20,p(0),all);
 assert.equal(foundation.score,20);assert.equal(foundation.state.highestScore,20);
 const pending={pathClaimed:all.pathClaimed.filter(id=>id!=='path-weapon-dungeon-first')};
 const r=G.apply({totalScore:79},90,p(0),pending);assert.equal(r.score,90);assert.equal(r.state.reserve,0);
 const stats={totalScore:r.score,realmDungeonGateV1:r.state};
 assert.equal(G.apply(stats,90,p(0),all).score,90);
 assert.equal(G.promote(stats,all,'path-golden'),null);
 const task=clears=>Q.view({stats},pending,undefined,null,p(clears)).pathRows.find(q=>q.id==='path-weapon-dungeon-first');
 assert.equal(task(0).claimable,false);assert.equal(task(1).claimable,true);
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
