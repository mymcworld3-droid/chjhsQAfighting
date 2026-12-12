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

export function mountTitleScreen({ user = null, pending = false, onLogin, onGuest, onEntering, onEnter, onSignOut, getAnnouncement, version }) {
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
    <div class="qy-title-action">
      <button type="button" data-title-enter hidden><span>踏入青雲</span></button>
      <button type="button" id="fv-login" data-title-login hidden><img class="qy-title-google-mark" src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" aria-hidden="true"><span>使用 Google 登入</span></button>
      <button type="button" id="${new URLSearchParams(location.search).get('qa') === '1' ? 'btn-anonymous-login' : 'fv-start'}" data-title-guest hidden>免註冊，開始修行</button>
      <p class="qy-title-auth-status" data-title-status role="status" aria-live="polite"></p>
    </div>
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
  const action = screen.querySelector('.qy-title-action');
  const login = screen.querySelector('[data-title-login]');
  const guest = screen.querySelector('[data-title-guest]');
  const authStatus = screen.querySelector('[data-title-status]');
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
  let entering = false, authenticating = false, authGeneration = 0, authUser = user;
  let authPending = pending, pendingTimer, identityName = '';
  function setStatus(message = '') { authStatus.textContent = message; }
  function setIdentity(name) {
    if (!authUser) return;
    identityName = name || authUser.displayName || '道友';
    if (!entering) setStatus(authUser.isAnonymous ? '訪客修行' : `歡迎歸來，${identityName}`);
  }
  function setAuthState(person, { pending: checking = false } = {}) {
    authGeneration += 1;
    clearTimeout(pendingTimer);
    clearTimeout(gotoTimer);
    authUser = person || null;
    identityName = '';
    authPending = checking;
    authenticating = entering = false;
    screen.classList.remove('qy-title-entering');
    screen.classList.toggle('qy-title-signed-out', !authUser);
    screen.removeAttribute('aria-busy');
    panel.hidden = true;
    action.inert = menu.inert = false;
    enter.hidden = !authUser || checking;
    login.hidden = guest.hidden = !!authUser || checking;
    enter.disabled = login.disabled = guest.disabled = false;
    if (checking) {
      setStatus('正在確認帳號身分…');
      pendingTimer = setTimeout(() => { if (authPending) setStatus('帳號驗證尚未完成，請確認網路連線或重新整理。'); }, 15000);
    } else if (authUser) {
      setIdentity();
      enter.focus({ preventScroll: true });
    } else {
      setStatus('');
      login.focus({ preventScroll: true });
    }
  }
  async function authenticate(task) {
    if (authPending || authUser || authenticating || typeof task !== 'function') return;
    const generation = authGeneration;
    authenticating = true;
    login.disabled = guest.disabled = true;
    setStatus('正在確認帳號身分…');
    void window.QAGameAudio?.unlock();
    let awaitingObserver = false;
    try {
      const result = await task();
      if (generation !== authGeneration) return;
      if (!result?.user) setStatus('登入未完成，請再試一次。');
      else {
        awaitingObserver = true;
        // Only the Firebase observer may authorize the transition. Keep controls
        // locked if the popup resolves before the observer fires.
        pendingTimer = setTimeout(() => {
          if (generation !== authGeneration) return;
          authenticating = false;
          login.disabled = guest.disabled = false;
          setStatus('帳號驗證尚未完成，請確認網路或重新登入。');
        }, 15000);
      }
    } catch (error) {
      if (generation === authGeneration) setStatus(error?.code === 'auth/popup-blocked' ? '瀏覽器阻擋登入視窗，請允許彈出視窗後重試。' : '登入未完成，請再試一次。');
    } finally {
      if (generation === authGeneration && !awaitingObserver) {
        authenticating = false;
        login.disabled = guest.disabled = false;
      }
    }
  }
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
    action.inert = menu.inert = false;
    sourceButton?.focus({ preventScroll: true });
  }

  function showPanel(button) {
    sourceButton = button;
    const type = button.dataset.titleMenu;
    screen.querySelector('h2').textContent = ({ settings: '遊戲設定', notices: '宗門公告', account: '修士身分' })[type] || button.textContent;
    panel.hidden = false;
    action.inert = menu.inert = true;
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
      if (!authUser) {
        const info = document.createElement('p');
        info.className = 'qy-title-notice';
        info.textContent = authPending ? '正在確認帳號身分。' : '尚未登入。請返回標題頁，選擇 Google 登入或訪客修行。';
        const back = document.createElement('button');
        back.type = 'button';
        back.textContent = '返回';
        back.onclick = closePanel;
        panelBody.append(info, back);
        return;
      }
      const identity = document.createElement('p');
      identity.textContent = authUser.isAnonymous ? '訪客身分' : identityName || authUser.displayName || 'Google 帳號';
      const signOut = document.createElement('button');
      signOut.type = 'button';
      signOut.textContent = '登出';
      signOut.onclick = async () => {
        signOut.disabled = true;
        try { await onSignOut?.(); }
        catch (_) { if (signOut.isConnected) { signOut.disabled = false; status.textContent = '登出未完成，請重試。'; } }
      };
      const card = document.createElement('div');
      card.className = 'qy-title-identity';
      card.innerHTML = titleIcon('account') + '<div><small>青雲宗 · 修士名籍</small></div>';
      card.lastElementChild.append(identity);
      const status = document.createElement('small');
      status.textContent = authUser.isAnonymous ? '訪客模式' : '已登入';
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
      if (!authUser) {
        update.textContent = '登入後即可查看宗門公告。';
        return;
      }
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
  login.addEventListener('click', () => void authenticate(onLogin), { signal });
  guest.addEventListener('click', () => void authenticate(onGuest), { signal });
  enter.addEventListener('click', () => {
    if (entering || !authUser || authPending) return;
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
  setAuthState(user, { pending });

  return {
    setAuthState, setIdentity, setStatus,
    destroy() {
      authGeneration += 1;
      clearTimeout(pendingTimer);
      clearTimeout(gotoTimer);
      resetParallax();
      controller.abort();
      screen.remove();
      madeInert.forEach(element => { element.inert = false; });
      if (previousFocus?.getClientRects().length) previousFocus.focus({ preventScroll: true });
    }
  };
}

// One scene is mounted before Firebase finishes initializing; the auth core
// supplies actions once available and adopts this same scene after verification.
export function mountUnifiedTitleScreen(version) {
  const dispatch = (name, ...args) => window.QATitleEntryActions?.[name]?.(...args);
  return mountTitleScreen({
    pending: true, version,
    onLogin: () => dispatch('login'),
    onGuest: () => dispatch('guest'),
    onSignOut: () => dispatch('signOut'),
    getAnnouncement: () => dispatch('announcement'),
    onEntering: () => dispatch('entering'),
    onEnter: () => dispatch('enter')
  });
}
