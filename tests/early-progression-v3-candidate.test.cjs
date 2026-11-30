'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../early-progression-v3-candidate.cjs');
const t=2000000000000;
const pointer=(best,clears)=>({trial:{best},weaponDungeonV1:{clears:[clears]}});
function gain(r,delta,p=pointer(10,2),now=t,firstExercise=false){return R.apply(r,{delta,pointer:p,now,firstExercise});}
test('legacy migration preserves exact rank at each boundary and never reduces score',()=>{
 for(let i=0;i<R.OLD.length;i++){const x=R.migrateLegacy({totalScore:R.OLD[i],realmDungeonGateV1:{reserve:7}});assert.equal(x.score,R.NEW[i]);assert.equal(R.tier(x.score),i);assert.equal(x.state.reserve,7);}
 for(let x=0;x<3000;x++){assert.equal(R.tier(R.mapLegacy(x)),R.tier(x,R.OLD));assert.ok(R.mapLegacy(x)>=x);}
});
test('foundation requires trial three; first effective cultivation starts server clock',()=>{
 let r=gain(R.initial(),400,pointer(2,0),t,true);assert.equal(r.score,19);assert.equal(r.state.reserve,381);assert.equal(r.state.startedAtMs,t);
 r=gain(r,1,pointer(3,0),t+100);assert.equal(r.score,30);assert.equal(r.state.reserve,371);
});
test('first 24 hours cap at 79 even with unlimited rewards and successful clears',()=>{
 for(const hours of [0,1,12,23.999]){let r=gain(R.initial(),1,pointer(20,30),t,true);r=gain(r,100000,pointer(20,30),t+Math.floor(hours*3600000));assert.equal(r.score,79);assert.equal(r.score+r.state.reserve,100001);}
});
test('golden requires all three independent conditions and trusted timestamp',()=>{
 const r=gain(R.initial(),1000,pointer(10,2),t,true);
 for(const p of [pointer(9,2),pointer(10,1)])assert.equal(gain(r,1,p,t+R.DAY).score,79);
 assert.equal(gain(r,1,pointer(10,2),t+R.DAY-1).score,79);
 const next=R.apply(r,{pointer:pointer(10,2),now:t+R.DAY,check:true});assert.equal(next.score,80);assert.equal(next.score+next.state.reserve,1000);
 const missing=gain(R.initial(),1000,pointer(20,30),t+R.DAY,false);assert.equal(missing.score,79);
});
test('negative answer does not draw from reserve and existing golden rank is not re-gated',()=>{
 const r=gain(R.initial(),1000,pointer(10,2),t,true);const wrong=gain(r,-1,pointer(10,2),t+R.DAY);
 assert.equal(wrong.score,78);assert.equal(wrong.state.reserve,r.state.reserve);
 const legacy=R.migrateLegacy({totalScore:28});assert.equal(gain(legacy,1,pointer(0,0)).score,81);
});
test('weapon dungeon count covers all difficulties and alternative dungeons',()=>{
 assert.equal(R.clearCount({weaponDungeonV1:{clears:[1,2],byDungeon:{wild:{clears:[3]}}}}),6);
});
test('first battle unchanged; proposed HP factors are scoped to stages 2-10',()=>{
 assert.equal(R.trialHpFactor(1),1);assert.equal(R.trialHpFactor(5),1.5);assert.equal(R.trialHpFactor(10),1.6);assert.equal(R.trialHpFactor(11),1);
});
