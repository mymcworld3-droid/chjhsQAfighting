'use strict';
// Internal isolation candidate only. No route or scheduler calls this module.
// Archive writes explicitly disabled in production. An approved research
// retention policy and a separately authorized deployment remain required.
const {D1Store}=require('./d1-store.cjs'),{uidOk,shift}=require('./player-engagement.cjs');
const {fenceRef}=require('./analytics-privacy.cjs'),Daily=require('./learning-daily-aggregation.cjs');
const M=require('./learning-mastery.cjs'),U=require('./d1-usage.cjs'),Helper=require('./learning-helper-evidence.cjs'),Followup=require('./learning-followup.cjs');
const ARCHIVE='learningEvidence',SOURCE='playerAnalyticsEvents',QUALITY='questionQualityQuestions';
const ref=(db,uid,day)=>db.collection(ARCHIVE).doc(M.hash(['learning-archive-v1',uid,day]));
function check(db,uid,{enabled,isolated,now}){
 if(enabled!==true||isolated!==true||process.env.NODE_ENV==='production')throw Error('Isolated learning history is not enabled');
 if(!(db instanceof D1Store)||db.role!=='A'||!uidOk(uid)||!Number.isSafeInteger(now)||now<0)throw Error('Invalid internal learning history');
}
const blocked=(user,fence)=>!user.exists||fence.exists||user.data()?.isAdmin===true||user.data()?.isTestAccount===true;
async function stageDay(db,uid,day,{enabled=false,isolated=false,now=Date.now()}={}){
 check(db,uid,{enabled,isolated,now});
 if(!M.validDay(day)||day>=M.dayOf(now)||day<shift(M.dayOf(now),-89))throw Error('Closed retained day required');
 return U.withUsage('learning',()=>db.runTransaction(async tx=>{
  const target=ref(db,uid,day);
  const [user,fence,summary,old]=await Promise.all([tx.get(db.doc('users/'+uid)),tx.get(fenceRef(db,uid)),tx.get(Daily.ref(db,uid,day)),tx.get(target)]);
  if(blocked(user,fence))return {status:'blocked',deletionAuthorized:false};
  const scope=await tx.getLearningDayScope(uid,day),fingerprint=M.hash(scope),s=summary.data();
  if(s?.status!=='complete'||s.uid!==uid||s.day!==day||s.fingerprint!==fingerprint||s.scanned!==scope.length)return {status:'rebuild-required',deletionAuthorized:false};
  const prior=old.data();
  if(prior&&(prior.uid!==uid||prior.day!==day||prior.schemaVersion!==1))throw Error('Archive owner mismatch');
  if(prior?.fingerprint===fingerprint&&prior.registryRevision===M.registryRevision&&prior.projectionVersion===2){await tx.assertReadVersions();return {status:'unchanged',deletionAuthorized:false};}
  const rows=[],helpers=[];let rejected=0;
  for(let i=0;i<scope.length;i+=100){
   const part=scope.slice(i,i+100),docs=await tx.getLearningDayPage(part.map(x=>x[0]));
   for(let j=0;j<docs.length;j++){
    const d=docs[j],[id,version]=part[j];if(!d?.exists||d.version!==version)throw Object.assign(Error('Learning source changed'),{code:'aborted'});
    const e=d.data();if(e.uid!==uid||e.day!==day)throw Error('Archive source owner mismatch');
    const p=M.project(id,version,e),h=Helper.project(id,version,e);if(p)rows.push(p);else if(h)helpers.push(h);else rejected++;
   }
  }
  // Store only the fields needed for exposure/difficulty/quality correction.
  // No answer choices, raw question, dialogue, or separate per-answer writes.
  const data={uid,day,schemaVersion:1,projectionVersion:2,registryRevision:M.registryRevision,fingerprint,sourceCount:scope.length,rejected,rows,helpers,archivedAt:new Date(now),coverage:'observed-retained-source-only',deletionAuthorized:false};
  if(Buffer.byteLength(JSON.stringify(data),'utf8')>1100000)throw Error('Archive day requires partition');
  tx.set(target,data);
  return {status:'staged',count:rows.length,helperCount:helpers.length,rejected,deletionAuthorized:false};
 }));
}
// Historical archive documents are candidates, not proof of complete history.
// Read retained raw evidence in preference to snapshots, which may be stale.
// Only explicitly opted-in older staged snapshots are included, and current
// quality flags are rechecked for both. No model writes or per-answer updates.
async function profile(db,uid,{historyFrom,from,to,now=Date.now(),enabled=false,isolated=false,includeArchived=false,followup=false}={}){
 check(db,uid,{enabled,isolated,now});
 if(![historyFrom,from,to].every(M.validDay)||historyFrom>from||from>to||to>=M.dayOf(now)||historyFrom<shift(M.dayOf(now),-365))throw Error('Invalid history window');
 const boundary=shift(M.dayOf(now),-89);
 if(historyFrom<boundary&&!includeArchived)throw Error('Older history requires explicit staged archive access');
 return U.withUsage('learning',()=>db.runTransaction(async tx=>{
  const [user,fence]=await Promise.all([tx.get(db.doc('users/'+uid)),tx.get(fenceRef(db,uid))]);
  if(blocked(user,fence))return {status:'blocked'};
  const liveFrom=historyFrom>boundary?historyFrom:boundary;
  const live=liveFrom<=to?await tx.get(db.collection(SOURCE).where('uid','==',uid).where('day','>=',liveFrom).where('day','<=',to).where('type','in',(followup?['verified_answer','verified_submission','learning_helper']:['verified_answer','verified_submission'])).limit(10001)):null;
  if(live&&live.size>10000)throw Error('History exceeds bounded read; partition required');
  const rows=[],helpers=[];let rejected=0;
  for(const d of live?.docs||[]){const e=d.data();if(e.uid!==uid||e.day<liveFrom||e.day>to)throw Error('Learning history owner mismatch');const p=M.project(d.id,d.version,e),h=Helper.project(d.id,d.version,e);if(p)rows.push(p);else if(h)helpers.push(h);else rejected++;}
  const archiveDays=[];
  if(includeArchived&&historyFrom<boundary){
   const last=to<boundary?to:shift(boundary,-1);
   const archives=await tx.get(db.collection(ARCHIVE).where('uid','==',uid).where('day','>=',historyFrom).where('day','<=',last).limit(366));
   if(archives.size>=366)throw Error('Archive range exceeds bound');
   for(const d of archives.docs){
    const a=d.data();if(a.uid!==uid||a.day<historyFrom||a.day>last||a.schemaVersion!==1||a.registryRevision!==M.registryRevision||!Array.isArray(a.rows)||a.rows.length>2000||a.sourceCount!==a.rows.length+(a.helpers?.length||0)+a.rejected||a.rows.some(r=>r.day!==a.day))throw Error('Archive schema or registry mismatch');
    rows.push(...a.rows);if(followup&&Array.isArray(a.helpers))helpers.push(...a.helpers);rejected+=a.rejected;archiveDays.push(a.day);
    if(rows.length+helpers.length>20000)throw Error('History exceeds bounded model');
   }
  }
  const invalid=new Set(),keys=[...new Set([...rows,...helpers].map(r=>r.quality).filter(M.hashOk))];
  // Batch current quality records; document versions and query revision
  // are verified before returning the read-only result.
  for(let i=0;i<keys.length;i+=30){
   const q=await tx.get(db.collection(QUALITY).where('__name__','in',keys.slice(i,i+30)));
   for(const d of q.docs)if(d.data()?.confirmed===true)invalid.add(d.id);
  }
  const result=M.summarize(rows,{invalidHashes:invalid,from,to,coverage:archiveDays.length?'retained-source-plus-staged-archive-incomplete-history':'observed-retained-source-only'});
  await tx.assertReadVersions();
  return {status:'observed',historyFrom,archiveDays:archiveDays.sort(),rejected,...result,...(followup?{followup:Followup.summarize(rows,{helpers,invalidHashes:invalid,from,to})}:{})};
 }));
}
module.exports={ref,stageDay,profile};
