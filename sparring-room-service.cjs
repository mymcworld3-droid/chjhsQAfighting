'use strict';
// A2: server-authoritative private lobby. All mutations and receipts commit in
// one transaction in project A. No battle, reward, friend or cross-project writes.
const crypto=require('node:crypto');
const S=require('./sparring-contract.cjs');
const C=Object.freeze({...S.COLLECTIONS,lobbyReceipts:'sparringLobbyReceipts'});
const TTL_MS=2*60*60*1000;
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const safeUid=v=>typeof v==='string'&&/^[^/\x00-\x1f\x7f]{1,128}$/.test(v)&&!['.','..'].includes(v);
const safeRoom=v=>typeof v==='string'&&/^sparring-room-[a-f0-9]{32}$/.test(v);
const safeCode=v=>typeof v==='string'&&/^[A-F0-9]{16}$/.test(v);
const safeSeat=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const safeOp=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(v);
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const read=async(tx,ref)=>{const snap=await tx.get(ref);return snap.exists?snap.data():null;};
const ref=(db,col,id)=>db.collection(col).doc(id);
const codeKey=code=>hash(['sparring-code',code]);
const receiptKey=(uid,op)=>hash(['sparring-lobby',uid,op]);
const pointer=(uid,roomId)=>({mode:S.MODE,rulesVersion:S.VERSION,uid,roomId});
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body))fail('切磋請求格式錯誤');
  const action=body.action;
  const fields={status:['action'],create:['action','operationId','visibility','settings'],
    join:['action','operationId','code'],leave:['action','operationId','roomId','seatId']};
  if(!Object.hasOwn(fields,action)||Object.keys(body).some(k=>!fields[action].includes(k)))fail('切磋操作不支援');
  if(action==='status')return {action};
  if(!safeOp(body.operationId))fail('切磋操作代碼錯誤');
  const p={action,operationId:body.operationId};
  if(action==='create'){
    if(body.visibility!==undefined&&body.visibility!=='private')fail('目前僅支援私人房間');
    p.settings=S.normalizeSettings(body.settings===undefined?{}:body.settings);
  }else if(action==='join'){
    const code=typeof body.code==='string'?body.code.trim().toUpperCase():'';
    if(!safeCode(code))fail('請輸入16位房間代碼');
    p.code=code;
  }else{
    if(!safeRoom(body.roomId))fail('房間編號無效');
    if(!safeSeat(body.seatId))fail('席位識別碼無效');
    p.roomId=body.roomId;p.seatId=body.seatId;
  }
  return p;
}
function active(room,now){
  return room?.mode===S.MODE&&room.rulesVersion===S.VERSION&&safeRoom(room.id)&&
    room.visibility==='private'&&room.status==='waiting'&&room.matchId===null&&
    safeCode(room.code)&&Number.isSafeInteger(room.expiresAtMs)&&room.expiresAtMs>now;
}
function belongs(room,uid,now){
  return active(room,now)&&Array.isArray(room.members)&&room.members.some(m=>m.uid===uid);
}
function view(room,uid,now){
  if(!belongs(room,uid,now))return null;
  // Code is deliberately visible only to authenticated current members.
  return {...S.memberRoomView(room,uid),code:room.code,expiresAtMs:room.expiresAtMs,
    seatId:room.members.find(m=>m.uid===uid).seatId};
}
function validPointer(p,uid){
  return p?.mode===S.MODE&&p.rulesVersion===S.VERSION&&p.uid===uid&&safeRoom(p.roomId)&&safeSeat(p.seatId);
}
function newCandidate(){
  return {roomId:'sparring-room-'+crypto.randomBytes(16).toString('hex'),
    code:crypto.randomBytes(8).toString('hex').toUpperCase()};
}
async function perform(db,uid,body,{now=Date.now,makeCandidate=newCandidate}={}){
  if(!safeUid(uid))fail('登入身分無效',401);
  const p=parse(body),at=now();
  if(!Number.isSafeInteger(at)||at<0||at>Number.MAX_SAFE_INTEGER-TTL_MS)fail('伺服器時間異常',500);
  const memberRef=ref(db,C.memberships,uid),userRef=ref(db,'users',uid);
  const receiptRef=p.operationId?ref(db,C.lobbyReceipts,receiptKey(uid,p.operationId)):null;
  const fingerprint=receiptRef?hash(p):null;
  for(let attempt=0;attempt<8;attempt++){
    const candidate=p.action==='create'?makeCandidate():null;
    if(candidate&&(!safeRoom(candidate.roomId)||!safeCode(candidate.code)))fail('房間識別碼異常',500);
    const result=await db.runTransaction(async tx=>{
      const user=await read(tx,userRef);
      if(!user)fail('找不到玩家資料',404);
      const own=await read(tx,memberRef);
      const current=validPointer(own,uid)?await read(tx,ref(db,C.rooms,own.roomId)):null;
      const live=belongs(current,uid,at)&&current.id===own.roomId&&
        current.members.some(m=>m.uid===uid&&m.seatId===own.seatId)?current:null;
      const previous=receiptRef?await read(tx,receiptRef):null;
      if(previous){
        if(previous.fingerprint!==fingerprint||previous.uid!==uid)fail('操作代碼已用於不同請求',409);
        // A lost response never creates/rejoins/leaves a second time. Never
        // disclose a previous room after membership ended or a code expired.
        return {room:previous.action!=='leave'&&live?.id===previous.roomId&&own.seatId===previous.seatId?view(live,uid,at):null,replayed:true};
      }
      if(p.action==='status'){
        if(own&&!live)tx.set(memberRef,pointer(uid,null));
        return {room:view(live,uid,at)};
      }
      const saveReceipt=(roomId,seatId=null)=>tx.set(receiptRef,{mode:S.MODE,rulesVersion:S.VERSION,uid,
        action:p.action,fingerprint,roomId,seatId,createdAtMs:at});
      const seatId=receiptKey(uid,p.operationId);
      if(p.action==='create'){
        if(live)fail('請先退出目前的切磋房間',409);
        const roomRef=ref(db,C.rooms,candidate.roomId),indexRef=ref(db,C.codes,codeKey(candidate.code));
        const existing=await read(tx,roomRef),index=await read(tx,indexRef);
        if(existing||index)return {collision:true};
        const room={...S.createRoom({roomId:candidate.roomId,hostUid:uid,settings:p.settings,now:at}),
          code:candidate.code,expiresAtMs:at+TTL_MS};
        room.members[0].seatId=seatId;
        tx.set(roomRef,room);tx.set(indexRef,{mode:S.MODE,rulesVersion:S.VERSION,roomId:room.id,expiresAtMs:room.expiresAtMs});
        tx.set(memberRef,{...S.membership(room,uid),seatId});saveReceipt(room.id,seatId);
        return {room:view(room,uid,at)};
      }
      if(p.action==='join'){
        if(live){
          if(live.code!==p.code)fail('請先退出目前的切磋房間',409);
          saveReceipt(live.id,own.seatId);return {room:view(live,uid,at)};
        }
        const index=await read(tx,ref(db,C.codes,codeKey(p.code)));
        if(index?.mode!==S.MODE||index.rulesVersion!==S.VERSION||!safeRoom(index.roomId)||index.expiresAtMs<=at)fail('房間不存在或已過期',404);
        const roomRef=ref(db,C.rooms,index.roomId),room=await read(tx,roomRef);
        if(!active(room,at)||room.id!==index.roomId||room.code!==p.code)fail('房間不存在或已過期',404);
        // Validate the complete existing membership shape before updating it.
        S.memberRoomView(room,room.hostUid);
        if(room.members.length!==1||room.members.some(m=>m.uid===uid))fail('房間已滿或無法加入',409);
        const next={...room,members:[{...room.members[0],ready:false},{uid,team:1,ready:false,seatId}],
          revision:room.revision+1,updatedAtMs:at};
        tx.set(roomRef,next);tx.set(memberRef,{...S.membership(next,uid),seatId});saveReceipt(next.id,seatId);
        return {room:view(next,uid,at)};
      }
      // Leave is scoped to the expected room; a delayed request cannot leave a
      // different room. A host closes the room instead of transferring power.
      if(!live){
        if(own)tx.set(memberRef,pointer(uid,null));
        saveReceipt(p.roomId);return {room:null};
      }
      if(live.id!==p.roomId||own.seatId!==p.seatId)fail('房間或席位已變更，請重新整理',409);
      S.memberRoomView(live,uid);
      const host=live.hostUid===uid;
      const peers=host?await Promise.all(live.members.filter(m=>m.uid!==uid).map(async m=>{
        const r=ref(db,C.memberships,m.uid);return {r,uid:m.uid,p:await read(tx,r)};
      })):[];
      const next={...live,status:host?'closed':'waiting',
        members:host?live.members:live.members.filter(m=>m.uid!==uid).map(m=>({...m,ready:false})),
        revision:live.revision+1,updatedAtMs:at,...(host?{closedAtMs:at}:{})};
      tx.set(ref(db,C.rooms,live.id),next);tx.set(memberRef,pointer(uid,null));
      for(const peer of peers)if(validPointer(peer.p,peer.uid)&&peer.p.roomId===live.id)tx.set(peer.r,pointer(peer.uid,null));
      saveReceipt(live.id);return {room:null};
    });
    if(!result.collision)return result;
  }
  fail('房間代碼配置失敗，請重試',503);
}
module.exports={COLLECTIONS:C,TTL_MS,perform,parse,newCandidate,codeKey,receiptKey};
