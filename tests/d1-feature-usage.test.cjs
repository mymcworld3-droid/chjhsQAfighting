'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const U=require('../d1-usage.cjs'),{ReadBatcher}=require('../d1-read-batcher.cjs');
const S=require('../system-analytics.cjs'),{EventEmitter}=require('node:events');
const read=(key)=>U.snapshot().counters[key]||{};
const delta=(a,b,k)=>(b[k]||0)-(a[k]||0);
test('route labels never retain user-controlled path segments',()=>{
 for(const [path,label] of [['/launch-celebration/status','launch-status'],['/launch-celebration/profile','launch-profile'],['/admin/player-analytics/learning','admin-analytics'],['/admin/d1-usage','admin-d1-usage'],['/learning/ability-coach','learning'],['/private-user','other-api']])assert.equal(U.classify(path),label);
 assert.equal(U.withUsage('private-user',U.currentFeature),'other-api');
 assert.doesNotMatch(JSON.stringify(U.snapshot()),/private-user/);
 const res=new EventEmitter();res.statusCode=200;
 const before=S.snapshot().api.find(x=>x.label==='launch-status')?.calls||0;
 S.middleware({path:'/launch-celebration/status'},res,()=>{});
 res.emit('finish');res.emit('close');
 assert.equal(S.snapshot().api.find(x=>x.label==='launch-status').calls,before+1);
});
test('coalesced statement attribution does not multiply physical rows or misattribute to first request',async()=>{
 const before=read('gateway:all'),a=read('gateway-feature:launch-status'),b=read('gateway-feature:admin-analytics'),shared=read('gateway-feature:shared-read');
 let requests=0;
 const gateway=U.wrapGateway(async statements=>{requests++;return statements.map((_,i)=>({success:true,meta:{rows_read:i+1,rows_written:0}}));});
 const batch=new ReadBatcher(gateway,{delayMs:1000});
 const q=n=>({sql:'SELECT ?',params:[n]});
 const reads=[U.withUsage('launch-status',()=>batch.read(q(1))),U.withUsage('admin-analytics',()=>batch.read(q(1))),U.withUsage('launch-status',()=>batch.read(q(2))),U.withUsage('admin-analytics',()=>batch.read(q(3))),U.withUsage('data',()=>batch.read(q(4),{active:()=>false}))];
 await batch.flush();await Promise.all(reads);
 assert.equal(requests,1);assert.equal(delta(before,read('gateway:all'),'statements'),3);
 assert.equal(delta(before,read('gateway:all'),'rowsRead'),6);
 assert.equal(delta(shared,read('gateway-feature:shared-read'),'rowsRead'),1);
 assert.equal(delta(a,read('gateway-feature:launch-status'),'rowsRead'),2);
 assert.equal(delta(b,read('gateway-feature:admin-analytics'),'rowsRead'),3);
});
test('unknown metadata and failures are not reported as measured zero cost',async()=>{
 const prior=read('gateway:all'),a=read('gateway-feature:analytics');
 await U.withUsage('analytics',()=>U.wrapGateway(async()=>[{success:true,meta:{rows_read:3}}])([{sql:'SELECT 1'}]));
 await assert.rejects(U.withUsage('analytics',()=>U.wrapGateway(async()=>{throw Error('private error');})([{sql:'SELECT 2'}])));
 const row=read('gateway:all'),after=read('gateway-feature:analytics');
 assert.equal(delta(prior,row,'metadataMissing'),2);assert.equal(delta(prior,row,'errors'),1);
 assert.equal(delta(a,after,'metadataMissing'),2);assert.equal(delta(a,after,'rowsRead'),3);
 assert.doesNotMatch(JSON.stringify(U.snapshot()),/private error|SELECT/);
});
test('real isolated store counts retries and labels background watches separately',async()=>{
 const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
 const {sql,gateway}=setup(),db=new D1Store('A',{gateway:U.wrapGateway(gateway),pollMs:15});
 try{
  const ref=db.doc('users/fixture');await ref.set({n:0});
  const a=read('transaction-attempt:analytics'),r=read('transaction-retry:analytics');let tries=0;
  await U.withUsage('analytics',()=>db.runTransaction(async tx=>{if(++tries===1)throw Object.assign(Error('conflict'),{code:'aborted'});tx.update(ref,{n:1});}));
  assert.equal(delta(a,read('transaction-attempt:analytics'),'calls'),2);
  assert.equal(delta(r,read('transaction-retry:analytics'),'retries'),1);
  const before=read('gateway-feature:d1-watch');
  await new Promise((resolve,reject)=>{let off;const timer=setTimeout(()=>{off?.();reject(Error('watch timeout'));},1000);off=U.withUsage('launch-status',()=>ref.onSnapshot(()=>{clearTimeout(timer);off();resolve();},reject));});
  assert(delta(before,read('gateway-feature:d1-watch'),'statements')>=1);
 }finally{sql.close();}
});

test('reserved research collections deny even generic admin access until authorized research APIs exist',()=>{
 const B=require('../d1-browser-api.cjs');
 const db={role:'A'};
 for(const root of ['learningEvidence','learningDaily','learningConceptState','learningFollowup','researchProjects','researchParticipants','researchAssessments','researchAggregates','researchExportAudit','analyticsOperationsDaily']){
   for(const admin of [false,true]){
     assert.equal(B.mayRead({role:'A',path:root+'/fixture',data:{uid:'fixture'},uid:'fixture',admin}),false);
     assert.throws(()=>B.buildTarget(db,{role:'A',kind:'doc',path:root+'/fixture'}),{status:403});
     assert.throws(()=>B.authorizeWrite({role:'A',path:root+'/fixture',context:{uid:'fixture',admin},operation:{type:'set'}}),{status:403});
   }
 }
});
