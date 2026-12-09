'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../public/cultivation/time-weapon-rules.js'),O=require('../public/cultivation/weapon-special-objects.js'),D=require('../public/cultivation/new-weapon-drafts.js'),R=require('../public/cultivation/tactical-rules.js'),C=require('../public/cultivation/dungeon-skill-resolution.js');
const p=(x,y)=>({x,y}),sk=id=>D.skillAtLevel(id,1,0),board={width:13,height:13,blocked:()=>false},origin=p(5,6);
const echo=(state,pos,uid='u')=>O.add(state,{type:'echo',ownerUid:uid,position:pos,board,generatedAt:1});
function trial(enemy,blocks=[],state,from=origin){
 const s=R.create({id:'mirror-test',mode:'pve',players:[{uid:'u',name:'u',atk:100,maxHp:10000,manualSkills:[]}],now:2000000000000});
 Object.assign(s,{width:13,height:13,blocks,objective:null,actors:s.actors.slice(0,2),...(state?{weaponObjects:state}:{})});
 Object.assign(s.actors[0],{...from,atk:100,stamina:10});
 Object.assign(s.actors[1],{...enemy,hp:1000,maxHp:1000,shield:0,guard:0,counter:0,boss:false,footprint:{width:1,height:1}});
 return s;
}
function dungeon(enemy,blocks=[],state,from=origin){
 const map={width:13,height:13,tiles:Array(169).fill(1)};for(const q of blocks)map.tiles[q.y*13+q.x]=0;
 return {map,room:{status:'assembled',battleAppliedTick:1,members:{u:{uid:'u',position:from,battleHealth:10000,explorationStamina:10}},enemies:[{id:'e',kind:'wolf',position:enemy,battleHealth:1000,battleMaxHealth:1000}],...(state?{weaponObjects:state}:{})}};
}

test('slash saves its original tile, keeps three newest echoes and never follows the player',()=>{
 let state;
 for(const [from,aim] of [[p(2,2),p(3,2)],[p(4,2),p(5,2)],[p(6,2),p(7,2)],[p(8,2),p(9,2)]]){
  const s=trial(p(8,2),[],state,from),before=JSON.stringify(s);
  const out=R.previewCast(s,s.actors[0],sk('time-slash'),aim);
  assert.equal(JSON.stringify(s),before);
  const {room,map}=dungeon(p(8,2),[],state,from);
  const actual=C.resolveCast(room,'u',map,sk('time-slash'),{target:aim,seq:1,base:100});
  state=actual.weaponObjects;
  assert.deepEqual(O.owned(state,'u','echo').map(e=>e.position),O.owned(out.weaponObjects,'u','echo').map(e=>e.position));
 }
 assert.deepEqual(O.owned(state,'u','echo').map(e=>e.position),[p(4,2),p(6,2),p(8,2)]);
});
test('double uses newest echo only, union uses all three independent rays and consumes own echoes',()=>{
 const state=echo(echo(echo(undefined,p(5,3)),p(8,6)),p(1,1),'v');
 for(const [id,damage,count] of [['time-double',400,3],['time-union',690,1]]){
  const s=trial(p(6,6),[],state),before=JSON.stringify(s);
  const out=R.previewCast(s,s.actors[0],sk(id),p(6,6));
  assert.equal(out.hits.reduce((n,h)=>n+h.damage,0),damage);assert.equal(JSON.stringify(s),before);
  assert.equal(O.owned(out.weaponObjects,'u','echo').length,count);
  assert.equal(O.owned(out.weaponObjects,'v','echo').length,1);
  const {room,map}=dungeon(p(6,6),[],state);
  const actual=C.resolveCast(room,'u',map,sk(id),{target:p(6,6),seq:1,base:100});
  assert.equal(actual.result.totalDamage,damage);assert.equal(O.owned(actual.weaponObjects,'u','echo').length,count);
  assert.deepEqual(O.owned(actual.weaponObjects,'u','echo').at(-1).position,origin);
  assert.deepEqual(O.owned(out.weaponObjects,'u','echo').at(-1).position,origin);
  assert.equal(actual.members.u.explorationStamina,10-sk(id).cost);
 }
});
test('one blocked or out-of-range origin cannot cancel a valid remaining origin',()=>{
 const state=echo(undefined,p(9,6)),wall=[p(7,6)],aim=p(6,6);
 const s=trial(aim,wall,state),out=R.previewCast(s,s.actors[0],sk('time-double'),aim);
 assert.equal(out.hits.length,1);assert.equal(out.hits[0].damage,200);
 assert.equal(out.timePlan.rays.length,1);
 const {room,map}=dungeon(aim,wall,state);
 assert.equal(C.resolveCast(room,'u',map,sk('time-double'),{target:aim,seq:1,base:100}).result.totalDamage,200);
 const remote=echo(undefined,p(11,6)),plan=T.selected(board,origin,sk('time-double'),remote,'u',p(12,6)).plan;
 assert.deepEqual(plan.rays.map(r=>r.origin),[p(11,6)]);
 const next=T.update(remote,plan,sk('time-double'),{uid:'u',board,clock:2});
 assert.deepEqual(O.owned(next,'u','echo').at(-1).position,origin);
 assert.deepEqual(T.timeline(plan,sk('time-double'),[]).segments[0].timeBirthAt,origin);
});
test('no echo, wall target or all blocked origins rejects without spending resources',()=>{
 for(const id of ['time-double','time-union']){
  const s=trial(p(6,6)),before=JSON.stringify(s);
  assert.equal(R.skillPreviewPlan(s,s.actors[0],sk(id)).aims.length,0);
  assert.throws(()=>R.previewCast(s,s.actors[0],sk(id),p(6,6)),/殘影/);assert.equal(JSON.stringify(s),before);
  const {room,map}=dungeon(p(6,6));assert.throws(()=>C.resolveCast(room,'u',map,sk(id),{target:p(6,6),seq:1,base:100}),/殘影/);
 }
});
test('large footprints deduplicate within each ray and equipment cleanup preserves other owners',()=>{
 const state=echo(echo(echo(undefined,p(5,3)),p(8,6)),p(1,1),'v');
 const s=trial(p(6,6),[],state);s.actors[1].footprint={width:2,height:2};
 assert.equal(R.previewCast(s,s.actors[0],sk('time-union'),p(6,6)).hits.length,3);
 assert.equal(O.owned(O.reconcileEquipment(state,'u',['body-mirror']),'u','echo').length,0);
 assert.equal(O.owned(O.reconcileEquipment(state,'u',['body-mirror']),'v','echo').length,1);
});

test('each successful temporal skill creates exactly one new identity, including misses and four-source union',()=>{
 let state=echo(echo(echo(undefined,p(4,6)),p(6,5)),p(6,7));
 for(const id of ['time-slash','time-double','time-union']){
  const aim=p(6,6),s=trial(p(12,12),[],state),out=R.previewCast(s,s.actors[0],sk(id),aim);
  const previous=O.owned(state,'u','echo'),after=O.owned(out.weaponObjects,'u','echo');
  assert.equal(after.filter(e=>!previous.some(q=>q.id===e.id)).length,1,id);
  assert.deepEqual(after.at(-1).position,origin);
  assert.equal(after.length,id==='time-union'?1:3);assert.equal(out.hits.length,0);
  if(id==='time-union')assert.equal(out.timePlan.rays.length,4);
  state=out.weaponObjects;
 }
});


test('equipped Time Sword creates one echo on other-slot casts in tactical and cooperative combat, including misses and dash origin',()=>{
 const from=p(5,6),aim=p(7,6),enemy=p(12,12);
 const M=require('../public/cultivation/manual-rules.js');
 const wind=M.skillAtLevel(M.BY_SKILL['wind-slash'],1,0),dash=M.skillAtLevel(M.BY_SKILL['wind-step'],1,0);
 const equip=['sword-time','sword-wind'];
 for(const skill of [wind,dash]){
  const s=trial(enemy,[],undefined,from);Object.assign(s.actors[0],{manualWeaponIds:equip,manualSkills:['time-slash','wind-slash','wind-step']});
  const before=JSON.stringify(s),out=R.previewCast(s,s.actors[0],skill,aim);
  assert.equal(JSON.stringify(s),before);assert.equal(out.hits.length,0);
  assert.deepEqual(O.owned(out.weaponObjects,'u','echo').map(e=>e.position),[from]);
  const actual=R.apply(s,'u',{type:'manual',skillId:skill.id,...aim},2000000000000);
  assert.deepEqual(O.owned(actual.weaponObjects,'u','echo').map(e=>e.position),[from]);
  const {room,map}=dungeon(enemy,[],undefined,from);
  Object.assign(room.members.u,{dungeonWeaponIds:equip,dungeonSkillIds:['time-slash','wind-slash','wind-step']});
  const resolved=C.resolveCast(room,'u',map,skill,{target:aim,seq:1,base:100});
  assert.deepEqual(O.owned(resolved.weaponObjects,'u','echo').map(e=>e.position),[from]);
  s.actors[0].manualWeaponIds=['sword-wind',null];
  assert.equal(O.owned(R.previewCast(s,s.actors[0],skill,aim).weaponObjects,'u','echo').length,0);
  room.members.u.dungeonWeaponIds=['sword-wind',null];
  assert.equal(O.owned(C.resolveCast(room,'u',map,skill,{target:aim,seq:1,base:100}).weaponObjects,'u','echo').length,0);
 }
});
