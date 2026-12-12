#!/usr/bin/env node
'use strict';
// Actual SQL on the isolated SQLite fixture. No live player data.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {setup}=require('../tests/helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
const M=require('../learning-mastery.cjs'),H=require('../learning-history.cjs'),A=require('../learning-daily-aggregation.cjs');
const {sql,gateway}=setup();let calls=0,statements=0,returned=0;
const db=new D1Store('A',{gateway:async batch=>{calls++;statements+=batch.length;const r=await gateway(batch);returned+=r.reduce((s,x)=>s+x.results.length,0);return r;}});
const uid='isolated-fixture',now=Date.parse('2026-12-11T04:00:00Z'),day='2026-12-09',next='2026-12-10',opts={now,enabled:true,isolated:true},results=[];
const changes=()=>sql.prepare('SELECT total_changes() n').get().n;
async function measure(name,fn){const c=calls,s=statements,r=returned,w=changes(),at=performance.now();const result=await fn();results.push({name,gatewayCalls:calls-c,sqlStatements:statements-s,sqliteReturnedRows:returned-r,sqliteChangedRows:changes()-w,elapsedMs:performance.now()-at,cloudflareRowsRead:null,cloudflareRowsWritten:null});return result;}
async function finish(d){for(let i=0;i<10;i++){const r=await A.step(db,uid,d,{enabled:true,now,pageSize:50});if(['complete','unchanged'].includes(r.status))return;}throw Error('aggregation incomplete');}
const profile=()=>H.profile(db,uid,{...opts,historyFrom:day,from:day,to:next});
(async()=>{
 await db.doc('users/'+uid).set({uid});
 const batch=db.batch(),conceptId='math-plane-vector-dot-product';
 for(let i=0;i<120;i++){const d=i<60?day:next,k=i%90;batch.set(db.doc('playerAnalyticsEvents/fixture-'+i),{uid,day:d,at:new Date(Date.parse(d+'T01:00:00Z')+i*1000),type:'verified_answer',authority:'server-settlement',correct:i%3!==0,learning:{version:1,subject:'數學',grade:'高中二年級',conceptId,conceptRegistryRevision:M.registryRevision,questionHash:M.hash(['question',k]),qualityHash:M.hash(['quality',k]),difficulty:'medium'},evidence:{assistance:'no-observed-hint'}});}
 await batch.commit();
 let r=await measure('two-day-profile-120',profile);
 assert.equal(r.concepts[0].mastery.n,90);assert.equal(r.concepts[0].repeat.n,30);assert.equal(results.at(-1).sqliteChangedRows,0);
 await finish(day);await finish(next);
 await measure('stage-60-reconciled',()=>H.stageDay(db,uid,day,opts));
 await measure('replay-staged-60',()=>H.stageDay(db,uid,day,opts));assert.equal(results.at(-1).sqliteChangedRows,0);
 await db.doc('questionQualityQuestions/'+M.hash(['quality',1])).set({confirmed:true});
 r=await measure('corrected-profile-120',profile);assert.equal(r.concepts[0].mastery.n,89);assert.equal(r.excluded.confirmedInvalid,2);assert.equal(results.at(-1).sqliteChangedRows,0);
 console.log(JSON.stringify({workloadVersion:1,environment:'SQLite :memory: fixture; no actual student data or Cloudflare billing metadata',results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>sql.close());
