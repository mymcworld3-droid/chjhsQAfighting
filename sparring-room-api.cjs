'use strict';
const S=require('./sparring-contract.cjs');
const Rooms=require('./sparring-room-service.cjs');
const {streamRoom,createLimiter}=require('./sparring-room-stream.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {verifyMainIdentity}=require('./raid-question-ticket.cjs');
// D1-only public fair release or explicit restricted pilot. Test injection is local.
function createHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),
  verify=req=>verifyMainIdentity(req,{resolveA}),perform=Rooms.perform,hub=null}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    if(enabled!==true)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    try{
      const uid=await verify(req);
      const result=await perform(resolveA().db,uid,req.body);
      const {notifyUids=[],...payload}=result;
      // Notifications are best-effort invalidation hints; the durable inbox
      // is authoritative, including across restarts and multiple instances.
      for(const target of notifyUids){
        try{hub?.push(target,{id:'sparring-'+require('node:crypto').randomUUID(),type:'sparring-invite',createdAtMs:Date.now()});}catch(_){}
      }
      return res.json({ok:true,...payload});
    }catch(e){
      const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<500?e.status:503;
      return res.status(status).json({ok:false,error:status===503?'切磋房間服務暫時無法使用':e.message});
    }
  };
}
function createStreamHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),
  verify=req=>verifyMainIdentity(req,{resolveA}),perform=Rooms.perform,limit=createLimiter()}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    if(enabled!==true)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    let release=null;
    try{
      const body=req.body;
      if(!body||Object.keys(body).some(k=>!['roomId','seatId'].includes(k))||
          !/^sparring-room-[a-f0-9]{32}$/.test(body.roomId||'')||!/^[a-f0-9]{64}$/.test(body.seatId||''))
        throw Object.assign(Error('房間連線資料無效'),{status:400});
      const uid=await verify(req);
      release=limit(uid);
      if(!release)throw Object.assign(Error('切磋連線數已達上限'),{status:429});
      const db=resolveA().db;
      const {room}=await perform(db,uid,{action:'status'});
      if(!room||room.id!==body.roomId||room.seatId!==body.seatId)
        throw Object.assign(Error('切磋房間已關閉或席位已變更'),{status:410});
      streamRoom({req,res,ref:db.collection(Rooms.COLLECTIONS.rooms).doc(room.id),uid,initial:room,project:Rooms.streamView,release});
      release=null;
    }catch(e){
      release?.();
      if(res.destroyed||res.writableEnded)return;
      const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<500?e.status:503;
      return res.status(status).json({ok:false,error:status===503?'切磋房間連線暫時無法使用':e.message});
    }
  };
}
function createCapabilitiesHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),verify=req=>verifyMainIdentity(req,{resolveA})}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    const off=()=>res.json({enabled:false,powerModes:[]});
    if(!enabled)return off();
    try{
      const uid=await verify(req);
      const Release=require('./sparring-release-policy.cjs').policy;
      if(!Release.allows(uid))return off();
      Release.guard(resolveA().db,uid);
      return res.json({enabled:true,powerModes:['fair'],pilot:require('./sparring-release-policy.cjs').ACTIVE.pilot,websocket:true});
    }catch(_){return off();}
  };
}
function createBufferHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),verify=req=>verifyMainIdentity(req,{resolveA}),publish=require('./sparring-question-buffer.cjs').publish}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','private, no-store');
    if(!enabled)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    try{const uid=await verify(req);return res.json({ok:true,...await publish(resolveA().db,uid,req.body)});}
    catch(e){const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<500?e.status:503;return res.status(status).json({ok:false,error:status===503?'題目緩衝暫時無法同步':e.message});}
  };
}
function register(app,{hub=null}={}){
  app.get('/api/sparring/capabilities',createCapabilitiesHandler());
  app.post('/api/sparring/room',createHandler({hub}));
  app.post('/api/sparring/buffer',createBufferHandler());
  app.post('/api/sparring/stream',createStreamHandler());
}
module.exports=register;
module.exports.createHandler=createHandler;
module.exports.createBufferHandler=createBufferHandler;
module.exports.createStreamHandler=createStreamHandler;

module.exports.createCapabilitiesHandler=createCapabilitiesHandler;
