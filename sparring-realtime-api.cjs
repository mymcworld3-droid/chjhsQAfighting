'use strict';
const S=require('./sparring-contract.cjs'),Timeline=require('./sparring-realtime-service.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {verifyMainIdentity}=require('./raid-question-ticket.cjs');
function createHandler({enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),verify=req=>verifyMainIdentity(req,{resolveA})}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    if(enabled!==true)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    try{const uid=await verify(req),state=await Timeline.state(resolveA().db,uid,req.body);return res.json({ok:true,state});}
    catch(e){const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<500?e.status:503;
      return res.status(status).json({ok:false,error:status===503?'即時切磋暫時無法使用':e.message});}
  };
}
function register(app){app.post('/api/sparring/realtime/state',createHandler());}
module.exports=register;module.exports.createHandler=createHandler;
