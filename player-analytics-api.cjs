'use strict';

// Anonymous browser cohorts + authenticated player cohorts. Never store quiz text,
// answers, e-mail, IP addresses or user-agent strings in analytics.
const crypto = require('node:crypto');
const Engagement = require('./player-engagement.cjs');
const {fenceRef}=require('./analytics-privacy.cjs');
const { queueAnalyticsCleanup } = require('./analytics-retention.cjs');
const { adminProject, PROJECT_IDS } = require('./firebase-admin-projects.cjs');
const COOKIE = 'qa_analytics_vid';
const TYPES = new Set(['question_started', 'answer_completed', 'social_participated', 'question_load_failed', 'app_load_success', 'app_load_failed']);
const MODES = new Set(['solo', 'raid', 'duel', 'meditation', 'other']);
const LIMIT = 12000;
const DAY_MS = 86400000;

function dayOf(date) {
  return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
function plusDays(day, amount) {
  return new Date(Date.parse(day + 'T00:00:00Z') + amount * DAY_MS).toISOString().slice(0, 10);
}
function percent(n, d) { return d ? Math.round(1000 * n / d) / 10 : null; }
function readVisitor(req, res) {
  const match = /(?:^|;\s*)qa_analytics_vid=([a-f0-9]{32})(?:;|$)/.exec(String(req.get?.('cookie') || ''));
  if (match) return match[1];
  const id = crypto.randomBytes(16).toString('hex');
  const secure = req.secure || req.get?.('x-forwarded-proto') === 'https';
  res.append?.('Set-Cookie', COOKIE + '=' + id + '; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
  return id;
}
function httpError(code, message) {
  const err = new Error(message); err.status = code; return err;
}
function bearer(req) {
  const m = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(req.get?.('authorization') || ''));
  return m ? m[1] : '';
}
async function identity(req, a, optional = false) {
  const token = bearer(req);
  if (!token) {
    if (optional) return null;
    throw httpError(401, '請先登入才能記錄遊戲事件。');
  }
  let decoded;
  try { decoded = await a.auth.verifyIdToken(token, true); }
  catch (_) { throw httpError(401, '登入已過期。'); }
  if (!decoded?.uid || decoded.aud !== PROJECT_IDS.A ||
      decoded.iss !== 'https://securetoken.google.com/' + PROJECT_IDS.A) {
    throw httpError(401, '帳號所屬專案不正確。');
  }
  return decoded.uid;
}
function daysWith(values, today) {
  const minDay = plusDays(today, -90);
  return [...new Set([...(Array.isArray(values) ? values : []), today])]
    .filter(day => typeof day === 'string' && day >= minDay && day <= today)
    .sort();
}
function newPlayerData(uid, createdDay, today, now) {
  return {
    uid, firstDay: createdDay || today, firstTrackedDay: today,
    // Unknown creation dates must not be treated as new registrations.
    cohortEligible: !!createdDay && createdDay === today,
    seenDays: [today], totalAnswers: 0,
    firstQuestionAt: null, firstThreeAt: null, socialDays: [],
    lastDay: today, lastAt: now
  };
}
async function createdDayFor(a, uid, today) {
  const user = await a.auth.getUser(uid);
  const date = new Date(user.metadata?.creationTime || 0);
  return Number.isFinite(date.getTime()) && date.getTime() > 0 ? dayOf(date) : null;
}
async function recordVisit(db, a, uid, vid, today, now) {
  const visitorRef = db.collection('playerAnalyticsVisitors').doc(vid);
  const playerRef = uid ? db.collection('playerAnalyticsPlayers').doc(uid) : null;
  const dailyRef = uid ? db.collection('playerAnalyticsDaily').doc(crypto.createHash('sha256').update(uid + ':' + today).digest('hex')) : null;
  const prior = playerRef ? await playerRef.get() : null;
  const createdDay = uid && !prior.exists ? await createdDayFor(a, uid, today) : null;
  await db.runTransaction(async tx => {
    const [visitor, player, daily, fence] = await Promise.all([
      tx.get(visitorRef), playerRef ? tx.get(playerRef) : null, dailyRef ? tx.get(dailyRef) : null,uid?tx.get(fenceRef(db,uid)):null
    ]);
    if(fence?.exists)return;
    if (!visitor.exists) {
      tx.set(visitorRef, { firstDay: today, firstAt: now, lastDay: today, lastAt: now, started: false, firstStartDay: null });
    } else if (visitor.data().lastDay !== today) {
      tx.update(visitorRef, { lastDay: today, lastAt: now });
    }
    if (playerRef) {
      if (!player.exists) tx.set(playerRef, newPlayerData(uid, createdDay, today, now));
      else if (player.data().lastDay !== today) tx.update(playerRef, { lastDay: today, lastAt: now, seenDays: daysWith(player.data().seenDays, today) });
      // A returning player who does not answer is still active on that day.
      if (!daily.exists) tx.set(dailyRef, { uid, day: today, lastAt: now }, { merge: true });
    }
  });
}
async function recordEvent(db, a, uid, vid, item, today, now) {
  const type = String(item?.type || '');
  const mode = String(item?.mode || 'other');
  const eventId = String(item?.eventId || '');
  if (!TYPES.has(type) || !MODES.has(mode) || !/^[A-Za-z0-9_-]{8,100}$/.test(eventId)) {
    throw httpError(400, '事件類型、模式或識別碼無效。');
  }
  if (type === 'question_started' && mode !== 'solo') throw httpError(400, '題目開始模式不正確。');
  if (type === 'question_load_failed' && mode !== 'solo') throw httpError(400, '載入失敗模式不正確。');
  if (type === 'social_participated' && !['raid', 'duel'].includes(mode)) throw httpError(400, '社交模式不正確。');
  const eventKey = crypto.createHash('sha256').update(uid + ':' + eventId).digest('hex');
  const eventRef = db.collection('playerAnalyticsEvents').doc(eventKey);
  const visitorRef = db.collection('playerAnalyticsVisitors').doc(vid);
  const playerRef = db.collection('playerAnalyticsPlayers').doc(uid);
  const dailyRef = db.collection('playerAnalyticsDaily').doc(crypto.createHash('sha256').update(uid + ':' + today).digest('hex'));
  let creationLookup;
  return db.runTransaction(async tx => {
    const [existing, player, visitor, daily, fence] = await Promise.all([
      tx.get(eventRef), tx.get(playerRef), tx.get(visitorRef), tx.get(dailyRef),tx.get(fenceRef(db,uid))
    ]);
    if(fence.exists)return {duplicate:true};
    if (existing.exists) return { duplicate: true };
    const p = player.exists ? player.data() : newPlayerData(uid, await (creationLookup||=createdDayFor(a,uid,today)), today, now);
    const d = daily.exists ? daily.data() : {};
    const increment = (name, bool) => (Number(d[name]) || 0) + (bool ? 1 : 0);
    const isAnswer = type === 'answer_completed';
    const isStart = type === 'question_started';
    const isSoloAnswer = isAnswer && mode === 'solo';
    const isSocial = type === 'social_participated';
    const totalAnswers = (Number(p.totalAnswers) || 0) + (isAnswer ? 1 : 0);
    const playerPatch = {
      lastDay: today, seenDays: daysWith(p.seenDays, today),
      totalAnswers,
      firstQuestionAt: p.firstQuestionAt || (isStart || isSoloAnswer ? now : null),
      firstThreeAt: p.firstThreeAt || (totalAnswers >= 3 ? now : null),
      socialDays: isSocial ? daysWith(p.socialDays, today) : (p.socialDays || []),
      hadFirstDayFailure: !!p.hadFirstDayFailure || (type === 'app_load_failed' && p.firstDay === today)
    };
    if (!player.exists) tx.set(playerRef, { ...p, ...playerPatch, lastAt: now });
    else if (Object.keys(playerPatch).some(key => JSON.stringify(p[key]) !== JSON.stringify(playerPatch[key]))) {
      tx.update(playerRef, { ...playerPatch, lastAt: now });
    }
    if (!visitor.exists) tx.set(visitorRef, {
      firstDay: today, firstAt: now, lastDay: today, lastAt: now, started: isStart || isSoloAnswer,
      firstStartDay: isStart || isSoloAnswer ? today : null
    });
    else {
      const v = visitor.data();
      const patch = {
        lastDay: today, started: !!v.started || isStart || isSoloAnswer,
        firstStartDay: v.firstStartDay || (isStart || isSoloAnswer ? today : null)
      };
      if (Object.keys(patch).some(key => v[key] !== patch[key])) {
        tx.update(visitorRef, { ...patch, lastAt: now });
      }
    }
    tx.set(dailyRef, {
      uid, day: today, lastAt: now,
      answers: increment('answers', isAnswer),
      starts: increment('starts', isStart),
      social: increment('social', isSocial),
      loadFailures: increment('loadFailures', type === 'question_load_failed'),
      soloAnswers: increment('soloAnswers', isAnswer && mode === 'solo'),
      raidAnswers: increment('raidAnswers', isAnswer && mode === 'raid'),
      duelAnswers: increment('duelAnswers', isAnswer && mode === 'duel'),
      meditationAnswers: increment('meditationAnswers', isAnswer && mode === 'meditation'),
      appLoads: increment('appLoads', type === 'app_load_success' || type === 'app_load_failed'),
      appFailures: increment('appFailures', type === 'app_load_failed')
    }, { merge: true });
    tx.create(eventRef, {
      uid, day: today, type, mode, at: now,
      ...(['app_load_success','app_load_failed'].includes(type)&&['safari','other'].includes(item.device?.browser)&&['mobile','desktop','unknown'].includes(item.device?.kind)?{device:{browser:item.device.browser,kind:item.device.kind,loadMs:Number.isSafeInteger(item.device.loadMs)&&item.device.loadMs>=0&&item.device.loadMs<=120000?item.device.loadMs:null}}:{}),
      expireAt: new Date(now.getTime() + 90 * DAY_MS)
    });
    return { duplicate: false };
  });
}
// One server-timed sample per player across tabs and devices. No client duration.
async function recordPresence(db, uid, now) {
  const day = dayOf(now), ms = now.getTime();
  const ref = db.collection('playerAnalyticsDaily').doc(crypto.createHash('sha256').update(uid + ':' + day).digest('hex'));
  return db.runTransaction(async tx => {
    const [snap,fence]=await Promise.all([tx.get(ref),tx.get(fenceRef(db,uid))]);
    if(fence.exists)return {duplicate:true};
    const d=snap.exists?snap.data():{};
    const prev = Number(d.presenceAtMs) || 0, gap = ms - prev;
    if (prev && gap < 45000) return { duplicate: true };
    const seconds = prev && gap <= 90000 ? Math.min(60, Math.floor(gap / 1000)) : 0;
    if(!prev){
      const player=db.collection('playerAnalyticsPlayers').doc(uid),p=await tx.get(player);
      if(p.exists&&p.data().lastDay!==day)tx.update(player,{lastDay:day,lastAt:now,seenDays:daysWith(p.data().seenDays,day)});
    }
    tx.set(ref, { uid, day, presenceAtMs: ms, presenceSeconds: (Number(d.presenceSeconds) || 0) + seconds, presenceHours: Engagement.addHours(d.presenceHours,ms,seconds) }, { merge: true });
    return { duplicate: false };
  });
}
// Server-only: verified reward/settlement receipts, never public event input.
// Prepare all reads before a caller's reward transaction writes. The returned
// projection is committed atomically with the reward receipt and deletion fence.
async function prepareVerifiedBattle(tx,db,uid,receipt,mode,outcome,now=new Date(),balance=null) {
  if (!['duel','dungeon'].includes(mode) || !['win','loss','draw'].includes(outcome)) return ()=>false;
  const day = dayOf(now);
  const id = crypto.createHash('sha256').update(JSON.stringify(['verified-battle-v1',uid,mode,receipt])).digest('hex');
  const event = db.collection('playerAnalyticsEvents').doc(id);
  const daily = db.collection('playerAnalyticsDaily').doc(crypto.createHash('sha256').update(uid + ':' + day).digest('hex'));
  const [old,snap,fence]=await Promise.all([tx.get(event),tx.get(daily),tx.get(fenceRef(db,uid))]);
  return ()=>{
    if(fence.exists)return false;
    if (old.exists) {if(balance&&!old.data().balance)tx.update(event,{balance});return false;}
    const d = snap.exists ? snap.data() : {};
    tx.create(event,{uid,day,type:'battle_completed',mode,outcome,...(balance?{balance}:{}),at:now,expireAt:new Date(now.getTime()+90*DAY_MS)});
    tx.set(daily,{uid,day,verifiedBattles:(Number(d.verifiedBattles)||0)+1,
      verifiedWins:(Number(d.verifiedWins)||0)+(outcome==='win'?1:0)}, {merge:true});
    return true;
  };
}
async function recordVerifiedBattle(db,uid,receipt,mode,outcome,now=new Date(),balance=null) {
  if (!['duel','dungeon'].includes(mode) || !['win','loss','draw'].includes(outcome)) return false;
  return db.runTransaction(async tx=>(await prepareVerifiedBattle(tx,db,uid,receipt,mode,outcome,now,balance))());
}
// Server-only cooperative dungeon phase event. It does not assert a loss.
async function recordDungeonPhase(db,uid,receipt,phase,now=new Date(),balance=null){
  if(!['start','left','disbanded','cancelled'].includes(phase)||!Engagement.uidOk(uid))return false;
  const id=crypto.createHash('sha256').update(JSON.stringify(['dungeon-phase-v1',uid,receipt,phase])).digest('hex');
  const ref=db.collection('playerAnalyticsEvents').doc(id);
  return db.runTransaction(async tx=>{
    const [old,fence]=await Promise.all([tx.get(ref),tx.get(fenceRef(db,uid))]);
    if(old.exists||fence.exists)return false;
    tx.set(ref,{uid,day:dayOf(now),type:phase==='start'?'dungeon_started':'dungeon_exit',mode:'dungeon',phase,...(balance?{balance}:{}),at:now,expireAt:new Date(now.getTime()+90*DAY_MS)});
    return true;
  });
}
// Server-only immutable projection of an already guarded gameplay transaction.
function writeVerifiedSample(tx,db,uid,receipt,mode,kind,result,atMs,balance=null,learning=null) {
  if (!['trial','weaponDungeon','sparring','dungeon','duel','enlightenment','meditation','tower','immortal','adaptive'].includes(mode) ||
      !Number.isSafeInteger(atMs)||atMs<0 ||
      !(kind==='verified_answer'?typeof result==='boolean':(kind==='verified_battle'&&['win','loss','draw'].includes(result)||kind==='verified_exit'&&result==='exit'))) return;
  const at=new Date(atMs),id=crypto.createHash('sha256').update(JSON.stringify(['analytics-v2',kind,mode,uid,receipt])).digest('hex');
  tx.set(db.collection('playerAnalyticsEvents').doc(id),{uid,day:dayOf(at),type:kind,mode,
    ...(kind==='verified_answer'?{correct:result}:{outcome:result}),...(balance&&kind!=='verified_answer'?{balance}:{}),...(learning&&kind==='verified_answer'?{learning}:{}),...(kind==='verified_answer'?{authority:'server-settlement',evidence:require('./learning-evidence.cjs').provenance(mode,receipt,learning?.hintObserved===true?'observed-hint':learning?.hintObserved===false?'no-observed-hint':'unknown')}:{}),at,expireAt:new Date(atMs+90*DAY_MS)});
}
function overview({days,samples=[],accounts=null,now,range,truncated=false}) {
  const today=dayOf(now),start=plusDays(today,1-range),month=plusDays(today,-29);
  const valid=days.filter(d=>d.uid&&d.day>=month&&d.day<=today);
  const distinct=n=>new Set(valid.filter(d=>d.day>=plusDays(today,1-n)).map(d=>d.uid)).size;
  const chosen=valid.filter(d=>d.day>=start),sum=(rows,key)=>rows.reduce((n,d)=>n+(Number(d[key])||0),0);
  const observed=samples.filter(e=>e.day>=start&&e.day<=today);
  const answers=observed.filter(e=>e.type==='verified_answer'&&typeof e.correct==='boolean'),battles=observed.filter(e=>e.type==='verified_battle');
  const presence=chosen.filter(d=>Number(d.presenceAtMs)>0);
  const modes=['solo','raid','duel','meditation'].map(key=>({key,answers:sum(chosen,key+'Answers')}));
  const verifiedModes=['trial','weaponDungeon','sparring','dungeon','duel','enlightenment','meditation','tower','immortal'].map(key=>({key,answers:answers.filter(e=>e.mode===key).length,battles:battles.filter(e=>e.mode===key).length}));
  const realms={};
  if(accounts!==null){
    const {PATH_REALMS,attainedPathScore}=require('./public/cultivation/quest-rules.js');
    for(const user of accounts){const score=attainedPathScore(user.stats||{}),name=!user.stats?'未建立修為':PATH_REALMS.find(r=>r.score===score)?.name||'未知';realms[name]=(realms[name]||0)+1;}
  }
  return {from:start,to:today,asOf:now.toISOString(),dau:distinct(1),wau:distinct(7),mau:distinct(30),
    online:new Set(valid.filter(d=>Number(d.presenceAtMs)>=now.getTime()-90000&&Number(d.presenceAtMs)<=now.getTime()).map(d=>d.uid)).size,
    active:distinct(range),sampledPlayers:new Set(presence.map(d=>d.uid)).size,seconds:sum(presence,'presenceSeconds'),
    answers:answers.length,correct:answers.filter(e=>e.correct).length,battles:battles.length+sum(chosen,'verifiedBattles'),wins:battles.filter(e=>e.outcome==='win').length+sum(chosen,'verifiedWins'),
    modes,verifiedModes,realms:accounts===null?null:Object.entries(realms).map(([label,count])=>({label,count})),accounts:accounts===null?null:accounts.length,truncated,
    trend:Array.from({length:range},(_,i)=>{const day=plusDays(start,i),rows=chosen.filter(d=>d.day===day);return {day,active:new Set(rows.map(d=>d.uid)).size,seconds:sum(rows,'presenceSeconds')};})};
}
function buildReport({ visitors, players, days, events, now, range, truncated, samples=[], accounts=null }) {
  const today = dayOf(now), first = plusDays(today, -range), cohortEnd = plusDays(today, -1);
  const recent = plusDays(today, -6);
  const visitorCohorts = visitors.filter(v => v.firstDay >= first && v.firstDay <= cohortEnd);
  const playerCohorts = players.filter(p => p.cohortEligible === true && p.firstDay >= first && p.firstDay <= cohortEnd);
  const eligible = players.filter(p => p.cohortEligible === true);
  const startedVisitors = visitorCohorts.filter(v => v.firstStartDay === v.firstDay).length;
  const toMs = v => v?.toMillis?.() || v?.toDate?.()?.getTime?.() || (v ? new Date(v).getTime() : 0);
  // A completed first loop means three answers within 24 hours of the first
  // successfully displayed solo question; immature starters are excluded.
  const matureStarters = playerCohorts.filter(p => {
    const t = toMs(p.firstQuestionAt);
    return t > 0 && t <= now.getTime() - DAY_MS;
  });
  const startedPlayers = matureStarters.length;
  const threePlayers = matureStarters.filter(p => {
    const first = toMs(p.firstQuestionAt), third = toMs(p.firstThreeAt);
    return third >= first && third <= first + DAY_MS;
  }).length;
  const retained = n => {
    // Compare seven fully completed return days, never the incomplete current day.
    const matured = eligible.filter(p => p.firstDay >= plusDays(today, -(range + n)) && p.firstDay <= plusDays(today, -(n + 1)));
    const returned = matured.filter(p => (p.seenDays || []).includes(plusDays(p.firstDay, n))).length;
    return { returned, eligible: matured.length, rate: percent(returned, matured.length) };
  };
  const d1 = retained(1), d7 = retained(7), d14=retained(14), d30=retained(30);
  const weeklyDays = days.filter(d => d.day >= recent && d.day <= today);
  const active = new Set(weeklyDays.map(d => d.uid));
  const social = new Set(weeklyDays.filter(d => (Number(d.social) || 0) > 0).map(d => d.uid));
  const sum = key => weeklyDays.reduce((n, d) => n + (Number(d[key]) || 0), 0);
  const started = sum('starts'), failed = sum('loadFailures');
  const d1Group = eligible.filter(p => p.firstDay >= plusDays(today, -(range + 1)) && p.firstDay <= plusDays(today, -2));
  const socialCohort = d1Group.filter(p => (p.socialDays || []).includes(p.firstDay));
  const nonSocialCohort = d1Group.filter(p => !(p.socialDays || []).includes(p.firstDay));
  const failCohort = d1Group.filter(p => p.hadFirstDayFailure);
  const noFailCohort = d1Group.filter(p => !p.hadFirstDayFailure);
  const cohortD1 = group => {
    const returned = group.filter(p => (p.seenDays || []).includes(plusDays(p.firstDay, 1))).length;
    return { returned, eligible: group.length, rate: percent(returned, group.length) };
  };
  return {
    range, from: first, to: cohortEnd, timezone: 'Asia/Taipei',
    overview: overview({days,samples,accounts,now,range,truncated}),
    visitors: { total: visitorCohorts.length, started: startedVisitors, rate: percent(startedVisitors, visitorCohorts.length) },
    firstThree: { completed: threePlayers, started: startedPlayers, rate: percent(threePlayers, startedPlayers) },
    d1, d7, d14, d30,
    participation: Engagement.summary(players,days,today,range),
    weekly: { answers: sum('answers'), active: active.size,
      solo: sum('soloAnswers'), raid: sum('raidAnswers'), duel: sum('duelAnswers'), meditation: sum('meditationAnswers') },
    engagement: {
      online: new Set(days.filter(d => Number(d.presenceAtMs) >= now.getTime()-90000 && Number(d.presenceAtMs) <= now.getTime()).map(d => d.uid)).size,
      sampledPlayers: new Set(weeklyDays.filter(d => Number(d.presenceAtMs)>0).map(d => d.uid)).size,
      sampledSeconds: sum('presenceSeconds'),
      verifiedBattles: sum('verifiedBattles'), verifiedWins: sum('verifiedWins')
    },
    social: { participants: social.size, active: active.size, rate: percent(social.size, active.size),
      cohortD1Social: cohortD1(socialCohort), cohortD1Other: cohortD1(nonSocialCohort) },
    failureRetention: { cohortD1Failure: cohortD1(failCohort), cohortD1Other: cohortD1(noFailCohort) },
    loading: { success: started, failed, rate: percent(failed, started + failed),
      appLoads: sum('appLoads'), appFailures: sum('appFailures'), appRate: percent(sum('appFailures'), sum('appLoads')) },
    daily: Array.from({ length: 7 }, (_, i) => {
      const day = plusDays(today, i - 6);
      const entries = weeklyDays.filter(d => d.day === day);
      return { day, answers: entries.reduce((n, d) => n + (Number(d.answers) || 0), 0),
        failures: entries.reduce((n, d) => n + (Number(d.loadFailures) || 0), 0) };
    }),
    recentEvents: events.filter(e=>e.uid&&!['realm_observation','realm_reminder'].includes(e.type)).slice(0, 25).map(e => ({
      day: e.day, type: e.type, mode: e.mode, ...(['battle_completed','verified_battle'].includes(e.type)?{outcome:e.outcome}:{}),
      player: crypto.createHash('sha256').update(String(e.uid || '')).digest('hex').slice(0, 8),
      at: e.at?.toDate?.()?.toISOString?.() || (e.at instanceof Date ? e.at.toISOString() : null)
    })),
    truncated
  };
}
async function report(db, now, range) {
  const today = dayOf(now), first = plusDays(today, -range), recent = plusDays(today, -6);
  const [v, d, e, s, u, allPlayers] = await Promise.all([
    db.collection('playerAnalyticsVisitors').where('firstDay', '>=', first).limit(LIMIT).get(),
    db.collection('playerAnalyticsDaily').where('day', '>=', plusDays(today,-29)).limit(LIMIT).get(),
    db.collection('playerAnalyticsEvents').orderBy('at', 'desc').limit(25).get(),
    db.collection('playerAnalyticsEvents').where('day','>=',plusDays(today,1-range)).limit(LIMIT).get(),
    db.collection('users').limit(LIMIT).get(),
    db.collection('playerAnalyticsPlayers').limit(LIMIT).get()
  ]);
  // Reuse the complete capped player collection only when it is not truncated.
  // If capped, retain the original date-filtered query to preserve cohort coverage.
  const p=allPlayers.size>=LIMIT?await db.collection('playerAnalyticsPlayers').where('firstDay','>=',plusDays(first,-30)).limit(LIMIT).get():{docs:allPlayers.docs.filter(x=>String(x.data().firstDay||'')>=plusDays(first,-30)),size:allPlayers.docs.filter(x=>String(x.data().firstDay||'')>=plusDays(first,-30)).length};
  const result=buildReport({
    visitors: v.docs.map(s => s.data()),
    players: p.docs.map(s => s.data()),
    days: d.docs.map(s => s.data()),
    events: e.docs.map(s => s.data()),
    now, range,
    samples:s.docs.map(x=>x.data()),accounts:u.docs.map(x=>x.data()),
    truncated: [v,p,d,s,u,allPlayers].some(s => s.size >= LIMIT)
  });
  result.realmGuidance=require('./realm-analytics.cjs').report({events:s.docs.map(x=>x.data()),from:plusDays(today,1-range),to:today,now:now.getTime(),truncated:s.size>=LIMIT});
  result.participation=Engagement.summary(allPlayers.docs.map(x=>x.data()),d.docs.map(x=>x.data()),today,range);
  return result;
}
function registerPlayerAnalytics(app, { resolve = role => adminProject(role), logger = console, cleanup = queueAnalyticsCleanup } = {}) {
  function route(fn) {
    return async (req, res) => {
      res.set?.('Cache-Control', 'no-store');
      try {
        const a = resolve('A');
        return await fn(req, res, a);
      } catch (error) {
        const status = Number(error.status) || 500;
        if (status >= 500) logger.error('[Player Analytics] request failed',status);
        res.status(status).json({ error: status >= 500 ? '分析服務目前無法使用。' : error.message });
      }
    };
  }
  app.post('/api/analytics/visit', route(async (req, res, a) => {
    const uid = await identity(req, a, true);
    const vid = readVisitor(req, res), now = new Date();
    await recordVisit(a.db, a, uid, vid, dayOf(now), now);
    res.json({ ok: true });
    if (uid) void cleanup(a.db, { logger });
  }));
  app.post('/api/analytics/presence', route(async (req, res, a) => {
    const uid = await identity(req, a);
    res.json({ ok: true, ...await recordPresence(a.db, uid, new Date()) });
  }));
  app.post('/api/analytics/event', route(async (req, res, a) => {
    const uid = await identity(req, a);
    const vid = readVisitor(req, res), now = new Date();
    const result = await recordEvent(a.db, a, uid, vid, req.body, dayOf(now), now);
    res.json({ ok: true, ...result });
  }));
  app.post('/api/analytics/realm-reminder',route(async(req,res,a)=>{
    const uid=await identity(req,a);
    res.json({ok:true,...await require('./realm-analytics.cjs').reminder(a.db,uid,req.body,Date.now())});
  }));
  app.post('/api/admin/player-analytics/online', route(async(req,res,a)=>{
    const uid=await identity(req,a),admin=await a.db.collection('users').doc(uid).get();
    if(admin.data()?.isAdmin!==true)throw httpError(403,'沒有管理員權限。');
    const now=new Date(),min=now.getTime()-90000;
    const snap=await a.db.collection('playerAnalyticsDaily').where('presenceAtMs','>=',min).limit(LIMIT).get();
    const online=new Set(snap.docs.map(s=>s.data()).filter(d=>d.uid&&Number(d.presenceAtMs)<=now.getTime()).map(d=>d.uid)).size;
    res.json({online,asOf:now.toISOString(),truncated:snap.size>=LIMIT});
  }));
  async function requireAdmin(req,a){
    const uid=await identity(req,a),snap=await a.db.collection('users').doc(uid).get();
    if(snap.data()?.isAdmin!==true)throw httpError(403,'沒有管理員權限。');
    return uid;
  }
  // Same aggregate projection for all verified administrators; short cache limits repeated scans.
  const insightsCache=new WeakMap(),overviewCache=new WeakMap();
  app.post('/api/admin/player-analytics/insights',route(async(req,res,a)=>{
    await requireAdmin(req,a);const range=req.body?.range;if(![7,30].includes(range))throw httpError(400,'日期範圍無效');
    const now=Date.now(),today=dayOf(new Date(now)),from=plusDays(today,-range*2),db=a.db,cap=2000;
    let cache=insightsCache.get(db);if(!cache){cache=new Map();insightsCache.set(db,cache);}
    const key=range+':'+today,existing=cache.get(key);
    if(existing&&now-existing.at<120000)return res.json(await existing.promise);
    for(const [k,v] of cache)if(now-v.at>=120000)cache.delete(k);
    const S=require('./system-analytics.cjs');
    const promise=(async()=>{
      const [p,d,e,m,q]=await Promise.all([
        S.dbQuery(db,()=>db.collection('playerAnalyticsPlayers').limit(cap).get()),
        S.dbQuery(db,()=>db.collection('playerAnalyticsDaily').where('day','>=',from).limit(LIMIT).get()),
        S.dbQuery(db,()=>db.collection('playerAnalyticsEvents').where('day','>=',from).limit(LIMIT).get()),
        S.dbQuery(db,()=>db.collection('marketListings').where('completedAtMs','>=',Date.parse(from+'T00:00:00+08:00')).limit(cap).get()),
        S.dbQuery(db,()=>db.collection('questionQualityQuestions').where('confirmed','==',true).limit(cap).get())]);
      return require('./operations-insights.cjs').report({profiles:p.docs.map(x=>x.data()),days:d.docs.map(x=>x.data()).filter(x=>x.day<=today),events:e.docs.map(x=>x.data()).filter(x=>x.day<=today),listings:m.docs.map(x=>x.data()),invalidHashes:new Set(q.docs.map(x=>x.id)),process:S.snapshot(),today,range,truncated:{profiles:p.size>=cap,days:d.size>=LIMIT,events:e.size>=LIMIT,listings:m.size>=cap,quality:q.size>=cap}});
    })();
    cache.set(key,{at:now,promise});
    try{return res.json(await promise);}catch(error){if(cache.get(key)?.promise===promise)cache.delete(key);throw error;}
  }));
  app.post('/api/admin/player-analytics/economy',route(async(req,res,a)=>{
    await requireAdmin(req,a);const range=req.body?.range;if(![7,30].includes(range))throw httpError(400,'日期範圍無效');
    const now=Date.now(),today=dayOf(new Date(now)),from=plusDays(today,1-range),cap=2000,S=require('./system-analytics.cjs'),db=a.db;
    const [u,p,e,m]=await Promise.all([S.dbQuery(db,()=>db.collection('users').limit(cap).get()),S.dbQuery(db,()=>db.collection('tacticalBattlePlayers').limit(cap).get()),S.dbQuery(db,()=>db.collection('playerAnalyticsEvents').where('day','>=',from).where('day','<=',today).limit(LIMIT).get()),S.dbQuery(db,()=>db.collection('marketListings').limit(cap).get())]);
    res.json(require('./economy-analytics.cjs').report({accounts:u.docs.map(x=>({uid:x.id,raw:x.data()})),pointers:p.docs.map(x=>({uid:x.id,raw:x.data()})),events:e.docs.map(x=>x.data()),listings:m.docs.map(x=>x.data()),from,to:today,now,truncated:[u,p,m].some(x=>x.size>=cap)||e.size>=LIMIT}));
  }));
  app.post('/api/admin/player-analytics/system',route(async(req,res,a)=>{
    await requireAdmin(req,a);const range=req.body?.range;if(![7,30].includes(range))throw httpError(400,'日期範圍無效');
    const now=Date.now(),today=dayOf(new Date(now)),from=plusDays(today,1-range),S=require('./system-analytics.cjs'),db=a.db;
    const [e,b]=await Promise.all([S.dbQuery(db,()=>db.collection('playerAnalyticsEvents').where('type','in',['app_load_success','app_load_failed','learning_operation']).where('day','>=',from).where('day','<=',today).limit(LIMIT).get()),S.dbQuery(db,()=>db.collection('sparringQuestionBuffers').limit(100).get())]);
    const events=e.docs.map(x=>x.data()).filter(x=>x.day>=from&&x.day<=today);
    res.json({from,to:today,truncated:e.size>=LIMIT||b.size>=100,process:S.snapshot(),backend:db.isD1?'D1':'Firebase',devices:S.clientSummary(events),buffer:S.bufferSummary(b.docs.map(x=>x.data()),now),operations:require('./learning-analytics.cjs').operations(events)});
  }));
  app.post('/api/admin/player-analytics/learning',route(async(req,res,a)=>{
    await requireAdmin(req,a);const range=req.body?.range;if(![7,30].includes(range))throw httpError(400,'日期範圍無效');
    const today=dayOf(new Date()),from=plusDays(today,1-range),[s,q]=await Promise.all([a.db.collection('playerAnalyticsEvents').where('type','in',['verified_answer','verified_submission','learning_operation']).where('day','>=',from).where('day','<=',today).limit(LIMIT).get(),a.db.collection('questionQualityQuestions').where('confirmed','==',true).limit(2000).get()]);
    const events=s.docs.map(x=>x.data()).filter(e=>e.day>=from&&e.day<=today),L=require('./learning-analytics.cjs');
    res.json({from,to:today,truncated:s.size>=LIMIT||q.size>=2000,learning:L.summarize(events,{filters:req.body?.filters||{},invalidHashes:new Set(q.docs.map(x=>x.id))}),operations:L.operations(events),referenceCoverage:L.coverage(),quality:await require('./question-quality-analytics.cjs').summary(a.db)});
  }));
  app.post('/api/admin/player-analytics/balance',route(async(req,res,a)=>{
    await requireAdmin(req,a);
    const range=req.body?.range;if(![7,30].includes(range))throw httpError(400,'日期範圍無效');
    const now=new Date(),today=dayOf(now),start=plusDays(today,1-range),cap=2000;
    const [u,m,d,e]=await Promise.all([a.db.collection('users').limit(cap).get(),a.db.collection('tacticalManuals').limit(cap).get(),a.db.collection('playerAnalyticsDaily').where('day','>=',start).limit(LIMIT).get(),a.db.collection('playerAnalyticsEvents').where('day','>=',start).limit(LIMIT).get()]);
    res.json(require('./combat-balance.cjs').report({accounts:u.docs.map(x=>x.id),manuals:m.docs.map(x=>({uid:x.id,raw:x.data()})),days:d.docs.map(x=>x.data()),events:e.docs.map(x=>x.data()).filter(x=>x.day>=start&&x.day<=today),from:start,to:today,truncated:[u,m].some(x=>x.size>=cap)||[d,e].some(x=>x.size>=LIMIT),filters:req.body?.filters||{}}));
  }));
  app.post('/api/admin/player-analytics/players',route(async(req,res,a)=>{
    await requireAdmin(req,a);
    const input=req.body||{},today=dayOf(new Date()),cap=2000;
    if(input.status&&!Object.hasOwn(Engagement.labels,input.status))throw httpError(400,'活躍分類無效');
    const [u,p,d]=await Promise.all([
      a.db.collection('users').limit(cap).get(),
      a.db.collection('playerAnalyticsPlayers').limit(cap).get(),
      a.db.collection('playerAnalyticsDaily').where('day','>=',plusDays(today,-29)).limit(LIMIT).get()
    ]);
    const rows=Engagement.playerRows({accounts:u.docs.map(x=>({...x.data(),uid:x.id})),profiles:p.docs.map(x=>x.data()),days:d.docs.map(x=>x.data()),today});
    res.json({...Engagement.queryPlayers(rows,input),truncated:u.size>=cap||p.size>=cap||d.size>=LIMIT});
  }));
  app.post('/api/admin/player-analytics/player',route(async(req,res,a)=>{
    await requireAdmin(req,a);
    const {uid,range}=req.body||{};
    if(!Engagement.uidOk(uid)||![7,30].includes(range))throw httpError(400,'玩家或日期範圍無效');
    const now=new Date(),today=dayOf(now),db=a.db;
    const [u,p,d,e,q]=await Promise.all([
      db.collection('users').doc(uid).get(),db.collection('playerAnalyticsPlayers').doc(uid).get(),
      db.collection('playerAnalyticsDaily').where('uid','==',uid).where('day','>=',plusDays(today,1-range)).orderBy('day','desc').limit(400).get(),
      db.collection('playerAnalyticsEvents').where('uid','==',uid).where('day','>=',plusDays(today,1-range)).orderBy('day','desc').limit(2000).get(),
      db.collection('questionQualityQuestions').where('confirmed','==',true).limit(2000).get()
    ]);
    if(!u.exists)throw httpError(404,'玩家不存在');
    res.json(Engagement.details({user:u.data(),profile:p.data(),days:d.docs.map(x=>x.data()),events:e.docs.map(x=>x.data()),now,range,invalidHashes:new Set(q.docs.map(x=>x.id)),truncated:d.size>=400||e.size>=2000||q.size>=2000}));
  }));
  app.post('/api/admin/player-analytics', route(async (req, res, a) => {
    const uid = await identity(req, a);
    const admin = await a.db.collection('users').doc(uid).get();
    if (admin.data()?.isAdmin !== true) throw httpError(403, '沒有管理員權限。');
    const range = Number(req.body?.range);
    if (![7, 30].includes(range)) throw httpError(400, '日期範圍只允許 7 或 30 日。');
    const now=new Date(),key=range+':'+dayOf(now);let cache=overviewCache.get(a.db);
    if(!cache){cache=new Map();overviewCache.set(a.db,cache);}
    for(const [k,v] of cache)if(now.getTime()-v.at>=30000)cache.delete(k);
    let entry=cache.get(key);
    if(!entry){const pending=report(a.db,now,range);entry={at:now.getTime(),pending};cache.set(key,entry);}
    try{const result=await entry.pending;res.json({...result,asOf:new Date(entry.at).toISOString()});}
    catch(err){if(cache.get(key)===entry)cache.delete(key);throw err;}
  }));
}
module.exports = registerPlayerAnalytics;
module.exports.recordVerifiedBattle = recordVerifiedBattle;
module.exports.prepareVerifiedBattle = prepareVerifiedBattle;
module.exports.recordDungeonPhase = recordDungeonPhase;
module.exports.writeVerifiedSample = writeVerifiedSample;
module.exports.__test = { overview, writeVerifiedSample, recordPresence, recordVerifiedBattle, dayOf, plusDays, percent, buildReport, daysWith, newPlayerData, recordEvent, recordVisit };
