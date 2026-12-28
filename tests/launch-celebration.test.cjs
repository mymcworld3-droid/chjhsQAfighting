'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./helpers/d1-db.cjs');
const { database } = require('./helpers/tactical-db.cjs');
const R = require('../launch-celebration-rules.cjs');
const Store = require('../launch-celebration-store.cjs');
const Trial = require('../launch-celebration-trial.cjs');
const Manuals = require('../public/cultivation/manual-rules.js');
const Tactical = require('../tactical-combat-api.cjs').__test;
const Admin = require('../launch-celebration-api.cjs').__test;
const Browser = require('../d1-browser-api.cjs');

const env = { LAUNCH_CELEBRATION_ENABLED: '1', NODE_ENV: 'test' };
const draft = R.draft({ startDate: '2027-01-01' });
const { startAt, earnEnd, shopEnd } = draft;
const live = startAt + 1000;
const config = { ...draft, publishedAt: startAt - 1000 };
const user = { uid: 'u1', stats: { totalScore: 850, gold: 800, realmDungeonGateV1: { version: 2, manualPromotion: true, highestScore: 120 } } };
const equipped={books:{'sword-wind':{exp:Manuals.totalExpForLevel(10)}},weaponIds:['sword-wind',null]};
const battleUser={...user,stats:{...user.stats,attack:2000}};
const equip=async(db,player=battleUser)=>{await db.doc('users/u1').set(player);await db.doc('tacticalManuals/u1').set(equipped);};
async function clearRun(db,run,now){
  // The high-attack test character is explicitly equipped; no simulated
  // victory or fabricated receipt. Cast the actual unlocked long-line skill.
  for(let attempt=0;attempt<12&&run.status==='active';attempt++){
    const lord=run.actors.find(a=>a.boss);
    run=(await state(db,'trial-action',{runId:run.id,revision:run.revision,type:'manual',skillId:'wind-thousand',x:lord.x,y:lord.y+1},now)).run;
    if(run.status==='active')run=(await state(db,'trial-action',{runId:run.id,revision:run.revision,type:'end'},now)).run;
  }
  assert.equal(run.won,true);return run;
}
const started = async db => {
  await Store.configRef(db).set(config);
  await db.collection('users').doc('u1').set(user);
};
const status = (db, now = live) => Store.transact(db,'u1','status',{},now,env);
const state = (db, action, input, now = live) => Store.transact(db,'u1',action,input,now,env);
const credit = (db, now, question, receipt, meditation) => db.runTransaction(async tx => {
  const write = await Store.prepareActivity(tx, db, 'u1', { now, question, receipt, meditation, env });
  return write();
});

test('drafts preserve shop prices and the increased 670-seal supply and use Taipei midnight for all boundaries', () => {
  assert.equal(R.totalProduced(draft.rules),670);
  assert.equal(R.totalPrice(draft.rules),570);
  assert.equal(new Date(startAt).toISOString(),'2026-12-31T16:00:00.000Z');
  assert.equal(R.phase(draft,live),'inactive');
  assert.equal(R.phase(config,startAt-1),'inactive');
  assert.equal(R.phase(config,startAt),'earning');
  assert.equal(R.phase(config,earnEnd-1),'earning');
  assert.equal(R.phase(config,earnEnd),'exchange');
  assert.equal(R.phase(config,shopEnd),'ended');
  assert.throws(()=>R.draft({startDate:'2027-02-30'}),/日期/);
  assert.throws(()=>R.draft({startDate:'2027-01-01',rules:{...R.DEFAULT,login:21}}),/670/);
});

test('admin preview is available before publication and keeps purchases, trials and sample balances out of player data', async () => {
  const { db }=setup();
  const disabled = { LAUNCH_CELEBRATION_ENABLED:'0', NODE_ENV:'test' };
  await db.doc('users/u1').set({...user,isAdmin:false});
  const admin = input => Admin.administration(db,'u1',input,live,disabled);
  await assert.rejects(admin({action:'preview',phase:'earning'}),{status:403});
  await assert.rejects(admin({action:'preview-trial',stage:2,permanent:false,commands:[]}),{status:403});
  await equip(db,{...battleUser,isAdmin:true});
  const clean = (await admin({action:'preview',phase:'earning'})).preview;
  assert.equal(clean.balance,670);
  assert.equal(clean.products.length,R.PRODUCTS.length);
  assert.equal(clean.trials.length,3);
  assert.equal(clean.tasks.length,6);
  assert.ok(clean.products.every(item=>item.eligible&&item.bought===0));
  await Store.configRef(db).set(draft);
  const exchange = (await admin({action:'preview',phase:'exchange'})).preview;
  assert.equal(exchange.shopEnd,shopEnd);
  assert.equal(exchange.phase,'exchange');
  assert.equal((await admin({action:'preview',phase:'ended'})).preview.permanentUnlocked,true);
  await assert.rejects(admin({action:'preview-trial',stage:0,permanent:true,commands:[]}),{status:400});
  await assert.rejects(admin({action:'preview-trial',stage:2,permanent:false,commands:Array(97).fill({type:'end'})}),{status:400});
  const result = await admin({action:'preview-trial',stage:0,permanent:false,
    commands:[{type:'manual',skillId:'wind-thousand',x:4,y:2}]});
  assert.equal(result.run.won,true);
  assert.equal(result.run.actors.length,3);
  assert.equal((await Store.transact(db,'u1','status',{},live,disabled)).phase,'inactive');
  assert.equal((await admin({action:'overview'})).config.publishedAt,null);
  assert.equal((await Store.playerRef(db,'u1').get()).exists,false);
  assert.deepEqual((await db.doc('tacticalManuals/u1').get()).data(),equipped);
  assert.equal((await Store.auditRef(db).get()).exists,false);
  assert.equal((await Store.shardRef(db,0).get()).exists,false);
});

test('D1 retains authoritative earning evidence, deduplicates repeated submissions and caps community contribution per day', async () => {
  const { db }=setup();
  await started(db);
  const intro=await status(db);
  // Automatically attained realm also grants the authoritative path milestone reward.
  assert.equal(intro.balance,70);
  await Promise.all([
    credit(db,live,'第一題','proof-1'),
    credit(db,live,'第一題','proof-2')
  ]);
  for (let index=0;index<24;index++) await credit(db,live,'作答 '+index,'attempt-'+index);
  await credit(db,live,null,null,true);
  await credit(db,live,null,null,true);
  const daily=await status(db);
  assert.equal(daily.today,20);
  assert.equal(daily.contribution,20);
  assert.equal(daily.global,20);
  assert.equal(daily.meditation,1);
  assert.equal(daily.balance,110);
  await credit(db,live+R.DAY,'第二題','proof-1');
  const tomorrow=await status(db, live+R.DAY);
  assert.equal(tomorrow.today,0);
  assert.equal(tomorrow.login,2);
  await credit(db,earnEnd,'收官後','late-answer');
  const exchange=await status(db,earnEnd);
  assert.equal(exchange.global,20);
  assert.equal(exchange.login,2);
  assert.equal((await status(db,shopEnd)).balance,0);
});

test('all activities allow every item to be redeemed once at its configured quantity', async () => {
  const { db }=setup();
  await started(db);
  await equip(db);
  await db.collection('tacticalBattlePlayers').doc('u1').set({trial:{stage:2,best:1},weaponDungeonV1:{clears:[1,0,0,0,0,0]}});
  const { PATH }=require('../public/cultivation/quest-rules.js');
  await db.collection('questStates').doc('u1').set({pathClaimed:PATH.slice(0,3).map(q=>q.id)});
  for (let day=0;day<14;day++) {
    const now=live+day*R.DAY;
    await status(db,now);
    for (let question=0;question<10;question++) await credit(db,now,`題組 ${day} · ${question}`,`verified-${day}-${question}`);
    if (day<4) await credit(db,now,null,null,true);
  }
  for (let stage=0;stage<3;stage++) {
    const opened=await state(db,'trial-start',{stage},earnEnd-1000);
    assert.equal(opened.run.actors.length,3);
    assert.deepEqual(opened.run.weapons.map(w=>w.id),['sword-wind']);
    const run=await clearRun(db,opened.run,earnEnd-1000);
    await assert.rejects(state(db,'trial-action',{runId:run.id,revision:run.revision,type:'end'},earnEnd-1000),/已結束/);
  }
  const beforeRepeat=await status(db,earnEnd-1000);
  await clearRun(db,(await state(db,'trial-start',{stage:2},earnEnd-1000)).run,earnEnd-1000);
  assert.equal((await status(db,earnEnd-1000)).earned,beforeRepeat.earned,'repeat clear grants nothing');
  const current=await status(db,earnEnd-1);
  assert.equal(current.earned,620);
  // Add the already-verified contributions of the other participating players.
  const other=Array.from({length:Store.SHARDS},(_,i)=>Store.shardRef(db,i));
  for (const ref of other){const snap=await ref.get();if(!snap.exists){await ref.set({eventId:R.ID,answers:7860,participants:35});break;}}
  const full=await status(db,earnEnd);
  assert.equal(full.global,8000);
  assert.equal(full.balance,670);
  for (const product of full.products) {
    for (let i=0;i<product.limit;i++) {
      const requestId='redemption-'+product.id+'-'+i;
      const result=await state(db,'redeem',{id:product.id,requestId},earnEnd);
      assert.equal(result.redeemed.price,product.price);
      if (product.id===R.WEAPON_ID) {
        const replay=await state(db,'redeem',{id:product.id,requestId},earnEnd);
        assert.equal(replay.redeemed.replayed,true);
        assert.equal(replay.balance,result.balance);
        await assert.rejects(state(db,'redeem',{id:'spirit-stones',requestId},earnEnd),/已用於/);
      }
    }
  }
  const depleted=await status(db,shopEnd-1);
  assert.equal(depleted.balance,100);
  assert.equal(depleted.earned,670);
  assert.equal(depleted.spent,570);
  assert.equal((await db.doc('users/u1').get()).data().stats.gold,3800);
  const manual=(await db.doc('tacticalManuals/u1').get()).data();
  assert.equal(Manuals.refinementFor(manual.books[R.WEAPON_ID]),0);
  assert.ok(manual.books[R.WEAPON_ID].launchFirstForgeAt);
  await assert.rejects(state(db,'appearance',{slot:'bow',id:R.SKINS.sword},shopEnd),/尚未收藏/);
  assert.equal((await state(db,'appearance',{slot:'frame',id:R.FRAME},shopEnd)).selected.frame,R.FRAME);
  await db.doc('users/admin').set({uid:'admin',isAdmin:true});
  const audit=await Admin.administration(db,'admin',{action:'overview'},shopEnd,env);
  assert.equal(audit.totals.earned,670);
  assert.equal(audit.totals.spent,570);
  assert.equal(audit.totals.purchases['weapon-dungeon-ticket'],10);
  await assert.rejects(state(db,'redeem',{id:R.WEAPON_ID,requestId:'too-late-redemption'},shopEnd),/已關閉/);
});

test('weapon can be collected below 化神 while both legacy and modern equipment reject derived score claims', async () => {
  const raw={books:{[R.WEAPON_ID]:{exp:0,launchFirstForgeAt:live}},weaponIds:[R.WEAPON_ID,null]};
  const db=database();
  db.records.set('tacticalManuals/u1',raw);
  db.records.get('users/u1').stats.totalScore=999;
  const before=await Tactical.manualsState(db,'u1'), book=before.library.find(row=>row.id===R.WEAPON_ID);
  assert.ok(book.firstForge);
  assert.equal(book.realmReady,false);
  assert.deepEqual(before.weaponIds,[null,null]);
  await assert.rejects(Tactical.updateLoadout(db,'u1',{index:0,weaponId:R.WEAPON_ID}),/正式晉升化神/);
  await assert.rejects(Tactical.upgradeManual(db,'u1',{bookId:R.WEAPON_ID,targetLevel:2,expectedGold:80}),/正式晉升化神/);
  const skill=Manuals.LAUNCH_WEAPON.skills[0];
  db.records.set('tacticalManuals/u1',{books:raw.books});
  await assert.rejects(Tactical.equipManualSkills(db,'u1',{skillIds:[skill.id]}),/尚未解鎖/);
  assert.equal(Manuals.launchRealmScore({totalScore:999,realmDungeonGateV1:{version:1,highestScore:28}}),80);
  db.records.get('users/u1').stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:240};
  const equipped=await Tactical.updateLoadout(db,'u1',{index:0,weaponId:R.WEAPON_ID});
  assert.deepEqual(equipped.equipmentStats.items,[{id:R.WEAPON_ID,attack:220,maxHp:100,refinement:0}]);
  assert.deepEqual(Manuals.weaponStats(R.WEAPON_ID,5),{attack:275,maxHp:125});
});

test('trial uses equipped skills, two opponents and the matching dungeon tier',()=>{
  const run=Trial.start('run','u1',0,live,false,user,equipped);
  const D=require('../public/cultivation/weapon-dungeon-rules.js');
  for(const [stage,difficulty,realm] of [[0,0,'築基'],[1,1,'金丹'],[2,3,'化神']]){
    const {combat}=stage===0?run:Trial.start('tier-'+stage,'u1',stage,live,false,user,equipped);
    const lord=combat.actors[1];
    const baseline=D.layout('fixture',difficulty,D.ID).enemies.find(e=>e.weaponDungeonLord);
    assert.equal(combat.actors.length,3,realm);
    assert.equal(combat.weaponDungeon.realm,realm);
    assert.equal(lord.maxHp,Math.round(200*baseline.hpFactor),realm);
    assert.equal(lord.atk,Math.round(200*baseline.attackFactor),realm);
  }
  const [hero,,spirit]=run.combat.actors;
  assert.equal(spirit.boss,undefined);assert.equal(spirit.hp,spirit.maxHp);
  assert.deepEqual(hero.manualWeaponIds,['sword-wind',null]);assert.equal(hero.atk,300);
  assert.throws(()=>Trial.start('empty','u1',0,live,false,user,null),/裝備/);
  assert.throws(()=>Trial.act(run,'u1',{type:'manual',skillId:'qingyun-open-sky',x:4,y:2,revision:0},live),/尚未裝備/);
  const level1={...equipped,books:{'sword-wind':{exp:0}}};
  assert.deepEqual(Trial.view(Trial.start('lv1','u1',0,live,false,user,level1)).skills.map(s=>s.id),['wind-slash']);
  run.combat.blocks.push({x:4,y:6});
  assert.throws(()=>Trial.act(run,'u1',{type:'manual',skillId:'wind-thousand',x:4,y:2,revision:0},live),/石障|視線/);
  assert.throws(()=>Trial.act(run,'u1',{type:'move',x:4,y:6,revision:1},live),/已更新/);
});
test('legacy configuration receives extra trial rewards without rewriting prices',()=>{
 const legacy={...draft,version:1,rules:{...R.DEFAULT,trials:[10,15,25]}};
 const next=R.effectiveConfig(legacy);
 assert.deepEqual(next.rules.trials,[40,50,60]);assert.equal(R.totalPrice(next.rules),570);
 assert.equal(R.totalProduced(next.rules),670);assert.deepEqual(R.effectiveConfig(next),next);
});

test('published shops expose current skin names under their existing product IDs',async()=>{
  const { db }=setup();
  const oldNames=['青雲・流光','青雲・鎮岳','青雲・逐星'];
  const products=config.rules.products.map(item=>item.category==='skin'?{
    ...item,name:oldNames[Object.values(R.SKINS).indexOf(item.id)]
  }:item);
  await Store.configRef(db).set({...config,rules:{...config.rules,products}});
  await db.doc('users/u1').set(user);
  const result=await status(db);
  assert.deepEqual(result.products.filter(item=>item.category==='skin').map(({id,name,price})=>[id,name,price]),[
    [R.SKINS.sword,'青雲・流風',50],[R.SKINS.totem,'青雲・玄嶽',50],[R.SKINS.bow,'青雲・牽星',50]
  ]);
  const saved=(await Store.configRef(db).get()).data().rules.products;
  assert.deepEqual(saved,products);
});

test('admin draft locks on publication and browser access cannot read or mutate celebration records', async () => {
  const { db }=setup();
  await db.doc('users/admin').set({uid:'admin',isAdmin:true});
  await db.doc('users/u1').set(user);
  await assert.rejects(Admin.administration(db,'u1',{action:'overview'},startAt-1000,env),/管理員權限/);
  await Admin.administration(db,'admin',{action:'draft',startDate:draft.startDate},startAt-1000,env);
  await assert.rejects(Admin.administration(db,'admin',{action:'tester',uid:'u1',evidence:'testing-room'},startAt-999,env),/缺少/);
  await db.doc('tacticalBattleRooms/testing-room').set({createdAtMs:startAt-60000,actors:[{uid:'u1',actions:2}]});
  await Admin.administration(db,'admin',{action:'tester',uid:'u1',evidence:'testing-room'},startAt-998,env);
  await assert.rejects(Admin.administration(db,'admin',{action:'publish'},startAt-990,{}),/尚未啟用/);
  await Admin.administration(db,'admin',{action:'publish'},startAt-100,env);
  await assert.rejects(Admin.administration(db,'admin',{action:'draft',startDate:draft.startDate},startAt-99,env),/鎖定/);
  assert.ok((await status(db)).collection[R.TESTER]);
  assert.equal(Browser.mayRead({role:'A',path:'launchCelebrationPlayers/u1',uid:'u1',admin:true}),false);
  assert.throws(()=>Browser.authorizeWrite({role:'A',path:'launchCelebrationPlayers/u1',context:{uid:'u1',admin:true}}),/無權/);
});

test('permanent ancestral hall grants a first weapon and every fifth verified clear refines it', async () => {
  const { db }=setup();
  await started(db);
  await assert.rejects(state(db,'trial-start',{},shopEnd),/尚未向你開放/);
  await equip(db,{...battleUser,stats:{...battleUser.stats,realmDungeonGateV1:{manualPromotion:true,highestScore:240}}});
  for (let count=1;count<=5;count++) {
    const current=await state(db,'trial-start',{},shopEnd+count*1000);
    assert.equal(current.run.permanent,true);
    await clearRun(db,current.run,shopEnd+count*1000);
    const book=(await db.doc('tacticalManuals/u1').get()).data().books[R.WEAPON_ID];
    assert.equal(Manuals.refinementFor(book),Number(count===5));
    assert.equal(book.launchFirstForgeAt,undefined);
  }
  const result=await status(db,shopEnd+10000);
  assert.equal(result.earned,0);
  assert.equal(result.permanentWins,5);
});

test('published celebration denies administrator reward writes, progress and live trial even when endpoints are called directly', async () => {
  const { db }=setup();
  await started(db);
  await equip(db,{...battleUser,isAdmin:true});
  assert.equal((await status(db)).phase,'admin-preview');
  assert.equal(await credit(db,live,'admin answer','admin-proof'),false);
  assert.equal(await credit(db,live,null,null,true),false);
  await db.runTransaction(async tx=>{
    const apply=await Store.prepareMilestones(tx,db,'u1',live,{user:{...user,isAdmin:true}});
    apply({});
  });
  for (const [action,input] of [['redeem',{id:R.WEAPON_ID,requestId:'admin-redemption-01'}],['trial-start',{stage:0}],['trial-action',{}]])
    await assert.rejects(state(db,action,input),{status:403});
  const practice=await Admin.administration(db,'u1',{action:'preview-trial',stage:0,permanent:false,commands:[{type:'manual',skillId:'wind-thousand',x:4,y:2}]},live,env);
  assert.equal(practice.run.won,true);
  assert.equal((await Store.playerRef(db,'u1').get()).exists,false);
  assert.deepEqual((await db.doc('tacticalManuals/u1').get()).data(),equipped);
  assert.equal((await db.doc('users/u1').get()).data().stats.gold,user.stats.gold);
  for(let i=0;i<Store.SHARDS;i++) assert.equal((await Store.shardRef(db,i).get()).exists,false);
  assert.equal((await Store.auditRef(db).get()).exists,false);
});

test('native ancestral dungeon uses standard tactical charge/turn rules, separate room pointer, and atomic seal settlement',async()=>{
 const {db}=setup(),now=Date.now(),config=R.draft({startDate:R.dateKey(now)});
 const old=process.env.LAUNCH_CELEBRATION_ENABLED;process.env.LAUNCH_CELEBRATION_ENABLED='1';
 try{
  await Store.configRef(db).set({...config,publishedAt:config.startAt-1});
  await equip(db,{...user,profile:{educationLevel:'國中一年級'},gameSettings:{sourceMode:'focused',focusedUnits:[{path:'數學/國中一年級/整數',sub_topics:[]}]}});
  const selection={mode:'pve',activity:'launch-dungeon',stage:0,permanent:false,requestId:'native-launch-start-01'};
  const room=await Tactical.start(db,'u1',selection,now);
  assert.equal(room.weaponDungeon.id,'ancestral-hall');assert.equal(room.actors.length,3);
  assert.equal(room.weaponDungeon.realm,'築基');
  assert.equal(room.weaponDungeon.difficulty,0);
  await assert.rejects(Tactical.start(db,'u1',{...selection,stage:1,requestId:'native-locked-stage-01'},now),{status:403});
  await assert.rejects(Tactical.start(db,'u1',{...selection,stage:2,requestId:'native-locked-stage-02'},now),{status:403});
  assert.equal((await status(db,now)).nativeActive.stage,0);
  assert.equal(room.actors[0].stamina,2);assert.equal(room.actors.filter(a=>a.weaponDungeonLord).length,1);
  assert.equal(room.actors.filter(a=>a.name==='祖庭劍靈').length,1);
  assert.equal((await Tactical.start(db,'u1',selection,now)).id,room.id);
  const cmd={roomId:room.id,revision:room.revision,type:'end',requestId:'native-launch-end-001'};
  const next=await Tactical.command(db,'u1',cmd,now);
  assert.equal(next.turn,2);assert.ok(next.actors[0].stamina<10);
  assert.equal((await Tactical.command(db,'u1',cmd,now)).revision,next.revision);
  assert.equal((await Tactical.state(db,'u1',now,'launch-dungeon')).id,room.id);
  const prepared=await Tactical.prepareQuestion(db,'u1',room.id,now);
  const question=await Tactical.commitQuestion(db,'u1',prepared,{q:'1 + 2 = ?',correct:'3',wrong:['1','2','4'],exp:'1 + 2 = 3。',sub_topic:'整數'},now);
  const charged=await Tactical.answer(db,'u1',{roomId:room.id,questionId:question.id,choice:question.opts.indexOf('3')},now);
  assert.equal(charged.actors[0].stamina,Math.min(10,next.actors[0].stamina+4));
  assert.equal(charged.actors[0].answered,next.actors[0].answered+1);
  // A finished-room fixture isolates the transactional settlement from combat
  // balance; the ordinary command and turn path above is independently real.
  const finished=(await db.doc(Tactical.ROOMS+'/'+room.id).get()).data();
  finished.status='finished';finished.winner='player';finished.finishReason='objective';
  finished.actors.find(a=>a.weaponDungeonLord).hp=0;
  await db.runTransaction(async tx=>{await Tactical.settle(tx,db,finished);tx.set(db.doc(Tactical.ROOMS+'/'+room.id),finished);});
  assert.equal(finished.launchDungeonResult.seals,40);
  const ledger=(await Store.playerRef(db,'u1').get()).data();
  assert.equal(ledger.grants['trial/0'].amount,40);
  await db.runTransaction(tx=>Tactical.settle(tx,db,finished));
  assert.deepEqual((await Store.playerRef(db,'u1').get()).data(),ledger);
  assert.equal((await status(db,now)).nativeActive,null);
  const second=await Tactical.start(db,'u1',{...selection,stage:1,requestId:'native-launch-start-02'},now);
  assert.equal(second.weaponDungeon.realm,'金丹');
  assert.equal(second.weaponDungeon.difficulty,1);
  assert.equal((await status(db,now)).nativeActive.stage,1);
  await assert.rejects(Tactical.start(db,'u1',{...selection,stage:2,requestId:'native-launch-start-03'},now),{status:403});
  await db.doc('users/u1').set({...user,isAdmin:true});
  await assert.rejects(Tactical.start(db,'u1',{...selection,requestId:'native-admin-start-01'},now),{status:403});
  const before=(await Store.playerRef(db,'u1').get()).data();
  const preview=(await Admin.administration(db,'u1',{action:'preview-battle',stage:0,permanent:false},now,env)).state;
  assert.equal(preview.launchDungeon.preview,true);assert.equal(preview.actors.length,3);
  assert.equal(preview.actors[0].stamina,2);
  assert.deepEqual((await Store.playerRef(db,'u1').get()).data(),before);
 }finally{if(old===undefined)delete process.env.LAUNCH_CELEBRATION_ENABLED;else process.env.LAUNCH_CELEBRATION_ENABLED=old;}
});

test('ancestral tiers reuse increasing canonical dungeon enemy multipliers',()=>{
 const D=require('../public/cultivation/weapon-dungeon-rules.js');
 const layouts=R.TRIALS.map(t=>D.layout('tier-test',t.difficulty,'ancestral-hall'));
 assert.deepEqual(layouts.map(l=>l.weaponDungeon.realm),['築基','金丹','化神']);
 assert.deepEqual(layouts.map(l=>l.weaponDungeon.difficulty),[0,1,3]);
 for(let i=1;i<layouts.length;i++)for(let enemy=0;enemy<2;enemy++){
  assert.ok(layouts[i].enemies[enemy].hpFactor>layouts[i-1].enemies[enemy].hpFactor);
  assert.ok(layouts[i].enemies[enemy].attackFactor>layouts[i-1].enemies[enemy].attackFactor);
 }
 assert.throws(()=>D.layout('tier-test',2,'ancestral-hall'));
});

test('admin self-only shop persists ownership and applied cosmetics without public celebration credits',async()=>{
 const {db}=setup(),disabled={...env,LAUNCH_CELEBRATION_ENABLED:'0'};
 await equip(db,{...battleUser,isAdmin:true});
 const admin=input=>Admin.administration(db,'u1',input,live,disabled);
 const buy=(id,requestId)=>admin({action:'admin-redeem',phase:'earning',id,requestId});
 const first=await buy(R.MEMENTO,'admin-token-buy-001');
 assert.equal(first.preview.balance,660);assert.equal(first.preview.collection[R.MEMENTO].category,'memento');
 assert.equal((await buy(R.MEMENTO,'admin-token-buy-001')).redeemed.replayed,true);
 await assert.rejects(buy(R.MEMENTO,'admin-token-buy-002'),/上限/);
 const data=await Store.transact(db,'u1','appearance',{slot:'memento',id:R.MEMENTO},live,disabled);
 assert.equal(data.selected.memento,R.MEMENTO);
 await buy(R.FRAME,'admin-frame-buy-001');
 await Store.transact(db,'u1','appearance',{slot:'frame',id:R.FRAME},live,disabled);
 await buy(R.WEAPON_ID,'admin-sword-buy-001');
 assert.ok((await db.doc('tacticalManuals/u1').get()).data().books[R.WEAPON_ID]);
 await buy('spirit-stones','admin-gold-buy-001');
 await buy('weapon-dungeon-ticket','admin-ticket-buy-001');
 assert.equal((await db.doc('users/u1').get()).data().stats.gold,user.stats.gold+200);
 const view=(await admin({action:'preview',phase:'exchange'})).preview;
 assert.equal(view.selected.memento,R.MEMENTO);assert.equal(view.selected.frame,R.FRAME);
 assert.equal(view.balance,456);assert.equal(view.products.find(p=>p.id===R.WEAPON_ID).bought,1);
 const stored=(await Store.playerRef(db,'u1').get()).data();
 assert.equal(stored.earned,0);assert.equal(stored.spent,0);assert.deepEqual(stored.purchases,{});
 for(let i=0;i<Store.SHARDS;i++)assert.equal((await Store.shardRef(db,i).get()).exists,false);
 await db.doc('users/u1').set({...user,isAdmin:false});
 await assert.rejects(buy('spirit-stones','admin-gold-buy-002'),{status:403});
});

test('public title lookup returns only legitimate equipped titles, not collection or private player data',async()=>{
 const {db}=setup();
 const title='qingyun-first-disciple';
 await Store.playerRef(db,'u1').set({eventId:R.ID,collection:{[title]:{category:'title'}},selected:{title},earned:123});
 await Store.playerRef(db,'u2').set({eventId:R.ID,collection:{},selected:{title}});
 assert.deepEqual(await Admin.publicTitles(db,['u1','u2','missing','u1']),{titles:{u1:title,u2:null,missing:null}});
 assert.equal((await Admin.publicAppearance(db,'u1')).selected.title,title);
 assert.equal((await Admin.publicAppearance(db,'u2')).selected.title,null);
 await assert.rejects(Admin.publicTitles(db,Array(51).fill('u1')),{status:400});
 await assert.rejects(Admin.publicTitles(db,['bad/uid']),{status:400});
 await Store.playerRef(db,'u1').set({selected:{}},{merge:true});
 assert.equal((await Admin.publicTitles(db,['u1'])).titles.u1,null);
});

test('public profile equipment exposes only two owned equipped weapons and validated selected cosmetics',async()=>{
 const {db}=setup(),title='qingyun-first-disciple',skin=R.SKINS.sword;
 await equip(db);
 await db.doc('tacticalManuals/u1').set({books:{'sword-wind':{exp:Manuals.totalExpForLevel(5),refinement:2},'sword-flight':{exp:500},'body-rock':{exp:100}},weaponIds:['sword-wind','body-rock']});
 await Store.playerRef(db,'u1').set({collection:{[title]:{category:'title'},[skin]:{category:'skin'},[R.FRAME]:{category:'frame'}},selected:{title,sword:skin,frame:R.FRAME},earned:123});
 const data=await Admin.publicAppearance(db,'u1',true);
 assert.deepEqual(Object.keys(data).sort(),['selected','weapons']);
 assert.equal(data.selected.frame,R.FRAME);assert.equal(data.selected.title,title);
 assert.deepEqual(data.weapons.map(w=>w.id),['sword-wind','body-rock']);
 assert.equal(data.weapons[0].level,5);assert.equal(data.weapons[0].refinement,2);assert.equal(data.weapons[0].skin,skin);
 assert.equal(data.weapons[1].skin,null);assert.equal(Object.hasOwn(data.weapons[0],'exp'),false);
 await db.doc('tacticalManuals/u1').set({books:{'sword-wind':{exp:0},'sword-prism':{exp:0}},weaponIds:['sword-wind','sword-prism']});
 const swords=(await Admin.publicAppearance(db,'u1',true)).weapons;
 assert.deepEqual(swords.map(w=>[w.id,w.skin]),[['sword-wind',skin],['sword-prism',null]]);
 const { totem,bow }=R.SKINS;
 await Store.playerRef(db,'u1').set({collection:{[totem]:{category:'skin'},[bow]:{category:'skin'}},selected:{totem,bow}});
 for(const [same,other,appearance] of [['body-rock','body-dragon',totem],['bow-star','bow-cloud',bow]]){
   await db.doc('tacticalManuals/u1').set({books:{[same]:{exp:0},[other]:{exp:0}},weaponIds:[same,other]});
   const weapons=(await Admin.publicAppearance(db,'u1',true)).weapons;
   assert.deepEqual(weapons.map(w=>[w.id,w.skin]),[[same,appearance],[other,null]]);
 }
 await db.doc('tacticalManuals/u1').set({books:{'sword-wind':{exp:0}},weaponIds:['sword-wind','body-rock']});
 assert.equal((await Admin.publicAppearance(db,'u1',true)).weapons[1],null);
 await assert.rejects(Admin.publicAppearance(db,'missing',true),{status:404});
});

test('only a published enabled prelaunch schedule is public, with no reward writes',async()=>{
 const {db}=setup();
 await started(db);
 const before=startAt-1;
 assert.deepEqual(await status(db,before),{phase:'inactive',now:before,startAt,earnEnd,shopEnd});
 assert.equal((await Store.playerRef(db,'u1').get()).exists,false);
 await Store.configRef(db).set(draft);
 assert.deepEqual(await status(db,before),{phase:'inactive',now:before});
 await Store.configRef(db).set(config);
 assert.deepEqual(await Store.transact(db,'u1','status',{},before,{...env,LAUNCH_CELEBRATION_ENABLED:'0'}),{phase:'inactive',now:before});
});
