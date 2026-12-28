'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fakeDb}=require('./helpers/inventory-db.cjs');
const {createService,createHandler,dayId,SESSIONS,RESULTS}=require('../daily-meditation-api.cjs').__test;
const Rules=require('../public/cultivation/daily-meditation-rules.js');
const {generated,ready,seedShared}=require('./helpers/meditation-literacy.cjs');
const Growth=require('../public/cultivation/nascent-growth.js');
const Pool=require('../public/cultivation/soulbound-pool.js');
const {transaction:draw}=require('../soulbound-draw-api.cjs').__test;
const date='2026-10-16',initialTime=Date.parse('2026-10-16T04:00:00Z');
function fixture(extra={}) {
  let time=initialTime,queries=0;
  const db=fakeDb({uid:'u1',displayName:'你',stats:{totalScore:80,gold:0},friends:[],...extra});
  const collection=db.collection.bind(db);
  db.collection=name=>{
    const original=collection(name);let filters=[],maximum=250;
    const result={doc:id=>original.doc(id),where(key,op,value){filters.push([key,value]);return result;},orderBy(){return result;},limit(n){maximum=n;return result;},
      async get(){queries++;return {docs:[...db.docs].filter(([key,value])=>key.startsWith(name+'/')&&filters.every(([k,v])=>value[k]===v)).slice(0,maximum).map(([,value])=>({data:()=>structuredClone(value)}))};}};
    return result;
  };
  for(let i=0;i<3;i++)db.docs.set('exam_logs/old'+i,{uid:'u1',mode:'infinite',question:'歷史錯題'+i,options:['正確','錯誤'],correctIdx:0,userIdx:1,isCorrect:false,timestamp:initialTime-i});
  seedShared(db,date);
  const service=createService({db,now:()=>time,random:()=>.5,dailySets:{ensure:async()=>{}}});
  return {db,service,user:()=>db.docs.get('users/u1'),advance:ms=>time+=ms,setTime:ms=>time=ms,queries:()=>queries};
}
function friend(f,id,stars,time=1000,{mutual=true,completed=true}={}) {
  f.user().friends.push(id);
  f.db.docs.set('users/'+id,{uid:id,displayName:'好友 '+id,friends:mutual?['u1']:[],stats:{totalScore:80}});
  if(completed)f.db.docs.set(RESULTS+'/'+dayId(id,date),{uid:id,date,completed:true,stars,answerTimeMs:time,rewardScore:80,claimed:[]});
}
async function complete(f,correct=5) {
  let {session}=await f.service.start('u1');
  for(let index=0;index<5;index++){
    session=await ready(f,session);
    f.advance(2000);
    const result=await f.service.answer('u1',{questionId:session.question.id,choice:index<correct?0:1,activeMs:1000});
    session=result.session;
    if(index<4)session=(await f.service.next('u1')).session;
  }
  return f.service.finish('u1');
}

test('daily start uses the five prepared shared tasks independent of the mistake pool and resumes the same set',async()=>{
  const f=fixture(),a=await f.service.start('u1'),b=await f.service.start('u1');
  assert.equal(a.session.runId,b.session.runId);assert.equal(f.queries(),0);
  assert.equal(a.session.total,5);assert.equal(a.session.mode,'literacy');assert.ok(a.session.question);
  const current=await ready(f,a.session);
  assert.equal(current.question.ans,undefined);assert.equal(current.question.correctIdx,undefined);assert.equal(current.question.exp,undefined);
  assert.equal((await f.service.start('u1')).session.question.id,current.question.id);
});
test('a player without any historical mistakes can start and receive a literacy question',async()=>{
  const f=fixture();for(let i=0;i<3;i++)f.db.docs.delete('exam_logs/old'+i);
  const {session}=await f.service.start('u1');assert.equal(session.total,5);
  assert.ok((await ready(f,session)).question.id);assert.equal(f.user().dailyMeditation,undefined);
});
test('client claims of correct answers and stars are ignored; repeated answers cannot change score or answer choice',async()=>{
  const f=fixture(),session=await ready(f,(await f.service.start('u1')).session);f.advance(2000);
  const body={questionId:session.question.id,choice:1,activeMs:1000,isCorrect:true,stars:999};
  const a=await f.service.answer('u1',body),b=await f.service.answer('u1',body);
  assert.equal(a.session.correct,0);assert.deepEqual(a,b);assert.equal(a.session.feedback.correctIdx,0);assert.equal(a.session.feedback.userIdx,1);
  await assert.rejects(f.service.answer('u1',{...body,choice:0}),/不能更換/);
  await assert.rejects(f.service.finish('u1'),/完成五題/);
});
test('unknown question, invalid choice, invalid timing and attempts to skip ahead are rejected',async()=>{
  const f=fixture(),session=await ready(f,(await f.service.start('u1')).session);
  assert.equal((await f.service.next('u1')).session.index,0);
  await assert.rejects(f.service.answer('u1',{questionId:'forged',choice:0,activeMs:100}),/題目已更新/);
  await assert.rejects(f.service.answer('u1',{questionId:session.question.id,choice:9,activeMs:100}),/有效答案/);
  await assert.rejects(f.service.answer('u1',{questionId:session.question.id,choice:0,activeMs:-1}),/時間無效/);
});
test('personal settlement, quest credit, log and result are atomic and response-loss retry cannot award twice',async()=>{
  const f=fixture(),a=await complete(f),before=structuredClone(f.user());
  assert.equal(a.record.lastResult.stars,5);assert.equal(a.record.lastResult.answerTimeMs,5000);
  assert.equal(f.user().stats.gold,30);assert.equal(f.user().dailyMeditation.totalDays,1);
  assert.equal(f.user().questProgress.daily.counts.meditation,1);
  assert.ok(f.db.docs.has('exam_logs/meditation_'+dayId('u1',date)));
  assert.equal(a.awardedNow,true);
  const b=await f.service.finish('u1');assert.equal(b.awardedNow,false);assert.deepEqual(b.record,a.record);assert.deepEqual(f.user(),before);
});
test('clock is capped by server issue time and excludes time spent on the previous explanation',async()=>{
  const f=fixture(),a={session:await ready(f,(await f.service.start('u1')).session)};f.advance(2000);
  await f.service.answer('u1',{questionId:a.session.question.id,choice:0,activeMs:999999999});
  f.advance(60000);const b={session:await ready(f,(await f.service.next('u1')).session)};f.advance(1000);
  await f.service.answer('u1',{questionId:b.session.question.id,choice:0,activeMs:500});
  const answers=f.db.docs.get(SESSIONS+'/'+dayId('u1',date)).answers;
  assert.equal(answers[0].activeMs,2000);assert.equal(answers[1].activeMs,500);
});
test('only mutual direct friends count, duplicates count once and the shared pool caps at fifteen',async()=>{
  const f=fixture();for(let i=2;i<=8;i++)friend(f,'u'+i,3,1000*i);
  f.user().friends.push('u2','u2');friend(f,'oneway',3,0,{mutual:false});friend(f,'pending',3,0,{completed:false});
  const before=await f.service.status('u1');assert.equal(before.stars,15);assert.deepEqual(before.rankings,[]);assert.equal(before.claimable,false);
  await assert.rejects(f.service.claim('u1',{stars:3}),/自己的閉關題目/);
  await complete(f,2);const after=await f.service.status('u1');assert.equal(after.stars,15);
  assert.equal(after.rankings.length,8);assert.equal(after.rankings.some(x=>['pending','oneway'].includes(x.uid)),false);
  assert.equal(after.rankings.filter(x=>x.uid==='u2').length,1);assert.equal(after.rankings.at(-1).uid,'u1');
});
test('all five rewards total six base gold, three cultivation and one weapon dungeon ticket',async()=>{
  const f=fixture();for(let i=2;i<=5;i++)friend(f,'u'+i,3);
  await complete(f);const before=f.user().stats.gold,score=f.user().stats.totalScore;
  for(const stars of [3,6,9,12,15]){
    const result=await f.service.claim('u1',{stars,date});assert.equal(result.claimedNow,true);
  }
  assert.equal(f.user().stats.gold-before,180);assert.equal(f.user().stats.totalScore,score+3);
  assert.equal(f.user().soulboundDrawTickets,undefined);assert.equal(f.user().raidTickets,undefined);
  assert.equal(f.db.docs.get('tacticalBattlePlayers/u1').weaponDungeonV1.tickets,4);
  assert.equal((await f.service.status('u1')).claimable,false);
});
test('concurrent claims and transaction retries award a node once without resetting spent balances',async()=>{
  const f=fixture();for(let i=2;i<=5;i++)friend(f,'u'+i,3);await complete(f);
  f.db.retryNextTransaction();const responses=await Promise.all(Array.from({length:6},()=>f.service.claim('u1',{stars:15,date})));
  assert.equal(responses.filter(x=>x.claimedNow).length,1);assert.equal(f.db.docs.get('tacticalBattlePlayers/u1').weaponDungeonV1.tickets,4);
  f.db.docs.get('tacticalBattlePlayers/u1').weaponDungeonV1.tickets=0;f.user().stats.gold=0;
  const retry=await f.service.claim('u1',{stars:15,date});assert.equal(retry.claimedNow,false);assert.equal(f.db.docs.get('tacticalBattlePlayers/u1').weaponDungeonV1.tickets,0);assert.equal(f.user().stats.gold,0);
});
test('failed claim transaction changes neither its receipt nor player balances',async()=>{
  const f=fixture();for(let i=2;i<=5;i++)friend(f,'u'+i,3);await complete(f);
  const original=f.db.runTransaction.bind(f.db);f.db.runTransaction=worker=>original(async tx=>{
    await worker({...tx,set(ref,value){if(ref.key.startsWith(RESULTS+'/'))throw Error('offline');tx.set(ref,value);}});
  });
  const before=structuredClone(f.user());await assert.rejects(f.service.claim('u1',{stars:15,date}),/offline/);assert.deepEqual(f.user(),before);
  assert.deepEqual(f.db.docs.get(RESULTS+'/'+dayId('u1',date)).claimed,[]);
});
test('bonus weapon dungeon tickets preserve existing balance beyond the daily refill cap',async()=>{
  const f=fixture({raidTickets:{count:5,lastGrantDate:date},soulboundDrawTickets:9});
  for(let i=2;i<=5;i++)friend(f,'u'+i,3);await complete(f);
  const W=require('../public/cultivation/weapon-dungeon-rules.js');
  f.db.docs.set('tacticalBattlePlayers/u1',{weaponDungeonV1:W.progress({tickets:5},initialTime),marker:'keep'});
  const before=f.user().stats.gold,result=await f.service.claim('u1',{stars:15,date});
  assert.equal(f.user().stats.gold-before,30);assert.equal(result.reward.weaponDungeonTicket,1);assert.equal(result.weaponDungeonTickets,6);
  assert.equal(f.db.docs.get('tacticalBattlePlayers/u1').marker,'keep');
  assert.equal(f.user().raidTickets.count,5);assert.equal(f.user().soulboundDrawTickets,9);
});
test('friend completing later unlocks a red-dot reward; stars persist after a completed friend leaves',async()=>{
  const f=fixture();friend(f,'u2',0,0,{completed:false});await complete(f);
  await f.service.claim('u1',{stars:3,date});assert.equal((await f.service.status('u1')).claimable,false);
  f.db.docs.set(RESULTS+'/'+dayId('u2',date),{uid:'u2',date,completed:true,stars:3,answerTimeMs:4000});
  const next=await f.service.status('u1');assert.equal(next.stars,8);assert.equal(next.claimable,true);
  f.db.docs.get('users/u2').friends=[];
  const removed=await f.service.status('u1');assert.equal(removed.stars,8);assert.equal(removed.rankings.length,1);
});
test('legacy personal completion is preserved and missing old timing does not outrank timed results',async()=>{
  const f=fixture({dailyMeditation:{lastDate:date,streak:4,totalDays:8,lastResult:{correct:3,gold:45}}});friend(f,'u2',3,5000);
  const before=structuredClone(f.user()),s=await f.service.status('u1');assert.equal(s.rankings[0].uid,'u2');
  assert.equal(s.rankings[1].answerTimeMs,null);assert.equal(s.stars,6);
  await f.service.finish('u1');assert.deepEqual(f.user(),before);
});
test('Taiwan midnight creates a new day and rejects stale questions and stale reward claims',async()=>{
  const f=fixture(),a={session:await ready(f,(await f.service.start('u1')).session)};f.setTime(Date.parse('2026-10-16T16:00:00Z'));
  await assert.rejects(f.service.answer('u1',{questionId:a.session.question.id,choice:0,activeMs:100}),/尚未開始/);
  await assert.rejects(f.service.claim('u1',{stars:3,date}),/已跨日/);
  const next=await f.service.status('u1');assert.equal(next.date,'2026-10-17');assert.equal(next.stars,0);assert.equal(next.completed,false);
});
test('unattained and invalid nodes are rejected and reward base is frozen at personal completion',async()=>{
  const f=fixture();await complete(f);await assert.rejects(f.service.claim('u1',{stars:4}),/節點/);await assert.rejects(f.service.claim('u1',{stars:6}),/尚未達到/);
  f.user().stats.totalScore=2640;const result=await f.service.claim('u1',{stars:3,date});assert.equal(result.reward.gold,30);
});
test('ranking prioritizes accuracy, then active time, with shared ranks for exact ties',()=>{
  const rows=Rules.rankMeditators([{uid:'a',stars:2,answerTimeMs:100},{uid:'b',stars:3,answerTimeMs:2000},{uid:'c',stars:3,answerTimeMs:2000},{uid:'d',stars:3,answerTimeMs:null}]);
  assert.deepEqual(rows.map(x=>[x.uid,x.rank]),[['b',1],['c',1],['d',3],['a',4]]);
});
test('server authentication ignores body uid and rejects missing, revoked and other-project tokens',async()=>{
  const f=fixture();const handler=createHandler({resolveA:()=>({db:f.db,auth:{verifyIdToken:async token=>{
    if(token==='revoked')throw Error('expired');return {uid:'u1',aud:token==='other'?'wrong':'question-learning',iss:'https://securetoken.google.com/question-learning'};
  }}}),now:()=>initialTime,logger:{error(){}}});
  async function request(token){let code=200,result;await handler({body:{uid:'outsider'},get:()=>token?'Bearer '+token:''},{set(){},status(n){code=n;return this;},json(value){result=value;return this;}});return {code,result};}
  for(const token of ['', 'revoked','other'])assert.equal((await request(token)).code,401);
  assert.equal((await request('valid')).result.ok,true);
});
module.exports={fixture,complete,friend};

test('a stale next request cannot skip a newer answered question; session and date are verified',async()=>{
 const f=fixture();const first=await ready(f,(await f.service.start('u1')).session);
 const envelope={date:first.date,runId:first.runId,questionId:first.question.id};
 f.advance(1000);await f.service.answer('u1',{...envelope,choice:0,activeMs:500});
 const second=await ready(f,(await f.service.next('u1',envelope)).session);
 f.advance(1000);await f.service.answer('u1',{date:second.date,runId:second.runId,questionId:second.question.id,choice:0,activeMs:500});
 const replay=await f.service.next('u1',envelope);assert.equal(replay.session.index,1);assert.equal(replay.session.questionAnswered,true);
 await assert.rejects(f.service.next('u1',{...envelope,runId:'other'}),/場次已更新/);
 await assert.rejects(f.service.next('u1',{...envelope,questionId:'forged'}),/題目已更新/);
 await assert.rejects(f.service.finish('u1',{date:'2026-10-15',runId:first.runId}),/已跨日/);
 await assert.rejects(f.service.answer('u1',{...envelope,date:'2026-10-15',choice:0,activeMs:500}),/已跨日/);
});
test('meditation settlement advances automatically at a realm boundary',async()=>{
 const f=fixture({stats:{totalScore:79,gold:0,realmDungeonGateV1:{version:2,manualPromotion:true,highestScore:20,reserve:0}}});
 const result=await complete(f);assert.equal(result.economy.score,81);
 assert.equal(result.economy.realmGate.reserve,0);assert.equal(result.economy.realmGate.highestScore,80);
 assert.equal(result.economy.realmGate.manualPromotion,false);
 assert.deepEqual(result.economy.realmGate,f.user().stats.realmDungeonGateV1);
});

test('personal status excludes friends and does not persist an unverified coop milestone',async()=>{
 const f=fixture();friend(f,'u2',5);friend(f,'u3',5);await complete(f,2);
 const before=structuredClone(f.db.docs.get(RESULTS+'/'+dayId('u1',date)));
 const personal=await f.service.status('u1',{personal:true});
 assert.equal(personal.personalOnly,true);assert.equal(personal.personalStars,2);assert.deepEqual(personal.rankings,[]);
 assert.deepEqual(f.db.docs.get(RESULTS+'/'+dayId('u1',date)),before);
 const shared=await f.service.status('u1');assert.equal(shared.rankings.length,3);assert.equal(shared.stars,8); // Unversioned friend receipts are capped at three stars each.
});
