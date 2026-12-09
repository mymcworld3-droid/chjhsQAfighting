import './weapon-presentation.js';
import './question-presentation.js';
import './daily-meditation-rewards.js';
import {stoneCostMarkup,cultivationMarkup} from './spirit-stone-ui.js?v=20261125-stone-reward-icon-v2';
import { dongtianCache } from './dongtian-cache.js';
import { normalizeSpirit } from './nascent-soul-rules.js';
import {
  collection, doc, getDoc, getDocs, query, where, limit,
  setDoc, updateDoc, writeBatch, runTransaction, serverTimestamp, increment, addDoc
} from '../data-store.js';
import { dongtianRepository } from './data/dongtian-repository.js';
import { playerRepository } from './data/player-repository.js';
import { rewardRepository } from './data/reward-repository.js';
import { authenticatedMainFetch } from './data/project-repository.js';

export const featureReady = (async () => {
  const { content, progress } = await dongtianRepository.connect();
  const db = content.db;
  const progressDb = progress.db;
  (function () {
  'use strict';

  const LEVELS = ['國小中年級', '國小高年級', '國中一年級', '國中二年級', '國中三年級', '高中職', '大學以上'];
  const ENCOUNTER_CHANCE = 0.20;
  const MAX_IMAGES = 8;
  const STATUS_CHECK_TIMEOUT_MS = 4500;
  const OWNER_CULTIVATION_REWARD = 1;
  const OWNER_GOLD_REWARD = 5;
  const FIRST_COMPLETION_BASE_SPIRIT_STONES = 30;
  const FIRST_COMPLETION_SPIRIT_STONE_PER_QUESTION = 30;
  const INDEX_COLLECTION = 'dongtianIndex';
  const DATA_COLLECTION = 'dongtians';
  const PLAY_COLLECTION = 'dongtianPlays';
  const REPORT_COLLECTION = 'dongtianReports';

  const auth = { get currentUser() { return playerRepository.currentUser(); } };
  const state = {
    files: [],
    session: null,
    mounted: false,
    generating: false,
    encounterBusy: false,
    originalStartQuizFlow: null,
    listLoaded: false,
    ownListPending: null,
    publicListPending: null,
    moderationBusy: false,
  };

  function userData() { return window.getCurrentUserData?.() || null; }

  // Reading a full owner's cave is only necessary once per browser until an explicit
  // refresh or an edit. Reward transactions and status checks always remain online.
  async function loadOwnedCave(id) {
    const owner = uid();
    if (!owner || !id) throw new Error('洞天資料不完整');
    const cached = dongtianCache.getFull(owner, id);
    if (cached) return cached;
    const cave = await dongtianRepository.getData(id, {owned:true});
    if (uid() !== owner) throw new Error('登入狀態已改變，請重新進入');
    if (cave.ownerUid !== owner) throw new Error('只有洞天主人可以開啟此洞天');
    if (!Array.isArray(cave.questions) || !cave.questions.length) throw new Error('洞天題目尚未準備完成');
    dongtianCache.setFull(owner, id, cave);
    return cave;
  }

  function renderCachedOwnList() {
    const owner = uid();
    if (!owner) return false;
    const cached = dongtianCache.getOwnedList(owner);
    if (!cached) return false;
    const list = document.getElementById('dt-list');
    if (!list) return false;
    renderOwnDongtians(cached, list);
    state.listLoaded = true;
    return true;
  }

  // Own edits update the local listing without reading it again; an explicit refresh
  // additionally clears the full-question cache to pull a fresh version on next entry.
  function invalidateOwnCave(id) {
    if (uid() && id) dongtianCache.removeFull(uid(), id);
    dongtianCache.clearPublicList();
  }
  function uid() { return auth.currentUser?.uid || ''; }
  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
  }
  function levelOrder(level) { return LEVELS.indexOf(level); }
  function difficultyLabel(value) { return ({ easy: '簡單', medium: '中等', hard: '困難' })[value] || value || '中等'; }
  function firstCompletionSpiritStones(correctCount) {
    const count = Math.max(0, Math.floor(Number(correctCount) || 0));
    return FIRST_COMPLETION_BASE_SPIRIT_STONES + count * FIRST_COMPLETION_SPIRIT_STONE_PER_QUESTION;
  }
  function firstCompletionCultivation(correctCount) {
    const correct = Math.max(0, Math.floor(Number(correctCount) || 0));
    return correct; // 首次通關每答對一題，增加一修為；零答對不加修為。
  }
  function shuffle(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function toast(message) {
    const el = document.createElement('div');
    el.className = 'dt-toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  const css = `
    .dongtian-card .dongfu-collapse-icon{color:#d4a5ff;border-color:rgba(183,123,255,.25);background:rgba(183,123,255,.06)}
    .dt-body{display:grid;gap:14px}.dt-create{padding:14px;border:1px solid rgba(187,134,252,.16);border-radius:18px;background:radial-gradient(circle at 100% 0,rgba(162,96,236,.08),transparent 35%),rgba(255,255,255,.015)}
    .dt-create h4,.dt-library h4{margin:0 0 5px;color:#f0e1ff;font-size:12px;font-weight:900}.dt-create p,.dt-library-note{margin:0 0 12px;color:#81748d;font-size:9px;line-height:1.65}.dt-input{width:100%;min-height:112px;resize:vertical;padding:11px 12px;border-radius:13px;border:1px solid rgba(216,177,93,.16);background:#0c0b0d;color:#eadff0;font-size:11px;outline:none}.dt-input:focus{border-color:rgba(188,133,248,.55);box-shadow:0 0 0 3px rgba(174,112,238,.07)}
    .dt-upload-row{display:flex;align-items:center;gap:8px;margin-top:9px;flex-wrap:wrap}.dt-upload{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 12px;border-radius:11px;border:1px solid rgba(187,134,252,.25);background:rgba(164,103,224,.06);color:#d9b8ff;font-size:9px;font-weight:900;cursor:pointer}.dt-upload input{display:none}.dt-image-count{color:#72667a;font-size:8px}.dt-previews{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:7px;margin-top:9px}.dt-preview{position:relative;aspect-ratio:1;border-radius:11px;overflow:hidden;border:1px solid rgba(255,255,255,.08);background:#090909}.dt-preview img{width:100%;height:100%;object-fit:cover}.dt-preview button{position:absolute;right:4px;top:4px;width:22px;height:22px;border:0;border-radius:50%;background:rgba(0,0,0,.72);color:#f3d8ff;font-size:9px}
    .dt-amount{margin-top:11px}.dt-amount-title{display:block;margin-bottom:6px;color:#9e8ca8;font-size:8px;font-weight:900;letter-spacing:.08em}.dt-amount-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.dt-amount-choice{position:relative;cursor:pointer}.dt-amount-choice input{position:absolute;opacity:0;pointer-events:none}.dt-amount-choice span{min-height:38px;display:flex;align-items:center;justify-content:center;gap:5px;padding:7px 8px;border:1px solid rgba(187,134,252,.18);border-radius:11px;background:rgba(164,103,224,.035);color:#a994b5;font-size:9px;font-weight:900;transition:.18s ease}.dt-amount-choice small{color:#786882;font-size:7px;font-weight:700}.dt-amount-choice input:checked+span{border-color:rgba(203,151,251,.62);background:linear-gradient(135deg,rgba(114,65,154,.38),rgba(63,36,82,.3));color:#f2dcff;box-shadow:0 0 0 2px rgba(174,112,238,.08) inset}.dt-amount-choice input:checked+span small{color:#cdb2dc}.dt-generate{width:100%;min-height:42px;margin-top:11px;border-radius:13px;border:1px solid rgba(190,137,251,.45);background:linear-gradient(135deg,#71429f,#3d205a);color:#f8eaff;font-size:10px;font-weight:900;letter-spacing:.08em}.dt-generate:disabled{opacity:.45;cursor:wait}.dt-generate small{display:block;margin-top:2px;color:#c9aedc;font-size:7px;font-weight:700}
    .dt-generation-progress{margin-top:10px;padding:11px 12px;border:1px solid rgba(190,137,251,.23);border-radius:12px;background:rgba(120,65,160,.08)}.dt-generation-progress[hidden]{display:none!important}.dt-generation-head{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#dcc5eb;font-size:9px;font-weight:800}.dt-generation-head strong{color:#e9d5ff;font-variant-numeric:tabular-nums;white-space:nowrap}.dt-generation-track{height:7px;margin-top:8px;border-radius:999px;background:rgba(255,255,255,.09);overflow:hidden}.dt-generation-track i{display:block;height:100%;width:0;background:linear-gradient(90deg,#9352cc,#dfb5ff);transition:width .25s ease}
    .dt-library{padding-top:3px}.dt-list{display:grid;gap:8px}.dt-empty{padding:22px 12px;border:1px dashed rgba(216,177,93,.14);border-radius:14px;text-align:center;color:#6f6575;font-size:9px}.dt-item{padding:11px;border:1px solid rgba(216,177,93,.13);border-radius:15px;background:rgba(255,255,255,.018)}.dt-item-top{display:flex;justify-content:space-between;gap:10px;align-items:start}.dt-item-name{color:#eadcf1;font-size:11px;font-weight:900}.dt-item-meta{margin-top:4px;color:#8b7d91;font-size:8px;line-height:1.55}.dt-tags{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px}.dt-tag{padding:3px 7px;border:1px solid rgba(216,177,93,.12);border-radius:999px;background:rgba(216,177,93,.03);color:#b9a88c;font-size:7px}.dt-play{flex:0 0 auto;min-height:31px;padding:0 10px;border-radius:10px;border:1px solid rgba(187,134,252,.28);background:rgba(164,103,224,.08);color:#dabaff;font-size:8px;font-weight:900}.dt-delete{flex:0 0 auto;min-height:31px;padding:0 10px;border-radius:10px;border:1px solid rgba(248,113,113,.25);background:rgba(127,29,29,.09);color:#fca5a5;font-size:8px;font-weight:900}.dt-delete:hover{border-color:rgba(248,113,113,.48);background:rgba(127,29,29,.17)}.dt-owner-reward{margin-top:9px;color:#766a7c;font-size:7px}
    .dt-item.suspended{border-color:rgba(248,113,113,.28);background:linear-gradient(135deg,rgba(127,29,29,.08),rgba(255,255,255,.012))}.dt-status-bad{color:#fca5a5!important;border-color:rgba(248,113,113,.28)!important}.dt-repair{flex:0 0 auto;min-height:31px;padding:0 10px;border-radius:10px;border:1px solid rgba(248,113,113,.34);background:rgba(127,29,29,.16);color:#fecaca;font-size:8px;font-weight:900}.dt-question-title-row{display:flex;align-items:flex-start;gap:10px}.dt-question-title-row h3{flex:1}.dt-answer-actions{display:grid;grid-template-columns:minmax(105px,.34fr) minmax(0,1fr);gap:8px;margin-top:12px}.dt-report-question{min-height:42px;padding:0 9px;border-radius:13px;border:1px solid rgba(251,191,36,.24);background:rgba(120,53,15,.1);color:#fcd34d;font-size:8px;font-weight:900}.dt-answer-actions .dt-next{margin-top:0}.dt-modal{position:fixed;inset:0;z-index:9950;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.82);backdrop-filter:blur(8px)}.dt-modal-card{width:min(100%,620px);max-height:88dvh;overflow:auto;padding:18px;border:1px solid rgba(203,151,251,.24);border-radius:20px;background:linear-gradient(145deg,#171119,#09080a);box-shadow:0 24px 90px rgba(0,0,0,.65)}.dt-modal-card h3{margin:0;color:#f1e5f7;font-size:15px}.dt-modal-note{margin:7px 0 12px;color:#93849a;font-size:9px;line-height:1.7}.dt-modal-question{padding:11px;border:1px solid rgba(255,255,255,.07);border-radius:12px;background:rgba(0,0,0,.22);color:#d9cedd;font-size:10px;line-height:1.7}.dt-modal textarea{width:100%;min-height:105px;margin-top:10px;padding:10px 11px;resize:vertical;border:1px solid rgba(216,177,93,.17);border-radius:12px;background:#09080a;color:#eee3f2;font-size:10px;outline:none}.dt-modal-actions{display:flex;gap:8px;margin-top:11px}.dt-modal-actions button{flex:1;min-height:38px;border-radius:11px;font-size:8px;font-weight:900}.dt-modal-cancel{border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:#aaa}.dt-modal-submit{border:1px solid rgba(203,151,251,.35);background:linear-gradient(135deg,#72419a,#3f2452);color:#f5e7ff}.dt-modal-submit:disabled{opacity:.5;cursor:wait}.dt-ai-review{margin-top:10px;padding:10px;border-left:2px solid #ef4444;background:rgba(127,29,29,.08);color:#d8b4b4;font-size:9px;line-height:1.7}.dt-sealed{text-align:center;min-height:100dvh;display:grid;place-items:center;padding:24px}.dt-sealed-box{max-width:520px}.dt-sealed-icon{width:76px;height:76px;margin:0 auto 14px;display:grid;place-items:center;border-radius:50%;border:1px solid rgba(248,113,113,.35);color:#fca5a5;font-size:28px;box-shadow:0 0 50px rgba(239,68,68,.12)}
    #dongtian-overlay.dt-overlay{position:fixed;inset:0;z-index:9100;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;box-sizing:border-box;display:block;background:radial-gradient(circle at 50% 45%,rgba(125,66,174,.22),transparent 42%),linear-gradient(160deg,#171119,#09070e);color:#f0e5f4;overflow:hidden}.dt-encounter{min-height:100dvh;display:grid;place-items:center;padding:24px;text-align:center;overflow:hidden;position:relative}.dt-portal{position:absolute;width:min(70vw,420px);aspect-ratio:1;border-radius:50%;border:1px solid rgba(204,154,255,.28);box-shadow:0 0 80px rgba(141,75,196,.18),inset 0 0 70px rgba(183,114,245,.08);animation:dtPortal 2.4s ease-in-out infinite alternate}.dt-portal:before,.dt-portal:after{content:"";position:absolute;inset:11%;border-radius:50%;border:1px dashed rgba(224,188,255,.22);animation:dtSpin 9s linear infinite}.dt-portal:after{inset:25%;animation-direction:reverse;animation-duration:6s}.dt-encounter-copy{position:relative;z-index:2;max-width:560px}.dt-encounter-copy span{font-size:8px;letter-spacing:.28em;color:#a27bbb;font-weight:900}.dt-encounter-copy h2{margin:10px 0 8px;font-size:clamp(28px,8vw,54px);color:#f0dfff;text-shadow:0 0 32px rgba(203,150,255,.3)}.dt-encounter-copy p{color:#9a88a3;font-size:10px}.dt-encounter-copy b{display:inline-block;margin-top:13px;padding:6px 11px;border:1px solid rgba(205,154,255,.24);border-radius:999px;color:#d5b4ed;font-size:8px}@keyframes dtPortal{to{transform:scale(1.05);box-shadow:0 0 120px rgba(141,75,196,.28),inset 0 0 90px rgba(183,114,245,.14)}}@keyframes dtSpin{to{transform:rotate(360deg)}}
    #dongtian-overlay > .dt-runner{width:100%;height:100%;min-width:0;min-height:0;max-width:none;max-height:none;margin:0;padding:0;box-sizing:border-box;display:grid;grid-template-rows:auto auto auto minmax(0,1fr);overflow:hidden;background:transparent}.dt-run-head{display:flex;justify-content:space-between;gap:10px;align-items:center;min-width:0;padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 10px max(14px,env(safe-area-inset-left));border-bottom:1px solid rgba(216,177,93,.12)}.dt-run-head small{display:block;color:#856d91;font-size:7px;letter-spacing:.16em}.dt-run-head strong{display:block;margin-top:3px;color:#f0e0f7;font-size:clamp(15px,1.6vw,22px)}.dt-exit{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.09);background:#0d0a0e;color:#a891b3}.dt-run-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:9px 0}.dt-run-meta div{padding:7px;border:1px solid rgba(216,177,93,.1);border-radius:11px;background:rgba(255,255,255,.018);text-align:center}.dt-run-meta span{display:block;color:#756a7b;font-size:7px}.dt-run-meta b{display:block;margin-top:3px;color:#cbb4d6;font-size:9px}.dt-progress{height:4px;border-radius:999px;background:#171119;overflow:hidden}.dt-progress i{display:block;height:100%;background:linear-gradient(90deg,#6d3b94,#c994ec);transition:width .3s}
    .dt-question{min-width:0;min-height:0;width:100%;height:100%;margin:0;padding:clamp(14px,2vw,26px) max(14px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));box-sizing:border-box;display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain;border:0;border-radius:0;background:linear-gradient(160deg,rgba(41,25,50,.6),rgba(23,14,29,.84));box-shadow:none}.dt-question h3{margin:0;color:#f1e7f5;font-size:clamp(16px,2vw,26px);line-height:1.6}.dt-options{flex:1;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(70px,1fr);align-content:stretch;gap:clamp(8px,1vw,14px);margin-top:14px}.dt-option{min-height:58px;padding:clamp(10px,1.3vw,17px);display:flex;align-items:center;gap:12px;border:1px solid rgba(216,177,93,.12);border-radius:13px;background:rgba(255,255,255,.02);color:#d6c9db;text-align:left;font-size:clamp(11px,1.15vw,16px)}.dt-option>[data-qy-option-letter]{width:25px;height:25px;flex:0 0 25px;display:grid;place-items:center;border-radius:50%;border:1px solid rgba(197,144,247,.2);color:#cca1ee;font-size:8px}.dt-option.correct{border-color:rgba(74,222,128,.45);background:rgba(22,101,52,.12);color:#d1fae5}.dt-option.wrong{border-color:rgba(248,113,113,.45);background:rgba(127,29,29,.12);color:#fecaca}.dt-option:disabled{cursor:default}.dt-explain{margin-top:12px;padding:12px;border-left:2px solid #9256b8;background:rgba(139,82,176,.06);color:#b7a8bd;font-size:10px;line-height:1.75}.dt-next{width:100%;min-height:42px;margin-top:12px;border-radius:13px;border:1px solid rgba(197,144,247,.35);background:linear-gradient(135deg,#74429e,#422257);color:#f5e5ff;font-size:9px;font-weight:900}
    .dt-result{text-align:center;padding:42px 12px}.dt-result-seal{width:82px;height:82px;margin:0 auto 14px;display:grid;place-items:center;border-radius:50%;border:1px solid rgba(203,151,251,.35);color:#deb9ff;font:900 32px serif;box-shadow:0 0 45px rgba(158,94,210,.12)}.dt-result h2{margin:0;color:#f0dfff;font-size:25px}.dt-result p{color:#9b8ba2;font-size:10px;line-height:1.7}.dt-result-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:18px auto;max-width:480px}.dt-result-grid div{padding:10px;border:1px solid rgba(216,177,93,.11);border-radius:12px;background:rgba(255,255,255,.018)}.dt-result-grid span{display:block;color:#756a7a;font-size:7px}.dt-result-grid b{display:block;margin-top:4px;color:#d8b7e9;font-size:14px}.dt-reward{max-width:480px;margin:10px auto;padding:12px;border:1px solid rgba(216,177,93,.13);border-radius:14px;color:#9b8ca1;font-size:9px}.dt-back{min-height:40px;padding:0 18px;border-radius:12px;border:1px solid rgba(203,151,251,.3);background:rgba(139,79,179,.08);color:#e5c9f5;font-size:9px;font-weight:900}
    .dt-toast{position:fixed;left:50%;bottom:104px;transform:translateX(-50%);z-index:9800;max-width:min(90vw,520px);padding:10px 15px;border-radius:999px;border:1px solid rgba(203,151,251,.3);background:#100c12;color:#ead9f3;font-size:10px;font-weight:800;box-shadow:0 16px 45px rgba(0,0,0,.45)}
    .dt-history{border-left-color:#a855f7!important;background:linear-gradient(90deg,rgba(126,34,206,.09),rgba(51,65,85,.45))!important}.dt-history-questions{display:grid;gap:8px;margin-top:9px}.dt-history-q{padding:10px;border-radius:11px;background:rgba(2,6,23,.48);border:1px solid rgba(255,255,255,.06)}.dt-history-q h5{margin:0 0 6px;color:#e9d5ff;font-size:11px;line-height:1.5}.dt-history-q p{margin:6px 0 0;color:#9ca3af;font-size:9px;line-height:1.6}
    @media(max-width:700px){#dongtian-overlay > .dt-runner{padding:0}.dt-question{padding:13px max(10px,env(safe-area-inset-right)) max(13px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}.dt-options{grid-template-columns:1fr;grid-auto-rows:minmax(52px,auto);overflow:visible}.dt-run-meta{grid-template-columns:repeat(3,1fr)}.dt-result-grid{grid-template-columns:repeat(3,1fr)}}
  `;

  function ensureStyle() {
    if (document.getElementById('dongtian-style')) return;
    const style = document.createElement('style');
    style.id = 'dongtian-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function setCardCollapsed(card, body, collapsed) {
    body.hidden = !!collapsed;
    card.classList.toggle('is-collapsed', !!collapsed);
    card.querySelector('.dongfu-collapse-head')?.setAttribute('aria-expanded', String(!collapsed));
  }

  function mount() {
    ensureStyle();
    if (state.mounted || !document.getElementById('page-settings')) return;
    const analysis = document.querySelector('#page-settings .dongfu-analysis-card') || document.querySelector('#page-settings #knowledgeChart')?.closest('.glass-panel');
    if (!analysis) return;

    const card = document.createElement('section');
    card.id = 'dongtian-card';
    card.className = 'glass-panel rounded-2xl mb-6 relative overflow-hidden dongfu-collapse-card dongtian-card';
    card.innerHTML = `
      <button type="button" class="dongfu-collapse-head" aria-expanded="false">
        <span class="dongfu-collapse-icon"><i class="fa-solid fa-mountain-sun"></i></span>
        <span class="dongfu-collapse-copy"><span class="dongfu-collapse-title">洞天</span><span class="dongfu-collapse-summary">以圖片與文字煉成固定題序的知識秘境</span></span>
        <span class="dongfu-collapse-chevron"><i class="fa-solid fa-chevron-down"></i></span>
      </button>
      <div id="dongtian-body" class="dongfu-collapse-body dt-body" hidden>
        <section class="dt-enter-code"><h4>以洞天代碼進入</h4><div class="dt-upload-row"><input id="dt-shared-code" class="dt-input" maxlength="160" placeholder="輸入老師提供的洞天代碼" aria-label="洞天代碼"><button id="dt-open-code" type="button" class="dt-repair">進入洞天</button></div></section>
        <section class="dt-create">
          <h4>開闢新洞天</h4>
          <textarea id="dt-source-text" class="dt-input" maxlength="16000" placeholder="貼上課文、筆記、公式說明、重點整理……（圖片與文字至少提供一種）"></textarea>
          <div class="dt-upload-row">
            <label class="dt-upload"><i class="fa-solid fa-images"></i> 上傳圖片（最多 ${MAX_IMAGES} 張）<input id="dt-images" type="file" accept="image/png,image/jpeg,image/webp" multiple></label>
            <span id="dt-image-count" class="dt-image-count">尚未選擇圖片</span>
          </div>
          <div id="dt-previews" class="dt-previews"></div>
          <div class="dt-amount">
            <span class="dt-amount-title">生成題目量</span>
            <div class="dt-amount-options" role="radiogroup" aria-label="生成題目量">
              <label class="dt-amount-choice"><input type="radio" name="dt-question-amount" value="low"><span>少 <small>10～14 題</small></span></label>
              <label class="dt-amount-choice"><input type="radio" name="dt-question-amount" value="medium" checked><span>中 <small>15～20 題</small></span></label>
              <label class="dt-amount-choice"><input type="radio" name="dt-question-amount" value="high"><span>多 <small>21～30 題</small></span></label>
            </div>
          </div>
          <button id="dt-generate" class="dt-generate" type="button">凝聚洞天<small>先規劃題數，再逐題生成完整解析</small></button>
          <div id="dt-generate-progress" class="dt-generation-progress" role="status" aria-live="polite" hidden>
            <div class="dt-generation-head"><span id="dt-progress-stage">準備生成</span><strong id="dt-progress-count"></strong></div>
            <div id="dt-progress-track" class="dt-generation-track" role="progressbar" aria-label="已生成題目" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="dt-progress-fill"></i></div>
          </div>
          <div id="dt-generate-status" role="status" aria-live="polite" class="dt-library-note" style="margin-top:8px"></div>
        </section>
        <section class="dt-library">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h4>我的洞天</h4><button type="button" id="dt-refresh" class="dt-repair" style="padding:6px 12px;border-radius:9px"><i class="fa-solid fa-rotate"></i> 重新整理</button></div>
          <p class="dt-library-note">洞天會永久保存。建立者可隨時重玩；其他修士首次完成你的洞天時，你可獲得 ${cultivationMarkup('+'+OWNER_CULTIVATION_REWARD,{showName:true})}與 ${stoneCostMarkup('+'+OWNER_GOLD_REWARD)}。</p>
          <div id="dt-list" class="dt-list"><div class="dt-empty">洞天名冊讀取中…</div></div>
        </section>
      </div>`;
    analysis.before(card);
    const body = card.querySelector('#dongtian-body');
    setCardCollapsed(card, body, true);
    card.querySelector('.dongfu-collapse-head').onclick = () => {
      setCardCollapsed(card, body, !body.hidden);
      if (!body.hidden && !state.listLoaded) loadOwnDongtians();
    };
    card.querySelector('#dt-images').addEventListener('change', handleFiles);
    card.querySelector('#dt-open-code').onclick = () => void window.openSharedDongtian?.(card.querySelector('#dt-shared-code').value.trim());
    card.querySelector('#dt-generate').onclick = generateDongtian;
    card.querySelector('#dt-refresh').onclick = async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        dongtianCache.clearOwnerFull(uid());
        dongtianCache.clearPublicList();
        await loadOwnDongtians(true);
      } finally { button.disabled = false; }
    };
    card.querySelector('#dt-list').addEventListener('click', async (event) => {
      const deleteButton = event.target.closest('[data-dt-delete]');
      if (deleteButton) {
        deleteButton.disabled = true;
        try { await deleteOwnedDongtian(deleteButton.dataset.dtDelete); }
        catch (error) { toast(window.xiuxianSafeActionError?.('洞天刪除', error, '洞天操作未完成。') || '洞天操作未完成。'); deleteButton.disabled = false; }
        return;
      }
      const repairButton = event.target.closest('[data-dt-repair]');
      if (repairButton) {
        repairButton.disabled = true;
        await openDongtianRepair(repairButton.dataset.dtRepair).catch((error) => toast(window.xiuxianSafeActionError?.('洞天修復', error, '洞天修復尚未準備完成。') || '洞天修復尚未準備完成。'));
        repairButton.disabled = false;
        return;
      }
      const manageButton = event.target.closest('[data-dt-manage]');
      if (manageButton) {
        manageButton.disabled = true;
        await openOwnerQuestionManager(manageButton.dataset.dtManage).catch((error) => toast(window.xiuxianSafeActionError?.('洞天題目管理', error, '題目管理尚未準備完成。') || '題目管理尚未準備完成。'));
        manageButton.disabled = false;
        return;
      }
      const button = event.target.closest('[data-dt-play]');
      if (!button) return;
      const id = button.dataset.dtPlay;
      button.disabled = true;
      try {
        const data = await loadOwnedCave(id);
        if (data.status !== 'active') throw new Error('此洞天目前已封印，請先完成題目修復。');
        await enterDongtian(data, { source: 'owner', encountered: false });
      } catch (error) {
        toast(window.xiuxianSafeActionError?.('洞天進入', error, '洞天尚未準備完成。') || '洞天尚未準備完成。');
        button.disabled = false;
      }
    });
    state.mounted = true;
    window.dispatchEvent(new CustomEvent('dongtian:ready'));
  }

  function handleFiles(event) {
    const incoming = [...(event.target.files || [])];
    for (const file of incoming) {
      if (state.files.length >= MAX_IMAGES) break;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) continue;
      const url = URL.createObjectURL(file);
      state.files.push({ file, url });
    }
    event.target.value = '';
    renderPreviews();
  }

  function renderPreviews() {
    const box = document.getElementById('dt-previews');
    const count = document.getElementById('dt-image-count');
    if (!box || !count) return;
    count.textContent = state.files.length ? `已選 ${state.files.length} / ${MAX_IMAGES} 張` : '尚未選擇圖片';
    box.innerHTML = state.files.map((item, index) => `<div class="dt-preview"><img src="${item.url}" alt="素材 ${index + 1}"><button type="button" data-remove-image="${index}"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
    box.querySelectorAll('[data-remove-image]').forEach((button) => {
      button.onclick = () => {
        const index = Number(button.dataset.removeImage);
        const [removed] = state.files.splice(index, 1);
        if (removed?.url) URL.revokeObjectURL(removed.url);
        renderPreviews();
      };
    });
  }

  async function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function compressImage(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
      if (!blob) throw new Error('圖片壓縮失敗');
      return { mimeType: 'image/jpeg', data: await blobToBase64(blob) };
    } finally {
      bitmap?.close?.();
    }
  }

  // Read only confirmed server-side stage events, never a simulated timer.
  async function readDongtianGeneration(response, onProgress) {
    const type = String(response.headers?.get('content-type') || '').toLowerCase();
    if (!type.includes('application/x-ndjson')) return response.json().catch(() => ({}));
    if (!response.body?.getReader) throw new Error('瀏覽器無法讀取洞天生成進度，請重新送出。');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result = null;
    const acceptLine = (line) => {
      if (!line.trim()) return;
      const event = JSON.parse(line);
      if (event.type === 'error') {
        const error = new Error(String(event.error || '洞天生成未完成'));
        error.httpStatus = Number(event.httpStatus) || 500;
        error.details = event;
        throw error;
      }
      if (event.type === 'complete') result = event;
      else onProgress(event);
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n')) !== -1) {
          acceptLine(buffer.slice(0, end));
          buffer = buffer.slice(end + 1);
        }
        if (buffer.length > 4_000_000) throw new Error('洞天進度回應超出允許長度');
      }
      buffer += decoder.decode();
      if (buffer.trim()) acceptLine(buffer);
      if (!result?.dongtian) throw new Error('洞天生成連線已中斷，尚未收到完整成果');
      return result;
    } finally {
      reader.releaseLock();
    }
  }

  async function generateDongtian() {
    if (state.generating || !uid()) return;
    const text = document.getElementById('dt-source-text')?.value?.trim() || '';
    const questionAmount = document.querySelector('input[name="dt-question-amount"]:checked')?.value || 'medium';
    if (!text && !state.files.length) { toast('請至少提供文字或一張圖片。'); return; }
    const button = document.getElementById('dt-generate');
    const status = document.getElementById('dt-generate-status');
    const progress = document.getElementById('dt-generate-progress');
    const stage = document.getElementById('dt-progress-stage');
    const count = document.getElementById('dt-progress-count');
    const track = document.getElementById('dt-progress-track');
    const fill = document.getElementById('dt-progress-fill');
    let total = 0;
    let completed = 0;
    const setProgress = (label, value = completed, maximum = total) => {
      completed = Math.max(0, Math.floor(Number(value) || 0));
      total = Math.max(0, Math.floor(Number(maximum) || 0));
      progress.hidden = false;
      stage.textContent = label;
      count.textContent = total ? `${completed} / ${total} 題` : '規劃中';
      fill.style.width = total ? `${Math.min(100, completed / total * 100)}%` : '0%';
      if (total) track.setAttribute('aria-valuenow', String(Math.round(completed / total * 100)));
      else track.removeAttribute('aria-valuenow');
    };
    state.generating = true;
    setProgress('整理素材');
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> 正在凝聚洞天…<small>先規劃題數，再逐題生成完整解析</small>';
    globalThis.QAQuestionPresentation.setLearningStatus(status,'generating',state.files.length ? `正在整理 ${state.files.length} 張圖片與文字中的所有知識點…` : '正在整理文字中的所有知識點…');
    let responseStatus = null;
    let responseDiagnostics = null;
    try {
      const images = [];
      for (let i = 0; i < state.files.length; i++) {
        status.textContent = `處理圖片 ${i + 1} / ${state.files.length}…`;
        setProgress(`處理圖片 ${i + 1} / ${state.files.length}`);
        images.push(await compressImage(state.files[i].file));
      }
      const amountLabel = ({ low:'少量（10～14 題）', medium:'中量（15～20 題）', high:'大量（21～30 題）' })[questionAmount] || '中量';
      status.textContent = `AI 正在依「${amountLabel}」先規劃總題數與單選題結構，接著逐題生成題目與完整解析…`;
      setProgress('AI 正在規劃題數');
      const level = userData()?.profile?.educationLevel || '國中一年級';
      const response = await fetch('/api/generate-dongtian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/x-ndjson' },
        body: JSON.stringify({ text, images, creatorLevel: level, questionAmount })
      });
      responseStatus = response.status;
      const payload = await readDongtianGeneration(response, (event) => {
        if (event.type === 'planning') {
          setProgress('AI 正在規劃題數');
        } else if (event.type === 'planned') {
          setProgress('題數規劃完成', event.completed, event.total);
          status.textContent = `已規劃 ${event.total} 題，準備逐題生成完整解析…`;
        } else if (event.type === 'batch-start') {
          setProgress(`生成第 ${event.batch} / ${event.batches} 題與解析`, event.completed, event.total);
          status.textContent = `已完成 ${event.completed} / ${event.total} 題，正在生成下一題與完整解析…`;
        } else if (event.type === 'batch-complete') {
          setProgress(`第 ${event.batch} / ${event.batches} 題已完成`, event.completed, event.total);
          status.textContent = `已生成 ${event.completed} / ${event.total} 題。`;
        } else if (event.type === 'review') {
          setProgress('AI 正在複核全部題目', event.completed, event.total);
          globalThis.QAQuestionPresentation.setLearningStatus(status,'reviewing',`已生成全部 ${event.total} 題，正在複核題目品質…`);
        }
      }).catch((error) => {
        if (error.httpStatus) responseStatus = error.httpStatus;
        if (error.details?.doubleCheck) responseDiagnostics = {
          review: error.details.doubleCheck, initialReview: error.details.initialDoubleCheck,
          repairAttempts: error.details.repairAttempts, reasonCode: error.details.reasonCode
        };
        throw error;
      });
      if (!response.ok) {
        responseDiagnostics = payload.doubleCheck
          ? { review: payload.doubleCheck, initialReview: payload.initialDoubleCheck,
              repairAttempts: payload.repairAttempts, reasonCode: payload.reasonCode }
          : null;
      }
      if (!response.ok || !payload.dongtian) {
        const detail = String(payload.error || '後端未回傳可用的洞天資料');
        throw new Error(`HTTP ${response.status}: ${detail}`);
      }
      setProgress('題目複核完成，正在儲存洞天', completed || payload.dongtian.questionCount,
        total || payload.dongtian.questionCount);
      status.textContent = '題目已完成複核，正在將洞天存入 Firebase…';
      await saveGeneratedDongtian(payload.dongtian, state.files.length);
      setProgress('洞天建立完成', payload.dongtian.questionCount, payload.dongtian.questionCount);
      globalThis.QAQuestionPresentation.setLearningStatus(status,'success',`洞天「${payload.dongtian.name}」已凝成，共 ${payload.dongtian.questionCount} 題。`);
      document.getElementById('dt-source-text').value = '';
      state.files.forEach((item) => URL.revokeObjectURL(item.url));
      state.files = [];
      renderPreviews();
      await loadOwnDongtians();
    } catch (error) {
      console.error('[Dongtian create]', responseStatus == null ? '請求未取得 HTTP 回應' : `HTTP ${responseStatus}`, error, responseDiagnostics || '');
      const fallback = responseStatus === 413
        ? '洞天素材過大，請減少圖片或文字後重試。'
        : '洞天生成未完成，請稍後重試。';
      const message = window.xiuxianSafeActionError?.('洞天建立', error, fallback) || fallback;
      status.textContent = message;
      if (!progress.hidden) stage.textContent = '洞天建立未完成';
      toast(message);
    } finally {
      state.generating = false;
      button.disabled = false;
      button.innerHTML = `凝聚洞天<small>先規劃題數，再逐題生成完整解析</small>`;
    }
  }

  async function saveGeneratedDongtian(generated, sourceImageCount) {
    const user = userData() || {};
    const fullRef = doc(collection(db, DATA_COLLECTION));
    const id = fullRef.id;
    const now = Date.now();
    const metadata = {
      ownerUid: uid(),
      ownerName: window.getPlayerDisplayName?.(user, auth.currentUser?.displayName || '無名修士') || user.displayName || auth.currentUser?.displayName || '無名修士',
      name: generated.name,
      level: generated.level,
      levelOrder: Number(generated.levelOrder),
      difficulty: generated.difficulty,
      subject: generated.subject,
      questionCount: generated.questions.length,
      knowledgePoints: generated.knowledgePoints || [],
      coverageSummary: generated.coverageSummary || '',
      sourceImageCount,
      status: 'active',
      playCount: 0,
      completionCount: 0,
      createdAt: serverTimestamp(),
      createdAtMs: now
    };
    const batch = writeBatch(db);
    batch.set(fullRef, {
      ...metadata,
      questions: generated.questions
    });
    batch.set(doc(db, INDEX_COLLECTION, id), metadata);
    await batch.commit();
    dongtianCache.setFull(uid(), id, { id, ...metadata, questions: generated.questions });
    const cached = dongtianCache.getOwnedList(uid());
    if (cached) dongtianCache.setOwnedList(uid(), [{ id, ...metadata }, ...cached]);
    dongtianCache.clearPublicList();
  }

  async function deleteOwnedDongtian(dongtianId) {
    const id = String(dongtianId || '').trim();
    if (!uid() || !id) throw new Error('洞天資料不完整');

    const cachedItem = (dongtianCache.getOwnedList(uid()) || []).find((item) => item.id === id);
    const displayName = cachedItem?.name || '這座洞天';
    const owner=uid();
    const message=`確定刪除洞天「${displayName}」？\n\n刪除後不再公開，也無法復原。`;
    const confirmed=window.QADialogs?.confirmAction?await window.QADialogs.confirmAction(message,{kind:'danger',title:'刪除洞天',confirmLabel:'確認刪除',isCurrent:()=>uid()===owner}):window.confirm(message);
    if(!confirmed||uid()!==owner)return false;

    const result = await dongtianRepository.deleteOwned(id);
    const cached = dongtianCache.getOwnedList(uid());
    if (cached) dongtianCache.setOwnedList(uid(), cached.filter((item) => item.id !== id));
    invalidateOwnCave(id);
    state.listLoaded = false;
    renderCachedOwnList();
    toast(`已刪除洞天「${result.name || displayName}」`);
    window.dispatchEvent(new CustomEvent('dongtian:deleted', {
      detail: {
        id,
        name: result.name || displayName,
        deletedReports: Number(result.deletedReports) || 0,
        deletedPlays: Number(result.deletedPlays) || 0
      }
    }));
    return true;
  }

  function renderOwnDongtians(items, list) {
      if (!items.length) {
        list.innerHTML = '<div class="dt-empty">你還沒有開闢洞天。上傳圖片或貼上文字，就能把想練的內容煉成一座知識秘境。</div>';
        return;
      }
      list.innerHTML = items.map((item) => {
        const suspended = item.status === 'suspended';
        return `
        <article class="dt-item ${suspended ? 'suspended' : ''}">
          <div class="dt-item-top">
            <div><div class="dt-item-name">${escapeHtml(item.name)}</div><div class="dt-item-meta">${escapeHtml(item.coverageSummary || '固定題序知識秘境')}</div></div>
            ${suspended
              ? `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button type="button" class="dt-repair" data-dt-repair="${item.id}"><i class="fa-solid fa-screwdriver-wrench"></i> 修復題目</button><button type="button" class="dt-delete" data-dt-delete="${item.id}"><i class="fa-solid fa-trash"></i> 刪除</button></div>`
              : `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button type="button" class="dt-play" data-dt-play="${item.id}"><i class="fa-solid fa-play"></i> 進入</button><button type="button" class="dt-repair" data-dt-manage="${item.id}"><i class="fa-solid fa-pen-ruler"></i> 洞天管理</button><button type="button" class="dt-delete" data-dt-delete="${item.id}"><i class="fa-solid fa-trash"></i> 刪除</button></div>`}
          </div>
          <div class="dt-tags"><span class="dt-tag">${escapeHtml(item.level)}</span><span class="dt-tag">${difficultyLabel(item.difficulty)}</span><span class="dt-tag">${escapeHtml(item.subject)}</span><span class="dt-tag">${Number(item.questionCount) || 0} 題</span><span class="dt-tag">完成 ${Number(item.completionCount) || 0} 次</span>${suspended ? '<span class="dt-tag dt-status-bad">已封印 · 待修復</span>' : ''}</div>
          <div class="dt-owner-reward">${suspended ? `AI 已確認第 ${Number(item.flaggedQuestionIndex || 0) + 1} 題有誤；修復通過二次 AI 驗證前，其他修士不會再遇到此洞天。` : `其他不同修士答對至少六成且題目通過基本品質檢查：洞天主人 ${cultivationMarkup('+'+OWNER_CULTIVATION_REWARD,{showName:true})}、${stoneCostMarkup('+'+OWNER_GOLD_REWARD)} · 玩家首次完成 +${FIRST_COMPLETION_BASE_SPIRIT_STONES} 靈石，每道首次答對再 +${FIRST_COMPLETION_SPIRIT_STONE_PER_QUESTION} 靈石、+1 修為；重遊訂正可補領`}</div>
        </article>`;
      }).join('');
  }

  async function loadOwnDongtians(force = false) {
    const owner = uid();
    if (!owner) return;
    const list = document.getElementById('dt-list');
    if (!list) return;
    if (!force && renderCachedOwnList()) return;
    if (state.ownListPending) return state.ownListPending;
    list.innerHTML = '<div class="dt-empty"><i class="fa-solid fa-circle-notch fa-spin"></i> 讀取洞天名冊…</div>';
    const pending = (async () => {
      try {
        const items = await dongtianRepository.listIndex('owned');
        if (uid() !== owner) return;
        dongtianCache.setOwnedList(owner, items);
        renderOwnDongtians(items, list);
        state.listLoaded = true;
      } catch (error) {
        console.warn('[Dongtian list]', error);
        if (uid() !== owner) return;
        if (renderCachedOwnList()) { toast('洞天名冊更新失敗，仍顯示本機資料。'); return; }
        list.innerHTML = '<div class="dt-empty">洞天名冊暫時無法讀取，請按重新整理再試。</div>';
      }
    })();
    state.ownListPending = pending;
    try { await pending; } finally { if (state.ownListPending === pending) state.ownListPending = null; }
  }

  function currentPracticeSubjects() {
    const settings = userData()?.gameSettings || {};
    const mode = settings.sourceMode || 'random';
    if (mode === 'focused' && Array.isArray(settings.focusedUnits) && settings.focusedUnits.length) {
      const subjects = settings.focusedUnits.map((unit) => String(unit?.path || '').split('/')[0]).filter(Boolean);
      return [...new Set(subjects.length ? subjects : ['綜合'])];
    }
    if (mode === 'bank' && settings.source && settings.source !== 'ai') {
      return [String(settings.source).split('/')[0] || '綜合'];
    }
    return ['綜合'];
  }

  function subjectFamily(subject) {
    const value = String(subject || '').trim();
    if (['自然', '生物理化', '物理', '化學', '生物'].includes(value)) return '自然';
    if (['社會', '歷史地理公民', '歷史', '地理', '公民'].includes(value)) return '社會';
    return value;
  }

  function subjectMatches(caveSubject, practiceSubjects) {
    if (!caveSubject || caveSubject === '綜合') return true;
    if (practiceSubjects.includes('綜合')) return true;
    const caveFamily = subjectFamily(caveSubject);
    return practiceSubjects.some((subject) => subject === caveSubject || subjectFamily(subject) === caveFamily);
  }

  async function findEncounter() {
    // maybeEncounterBeforeQuiz owns the busy lock while this search is running.
    // Checking it here would reject every successful 20% encounter roll.
    if (!uid() || state.session) return null;
    if (document.getElementById('five-immortal-challenge')) return null;
    const playerLevel = userData()?.profile?.educationLevel || '';
    const playerOrder = levelOrder(playerLevel);
    if (playerOrder < 0) return null;
    const subjects = currentPracticeSubjects();
    let publicItems = dongtianCache.getPublicList();
    if (!publicItems) {
      if (!state.publicListPending) {
        state.publicListPending = dongtianRepository.listIndex('public')
          .then(items => {
            dongtianCache.setPublicList(items);
            return items;
          })
          .finally(() => { state.publicListPending = null; });
      }
      publicItems = await state.publicListPending;
    }
    const visitor = uid();
    const eligible = shuffle(publicItems.filter((item) =>
      item.ownerUid !== visitor && Number(item.levelOrder) >= 0 && playerOrder >= Number(item.levelOrder) && subjectMatches(item.subject, subjects)
    ));
    for (const item of eligible.slice(0, 12)) {
      // A confirmed previous encounter can be skipped locally. Never cache a negative
      // check; another device may have encountered the cave since this browser last visited.
      if (dongtianCache.hasEncountered(visitor, item.id)) continue;
      const playSnap = await getDoc(doc(progressDb, PLAY_COLLECTION, `${visitor}__${item.id}`));
      if (playSnap.exists()) {
        dongtianCache.markEncountered(visitor, item.id);
        continue;
      }
      let full;
      try { full = await dongtianRepository.getData(item.id); }
      catch (error) { if (!['not-found','failed-precondition'].includes(error?.code)) throw error; }
      if (full?.status === 'active') return full;
      // Removed or sealed caves should not repeatedly reappear in this device's list.
      publicItems = publicItems.filter(row => row.id !== item.id);
      dongtianCache.setPublicList(publicItems);
    }
    return null;
  }

  async function maybeEncounterBeforeQuiz() {
    if (state.encounterBusy || state.session || Math.random() >= ENCOUNTER_CHANCE) return false;
    state.encounterBusy = true;
    try {
      const found = await findEncounter();
      if (!found) return false;
      await markEncountered(found);
      const accepted = await offerDongtianEncounter(found);
      if (!accepted) return false;
      await enterDongtian(found, { source: 'encounter', encountered: false, alreadyEncountered: true });
      return true;
    } catch (error) {
      console.warn('[Dongtian encounter]', error);
      return false;
    } finally {
      state.encounterBusy = false;
    }
  }


  function offerDongtianEncounter(dongtian) {
    return new Promise((resolve) => {
      const overlay = ensureOverlay();
      const owner = dongtian.ownerName || '無名修士';
      const questionCount = dongtian.questions?.length || dongtian.questionCount || 0;
      const firstReward = firstCompletionSpiritStones(questionCount);
      overlay.innerHTML = `<div class="dt-encounter"><div class="dt-portal"></div><div class="dt-encounter-copy"><span>天地異象 · 發現洞天</span><h2>${escapeHtml(dongtian.name)}</h2><p><strong style="color:#eadcff">此洞天由「${escapeHtml(owner)}」開闢。</strong><br>你感應到這座知識秘境。每位修士只會遇見同一座洞天一次，是否現在進入？</p><div style="margin:14px auto;max-width:520px;padding:12px;border:1px solid rgba(205,154,255,.18);border-radius:14px;background:rgba(0,0,0,.2);font-size:9px;line-height:1.8;color:#bca9c4;text-align:left"><strong style="color:#eadcff">洞天主人：</strong>${escapeHtml(owner)}<br><strong>程度：</strong>${escapeHtml(dongtian.level)}　<strong>難度：</strong>${difficultyLabel(dongtian.difficulty)}<br><strong>科目：</strong>${escapeHtml(dongtian.subject)}　<strong>題數：</strong>${questionCount}<br><strong style="color:#dfbdf5">首次完整通關：</strong>全對最高 +${firstReward.toLocaleString()} 靈石（完成 30，每道首次答對 30）<br><strong style="color:#c4b5fd">首次修為：</strong>每答對 1 題 +1 修為；重遊可補領未取得部分</div><div style="display:flex;gap:9px;justify-content:center;flex-wrap:wrap"><button id="dt-decline-encounter" class="dt-back" type="button">略過洞天，繼續一般修行</button><button id="dt-enter-encounter" class="dt-next" style="width:auto;padding:0 20px;margin:0" type="button">進入洞天</button></div></div></div>`;
      document.getElementById('dt-enter-encounter').onclick = () => { overlay.remove(); resolve(true); };
      document.getElementById('dt-decline-encounter').onclick = () => { overlay.remove(); resolve(false); };
    });
  }

  async function markEncountered(dongtian) {
    const visitor = uid();
    await dongtianRepository.markEncountered(dongtian.id);
    if (uid() !== visitor) throw new Error('登入狀態已改變，請重新進入');
    dongtianCache.markEncountered(visitor, dongtian.id);
  }

  async function enterDongtian(dongtian, options = {}) {
    if (!dongtian?.questions?.length || state.session) return;
    if (dongtian.tutorialOnly || options.tutorialOnly) return;
    if (dongtian.status && dongtian.status !== 'active') { toast('此洞天已封印，等待主人修復。'); return; }
    if (dongtian.teacherManaged && dongtian.settings?.shuffleQuestions) dongtian = { ...dongtian, questions: shuffle([...dongtian.questions]) };
    {
      if (options.encountered) await markEncountered(dongtian);
      else if (!options.alreadyEncountered) void dongtianRepository.recordVisit(dongtian.id)
        .catch(error => console.warn('[Dongtian visit]', error));
    }
    state.session = {
      dongtian,
      source: options.source || 'owner',
      runId: `${uid()}_${dongtian.id}_${Date.now().toString(36)}`,
      index: 0,
      answers: [],
      answered: false,
      logged: false,
      startedAt: Date.now()
    };
    showEncounterAnimation();
    setTimeout(() => { if (state.session?.dongtian.id === dongtian.id) renderRunner(); }, 2450);
  }

  function ensureOverlay() {
    let overlay = document.getElementById('dongtian-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'dongtian-overlay';
      overlay.className = 'dt-overlay';
      document.body.appendChild(overlay);
    }
    return overlay;
  }

  function showEncounterAnimation() {
    const s = state.session;
    const overlay = ensureOverlay();
    const finishTransition = window.beginSceneTransition?.(document.querySelector('.active-page'), overlay, 'raid', 'dongtian-open');
    overlay.innerHTML = `<div class="dt-encounter"><div class="dt-portal"></div><div class="dt-encounter-copy"><span>${s.source === 'encounter' ? '天地異象 · DONGTIAN ENCOUNTERED' : '洞天開啟 · ENTER SECRET REALM'}</span><h2>${escapeHtml(s.dongtian.name)}</h2><p>靈識已鎖定此洞天。進入後題序固定，除非主動退出或重新整理，否則不會切換成其他題目。</p><b>${escapeHtml(s.dongtian.level)} · ${difficultyLabel(s.dongtian.difficulty)} · ${escapeHtml(s.dongtian.subject)} · ${s.dongtian.questions.length} 題</b></div></div>`;
    finishTransition?.();
  }

  function renderRunner() {
    const s = state.session;
    if (!s) return;
    const overlay = ensureOverlay();
    const q = s.dongtian.questions[s.index];
    if (!q) { finishDongtian(); return; }
    const finishTransition = window.beginSceneTransition?.(overlay, overlay, 'raid', 'dongtian-question', true);
    queueMicrotask(() => finishTransition?.());
    s.answered = false;
    const fixedOptions = (q.optionOrder || [q.correct, ...(q.wrong || [])]).map(text => ({ text, correct: text === q.correct }));
    const optionObjects = s.dongtian.teacherManaged && s.dongtian.settings?.shuffleOptions === false ? fixedOptions : shuffle(fixedOptions);
    s.currentOptions = optionObjects;
    const rich = window.quizMathRichText || escapeHtml;
    window.quizMathClear?.(overlay);
    overlay.innerHTML = `<div class="dt-runner"><header class="dt-run-head"><div><small>洞天試煉 · FIXED SEQUENCE</small><strong>${escapeHtml(s.dongtian.name)}</strong></div><button id="dt-exit" class="dt-exit" type="button" data-qy-nav-action="exit" aria-label="退出洞天"><i class="fa-solid fa-door-open"></i></button></header><div class="dt-run-meta"><div><span>題序</span><b>${s.index + 1} / ${s.dongtian.questions.length}</b></div><div><span>科目</span><b>${escapeHtml(q.subject || s.dongtian.subject)}</b></div><div><span>難度</span><b>${difficultyLabel(q.difficulty)}</b></div></div><div class="dt-progress" ${globalThis.QAQuestionPresentation.progressAttrs(s.index,s.dongtian.questions.length)}><i style="width:${((s.index) / s.dongtian.questions.length) * 100}%"></i></div><section class="dt-question"><div class="dt-question-title-row"><h3 data-qy-stem>${globalThis.QAQuestionPresentation.stemMarkup(q.q,rich)}</h3></div><div id="dt-options" class="dt-options" data-qy-options>${optionObjects.map((option, index) => `<button class="dt-option" type="button" data-qy-option data-dt-answer="${index}">${globalThis.QAQuestionPresentation.optionMarkup(option.text,index,{rich,contentClass:'dt-option-math',contentTag:'b'})}</button>`).join('')}</div><div id="dt-explain-slot"></div></section></div>`;
    overlay.querySelector('#dt-exit').onclick = exitDongtian;
    if (s.dongtian.teacherManaged && s.dongtian.instructions) {
      const instructions = document.createElement('details'); instructions.style.cssText = 'margin-bottom:12px;color:#d9c7e1';
      const title = document.createElement('summary'); title.textContent = '作答說明';
      const copy = document.createElement('p'); copy.textContent = s.dongtian.instructions; copy.style.whiteSpace = 'pre-wrap';
      instructions.append(title, copy); overlay.querySelector('.dt-question').prepend(instructions);
    }
    overlay.querySelectorAll('[data-dt-answer]').forEach((button) => button.onclick = () => answerDongtian(Number(button.dataset.dtAnswer)));
    void window.quizMathTypeset?.(overlay);
  }

  function answerDongtian(optionIndex) {
    const s = state.session;
    if (!s || s.answered) return;
    const q = s.dongtian.questions[s.index];
    if(!q||globalThis.QAQuestionVisualUI?.allowAnswer(q.q,s.currentOptions.map(item=>item.text))===false)return;
    s.answered = true;
    const selected = s.currentOptions[optionIndex];
    const correctIdx = s.currentOptions.findIndex((item) => item.correct);
    const isCorrect = !!selected?.correct;
    const deferred = s.dongtian.teacherManaged && s.dongtian.settings?.feedback === 'completion';
    const buttons = [...document.querySelectorAll('#dongtian-overlay [data-dt-answer]')];
    buttons.forEach((button, index) => {
      button.disabled = true;
      if (!deferred && index === correctIdx) button.classList.add('correct');
      else if (!deferred && index === optionIndex && !isCorrect) button.classList.add('wrong');
      const presentation=globalThis.QAQuestionPresentation;
      presentation?.markOption(button,presentation.optionState(index,{answered:true,reveal:!deferred,correctIndex:deferred?undefined:correctIdx,selectedIndex:optionIndex}));
    });
    s.answers.push({
      id: q.id,
      index: s.index,
      q: q.q,
      subject: q.subject || s.dongtian.subject,
      difficulty: q.difficulty,
      options: s.currentOptions.map((item) => item.text),
      correctIdx,
      userIdx: optionIndex,
      isCorrect,
      exp: q.exp
    });
    const slot = document.getElementById('dt-explain-slot');
    const presentation=globalThis.QAQuestionPresentation;
    const meter=document.querySelector('#dongtian-overlay .dt-progress');
    meter?.setAttribute('aria-valuenow',String(s.answers.length));
    const fill=meter?.querySelector('i');if(fill)fill.style.width=(100*s.answers.length/s.dongtian.questions.length)+'%';
    slot.innerHTML = `<div class="dt-explain">${presentation.feedbackMarkup(deferred?{state:'answered',title:'作答已記錄，完成整份洞天後顯示答案與解析。'}:{state:isCorrect?'correct':'wrong',title:isCorrect?'答對 · 靈機相合':'答錯 · 參悟解析',explanation:q.exp,rich:window.quizMathRichText||escapeHtml})}</div><div class="dt-answer-actions"><button id="dt-report-question" data-qy-tool="report" class="dt-report-question" type="button"><i class="fa-solid fa-triangle-exclamation"></i> 問題回報</button><button id="dt-next" type="button" class="dt-next">${s.index + 1 >= s.dongtian.questions.length ? '完成洞天' : '前往下一境'}</button></div>`;
    document.getElementById('dt-report-question').onclick = openQuestionReport;
    document.getElementById('dt-next').onclick = async () => {
      // A slow Firestore lookup must not allow two clicks to skip questions.
      if (state.session !== s || s.advancing || s.settling) return;
      s.advancing = true;
      const next = document.getElementById('dt-next');
      const label = next.textContent;
      const currentIndex = s.index;
      next.disabled = true;
      next.textContent = '正在確認洞天狀態…';
      try {
        if (!(await ensureSessionDongtianActive())) return;
        if (state.session !== s || s.index !== currentIndex) return;
        if (s.index + 1 >= s.dongtian.questions.length) void finishDongtian();
        else { s.index += 1; renderRunner(); }
      } catch (error) {
        console.warn('[Dongtian next question]', error);
        if (state.session === s) toast('切換題目未完成，請再試一次。');
      } finally {
        s.advancing = false;
        if (state.session === s && next.isConnected) {
          next.disabled = false;
          next.textContent = label;
        }
      }
    };
    void window.quizMathTypeset?.(slot);
  }


  function removeModerationModal() {
    document.getElementById('dt-moderation-modal')?.remove();
  }

  function questionIssueText(dongtian) {
    return String(dongtian?.aiReviewSummary || dongtian?.flaggedReason || 'AI 已確認此題存在實質錯誤。');
  }

  // Prevent a transient status read from holding the answer screen indefinitely.
  // Final rewards still require an online Firestore transaction that verifies active status.
  async function readSessionDongtianStatus(caveId, timeoutMs = STATUS_CHECK_TIMEOUT_MS) {
    let timer;
    try {
      return await Promise.race([
        getDoc(doc(db, INDEX_COLLECTION, caveId))
          .then((snapshot) => ({ snapshot }), (error) => ({ error })),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function ensureSessionDongtianActive() {
    const s = state.session;
    if (!s) return false;
    if (s.dongtian.teacherManaged) {
      try {
        const live = await dongtianRepository.getData(s.dongtian.id);
        if (state.session !== s) return false;
        if (live.version !== s.dongtian.version) { sealCurrentSession('教師已更新洞天，請重新進入以使用最新題組。'); return false; }
        return true;
      } catch (error) {
        if (/permission-denied|http-403|http-409|failed-precondition/.test(error.code || '')) { sealCurrentSession(error.message); return false; }
        throw error;
      }
    }
    const result = await readSessionDongtianStatus(s.dongtian.id);
    if (state.session !== s) return false;
    if (result.snapshot?.exists() && result.snapshot.data()?.status !== 'active') {
      sealCurrentSession('此洞天剛被 AI 確認有錯並已封印，等待洞天主人修復。');
      return false;
    }
    if (result.error || result.timedOut) {
      console.warn('[Dongtian status check]', result.error || 'timed out');
      if (!s.statusCheckWarned) {
        s.statusCheckWarned = true;
        toast('洞天狀態查詢較慢，先繼續答題；通關獎勵仍需連線確認。');
      }
    }
    return true;
  }

  function sealCurrentSession(message) {
    const s = state.session;
    if (!s) return;
    s.dongtian.status = 'suspended';
    const source = s.source;
    const overlay = ensureOverlay();
    overlay.innerHTML = `<div class="dt-sealed"><div class="dt-sealed-box"><div class="dt-sealed-icon"><i class="fa-solid fa-lock"></i></div><h2 style="color:#fecaca;margin:0 0 8px">洞天暫時封印</h2><p style="color:#a78b8b;font-size:10px;line-height:1.8">${escapeHtml(message || '此洞天題目已確認有誤，暫停開放。')}</p><button id="dt-sealed-back" class="dt-back" type="button">返回</button></div></div>`;
    document.getElementById('dt-sealed-back').onclick = () => {
      if (state.session !== s) return;
      state.session = null;
      overlay.remove();
      window.switchToPage?.(source === 'owner' ? 'page-settings' : 'page-home');
      if (source === 'owner') loadOwnDongtians();
    };
    // Recording the interrupted run must not block the sealed screen or its return button.
    void writeDongtianHistory(s, false).catch((error) => console.warn('[Dongtian sealed history]', error));
  }

  function openQuestionReport() {
    const s = state.session;
    if (!s || state.moderationBusy) return;
    const q = s.dongtian.questions[s.index];
    if (!q) return;
    removeModerationModal();
    const modal = document.createElement('div');
    modal.id = 'dt-moderation-modal';
    modal.className = 'dt-modal';
    modal.innerHTML = `<div class="dt-modal-card" data-qy-report-form><h3><i class="fa-solid fa-triangle-exclamation" style="color:#fbbf24"></i> 回報洞天題目</h3><p class="dt-modal-note">請具體說明哪裡有錯。AI 會先審核，再由第二個獨立判定複核；只有兩次都確認為實質錯誤，洞天才會被封印。</p><div class="dt-modal-question"><strong>第 ${s.index + 1} 題</strong><br>${escapeHtml(q.q)}<br><br><span style="color:#86efac">目前標示答案：${escapeHtml(q.correct)}</span></div><textarea id="dt-report-reason" data-qy-report-reason aria-label="問題描述" maxlength="1200" placeholder="例如：題目條件不足，A 與 C 都可能成立；或解析中的計算 3×4 寫成 15……"></textarea><div id="dt-report-status" role="status" aria-live="polite" class="dt-modal-note"></div><div class="dt-modal-actions"><button type="button" class="dt-modal-cancel">取消</button><button id="dt-report-submit" type="button" class="dt-modal-submit">交由 AI 審核</button></div></div>`;
    document.body.appendChild(modal);
    modal.querySelector('.dt-modal-cancel').onclick = removeModerationModal;
    modal.querySelector('#dt-report-submit').onclick = () => submitQuestionReport(modal, q, s.index);
    if (s.dongtian.teacherManaged) {
      modal.querySelector('.dt-modal-note').textContent = '請具體描述題目問題，回報將交由洞天教師查看並直接修正。';
      modal.querySelector('#dt-report-submit').textContent = '送交教師';
      if (s.dongtian.settings?.feedback === 'completion') modal.querySelector('.dt-modal-question span')?.remove();
    }
  }

  async function submitQuestionReport(modal, question, questionIndex) {
    if (state.moderationBusy || !state.session) return;
    const reason = modal.querySelector('#dt-report-reason')?.value?.trim() || '';
    if (reason.length < 4) { toast('請具體描述題目問題。'); return; }
    const submit = modal.querySelector('#dt-report-submit');
    const status = modal.querySelector('#dt-report-status');
    state.moderationBusy = true;
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> 雙重 AI 審核中…';
    globalThis.QAQuestionPresentation.setLearningStatus(status,'reviewing','第一階段檢查題目本身；若疑似有誤，會再交由第二階段獨立複核。');
    const s = state.session;
    try {
      if (s.dongtian.teacherManaged) {
        const reporter = uid(); submit.textContent = '正在送交教師…';
        const response = await authenticatedMainFetch('/api/dongtian/teacher-report', { method: 'POST', body: JSON.stringify({ id: s.dongtian.id, questionId: question.id, reason }) });
        const result = await response.json();
        if (uid() !== reporter || state.session !== s) throw new Error('登入帳號或洞天已變更');
        if (!response.ok || !result.ok) throw new Error(result.error || '回報未完成');
        globalThis.QAQuestionPresentation.setLearningStatus(status,'pending',result.duplicate ? '這題的回報已送交教師，請等候處理。' : '回報已送交教師，可繼續作答。'); submit.textContent = '已送交教師'; return;
      }
      const response = await fetch('/api/review-dongtian-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          reason,
          dongtian: { id: s.dongtian.id, name: s.dongtian.name, level: s.dongtian.level, difficulty: s.dongtian.difficulty, subject: s.dongtian.subject }
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `AI 審核失敗 (${response.status})`);

      if (!payload.confirmed) {
        globalThis.QAQuestionPresentation.setLearningStatus(status,'rejected','AI 未能確認題目有實質錯誤，因此洞天維持開放。\n'+(payload.verification?.summary || payload.review?.summary || ''));
        addDoc(collection(db, REPORT_COLLECTION), {
          dongtianId: s.dongtian.id,
          reporterUid: uid(),
          reporterName: userData()?.displayName || auth.currentUser?.displayName || '無名修士',
          questionId: question.id,
          questionIndex,
          questionSnapshot: question,
          reason,
          aiReview: payload.review || null,
          aiVerification: payload.verification || null,
          status: 'not_confirmed',
          createdAt: serverTimestamp(),
          createdAtMs: Date.now()
        }).catch(() => {});
        submit.disabled = false;
        submit.textContent = '重新送審';
        return;
      }

      globalThis.QAQuestionPresentation.setLearningStatus(status,'confirmed','雙重 AI 審核皆確認有誤，正在封印洞天並通知主人修復…');
      const reportRef = doc(collection(db, REPORT_COLLECTION));
      const dataRef = doc(db, DATA_COLLECTION, s.dongtian.id);
      const indexRef = doc(db, INDEX_COLLECTION, s.dongtian.id);
      await runTransaction(db, async (tx) => {
        const [dataSnap, indexSnap] = await Promise.all([tx.get(dataRef), tx.get(indexRef)]);
        if (!dataSnap.exists() || !indexSnap.exists()) throw new Error('洞天資料不存在');
        const live = dataSnap.data();
        if (live.status !== 'active') throw new Error('此洞天已由其他回報封印');
        const liveQuestion = live.questions?.[questionIndex];
        if (!liveQuestion || liveQuestion.id !== question.id) throw new Error('題目版本已變更，請重新進入洞天後再回報');
        const moderation = {
          status: 'suspended',
          moderationStatus: 'needs_revision',
          activeReportId: reportRef.id,
          flaggedQuestionId: question.id,
          flaggedQuestionIndex: questionIndex,
          flaggedReason: reason,
          aiReviewSummary: payload.verification?.summary || payload.review?.summary || '',
          suspendedAt: serverTimestamp(),
          suspendedAtMs: Date.now()
        };
        tx.set(reportRef, {
          dongtianId: s.dongtian.id,
          dongtianName: s.dongtian.name,
          ownerUid: live.ownerUid || '',
          reporterUid: uid(),
          reporterName: userData()?.displayName || auth.currentUser?.displayName || '無名修士',
          questionId: question.id,
          questionIndex,
          questionSnapshot: question,
          reason,
          aiReview: payload.review || null,
          aiVerification: payload.verification || null,
          status: 'confirmed',
          createdAt: serverTimestamp(),
          createdAtMs: Date.now()
        });
        tx.update(dataRef, moderation);
        tx.update(indexRef, moderation);
      });
      removeModerationModal();
      await sealCurrentSession('AI 雙重審核已確認本題有誤。整座洞天已停止開放，等待洞天主人以修改提示詞修復。');
    } catch (error) {
      console.error('[Dongtian report]', error);
      globalThis.QAQuestionPresentation.setLearningStatus(status,'error',error.message || '題目回報失敗。');
      submit.disabled = false;
      submit.textContent = '重新送審';
    } finally {
      state.moderationBusy = false;
    }
  }


  async function openOwnerQuestionManager(dongtianId) {
    if (!uid() || state.moderationBusy) return;
    if (globalThis.QATeacherDongtian?.allowed) { await globalThis.QATeacherDongtian.open(dongtianId); return; }
    const snap = await getDoc(doc(db, DATA_COLLECTION, dongtianId));
    if (!snap.exists()) throw new Error('洞天資料不存在');
    const dongtian = { id: snap.id, ...snap.data() };
    if (dongtian.ownerUid !== uid()) throw new Error('只有洞天主人可以管理題目');
    if (dongtian.status !== 'active') throw new Error('封印中的洞天請使用「修復題目」');
    removeModerationModal();
    const modal = document.createElement('div');
    modal.id = 'dt-moderation-modal';
    modal.className = 'dt-modal';
    modal.innerHTML = `<div class="dt-modal-card"><h3><i class="fa-solid fa-pen-ruler" style="color:#c4b5fd"></i> 洞天管理</h3><p class="dt-modal-note">可主動修正自己發現的錯題，但不能任意換題。請先選題，再在修改提示詞中具體指出原題哪裡錯誤、不精確、條件不足或有歧義；AI 確認問題存在後才會允許修改。</p><div style="display:grid;gap:7px;max-height:52vh;overflow:auto">${dongtian.questions.map((q, index) => `<button type="button" class="dt-modal-cancel" style="text-align:left;min-height:48px" data-owner-edit-index="${index}"><strong>${index + 1}. ${escapeHtml(q.q)}</strong><br><span style="opacity:.65">${escapeHtml(q.subject || dongtian.subject)} · ${difficultyLabel(q.difficulty)}</span></button>`).join('')}</div><div class="dt-modal-actions"><button type="button" class="dt-modal-cancel" data-close-owner-manager>關閉</button></div></div>`;
    document.body.appendChild(modal);
    modal.querySelector('[data-close-owner-manager]').onclick = removeModerationModal;
    const shareButton = document.createElement('button');
    shareButton.type = 'button';
    shareButton.className = 'dt-modal-submit';
    shareButton.dataset.dtShare = dongtian.id;
    shareButton.textContent = '分享到聊天室';
    modal.querySelector('.dt-modal-actions').appendChild(shareButton);
    shareButton.onclick = async () => {
      if (shareButton.disabled) return;
      shareButton.disabled = true;
      shareButton.textContent = '正在分享…';
      try {
        // Recheck ownership and availability online; the management snapshot may be stale.
        const live = await getDoc(doc(db, DATA_COLLECTION, dongtian.id));
        if (!live.exists()) throw new Error('洞天已刪除，無法分享');
        await playerRepository.shareDongtian({ ...live.data(), id: live.id });
        shareButton.textContent = '已分享到聊天室';
        toast('洞天已分享到全服聊天室，其他修士可點擊進入。');
      } catch (error) {
        shareButton.disabled = false;
        shareButton.textContent = '分享到聊天室';
        toast(error.message || '分享失敗，請稍後再試。');
      }
    };
    modal.querySelectorAll('[data-owner-edit-index]').forEach((button) => {
      button.onclick = () => openOwnerQuestionRevision(dongtian, Number(button.dataset.ownerEditIndex));
    });
  }

  function openOwnerQuestionRevision(dongtian, questionIndex) {
    const question = dongtian.questions?.[questionIndex];
    if (!question) return;
    removeModerationModal();
    const modal = document.createElement('div');
    modal.id = 'dt-moderation-modal';
    modal.className = 'dt-modal';
    modal.innerHTML = `<div class="dt-modal-card"><h3>主動修正第 ${questionIndex + 1} 題</h3><p class="dt-modal-note">修改提示詞必須先指出這一題具體哪裡不正確。AI 會先審核你的指控是否成立，再保持核心知識點、科目、程度與難度不變進行修正。</p><div class="dt-modal-question"><strong>${escapeHtml(question.q)}</strong><br><br><span style="color:#86efac">正解：${escapeHtml(question.correct)}</span><br><span style="color:#c4b5fd">其他選項：${(question.wrong || []).map((item) => escapeHtml(item)).join(' ／ ')}</span><br><br><span style="color:#aaa">解析：${escapeHtml(question.exp || '')}</span></div><textarea id="dt-owner-revision-hint" maxlength="1600" placeholder="例：這題把速度與速率混為一談，題幹的條件不足，導致 A 和 C 都可能成立。請補上方向條件並保持原本考速度概念。"></textarea><div id="dt-owner-revision-status" class="dt-modal-note">若 AI 無法確認你指出的是實質錯誤，修改會被拒絕。</div><div class="dt-modal-actions"><button type="button" class="dt-modal-cancel">取消</button><button id="dt-owner-revision-submit" type="button" class="dt-modal-submit">AI 審錯後修正</button></div></div>`;
    document.body.appendChild(modal);
    modal.querySelector('.dt-modal-cancel').onclick = removeModerationModal;
    modal.querySelector('#dt-owner-revision-submit').onclick = () => submitOwnerQuestionRevision(modal, dongtian, question, questionIndex);
  }

  async function submitOwnerQuestionRevision(modal, dongtian, originalQuestion, questionIndex) {
    if (state.moderationBusy) return;
    const hint = modal.querySelector('#dt-owner-revision-hint')?.value?.trim() || '';
    if (hint.length < 8) { toast('請具體指出題目錯誤或不正確之處。'); return; }
    const submit = modal.querySelector('#dt-owner-revision-submit');
    const status = modal.querySelector('#dt-owner-revision-status');
    state.moderationBusy = true;
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> 審錯＋修正中…';
    try {
      const response = await fetch('/api/revise-owned-dongtian-question', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originalQuestion, hint, dongtian: { id: dongtian.id, name: dongtian.name, level: dongtian.level, difficulty: dongtian.difficulty, subject: dongtian.subject } })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.revised) throw new Error(payload.error || `題目修改失敗 (${response.status})`);
      const dataRef = doc(db, DATA_COLLECTION, dongtian.id);
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(dataRef);
        if (!liveSnap.exists()) throw new Error('洞天資料不存在');
        const live = liveSnap.data();
        if (live.ownerUid !== uid()) throw new Error('只有洞天主人可以修改');
        if (live.status !== 'active') throw new Error('洞天狀態已改變，請重新讀取');
        const liveQuestion = live.questions?.[questionIndex];
        if (!liveQuestion || liveQuestion.id !== originalQuestion.id) throw new Error('題目版本已改變，請重新讀取');
        const questions = [...live.questions];
        questions[questionIndex] = { ...payload.revised, id: liveQuestion.id, subject: liveQuestion.subject, difficulty: liveQuestion.difficulty };
        tx.update(dataRef, { questions, revisionCount: increment(1), lastRevisedAt: serverTimestamp(), lastRevisedAtMs: Date.now() });
      });
      removeModerationModal();
      toast('題目已通過「錯誤成立＋本質不變」雙重審核並更新。');
      invalidateOwnCave(dongtian.id);
      state.listLoaded = false;
      await loadOwnDongtians();
    } catch (error) {
      status.innerHTML = `<span style="color:#fca5a5">${escapeHtml(error.message || '修改失敗')}</span><br>請重新說明題目具體錯誤，不能只要求換題或調整風格。`;
      submit.disabled = false;
      submit.textContent = '重新審錯並修正';
    } finally {
      state.moderationBusy = false;
    }
  }

  async function openDongtianRepair(dongtianId) {
    if (!uid() || state.moderationBusy) return;
    const snap = await getDoc(doc(db, DATA_COLLECTION, dongtianId));
    if (!snap.exists()) throw new Error('洞天資料不存在');
    const dongtian = { id: snap.id, ...snap.data() };
    if (dongtian.ownerUid !== uid()) throw new Error('只有洞天主人可以修復');
    if (dongtian.status !== 'suspended' || dongtian.moderationStatus !== 'needs_revision') throw new Error('此洞天目前不需要修復');
    const questionIndex = Number(dongtian.flaggedQuestionIndex);
    const question = dongtian.questions?.[questionIndex];
    if (!question) throw new Error('待修復題目不存在');

    removeModerationModal();
    const modal = document.createElement('div');
    modal.id = 'dt-moderation-modal';
    modal.className = 'dt-modal';
    modal.innerHTML = `<div class="dt-modal-card"><h3><i class="fa-solid fa-screwdriver-wrench" style="color:#fca5a5"></i> 修復封印題目</h3><p class="dt-modal-note">你不能直接自由改題。請輸入「修改提示詞」，AI 只會在原題核心知識點與學習目標不變的前提下修正題幹／選項／答案／解析；生成後還會再經第二次 AI 嚴格驗證，全部通過才重新開放洞天。</p><div class="dt-modal-question"><strong>第 ${questionIndex + 1} 題 · ${escapeHtml(question.subject || dongtian.subject)} · ${difficultyLabel(question.difficulty)}</strong><br>${escapeHtml(question.q)}<br><br><span style="color:#86efac">正解：${escapeHtml(question.correct)}</span><br><span style="color:#c4b5fd">其他選項：${(question.wrong || []).map((item) => escapeHtml(item)).join(' ／ ')}</span><br><br><span style="color:#aaa">原解析：${escapeHtml(question.exp || '')}</span></div><div class="dt-ai-review"><strong>封印原因</strong><br>${escapeHtml(questionIssueText(dongtian))}<br><span style="opacity:.75">玩家回報：${escapeHtml(dongtian.flaggedReason || '')}</span></div><textarea id="dt-revision-hint" maxlength="1600" placeholder="例：請補上缺少的條件，讓答案只能是原本要考的那個概念；數字可微調，但不要改變知識點。"></textarea><div id="dt-repair-status" class="dt-modal-note">若提示詞要求換知識點、換章節或把題目改成另一題，AI 會忽略或在驗證階段拒絕。</div><div class="dt-modal-actions"><button type="button" class="dt-modal-cancel">取消</button><button id="dt-repair-submit" type="button" class="dt-modal-submit">AI 修復並驗證</button></div></div>`;
    document.body.appendChild(modal);
    modal.querySelector('.dt-modal-cancel').onclick = removeModerationModal;
    modal.querySelector('#dt-repair-submit').onclick = () => submitDongtianRepair(modal, dongtian, question, questionIndex);
  }

  async function submitDongtianRepair(modal, dongtian, originalQuestion, questionIndex) {
    if (state.moderationBusy) return;
    const hint = modal.querySelector('#dt-revision-hint')?.value?.trim() || '';
    if (hint.length < 4) { toast('請輸入具體的修改提示詞。'); return; }
    const submit = modal.querySelector('#dt-repair-submit');
    const status = modal.querySelector('#dt-repair-status');
    state.moderationBusy = true;
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> 修復＋二次驗證中…';
    status.textContent = '第一個 AI 依提示詞修復；第二個 AI 將比較原題與修正版，檢查是否偷換知識點。';
    try {
      const response = await fetch('/api/revise-dongtian-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalQuestion,
          hint,
          issue: questionIssueText(dongtian),
          dongtian: { id: dongtian.id, name: dongtian.name, level: dongtian.level, difficulty: dongtian.difficulty, subject: dongtian.subject }
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.revised) throw new Error(payload.error || `題目修復失敗 (${response.status})`);
      const revised = payload.revised;

      status.textContent = '修正版已通過 AI 本質一致性與正確性驗證，正在重新開放洞天…';
      const dataRef = doc(db, DATA_COLLECTION, dongtian.id);
      const indexRef = doc(db, INDEX_COLLECTION, dongtian.id);
      const reportId = dongtian.activeReportId || '';
      await runTransaction(db, async (tx) => {
        const [dataSnap, indexSnap] = await Promise.all([tx.get(dataRef), tx.get(indexRef)]);
        if (!dataSnap.exists() || !indexSnap.exists()) throw new Error('洞天資料不存在');
        const live = dataSnap.data();
        if (live.ownerUid !== uid()) throw new Error('只有洞天主人可以修復');
        if (live.status !== 'suspended' || live.activeReportId !== reportId) throw new Error('洞天封印狀態已改變，請重新讀取');
        const liveQuestion = live.questions?.[questionIndex];
        if (!liveQuestion || liveQuestion.id !== originalQuestion.id) throw new Error('題目版本已改變，請重新讀取');
        const questions = [...live.questions];
        questions[questionIndex] = { ...revised, id: liveQuestion.id, difficulty: liveQuestion.difficulty, subject: liveQuestion.subject };
        const cleared = {
          status: 'active',
          moderationStatus: 'clear',
          activeReportId: null,
          flaggedQuestionId: null,
          flaggedQuestionIndex: null,
          flaggedReason: null,
          aiReviewSummary: null,
          lastRevisedAt: serverTimestamp(),
          lastRevisedAtMs: Date.now(),
          revisionCount: increment(1)
        };
        tx.update(dataRef, { ...cleared, questions });
        tx.update(indexRef, cleared);
        if (reportId) {
          tx.set(doc(db, REPORT_COLLECTION, reportId), {
            status: 'resolved',
            resolvedAt: serverTimestamp(),
            resolvedAtMs: Date.now(),
            resolutionHint: hint,
            revisedQuestion: questions[questionIndex],
            validation: payload.validation || null,
            resolvedByUid: uid()
          }, { merge: true });
        }
      });
      removeModerationModal();
      toast('題目修復通過嚴格驗證，洞天已重新開放。');
      invalidateOwnCave(dongtian.id);
      const cached = dongtianCache.getOwnedList(uid());
      if (cached) dongtianCache.setOwnedList(uid(), cached.map(item => item.id === dongtian.id ? { ...item, status: 'active', moderationStatus: 'resolved' } : item));
      state.listLoaded = false;
      await loadOwnDongtians();
    } catch (error) {
      console.error('[Dongtian repair]', error);
      status.innerHTML = `<span style="color:#fca5a5">${escapeHtml(error.message || '修復失敗')}</span><br>洞天仍維持封印；請調整修改提示詞後再試。`;
      submit.disabled = false;
      submit.textContent = '重新修復並驗證';
    } finally {
      state.moderationBusy = false;
    }
  }

  function rewardTier(accuracy) {
    if (accuracy >= 0.9) return '上品洞天機緣';
    if (accuracy >= 0.75) return '中品洞天機緣';
    if (accuracy >= 0.6) return '下品洞天機緣';
    return '微光洞天機緣';
  }

  async function finishDongtian() {
    const s = state.session;
    if (!s || s.settling) return;
    s.settling = true;
    const correct = s.answers.filter((a) => a.isCorrect).length;
    const total = s.dongtian.questions.length;
    const accuracy = total ? correct / total : 0;
    const tier = rewardTier(accuracy);

    // Show an actionable settlement screen immediately rather than leaving the
    // last answered question visible while the transaction waits on Firestore.
    const overlay = ensureOverlay();
    const settlementBack = `<button id="dt-settle-back" class="dt-back" type="button">返回設定／宗門</button>`;
    const bindSettlementBack = () => {
      overlay.querySelector('#dt-settle-back').onclick = async () => {
        if (state.session !== s) return;
        const message='結算可能仍在進行。離開後可重新登入查看獎勵，確定返回？';
        const confirmed=window.QADialogs?.confirmAction?await window.QADialogs.confirmAction(message,{title:'確認返回',confirmLabel:'返回',isCurrent:()=>state.session===s}):window.confirm(message);
        if(!confirmed||state.session!==s)return;
        closeAfterSession();
      };
    };
    overlay.innerHTML = `<div class="dt-result"><div class="dt-result-seal"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i></div><h2>洞天通關 · 正在結算</h2><p role="status">已完成 ${total} 題，正在確認通關紀錄與首次獎勵。連線較慢時可稍候，或返回後再查看獎勵。</p><div class="dt-result-grid">${globalThis.QAQuestionPresentation.metricMarkup('答對',globalThis.QAQuestionPresentation.scoreText(correct,total))}${globalThis.QAQuestionPresentation.metricMarkup('正確率',globalThis.QAQuestionPresentation.accuracyText(correct,total))}<div><span>狀態</span><b>確認中</b>${globalThis.QARewardPresentation.renderStatus('settling')}</div></div>${settlementBack}</div>`;
    bindSettlementBack();

    const firstCompletionReward = firstCompletionSpiritStones(correct);
    const firstCompletionCultivationReward = firstCompletionCultivation(correct);
    let firstCompletion;
    try {
      // Transaction revalidates the cave's active status and prevents duplicate rewards.
      firstCompletion = await completeProgress(s, correct, total, tier);
    } catch (error) {
      console.warn('[Dongtian completion]', error);
      if (state.session !== s) return;
      s.settling = false;
      overlay.innerHTML = `<div class="dt-result"><div class="dt-result-seal"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></div><h2>洞天結算尚未完成</h2>${globalThis.QARewardPresentation.renderStatus('unconfirmed')}<p role="status">尚未確認這次通關獎勵。請檢查網路後重試；重複嘗試不會再次領取已入帳的首次獎勵。</p><button id="dt-retry-settlement" class="dt-back" type="button">重新確認結算</button> ${settlementBack}</div>`;
      overlay.querySelector('#dt-retry-settlement').onclick = () => { if (state.session === s) void finishDongtian(); };
      bindSettlementBack();
      return;
    }

    // Exam history is secondary; it must never hold up an already committed reward.
    void writeDongtianHistory(s, true, correct, total, tier)
      .catch((error) => console.warn('[Dongtian completion history]', error));
    if (state.session !== s) return;
    const soulCultivationAdded = Math.max(0, Number(s.soulCultivationAdded) || 0);
    const reward = s.settlementReward || {};
    const totalCultivation = Number(reward.cultivationAdded) || 0;
    const rewardLabel = firstCompletion ? '首次完成獎勵' : reward.newCorrect > 0 ? '訂正補領獎勵' : '本次重遊';
    const presentation=globalThis.QARewardPresentation;
    const settlementReward=s.settlementReward==null?null:{gold:Number(reward.goldAdded)||0,cultivation:totalCultivation};
    const rewardCards=presentation.renderSettlement(settlementReward,{title:rewardLabel,emptyText:rewardLabel+' · 本次無額外獎勵。'});
    const bonusNotes=[Number(reward.realmGoldAdded)>0?'含境界靈石加成 +'+Number(reward.realmGoldAdded).toLocaleString('zh-TW'):'',
      soulCultivationAdded?'含元嬰修為 +'+soulCultivationAdded.toLocaleString('zh-TW'):''].filter(Boolean);
    const ownerCards=reward.ownerRewarded?presentation.renderList({gold:OWNER_GOLD_REWARD,cultivation:OWNER_CULTIVATION_REWARD},{variant:'small'}):'';
    overlay.innerHTML = `<div class="dt-result"><div class="dt-result-seal">天</div><h2>${escapeHtml(s.dongtian.name)} · 通關</h2><p>首次完成與首次答對分開計算；重遊訂正只補領尚未取得的獎勵。</p><div class="dt-result-grid">${globalThis.QAQuestionPresentation.metricMarkup('答對',globalThis.QAQuestionPresentation.scoreText(correct,total))}${globalThis.QAQuestionPresentation.metricMarkup('正確率',globalThis.QAQuestionPresentation.accuracyText(correct,total))}<div><span>新增掌握</span><b>${Number(reward.newCorrect) || 0} 題</b></div></div><div class="dt-reward">${rewardCards}${bonusNotes.length?'<p>'+escapeHtml(bonusNotes.join(' · '))+'</p>':''}<p>已領取的題目不重複發獎。</p>${ownerCards?'<div class="dt-owner-settlement">洞天主人已獲得 '+ownerCards+'</div>':''}</div><button id="dt-back" class="dt-back" type="button">返回</button></div>`;
    if (s.dongtian.teacherManaged) {
      const verdict = document.createElement('p');
      verdict.textContent = `及格標準 ${s.dongtian.settings?.passPercent ?? 60}% · ${accuracy * 100 >= (s.dongtian.settings?.passPercent ?? 60) ? '已達標' : '尚未達標'}`;
      overlay.querySelector('.dt-result h2').after(verdict);
      if (s.dongtian.settings?.feedback === 'completion') {
        const review = document.createElement('details');
        review.style.cssText = 'max-height:40vh;overflow:auto;text-align:left;padding:12px';
        review.innerHTML = '<summary>查看本次答案與解析</summary>' + s.answers.map((a, i) => `<article style="padding:10px;border-bottom:1px solid #8d76954d">${globalThis.QAQuestionPresentation.verdictMarkup(a.isCorrect?'correct':'wrong','第 '+(i+1)+' 題 · '+(a.isCorrect?'答對':'答錯'))}<div data-qy-stem>${globalThis.QAQuestionPresentation.stemMarkup(a.q,window.quizMathRichText||escapeHtml)}</div><div>你的答案：${globalThis.QAQuestionPresentation.stemMarkup(a.options[a.userIdx],window.quizMathRichText||escapeHtml)}</div><div>正確答案：${globalThis.QAQuestionPresentation.stemMarkup(a.options[a.correctIdx],window.quizMathRichText||escapeHtml)}</div>${globalThis.QAQuestionPresentation.explanationMarkup(a.exp,window.quizMathRichText||escapeHtml)}</article>`).join('');
        overlay.querySelector('.dt-result').appendChild(review);
        void window.quizMathTypeset?.(review);
      }
    }
    document.getElementById('dt-back').onclick = closeAfterSession;
    const receiptUid=uid();
    if(s.settlementReward!=null){
      const host=overlay.querySelector('.dt-reward');
      host?.setAttribute('data-realm-confirmed-settlement','');
      presentation.attachGuidance?.(host,{uid:receiptUid,receiptId:'dongtian:'+s.runId,isCurrent:()=>uid()===receiptUid&&state.session===s,
        beforeNavigate:()=>{closeAfterSession();return true;}});
    }
    if(reward.applied===true) presentation.animateInline(overlay.querySelector('[data-trial-reward-list]'),{
      uid:receiptUid,receiptId:'dongtian:'+s.runId,reward:settlementReward,
      isCurrent:()=>uid()===receiptUid&&state.session===s
    });
  }

  async function completeProgress(s, correct, total, tier) {
    const answers = s.answers.map((answer) => ({
      id: String(answer.id || ''),
      selected: String(answer.options?.[answer.userIdx] ?? '')
    }));
    const result = await rewardRepository.claimDongtian({
      dongtianId: s.dongtian.id,
      runId: s.runId,
      answers
    });
    const first = result?.firstCompletion === true;
    const cultivationReward = firstCompletionCultivation(correct);
    const soulCultivationAdded = Math.max(0, Number(result?.soulCultivationAdded) || 0);
    const spiritAdded = Math.max(0, Number(result?.spiritAdded) || 0);
    const goldAdded = Math.max(0, Number(result?.goldAdded) || 0);
    const cultivationAdded = Math.max(0, Number(result?.cultivationAdded) || 0);
    s.settlementReward = result;
    s.spiritAdded = spiritAdded;
    s.soulCultivationAdded = soulCultivationAdded;

    if (result?.applied === true) {
      const data = userData();
      if (data) {
        data.stats = data.stats || {};
        data.stats.gold = Math.max(0, Number(data.stats.gold) || 0) + goldAdded;
        data.stats.totalScore = Math.max(0, Number(data.stats.totalScore) || 0) + cultivationAdded;
      }
      window.updateUIStats?.();
      window.refreshCultivationRealmUI?.();
      window.dispatchEvent(new CustomEvent('xiuxian:stats-updated', {
        detail: { source:first ? 'dongtian-first-completion' : 'dongtian-repeat-completion',
          goldAdded, cultivationAdded, soulCultivationAdded, spiritAdded, correct, questionCount:total,
          baseCultivation:Math.max(0,cultivationAdded-soulCultivationAdded) }
      }));
    }
    return first;
  }

  async function writeDongtianHistory(s, completed, correct = null, total = null, tier = '') {
    if (s.logged || !s.answers.length) return;
    s.logged = true;
    const c = correct ?? s.answers.filter((a) => a.isCorrect).length;
    const t = total ?? s.answers.length;
    await playerRepository.addExamLog({
      uid: uid(), email: auth.currentUser?.email || '',
      mode: 'dongtian', topic: '洞天',
      dongtianId: s.dongtian.id, dongtianName: s.dongtian.name,
      dongtianRunId: s.runId, dongtianCompleted: completed,
      dongtianSubject: s.dongtian.subject, dongtianLevel: s.dongtian.level,
      dongtianDifficulty: s.dongtian.difficulty,
      dongtianAnswers: s.answers,
      question: `洞天「${s.dongtian.name}」 · ${c}/${t}`,
      isCorrect: completed ? c === t : false,
      correctCount: c, totalCount: t,
      rewardTier: tier || rewardTier(t ? c / t : 0),
      timestamp: serverTimestamp(), startedAtMs: s.startedAt,
      explanation: completed ? '洞天完整通關紀錄' : '洞天中途退出紀錄'
    });
  }

  async function exitDongtian() {
    const s = state.session;
    if (!s) return;
    if(s.answers.length){
      const message='確定退出洞天？本次剩餘題目將不再繼續。';
      const confirmed=window.QADialogs?.confirmAction?await window.QADialogs.confirmAction(message,{kind:'danger',title:'退出洞天',confirmLabel:'確認退出',isCurrent:()=>state.session===s}):window.confirm(message);
      if(!confirmed||state.session!==s)return;
    }
    void writeDongtianHistory(s, false)
      .catch((error) => console.warn('[Dongtian exit history]', error));
    closeAfterSession();
  }

  function closeAfterSession() {
    const source = state.session?.source;
    state.session = null;
    const overlay = document.getElementById('dongtian-overlay');
    const finishTransition = window.beginSceneTransition?.(overlay, document.querySelector('.active-page'), 'cloud', 'dongtian-close');
    overlay?.remove();
    finishTransition?.();
    if (source === 'owner') {
      window.switchToPage?.('page-settings');
      const card = document.getElementById('dongtian-card');
      const body = document.getElementById('dongtian-body');
      if (card && body) setCardCollapsed(card, body, false);
      loadOwnDongtians();
    } else {
      window.switchToPage?.('page-home');
    }
  }

  function installQuizEncounterHook() {
    if (window.QA_TACTICAL_BATTLE_ENABLED) return;
    if (state.originalStartQuizFlow || typeof window.startQuizFlow !== 'function') return;
    state.originalStartQuizFlow = window.startQuizFlow;
    window.startQuizFlow = async function (...args) {
      // 問道助手延伸練習屬於玩家主動指定的知識點，不插入隨機洞天遭遇。
      if (!args[1]?.skipEncounter && !window.isOpportunityActive?.() && !window.isExtendedPracticeActive?.() && !state.session && !state.encounterBusy) {
        const intercepted = await maybeEncounterBeforeQuiz();
        if (intercepted) return;
      }
      return state.originalStartQuizFlow.apply(this, args);
    };
  }

  // 法寶通用引擎只取得當前題目的安全索引，不接觸洞天其他流程。
  window.getDongtianArtifactQuestionContext = function () {
    const s = state.session;
    const question = s?.dongtian?.questions?.[s.index];
    if (!s || !question || !Array.isArray(s.currentOptions)) return null;
    const correctIndex = s.currentOptions.findIndex((item) => item?.correct);
    if (correctIndex < 0) return null;
    return {
      context: 'dongtian',
      key: `dongtian:${s.runId}:${s.index}:${question.id}`,
      correctIndex,
      answered: !!s.answered,
      buttonsSelector: '#dongtian-overlay [data-dt-answer]',
      containerSelector: '#dt-options'
    };
  };

  window.renderDongtianHistoryLog = function (log, time) {
    if (log?.mode !== 'dongtian') return null;
    const answers = Array.isArray(log.dongtianAnswers) ? log.dongtianAnswers : [];
    const li = document.createElement('li');
    li.className = 'dt-history history-quiz-entry';
    const correct = Number(log.correctCount ?? answers.filter(a => a.isCorrect).length) || 0;
    const total = Number(log.totalCount ?? answers.length) || answers.length;
    const rich = window.quizMathRichText || window.formatQuizRichText || escapeHtml;
    const itemHtml = (answer, index) => `<article class="dt-history-q history-quiz-group-question">
      <h5 class="history-quiz-question">${index + 1}. ${rich(answer.q || '')}</h5>
      <div class="history-quiz-outcome ${answer.isCorrect ? 'is-correct' : 'is-wrong'}">
        ${answer.isCorrect ? '答對' : '答錯'} · ${escapeHtml(answer.subject || '')}</div>
      <div class="history-quiz-options">${(Array.isArray(answer.options) ? answer.options : []).map((option, idx) => {
        const right = idx === answer.correctIdx, chosen = idx === answer.userIdx;
        return `<div class="history-quiz-option${right ? ' is-correct' : ''}${chosen && !right ? ' is-wrong' : ''}">
          <span class="history-quiz-letter">${String.fromCharCode(65 + idx)}</span>
          <div class="history-quiz-option-text quiz-rich-option">${rich(option)}</div>
          ${right ? '<span class="history-quiz-label">正確答案</span>' :
            chosen ? '<span class="history-quiz-label">你的答案</span>' : ''}
        </div>`;
      }).join('')}</div>
      <section class="history-quiz-explanation"><h4>題目解析</h4>
        <div class="history-quiz-rich">${rich(answer.exp || '無解析')}</div></section></article>`;
    li.innerHTML = `<div class="history-quiz-topline">
      <time>${escapeHtml(time)}</time><span class="history-quiz-outcome">洞天紀錄</span></div>
      <div class="history-quiz-question">${escapeHtml(log.dongtianName || '無名洞天')}</div>
      <div class="history-quiz-caption">${escapeHtml(log.dongtianLevel || '')} · ${escapeHtml(log.dongtianSubject || '')}
        · ${difficultyLabel(log.dongtianDifficulty)} · ${log.dongtianCompleted ? '完整通關' : '中途退出'}
        · 答對 ${correct}/${total}</div>
      <button type="button" class="history-quiz-expand" aria-expanded="false" aria-label="展開洞天題目與解析">
        查看整座洞天的答題紀錄 <span aria-hidden="true">⌄</span></button>
      <div class="history-quiz-details" hidden><div class="dt-history-questions">
        ${answers.map(itemHtml).join('')}</div></div>`;
    li.querySelector('.history-quiz-expand')?.addEventListener('click', () => {
      const details = li.querySelector('.history-quiz-details');
      if (!details) return;
      const expanded = window.QAQuizHistoryView?.toggle(li) ??
        (details.hidden = !details.hidden, !details.hidden);
      if (expanded) void window.quizMathTypeset?.(details);
    });
    return li;
  };

  window.openDongtianPanel = function () {
    mount();
    window.switchToPage?.('page-settings');
    const card = document.getElementById('dongtian-card');
    const body = document.getElementById('dongtian-body');
    if (card && body) {
      setCardCollapsed(card, body, false);
      card.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      loadOwnDongtians();
    }
  };

  let openingSharedDongtian = false;
  window.openSharedDongtian = async function (id) {
    if (openingSharedDongtian) return;
    if (!uid()) { toast('請先登入再進入洞天。'); return; }
    if (state.session) { toast('請先完成或退出目前的洞天。'); return; }
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(String(id || ''))) { toast('洞天分享資料無效。'); return; }
    openingSharedDongtian = true;
    const viewer = uid();
    try {
      const cave = await dongtianRepository.getData(id);
      if (uid() !== viewer) throw new Error('登入狀態已改變，請重新進入');
      if (!cave) throw new Error('此洞天已刪除，無法進入');
      if (cave.status !== 'active' || cave.tutorialOnly) throw new Error('此洞天尚未開放或已封印');
      if (!Array.isArray(cave.questions) || !cave.questions.length) throw new Error('洞天題目尚未準備完成');
      await enterDongtian(cave, { source: cave.ownerUid === viewer ? 'owner' : 'chat', encountered: cave.ownerUid !== viewer });
    } catch (error) { toast(error.message || '洞天尚未準備完成。'); }
    finally { openingSharedDongtian = false; }
  };

  function boot() {
    ensureStyle();
    mount();
    installQuizEncounterHook();
    setTimeout(installQuizEncounterHook, 600);
    window.addEventListener('xiuxian:user-ready', () => { mount(); installQuizEncounterHook(); });
    window.addEventListener('teacher-dongtian:changed', event => { invalidateOwnCave(event.detail?.id); state.listLoaded = false; });
    // Browser focus does not refresh the Firestore list. Only the refresh button does.
    new MutationObserver(() => { if (!state.mounted) mount(); }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
  })();
})();
