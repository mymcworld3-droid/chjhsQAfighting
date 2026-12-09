'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('../realm-analytics.cjs'),R=require('../public/cultivation/quest-rules.js');
const now=Date.UTC(2026,11,9,4),day='2026-12-09',target='path-foundation',task=R.PATH[0].id;
const snapshot=(full=false,ready=false)=>({realmGate:{currentId:'path-qi-five',earned:full?20:5,next:{id:target,score:20,ready,missingTasks:ready?[]:[{id:task}]}},pathRows:[{id:task,locked:false,complete:ready,claimed:false}]});
test('realm observations are bounded daily, deduplicated, and keep original observed readiness',()=>{
 let row;const tx={set(ref,r){row=r;}},ctx={ref:'ref',uid:'a',now,old:null};
 assert.equal(A.record(tx,ctx,snapshot(true,true)),true);
 assert.equal(A.record(tx,{...ctx,old:row,now:now+1000},snapshot(true,true)),false);
 assert.equal(row.gates[target].readyAt,now);assert.equal(row.expireAt.getTime(),now+90*86400000);
 const old=row;A.record(tx,{...ctx,old,now:now+2000},{realmGate:{currentId:target,earned:20,next:null},pathRows:[]},{from:'path-qi-five',to:target});
 assert.equal(row.gates[target].promotedAt,now+2000);assert.equal(row.gates[target].readyAt,now);
 assert.equal(A.record(tx,null,snapshot()),false);
});
test('aggregate nested funnel uses prior observations, suppresses small cells and returns no owner identifiers',()=>{
 const events=[];
 for(let i=0;i<10;i++){
  const uid='private-owner-'+i,latest=A.projection(snapshot(true,i<5));
  events.push({uid,type:A.TYPE,day,observedAt:now,latest,gates:{[target]:{firstAt:now-7200000,fullAt:now-3600000,...(i<5?{readyAt:now-1800000,promotedAt:now}:{}),latest}}});
 }
 const d=A.report({events,from:day,to:day,now});assert.equal(d.full.rate,100);assert.equal(d.funnel[0].converted.rate,50);assert.equal(d.funnel[0].readyDelay.medianHours,.5);
 assert.equal(d.stagnation.medianHours,1);assert.equal(d.tasks[0].rate,50);
 assert.doesNotMatch(JSON.stringify(d),/private-owner/);
 assert.equal(A.report({events:events.slice(0,2),from:day,to:day,now}).full.rate,null);
 assert.equal(A.report({events,from:day,to:day,now,truncated:true}).funnel.length,0);
});
test('reminder input accepts only enumerated gate, task and action',()=>{
 assert.equal(A.reminderSpec({target,type:'ready',action:'exposure',uid:'forged'}).target,target);
 assert.equal(A.reminderSpec({target,type:'task',taskId:'free text',action:'exposure'}),null);
 assert.equal(A.reminderSpec({target,type:'ready',taskId:task,action:'exposure'}),null);
});
test('reminder transaction deduplicates and requires same owner observation and exposure before click',async()=>{
 const store=new Map(),ref=(c,id)=>c+'/'+id,db={collection:c=>({doc:id=>ref(c,id)}),runTransaction:async fn=>fn({
  get:async r=>({exists:store.has(r),data:()=>store.get(r)}),set:(r,v)=>store.set(r,v),update:(r,v)=>store.set(r,{...store.get(r),...v})
 })};
 const {fenceRef}=require('../analytics-privacy.cjs');
 const a={target,type:'ready',action:'exposure'},click={...a,action:'click'};
 const tx={get:async r=>({exists:store.has(r),data:()=>store.get(r)}),set:(r,v)=>store.set(r,v)};
 assert.equal((await A.reminder(db,'a',click,now)).accepted,false);
 const ctx=await A.prepare(tx,db,'a',now);A.record(tx,ctx,snapshot(true,true));
 assert.equal((await A.reminder(db,'b',a,now)).accepted,false);
 assert.equal((await A.reminder(db,'a',a,now)).accepted,true);
 assert.equal((await A.reminder(db,'a',a,now+100)).accepted,true);
 assert.equal((await A.reminder(db,'a',click,now+200)).accepted,true);
 assert.equal((await A.reminder(db,'a',click,now+300)).accepted,true);
 const events=[...store.values()].filter(e=>e.type===A.REMINDER);assert.equal(events.length,1);assert.equal(events[0].exposedAt,now);assert.equal(events[0].clickedAt,now+200);
 store.set(fenceRef(db,'a'),{blocked:true});
 assert.equal(await A.prepare(tx,db,'a',now),null);
 assert.equal((await A.reminder(db,'a',a,now)).accepted,false);
});
