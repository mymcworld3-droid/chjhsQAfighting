'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../realm-dungeon-gate.cjs'),R=require('../public/cultivation/quest-rules.js');
const all={pathClaimed:R.PATH.map(q=>q.id)};
const pointer=clears=>({weaponDungeonV1:{clears:[clears]}});
test('all seven dungeon milestones are regular tasks in the preceding realm',()=>{
 assert.deepEqual(R.DUNGEON_GATES.map(g=>[g.score,g.clears]),[[80,1],[120,3],[240,6],[480,10],[840,15],[1320,21],[1920,28]]);
 for(const g of R.DUNGEON_GATES){
   const q=R.PATH.find(q=>q.id===g.id);
   assert.equal(q.target,g.clears);assert.equal(q.metric,'weaponDungeonClear');
   assert(R.PATH.indexOf(q)<R.PATH.findIndex(q=>q.id===g.before));
   const state={pathClaimed:all.pathClaimed.filter(id=>id!==g.id)};
   const a=G.apply({totalScore:g.score-1},g.score+5,pointer(g.clears),state);
   assert.equal(a.score,g.score-1);assert.equal(a.state.reserve,6);
   const b=G.apply({totalScore:a.score,realmDungeonGateV1:a.state},a.score,pointer(0),all);
   assert.equal(b.score,g.score+5);assert.equal(b.state.reserve,0);
 }
});
test('banked cultivation is preserved across multiple locked gains and chained gates',()=>{
 const first={pathClaimed:all.pathClaimed.filter(id=>!['path-weapon-dungeon-first','path-gate-nascent'].includes(id))};
 const second={pathClaimed:all.pathClaimed.filter(id=>id!=='path-gate-nascent')};
 const a=G.apply({totalScore:79},152,pointer(0),first);
 assert.equal(a.score,79);assert.equal(a.state.reserve,73);
 const b=G.apply({totalScore:a.score,realmDungeonGateV1:a.state},81,pointer(1),second);
 assert.equal(b.score,119);assert.equal(b.state.reserve,35);
 const c=G.apply({totalScore:b.score,realmDungeonGateV1:b.state},119,pointer(3),all);
 assert.equal(c.score,154);assert.equal(c.state.reserve,0);
});
test('pre-existing attained realms survive a later loss and are not retroactively locked',()=>{
 const a=G.apply({totalScore:120},119,pointer(0),all);
 assert.equal(a.score,119);assert.equal(a.state.highestScore,120);
 assert.equal(G.apply({totalScore:119,realmDungeonGateV1:a.state},120,pointer(0),all).score,120);
 assert.equal(G.status({totalScore:120},pointer(0),all).next.realm,'化神');
});
test('only recorded successful clear counts matter, including future dungeon catalog entries',()=>{
 assert.equal(R.dungeonClearCount({weaponDungeonV1:{tickets:100,unlocked:5,clears:[1,2],byDungeon:{other:{clears:[3]}}}}),6);
 const a=G.apply({totalScore:79,weaponDungeonV1:{clears:[999]}},80,{});
 assert.equal(a.score,79);
});

test('every numerical breakthrough requires all prior realm task receipts, even with enough dungeon clears',()=>{
 for(const g of R.PATH_REALMS.filter(g=>g.score>0&&g.score<=1920)){
  const needed=R.pathPrerequisites(g.score,{}).map(q=>q.id);
  assert.ok(needed.length);
  const old={totalScore:g.score-1};
  const blocked=G.apply(old,g.score+5,pointer(99),{pathClaimed:needed.slice(0,-1)});
  assert.equal(blocked.score,g.score-1);assert.equal(blocked.state.reserve,6);
  const released=G.apply({totalScore:blocked.score,realmDungeonGateV1:blocked.state},blocked.score,pointer(99),{pathClaimed:needed});
  assert.equal(released.score,g.score+5);assert.equal(released.state.reserve,0);
 }
});
test('next realm tasks remain locked until actual breakthrough, even when prior tasks are claimed',()=>{
 const state={pathClaimed:R.pathPrerequisites(20,{}).map(q=>q.id)};
 const a=R.view({stats:{totalScore:19}},state);
 assert.equal(a.path.id,'path-foundation');assert.equal(a.path.realmLocked,true);assert.equal(a.path.claimable,false);
 const b=R.view({stats:{totalScore:20}},state);
 assert.equal(b.path.realmLocked,false);assert.equal(b.path.claimable,true);
 assert.ok(b.pathRows.filter(q=>q.realmStage==='path-golden').every(q=>q.realmLocked&&!q.claimable));
});
test('true immortal tasks require a verified seat and all earlier receipts, not just cultivation',()=>{
 const state={pathClaimed:R.pathPrerequisites(2640,{}).map(q=>q.id)};
 assert.equal(R.view({stats:{totalScore:3000}},state).path.realmLocked,true);
 assert.equal(R.view({stats:{totalScore:3000}},state,undefined,null,null,true).path.claimable,true);
});
