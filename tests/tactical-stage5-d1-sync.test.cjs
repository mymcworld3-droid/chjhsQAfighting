'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js');
const Codec=require('../public/d1-codec.js');
test('stage five reinforcements serialize with D1 after the first boss bar breaks',()=>{
 const now=2000000000000;
 let s=R.create({id:'stage5-d1',mode:'pve',players:[{uid:'u',atk:200,maxHp:1000}],trial:{seed:'testing',stage:5,layoutVersion:4,stage5Rescue:true},now});
 s.blocks=[];Object.assign(s.actors[0],{x:2,y:3,stamina:10,answered:1,correct:1});
 Object.assign(s.actors[1],{x:4,y:3,hp:1});
 s=R.apply(s,'u',{type:'attack',x:4,y:3},now);
 assert.equal(s.objective.type,'escape');
 const wave=s.actors.filter(a=>a.uid.startsWith('stage5-wave-'));
 assert.ok(wave.length>0);assert.ok(wave.every(a=>!Object.hasOwn(a,'home')||a.home!=null));
 assert.doesNotThrow(()=>Codec.encode(s));
});
test('missing optional monster home is omitted but an explicit patrol home survives',()=>{
 const chase=R.actor({uid:'a',bot:true,role:'chase'},{x:1,y:1});
 const patrol=R.actor({uid:'b',bot:true,role:'patrol',home:{x:2,y:2}},{x:2,y:2});
 assert.equal(Object.hasOwn(chase,'home'),false);assert.deepEqual(patrol.home,{x:2,y:2});
 assert.doesNotThrow(()=>Codec.encode([chase,patrol]));
});
