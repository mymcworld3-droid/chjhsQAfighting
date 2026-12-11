'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Receipt=require('../solo-question-receipt.cjs'),E=require('../learning-evidence.cjs'),L=require('../learning-analytics.cjs');
const {setup}=require('./helpers/d1-db.cjs');
const {freeAnswer}=require('../launch-celebration-api.cjs').__test;
const {database}=require('./helpers/tactical-db.cjs'),B=require('../tactical-combat-api.cjs').__test;
const {fenceRef}=require('../analytics-privacy.cjs');
const account={type:'service_account',project_id:'question-learning',private_key:'ISOLATED FIXTURE PRIVATE KEY',client_email:'fixture@example.invalid'};
const key=Buffer.alloc(32,42),uid='u1',parsed={q:'隔離測試：2+3?',correct:'5',wrong:['3','4','6'],exp:'fixture only',subject:'數學'};
const payload=proof=>({question:parsed.q,options:['3','5','4','6'],proof,choice:1});
const rows=async db=>(await db.collection('playerAnalyticsEvents').get()).docs.map(x=>x.data());
test('signed receipt checks owner, stem, options, freshness, and never stores question text',()=>{
 const proof=Receipt.issue(uid,parsed,{difficulty:'hard'},key),input=payload(proof),q=Receipt.read(uid,input,key);
 assert(E.fresh(q,Date.now()));assert(!E.fresh(q,q.issuedAtMs+8*86400000));assert(!E.fresh({...q,issuedAtMs:undefined},Date.now()));
 assert.equal(Receipt.read('u2',input,key),null);assert.equal(Receipt.read(uid,{...input,question:'altered'},key),null);
 assert.equal(Receipt.read(uid,{...input,options:['1','5','4','6']},key),null);
});
test('actual isolated D1 solo API deduplicates concurrent/replayed submissions, excludes admin/deletion, and leaves rewards unchanged',async()=>{
 const prev=process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON;process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON=JSON.stringify(account);
 const {db,sql}=setup(),env={LAUNCH_CELEBRATION_ENABLED:'0',NODE_ENV:'test'};
 try{
  const user={uid,stats:{gold:17,totalScore:30,totalAnswered:0},profile:{educationLevel:'國中一年級'}};
  await db.doc('users/'+uid).set(user);
  const input={...payload(Receipt.issue(uid,parsed,{difficulty:'hard'})),evidenceOnly:true},now=Date.now();
  const r=await Promise.all([freeAnswer(db,uid,input,now,env),freeAnswer(db,uid,input,now,env)]);
  assert.equal(r.filter(x=>x.evidenceRecorded===true).length,1);assert(r.every(x=>!x.credited));
  await freeAnswer(db,uid,{...input,choice:0},now+1,env);
  let evidence=await rows(db);assert.equal(evidence.length,1);assert.equal(evidence[0].type,'verified_submission');assert.equal(evidence[0].correct,true);
  assert.equal(evidence[0].evidence.schemaVersion,2);assert.equal(evidence[0].evidence.assistance,'unknown');
  assert.doesNotMatch(JSON.stringify(evidence),/隔離測試|fixture only|example.invalid/);
  assert.deepEqual((await db.doc('users/'+uid).get()).data(),user);
  await freeAnswer(db,uid,{...input,bankId:'fake',drawId:'fabricated'},now+1,env);
  await freeAnswer(db,uid,{...input,question:'tampered'},now+1,env);
  await db.doc('users/admin').set({uid:'admin',isAdmin:true});await freeAnswer(db,'admin',{...payload(Receipt.issue('admin',parsed)),evidenceOnly:true},Date.now(),env);
  await fenceRef(db,uid).set({blocked:true,complete:true,version:1});await freeAnswer(db,uid,{...payload(Receipt.issue(uid,parsed)),evidenceOnly:true},Date.now(),env);
  assert.equal((await rows(db)).length,1);
 }finally{sql.close();if(prev===undefined)delete process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON;else process.env.FIREBASE_A_SERVICE_ACCOUNT_JSON=prev;}
});
test('shared solo proof becomes exactly one authoritative tactical answer, even after conflicting earlier submission',async()=>{
 const db=database(),room=await B.start(db,uid,{mode:'pve'}),proof=Receipt.issue(uid,parsed,{},key),input=payload(proof),q=Receipt.read(uid,input,key),now=Date.now();
 await db.runTransaction(async tx=>(await E.prepareSigned(tx,db,uid,q,db.records.get('users/'+uid),0,now))());
 const submit=()=>B.answer(db,uid,{roomId:room.id,turn:room.turn,questionId:q.id,choice:1,soloQuestion:input},Date.now(),(u,i)=>Receipt.read(u,i,key));
 const results=await Promise.all([submit(),submit()]);assert(results.every(x=>x.review.correct));
 const e=[...db.records].filter(([k])=>k.startsWith('playerAnalyticsEvents/')).map(([,v])=>v).filter(x=>['verified_answer','verified_submission'].includes(x.type));
 assert.equal(e.length,1);assert.equal(e[0].type,'verified_answer');assert.equal(e[0].correct,true);assert.equal(e[0].authority,'server-settlement');
 assert.equal([...db.records.keys()].filter(k=>k.startsWith('exam_logs/')).length,1);
 await db.runTransaction(async tx=>(await E.prepareSigned(tx,db,uid,q,db.records.get('users/'+uid),0,now+1))());
 const again=[...db.records.values()].filter(x=>x.type==='verified_answer');assert.equal(again.length,1);assert.equal(again[0].correct,true);
});
test('signed submissions remain separate; unresolved adaptive corrections never enter knowledge comparisons',()=>{
 const sample=(type,uid,correct,qualityStatus)=>({uid,type,correct,day:'2026-12-11',at:new Date(),learning:{version:1,subject:'數學',difficulty:'easy',questionHash:'q',qualityStatus}});
 const items=Array.from({length:5},(_,i)=>[sample('verified_answer','u'+i,true),sample('verified_submission','u'+i,false),sample('verified_answer','u'+i,false,'beta-correction-unreconciled')]).flat();
 const r=L.summarize(items);assert.equal(r.verified,10);assert.equal(r.covered.n,5);assert.equal(r.signedSubmissions,5);assert.equal(r.signedSubmissionAccuracy,0);assert.equal(r.covered.accuracy,100);
 assert.equal(L.summarize(items.slice(0,3)).signedSubmissions,null);
});
