'use strict';
// This file is an isolated Node test process. Exercise the release candidate
// without enabling the public catalog or altering persisted user accounts.
const test=require('node:test'),assert=require('node:assert/strict');
const cp=require.resolve('../public/cultivation/bow-weapon-catalog.js'),original=require(cp);
require.cache[cp].exports=Object.freeze({...original,RELEASED:true});
const C=require(cp),M=require('../public/cultivation/manual-rules.js'),B=require('../public/cultivation/bow-weapon-rules.js');
const S=require('../sparring-contract.cjs'),P=require('../sparring-power-snapshot.cjs'),T=require('../sparring-realtime-rules.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const AI=require('../dungeon-enemy-ai.cjs'),D=require('../public/cultivation/dungeon-skill-resolution.js');
const p=(x,y)=>({x,y}),at=2000000000000,sk=id=>C.BY_SKILL[id];
function match(book){
 const db=database(),uids=['u1','u2'];
 const powerSnapshots=uids.map((uid,team)=>P.build({uid,team,user:db.records.get('users/'+uid),manual:team===0?{weaponIds:[book,null],books:{[book]:{exp:M.totalExpForLevel(20)}}}:null,powerMode:'fair'}));
 const m={id:'bow-control-candidate',roomId:'bow-room',mode:S.MODE,rulesVersion:S.VERSION,powerSnapshotVersion:P.VERSION,settings:{battleMode:'realtime',mapId:'courtyard'},teams:uids.map((uid,team)=>({uid,team})),powerSnapshots,status:'pending',createdAtMs:at,expiresAtMs:at+360000,revision:1};
 const realtime=T.initial(m,at);return {...m,status:'active',realtime};
}
const committed=(m,realtime)=>({...m,status:realtime.phase,realtime,revision:m.revision+1});
function cast(m,skillId,target,first,now=at+1){
 const a=m.realtime.actors[0],out=T.attack(m,'u1',{skillId,...target,...(first?{first}:{}),expectedPositionRevision:a.positionRevision},now);
 assert.ok(out.next);return committed(m,out.next);
}
function move(m,uid,target,now=at+2){
 const a=m.realtime.actors.find(a=>a.uid===uid);
 return committed(m,T.move(m,uid,{...target,expectedPositionRevision:a.positionRevision},now));
}
test('release candidate realtime trap stops the accepted route, charges traversed cells, and replicates reaction once',()=>{
 let m=match('bow-trap');m=cast(m,'bow-trap-single',p(3,3));
 assert.equal(m.realtime.bowState.zones.length,1);
 assert.equal(m.realtime.bowState.zones[0].expiresAt,at+20001);
 m=move(m,'u2',p(2,3));const a=m.realtime.actors[1];
 assert.deepEqual(p(a.x,a.y),p(3,3));assert.equal(a.stamina,8);assert.equal(a.hp,1620);
 assert.equal(m.realtime.bowState.zones.length,0);
 const v=T.view(m,'u1',at+2),w=T.view(m,'u2',at+2);
 assert.deepEqual(v.actors,w.actors);assert.deepEqual(v.bowState,w.bowState);
 assert.ok(v.visualEvents.some(e=>e.skill==='bow-trap-single'&&e.animation.style==='bow-trigger'));
 assert.equal(m.realtime.events.filter(e=>e.type==='bow-reaction').length,1);
 assert.equal(T.advance(m,at+3),m.realtime);
});
test('release candidate realtime storm preserves opponent stamina and caps next move; expiry and reconnect do not reset it',()=>{
 let m=match('bow-mountain');m=cast(m,'bow-mountain-storm',p(5,3));
 const a=m.realtime.actors[1];assert.equal(a.stamina,10);assert.equal(m.realtime.actors[0].stamina,5);
 assert.equal(a.combat.bowSlowUntilMs,at+10001);
 assert.equal(T.view(m,'u2',at+2).actors[1].bowSlowUntilMs,at+10001);
 assert.throws(()=>move(m,'u2',p(3,3)),/緩速/);
 m=move(m,'u2',p(4,3));assert.equal(m.realtime.actors[1].combat.bowSlowUntilMs,undefined);
 assert.equal(m.realtime.actors[1].stamina,8);T.validate(m);
});
test('realtime trap expires on original server deadline without requiring movement',()=>{
 let m=cast(match('bow-trap'),'bow-trap-single',p(3,3));
 const next=T.advance(m,at+20001);assert.equal(next.bowState.zones.length,0);
 m=committed(m,next);assert.equal(T.view(m,'u2',at+20001).bowState.zones.length,0);
});
const map={width:15,height:15,tiles:Array(225).fill(1),mainRoute:[],branches:[]};
function roomFixture(){
 const member={uid:'u',position:p(5,6),battleHealth:10000,battleMaxHealth:10000,explorationStamina:10,dungeonAttack:100,skillSeq:0,dungeonWeaponIds:['bow-trap',null]};
 const enemy={id:'guardian-1',name:'守鑰獸',kind:'guardian',position:p(9,6),battleHealth:50,battleMaxHealth:1000,cadence:1,aggroRange:10,zone:'guardian',attack:null};
 return {mode:'dungeon',status:'assembled',assembledAtMs:at,battleStartedAtMs:at,battleAppliedTick:0,enemyAiVersion:1,members:{u:member},enemies:[enemy],dungeonProgress:{version:1,guardianStatus:'alive'}};
}
test('dungeon voluntary enemy movement triggers trap, objective and mastery in one tick, not again on retry',()=>{
 const room=roomFixture();
 const out=D.resolveCast(room,'u',map,sk('bow-trap-single'),{target:p(8,6),seq:1,base:100});
 const staged={...room,members:out.members,enemies:out.enemies,bowState:out.bowState};
 const before=JSON.stringify(staged),delta=AI.advanceWorld(staged,map,at+1000);
 assert.equal(JSON.stringify(staged),before);
 assert.equal(delta.enemies.length,0);assert.equal(delta.bowState.zones.length,0);
 assert.equal(delta.bowEvents.length,1);assert.equal(delta.bowEvents[0].result.totalDamage,50);
 assert.equal(delta.dungeonProgress.guardianStatus,'defeated');assert.equal(delta.manualExp.u['bow-trap'],M.expForBeast(5));
 assert.equal(AI.advanceWorld({...staged,...delta},map,at+1000),null);
});
