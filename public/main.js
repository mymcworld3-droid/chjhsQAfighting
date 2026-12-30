// 核心登入模組必須優先且獨立載入。
// Google 登入本身不被附加模組阻斷；登入後的遊戲則必須等所有修仙模組載入成功才開始。
import './main-legacy.js?v=20261230-five-question-scope-v2';
import './cultivation/spirit-stone-ui.js?v=20261125-stone-reward-icon-v2';
import './cultivation/dongtian-entry.js';
// Presentation only: the existing route handlers retain ownership.
void import('./cultivation/shared-navigation.js').catch(error=>console.warn('[Shared navigation]',error));
void import('./cultivation/shared-controls.js?v=20261125-u08-controls-v1').catch(error=>console.warn('[Shared controls]',error));
void import('./cultivation/shared-dialogs.js?v=20261212-v3-dialog-owners').catch(error=>console.warn('[Shared dialogs]',error));
void import('./cultivation/shared-feedback.js?v=20261125-u10-feedback-v1').catch(error=>console.warn('[Shared feedback]',error));
// Auth-only: administrators can observe/resume migration even during maintenance.
void import('./cultivation/admin-d1-migration.js').catch(error => console.warn('[Admin D1 migration]', error));
// Rendering is assessed during the login/loading screen, before scenery loads.
void import('./cultivation/training-render-guard.js').catch(error => {
  console.warn('[Training renderer] startup assessment unavailable', error);
});
// Analytics is optional: a tracking failure must never prevent core login.
void import('./cultivation/player-analytics-client.js?v=20261016-events1').catch(error => {
  console.warn('[Player Analytics] optional tracking module unavailable', error);
});
void import('./cultivation/launch-celebration.js?v=20261215-first-frame-v1').catch(error => console.warn('[Launch celebration]', error));
void import('./cultivation/game-issue-report.js').catch(error => console.warn('[Game issue report]', error));
void import('./cultivation/quiz-scope-exclusion.js?v=20261228-scope-route-v1').catch(error => console.warn('[Quiz scope exclusion]', error));
void import('./cultivation/classroom.js').catch(error => {
  console.warn('[Classrooms]', error);
  const panel = document.getElementById('section-classes');
  if (panel) panel.textContent = '班級功能載入失敗，請重新整理後再試。';
});
void import('./cultivation/teacher-dongtian.js').catch(error => console.warn('[Teacher Dongtian]', error));
// Repository 註冊屬於附加能力；即使載入失敗也不能阻斷 Google 登入核心。
void import('./cultivation/data/index.js').catch((error) => {
  console.error('[Data repositories] failed to initialize repository registry', error);
});

// 帳號刪除是登入核心旁的獨立增強；載入失敗也不能阻斷 Google 登入。
void import('./account-delete.js?v=20261209-analytics-privacy-v1').catch((error) => {
  console.error('[Account Delete] failed to load account deletion controls', error);
});

window.QA_TACTICAL_BATTLE_ENABLED = true;
window.QA_WEAPON_SYSTEM_ENABLED = false;
window.QA_MANUAL_TRAINING_ONLY = true;
// Temporarily hide cooperative dungeons without removing their code or saved rooms.
window.QA_COOP_DUNGEON_ENABLED = false;
// Fail closed until the authenticated server confirms public fair or pilot access.
window.QA_SPARRING_PUBLIC_ENABLED = false;
// Player trading is suspended; retain listings and code for a future reopening.
window.QA_PLAYER_MARKET_ENABLED = false;
// Retired cultivation and equipment systems must not activate.
window.QA_LEGACY_CULTIVATION_DISABLED = true;
const XIUXIAN_FEATURE_MODULES = [
  './cultivation/realm-icons.js',
  './cultivation/realm-icon-motion.js',
  './cultivation/cultivation-theme.js',
  './cultivation/daily-meditation.js',
  './cultivation/identity-system.js',
  './cultivation/math-guard.js',
  './cultivation/quiz-math.js',
  './cultivation/question-visual-ui.js',
  './cultivation/quiz-history-view.js',
  './cultivation/cultivation-rules.js',
  './cultivation/xiuxian-live-sync.js',
  './cultivation/five-immortals.js',
  './cultivation/cultivation-progression-v2.js',
  './cultivation/training-access.js',
  './cultivation/cultivation-inventory.js',
  './cultivation/cultivation-combat-stats.js',
  './cultivation/material-catalog-sync.js',
  './cultivation/combat-power.js',
  './cultivation/player-profile.js',
  './cultivation/friend-requests.js',
  './cultivation/material-system.js',
  './cultivation/startup-resource-preloader.js',
  './cultivation/market-fluid-layout.js',
  './cultivation/content-capacity-layout.js',
  './cultivation/battle-v3-stability-ui.js',
  './cultivation/battle-mode-v2.js',
  './cultivation/tactical-combat.js',
  './cultivation/gameplay-page.js',
  ...(window.QA_SPARRING_PUBLIC_ENABLED === true ? ['./cultivation/sparring-lobby.js'] : []),
  './cultivation/weapon-dungeons-page.js',
  ...(window.QA_COOP_DUNGEON_ENABLED ? ['./cultivation/dungeon-lobby.js'] : []),
  './cultivation/manual-training-page.js',
  './cultivation/home-wireframe.js',
  './cultivation/realm-breakthrough-feedback.js',
  './cultivation/cultivation-rank-sync.js',
  './cultivation/curriculum-scope.js',
  './cultivation/dongfu-settings-collapsible.js',
  './cultivation/ability-insights-ui.js',
  './cultivation/enlightenment-trial-ui.js',
  './cultivation/scope-fullscreen.js',
  './cultivation/curriculum-pages.js',
  './cultivation/quest-system.js',
  './cultivation/player-growth-feedback.js',
  './cultivation/dongtian.js',
  './cultivation/opportunity-dongtian.js',
  './cultivation/story/story-engine.js',
  './cultivation/admin-self-transfer.js',
  './cultivation/admin-account-manager.js',
  './cultivation/admin-player-analytics.js',
  './cultivation/admin-artifact-manager.js',
  './cultivation/admin-artifact-effect-bounds.js',
  './cultivation/admin-artifact-delete.js',
  './cultivation/admin-material-manager.js',
  './cultivation/admin-item-image-manager.js',
  './cultivation/admin-panel-collapsible.js',
  './cultivation/admin-realm-sorting.js',
  './cultivation/admin-single-row-layout.js'
];

let xiuxianFeatureLoadStarted = false;
let xiuxianReadyTimer = null;
let resolveXiuxianFeatureGate;
const xiuxianFeatureGate = new Promise((resolve) => { resolveXiuxianFeatureGate = resolve; });
const XIUXIAN_FEATURE_BUILD = '20261215-d1-social-v1';
const BATTLE_FEATURE_BUILD = '20261022-ocean-balance1';

// Optional and fail-closed: never delay login or the other feature modules.
let sparringPilotController=null,sparringPilotOwner='',sparringPilotEpoch=0,sparringPilotRequest=null;
async function loadSparringPilotSafely({open=false}={}){
  const epoch=++sparringPilotEpoch;
  sparringPilotRequest?.abort();
  const request=new AbortController();sparringPilotRequest=request;
  const timeout=setTimeout(()=>request.abort(),open?12000:5000);
  const notify=message=>{if(open&&epoch===sparringPilotEpoch)window.showToast?.(message);};
  try{
    const client=await import('./cultivation/sparring-room-client.js?v=20261202-shared-quiz-v1');
    const owner=client.currentSparringUid();
    if(epoch!==sparringPilotEpoch||request.signal.aborted)return;
    if(owner!==sparringPilotOwner){sparringPilotController?.destroy();sparringPilotController=null;window.QA_SPARRING_PUBLIC_ENABLED=false;sparringPilotOwner=owner;}
    if(!owner){notify('請先登入，再進入玩家切磋。');return;}
    const capability=await client.sparringCapabilities(request.signal);
    if(epoch!==sparringPilotEpoch||request.signal.aborted||client.currentSparringUid()!==owner)return;
    if(!capability){sparringPilotController?.destroy();sparringPilotController=null;window.QA_SPARRING_PUBLIC_ENABLED=false;notify('玩家切磋目前未開放，或伺服器尚未更新。請確認後再試。');return;}
    if(!sparringPilotController){
      const [ui,popup]=await Promise.all([import('./cultivation/sparring-lobby.js?v=20261210-scope-share-room'),import('./cultivation/sparring-invite-popup.js?v=20261202-shared-quiz-v1')]);
      if(epoch!==sparringPilotEpoch||request.signal.aborted||client.currentSparringUid()!==owner)return;
      sparringPilotController=ui.mountSparringPreview(document,{roomService:client.requestRoom,subscribeRoom:client.subscribeRoom,currentUid:client.currentSparringUid,openBattle:input=>window.openTacticalCombat?.('sparring-preview',input),pilot:capability.pilot,fairOnly:capability.fairOnly,invitePopup:(doc,options)=>popup.mountInvitePopup(doc,{...options,...(capability.websocket?{subscribeChanges:client.subscribeInviteChanges}:{})})});
      window.QA_SPARRING_PUBLIC_ENABLED=!!sparringPilotController;
    }
    if(open){if(sparringPilotController)sparringPilotController.open();else notify('切磋介面暫時無法開啟，請重新整理。');}
  }catch(_){if(epoch===sparringPilotEpoch){sparringPilotController?.destroy();sparringPilotController=null;window.QA_SPARRING_PUBLIC_ENABLED=false;notify('玩家切磋連線失敗，請稍後重試。');}}
  finally{
    clearTimeout(timeout);
    if(epoch===sparringPilotEpoch&&request.signal.aborted){sparringPilotController?.destroy();sparringPilotController=null;window.QA_SPARRING_PUBLIC_ENABLED=false;}
    if(sparringPilotRequest===request)sparringPilotRequest=null;
  }
}
window.addEventListener('xiuxian:user-data-ready',()=>{if(window.__xiuxianFeaturesReady)void loadSparringPilotSafely();});
window.addEventListener('xiuxian:sparring-auth-changed',()=>{if(window.__xiuxianFeaturesReady)void loadSparringPilotSafely();});
// Static launcher stays visible even when authentication/capability is slow or fails.
// Click retries authorization; never open a connected lobby without server permission.
document.addEventListener('click',event=>{if(event.target.closest?.('#gameplay-sparring-entry[data-sp-launcher]'))void loadSparringPilotSafely({open:true});});
window.addEventListener('xiuxian:page-switched',event=>{if(event.detail?.pageId==='page-gameplay'&&!sparringPilotController&&!sparringPilotRequest)void loadSparringPilotSafely();});

// 交易市集僅為可選功能，載入失敗不可阻止玩家登入或進入遊戲。
let xiuxianMarketLoad = null;
function loadPlayerMarketSafely() {
  if (window.QA_PLAYER_MARKET_ENABLED !== true) return Promise.resolve(false);
  if (!xiuxianMarketLoad) {
    xiuxianMarketLoad = import('./cultivation/player-marketplace.js?v=20261125-stone-price-art-v1')
      .catch((error) => {
        console.error('[Xiuxian] Optional player marketplace failed:', error);
        window.__xiuxianMarketplaceLoadError = true;
        const status = document.getElementById('pm-market-load-state');
        if (status) status.textContent = '交易市集目前無法載入，請重新整理遊戲後再試。';
        // 保留重新嘗試的入口，但不可將市集故障加入遊戲啟動失敗清單。
        xiuxianMarketLoad = null;
        return false;
      });
  }
  return xiuxianMarketLoad;
}
const queueMarketOpen = (view = 'all') => {
  if (window.QA_PLAYER_MARKET_ENABLED !== true) return false;
  // 即使市集模組尚在載入，也先切進坊市並顯示市集容器，
  // 避免玩家按下入口後看起來毫無反應。
  window.switchToPage?.('page-store');
  const page = document.getElementById('page-store');
  const panel = document.getElementById('player-market');
  const tabs = page?.querySelector('.store-tab')?.parentElement;
  const grid = document.getElementById('store-grid');
  page?.classList.add('pm-market-active');
  panel?.classList.remove('hidden');
  panel?.style.setProperty('display','block','important');
  tabs?.style.setProperty('display','none','important');
  grid?.style.setProperty('display','none','important');
  const status = document.getElementById('pm-market-load-state');
  if (status) status.textContent = '正在載入交易市集…';
  void loadPlayerMarketSafely().then((loaded) => {
    if (loaded !== false && window.openPlayerMarketplace !== queueMarketOpen) {
      window.openPlayerMarketplace?.(view);
    } else if (loaded !== false) {
      const status = document.getElementById('pm-market-load-state');
      if (status) status.textContent = '交易市集正在準備中，請稍後再按一次。';
    }
  });
};
window.openPlayerMarketplace = queueMarketOpen;

window.__xiuxianFeaturesReady = false;
window.waitForXiuxianFeatures = () => xiuxianFeatureGate;

async function loadXiuxianFeaturesSafely() {
  const failures = [];
  const total = XIUXIAN_FEATURE_MODULES.length;

  for (let index = 0; index < total; index += 1) {
    const modulePath = XIUXIAN_FEATURE_MODULES[index];
    window.dispatchEvent(new CustomEvent('xiuxian:feature-load-progress', {
      detail: { loaded: index, total, modulePath }
    }));
    try {
      let loadedModule;
      if (
        modulePath === './cultivation/battle-v3-stability-ui.js' ||
        modulePath === './cultivation/battle-mode-v2.js'
      ) {
        loadedModule = await import(`${modulePath}?v=${BATTLE_FEATURE_BUILD}`);
      } else if (modulePath === './cultivation/player-profile.js') {
        loadedModule = await import(`${modulePath}?v=20261215-d1-social-v1`);
      } else if (modulePath === './cultivation/friend-requests.js') {
        loadedModule = await import(`${modulePath}?v=20261202-d1-realtime-v1`);
      } else if (modulePath === './cultivation/tactical-combat.js') {
        loadedModule = await import(`${modulePath}?v=20261230-home-trial-v1`);
      } else if (modulePath === './cultivation/story/story-engine.js') {
        loadedModule = await import(`${modulePath}?v=20261230-home-trial-v1`);
      } else if (modulePath === './cultivation/daily-meditation.js') {
        loadedModule = await import(`${modulePath}?v=20261215-d1-social-v1`);
      } else if (modulePath === './cultivation/five-immortals.js') {
        loadedModule = await import(`${modulePath}?v=20261228-rank-only-v1`);
      } else if (modulePath === './cultivation/home-wireframe.js') {
        loadedModule = await import(`${modulePath}?v=20261215-first-frame-v1`);
      } else if (modulePath === './cultivation/weapon-dungeons-page.js') {
        loadedModule = await import(`${modulePath}?v=20261230-home-trial-v1`);
      } else if (modulePath === './cultivation/scope-fullscreen.js' || modulePath === './cultivation/dongfu-settings-collapsible.js') {
        loadedModule = await import(`${modulePath}?v=20261211-profile-autosave-v1`);
      } else if (modulePath === './cultivation/manual-training-page.js') {
        loadedModule = await import(`${modulePath}?v=20261215-context-assets-v2`);
      } else {
        loadedModule = await import(`${modulePath}?v=${XIUXIAN_FEATURE_BUILD}`);
      }
      if (window.QA_SPARRING_PUBLIC_ENABLED === true && modulePath === './cultivation/sparring-lobby.js') {
        const roomService = await import('./cultivation/sparring-room-client.js');
        loadedModule.mountSparringPreview(document, { roomService: roomService.requestRoom, subscribeRoom: roomService.subscribeRoom, currentUid: roomService.currentSparringUid, openBattle: input => window.openTacticalCombat?.('sparring-preview',input) });
      }
      if (loadedModule?.featureReady && typeof loadedModule.featureReady.then === 'function') {
        await loadedModule.featureReady;
      }
    } catch (error) {
      failures.push(modulePath);
      console.error(`[Xiuxian] Failed to load optional module: ${modulePath}`, error);
    }
    window.dispatchEvent(new CustomEvent('xiuxian:feature-load-progress', {
      detail: { loaded: index + 1, total, modulePath }
    }));
  }

  if (failures.length) {
    window.__xiuxianFeatureLoadError = failures.slice();
    const result = { ok: false, total, failures: failures.slice() };
    resolveXiuxianFeatureGate(result);
    window.dispatchEvent(new CustomEvent('xiuxian:features-failed', { detail: result }));
    return;
  }

  window.__xiuxianFeaturesReady = true;
  const result = { ok: true, total, failures: [] };
  window.dispatchEvent(new CustomEvent('xiuxian:features-ready', { detail: result }));
  // user-ready 僅在所有功能模組都已註冊監聽器後才派發。
  window.dispatchEvent(new CustomEvent('xiuxian:user-ready'));
  // Friend chat is optional: a slow BD connection must never block login,
  // quizzes, battles or the existing global chat.
  void import('./cultivation/alliance-friend-chat.js?v=20261215-d1-social-v1')
    .catch(error => console.warn('[Alliance chat] optional module unavailable:', error));
  resolveXiuxianFeatureGate(result);
  // 遊戲已可開始，再載入市集。市集若故障不影響其餘功能。
  void loadPlayerMarketSafely();
  void loadSparringPilotSafely();
}

function cultivationUserDataReady() {
  try {
    return !!window.getCurrentUserData?.()?.stats;
  } catch (_) {
    return false;
  }
}

function startXiuxianFeaturesWhenReady() {
  if (xiuxianFeatureLoadStarted) return;

  // 修仙附加功能一律等登入核心完成使用者資料載入後才啟動。
  // 這可避免 observer / timer / Firebase 附加邏輯介入 Google 登入畫面。
  // A player cannot start any auxiliary gameplay module until the backend
  // confirms global migration and this UID's BD/C profile initialization.
  if (!window.__xiuxianMigrationApproved) {
    xiuxianReadyTimer = setTimeout(startXiuxianFeaturesWhenReady, 250);
    return;
  }
  if (cultivationUserDataReady()) {
    xiuxianFeatureLoadStarted = true;
    if (xiuxianReadyTimer) clearTimeout(xiuxianReadyTimer);
    xiuxianReadyTimer = null;
    // 市集與主遊戲解耦：玩家資料一就緒便準備入口，不受其他可選功能載入順序影響。
    void loadPlayerMarketSafely();
    loadXiuxianFeaturesSafely();
    return;
  }

  xiuxianReadyTimer = setTimeout(startXiuxianFeaturesWhenReady, 250);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startXiuxianFeaturesWhenReady, { once: true });
} else {
  startXiuxianFeaturesWhenReady();
}

// 使用者資料完成後立即開始載入；輪詢仍作為事件遺失時的保險。
window.addEventListener('xiuxian:user-data-ready', startXiuxianFeaturesWhenReady);

function loadCelestialGoldTheme() {
  const themeHref = 'xianxia-gold.css';
  if (document.querySelector(`link[href="${themeHref}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = themeHref;
  document.head.appendChild(link);
}

function loadBlackGoldHarmonyTheme() {
  const themeHref = 'xianxia-blackgold-harmony.css';
  if (document.querySelector(`link[href="${themeHref}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = themeHref;
  document.head.appendChild(link);
}

function loadCompactTrainingLayout() {
  const themeHref = 'styles/cultivation-training-compact.css?v=20260917-fit1';
  if (document.querySelector(`link[href="${themeHref}"]`)) return;
  document.querySelectorAll('link[href^="styles/cultivation-training-compact.css"]').forEach((node) => node.remove());
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = themeHref;
  document.head.appendChild(link);
}

function registerBlackGoldChartTheme() {
  if (!window.Chart || window.__blackGoldChartThemeRegistered) return;
  const isLegacyBlue = (value) => {
    if (typeof value !== 'string') return false;
    const c = value.toLowerCase().replace(/\s+/g, '');
    return c.includes('#22d3ee') || c.includes('#3b82f6') || c.includes('#06b6d4') ||
      c.includes('#0ea5e9') || c.includes('34,211,238') || c.includes('59,130,246') ||
      c.includes('6,182,212') || c.includes('14,165,233') || c === 'cyan' || c === 'blue';
  };
  const remap = (value, kind) => {
    if (Array.isArray(value)) return value.map((item) => remap(item, kind));
    if (!isLegacyBlue(value)) return value;
    return kind === 'border' ? '#d8b15d' : 'rgba(216, 177, 93, 0.66)';
  };
  window.Chart.register({
    id: 'blackGoldPalette',
    beforeUpdate(chart) {
      (chart.data?.datasets || []).forEach((dataset) => {
        dataset.backgroundColor = remap(dataset.backgroundColor, 'background');
        dataset.borderColor = remap(dataset.borderColor, 'border');
        dataset.hoverBackgroundColor = remap(dataset.hoverBackgroundColor, 'background');
        dataset.hoverBorderColor = remap(dataset.hoverBorderColor, 'border');
        dataset.pointBackgroundColor = remap(dataset.pointBackgroundColor, 'background');
        dataset.pointBorderColor = remap(dataset.pointBorderColor, 'border');
      });
    }
  });
  window.__blackGoldChartThemeRegistered = true;
}

// Typography comes from the shared xianxia styles; startup must not override it.
loadCelestialGoldTheme();
loadBlackGoldHarmonyTheme();
loadCompactTrainingLayout();
registerBlackGoldChartTheme();
