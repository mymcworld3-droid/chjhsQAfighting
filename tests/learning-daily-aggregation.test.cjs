'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const A=require('../learning-daily-aggregation.cjs'),P=require('../analytics-privacy.cjs'),U=require('../d1-usage.cjs');
const {D1Store}=require('../d1-store.cjs'),{setup}=require('./helpers/d1-db.cjs');
const day='2026-12-10',now=Date.parse('2026-12-11T04:00:00Z'),opts={now,pageSize:2,enabled:true};
const uid='fixture',hash='a'.repeat(64),otherHash='b'.repeat(64);
function event(overrides={}){return {uid,day,type:'verified_answer',correct:true,mode:'trial',authority:'server-settlement',learning:{version:1,qualityHash:hash,difficulty:'hard'},evidence:{assistance:'unknown'},...overrides};}
const write=(db,id,e)=>db.doc('playerAnalyticsEvents/'+id).set(e);
const read=async db=>(await A.ref(db,uid,day).get()).data();
async function finish(db){for(let i=0;i<20;i++){const r=await A.step(db,uid,day,opts);if(['complete','unchanged','blocked'].includes(r.status))return r;}throw Error('did not complete');}
test('resumable daily checkpoint separates authority, ignores client duplicates, and never adds counts on replay',async()=>{
 const {db,sql,gateway}=setup();
 try{
  await db.doc('users/'+uid).set({uid});
  await write(db,'1',event());await write(db,'2',event({type:'verified_submission',authority:'signed-submission',correct:false}));
  await write(db,'3',event({type:'answer_completed'}));await write(db,'4',event({learning:{version:1,qualityHash:otherHash,qualityStatus:'beta-correction-unreconciled'}}));
  await write(db,'5',event({learning:{version:1}}));await write(db,'6',event({correct:'yes'}));await write(db,'7',event({uid:'other'}));
  await write(db,'8',event({day:'2026-12-09'}));
  await assert.rejects(A.step(db,uid,day,{now}),/not enabled/);
  assert.equal((await A.step(db,uid,day,opts)).status,'pending');
  assert.equal((await read(db)).scanned,2);
  // Reconstruct the repository to simulate process restart.
  const resumed=new D1Store('A',{gateway,pollMs:50});
  await finish(resumed);const d=await read(resumed);
  assert.equal(d.scanned,6);assert.equal(d.counters.settled.observed,3);assert.equal(d.counters.settled.notFlagged,1);
  assert.equal(d.counters.settled.unresolved,1);assert.equal(d.counters.settled.missingQuality,1);
  assert.equal(d.counters.signed.observed,1);assert.equal(d.counters.signed.correct,0);
  assert.equal(d.counters.ignored,1);assert.equal(d.counters.malformed,1);
  assert.equal(d.counters.settled.assistance.unknown,1);
  const changes=()=>sql.prepare('SELECT total_changes() n').get().n;const before=changes();
  assert.equal((await A.step(resumed,uid,day,opts)).status,'unchanged');assert.equal(changes(),before);
  assert.deepEqual(await read(db),d);
  assert.doesNotMatch(JSON.stringify(d),/questionHash|qualityHash|email|questionText/);
  const plan=sql.prepare("EXPLAIN QUERY PLAN SELECT path FROM documents WHERE namespace='A' AND collection_path='learningDaily' AND json_extract(data,'$.uid')=? ORDER BY json_extract(data,'$.day'),id").all(uid);
  assert(plan.some(r=>r.detail.includes('learning_daily_uid_day')));
 }finally{sql.close();}
});
test('quality change and canonical receipt promotion restart partial or completed snapshots without double count',async()=>{
 const {db,sql}=setup();
 try{
  await db.doc('users/'+uid).set({uid});
  await write(db,'1',event({type:'verified_submission',authority:'signed-submission',correct:false}));
  await write(db,'2',event());await write(db,'3',event({learning:{version:1,qualityHash:otherHash}}));
  await A.step(db,uid,day,opts);
  await write(db,'1',event());
  const restarted=await A.step(db,uid,day,opts);assert(restarted.restarted);assert.equal(restarted.scanned,2);
  await finish(db);assert.equal((await read(db)).counters.settled.observed,3);
  await db.doc('questionQualityQuestions/'+hash).set({confirmed:true});
  assert((await A.step(db,uid,day,opts)).restarted);
  await finish(db);const d=await read(db);
  assert.equal(d.counters.settled.observed,3);assert.equal(d.counters.signed.observed,0);
  assert.equal(d.counters.settled.confirmedInvalid,2);assert.equal(d.counters.settled.notFlagged,1);
  assert.equal(d.counters.settled.notFlaggedCorrect,1);
 }finally{sql.close();}
});
test('owner deletion removes checkpoint and summary, prevents resurrection, preserves others',async()=>{
 const {db,sql}=setup();
 try{
  await db.doc('users/'+uid).set({uid});await db.doc('users/other').set({uid:'other'});
  await write(db,'1',event());await write(db,'2',event({uid:'other'}));
  await finish(db);await A.step(db,'other',day,opts);
  let r;do{r=await P.purgeOwnerBatch(db,uid,{pageSize:1});}while(!r.complete);
  assert.equal(await read(db),undefined);
  assert((await A.ref(db,'other',day).get()).exists);
  assert.equal((await A.step(db,uid,day,opts)).status,'blocked');
  assert.equal((await db.doc('playerAnalyticsEvents/1').get()).exists,false);
  assert.equal((await db.doc('playerAnalyticsEvents/2').get()).exists,true);
  // Simulated stale source restore: the newer deletion fence still blocks rebuild.
  await write(db,'1',event());assert.equal((await A.step(db,uid,day,opts)).status,'blocked');
  assert.equal(await read(db),undefined);
 }finally{sql.close();}
});
test('proposed retention is fail closed; no deletion permission or new research collection',()=>{
 assert.equal(A.retentionDecision('operation',{ageDays:8}),'hold-unverified');
 assert.equal(A.retentionDecision('answer',{ageDays:100,approved:true}),'hold-unverified');
 assert.equal(A.retentionDecision('answer',{ageDays:100,approved:true,sourceReconciled:true}),'eligible-for-review');
 for(const kind of ['authority','fence','research'])assert.equal(A.retentionDecision(kind,{ageDays:999,approved:true,sourceReconciled:true}),'hold-protected');
 assert.equal(A.retentionDecision('daily',{ageDays:999,authorizedResearch:true}),'hold-protected');
 assert.equal(A.retentionDecision('operation',{ageDays:NaN}),'hold-unknown');
});
test('actual store forwards batch feature ownership, not only direct ReadBatcher tests',async()=>{
 const {sql,gateway}=setup(),db=new D1Store('A',{gateway:U.wrapGateway(gateway)});
 try{
  const before=U.snapshot().counters['gateway-feature:shared-read']?.statements||0;
  await Promise.all([U.withUsage('launch-status',()=>db.doc('users/same').get()),U.withUsage('admin-analytics',()=>db.doc('users/same').get())]);
  assert.equal((U.snapshot().counters['gateway-feature:shared-read']?.statements||0)-before,1);
 }finally{sql.close();}
});

test('unrelated player writes and unrelated quality corrections never restart owner-day checkpoint',async()=>{
 const {db,sql}=setup();
 try{
  await db.doc('users/'+uid).set({uid});
  for(let i=0;i<5;i++)await write(db,'e'+i,event());
  assert.equal((await A.step(db,uid,day,opts)).scanned,2);
  for(let i=0;i<8;i++)await write(db,'noise'+i,event({uid:'other'}));
  await db.doc('questionQualityQuestions/'+otherHash).set({confirmed:true});
  const next=await A.step(db,uid,day,opts);
  assert.equal(next.restarted,false);assert.equal(next.scanned,4);
  await finish(db);assert.equal((await read(db)).counters.settled.observed,5);
  await write(db,'late',event());await finish(db);
  assert.equal((await read(db)).counters.settled.observed,6);
  await db.doc('questionQualityQuestions/'+hash).set({confirmed:true});
  await finish(db);assert.equal((await read(db)).counters.settled.confirmedInvalid,6);
 }finally{sql.close();}
});
test('scope guard rejects a concurrent relevant update before committing the summary',async()=>{
 const {db,sql,gateway}=setup();
 try{
  await db.doc('users/'+uid).set({uid});await write(db,'1',event());
  let attempts=0;
  await db.runTransaction(async tx=>{
   const scope=await tx.getLearningDayScope(uid,day);
   attempts++;
   if(attempts===1)await write(db,'2',event());
   tx.set(db.doc('learningDaily/guard-fixture'),{n:scope.length,uid,day});
  });
  assert.equal(attempts,2);
  assert.equal((await db.doc('learningDaily/guard-fixture').get()).data().n,2);
 }finally{sql.close();}
});

test('archive readiness never authorizes deletion and becomes stale on relevant corrections',async()=>{
 const {db,sql}=setup();try{
  await db.doc('users/'+uid).set({uid});await write(db,'1',event());
  assert.equal((await A.verifyForArchive(db,uid,day,opts)).status,'rebuild-required');
  await finish(db);
  assert.deepEqual(await A.verifyForArchive(db,uid,day,opts),{status:'reconciled-not-archived',deletionAuthorized:false});
  await db.doc('questionQualityQuestions/'+hash).set({confirmed:true});
  assert.equal((await A.verifyForArchive(db,uid,day,opts)).status,'rebuild-required');
  await P.fenceRef(db,uid).set({blocked:true,complete:false,version:1});
  assert.equal((await A.verifyForArchive(db,uid,day,opts)).status,'blocked');
  assert((await db.doc('playerAnalyticsEvents/1').get()).exists);
 }finally{sql.close();}
});
