#!/usr/bin/env node
'use strict';
// Offline deterministic account campaign: production combat policy + production
// API transactions. Only the question text and answer correctness are fixtures.
const assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto');
const S=require('./lib/tactical-balance.cjs'),R=S.R;
const M=require('../public/cultivation/manual-rules.js');
const API=require('../tactical-combat-api.cjs').__test;
const Scope=require('../trial-tower-scope.cjs');
const {database}=require('../tests/helpers/tactical-db.cjs');
const UID='u1',NOW=S.NOW;
const userKey='users/'+UID,manualKey=API.MANUALS+'/'+UID,pointerKey=API.PLAYERS+'/'+UID;
const POLICIES=Object.freeze([
  {id:'save-dual',spend:0,limit:0,dual:true},
  {id:'milestone-single',spend:.65,limit:5,dual:false},
  {id:'milestone-dual',spend:.65,limit:5,dual:true},
  {id:'aggressive-dual',spend:1,limit:10,dual:true}
]);
const SCENARIOS=['sword','body'].flatMap(school=>[.5,.7,.9].flatMap(accuracy=>['a','b'].map(seed=>({school,accuracy,seed}))));
const hashedSeed=s=>crypto.createHash('sha256').update(String(s)).digest('hex').slice(0,32);
function state(db){return M.weaponize(db.records.get(manualKey));}
function summary(db,first){
  const record=state(db),stats=db.records.get(userKey).stats;
  const books=Object.fromEntries(Object.entries(record.books).map(([id,b])=>[id,{
    exp:b.exp,level:M.levelForExp(b.exp),stars:M.refinementFor(b)
  }]));
  const bonus=M.manualAttackBonus(record);
  const combat=API.playerActor(db.records.get(userKey),UID,{}, {},record),equipmentStats=M.equippedWeaponStats(record);
  return {gold:stats.gold,score:stats.totalScore,realm:M.realmForScore(stats.totalScore).name,
    reserve:stats.realmDungeonGateV1?.reserve||0,
    bonus,baseAttack:stats.attack,attack:combat.atk,maxHp:combat.maxHp,equipmentStats,owned:Object.keys(books).length,
    maxed:Object.values(books).filter(b=>b.level===M.MAX_LEVEL).length,
    firstLevel:books[first]?.level||null,firstExp:books[first]?.exp??null,
    equipped:record.weaponIds,books};
}
// Separate deterministic drop stream, independent of how many questions a policy answers.
// All callers are serial; no global override escapes an awaited action.
async function withDropSeed(seed,fn){
  const previous=crypto.randomInt,rng=R.seeded(seed);
  crypto.randomInt=(a,b)=>b===undefined?Math.floor(rng()*a):a+Math.floor(rng()*(b-a));
  try{return await fn();}finally{crypto.randomInt=previous;}
}
async function equip(db,first,policy){
  const record=state(db);
  if(!record.books[first])return;
  if(record.weaponIds[0]!==first){
    if(record.weaponIds[1]===first)await API.updateLoadout(db,UID,{index:1,weaponId:null});
    await API.updateLoadout(db,UID,{index:0,weaponId:first});
  }
  const current=state(db);
  if(policy.dual&&!current.weaponIds[1]){
    const second=Object.keys(current.books).find(id=>id!==first);
    if(second)await API.updateLoadout(db,UID,{index:1,weaponId:second});
  }
}
async function spendGold(db,first,policy,earned,spent){
  // One cumulative campaign budget. No money from daily tasks, free grants, or
  // question generation. Spend only when enough gold remains and use real quotes.
  const maxSpend=Math.floor(earned*policy.spend);
  while(spent<maxSpend){
    const current=state(db),ids=[first,...(policy.limit===10?current.weaponIds.filter(id=>id&&id!==first):[])];
    let changed=false;
    for(const id of ids){
      const b=current.books[id],q=b&&M.upgradeQuote(b.exp);
      if(!q||q.targetLevel>policy.limit||q.gold>maxSpend-spent||q.gold>db.records.get(userKey).stats.gold)continue;
      await API.upgradeManual(db,UID,{bookId:id,targetLevel:q.targetLevel,expectedGold:q.gold});
      spent+=q.gold;changed=true;break;
    }
    if(!changed)break;
  }
  return spent;
}
function snapshotActor(s){const a=s.actors.find(a=>a.uid===UID);return [s.status,s.winner,s.finishReason,s.turn,a.hp,a.stamina,a.answered,a.correct,
  ...s.actors.filter(a=>a.bot).map(b=>[b.uid,b.hp,b.x,b.y])];}
// The policy chooses using the exact production Rules.apply/answer. Replay
// every chosen command/answer through the actual server API and verify parity.
async function playAttempt(db,stage,attempt,scenario){
  const now=NOW+stage*100000+attempt*1000;
  const started=await API.start(db,UID,{mode:'pve'},now);
  const key=API.ROOMS+'/'+started.id;
  assert.equal(started.trial.stage,stage);
  const initial=db.records.get(key),hero=initial.actors[0];
  const initialStats={attack:hero.atk,maxHp:hero.maxHp,enemyScaleAttack:hero.enemyScaleAttack,
    initialEnemyHp:initial.actors.filter(a=>a.bot).reduce((n,a)=>n+a.hp,0),skills:[...hero.manualSkills]};
  let serial=0,turns=0,storyFixture=false;
  while(db.records.get(key).status==='active'){
    const raw=db.records.get(key),events=[];
    if(raw.moyuanPending){
      // Offline growth accounting assumes survival of the scripted encounter;
      // real browser tests separately exercise the cinematic actions and dodge.
      const story=await API.moyuanBegin(db,UID,{sourceRoomId:raw.id},now);
      await API.moyuanStep(db,UID,{roomId:story.quizRoomId,round:3},false,now);
      await API.moyuanStep(db,UID,{roomId:story.quizRoomId,round:4},false,now);
      await withDropSeed(scenario.seed+':drop:'+stage+':'+attempt,()=>API.moyuanStep(db,UID,{roomId:story.quizRoomId},true,now));
      storyFixture=true;break;
    }
    let projectedManual=structuredClone(db.records.get(manualKey));
    S.playTurn(raw,UID,{accuracy:scenario.accuracy,seed:scenario.seed+':'+stage+':'+attempt,flightPolicy:true,
      audit:event=>{
        // Production commits kill XP and refreshes mastery between commands.
        // Apply the same pure helpers before planning the next offline action.
        if(event.type==='action'&&event.after.status==='active'){
          projectedManual=API.applyManualKills(event.after,UID,projectedManual).state;
          API.refreshWeaponGrowth(event.after,UID,projectedManual);
        }
        events.push(event);
      }});
    assert(events.length>0,'policy must advance');
    assert(++turns<=R.LIMITS.turns+2,'bounded campaign attempt');
    for(const event of events){
      const current=db.records.get(key);serial++;
      if(event.type==='answer'){
        const questionId='growth-'+stage+'-'+attempt+'-'+serial;
        // Private in-memory test fixture, not a reference-bank question and
        // not an external AI request. Grade via the real server transaction.
        current.pending||={};
        current.pending[UID]={id:questionId,q:'測試用加法 '+serial+' + 1',opts:[String(serial+1),String(serial+2),'0','-1'],
          answerIndex:0,explanation:'測試資料',subject:'數學',topic:'加法',learningTopic:'加法',difficulty:'easy',meta:{},
          scopeKey:Scope.key(Scope.snapshot(db.records.get(userKey))),createdAtMs:now};
        await withDropSeed(scenario.seed+':drop:'+stage+':'+attempt,()=>API.answer(db,UID,{
          roomId:started.id,questionId,choice:event.correct?0:1},now));
      }else{
        await withDropSeed(scenario.seed+':drop:'+stage+':'+attempt,()=>API.command(db,UID,{
          ...event.command,roomId:started.id,revision:current.revision,requestId:'growth-'+stage+'-'+attempt+'-'+serial},now));
      }
      assert.deepEqual(snapshotActor(db.records.get(key)),snapshotActor(event.after),'policy/server combat divergence');
    }
  }
  const end=db.records.get(key),a=end.actors[0],win=end.winner===a.team&&['hp','objective'].includes(end.finishReason);
  const exp=end.manualExp?.[UID]||{},clear=end.manualClearExp?.[UID]||{};
  for(const [id,n] of Object.entries(clear))assert(n>=0&&n<=(exp[id]||0));
  if(!win)assert.equal(Object.keys(clear).length,0,'loss cannot earn clear XP');
  const earned=end.rewards?.[UID]?.gold||0;
  return {stage,attempt,objective:end.objective?.type,win,reason:end.finishReason,turns:end.turn,storyFixture,
    answers:a.answered,correct:a.correct,staminaSpent:end.pveMetrics?.staminaSpent||0,remainingHp:a.hp,
    kills:end.actors.filter(b=>b.bot&&!R.alive(b)).length,exp,clear,earned,
    drop:end.manualDrops?.[UID]||null,...initialStats};
}
async function runCampaign(scenario,policy,{maxStage=20,maxAttempts=3,fixedBook=null}={}){
  assert(maxStage>=1&&maxStage<=20&&maxAttempts>=1&&maxAttempts<=3);
  const db=database(),first=fixedBook||M.starterFor(scenario.school);
  db.records.set(userKey,{uid:UID,displayName:'growth-fixture',stats:{attack:200,maxHp:1000,totalScore:0,gold:0},
    profile:{educationLevel:'國中一年級'}});
  db.records.set(pointerKey,{trial:API.trialProgress(null,hashedSeed('growth-map:'+scenario.seed))});
  db.records.set(manualKey,M.weaponize({school:scenario.school,
    books:fixedBook?{[fixedBook]:{exp:0}}:{},weaponIds:[fixedBook,null],starterClaimed:!!fixedBook}));
  const rows=[];let earned=0,spent=0,cleared=0,firstLv5Stage=null,firstLv5ClearStage=null,firstLv10ClearStage=null;
  for(let stage=1;stage<=maxStage;stage++){
    let won=false;
    for(let attempt=1;attempt<=maxAttempts;attempt++){
      await equip(db,first,policy);
      const before=summary(db,first),battle=await playAttempt(db,stage,attempt,scenario);
      earned+=battle.earned;
      await equip(db,first,policy);
      const natural=summary(db,first),previousSpent=spent;
      if(battle.drop?.id)assert(Object.hasOwn(natural.books,battle.drop.id),'confirmed drop must be saved to the account');
      spent=await spendGold(db,first,policy,earned,spent);
      const after=summary(db,first);
      assert.equal(after.gold,earned-spent,'wallet conservation');
      assert(after.gold>=0&&after.bonus<=M.BOOKS.length*M.MAX_LEVEL);
      assert.equal(after.attack,after.baseAttack+after.equipmentStats.attack);
      for(const [id,old] of Object.entries(before.books)){
        const next=natural.books[id],gain=battle.exp[id]||0;
        assert.equal(next.exp,Math.min(M.MAX_EXP,old.exp+gain),'server EXP ledger applied exactly once');
      }
      for(const [id,b] of Object.entries(natural.books))if(!before.books[id])assert.equal(b.exp,0,'new drop is not backdated');
      if(after.firstLevel>=5&&firstLv5Stage===null)firstLv5Stage=stage;
      rows.push({before,battle,natural,after,spent:spent-previousSpent,totalSpent:spent,totalEarned:earned});
      if(battle.win){cleared=stage;won=true;
        if(after.firstLevel>=5&&firstLv5ClearStage===null)firstLv5ClearStage=stage;
        if(after.firstLevel>=10&&firstLv10ClearStage===null)firstLv10ClearStage=stage;
        break;
      }
    }
    if(!won)break;
  }
  return {scenario,policy:policy.id,fixedBook,first,cleared,firstLv5Stage,firstLv5ClearStage,firstLv10ClearStage,
    totalAnswers:rows.reduce((n,r)=>n+r.battle.answers,0),totalCorrect:rows.reduce((n,r)=>n+r.battle.correct,0),
    failedAttempts:rows.filter(r=>!r.battle.win).length,earned,spent,final:summary(db,first),rows};
}
function theoreticalCeiling(){
  const books=Object.fromEntries(M.BOOKS.map(b=>[b.id,{exp:M.MAX_EXP}]));
  return {owned:M.BOOKS.length,attackBonus:M.manualAttackBonus({books}),
    attackAt200:200+M.manualAttackBonus({books}),cultivationPercent:M.publicState({books}).cultivationBonusPercent};
}
async function runShard(shard,maxStage=20){
  assert.equal(M.BOOKS.length,12,'twelve-weapon release catalog required');
  assert(Number.isInteger(shard)&&shard>=0&&shard<SCENARIOS.length);
  const scenario=SCENARIOS[shard],runs=[];
  for(const policy of POLICIES){
    const run=await runCampaign(scenario,policy,{maxStage});
    runs.push(run);console.log('GROWTH_CAMPAIGN '+JSON.stringify({...run,rows:undefined}));
  }
  // Counterfactual acquisition at stage 1: all weapons get one matched
  // progression policy, not a claim about legitimate drop availability.
  const book=M.BOOKS[shard];
  for(const accuracy of [.7,.9]){
    const run=await runCampaign({school:book.school,seed:'weapon-control',accuracy},POLICIES[1],{maxStage,fixedBook:book.id});
    runs.push(run);console.log('GROWTH_WEAPON '+JSON.stringify({...run,rows:undefined}));
  }
  return {schema:1,shard,maxStage,ceiling:theoreticalCeiling(),runs};
}
if(require.main===module){
  const [shard='0',out='/tmp/weapon-growth.json',maxStage='20']=process.argv.slice(2);
  runShard(Number(shard),Number(maxStage)).then(result=>fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n')).catch(error=>{console.error(error);process.exitCode=1;});
}
module.exports={POLICIES,SCENARIOS,runCampaign,runShard,theoreticalCeiling};
