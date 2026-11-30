'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const R=require('../public/cultivation/tactical-rules.js');
const M=require('../public/cultivation/manual-rules.js');
const D=require('../public/cultivation/demon-domain-rules.js');
function create(){return D.create(R,M,{uid:'hero',name:'修士',stats:{attack:200,maxHp:1000},manualState:{},id:'demon-test'});}
test('domain is large, starts full, has reachable beasts and never overlaps walls',()=>{
  const s=create(),h=s.actors[0];assert.equal(s.width,36);assert.equal(s.height,26);assert.equal(h.stamina,10);assert.equal(s.actors.length,18);
  for(const a of s.actors)assert.equal(R.blocked(s,a),false);
  assert.ok(R.path(s,h,{x:34,y:24},h.uid)?.length>20);
});
test('domain replenishes exactly one per second, capped at ten; ordinary battles unchanged',()=>{
  const s=create();s.actors[0].stamina=2;
  assert.equal(D.replenish(s,1).actors[0].stamina,3);
  assert.equal(D.replenish(s,4).actors[0].stamina,6);
  assert.equal(D.replenish(s,30).actors[0].stamina,10);
  assert.equal(s.actors[0].stamina,2);
  assert.equal(D.replenish(s,0),s);assert.equal(D.replenish(s,.5),s);
  const ordinary={...s,demonDomain:false};assert.equal(D.replenish(ordinary,5),ordinary);
  const finished={...s,status:'finished'};assert.equal(D.replenish(finished,5),finished);
});
test('movement spends stamina and remote beasts do not chase; domain survives old turn limit',()=>{
  const s=create(),h=s.actors[0],remote=s.actors.at(-1);
  const moved=R.apply(s,h.uid,{type:'move',x:3,y:13});assert.equal(moved.actors[0].stamina,9);
  moved.turn=60;
  const next=R.apply(moved,h.uid,{type:'end'});
  assert.equal(next.status,'active');assert.equal(next.turn,61);
  assert.equal(next.actors.at(-1).x,remote.x);assert.equal(next.actors.at(-1).y,remote.y);
});
test('home shortcut follows learning and passive mode has no question adapter',()=>{
  const html=fs.readFileSync('public/index.html','utf8');
  assert.match(html,/data-home-action="learning"[^\n]*\n\s*<button[^\n]*data-home-action="demon-domain"/);
  const shell=fs.readFileSync('public/cultivation/battle-shell.js','utf8');
  assert.match(shell,/'demon-domain':Object.freeze\(\{timing:'real-time',questions:'none'/);
});

test('safe zone protects spawn and prevents combat inside',()=>{
  const s=create(),hero=s.actors[0],beast=s.actors[1];
  assert.deepEqual(s.safeZone,{x:0,y:11,width:5,height:5});
  assert.deepEqual(s.respawnPoint,{x:2,y:13});
  assert.equal(D.inSafeZone(s,hero),true);
  assert.equal(R.canOccupy(s,beast,{x:4,y:13}),false);
  assert.throws(()=>R.apply(s,hero.uid,{type:'attack',x:6,y:13}),/安全區/);
  beast.intent={kind:'attack',cells:[{x:hero.x,y:hero.y}],origin:{x:beast.x,y:beast.y},shape:'line',power:100};
  const next=R.apply(s,hero.uid,{type:'end'});
  assert.equal(next.actors[0].hp,hero.maxHp);
  assert.equal(next.actors[1].x,beast.x);
  assert.equal(next.actors[1].intent.kind,'wait');
  const outside=R.apply(s,hero.uid,{type:'move',x:5,y:13});
  assert.equal(D.inSafeZone(outside,outside.actors[0]),false);
  const back=R.apply(outside,hero.uid,{type:'move',x:4,y:13});
  assert.ok(back.actors.filter(a=>a.bot&&R.alive(a)).every(a=>a.intent.kind==='wait'));
});
test('death respawns player but preserves map and enemy progress',()=>{
  const s=create(),h=s.actors[0];
  Object.assign(h,{x:5,y:13,hp:1,stamina:0,slow:1});
  s.actors[2].hp=0;s.actors[1].hp=12;
  s.actors[1].intent={kind:'attack',cells:[{x:5,y:13}],origin:{x:6,y:13},shape:'line',power:1};
  const dead=R.apply(s,h.uid,{type:'end'});
  assert.equal(dead.status,'finished');assert.equal(dead.actors[0].hp,0);
  const respawned=D.respawn(R,dead,123456);
  assert.equal(respawned.status,'active');assert.equal(respawned.deaths,1);
  assert.deepEqual({x:respawned.actors[0].x,y:respawned.actors[0].y},s.respawnPoint);
  assert.equal(respawned.actors[0].hp,h.maxHp);assert.equal(respawned.actors[0].stamina,10);
  assert.equal(respawned.actors[0].slow,0);assert.equal(respawned.actors[2].hp,0);
  assert.equal(respawned.actors[1].hp,12);assert.deepEqual(respawned.blocks,s.blocks);
  assert.equal(D.respawn(R,respawned),respawned);
});
