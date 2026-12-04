'use strict';
const Rooms=require('./sparring-room-service.cjs');
const Quiz=require('./sparring-quiz-service.cjs');
const Realtime=require('./sparring-realtime-service.cjs');
const {policy,ACTIVE}=require('./sparring-release-policy.cjs');
const C=Rooms.COLLECTIONS;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).every(k=>keys.includes(k));
const validRoom=v=>typeof v==='string'&&/^sparring-room-[a-f0-9]{32}$/.test(v);
const validMatch=v=>typeof v==='string'&&/^sparring-match-[a-f0-9]{32}$/.test(v);
const validSeat=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const roomActions=new Set(['status','list-public','list-friends','list-invites','create','join','join-public','quick','invite','accept','decline','revoke','set-settings','ready','start','leave','rematch-offer','rematch-accept','rematch-decline','rematch-cancel']);
function createRpc({db,uid,send,hub=null,generateQuestion=null,guard=policy.guard,rooms=Rooms,quiz=Quiz,realtime=Realtime,clock=Date.now}){
  const watches=new Map(),watchEpoch={room:0,match:0};
  let stopped=false;
  function unwatch(key){
    const record=watches.get(key);if(!record)return;
    watches.delete(key);record.cancel?.();clearTimeout(record.expiry);
  }
  function stop(){stopped=true;for(const key of watches.keys())unwatch(key);}
  function watch(key,ref,deliver,expiresAtMs){
    unwatch(key);
    if(stopped)return;
    const record={cancel:null,expiry:null};watches.set(key,record);
    const current=()=>!stopped&&watches.get(key)===record;
    const end=(status=410)=>{if(current()){unwatch(key);send({type:'event',channel:key,error:'切磋訂閱已結束',status});}};
    if(Number.isFinite(expiresAtMs)){record.expiry=setTimeout(()=>end(),Math.max(0,expiresAtMs-clock()));record.expiry.unref?.();}
    try{record.cancel=ref.onSnapshot(snap=>{if(!current())return;try{deliver(snap.exists?snap.data():null,end);}catch(_){end(503);}},()=>end(503));if(!current())record.cancel?.();}
    catch(error){unwatch(key);throw error;}
  }
  async function dispatch(method,body){
    if(stopped)fail('切磋連線已關閉',503);
    guard(db,uid);
    if(!object(body))fail('切磋請求格式錯誤');
    if(method==='capabilities')return {enabled:true,powerModes:['fair'],pilot:ACTIVE.pilot,websocket:true};
    if(method==='question'){
      if(!generateQuestion||!exact(body,['matchId','seatId','prefetchRound'])||!validMatch(body.matchId)||!validSeat(body.seatId)||(body.prefetchRound!==undefined&&(!Number.isSafeInteger(body.prefetchRound)||body.prefetchRound<1)))fail('切磋出題請求格式錯誤');
      return generateQuestion(body);
    }
    if(method==='room'){
      if(!roomActions.has(body.action))fail('不支援的切磋操作');
      const {notifyUids=[],...result}=await rooms.perform(db,uid,body);
      for(const target of notifyUids)try{hub?.push(target,{id:'sparring-'+require('node:crypto').randomUUID(),type:'sparring-invite',createdAtMs:clock()});}catch(_){}
      return {ok:true,...result};
    }
    if(method==='watch-room'){
      if(!exact(body,['roomId','seatId'])||!validRoom(body.roomId)||!validSeat(body.seatId))fail('房間連線資料無效');
      const epoch=++watchEpoch.room;unwatch('room');
      const {room}=await rooms.perform(db,uid,{action:'status'});
      if(stopped||epoch!==watchEpoch.room)fail('訂閱已更新',409);
      if(!room||room.id!==body.roomId||room.seatId!==body.seatId)fail('切磋房間已關閉或席位已變更',410);
      let last=room.revision;
      watch('room',db.collection(C.rooms).doc(room.id),(raw,end)=>{
        if(Number.isSafeInteger(raw?.revision)&&raw.revision<last)return;
        const projected=rooms.streamView(raw,uid,clock());
        if(!projected||projected.id!==room.id||projected.seatId!==room.seatId)return end();
        if(projected.revision<=last)return;
        last=projected.revision;send({type:'event',channel:'room',room:projected});
      },room.expiresAtMs);
      return {ok:true,room};
    }
    if(method==='watch-match'){
      if(!exact(body,['matchId','seatId','battleMode'])||!validMatch(body.matchId)||!validSeat(body.seatId)||!['turnBased','realtime'].includes(body.battleMode))fail('場次連線資料無效');
      const epoch=++watchEpoch.match;unwatch('match');
      const service=body.battleMode==='realtime'?realtime:quiz;
      // Authorize against the current room, seat and settlement before observing.
      const state=await service.state(db,uid,{matchId:body.matchId,seatId:body.seatId});
      if(stopped||epoch!==watchEpoch.match)fail('訂閱已更新',409);
      watch('match',db.collection(C.matches).doc(body.matchId),(raw,end)=>{
        if(!raw||raw.id!==body.matchId||!['pending','active','finished'].includes(raw.status)||raw.expiresAtMs<=clock()||!raw.teams?.some(t=>t.uid===uid))return end();
        // No raw match, private questions, answers or opponent receipts leave the server.
        send({type:'event',channel:'match',matchId:body.matchId,seatId:body.seatId});
      });
      return {ok:true,state};
    }
    if(method==='unwatch'){
      if(!exact(body,['channel'])||!['room','match'].includes(body.channel))fail('不支援的訂閱');
      watchEpoch[body.channel]++;unwatch(body.channel);return {ok:true};
    }
    const [group,action,...rest]=method.split('/');
    if(!rest.length&&group==='quiz'&&['state','answer','command'].includes(action))return {ok:true,state:await quiz[action](db,uid,body)};
    if(!rest.length&&group==='realtime'&&['state','move','attack'].includes(action)){
      const result=await realtime[action](db,uid,body);return action==='state'?{ok:true,state:result}:{ok:true,...result};
    }
    fail('不支援的切磋操作');
  }
  return {dispatch,stop};
}
module.exports={createRpc};
