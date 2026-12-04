'use strict';
// B11: authenticated clock reads, lazy deadline resolution and settlement.
// B14: authenticated moves and attacks; one isolated settlement.
const S=require('./sparring-contract.cjs'),T=require('./sparring-realtime-rules.cjs');
const {id:receiptId}=require('./sparring-settlement.cjs');
const C=S.COLLECTIONS,fail=T.fail;
const {createHash}=require('node:crypto');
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
async function finalizeIfDue(tx,db,match,room,now,{returnUid=null,advanced=null}={}){
  if(room?.status!=='active')retryConflict(db,'即時切磋房間版本已變更');
  checkRoom(match,room);
  const s=advanced||T.advance(match,now,{flush:returnUid!==null});
  if(s.phase!=='finished')return null;
  if(match.status!=='active')fail('即時切磋場次已終止');
  const rid=receiptId(match.id),rr=ref(db,C.operations,rid);
  if(await read(tx,rr))retryConflict(db,'即時切磋結算版本已變更');
  const result={receiptId:rid,matchId:match.id,roomId:room.id,battleMode:'realtime',
    winner:T.winner(s),reason:s.events.at(-1).type==='ko'?'hp':'time-limit',finishedAtMs:s.finishedAtMs,durationMs:s.durationMs,
    actors:s.actors.map(a=>({uid:a.uid,hp:a.hp,maxHp:a.maxHp}))};
  const receipt={mode:S.MODE,battleMode:'realtime',kind:'settlement',version:1,matchId:match.id,roomId:room.id,
    seats:room.members.map(m=>({uid:m.uid,seatId:m.seatId})),result};
  const next={...match,status:'finished',realtime:s,result,revision:match.revision+1,updatedAtMs:Math.max(now,s.finishedAtMs)};
  const nextRoom={...require('./sparring-series.cjs').finish(room,result),status:'finished',returnedUids:returnUid?[returnUid]:[],revision:room.revision+1,updatedAtMs:Math.max(now,s.finishedAtMs)};
  tx.set(rr,receipt);require('./sparring-history.cjs').write(tx,db,match,receipt);tx.set(ref(db,C.matches,match.id),next);tx.set(ref(db,C.rooms,room.id),nextRoom);
  return {match:next,room:nextRoom};
}
function authorizeFinished(match,receipt,uid,seatId){
  if(!receipt||receipt.mode!==S.MODE||receipt.battleMode!=='realtime'||receipt.kind!=='settlement'||receipt.version!==1||
    receipt.matchId!==match.id||receipt.roomId!==match.roomId||receipt.result?.receiptId!==receiptId(match.id)||
    JSON.stringify(receipt.result)!==JSON.stringify(match.result)||match.realtime.phase!=='finished')fail('即時切磋結算資料不一致');
  if(!receipt.seats?.some(s=>s.uid===uid&&s.seatId===seatId))fail('非此場次席位',403);
}
async function perform(db,uid,input,{clock=Date.now}={},action='state'){
  const Release=require('./sparring-release-policy.cjs').policy;Release.guard(db,uid);
  const moving=action==='move',attacking=action==='attack',command=moving||attacking;
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!(command?['matchId','seatId','operationId','x','y','expectedPositionRevision',...(attacking?['skillId','first']:[])]:['matchId','seatId','knownRevision']).includes(k))||
    typeof input.matchId!=='string'||!/^sparring-match-[a-f0-9]{32}$/.test(input.matchId)||
    typeof input.seatId!=='string'||!/^[a-f0-9]{64}$/.test(input.seatId))fail('即時切磋請求格式錯誤',400);
  if(typeof uid!=='string'||!/^[^/\x00-\x1f\x7f]{1,128}$/.test(uid)||['.','..'].includes(uid))fail('登入身分無效',401);
  if(!command&&input.knownRevision!==undefined&&(!Number.isSafeInteger(input.knownRevision)||input.knownRevision<0))fail('即時切磋版本無效',400);
  if(command&&(typeof input.operationId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(input.operationId)||
    !Number.isSafeInteger(input.x)||!Number.isSafeInteger(input.y)||input.x<0||input.y<0||input.x>10||input.y>8||
    !Number.isSafeInteger(input.expectedPositionRevision)||input.expectedPositionRevision<0))fail('即時切磋移動格式錯誤',400);
  if(attacking&&(typeof input.skillId!=='string'||!/^[a-z0-9-]{1,64}$/.test(input.skillId)||
    (input.first!==undefined&&(!input.first||typeof input.first!=='object'||Array.isArray(input.first)||
      Object.keys(input.first).some(k=>!['x','y'].includes(k))||!Number.isSafeInteger(input.first.x)||!Number.isSafeInteger(input.first.y)||
      input.first.x<0||input.first.y<0||input.first.x>10||input.first.y>8))))fail('即時切磋攻擊格式錯誤',400);
  const kind='realtime-'+action;
  const fingerprint=command?createHash('sha256').update(JSON.stringify([kind+'-v1',input.seatId,input.x,input.y,input.expectedPositionRevision,
    ...(attacking?[input.skillId,input.first?[input.first.x,input.first.y]:null]:[])])).digest('hex'):null;
  const result=await db.runTransaction(async tx=>{
    const now=clock();if(!Number.isSafeInteger(now)||now<0)fail('伺服器時間異常',500);
    const mr=ref(db,C.matches,input.matchId),match=await read(tx,mr);
    if(!match||match.id!==input.matchId||match.settings?.battleMode!=='realtime'||!['active','finished'].includes(match.status)||
      match.expiresAtMs<=now)fail('即時切磋場次已失效',410);
    Release.match(match);
    T.validate(match);
    const user=await read(tx,ref(db,'users',uid));
    if(!user||(user.uid!==undefined&&user.uid!==uid))fail('登入身分無效',403);
    const opRef=command?ref(db,C.operations,S.operationReceiptId(match.id,uid,input.operationId)):null;
    const previous=opRef?await read(tx,opRef):null;
    const replay=current=>{
      if(!previous)return null;
      if(previous.mode!==S.MODE||previous.kind!==kind||previous.version!==1||previous.matchId!==match.id||previous.uid!==uid||previous.seatId!==input.seatId||previous.fingerprint!==fingerprint)fail('操作代碼已用於不同請求');
      const event=current.realtime.events[previous.event?.sequence-1];
      if(!event||JSON.stringify(event)!==JSON.stringify(previous.event))retryConflict(db,'即時切磋操作版本已變更');
      return {state:T.view(current,uid,now),operation:previous.event,replayed:true};
    };
    if(match.status==='finished'){
      const receipt=await read(tx,ref(db,C.operations,receiptId(match.id)));
      if(!receipt)retryConflict(db,'即時切磋結算版本已變更');
      authorizeFinished(match,receipt,uid,input.seatId);
      return command?(replay(match)||{ended:true}):T.view(match,uid,now);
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
    // Resolve due direct casts before the next command. For movement or
    // another cast by the same actor, flush the accepted cast first.
    // Exact retries never force a pending attack to resolve prematurely.
    let next=T.advance(match,now,{flush:command&&!previous&&(moving||match.realtime.pendingAttack?.uid===uid)});
    let event=null,rejected=null;
    const changed=()=>next!==match.realtime;
    const current=()=>changed()?{...match,realtime:next,revision:match.revision+1,updatedAtMs:now}:match;
    if(next.phase==='active'&&command&&!previous){
      try{if(moving){const priorSequence=next.sequence;next=T.move(current(),uid,input,now);event=next.events.find(e=>e.sequence>priorSequence&&e.type==='move'&&e.uid===uid);}
      else{
        let result=T.attack(current(),uid,input,now);
        if(result.flushFirst){
          next=T.advance(current(),now,{flush:true});
          if(next.phase==='active')result=T.attack(current(),uid,input,now);
        }
        if(result.next){next=result.next;event=result.event;}
      }}catch(error){if(error.status!==409||!changed())throw error;rejected=error.message;}
    }
    let updated;
    if(next.phase==='finished'){
      const done=await finalizeIfDue(tx,db,match,room,now,{advanced:next});updated=done.match;
    }else{
      updated=current();
      if(changed())tx.set(mr,updated);
    }
    if(!command){
      const v=T.view(updated,uid,now);
      // No cached response can bypass authorization or advancing due effects.
      // Terminal state always includes the immutable settlement.
      if(v.phase==='active'&&input.knownRevision===v.revision)return {
        unchanged:true,viewerUid:uid,matchId:v.matchId,battleMode:'realtime',phase:v.phase,
        revision:v.revision,sequence:v.sequence,serverNowMs:v.serverNowMs,elapsedMs:v.elapsedMs,remainingMs:v.remainingMs,nextSyncAtMs:v.nextSyncAtMs,
        actors:v.actors.map(a=>({uid:a.uid,stamina:a.stamina,nextStaminaAtMs:a.nextStaminaAtMs,focusUntilMs:a.focusUntilMs,...(a.bowSlowUntilMs?{bowSlowUntilMs:a.bowSlowUntilMs}:{})}))
      };
      return v;
    }
    const repeated=replay(updated);if(repeated)return repeated;
    if(rejected)return {rejected};
    if(!event)return {ended:true};
    tx.set(opRef,{mode:S.MODE,kind,version:1,matchId:match.id,uid,seatId:input.seatId,fingerprint,event});
    return {state:T.view(updated,uid,now),operation:event,replayed:false};
  });
  if(result.rejected)fail(result.rejected);
  if(result.ended)fail('即時切磋場次已結束');
  return result;
}
const state=(db,uid,input,opts)=>perform(db,uid,input,opts,'state');
const move=(db,uid,input,opts)=>perform(db,uid,input,opts,'move');
const attack=(db,uid,input,opts)=>perform(db,uid,input,opts,'attack');
module.exports={state,move,attack,finalizeIfDue,retryConflict};
