'use strict';
// Operational learning evidence only. Research consent/export is a later gate.
// A signed question authenticates the question and choice, NOT the legacy
// client-owned reward settlement or independent student effort.
const {createHash}=require('node:crypto');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const DAY=86400000;
const issued=(q,now)=>typeof q?.id==='string'&&/^solo-[A-Za-z0-9_-]{43}$/.test(q.id)&&Number.isSafeInteger(q.issuedAtMs)&&q.issuedAtMs>0&&q.issuedAtMs<=now;
const fresh=(q,now)=>issued(q,now)&&now-q.issuedAtMs<=7*DAY;
const ref=(db,uid,q)=>db.collection('playerAnalyticsEvents').doc(digest(['learning-evidence-v2','signed-solo',uid,q.id]));
const allowed=user=>!!user&&user.isAdmin!==true&&user.isTestAccount!==true;
function provenance(source,receipt,assistance='unknown'){
 return {schemaVersion:2,source,receiptHash:digest(['learning-receipt-v2',source,receipt]),assistance:['unknown','observed-hint','no-observed-hint','client-reported'].includes(assistance)?assistance:'unknown'};
}
async function prepareSigned(tx,db,uid,q,user,choice,now,{authority=false,mode='solo',assistance='unknown',analyticsAllowed}={}){
 if(!allowed(user)||!(authority?issued(q,now):fresh(q,now))||!Array.isArray(q.opts)||!Number.isInteger(choice)||choice<0||choice>=q.opts.length||!Number.isInteger(q.answerIndex)||q.answerIndex<0||q.answerIndex>=q.opts.length)return ()=>false;
 if(analyticsAllowed===false||analyticsAllowed===undefined&&!await require('./analytics-privacy.cjs').mayWriteOwnerAnalytics(tx,db,uid))return ()=>false;
 const target=ref(db,uid,q),old=await tx.get(target);
 if(old.exists&&(old.data()?.type==='verified_answer'||!authority))return ()=>false;
 const learning=require('./learning-analytics.cjs').metadata(q,user,now),at=new Date(now);
 const previous=old.data()?.at,priorMs=previous?.toMillis?.()??(previous instanceof Date?previous.getTime():NaN);
 const priorExposure=authority&&old.data()?.type==='verified_submission'&&Number.isSafeInteger(priorMs)&&priorMs>=q.issuedAtMs&&priorMs<=now?priorMs:null;
 return ()=>{
  tx.set(target,{uid,day:new Date(now+28800000).toISOString().slice(0,10),type:authority?'verified_answer':'verified_submission',mode,
    correct:choice===q.answerIndex,at,expireAt:new Date(now+90*DAY),...(learning?{learning}:{}),
    evidence:{...provenance('signed-solo',q.id,assistance),...(priorExposure!==null?{priorExposureAtMs:priorExposure}:{})},authority:authority?'server-settlement':'signed-submission'});
  return true;
 };
}
function betaMetadata(q,scope,user,now,hintCount){
 const part=scope.editor??scope.bundle?.parts?.find(p=>q.conceptIds.every(id=>p.selectedIds?.includes(id)));
 const L=require('./learning-analytics.cjs');
 const data=L.metadata({q:q.stem,subject:part?.selection?.subject,level:part?.selection?.grade,difficulty:q.difficulty<=2?'easy':q.difficulty===3?'medium':'hard'},user,now);
 return {...(data||{version:1}),betaEvidence:true,conceptIds:q.conceptIds.slice(0,100),questionId:q.questionId,questionRevision:q.revision,qualityStatus:'beta-correction-unreconciled',hintObserved:hintCount>0};
}
module.exports={issued,fresh,allowed,provenance,ref,prepareSigned,betaMetadata};
