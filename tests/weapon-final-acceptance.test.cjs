'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js'),R=require('../public/cultivation/tactical-rules.js');
const W=require('../public/cultivation/weapon-dungeon-rules.js');
const API=require('../tactical-combat-api.cjs').__test;
const P=require('../dungeon-manual-progression.cjs'),V=require('../dungeon-victory-reward.cjs');
const S=require('../dungeon-skill-combat.cjs'),Boss=require('../dungeon-boss-battle.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const UID='u1',KEY=API.MANUALS+'/'+UID,NOW=2000000000000;
const xp=db=>Object.fromEntries(Object.entries(M.normalize(db.records.get(KEY)).books).map(([id,b])=>[id,b.exp]));
const delta=(before,awards)=>Object.fromEntries(Object.entries(before).map(([id,n])=>[id,Math.min(M.MAX_EXP,n+(awards[id]||0))]));
const beast=(id,x,y,level)=>R.actor({uid:id,name:id,bot:true,team:'monster',atk:15,maxHp:1,level},{x,y});
const map={width:16,height:16,tiles:Array(256).fill(1)};
async function finishTactical(db,mode,pair,now,round){
 const start=await API.start(db,UID,mode==='trial'?{mode:'pve'}:{activity:'weapon-dungeon',dungeonId:W.ID,difficulty:0,requestId:'phase6-solo-'+round},now);
 const raw=db.records.get(API.ROOMS+'/'+start.id),stage=mode==='trial'?raw.trial.stage:5;
 const a=raw.actors[0];raw.blocks=[];Object.assign(a,{x:mode==='trial'?1:6,y:3,stamina:10,answered:mode==='trial'?1:0,correct:0});
 if(mode==='trial'){
  // Isolate settlement from map difficulty. Actual API command kills the
  // remaining beast; this test does not claim to simulate natural combat.
  raw.objective={type:'elimination',completed:false};raw.actors=[a,beast('last',2,3,stage)];
 }else raw.actors.find(e=>e.weaponDungeonLord).hp=1;
 R.prepareIntents(raw);
 const before=xp(db),skill=M.BY_BOOK[pair[0]].skills[0];
 const req={roomId:start.id,revision:raw.revision,requestId:'phase6-'+mode+'-win-'+round,type:'manual',skillId:skill.id,x:mode==='trial'?2:6,y:mode==='trial'?3:2};
 const base=M.expForBeast(stage),clear=2*base;
 const expected={[pair[0]]:base+clear,[pair[1]]:Math.floor(base/2)+clear};
 let [win,replay]=await Promise.all([API.command(db,UID,req,now),API.command(db,UID,req,now)]);
 if(win.moyuanFirstRound){
   // Stage two's weapon kill remains credited, but its stage-clear XP waits
   // for the real story receipt. This is an accounting test, not a dodge simulation.
   assert.equal(win.status,'active');assert.deepEqual(win.manualExp[UID],{[pair[0]]:base,[pair[1]]:Math.floor(base/2)});
   if(!win.moyuanPending)win=await API.command(db,UID,{roomId:win.id,revision:win.revision,requestId:'phase6-story-end-'+round,type:'end'},now);
   assert.equal(win.moyuanPending,true);assert.equal(win.manualClearExp?.[UID],undefined);
   const story=await API.moyuanBegin(db,UID,{sourceRoomId:win.id},now);
   await API.moyuanStep(db,UID,{roomId:story.quizRoomId,round:3},false,now);
   await API.moyuanStep(db,UID,{roomId:story.quizRoomId,round:4},false,now);
   win=(await API.moyuanStep(db,UID,{roomId:story.quizRoomId},true,now)).scene;
   replay=await API.command(db,UID,req,now);
 }
 assert.equal(win.status,'finished');assert.equal(win.winner,'player');
 assert.deepEqual(win.manualExp[UID],expected);
 assert.deepEqual(win.manualClearExp[UID],{[pair[0]]:clear,[pair[1]]:clear});
 assert.deepEqual(replay.manualExp[UID],expected);
 assert.deepEqual(xp(db),delta(before,expected));
 const saved=structuredClone(db.records.get(KEY));
 await API.command(db,UID,req,now);assert.deepEqual(db.records.get(KEY),saved);
 return {stage,expected};
}
async function coop(db,dbC,pair,now,round){
 const record=db.records.get(KEY),first=M.BY_BOOK[pair[0]].skills[0].id;
 const user={uid:UID,position:{x:5,y:5},battleHealth:1000,battleMaxHealth:1000,battleAttack:200,explorationStamina:10,accessScore:0,quizCreditSeq:1};
 const supporter={uid:'u2',dungeonWeaponIds:['sword-wind',null],quizCreditSeq:1,guardSeq:1};
 const r={mode:'dungeon',version:1,status:'assembled',assembledAtMs:now,manualProgressSession:now,battleAppliedTick:1,
  members:{[UID]:{...user,...S.initialCombatLoadout(user,record)},u2:supporter,u3:{uid:'u3',dungeonWeaponIds:['sword-wind',null],quizCreditSeq:0}},
  enemies:[{id:'beast-1',kind:'wolf',position:{x:7,y:5},battleHealth:1,battleMaxHealth:500,realmStage:5}]};
 assert.deepEqual(P.equipped(r.members[UID]),pair);
 const action={skillId:first,target:{x:7,y:5},seq:1};
 const out=S.castSkill(r,UID,map,record,action);
 const kill=P.recordKills(r,out,UID,first);
 assert.deepEqual(kill.ledger[UID],{[pair[0]]:35,[pair[1]]:17});
 const next={...r,members:out.members,enemies:out.enemies,manualExp:kill.ledger};
 assert.equal(S.castSkill(next,UID,map,record,action).duplicate,true);
 const roomId='phase6-coop-room-'+round,before=xp(db);
 // Interrupted A/C sync: credit the kill, archive the verified victory,
 // then race incremental EXP and the separate gold/drop receipt.
 await P.claim(db,roomId,next,UID);
 assert.deepEqual(xp(db),delta(before,kill.ledger[UID]));
 const witness={...next,dungeonArena:'boss',enemies:[],
  dungeonProgress:{guardianStatus:'defeated',keyAcquired:true,portalStatus:'open'},
  bossEncounter:{version:Boss.VERSION,status:'defeated',enteredAtTick:2,defeatedAtTick:5,defeatedByUid:UID}};
 await dbC.runTransaction(async tx=>{const write=await V.prepareArchive(tx,dbC,roomId,witness,now+1000);write();});
 const archive=dbC.records.get(V.ARCHIVES+'/'+roomId);
 V.verifiedArchive(roomId,archive,UID);
 const expected={[pair[0]]:105,[pair[1]]:87};
 assert.deepEqual(archive.manualExp[UID],expected);
 assert.deepEqual(archive.manualClearExp[UID],{[pair[0]]:70,[pair[1]]:70});
 assert.deepEqual(archive.manualExp.u2,{'sword-wind':70});assert.equal(archive.manualExp.u3,undefined);
 const gold=db.records.get('users/'+UID).stats.gold;
 const result=await Promise.all([P.claim(db,roomId,archive,UID),V.claim(db,roomId,archive,UID,now+1000),P.claim(db,roomId,archive,UID),V.claim(db,roomId,archive,UID,now+1001)]);
 assert.equal(result.filter(x=>x.awarded===true).length,1);
 assert.equal(db.records.get('users/'+UID).stats.gold,gold+V.GOLD);
 assert.deepEqual(xp(db),delta(before,expected));
 await P.claim(db,roomId,next,UID); // stale pre-victory ledger
 await Promise.all([P.claim(db,roomId,archive,'u2'),P.claim(db,roomId,archive,'u2')]);
 assert.deepEqual((await P.claim(db,roomId,archive,'u3')).credited,{});
 await assert.rejects(P.claim(db,roomId,archive,'outsider'),/資格/);
 assert.deepEqual(xp(db),delta(before,expected));
 return expected;
}
test('phase6: same legacy account rotates all twelve weapons across three PvE modes with concurrent and stale receipts',async()=>{
 if(!M.RELEASE_NEW_WEAPONS)return;
 const legacyBooks=M.BOOKS.filter(b=>b.school!=='bow');assert.equal(legacyBooks.length,12);
 const db=database(),dbC=database();
 const books=Object.fromEntries([...legacyBooks.map((b,i)=>[b.id,{exp:i>=10?4170:0}]),...M.BOOKS.filter(b=>b.school==='bow').map(b=>[b.id,{exp:0}])]);
 books['sword-wind']={kills:8,copies:{'煉氣':2},tierRealm:'煉氣'};
 books['body-rock']={kills:3};
 db.records.set(KEY,{version:1,school:'sword',books,equipped:['wind-slash','wind-step','wind-thousand'],skillLevels:{'wind-step':3},starterClaimed:true});
 db.records.set(API.MANUALS+'/u2',M.weaponize({books:{'sword-wind':{exp:0}},weaponIds:['sword-wind',null]}));
 db.records.set(API.MANUALS+'/u3',M.weaponize({books:{'sword-wind':{exp:0}},weaponIds:['sword-wind',null]}));
 assert.equal(xp(db)['sword-wind'],1080);assert.equal(xp(db)['body-rock'],280);
 const rows=[];
 for(let round=0;round<6;round++){
  const pair=legacyBooks.slice(2*round,2*round+2).map(b=>b.id),now=NOW+round*86400000;
  // Empty both slots between rooms, then equip each independently.
  await API.updateLoadout(db,UID,{index:0,weaponId:null});
  await API.updateLoadout(db,UID,{index:1,weaponId:null});
  await API.updateLoadout(db,UID,{index:0,weaponId:pair[0]});
  await API.updateLoadout(db,UID,{index:1,weaponId:pair[1]});
  const snapshot=await API.manualsState(db,UID);
  assert.deepEqual(snapshot.weaponIds,pair);assert.equal(snapshot.skillLevels['wind-step'],3);
  await assert.rejects(API.updateLoadout(db,UID,{index:1,weaponId:pair[0]}),/重複裝備/);
  const before=xp(db);
  const trial=await finishTactical(db,'trial',pair,now,round);
  const solo=await finishTactical(db,'solo',pair,now+1000,round);
  const shared=await coop(db,dbC,pair,now+2000,round);
  const actual=xp(db),earned=Object.fromEntries(pair.map(id=>[id,trial.expected[id]+solo.expected[id]+shared[id]]));
  assert.deepEqual(actual,delta(before,earned));
  assert.equal(db.records.get('users/'+UID).stats.attack,200,'permanent bonus is derived, not written into base attack');
  assert.equal(M.manualAttackBonus(db.records.get(KEY)),0);
  rows.push({pair,stage:trial.stage,earned,applied:Object.fromEntries(pair.map(id=>[id,actual[id]-before[id]]))});
 }
 assert.equal(xp(db)['sword-time'],M.MAX_EXP);assert.equal(xp(db)['body-gravity'],M.MAX_EXP);
 assert.equal(M.normalize(db.records.get(KEY)).skillLevels['wind-step'],3);
 assert(M.refinementFor(db.records.get(KEY).books['sword-wind'])>=1);
 assert.equal(M.normalize(db.records.get(API.MANUALS+'/u2')).books['sword-wind'].exp,420);
 assert.equal(M.normalize(db.records.get(API.MANUALS+'/u3')).books['sword-wind'].exp,0);
 assert.equal(dbC.records.size>0,true);
 console.log('PHASE6_CROSS_MODE '+JSON.stringify({rows,finalXp:xp(db),attackBonus:M.manualAttackBonus(db.records.get(KEY)),cooperatorExp:420,baseAttack:200}));
});
