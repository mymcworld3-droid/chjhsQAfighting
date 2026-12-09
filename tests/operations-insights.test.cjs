'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),I=require('../operations-insights.cjs'),M=require('../public/cultivation/manual-rules.js');
const today='2026-12-09',day='2026-12-08',at=new Date(day+'T12:00:00Z');
test('Wilson score interval handles boundaries and excludes missing samples',()=>{
 assert.equal(I.wilson(0,0),null);assert.equal(I.wilson(4,3),null);
 assert.deepEqual(I.wilson(0,30),{n:30,k:0,rate:0,low:0,high:11.4});
 const a=I.wilson(30,30);assert.equal(a.low,88.6);assert.equal(a.high,100);
});
test('weapon comparisons exclude overlapping players, control equipment and require enough distinct players',()=>{
 const [a,b]=M.BOOKS.slice(0,2);
 const battle=(uid,id,outcome,level=1)=>({uid,day,at,type:'verified_battle',mode:'trial',outcome,balance:{version:1,realm:'築基',stage:1,weapons:[{id,level,stars:0}]}});
 const rows=Array.from({length:30},(_,i)=>battle('left'+i,a.id,'win')).concat(Array.from({length:30},(_,i)=>battle('right'+i,b.id,'loss')));
 assert.equal(I.weaponRows(rows).rows.length,2);
 assert.equal(I.weaponRows(rows.filter(x=>x.uid!=='left0')).rows.length,0);
 assert.equal(I.weaponRows(rows.map(x=>x.outcome==='loss'?{...x,balance:{...x.balance,weapons:[{id:b.id,level:2,stars:0}]}}:x)).rows.length,0);
 assert.equal(I.weaponRows(Array.from({length:60},()=>battle('same',a.id,'win'))).rows.length,0);
 assert.equal(I.weaponRows(rows.map((x,i)=>({...x,uid:'same'+i%30}))).rows.length,0);
});
test('learning weakness excludes repeated questions, uses one sample per learner and fixed difficulty',()=>{
 const rows=Array.from({length:30},(_,i)=>({uid:'private'+i,day,at,type:'verified_answer',correct:false,learning:{version:1,grade:'高中二年級',subject:'數學',difficulty:'hard',points:['數與運算'],questionHash:'q'+i}}));
 assert.equal(I.learningRows(rows).rows.length,1);
 assert.equal(I.learningRows(rows.slice(1)).rows.length,0);
 const r=I.report({today,range:7,events:rows});
 assert.equal(r.learning.rows[0].observed.n,30);assert.doesNotMatch(JSON.stringify(r),/private|questionHash/);
 assert.equal(I.report({today,range:7,events:rows,truncated:{events:true}}).learning.rows.length,0);
 assert.equal(I.report({today,range:7,events:rows.map(x=>({...x,day:today}))}).learning.rows.length,0);
});
test('activity signals hide rare groups and never return identifiers',()=>{
 const profiles=Array.from({length:5},(_,i)=>({uid:'secret'+i,lastDay:'2026-11-30'}));
 const r=I.report({today,range:7,profiles,days:[],events:[]});
 assert.equal(r.active.risk,5);assert.equal(r.active.dormant,null);assert.doesNotMatch(JSON.stringify(r),/secret/);
 assert.equal(I.report({today,range:7,profiles:profiles.slice(1)}).active.risk,null);
 assert.equal(I.report({today,range:7,profiles,truncated:{profiles:true}}).active,null);
 assert.equal(r.history.length,14);assert.ok(r.history.every(x=>x.active===null&&x.answers===null&&x.goldNet===null));
});
test('insights route denies unauthenticated and non-admin reads',async()=>{
 const routes=new Map(),a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
 require('../player-analytics-api.cjs')({post(p,h){routes.set(p,h);}},{resolve:()=>a,logger:{error(){}}});
 for(const [token,code] of [['',401],['Bearer token',403]]){
 const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
 await routes.get('/api/admin/player-analytics/insights')({get:()=>token,body:{range:7}},res);assert.equal(res.code,code);}
});

test('quality-confirmed question hashes exclude affected future telemetry without returning hashes',()=>{
 const rows=Array.from({length:30},(_,i)=>({uid:'private'+i,day,at,type:'verified_answer',correct:false,learning:{version:1,grade:'高中二年級',subject:'數學',difficulty:'hard',points:['數與運算'],questionHash:'question'+i,qualityHash:'invalid'}}));
 const invalidHashes=new Set(['invalid']);
 assert.equal(I.report({today,range:7,events:rows,invalidHashes}).learning.rows.length,0);
 assert.equal(I.report({today,range:7,events:rows,truncated:{quality:true}}).learning.tested,0);
 assert.equal(require('../learning-analytics.cjs').summarize(rows,{invalidHashes}).covered,null);
});
test('D1 gateway monitoring records actual successful and failed invocations',async()=>{
 const S=require('../system-analytics.cjs'),D=require('../d1-usage.cjs');
 const ok=D.wrapGateway(async()=>[{meta:{rows_read:1,rows_written:0}}]),fail=D.wrapGateway(async()=>{throw Error('unavailable');});
 await ok([{sql:'SELECT 1'}]);await assert.rejects(fail([{sql:'SELECT 1'}]));
 const row=S.snapshot().database.find(x=>x.label==='D1 gateway');assert.equal(row.calls,2);assert.equal(row.failures,1);
});

test('simultaneous bounds widen with family size and never exclude observed proportion',()=>{
 const r=I.wilson(15,30),a=I.simultaneous(r,1),b=I.simultaneous(r,100);
 assert.ok(a.low<=50&&a.high>=50);assert.ok(b.low<a.low&&b.high>a.high);
 assert.ok(I.simultaneous(I.wilson(0,30),10).high>0);
});
