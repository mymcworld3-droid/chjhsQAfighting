'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../learning-mastery.cjs'),H=require('../learning-history.cjs'),A=require('../learning-daily-aggregation.cjs'),P=require('../analytics-privacy.cjs');
const {setup}=require('./helpers/d1-db.cjs');
const uid='fixture',day='2026-12-09',next='2026-12-10',now=Date.parse('2026-12-11T04:00:00Z'),opts={now,enabled:true,isolated:true};
const conceptId='math-plane-vector-dot-product',q=i=>M.hash(['question',i]),quality=i=>M.hash(['quality',i]);
function event(d,i,overrides={}){
 const at=new Date(Date.parse(d+'T01:00:00Z')+i*1000);
 return {uid,day:d,at,type:'verified_answer',authority:'server-settlement',correct:true,mode:'trial',learning:{version:1,subject:'數學',grade:'高中二年級',conceptId,conceptRegistryRevision:M.registryRevision,questionHash:q(i),qualityHash:quality(i),difficulty:'medium'},evidence:{assistance:'no-observed-hint'},...overrides};
}
const project=(id,e,v=1)=>M.project(id,v,e);
const write=(db,id,e)=>db.doc('playerAnalyticsEvents/'+id).set(e);
async function finish(db,d,clock=now){for(let i=0;i<22;i++){const r=await A.step(db,uid,d,{now:clock,enabled:true,pageSize:100});if(['complete','unchanged'].includes(r.status))return;}throw Error('aggregation incomplete');}
const near=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<tol, a+' != '+b);
test('equal-tailed posterior matches closed-form beta distributions and bounds',()=>{
 assert.equal(M.posterior(0,0).mean,null);
 const a=M.posterior(1,1);near(a.mean,2/3);near(a.interval[0],Math.sqrt(.025));near(a.interval[1],Math.sqrt(.975));
 const b=M.posterior(0,1);near(b.interval[0],1-Math.sqrt(.975));near(b.interval[1],1-Math.sqrt(.025));
 const c=M.posterior(10,10);near(c.interval[0],Math.pow(.025,1/11));near(c.interval[1],Math.pow(.975,1/11));
 const d=M.posterior(5000,10000);near(d.mean,.5);near(d.interval[0]+d.interval[1],1,1e-8);
 assert(d.interval[0]>.48&&d.interval[1]<.52);
 assert.equal(M.posterior(9,9).state,'insufficient');assert.equal(M.posterior(20,20).state,'strong-evidence');
 assert.equal(M.posterior(0,20).state,'needs-practice');assert.throws(()=>M.posterior(11,10));
});
test('first exposure crosses report dates, separates signed, repeats, assistance and difficulty',()=>{
 const old=event(day,1),r=event(next,1),h=event(next,2),u=event(next,3),hard=event(next,4),bad=event(next,5),missing=event(next,6),unknown=event(next,7);
 const rows=[project('a',old),project('b',r),project('c',{...h,evidence:{assistance:'observed-hint'}}),project('d',{...u,evidence:{assistance:'unknown'}}),project('e',{...hard,learning:{...hard.learning,difficulty:'hard'}}),project('f',bad),project('g',{...missing,learning:{...missing.learning,qualityHash:null}}),project('h',{...unknown,learning:{...unknown.learning,conceptId:'arbitrary'}})];
 const signed=event(day,8,{type:'verified_submission',authority:'signed-submission'});rows.push(project('signed',signed),project('after-signed',event(next,8)));
 const result=M.summarize(rows,{from:next,to:next,invalidHashes:new Set([quality(5)])});
 const medium=result.concepts.find(x=>x.difficulty==='medium'),advanced=result.concepts.find(x=>x.difficulty==='hard');
 assert.equal(medium.repeat.n,2);assert.equal(medium.first.n,2);assert.equal(medium.mastery.n,0);
 assert.equal(medium.assistance['observed-hint'].n,1);assert.equal(medium.assistance.unknown.n,1);
 assert.equal(advanced.mastery.n,1);assert.equal(result.excluded.confirmedInvalid,1);assert.equal(result.excluded.missingQuality,1);assert.equal(result.excluded.unknownConcept,1);
 assert.equal(result.firstDefinition,'first-observed-in-provided-history-not-lifetime-first');
 assert.doesNotMatch(JSON.stringify(result),new RegExp(q(1)));
});
test('canonical promotions, ambiguous order, missing identity, unresolved quality and curriculum revision are conservative',()=>{
 const e=event(day,1),signed={...e,type:'verified_submission',authority:'signed-submission',correct:false};
 const rows=[project('same',signed,1),project('same',e,2),project('same',e,2)];
 const other=event(day,2);rows.push(project('tie1',other),project('tie2',other));
 const m=event(day,3),b=event(day,4),v=event(day,5);
 rows.push(project('missing',{...m,learning:{...m.learning,questionHash:null}}),project('beta',{...b,learning:{...b.learning,qualityStatus:'beta-correction-unreconciled'}}),project('revision',{...v,learning:{...v.learning,conceptRegistryRevision:'stale'}}));
 const result=M.summarize(rows,{from:day,to:day});
 assert.equal(result.concepts[0].mastery.n,1);assert.equal(result.excluded.signed,0);assert.equal(result.excluded.ambiguousFirst,2);assert.equal(result.excluded.unknownQuestion,1);assert.equal(result.excluded.unresolved,1);assert.equal(result.excluded.unknownConcept,1);
 assert.throws(()=>M.summarize([...rows,project('same',{...e,correct:false},2)],{from:day,to:day}),/Conflicting/);
 assert.equal(M.project('client',1,{...e,type:'answer_completed'}),null);
 assert.equal(M.project('badtime',1,{...e,at:null}),null);
});
test('daily concept curves count unique first observed answers and keep low samples unclassified',()=>{
 const rows=Array.from({length:12},(_,i)=>project('id'+i,event(i<6?day:next,i)));
 const r=M.summarize(rows,{from:day,to:next}),g=r.concepts[0];
 assert.equal(g.mastery.n,12);assert.equal(g.daily[0].cumulative.n,6);assert.equal(g.daily[0].cumulative.state,'insufficient');assert.equal(g.daily[1].cumulative.n,12);
 assert.equal(g.mapping['registry-id'].n,12);
});
test('archive requires reconciled source, replays without writes, corrects historical quality and deletes with owner fence',async()=>{
 const {db,sql}=setup();try{
  await db.doc('users/'+uid).set({uid});await db.doc('users/other').set({uid:'other'});
  await write(db,'1',event(day,1));await write(db,'2',event(day,2));await write(db,'3',event(next,1));
  await write(db,'client',{...event(day,3),type:'answer_completed',privateText:'not collected'});
  await assert.rejects(H.stageDay(db,uid,day,{now,enabled:true}),/not enabled/);
  assert.equal((await H.stageDay(db,uid,day,opts)).status,'rebuild-required');
  await finish(db,day);assert.equal((await H.stageDay(db,uid,day,opts)).status,'staged');
  const archived=(await H.ref(db,uid,day).get()).data();assert.equal(archived.rows.length,2);assert.equal(archived.rejected,1);assert.equal(archived.deletionAuthorized,false);
  assert.doesNotMatch(JSON.stringify(archived),/privateText|not collected|questionText|email/);
  const changes=()=>sql.prepare('SELECT total_changes() n').get().n,before=changes();
  assert.equal((await H.stageDay(db,uid,day,opts)).status,'unchanged');assert.equal(changes(),before);
  let result=await H.profile(db,uid,{...opts,historyFrom:day,from:next,to:next});assert.equal(result.concepts[0].repeat.n,1);assert.equal(result.concepts[0].mastery.n,0);assert.equal(changes(),before);
  // Historical archive read is a candidate, explicitly opted in, not lifetime completeness.
  const later=Date.parse('2027-04-01T04:00:00Z');
  await assert.rejects(H.profile(db,uid,{...opts,now:later,historyFrom:day,from:day,to:day}),/explicit/);
  await db.doc('questionQualityQuestions/'+quality(1)).set({confirmed:true});
  result=await H.profile(db,uid,{...opts,now:later,historyFrom:day,from:day,to:day,includeArchived:true});
  assert.equal(result.excluded.confirmedInvalid,1);assert.equal(result.concepts[0].mastery.n,1);assert.deepEqual(result.archiveDays,[day]);
  await H.ref(db,'other',day).set({...archived,uid:'other'});
  let r;do{r=await P.purgeOwnerBatch(db,uid,{pageSize:1});}while(!r.complete);
  assert.equal((await H.ref(db,uid,day).get()).exists,false);assert.equal((await H.ref(db,'other',day).get()).exists,true);
  assert.equal((await H.profile(db,uid,{...opts,historyFrom:day,from:day,to:day})).status,'blocked');
  assert.equal((await H.stageDay(db,uid,day,opts)).status,'blocked');
 }finally{sql.close();}
});
test('live source supersedes stale staged snapshots and stage refuses stale daily fingerprint',async()=>{
 const {db,sql}=setup();try{
  await db.doc('users/'+uid).set({uid});await write(db,'1',event(day,1));await finish(db,day);await H.stageDay(db,uid,day,opts);
  await write(db,'1',{...event(day,1),correct:false});
  assert.equal((await H.stageDay(db,uid,day,opts)).status,'rebuild-required');
  const r=await H.profile(db,uid,{...opts,historyFrom:day,from:day,to:day});assert.equal(r.concepts[0].mastery.correct,0);
  await finish(db,day);await H.stageDay(db,uid,day,opts);assert.equal((await H.ref(db,uid,day).get()).data().rows[0].correct,false);
 }finally{sql.close();}
});
