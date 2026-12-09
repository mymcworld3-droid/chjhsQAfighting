'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../combat-balance.cjs'),R=require('../public/cultivation/tactical-rules.js'),M=require('../public/cultivation/manual-rules.js');
const now=2000000000000,day='2033-05-18';
test('telemetry does not change movement, stamina or public combat state',()=>{
  const s=R.create({id:'arena-0123456789abcdef',mode:'pve',players:[{uid:'u1',atk:200,maxHp:1000}],now});
  s.actors[0].stamina=10;s.blocks=[];
  const plain=R.apply(s,'u1',{type:'move',x:2,y:3},now+1000);
  s.analyticsCombat={version:1,startedAtMs:now,players:{},retry:false};
  const tracked=R.apply(s,'u1',{type:'move',x:2,y:3},now+1000);
  const metric=B.tacticalSummary(tracked,tracked.actors[0]);
  assert.equal(metric.stamina,1);assert.equal(metric.durationMs,1000);
  delete tracked.analyticsCombat;assert.deepEqual(tracked,plain);
});
test('verified samples separate wins, exits, skill damage, missing historical telemetry and account denominators',()=>{
  const book=M.BOOKS[0],sk=book.skills[0],w={id:book.id,level:1,stars:0};
  const balance={version:1,realm:'築基',stage:1,durationMs:5000,weapons:[w],skills:[{id:sk.id,weapon:book.id,level:1,stars:0,casts:2,damagingCasts:1,hits:3,damage:120,absorbed:20,stamina:4}],skillCoverage:true,stamina:5,retry:true,enemies:{1:{damage:20,hits:1,deaths:0}}};
  const events=[{uid:'a',day,type:'verified_battle',mode:'trial',outcome:'win',balance},{uid:'a',day,type:'verified_exit',mode:'trial',outcome:'exit',balance:{...balance,skills:[],retry:false}},{uid:'b',day,type:'verified_battle',mode:'trial',outcome:'loss'}];
  const result=B.report({accounts:['a','b'],manuals:[{uid:'a',raw:{books:{[book.id]:{exp:0}},weaponIds:[book.id,null]}}],days:[{uid:'b'}],events,from:day,to:day});
  assert.equal(result.active,2);assert.equal(result.modes[0].participants,2);
  assert.equal(result.coverage.selected,2);assert.equal(result.stages[0].clearRate,50);assert.equal(result.stages[0].exitRate,50);assert.equal(result.stages[0].retries,1);
  assert.equal(result.skills[0].damageCastRate,50);assert.equal(result.skills[0].damagePerCast,60);
  assert.equal(result.weapons.find(w=>w.id===book.id).winRate,100);
  assert.equal(B.report({events,filters:{level:'99'}}).coverage.selected,0);
});
test('balance report rejects unauthenticated and non-admin requests before any analytics reads',async()=>{
  const register=require('../player-analytics-api.cjs'),routes=new Map();
  const a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
  register({post(p,h){routes.set(p,h);}},{resolve:()=>a,logger:{error(){}}});
  for(const [token,code] of [['',401],['Bearer token',403]]){
    const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
    await routes.get('/api/admin/player-analytics/balance')({get:()=>token,body:{range:7}},res);assert.equal(res.code,code);
  }
});

test('missing duration is not treated as a zero-time clear and newer learning modes are visible',()=>{
 const events=[{uid:'u',day,type:'verified_battle',mode:'trial',outcome:'win',balance:{version:1,stage:1,realm:'築基'}},{uid:'v',day,type:'verified_battle',mode:'trial',outcome:'win',balance:{version:1,stage:1,realm:'築基',durationMs:8000}},{uid:'u',day,type:'verified_answer',mode:'meditation',correct:true}];
 const report=B.report({events});assert.equal(report.stages[0].clearSeconds,8);assert.equal(report.stages[0].clearTimed,1);assert.equal(report.modes.find(r=>r.key==='meditation').answers,1);
});
