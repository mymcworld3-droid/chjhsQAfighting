'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../learning-mastery.cjs'),F=require('../learning-followup.cjs'),H=require('../learning-history.cjs'),Helper=require('../learning-helper-evidence.cjs'),E=require('../learning-evidence.cjs'),R=require('../solo-question-receipt.cjs'),A=require('../learning-daily-aggregation.cjs'),P=require('../analytics-privacy.cjs');
const {setup}=require('./helpers/d1-db.cjs');
const uid='fixture',conceptId='math-plane-vector-dot-product',start='2026-10-01',end='2026-11-03',now=Date.parse('2026-11-04T04:00:00Z'),opts={now,enabled:true,isolated:true};
const hash=i=>M.hash(['question',i]),quality=i=>M.hash(['quality',i]);
function event(day,i,{correct=true,second=1,assistance='no-observed-hint',difficulty='medium',strategy,subject='數學'}={}){
 return {uid,day,at:new Date(Date.parse(day+'T01:00:00Z')+second*1000),type:'verified_answer',authority:'server-settlement',correct,learning:{version:1,subject,grade:'高中二年級',conceptId,conceptRegistryRevision:M.registryRevision,questionHash:hash(i),qualityHash:quality(i),difficulty,...(strategy?{strategy}:{})},evidence:{assistance}};
}
const row=(id,day,i,options)=>M.project(id,1,event(day,i,options));
function marker(a,day,second=2){return {key:M.hash(['helper',a.key]),version:1,day,at:Date.parse(day+'T01:00:00Z')+second*1000,question:a.question,quality:a.quality,receiptKey:a.key,kind:'explanation-after-settlement'};}
test('original correction, new transfer, missing exact-day retention, pending and adaptive strategy stay distinct',()=>{
 const a=row('a',start,1,{correct:false}),same=row('same','2026-10-02',1),fresh=row('fresh','2026-10-03',2,{strategy:{policyVersion:2,role:'reinforce',targetDifficulty:'medium'}}),one=row('one','2026-10-04',3),late=row('late','2026-10-11',4),thirty=row('thirty','2026-11-02',5,{correct:false}),hint=row('hint','2026-10-10',6,{assistance:'observed-hint'});
 const rows=[a,same,fresh,one,late,thirty,hint];
 const r=F.summarize(rows,{helpers:[marker(a,start)],from:start,to:end});
 assert.equal(r.anchors,1);assert.equal(r.original.correct,1);assert.equal(r.transfer.correct,1);
 assert.equal(r.transferByHelp['observed-explanation'].n,1);assert.equal(r.transferByHelp['helper-exposure-unknown'].n,0);
 assert.deepEqual(r.retention[1],{due:1,completed:1,correct:1,missing:0,pending:0,completion:1,accuracy:1});
 assert.equal(r.retention[7].missing,1);assert.equal(r.retention[7].accuracy,null);
 assert.equal(r.retention[30].completed,1);assert.equal(r.retention[30].accuracy,0);
 assert.equal(r.strategy[0].targetMatchRate,1);assert.equal(r.causal,false);
 const earlier=F.summarize(rows.filter(x=>x.day<='2026-10-04'),{from:start,to:'2026-10-04'});
 assert.equal(earlier.retention[30].pending,1);assert.equal(earlier.retention[30].completion,null);
 assert.equal(earlier.transferByHelp['helper-exposure-unknown'].n,1);
 const invalid=F.summarize(rows,{from:start,to:end,invalidHashes:new Set([quality(1)])});assert.equal(invalid.original.n,0);
});
test('promoted earlier exposure and helper before answer do not become first unseen items',()=>{
 const a=row('a',start,1,{correct:false}),b=row('b','2026-10-02',2),c=row('c','2026-10-03',3);
 b.exposedAt=a.at+100;
 const h={...marker(c,c.day,0),kind:'discussion-before-known-settlement'};
 const r=F.summarize([a,b,c],{from:start,to:end,helpers:[h]});assert.equal(r.transfer.n,0);
 const m=M.summarize([a,b,c],{from:start,to:end,helperExposures:[h]});assert.equal(m.concepts[0].mastery.n,1);assert.equal(m.mappingCoverage.reviewed,3);
});
test('signed helper marker is owner bound, deduplicated, private and linked only to known settlement',async()=>{
 const {db,sql}=setup(),key=Buffer.alloc(32,18),parsed={q:'fixture private stem',correct:'1',wrong:['2','3','4'],exp:'private explanation',subject:'數學'};
 try{
  const user={uid,profile:{educationLevel:'高中二年級'}};await db.doc('users/'+uid).set(user);await db.doc('users/other').set({uid:'other'});
  const proof=R.issue(uid,parsed,{difficulty:'medium'},key),input={proof,question:parsed.q,options:['1','2','3','4'],completed:true,intent:'discussion',message:'private dialogue'};
  const q=R.read(uid,input,key),clock=q.issuedAtMs+1000,o={now:clock,enabled:true,isolated:true,key};
  assert.equal((await Helper.record(db,uid,input,{...o,enabled:false})).status,'disabled');
  assert.equal((await Helper.record(db,'other',input,o)).status,'unverified');
  assert.equal((await Helper.record(db,uid,{...input,question:'changed'},o)).status,'unverified');
  assert.equal((await Helper.record(db,uid,{...input,interfaceIssue:true},o)).status,'ignored');
  const both=await Promise.all([Helper.record(db,uid,input,o),Helper.record(db,uid,input,o)]);
  assert.equal(both.filter(x=>x.status==='recorded').length,1);
  await db.runTransaction(async tx=>(await E.prepareSigned(tx,db,uid,q,user,1,clock+1))());
  await db.runTransaction(async tx=>(await E.prepareSigned(tx,db,uid,q,user,1,clock+2,{authority:true}))());
  assert.equal((await E.ref(db,uid,q).get()).data().evidence.priorExposureAtMs,clock+1);
  assert.equal((await Helper.record(db,uid,input,{...o,now:clock+3})).kind,'explanation-after-settlement');
  const rows=(await db.collection('playerAnalyticsEvents').get()).docs.map(d=>d.data());
  assert.equal(rows.length,3);assert.doesNotMatch(JSON.stringify(rows),/fixture private stem|private explanation|private dialogue/);
  const changes=()=>sql.prepare('SELECT total_changes() n').get().n,before=changes();
  assert.equal((await Helper.record(db,uid,input,{...o,now:clock+4})).status,'unchanged');assert.equal(changes(),before);
  let cleanup;do{cleanup=await P.purgeOwnerBatch(db,uid,{pageSize:1});}while(!cleanup.complete);
  assert.equal((await db.collection('playerAnalyticsEvents').get()).size,0);
  assert.equal((await Helper.record(db,uid,input,{...o,now:clock+5})).status,'blocked');
 }finally{sql.close();}
});
test('read-only profile shares query with mastery, archives markers and rechecks historical quality',async()=>{
 const {db,sql}=setup();try{
  await db.doc('users/'+uid).set({uid});
  const a=event(start,1,{correct:false}),b=event('2026-10-03',2),h=marker(M.project('a',1,a),start);
  await db.doc('playerAnalyticsEvents/a').set(a);await db.doc('playerAnalyticsEvents/b').set(b);
  await db.doc('playerAnalyticsEvents/helper').set({uid,type:'learning_helper',authority:'signed-helper-response',day:start,at:new Date(h.at),receiptKey:h.receiptKey,helperKind:h.kind,learning:{questionHash:h.question,qualityHash:h.quality}});
  const changes=()=>sql.prepare('SELECT total_changes() n').get().n,before=changes();
  const p=await H.profile(db,uid,{...opts,historyFrom:start,from:start,to:end,followup:true});assert.equal(p.followup.transferByHelp['observed-explanation'].n,1);assert.equal(changes(),before);
  assert.equal((await A.step(db,uid,start,{enabled:true,now})).status,'complete');
  assert.equal((await H.stageDay(db,uid,start,opts)).helperCount,1);
  const snapshot=(await H.ref(db,uid,start).get()).data();assert.equal(snapshot.projectionVersion,2);assert.equal(snapshot.sourceCount,2);
  await db.doc('questionQualityQuestions/'+quality(1)).set({confirmed:true});
  const r=await H.profile(db,uid,{...opts,historyFrom:start,from:start,to:end,followup:true});assert.equal(r.followup.anchors,0);assert.equal(r.followup.helperUse.excludedInvalid,1);
  let cleanup;do{cleanup=await P.purgeOwnerBatch(db,uid,{pageSize:1});}while(!cleanup.complete);
  assert.equal((await H.ref(db,uid,start).get()).exists,false);assert.equal((await H.profile(db,uid,{...opts,historyFrom:start,from:start,to:end,followup:true})).status,'blocked');
 }finally{sql.close();}
});
