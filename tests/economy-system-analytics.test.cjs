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

test('refill records only persisted grant-day advancement and separates spending',()=>{
 const rows=new Map(),db={collection:()=>({doc:id=>id})},tx={set:(id,v)=>rows.set(id,v)};
 E.writeRefill(tx,db,'u','invalid',{grantDay:1,tickets:3},now);
 E.writeRefill(tx,db,'u',{grantDay:1,tickets:3},{grantDay:1,tickets:3},now);
 E.writeRefill(tx,db,'u',{grantDay:1,tickets:3},{grantDay:2,tickets:5},now);
 E.write(tx,db,'u','entry','weaponEntry',{tickets:-1},now);
 const r=E.report({from:day,to:day,events:[...rows.values()]});
 assert.equal(r.flows.find(x=>x.resource==='tickets').produced,5);
 assert.equal(r.flows.find(x=>x.resource==='tickets').consumed,1);
});
test('cost estimate requires explicit rates and complete observed token samples',()=>{
 const model='gemini-3.5-flash-lite',row={calls:1,tokenSamples:1,input:1000000,cached:200000,output:100000,thought:100000};
 assert.equal(S.estimateCost(model,row,{}),null);
 const env={ADMIN_AI_TOKEN_RATES_JSON:JSON.stringify({[model]:{input:1,output:2,cached:0.5}})};
 assert.equal(S.estimateCost(model,row,env),1.3);
 assert.equal(S.estimateCost(model,{...row,calls:2},env),null);
});

test('asset stock counts persisted tickets without hypothetical refills',()=>{
 const accounts=Array.from({length:5},(_,i)=>({uid:'u'+i,raw:{}}));
 const pointers=accounts.map(a=>({uid:a.uid,raw:{weaponDungeonV1:{tickets:1,grantDay:0}}}));
 const row=E.report({accounts,pointers,from:day,to:day,now}).assets.find(r=>r.resource==='tickets');
 assert.equal(row.total,5);assert.equal(row.median,1);
});

test('economic projection keeps exact half-point cultivation but rejects fractional items and gold',()=>{
 const rows=new Map(),db={collection:()=>({doc:id=>id})},tx={set:(id,v)=>rows.set(id,v)};
 E.write(tx,db,'u','receipt','legacyDuel',{cultivation:1.5,gold:0.5,tickets:1.5},now);
 E.write(tx,db,'u','receipt','legacyDuel',{cultivation:1.5,gold:0.5,tickets:1.5},now);
 E.write(tx,db,'u','cost','answer',{cultivation:-0.5},now);
 assert.equal(rows.size,2);assert.deepEqual([...rows.values()][0].amounts,{cultivation:1.5});
 const r=E.report({from:day,to:day,events:[...rows.values()],accounts:Array.from({length:5},(_,i)=>({uid:'u'+i,raw:{stats:{totalScore:1.5}}}))});
 assert.deepEqual(r.flows.find(x=>x.resource==='cultivation'),{resource:'cultivation',observations:2,produced:1.5,consumed:0.5,net:1});
 assert.equal(r.assets.find(x=>x.resource==='cultivation').total,7.5);
});
