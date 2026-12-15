'use strict';

const { createHash } = require('node:crypto');
const R = require('./launch-celebration-rules.cjs');
const Trial = require('./launch-celebration-trial.cjs');
const Manuals = require('./public/cultivation/manual-rules.js');
const Quests = require('./public/cultivation/quest-rules.js');
const Dungeons = require('./public/cultivation/weapon-dungeon-rules.js');
const { fenceRef } = require('./analytics-privacy.cjs');
const {PublicReadCache}=require('./d1-public-cache.cjs');
const displayCaches=new WeakMap();
function displayCache(db){let c=displayCaches.get(db);if(!c){c=new PublicReadCache({ttlMs:15000,max:2048});displayCaches.set(db,c);}return c;}
function invalidateDisplay(db,groups){displayCaches.get(db)?.invalidate(groups);}
function displayShards(db){return displayCache(db).read('totals','launchCelebrationTotals',async()=>{const ids=Array.from({length:SHARDS},(_,i)=>shardRef(db,i).id);const rows=await db.collection('launchCelebrationTotals').where('__name__','in',ids).get();return Object.fromEntries(rows.docs.map(d=>[ids.indexOf(d.id),d.data()]));});}

const hash = value => createHash('sha256').update(String(value)).digest('hex');
const SHARDS = 16;
const configRef = db => db.collection('launchCelebrationDefinitions').doc(R.ID);
const playerRef = (db, uid) => db.collection('launchCelebrationPlayers').doc(uid);
const shardRef = (db, shard) => db.collection('launchCelebrationTotals').doc(R.ID + '-' + shard);
const rosterRef = (db, uid) => db.collection('launchCelebrationTesters').doc(uid);
const auditRef = db => db.collection('launchCelebrationAudit').doc(R.ID);
const read = async (tx, ref) => (await tx.get(ref)).data();
const sum = xs => xs.reduce((n, value) => n + value, 0);
const active = p => p === 'earning' || p === 'exchange';
const enabled = (db, env = process.env) => env.LAUNCH_CELEBRATION_ENABLED === '1' &&
  (env.NODE_ENV !== 'production' || db.isD1 === true);

function initial() {
  return { eventId: R.ID, days: {}, grants: {}, purchases: {}, receipts: {},
    earned: 0, spent: 0, trialWins: [], permanentWins: 0, collection: {}, selected: {} };
}
const day = (state, key) => state.days[key] ||= { answers: [], login: false, meditation: false };
const daysWith = (state, key) => Object.values(state.days).filter(d => d[key]).length;
const contributed = state => sum(Object.values(state.days).map(d => d.answers.length));
const grant = (state, id, amount, now) => {
  if (state.grants[id]) return;
  if (state.earned + amount > R.MAX_SEALS) throw Error('Celebration currency exceeds configured maximum');
  state.grants[id] = { at: now, amount };
  state.earned += amount;
};

function snapshot(state) {
  return { earned: state.earned, spent: state.spent, answers: contributed(state),
    grants: { ...state.grants }, purchases: { ...state.purchases } };
}

function save(tx, db, uid, context, state, previous, now) {
  tx.set(context.ownerRef, state);
  const ref = shardRef(db, parseInt(hash(uid)[0], 16));
  const totals = context.shards[parseInt(hash(uid)[0], 16)] || { eventId: R.ID };
  const deltaAnswers = contributed(state) - previous.answers;
  const deltaEarned = state.earned - previous.earned;
  const deltaSpent = state.spent - previous.spent;
  if (!deltaAnswers && !deltaEarned && !deltaSpent) return;
  const grants = { ...totals.grants }, purchases = { ...totals.purchases };
  for (const key of Object.keys(state.grants)) {
    if (previous.grants[key]) continue;
    const source = key.split('/')[0];
    grants[source] = (grants[source] || 0) + 1;
    if (['task','realm','community','trial'].includes(source)) grants[key] = (grants[key] || 0) + 1;
  }
  for (const [key, count] of Object.entries(state.purchases)) {
    purchases[key] = (purchases[key] || 0) + count - (previous.purchases[key] || 0);
  }
  tx.set(ref, { ...totals, participants: (totals.participants || 0) + Number(!previous.earned && !previous.answers),
    answers: (totals.answers || 0) + deltaAnswers, earned: (totals.earned || 0) + deltaEarned,
    spent: (totals.spent || 0) + deltaSpent, grants, purchases, updatedAt: now });
}

async function ownerContext(tx, db, uid, { allShards = false, loadEvidence = false, user } = {}) {
  const ownerRef = playerRef(db, uid), shard = parseInt(hash(uid)[0], 16);
  const ids = allShards ? Array.from({ length: SHARDS }, (_, index) => index) : [shard];
  const shardReads = Promise.all(ids.map(async index => [index, await read(tx, shardRef(db, index))]));
  const [state, blocked, owner, shards, evidence] = await Promise.all([
    read(tx, ownerRef), read(tx, fenceRef(db, uid)), user || read(tx, db.collection('users').doc(uid)),
    shardReads, loadEvidence ? Promise.all([
      read(tx, db.collection('tacticalManuals').doc(uid)), read(tx, db.collection('tacticalBattlePlayers').doc(uid)),
      read(tx, db.collection('questStates').doc(uid)), read(tx, rosterRef(db, uid))
    ]) : []
  ]);
  return { ownerRef, blocked, user: owner, state: state?.eventId === R.ID ? state : null, shards: Object.fromEntries(shards),
    manual: evidence[0], pointer: evidence[1], quests: evidence[2], tester: evidence[3] };
}

function earnedRealm(user) {
  return Manuals.launchRealmScore(user?.stats);
}

function evidence(state, context) {
  const books = Manuals.normalize(context.manual).books;
  const dungeon = Dungeons.progress(context.pointer?.weaponDungeonV1);
  return {
    answers: contributed(state), meditation: daysWith(state, 'meditation'),
    weapon: Number(Object.values(books).some(book => Manuals.levelForExp(book.exp) >= 5)),
    trial: Number(Number(context.pointer?.trial?.best) > 0 || Number(context.pointer?.trial?.stage) > 1),
    // Preserve historic event credits; newly attained realms also count.
    path: Math.max(new Set(Quests.normalizeState(context.quests).pathClaimed).size,
      R.REALMS.filter(([score])=>earnedRealm(context.user)>=score).length),
    dungeon: Number(Dungeons.CATALOG.some(entry => Dungeons.progressFor(dungeon, entry.id).clears.some(n => n > 0)))
  };
}

function awardDay(state, bucket, key, rules, now) {
  if (bucket.answers.length >= 5) grant(state, 'daily/' + key + '/5', rules.daily, now);
  if (bucket.answers.length >= 10) grant(state, 'daily/' + key + '/10', rules.daily, now);
}

function awardPersonal(state, progress, rules, now) {
  for (const task of R.TASKS) if (progress[task.id] >= task.target) grant(state, 'task/' + task.id, rules.task, now);
}

function qualifications(state, global, rules) {
  return {
    founder: daysWith(state, 'login') >= 5 && Object.keys(state.grants).filter(id => id.startsWith('task/')).length >= 4,
    golden: !!state.grants['realm/80'], community: contributed(state) >= 20 && global >= rules.goals.at(-1)
  };
}

function settleStatus(state, context, config, phase, now) {
  const rules = config.rules;
  const realm = earnedRealm(context.user);
  const global = sum(Object.values(context.shards).map(s => s?.answers || 0));
  const progress = evidence(state, context);
  if (phase === 'earning') {
    const key = R.dateKey(now);
    const bucket = day(state, key);
    if (!bucket.login && daysWith(state, 'login') < 7) {
      bucket.login = true;
      grant(state, 'login/' + key, rules.login, now);
    }
    awardPersonal(state, progress, rules, now);
    for (const [score] of R.REALMS) if (realm >= score) grant(state, 'realm/' + score, rules.realm, now);
  }
  if (active(phase) && progress.answers >= 20) {
    rules.goals.forEach((target, index) => {
      if (global >= target) grant(state, 'community/' + index, rules.community, now);
    });
  }
  if (active(phase) && context.tester?.verifiedAt < config.startAt && context.tester?.evidence)
    state.collection[R.TESTER] ||= { at: context.tester.verifiedAt, category: 'title' };
  return { global, progress, realm, qualifies: qualifications(state, global, rules) };
}

// Read and stage credits before the verified activity's transaction writes.
// A failed answer, closure or network retry cannot mint a separate reward.
async function prepareActivity(tx, db, uid, { now, question, receipt, meditation, user, env = process.env } = {}) {
  if (!enabled(db, env)) return () => false;
  const config = await read(tx, configRef(db));
  if (R.phase(config, now) !== 'earning') return () => false;
  const context = await ownerContext(tx, db, uid, { user });
  if (!context.user || context.blocked || context.user.isAdmin === true) return () => false;
  const state = context.state || initial(), previous = snapshot(state), key = R.dateKey(now);
  const bucket = day(state, key);
  let changed = false;
  if (question && receipt && bucket.answers.length < 20) {
    const stem = hash(question.normalize('NFKC').replace(/\s+/gu, '').toLowerCase());
    const receiptKey = hash(receipt);
    if (!bucket.answers.some(answer => answer.stem === stem) &&
        !Object.values(state.days).some(d => d.answers.some(answer => answer.receipt === receiptKey))) {
      bucket.answers.push({ stem, receipt: receiptKey });
      awardDay(state, bucket, key, config.rules, now);
      changed = true;
    }
  }
  if (meditation && !bucket.meditation && daysWith(state, 'meditation') < 4) {
    bucket.meditation = true;
    grant(state, 'meditation/' + key, config.rules.meditation, now);
    changed = true;
  }
  if (contributed(state) >= 10) grant(state, 'task/answers', config.rules.task, now);
  if (daysWith(state, 'meditation') >= 2) grant(state, 'task/meditation', config.rules.task, now);
  const commit=() => {
    if (changed) save(tx, db, uid, context, state, previous, now);
    return changed;
  };
  commit.personal=()=>({earned:state.earned,spent:state.spent,balance:Math.max(0,state.earned-state.spent),day:key,answers:bucket.answers.length,contributed:contributed(state),asOf:now});
  return commit;
}

async function prepareMilestones(tx, db, uid, now, known) {
  if (!enabled(db)) return () => {};
  const config = await read(tx, configRef(db));
  if (R.phase(config, now) !== 'earning') return () => {};
  const context = await ownerContext(tx, db, uid, { user: known.user });
  if (!context.user || context.blocked || context.user.isAdmin === true) return () => {};
  const state = context.state || initial(), previous = snapshot(state);
  return updates => {
    const actual = { ...context, ...known, ...updates };
    awardPersonal(state, evidence(state, actual), config.rules, now);
    for (const [score] of R.REALMS) if (earnedRealm(actual.user) >= score)
      grant(state, 'realm/' + score, config.rules.realm, now);
    if (state.earned !== previous.earned) save(tx, db, uid, context, state, previous, now);
  };
}

function addWeapon(raw, now, { firstForge = false, copy = false } = {}) {
  const manuals = Manuals.weaponize(raw);
  const old = manuals.books[R.WEAPON_ID];
  if (!old || firstForge || copy) {
    const count = copy && old ? Math.min(6, Manuals.copyCount(old) + 1) : Manuals.copyCount(old);
    manuals.books[R.WEAPON_ID] = { ...old, exp: old?.exp || 0, tierRealm: '化神', copies: { 化神: count },
      ...(firstForge ? { launchFirstForgeAt: now } : {}) };
  }
  return manuals;
}

function playerView(state, details, config, phase, now, { includeLedger = true } = {}) {
  const live = active(phase);
  const rules = config.rules;
  const { realm, global, progress, qualifies } = details;
  const balance = live ? state.earned - state.spent : 0;
  return {
    phase, now, startAt: config.startAt, earnEnd: config.earnEnd, shopEnd: config.shopEnd,
    balance, earned: state.earned, spent: state.spent, login: daysWith(state, 'login'),
    today: state.days[R.dateKey(now)]?.answers.length || 0, meditation: daysWith(state, 'meditation'),
    tasks: R.TASKS.map(task => ({ ...task, progress: Math.min(task.target, progress[task.id]), credited: !!state.grants['task/' + task.id] })),
    realms: R.REALMS.map(([score, name]) => ({ score, name, credited: !!state.grants['realm/' + score] })),
    global, contribution: contributed(state), rules,
    trials: R.TRIALS.map((row, index) => ({ ...row, cleared: state.trialWins.includes(index), reward: rules.trials[index] })),
    run: Trial.view(state.run), permanentWins: state.permanentWins, permanentUnlocked: phase === 'ended' && realm >= 240,
    collection: state.collection, selected: state.selected,
    ...(includeLedger ? { ledger: Object.entries(state.grants).map(([id, row]) => ({ id, ...row })) } : {}),
    products: rules.products.map(item => ({ ...item, bought: state.purchases[item.id] || 0,
      eligible: !item.condition || qualifies[item.condition], requirement: R.CONDITIONS[item.condition] || '' }))
  };
}

function preview(config, phase, now, actual = null) {
  if (!['earning', 'exchange', 'ended'].includes(phase)) throw R.fail('慶典預覽階段無效', 400);
  const event = R.effectiveConfig(config) || R.draft({ startDate: R.dateKey(now) });
  const state = { ...initial(), earned: R.MAX_SEALS, spent: actual?.adminShop?.spent || 0,
    collection: actual?.collection || {}, selected: actual?.selected || {},
    purchases: Object.fromEntries(event.rules.products.map(item=>[item.id,Math.min(item.limit,
      (actual?.purchases?.[item.id]||0)+(actual?.adminShop?.purchases?.[item.id]||0)||
      Number(!!actual?.collection?.[item.id]))])) };
  return playerView(state, {
    realm: 240, global: 0, progress: Object.fromEntries(R.TASKS.map(task => [task.id, 0])),
    qualifies: { founder: true, golden: true, community: true }
  }, event, phase, now, { includeLedger: false });
}

// Admin purchases are real, self-only, and recorded separately from public
// event earnings, purchases, participation and global contribution.
async function adminRedeem(db, uid, input, now) {
  return db.runTransaction(async tx=>{
    const [config,context]=await Promise.all([read(tx,configRef(db)),ownerContext(tx,db,uid,{loadEvidence:true})]);
    if(context.user?.isAdmin!==true||context.blocked||(context.user.uid&&context.user.uid!==uid))throw R.fail('需要管理員權限',403);
    if(!['earning','exchange'].includes(input.phase))throw R.fail('請在寶閣預覽階段兌換',400);
    const {id,requestId}=input;
    if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{16,64}$/.test(requestId))throw R.fail('兌換識別碼無效',400);
    const event=R.effectiveConfig(config)||R.draft({startDate:R.dateKey(now)});
    const state=context.state||initial();
    const wallet=state.adminShop||={spent:0,purchases:{},receipts:{}};
    const old=Object.hasOwn(wallet.receipts,requestId)?wallet.receipts[requestId]:null;
    if(old&&old.id!==id)throw R.fail('兌換識別碼已用於其他商品');
    if(old)return {preview:preview(event,input.phase,now,state),redeemed:{...old,replayed:true},
      balances:{gold:Number(context.user.stats?.gold)||0,tickets:Dungeons.progress(context.pointer?.weaponDungeonV1,now).tickets}};
    const item=event.rules.products.find(p=>p.id===id);
    if(!item)throw R.fail('找不到兌換商品',404);
    const bought=(state.purchases[id]||0)+(wallet.purchases[id]||0);
    if(bought>=item.limit||item.limit===1&&state.collection[id])throw R.fail('已達商品兌換上限');
    if(R.MAX_SEALS-wallet.spent<item.price)throw R.fail('管理員令印不足');
    wallet.spent+=item.price;wallet.purchases[id]=(wallet.purchases[id]||0)+1;
    const redeemed={id,price:item.price,at:now,admin:true};wallet.receipts[requestId]=redeemed;
    let balances=null;
    if(id===R.WEAPON_ID)tx.set(db.collection('tacticalManuals').doc(uid),addWeapon(context.manual,now,{firstForge:true}));
    else if(id==='spirit-stones'){
      const gold=Math.max(0,Math.floor(Number(context.user.stats?.gold)||0))+200;
      tx.update(db.collection('users').doc(uid),{'stats.gold':gold});balances={gold};
    }else if(id==='weapon-dungeon-ticket'){
      const pointer=context.pointer||{},progress=Dungeons.progress(pointer.weaponDungeonV1,now);
      progress.tickets++;tx.set(db.collection('tacticalBattlePlayers').doc(uid),{...pointer,weaponDungeonV1:progress});balances={tickets:progress.tickets};
    }else state.collection[id]={category:item.category,at:now,admin:true};
    tx.set(context.ownerRef,state);
    return {preview:preview(event,input.phase,now,state),redeemed,balances};
  });
}

function selectCosmetic(state, input) {
  const slot = input.slot;
  if (!['sword', 'totem', 'bow', 'title', 'frame', 'memento'].includes(slot)) throw R.fail('外觀欄位無效', 400);
  const id = input.id;
  if (id !== null) {
    const owned = typeof id === 'string' && Object.hasOwn(state.collection, id) && state.collection[id];
    if (!owned || (slot === 'title' || slot === 'frame' || slot === 'memento' ? owned.category !== slot : id !== R.SKINS[slot]))
      throw R.fail('尚未收藏此外觀', 403);
    state.selected[slot] = id;
  } else delete state.selected[slot];
}

async function transact(db, uid, action, input, now, env = process.env) {
  if (!enabled(db, env) && action === 'status') return { phase: 'inactive', now };
  return db.runTransaction(async tx => {
    const config = R.effectiveConfig(await read(tx, configRef(db)));
    const phase = enabled(db, env) ? R.phase(config, now) : 'inactive';
    if (action === 'status' && phase === 'inactive') {
      // Announced dates are public, but drafts and disabled events remain private.
      return config?.publishedAt && enabled(db, env) && now < config.startAt
        ? { phase, now, startAt:config.startAt, earnEnd:config.earnEnd, shopEnd:config.shopEnd }
        : { phase, now };
    }
    const isCollection = action === 'collection' || action === 'appearance';
    const displayStatus=action==='status'&&db.isD1===true&&env.LAUNCH_DISPLAY_CACHE!=='0';
    const context = await ownerContext(tx, db, uid, { allShards: !isCollection&&!displayStatus, loadEvidence: !isCollection });
    if (!context.user || (context.user.uid && context.user.uid !== uid) || context.blocked) throw R.fail('玩家資料不存在', 404);
    if (!config?.publishedAt && action !== 'collection' && !(context.user.isAdmin===true&&action==='appearance')) throw R.fail('慶典尚未開放',403);
    if (context.user.isAdmin === true && !isCollection) {
      if (action === 'status') return { phase: 'admin-preview', now };
      throw R.fail('管理員僅可試玩，不能修改慶典資料或領取獎勵', 403);
    }
    const state = context.state || initial(), previous = snapshot(state);
    if (isCollection) {
      if (action === 'appearance') {
        selectCosmetic(state, input);
        if (context.state) tx.set(context.ownerRef, state);
      }
      return { collection: state.collection, selected: state.selected };
    }
    const roomId=context.pointer?.roomIds?.['launch-dungeon'];
    const nativeRoom=roomId&&action==='status'?await read(tx,db.collection('tacticalBattleRooms').doc(roomId)):null;
    const nativeActive=nativeRoom?.status==='active'&&nativeRoom.launchDungeon&&
      nativeRoom.actors?.some(actor=>actor.uid===uid&&!actor.bot)&&
      (nativeRoom.launchDungeon.permanent?phase==='ended':phase==='earning')
      ? {stage:nativeRoom.launchDungeon.stage,permanent:nativeRoom.launchDungeon.permanent,realm:nativeRoom.weaponDungeon?.realm||null}:null;
    if(displayStatus){
      // Community qualification and grants ALWAYS use authoritative transaction
      // reads. Only players below the contribution threshold can see cached
      // display totals. Own shard remains authoritative for any settlement.
      const own=parseInt(hash(uid)[0],16);
      if(contributed(state)>=20){
        const fresh=await Promise.all(Array.from({length:SHARDS},(_,i)=>i).filter(i=>i!==own).map(async i=>[i,await read(tx,shardRef(db,i))]));
        Object.assign(context.shards,Object.fromEntries(fresh));
      }else{
        context.shards={...await displayShards(db),...context.shards};
      }
    }
    const before = JSON.stringify(state);
    const details = settleStatus(state, context, config, phase, now);
    let redeemed = null, balances = null;
    if (action === 'redeem') {
      const { id, requestId } = input;
      if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,64}$/.test(requestId)) throw R.fail('兌換識別碼無效', 400);
      const old = Object.hasOwn(state.receipts, requestId) ? state.receipts[requestId] : null;
      if (old && old.id !== id) throw R.fail('兌換識別碼已用於其他商品');
      if (old) {
        redeemed = { ...old, replayed: true };
        state.receipts[requestId] = { ...old, firstReplayAt: old.firstReplayAt || now };
        balances = { gold: Number(context.user.stats?.gold) || 0,
          tickets: Dungeons.progress(context.pointer?.weaponDungeonV1, now).tickets };
      } else {
        if (!active(phase)) throw R.fail('寶閣兌換已關閉', 403);
        const item = config.rules.products.find(product => product.id === id);
        if (!item) throw R.fail('找不到兌換商品', 404);
        if (item.condition && !details.qualifies[item.condition]) throw R.fail(R.CONDITIONS[item.condition], 403);
        if ((state.purchases[id] || 0)+(state.adminShop?.purchases?.[id]||0) >= item.limit) throw R.fail('已達商品兌換上限');
        if (state.earned - state.spent < item.price) throw R.fail('開山令印不足');
        state.spent += item.price;
        state.purchases[id] = (state.purchases[id] || 0) + 1;
        redeemed = { id, price: item.price, at: now };
        state.receipts[requestId] = redeemed;
        if (id === R.WEAPON_ID) tx.set(db.collection('tacticalManuals').doc(uid), addWeapon(context.manual, now, { firstForge: true }));
        else if (id === 'spirit-stones') {
          const gold = Math.max(0, Math.floor(Number(context.user.stats?.gold) || 0)) + 200;
          tx.update(db.collection('users').doc(uid), { 'stats.gold': gold });
          balances = { gold };
        } else if (id === 'weapon-dungeon-ticket') {
          const pointer = context.pointer || {}, progress = Dungeons.progress(pointer.weaponDungeonV1, now);
          require('./economy-analytics.cjs').writeRefill(tx, db, uid, pointer.weaponDungeonV1, progress, now);
          progress.tickets++;
          tx.set(db.collection('tacticalBattlePlayers').doc(uid), { ...pointer, weaponDungeonV1: progress });
          balances = { tickets: progress.tickets };
        } else state.collection[id] = { category: item.category, at: now };
        if (item.category === 'resource') require('./economy-analytics.cjs').write(tx, db, uid, 'launch:' + requestId,
          'launchCelebration', { gold: id === 'spirit-stones' ? 200 : 0, tickets: id === 'weapon-dungeon-ticket' ? 1 : 0 }, now);
      }
    }
    if (action === 'trial-start' || action === 'trial-action') {
      const permanent = phase === 'ended' && details.realm >= 240;
      if (phase !== 'earning' && !permanent) throw R.fail('青雲祖庭尚未向你開放', 403);
      if (action === 'trial-start') {
        const stage = permanent ? 2 : input.stage;
        if (!Number.isInteger(stage) || stage < 0 || stage >= R.TRIALS.length) throw R.fail('試煉階段無效', 400);
        if (!permanent && stage > 0 && !state.trialWins.includes(stage - 1)) throw R.fail('請先通過前一階段', 403);
        if (state.run?.version === Trial.VERSION && state.run?.combat.status === 'active' && state.run.permanent === permanent && input.restart !== true && state.run.stage !== stage)
          throw R.fail('已有進行中的試煉，請先繼續或重新挑戰');
        if (state.run?.version !== Trial.VERSION || state.run?.combat.status !== 'active' || state.run.permanent !== permanent || input.restart === true)
          state.run = Trial.start(require('node:crypto').randomUUID(), uid, stage, now, permanent, context.user, context.manual);
      } else {
        if (!state.run || state.run.combat.id !== input.runId || state.run.permanent !== permanent) throw R.fail('試煉場次已更新');
        state.run = Trial.act(state.run, uid, input, now);
        const { combat, stage, demonstrated } = state.run;
        if (combat.status === 'finished' && combat.winner === 'player' && demonstrated) {
          if (permanent) {
            state.permanentWins++;
            if (!context.manual?.books?.[R.WEAPON_ID] || state.permanentWins % 5 === 0 && Manuals.refinementFor(context.manual.books[R.WEAPON_ID]) < 5)
              tx.set(db.collection('tacticalManuals').doc(uid), addWeapon(context.manual, now, { copy: true }));
          } else if (!state.trialWins.includes(stage)) {
            state.trialWins.push(stage);
            grant(state, 'trial/' + stage, config.rules.trials[stage], now);
          }
        }
      }
    }
    if (JSON.stringify(state) !== before) save(tx, db, uid, context, state, previous, now);
    return { ...playerView(state, details, config, phase, now), nativeActive, ...(redeemed ? { redeemed, balances } : {}) };
  });
}

async function erase(db, uid) {
  await db.runTransaction(async tx => {
    const refs = [playerRef(db, uid), rosterRef(db, uid)];
    const rows = await Promise.all(refs.map(ref => tx.get(ref)));
    for (const row of rows) if (row.exists) tx.delete(row.ref);
  });
}

// Native tactical rooms use an independent pointer and the same atomic event
// ledger. No ticket, ordinary weapon drop, or duplicate clear is granted.
async function nativeTrialAccess(tx,db,uid,stage,permanent,now,env=process.env){
  const [config,context]=await Promise.all([read(tx,configRef(db)),ownerContext(tx,db,uid,{loadEvidence:true})]);
  const effective=R.effectiveConfig(config),phase=enabled(db,env)?R.phase(effective,now):'inactive';
  if(!context.user||context.blocked||context.user.isAdmin===true)throw R.fail('管理員僅可唯讀試玩',403);
  if(!Number.isInteger(stage)||stage<0||stage>=R.TRIALS.length||typeof permanent!=='boolean')throw R.fail('試煉階段無效',400);
  if(permanent?phase!=='ended'||stage!==2||earnedRealm(context.user)<240:phase!=='earning')throw R.fail('青雲祖庭尚未向你開放',403);
  const state=context.state||initial();
  if(!permanent&&stage>0&&!state.trialWins.includes(stage-1))throw R.fail('請先通過前一階段',403);
  return {config:effective,context,state};
}
async function settleNativeTrial(tx,db,uid,room,now){
  const meta=room.launchDungeon;
  const {config,context,state}=await nativeTrialAccess(tx,db,uid,meta.stage,meta.permanent,now);
  const previous=snapshot(state);
  const cleared=room.winner==='player'&&['hp','objective'].includes(room.finishReason)&&room.actors.some(a=>a.bot&&a.weaponDungeonLord&&a.hp<=0);
  let seals=0,weaponGranted=false;
  if(cleared){
    if(meta.permanent){
      state.permanentWins++;
      if(!context.manual?.books?.[R.WEAPON_ID]||state.permanentWins%5===0&&Manuals.refinementFor(context.manual.books[R.WEAPON_ID])<5){
        tx.set(db.collection('tacticalManuals').doc(uid),addWeapon(context.manual,now,{copy:true}));weaponGranted=true;
      }
    }else if(!state.trialWins.includes(meta.stage)){
      state.trialWins.push(meta.stage);grant(state,'trial/'+meta.stage,config.rules.trials[meta.stage],now);
      seals=state.earned-previous.earned;
    }
    save(tx,db,uid,context,state,previous,now);
  }
  return {cleared,seals,weaponGranted,permanent:meta.permanent,stage:meta.stage};
}

module.exports = { displayCache,invalidateDisplay,adminRedeem, nativeTrialAccess, settleNativeTrial, SHARDS, enabled, configRef, playerRef, shardRef, rosterRef, auditRef, earnedRealm, active, prepareActivity, prepareMilestones, transact, erase, preview };
