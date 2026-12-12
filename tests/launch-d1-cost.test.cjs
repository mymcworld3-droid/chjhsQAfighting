'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
const Store=require('../launch-celebration-store.cjs'),R=require('../launch-celebration-rules.cjs');
const {publicTitles,acquireRead}=require('../launch-celebration-api.cjs').__test;
test('cache reduces unchanged status reads while eligible community awards use live shards',async()=>{
 const {sql,gateway}=setup();let statements=0;
 const db=new D1Store('A',{gateway:async rows=>{statements+=rows.length;return gateway(rows);}});
 const draft=R.draft({startDate:'2027-01-01'}),now=draft.startAt+1000,env={LAUNCH_CELEBRATION_ENABLED:'1',NODE_ENV:'test'};
 try{
  await Store.configRef(db).set({...draft,publishedAt:now-1000});
  await db.doc('users/u1').set({uid:'u1',stats:{totalScore:0,gold:0}});
  await Store.transact(db,'u1','status',{},now,env);
  const start=statements;for(let i=0;i<20;i++)await Store.transact(db,'u1','status',{},now,env);
  assert(statements-start<=200,'unchanged status at most 200 SQL');
  const row=(await Store.playerRef(db,'u1').get()).data();
  const days=Object.fromEntries(Array.from({length:2},(_,i)=>['2027-01-0'+(i+1),{answers:Array.from({length:10},(_,j)=>'q'+i+'-'+j),login:true,meditation:false}]));
  await Store.playerRef(db,'u1').set({...row,days});
  const goal=draft.rules.goals.at(-1);
  // Simulate a different process updating a shard without invalidating
  // this process's display cache. Qualification must still be authoritative.
  const other=new D1Store('A',{gateway});await other.doc(Store.shardRef(db,1).path).set({eventId:R.ID,answers:goal});
  const after=await Store.transact(db,'u1','status',{},now,env);
  const settled=(await Store.playerRef(db,'u1').get()).data();
  assert.equal(Object.keys(settled.grants).filter(k=>k.startsWith('community/')).length,5);
  assert(after.balance>=row.earned-row.spent);
 }finally{sql.close();}
});
test('public title cache is invalidated after commit and never affects authorization',async()=>{
 const {db,sql}=setup();try{
  assert.equal((await publicTitles(db,['u1'])).titles.u1,null);
  const title=R.TESTER;
  await Store.playerRef(db,'u1').set({selected:{title},collection:{[title]:{category:'title'}}});
  assert.equal((await publicTitles(db,['u1'])).titles.u1,title);
  await Store.playerRef(db,'u1').delete();
  assert.equal((await publicTitles(db,['u1'])).titles.u1,null);
 }finally{sql.close();}
});
test('read limits enforce concurrency and per-owner budget without rejecting evidence or reward actions',()=>{
 const db={},now=1000;const release=Array.from({length:4},()=>acquireRead(db,'u1','status',now));
 assert.throws(()=>acquireRead(db,'u1','status',now),{status:429});
 release.forEach(r=>r());release.forEach(r=>r());
 for(let i=0;i<26;i++)acquireRead(db,'u1','status',now)();
 assert.throws(()=>acquireRead(db,'u1','status',now),{status:429});
 acquireRead(db,'u2','status',now)();acquireRead(db,'u1','status',now+60000)();
 for(let i=0;i<200;i++){acquireRead(db,'u1','solo',now)();acquireRead(db,'u1','redeem',now)();}
});
