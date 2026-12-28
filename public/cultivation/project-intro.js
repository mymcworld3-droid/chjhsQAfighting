// 青雲問道：純前端的專案導覽。與登入、新手任務及 AI / D1 完全分離。
export const INTRO_KEY = 'qingyun:project-intro:v1';
const ARRIVAL_KEY = 'qingyun:first-visit:v1';
const SEEN = 'seen';
const scene = (title, copy, markup) => Object.freeze({ title, copy, markup });
const reveal = (html, delay = 0, motion = 'rise', cls = '') =>
  `<div class="qyi-reveal ${cls}" data-reveal="${motion}" data-delay="${delay}">${html}</div>`;
const seal = (text, cls = '') => `<span class="qyi-seal ${cls}">${text}</span>`;
const arrow = () => '<span class="qyi-connector" aria-hidden="true"></span>';
const question = (label, topic, cls = '') =>
  `<div class="qyi-question ${cls}"><small>${label}</small><strong>${topic}</strong><i></i><i></i></div>`;
const ring = (text, sub, cls = '') =>
  `<div class="qyi-oracle ${cls}"><i></i><i></i><div><b>${text}</b><small>${sub}</small></div></div>`;

export const INTRO_SCENES = Object.freeze([
  scene('認識你的學習', '每一次作答，都讓系統更了解你的學習狀況。', `
    <div class="qyi-flow">
      <div class="qyi-column qyi-answer-column">
        ${reveal('<span class="qyi-answer-label">觀念練習</span><b>✓</b><small>答對</small>', 100, 'rise', 'qyi-answer')}
        ${reveal('<span class="qyi-answer-label">應用練習</span><b>✓</b><small>答對</small>', 450, 'rise', 'qyi-answer')}
        ${reveal('<span class="qyi-answer-label">進階練習</span><b>×</b><small>待加強</small>', 800, 'rise', 'qyi-answer qyi-warm')}
      </div>
      ${reveal(arrow(), 1050, 'sweep', 'qyi-link')}
      ${reveal(ring('學', '學習模型'), 1400, 'bloom', 'qyi-model')}
    </div>`),
  scene('小觀念拆解', '細緻拆解知識觀念，找出你的學習弱點。', `
    <div class="qyi-knowledge">
      ${reveal(seal('圓周運動'), 0, 'bloom', 'qyi-root')}
      <div class="qyi-branches">
        ${reveal(seal('向心力'), 550, 'rise', 'qyi-branch')}
        ${reveal(seal('能量守恆'), 800, 'rise', 'qyi-branch')}
        ${reveal(seal('速度'), 1050, 'rise', 'qyi-branch')}
        ${reveal(seal('張力', 'qyi-warm') + '<span class="qyi-weak-mark">待加強</span>', 1400, 'bloom', 'qyi-branch qyi-branch-weak')}
      </div>
    </div>`),
  scene('個人化出題', '針對弱點量身出題，讓每一次練習更有方向。', `
    <div class="qyi-flow">
      ${reveal(seal('張力', 'qyi-warm') + '<small class="qyi-weak-mark">待加強觀念</small>', 150, 'bloom', 'qyi-target')}
      ${reveal(arrow(), 550, 'sweep', 'qyi-link')}
      <div class="qyi-column qyi-practice">
        ${reveal(question('基礎', '受力分析'), 850, 'rise')}
        ${reveal(question('鞏固', '最高點張力'), 1200, 'rise')}
        ${reveal(question('挑戰', '能量與張力'), 1550, 'rise')}
      </div>
    </div>`),
  scene('智慧間隔複習', '智慧安排間隔複習，讓所學真正留下。', `
    <div class="qyi-review">
      ${reveal('<div class="qyi-review-line"></div>', 300, 'sweep', 'qyi-review-track')}
      ${[1,3,7].map((day, i) => reveal(`<small>第 ${day} 天</small><b>✓</b><span>觀念複習</span>`, 550 + i*430, 'bloom', 'qyi-review-day')).join('')}
    </div>`),
  scene('AI 與豐富題庫', 'AI 動態生成與豐富題庫，提供源源不絕的練習。', `
    <div class="qyi-flow qyi-bank-flow">
      <div class="qyi-column qyi-sources">
        ${reveal(seal('AI') + '<small>Flash-Lite</small>', 100, 'bloom', 'qyi-source')}
        ${reveal(seal('庫') + '<small>既有題庫</small>', 450, 'bloom', 'qyi-source')}
      </div>
      ${reveal(arrow(), 850, 'sweep', 'qyi-link')}
      <div class="qyi-fan">
        ${reveal(question('練習題', '數學'), 1100, 'rise', 'qyi-fan-card')}
        ${reveal(question('練習題', '物理'), 1350, 'rise', 'qyi-fan-card')}
        ${reveal(question('練習題', '化學'), 1600, 'rise', 'qyi-fan-card')}
      </div>
    </div>`),
  scene('多重品質把關', '從題目生成到呈現，多重檢查，層層把關。', `
    <div class="qyi-gates">
      ${['格式與結構','內容合理性','重複與品質'].map((label, i) => reveal(`<div class="qyi-gate"><i></i><b>✓</b><span>${label}</span></div>`, 250 + i*540, 'bloom', 'qyi-gate-wrap')).join('')}
      ${reveal('<div class="qyi-quality-result">通過檢查的題目</div>', 1950, 'rise', 'qyi-gate-result')}
    </div>`),
  scene('專屬問道助手', '最後，一位真正屬於你的學習助手。', `
    <div class="qyi-assistant">
      ${reveal('<span>學習紀錄</span>', 100, 'rise', 'qyi-satellite qyi-sat-a')}
      ${reveal('<span>知識觀念</span>', 420, 'rise', 'qyi-satellite qyi-sat-b')}
      ${reveal('<span>個人弱點</span>', 740, 'rise', 'qyi-satellite qyi-sat-c')}
      ${reveal(ring('問', '問道助手', 'qyi-assistant-oracle'), 1150, 'bloom', 'qyi-assistant-core')}
      ${reveal('<span class="qyi-wordmark">青雲問道 · 以學入道</span>', 1850, 'rise', 'qyi-signature')}
    </div>`)
]);

let current = null;
let seenThisPage = false;

// Read only the old onboarding marker: returning players won't be interrupted.
// The intro has a separate versioned key and never writes arrival state.
export function shouldShowProjectIntro(storage, search = '') {
  if (new URLSearchParams(search).get('qa') === '1') return false;
  try { return storage?.getItem(INTRO_KEY) !== SEEN && !storage?.getItem(ARRIVAL_KEY); }
  catch (_) { return true; }
}
function getStorage() { try { return window.localStorage; } catch (_) { return null; } }
function remember() {
  seenThisPage = true;
  try { getStorage()?.setItem(INTRO_KEY, SEEN); } catch (_) {}
}
function motionReduced() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}
function animation(el, frames, options) {
  if (typeof el.animate !== 'function') return null;
  try { return el.animate(frames, options); } catch (_) { return null; }
}
const easing = 'cubic-bezier(.22,.8,.22,1)';
const entrance = {
  rise: [{ opacity: 0, transform: 'translateY(19px) scale(.97)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }],
  bloom: [{ opacity: 0, transform: 'scale(.74)', filter: 'blur(5px)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }],
  sweep: [{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0)' }]
};

export function openProjectIntro({ source = 'settings' } = {}) {
  if (current) return current.promise;
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  // If an unsupported browser cannot provide a real modal, fail open to title.
  if (typeof dialog.showModal !== 'function') return Promise.resolve(false);
  dialog.id = 'qy-project-intro';
  dialog.setAttribute('aria-labelledby', 'qyi-title');
  dialog.innerHTML = `
    <div class="qyi-background" aria-hidden="true"></div>
    <div class="qyi-shell">
      <header class="qyi-header"><div class="qyi-brand">青雲問道 <span>·</span> 以學入道</div>
        <button type="button" class="qyi-skip" data-intro-skip>${source === 'first' ? '跳過介紹' : '關閉介紹'}</button></header>
      <section class="qyi-stage" data-intro-stage></section>
      <footer class="qyi-footer">
        <div class="qyi-progress" role="group" aria-label="介紹進度"></div>
        <button type="button" class="qyi-next" data-intro-next disabled>動畫播放中</button>
        <span class="qyi-sr" role="status" data-intro-status></span>
      </footer>
    </div>`;
  document.body.append(dialog);
  try { dialog.showModal(); } catch (_) { dialog.remove(); return Promise.resolve(false); }
  const stage = dialog.querySelector('[data-intro-stage]');
  const next = dialog.querySelector('[data-intro-next]');
  const skip = dialog.querySelector('[data-intro-skip]');
  const status = dialog.querySelector('[data-intro-status]');
  const progress = dialog.querySelector('.qyi-progress');
  let index = 0, phase = 'enter', generation = 0, activeAnimations = [];
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  current = { promise };

  function cancelAnimations() {
    for (const a of activeAnimations) a.cancel();
    activeAnimations = [];
  }
  async function play(items) {
    activeAnimations = items.filter(Boolean);
    await Promise.allSettled(activeAnimations.map(a => a.finished));
  }
  function finish(completed) {
    if (phase === 'closed') return;
    phase = 'closed';
    ++generation;
    cancelAnimations();
    if (source === 'first') remember();
    dialog.close();
    dialog.remove();
    current = null;
    if (previousFocus?.isConnected && previousFocus.getClientRects().length) previousFocus.focus({ preventScroll: true });
    resolve(completed);
  }
  async function close(completed = false) {
    if (phase === 'closing' || phase === 'closed') return;
    phase = 'closing';
    ++generation;
    next.disabled = true;
    skip.disabled = true;
    cancelAnimations();
    await play([animation(dialog, [{ opacity: 1 }, { opacity: 0 }], {
      duration: motionReduced() ? 50 : 320, easing: 'ease-in', fill: 'forwards'
    })]);
    finish(completed);
  }
  function updateProgress() {
    progress.setAttribute('aria-label', `第 ${index + 1} 幕，共 ${INTRO_SCENES.length} 幕`);
    progress.innerHTML = INTRO_SCENES.map((_, i) =>
      `<span class="${i === index ? 'is-current' : i < index ? 'is-done' : ''}" ${i === index ? 'aria-current="step"' : ''}></span>`).join('');
  }
  async function showScene() {
    const serial = ++generation;
    phase = 'enter';
    next.disabled = true;
    next.textContent = '動畫播放中';
    stage.setAttribute('aria-busy', 'true');
    dialog.dataset.phase = phase;
    dialog.dataset.scene = String(index + 1);
    const {title, copy, markup} = INTRO_SCENES[index];
    stage.innerHTML = `<div class="qyi-art" aria-hidden="true">${markup}</div>
      <div class="qyi-copy"><h1 id="qyi-title">${title}</h1><p>${copy}</p></div>`;
    updateProgress();
    const reduced = motionReduced();
    const animations = [...stage.querySelectorAll('[data-reveal]')].map(el => animation(
      el, reduced ? [{opacity:0},{opacity:1}] : (entrance[el.dataset.reveal] || entrance.rise),
      { duration: reduced ? 80 : 670, delay: reduced ? 0 : Number(el.dataset.delay), easing, fill: 'both' }
    ));
    animations.push(animation(stage.querySelector('.qyi-copy'),
      reduced ? [{opacity:0},{opacity:1}] : entrance.rise,
      { duration: reduced ? 80 : 680, delay: reduced ? 0 : 240, easing, fill: 'both' }));
    await play(animations);
    if (serial !== generation || phase !== 'enter') return;
    // The actual Web Animations promises, not a guessed transition timeout,
    // unlock navigation. Cancellation by skip/close cannot unlock stale scenes.
    cancelAnimations();
    phase = 'ready';
    dialog.dataset.phase = phase;
    stage.setAttribute('aria-busy', 'false');
    next.disabled = false;
    next.textContent = index < INTRO_SCENES.length - 1 ? '下一幕' :
      source === 'first' ? '進入青雲問道' : source === 'admin' ? '返回管理後台' : '返回設定';
    status.textContent = `第 ${index+1} 幕動畫完成，可以繼續。`;
  }
  async function advance() {
    if (phase !== 'ready') return;
    if (index === INTRO_SCENES.length - 1) { await close(true); return; }
    phase = 'exit';
    dialog.dataset.phase = phase;
    next.disabled = true;
    next.textContent = '轉場中';
    stage.setAttribute('aria-busy', 'true');
    const serial = ++generation;
    await play([animation(stage, motionReduced() ? [{opacity:1},{opacity:0}] :
      [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-13px)' }],
      {duration: motionReduced() ? 60 : 400, easing: 'ease-in', fill:'forwards'})]);
    if (serial !== generation || phase !== 'exit') return;
    // Cancel the exit and replace the content in the same task, before paint.
    cancelAnimations();
    ++index;
    await showScene();
  }
  next.addEventListener('click', () => void advance());
  skip.addEventListener('click', () => void close());
  dialog.addEventListener('cancel', event => { event.preventDefault(); void close(); });
  dialog.addEventListener('close', () => finish(false));
  dialog.addEventListener('keydown', event => {
    // Avoid key-repeat skipping a scene just as the next button unlocks.
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    event.stopPropagation();
  });
  skip.focus({ preventScroll: true });
  void showScene();
  return promise;
}

export function playFirstProjectIntro() {
  if (seenThisPage || !shouldShowProjectIntro(getStorage(), window.location.search)) return Promise.resolve(false);
  return openProjectIntro({ source: 'first' });
}

export function bindProjectIntroEntries() {
  const admin = document.getElementById('admin-project-intro-preview');
  admin?.addEventListener('click', () => {
    if (window.getCurrentUserData?.()?.isAdmin !== true) return;
    void openProjectIntro({ source: 'admin' });
  });
  document.getElementById('settings-project-intro-preview')?.addEventListener('click', () => {
    void openProjectIntro({ source: 'settings' });
  });
}
