'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {cloudflareRead,serviceGate}=require('../scripts/audit-adaptive-beta-stage25.cjs');
const response=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
test('stage25 fixed readonly Cloudflare query returns only aggregate namespace counts and fails closed',async()=>{
 const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture-secret'};
 const check=async(url,opt)=>{a.match(url,/^https:\/\/api.cloudflare.com\/client\/v4\/accounts\//);a.equal(opt.redirect,'error');const b=JSON.parse(opt.body);a.match(b.sql,/^SELECT namespace, COUNT/);a.deepEqual(b.params,['adaptiveEngineBeta'.length,'adaptiveEngineBeta']);return response(200,{success:true,result:[{results:[{namespace:'A',count:3}]}]});};
 a.deepEqual(await cloudflareRead({env,fetchFn:check}),{status:'read-confirmed',counts:{A:3,BD:0,C:0}});
 a.equal((await cloudflareRead({env:{},fetchFn:()=>a.fail()})).status,'not-configured');
 a.equal((await cloudflareRead({env,fetchFn:async()=>response(200,{success:true,result:[{results:[{namespace:'C',count:1}]}]})})).status,'unexpected-beta-namespace');
});
test('stage25 live status probe never authenticates and does not equate generic 404 with closed gate',async()=>{
 a.deepEqual(await serviceGate(async(url,opt)=>{a.match(url,/^https:\/\/chjhsqafighting-2\.onrender\.com\//);a.equal(opt.method,'GET');a.equal(opt.redirect,'error');a.equal(opt.headers.Authorization,undefined);return response(404,{ok:false,enabled:false});}),{httpStatus:404,status:'closed-confirmed'});
 a.equal((await serviceGate(async()=>response(404,{}))).status,'unverified-or-open');
 a.equal((await serviceGate(async()=>response(200,{enabled:true}))).status,'unverified-or-open');
});

test('stage25 separates runner credentials from live runtime and preserves blocking evidence',()=>{
 const {readiness}=require('../scripts/audit-adaptive-beta-stage25.cjs');
 const service={status:'closed-confirmed'},cloudflare={status:'read-confirmed',counts:{A:0,BD:0,C:0}};
 const gatewayAndRules={d1:{status:'unavailable'},firestore:{status:'unavailable'},readOnlyChecksPassed:false};
 const x=readiness({service,cloudflare,gatewayAndRules});
 a.equal(x.readOnlyPassed,false);a.equal(x.supply,'empty-registry');a.equal(x.productionRuntimeVerified,false);a.equal(x.releaseApproved,false);
 a.ok(x.blockers.includes('gateway-audit-credentials-missing'));a.ok(x.blockers.includes('firebase-audit-credentials-missing'));
 const env={D1_WORKER_URL:'https://fixture.invalid',D1_SERVICE_TOKEN:'x'.repeat(32),FIREBASE_A_SERVICE_ACCOUNT_JSON:'fixture-private'};
 const good={d1:{status:'read-confirmed',reservedDocumentCounts:cloudflare.counts},firestore:{status:'read-confirmed'},readOnlyChecksPassed:true};
 const y=readiness({env,service,cloudflare,gatewayAndRules:good});a.equal(y.readOnlyPassed,true);a.equal(y.releaseApproved,false);a.ok(y.blockers.includes('empty-registry'));a.ok(!JSON.stringify(y).includes('fixture-private'));
 const z=readiness({env,service,cloudflare,gatewayAndRules:{...good,d1:{...good.d1,reservedDocumentCounts:{A:1,BD:0,C:0}}}});
 a.equal(z.readOnlyPassed,false);a.ok(z.blockers.includes('database-counts-disagree-recheck'));
});

test('stage25 empty live registry probe reads only shared A registry, never approval or player data',async()=>{
 const {supplyRead}=require('../scripts/audit-adaptive-beta-stage25.cjs');
 const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture-secret'};
 let count=0;const report=await supplyRead({env,fetchFn:async(_url,opt)=>{
  count++;const {sql,params}=JSON.parse(opt.body);a.match(sql,/^SELECT path,data FROM documents WHERE namespace='A' AND collection_path=\?/);a.match(sql,/question.validationStatus/);a.deepEqual(params,['adaptiveEngineBetaV1_registry']);return response(200,{success:true,result:[{results:[]}]});
 }});
 a.equal(count,1);a.equal(report.status,'empty-registry');a.equal(report.approvedRecords,0);a.equal(report.releaseApproved,false);
 a.equal((await supplyRead({env:{},fetchFn:()=>a.fail()})).status,'not-configured');
});
