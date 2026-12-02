'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {betaEnabled,createStatusHandler,register}=require('../adaptive-learning-engine-beta-api.cjs');
const env={NODE_ENV:'test',ADAPTIVE_LEARNING_ENGINE_BETA:'1'};
function response(){return {code:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
async function check(options,request={}){const res=response();await createStatusHandler(options)(request,res);assert.equal(res.headers['Cache-Control'],'private, no-store');return res;}
test('adaptive Beta is open in production by default, test/development remains opt-in',()=>{
  for(const e of [{},{NODE_ENV:'test'},{NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'0'},{ADAPTIVE_LEARNING_ENGINE_BETA:'1'},{NODE_ENV:'development',ADAPTIVE_LEARNING_ENGINE_BETA:'true'}])assert.equal(betaEnabled(e),false);
  assert.equal(betaEnabled({NODE_ENV:'production'}),true);assert.equal(betaEnabled({NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'1'}),true);assert.equal(betaEnabled(env),true);assert.equal(betaEnabled({...env,NODE_ENV:'development'}),true);
});
test('disabled gate does not authenticate or expose a preview, regardless of client input',async()=>{
  const res=await check({env:{},verify:()=>assert.fail('verify called while disabled')},{body:{enabled:true},query:{enabled:'1'}});
  assert.equal(res.code,404);assert.deepEqual(res.body,{ok:false,enabled:false});
});
test('enabled preview requires a verified main identity, fails closed on errors and returns no identity or data',async()=>{
  for(const status of [401,403,500]){const r=await check({env,verify:async()=>{throw Object.assign(Error('private detail'),{status});}});assert.equal(r.code,status===500?503:status);assert.deepEqual(r.body,{ok:false,enabled:false});}
  const empty=await check({env,verify:async()=>''});assert.equal(empty.code,401);
  const valid=await check({env,verify:async()=> 'fixture-user'});assert.deepEqual(valid.body,{ok:true,enabled:true,phase:'preview-shell'});
});
test('a flag disabled during identity verification cannot authorize entry',async()=>{
  const mutable={...env};const r=await check({env:mutable,verify:async()=>{mutable.ADAPTIVE_LEARNING_ENGINE_BETA='0';return 'u1';}});assert.equal(r.code,404);
});
test('independent route and authorized menu option preserve old source-mode navigation',()=>{
  const routes=[];register({get:(route,handler)=>routes.push([route,handler]),post:(route,handler)=>routes.push([route,handler])});assert.deepEqual(routes.map(r=>r[0]),['/api/adaptive-learning-engine-beta/status','/api/adaptive-learning-engine-beta/preview-status','/api/adaptive-learning-engine-beta/study']);
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const html=read('public/index.html'),select=html.match(/<select id="set-source-mode"[\s\S]*?<\/select>/)[0];
  assert.deepEqual([...select.matchAll(/<option[^>]*value="([^"]+)"/g)].map(m=>m[1]),['random','focused','bank','adaptive']);
  assert.match(select,/<option id="adaptive-learning-beta-entry" value="adaptive" hidden disabled/);
  assert.doesNotMatch(html,/<button id="adaptive-learning-beta-entry"/);
  assert.match(read('server.js'),/require\('\.\/adaptive-learning-engine-beta-api\.cjs'\)\.register\(app\)/);
  assert.match(read('public/cultivation/scope-fullscreen.js'),/if \(returnPage === 'page-settings'\) \{\s*void import\('\.\/adaptive-learning-engine-beta\.js'\)/);
  assert.match(read('public/styles/curriculum-studio.css'),/#adaptive-learning-beta-entry\[hidden\]\{display:none!important\}/);
});

test('development opening does not waive production storage guard',()=>{
 const {productionStorageConfigured}=require('../adaptive-learning-engine-beta-api.cjs');
 const full={NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'1',GAME_DATA_BACKEND:'d1',ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED:'1',ADAPTIVE_LEARNING_ENGINE_LIFECYCLE_ENABLED:'1',D1_WORKER_URL:'https://gateway.example.invalid',D1_SERVICE_TOKEN:'x'.repeat(32),FIREBASE_A_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:'question-learning',private_key:'fixture PRIVATE KEY',client_email:'fixture@example.invalid'})};
 assert.equal(productionStorageConfigured(full),true);
 assert.equal(betaEnabled(full),true);
 assert.equal(productionStorageConfigured({...full,ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED:undefined,ADAPTIVE_LEARNING_ENGINE_LIFECYCLE_ENABLED:undefined}),true);
 for(const patch of [{GAME_DATA_BACKEND:'firestore'},{GAME_DATA_MAINTENANCE:'1'},{D1_WORKER_URL:'https://user:pass@gateway.example.invalid'},{D1_SERVICE_TOKEN:'short'},{FIREBASE_A_SERVICE_ACCOUNT_JSON:'{}'}])assert.equal(productionStorageConfigured({...full,...patch}),false);
});

test('production trust guard still requires Ed25519 public key and explicit enable',()=>{
 const {productionTrustConfigured}=require('../adaptive-learning-engine-beta-api.cjs');
 const {generateKeyPairSync}=require('node:crypto'),key=generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});
 const env={ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED:'1',ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY:key,NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'1'};
 assert.equal(productionTrustConfigured(env),true);assert.equal(betaEnabled(env),true);
 assert.equal(productionTrustConfigured({...env,ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED:'0'}),false);
 assert.equal(productionTrustConfigured({...env,ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY:'invalid'}),false);
});

test('production early access is authenticated, separately reversible and does not unlock formal Beta',async()=>{
 const {earlyPreviewEnabled,createPreviewStatusHandler}=require('../adaptive-learning-engine-beta-api.cjs');
 const env={NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'0'};
 assert.equal(earlyPreviewEnabled(env),true);assert.equal(betaEnabled(env),false);
 const run=async(verify,e=env)=>{const r=response();await createPreviewStatusHandler({env:e,verify})({},r);assert.equal(r.headers['Cache-Control'],'private, no-store');return r;};
 assert.equal((await run(()=>null)).code,401);
 assert.deepEqual((await run(()=> 'u1')).body,{ok:true,enabled:true,phase:'catalog-preview'});
 assert.equal((await run(()=>assert.fail('disabled'),{...env,ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW:'0'})).code,404);
 assert.equal((await run(()=>{env.ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW='0';return 'u1';})).code,404);
 assert.equal((await check({env:{NODE_ENV:'production',ADAPTIVE_LEARNING_ENGINE_BETA:'0'},verify:()=>assert.fail('disabled')})).code,404);
});

test('open production status is authenticated and reports only non-sensitive configuration hints',async()=>{
 const env={NODE_ENV:'production',GEMINI_API_KEY:'fixture-general-key',ADAPTIVE_BETA_GEMINI_API_KEY:'fixture-general-key'};
 const invalid=await check({env,verify:()=>null});assert.equal(invalid.code,401);
 const r=await check({env,verify:()=> 'u1'});
 assert.deepEqual(r.body,{ok:true,enabled:true,phase:'preview-shell',configuration:{storage:false,trust:false,modelConfigured:true,catalogPractice:true}});
 assert.ok(!JSON.stringify(r.body).includes('fixture-general-key'));
});
