'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js'),D=require('../public/cultivation/dungeon-skill-resolution.js'),C=require('../public/cultivation/bow-weapon-catalog.js'),B=require('../public/cultivation/bow-weapon-rules.js'),M=require('../public/cultivation/manual-rules.js');
const p=(x,y)=>({x,y}),sk=id=>C.BY_SKILL[id],now=2000000000000,origin=p(5,6);
function trial(enemy,blocks=[]){
 const s=R.create({id:'bow-private-test',mode:'pve',players:[{uid:'u',name:'u',atk:100,maxHp:10000,manualSkills:[]}],now});
 Object.assign(s,{width:13,height:13,blocks,objective:null,actors:s.actors.slice(0,2)});
 Object.assign(s.actors[0],{...origin,atk:100,stamina:10});
 Object.assign(s.actors[1],{...enemy,hp:1000,maxHp:1000,shield:0,guard:0,counter:0,boss:false,footprint:{width:1,height:1}});
 return s;
}
function dungeon(enemy,blocks=[]){
 const map={width:13,height:13,tiles:Array(169).fill(1)};for(const q of blocks)map.tiles[q.y*13+q.x]=0;
 return {map,room:{status:'assembled',battleAppliedTick:1,members:{u:{uid:'u',position:origin,battleHealth:10000,explorationStamina:10}},enemies:[{id:'e',kind:'wolf',position:enemy,battleHealth:1000,battleMaxHealth:1000}]}};
}
test('bow authorization agrees with the release gate',()=>{
 for(const b of C.BOOKS){assert.equal(M.BY_BOOK[b.id],C.RELEASED?b:undefined);for(const s of b.skills)assert.equal(M.BY_SKILL[s.id],C.RELEASED?s:undefined);}
});
test('triple-arrow geometry and damage agree between tactical preview and dungeon cast',()=>{
 const id='bow-cloud-pierce',enemy=p(9,6),walls=[p(7,6)];
 const s=trial(enemy,walls),saved=JSON.stringify(s);
 const out=R.previewCast(s,s.actors[0],sk(id),enemy);
 const {map,room}=dungeon(enemy,walls),before=JSON.stringify(room);
 const cast=D.resolveCast(room,'u',map,sk(id),{target:enemy,seq:1,base:100});
 assert.equal(out.hits.reduce((n,h)=>n+h.damage,0),72);
 assert.equal(cast.result.totalDamage,72);assert.equal(cast.members.u.explorationStamina,8);
 assert.equal(JSON.stringify(s),saved);assert.equal(JSON.stringify(room),before);
 assert.deepEqual(out.cells,cast.cells);
 assert.deepEqual(out.bowPlan.arrows,cast.result.bowPlan.arrows);
 assert.deepEqual(cast.result.hits.map(h=>h.beat),[1]);
});
test('pull, backward displacement and selectable side agree between adapters',()=>{
 for(const [id,enemy,first,expected,hero] of [
 ['bow-star-pull',p(10,6),null,p(8,6),origin],
 ['bow-cloud-retreat',p(9,6),null,p(9,6),p(2,6)]]){
  const s=trial(enemy),out=R.previewCast(s,s.actors[0],sk(id),enemy,first);
  const {map,room}=dungeon(enemy),cast=D.resolveCast(room,'u',map,sk(id),{target:enemy,seq:1,base:100,first});
  assert.deepEqual(cast.enemies[0].position,expected);assert.deepEqual(cast.members.u.position,hero);
  const moved=out.finalPositions.find(t=>t.uid===s.actors[1].uid);
  assert.deepEqual(moved?p(moved.x,moved.y):enemy,expected);
 }
});
test('guard, trap and moon mark previews produce detached state without modifying source',()=>{
 const s=trial(p(9,6)),before=JSON.stringify(s);
 for(const [id,aim] of [['bow-moon-guard',origin],['bow-trap-single',p(8,6)],['bow-moon-mark',p(9,6)]]){
  const out=R.previewCast(s,s.actors[0],sk(id),aim);
  assert.ok(out.bowState);assert.equal(JSON.stringify(s),before);
  if(id==='bow-moon-mark')assert.equal(out.bowState.marks.length,1);
  else assert.equal(out.bowState.zones.length,1);
 }
});
test('voluntary tactical movement stops at hostile trap',()=>{
 let s=trial(p(11,6));
 const rules={width:s.width,height:s.height,blocked:()=>false};
 const enemy=s.actors[1],actor=s.actors[0],from=p(10,6);
 const trap=sk('bow-trap-single'),plan=B.selected(rules,from,trap,p(7,6));
 s.bowState=B.install(B.fresh(),plan,trap,{owner:enemy.uid,team:enemy.team,castId:'trap',attack:100,origin:from});
 const out=R.apply(s,actor.uid,{type:'move',x:8,y:6},now+1);
 assert.equal(out.actors[0].x,7);assert.equal(out.actors[0].stamina,8);assert.equal(out.actors[0].hp,actor.hp-95);
 assert.equal(out.bowState.zones.length,0);assert.equal(s.actors[0].x,5);
});

test('arrow-line tax spends extra stamina and never charges damage twice',()=>{
 let s=trial(p(11,6)),enemy=s.actors[1],a=s.actors[0];
 const board={width:s.width,height:s.height,blocked:()=>false},origin=p(10,6),line=sk('bow-trap-line');
 s.bowState=B.install(B.fresh(),B.selected(board,origin,line,p(7,6)),line,{owner:enemy.uid,team:enemy.team,castId:'line',attack:100,origin});
 const out=R.apply(s,a.uid,{type:'move',x:8,y:6},now+1);
 assert.equal(out.actors[0].x,8);assert.equal(out.actors[0].stamina,6);
 assert.equal(out.actors[0].hp,a.hp-110);
 assert.equal(out.bowState.zones[0].used.length,1);
});
test('owner turn expiry removes guard and retreat cannot pass a wall',()=>{
 const s=trial(p(9,6),[p(3,6)]);
 const out=R.previewCast(s,s.actors[0],sk('bow-cloud-retreat'),p(9,6));
 const moved=out.finalPositions.find(t=>t.uid==='u');
 assert.deepEqual(p(moved.x,moved.y),p(4,6));
 const guard=R.previewCast(s,s.actors[0],sk('bow-moon-guard'),origin);
 s.bowState=guard.bowState;s.actors[1].intent={kind:'wait',cells:[]};
 const next=R.apply(s,'u',{type:'end'},now+1);
 assert.equal(next.bowState.zones.length,0);
});
test('star ruin is a single four-way shockwave in both engines',()=>{
 const enemy=p(9,7),aim=p(8,6),id='bow-star-core',s=trial(enemy);
 const G=require('../public/cultivation/gravity-weapon-rules.js');
 const board={width:13,height:13,blocked:()=>false};
 const {room,map}=dungeon(enemy);
 assert.throws(()=>D.resolveCast(room,'u',map,sk(id),{target:aim,seq:1,base:100}));
 assert.equal(R.skillPreviewPlan(s,s.actors[0],sk(id)).aims.length,0);
 s.weaponObjects=G.place(null,{core:aim},{uid:'u',board,clock:0,level:1});
 room.weaponObjects=s.weaponObjects;
 const out=R.previewCast(s,s.actors[0],sk(id),aim);
 const cast=D.resolveCast(room,'u',map,sk(id),{target:aim,seq:1,base:100});
 assert.deepEqual(out.weaponTimeline.segments[0].origin,aim);
 assert.deepEqual(cast.result.weaponTimeline.segments[0].origin,aim);
 assert.deepEqual(R.skillPreviewPlan(s,s.actors[0],sk(id)).aims,[aim]);
 assert.deepEqual(out.hits.map(h=>h.damage),[185]);
 assert.deepEqual(cast.result.hits.map(h=>h.damage),[185]);
 assert.deepEqual(cast.enemies[0].position,enemy);
 assert.deepEqual(out.cells,cast.cells);
 assert.equal(out.weaponTimeline.segments.length,1);
 assert.equal(cast.result.weaponTimeline.segments.length,1);
});
test('star bow places a shared gravity core at Manhattan range 3–4, and totem can consume it',()=>{
 const G=require('../public/cultivation/gravity-weapon-rules.js'),O=require('../public/cultivation/weapon-special-objects.js');
 const skill=sk('bow-star-side'),aim=p(9,6),enemy=p(10,6),s=trial(enemy);
 const plan=R.skillPreviewPlan(s,s.actors[0],skill);
 assert.equal(skill.name,'引力星核');assert.equal(skill.kind,'gravity-core');
 assert.ok(plan.byAim['9,6']);assert.ok(plan.byAim['8,6']);
 assert.equal(plan.byAim['7,6'],undefined);assert.equal(plan.byAim['10,6'],undefined);
 const out=R.previewCast(s,s.actors[0],skill,aim);
 const {room,map}=dungeon(enemy),cast=D.resolveCast(room,'u',map,skill,{target:aim,seq:1,base:100});
 assert.equal(out.cost,3);assert.equal(cast.result.cost,3);
 assert.equal(G.core(out.weaponObjects,'u').remainingTriggers,4);
 assert.equal(G.core(cast.weaponObjects,'u').remainingTriggers,4);
 assert.equal(G.core(out.weaponObjects,'u').sourceSkillId,'bow-star-side');
 assert.equal(G.core(cast.weaponObjects,'u').sourceSkillId,'bow-star-side');
 assert.ok(G.core(O.reconcileEquipment(out.weaponObjects,'u',['bow-star']),'u'));
 assert.equal(out.hits.reduce((sum,h)=>sum+h.damage,0),cast.result.totalDamage);
 assert.equal(out.weaponTimeline.segments[0].gravity,'birth');
 const next=trial(enemy);next.weaponObjects=out.weaponObjects;
 Object.assign(next.actors[0],{x:7,y:6});
 const crash=R.previewCast(next,next.actors[0],M.BY_SKILL['gravity-crash'],aim);
 assert.equal(G.core(crash.weaponObjects,'u'),null);
 assert.equal(crash.finalPositions.find(a=>a.uid==='u').x,9);
 const replacement=G.place(out.weaponObjects,{core:p(8,5)},{uid:'u',board:{width:13,height:13,blocked:()=>false},clock:3,level:1});
 assert.equal(O.owned(replacement,'u','core').length,1);
 assert.deepEqual(G.core(replacement,'u').position,p(8,5));
});

test('volley buff queues in both adapters and next owner turn gives discounted bow casts',()=>{
 const enemy=p(8,6),volley=sk('bow-volley-ten'),arrow=sk('bow-cloud-pierce');
 const s=trial(enemy);const first=R.previewCast(s,s.actors[0],volley,enemy);
 assert.equal(first.cost,5);assert.equal(B.volleyActive(first.bowState,'u'),false);
 s.bowState=first.bowState;s.actors[1].intent={kind:'wait',cells:[]};
 assert.equal(R.previewCast(s,s.actors[0],arrow,enemy).cost,2);
 const next=R.apply(s,'u',{type:'end'},now+1);
 assert.equal(B.volleyActive(next.bowState,'u'),true);
 assert.equal(R.previewCast(next,next.actors[0],arrow,enemy).cost,1);
 assert.equal(R.techniqueCost(next.actors[0],R.BASIC,next),2);
 next.actors[1].intent={kind:'wait',cells:[]};
 const after=R.apply(next,'u',{type:'end'},now+2);
 assert.equal(R.previewCast(after,after.actors[0],arrow,enemy).cost,2);
 const {room,map}=dungeon(enemy),cast=D.resolveCast(room,'u',map,volley,{target:enemy,seq:1,base:100});
 assert.equal(cast.result.cost,5);assert.equal(B.volleyActive(cast.bowState,'u'),false);
 const activeRoom={...room,bowState:B.expireOwner(cast.bowState,'u')};
 const discounted=D.resolveCast(activeRoom,'u',map,arrow,{target:enemy,seq:2,base:100});
 assert.equal(discounted.result.cost,1);assert.equal(discounted.members.u.explorationStamina,9);
 assert.equal(discounted.result.hits[0].slow,1);
});

test('ten-arrow three-path range agrees between tactical and dungeon for a side target',()=>{
 const enemy=p(7,7),aim=p(9,6),volley=sk('bow-volley-ten');
 const s=trial(enemy),out=R.previewCast(s,s.actors[0],volley,aim);
 const {room,map}=dungeon(enemy),cast=D.resolveCast(room,'u',map,volley,{target:aim,seq:1,base:100});
 assert.equal(out.cells.length,10);assert.deepEqual(out.cells,cast.cells);
 assert.deepEqual(out.bowPlan.paths,cast.result.bowPlan.paths);
 assert.equal(out.hits.length,10);assert.equal(cast.result.hits.length,10);
 assert.equal(cast.result.hits.filter(h=>h.slow).length,1);
});

test('split-light three-path geometry agrees between tactical and dungeon adapters',()=>{
 const enemy=p(8,7),aim=p(8,6),skill=sk('bow-volley-second');
 const s=trial(enemy),out=R.previewCast(s,s.actors[0],skill,aim);
 const {room,map}=dungeon(enemy),cast=D.resolveCast(room,'u',map,skill,{target:aim,seq:1,base:100});
 assert.equal(out.cells.length,7);assert.deepEqual(out.cells,cast.cells);
 assert.deepEqual(out.bowPlan.paths,cast.result.bowPlan.paths);
 assert.equal(out.hits.length,5);assert.equal(cast.result.hits.length,5);
 assert.equal(out.cost,3);assert.equal(cast.result.cost,3);
});

test('star arrows hit each original target once and pull them toward caster in both adapters',()=>{
 const skill=sk('bow-star-pull'),aim=p(10,6),enemy=p(8,6);
 const s=trial(enemy),template=s.actors[1];
 for(const [uid,x] of [['star-middle',9],['star-far',10]])s.actors.push({...template,uid,x,y:6});
 const out=R.previewCast(s,s.actors[0],skill,aim);
 const {room,map}=dungeon(enemy);
 for(const [id,x] of [['star-middle',9],['star-far',10]])room.enemies.push({...room.enemies[0],id,position:p(x,6)});
 const cast=D.resolveCast(room,'u',map,skill,{target:aim,seq:1,base:100});
 assert.deepEqual(out.bowPlan.arrows,cast.result.bowPlan.arrows);
 assert.deepEqual(out.hits.map(h=>[h.strike,h.damage]),[[0,73],[1,73],[2,73]]);
 assert.deepEqual(cast.result.hits.map(h=>[h.beat,h.damage]),[[0,73],[1,73],[2,73]]);
 assert.deepEqual(cast.enemies.map(e=>e.position.x),[6,7,8]);
 assert.deepEqual([template.uid,'star-middle','star-far'].map(uid=>out.finalPositions.find(p=>p.uid===uid).x),[6,7,8]);
 assert.equal(cast.result.cost,2);
});

test('occupied trap direct damage agrees across tactical and dungeon without double damage',()=>{
 const aim=p(8,6),id='bow-trap-single',s=trial(aim);
 const preview=R.previewCast(s,s.actors[0],sk(id),aim);
 const {room,map}=dungeon(aim),out=D.resolveCast(room,'u',map,sk(id),{target:aim,seq:1,base:100});
 assert.equal(preview.hits.reduce((n,h)=>n+h.damage,0),85);
 assert.equal(out.result.totalDamage,85);assert.equal(out.enemies[0].battleHealth,915);
 assert.deepEqual(out.bowState.zones[0].used,['e']);
});
