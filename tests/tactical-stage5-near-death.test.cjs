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
 assert.equal(s.actors[1].atk,Math.max(Math.round(atk*1.8),950));
 assert.equal(s.actors[1].maxHp,2600);
 const wave=s.actors.filter(a=>a.uid.startsWith('stage5-wave-'));assert.equal(wave.length,4);
 const scale=s.actors[0].enemyScaleAttack||s.actors[0].atk;
 for(const a of wave){assert.equal(a.atk,Math.round(scale*.90));assert.equal(a.maxHp,Math.round(scale*3.4));}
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
 let s=enter();s.turn=5;warned(s,1000,1);s.actors[1].intent.cells=[{x:2,y:2}];
 s=R.apply(s,'u',{type:'end'},now);assert.equal(s.status,'active');assert.equal(s.objective.completed,false);assert.equal(s.actors[0].hp,1000);
 warned(s,1000,1);const previous=structuredClone(s);
 s=R.apply(s,'u',{type:'end'},now);assert.equal(s.actors[0].hp,50);assert.equal(s.status,'finished');assert.equal(s.winner,'player');assert.equal(s.objective.rescueReady,true);
 assert.equal(s.turn,previous.turn);assert.ok(!A.plan(previous,s,'u').some(scene=>scene.kind==='finish'));
});
test('lethal second phase attack stops at one HP instead of defeat; first phase stays lethal',()=>{
 let s=warned(enter(),500,2000);s=R.apply(s,'u',{type:'end'},now);
 assert.equal(s.actors[0].hp,1);assert.equal(s.winner,'player');assert.equal(s.objective.completed,true);
 s=R.create({id:'first-bar',mode:'pve',players:[{uid:'u',atk:200,maxHp:1000}],trial:{seed:'testing',stage:5,layoutVersion:4,stage5Rescue:true},now});
 s.blocks=[];warned(s,500,2000);s=R.apply(s,'u',{type:'end'},now);
 assert.equal(s.actors[0].hp,0);assert.equal(s.winner,'monster');
});

test('restored Shen renderer triggers only the escape phase of story-enabled boss rooms',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
 const main=read('cultivation/tactical-combat.js'),story=read('cultivation/stage3-simulator.js');
 const launch=main.slice(main.indexOf('async function launchShenEncounter'),main.indexOf('// Native story session'));
 const vm=require('node:vm'),calls=[];
 const announce=main.slice(main.indexOf('function maybeAnnounceBoss(){'),main.indexOf('function trialFeedbackContext(){'));
 const ctx=vm.createContext({modalOpen:false,state:{id:'regular',mode:'pve',status:'active',objective:{type:'boss'}},
  CombatImpact:{bossStatus:()=>({alive:true,name:'首領'})},shenOpeningRooms:new Set(),shenRoomKey:s=>s.id,
  renderer:{isAnimating:false,isSettling:false},bossTransitionPending:null,bossIntroSeenRoom:'',
  launchShenEncounter:kind=>calls.push(kind),showBossBanner:kind=>calls.push(kind)});
 vm.runInContext(announce,ctx);
 ctx.maybeAnnounceBoss();assert.deepEqual(calls,['entry']);
 ctx.state={id:'story',mode:'pve',status:'active',objective:{type:'escape',stage5Rescue:true}};
 ctx.maybeAnnounceBoss();assert.deepEqual(calls,['entry','opening']);
 ctx.shenOpeningRooms.add('story');ctx.maybeAnnounceBoss();assert.deepEqual(calls,['entry','opening']);
 assert.match(main,/state\.objective\?\.stage5Rescue&&state\.objective\.type==='escape'&&state\.objective\.completed/);
 assert.match(launch,/kind,complete:finish,fail/);
 assert.doesNotMatch(launch,/createElement\('iframe'\)|trial-shen\.html|stage5-simulator\.html/);
 assert.match(launch,/renderer:battleRenderer/);
 assert.match(launch,/background:transparent!important/);
 assert.match(launch,/const canvas=battleRenderer\.canvas/);
 assert.match(launch,/render\(scene\).*battleRenderer\.update\(scene/);
 assert.match(story,/export function createShenEncounter\(native=null\)/);
 assert.match(story,/renderer=native\.renderer/);
 assert.match(story,/if\(native\)\{native\.render\(state\);return;\}/);
 assert.match(story,/if\(encounter\.kind==='opening'\)\{await opening\(\);/);
 assert.match(story,/else\{await rescue\(\);\}/);
 assert.match(story,/if\(!native\)renderer\.destroy\(\)/);
 assert.ok(!story.includes('shen-help-'));
 assert.ok(story.includes('此關已破 · 絕境逢生'));
});

test('escape reinforcements spread across directions, avoid adjacent cells and respect live boss footprint',()=>{
 const s=enter(),h=s.actors[0],wave=s.actors.filter(a=>a.uid.startsWith('stage5-wave-'));
 const occupied=new Set(R.footprint(s.actors[1]).map(R.key));
 for(const a of wave){
   assert.ok(R.dist(a,h)>=2&&R.dist(a,h)<=4,'spawn close but never directly adjacent');
   assert.ok(!occupied.has(R.key(a)),'no overlap with boss or other living beasts');
   assert.ok(R.canOccupy(s,a,a));occupied.add(R.key(a));
 }
 assert.ok(wave.some(a=>a.x<h.x)&&wave.some(a=>a.y<h.y)&&wave.some(a=>a.y>h.y),'cover multiple sides not just the boss direction');
});
test('reinforcements spawn near the relocated hero with legal edge and blocked terrain handling',()=>{
 let s=enter(),h=s.actors[0];s.actors=s.actors.slice(0,2);Object.assign(h,{x:0,y:0,hp:1000,shield:0});Object.assign(s.actors[1],{x:Math.max(3,s.width-3),y:Math.max(3,s.height-3),atk:1,intent:{kind:'wait'}});
 s.blocks=[{x:1,y:1},{x:2,y:0}];const before=s.objective.spawnIndex;
 s=R.apply(s,'u',{type:'end'},now);const added=s.actors.filter(a=>a.uid.startsWith('stage5-wave-')&&Number(a.uid.slice(12))>=before);
 assert.equal(added.length,3);
 for(const a of added){assert.ok(R.dist(a,s.actors[0])>=2);assert.ok(R.dist(a,s.actors[0])<=4);assert.ok(R.canOccupy(s,a,a));}
 assert.equal(new Set(added.map(R.key)).size,3);
 assert.ok(added.some(a=>a.x===0||a.y===0),'legal edge cells should be usable');
});

test('enraged boss damage scales with max HP; guard and shield retain their ordinary effect',()=>{
 for(const maxHp of [500,1000,2500,10000]){
   let s=warned(enter(),maxHp,1);s.actors[0].maxHp=maxHp;
   s=R.apply(s,'u',{type:'end'},now);
   assert.equal(s.actors[0].hp,Math.max(1,maxHp-Math.ceil(maxHp*.95)));
   assert.equal(s.objective.rescueReady,true);
 }
 let s=warned(enter(),1000,1);s.actors[0].shield=600;
 s=R.apply(s,'u',{type:'end'},now);
 assert.equal(s.actors[0].hp,650);assert.equal(s.status,'active');assert.equal(s.objective.rescueReady,false);
});
