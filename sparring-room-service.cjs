'use strict';
// A3: server-authoritative private/public/friends lobby. All mutations and receipts commit in
// one transaction in project A. No battle, reward, friend or cross-project writes.
const crypto=require('node:crypto');
const S=require('./sparring-contract.cjs');
const C=Object.freeze({...S.COLLECTIONS,lobbyReceipts:'sparringLobbyReceipts',discovery:'sparringDiscovery',inviteIndex:'sparringInviteIndex',limits:'sparringRateLimits'});
const TTL_MS=2*60*60*1000,INVITE_TTL_MS=2*60*1000,MAX_PUBLIC=32,MAX_INVITES=20;
const BUCKETS=['turnBased-fair','turnBased-free','realtime-fair','realtime-free'];
const READ_ACTIONS=new Set(['status','list-public','list-invites','list-friends']);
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
    join:['action','operationId','code'],leave:['action','operationId','roomId','seatId'],
    'list-public':['action'],'join-public':['action','operationId','roomId'],quick:['action','operationId','settings'],
    'list-invites':['action'],'list-friends':['action'],invite:['action','operationId','roomId','targetUid'],
    accept:['action','operationId','inviteId'],decline:['action','operationId','inviteId'],revoke:['action','operationId','inviteId']};
  if(!Object.hasOwn(fields,action)||Object.keys(body).some(k=>!fields[action].includes(k)))fail('切磋操作不支援');
  if(READ_ACTIONS.has(action))return {action};
  if(!safeOp(body.operationId))fail('切磋操作代碼錯誤');
  const p={action,operationId:body.operationId};
  if(action==='create'||action==='quick'){
    p.visibility=action==='quick'?'public':body.visibility??'private';
    if(!['private','public','friends'].includes(p.visibility))fail('房間類型不支援');
    p.settings=S.normalizeSettings(body.settings===undefined?{}:body.settings);
  }else if(action==='join'){
    const code=typeof body.code==='string'?body.code.trim().toUpperCase():'';
    if(!safeCode(code))fail('請輸入16位房間代碼');
    p.code=code;
  }else if(['accept','decline','revoke'].includes(action)){
    if(!safeSeat(body.inviteId))fail('邀請編號無效');p.inviteId=body.inviteId;
  }else if(action==='invite'){
    if(!safeRoom(body.roomId)||!safeUid(body.targetUid))fail('邀請資料無效');p.roomId=body.roomId;p.targetUid=body.targetUid;
  }else if(action==='join-public'){
    if(!safeRoom(body.roomId))fail('房間編號無效');p.roomId=body.roomId;
  }else{
    if(!safeRoom(body.roomId))fail('房間編號無效');
    if(!safeSeat(body.seatId))fail('席位識別碼無效');
    p.roomId=body.roomId;p.seatId=body.seatId;
  }
  return p;
}
function active(room,now){
  return room?.mode===S.MODE&&room.rulesVersion===S.VERSION&&safeRoom(room.id)&&
    ['private','public','friends'].includes(room.visibility)&&room.status==='waiting'&&room.matchId===null&&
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
const mutual=(a,b,uid,peer)=>Array.isArray(a?.friends)&&a.friends.includes(peer)&&Array.isArray(b?.friends)&&b.friends.includes(uid);
const bucket=settings=>settings.battleMode+'-'+settings.powerMode;
const publicView=room=>({id:room.id,settings:S.normalizeSettings(room.settings),memberCount:room.members.length,expiresAtMs:room.expiresAtMs});
const openPublic=(room,at)=>active(room,at)&&room.visibility==='public'&&room.members.length===1;
const validIndex=(data,at)=>Array.isArray(data?.entries)?data.entries.filter(x=>safeRoom(x?.id)&&Number.isSafeInteger(x.expiresAtMs)&&x.expiresAtMs>at).slice(0,MAX_PUBLIC):[];
async function discovery(tx,db,settings,at){
  const r=ref(db,C.discovery,bucket(settings)),data=await read(tx,r);
  return {r,entries:validIndex(data,at)};
}
function writeDiscovery(tx,index,room,at){
  if(!index)return;
  const entries=index.entries.filter(x=>x.id!==room.id);
  if(active(room,at)&&room.visibility==='public'){
    if(entries.length>=MAX_PUBLIC)fail('公開房間目前已滿，請稍後再試',429);
    entries.push({id:room.id,expiresAtMs:room.expiresAtMs});
  }
  tx.set(index.r,{entries});
}
const inviteEntries=(data,at)=>Array.isArray(data?.entries)?data.entries.filter(x=>safeSeat(x?.id)&&x.expiresAtMs>at).slice(0,MAX_INVITES):[];
async function inviteIndex(tx,db,uid,at){
  const r=ref(db,C.inviteIndex,uid);return {r,entries:inviteEntries(await read(tx,r),at)};
}
function inviteView(i,uid){return {id:i.id,direction:i.fromUid===uid?'outgoing':'incoming',peerUid:i.fromUid===uid?i.toUid:i.fromUid,peerName:i.fromUid===uid?i.toName:i.fromName,expiresAtMs:i.expiresAtMs,settings:S.normalizeSettings(i.settings)};}
const name=u=>String(u?.displayName||'修士').slice(0,64);
async function rateLimit(db,uid,action,at){
  const group=READ_ACTIONS.has(action)?'read':action==='invite'?'invite':'write';
  const max=group==='read'?60:group==='invite'?5:20,window=Math.floor(at/60000);
  const r=ref(db,C.limits,hash([uid,group]));
  await db.runTransaction(async tx=>{
    const old=await read(tx,r),count=old?.window===window?Number(old.count)||0:0;
    if(count>=max)fail('操作太頻繁，請稍後再試',429);
    tx.set(r,{window,count:count+1});
  });
}
async function perform(db,uid,body,{now=Date.now,makeCandidate=newCandidate}={}){
  if(!safeUid(uid))fail('登入身分無效',401);
  const p=parse(body),at=now();
  if(!Number.isSafeInteger(at)||at<0||at>Number.MAX_SAFE_INTEGER-TTL_MS)fail('伺服器時間異常',500);
  await rateLimit(db,uid,p.action,at);
  const memberRef=ref(db,C.memberships,uid),userRef=ref(db,'users',uid);
  const receiptRef=p.operationId?ref(db,C.lobbyReceipts,receiptKey(uid,p.operationId)):null;
  const fingerprint=receiptRef?hash(p):null;
  for(let attempt=0;attempt<8;attempt++){
    const candidate=['create','quick'].includes(p.action)?makeCandidate():null;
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
        return {room:!['leave','decline','revoke','invite'].includes(previous.action)&&live?.id===previous.roomId&&own.seatId===previous.seatId?view(live,uid,at):null,replayed:true,...(previous.inviteId?{inviteId:previous.inviteId}: {})};
      }
      if(p.action==='status'){
        if(own&&!live)tx.set(memberRef,pointer(uid,null));
        return {room:view(live,uid,at)};
      }
      const saveReceipt=(roomId,seatId=null,inviteId=null)=>tx.set(receiptRef,{mode:S.MODE,rulesVersion:S.VERSION,uid,
        action:p.action,fingerprint,roomId,seatId,createdAtMs:at,...(inviteId?{inviteId}:{})});
      const seatId=receiptKey(uid,p.operationId);
      if(p.action==='list-public'){
        const indexes=await Promise.all(BUCKETS.map(async key=>validIndex(await read(tx,ref(db,C.discovery,key)),at)));
        const rooms=await Promise.all(indexes.flat().map(x=>read(tx,ref(db,C.rooms,x.id))));
        return {rooms:rooms.filter(r=>openPublic(r,at)&&r.hostUid!==uid).map(publicView)};
      }
      if(p.action==='list-friends'){
        const peers=[...new Set(Array.isArray(user.friends)?user.friends.filter(v=>safeUid(v)&&v!==uid):[])].slice(0,100);
        const users=await Promise.all(peers.map(v=>read(tx,ref(db,'users',v))));
        return {friends:peers.flatMap((v,i)=>mutual(user,users[i],uid,v)?[{uid:v,name:name(users[i])}]:[])};
      }
      if(p.action==='list-invites'){
        const index=await inviteIndex(tx,db,uid,at);
        const items=await Promise.all(index.entries.map(x=>read(tx,ref(db,C.invitations,x.id))));
        const invites=[];
        for(const i of items){
          if(!i||i.status!=='pending'||i.expiresAtMs<=at||![i.fromUid,i.toUid].includes(uid))continue;
          const [r,peer]=await Promise.all([read(tx,ref(db,C.rooms,i.roomId)),read(tx,ref(db,'users',i.fromUid===uid?i.toUid:i.fromUid))]);
          if(active(r,at)&&r.hostUid===i.fromUid&&r.members.length===1&&mutual(user,peer,uid,i.fromUid===uid?i.toUid:i.fromUid))invites.push(inviteView(i,uid));
        }
        return {invites};
      }
      if(p.action==='invite'){
        if(!live||live.id!==p.roomId||live.hostUid!==uid||live.members.length!==1||p.targetUid===uid)fail('僅未滿房間的房主可邀請好友',409);
        const peer=await read(tx,ref(db,'users',p.targetUid));
        if(!mutual(user,peer,uid,p.targetUid))fail('僅可邀請雙方已確認的好友',403);
        const pairRef=ref(db,C.invitations,hash(['sparring-invite-pair',live.id,uid,p.targetUid]));
        const pair=await read(tx,pairRef),existing=pair?.id?await read(tx,ref(db,C.invitations,pair.id)):null;
        const id=hash(['sparring-invite',live.id,uid,p.targetUid,p.operationId]),r=ref(db,C.invitations,id);
        if(existing&&existing.expiresAtMs>at){
          if(existing.status!=='pending')fail('此邀請已處理，請稍後再試',409);
          saveReceipt(live.id,own.seatId,existing.id);return {inviteId:existing.id,replayed:true};
        }
        const [from,to]=await Promise.all([inviteIndex(tx,db,uid,at),inviteIndex(tx,db,p.targetUid,at)]);
        if(from.entries.length>=MAX_INVITES||to.entries.length>=MAX_INVITES)fail('待處理邀請已達上限',429);
        const expiresAtMs=Math.min(at+INVITE_TTL_MS,live.expiresAtMs);
        const i={id,fromUid:uid,toUid:p.targetUid,fromName:name(user),toName:name(peer),roomId:live.id,
          settings:live.settings,status:'pending',createdAtMs:at,expiresAtMs};
        tx.set(r,i);tx.set(pairRef,{id,expiresAtMs});for(const index of [from,to])tx.set(index.r,{entries:[...index.entries.filter(x=>x.id!==id),{id,expiresAtMs}]});
        saveReceipt(live.id,own.seatId,id);
        return {inviteId:id,notifyUids:[p.targetUid]};
      }
      let invitation=null,inviteRef=null,fromIndex=null,toIndex=null,invitedRoom=null;
      if(['accept','decline','revoke'].includes(p.action)){
        inviteRef=ref(db,C.invitations,p.inviteId);invitation=await read(tx,inviteRef);
        const expected=p.action==='revoke'?invitation?.fromUid:invitation?.toUid;
        if(expected!==uid||invitation.status!=='pending'||invitation.expiresAtMs<=at)fail('邀請不存在、已處理或過期',404);
        [fromIndex,toIndex]=await Promise.all([inviteIndex(tx,db,invitation.fromUid,at),inviteIndex(tx,db,invitation.toUid,at)]);
        if(p.action==='accept'){
          const peer=await read(tx,ref(db,'users',invitation.fromUid));
          if(!mutual(user,peer,uid,invitation.fromUid))fail('好友關係已變更',403);
          invitedRoom=await read(tx,ref(db,C.rooms,invitation.roomId));
          if(!active(invitedRoom,at)||invitedRoom.hostUid!==invitation.fromUid||invitedRoom.members.length!==1)fail('房間已失效或已滿',409);
        }
      }
      function finishInvite(status){
        tx.set(inviteRef,{...invitation,status,resolvedAtMs:at});
        for(const index of [fromIndex,toIndex])tx.set(index.r,{entries:index.entries.filter(x=>x.id!==invitation.id)});
      }
      if(p.action==='decline'||p.action==='revoke'){
        finishInvite(p.action==='decline'?'declined':'revoked');saveReceipt(invitation.roomId,null,invitation.id);
        return {inviteId:invitation.id,notifyUids:[p.action==='decline'?invitation.fromUid:invitation.toUid]};
      }
      let quickIndex=null,quickRoom=null;
      if(p.action==='quick'){
        if(live)fail('請先退出目前的切磋房間',409);
        quickIndex=await discovery(tx,db,p.settings,at);
        const rooms=await Promise.all(quickIndex.entries.map(x=>read(tx,ref(db,C.rooms,x.id))));
        quickRoom=rooms.find(r=>openPublic(r,at)&&r.hostUid!==uid&&bucket(r.settings)===bucket(p.settings))||null;
      }
      if(p.action==='create'||p.action==='quick'&&!quickRoom){
        if(live)fail('請先退出目前的切磋房間',409);
        const roomRef=ref(db,C.rooms,candidate.roomId),indexRef=ref(db,C.codes,codeKey(candidate.code));
        const existing=await read(tx,roomRef),index=await read(tx,indexRef);
        const publicIndex=p.visibility==='public'?(quickIndex||await discovery(tx,db,p.settings,at)):null;
        if(existing||index)return {collision:true};
        const room={...S.createRoom({roomId:candidate.roomId,hostUid:uid,visibility:p.visibility,settings:p.settings,now:at}),
          code:candidate.code,expiresAtMs:at+TTL_MS};
        room.members[0].seatId=seatId;
        tx.set(roomRef,room);tx.set(indexRef,{mode:S.MODE,rulesVersion:S.VERSION,roomId:room.id,expiresAtMs:room.expiresAtMs});
        tx.set(memberRef,{...S.membership(room,uid),seatId});saveReceipt(room.id,seatId);writeDiscovery(tx,publicIndex,room,at);
        return {room:view(room,uid,at)};
      }
      if(['join','join-public','quick','accept'].includes(p.action)){
        if(live){
          if(p.action==='accept'||p.action==='quick'||(p.action==='join-public'&&live.visibility!=='public')||(p.action==='join'?live.code!==p.code:live.id!==p.roomId))fail('請先退出目前的切磋房間',409);
          saveReceipt(live.id,own.seatId);return {room:view(live,uid,at)};
        }
        let room,roomId;
        if(p.action==='join'){
          const index=await read(tx,ref(db,C.codes,codeKey(p.code)));
          if(index?.mode!==S.MODE||index.rulesVersion!==S.VERSION||!safeRoom(index.roomId)||index.expiresAtMs<=at)fail('房間不存在或已過期',404);
          roomId=index.roomId;room=await read(tx,ref(db,C.rooms,roomId));
          if(room?.code!==p.code)fail('房間不存在或已過期',404);
        }else if(p.action==='accept'){room=invitedRoom;roomId=invitation.roomId;}
        else if(p.action==='quick'){room=quickRoom;roomId=room.id;}
        else{roomId=p.roomId;room=await read(tx,ref(db,C.rooms,roomId));}
        if(!active(room,at)||room.id!==roomId||(p.action==='join-public'&&room.visibility!=='public'))fail('房間不存在或已過期',404);
        if(room.visibility==='friends'&&p.action!=='accept'){
          const host=await read(tx,ref(db,'users',room.hostUid));
          if(!mutual(user,host,uid,room.hostUid))fail('房間不存在或已過期',404);
        }
        const roomRef=ref(db,C.rooms,roomId),publicIndex=room.visibility==='public'?(quickIndex||await discovery(tx,db,room.settings,at)):null;
        // Validate the complete existing membership shape before updating it.
        S.memberRoomView(room,room.hostUid);
        if(room.members.length!==1||room.members.some(m=>m.uid===uid))fail('房間已滿或無法加入',409);
        const next={...room,members:[{...room.members[0],ready:false},{uid,team:1,ready:false,seatId}],
          revision:room.revision+1,updatedAtMs:at};
        tx.set(roomRef,next);tx.set(memberRef,{...S.membership(next,uid),seatId});saveReceipt(next.id,seatId,invitation?.id);writeDiscovery(tx,publicIndex,next,at);
        if(invitation)finishInvite('accepted');
        return {room:view(next,uid,at),...(invitation?{inviteId:invitation.id,notifyUids:[invitation.fromUid]}:{})};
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
      const publicIndex=live.visibility==='public'?await discovery(tx,db,live.settings,at):null;
      const next={...live,status:host?'closed':'waiting',
        members:host?live.members:live.members.filter(m=>m.uid!==uid).map(m=>({...m,ready:false})),
        revision:live.revision+1,updatedAtMs:at,...(host?{closedAtMs:at}:{})};
      tx.set(ref(db,C.rooms,live.id),next);tx.set(memberRef,pointer(uid,null));
      for(const peer of peers)if(validPointer(peer.p,peer.uid)&&peer.p.roomId===live.id)tx.set(peer.r,pointer(peer.uid,null));
      saveReceipt(live.id);writeDiscovery(tx,publicIndex,next,at);return {room:null};
    });
    if(!result.collision)return result;
  }
  fail('房間代碼配置失敗，請重試',503);
}
module.exports={COLLECTIONS:C,TTL_MS,INVITE_TTL_MS,MAX_PUBLIC,MAX_INVITES,perform,parse,newCandidate,codeKey,receiptKey};
