'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../public/cultivation/weapon-dungeon-rules.js'),R=require('../public/cultivation/tactical-rules.js');
const now=Date.UTC(2026,11,8);
test('forest role curves increase independently and new room carries a versioned balance snapshot',()=>{
 for(let i=0;i<6;i++){
  const b=W.VINE_BALANCE[i],m=W.layout('balance',i,W.VINE_ID);
  assert.equal(b.version,3);assert.deepEqual(m.weaponDungeon.vineBalance,b);
  assert.match(m.layoutHash,new RegExp('^vine-forest:v3:'+i+':[0-9a-f]+
  for(const [role,hp,atk,range] of [['vine-elite','bossHp','bossAtk','bossRange'],['vine','rootHp','rootAtk','rootRange'],['flanker','wolfHp','wolfAtk','wolfRange']]){
   for(const e of m.enemies.filter(e=>e.dungeonRole===role)){assert.equal(e.hpFactor,b[hp]);assert.equal(e.attackFactor,b[atk]);assert.equal(e.dungeonSkills[0].range,b[range]);}
   if(i){const p=W.VINE_BALANCE[i-1];assert(b[hp]>p[hp]);assert(b[atk]>p[atk]);assert(b[range]>=p[range]);}
  }
  assert.equal(b.escapeBudget,2);
 }
});
test('six tiers preserve a two-stamina escape and cap concurrent warnings across seeds and reachable positions',()=>{
 for(let i=0;i<6;i++)for(let seed=0;seed<12;seed++){
  const s=R.create({id:'balance',players:[{uid:'hero',atk:450,enemyScaleAttack:200,maxHp:1100}],trial:{seed:'balance-'+seed,weaponDungeon:{id:W.VINE_ID,difficulty:i}},now});
  const h=s.actors[0],b=s.weaponDungeon.vineBalance;
  for(const p of [{x:5,y:13},{x:5,y:10},{x:1,y:12},{x:9,y:12},{x:5,y:3}]){
   if(!R.canOccupy(s,h,p))continue;Object.assign(h,p,{stamina:2,slow:seed%2});
   R.prepareIntents(s);
   const danger=R.forestDanger(s),moves=R.moveCells(s,h);
   assert(danger.size<=b.maxDanger);
   assert(s.actors.filter(a=>a.bot&&a.intent?.kind==='attack').length<=b.maxAttacks);
   if(R.neighbours(s,h).some(q=>R.canOccupy(s,h,q)))assert(moves.some(q=>!danger.has(R.key(q))));
  }
 }
});
));
  assert.equal(m.layoutVersion,4);
  for(const [role,hp,atk,range] of [['vine-elite','bossHp','bossAtk','bossRange'],['vine','rootHp','rootAtk','rootRange'],['flanker','wolfHp','wolfAtk','wolfRange']]){
   for(const e of m.enemies.filter(e=>e.dungeonRole===role)){assert.equal(e.hpFactor,b[hp]);assert.equal(e.attackFactor,b[atk]);assert.equal(e.dungeonSkills[0].range,b[range]);}
   if(i){const p=W.VINE_BALANCE[i-1];assert(b[hp]>p[hp]);assert(b[atk]>p[atk]);assert(b[range]>=p[range]);}
  }
  assert.equal(b.escapeBudget,2);
 }
});
test('six tiers preserve a two-stamina escape and cap concurrent warnings across seeds and reachable positions',()=>{
 for(let i=0;i<6;i++)for(let seed=0;seed<12;seed++){
  const s=R.create({id:'balance',players:[{uid:'hero',atk:450,enemyScaleAttack:200,maxHp:1100}],trial:{seed:'balance-'+seed,weaponDungeon:{id:W.VINE_ID,difficulty:i}},now});
  const h=s.actors[0],b=s.weaponDungeon.vineBalance;
  for(const p of [{x:5,y:13},{x:5,y:10},{x:1,y:12},{x:9,y:12},{x:5,y:3}]){
   if(!R.canOccupy(s,h,p))continue;Object.assign(h,p,{stamina:2,slow:seed%2});
   R.prepareIntents(s);
   const danger=R.forestDanger(s),moves=R.moveCells(s,h);
   assert(danger.size<=b.maxDanger);
   assert(s.actors.filter(a=>a.bot&&a.intent?.kind==='attack').length<=b.maxAttacks);
   if(R.neighbours(s,h).some(q=>R.canOccupy(s,h,q)))assert(moves.some(q=>!danger.has(R.key(q))));
  }
 }
});
