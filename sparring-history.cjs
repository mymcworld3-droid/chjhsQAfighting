'use strict';
// Immutable viewer-specific projections, committed with the settlement receipt.
// No account resources, room seats, quiz content or other private fields.
const S=require('./sparring-contract.cjs'),Settlement=require('./sparring-settlement.cjs');
const {createHash}=require('node:crypto');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const uidOk=v=>typeof v==='string'&&/^[^/\x00-\x1f\x7f]{1,128}$/.test(v)&&!['.','..'].includes(v);
const scope=uid=>S.COLLECTIONS.history+'/'+createHash('sha256').update(uid).digest('hex')+'/entries';
const sortKey=(at,id)=>String(at).padStart(16,'0')+'-'+id;
const keyOk=v=>typeof v==='string'&&/^\d{16}-[a-f0-9]{64}$/.test(v);
function options(input={}){
  if(Object.keys(input).some(k=>!['action','limit','cursor'].includes(k)))fail('切磋紀錄請求格式錯誤');
  const limit=input.limit===undefined?20:input.limit,cursor=input.cursor===undefined?null:input.cursor;
  if(!Number.isSafeInteger(limit)||limit<1||limit>30||cursor!==null&&!keyOk(cursor))fail('切磋紀錄分頁格式錯誤');
  return {limit,cursor};
}
function write(tx,db,match,receipt){
  const result=receipt.result,settings=S.normalizeSettings(match.settings);
  if(receipt.mode!==S.MODE||receipt.kind!=='settlement'||receipt.version!==1||receipt.matchId!==match.id||
    result?.receiptId!==Settlement.id(match.id)||result.matchId!==match.id||
    !Number.isSafeInteger(result.finishedAtMs)||!Number.isSafeInteger(match.createdAtMs)||result.finishedAtMs<match.createdAtMs||
    !Array.isArray(match.powerSnapshots)||match.powerSnapshots.length!==2||!Array.isArray(result.actors)||result.actors.length!==2||
    !['draw',...match.powerSnapshots.map(p=>p.uid)].includes(result.winner))fail('切磋紀錄來源無效',409);
  const entries=match.powerSnapshots.map(p=>{
    const peer=match.powerSnapshots.find(a=>a.uid!==p.uid);
    if(!uidOk(p.uid)||!peer||!uidOk(peer.uid)||!result.actors.some(a=>a.uid===p.uid))fail('切磋紀錄成員無效',409);
    return {ownerUid:p.uid,version:1,receiptId:result.receiptId,sortKey:sortKey(result.finishedAtMs,result.receiptId),
      opponentName:typeof peer.name==='string'?peer.name.slice(0,64):'修士',
      battleMode:settings.battleMode,powerMode:settings.powerMode,mapId:settings.mapId,
      finishedAtMs:result.finishedAtMs,durationMs:result.finishedAtMs-match.createdAtMs,
      outcome:result.winner==='draw'?'draw':result.winner===p.uid?'win':'loss'};
  });
  for(const e of entries){tx.set(db.collection(scope(e.ownerUid)).doc(e.receiptId),e);require('./player-analytics-api.cjs').writeVerifiedSample(tx,db,e.ownerUid,e.receiptId,'sparring','verified_battle',e.outcome,e.finishedAtMs,require('./combat-balance.cjs').sparringSummary(match,e));}
}
async function list(db,uid,input){
  if(!uidOk(uid))fail('登入身分無效',401);
  const {limit,cursor}=options(input);
  const snap=await db.collection('users').doc(uid).get(),user=snap.exists?snap.data():null;
  if(!user||user.uid!==undefined&&user.uid!==uid)fail('登入身分無效',403);
  let q=db.collection(scope(uid)).orderBy('sortKey','desc').limit(limit+1);
  // D1 compiles an implicit document-ID tie breaker; Firestore's scalar
  // cursor may use the unique sortKey alone. Both are strictly exclusive.
  if(cursor)q=db.isD1?q.startAfter(cursor,cursor.slice(17)):q.startAfter(cursor);
  const docs=(await q.get()).docs,rows=docs.map(doc=>{
    const e=doc.data();
    if(e.ownerUid!==uid||e.version!==1||doc.id!==e.receiptId||!keyOk(e.sortKey)||e.sortKey!==sortKey(e.finishedAtMs,e.receiptId)||
      !Number.isSafeInteger(e.finishedAtMs)||!Number.isSafeInteger(e.durationMs)||e.durationMs<0||
      !['win','loss','draw'].includes(e.outcome)||!['turnBased','realtime'].includes(e.battleMode)||
      !['fair','free'].includes(e.powerMode)||!S.MAP_IDS.includes(e.mapId)||typeof e.opponentName!=='string')fail('切磋紀錄資料無效',409);
    const {receiptId,opponentName,battleMode,powerMode,mapId,finishedAtMs,durationMs,outcome}=e;
    return {receiptId,opponentName,battleMode,powerMode,mapId,finishedAtMs,durationMs,outcome};
  });
  return {history:rows.slice(0,limit),nextCursor:rows.length>limit?docs[limit-1].data().sortKey:null};
}
module.exports={write,list,options};
