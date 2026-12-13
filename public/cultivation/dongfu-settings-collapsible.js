// 設定頁：將個人資料、範圍設定與能力分析整理成可收合的一行式卡片。
(function () {
  'use strict';

  const sections = new Map();
  let gradeHighlight = null, gradeHighlightTimer = null;
  function clearGradeHighlight() {
    gradeHighlight?.classList.remove('dongfu-grade-highlight');
    gradeHighlight = null;
    clearTimeout(gradeHighlightTimer);
    gradeHighlightTimer = null;
  }

  const css = `
    .dongfu-collapse-card{padding:0!important;overflow:hidden!important}
    .dongfu-collapse-head{position:relative;z-index:2;width:100%;min-height:56px;display:grid;grid-template-columns:34px minmax(0,1fr) 28px;align-items:center;gap:10px;padding:10px 14px;border:0;background:linear-gradient(90deg,rgba(216,177,93,.055),rgba(255,255,255,.012));color:inherit;text-align:left;cursor:pointer;transition:.18s ease}
    .dongfu-collapse-head:hover{background:linear-gradient(90deg,rgba(216,177,93,.095),rgba(255,255,255,.018))}
    .dongfu-collapse-icon{width:32px;height:32px;display:grid;place-items:center;border-radius:11px;border:1px solid rgba(216,177,93,.18);background:rgba(216,177,93,.055);color:#d8b15d;font-size:13px}
    .dongfu-collapse-copy{min-width:0;display:flex;align-items:center;gap:9px}
    .dongfu-collapse-title{flex:0 0 auto;color:#f0e2c2;font-size:12px;font-weight:900;letter-spacing:.06em}
    .dongfu-collapse-summary{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#827761;font-size:9px;font-weight:700}
    .dongfu-collapse-chevron{display:grid;place-items:center;color:#8f8063;font-size:10px;transition:transform .2s ease,color .2s ease}
    .dongfu-collapse-head[aria-expanded="true"] .dongfu-collapse-chevron{transform:rotate(180deg);color:#d8b15d}
    .dongfu-collapse-body{position:relative;z-index:1;padding:4px 18px 18px}
    .dongfu-collapse-body[hidden]{display:none!important}
    #page-settings .dongfu-grade-highlight{outline:2px solid #e7c47c;outline-offset:4px;border-radius:7px;background:rgba(216,177,93,.09);box-shadow:0 0 18px #d8b15d55;animation:dongfu-grade-glow 1s ease-in-out 3 alternate}
    #page-settings .dongfu-grade-highlight label{color:#f5d997!important}
    @keyframes dongfu-grade-glow{from{box-shadow:0 0 4px #d8b15d55}to{box-shadow:0 0 20px #e7c47caa}}
    @media(prefers-reduced-motion:reduce){#page-settings .dongfu-grade-highlight{animation:none}}
    /* 範圍設定為獨立全螢幕入口，卡片內容不再當作下拉選單。 */
    .dongfu-scope-card .dongfu-collapse-body{display:none!important}
    .dongfu-scope-content{padding-top:0!important;margin-top:0!important;border-top:0!important}
    .dongfu-analysis-card .dongfu-collapse-body{padding-top:2px}
    #personal-profile-save-status{min-height:1.2em;color:#b7b19d;font-size:11px}
    #personal-profile-save-status[data-state="error"]{color:#f3b2a0}
    .dongfu-collapse-card.is-collapsed{margin-bottom:8px!important}
    .dongfu-collapse-card:not(.is-collapsed){margin-bottom:16px!important}
    @media(max-width:560px){.dongfu-collapse-head{grid-template-columns:31px minmax(0,1fr) 24px;gap:8px;padding:9px 11px;min-height:52px}.dongfu-collapse-icon{width:29px;height:29px;border-radius:10px}.dongfu-collapse-copy{gap:7px}.dongfu-collapse-title{font-size:11px}.dongfu-collapse-summary{font-size:8px}.dongfu-collapse-body{padding:3px 12px 15px}}
  `;

  function ensureStyle() {
    if (document.getElementById('dongfu-collapsible-style')) return;
    const style = document.createElement('style');
    style.id = 'dongfu-collapsible-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function setCollapsed(key, collapsed) {
    const entry = sections.get(key);
    if (!entry) return false;
    // 範圍設定不是 disclosure；舊教學的開啟呼叫同樣直接進全螢幕。
    if (key === 'scope') {
      entry.body.hidden = true;
      entry.card.classList.add('is-collapsed');
      entry.button.removeAttribute('aria-expanded');
      if (!collapsed) window.openCurriculumStudio?.();
      return true;
    }
    if (key === 'profile' && collapsed) {clearGradeHighlight();void window.flushPersonalProfileAutosave?.();}
    entry.body.hidden = !!collapsed;
    entry.card.classList.toggle('is-collapsed', !!collapsed);
    entry.button.setAttribute('aria-expanded', String(!collapsed));
    if(key==='analysis'&&!collapsed)window.dispatchEvent(new CustomEvent('dongfu:analysis-open'));
    return true;
  }

  function resetSections() {
    clearGradeHighlight();
    sections.forEach((_, key) => setCollapsed(key, true));
    const page = document.getElementById('page-settings');
    page?.querySelectorAll('.dongfu-collapse-card').forEach(card => {
      const body = card.querySelector('.dongfu-collapse-body');
      if (body) body.hidden = true;
      card.classList.add('is-collapsed');
      const button = card.querySelector('.dongfu-collapse-head');
      if (button?.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', 'false');
    });
    const fallback = page?.querySelector('#dongtian-launcher-card');
    if (fallback) {
      fallback.dataset.open = '0';
      fallback.querySelector('.dt-entry-head')?.setAttribute('aria-expanded', 'false');
      const body = fallback.querySelector('.dt-entry-body');
      if (body) body.hidden = true;
    }
    page?.querySelectorAll('details[open]').forEach(details => { details.open = false; });
  }

  function makeHeader(card, key, icon, title, summary) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dongfu-collapse-head';
    button.dataset.dongfuSection = key;
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = `<span class="dongfu-collapse-icon"><i class="fa-solid ${icon}"></i></span><span class="dongfu-collapse-copy"><span class="dongfu-collapse-title">${title}</span><span class="dongfu-collapse-summary">${summary}</span></span><span class="dongfu-collapse-chevron"><i class="fa-solid fa-chevron-down"></i></span>`;
    card.prepend(button);
    return button;
  }

  function registerCard(key, card, body, config) {
    card.classList.add('dongfu-collapse-card', config.className || '');
    card.classList.remove('p-6', 'p-5');
    body.classList.add('dongfu-collapse-body');
    const button = makeHeader(card, key, config.icon, config.title, config.summary);
    sections.set(key, { card, body, button });
    if (key === 'scope') {
      // 直接打開獨立頁面；不再讓同一個按鈕切換下拉狀態。
      body.hidden = true;
      card.classList.add('is-collapsed');
      button.removeAttribute('aria-expanded');
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-label', '開啟全螢幕範圍設定');
      button.querySelector('.dongfu-collapse-chevron i')?.classList.replace('fa-chevron-down', 'fa-arrow-right');
      button.addEventListener('click', () => window.openCurriculumStudio?.());
    } else {
      button.addEventListener('click', () => setCollapsed(key, !body.hidden));
    }
  }

  function mount() {
    ensureStyle();
    const page = document.getElementById('page-settings');
    if (!page || page.dataset.dongfuCollapsible === '1') return false;

    const profilePanel = [...page.children].find((node) => node.classList?.contains('glass-panel') && node.querySelector?.('#set-display-name'));
    const analysisPanel = [...page.children].find((node) => node.classList?.contains('glass-panel') && node.querySelector?.('#knowledgeChart'));
    const sourceMode = document.getElementById('set-source-mode');
    const profileStack = profilePanel?.querySelector('.space-y-4');
    if (!profilePanel || !analysisPanel || !sourceMode || !profileStack) return false;

    const scopeBlock = sourceMode.closest('.pt-2') || sourceMode.parentElement;
    if (!scopeBlock || !profileStack.contains(scopeBlock)) return false;
    scopeBlock.remove();
    scopeBlock.classList.add('dongfu-scope-content');
    scopeBlock.classList.remove('pt-2', 'border-t', 'border-white/5', 'mt-2');

    const profileBody = document.createElement('div');
    profileBody.id = 'dongfu-profile-body';
    profileStack.replaceWith(profileBody);
    profileBody.appendChild(profileStack);
    registerCard('profile', profilePanel, profileBody, {
      icon: 'fa-user-astronaut', title: '個人資料', summary: '名稱、程度、強弱科與難度', className: 'dongfu-profile-card'
    });

    const scopeCard = document.createElement('section');
    scopeCard.id = 'dongfu-scope-card';
    scopeCard.className = 'glass-panel rounded-2xl mb-6 relative overflow-hidden dongfu-scope-card';
    const scopeBody = document.createElement('div');
    scopeBody.id = 'dongfu-scope-body';
    scopeBody.appendChild(scopeBlock);
    // Scope controls are moved out of the profile card; give them their own
    // save action wired to the same persisted profile/gameSettings operation.
    const scopeSave = document.createElement('button');
    scopeSave.type = 'button';
    scopeSave.id = 'dongfu-scope-save';
    scopeSave.className = 'btn-cyber-primary w-full py-3 rounded-xl font-bold mt-3 hover:brightness-110 transition';
    scopeSave.textContent = '儲存出題範圍';
    scopeSave.setAttribute('onclick', 'saveProfile(this)');
    scopeBody.appendChild(scopeSave);
    scopeCard.appendChild(scopeBody);
    analysisPanel.before(scopeCard);
    registerCard('scope', scopeCard, scopeBody, {
      icon: 'fa-bullseye', title: '範圍設定', summary: '知識王、指定題庫與專注練習', className: 'dongfu-scope-card'
    });

    const oldAnalysisTitle = analysisPanel.querySelector('h3');
    oldAnalysisTitle?.remove();
    const analysisBody = document.createElement('div');
    analysisBody.id = 'dongfu-analysis-body';
    [...analysisPanel.children].forEach((child) => analysisBody.appendChild(child));
    analysisPanel.appendChild(analysisBody);
    registerCard('analysis', analysisPanel, analysisBody, {
      icon: 'fa-chart-simple', title: '學習能力分析', summary: '觀念涵蓋、補強方向與訂正追蹤', className: 'dongfu-analysis-card'
    });

    resetSections();
    let wasActive = page.classList.contains('active-page') && !page.classList.contains('hidden');
    new MutationObserver(() => {
      const active = page.classList.contains('active-page') && !page.classList.contains('hidden');
      if (wasActive && !active) resetSections();
      wasActive = active;
    }).observe(page, { attributes:true, attributeFilter:['class'] });
    page.dataset.dongfuCollapsible = '1';
    window.dispatchEvent(new CustomEvent('dongfu:settings-collapsible-ready'));
    return true;
  }

  window.openDongfuSettingsSection = function (key, options = {}) {
    // 新版範圍選擇為完整頁面，教學及舊呼叫入口也須導向相同視圖。
    if (key === 'scope') {
      if (!sections.size) mount();
      if (typeof window.openCurriculumStudio === 'function') {
        window.openCurriculumStudio();
        return true;
      }
      return false;
    }
    if (!sections.size) mount();
    const opened = setCollapsed(key, false);
    const entry = sections.get(key);
    if (opened && options.scroll !== false) entry?.button?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    return opened;
  };

  // All missing-grade entry points share the same disclosure and actual interactive control.
  window.openEducationSettings = function () {
    window.switchToPage?.('page-settings');
    const page = document.getElementById('page-settings');
    if (!page?.classList.contains('active-page') || page.classList.contains('hidden')) return false;
    if (!window.openDongfuSettingsSection('profile', {scroll:false})) return false;
    const field = document.getElementById('set-level');
    if (!field) return false;
    clearGradeHighlight();
    gradeHighlight = field.closest('.form-group') || field;
    gradeHighlight.classList.add('dongfu-grade-highlight');
    gradeHighlightTimer = setTimeout(clearGradeHighlight, 6000);
    // The in-app select makes its native select inert. Focus its real button instead.
    const control = field.closest('.app-select-control')?.querySelector('.app-select-trigger') || field;
    control.focus?.({preventScroll:true});
    gradeHighlight.scrollIntoView?.({block:'center', behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'auto':'smooth'});
    return true;
  };

  window.closeDongfuSettingsSection = function (key) {
    if (key === 'scope') return window.closeCurriculumStudio?.() ?? false;
    if (!sections.size) mount();
    return setCollapsed(key, true);
  };

  function boot() {
    for (const key of ['dongfuSettingsCollapseV1','dongtianCardCollapsedV1','artifactForgeCollapsedV1']) {
      try { localStorage.removeItem(key); } catch (_) {}
    }
    mount();
    document.addEventListener('change', event => { if (event.target?.id === 'set-level') clearGradeHighlight(); });
    window.addEventListener('xiuxian:user-data-ready', resetSections);
    const observer = new MutationObserver(() => { if (!document.getElementById('page-settings')?.dataset?.dongfuCollapsible) mount(); });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
