'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../public/cultivation/weapon-dungeon-rules.js');
const R=require('../public/cultivation/tactical-rules.js');
const Rewards=require('../weapon-dungeon-rewards.cjs');
const NOW=Date.UTC(2026,11,8);
function room(difficulty=0,seed='vines'){
 return R.create({id:'vine-test',players:[{uid:'hero',atk:200,maxHp:10000}],trial:{seed,weaponDungeon:{id:W.VINE_ID,difficulty}},now:NOW});
}
test('forest is a public third dungeon, unlocks after Wilds, and has bow-only rewards',()=>{
 const p=W.progress(null,NOW);
 assert.equal(W.catalog(p).at(-1).id,W.VINE_ID);
 assert.equal(W.catalog(p).at(-1).locked,true);
 assert.ok(W.catalog(p).at(-1).difficulties.every(d=>d.locked));
 assert.equal(W.catalog(p,{allowHidden:true}).at(-1).id,W.VINE_ID);
 assert.equal(W.dungeonLocked(p,W.VINE_ID),true);
 W.recordClear(p,W.ID,0);
 assert.equal(W.dungeonLocked(p,W.VINE_ID),true);
 W.recordClear(p,W.WILD_ID,0);
 assert.equal(W.dungeonLocked(p,W.VINE_ID),false);
 assert.equal(W.catalog(p,{allowHidden:true}).at(-1).locked,false);
 assert.equal(W.progressFor(p,W.VINE_ID).unlocked,0);
 assert.equal(W.selection({dungeonId:W.VINE_ID,difficulty:0}).id,W.VINE_ID);
 assert.throws(()=>W.selection({dungeonId:W.VINE_ID,difficulty:6}),/副本難度無效/);
 for(const realm of ['煉氣','築基','金丹']){
   const pool=Rewards.poolFor(realm,W.VINE_ID);
   assert.equal(pool.length,2);
   assert(pool.every(b=>b.weaponType==='bow'));
 }
});
test('forest layout has valid footprints, rooted vines and deterministic locked warnings',()=>{
 for(let d=0;d<6;d++)for(let seed=0;seed<8;seed++){
   const s=room(d,'vine-'+seed),same=room(d,'vine-'+seed);
   assert.equal(s.width,11);assert.equal(s.height,15);
   assert.equal(s.actors.length,8);
   assert.equal(s.actors[1].dungeonRole,'vine-elite');
   assert.equal(s.actors.filter(a=>a.dungeonRole==='vine').length,3);
   assert.equal(s.actors.filter(a=>a.dungeonRole==='flanker').length,3);
   assert.equal(s.actors[1].species,5);
   assert(s.actors.filter(a=>a.dungeonRole==='vine').every(a=>a.species===5));
   assert(s.actors.filter(a=>a.dungeonRole==='flanker').every(a=>a.species===2));
   const footprints=s.actors.flatMap(a=>R.footprint(a));
   assert.equal(new Set(footprints.map(R.key)).size,footprints.length);
   assert(footprints.every(p=>!R.blocked(s,p)));
   assert.deepEqual(s.actors.map(a=>a.intent),same.actors.map(a=>a.intent));
   const danger=R.forestDanger(s);
   const hero=s.actors[0];hero.stamina=4;
   if(danger.size)assert(R.moveCells(s,hero).some(p=>!danger.has(R.key(p))));
   for(const a of s.actors.filter(a=>a.dungeonRole==='vine'))assert.equal(R.monsterRoute(s,a,hero).length,1);
   for(const a of s.actors.filter(a=>a.intent?.kind==='attack'))assert.equal(a.intent.warning,'locked');
 }
});
test('warning tax is immediate, non-stacking, preview and actual cost agree, and player movement does not retarget',()=>{
 let s=room();const h=s.actors[0],m=s.actors[1];
 Object.assign(h,{x:5,y:10,stamina:1});
 s.blocks=[];s.actors=s.actors.slice(0,3);
 for(const a of s.actors.slice(1))a.intent={kind:'attack',warning:'locked',cells:[{x:5,y:11}]};
 const p={x:5,y:11},route=R.path(s,h,p,h.uid);
 assert.equal(R.routeCost(s,h,route),2);
 assert.equal(R.moveCells(s,h).some(q=>R.key(q)===R.key(p)),false);
 assert.throws(()=>R.apply(s,h.uid,{type:'move',...p},NOW));
 h.stamina=2;
 assert.equal(R.moveCells(s,h).find(q=>R.key(q)===R.key(p)).cost,2);
 const before=s.actors.slice(1).map(a=>a.intent);
 s=R.apply(s,h.uid,{type:'move',...p},NOW);
 assert.equal(s.actors[0].stamina,0);
 assert.equal(s.actors[0].y,11);
 assert.deepEqual(s.actors.slice(1).map(a=>a.intent),before);
 assert.deepEqual(s.actors[0].vineLastDirection,{x:0,y:1});
 for(const a of s.actors.slice(1))a.hp=0;
 assert.equal(R.forestDanger(s).size,0);
});

test('weighted route can avoid a taxed tile, and slow limits distance rather than stamina',()=>{
 const s=room(),h=s.actors[0];Object.assign(h,{x:5,y:10,stamina:4,slow:1});s.blocks=[];s.actors=s.actors.slice(0,3);
 for(const m of s.actors.slice(1))m.intent={kind:'attack',warning:'locked',cells:[{x:5,y:11},{x:5,y:12}]};
 const p={x:5,y:12};assert.equal(R.routeCost(s,h,R.path(s,h,p,h.uid)),4);assert.equal(R.moveCells(s,h).find(q=>R.key(q)===R.key(p)).cost,4);
 assert(!R.moveCells(s,h).some(q=>R.dist(h,q)>2));
});
