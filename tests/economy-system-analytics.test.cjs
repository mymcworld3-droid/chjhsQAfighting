'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../economy-analytics.cjs'),S=require('../system-analytics.cjs');
const day='2026-12-09',now=Date.parse(day+'T04:00:00Z');
test('economic receipts have stable IDs and no UID, ignore unknown values',()=>{
 const rows=new Map(),db={collection:()=>({doc:id=>id})},tx={set:(id,v)=>rows.set(id,v)};
 E.write(tx,db,'private-uid','receipt','quest',{gold:40,tickets:2,private:500},now);
 E.write(tx,db,'private-uid','receipt','quest',{gold:40,tickets:2,private:500},now);
 assert.equal(rows.size,1);const r=[...rows.values()][0];assert.deepEqual(r.amounts,{gold:40,tickets:2});assert.doesNotMatch(JSON.stringify(r),/private|receipt/);
});
test('separates net resource flows, missing observations, market transfer and private asset groups',()=>{
 const events=[{type:'economy_flow',source:'quest',day,amounts:{gold:40,tickets:2}},{type:'economy_flow',source:'weaponEntry',day,amounts:{tickets:-1}}];
 const listings=[{type:'material',status:'sold',price:100,quantity:1,createdAtMs:now,completedAtMs:now,buyerUid:'buyer',sellerUid:'seller',itemId:'item'}];
 const r=E.report({from:day,to:day,events,listings,accounts:[{uid:'buyer',raw:{stats:{gold:42}}}]});
 assert.equal(r.flows.find(x=>x.resource==='gold').net,40);assert.equal(r.flows.find(x=>x.resource==='tickets').net,1);
 assert.equal(r.flows.find(x=>x.resource==='fragments').net,null);assert.equal(r.market.volume,100);assert.equal(r.market.sellThrough,100);assert.equal(r.market.priceChange,null);assert.equal(r.assets.find(x=>x.resource==='gold').total,null);assert.doesNotMatch(JSON.stringify(r),/buyer|seller/);
});
test('monitoring uses fixed labels, reports token counts and unknown cost without secrets',()=>{
 for(let i=0;i<20;i++)S.record('api','private/path/uid',6000,500);
 S.aiTokens('gemini-3.5-flash-lite',{promptTokenCount:20,candidatesTokenCount:5,totalTokenCount:25});S.aiAttempt('gemini-3.5-flash-lite',50,'ok');
 const r=S.snapshot();const row=r.api.find(x=>x.label==='other-api');assert.equal(row.calls,20);assert.equal(row.failures,20);assert.equal(row.p95Ms,10000);assert.ok(r.alerts.some(a=>a.reason==='error-rate'));assert.equal(r.ai.find(x=>x.label==='gemini-3.5-flash-lite').actualCost,null);assert.doesNotMatch(JSON.stringify(r),/private\/path/);
});
test('economy and system routes require admin before reading data',async()=>{
 const routes=new Map(),a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
 require('../player-analytics-api.cjs')({post(p,h){routes.set(p,h);}},{resolve:()=>a,logger:{error(){}}});
 for(const path of ['economy','system'])for(const [token,code] of [['',401],['Bearer token',403]]){
 const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
 await routes.get('/api/admin/player-analytics/'+path)({get:()=>token,body:{range:7}},res);assert.equal(res.code,code);
 }
});
