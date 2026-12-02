'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../sparring-power-snapshot.cjs'),R=require('../sparring-room-service.cjs');
const M=require('../public/cultivation/manual-rules.js'),T=require('../public/cultivation/training-access-rules.js');
const {trustedRaidPlayerSnapshot}=require('../raid-authority.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000;
const user=(uid,attack=200,maxHp=1000,totalScore=30)=>({uid,displayName:uid,stats:{attack,maxHp,totalScore},email:'private@example.com',profile:{educationLevel:'高中三年級'}});
const manual=(level=20,stars=5)=>({weaponIds:['sword-wind','sword-flight'],books:{
  'sword-wind':{exp:M.totalExpForLevel(level),refinement:stars},'sword-flight':{exp:M.totalExpForLevel(level),refinement:stars}
}});
const build=(u,m,powerMode='free')=>P.build({uid:u.uid,team:0,user:u,manual:m,powerMode});
test('B6 free matches shared authority and equipment attack/HP exactly; retired bonuses ignored',()=>{
  const u=user('u1',200,1000,120),m=manual(20,5);
  u.artifactSystem={equipped:{fake:'boost'},buffs:{x:{multiplier:999}}};u.cultivationTraining={equippedCore:{type:'thunder',grade:1}};
  const t=trustedRaidPlayerSnapshot(u,'u1'),expected=M.weaponCombatStats({attack:t.atk,maxHp:t.maxHp},m),s=build(u,m);
  assert.equal(s.attack,expected.attack);assert.equal(s.maxHp,expected.maxHp);
  assert.equal(s.attack,481);assert.equal(s.maxHp,1000+T.hpBonus(u)+31+50);
  assert.equal(s.actor.core,'none');assert.equal(s.actor.hp,s.maxHp);
  assert.equal(s.actor.manualEquipmentAttack,281);assert.equal(s.actor.manualSkills.length,6);
  assert.equal(s.actor.manualSkillLevels[s.actor.manualSkills[0]],20);assert.equal(s.actor.manualRefinements['sword-wind'],5);
  assert.deepEqual(s.skillStats['flight-summon'],JSON.parse(JSON.stringify(M.combatSkillAtLevel(M.BY_SKILL['flight-summon'],20,5))));
  assert.ok(!JSON.stringify(s).includes('private@example.com'));assert.ok(!('knowledgeScope' in s.actor));
});
test('B6 fair equalizes final attack HP and growth coefficients but retains unlocked techniques and effects',()=>{
  const a=build(user('u1',100,300,1),manual(10,0),'fair'),b=build(user('u2',999,5000,1920),manual(20,5),'fair');
  assert.equal(a.attack,400);assert.equal(a.maxHp,2000);assert.equal(a.attack,b.attack);assert.equal(a.maxHp,b.maxHp);
  assert.deepEqual(a.actor.manualSkills,b.actor.manualSkills);assert.deepEqual(a.skillStats,b.skillStats);
  assert.deepEqual(b.actor.manualSkillLevels,{});assert.deepEqual(b.actor.manualRefinements,{});
  assert.equal(b.actor.manualEquipmentAttack,0);assert.equal(b.weapons[0].effectiveStars,0);
  assert.equal(b.skillStats['flight-summon'].movePower,M.combatSkillAtLevel(M.BY_SKILL['flight-summon'],1,0).movePower);
  assert.equal(b.skillStats['flight-summon'].kind,'flying-sword');
});
test('B6 rejects unowned and duplicate equipment and locked or forged skills; missing weapons remain empty',()=>{
  const m=manual(1,0);m.weaponIds=['sword-wind','sword-wind'];m.equipped=['flight-summon','wind-step'];m.skillLevels={'wind-step':20};
  const s=build(user('u1'),m,'fair');
  assert.deepEqual(s.actor.manualWeaponIds,['sword-wind',null]);assert.equal(s.actor.manualSkills.length,1);
  assert.ok(!s.actor.manualSkills.includes('wind-step'));assert.ok(!s.actor.manualSkills.includes('flight-summon'));
  const empty=build(user('u1'),{weaponIds:['sword-sky','unknown'],books:{}},'free');
  assert.deepEqual(empty.actor.manualWeaponIds,[null,null]);assert.deepEqual(empty.actor.manualSkills,[]);assert.equal(empty.attack,200);
});
test('B6 legacy saved loadout uses shared migration; snapshot detached and identity/bounds validated',()=>{
  const u=user('u1'),m={books:{'sword-wind':{exp:0}},equipped:[M.BY_BOOK['sword-wind'].skills[0].id]};
  const s=build(u,m),copy=structuredClone(s);
  m.books['sword-wind'].exp=999999;u.stats.attack=99999;assert.deepEqual(s,copy);
  assert.equal(s.actor.manualWeaponIds[0],'sword-wind');
  assert.throws(()=>P.build({uid:'u2',team:0,user:u,manual:m,powerMode:'free'}));
  assert.throws(()=>build(user('u1',1e12),m));
  assert.throws(()=>build(u,m,'unknown'));
});
let seq=0;const op=()=>('b6-operation-'+(++seq));
const run=(db,uid,action,data={})=>R.perform(db,uid,{action,...(action==='status'?{}:{operationId:op()}),...data},{now:()=>at});
const status=async(db,uid)=>(await run(db,uid,'status')).room;
async function prepare(db,powerMode='free'){
  const a=(await run(db,'u1','create',{settings:{powerMode}})).room;
  const b=(await run(db,'u2','join',{code:a.code})).room;
  const ready=(uid,r)=>run(db,uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
  await Promise.all([ready('u1',await status(db,'u1')),ready('u2',b)]);
  return status(db,'u1');
}
const startBody=r=>({roomId:r.id,seatId:r.seatId,expectedRevision:r.revision});
test('B6 atomic start freezes both server records, replay never recomputes, room projection private',async()=>{
  const db=database();db.records.set('tacticalManuals/u1',manual());db.records.set('tacticalManuals/u2',manual(1,0));
  const r=await prepare(db),body={...startBody(r),operationId:op()};
  await assert.rejects(run(db,'u1','start',{...body,attack:999999}),e=>e.status===400);
  const before=structuredClone([...db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')));
  const a=await run(db,'u1','start',body),id=a.room.matchId,key=R.COLLECTIONS.matches+'/'+id;
  assert.equal(a.room.powerCaptured,true);assert.equal((await status(db,'u2')).powerCaptured,true);
  assert.deepEqual([...db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')),before);
  const original=structuredClone(db.records.get(key));
  assert.equal(original.powerSnapshotVersion,1);assert.equal(original.powerSnapshots.length,2);
  assert.equal(original.powerSnapshots[0].attack,481);assert.equal(original.powerSnapshots[1].attack,425);
  assert.equal(original.status,'pending');assert.deepEqual(original.actors,[]);assert.equal(original.clocks,null);
  db.records.get('users/u1').stats.attack=700;db.records.set('tacticalManuals/u1',manual(1,0));
  const replay=await run(db,'u1','start',body);assert.equal(replay.replayed,true);assert.equal(replay.room.matchId,id);
  assert.deepEqual(db.records.get(key),original);assert.ok(!('powerSnapshots' in replay.room));assert.ok(!('seed' in replay.room));
  assert.equal(await status(db,'u3'),null);
});
test('B6 missing/mismatched peer rolls back whole start; no partial snapshots or room change',async()=>{
  const db=database(),r=await prepare(db,'fair');
  db.records.get('users/u2').uid='other';
  await assert.rejects(run(db,'u1','start',startBody(r)),e=>e.status===409);
  assert.deepEqual(await status(db,'u1'),r);
  assert.equal([...db.records.keys()].filter(k=>k.startsWith(R.COLLECTIONS.matches+'/')).length,0);
});
test('B6 D1 real transaction stores both snapshots and prevents concurrent replacement',async()=>{
  const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=setup(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set(user(uid));
  await db.doc('tacticalManuals/u1').set(manual());await db.doc('tacticalManuals/u2').set(manual(1,0));
  const r=await prepare(db,'fair');
  const results=await Promise.allSettled([run(db,'u1','start',startBody(r)),run(other,'u1','start',startBody(r))]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const room=await status(db,'u1'),draft=(await db.doc(R.COLLECTIONS.matches+'/'+room.matchId).get()).data();
  assert.deepEqual(draft.powerSnapshots.map(s=>[s.attack,s.maxHp]),[[400,2000],[400,2000]]);
  assert.deepEqual(draft.actors,[]);assert.equal(draft.status,'pending');
});
