'use strict';
const S=require('./sparring-contract.cjs');
const Rooms=require('./sparring-room-service.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {verifyMainIdentity}=require('./raid-question-ticket.cjs');
// Production register always uses the hard-disabled A0 feature gate. Only
// isolated test harnesses inject enabled:true; no request/env bypass.
function createHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),
  verify=req=>verifyMainIdentity(req,{resolveA}),perform=Rooms.perform}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    if(enabled!==true)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    try{
      const uid=await verify(req);
      const result=await perform(resolveA().db,uid,req.body);
      return res.json({ok:true,...result});
    }catch(e){
      const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<500?e.status:503;
      return res.status(status).json({ok:false,error:status===503?'切磋房間服務暫時無法使用':e.message});
    }
  };
}
function register(app){app.post('/api/sparring/room',createHandler());}
module.exports=register;
module.exports.createHandler=createHandler;
