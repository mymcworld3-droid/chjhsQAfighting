#!/usr/bin/env node
'use strict';
// Fixed read-only queries and aggregate results only. No deployment, writes,
// real question generation or credentials in logs.
const {audit}=require('./audit-adaptive-beta-deployment.cjs');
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
async function serviceGate(fetchFn=fetch){
 try{const r=await fetchFn(ENDPOINT,{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}});
 const body=await r.json().catch(()=>null);
 return {httpStatus:r.status,status:r.status===404&&body?.enabled===false&&body?.ok===false?'closed-confirmed':'unverified-or-open'};
 }catch{return {status:'unavailable'};}
}
async function main(){
 if(process.argv.slice(2).join(' ')!=='--read-only'){process.exitCode=2;return;}
 const result={mode:'read-only',service:await serviceGate(),cloudflare:await cloudflareRead(),gatewayAndRules:await audit(),releaseApproved:false,paidCalls:0,productionWrites:0};
 console.log(JSON.stringify(result,null,2));
 // Absence of credentials is not a pass, but not a source-code test failure.
 // Deployment acceptance must read this explicit result before release.
 const passed=result.service.status==='closed-confirmed'&&result.cloudflare.status==='read-confirmed'&&result.gatewayAndRules.readOnlyChecksPassed;
 console.log('LIVE_READ_ONLY_ACCEPTANCE='+ (passed?'READS_CONFIRMED_NOT_RELEASE_APPROVAL':'BLOCKED'));
 if(!passed)process.exitCode=2;
}
if(require.main===module)main().catch(()=>{console.error('Read-only audit unavailable');process.exitCode=2;});
module.exports={cloudflareRead,serviceGate};
