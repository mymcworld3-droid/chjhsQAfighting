'use strict';
// Isolated candidate. Caller supplies a UID only after server authentication.
// Never store request/response text, user prompts, options, answer or proof.
const {D1Store}=require('./d1-store.cjs'),{uidOk}=require('./player-engagement.cjs');
const E=require('./learning-evidence.cjs'),M=require('./learning-mastery.cjs'),P=require('./analytics-privacy.cjs'),L=require('./learning-analytics.cjs'),Receipt=require('./solo-question-receipt.cjs');
const DAY=86400000,types=['discussion-before-known-settlement','explanation-after-settlement','question-check'];
async function record(db,uid,input,{now=Date.now(),enabled=false,isolated=false,key}={}){
 if(enabled!==true||isolated!==true||process.env.NODE_ENV==='production')return {status:'disabled'};
 if(!(db instanceof D1Store)||db.role!=='A'||!uidOk(uid)||!Number.isSafeInteger(now))throw Error('Invalid helper evidence context');
 if(!input||input.completed!==true||input.interfaceIssue===true||!['discussion','check-question'].includes(input.intent))return {status:'ignored'};
 let q;try{q=Receipt.read(uid,{proof:input.proof,question:input.question,options:input.options},key);}catch(_){return {status:'unverified'};}
 if(!q||!E.fresh(q,now))return {status:'unverified'};
 return db.runTransaction(async tx=>{
  const [u,f,s]=await Promise.all([tx.get(db.doc('users/'+uid)),tx.get(P.fenceRef(db,uid)),tx.get(E.ref(db,uid,q))]);
  if(!E.allowed(u.data())||f.exists)return {status:'blocked'};
  const meta=L.metadata(q,u.data(),now),settled=s.data();
  if(!M.hashOk(meta?.questionHash)||!M.hashOk(meta?.qualityHash))return {status:'unverified'};
  // Do not trust client answered flag. Only known server settlement can
  // classify an explanation; legacy/signed-only cases remain discussion.
  const kind=input.intent==='check-question'?'question-check':settled?.type==='verified_answer'&&settled.authority==='server-settlement'?'explanation-after-settlement':'discussion-before-known-settlement';
  const receiptKey=M.hash(['learning-source-v1',E.ref(db,uid,q).id]);
  const id=M.hash(['learning-helper-v1',uid,receiptKey,kind]),ref=db.collection('playerAnalyticsEvents').doc(id),old=await tx.get(ref);
  if(old.exists)return {status:'unchanged'};
  tx.set(ref,{uid,day:M.dayOf(now),at:new Date(now),expireAt:new Date(now+90*DAY),type:'learning_helper',authority:'signed-helper-response',helperKind:kind,receiptKey,learning:{version:1,questionHash:meta.questionHash,qualityHash:meta.qualityHash}});
  return {status:'recorded',kind};
 });
}
function project(id,version,e){
 if(e?.type!=='learning_helper'||e.authority!=='signed-helper-response'||!types.includes(e.helperKind)||!M.hashOk(e.receiptKey)||!M.hashOk(e.learning?.questionHash)||!M.hashOk(e.learning?.qualityHash))return null;
 const at=e.at?.toMillis?.()??(e.at instanceof Date?e.at.getTime():NaN);
 if(!Number.isSafeInteger(at)||!M.validDay(e.day)||M.dayOf(at)!==e.day)return null;
 return {key:M.hash(['learning-helper-source-v1',id]),version,day:e.day,at,question:e.learning.questionHash,quality:e.learning.qualityHash,receiptKey:e.receiptKey,kind:e.helperKind};
}
module.exports={record,project};
