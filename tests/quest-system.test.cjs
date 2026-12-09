'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../public/cultivation/quest-rules.js');
const { questTransaction, createHandler } = require('../quest-api.cjs').__test;
const { PROJECT_IDS } = require('../firebase-admin-projects.cjs');
const now = new Date('2026-10-02T12:00:00Z'), date = rules.dateKey(now);

function fakeDb(user, state) {
  const docs = new Map([['users/u1', structuredClone(user)]]);
  if (state) docs.set('questStates/u1', structuredClone(state));
  let queue = Promise.resolve();
  function applyPatch(source, patch) {
    const data = structuredClone(source);
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.'), leaf = parts.pop(); let target = data;
      for (const part of parts) target = target[part] ||= {};
      target[leaf] = value && value.__increment !== undefined ? (Number(target[leaf]) || 0) + value.__increment : structuredClone(value);
    }
    return data;
  }
  const snap = key => ({ exists: docs.has(key), data: () => structuredClone(docs.get(key)) });
  return { docs,
    collection(name) { return { doc(id) { return { key: `${name}/${id}`, get: async () => snap(`${name}/${id}`) }; } }; },
    runTransaction(worker) {
      const result = queue.then(async () => {
        let writing = false; const pending = new Map();
        const tx = {
          get: async ref => { assert.equal(writing, false, 'reads must precede writes'); return snap(ref.key); },
          update(ref, patch) { writing = true; assert.ok(docs.has(ref.key)); pending.set(ref.key, applyPatch(docs.get(ref.key), patch)); },
          set(ref, value) { writing = true; pending.set(ref.key, structuredClone(value)); },
          create(ref, value) { writing = true; assert.ok(!docs.has(ref.key)); pending.set(ref.key, structuredClone(value)); }
        };
        const value = await worker(tx);
        for (const [key, data] of pending) docs.set(key, data);
        return value;
      });
      queue = result.catch(() => {}); return result;
    }
  };
}
const sample = () => ({ uid: 'u1', stats: { gold: 20, totalScore: 28, totalCorrect: 10 }, gameSettings: { focusedUnits: [{ path: '數學', detail: '方程式' }] } });
const W = require('../public/cultivation/weapon-dungeon-rules.js');
const dungeonWallet = 'tacticalBattlePlayers/u1';
const seedTickets = (db, tickets = 0) => db.docs.set(dungeonWallet, {weaponDungeonV1:{tickets, grantDay:W.day(now.getTime())}});
const tickets = db => db.docs.get(dungeonWallet)?.weaponDungeonV1?.tickets;
const ticketQuests = rules.PATH.filter(q=>q.reward.weaponDungeonTicket);
const beforeQuest = id => ({ version: 2, pathClaimed: rules.PATH.slice(0, rules.PATH.findIndex(q => q.id === id)).map(q => q.id) });
const withBattleProgress = db => db.docs.set(dungeonWallet,{trial:{best:10,stage:11},weaponDungeonV1:{tickets:0,grantDay:W.day(now.getTime()),clears:[28]}});
test('only level-five weapon path milestones award dungeon tickets', () => {
  assert.equal(rules.PATH.length,26);
  assert.ok(rules.PATH.every(q=>q.metric!=='raid'&&q.metric!=='dongtian'&&!Object.keys(q.reward.materials).length));
  assert.deepEqual(ticketQuests.map(q=>[q.id,q.reward.weaponDungeonTicket]),[['path-weapon-level-five-one',1],['path-weapon-level-five-two',2]]);
  assert.equal(rules.PATH.filter(q=>q.metric==='story').length,0);
  assert.ok(rules.DAILY.every(q=>!q.reward.weaponDungeonTicket));
});
test('complete path grants three dungeon tickets, retains existing draw tickets and prevents replay', async()=>{
  const user=sample();user.stats.totalScore=3000;user.stats.totalCorrect=100;user.soulboundDrawTickets=7;user.profile={educationLevel:'國中'};
  user.questProgress={totals:{solo:100,weaponUpgrade:3,meditation:1,battle:5,dongtian:1}};
  user.storyProgressV1={seen:Object.fromEntries(rules.PATH.filter(q=>q.chapterId).map(q=>[q.chapterId,true]))};
  const db=fakeDb(user);withBattleProgress(db);
  const M=require('../public/cultivation/manual-rules.js');
  db.docs.set('tacticalManuals/u1',{books:Object.fromEntries(M.BOOKS.slice(0,2).map(b=>[b.id,{exp:M.totalExpForLevel(5)}]))});
  db.docs.get(dungeonWallet).weaponDungeonV1.tickets=4;
  db.docs.set('worldImmortals/junior__ru-xian',{uid:'u1',cohort:'junior'});
  let expectedTickets=4;
  for(const q of rules.PATH){
    if(q.id==='path-immortal')assert.ok((await questTransaction(db,'u1',{kind:'promote',id:q.id},now)).promotion);
    const paid=await questTransaction(db,'u1',{kind:'path',id:q.id,weaponDungeonTicket:999},now);
    assert.equal(paid.awarded,true,q.id);
    assert.equal(paid.reward.weaponDungeonTicket,q.reward.weaponDungeonTicket);
    expectedTickets+=q.reward.weaponDungeonTicket||0;
    assert.equal(tickets(db),expectedTickets);
    assert.equal((await questTransaction(db,'u1',{kind:'path',id:q.id},now)).awarded,false);
  }
  assert.equal(tickets(db),7);assert.equal(db.docs.get('users/u1').soulboundDrawTickets,7);
  const final=await questTransaction(db,'u1',null,now);
  assert.equal(final.quests.path,null);assert.equal(final.quests.pathCompleted,26);
  assert.deepEqual(final.quests.pathTicketRewards,[]);
});
test('concurrent milestone claims award exactly once',async()=>{
  const {fakeDb:inventoryDb}=require('./helpers/inventory-db.cjs');
  const player=sample();player.stats.totalScore=119;player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:80,reserve:1};const db=inventoryDb(player);db.docs.set('questStates/u1',beforeQuest('path-golden'));seedTickets(db);db.retryNextTransaction();
  const results=await Promise.all(Array.from({length:5},()=>questTransaction(db,'u1',{kind:'path',id:'path-golden'},now)));
  assert.equal(results.filter(r=>r.awarded).length,1);assert.equal(tickets(db),0);
  assert.equal(db.docs.get('users/u1').stats.gold,220);
});
test('old paid and retired IDs are preserved but not shown or re-awarded',async()=>{
  const state={version:2,pathClaimed:[...rules.LEGACY_PATH.map(q=>q.id),'path-story-prologue-enter-sect','path-story-qi-five-dongtian'],
    pathTicketsClaimed:['path-golden','path-raid-ten','path-nascent','path-solo-hundred'],
    pathTicketAmounts:{'path-golden':1,'path-raid-ten':5,'path-nascent':3,'path-solo-hundred':5}};
  const db=fakeDb(sample(),state);seedTickets(db);
  const first=await questTransaction(db,'u1',null,now);
  assert.equal(first.quests.path.id,'path-trial-first');
  assert.equal(first.quests.pathCompleted,14);
  assert.deepEqual(first.quests.pathTicketRewards,[]);
  assert.equal((await questTransaction(db,'u1',{kind:'path',id:'path-foundation'},now)).awarded,false);
  assert.equal(tickets(db),0);
  const stored=db.docs.get('questStates/u1');
  assert.ok(stored.pathClaimed.includes('path-raid-ten'));
  assert.equal(stored.pathTicketAmounts['path-raid-ten'],5);
  assert.equal(stored.pathTicketAmounts['path-nascent'],3);
  assert.deepEqual((await questTransaction(db,'u1',null,now)).quests.pathTicketRewards,[]);
  await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-raid-ten'},now),/找不到/);
});
test('new battle objectives require server-owned clears, not client counters or merely opening the mode',async()=>{
  const user=sample();user.tacticalTrialV1={best:999};user.weaponDungeonV1={clears:[999]};
  const db=fakeDb(user,beforeQuest('path-trial-first'));
  await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-trial-first'},now),/尚未完成/);
  withBattleProgress(db);
  assert.equal((await questTransaction(db,'u1',{kind:'path',id:'path-trial-first'},now)).awarded,true);
  db.docs.set('questStates/u1',beforeQuest('path-weapon-dungeon-first'));
  db.docs.set(dungeonWallet,{trial:{best:10},weaponDungeonV1:{tickets:3,grantDay:W.day(now.getTime()),clears:[0]}});
  await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-weapon-dungeon-first'},now),/尚未完成/);
  withBattleProgress(db);
  assert.equal((await questTransaction(db,'u1',{kind:'path',id:'path-weapon-dungeon-first'},now)).awarded,true);
  assert.equal(tickets(db),0);
});
test('failed quest receipt writes roll back rewards; retries never grant tickets', async () => {
  const { fakeDb: inventoryDb } = require('./helpers/inventory-db.cjs');
  const player=sample();player.stats.totalScore=119;player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:80,reserve:1};const db = inventoryDb(player); const state = beforeQuest('path-golden'); db.docs.set('questStates/u1', state);
  seedTickets(db);
  const run = db.runTransaction;
  db.runTransaction = worker => run(tx => worker({ ...tx, set() { throw Error('database unavailable'); } }));
  await assert.rejects(questTransaction(db, 'u1', { kind: 'path', id: 'path-golden' }, now), /database unavailable/);
  assert.equal(tickets(db), 0);
  assert.equal(db.docs.get('users/u1').stats.gold, 20); assert.deepEqual(db.docs.get('questStates/u1'), state);
  db.runTransaction = run;
  await questTransaction(db, 'u1', { kind: 'path', id: 'path-golden' }, now);
  assert.equal(tickets(db),0);
  seedTickets(db);
  const replay = await questTransaction(db, 'u1', { kind: 'path', id: 'path-golden' }, now);
  assert.equal(replay.awarded,false); assert.equal(replay.weaponDungeonTickets,undefined);
});

test('unfinished or realm-locked quests cannot be claimed with caller-selected ticket amounts', async () => {
  const user = sample(); user.stats.totalScore = 79;
  const db = fakeDb(user, beforeQuest('path-golden'));
  await assert.rejects(questTransaction(db, 'u1', { kind: 'path', id: 'path-golden', weaponDungeonTicket: 999 }, now), /尚未完成/);
  await assert.rejects(questTransaction(db, 'u1', { kind: 'path', id: 'path-nascent', weaponDungeonTicket: 999 }, now), /尚未完成/);
  assert.equal(db.docs.get('users/u1').soulboundDrawTickets, undefined);
  assert.equal(tickets(db),undefined);
});




test('quest dates use Taiwan midnight, while totals survive daily resets', () => {
  assert.equal(rules.dateKey(new Date('2026-10-02T15:59:59Z')), '2026-10-02');
  assert.equal(rules.dateKey(new Date('2026-10-02T16:00:00Z')), '2026-10-03');
  let p = rules.recordEvent(null, 'solo', '2026-10-02');
  p = rules.recordEvent(p, 'solo', '2026-10-03');
  assert.equal(p.totals.solo, 2); assert.equal(p.daily.counts.solo, 1);
  assert.equal(rules.normalizeProgress(p, '2026-10-04').daily.counts.solo, 0);
  assert.throws(() => rules.recordEvent(p, 'forged'), /Unknown/);
});

test('all unlocked realm tasks are independent; existing achievements do not auto-claim', () => {
  const v = rules.view(sample(), {}, date);
  assert.equal(v.path.id, 'path-first-answer'); assert.equal(v.path.claimable, true);
  assert.equal(v.pathIndex, 0); assert.equal(v.daily.length, 4);
  assert.equal(v.daily.find(q => q.metric === 'solo').current, 0, 'lifetime answers are not today answers');
  assert.equal(rules.view(sample(), { version: 2, pathClaimed: rules.PATH.map(q => q.id) }, date).path, null);
});

test('retired raid objectives never appear in the new path even for old raid winners',async()=>{
  const user=sample();user.questProgress={totals:{raid:10}};
  const db=fakeDb(user,beforeQuest('path-nascent'));withBattleProgress(db);
  const next=await questTransaction(db,'u1',null,now);
  assert.equal(next.quests.path.id,'path-nascent');
  assert.equal(next.quests.pathTotal,rules.PATH.length);
  assert(next.quests.pathRows.every(q=>q.metric!=='raid'));
});

test('concurrent repeated path claims award exactly once and advance exactly one step', async () => {
  const db = fakeDb(sample(), { version: 2, pathClaimed: ['path-story-prologue-enter-sect'] });
  const r = await Promise.all(Array.from({ length: 5 }, () => questTransaction(db, 'u1', { kind: 'path', id: 'path-first-answer' }, now)));
  assert.equal(r.filter(x => x.awarded).length, 1);
  assert.equal(db.docs.get('users/u1').stats.gold, 50);
  assert.equal(db.docs.get('questStates/u1').pathIndex, 1);
  assert.equal(r.at(-1).quests.path.id, 'path-qi-five');
  await assert.rejects(questTransaction(db, 'u1', { kind: 'path', id: 'path-golden' }, now), /尚未完成/);
});

test('unfinished quests and forged reward values do not change balances or advance the chain', async () => {
  const user = sample(); user.stats.totalCorrect = 0; user.gameSettings.focusedUnits = [];
  const state = { version: 2, pathClaimed: ['path-story-prologue-enter-sect'] };
  const db = fakeDb(user, state);
  await assert.rejects(questTransaction(db, 'u1', { kind: 'path', id: 'path-first-answer', gold: 999999 }, now), /尚未完成/);
  assert.deepEqual(db.docs.get('users/u1'), user);
  assert.deepEqual(db.docs.get('questStates/u1'), state);
  await assert.rejects(questTransaction(db, 'u1', { kind: 'wrong', id: 'path-first-answer' }, now), /類型/);
  await assert.rejects(questTransaction(db, 'u1', { kind: 'daily', id: 'invented', date }, now), /找不到/);
});

test('daily rewards are independent, idempotent, and reset without resetting the path', async () => {
  const user = sample(); let p;
  for (let i = 0; i < 10; i++) p = rules.recordEvent(p, 'solo', date);
  user.questProgress = p;
  const db = fakeDb(user, { pathIndex: 8, dailyDate: date, dailyClaimed: [] });
  const a = await questTransaction(db, 'u1', { kind: 'daily', id: 'daily-solo-three', date }, now);
  const b = await questTransaction(db, 'u1', { kind: 'daily', id: 'daily-solo-ten', date }, now);
  const again = await questTransaction(db, 'u1', { kind: 'daily', id: 'daily-solo-three', date }, now);
  assert.equal(a.awarded, true); assert.equal(b.awarded, true); assert.equal(again.awarded, false);
  assert.equal(again.balances.gold, 140); assert.equal(again.balances.totalScore, 30);
  assert.equal(again.quests.pathCompleted, 5);
  const tomorrow = new Date('2026-10-02T16:00:01Z');
  const fresh = await questTransaction(db, 'u1', null, tomorrow);
  assert.equal(fresh.quests.daily[0].current, 0); assert.equal(fresh.quests.daily[0].claimed, false);
  assert.equal(fresh.quests.pathCompleted, 5);
  assert.deepEqual(fresh.quests.pathRows.filter(q=>q.claimed).map(q=>q.id),again.quests.pathRows.filter(q=>q.claimed).map(q=>q.id));
  await assert.rejects(questTransaction(db, 'u1', { kind: 'daily', id: 'daily-solo-three', date }, tomorrow), /跨日/);
  const remote = db.docs.get('users/u1');
  remote.questProgress = rules.recordEvent(remote.questProgress, 'solo', '2026-10-03');
  remote.questProgress = rules.recordEvent(remote.questProgress, 'solo', '2026-10-03');
  remote.questProgress = rules.recordEvent(remote.questProgress, 'solo', '2026-10-03');
  const next = await questTransaction(db, 'u1', { kind: 'daily', id: 'daily-solo-three', date: '2026-10-03' }, tomorrow);
  assert.equal(next.awarded, true); assert.equal(next.balances.gold, 180);
});

test('realm locks prevent activity rewards before foundation; meditation uses its persisted date', async () => {
  const user = sample(); user.stats.totalScore = 5;
  user.questProgress = rules.recordEvent(null, 'battle', date);
  user.dailyMeditation = { lastDate: date, totalDays: 1 };
  const v = rules.view(user, {}, date);
  assert.equal(v.daily.find(q => q.id === 'daily-battle').claimable, false);
  assert.equal(v.daily.find(q => q.id === 'daily-meditation').claimable, true);
  await assert.rejects(questTransaction(fakeDb(user), 'u1', { kind: 'daily', id: 'daily-battle', date }, now), /尚未完成/);
});

test('raid quest deposits stamps without overwriting other inventory', async () => {
  const user = sample(); user.questProgress = rules.recordEvent(null, 'raid', date);
  user.materialSystem = { inventory: { 'qi-spirit-iron': 5, 'raid-refine-key-ii': 2 }, equipped: 'unchanged' };
  const db = fakeDb(user);
  const r = await questTransaction(db, 'u1', { kind: 'daily', id: 'daily-raid', date }, now);
  assert.equal(r.awarded, true); assert.equal(r.materials['raid-refine-key-ii'], 3);
  assert.equal(db.docs.get('users/u1').materialSystem.inventory['qi-spirit-iron'], 5);
  assert.equal(db.docs.get('users/u1').materialSystem.equipped, 'unchanged');
});

test('existing battle, raid, and cave settlements record activities only on first claim', async () => {
  const battle = require('../battle-reward-api.cjs').__test;
  const cave = require('../dongtian-settlement-api.cjs').__test;
  const raid = require('../raid-reward-api.cjs').__test;
  const db = fakeDb(sample());
  const fieldValue = { serverTimestamp: () => 1, increment: n => ({ __increment: n }) };
  // The Firebase FieldValue implementation is used by battle and cave and can
  // be recognized by the fake patcher without changing production code.
  await battle.awardBattle(db, 'u1', 'room_12345678', { outcome: 'draw', gold: 0, cultivation: 0, role: 'host' });
  await battle.awardBattle(db, 'u1', 'room_12345678', { outcome: 'draw', gold: 0, cultivation: 0, role: 'host' });
  assert.equal(db.docs.get('users/u1').questProgress.totals.battle, 1);
  const won = { finishedAtMs: now.getTime(), partySize: 1, totalDamage: 100, bossMaxHp: 100 };
  await raid.awardRaidReward(db, 'u1', 'raid_12345678', won, { fieldValue });
  await raid.awardRaidReward(db, 'u1', 'raid_12345678', won, { fieldValue });
  assert.equal(db.docs.get('users/u1').questProgress.totals.raid, 1);
  // Replayed cave completion: no currency/spirit update, but a new receipt
  // counts this finished run exactly once.
  db.docs.set('dongtianPlays/u1__cave1', { completed: true, learningRewardV2:{version:2,masteredKeys:[],creditedCorrect:0,goldPaid:30,soulClaimed:false,ownerRewardClaimed:true} });
  const u = db.docs.get('users/u1'); u.stats.totalScore = 10;
  const e = { id: 'eligible1', dongtianId: 'cave1', runId: 'run1', ownerUid: 'u1', correct: 0, total: 1 };
  await cave.awardProgress(db, 'u1', e); await cave.awardProgress(db, 'u1', e);
  assert.equal(db.docs.get('users/u1').questProgress.totals.dongtian, 1);
});

test('quest endpoint rejects absent or wrong-project authentication and takes UID only from token', async () => {
  const db = fakeDb(sample());
  function response() { return { code: 200, set() {}, status(c) { this.code = c; return this; }, json(x) { this.body = x; return this; } }; }
  let token = { uid: 'u1', aud: 'wrong', iss: '' };
  const handler = createHandler({ resolveA: () => ({ db, auth: { verifyIdToken: async () => token } }), now: () => now });
  let res = response(); await handler({ get: () => '' }, res); assert.equal(res.code, 401);
  res = response(); await handler({ get: () => 'Bearer token' }, res); assert.equal(res.code, 401);
  token = { uid: 'u1', aud: PROJECT_IDS.A, iss: 'https://securetoken.google.com/' + PROJECT_IDS.A };
  res = response(); await handler({ get: () => 'Bearer token', body: { uid: 'someone-else' } }, res);
  assert.equal(res.code, 200); assert.equal(res.body.quests.path.id, 'path-first-answer');
});

test('story playback and old story receipts are independent of the active path',async()=>{
  const user=sample(),ids=['path-story-prologue-enter-sect','path-story-qi-five-dongtian'];
  const db=fakeDb(user,{version:2,pathClaimed:ids});
  assert.equal(rules.view(user,{},date).path.id,'path-first-answer');
  assert.ok(rules.view(user,{},date).path.claimable);
  assert.equal(rules.view(user,{pathClaimed:ids},date).pathCompleted,0);
  for(const id of ids)await assert.rejects(questTransaction(db,'u1',{kind:'path',id},now),/找不到/);
  const result=await questTransaction(db,'u1',{kind:'path',id:'path-first-answer'},now);
  assert.equal(result.awarded,true);
  assert.equal(result.quests.pathCompleted,1);
  assert.equal(result.quests.path.id,'path-qi-five');
  assert.ok(ids.every(id=>db.docs.get('questStates/u1').pathClaimed.includes(id)));
  assert.equal(db.docs.get('users/u1').stats.gold,50);
});
test('legacy numeric indices preserve receipts and skip removed story quests',()=>{
  const user=sample();
  const a=rules.view(user,{pathIndex:8,dailyDate:date,dailyClaimed:['daily-solo-three']},date);
  assert.equal(a.pathCompleted,5);
  assert.equal(a.path.id,'path-trial-first');
  assert.equal(a.daily.find(q=>q.id==='daily-solo-three').claimed,true);
  assert.equal(rules.view(user,{pathIndex:21},date).pathCompleted,14);
});

 test('optional Dongtian activity never appears as an active quest or grants quest rewards',async()=>{
 const user=sample();user.questProgress=rules.recordEvent({},'dongtian',date);
 const db=fakeDb(user,{pathClaimed:['path-cave']});
 const v=await questTransaction(db,'u1',null,now);
 for(const q of [...v.quests.pathRows,...v.quests.daily,...v.quests.weekly,...v.quests.commissions])assert.notEqual(q.metric,'dongtian');
 await assert.rejects(questTransaction(db,'u1',{kind:'daily',id:'daily-dongtian',date},now),/找不到/);
 assert.equal(db.docs.get('users/u1').stats.gold,20);
 assert.ok(db.docs.get('questStates/u1').pathClaimed.includes('path-cave'));
});

test('all conditions unlock promotion before any rewards are claimed, and old rewards remain payable',async()=>{
 const user=sample();user.stats.totalScore=19;user.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:0,reserve:8};
 const db=fakeDb(user);
 const needed=rules.pathPrerequisites(20,{}).map(q=>q.id);
 const before=await questTransaction(db,'u1',null,now);
 assert.equal(before.quests.realmGate.next.ready,false);
 assert.ok(before.quests.realmGate.next.missingTasks.some(q=>q.id==='path-meditation'));
 await assert.rejects(questTransaction(db,'u1',{kind:'promote',id:'path-foundation'},now),/晉升條件/);
 db.docs.get('users/u1').questProgress={totals:{weaponUpgrade:3,meditation:1}};
 const ready=await questTransaction(db,'u1',null,now);
 assert.equal(ready.quests.realmGate.next.ready,true);
 assert.equal(ready.quests.pathCompleted,0);
 assert.equal(ready.quests.pathRows.find(q=>q.id==='path-foundation').realmLocked,true);
 await assert.rejects(questTransaction(db,'u1',{kind:'promote',id:'path-golden'},now),/晉升條件/);
 const promoted=await questTransaction(db,'u1',{kind:'promote',id:'path-foundation'},now);
 assert.deepEqual(promoted.promotion,{from:'path-qi-five',to:'path-foundation'});
 assert.equal(promoted.balances.totalScore,27);
 assert.equal(promoted.balances.gold,20);
 assert.equal(promoted.quests.pathCompleted,0);
 assert.deepEqual(db.docs.get('questStates/u1').pathClaimed,[]);
 assert.deepEqual(db.docs.get('questStates/u1').pathSatisfied,needed);
 assert.equal(promoted.quests.pathRows.find(q=>q.id==='path-foundation').realmLocked,false);
 await assert.rejects(questTransaction(db,'u1',{kind:'promote',id:'path-foundation'},now),/晉升條件/);
 // Proven tasks stay claimable even if effective cultivation later falls.
 db.docs.get('users/u1').stats.totalScore=18;
 const after=await questTransaction(db,'u1',null,now);
 assert.ok(after.quests.pathRows.filter(q=>needed.includes(q.id)).every(q=>q.complete&&q.claimable));
 for(const id of needed){
  assert.equal((await questTransaction(db,'u1',{kind:'path',id},now)).awarded,true);
  assert.equal((await questTransaction(db,'u1',{kind:'path',id},now)).awarded,false);
 }
 assert.equal(db.docs.get('questStates/u1').pathClaimed.length,needed.length);
 assert.equal(db.docs.get('users/u1').stats.gold,140);
});

test('independent tasks can be claimed in reverse order while future realms and promotion stay locked',async()=>{
 const player=sample();player.stats.totalScore=19;
 player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:0,reserve:65};
 player.questProgress={totals:{weaponUpgrade:3,meditation:1,solo:10,battle:1}};
 const db=fakeDb(player);withBattleProgress(db);
 const qi=rules.PATH.filter(q=>rules.PATH_STAGE[q.id].score===0);
 const initial=await questTransaction(db,'u1',null,now);
 assert.ok(qi.length>1);
 assert.ok(initial.quests.pathRows.filter(q=>q.realmStage==='path-qi-five').every(q=>q.claimable&&!q.sequenceLocked));
 assert.ok(initial.quests.pathRows.filter(q=>q.realmStage==='path-foundation').every(q=>q.realmLocked&&!q.claimable));
 await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-trial-first'},now),/尚未完成/);
 for(const q of qi.slice(1).reverse()){
  const result=await questTransaction(db,'u1',{kind:'path',id:q.id},now);
  assert.equal(result.awarded,true,q.id);
  assert.equal(result.quests.path.id,qi[0].id);
  assert.equal(result.quests.realmGate.next.ready,true);
  assert.equal((await questTransaction(db,'u1',{kind:'path',id:q.id},now)).awarded,false);
 }
 const final=await questTransaction(db,'u1',{kind:'path',id:qi[0].id},now);
 assert.equal(final.quests.realmGate.next.ready,true);
 assert.equal(final.balances.totalScore,19);
 assert.ok(final.quests.pathRows.filter(q=>q.realmStage==='path-foundation').every(q=>q.realmLocked&&!q.claimable));
 const promoted=await questTransaction(db,'u1',{kind:'promote',id:'path-foundation'},now);
 assert.ok(promoted.quests.pathRows.filter(q=>q.realmStage==='path-foundation').every(q=>!q.realmLocked));
 assert.ok(promoted.quests.pathRows.filter(q=>q.realmStage==='path-golden').every(q=>q.realmLocked&&!q.claimable));
 const foundation=rules.PATH.filter(q=>rules.PATH_STAGE[q.id].id==='path-foundation');
 const later=foundation.at(-1);
 assert.equal((await questTransaction(db,'u1',{kind:'path',id:later.id},now)).awarded,true);
});

test('settings-only path task is retired without erasing receipts or blocking cultivation promotion',async()=>{
 const player=sample();delete player.gameSettings;
 player.stats.totalScore=19;player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:0,reserve:1};
 player.questProgress={totals:{weaponUpgrade:3,meditation:1}};
 const ids=rules.pathPrerequisites(20,{}).map(q=>q.id);
 assert.deepEqual(ids,['path-first-answer','path-qi-five','path-meditation']);
 const db=fakeDb(player,{pathClaimed:['path-scope']});
 const before=await questTransaction(db,'u1',null,now);
 assert.ok(before.quests.pathRows.every(q=>q.id!=='path-scope'));
 assert.equal(before.quests.pathCompleted,0);
 await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-scope'},now),/找不到/);
 for(const id of ids)assert.equal((await questTransaction(db,'u1',{kind:'path',id},now)).awarded,true);
 assert.ok(db.docs.get('questStates/u1').pathClaimed.includes('path-scope'));
 assert.ok((await questTransaction(db,'u1',{kind:'promote',id:'path-foundation'},now)).promotion);
});

test('retired duel path task does not block Golden Core promotion and old receipts remain',async()=>{
 const player=sample();player.stats.totalScore=79;player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:20,reserve:1};
 const needed=rules.pathPrerequisites(80,{}).map(q=>q.id);
 assert.ok(!needed.includes('path-duel'));
 const db=fakeDb(player,{pathClaimed:needed});
 const v=await questTransaction(db,'u1',null,now);
 assert.ok(v.quests.pathRows.every(q=>q.metric!=='battle'));
 assert.equal(v.quests.realmGate.next.ready,true);
 await assert.rejects(questTransaction(db,'u1',{kind:'path',id:'path-duel'},now),/找不到/);
 assert.ok((await questTransaction(db,'u1',{kind:'promote',id:'path-golden'},now)).promotion);
 assert.ok(rules.normalizeState({pathClaimed:['path-duel']}).pathClaimed.includes('path-duel'));
});

test('weapon milestones count distinct owned weapons from authoritative EXP and require the proper realm',async()=>{
 const M=require('../public/cultivation/manual-rules.js'),[a,b]=M.BOOKS;
 const player=sample();player.stats.totalScore=79;player.stats.realmDungeonGateV1={version:2,manualPromotion:true,highestScore:20,reserve:41};
 player.tacticalManuals={books:{[a.id]:{exp:99999},[b.id]:{exp:99999}}};
 const one='path-weapon-level-five-one',two='path-weapon-level-five-two',prior=rules.pathPrerequisites(80,{}).map(q=>q.id).filter(id=>id!==one);
 const db=fakeDb(player,{pathClaimed:prior});
 const row=(v,id)=>v.quests.pathRows.find(q=>q.id===id);
 assert.equal(row(await questTransaction(db,'u1',null,now),one).current,0);
 await assert.rejects(questTransaction(db,'u1',{kind:'path',id:one},now),/尚未完成/);
 db.docs.set('tacticalManuals/u1',{books:{[a.id]:{exp:M.totalExpForLevel(5)},[b.id]:{exp:M.totalExpForLevel(5)-1}}});
 let v=await questTransaction(db,'u1',null,now);
 assert.equal(row(v,one).claimable,true);assert.equal(row(v,two).current,1);assert.equal(row(v,two).realmLocked,true);
 assert.equal((await questTransaction(db,'u1',{kind:'path',id:one},now)).awarded,true);
 assert.equal((await questTransaction(db,'u1',{kind:'path',id:one},now)).awarded,false);
 assert.ok((await questTransaction(db,'u1',{kind:'promote',id:'path-golden'},now)).promotion);
 db.docs.get('tacticalManuals/u1').books[b.id].exp=M.totalExpForLevel(5);
 v=await questTransaction(db,'u1',null,now);
 assert.equal(row(v,two).current,2);assert.equal(row(v,two).claimable,true);
 assert.equal((await questTransaction(db,'u1',{kind:'path',id:two},now)).awarded,true);
});

test('weapon upgrade path requires three real paid upgrades and preserves old claimed receipts',async()=>{
 const API=require('../tactical-combat-api.cjs').__test,M=require('../public/cultivation/manual-rules.js');
 const {database}=require('./helpers/tactical-db.cjs');const db=database({totalScore:19}),uid='u1',userKey='users/'+uid;
 const user=db.records.get(userKey);user.stats.gold=100000;user.questProgress={totals:{meditation:20}};
 const bookId='sword-wind';db.records.set(API.MANUALS+'/'+uid,M.weaponize({books:{[bookId]:{exp:0}},weaponIds:[bookId,null],starterClaimed:true}));
 const row=async()=> (await questTransaction(db,uid)).quests.pathRows.find(q=>q.id==='path-meditation');
 assert.equal((await row()).current,0);assert.equal((await row()).destination,'weaponTraining');
 for(let i=1;i<=3;i++){
   const book=M.normalize(db.records.get(API.MANUALS+'/'+uid)).books[bookId],quote=M.upgradeQuote(book.exp);
   const input={bookId,targetLevel:quote.targetLevel,expectedGold:quote.gold};
   await assert.rejects(API.upgradeManual(db,uid,{...input,expectedGold:-1}),/升級費用/);
   assert.equal((await row()).current,i-1);
   await Promise.all([API.upgradeManual(db,uid,input),API.upgradeManual(db,uid,input)]);
   assert.equal((await row()).current,i);
 }
 assert.equal((await row()).claimable,true);
 assert.equal((await questTransaction(db,uid,{kind:'path',id:'path-meditation'})).awarded,true);
 assert.equal((await questTransaction(db,uid,{kind:'path',id:'path-meditation'})).awarded,false);
 const legacy=rules.view({stats:{totalScore:19}},{pathClaimed:['path-meditation']});
 assert.equal(legacy.pathRows.find(q=>q.id==='path-meditation').claimed,true);
 assert.equal(rules.DAILY.find(q=>q.id==='daily-meditation').metric,'meditation');
});

test('level-five rewards verify different owned weapons and grant tickets exactly once even above daily cap',async()=>{
 const user=sample();user.stats.totalScore=120;
 const db=fakeDb(user);seedTickets(db,5);
 const M=require('../public/cultivation/manual-rules.js'),books=M.BOOKS.slice(0,2),id1='path-weapon-level-five-one',id2='path-weapon-level-five-two';
 db.docs.set('tacticalManuals/u1',{books:{[books[0].id]:{exp:M.totalExpForLevel(5)}}});
 await assert.rejects(questTransaction(db,'u1',{kind:'path',id:id2},now),/尚未完成/);
 const first=await Promise.all(Array.from({length:3},()=>questTransaction(db,'u1',{kind:'path',id:id1,weaponDungeonTicket:999},now)));
 assert.equal(first.filter(r=>r.awarded).length,1);assert.equal(tickets(db),6);
 db.docs.get('tacticalManuals/u1').books[books[1].id]={exp:M.totalExpForLevel(5)};
 const second=await questTransaction(db,'u1',{kind:'path',id:id2},now);
 assert.equal(second.reward.weaponDungeonTicket,2);assert.equal(second.weaponDungeonTickets,8);
 assert.equal((await questTransaction(db,'u1',{kind:'path',id:id2},now)).awarded,false);
 assert.equal(tickets(db),8);assert.equal(db.docs.get('questStates/u1').pathTicketAmounts[id1],1);assert.equal(db.docs.get('questStates/u1').pathTicketAmounts[id2],2);
});
