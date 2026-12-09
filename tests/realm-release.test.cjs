'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/quest-rules.js'),G=require('../public/cultivation/realm-guidance.js'),Gate=require('../realm-dungeon-gate.cjs'),S=require('../realm-reminder-state.cjs');
const id=(from,to,type,task='')=>JSON.stringify([JSON.stringify([from,to]),type,task]);
const view=(ready=true)=>({realmGate:{currentId:'path-qi-five',earned:20,reserve:1,next:{id:'path-foundation',score:20,ready,missingTasks:[],needsSeat:false}},pathRows:[]});
test('atomic display permission is first-writer only; legacy ack remains idempotent',()=>{
 const k=id('path-qi-five','path-foundation','ready'),first=S.present([],k,view());
 assert.equal(first.granted,true);
 assert.equal(S.present(first.seen,k,view()).granted,false);
 assert.equal(S.acknowledge(first.seen,k,view()).accepted,true);
 assert.equal(S.present([],id('path-qi-five','path-foundation','capped'),view()).granted,false);
 assert.equal(S.present([],k,view(false)).granted,false);
 assert.equal(S.present([],'forged',view()).granted,false);
});
test('every major gate preserves earned cultivation, requires explicit target and rejects repeated promotion',()=>{
 const state={pathClaimed:R.PATH.map(q=>q.id)};
 let stats={totalScore:0,realmDungeonGateV1:{manualPromotion:true,highestScore:0,reserve:2640}};
 for(const realm of R.PATH_REALMS.slice(1)){
  const isImmortal=realm.id==='path-immortal',before=Gate.status(stats,{},state,isImmortal);
  assert.equal(before.next.id,realm.id);
  assert.equal(before.ready,undefined);
  if(isImmortal)assert.equal(Gate.promote(stats,state,realm.id,false),null);
  const next=Gate.promote(stats,state,realm.id,isImmortal);
  assert.ok(next,realm.id);
  assert.equal(next.score+next.state.reserve,before.earned);
  stats={...stats,totalScore:next.score,realmDungeonGateV1:next.state,...(isImmortal?{realmPathImmortalReady:true}:{})};
  assert.equal(Gate.promote(stats,state,realm.id,isImmortal),null);
 }
 assert.equal(Gate.status(stats,{},state,true).next,null);
 assert.equal(R.PATH.length,26);
});
test('cross-tab merge is idempotent and does not emit storage write on unchanged receipt',()=>{
 let writes=0;const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>{writes++;mem.set(k,v);}};
 const l=G.ledger({storage}),s=G.select(view(),{uid:'a',owner:'a',fresh:true});
 l.update('a',null,s);const pending=l.peek('a',s,true);assert.ok(pending);
 l.mergeSeen('a',[pending.id]);const n=writes;l.mergeSeen('a',[pending.id]);assert.equal(writes,n);
 assert.equal(l.peek('a',s,true),null);l.update('b',null,s);assert.ok(l.peek('b',s,true));
});
