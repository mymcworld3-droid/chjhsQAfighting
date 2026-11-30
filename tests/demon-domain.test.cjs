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
