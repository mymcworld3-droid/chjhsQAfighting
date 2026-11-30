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
