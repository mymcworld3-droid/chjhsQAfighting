'use strict';

const R = require('./launch-celebration-rules.cjs');
const { selectedSkin } = require('./public/cultivation/launch-weapon-skins.js');
const Store = require('./launch-celebration-store.cjs');
const Trial = require('./launch-celebration-trial.cjs');
const { playerRepository } = require('./server-repositories.cjs');
const { PROJECT_IDS } = require('./firebase-admin-projects.cjs');

const validUid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const read = async (tx, ref) => (await tx.get(ref)).data();

async function freeAnswer(db, uid, input, now, env) {
  const active=Store.enabled(db,env)&&input.evidenceOnly!==true,{question,options,proof,bankId,drawId,choice}=input;
  // No new bank draw can be proven by a client-generated UUID. Preserve
  // existing festival credits but don't count these as signed evidence.
  if(!active&&(!proof||bankId))return {credited:false};
  if(typeof question!=='string'||question.length>24000||!Array.isArray(options)||
    !Number.isInteger(choice)||choice<0||choice>=options.length||
    options.some(option=>typeof option!=='string'||option.length>24000))throw R.fail('作答資料無效',400);
  const Evidence=require('./learning-evidence.cjs');
  const verify=()=>proof&&!bankId?require('./solo-question-receipt.cjs').read(uid,{proof,question,options}):null;
  const standalone=active?null:verify();
  if(!active&&!Evidence.fresh(standalone,now))return {credited:false};
  return db.runTransaction(async tx=>{
    const config=active?await read(tx,Store.configRef(db)):null;
    const earning=R.phase(config,now)==='earning';
    const signed=earning?null:active?verify():standalone;
    if(!earning&&!Evidence.fresh(signed,now))return {credited:false};
    const user=await read(tx,db.collection('users').doc(uid));
    if(!user||user.uid&&user.uid!==uid)throw R.fail('找不到玩家資料',404);
    if(user.isAdmin===true)return {credited:false};
    // Existing festival validation/reward unchanged. Independent signed
    // submission evidence is not a second festival reward or settlement.
    const q=earning?require('./tactical-combat-api.cjs').__test.sharedSoloQuestion(uid,user,{mode:'pve'},
      {questionId:bankId?'bank-'+drawId:'solo-'+String(proof||'').split('.')[1],soloQuestion:{question,options,proof,bankId,drawId}}):signed;
    const evidence=await Evidence.prepareSigned(tx,db,uid,q,user,choice,now);
    const apply=earning?await Store.prepareActivity(tx,db,uid,{now,question:q.q,receipt:q.id,user,env}):()=>false;
    const credited=apply()===true;return {credited,evidenceRecorded:evidence(),...(credited&&apply.personal?{personal:apply.personal()}:{})};
  });
}

async function administration(db, uid, input, now, env) {
  if(input.action==='admin-redeem')return Store.adminRedeem(db,uid,input,now);
  return db.runTransaction(async tx => {
    const action = input.action || 'overview';
    const ref = Store.configRef(db), audit = Store.auditRef(db);
    const [user, config, history] = await Promise.all([
      read(tx, db.collection('users').doc(uid)), read(tx, ref), read(tx, audit)
    ]);
    if (user?.isAdmin !== true) throw R.fail('需要管理員權限', 403);
    if (action === 'preview') return { preview: Store.preview(config, input.phase, now, await read(tx,Store.playerRef(db,uid))) };
    if (action === 'preview-battle') {
      const {stage,permanent}=input;
      if(!Number.isInteger(stage)||stage<0||stage>=R.TRIALS.length||typeof permanent!=='boolean'||permanent&&stage!==2)throw R.fail('試煉階段無效',400);
      const manual=await read(tx,db.collection('tacticalManuals').doc(uid));
      const battle=require('./tactical-combat-api.cjs').createLaunchBattle(uid,user,manual,stage,permanent,now,'launch-practice-'+stage,'launch-practice');
      battle.launchDungeon.preview=true;
      return {state:battle};
    }
    if (action === 'preview-trial') {
      const { stage, permanent, commands } = input;
      if (!Number.isInteger(stage) || stage < 0 || stage >= R.TRIALS.length ||
          typeof permanent !== 'boolean' || (permanent && stage !== 2) ||
          !Array.isArray(commands) || commands.length > 96 ||
          commands.some(command => !command || typeof command !== 'object' || Array.isArray(command)))
        throw R.fail('試煉預覽指令無效，請重新挑戰', 400);
      // Read actual equipment and replay in memory. No practice writes.
      const manual=await read(tx,db.collection('tacticalManuals').doc(uid));
      let run = Trial.start('launch-preview-' + stage, uid, stage, now, permanent,user,manual);
      for (const command of commands)
        run = Trial.act(run, uid, { ...command, revision: run.combat.revision }, now);
      return { run: Trial.view(run) };
    }
    if (action === 'ledger') {
      if (!validUid(input.uid)) throw R.fail('玩家 UID 無效', 400);
      const [row, manual] = await Promise.all([
        read(tx, Store.playerRef(db, input.uid)), read(tx, db.collection('tacticalManuals').doc(input.uid))
      ]);
      const M = require('./public/cultivation/manual-rules.js'), weapon = M.normalize(manual).books[R.WEAPON_ID];
      return { ledger: row ? { earned: row.earned, spent: row.spent, grants: row.grants, purchases: row.purchases,
        receipts: row.receipts, trialWins: row.trialWins, permanentWins: row.permanentWins, ...(row.adminShop?{adminShop:row.adminShop}:{}) } : null,
      weapon: weapon ? { level: M.levelForExp(weapon.exp), stars: M.refinementFor(weapon), firstForge: !!weapon.launchFirstForgeAt } : null };
    }
    if (action === 'overview') {
      const shards = await Promise.all(Array.from({ length: Store.SHARDS }, (_, index) => read(tx, Store.shardRef(db, index))));
      const totals = { participants: 0, answers: 0, earned: 0, spent: 0, grants: {}, purchases: {} };
      for (const row of shards.filter(Boolean)) {
        for (const key of ['participants', 'answers', 'earned', 'spent']) totals[key] += row[key] || 0;
        for (const key of ['grants', 'purchases']) for (const [id, count] of Object.entries(row[key] || {}))
          totals[key][id] = (totals[key][id] || 0) + count;
      }
      return { config: R.effectiveConfig(config) || null, defaults: R.DEFAULT, enabled: Store.enabled(db, env), totals, audit: history?.entries || [] };
    }
    if (config?.publishedAt) throw R.fail('慶典已公告，規則及先行者名單已鎖定');
    let next = config;
    if (action === 'draft') {
      next = R.draft(input);
      if (next.startAt <= now) throw R.fail('慶典開始日必須在未來', 400);
      tx.set(ref, next);
    } else if (action === 'publish') {
      if (!Store.enabled(db, env)) throw R.fail('伺服器尚未啟用慶典發布');
      if (!config || config.startAt <= now) throw R.fail('請先儲存未來日期的活動草稿');
      next = { ...config, publishedAt: now };
      tx.set(ref, next);
    } else if (action === 'tester') {
      if (!config || !validUid(input.uid) || typeof input.evidence !== 'string' ||
          input.evidence.trim().length < 6 || input.evidence.length > 250) throw R.fail('請提供玩家 UID 及可查證的測試紀錄識別碼', 400);
      const roomId = input.evidence.trim();
      if (!/^[\w-]{6,100}$/.test(roomId)) throw R.fail('測試戰場識別碼格式無效', 400);
      const [player, room] = await Promise.all([
        read(tx, db.collection('users').doc(input.uid)), read(tx, db.collection('tacticalBattleRooms').doc(roomId))
      ]);
      if (!player) throw R.fail('找不到測試帳號', 404);
      if (!Number.isFinite(room?.createdAtMs) || room.createdAtMs >= config.startAt ||
          !room.actors?.some(actor => actor.uid === input.uid && !actor.bot && (actor.answered > 0 || actor.actions > 0)))
        throw R.fail('戰場存檔缺少這位玩家的開服前參與紀錄', 403);
      tx.set(Store.rosterRef(db, input.uid), { verifiedAt: now, evidence: input.evidence.trim() });
    } else throw R.fail('管理操作無效', 400);
    const record = { action, by: uid, at: now, ...(action === 'tester' ? { target: input.uid } : {}) };
    tx.set(audit, { entries: [...(history?.entries || []), record].slice(-100) });
    return { config: next };
  });
}

const PUBLIC_TITLES=new Set([R.TESTER,...R.PRODUCTS.filter(p=>p.category==='title').map(p=>p.id)]);
function publicTitle(row){
  const title=row?.selected?.title;
  return PUBLIC_TITLES.has(title)&&row?.collection?.[title]?.category==='title'?title:null;
}
async function publicAppearance(db, uid, includeEquipment=false, includeProfile=false) {
  if (!validUid(uid)) throw R.fail('玩家資料無效', 400);
  const row=(await Store.playerRef(db, uid).get()).data();
  const { frame, memento } = row?.selected || {};
  const selected={
    frame:frame===R.FRAME&&row?.collection?.[frame]?.category==='frame'?frame:null,
    title:publicTitle(row),
    memento:memento===R.MEMENTO&&row?.collection?.[memento]?.category==='memento'?memento:null
  };
  if(!includeEquipment)return {selected};
  const [player,manual]=await Promise.all([
    db.collection('users').doc(uid).get(),db.collection('tacticalManuals').doc(uid).get()
  ]);
  if(!player.exists)throw R.fail('玩家資料不存在',404);
  const M=require('./public/cultivation/manual-rules.js');
  const state=M.weaponize(M.enforceLaunchRealm(manual.data(),player.data()?.stats));
  const weapons=state.weaponIds.map(id=>{
    const book=id&&M.BY_BOOK[id],record=id&&state.books[id];
    if(!book||!record)return null;
    return {id:book.id,name:book.name,tierRealm:book.tierRealm,
      level:M.levelForExp(record.exp),refinement:M.refinementFor(record),skin:selectedSkin(book,row?.selected,row?.collection)||null};
  });
  const data=player.data()||{},stats=data.stats||{};
  const profile=includeProfile?{displayName:String(data.displayName||'無名修士').slice(0,80),photoURL:typeof data.photoURL==='string'?data.photoURL.slice(0,2048):'',equipped:{avatar:typeof data.equipped?.avatar==='string'?data.equipped.avatar.slice(0,2048):'',frame:typeof data.equipped?.frame==='string'?data.equipped.frame.slice(0,2048):''},stats:Object.fromEntries(['totalScore','totalAnswered','totalCorrect','attack','maxHp'].filter(k=>Number.isFinite(Number(stats[k]))).map(k=>[k,Number(stats[k])])),publicHpBonus:require('./public/cultivation/training-access-rules.js').hpBonus(data)}:null;
  return {selected,weapons,...(profile?{profile}:{})};
}
async function publicTitles(db,uids,{cache=true}={}){
  if(!Array.isArray(uids)||uids.length<1||uids.length>50||!uids.every(validUid))throw R.fail('稱號查詢資料無效',400);
  const ids=[...new Set(uids)];
  const load=async uid=>publicTitle((await Store.playerRef(db,uid).get()).data());
  const rows=await Promise.all(ids.map(async uid=>[uid,cache&&db.isD1===true?await Store.displayCache(db).read('title:'+uid,'launchCelebrationPlayers',()=>load(uid)):await load(uid)]));
  return {titles:Object.fromEntries(rows)};
}

// Bounded, per-process protection for read-only festival endpoints. Does
// not rate-limit answer evidence, reward claims, or combat actions.
const readLimits=new WeakMap();
function acquireRead(db,uid,action,now){
 if(!['status','collection','profile'].includes(action))return ()=>{};
 let limits=readLimits.get(db);if(!limits){limits={keys:new Map(),active:0};readLimits.set(db,limits);}
 const key=uid+':'+action;let entry=limits.keys.get(key);
 if(!entry||now-entry.start>=60000&&entry.active===0){
   if(!entry&&limits.keys.size>=8192){for(const [k,v] of limits.keys){if(v.active===0&&now-v.start>=60000)limits.keys.delete(k);}}
   if(!entry&&limits.keys.size>=8192)throw R.fail('慶典查詢繁忙，請稍後再試',429);
   entry={start:now,count:0,active:0};limits.keys.set(key,entry);
 }
 const budget=action==='profile'?90:30;
 if(entry.count>=budget||entry.active>=4||limits.active>=128)throw R.fail('慶典查詢過於頻繁，請稍後再試',429);
 entry.count++;entry.active++;limits.active++;
 let released=false;return ()=>{if(!released){released=true;entry.active--;limits.active--;}};
}

function createHandler(action, { resolve = () => playerRepository.resolve(), clock = Date.now, env = process.env, logger = console } = {}) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      if (action === 'status' && env.LAUNCH_CELEBRATION_ENABLED !== '1') return res.json({ ok: true, phase: 'inactive', now: clock() });
      const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(req.get('authorization') || ''));
      if (!bearer) throw R.fail('請先登入', 401);
      const { auth, db } = resolve();
      let identity;
      try { identity = await auth.verifyIdToken(bearer[1], true); }
      catch (_) { throw R.fail('登入狀態已失效', 401); }
      if (!validUid(identity?.uid) || identity.aud !== PROJECT_IDS.A ||
          identity.iss !== 'https://securetoken.google.com/' + PROJECT_IDS.A) throw R.fail('身分驗證失敗', 401);
      const now = clock(), input = req.body || {};
      if (typeof input !== 'object' || Array.isArray(input)) throw R.fail('慶典資料格式無效', 400);
      if (['trial-start','trial-action'].includes(action)) throw R.fail('開山試煉已更新，請重新進入正式戰場',410);
      const release=env.LAUNCH_READ_LIMIT==='0'?()=>{}:acquireRead(db,identity.uid,action,now);
      let result;
      try{result = action === 'admin' ? await administration(db, identity.uid, input, now, env)
        : action === 'solo' ? await freeAnswer(db, identity.uid, input, now, env)
        : action === 'profile' ? (Object.hasOwn(input,'uids')?await publicTitles(db,input.uids,{cache:env.LAUNCH_DISPLAY_CACHE!=='0'}):await publicAppearance(db,input.uid,input.includeEquipment===true,input.includeProfile===true))
        : await Store.transact(db, identity.uid, action, input, now, env);
      }finally{release();}
      return res.json({ ok: true, ...result });
    } catch (error) {
      if (!error.status) logger.error('[Launch celebration]', action, error.code || error.message);
      if(error.status===429)res.set('Retry-After','60');
      return res.status(error.status || 503).json({ ok: false, error: error.status ? error.message : '慶典資料同步暫時中斷，請稍後再試' });
    }
  };
}

module.exports = app => {
  for (const action of ['status', 'collection']) app.get('/api/launch-celebration/' + action, createHandler(action));
  for (const action of ['admin', 'solo', 'redeem', 'appearance', 'profile', 'trial-start', 'trial-action'])
    app.post('/api/launch-celebration/' + action, createHandler(action));
};
module.exports.__test = { createHandler, administration, freeAnswer, publicTitles, publicAppearance, acquireRead };
