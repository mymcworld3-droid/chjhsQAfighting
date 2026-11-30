'use strict';
// Offline comparison: independent stages, no player data or API calls.
// Run: node scripts/accept-early-progression-candidate.cjs
const S=require('./lib/tactical-balance.cjs'), C=require('../early-progression-v3-candidate.cjs');
const R=S.R;
const rows=[];
for(let stage=1;stage<=10;stage++){
 const row={stage};
 for(const boosted of [false,true]){
  const runs=[];
  for(let sample=0;sample<3;sample++){
   const uid='hero',atk=200+Math.min(5,Math.max(0,stage-1));
   const skills=stage===1?[]:stage>=6?['wind-slash','wind-step']:['wind-slash'];
   let s=R.create({id:'sim-'+stage,players:[{uid,atk,baseAtk:atk,maxHp:1000,enemyScaleAttack:200,manualSkills:skills,manualWeaponMode:true,manualWeaponIds:stage===1?[null,null]:['sword-wind',null],trainingAccessScore:0}],trial:{stage,seed:'0123456789abcdef0123456789abcdef'+sample,layoutVersion:4},now:S.NOW});
   if(boosted)for(const a of s.actors.filter(a=>a.bot)){a.maxHp=Math.round(a.maxHp*C.trialHpFactor(stage));a.hp=a.maxHp;}
   let i=0;
   while(s.status==='active'&&i++<45)s=S.playTurn(s,uid,{accuracy:.8,seed:'balance:'+stage+':'+sample,flightPolicy:true});
   runs.push({win:s.winner==='player',answers:s.actors[0].answered,hp:s.actors[0].hp,turns:s.turn,reason:s.finishReason});
  }
  row[boosted?'candidate':'baseline']=runs;
 }
 rows.push(row);
}
console.log(JSON.stringify(rows,null,2));
