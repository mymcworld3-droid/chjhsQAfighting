'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../learning-analytics.cjs');
const now=Date.parse('2026-12-09T02:00:00Z');
test('canonical learning metadata does not expose arbitrary or private text',()=>{
  const q={q:'private question',subject:'數學',difficulty:'easy',createdAtMs:now-1000,topic:'private custom scope',meta:{question_form:'direct-application',knowledge_points:[{subject:'數學',id:'math-1',name:'數與運算'}]}};
  const m=L.metadata(q,{profile:{educationLevel:'高中二年級',email:'private'},gameSettings:{focusedUnits:[]}},now);
  assert.equal(m.grade,'高中二年級');assert.equal(m.subject,'數學');assert.equal(m.chapter,null);assert.equal(m.elapsedMs,1000);
  assert.deepEqual(m.points,['數與運算']);assert.equal(m.questionHash.length,64);assert.doesNotMatch(JSON.stringify(m),/private/);
  assert.equal(L.metadata({...q,createdAtMs:now+10},{},now).elapsedMs,null);
});
test('repeats separated per player and period, difficulty strata and small groups suppressed',()=>{
  const rows=Array.from({length:5},(_,i)=>({uid:'u'+i,day:'2026-12-09',at:new Date(now+i),type:'verified_answer',correct:i<3,learning:{version:1,subject:'數學',difficulty:'easy',questionHash:'same',points:['數與運算'],elapsedMs:1000}}));
  rows.push({...rows[0],at:new Date(now+1000),correct:true});
  rows.push({...rows[0],at:new Date(now+2000),learning:{...rows[0].learning,difficulty:'hard',questionHash:'other'}});
  const r=L.summarize(rows,{filters:{difficulty:'easy'}});
  assert.equal(r.covered.n,6);assert.equal(r.covered.firstN,5);assert.equal(r.covered.firstAccuracy,60);assert.equal(r.covered.repeatN,1);assert.equal(r.covered.repeatAccuracy,100);
  assert.deepEqual(r.options.difficulty,['easy']);assert.equal(L.summarize(rows.slice(0,4)).covered,null);
  assert.equal(L.summarize(rows.slice(0,1),{individual:true}).covered.n,1);
  assert.doesNotMatch(JSON.stringify(r),/questionHash|u0/);
});
test('operational cache rate excludes pending or unknown requests',()=>{
  const rows=['generated','ai-bank','player-buffer','pending','unknown'].map(source=>({type:'learning_operation',kind:'generation',source,status:'ok',durationMs:50}));
  rows.push({type:'learning_operation',kind:'generation',source:'spare',status:'failed'});
  const r=L.operations(rows)[0];assert.equal(r.cacheDenominator,3);assert.equal(r.cacheHitRate,66.7);assert.equal(r.total,6);
});
test('coverage counts only approved original references',()=>{
  const c=L.coverage();assert.ok(c.indexedGroups>0);assert.ok(c.coveredGroups<=c.indexedGroups);assert.ok(c.approvedQuestions>=c.coveredGroups);
  assert.equal(c.rows.reduce((n,r)=>n+r.groups,0),c.indexedGroups);
});
test('learning endpoint checks admin before analytics reads',async()=>{
  const routes=new Map(),a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
  require('../player-analytics-api.cjs')({post(p,h){routes.set(p,h);}},{resolve:()=>a,logger:{error(){}}});
  for(const [token,code] of [['',401],['Bearer token',403]]){
    const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
    await routes.get('/api/admin/player-analytics/learning')({get:()=>token,body:{range:7}},res);assert.equal(res.code,code);
  }
});
