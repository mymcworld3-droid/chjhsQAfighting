'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../player-engagement.cjs'),register=require('../player-analytics-api.cjs');
const today='2026-12-09', now=Date.parse('2026-12-09T04:00:00Z');
test('activity classification, independent new and return labels, unknown is not churn',()=>{
  const p={firstDay:'2026-11-01',cohortEligible:true,seenDays:['2026-11-20','2026-12-06','2026-12-06','2026-12-07']};
  const a=E.activity(p,[{day:'2026-12-09'}],today);
  assert.equal(a.active7,3);assert.equal(a.classification,'regular');assert.equal(a.returning,true);assert.deepEqual(a.returnDays,['2026-12-06']);
  assert.equal(E.activity(null,[],today).classification,'unknown');
  assert.equal(E.activity({seenDays:['2026-12-02']},[],today).classification,'risk');
  assert.equal(E.activity({seenDays:['2026-11-25']},[],today).classification,'dormant');
  assert.equal(E.activity({seenDays:['2026-12-03','2026-12-04','2026-12-05','2026-12-06','2026-12-07']},[],today).classification,'high');
});
test('presence heat splits across local hour, legacy days are not inferred',()=>{
  const end=Date.parse('2026-12-09T02:00:20Z');
  const hours=E.addHours(null,end,60);
  assert.equal(hours[9],40);assert.equal(hours[10],20);assert.equal(hours.reduce((a,b)=>a+b),60);
  const h=E.heatmap([{day:today,presenceHours:hours},{day:today,presenceSeconds:1000}]);
  assert.equal(h.sampledDays,1);assert.equal(h.cells[2][9],40);assert.equal(h.cells[2][10],20);
});
test('search filters, pagination, data minimization and unknown time',()=>{
  const accounts=Array.from({length:30},(_,i)=>({uid:'u'+i,displayName:'修士'+i,email:'private',stats:{totalScore:i===1?20:0}}));
  const rows=E.playerRows({accounts,profiles:[],days:[{uid:'u1',day:today,presenceAtMs:now,presenceSeconds:60}],today});
  assert.equal(E.queryPlayers(rows,{page:1}).rows.length,5);
  const result=E.queryPlayers(rows,{search:'修士1',realm:'築基',status:'light'});
  assert.equal(result.total,1);assert.equal(result.rows[0].seconds30,60);assert.equal(result.rows[0].email,undefined);
  assert.equal(rows.find(r=>r.uid==='u0').seconds30,null);
});
test('mature funnel is nested, D14 and D30 exclude incomplete return days',()=>{
  const p=[{uid:'a',firstDay:'2026-11-30',cohortEligible:true,firstQuestionAt:new Date('2026-11-30T01:00:00Z'),firstThreeAt:new Date('2026-11-30T02:00:00Z'),seenDays:['2026-12-07']},
    {uid:'b',firstDay:'2026-11-30',cohortEligible:true,seenDays:['2026-12-07']},
    {uid:'c',firstDay:'2026-12-05',cohortEligible:true,seenDays:[]},
    {uid:'d',firstDay:'2026-11-24',cohortEligible:true,seenDays:['2026-12-08']},
    {uid:'e',firstDay:'2026-11-08',cohortEligible:true,seenDays:['2026-12-08']},
    {uid:'f',firstDay:'2026-11-09',cohortEligible:true,seenDays:['2026-12-09']}];
  assert.deepEqual(E.funnel(p,today,7).steps.map(s=>s.count),[2,1,1,1]);
  const r=register.__test.buildReport({visitors:[],players:p,days:[],events:[],now:new Date(now),range:7});
  assert.deepEqual(r.d14,{returned:1,eligible:1,rate:100});
  assert.deepEqual(r.d30,{returned:1,eligible:1,rate:100});
});
test('detail returns sanitized recent timeline and keeps historical missing times null',()=>{
  const d=E.details({user:{displayName:'修士',email:'private',stats:{}},profile:null,days:[{uid:'a',day:today,answers:5}],events:[{day:today,type:'verified_answer',mode:'trial',correct:true,at:new Date(now),question:'secret',answer:'secret'}],now,range:7,truncated:false});
  assert.equal(d.seconds,null);assert.equal(d.verifiedAnswers,1);assert.equal(d.accuracy,100);assert.equal(d.legacyAnswers,5);
  assert.equal(d.timeline[0].correct,true);assert.equal(d.timeline[0].question,undefined);assert.equal(d.email,undefined);assert.equal(d.daily.at(-1).seconds,null);
});
test('player list and detail deny anonymous and non-admin users before any analytics reads',async()=>{
  const routes=new Map(),a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
  register({post(path,h){routes.set(path,h);}},{resolve:()=>a,logger:{error(){}}});
  for(const path of ['players','player'])for(const [token,code] of [['',401],['Bearer fake-token',403]]){
    const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
    await routes.get('/api/admin/player-analytics/'+path)({get:()=>token,body:{uid:'victim',range:7}},res);
    assert.equal(res.code,code);
  }
});
