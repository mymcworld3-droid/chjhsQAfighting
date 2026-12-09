'use strict';
// A4: server-authoritative lobby and pending match reservation. All mutations and receipts commit in
// one transaction in project A. Pending match only; no combat or reward writes.
const crypto=require('node:crypto');
const S=require('./sparring-contract.cjs');
const Release=require('./sparring-release-policy.cjs').policy;
const Power=require('./sparring-power-snapshot.cjs');
const Manuals=require('./public/cultivation/manual-rules.js');
const appearance=(gender,weaponIds)=>({
  gender:gender==='female'?'female':'male',
  weaponIds:(Array.isArray(weaponIds)?weaponIds:[]).slice(0,2).filter(id=>typeof id==='string'&&Object.hasOwn(Manuals.BY_BOOK,id))
});
const lobbyAppearance=(user,manual)=>appearance(user?.storyProgressV1?.gender,Manuals.weaponize(manual).weaponIds);
const matchAppearances=(members,snapshots)=>members.map((m,i)=>({...m,appearance:appearance(snapshots[i].gender,snapshots[i].actor.manualWeaponIds)}));
const Realtime=require('./sparring-realtime-rules.cjs'),RealtimeService=require('./sparring-realtime-service.cjs');
const C=Object.freeze({...S.COLLECTIONS,lobbyReceipts:'sparringLobbyReceipts',discovery:'sparringDiscovery',inviteIndex:'sparringInviteIndex',limits:'sparringRateLimits'});
const TTL_MS=2*60*60*1000,INVITE_TTL_MS=2*60*1000,MAX_PUBLIC=32,MAX_INVITES=20;
const BUCKETS=['turnBased-fair','turnBased-free','realtime-fair','realtime-free'];
const History=require('./sparring-history.cjs'),Series=require('./sparring-series.cjs');
const READ_ACTIONS=new Set(['status','list-public','list-invites','list-friends','list-history']);
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const safeUid=v=>typeof v==='string'&&/^[^/\x00-\x1f\x7f]{1,128}$/.test(v)&&!['.','..'].includes(v);
const safeRoom=v=>typeof v==='string'&&/^sparring-room-[a-f0-9]{32}$/.test(v);
const safeMatch=v=>typeof v==='string'&&/^sparring-match-[a-f0-9]{32}$/.test(v);
const safeVersion=v=>Number.isSafeInteger(v)&&v>=0;
const settingsVersion=r=>r.settingsVersion??0;
const readyVersion=m=>m.readyVersion??0;
const resetReady=m=>({...m,ready:false,readyVersion:readyVersion(m)+1});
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
    'list-invites':['action'],'list-friends':['action'],'list-history':['action','cursor','limit'],invite:['action','operationId','roomId','targetUid'],
    accept:['action','operationId','inviteId'],decline:['action','operationId','inviteId'],revoke:['action','operationId','inviteId'],
    'set-settings':['action','operationId','roomId','seatId','expectedRevision','settings'],
    ready:['action','operationId','roomId','seatId','settingsVersion','readyVersion','ready'],
    start:['action','operationId','roomId','seatId','expectedRevision'],
    'rematch-offer':['action','operationId','roomId','seatId','matchId','expectedRevision'],
    'rematch-accept':['action','operationId','roomId','seatId','matchId','offerId'],
    'rematch-decline':['action','operationId','roomId','seatId','matchId','offerId'],
    'rematch-cancel':['action','operationId','roomId','seatId','matchId','offerId']};
  if(!Object.hasOwn(fields,action)||Object.keys(body).some(k=>!fields[action].includes(k)))fail('切磋操作不支援');
  if(action==='list-history')return {action,...History.options(body)};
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
    if(action.startsWith('rematch-')){
      if(!safeMatch(body.matchId))fail('場次識別碼無效');p.matchId=body.matchId;
      if(action==='rematch-offer'){if(!safeVersion(body.expectedRevision))fail('房間版本無效');p.expectedRevision=body.expectedRevision;}
      else {if(!safeSeat(body.offerId))fail('再戰邀請無效');p.offerId=body.offerId;}
    }else if(action==='set-settings'||action==='start'){
      if(!safeVersion(body.expectedRevision))fail('房間版本無效');p.expectedRevision=body.expectedRevision;
      if(action==='set-settings'){
        if(!body.settings||!Object.keys(S.DEFAULT_SETTINGS).every(k=>Object.hasOwn(body.settings,k)))fail('必須提供完整房間設定');
        p.settings=S.normalizeSettings(body.settings);
      }
    }else if(action==='ready'){
      if(!safeVersion(body.settingsVersion)||!safeVersion(body.readyVersion)||typeof body.ready!=='boolean')fail('準備資料無效');
      p.settingsVersion=body.settingsVersion;p.readyVersion=body.readyVersion;p.ready=body.ready;
    }
  }
  return p;
}
function active(room,now){
  return room?.mode===S.MODE&&room.rulesVersion===S.VERSION&&safeRoom(room.id)&&
    ['private','public','friends'].includes(room.visibility)&&((['waiting','ready'].includes(room.status)&&room.matchId===null)||(['active','finished'].includes(room.status)&&safeMatch(room.matchId)))&&
    safeCode(room.code)&&Number.isSafeInteger(room.expiresAtMs)&&room.expiresAtMs>now;
}
const assembling=(room,at)=>active(room,at)&&room.matchId===null&&['waiting','ready'].includes(room.status);
function belongs(room,uid,now){
  return active(room,now)&&Array.isArray(room.members)&&room.members.some(m=>m.uid===uid)&&!(room.returnedUids||[]).includes(uid);
}
function view(room,uid,now){
  if(!belongs(room,uid,now)||!Release.allowedRoom(room)||!Release.allows(uid))return null;
  // Code is deliberately visible only to authenticated current members.
  const projected=S.memberRoomView(room,uid);
  projected.members=projected.members.map((m,i)=>room.members[i].appearance?
    {...m,appearance:appearance(room.members[i].appearance.gender,room.members[i].appearance.weaponIds)}:m);
  return {...projected,code:room.code,expiresAtMs:room.expiresAtMs,
    seatId:room.members.find(m=>m.uid===uid).seatId,settingsVersion:settingsVersion(room),
    readyVersion:readyVersion(room.members.find(m=>m.uid===uid)),...(room.matchId?Series.project(room,uid,now):{}),...(room.matchId?{matchStatus:room.status==='finished'?'finished':room.realtimeVersion===Realtime.VERSION?'active':'pending',powerCaptured:room.powerSnapshotVersion===Power.VERSION}:{})};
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
const openPublic=(room,at)=>assembling(room,at)&&room.visibility==='public'&&room.members.length===1;
const validIndex=(data,at)=>Array.isArray(data?.entries)?data.entries.filter(x=>safeRoom(x?.id)&&Number.isSafeInteger(x.expiresAtMs)&&x.expiresAtMs>at).slice(0,MAX_PUBLIC):[];
async function discovery(tx,db,settings,at){
  const r=ref(db,C.discovery,bucket(settings)),data=await read(tx,r);
  return {r,entries:validIndex(data,at)};
}
function writeDiscovery(tx,index,room,at){
  if(!index)return;
  const entries=index.entries.filter(x=>x.id!==room.id);
  if(assembling(room,at)&&room.visibility==='public'){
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
const newMatch=()=>({matchId:'sparring-match-'+crypto.randomBytes(16).toString('hex'),seed:crypto.randomBytes(16).toString('hex')});
async function perform(db,uid,body,{now=Date.now,makeCandidate=newCandidate,makeMatch=newMatch}={}){
  if(!safeUid(uid))fail('登入身分無效',401);
  Release.guard(db,uid);
  const p=parse(body),at=now();
  if(p.settings)Release.settings(p.settings);
  if(p.action==='invite')Release.peer(p.targetUid);
  if(!Number.isSafeInteger(at)||at<0||at>Number.MAX_SAFE_INTEGER-TTL_MS)fail('伺服器時間異常',500);
  await rateLimit(db,uid,p.action,at);
  if(p.action==='list-history')return History.list(db,uid,p);
  const memberRef=ref(db,C.memberships,uid),userRef=ref(db,'users',uid);
  const receiptRef=p.operationId?ref(db,C.lobbyReceipts,receiptKey(uid,p.operationId)):null;
  const fingerprint=receiptRef?hash(p):null;
  for(let attempt=0;attempt<8;attempt++){
    const candidate=['create','quick'].includes(p.action)?makeCandidate():null;
    if(candidate&&(!safeRoom(candidate.roomId)||!safeCode(candidate.code)))fail('房間識別碼異常',500);
    const matchCandidate=['start','rematch-accept'].includes(p.action)?makeMatch():null;
    if(matchCandidate&&(!safeMatch(matchCandidate.matchId)||!(/^[a-f0-9]{32}$/).test(matchCandidate.seed)))fail('場次識別碼異常',500);
    const result=await db.runTransaction(async tx=>{
      const user=await read(tx,userRef);
      if(!user)fail('找不到玩家資料',404);
      const own=await read(tx,memberRef);
      const current=validPointer(own,uid)?await read(tx,ref(db,C.rooms,own.roomId)):null;
      const live=belongs(current,uid,at)&&current.id===own.roomId&&
        current.members.some(m=>m.uid===uid&&m.seatId===own.seatId)?current:null;
      if(current?.mode===S.MODE)Release.room(current);
      const previous=receiptRef?await read(tx,receiptRef):null;
      if(previous){
        if(previous.fingerprint!==fingerprint||previous.uid!==uid)fail('操作代碼已用於不同請求',409);
        // A lost response never creates/rejoins/leaves a second time. Never
        // disclose a previous room after membership ended or a code expired.
        return {room:!['leave','decline','revoke','invite'].includes(previous.action)&&live?.id===previous.roomId&&own.seatId===previous.seatId?view(live,uid,at):null,replayed:true,...(previous.inviteId?{inviteId:previous.inviteId}: {})};
      }
      if(p.action==='status'){
        // Reconcile the realtime absolute deadline even if the room TTL has
        // already elapsed. No recurring server timer or heartbeat write.
        if(current?.mode===S.MODE&&current.status==='active'&&current.realtimeVersion===Realtime.VERSION&&
          safeMatch(current.matchId)&&current.members?.some(m=>m.uid===uid&&m.seatId===own?.seatId)){
          const match=await read(tx,ref(db,C.matches,current.matchId));
          if(!match||match.status!=='active')RealtimeService.retryConflict(db,'即時切磋場次版本已變更');
          const done=await RealtimeService.finalizeIfDue(tx,db,match,current,at);
          if(done){if(!live)tx.set(memberRef,pointer(uid,null));return {room:view(done.room,uid,at)};}
        }
        if(current?.mode===S.MODE&&current.status==='active'&&current.settings?.battleMode==='turnBased'&&safeMatch(current.matchId)&&current.members?.some(m=>m.uid===uid&&m.seatId===own?.seatId)){
          const match=await read(tx,ref(db,C.matches,current.matchId));
          if(match?.status!=='pending')RealtimeService.retryConflict(db,'切磋場次版本已變更');
          // Preserve room TTL for a reservation never entered by either player.
          // An already entered match must settle, even after its room expires.
          const done=live||match.quiz?await require('./sparring-quiz-service.cjs').reconcileRoom(tx,db,match,current,at):null;
          if(done){if(!live)tx.set(memberRef,pointer(uid,null));return {room:view(done,uid,at)};}
        }
        if(!live&&current?.mode===S.MODE&&current.status==='active'&&safeMatch(current.matchId)&&current.expiresAtMs<=at&&current.members?.some(m=>m.uid===uid&&m.seatId===own?.seatId)){
          const mr=ref(db,C.matches,current.matchId),draft=await read(tx,mr);
          if(draft?.status==='pending'&&draft.roomId===current.id){
            tx.set(mr,{...draft,status:'expired',revision:draft.revision+1,updatedAtMs:at});
            tx.set(ref(db,C.rooms,current.id),{...current,status:'expired',revision:current.revision+1,updatedAtMs:at});
          }
        }
        if(own&&!live)tx.set(memberRef,pointer(uid,null));
        return {room:view(live,uid,at)};
      }
      const saveReceipt=(roomId,seatId=null,inviteId=null)=>tx.set(receiptRef,{mode:S.MODE,rulesVersion:S.VERSION,uid,
        action:p.action,fingerprint,roomId,seatId,createdAtMs:at,...(inviteId?{inviteId}:{})});
      const seatId=receiptKey(uid,p.operationId);
      if(p.action==='list-public'){
        const indexes=await Promise.all(BUCKETS.map(async key=>validIndex(await read(tx,ref(db,C.discovery,key)),at)));
        const rooms=await Promise.all(indexes.flat().map(x=>read(tx,ref(db,C.rooms,x.id))));
        return {rooms:rooms.filter(r=>openPublic(r,at)&&r.hostUid!==uid&&Release.allowedRoom(r)).map(publicView)};
      }
      if(p.action==='list-friends'){
        const peers=[...new Set(Array.isArray(user.friends)?user.friends.filter(v=>safeUid(v)&&v!==uid&&Release.allows(v)):[])].slice(0,100);
        const users=await Promise.all(peers.map(v=>read(tx,ref(db,'users',v))));
        return {friends:peers.flatMap((v,i)=>mutual(user,users[i],uid,v)?[{uid:v,name:name(users[i])}]:[])};
      }
      if(p.action==='list-invites'){
        const index=await inviteIndex(tx,db,uid,at);
        const items=await Promise.all(index.entries.map(x=>read(tx,ref(db,C.invitations,x.id))));
        const invites=[];
        for(const i of items){
          if(!i||i.status!=='pending'||i.expiresAtMs<=at||![i.fromUid,i.toUid].includes(uid)||!Release.allows(i.fromUid)||!Release.allows(i.toUid))continue;
          const [r,peer]=await Promise.all([read(tx,ref(db,C.rooms,i.roomId)),read(tx,ref(db,'users',i.fromUid===uid?i.toUid:i.fromUid))]);
          if(assembling(r,at)&&Release.allowedRoom(r)&&settingsVersion(r)===(i.settingsVersion??0)&&r.hostUid===i.fromUid&&r.members.length===1&&mutual(user,peer,uid,i.fromUid===uid?i.toUid:i.fromUid))invites.push(inviteView(i,uid));
        }
        return {invites};
      }
      if(p.action==='invite'){
        if(!assembling(live,at)||live.id!==p.roomId||live.hostUid!==uid||live.members.length!==1||p.targetUid===uid)fail('僅未滿房間的房主可邀請好友',409);
        const peer=await read(tx,ref(db,'users',p.targetUid));
        if(!mutual(user,peer,uid,p.targetUid))fail('僅可邀請雙方已確認的好友',403);
        const pairRef=ref(db,C.invitations,hash(['sparring-invite-pair',live.id,uid,p.targetUid]));
        const pair=await read(tx,pairRef),existing=pair?.id?await read(tx,ref(db,C.invitations,pair.id)):null;
        const id=hash(['sparring-invite',live.id,uid,p.targetUid,p.operationId]),r=ref(db,C.invitations,id);
        if(existing&&existing.expiresAtMs>at&&(existing.settingsVersion??0)===settingsVersion(live)){
          if(existing.status!=='pending')fail('此邀請已處理，請稍後再試',409);
          saveReceipt(live.id,own.seatId,existing.id);return {inviteId:existing.id,replayed:true};
        }
        const [from,to]=await Promise.all([inviteIndex(tx,db,uid,at),inviteIndex(tx,db,p.targetUid,at)]);
        if(from.entries.filter(x=>x.id!==existing?.id).length>=MAX_INVITES||to.entries.filter(x=>x.id!==existing?.id).length>=MAX_INVITES)fail('待處理邀請已達上限',429);
        const expiresAtMs=Math.min(at+INVITE_TTL_MS,live.expiresAtMs);
        const i={id,fromUid:uid,toUid:p.targetUid,fromName:name(user),toName:name(peer),roomId:live.id,
          settings:live.settings,settingsVersion:settingsVersion(live),status:'pending',createdAtMs:at,expiresAtMs};
        if(existing?.status==='pending')tx.set(ref(db,C.invitations,existing.id),{...existing,status:'revoked',resolvedAtMs:at});
        tx.set(r,i);tx.set(pairRef,{id,expiresAtMs});for(const index of [from,to])tx.set(index.r,{entries:[...index.entries.filter(x=>x.id!==id&&x.id!==existing?.id),{id,expiresAtMs}]});
        saveReceipt(live.id,own.seatId,id);
        return {inviteId:id,notifyUids:[p.targetUid]};
      }
      let invitation=null,inviteRef=null,fromIndex=null,toIndex=null,invitedRoom=null;
      if(['accept','decline','revoke'].includes(p.action)){
        inviteRef=ref(db,C.invitations,p.inviteId);invitation=await read(tx,inviteRef);
        const expected=p.action==='revoke'?invitation?.fromUid:invitation?.toUid;
        if(expected!==uid||invitation.status!=='pending'||invitation.expiresAtMs<=at||!Release.allows(invitation.fromUid)||!Release.allows(invitation.toUid))fail('邀請不存在、已處理或過期',404);
        [fromIndex,toIndex]=await Promise.all([inviteIndex(tx,db,invitation.fromUid,at),inviteIndex(tx,db,invitation.toUid,at)]);
        if(p.action==='accept'){
          const peer=await read(tx,ref(db,'users',invitation.fromUid));
          if(!mutual(user,peer,uid,invitation.fromUid))fail('好友關係已變更',403);
          invitedRoom=await read(tx,ref(db,C.rooms,invitation.roomId));
          if(!assembling(invitedRoom,at)||settingsVersion(invitedRoom)!==(invitation.settingsVersion??0)||invitedRoom.hostUid!==invitation.fromUid||invitedRoom.members.length!==1)fail('房間已失效或已滿',409);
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
        quickRoom=rooms.find(r=>openPublic(r,at)&&Release.allowedRoom(r)&&r.hostUid!==uid&&bucket(r.settings)===bucket(p.settings)&&S.normalizeSettings(r.settings).series===p.settings.series)||null;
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
        room.members[0].appearance=lobbyAppearance(user,await read(tx,ref(db,'tacticalManuals',uid)));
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
        if(!assembling(room,at)||room.id!==roomId||(p.action==='join-public'&&room.visibility!=='public'))fail('房間不存在或已過期',404);
        Release.room(room);
        if(room.visibility==='friends'&&p.action!=='accept'){
          const host=await read(tx,ref(db,'users',room.hostUid));
          if(!mutual(user,host,uid,room.hostUid))fail('房間不存在或已過期',404);
        }
        const roomRef=ref(db,C.rooms,roomId),publicIndex=room.visibility==='public'?(quickIndex||await discovery(tx,db,room.settings,at)):null;
        // Validate the complete existing membership shape before updating it.
        S.memberRoomView(room,room.hostUid);
        if(room.members.length!==1||room.members.some(m=>m.uid===uid))fail('房間已滿或無法加入',409);
        const art=lobbyAppearance(user,await read(tx,ref(db,'tacticalManuals',uid)));
        const next={...room,members:[resetReady(room.members[0]),{uid,team:1,ready:false,seatId,readyVersion:0,appearance:art}],status:'waiting',
          revision:room.revision+1,updatedAtMs:at};
        tx.set(roomRef,next);tx.set(memberRef,{...S.membership(next,uid),seatId});saveReceipt(next.id,seatId,invitation?.id);writeDiscovery(tx,publicIndex,next,at);
        if(invitation)finishInvite('accepted');
        return {room:view(next,uid,at),...(invitation?{inviteId:invitation.id,notifyUids:[invitation.fromUid]}:{})};
      }
      if(p.action.startsWith('rematch-')){
        if(!live||live.id!==p.roomId||own.seatId!==p.seatId||live.matchId!==p.matchId||live.status!=='finished'||(live.returnedUids||[]).length)fail('再戰場次或席位已變更',409);
        const old=await read(tx,ref(db,C.matches,live.matchId));
        const Settlement=require('./sparring-settlement.cjs');
        const receipt=await read(tx,ref(db,C.operations,Settlement.id(live.matchId)));
        if(old?.status!=='finished'||old.roomId!==live.id||!receipt||receipt.kind!=='settlement'||receipt.mode!==S.MODE||
          JSON.stringify(receipt.result)!==JSON.stringify(old.result)||receipt.seats?.length!==2||
          live.members.some(m=>!receipt.seats.some(s=>s.uid===m.uid&&s.seatId===m.seatId)))RealtimeService.retryConflict(db,'再戰結算版本已變更');
        const o=Series.offer(live,at);
        let next={...live,revision:live.revision+1,updatedAtMs:at};
        if(p.action==='rematch-offer'){
          if(o||p.expectedRevision!==live.revision)fail('再戰邀請或房間版本已變更',409);
          next.rematch={id:receiptKey(uid,p.operationId),matchId:live.matchId,uid,expiresAtMs:Math.min(live.expiresAtMs,at+Series.OFFER_MS)};
        }else{
          if(!o||o.id!==p.offerId)fail('再戰邀請已失效',409);
          if(p.action==='rematch-cancel'){if(o.uid!==uid)fail('僅邀請者可取消',403);next.rematch=null;}
          else if(p.action==='rematch-decline'){if(o.uid===uid)fail('不可拒絕自己的邀請',403);next.rematch=null;}
          else{
            if(o.uid===uid)fail('需由另一位玩家同意',403);
            const matchRef=ref(db,C.matches,matchCandidate.matchId);
            if(await read(tx,matchRef))return {collision:true};
            const records=[],members=[],pointers=[];
            for(const m of live.members){
              const ptrRef=ref(db,C.memberships,m.uid),ptr=await read(tx,ptrRef);
              if(!validPointer(ptr,m.uid)||ptr.roomId!==live.id||ptr.seatId!==m.seatId)RealtimeService.retryConflict(db,'再戰成員席位已變更');
              const player=m.uid===uid?user:await read(tx,ref(db,'users',m.uid)),manual=await read(tx,ref(db,'tacticalManuals',m.uid));
              const newSeat=hash(['sparring-rematch-seat',matchCandidate.matchId,m.uid]);
              members.push({...m,seatId:newSeat,ready:true,readyVersion:readyVersion(m)+1});
              records.push({uid:m.uid,seatId:newSeat,user:player,manual});pointers.push({r:ptrRef,uid:m.uid,seatId:newSeat});
            }
            const score=live.seriesScore||Series.finish(live,old.result).seriesScore;
            const base={...live,status:'ready',matchId:null,members,expiresAtMs:at+TTL_MS,returnedUids:[],rematch:null,
              seriesScore:score.complete?Series.empty():score};
            let draft=S.createMatchDraft(base,{...matchCandidate,now:at});
            draft={...draft,expiresAtMs:base.expiresAtMs,settingsVersion:settingsVersion(base),powerSnapshotVersion:Power.VERSION,
              powerSnapshots:Power.createPair(base,records),powerCapturedAtMs:at};
            next={...base,status:'active',matchId:draft.id,powerSnapshotVersion:Power.VERSION,members:matchAppearances(base.members,draft.powerSnapshots),revision:live.revision+1,updatedAtMs:at};
            if(draft.settings.battleMode==='realtime'){draft={...draft,status:'active',realtime:Realtime.initial(draft,at)};next.realtimeVersion=Realtime.VERSION;}
            tx.set(matchRef,draft);
            for(const ptr of pointers)tx.set(ptr.r,{...pointer(ptr.uid,live.id),seatId:ptr.seatId});
          }
        }
        tx.set(ref(db,C.rooms,live.id),next);
        saveReceipt(live.id,next.members.find(m=>m.uid===uid).seatId);
        return {room:view(next,uid,at)};
      }
      // Lobby mutations are bound to the current seat, not just the UID.
      if(['set-settings','ready','start'].includes(p.action)){
        if(!live||live.id!==p.roomId||own.seatId!==p.seatId)fail('房間或席位已變更，請重新整理',409);
        S.memberRoomView(live,uid);
        if(p.action!=='ready'&&live.hostUid!==uid)fail('僅房主可執行此操作',403);
        if(!assembling(live,at))fail('場次已建立，不能修改設定或準備',409);
        const me=live.members.find(m=>m.uid===uid);
        let next={...live,revision:live.revision+1,updatedAtMs:at};
        let oldIndex=null,newIndex=null,draft=null,matchRef=null;
        if(p.action==='ready'){
          if(settingsVersion(live)!==p.settingsVersion||readyVersion(me)!==p.readyVersion)fail('設定或準備狀態已變更，請重新整理',409);
          if(live.members.length!==2)fail('需有兩位玩家才能準備',409);
          if(me.ready===p.ready){saveReceipt(live.id,own.seatId);return {room:view(live,uid,at)};}
          const art=lobbyAppearance(user,await read(tx,ref(db,'tacticalManuals',uid)));
          next.members=live.members.map(m=>m.uid===uid?{...m,ready:p.ready,readyVersion:readyVersion(m)+1,appearance:art}:m);
          next.status=next.members.every(m=>m.ready)?'ready':'waiting';
        }else{
          if(live.revision!==p.expectedRevision)fail('房間版本已變更，請重新整理',409);
          if(p.action==='set-settings'){
            if(JSON.stringify(S.normalizeSettings(live.settings))===JSON.stringify(p.settings)){
              saveReceipt(live.id,own.seatId);return {room:view(live,uid,at)};
            }
            next={...next,settings:p.settings,settingsVersion:settingsVersion(live)+1,status:'waiting',members:live.members.map(resetReady)};
            if(live.visibility==='public'&&bucket(live.settings)!==bucket(next.settings)){
              oldIndex=await discovery(tx,db,live.settings,at);newIndex=await discovery(tx,db,next.settings,at);
            }
          }else{
            // Reserve the match and freeze both players' validated equipment
            // and power in the same transaction. No actors/clocks start yet.
            draft=S.createMatchDraft(live,{...matchCandidate,now:at});
            matchRef=ref(db,C.matches,draft.id);
            const existing=await read(tx,matchRef);
            if(existing)return {collision:true};
            const records=[];
            for(const m of live.members){
              const ptr=await read(tx,ref(db,C.memberships,m.uid));
              if(!validPointer(ptr,m.uid)||ptr.roomId!==live.id||ptr.seatId!==m.seatId)fail('成員席位已變更',409);
              const player=m.uid===uid?user:await read(tx,ref(db,'users',m.uid));
              const manual=await read(tx,ref(db,'tacticalManuals',m.uid));
              records.push({uid:m.uid,seatId:ptr.seatId,user:player,manual});
            }
            const powerSnapshots=Power.createPair(live,records);
            draft={...draft,expiresAtMs:live.expiresAtMs,settingsVersion:settingsVersion(live),
              powerSnapshotVersion:Power.VERSION,powerSnapshots,powerCapturedAtMs:at};
            next={...next,status:'active',matchId:draft.id,powerSnapshotVersion:Power.VERSION,members:matchAppearances(live.members,powerSnapshots)};
            if(draft.settings.battleMode==='realtime'){
              const timeline=Realtime.initial(draft,at);
              draft={...draft,status:'active',realtime:timeline};
              next.realtimeVersion=Realtime.VERSION;
            }
            if(live.visibility==='public')oldIndex=await discovery(tx,db,live.settings,at);
          }
        }
        tx.set(ref(db,C.rooms,live.id),next);
        if(oldIndex)writeDiscovery(tx,oldIndex,{...live,status:'closed'},at);
        if(newIndex)writeDiscovery(tx,newIndex,next,at);
        if(draft)tx.set(matchRef,draft);
        saveReceipt(live.id,own.seatId);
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
      if(live.status==='finished'){
        const completed=await read(tx,ref(db,C.matches,live.matchId));
        if(completed?.status!=='finished'||completed.roomId!==live.id||!completed.result)fail('結算資料不一致',409);
        const returnedUids=[...new Set([...(live.returnedUids||[]),uid])];
        const closed=live.members.every(m=>returnedUids.includes(m.uid));
        tx.set(ref(db,C.rooms,live.id),{...live,rematch:null,returnedUids,status:closed?'closed':'finished',revision:live.revision+1,updatedAtMs:at,...(closed?{closedAtMs:at}:{})});
        tx.set(memberRef,pointer(uid,null));saveReceipt(live.id);return {room:null};
      }
      const host=live.hostUid===uid,closing=host||live.matchId!==null;
      const peers=closing?await Promise.all(live.members.filter(m=>m.uid!==uid).map(async m=>{
        const r=ref(db,C.memberships,m.uid);return {r,uid:m.uid,p:await read(tx,r)};
      })):[];
      const publicIndex=live.visibility==='public'?await discovery(tx,db,live.settings,at):null;
      const matchRef=live.matchId?ref(db,C.matches,live.matchId):null;
      const draft=matchRef?await read(tx,matchRef):null;
      if(live.realtimeVersion===Realtime.VERSION&&draft?.status==='finished')
        RealtimeService.retryConflict(db,'即時切磋場次版本已變更');
      const realtime=draft?.status==='active'&&draft.settings?.battleMode==='realtime'&&live.realtimeVersion===Realtime.VERSION;
      if(matchRef&&(!draft||(!realtime&&draft.status!=='pending')||draft.roomId!==live.id))fail('場次狀態異常，請重新整理',409);
      if(realtime){
        const done=await RealtimeService.finalizeIfDue(tx,db,draft,live,at,{returnUid:uid});
        if(done){tx.set(memberRef,pointer(uid,null));saveReceipt(live.id);writeDiscovery(tx,publicIndex,done.room,at);return {room:null};}
      }
      // A leave racing the final clock must not turn a completed duel into a
      // cancellation. Evaluate the same server clock within this transaction.
      if(draft?.settings?.battleMode==='turnBased'&&(!draft.quiz||draft.quiz.board?.sparringCombat===true)){
        const Q=require('./sparring-quiz-rules.cjs'),Settlement=require('./sparring-settlement.cjs');
        Q.validateMatch(draft);
        const quiz=Q.advance(draft.quiz||Q.initial(draft,draft.createdAtMs),at);
        if(quiz.phase==='finished'){
          const rr=ref(db,C.operations,Settlement.id(draft.id));
          if(await read(tx,rr))fail('結算資料不一致',409);
          const receipt=Settlement.build(draft,live,quiz,at);
          const next={...Series.finish(live,receipt.result),status:'finished',returnedUids:[uid],revision:live.revision+1,updatedAtMs:at};
          tx.set(rr,receipt);History.write(tx,db,{...draft,quiz,result:receipt.result},receipt);tx.set(matchRef,{...draft,status:'finished',result:receipt.result,quiz,revision:draft.revision+1,updatedAtMs:at});
          tx.set(ref(db,C.rooms,live.id),next);tx.set(memberRef,pointer(uid,null));saveReceipt(live.id);
          writeDiscovery(tx,publicIndex,next,at);return {room:null};
        }
      }
      const next={...live,status:closing?'closed':'waiting',
        members:(closing?live.members:live.members.filter(m=>m.uid!==uid)).map(resetReady),
        revision:live.revision+1,updatedAtMs:at,...(closing?{closedAtMs:at}:{})};
      if(draft)tx.set(matchRef,{...draft,status:'cancelled',...(realtime?{realtime:Realtime.cancel(draft,at)}:{}),revision:draft.revision+1,updatedAtMs:at});
      tx.set(ref(db,C.rooms,live.id),next);tx.set(memberRef,pointer(uid,null));
      for(const peer of peers)if(validPointer(peer.p,peer.uid)&&peer.p.roomId===live.id)tx.set(peer.r,pointer(peer.uid,null));
      saveReceipt(live.id);writeDiscovery(tx,publicIndex,next,at);return {room:null};
    });
    if(!result.collision)return result;
  }
  fail('房間或場次識別碼配置失敗，請重試',503);
}
module.exports={COLLECTIONS:C,TTL_MS,INVITE_TTL_MS,MAX_PUBLIC,MAX_INVITES,perform,parse,newCandidate,codeKey,receiptKey,streamView:view};
