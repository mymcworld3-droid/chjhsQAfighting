'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/d1-db.cjs'),{compileQuery}=require('../d1-store.cjs');
const I=require('../operations-insights.cjs'),L=require('../learning-analytics.cjs'),E=require('../economy-analytics.cjs');
test('analytics indexes exist and range/owner queries exclude old records',async()=>{
 const {db,sql}=setup();
 for(const [id,uid,day] of [['old','u','2026-10-01'],['new','u','2026-12-08'],['other','v','2026-12-08']]){
  await db.doc('playerAnalyticsEvents/'+id).set({uid,day,type:'verified_answer'});
 }
 const names=sql.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'analytics_%'").all().map(x=>x.name);
 for(const name of ['analytics_events_day','analytics_events_uid_day','analytics_daily_uid_day','analytics_presence','analytics_quality_confirmed','analytics_market_completed'])assert.ok(names.includes(name),name);
 const q=db.collection('playerAnalyticsEvents').where('uid','==','u').where('day','>=','2026-12-01').orderBy('day','desc').limit(2000);
 const compiled=compileQuery(q),plan=sql.prepare('EXPLAIN QUERY PLAN '+compiled.sql).all(...compiled.params);
 assert.ok(plan.some(x=>String(x.detail).includes('analytics_events_uid_day')),JSON.stringify(plan));
 assert.deepEqual((await q.get()).docs.map(x=>x.id),['new']);
 sql.close();
});
test('bounded projections tolerate 12000 events and 2000 profiles without exposing identities',{timeout:15000},()=>{
 const today='2026-12-09',day='2026-12-08',profiles=Array.from({length:2000},(_,i)=>({uid:'test-private-'+i,lastDay:day,seenDays:[day]}));
 const days=profiles.map(p=>({uid:p.uid,day,presenceSeconds:60}));
 const events=Array.from({length:12000},(_,i)=>({uid:profiles[i%2000].uid,day,at:new Date(1796731200000+i),type:'verified_answer',correct:i%3!==0,learning:{version:1,subject:'數學',grade:'高中二年級',difficulty:'medium',points:['數與運算'],questionHash:'q'+i}}));
 const start=performance.now(),report=I.report({today,range:30,profiles,days,events}),learn=L.summarize(events),economy=E.report({from:'2026-11-10',to:today,events});
 assert.equal(report.history.length,60);assert.equal(report.history.at(-1).active,2000);assert.equal(learn.covered.n,12000);assert.equal(economy.events,0);
 assert.doesNotMatch(JSON.stringify(report),/test-private-|questionHash/);
 assert.doesNotMatch(JSON.stringify(learn),/test-private-|questionHash/);
 assert.ok(performance.now()-start<15000,'bounded in-process projection budget');
 const truncated=I.report({today,range:30,profiles,days,events,truncated:{events:true,days:true,profiles:true}});
 assert.equal(truncated.active,null);assert.equal(truncated.learning.rows.length,0);
});
test('90-day expiry removes due events only and does not resurrect stale writes',async()=>{
 const {db,sql,gateway}=setup(),{cleanupStatements}=await import('../cloudflare/d1/src/analytics-retention.mjs');
 const now=Date.parse('2026-12-09T04:00:00Z'),old=db.doc('playerAnalyticsEvents/old'),fresh=db.doc('playerAnalyticsEvents/new');
 await old.set({expireAt:new Date(now-1000)});await fresh.set({expireAt:new Date(now+1000)});
 const {Transaction}=require('../d1-store.cjs'),stale=new Transaction(db);await stale.get(old);stale.set(old,{expireAt:new Date(now+1000)});
 await gateway(cleanupStatements(now));assert.equal((await old.get()).exists,false);assert.equal((await fresh.get()).exists,true);
 await assert.rejects(stale.commit(),e=>e.code==='aborted');sql.close();
});

test('account analytics deletion is owner scoped, paged, and fences subsequent client and cross-store events',async()=>{
 const {db,sql}=setup(),P=require('../analytics-privacy.cjs'),A=require('../player-analytics-api.cjs');
 try{
  const uid='u1',now=new Date('2026-12-09T04:00:00Z');
  await db.doc('playerAnalyticsPlayers/u1').set({uid,lastDay:'2026-12-09'});
  for(let i=0;i<3;i++){await db.doc('playerAnalyticsDaily/u1-'+i).set({uid,day:'2026-12-09'});await db.doc('playerAnalyticsEvents/u1-'+i).set({uid,day:'2026-12-09'});}
  await db.doc('playerAnalyticsEvents/u2').set({uid:'u2'});await db.doc('playerAnalyticsEvents/anonymous').set({type:'economy_flow'});
  assert.equal((await P.purgeOwnerBatch(db,uid,{pageSize:2})).complete,false);
  assert.equal(await A.recordVerifiedBattle(db,uid,'receipt','duel','win',now),false);
  assert.equal(await A.recordDungeonPhase(db,uid,'receipt','start',now),false);
  assert.equal((await A.__test.recordPresence(db,uid,now)).duplicate,true);
  assert.equal((await A.__test.recordEvent(db,{auth:{getUser:async()=>({metadata:{}})}},uid,'a'.repeat(32),{type:'answer_completed',mode:'solo',eventId:'test-event'},'2026-12-09',now)).duplicate,true);
  assert.equal((await P.purgeOwnerBatch(db,uid,{pageSize:2})).complete,true);
  assert.equal((await db.doc('playerAnalyticsPlayers/u1').get()).exists,false);
  assert.equal((await db.collection('playerAnalyticsEvents').where('uid','==',uid).get()).size,0);
  assert.equal((await db.collection('playerAnalyticsDaily').where('uid','==',uid).get()).size,0);
  assert.equal((await db.doc('playerAnalyticsEvents/u2').get()).exists,true);
  assert.equal((await db.doc('playerAnalyticsEvents/anonymous').get()).exists,true);
  const fence=await P.fenceRef(db,uid).get();assert.deepEqual(fence.data(),{version:1,blocked:true,complete:true});
 }finally{sql.close();}
});

test('transactional owner analytics fence prevents a stale transaction from recreating deleted samples',async()=>{
 const {db,sql}=setup(),P=require('../analytics-privacy.cjs'),A=require('../player-analytics-api.cjs'),{Transaction}=require('../d1-store.cjs');
 try{
  const uid='u1',at=Date.parse('2026-12-09T04:00:00Z'),stale=new Transaction(db);
  assert.equal(await P.mayWriteOwnerAnalytics(stale,db,uid),true);
  A.writeVerifiedSample(stale,db,uid,'before','trial','verified_answer',true,at);
  await P.purgeOwnerBatch(db,uid);
  await assert.rejects(stale.commit(),e=>e.code==='aborted');
  await db.runTransaction(async tx=>{
   assert.equal(await P.mayWriteOwnerAnalytics(tx,db,uid),false);
   assert.equal(await P.mayWriteOwnerAnalytics(tx,db,'u2'),true);
   A.writeVerifiedSample(tx,db,'u2','other','trial','verified_answer',true,at);
  });
  assert.equal((await db.collection('playerAnalyticsEvents').where('uid','==',uid).get()).size,0);
  assert.equal((await db.collection('playerAnalyticsEvents').where('uid','==','u2').get()).size,1);
 }finally{sql.close();}
});

test('scheduled D1 retention is bounded without a login and preserves fresh and other namespaces',async()=>{
 const {db,secondary,sql,gateway}=setup(),worker=(await import('../cloudflare/d1/src/worker.mjs')).default;
 const now=Date.now();
 try{
  for(let i=0;i<501;i++)await db.doc('playerAnalyticsEvents/expired-'+i).set({expireAt:new Date(now-60000)});
  await db.doc('playerAnalyticsEvents/fresh').set({expireAt:new Date(now+3600000)});
  await secondary.doc('playerAnalyticsEvents/other').set({expireAt:new Date(now-60000)});
  const env={ANALYTICS_RETENTION_SCHEDULED:'true',DB:{prepare(query){return {bind(...params){return {sql:query,params};}};},batch:gateway}};
  await worker.scheduled({},env);
  assert.equal((await db.collection('playerAnalyticsEvents').get()).size,2);
  assert.equal((await db.doc('playerAnalyticsEvents/fresh').get()).exists,true);
  assert.equal((await secondary.doc('playerAnalyticsEvents/other').get()).exists,true);
  await worker.scheduled({},env);
  assert.deepEqual((await db.collection('playerAnalyticsEvents').get()).docs.map(x=>x.id),['fresh']);
 }finally{sql.close();}
});
