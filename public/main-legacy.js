import './cultivation/community-presentation.js';
import {recordQualityAnswer} from './cultivation/learning-quality-survey.mjs';
import {openAdaptiveSolo,closeAdaptiveSolo} from './cultivation/adaptive-learning-game-mode.js?v=20261230-five-question-scope-v2';
window.QAAdaptiveGameMode=Object.freeze({open:openAdaptiveSolo,close:closeAdaptiveSolo});
import './cultivation/question-visual-engine.js?v=20261214-question-text-v1';
import './cultivation/question-text.js?v=20261214-question-text-v1';
import './cultivation/question-presentation.js?v=20261214-question-text-v1';
import {stoneCostMarkup,cultivationMarkup,formatResourceAmount} from './cultivation/spirit-stone-ui.js?v=20261125-stone-reward-icon-v2';
import { createStudyQuestionBridge } from './cultivation/study-question-bridge.js';
import './cultivation/void-retraining-rules.js';
import {} from './cultivation/solo-learning-rules.js';
import './cultivation/knowledge-points.js';
import './cultivation/adaptive-learning.js?v=20261112-stamina-main-solo-learning-parity-v1';
import './cultivation/ability-insights-core.js';
import './cultivation/answer-gold-rules.js';
import './cultivation/quest-rules.js';
import './cultivation/first-visit.js?v=20261218-free-practice-guide';
import { resolvePlayerAvatar } from './cultivation/profile-avatar.js';
import './cultivation/curriculum-range-rules.js';
import './cultivation/reading-scope.js';
import { subscribeSocialFeed } from './cultivation/social-feed.js';
import { beginSceneTransition, sceneTheme } from './cultivation/scene-transitions.js';
import { mountUnifiedTitleScreen } from './cultivation/title-screen/title-screen.js?v=20261214-title-exit';
import './cultivation/true-immortal.js';
import { createSoloQuestionCache } from './solo-question-cache.js?v=20261230-five-question-scope-v2';
import { ensureSecondaryFirebaseAuth } from './cultivation/firebase-projects.js';
import { authenticatedMainFetch } from './cultivation/data/project-repository.js';
// 🔥 修正：使用純 URL 引入 Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, signInWithPopup, signInAnonymously, linkWithPopup, signInWithCredential, GoogleAuthProvider, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    dataBackend, getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc,
    query, orderBy, limit, getDocs, getDocsFromServer, serverTimestamp, where, onSnapshot, runTransaction,
    arrayUnion, arrayRemove, writeBatch, startAfter 
} from "./data-store.js";

import { applyCultivationReward, showCultivationFeedback } from './cultivation-rules.js';
import './cultivation/answer-cultivation-bonus.js';
import './cultivation/quiz-insight.js?v=20261210-spirit-flame';
import { soulCultivationBonusForPlayer } from './cultivation/nascent-soul-rules.js';
import { beginSoloCultivationFeedback } from './cultivation/solo-cultivation-feedback.js';

// Canvas chart labels cannot inherit the shared page typography through CSS.
const XIUXIAN_FONT_FAMILY = "'Noto Serif TC', 'Songti TC', 'PMingLiU', serif";
if (window.Chart?.defaults?.font) {
    window.Chart.defaults.font.family = XIUXIAN_FONT_FAMILY;
}

// Firebase Config
const firebaseConfig = {
    apiKey: "AIzaSyDifdJmLTmwQATz__xUHSkXZ_xXOWyX-wU",
    authDomain: "question-learning.firebaseapp.com",
    projectId: "question-learning",
    storageBucket: "question-learning.firebasestorage.app",
    messagingSenderId: "1058543232092",
    appId: "1:1058543232092:web:3fcc40f5f069b6df307299",
    measurementId: "G-76ER8RGBN7"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth();
window.getRealmUserUid = () => auth.currentUser?.uid;
const db = getFirestore();
const provider = new GoogleAuthProvider();
// The optional cross-project bootstrap must finish before optional gameplay modules start.
window.__xiuxianMigrationApproved = false;

let currentUserData = null;
let firstLoginUid = '';
// 新帳號先完成角色設定與簡短答題導覽；序章由仙道任務手動開啟。
window.isXiuxianFirstLogin = () => Boolean(firstLoginUid && auth.currentUser?.uid === firstLoginUid);
// 🔥 新增這行：將玩家資料開放給修仙模組讀取
window.getCurrentUserData = () => currentUserData;
window.QAQuizInsight?.install({getUid:()=>auth.currentUser?.uid||'',getPlayer:()=>currentUserData});

function hasCompletedPlayerProfile(profile = currentUserData?.profile) {
    // 年級與強弱項皆為設定內的選填設定，不再是遊戲門檻。
    return Boolean(currentUserData?.stats);
}
window.hasCompletedPlayerProfile = hasCompletedPlayerProfile;

function ensureGameplayNavigationForReadyProfile() {
    if (!auth.currentUser || document.getElementById('game-startup-gate')) return;
    if (!hasCompletedPlayerProfile(currentUserData?.profile)) return;
    if (window.isFirstVisitActive?.()) return;
    document.getElementById('bottom-nav')?.classList.remove('hidden');
}

// --- 全域狀態變數 ---
let isBattleResultProcessed = false; // 防止重複領取獎勵
let systemUnsub = null;              // 系統指令監聽 (強制重整)
let localReloadToken = null;         // 本地重整標記
let inviteUnsub = null;              // 鬥法／團本邀請常駐監聽
let inviteRefreshTimer = null;
let inviteRefreshForced = false;
let inviteListenerLastActivity = 0;
const pendingIncomingInvites = new Map();
let battleUnsub = null;              // 對戰房監聽
let chatUnsub = null;                // 聊天室監聽
let currentBattleId = null;          // 當前對戰 ID
let isBattleActive = false;          // 是否在對戰中
let quizBuffer = [];                 // 題目緩衝
const BUFFER_SIZE = 5;               // 目前範圍的可用待答題少於五題就背景補足
let isFetchingBuffer = false;
let bufferFillPromise = null; 
let bufferNextQuestionPromise = null;
let currentBankData = null; 
let presenceInterval = null; 
let allBankFiles = [];
let bankAvailability = new Map();
let currentSelectSlot = null;

let isAnswering = false;             // 防止答題連點
const answeredSoloQuizzes = new WeakSet();
let timerInterval = null;
// --- 對戰動畫控制 (新增) ---
let lastProcessedLogId = null;       // 記錄最後一次播放的戰鬥日誌 ID
let isPlayingSequence = false;       // 是否正在播放序列動畫中
// --- 單人挑戰 Session 狀態 ---
let soloSession = {
    active: false,
    currentStep: 0,
    maxSteps: 10,
    correctCount: 0,
    wrongCount: 0,
    history: [] // 紀錄這 10 題的詳細狀況
};
// ==========================================
// 🌍 國際化 (i18n) 設定
// ==========================================

// Persist unanswered solo questions for the current account/range only.
const soloQuestionCache = createSoloQuestionCache(window.localStorage);
let soloCacheIdentity = '';
let soloCacheRevision = 0;
let soloQuizOpenSerial = 0;
let trialQuestionSession = null;
let freePracticeSession = null;
let freePracticeRecap = null;
window.isTrialQuestionSessionActive = () => !!trialQuestionSession;
let pendingQuizScopeExclusions = null;
const soloDraws = new WeakMap();
const adaptiveSoloUnits = new Map();
window.persistAdaptiveActiveQuiz = quiz => {
    if(quiz?.mode==='trial-tower'){window.persistTrialTowerStudyHint?.(quiz);return;}
    if (soloQuestionCache.isCurrent(auth.currentUser?.uid, soloQuestionScope())) soloQuestionCache.persistActive(quiz);
};
function adaptiveQuestionContext(unit) {
    return window.QAAdaptiveLearning?.request(unit, [soloQuestionCache.getActive(), ...soloQuestionCache.getQueue()]) || {};
}

const FREE_PRACTICE_SUBJECTS = ["國文", "英文", "數學", "公民", "歷史", "地理", "物理", "化學", "生物", "地科"];
function focusedPracticeKey(unit) {
    if (!unit?.path) return '';
    return JSON.stringify(['focused', String(unit.path), String(unit.detail || ''), [...(unit.sub_topics || [])].map(String).sort(),
        unit.curriculum ? window.CurriculumRangeRules.curriculumMetadata(unit.curriculum) : null]);
}
function freePracticeRanges() {
    const settings = currentUserData?.gameSettings || {};
    if (settings.sourceMode === 'bank') return [{key:JSON.stringify(['bank',String(settings.source || '')]),mode:'bank',label:String(settings.source || '題庫').split('/').pop().replace(/\.json$/,'')}];
    if (settings.sourceMode === 'adaptive') return [];
    if (settings.sourceMode === 'focused') {
        const units = window.QAReadingScope.normalizeFocusedUnits(settings.focusedUnits,currentUserData?.profile?.educationLevel);
        if (units.length) return units.map(unit=>({key:focusedPracticeKey(unit),mode:'focused',unit,label:(unit.detail || unit.path.split('/').slice(-2).join(' · ')).replace(/\.json$/,'')}));
    }
    return FREE_PRACTICE_SUBJECTS.map(subject=>({key:JSON.stringify(['random',subject]),mode:'random',subject,label:subject}));
}
function freePracticeRangeKey(quiz) {
    if (!quiz) return '';
    if (quiz.practiceRangeKey) return quiz.practiceRangeKey;
    // Migrate previously cached questions only if their original range is known.
    if (quiz.adaptive?.scope?.path) return focusedPracticeKey(quiz.adaptive.scope);
    if (quiz.bankQuestionId && currentUserData?.gameSettings?.sourceMode === 'bank') return freePracticeRanges()[0]?.key || '';
    if (!quiz.extendedPractice && !quiz.recoveryOrigin && quiz.sourceMode !== 'focused' &&
        FREE_PRACTICE_SUBJECTS.includes(quiz.learningSubject)) return JSON.stringify(['random',quiz.learningSubject]);
    const ranges = freePracticeRanges();
    if (quiz.sourceMode === 'focused' && ranges.length === 1 && ranges[0].mode === 'focused') return ranges[0].key;
    return '';
}
function isGroupedFreePractice() {
    return !!freePracticeSession && freePracticeSession.uid === auth.currentUser?.uid && !trialQuestionSession &&
        document.getElementById('page-quiz')?.classList.contains('active-page');
}
function activeFreePracticeRange() {
    if (!isGroupedFreePractice()) return null;
    const group = soloQuestionCache.getPracticeGroup();
    return group && group.answered < 5 ? freePracticeRanges().find(range=>range.key===group.key) || null : null;
}
function chooseFreePracticeRange() {
    const ranges = freePracticeRanges();
    const previous = soloQuestionCache.getPracticeGroup();
    const locked = previous?.answered < 5 && ranges.find(range=>range.key===previous.key);
    if (locked) return locked;
    // After five answers, rotate to another eligible range when possible.
    const choices = ranges.length > 1 && previous ? ranges.filter(range=>range.key!==previous.key) : ranges;
    const pending = [soloQuestionCache.getActive(), ...soloQuestionCache.getQueue()];
    const correction = pending.filter(q=>q?.recoveryOrigin).map(q=>ranges.find(range=>freePracticeRangeKey(q)===range.key)).find(Boolean);
    const stocked = pending.map(q=>choices.find(range=>!q?.extendedPractice && freePracticeRangeKey(q)===range.key)).find(Boolean);
    const selected = correction || stocked || choices[Math.floor(Math.random()*choices.length)];
    if (selected) soloQuestionCache.beginPracticeGroup(selected.key);
    return selected;
}
function renderFreePracticeGroup(quiz) {
    const label = document.getElementById('free-practice-group');
    if (!label) return;
    label.classList.add('hidden');
    if (!isGroupedFreePractice()) return;
    const group = soloQuestionCache.getPracticeGroup();
    const range = freePracticeRanges().find(item=>item.key===group?.key);
    if (!range) return;
    label.textContent = quiz?.extendedPractice ? '延伸練習 · 本組進度保留' :
        '第 '+group.number+' 組 · '+group.answered+'/5 · '+range.label;
    label.classList.remove('hidden');
}

function soloQuestionScope() {
    const settings = currentUserData?.gameSettings || {};
    const profile = currentUserData?.profile || {};
    const mode = settings.sourceMode || 'random';
    const activeUnits = mode === 'focused' ? window.QAReadingScope.normalizeFocusedUnits(settings.focusedUnits,profile.educationLevel) : [];
    const units = Array.isArray(activeUnits)
        ? activeUnits.map((unit) => ({
            path: String(unit?.path || ''),
            detail: String(unit?.detail || ''),
            topics: Array.isArray(unit?.sub_topics) ? unit.sub_topics.map(String).sort() : [],
            ...(unit?.curriculum ? {curriculum:window.CurriculumRangeRules.curriculumMetadata(unit.curriculum)} : {})
        })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
        : [];
    return JSON.stringify({
        mode,
        ...(mode==='random'?{knowledgeKingVersion:1}:{}),
        ...(mode==='focused'?{focusedGenerationVersion:'focused-generation-v2-phase1'}:{}),
        ...(activeUnits.some(window.QAReadingScope.isSeniorTextbookUnit)?{seniorTextbookVersion:window.QAReadingScope.TEXTBOOK_VERSION}:{}),
        source: mode === 'bank' ? String(settings.source || 'ai') : '',
        units,
        level: String(profile.educationLevel || ''),
        weakSubjects: mode === 'focused' ? String(profile.weakSubjects || '') : '',
        exclusionRevision: mode === 'focused' ? String(currentUserData?.questionScopeExclusions?.revision || '') : '',
        language: 'zh-TW',readingVersion:mode==='bank'?'':window.QAReadingScope.VERSION
    });
}

function syncSoloQuestionCache() {
    const uid = auth.currentUser?.uid || '';
    if (!uid || !currentUserData) return '';
    const scope = soloQuestionScope();
    const identity = JSON.stringify([uid, scope]);
    if (soloCacheIdentity !== identity) {
        // Discard the previous account/range and any in-flight buffer when scope changes.
        soloQuestionCache.activate(uid, scope);
        soloQuestionCache.discardUnverified();
        const adaptivePolicy = window.QAAdaptiveLearningRules?.POLICY.version;
        if (adaptivePolicy) soloQuestionCache.discardLegacyDiagnostics(adaptivePolicy);
        adaptiveSoloUnits.clear();
        soloCacheIdentity = identity;
        soloCacheRevision += 1;
        quizBuffer = soloQuestionCache.getQueue();
        window.currentActiveQuiz = soloQuestionCache.getActive();
        soloQuizOpenSerial += 1;
        if (!soloQuestionCache.isPersistent()) {
            console.warn('[Solo question cache] Browser storage unavailable; unanswered questions may not survive a reload.');
        }
    }
    return scope;
}


window.addEventListener('qa:scope-exclusions-updated', event => {
    const {state,quiz,changed,uid} = event.detail || {};
    const account = auth.currentUser?.uid;
    if (!changed || !state || !currentUserData || !account || uid !== account) return;
    const active = quiz === window.currentActiveQuiz;
    const visible = document.getElementById('page-quiz')?.classList.contains('active-page');
    const alreadyAnswered = active && answeredSoloQuizzes.has(quiz);
    if (alreadyAnswered || trialQuestionSession) {
        // Keep the result and explanation readable until the player presses 下一題.
        pendingQuizScopeExclusions = state;
        return;
    }
    currentUserData.questionScopeExclusions = state;
    // Refresh both the in-memory pool and persisted prefetch cache.
    syncSoloQuestionCache();
    // Only the visible source question may request navigation. The public
    // startQuizFlow name belongs to the tactical tower after feature startup.
    if (active && visible && quiz?.mode !== 'trial-tower') {
        void openSoloQuestionPage();
        window.showToast?.('已排除此類考法，本題不計錯，正在換題。');
    }
});
function recentSoloQuestionContext() {
    syncSoloQuestionCache();
    const history = soloQuestionCache.getHistory();
    const pending = [
        soloQuestionCache.getActive(),
        ...soloQuestionCache.getQueue()
    ].filter(Boolean).map(item => ({
        q: item?.data?.q || '',
        bankQuestionId: item?.bankQuestionId || '',
        concept_id: item?.meta?.concept_id || '',
        template_id: item?.meta?.template_id || '',
        question_form: item?.meta?.question_form || '',
        cognitive_level: item?.meta?.cognitive_level || 1,
        reasoning_steps: item?.meta?.reasoning_steps || 1
    }));
    const combined = [...history, ...pending].slice(-80);
    return {
        avoidQuestions: combined.map(item => String(item?.q || '')).filter(Boolean),
        avoidQuestionMeta: combined
    };
}

function quizMetaFromRaw(rawData = {}) {
    return {
        ...window.QAKnowledgePoints.metadata(rawData, rawData.subject),
        concept_id: String(rawData.concept_id || '').slice(0, 100),
        template_id: String(rawData.template_id || '').slice(0, 120),
        question_form: String(rawData.question_form || '').slice(0, 60),
        cognitive_level: Math.max(1, Math.min(5, Number(rawData.cognitive_level) || 1)),
        reasoning_steps: Math.max(1, Math.min(6, Number(rawData.reasoning_steps) || 1))
    };
}

function pickBankQuestionWithoutReplacement(pool, drawKey) {
    if (!Array.isArray(pool) || pool.length === 0) return null;
    if (!currentBankData) return pool[Math.floor(Math.random() * pool.length)];
    if (!currentBankData.drawBags) currentBankData.drawBags = {};

    const key = String(drawKey || 'default');
    let state = currentBankData.drawBags[key];
    if (!state || !Array.isArray(state.order) || state.order.length === 0) {
        const order = Array.from({ length: pool.length }, (_, index) => index);
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
        }
        if (state?.lastIndex != null && order.length > 1 && order[0] === state.lastIndex) {
            [order[0], order[1]] = [order[1], order[0]];
        }
        state = { order, lastIndex: state?.lastIndex ?? null };
        currentBankData.drawBags[key] = state;
    }

    const index = state.order.shift();
    state.lastIndex = index;
    return pool[index] || pool[0];
}


// 固定繁體中文介面；文字鍵亦供主題與動態面板定位使用。
const UI_TEXT = {
    app_title: "青雲問道 · 以學入道",
    app_name: "青雲問道",
    not_logged_in: "未登入",
    welcome_title: "一念起，入仙途",
    welcome_desc: "以知識為靈根，以每一題為修行。",
    btn_login_google: "使用 Google 登入",

    // Onboarding
    ob_title: "👋 嗨！初次見面",
    ob_desc: "設定資料讓題目更適合你：",
    ob_label_level: "你是幾年級學生？",
    ob_label_strong: "擅長科目",
    ob_label_weak: "弱項科目",
    ob_placeholder_strong: "例如：歷史, 英文",
    ob_placeholder_weak: "例如：數學, 理化",
    btn_start_journey: "開始旅程",

    // Levels
    level_elem_mid: "國小 (中年級)",
    level_elem_high: "國小 (高年級)",
    level_jh_1: "國中 (一年級)",
    level_jh_2: "國中 (二年級)",
    level_jh_3: "國中 (三年級)",
    level_sh: "高中 / 高職",
    level_univ: "大學 / 社會人士",

    // Home
    btn_solo: "單人挑戰",
    btn_pvp: "雙人對戰",
    label_net_progress: "淨勝",
    stat_score: "總積分",
    stat_accuracy: "正確率",
    stat_streak: "當前連對",
    stat_best_streak: "最佳連對",

    // Quiz
    loading_title: "雲端大腦運算中",
    loading_text: "正在生成題目…",
    label_analysis: "AI 解析：",
    btn_back_home: "返回宗門",
    btn_next_q: "繼續悟道",
    btn_giveup: "設定範圍",
    msg_correct: "回答正確！",
    msg_wrong: "回答錯誤...",
    msg_rank_up: "🎉 晉升至",
    msg_rank_down: "⚠️ 降級至",

    // Store
    store_title: "雲間坊市",
    tab_all: "全部",
    tab_frame: "相框",
    tab_avatar: "頭像",
    msg_loading_products: "載入商品中...",
    btn_equip: "裝備",
    btn_equipped: "已裝備",
    btn_unequip_avatar: "取消裝備",
    msg_buy_confirm: "確定要花費 {price} 積分購買嗎？",
    msg_buy_success: "購買成功！",
    msg_no_funds: "積分不足！",
    admin_inventory_title: "📦 現有商品庫存",

    // Battle
    battle_searching: "正在搜尋對手...",
    battle_connecting: "正在連接對戰伺服器",
    btn_cancel_match: "取消配對",
    battle_me: "我方",
    battle_opp: "對手",
    battle_generating: "正在生成題目...",
    battle_waiting_opp: "等待對手作答中...",
    battle_ended: "對戰結束",
    battle_calculating: "計算結果中...",
    btn_play_again: "再來一局",
    battle_win: "🎉 勝利！",
    battle_lose: "💔 惜敗...",
    battle_draw: "🤝 平手",

    // Rank
    rank_title: "九州仙榜",
    th_player: "玩家",
    th_rank: "境界",

    // Settings
    settings_title: "設定",
    label_level: "年級／身分",
    label_strong: "擅長科目",
    label_weak: "弱項 (加強練習)",
    placeholder_strong: "輸入擅長科目...",
    placeholder_weak: "輸入想加強的科目...",
    label_source: "出題來源",
    label_difficulty: "題目難度",
    hint_select_bank: "請依序選擇分類...",
    diff_easy: "🟢 簡單",
    diff_medium: "🟡 中等",
    diff_hard: "🔴 困難",
    btn_update_settings: "更新設定",
    history_title: "答題紀錄",
    inventory_title: "法寶庫",
    btn_logout: "登出帳號",
    loading: "載入中...",

    // Admin
    admin_title: "管理後台",
    admin_new_mode: "新增模式",
    admin_maintenance: "系統維護",
    btn_recalc_rank: "重算全服玩家境界",
    msg_recalc_warn: "說明：這會遍歷所有使用者，根據其「淨積分」重新設定段位。",
    admin_add_product: "➕ 上架新商品",
    admin_label_name: "商品名稱",
    admin_label_price: "價格 (分)",
    admin_label_type: "商品類型",
    admin_select_img: "從伺服器選擇圖片：",
    btn_save_product: "上架商品",
    admin_inventory_title: "📦 現有商品庫存",

    // Nav
    nav_home: "宗門",
    nav_quiz: "答題",
    nav_store: "坊市",
    nav_rank: "仙榜",
    nav_settings: "設定",
    nav_social: "社交",
    nav_admin: "管理",

    // Ranks
    rank_bronze: "🥉 青銅",
    rank_silver: "🥈 白銀",
    rank_gold: "🥇 黃金",
    rank_diamond: "🔷 鑽石",
    rank_star: "🌟 星耀",
    rank_master: "🟣 大師",
    rank_grandmaster: "🔥 宗師",
    rank_king: "👑 王者",
    analysis_title: "能力分析圖譜",
    analysis_desc: "依答題紀錄估計各單元能力，並提供 AI 補強建議"
};

// 輔助函式：取得介面文字
function t(key, params = {}) {
    let str = UI_TEXT[key] || key;
    for (const [k, v] of Object.entries(params)) {
        str = str.replace(`{${k}}`, v);
    }
    return str;
}

// 輔助函式：更新 DOM 文字
window.updateTexts = () => {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (UI_TEXT[key]) {
            el.innerText = UI_TEXT[key];
        }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (UI_TEXT[key]) {
            el.placeholder = UI_TEXT[key];
        }
    });
    
    updateUIStats();
};

// ==========================================
// 🛠️ 管理員 Debugger：啟動階段先記錄，確認管理員身分才顯示。
// 技術故障只送到 Debugger；一般遊戲操作提示保留在原有 UI。
// ==========================================
const xiuxianDebugBuffer = [];
const XIUXIAN_DEBUG_LIMIT = 200;
let xiuxianDebugWriter = null;
const xiuxianNativeError = console.error.bind(console);
const xiuxianNativeWarn = console.warn.bind(console);
const xiuxianNativeLog = console.log.bind(console);

function formatXiuxianDebugArg(arg) {
    if (arg instanceof Error || (arg && typeof arg === 'object' && typeof arg.message === 'string')) {
        return [arg.code ? `[code=${arg.code}]` : '', arg.phase ? `[phase=${arg.phase}]` : '',
            arg.message, arg.stack || ''].filter(Boolean).join('\n');
    }
    if (typeof arg === 'object' && arg !== null) {
        try { return JSON.stringify(arg, null, 2); }
        catch (_) { return '[Object] (Circular)'; }
    }
    return String(arg);
}
function queueXiuxianDebug(type, ...args) {
    const entry = {
        type,
        text: args.map(formatXiuxianDebugArg).join(' '),
        timestamp: Date.now()
    };
    xiuxianDebugBuffer.push(entry);
    if (xiuxianDebugBuffer.length > XIUXIAN_DEBUG_LIMIT) xiuxianDebugBuffer.shift();
    if (currentUserData?.isAdmin === true) xiuxianDebugWriter?.(entry);
}

// 讓所有功能模組都能直接記錄故障，而不用自行製作錯誤視窗。
window.reportXiuxianBug = (source, error, context = '') => {
    queueXiuxianDebug('error', '[BUG]', source, error, context);
};
// 使用者可理解的「金幣不足／材料不足」仍可正常顯示；原始例外、API 回應及堆疊只進 Debugger。
window.xiuxianSafeActionError = (source, error, fallback = '本次操作未完成，請稍後再試。') => {
    window.reportXiuxianBug(source, error);
    const message = String(error?.message || error || '').trim();
    const actionable = /^(?:金幣不足|材料不足|素材不足|靈石不足|修為不足|目前已有|目前沒有|此材料|此法寶|已裝備|需要|需先|請先|尚未登入|不可直接購買|名稱未通過)/;
    return message.length <= 160 && !/[<>\\r\\n]/.test(message) && actionable.test(message)
        ? message
        : fallback;
};
console.error = function (...args) {
    xiuxianNativeError(...args);
    queueXiuxianDebug('error', ...args);
};
function isRecoverableFirestoreListenWarning(args) {
    const text = args
        .filter(arg => typeof arg === 'string' || typeof arg === 'number')
        .map(String)
        .join(' ');
    return /@firebase\/firestore/i.test(text) &&
        /WebChannelConnection RPC ['"]Listen['"] stream/i.test(text) &&
        /transport errored/i.test(text);
}
console.warn = function (...args) {
    xiuxianNativeWarn(...args);
    // Firestore automatically reconnects this transport-level Listen warning.
    // Keep it in the browser console, but do not count it as an admin game fault.
    if (isRecoverableFirestoreListenWarning(args)) return;
    queueXiuxianDebug('warn', ...args);
};
// 不覆蓋其他功能模組的 onerror / onunhandledrejection。
window.addEventListener('error', (event) => {
    queueXiuxianDebug('error', event.message || 'Unhandled error',
        `Location: ${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`,
        event.error?.stack || '');
});
window.addEventListener('unhandledrejection', (event) => {
    queueXiuxianDebug('error', 'Unhandled Promise:', event.reason);
});

window.setupAdminDebug = function () {
    // 連 Debugger 的顯示與日誌寫入都必須由當前登入者的管理員身分決定。
    if (currentUserData?.isAdmin !== true) return;
    if (window.isDebugInit) return;

    const consoleDiv = document.getElementById('admin-debug-console');
    const logContainer = document.getElementById('debug-logs');
    const debugCount = document.getElementById('debug-count');
    const showBtn = document.getElementById('btn-show-debug');
    if (!consoleDiv || !logContainer || !debugCount || !showBtn) return;
    window.isDebugInit = true;

    showBtn.style.setProperty('position', 'fixed', 'important');
    showBtn.style.setProperty('z-index', '2147483647', 'important');
    showBtn.style.setProperty('pointer-events', 'auto', 'important');
    showBtn.style.setProperty('isolation', 'isolate', 'important');
    consoleDiv.style.setProperty('position', 'fixed', 'important');
    consoleDiv.style.setProperty('z-index', '2147483646', 'important');
    consoleDiv.style.setProperty('pointer-events', 'auto', 'important');
    consoleDiv.style.setProperty('isolation', 'isolate', 'important');

    logContainer.replaceChildren();
    debugCount.textContent = '0';
    consoleDiv.classList.remove('hidden');
    consoleDiv.classList.add('translate-y-full');
    showBtn.classList.remove('hidden');

    xiuxianDebugWriter = (entry) => {
        if (currentUserData?.isAdmin !== true) return;
        const div = document.createElement('div');
        const now = new Date(entry.timestamp);
        const time = now.toLocaleTimeString('en-US', { hour12: false }) + '.' + String(now.getMilliseconds()).padStart(3, '0');
        const type = entry.type;
        div.className = 'break-words whitespace-pre-wrap text-[11px] font-mono border-b border-white/5 pb-1 ' +
            (type === 'error' ? 'text-red-400 font-bold bg-red-900/20 p-1 rounded border-l-2 border-red-500'
                : type === 'warn' ? 'text-yellow-400 bg-yellow-900/10' : 'text-gray-300');
        // 必須使用 textContent，避免遠端回應/錯誤字串注入管理員 Debugger。
        div.textContent = `${time} ${type === 'error' ? '❌' : type === 'warn' ? '⚠️' : '📋'} ${entry.text}`;
        logContainer.prepend(div);
        while (logContainer.children.length > XIUXIAN_DEBUG_LIMIT) logContainer.lastElementChild.remove();
        if (type === 'error') debugCount.textContent = String((Number(debugCount.textContent) || 0) + 1);
    };

    // 包含登入、腳本預載、Firestore 初始化等發生在身分確認前的故障。
    xiuxianDebugBuffer.forEach(xiuxianDebugWriter);
    if (!window.__xiuxianDebugLogHooked) {
        window.__xiuxianDebugLogHooked = true;
        console.log = function (...args) {
            xiuxianNativeLog(...args);
            const msg = args.map(formatXiuxianDebugArg).join(' ');
            if (['[Front-Image]', '[UI-Render]', 'Generate', '戰', 'API Error', 'Prompt'].some(k => msg.includes(k))) {
                queueXiuxianDebug('info', msg);
            }
        };
    }
};
// ==========================================
// 1. 定義修仙境界與升級門檻 (取代舊版段位)
// ==========================================
const REALMS = [
    { name: '凡人', sub: '初入仙途', need: 0 },
    { name: '煉氣', sub: '一層', need: 1 },
    { name: '煉氣', sub: '二層', need: 5 },
    { name: '煉氣', sub: '三層', need: 9 },
    { name: '煉氣', sub: '四層', need: 13 },
    { name: '煉氣', sub: '五層', need: 17 },
    { name: '築基', sub: '初期', need: 20 },
    { name: '築基', sub: '中期', need: 40 },
    { name: '築基', sub: '後期', need: 60 },
    { name: '金丹', sub: '丹成一品', need: 80 },
    { name: '元嬰', sub: '元嬰出竅', need: 120 },
    { name: '化神', sub: '神念通天', need: 240 },
    { name: '煉虛', sub: '虛空悟道', need: 480 },
    { name: '合體', sub: '天地合一', need: 840 },
    { name: '渡劫', sub: '雷劫問道', need: 1320 },
    { name: '半仙', sub: '仙門在望', need: 1920 },
    { name: '真仙', sub: '榜上仙位', need: 1920 }
];
// Share the same realm thresholds with stamina-branch cultivation feedback.
window.QASoloRealms = REALMS;

function getRankName(level, uid = auth.currentUser?.uid, score = currentUserData?.stats?.totalScore) {
    const idx = Number.isFinite(Number(score)) ? calculateRankFromScore(Number(score), uid)
        : window.limitImmortalRank(Math.min(level || 0, REALMS.length - 1), score, REALMS, uid);
    const r = window.QAVoidRetraining?.display(score,REALMS[idx]) || REALMS[idx];
    return `${r.name} ${r.sub}`;
}

// 僅在 HTML 顯示場合附加境界紋章；AI 題目難度與資料欄位仍保留純文字境界。
function getRankMarkup(level, uid = auth.currentUser?.uid, score = currentUserData?.stats?.totalScore) {
    const idx = Number.isFinite(Number(score)) ? calculateRankFromScore(Number(score), uid)
        : window.limitImmortalRank(Math.min(level || 0, REALMS.length - 1), score, REALMS, uid);
    const realm = window.QAVoidRetraining?.display(score,REALMS[idx] || REALMS[0]) || REALMS[idx] || REALMS[0];
    return `${window.getRealmIconMarkup?.(realm.baseName || realm.name, '', uid) || ''} ${realm.name} ${realm.sub}`;
}

function calculateRankFromScore(totalScore, uid = auth.currentUser?.uid) {
    let rank = 0;
    for (let i = REALMS.length - 1; i >= 0; i--) {
        if (totalScore >= REALMS[i].need) {
            rank = i;
            break;
        }
    }
    return window.limitImmortalRank(rank, totalScore, REALMS, uid);
}

// Linking a provider preserves the UID; Firebase onAuthStateChanged may not
// fire again, and the currentUser anonymous flag may lag until token refresh.
// This is UI-only identity state, never used to authorize protected actions.
let linkedGoogleIdentity = null;
// Only this live guest session can seed a missing destination player document.
// Existing player documents always win; never carry account data via localStorage.
let pendingGuestProgress = null;
function initialPlayerData(user, friendCode) {
    const trial = !user.isAnonymous && pendingGuestProgress?.uid !== user.uid ? pendingGuestProgress?.data : null;
    const data = {
        uid: user.uid, displayName: user.displayName || '匿名修士', email: user.email || '',
        photoURL: user.photoURL || '',
        profile: { educationLevel: '', strongSubjects: '', weakSubjects: '', ...trial?.profile },
        inventory: [], equipped: { frame: '', avatar: '' },
        artifactSystem: { inventory: {}, equipped: {}, buffs: {} },
        stats: { rankLevel: 0, currentStars: 0, totalScore: 0, gold: 0,
            currentStreak: 0, bestStreak: 0, totalCorrect: 0, totalAnswered: 0, ...trial?.stats },
        friends: [], friendCode, isAdmin: false,
        ...(trial?.gameSettings ? { gameSettings: trial.gameSettings } : {})
    };
    data.stats.rankLevel = calculateRankFromScore(data.stats.totalScore, user.uid);
    return data;
}
// Firebase can briefly retain a stale anonymous flag after a successful Google
// link. Do not delete an already bound identity as an unbound guest.
window.isUnboundGuestAccount = user => Boolean(user?.isAnonymous &&
    linkedGoogleIdentity?.uid !== user.uid &&
    !user.providerData?.some(provider => provider?.providerId && provider.providerId !== 'anonymous'));
function syncAccountBindingUI(user = auth.currentUser) {
    const linked = !!user && (user.isAnonymous === false || linkedGoogleIdentity?.uid === user.uid);
    const bindingButton = document.getElementById('btn-bind-guest');
    bindingButton?.classList.toggle('hidden', !user || linked);
    const email = document.getElementById('settings-email');
    if (email) email.textContent = !user ? '' : linked
        ? (user.email || linkedGoogleIdentity?.email || currentUserData?.email || '已綁定 Google 帳號')
        : '免註冊修行 · 尚未綁定帳號';
}

// Popup/anonymous sign-in can resolve for an already-authenticated UID without
// a second onAuthStateChanged notification. Restore navigation from the current
// verified player session instead of asking the player to reload the page.
async function finishAuthenticatedEntry(person, { arrivalHandled = false } = {}) {
    if (!person?.uid || auth.currentUser?.uid !== person.uid) return false;
    window.handleFirstVisitAuthPending?.(person);
    // Fresh sign-ins still run the full auth observer: no gameplay before
    // migration, feature validation, and the actual account record are ready.
    if (currentUserData?.uid !== person.uid ||
        !window.__xiuxianMigrationApproved ||
        !window.__xiuxianFeaturesReady ||
        document.getElementById('game-startup-gate')) return false;

    const handled = arrivalHandled
        ? window.isFirstVisitActive?.() === true
        : await window.handleFirstVisitReady?.(person, currentUserData, false) === true;
    if (auth.currentUser?.uid !== person.uid) return false;

    document.getElementById('login-screen')?.classList.add('hidden');
    if (!handled) {
        if (!document.querySelector('.page-section.active-page')) {
            window.switchToPage?.('page-home');
        }
        document.getElementById('bottom-nav')?.classList.remove('hidden');
    }
    return true;
}

// 綁定全域函式
window.startFirstVisitGuest = async () => {
    const result = await signInAnonymously(auth);
    await finishAuthenticatedEntry(result.user);
    return result;
};
window.googleLogin = async (options = {}) => {
    const guest = auth.currentUser;
    if (guest?.isAnonymous && linkedGoogleIdentity?.uid !== guest.uid && currentUserData?.uid === guest.uid) {
        pendingGuestProgress = { uid: guest.uid, data: window.QingyunFirstVisitRules.guestProgress(currentUserData) };
    }
    try {
        if (guest?.isAnonymous) {
            let result;
            try {
                // Linking preserves the anonymous UID, answer, scope, and rewards.
                result = await linkWithPopup(guest, provider);
            } catch (error) {
                if (!['auth/credential-already-in-use', 'auth/email-already-in-use'].includes(error?.code)) throw error;
                const credential = GoogleAuthProvider.credentialFromError(error);
                if (!credential) throw error;
                // Auth identities may exist without a game character. Only a missing
                // player document can inherit this guest's saved scope and progress.
                const existing = await signInWithCredential(auth, credential);
                linkedGoogleIdentity = null;
                syncAccountBindingUI(existing.user);
                await finishAuthenticatedEntry(existing.user);
                return existing;
            }
            const person = result.user;
            pendingGuestProgress = null; // Same-UID binding already retains the saved player document.
            // Identity is now linked even if auth.currentUser still reports
            // isAnonymous for this same UID until Firebase refreshes its state.
            linkedGoogleIdentity = { uid: person.uid, email: person.email || '' };
            syncAccountBindingUI(person);
            const identity = { email: person.email || '', photoURL: person.photoURL || '' };
            if (!currentUserData?.displayName || currentUserData.displayName === '匿名修士') identity.displayName = person.displayName || '青雲修士';
            try { await updateDoc(doc(db, 'users', person.uid), identity); }
            catch (error) {
                // Authentication succeeded; a transient profile sync failure must
                // not leave the UI falsely claiming the Google link failed.
                console.warn('[Account link] Profile identity sync deferred', error);
            }
            if (auth.currentUser?.uid !== person.uid) return result;
            if (currentUserData) Object.assign(currentUserData, identity);
            await updateSettingsInputs();
            syncAccountBindingUI(person);
            if (auth.currentUser?.uid !== person.uid) return result;
            await window.handleFirstVisitReady?.(person, currentUserData, false);
            await finishAuthenticatedEntry(person, { arrivalHandled: true });
            return result;
        }
        const result = await signInWithPopup(auth, provider);
        linkedGoogleIdentity = null;
        syncAccountBindingUI(result.user);
        // Also handle the same-account popup path when Firebase does not
        // emit another auth-state notification (including the welcome screen).
        await finishAuthenticatedEntry(result.user);
        return result;
    } catch (error) {
        if (options?.fromTitle) throw error;
        if (!window.isFirstVisitActive?.() && !document.getElementById('first-visit-layer')) {
            alert('登入未完成，請再試一次。');
            return null;
        }
        throw error;
    }
};
window.completeFirstVisitSetup = async (gender = '', name = '') => {
    const person = auth.currentUser;
    if (!person || person.isAnonymous) throw new Error('請先綁定或登入帳號。');
    if (!String(name || '').trim()) throw new Error('請先輸入你的道號。');
    if (!['male', 'female'].includes(gender)) throw new Error('請重新選擇角色。');
    await window.updatePlayerDisplayName(name);
    const patch = { arrivalOnboardingV1: { version: 1, completed: true, completedAtMs: Date.now() } };
    if (gender) patch['storyProgressV1.gender'] = gender;
    await updateDoc(doc(db, 'users', person.uid), patch);
    if (auth.currentUser?.uid !== person.uid) throw new Error('帳號已更換，請重新整理。');
    currentUserData.arrivalOnboardingV1 = patch.arrivalOnboardingV1;
    if (gender) currentUserData.storyProgressV1 = { ...currentUserData.storyProgressV1, gender };
    updateUIStats();
    window.dispatchEvent(new CustomEvent('xiuxian:quest-progress-updated'));
};
window.anonymousLogin = () => {
    const button = document.getElementById('btn-anonymous-login-fallback');
    if (button) button.disabled = true;
    signInAnonymously(auth).catch((error) => {
        if (button) button.disabled = false;
        window.showToast?.('匿名登入失敗：' + (error?.code || '請稍後重試'));
        console.error('[Anonymous login]', error);
    });
};
if (new URLSearchParams(location.search).get('qa') === '1') {
    document.getElementById('btn-anonymous-login-fallback')?.classList.remove('hidden');
}
window.logout = (options = {}) => { 
    localStorage.removeItem('currentQuiz');
    if (inviteUnsub) inviteUnsub(); // 登出時取消監聽
    if (systemUnsub) systemUnsub(); 
    if (chatUnsub) chatUnsub();
    return signOut(auth).then(() => { if (!options?.stayOnTitle) location.reload(); }); 
};

// ==========================================
// 🚪 遊戲啟動閘門：登入後等所有功能腳本載入完成才進遊戲
// ==========================================
const GAME_STARTUP_TIPS = [
    '設定可以調整出題範圍與個人資料；題目難度依學習足跡調整。',
    '洞天首次完整通關可獲得靈石，題數越多，獎勵也越高。',
    '修煉頁的背包可以查看持有法寶與煉器素材。',
    '築基之後會逐步開啟更多修煉與鬥法內容。',
    '遇見其他修士的洞天時，進入前可先查看主人、科目與題數。',
    '煉器任務開始後，即使離開煉器頁面，等待進度仍會保留。'
];
const GAME_TITLE_VERSION = new URL(import.meta.url).searchParams.get('v');

let gameTitleEntry = null;
let welcomeTitleScreen = window.QAInitialTitle || null;
delete window.QAInitialTitle;
window.getGameEntryMusicPhase = () => gameTitleEntry?.musicPhase ?? (welcomeTitleScreen ? 'title' : 'idle');

function isCurrentGameEntry(entry) {
    return gameTitleEntry === entry && auth.currentUser?.uid === entry.uid;
}

function removeGameTitle(entry) {
    entry?.screen?.destroy();
    if (entry) entry.screen = null;
}

function setGameEntryMusicPhase(entry, phase) {
    if (!entry) return;
    entry.musicPhase = phase;
    window.QAGameAudio?.setMusicPhase?.(phase);
}

function ensureWelcomeTitleScreen() {
    // The index title can finish mounting after the optional introduction.
    if (!welcomeTitleScreen && window.QAInitialTitle) {
        welcomeTitleScreen = window.QAInitialTitle;
        delete window.QAInitialTitle;
    }
    if (!welcomeTitleScreen) welcomeTitleScreen = mountUnifiedTitleScreen(GAME_TITLE_VERSION);
    window.QAGameAudio?.setMusicPhase?.('title');
    return welcomeTitleScreen;
}

function revealGameStartupGate(entry) {
    if (entry.loaderHandoff) return entry.loaderHandoff;
    const screen = entry.screen;
    const gate = document.getElementById('game-startup-gate');
    if (gate) gate.style.display = 'block';
    if (!gate || !screen?.fadeToLoader) {
        removeGameTitle(entry);
        return;
    }
    // Paint the loader underneath the title, then dissolve the title into it.
    entry.loaderHandoff = screen.fadeToLoader().then(() => {
        if (isCurrentGameEntry(entry) && entry.screen === screen) removeGameTitle(entry);
    });
    return entry.loaderHandoff;
}

window.QATitleEntryActions = {
    login: () => window.googleLogin({ fromTitle: true }),
    guest: () => window.startFirstVisitGuest(),
    signOut: () => window.logout({ stayOnTitle: true }),
    announcement: async () => {
        if (!auth.currentUser || !window.__xiuxianMigrationApproved || !window.QALaunchCelebration) throw new Error('公告服務尚未就緒');
        return window.QALaunchCelebration.getAnnouncement();
    },
    entering: () => {
        const entry = gameTitleEntry;
        if (entry && isCurrentGameEntry(entry)) setGameEntryMusicPhase(entry, 'loading');
    },
    enter: async () => {
        const entry = gameTitleEntry;
        if (!entry || !isCurrentGameEntry(entry) || entry.requested) return;
        entry.requested = true;
        if (!entry.ready) await revealGameStartupGate(entry);
        if (isCurrentGameEntry(entry)) entry.resolve(true);
    }
};

function beginGameTitleEntry(user) {
    const previous = gameTitleEntry;
    const screen = previous?.screen || ensureWelcomeTitleScreen();
    if (previous) previous.screen = null;
    previous?.resolve(false);
    welcomeTitleScreen = null;
    hideGameStartupGate();
    const entry = { uid: user.uid, ready: false, screen };
    entry.permission = new Promise(resolve => { entry.resolve = resolve; });
    gameTitleEntry = entry;
    setGameEntryMusicPhase(entry, 'title');
    screen.setAuthState(user);
    return entry;
}

function showSignedOutTitle() {
    const previous = gameTitleEntry;
    if (previous?.screen) {
        welcomeTitleScreen = previous.screen;
        previous.screen = null;
    }
    previous?.resolve(false);
    gameTitleEntry = null;
    ensureWelcomeTitleScreen().setAuthState(null);
    document.getElementById('login-screen')?.classList.add('hidden');
}

function ensureGameStartupGateStyle() {
    if (document.getElementById('game-startup-gate-style')) return;
    const style = document.createElement('style');
    style.id = 'game-startup-gate-style';
    style.textContent = `
        #game-startup-gate{
            position:fixed;inset:0;z-index:30000;width:100vw;height:100dvh;
            overflow:hidden;background:#050505;color:#f3e5bf;
            font-family:var(--xq-serif,'Noto Sans TC',sans-serif)
        }
        #game-startup-gate .game-startup-visual{
            position:absolute;inset:0;overflow:hidden;
            background:#070704 var(--xq-loading-art) center/cover no-repeat
        }
        #game-startup-gate .game-startup-visual picture{display:block;width:100%;height:100%}
        #game-startup-gate .game-startup-visual img{
            width:100%;height:100%;display:block;object-fit:cover;object-position:center 56%;
            visibility:hidden
        }
        #game-startup-gate .game-startup-veil{
            position:absolute;inset:0;
            background:
                linear-gradient(180deg,rgba(3,4,3,.24) 0%,rgba(3,4,3,.18) 28%,rgba(3,4,3,.58) 66%,rgba(3,4,3,.94) 100%),
                radial-gradient(circle at 50% 42%,rgba(222,184,94,.08),transparent 36%),
                linear-gradient(90deg,rgba(0,0,0,.46),transparent 34%,transparent 66%,rgba(0,0,0,.46))
        }
        #game-startup-gate .game-startup-content{
            position:relative;z-index:2;width:min(920px,calc(100vw - 36px));height:100%;
            margin:0 auto;padding:clamp(28px,6vh,72px) 0 clamp(30px,7vh,78px);
            box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end
        }
        #game-startup-gate .game-startup-brand{
            margin-bottom:auto;display:flex;align-items:center;gap:9px;
            color:rgba(238,214,155,.82);font-size:10px;font-weight:900;letter-spacing:.24em;text-transform:uppercase
        }
        #game-startup-gate .game-startup-brand:before{
            content:'';width:30px;height:1px;background:linear-gradient(90deg,#d8b15d,transparent)
        }
        #game-startup-gate .game-startup-copy{width:100%;max-width:760px;margin-left:auto;margin-right:auto;text-shadow:0 4px 24px rgba(0,0,0,.82)}
        #game-startup-gate .game-startup-kicker{
            color:#d9b96d;font-size:9px;font-weight:900;letter-spacing:.32em
        }
        #game-startup-gate h1{
            margin:7px 0 5px;color:#f5e8c8;font:900 clamp(28px,5vw,54px)/1.06 var(--xq-serif,'Noto Sans TC',sans-serif);
            letter-spacing:.06em
        }
        #game-startup-gate-text{
            margin:0;color:#b7a783;font-size:clamp(10px,1.2vw,13px);line-height:1.75
        }
        #game-startup-gate .game-startup-progress-wrap{width:min(720px,100%);margin:clamp(20px,3.2vh,34px) auto 0}
        #game-startup-gate .game-startup-tip-row{
            min-height:22px;margin-bottom:8px;display:flex;align-items:flex-end;justify-content:space-between;gap:16px
        }
        #game-startup-gate-tip{
            color:#d2c09a;font-size:clamp(9px,1.1vw,12px);line-height:1.55;
            transition:opacity .18s ease,transform .18s ease
        }
        #game-startup-gate-percent{
            flex:0 0 auto;color:#ecd48f;font-size:13px;font-weight:900;font-variant-numeric:tabular-nums
        }
        #game-startup-gate .game-startup-track{
            position:relative;height:9px;border:1px solid rgba(229,197,111,.22);border-radius:999px;
            overflow:hidden;background:rgba(4,4,3,.62);box-shadow:inset 0 0 18px rgba(0,0,0,.72),0 0 0 1px rgba(0,0,0,.18)
        }
        #game-startup-gate-progress{
            position:absolute;inset:0 auto 0 0;width:0%;
            background:linear-gradient(90deg,#70511d 0%,#d7ad50 54%,#f4df9a 100%);
            box-shadow:0 0 22px rgba(220,177,83,.44);transition:width .28s cubic-bezier(.2,.75,.28,1)
        }
        #game-startup-gate-progress:after{
            content:'';position:absolute;right:-16px;top:50%;width:34px;height:18px;transform:translateY(-50%);
            background:radial-gradient(circle,rgba(255,237,180,.78),rgba(235,192,91,.22) 42%,transparent 70%);
            filter:blur(2px)
        }
        #game-startup-gate .game-startup-meta{
            margin-top:8px;display:flex;justify-content:space-between;gap:14px;color:#7f755f;font-size:8px;letter-spacing:.08em
        }
        #game-startup-gate-error{display:none;margin-top:18px}
        #game-startup-gate-error button{
            min-height:40px;padding:0 18px;border:1px solid rgba(216,177,93,.38);border-radius:11px;
            background:rgba(16,12,5,.72);color:#f0d99a;font-size:9px;font-weight:900;backdrop-filter:blur(8px)
        }
        #game-startup-gate.is-error #game-startup-gate-text{color:#fecaca}
        #game-startup-gate.is-error #game-startup-gate-progress{
            background:linear-gradient(90deg,#7f1d1d,#ef4444,#fca5a5);box-shadow:0 0 22px rgba(239,68,68,.34)
        }
        @media(max-width:640px){
            #game-startup-gate .game-startup-content{width:calc(100vw - 28px);padding-top:24px;padding-bottom:34px}
            #game-startup-gate .game-startup-visual img{object-position:58% center}
            #game-startup-gate .game-startup-tip-row{align-items:flex-start}
            #game-startup-gate-tip{max-width:78%}
        }
        @media(prefers-reduced-motion:reduce){
            #game-startup-gate-progress,#game-startup-gate-tip{transition:none}
        }

        #startup-cloud-curtain{
            position:fixed;inset:0;z-index:31000;width:100vw;height:100dvh;
            overflow:hidden;pointer-events:none;opacity:1;visibility:visible;
            contain:layout paint
        }
        #startup-cloud-curtain.is-covering-arrival{z-index:43000}
        #startup-cloud-curtain .startup-cloud-half{
            position:absolute;inset:0;width:100vw;height:100dvh;
            display:block;overflow:hidden;z-index:2;
            backface-visibility:hidden;transform-style:preserve-3d;
            will-change:transform;
            transition:transform 1120ms cubic-bezier(.16,.84,.22,1)
        }
        #startup-cloud-curtain .startup-cloud-half::before{
            content:'';position:absolute;inset:0;opacity:1;
            transition:opacity 180ms ease;
            background:
                radial-gradient(ellipse at 18% 17%,rgba(242,246,240,.98) 0 12%,rgba(209,220,211,.94) 28%,transparent 54%),
                radial-gradient(ellipse at 54% 8%,rgba(250,250,243,.98) 0 14%,rgba(214,222,211,.94) 31%,transparent 57%),
                radial-gradient(ellipse at 84% 26%,rgba(238,243,234,.97) 0 15%,rgba(198,211,202,.94) 34%,transparent 59%),
                radial-gradient(ellipse at 34% 48%,rgba(226,235,226,.99) 0 22%,rgba(185,202,193,.96) 44%,transparent 70%),
                radial-gradient(ellipse at 77% 58%,rgba(245,246,235,.98) 0 23%,rgba(194,208,197,.96) 45%,transparent 71%),
                radial-gradient(ellipse at 30% 82%,rgba(235,241,232,.98) 0 20%,rgba(184,201,191,.95) 43%,transparent 72%),
                radial-gradient(ellipse at 83% 90%,rgba(249,247,232,.98) 0 19%,rgba(199,210,194,.95) 41%,transparent 69%);
            filter:blur(2px)
        }
        #startup-cloud-curtain .startup-cloud-half.has-image::before{opacity:0}
        #startup-cloud-curtain .startup-cloud-image{
            position:absolute;inset:0;z-index:2;width:100vw;height:100dvh;display:block;
            object-fit:cover;object-position:center;
            opacity:0;transition:opacity 180ms ease;
            user-select:none;-webkit-user-drag:none;pointer-events:none;
            backface-visibility:hidden;
            filter:drop-shadow(0 0 18px rgba(226,238,230,.16))
        }
        #startup-cloud-curtain .startup-cloud-half.has-image .startup-cloud-image{opacity:1}
        #startup-cloud-curtain .startup-cloud-left{
            transform:translate3d(-102vw,0,0)
        }
        #startup-cloud-curtain .startup-cloud-right{
            transform:translate3d(102vw,0,0)
        }
        #startup-cloud-curtain .startup-cloud-mist{
            position:absolute;inset:0;z-index:1;opacity:0;
            background:
                radial-gradient(ellipse at 50% 48%,rgba(248,250,244,.99) 0%,rgba(218,229,220,.98) 45%,rgba(175,193,184,.97) 100%);
            backdrop-filter:blur(2px);
            transition:opacity 760ms cubic-bezier(.2,.72,.24,1);
            will-change:opacity
        }
        #startup-cloud-curtain.is-closing .startup-cloud-left,
        #startup-cloud-curtain.is-closed .startup-cloud-left{
            transform:translate3d(0,0,0)
        }
        #startup-cloud-curtain.is-closing .startup-cloud-right,
        #startup-cloud-curtain.is-closed .startup-cloud-right{
            transform:translate3d(0,0,0)
        }
        #startup-cloud-curtain.is-closing .startup-cloud-mist,
        #startup-cloud-curtain.is-closed .startup-cloud-mist{opacity:.96}
        #startup-cloud-curtain.is-opening .startup-cloud-half{
            transition-duration:1260ms;
            transition-timing-function:cubic-bezier(.18,.72,.14,1)
        }
        #startup-cloud-curtain.is-opening .startup-cloud-left{
            transform:translate3d(-104vw,0,0)
        }
        #startup-cloud-curtain.is-opening .startup-cloud-right{
            transform:translate3d(104vw,0,0)
        }
        #startup-cloud-curtain.is-opening .startup-cloud-mist{
            opacity:0;transition-duration:920ms
        }
        @media(prefers-reduced-motion:reduce){
            #startup-cloud-curtain .startup-cloud-half,
            #startup-cloud-curtain .startup-cloud-mist{transition-duration:1ms!important}
        }
    `;
    document.head.appendChild(style);
}

function gameStartupTip(loaded = 0, total = 0) {
    if (!GAME_STARTUP_TIPS.length) return '';
    if (!total) return GAME_STARTUP_TIPS[0];
    const ratio = Math.max(0, Math.min(1, Number(loaded) / Math.max(1, Number(total))));
    const index = Math.min(GAME_STARTUP_TIPS.length - 1, Math.floor(ratio * GAME_STARTUP_TIPS.length));
    return GAME_STARTUP_TIPS[index];
}

function updateGameStartupProgress(loaded = 0, total = 0) {
    const gate = ensureGameStartupGate();
    const safeTotal = Math.max(0, Number(total) || 0);
    const safeLoaded = safeTotal ? Math.max(0, Math.min(Number(loaded) || 0, safeTotal)) : 0;
    const percent = safeTotal ? Math.round((safeLoaded / safeTotal) * 100) : 0;
    const fill = gate.querySelector('#game-startup-gate-progress');
    const percentText = gate.querySelector('#game-startup-gate-percent');
    const count = gate.querySelector('#game-startup-gate-count');
    const tip = gate.querySelector('#game-startup-gate-tip');
    if (fill) fill.style.width = `${percent}%`;
    if (percentText) percentText.textContent = `${percent}%`;
    if (count) count.textContent = safeTotal ? `${safeLoaded} / ${safeTotal} 個功能` : '準備載入';
    if (tip) tip.textContent = `修行小提示：${gameStartupTip(safeLoaded, safeTotal)}`;
    gate.dataset.loaded = String(safeLoaded);
    gate.dataset.total = String(safeTotal);
}

function ensureGameStartupGate() {
    let gate = document.getElementById('game-startup-gate');
    if (gate) return gate;
    ensureGameStartupGateStyle();
    void preloadStartupCloudImages();
    gate = document.createElement('div');
    gate.id = 'game-startup-gate';
    gate.setAttribute('role', 'status');
    gate.setAttribute('aria-live', 'polite');
    gate.innerHTML = `
        <div class="game-startup-visual" aria-hidden="true">
            <!-- Decode the selected plate; the native background paints it. -->
            <picture>
                <source media="(orientation: portrait)" srcset="assets/scenes/loading-portrait-ai.webp">
                <img src="assets/scenes/loading-landscape-ai.webp" width="1672" height="941" alt="" decoding="async" fetchpriority="high">
            </picture>
            <div class="game-startup-veil"></div>
        </div>
        <div class="game-startup-content">
            <div class="game-startup-brand">青雲問道 · 仙途修行</div>
            <div class="game-startup-copy">
                <div class="game-startup-kicker">一念入道 · 萬法將啟</div>
                <h1>宗門載入中</h1>
                <p id="game-startup-gate-text">正在準備玩家資料…</p>
                <div class="game-startup-progress-wrap">
                    <div class="game-startup-tip-row">
                        <span id="game-startup-gate-tip">修行小提示：${GAME_STARTUP_TIPS[0]}</span>
                        <span id="game-startup-gate-percent">0%</span>
                    </div>
                    <div class="game-startup-track" aria-label="載入進度">
                        <i id="game-startup-gate-progress"></i>
                    </div>
                    <div class="game-startup-meta">
                        <span id="game-startup-gate-count">準備載入</span>
                        <span>正在喚醒宗門諸般法門</span>
                    </div>
                </div>
                <div id="game-startup-gate-error">
                    <button type="button" onclick="location.reload()"><i class="fa-solid fa-rotate-right"></i> 重新整理</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(gate);
    updateGameStartupProgress(0, 0);
    return gate;
}

function showGameStartupGate(message = '正在載入全部功能腳本…') {
    const gate = ensureGameStartupGate();
    gate.style.display = gameTitleEntry?.screen && !gameTitleEntry.loaderHandoff ? 'none' : 'block';
    gate.classList.remove('is-error');
    const text = gate.querySelector('#game-startup-gate-text');
    if (text) text.textContent = message;
    const error = gate.querySelector('#game-startup-gate-error');
    if (error) error.style.display = 'none';
    document.getElementById('login-screen')?.classList.add('hidden');
    document.getElementById('bottom-nav')?.classList.add('hidden');
}

function showGameStartupFailure(message) {
    window.reportXiuxianBug?.('Startup gate', message || '功能腳本載入失敗');
    const gate = ensureGameStartupGate();
    gameTitleEntry?.screen?.setStatus('資料準備未完成，點擊踏入青雲查看重試指引。');
    gate.classList.add('is-error');
    const text = gate.querySelector('#game-startup-gate-text');
    // 一般玩家僅得到安全的重試指引，不顯示失敗模組與例外細節。
    if (text) text.textContent = String(message || '遊戲尚未準備完成，請重新整理後再試。').slice(0, 160);
    const tip = gate.querySelector('#game-startup-gate-tip');
    if (tip) tip.textContent = '請確認網路連線，然後重新整理遊戲。';
    const error = gate.querySelector('#game-startup-gate-error');
    if (error) error.style.display = 'block';
}

function hideGameStartupGate() {
    document.getElementById('game-startup-gate')?.remove();
}

const STARTUP_CLOUD_ASSETS = Object.freeze([
    'assets/cloud-left.png',
    'assets/cloud-right.png'
]);
let startupCloudPreloadPromise = null;

function waitStartupTransition(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function preloadStartupCloudImages() {
    if (startupCloudPreloadPromise) return startupCloudPreloadPromise;

    startupCloudPreloadPromise = Promise.race([
        Promise.all(STARTUP_CLOUD_ASSETS.map(src => new Promise(resolve => {
            const image = new Image();
            image.decoding = 'async';
            image.loading = 'eager';
            try { image.fetchPriority = 'high'; } catch (_) {}

            let settled = false;
            const finish = async (ok) => {
                if (settled) return;
                settled = true;
                if (ok && typeof image.decode === 'function') {
                    try { await image.decode(); } catch (_) {}
                }
                resolve({ src, ok, width: image.naturalWidth || 0, height: image.naturalHeight || 0 });
            };

            image.addEventListener('load', () => void finish(true), { once: true });
            image.addEventListener('error', () => void finish(false), { once: true });
            image.src = src;

            if (image.complete) void finish(image.naturalWidth > 0);
        }))),
        waitStartupTransition(3600).then(() => STARTUP_CLOUD_ASSETS.map(src => ({ src, ok: false, timedOut: true })))
    ]).then(results => {
        window.__startupCloudPreload = results;
        return results;
    });

    return startupCloudPreloadPromise;
}

function waitForStartupCloudTransform(curtain, timeout = 1700) {
    const halves = [...curtain.querySelectorAll('.startup-cloud-half')];
    if (!halves.length) return Promise.resolve();

    return Promise.all(halves.map(half => new Promise(resolve => {
        let settled = false;
        const done = (forceEnd = false) => {
            if (settled) return;
            settled = true;
            // A missing transitionend must still leave this bank at its final
            // pose before navigation proceeds (for example after tab sleep).
            if (forceEnd) {
                const previous = half.style.transition;
                half.style.transition = 'none';
                half.getBoundingClientRect();
                half.style.transition = previous;
            }
            half.removeEventListener('transitionend', onEnd);
            clearTimeout(timer);
            resolve();
        };
        const onEnd = event => {
            if (event.target === half && event.propertyName === 'transform') done();
        };
        const timer = setTimeout(() => done(true), timeout);
        half.addEventListener('transitionend', onEnd);
    })));
}

function nextStartupFrame() {
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function ensureStartupCloudCurtain() {
    let curtain = document.getElementById('startup-cloud-curtain');
    if (curtain) return curtain;
    ensureGameStartupGateStyle();
    curtain = document.createElement('div');
    curtain.id = 'startup-cloud-curtain';
    curtain.setAttribute('aria-hidden', 'true');
    curtain.innerHTML = `
        <div class="startup-cloud-half startup-cloud-left" data-cloud-side="left">
            <img class="startup-cloud-image" src="assets/cloud-left.png" alt="" decoding="async" draggable="false">
        </div>
        <div class="startup-cloud-half startup-cloud-right" data-cloud-side="right">
            <img class="startup-cloud-image" src="assets/cloud-right.png" alt="" decoding="async" draggable="false">
        </div>
        <div class="startup-cloud-mist"></div>
    `;

    // 真實透明 PNG 載入成功後覆蓋 CSS 備援雲；素材不存在時仍保留原本雲幕，不會顯示破圖。
    curtain.querySelectorAll('.startup-cloud-image').forEach((image) => {
        const container = image.closest('.startup-cloud-half');
        const markLoaded = () => container?.classList.add('has-image');
        const markMissing = () => {
            container?.classList.remove('has-image');
            image.style.display = 'none';
        };
        image.addEventListener('load', markLoaded, { once: true });
        image.addEventListener('error', markMissing, { once: true });
        if (image.complete) {
            if (image.naturalWidth > 0) markLoaded();
            else markMissing();
        }
    });

    document.body.appendChild(curtain);
    return curtain;
}

let startupCloudTransitionPromise = Promise.resolve();

function playStartupCloudCurtain(onClosed, { isCurrent = () => true, blockInput = false, holdMs = 180, coverArrival = false, titleAudio = false } = {}) {
    // Startup and subsequent navigation share one curtain and one motion.
    // Queue requests so an opening curtain cannot be reset by another caller.
    const transition = startupCloudTransitionPromise.then(async () => {
        await preloadStartupCloudImages();
        if (!isCurrent()) return false;
        const curtain = ensureStartupCloudCurtain();
        const audio = globalThis.QAGameAudio;
        if(titleAudio && audio?.playTitleCloud)audio.playTitleCloud();
        else audio?.transition();
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
        try {
            if (blockInput) {
                curtain.style.pointerEvents = 'auto';
                document.body.classList.add('training-cloud-navigating');
            }
            curtain.className = coverArrival ? 'is-covering-arrival' : '';
            await nextStartupFrame();
            curtain.classList.add('is-closing');
            if (reducedMotion) await waitStartupTransition(20);
            else await waitForStartupCloudTransform(curtain, 1650);

            // Both full-screen banks have arrived at the exact same inset:0
            // pose. Paint it before changing anything behind the cloud wall.
            curtain.classList.add('is-closed');
            curtain.classList.remove('is-closing');
            curtain.style.backgroundColor = '#d9e3dc';
            await nextStartupFrame();
            if (!isCurrent()) return false;
            await onClosed();
            await nextStartupFrame();
            if (!reducedMotion && holdMs > 0) await waitStartupTransition(holdMs);

            curtain.style.removeProperty('background-color');
            curtain.classList.remove('is-closed');
            curtain.classList.add('is-opening');
            if (reducedMotion) await waitStartupTransition(25);
            else await waitForStartupCloudTransform(curtain, 1800);
            return true;
        } finally {
            if(titleAudio)audio?.stopTitleCloud?.(.18);
            curtain.remove();
            if (blockInput) document.body.classList.remove('training-cloud-navigating');
        }
    });
    startupCloudTransitionPromise = transition.catch(() => {});
    return transition;
}

window.playStartupCloudCurtain = playStartupCloudCurtain;

async function enterHomeWithStartupCloudCurtain() {
    const entry = gameTitleEntry;
    // The early head preloader has a bounded deadline. The normal startup
    // curtain covers first-screen decoding without blocking login indefinitely.
    await window.QAHomeEntryArt?.ready;
    // Warm while the clouds close, then finish the actual DOM first frame
    // behind the opaque curtain. A failed image must never trap the player.
    const prepare=Promise.resolve().then(()=>window.QAPrepareHomeScene?.()).catch(()=>{});
    const entered = await playStartupCloudCurtain(async () => {
        let timer;
        try{await Promise.race([prepare,new Promise(resolve=>{timer=setTimeout(resolve,2000);})]);}
        finally{clearTimeout(timer);}
        if(!isCurrentGameEntry(entry))return;
        removeGameTitle(entry);
        document.getElementById('bottom-nav')?.classList.remove('hidden');
        switchToPage('page-home');
        hideGameStartupGate();
    }, { isCurrent: () => isCurrentGameEntry(entry), titleAudio:true });
    if (entered && isCurrentGameEntry(entry)) {
        window.dispatchEvent(new CustomEvent('xiuxian:startup-cloud-transition-completed'));
    }
}

async function waitForVerifiedPlayerMigration(user) {
    if (dataBackend === 'd1') return; // One identity, all game data already verified before cutover.
    // Already-provisioned players are resolved by one trusted marker in A.
    // Only first-time / schema-upgrade players enter migration polling and BD/C profile checks.
    const token = await user.getIdToken();
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

    const ensurePlayerProvision = async () => {
        const synced = await fetch('/api/game-startup-player', {
            method: 'POST', cache: 'no-store', headers, body: '{}'
        });
        const record = await synced.json().catch(() => ({}));
        if (synced.ok && record.ready === true && record.uid === user.uid &&
            record.profiles?.BD && record.profiles?.C) {
            return { ready: true, record };
        }
        if (synced.status === 503 && record.code === 'MIGRATION_NOT_READY') {
            return { ready: false, migrationPending: true, record };
        }
        throw new Error(record.message || '跨專案玩家資料尚未建立完成。');
    };

    if (auth.currentUser?.uid !== user.uid) throw new Error('登入帳號已更換，請重新進入遊戲。');

    // Fast path: a player that has been verified before never polls migration
    // and never rechecks the BD/C playerProfiles.
    showGameStartupGate('正在連線 BD、C 玩家資料…');
    let provision = await ensurePlayerProvision();
    if (provision.ready) {
        await ensureSecondaryFirebaseAuth('BD');
        await ensureSecondaryFirebaseAuth('C');
        if (auth.currentUser?.uid !== user.uid) throw new Error('登入帳號已更換，請重新進入遊戲。');
        return;
    }

    // First-time players only: wait for the one global migration, then provision once.
    for (;;) {
        if (auth.currentUser?.uid !== user.uid) throw new Error('登入帳號已更換，請重新進入遊戲。');
        const response = await fetch('/api/game-startup-migration', {
            method: 'POST', cache: 'no-store', headers, body: '{}'
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || '無法確認洞天資料搬移狀態，請重新整理後重試。');
        if (payload.status === 'legacy' && payload.ready === true) return;
        if (payload.status === 'ready' && payload.ready === true) {
            showGameStartupGate('首次建立你的 BD、C 玩家資料…');
            provision = await ensurePlayerProvision();
            if (!provision.ready) {
                throw new Error(provision.record?.message || '跨專案玩家資料尚未建立完成。');
            }
            await ensureSecondaryFirebaseAuth('BD');
            await ensureSecondaryFirebaseAuth('C');
            if (auth.currentUser?.uid !== user.uid) throw new Error('登入帳號已更換，請重新進入遊戲。');
            return;
        }
        if (payload.status !== 'running' && payload.status !== 'pending') {
            throw new Error(payload.message || '資料尚未準備完成，請聯絡管理員。');
        }
        showGameStartupGate(payload.message || '正在核對洞天資料…');
        // The backend owns a single migration lease; each first-time visitor only polls.
        await new Promise(resolve => setTimeout(resolve, 6000));
    }
}

async function waitForAllGameScripts() {
    const deadline = Date.now() + 15000;
    while (typeof window.waitForXiuxianFeatures !== 'function') {
        if (Date.now() > deadline) throw new Error('啟動器尚未就緒');
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    let timer;
    try {
        return await Promise.race([
            window.waitForXiuxianFeatures(),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('功能腳本載入逾時')), 90000);
            })
        ]);
    } finally {
        clearTimeout(timer);
    }
}

window.addEventListener('xiuxian:feature-load-progress', (event) => {
    const detail = event.detail || {};
    if (!detail.total || !document.getElementById('game-startup-gate')) return;
    const loaded = Math.min(Number(detail.loaded) || 0, Number(detail.total) || 0);
    const text = document.getElementById('game-startup-gate-text');
    if (text) text.textContent = loaded >= detail.total
        ? '諸般法門已就緒，正在進入宗門…'
        : '正在載入修仙功能模組…';
    updateGameStartupProgress(loaded, detail.total);
});

window.addEventListener('xiuxian:startup-resource-progress', (event) => {
    const detail = event.detail || {};
    const text = document.getElementById('game-startup-gate-text');
    if (!text) return;
    if (detail.phase === 'catalogs') {
        text.textContent = detail.loaded >= detail.total
            ? '法寶、材料與煉器配方已整理完成…'
            : '正在整理法寶、材料與煉器配方…';
        return;
    }
    if (detail.phase === 'images') {
        const loaded = Math.max(0, Number(detail.loaded) || 0);
        const total = Math.max(0, Number(detail.total) || 0);
        text.textContent = total
            ? `正在預載金丹圖片與修煉資源… ${loaded} / ${total}`
            : '正在預載金丹圖片與修煉資源…';
        return;
    }
    if (detail.phase === 'ready') {
        text.textContent = '金丹圖片、材料與修煉資源已就緒…';
    }
});

// ==========================================
// 🔐 登入狀態監聽 (核心邏輯)
// ==========================================
let immortalBoardUnsub = null;
let immortalBoardGroup = null;
function subscribeOwnImmortalBoard() {
    const group = window.getLeaderboardEducationGroup?.(currentUserData?.profile?.educationLevel);
    if (group === immortalBoardGroup && immortalBoardUnsub) return;
    immortalBoardUnsub?.();
    immortalBoardUnsub = null;
    immortalBoardGroup = group || null;
    window.setTrueImmortalBoard([], false);
    if (!auth.currentUser || !group) return;
    const uid = auth.currentUser.uid;
    // Only subscribe to the player's configured cohort, never the other school board.
    immortalBoardUnsub = onSnapshot(
        query(collection(db, 'worldImmortals'), where('cohort', '==', group)),
        snapshot => {
            if (auth.currentUser?.uid !== uid ||
                window.getLeaderboardEducationGroup?.(currentUserData?.profile?.educationLevel) !== group) return;
            window.setTrueImmortalBoard(snapshot.docs.map(item => ({ ...item.data(), id: item.id })));
        }, error => {
            window.setTrueImmortalBoard([], false);
            console.warn('仙位資格讀取失敗', error);
        }
    );
}
window.addEventListener('xiuxian:user-data-ready', subscribeOwnImmortalBoard);
window.addEventListener('xiuxian:quest-progress-updated', () => {
    const group = window.getLeaderboardEducationGroup?.(currentUserData?.profile?.educationLevel);
    if (group !== immortalBoardGroup) subscribeOwnImmortalBoard();
});
window.addEventListener('xiuxian:immortals-updated', () => {
    if (currentUserData) updateUIStats();
});
// Defer the real title animation until the optional project introduction dismisses.
void Promise.resolve(window.QAProjectIntroReady).then(ensureWelcomeTitleScreen);
onAuthStateChanged(auth, async (user) => {
    await window.QAProjectIntroReady;
    // Firebase may emit a different account while the introduction is visible.
    if ((auth.currentUser?.uid ?? null) !== (user?.uid ?? null)) return;
    if (window.QA_SPARRING_PUBLIC_ENABLED === true) window.dispatchEvent(new Event('xiuxian:sparring-auth-changed'));
    firstLoginUid = '';
    immortalBoardUnsub?.();
    immortalBoardUnsub = null;
    immortalBoardGroup = null;
    window.setTrueImmortalBoard([], false);
    // 先更新一次介面文字
    updateTexts();

    const userInfoEl = document.getElementById('user-info');

    if (user) {
        // 🔥【關鍵修正】登入後移除 data-i18n 屬性，防止 updateTexts() 把它覆蓋回 "未登入"
        if (userInfoEl) {
            userInfoEl.removeAttribute('data-i18n'); 
            userInfoEl.innerHTML = `<i class="fa-solid fa-user-astronaut"></i> ${escapeHtml(user.displayName || '玩家')}`;
        }

        window.__xiuxianMigrationApproved = false;
        const entry = beginGameTitleEntry(user);
        showGameStartupGate('正在載入玩家資料…');
        window.handleFirstVisitAuthPending?.(user);
        syncAccountBindingUI(user);

        injectSocialUI();

        const userRef = doc(db, "users", user.uid);
        try {
            // Read the backpack only after the server has had a chance to return old consignments.
            try {
                const token = await user.getIdToken();
                const response = await fetch('/api/inventory/retired-market-returns', {
                    method: 'POST', headers: { Authorization: 'Bearer ' + token },
                    signal: AbortSignal.timeout(5000)
                });
                if (!response.ok) console.warn('[Retired market returns]', response.status);
            } catch (error) {
                console.warn('[Retired market returns]', error.name);
            }
            if (!isCurrentGameEntry(entry)) return;
            const docSnap = await getDoc(userRef);
            if (!isCurrentGameEntry(entry)) return;
            
            if (docSnap.exists()) {
                currentUserData = docSnap.data();
                // 資料結構補全 (防呆)
                if (!currentUserData.inventory) currentUserData.inventory = [];
                if (!currentUserData.equipped) currentUserData.equipped = { frame: '', avatar: '' };
                if (!currentUserData.friends) currentUserData.friends = [];

                // Keep the original account photo separate from cosmetic equipment.
                if (user.photoURL && currentUserData.photoURL !== user.photoURL) {
                    currentUserData.photoURL = user.photoURL;
                    try { await updateDoc(userRef, { photoURL: user.photoURL }); }
                    catch (error) { console.warn('帳戶頭像同步失敗', error); }
                }
                
                if (!currentUserData.friendCode) {
                    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
                    await updateDoc(userRef, { friendCode: code });
                    currentUserData.friendCode = code;
                }
            } else {
                // 新使用者初始化
                const code = Math.random().toString(36).substring(2, 8).toUpperCase();
                const initialized = await runTransaction(db, async tx => {
                    if (auth.currentUser?.uid !== user.uid) throw new Error('帳號已更換，請重新登入。');
                    const latest = await tx.get(userRef);
                    if (latest.exists()) return { created:false, data:latest.data() };
                    const data = initialPlayerData(user, code);
                    tx.set(userRef, data);
                    return { created:true, data };
                });
                if (!isCurrentGameEntry(entry)) return;
                currentUserData = initialized.data;
                if (initialized.created) firstLoginUid = user.uid;
            }
            if (!isCurrentGameEntry(entry)) return;
            if (!user.isAnonymous) pendingGuestProgress = null;
            void window.QAHomeEntryArt?.warmPortrait?.(currentUserData,user.uid);

            // Reuse the trusted per-player BD/C completion marker after the first successful setup.
            // Only players without that marker enter migration polling / profile provisioning.
            window.__xiuxianMigrationApproved = false;
            showGameStartupGate('正在核對資料搬移狀態…');
            try {
                await waitForVerifiedPlayerMigration(user);
            } catch (error) {
                if (!isCurrentGameEntry(entry)) return;
                console.error('[Startup migration]', error);
                showGameStartupFailure(error.message || '資料準備未完成，請重新整理後再試。');
                return;
            }
            if (!isCurrentGameEntry(entry)) return;
            window.__xiuxianMigrationApproved = true;
            // 玩家一完成身分／資料驗證就開始常駐接收鬥法與團本邀請；
            // 若功能模組尚未載入，邀請先暫存在 pendingIncomingInvites。
            startInvitationListener();
            // 在載入可選功能前啟動管理員 Debugger，確保腳本載入失敗也有紀錄。
            checkAdminRole(currentUserData.isAdmin === true);
            // 玩家資料先就緒，通知主啟動器載入所有修仙功能模組。
            showGameStartupGate('正在載入全部功能腳本…');
            window.dispatchEvent(new CustomEvent('xiuxian:user-data-ready'));

            let featureGateResult;
            try {
                featureGateResult = await waitForAllGameScripts();
            } catch (error) {
                if (!isCurrentGameEntry(entry)) return;
                console.error('[Startup gate]', error);
                showGameStartupFailure('功能腳本尚未載入完成，請重新整理後再試。');
                return;
            }
            if (!isCurrentGameEntry(entry)) return;
            if (!featureGateResult?.ok) {
                const count = featureGateResult?.failures?.length || 0;
                const modules = (featureGateResult?.failures || []).map(path => path.split('/').pop()).join('、');
                showGameStartupFailure(`有 ${count} 個功能腳本載入失敗（${modules}）。請重新整理後再試。`);
                return;
            }

            // 預載完成不會自動跳過標題頁。玩家確認進入後才接棒遊戲介面。
            entry.screen?.setIdentity(currentUserData.displayName || user.displayName);
            entry.ready = true;
            if (!await entry.permission || !isCurrentGameEntry(entry)) return;
            checkSoloQuestionStock();
            startPresenceSystem();
            refreshInvitationListener();
            listenToSystemCommands();  
            
            updateUserAvatarDisplay();
            // Range catalogs are optional remote requests. They must not hold
            // the welcome/login screen hostage when either endpoint is slow.
            void updateSettingsInputs().catch(error => console.warn('[Login settings]', error));
            checkAdminRole(currentUserData.isAdmin);
            updateUIStats();
            // saved game identity wins over Google profile in every game session
            if (userInfoEl) {
                userInfoEl.removeAttribute('data-i18n');
                userInfoEl.innerHTML = `<i class="fa-solid fa-user-astronaut"></i> ${escapeHtml(currentUserData.displayName || user.displayName || '玩家')}`;
            }

            // 個人學制／強弱項留在設定選填；首次流程由同一載具的到訪狀態接棒。
            const arrival = window.getFirstVisitState?.();
            if ((user.isAnonymous && !arrival?.completed && new URLSearchParams(location.search).get('qa') !== '1') ||
                arrival?.joining || firstLoginUid === user.uid && !user.isAnonymous ||
                arrival?.stage === 'gender') {
                let handled;
                const revealArrival = async () => {
                    removeGameTitle(entry);
                    hideGameStartupGate();
                    handled = await window.handleFirstVisitReady?.(user, currentUserData, firstLoginUid === user.uid);
                };
                if (entry.screen) {
                    await playStartupCloudCurtain(revealArrival, { isCurrent: () => isCurrentGameEntry(entry), coverArrival: true, titleAudio:true });
                } else {
                    await revealArrival();
                }
                if (!handled && isCurrentGameEntry(entry)) await enterHomeWithStartupCloudCurtain();
            } else {
                // 個人資料完成後：雲海由左右合攏，宗門在遮幕後就位，再向兩側打開。
                await enterHomeWithStartupCloudCurtain();
                if (!isCurrentGameEntry(entry)) return;
                await window.handleFirstVisitReady?.(user, currentUserData, firstLoginUid === user.uid);
                syncSoloQuestionCache();
                fillBuffer();
            }
            if (isCurrentGameEntry(entry)) setGameEntryMusicPhase(entry, 'game');

        } catch (error) {
            if (!isCurrentGameEntry(entry)) return;
            console.error('Login Data Error:', error);
            entry.ready = false;
            showGameStartupGate('資料載入失敗');
            showGameStartupFailure('資料載入失敗，請確認網路連線後再試。');
            if (entry.requested) await revealGameStartupGate(entry);
        }
    } else {
        // 👋 登出狀態
        showSignedOutTitle();
        linkedGoogleIdentity = null;
        syncAccountBindingUI(null);
        window.__xiuxianMigrationApproved = false;
        checkAdminRole(false);
        window.QAAdaptiveGameMode?.close();
        currentUserData = null;
        pendingQuizScopeExclusions = null;
        window.resetPersonalProfileAutosave?.();
        window.QAFriendRequests?.reset();
        soloCacheIdentity = '';
        soloCacheRevision += 1;
        soloQuizOpenSerial += 1;
        soloQuestionCache.activate('', '');
        quizBuffer = [];
        window.currentActiveQuiz = null;
        xiuxianDebugBuffer.length = 0;
        if (userInfoEl) {
            // 加回 data-i18n 屬性，讓它顯示「未登入」
            userInfoEl.setAttribute('data-i18n', 'not_logged_in');
            userInfoEl.innerText = t('not_logged_in');
        }

        hideGameStartupGate();
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('bottom-nav').classList.add('hidden');
        window.handleFirstVisitSignedOut?.({ integratedTitle: true });
        
        // 登出時取消常駐監聽與待顯示邀請，節省資源並避免跨帳號殘留。
        if (inviteUnsub) inviteUnsub();
        clearTimeout(inviteRefreshTimer);
        inviteRefreshTimer = null;
        inviteRefreshForced = false;
        inviteListenerLastActivity = 0;
        pendingIncomingInvites.clear();
        if (systemUnsub) systemUnsub();
        if (chatUnsub) chatUnsub();
    }
});

window.addEventListener('xiuxian:stats-updated', ensureGameplayNavigationForReadyProfile);
window.addEventListener('xiuxian:story-chapter-completed', ensureGameplayNavigationForReadyProfile);

// ==========================================
//  Social & UI Injection (Tabbed Chat)
// ==========================================
function injectSocialUI() {
    if (document.getElementById('btn-social-nav')) return;

    const navGrid = document.getElementById('nav-grid');
    navGrid.classList.remove('grid-cols-5');
    navGrid.classList.add('grid-cols-6');

    const btn = document.createElement('button');
    btn.id = "btn-social-nav";
    btn.setAttribute("onclick", "switchToPage('page-social')");
    btn.dataset.target = "page-social";
    btn.className = "nav-btn group w-full flex flex-col items-center justify-center h-full transition-all";
    btn.innerHTML = `<i class="fa-solid fa-users mb-1 text-lg transition-colors"></i><span class="text-[10px]" data-i18n="nav_social">${t('nav_social')}</span><span class="alliance-chat-badge" id="alliance-chat-nav-unread" hidden aria-label="有未讀好友私訊"></span>`;
    
    const settingsBtn = navGrid.lastElementChild;
    navGrid.insertBefore(btn, settingsBtn);

    const main = document.querySelector('main');
    const pageSocial = document.createElement('div');
    pageSocial.id = "page-social";
    pageSocial.className = "page-section hidden h-full flex flex-col"; 
    
    pageSocial.innerHTML = `
        <div class="ui-social-heading sticky top-0 bg-slate-900/95 backdrop-blur-sm z-20 border-b border-slate-800">
            <h2 class="text-2xl font-bold text-cyan-400 flex items-center gap-2">
                <i class="fa-solid fa-comments"></i> 仙盟 <span id="alliance-chat-title-unread" class="alliance-chat-badge with-count" hidden aria-label="未讀好友訊息"></span>
            </h2>
            
            <div class="ui-social-tabs flex gap-2" role="tablist" aria-label="仙盟功能">
                <button type="button" role="tab" aria-controls="section-friends" aria-selected="true" onclick="switchSocialTab('friends')" id="tab-btn-friends" class="flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-cyan-600 text-white shadow-lg">
                    <i class="fa-solid fa-user-group"></i> 好友 <span id="alliance-friend-unread" class="alliance-chat-badge with-count" hidden aria-label="好友私訊未讀"></span>
                </button>
                <button type="button" role="tab" aria-controls="section-chat" aria-selected="false" onclick="switchSocialTab('chat')" id="tab-btn-chat" class="flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-slate-800 text-gray-400 hover:bg-slate-700">
                    <i class="fa-solid fa-comments"></i> 聊天室 <span id="alliance-global-unread" class="alliance-chat-badge" hidden aria-label="聊天室有新訊息"></span>
                </button>
                <button type="button" role="tab" aria-controls="section-shares" aria-selected="false" onclick="switchSocialTab('shares')" id="tab-btn-shares" class="flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-slate-800 text-gray-400 hover:bg-slate-700">
                    <i class="fa-solid fa-scroll"></i> 範圍分享 <span id="alliance-scope-unread" class="alliance-chat-badge" hidden aria-label="有新的範圍分享"></span>
                </button>
                <button type="button" role="tab" aria-controls="section-classes" aria-selected="false" onclick="switchSocialTab('classes')" id="tab-btn-classes" class="flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-slate-800 text-gray-400 hover:bg-slate-700">
                    <i class="fa-solid fa-chalkboard-user"></i> 班級
                </button>
            </div>
        </div>

        <div id="section-friends" role="tabpanel" aria-labelledby="tab-btn-friends" class="flex-1 overflow-y-auto p-4 pb-20">
            <div class="ui-friend-code bg-slate-800 p-4 rounded-xl border border-slate-700 mb-4">
                <div class="text-xs text-gray-400 mb-1">我的好友代碼</div>
                <div class="flex justify-between items-center">
                    <span class="text-2xl font-mono font-bold text-white tracking-widest" id="my-friend-code">...</span>
                    <button onclick="copyFriendCode()" class="text-xs bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded text-white transition">複製</button>
                </div>
            </div>
            <div class="ui-friend-add flex gap-2 mb-4">
                <input type="text" id="input-friend-code" placeholder="輸入代碼..." class="flex-1 bg-slate-900 border border-slate-600 text-white rounded-lg p-3 outline-none focus:border-cyan-500 uppercase">
                <button onclick="addFriend()" aria-label="發送好友邀請" class="bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white px-3 rounded-lg font-bold shadow-lg">
                    <i class="fa-solid fa-user-plus"></i>
                </button>
                <button type="button" data-friend-requests-open aria-label="好友邀請與設定" class="bg-slate-700 text-cyan-200 px-3 rounded-lg"><i class="fa-solid fa-envelope"></i><span id="friend-request-badge" hidden></span></button>
            </div>
            <div id="friend-list-container" class="space-y-3">
                <div class="text-center text-gray-500 py-10">${t('loading')}</div>
            </div>
        </div>

        <div id="section-classes" role="tabpanel" aria-labelledby="tab-btn-classes" class="hidden flex-1 overflow-y-auto p-4 pb-20" aria-label="教師與班級"><p role="status">正在準備班級功能…</p></div>
        <div id="section-shares" role="tabpanel" aria-labelledby="tab-btn-shares" class="hidden flex-1 flex flex-col overflow-hidden">
            <header class="ui-scope-share-heading">
                <h3 id="scope-share-title">道友的修習清單</h3>
                <button type="button" class="ui-scope-share-action" onclick="window.openCurriculumStudio ? window.openCurriculumStudio({ mode: 'share' }) : window.showToast?.('修習清單功能載入中，請稍後再試。')">
                    <i class="fa-solid fa-share-nodes" aria-hidden="true"></i><span>分享我的範圍</span>
                </button>
            </header>
            <div id="scope-share-messages" aria-labelledby="scope-share-title" role="region" tabindex="0"><p class="ui-social-status" role="status">正在讀取範圍分享…</p></div>
        </div>
        <div id="section-chat" role="tabpanel" aria-labelledby="tab-btn-chat" class="hidden flex-1 flex flex-col overflow-hidden relative pb-16">
            <div id="chat-messages" class="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth">
                <div class="text-center text-gray-500 text-xs py-4">歡迎來到全服聊天室 👋<br>請保持友善發言</div>
            </div>

            <div data-qy-chat-composer class="ui-chat-compose p-2 bg-slate-800 border-t border-slate-700 flex gap-2 items-center absolute bottom-0 w-full z-10">
                <input type="text" id="chat-input" maxlength="50" placeholder="說點什麼..." class="flex-1 bg-slate-900 border border-slate-600 text-white rounded-full px-4 py-2 text-sm outline-none focus:border-cyan-500" onkeypress="if(event.key==='Enter') sendChatMessage()">
                <button onclick="sendChatMessage()" class="bg-cyan-600 hover:bg-cyan-500 text-white w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition transform active:scale-95">
                    <i class="fa-solid fa-paper-plane"></i>
                </button>
            </div>
        </div>
    `;
    main.appendChild(pageSocial);
    window.QAFriendChat?.start();
    window.QAFriendRequests?.repaint();
    window.QAClassrooms?.mount();
}

// 好友、聊天室、範圍分享與班級各自顯示；只監聽目前開啟的公開清單。
window.switchSocialTab = (tab) => {
    const tabs = ['friends', 'chat', 'shares', 'classes'];
    if (!tabs.includes(tab)) return;
    const next = document.getElementById('section-' + tab);
    const previous = tabs.map(name => document.getElementById('section-' + name))
        .find(element => element && !element.classList.contains('hidden'));
    const finishTransition = beginSceneTransition(previous, next, 'cloud', 'social');
    for (const name of tabs) {
        const active = name === tab, button = document.getElementById('tab-btn-' + name);
        document.getElementById('section-' + name).classList.toggle('hidden', !active);
        button.setAttribute('aria-selected', String(active));
        button.className = 'flex-1 py-2 text-xs font-bold rounded-lg transition-all ' +
            (active ? 'bg-cyan-600 text-white shadow-lg' : 'bg-slate-800 text-gray-400 hover:bg-slate-700');
    }
    if (chatUnsub) { chatUnsub(); chatUnsub = null; }
    if (tab === 'friends') loadFriendList();
    else if (tab === 'classes') void window.QAClassrooms?.open();
    else {
        listenToGlobalChat(tab);
        if (tab === 'shares') window.QAFriendChat?.ackScopeShares?.();
        else window.QAFriendChat?.ackGlobalChat();
    }
    window.QAFriendChat?.updateBadges();
    finishTransition();
};

function listenToGlobalChat(kind = 'chat') {
    if (chatUnsub || !auth.currentUser) return;
    const uid = auth.currentUser.uid;
    const container = document.getElementById(kind === 'shares' ? 'scope-share-messages' : 'chat-messages');
    container.innerHTML = '<p class="ui-social-status" role="status">正在讀取' + (kind === 'shares' ? '範圍分享' : '聊天訊息') + '…</p>';
    chatUnsub = subscribeSocialFeed(db, kind, 25, docs => {
        if (auth.currentUser?.uid !== uid) return;
        container.replaceChildren();
        const ordered = kind === 'shares' ? docs : docs.slice().reverse();
        for (const doc of ordered) {
            const message = {id: doc.id, ...doc.data()};
            if (kind === 'shares') {
                const card = createScopeShareCard(message);
                if (card) container.appendChild(card);
            } else renderChatMessage(message, container);
        }
        if (!container.childElementCount) {
            const empty = document.createElement('p');
            empty.className = 'ui-social-status';
            empty.setAttribute('role', 'status');
            empty.textContent = kind === 'shares' ? '還沒有範圍分享，先分享你的修習清單吧。' : '歡迎來到全服聊天室，請保持友善發言。';
            container.appendChild(empty);
        }
        if (kind === 'chat') container.scrollTop = container.scrollHeight;
    }, error => {
        if (auth.currentUser?.uid !== uid) return;
        const status = document.createElement('p');
        status.className = 'ui-social-status';
        status.setAttribute('role', 'status');
        status.textContent = '讀取失敗，請重新開啟此分頁。';
        container.replaceChildren(status);
        console.warn('[Social feed]', error);
    });
}

function createScopeShareCard(message, { showAuthor = true } = {}) {
    const shared = window.CurriculumRangeRules.readChatShare(message);
    if (!shared.ok) return null;

    const card = document.createElement('article');
    card.className = 'ui-scope-share-card';
    const title = document.createElement(showAuthor ? 'h4' : 'strong');
    title.textContent = shared.title;
    const summary = document.createElement('p');
    const examples = shared.units.slice(0, 3).map(unit => unit.detail || unit.path);
    summary.textContent = shared.units.length + ' 個範圍 · ' + examples.join('、') + (shared.units.length > 3 ? '…' : '');
    const details = document.createElement('div');
    details.className = 'ui-scope-share-details';
    details.append(title, summary);
    card.append(details);

    const footer = document.createElement('footer');
    if (showAuthor) {
        const author = document.createElement('button');
        author.type = 'button';
        author.className = 'ui-scope-share-author xpp-profile-trigger';
        const name = message.displayName || '修士';
        author.innerHTML = getAvatarHtml({frame: message.frame || '', avatar: message.avatar || ''}, 'w-6 h-6');
        author.append(document.createElement('span'));
        author.lastElementChild.textContent = name;
        author.setAttribute('aria-label', '查看 ' + name + ' 的資料');
        if (message.uid) author.dataset.xiuxianProfile = message.uid;
        else author.disabled = true;
        footer.append(author);

        const date = readTimestampDate(message.timestamp);
        if (date && Number.isFinite(date.getTime())) {
            const stamp = document.createElement('time');
            stamp.dateTime = date.toISOString();
            stamp.textContent = globalThis.QACommunityPresentation.messageTime(date.getTime());
            footer.append(stamp);
        }
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-scope-share-open';
    button.textContent = '查看清單';
    button.onclick = () => {
        if (window.openSharedCurriculum) window.openSharedCurriculum(message);
        else window.showToast?.('修習清單功能載入中，請稍後再試。');
    };
    footer.append(button);
    card.append(footer);
    return card;
}

function renderChatMessage(msg, container) {
    const isMe = auth.currentUser && msg.uid === auth.currentUser.uid;
    const div = document.createElement('div');
    div.className = `flex gap-3 mb-4 ${isMe ? 'flex-row-reverse' : ''}`;
    
    // 頭像
    const equipped = { frame: msg.frame || '', avatar: msg.avatar || '' };
    const avatarHtml = getAvatarHtml(equipped, "w-8 h-8");
    const rankName = getRankMarkup(msg.rankLevel || 0, msg.uid || null, msg.totalScore ?? 0);
    const time = globalThis.QACommunityPresentation.messageTime(readTimestampDate(msg.timestamp)?.getTime()) || '...';

    const chatProfile = msg.uid ? ' data-xiuxian-profile="' + escapeHtml(msg.uid) + '"' : '';
    div.innerHTML = `
        <div class="flex-shrink-0 flex flex-col items-center">
            <button type="button" class="xpp-profile-trigger" ${chatProfile} aria-label="查看 ${escapeHtml(msg.displayName || '修士')} 的資料" ${msg.uid ? '' : 'disabled'}>${avatarHtml}</button>
        </div>
        <div class="flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[75%]">
            <div class="flex items-baseline gap-2 mb-1">
                <span class="text-[10px] text-yellow-500 font-mono border border-yellow-500/30 px-1 rounded bg-black/20">${rankName}</span>
                <button type="button" class="xpp-profile-trigger text-xs text-gray-400 font-bold" ${chatProfile} ${msg.uid ? '' : 'disabled'}><span class="launch-named-player">${msg.uid?'<span data-launch-player-title="'+escapeHtml(msg.uid)+'" hidden></span>':''}<span>${escapeHtml(msg.displayName || '修士')}</span></span></button>
            </div>
            <div class="px-4 py-2 rounded-2xl text-sm break-words relative shadow-md ${isMe ? 'bg-cyan-600 text-white rounded-tr-none' : 'bg-slate-700 text-gray-200 rounded-tl-none'}">
                ${escapeHtml(msg.text)}
                <time class="ui-chat-timestamp">${time}</time>
            </div>
        </div>
    `;
    if (msg.type === 'dongtian-share' && /^[A-Za-z0-9_-]{1,160}$/.test(String(msg.dongtianId || ''))) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'block mt-2 px-3 py-2 rounded-lg bg-purple-700 text-white text-xs';
        button.textContent = '進入洞天：' + String(msg.dongtianName || '無名洞天');
        button.onclick = () => {
            if (window.openSharedDongtian) void window.openSharedDongtian(msg.dongtianId);
            else alert('洞天功能載入中，請稍後再試。');
        };
        div.querySelector('.break-words').appendChild(button);
    }
    if (msg.type === 'curriculum-share') {
        const card = createScopeShareCard(msg, { showAuthor: false });
        if (card) div.querySelector('.break-words').appendChild(card);
    }
    globalThis.QACommunityPresentation.decorateMessage(div,{mine:isMe,time:readTimestampDate(msg.timestamp)?.getTime()});
    container.appendChild(div);
}

window.sendChatMessage = async () => {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    if (!auth.currentUser) return alert("請先登入");

    input.value = ''; 

    try {
        await addDoc(collection(db, "global_chat"), {
            uid: auth.currentUser.uid,
            displayName: currentUserData.displayName,
            avatar: resolvePlayerAvatar(currentUserData, auth.currentUser),
            frame: currentUserData.equipped?.frame || '',
            rankLevel: currentUserData.stats?.rankLevel || 0,
        totalScore: currentUserData.stats?.totalScore || 0,
            text: text,
            timestamp: serverTimestamp()
        });
    } catch (e) {
        console.error("Send Error:", e);
        alert("發送失敗");
    }
};

function escapeHtml(text) {
    return String(text ?? '').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function formatQuizRichText(text) {
    return window.quizMathRichText?.(text) ??
        globalThis.QAQuestionText?.render(text, {
            guard:window.QAMathGuard, visual:globalThis.QAQuestionVisualEngine
        }) ?? escapeHtml(text).replace(/\n/g, '<br>');
}

// 保留舊名稱給其他既有程式使用，但實際改由安全的共用格式化器處理。
function parseMarkdownImages(text) {
    return formatQuizRichText(text);
}

window.formatQuizRichText = formatQuizRichText;

window.copyFriendCode = () => {
    const code = document.getElementById('my-friend-code').innerText;
    navigator.clipboard.writeText(code).then(() => {
        if (window.QADialogs?.notify) window.QADialogs.notify("已複製好友代碼", {kind:"success"});
        else alert("已複製！");
    });
};

window.addFriend = async () => {
    const input = document.getElementById('input-friend-code');
    const targetCode = input.value.trim().toUpperCase();
    if (!targetCode) return alert("請輸入好友代碼");
    if (targetCode === currentUserData.friendCode) return alert("不能加自己為好友");

    const btn = document.querySelector('button[onclick="addFriend()"]');
    btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

    try {
        if (!window.QAFriendRequests) throw new Error('好友邀請功能載入中，請稍後再試');
        if (await window.QAFriendRequests.sendCode(targetCode)) input.value = '';
    } catch (e) {
        console.error(e);
        alert("發生錯誤：" + e.message);
    } finally {
        btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-user-plus"></i>';
    }
};

function startPresenceSystem() {
    if (presenceInterval) clearInterval(presenceInterval);
    const updatePresence = async () => {
        if (!auth.currentUser || document.visibilityState === 'hidden') return;
        try {
            await updateDoc(doc(db, "users", auth.currentUser.uid), { lastActive: serverTimestamp() });
        } catch (e) { console.error("Presence update failed", e); }
    };
    updatePresence();
    // Online detection uses a five-minute window; two-minute heartbeats are enough.
    presenceInterval = setInterval(updatePresence, 2 * 60 * 1000);
}

// 好友頁一分鐘內重開沿用快照；重新登入或好友名單改變則自動失效。
let friendListReadCache = { key: '', time: 0, docs: null };
let friendListPending = null;
window.loadFriendList = async () => {
    const container = document.getElementById('friend-list-container');
    const myCodeEl = document.getElementById('my-friend-code');
    if (currentUserData && currentUserData.friendCode) myCodeEl.innerText = currentUserData.friendCode;

    if (!currentUserData.friends || currentUserData.friends.length === 0) {
        container.innerHTML = `<div class="text-center py-10 opacity-50"><i class="fa-solid fa-user-group text-4xl mb-3"></i><p>${t('loading')}...</p></div>`;
        return;
    }
    container.innerHTML = '<div class="loader"></div>';
    try {
        const currentUid = auth.currentUser?.uid || '';
        const friendsKey = currentUid + ':' + JSON.stringify(currentUserData.friends);
        if (!currentUid) return;
        let docs;
        if (friendListReadCache.key === friendsKey && Date.now() - friendListReadCache.time < 60000) {
            docs = friendListReadCache.docs;
        } else {
            if (!friendListPending || friendListPending.key !== friendsKey) {
                friendListPending = {
                    key: friendsKey,
                    promise: Promise.all(currentUserData.friends.map(uid => getDoc(doc(db, "users", uid))))
                };
            }
            const pending = friendListPending;
            try {
                docs = await pending.promise;
                if (auth.currentUser?.uid !== currentUid) return;
                friendListReadCache = { key: friendsKey, time: Date.now(), docs };
            } finally {
                if (friendListPending === pending) friendListPending = null;
            }
        }
        if (auth.currentUser?.uid !== currentUid || friendsKey !== currentUid + ':' + JSON.stringify(currentUserData.friends)) return;
        container.innerHTML = '';
        docs.forEach(d => {
            if (!d.exists()) return;
            const fData = d.data();
            const now = new Date();
            const lastActive = readTimestampDate(fData.lastActive) || new Date(0);
            const diffMinutes = (now - lastActive) / 1000 / 60;
            const isOnline = diffMinutes < 5;
            const statusHtml = isOnline ? `<span class="text-green-400 text-xs flex items-center gap-1"><div class="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div> 在線</span>` : `<span class="text-gray-500 text-xs">離線（${getTimeAgo(lastActive)}）</span>`;
            
            const div = document.createElement('div');
            div.className = "bg-slate-800/50 p-3 rounded-xl border border-slate-700 flex items-center gap-3";
            globalThis.QACommunityPresentation.decorateIdentity(div);
            div.innerHTML = `
                <button type="button" class="xpp-profile-trigger" data-xiuxian-profile="${escapeHtml(d.id)}" aria-label="查看 ${escapeHtml(fData.displayName || '修士')} 的資料">${getAvatarHtml(fData.equipped, "w-12 h-12", fData.photoURL)}</button>
                <div class="flex-1 min-w-0">
                    <div class="flex justify-between items-center">
                        <button type="button" class="xpp-profile-trigger font-bold text-white" data-xiuxian-profile="${escapeHtml(d.id)}"><span class="launch-named-player"><span data-launch-player-title="${escapeHtml(d.id)}" hidden></span>${globalThis.QACommunityPresentation.identityMarkup({name:fData.displayName||'修士'})}</span></button>
                        <span class="text-xs text-yellow-500 font-mono">${getRankMarkup(calculateRankFromScore(fData.stats?.totalScore || 0, d.id), d.id, fData.stats?.totalScore)}</span>
                    </div>
                    <div class="flex justify-between items-center mt-1">
                        ${statusHtml}
                        <span class="text-[10px] text-gray-500">Pts: ${escapeHtml(fData.stats?.totalScore || 0)}</span>
                    </div>
                </div>
            `;
            const chatButton = document.createElement('button');
            chatButton.type = 'button';
            chatButton.className = 'alliance-chat-friend-btn';
            chatButton.innerHTML = '<i class="fa-regular fa-comment-dots"></i><span>私訊</span>';
            chatButton.setAttribute('aria-label', '私訊給 ' + String(fData.displayName || '修士'));
            const unread = document.createElement('span');
            unread.className = 'alliance-chat-badge with-count';
            unread.dataset.friendChatUnread = d.id;
            unread.hidden = true;
            chatButton.appendChild(unread);
            chatButton.addEventListener('click', () => window.QAFriendChat?.open(d.id, fData.displayName || '修士'));
            div.append(chatButton);
            container.appendChild(div);
        });
        window.QAFriendChat?.updateBadges();
    } catch (e) {
        console.error(e);
        container.innerHTML = '<div class="text-red-400 text-center">載入失敗</div>';
    }
};

function getTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds > 86400) return Math.floor(seconds/86400) + " 天前";
    if (seconds > 3600) return Math.floor(seconds/3600) + " 小時前";
    if (seconds > 60) return Math.floor(seconds/60) + " 分鐘前";
    return "剛剛";
}

// 學制是既有的年級選項，不收集出生日期。未設定時由玩家自行點擊前往設定。
window.promptXiuxianEducationLevel = () => {
    if (currentUserData?.profile?.educationLevel) return false;
    if (document.getElementById('xiuxian-education-prompt')) return true;
    const overlay = document.createElement('div');
    overlay.id = 'xiuxian-education-prompt';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:35000;display:grid;place-items:center;padding:20px;background:rgba(3,8,13,.82);backdrop-filter:blur(8px)';
    overlay.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="xep-title" style="width:min(430px,100%);padding:24px;border-radius:20px;border:1px solid #cba95d6b;background:#121a1b;color:#f0e1bd;text-align:center;box-shadow:0 24px 70px #000a"><h3 id="xep-title" style="font-size:20px;margin:0 0 12px">先設定年級</h3><p style="font-size:14px;line-height:1.7;margin:0 0 22px">進入仙盟前，請先到設定選擇你的年級／學制。</p><div style="display:flex;gap:10px;justify-content:center"><button type="button" id="xep-dismiss" style="padding:10px 16px;border:1px solid #81745d;border-radius:9px">稍後</button><button type="button" id="xep-go" style="padding:10px 16px;border:1px solid #d2af68;border-radius:9px;background:#554018;color:#fff1d1">前往設定</button></div></section>';
    document.body.appendChild(overlay);
    overlay.querySelector('#xep-dismiss').onclick = () => overlay.remove();
    overlay.querySelector('#xep-go').onclick = () => {
        overlay.remove();
        if (typeof window.openEducationSettings === 'function') window.openEducationSettings();
        else window.switchToPage('page-settings');
    };
    return true;
};

// 修改原本的 switchToPage
window.switchToPage = (pageId, {preserveTrialTower = false} = {}) => {
    if (pageId === 'page-admin' && currentUserData?.isAdmin !== true) return false;
    if(!preserveTrialTower && document.getElementById('martial-trial-modal'))window.closeTrialTower?.();
    if (pageId === 'page-social' && window.promptXiuxianEducationLevel()) return false;
    if (isBattleActive && pageId !== 'page-battle') {
        alert("鬥法進行中！");
        return;
    }

    const nextPage = document.getElementById(pageId);
    if (!nextPage) return;
    if (pageId !== 'page-quiz') window.QAAdaptiveGameMode?.close();
    if (pageId !== 'page-quiz' && trialQuestionSession) trialQuestionSession.leave();
    const previousPage = document.querySelector('.page-section.active-page');
    // Invalidate pending study loads when leaving the question route.
    if (previousPage?.id === 'page-quiz' && pageId !== 'page-quiz') soloQuizOpenSerial += 1;
    const previousScroll = document.querySelector('body > main')?.scrollTop || 0;
    const finishTransition = beginSceneTransition(previousPage, nextPage, sceneTheme(pageId));

    // 問道答題時使用專注模式：隱藏全站底部導覽，離開答題頁後自動恢復。
    document.body.classList.toggle('quiz-session-active', pageId === 'page-quiz');
    
    if (pageId !== 'page-social' && chatUnsub) {
        chatUnsub();
        chatUnsub = null;
    }

    document.querySelectorAll('.page-section').forEach(el => { el.classList.remove('active-page', 'hidden'); el.classList.add('hidden'); });
    const target = document.getElementById(pageId);
    if(target) { target.classList.remove('hidden'); target.classList.add('active-page'); }
    
    document.querySelectorAll('.nav-btn').forEach(btn => {
        // 先移除所有人的發光狀態
        btn.classList.remove('active-nav-btn');
        
        // 只有目標頁面的按鈕加上發光狀態
        if (btn.dataset.target === (['page-rank','page-path'].includes(pageId) ? 'page-home' : pageId)) {
            btn.classList.add('active-nav-btn');
        }
    });
    
    document.querySelectorAll('#nav-grid button').forEach(btn => {
        if(isBattleActive) btn.classList.add('nav-locked');
        else btn.classList.remove('nav-locked');
    });
    
    // --- 修改這裡 ---
    if (pageId === 'page-settings') { 
        renderInventory(); 
        if (window.renderKnowledgeGraph) window.renderKnowledgeGraph(); // 渲染圖譜
    }
    
    // 🔥 加上這段：切換到紀錄頁面時，載入答題歷史
    if (pageId === 'page-history') {
        loadUserHistory();
    }
    // ----------------
    
    if (pageId === 'page-admin') loadAdminData();
    if (pageId === 'page-social') {
        switchSocialTab('friends');
    }
    
    updateTexts();
    window.dispatchEvent(new CustomEvent('qingyun:sect-route', {
        detail: {from: previousPage?.id, to: pageId, top: previousScroll}
    }));
    finishTransition();
    if(pageId==='page-training'&&currentUserData?.uid)
        window.dispatchEvent(new CustomEvent('qingyun:tactical-tutorial',{
            detail:{uid:currentUserData.uid,kind:'training-opened'}
        }));
};

let brandHomeNavigationPending = false;
function brandHomeFlowBlocked() {
    // 標題不能繞過登入、劇情或既有彈窗的完成／關閉流程。
    return Boolean(document.querySelector([
        '#login-screen:not(.hidden)', '#page-onboarding:not(.hidden)',
        '#game-startup-gate', '#startup-cloud-curtain',
        '#xiuxian-story-layer', '#xiuxian-story-archive',
        '#daily-meditation-overlay', '#dongtian-overlay', '#opportunity-overlay', '#five-immortal-challenge',
        '#custom-alert-modal:not(.hidden)', '#custom-confirm-modal:not(.hidden)', '#report-modal:not(.hidden)'
    ].join(',')) || Array.from(document.querySelectorAll('[aria-modal="true"], [role="dialog"]'))
        .some(el => el.getClientRects().length > 0));
}
window.returnToImmortalPage = async (target = 'page-home') => {
    if (brandHomeNavigationPending || !auth.currentUser || !currentUserData ||
        !hasCompletedPlayerProfile() || brandHomeFlowBlocked()) return false;

    const page = document.querySelector('.page-section.active-page');
    if (!page || page.id === target) return false;
    const account = auth.currentUser.uid;
    brandHomeNavigationPending = true;
    try {
        const battle = window.getBattleV2State?.();
        if (isBattleActive || window.isXiuxianBattleBusy?.() || battle?.roomId) {
            if (!isBattleActive && battle?.status === 'finished' &&
                typeof window.returnFromBattleResult === 'function') {
                return await window.returnFromBattleResult();
            }
            window.showToast?.('鬥法配對或戰鬥尚未結束，請使用鬥法頁的退出按鈕。');
            return false;
        }
        const raid = window.getRaidMvpState?.();
        if (raid?.roomId && raid.status === 'finished' &&
            typeof window.returnFromRaidResult === 'function') {
            return await window.returnFromRaidResult();
        }
        if (window.isXiuxianRaidInviteBlocked?.() || raid?.roomId ||
            document.body.classList.contains('raid-session-active')) {
            window.showToast?.('團本隊伍尚未離開，請使用團本頁的退出按鈕。');
            return false;
        }
        if (page.id === 'page-quiz') {
            if (isAnswering || soloNextBusy || document.querySelector('#quiz-loading:not(.hidden)')) {
                window.showToast?.('題目正在處理，請稍候再返回宗門。');
                return false;
            }
            // 保留未答題目；已作答的收益先完成儲存，再沿用原本的分頁轉場。
            await window.currentActiveQuiz?.answerPersistence?.catch(() => {});
            if (auth.currentUser?.uid !== account || document.querySelector('.page-section.active-page') !== page ||
                brandHomeFlowBlocked()) return false;
        }
        await window.switchToPage(target);
        return document.querySelector('.page-section.active-page')?.id === target;
    } catch (error) {
        console.warn('[Home navigation]', error);
        window.showToast?.('暫時無法返回宗門，請稍後再試。');
        return false;
    } finally {
        brandHomeNavigationPending = false;
    }
};

window.returnToImmortalHome = () => window.returnToImmortalPage('page-home');

window.updateUIStats = updateUIStats; // 🔥 新增：將函式暴露給全域，讓修仙規則可以呼叫它來刷新畫面
function updateUIStats() {
    if(!currentUserData) return;
    const stats = currentUserData.stats;
    
    const currentScore = stats.totalScore || 0;
    const realRankLevel = calculateRankFromScore(currentScore);
    
    if (stats.rankLevel !== realRankLevel) { stats.rankLevel = realRankLevel; }
    
    if(typeof stats.currentStreak === 'undefined') stats.currentStreak = 0;
    if(typeof stats.bestStreak === 'undefined') stats.bestStreak = 0;
    if(typeof stats.totalCorrect === 'undefined') stats.totalCorrect = 0;
    if(typeof stats.totalAnswered === 'undefined') stats.totalAnswered = 0;

    const rankIndex = Math.min(stats.rankLevel, REALMS.length - 1);
    const currentRealm = REALMS[rankIndex];
    const rankEl = document.getElementById('display-rank');
    rankEl.innerHTML = getRankMarkup(stats.rankLevel); 
    rankEl.className = `text-5xl font-black mb-2 text-white`;

    let progressPercent = 100;
    let currentStarsDisplay = 10;
    let maxStarsDisplay = 10;

    if (rankIndex < REALMS.length - 1) {
        const currentBase = currentRealm.need;
        const nextBase = REALMS[rankIndex + 1].need;
        const required = nextBase - currentBase;
        const earned = currentScore - currentBase;
        progressPercent = Math.max(0, Math.min((earned / required) * 100, 100));
        currentStarsDisplay = Math.max(0, earned);
        maxStarsDisplay = required;
    } else {
        currentStarsDisplay = currentScore - currentRealm.need;
        maxStarsDisplay = "∞";
        progressPercent = 100;
    }

    if (window.QAVoidRetraining?.phase(currentScore) >= 0) {
        const progress = window.QAVoidRetraining.progress(currentScore,REALMS,rankIndex);
        progressPercent = progress.ratio * 100;
        currentStarsDisplay = progress.earned;
        maxStarsDisplay = progress.required;
    }

    const starValEl = document.getElementById('display-stars');
    if (starValEl) {
        starValEl.innerText = currentStarsDisplay;
        const parentSpan = starValEl.parentElement;
        if (parentSpan) {
            parentSpan.innerHTML = `<span id="display-stars" class="text-yellow-400 font-bold text-sm">${currentStarsDisplay}</span> <span class="text-xs opacity-50">/ ${maxStarsDisplay}</span>`;
        }
    }
    
    document.getElementById('display-score').innerText = Math.floor(Number(stats.totalScore)||0);

    // 面板與主題輪詢都使用同一份 currentUserData，避免短暫更新後跳回舊值。
    window.dispatchEvent(new CustomEvent('xiuxian:stats-updated', {
        detail: {
            uid: currentUserData.uid,
            totalScore: Number(stats.totalScore) || 0,
            currentStreak: stats.currentStreak,
            stats
        }
    }));

    const storePts = document.getElementById('store-user-points');
    if(storePts) storePts.innerText = stats.gold || 0;
    
    document.getElementById('display-streak').innerText = stats.currentStreak;
    document.getElementById('display-best-streak').innerText = stats.bestStreak;
    
    const accuracy = stats.totalAnswered > 0 ? ((stats.totalCorrect / stats.totalAnswered) * 100).toFixed(1) : "0.0";
    document.getElementById('display-accuracy').innerText = accuracy + "%";
    
    setTimeout(() => { 
        const pb = document.getElementById('progress-bar');
        if (pb) pb.style.width = `${progressPercent}%`; 
    }, 100);
}

function buildPathTree(paths) {
    const tree = { name: "root", children: {} };
    [...new Set(paths)].sort().forEach(path => {
        const parts = path.split('/');
        let current = tree;
        parts.forEach((part, index) => {
            if (!current.children[part]) {
                current.children[part] = { name: part, type: index === parts.length - 1 ? 'file' : 'folder', fullPath: index === parts.length - 1 ? path : null, children: {} };
            }
            current = current.children[part];
        });
    });
    return tree;
}
function countJsonFiles(node) {
    if (node.type === 'file') return 1;
    let count = 0;
    for (const key in node.children) count += countJsonFiles(node.children[key]);
    return count;
}
window.renderCascadingSelectors = (tree, currentPath) => {
    const container = document.getElementById('bank-selectors-container');
    const hiddenInput = document.getElementById('set-source-final-value');
    const hint = document.getElementById('bank-selection-hint');
    if (!container) return;
    container.innerHTML = ''; 
    let selectedParts = (currentPath && currentPath !== 'ai') ? currentPath.split('/') : ['ai'];

    const createSelect = (level, currentNode) => {
        const wrapper = document.createElement('div');
        const select = document.createElement('select');
        select.className = "w-full bg-slate-900/50 border border-slate-600 text-white rounded-xl p-3 outline-none focus:border-yellow-500 transition-all cursor-pointer";
        const defaultOpt = document.createElement('option');
        defaultOpt.value = "";
        defaultOpt.innerText = level === 0 ? "-- Mode --" : "-- Category --";
        defaultOpt.disabled = true;
        if (!selectedParts[level]) defaultOpt.selected = true;
        select.appendChild(defaultOpt);

        if (level === 0) {
            const aiOpt = document.createElement('option');
            aiOpt.value = "ai";
            aiOpt.innerText = "✨ AI Random";
            if (selectedParts[0] === 'ai') aiOpt.selected = true;
            select.appendChild(aiOpt);
        }
        const keys = Object.keys(currentNode.children);
        if (keys.length === 0 && level > 0) return;
        keys.forEach(key => {
            const node = currentNode.children[key];
            const opt = document.createElement('option');
            opt.value = key;
            opt.innerText = node.type === 'file' ? `📄 ${key.replace('.json', '')}` : `📂 ${key}`;
            const availability = node.type === 'file' ? bankAvailability.get(node.fullPath) : null;
            if (availability) opt.innerText += `（可用 ${availability.available}/${availability.total} 題${availability.pendingImages ? '，待補圖 ' + availability.pendingImages : ''}）`;
            if (selectedParts[level] === key) opt.selected = true;
            select.appendChild(opt);
        });
        select.onchange = (e) => {
            const val = e.target.value;
            const newParts = selectedParts.slice(0, level);
            newParts.push(val);
            const currentFullPath = newParts.join('/');
            if (val === 'ai') {
                hiddenInput.value = 'ai';
                hint.innerText = "出題模式：智慧出題";
                hint.className = "text-xs text-green-400 mt-1";
                renderCascadingSelectors(tree, 'ai');
            } else {
                const nextNode = currentNode.children[val];
                let hasSubFolders = false;
                if (nextNode.type === 'folder') {
                    for (const childKey in nextNode.children) { if (nextNode.children[childKey].type === 'folder') { hasSubFolders = true; break; } }
                }
                if (nextNode.type === 'file') {
                    hiddenInput.value = currentFullPath;
                    hint.innerText = `✅ Selected: ${val.replace('.json', '')}`;
                    hint.className = "text-xs text-green-400 mt-1";
                    renderCascadingSelectors(tree, currentFullPath);
                } else if (hasSubFolders) {
                    hiddenInput.value = "";
                    hint.innerText = "⚠️ Select next category...";
                    hint.className = "text-xs text-yellow-500 mt-1";
                    renderCascadingSelectors(tree, newParts.join('/'));
                } else {
                    hiddenInput.value = currentFullPath;
                    const count = countJsonFiles(nextNode);
                    hint.innerText = `📂 Folder: ${val} (${count} quizzes)`;
                    hint.className = "text-xs text-blue-400 mt-1";
                    renderCascadingSelectors(tree, currentFullPath);
                }
            }
        };
        container.appendChild(wrapper);
        wrapper.appendChild(select);
        const currentVal = selectedParts[level];
        if (currentVal && currentVal !== 'ai' && currentNode.children[currentVal]) {
            createSelect(level + 1, currentNode.children[currentVal]);
        }
    };
    createSelect(0, tree);
};

window.onAdaptiveModeActivated = scope => {
    if(!currentUserData||scope?.ownerId!==auth.currentUser?.uid)return;
    currentUserData.gameSettings={...currentUserData.gameSettings,sourceMode:'adaptive',adaptiveScopeId:scope.scopeId};
    const select=document.getElementById('set-source-mode');if(select)select.value='adaptive';
    window.toggleSourceMode();syncSoloQuestionCache();
    window.dispatchEvent(new CustomEvent('qingyun:adaptive-mode-activated'));
};
window.refreshAdaptiveRewardStats=async()=>{
    const owner=auth.currentUser?.uid,player=currentUserData;if(!owner||!player)return;
    try{const snap=await getDoc(doc(db,'users',owner));if(auth.currentUser?.uid!==owner||currentUserData!==player||!snap.exists())return;
      const fresh=snap.data().stats;if(!fresh)return;
      for(const k of ['totalScore','gold','totalAnswered','totalCorrect'])if(Number.isFinite(fresh[k]))player.stats[k]=fresh[k];
      updateUIStats();
    }catch(error){console.warn('[Adaptive reward refresh]',error?.code||'unavailable');}
};
window.toggleSourceMode = () => {
    const mode = document.getElementById('set-source-mode').value;
    const bankContainer = document.getElementById('bank-source-container');
    document.getElementById('comprehensive-source-container')?.classList.toggle('hidden', mode !== 'random');
    window.renderSelectedUnitsList?.();
    const focusedContainer = document.getElementById('focused-source-container');
    
    if (mode === 'bank') {
        bankContainer.classList.remove('hidden');
        focusedContainer.classList.add('hidden');
    } else if (mode === 'focused') {
        bankContainer.classList.add('hidden');
        focusedContainer.classList.remove('hidden');
    } else {
        bankContainer.classList.add('hidden');
        focusedContainer.classList.add('hidden');
    }
};

async function updateSettingsInputs() {
    // Bind button/email follow provider-link success even without a new UID.
    syncAccountBindingUI();
    if (currentUserData && currentUserData.profile) {
        document.getElementById('set-display-name').value = currentUserData.displayName || "";
        document.getElementById('set-level').value = currentUserData.profile.educationLevel || '';
        document.getElementById('set-strong').value = currentUserData.profile.strongSubjects || "";
        document.getElementById('set-weak').value = currentUserData.profile.weakSubjects || "";
        const difficultyInput=document.getElementById("set-difficulty");
        if(difficultyInput)difficultyInput.value=currentUserData.gameSettings?.difficulty||"auto";
        window.resetPersonalProfileAutosave?.();
        
        // The scope picker starts in focused mode until the player saves a
        // preference. A previously saved random or bank choice still wins.
        const settings = currentUserData.gameSettings || { sourceMode: 'focused', source: 'ai', difficulty: 'medium', focusedUnits: [] };
        
        const sourceModeSelect = document.getElementById('set-source-mode');
        if(sourceModeSelect) {
            sourceModeSelect.value = settings.sourceMode || 'focused';
            window.toggleSourceMode();
        }

        // 初始化題庫選擇
        const hiddenInput = document.getElementById('set-source-final-value');
        const hint = document.getElementById('bank-selection-hint');
        if (hiddenInput) {
            hiddenInput.value = settings.source || 'ai';
            if(settings.source === 'ai') {
                hint.innerText = "出題模式：智慧出題";
                hint.className = "text-xs text-green-400 mt-1";
            } else {
                hint.innerText = `Selected: ${(settings.source||'').replace('.json', '')}`;
                hint.className = "text-xs text-blue-400 mt-1";
            }
            try {
                const res = await fetch('/api/banks');
                const data = await res.json();
                if (data.files && Array.isArray(data.files)) {
                    allBankFiles = [...new Set(data.files)];
                    bankAvailability = new Map((data.banks || []).map(bank => [bank.file, bank]));
                    const tree = buildPathTree(allBankFiles);
                    renderCascadingSelectors(tree, settings.source || 'ai');
                }
            } catch (e) { console.error("Error loading banks", e); }
        }

        // 初始化專注練習清單
        window.soloSelectedUnits = window.QAReadingScope.normalizeFocusedUnits((Array.isArray(settings.focusedUnits) ? settings.focusedUnits : []).filter(u => String(u?.path || '').split('/')[0] !== '資訊科技'),currentUserData.profile?.educationLevel);
        window.renderSelectedUnitsList();
        try {
            const res = await fetch('/api/units');
            const data = await res.json();
            if (data.files && Array.isArray(data.files)) {
                const tree = buildPathTree(data.files);
                renderSoloUnitSelectors(tree, "");
            }
        } catch (e) {
            console.error("Failed to load units", e);
        }
    }
}

async function getCleanSubjects(rawText) {
    if (!rawText) return "";
    try {
        const response = await fetch('/api/analyze-subjects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: rawText }) });
        const data = await response.json();
        return data.subjects;
    } catch (e) { return rawText; }
}

// Personal fields save independently of the unsaved curriculum selector.
const personalFields={
    'set-display-name':'displayName','set-level':'profile.educationLevel',
    'set-strong':'profile.strongSubjects','set-weak':'profile.weakSubjects',
    'set-difficulty':'gameSettings.difficulty'
};
let personalOwner='',personalTimer=null,personalFlight=null;
const personalPending=new Map();
const personalComposing=new Set();
function personalSavedValue(id,player=currentUserData){
    return String(id==='set-display-name'?player?.displayName||'':
        id==='set-difficulty'?player?.gameSettings?.difficulty||'auto':
        player?.profile?.[personalFields[id]?.split('.')[1]]||'');
}
function personalStatus(message,error=false){
    const node=document.getElementById('personal-profile-save-status');
    if(node){node.textContent=message;node.dataset.state=error?'error':'normal';}
}
window.resetPersonalProfileAutosave=()=>{
    const uid=auth.currentUser?.uid||'';
    if(uid===personalOwner&&currentUserData)return;
    clearTimeout(personalTimer);personalTimer=null;
    personalOwner=currentUserData?uid:'';personalPending.clear();personalComposing.clear();
    personalStatus('變更將自動儲存');
};
async function persistPersonalField(id,raw,uid){
    const player=currentUserData;
    const current=()=>auth.currentUser?.uid===uid&&currentUserData===player&&personalOwner===uid;
    if(!current())return;
    const value=String(raw).trim();
    if(value===personalSavedValue(id,player))return;
    let saved=value;
    if(id==='set-display-name'){
        if(!value)throw Error('玩家名稱不能為空');
        if(typeof window.updatePlayerDisplayName!=='function')throw Error('名稱功能尚未就緒');
        saved=await window.updatePlayerDisplayName(value);
    }else{
        if(id==='set-strong'||id==='set-weak'){
            const normalized=await getCleanSubjects(value);
            saved=typeof normalized==='string'?normalized:value;
        }
        if(!current())return;
        const key=personalFields[id],gradeChanged=id==='set-level'&&saved!==personalSavedValue(id,player);
        await updateDoc(doc(db,'users',uid),{[key]:saved,...(gradeChanged?{questionScopeExclusions:null}:{})});
        if(!current())return;
        if(id==='set-difficulty'){player.gameSettings??={};player.gameSettings.difficulty=saved;}
        else {player.profile??={};player.profile[key.split('.')[1]]=saved;}
        if(gradeChanged){player.questionScopeExclusions=null;pendingQuizScopeExclusions=null;}
        if(gradeChanged||id==='set-weak'){
            currentBankData=null;localStorage.removeItem('currentQuiz');syncSoloQuestionCache();fillBuffer();
        }
        window.dispatchEvent(new CustomEvent('xiuxian:quest-progress-updated'));
    }
    if(!current())return;
    const field=document.getElementById(id);
    // Never overwrite a newer edit that arrived during normalization or review.
    if(field&&field.value===raw&&!personalPending.has(id))field.value=saved;
}
window.flushPersonalProfileAutosave=async()=>{
    clearTimeout(personalTimer);personalTimer=null;
    if(personalFlight){await personalFlight;return !personalPending.size;}
    if(!personalOwner||personalOwner!==auth.currentUser?.uid||!personalPending.size)return true;
    const uid=personalOwner;
    const work=async()=>{
        let errorMessage='';
        while(personalOwner===uid&&auth.currentUser?.uid===uid&&personalPending.size){
            const batch=[...personalPending];personalPending.clear();
            const failed=[];
            for(const [id,value] of batch){
                if(personalOwner!==uid||auth.currentUser?.uid!==uid)break;
                if(personalComposing.has(id)){failed.push([id,value]);continue;}
                personalStatus('正在自動儲存…');
                try{await persistPersonalField(id,value,uid);}
                catch(error){failed.push([id,value]);errorMessage=String(error?.message||'請檢查網路後再試');}
            }
            if(personalOwner!==uid||auth.currentUser?.uid!==uid)return false;
            if(failed.length){
                for(const [id,value] of failed)if(!personalPending.has(id))personalPending.set(id,value);
                personalStatus('尚未儲存：'+(errorMessage||'請完成輸入'),true);return false;
            }
        }
        if(personalOwner===uid)personalStatus('已自動儲存');
        return true;
    };
    personalFlight=work();
    try{return await personalFlight;}finally{personalFlight=null;}
};
function queuePersonalProfile(field,immediate=false){
    if(!field||!Object.hasOwn(personalFields,field.id)||personalComposing.has(field.id)||!currentUserData||!auth.currentUser?.uid)return;
    if(personalOwner!==auth.currentUser.uid)window.resetPersonalProfileAutosave();
    if(!personalOwner)return;
    personalPending.set(field.id,field.value);personalStatus('變更將自動儲存');
    clearTimeout(personalTimer);
    if(immediate)void window.flushPersonalProfileAutosave();
    else personalTimer=setTimeout(()=>void window.flushPersonalProfileAutosave(),900);
}
document.addEventListener('compositionstart',e=>{if(Object.hasOwn(personalFields,e.target?.id))personalComposing.add(e.target.id);});
document.addEventListener('compositionend',e=>{if(!Object.hasOwn(personalFields,e.target?.id))return;personalComposing.delete(e.target.id);queuePersonalProfile(e.target);});
document.addEventListener('input',e=>{if(!e.isComposing)queuePersonalProfile(e.target);});
document.addEventListener('change',e=>queuePersonalProfile(e.target,true));
document.addEventListener('focusout',e=>{if(Object.hasOwn(personalFields,e.target?.id)&&personalPending.size&&!personalComposing.has(e.target.id))void window.flushPersonalProfileAutosave();});
window.addEventListener('online',()=>void window.flushPersonalProfileAutosave());
window.addEventListener('beforeunload',e=>{if(personalPending.size||personalFlight){e.preventDefault();e.returnValue='';}});

window.saveProfile = async (triggerButton = null) => {
    const scopeOnly=!!triggerButton?.matches?.('button');
    if(scopeOnly)await window.flushPersonalProfileAutosave?.();
    const displayName = scopeOnly?currentUserData.displayName:document.getElementById('set-display-name').value.trim();
    const level = scopeOnly?currentUserData.profile.educationLevel||'':document.getElementById('set-level').value;
    const rawStrong = document.getElementById('set-strong').value;
    const rawWeak = document.getElementById('set-weak').value;
    const sourceMode = document.getElementById('set-source-mode').value;
    const source = document.getElementById('set-source-final-value').value; 

    if (!scopeOnly&&!displayName) { alert("名稱不能為空！"); return false; }
    if (sourceMode === 'adaptive' && (!currentUserData?.gameSettings?.adaptiveScopeId || currentUserData.gameSettings.sourceMode!=='adaptive')) { alert('請先於自適應範圍設定中啟用已儲存的範圍。'); return false; }
    if (sourceMode === 'bank' && (!source || source === 'ai')) { alert("請選擇題庫檔案！"); return false; }
    if (sourceMode === 'focused' && (!window.soloSelectedUnits || window.soloSelectedUnits.length === 0)) { alert("請至少加入一個單元！"); return false; }

    // The profile and scope cards have separate save buttons. Display progress
    // on the button the player actually pressed without changing persistence.
    const btn = triggerButton?.matches?.('button')
        ? triggerButton : document.querySelector('button[onclick="saveProfile()"]');
    if (btn) { btn.innerText = "儲存中…"; btn.disabled = true; }
    
    const cleanStrong = scopeOnly?currentUserData.profile.strongSubjects:await getCleanSubjects(rawStrong);
    const cleanWeak = scopeOnly?currentUserData.profile.weakSubjects:await getCleanSubjects(rawWeak);
    if(!scopeOnly){document.getElementById('set-strong').value = cleanStrong;document.getElementById('set-weak').value = cleanWeak;}
    
    const scopeSignature = (settings, grade) => JSON.stringify([
        settings?.sourceMode || 'random', String(grade || ''),
        (Array.isArray(settings?.focusedUnits) ? settings.focusedUnits : [])
          .map(unit => JSON.stringify([unit.path || '',unit.detail || '',[...(unit.sub_topics || [])].sort()])).sort()
    ]);
    const oldScopeSignature = scopeSignature(currentUserData.gameSettings, currentUserData.profile.educationLevel);
    const newSettings = { 
        sourceMode: sourceMode,
        ...(currentUserData.gameSettings?.difficulty?{difficulty:currentUserData.gameSettings.difficulty}:{}),
        ...(sourceMode==='adaptive'?{adaptiveScopeId:currentUserData.gameSettings.adaptiveScopeId}:{}),
        source: source, 
        focusedUnits: window.QAReadingScope.normalizeFocusedUnits([...(window.soloSelectedUnits || [])].filter(u => String(u?.path || '').split('/')[0] !== '資訊科技'),level)
    };

    const selectionChanged = oldScopeSignature !== scopeSignature(newSettings,level);
    await updateDoc(doc(db, "users", auth.currentUser.uid), {
        ...(selectionChanged ? {"questionScopeExclusions": null} : {}),
        ...(!scopeOnly?{"displayName":displayName,"profile.educationLevel":level,"profile.strongSubjects":cleanStrong,"profile.weakSubjects":cleanWeak}:{}),
        "gameSettings": newSettings 
    });
    
    if(!scopeOnly){currentUserData.displayName = displayName;
    currentUserData.profile.educationLevel = level;
    currentUserData.profile.strongSubjects = cleanStrong;
    currentUserData.profile.weakSubjects = cleanWeak;} 
    currentUserData.gameSettings = newSettings;
    if (selectionChanged) {
        currentUserData.questionScopeExclusions = null;
        pendingQuizScopeExclusions = null;
    }
    window.dispatchEvent(new CustomEvent('xiuxian:quest-progress-updated'));
    
    // 更新畫面上方顯示的名稱
    const userInfoEl = document.getElementById('user-info');
    if (userInfoEl) userInfoEl.innerHTML = `<i class="fa-solid fa-user-astronaut"></i> ${escapeHtml(displayName)}`;

    currentBankData = null; 
    localStorage.removeItem('currentQuiz'); 
    syncSoloQuestionCache();
    fillBuffer();
    
    if (btn) {
        const originalLabel = btn.id === 'dongfu-scope-save' ? '儲存出題範圍' : '更新設定';
        btn.innerText = "已儲存！";
        setTimeout(() => {
            if (!btn.isConnected) return;
            btn.textContent = originalLabel;
            btn.disabled = false;
        }, 2000);
    }
    return true;
};

// ==========================================
//  出題核心 (AI / 題庫 - 支援資料夾混合)
// ==========================================
function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

// 依答題足跡提供非細觀念出題流程的診斷難度。
function getSmartDifficulty(subject = '') {
    return window.QAAdaptiveLearningRules.generalDifficulty(currentUserData?.stats, subject);
}

function checkSoloQuestionStock() {
    if (!auth.currentUser?.uid || !currentUserData || !window.__xiuxianFeaturesReady ||
        !window.__xiuxianMigrationApproved) return;
    void fillBuffer();
}
// Keep stock ready while the player is on any page, including after onboarding,
// remote scope changes and a temporary generation/network failure.
window.addEventListener('xiuxian:quest-progress-updated', checkSoloQuestionStock);
window.addEventListener('online', checkSoloQuestionStock);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkSoloQuestionStock();
});
setInterval(checkSoloQuestionStock, 30000);

function pendingSoloChallenge() {
    const rules = window.QAAdaptiveLearningRules;
    const raw = currentUserData?.stats?.adaptiveLearningV1;
    const selected = currentUserData?.gameSettings?.focusedUnits || [];
    if (!rules || currentUserData?.gameSettings?.sourceMode !== 'focused') return null;
    const candidates = Object.keys(raw?.scopes || {})
        .map(id => [id, rules.scopeState(raw, id)])
        .filter(([, state]) => rules.earlyChallenge(state).length)
        .sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
    const signature = value => JSON.stringify([value?.path, value?.detail || '', [...(value?.sub_topics || [])].sort()]);
    for (const [id, state] of candidates) {
        const unit = adaptiveSoloUnits.get(id) || soloQuestionCache.getQueue()
            .find(item => item?.adaptive?.scopeId === id)?.adaptive?.scope;
        if (unit && selected.some(value => signature(value) === signature(unit))) {
            return { id, unit, concepts: rules.earlyChallenge(state) };
        }
    }
    return null;
}

function matchesSoloChallenge(quiz, challenge) {
    const meta = quiz?.adaptive;
    return !!challenge && meta?.scopeId === challenge.id && meta.role === 'challenge' &&
        meta.difficulty === 'hard' && challenge.concepts.includes(meta.conceptId);
}

async function fillBuffer({ firstReady = false } = {}) {
    if(currentUserData?.gameSettings?.sourceMode==='adaptive')return;
    const scope = syncSoloQuestionCache();
    const uid = auth.currentUser?.uid || '';
    const revision = soloCacheRevision;
    if (isFetchingBuffer) return firstReady ? bufferNextQuestionPromise : bufferFillPromise;
    const aiStudy = currentUserData?.gameSettings?.sourceMode !== 'bank';
    const bufferSize = aiStudy ? 10 : BUFFER_SIZE;
    // Only the free-practice page uses the five-question lock. PvE and the
    // shared queue retain their original selection policy.
    const locked = typeof freePracticeSession !== 'undefined' ? activeFreePracticeRange() : null;
    const stockCount = () => locked ? [soloQuestionCache.getActive(),...soloQuestionCache.getQueue()].filter(q=>!q?.extendedPractice && freePracticeRangeKey(q)===locked.key).length : soloQuestionCache.pendingCount();
    const stockLimit = () => locked ? (activeFreePracticeRange()?.key===locked.key ? 5-soloQuestionCache.getPracticeGroup().answered : 0) : bufferSize;
    const candidate = pendingSoloChallenge();
    const challenge = !locked || (candidate?.unit && focusedPracticeKey(candidate.unit)===locked.key) ? candidate : null;
    const needsChallenge = () => challenge && stockLimit()>0 && soloQuestionCache.pendingCount() <= bufferSize &&
        ![soloQuestionCache.getActive(), ...soloQuestionCache.getQueue()].some(quiz => matchesSoloChallenge(quiz, challenge));
    const current = () => soloQuestionCache.isCurrent(uid, scope) && auth.currentUser?.uid === uid &&
        soloQuestionScope() === scope && soloCacheRevision === revision;
    if (!locked) {
        if (!scope || !uid || (soloQuestionCache.pendingCount() >= bufferSize && !needsChallenge())) return;
    } else if (!scope || !uid || (stockCount() >= stockLimit() && !needsChallenge())) return;
    isFetchingBuffer = true;
    let ready;
    const renew = () => { bufferNextQuestionPromise = new Promise(resolve => { ready = resolve; }); };
    const signalNext = () => { const previous = ready; renew(); previous?.(); };
    renew();
    bufferFillPromise = (async () => {
        try {
            while ((stockCount() < stockLimit() || needsChallenge()) && current()) {
                const target = needsChallenge() ? challenge : null;
                const cold = aiStudy && !target && stockCount() === 0;
                // Prioritize the first question; subsequent independent slots can run concurrently.
                const stock=stockCount();
                // Preserve first-ready and low-stock speed, limit bursts when stock is ample.
                const focusedWidth=currentUserData?.gameSettings?.sourceMode==='focused'&&stock>=6?2:3;
                const width = aiStudy && !cold && !target ? Math.min(focusedWidth,stockLimit()-stock) : 1;
                let added = 0, challengeMiss = false;
                await Promise.all(Array.from({length:width},(_,slot)=>(async()=>{
                    try {
                        const question = await fetchOneQuestion(locked?.unit || target?.unit, aiStudy ? {slot,warmup:cold} : undefined, locked);
                        // Do not insert old-account/range results, or duplicate solving skeletons from a concurrent wave.
                        if (!soloQuestionCache.isCurrent(uid, scope) || auth.currentUser?.uid !== uid ||
                            soloQuestionScope() !== scope || soloCacheRevision !== revision) return;
                        const template = question?.meta?.template_id;
                        const recent = [...soloQuestionCache.getQueue(),soloQuestionCache.getActive(),...soloQuestionCache.getHistory().slice(-18)];
                        if (aiStudy && template && recent.some(q=>(q?.meta?.template_id||q?.template_id)===template)) return;
                        const followups=question.readingFollowups||[];delete question.readingFollowups;
                        if (!soloQuestionCache.append(question)) return;
                        added++;
                        for(const next of followups)if(soloQuestionCache.append(next))added++;
                        quizBuffer = soloQuestionCache.getQueue();
                        if (target && !matchesSoloChallenge(question, target)) challengeMiss = true;
                        signalNext();
                    } catch(e) { console.warn('Background fetch failed',e); }
                })()));
                if (!added || challengeMiss) break;
            }
        } finally {
            isFetchingBuffer = false;
            bufferFillPromise = null;
            bufferNextQuestionPromise = null;
            ready?.();
            if (auth.currentUser?.uid && currentUserData &&
                (soloCacheRevision !== revision || soloQuestionScope() !== scope)) {
                syncSoloQuestionCache();
                void fillBuffer();
            }
        }
    })();
    return firstReady ? bufferNextQuestionPromise : bufferFillPromise;
}

function refreshAdaptiveSoloStock(meta) {
    if (meta.scopeId && meta.scope) adaptiveSoloUnits.set(meta.scopeId, meta.scope);
    const uid = auth.currentUser?.uid, scope = soloQuestionScope();
    const refill = () => {
        if (uid === auth.currentUser?.uid && scope === soloQuestionScope()) void fillBuffer();
    };
    if (bufferFillPromise) void bufferFillPromise.then(refill);
    else refill();
}

// Ordinary study and PvE draw from the same account/range queue.
async function takeSoloQuestion({ isCurrent = () => true, onEmpty = () => {}, grouped = false } = {}) {
    if (grouped) return takeGroupedSoloQuestion({isCurrent,onEmpty});
    const scope = syncSoloQuestionCache();
    const uid = auth.currentUser?.uid;
    const revision = soloCacheRevision;
    const current = () => isCurrent() && auth.currentUser?.uid === uid &&
        soloCacheRevision === revision && soloQuestionScope() === scope;
    if (!scope || !uid || !current()) return null;

    const challenge = pendingSoloChallenge();
    const takeNext = () => soloQuestionCache.takeNext(quiz => matchesSoloChallenge(quiz, challenge));
    let quiz = takeNext();
    if (!quiz) onEmpty();
    if (!quiz && isFetchingBuffer) {
        while (!quiz && isFetchingBuffer) {
            await fillBuffer({ firstReady: true });
            if (!current()) return null;
            quiz = takeNext();
        }
    }
    if (!quiz) {
        const generated = await fetchOneQuestion(challenge?.unit, {slot:0,warmup:!challenge});
        if (!current()) return null;
        quiz = takeNext();
        const followups=generated.readingFollowups||[];delete generated.readingFollowups;
        if (quiz) soloQuestionCache.append(generated);
        else {
            soloQuestionCache.setActive(generated);
            quiz = generated;
        }
        for(const next of followups)soloQuestionCache.append(next);
    }
    soloDraws.set(quiz, revision);
    quizBuffer = soloQuestionCache.getQueue();
    void fillBuffer();
    return quiz;
}

// Strict free-practice draw: a missing same-range question waits or generates
// within the lock, never falls back to another range in the shared queue.
async function takeGroupedSoloQuestion({isCurrent=()=>true,onEmpty=()=>{}}={}) {
    const scope=syncSoloQuestionCache(), uid=auth.currentUser?.uid, revision=soloCacheRevision;
    const current=()=>isCurrent() && auth.currentUser?.uid===uid && soloCacheRevision===revision && soloQuestionScope()===scope;
    if (!scope || !uid || !current()) return null;
    const range=chooseFreePracticeRange();
    if (!range) throw Error('請先選擇可練習的範圍。');
    const matches=q=>!q?.extendedPractice && freePracticeRangeKey(q)===range.key;
    const draw=()=>soloQuestionCache.takeMatching(matches);
    let quiz=draw();
    if (!quiz) onEmpty();
    while (!quiz && isFetchingBuffer) {
        await fillBuffer({firstReady:true});
        if (!current()) return null;
        quiz=draw();
    }
    for (let attempt=0; !quiz && attempt<3; attempt++) {
        const generated=await fetchOneQuestion(range.unit,{slot:0,warmup:attempt===0},range);
        if (!current()) return null;
        if (!matches(generated)) throw Error('題目不符合本組範圍，請重新取題。');
        const followups=generated.readingFollowups||[];delete generated.readingFollowups;
        soloQuestionCache.append(generated);
        for (const next of followups) if(matches(next)) soloQuestionCache.append(next);
        quiz=draw();
    }
    if (!quiz) throw Error('本組暫無可用的新題目，請稍後重試。');
    soloDraws.set(quiz,revision);
    quizBuffer=soloQuestionCache.getQueue();
    void fillBuffer();
    return quiz;
}

window.QASoloQuestionQueue = Object.freeze({
    take: takeSoloQuestion,
    // Publish only unanswered queued questions; the server validates every
    // signed receipt or canonical bank ID and never trusts local answer data.
    sparringBuffer() {
        syncSoloQuestionCache();
        if(currentUserData?.gameSettings?.sourceMode==='adaptive')return [];
        return soloQuestionCache.getQueue().filter(q=>!q.recoveryOrigin&&!q.extendedPractice&&!q.adaptive?.focusedFollowup&&q.adaptive?.role!=='challenge')
          .map(q=>q.bankQuestionId?{bankQuestionId:q.bankQuestionId}:q.soloProof?{proof:q.soloProof,question:q.data.q,options:q.data.opts}:null)
          .filter(Boolean).slice(0,10);
    },
    async publishSparringBuffer(roomId,seatId) {
        const uid=auth.currentUser?.uid;
        if(!uid)return;
        const items=window.QASoloQuestionQueue.sparringBuffer();
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
        try{
            const response=await authenticatedMainFetch('/api/sparring/buffer',{method:'POST',body:JSON.stringify({roomId,seatId,items}),signal:controller.signal});
            if(!response.ok)throw Error('切磋題目緩衝尚未同步');
        }finally{clearTimeout(timer);}
    },
    isCurrent(quiz) {
        syncSoloQuestionCache();
        return !!quiz && soloDraws.get(quiz) === soloCacheRevision && !!auth.currentUser?.uid;
    },
    refreshUnverified() {
        soloQuestionCache.discardUnverified();
        void fillBuffer();
    },
    persist(quiz) {
        syncSoloQuestionCache();
        return soloQuestionCache.persistActive(quiz);
    },
    consume(quiz) {
        syncSoloQuestionCache();
        if (soloDraws.get(quiz) !== soloCacheRevision || !auth.currentUser?.uid) return;
        soloDraws.delete(quiz);
        if (soloQuestionCache.getActive() === quiz) soloQuestionCache.consumeActive({ remember: true });
        else soloQuestionCache.remember(quiz);
        if (window.currentActiveQuiz === quiz) window.currentActiveQuiz = null;
        quizBuffer = soloQuestionCache.getQueue();
        void fillBuffer();
    }
});

// ==========================================
//  Quiz UI Logic
// ==========================================
window.startQuizFlow = async function startSoloQuizFlow(isNewSession = false) {
    if(currentUserData?.gameSettings?.sourceMode==='adaptive'){
        if(trialQuestionSession){switchToPage('page-quiz');showTrialQuestionStatus('自適應戰鬥題尚未接入回合驗證；請返回並改用其他出題模式。',()=>trialQuestionSession?.back());return;}
        switchToPage('page-quiz');await window.QAAdaptiveGameMode.open();return;
    }
    window.QAAdaptiveGameMode?.close();
    if (!soloSession.active && !isNewSession) {
        // 直接默認啟動無限模式
        soloSession = {
            active: true,
            mode: 'infinite',
            correctCount: 0,
            wrongCount: 0,
            history: []
        };
    }

    switchToPage('page-quiz');
    document.getElementById('trial-question-status')?.remove?.();
    
    document.getElementById('quiz-container').classList.add('hidden');
    document.getElementById('feedback-section').classList.add('hidden');
    document.getElementById('correction-growth-feedback')?.remove?.();
    document.getElementById('btn-giveup').classList.remove('hidden');

    const progressPanel = document.getElementById('solo-progress-panel');
    if (progressPanel) {
        progressPanel.classList.remove('hidden');
        document.getElementById('solo-correct-count').innerText = soloSession.correctCount;
        document.getElementById('solo-wrong-count').innerText = soloSession.wrongCount;
    }

    window.quizStartTime = Date.now();
    const scope = syncSoloQuestionCache();
    const uid = auth.currentUser?.uid || '';
    const opening = ++soloQuizOpenSerial;
    if (!scope || !uid) return;

    // 返回題面時沿用尚未完成的延伸題，包含已停止延伸但尚未答完的本題。
    const activeQuiz = window.currentActiveQuiz;
    if (activeQuiz?.extendedPractice && !answeredSoloQuizzes.has(activeQuiz)) {
        displaySoloQuiz(activeQuiz);
        return;
    }

    // 訂正題只在取新題時插隊；保留既有待答題與一般預取題。
    if (!isGroupedFreePractice() && !soloQuestionCache.getActive() && window.hasReadySoloCorrection?.()) {
        const correction = soloQuestionCache.takeNext();
        quizBuffer = soloQuestionCache.getQueue();
        window.currentActiveQuiz = correction;
        displaySoloQuiz(correction);
        void fillBuffer();
        return;
    }

    if (extendedPracticeState.active) {
        document.getElementById('quiz-loading').classList.remove('hidden');
        globalThis.QAQuestionPresentation.setLearningStatus(document.getElementById('loading-text'),'generating',`正在生成「${extendedPracticeState.knowledgePoint}」延伸練習…`);
        try {
            const q = await fetchExtendedPracticeQuestion();
            if (opening !== soloQuizOpenSerial || auth.currentUser?.uid !== uid) return;
            window.currentActiveQuiz = q;
            displaySoloQuiz(q);
            return;
        } catch (error) {
            if (opening !== soloQuizOpenSerial || auth.currentUser?.uid !== uid) return;
            console.error('[Extended Practice]', error);
            void window.trackPlayerAnalytics?.('question_load_failed', { mode: 'solo' });
            extendedPracticeState.active = false;
            document.getElementById('btn-extended-practice-stop')?.classList.add('hidden');
            window.showToast?.('延伸練習出題失敗，已回到原本練習。');
        }
    }

    try {
        const quiz = await takeSoloQuestion({
            grouped: isGroupedFreePractice(),
            isCurrent: () => opening === soloQuizOpenSerial,
            onEmpty: () => {
                document.getElementById('quiz-loading').classList.remove('hidden');
                globalThis.QAQuestionPresentation.setLearningStatus(document.getElementById('loading-text'),'preparing','正在填充題庫中');
            }
        });
        if (opening !== soloQuizOpenSerial || auth.currentUser?.uid !== uid) return;
        if (!quiz) {
            if (soloQuestionScope() !== scope) {
                syncSoloQuestionCache();
                void startSoloQuizFlow();
            }
            return;
        }
        window.currentActiveQuiz = quiz;
        displaySoloQuiz(quiz);
    } catch (error) {
        if (opening !== soloQuizOpenSerial || auth.currentUser?.uid !== uid) return;
        console.error(error);
        void window.trackPlayerAnalytics?.('question_load_failed', { mode: 'solo' });
        // Retrying a replacement must never leave the study page.
        document.getElementById('quiz-loading')?.classList.add('hidden');
        showTrialQuestionStatus(error.message, () => startSoloQuizFlow(), !!trialQuestionSession);
    }

};

// ==========================================
// 🆕 單人模式選擇與啟動邏輯
// ==========================================

// ==========================================
// 🆕 單人模式選擇與啟動邏輯 (支援複選與資料夾)
// ==========================================

//🔥 全域變數新增：儲存已選清單與目前正在瀏覽的項目
window.soloSelectedUnits = []; 
window.currentBrowsingUnit = null; 
window.soloSelectedUnitDetail = ""; 

//🔥 修改：國中單元多階層遞迴選擇器，全面支援新版學科 JSON 結構 (如 chinese.json, english.json)
window.renderSoloUnitSelectors = async (tree, currentPath) => {
    const container = document.getElementById('solo-unit-selectors-container');
    const hint = document.getElementById('solo-unit-hint');
    const btnAdd = document.getElementById('btn-add-unit');
    if (!container) return;
    
    container.innerHTML = ''; 
    let selectedParts = currentPath ? currentPath.split('/') : [];

    const createSelect = async (level, currentNode) => {
        const select = document.createElement('select');
        select.className = "w-full bg-slate-900/50 border border border-slate-600 text-white rounded-lg p-2 text-xs outline-none focus:border-cyan-500 mb-2 cursor-pointer";
        
        const defaultOpt = document.createElement('option');
        defaultOpt.value = "";
        defaultOpt.innerText = level === 0 ? "-- 選擇學科 --" : "-- 選擇學期/章節 --";
        defaultOpt.disabled = true;
        if (!selectedParts[level]) defaultOpt.selected = true;
        select.appendChild(defaultOpt);

        Object.keys(currentNode.children).forEach(key => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.innerText = key.replace('.json', '');
            if (selectedParts[level] === key) opt.selected = true;
            select.appendChild(opt);
        });

        select.onchange = (e) => {
            const val = e.target.value;
            const newParts = selectedParts.slice(0, level);
            newParts.push(val);
            const newPath = newParts.join('/');
            
            window.soloSelectedUnitDetail = ""; 
            window.currentBrowsingUnit = { path: newPath, detail: "", sub_topics: [] }; 
            
            hint.innerText = `✅ 目錄：${newPath.replace('.json', '')}`;
            hint.className = "text-[10px] text-cyan-400 font-mono truncate max-w-[200px] inline-block";
            btnAdd.classList.remove('hidden');

            renderSoloUnitSelectors(tree, newPath);
        };
        container.appendChild(select);

        const currentVal = selectedParts[level];
        if (currentVal && currentNode.children[currentVal]) {
            const nextNode = currentNode.children[currentVal];
            if (nextNode.type === 'file') {
                await renderInnerUnitSelect(nextNode.fullPath);
            } else {
                await createSelect(level + 1, nextNode);
            }
        }
    };

    //🔥 內部優化函式：支援讀取全新結構化的國文、英文、數學等學科 JSON 檔
    async function renderInnerUnitSelect(filePath) {
        try {
            const res = await fetch(`/middle_school_unit_name/${filePath}`);
            if (!res.ok) throw new Error("File not found");
            const units = await res.json();

            const select = document.createElement('select');
            select.className = "w-full bg-slate-900/50 border border border-cyan-500/50 text-cyan-200 rounded-lg p-2 text-xs outline-none mb-2 animate-pulse cursor-pointer";
            const defaultOpt = document.createElement('option');
            defaultOpt.value = "";
            defaultOpt.innerText = "-- 選擇具體單元 (選填) --";
            defaultOpt.selected = !window.soloSelectedUnitDetail;
            select.appendChild(defaultOpt);

            //🔥 同步支援兩種格式：舊版物件陣列 [{name: 'xxx'}] 與 新版具有主鍵的單元結構
            units.forEach(u => {
                const opt = document.createElement('option');
                // 兼容 u.name (舊版) 或 u.unit / u.title (全新版本結構)
                const unitName = u.name || u.unit || u.title || (typeof u === 'string' ? u : "");
                if (!unitName) return;

                opt.value = unitName;
                opt.innerText = unitName;
                if (window.soloSelectedUnitDetail === unitName) opt.selected = true;
                select.appendChild(opt);
            });

            select.onchange = (e) => {
                const val = e.target.value;
                if (!val) {
                    window.soloSelectedUnitDetail = "";
                    window.currentBrowsingUnit = { path: filePath, detail: "", sub_topics: [] };
                    hint.innerText = `✅ 目錄：${filePath.replace('.json', '')}`;
                } else {
                    window.soloSelectedUnitDetail = val;
                    // 尋找對應的單元物件以抓取對應的知識點 (details 或 sub_topics)
                    const selectedUnit = units.find(u => (u.name === val || u.unit === val || u.title === val));
                    //🔥 智慧映射：將新版 JSON 的 details 欄位自動映射為前端出題所需的 sub_topics
                    const rawTopics = selectedUnit ? (selectedUnit.sub_topics || selectedUnit.details || []) : [];
                    
                    window.currentBrowsingUnit = { 
                        path: filePath, 
                        detail: val, 
                        sub_topics: Array.isArray(rawTopics) ? rawTopics : [rawTopics]
                    };
                    hint.innerText = `✅ 單元：${val}`;
                }
                hint.className = "text-[10px] text-green-400 font-mono truncate max-w-[200px] inline-block";
                btnAdd.classList.remove('hidden');
            };
            container.appendChild(select);
        } catch (e) {
            console.error("[JSON-Error] 讀取學科單元檔案失敗:", e);
        }
    }
    await createSelect(0, tree);
};

//🔥 新增：加入選定項目至清單
window.addCurrentUnitToSelection = () => {
    if (!window.currentBrowsingUnit) return;
    if (!window.soloSelectedUnits) window.soloSelectedUnits = [];
    
    // 檢查是否已存在
    const exists = window.soloSelectedUnits.some(u => 
        u.path === window.currentBrowsingUnit.path && 
        u.detail === window.currentBrowsingUnit.detail
    );
    if (exists) {
        alert("這個單元/目錄已經在清單中了！");
        return;
    }
    
    window.soloSelectedUnits.push({ ...window.currentBrowsingUnit });
    window.renderSelectedUnitsList();
    
    // 視覺反饋
    const btn = document.getElementById('btn-add-unit');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> 成功';
    btn.classList.add('bg-green-500');
    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.classList.remove('bg-green-500');
    }, 1000);
};

//🔥 新增：從清單移除項目
window.removeSelectedUnit = (index) => {
    window.soloSelectedUnits.splice(index, 1);
    window.renderSelectedUnitsList();
};

//🔥 新增：渲染已選清單 UI
window.renderSelectedUnitsList = () => {
    const list = document.getElementById('solo-selected-units-list');
    if (!list) return;
    
    if (!window.soloSelectedUnits || window.soloSelectedUnits.length === 0) {
        list.innerHTML = '<div class="text-[10px] text-gray-500 text-center py-2 border border-dashed border-gray-600 rounded">尚未選擇，請在上方選取後點擊「加入」</div>';
        return;
    }
    
    list.innerHTML = '';
    window.soloSelectedUnits.forEach((unit, idx) => {
        const div = document.createElement('div');
        div.className = "flex justify-between items-center bg-slate-700/60 px-2 py-1.5 rounded border border-slate-600 mb-1 group hover:bg-slate-600 transition-colors";
        
        let label = unit.detail 
            ? `<span class="text-gray-400">[${unit.path.replace('.json', '')}]</span> <span class="text-cyan-200">${unit.detail}</span>` 
            : `<span class="text-cyan-200">📂 ${unit.path.replace('.json', '')} <span class="text-[9px] text-gray-400">(整個目錄)</span></span>`;
        
        div.innerHTML = `
            <div class="text-[10px] truncate w-[90%]" title="${unit.detail || unit.path}">${label}</div>
            <button onclick="removeSelectedUnit(${idx})" class="text-gray-500 hover:text-red-400 transition-colors px-1">
                <i class="fa-solid fa-xmark"></i>
            </button>
        `;
        list.appendChild(div);
    });
};

function readingFollowups(data,rankName,sourceMode,difficulty){
    return (Array.isArray(data?.readingFollowups)?data.readingFollowups:[]).slice(0,2).flatMap(item=>{
        try{
            const raw=JSON.parse(item.text);if(!raw.reading||!item.soloProof)return [];
            const opts=shuffleArray([raw.correct,...raw.wrong]);
            return [{data:{q:raw.q,opts,ans:opts.indexOf(raw.correct),exp:raw.exp},soloProof:item.soloProof,...(data.helperEvidenceEnabled===true?{helperEvidenceEnabled:true}:{}),meta:quizMetaFromRaw(raw),rank:rankName,sourceMode,badge:'🎯 '+raw.subject+' | 閱讀理解 '+raw.reading.index+'/3',learningSubject:raw.subject,learningTopic:'閱讀理解',learningDifficulty:difficulty}];
        }catch(_){return [];}
    });
}
async function fetchOneQuestion(preferredUnit, prefetch, practiceRange) {
    const settings = currentUserData.gameSettings || { sourceMode: 'random', source: 'ai', difficulty: 'auto', focusedUnits: [] };
    const rankName = getRankName(currentUserData.stats.rankLevel || 0);
    let finalDifficulty = getSmartDifficulty();

    const sourceMode = settings.sourceMode || 'random';
    if(sourceMode==='adaptive')throw Error('自適應練習使用獨立的伺服器驗證出題流程。');

    // 1. 專注練習 (AI)
    const practiceUnits = sourceMode === 'focused' ? window.QAReadingScope.normalizeFocusedUnits(settings.focusedUnits,currentUserData.profile?.educationLevel) : [];
    if (Array.isArray(practiceUnits) && practiceUnits.length > 0) {
        const randomUnit = preferredUnit || practiceUnits[Math.floor(Math.random() * practiceUnits.length)];
        const practiceRangeKey = focusedPracticeKey(randomUnit);
        const parts = randomUnit.path.split('/');
        const subject = parts[0];
        // 專注練習的年級以選定單元為準，不應被玩家的個人程度覆蓋。
        const chosenGrade = String(parts[1] || '');
        const curriculumLevel = /^[七7](?:上|下|年級)/.test(chosenGrade) ? '國中一年級'
            : /^[八8](?:上|下|年級)/.test(chosenGrade) ? '國中二年級'
            : /^[九9](?:上|下|年級)/.test(chosenGrade) ? '國中三年級'
            : /^(國小|國中|高中)[一二三四五六]年級/.test(chosenGrade) ? chosenGrade
            : (currentUserData.profile.educationLevel || '國中一年級'); 
        
        let targetTopic = randomUnit.detail || randomUnit.path.replace('.json', '');
        if (randomUnit.sub_topics && randomUnit.sub_topics.length > 0) {
            targetTopic += ` (核心考點細項：${randomUnit.sub_topics.join('、')})`;
        }
        // 高中保留數學 A/B/甲/乙；國小保留國語、生活等學科與上下學期。
        // subject 欄位沿用既有 API 的主科目，指定主題明確註記真正選定的科目。
        if ((chosenGrade.startsWith('高中') || chosenGrade.startsWith('國小')) && parts.length >= 4) {
            const studyTrack = String((randomUnit.curriculum ? parts.at(-1) : parts[3]) || subject).slice(0, 16);
            const termName = String(parts[2] || '').slice(0, 20);
            targetTopic = `${chosenGrade}／${termName}／${studyTrack}：${targetTopic}`;
        }
        targetTopic = targetTopic.slice(0, 240);

        finalDifficulty = getSmartDifficulty(subject);

        console.log(`[AI-專注出題] 學科: ${subject} | 範圍: ${targetTopic} | 難度: ${finalDifficulty}`);

        try {
            const response = await (window.QAAdaptiveLearning?.fetchQuiz || authenticatedMainFetch)("/api/generate-quiz", {
                method: "POST", 
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    subject: subject, 
                    specificTopic: targetTopic, 
                    level: curriculumLevel, 
                    rank: rankName, 
                    difficulty: finalDifficulty,
                    language: 'zh-TW',
                    knowledgeMap: currentUserData.stats.knowledgeMap || {},
                    quizSessionId: (globalThis.__xiuxianQuizBatchSession || (globalThis.__xiuxianQuizBatchSession = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)))) + '-' + (currentUserData?.uid || 'guest'),
                    ...recentSoloQuestionContext(),
                    ...adaptiveQuestionContext(randomUnit),
                    ...(['英文','國文'].includes(subject)?(soloQuestionCache.languageContext?.()||{}):{}),
                    ...(prefetch ? {focusedPrefetchSlot:prefetch.slot,focusedWarmup:prefetch.warmup===true} : {})
                })
            });
            if (!response.ok) throw new Error(`Server Error: ${response.status}`);
            const data = await response.json();
            let aiText = data.text;
            const jsonMatch = aiText.match(/\{[\s\S]*\}/);
            if (jsonMatch) aiText = jsonMatch[0];
            const rawData = JSON.parse(aiText);

            let allOptions = shuffleArray([rawData.correct, ...rawData.wrong]);
            return {
                data: { q: rawData.q, opts: allOptions, ans: allOptions.indexOf(rawData.correct), exp: rawData.exp },
                soloProof: data.soloProof,
                ...(data.helperEvidenceEnabled===true?{helperEvidenceEnabled:true}:{}),
                meta: quizMetaFromRaw(rawData),
                adaptive: rawData.adaptive,
                rank: rankName,
                sourceMode:'focused', practiceRangeKey,
                readingFollowups:readingFollowups(data,rankName,'focused',finalDifficulty).map(q=>({...q,practiceRangeKey})),
                badge: rawData.reading ? `🎯 ${subject} | 閱讀理解 ${rawData.reading.index}/3` : `🎯 ${subject} | ${rawData.sub_topic || '精選'}`,
                learningSubject:subject, learningTopic:rawData.sub_topic || '精選', learningDifficulty:rawData.adaptive?.difficulty || finalDifficulty
            };
        } catch (e) {
            console.error("[AI-出題失敗]", e);
            throw e;
        }
    } 
    // 2. 題庫練習 (原本的 file based)
    else if (sourceMode === 'bank') {
        let targetSource = settings.source;
        const bankSubject = String(targetSource || '').split('/').reverse().find(part => ['國文', '英文', '英語閱讀', '數學', '數學A', '數學B', '社會', '自然'].includes(part));
        finalDifficulty = getSmartDifficulty(({ 英語閱讀: '英文', 數學A: '數學', 數學B: '數學' })[bankSubject] || bankSubject);
        if (!currentBankData || currentBankData.sourcePath !== targetSource) {
            if (!targetSource || targetSource === 'ai') throw new Error('請先選擇要使用的題庫。');
            const response = await fetch('/api/bank-questions?source=' + encodeURIComponent(targetSource), { cache: 'no-store' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || '題庫讀取失敗，請稍後重試。');
            if (!Array.isArray(result.questions) || !result.questions.length) throw new Error('所選題庫目前沒有可作答的題目。');
            currentBankData = { sourcePath: targetSource, questions: result.questions, drawBags: {} };
        }

        const filteredQuestions = currentBankData.questions.filter(q => q.difficulty === finalDifficulty);
        const pool = filteredQuestions.length > 0 ? filteredQuestions : currentBankData.questions;
        const recentBankContext = recentSoloQuestionContext();
        const seenBankIds = new Set(recentBankContext.avoidQuestionMeta.map(item => item.bankQuestionId).filter(Boolean));
        const pendingBankIds = new Set([soloQuestionCache.getActive(), ...soloQuestionCache.getQueue()].map(item => item?.bankQuestionId).filter(Boolean));
        const seenQuestions = new Set(
            recentBankContext.avoidQuestions
                .map(value => String(value || '').toLowerCase().replace(/\s+/g, ''))
                .filter(Boolean)
        );
        const availablePool = pool.filter(item => !pendingBankIds.has(item.id));
        if (!availablePool.length) throw new Error('所選題庫的題目都已在待答清單中。');
        const unseenPool = availablePool.filter(item =>
            item.id ? !seenBankIds.has(item.id) : !seenQuestions.has(String(item?.q || '').toLowerCase().replace(/\s+/g, ''))
        );
        // 題庫尚有沒做過的題時，只從未看過的題抽；全部做完才開啟新一輪。
        const drawPool = unseenPool.length > 0 ? unseenPool : availablePool;
        const rawData = pickBankQuestionWithoutReplacement(
            drawPool,
            `${targetSource || 'bank'}|${filteredQuestions.length > 0 ? finalDifficulty : 'all'}|${drawPool.length}`
        );
        let allOptions = shuffleArray([rawData.correct, ...rawData.wrong]);
        let displaySubject = rawData.subject || settings.source.split('/').pop().replace('.json', '');
        
        return { 
            data: { q: rawData.q, opts: allOptions, ans: allOptions.indexOf(rawData.correct), exp: rawData.exp }, 
            bankQuestionId: rawData.id, practiceRangeKey:JSON.stringify(['bank',String(targetSource || '')]),
            rank: rankName, 
            badge: `🎯 ${displaySubject} | ${({easy: '簡單', medium: '中等', hard: '困難'})[finalDifficulty] || '適性練習'}`,
            learningSubject:displaySubject, learningTopic:rawData.sub_topic || '題庫', learningDifficulty:rawData.difficulty || finalDifficulty
        };
    } 
    // 3. 知識王 (general knowledge)
    else {
        const allSubjects = FREE_PRACTICE_SUBJECTS;
        let targetSubject = practiceRange?.mode==='random' ? practiceRange.subject : allSubjects[Math.floor(Math.random() * allSubjects.length)];
        const practiceRangeKey = JSON.stringify(['random',targetSubject]);
        finalDifficulty = getSmartDifficulty(targetSubject);
        // One cold-start basic question, then resume the comprehensive difficulty policy unchanged.
        if (prefetch?.warmup === true && prefetch.slot === 0) finalDifficulty = 'easy';
        
        try {
            const response = await (typeof authenticatedMainFetch === "function" ? authenticatedMainFetch : fetch)("/api/generate-quiz", {
                method: "POST", 
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    subject: targetSubject,
                    knowledgeKing:true,
                    level: currentUserData.profile.educationLevel || "General", 
                    rank: rankName, 
                    difficulty: finalDifficulty,
                    language: 'zh-TW',
                    knowledgeMap: currentUserData.stats.knowledgeMap || {},
                    quizSessionId: (globalThis.__xiuxianQuizBatchSession || (globalThis.__xiuxianQuizBatchSession = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)))) + '-' + (currentUserData?.uid || 'guest'),
                    ...recentSoloQuestionContext()
                })
            });

            if (!response.ok) throw new Error(`Server Error: ${response.status}`);
            const data = await response.json();
            let aiText = data.text;
            const jsonMatch = aiText.match(/\{[\s\S]*\}/);
            if (jsonMatch) aiText = jsonMatch[0];
            const rawData = JSON.parse(aiText);

            let allOptions = shuffleArray([rawData.correct, ...rawData.wrong]);
            return {
                data: { q: rawData.q, opts: allOptions, ans: allOptions.indexOf(rawData.correct), exp: rawData.exp },
                soloProof: data.soloProof,
                ...(data.helperEvidenceEnabled===true?{helperEvidenceEnabled:true}:{}),
                meta: quizMetaFromRaw(rawData),
                rank: rankName,
                sourceMode:'random', practiceRangeKey,
                readingFollowups:readingFollowups(data,rankName,'random',finalDifficulty).map(q=>({...q,practiceRangeKey})),
                badge: rawData.reading ? `🎯 ${rawData.subject} | 閱讀理解 ${rawData.reading.index}/3` : `🎯 ${rawData.subject} | ${rawData.sub_topic || '綜合'}`,
                learningSubject:rawData.subject || targetSubject, learningTopic:rawData.sub_topic || '綜合', learningDifficulty:finalDifficulty
            };
        } catch (e) {
            console.error("[Fetch-AI-Error] AI 一般模式生成失敗:", e);
            throw e;
        }
    }
}

// 閉關三題沿用玩家目前選擇的出題範圍，但獎勵另行結算。
window.fetchDailyMeditationQuestion = fetchOneQuestion;

/// 🔥 修改：在進入下一題前才清除舊題目，確保 startQuizFlow 能抓到新題目
let soloNextBusy = false;
window.nextQuestion = async () => {
    if (window.isSoloCultivationFeedbackActive?.()) return;
    const quiz = window.currentActiveQuiz;
    // One roll per completed question; rapid clicks and unanswered questions cannot farm encounters.
    if (soloNextBusy || !quiz || !answeredSoloQuizzes.has(quiz) || window.isOpportunityActive?.()) return;
    const account = auth.currentUser?.uid;
    soloNextBusy = true;
    if (!trialQuestionSession && freePracticeSession?.uid === account) window.advanceFirstFreePracticeGuide?.(account, 'next');
    const button = document.getElementById('btn-next-step');
    if (button) button.disabled = true;
    // 只有完成來源題並按下一題，才啟動先前選定的延伸範圍。
    const pending = extendedPracticeState.pending;
    extendedPracticeState.pending = null;
    if (pending?.quiz === quiz && pending.uid === account && pending.scope === soloQuestionScope()) {
        extendedPracticeState.active = true;
        extendedPracticeState.subject = pending.subject;
        extendedPracticeState.knowledgePoint = pending.knowledgePoint;
        extendedPracticeState.originQuestion = pending.originQuestion;
        extendedPracticeState.recoveryOrigin = pending.recoveryOrigin;
    }
    window.currentActiveQuiz = null;
    if (pendingQuizScopeExclusions) {
        currentUserData.questionScopeExclusions = pendingQuizScopeExclusions;
        pendingQuizScopeExclusions = null;
        syncSoloQuestionCache();
    }
    try {
        if (trialQuestionSession) {
            await trialQuestionSession.next();
            return;
        }
        const intercepted = extendedPracticeState.active || window.hasReadySoloCorrection?.() ? false : await window.maybeEncounterOpportunity?.({ quiz });
        if (auth.currentUser?.uid !== account) return;
        if (!intercepted) await openSoloQuestionPage();
    } catch (error) {
        console.warn('[Opportunity next]', error);
        if (auth.currentUser?.uid === account) {
            await openSoloQuestionPage();
        }
    } finally {
        soloNextBusy = false;
        if (button?.isConnected) button.disabled = false;
    }
};

async function handleAnswer(userIdx, correctIdx, questionText, explanation, settlement = null) {
    if (!currentUserData) return;
    const quiz = window.currentActiveQuiz;
    const practice = !settlement && !trialQuestionSession && quiz?.mode !== 'trial-tower' && freePracticeSession?.uid === auth.currentUser?.uid ? freePracticeSession : null;
    if (quiz) {
        if (answeredSoloQuizzes.has(quiz)) return;
        answeredSoloQuizzes.add(quiz);
        if(settlement){
            window.QASoloQuestionQueue.consume(quiz);
            window.currentActiveQuiz = quiz;
        }
        else if(quiz.mode!=='trial-tower'){
            syncSoloQuestionCache();
            if (soloQuestionCache.getActive()?.data?.q === quiz.data?.q) {
                soloQuestionCache.consumeActive({ remember: true });
            } else {
                soloQuestionCache.remember?.(quiz);
            }
        }
    }

    const timeTaken = (Date.now() - (window.quizStartTime || Date.now())) / 1000;
    const isCorrect = userIdx === correctIdx;
    const festivalSubmissionQueued=!settlement&&quiz?.mode!=='trial-tower'&&userIdx>=0&&window.QALaunchCelebration?.creditSolo(quiz,userIdx)===true;
    const adaptiveRows = settlement ? [] : window.QAAdaptiveLearning?.answer(quiz, isCorrect, userIdx < 0) || [];
    if (quiz?.mode!=='trial-tower' && !extendedPracticeState.active && !quiz?.adaptive) void fillBuffer();
    globalThis.QAGameAudio?.answer(isCorrect, 'solo:' + (window.quizStartTime || '') + ':' + (quiz?.id || questionText));
    quizHelperState.answered = true;
    if (quiz) delete quiz.helperReviewRedacted;
    quizHelperState.selectedIndex = Number.isInteger(userIdx) ? userIdx : null;
    quizHelperState.correctIndex = Number.isInteger(correctIdx) ? correctIdx : quizHelperState.correctIndex;
    quizHelperState.explanation = String(explanation || '');
    renderQuizHelperConversation();
    
    const opts = document.querySelectorAll('[id^="option-btn-"]');
    opts.forEach((btn, idx) => {
        btn.onclick = null; 
        btn.classList.add('opacity-50', 'cursor-not-allowed');
        if (idx === correctIdx) btn.classList.add('bg-green-600', 'border-green-400', 'text-white');
        else if (idx === userIdx && !isCorrect) btn.classList.add('bg-red-600', 'border-red-400', 'text-white');
        const presentation=globalThis.QAQuestionPresentation;
        presentation?.markOption(btn,presentation.optionState(idx,{answered:true,reveal:true,correctIndex:correctIdx,selectedIndex:userIdx}));
    });
    
    const fbSection = document.getElementById('feedback-section');
    const fbTitle = document.getElementById('feedback-title');
    const fbIcon = document.getElementById('feedback-icon');
    const fbText = document.getElementById('feedback-text');
    if (fbSection) fbSection.classList.remove('hidden');
    fbTitle?.setAttribute?.('data-qy-verdict',isCorrect?'correct':'wrong');

    if(isCorrect) {
        fbTitle.innerText = t('msg_correct'); 
        fbTitle.className = "text-xl font-bold text-green-400";
        fbIcon.innerHTML = '<i class="fa-solid fa-circle-check text-green-400"></i>';
        if (navigator.vibrate) navigator.vibrate(50);
    } else {
        fbTitle.innerText = t('msg_wrong'); 
        fbTitle.className = "text-xl font-bold text-red-400";
        fbIcon.innerHTML = '<i class="fa-solid fa-circle-xmark text-red-400"></i>';
        if (navigator.vibrate) navigator.vibrate(200);
    }
    
    // 題目、選項及答案解析走同一個 queued MathJax pipeline。
    const explanationText = explanation || '未提供解析。';
    if (window.quizMathSet) void window.quizMathSet(fbText, explanationText);
    else {
        // Fallback for early boot and isolated legacy controllers without the local formatter in scope.
        const fallback = window.formatQuizRichText || window.quizMathRichText;
        fbText.innerHTML = globalThis.QAQuestionPresentation.stemMarkup(explanationText,fallback);
        void window.MathJax?.typesetPromise?.([fbText]).catch(err => console.warn('[Quiz explanation MathJax]', err));
    }

    // 訂正操作隨答錯解析立即出現，不等待儲存；置於下一題上方。
    document.getElementById('solo-correction-practice')?.remove();
    document.getElementById('solo-correction-hint')?.remove();
    const correctionActions = document.getElementById('solo-correction-actions') || fbSection;
    if (!isCorrect && userIdx >= 0 && quiz && correctionActions) {
        const correction = document.createElement('button');
        correction.id = 'solo-correction-practice'; correction.type = 'button';
        correction.className = 'btn-cyber-primary mt-3 px-4 py-2 rounded-lg text-xs';
        correction.textContent = '加入訂正練習 · 訂正修為 +1';
        correction.onclick = () => {
            void window.startQuizExtendedPractice(quiz.learningTopic || quiz.meta?.concept_id || '本題核心觀念', { correction: true });
        };
        correctionActions.appendChild(correction);
        const hint = document.createElement('button'); hint.id = 'solo-correction-hint'; hint.type = 'button';
        hint.className = 'btn-cyber-ghost mt-3 mr-2 px-4 py-2 rounded-lg text-xs';
        hint.textContent = '先看概念提示';
        hint.onclick = () => window.askQuizHelperPreset?.('請針對我這題的錯誤給一個簡短的概念提示，協助我理解關鍵步驟，再嘗試同概念訂正題。');
        correctionActions.appendChild(hint);
    }

    if (soloSession.active) {
        if (isCorrect) soloSession.correctCount++;
        else soloSession.wrongCount++;
        
        soloSession.history.push({ q: questionText, isCorrect: isCorrect, exp: explanation });

        const elCorrect = document.getElementById('solo-correct-count');
        const elWrong = document.getElementById('solo-wrong-count');
        if (elCorrect) elCorrect.innerText = soloSession.correctCount;
        if (elWrong) elWrong.innerText = soloSession.wrongCount;

        const nextBtn = document.getElementById('btn-next-step');
        if (nextBtn) {
            soloSession.currentStep++;
            nextBtn.innerText = `下一題 (目前連對: ${currentUserData.stats.currentStreak + (isCorrect?1:0)})`;
            nextBtn.className = "btn-cyber-primary flex-1 py-3 rounded-lg text-xs bg-cyan-600 text-white";
            nextBtn.onclick = window.nextQuestion; 
        }
    }

    if (settlement) {
        const { review, applyProgress } = settlement;
        const before = Math.max(0, Number(currentUserData.stats.totalScore) || 0);
        const visual = isCorrect && !settlement.startTutorialActions ? beginSoloCultivationFeedback({
            scoreBefore: before, source: document.getElementById(`option-btn-${correctIdx}`), realms: REALMS
        }) : null;
        applyProgress();
        if (quiz.adaptive) refreshAdaptiveSoloStock(quiz.adaptive);
        quiz.answerSelectedIndex = userIdx;
        quiz.adaptiveAnswered = true;
        if (quiz.adaptive) void window.QAAdaptiveLearning?.afterSaved(quiz);
        const reward = review.reward || {};
        const gain = Math.max(0, Number(reward.cultivation) || 0);
        const penalty = Math.max(0, -(Number(reward.cultivation) || 0));
        if (isCorrect) fbTitle.innerHTML += ` <span class="text-yellow-400 text-sm ml-2">${stoneCostMarkup('+'+(Number(reward.gold)||0))} · ${cultivationMarkup('+'+gain,{showName:true})}</span>`;
        else if (penalty) fbTitle.innerHTML += ` <span class="text-red-400 text-sm ml-2">${cultivationMarkup(-penalty,{showName:true})}</span>`;
        if (visual && gain) void visual.play({ gain, totalScore: currentUserData.stats.totalScore });
        else visual?.cancel();
        showCultivationFeedback({ gain, penalty, learningMessage: reward.learning }, isCorrect);
        const next = document.getElementById('btn-next-step');
        next.textContent = '返回戰場';
        next.onclick = window.nextQuestion;
        const eventId = quiz.analyticsAnswerEventId ||= window.newPlayerAnalyticsEventId?.();
        void window.trackPlayerAnalytics?.('answer_completed', { mode: 'solo', eventId });
        if(userIdx>=0&&quiz.sourceMode==='focused'&&quiz.mode!=='trial-tower')recordQualityAnswer('focused',eventId|| (quiz.surveyAnswerId ||= crypto.randomUUID()),auth.currentUser?.uid);
        return;
    }

    let stats = currentUserData.stats;
    const bonusUid=auth.currentUser?.uid;
    let masteryState=window.getCurrentTacticalManualState?.();
    if(isCorrect&&!masteryState&&window.refreshCurrentTacticalManualState)
      masteryState=await window.refreshCurrentTacticalManualState();
    if(auth.currentUser?.uid!==bonusUid||currentUserData?.stats!==stats)return;
    const masteryCount=globalThis.QAAnswerCultivationBonus?.maxedWeapons(masteryState,globalThis.QAManuals,currentUserData.stats)||0;
    let scoreGain = 0;
    if (quiz) quiz.answerSelectedIndex = userIdx;
    const learningRules = window.QASoloLearningRules || globalThis.QASoloLearningRules;
    const learningReward = learningRules?.reward(stats, quiz, isCorrect, currentUserData.profile) || {gain:0,gold:0,recovery:false};
    if (learningReward.progress) stats.soloLearningV1 = {...learningReward.progress,
        // Concept milestones become visible only after the answer is saved.
        concepts:stats.soloLearningV1?.concepts || {}};
    const scoreBeforeAnswer = Math.max(0, Number(stats.totalScore) || 0);
    // 必須先攔住境界監看，再套用修為，避免突破提示搶在靈氣入體之前。
    const cultivationFeedback = isCorrect ? beginSoloCultivationFeedback({
        scoreBefore: scoreBeforeAnswer,
        source: document.getElementById(`option-btn-${correctIdx}`),
        realms: REALMS
    }) : null;
    const shieldBeforeAnswer = !!stats.goldenCoreShield;
    const cultivationReward = applyCultivationReward(stats, isCorrect, {
        soulBonusGain: soulCultivationBonusForPlayer(currentUserData, 'solo'),
        learningBonusGain:learningReward.gain, isRecovery:learningReward.recovery, isSkipped:userIdx < 0
    });
    cultivationReward.learningMessage = learningReward.message || '';
    // 記下實際扣除的修為；金丹期起答錯扣 1，金丹以前為 0。
    // 隨本次答題的 stats 一起存入，補償 API 不信任瀏覽器另外送來的扣分金額。
    if (quiz?.data?.q) {
        const scoreAfterAnswer = Math.max(0, Number(stats.totalScore) || 0);
        stats.lastQuizAnswer = {
            question: globalThis.QAQuestionVisualEngine?.has(quiz.data.q)?quiz.data.q.trim():String(quiz.data.q).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 1500),
            isCorrect, scoreBefore: scoreBeforeAnswer, scoreAfter: scoreAfterAnswer,
            penalty: Math.max(0, scoreBeforeAnswer - scoreAfterAnswer),
            answeredAtMs: Date.now()
        };
    }

    stats.totalAnswered++;
    if (isCorrect) {
        stats.totalCorrect++; 
        stats.currentStreak++;
        if (stats.currentStreak > stats.bestStreak) stats.bestStreak = stats.currentStreak;
        
        scoreGain = window.QAAnswerGoldRules.perCorrect(scoreBeforeAnswer) + learningReward.gold;
        fbTitle.innerHTML += ` <span class="text-yellow-400 text-sm ml-2 border border-yellow-500 rounded px-1">${stoneCostMarkup('+'+scoreGain)} · ${cultivationMarkup('+'+cultivationReward.gain,{showName:true})}</span>`;
    } else {
        if (!cultivationReward.streakPreserved) stats.currentStreak = 0;
        if (cultivationReward.penalty > 0) fbTitle.innerHTML += ` <span class="text-red-400 text-sm ml-2">${cultivationMarkup(-cultivationReward.penalty,{showName:true})}</span>`;
    }

    const learningContext = learningRules?.context(quiz);
    if (window.currentActiveQuiz && learningContext) {
        if (learningContext.subject && learningContext.topic) {
            const subject = learningContext.subject;
            const subTopic = learningContext.topic;

            if (!stats.knowledgeMap) stats.knowledgeMap = {};
            if (!stats.knowledgeMap[subject]) stats.knowledgeMap[subject] = {};
            if (!stats.knowledgeMap[subject][subTopic]) {
                stats.knowledgeMap[subject][subTopic] = { total: 0, correct: 0 };
            }

            stats.knowledgeMap[subject][subTopic].total += 1;
            if (isCorrect) {
                stats.knowledgeMap[subject][subTopic].correct += 1;
            }
        }
    }

    const nextStepButton = document.getElementById('btn-next-step');
    if (nextStepButton && soloSession.active) nextStepButton.innerText = `下一題 (目前連對: ${stats.currentStreak})`;
    const cultivationDelta = stats.totalScore - scoreBeforeAnswer;
    const projected = window.XianxiaQuestRules?.projectPathCultivation?.({...stats,totalScore:scoreBeforeAnswer},stats.totalScore);
    // Display the capped value while the raw gain is submitted; the server owns the reserve receipt.
    if(projected)stats.totalScore=projected.score;
    const newRank = calculateRankFromScore(stats.totalScore || 0);
    if (newRank > stats.rankLevel) stats.rankLevel = newRank;

    updateUIStats();

    // Neutral answers (no reward, cultivation loss, or persistent shield change)
    // stay local until the next reward. A report explicitly saves its last answer
    // before the API can calculate a trusted refund.
    const shouldSaveAnswer = isCorrect || (learningRules && userIdx >= 0) || cultivationDelta !== 0 ||
        !!stats.goldenCoreShield !== shieldBeforeAnswer || !!quiz?.adaptive;
    const recoveryCoreGain = cultivationReward.recoveryBonusGain;
    const originalGoldenMessage = cultivationReward.goldenCoreMessage;
    const answerUser = auth.currentUser;
    let answerSaved = false, correctionFeedback = null;
    const persistAnswer = () => runTransaction(db, async tx => {
                if (auth.currentUser?.uid !== answerUser.uid) throw new Error('帳號已更換，請重新整理。');
                const ref = doc(db, "users", answerUser.uid);
                const snap = await tx.get(ref);
                if (!snap.exists()) throw new Error('玩家資料不存在');
                const remote = snap.data();
                const towerReceipts=Array.isArray(remote.stats?.trialTowerStudyAnswersV1)?remote.stats.trialTowerStudyAnswersV1:[];
                if(quiz?.mode==='trial-tower'&&towerReceipts.includes(quiz.id)){
                    cultivationReward.gain=0;scoreGain=0;return remote.stats;
                }
                const verifiedLearning = learningRules?.reward(remote.stats || {}, quiz, isCorrect, remote.profile) || learningReward;
                correctionFeedback = verifiedLearning.recoveryFeedback || null;
                const verifiedGold = isCorrect ? window.QAAnswerGoldRules.perCorrect(remote.stats?.totalScore) + verifiedLearning.gold : 0;
                const learningDelta = verifiedLearning.gain - learningReward.gain +
                    (verifiedLearning.recovery ? 0 : -recoveryCoreGain);
                const answerBonus = isCorrect ? globalThis.QAAnswerCultivationBonus?.award(remote.stats?.answerCultivationV1,Math.max(0,cultivationDelta+learningDelta),true,typeof masteryCount==='number'?masteryCount:0) : null;
                const savedStats = { ...stats,
                    ...(remote.stats?.answerCultivationV1?{answerCultivationV1:remote.stats.answerCultivationV1}:{}),
                    ...(answerBonus?{answerCultivationV1:answerBonus.state}:{}),
                    ...(remote.stats?.trialTowerStudyAnswersV1?{trialTowerStudyAnswersV1:towerReceipts}:{}),
                    ...(quiz?.mode==='trial-tower'?{trialTowerStudyAnswersV1:[...towerReceipts,quiz.id].slice(-64)}:{}),
                    ...(remote.stats?.adaptiveLearningV1 ? {adaptiveLearningV1:remote.stats.adaptiveLearningV1} : {}),
                    ...(adaptiveRows.length ? {adaptiveLearningV1:window.QAAdaptiveLearning.merge(remote.stats?.adaptiveLearningV1, adaptiveRows)} : {}),
                    ...(verifiedLearning.progress ? {soloLearningV1:verifiedLearning.progress} : {}),
                    gold: Math.max(0, Number(remote.stats?.gold) || 0) + verifiedGold,
                    totalScore: Math.max(0, (Number(remote.stats?.totalScore) || 0) + (answerBonus?answerBonus.gain:cultivationDelta + learningDelta)),
                    knowledgePointMapV1: window.QAKnowledgePoints.record(remote.stats?.knowledgePointMapV1 || {}, quiz, isCorrect)
                };
                if (!remote.stats?.adaptiveLearningV1 && !adaptiveRows.length) delete savedStats.adaptiveLearningV1;
                cultivationReward.gain = answerBonus?answerBonus.gain:Math.max(0,cultivationDelta + learningDelta);
                cultivationReward.answerBonusMessage=globalThis.QAAnswerCultivationBonus?.message(answerBonus)||'';
                if(savedStats.lastQuizAnswer){savedStats.lastQuizAnswer={...savedStats.lastQuizAnswer,scoreBefore:Math.max(0,Number(remote.stats?.totalScore)||0),scoreAfter:savedStats.totalScore,penalty:Math.max(0,(Number(remote.stats?.totalScore)||0)-savedStats.totalScore)};}
                scoreGain = verifiedGold;
                cultivationReward.learningGain = verifiedLearning.gain;
                cultivationReward.learningMessage = verifiedLearning.message || '';
                cultivationReward.recoveryBonusGain = verifiedLearning.recovery ? recoveryCoreGain : 0;
                if (recoveryCoreGain) cultivationReward.goldenCoreMessage = verifiedLearning.recovery ? originalGoldenMessage : '';
                // Never submit a stale or locally constructed promotion receipt.
                for(const key of ['realmDungeonGateV1','realmPathImmortalReady']){
                  if(remote.stats?.[key]!==undefined)savedStats[key]=remote.stats[key];else delete savedStats[key];
                }
                savedStats.rankLevel = calculateRankFromScore(savedStats.totalScore);
                const projectedSaved=window.XianxiaQuestRules?.projectPathCultivation?.(remote.stats,savedStats.totalScore);
                const patch = { stats: savedStats };
                if (isCorrect) patch.questProgress = window.XianxiaQuestRules.recordEvent(remote.questProgress, 'solo');
                if (isCorrect && verifiedLearning.recovery)
                  patch.questProgress = window.XianxiaQuestRules.recordEvent(patch.questProgress, 'correction');
                tx.update(ref, patch);
                return projectedSaved&&(savedStats.totalScore!==Number(remote.stats?.totalScore)||remote.stats?.realmDungeonGateV1?.manualPromotion===true||Number(remote.stats?.realmDungeonGateV1?.reserve)>0)?{...savedStats,totalScore:projectedSaved.score,rankLevel:calculateRankFromScore(projectedSaved.score),realmDungeonGateV1:projectedSaved.state}:savedStats;
            }).then(savedStats => {
                if (auth.currentUser?.uid !== answerUser.uid || currentUserData?.stats !== stats) throw new Error('帳號已更換，請重新整理。');
                Object.assign(stats, savedStats);
                window.QAAdaptiveLearning?.acknowledge(answerUser.uid, adaptiveRows);
                if (quiz?.adaptive) refreshAdaptiveSoloStock(quiz.adaptive);
                void window.QAAdaptiveLearning?.afterSaved(quiz);
                updateUIStats();
                if (isCorrect && fbTitle) fbTitle.innerHTML = `${t('msg_correct')} <span class="text-yellow-400 text-sm ml-2">${stoneCostMarkup('+'+scoreGain)} · ${cultivationMarkup('+'+cultivationReward.gain,{showName:true})}</span>`;
                window.dispatchEvent(new CustomEvent('xiuxian:quest-progress-updated'));
            }).then(async () => {
                await cultivationFeedback?.play({ gain: cultivationReward.gain, totalScore: stats.totalScore });
                showCultivationFeedback(cultivationReward, isCorrect);
                if (correctionFeedback && quiz === window.currentActiveQuiz && auth.currentUser?.uid === answerUser.uid)
                    window.dispatchEvent(new CustomEvent('xiuxian:learning-progress',{detail:{uid:answerUser.uid,...correctionFeedback}}));
            });
    try {
        const p1 = shouldSaveAnswer
            ? persistAnswer()
            : null;
        if (!shouldSaveAnswer) showCultivationFeedback(cultivationReward, isCorrect);
        if(quiz?.mode!=='trial-tower') void addDoc(collection(db, "exam_logs"), {
            uid: auth.currentUser.uid, 
            email: auth.currentUser.email || '',
            question: questionText, 
            isCorrect: isCorrect, 
            timeTaken: timeTaken,
            // Structured category for future recent-topic learning trends.
            // Older logs without these fields remain usable for general history.
            subject: learningContext?.subject || '',
            subTopic: learningContext?.topic || '',
            knowledgeSubject: window.QAKnowledgePoints.label(quiz)?.subject || '',
            knowledgePointId: window.QAKnowledgePoints.label(quiz)?.id || '',
            knowledgePoint: window.QAKnowledgePoints.label(quiz)?.name || '',
            knowledgePoints: window.QAKnowledgePoints.labels(quiz),
            // AI-generated question metadata, not an AI inference from correctness.
            ...(quiz?.adaptive ? {adaptiveScopeId:quiz.adaptive.scopeId, adaptiveConceptId:quiz.adaptive.conceptId,
                adaptiveFacetId:quiz.adaptive.facetId, assistanceLevel:quiz.adaptiveHelp || 0, adaptiveSkipped:userIdx < 0} : {}),
            questionForm: String(quiz?.meta?.question_form || '').slice(0, 40),
            cognitiveLevel: Number(quiz?.meta?.cognitive_level) || null,
            reasoningSteps: Number(quiz?.meta?.reasoning_steps) || null,
            conceptId: String(quiz?.meta?.concept_id || '').slice(0, 100),
            topic: "Solo", 
            mode: 'infinite', 
            timestamp: serverTimestamp(),
            options: window.currentActiveQuiz?.data?.opts || [],
            correctIdx: correctIdx,
            userIdx: userIdx,
            explanation: explanation || ""
        }).catch(error => {
            // 答題歷史為非必要紀錄；寫入失敗不可阻止已保存的答題資料送審。
            console.warn('[Quiz exam log]', error?.code || error?.message || String(error));
        });
        // Only reward/loss writes must block the answer. A neutral answer can
        // still be saved on demand when the player reports that exact question.
        if (quiz) {
            quiz.answerPersistence = p1;
            quiz.answerPersistenceDeferred = !shouldSaveAnswer;
        }
        if (p1) await p1;
        answerSaved = true;
    } catch (e) { console.error("Firebase Error", e); void window.QAAdaptiveLearning?.flush(answerUser.uid); }
    finally { cultivationFeedback?.cancel(); }

    // A free-question explanation is a settlement only after the reward write
    // and the cultivation animation finish. Never attach to a tactical quiz.
    if(answerSaved&&shouldSaveAnswer&&isCorrect&&quiz&&quiz.mode!=='trial-tower'&&
        window.currentActiveQuiz===quiz&&auth.currentUser?.uid===answerUser.uid&&
        (typeof trialQuestionSession==='undefined'||!trialQuestionSession)&&
        !document.getElementById('newbie-tutorial-layer')&&
        globalThis.QARewardPresentation?.attachGuidance&&fbSection?.setAttribute){
        const owner=answerUser.uid;
        fbSection.setAttribute('data-realm-confirmed-settlement','');
        globalThis.QARewardPresentation.attachGuidance(fbSection,{
            uid:owner,receiptId:'solo:'+String(quiz.id||stats.lastQuizAnswer?.answeredAtMs||window.quizStartTime),
            isCurrent:()=>auth.currentUser?.uid===owner&&window.currentActiveQuiz===quiz&&
                document.getElementById('page-quiz')?.classList.contains('active-page')&&
                !fbSection.classList.contains('hidden')&&!document.getElementById('newbie-tutorial-layer')&&
                (typeof trialQuestionSession==='undefined'||!trialQuestionSession),
            beforeNavigate:()=>{if(soloNextBusy)return false;return true;}
        });
    }

    if (answerSaved && userIdx >= 0) {
        if (practice && practice === freePracticeSession && auth.currentUser?.uid === practice.uid) {
            const receipt = shouldSaveAnswer ? stats.lastQuizAnswer : null;
            recordFreePracticeAnswer(isCorrect, receipt ? Number(stats.totalScore) - Number(receipt.scoreBefore) : 0);
            if (!quiz?.extendedPractice && soloQuestionCache.isCurrent(practice.uid,soloQuestionScope())) {
                soloQuestionCache.countPracticeAnswer(freePracticeRangeKey(quiz));
                renderFreePracticeGroup(quiz);
                void fillBuffer();
            }
        }
        if(!festivalSubmissionQueued&&quiz?.mode!=='trial-tower'&&auth.currentUser?.uid===answerUser.uid)window.QALaunchCelebration?.creditSolo(quiz,userIdx,{evidenceOnly:true});
        const eventId = quiz ? (quiz.analyticsAnswerEventId ||= window.newPlayerAnalyticsEventId?.()) : window.newPlayerAnalyticsEventId?.();
        void window.trackPlayerAnalytics?.('answer_completed', { mode: 'solo', eventId });
        if(quiz?.sourceMode==='focused'&&quiz.mode!=='trial-tower')recordQualityAnswer('focused',eventId||(quiz.surveyAnswerId ||= crypto.randomUUID()),answerUser.uid);
    }

}

async function generateVisualAid(imagePrompt) {
    // 直接回傳 null，不再發送請求
    return null;
}

// 2. [修改] renderQuiz 函式 (移除圖片載入邏輯)
function questionOriginText(value) {
    const raw=String(value||'');
    return globalThis.QAQuestionVisualEngine?.has(raw)?globalThis.QAQuestionVisualEngine.transportText(raw,1000):raw.slice(0,1000);
}
const extendedPracticeState = {
    active: false,
    subject: '',
    knowledgePoint: '',
    originQuestion: '',
    recoveryOrigin: '',
    pending: null,
    correctionRequests: new Map()
};

window.isExtendedPracticeActive = () => extendedPracticeState.active;

function syncQuizExtendedPracticeControls() {
    if(window.currentActiveQuiz?.mode==='trial-tower'){
        const state=window.getTrialTowerPracticeState?.()||{},stop=document.getElementById('btn-extended-practice-stop');
        stop?.classList.toggle('hidden',!state.extension);
        if(stop){stop.title='結束延伸練習';const label=stop.querySelector('span');if(label)label.textContent='延伸中';}
        for(const button of document.querySelectorAll('.quiz-helper-practice-btn'))button.disabled=!!state.queued?.some(p=>p.point===button.dataset.knowledgePoint);
        return;
    }
    const pending = extendedPracticeState.pending;
    const stop = document.getElementById('btn-extended-practice-stop');
    stop?.classList.toggle('hidden', !extendedPracticeState.active && !pending);
    if (stop) {
        stop.title = pending ? (extendedPracticeState.active ? '結束延伸練習並取消下一題' : '取消已排入下一題的延伸練習') : '結束延伸練習';
        const label = stop.querySelector('span');
        if (label) label.textContent = pending ? '下一題延伸' : '延伸中';
    }
    for (const button of document.querySelectorAll('.quiz-helper-practice-btn')) {
        const queued = !!pending && pending.quiz === window.currentActiveQuiz && pending.knowledgePoint === button.dataset.knowledgePoint;
        button.disabled = queued;
        button.title = queued ? '已排入下一題，本題完成後再開始' : '本題完成後，從下一題開始延伸練習';
        const label = button.querySelector('span');
        if (label) label.textContent = queued ? '已排入下一題' : '延伸練習';
    }
}

const quizHelperState = {
    messages: [],
    question: '',
    options: [],
    explanation: '',
    subject: '',
    selectedIndex: null,
    correctIndex: null,
    answered: false,
    busy: false,
    requestSerial: 0,
    initialized: false,
    manualOpen: null
};

function quizHelperElements() {
    return {
        shell: document.getElementById('quiz-helper-shell'),
        panel: document.getElementById('quiz-helper-panel'),
        launcher: document.getElementById('quiz-helper-launcher'),
        messages: document.getElementById('quiz-helper-messages'),
        input: document.getElementById('quiz-helper-input'),
        send: document.getElementById('quiz-helper-send'),
        status: document.getElementById('quiz-helper-status')
    };
}

function setQuizHelperOpen(open, { remember = true } = {}) {
    const { shell, launcher, input } = quizHelperElements();
    if (!shell) return;
    const compact = window.matchMedia?.('(max-width: 1099px)')?.matches ?? false;
    const restoreFocus = !open && remember && shell.contains(document.activeElement);
    shell.classList.toggle('collapsed', !open);
    shell.classList.toggle('open', open);
    shell.classList.toggle('fullscreen', open && compact);
    launcher?.setAttribute('aria-expanded', String(open));
    shell.closest('.quiz-question-helper-layout')?.classList.toggle('helper-collapsed', !open);
    document.body.classList.toggle('quiz-helper-fullscreen-open', open && compact);

    const collapseIcon = shell.querySelector('.quiz-helper-collapse i');
    if (collapseIcon) {
        collapseIcon.classList.toggle('fa-chevron-right', !compact);
        collapseIcon.classList.toggle('fa-xmark', compact);
    }

    if (remember) quizHelperState.manualOpen = !!open;
    if (open && remember) requestAnimationFrame(() => input?.focus({ preventScroll: true }));
    else if (restoreFocus) launcher?.focus({ preventScroll: true });
}

window.toggleQuizHelper = (forceOpen) => {
    const { shell } = quizHelperElements();
    if (!shell) return;
    const open = typeof forceOpen === 'boolean' ? forceOpen : shell.classList.contains('collapsed');
    setQuizHelperOpen(open);
};

function quizHelperAppendMessage(role, text, { knowledgePoint = '' } = {}) {
    const { messages } = quizHelperElements();
    if (!messages) return;
    const row = document.createElement('div');
    row.className = 'quiz-helper-message ' + (role === 'assistant' ? 'assistant' : 'user');

    const stack = document.createElement('div');
    stack.className = 'quiz-helper-message-stack';
    const body = document.createElement('div');
    body.className = 'quiz-helper-message-body';
    stack.appendChild(body);
    row.appendChild(stack);
    messages.appendChild(row);

    if (role === 'assistant' && window.quizMathSet) void window.quizMathSet(body, text);
    else body.textContent = text;

    const point = String(knowledgePoint || '').trim().slice(0, 60);
    if (role === 'assistant' && point) {
        const practice = document.createElement('button');
        practice.type = 'button';
        practice.className = 'quiz-helper-practice-btn';
        practice.dataset.knowledgePoint = point;
        practice.title = '本題完成後，從下一題開始延伸練習';
        practice.innerHTML = '<i class="fa-solid fa-graduation-cap"></i><span>延伸練習</span><small></small><i class="fa-solid fa-chevron-right"></i>';
        practice.querySelector('small').textContent = point;
        practice.onclick = () => window.startQuizExtendedPractice(point);
        stack.appendChild(practice);
        syncQuizExtendedPracticeControls();
    }

    requestAnimationFrame(() => {
        messages.scrollTop = messages.scrollHeight;
    });
}

function quizHelperAppendThinking() {
    const { messages } = quizHelperElements();
    if (!messages) return null;

    const row = document.createElement('div');
    row.className = 'quiz-helper-thinking';
    row.setAttribute('role', 'status');
    row.setAttribute('aria-label', '問道助手正在思考');

    const avatar = document.createElement('span');
    avatar.className = 'quiz-helper-thinking-avatar';
    avatar.innerHTML = '<i class="fa-solid fa-user-graduate"></i>';

    const bubble = document.createElement('div');
    bubble.className = 'quiz-helper-thinking-bubble';
    bubble.innerHTML = '<span></span><span></span><span></span>';

    row.append(avatar, bubble);
    messages.appendChild(row);
    requestAnimationFrame(() => {
        messages.scrollTop = messages.scrollHeight;
    });
    return row;
}

function renderQuizHelperConversation() {
    const { messages } = quizHelperElements();
    if (!messages) return;
    messages.replaceChildren();

    const intro = document.createElement('div');
    intro.className = 'quiz-helper-message assistant intro';
    const introBody = document.createElement('div');
    introBody.className = 'quiz-helper-message-body';
    introBody.textContent = quizHelperState.answered
        ? '可以一起核對解法、討論錯因，也能重新檢查題目或解析有沒有疑點。'
        : '可以一起核對你的步驟或答案，也能討論題目的疑點。直接貼出你的計算或疑問吧。';
    intro.appendChild(introBody);
    messages.appendChild(intro);

    for (const item of quizHelperState.messages) quizHelperAppendMessage(item.role, item.text, { knowledgePoint: item.knowledgePoint });
}

function initQuizHelper() {
    if (quizHelperState.initialized) return;
    quizHelperState.initialized = true;
    const { input } = quizHelperElements();
    input?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
        event.preventDefault();
        void sendQuizHelperMessage(input.value);
    });
    const media = window.matchMedia?.('(max-width: 1099px)');
    media?.addEventListener?.('change', (event) => {
        if (event.matches) setQuizHelperOpen(false, { remember: false });
        else if (quizHelperState.manualOpen == null) setQuizHelperOpen(true, { remember: false });
    });
}

function resetQuizHelper(data = {}, { topic = '' } = {}) {
    const pending = extendedPracticeState.pending;
    if (window.currentActiveQuiz?.mode!=='trial-tower' && pending && (pending.quiz !== window.currentActiveQuiz || pending.uid !== auth.currentUser?.uid || pending.scope !== soloQuestionScope())) {
        extendedPracticeState.pending = null;
    }
    initQuizHelper();
    const { shell, input, send, status } = quizHelperElements();
    const hadPreviousQuestion = !!quizHelperState.question;
    const wasOpen = shell ? !shell.classList.contains('collapsed') : false;

    quizHelperState.messages = [];
    quizHelperState.question = String(data.q || '');
    const topicText = String(topic || '').replace(/[🎯📚]/g, '').trim();
    const topicSubject = topicText.split('|')[0].trim();
    quizHelperState.subject = String(window.currentActiveQuiz?.extendedPracticeSubject || topicSubject || '').slice(0, 40);
    quizHelperState.options = Array.isArray(data.opts) ? data.opts.map(String) : [];
    quizHelperState.explanation = String(data.exp || '');
    quizHelperState.selectedIndex = null;
    quizHelperState.correctIndex = Number.isInteger(data.ans) ? data.ans : null;
    quizHelperState.answered = false;
    quizHelperState.busy = false;
    quizHelperState.requestSerial += 1;

    if (input) input.value = '';
    if (send) send.disabled = false;
    if (status) status.textContent = '';
    renderQuizHelperConversation();

    // 換題只更新聊天內容，不改變玩家目前的展開／縮小狀態。
    const defaultOpen = window.matchMedia?.('(min-width: 1100px)')?.matches ?? true;
    setQuizHelperOpen(hadPreviousQuestion ? wasOpen : defaultOpen, { remember: false });
}

async function sendQuizHelperMessage(rawMessage, { intent = 'discussion' } = {}) {
    const message = String(rawMessage || '').trim().slice(0, 600);
    const { input, send, status } = quizHelperElements();
    if (!message || quizHelperState.busy || !quizHelperState.question) return;

    const history = quizHelperState.messages.slice(-6).map(item => ({ role: item.role, text: item.text }));
    const requestQuestion = quizHelperState.question;
    const requestQuiz = window.currentActiveQuiz;
    const requestUid = auth.currentUser?.uid || '';
    const requestId = ++quizHelperState.requestSerial;
    quizHelperState.messages.push({ role: 'user', text: message });
    quizHelperAppendMessage('user', message);
    if (input) input.value = '';

    quizHelperState.busy = true;
    if (send) send.disabled = true;
    if (status) status.textContent = '';
    const thinkingBubble = quizHelperAppendThinking();

    try {
        const interfaceState=window.getQuizInterfaceState?.();
        const helperText=value=>window.QAQuestionVisualEngine?.mapText(value,v=>window.QAMathGuard?.normalizeMathText?.(v)??v)??(window.QAMathGuard?.normalizeMathText?.(value)??value);
        // This flag is returned only by the opted-in isolated server.
        // Regular gameplay does not send proof or additional identity metadata.
        let learningEvidence,helperToken;
        if(requestQuiz?.helperEvidenceEnabled===true&&requestQuiz.soloProof&&requestQuiz.data?.q&&Array.isArray(requestQuiz.data.opts)){
            try{helperToken=await auth.currentUser?.getIdToken();if(helperToken&&auth.currentUser?.uid===requestUid&&window.currentActiveQuiz===requestQuiz)learningEvidence={proof:requestQuiz.soloProof,question:requestQuiz.data.q,options:requestQuiz.data.opts};}catch(_){}
        }
        const response = await fetch('/api/question-helper', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json',...(learningEvidence?{Authorization:'Bearer '+helperToken}:{}) },
            body: JSON.stringify({
                ...(learningEvidence?{learningEvidence}:{}),
                question: helperText(quizHelperState.question),
                options: quizHelperState.options.map(helperText),
                subject: quizHelperState.subject,
                message,
                ...(intent === 'check-question' ? { intent } : {}),
                history,
                answered: quizHelperState.answered,
                ...(interfaceState?{interfaceState}:{}),
                explanation: helperText(quizHelperState.explanation),
                selectedOption: quizHelperState.answered && Number.isInteger(quizHelperState.selectedIndex)
                    ? helperText(quizHelperState.options[quizHelperState.selectedIndex] || '') : '',
                correctOption: Number.isInteger(quizHelperState.correctIndex)
                    ? helperText(quizHelperState.options[quizHelperState.correctIndex] || '') : ''
            })
        });
        const payload = await response.json().catch(() => ({}));
        if (requestId !== quizHelperState.requestSerial || requestQuestion !== quizHelperState.question) return;
        thinkingBubble?.remove();
        if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
        let answer = String(payload.answer || '').trim();
        if (!answer) throw new Error('問道助手沒有回傳內容');
        if(payload.interfaceIssue && window.repairQuizOptions?.()){
            const restored=window.getQuizInterfaceState?.();
            if(restored?.expectedOptions>0&&restored.renderedOptions===restored.expectedOptions&&restored.clickableOptions===restored.expectedOptions)
                answer+='\n本題的選項按鈕已恢復，請再試著點選。';
        }
        const knowledgePoint = String(payload.knowledgePoint || '').trim().slice(0, 60);
        if (!payload.interfaceIssue && !quizHelperState.answered && intent !== 'check-question' && window.currentActiveQuiz === requestQuiz && auth.currentUser?.uid === requestUid)
            window.QAAdaptiveLearning?.hint(requestQuiz);
        quizHelperState.messages.push({ role: 'assistant', text: answer, knowledgePoint });
        quizHelperAppendMessage('assistant', answer, { knowledgePoint });
        if (status) status.textContent = '';
        if (!payload.interfaceIssue && payload.questionIssue?.confirmed === true) {
            void window.reportQuizHelperIssue({ quiz: requestQuiz, uid: requestUid, reason: payload.questionIssue.reason,
                ...(payload.checkOnly === true ? { hideAnswer: true } : {}) });
        }
    } catch (error) {
        if (requestId !== quizHelperState.requestSerial || requestQuestion !== quizHelperState.question) return;
        thinkingBubble?.remove();
        console.warn('[Quiz helper]', error);
        if (status) status.textContent = error?.message || '問道助手暫時無法回應。';
    } finally {
        if (requestId === quizHelperState.requestSerial && requestQuestion === quizHelperState.question) {
            thinkingBubble?.remove();
            quizHelperState.busy = false;
            if (send) send.disabled = false;
            input?.focus({ preventScroll: true });
        }
    }
}

window.submitQuizHelper = (event) => {
    event?.preventDefault?.();
    const { input } = quizHelperElements();
    void sendQuizHelperMessage(input?.value || '');
};

window.askQuizHelperPreset = (message, intent = 'discussion') => {
    setQuizHelperOpen(true);
    void sendQuizHelperMessage(message, { intent });
};

async function fetchExtendedPracticeQuestion(practice = extendedPracticeState) {
    const subject = String(practice.subject || quizHelperState.subject || '綜合').trim().slice(0, 40);
    const knowledgePoint = String(practice.knowledgePoint || '本題核心觀念').trim().slice(0, 60);
    const recoveryOrigin = String(practice.recoveryOrigin || '');
    const rankName = getRankName(currentUserData?.stats?.rankLevel || 0);
    const difficulty = recoveryOrigin
        ? (practice.quiz?.learningDifficulty === 'hard' ? 'hard' : 'medium')
        : getSmartDifficulty(subject);

    const adaptive = recoveryOrigin ? practice.quiz?.adaptive : null;
    const choice=practice.selectedChoice;
    const sourceEvidence=adaptive&&practice.quiz?.soloProof&&Number.isInteger(choice)&&choice>=0&&choice<4&&practice.quiz.data?.opts?.length===4 ? {proof:practice.quiz.soloProof,question:practice.quiz.data.q,options:practice.quiz.data.opts,choice}:null;
    const request = adaptive ? (window.QAAdaptiveLearning?.fetchQuiz || authenticatedMainFetch)
        : authenticatedMainFetch;
    const response = await request('/api/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            subject,
            specificTopic: knowledgePoint,
            level: currentUserData?.profile?.educationLevel || 'General',
            rank: rankName,
            difficulty,
            language: 'zh-TW',
            knowledgeMap: currentUserData?.stats?.knowledgeMap || {},
            quizSessionId: (globalThis.__xiuxianQuizBatchSession || (globalThis.__xiuxianQuizBatchSession = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)))) + '-' + (currentUserData?.uid || 'guest'),
            ...recentSoloQuestionContext(),
            ...(!recoveryOrigin ? {soloExtension: true} : {}),
            ...(recoveryOrigin ? {correctionPractice: {sourceQuestion: practice.originQuestion || recoveryOrigin,...(sourceEvidence?{sourceEvidence}:{})}} : {}),
            ...(adaptive ? {...adaptiveQuestionContext(adaptive.scope), adaptiveConceptId:adaptive.conceptId} : {})
        })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = typeof payload.error === 'string' ? payload.error : `Server Error: ${response.status}`;
        throw Object.assign(new Error(message), {status: response.status, code: payload.code});
    }
    let aiText = payload.text;
    const jsonMatch = String(aiText || '').match(/\{[\s\S]*\}/);
    if (jsonMatch) aiText = jsonMatch[0];
    const rawData = JSON.parse(aiText);
    const allOptions = shuffleArray([rawData.correct, ...rawData.wrong]);

    return {
        data: {
            q: rawData.q,
            opts: allOptions,
            ans: allOptions.indexOf(rawData.correct),
            exp: rawData.exp
        },
        soloProof: payload.soloProof,
        ...(payload.helperEvidenceEnabled===true?{helperEvidenceEnabled:true}:{}),
        meta: quizMetaFromRaw(rawData),
        adaptive: rawData.adaptive,
        rank: rankName,
        badge: `${recoveryOrigin ? '📝 訂正練習' : '📚 延伸練習'} | ${subject} · ${knowledgePoint}`,
        extendedPractice: !recoveryOrigin,
        extendedPracticeSubject: subject,
        extendedPracticeKnowledgePoint: knowledgePoint,
        learningSubject:subject, learningTopic:knowledgePoint, learningDifficulty:rawData.adaptive?.difficulty || difficulty,
        recoveryOrigin,
        practiceRangeKey: recoveryOrigin ? freePracticeRangeKey(practice.quiz) : undefined
    };
}

window.hasReadySoloCorrection = () => soloQuestionCache.getQueue().some(item => !!item.recoveryOrigin);

function syncCorrectionPracticeButton(quiz, { busy = false, ready = false, failed = false } = {}) {
    if (window.currentActiveQuiz !== quiz) return;
    const button = document.getElementById('solo-correction-practice');
    if (!button) return;
    button.disabled = busy || ready;
    button.textContent = ready ? '訂正題已就緒 · 下一題優先出題'
        : busy ? '訂正題生成中 · 可先繼續一般練習'
        : failed ? '訂正題生成失敗 · 點此重試'
        : '加入訂正練習 · 訂正修為 +1';
}

function queueCorrectionPractice(practice) {
    const generation = soloCacheRevision;
    const requests = extendedPracticeState.correctionRequests;
    const key = JSON.stringify([practice.uid, practice.scope, practice.recoveryOrigin, practice.knowledgePoint]);
    const existing = requests.get(key);
    if (existing?.generation === generation) return existing.work;
    if (soloQuestionCache.getQueue().some(item => item.recoveryOrigin === practice.recoveryOrigin &&
        item.extendedPracticeKnowledgePoint === practice.knowledgePoint)) {
        syncCorrectionPracticeButton(practice.quiz, { ready: true });
        return Promise.resolve();
    }
    const job = { generation, work: null };
    requests.set(key, job);
    syncCorrectionPracticeButton(practice.quiz, { busy: true });
    window.showToast?.('訂正題已排入背景生成；完成後下一題優先顯示，現在可繼續一般練習。');
    job.work = (async () => {
        try {
            const question = await fetchExtendedPracticeQuestion(practice);
            if (requests.get(key) !== job || generation !== soloCacheRevision ||
                auth.currentUser?.uid !== practice.uid || soloQuestionScope() !== practice.scope ||
                !soloQuestionCache.isCurrent(practice.uid, practice.scope)) return;
            if (!soloQuestionCache.append(question)) throw new Error('訂正題重複或題目格式無效');
            quizBuffer = soloQuestionCache.getQueue();
            syncCorrectionPracticeButton(practice.quiz, { ready: true });
            return question;
        } catch (error) {
            console.warn('[Correction practice]', error);
            if (generation === soloCacheRevision && auth.currentUser?.uid === practice.uid && soloQuestionScope() === practice.scope) {
                syncCorrectionPracticeButton(practice.quiz, { failed: true });
                window.showToast?.(error.status && error.message ? error.message : '訂正題暫時生成失敗，一般練習仍可繼續。');
            }
        } finally {
            if (requests.get(key) === job) requests.delete(key);
        }
    })();
    return job.work;
}

window.startQuizExtendedPractice = async (knowledgePoint, options = {}) => {
    const point = String(knowledgePoint || '').trim().slice(0, 60);
    if (!point || !currentUserData) return;

    const currentQuiz = window.currentActiveQuiz;
    if(currentQuiz?.mode==='trial-tower')return window.queueTrialTowerPractice?.({questionId:currentQuiz.id,point,correction:!!options.correction});
    const uid = auth.currentUser?.uid;
    if (!currentQuiz?.data || !uid || soloNextBusy || window.isOpportunityActive?.()) return;

    const practice = {
        quiz: currentQuiz,
        uid,
        scope: soloQuestionScope(),
        subject: String(currentQuiz.learningSubject || quizHelperState.subject || currentQuiz.extendedPracticeSubject || '綜合').slice(0, 40),
        knowledgePoint: point,
        originQuestion: questionOriginText(currentQuiz.data.q || quizHelperState.question || ''),
        selectedChoice:answeredSoloQuizzes.has(currentQuiz)&&quizHelperState.selectedIndex!==quizHelperState.correctIndex ? quizHelperState.selectedIndex : null,
        recoveryOrigin:options.correction || (answeredSoloQuizzes.has(currentQuiz) && quizHelperState.selectedIndex >= 0 &&
            quizHelperState.selectedIndex !== quizHelperState.correctIndex) ? currentQuiz.data.q : (currentQuiz.recoveryOrigin || '')
    };
    if (practice.recoveryOrigin) return queueCorrectionPractice(practice);
    if (extendedPracticeState.pending?.quiz === currentQuiz && extendedPracticeState.pending.knowledgePoint === point) return;
    extendedPracticeState.pending = practice;
    syncQuizExtendedPracticeControls();
    window.showToast?.(answeredSoloQuizzes.has(currentQuiz)
        ? `已排入「${point}」，按「下一題」開始延伸練習。`
        : `已排入「${point}」，完成本題後按「下一題」開始延伸練習。`);
};

// Tactical wrong answers can be sent into the SAME solo correction queue and
// prompt pipeline without copying that algorithm into the battle page.
window.queueTacticalSoloCorrection = ({question,subject,topic,difficulty,adaptive}={}) => {
    const uid=auth.currentUser?.uid;
    const origin=questionOriginText(String(question||'').trim());
    const point=String(topic||'本題核心觀念').trim().slice(0,60);
    if(!uid||!currentUserData||!origin||!point)
        return Promise.reject(Error('訂正練習需要已登入的有效錯題'));
    syncSoloQuestionCache();
    const quiz={data:{q:origin},learningSubject:String(subject||'綜合').slice(0,40),
        learningTopic:point,learningDifficulty:difficulty||'medium',
        ...(adaptive?{adaptive}:{})};
    return queueCorrectionPractice({
        quiz,uid,scope:soloQuestionScope(),subject:quiz.learningSubject,
        knowledgePoint:point,originQuestion:origin,recoveryOrigin:origin
    }).then(question => {
        // Main's queue catches generator errors to keep normal solo flowing.
        // Verify its actual durable queue before telling the tactical player
        // that the correction was prepared successfully.
        const present=soloQuestionCache.getQueue().some(item =>
            item?.recoveryOrigin===origin&&item?.extendedPracticeKnowledgePoint===point);
        if(!question&&!present)throw Error('訂正題暫時未能生成，請點選重試');
        return question||present;
    });
};

// A tactical helper may recommend an extension topic. Use the original
// fetchExtendedPracticeQuestion generator and its normal solo cache, preserving
// the selected subject, stored range and avoidance history.
window.queueTacticalSoloExtension = async ({question,subject,topic,adaptive}={}) => {
    const uid=auth.currentUser?.uid;
    const point=String(topic||'').trim().slice(0,60);
    if(!uid||!currentUserData||!point)
        throw Error('延伸練習需要已登入帳號及明確觀念');
    syncSoloQuestionCache();
    const scope=soloQuestionScope();
    const practice={
        uid,subject:String(subject||'綜合').slice(0,40),
        knowledgePoint:point,originQuestion:questionOriginText(question),
        quiz:{learningDifficulty:getSmartDifficulty(subject),
            ...(adaptive?{adaptive}:{})},recoveryOrigin:''
    };
    const existing=soloQuestionCache.getQueue().find(item =>
        item?.extendedPractice===true&&item?.extendedPracticeKnowledgePoint===point);
    if(existing)return existing;
    const generated=await fetchExtendedPracticeQuestion(practice);
    if(auth.currentUser?.uid!==uid||soloQuestionScope()!==scope||
       !soloQuestionCache.isCurrent(uid,scope))
        throw Error('修習範圍已變更，請重新選擇延伸練習');
    if(!soloQuestionCache.append(generated))
        throw Error('此延伸題已在待答題庫中');
    quizBuffer=soloQuestionCache.getQueue();
    return generated;
};

window.endQuizExtendedPractice = () => {
    if(window.currentActiveQuiz?.mode==='trial-tower'){window.cancelTrialTowerPractice?.();return;}
    if (!extendedPracticeState.active && !extendedPracticeState.pending) return;
    const wasActive = extendedPracticeState.active;
    extendedPracticeState.active = false;
    extendedPracticeState.subject = '';
    extendedPracticeState.knowledgePoint = '';
    extendedPracticeState.originQuestion = '';
    extendedPracticeState.recoveryOrigin = '';
    extendedPracticeState.pending = null;
    syncQuizExtendedPracticeControls();
    window.showToast?.(wasActive ? '已結束延伸練習，下一題回到原本範圍。' : '已取消下一題的延伸練習。');
};

const quizWhiteboardState = {
    strokes: [],
    currentStroke: null,
    initialized: false,
    resizeFrame: 0
};

function quizWhiteboardElements() {
    return {
        panel: document.getElementById('quiz-whiteboard-panel'),
        stage: document.getElementById('quiz-whiteboard-stage'),
        canvas: document.getElementById('quiz-whiteboard-canvas'),
        question: document.getElementById('quiz-whiteboard-question'),
        toggle: document.getElementById('btn-quiz-whiteboard')
    };
}

function quizWhiteboardCssSize() {
    const { stage } = quizWhiteboardElements();
    if (!stage) return { width: 0, height: 0 };
    const width = Math.max(240, Math.floor(stage.clientWidth || 0));
    const height = Math.max(220, Math.floor(stage.clientHeight || 0));
    return { width, height };
}

function prepareQuizWhiteboardCanvas() {
    const { canvas } = quizWhiteboardElements();
    if (!canvas) return null;
    const { width, height } = quizWhiteboardCssSize();
    if (!width || !height) return null;

    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#1f2937';
    ctx.fillStyle = '#1f2937';
    return { canvas, ctx, width, height };
}

function redrawQuizWhiteboard() {
    const prepared = prepareQuizWhiteboardCanvas();
    if (!prepared) return;
    const { ctx, width, height } = prepared;
    ctx.clearRect(0, 0, width, height);

    for (const stroke of quizWhiteboardState.strokes) {
        if (!Array.isArray(stroke) || stroke.length === 0) continue;
        if (stroke.length === 1) {
            const point = stroke[0];
            ctx.beginPath();
            ctx.arc(point.x * width, point.y * height, 1.25, 0, Math.PI * 2);
            ctx.fill();
            continue;
        }
        ctx.beginPath();
        stroke.forEach((point, index) => {
            const x = point.x * width;
            const y = point.y * height;
            if (index === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
    }
}

function quizWhiteboardPoint(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
        x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    };
}

function initQuizWhiteboard() {
    if (quizWhiteboardState.initialized) return;
    const { canvas } = quizWhiteboardElements();
    if (!canvas) return;
    quizWhiteboardState.initialized = true;

    canvas.addEventListener('pointerdown', (event) => {
        if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;
        const point = quizWhiteboardPoint(event, canvas);
        if (!point) return;
        event.preventDefault();
        canvas.setPointerCapture?.(event.pointerId);
        const stroke = [point];
        quizWhiteboardState.strokes.push(stroke);
        quizWhiteboardState.currentStroke = stroke;
        redrawQuizWhiteboard();
    });

    canvas.addEventListener('pointermove', (event) => {
        const stroke = quizWhiteboardState.currentStroke;
        if (!stroke) return;
        const point = quizWhiteboardPoint(event, canvas);
        if (!point) return;
        event.preventDefault();
        const previous = stroke[stroke.length - 1];
        if (previous && Math.abs(previous.x - point.x) < 0.001 && Math.abs(previous.y - point.y) < 0.001) return;
        stroke.push(point);
        redrawQuizWhiteboard();
    });

    const finishStroke = (event) => {
        if (!quizWhiteboardState.currentStroke) return;
        event?.preventDefault?.();
        quizWhiteboardState.currentStroke = null;
        if (event?.pointerId != null && canvas.hasPointerCapture?.(event.pointerId)) {
            canvas.releasePointerCapture?.(event.pointerId);
        }
    };
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);
    canvas.addEventListener('lostpointercapture', () => {
        quizWhiteboardState.currentStroke = null;
    });

    window.addEventListener('resize', () => {
        const { panel } = quizWhiteboardElements();
        if (!panel || panel.classList.contains('hidden')) return;
        cancelAnimationFrame(quizWhiteboardState.resizeFrame);
        quizWhiteboardState.resizeFrame = requestAnimationFrame(redrawQuizWhiteboard);
    });

    document.addEventListener('keydown', (event) => {
        const { panel } = quizWhiteboardElements();
        if (event.key !== 'Escape' || !panel || panel.classList.contains('hidden')) return;
        event.preventDefault();event.stopImmediatePropagation();
        window.toggleQuizWhiteboard(false);
    });
}

function resetQuizWhiteboard({ close = true } = {}) {
    quizWhiteboardState.strokes = [];
    quizWhiteboardState.currentStroke = null;
    const { panel, toggle } = quizWhiteboardElements();
    if (close && panel) panel.classList.add('hidden');
    if (close) document.body.classList.remove('quiz-whiteboard-open');
    if (toggle) {
        const isOpen = !close && !!panel && !panel.classList.contains('hidden');
        toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        toggle.classList.toggle('active', isOpen);
    }
    if (!close && panel && !panel.classList.contains('hidden')) redrawQuizWhiteboard();
}

window.clearQuizWhiteboard = () => {
    resetQuizWhiteboard({ close: false });
};

window.toggleQuizWhiteboard = (forceOpen) => {
    const { panel, toggle } = quizWhiteboardElements();
    if (!panel) return;
    initQuizWhiteboard();

    const shouldOpen = typeof forceOpen === 'boolean'
        ? forceOpen
        : panel.classList.contains('hidden');

    panel.classList.toggle('hidden', !shouldOpen);
    document.body.classList.toggle('quiz-whiteboard-open', shouldOpen);
    toggle?.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
    toggle?.classList.toggle('active', shouldOpen);

    if (shouldOpen) {
        const sourceQuestion = document.getElementById('question-text');
        const whiteboardQuestion = document.getElementById('quiz-whiteboard-question');
        if (sourceQuestion && whiteboardQuestion) whiteboardQuestion.innerHTML = sourceQuestion.innerHTML;
        requestAnimationFrame(() => {
            redrawQuizWhiteboard();
            panel.querySelector('.quiz-whiteboard-action:last-child')?.focus({ preventScroll: true });
        });
    }
};

function showTrialQuestionStatus(message, retry, inBattle = true) {
    document.getElementById('trial-question-status')?.remove?.();
    const status = document.createElement('div');
    status.id = 'trial-question-status';
    status.className = 'glass-panel p-4 mb-4';
    status.setAttribute('role', 'alert');
    const text = document.createElement('p');
    text.textContent = message || '暫時無法完成，請稍後再試。';
    status.append(text);
    for (const [label, action] of [['重試', retry], inBattle ? ['返回戰場', () => trialQuestionSession?.back()] : ['結束修行', () => window.leaveQuizPage?.()]]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-cyber-primary mt-3 mr-2 px-4 py-2 rounded-lg text-xs';
        button.textContent = label;
        button.onclick = action;
        status.append(button);
    }
    document.getElementById('page-quiz').prepend(status);
}

function displaySoloQuiz(quiz) {
    renderFreePracticeGroup(quiz);
    const session = trialQuestionSession;
    if (!session) {
        if (freePracticeSession && freePracticeSession.uid === auth.currentUser?.uid) window.arrangeFreePracticeGuideAnswerA?.(freePracticeSession.uid, quiz);
        renderQuiz(quiz.data, quiz.rank, quiz.badge);
        soloQuestionCache.markLanguagePresented?.(quiz);
        return;
    }
    soloDraws.set(quiz, soloCacheRevision);
    session.question = quiz;
    session.skipped = false;
    if (quiz.bankQuestionId && !quiz.soloDrawId) {
        quiz.soloDrawId = globalThis.crypto.randomUUID();
        soloQuestionCache.persistActive(quiz);
    }
    const choose = async (index) => {
        if (session.pending || session.skipped || trialQuestionSession !== session ||
            window.currentActiveQuiz !== quiz || answeredSoloQuizzes.has(quiz)) return;
        if (!quiz.bankQuestionId && !quiz.soloProof) {
            window.QASoloQuestionQueue.refreshUnverified();
            if (quiz.extendedPractice) window.currentActiveQuiz = null;
            showTrialQuestionStatus('題目驗證資料尚未就緒，請重新取題。', () => window.QATrialQuestion.next());
            return;
        }
        if (!window.QASoloQuestionQueue.isCurrent(quiz)) {
            showTrialQuestionStatus('修習範圍已變更，請重新取題。', () => window.QATrialQuestion.next());
            return;
        }
        const options = document.getElementById('options-container');
        document.getElementById('trial-question-status')?.remove?.();
        session.pending = true;
        for (const button of options.children) button.disabled = true;
        try {
            const settlement = await session.submit(quiz, index, window.quizStartTime);
            if (trialQuestionSession !== session || window.currentActiveQuiz !== quiz) {
                window.QASoloQuestionQueue.consume(quiz);
                settlement.applyProgress();
                return;
            }
            const { review } = settlement;
            await handleAnswer(review.choice, review.answerIndex, quiz.data.q, review.explanation, settlement);
        } catch (error) {
            if (trialQuestionSession !== session || window.currentActiveQuiz !== quiz) return;
            for (const button of options.children) button.disabled = false;
            showTrialQuestionStatus(error.message, () => choose(index));
        } finally {
            session.pending = false;
        }
    };
    renderQuiz(quiz.data, quiz.rank, quiz.badge, { onAnswer: choose });
}

// Stable local study owner; never call the public tower entry for question replacement.
const openSoloQuestionPage = window.startQuizFlow;
// Keep direct, unstructured question practice available alongside tactical trials.
function recordFreePracticeAnswer(correct, cultivation, receiptId, adaptiveGroupKey) {
    const session = freePracticeSession;
    if (!session || session.uid !== auth.currentUser?.uid) return;
    if (receiptId) {
        if (session.receipts.has(receiptId)) return;
        session.receipts.add(receiptId);
    }
    session.answered++;
    if (correct) session.correct++;
    session.cultivation += Number.isFinite(cultivation) ? cultivation : 0;
    window.advanceFirstFreePracticeGuide?.(session.uid, 'answered');
    if (adaptiveGroupKey && receiptId && syncSoloQuestionCache()) soloQuestionCache.countPracticeAnswer(adaptiveGroupKey);
    return adaptiveGroupKey ? soloQuestionCache.getPracticeGroup() : undefined;
}
// Beta practice remains on its confirmed server scope/revision; its independent
// question validation and concept scheduler are unchanged.
window.beginAdaptiveFreePracticeGroup = (scopeId, revision) => {
    if (!isGroupedFreePractice() || currentUserData?.gameSettings?.sourceMode !== 'adaptive' || !syncSoloQuestionCache()) return null;
    return soloQuestionCache.beginPracticeGroup(JSON.stringify(['adaptive',scopeId,revision]));
};
window.recordFreePracticeAnswer = recordFreePracticeAnswer;
window.startFreeQuizFlow = () => {
    const uid = auth.currentUser?.uid;
    if (window.beginFirstFreePracticeGuide?.(uid)) return;
    if (uid && (freePracticeSession?.uid !== uid || !document.getElementById('page-quiz')?.classList.contains('active-page'))) {
        freePracticeSession = {uid, startedAt: Date.now(), answered: 0, correct: 0, cultivation: 0, pending: 0, receipts: new Set()};
    }
    updateQuizBackLabel();
    return openSoloQuestionPage();
};
window.leaveQuizPage = () => {
    if (trialQuestionSession) return trialQuestionSession.back();
    const session = freePracticeSession;
    if (!session || session.uid !== auth.currentUser?.uid) return window.switchToPage('page-home');
    if (session.pending || window.isSoloCultivationFeedbackActive?.()) {
        window.showToast?.('正在確認本題成果，請稍後再結束修行。');
        return;
    }
    if (!session.answered) {
        freePracticeSession = null;
        return window.switchToPage('page-home');
    }
    if (freePracticeRecap?.open) return;
    if (document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'free-practice-recap';
    dialog.setAttribute('aria-labelledby', 'free-practice-recap-title');
    const seconds = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000));
    const duration = Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒';
    const accuracy = (session.correct / session.answered * 100).toFixed(1).replace(/\.0$/, '') + '%';
    const score = (session.cultivation > 0 ? '+' : '') + session.cultivation;
    dialog.innerHTML = '<div class="recap-seal" aria-hidden="true"><i class="fa-solid fa-yin-yang"></i></div>'+
        '<h2 id="free-practice-recap-title">修行圓滿</h2><p>一念一悟，皆為仙道之基。</p>'+
        '<dl><div><dt>修行時長</dt><dd data-recap="duration"></dd></div>'+
        '<div><dt>作答題數</dt><dd data-recap="answered"></dd></div>'+
        '<div><dt>答對題數</dt><dd data-recap="correct"></dd></div>'+
        '<div><dt>正確率</dt><dd data-recap="accuracy"></dd></div></dl>'+
        '<p>本次修為變化</p><strong data-recap="score" class="recap-seal"></strong>'+
        '<div class="recap-actions"><button type="button" data-recap-continue>繼續修行</button><button type="button" data-recap-home>返回宗門</button></div>';
    for (const [key, value] of Object.entries({duration,answered:session.answered,correct:session.correct,accuracy,score})) {
        dialog.querySelector('[data-recap="'+key+'"]').textContent = value;
    }
    dialog.querySelector('[data-recap-continue]').onclick = () => dialog.close();
    dialog.querySelector('[data-recap-home]').onclick = () => {
        if (freePracticeSession === session) freePracticeSession = null;
        window.advanceFirstFreePracticeGuide?.(session.uid, 'recap-home');
        dialog.close();
        window.switchToPage('page-home');
    };
    dialog.addEventListener('close', () => {
        if (freePracticeRecap === dialog) freePracticeRecap = null;
        dialog.remove();
    }, {once:true});
    freePracticeRecap = dialog;
    document.body.append(dialog);
    dialog.showModal();
    window.advanceFirstFreePracticeGuide?.(session.uid, 'recap');
};
window.addEventListener('xiuxian:user-data-ready', () => {
    if (freePracticeSession && freePracticeSession.uid !== auth.currentUser?.uid) {
        freePracticeSession = null;
        freePracticeRecap?.close();
    }
});
function updateQuizBackLabel() {
    const label = document.querySelector('#btn-quiz-home span');
    if (label) label.textContent = trialQuestionSession ? '返回戰場' : freePracticeSession ? '結束修行' : '返回宗門';
}
window.QATrialQuestion = Object.freeze({
    async open(callbacks) {
        trialQuestionSession = { ...callbacks };
        updateQuizBackLabel();
        document.body.classList.add('trial-question-active');
        await openSoloQuestionPage();
    },
    async next() {
        if (pendingQuizScopeExclusions) {
            currentUserData.questionScopeExclusions = pendingQuizScopeExclusions;
            pendingQuizScopeExclusions = null;
            syncSoloQuestionCache();
        }
        if (trialQuestionSession) await openSoloQuestionPage();
    },
    close() {
        if (!trialQuestionSession) return false;
        const { question } = trialQuestionSession;
        trialQuestionSession = null;
        updateQuizBackLabel();
        soloQuizOpenSerial += 1;
        if (window.currentActiveQuiz === question && answeredSoloQuizzes.has(question)) window.currentActiveQuiz = null;
        document.getElementById('trial-question-status')?.remove?.();
        if (question && reportQuizSnapshot === question) {
            reportQuizSnapshot = null;
            document.getElementById('report-modal')?.classList.add('hidden', 'opacity-0');
        }
        resetQuizWhiteboard({ close: true });
        quizHelperState.requestSerial++;
        document.body.classList.remove('quiz-helper-fullscreen-open', 'trial-question-active');
        if (pendingQuizScopeExclusions) {
            currentUserData.questionScopeExclusions = pendingQuizScopeExclusions;
            pendingQuizScopeExclusions = null;
            syncSoloQuestionCache();
        }
        return true;
    }
});

function renderQuiz(data, rank, topic, {study = false, onAnswer = null} = {}) {
    const priorReceipt=document.getElementById('feedback-section');
    if(priorReceipt){globalThis.QARewardPresentation?.detachGuidance?.(priorReceipt);priorReceipt.removeAttribute?.('data-realm-confirmed-settlement');}
    document.getElementById('solo-correction-practice')?.remove();
    document.getElementById('solo-correction-hint')?.remove();
    const quizPage = document.getElementById('page-quiz');
    const finishQuestionTransition = beginSceneTransition(quizPage, quizPage, 'scroll', 'solo-question', true);
    // Rendering stays synchronous; the old question dissolves over the new one.
    queueMicrotask(finishQuestionTransition);
    // 每一道新題使用全新的計算空間與問答脈絡，避免上一題殘留。
    resetQuizWhiteboard({ close: true });
    resetQuizHelper(data, { topic });
    window.QAAdaptiveLearning?.render(window.currentActiveQuiz);
    window.syncQuizScopeExclusionButton?.(window.currentActiveQuiz);
    syncQuizExtendedPracticeControls();
    document.getElementById('quiz-loading').classList.add('hidden');
    document.getElementById('quiz-container').classList.remove('hidden');
    const points = window.QAKnowledgePoints.labels(window.currentActiveQuiz);
    document.getElementById('quiz-badge').textContent = String(topic || '題目類型')
        .replace(/^(?:🎯|📚|📝)\s*/u, '').replace(/\s*\|\s*/g, ' · ');
    document.getElementById('quiz-badge-context').textContent = [
        rank, points.length ? '知識點：' + points.map(point => point.name).join('、') : ''
    ].filter(Boolean).join(' · ');
    const correctionNotice = document.getElementById('quiz-correction-notice');
    if (correctionNotice) correctionNotice.hidden = !window.currentActiveQuiz?.recoveryOrigin;
    
    const questionTextEl = document.getElementById('question-text');
    // 更換題目時先清理舊公式，避免 MathJax 快取殘留。
    const container = document.getElementById('options-container');
    window.quizMathClear?.([questionTextEl, container]);
    const renderedQuestion = globalThis.QAQuestionPresentation.stemMarkup(data.q, window.quizMathRichText || formatQuizRichText);
    questionTextEl.innerHTML = renderedQuestion;
    const whiteboardQuestionEl = document.getElementById('quiz-whiteboard-question');
    if (whiteboardQuestionEl) whiteboardQuestionEl.innerHTML = renderedQuestion;

    // 所有選項均採與題幹／解析完全相同的安全 LaTeX 格式化器。
    const optionsQuiz=window.currentActiveQuiz,optionsUid=auth.currentUser?.uid||'';
    const buildOptions=()=>{
        container.replaceChildren();
        data.opts.forEach((optText, idx) => {
            const btn = document.createElement('button');
            btn.id = `option-btn-${idx}`;
            btn.className = "w-full text-left p-4 bg-slate-700 hover:bg-slate-600 rounded-lg transition border border-slate-600 flex items-center gap-3 active:scale-95 mb-2";
            btn.type = "button"; btn.dataset.qyOption = "";
            btn.innerHTML = globalThis.QAQuestionPresentation.optionMarkup(optText, idx, {rich:window.quizMathRichText || formatQuizRichText});
            btn.onclick = () => {
                if(globalThis.QAQuestionVisualUI?.allowAnswer(data.q,data.opts)===false)return;
                if (onAnswer) return onAnswer(idx);
                const practice = freePracticeSession;
                if (practice && practice.uid === auth.currentUser?.uid) {
                    practice.pending++;
                    return Promise.resolve(handleAnswer(idx, data.ans, data.q, data.exp)).finally(() => { practice.pending--; });
                }
                return handleAnswer(idx, data.ans, data.q, data.exp);
            };
            container.appendChild(btn);
        });
    };
    buildOptions();
    window.repairQuizOptions=()=>{
        if(window.currentActiveQuiz!==optionsQuiz||(auth.currentUser?.uid||'')!==optionsUid||quizHelperState.answered||isAnswering||trialQuestionSession?.pending||trialQuestionSession?.skipped)return false;
        if(optionsQuiz?.mode==='trial-tower'&&!window.QAStudyQuestion?.canAnswer?.())return false;
        window.quizMathClear?.(container);buildOptions();void window.quizMathTypeset?.(container);return true;
    };

    // The same unanswered question can be revisited; reuse its event ID.
    const analyticsQuiz = window.currentActiveQuiz;
    if (analyticsQuiz) analyticsQuiz.analyticsStartEventId ||= window.newPlayerAnalyticsEventId?.();
    if (!study) void window.trackPlayerAnalytics?.('question_started', { mode: 'solo', eventId: analyticsQuiz?.analyticsStartEventId });

    // 等 MathJax 初始化後依序排版，避免快速換題時併發渲染。
    const mathTargets = [questionTextEl, container, whiteboardQuestionEl].filter(Boolean);
    if (window.quizMathTypeset) void window.quizMathTypeset(mathTargets);
    else void window.MathJax?.typesetPromise?.(mathTargets).catch(err => console.warn('[Quiz Math]', err));
}

window.getQuizInterfaceState=()=>{
    const container=document.getElementById('options-container'),stem=document.getElementById('question-text');
    const buttons=Array.from(container?.querySelectorAll('button[id^="option-btn-"]')||[]);
    const answered=quizHelperState.answered,pending=!answered&&(isAnswering||trialQuestionSession?.pending||(window.currentActiveQuiz?.mode==='trial-tower'&&!window.QAStudyQuestion?.canAnswer?.()));
    return {expectedOptions:Math.min(10,window.currentActiveQuiz?.data?.opts?.length||0),renderedOptions:buttons.length,
        clickableOptions:buttons.filter(button=>!button.disabled&&typeof button.onclick==='function'&&button.getClientRects().length).length,
        answerPending:!!pending,mathFallback:!![stem,container].some(node=>node?.querySelector('.quiz-math-fallback')),
        mathError:!![stem,container].some(node=>node?.querySelector('mjx-merror,.mjx-merror,[data-mjx-error]'))};
};

window.QAStudyQuestion = createStudyQuestionBridge({
    userId: () => auth.currentUser?.uid, rankName: () => getRankName(currentUserData?.stats?.rankLevel || 0),
    render: renderQuiz, answer: handleAnswer, resetWhiteboard: resetQuizWhiteboard, resetHelper: resetQuizHelper,
    syncTools: syncQuizExtendedPracticeControls, practiceStatus: syncCorrectionPracticeButton,
    beginSession() {
        const previous={soloSession,extended:{...extendedPracticeState}};
        soloSession={active:true,mode:'trial-tower',correctCount:0,wrongCount:0,history:[],currentStep:0};
        for(const id of ['solo-correct-count','solo-wrong-count']){const el=document.getElementById(id);if(el)el.textContent='0';}
        Object.assign(extendedPracticeState,{active:false,pending:null,correctionRequests:new Map()});
        return previous;
    },
    endSession(previous,sameOwner) {
        if(previous&&sameOwner){soloSession=previous.soloSession;Object.assign(extendedPracticeState,previous.extended);}
        else{soloSession={active:false};Object.assign(extendedPracticeState,{active:false,pending:null,correctionRequests:new Map()});}
    }
});

// Open the normal scope editor without recording an answer or changing the streak.
window.openQuizScopeSettings = () => {
    if (isAnswering || trialQuestionSession?.pending || window.isSoloCultivationFeedbackActive?.()) return false;
    if (typeof window.openCurriculumStudio !== 'function') {
        window.showToast?.('範圍設定準備中，請稍後再試。');
        return false;
    }
    // Scope editor is an overlay: keep the live quiz and trial session underneath.
    // Returning from quiz goes back to quiz; opening from settings stays in settings.
    const origin = document.querySelector('.page-section.active-page')?.id || 'page-settings';
    window.openCurriculumStudio({ returnPage: origin });
    return true;
};
// Older cached quiz markup uses this name; it now opens settings too.
window.giveUpQuiz = window.openQuizScopeSettings;

// 問道題目錯誤回報：審核與補償統一由後端核發；前端只顯示真正完成的交易結果。
let reportSubmitting = false;
let reportQuizSnapshot = null;
let reportCloseTimer = null;

function reportStatus(message = '', isError = false) {
    const status = document.getElementById('report-input-status');
    if (!status) return;
    globalThis.QAQuestionPresentation.setLearningStatus(status,isError?'error':'neutral',message);
    status.classList.toggle('hidden', !message);
    status.classList.toggle('text-red-300', isError);
    status.classList.toggle('text-yellow-200', !isError);
}

function reportLoadingStatus(message) {
    const status = document.getElementById('report-loading-status');
    globalThis.QAQuestionPresentation.setLearningStatus(status,'reviewing',message);
}

async function waitForReportAnswerSaved(promise, deadlineMs = 12000) {
    let timer;
    try {
        await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('答題資料仍在同步，請稍後再按「送出審查」；目前尚未送審或發放補償。')), deadlineMs);
            })
        ]);
    } finally {
        clearTimeout(timer);
    }
}

function reportView(name) {
    for (const view of ['input', 'loading', 'result']) {
        const el = document.getElementById('report-' + view + '-view');
        if (!el) continue;
        el.classList.toggle('hidden', view !== name);
        el.style.display = view === name && view !== 'input' ? 'flex' : '';
    }
}

function renderReportOutcome({ kind, title, message, actionText = '關閉', onAction = window.closeReportModal, showClose = false }) {
    const colors = {
        approved: { icon: 'circle-check', className: 'text-green-400' },
        rejected: { icon: 'circle-xmark', className: 'text-red-400' },
        incomplete: { icon: 'circle-exclamation', className: 'text-yellow-400' }
    };
    const appearance = colors[kind] || colors.incomplete;
    document.getElementById('report-result-icon').innerHTML =
        '<i class="fa-solid fa-' + appearance.icon + ' ' + appearance.className + '"></i>';
    const heading = document.getElementById('report-result-title');
    heading.textContent = title;
    heading.className = 'text-lg font-bold mb-2 ' + appearance.className;
    globalThis.QAQuestionPresentation.setLearningStatus(document.getElementById('report-result-msg'),globalThis.QAQuestionPresentation.reportState(kind),message);

    const action = document.getElementById('report-result-action');
    action.textContent = actionText;
    action.onclick = onAction;
    const close = document.getElementById('report-result-close');
    if (close) close.classList.toggle('hidden', !showClose);
    reportView('result');
}

window.openReportModal = () => {
    if (reportSubmitting) {
        reportLoadingStatus('本次回報仍在處理，請勿重複送審。');
        return;
    }
    if (reportCloseTimer) { clearTimeout(reportCloseTimer); reportCloseTimer = null; }
    const quiz = window.currentActiveQuiz;
    if (!quiz?.data?.q || !Array.isArray(quiz.data.opts)) {
        alert('找不到目前題目，請重新開啟問道。');
        return;
    }
    reportQuizSnapshot = quiz;
    const modal = document.getElementById('report-modal');
    const box = document.getElementById('report-box');
    reportView('input');
    document.getElementById('report-reason').value = '';
    reportStatus();
    reportLoadingStatus('正在準備審核…');
    document.getElementById('report-result-icon').innerHTML = '';
    document.getElementById('report-result-title').textContent = '';
    document.getElementById('report-result-msg').textContent = '';
    const btn = document.getElementById('report-result-action');
    if (btn) {
        btn.onclick = () => closeReportModal();
        btn.textContent = '關閉';
    }
    document.getElementById('report-result-close')?.classList.add('hidden');
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
        modal.classList.remove('opacity-0');
        box.classList.remove('scale-95');
        box.classList.add('scale-100');
    });
};

window.closeReportModal = () => {
    if (reportSubmitting) return;
    const modal = document.getElementById('report-modal');
    const box = document.getElementById('report-box');
    modal.classList.add('opacity-0');
    box.classList.remove('scale-100');
    box.classList.add('scale-95');
    reportQuizSnapshot = null;
    if (reportCloseTimer) clearTimeout(reportCloseTimer);
    reportCloseTimer = setTimeout(() => {
        if (modal.classList.contains('opacity-0')) modal.classList.add('hidden');
        reportCloseTimer = null;
    }, 300);
};

// A real MathJax parser failure on an unanswered question is an automatic
// question-error review, not merely a debug warning. The review is deliberately
// detached from the modal/answer handler so the player can keep answering.
const automaticMathReviewAttempts = new Set();
window.addEventListener('qa:invalid-tex', event => {
    const node = event.detail?.node, page = document.getElementById('page-quiz');
    const inQuestion = ['question-text','options-container','quiz-whiteboard-question'].some(id => {
        const section = document.getElementById(id);
        return !!section && (node === section || section.contains?.(node));
    });
    if (!node?.isConnected || !page?.contains(node) ||
        !page.classList.contains('active-page') || !inQuestion ||
        quizHelperState.answered || isAnswering) return;
    const quiz = window.currentActiveQuiz, user = auth.currentUser, data = quiz?.data;
    const trial = trialQuestionSession;
    if (!user?.uid || !data?.q || !Array.isArray(data.opts) ||
        !Number.isInteger(Number(data.ans)) || data.ans < 0 ||
        data.ans >= data.opts.length) return;
    const key = user.uid + '\\n' + String(quiz.id || '') + '\\n' + data.q;
    if (automaticMathReviewAttempts.has(key)) return;
    automaticMathReviewAttempts.add(key);
    const reason = '玩家作答時 MathJax 無法解析 TeX，公式已降級為原始文字。' +
        '請檢查題幹與選項的公式、符號及排版是否影響正常作答。' +
        '畫面片段：' + String(event.detail.source || '').replace(/\\s+/g,' ').slice(0,220);
    void (async () => {
        try {
            if (trial?.question === quiz && trial.reviewMath) {
                const result = await trial.reviewMath(quiz);
                if (!result?.submitted) throw new Error('公式錯誤自動送審暫時失敗');
                if (trialQuestionSession === trial && window.currentActiveQuiz === quiz &&
                    auth.currentUser?.uid === user.uid)
                    window.showToast?.('偵測到公式顯示錯誤，已自動送審。');
                return;
            }
            const token = await user.getIdToken();
            if (auth.currentUser?.uid !== user.uid) return;
            const autoReviewEndpoint = '/api/verify-report';
            const response = await fetch(autoReviewEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({
                    question: data.q, options: data.opts, correctIndex: data.ans,
                    explanation: data.exp || '', userReason: reason,
                    soloProof: quiz.soloProof,
                    ...(quiz.mode === 'trial-tower' ? {
                        towerRunId: quiz.towerRunId, towerQuestionId: quiz.towerQuestionId
                    } : {})
                })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || ['invalid','unauthorized','unavailable'].includes(result.status))
                throw new Error(result.reason || '公式錯誤自動送審暫時失敗');
            if (result.compensated && Number.isFinite(Number(result.newGold)) &&
                Number.isFinite(Number(result.newTotalScore)) &&
                auth.currentUser?.uid === user.uid && currentUserData?.stats) {
                currentUserData.stats.gold = Number(result.newGold);
                currentUserData.stats.totalScore = Number(result.newTotalScore);
                updateUIStats();
            }
            if (window.currentActiveQuiz === quiz && auth.currentUser?.uid === user.uid)
                window.showToast?.('偵測到公式顯示錯誤，已自動送審。');
        } catch (error) {
            // A temporary failure can be retried by rerendering the same
            // question or using the ordinary 題目有錯 button.
            automaticMathReviewAttempts.delete(key);
            console.warn('[Quiz Math Auto Review] automatic review unavailable', error);
        }
    })();
});

// Helpers submit the exact question snapshot; changing question/account invalidates a late reply.
window.reportQuizHelperIssue = async ({ quiz, uid, reason, hideAnswer = false } = {}) => {
    const text = String(reason || '').trim().slice(0, 1200);
    if (!uid || uid !== auth.currentUser?.uid || quiz !== window.currentActiveQuiz || !quiz?.data?.q || text.length < 6) return;
    if (reportSubmitting || quiz.helperReportUid === uid) return;
    quiz.helperReportUid = uid;
    try {
        window.openReportModal();
        if (reportQuizSnapshot !== quiz) { delete quiz.helperReportUid; return; }
        if (hideAnswer) quiz.helperReviewRedacted = true;
        document.getElementById('report-reason').value = hideAnswer
            ? '問道助手核對後發現題目、選項或解析可能不一致，請重新審核。' : text;
        const result = await window.submitReport({ helperReason: hideAnswer ? text : '' });
        // No success marker on network, AI or persistence failures; a later check can retry.
        if (!['confirmed','duplicate','rejected','limit'].includes(result?.status)) delete quiz.helperReportUid;
    } catch (error) {
        delete quiz.helperReportUid;
        console.warn('[Quiz helper report]', error);
    }
};

window.submitReport = async ({ helperReason = '' } = {}) => {
    if (reportSubmitting) return;
    const reason = String(helperReason || document.getElementById('report-reason').value).trim();
    if (reason.length < 6) {
        reportStatus('請具體指出題目錯誤，至少輸入 6 個字元。', true);
        return;
    }
    const quiz = reportQuizSnapshot;
    if (!quiz?.data || quiz !== window.currentActiveQuiz) {
        reportStatus('題目已變更，請關閉視窗並在目前題目重新回報。', true);
        return;
    }
    const user = auth.currentUser;
    if (!user || user.uid !== currentUserData?.uid && currentUserData?.uid) {
        reportStatus('登入狀態已變更，請重新登入。', true);
        return;
    }
    const trial = trialQuestionSession;
    reportSubmitting = true;
    reportStatus();
    reportView('loading');
    reportLoadingStatus('正在等待答題資料同步…');
    let reportStage = 'save-answer';
    try {
        if (quiz.answerPersistenceDeferred && !quiz.answerPersistence) {
            // Do not persist every neutral answer. Save this answer only if the
            // player opens an actual report; the server alone calculates rewards.
            quiz.answerPersistenceDeferred = false;
            quiz.answerPersistence = updateDoc(doc(db, "users", user.uid), {
                'stats.lastQuizAnswer': currentUserData.stats.lastQuizAnswer,
                'stats.totalAnswered': currentUserData.stats.totalAnswered,
                'stats.currentStreak': currentUserData.stats.currentStreak
            });
            void quiz.answerPersistence.catch(() => {
                quiz.answerPersistence = null;
                quiz.answerPersistenceDeferred = true;
            });
        }
        if (quiz.answerPersistence) await waitForReportAnswerSaved(quiz.answerPersistence);
        if (window.currentActiveQuiz !== quiz || auth.currentUser?.uid !== user.uid) {
            throw new Error('題目或登入身分已變更，請重新開啟回報。');
        }
        reportStage = 'get-token';
        reportLoadingStatus('正在確認登入狀態…');
        const token = trial ? null : await user.getIdToken();
        reportStage = 'request';
        reportLoadingStatus('已送交 AI 審核，正在核對題目與補償…');
        const res = trial ? null : await fetch('/api/verify-report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({
                ...(quiz.mode==='trial-tower'?{towerRunId:quiz.towerRunId,towerQuestionId:quiz.towerQuestionId}:{}),
                question: quiz.data.q,
                options: quiz.data.opts,
                correctIndex: quiz.data.ans,
                explanation: quiz.data.exp,
                userReason: reason,
                soloProof: quiz.soloProof
            })
        });
        reportStage = 'response';
        reportLoadingStatus('正在確認審核結果…');
        const result = trial ? await trial.report(quiz, reason) : await res.json().catch(() => ({}));
        if (trial && (trialQuestionSession !== trial || window.currentActiveQuiz !== quiz)) return result;
        if (trial && result.questionSkipped) {
            trial.skipped = true;
            window.QASoloQuestionQueue.consume(quiz);
            window.currentActiveQuiz = quiz;
            for (const button of document.getElementById('options-container').children) button.disabled = true;
        }
        if (quiz.helperReviewRedacted === true) {
            // 審核仍使用完整證據；作答前的結果視窗與重試表單不顯示可能含正解的理由。
            result.reason = result.status === 'confirmed'
                ? '獨立審核已確認這道題目有誤。'
                : result.status === 'limit' && result.valid === true
                    ? '獨立審核已確認這道題目有誤；今日補償獎勵已達上限。'
                : result.status === 'duplicate'
                    ? '這道題目先前已完成錯題處理，不會重複發放獎勵。'
                : result.status === 'rejected' ? '獨立審核未確認這道題目有實質錯誤。'
                    : '本次題目審核尚未完成，請稍後重試。';
        }
        if ((res && !res.ok) || ['unavailable', 'invalid', 'unauthorized'].includes(result.status)) {
            const error = new Error(result.reason || '題目回報暫時無法處理，請稍後重試。');
            error.httpStatus = res?.status;
            error.phase = result.phase || reportStage;
            throw error;
        }

        const skipVerifiedQuestion = () => {
            closeReportModal();
            // A late review must not skip the player's newer question.
            if (window.currentActiveQuiz !== quiz || auth.currentUser?.uid !== user.uid ||
                !document.getElementById('page-quiz')?.classList.contains('active-page')) return;
            if(trial){if(trialQuestionSession===trial)void trial.skip();return;}
            if(quiz.mode==='trial-tower'){void quiz.onVerifiedSkip?.();return;}
            syncSoloQuestionCache();
            if (soloQuestionCache.getActive()?.data?.q === quiz.data?.q) {
                soloQuestionCache.consumeActive({ remember: true });
            } else {
                soloQuestionCache.remember?.(quiz);
            }
            window.currentActiveQuiz = null;
            void fillBuffer();
            // The report fade must not invoke the tower entry or reopen a page
            // the player has left during that delay.
            const opening = ++soloQuizOpenSerial;
            setTimeout(() => {
                if (opening === soloQuizOpenSerial && auth.currentUser?.uid === user.uid &&
                    !window.currentActiveQuiz && document.getElementById('page-quiz')?.classList.contains('active-page'))
                    void openSoloQuestionPage();
            }, 300);
        };
        const retryReport = () => {
            // Keep the entered reason so a transient server failure is retryable.
            reportStatus();
            reportView('input');
        };

        // PvE intentionally pays no report gold: it settles battle rewards
        // separately, but still grants eligible cultivation and stamina refunds.
        // Use the mode-specific award contract, not 100 gold for every mode.
        const committed = result.status === 'confirmed' && result.compensated === true &&
            Number.isFinite(Number(result.newGold)) && Number.isFinite(Number(result.newTotalScore));
        const paidSolo = !trial && committed && result.goldAdded === 100;
        const paidBattle = !!trial && committed && result.goldAdded === 0 && !!result.battle;
        const verifiedAction = trial && !result.questionSkipped ? window.closeReportModal : skipVerifiedQuestion;
        const verifiedActionText = trial
            ? (result.questionSkipped ? '下一題／返回戰場' : '關閉')
            : (quiz.mode === 'trial-tower' ? '返回戰場出招' : '跳過錯題');
        const staminaMessage = trial && Number.isFinite(Number(result.staminaRefunded))
            ? '\n本回合已補正 ' + Math.max(0, Number(result.staminaRefunded)) + ' 體力。' : '';

        if (paidSolo || paidBattle) {
            const refunded = Math.max(0, Number(result.cultivationRefund) || 0);
            const extra = Math.max(0, Number(result.cultivationBonus) || 0);
            if (!trial && currentUserData?.stats && auth.currentUser?.uid === user.uid) {
                // The battle callback already applies authoritative progress.
                // Do not overwrite it with a potentially older award snapshot.
                currentUserData.stats.gold = Number(result.newGold);
                currentUserData.stats.totalScore = Number(result.newTotalScore);
                updateUIStats();
            }
            if (window.currentActiveQuiz === quiz) await quiz.onVerifiedError?.();
            renderReportOutcome({
                kind: 'approved',
                title: '審查通過 ✅',
                message: (result.reason || '題目確認有誤。') +
                    '\n返還修為 ' + refunded + '，額外獎勵 +' + extra +
                    ' 修為；共 +' + (refunded + extra) + ' 修為已入帳。' +
                    (trial ? staminaMessage + '\nPvE 不另發 100 靈石，戰鬥獎勵依關卡結算。' : '另有 100 靈石已入帳。'),
                actionText: verifiedActionText,
                onAction: verifiedAction
            });
        } else if (result.status === 'limit' && result.valid === true) {
            if (window.currentActiveQuiz === quiz) await quiz.onVerifiedError?.();
            renderReportOutcome({
                kind: 'approved',
                title: '題目已確認有誤 · 今日補償達上限',
                message: (result.reason || '此題已確認有誤，但今日補償獎勵已達上限。') +
                    staminaMessage + '\n本次不會額外發放修為或靈石。',
                actionText: verifiedActionText,
                onAction: verifiedAction
            });
        } else if (result.status === 'duplicate') {
            if (window.currentActiveQuiz === quiz) await quiz.onVerifiedError?.();
            renderReportOutcome({
                kind: 'approved',
                title: '此題已通過審查 ✅',
                message: (result.reason || '此題先前已完成錯題處理，不會重複發放獎勵。') +
                    staminaMessage,
                actionText: verifiedActionText,
                onAction: verifiedAction
            });
        } else if (result.status === 'rejected') {
            renderReportOutcome({
                kind: 'rejected',
                title: '審查未通過 ❌',
                message: (result.reason || '目前沒有足夠證據確認題目錯誤。') +
                    '\n本次不發放補償，可關閉視窗繼續作答。'
            });
        } else {
            // A malformed or uncertain settlement is not a rejected review.
            // Never claim payment success without authoritative award fields.
            const limitReached = result.status === 'limit';
            const verifiedUnsettled = result.status === 'confirmed';
            renderReportOutcome({
                kind: 'incomplete',
                title: verifiedUnsettled ? '錯題已確認 · 補償狀態待核實'
                    : limitReached ? '今日補償已達上限' : '本次審查未完成',
                message: (result.reason || '審核服務暫時無法處理，請重新送審。') +
                    '\n伺服器尚未回傳符合此模式的完整補償紀錄，無法據此判定是否已入帳。',
                actionText: limitReached ? '關閉' : '重新查詢／送審',
                onAction: limitReached ? window.closeReportModal : retryReport,
                showClose: !limitReached
            });
        }
        return result;
    } catch (error) {
        if (trial && (trialQuestionSession !== trial || window.currentActiveQuiz !== quiz)) return;
        // 明確記錄階段及 HTTP 狀態，避免只看見 main-legacy.js 的統一警告行號。
        console.warn('[Question report]', {
            phase: error?.phase || reportStage,
            httpStatus: error?.httpStatus || null,
            code: error?.code || null,
            message: error?.message || String(error)
        });
        // A transport/AI/payment error is not a review rejection.
        // Keep the entered reason and offer a retry rather than silently resetting.
        renderReportOutcome({
            kind: 'incomplete',
            title: '本次審查未完成',
            message: (error?.message || '題目審核暫時無法完成，請稍後重試。') +
                '\n本次尚未確認補償入帳。',
            actionText: '重新送審',
            onAction: () => { reportStatus(); reportView('input'); },
            showClose: true
        });
    } finally {
        reportSubmitting = false;
    }
};


// ==========================================
//  🚀 隨機邀請系統 & 對戰邏輯
// ==========================================

async function invitationServerRequest(path, body = {}, signal = undefined) {
    const user = auth.currentUser;
    if (!user) throw new Error('請先登入');
    const request = new AbortController();
    const abort = () => request.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    // The server's idle long poll ends at 25s. A stalled transport or token
    // refresh must not leave the listener apparently active forever.
    const timer = setTimeout(abort, path.endsWith('/listen') ? 30000 : 15000);
    let cancelTokenWait;
    const cancelled = new Promise((_, reject) => {
        cancelTokenWait = () => reject(Object.assign(new Error('邀請連線已中止或逾時'), { name: 'AbortError' }));
        request.signal.addEventListener('abort', cancelTokenWait, { once: true });
        if (request.signal.aborted) cancelTokenWait();
    });
    try {
        const token = await Promise.race([user.getIdToken(), cancelled]);
        const response = await fetch(path, {
            method: 'POST',
            cache: 'no-store',
            signal: request.signal,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify(body || {})
        });
        const payload = await response.json().catch(error => {
            if (request.signal.aborted) throw error;
            return {};
        });
        if (!response.ok || payload.ok !== true) {
            const error = new Error(payload.error || '邀請服務暫時無法使用');
            error.status = response.status;
            throw error;
        }
        return payload;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        request.signal.removeEventListener('abort', cancelTokenWait);
    }
}

function inviteHandlerReady(invite) {
    if (gameTitleEntry?.screen) return false;
    if (Number(invite?.dungeonVersion) > 0) return true;
    if (Number(invite?.raidVersion) > 0) return typeof window.joinRaidRoomInvite === 'function';
    if (Number(invite?.modeVersion) > 0) return typeof window.joinBattleRoomV2 === 'function';
    return true;
}

function invitationBlockedByCombat() {
    try {
        const battleBlocked = typeof window.isXiuxianBattleInviteBlocked === 'function'
            ? window.isXiuxianBattleInviteBlocked()
            : window.isXiuxianBattleBusy?.();
        if (battleBlocked) return true;
        if (window.isXiuxianRaidInviteBlocked?.()) return true;
    } catch (_) {}
    return false;
}

function dismissVisibleGameInvites() {
    pendingIncomingInvites.clear();
    document.querySelectorAll?.('[data-duel-invite]')?.forEach?.(toast => toast.remove());
}

window.addEventListener('xiuxian:invite-blocked', dismissVisibleGameInvites);

function receiveIncomingInvite(invite) {
    if (!invite?.id) return;
    if (invite.type === 'sparring-invite') {
        if (window.QA_SPARRING_PUBLIC_ENABLED === true) window.dispatchEvent(new CustomEvent('xiuxian:sparring-invite'));
        return;
    }
    if (invite.type === 'friend-request') {
        window.dispatchEvent(new CustomEvent('xiuxian:friend-request'));
        return;
    }
    const born = Number(invite.createdAtMs) || Date.now();
    if (Date.now() - born >= 2 * 60 * 1000) {
        pendingIncomingInvites.delete(invite.id);
        return;
    }
    if (invitationBlockedByCombat()) {
        pendingIncomingInvites.delete(invite.id);
        return;
    }
    if (!inviteHandlerReady(invite)) {
        pendingIncomingInvites.set(invite.id, invite);
        return;
    }
    pendingIncomingInvites.delete(invite.id);
    showInviteToast(invite.id, invite);
}

function flushPendingIncomingInvites() {
    if (invitationBlockedByCombat()) {
        dismissVisibleGameInvites();
        return;
    }
    for (const [id, invite] of [...pendingIncomingInvites]) {
        const born = Number(invite?.createdAtMs) || Date.now();
        if (Date.now() - born >= 2 * 60 * 1000) {
            pendingIncomingInvites.delete(id);
            continue;
        }
        if (!inviteHandlerReady(invite)) continue;
        pendingIncomingInvites.delete(id);
        showInviteToast(id, invite);
    }
}

function startInvitationListener() {
    if (inviteUnsub) inviteUnsub();
    const user = auth.currentUser;
    if (!user || !currentUserData || !window.__xiuxianMigrationApproved) return;

    const listenUid = user.uid;
    const controller = new AbortController();
    let active = true;
    const stop = () => {
        active = false;
        controller.abort();
        if (inviteUnsub === stop) inviteUnsub = null;
    };
    inviteUnsub = stop;
    inviteListenerLastActivity = Date.now();

    void (async () => {
        while (active && auth.currentUser?.uid === listenUid) {
            try {
                inviteListenerLastActivity = Date.now();
                const payload = await invitationServerRequest('/api/invitations/listen', {}, controller.signal);
                inviteListenerLastActivity = Date.now();
                const invites = Array.isArray(payload.invitations) ? payload.invitations : [];
                for (const invite of invites) {
                    if (!active || auth.currentUser?.uid !== listenUid) break;
                    receiveIncomingInvite(invite);
                }
                flushPendingIncomingInvites();
            } catch (error) {
                // Only a lifecycle stop ends this loop. A request timeout
                // should reconnect instead of silently disabling invitations.
                if (!active || controller.signal.aborted) break;
                inviteListenerLastActivity = Date.now();
                console.warn('[Invitation server] listen failed:', error?.message || error);
                await new Promise(resolve => setTimeout(resolve, 1200));
            }
        }
        if (inviteUnsub === stop) inviteUnsub = null;
    })();
}

function refreshInvitationListener({ force = false } = {}) {
    if (!auth.currentUser || !currentUserData || !window.__xiuxianMigrationApproved) return;
    if (force && inviteUnsub) inviteUnsub();
    if (!inviteUnsub) startInvitationListener();
    flushPendingIncomingInvites();
}

function scheduleInvitationListenerRefresh({ force = false } = {}) {
    inviteRefreshForced = inviteRefreshForced || force;
    clearTimeout(inviteRefreshTimer);
    inviteRefreshTimer = setTimeout(() => {
        inviteRefreshTimer = null;
        const reconnect = inviteRefreshForced;
        inviteRefreshForced = false;
        refreshInvitationListener({ force: reconnect });
    }, 120);
}

function refreshInvitationListenerAfterResume() {
    // Safari can suspend a socket immediately after starting it. Activity age
    // cannot tell whether that socket is still usable after returning.
    scheduleInvitationListenerRefresh({ force: true });
}

window.addEventListener('online', () => scheduleInvitationListenerRefresh({ force: true }));
window.addEventListener('pageshow', () => scheduleInvitationListenerRefresh({ force: true }));
window.addEventListener('focus', refreshInvitationListenerAfterResume);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshInvitationListenerAfterResume();
});
window.addEventListener('xiuxian:features-ready', () => {
    flushPendingIncomingInvites();
    scheduleInvitationListenerRefresh();
});
window.addEventListener('xiuxian:user-ready', flushPendingIncomingInvites);

// 系統強制重整監聽
function listenToSystemCommands() {
    if (systemUnsub) systemUnsub();
    
    // 監聽 system/commands 文檔
    systemUnsub = onSnapshot(doc(db, "system", "commands"), (docSnap) => {
        if (!docSnap.exists()) return;
        
        const data = docSnap.data();
        const serverToken = data.reloadToken;

        // 第一次載入時，只記錄當前的 Token，不重整
        if (localReloadToken === null) {
            localReloadToken = serverToken;
            return;
        }

        // 如果伺服器的 Token 變了，代表管理員按下了重整按鈕
        if (serverToken && serverToken !== localReloadToken) {
            console.log("收到強制重整指令！");
            // 使用 callback 確保玩家按了確定才重整
            alert("系統進行更新，即將重新整理網頁...", () => {
                location.reload();
            });
        }
    });
}

// 顯示邀請通知 (使用 getAvatarHtml 修正顯示)
function showInviteToast(inviteId, data) {
    if (Number(data?.dungeonVersion) > 0 && window.QA_COOP_DUNGEON_ENABLED === false) return;
    if (invitationBlockedByCombat()) {
        pendingIncomingInvites.delete(inviteId);
        document.querySelector?.('[data-duel-invite="' + inviteId + '"]')?.remove();
        return;
    }
    // An active Dongtian quiz must never be covered or interrupted by a duel invitation.
    const dongtianActive = () => {
        const overlay = document.getElementById('dongtian-overlay');
        return !!(overlay && overlay.getClientRects().length && getComputedStyle(overlay).visibility !== 'hidden');
    };
    if (dongtianActive()) {
        const born = Number(data.createdAtMs) || data.timestamp?.toMillis?.() || Date.now();
        const retry = setInterval(() => {
            if (Date.now() - born > 2 * 60 * 1000 || !auth.currentUser) {
                clearInterval(retry);
                removeInvite(inviteId, null);
            } else if (!dongtianActive()) {
                clearInterval(retry);
                showInviteToast(inviteId, data);
            }
        }, 1200);
        return;
    }
    // Modern duel / raid invitations use their own room protocols.
    if (data.raidVersion && typeof window.joinRaidRoomInvite !== 'function') return;
    if (!data.dungeonVersion && !data.raidVersion && data.modeVersion && typeof window.joinBattleRoomV2 !== 'function') return;
    const container = document.getElementById('toast-container');
    if (!container || container.querySelector('[data-duel-invite="' + inviteId + '"]')) return;
    const toast = document.createElement('div');
    toast.dataset.duelInvite = inviteId;
    container.style.position = 'fixed';
    container.style.top = 'max(12px, env(safe-area-inset-top))';
    container.style.right = '12px';
    container.style.left = 'auto';
    container.style.zIndex = '99999';
    toast.style.maxWidth = 'min(360px, calc(100vw - 24px))';
    
    toast.className = "bg-slate-800/95 backdrop-blur border-l-4 border-yellow-400 text-white p-4 rounded shadow-2xl flex items-center gap-4 transform transition-all duration-300 translate-x-full mb-3 relative overflow-hidden";
    
    const equippedData = { 
        frame: data.hostFrame || '', 
        avatar: data.hostAvatar || '' 
    };
    
    const avatarHtml = getAvatarHtml(equippedData, "w-12 h-12");
    const dungeonInvite = Number(data.dungeonVersion) === 1;

    toast.innerHTML = `
        <div class="flex-shrink-0">
             ${avatarHtml}
        </div>
        
        <div class="flex-1 min-w-0 z-10">
            <h4 class="font-bold text-sm truncate text-yellow-400 flex items-center gap-2">
                <i class="fa-solid ${dungeonInvite || data.raidVersion ? 'fa-users-rays' : 'fa-swords'}"></i> ${dungeonInvite ? '合作副本邀請！' : data.raidVersion ? '團本邀請！' : '對戰邀請！'}
            </h4>
            <p class="text-xs text-gray-300 truncate mb-2 mt-1">
                <span class="text-white font-bold">${escapeHtml(String(data.hostName || '修士'))}</span> ${dungeonInvite ? '邀請你共同探索秘境' : data.raidVersion ? '邀請你挑戰大師姐' : '邀請你鬥法'}
            </p>
            <div class="flex gap-2">
                <button id="btn-acc-${inviteId}" class="bg-gradient-to-r from-green-600 to-green-500 hover:from-green-500 hover:to-green-400 text-white text-xs px-3 py-1.5 rounded font-bold transition shadow-lg">
                    <i class="fa-solid fa-check"></i> 接受
                </button>
                <button id="btn-dec-${inviteId}" class="bg-slate-700 hover:bg-slate-600 text-gray-300 text-xs px-3 py-1.5 rounded transition border border-slate-600">
                    拒絕
                </button>
            </div>
        </div>
        
        <div class="absolute -right-2 -bottom-2 text-6xl text-white/5 pointer-events-none">
            <i class="fa-solid fa-gamepad"></i>
        </div>
    `;

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.remove('translate-x-full'));

    document.getElementById(`btn-acc-${inviteId}`).onclick = async () => {
        if (invitationBlockedByCombat()) {
            toast.remove();
            return;
        }
        if (dungeonInvite) {
            if (dongtianActive()) return;
            const button = document.getElementById(`btn-acc-${inviteId}`);
            if (button) button.disabled = true;
            try {
                const joined = await invitationServerRequest('/api/dungeon/room', {
                    action: 'join-code', roomCode: data.dungeonCode
                });
                await removeInvite(inviteId, toast);
                window.dispatchEvent(new CustomEvent('xiuxian:dungeon-room-joined', {
                    detail: { roomId: joined.roomId }
                }));
                alert('已加入合作副本隊伍。副本隊伍管理介面將在下一階段開放。');
            } catch (error) {
                if (button) button.disabled = false;
                alert(error?.message || '副本已失效、額滿或無法加入');
                await removeInvite(inviteId, toast);
            }
        } else if (data.raidVersion) {
            if (dongtianActive()) return;
            const active = window.getRaidMvpState?.();
            if (active?.roomId && !['finished','hub'].includes(active.status)) {
                alert('你目前已有進行中的團本。');
                return;
            }
            const button = document.getElementById(`btn-acc-${inviteId}`);
            if (button) button.disabled = true;
            const joined = await window.joinRaidRoomInvite(data.raidCode);
            await removeInvite(inviteId, toast);
            if (!joined) alert('團本房間已失效、已開始，或目前無法加入。');
        } else if (data.modeVersion) {
            if (dongtianActive()) return;
            const active = window.getBattleV2State?.();
            if (active?.roomId && active.status !== 'finished') {
                alert('你目前已有進行中的鬥法。');
                return;
            }
            const button = document.getElementById(`btn-acc-${inviteId}`);
            if (button) button.disabled = true;
            const joined = await window.joinBattleRoomV2(data.roomId);
            await removeInvite(inviteId, toast);
            if (!joined) alert('房間已失效、已有對手，或目前無法加入鬥法。');
        } else {
            acceptInvite(inviteId, data.roomId, toast);
        }
    };
    document.getElementById(`btn-dec-${inviteId}`).onclick = () => removeInvite(inviteId, toast);

    setTimeout(() => { if (toast.parentNode) removeInvite(inviteId, toast); }, 10000);
}

async function removeInvite(inviteId, toastElement) {
    if (toastElement) {
        toastElement.classList.add('translate-x-full', 'opacity-0');
        setTimeout(() => toastElement.remove(), 300);
    }
    try {
        await invitationServerRequest('/api/invitations/remove', { inviteId });
    } catch (error) {
        console.warn('[Invitation server] remove skipped:', error?.message || error);
    }
}

async function inviteRandomPlayers(roomId) {
    if (!auth.currentUser || !roomId) return;
    const friends = [...new Set((currentUserData?.friends || [])
        .filter(uid => typeof uid === 'string' && uid !== auth.currentUser.uid))].slice(0, 30);
    if (!friends.length) return;
    try {
        const payload = await invitationServerRequest('/api/invitations/send', {
            friendUids: friends,
            invitation: { roomId }
        });
        console.log(`已透過 Server 發送邀請給 ${Array.isArray(payload.sentTo) ? payload.sentTo.length : 0} 位在線好友`);
    } catch (error) {
        console.warn('[Invitation server] legacy invite failed:', error?.message || error);
    }
}

// [修正版] generateSharedQuiz：增加 AI 失敗後的備援機制，防止卡死
let isGenerating = false;

async function generateSharedQuiz(roomId) {
    if (isGenerating) return; 
    isGenerating = true; 
    
    try {
        const roomRef = doc(db, "rooms", roomId);
        const snap = await getDoc(roomRef);
        
        // 第一回合給予一點延遲，讓玩家先看到桌面
        if (snap.exists() && snap.data().round === 1) {
            console.log("🎲 第一回合，展示桌面中...");
            await new Promise(r => setTimeout(r, 1500));
        }

        let q = null;
        try {
            // 嘗試從 AI/題庫 取得題目
            q = await fetchOneQuestion(); 
        } catch (fetchError) {
            console.error("⚠️ 主要出題失敗，啟用備用題目系統:", fetchError);
            // 🔥 【關鍵修正】備用題目：防止 AI 掛掉時遊戲卡死
            q = {
                data: {
                    q: "通訊受到干擾 (AI連線忙碌)，請選擇正確選項以校正系統：",
                    opts: ["【點擊此處】修復連線並繼續戰鬥", "錯誤的雜訊 A", "錯誤的雜訊 B", "錯誤的雜訊 C"],
                    ans: 0, // 第一個選項是正確答案
                    exp: "由於 AI 服務暫時無法連線，系統自動派發了備用題目以維持戰鬥進行。"
                }
            };
        }

        // 寫入資料庫，讓雙方都能收到題目
        await updateDoc(roomRef, { 
            currentQuestion: { 
                q: q.data.q, 
                opts: q.data.opts, 
                ans: q.data.ans, 
                exp: q.data.exp 
            } 
        });
    } catch (e) { 
        console.error("Generate Critical Error", e); 
    } finally { 
        isGenerating = false; 
    }
}

window.leaveBattle = async () => {
    if (battleUnsub) { 
        battleUnsub(); 
        battleUnsub = null; 
    }

    if (currentBattleId) {
        const roomIdToRemove = currentBattleId;
        try {
            const snap = await getDoc(doc(db, "rooms", roomIdToRemove));
            if (snap.exists()) { 
                const data = snap.data(); 
                // 只有房主且在等待中才刪除
                if (data.status === "waiting" && data.host.uid === auth.currentUser.uid) { 
                    await deleteDoc(doc(db, "rooms", roomIdToRemove)); 
                } 
            }
        } catch (err) { console.error(err); }
    }
    
    isBattleActive = false; 
    currentBattleId = null; 
    isPlayingSequence = false; // [新增] 重置動畫旗標
    switchToPage('page-home');
};

// 🔥 新增：發現對手時的震撼動畫 (請將此函式加在 window.startBattleMatchmaking 之前)
window.showOpponentFoundAnimation = async (oppData) => {
    document.getElementById('battle-status-text').innerText = "已找到對手！";
    document.getElementById('battle-status-text').classList.add('text-red-400', 'font-bold');
    
    const oppUI = document.getElementById('match-opp');
    const oppAvatar = resolvePlayerAvatar(oppData);
    const oppRank = getRankMarkup(oppData.rankLevel || 0, oppData.uid || null, oppData.totalScore ?? 0);
    
    if (navigator.vibrate) navigator.vibrate([100, 50, 200]);

    oppUI.innerHTML = `
        <div class="w-20 h-20 md:w-24 md:h-24 rounded-full border-4 border-red-500 shadow-[0_0_30px_rgba(239,68,68,0.8)] flex items-center justify-center overflow-hidden bg-slate-800 p-1 transform scale-0 animate-[tabPop_0.4s_ease-out_forwards]">
            <img src="${oppAvatar}" class="w-full h-full rounded-full object-cover" onerror="this.style.display='none'; this.nextElementSibling.style.display='block'">
            <i class="fa-solid fa-user text-3xl text-red-500/50 hidden"></i>
        </div>
        <div class="mt-4 text-red-400 font-bold font-sci text-sm md:text-lg tracking-wider animate-[fadeInUpShort_0.5s_forwards] truncate w-24 text-center">${oppData.name}</div>
        <div class="text-[10px] md:text-xs text-red-500 font-mono animate-[fadeInUpShort_0.7s_forwards]">${oppRank}</div>
    `;

    // 停留 2 秒讓雙方看清對手
    await new Promise(r => setTimeout(r, 2000));
    document.getElementById('battle-status-text').classList.remove('text-red-400', 'font-bold');
};

function buildLocalBattlePlayer() {
    const combat = window.getCombatStats?.() || { attack: 20, hp: 100, maxHp: 100 };
    const maxHp = Math.max(1, Math.round(Number(combat.maxHp) || Number(combat.hp) || 100));
    const artifactBattle = { version: 1, effects: [], openingShield: 0 };
    const openingShield = Math.max(
        0,
        Math.round(
            Number(window.getArtifactBattleOpeningShield?.(artifactBattle)) ||
            Number(artifactBattle.openingShield) ||
            0
        )
    );
    return {
        uid: auth.currentUser.uid,
        name: currentUserData.displayName || "修士",
        equipped: { ...currentUserData.equipped, avatar: resolvePlayerAvatar(currentUserData, auth.currentUser) },
        goldenCore: null,
        artifactBattle,
        artifactShield: openingShield,
        artifactFirstHitUsed: false,
        artifactCheatDeathUsed: false,
        rankLevel: currentUserData.stats?.rankLevel || 0,
        totalScore: currentUserData.stats?.totalScore || 0,
        done: false,
        answerCorrect: null,
        answerTime: null,
        isDead: false,
        hp: maxHp,
        maxHp,
        atk: Math.max(1, Math.round(Number(combat.attack) || 20))
    };
}

// [修正] 接受邀請 (強制切換 UI 並啟動監聽)
async function acceptInvite(inviteId, roomId, toastElement) {
    // 1. 邀請通知與 Server 佇列都由同一個入口移除
    await removeInvite(inviteId, toastElement);

    // 2. 防呆檢查
    if (isBattleActive) { alert("你正在對戰中，無法加入！"); return; }

    // 3. 準備戰鬥資料
    const myBattleData = buildLocalBattlePlayer();

    // 4. 切換頁面並顯示「連線中」 (避免畫面卡住)
    switchToPage('page-battle');
    document.getElementById('battle-lobby').classList.remove('hidden'); // 先顯示 Lobby
    document.getElementById('battle-arena').classList.add('hidden');    // 先隱藏 Arena
    document.getElementById('battle-status-text').innerText = "正在加入房間..."; // 更新文字
    document.getElementById('battle-result').classList.add('hidden'); // 確保結算畫面隱藏

    // 5. 執行加入房間交易
    const roomRef = doc(db, "rooms", roomId);
    try {
        await runTransaction(db, async (transaction) => {
            const sfDoc = await transaction.get(roomRef);
            if (!sfDoc.exists()) throw "房間已失效 (對方可能已取消)";
            
            const data = sfDoc.data();
            // 檢查房間狀態
            if (data.status === "waiting" && !data.guest) {
                transaction.update(roomRef, { guest: myBattleData, status: "ready" });
            } else { 
                throw "房間已滿或遊戲已開始"; 
            }
        });

        // 6. 成功加入後，設定狀態並開始監聽
        isBattleActive = true;
        currentBattleId = roomId;
        isBattleResultProcessed = false;
        
        // 重要：啟動監聽，UI 的切換交給 listenToBattleRoom 處理，確保資料同步
        listenToBattleRoom(roomId);

    } catch (e) { 
        console.error(e); 
        alert("加入失敗：" + e); 
        switchToPage('page-home'); // 失敗則返回首頁
    }
}
// 全域變數 (記錄上一幀的血量)
let lastMyHp = -1;
let lastEnemyHp = -1;

window.startBattleMatchmaking = async () => {
    if (!auth.currentUser) { alert("請先登入！"); return; }

    console.log("🚀 開始配對中..."); 
    isBattleActive = true;
    window.hasSeenOpponent = false; 
    
    switchToPage('page-battle');
    document.getElementById('battle-lobby').classList.remove('hidden');
    document.getElementById('battle-arena').classList.add('hidden');
    document.getElementById('battle-result').classList.add('hidden');

    document.getElementById('battle-status-text').innerText = "正在搜尋對手…";
    document.getElementById('match-me-name').innerText = currentUserData.displayName || "修士";
    document.getElementById('match-me-rank').innerHTML = getRankMarkup(currentUserData.stats?.rankLevel || 0);
    const myAvatar = document.getElementById('match-me-avatar');
    myAvatar.src = resolvePlayerAvatar(currentUserData, auth.currentUser);
    myAvatar.style.display = myAvatar.src ? 'block' : 'none';

    document.getElementById('match-opp').innerHTML = `
        <div class="w-20 h-20 md:w-24 md:h-24 rounded-full border-4 border-red-500/30 border-dashed animate-[spin_3s_linear_infinite] flex items-center justify-center overflow-hidden bg-slate-900/50 p-1 relative">
            <i class="fa-solid fa-question text-3xl md:text-4xl text-red-500/50 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 mt-0"></i>
        </div>
        <div class="mt-4 text-red-400 font-bold font-sci text-sm md:text-lg animate-pulse tracking-wider">正在搜尋</div>
        <div class="text-[10px] md:text-xs text-red-500/50 font-mono">正在尋找合適對手…</div>
    `;

    const searchTimeRange = new Date(Date.now() - 1 * 60 * 1000);
    
    const myBattleData = buildLocalBattlePlayer();

    let joinedRoomId = null;

    try {
        const q = query(
            collection(db, "rooms"), 
            where("status", "==", "waiting"), 
            where("createdAt", ">", searchTimeRange), 
            orderBy("createdAt", "asc"),
            limit(10)
        );
        
        const snapshot = await getDocs(q);

        if (!snapshot.empty) {
            let availableDocs = snapshot.docs.filter(d => { 
                const data = d.data(); 
                return data.host && data.host.uid !== auth.currentUser.uid; 
            });

            for (const targetDoc of availableDocs) {
                const roomRef = doc(db, "rooms", targetDoc.id);
                let targetData = null;
                
                try {
                    await runTransaction(db, async (transaction) => {
                        const sfDoc = await transaction.get(roomRef);
                        if (!sfDoc.exists()) throw "房間已不存在";
                        targetData = sfDoc.data();
                        
                        if (targetData.status === "waiting" && !targetData.guest) {
                            transaction.update(roomRef, { guest: myBattleData, status: "ready" });
                        } else { 
                            throw "房間已滿"; 
                        }
                    });

                    joinedRoomId = targetDoc.id;
                    await window.showOpponentFoundAnimation(targetData.host);
                    break; 
                } catch (e) { console.log(`加入房間失敗:`, e); }
            }
        }

        if (joinedRoomId) {
            console.log("✅ 成功加入房間:", joinedRoomId);
            currentBattleId = joinedRoomId;
            isBattleResultProcessed = false;
            listenToBattleRoom(currentBattleId);
        } else {
            console.log("⚠️ 無可用房間，建立新房間並預先生成題目...");
            document.getElementById('battle-status-text').innerText = "正在生成首題…";
            
            // 🔥 關鍵修復：房主建立房間時「直接預先出好第一題」，讓對手加入時秒開，絕不卡頓！
            let initQ = null;
            try {
                initQ = await fetchOneQuestion();
            } catch(e) {
                initQ = { data: { q: "通訊受到干擾 (連線忙碌)，請選擇正確選項以校正系統：", opts: ["【點擊此處】修復連線", "錯誤雜訊A", "錯誤雜訊B", "錯誤雜訊C"], ans: 0, exp: "系統自動派發備用題目。" }};
            }

            document.getElementById('battle-status-text').innerText = "等待對手準備…";
            const roomRef = await addDoc(collection(db, "rooms"), { 
                host: myBattleData, 
                guest: null, 
                status: "waiting", 
                round: 1, 
                currentQuestion: { q: initQ.data.q, opts: initQ.data.opts, ans: initQ.data.ans, exp: initQ.data.exp },
                createdAt: serverTimestamp() 
            });
            
            currentBattleId = roomRef.id;
            isBattleResultProcessed = false;
            inviteRandomPlayers(currentBattleId);
            listenToBattleRoom(currentBattleId);
        }
    } catch (e) {
        alert("配對失敗: " + e.message); 
        leaveBattle();
    }
};

// [終極修正版] 監聽對戰房間 (強制定義 display 狀態，避免 CSS 衝突)
function listenToBattleRoom(roomId) {
    if (battleUnsub) battleUnsub();
    
    lastProcessedLogId = null;
    isPlayingSequence = false;
    let lastQuestionText = ""; 

    battleUnsub = onSnapshot(doc(db, "rooms", roomId), async (docSnap) => {
        if (!docSnap.exists()) { leaveBattle(); return; }

        const room = docSnap.data();
        if (!auth.currentUser) return;

        const isHost = room.host.uid === auth.currentUser.uid;
        const myData = isHost ? room.host : room.guest;
        const oppData = isHost ? room.guest : room.host;

        // 1. 動畫處理
        if (room.battleLog && room.battleLogId !== lastProcessedLogId && !isPlayingSequence) {
            isPlayingSequence = true;
            lastProcessedLogId = room.battleLogId;
            
            // 強制隱藏 UI 讓出畫面給動畫
            document.getElementById('battle-quiz-overlay').style.display = 'none';
            
            await playBattleSequence(room.battleLog, isHost);
            isPlayingSequence = false;

            if (room.status === "finished") {
                showBattleResultUI(room, isHost);
            } else if (isHost) {
                // 回合結束後，房主清空 Log 並產生新題目
                await updateDoc(doc(db, "rooms", roomId), { currentQuestion: null, battleLog: null });
                generateSharedQuiz(roomId);
            }
            return; 
        }

        if (isPlayingSequence) return;

        // 2. 遊戲進行中
        if (room.status === "ready") {
            if (isHost && !window.hasSeenOpponent && room.guest) {
                window.hasSeenOpponent = true;
                isPlayingSequence = true; 
                await window.showOpponentFoundAnimation(room.guest);
                isPlayingSequence = false;
            }

            document.getElementById('battle-lobby').classList.add('hidden');
            document.getElementById('battle-arena').classList.remove('hidden');
            document.getElementById('battle-result').classList.add('hidden');
            document.getElementById('battle-round').innerText = room.round;

            updateBattleCardUI('my', myData);
            updateBattleCardUI('enemy', oppData);

            // 🔥 強制定義介面顯示邏輯，不用 Tailwind 的 hidden，避免衝突
            const overlay = document.getElementById('battle-quiz-overlay');
            const loadingBox = document.getElementById('battle-loading');
            const quizBox = document.getElementById('battle-quiz-box');
            
            if (room.currentQuestion) {
                 window.currentBattleExp = room.currentQuestion.exp;
                 
                 // 有題目 -> 顯示作答視窗
                 overlay.style.display = "flex";
                 loadingBox.style.display = "none";
                 quizBox.style.display = "flex";
                 
                 if (room.currentQuestion.q !== lastQuestionText) {
                    lastQuestionText = room.currentQuestion.q;

                    document.getElementById('battle-feedback').style.display = "none";
                    document.getElementById('battle-waiting-msg').style.display = "none";
                    
                    const btns = document.querySelectorAll('#battle-options button');
                    btns.forEach(b => {
                        b.disabled = false;
                        b.classList.remove('opacity-50', 'cursor-not-allowed', 'bg-green-600', 'bg-red-600', 'border-green-400', 'border-red-400');
                    });

                    const questionNode = document.getElementById('battle-q-text');
                    const container = document.getElementById('battle-options');
                    window.quizMathClear?.([questionNode, container]);
                    questionNode.innerHTML = (window.quizMathRichText || parseMarkdownImages)(room.currentQuestion.q);
                    container.innerHTML = '';
                    room.currentQuestion.opts.forEach((opt, idx) => {
                        const btn = document.createElement('button');
                        btn.className = "w-full text-left p-4 bg-slate-700 hover:bg-slate-600 rounded-lg transition border border-slate-600 active:scale-95 mb-2 flex items-center";
                        btn.innerHTML = `<span class="bg-slate-800 w-8 h-8 rounded-full inline-flex items-center justify-center text-sm font-bold text-blue-400 border border-slate-600 mr-3 shrink-0">${String.fromCharCode(65+idx)}</span><span class="text-white font-bold quiz-rich-option">${(window.quizMathRichText || parseMarkdownImages)(opt)}</span>`;
                        btn.onclick = () => {
                            if(globalThis.QAQuestionVisualUI?.allowAnswer(room.currentQuestion.q,room.currentQuestion.opts)===false)return;
                            return handleBattleAnswer(roomId, idx, room.currentQuestion.ans, isHost);
                        };
                        container.appendChild(btn);
                    });
                    
                    if (window.quizMathTypeset) void window.quizMathTypeset([questionNode, container]);
                    else window.MathJax?.typesetPromise?.([questionNode, container]).catch(e => console.warn('[Battle Math]', e));
                 }
            } else {
                // 無題目 -> 顯示等待畫面
                overlay.style.display = "flex";
                quizBox.style.display = "none";
                loadingBox.style.display = "flex"; 
                document.getElementById('battle-loading-text').innerText = "正在生成下一回合題目..."; 
            }

            if (room.host?.done && room.guest?.done && isHost) {
                if (!window.isWaitingForResolve) {
                    window.isWaitingForResolve = true;
                    setTimeout(() => {
                        resolveRoundLogic(roomId, room);
                        window.isWaitingForResolve = false;
                    }, 1000); 
                }
            }
        }
        
        if (room.status === "finished") {
             showBattleResultUI(room, isHost);
        }
    });
}

// [新增] 獨立的結算 UI 顯示函式 (避免重複代碼)
function showBattleResultUI(room, isHost) {
     document.getElementById('battle-quiz-overlay').classList.add('hidden');
     document.getElementById('battle-arena').classList.add('hidden');
     document.getElementById('battle-result').classList.remove('hidden');
     
     // 停止重複處理
     if(!isBattleResultProcessed) {
         isBattleResultProcessed = true;
         const isWinner = room.winner === auth.currentUser.uid;
         const titleEl = document.getElementById('battle-result-title');
         const msgEl = document.getElementById('battle-result-msg');

         if(isWinner) {
             titleEl.innerText = t('battle_win');
             titleEl.className = "text-3xl font-bold mb-2 text-green-400 animate-bounce";
             // 只有贏家才呼叫加分函式
             processBattleWin(isHost ? room.guest : room.host, msgEl);
         } else if (!room.winner) {
             titleEl.innerText = t('battle_draw');
             titleEl.className = "text-3xl font-bold mb-2 text-yellow-400";
             msgEl.innerText = "勢均力敵！雙方各獲得 50 積分";
             // 平手加分邏輯可選
         } else {
             titleEl.innerText = t('battle_lose');
             titleEl.className = "text-3xl font-bold mb-2 text-red-400";
             msgEl.innerText = "再接再厲！獲得參加獎 20 積分";
         }
     }
}

// ==========================================
// 🎨 全新戰鬥視覺特效系統 (VFX System - Promise Based)
// ==========================================

async function playBattleSequence(logs, isHost) {
    if (!logs || logs.length === 0) return;

    for (const log of logs) {
        const isMeAttacking = (isHost && log.attacker === 'host') || (!isHost && log.attacker === 'guest');
        const role = isMeAttacking ? 'my' : 'enemy';
        const targetRole = isMeAttacking ? 'enemy' : 'my';

        // 戰鬥前奏的微小停頓
        await new Promise(r => setTimeout(r, 600)); 

        if (log.isHit) {
            // 命中：等待整個攻擊動畫與扣血邏輯執行完畢
            await triggerBattleAnimation(role, targetRole, log.dmg, log.skill, log.healed);
        } else {
            // 未命中：播放 Miss 動畫
            await triggerMissAnimation(role, targetRole);
        }
        
        // 每個動作完全結束後，給予玩家一點喘息時間
        await new Promise(r => setTimeout(r, 1000));
    }
}

// Generic battle participant UI (card-free).
function updateBattleCardUI(prefix, playerData) {
    if (!playerData) return;
    const idPrefix = prefix === 'my' ? 'my' : 'enemy';
    const container = document.getElementById(`${idPrefix}-card-container`);
    const miniVisualEl = document.getElementById(`${idPrefix}-card-visual`);
    const hpBarEl = document.getElementById(`${idPrefix}-hp-bar`);
    const hpTextEl = document.getElementById(`${idPrefix}-hp-text`);
    const subIndicatorEl = document.getElementById(`${idPrefix}-sub-card-indicator`);
    if (!container || !hpBarEl) return;

    const maxHp = Number(playerData.maxHp || 100);
    const currentHp = Math.max(0, Number(playerData.hp ?? maxHp));
    const hpPercent = Math.max(0, Math.min(100, (currentHp / maxHp) * 100));
    hpBarEl.style.width = `${hpPercent}%`;
    if (hpTextEl) hpTextEl.innerText = `${currentHp}/${maxHp}`;
    container.className = `relative w-32 h-48 bg-slate-800 rounded-lg border-2 ${prefix === 'my' ? 'border-cyan-500' : 'border-red-500'} transition-all duration-500 mb-6 overflow-hidden shadow-2xl`;
    container.innerHTML = `
        <div class="absolute inset-0 flex flex-col items-center justify-center p-3 text-center">
            <div class="text-4xl mb-3">${prefix === 'my' ? '⚔️' : '👹'}</div>
            <div class="font-bold text-sm ${prefix === 'my' ? 'text-cyan-300' : 'text-red-300'}">${playerData.name || '修士'}</div>
            <div class="text-xs text-green-400 font-mono mt-2">生命 ${currentHp}</div>
            <div class="text-xs text-red-300 font-mono">攻擊 ${Number(playerData.atk || 20)}</div>
        </div>`;
    if (miniVisualEl) miniVisualEl.innerHTML = prefix === 'my' ? '⚔️' : '👹';
    if (subIndicatorEl) { subIndicatorEl.innerHTML = ''; subIndicatorEl.style.opacity = '0'; }
}
// 觸發打擊動畫 (回傳 Promise 以完美同步時間軸)
async function triggerBattleAnimation(attackerPrefix, targetPrefix, damage, skillName, isHeal = false) {
    return new Promise(resolve => {
        const attackerWrapper = document.getElementById(`${attackerPrefix}-card-container-wrapper`);
        const targetWrapper = document.getElementById(`${targetPrefix}-card-container-wrapper`);

        if (!attackerWrapper || !targetWrapper) return resolve();

        let castDelay = 0;

        // 1. 技能詠唱特效 (如果有技能)
        if (skillName && skillName !== "普通攻擊") {
            attackerWrapper.classList.add('anim-cast');
            createFloatingText(attackerWrapper, `⚡ ${skillName}!`, "text-yellow-300 font-black", -40);
            castDelay = 500; // 詠唱延長 0.5 秒
        }

        setTimeout(() => {
            if (skillName && skillName !== "普通攻擊") attackerWrapper.classList.remove('anim-cast');

            // 2. 執行物理衝刺 (Lunge)
            const lungeClass = attackerPrefix === 'my' ? 'anim-lunge-up' : 'anim-lunge-down';
            attackerWrapper.classList.add(lungeClass);

            // 3. 完美抓準衝刺到一半的時間點 (300ms) 觸發打擊！
            setTimeout(() => {
                if (navigator.vibrate) navigator.vibrate([50, 50, 100]);

                const arena = document.getElementById('battle-arena');
                const isCrit = damage >= 40; // 大於等於 40 視為爆擊

                // 爆擊加強畫面震動與閃爍
                if (isCrit) {
                    arena.classList.add('anim-screen-shake-hard');
                    createFlashEffect('bg-red-600/40'); // 全螢幕閃紅血光
                } else {
                    arena.classList.add('anim-screen-shake');
                }

                targetWrapper.classList.add('anim-shake'); 
                
                // 動畫復原
                setTimeout(() => {
                    arena.classList.remove('anim-screen-shake', 'anim-screen-shake-hard');
                    targetWrapper.classList.remove('anim-shake');
                }, 500);

                // 渲染刀光
                createSlashEffect(targetWrapper, isCrit);

                // 🔥 同步扣血與跳字 (原本提早扣血的問題在這裡修復)
                if (damage > 0) {
                    createDamageNumber(targetWrapper, damage, isCrit);
                    updateHpBarVisual(targetPrefix, -damage); 
                }

                // 🔥 同步回血與跳字
                if (isHeal) {
                    createDamageNumber(attackerWrapper, `+${isHeal}`, false, true);
                    updateHpBarVisual(attackerPrefix, isHeal); 
                    attackerWrapper.classList.add('shadow-[0_0_30px_rgba(74,222,128,0.8)]'); // 綠色回血光環
                    setTimeout(()=> attackerWrapper.classList.remove('shadow-[0_0_30px_rgba(74,222,128,0.8)]'), 600);
                }

            }, 300); // 這個 300ms 必須跟 CSS lunge 曲線對齊

            // 4. 退回原位並結束 Promise
            setTimeout(() => {
                attackerWrapper.classList.remove(lungeClass);
                resolve(); // 告知主迴圈這個攻擊完全結束了
            }, 600);

        }, castDelay);
    });
}

// 攻擊失敗動畫 (假動作)
async function triggerMissAnimation(attackerPrefix, targetPrefix) {
    return new Promise(resolve => {
        const attackerWrapper = document.getElementById(`${attackerPrefix}-card-container-wrapper`);
        const targetWrapper = document.getElementById(`${targetPrefix}-card-container-wrapper`);
        if (!attackerWrapper || !targetWrapper) return resolve();

        // 假動作前傾
        const offset = attackerPrefix === 'my' ? '-30px' : '30px';
        attackerWrapper.style.transform = `translateY(${offset})`;
        attackerWrapper.style.transition = "transform 0.2s ease-in-out";

        setTimeout(() => {
            // 收回並顯示 MISS
            attackerWrapper.style.transform = "translateY(0)";
            createFloatingText(targetWrapper, "未命中", "text-gray-400 font-mono italic", -20);
            
            setTimeout(() => resolve(), 600);
        }, 300);
    });
}

// 獨立抽出的血條視覺更新函式 (僅更改 DOM)
function updateHpBarVisual(prefix, deltaAmount) {
    const bar = document.getElementById(`${prefix}-hp-bar`);
    const txt = document.getElementById(`${prefix}-hp-text`);
    if (bar && txt) {
        const currentText = txt.innerText.split('/');
        if (currentText.length !== 2) return;
        
        let cur = parseInt(currentText[0]);
        const max = parseInt(currentText[1]);

        cur = Math.max(0, Math.min(max, cur + deltaAmount)); // 確保不小於0或超過上限
        bar.style.width = `${(cur/max)*100}%`;
        txt.innerText = `${cur}/${max}`;

        // 讓血條閃爍一下
        bar.classList.add('hp-flash');
        setTimeout(() => bar.classList.remove('hp-flash'), 150);
    }
}

// 產生刀光特效 DOM (支援爆擊特效)
function createSlashEffect(parentEl, isCrit) {
    if (!parentEl) return;
    const vfx = document.createElement('div');
    vfx.className = 'vfx-container';

    if (isCrit) {
        // 爆擊：血色三連爪擊
        vfx.innerHTML = `
            <div class="vfx-slash bg-red-400 shadow-[0_0_20px_#7f1d1d]" style="transform: rotate(20deg) translateY(-30px) scaleX(1.2);"></div>
            <div class="vfx-slash bg-white shadow-[0_0_20px_#ef4444]" style="animation-delay: 0.1s; transform: rotate(20deg) scaleX(1.5);"></div>
            <div class="vfx-slash bg-red-400 shadow-[0_0_20px_#7f1d1d]" style="animation-delay: 0.2s; transform: rotate(20deg) translateY(30px) scaleX(1.2);"></div>
        `;
    } else {
        // 普通：十字斬
        vfx.innerHTML = `<div class="vfx-slash"></div><div class="vfx-slash" style="animation-delay: 0.1s; transform: rotate(45deg);"></div>`;
    }
    parentEl.appendChild(vfx);
    setTimeout(() => vfx.remove(), 800);
}

// 全螢幕閃光特效 (用於爆擊)
function createFlashEffect(bgClass) {
    const overlay = document.createElement('div');
    overlay.className = `fixed inset-0 z-[100] ${bgClass} pointer-events-none opacity-0 transition-opacity duration-100 mix-blend-overlay`;
    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
        overlay.classList.remove('opacity-0');
        overlay.classList.add('opacity-100');
        setTimeout(() => {
            overlay.classList.remove('opacity-100');
            overlay.classList.add('opacity-0');
            setTimeout(() => overlay.remove(), 100);
        }, 50);
    });
}

// 產生傷害飄字 DOM
function createDamageNumber(parentEl, value, isCrit, isHeal = false) {
    if (!parentEl) return;
    const el = document.createElement('div');
    el.innerText = isHeal ? value : `-${value}`;
    
    let classes = "dmg-number";
    if (isCrit) classes += " dmg-crit";
    if (isHeal) classes += " heal-number";
    
    el.className = classes;
    
    // 隨機一點點 X 軸偏移，避免數字重疊
    const randX = (Math.random() - 0.5) * 60;
    el.style.left = `calc(50% + ${randX}px)`;

    parentEl.appendChild(el);
    setTimeout(() => el.remove(), 1200);
}

// 通用浮動文字 (用於技能名稱或 Miss)
function createFloatingText(parentEl, text, colorClass = "text-white", topOffset = 0) {
    if (!parentEl) return;
    const el = document.createElement('div');
    el.className = `absolute left-1/2 -translate-x-1/2 text-2xl z-50 animate-[bounceIn_0.6s_ease-out] ${colorClass} whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]`;
    el.style.top = topOffset !== 0 ? `${topOffset}px` : '50%';
    el.innerText = text;
    parentEl.appendChild(el);
    setTimeout(() => el.remove(), 1500);
}

// Card-free round resolution.
async function resolveRoundLogic(roomId, room) {
    const host = room.host;
    const guest = room.guest;
    const tHost = readTimestampDate(host.answerTime)?.getTime() ?? Date.now() + 999999;
    const tGuest = readTimestampDate(guest.answerTime)?.getTime() ?? Date.now() + 999999;
    let turnOrder;
    if (host.answerCorrect && !guest.answerCorrect) turnOrder = ['host', 'guest'];
    else if (!host.answerCorrect && guest.answerCorrect) turnOrder = ['guest', 'host'];
    else turnOrder = tHost < tGuest ? ['host', 'guest'] : ['guest', 'host'];

    const roomRef = doc(db, "rooms", roomId);
    await runTransaction(db, async (transaction) => {
        const freshDoc = await transaction.get(roomRef);
        if (!freshDoc.exists()) return;
        const freshRoom = freshDoc.data();
        let h = { ...freshRoom.host };
        let g = { ...freshRoom.guest };
        h.maxHp = Math.max(1, Number(h.maxHp || 100)); h.hp = Math.max(0, Number(h.hp ?? h.maxHp)); h.atk = Math.max(1, Number(h.atk || 20));
        g.maxHp = Math.max(1, Number(g.maxHp || 100)); g.hp = Math.max(0, Number(g.hp ?? g.maxHp)); g.atk = Math.max(1, Number(g.atk || 20));
        h.artifactShield = Math.max(0, Number(h.artifactShield) || 0);
        g.artifactShield = Math.max(0, Number(g.artifactShield) || 0);
        const battleLog = [];

        for (const attackerRole of turnOrder) {
            const attacker = attackerRole === 'host' ? h : g;
            const defender = attackerRole === 'host' ? g : h;
            if (defender.hp <= 0 || attacker.hp <= 0) continue;

            if (attacker.answerCorrect) {
                const baseDamage = Math.max(1, Number(attacker.atk) || 1);
                const coreAttack = window.resolveGoldenCoreBattleAttack?.({ attacker, defender, baseDamage }) || {};
                const coreExtraDamage = Math.max(0, Number(coreAttack.extraDamage) || 0);
                const pursuitDamage = attacker.goldenCore?.type === 'sword' ? coreExtraDamage : 0;
                const artifactAttack = window.resolveArtifactBattleAttack?.({
                    attacker,
                    defender,
                    baseDamage: baseDamage + (pursuitDamage ? 0 : coreExtraDamage),
                    seed: `${roomId}:${freshRoom.round || 1}:${attacker.uid}:artifact`
                }) || {
                    normalDamage: baseDamage + (pursuitDamage ? 0 : coreExtraDamage),
                    trueDamage: 0,
                    lifestealPercent: 0,
                    shieldGain: 0,
                    skill: ''
                };

                const artifactDefense = window.resolveArtifactBattleDefense?.({
                    defender,
                    attacker,
                    normalDamage: Math.max(0, Number(artifactAttack.normalDamage) || 0),
                    trueDamage: Math.max(0, Number(artifactAttack.trueDamage) || 0)
                }) || {
                    hpDamage: Math.max(0, Number(artifactAttack.normalDamage) || 0) + Math.max(0, Number(artifactAttack.trueDamage) || 0),
                    reflectDamage: 0,
                    skill: ''
                };

                const defenderHpBefore = Math.max(0, Number(defender.hp) || 0);
                const intendedDamage = Math.max(0, Math.round(Number(artifactDefense.hpDamage) || 0));
                let receivedDamage = Math.min(defenderHpBefore, intendedDamage);
                let normalReceived = Math.min(defenderHpBefore, Math.max(0,
                    Number(artifactDefense.normalHpDamage ?? (intendedDamage - Math.max(0, Number(artifactAttack.trueDamage) || 0))) || 0));
                defender.hp = Math.max(0, defenderHpBefore - intendedDamage);
                const extraHits = [];
                const comboStats = globalThis.QACombatCombo.stats(attacker,attacker.artifactBattle?.effects || []);
                globalThis.QACombatCombo.chain({damage:receivedDamage,chance:artifactAttack.comboChance ?? comboStats.chance,
                    multiplier:artifactAttack.comboMultiplier ?? comboStats.multiplier,seed:`${roomId}:${freshRoom.round || 1}:${attacker.uid}:artifact`,remainingHp:defender.hp,
                    onHit(raw,index) {
                        const defense = window.resolveArtifactBattleDefense?.({attacker,defender,normalDamage:raw,trueDamage:0}) || {hpDamage:raw};
                        const dealt = Math.max(0,Math.round(Number(defense.hpDamage)||0));
                        receivedDamage += Math.min(defender.hp,dealt);
                        normalReceived += Math.min(defender.hp,dealt);
                        defender.hp = Math.max(0,defender.hp-dealt);
                        artifactDefense.reflectDamage += Math.max(0,Number(defense.reflectDamage)||0);
                        if(dealt)extraHits.push({attacker:attackerRole,isHit:true,dmg:dealt,skill:'連擊 '+(index+1),combo:true,healed:null});
                        return dealt;
                    }});
                if (pursuitDamage && defender.hp > 0) {
                    const defense = window.resolveArtifactBattleDefense?.({attacker,defender,normalDamage:pursuitDamage,trueDamage:0}) || {hpDamage:pursuitDamage};
                    const dealt = Math.max(0,Math.round(Number(defense.hpDamage)||0));
                    receivedDamage += Math.min(defender.hp,dealt);
                    normalReceived += Math.min(defender.hp,dealt);
                    defender.hp = Math.max(0,defender.hp-dealt);
                    artifactDefense.reflectDamage += Math.max(0,Number(defense.reflectDamage)||0);
                    extraHits.push({attacker:attackerRole,isHit:true,dmg:dealt,skill:'金丹劍氣・追擊',pursuit:true,healed:null});
                }
                if (defender.hp === 0) defender.isDead = true;

                const shieldGain = Math.max(0, Math.round(Number(artifactAttack.shieldGain) || 0));
                if (shieldGain > 0) {
                    attacker.artifactShield = Math.max(0, Number(attacker.artifactShield) || 0) + shieldGain;
                }

                let healed = 0;
                const lifestealPercent = Math.max(0, Math.min(0.5, Number(artifactAttack.lifestealPercent) || 0));
                if (receivedDamage > 0 && lifestealPercent > 0 && attacker.hp > 0) {
                    const missingHp = Math.max(0, Number(attacker.maxHp) - Number(attacker.hp));
                    healed = Math.min(missingHp, Math.max(0, Math.round(receivedDamage * lifestealPercent)));
                    attacker.hp = Math.min(Number(attacker.maxHp), Number(attacker.hp) + healed);
                }

                const attackSkill = [
                    coreAttack.skill || '答題攻擊',
                    artifactAttack.skill || '',
                    artifactDefense.skill ? `敵方・${artifactDefense.skill}` : '',
                    shieldGain > 0 ? `聚盾+${shieldGain}` : ''
                ].filter(Boolean).join('・');

                battleLog.push({
                    attacker: attackerRole,
                    isHit: true,
                    dmg: intendedDamage,
                    skill: attackSkill,
                    healed: healed || null
                });

                battleLog.push(...extraHits);

                if (defender.hp > 0 && receivedDamage > 0) {
                    const defenderRole = attackerRole === 'host' ? 'guest' : 'host';

                    const artifactReflectDamage = Math.max(0, Math.round(Number(artifactDefense.reflectDamage) || 0));
                    if (artifactReflectDamage > 0 && attacker.hp > 0) {
                        attacker.hp = Math.max(0, Number(attacker.hp || 0) - artifactReflectDamage);
                        if (attacker.hp === 0) attacker.isDead = true;
                        battleLog.push({
                            attacker: defenderRole,
                            isHit: true,
                            dmg: artifactReflectDamage,
                            skill: '法寶反震',
                            healed: null
                        });
                    }

                    if (attacker.hp > 0) {
                        const counterEffect = window.resolveGoldenCoreBattleCounter?.({
                            defender, attacker, receivedDamage: normalReceived,
                            seed: `${roomId}:${freshRoom.round || 1}:${defender.uid}:counter`
                        }) || {};
                        const coreReflectDamage = Math.max(0, Number(counterEffect.reflectDamage) || 0);
                        if (coreReflectDamage > 0) {
                            attacker.hp = Math.max(0, Number(attacker.hp || 0) - coreReflectDamage);
                            if (attacker.hp === 0) attacker.isDead = true;
                            battleLog.push({
                                attacker: defenderRole,
                                isHit: true,
                                dmg: coreReflectDamage,
                                skill: counterEffect.skill || '萬劫雷霆丹・雷光反擊',
                                healed: null
                            });
                        }
                    }
                }
            } else {
                battleLog.push({ attacker: attackerRole, isHit: false, dmg: 0, skill: 'MISS', healed: null });
            }
        }

        let status = 'ready';
        let winnerUid = null;
        if (h.isDead || g.isDead || freshRoom.round >= 10) {
            status = 'finished';
            if (h.hp > g.hp) winnerUid = h.uid;
            else if (g.hp > h.hp) winnerUid = g.uid;
        }

        transaction.update(roomRef, {
            host: h, guest: g,
            round: status === 'finished' ? freshRoom.round : freshRoom.round + 1,
            battleLog, battleLogId: Date.now().toString(), status, winner: winnerUid,
            'host.done': false, 'guest.done': false,
            'host.answerCorrect': null, 'guest.answerCorrect': null,
            'host.answerTime': null, 'guest.answerTime': null
        });
    });
}

// Battle victory reward
async function processBattleWin(loserData, msgEl) {
    try {
        const userRef = doc(db, "users", auth.currentUser.uid);
        currentUserData.stats.gold = (currentUserData.stats.gold || 0) + 500;
        currentUserData.stats.totalScore += 10; // 勝出獲得 10 點修為
        currentUserData.stats.totalCorrect += 5;
        
        const currentScore = currentUserData.stats.totalScore || 0;
        const newRank = calculateRankFromScore(currentScore);
        await updateDoc(userRef, {
            "stats.totalScore": currentUserData.stats.totalScore,
            "stats.gold": currentUserData.stats.gold,
            "stats.totalCorrect": currentUserData.stats.totalCorrect,
            "stats.rankLevel": newRank
        });
        currentUserData.stats.rankLevel = newRank;
        msgEl.innerHTML = `獲得獎勵：<br>💰 500 金幣<br>✨ 10 修為`;
        updateUIStats();
    } catch (e) {
        console.error("Reward failed", e);
        msgEl.innerText = "結算發生錯誤，請聯繫管理員";
    }
}
// [修改] 處理對戰答題 (標記 done)
async function handleBattleAnswer(roomId, userIdx, correctIdx, isHost) {
    const isCorrect = userIdx === correctIdx;
    if (navigator.vibrate) navigator.vibrate(isCorrect ? 50 : 200);

    const btns = document.querySelectorAll('#battle-options button');
    btns.forEach((btn, idx) => {
        btn.disabled = true;
        btn.classList.add('opacity-50', 'cursor-not-allowed');
        if (idx === correctIdx) btn.classList.add('bg-green-600', 'border-green-400', 'text-white');
        else if (idx === userIdx && !isCorrect) btn.classList.add('bg-red-600', 'border-red-400', 'text-white');
    });

    // 顯示解析
    const fbBox = document.getElementById('battle-feedback');
    const fbStatus = document.getElementById('battle-fb-status');
    const fbText = document.getElementById('battle-fb-text');
    const currentExp = window.currentBattleExp || "AI 未提供解析"; 

    fbBox.classList.remove('hidden');
    fbStatus.innerHTML = isCorrect 
        ? '<span class="text-green-400"><i class="fa-solid fa-check"></i> 回答正確！</span>' 
        : '<span class="text-red-400"><i class="fa-solid fa-xmark"></i> 回答錯誤...</span>';
    if (window.quizMathSet) void window.quizMathSet(fbText, currentExp);
    else fbText.innerHTML = formatQuizRichText(currentExp);

    document.getElementById('battle-waiting-msg').classList.remove('hidden');

    const roomRef = doc(db, "rooms", roomId);
    const meField = isHost ? "host" : "guest";
    try {
        await updateDoc(roomRef, {
            [`${meField}.done`]: true,
            [`${meField}.answerCorrect`]: isCorrect,
            [`${meField}.answerTime`]: serverTimestamp()
        });
    } catch (e) { console.error(e); }
}

let lastVisibleHistoryDoc = null; // 答題紀錄分頁游標
let historyRequestEpoch = 0;
let historyLoadedUid = '';

window.loadUserHistory = async (isLoadMore = false) => {
    const ul = document.getElementById('history-list');
    const loadMoreBtn = document.getElementById('btn-load-more-history');
    if (!ul) return;
    const uid = auth.currentUser?.uid;
    if (!uid) { ul.replaceChildren(); return; }
    if (historyLoadedUid !== uid) { historyLoadedUid = uid; isLoadMore = false; lastVisibleHistoryDoc = null; }
    const epoch = ++historyRequestEpoch;
    // The same safe renderer is used for questions, options and explanations.
    const historyView = window.QAQuizHistoryView;
    if (!document.getElementById('quiz-history-stylesheet')) {
        const link = document.createElement('link');
        link.id = 'quiz-history-stylesheet';
        link.rel = 'stylesheet';
        link.href = '/styles/quiz-history.css';
        document.head.appendChild(link);
    } 
    
    // 首次載入時：清空列表與重置指標
    if (!isLoadMore) {
        ul.innerHTML = `<li class="text-center py-10"><div class="loader"></div></li>`;
        lastVisibleHistoryDoc = null;
        if (loadMoreBtn) loadMoreBtn.classList.add('hidden');
    } else {
        // 加載更多時：按鈕變成讀取中
        if (loadMoreBtn) {
            loadMoreBtn.innerText = "載入中...";
            loadMoreBtn.disabled = true;
        }
    }

    try {
        let q;
        const baseQueryArgs = [
            collection(db, "exam_logs"),
            where("uid", "==", uid),
            orderBy("timestamp", "desc")
        ];

        if (isLoadMore && lastVisibleHistoryDoc) {
            q = query(...baseQueryArgs, startAfter(lastVisibleHistoryDoc), limit(20));
        } else {
            q = query(...baseQueryArgs, limit(20));
        }

        const snap = await getDocs(q);
        if (auth.currentUser?.uid !== uid || epoch !== historyRequestEpoch) return;

        if (!isLoadMore) {
            window.quizMathClear?.(ul);
            ul.replaceChildren();
        } // 首次載入成功後清空 loader

        if (snap.empty) { 
            if (!isLoadMore) ul.innerHTML = `<li class="text-center text-gray-500 py-4">目前還沒有答題紀錄</li>`;
            if (loadMoreBtn) loadMoreBtn.classList.add('hidden');
            return; 
        }

        // 記錄最後一筆供下次載入使用
        lastVisibleHistoryDoc = snap.docs[snap.docs.length - 1];

        snap.forEach(doc => {
            const log = doc.data();
            const time = readTimestampDate(log.timestamp)?.toLocaleString('zh-TW') || '--';
            if (log.mode === 'dongtian' && typeof window.renderDongtianHistoryLog === 'function') {
                const grouped = window.renderDongtianHistoryLog(log, time);
                if (grouped) { ul.appendChild(grouped); return; }
            }
            const li = document.createElement('li');
            const rich = window.quizMathRichText || window.formatQuizRichText || parseMarkdownImages;
            if (historyView) {
                const rendered = historyView.normalize(log, time, rich);
                li.className = rendered.classes;
                li.innerHTML = rendered.html;
                li.querySelector('.history-quiz-expand')?.addEventListener('click', () => {
                    const expanded = historyView.toggle(li);
                    if (expanded) {
                        // TeX in hidden options cannot be measured reliably.
                        void window.quizMathTypeset?.(li.querySelector('.history-quiz-details'));
                    }
                });
            } else {
                // Optional history module failure must not conceal the actual record.
                li.className = 'p-3 rounded-lg border border-white/10';
                li.innerHTML = '<div class="history-quiz-question">' + rich(log.question || '（未保留題幹）') + '</div>';
            }
            ul.appendChild(li);
        });

        // Only visible question stems are typeset initially; expanded details
        // are rendered on demand using the same MathJax queue as live 問道.
        const historyQuestions = [...ul.querySelectorAll('.history-quiz-question')]
            .filter(node => !node.closest('.history-quiz-details'));
        if (window.quizMathTypeset) void window.quizMathTypeset(historyQuestions);
        else if (historyQuestions.length) void window.MathJax?.typesetPromise?.(historyQuestions)
            .catch(err => console.warn('[History Math]', err));

        if (loadMoreBtn) {
            if (snap.docs.length === 20) {
                loadMoreBtn.classList.remove('hidden');
                loadMoreBtn.innerText = "加載更多...";
                loadMoreBtn.disabled = false;
            } else {
                loadMoreBtn.classList.add('hidden');
            }
        }

    } catch (e) { 
        console.error(e); 
        if (!isLoadMore) ul.innerHTML = '<li class="text-center text-red-400 py-4">載入失敗，請稍後再試</li>';
        if (loadMoreBtn) {
            loadMoreBtn.innerText = "加載更多...";
            loadMoreBtn.disabled = false;
        }
    }
};


// ==========================================
// 📊 全新能力分析圖譜演算法 (Radar Chart)
// ==========================================

let knowledgeChartInstance = null;

// 全服比較與圖譜使用同一份固定知識點統計。
function calculateDomainScore(map, subjects) {
    const rows = window.QAAbilityInsights.build(map).subjects.filter(x => subjects.includes(x.name));
    return window.QAAbilityInsights.sum(rows).rawAccuracy || 0;
}

// ==========================================
// 📊 全服排名百分比 (Top X%) 計算系統
// ==========================================
let globalUsersStatsCache = null; // 只有玩家要求全服比較時才讀取
let globalUsersStatsLoad = null;
let globalUsersStatsOwner = '';
let percentileRequestedUid = '';
let percentileRenderSerial = 0;

async function fetchAllUsersForPercentile() {
    const id = auth.currentUser?.uid || '';
    if (!id) return [];
    if (globalUsersStatsOwner !== id) {
        globalUsersStatsOwner = id;
        globalUsersStatsCache = null;
        globalUsersStatsLoad = null;
    }
    if (globalUsersStatsCache) return globalUsersStatsCache;
    if (globalUsersStatsLoad) return globalUsersStatsLoad;
    // 共用同一個進行中的請求，避免快速切換科目時讀取整份 users 多次。
    const pending = (async () => {
        try {
            const snap = await getDocs(collection(db, "users"));
            const users = snap.docs.map(doc => doc.data());
            if (globalUsersStatsOwner === id) globalUsersStatsCache = users;
            return users;
        } catch (e) {
            console.error("[Percentile Error] 無法取得全服資料:", e);
            return [];
        }
    })();
    globalUsersStatsLoad = pending;
    try { return await pending; }
    finally { if (globalUsersStatsLoad === pending) globalUsersStatsLoad = null; }
}

window.updatePercentileDisplay = async (targetSubject, myMap) => {
    const displayDiv = document.getElementById('percentile-display');
    const textEl = document.getElementById('percentile-text');
    if (!displayDiv || !textEl) return;

    displayDiv.classList.remove('hidden');
    const id = auth.currentUser?.uid || '';
    const renderSerial = ++percentileRenderSerial;
    if (!id) { textEl.textContent = '請先登入以查看全服比較。'; return; }
    if (percentileRequestedUid !== id) {
        // 精確全服百分比需要讀取所有玩家，因此改為一次明確的使用者操作。
        textEl.innerHTML = '<button type="button" id="percentile-load-on-demand" class="px-3 py-2 rounded-lg border border-cyan-500/40 text-cyan-200 bg-cyan-950/30">查詢全服比較（會讀取全服資料）</button>';
        textEl.querySelector('#percentile-load-on-demand')?.addEventListener('click', () => {
            if (auth.currentUser?.uid !== id) return;
            percentileRequestedUid = id;
            void window.updatePercentileDisplay(targetSubject, myMap);
        });
        return;
    }
    textEl.textContent = '正在讀取全服比較資料…';

    const allUsers = await fetchAllUsersForPercentile();
    if (renderSerial !== percentileRenderSerial || auth.currentUser?.uid !== id) return;
    if (!allUsers || allUsers.length <= 1) {
        // 失敗時允許明確重試，但不自動再次讀整個集合。
        percentileRequestedUid = '';
        textEl.innerHTML = '<span class="text-gray-400">暫時無法取得全服比較資料。</span> <button type="button" id="percentile-load-on-demand">重新查詢</button>';
        textEl.querySelector('#percentile-load-on-demand')?.addEventListener('click', () => {
            if (auth.currentUser?.uid !== id) return;
            percentileRequestedUid = id;
            void window.updatePercentileDisplay(targetSubject, myMap);
        });
        return;
    }

    let myScore = 0;
    let othersScores = [];

    // 1. 決定計算模式 (綜合 vs 單科)
    if (targetSubject) {
        // 單科模式
        myScore = calculateDomainScore(myMap, [targetSubject]);
        allUsers.forEach(u => {
            const uMap = u.stats?.knowledgePointMapV1 || {};
            othersScores.push(calculateDomainScore(uMap, [targetSubject]));
        });
    } else {
        const calcOverall = userMap => window.QAAbilityInsights.build(userMap).rawAccuracy || 0;
        
        myScore = calcOverall(myMap);
        allUsers.forEach(u => {
            const uMap = u.stats?.knowledgePointMapV1 || {};
            othersScores.push(calcOverall(uMap));
        });
    }

    // 2. 計算贏過多少人
    let worseCount = 0;
    let equalCount = 0;
    othersScores.forEach(score => {
        if (score < myScore) worseCount++;
        else if (score === myScore) equalCount++;
    });

    // 3. 計算 PR 值與前幾 %
    // 同分者算贏過一半的人，較為平滑
    const percentile = (worseCount + Math.floor(equalCount / 2)) / allUsers.length;
    let topPercent = Math.round((1 - percentile) * 100);

    // 防呆處理 (極端值修飾)
    if (topPercent <= 0) topPercent = 1; 
    if (topPercent >= 100 && myScore > 0) topPercent = 99;
    if (myScore === 0) topPercent = 100; // 如果都沒作答過，就是 100% (墊底)

    const beatPercent = 100 - topPercent;
    const title = targetSubject ? targetSubject : '綜合能力';

    // 4. 渲染結果 (套用你的 Cyberpunk 樣式)
    textEl.innerHTML = `
        <span class="text-gray-300">你的 <span class="text-white font-black">${title}</span> 擊敗了全服</span> 
        <span class="text-2xl text-yellow-400 font-black font-sci tracking-wider mx-1 drop-shadow-[0_0_8px_rgba(250,204,21,0.8)]">${beatPercent}%</span> 
        <span class="text-gray-300">的玩家</span>
        <div class="mt-1.5 text-xs text-cyan-300 bg-cyan-900/30 inline-block px-3 py-1 rounded-full border border-cyan-500/30">
            <i class="fa-solid fa-ranking-star mr-1"></i> 位於全服前 <span class="font-bold text-white font-mono">${topPercent} %</span>
        </div>
    `;
};

// 主渲染函式
window.renderKnowledgeGraph = (targetSubject = null) => {
    const ctx = document.getElementById('knowledgeChart');
    if (!ctx) return;
    if (window.QAAbilityGraph?.render) {
        if (knowledgeChartInstance) { knowledgeChartInstance.destroy(); knowledgeChartInstance = null; }
        return window.QAAbilityGraph.render({
            targetSubject,
            map: currentUserData?.stats?.knowledgePointMapV1 || {},
            settings: currentUserData?.gameSettings || {},
            onPercentile: window.updatePercentileDisplay
        });
    }

    const map = currentUserData?.stats?.knowledgePointMapV1 || {};
    targetSubject = window.QAKnowledgePoints.subject(targetSubject) || null;
    if (window.updatePercentileDisplay) window.updatePercentileDisplay(targetSubject, map);

    // 1. 生成與更新切換按鈕 (放置於專屬的 chart-controls 容器內)
    const controls = document.getElementById('chart-controls');
    if (controls) {
        // 如果還沒有按鈕，就初始化它們
        if (controls.children.length === 0) {
            const subjects = [null, ...window.QAKnowledgePoints.SUBJECT_NAMES].map(name => ({
                id:name, label:name || '綜合', color:'border-amber-500 text-amber-300'
            }));

            subjects.forEach(subj => {
                const btn = document.createElement('button');
                btn.innerText = subj.label;
                btn.className = `px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all shadow-md border ${subj.color} bg-slate-800 opacity-50 hover:opacity-100`;
                btn.onclick = () => window.renderKnowledgeGraph(subj.id);
                btn.dataset.subj = subj.id || 'all'; 
                controls.appendChild(btn);
            });
        }

        // 更新按鈕高亮狀態
        controls.querySelectorAll('button').forEach(btn => {
            const isActive = (btn.dataset.subj === (targetSubject || 'all'));
            if (isActive) {
                btn.classList.remove('opacity-50', 'bg-slate-800');
                btn.classList.add('opacity-100', 'bg-white/10', 'ring-1', 'ring-white', 'scale-105');
            } else {
                btn.classList.add('opacity-50', 'bg-slate-800');
                btn.classList.remove('opacity-100', 'bg-white/10', 'ring-1', 'ring-white', 'scale-105');
            }
        });
    }

    // 2. 準備圖表資料與賽博龐克配色
    let labels = [];
    let dataValues = [];
    let chartTitle = "";
    let chartColor = "rgba(34, 211, 238, 1)";     // 亮青色邊框
    let chartBgColor = "rgba(34, 211, 238, 0.2)"; // 青色半透明背景

    const report = window.QAAbilityInsights.build(map);
    const axes = targetSubject ? report.topics.filter(x => x.subject === targetSubject) : report.domains;
    labels = axes.map(x => x.topic || x.name);
    dataValues = axes.map(x => x.estimate);
    chartTitle = targetSubject ? targetSubject + ' · 知識點掌握' : '綜合 · 十科能力';

    // 3. 繪製 Chart.js 雷達圖
    if (knowledgeChartInstance) knowledgeChartInstance.destroy();

    knowledgeChartInstance = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: labels,
            datasets: [{
                label: '掌握度 (%)',
                data: dataValues,
                backgroundColor: chartBgColor,
                borderColor: chartColor,
                pointBackgroundColor: chartColor,
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: chartColor,
                borderWidth: 2,
                pointRadius: 3,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: { 
                    display: true, 
                    text: chartTitle, 
                    color: '#e2e8f0', 
                    font: { size: 14, family: XIUXIAN_FONT_FAMILY },
                    padding: { bottom: 15 }
                },
                legend: { display: false },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                    titleColor: chartColor,
                    bodyColor: '#fff',
                    borderColor: chartColor,
                    borderWidth: 1,
                    padding: 10,
                    boxPadding: 4,
                    callbacks: {
                        label: function(context) { return ` 正確率: ${context.raw}%`; }
                    }
                }
            },
            scales: {
                r: {
                    angleLines: { color: 'rgba(255, 255, 255, 0.1)' },
                    grid: { color: 'rgba(255, 255, 255, 0.1)', circular: true }, // 圓形網格更有科幻感
                    pointLabels: { 
                        color: '#94a3b8', 
                        font: { size: 10, family: XIUXIAN_FONT_FAMILY }
                    },
                    suggestedMin: 0,
                    suggestedMax: 100,
                    ticks: { 
                        display: true, 
                        stepSize: 25, 
                        backdropColor: 'transparent',
                        color: 'rgba(255, 255, 255, 0.3)',
                        font: { size: 8 }
                    } 
                }
            }
        }
    });
};

window.loadAdminLogs = async () => {
    const ul = document.getElementById('admin-logs-list');
    if(!ul) return; 
    ul.innerHTML = `<li class="text-center py-10"><div class="loader"></div></li>`;
    try {
        const q = query(collection(db, "exam_logs"), orderBy("timestamp", "desc"), limit(30));
        const snap = await getDocs(q);
        ul.innerHTML = '';
        snap.forEach(doc => {
            const log = doc.data();
            const time = readTimestampDate(log.timestamp)?.toLocaleTimeString() || '--:--';
            const li = document.createElement('li');
            li.className = `p-3 rounded-lg text-xs border-l-4 mb-2 bg-slate-700/50 ${log.isCorrect ? 'border-green-500' : 'border-red-500'}`;
            li.innerHTML = `
                <div class="flex justify-between mb-1"><span class="font-bold text-gray-300 truncate w-2/3">${log.email}</span><span class="text-gray-500 font-mono">${time}</span></div>
                <div class="text-gray-400 mb-2 line-clamp-2">${log.question}</div>
                <div class="flex justify-between items-center bg-slate-900/50 p-1 rounded"><span class="text-gray-400">${log.rankAtTime}</span><span class="${log.isCorrect ? 'text-green-400' : 'text-red-400'} font-bold px-2 py-0.5 rounded">${log.isCorrect ? '答對' : '答錯'}</span></div>
            `;
            ul.appendChild(li);
        });
    } catch (e) { ul.innerHTML = '<li class="text-center text-red-400 py-4">無法載入，權限不足</li>'; }
};

// 九州仙榜只顯示玩家已設定學制所屬分流；普通仙榜沒有境界門檻。
// 五大仙問鼎的渡劫門檻另外驗證，不影響一般仙榜。
const LEADERBOARD_PAGE_SIZE = 40;
const LEADERBOARD_LIMIT_PER_GROUP = 10;
let leaderboardCachedSnapshot = null;
let leaderboardCacheTime = 0;
let leaderboardPending = null;
let leaderboardRevision = 0;
let leaderboardRenderSerial = 0;
let leaderboardPlayerKey = null;

function leaderboardEducationGroup(level) {
    const grade = String(level || '').trim();
    if (/^(國小|小學|幼兒|學齡前|未就學)/.test(grade)) return 'elementary';
    if (/^(國中|初中|高中|高職|高中職|大學|專科|研究所|社會人士|成人)/.test(grade)) return 'junior';
    return null; // 未設定學制者不能混進任何組別。
}

window.getLeaderboardEducationGroup = leaderboardEducationGroup;

function invalidateLeaderboardCache() {
    leaderboardCachedSnapshot = null;
    leaderboardCacheTime = 0;
    leaderboardRevision++;
}

function syncLeaderboardPlayerScore() {
    const key = `${auth.currentUser?.uid || ''}:${Number(currentUserData?.stats?.totalScore) || 0}:${currentUserData?.profile?.educationLevel || ''}`;
    if (key === leaderboardPlayerKey) return false;
    leaderboardPlayerKey = key;
    invalidateLeaderboardCache();
    return true;
}

async function readLeaderboardSnapshot(group) {
    while (true) {
        if (leaderboardCachedSnapshot?.group === group && Date.now() - leaderboardCacheTime < 120000)
            return leaderboardCachedSnapshot.rows;
        if (!leaderboardPending || leaderboardPending.group !== group) {
            const revision = leaderboardRevision;
            const promise = (async () => {
                const rows = [];
                let cursor = null;
                // 依修為排序逐頁找出此玩家所屬學制的前十名；其他學制不渲染。
                while (rows.length < LEADERBOARD_LIMIT_PER_GROUP) {
                    const constraints = [orderBy('stats.totalScore', 'desc'), limit(LEADERBOARD_PAGE_SIZE)];
                    if (cursor) constraints.push(startAfter(cursor));
                    const snap = await getDocsFromServer(query(collection(db, 'users'), ...constraints));
                    const docs = snap.docs || [];
                    for (const entry of docs) {
                        if (leaderboardEducationGroup(entry.data().profile?.educationLevel) === group) {
                            rows.push(entry);
                            if (rows.length === LEADERBOARD_LIMIT_PER_GROUP) break;
                        }
                    }
                    if (rows.length === LEADERBOARD_LIMIT_PER_GROUP || docs.length < LEADERBOARD_PAGE_SIZE) break;
                    const next = docs[docs.length - 1];
                    if (!next || next.id === cursor?.id) break;
                    cursor = next;
                }
                return rows;
            })();
            leaderboardPending = { group, revision, promise };
        }
        const pending = leaderboardPending;
        let rows;
        try { rows = await pending.promise; }
        catch (error) {
            if (pending.revision !== leaderboardRevision) continue;
            throw error;
        } finally {
            if (leaderboardPending === pending) leaderboardPending = null;
        }
        if (pending.revision !== leaderboardRevision) continue;
        leaderboardCachedSnapshot = { group, rows };
        leaderboardCacheTime = Date.now();
        return rows;
    }
}

function refreshVisibleLeaderboard() {
    const page = document.getElementById('page-rank');
    if (page && !page.classList.contains('hidden')) void window.loadLeaderboard();
}
window.addEventListener('xiuxian:stats-updated', () => {
    if (syncLeaderboardPlayerScore()) refreshVisibleLeaderboard();
});
window.addEventListener('xiuxian:user-data-ready', () => {
    syncLeaderboardPlayerScore();
    invalidateLeaderboardCache();
});
window.addEventListener('xiuxian:quest-progress-updated', () => {
    invalidateLeaderboardCache();
    refreshVisibleLeaderboard();
});


window.loadLeaderboard = async ({ force = false } = {}) => {
    const tbody = document.getElementById('leaderboard-body');
    if (!tbody) return;
    syncLeaderboardPlayerScore();
    if (force) invalidateLeaderboardCache();
    const renderSerial = ++leaderboardRenderSerial;
    const uid = auth.currentUser?.uid;
    const group = leaderboardEducationGroup(currentUserData?.profile?.educationLevel);
    if (!group) {
        tbody.innerHTML = '<tr><td colspan="3" class="p-8 text-center text-yellow-200">請先到設定頁設定年級，才能查看你的仙榜。 <button type="button" id="leaderboard-set-grade" class="underline text-cyan-200">前往設定</button></td></tr>';
        tbody.querySelector('#leaderboard-set-grade')?.addEventListener('click', () => {
            if (typeof window.openEducationSettings === 'function') window.openEducationSettings();
            else window.switchToPage('page-settings');
        });
        return;
    }
    tbody.innerHTML = `<tr><td colspan="3" class="p-8 text-center text-gray-500"><div class="loader"></div> ${t('loading')}</td></tr>`;
    try {
        const entries = await readLeaderboardSnapshot(group);
        if (renderSerial !== leaderboardRenderSerial || uid !== auth.currentUser?.uid || group !== leaderboardEducationGroup(currentUserData?.profile?.educationLevel)) return;
        tbody.innerHTML = '';
        if (!entries.length) {
            tbody.innerHTML = '<tr><td colspan="3" class="p-8 text-center text-yellow-200/80">目前還沒有此學制的上榜修士。</td></tr>';
            return;
        }
        let i = 1;
        for (const record of entries) {
            const d = record.data();
            const isMe = auth.currentUser && record.id === auth.currentUser.uid;
            const score = Math.max(0, Number(d.stats?.totalScore) || 0);
            const equipped = d.equipped || {};
            const avatarHtml = getAvatarHtml(equipped, "w-8 h-8", isMe ? resolvePlayerAvatar(currentUserData, auth.currentUser) : d.photoURL);
            const row = `
                <tr class="border-b border-slate-700/50 ${isMe ? 'bg-blue-900/20' : ''} hover:bg-slate-700/50 transition">
                    <td class="px-4 py-4 font-bold ${i===1?'text-yellow-400':(i===2?'text-gray-300':(i===3?'text-orange-400':'text-gray-500'))}">${i}</td>
                    <td class="px-4 py-4 flex items-center gap-3" data-qy-player>
                        <button type="button" class="xpp-profile-trigger" data-xiuxian-profile="${escapeHtml(record.id)}" aria-label="查看 ${escapeHtml(d.displayName || '修士')} 的資料">${avatarHtml}</button>
                        <button type="button" class="xpp-profile-trigger ${isMe ? 'text-blue-300 font-bold' : ''}" data-xiuxian-profile="${escapeHtml(record.id)}"><span class="launch-named-player"><span data-launch-player-title="${escapeHtml(record.id)}" hidden></span>${globalThis.QACommunityPresentation.identityMarkup({name:d.displayName||'修士'})}</span></button>
                    </td>
                    <td class="px-4 py-4 text-right font-mono text-blue-300">
                        ${getRankMarkup(calculateRankFromScore(score, record.id), record.id, score)} <span class="text-xs text-gray-500 block">${score} 修為</span>
                    </td>
                </tr>`;
            tbody.innerHTML += row;
            i++;
        }
    } catch (e) {
        if (renderSerial !== leaderboardRenderSerial || uid !== auth.currentUser?.uid || group !== leaderboardEducationGroup(currentUserData?.profile?.educationLevel)) return;
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="3" class="p-4 text-red-400 text-center">排名更新失敗，請檢查連線後按「更新排名」重試。</td></tr>';
    }
};

// ==========================================
//  Visual Helpers
// ==========================================

function renderVisual(type, value, sizeClass = "w-12 h-12") {
    value = typeof value === 'string' ? value : '';
    const isImage = value && (value.includes('.') || value.includes('/'));

    if (type === 'frame') {
        if (isImage) {
            return `
            <div class="${sizeClass} rounded-full bg-slate-800 flex items-center justify-center relative" style="overflow: visible !important;">
                <div class="ui-avatar-viewport w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-slate-800 relative z-0">
                    <i class="fa-solid fa-user text-gray-500"></i>
                </div>
                <img src="${escapeHtml(value)}" class="ui-product-frame absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[140%] w-auto object-contain pointer-events-none z-20" style="max-width: none;">
            </div>`;
        } else {
            return `<div class="${sizeClass} rounded-full border-2 border-gray-600 ${escapeHtml(value)} flex items-center justify-center bg-slate-800 relative z-0">
                        <i class="fa-solid fa-user text-gray-500"></i>
                    </div>`;
        }
    } else if (type === 'avatar') {
        return `<div class="${sizeClass} avatar-preview rounded-full overflow-hidden bg-slate-800 border-2 border-slate-600 relative z-10 flex items-center justify-center">
                    <img src="${escapeHtml(value)}" class="avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='block'">
                    <i class="fa-solid fa-image text-red-500" style="display:none" aria-hidden="true"></i>
                </div>`;
    }
    return '';
}

function getAvatarHtml(equipped, sizeClass = "w-10 h-10", accountAvatar = '') {
    const frame = typeof equipped?.frame === 'string' ? equipped.frame : '';
    const avatar = [equipped?.avatar, accountAvatar].find(value => typeof value === 'string' && value) || '';
    const isFrameImg = frame && (frame.includes('.') || frame.includes('/'));

    const imgContent = avatar 
        ? `<img src="${escapeHtml(avatar)}" class="ui-avatar-image w-full h-full object-cover" onerror="this.style.display='none';this.nextElementSibling.style.display='block'"> <i class="ui-avatar-fallback fa-solid fa-user text-gray-400 absolute hidden"></i>`
        : `<i class="fa-solid fa-user text-gray-400"></i>`;

    const borderClass = frame ? '' : 'border-2 border-slate-600';
    const cssFrameClass = (!isFrameImg && frame) ? escapeHtml(frame) : '';

    const frameImgElement = isFrameImg 
        ? `<img src="${escapeHtml(frame)}" class="ui-avatar-frame" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); height: 145%; width: auto; max-width: none; z-index: 50; pointer-events: none;">`
        : '';

    return `
    <div class="${sizeClass} rounded-full bg-slate-800 flex items-center justify-center relative ${borderClass} ${cssFrameClass}" style="overflow: visible !important;">
        <div class="ui-avatar-viewport w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-slate-800 relative z-0">
            ${imgContent}
        </div>
        ${frameImgElement}
    </div>`;
}

window.updateUserAvatarDisplay = () => {
    if (!currentUserData) return;
    const homeSection = document.querySelector('#page-home > div'); 
    if (!homeSection) return;

    let homeAvatarContainer = document.getElementById('home-avatar-container');
    if (!homeAvatarContainer) {
        const avatarDiv = document.createElement('div');
        avatarDiv.id = 'home-avatar-container';
        avatarDiv.className = 'absolute top-6 left-6 z-10'; 
        homeSection.appendChild(avatarDiv);
        homeAvatarContainer = avatarDiv;
    }
    homeAvatarContainer.innerHTML = getAvatarHtml(currentUserData.equipped, "w-16 h-16", resolvePlayerAvatar(currentUserData, auth.currentUser));
};

// ==========================================
// Admin & Store
// ==========================================
// ==========================================
// 📊 [新增] 實驗數據統計系統 (含動態折線圖與長條圖)
// ==========================================
let adminChartInstance = null;
let currentAdminChartType = 'accuracy'; // 預設顯示正確率
// 儲存從資料庫撈出並分群好的資料
let adminChartData = {
    registrations: {}, // { '2026-10-01': 5, ... }
    active: {},
    questions: {},
    accuracy: { labels: [], data: [] }
};

// Firebase/D1 Timestamp, migrated plain objects, Date, ISO strings and millisecond
// values can coexist in historical records. Never let one bad date abort a list.
function readTimestampDate(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return null;
    let date;
    try {
        if (value instanceof Date) date = new Date(value.getTime());
        else if (typeof value?.toDate === 'function') {
            const converted = value.toDate();
            if (!converted || typeof converted.getTime !== 'function') return null;
            date = new Date(converted.getTime());
        } else if (typeof value?.toMillis === 'function') {
            const millis = value.toMillis();
            if (typeof millis !== 'number' || !Number.isFinite(millis)) return null;
            date = new Date(millis);
        }
        else if (typeof value === 'object') {
            const seconds = value.seconds ?? value._seconds;
            const nanoseconds = value.nanoseconds ?? value._nanoseconds ?? 0;
            if (typeof seconds === 'number' && Number.isFinite(seconds) &&
                typeof nanoseconds === 'number' && Number.isFinite(nanoseconds)) {
                date = new Date(seconds * 1000 + nanoseconds / 1e6);
            } else if (value.__d1type === 'date' && typeof value.value === 'string') {
                date = new Date(value.value);
            }
        } else if (typeof value === 'number' && Number.isFinite(value)) date = new Date(value);
        else if (typeof value === 'string' && value.trim()) date = new Date(value);
    } catch (_) { return null; }
    return date && Number.isFinite(date.getTime()) ? date : null;
}

// Keep the existing browser-local calendar grouping after normalizing the value.
function formatDateKey(timestamp) {
    const d = readTimestampDate(timestamp);
    if (!d) return null;
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

window.loadAdminStatistics = async () => {
    if (!currentUserData || !currentUserData.isAdmin) return;
    
    const btn = document.querySelector('button[onclick="loadAdminStatistics()"]');
    if(btn) { 
        btn.disabled = true; 
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 計算與繪圖中...'; 
    }

    try {
        // --- 1. 抓取所有使用者資料 (用於註冊、活躍、正確率) ---
        const usersRef = collection(db, "users");
        const snapshot = await getDocs(usersRef);
        
        let totalUsers = snapshot.size;
        let activeUsersCount = 0;
        let globalTotalAnswered = 0;
        let globalTotalCorrect = 0;
        
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));

        let regMap = {};
        let activeMap = {};
        let subjectStats = {};

        snapshot.forEach(doc => {
            const data = doc.data();
            
            // 處理活躍時間分群
            const activeDateObj = readTimestampDate(data.lastActive);
            if (activeDateObj) {
                if (activeDateObj > sevenDaysAgo) activeUsersCount++;
                
                const dateKey = formatDateKey(activeDateObj);
                activeMap[dateKey] = (activeMap[dateKey] || 0) + 1;
            }

            // 無效或缺少 createdAt 時改用 lastActive；兩者皆無效則不加入每日分群。
            const createTimestamp = readTimestampDate(data.createdAt) || activeDateObj;
            if (createTimestamp) {
                const dateKey = formatDateKey(createTimestamp);
                regMap[dateKey] = (regMap[dateKey] || 0) + 1;
            }

            // 處理正確率
            const stats = data.stats || {};
            globalTotalAnswered += (stats.totalAnswered || 0);
            globalTotalCorrect += (stats.totalCorrect || 0);

            if (stats.knowledgeMap) {
                for (const [subject, topics] of Object.entries(stats.knowledgeMap)) {
                    if (!subjectStats[subject]) subjectStats[subject] = { correct: 0, total: 0 };
                    for (const [topic, topicData] of Object.entries(topics)) {
                        subjectStats[subject].correct += (topicData.correct || 0);
                        subjectStats[subject].total += (topicData.total || 0);
                    }
                }
            }
        });

        // --- 2. 抓取作答紀錄 (用於作答時間數量折線圖) ---
        // 為了避免超量讀取，這裡抓取最近 2000 筆資料來呈現趨勢
        const logsRef = collection(db, "exam_logs");
        const qSnap = await getDocs(query(logsRef, orderBy("timestamp", "desc"), limit(2000)));
        let qMap = {};
        
        qSnap.forEach(doc => {
            const data = doc.data();
            const dateKey = formatDateKey(data.timestamp);
            if (dateKey) {
                qMap[dateKey] = (qMap[dateKey] || 0) + 1;
            }
        });

        // --- 3. 整理圖表結構並存入全域變數 ---
        adminChartData.registrations = regMap;
        adminChartData.active = activeMap;
        adminChartData.questions = qMap;

        const accLabels = [];
        const accData = [];
        for (const [subject, data] of Object.entries(subjectStats)) {
            if (data.total > 0) {
                accLabels.push(subject);
                accData.push(((data.correct / data.total) * 100).toFixed(1));
            }
        }
        adminChartData.accuracy = { labels: accLabels, data: accData };

        // --- 4. 更新上方四格數字 UI ---
        document.getElementById('admin-stat-total-users').innerText = totalUsers;
        document.getElementById('admin-stat-active-users').innerText = activeUsersCount;
        document.getElementById('admin-stat-total-q').innerText = globalTotalAnswered;
        const globalAcc = globalTotalAnswered > 0 ? ((globalTotalCorrect / globalTotalAnswered) * 100).toFixed(1) : "0.0";
        document.getElementById('admin-stat-accuracy').innerText = `${globalAcc}%`;

        // --- 5. 渲染圖表 ---
        switchAdminChart(currentAdminChartType);

    } catch (e) {
        console.error("載入數據統計失敗", e);
        alert("讀取統計數據失敗");
    } finally {
        if(btn) { 
            btn.disabled = false; 
            btn.innerHTML = '<i class="fa-solid fa-rotate"></i> 重新計算數據'; 
        }
    }
};

// ==========================================
// 切換圖表核心邏輯
// ==========================================
window.switchAdminChart = (type) => {
    currentAdminChartType = type;
    
    // 更新按鈕高亮狀態
    document.querySelectorAll('.admin-stat-card').forEach(card => {
        card.classList.remove('border-cyan-500/50', 'shadow-[0_0_15px_rgba(34,211,238,0.2)]');
        card.classList.add('border-white/5');
    });
    const activeCard = document.getElementById(`admin-card-${type}`);
    if (activeCard) {
        activeCard.classList.remove('border-white/5');
        activeCard.classList.add('border-cyan-500/50', 'shadow-[0_0_15px_rgba(34,211,238,0.2)]');
    }

    const ctx = document.getElementById('adminMainChart');
    if (!ctx) return;
    if (adminChartInstance) adminChartInstance.destroy();

    // 輔助：生成時間序列折線圖 Config
    const buildTimeSeriesConfig = (dataMap, labelTitle, lineColor, fillColor) => {
        // 將日期排序
        const sortedDates = Object.keys(dataMap).sort();
        const dataValues = sortedDates.map(date => dataMap[date]);
        
        return {
            type: 'line',
            data: {
                labels: sortedDates.length > 0 ? sortedDates : ['無資料'],
                datasets: [{
                    label: labelTitle,
                    data: dataValues.length > 0 ? dataValues : [0],
                    borderColor: lineColor,
                    backgroundColor: fillColor,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3, // 曲線平滑度
                    pointBackgroundColor: lineColor,
                    pointRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    title: { display: true, text: labelTitle, color: '#e2e8f0', font: { size: 14 } }
                },
                scales: {
                    y: { beginAtZero: true, grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8', stepSize: 1 } },
                    x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
                }
            }
        };
    };

    let chartConfig = {};

    // 根據點擊類型生成不同圖表
    if (type === 'registrations') {
        chartConfig = buildTimeSeriesConfig(adminChartData.registrations, '每日註冊人數趨勢', '#f8fafc', 'rgba(248, 250, 252, 0.1)'); // 白色
    } 
    else if (type === 'active') {
        chartConfig = buildTimeSeriesConfig(adminChartData.active, '每日登入活躍人數', '#4ade80', 'rgba(74, 222, 128, 0.1)'); // 綠色
    } 
    else if (type === 'questions') {
        chartConfig = buildTimeSeriesConfig(adminChartData.questions, '每日作答總題數 (近2000筆估計)', '#facc15', 'rgba(250, 204, 21, 0.1)'); // 黃色
    } 
    else if (type === 'accuracy') {
        chartConfig = {
            type: 'bar',
            data: {
                labels: adminChartData.accuracy.labels.length > 0 ? adminChartData.accuracy.labels : ['尚無實驗數據'],
                datasets: [{
                    label: '各科平均正確率 (%)',
                    data: adminChartData.accuracy.data.length > 0 ? adminChartData.accuracy.data : [0],
                    backgroundColor: 'rgba(34, 211, 238, 0.6)',
                    borderColor: '#22d3ee',
                    borderWidth: 1,
                    borderRadius: 4,
                    hoverBackgroundColor: 'rgba(34, 211, 238, 0.9)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    title: { display: true, text: '實驗組各科正確率分佈', color: '#e2e8f0', font: { size: 14 } },
                    tooltip: { callbacks: { label: (ctx) => ` 正確率: ${ctx.raw}%` } }
                },
                scales: {
                    y: { beginAtZero: true, max: 100, grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8', callback: (v) => v + '%' } },
                    x: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 12 } } }
                }
            }
        };
    }

    // 實例化圖表
    adminChartInstance = new Chart(ctx, chartConfig);
};

// (請確認保留原本的 loadAdminData 定義，以供網頁載入時呼叫)
window.loadAdminData = async () => {
    loadAdminLogs(); 
    loadAdminStatistics(); // 進入後台時自動抓取並顯示數據
    
    const listContainer = document.getElementById('admin-product-list');
    listContainer.innerHTML = `<div class="text-center text-gray-500">${t('loading')}</div>`;

    try {
        const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
        const snap = await getDocs(q);
        
        listContainer.innerHTML = '';
        if(snap.empty) { listContainer.innerHTML = '<div class="text-center text-gray-500">尚無商品</div>'; return; }

        snap.forEach(doc => {
            const item = doc.data();
            const div = document.createElement('div');
            div.className = 'admin-item-row cursor-pointer';
            div.onclick = () => editProduct(doc.id, item);

            div.innerHTML = `
                <div class="flex items-center gap-3">
                    ${renderVisual(item.type, item.value, "w-8 h-8")}
                    <div>
                        <div class="font-bold text-white text-sm">${item.name}</div>
                        <div class="text-xs text-gray-400">${item.type} | $${item.price}</div>
                    </div>
                </div>
                <div class="text-blue-400 text-xs"><i class="fa-solid fa-pen"></i> 編輯</div>
            `;
            listContainer.appendChild(div);
        });
    } catch (e) {
        console.error(e);
        listContainer.innerHTML = '<div class="text-red-400 text-center">載入失敗</div>';
    }
};

// Preserve the existing product fields and Firestore writes while presenting the form
// outside the collapsible admin section. A closed section cannot clip this editor.
let adminProductEditorOrigin = null;

window.closeAdminForm = () => {
    const editor = document.getElementById('admin-product-editor');
    if (!editor || !editor.classList.contains('admin-product-editor-fullscreen')) return;
    editor.classList.remove('admin-product-editor-fullscreen');
    document.body.classList.remove('admin-product-editing');
    document.getElementById('admin-form-body')?.classList.add('hidden');
    document.getElementById('admin-product-close')?.classList.add('hidden');
    const origin = adminProductEditorOrigin;
    if (origin?.parent?.isConnected) {
        origin.parent.insertBefore(editor, origin.next?.parentNode === origin.parent ? origin.next : null);
    }
    adminProductEditorOrigin = null;
};

window.toggleAdminForm = () => {
    if (document.getElementById('admin-product-editor')?.classList.contains('admin-product-editor-fullscreen')) {
        closeAdminForm();
    } else {
        resetAdminForm();
        openAdminForm();
    }
};

window.openAdminForm = () => {
    if (!currentUserData?.isAdmin) return;
    const editor = document.getElementById('admin-product-editor');
    if (!editor) return;
    if (!editor.classList.contains('admin-product-editor-fullscreen')) {
        adminProductEditorOrigin = { parent:editor.parentNode, next:editor.nextSibling };
        document.body.appendChild(editor);
    }
    editor.classList.add('admin-product-editor-fullscreen');
    document.body.classList.add('admin-product-editing');
    document.getElementById('admin-form-body')?.classList.remove('hidden');
    document.getElementById('admin-product-close')?.classList.remove('hidden');
    void toggleAdminInputPlaceholder();
    updateAdminProductPreview();
    editor.querySelector('#admin-p-name')?.focus({ preventScroll:true });
};

window.updateAdminProductPreview = () => {
    const value = document.getElementById('admin-p-value')?.value?.trim() || '';
    const preview = document.getElementById('admin-asset-preview');
    const empty = document.getElementById('admin-product-preview-empty');
    if (!preview || !empty) return;
    // CSS frame classes are not image URLs. Do not attempt to load them as paths.
    const isImage = /^(?:assets\/|https?:\/\/|\.\.?\/|\/)[^?#]+\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(value);
    preview.classList.toggle('hidden', !isImage);
    empty.classList.toggle('hidden', isImage);
    if (isImage) {
        if (preview.getAttribute('src') !== value) preview.src = value;
    } else {
        preview.removeAttribute('src');
        empty.textContent = value ? '目前使用相框樣式：' + value : '選擇圖片以預覽外觀';
    }
};

window.editProduct = (id, data) => {
    if (!currentUserData?.isAdmin) return;
    document.getElementById('admin-edit-id').value = id;
    document.getElementById('admin-p-name').value = data.name || '';
    document.getElementById('admin-p-type').value = data.type || 'frame';
    document.getElementById('admin-p-value').value = data.value || '';
    document.getElementById('admin-p-price').value = data.price ?? '';

    document.getElementById('admin-form-title').innerText = '編輯商品';
    const saveBtn = document.getElementById('admin-btn-save');
    saveBtn.innerText = '儲存變更';
    document.getElementById('admin-btn-del').classList.remove('hidden');
    openAdminForm();
};

window.resetAdminForm = () => {
    closeAdminForm();
    document.getElementById('admin-edit-id').value = '';
    document.getElementById('admin-p-name').value = '';
    document.getElementById('admin-p-type').value = 'frame';
    document.getElementById('admin-p-value').value = '';
    document.getElementById('admin-p-price').value = '';

    document.getElementById('admin-form-title').innerText = '新增商品';
    document.getElementById('admin-btn-save').innerText = '建立商品';
    document.getElementById('admin-btn-del').classList.add('hidden');
    updateAdminProductPreview();
};

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.getElementById('admin-product-editor')?.classList.contains('admin-product-editor-fullscreen')) {
        event.preventDefault();
        closeAdminForm();
    }
});

window.saveProduct = async () => {
    if (!currentUserData || !currentUserData.isAdmin) return alert("權限不足，僅限管理員操作");

    const docId = document.getElementById('admin-edit-id').value; 
    const name = document.getElementById('admin-p-name').value;
    const type = document.getElementById('admin-p-type').value;
    const value = document.getElementById('admin-p-value').value;
    const priceRaw = document.getElementById('admin-p-price').value;
    const price = Number(priceRaw);

    if (!name.trim() || !value.trim() || !priceRaw.trim() || !Number.isSafeInteger(price) || price < 0) {
        return alert("請輸入商品名稱、圖片路徑及有效的非負整數價格");
    }

    const productData = { name, type, value, price, updatedAt: serverTimestamp() };
    const btn = document.getElementById('admin-btn-save');
    btn.innerText = "處理中…";
    btn.disabled = true;

    try {
        if (docId) {
            await updateDoc(doc(db, "products", docId), productData);
            alert(`Product "${name}" updated!`);
        } else {
            productData.createdAt = serverTimestamp();
            await addDoc(collection(db, "products"), productData);
            alert(`Product "${name}" created!`);
        }
        resetAdminForm();
        loadAdminData(); 
    } catch (e) { console.error("Save Error:", e); alert("操作失敗"); }
    finally {
        btn.disabled = false;
        btn.innerText = document.getElementById('admin-edit-id').value ? '儲存變更' : '建立商品';
    }
};

window.deleteProduct = async () => {
    const docId = document.getElementById('admin-edit-id').value;
    if (!docId) return;
    if (!confirm("確定要刪除此商品嗎？")) return;

    try {
        await deleteDoc(doc(db, "products", docId));
        alert("刪除成功");
        resetAdminForm();
        loadAdminData();
    } catch (e) { console.error(e); alert("刪除失敗"); }
};

window.toggleAdminInputPlaceholder = async () => {
    const type = document.getElementById('admin-p-type').value;
    const input = document.getElementById('admin-p-value');
    const hint = document.getElementById('admin-hint');
    const selectorDiv = document.getElementById('admin-asset-selector');

    selectorDiv.classList.remove('hidden');

    if (type === 'frame') {
        input.placeholder = "樣式類別（例如 frame-gold）或圖片路徑";
        hint.innerText = "支援樣式類別或圖片路徑";
    } else {
        input.placeholder = "圖片路徑（例如 assets/avatar1.png）";
        hint.innerText = "可自行輸入，或從下方未使用圖片中選擇";
    }
    await loadUnusedAssets();
};

async function loadUnusedAssets() {
    const select = document.getElementById('admin-asset-select');
    select.innerHTML = '<option value="">正在掃描…</option>';
    try {
        const res = await fetch('/api/assets');
        const data = await res.json();
        const allImages = data.images || [];

        const q = query(collection(db, "products"));
        const snap = await getDocs(q);
        const usedImages = new Set();
        snap.forEach(doc => {
            const item = doc.data();
            if (item.value && (item.value.includes('.') || item.value.includes('/'))) { usedImages.add(item.value); }
        });

        const unusedImages = allImages.filter(img => !usedImages.has(img));
        select.innerHTML = `<option value="">${t('admin_select_img')}</option>`;
        if (unusedImages.length === 0) {
            const opt = document.createElement('option');
            opt.innerText = "（找不到新圖片）";
            opt.disabled = true;
            select.appendChild(opt);
        } else {
            unusedImages.forEach(img => {
                const opt = document.createElement('option');
                opt.value = img;
                opt.innerText = img.replace('assets/', '');
                select.appendChild(opt);
            });
        }
    } catch (e) { console.error(e); select.innerHTML = '<option value="">發生錯誤</option>'; }
}

window.selectAdminImage = (value) => {
    if (!value) return;
    document.getElementById('admin-p-value').value = value;
    updateAdminProductPreview();
};

window.renderInventory = async (filterType = 'frame') => {
    const container = document.getElementById('settings-inventory-grid'); 
    if (!container) return; 

    const userInv = currentUserData.inventory || [];
    container.innerHTML = `<div class="col-span-4 text-center text-gray-500 py-4"><div class="loader"></div></div>`;

    if (userInv.length === 0) {
        container.innerHTML = `<div class="col-span-4 text-center text-gray-500 py-4 text-xs">法寶庫尚無物品，可前往坊市選購。</div>`;
        return;
    }

    const q = query(collection(db, "products"));
    const snap = await getDocs(q);
    const allProducts = {};
    snap.forEach(d => allProducts[d.id] = d.data());

    container.innerHTML = '';
    let count = 0;

    userInv.forEach(pid => {
        const item = allProducts[pid];
        if (!item) return; 
        
        const isEquipped = (currentUserData.equipped[item.type] === item.value);
        const div = document.createElement('div');
        div.className = `inventory-item ${isEquipped ? 'selected' : ''}`;
        div.onclick = () => equipItem(item.type, pid, item.value); 
        if (isEquipped && item.type === 'avatar') div.title = t('btn_unequip_avatar');
        
        const badge = isEquipped ? '<div class="absolute top-0 right-0 bg-green-500 text-[10px] px-1 rounded-bl">已裝備</div>' : '';

        div.innerHTML = `
            ${renderVisual(item.type, item.value, "w-10 h-10")}
            ${badge}
        `;
        container.appendChild(div);
        count++;
    });

    if (count === 0) container.innerHTML = `<div class="col-span-4 text-center text-gray-500 py-4 text-xs">找不到物品</div>`;
};

window.loadStoreItems = async () => {
    const grid = document.getElementById('store-grid');
    document.getElementById('store-user-points').innerText = formatResourceAmount(currentUserData.stats.gold || 0);
    const resetAvatar = document.getElementById('store-avatar-reset');
    if (resetAvatar) resetAvatar.hidden = !currentUserData.equipped?.avatar;
    
    try {
        const q = query(collection(db, "products"), orderBy("price", "asc"));
        const snap = await getDocs(q);
        grid.innerHTML = '';
        
        if (snap.empty) { grid.innerHTML = '<div class="col-span-full text-center text-gray-500 py-10">坊市目前沒有商品…</div>'; return; }

        snap.forEach(doc => {
            const item = doc.data();
            const pid = doc.id;
            const isOwned = currentUserData.inventory && currentUserData.inventory.includes(pid);
            const isEquipped = (currentUserData.equipped[item.type] === item.value);
            
            let visual = renderVisual(item.type, item.value, "w-14 h-14");
            let btnAction = '';
            if (isEquipped) {
                btnAction = item.type === 'avatar'
                    ? `<button type="button" onclick="unequipAvatar()" class="w-full mt-auto bg-slate-600 text-white text-xs py-2 rounded font-bold">${t('btn_unequip_avatar')}</button>`
                    : `<button class="w-full mt-auto bg-green-600 text-white text-xs py-2 rounded cursor-default opacity-50 font-bold tracking-wider">${t('btn_equipped')}</button>`;
            } else if (isOwned) {
                btnAction = `<button onclick="equipItem('${item.type}', '${pid}', '${item.value}')" class="w-full mt-auto bg-slate-600 hover:bg-slate-500 text-white text-xs py-2 rounded font-bold tracking-wider">${t('btn_equip')}</button>`;
            } else {
                btnAction = `<button onclick="buyItem('${pid}', ${item.price})" class="w-full mt-auto bg-blue-600 hover:bg-blue-500 text-white text-xs py-2 rounded flex items-center justify-center gap-1 font-bold">${stoneCostMarkup(item.price)}</button>`;
            }

            const card = document.createElement('div');
            // 加入 flex 排版讓商品卡片撐滿高度，且視覺置中，加上一點背景與邊框美化
            card.className = `store-card ${item.type}-item relative flex flex-col items-center text-center bg-slate-800/60 p-4 rounded-xl border border-slate-700 h-full`;
            card.innerHTML = `
                ${isOwned ? '<div class="absolute top-2 right-2 text-green-400 text-[10px] bg-green-900/40 w-5 h-5 flex items-center justify-center rounded-full border border-green-500/50"><i class="fa-solid fa-check"></i></div>' : ''}
                <div class="flex-1 flex flex-col items-center justify-center w-full mb-3">
                    ${visual}
                    <div class="text-sm font-bold text-white mt-3 truncate w-full px-1">${item.name}</div>
                    <div class="text-[10px] text-gray-400 mt-1 uppercase tracking-wider">${item.type === 'frame' ? '相框' : '頭像'}</div>
                </div>
                ${btnAction}
            `;
            grid.appendChild(card);
        });
    } catch (e) { console.error(e); }
};

window.buyItem = async (pid, price) => {
    if (!currentUserData || !currentUserData.stats) return alert(t('loading'));
    
    // 🔥 檢查與扣除皆改為 gold
    const currentGold = currentUserData.stats.gold || 0;
    if (currentGold < price) return alert(t('msg_no_funds'));
    const owner = auth.currentUser?.uid, player = currentUserData;
    const isConfirmed = await openConfirm(t('msg_buy_confirm', {price: price}), {title:'確認購買',confirmLabel:'確認購買',isCurrent:()=>auth.currentUser?.uid===owner&&currentUserData===player});
    if (!isConfirmed || !owner || auth.currentUser?.uid!==owner || currentUserData!==player || (player.stats.gold||0)!==currentGold) return;

    try {
        const userRef = doc(db, "users", auth.currentUser.uid);
        let newInventory = currentUserData.inventory || [];
        if(newInventory.includes(pid)) return alert("你已擁有此物品");
        
        newInventory.push(pid);
        const newGold = currentGold - price;
        currentUserData.stats.gold = newGold;
        currentUserData.inventory = newInventory;

        await updateDoc(userRef, { "stats.gold": newGold, "inventory": newInventory });

        alert(t('msg_buy_success'));
        updateUIStats();
        loadStoreItems();
        if(document.getElementById('page-settings').classList.contains('active-page')) renderInventory();
    } catch(e) { console.error(e); alert("購買失敗：" + e.message); }
};

// Wardrobe reads the same owned product IDs as the existing marketplace.
window.loadOwnedWardrobeItems = async () => {
    const user = auth.currentUser, player = currentUserData;
    if (!user || !player) throw Error('尚未登入');
    const ids = new Set(Array.isArray(player.inventory) ? player.inventory : []);
    if (!ids.size) return [];
    const snap = await getDocs(collection(db, "products"));
    if (auth.currentUser?.uid !== user.uid || currentUserData !== player) throw Error('帳號已切換');
    const items = [];
    snap.forEach(row => {
        const item = row.data();
        if (ids.has(row.id) && player.inventory?.includes(row.id) && ['avatar','frame'].includes(item.type) && typeof item.value === 'string' && item.value)
            items.push({id:row.id,type:item.type,name:String(item.name||'未命名外觀'),value:item.value});
    });
    return items;
};
window.equipOwnedWardrobeItem = async (type, pid) => {
    const user=auth.currentUser, player=currentUserData;
    if (!user || !player || !['avatar','frame'].includes(type)) return false;
    if (!pid) return window.equipItem(type,'','');
    if (!player.inventory?.includes(pid)) return false;
    try {
        const row=await getDoc(doc(db,"products",pid)), item=row.data();
        if (auth.currentUser?.uid!==user.uid || currentUserData!==player || !player.inventory?.includes(pid) ||
            !row.exists() || item?.type!==type || typeof item.value!=='string' || !item.value) return false;
        if (player.equipped?.[type]===item.value) return true;
        return window.equipItem(type,pid,item.value);
    } catch (e) { console.error(e); return false; }
};

let cosmeticEquipBusy = false;
window.unequipAvatar = () => window.equipItem('avatar', '', '');
window.equipItem = async (type, pid, value) => {
    const user = auth.currentUser;
    const player = currentUserData;
    if (!user || !player || !['avatar', 'frame'].includes(type) || cosmeticEquipBusy) return false;
    const nextValue = type === 'avatar' && player.equipped?.avatar === value ? '' : value;
    cosmeticEquipBusy = true;
    const resetAvatar = document.getElementById('store-avatar-reset');
    if (resetAvatar) resetAvatar.disabled = true;
    try {
        const userRef = doc(db, "users", user.uid);
        const patch = { [`equipped.${type}`]: nextValue };
        if (user.photoURL) patch.photoURL = user.photoURL;
        await updateDoc(userRef, patch);
        if (auth.currentUser?.uid !== user.uid || currentUserData !== player) return false;
        player.equipped ||= { frame: '', avatar: '' };
        player.equipped[type] = nextValue;
        if (user.photoURL) player.photoURL = user.photoURL;
        updateUserAvatarDisplay();
        invalidateLeaderboardCache();
        refreshVisibleLeaderboard();
        if(document.getElementById('page-store')?.classList.contains('active-page')) void loadStoreItems();
        window.dispatchEvent(new CustomEvent('xiuxian:appearance-updated'));
        if(document.getElementById('page-settings')?.classList.contains('active-page')) void renderInventory();
        return true;
    } catch (e) { console.error(e); alert("裝備失敗"); return false; }
    finally {
        cosmeticEquipBusy = false;
        if (resetAvatar) resetAvatar.disabled = false;
    }
};

window.filterStore = (type, btnElement) => {
    const items = document.querySelectorAll('.store-card');
    items.forEach(item => {
        if (type === 'all') { item.classList.remove('hidden'); } 
        else {
            if (item.classList.contains(`${type}-item`)) { item.classList.remove('hidden'); } 
            else { item.classList.add('hidden'); }
        }
    });

    if (btnElement) {
        document.querySelectorAll('.store-tab').forEach(tab => {
            tab.className = 'store-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-slate-800 text-gray-400 hover:bg-slate-700';
            const icon = tab.querySelector('i');
            if(icon) icon.classList.replace('fa-solid', 'fa-regular');
        });
        
        btnElement.className = 'store-tab active-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all bg-pink-600 text-white shadow-lg shadow-pink-900/50';
        const activeIcon = btnElement.querySelector('i');
        if(activeIcon) activeIcon.classList.replace('fa-regular', 'fa-solid');
    }
};

function checkAdminRole(isAdmin) {
    if (isAdmin === true && currentUserData?.isAdmin === true) {
        window.setupAdminDebug?.();
    } else {
        xiuxianDebugWriter = null;
        window.isDebugInit = false;
        document.getElementById('admin-debug-console')?.classList.add('hidden');
        document.getElementById('btn-show-debug')?.classList.add('hidden');
        // 角色切換時不保留上一個管理員的 UI 日誌。
        document.getElementById('debug-logs')?.replaceChildren();
        const count = document.getElementById('debug-count');
        if (count) count.textContent = '0';
    }

    const navGrid = document.getElementById('nav-grid');
    if (isAdmin && !document.getElementById('btn-admin-nav')) {
        const btn = document.createElement('button');
        btn.id = "btn-admin-nav"; btn.dataset.target = "page-admin";
        btn.className = "nav-btn group w-full flex flex-col items-center justify-center h-full transition-all";
        btn.onclick = () => { loadAdminLogs(); switchToPage('page-admin'); };
        btn.innerHTML = `<i class="fa-solid fa-user-shield mb-1 text-lg transition-colors"></i><span class="text-[10px]">${t('nav_admin')}</span>`;
        navGrid.appendChild(btn);
    }
}

// 系統強制重整觸發函式 (Admin Only)
window.triggerGlobalReload = async () => {
    if (!currentUserData || !currentUserData.isAdmin) return alert("權限不足");
    
    if (!confirm("⚠️ 危險操作：確定要強制所有線上玩家重新整理網頁嗎？\n(這將會中斷所有正在進行的對戰)")) return;

    const btn = document.querySelector('button[onclick="triggerGlobalReload()"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<div class="loader w-4 h-4 border-2"></div> 發送中…';
    btn.disabled = true;

    try {
        // 更新 timestamp，這會觸發所有客戶端的監聽器
        await setDoc(doc(db, "system", "commands"), {
            reloadToken: Date.now(),
            triggeredBy: currentUserData.displayName,
            triggeredAt: serverTimestamp()
        }, { merge: true });

        alert("已發送重整指令！所有在線玩家將在幾秒後重整。");

    } catch (e) {
        console.error(e);
        alert("指令發送失敗: " + e.message);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
};

window.recalculateAllUserRanks = async () => {
    if (!window.trueImmortalBoardReady) { alert("五仙榜尚未讀取完成，請稍後再重算境界。"); return; }
    if (!currentUserData || !currentUserData.isAdmin) return alert("權限不足");
    if (!confirm(t('msg_recalc_warn'))) return;

    const btn = document.querySelector('button[onclick="recalculateAllUserRanks()"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<div class="loader w-4 h-4 border-2"></div> 處理中…';
    btn.disabled = true;

    try {
        const usersRef = collection(db, "users");
        const snapshot = await getDocs(usersRef);
        let count = 0;
        const updates = snapshot.docs.map(async (userDoc) => {
            const data = userDoc.data();
            const stats = data.stats || {};
            const correctRank = calculateRankFromScore(stats.totalScore || 0, userDoc.id);
            
            if (stats.rankLevel !== correctRank) {
                count++;
                return updateDoc(doc(db, "users", userDoc.id), { "stats.rankLevel": correctRank });
            }
        });

        await Promise.all(updates);
        alert(`Recalculation Complete! Updated ${count} users.`);

    } catch (e) { console.error(e); alert("重新計算失敗：" + e.message); }
    finally { btn.innerHTML = originalText; btn.disabled = false; }
};


window.addEventListener('beforeunload', () => {
    if (isBattleActive && currentBattleId) {
        // 嘗試標記離開 (Best effort)
        // 注意：beforeunload 中能做的操作有限，通常建議用 Navigator.sendBeacon，
        // 但這裡簡單處理，確保至少本地狀態重置
        leaveBattle(); 
    }
});
// ==========================================
// 🛠️ 自定義 Alert 系統 (覆寫原生 alert)
// ==========================================
let customAlertCallback = null; // 用於儲存按下確定後的 callback

// 覆寫原生 alert
window.alert = (message, callback = null) => {
    const modal = document.getElementById('custom-alert-modal');
    const box = document.getElementById('custom-alert-box');
    const msgEl = document.getElementById('custom-alert-msg');
    
    if (!modal || !msgEl) {
        console.warn("Custom alert modal not found, using console.");
        console.log(message);
        if(callback) callback();
        return;
    }

    // 舊功能若直接 alert 技術錯誤，完整訊息改進管理員 Debugger。
    // 一般玩家只能看到不含 API／堆疊內容的通用操作提示。
    if (typeof message === 'string' &&
        /^(?:Error(?::|\\b)|Failed(?:\\b|:)|Load Error|Index Required|Exception|資料載入失敗|結算發生錯誤|Purchase failed|Equip failed)/i.test(message.trim())) {
        message = window.xiuxianSafeActionError?.('Legacy alert', new Error(message), '本次操作未完成，請稍後再試。') || '本次操作未完成，請稍後再試。';
    }
    // 設定內容
    msgEl.innerText = message;
    customAlertCallback = callback;

    // 顯示動畫
    modal.classList.remove('hidden');
    // 強制重繪以觸發 transition
    requestAnimationFrame(() => {
        modal.classList.remove('opacity-0');
        box.classList.remove('scale-95');
        box.classList.add('scale-100');
    });

    // 播放提示音效 (如果有的話)
    if (navigator.vibrate) navigator.vibrate(50);
};

// 關閉 Alert
window.closeCustomAlert = () => {
    const modal = document.getElementById('custom-alert-modal');
    const box = document.getElementById('custom-alert-box');

    // 隱藏動畫
    modal.classList.add('opacity-0');
    box.classList.remove('scale-100');
    box.classList.add('scale-95');

    setTimeout(() => {
        modal.classList.add('hidden');
        // 如果有 callback (例如重整頁面)，則執行
        if (customAlertCallback) {
            const cb = customAlertCallback;
            customAlertCallback = null;
            cb();
        }
    }, 300); // 等待動畫結束
};

// ==========================================
// 🛠️ 自定義 Confirm 系統 (Promise based)
// ==========================================
let confirmResolver = null; // 用於儲存 Promise 的 resolve 函式

window.openConfirm = (message, options = {}) => {
    if (window.QADialogs?.confirmAction) return window.QADialogs.confirmAction(message, options);
    if (confirmResolver) return Promise.resolve(false);
    const modal = document.getElementById('custom-confirm-modal');
    const box = document.getElementById('custom-confirm-box');
    const msgEl = document.getElementById('custom-confirm-msg');
    
    // 如果找不到 modal，降級使用原生 confirm
    if (!modal || !msgEl) return Promise.resolve(confirm(message));

    msgEl.innerText = message;
    
    // 顯示動畫
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
        modal.classList.remove('opacity-0');
        box.classList.remove('scale-95');
        box.classList.add('scale-100');
    });

    // 回傳 Promise，暫停程式執行直到使用者點擊按鈕
    return new Promise((resolve) => {
        confirmResolver = resolve;
    });
};

window.resolveCustomConfirm = (result) => {
    const modal = document.getElementById('custom-confirm-modal');
    const box = document.getElementById('custom-confirm-box');

    // 隱藏動畫
    modal.classList.add('opacity-0');
    box.classList.remove('scale-100');
    box.classList.add('scale-95');

    setTimeout(() => {
        modal.classList.add('hidden');
        if (confirmResolver) {
            confirmResolver(result); // 解開 Promise，回傳 true 或 false
            confirmResolver = null;
        }
    }, 300);
};
