'use strict';
const { playerRepository } = require('./server-repositories.cjs');
const { PROJECT_IDS } = require('./firebase-admin-projects.cjs');
const rules = require('./public/cultivation/quest-rules.js');
const Manuals = require('./public/cultivation/manual-rules.js');
const WeaponDungeons = require('./public/cultivation/weapon-dungeon-rules.js');
const RealmGate = require('./realm-dungeon-gate.cjs');
const RealmAnalytics=require('./realm-analytics.cjs');
const ReminderState=require('./realm-reminder-state.cjs');
const PathJourney = require('./public/cultivation/quest-path-journey.js');
const TrainingAccess = require('./public/cultivation/training-access-rules.js');
const {educationCohort,ROLE_IDS}=require('./world-immortals-cleanup-api.cjs').__test;
const error = (message, status = 409) => Object.assign(new Error(message), { status });

// Claim state lives outside the client-written player document. The same
// transaction records independent task receipts and deposits rewards, including materials.
async function questTransaction(db, uid, request = null, now = new Date()) {
  const date = rules.dateKey(now), userRef = db.collection('users').doc(uid),
    stateRef = db.collection('questStates').doc(uid),
    enlightenmentRef = db.collection('enlightenmentTrialStates').doc(uid),
    dungeonRef = db.collection('tacticalBattlePlayers').doc(uid), manualRef=db.collection('tacticalManuals').doc(uid);
  return db.runTransaction(async tx => {
    const [userSnap, stateSnap, enlightenmentSnap, dungeonSnap, manualSnap] = await Promise.all([tx.get(userRef), tx.get(stateRef), tx.get(enlightenmentRef), tx.get(dungeonRef), tx.get(manualRef)]);
    if (!userSnap.exists) throw error('玩家資料不存在', 404);
    const user = userSnap.data() || {}, rawState = stateSnap.exists ? stateSnap.data() : {};
    if (user.uid && user.uid !== uid) throw error('玩家身分不符', 403);
    const analytics=await RealmAnalytics.prepare(tx,db,uid,now.getTime());
    const state = rules.normalizeState(rawState, date);
    const verifiedTrial = enlightenmentSnap.exists ? enlightenmentSnap.data() : null;
    let stateChanged = false;
    // Mint today's assignments once on the server; a new realm or ability score
    // cannot reshuffle missions halfway through the day.
    if (state.commissionDate !== date) {
      state.commissionDate = date;
      state.commissionIds = rules.dailyCommissions(user, uid, date).map(q=>q.id);
      state.commissionClaimed = [];
      stateChanged = true;
    } else if (state.commissionIds.length !== 2) {
      // Replace only the retired slot, preserving the other assignment and its receipt.
      const assigned = rules.dailyCommissions(user, uid, date);
      const old = state.commissionIds.map(id=>rules.COMMISSION_POOL.find(q=>q.id===id));
      const first = old.find(q=>q.metric==='solo') || assigned[0];
      const second = old.find(q=>q.metric!=='solo') || assigned[1];
      state.commissionIds = [first.id, second.id];
      if (rawState.commissionClaimed?.includes('commission-dongtian') && !old.some(q=>q.metric!=='solo'))
        state.commissionClaimed.push(second.id);
      stateChanged = true;
    } else if (state.commissionIds.includes('commission-raid') &&
        !state.commissionClaimed.includes('commission-raid') &&
        rules.normalizeProgress(user.questProgress, date).daily.counts.raid === 0) {
      const replacement = rules.dailyCommissions(user, uid, date)[1].id;
      state.commissionIds = state.commissionIds.map(id => id === 'commission-raid' ? replacement : id);
      stateChanged = true;
    }
    let awarded = false, reward = null, promotion=null, promotionSummary=null, weaponDungeonTickets, reminderAccepted, reminderGranted;
    const reminderSeen=ReminderState.normalize(rawState.realmReminderSeen);
    // The same authoritative pointer records cleared trial stages and weapon dungeons.
    const weaponLevelFive=Object.values(Manuals.normalize(manualSnap.exists?manualSnap.data():null).books).filter(book=>Manuals.levelForExp(book.exp)>=5).length;
    const dungeonPointer = dungeonSnap.exists ? dungeonSnap.data() : {};
    const creditCelebration = request?.kind === 'path' || request?.kind === 'promote'
      ? await require('./launch-celebration-store.cjs').prepareMilestones(tx, db, uid, now.getTime(), {
        user, manual: manualSnap.data(), pointer: dungeonPointer, quests: state
      }) : null;
    const group=educationCohort(user.profile?.educationLevel);
    const seats=group&&Number(user.stats?.totalScore)>=1920?await Promise.all([...ROLE_IDS].map(role=>tx.get(db.collection('worldImmortals').doc(group+'__'+role)))):[];
    const immortal=seats.some(s=>s.exists&&s.data()?.uid===uid&&s.data()?.cohort===group);
    const promotionContext={user,pointer:dungeonPointer,weaponLevelFive,date};
    if(['guidance-ack','guidance-present'].includes(request?.kind)){
      const view={...rules.view(user,state,date,verifiedTrial,dungeonPointer,immortal,weaponLevelFive),realmGate:RealmGate.status(user.stats,dungeonPointer,state,immortal,promotionContext)};
      if(analytics){const result=request.kind==='guidance-present'?ReminderState.present(reminderSeen,request.id,view):ReminderState.acknowledge(reminderSeen,request.id,view);reminderAccepted=result.accepted;reminderGranted=result.granted;if(result.seen.length!==reminderSeen.length){state.realmReminderSeen=result.seen;stateChanged=true;}}
      else reminderAccepted=false;
    }else if(request?.kind==='promote'){
      const next=RealmGate.promote(user.stats,state,request.id,immortal,promotionContext);
      if(!next)throw error('晉升條件尚未完成，請重新同步仙道');
      const rank=[0,1,5,9,13,17,20,40,60,80,120,240,480,840,1320,1920].findLastIndex(x=>x<=next.score);
      const patch={'stats.totalScore':next.score,'stats.realmDungeonGateV1':next.state,'stats.rankLevel':next.immortal?16:rank,...(next.immortal?{'stats.realmPathImmortalReady':true}:{})};
      const before={...user,stats:{...user.stats}};
      tx.update(userRef,patch);user.stats={...user.stats,totalScore:next.score,rankLevel:patch['stats.rankLevel'],realmDungeonGateV1:next.state,...(next.immortal?{realmPathImmortalReady:true}:{})};
      state.pathSatisfied=[...new Set([...state.pathSatisfied,...next.satisfied])];
      stateChanged=true;
      promotion={from:next.from,to:next.to};
      promotionSummary=PathJourney.promotionSummary(before,user,TrainingAccess);
    }else if (request) {
      if (!['path', 'daily', 'commission', 'weekly'].includes(request.kind)) throw error('任務類型無效', 400);
      if (['daily','commission'].includes(request.kind) && request.date !== date)
        throw error('今日委託已跨日，請重新查看今日任務');
      if (request.kind === 'weekly' && request.weeklyKey !== rules.weekKey(date))
        throw error('每週目標已跨週，請同步最新任務');
      const list = request.kind === 'path' ? rules.PATH : request.kind === 'daily' ? rules.DAILY
        : request.kind === 'weekly' ? rules.WEEKLY : rules.COMMISSION_POOL;
      const index = list.findIndex(q => q.id === request.id);
      if (index < 0 || (request.kind === 'commission' && !state.commissionIds.includes(request.id)))
        throw error('找不到今日指定的委託', 400);
      const duplicate = request.kind === 'path' ? state.pathClaimed.includes(request.id)
        : request.kind === 'commission' ? state.commissionClaimed.includes(request.id)
        : request.kind === 'weekly' && state.weeklyKey === rules.weekKey(date)
          ? state.weeklyClaimed.includes(request.id) : state.dailyClaimed.includes(request.id);
      if (!duplicate) {
        const snapshot = rules.view(user, state, date, verifiedTrial, dungeonPointer, immortal, weaponLevelFive);
        const q = request.kind === 'path' ? snapshot.pathRows.find(q=>q.id===request.id)
          : request.kind === 'commission' ? snapshot.commissions.find(q => q.id === request.id)
          : request.kind === 'weekly' ? snapshot.weekly.find(q => q.id === request.id)
          : snapshot.daily.find(q => q.id === request.id);
        if (!q || q.id !== request.id || !q.claimable) throw error('任務尚未完成，請先達成目標');
        reward = q.reward;
        // Include the just-verified receipt in the same atomic breakthrough calculation.
        if(request.kind==='path'&&!duplicate)state.pathClaimed.push(request.id);
        const patch = {
          'stats.gold': Math.max(0, Number(user.stats?.gold) || 0) + reward.gold,
          ...RealmGate.patch(user.stats,Math.max(0, Number(user.stats?.totalScore) || 0) + reward.cultivation,dungeonPointer,state)
        };
        const economy=require('./economy-analytics.cjs');
        economy.write(tx,db,uid,JSON.stringify([request.kind,request.id,request.kind==='path'?'once':request.kind==='weekly'?rules.weekKey(date):date]),'quest',{gold:patch['stats.gold']-Math.max(0,Number(user.stats?.gold)||0),cultivation:patch['stats.totalScore']-Math.max(0,Number(user.stats?.totalScore)||0),materials:economy.sumInventory(reward.materials),tickets:reward.weaponDungeonTicket||0},now.getTime());
        user.stats = { ...(user.stats || {}), gold: patch['stats.gold'], totalScore: patch['stats.totalScore'],
          ...(patch['stats.realmDungeonGateV1']?{realmDungeonGateV1:patch['stats.realmDungeonGateV1']}:{}) };
        for (const [id, amount] of Object.entries(reward.materials)) {
          const quantity = Math.max(0, Math.floor(Number(user.materialSystem?.inventory?.[id]) || 0)) + amount;
          patch[`materialSystem.inventory.${id}`] = quantity;
          user.materialSystem = { ...(user.materialSystem || {}), inventory: { ...(user.materialSystem?.inventory || {}), [id]: quantity } };
        }
        if (request.kind === 'path') {
          if(reward.weaponDungeonTicket){
            const progress=WeaponDungeons.progress(dungeonPointer.weaponDungeonV1,now.getTime());
            require('./economy-analytics.cjs').writeRefill(tx,db,uid,dungeonPointer.weaponDungeonV1,progress,now.getTime());
            progress.tickets+=reward.weaponDungeonTicket;
            weaponDungeonTickets=progress.tickets;
            tx.set(dungeonRef,{...dungeonPointer,weaponDungeonV1:progress});
            state.pathTicketAmounts[q.id]=(state.pathTicketAmounts[q.id]||0)+reward.weaponDungeonTicket;
          }
          Object.assign(state, rules.normalizeState(state, date));
        } else if (request.kind === 'commission') state.commissionClaimed.push(request.id);
        else if (request.kind === 'weekly') {
          if (state.weeklyKey !== rules.weekKey(date)) state.weeklyClaimed = [];
          state.weeklyKey = rules.weekKey(date);
          state.weeklyClaimed.push(request.id);
        } else state.dailyClaimed.push(request.id);
        tx.update(userRef, patch);
        stateChanged = true;
        awarded = true;
      }
    }
    if (stateChanged) creditCelebration?.({ user, quests: state });
    const immortalReady=user.stats?.realmPathImmortalReady===true;
    if(stateChanged){const seen=ReminderState.normalize(state.realmReminderSeen);if(seen.length)state.realmReminderSeen=seen;else delete state.realmReminderSeen;tx.set(stateRef,state);}
    const quests={...rules.view(user,state,date,verifiedTrial,dungeonPointer,immortal,weaponLevelFive),realmGate:RealmGate.status(user.stats,dungeonPointer,state,immortal,promotionContext)};
    quests.realmReminderSeen=ReminderState.normalize(state.realmReminderSeen);
    RealmAnalytics.record(tx,analytics,quests,promotion);
    return { ok: true, awarded, reward, ...(reminderAccepted===undefined?{}:{reminderAccepted}), ...(reminderGranted===undefined?{}:{reminderGranted}), ...(weaponDungeonTickets!==undefined?{weaponDungeonTickets}:{}), ...(promotion?{promotion,promotionSummary}:{}), quests,
      balances: { gold: Math.max(0, Number(user.stats?.gold) || 0), totalScore: Math.max(0, Number(user.stats?.totalScore) || 0), ...(user.stats?.realmDungeonGateV1?{realmDungeonGateV1:user.stats.realmDungeonGateV1}:{}), ...(immortalReady?{realmPathImmortalReady:true}:{}) },
      materials: Object.fromEntries(['raid-refine-key-ii', 'raid-refine-key-iii'].map(id => [id, Math.max(0, Number(user.materialSystem?.inventory?.[id]) || 0)])) };
  });
}
function createHandler({ resolveA = () => playerRepository.resolve(), claim = false, logger = console, now = () => new Date() } = {}) {
  return async (req, res) => {
    res.set?.('Cache-Control', 'no-store');
    try {
      const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(req.get?.('authorization') || ''));
      if (!bearer) throw error('請先登入後再查看任務', 401);
      const a = resolveA();
      let identity;
      try { identity = await a.auth.verifyIdToken(bearer[1], true); } catch (_) { throw error('登入狀態已失效，請重新登入', 401); }
      if (!identity?.uid || identity.aud !== PROJECT_IDS.A || identity.iss !== 'https://securetoken.google.com/' + PROJECT_IDS.A) throw error('登入身分驗證失敗', 401);
      const request = claim ? { kind: req.body?.kind, id: req.body?.id,
        date: req.body?.date, weeklyKey: req.body?.weeklyKey } : null;
      return res.json(await questTransaction(a.db, identity.uid, request, now()));
    } catch (e) {
      if (!e.status) logger.error('[Quests]', e.code || e.message);
      return res.status(e.status || 503).json({ ok: false, error: e.status ? e.message : '任務同步尚未完成，請稍後重試' });
    }
  };
}
module.exports = app => {
  app.get('/api/quests', createHandler());
  app.post('/api/quests/claim', createHandler({ claim: true }));
};
module.exports.__test = { questTransaction, createHandler };
