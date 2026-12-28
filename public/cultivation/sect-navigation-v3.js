// Forward to the features' own controls so permissions and loading stay with their owners.
const lobbyEntries = {
  training: ['修煉', 'fire-flame-curved', '#nav-training', 'page-training'],
  learning: ['學習', 'book-open', '#sect-learning-entry', 'page-learning'],
  explore: ['歷練', 'mountain', '#nav-gameplay', 'page-gameplay'],
  sect: ['任務', 'scroll', '#quest-open']
};

const duringTutorial = () => document.getElementById('page-home')?.hasAttribute('data-home-novice') === true;
const menuGroups = [[
  ['自由問道', 'feather-pointed', '#btn-home-free-quiz', null, null, duringTutorial],
  ['幻化', 'wand-magic-sparkles', null, 'page-launch-wardrobe', () => window.openQingyunWardrobe?.()],
  ['坊市', 'store', null, 'page-store', openStore]
], [
  ['仙道', 'compass', '[data-home-action="path"]', 'page-path'],
  ['閉關', 'yin-yang', '#xiuxian-meditate'],
  ['境界圖錄', 'layer-group', '#xiuxian-path'],
  ['劇情', 'book', '#story-archive-launcher'],
  ['開服慶典', 'gift', '[data-launch-entry]', 'page-launch-celebration', null, duringTutorial],
  ['青雲祖庭', 'torii-gate', '[data-launch-permanent]', 'page-launch-trial']
], [
  ['仙友', 'user-group', '#nav-grid [data-target="page-social"]', 'page-social'],
  ['九州仙榜', 'ranking-star', '[data-home-action="rank"]', 'page-rank']
], [
  ['教師洞天', 'chalkboard-user', '#nav-teacher-dongtian', 'page-teacher-dongtian'],
  ['管理後台', 'user-shield', '#btn-admin-nav', 'page-admin', null, () => window.getCurrentUserData?.()?.isAdmin === true]
]];

const parent = {
  'page-daily-vocabulary': 'page-learning',
  'page-history': 'page-settings',
  'page-launch-shop': 'page-launch-celebration',
  'page-launch-trial': 'page-gameplay'
};
const controlledPages = new Set(['page-onboarding', 'page-quiz', 'page-battle', 'page-raid']);
const overlay = [
  '#game-startup-gate', '#startup-cloud-curtain', '#xiuxian-story-layer', '#xiuxian-story-archive',
  '#tactical-combat', '#martial-trial-modal', '#scope-studio', '#dungeon-map-view', '#dungeon-lobby',
  '#daily-meditation-overlay', '#dongtian-overlay', '#opportunity-overlay', '#five-immortal-challenge'
].join(',');
const hiddenSelector = '[hidden],.hidden,[aria-hidden="true"]';
const isDisabled = source => source?.disabled === true || source?.getAttribute?.('aria-disabled') === 'true';
const lobbyEntry = control => lobbyEntries[control.dataset.sectDestination];

function activateEntry(entry, source) {
  if (entry[4]) entry[4]();
  else source.click();
}

function openStore() {
  window.switchToPage?.('page-store');
  if (document.getElementById('page-store')?.classList.contains('active-page')) void window.loadStoreItems?.();
}

function sourceFor(entry) {
  const [, , selector, pageId, action, allowed] = entry;
  const source = selector ? document.querySelector(selector) : null;
  if ((pageId && !document.getElementById(pageId)) || (allowed && !allowed())) return null;
  if (source?.matches(hiddenSelector)) return null;
  return source || (action ? true : null);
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
  const header = toggle.closest('.app-corner-header');
  const dock = document.getElementById('bottom-nav');
  const back = document.getElementById('sect-back');
  const pageTitle = document.getElementById('sect-page-title');
  const settings = document.getElementById('sect-settings');
  const settingsEntry = ['設定','gear','#nav-grid [data-target="page-settings"]','page-settings'];
  const home = document.getElementById('page-home');
  const lobbyLayout = home.querySelector('.sect-lobby-layout');
  const entries = menu.querySelector('.sect-menu-entries');
  const close = menu.querySelector('[data-sect-menu-close]');
  const stack = [];
  let returning = false;

  const activePage = () => main.querySelector('.page-section.active-page:not(.hidden)');
  const shown = element => element && !element.matches(hiddenSelector) && element.getClientRects().length > 0;
  const controlsAllowed = () => {
    const page = activePage()?.id;
    return page && !controlledPages.has(page) && shown(header) && !dock.matches(hiddenSelector) &&
      !shown(document.getElementById('login-screen')) &&
      !Array.from(document.querySelectorAll(overlay)).some(shown) &&
      !document.body.classList.contains('raid-session-active');
  };

  function synchronize() {
    const visible = Boolean(controlsAllowed());
    lobbyLayout?.classList.toggle('home-layout', home.hasAttribute('data-home-novice'));
    toggle.hidden = !visible;
    if (settings) {
      settings.hidden = !visible;
      const source = sourceFor(settingsEntry);
      settings.disabled = !source || isDisabled(source);
      if(activePage()?.id==='page-settings')settings.setAttribute('aria-current','page');
      else settings.removeAttribute('aria-current');
    }
    back.hidden = !visible || activePage().id === 'page-home';
    // Opt-in visual heading; the original semantic heading and all route owners stay in place.
    if (pageTitle) {
      const text = back.hidden ? '' : activePage()?.querySelector('[data-sect-page-heading]')?.textContent.trim() || '';
      if (pageTitle.textContent !== text) pageTitle.textContent = text;
      pageTitle.hidden = !text;
    }
    if (menu.open && !visible) menu.close();
    home.querySelectorAll('[data-sect-destination]').forEach(control => {
      const entry = lobbyEntry(control);
      const source = entry && sourceFor(entry);
      control.disabled = !source || isDisabled(source);
    });
  }
  function renderMenu() {
    entries.replaceChildren();
    const groups = home.hasAttribute('data-home-novice')
      ? [...menuGroups, Object.values(lobbyEntries)] : menuGroups;
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'sect-menu-group';
      for (const entry of group) {
        const source = sourceFor(entry);
        if (!source) continue;
        const [label, icon, , pageId] = entry;
        const control = button(label, icon);
        control.disabled = isDisabled(source);
        if (control.disabled && source.title) control.title = source.title;
        if (pageId && activePage()?.id === pageId) control.setAttribute('aria-current', 'page');
        if (source !== true && source.hasAttribute('aria-haspopup')) {
          control.setAttribute('aria-haspopup', source.getAttribute('aria-haspopup'));
        }
        control.addEventListener('click', () => {
          const live = sourceFor(entry);
          if (!live || isDisabled(live)) { renderMenu(); close.focus(); return; }
          menu.close();
          if (!toggle.hidden) toggle.focus({preventScroll:true});
          activateEntry(entry, live);
        });
        section.append(control);
      }
      if (section.firstChild) entries.append(section);
    }
  }

  settings?.addEventListener('click', () => {
    const source = sourceFor(settingsEntry);
    if (controlsAllowed() && source && !isDisabled(source) && !document.querySelector('dialog[open]')) activateEntry(settingsEntry, source);
  });
  toggle.addEventListener('click', () => {
    if (!controlsAllowed() || menu.open || document.querySelector('dialog[open]')) return;
    renderMenu();
    menu.scrollTop = 0;
    menu.showModal();
    toggle.setAttribute('aria-expanded', 'true');
    close.focus({preventScroll:true});
  });
  menu.addEventListener('close', () => {
    toggle.setAttribute('aria-expanded', 'false');
    if (document.activeElement === document.body && !toggle.hidden) toggle.focus({preventScroll:true});
  });
  menu.addEventListener('click', event => { if (event.target === menu) menu.close(); });
  close.addEventListener('click', () => menu.close());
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
    const page = activePage();
    // Local subviews keep their original close/return logic. The page-level
    // Back is the only visible control and falls back to the route history.
    const sources = matchMedia('(orientation: portrait)').matches
      ? '[data-sect-back-source="local"], [data-wd-atlas="true"]:not([data-wd-open="true"]) [data-sect-back-source="portrait"], [data-sparring-active="true"] #sparring-lobby [data-sect-back-source="portrait"]'
      : '[data-sect-back-source="local"]';
    const local = [...page.querySelectorAll(sources)].find(control =>
      !control.closest(`${hiddenSelector},[inert]`) && control.parentElement.getClientRects().length > 0);
    if (local) {
      if (!isDisabled(local)) local.click();
      return;
    }
    const canReturn = id => id !== page.id && !controlledPages.has(id) && document.getElementById(id) &&
      (id !== 'page-admin' || window.getCurrentUserData?.()?.isAdmin === true) &&
      (id !== 'page-teacher-dongtian' || availableTeacherNav());
    while (stack.length && !canReturn(stack.at(-1).id)) stack.pop();
    const source = stack.at(-1);
    const target = source?.id || (canReturn(parent[page.id]) ? parent[page.id] : 'page-home');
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
