// Shared pure rules: used by browser settlement transactions and the server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XianxiaQuestRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const number = value => Math.max(0, Math.floor(Number(value) || 0));
  function dateKey(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const p = Object.fromEntries(parts.map(row => [row.type, row.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }
  function weekKey(value = dateKey()) {
    const date = typeof value === 'string' ? value : dateKey(value);
    // Every weekly season begins Monday 00:00 Asia/Taipei; label by Monday date.
    const day = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(day.getTime())) return weekKey(dateKey());
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    return day.toISOString().slice(0, 10);
  }
  const quest = (id, title, description, metric, target, gold, cultivation, destination, minScore = 0, materials = {}) =>
    ({ id, title, description, metric, target, reward: { gold, cultivation, materials }, destination, minScore });
  // 保留舊目錄順序，用固定 ID 將既有 pathIndex 轉成已領清單。
  const LEGACY_PATH = [
    quest('path-scope', '立下修習卷', '在設定的範圍設定選擇至少一項學習範圍，並儲存出題範圍。', 'scope', 1, 30, 0, 'scope'),
    quest('path-first-answer', '初次問道', '問道答對 1 題，踏出修行第一步。', 'solo', 1, 30, 0, 'solo'),
    quest('path-qi-five', '引氣入體', '修為達 17，晉至煉氣五層。', 'score', 17, 50, 0, 'solo'),
    quest('path-meditation', '靜心一日', '完成 1 次每日閉關，不要求全對。', 'meditation', 1, 40, 0, 'meditation'),
    quest('path-foundation', '築基立道', '修為達 20，晉至築基初期。', 'score', 20, 100, 0, 'solo'),
    quest('path-duel', '以武會友', '完成 1 場正式鬥法，勝負皆計。', 'battle', 1, 100, 1, 'battle', 20),
    quest('path-cave', '尋訪洞天', '完成 1 次洞天答題並結算。', 'dongtian', 1, 100, 1, 'dongtian'),
    quest('path-solo-ten', '十問明心', '累計問道答對 10 題。', 'solo', 10, 120, 1, 'solo'),
    quest('path-golden', '丹成大道', '修為達 80，晉至金丹。', 'score', 80, 200, 0, 'solo'),
    quest('path-raid-one', '同門共戰', '成功通關團本 1 次。', 'raid', 1, 150, 2, 'raid', 20, { 'raid-refine-key-ii': 1 }),
    quest('path-raid-three', '並肩破敵', '累計成功通關團本 3 次。', 'raid', 3, 250, 2, 'raid', 20, { 'raid-refine-key-iii': 1 }),
    quest('path-nascent', '元嬰出竅', '修為達 120，晉至元嬰。', 'score', 120, 350, 0, 'solo'),
    quest('path-duel-five', '鬥法磨心', '累計完成 5 場正式鬥法。', 'battle', 5, 250, 2, 'battle', 20),
    quest('path-raid-ten', '護宗十戰', '累計成功通關團本 10 次。', 'raid', 10, 350, 3, 'raid', 20, { 'raid-refine-key-iii': 2 }),
    quest('path-spirit', '神念通天', '修為達 240，晉至化神。', 'score', 240, 500, 0, 'solo'),
    quest('path-solo-hundred', '百問悟道', '累計問道答對 100 題。', 'solo', 100, 400, 3, 'solo'),
    quest('path-void', '虛空悟道', '修為達 480，晉至煉虛。', 'score', 480, 700, 0, 'solo'),
    quest('path-union', '天地合一', '修為達 840，晉至合體。', 'score', 840, 900, 0, 'solo'),
    quest('path-mahayana', '雷劫問道', '修為達 1320，晉至渡劫。', 'score', 1320, 1200, 0, 'solo'),
    quest('path-tribulation', '仙門在望', '修為達 1920，晉至半仙。', 'score', 1920, 1500, 0, 'solo'),
    quest('path-immortal', '仙道精進', '修為達 2640，繼續精進仙道。', 'score', 2640, 2000, 0, 'solo')
  ];
  // Retain old story receipts for migration only. Story playback is independent of path tasks.
  const RETIRED_STORY_IDS = ['path-story-prologue-enter-sect','path-story-qi-five-dongtian'];
  // Legacy IDs remain in the migration catalog, never in the new active chain.
  const RETIRED_PATH = new Set(['path-scope','path-duel','path-raid-one','path-raid-three','path-raid-ten','path-duel-five','path-cave']);
  // Lifetime successful weapon-dungeon clears, not attempts or ticket consumption.
  const DUNGEON_GATES = Object.freeze([
    {id:'path-weapon-dungeon-first',realm:'金丹',score:80,clears:1,before:'path-golden',gold:250},
    {id:'path-gate-nascent',realm:'元嬰',score:120,clears:3,before:'path-nascent',gold:250},
    {id:'path-gate-spirit',realm:'化神',score:240,clears:6,before:'path-spirit',gold:350},
    {id:'path-gate-void',realm:'煉虛',score:480,clears:10,before:'path-void',gold:450},
    {id:'path-gate-union',realm:'合體',score:840,clears:15,before:'path-union',gold:600},
    {id:'path-gate-tribulation',realm:'渡劫',score:1320,clears:21,before:'path-mahayana',gold:800},
    {id:'path-gate-half-immortal',realm:'半仙',score:1920,clears:28,before:'path-tribulation',gold:1000}
  ].map(Object.freeze));
  const dungeonGateQuest = g=>({...quest(g.id,'秘境歷練 · '+g.clears+' 次',
    '累計成功通關武器副本 '+g.clears+' 次（任意難度皆計）。',
    'weaponDungeonClear',g.clears,g.gold,g.clears===1?1:0,'weaponDungeon'),
    breakthroughRealm:g.realm});
  function dungeonClearCount(pointer) {
    const p=pointer?.weaponDungeonV1;
    return [p,...Object.values(p?.byDungeon||{})].reduce((sum,d)=>sum+(Array.isArray(d?.clears)?d.clears.reduce((n,v)=>n+number(v),0):0),0);
  }
  const PATH_AFTER = {
    'path-foundation': [quest('path-trial-first','初戰靈獸','成功通過問道塔第 1 層。','trialStage',1,120,0,'trial'),quest('path-weapon-level-five-one','初煉靈兵','持有至少 1 件 Lv.5 或以上的武器。','weaponLevelFive',1,150,0,'weaponTraining')],
    'path-golden': [quest('path-trial-five','破境試煉','成功通過問道塔第 5 層。','trialStage',5,220,1,'trial'),quest('path-weapon-level-five-two','雙兵精修','持有至少 2 件不同的 Lv.5 或以上武器。','weaponLevelFive',2,250,0,'weaponTraining')],
    'path-nascent': [quest('path-trial-ten','十關問道','成功通過問道塔第 10 層。','trialStage',10,360,2,'trial')]
  };
  const SCORE_TARGETS=Object.freeze({'path-qi-five':20,'path-foundation':80,'path-golden':120,'path-nascent':240,'path-spirit':480,'path-void':840,'path-union':1320,'path-mahayana':1920,'path-tribulation':1920,'path-immortal':2640});
  const PATH = LEGACY_PATH.filter(q=>!RETIRED_PATH.has(q.id)).flatMap(q => [...DUNGEON_GATES.filter(g=>g.before===q.id).map(dungeonGateQuest), q, ...(PATH_AFTER[q.id] || [])])
    // Keep the legacy receipt ID so existing claims and promotions remain valid.
    .map(q=>q.id==='path-meditation'?quest(q.id,'靈兵精進','累計成功升級武器 3 次。','weaponUpgrade',3,q.reward.gold,q.reward.cultivation,'weaponTraining'):q)
    .map(q=>q.metric==='weaponLevelFive'?{...q,reward:{...q.reward,weaponDungeonTicket:q.target}}:q)
    .map(q=>Object.hasOwn(SCORE_TARGETS,q.id)?{...q,title:q.id==='path-immortal'?q.title:'修為精進',description:'累計修為達 '+SCORE_TARGETS[q.id]+'（含暫存修為）。',target:SCORE_TARGETS[q.id]}:q);
  // Entry milestones belong to the realm they announce, not to its predecessor.
  // This avoids requiring a breakthrough as a prerequisite for that same breakthrough.
  const PATH_REALMS = Object.freeze([
    {id:'path-qi-five',name:'煉氣',realmIcon:'煉氣',score:0},
    {id:'path-foundation',name:'築基',realmIcon:'築基',score:20},
    {id:'path-golden',name:'金丹',realmIcon:'金丹',score:80},
    {id:'path-nascent',name:'元嬰',realmIcon:'元嬰',score:120},
    {id:'path-spirit',name:'化神',realmIcon:'化神',score:240},
    {id:'path-void',name:'煉虛',realmIcon:'煉虛',score:480},
    {id:'path-union',name:'合體',realmIcon:'合體',score:840},
    {id:'path-mahayana',name:'渡劫',realmIcon:'渡劫',score:1320},
    {id:'path-tribulation',name:'半仙',realmIcon:'半仙',score:1920},
    {id:'path-immortal',name:'仙道精進',realmIcon:'真仙',score:2640}
  ].map(Object.freeze));
  const PATH_STAGE = {};
  let stage=PATH_REALMS[0];
  for(const q of PATH){
    const entry=PATH_REALMS.slice(1).find(g=>g.id===q.id);
    if(entry)stage=entry;
    PATH_STAGE[q.id]=stage;
  }
  Object.freeze(PATH_STAGE);
  function pathPrerequisites(score,rawState={}){
    const claimed=new Set(normalizeState(rawState).pathClaimed);
    return PATH.filter(q=>PATH_STAGE[q.id].score<score&&!claimed.has(q.id));
  }
  // Completion is independent of the reward receipt. Promotion records proven
  // prerequisites so a subsequent score loss cannot revoke an earned reward.
  function pathUnmetPrerequisites(score,rawState={},user={},battleProgress=null,weaponLevelFive=0,date=dateKey()){
    const state=normalizeState(rawState,date),p=normalizeProgress(user.questProgress,date);
    const satisfied=new Set([...state.pathClaimed,...state.pathSatisfied]);
    return PATH.filter(q=>PATH_STAGE[q.id].score<score&&!satisfied.has(q.id)&&
      !(progressValue(q,user,p,'path',date,null,battleProgress,weaponLevelFive)>=q.target));
  }
  function attainedPathScore(stats={}){
    const old=stats?.realmDungeonGateV1;
    if(old?.manualPromotion===true)return PATH_REALMS.findLast(g=>g.score<=1920&&number(old.highestScore)>=g.score)?.score||0;
    // Existing players keep their previously attained major realm.
    const saved=old?.version===1?([0,80,120,240,480,840,1320,1920][[0,28,68,188,428,788,1268,1868].findLastIndex(v=>number(old.highestScore)>=v)]||0):number(old?.highestScore);
    const score=Math.max(number(stats?.totalScore),saved);
    const legacy=[0,20,80,120,240,480,840,1320,1920];
    const major=[0,20,80,120,240,480,840,1320,1920];
    return major[legacy.findLastIndex(v=>score>=v)]||0;
  }
  function earnedPathScore(stats={}){return number(stats?.totalScore)+number(stats?.realmDungeonGateV1?.reserve);}
  // Shared preview mirrors server score settlement without writing a client-owned receipt.
  function projectPathCultivation(stats={},desired=stats.totalScore){
    // Ordinary realms advance automatically; release old reserve exactly once.
    const score=number(desired)+number(stats?.realmDungeonGateV1?.reserve);
    const highestScore=Math.max(attainedPathScore(stats),PATH_REALMS.findLast(g=>g.score<=1920&&g.score<=score)?.score||0);
    return {score,state:{version:2,manualPromotion:false,highestScore,reserve:0}};
  }
  const HISTORICAL_PATH_IDS = [...new Set([...PATH.map(q=>q.id), ...LEGACY_PATH.map(q=>q.id), ...RETIRED_STORY_IDS])];
  const DAILY = [
    quest('daily-solo-three', '溫故知新', '今日問道答對 3 題。', 'solo', 3, 40, 1, 'solo'),
    quest('daily-solo-ten', '勤學不輟', '今日問道答對 10 題。', 'solo', 10, 80, 1, 'solo'),
    quest('daily-meditation', '靜心閉關', '今日完成每日閉關。', 'meditation', 1, 30, 0, 'meditation'),
    quest('daily-battle', '論道切磋', '今日完成 1 場正式鬥法，勝負皆計。', 'battle', 1, 80, 0, 'battle', 20),
    quest('daily-raid', '同門協力', '今日成功通關團本 1 次。', 'raid', 1, 100, 1, 'raid', 20, { 'raid-refine-key-ii': 1 })
  ];

  // 固定每日 UID + 臺灣日期種子；候選任務只採用現有可驗證的活動計數，
  // 特殊補強使用獨立伺服器簽發的悟道試煉完成紀錄。
  const COMMISSION_POOL = Object.freeze([
    quest('commission-solo-four', '今日誦經・四問', '今日問道答對 4 題。', 'solo', 4, 55, 0, 'solo'),
    quest('commission-solo-six', '今日誦經・六問', '今日問道答對 6 題。', 'solo', 6, 75, 0, 'solo'),
    quest('commission-solo-eight', '今日誦經・八問', '今日問道答對 8 題。', 'solo', 8, 100, 0, 'solo'),
    quest('commission-meditation', '宗門靜修令', '今日完成一次閉關，無須全對。', 'meditation', 1, 65, 0, 'meditation'),
    quest('commission-battle', '演武短箋', '今日完成一場正式鬥法，勝負皆可。', 'battle', 1, 100, 0, 'battle', 20),
    quest('commission-raid', '師門援戰令', '今日通關一次清霜秘境，任何難度均可。', 'raid', 1, 120, 0, 'raid', 20),
    quest('commission-enlightenment', '弱項研修令', '今日完成一次悟道試煉，依能力圖譜的弱項單元補強。', 'enlightenment', 1, 90, 0, 'enlightenment')
  ]);
  function seedNumber(value) {
    let hash = 2166136261;
    for (const char of String(value)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
    return hash >>> 0;
  }
  function dailyCommissions(user = {}, uid = '', date = dateKey()) {
    const score = number(user?.stats?.totalScore);
    const solo = COMMISSION_POOL.filter(q => q.metric === 'solo');
    const learningMap = user?.stats?.knowledgeMap || {};
    const hasWeakTopic = Object.values(learningMap).some(subject => subject && typeof subject === 'object' &&
      Object.values(subject).some(x => x && typeof x === 'object' && number(x.total) >= 5 &&
        ((number(x.correct) + 2) / (number(x.total) + 4)) < .78));
    const other = COMMISSION_POOL.filter(q => q.metric !== 'solo' && q.metric !== 'raid' && score >= q.minScore &&
      (q.metric !== 'enlightenment' || hasWeakTopic));
    const first = solo[seedNumber(uid + '|' + date + '|solo') % solo.length];
    const second = other[seedNumber(uid + '|' + date + '|activity') % other.length];
    return [first, second];
  }
  // 每週任務採七天累積，不要求每天到場；原日常、委託的獎勵均不受影響。
  const WEEKLY = Object.freeze([
    quest('week-solo-20','七日問道・勤習','本週累積問道答對 20 題，任意時間完成。','solo',20,140,1,'solo'),
    quest('week-solo-50','七日問道・精進','本週累積問道答對 50 題。','solo',50,230,2,'solo'),
    quest('week-correction-2','溫故研習','本週累積訂正並答對 2 題。','correction',2,100,0,'solo'),
    quest('week-activity-2','百藝兼修','本週累積完成 2 次閉關或鬥法活動，不須每日連續。','activity',2,125,0,'meditation'),
    quest('week-raid-1','同門共進','本週通關團本 1 次，任意難度。','raid',1,130,0,'raid',6)
  ]);
  const METRICS = ['solo', 'meditation', 'battle', 'dongtian', 'raid', 'correction', 'weaponUpgrade'];
  function normalizeProgress(raw = {}, date = dateKey()) {
    const totals = Object.fromEntries(METRICS.map(key => [key, number(raw?.totals?.[key])]));
    const counts = Object.fromEntries(METRICS.map(key => [key, raw?.daily?.date === date ? number(raw.daily.counts?.[key]) : 0]));
    const week = weekKey(date);
    const weeklyCounts = Object.fromEntries(METRICS.map(key => [
      key,raw?.weekly?.key===week ? number(raw.weekly.counts?.[key]) : 0
    ]));
    return { version: 2, totals, daily: { date, counts }, weekly:{key:week,counts:weeklyCounts} };
  }
  function recordEvent(raw, metric, date = dateKey()) {
    if (!METRICS.includes(metric)) throw new Error('Unknown quest activity');
    const p = normalizeProgress(raw, date);
    p.totals[metric] += 1;
    p.daily.counts[metric] += 1;
    p.weekly.counts[metric] += 1;
    return p;
  }
  function normalizeState(raw = {}, date = dateKey()) {
    const claimed = Array.isArray(raw?.pathClaimed) ? raw.pathClaimed
      : LEGACY_PATH.slice(0, number(raw?.pathIndex)).map(q => q.id);
    const pathClaimed = HISTORICAL_PATH_IDS.filter(id => claimed.includes(id));
    // The first ticket rollout stored IDs only and paid exactly one per quest.
    // Preserve that amount even when the tickets have already been spent.
    const pathTicketAmounts = {};
    for (const id of pathClaimed) {
      const legacy = Array.isArray(raw?.pathTicketsClaimed) && raw.pathTicketsClaimed.includes(id) ? 1 : 0;
      const paid = Number(raw?.pathTicketAmounts?.[id]);
      const amount = Math.max(legacy, Number.isFinite(paid) ? number(paid) : 0);
      if (amount) pathTicketAmounts[id] = amount;
    }
    const pathTicketsClaimed = pathClaimed.filter(id => {
      const target = PATH.find(q=>q.id===id)?.reward.weaponDungeonTicket;
      return target ? (pathTicketAmounts[id]||0)>=target : (pathTicketAmounts[id]||0)>0;
    });
    const next = PATH.findIndex(q => !pathClaimed.includes(q.id));
    return { version: 2, ...(Array.isArray(raw?.realmReminderSeen)?{realmReminderSeen:raw.realmReminderSeen.filter(id=>typeof id==='string'&&id.length<=256).slice(0,300)}:{}), pathClaimed, pathSatisfied: PATH.filter(q=>Array.isArray(raw?.pathSatisfied)&&raw.pathSatisfied.includes(q.id)).map(q=>q.id), pathTicketsClaimed, pathTicketAmounts, pathIndex: next < 0 ? PATH.length : next, dailyDate: date,
      dailyClaimed: raw?.dailyDate === date && Array.isArray(raw.dailyClaimed) ? raw.dailyClaimed.filter(id => DAILY.some(q => q.id === id)) : [],
      commissionDate:raw?.commissionDate===date ? date : '',
      commissionIds:raw?.commissionDate===date && Array.isArray(raw.commissionIds) ? raw.commissionIds.filter(id => COMMISSION_POOL.some(q=>q.id===id)).slice(0,2) : [],
      commissionClaimed:raw?.commissionDate===date && Array.isArray(raw.commissionClaimed)
        ? raw.commissionClaimed.filter(id=>COMMISSION_POOL.some(q=>q.id===id)) : [],
      weeklyKey:raw?.weeklyKey===weekKey(date)?weekKey(date):'',
      weeklyClaimed:raw?.weeklyKey===weekKey(date)&&Array.isArray(raw.weeklyClaimed)
        ? raw.weeklyClaimed.filter(id=>WEEKLY.some(q=>q.id===id)) : [] };
  }
  function progressValue(q, user, p, kind, date, verifiedTrial = null, battleProgress = null, weaponLevelFive = 0) {
    if(kind==='path'&&q.metric==='weaponLevelFive')return number(weaponLevelFive);
    if (kind === 'path' && q.metric === 'trialStage') return number(battleProgress?.trial?.best);
    if (kind === 'path' && q.metric === 'weaponDungeonClear') return dungeonClearCount(battleProgress);
    if (kind === 'weekly') {
      const c=p.weekly.counts;
      return q.metric === 'activity' ? c.meditation+c.battle : number(c[q.metric]);
    }
    if (q.metric === 'enlightenment')
      return verifiedTrial?.day===date && verifiedTrial.status==='completed' ? 1 : 0;
    if (q.metric === 'story') {
      const seen = user?.storyProgressV1?.seen?.[q.chapterId];
      return seen === true || number(seen?.completedAtMs) > 0 ? 1 : 0;
    }
    if (q.metric === 'scope') return Array.isArray(user?.gameSettings?.focusedUnits) && user.gameSettings.focusedUnits.length ? 1 : 0;
    if (q.metric === 'score') return kind==='path'?earnedPathScore(user?.stats):number(user?.stats?.totalScore);
    if (kind !== 'path' && q.metric === 'meditation' && user?.dailyMeditation?.lastDate === date) return 1;
    // Existing verified milestones remain useful for returning players.
    if (kind === 'path' && q.metric === 'meditation') return Math.max(p.totals.meditation, number(user?.dailyMeditation?.totalDays));
    if (kind === 'path' && q.metric === 'solo') return Math.max(p.totals.solo, number(user?.stats?.totalCorrect));
    if (kind === 'path' && q.metric === 'battle') return Math.max(p.totals.battle, number(user?.stats?.battleMatches));
    if (kind === 'path' && q.metric === 'raid' && user?.raidProgress?.['shen-qingshuang']?.firstVictoryRoomId) return Math.max(1, p.totals.raid);
    return kind !== 'path' ? p.daily.counts[q.metric] : p.totals[q.metric];
  }
  function view(user = {}, rawState = {}, date = dateKey(), verifiedTrial = null, battleProgress = null, immortal = false, weaponLevelFive = 0) {
    const p = normalizeProgress(user.questProgress, date), state = normalizeState(rawState, date);
    function row(q, kind, claimed = false) {
      const satisfied=kind==='path'&&(claimed||state.pathSatisfied.includes(q.id));
      const current = satisfied?q.target:Math.min(q.target, progressValue(q, user, p, kind, date, verifiedTrial, battleProgress, weaponLevelFive));
      const realmStage=kind==='path'?PATH_STAGE[q.id]:null;
      const realmLocked=!!realmStage&&!claimed&&(realmStage.id==='path-immortal'?!immortal||user.stats?.realmPathImmortalReady!==true||attainedPathScore(user.stats)<1920:attainedPathScore(user.stats)<realmStage.score);
      const locked = realmLocked || number(user?.stats?.totalScore) < q.minScore;
      return { ...q, current, claimed, locked, ...(realmStage?{realmStage:realmStage.id,realmScore:realmStage.id==='path-immortal'?1920:realmStage.score,realmLocked}:{}), complete: current >= q.target, claimable: !claimed && !locked && current >= q.target };
    }
    // Skip unavailable raid objectives while retaining completed rewards and legacy receipts.
    const available = q => q.metric !== 'raid' || q.complete || q.claimed;
    const path = PATH.map(q => row(q, 'path', state.pathClaimed.includes(q.id))).filter(available);
    const next = path.findIndex(q => !q.claimed);
    return { date, attainedPathScore:attainedPathScore(user.stats), pathIndex: next < 0 ? path.length : next,
      pathCompleted: path.filter(q=>q.claimed).length, pathTotal: path.length,
      path: path[next] ?? null,
      // path/pathIndex remain legacy display pointers, never claim authorization.
      pathRows: path.map(q=>({...q,sequenceLocked:false})),
      // Kept as an empty compatibility field; historic ticket receipts are not payable.
      pathTicketRewards: [],
      weeklyKey:weekKey(date),weekStart:weekKey(date),
      weekly: WEEKLY.map(q => row(q,'weekly',state.weeklyClaimed.includes(q.id))).filter(available),
      daily: DAILY.map(q => row(q, 'daily', state.dailyClaimed.includes(q.id))).filter(available),
      commissions:(state.commissionIds||[]).map(id=>COMMISSION_POOL.find(q=>q.id===id))
        .filter(Boolean).map(q=>row(q,'commission',state.commissionClaimed.includes(q.id))).filter(available) };
  }
  return { PATH, PATH_REALMS, PATH_STAGE, pathPrerequisites, pathUnmetPrerequisites, attainedPathScore, earnedPathScore, projectPathCultivation, LEGACY_PATH, DAILY, WEEKLY, COMMISSION_POOL, DUNGEON_GATES, dungeonClearCount, dailyCommissions, seedNumber, dateKey, weekKey, normalizeProgress, recordEvent, normalizeState, view };
});
