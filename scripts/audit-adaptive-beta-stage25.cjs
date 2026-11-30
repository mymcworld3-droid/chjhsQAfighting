#!/usr/bin/env node
'use strict';
// Fixed read-only queries and aggregate results only. No deployment, writes,
// real question generation or credentials in logs.
const {audit}=require('./audit-adaptive-beta-deployment.cjs');
const {cloudflareSupply}=require('./audit-adaptive-beta-supply.cjs');
const human=require('../curriculum-data/human-reference-provenance.json');
const ENDPOINT='https://chjhsqafighting-2.onrender.com/api/adaptive-learning-engine-beta/status';
const DB_ID='7e2dfc78-22e6-40cb-8803-a85a0df12896';
async function cloudflareRead({env=process.env,fetchFn=fetch}={}){
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account??'')||!token)return {status:'not-configured'};
 const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+DB_ID+'/query';
 const sql="SELECT namespace, COUNT(*) AS count FROM documents WHERE substr(path,1,?)=? GROUP BY namespace";
 try{
  const r=await fetchFn(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sql,params:['adaptiveEngineBeta'.length,'adaptiveEngineBeta']}),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)return {status:'unavailable',httpStatus:r.status};
  const data=await r.json(),rows=data?.result?.[0]?.results;
  if(data.success!==true||!Array.isArray(rows)||rows.some(x=>!['A','BD','C'].includes(x.namespace)||!Number.isSafeInteger(x.count)||x.count<0)||new Set(rows.map(x=>x.namespace)).size!==rows.length)return {status:'invalid-response'};
  const counts={A:0,BD:0,C:0};for(const row of rows)counts[row.namespace]=row.count;
  return {status:counts.BD||counts.C?'unexpected-beta-namespace':'read-confirmed',counts};
 }catch{return {status:'unavailable'};}
}
async function supplyRead({env=process.env,fetchFn=fetch}={}){
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account??'')||!token)return {status:'not-configured'};
 const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+DB_ID+'/query';
 const query=async(sql,params)=>{
  const r=await fetchFn(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sql,params}),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('registry-read-unavailable');
  const v=await r.json();if(v.success!==true||!Array.isArray(v.result?.[0]?.results))throw Error('registry-read-invalid');
  return v.result[0].results;
 };
 try{return await cloudflareSupply({query,requireSignatures:true,key:env.ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY});}catch{return {status:'unavailable'};}
}
async function serviceGate(fetchFn=fetch){
 try{const r=await fetchFn(ENDPOINT,{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}});
 const body=await r.json().catch(()=>null);
 return {httpStatus:r.status,status:r.status===404&&body?.enabled===false&&body?.ok===false?'closed-confirmed':'unverified-or-open'};
 }catch{return {status:'unavailable'};}
}
// CI environment is not the live Render environment. Never infer live
// backend, storage flags or lifecycle settings from the runner defaults.
function readiness({env={},service,cloudflare,gatewayAndRules}){
 const credentials={gatewayURL:typeof env.D1_WORKER_URL==='string'&&!!env.D1_WORKER_URL.trim(),gatewayToken:typeof env.D1_SERVICE_TOKEN==='string'&&env.D1_SERVICE_TOKEN.length>=32,firebase:typeof env.FIREBASE_A_SERVICE_ACCOUNT_JSON==='string'&&!!env.FIREBASE_A_SERVICE_ACCOUNT_JSON.trim()};
 const blockers=[];
 if(service?.status!=='closed-confirmed')blockers.push('production-gate-not-confirmed-closed');
 if(cloudflare?.status!=='read-confirmed')blockers.push('cloudflare-read-not-confirmed');
 if(!credentials.gatewayURL||!credentials.gatewayToken)blockers.push('gateway-audit-credentials-missing');
 if(!credentials.firebase)blockers.push('firebase-audit-credentials-missing');
 if(gatewayAndRules?.d1?.status!=='read-confirmed')blockers.push('gateway-authentication-not-verified');
 if(gatewayAndRules?.firestore?.status!=='read-confirmed')blockers.push('firebase-rules-read-not-verified');
 const counts=cloudflare?.counts,viaGateway=gatewayAndRules?.d1?.reservedDocumentCounts;
 if(counts&&viaGateway&&['A','BD','C'].some(k=>counts[k]!==viaGateway[k]))blockers.push('database-counts-disagree-recheck');
 const supply=cloudflare?.status==='read-confirmed'&&counts?.A===0?'empty-registry': 'legal-supply-not-verified';
 // Even nonempty namespace counts do not prove valid rights, approved
 // questions or a working provider. This audit is deliberately read-only.
 const readOnlyPassed=blockers.length===0&&gatewayAndRules?.readOnlyChecksPassed===true;
 return {credentials,readOnlyPassed,blockers:[...blockers,supply,'live-runtime-config-unverified','effective-rules-and-auth-lifecycle-unverified','production-backup-retention-and-restore-unverified','actual-beta-load-and-provider-safety-unverified'],supply,productionRuntimeVerified:false,releaseApproved:false};
}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--read-only'){process.exitCode=2;return;}
 const service=await serviceGate(),cloudflare=await cloudflareRead(),raw=await audit();
 const supply=await supplyRead();
 const {backend,productionBetaEnabled,storageRequired,lifecycleEnabled,...gatewayAndRules}=raw;
 const result={mode:'read-only',service,cloudflare,legalSupply:{...supply,repositoryHumanApprovalRecords:human.schema===1&&Array.isArray(human.approvals)?human.approvals.length:null},gatewayAndRules,runnerConfiguration:{backend,productionBetaEnabled,storageRequired,lifecycleEnabled,scope:'audit-process-only-not-live-render'},readiness:readiness({env:process.env,service,cloudflare,gatewayAndRules}),releaseApproved:false,paidCalls:0,productionWrites:0};
 console.log(JSON.stringify(result,null,2));
 // Never downgrade a missing credential into a passing deployment check.
 const passed=result.readiness.readOnlyPassed;
 console.log('LIVE_READ_ONLY_ACCEPTANCE='+ (passed?'READS_CONFIRMED_NOT_RELEASE_APPROVAL':'BLOCKED'));
 if(!passed)process.exitCode=2;
}
if(require.main===module)main().catch(()=>{console.error('Read-only audit unavailable');process.exitCode=2;});
module.exports={cloudflareRead,serviceGate,readiness,supplyRead};
