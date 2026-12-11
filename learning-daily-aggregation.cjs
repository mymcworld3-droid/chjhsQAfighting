'use strict';
// Stage 3 isolated candidate. No HTTP route, scheduler or production activation.
// Checkpoints and counters share one owner/day document, not one extra row per answer.
// A whole-collection revision fence is deliberately conservative: any source or
// quality write invalidates an in-progress snapshot. High churn may require retries.
const {createHash}=require('node:crypto');
const {D1Store}=require('./d1-store.cjs');
const {uidOk,dayOf,shift}=require('./player-engagement.cjs');
const {fenceRef}=require('./analytics-privacy.cjs');
const U=require('./d1-usage.cjs');
const SOURCE='playerAnalyticsEvents',QUALITY='questionQualityQuestions',DEST='learningDaily';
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
  const query=db.collection(SOURCE).where('uid','==',uid).where('day','==',day).orderBy('__name__').limit(pageSize);
  // Read source and quality collection revisions inside the transaction;
  // Transaction.commit CAS checks both against concurrent changes.
  let page=await tx.get(prior?.cursor?query.startAfter(prior.cursor):query);
  await tx.get(db.collection(QUALITY).where('confirmed','==',true).limit(1));
  const sourceVersion=tx.collections.get(SOURCE),qualityVersion=tx.collections.get(QUALITY);
  if(!Number.isSafeInteger(sourceVersion)||!Number.isSafeInteger(qualityVersion))throw Error('Revision fence unavailable');
  const same=prior?.sourceVersion===sourceVersion&&prior?.qualityVersion===qualityVersion;
  if(same&&prior.status==='complete'){await tx.assertReadVersions();return {status:'unchanged',scanned:prior.scanned};}
  if(!same&&prior?.cursor)page=await tx.get(query);
  const counters=same?structuredClone(prior.counters):empty();
  const hashes=[...new Set(page.docs.map(d=>d.data()).filter(e=>['verified_answer','verified_submission'].includes(e.type)).map(e=>e.learning?.qualityHash).filter(hashOk))];
  const quality=await Promise.all(hashes.map(h=>tx.get(db.collection(QUALITY).doc(h))));
  const flagged=new Set(quality.filter(d=>d.data()?.confirmed===true).map(d=>d.id));
  for(const d of page.docs){const e=d.data();if(e.uid!==uid||e.day!==day)throw Error('Daily source owner/day mismatch');count(counters,e,flagged.has(e.learning?.qualityHash));}
  const scanned=(same?prior.scanned:0)+page.size;
  const status=page.size<pageSize?'complete':'pending',cursor=page.docs.at(-1)?.id||(same?prior.cursor:null)||null;
  tx.set(target,{schemaVersion:1,uid,day,status,cursor,sourceVersion,qualityVersion,scanned,counters,coverage:'observed-retained-source-only',updatedAt:new Date(now)});
  return {status,scanned,restarted:!!prior&&!same};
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
module.exports={step,ref,RETENTION,retentionDecision};
