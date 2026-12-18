// 範圍研修所：將現有單元選擇器搬入全螢幕，不複製欄位或更改 focusedUnits 結構。
import { playerRepository } from './data/player-repository.js';
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  let studio, block, scopeBody, saveButton, cartSource, opened = false;
  let baseline = null, previousFocus = null, bodyOverflow = '', htmlOverflow = '', saving = false;
  let returnPage = 'page-settings';
  let sharing = false, lastShared = '';
  let transferFocus = null;
  const clone = value => JSON.parse(JSON.stringify(value));
  const units = () => { const list = $('set-source-mode')?.value === 'focused' ? window.soloSelectedUnits : []; return Array.isArray(list) ? list : []; };

  function snapshot() {
    return {
      units: JSON.stringify(window.soloSelectedUnits || []),
      mode: $('set-source-mode')?.value || 'random',
      bank: $('set-source-final-value')?.value || 'ai'
    };
  }

  function changed() {
    if (!baseline) return false;
    const now = snapshot();
    return now.units !== baseline.units || now.mode !== baseline.mode || now.bank !== baseline.bank;
  }

  function updateSummary() {
    if (!studio) return;
    const selected = units();
    const comprehensive = $('set-source-mode')?.value === 'random';
    const adaptive = $('set-source-mode')?.value === 'adaptive';
    const c = $('ss-selection-count'),
      sum = $('ss-footer-main'), foot = $('ss-footer-sub'), tab = $('ss-tab-count');
    if (c) c.textContent = String(selected.length);
    if ($('ss-list-count')) $('ss-list-count').textContent = '已選 ' + selected.length + ' / 24 項';
    if (tab && !studio.dataset.adaptiveInline) tab.textContent = String(selected.length);
    if (sum) sum.textContent = adaptive ? '自適應練習 · 使用已儲存考點' : comprehensive ? '知識王 · 百科知識競答' : selected.length ? '已選 ' + selected.length + ' 個複習範圍' : '建立你的專屬修習計畫';
    if (foot) foot.textContent = changed() ? '變更尚未儲存，離開前記得儲存。' : comprehensive ? '無須挑選章節，可以直接儲存開始。' : '可跨科選擇，最多 24 個範圍。';
    if(foot&&adaptive)foot.textContent='儲存後即可啟用自適應出題範圍。';
    if(saveButton&&opened&&adaptive){saveButton.disabled=saving||!studio.dataset.adaptiveInline||!studio.adaptiveCanSave?.();}
    const cardSummary = $('dongfu-scope-card')?.querySelector('.dongfu-collapse-summary');
    if (cardSummary) cardSummary.textContent = selected.length ? '已選 ' + selected.length + ' 個範圍 · 點擊全螢幕編輯' : comprehensive ? '知識王 · 百科知識競答' : '全螢幕選課 · 選章節、定考點';
    for (const id of ['ss-organize', 'ss-share']) if ($(id)) $(id).disabled = saving || !selected.length;
    if ($('ss-import')) $('ss-import').disabled = saving;
    const title = window.CurriculumRangeRules.validateShareTitle($('ss-share-title')?.value);
    if ($('ss-share-title-count')) $('ss-share-title-count').textContent = (title.length || 0) + ' / 20 字' + (title.ok ? '' : '（超過上限或含換行）');
    $('ss-share-title')?.setAttribute('aria-invalid', String(!title.ok));
    if ($('ss-share-title')) $('ss-share-title').disabled = sharing;
    const chatShare = window.CurriculumRangeRules.createChatShare(selected, $('ss-share-title')?.value);
    const sent = chatShare.ok && JSON.stringify(chatShare.message) === lastShared;
    if ($('ss-transfer-chat')) {
      $('ss-transfer-chat').disabled = saving || sharing || !chatShare.ok || sent;
      $('ss-transfer-chat').textContent = sharing ? '分享中…' : sent ? '已分享到聊天室' : '分享到聊天室';
    }
    for (const id of ['ss-transfer-close', 'ss-transfer-dismiss']) if ($(id)) $(id).disabled = sharing;
    if ($('ss-transfer-panel')?.dataset.mode === 'share') {
      if (!selected.length && !sharing) closeTransfer();
      else {
        const result = window.shareCustomCurriculumRanges?.();
        if (result?.ok) $('ss-transfer-text').value = result.text;
      }
    }
  }

  function feedback(message) {
    for (const id of ['ss-feedback', 'ss-transfer-feedback']) if ($(id)) $(id).textContent = message;
  }

  function closeTransfer(force = false, restoreFocus = true) {
    if (sharing && !force) return false;
    const panel = $('ss-transfer-panel');
    if (!panel) return false;
    const wasOpen = panel.open;
    if (wasOpen) panel.close();
    panel.hidden = true;
    if (wasOpen && restoreFocus) {
      const target = transferFocus?.isConnected && !transferFocus.disabled ? transferFocus : $('ss-close');
      target?.focus({ preventScroll:true });
    }
    transferFocus = null;
    return true;
  }

  function transferPanel(mode, shared = null) {
    if (saving || sharing || !opened) return;
    const panel = $('ss-transfer-panel'), input = $('ss-transfer-text');
    const sharingSelection = mode === 'share';
    const pasteImport = mode === 'import';
    const displayUnits = shared?.units || (sharingSelection ? units() : []);
    const result = shared || (sharingSelection ? window.shareCustomCurriculumRanges?.() : null);
    if (sharingSelection && !result?.ok) {
      feedback(result?.message || '請先選擇要分享的修習範圍。');
      return;
    }
    input.value = result?.text || '';
    input.readOnly = !pasteImport;
    $('ss-transfer-code').hidden = !pasteImport;
    const list = $('ss-transfer-units');
    list.hidden = pasteImport;
    list.replaceChildren(...displayUnits.map(unit => {
      const row = document.createElement('li');
      const path = unit.path.replaceAll('/', '／');
      if (!unit.detail) row.textContent = path;
      else {
        const title = document.createElement('strong');
        title.textContent = unit.detail;
        const context = document.createElement('small');
        context.textContent = path;
        row.append(title, context);
      }
      return row;
    }));
    panel.dataset.mode = mode;
    $('ss-transfer-title').textContent = shared?.title || (sharingSelection ? '分享修習清單' : '匯入修習清單');
    $('ss-transfer-help').textContent = shared
      ? displayUnits.length + ' 個範圍。加入後，請儲存出題範圍。'
      : sharingSelection ? displayUnits.length + ' 個範圍將分享至仙盟。'
      : '貼上完整分享內容或分享碼，系統會略過重複項目。';
    $('ss-share-title-field').hidden = !sharingSelection;
    $('ss-transfer-chat').hidden = !sharingSelection;
    $('ss-transfer-copy').hidden = !sharingSelection;
    $('ss-transfer-native').hidden = !sharingSelection || typeof navigator.share !== 'function';
    $('ss-transfer-apply').hidden = sharingSelection;
    feedback('');
    if (!panel.open) {
      transferFocus = document.activeElement;
      panel.hidden = false;
      panel.showModal();
    }
    (sharingSelection ? $('ss-share-title') : pasteImport ? input : $('ss-transfer-apply')).focus({ preventScroll:true });
    updateSummary();
  }

  async function shareToChat() {
    if (saving || sharing) return;
    const shared = window.CurriculumRangeRules.createChatShare(units(), $('ss-share-title').value);
    if (!shared.ok) { feedback(shared.message); return; }
    const key = JSON.stringify(shared.message);
    if (key === lastShared) return;
    sharing = true; updateSummary(); feedback('正在分享到全服聊天室…');
    try {
      await playerRepository.shareCurriculum({ code:shared.message.scopeCode, title:shared.message.scopeTitle });
      lastShared = key;
      feedback('已分享到全服聊天室，其他修士可查看並加入清單。');
    } catch (error) {
      feedback(error?.message || '分享失敗，請檢查連線後再試。');
    } finally { sharing = false; updateSummary(); }
  }

  function openShared(message) {
    const shared = window.CurriculumRangeRules.readChatShare(message);
    if (!shared.ok) { window.showToast?.(shared.message); return false; }
    if (!playerRepository.currentUser()) { window.showToast?.('請先登入'); return false; }
    if (opened || saving || sharing || document.querySelector('.page-section.active-page')?.id !== 'page-social' ||
        window.isXiuxianBattleBusy?.() || window.isXiuxianRaidInviteBlocked?.()) return false;
    if (typeof window.importCustomCurriculumRanges !== 'function' || !mount()) {
      window.showToast?.('修習清單功能載入中，請稍後再試。'); return false;
    }
    const importedShare = window.CurriculumRangeRules.shareSelection(shared.units);
    if (!importedShare.ok) { window.showToast?.(importedShare.message); return false; }
    open();
    setView('cart');
    transferPanel('preview', {title:shared.title,units:shared.units,text:importedShare.text});
    return true;
  }

  async function copySelection() {
    const result = window.shareCustomCurriculumRanges?.();
    if (!result?.ok) { feedback(result?.message || '清單尚未準備好。'); return; }
    const input = $('ss-transfer-text'); input.value = result.text;
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(result.text);
      feedback('清單已複製，可分享給其他修士。');
    } catch (_) {
      $('ss-transfer-code').hidden = false;
      input.focus({ preventScroll:true }); input.select();
      feedback('已選取分享內容，請用複製功能或 Ctrl／⌘＋C 複製。');
    }
  }

  async function nativeShare() {
    const result = window.shareCustomCurriculumRanges?.();
    if (!result?.ok) { feedback(result?.message || '清單尚未準備好。'); return; }
    try {
      await navigator.share({ title:'青雲問道 · 修習清單', text:result.text });
      feedback('已開啟系統分享。');
    } catch (error) {
      feedback(error?.name === 'AbortError' ? '已取消分享，仍可複製清單。' : '系統分享無法使用，請按「複製清單」。');
    }
  }

  function organize() {
    if (saving) return;
    const result = window.organizeCustomCurriculumRanges?.();
    feedback(result?.message || '範圍選擇器尚未準備好。'); updateSummary();
  }

  function importSelection() {
    if (saving) return;
    const result = window.importCustomCurriculumRanges?.($('ss-transfer-text').value);
    feedback(result?.message || '範圍選擇器尚未準備好。');
    if (result?.ok) closeTransfer();
    updateSummary();
  }

  function setView(view) {
    if (!studio) return;
    const chosen = view === 'cart' ? 'cart' : 'course';
    const previous = studio.dataset.view === 'cart' ? $('ss-cart') : $('ss-picker');
    const next = chosen === 'cart' ? $('ss-cart') : $('ss-picker');
    const finishTransition = window.beginSceneTransition?.(previous, next, 'scroll', 'scope-view');
    studio.dataset.view = chosen;
    for (const [name, id, panel] of [
      ['course', 'ss-tab-course', 'ss-picker'],
      ['cart', 'ss-tab-cart', 'ss-cart']
    ]) {
      const button = $(id), active = name === chosen;
      if (button) {
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
        button.setAttribute('aria-controls', panel);
      }
    }
    finishTransition?.();
  }

  function open(options = {}) {
    if (!mount() || opened) return;
    const activePage = document.querySelector('.page-section.active-page')?.id;
    returnPage = options?.returnPage || activePage || 'page-settings';
    const backLabel = ({'page-home':'返回宗門','page-quiz':window.isTrialQuestionSessionActive?.()?'返回問道試煉':'返回自由問道','page-social':'返回仙盟'})[returnPage] || '返回設定';
    const closeButton = $('ss-close');
    closeButton?.setAttribute('aria-label', backLabel);
    if (closeButton?.querySelector('span')) closeButton.querySelector('span').textContent = backLabel;
    const finishTransition = window.beginSceneTransition?.(document.querySelector('.active-page'), studio, 'scroll', 'scope-open');
    previousFocus = document.activeElement;
    baseline = snapshot();
    closeTransfer(true, false);
    $('ss-transfer-text').value = '';
    $('ss-share-title').value = '';
    lastShared = '';
    feedback('');
    if (block.parentNode !== $('ss-picker-body')) $('ss-picker-body').append(block);
    if (saveButton.parentNode !== $('ss-foot-actions')) $('ss-foot-actions').append(saveButton);
    saveButton.style.display = '';
    studio.hidden = false;
    opened = true;
    bodyOverflow = document.body.style.overflow;
    htmlOverflow = document.documentElement.style.overflow;
    document.body.classList.add('scope-studio-open');
    document.documentElement.classList.add('scope-studio-open');
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    setView('course');
    window.resetCurriculumPages?.();
    updateSummary();
    $('ss-close')?.focus({ preventScroll: true });
    finishTransition?.();
    if (options?.mode === 'share') {
      setView('cart');
      transferPanel('share');
    }
    // Optional independent preview; a failed module/API never blocks the existing picker.
    if (returnPage === 'page-settings') {
      void import('./adaptive-learning-engine-beta.js').then(m=>m.openBetaContext()).catch(()=>{});
    }
  }

  function close(force = false) {
    if (!opened || saving || sharing) return false;
    if (!force && changed()) {
      if (!window.confirm('有尚未儲存的範圍變更。確定要放棄本次修改嗎？')) return false;
      window.soloSelectedUnits = clone(JSON.parse(baseline.units));
      if ($('set-source-mode')) $('set-source-mode').value = baseline.mode;
      if ($('set-source-final-value')) $('set-source-final-value').value = baseline.bank;
      window.toggleSourceMode?.();
      window.renderSelectedUnitsList?.();
    }
    const finishTransition = window.beginSceneTransition?.(studio, document.querySelector('.active-page'), 'scroll', 'scope-close');
    closeTransfer(true, false);
    if (scopeBody) {
      // 關閉時把控制項送回隱藏的原始設定容器，保留相同 ID 與事件。
      scopeBody.prepend(block);
      scopeBody.append(saveButton);
    }
    saveButton.style.display = 'none';
    saveButton.textContent = '儲存出題範圍';
    saveButton.disabled = false;
    studio.hidden = true;
    window.dispatchEvent(new Event('qingyun:scope-studio-closed'));
    opened = false;
    baseline = null;
    document.body.classList.remove('scope-studio-open');
    document.documentElement.classList.remove('scope-studio-open');
    document.body.style.overflow = bodyOverflow;
    document.documentElement.style.overflow = htmlOverflow;
    updateSummary();
    // Closing the overlay must restore its origin, never unconditionally navigate to settings.
    const activePage = document.querySelector('.page-section.active-page')?.id;
    if (returnPage && activePage !== returnPage)
      window.switchToPage?.(returnPage, { preserveTrialTower: true });
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    else $('dongfu-scope-card')?.querySelector('.dongfu-collapse-head')?.focus({ preventScroll: true });
    finishTransition?.();
    return true;
  }

  async function save() {
    if (saving || sharing) return;
    saving = true;
    updateSummary();
    const feedback = $('ss-feedback');
    if (feedback) feedback.textContent = '正在儲存出題範圍…';
    try {
      // 必須等 Firestore 成功回應才能關閉全螢幕；失敗時保留草稿。
      const adaptive = $('set-source-mode')?.value === 'adaptive';
      const result = adaptive ? await studio.adaptiveSave?.() : await window.saveProfile?.(saveButton);
      if (result !== true) {
        if (feedback) feedback.textContent = adaptive ? (studio.adaptiveSaveError?.()||'尚未啟用，請檢查自適應範圍提示後重試。') : '尚未儲存，請確認題庫或至少一個單元。';
        return;
      }
      const scopeChanged = changed();
      baseline = snapshot();
      if (feedback) feedback.textContent = '出題範圍已儲存。';
      updateSummary();
      saving = false;
      const origin = returnPage;
      close(true);
      window.dispatchEvent(new CustomEvent('qingyun:tactical-tutorial', {
        detail: { uid: window.getCurrentUserData?.()?.uid, kind: 'scope-saved', origin }
      }));
      // Avoid presenting an old question after the learner changes the selected scope.
      if (scopeChanged && origin === 'page-quiz' && window.isTrialQuestionSessionActive?.()) {
        void window.QATrialQuestion?.next?.().catch(error =>
          console.warn('[Scope Studio] Could not reload question for updated scope', error));
      }
    } catch (error) {
      console.error('[Scope Studio] save failed:', error);
      saveButton.textContent = '儲存出題範圍';
      saveButton.disabled = false;
      if (feedback) feedback.textContent = '儲存失敗，變更仍在畫面上。請檢查連線後再試。';
    } finally {
      saving = false;
      updateSummary();
    }
  }

  function mount() {
    if (studio && studio.isConnected) return true;
    const card = $('dongfu-scope-card');
    scopeBody = $('dongfu-scope-body');
    block = $('set-source-mode')?.closest('.dongfu-scope-content');
    saveButton = $('dongfu-scope-save');
    cartSource = $('solo-selected-units-list')?.parentElement;
    if (!card || !scopeBody || !block || !saveButton || !cartSource) return false;

    const link = document.createElement('link');
    link.id = 'ss-studio-style';
    link.rel = 'stylesheet';
    link.href = './styles/curriculum-studio.css?v=20261210-scope-share-room';
    if (!$('ss-studio-style')) document.head.append(link);

    studio = document.createElement('section');
    studio.id = 'scope-studio';
    studio.hidden = true;
    studio.dataset.view = 'course';
    studio.setAttribute('role', 'dialog');
    studio.setAttribute('aria-modal', 'true');
    studio.setAttribute('aria-labelledby', 'ss-title');
    studio.innerHTML = `
      <header class="ss-topbar">
        <span class="ss-emblem" aria-hidden="true"><i class="fa-solid fa-book-open-reader"></i></span>
        <div class="ss-brand"><span class="ss-overline">青雲問道 · 修習策劃</span><h2 id="ss-title">課程研修所</h2></div>
        <button type="button" class="ss-close" id="ss-close" aria-label="返回設定"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>返回設定</span></button>
      </header>
      <nav class="ss-tabs" aria-label="選課分頁" role="tablist">
        <button id="ss-tab-course" type="button" role="tab" aria-selected="true"><i class="fa-solid fa-layer-group" aria-hidden="true"></i>選擇課程</button>
        <button id="ss-tab-cart" type="button" role="tab" aria-selected="false"><i class="fa-solid fa-bookmark" aria-hidden="true"></i>已選範圍 <span id="ss-tab-count">0</span></button>
      </nav>
      <div class="ss-workspace">
        <section class="ss-picker" id="ss-picker" role="tabpanel" aria-labelledby="ss-tab-course">
          <div class="ss-panel-head"><span class="ss-panel-mark"><i class="fa-solid fa-compass" aria-hidden="true"></i></span><div><strong>探索課程</strong><small>先選出題模式，再從課程目錄挑選章節或細項。</small></div></div>
          <div class="ss-picker-body" id="ss-picker-body"></div>
        </section>
        <aside class="ss-cart" id="ss-cart" role="tabpanel" aria-labelledby="ss-tab-cart">
          <div class="ss-panel-head"><span class="ss-panel-mark"><i class="fa-solid fa-scroll" aria-hidden="true"></i></span><div><strong>我的修習卷</strong><small>已選 <span id="ss-selection-count">0</span> / 24 個範圍</small></div></div>
          <div class="ss-cart-body" id="ss-cart-body">
            <div class="ss-selection-toolbar">
              <div class="ss-selection-caption"><strong>已選清單：</strong><small id="ss-list-count">已選 0 / 24 項</small></div>
              <div class="ss-cart-tools" role="group" aria-label="已選清單操作">
                <button id="ss-organize" type="button" aria-label="重新整理" title="重新整理：拆開自訂章節並去重">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 14 6M18 18a8 8 0 0 1-14-6"/></svg>
                </button>
                <button id="ss-share" type="button" aria-label="分享清單" title="分享清單" aria-haspopup="dialog" aria-controls="ss-transfer-panel">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10.5 6-4M9 13.5l6 4"/></svg>
                </button>
                <button id="ss-import" type="button" aria-label="匯入清單" title="匯入清單" aria-haspopup="dialog" aria-controls="ss-transfer-panel">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 15v6h16v-6"/></svg>
                </button>
              </div>
            </div>
          </div>
          <div class="ss-foot-summary" aria-live="polite">
            <strong id="ss-footer-main">建立你的專屬修習計畫</strong>
            <small id="ss-footer-sub">可跨科選擇，最多 24 個範圍。</small>
          </div>
        </aside>
      </div>
      <footer class="ss-foot">
        <small id="ss-feedback" role="status" aria-live="polite"></small>
        <div id="ss-foot-actions"></div>
      </footer>
      <dialog id="ss-transfer-panel" class="ss-transfer-panel" hidden aria-labelledby="ss-transfer-title" aria-describedby="ss-transfer-help">
        <header class="ss-transfer-head">
          <strong id="ss-transfer-title">分享已選清單</strong>
          <button id="ss-transfer-dismiss" type="button" aria-label="關閉彈窗" title="關閉彈窗"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
        </header>
        <div class="ss-transfer-body">
          <p id="ss-transfer-help"></p>
          <div id="ss-share-title-field" class="ss-share-title-field">
            <label for="ss-share-title">聊天室標題（選填，最多 20 字）</label>
            <input id="ss-share-title" type="text" placeholder="例如：物理段考複習" aria-describedby="ss-share-title-count" autocomplete="off">
            <small id="ss-share-title-count" aria-live="polite">0 / 20 字</small>
          </div>
          <ul id="ss-transfer-units" aria-label="修習範圍" hidden></ul>
          <div id="ss-transfer-code" hidden>
            <label for="ss-transfer-text" class="ss-transfer-label">清單分享內容</label>
            <textarea id="ss-transfer-text" rows="5" maxlength="64000" aria-describedby="ss-transfer-help"></textarea>
          </div>
        </div>
        <p id="ss-transfer-feedback" role="status" aria-live="polite"></p>
        <div class="ss-transfer-actions">
          <button id="ss-transfer-chat" type="button">分享到聊天室</button>
          <button id="ss-transfer-copy" type="button">複製清單</button>
          <button id="ss-transfer-native" type="button">系統分享</button>
          <button id="ss-transfer-apply" type="button">加入修習卷</button>
          <button id="ss-transfer-close" type="button">關閉</button>
        </div>
      </dialog>`;
    document.body.append(studio);

    // 已選清單與原有 selector 為同一份 DOM；這樣移除/儲存仍走既有流程。
    $('ss-cart-body').append(cartSource);
    cartSource.classList.add('ss-cart-source');

    // 卡片標題由 Dongfu controller 直接導向本頁，不再建置「先展開再按進入」的入口。
    saveButton.style.display = 'none';
    $('ss-close').addEventListener('click', () => close());
    $('ss-tab-course').addEventListener('click', () => setView('course'));
    $('ss-tab-cart').addEventListener('click', () => setView('cart'));
    $('ss-organize').addEventListener('click', organize);
    $('ss-share').addEventListener('click', () => transferPanel('share'));
    $('ss-import').addEventListener('click', () => transferPanel('import'));
    $('ss-transfer-copy').addEventListener('click', copySelection);
    $('ss-share-title').addEventListener('input', updateSummary);
    $('ss-transfer-chat').addEventListener('click', shareToChat);
    $('ss-transfer-native').addEventListener('click', nativeShare);
    $('ss-transfer-apply').addEventListener('click', importSelection);
    $('ss-transfer-close').addEventListener('click', () => closeTransfer());
    $('ss-transfer-dismiss').addEventListener('click', () => closeTransfer());
    $('ss-transfer-panel').addEventListener('cancel', e => { e.preventDefault(); closeTransfer(); });
    $('ss-transfer-panel').addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); return; }
      if (e.key !== 'Tab') return;
      const controls = Array.from(e.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)'))
        .filter(node => node.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === first || !e.shiftKey && document.activeElement === last) {
        e.preventDefault(); (e.shiftKey ? last : first).focus({ preventScroll:true });
      }
    });
    $('ss-transfer-panel').addEventListener('click', e => {
      if (e.target !== $('ss-transfer-panel')) return;
      const rect = e.target.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeTransfer();
    });
    studio.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    // 當原本的清單刪除、加入或由 Firebase 載回時，立即同步所有計數。
    if (typeof window.renderSelectedUnitsList === 'function' && !window.renderSelectedUnitsList.__scopeStudioWrapped) {
      const original = window.renderSelectedUnitsList;
      const wrapped = (...args) => { const result = original(...args); updateSummary(); return result; };
      wrapped.__scopeStudioWrapped = true;
      window.renderSelectedUnitsList = wrapped;
    }
    $('set-source-mode').addEventListener('change', updateSummary);
    $('set-source-final-value')?.addEventListener('change', updateSummary);
    saveButton.removeAttribute('onclick');
    saveButton.addEventListener('click', save);
    // 範圍卡片永不展開；表單只在獨立研修所顯示。
    updateSummary();
    return true;
  }

  window.openCurriculumStudio = open;
  window.closeCurriculumStudio = close;
  window.curriculumStudioReturnPage = () => returnPage;
  window.openSharedCurriculum = openShared;
  window.addEventListener('dongfu:settings-collapsible-ready', mount);
  window.addEventListener('curriculum:scope-draft-change', updateSummary);
  window.addEventListener('qingyun:adaptive-mode-activated',()=>{if(opened&&baseline){baseline.mode='adaptive';updateSummary();}});
  function boot() { mount(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
