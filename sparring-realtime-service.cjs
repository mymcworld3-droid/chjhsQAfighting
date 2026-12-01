'use strict';
// B11: authenticated clock reads, lazy deadline resolution and settlement.
// This module has no combat mutation endpoint; B12-B16 add gameplay separately.
const S=require('./sparring-contract.cjs'),T=require('./sparring-realtime-rules.cjs');
const {id:receiptId}=require('./sparring-settlement.cjs');
const C=S.COLLECTIONS,fail=T.fail;
const ref=(db,c,id)=>db.collection(c).doc(id);
const read=async(tx,r)=>{const s=await tx.get(r);return s.exists?s.data():null;};
// D1 transaction reads may see different committed versions before CAS.
// If an active match is observed with a terminal room/receipt, restart the
// whole transaction using the store's bounded aborted retry, never overwrite.
function retryConflict(db,message){
  if(db.isD1)throw Object.assign(Error(message),{code:'aborted',status:409});
  fail(message);
}
function checkRoom(match,room){
  if(!room||room.id!==match.roomId||room.mode!==S.MODE||room.rulesVersion!==S.VERSION||room.status!=='active'||
    room.matchId!==match.id||room.expiresAtMs!==match.expiresAtMs||(room.settingsVersion??0)!==match.settingsVersion||
    JSON.stringify(S.normalizeSettings(room.settings))!==JSON.stringify(S.normalizeSettings(match.settings))||
    !Array.isArray(room.members)||room.members.length!==2||room.members.some((m,i)=>m.uid!==match.teams[i].uid||
      m.team!==i||typeof m.seatId!=='string'||!/^[a-f0-9]{64}$/.test(m.seatId)))fail('即時切磋房間或席位已變更');
}
// All transaction reads before writes. Used by realtime state and room
// status/leave so that the same deadline cannot become a cancellation.
async function finalizeIfDue(tx,db,match,room,now,{returnUid=null}={}){
  if(room?.status!=='active')retryConflict(db,'即時切磋房間版本已變更');
  checkRoom(match,room);
  const s=T.advance(match,now);
  if(s.phase!=='finished')return null;
  if(match.status!=='active')fail('即時切磋場次已終止');
  const rid=receiptId(match.id),rr=ref(db,C.operations,rid);
  if(await read(tx,rr))retryConflict(db,'即時切磋結算版本已變更');
  const result={receiptId:rid,matchId:match.id,roomId:room.id,battleMode:'realtime',
    winner:T.winner(s),reason:'time-limit',finishedAtMs:s.deadlineMs,durationMs:s.durationMs,
    actors:s.actors.map(a=>({uid:a.uid,hp:a.hp,maxHp:a.maxHp}))};
  const receipt={mode:S.MODE,battleMode:'realtime',kind:'settlement',version:1,matchId:match.id,roomId:room.id,
    seats:room.members.map(m=>({uid:m.uid,seatId:m.seatId})),result};
  const next={...match,status:'finished',realtime:s,result,revision:match.revision+1,updatedAtMs:Math.max(now,s.deadlineMs)};
  const nextRoom={...room,status:'finished',returnedUids:returnUid?[returnUid]:[],revision:room.revision+1,updatedAtMs:Math.max(now,s.deadlineMs)};
  tx.set(rr,receipt);tx.set(ref(db,C.matches,match.id),next);tx.set(ref(db,C.rooms,room.id),nextRoom);
  return {match:next,room:nextRoom};
}
function authorizeFinished(match,receipt,uid,seatId){
  if(!receipt||receipt.mode!==S.MODE||receipt.battleMode!=='realtime'||receipt.kind!=='settlement'||receipt.version!==1||
    receipt.matchId!==match.id||receipt.roomId!==match.roomId||receipt.result?.receiptId!==receiptId(match.id)||
    JSON.stringify(receipt.result)!==JSON.stringify(match.result)||match.realtime.phase!=='finished')fail('即時切磋結算資料不一致');
  if(!receipt.seats?.some(s=>s.uid===uid&&s.seatId===seatId))fail('非此場次席位',403);
}
async function state(db,uid,input,{clock=Date.now}={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['matchId','seatId'].includes(k))||
    typeof input.matchId!=='string'||!/^sparring-match-[a-f0-9]{32}$/.test(input.matchId)||
    typeof input.seatId!=='string'||!/^[a-f0-9]{64}$/.test(input.seatId))fail('即時切磋請求格式錯誤',400);
  if(typeof uid!=='string'||!/^[^/\x00-\x1f\x7f]{1,128}$/.test(uid)||['.','..'].includes(uid))fail('登入身分無效',401);
  return db.runTransaction(async tx=>{
    const now=clock();if(!Number.isSafeInteger(now)||now<0)fail('伺服器時間異常',500);
    const match=await read(tx,ref(db,C.matches,input.matchId));
    if(!match||match.id!==input.matchId||match.settings?.battleMode!=='realtime'||!['active','finished'].includes(match.status)||
      match.expiresAtMs<=now)fail('即時切磋場次已失效',410);
    T.validate(match);
    const user=await read(tx,ref(db,'users',uid));
    if(!user||(user.uid!==undefined&&user.uid!==uid))fail('登入身分無效',403);
    if(match.status==='finished'){
      const receipt=await read(tx,ref(db,C.operations,receiptId(match.id)));
      if(!receipt)retryConflict(db,'即時切磋結算版本已變更');
      authorizeFinished(match,receipt,uid,input.seatId);return T.view(match,uid,now);
    }
    const room=await read(tx,ref(db,C.rooms,match.roomId));
    if(room?.status!=='active')retryConflict(db,'即時切磋房間版本已變更');
    checkRoom(match,room);
    if(!room.members.some(m=>m.uid===uid&&m.seatId===input.seatId))fail('非此場次席位',403);
    for(const m of room.members){
      const ptr=await read(tx,ref(db,C.memberships,m.uid));
      if(!ptr||ptr.mode!==S.MODE||ptr.rulesVersion!==S.VERSION||ptr.uid!==m.uid||ptr.roomId!==room.id||ptr.seatId!==m.seatId)
        retryConflict(db,'即時切磋席位已變更');
    }
    const done=await finalizeIfDue(tx,db,match,room,now);
    return T.view(done?.match||match,uid,now);
  });
}
module.exports={state,finalizeIfDue,retryConflict};
