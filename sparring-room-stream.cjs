'use strict';
// Same authenticated POST/SSE protocol as dungeon-room-stream, with sparring
// seat authorization, no clock ticks, no presence writes and bounded leases.
const KEEPALIVE_MS=15000,STREAM_TTL_MS=240000,MAX_PENDING_BYTES=65536;
const MAX_PER_UID=2,MAX_TOTAL=256;
function createLimiter(){
  const counts=new Map();let total=0;
  return uid=>{
    if(total>=MAX_TOTAL||(counts.get(uid)||0)>=MAX_PER_UID)return null;
    total++;counts.set(uid,(counts.get(uid)||0)+1);let done=false;
    return ()=>{if(done)return;done=true;total--;const n=counts.get(uid)-1;if(n)counts.set(uid,n);else counts.delete(uid);};
  };
}
function streamRoom({req,res,ref,uid,initial,project,release=()=>{},clock=Date.now,
  keepaliveMs=KEEPALIVE_MS,ttlMs=STREAM_TTL_MS}){
  let stopped=false,unsubscribe=null,keepalive=null,renew=null,last=-1,latest=initial;
  function stop(){
    if(stopped)return;stopped=true;
    unsubscribe?.();clearInterval(keepalive);clearTimeout(renew);
    req.removeListener?.('aborted',stop);res.removeListener?.('close',stop);
    release();if(!res.destroyed&&!res.writableEnded)res.end();
  }
  function send(packet){
    if(stopped||res.destroyed||res.writableEnded)return stop();
    if((res.writableLength||0)>MAX_PENDING_BYTES)return stop();
    res.write('data: '+JSON.stringify(packet)+'\n\n');
  }
  const fail=(status,error)=>{send({status,error});stop();};
  function deliver(raw){
    if(stopped)return;
    if(Number.isSafeInteger(raw?.revision)&&raw.revision<last)return;
    const room=project(raw,uid,clock());
    if(!room||room.id!==initial.id||room.seatId!==initial.seatId)return fail(410,'切磋房間已關閉、過期或席位已變更');
    if(!Number.isSafeInteger(room.revision)||room.revision<=last)return;
    last=room.revision;latest=room;send({room});
  }
  if(req.aborted||res.destroyed||res.writableEnded){stop();return;}
  try{
    res.set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});
    res.flushHeaders?.();res.on('close',stop);req.on('aborted',stop);
    res.write(': connected\n\n');
    // Initial is already the server's authorized projection, not raw room.
    last=initial.revision;send({room:initial});
    if(stopped)return;
    unsubscribe=ref.onSnapshot(snap=>{try{deliver(snap.exists?snap.data():null);}catch(_){fail(503,'切磋房間連線異常');}},()=>fail(503,'切磋房間連線中斷'));
    if(stopped){unsubscribe?.();return;}
    keepalive=setInterval(()=>{
      if(clock()>=latest.expiresAtMs)return fail(410,'切磋房間已過期');
      if(res.destroyed||res.writableEnded||(res.writableLength||0)>MAX_PENDING_BYTES)return stop();
      res.write(': keepalive\n\n');
    },keepaliveMs);
    renew=setTimeout(stop,ttlMs);keepalive.unref?.();renew.unref?.();
  }catch(_){fail(503,'切磋房間連線異常');}
}
module.exports={streamRoom,createLimiter,KEEPALIVE_MS,STREAM_TTL_MS,MAX_PER_UID,MAX_TOTAL};
