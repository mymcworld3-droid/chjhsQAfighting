'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Growth = require('../public/cultivation/nascent-growth.js');
const Combo = require('../public/cultivation/combat-combo.js');
const Talents = require('../public/cultivation/soul-talents.js');
const { resolvePlayerAction } = require('../raid-authority.cjs');
const legacyRuleFighter = require('./helpers/legacy-fighter.cjs');
const read = path => fs.readFileSync(require('node:path').join(__dirname,'..',path),'utf8');
const clean = source => source.replace(/^import \{\} from .*;\n/gm,'').replace(/^export /gm,'');
function player(type='sword',levels={}) { return {uid:'h',stats:{totalScore:120,attack:200,maxHp:1000},cultivationTraining:{coreEnabled:true,equippedCore:{type,grade:1,createdAt:100}},nascentSoulGrowth:{version:1,branches:levels},materialSystem:{inventory:{[Growth.ITEM_ID]:1000}}}; }
function combat() {const context={window:{},QACombatCombo:Combo,QASoulTalents:Talents};vm.createContext(context);vm.runInContext(clean(read('public/cultivation/artifact-battle-effects.js')),context);vm.runInContext(clean(read('public/cultivation/battle-engine-v2.js'))+'\nthis.settle=settleBattleRound;',context);return context;}
function seedWithHits(chance,count) {for(let i=0;i<100000;i++){const room='chain-room-'+i;if(Combo.chain({damage:200,chance,seed:room+':1:h:artifact',remainingHp:2000}).length===count)return room;}throw Error('No combo seed');}
function fighters(extra={}){return {host:{uid:'h',totalScore:120,hp:3000,maxHp:3000,atk:200,answer:{correct:true,atMs:100},...extra},guest:{uid:'g',totalScore:120,hp:3000,maxHp:3000,atk:200,answer:{correct:false,atMs:200}}};}
test('four ordinary branches and five critical/combo branches replace prerequisite nodes',()=>{
 for(const type of ['ocean','taichu','pojing','xingchen','wugou','thunder','reverse'])assert.deepEqual(Growth.branches({type}).map(x=>x.id),['cultivation','attack','vitality','core']);
 for(const type of ['ningxin','sword']){assert.deepEqual(Growth.branches({type}).map(x=>x.id),['cultivation','attack','vitality','coreChance','coreDamage']);assert.equal(Growth.upgrade(player(type),'core').ok,false);assert.equal(Growth.upgrade(player(type),'coreDamage').ok,true);}
});
test('branch metadata names the real trait and reports grade-dependent bonuses',()=>{
 const expected={ocean:['蓄潮爆發',32,'%'],taichu:['吸血',50,'%'],pojing:['斬殺',60.8,'%'],
  xingchen:['三題蓄星',50,'%'],wugou:['真傷',72,''],thunder:['反傷',16,'%'],reverse:['低血增傷',28.8,'%']};
 for(const [type,[name,value,unit]] of Object.entries(expected)){
  const core={type,grade:1},branch=Growth.branches(core).at(-1);
  assert.equal(branch.name,name);assert.equal(branch.unit,unit);assert.equal(Growth.branchValue(core,'core',10),value);
  assert.equal(Growth.branchValue(core,'core',0),0);
 }
 for(const [type,rate,damage,maxDamage] of [['ningxin','爆擊率','爆擊傷害',25],['sword','連擊率','連擊傷害',15]]){
  const core={type,grade:1},branches=Growth.branches(core);
  assert.equal(branches[3].name,rate);assert.equal(branches[4].name,damage);
  assert.equal(Growth.branchValue(core,'coreChance',10),7.5);assert.equal(Growth.branchValue(core,'coreDamage',10),maxDamage);
  assert.equal(Growth.branchValue({...core,grade:9},'coreChance',10),5);
 }
 assert.equal(Growth.branchValue({type:'wugou',grade:2},'core',10),71);
 assert.equal(Growth.branchValue({type:'wugou',grade:9},'core',10),60);
});
test('trait previews agree with battle effects at every rank and grade',()=>{
 for(let grade=1;grade<=9;grade++)for(let level=0;level<=10;level++){
  for(const type of ['ocean','taichu','pojing','xingchen','wugou','thunder','reverse']){
   const core={type,grade},p=player(type,{core:level});p.cultivationTraining.equippedCore=core;
   const talent=Growth.bonuses(p,core).talent;
   const fighter={atk:600,hp:2000,maxHp:10000,nascentSoul:{talent}};
   const hit=Talents.attack(fighter,{hp:type==='ocean'?9000:2000,maxHp:10000},{streak:3});
   const value=Growth.branchValue(core,'core',level);
   if(type==='wugou')assert.equal(value,hit.trueDamage);
   else if(type==='thunder')assert.ok(Math.abs(Math.round(value)-Talents.reflection(fighter,100))<=1);
   else if(type==='xingchen')assert.ok(Math.abs(Math.round(value/100*600)-Talents.starfall(fighter,1))<=1,`${type} grade ${grade} rank ${level}`);
   else if(type==='taichu')assert.ok(Math.abs(value/100-Talents.leechRate(talent))<=.000500001,`${type} grade ${grade} rank ${level}`);
   else assert.ok(Math.abs(Math.round(value/100*600)-hit.normal)<=1,`${type} grade ${grade} rank ${level}`);
  }
  for(const type of ['ningxin','sword']){
   const core={type,grade},p=player(type,{coreChance:level,coreDamage:level}),b=Growth.bonuses(p,core);
   const rate=type==='sword'?b.comboChance:b.critChance,damage=type==='sword'?b.comboDamageBonus:b.critDamageBonus;
   assert.equal(Growth.branchValue(core,'coreChance',level),Math.round(rate*1000)/10);
   assert.equal(Growth.branchValue(core,'coreDamage',level),Math.round(damage*1000)/10);
  }
 }
});
test('max bonuses are total +5 cultivation +35 attack +250 HP and all ranks cap at ten',()=>{
 const p=player('ocean',{cultivation:99,attack:99,vitality:99,core:99}),b=Growth.bonuses(p,p.cultivationTraining.equippedCore);
 assert.equal(b.attackFlat,35);assert.equal(b.maxHpFlat,250);for(const source of ['solo','daily','cave','raid','battle'])assert.equal(Growth.cultivation(p,source),5);assert.equal(Growth.upgrade(p,'attack').ok,false);
});
test('upgrade subtracts each rising cost once; full branch costs 55 fragments and reset refunds exactly',()=>{
 const p=player();for(let n=1;n<=10;n++){const next=Growth.upgrade(p,'attack');assert.equal(next.cost,n);Growth.apply(p,next);}assert.equal(p.materialSystem.inventory[Growth.ITEM_ID],945);const refund=Growth.reset(p);assert.equal(refund.returned,55);Growth.apply(p,refund);assert.equal(Growth.reset(p).returned,0);assert.equal(p.materialSystem.inventory[Growth.ITEM_ID],1000);
});
test('legacy earned spirit including investments migrates once without preserving old bonuses',()=>{
 const p=player();delete p.nascentSoulGrowth;p.stats.nascentSoulSpirit=123;p.nascentSoulTree={version:4,paths:{sword:{nodes:{leftMain:10,rightMain:10}}}};
 const next=Growth.prepare(p);assert.equal(next.converted,123);assert.equal(next.fragments,1123);assert.equal(Growth.bonuses(p,p.cultivationTraining.equippedCore).attackFlat,0);Growth.apply(p,next);assert.equal(p.stats.nascentSoulSpirit,0);assert.equal(Growth.prepare(p).converted,0);assert.equal(Growth.prepare(p).fragments,1123);
});
test('pre-nascent realm, disabled core and insufficient fragments cannot activate or upgrade branches',()=>{
 const p=player('ocean',{attack:10});p.stats.totalScore=119;assert.equal(Growth.upgrade(p,'attack').ok,false);assert.equal(Growth.bonuses(p,p.cultivationTraining.equippedCore),null);p.stats.totalScore=120;p.cultivationTraining.coreEnabled=false;assert.equal(Growth.cultivation(p,'solo'),0);p.materialSystem.inventory[Growth.ITEM_ID]=0;assert.equal(Growth.upgrade(p,'core').ok,false);
});
test('critical and combo chance and damage grow independently and do not inherit old guaranteed pursuits',()=>{
 const p=player('sword',{coreChance:10,coreDamage:10}),b=Growth.bonuses(p,p.cultivationTraining.equippedCore);assert.ok(Math.abs(b.comboChance-.075)<1e-9);assert.equal(b.comboDamageBonus,.15);assert.equal(Talents.attack({atk:270,hp:1500,maxHp:1500,nascentSoul:b},{hp:5000,maxHp:5000}).followup,0);
 const q=player('ningxin',{coreChance:10,coreDamage:10}),c=Growth.bonuses(q,q.cultivationTraining.equippedCore);assert.ok(Math.abs(c.critChance-.075)<1e-9);assert.equal(c.critDamageBonus,.25);assert.equal(c.comboChance,0);
});
test('combo defaults to 30%, supports further combos, and excludes pursuit and counter events',()=>{
 assert.equal(Combo.stats({}).multiplier,.30);assert.deepEqual(Combo.chain({damage:200,chance:.5,remainingHp:1000,roll:i=>i<3?0:1}),[60,60,60]);
 for(const kind of ['counter','pursuit'])assert.deepEqual(Combo.chain({kind,damage:200,chance:.5,remainingHp:1000,roll:()=>0}),[]);
 assert.deepEqual(Combo.chain({damage:0,chance:.5,remainingHp:1000,roll:()=>0}),[]);
 assert.equal(Combo.chain({damage:200,chance:.5,remainingHp:100,roll:()=>0}).length,2);
});
test('equipment and soul combo stats stack while equipment chance retains its 10% cap',()=>{
 const result=Combo.stats({nascentSoul:{comboChance:.15,comboDamageBonus:.30}},[{type:'equip_combo_chance',value:.9},{type:'equip_combo_damage_percent',value:.1}]);assert.equal(result.chance,.25);assert.ok(Math.abs(result.multiplier-.70)<1e-9);
});
test('actual PvP persists every 30% combo as a separate replay-safe step',()=>{
 const r=combat(),roomId=seedWithHits(.1,2);const run=()=>r.settle({roomId,round:1,...fighters({artifactBattle:{effects:[{type:'equip_combo_chance',value:.1}]}}),resolveEquipmentHit:r.window.resolveArtifactBattleHit,resolveTalentDefense:r.window.resolveArtifactBattleDefense});const first=run(),second=run();const combos=first.steps.filter(x=>x.combo);assert.deepEqual(Array.from(combos,x=>x.damage),[60,60]);assert.equal(first.guestHp,2680);assert.equal(JSON.stringify(first),JSON.stringify(second));assert.ok(combos.every(x=>x.critical===false));
});
test('zero-damage Dao shield blocks combo and normal extra segments apply defense separately',()=>{
 const r=combat(),roomId=seedWithHits(.1,2),f=fighters({artifactBattle:{effects:[{type:'equip_combo_chance',value:.1}]}});f.guest.coreShield=true;f.guest.goldenCore={type:'ningxin',grade:6};const blocked=r.settle({roomId,round:1,...f,resolveEquipmentHit:r.window.resolveArtifactBattleHit,resolveGuardedFollowup:r.window.resolveArtifactGuardedFollowup,resolveTalentDefense:r.window.resolveArtifactBattleDefense});assert.equal(blocked.guestHp,3000);assert.equal(blocked.steps.filter(x=>x.combo).length,0);
 const g=fighters({artifactBattle:{effects:[{type:'equip_combo_chance',value:.1}]}});g.guest.artifactBattle={effects:[{type:'equip_damage_reduction_percent',value:.5}]};const reduced=r.settle({roomId,round:1,...g,resolveEquipmentHit:r.window.resolveArtifactBattleHit,resolveTalentDefense:r.window.resolveArtifactBattleDefense});assert.deepEqual(Array.from(reduced.steps.filter(x=>x.combo),x=>x.damage),[15,15]);assert.equal(reduced.guestHp,2870);
});
test('legacy raid rules record critical and combo metadata from explicit soul inputs',()=>{
 const p=player('sword',{attack:10,vitality:10,coreChance:10,coreDamage:10}),snapshot=legacyRuleFighter(p,'h');assert.equal(snapshot.atk,235);assert.equal(snapshot.maxHp,1450);assert.ok(Math.abs(snapshot.nascentSoul.comboChance-.075)<1e-9);
 snapshot.goldenCore=null;let result;for(let actionId=1;actionId<5000;actionId++){result=resolvePlayerAction(snapshot,{roomId:'raid-chain',actionId,correct:true,bossHp:10000,bossMaxHp:10000});if(result.comboHits.length>=2)break;}assert.ok(result.comboHits.length>=2);assert.ok(result.comboHits.every(n=>n===106));assert.equal(result.damage,235+106*result.comboHits.length);
});

function branchRuntime({fail=false,retry=false,changeCore=false,reset=false}={}) {
 const remote=player('ocean',{attack:2}),local=structuredClone(remote),writes=[],messages=[];let uid='h';
 const training=read('public/cultivation/cultivation-training-v4.js');const start=training.indexOf('  async function saveSoulBranch('),end=training.indexOf('  async function migrateSoulResources',start);
 const context={Growth,state:remote.cultivationTraining,soulBusy:false,busy:false,innateBusy:false,NASCENT_SOUL_THRESHOLD:120,getApp:()=>({}),getAuth:()=>({currentUser:{uid}}),getFirestore:()=>({}),doc:()=>({}),sameGoldenCore:(a,b)=>a?.type===b?.type&&a?.grade===b?.grade&&a?.createdAt===b?.createdAt,renderTrainingPage(){},toast:m=>messages.push(m),CustomEvent:class{},window:{getCurrentUserData:()=>local,dispatchEvent(){},openConfirm:async()=>true},
 runTransaction:async(_,worker)=>{let pending=[];const tx={get:async()=>({exists:()=>true,data:()=>structuredClone(remote)}),update:(_,patch)=>pending.push(patch)};if(retry){await worker(tx);pending=[];Growth.apply(remote,Growth.upgrade(remote,'attack'));}if(changeCore)remote.cultivationTraining.equippedCore={type:'sword',grade:1};const result=await worker(tx);if(fail)throw Error('offline');for(const patch of pending){writes.push(patch);for(const [key,value] of Object.entries(patch)){const path=key.split('.');let target=remote;for(const part of path.slice(0,-1))target=target[part]||={};target[path.at(-1)]=value;}}return result;}};
 vm.createContext(context);vm.runInContext(training.slice(start,end)+'\nthis.save=saveSoulBranch;',context);return {remote,local,writes,messages,context};
}
test('branch transactions retry against latest fragment balance, increment once and reject changed core',async()=>{
 const r=branchRuntime({retry:true});await Promise.all([r.context.save('attack'),r.context.save('attack')]);assert.equal(r.writes.length,1);assert.equal(r.remote.nascentSoulGrowth.branches.attack,4);assert.equal(r.remote.materialSystem.inventory[Growth.ITEM_ID],993);assert.equal(r.local.materialSystem.inventory[Growth.ITEM_ID],993);
 const changed=branchRuntime({changeCore:true});await changed.context.save('attack');assert.equal(changed.writes.length,0);assert.equal(changed.local.nascentSoulGrowth.branches.attack,2);assert.match(changed.messages[0],/金丹已變更/);
});
test('failed branch persistence leaves local fragments unchanged and reset refunds purchases atomically',async()=>{
 const failed=branchRuntime({fail:true});await failed.context.save('attack');assert.equal(failed.local.materialSystem.inventory[Growth.ITEM_ID],1000);assert.equal(failed.local.nascentSoulGrowth.branches.attack,2);assert.equal(failed.writes.length,0);
 const reset=branchRuntime();await reset.context.save(null,true);assert.equal(reset.remote.nascentSoulGrowth.branches.attack,0);assert.equal(reset.local.materialSystem.inventory[Growth.ITEM_ID],1003);assert.equal(reset.writes.length,1);
});
test('daily settlement no longer awards retired fragments or soul bonuses and cannot replay',async()=>{
 const {fakeDb}=require('./helpers/inventory-db.cjs');
 const {createService,SESSIONS,dayId}=require('../daily-meditation-api.cjs').__test;
 const Rules=require('../public/cultivation/daily-meditation-rules.js'),Gate=require('../realm-dungeon-gate.cjs');
 for(const [score,correct] of [[120,3],[120,2],[119,3]]){
  const remote=player('ocean',{cultivation:10});remote.uid='u1';remote.stats.totalScore=score;remote.stats.gold=0;
  const db=fakeDb(remote),date='2026-10-10';
  db.docs.set(SESSIONS+'/'+dayId('u1',date),{uid:'u1',date,index:2,questions:[{},{},{}],answers:Array.from({length:3},(_,i)=>({isCorrect:i<correct,activeMs:1000})),issuedAtMs:0});
  const service=createService({db,now:()=>Date.parse(date+'T04:00:00Z')});
  const beforeStats=structuredClone(remote.stats),beforeGrowth=structuredClone(remote.nascentSoulGrowth);
  const result=await service.finish('u1');
  const updated=db.docs.get('users/u1'),reward=Rules.meditationReward(score,1,correct,3);
  const projected=Gate.apply(beforeStats,score+reward.cultivation);
  assert.equal(updated.materialSystem.inventory[Growth.ITEM_ID],1000);
  assert.deepEqual(updated.nascentSoulGrowth,beforeGrowth);
  assert.equal(result.economy.growthState,undefined);
  assert.equal(result.record.lastResult.fragments,undefined);
  assert.equal(result.record.lastResult.soulCultivation,undefined);
  assert.equal(result.record.lastResult.cultivation,reward.cultivation);
  assert.equal(updated.stats.nascentSoulSpirit,beforeStats.nascentSoulSpirit);
  assert.equal(updated.stats.totalScore,projected.score);
  assert.deepEqual(updated.stats.realmDungeonGateV1,projected.state);
  assert.equal(updated.stats.gold,reward.gold);
  const before=structuredClone(db.docs.get('users/u1'));await service.finish('u1');assert.deepEqual(db.docs.get('users/u1'),before);
 }
});

test('legacy wugou rule inputs reach 72 true damage in PvP and raid settlement',()=>{
 for(const [grade,level,expected] of [[9,10,60],[1,10,72],[1,5,36],[1,0,0]]){
  const p=player('wugou',{core:level});p.cultivationTraining.equippedCore.grade=grade;
  const trusted=legacyRuleFighter(p,'h');
  assert.equal(Growth.branchValue(p.cultivationTraining.equippedCore,'core',level),expected);
  assert.equal(Talents.attack(trusted,{hp:1000,maxHp:1000}).trueDamage,expected);
  const f=fighters({...trusted,answer:{correct:true,atMs:100}});f.guest.coreShield=true;f.guest.goldenCore={type:'ningxin',grade:1};
  const r=combat();const battle=r.settle({roomId:'wugou-72',round:1,...f,soulTalents:Talents,resolveEquipmentHit:r.window.resolveArtifactBattleHit,resolveGuardedFollowup:r.window.resolveArtifactGuardedFollowup,resolveTalentDefense:r.window.resolveArtifactBattleDefense});
  assert.equal(battle.guestHp,3000-expected);
  const raid=resolvePlayerAction(trusted,{roomId:'wugou-72',actionId:1,correct:true,bossHp:10000,bossMaxHp:10000});
  assert.equal(raid.damage,200+expected);
 }
});


test('starfall caps at 50% per meteor and raid settles accumulated stars on a wrong third answer',()=>{
 for (let count=0;count<=3;count++) {
  const source=player('xingchen',{core:10});
  const member=legacyRuleFighter(source,'h',{items:[]});
  member.soulStarAnswerWindow=2;member.soulStarCorrectWindow=Math.min(2,count);
  const correct=count===3;
  const result=resolvePlayerAction(member,{roomId:'starfall-raid',actionId:3,correct,bossHp:10000,bossMaxHp:10000});
  assert.equal(Growth.branchValue(source.cultivationTraining.equippedCore,'core',10),50);
  assert.equal(result.starfallCount,count);
  assert.equal(result.starDamage,count*100);
  assert.equal(result.damage,count*100+(correct?200:0));
  assert.equal(result.member.soulStarAnswerWindow,0);
  assert.equal(result.member.soulStarCorrectWindow,0);
 }
 const api=read('raid-room-api.cjs');
 assert.match(api,/personalDamage = Math.max\(0, Math.round\(finite\(combat.damage\)\)\)/);
 const client=read('public/cultivation/raid-mode.js');
 assert.match(client,/\|\| state.lastPlayerAction.starfallCount > 0/);
});
