'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/quest-rules.js'),J=require('../public/cultivation/quest-path-journey.js');
test('journey groups every task exactly once and unlocked tasks do not depend on ordering',()=>{
 const s=R.view({stats:{totalScore:3000,totalCorrect:100}}, {}, '2026-11-26');
 const j=J.journey(s,R.PATH);
 assert.equal(j.groups.length,10);
 assert.deepEqual(j.groups.flatMap(g=>g.rows.map(q=>q.id)),s.pathRows.map(q=>q.id));
 assert.equal(j.activeId,'path-qi-five');
 assert.ok(s.pathRows.every(q=>!q.sequenceLocked));
 assert.ok(s.pathRows.filter(q=>!q.locked&&q.complete).every(q=>q.claimable));
 assert.ok(s.pathRows.filter(q=>q.realmLocked).every(q=>!q.claimable));
 assert.equal(s.pathTotal,s.pathRows.length);
});
test('completed stage remains inspectable and legacy claims preserve next quest',()=>{
 const first=R.pathPrerequisites(20,{}).map(q=>q.id);
 const s=R.view({stats:{totalScore:30}},{pathClaimed:first},'2026-11-26');
 const j=J.journey(s,R.PATH);
 assert.equal(j.groups[0].done,true);
 assert.equal(j.activeId,'path-foundation');
 assert.equal(j.groups[0].rows.every(q=>q.claimed&&!q.sequenceLocked),true);
});

test('stage unlock labels match active gates and permanent access without inventing high-realm modes',()=>{
 assert.equal(J.unlocks('path-qi-five').length,3);
 assert.equal(J.unlocks('path-foundation',{score:19,accessScore:19})[0].unlocked,false);
 assert.equal(J.unlocks('path-foundation',{score:19,accessScore:20})[0].unlocked,true);
 assert.equal(J.unlocks('path-mahayana',{score:1319,accessScore:1920})[0].unlocked,false);
 assert.equal(J.unlocks('path-mahayana',{score:1320})[0].unlocked,true);
 assert.equal(J.unlocks('path-golden',{score:1000}).length,2);
});

test('every journey emblem uses the canonical atlas realm glyph',()=>{
 const s=R.view({stats:{totalScore:3000,totalCorrect:100}}, {}, '2026-11-26');
 const j=J.journey(s,R.PATH);
 assert.deepEqual(j.groups.map(g=>g.realmIcon),['煉氣','築基','金丹','元嬰','化神','煉虛','合體','渡劫','半仙','真仙']);
 assert.equal(j.groups.at(-1).name,'仙道精進');
 assert.equal(j.groups.at(-1).locked,true);
});

test('Foundation dungeon unlock remains without a redundant introduction',()=>{
 const foundation=J.unlocks('path-foundation',{score:20});
 assert.deepEqual(foundation.map(x=>x.name),['武器副本']);
 const dungeon=foundation.find(x=>x.name==='武器副本');
 assert.ok(dungeon.unlocked);assert.equal(dungeon.description,undefined);
 assert.ok(!J.unlocks('path-qi-five').some(x=>x.name==='武器副本'));
 const golden=J.unlocks('path-golden',{score:80});
 assert.equal(golden.find(x=>x.name==='魔域').unlocked,true);
 assert.equal(golden.find(x=>x.name==='沙盒探索').planned,true);
 assert.equal(golden.find(x=>x.name==='沙盒探索').unlocked,false);
});

test('actual realm remains the active stage when earlier rewards are unclaimed',()=>{
 const ids=R.pathPrerequisites(20,{}).map(q=>q.id);
 const snapshot=R.view({stats:{totalScore:20,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:20,reserve:0}}},{pathSatisfied:ids},'2026-11-26');
 const j=J.journey({...snapshot,realmGate:{currentId:'path-foundation'}},R.PATH);
 assert.equal(j.activeId,'path-foundation');
 assert.equal(j.groups[0].completed,ids.length);
 assert.equal(j.groups[0].claimed,0);
 assert.equal(j.groups[0].done,true);
 assert.ok(j.groups[0].rows.every(q=>q.claimable));
});

test('each realm counts only unlocked unclaimed claimable tasks, including earlier realms',()=>{
 const row=(id,stage,extra={})=>({id,realmStage:stage,realmScore:0,complete:true,claimable:true,claimed:false,locked:false,realmLocked:false,...extra});
 const pathRows=[row('a','path-qi-five'),row('b','path-qi-five'),row('c','path-foundation'),row('d','path-golden',{realmLocked:true}),row('e','path-nascent',{locked:true}),row('f','path-spirit',{claimed:true}),row('g','path-void',{claimable:false})];
 const view=()=>J.journey({pathRows,realmGate:{currentId:'path-foundation'}},R.PATH);
 assert.deepEqual(view().groups.map(g=>g.claimable),[2,1,0,0,0,0]);
 pathRows[0].claimed=true;assert.equal(view().groups[0].claimable,1);
 pathRows[1].claimed=true;assert.equal(view().groups[0].claimable,0);
 assert.equal(view().groups[1].claimable,1);
 pathRows[1].claimed=false;assert.equal(view().groups[0].claimable,1,'failed claim restores dot');
});
