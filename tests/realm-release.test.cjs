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
test('bulk legacy reserve reaches the highest ordinary realm without losing points or replaying',()=>{
 const state={pathClaimed:R.PATH.map(q=>q.id)};
 const stats={totalScore:0,realmDungeonGateV1:{manualPromotion:true,highestScore:0,reserve:2640}};
 const next=Gate.apply(stats);
 assert.equal(next.score,2640);assert.equal(next.state.reserve,0);assert.equal(next.state.highestScore,1920);
 const after={totalScore:next.score,realmDungeonGateV1:next.state};
 assert.deepEqual(Gate.apply(after),next);
 for(const realm of R.PATH_REALMS)assert.equal(Gate.promote(after,state,realm.id,true),null);
 assert.equal(Gate.status(after,{},state,false).currentId,'path-tribulation');
 assert.equal(Gate.status(after,{},state,true).next,null);
 assert.equal(R.PATH.length,26);
});

test('cross-tab merge is idempotent and does not emit storage write on unchanged receipt',()=>{
 let writes=0;const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>{writes++;mem.set(k,v);}};
 const l=G.ledger({storage}),s=G.select(view(),{uid:'a',owner:'a',fresh:true});
 l.update('a',null,s);const pending=l.peek('a',s,true);assert.ok(pending);
 l.mergeSeen('a',[pending.id]);const n=writes;l.mergeSeen('a',[pending.id]);assert.equal(writes,n);
 assert.equal(l.peek('a',s,true),null);l.update('b',null,s);assert.ok(l.peek('b',s,true));
});

test('actual quest transaction rejects retired display requests on concurrent devices and retains account isolation',async()=>{
 const {questTransaction}=require('../quest-api.cjs').__test;
 const {fenceRef}=require('../analytics-privacy.cjs');
 const store=new Map(),clone=v=>structuredClone(v),player=uid=>({uid,stats:{totalScore:19,totalCorrect:1,realmDungeonGateV1:{manualPromotion:true,highestScore:0,reserve:1}},questProgress:{totals:{weaponUpgrade:3}}});
 store.set('users/a',player('a'));store.set('users/b',player('b'));
 let queue=Promise.resolve();
 const db={collection:c=>({doc:id=>c+'/'+id}),runTransaction(fn){
  const run=queue.then(()=>fn({get:async key=>({exists:store.has(key),data:()=>clone(store.get(key))}),set:(key,value)=>store.set(key,clone(value)),update:(key,value)=>{
   const record=clone(store.get(key)||{});
   for(const [field,v] of Object.entries(clone(value))){
    const parts=field.split('.'),last=parts.pop();
    const target=parts.reduce((obj,k)=>obj[k]||=( {} ),record);
    target[last]=v;
   }
   store.set(key,record);
  }}));
  queue=run.catch(()=>{});return run;
 }};
 const k=id('path-qi-five','path-foundation','ready'),request={kind:'guidance-present',id:k},now=new Date('2026-12-09T08:00:00Z');
 const results=await Promise.all([questTransaction(db,'a',request,now),questTransaction(db,'a',request,now)]);
 assert.equal(results.filter(r=>r.reminderGranted).length,0);
 assert.ok(results.every(r=>!r.quests.realmReminderSeen?.includes(k)));
 assert.equal(store.get('users/a').stats.totalScore,20);
 assert.equal(store.get('users/a').stats.realmDungeonGateV1.reserve,0);
 assert.equal(store.get('users/b').stats.totalScore,19,'another account has not been migrated');
 assert.notEqual((await questTransaction(db,'b',request,now)).reminderGranted,true);
 store.set(fenceRef(db,'a'),{blocked:true});
 assert.equal((await questTransaction(db,'a',request,now)).reminderGranted,undefined);
 assert.equal((await questTransaction(db,'a',request,now)).reminderAccepted,false);
 assert.equal(store.get('users/a').stats.totalScore,20);
 assert.equal(store.get('users/b').stats.totalScore,20);
});
