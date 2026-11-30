'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js');
const R=require('../public/cultivation/tactical-rules.js');
const API=require('../tactical-combat-api.cjs').__test;
const {database}=require('./helpers/tactical-db.cjs');
const NOW=2000000000000;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);
const saved=db=>db.records.get(API.MANUALS+'/u1');
test('weapon damage grows at cumulative EXP boundaries to exactly fifty percent',()=>{
  for(const [level,xp] of [[1,0],[2,40],[5,280],[10,1080],[15,2380],[20,4180]]){
    close(M.skillDamageBonus(level),.5*xp/4180);
    const book={books:{'sword-wind':{exp:xp}},skillLevels:{'wind-slash':5}};
    close(M.skillForWeapon(M.BY_SKILL['wind-slash'],book).power,1.2*(1+.5*xp/4180)*M.skillAttackCalibration(M.BY_SKILL['wind-slash']));
    if(level<20){
      book.books['sword-wind'].exp=M.totalExpForLevel(level+1)-1;
      assert.equal(M.skillForWeapon(M.BY_SKILL['wind-slash'],book).level,level);
      close(M.skillForWeapon(M.BY_SKILL['wind-slash'],book).damageBonusPercent,50*xp/4180);
    }
  }
  assert.equal(M.skillDamageBonus(20),.5);
  assert.equal(M.skillDamageBonus(100),.5);
});
test('all damage channels share weapon growth and compose with refinement',()=>{
  for(const book of M.BOOKS)for(const raw of book.skills){
    const actual=M.skillAtLevel(raw,20,2),factor=1.5*1.1;
    assert.equal(actual.level,20);assert.equal(actual.cost,raw.cost);
    if(raw.kind==='fist-focus')continue;
    for(const key of ['power','centerPower','collisionPower','movePower','maxTargetPower'])
      if(raw[key]!==undefined)close(actual[key],raw[key]*factor);
    for(const [key,value]of Object.entries(raw.powers||{}))close(actual.powers[key],value*factor);
  }
});
test('old independent skill ranks are ignored and all skills inherit their own weapon level',()=>{
  const base={books:{'sword-wind':{exp:1080},'sword-flight':{exp:4180}},
    weaponIds:['sword-wind','sword-flight']};
  const a=M.publicState(base),b=M.publicState({...base,skillLevels:{'wind-slash':5,'flight-slash':2}});
  assert.deepEqual(a.library,b.library);
  for(const book of b.library)for(const skill of book.skills){
    assert.equal(skill.level,book.level);assert.equal(skill.upgrade,null);
    assert.equal(skill.weaponLevel,book.level);
  }
  assert.equal(b.attackBonus,0);
  assert.equal(M.singleHitDamage(200,b.library.find(x=>x.id==='sword-flight').skills[0]).damage,417);
});
test('collection cannot change either tactical or dungeon base attack',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  const before=await API.manualsState(db,'u1');
  saved(db).books['sword-sky']={exp:4180};
  const after=await API.manualsState(db,'u1');
  assert.equal(before.battleAttack,after.battleAttack);assert.equal(after.attackBonus,0);
  const D=require('../dungeon-skill-combat.cjs');
  assert.equal(D.attackPower(saved(db),{battleAttack:200}),205);
});
test('legacy active trial removes collection attack and refreshes an existing flying sword without resetting play',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  saved(db).books['sword-flight']={exp:4180};
  await API.updateLoadout(db,'u1',{index:0,weaponId:'sword-flight'});
  const first=await API.start(db,'u1',{mode:'pve'},NOW);
  const room=db.records.get(API.ROOMS+'/'+first.id),a=room.actors[0];
  Object.assign(a,{manualRulesVersion:2,atk:220,baseAtk:220,enemyScaleAttack:200,
    manualSkillLevels:{'flight-summon':5},hp:703,stamina:6,
    flyingSword:{x:2,y:2},flyingSwordPower:1.19});
  room.pending={u1:{id:'keep-question',q:'keep',opts:['a','b']}};
  const position={x:a.x,y:a.y},revision=room.revision;
  const next=await API.state(db,'u1',NOW),hero=next.actors[0];
  assert.equal(hero.manualRulesVersion,4);assert.equal(hero.atk,208);assert.equal(hero.baseAtk,208);
  assert.equal(hero.hp,703);assert.equal(hero.stamina,6);assert.equal(next.revision,revision);
  assert.deepEqual({x:hero.x,y:hero.y},position);assert.deepEqual(hero.flyingSword,{x:2,y:2});
  assert.equal(next.question.id,'keep-question');close(hero.flyingSwordPower,.85*1.5*M.skillAttackCalibration(M.BY_SKILL['flight-summon']));
  assert.equal(R.manualSkillFor(hero,'flight-summon').level,20);
  const again=await API.state(db,'u1',NOW);assert.equal(again.actors[0].atk,208);
});
test('kill EXP refreshes skill damage in the same authoritative battle response',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  saved(db).books['sword-wind'].exp=39;
  const first=await API.start(db,'u1',{mode:'pve'},NOW);
  const room=db.records.get(API.ROOMS+'/'+first.id),hero=room.actors[0];
  room.blocks=[];Object.assign(hero,{x:1,y:3,stamina:10});
  room.actors=[hero,R.actor({uid:'target',bot:true,team:'monster',maxHp:1,atk:10,level:1},{x:2,y:3}),
    R.actor({uid:'keep',bot:true,team:'monster',maxHp:9999,atk:10,level:1},{x:6,y:6})];
  const result=await API.command(db,'u1',{roomId:first.id,revision:first.revision,
    requestId:'weapon-growth-kill-01',type:'manual',skillId:'wind-slash',x:2,y:3},NOW);
  assert.equal(M.levelForExp(saved(db).books['sword-wind'].exp),2);
  const skill=R.manualSkillFor(result.actors[0],'wind-slash');
  assert.equal(skill.level,2);close(skill.power,1.2*(1+20/4180)*M.skillAttackCalibration(M.BY_SKILL['wind-slash']));
  assert.equal(result.actors[0].atk,205);
});
test('legacy PvP snapshots of both participants lose collection attack',async()=>{
  const db=database();
  for(const uid of ['u1','u2'])await API.chooseSchool(db,uid,{school:'sword'});
  const a=await API.start(db,'u1',{mode:'pvp'},NOW);
  const joined=await API.start(db,'u2',{mode:'pvp',roomId:a.id},NOW);
  const room=db.records.get(API.ROOMS+'/'+joined.id);
  for(const actor of room.actors)Object.assign(actor,{manualRulesVersion:2,atk:217,baseAtk:217,enemyScaleAttack:200});
  const next=await API.state(db,'u1',NOW);
  for(const actor of next.actors){assert.equal(actor.atk,205);assert.equal(actor.baseAtk,205);assert.equal(actor.manualRulesVersion,4);}
});
