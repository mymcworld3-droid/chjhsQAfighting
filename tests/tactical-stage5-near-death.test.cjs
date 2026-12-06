'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js');
const A=require('../public/cultivation/tactical-animation.js');
const now=2000000000000;
function enter(){
 let s=R.create({id:'stage5-rescue',mode:'pve',players:[{uid:'u',atk:200,maxHp:1000}],trial:{seed:'testing',stage:5,layoutVersion:4,stage5Rescue:true},now});
 s.blocks=[];Object.assign(s.actors[0],{x:2,y:3,stamina:10,answered:1,correct:1});
 Object.assign(s.actors[1],{x:4,y:3,hp:1});const atk=s.actors[1].atk;
 s=R.apply(s,'u',{type:'attack',x:4,y:3},now);
 assert.equal(s.status,'active');assert.equal(s.objective.type,'escape');
 assert.equal(s.actors[1].atk,Math.round(atk*1.6));
 assert.equal(s.objective.rounds,undefined);assert.equal(s.objective.completedRounds,undefined);
 return s;
}
function warned(s,hp,attack){
 s.actors=s.actors.slice(0,2);const [h,m]=s.actors;
 Object.assign(h,{x:2,y:3,hp,shield:0,guard:0,counter:0});
 Object.assign(m,{x:3,y:3,atk:attack,intent:{version:2,kind:'boss-attack',cells:[{x:2,y:3}],origin:{x:3,y:3},target:{x:2,y:3},power:1}});
 return s;
}
test('stage five has no fixed rescue count; only a critical hit triggers rescue',()=>{
 let s=enter();s.turn=5;warned(s,1000,1);
 s=R.apply(s,'u',{type:'end'},now);assert.equal(s.status,'active');assert.equal(s.objective.completed,false);
 warned(s,110,15);const previous=structuredClone(s);
 s=R.apply(s,'u',{type:'end'},now);assert.equal(s.actors[0].hp,95);assert.equal(s.status,'finished');assert.equal(s.winner,'player');assert.equal(s.objective.rescueReady,true);
 assert.equal(s.turn,previous.turn);assert.ok(!A.plan(previous,s,'u').some(scene=>scene.kind==='finish'));
});
test('lethal second phase attack stops at one HP instead of defeat; first phase stays lethal',()=>{
 let s=warned(enter(),500,2000);s=R.apply(s,'u',{type:'end'},now);
 assert.equal(s.actors[0].hp,1);assert.equal(s.winner,'player');assert.equal(s.objective.completed,true);
 s=R.create({id:'first-bar',mode:'pve',players:[{uid:'u',atk:200,maxHp:1000}],trial:{seed:'testing',stage:5,layoutVersion:4,stage5Rescue:true},now});
 s.blocks=[];warned(s,500,2000);s=R.apply(s,'u',{type:'end'},now);
 assert.equal(s.actors[0].hp,0);assert.equal(s.winner,'monster');
});

test('formal campaign delegates opening and rescue to the same simulator dialogue engine',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
 const main=read('cultivation/tactical-combat.js'),story=read('cultivation/stage3-simulator.js'),html=read('stage5-simulator.html');
 assert.ok(main.includes("launchShenEncounter('opening')"));
 assert.ok(main.includes("kind,complete:finish,fail"));
 assert.ok(main.includes("stage5-simulator.html?encounter=1"));
 assert.ok(!main.includes('牠怎麼又站起來了！？'));
 assert.ok(story.includes("encounter.kind==='opening'?opening().then(()=>encounter.complete()):rescue()"));
 assert.ok(story.includes("document.body.classList.add('formal-encounter','shen-formal-encounter')"));
 assert.ok(html.includes('.shen-formal-encounter .controls'));
 assert.ok(story.includes("encounter.fail()"));
 assert.ok(!story.includes('shen-help-'));
 assert.ok(story.includes('此關已破 · 絕境逢生'));
});
