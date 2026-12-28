'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../realm-dungeon-gate.cjs'),R=require('../public/cultivation/quest-rules.js');
const pointer=clears=>({weaponDungeonV1:{clears:[clears]}});
const all={pathClaimed:R.PATH.map(q=>q.id)};
const statsOf=a=>({totalScore:a.score,realmDungeonGateV1:a.state});
test('all seven dungeon milestones remain regular tasks, not promotion conditions',()=>{
 assert.deepEqual(R.DUNGEON_GATES.map(g=>[g.score,g.clears]),[[80,1],[120,3],[240,6],[480,10],[840,15],[1320,21],[1920,28]]);
 for(const g of R.DUNGEON_GATES){
   const q=R.PATH.find(q=>q.id===g.id);
   assert.equal(q.target,g.clears);assert.equal(q.metric,'weaponDungeonClear');
   assert(R.PATH.indexOf(q)<R.PATH.findIndex(q=>q.id===g.before));
   const a=G.apply({totalScore:g.score-1},g.score+5);
   assert.equal(a.score,g.score+5);assert.equal(a.state.reserve,0);
   assert.equal(a.state.highestScore,g.score);
   assert.equal(G.status(statsOf(a),pointer(0),{}).currentId,g.before);
   assert.equal(G.promote(statsOf(a),all,g.before),null);
   const unearned=R.view({stats:statsOf(a)},{},undefined,null,pointer(0)).pathRows.find(row=>row.id===g.id);
   assert.equal(unearned.complete,false);assert.equal(unearned.claimable,false);
   const earned=R.view({stats:statsOf(a)},{},undefined,null,pointer(g.clears)).pathRows.find(row=>row.id===g.id);
   assert.equal(earned.claimable,true);
 }
});

test('legacy banked cultivation is released exactly once, including across multiple automatic realms',()=>{
 const a=G.apply({totalScore:79,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:20,reserve:73}},79);
 assert.deepEqual(a,{score:152,state:{version:2,manualPromotion:false,highestScore:120,reserve:0}});
 const b=G.apply(statsOf(a),a.score+2);
 assert.equal(b.score,154);assert.equal(b.state.reserve,0);
 assert.equal(G.apply(statsOf(b),b.score).score,154);
 assert.equal(G.promote(statsOf(b),all,'path-nascent'),null);
 assert.equal(G.needsRead(statsOf(b)),false);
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
test('cultivation quests target the next realm; legacy reserve counts exactly once',()=>{
 const stages=R.PATH_REALMS.filter(g=>g.score<=1920);
 for(let i=0;i<stages.length-1;i++){
  const stage=stages[i],g=stages[i+1];
  assert.equal(R.PATH.find(q=>q.id===stage.id).target,g.score);
  const a=G.apply({totalScore:g.score-1,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:stage.score,reserve:1}},g.score-1);
  assert.equal(a.score,g.score);assert.equal(a.state.reserve,0);
  assert.equal(G.status(statsOf(a),{},{}).currentId,g.id);
  assert.equal(G.status(statsOf(a),{},{}).next.ready,false);
  assert.equal(G.promote(statsOf(a),{},g.id),null);
  const current=R.view({stats:statsOf(a)}).pathRows.find(q=>q.id===stage.id);
  assert.equal(current.complete,true);
  assert.equal(current.claimable,true);
 }
});

test('True Immortal status still requires a verified seat; retired promotion cannot grant it',()=>{
 const stats={totalScore:3000};
 const noSeat=G.status(stats,{}, {},false);
 assert.equal(noSeat.currentId,'path-tribulation');assert.equal(noSeat.next.needsSeat,true);
 assert.equal(G.status({totalScore:1919},{},{},true).currentId,'path-mahayana');
 assert.equal(G.status(stats,{},{},true).currentId,'path-immortal');
 assert.equal(G.status(stats,{},{},true).next,null);
 assert.equal(G.promote(stats,all,'path-immortal',false),null);
 assert.equal(G.promote(stats,all,'path-immortal',true),null);
});

test('weapon and dungeon reward claims still require authoritative progress after automatic promotion',()=>{
 const a=G.apply({totalScore:79,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:20,reserve:1}},79);
 assert.equal(a.score,80);
 const get=(clears,weapons)=>R.view({stats:statsOf(a)},{},undefined,null,pointer(clears),false,weapons).pathRows;
 const missing=get(0,0),complete=get(1,1);
 for(const id of ['path-weapon-level-five-one','path-weapon-dungeon-first']){
  assert.equal(missing.find(q=>q.id===id).claimable,false);
  assert.equal(complete.find(q=>q.id===id).claimable,true);
 }
 assert.equal(G.promote(statsOf(a),{},'path-golden'),null);
});
