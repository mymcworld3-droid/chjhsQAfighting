'use strict';
// Invoked only from the existing recently authenticated account deletion flow.
// No client-supplied owner, no deletion of game rewards or shared analytics.
const crypto=require('node:crypto'),{uidOk}=require('./player-engagement.cjs');
function fenceRef(db,uid){
 if(!uidOk(uid))throw Error('Invalid cleanup owner');
 return db.collection('playerAnalyticsDeletionFences').doc(crypto.createHash('sha256').update(JSON.stringify(['analytics-delete-v1',uid])).digest('hex'));
}
async function purgeOwnerBatch(db,uid,{pageSize=100}={}){
 if(!uidOk(uid)||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw Error('Invalid cleanup request');
 const fence=fenceRef(db,uid);
 await db.runTransaction(async tx=>{
  const prior=await tx.get(fence);
  if(!prior.exists||prior.data()?.complete)tx.set(fence,{version:1,blocked:true,complete:false});
 });
 let complete=true,removed=0;
 for(const col of ['playerAnalyticsDaily','playerAnalyticsEvents','learningDaily','learningEvidence']){
  const count=await db.runTransaction(async tx=>{
   const rows=await tx.get(db.collection(col).where('uid','==',uid).limit(pageSize));
   for(const row of rows.docs){if(row.data()?.uid!==uid)throw Error('Cleanup owner mismatch');tx.delete(row.ref);}
   return rows.docs.length;
  });
  removed+=count;if(count===pageSize)complete=false;
 }
 if(complete)await db.runTransaction(async tx=>{
  const profile=db.collection('playerAnalyticsPlayers').doc(uid);
  const [mark,p]=await Promise.all([tx.get(fence),tx.get(profile)]);
  if(mark.data()?.blocked!==true)throw Error('Missing analytics deletion fence');
  if(p.exists){tx.delete(profile);removed++;}
  tx.set(fence,{version:1,blocked:true,complete:true});
 });
 return {complete,removed};
}
async function requireAnalyticsCleanupComplete(tx,db,uid){
 const mark=(await tx.get(fenceRef(db,uid))).data();
 if(mark?.version!==1||mark.blocked!==true||mark.complete!==true)throw Object.assign(Error('Complete analytics cleanup before deleting the player'),{status:409,code:'failed-precondition'});
}
// Read before any transaction writes (Firestore requires all reads first).
async function mayWriteOwnerAnalytics(tx,db,uid){
 return !(await tx.get(fenceRef(db,uid))).exists;
}
module.exports={fenceRef,purgeOwnerBatch,requireAnalyticsCleanupComplete,mayWriteOwnerAnalytics};
