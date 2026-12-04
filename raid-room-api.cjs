'use strict';

const { PROJECT_IDS } = require('./firebase-admin-projects.cjs');
const { playerRepository, raidRepository } = require('./server-repositories.cjs');
const {
  loadTrustedRaidPlayer, memberSnapshotFromTrusted, createRaidBoss, bossPhase,
  resolvePlayerAction, RAID_TEAMWORK
} = require('./raid-authority.cjs');
const { readRaidQuestionTicket, assertRaidQuestionTicket } = require('./raid-question-ticket.cjs');
const { advanceRaidRoom, startRaidScheduler } = require('./raid-clock.cjs');
const { eligibleCorrect, learningCorrect, awardRaidSpirit } = require('./raid-spirit-reward.cjs');
const { streamRaidRoom } = require('./raid-room-stream.cjs');
const trainingAccess = require('./public/cultivation/training-access-rules.js');
const answerGold = require('./public/cultivation/answer-gold-rules.js');
const raidDifficulty = require('./public/cultivation/raid-difficulty.js');
const RAID_ACCESS = trainingAccess.PLACES.find(place => place.id === 'secret');

function assertRaidAccess(accessScore, name = '', difficulty = 'normal') {
  const tier = raidDifficulty.get(difficulty);
  if (!tier) throw Object.assign(new Error('未知的清霜試煉難度'), {status:400});
  if (finite(accessScore) < tier.minScore) {
    throw Object.assign(new Error((name ? name + '需達' : '需達') + tier.minRealm +
      '（' + tier.minScore + ' 修為）才可挑戰' + tier.name + '清霜試煉'), {status:403,code:'raid-realm-locked'});
  }
}

const COLLECTION = 'raidRooms';
const MAX_MEMBERS = 4;
const STALE_MS = 45000;
const ROOM_TTL_MS = 30 * 60 * 1000;
const RAID_ROOM_VERSION = 2;
const RAID_BOSS_ID = 'shen-qingshuang';
const BOSS_ACTION_INTERVAL_MS = 18000;
const RAID_DAILY_TICKETS = 2;
const RAID_TICKET_CAP = 5;
const RAID_TICKET_RESERVATION_COLLECTION = 'raidTicketReservations';
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

function now() { return Date.now(); }
function raidTicketDate(nowMs = now()) {
  return new Date(Math.max(0, Number(nowMs) || 0) + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}
function dayIndex(date) {
  const value = Date.parse(String(date || '') + 'T00:00:00.000Z');
  return Number.isFinite(value) ? Math.floor(value / 86400000) : null;
}
function accrueRaidTickets(raw = {}, today = raidTicketDate()) {
  const current = raw?.raidTickets && typeof raw.raidTickets === 'object' ? raw.raidTickets : {};
  let count = Math.max(0, Math.min(RAID_TICKET_CAP, Math.floor(finite(current.count))));
  const last = /^\d{4}-\d{2}-\d{2}$/.test(String(current.lastGrantDate || '')) ? String(current.lastGrantDate) : '';
  const todayIndex = dayIndex(today);
  const lastIndex = dayIndex(last);
  const elapsed = lastIndex == null || todayIndex == null ? (last === today ? 0 : 1) : Math.max(0, todayIndex - lastIndex);
  if (elapsed > 0) count = Math.min(RAID_TICKET_CAP, count + elapsed * RAID_DAILY_TICKETS);
  return {
    count,
    lastGrantDate: elapsed > 0 || !last ? today : last,
    dailyGrant: RAID_DAILY_TICKETS,
    cap: RAID_TICKET_CAP
  };
}
async function syncRaidTickets(db, uid, nowMs = now()) {
  const userRef = db.collection('users').doc(uid);
  const today = raidTicketDate(nowMs);
  return db.runTransaction(async tx => {
    const snap = await tx.get(userRef);
    if (!snap.exists) throw Object.assign(new Error('玩家資料不存在'), { status:404 });
    const current = snap.data()?.raidTickets || {};
    const next = accrueRaidTickets(snap.data() || {}, today);
    if (Object.keys(next).some(key => current[key] !== next[key])) {
      tx.update(userRef, { raidTickets: next });
    }
    return next;
  });
}
async function reserveRaidTickets(db, roomId, members, nowMs = now(), difficulty = 'normal') {
  const entries = (Array.isArray(members) ? members : [])
    .map(member => ({ uid:String(member?.uid || ''), name:cleanString(member?.name || member?.displayName || member?.uid || '', 60) }))
    .filter(member => member.uid);
  const memberUids = [...new Set(entries.map(member => member.uid))].sort();
  if (!memberUids.length) throw Object.assign(new Error('沒有可進入團本的隊員'), { status:409 });
  const reservationRef = db.collection(RAID_TICKET_RESERVATION_COLLECTION).doc(String(roomId));
  const refs = memberUids.map(uid => db.collection('users').doc(uid));
  const today = raidTicketDate(nowMs);
  return db.runTransaction(async tx => {
    const reservationSnap = await tx.get(reservationRef);
    const snaps = await Promise.all(refs.map(ref => tx.get(ref)));
    if (snaps.some(snap => !snap.exists)) throw Object.assign(new Error('隊伍中有玩家資料不存在'), { status:409 });

    const states = {};
    snaps.forEach((snap, index) => {
      const uid = memberUids[index];
      assertRaidAccess(trainingAccess.score(snap.data() || {}), entries.find(member => member.uid === uid)?.name, difficulty);
      states[memberUids[index]] = accrueRaidTickets(snap.data() || {}, today);
    });
    const existing = reservationSnap.exists ? reservationSnap.data() || {} : null;
    const sameMembers = existing && JSON.stringify([...(existing.memberUids || [])].sort()) === JSON.stringify(memberUids);
    if (existing?.state === 'reserved' && sameMembers) {
      refs.forEach((ref, index) => tx.update(ref, { raidTickets: states[memberUids[index]] }));
      return { duplicate:true, memberUids, ticketsByUid:states };
    }

    for (const uid of memberUids) {
      if (states[uid].count < 1) {
        const entry = entries.find(item => item.uid === uid);
        throw Object.assign(new Error((entry?.name || '隊員') + ' 沒有團本入場券'), { status:409, code:'raid-ticket-empty' });
      }
    }
    refs.forEach((ref, index) => {
      const uid = memberUids[index];
      states[uid] = { ...states[uid], count:states[uid].count - 1 };
      tx.update(ref, { raidTickets: states[uid] });
    });
    tx.set(reservationRef, {
      roomId:String(roomId), state:'reserved', memberUids,
      reservedAtMs:Math.max(0, Number(nowMs) || 0), date:today
    });
    return { duplicate:false, memberUids, ticketsByUid:states };
  });
}
async function refundRaidTicketReservation(db, roomId, nowMs = now()) {
  const reservationRef = db.collection(RAID_TICKET_RESERVATION_COLLECTION).doc(String(roomId));
  return db.runTransaction(async tx => {
    const reservationSnap = await tx.get(reservationRef);
    if (!reservationSnap.exists) return false;
    const reservation = reservationSnap.data() || {};
    if (reservation.state !== 'reserved') return false;
    const memberUids = Array.isArray(reservation.memberUids) ? reservation.memberUids.map(String).filter(Boolean) : [];
    const refs = memberUids.map(uid => db.collection('users').doc(uid));
    const snaps = await Promise.all(refs.map(ref => tx.get(ref)));
    const today = raidTicketDate(nowMs);
    refs.forEach((ref, index) => {
      if (!snaps[index]?.exists) return;
      const state = accrueRaidTickets(snaps[index].data() || {}, today);
      tx.update(ref, { raidTickets:{ ...state, count:Math.min(RAID_TICKET_CAP, state.count + 1) } });
    });
    tx.update(reservationRef, { state:'refunded', refundedAtMs:Math.max(0, Number(nowMs) || 0) });
    return true;
  });
}
function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function membersOf(room) {
  return room?.members && typeof room.members === 'object' ? room.members : {};
}
function memberOnline(member) {
  return !!member && member.online !== false && now() - finite(member.heartbeatAtMs) <= STALE_MS;
}
function activeMembers(room) {
  return Object.values(membersOf(room)).filter(memberOnline);
}
function roomUsable(room) {
  if (!room || room.status !== 'waiting' || Number(room.version) !== RAID_ROOM_VERSION) return false;
  if (now() - finite(room.createdAtMs) > ROOM_TTL_MS) return false;
  return Object.keys(membersOf(room)).length < MAX_MEMBERS && activeMembers(room).length < MAX_MEMBERS;
}
function safeRoomId(value) {
  const roomId = String(value || '').trim();
  return /^[A-Za-z0-9_-]{8,160}$/.test(roomId) ? roomId : '';
}
function safeRoomCode(value) {
  const roomCode = String(value || '').trim().toUpperCase();
  return /^[A-Z2-9]{6}$/.test(roomCode) ? roomCode : '';
}
function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}
function cleanString(value, max = 160) {
  return String(value || '').slice(0, max);
}
function memberSnapshot(player, uid, host = false) {
  return memberSnapshotFromTrusted({ ...player, uid: String(uid || player?.uid || '') }, host);
}
function publicRoom(roomId, room) {
  if (!room) return null;
  return { id: roomId, ...room };
}
// Recruitment discovery is intentionally a narrow public projection, not the
// internal party document. Never leak private invite codes or other members' UIDs.
function recruitmentCard(roomId, room) {
  if (!safeRoomId(roomId) || room?.visibility !== 'public' || !roomUsable(room) ||
      room.bossId !== RAID_BOSS_ID) return null;
  const host=membersOf(room)[room.hostUid];
  if (!memberOnline(host)) return null;
  const members=activeMembers(room),tier=raidDifficulty.fromRoom(room);
  if (!tier || !members.length || members.length>=MAX_MEMBERS) return null;
  return {
    roomId,
    difficulty:tier.id,
    difficultyName:tier.name,
    hostName:cleanString(host.name||'無名修士',32),
    playerCount:members.length,
    maxMembers:MAX_MEMBERS,
    readyCount:members.filter(member=>member.ready===true).length,
    status:'waiting',
    createdAtMs:Math.max(0,finite(room.createdAtMs)),
    joinable:true
  };
}
async function listPublicRooms(db) {
  const snap=await db.collection(COLLECTION).where('status','==','waiting')
    .where('visibility','==','public').limit(120).get();
  return snap.docs.map(row=>recruitmentCard(row.id,row.data())).filter(Boolean)
    .sort((a,b)=>b.playerCount-a.playerCount || b.createdAtMs-a.createdAtMs).slice(0,24);
}
function requireMember(room, uid) {
  const member = membersOf(room)[uid];
  if (!member) {
    const error = new Error('你不在這個團本隊伍');
    error.status = 403;
    throw error;
  }
  return member;
}
async function uniqueCode(db) {
  for (let i = 0; i < 8; i += 1) {
    const candidate = makeCode();
    const snap = await db.collection(COLLECTION).where('code', '==', candidate).limit(1).get();
    if (snap.empty) return candidate;
  }
  throw new Error('無法建立唯一隊伍代碼');
}
async function createRoom(db, uid, player, difficulty = 'normal', visibility = 'private') {
  const ref = db.collection(COLLECTION).doc();
  const room = {
    version: RAID_ROOM_VERSION,
    revision: 1,
    code: await uniqueCode(db),
    status: 'waiting',
    visibility:visibility==='public'?'public':'private',
    hostUid: uid,
    createdAt: new Date(),
    createdAtMs: now(),
    startedAtMs: 0,
    finishedAtMs: 0,
    bossId: RAID_BOSS_ID,
    difficulty,
    bossHp: 0,
    bossMaxHp: 0,
    bossBaseAttack: 0,
    bossPhase: 1,
    bossActionCount: 0,
    lastBossAction: null,
    teamCycle: 1,
    teamCorrectUids: [],
    teamGuardReady: false,
    teamBurstTriggered: false,
    teamBurstCount: 0,
    maxMembers: MAX_MEMBERS,
    members: { [uid]: memberSnapshot(player, uid, true) }
  };
  await ref.set(room);
  return { roomId: ref.id, room: publicRoom(ref.id, room) };
}
async function joinWaitingRoom(db, uid, roomId, player, preferredDifficulty = null, requirePublic = false) {
  const ref = db.collection(COLLECTION).doc(roomId);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error('隊伍已不存在'), { status: 404 });
    const room = snap.data() || {};
    const members = { ...membersOf(room) };
    if (!roomUsable(room)) throw Object.assign(new Error('隊伍已滿、已開始或已過期'), { status: 409 });
    if (requirePublic && (room.visibility !== 'public' || !memberOnline(members[room.hostUid])))
      throw Object.assign(new Error('這個公開隊伍已關閉招募'), {status:409});
    const tier = raidDifficulty.fromRoom(room);
    if (!tier || (preferredDifficulty && tier.id !== preferredDifficulty)) {
      throw Object.assign(new Error('隊伍難度不符'), {status:409});
    }
    assertRaidAccess(player.trainingAccessScore, '', tier.id);
    if (!members[uid] && Object.keys(members).length >= MAX_MEMBERS) {
      throw Object.assign(new Error('隊伍已滿或已開始'), { status: 409 });
    }
    const previous = members[uid] || null;
    members[uid] = previous
      ? {
          ...memberSnapshot(player, uid, previous.host === true),
          ready: previous.ready === true,
          joinedAtMs: finite(previous.joinedAtMs) || now(),
          online: true,
          heartbeatAtMs: now()
        }
      : memberSnapshot(player, uid, false);
    const update = {members,revision:Math.max(0,finite(room.revision))+1};
    tx.update(ref, update);
    return { roomId, room: publicRoom(roomId, { ...room, ...update }) };
  });
}
async function findOrCreate(db, uid, player, difficulty = 'normal') {
  const snap = await db.collection(COLLECTION).where('status', '==', 'waiting').limit(24).get();
  const candidates = snap.docs
    .map(item => ({ id: item.id, ...item.data() }))
    .filter(room => room.visibility === 'public' && memberOnline(membersOf(room)[room.hostUid]) &&
      roomUsable(room) && raidDifficulty.fromRoom(room)?.id === difficulty)
    .sort((a, b) => activeMembers(b).length - activeMembers(a).length || finite(a.createdAtMs) - finite(b.createdAtMs));
  for (const candidate of candidates) {
    try {
      return await joinWaitingRoom(db, uid, candidate.id, player, difficulty, true);
    } catch (error) {
      if (![404, 409].includes(error?.status)) throw error;
    }
  }
  return createRoom(db, uid, player, difficulty, 'public');
}
async function changeRecruitmentVisibility(db, uid, roomId, visibility) {
  if (!['public','private'].includes(visibility))
    throw Object.assign(new Error('招募狀態無效'),{status:400});
  const ref=db.collection(COLLECTION).doc(roomId);
  return db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error('隊伍不存在'),{status:404});
    const room=snap.data()||{};
    if (room.hostUid!==uid || !membersOf(room)[uid])
      throw Object.assign(new Error('只有隊長能調整公開招募'),{status:403});
    if (!roomUsable(room) && room.status!=='waiting')
      throw Object.assign(new Error('隊伍已開始，無法調整招募'),{status:409});
    if (room.status!=='waiting' || !memberOnline(membersOf(room)[uid]))
      throw Object.assign(new Error('隊長目前不在線，無法調整招募'),{status:409});
    const patch={visibility,revision:Math.max(0,finite(room.revision))+1};
    tx.update(ref,patch);
    return publicRoom(roomId,{...room,...patch});
  });
}
async function joinByCode(db, uid, roomCode, player) {
  const target = safeRoomCode(roomCode);
  if (!target) throw Object.assign(new Error('請輸入正確的 6 碼隊伍代碼'), { status: 400 });
  const snap = await db.collection(COLLECTION).where('code', '==', target).limit(5).get();
  const hit = snap.docs.find(item => roomUsable(item.data()));
  if (!hit) throw Object.assign(new Error('找不到可加入的隊伍'), { status: 404 });
  return joinWaitingRoom(db, uid, hit.id, player);
}

async function verifyRequest(req, resolveA) {
  const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(req.get?.('authorization') || ''));
  if (!bearer) throw Object.assign(new Error('請先登入後再進入團本'), { status: 401 });
  const a = resolveA();
  let verified;
  try {
    verified = await a.auth.verifyIdToken(bearer[1], true);
  } catch (_) {
    throw Object.assign(new Error('登入狀態已失效，請重新登入'), { status: 401 });
  }
  if (!verified?.uid || verified.aud !== PROJECT_IDS.A ||
      verified.iss !== 'https://securetoken.google.com/' + PROJECT_IDS.A) {
    throw Object.assign(new Error('登入身分驗證失敗'), { status: 401 });
  }
  return verified.uid;
}

function createHandler({
  resolveA = () => playerRepository.resolve(),
  resolveC = () => raidRepository.resolve(),
  awardSpirit = awardRaidSpirit,
  logger = console
} = {}) {
  // Avoid rereading A for each one-second room poll after successful settlement.
  // The durable A receipt remains the authority after restarts/cache eviction.
  const spiritCache = new Map();
  async function settleSpirit(playerDb, uid, roomId, room) {
    const member = room?.members?.[uid];
    const target = eligibleCorrect(member);
    const learningTarget = learningCorrect(member);
    if (!target && !learningTarget) return null;
    const key = roomId + ':' + uid;
    const cached = spiritCache.get(key);
    if (cached?.settledCorrect >= target && (cached.settledLearningCorrect || 0) >= learningTarget) {
      return { ...cached, awarded:0, learningAwarded:0, goldAdded:0, status:'duplicate' };
    }
    try {
      const outcome = await awardSpirit(playerDb, uid, roomId, member);
      if (outcome.settledCorrect >= target && (outcome.settledLearningCorrect || 0) >= learningTarget &&
          outcome.settledCorrect >= (spiritCache.get(key)?.settledCorrect || 0) &&
          (outcome.settledLearningCorrect || 0) >= (spiritCache.get(key)?.settledLearningCorrect || 0)) {
        if (spiritCache.size >= 1000) spiritCache.delete(spiritCache.keys().next().value);
        spiritCache.set(key, outcome);
      }
      return outcome;
    } catch (error) {
      logger.error('[Raid spirit] pending settlement:', error?.message || error);
      return { uid, status:'pending', awarded:0 };
    }
  }
  return async function raidRoomHandler(req, res) {
    res.set?.('Cache-Control', 'no-store');
    let uid, db, playerDb;
    try {
      uid = await verifyRequest(req, resolveA);
      playerDb = resolveA().db;
      db = resolveC().db;
    } catch (error) {
      const status = error?.status || 503;
      if (status >= 500) logger.error('[Raid room] Firebase Admin unavailable:', error?.message || error);
      return res.status(status).json({ ok: false, error: error?.message || '團本服務尚未完成設定' });
    }

    const action = String(req.body?.action || '').trim();
    try {
      if (action === 'list-public') {
        // Browsing recruitment must never spend tickets or mutate A state.
        return res.json({ok:true,rooms:await listPublicRooms(db)});
      }
      if (action === 'join-public') {
        const roomId=safeRoomId(req.body?.roomId);
        if (!roomId) throw Object.assign(new Error('公開隊伍已失效'),{status:400});
        const player=await loadTrustedRaidPlayer(playerDb,uid);
        assertRaidAccess(player.trainingAccessScore);
        const ticketState=await syncRaidTickets(playerDb,uid);
        if(ticketState.count<1) throw Object.assign(new Error('沒有團本入場券'),{status:409,code:'raid-ticket-empty'});
        const result=await joinWaitingRoom(db,uid,roomId,player,null,true);
        return res.json({ok:true,...result,ticketState});
      }
      if (action === 'ticket-status') {
        const ticketState = await syncRaidTickets(playerDb, uid);
        return res.json({ ok:true, ticketState });
      }
      if (action === 'create') {
        const player = await loadTrustedRaidPlayer(playerDb, uid);
        const difficulty = String(req.body?.difficulty || 'normal');
        assertRaidAccess(player.trainingAccessScore, '', difficulty);
        const ticketState = await syncRaidTickets(playerDb, uid);
        if (ticketState.count < 1) throw Object.assign(new Error('目前沒有團本入場券；每日會補充 2 張，最多持有 5 張'), { status:409, code:'raid-ticket-empty' });
        const visibility=req.body?.visibility==='public'?'public':'private';
        const result = await createRoom(db, uid, player, difficulty, visibility);
        return res.json({ ok: true, ...result, ticketState });
      }
      if (action === 'quick') {
        const player = await loadTrustedRaidPlayer(playerDb, uid);
        const difficulty = String(req.body?.difficulty || 'normal');
        assertRaidAccess(player.trainingAccessScore, '', difficulty);
        const ticketState = await syncRaidTickets(playerDb, uid);
        if (ticketState.count < 1) throw Object.assign(new Error('目前沒有團本入場券；每日會補充 2 張，最多持有 5 張'), { status:409, code:'raid-ticket-empty' });
        const result = await findOrCreate(db, uid, player, difficulty);
        return res.json({ ok: true, ...result, ticketState });
      }
      if (action === 'join-code') {
        const player = await loadTrustedRaidPlayer(playerDb, uid);
        assertRaidAccess(player.trainingAccessScore);
        const ticketState = await syncRaidTickets(playerDb, uid);
        if (ticketState.count < 1) throw Object.assign(new Error('目前沒有團本入場券；每日會補充 2 張，最多持有 5 張'), { status:409, code:'raid-ticket-empty' });
        const result = await joinByCode(db, uid, req.body?.roomCode, player);
        return res.json({ ok: true, ...result, ticketState });
      }

      const roomId = safeRoomId(req.body?.roomId);
      if (!roomId) return res.status(400).json({ ok: false, error: '團本房間代碼無效' });
      if (action === 'set-visibility') {
        const result=await changeRecruitmentVisibility(db,uid,roomId,req.body?.visibility);
        return res.json({ok:true,room:result});
      }
      const ref = db.collection(COLLECTION).doc(roomId);
      // Catch up before accepting an answer, reconnect or heartbeat as well as
      // on the background timer. A sleeping/restarted server cannot skip damage.
      const [advanced, readyPlayer] = await Promise.all([
        advanceRaidRoom(db, ref),
        action === 'ready' ? loadTrustedRaidPlayer(playerDb, uid) : null
      ]);

      if (action === 'subscribe') {
        if (!advanced) return res.status(404).json({ok:false,error:'團本房間不存在'});
        requireMember(advanced,uid);
        return streamRaidRoom({req,res,ref,uid,initialRoom:advanced,logger,
          settleSpirit:room => settleSpirit(playerDb,uid,roomId,room)});
      }

      if (action === 'get') {
        if (!advanced) return res.status(404).json({ ok: false, error: '團本房間不存在' });
        const room = advanced;
        requireMember(room, uid);
        const spiritReward = await settleSpirit(playerDb, uid, roomId, room);
        return res.json({ ok: true, room: publicRoom(roomId, room), spiritReward });
      }

      if (action === 'reconnect') {
        const result = await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) return null;
          const room = snap.data() || {};
          const members = { ...membersOf(room) };
          if (!members[uid] || room.status === 'closed') return null;
          // A returning player must still see the result and claim a pending
          // reward if the server completed the fight while their tab was away.
          if (['won', 'lost'].includes(room.status)) return publicRoom(roomId, room);
          members[uid] = { ...members[uid], online: true, heartbeatAtMs: now() };
          const update = {members,revision:Math.max(0,finite(room.revision))+1};
          tx.update(ref, update);
          return publicRoom(roomId, { ...room, ...update });
        });
        const spiritReward = await settleSpirit(playerDb, uid, roomId, result);
        return res.json({ ok: true, roomId: result ? roomId : null, room: result, spiritReward });
      }

      if (action === 'kick') {
        const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
        if (!targetUid || targetUid.length > 128) throw Object.assign(new Error('請選擇要踢出的隊員'), { status:400 });
        const room = await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) throw Object.assign(new Error('隊伍不存在'), { status:404 });
          const current = snap.data() || {};
          requireMember(current, uid);
          if (current.hostUid !== uid || !memberOnline(membersOf(current)[uid]))
            throw Object.assign(new Error('只有在線隊長可以踢出隊員'), { status:403 });
          if (current.status !== 'waiting') throw Object.assign(new Error('團本開始後不能踢出隊員'), { status:409 });
          if (targetUid === uid) throw Object.assign(new Error('隊長不能踢出自己，請使用退出隊伍'), { status:400 });
          if (!Object.hasOwn(membersOf(current), targetUid)) throw Object.assign(new Error('這位隊員已不在隊伍中'), { status:404 });
          // Remove membership rather than marking offline, so reconnect/heartbeat cannot restore it.
          const members = Object.fromEntries(Object.entries(membersOf(current)).filter(([id]) => id !== targetUid));
          const update = { members, revision:Math.max(0,finite(current.revision))+1 };
          tx.update(ref, update);
          return publicRoom(roomId, { ...current, ...update });
        });
        return res.json({ ok:true, room });
      }

      if (action === 'ready') {
        // Refresh the combat projection from Firebase A at the last safe pre-battle boundary.
        // Equipment/stat changes after Ready do not mutate an active raid.
        const trusted = readyPlayer;
        assertRaidAccess(trusted.trainingAccessScore);
        const room = await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) throw Object.assign(new Error('隊伍不存在'), { status: 404 });
          const current = snap.data() || {};
          if (current.status !== 'waiting') throw Object.assign(new Error('團本已開始'), { status: 409 });
          const members = { ...membersOf(current) };
          const previous = requireMember(current, uid);
          members[uid] = {
            ...memberSnapshot(trusted, uid, previous.host === true),
            ready: req.body?.ready === true,
            joinedAtMs: finite(previous.joinedAtMs) || now(),
            online: true,
            heartbeatAtMs: now()
          };
          const update = {members,revision:Math.max(0,finite(current.revision))+1};
          tx.update(ref, update);
          return publicRoom(roomId, { ...current, ...update });
        });
        return res.json({ ok: true, room });
      }

      if (action === 'start') {
        if (!advanced) throw Object.assign(new Error('隊伍不存在'), { status:404 });
        const pre = advanced;
        requireMember(pre, uid);
        if (pre.hostUid !== uid) throw Object.assign(new Error('只有隊長可以開始'), { status:403 });
        if (pre.status !== 'waiting') {
          const ticketState = await syncRaidTickets(playerDb, uid);
          return res.json({ ok:true, room:publicRoom(roomId, pre), ticketState });
        }
        const preMembers = activeMembers(pre);
        if (!preMembers.length || preMembers.some(member => !member.ready)) {
          throw Object.assign(new Error('仍有隊員尚未準備'), { status:409 });
        }

        const reservation = await reserveRaidTickets(playerDb, roomId, preMembers, undefined, raidDifficulty.fromRoom(pre)?.id || 'normal');
        try {
          const room = await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists) throw Object.assign(new Error('隊伍不存在'), { status:404 });
            const current = snap.data() || {};
            requireMember(current, uid);
            if (current.hostUid !== uid) throw Object.assign(new Error('只有隊長可以開始'), { status:403 });
            if (current.status !== 'waiting') return publicRoom(roomId, current);
            const members = activeMembers(current);
            if (!members.length || members.some(member => !member.ready)) {
              throw Object.assign(new Error('仍有隊員尚未準備'), { status:409 });
            }
            const currentUids = members.map(member => String(member.uid || '')).filter(Boolean).sort();
            if (JSON.stringify(currentUids) !== JSON.stringify(reservation.memberUids)) {
              throw Object.assign(new Error('隊伍成員已變更，請重新確認後再開始'), { status:409 });
            }
            const boss = createRaidBoss(raidDifficulty.fromRoom(current)?.id || 'normal');
            const update = {
              revision: Math.max(0,finite(current.revision))+1,
              status: 'active',
              serverDrivenBoss: true,
              startedAtMs: now(),
              bossHp: boss.maxHp,
              bossMaxHp: boss.maxHp,
              bossBaseAttack: boss.baseAttack,
              bossPhase: boss.phase,
              bossActionCount: 0,
              lastBossAction: null,
              teamCycle: 1,
              teamCorrectUids: [],
              teamGuardReady: false,
              teamBurstTriggered: false,
              teamBurstCount: 0,
              ticketMemberUids: reservation.memberUids
            };
            tx.update(ref, update);
            return publicRoom(roomId, { ...current, ...update });
          });
          return res.json({ ok:true, room, ticketState:reservation.ticketsByUid[uid] || null });
        } catch (error) {
          if ([404,409].includes(error?.status)) await refundRaidTicketReservation(playerDb, roomId).catch(() => {});
          throw error;
        }
      }

      if (action === 'heartbeat') {
        await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          const current = snap.data() || {};
          const members = { ...membersOf(current) };
          if (!members[uid]||!['waiting','active'].includes(current.status)) return;
          const at=now(),last=finite(members[uid].heartbeatAtMs);
          // Suppress duplicate-tab/retried heartbeats only. Normal 8s cadence
          // and the 45s authoritative timeout remain unchanged.
          if(members[uid].online!==false&&last>0&&at>=last&&at-last<4000)return;
          members[uid] = { ...members[uid], online: true, heartbeatAtMs: at };
          tx.update(ref, { members,revision:Math.max(0,finite(current.revision))+1 });
        });
        return res.json({ ok: true });
      }

      if (action === 'player-action') {
        const id = Math.max(1, Math.floor(finite(req.body?.actionId, 1)));
        const questionId = cleanString(req.body?.questionId || '', 180);
        const choice = Math.floor(finite(req.body?.choice, -1));
        if (!questionId || choice < 0 || choice > 3 || typeof req.body?.ticket !== 'string') {
          return res.status(400).json({ ok: false, error: '團本作答資料無效' });
        }
        const question = assertRaidQuestionTicket(readRaidQuestionTicket(req.body.ticket), {
          uid, roomId, actionId: id, questionId
        });
        const correct = choice === question.answerIndex;
        const result = await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) throw Object.assign(new Error('團本房間不存在'), { status: 404 });
          const current = snap.data() || {};
          const members = { ...membersOf(current) };
          const me = requireMember(current, uid);

          if (id <= finite(me.lastActionId)) {
            const prior = me.lastPlayerResolution;
            return {
              room: publicRoom(roomId, current),
              resolution: prior && finite(prior.actionId) === id && prior.questionId === questionId ? prior : null
            };
          }
          // A committed answer remains recoverable after a final hit or death.
          if (current.status !== 'active' || me.alive === false) return { room: publicRoom(roomId, current), resolution: null };
          if (id !== Math.floor(finite(me.lastActionId)) + 1) {
            throw Object.assign(new Error('團本出手序號不同步，請等待房間重新同步'), { status: 409 });
          }
          const answered = Array.isArray(me.answeredQuestionIds) ? me.answeredQuestionIds : [];
          if (answered.includes(questionId)) {
            throw Object.assign(new Error('這道團本題目已經結算'), { status: 409 });
          }

          const combat = resolvePlayerAction({ ...me }, { roomId, actionId: id, correct, bossHp:current.bossHp, bossMaxHp:current.bossMaxHp });
          // 第三題答錯仍可能由前兩題蓄星造成傷害。
          const personalDamage = Math.max(0, Math.round(finite(combat.damage)));
          const previousContributors = Array.isArray(current.teamCorrectUids) ? current.teamCorrectUids : [];
          const teamCorrectUids = correct ? [...new Set([...previousContributors, uid])] : [...previousContributors];
          const teamGuardReady = current.teamGuardReady === true ||
            teamCorrectUids.length >= RAID_TEAMWORK.guardContributors;
          const teamBurstDamage = correct && current.teamBurstTriggered !== true &&
            teamCorrectUids.length >= RAID_TEAMWORK.burstContributors ? RAID_TEAMWORK.burstDamage : 0;
          const teamBurstTriggered = current.teamBurstTriggered === true || teamBurstDamage > 0;
          const dealt = personalDamage + teamBurstDamage;
          const nextBossHp = Math.max(0, Math.round(finite(current.bossHp)) - dealt);
          const resolution = {
            actionId: id,
            questionId,
            correct,
            cultivationGain: correct ? 1 : 0,
            goldGain: correct ? answerGold.perCorrect(me.totalScore) : 0,
            spiritGain: correct && finite(me.totalScore) >= 120 ? 1 : 0,
            correctIndex: question.answerIndex,
            explanation: cleanString(question.explanation || '', 3000),
            damage: dealt,
            personalDamage,
            critical: combat.critical === true,
            comboHits: combat.comboHits || [],
            innateSkill: combat.innateSkill || '',
            starfallCount: combat.starfallCount || 0,
            starDamage: combat.starDamage || 0,
            innateEffects: combat.innateEffects || [],
            meteorHits: combat.meteorHits || [],
            specialImpact: combat.specialImpact || '',
            healingDamage: combat.healingDamage || 0,
            teamBurstDamage,
            teamContributors: teamCorrectUids.length,
            teamGuardReady,
            healed: Math.max(0, Math.round(finite(combat.healed))),
            playerHp: Math.max(0, Math.round(finite(combat.member.hp))),
            bossHp: nextBossHp
          };
          members[uid] = {
            ...combat.member,
            alive: finite(combat.member.hp) > 0,
            damage: Math.max(0, Math.round(finite(me.damage))) + dealt,
            correct: Math.max(0, Math.round(finite(me.correct))) + (correct ? 1 : 0),
            learningCorrect: Math.max(0, Math.floor(finite(me.learningCorrect))) + resolution.cultivationGain,
            spiritCorrect: Math.max(0, Math.floor(finite(me.spiritCorrect))) + resolution.spiritGain,
            attempts: Math.max(0, Math.round(finite(me.attempts))) + 1,
            lastActionId: id,
            answeredQuestionIds: [...answered, questionId].slice(-30),
            lastPlayerResolution: resolution,
            online: true,
            heartbeatAtMs: now()
          };
          const update = {
            revision: Math.max(0,finite(current.revision))+1,
            members,
            bossHp: nextBossHp,
            bossPhase: bossPhase(nextBossHp, current.bossMaxHp),
            teamCorrectUids,
            teamGuardReady,
            teamBurstTriggered,
            teamBurstCount: Math.max(0, Math.floor(finite(current.teamBurstCount))) + (teamBurstDamage > 0 ? 1 : 0)
          };
          if (nextBossHp <= 0) {
            update.status = 'won';
            update.finishedAtMs = now();
          }
          tx.update(ref, update);
          return { room: publicRoom(roomId, { ...current, ...update }), resolution };
        });
        const spiritReward = await settleSpirit(playerDb, uid, roomId, result.room);
        return res.json({ ok: true, ...result, spiritReward });
      }

      if (action === 'boss-defense' || action === 'member-state' || action === 'advance-boss') {
        // Older clients may acknowledge an animation. These compatibility calls
        // only read the server's settled result and never apply another hit.
        const snap = await ref.get();
        if (!snap.exists) return res.status(404).json({ ok: false, error: '團本房間不存在' });
        const current = snap.data() || {};
        const me = requireMember(current, uid);
        const seen = Math.floor(finite(req.body?.bossActionSeen));
        const resolution = action === 'boss-defense' && me.lastBossResolution?.bossActionSeen === seen
          ? me.lastBossResolution : null;
        return res.json({ ok: true, room: publicRoom(roomId, current), resolution });
      }

      if (action === 'leave') {
        await db.runTransaction(async tx => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          const current = snap.data() || {};
          const members = { ...membersOf(current) };
          if (!members[uid]) return;
          members[uid] = { ...members[uid], online: false, ready: false, host: false, heartbeatAtMs: now() };
          let hostUid = current.hostUid;
          if (hostUid === uid) {
            const replacement = Object.values(members).find(member => member?.uid !== uid && memberOnline(member));
            hostUid = replacement?.uid || uid;
            if (replacement) members[replacement.uid] = { ...replacement, host: true };
          }
          const update = { members, hostUid,revision:Math.max(0,finite(current.revision))+1 };
          if (!Object.values(members).some(memberOnline)) update.status = 'closed';
          tx.update(ref, update);
        });
        return res.json({ ok: true });
      }

      return res.status(400).json({ ok: false, error: '未知的團本房間操作' });
    } catch (error) {
      const status = error?.status || 503;
      logger.error('[Raid room]', action || 'unknown', error?.code || error?.message || error);
      return res.status(status).json({ ok: false, error: error?.message || '團本房間暫時無法使用' });
    }
  };
}

module.exports = function registerRaidRoomApi(app) {
  app.post('/api/raid/room', createHandler());
};
module.exports.startScheduler = options => startRaidScheduler({
  resolveDb: () => raidRepository.resolve().db, ...options
});
module.exports.__test = {
  COLLECTION, MAX_MEMBERS, STALE_MS, ROOM_TTL_MS, RAID_ROOM_VERSION, RAID_BOSS_ID,
  BOSS_ACTION_INTERVAL_MS, RAID_DAILY_TICKETS, RAID_TICKET_CAP, RAID_TICKET_RESERVATION_COLLECTION,
  finite, membersOf, memberOnline, activeMembers, roomUsable, safeRoomId, safeRoomCode,
  raidTicketDate, accrueRaidTickets, syncRaidTickets, reserveRaidTickets, refundRaidTicketReservation,
  memberSnapshot, createRoom, joinWaitingRoom, findOrCreate, listPublicRooms, recruitmentCard,
  changeRecruitmentVisibility, createHandler
};
