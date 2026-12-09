'use strict';
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const A=require('../realm-analytics.cjs'),R=require('../public/cultivation/quest-rules.js'),G=require('../public/cultivation/realm-guidance.js');
if(!global.gc)throw Error('run with --expose-gc');
const now=Date.UTC(2026,11,9,8),day='2026-12-09',g=R.PATH_REALMS[1];
const snapshot={realmGate:{currentId:R.PATH_REALMS[0].id,earned:20,reserve:1,next:{id:g.id,score:20,ready:false,missingTasks:[{id:R.PATH[0].id}]}},pathRows:R.PATH.map(q=>({...q,locked:false,complete:false,claimed:false}))};
const p=A.projection(snapshot),events=Array.from({length:5000},(_,i)=>({uid:'isolated-fixture-'+i,type:A.TYPE,day,observedAt:now,latest:p,gates:{[g.id]:{firstAt:now-3600000,fullAt:now-3600000}}}));
const run=()=>A.report({events,from:day,to:day,now});
for(let i=0;i<5;i++)run();global.gc();const initial=process.memoryUsage(),samples=[];
for(let i=0;i<30;i++){const start=performance.now();const d=run();assert.equal(d.observed,5000);assert.equal(d.tasks.length,26);samples.push(performance.now()-start);}
global.gc();const after=process.memoryUsage(),sorted=samples.sort((a,b)=>a-b);
const result={fixtureRows:events.length,iterations:samples.length,p50Ms:sorted[14],p95Ms:sorted[28],heapDeltaBytes:after.heapUsed-initial.heapUsed,rssDeltaBytes:after.rss-initial.rss};
console.log('REALM_SYNTHETIC_PERF '+JSON.stringify(result));
assert.ok(result.p95Ms<1000,'isolated projection p95 under 1s (not production SLA)');assert.ok(result.heapDeltaBytes<16*1024*1024,'post-GC retained heap growth below 16 MiB');
const ledger=G.ledger(),s=G.select(snapshot,{uid:'fixture',owner:'fixture',fresh:true});
for(let i=0;i<10000;i++)ledger.update('fixture',s,s);
assert.ok(ledger.peek('fixture',s,true));
