'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../realm-dungeon-gate.cjs'),R=require('../public/cultivation/quest-rules.js');
const pointer=clears=>({weaponDungeonV1:{clears:[clears]}});
const all={pathClaimed:R.PATH.map(q=>q.id)};
const statsOf=a=>({totalScore:a.score,realmDungeonGateV1:a.state});
test('all seven dungeon milestones are regular tasks in the preceding realm',()=>{
 assert.deepEqual(R.DUNGEON_GATES.map(g=>[g.score,g.clears]),[[80,1],[120,3],[240,6],[480,10],[840,15],[1320,21],[1920,28]]);
 for(const g of R.DUNGEON_GATES){
   const q=R.PATH.find(q=>q.id===g.id);
   assert.equal(q.target,g.clears);assert.equal(q.metric,'weaponDungeonClear');
   assert(R.PATH.indexOf(q)<R.PATH.findIndex(q=>q.id===g.before));
   const a=G.apply({totalScore:g.score-1},g.score+5);
   const missing={pathClaimed:all.pathClaimed.filter(id=>id!==g.id)};
   assert.equal(G.promote(statsOf(a),missing,g.before),null);
   assert.equal(G.apply(statsOf(a),a.score).score,g.score-1);
   const b=G.promote(statsOf(a),all,g.before);
   assert.equal(b.score,g.score+5);assert.equal(b.state.reserve,0);
 }
});
test('banked cultivation never skips the next manual promotion',()=>{
 const a=G.apply({totalScore:79},152);
 assert.equal(a.score,79);assert.equal(a.state.reserve,73);
 const b=G.apply(statsOf(a),81);
 assert.equal(b.score,79);assert.equal(b.state.reserve,75);
 assert.equal(G.promote(statsOf(b),all,'path-nascent'),null);
 const c=G.promote(statsOf(b),all,'path-golden');
 assert.equal(c.score,119);assert.equal(c.state.reserve,35);
 const d=G.promote(statsOf(c),all,'path-nascent');
 assert.equal(d.score,154);assert.equal(d.state.reserve,0);
});
test('pre-existing attained realms survive a later loss',()=>{
 const a=G.apply({totalScore:120},119);
 assert.equal(a.score,119);assert.equal(a.state.highestScore,120);
 assert.equal(G.apply(statsOf(a),120).score,120);
 assert.equal(G.status({totalScore:120},pointer(0),all).next.realm,'化神');
});
test('only recorded successful clear counts matter',()=>{
 assert.equal(R.dungeonClearCount({weaponDungeonV1:{tickets:100,unlocked:5,clears:[1,2],byDungeon:{other:{clears:[3]}}}}),6);
});
test('cultivation quests target the next realm; reserve counts before promotion',()=>{
 const stages=R.PATH_REALMS.filter(g=>g.score<=1920);
 for(let i=0;i<stages.length-1;i++){
  const stage=stages[i],g=stages[i+1];
  assert.equal(R.PATH.find(q=>q.id===stage.id).target,g.score);
  const a=G.apply({totalScore:g.score-1},g.score+5);
  const state={pathClaimed:R.pathPrerequisites(g.score,{}).map(q=>q.id)};
  assert.equal(a.score,g.score-1);
  assert.equal(G.status(statsOf(a),{},state).next.ready,true);
  assert.equal(R.view({stats:statsOf(a)},state).path.realmLocked,true);
  const b=G.promote(statsOf(a),state,g.id);
  assert.equal(b.score,g.score+5);
  assert.equal(R.view({stats:statsOf(b)},state).path.realmLocked,false);
 }
});
test('True Immortal requires explicit promotion, all prior conditions and a verified seat',()=>{
 const state={pathClaimed:R.pathPrerequisites(2640,{}).map(q=>q.id)},stats={totalScore:3000};
 assert.equal(G.promote(stats,state,'path-immortal',false),null);
 assert.equal(R.view({stats},state,undefined,null,null,true).path.realmLocked,true);
 assert.equal(G.promote(stats,state,'path-immortal',true).immortal,true);
 assert.equal(R.view({stats:{...stats,realmPathImmortalReady:true}},state,undefined,null,null,true).path.claimable,true);
});

test('promotion verifies actual weapon and dungeon progress without requiring receipts',()=>{
 const ids=R.pathPrerequisites(80,{}).map(q=>q.id);
 const stats={totalScore:79,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:20,reserve:1}};
 const state={pathClaimed:ids.filter(id=>!['path-weapon-level-five-one','path-weapon-dungeon-first'].includes(id))};
 const context={pointer:pointer(1),weaponLevelFive:1};
 assert.equal(G.promote(stats,state,'path-golden',false,{...context,weaponLevelFive:0}),null);
 assert.equal(G.promote(stats,state,'path-golden',false,{...context,pointer:pointer(0)}),null);
 const result=G.promote(stats,state,'path-golden',false,context);
 assert.equal(result.score,80);
 assert.deepEqual(result.satisfied,ids);
 assert.equal(state.pathClaimed.includes('path-weapon-level-five-one'),false);
});
