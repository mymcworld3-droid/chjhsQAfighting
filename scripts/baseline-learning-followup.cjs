#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {setup}=require('../tests/helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
const H=require('../learning-history.cjs'),M=require('../learning-mastery.cjs');
const {sql,gateway}=setup();let calls=0,statements=0,returned=0;
const db=new D1Store('A',{gateway:async batch=>{calls++;statements+=batch.length;const r=await gateway(batch);returned+=r.reduce((s,x)=>s+x.results.length,0);return r;}});
const uid='isolated-followup',from='2026-10-01',to='2026-11-03',now=Date.parse('2026-11-04T04:00:00Z'),results=[];
const changes=()=>sql.prepare('SELECT total_changes() n').get().n;
async function measure(name,fn){const c=calls,s=statements,r=returned,w=changes(),at=performance.now();const v=await fn();results.push({name,gatewayCalls:calls-c,sqlStatements:statements-s,sqliteReturnedRows:returned-r,sqliteChangedRows:changes()-w,elapsedMs:performance.now()-at,cloudflareRowsRead:null,cloudflareRowsWritten:null});return v;}
const opts={enabled:true,isolated:true,historyFrom:from,from,to,now};
(async()=>{
 await db.doc('users/'+uid).set({uid});
 const batch=db.batch(),conceptId='math-plane-vector-dot-product',days=['2026-10-01','2026-10-02','2026-10-03','2026-10-04','2026-10-10','2026-11-02'];
 for(let i=0;i<120;i++){const d=days[Math.floor(i/20)],k=i===20?0:i;
  batch.set(db.doc('playerAnalyticsEvents/fixture-'+i),{uid,day:d,at:new Date(Date.parse(d+'T01:00:00Z')+i*1000),type:'verified_answer',authority:'server-settlement',correct:i!==0,learning:{version:1,subject:'數學',grade:'高中二年級',conceptId,conceptRegistryRevision:M.registryRevision,questionHash:M.hash(['q',k]),qualityHash:M.hash(['quality',k]),difficulty:'medium'},evidence:{assistance:'no-observed-hint'}});}
 await batch.commit();
 const r=await measure('mastery-120',()=>H.profile(db,uid,opts));assert.equal(r.concepts[0].mastery.n,119);
 const f=await measure('same-profile-plus-followup-120',()=>H.profile(db,uid,{...opts,followup:true}));assert.equal(f.followup.anchors,1);assert.equal(f.followup.original.correct,1);assert.equal(f.followup.transfer.correct,1);
 assert.equal(results[0].sqlStatements,results[1].sqlStatements);assert(results.every(x=>x.sqliteChangedRows===0));
 console.log(JSON.stringify({workloadVersion:1,environment:'SQLite :memory: synthetic isolated fixture, not student evidence',results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>sql.close());
