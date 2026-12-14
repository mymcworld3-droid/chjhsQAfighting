'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const legacy = readFileSync(require.resolve('../public/main-legacy.js'), 'utf8');
const engine = readFileSync(require.resolve('../public/cultivation/story/story-engine.js'), 'utf8');

function loginContext({ failSave = false, featureGate, loadingFade, arrival = {} } = {}) {
  const rows = new Map(), auth = { currentUser: null };
  const node = { classList: { add() {}, remove() {} }, removeAttribute() {}, setAttribute() {} };
  const gate = { style: {} };
  const calls = [], musicPhases = [];
  let handler, title;
  const ctx = vm.createContext({
    auth, db: {}, firstLoginUid: '', currentUserData: null, immortalBoardUnsub: null, pendingGuestProgress:null,
    calculateRankFromScore:()=>0,
    window: {
      setTrueImmortalBoard() {}, dispatchEvent() {}, getFirstVisitState: () => arrival,
      QAGameAudio: { setMusicPhase: phase => { if (musicPhases.at(-1) !== phase) musicPhases.push(phase); } },
      handleFirstVisitReady: async () => { calls.push('arrival'); return true; }
    },
    document: { getElementById: id => id === 'game-startup-gate' ? gate : node },
    collection: () => ({}), onSnapshot: () => () => {}, updateTexts() {}, injectSocialUI() {},
    // This isolated slice does not evaluate the production identity UI helper.
    syncAccountBindingUI() {},
    GAME_TITLE_VERSION: 'test',
    mountUnifiedTitleScreen: () => {
      calls.push('title');
      title = {
        setAuthState(user) { this.user = user; },
        setIdentity() {}, setStatus() {},
        ...(loadingFade ? {fadeToLoader() { calls.push('dissolve-title'); return loadingFade; }} : {}),
        enter: () => { ctx.window.QATitleEntryActions.entering(); return ctx.window.QATitleEntryActions.enter(); },
        destroy: () => { calls.push('remove-title'); }
      };
      return title;
    },
    showGameStartupGate() {
      gate.style.display = vm.runInContext('gameTitleEntry?.screen', ctx) ? 'none' : 'block';
    },
    showGameStartupFailure() { gate.failed = true; }, hideGameStartupGate() {},
    checkAdminRole() {}, startInvitationListener() {}, CustomEvent: class {},
    waitForAllGameScripts: () => { calls.push('preload'); return featureGate; },
    checkSoloQuestionStock() {}, startPresenceSystem() {}, refreshInvitationListener() {}, listenToSystemCommands() {},
    updateUserAvatarDisplay() {}, updateSettingsInputs: async () => {}, updateUIStats() {},
    enterHomeWithStartupCloudCurtain: async () => { calls.push('home'); }, syncSoloQuestionCache() {}, fillBuffer() {},
    playStartupCloudCurtain: async callback => callback(), URLSearchParams, location: { search: '' },
    doc: (_, collection, uid) => ({ collection, uid }),
    getDoc: async ref => ({ exists: () => rows.has(ref.uid), data: () => rows.get(ref.uid) }),
    setDoc: async (ref, value) => { if (failSave) throw Error('offline'); rows.set(ref.uid, value); },
    runTransaction: async (_,worker) => {
      const writes=[];
      const result=await worker({get:async ref=>({exists:()=>rows.has(ref.uid),data:()=>rows.get(ref.uid)}),set:(ref,value)=>writes.push([ref.uid,value])});
      if(failSave)throw Error('offline');
      for(const [uid,value] of writes)rows.set(uid,value);
      return result;
    },
    updateDoc: async () => {},
    // Stop after account initialization; feature loading is unrelated to this decision.
    waitForVerifiedPlayerMigration: async () => { if (!featureGate) throw Error('end of account-init test'); },
    console: { error() {}, warn() {} },
    onAuthStateChanged: (_, callback) => { handler = callback; }
  });
  vm.runInContext(legacy.slice(legacy.indexOf('function escapeHtml(text)'),legacy.indexOf('function formatQuizRichText(')),ctx);
  const flag = legacy.match(/^window\.isXiuxianFirstLogin = .*;$/m)[0];
  const start = legacy.indexOf('onAuthStateChanged(auth, async (user) => {');
  const end = legacy.indexOf("window.addEventListener('xiuxian:stats-updated', ensureGameplayNavigationForReadyProfile);", start);
  const initializer=legacy.slice(legacy.indexOf('function initialPlayerData('),legacy.indexOf('function syncAccountBindingUI('));
  const titleEntry = legacy.slice(legacy.indexOf('let gameTitleEntry ='), legacy.indexOf('function ensureGameStartupGateStyle'));
  vm.runInContext(titleEntry + '\n' + initializer + '\n' + flag + '\n' + legacy.slice(start, end), ctx);
  return { ctx, rows, calls, gate, musicPhases, enter: () => title.enter(),
    login: async (uid, isAnonymous = false) => { auth.currentUser = { uid, isAnonymous }; await handler(auth.currentUser); } };
}

test('startup preloads behind the post-login title and waits for entry even when fully ready', async () => {
  const h = loginContext({ featureGate: Promise.resolve({ ok: true }) });
  h.rows.set('returning', { uid: 'returning', friendCode: 'OLD123', stats: {} });
  const login = h.login('returning');
  await new Promise(setImmediate);
  assert.deepEqual(h.calls, ['title', 'preload']);
  assert.deepEqual(h.musicPhases, ['title']);
  assert.equal(h.gate.style.display, 'none');
  h.enter();
  assert.deepEqual(h.musicPhases, ['title', 'loading']);
  await login;
  assert.deepEqual(h.musicPhases, ['title', 'loading', 'game']);
  assert.deepEqual(h.calls, ['title', 'preload', 'home', 'arrival']);
  assert.equal(h.gate.style.display, 'none');
});

test('early entry exposes the existing loader and then hands off to guest onboarding', async () => {
  let ready;
  const h = loginContext({ featureGate: new Promise(resolve => { ready = resolve; }) });
  const login = h.login('first-guest', true);
  await new Promise(setImmediate);
  assert.deepEqual(h.calls, ['title', 'preload']);
  h.enter();
  assert.equal(h.gate.style.display, 'block');
  assert.deepEqual(h.calls, ['title', 'preload', 'remove-title']);
  assert.equal(h.ctx.window.getGameEntryMusicPhase(), 'loading');
  ready({ ok: true });
  await login;
  assert.deepEqual(h.calls, ['title', 'preload', 'remove-title', 'arrival']);
  assert.equal(h.ctx.window.getGameEntryMusicPhase(), 'game');
});

test('the loader is painted under the title and background readiness waits for the handoff', async () => {
  let ready, finishFade;
  const h = loginContext({
    featureGate: new Promise(resolve => { ready = resolve; }),
    loadingFade: new Promise(resolve => { finishFade = resolve; })
  });
  const login = h.login('first-guest', true);
  await new Promise(setImmediate);
  const entry = h.enter();
  void h.enter();
  assert.equal(h.gate.style.display, 'block');
  assert.deepEqual(h.calls, ['title', 'preload', 'dissolve-title']);
  ready({ ok: true });
  await new Promise(setImmediate);
  assert.deepEqual(h.calls, ['title', 'preload', 'dissolve-title']);
  finishFade();
  await entry;
  await login;
  assert.deepEqual(h.calls, ['title', 'preload', 'dissolve-title', 'remove-title', 'arrival']);
});

test('a background preload failure waits for the player and then exposes the existing retry gate', async () => {
  const h = loginContext({ featureGate: Promise.resolve({ ok: false, failures: ['/startup/test.js'] }) });
  await h.login('offline-guest', true);
  assert.equal(h.gate.failed, true);
  assert.equal(h.gate.style.display, 'none');
  h.enter();
  assert.equal(h.gate.style.display, 'block');
  assert.deepEqual(h.calls, ['title', 'preload', 'remove-title']);
  assert.equal(h.ctx.window.getGameEntryMusicPhase(), 'loading');
});

test('only a successfully created player document grants new-account setup, including after reload', async () => {
  const first = loginContext();
  await first.login('new-player');
  assert.equal(first.ctx.window.isXiuxianFirstLogin(), true);
  const returning = loginContext();
  returning.rows.set('new-player', first.rows.get('new-player'));
  await returning.login('new-player');
  assert.equal(returning.ctx.window.isXiuxianFirstLogin(), false, 'an unread prologue does not make a returning player new');
  await first.login('new-player');
  assert.equal(first.ctx.window.isXiuxianFirstLogin(), false, 'signing in again resets new-account eligibility');
});

test('first-login eligibility belongs to the authenticated account and failed initialization grants none', async () => {
  const session = loginContext();
  await session.login('one');
  session.ctx.auth.currentUser = { uid: 'two' };
  assert.equal(session.ctx.window.isXiuxianFirstLogin(), false);
  await session.login('two');
  assert.equal(session.ctx.window.isXiuxianFirstLogin(), true);
  const failed = loginContext({ failSave: true });
  await failed.login('offline-player');
  assert.equal(failed.ctx.window.isXiuxianFirstLogin(), false);
});

test('a newly saved game character receives guest scope and cultivation once, while existing characters keep their data', async () => {
  const rules=require('../public/cultivation/first-visit-rules.js');
  const session=loginContext();
  const handoff=()=>({uid:'guest',data:rules.guestProgress({stats:{totalScore:1,gold:20},
    profile:{educationLevel:'國中一年級'},gameSettings:{sourceMode:'focused',focusedUnits:['分數']}})});
  session.ctx.pendingGuestProgress=handoff();
  await session.login('new-player');
  const saved=session.rows.get('new-player');
  assert.equal(saved.stats.totalScore,1);assert.equal(saved.gameSettings.focusedUnits[0],'分數');
  assert.equal(saved.profile.educationLevel,'國中一年級');
  assert.equal(session.ctx.window.isXiuxianFirstLogin(),true);
  await session.login('next-player');
  assert.equal(session.rows.get('next-player').stats.totalScore,0,'the handoff is consumed');
  session.ctx.pendingGuestProgress=handoff();
  session.rows.set('returning',{uid:'returning',friendCode:'OLD123',stats:{totalScore:68,gold:500},profile:{},gameSettings:{sourceMode:'random'}});
  await session.login('returning');
  assert.equal(session.rows.get('returning').stats.totalScore,68);
  assert.equal(session.rows.get('returning').gameSettings.sourceMode,'random');
});

function autoContext({ firstLogin = true, gender = 'male' } = {}) {
  const calls = [], chapter = { id: 'prologue-enter-sect' };
  const ctx = vm.createContext({
    window: { isXiuxianFirstLogin: () => firstLogin },
    user: () => ({ uid: 'u1' }), data: () => ({ stats: {} }),
    prologueAutoStartedUid: '', storyImagesReady: true, active: false, storyTutorialPaused: false,
    ARCHIVE_ID: 'archive', snoozeUntil: 0, autoPermits: 1,
    document: { getElementById: () => null }, onboardingReady: () => true, blocking: () => false,
    nextEligibleChapter: () => chapter, gender: () => gender,
    openGenderChoice: () => { calls.push('gender'); return true; },
    startChapter: value => { calls.push(value.id); return true; }
  });
  const start = engine.indexOf('  function maybeAutoStart()');
  const end = engine.indexOf('  function handleScoreUpdate()', start);
  vm.runInContext(engine.slice(start, end), ctx);
  return { ctx, calls };
}

test('first login, score updates and deferral never autoplay the prologue or gender choice', () => {
  for (const firstLogin of [true, false]) for (const gender of ['male', '']) {
    const { ctx, calls } = autoContext({ firstLogin, gender });
    ctx.maybeAutoStart();
    ctx.autoPermits = 1;
    ctx.snoozeUntil = 0;
    ctx.maybeAutoStart();
    assert.deepEqual(calls, []);
  }
});

test('a returning player can manually open the prologue and choose a gender without an autoplay permit', () => {
  const chapter = { id: 'prologue-enter-sect', minScore: 0 }, choices = [];
  const ctx = vm.createContext({
    window: {}, AUTO_CHAPTER_ID: chapter.id, storyChapterById: () => chapter,
    canPreviewAllStory: () => false, score: () => 0, gender: () => '',
    onboardingReady: () => true, blocking: () => false,
    openGenderChoice: options => { choices.push(options.chapterId); return true; }
  });
  const start = engine.indexOf('  window.openXiuxianStoryChapter =');
  const end = engine.indexOf('  window.getXiuxianStoryChapters =', start);
  vm.runInContext(engine.slice(start, end), ctx);
  assert.equal(ctx.window.openXiuxianStoryChapter(chapter.id), true);
  assert.deepEqual(choices, [chapter.id]);
  ctx.blocking = () => true;
  assert.equal(ctx.window.openXiuxianStoryChapter(chapter.id), false);
});
