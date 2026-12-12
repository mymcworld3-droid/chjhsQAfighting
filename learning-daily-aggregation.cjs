'use strict';
// Stage 3 isolated candidate. No HTTP route, scheduler or production activation.
// Checkpoints and counters share one owner/day document, not one extra row per answer.
// Owner/day scope fingerprints include relevant quality flags and source versions.
// Unrelated writes do not restart the checkpoint; a changed relevant row does.
const {createHash}=require('node:crypto');
const {D1Store}=require('./d1-store.cjs');
const {uidOk,dayOf,shift}=require('./player-engagement.cjs');
const {fenceRef}=require('./analytics-privacy.cjs');
const U=require('./d1-usage.cjs');
const SOURCE='playerAnalyticsEvents',DEST='learningDaily';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const hashOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const modes=['solo','raid','duel','meditation','trial','weaponDungeon','dungeon','sparring','tower','immortal','enlightenment','adaptive-beta','other'];
const difficulties=['easy','medium','hard','unknown'];
const hints=['observed-hint','no-observed-hint','client-reported','unknown'];
const blank=()=>({observed:0,correct:0,notFlagged:0,notFlaggedCorrect:0,confirmedInvalid:0,unresolved:0,missingQuality:0,unknownMetadata:0,
  difficulty:Object.fromEntries(difficulties.map(k=>[k,{n:0,correct:0}])),
  mode:Object.fromEntries(modes.map(k=>[k,{n:0,correct:0}])),assistance:Object.fromEntries(hints.map(k=>[k,0]))});
const empty=()=>({settled:blank(),signed:blank(),ignored:0,malformed:0});
const ref=(db,uid,day)=>db.collection(DEST).doc(digest(['learning-daily-v1',uid,day]));
function count(counters,e,flagged){
 if(!['verified_answer','verified_submission'].includes(e.type)){counters.ignored++;return;}
 if(typeof e.correct!=='boolean'||(e.type==='verified_answer'&&e.authority&&e.authority!=='server-settlement')||
   (e.type==='verified_submission'&&e.authority!=='signed-submission')){counters.malformed++;return;}
 const r=e.type==='verified_answer'?counters.settled:counters.signed;
 r.observed++;r.correct+=Number(e.correct);
 const l=e.learning;
 if(l?.version!==1)r.unknownMetadata++;
 if(flagged){r.confirmedInvalid++;return;}
 if(l?.qualityStatus==='beta-correction-unreconciled'){r.unresolved++;return;}
 if(!hashOk(l?.qualityHash)){r.missingQuality++;return;}
 // Not flagged is not the same as reviewed and valid.
 r.notFlagged++;r.notFlaggedCorrect+=Number(e.correct);
 const difficulty=difficulties.includes(l.difficulty)?l.difficulty:'unknown',mode=modes.includes(e.mode)?e.mode:'other';
 const assistance=hints.includes(e.evidence?.assistance)?e.evidence.assistance:'unknown';
 for(const group of [r.difficulty[difficulty],r.mode[mode]]){group.n++;group.correct+=Number(e.correct);}
 r.assistance[assistance]++;
}
function validate(db,uid,day,now,pageSize){
 if(!(db instanceof D1Store)||db.role!=='A')throw Error('D1 A required');
 if(!uidOk(uid)||!dayOk(day)||!Number.isSafeInteger(now)||now<0||day>=dayOf(now)||day<shift(dayOf(now),-89))throw Error('Closed day within the unexpired 89-day window required');
 if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw Error('Invalid page size');
}
async function step(db,uid,day,{now=Date.now(),pageSize=50,enabled=false}={}){
 if(enabled!==true)throw Error('Daily aggregation is not enabled');
 validate(db,uid,day,now,pageSize);
 return U.withUsage('learning',()=>db.runTransaction(async tx=>{
  const target=ref(db,uid,day);
  const [user,fence,stored]=await Promise.all([tx.get(db.doc('users/'+uid)),tx.get(fenceRef(db,uid)),tx.get(target)]);
  if(!user.exists||fence.exists||user.data()?.isAdmin===true||user.data()?.isTestAccount===true)return {status:'blocked'};
  const prior=stored.data();
  if(prior&&(prior.uid!==uid||prior.day!==day||prior.schemaVersion!==1))throw Error('Daily checkpoint identity/version mismatch');
  const scope=await tx.getLearningDayScope(uid,day),fingerprint=digest(scope);
  const same=prior?.fingerprint===fingerprint;
  if(same&&prior.status==='complete'){await tx.assertReadVersions();return {status:'unchanged',scanned:prior.scanned};}
  const start=same?prior.scanned:0;
  if(!Number.isSafeInteger(start)||start<0||start>scope.length)throw Error('Invalid daily checkpoint');
  const part=scope.slice(start,start+pageSize);
  const docs=await tx.getLearningDayPage(part.map(([id])=>id));
  const counters=same?structuredClone(prior.counters):empty();
  for(let i=0;i<docs.length;i++){
    const d=docs[i],[id,version,flagged]=part[i];
    if(!d?.exists||d.version!==version)throw Object.assign(Error('Learning source changed'),{code:'aborted'});
    const e=d.data();
    if(e.uid!==uid||e.day!==day)throw Error('Daily source owner/day mismatch');
    count(counters,e,flagged===1);
  }
  const scanned=start+part.length,status=scanned===scope.length?'complete':'pending',cursor=part.at(-1)?.[0]||(same?prior.cursor:null)||null;
  tx.set(target,{schemaVersion:1,uid,day,status,cursor,fingerprint,scanned,counters,coverage:'observed-retained-source-only',updatedAt:new Date(now)});
  return {status,scanned,restarted:!!prior&&!same};
 }));
}
// A readiness check is not an archive and never authorizes expiry. A durable
// archive with correction provenance and an approved retention policy is
// deliberately a separate release gate; the current summary alone is insufficient.
async function verifyForArchive(db,uid,day,{now=Date.now(),enabled=false}={}){
 if(enabled!==true)throw Error('Archive verification is not enabled');
 validate(db,uid,day,now,50);
 return U.withUsage('learning',()=>db.runTransaction(async tx=>{
  const [user,fence,row]=await Promise.all([tx.get(db.doc('users/'+uid)),tx.get(fenceRef(db,uid)),tx.get(ref(db,uid,day))]);
  if(!user.exists||fence.exists||user.data()?.isAdmin===true||user.data()?.isTestAccount===true)return {status:'blocked',deletionAuthorized:false};
  const prior=row.data(),scope=await tx.getLearningDayScope(uid,day);
  const current=prior?.uid===uid&&prior?.day===day&&prior?.status==='complete'&&prior.fingerprint===digest(scope)&&prior.scanned===scope.length;
  await tx.assertReadVersions();
  return {status:current?'reconciled-not-archived':'rebuild-required',deletionAuthorized:false};
 }));
}
// Policy proposal only. No deletion routine or change to the existing 90-day TTL.
// Research consent cannot be inferred from normal use or administrator status.
const RETENTION=Object.freeze({operationDays:7,errorDays:14,operationalAggregateDays:180,answerDays:90,dailyDays:365});
function retentionDecision(kind,{ageDays,approved=false,sourceReconciled=false,authorizedResearch=false}={}){
 if(!Number.isFinite(ageDays)||ageDays<0)return 'hold-unknown';
 if(['authority','fence','research'].includes(kind)||authorizedResearch)return 'hold-protected';
 const limit=RETENTION[kind+'Days'];
 if(!Number.isFinite(limit)||ageDays<limit)return 'retain';
 if(!approved||!sourceReconciled)return 'hold-unverified';
 return 'eligible-for-review'; // Never permission to execute a delete.
}
module.exports={step,ref,verifyForArchive,RETENTION,retentionDecision};
