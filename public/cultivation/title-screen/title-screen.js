import { titleArt } from './title-assets.js';

const artwork = ([layer, landscape, portrait]) => `<picture class="qy-title-${layer}">
  ${portrait ? `<source media="(orientation: portrait)" srcset="${portrait}">` : ''}
  <img src="${landscape}" alt="" decoding="async"${layer === 'palace' ? ' fetchpriority="high"' : ''}>
</picture>`;
const { sword, wordmark } = titleArt;
const reducedMotion = '(prefers-reduced-motion: reduce)';
const saveKey = 'qingyun-title-reduced-motion';
const titleIcons = {
  settings: '<circle cx="12" cy="12" r="9"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5M5.6 5.6l3 3m6.8 6.8 3 3m0-12.8-3 3m-6.8 6.8-3 3"/><circle cx="12" cy="12" r="3"/>',
  notices: '<path d="M5 4h13a2 2 0 0 1 0 4h-1v12H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m0 16h13a2 2 0 0 0 0-4h-2M8 9h5m-5 3h5"/>',
  account: '<path fill="#315f50" d="M9 3h6l4 4v12l-3 3H8l-3-3V7z"/><path d="M12 3V1m-5 16 4-6 2 3 2-4 3 7H7z"/><path d="M9 7h6"/>'
};
const titleIcon = type => `<span class="qy-title-menu-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${titleIcons[type]}</svg></span>`;

function readReducedMotion() {
  try { return localStorage.getItem(saveKey) === '1'; }
  catch { return false; }
}

export function mountTitleScreen({ user, onEntering, onEnter, onSignOut, getAnnouncement, version }) {
  const screen = document.createElement('section');
  screen.id = 'qy-title-screen';
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-modal', 'true');
  screen.setAttribute('aria-labelledby', 'qy-title-name');
  screen.innerHTML = `
    <div class="qy-title-art" aria-hidden="true">
      <div class="qy-title-sky"></div>
      ${titleArt.layers.map(artwork).join('')}
      <div class="qy-title-formation"><i></i></div>
      <div class="qy-title-sword" style="--qy-sword: url('${sword}')"><img src="${sword}" alt="" decoding="async"></div>
      ${artwork(titleArt.frontMist)}
      <div class="qy-title-grain"></div>
      <div class="qy-title-particles"></div>
    </div>
    <div class="qy-title-brand">
      <h1 id="qy-title-name" lang="zh-Hant"><span>青雲問道</span><img src="${wordmark}" alt="" hidden></h1>
      <p><span></span>一念入青雲，自此踏仙途。<span></span></p>
    </div>
    <div class="qy-title-action"><button type="button" data-title-enter><svg class="qy-title-enter-plaque" aria-hidden="true" focusable="false" viewBox="0 0 360 88" preserveAspectRatio="none">
        <defs>
          <linearGradient id="qy-enter-metal" x2="0" y2="1"><stop stop-color="#f7e8b4"/><stop offset=".35" stop-color="#b28a4f"/><stop offset=".6" stop-color="#73502e"/><stop offset="1" stop-color="#e2c88b"/></linearGradient>
          <linearGradient id="qy-enter-jade" x2="0" y2="1"><stop stop-color="#6f9e87"/><stop offset=".2" stop-color="#386c5a"/><stop offset=".5" stop-color="#1d443c"/><stop offset=".76" stop-color="#12312f"/><stop offset="1" stop-color="#527c65"/></linearGradient>
          <radialGradient id="qy-enter-light"><stop stop-color="#c9f2d1" stop-opacity=".36"/><stop offset="1" stop-color="#c9f2d1" stop-opacity="0"/></radialGradient>
        </defs>
        <path d="M3 44 C22 35 34 13 69 12 Q127 12 180 3 Q233 12 291 12 C326 13 338 35 357 44 C338 53 326 75 291 76 Q233 76 180 85 Q127 76 69 76 C34 75 22 53 3 44Z" fill="#102c2b" stroke="#9b8052" stroke-width="1.4"/>
        <path class="qy-title-enter-outline" d="M11 44 C31 32 42 17 73 17 Q130 17 180 9 Q230 17 287 17 C318 17 329 32 349 44 C329 56 318 71 287 71 Q230 71 180 79 Q130 71 73 71 C42 71 31 56 11 44Z" fill="url(#qy-enter-jade)" stroke="url(#qy-enter-metal)" stroke-width="2.2"/>
        <path d="M24 44 C44 30 52 22 79 22 Q132 22 180 15 Q228 22 281 22 C308 22 316 30 336 44 C316 58 308 66 281 66 Q228 66 180 73 Q132 66 79 66 C52 66 44 58 24 44Z" fill="none" stroke="#dfc489" stroke-opacity=".65" stroke-width=".9"/>
        <path class="qy-title-enter-glimmer" d="M45 44 Q82 18 180 15 Q278 18 315 44 Q278 70 180 73 Q82 70 45 44Z" fill="url(#qy-enter-light)"/>
        <g fill="none" stroke="#dfc58e" stroke-width="1.2" stroke-linecap="round">
          <path d="M23 44 Q39 38 48 30 Q58 23 67 31 Q74 38 64 40 Q58 40 59 35 M23 44 Q39 50 48 58 Q58 65 67 57 Q74 50 64 48 Q58 48 59 53"/>
          <path d="M337 44 Q321 38 312 30 Q302 23 293 31 Q286 38 296 40 Q302 40 301 35 M337 44 Q321 50 312 58 Q302 65 293 57 Q286 50 296 48 Q302 48 301 53"/>
          <path d="M159 16 Q170 19 180 12 Q190 19 201 16 M159 72 Q170 69 180 76 Q190 69 201 72"/>
        </g>
        <g fill="#a8d5b0" stroke="#e8ce97" stroke-width="1"><path d="M39 37 46 44 39 51 32 44Z"/><path d="M321 37 328 44 321 51 314 44Z"/></g>
      </svg><span>踏入青雲</span></button></div>
    <footer class="qy-title-footer" aria-label="標題頁選單">
      <button type="button" data-title-menu="settings">${titleIcon('settings')}<span>設定</span></button>
      <button type="button" data-title-menu="notices">${titleIcon('notices')}<span>公告</span></button>
      <button type="button" data-title-menu="account">${titleIcon('account')}<span>帳號</span></button>
    </footer>
    <small class="qy-title-version"></small>
    <div class="qy-title-panel-backdrop" hidden>
      <section class="qy-title-panel" aria-labelledby="qy-title-panel-heading">
        <button type="button" class="qy-title-close" aria-label="關閉" data-title-close>×</button>
        <h2 id="qy-title-panel-heading"></h2>
        <div data-title-panel-body></div>
      </section>
    </div>`;
  const enter = screen.querySelector('[data-title-enter]');
  const wordmarkImage = screen.querySelector('#qy-title-name img');
  const panel = screen.querySelector('.qy-title-panel-backdrop');
  const panelBody = screen.querySelector('[data-title-panel-body]');
  const menu = screen.querySelector('footer');
  const close = screen.querySelector('[data-title-close]');
  const media = window.matchMedia(reducedMotion);
  const finePointer = window.matchMedia('(pointer: fine)');
  const particles = screen.querySelector('.qy-title-particles');
  const particleCount = window.innerWidth >= 850 ? 32 : 16;
  const controller = new AbortController();
  const { signal } = controller;
  const previousFocus = document.activeElement;
  const covered = [...document.querySelectorAll('body > main, body > header, #bottom-nav')];
  const madeInert = covered.filter(element => !element.inert);
  let gotoTimer, parallaxFrame, sourceButton;
  let entering = false;
  let reduced = readReducedMotion();
  screen.querySelector('.qy-title-version').textContent = version || '';

  function showWordmark() {
    if (!wordmarkImage.naturalWidth) return;
    wordmarkImage.hidden = false;
    wordmarkImage.parentElement.classList.add('qy-title-has-wordmark');
  }
  wordmarkImage.addEventListener('load', showWordmark, { once: true, signal });
  if (wordmarkImage.complete) showWordmark();

  for (let index = 0; index < particleCount; index += 1) {
    const element = document.createElement('i');
    element.style.setProperty('--x', `${6 + (index * 41) % 89}%`);
    element.style.setProperty('--y', `${43 + (index * 23) % 50}%`);
    element.style.setProperty('--period', `${7 + (index * 3) % 11}s`);
    element.style.setProperty('--delay', `${-(index * 2.7) % 17}s`);
    particles.append(element);
  }

  function syncMotion() {
    screen.classList.toggle('qy-title-still', reduced || media.matches);
    screen.classList.toggle('qy-title-paused', document.hidden);
    if (document.hidden || reduced || media.matches) resetParallax();
  }

  function resetParallax() {
    cancelAnimationFrame(parallaxFrame);
    parallaxFrame = undefined;
    screen.style.removeProperty('--parallax-x');
    screen.style.removeProperty('--parallax-y');
  }

  function closePanel() {
    panel.hidden = true;
    enter.inert = menu.inert = false;
    sourceButton?.focus({ preventScroll: true });
  }

  function showPanel(button) {
    sourceButton = button;
    const type = button.dataset.titleMenu;
    screen.querySelector('h2').textContent = ({ settings: '遊戲設定', notices: '宗門公告', account: '修士身分' })[type] || button.textContent;
    panel.hidden = false;
    enter.inert = menu.inert = true;
    close.focus({ preventScroll: true });
    panelBody.replaceChildren();
    if (type === 'settings') {
      panelBody.innerHTML = `<label>遊戲音效 <input type="checkbox" data-title-audio></label>
        <label>音量 <input type="range" min="0" max="100" aria-label="音量"></label>
        <label>降低標題頁動態 <input type="checkbox" data-title-reduce></label>`;
      const audio = window.QAGameAudio;
      const audioToggle = panelBody.querySelector('[data-title-audio]');
      const volume = panelBody.querySelector('[type="range"]');
      const motionToggle = panelBody.querySelector('[data-title-reduce]');
      audioToggle.checked = audio?.preferences().enabled ?? false;
      volume.value = Math.round((audio?.preferences().volume ?? 0) * 100);
      audioToggle.disabled = volume.disabled = !audio;
      motionToggle.checked = reduced || media.matches;
      motionToggle.disabled = media.matches;
      audioToggle.onchange = () => {audio.setPreferences({ enabled: audioToggle.checked });if(audioToggle.checked)void audio.unlock();};
      volume.oninput = () => audio.setPreferences({ volume: Number(volume.value) / 100 });
      motionToggle.onchange = () => {
        reduced = motionToggle.checked;
        try { localStorage.setItem(saveKey, reduced ? '1' : '0'); } catch {}
        syncMotion();
      };
    } else if (type === 'account') {
      const identity = document.createElement('p');
      identity.textContent = user.isAnonymous ? '訪客身分' : user.displayName || 'Google 帳號';
      const signOut = document.createElement('button');
      signOut.type = 'button';
      signOut.textContent = '登出';
      signOut.onclick = onSignOut;
      const card = document.createElement('div');
      card.className = 'qy-title-identity';
      card.innerHTML = titleIcon('account') + '<div><small>青雲宗 · 修士名籍</small></div>';
      card.lastElementChild.append(identity);
      const status = document.createElement('small');
      status.textContent = user.isAnonymous ? '訪客模式' : '已登入';
      card.lastElementChild.append(status);
      const actions = document.createElement('div');
      actions.className = 'qy-title-panel-actions';
      signOut.className = 'qy-title-signout';
      const back = document.createElement('button');
      back.type = 'button';
      back.textContent = '返回';
      back.onclick = closePanel;
      actions.append(signOut, back);
      panelBody.append(card, actions);
    } else {
      const update = document.createElement('p');
      update.className = 'qy-title-notice';
      update.setAttribute('role', 'status');
      update.textContent = '正在讀取公告…';
      panelBody.append(update);
      Promise.resolve().then(getAnnouncement).then(message => {
        update.textContent = message || '目前沒有可顯示的公告。';
      }, () => { update.textContent = '暫時無法讀取公告。'; });
    }
  }

  madeInert.forEach(element => { element.inert = true; });
  document.body.append(screen);
  screen.addEventListener('error', event => {
    if (event.target.tagName === 'IMG') event.target.hidden = true;
  }, { capture: true, signal });
  enter.addEventListener('click', () => {
    if (entering) return;
    entering = true;
    screen.classList.add('qy-title-entering');
    enter.disabled = true;
    menu.inert = true;
    screen.setAttribute('aria-busy', 'true');
    onEntering?.();
    void window.QAGameAudio?.unlock();
    gotoTimer = setTimeout(onEnter, reduced || media.matches ? 0 : 220);
  }, { signal });
  menu.addEventListener('click', event => {
    const button = event.target.closest('[data-title-menu]');
    if (button && !entering) showPanel(button);
  }, { signal });
  close.addEventListener('click', closePanel, { signal });
  panel.addEventListener('click', event => { if (event.target === panel) closePanel(); }, { signal });
  screen.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      closePanel();
    }
    if (event.key !== 'Tab') return;
    const area = panel.hidden ? screen : panel;
    const controls = [...area.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
      .filter(element => !element.closest('[hidden], [inert]'));
    const first = controls[0], last = controls.at(-1);
    if (!first || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }, { signal });
  screen.addEventListener('pointermove', event => {
    if (entering || reduced || media.matches || document.hidden || !finePointer.matches || parallaxFrame != null) return;
    const x = event.clientX / window.innerWidth - .5;
    const y = event.clientY / window.innerHeight - .5;
    parallaxFrame = requestAnimationFrame(() => {
      parallaxFrame = undefined;
      screen.style.setProperty('--parallax-x', String(x));
      screen.style.setProperty('--parallax-y', String(y));
    });
  }, { passive: true, signal });
  screen.addEventListener('pointerleave', resetParallax, { signal });
  media.addEventListener('change', syncMotion, { signal });
  document.addEventListener('visibilitychange', syncMotion, { signal });
  syncMotion();
  enter.focus({ preventScroll: true });

  return {
    destroy() {
      clearTimeout(gotoTimer);
      resetParallax();
      controller.abort();
      screen.remove();
      madeInert.forEach(element => { element.inert = false; });
      if (previousFocus?.getClientRects().length) previousFocus.focus({ preventScroll: true });
    }
  };
}
