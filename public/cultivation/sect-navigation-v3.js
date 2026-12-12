// The original controls retain their listeners, authorization and loading logic.
const groups = [
  ['learning', '學習', 'book-open', [
    ['藏經樓', '#sect-learning-entry', 'page-learning'],
    ['每日英文單字', '#daily-english-vocabulary', 'page-daily-vocabulary'],
    ['自由問道', '#btn-home-free-quiz'],
    ['答題紀錄', '#page-settings button[onclick*="page-history"]', 'page-history']
  ]],
  ['training', '修煉', 'fan', [
    ['修煉總覽', '#nav-training', 'page-training'],
    ['仙道', '[data-home-action="path"]', 'page-path'],
    ['閉關', '#xiuxian-meditate'],
    ['境界圖錄', '#xiuxian-path']
  ]],
  ['explore', '歷練', 'mountain', [
    ['歷練地圖', '#nav-gameplay', 'page-gameplay'],
    ['問道試煉', '#btn-home-start', '', source => source.dataset.homeTrain !== 'true'],
    ['武器副本', '#gameplay-weapon-dungeon-entry'],
    ['玩家切磋', '#gameplay-sparring-entry']
  ]],
  ['inventory', '行囊', 'box-open', [
    ['武器裝備', '#nav-training', 'page-training', null, '在修煉總覽調整'],
    ['幻化', '[data-home-action="store"]', 'page-launch-wardrobe']
  ]],
  ['sect', '宗門事務', 'scroll', [
    ['任務', '#quest-open'],
    ['劇情', '#story-archive-launcher'],
    ['青雲慶典', '[data-launch-entry]', 'page-launch-celebration'],
    ['青雲祖庭', '[data-launch-permanent]', 'page-launch-trial'],
    ['教師洞天', '#nav-teacher-dongtian', 'page-teacher-dongtian']
  ]],
  ['market', '坊市', 'store', [
    ['坊市', '#page-launch-wardrobe [data-launch="wardrobe-store"]', 'page-store', null, null, openStore],
    ['玩家交易', '#pm-view-market', 'page-store', () => window.QA_PLAYER_MARKET_ENABLED === true]
  ]],
  ['friends', '仙友', 'user-group', [
    ['好友與聊天', '#nav-grid [data-target="page-social"]', 'page-social'],
    ['九州仙榜', '[data-home-action="rank"]', 'page-rank']
  ]],
  ['settings', '設定', 'gear', [
    ['帳號與學習設定', '#nav-grid [data-target="page-settings"]', 'page-settings'],
    ['回報問題', '#btn-game-issue-report'],
    ['管理後台', '#btn-admin-nav', 'page-admin', () => window.getCurrentUserData?.()?.isAdmin === true]
  ]]
];

const parent = {
  'page-daily-vocabulary': 'page-learning',
  'page-history': 'page-settings',
  'page-launch-shop': 'page-launch-celebration',
  'page-launch-trial': 'page-gameplay'
};
const controlledPages = new Set(['page-onboarding', 'page-quiz', 'page-battle', 'page-raid']);
const overlay = [
  '#game-startup-gate', '#startup-cloud-curtain', '#xiuxian-story-layer', '#xiuxian-story-archive',
  '#tactical-combat', '#martial-trial-modal', '#scope-studio', '#dungeon-map-view', '#dungeon-lobby'
].join(',');
const hiddenSelector = '[hidden],.hidden,[aria-hidden="true"]';
const isDisabled = source => source?.disabled === true || source?.getAttribute?.('aria-disabled') === 'true';
const lobbyEntry = control => groups.find(group => group[0] === control.dataset.sectDestination)?.[3][0];

function activateEntry(entry, source) {
  if (entry[5]) entry[5](source === true ? null : source);
  else source.click();
}

function openStore(source) {
  if (source) { source.click(); return; }
  // The wardrobe renders its store shortcut lazily. Use the same two calls.
  window.switchToPage?.('page-store');
  if (document.getElementById('page-store')?.classList.contains('active-page')) void window.loadStoreItems?.();
}

function sourceFor(entry) {
  const [, selector, pageId, allowed, , fallback] = entry;
  const source = document.querySelector(selector);
  if (pageId && !document.getElementById(pageId)) return null;
  if (source?.matches(hiddenSelector) || (allowed && !allowed(source))) return null;
  return source || (fallback && typeof window.loadStoreItems === 'function' ? true : null);
}

function availableTeacherNav() {
  const node = document.getElementById('nav-teacher-dongtian');
  return node && !node.matches(hiddenSelector) && !node.disabled;
}

function button(label, icon) {
  const node = document.createElement('button');
  node.type = 'button';
  if (icon) {
    const glyph = document.createElement('i');
    glyph.className = 'fa-solid fa-' + icon;
    glyph.setAttribute('aria-hidden', 'true');
    node.append(glyph);
  }
  const text = document.createElement('span');
  text.textContent = label;
  node.append(text);
  return node;
}

function init() {
  const menu = document.getElementById('sect-menu');
  const toggle = document.getElementById('sect-menu-open');
  if (!menu || typeof menu.showModal !== 'function' || !toggle) return;

  const main = document.querySelector('body > main');
  const dock = document.getElementById('bottom-nav');
  const back = document.getElementById('sect-back');
  const home = document.getElementById('page-home');
  const lobbyLayout = home.querySelector('.sect-lobby-layout');
  const panels = menu.querySelector('.sect-menu-entries');
  const categories = menu.querySelector('.sect-menu-categories');
  const title = menu.querySelector('.sect-menu-group-title');
  const detailBack = menu.querySelector('[data-sect-menu-back]');
  const close = menu.querySelector('[data-sect-menu-close]');
  const stack = [];
  let group = '';
  let returning = false;
  let menuTrigger = toggle;

  const activePage = () => main.querySelector('.page-section.active-page:not(.hidden)');
  const shown = element => element && !element.matches(hiddenSelector) && element.getClientRects().length > 0;
  const controlsAllowed = () => {
    const page = activePage()?.id;
    return page && !controlledPages.has(page) && !dock.matches(hiddenSelector) &&
      !shown(document.getElementById('login-screen')) &&
      !Array.from(document.querySelectorAll(overlay)).some(shown) &&
      !document.querySelector('#page-gameplay.active-page .gameplay-shell[data-sparring-active="true"]') &&
      !document.body.classList.contains('raid-session-active');
  };

  function synchronize() {
    const visible = Boolean(controlsAllowed());
    lobbyLayout?.classList.toggle('home-layout', home.hasAttribute('data-home-novice'));
    toggle.hidden = !visible;
    back.hidden = !visible || activePage().id === 'page-home';
    if (menu.open && !visible) menu.close();
    home.querySelectorAll('[data-sect-destination]').forEach(control => {
      const entry = lobbyEntry(control);
      const source = entry && sourceFor(entry);
      control.disabled = !source || isDisabled(source);
    });
  }
  function showGroup(key, focus = true) {
    group = key;
    const selected = groups.find(item => item[0] === key);
    categories.querySelectorAll('button').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.group === group)));
    menu.classList.toggle('sect-menu-detail', Boolean(selected));
    detailBack.hidden = !selected;
    title.textContent = selected?.[1] || '';
    panels.replaceChildren();
    if (!selected) {
      if (focus) categories.querySelector('button')?.focus();
      return;
    }
    for (const entry of selected[3]) {
      const source = sourceFor(entry);
      if (!source) continue;
      const control = button(entry[0], 'angle-right');
      const disabled = isDisabled(source);
      const reason = disabled ? source.title || '目前無法使用' : entry[4];
      if (reason) {
        const note = document.createElement('small');
        note.textContent = reason;
        control.append(note);
      }
      control.disabled = disabled;
      if (entry[2] && activePage()?.id === entry[2] && entry[0] !== '玩家交易')
        control.setAttribute('aria-current', 'page');
      control.addEventListener('click', () => {
        const live = sourceFor(entry);
        if (!live || isDisabled(live)) { showGroup(key); return; }
        menu.close();
        activateEntry(entry, live);
        // Home-owned buttons may restore their focus after a dialog closes.
        if (live !== true && activePage()?.contains(live) && shown(live)) return;
        if (!document.activeElement || document.activeElement === document.body) toggle.focus({ preventScroll: true });
      });
      panels.append(control);
    }
    if (focus) (panels.querySelector('button:enabled') || detailBack).focus();
  }

  for (const [key, label, icon] of groups) {
    const tab = button(label, icon);
    tab.dataset.group = key;
    tab.setAttribute('aria-controls', 'sect-menu-entries');
    tab.addEventListener('click', () => showGroup(key));
    categories.append(tab);
  }
  function openMenu(trigger, key = '') {
    if (!controlsAllowed() || menu.open || document.querySelector('dialog[open]')) return;
    menuTrigger = trigger;
    showGroup(key, false);
    menu.showModal();
    toggle.setAttribute('aria-expanded', 'true');
    (key ? panels.querySelector('button:enabled') || detailBack : categories.firstElementChild)?.focus();
  }
  toggle.addEventListener('click', () => openMenu(toggle));
  home.querySelectorAll('[data-sect-menu-group]').forEach(control => {
    control.addEventListener('click', () => openMenu(control, control.dataset.sectMenuGroup));
  });
  menu.addEventListener('close', () => {
    toggle.setAttribute('aria-expanded', 'false');
    if (document.activeElement === document.body) {
      if (shown(menuTrigger)) menuTrigger.focus({ preventScroll: true });
      else if (!toggle.hidden) toggle.focus({ preventScroll: true });
    }
  });
  menu.addEventListener('click', event => { if (event.target === menu) menu.close(); });
  close.addEventListener('click', () => menu.close());
  detailBack.addEventListener('click', () => {
    const previous = categories.querySelector('[aria-pressed="true"]');
    showGroup('', false);
    previous?.focus();
  });
  home.querySelectorAll('[data-sect-destination]').forEach(control => {
    control.addEventListener('click', () => {
      if (!controlsAllowed()) return;
      const entry = lobbyEntry(control);
      const source = entry && sourceFor(entry);
      if (source && !isDisabled(source) && !document.querySelector('dialog[open]')) activateEntry(entry, source);
    });
  });

  window.addEventListener('qingyun:sect-route', event => {
    const { from, to, top } = event.detail;
    if (from !== to) {
      if (to === 'page-home') stack.length = 0;
      else if (!returning && from && !controlledPages.has(from)) {
        // A route's own Back link can also return to an earlier source.
        const previous = stack.findIndex(item => item.id === to);
        if (previous !== -1) stack.splice(previous);
        else stack.push({ id: from, top });
      }
      if (!returning && !controlledPages.has(to)) main.scrollTop = 0;
    }
    synchronize();
  });
  back.addEventListener('click', async () => {
    if (returning || !controlsAllowed()) return;
    const page = activePage().id;
    const canReturn = id => id !== page && !controlledPages.has(id) && document.getElementById(id) &&
      (id !== 'page-admin' || window.getCurrentUserData?.()?.isAdmin === true) &&
      (id !== 'page-teacher-dongtian' || availableTeacherNav());
    while (stack.length && !canReturn(stack.at(-1).id)) stack.pop();
    const source = stack.at(-1);
    const target = source?.id || (canReturn(parent[page]) ? parent[page] : 'page-home');
    returning = true;
    try {
      const ok = await window.returnToImmortalPage?.(target);
      if (ok && activePage()?.id === target) {
        if (source && stack.at(-1) === source) stack.pop();
        main.scrollTop = source?.top || 0;
        const destination = target === 'page-home' ? toggle : back;
        destination.focus({ preventScroll: true });
      }
    } finally { returning = false; }
  });

  const watchedOverlays = new WeakSet();
  const changes = new MutationObserver(() => {
    for (const node of document.querySelectorAll(overlay)) {
      if (watchedOverlays.has(node)) continue;
      watchedOverlays.add(node);
      changes.observe(node, {attributes:true, attributeFilter:['class', 'hidden', 'aria-hidden']});
    }
    synchronize();
  });
  changes.observe(dock, { attributes: true, attributeFilter: ['class', 'hidden'] });
  changes.observe(document.getElementById('nav-grid'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'aria-hidden'] });
  changes.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
  for (const id of ['login-screen', 'page-home', 'page-battle', 'page-quiz']) {
    const node = document.getElementById(id);
    if (node) changes.observe(node, { attributes: true, attributeFilter: ['class', 'hidden', 'data-home-novice'] });
  }
  const gameplay = main.querySelector('.gameplay-shell');
  if (gameplay) changes.observe(gameplay, {attributes:true, attributeFilter:['data-sparring-active']});
  window.addEventListener('xiuxian:user-data-ready', () => {
    stack.length = 0;
    if (menu.open) menu.close();
    synchronize();
  });

  document.body.classList.add('sect-v3-ready');
  synchronize();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
