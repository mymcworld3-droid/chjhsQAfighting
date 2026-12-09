'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('../public/cultivation/manual-rules.js'),R=require('../public/cultivation/tactical-rules.js');
const Power=require('../public/cultivation/tactical-power-rules.js');
const API=require('../tactical-combat-api.cjs').__test;
const D=require('../dungeon-skill-combat.cjs'),Gravity=require('../public/cultivation/gravity-weapon-rules.js');
const Objects=require('../public/cultivation/weapon-special-objects.js');
const {database}=require('./helpers/tactical-db.cjs');
const NOW=2000000000000,UID='u1';
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' != '+b);
const record=(ids,stars=0,level=10)=>({books:Object.fromEntries(ids.map(id=>[id,{exp:M.totalExpForLevel(level),refinement:stars}])),weaponIds:[...ids,null].slice(0,2)});
const own=db=>db.records.get(API.MANUALS+'/'+UID);
const fields=skill=>Object.fromEntries([...['power','centerPower','collisionPower','movePower','maxTargetPower'].filter(k=>skill[k]!==undefined).map(k=>[k,skill[k]]),...Object.entries(skill.powers||{}).map(([k,v])=>['powers.'+k,v])]);

test('same native realm grants identical fixed stats for every weapon, capped by five stars',()=>{
 for(const realm of Object.keys(M.WEAPON_STATS)){
  const books=M.BOOKS.filter(book=>book.tierRealm===realm);
  for(const stars of [0,1,2,3,4,5])for(const book of books){
   const stats=M.weaponStats(book.id,stars),base=M.WEAPON_STATS[realm];
   assert.deepEqual(stats,{attack:Math.round(base.attack*(1+stars*.05)),maxHp:Math.round(base.maxHp*(1+stars*.05))});
  }
 }
 assert.deepEqual(M.weaponStats('sword-wind'),{attack:100,maxHp:25});
 assert.deepEqual(M.weaponStats('sword-flight'),{attack:125,maxHp:40});
 assert.deepEqual(M.weaponStats('sword-sky'),{attack:160,maxHp:60});
 assert.deepEqual(M.weaponStats('sword-sky',500),{attack:200,maxHp:75});
 assert.deepEqual(M.weaponStats('invented',5),{attack:0,maxHp:0});
});
test('only unique owned and equipped weapons contribute; mastery and collection cannot grant passive stats',()=>{
 const base=record(['sword-wind']);
 assert.deepEqual(M.weaponCombatStats({attack:200,maxHp:1000},base).equipment.items.map(x=>x.id),['sword-wind']);
 const extra={...base,books:{...base.books,'sword-sky':{exp:4180,refinement:5,tierRealm:'真仙'}}};
 assert.deepEqual(M.equippedWeaponStats(base),M.equippedWeaponStats(extra));
 assert.deepEqual(M.equippedWeaponStats({...extra,weaponIds:['sword-wind','sword-wind']}),M.equippedWeaponStats(base));
 assert.equal(M.equippedWeaponStats({...extra,weaponIds:['body-gravity','invented']}).attack,0);
 assert.equal(M.equippedWeaponStats(record(['sword-wind'],0,1)).attack,M.equippedWeaponStats(record(['sword-wind'],0,20)).attack);
 assert.equal(M.manualAttackBonus(extra),0);
});
// Round-two documented v4 balance factors; keep the legacy snapshot as the independent reference.
const roundTwoDamageFactor=raw=>raw.id==='prism-reflect'?.85:raw.id==='prism-scatter'?.80:1;
test('same-realm zero-star pairs preserve every damage channel with the documented modern prism tuning at base attack 200',()=>{
 for(const book of M.BOOKS)for(const level of [1,5,10,20])for(const raw of book.skills){
  const other=M.BOOKS.find(b=>b.tierRealm===book.tierRealm&&b.id!==book.id);
  const state=record([book.id,other.id],0,level),total=M.weaponCombatStats({attack:200,maxHp:1000},state);
  const old=M.skillAtLevel(raw,level),next=M.skillForWeapon(raw,state);
  if(raw.kind==='fist-focus'){assert.equal(next.cost,old.cost);continue;}
  for(const [key,value]of Object.entries(fields(old)))near(fields(next)[key]*total.attack,value*(book.school==='bow'&&raw.id!=='bow-star-side'?total.attack:200*roundTwoDamageFactor(raw)));
 }
});
test('same-realm pairs stay calibrated and mixed gear retains each realm attack contribution',()=>{
 let low=Infinity,high=0,count=0;
 for(const book of M.BOOKS)for(const other of [null,...M.BOOKS.filter(b=>b.id!==book.id)])
 for(const stars of [0,2,5])for(const otherStars of [0,2,5]){
  const state=record([book.id,...(other?[other.id]:[])],stars,20);
  if(other)state.books[other.id].refinement=otherStars;
  const total=M.weaponCombatStats({attack:200,maxHp:1000},state);
  assert(total.maxHp<=1150);
  for(const raw of book.skills){
   if(raw.kind==='fist-focus')continue;
   const before=fields(M.skillAtLevel(raw,20,stars)),after=fields(M.skillForWeapon(raw,state));
   for(const [key,value]of Object.entries(before))if(value>0){
    const ratio=total.attack*after[key]/(200*value);low=Math.min(low,ratio);high=Math.max(high,ratio);count++;
    if(book.school==='bow'&&raw.id!=='bow-star-side'){near(ratio,total.attack/200);continue;}
    const tuning=roundTwoDamageFactor(raw),equipmentRatio=ratio/tuning;
    assert(equipmentRatio>=.69&&equipmentRatio<=1.313,raw.id+' '+equipmentRatio);
    const ownAttack=M.weaponStats(book.id,stars).attack,otherAttack=other?M.weaponStats(other.id,otherStars).attack:0;
    near(ratio,tuning*(200+ownAttack+otherAttack)/(200+2*M.WEAPON_STATS[book.tierRealm].attack));
   }
  }
 }
 console.log('UNIFIED_WEAPON_DAMAGE '+JSON.stringify({count,minPercent:(low-1)*100,maxPercent:(high-1)*100,maxHpBonus:150,referenceAttack:200}));
});
test('public descriptions use current equipped attack even when inspecting an unequipped weapon',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['sword-sky']={exp:4180};
 const state=await API.manualsState(db,UID);
 assert.equal(state.battleAttack,300);assert.equal(state.battleMaxHp,1025);
 const sky=state.library.find(b=>b.id==='sword-sky');
 assert.deepEqual(sky.equipmentStats,{attack:160,maxHp:60});
 const text=M.descriptionWithDamage(state.battleAttack,sky.skills[0]);
 assert.match(text,/目前裝備總攻擊 300/);assert.doesNotMatch(text,/目前裝備總攻擊 460/);
 assert.match(text,new RegExp('造成 '+M.singleHitDamage(300,sky.skills[0]).damage+' 傷害'));
 const scene=M.descriptionWithDamage(300*1.15,sky.skills[0],{sourceAttack:300});
 assert.match(scene,/目前裝備總攻擊 300/);assert.match(scene,/本場傷害倍率 ×1.15/);
});
test('server, client combat stats and power rating agree without adding equipment twice',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['body-rock']={exp:4180};await API.updateLoadout(db,UID,{index:1,weaponId:'body-rock'});
 const state=await API.manualsState(db,UID),base={attack:200,maxHp:1000};
 const full=M.weaponCombatStats(base,state);
 assert.equal(state.battleAttack,full.attack);assert.equal(state.battleMaxHp,full.maxHp);
 assert.deepEqual(Power.calculate({stats:base,manualState:state}),Power.calculate({stats:full,manualState:state}));
 const context={QAManuals:M,QATrainingAccessRules:{hpBonus:()=>0},window:{QA_MANUAL_TRAINING_ONLY:true,
  getCurrentUserData:()=>({stats:{...base,hp:500}}),getCurrentTacticalManualState:()=>state},
  document:{readyState:'loading',addEventListener(){}},console};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/cultivation/cultivation-combat-stats.js'),'utf8').replace(/^import .*;$/gm,''),context);
 const live=context.window.getCombatStats();assert.equal(live.attack,state.battleAttack);assert.equal(live.maxHp,state.battleMaxHp);
});
test('dual-weapon skill casts use the full equipped attack and preview the same per-hit damage',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['sword-wind'].exp=4180;own(db).books['body-rock']={exp:4180};
 await API.updateLoadout(db,UID,{index:1,weaponId:'body-rock'});
 const first=await API.start(db,UID,{mode:'pve'},NOW),room=db.records.get(API.ROOMS+'/'+first.id),a=room.actors[0];
 room.blocks=[];Object.assign(a,{x:1,y:3,stamina:10});
 room.actors=[a,R.actor({uid:'target',bot:true,team:'monster',maxHp:500,atk:5},{x:2,y:3}),R.actor({uid:'keep',bot:true,team:'monster',maxHp:5000,atk:5},{x:6,y:6})];
 assert.equal(a.atk,400);assert.equal(a.maxHp,1050);assert.equal(a.enemyScaleAttack,200);
 const before=await API.manualsState(db,UID),sk=before.library.find(b=>b.id==='sword-wind').skills[0];
 const expected=M.singleHitDamage(before.battleAttack,sk).damage;
 const out=await API.command(db,UID,{roomId:first.id,revision:first.revision,requestId:'unified-stats-cast-01',type:'manual',skillId:'wind-slash',x:2,y:3},NOW);
 assert.equal(500-out.actors[1].hp,expected);assert.equal(expected,360);
});
test('swapping equipment preserves remaining HP ratio and cannot refill health by repeated swaps',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['sword-sky']={exp:4180,refinement:5};
 const first=await API.start(db,UID,{mode:'pve'},NOW),roomKey=API.ROOMS+'/'+first.id;
 const old=db.records.get(roomKey).actors[0];old.hp=500;
 const ratio=old.hp/old.maxHp;
 for(let i=0;i<4;i++){
  await API.updateLoadout(db,UID,{index:1,weaponId:'sword-sky'});
  const a=db.records.get(roomKey).actors[0];assert(a.hp/a.maxHp<=ratio+1e-9);
  await API.updateLoadout(db,UID,{index:1,weaponId:null});
 }
 const after=db.records.get(roomKey).actors[0];assert(after.hp<=500);assert.equal(after.atk,300);assert.equal(after.maxHp,1025);
 assert.equal(db.records.get('users/'+UID).stats.attack,200);
});
test('legacy rooms migrate once while preserving resources and persistent-object calibration',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['body-gravity']={exp:4180};await API.updateLoadout(db,UID,{index:0,weaponId:'body-gravity'});
 const first=await API.start(db,UID,{mode:'pve'},NOW),room=db.records.get(API.ROOMS+'/'+first.id),a=room.actors[0];
 Object.assign(a,{manualRulesVersion:3,atk:200,baseAtk:200,maxHp:1000,baseMaxHp:1000,hp:500,stamina:6});
 for(const key of ['manualBaseAttack','manualBaseMaxHp','manualEquipmentAttack','manualEquipmentMaxHp'])delete a[key];
 const board={width:room.width,height:room.height,blocked:()=>false};
 room.weaponObjects=Objects.add(null,{type:'core',ownerUid:UID,position:{x:2,y:2},generatedAt:0,board,level:20});
 const next=await API.state(db,UID,NOW),actor=next.actors[0];
 assert.equal(actor.manualRulesVersion,4);assert.equal(actor.atk,360);assert.equal(actor.maxHp,1060);assert.equal(actor.hp,530);assert.equal(actor.stamina,6);
 const core=next.weaponObjects.objects[0];assert.equal(core.combatVersion,4);near(Gravity.skillFor(core).power,.8*1.5*M.skillAttackCalibration(M.BY_SKILL['gravity-core']));
 const again=await API.state(db,UID,NOW);assert.deepEqual(again.actors,next.actors);
});
test('cooperative combat projection carries the same equipped totals and stays idempotent',()=>{
 const state=record(['sword-wind','sword-flight'],2),base={battleAttack:200,battleMaxHealth:1000,battleHealth:500,accessScore:30};
 const first=D.initialCombatLoadout(base,state),member={...base,...first};
 const again=D.refreshCombatState(member,state),total=M.weaponCombatStats({attack:200,maxHp:1000},state);
 assert.equal(first.dungeonAttack,total.attack);assert.equal(first.battleMaxHealth,total.maxHp);
 assert.equal(again.battleMaxHealth,first.battleMaxHealth);assert.equal(again.battleHealth,first.battleHealth);
 for(let hp=0;hp<=member.battleMaxHealth;hp++){
   assert.equal(D.refreshCombatState({...member,battleHealth:hp},state).battleHealth,hp);
 }
 for(const sk of first.dungeonSkills){assert.equal(sk.combatVersion,4);assert.match(sk.description,new RegExp('目前裝備總攻擊 '+total.attack));}
});

test('cooperative equipment HP does not increase incoming monster damage and old cores migrate consistently',()=>{
 const Enemy=require('../dungeon-enemy-combat.cjs');
 const state=record(['body-gravity'],2,20),member={battleAttack:200,battleMaxHealth:1000,battleHealth:1000};
 const next={...member,...D.initialCombatLoadout(member,state)};
 assert(next.battleMaxHealth>1000);assert.equal(Enemy.scaledDamage(8,next),80);
 const source=fs.readFileSync(require.resolve('../public/cultivation/dungeon-threat-plan.js'),'utf8').replace(/^export /gm,'');
 const incoming=new Function(source+';return dungeonIncomingDamage;')();assert.equal(incoming({damage:8},next),80);
 const board={width:8,height:8,blocked:()=>false};
 const raw=Objects.add(null,{type:'core',ownerUid:UID,position:{x:2,y:2},generatedAt:0,board,level:1});
 const migrated=D.refreshWeaponObjects(raw,UID,state),object=migrated.objects[0];
 assert.equal(object.remainingTriggers,5);assert.equal(object.level,20);assert.equal(object.combatVersion,4);
 near(Gravity.skillFor(object).power,M.skillForWeapon(M.BY_SKILL['gravity-core'],state).power);
});

test('two zero-star Qi weapons contribute 100 each on top of base attack 200',()=>{
 const base={attack:200,maxHp:1000};
 assert.equal(M.weaponCombatStats(base,null).attack,200);
 assert.equal(M.weaponCombatStats(base,record(['sword-wind'])).attack,300);
 assert.equal(M.weaponCombatStats(base,record(['sword-wind','body-rock'])).attack,400);
 assert.equal(M.weaponCombatStats(base,record(['sword-wind','body-rock'],5)).attack,450);
 const skill=M.combatSkillAtLevel(M.BY_SKILL['wind-slash'],1,0);
 assert.equal(skill.power,.6);assert.equal(M.singleHitDamage(400,skill).damage,240);
 assert.equal(M.singleHitDamage(300,skill).damage,180);
});

test('mixed-realm authoritative total is 425 for Qi plus Foundation and 460 for Qi plus Golden Core',async()=>{
 const db=database();await API.chooseSchool(db,UID,{school:'sword'});
 own(db).books['sword-flight']={exp:0};own(db).books['sword-sky']={exp:0};
 await API.updateLoadout(db,UID,{index:1,weaponId:'sword-flight'});
 const state=await API.manualsState(db,UID);assert.equal(state.baseAttack,200);assert.equal(state.battleAttack,425);
 const room=await API.start(db,UID,{mode:'pve'},NOW);assert.equal(room.actors[0].atk,425);
 assert.equal(room.actors[0].enemyScaleAttack,200);
 await API.updateLoadout(db,UID,{index:1,weaponId:'sword-sky'});
 assert.equal((await API.manualsState(db,UID)).battleAttack,460);
 assert.equal(db.records.get(API.ROOMS+'/'+room.id).actors[0].atk,460);
 const total=M.weaponCombatStats({attack:200,maxHp:1000},record(['sword-sky','body-dragon']));assert.equal(total.attack,520);
 assert.equal(M.weaponCombatStats({attack:200,maxHp:1000},record(['sword-sky','body-dragon'],5)).attack,600);
});
