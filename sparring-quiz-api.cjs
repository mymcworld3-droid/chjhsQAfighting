'use strict';
const S=require('./sparring-contract.cjs'),Quiz=require('./sparring-quiz-service.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {verifyMainIdentity}=require('./raid-question-ticket.cjs');
// B7 internal QA only. No public combat route, start screen or deployment flag.
function createHandler(action,{enabled=S.ENABLED,resolveA=()=>playerRepository.resolve(),verify=req=>verifyMainIdentity(req,{resolveA})}={}){
  return async(req,res)=>{
    res.set?.('Cache-Control','no-store');
    if(enabled!==true)return res.status(404).json({ok:false,error:'玩家切磋尚未開放'});
    try{const uid=await verify(req),state=await Quiz[action](resolveA().db,uid,req.body);return res.json({ok:true,state});}
    catch(error){const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<500?error.status:503;return res.status(status).json({ok:false,error:status===503?'切磋答題暫時無法使用':error.message});}
  };
}
function register(app){
  for(const action of ['state','answer','end'])app.post('/api/sparring/quiz/'+action,createHandler(action));
}
module.exports=register;
module.exports.createHandler=createHandler;
