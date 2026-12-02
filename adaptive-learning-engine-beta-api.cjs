'use strict';
// Development Beta is open to authenticated users. Formal acceptance is
// separate; storage, signed evidence and model authorization remain mandatory.
function productionStorageConfigured(env){
  if(env.GAME_DATA_BACKEND!=='d1'||env.GAME_DATA_MAINTENANCE==='1'||typeof env.D1_SERVICE_TOKEN!=='string'||env.D1_SERVICE_TOKEN.length<32)return false;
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
  if(env.NODE_ENV==='production')return env.ADAPTIVE_LEARNING_ENGINE_BETA===undefined||env.ADAPTIVE_LEARNING_ENGINE_BETA==='1';
  return ['development','test'].includes(env.NODE_ENV)&&env.ADAPTIVE_LEARNING_ENGINE_BETA==='1';
}
// Existing game's text-only Gemini service is available to local original-question practice.
// This never authorizes private photo parsing, grounding or signed reference reuse.
function existingModelConfigured(env=process.env){
 return env.GAME_DATA_MAINTENANCE!=='1'&&env.ADAPTIVE_BETA_GEMINI_AUTHORIZED!=='0'&&[env.GEMINI_API_KEY,env.GEMINI_API_KEYS].some(v=>String(v||'').split(',').some(k=>k.trim().length>=16));
}
// Non-sensitive configuration signals, never an approval or a connectivity check.
function betaConfiguration(env=process.env){
  const storage=productionStorageConfigured(env),trust=productionTrustConfigured(env);
  const key=env.ADAPTIVE_BETA_GEMINI_API_KEY;
  const general=[env.GEMINI_API_KEY,env.GEMINI_API_KEYS].flatMap(v=>String(v||'').split(',').map(x=>x.trim()));
  const modelKey=typeof key==='string'&&key.length>=16&&key.length<=512&&!/\s/.test(key)&&!general.includes(key);
  return {storage,trust,modelConfigured:trust?(modelKey&&env.ADAPTIVE_BETA_GEMINI_AUTHORIZED==='1'&&!!env.ADAPTIVE_BETA_GEMINI_AUTHORIZATION_ID):existingModelConfigured(env),catalogPractice:!trust};
}
// Optional catalog-only fallback when the main development Beta is disabled.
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
      if(!require('./adaptive-learning-engine-beta-contract.cjs').isUid(uid))return res.status(401).json({ok:false,enabled:false});
      if(!betaEnabled(env))return res.status(404).json({ok:false,enabled:false});
      return res.json({ok:true,enabled:true,phase:'preview-shell',...(env.NODE_ENV==='production'?{configuration:betaConfiguration(env)}:{})});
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
module.exports={register,betaEnabled,betaConfiguration,earlyPreviewEnabled,createPreviewStatusHandler,createStatusHandler,productionStorageConfigured,productionTrustConfigured,existingModelConfigured};
