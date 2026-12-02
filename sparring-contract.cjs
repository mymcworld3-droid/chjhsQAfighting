'use strict';

// Stage A0: server-only sparring data contracts. No routes, database writes,
// feature exposure, economy calls, or changes to existing battle modes.
const { createHash } = require('node:crypto');
const VERSION = 1;
const MODE = 'sparring';
// Public fair 1v1 on D1; explicit pilot/off and other backends remain restricted.
const ENABLED = require('./sparring-release-policy.cjs').ACTIVE.enabled;
const COLLECTIONS = Object.freeze({
  rooms: 'sparringRooms', codes: 'sparringRoomCodes',
  memberships: 'sparringMemberships', matches: 'sparringMatches',
  operations: 'sparringOperationReceipts', invitations: 'sparringInvitations',
  history: 'sparringHistory'
});
const RULES = Object.freeze({
  turnBased: Object.freeze({ simultaneousQuestions: true, questionsPerPlayer: 2,
    initialStamina: 2, maxStamina: 10, correct: 4, wrong: 1,
    answerMs: 50000, actionMs: 30000, moveCost: 1, attacks: 2, actions: 16,
    turnLimit: 60 }),
  realtime: Object.freeze({ simultaneousActions: true, questionsPerPlayer: 0,
    initialStamina: 10, maxStamina: 10, regenMs: 1000, moveCost: 1,
    durationMs: 180000 })
});
const MAP_IDS = Object.freeze(['courtyard', 'bamboo', 'ruins']);
const ROOM_STATES = Object.freeze(['waiting','ready','active','finished','closed','cancelled','expired']);
const VISIBILITIES = Object.freeze(['public','private','friends']);
const BATTLE_MODES = Object.freeze(['turnBased','realtime']);
const POWER_MODES = Object.freeze(['fair','free']);
const DEFAULT_SETTINGS = Object.freeze({ battleMode: 'turnBased', powerMode: 'fair',
  mapId: 'courtyard', format: '1v1', series: 'single' });
const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}); };
const safeUid = v => typeof v === 'string' && /^[^/\x00-\x1f\x7f]{1,128}$/.test(v) && !['.','..'].includes(v);
const safeId = (v,prefix) => typeof v === 'string' && new RegExp('^'+prefix+'-[a-f0-9]{32}$').test(v);
const safeOperation = v => typeof v === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(v);
const safeTime = v => Number.isSafeInteger(v) && v >= 0;
function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(k => typeof k !== 'string' || !allowed.includes(k))) fail('切磋資料格式錯誤');
}
function enumValue(v, values) { if (!values.includes(v)) fail('切磋設定不支援'); return v; }
function normalizeSettings(input={}) {
  fields(input,Object.keys(DEFAULT_SETTINGS));
  const s = {...DEFAULT_SETTINGS,...input};
  enumValue(s.battleMode,BATTLE_MODES); enumValue(s.powerMode,POWER_MODES);
  enumValue(s.mapId,MAP_IDS); enumValue(s.format,['1v1']); enumValue(s.series,['single','bo3','bo5']);
  return s;
}
function createRoom({roomId,hostUid,visibility='private',settings={},now}) {
  if (!safeId(roomId,'sparring-room') || !safeUid(hostUid) || !safeTime(now)) fail('切磋房間資料錯誤');
  return {id:roomId,mode:MODE,rulesVersion:VERSION,status:'waiting',
    visibility:enumValue(visibility,VISIBILITIES),hostUid,settings:normalizeSettings(settings),
    members:[{uid:hostUid,team:0,ready:false}],matchId:null,
    revision:0,createdAtMs:now,updatedAtMs:now};
}
function roomMembers(room) {
  if (room?.mode!==MODE || room.rulesVersion!==VERSION || !safeId(room.id,'sparring-room') ||
      !ROOM_STATES.includes(room.status) || !Array.isArray(room.members) ||
      room.members.length<1 || room.members.length>2 ||
      room.members.some((m,i)=>!safeUid(m?.uid)||m.team!==i||typeof m.ready!=='boolean') ||
      new Set(room.members.map(m=>m.uid)).size!==room.members.length ||
      room.members[0].uid!==room.hostUid) fail('無效的切磋房間');
  return room.members;
}
function requireMember(room,uid) {
  if (!safeUid(uid) || !roomMembers(room).some(m=>m.uid===uid)) fail('不是切磋房間成員',403);
}
function membership(room,uid) {
  requireMember(room,uid);
  return {mode:MODE,rulesVersion:VERSION,uid,roomId:room.id};
}
// Draft only. A4/B6 will atomically start the match and attach trusted actors;
// no combat command can use this pending record.
function createMatchDraft(room,{matchId,seed,now}) {
  const members=roomMembers(room);
  if (room.status!=='ready' || members.length!==2 || !members.every(m=>m.ready) ||
      room.matchId!==null) fail('房間尚未準備完成',409);
  if (!safeId(matchId,'sparring-match') || typeof seed!=='string' ||
      !/^[a-f0-9]{32}$/.test(seed) || !safeTime(now)) fail('切磋場次格式錯誤');
  return {id:matchId,roomId:room.id,mode:MODE,rulesVersion:VERSION,status:'pending',
    settings:normalizeSettings(room.settings),teams:members.map(m=>({uid:m.uid,team:m.team})),
    seed,actors:[],clocks:null,revision:0,eventSequence:0,events:[],
    result:null,createdAtMs:now,updatedAtMs:now};
}
// Private receipts use all three identity dimensions, independent of any
// existing battle/quest/reward receipt. Storage and atomic replay follow A4+.
function operationReceiptId(matchId,uid,operationId) {
  if (!safeId(matchId,'sparring-match')||!safeUid(uid)||!safeOperation(operationId)) fail('切磋操作格式錯誤');
  return createHash('sha256').update(JSON.stringify([MODE,matchId,uid,operationId])).digest('hex');
}
// An explicit allowlist avoids leaking private codes, seeds, questions,
// receipts or future server fields. Public discovery is a separate A3 view.
function memberRoomView(room,uid) {
  requireMember(room,uid);
  return {id:room.id,mode:MODE,rulesVersion:VERSION,status:room.status,
    visibility:enumValue(room.visibility,VISIBILITIES),hostUid:room.hostUid,
    settings:normalizeSettings(room.settings),
    members:room.members.map(m=>({uid:m.uid,team:m.team,ready:m.ready})),
    matchId:room.matchId,revision:room.revision};
}
function vitals(actor) {
  if (!safeUid(actor?.uid)||!Number.isFinite(actor.maxHp)||actor.maxHp<=0||
      !Number.isFinite(actor.hp)||!Number.isFinite(actor.shield??0)) fail('切磋生命資料錯誤');
  const hp=Math.max(0,Math.min(actor.maxHp,actor.hp));
  return {uid:actor.uid,name:typeof actor.name==='string'?actor.name.slice(0,64):'修士',
    realm:typeof actor.realm==='string'?actor.realm.slice(0,32):'',
    hp,maxHp:actor.maxHp,ratio:hp/actor.maxHp,shield:Math.max(0,actor.shield??0)};
}
// This is only the data projection for B8, not a new battle UI. Derive
// left/right from the authenticated viewer, not from host/guest order.
function duelVitals(match,uid) {
  if (match?.mode!==MODE||match.rulesVersion!==VERSION||!safeId(match.id,'sparring-match')||
      !Array.isArray(match.teams)||match.teams.length!==2||!Array.isArray(match.actors)||
      match.actors.length!==2) fail('無效的切磋場次');
  const members=match.teams.map(t=>t?.uid);
  if (members.some(v=>!safeUid(v))||new Set(members).size!==2||
      !members.includes(uid)||new Set(match.actors.map(a=>a?.uid)).size!==2||
      match.actors.some(a=>!members.includes(a?.uid))) fail('無效的切磋成員',403);
  return {self:vitals(match.actors.find(a=>a.uid===uid)),
    opponent:vitals(match.actors.find(a=>a.uid!==uid))};
}
module.exports=Object.freeze({VERSION,MODE,ENABLED,COLLECTIONS,RULES,MAP_IDS,ROOM_STATES,
  DEFAULT_SETTINGS,normalizeSettings,createRoom,membership,createMatchDraft,
  operationReceiptId,memberRoomView,duelVitals});
