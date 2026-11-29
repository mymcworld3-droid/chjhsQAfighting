'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Catalog=require('../public/cultivation/manual-rules.js');
const R=require('../public/cultivation/tactical-rules.js');
const API=require('../tactical-combat-api.cjs').__test;
const {database}=require('./helpers/tactical-db.cjs');
const now=2000000000000;
const bookRecord=db=>db.records.get(API.MANUALS+'/u1');
const lowBeast=(id,x,y,hp=80,level=1)=>R.actor({
  uid:id,name:id,bot:true,team:'monster',atk:15,maxHp:hp,level
},{x,y});

test('each of the six manuals has exactly three skills unlocked at Lv.1 / Lv.5 / Lv.10',()=>{
  assert.equal(Catalog.BOOKS.length,Catalog.RELEASE_NEW_WEAPONS?12:6);
  assert.equal(Catalog.BOOKS.filter(book=>book.school==='sword').length,Catalog.RELEASE_NEW_WEAPONS?6:3);
  assert.equal(Catalog.BOOKS.filter(book=>book.school==='body').length,Catalog.RELEASE_NEW_WEAPONS?6:3);
  for(const book of Catalog.BOOKS){
    assert.equal(book.skills.length,3);
    assert.deepEqual(book.skills.map(skill=>skill.levelRequired),[1,5,10]);
  }
  assert.equal(Catalog.EXP_PER_KILL,50);
});

test('XP required increases with every level and exact level boundaries are respected',()=>{
  assert.deepEqual([1,2,3,4,5].map(Catalog.xpForNextLevel),[40,60,80,100,120]);
  for(let level=1;level<=Catalog.MAX_LEVEL;level++){
    const next=Catalog.totalExpForLevel(level);
    assert.equal(Catalog.levelForExp(next),level);
    assert.equal(Catalog.mastery(next).expInLevel,0);
    if(level>1)assert.equal(Catalog.levelForExp(next-1),level-1);
    assert(Catalog.xpForNextLevel(level+1)>Catalog.xpForNextLevel(level));
  }
  assert.equal(Catalog.totalExpForLevel(5),280);
  assert.equal(Catalog.totalExpForLevel(10),1080);
  assert.equal(Catalog.levelForExp(279),4);
  assert.equal(Catalog.levelForExp(1079),9);
  assert.equal(Catalog.MAX_LEVEL,20);
  assert.equal(Catalog.totalExpForLevel(20),4180);
  assert.equal(Catalog.levelForExp(4179),19);
  assert.equal(Catalog.levelForExp(4180),20);
  assert.equal(Catalog.levelForExp(100000000),20);
  assert.equal(Catalog.mastery(4180).progress,100);
  assert.equal(Catalog.mastery(4180).expToNext,0);
  assert.equal(Catalog.mastery(100000000).exp,4180);
  const raw={school:'sword',books:{'sword-wind':{exp:280}},
    equipped:['wind-slash','wind-step','wind-thousand']};
  assert.deepEqual(Catalog.normalize(raw).equipped,['wind-slash','wind-step']);
  raw.books['sword-wind'].exp=1080;
  assert.deepEqual(Catalog.normalize(raw).equipped,['wind-slash','wind-step','wind-thousand']);
});

test('only owned manuals are returned, and legacy kill records retain their unlocked skills',()=>{
  assert.equal(Catalog.publicState(null).library.length,0);
  const legacy={version:1,school:'sword',
    books:{'sword-wind':{kills:8},'body-rock':{kills:3}},
    equipped:['wind-slash','wind-step','wind-thousand','wind-slash']};
  const normalized=Catalog.normalize(legacy);
  assert.equal(normalized.version,2);
  assert.equal(normalized.books['sword-wind'].exp,1080);
  assert.equal(normalized.books['body-rock'].exp,280);
  assert.deepEqual(normalized.equipped,['wind-slash','wind-step','wind-thousand']);
  assert.equal(Catalog.normalize(normalized).books['sword-wind'].exp,1080);
  const visible=Catalog.publicState(legacy);
  assert.equal(visible.library.length,2);
  assert(visible.library.every(book=>book.owned&&book.level>=5));
  assert.equal(visible.library.find(book=>book.id==='sword-wind').level,10);
});

test('school selection grants one starter manual and switching does not duplicate its grant',async()=>{
  const db=database();
  const first=await API.chooseSchool(db,'u1',{school:'sword'});
  assert.equal(first.school,'sword');
  assert.equal(first.library.length,1,'unobtained manuals stay hidden');
  assert.equal(first.library[0].id,'sword-wind');
  assert.equal(first.library[0].level,1);
  assert.deepEqual(first.equipped,['wind-slash']);
  const second=await API.chooseSchool(db,'u1',{school:'body'});
  assert.equal(second.school,'body');
  assert.equal(second.library.length,1);
  assert.deepEqual(second.equipped,['wind-slash'],'cross-school skills remain selectable');
  assert.equal(bookRecord(db).starterClaimed,true);
  assert.deepEqual(bookRecord(db).books['sword-wind'],{exp:0});
});

test('server rejects unowned, locked, duplicate and four-slot loadouts',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'body'});
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['rock-break']}),/尚未解鎖/);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['wind-slash']}),/尚未解鎖/);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['rock-fist','rock-fist']}),/不重複/);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['a','b','c','d']}),/最多/);
  const state=await API.equipManualSkills(db,'u1',{skillIds:[]});
  assert.equal(state.equipped.length,0);
  assert.equal((await API.manualsState(db,'u2')).library.length,0);
});

test('manual mastery charges two gold per missing EXP and honors the quoted price',async()=>{
  const db=database(),userRef='users/u1';
  await API.chooseSchool(db,'u1',{school:'sword'});
  const input={bookId:'sword-wind',targetLevel:2,expectedGold:80};
  await assert.rejects(API.upgradeManual(db,'u1',input),/靈石不足/);
  await assert.rejects(API.upgradeManual(db,'u1',{...input,bookId:'body-rock'}),/尚未取得/);
  await assert.rejects(API.upgradeManual(db,'u1',{...input,targetLevel:3}),/下一級/);
  bookRecord(db).books['sword-wind'].exp=21;
  db.records.get(userRef).stats.gold=45;
  const quote=(await API.manualsState(db,'u1')).library[0].upgrade;
  assert.deepEqual(quote,{targetLevel:2,targetExp:40,gold:38});
  await assert.rejects(API.upgradeManual(db,'u1',{...input,expectedGold:10}),/費用已更新/);
  const buy=()=>API.upgradeManual(db,'u1',{...input,expectedGold:quote.gold});
  const outcomes=await Promise.all([buy(),buy()]);
  for(const result of outcomes){
    assert.equal(result.gold,7);
    assert.equal(result.library[0].level,2);
    assert.equal(result.library[0].skills[0].level,1);
  }
  assert.equal(db.records.get(userRef).stats.gold,7);
  assert.equal(bookRecord(db).books['sword-wind'].exp,40);
  assert.equal(Catalog.MAX_GOLD_LEVEL,10);
  assert.deepEqual(Catalog.upgradeQuote(Catalog.totalExpForLevel(9)),
    {targetLevel:10,targetExp:1080,gold:400});
  assert.equal(Catalog.upgradeQuote(Catalog.totalExpForLevel(10)),null);
  assert.equal(Catalog.upgradeQuote(Catalog.totalExpForLevel(14)),null);
  assert.equal(Catalog.upgradeQuote(Catalog.totalExpForLevel(20)),null);
});

test('skill upgrades preserve manual XP and other skills and charge concurrent retries once',async()=>{
  const db=database(),user=db.records.get('users/u1');
  await API.chooseSchool(db,'u1',{school:'sword'});
  const input={skillId:'wind-slash',targetLevel:2,expectedGold:200};
  await assert.rejects(API.upgradeSkill(db,'u1',input),/靈石不足/);
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,skillId:'rock-fist'}),/尚未解鎖/);
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,skillId:'wind-step'}),/尚未解鎖/);
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,targetLevel:3}),/下一級/);
  bookRecord(db).books['sword-flight']={exp:0};
  user.stats.totalScore=5;
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,skillId:'flight-slash'}),/靈石不足/);
  user.stats.totalScore=30;user.stats.gold=2000;
  await assert.rejects(API.upgradeSkill(db,'u1',{skillId:'wind-slash',targetLevel:2}),/重新整理頁面/);
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,expectedGold:20}),/費用已更新/);
  const buy=()=>API.upgradeSkill(db,'u1',input);
  const outcomes=await Promise.all([buy(),buy()]);
  for(const result of outcomes){
    assert.equal(result.gold,1800);
    assert.equal(result.library[0].exp,0);
    assert.equal(result.library[0].level,1);
    assert.equal(result.library[0].skills[0].level,2);
    assert.equal(result.library[1].skills[0].level,1,'the shared move from another book keeps its own rank');
    assert.equal(result.library[0].skills[1].upgrade,null);
  }
  for(const targetLevel of [3,4,5])
    await API.upgradeSkill(db,'u1',{...input,targetLevel,expectedGold:(targetLevel-1)*200});
  const maxed=await API.manualsState(db,'u1');
  assert.equal(maxed.gold,0);
  assert.equal(maxed.library[0].skills[0].upgrade,null);
  assert.equal(maxed.library[0].skills[0].level,5);
  await assert.rejects(API.upgradeSkill(db,'u1',{...input,targetLevel:6}),/升級資料無效/);
});

test('resumed trials retain their skill snapshot and ignore a forged skill level on the action',async()=>{
  const db=database(),id='wind-slash';
  await API.chooseSchool(db,'u1',{school:'sword'});
  db.records.get('users/u1').stats.gold=200;
  const original=await API.start(db,'u1',{mode:'pve'},now);
  assert.equal(R.manualSkillFor(original.actors[0],id).level,1);
  await API.upgradeSkill(db,'u1',{skillId:id,targetLevel:2,expectedGold:200});
  const resumed=await API.start(db,'u1',{mode:'pve'},now);
  assert.equal(original.id,resumed.id);
  assert.equal(R.manualSkillFor(resumed.actors[0],id).level,1);
  const room=db.records.get(API.ROOMS+'/'+resumed.id);
  room.blocks=[];Object.assign(room.actors[0],{x:1,y:3,atk:200,stamina:10});
  room.actors=[room.actors[0],lowBeast('target',2,3,500)];
  const attack=await API.command(db,'u1',{roomId:resumed.id,revision:resumed.revision,
    requestId:'upgraded-skill-test-01',type:'manual',skillId:id,skillLevel:5,x:2,y:3},now);
  assert.equal(attack.actors[1].hp,260);
  assert.equal(attack.actors[0].stamina,8);
});

test('weapon killing blows retain full EXP, once per idempotent request',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  const state=await API.start(db,'u1',{mode:'pve'},now),raw=db.records.get(API.ROOMS+'/'+state.id);
  raw.blocks=[];Object.assign(raw.actors[0],{x:1,y:3,stamina:10});
  raw.actors=[raw.actors[0],lowBeast('m1',2,3),lowBeast('m2',3,3),lowBeast('m3',4,3),lowBeast('keep',6,6,1000)];
  const request={roomId:state.id,revision:state.revision,requestId:'manual-kill-once-01',
    type:'manual',skillId:'wind-slash',x:2,y:3};
  // Use a real owned second weapon and the authoritative current room snapshot.
  bookRecord(db).books['body-rock']={exp:0};
  Object.assign(raw.actors[0],{manualWeaponIds:['sword-wind','body-rock']});
  const first=await API.command(db,'u1',request,now);
  assert.equal(first.manualExp.u1['body-rock'],30);
  assert.equal(bookRecord(db).books['body-rock'].exp,30);
  assert.equal(first.manualExp.u1['sword-wind'],60);
  assert.equal(bookRecord(db).books['sword-wind'].exp,60);
  assert.equal(Catalog.mastery(60).level,2);
  assert.equal(first.actors[0].stamina,8,'first manual technique costs two stamina');
  const again=await API.command(db,'u1',request,now);
  assert.equal(again.manualExp.u1['sword-wind'],60);
  assert.equal(again.manualExp.u1['body-rock'],30);
  assert.equal(bookRecord(db).books['body-rock'].exp,30);
  assert.equal(bookRecord(db).books['sword-wind'].exp,60);
  await assert.rejects(API.command(db,'u1',{...request,requestId:'manual-forged-02',
    skillId:'wind-thousand',revision:first.revision},now),/尚未裝備/);
  assert.equal(bookRecord(db).books['sword-wind'].exp,60);
});

test('all techniques use mastery thresholds without cultivation realm requirements',()=>{
  for(const book of Catalog.BOOKS){
    assert.deepEqual(book.skills.map(s=>s.levelRequired),[1,5,10]);
    assert(book.skills.every(s=>!Object.hasOwn(s,'realmRequired')));
    for(const score of [0,1,5,28,68]){
      const state=Catalog.publicState({books:{[book.id]:{exp:1080}},weaponIds:[book.id,null]},score);
      assert(state.library[0].skills.every(s=>s.unlocked));
    }
  }
  assert.equal(Catalog.realmForScore(0).name,'凡人','player cultivation still exists');
  assert.equal(R.manualSkillFor({manualSkills:['sky-pierce'],trainingAccessScore:0},'sky-pierce')?.id,'sky-pierce');
  assert.equal(R.manualSkillFor({manualSkills:[]},'sky-pierce'),null,'ownership snapshot still enforced');
});
test('spirit-beast realm rewards grow by trial stage, while the Lv. 5 and 10 EXP formula stays intact',()=>{
  assert.deepEqual(Catalog.REALMS.map(r=>r.exp),[20,35,55,85,120,170,235,320,430]);
  assert.deepEqual(Catalog.REALMS.map(r=>r.stage),[1,5,10,20,35,55,80,110,150]);
  for(let i=0;i<Catalog.REALMS.length;i++){
    const realm=Catalog.REALMS[i],upper=Catalog.REALMS[i+1];
    assert.equal(Catalog.expForBeast(realm.stage),realm.exp);
    assert.equal(Catalog.realmForStage(realm.stage).name,realm.name);
    if(upper)assert.equal(Catalog.expForBeast(upper.stage-1),realm.exp);
    if(upper)assert(upper.exp>realm.exp);
  }
  assert.equal(Catalog.totalExpForLevel(5),280);
  assert.equal(Catalog.totalExpForLevel(10),1080);
});
test('server allows mastered weapon skills at zero player cultivation and still rejects missing mastery',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  db.records.get('users/u1').stats.totalScore=0;
  const record=bookRecord(db);record.books['sword-sky']={exp:1080};
  for(const id of ['sky-pierce','sky-cloud','sky-sever']){
    const result=await API.equipManualSkills(db,'u1',{skillIds:[id]});
    assert(result.equipped.includes(id));
  }
  bookRecord(db).books['sword-sky'].exp=0;
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['sky-cloud']}),/等級尚未解鎖/);
});
test('real battle killing blows award the sum of each defeated beast realm XP',()=>{
  const s=R.create({id:'arena-0123456789abcdef',mode:'pve',
    players:[{uid:'u1',name:'u1',atk:200,maxHp:1000,
      trainingAccessScore:28,manualSkills:['wind-slash']}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
  s.actors=[s.actors[0],lowBeast('low',2,3,80,1),
    lowBeast('mid',3,3,80,5),lowBeast('high',4,3,80,20),
    lowBeast('spare',6,6,1200,20)];
  const after=R.apply(s,'u1',{type:'manual',skillId:'wind-slash',x:2,y:3},now);
  assert.equal(after.manualExp.u1['sword-wind'],140);
  assert.equal(after.manualKills,undefined,'new battles use EXP receipts, not kill counts');
  assert.deepEqual(after.events.filter(e=>e.type==='manual-mastery').map(e=>e.exp),[20,35,85]);
});
test('battle authority accepts the owned weapon snapshot independent of player realm',()=>{
  const s=R.create({id:'arena-0123456789abcdef',mode:'pve',
    players:[{uid:'u1',name:'u1',atk:200,maxHp:1000,
      trainingAccessScore:0,manualSkills:['sky-pierce']}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
  s.actors=[s.actors[0],lowBeast('low',2,3)];
  const after=R.apply(s,'u1',{type:'manual',skillId:'sky-pierce',x:2,y:3},now);
  assert(after.manualExp.u1['sword-sky']>0);
  assert.throws(()=>R.apply(s,'u1',{type:'manual',skillId:'sky-cloud',x:2,y:3},now),/尚未裝備|尚未解鎖/);
});
test('cumulative kill receipts translate into XP, unlocking Lv.5 and Lv.10 without duplication',()=>{
  const raw={version:2,books:{'sword-wind':{exp:0}},equipped:['wind-slash']};
  const battle={manualKills:{u1:{'sword-wind':6}}};
  const first=API.applyManualKills(battle,'u1',raw);
  assert(first.changed);
  assert.equal(first.state.books['sword-wind'].exp,300);
  assert.equal(Catalog.levelForExp(300),5);
  assert(Catalog.unlocked(first.state,'wind-step'));
  assert(!Catalog.unlocked(first.state,'wind-thousand'));
  const replay=API.applyManualKills(battle,'u1',first.state);
  assert.equal(replay.changed,false);
  assert.equal(replay.state.books['sword-wind'].exp,300);
  battle.manualKills.u1['sword-wind']=22;
  const maxed=API.applyManualKills(battle,'u1',replay.state);
  assert.equal(maxed.state.books['sword-wind'].exp,1100);
  assert.equal(Catalog.levelForExp(1100),10);
  assert(Catalog.unlocked(maxed.state,'wind-thousand'));
});

test('modern XP receipts aggregate different beast realms and reject double awards',()=>{
  const state={version:2,books:{'sword-wind':{exp:0}},equipped:['wind-slash']};
  const room={manualExp:{u1:{'sword-wind':50+70+140}}};
  const first=API.applyManualKills(room,'u1',state);
  assert.equal(first.state.books['sword-wind'].exp,260);
  assert.equal(first.changed,true);
  const second=API.applyManualKills(room,'u1',first.state);
  assert.equal(second.changed,false);
  assert.equal(second.state.books['sword-wind'].exp,260);
  room.manualExp.u1['sword-wind']+=100;
  const third=API.applyManualKills(room,'u1',second.state);
  assert.equal(third.state.books['sword-wind'].exp,360);
  assert.equal(Catalog.levelForExp(360),5);
});
test('equipped manuals replace basic attack and golden-core commands are retired',()=>{
  const s=R.create({id:'arena-0123456789abcdef',mode:'pve',
    players:[{uid:'u1',name:'u1',atk:200,maxHp:1000,trainingAccessScore:1,
      manualSkills:['rock-fist']}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
  s.actors=[s.actors[0],lowBeast('weak',2,3),lowBeast('far',6,6,900)];
  assert.throws(()=>R.apply(s,'u1',{type:'attack',x:2,y:3},now),/普通攻擊已被替換/);
  assert.throws(()=>R.apply(s,'u1',{type:'skill',x:2,y:3},now),/金丹技能已停用/);
  assert.equal(s.manualExp,undefined);
  const killed=R.apply(s,'u1',{type:'manual',skillId:'rock-fist',x:2,y:3},now);
  assert.equal(killed.manualExp.u1['body-rock'],20);
  assert.equal(killed.actors[0].stamina,8,'first manual skill costs 2');
});

test('trial clear awards a fresh manual with zero EXP, once, in the same transaction',async()=>{
  const db=database();
  await API.chooseSchool(db,'u1',{school:'body'});
  const ref=API.MANUALS+'/u1';db.records.get(ref).dropMisses=3;
  const state=await API.start(db,'u1',{mode:'pve'},now),raw=db.records.get(API.ROOMS+'/'+state.id);
  raw.blocks=[];Object.assign(raw.actors[0],{x:1,y:3,stamina:10,correct:1,answered:1});
  raw.actors=[raw.actors[0],lowBeast('last',2,3)];
  const request={roomId:state.id,revision:state.revision,requestId:'manual-clear-0001',
    type:'manual',skillId:'rock-fist',x:2,y:3};
  const complete=await API.command(db,'u1',request,now);
  assert.equal(complete.status,'finished');
  const drop=complete.manualDrops?.u1;
  assert.ok(drop?.id&&drop?.name);
  assert.ok(drop.id!=='body-rock'&&Catalog.BY_BOOK[drop.id].tierRealm==='煉氣','missing 煉氣 weapon after body starter');
  if(!Catalog.RELEASE_NEW_WEAPONS)assert.equal(drop.id,'sword-wind');
  assert.equal(bookRecord(db).books[drop.id].exp,0);
  assert.equal(bookRecord(db).books['body-rock'].exp,60,'20 kill + 40 clear');
  const count=Object.keys(bookRecord(db).books).length;
  const replay=await API.command(db,'u1',request,now);
  assert.equal(replay.manualDrops?.u1?.id,drop.id);
  assert.equal(Object.keys(bookRecord(db).books).length,count);
  assert.equal(db.records.get(API.PLAYERS+'/u1').trial.stage,2);
  assert.equal(db.records.get('users/u1').stats.gold,150);
});

test('the original sword manuals retain their save slots while shared techniques use one slot',async()=>{
  const db=database(),ref=API.MANUALS+'/u1';
  db.records.get('users/u1').stats.totalScore=68;
  const owned={'sword-wind':{exp:1080},'sword-sky':{exp:1080},'sword-flight':{exp:1080}};
  db.records.set(ref,{version:2,books:owned,equipped:['wind-slash','wind-step','sky-sever']});
  const state=await API.manualsState(db,'u1');
  assert.deepEqual(state.weaponIds,['sword-wind','sword-sky']);
  assert.deepEqual(state.equipped,['wind-slash','wind-step','wind-thousand','sky-pierce','sky-cloud','sky-sever']);
  assert.deepEqual(Catalog.normalize(db.records.get(ref)).equipped,['wind-slash','wind-step','sky-sever']);
  assert.deepEqual(state.library.map(book=>[book.name,...book.skills.map(skill=>skill.name)]),[
    ['八方天劍','流風斬','交叉劍斬','八方合劍'],
    ['流風靈劍','流風斬','突進橫斬','遠線破擊'],
    ['御靈飛劍','流風斬','召劍','遠線破擊']
  ]);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['wind-slash','sky-pierce']}),/相同招式/);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:['wind-thousand','flight-break']}),/相同招式/);
  await API.equipManualSkills(db,'u1',{skillIds:['flight-slash']});
  const battle=await API.start(db,'u1',{mode:'pve'},now);
  const raw=db.records.get(API.ROOMS+'/'+battle.id),hero=raw.actors[0];
  raw.blocks=[];Object.assign(hero,{x:1,y:3,stamina:10});
  raw.actors=[hero,lowBeast('beast',2,3,1)];
  const result=await API.command(db,'u1',{type:'manual',skillId:'flight-slash',x:2,y:3,
    roomId:battle.id,revision:battle.revision,requestId:'shared-sword-source-01'},now);
  assert.deepEqual(result.manualExp.u1,{'sword-flight':20});
});

function swordBattle(skillId,beasts){
  const battle=R.create({id:'arena-sword-manuals',mode:'pve',
    players:[{uid:'u1',atk:100,maxHp:1000,trainingAccessScore:68,manualSkills:[skillId]}],now});
  const hero=battle.actors[0];
  battle.width=12;battle.height=9;battle.blocks=[];
  Object.assign(hero,{x:1,y:4,stamina:10});
  battle.actors=[hero,...beasts];
  return battle;
}
const castSword=(battle,skillId,x,y)=>R.apply(battle,'u1',{type:'manual',skillId,x,y},now);

test('flying sword persists, crosses enemies on its own path and can be used twice in a turn',()=>{
  const skill='flight-summon',battle=swordBattle(skill,[lowBeast('m1',4,4,500),lowBeast('m2',6,4,500)]);
  battle.blocks=[{x:8,y:4}];battle.actors[0].x=5;
  const summoned=castSword(battle,skill,3,4);
  assert.deepEqual(summoned.actors[0].flyingSword,{x:3,y:4});
  assert.equal(summoned.actors[0].stamina,7);
  assert.equal(summoned.actors[1].hp,500);
  assert.throws(()=>castSword(summoned,skill,8,4),/距離玩家兩格內/);
  const moved=castSword(summoned,skill,7,4);
  assert.deepEqual(moved.actors[0].flyingSword,{x:7,y:4});
  assert.equal(moved.actors[0].stamina,4);
  assert.deepEqual(moved.actors.slice(1).map(a=>a.hp),[260,260]);
  assert.throws(()=>castSword(moved,skill,6,4),/兩次/);
  const scenes=require('../public/cultivation/tactical-animation.js').plan(summoned,moved,'u1');
  assert.deepEqual(scenes[0].origin,{x:3,y:4});
  assert.deepEqual(scenes[0].after[0].flyingSword,{x:7,y:4});
});

test('dash cleave previews a clear landing and strikes the next row in two hits',()=>{
  const skill='wind-step',battle=swordBattle(skill,[
    lowBeast('center',6,4,500),lowBeast('side',6,3,500),lowBeast('outside',7,4,500)]);
  const hero=battle.actors[0],technique=Catalog.BY_SKILL[skill],landing={x:5,y:4};
  assert.deepEqual(R.skillCells(battle,hero,technique,landing),[{x:6,y:3},{x:6,y:4},{x:6,y:5}]);
  assert.throws(()=>castSword(battle,skill,6,4),/可突進/);
  hero.stamina=3;
  assert.throws(()=>castSword(battle,skill,5,4),/體力不足/);
  hero.stamina=4;
  const after=castSword(battle,skill,5,4);
  hero.manualSkillLevels={[skill]:5};
  const upgraded=castSword(battle,skill,5,4);
  assert.equal(upgraded.actors[0].stamina,0);
  assert.equal(upgraded.actors[1].hp,164);
  assert.deepEqual([after.actors[0].x,after.actors[0].y,after.actors[0].stamina],[5,4,0]);
  assert.deepEqual(after.actors.slice(1).map(a=>a.hp),[260,260,500]);
  assert.deepEqual(after.events.filter(e=>e.type==='damage'&&e.target==='center').map(e=>e.damage),[120,120]);
  assert.equal(after.events.find(e=>e.animation?.style==='dash').path.length,5);
});

test('sword arrays draw nine and twenty-one cells and resolve the center in multiple hits',()=>{
  for(const [skill,size,hits,centerHP] of [['sky-cloud',9,2,600],['sky-sever',21,8,400]]){
    const battle=swordBattle(skill,[lowBeast('center',4,4,1000),lowBeast('diagonal',6,6,500)]);
    const technique=Catalog.BY_SKILL[skill],center={x:4,y:4};
    assert.equal(R.skillCells(battle,battle.actors[0],technique,center).length,size);
    const after=castSword(battle,skill,center.x,center.y);
    assert.equal(after.actors[1].hp,centerHP);
    assert.equal(after.events.filter(e=>e.type==='damage'&&e.target==='center').length,hits);
    assert.equal(after.events.filter(e=>e.type==='damage'&&e.target==='diagonal').length,1);
    const scenes=require('../public/cultivation/tactical-animation.js').plan(battle,after,'u1');
    const centerNumbers=scenes.find(scene=>scene.numbers.some(number=>number.uid==='center')).numbers.find(number=>number.uid==='center');
    assert.deepEqual([centerNumbers.damage,centerNumbers.hits],[1000-centerHP,hits]);
    battle.blocks=[{x:5,y:5}];
    assert(!R.skillCells(battle,battle.actors[0],technique,center).some(p=>p.x===6&&p.y===6));
  }
});

test('far break reaches beyond four cells and pushes survivors farthest first up to stone or edge',()=>{
  for(const [blocks,edge] of [[[],11],[[{x:10,y:4}],9]]){
    const skill='wind-thousand',battle=swordBattle(skill,[
      lowBeast('near',3,4,500),lowBeast('far',8,4,500),lowBeast('other-row',9,3,500)]);
    battle.blocks=blocks;
    const after=castSword(battle,skill,edge,4);
    assert.deepEqual(after.actors.slice(1).map(a=>[a.x,a.hp]),[[edge-1,260],[edge,260],[9,500]]);
    assert.deepEqual(after.events.filter(e=>e.animation?.style==='push').map(e=>e.actor),['far','near']);
  }
});

test('throw damages enemies at their rear landing tiles and deals partial damage in blocked lanes',()=>{
  const id='tiger-throw',battle=swordBattle(id,[
    lowBeast('left',5,3,500),lowBeast('center',5,4,500),
    lowBeast('right',5,5,500),lowBeast('occupied',3,5,500)
  ]);
  const hero=battle.actors[0];hero.x=4;
  battle.blocks=[{x:3,y:3}];
  const preview=R.techniquePreview(battle,hero,Catalog.BY_SKILL[id],{x:5,y:4});
  assert.deepEqual(preview.landings,[{x:3,y:4}]);
  const result=castSword(battle,id,5,4);
  assert.deepEqual(result.actors.map(a=>[a.x,a.y]),[[4,4],[5,3],[3,4],[5,5],[3,5]]);
  assert.equal(result.actors[2].intent.kind,'stagger');
  assert.equal(result.actors[0].stamina,6);
  assert.deepEqual(result.actors.slice(1).map(a=>a.hp),[350,200,350,500]);
  assert.deepEqual(result.events.filter(e=>e.skill===id&&e.type==='damage').map(e=>[e.target,e.damage,e.x,e.y]),
    [['left',150,5,3],['center',300,3,4],['right',150,5,5]]);
});

test('fist advances stop against a wall or an enemy that cannot be pushed',()=>{
  const id='dragon-guard';
  for(const blocker of ['wall','enemy']){
    const battle=swordBattle(id,[lowBeast('front',2,4,500),lowBeast('spare',11,8,500)]);
    if(blocker==='wall')battle.blocks=[{x:3,y:4}];
    else battle.actors.push(lowBeast('blocker',3,4,500));
    const hero=battle.actors[0],preview=R.techniquePreview(battle,hero,Catalog.BY_SKILL[id],{x:2,y:4});
    assert.deepEqual(preview.path,[{x:1,y:4}]);
    assert.equal(battle.actors[1].hp,500,'preview leaves the room intact');
    const result=castSword(battle,id,2,4);
    assert.equal(result.actors[0].x,1);
    assert.equal(result.actors[1].x,2);
    assert.equal(result.actors[1].hp,260,'blocked push deals both a 140-point strike and a 100-point collision');
    assert.equal(result.events.filter(e=>e.type==='damage'&&e.target==='front').length,2);
  }
});

test('four-step fist rechecks enemies and terrain after each step',()=>{
  const id='dragon-guard',battle=swordBattle(id,[
    lowBeast('center',2,4,700),lowBeast('side',2,5,700)
  ]);
  const hero=battle.actors[0],preview=R.techniquePreview(battle,hero,Catalog.BY_SKILL[id],{x:2,y:4});
  const result=castSword(battle,id,2,4);
  assert.deepEqual(result.actors.map(a=>a.x),[5,6,6]);
  assert.equal(preview.path.length,5);
  assert.equal(result.actors[0].attacks,1);
  assert.equal(result.actors[0].stamina,6);
  assert.deepEqual(result.actors.slice(1).map(a=>a.hp),[140,140]);
  assert.equal(result.events.filter(e=>e.type==='cast'&&e.skill===id).length,4);
});

test('T-shaped fists and the double strike match their preview and directional push',()=>{
  const dash='rock-quake',battle=swordBattle(dash,[lowBeast('m',6,5,500)]);
  assert.deepEqual(R.skillCells(battle,battle.actors[0],Catalog.BY_SKILL[dash],{x:4,y:4}),
    [{x:5,y:4},{x:6,y:3},{x:6,y:4},{x:6,y:5}]);
  assert.equal(castSword(battle,dash,4,4).actors[1].hp,320);
  const sweep='rock-break',pushing=swordBattle(sweep,[lowBeast('center',2,4,500),lowBeast('side',3,5,500)]);
  const pushed=castSword(pushing,sweep,2,4);
  assert.deepEqual(pushed.actors.slice(1).map(a=>[a.x,a.y]),[[5,4],[6,5]]);
  const step='tiger-step',two=swordBattle(step,[lowBeast('side',4,3,500)]);
  const result=castSword(two,step,3,4);
  assert.equal(result.actors[1].hp,180);
  assert.equal(result.events.filter(e=>e.type==='damage'&&e.target==='side').length,2);
});

test('the server treats focus as ending the turn, clears pending questions and settles a retry once',async()=>{
  const db=database(),id='dragon-roar';
  db.records.get('users/u1').stats.totalScore=68;
  db.records.set(API.MANUALS+'/u1',{
    version:2,school:'body',books:{'body-dragon':{exp:1080}},equipped:[id],skillLevels:{[id]:2}
  });
  const state=await API.start(db,'u1',{mode:'pve'},now);
  const room=db.records.get(API.ROOMS+'/'+state.id),hero=room.actors[0];
  hero.stamina=10;
  room.pending={u1:{id:'old-question'}};
  room.pendingFollowup={u1:{id:'old-followup'}};
  const input={roomId:state.id,revision:state.revision,requestId:'fist-focus-retry-01',
    type:'manual',skillId:id,x:hero.x,y:hero.y};
  const result=await API.command(db,'u1',input,now);
  const retry=await API.command(db,'u1',input,now);
  assert.equal(result.turn,state.turn+1);
  assert.equal(result.actors[0].stamina,4);
  assert.equal(result.actors[0].actions,0);
  assert.equal(R.focusTurns(result.actors[0]),2);
  assert.equal(result.question,null);
  assert.equal(result.questionFollowup,null);
  assert.equal(retry.revision,result.revision);
  assert.equal(retry.actors[0].fistFocusUntil,result.actors[0].fistFocusUntil);
});


test('scripture skill damage previews use the same trusted PvE attack as the server',async()=>{
  const db=database();
  const user=db.records.get('users/u1');
  user.stats.totalScore=68;
  user.stats.attack=426;
  const expected=API.playerActor(user,'u1',{}, {},null).atk;
  const manual=await API.manualsState(db,'u1');
  assert.equal(manual.battleAttack,expected);
  assert.match(Catalog.descriptionWithDamage(manual.battleAttack,
    Catalog.skillAtLevel(Catalog.BY_SKILL['wind-step'],5)),
    /造成 2 次 716 的傷害（戰場攻擊力 426 × 每擊倍率 1\.68/);
});

test('four-step chain writes only serializable combat events and survives server retries',async()=>{
  const db=database(),user=db.records.get('users/u1');
  user.stats.totalScore=68;
  db.records.set(API.MANUALS+'/u1',{version:2,school:'body',
    books:{'body-dragon':{exp:1080}},equipped:['dragon-guard'],skillLevels:{}});
  const started=await API.start(db,'u1',{mode:'pve'},now);
  const room=db.records.get(API.ROOMS+'/'+started.id);
  room.width=12;room.height=9;room.blocks=[];
  Object.assign(room.actors[0],{x:4,y:4,stamina:10,atk:200});
  room.actors=[room.actors[0],lowBeast('front',5,4,3000),
    lowBeast('spare',10,8,3000)];
  const request={roomId:started.id,revision:started.revision,
    requestId:'fourstep-server-persist-01',type:'manual',skillId:'dragon-guard',x:5,y:4};
  const result=await API.command(db,'u1',request,now);
  const saved=db.records.get(API.ROOMS+'/'+started.id);
  assert.equal(saved.revision,result.revision);
  const casts=saved.events.filter(e=>e.type==='cast'&&e.skill==='dragon-guard');
  assert.equal(casts.length,4);
  assert.deepEqual(casts.map(e=>e.animation.step),[1,2,3,4]);
  assert(casts.every(e=>typeof e.animation.color==='string'&&e.animation.color.startsWith('#')));
  const scan=(object,path='state')=>{
    if(!object||typeof object!=='object')return;
    for(const [key,value]of Object.entries(object)){
      assert.notEqual(value,undefined,'unsavable undefined at '+path+'.'+key);
      if(typeof value==='number')assert(Number.isFinite(value),'bad number at '+path+'.'+key);
      scan(value,path+'.'+key);
    }
  };
  scan(saved);
  const duplicate=await API.command(db,'u1',request,now);
  assert.equal(duplicate.revision,result.revision);
  assert.equal(duplicate.actors[0].x,result.actors[0].x);
});


test('three account presets migrate, persist, validate and lock during battles',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'sword'});
  let state=await API.manualsState(db,'u1');
  assert.deepEqual(bookRecord(db).loadouts.map(p=>p.skillIds),[['wind-slash'],[],[]]);
  assert.deepEqual(state.weaponIds,['sword-wind',null]);
  state=await API.updateLoadout(db,'u1',{index:1,name:'練功配置',skillIds:['wind-slash']});
  assert.equal(bookRecord(db).loadouts[1].name,'練功配置');
  assert.deepEqual(state.equipped,['wind-slash']);
  await assert.rejects(API.updateLoadout(db,'u1',{index:2,skillIds:['rock-fist']}),/尚未解鎖/);
  state=await API.updateLoadout(db,'u1',{index:1,apply:true});
  assert.equal(bookRecord(db).activeLoadout,1);
  assert.equal(bookRecord(db).loadouts[1].name,'練功配置');
  assert.equal((await API.manualsState(db,'u1')).loadouts[0].name,'流風靈劍');
  const battle=await API.start(db,'u1',{mode:'pve'},now);
  await assert.rejects(API.updateLoadout(db,'u1',{index:0,apply:true}),/戰鬥進行中/);
  await assert.rejects(API.equipManualSkills(db,'u1',{skillIds:[]}),/戰鬥進行中/);
  await API.updateLoadout(db,'u1',{index:2,name:'備用'});
  await API.command(db,'u1',{roomId:battle.id,revision:battle.revision,requestId:'leave-preset-test-001',type:'leave'},now);
  state=await API.updateLoadout(db,'u1',{index:2,apply:true});
  assert.deepEqual(bookRecord(db).equipped,[]);
  assert.deepEqual(state.weaponIds,['sword-wind',null]);
  assert.deepEqual(bookRecord(db).loadouts[0].skillIds,['wind-slash']);
});

test('PvP pairing and active matches block switching for both participants',async()=>{
  const db=database();
  await API.chooseSchool(db,'u1',{school:'sword'});
  await API.chooseSchool(db,'u2',{school:'body'});
  const time=Date.now(),waiting=await API.start(db,'u1',{mode:'pvp'},time);
  await assert.rejects(API.updateLoadout(db,'u1',{index:1,apply:true}),/戰鬥進行中/);
  const joined=await API.start(db,'u2',{mode:'pvp',code:waiting.id.replace('arena-','')},time+1);
  assert.equal(joined.status,'active');
  await assert.rejects(API.updateLoadout(db,'u1',{index:1,apply:true}),/戰鬥進行中/);
  await assert.rejects(API.updateLoadout(db,'u2',{index:1,apply:true}),/戰鬥進行中/);
});

test('manual training UI omits redundant preset instructions and power calculation disclosure',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/manual-training-page.js'),'utf8');
  assert.doesNotMatch(source,/選擇配置後，在下方裝備或卸下已解鎖的技能/);
  assert.doesNotMatch(source,/manual-power-details|查看戰棋戰力計算/);
  const loadout=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/manual-loadout-view.js'),'utf8');
  assert.match(source,/renderManualLoadout\(current/);
  assert.match(loadout,/manual-weapon-grid/);
  assert.match(loadout,/data-manual-pick-slot/);
  assert.doesNotMatch(source,/manual-power-summary/);
});

test('manual realm tiers are explicit and independent of original skill/possession requirements',()=>{
  const tiers=Object.fromEntries(Catalog.BOOKS.map(book=>[book.id,book.tierRealm]));
  assert.deepEqual(tiers,{
    'sword-wind':'煉氣','sword-flight':'築基','sword-sky':'金丹',
    'body-rock':'煉氣','body-dragon':'金丹','body-tiger':'築基',
    ...(Catalog.RELEASE_NEW_WEAPONS?{'sword-prism':'煉氣','body-bell':'煉氣','sword-weave':'築基','body-mirror':'築基','sword-time':'金丹','body-gravity':'金丹'}:{})
  });
  assert(Catalog.BY_BOOK['sword-sky'].skills.every(skill=>!Object.hasOwn(skill,'realmRequired')));
  const publicBook=Catalog.publicState({books:{'sword-sky':{exp:0}}}).library[0];
  assert.equal(publicBook.tierRealm,'金丹');
  assert.equal(publicBook.skills[0].unlocked,true);
});

test('every owned manual level grants exactly one attack; no unowned or double-counted bonus',()=>{
  const record={books:{
    'sword-wind':{exp:0},
    'body-rock':{exp:Catalog.totalExpForLevel(7)},
    'sword-sky':{exp:Catalog.totalExpForLevel(20)},
    unknown:{exp:99999}
  }};
  assert.equal(Catalog.manualAttackBonus(record),28);
  assert.equal(Catalog.manualAttackBonus(record),28,'read-only recomputation is idempotent');
  assert.equal(Catalog.publicState(record).attackBonus,28);
  assert.equal(Catalog.manualAttackBonus(null),0);
  const raw=JSON.stringify(record);
  Catalog.manualAttackBonus(record);
  assert.equal(JSON.stringify(record),raw);
});

test('server adds the manuscript bonus to actual battle attack and keeps existing enemy scaling',async()=>{
  const db=database(),user=db.records.get('users/u1');
  await API.chooseSchool(db,'u1',{school:'sword'});
  const record=bookRecord(db);
  record.books['sword-wind'].exp=Catalog.totalExpForLevel(10);
  record.books['sword-sky']={exp:Catalog.totalExpForLevel(20)};
  const snapshot=await API.manualsState(db,'u1');
  assert.equal(snapshot.attackBonus,30);
  assert.equal(snapshot.library.find(b=>b.id==='sword-sky').tierRealm,'金丹');
  const actor=API.playerActor(user,'u1',{}, {},record);
  const baseline=API.playerActor(user,'u1',{}, {},null);
  assert.equal(actor.atk-baseline.atk,30);
  assert.equal(actor.baseAtk-baseline.baseAtk,30);
  assert.equal(actor.enemyScaleAttack,baseline.enemyScaleAttack);
  assert.equal(snapshot.battleAttack,actor.atk);
  const started=await API.start(db,'u1',{mode:'pve'},now);
  assert.equal(started.actors[0].atk,actor.atk,
    'actual PvE actor must include all owned-manual levels');
  assert.equal(user.stats.attack,db.records.get('users/u1').stats.attack,
    'raw player attack is not modified');
});

test('gold upgrades stop at Lv10, but PvE mastery XP still reaches Lv20',async()=>{
  const db=database(),user=db.records.get('users/u1');
  await API.chooseSchool(db,'u1',{school:'sword'});
  const record=bookRecord(db);
  record.books['sword-wind'].exp=Catalog.totalExpForLevel(9);
  user.stats.gold=5000;
  let initial=await API.manualsState(db,'u1');
  assert.equal(initial.library[0].level,9);
  assert.deepEqual(initial.library[0].upgrade,{targetLevel:10,targetExp:1080,gold:400});
  const purchased=await API.upgradeManual(db,'u1',{
    bookId:'sword-wind',targetLevel:10,expectedGold:400
  });
  assert.equal(purchased.library[0].level,10);
  assert.equal(purchased.library[0].upgrade,null);
  assert.equal(purchased.gold,4600);
  // Reject direct/faked requests regardless of the user's gold balance.
  for(const targetLevel of [11,14,20,21]){
    await assert.rejects(API.upgradeManual(db,'u1',{
      bookId:'sword-wind',targetLevel,expectedGold:0
    }),/Lv. 10 之後只能透過 PvE/);
  }
  assert.equal(db.records.get('users/u1').stats.gold,4600);
  assert.equal(bookRecord(db).books['sword-wind'].exp,1080);
  // The existing combat reward route writes authoritative EXP. No currency
  // quote is available from Lv10 onward, including Lv19->20.
  for(const level of [11,14,19,20]){
    bookRecord(db).books['sword-wind'].exp=Catalog.totalExpForLevel(level);
    initial=await API.manualsState(db,'u1');
    assert.equal(initial.library[0].level,level);
    assert.equal(initial.library[0].upgrade,null);
    assert.equal(initial.attackBonus,level);
    assert.equal(initial.gold,4600);
  }
  assert.equal(bookRecord(db).books['sword-wind'].exp,4180);
});

test('weapon collection API uses equipped, level, then realm priority and re-sorts after unequip',async()=>{
  const db=database();
  const levels={'sword-wind':16,'sword-flight':10,'sword-sky':13,'body-rock':10,'body-dragon':18,'body-tiger':10};
  const books=Object.fromEntries(Object.entries(levels).map(([id,level])=>[id,{exp:Catalog.totalExpForLevel(level)}]));
  db.records.set(API.MANUALS+'/u1',{version:3,books,weaponIds:['body-rock','body-dragon']});
  const state=await API.manualsState(db,'u1');
  assert.deepEqual(state.library.map(book=>book.id),['body-dragon','body-rock','sword-wind','sword-sky','sword-flight','body-tiger']);
  const next=await API.updateLoadout(db,'u1',{index:0,weaponId:null});
  assert.deepEqual(next.library.map(book=>book.id),['body-dragon','sword-wind','sword-sky','sword-flight','body-tiger','body-rock']);
  assert.deepEqual(Catalog.sortedOwnedWeapons(next.library,next.weaponIds).map(book=>book.id),next.library.map(book=>book.id));
});

test('admin release gift grants only missing new weapons once, preserving old weapons and existing refinement',async()=>{
  const db=database();
  await API.chooseSchool(db,'u1',{school:'sword'});
  db.records.get('users/u1').isAdmin=true;
  db.records.get('users/u3').isAdmin='true'; // non-boolean is not an authorized role
  const original=bookRecord(db);
  original.books['sword-wind'].exp=280;
  if(Catalog.RELEASE_NEW_WEAPONS){
    original.books['sword-prism']={exp:1080,tierRealm:'煉氣',copies:{'煉氣':3},refinement:2};
    original.skillLevels['prism-slash']=3;
  }
  const [a,b]=await Promise.all([API.manualsState(db,'u1'),API.manualsState(db,'u1')]);
  const expected=Catalog.RELEASE_NEW_WEAPONS?7:1;
  assert.equal(a.library.length,expected);assert.deepEqual(a,b);
  assert.equal(a.gold,0);assert.deepEqual(a.weaponIds,['sword-wind',null]);
  assert.equal(a.library.find(book=>book.id==='sword-wind').exp,280);
  if(Catalog.RELEASE_NEW_WEAPONS){
    for(const book of Catalog.DEVELOPMENT_BOOKS){
      const row=a.library.find(item=>item.id===book.id);
      assert.ok(row,book.id);
      if(book.id==='sword-prism'){
        assert.equal(row.exp,1080);assert.equal(row.refinement,2);assert.equal(row.skills[0].level,3);
      }else{
        assert.equal(row.exp,0);assert.equal(row.level,1);assert.equal(row.refinement,0);
        assert.equal(Object.values(row.weaponCopies).reduce((n,v)=>n+v,0),1);
      }
    }
  }
  const saved=structuredClone(bookRecord(db));
  assert.deepEqual(await API.manualsState(db,'u1'),a);
  assert.deepEqual(bookRecord(db),saved);
  assert.equal((await API.manualsState(db,'u2')).library.length,0);
  assert.equal((await API.manualsState(db,'u3')).library.length,0);
  assert.equal(db.records.has(API.MANUALS+'/u2'),false);
  assert.equal(db.records.has(API.MANUALS+'/u3'),false);
});
test('admin gift can initialize an empty inventory without choosing a school',async()=>{
  const db=database();db.records.get('users/u2').isAdmin=true;
  const state=await API.manualsState(db,'u2');
  assert.equal(state.library.length,Catalog.RELEASE_NEW_WEAPONS?6:0);
  assert.equal(state.school,null);assert.deepEqual(state.weaponIds,[null,null]);
  assert.equal(state.starterClaimed,false);
});
test('admin gift rechecks privilege in transaction and does not grant after demotion',async()=>{
  if(!Catalog.RELEASE_NEW_WEAPONS)return;
  const db=database();db.records.get('users/u1').isAdmin=true;
  const transaction=db.runTransaction.bind(db);
  db.runTransaction=fn=>{db.records.get('users/u1').isAdmin=false;return transaction(fn);};
  const state=await API.manualsState(db,'u1');
  assert.equal(state.library.length,0);
  assert.equal(bookRecord(db),undefined);
});


test('shared weapon kill EXP preserves full source, half companions, and old thresholds',()=>{
  assert.deepEqual(Catalog.killExpAwards(5,['sword-wind','body-rock'],'sword-wind'),{'sword-wind':35,'body-rock':17});
  assert.deepEqual(Catalog.killExpAwards(5,['body-rock','body-rock',null,'invalid'],null),{'body-rock':17});
  assert.deepEqual(Catalog.killExpAwards(1,[],null),{});
  assert.deepEqual(Catalog.killExpAwards(1,['body-rock'],'sword-flight'),{'body-rock':10,'sword-flight':20});
  assert.equal(Catalog.totalExpForLevel(5),280);
  assert.equal(Catalog.totalExpForLevel(10),1080);
  assert.equal(Catalog.totalExpForLevel(20),4180);
  assert.equal(Catalog.upgradeQuote(0).gold,80);
});

test('mixed realm AoE rewards each equipped weapon per defeated beast, not per hit',()=>{
  const s=R.create({id:'arena-0123456789abcdef',mode:'pve',players:[{uid:'u1',atk:200,maxHp:1000,
    manualWeaponMode:true,manualWeaponIds:['sword-wind','body-rock'],manualSkills:['wind-slash','rock-fist']}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
  s.actors=[s.actors[0],lowBeast('low',2,3,80,1),lowBeast('mid',3,3,80,5),lowBeast('high',4,3,80,20),lowBeast('spare',6,6,1200,20)];
  const after=R.apply(s,'u1',{type:'manual',skillId:'wind-slash',x:2,y:3},now);
  assert.deepEqual(after.manualExp.u1,{'sword-wind':140,'body-rock':69});
  assert.equal(after.events.filter(e=>e.type==='manual-mastery').length,6);
});

test('non-weapon lethal damage credits only current equipment; empty slots earn nothing',()=>{
  function run(ids){
    const s=R.create({id:'arena-0123456789abcdef',mode:'pve',players:[{uid:'u1',atk:200,maxHp:1000,manualWeaponMode:true,manualWeaponIds:ids,manualSkills:[]}],now});
    s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
    s.actors=[s.actors[0],lowBeast('low',2,3,1)];
    return R.apply(s,'u1',{type:'attack',x:2,y:3},now).manualExp;
  }
  assert.deepEqual(run(['sword-wind','body-rock']).u1,{'sword-wind':10,'body-rock':10});
  assert.equal(run([null,null]),undefined);
});


test('trial clear awards both continuously worn weapons, even without using the second',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'body'});
  bookRecord(db).books['sword-wind']={exp:0};
  const start=await API.start(db,'u1',{mode:'pve'},now);
  // Before any action, adding the second weapon is unrestricted.
  await API.updateLoadout(db,'u1',{index:1,weaponId:'sword-wind'});
  const raw=db.records.get(API.ROOMS+'/'+start.id);
  raw.blocks=[];Object.assign(raw.actors[0],{x:1,y:3,stamina:10,answered:1,correct:1});
  raw.actors=[raw.actors[0],lowBeast('last',2,3,1)];
  const req={roomId:start.id,revision:raw.revision,requestId:'dual-clear-mastery-01',type:'manual',skillId:'rock-fist',x:2,y:3};
  const win=await API.command(db,'u1',req,now);
  assert.equal(win.status,'finished');
  assert.deepEqual(win.manualExp.u1,{'body-rock':60,'sword-wind':50});
  assert.deepEqual(win.manualClearExp.u1,{'body-rock':40,'sword-wind':40});
  assert.equal(bookRecord(db).books['body-rock'].exp,60);
  assert.equal(bookRecord(db).books['sword-wind'].exp,50);
  await API.command(db,'u1',req,now);
  assert.equal(bookRecord(db).books['body-rock'].exp,60);
  assert.equal(bookRecord(db).books['sword-wind'].exp,50);
});

test('trial clear excludes late swaps and re-equipped weapons but keeps kill sharing',async()=>{
  const db=database();await API.chooseSchool(db,'u1',{school:'body'});
  bookRecord(db).books['sword-wind']={exp:0};bookRecord(db).books['sword-flight']={exp:0};
  await API.updateLoadout(db,'u1',{index:1,weaponId:'sword-wind'});
  const start=await API.start(db,'u1',{mode:'pve'},now);
  let raw=db.records.get(API.ROOMS+'/'+start.id);
  raw.blocks=[];Object.assign(raw.actors[0],{x:1,y:3,stamina:2});
  raw.actors=[raw.actors[0],lowBeast('last',3,3,1)];
  const expected=await API.prepareQuestion(db,'u1',start.id,now);
  const q=await API.commitQuestion(db,'u1',expected,{q:'計算 2 加 3 的結果為何？',correct:'5',wrong:['1','2','3'],exp:'二加三等於五。'},now);
  await API.answer(db,'u1',{roomId:start.id,questionId:q.id,choice:db.records.get(API.ROOMS+'/'+start.id).pending.u1.answerIndex},now);
  await API.updateLoadout(db,'u1',{index:1,weaponId:'sword-flight'});
  await API.updateLoadout(db,'u1',{index:1,weaponId:'sword-wind'});
  raw=db.records.get(API.ROOMS+'/'+start.id);raw.actors[1].x=2;
  assert.deepEqual(raw.manualClearEligible.u1,['body-rock']);
  const win=await API.command(db,'u1',{roomId:start.id,revision:raw.revision,requestId:'late-swap-clear-01',type:'manual',skillId:'rock-fist',x:2,y:3},now);
  assert.equal(win.status,'finished');
  assert.deepEqual(win.manualExp.u1,{'body-rock':60,'sword-wind':10});
  assert.equal(bookRecord(db).books['sword-flight'].exp,0);
});

test('trial participation freezes empty slots, also tracks solo dungeons, and excludes PvP',()=>{
  const player={uid:'u1',manualWeaponMode:true,manualWeaponIds:[null,null],manualSkills:[]};
  const trial=R.create({id:'arena-test-clear',mode:'pve',players:[player],trial:{seed:'x',stage:5,layoutVersion:4},now});
  R.trackTrialWeapons(trial,trial.actors[0]);
  trial.actors[0].manualWeaponIds=['sword-wind','body-rock'];
  R.trackTrialWeapons(trial,trial.actors[0]);
  assert.deepEqual(trial.manualClearEligible.u1,[]);
  const dungeon={...trial,weaponDungeon:{id:'peak-stone'}};delete dungeon.manualClearEligible;
  R.trackTrialWeapons(dungeon,dungeon.actors[0]);assert.deepEqual(dungeon.manualClearEligible.u1,['sword-wind','body-rock']);
  const duel={...trial,mode:'pvp'};delete duel.manualClearEligible;
  R.trackTrialWeapons(duel,duel.actors[0]);assert.equal(duel.manualClearEligible,undefined);
});

test('v3 two-slot accounts persist the actual trial drop state and pity without losing mastery',async()=>{
  const db=database();
  await API.chooseSchool(db,'u1',{school:'body'});
  await API.updateLoadout(db,'u1',{index:0,weaponId:'body-rock'});
  const ref=API.MANUALS+'/u1';
  const record=db.records.get(ref);assert.equal(record.version,3);
  record.dropMisses=3;record.books['body-rock'].exp=40;
  const started=await API.start(db,'u1',{mode:'pve'},now);
  const raw=db.records.get(API.ROOMS+'/'+started.id);
  raw.blocks=[];Object.assign(raw.actors[0],{x:1,y:3,stamina:10,answered:1,correct:1});
  raw.actors=[raw.actors[0],lowBeast('last',2,3,1)];
  const req={roomId:started.id,revision:raw.revision,requestId:'growth-v3-drop-0001',type:'manual',skillId:'rock-fist',x:2,y:3};
  const settled=await API.command(db,'u1',req,now);
  const drop=settled.manualDrops?.u1;
  assert.ok(drop?.id&&drop.id!=='body-rock');
  const after=db.records.get(ref);assert.equal(after.version,3);
  assert.equal(after.books['body-rock'].exp,100);
  assert.equal(after.books[drop.id].exp,0);
  assert.equal(after.dropMisses,0);
  assert.deepEqual(after.weaponIds,['body-rock',null]);
  await API.command(db,'u1',req,now);
  assert.deepEqual(db.records.get(ref),after);
});
