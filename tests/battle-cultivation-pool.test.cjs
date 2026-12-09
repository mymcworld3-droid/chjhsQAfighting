'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const rules = require('../public/cultivation/battle-cultivation-rules.js');
const Growth = require('../public/cultivation/nascent-growth.js');
const api = require('../battle-reward-api.cjs').__test;
const room = (patch = {}) => ({ modeVersion: 2, battleCultivationVersion: 1, battleCultivationLedger: {},
  status: 'finished', winner: 'h', round: 1, maxRounds: 15,
  host: { uid: 'h', totalScore: 10 }, guest: { uid: 'g', totalScore: 80 }, ...patch });

test('both correct answers contribute even when the second player dies before attacking', () => {
  const r = room({ battleCultivationLedger: { 1: { host: true, guest: true } }, battleLog: [{ actorRole: 'host' }] });
  assert.deepEqual(rules.summary(r), { host: 1, guest: 2, pool: 3 });
  assert.equal(api.battleReward(r, 'h').cultivation, 3);
  assert.equal(api.battleReward(r, 'g').cultivation, 1.5);
  assert.equal(api.battleReward(r, 'h').gold, 500);
  assert.equal(api.battleReward(r, 'g').gold, 200);
});

test('each correct answer contributes its base and nascent cultivation bonus before splitting the pool', () => {
  const r = room({round:2,battleCultivationLedger:{1:{host:true,guest:true},2:{host:true,guest:false}}});
  r.host.cultivationBonus=3;r.guest.cultivationBonus=1;
  r.host.nascentSoulSuppressed=true;
  assert.deepEqual(rules.summary(r),{host:8,guest:3,pool:11});
  assert.equal(rules.battleReward(r,'h').cultivation,11);
  assert.equal(rules.battleReward(r,'g').cultivation,5.5);
  assert.equal(rules.answerCultivation({...r.guest,cultivationBonus:999}),12);
  for(const invalid of [-10,NaN,Infinity,'invalid'])assert.equal(rules.answerCultivation({...r.guest,cultivationBonus:invalid}),2);
  r.battleCultivationLedger={1:{host:false,guest:false},2:{host:false,guest:false}};
  assert.equal(rules.summary(r).pool,0,'wrong answers cannot grant a flat end-of-battle bonus');
});

test('per-round ledger survives answer clearing, duplicate submissions and truncated combat logs', () => {
  let r = room({ status: 'playing' });
  for (let i = 1; i <= 15; i++) {
    r.round = i;
    r.battleCultivationLedger = rules.recordAnswer(r, 'host', true);
    r.battleCultivationLedger = rules.recordAnswer(r, 'host', false);
    r.battleCultivationLedger = rules.recordAnswer(r, 'guest', i % 2 === 1);
  }
  r.battleLog = []; r.host.answerRound = null; r.guest.answerRound = null;
  assert.deepEqual(rules.summary(r), { host: 15, guest: 16, pool: 31 });
  assert.equal(Object.keys(r.battleCultivationLedger).length, 15);
});

test('wrong answers, timeouts, malformed and future entries grant no cultivation', () => {
  const r = room({ battleCultivationLedger: { 0: { host: true }, 1: { host: false, guest: 900 }, 2: { host: true }, 99: { guest: true } } });
  r.guest.answerRound = 1; r.guest.answerCorrect = true; r.guest.timedOut = true;
  assert.equal(rules.summary(r).pool, 0);
  assert.equal(api.battleReward(r, 'h').cultivation, 0);
  assert.deepEqual(rules.recordAnswer(r, 'outsider', true), r.battleCultivationLedger);
  assert.deepEqual(rules.recordAnswer({ ...r, round: 16 }, 'host', true), r.battleCultivationLedger);
});

test('forfeit and disconnect include the current submitted answer exactly once', () => {
  for (const finishReason of ['forfeit', 'disconnect']) {
    const r = room({ round: 2, finishReason, battleCultivationLedger: { 1: { host: true, guest: false } } });
    r.guest.answerRound = 2; r.guest.answerCorrect = true;
    assert.equal(rules.summary(r).pool, 3);
    r.battleCultivationLedger = rules.recordAnswer(r, 'guest', true);
    assert.equal(rules.summary(r).pool, 3);
    r.host.answerRound = 1; r.host.answerCorrect = true;
    assert.equal(rules.summary(r).pool, 3);
  }
});

test('draws split the pool exactly; old rooms and invalid participants retain their guards', () => {
  const r = room({ winner: 'draw', battleCultivationLedger: { 1: { host: true, guest: true } } });
  for (const uid of ['h', 'g']) {
    assert.equal(api.battleReward(r, uid).cultivation, 1.5);
    assert.equal(api.battleReward(r, uid).gold, 0);
  }
  assert.equal(api.battleReward(room({ battleCultivationVersion: undefined }), 'h').cultivation, 5);
  assert.equal(api.battleReward(r, 'outsider'), null);
  assert.equal(api.battleReward({ ...r, status: 'playing' }, 'h'), null);
  assert.equal(api.battleReward({ ...r, winner: 'outsider' }, 'h'), null);
  assert.equal(api.battleReward({ ...r, guest: { uid: 'h' } }, 'h'), null);
});

function memoryDb() {
  const docs = new Map(['h', 'g'].map(uid => ['users/' + uid, { uid, stats: { totalScore: 10, gold: 0 } }]));
  let queue = Promise.resolve();
  const snap = ref => ({ exists: docs.has(ref.key), data: () => structuredClone(docs.get(ref.key)) });
  const db = { collection: name => ({ doc: id => ({ key: name + '/' + id }) }),
    runTransaction(worker) {
      const job = queue.then(async () => {
        const pending = new Map(); let writing = false;
        const value = await worker({ get: async ref => { assert.equal(writing, false); return snap(ref); },
          update(ref, patch) {
            writing = true; const data = structuredClone(docs.get(ref.key));
            for (const [key, val] of Object.entries(patch)) {
              const path = key.split('.'); let target = data;
              for (const part of path.slice(0, -1)) target = target[part] ||= {};
              target[path.at(-1)] = val;
            }
            pending.set(ref.key, data);
          },
          set(ref, data, options) {
            writing = true;
            const previous = pending.get(ref.key) || docs.get(ref.key) || {};
            pending.set(ref.key, structuredClone(options?.merge ? { ...previous, ...data } : data));
          },
          create(ref, data) { writing = true; assert.ok(!docs.has(ref.key) && !pending.has(ref.key)); pending.set(ref.key, structuredClone(data)); }
        });
        for (const [key, data] of pending) docs.set(key, data);
        return value;
      }); queue = job.catch(() => {}); return job;
    } };
  return { db, docs };
}

test('concurrent winner/loser claims and retries deposit their pooled amounts once', async () => {
  const { db, docs } = memoryDb();
  const r = room({ battleCultivationLedger: { 1: { host: true, guest: true } } });
  const awards = await Promise.all(['h', 'g', 'h', 'g', 'h'].map(uid => api.awardBattle(db, uid, 'room12345', api.battleReward(r, uid))));
  assert.equal(awards.filter(a => a.awarded).length, 2);
  assert.equal(docs.get('users/h').stats.totalScore, 13);
  assert.equal(docs.get('users/g').stats.totalScore, 11.5);
  assert.equal(docs.get('users/h').stats.gold, 500);
  assert.equal(docs.get('users/g').stats.gold, 200);
  assert.equal(docs.get('users/g').stats.battleMatches, 1);
  const retry = await api.awardBattle(db, 'g', 'room12345', { role: 'guest', outcome: 'loss', gold: 999, cultivation: 999 });
  assert.equal(retry.cultivationAdded, 1.5); assert.equal(retry.goldAdded, 200);
  const flows = [...docs.entries()].filter(([key, data]) => key.startsWith('playerAnalyticsEvents/') && data.type === 'economy_flow').map(([, data]) => data);
  assert.equal(flows.length, 2, 'each first claim records exactly one economic flow; retries never add flows');
  assert.deepEqual(flows.map(data => data.amounts.gold).sort((a,b) => a-b), [200,500]);
  assert.ok(flows.every(data => data.source === 'legacyDuel' && !Object.hasOwn(data, 'uid')));
  assert.equal(flows.find(data => data.amounts.gold === 500).amounts.cultivation, 3);
  assert.equal(flows.find(data => data.amounts.gold === 200).amounts.cultivation, 1.5);
  const samples=[...docs.values()].filter(data=>data.type==='battle_completed');
  assert.equal(samples.length,2,'both settlement projections are atomic and unique');
  assert.deepEqual(samples.map(x=>x.outcome).sort(),['loss','win']);
  assert.equal([...docs.values()].filter(x=>x.verifiedBattles===1).length,2);
});

function nascentUser(uid,level,patch={}) {
  return {uid,stats:{totalScore:120,gold:0},cultivationTraining:{coreEnabled:true,equippedCore:{type:'sword',grade:1}},
    nascentSoulGrowth:{version:1,branches:{cultivation:level}},...patch};
}
function nascentRoom(patch={}) {
  return room({round:2,host:{uid:'h',totalScore:120,cultivationBonus:999},guest:{uid:'g',totalScore:120,cultivationBonus:999},
    battleCultivationSummary:{host:99999,guest:99999,pool:199998},
    battleCultivationLedger:{1:{host:true,guest:true},2:{host:true,guest:true}},...patch});
}

test('server pays trusted nascent contributions for wins, losses and draws, once per player', async () => {
  for(const winner of ['h','draw']) {
    const {db,docs}=memoryDb(),r=nascentRoom({winner});
    docs.set('users/h',nascentUser('h',3));docs.set('users/g',nascentUser('g',1));
    const awards=await Promise.all(['h','g','h','g'].map(uid=>api.awardBattle(db,uid,'room12345',api.battleReward(r,uid),r)));
    assert.equal(awards.filter(a=>a.awarded).length,2);
    for(const award of awards) {
      assert.equal(award.cultivationPool,14);assert.equal(award.hostCultivation,8);assert.equal(award.guestCultivation,6);
      assert.equal(award.cultivationAdded,award.outcome==='win'?14:7);
    }
    assert.equal(docs.get('users/h').stats.totalScore,winner==='h'?134:127);
    assert.equal(docs.get('users/g').stats.totalScore,127);
  }
});

test('either player can claim first; later upgrades, resets and retries retain the same settled pool', async () => {
  for(const first of ['h','g']) {
    const {db,docs}=memoryDb(),r=nascentRoom(),second=first==='h'?'g':'h';
    docs.set('users/h',nascentUser('h',3));docs.set('users/g',nascentUser('g',1));
    await api.awardBattle(db,first,'room12345',api.battleReward(r,first),r);
    docs.get('users/h').nascentSoulGrowth.branches.cultivation=0;
    docs.get('users/g').nascentSoulGrowth.branches.cultivation=10;
    const award=await api.awardBattle(db,second,'room12345',api.battleReward(r,second),r);
    assert.equal(award.cultivationPool,14);
    assert.equal(award.cultivationAdded,second==='h'?14:7);
    const retry=await api.awardBattle(db,first,'room12345',api.battleReward(r,first),r);
    assert.equal(retry.awarded,false);assert.equal(retry.cultivationPool,14);
    assert.equal(docs.get('users/h').stats.totalScore,134);assert.equal(docs.get('users/g').stats.totalScore,127);
  }
});

test('server enforces nascent unlock, equipped core and enabled conditions; zero correct grants zero', async () => {
  for(const user of [nascentUser('h',10,{stats:{totalScore:119,gold:0}}),
    nascentUser('h',10,{cultivationTraining:{coreEnabled:false,equippedCore:{type:'sword'}}}),
    nascentUser('h',10,{cultivationTraining:{}})]) {
    const {db,docs}=memoryDb(),r=nascentRoom();docs.set('users/h',user);
    const award=await api.awardBattle(db,'h','room12345',api.battleReward(r,'h'),r);
    assert.equal(award.hostCultivation,4,'ineligible host gets only base cultivation');
  }
  const {db,docs}=memoryDb(),r=nascentRoom({battleCultivationLedger:{1:{host:false,guest:false},2:{host:false,guest:false}}});
  docs.set('users/h',nascentUser('h',10));docs.set('users/g',nascentUser('g',10));
  const award=await api.awardBattle(db,'h','room12345',api.battleReward(r,'h'),r);
  assert.equal(award.cultivationAdded,0);assert.equal(docs.get('users/h').stats.totalScore,120);
  assert.equal(Growth.cultivation(nascentUser('h',10),'battle'),5);
});

test('reward endpoint publishes the authoritative pool and ignores room and request bonus overrides', async () => {
  const {PROJECT_IDS}=require('../firebase-admin-projects.cjs');
  const {db,docs}=memoryDb(),r=nascentRoom();let payload,marker;
  docs.set('users/h',nascentUser('h',3));docs.set('users/g',nascentUser('g',1));
  const handler=api.createHandler({
    resolveA:()=>({db,auth:{verifyIdToken:async()=>({uid:'h',aud:PROJECT_IDS.A,iss:'https://securetoken.google.com/'+PROJECT_IDS.A})}}),
    resolveC:()=>({db:{collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>r}),update:async patch=>{marker=patch;}})})}})
  });
  await handler({body:{roomId:'room12345',cultivationBonus:999999,cultivationPool:999999},get:()=> 'Bearer test-token'},
    {set(){},status(){return this;},json:data=>{payload=data;}});
  assert.equal(payload.ok,true);assert.equal(payload.cultivationAdded,14);
  assert.deepEqual(marker.battleCultivationSummary,{host:8,guest:6,pool:14});
  assert.equal(docs.get('users/h').stats.totalScore,134);
});

test('browser applies the actual server reward and settled pool instead of adding the preview bonus again', async () => {
  const source=readFileSync(require.resolve('../public/cultivation/battle-mode-v2.js'),'utf8');
  const start=source.indexOf('  async function recordBattleResult('),end=source.indexOf('  function onRoomSnapshot(',start);
  const local=nascentUser('h',3),state={roomId:'room12345',room:nascentRoom()};let calls=0;
  const context={state,me:()=>({uid:'h'}),userData:()=>local,CustomEvent:class{},window:{dispatchEvent(){}},
    rewardRepository:{claimBattle:async()=>{calls++;return {awarded:true,outcome:'win',goldAdded:500,cultivationAdded:16,cultivationPool:16,hostCultivation:10,guestCultivation:6};}}};
  vm.runInNewContext(source.slice(start,end)+'\nthis.record=recordBattleResult;',context);
  const award=await context.record(state.room);
  assert.equal(award.cultivationSummary.pool,16);assert.equal(state.room.battleCultivationSummary.pool,16);
  assert.equal(local.stats.totalScore,136);assert.equal(local.stats.gold,500);
  await context.record(state.room);assert.equal(calls,1);assert.equal(local.stats.totalScore,136);
});

test('actual browser submit transaction preserves both players and rejects replayed answers', async () => {
  const source = readFileSync(require.resolve('../public/cultivation/battle-mode-v2.js'), 'utf8');
  const start = source.indexOf('  async function submitAnswer(choice) {');
  const end = source.indexOf('  async function timeoutMissingAnswer', start);
  let live = room({ status: 'playing', currentQuestion: { id: 'q1', ans: 0 } });
  let updates = 0;
  const context = vm.createContext({ cultivationRules: rules, console, window: {},
    state: { roomId: 'room12345', role: 'host', room: live }, nowMs: () => 1000,
    db: () => ({}), roomRef: () => ({}), playerForRole: (r, role) => r[role], otherRole: role => role === 'host' ? 'guest' : 'host',
    hasSubmittedAnswer: (p, n) => p.answerRound === n && typeof p.answerCorrect === 'boolean',
    renderQuestion() {}, showCorrectAnswerFeedback() {}, toast() {}, me: () => ({ uid: 'h' }), serverTimestamp: () => 1000,
    runTransaction: async (_, worker) => worker({ get: async () => ({ exists: () => true, data: () => structuredClone(live) }),
      update(_, patch) {
        updates++;
        for (const [key, value] of Object.entries(patch)) {
          const path = key.split('.'); let target = live;
          for (const part of path.slice(0, -1)) target = target[part];
          target[path.at(-1)] = value;
        }
      } })
  });
  vm.runInContext(source.slice(start, end) + '\nthis.submit = submitAnswer;', context);
  await context.submit(0);
  context.state.role = 'guest'; context.state.pendingAnswer = null;
  await context.submit(0);
  context.state.pendingAnswer = null;
  await context.submit(1);
  assert.equal(updates, 2);
  assert.equal(rules.summary(live).pool, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(live.battleCultivationLedger)), { 1: { host: true, guest: true } });
});

test('reward endpoint derives the pool from the room and ignores caller-selected cultivation or UID', async () => {
  const { PROJECT_IDS } = require('../firebase-admin-projects.cjs');
  const r = room({ battleCultivationLedger: { 1: { host: true, guest: true } } });
  let paid, payload;
  const handler = api.createHandler({
    resolveA: () => ({ db: {}, auth: { verifyIdToken: async () => ({ uid: 'g', aud: PROJECT_IDS.A,
      iss: 'https://securetoken.google.com/' + PROJECT_IDS.A }) } }),
    resolveC: () => ({ db: { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => r }), update: async () => {} }) }) } }),
    award: async (_, uid, roomId, reward) => { paid = { uid, roomId, reward }; return { awarded: true, role: reward.role, cultivationAdded: reward.cultivation }; }
  });
  await handler({ body: { roomId: 'room12345', uid: 'h', cultivation: 999999, cultivationPool: 999999 }, get: () => 'Bearer fake-token' },
    { set() {}, status() { return this; }, json: data => { payload = data; } });
  assert.equal(paid.uid, 'g'); assert.equal(paid.reward.cultivation, 1.5);
  assert.equal(payload.cultivationAdded, 1.5); assert.equal(payload.ok, true);
});

test('legacy battle reward settlement cannot resurrect deleted owner analytics',async()=>{
 const {db,docs}=memoryDb(),r=room({battleCultivationLedger:{1:{host:true,guest:true}}});
 const mark=require('../analytics-privacy.cjs').fenceRef(db,'h');docs.set(mark.key,{version:1,blocked:true,complete:true});
 const award=await api.awardBattle(db,'h','room12345',api.battleReward(r,'h'));
 assert.equal(award.awarded,true);assert.equal(docs.get('users/h').stats.gold,500);
 assert.equal([...docs.values()].filter(x=>x.type==='battle_completed'||x.verifiedBattles).length,0);
 assert.equal([...docs.values()].filter(x=>x.type==='economy_flow').length,1,'anonymous flow stays anonymous');
});
