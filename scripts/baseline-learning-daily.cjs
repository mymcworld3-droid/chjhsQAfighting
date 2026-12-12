#!/usr/bin/env node
'use strict';
// Isolated SQL measurement only; no credentials or production network.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {setup}=require('../tests/helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
const U=require('../d1-usage.cjs'),A=require('../learning-daily-aggregation.cjs');
const {sql,gateway}=setup();let calls=0,statements=0,returned=0;
const db=new D1Store('A',{gateway:U.wrapGateway(async batch=>{calls++;statements+=batch.length;const result=await gateway(batch);returned+=result.reduce((s,r)=>s+r.results.length,0);return result;})});
const uid='isolated-fixture',day='2026-12-10',now=Date.parse('2026-12-11T04:00:00Z'),hash='a'.repeat(64);
const opts={now,pageSize:50,enabled:true},results=[];
const changes=()=>sql.prepare('SELECT total_changes() n').get().n;
async function measure(name,fn){const c=calls,s=statements,r=returned,w=changes(),at=performance.now();await fn();results.push({name,gatewayCalls:calls-c,sqlStatements:statements-s,sqliteReturnedRows:returned-r,sqliteChangedRows:changes()-w,elapsedMs:performance.now()-at,cloudflareRowsRead:null,cloudflareRowsWritten:null});}
async function finish(){for(let i=0;i<10;i++){const r=await A.step(db,uid,day,opts);if(r.status==='complete'||r.status==='unchanged')return;}throw Error('aggregation did not finish');}
(async()=>{
 await db.doc('users/'+uid).set({uid});
 const batch=db.batch();
 for(let i=0;i<120;i++)batch.set(db.doc('playerAnalyticsEvents/fixture-'+String(i).padStart(3,'0')),{uid,day,type:'verified_answer',authority:'server-settlement',correct:i%3!==0,mode:'trial',learning:{version:1,qualityHash:hash,difficulty:'medium'}});
 await batch.commit();
 await measure('raw-owner-day-120',async()=>{const raw=await db.collection('playerAnalyticsEvents').where('uid','==',uid).where('day','==',day).get();assert.equal(raw.size,120);assert.equal(raw.docs.filter(d=>d.data().correct).length,80);});
 await measure('daily-checkpoint-build-120',finish);
 const row=(await A.ref(db,uid,day).get()).data();assert.equal(row.status,'complete');assert.equal(row.counters.settled.observed,120);assert.equal(row.counters.settled.correct,80);
 await measure('unchanged-replay',finish);assert.equal(results.at(-1).sqliteChangedRows,0);
 await measure('read-materialized-fixture-only',async()=>{const r=(await A.ref(db,uid,day).get()).data();assert.equal(r.counters.settled.observed,120);});
 await db.doc('questionQualityQuestions/'+hash).set({confirmed:true});
 await measure('quality-rebuild-120',finish);
 const revised=(await A.ref(db,uid,day).get()).data();assert.equal(revised.counters.settled.confirmedInvalid,120);assert.equal(revised.counters.settled.notFlagged,0);
 console.log(JSON.stringify({workloadVersion:1,environment:'SQLite :memory: fixture, no Cloudflare metadata',note:'Direct materialized read is a fixture measurement, not a production report API or freshness validation. Build and rebuild costs included separately.',results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>sql.close());
