'use strict';
// Isolated existing identities, real main.js/data-store.js and real D1/RPC.
// No credentials, production accounts, AI requests or external data writes.
const fs=require('node:fs'),path=require('node:path'),express=require('express');
const {setup}=require('./d1-db.cjs'),{database}=require('./tactical-db.cjs');
const {D1Store}=require('../../d1-store.cjs');
const Rooms=require('../../sparring-room-service.cjs'),Quiz=require('../../sparring-quiz-service.cjs');
const publicDir=path.resolve(__dirname,'../../public');
const Receipt=require('../../solo-question-receipt.cjs'),Buffers=require('../../sparring-question-buffer.cjs');
const bufferKey=Buffer.from('isolated-sparring-browser-buffer-fixture');
function soloBufferEntry(uid){
  const parsed={q:uid==='u1'?'緩衝甲題：1 + 2 = ?':'緩衝乙題：2 + 1 = ?',correct:'3',wrong:['1','2','4'],exp:'相加等於 3。',subject:'數學',sub_topic:'整數',difficulty:'easy'};
  return {data:{q:parsed.q,opts:[parsed.correct,...parsed.wrong],ans:0,exp:parsed.exp},rank:'練氣',badge:'數學',soloProof:Receipt.issue(uid,parsed,{difficulty:'easy'},bufferKey)};
}
async function createFixture({productionHtml=false,registerApi,assetDelay}={}){
  const {db,sql,gateway}=setup(),app=express(),stores={A:db,BD:new D1Store('BD',{gateway,pollMs:50}),C:new D1Store('C',{gateway,pollMs:50})};
  for(const [key,value] of database().records){
    value.friends=['u1','u2'].filter(uid=>uid!==value.uid);value.friendCode='TEST'+value.uid;
    value.gameSettings={sourceMode:'focused',focusedUnits:[{path:'數學/國中一年級/整數',sub_topics:[]}]};
    await db.doc(key).set(value);
  }
  app.use(express.json());
  const verifyToken=async token=>{if(!['u1','u2','u3'].includes(token))throw Error('test identity required');return {uid:token,aud:require('../../firebase-admin-projects.cjs').PROJECT_IDS.A,iss:'https://securetoken.google.com/'+require('../../firebase-admin-projects.cjs').PROJECT_IDS.A};};
  const verify=async req=>(await verifyToken(String(req.get('authorization')||'').replace(/^Bearer /,''))).uid;
  require('../../d1-browser-api.cjs').registerD1BrowserApi(app,{env:{GAME_DATA_BACKEND:'d1'},resolve:()=>({auth:{verifyIdToken:verifyToken}}),store:role=>stores[role]});
  app.get('/api/sparring/capabilities',async(req,res)=>{try{await verify(req);res.json({enabled:true,powerModes:['fair'],pilot:false,websocket:true});}catch(_){res.sendStatus(401);}});
  app.post('/api/sparring/buffer',require('../../sparring-room-api.cjs').createBufferHandler({enabled:true,resolveA:()=>({db}),verify,publish:(store,uid,body)=>Buffers.publish(store,uid,body,{verifyProof:(owner,input)=>Receipt.read(owner,input,bufferKey)})}));
  app.post('/api/sparring/room',require('../../sparring-room-api.cjs').createHandler({enabled:true,resolveA:()=>({db}),verify}));
  for(const action of ['state','answer','command'])app.post('/api/sparring/quiz/'+action,require('../../sparring-quiz-api.cjs').createHandler(action,{enabled:true,resolveA:()=>({db}),verify}));
  for(const action of ['state','move','attack'])app.post('/api/sparring/realtime/'+action,require('../../sparring-realtime-api.cjs').createHandler({action,enabled:true,resolveA:()=>({db}),verify}));
  let generated=0;
  async function generate(uid,body){
    const ctx=await Quiz.prepare(db,uid,body,{waitMs:40});
    if(ctx.pending)return {tacticalQuestion:ctx.pending};
    try{return {tacticalQuestion:await Quiz.commit(db,uid,ctx,{q:'共同練習 '+(++generated)+'：1 + 2 = ?',correct:'3',wrong:['1','2','4'],exp:'1 + 2 = 3。'})};}
    finally{await Quiz.release(db,uid,ctx);}
  }
  app.post('/api/generate-quiz',async(req,res)=>{try{if(req.body.quizMode!=='sparring')return res.status(503).json({error:'local fixture: no AI'});res.json(await generate(await verify(req),{matchId:req.body.matchId,seatId:req.body.seatId,...(req.body.prefetchRound!==undefined?{prefetchRound:req.body.prefetchRound}:{})}));}catch(e){res.status(e.status||503).json({error:e.message});}});
  app.post('/api/inventory/retired-market-returns',(_req,res)=>res.json({ok:true}));
  if(registerApi) registerApi(app,{db,verifyToken});
  // Optional remote features cannot contact real services in this fixture.
  app.use('/api',(req,res)=>res.status(503).json({error:'local fixture: optional endpoint disabled'}));
  const sdkBase='https://www.gstatic.com/firebasejs/10.7.1/';
  const imports={imports:Object.fromEntries(['app','auth','firestore'].map(name=>[sdkBase+'firebase-'+name+'.js','/test-sdk/'+name+'.js']))};
  app.get('/test-sdk/app.js',(_req,res)=>res.type('js').send(`const apps=[];export const initializeApp=(options,name='[DEFAULT]')=>{const app={name,options};apps.push(app);return app;};export const getApps=()=>apps;export const getApp=(name='[DEFAULT]')=>apps.find(a=>a.name===name);`));
  app.get('/test-sdk/auth.js',(_req,res)=>res.type('js').send(`const uid=new URLSearchParams(location.search).get('testUser')||'u1';const auth={currentUser:{uid,displayName:'測試修士 '+uid,isAnonymous:false,getIdToken:async()=>uid}};export const getAuth=()=>auth;export const onAuthStateChanged=(_auth,fn)=>{queueMicrotask(()=>fn(auth.currentUser));return ()=>{};};export class GoogleAuthProvider{};export const signOut=async()=>{};export const signInWithCustomToken=async()=>({user:auth.currentUser});export const signInWithPopup=signInWithCustomToken,signInAnonymously=signInWithCustomToken,linkWithPopup=signInWithCustomToken,signInWithCredential=signInWithCustomToken,reauthenticateWithPopup=signInWithCustomToken,deleteUser=signOut;`));
  app.get('/test-sdk/firestore.js',(_req,res)=>res.type('js').send('export {};'));
  app.get(['/','/index.html','/stage.html'],(_req,res)=>res.sendFile(path.join(publicDir,'stage.html')));
  app.get('/app.html',(_req,res)=>{
    if(productionHtml)return res.sendFile(path.join(publicDir,'index.html'));
    let html=fs.readFileSync(path.join(publicDir,'index.html'),'utf8');
    html=html.replace(/<script\b[^>]*\bsrc=["']https?:[^>]*><\/script>/g,'');
    html=html.replace('<head>','<head><style>.hidden{display:none!important}.fixed{position:fixed}.bottom-0{bottom:0}.relative{position:relative}.absolute{position:absolute}.flex{display:flex}.grid{display:grid}.flex-col{flex-direction:column}.w-full{width:100%}.h-full{height:100%}.items-center{align-items:center}.justify-center{justify-content:center}.z-50{z-index:50}</style><script type="importmap">'+JSON.stringify(imports)+'</script>');
    res.type('html').send(html);
  });
  if(assetDelay)app.use(async(req,res,next)=>{try{await assetDelay(req.path);next();}catch(error){next(error);}});
  app.use(express.static(publicDir));
  const server=require('node:http').createServer(app);
  const transport=require('../../sparring-invite-websocket.cjs').attach(server,{enabled:true,generalEnabled:true,singleWriter:true,resolveA:()=>({db}),verify:async token=>(await verifyToken(token)).uid,guard:()=>{},maintenance:()=>false,generateQuestion:(body,token)=>generate(token,body)});
  return {app,server,db,sql,stores,rooms:Rooms,quiz:Quiz,get generated(){return generated;},async close(){transport.stop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));sql.close();}};
}
module.exports={createFixture,soloBufferEntry};
if(require.main===module){
  const at=process.argv.indexOf('--port'),port=at<0?4173:Number(process.argv[at+1]);
  void createFixture().then(f=>{f.server.listen(port,'0.0.0.0',()=>console.log('Isolated sparring startup fixture ready on '+port));});
}
