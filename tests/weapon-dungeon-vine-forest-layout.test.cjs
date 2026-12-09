'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../public/cultivation/weapon-dungeon-rules.js');
test('public forest is visible but locked until a wild clear',()=>{
 const p=W.progress(null,0);
 assert.equal(W.catalog(p).at(-1).id,W.VINE_ID);
 assert.equal(W.selection({dungeonId:W.VINE_ID,difficulty:0}).id,W.VINE_ID);
 assert.throws(()=>W.selection({dungeonId:W.VINE_ID,difficulty:6}),/副本難度無效/);
 const forest=()=>W.catalog(p).find(d=>d.id===W.VINE_ID);
 assert(W.dungeonLocked(p,W.VINE_ID));
 assert(forest().difficulties.every(d=>d.locked));
 assert.equal(forest().locked,true);
 assert.equal(forest().unlockMessage,W.VINE_UNLOCK_MESSAGE);
 W.recordClear(p,W.ID,0);assert.equal(forest().locked,true);
 W.recordClear(p,W.WILD_ID,0);assert.equal(forest().locked,false);
 assert.deepEqual(forest().difficulties.map(d=>d.locked),[false,true,true,true,true,true]);
 W.recordClear(p,W.VINE_ID,0);assert.equal(forest().difficulties[1].locked,false);
 assert.equal(W.progressFor(p,W.WILD_ID).clears[0],1);
 assert.equal(W.progressFor(W.progress(p,0),W.VINE_ID).clears[0],1);
});
test('forest layouts are deterministic and have seven valid enemies with correct atlas species',()=>{
 for(let i=0;i<6;i++)for(let k=0;k<32;k++){
  const m=W.layout('forest-'+k,i,W.VINE_ID);
  assert.deepEqual(m,W.layout('forest-'+k,i,W.VINE_ID));
  assert.equal(m.width,11);assert.equal(m.height,15);assert.equal(m.ground.length,165);
  assert.equal(m.enemies.length,7);assert.equal(m.enemies[0].species,5);
  assert.equal(m.enemies[0].dungeonRole,'vine-elite');assert.equal(m.enemies[0].boss,true);
  assert.equal(m.enemies.filter(e=>e.dungeonRole==='vine'&&e.species===5).length,3);
  assert.equal(m.enemies.filter(e=>e.dungeonRole==='flanker'&&e.species===2).length,3);
  const occupied=new Set(m.blocks.map(p=>p.x+','+p.y));
  const points=[m.spawn,...m.enemies.flatMap(e=>e.boss?[e,{x:e.x+1,y:e.y},{x:e.x,y:e.y+1},{x:e.x+1,y:e.y+1}]:[e])];
  for(const p of points){assert(p.x>0&&p.x<m.width-1&&p.y>0&&p.y<m.height-1);const key=p.x+','+p.y;assert(!occupied.has(key));occupied.add(key);}
  assert.equal(m.objective.type,'boss');
 }
});
