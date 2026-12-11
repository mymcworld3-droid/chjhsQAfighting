'use strict';
// Fixed labels, bounded process-local counters. No request path, body, IP, UID or secrets.
const started=Date.now(),BUCKETS=[25,50,100,250,500,1000,2500,5000,10000,30000,60000,120000,Infinity];
const FEATURES=new Set(['data','alliance-chat','friends','sparring','invitations','raid','raid-room','dungeon','tactical','meditation','quests','quest','generate-quiz','question-helper','verify-report','admin','refinery','adaptive','adaptive-learning','adaptive-engine','market','dongtian','identity','vocabulary','player','inventory','analytics','learning','launch-celebration','launch-status','launch-profile','launch-collection','launch-redeem','admin-analytics','admin-d1-usage','other-api']);
const MODELS=new Set(['gemini-3.5-flash-lite','gemini-3.1-flash-lite']);
const maps={api:new Map(),database:new Map(),ai:new Map()};
const numeric=v=>Number.isSafeInteger(v)&&v>=0?v:0;
function record(kind,label,ms,status){
 const map=maps[kind];if(!map)return;
 const key=kind==='api'?(FEATURES.has(label)?label:'other-api'):kind==='database'?(['D1','D1 gateway','Firebase','unknown'].includes(label)?label:'unknown'):(MODELS.has(label)?label:'other');
 const row=map.get(key)||{calls:0,failures:0,clientErrors:0,aborted:0,ms:0,buckets:BUCKETS.map(()=>0),tokenSamples:0,input:0,output:0,thought:0,cached:0,totalTokens:0};
 const elapsed=Math.max(0,Number.isFinite(ms)?ms:0);row.calls++;row.ms+=elapsed;row.failures+=Number(status==='failed'||status>=500);row.clientErrors+=Number(status>=400&&status<500);row.aborted+=Number(status==='aborted');row.buckets[BUCKETS.findIndex(x=>elapsed<=x)]++;map.set(key,row);return row;
}
function middleware(req,res,next){
 const begin=Date.now(),feature=require('./d1-usage.cjs').classify(req.path);let done=false;
 const finish=status=>{if(done)return;done=true;record('api',feature,Date.now()-begin,status);};
 res.once('finish',()=>finish(res.statusCode));res.once('close',()=>finish('aborted'));next();
}
async function dbQuery(db,fn){const start=Date.now(),label=db?.isD1?'D1':'Firebase';try{const result=await fn();record('database',label,Date.now()-start,'ok');return result;}catch(e){record('database',label,Date.now()-start,'failed');throw e;}}
function aiAttempt(model,ms,status){record('ai',model,ms,status);}
function aiTokens(model,usage){
 if(!MODELS.has(model)||!usage||!Number.isSafeInteger(usage.totalTokenCount))return;
 const row=maps.ai.get(model)||{calls:0,failures:0,clientErrors:0,aborted:0,ms:0,buckets:BUCKETS.map(()=>0),tokenSamples:0,input:0,output:0,thought:0,cached:0,totalTokens:0};
 row.tokenSamples++;row.input+=numeric(usage.promptTokenCount);row.output+=numeric(usage.candidatesTokenCount);row.thought+=numeric(usage.thoughtsTokenCount);row.cached+=numeric(usage.cachedContentTokenCount);row.totalTokens+=numeric(usage.totalTokenCount);maps.ai.set(model,row);
}
// Optional explicitly configured USD / million token rates; never assume prices.
// Estimate only observed usage; it excludes invoice credits, taxes, grounding and storage.
function estimateCost(model,row,env=process.env){
 if(!row.tokenSamples||row.tokenSamples!==row.calls)return null;
 try{const config=JSON.parse(env.ADMIN_AI_TOKEN_RATES_JSON||'{}'),r=config[model];
 if(!r||!['input','output','cached'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&r[k]>=0)||row.cached>row.input)return null;
 const total=((row.input-row.cached)*r.input+row.cached*r.cached+(row.output+row.thought)*r.output)/1000000;
 return Number.isFinite(total)?Math.round(total*1000000)/1000000:null;
 }catch(_){return null;}
}
function snapshot(){
 const rows=kind=>[...maps[kind]].map(([label,r])=>{let count=0,p95=null;for(let i=0;i<BUCKETS.length;i++){count+=r.buckets[i];if(r.calls&&count>=Math.ceil(r.calls*.95)){p95=Number.isFinite(BUCKETS[i])?BUCKETS[i]:null;break;}}
 return {label,calls:r.calls,failures:r.failures,clientErrors:r.clientErrors,aborted:r.aborted,meanMs:r.calls?Math.round(r.ms/r.calls):null,p95Ms:p95,...(kind==='ai'?{tokenSamples:r.tokenSamples,input:r.input,output:r.output,thought:r.thought,cached:r.cached,totalTokens:r.totalTokens,estimatedCostUsd:estimateCost(label,r),actualCost:null}:{})};});
 const api=rows('api'),database=rows('database'),ai=rows('ai'),alerts=[];
 for(const row of [...api.map(x=>({...x,kind:'api'})),...database.map(x=>({...x,kind:'database'})),...ai.map(x=>({...x,kind:'ai'}))]){
 if(row.calls>=20&&row.failures/row.calls>=.05)alerts.push({kind:row.kind,label:row.label,reason:'error-rate',value:Math.round(row.failures/row.calls*1000)/10,samples:row.calls});
 if(row.calls>=20&&row.p95Ms>=5000)alerts.push({kind:row.kind,label:row.label,reason:'p95',value:row.p95Ms,samples:row.calls});
 }
 return {startedAtMs:started,atMs:Date.now(),api,database,ai,alerts,d1:require('./d1-usage.cjs').snapshot(),memory:{rss:process.memoryUsage().rss,heapUsed:process.memoryUsage().heapUsed}};
}
function clientSummary(events){
 const rows=events.filter(e=>['app_load_success','app_load_failed'].includes(e.type)&&e.device&&['safari','other'].includes(e.device.browser)&&['mobile','desktop','unknown'].includes(e.device.kind));
 return ['safari','other'].flatMap(browser=>['mobile','desktop','unknown'].flatMap(kind=>{
 const xs=rows.filter(e=>e.device.browser===browser&&e.device.kind===kind);if(!xs.length)return [];
 const times=xs.filter(e=>Number.isSafeInteger(e.device.loadMs)&&e.device.loadMs>=0&&e.device.loadMs<=120000);return [{browser,kind,samples:xs.length,failures:xs.filter(e=>e.type==='app_load_failed').length,timed:times.length,meanMs:times.length?Math.round(times.reduce((a,e)=>a+e.device.loadMs,0)/times.length):null}];}));
}
function bufferSummary(rows,now=Date.now()){
 const valid=rows.filter(x=>Number.isSafeInteger(x.expiresAtMs)&&x.expiresAtMs>now&&Array.isArray(x.items));
 return {observed:rows.length,active:valid.length,expired:rows.filter(x=>Number.isSafeInteger(x.expiresAtMs)&&x.expiresAtMs<=now).length,items:valid.reduce((s,x)=>s+Math.min(10,x.items.length),0)};
}
module.exports={record,middleware,dbQuery,aiAttempt,aiTokens,snapshot,clientSummary,bufferSummary,estimateCost};
