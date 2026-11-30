'use strict';
// Separate preview gate; production release is deliberately locked until stage 26.
const RELEASE_ADAPTIVE_LEARNING_ENGINE_BETA = false;
// Defense in depth for the eventual separately authorized release. The
// immutable release lock still wins, even with all environment flags set.
function productionStorageConfigured(env){
  if(env.GAME_DATA_BACKEND!=='d1'||env.ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED!=='1'||env.ADAPTIVE_LEARNING_ENGINE_LIFECYCLE_ENABLED!=='1'||typeof env.D1_SERVICE_TOKEN!=='string'||env.D1_SERVICE_TOKEN.length<32)return false;
  try{
    const url=new URL(env.D1_WORKER_URL);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')return false;
    require('./firebase-admin-projects.cjs').parseServiceAccount('A',env);
    return true;
  }catch{return false;}
}
function productionTrustConfigured(env){
  if(env.ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED!=='1'||typeof env.ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY!=='string')return false;
  try{return require('node:crypto').createPublicKey(env.ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY).asymmetricKeyType==='ed25519';}catch{return false;}
}
function betaEnabled(env=process.env){
  if(env.ADAPTIVE_LEARNING_ENGINE_BETA!=='1')return false;
  if(['development','test'].includes(env.NODE_ENV))return true;
  return RELEASE_ADAPTIVE_LEARNING_ENGINE_BETA&&env.NODE_ENV==='production'&&productionStorageConfigured(env)&&productionTrustConfigured(env);
}
// Early access is a separate authenticated, non-persistent catalog preview.
function earlyPreviewEnabled(env=process.env){
  return env.NODE_ENV==='production'&&env.ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW!=='0';
}
function createPreviewStatusHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req)}={}){
  return async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    if(!earlyPreviewEnabled(env))return res.status(404).json({ok:false,enabled:false});
    try{
      const uid=await verify(req);
      if(!require('./adaptive-learning-engine-beta-contract.cjs').isUid(uid))return res.status(401).json({ok:false,enabled:false});
      if(!earlyPreviewEnabled(env))return res.status(404).json({ok:false,enabled:false});
      return res.json({ok:true,enabled:true,phase:'catalog-preview'});
    }catch(e){return res.status([401,403].includes(e?.status)?e.status:503).json({ok:false,enabled:false});}
  };
}
function createStatusHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req)}={}){
  return async (req,res)=>{
    res.set('Cache-Control','private, no-store');
    if(!betaEnabled(env))return res.status(404).json({ok:false,enabled:false});
    try{
      const uid=await verify(req);
      if(typeof uid!=='string'||!uid)return res.status(401).json({ok:false,enabled:false});
      if(!betaEnabled(env))return res.status(404).json({ok:false,enabled:false});
      return res.json({ok:true,enabled:true,phase:'preview-shell'});
    }catch(error){
      return res.status(error?.status===401||error?.status===403?error.status:503).json({ok:false,enabled:false});
    }
  };
}
function register(app,options){
  app.get('/api/adaptive-learning-engine-beta/status',createStatusHandler(options));
  app.get('/api/adaptive-learning-engine-beta/preview-status',createPreviewStatusHandler(options));
  require('./adaptive-learning-engine-beta-study.cjs').register(app,options);
}
module.exports={register,betaEnabled,earlyPreviewEnabled,createPreviewStatusHandler,createStatusHandler,productionStorageConfigured,productionTrustConfigured};
