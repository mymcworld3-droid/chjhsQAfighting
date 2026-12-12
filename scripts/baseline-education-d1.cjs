#!/usr/bin/env node
'use strict';
// Real SQL execution on a fresh :memory: SQLite fixture, never production.
// SQLite returned rows/changes are NOT Cloudflare rows_read/rows_written.
const {performance}=require('node:perf_hooks'),assert=require('node:assert/strict');
const {setup}=require('../tests/helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
const U=require('../d1-usage.cjs'),R=require('../launch-celebration-rules.cjs'),Store=require('../launch-celebration-store.cjs');
const {publicTitles,freeAnswer}=require('../launch-celebration-api.cjs').__test;
const Receipt=require('../solo-question-receipt.cjs');
const {sql,gateway}=setup();
let transport=0,statements=0,returned=0;
const db=new D1Store('A',{gateway:U.wrapGateway(async batch=>{
 transport++;statements+=batch.length;const result=await gateway(batch);
 returned+=result.reduce((n,r)=>n+r.results.length,0);return result;
}),pollMs:5000});
const changes=()=>sql.prepare('SELECT total_changes() AS n').get().n;
const delta=(a,b,k)=>(b[k]||0)-(a[k]||0);
const results=[];
async function measure(name,feature,n,work){
 const start={transport,statements,returned,changes:changes()},before=U.snapshot().counters,times=[];
 for(let i=0;i<n;i++){const at=performance.now();await U.withUsage(feature,()=>work(i));times.push(performance.now()-at);}
 times.sort((a,b)=>a-b);
 const after=U.snapshot().counters,g0=before['gateway:all']||{},g1=after['gateway:all']||{};
 const missing=delta(g0,g1,'metadataMissing');
 results.push({name,feature,iterations:n,gatewayCalls:transport-start.transport,sqlStatements:statements-start.statements,sqliteReturnedRows:returned-start.returned,sqliteChangedRows:changes()-start.changes,cloudflareRowsRead:missing?null:delta(g0,g1,'rowsRead'),cloudflareRowsWritten:missing?null:delta(g0,g1,'rowsWritten'),missingMetadataStatements:missing,transactionAttempts:delta(before['transaction-attempt:'+feature]||{},after['transaction-attempt:'+feature]||{},'calls'),transactionRetries:delta(before['transaction-retry:'+feature]||{},after['transaction-retry:'+feature]||{},'retries'),meanMs:times.reduce((a,b)=>a+b,0)/n,p95Ms:times[Math.ceil(n*.95)-1]});
}
(async()=>{
 const draft=R.draft({startDate:'2027-01-01'}),now=draft.startAt+1000,env={LAUNCH_CELEBRATION_ENABLED:'1',NODE_ENV:'test'};
 await Store.configRef(db).set({...draft,publishedAt:now-2000});
 await db.doc('users/fixture').set({uid:'fixture',stats:{totalScore:0,gold:0}});
 await measure('first-status','launch-status',1,()=>Store.transact(db,'fixture','status',{},now,env));
 await measure('unchanged-status','launch-status',20,()=>Store.transact(db,'fixture','status',{},now,env));
 await measure('collection','launch-collection',20,()=>Store.transact(db,'fixture','collection',{},now,env));
 const ids=Array.from({length:50},(_,i)=>'fixture-'+i);
 await measure('title-batch-50','launch-profile',5,()=>publicTitles(db,ids));
 const unchanged=results.find(x=>x.name==='unchanged-status');
 assert.equal(unchanged.sqliteChangedRows,0,'unchanged status should not write');
 assert(unchanged.sqlStatements<=200,'optimized unchanged status does not reread 16 shards');
 assert(results.find(x=>x.name==='title-batch-50').sqlStatements<=50,'repeat title batch shares display cache');
 const prior=process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON;
 process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON=JSON.stringify({type:'service_account',project_id:'question-learning',private_key:'ISOLATED FIXTURE PRIVATE KEY',client_email:'fixture@example.invalid'});
 try{
  const q={q:'isolated arithmetic 2+3',correct:'5',wrong:['3','4','6'],subject:'數學',exp:'fixture only'};
  const input={proof:Receipt.issue('fixture',q,{}),question:q.q,options:['3','5','4','6'],choice:1,evidenceOnly:true},at=Date.now();
  await measure('signed-answer-first','analytics',1,()=>freeAnswer(db,'fixture',input,at,env));
  await measure('signed-answer-replay','analytics',20,()=>freeAnswer(db,'fixture',input,at,env));
  const evidence=await db.collection('playerAnalyticsEvents').where('uid','==','fixture').get();assert.equal(evidence.size,1);assert.equal(evidence.docs[0].data().correct,true);assert.equal(results.at(-1).sqliteChangedRows,0);
 }finally{if(prior===undefined)delete process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON;else process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON=prior;}
 console.log(JSON.stringify({schemaVersion:1,environment:'SQLite :memory:, real adapter and launch store, synthetic isolated fixture only',costStatus:'Cloudflare billed rows unavailable without actual Worker meta; null is unknown',workloadVersion:1,comparison:{phase1:{originalFourSql:860,originalFourGatewayCalls:93,originalFourSqliteChangedRows:8},phase2:{signedFirstSql:9,signedReplay20Sql:60,signedReplay20SqliteChangedRows:0},phase3:{dailyBuildSql:45,dailyReplaySql:9,qualityRebuildSql:44}},results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>sql.close());
