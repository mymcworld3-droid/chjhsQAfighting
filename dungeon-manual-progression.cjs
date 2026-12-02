'use strict';
// Only server-calculated PvE deaths and verified victory transitions earn XP.
// Firebase C owns the kill ledger; Firebase A credits it with an idempotent
// high-water receipt. A crash between databases is recovered by claiming again.
const crypto=require('node:crypto');
const Manuals=require('./public/cultivation/manual-rules.js');
const STAGE=5,REALM=Manuals.realmForStage(STAGE).name;
const RECEIPTS='dungeonManualExpReceipts',MANUALS='tacticalManuals';
const limit=value=>Number.isSafeInteger(value)&&value>=0?
  Math.min(1000000,value):0;
const fail=(message,status=409)=>Object.assign(new Error(message),{status});
// Modern two-slot equipment is authoritative, including empty slots.
function equipped(member){
  const ids=Array.isArray(member?.dungeonWeaponIds)&&member.dungeonWeaponIds.length===2?
    member.dungeonWeaponIds:(member?.dungeonSkillIds||[]).map(id=>Manuals.BY_SKILL[id]?.manualId);
  return [...new Set(ids.filter(id=>typeof id==='string'&&Object.hasOwn(Manuals.BY_BOOK,id)))].slice(0,2);
}
function eligible(member){
  const worn=equipped(member);
  return Array.isArray(member?.manualClearWeaponIds)?
    [...new Set(member.manualClearWeaponIds)].filter(id=>worn.includes(id)):worn;
}
function recordKills(room,outcome,uid,skillId){
  const bookId=Manuals.BY_SKILL[skillId]?.manualId;
  if((skillId!==null&&!bookId)||!outcome||outcome.duplicate||
      !Array.isArray(room?.enemies)||!Array.isArray(outcome.enemies))return null;
  const remaining=new Set(outcome.enemies.map(enemy=>enemy.id));
  const hitIds=new Set((outcome.result?.hits||outcome.hit?.hits||[]).filter(hit=>hit.defeated).map(hit=>hit.enemyId));
  const killed=room.enemies.filter(enemy=>!remaining.has(enemy.id)&&hitIds.has(enemy.id));
  if(!killed.length)return null;
  const worn=equipped(room.members?.[uid]),totals={...(room.manualExp?.[uid]||{})},awards={};
  for(const enemy of killed){
    for(const [id,exp] of Object.entries(Manuals.killExpAwards(enemy.realmStage||STAGE,worn,bookId))){
      const prior=limit(totals[id]),next=limit(prior+exp);
      totals[id]=next;awards[id]=(awards[id]||0)+next-prior;
    }
  }
  if(!Object.keys(awards).length)return null;
  const primary=bookId||Object.keys(awards)[0];
  return {ledger:{...(room.manualExp||{}),[uid]:totals},award:{
    bookId:primary,bookName:Manuals.BY_BOOK[primary].name,realm:REALM,kills:killed.length,
    exp:awards[primary]||0,enemyIds:killed.map(e=>e.id),awards}};
}
// Only invoked during the committed fighting -> defeated transition.
function finalizeClear(room){
  if(room.manualClearAwarded||room.bossEncounter?.status!=='defeated')return;
  const ledger={...(room.manualExp||{})},clear={...(room.manualClearExp||{})};
  for(const [uid,m] of Object.entries(room.members||{})){
    // Verified quiz credit and a combat/support action; no damage ranking.
    if(!(m.quizCreditSeq>0&&(m.skillSeq>0||m.strikeSeq>0||m.guardSeq>0||m.rescueSeq>0)))continue;
    const ids=eligible(m);
    if(!ids.length)continue;
    const totals={...(ledger[uid]||{})};
    const clearTotals={...(clear[uid]||{})};
    for(const id of ids){
      const before=limit(totals[id]);totals[id]=limit(before+2*Manuals.expForBeast(STAGE));
      clearTotals[id]=limit(clearTotals[id])+totals[id]-before;
    }
    clear[uid]=clearTotals;
    ledger[uid]=totals;
  }
  room.manualExp=ledger;room.manualClearExp=clear;
  room.manualClearAwarded=true;
}
const receiptId=(roomId,session,uid)=>crypto.createHash('sha256')
  .update(['dungeon-manual-exp-v1',roomId,session,uid].join('\n'))
  .digest('hex');
async function claim(db,roomId,room,uid){
  if(room?.mode!=='dungeon'||room.version!==1||
      !/^[A-Za-z0-9_-]{8,160}$/.test(String(roomId||'')))
    throw fail('副本經驗憑證無效',403);
  if(!Object.hasOwn(room.members||{},uid)&&
      !Object.hasOwn(room.manualExp||{},uid))
    throw fail('你沒有此副本的功法經驗領取資格',403);
  const totals=room.manualExp?.[uid];
  if(!totals||typeof totals!=='object'||Array.isArray(totals))
    return {credited:{},pending:false};
  const session=room.manualProgressSession||room.assembledAtMs;
  if(!Number.isSafeInteger(session)||session<=0)
    throw fail('副本擊殺紀錄缺少有效場次識別',409);
  const ref=db.collection(RECEIPTS).doc(receiptId(roomId,session,uid));
  const manualRef=db.collection(MANUALS).doc(uid);
  return db.runTransaction(async tx=>{
    const [receiptSnap,manualSnap]=await Promise.all([tx.get(ref),tx.get(manualRef)]);
    const receipt=receiptSnap.exists?receiptSnap.data():null;
    const applied=receipt?.totals||{},manuals=Manuals.normalize(
      manualSnap.exists?manualSnap.data():null);
    const credited={},nextTotals={...applied};
    for(const [bookId,raw] of Object.entries(totals)){
      if(!Manuals.BY_BOOK[bookId]||!manuals.books[bookId])continue;
      const total=limit(raw),previous=limit(applied[bookId]);
      if(total<=previous)continue;
      const increased=total-previous;
      const before=manuals.books[bookId].exp;
      manuals.books[bookId].exp=Math.min(Manuals.maxExp(bookId),before+increased);
      credited[bookId]=manuals.books[bookId].exp-before;
      nextTotals[bookId]=total;
    }
    if(!Object.keys(credited).length)return {credited:{},pending:false};
    tx.set(manualRef,manuals);
    tx.set(ref,{uid,roomId,session,totals:nextTotals});
    return {credited,pending:false};
  });
}
module.exports={STAGE,REALM,RECEIPTS,MANUALS,equipped,eligible,recordKills,finalizeClear,receiptId,claim};
