const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js');
const create=(stage=5,enabled=true)=>R.create({id:'stage5-test',players:[{uid:'p',atk:10000,enemyScaleAttack:200,maxHp:100000}],trial:{stage,seed:'stage5-rescue-test',layoutVersion:4,stage5Rescue:enabled}});
test('stage five story opts in only for its boss stage; stage three remains ordinary',()=>{
 assert.equal(create(3).objective.stage5Rescue,undefined);assert.equal(create(5,false).objective.stage5Rescue,undefined);
 const s=create();assert.equal(s.objective.type,'boss');assert.equal(s.objective.stage5Rescue,true);assert.equal(s.actors.filter(a=>a.bot).length,1);
 const boss=s.actors.find(a=>a.boss);assert.equal(boss.maxHp,978);assert.equal(boss.hp,978);
 assert.ok(create(5,false).actors.find(a=>a.boss).maxHp<2200);
});
test('first bar cannot be skipped; reinforcements keep spawning without a round or seven-beast cap',()=>{
 let s=create();const hero=s.actors[0],boss=s.actors.find(a=>a.boss);
 const cells=[];for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){const p={x,y};if(R.canOccupy(s,hero,p)&&R.footprint(boss).some(q=>R.dist(p,q)===1))cells.push(p);}
 assert.ok(cells.length);Object.assign(hero,cells[0],{stamina:10});R.prepareIntents(s);
 const target=R.footprint(boss).sort((a,b)=>R.dist(a,hero)-R.dist(b,hero))[0];
 s=R.apply(s,'p',{type:'attack',...target});
 assert.equal(s.objective.type,'escape');assert.equal(s.actors.find(a=>a.boss).hp,2600);assert.equal(s.actors.find(a=>a.boss).maxHp,2600);assert.ok(s.actors.find(a=>a.boss).atk>=Math.ceil(hero.maxHp*.95));assert.equal(s.objective.spawnIndex,4);assert.equal(s.objective.completedRounds,undefined);
 const wave=s.actors.filter(a=>a.uid.startsWith('stage5-wave-'));assert.equal(wave.length,4);
 assert.ok(wave.every(a=>R.inside(s,a)&&R.canOccupy(s,a,a)));
 assert.ok(wave.every(a=>R.dist(a,s.actors[0])>=2));
 assert.equal(new Set(wave.map(a=>R.key(a))).size,wave.length);
 assert.equal(s.status,'active');
 const initial=s.objective.spawnIndex;
 for(let i=1;i<=5;i++){
   // Isolate reinforcement growth from the independent near-lethal rescue condition.
   // A QA-only shield absorbs attacks, without changing enemy attack or spawn rules.
   s.actors[0].shield=1000000;
   s=R.apply(s,'p',{type:'end'});
   assert.equal(s.status,'active');assert.equal(s.objective.completed,false);
   assert.equal(s.objective.spawnIndex,initial+3*i);
 }
 assert.ok(s.actors.filter(a=>a.bot&&R.alive(a)).length>7);
 assert.equal(s.objective.rescueReady,false);
 assert.equal(s.objective.completedRounds,undefined);
});

test('first stage does not revive at half HP or announce phase two early',()=>{
 const s=create(),boss=s.actors.find(a=>a.boss);boss.hp=400;R.prepareIntents(s);assert.equal(boss.phase,1);assert.equal(s.objective.type,'boss');
});
