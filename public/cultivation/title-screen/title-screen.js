import { titleArt } from './title-assets.js';

const artwork = ([layer, landscape, portrait]) => `<picture class="qy-title-${layer}">
  ${portrait ? `<source media="(orientation: portrait)" srcset="${portrait}">` : ''}
  <img src="${landscape}" alt="" decoding="async"${layer === 'palace' ? ' fetchpriority="high"' : ''}>
</picture>`;
const { sword, wordmark } = titleArt;
const reducedMotion = '(prefers-reduced-motion: reduce)';
const saveKey = 'qingyun-title-reduced-motion';

function readReducedMotion() {
  try { return localStorage.getItem(saveKey) === '1'; }
  catch { return false; }
}

export function mountTitleScreen({ user, onEnter, onSignOut, getAnnouncement, version }) {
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
    <div class="qy-title-action"><button type="button" data-title-enter><span>踏入青雲</span></button></div>
    <footer class="qy-title-footer" aria-label="標題頁選單">
      <button type="button" data-title-menu="settings">設定</button>
      <button type="button" data-title-menu="notices">公告</button>
      <button type="button" data-title-menu="account">帳號</button>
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
    screen.querySelector('h2').textContent = button.textContent;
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
      panelBody.append(identity, signOut);
    } else {
      const update = document.createElement('p');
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
  window.QAGameAudio?.beginTitle?.();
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
    window.QAGameAudio?.endTitle?.();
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
      window.QAGameAudio?.endTitle?.();
      clearTimeout(gotoTimer);
      resetParallax();
      controller.abort();
      screen.remove();
      madeInert.forEach(element => { element.inert = false; });
      if (previousFocus?.getClientRects().length) previousFocus.focus({ preventScroll: true });
    }
  };
}
