import { titleArt } from './title-assets.js';

const artwork = ([layer, landscape, portrait]) => `<picture class="qy-title-${layer}">
  ${portrait ? `<source media="(orientation: portrait)" srcset="${portrait}">` : ''}
  <img src="${landscape}" alt="" decoding="async"${layer === 'palace' ? ' fetchpriority="high"' : ''}>
</picture>`;
const { sword, wordmark } = titleArt;
const reducedMotion = '(prefers-reduced-motion: reduce)';
const saveKey = 'qingyun-title-reduced-motion';
// Keep the CSS reveal timeline and the interaction gate in agreement.
export const TITLE_INTRO_DURATION = 3600;
export const TITLE_EXIT_DURATION = 620;
const LOADING_DISSOLVE_MS = 340;
const INTRO_ASSET_DEADLINE = 800;
const AUTH_EXIT_MS = 150;
const AUTH_REVEAL_MS = 420;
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
  screen.tabIndex = -1;
  screen.classList.add('qy-title-intro');
  screen.dataset.titleIntro = 'preparing';
  screen.dataset.titleIntroArt = 'existing-assets';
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
      <div class="qy-title-intro-veil" aria-hidden="true">
        <img class="qy-title-intro-cloud qy-title-intro-cloud-left" src="assets/cloud-left.png" alt="" decoding="async" draggable="false">
        <img class="qy-title-intro-cloud qy-title-intro-cloud-right" src="assets/cloud-right.png" alt="" decoding="async" draggable="false">
      </div>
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
  let gotoTimer, loaderFadeFrame, loaderFadeTimer, finishLoadingFade, parallaxFrame, sourceButton;
  let entering = false, authenticating = false, authGeneration = 0, authUser = user;
  let guestEntryRequested = false;
  let authPending = pending, pendingTimer, identityName = '';
  let reduced = readReducedMotion();
  let introReady = false, introStarted = false, introTimer, introAssetTimer, introFrame, introStartFrame;
  let authVisualBusy = false, authSwapTimer, authRevealTimer, commitAuthVisual, visualMode;
  function syncControlLocks() {
    action.inert = menu.inert = !introReady || authVisualBusy || !panel.hidden || entering;
  }
  function focusTitleAction() {
    if (!introReady || authVisualBusy || !panel.hidden || entering || document.hidden) return;
    const target = authPending ? menu.querySelector('button') : authUser ? enter : login;
    if (target && !target.disabled && !target.hidden) target.focus({ preventScroll: true });
  }
  function clearAuthVisualTimers() {
    clearTimeout(authSwapTimer);
    clearTimeout(authRevealTimer);
    action.classList.remove('qy-title-auth-leaving', 'qy-title-auth-arriving');
  }
  function finishAuthVisual() {
    clearAuthVisualTimers();
    const commit = commitAuthVisual;
    commitAuthVisual = undefined;
    commit?.();
    authVisualBusy = false;
    syncControlLocks();
    focusTitleAction();
  }
  function finishIntro() {
    if (introReady || signal.aborted) return;
    introReady = true;
    clearTimeout(introAssetTimer);
    clearTimeout(introTimer);
    cancelAnimationFrame(introFrame);
    cancelAnimationFrame(introStartFrame);
    screen.classList.remove('qy-title-intro', 'qy-title-intro-playing');
    screen.dataset.titleIntro = 'ready';
    syncControlLocks();
    focusTitleAction();
  }
  function startIntro() {
    if (introReady || introStarted || signal.aborted) return;
    if (reduced || media.matches || document.hidden) { finishIntro(); return; }
    const images = [...screen.querySelectorAll('.qy-title-art img, #qy-title-name img')];
    const waiting = images.filter(img => !img.complete);
    let remaining = waiting.length;
    const begin = () => {
      if (introReady || introStarted || signal.aborted) return;
      introStarted = true;
      clearTimeout(introAssetTimer);
      // A committed initial frame prevents the first paint from flashing the
      // completed scene. Never wait indefinitely for an image or decoder.
      introFrame = requestAnimationFrame(() => {
        introStartFrame = requestAnimationFrame(() => {
          if (introReady || signal.aborted) return;
          screen.classList.add('qy-title-intro-playing');
          screen.dataset.titleIntro = 'playing';
          introTimer = setTimeout(finishIntro, TITLE_INTRO_DURATION);
        });
      });
    };
    for (const img of waiting) {
      if (img !== wordmarkImage) img.classList.add('qy-title-image-waiting');
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (introStarted && img.classList.contains('qy-title-intro-cloud')) img.hidden = true;
        img.classList.remove('qy-title-image-waiting');
        if (--remaining === 0) begin();
      };
      img.addEventListener('load', settle, { once: true, signal });
      img.addEventListener('error', settle, { once: true, signal });
      if (img.complete) settle();
    }
    if (!remaining) begin();
    else if (!introStarted) introAssetTimer = setTimeout(begin, INTRO_ASSET_DEADLINE);
  }
  function setStatus(message = '') { authStatus.textContent = message; }
  function setIdentity(name) {
    if (!authUser) return;
    identityName = name || authUser.displayName || '道友';
    if (!entering) setStatus(authUser.isAnonymous ? '訪客修行' : `歡迎歸來，${identityName}`);
  }
  function finishEntryMotion() {
    clearTimeout(gotoTimer);
    gotoTimer = undefined;
    if (entering && !signal.aborted) onEnter?.();
  }
  function fadeToLoader() {
    if (reduced || media.matches || document.hidden || signal.aborted) return Promise.resolve();
    screen.classList.add('qy-title-loading-handoff');
    return new Promise(resolve => {
      let elapsed = 0, previousFrame;
      finishLoadingFade = () => {
        cancelAnimationFrame(loaderFadeFrame);
        clearTimeout(loaderFadeTimer);
        screen.style.opacity = '0';
        finishLoadingFade = undefined;
        resolve();
      };
      // Start at the first painted frame. A late image decode cannot consume
      // the whole dissolve before the browser has drawn the loader.
      const fadeFrame = now => {
        if (previousFrame !== undefined) elapsed += Math.min(now - previousFrame, 64);
        previousFrame = now;
        const progress = Math.min(elapsed / LOADING_DISSOLVE_MS, 1);
        screen.style.opacity = String(1 - progress * progress * (3 - 2 * progress));
        if (progress === 1) finishLoadingFade();
        else loaderFadeFrame = requestAnimationFrame(fadeFrame);
      };
      loaderFadeFrame = requestAnimationFrame(fadeFrame);
      loaderFadeTimer = setTimeout(finishLoadingFade, 900);
    });
  }
  function requestEnter() {
    if (!introReady || authVisualBusy) return;
    if (entering || !authUser || authPending) return;
    entering = true;
    screen.classList.add('qy-title-entering');
    enter.disabled = true;
    syncControlLocks();
    screen.setAttribute('aria-busy', 'true');
    onEntering?.();
    void window.QAGameAudio?.unlock();
    gotoTimer = setTimeout(finishEntryMotion, reduced || media.matches || document.hidden ? 0 : TITLE_EXIT_DURATION);
  }
  function setAuthState(person, { pending: checking = false } = {}) {
    const enterAsGuest = guestEntryRequested && !checking && person?.isAnonymous === true && !!person.uid;
    guestEntryRequested = false;
    authGeneration += 1;
    clearTimeout(pendingTimer);
    clearTimeout(gotoTimer);
    gotoTimer = undefined;
    finishLoadingFade?.();
    authUser = person || null;
    identityName = '';
    authPending = checking;
    authenticating = entering = false;
    screen.classList.remove('qy-title-entering', 'qy-title-loading-handoff');
    screen.style.removeProperty('opacity');
    screen.removeAttribute('aria-busy');
    panel.hidden = true;
    clearAuthVisualTimers();
    commitAuthVisual = undefined;
    const generation = authGeneration;
    const nextMode = checking ? 'checking' : authUser ? 'signed-in' : 'signed-out';
    const animate = !enterAsGuest && introReady && !reduced && !media.matches && !document.hidden && visualMode && visualMode !== nextMode;
    const render = () => {
      if (generation !== authGeneration || signal.aborted) return;
      visualMode = nextMode;
      screen.classList.toggle('qy-title-signed-out', !authUser);
      enter.hidden = !authUser || checking || enterAsGuest;
      login.hidden = guest.hidden = !!authUser || checking;
      enter.disabled = login.disabled = guest.disabled = false;
      if (checking) {
        setStatus('正在確認帳號身分…');
        pendingTimer = setTimeout(() => { if (authPending) setStatus('帳號驗證尚未完成，請確認網路連線或重新整理。'); }, 15000);
      } else if (enterAsGuest) setStatus('訪客身分已確認，正在進入宗門…');
      else if (authUser) setIdentity(identityName);
      else setStatus('');
    };
    if (!animate) {
      render();
      authVisualBusy = false;
      syncControlLocks();
      if (enterAsGuest) requestEnter();
      else focusTitleAction();
      return;
    }
    authVisualBusy = true;
    syncControlLocks();
    commitAuthVisual = render;
    action.classList.add('qy-title-auth-leaving');
    authSwapTimer = setTimeout(() => {
      if (generation !== authGeneration || signal.aborted) return;
      action.classList.remove('qy-title-auth-leaving');
      commitAuthVisual = undefined;
      render();
      action.classList.add('qy-title-auth-arriving');
      authRevealTimer = setTimeout(finishAuthVisual, AUTH_REVEAL_MS);
    }, AUTH_EXIT_MS);
  }
  async function authenticate(task, { enterAsGuest = false } = {}) {
    if (!introReady || authVisualBusy || authPending || authUser || authenticating || typeof task !== 'function') return;
    const generation = authGeneration;
    authenticating = true;
    guestEntryRequested = enterAsGuest;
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
          guestEntryRequested = false;
          login.disabled = guest.disabled = false;
          setStatus('帳號驗證尚未完成，請確認網路或重新登入。');
        }, 15000);
      }
    } catch (error) {
      if (generation === authGeneration) setStatus(error?.code === 'auth/popup-blocked' ? '瀏覽器阻擋登入視窗，請允許彈出視窗後重試。' : '登入未完成，請再試一次。');
    } finally {
      if (generation === authGeneration && !awaitingObserver) {
        authenticating = false;
        guestEntryRequested = false;
        login.disabled = guest.disabled = false;
      }
    }
  }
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
    if (document.hidden || reduced || media.matches) {
      resetParallax();
      finishIntro();
      if (authVisualBusy) finishAuthVisual();
      if (gotoTimer !== undefined) finishEntryMotion();
      finishLoadingFade?.();
    }
  }

  function resetParallax() {
    cancelAnimationFrame(parallaxFrame);
    parallaxFrame = undefined;
    screen.style.removeProperty('--parallax-x');
    screen.style.removeProperty('--parallax-y');
  }

  function closePanel() {
    panel.hidden = true;
    syncControlLocks();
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
  guest.addEventListener('click', () => void authenticate(onGuest, { enterAsGuest:true }), { signal });
  enter.addEventListener('click', requestEnter, { signal });
  menu.addEventListener('click', event => {
    const button = event.target.closest('[data-title-menu]');
    if (button && introReady && !authVisualBusy && !entering) showPanel(button);
  }, { signal });
  close.addEventListener('click', closePanel, { signal });
  panel.addEventListener('click', event => { if (event.target === panel) closePanel(); }, { signal });
  screen.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !introReady) {
      event.preventDefault();
      finishIntro();
      return;
    }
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
    if (!introReady || entering || reduced || media.matches || document.hidden || !finePointer.matches || parallaxFrame != null) return;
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
  setAuthState(user, { pending });
  syncMotion();
  if (!introReady) screen.focus({ preventScroll: true });
  startIntro();

  return {
    setAuthState, setIdentity, setStatus, fadeToLoader,
    destroy() {
      authGeneration += 1;
      clearTimeout(pendingTimer);
      clearTimeout(gotoTimer);
      gotoTimer = undefined;
      finishLoadingFade?.();
      clearTimeout(introTimer);
      clearTimeout(introAssetTimer);
      clearAuthVisualTimers();
      commitAuthVisual = undefined;
      cancelAnimationFrame(introFrame);
      cancelAnimationFrame(introStartFrame);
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
