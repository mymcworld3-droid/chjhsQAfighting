// 境界突破反饋：只在本次遊戲過程中真正跨過境界門檻時觸發。
(function () {
  'use strict';

  const CSS_HREF = 'realm-breakthrough-feedback.css';
  const REALMS = [
    { name: '凡人', sub: '初入仙途', need: 0 },
    { name: '煉氣', sub: '一層', need: 1 },
    { name: '煉氣', sub: '二層', need: 5 },
    { name: '煉氣', sub: '三層', need: 9 },
    { name: '煉氣', sub: '四層', need: 13 },
    { name: '煉氣', sub: '五層', need: 17 },
    { name: '築基', sub: '初期', need: 20 },
    { name: '築基', sub: '中期', need: 40 },
    { name: '築基', sub: '後期', need: 60 },
    { name: '金丹', sub: '丹成一品', need: 80 },
    { name: '元嬰', sub: '元嬰出竅', need: 120 },
    { name: '化神', sub: '神念通天', need: 240 },
    { name: '煉虛', sub: '虛空悟道', need: 480 },
    { name: '合體', sub: '天地合一', need: 840 },
    { name: '渡劫', sub: '雷劫問道', need: 1320 },
    { name: '半仙', sub: '仙門在望', need: 1920 },
    { name: '真仙', sub: '榜上仙位', need: 1920 }
  ];

  let initialized = false;
  let lastRealmIndex = 0;
  let activeFeedback = null, lastOwner=null, pendingPromotion=null;
  const playedPromotions=new Set();
  const taughtFoundation=new Set();
  let pendingDungeonGuide=null, dungeonGuide=null;
  const owner=()=>window.getRealmUserUid?.()||null;
  function blocked(){return !!(document.hidden||window.isXiuxianBattleBusy?.()||window.isSoloCultivationFeedbackActive?.()||document.getElementById('xiuxian-story-layer')||document.getElementById('opportunity-overlay')||document.getElementById('dongtian-overlay')||document.getElementById('newbie-tutorial-layer'));}
  function summaryMarkup(s){
    if(!s)return '';
    const rows=[];
    if(Number.isFinite(s.scoreBefore)&&Number.isFinite(s.scoreAfter)&&s.scoreBefore!==s.scoreAfter)rows.push('有效修為 '+s.scoreBefore+' → '+s.scoreAfter);
    if(Number.isFinite(s.reserveBefore)&&Number.isFinite(s.reserveAfter)&&s.reserveBefore!==s.reserveAfter)rows.push('暫存修為 '+s.reserveBefore+' → '+s.reserveAfter);
    if(Number.isFinite(s.hpBonusDelta)&&s.hpBonusDelta>0)rows.push('境界生命上限加成 +'+s.hpBonusDelta);
    const unlocks=Array.isArray(s.unlocked)?s.unlocked.filter(n=>['武器副本','五仙問鼎','每日閉關','問道試煉','武器修煉'].includes(n)):[];
    return rows.length||unlocks.length?'<div class="realm-breakthrough-results">'+rows.map(v=>'<p>'+escapeHtml(v)+'</p>').join('')+(unlocks.length?'<h3>新玩法解鎖</h3>'+unlocks.map(v=>'<p>'+escapeHtml(v)+'</p>').join(''):'')+'</div>':'';
  }
  // Only a confirmed first foundation promotion queues this tutorial.
  // No ticket is spent and no battle is started by the tutorial itself.
  function showDungeonGuide(uid){
    if(uid!==owner()||blocked()||activeFeedback||dungeonGuide||!document.getElementById('page-path')?.classList.contains('active-page'))return;
    const key='qingyun:weapon-dungeon-guide:v1:'+uid;
    try{if(localStorage.getItem(key)==='done'){pendingDungeonGuide=null;return;}}catch(_){}
    if(taughtFoundation.has(uid)){pendingDungeonGuide=null;return;}
    const panel=document.createElement('div'),previousFocus=document.activeElement;
    panel.id='foundation-dungeon-guide';
    panel.className='foundation-dungeon-guide';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','foundation-guide-title');
    panel.innerHTML=`<section><small>築基 · 新玩法</small><h2 id="foundation-guide-title">武器副本</h2><p>築基之後，你可以前往秘境尋找更強的武器。</p><ol><li><b>選擇秘境</b><span>從歷練進入尖峰石域；通關後依序解鎖萬獸險域、妖藤密林。</span></li><li><b>挑戰與續戰</b><span>每日補發三張副本券，補發上限五張。收起戰場可續戰。</span></li><li><b>擊敗領主</b><span>擊敗領主即通關，無須清除所有守衛。成功後解鎖下一難度，並有機會取得武器。</span></li><li><b>專屬武器</b><span>尖峰石域掉落劍類、萬獸險域掉落圖騰類、妖藤密林掉落弓類。</span></li></ol><footer><button type="button" data-guide-later>稍後再去</button><button type="button" data-guide-enter>前往武器副本</button></footer></section>`;
    function dismiss(completed=false,navigate=false){
      if(dungeonGuide?.panel!==panel)return;
      dungeonGuide=null;panel.remove();document.removeEventListener('keydown',keys,true);
      if(completed&&owner()===uid){taughtFoundation.add(uid);pendingDungeonGuide=null;try{localStorage.setItem(key,'done');}catch(_){}}
      if(previousFocus?.isConnected)previousFocus.focus?.({preventScroll:true});
      if(navigate&&owner()===uid&&!blocked())void window.openWeaponDungeons?.();
    }
    function keys(e){
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();dismiss(true);}
      else if(e.key==='Tab'){const buttons=[...panel.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);e.preventDefault();buttons[(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();}
    }
    dungeonGuide={panel,uid,dismiss};
    panel.querySelector('[data-guide-later]').onclick=()=>dismiss(true);
    panel.querySelector('[data-guide-enter]').onclick=()=>{if(owner()===uid&&!blocked()&&typeof window.openWeaponDungeons==='function')dismiss(true,true);};
    document.body.appendChild(panel);document.addEventListener('keydown',keys,true);panel.querySelector('[data-guide-enter]').focus();
  }
  const CONTINUE_AFTER_MS = 1000;
  const EXIT_MS = 240;

  function loadStyle() {
    if (document.querySelector(`link[href="${CSS_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = CSS_HREF;
    document.head.appendChild(link);
  }

  function currentScore() {
    const data = window.getCurrentUserData?.();
    if (!data?.stats) return null;
    const value = Number(data.stats.totalScore);
    return Number.isFinite(value) ? Math.max(0, value) : null;
  }

  function realmIndexFor(value) {
    let index = 0;
    for (let i = 0; i < REALMS.length; i += 1) {
      if (value >= REALMS[i].need) index = i;
      else break;
    }
    return window.limitImmortalRank(index, value, REALMS);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function particleMarkup(count) {
    return Array.from({ length: count }, (_, index) => {
      const angle = (360 / count) * index + (index % 3) * 4;
      const distance = 112 + (index % 5) * 20;
      const delay = (index % 9) * 0.035;
      const size = 2 + (index % 4);
      return `<i class="realm-breakthrough-particle" style="--angle:${angle}deg;--distance:${distance}px;--delay:${delay}s;--size:${size}px"></i>`;
    }).join('');
  }

  function showBreakthrough(fromIndex, toIndex, summary=null) {
    const from = REALMS[Math.max(0, fromIndex)] || REALMS[0];
    const to = REALMS[Math.max(0, toIndex)] || REALMS[0];
    const major = from.name !== to.name;
    const firstQi = fromIndex === 0 && toIndex === 1;

    dungeonGuide?.dismiss();
    activeFeedback?.dispose();
    globalThis.QAGameAudio?.play(major ? 'grand-reveal' : 'spirit-pulse', { key:'realm:'+fromIndex+':'+toIndex });
    let resolveCompletion;
    const completion = new Promise(resolve => { resolveCompletion = resolve; });

    const overlay = document.createElement('div');
    overlay.id = 'realm-breakthrough-feedback';
    overlay.className = `realm-breakthrough-feedback show ${major ? 'major' : 'minor'} ${firstQi ? 'first-qi' : ''}`;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${to.name} ${to.sub}，境界突破`);
    overlay.setAttribute('aria-describedby', 'realm-breakthrough-continue');
    overlay.tabIndex = -1;
    overlay.innerHTML = `
      <div class="realm-breakthrough-flash"></div>
      <div class="realm-breakthrough-rays"></div>
      <div class="realm-breakthrough-ring ring-a"></div>
      <div class="realm-breakthrough-ring ring-b"></div>
      ${firstQi ? '<div class="realm-breakthrough-sigil" aria-hidden="true">引氣入體</div><div class="realm-breakthrough-wave wave-a"></div><div class="realm-breakthrough-wave wave-b"></div>' : ''}
      <div class="realm-breakthrough-particles">${particleMarkup(firstQi ? 52 : major ? 36 : 20)}</div>
      <section class="realm-breakthrough-card">
        <div class="realm-breakthrough-kicker">${major ? '大道突破' : '修為精進'}</div>
        <div class="realm-breakthrough-title">${major ? '境界突破' : '境界提升'}</div>
        <div class="realm-breakthrough-icon">${window.getRealmIconMarkup?.(to.name) || ''}</div>
        <div class="realm-breakthrough-realm">${escapeHtml(to.name)}</div>
        <div class="realm-breakthrough-sub">${escapeHtml(to.sub)}</div>
        <div class="realm-breakthrough-divider"><span></span><b>◆</b><span></span></div>
        <div class="realm-breakthrough-route">${escapeHtml(from.name)} ${escapeHtml(from.sub)} <i class="fa-solid fa-arrow-right-long"></i> ${escapeHtml(to.name)} ${escapeHtml(to.sub)}</div>
        <p>${firstQi ? '一念明悟，靈氣入體。你的第一步，已刻入仙途。' : major ? '天地共鳴，道途再開。' : '靈台清明，修為更進一境。'}</p>
        ${summaryMarkup(summary)}
      </section>
      <p id="realm-breakthrough-continue" class="realm-breakthrough-continue" aria-live="polite" aria-hidden="true">按任何地方以繼續</p>
    `;

    // One monotonic deadline controls the one-second lock, independent of FPS.
    const readyAt = performance.now() + CONTINUE_AFTER_MS;
    let closing = false, disposed = false, closeTimer, readyTimer, autoTimer;
    const previousFocus = document.activeElement;
    const documents = [document];
    // The fixed-ratio stage has black margins outside its iframe. They count too.
    try { if (window.parent !== window && window.parent?.document) documents.push(window.parent.document); } catch (_) {}
    const revealContinue = () => {
      if (disposed || closing) return;
      clearTimeout(readyTimer);
      const remaining = readyAt - performance.now();
      if (remaining > 0) {
        readyTimer = setTimeout(revealContinue, remaining);
        return;
      }
      overlay.querySelector('.realm-breakthrough-continue')?.setAttribute('aria-hidden', 'false');
    };
    readyTimer = setTimeout(revealContinue, Math.max(0, readyAt - performance.now()));
    const session = { dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(readyTimer); clearTimeout(closeTimer); clearTimeout(autoTimer);
      document.removeEventListener('visibilitychange', revealContinue);
      window.removeEventListener('pageshow', revealContinue);
      for (const doc of documents) {
        doc.removeEventListener('click', onContinue, true);
        doc.removeEventListener('pointerdown', blockPointer, true);
        doc.removeEventListener('keydown', onKeyDown, true);
      }
      overlay.remove();
      if (activeFeedback === session) activeFeedback = null;
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll:true });
      resolveCompletion();
    } };
    function blockPointer(event) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
    function onContinue(event) {
      blockPointer(event);
      if (closing || performance.now() < readyAt) return;
      revealContinue();
      closing = true;
      overlay.classList.add('leaving');
      closeTimer = setTimeout(session.dispose, EXIT_MS);
    }
    function onKeyDown(event) {
      if (['Enter', ' ', 'Escape'].includes(event.key)) onContinue(event);
      else if (event.key === 'Tab') blockPointer(event);
    }
    activeFeedback = session;
    document.body.appendChild(overlay);
    overlay.focus?.({ preventScroll:true });
    for (const doc of documents) {
      doc.addEventListener('click', onContinue, true);
      doc.addEventListener('pointerdown', blockPointer, true);
      doc.addEventListener('keydown', onKeyDown, true);
    }
    // The first-answer tutorial retains its own pacing; later breakthroughs auto-close.
    if(major&&!firstQi)autoTimer=setTimeout(()=>{
      if(disposed||closing)return;
      closing=true;overlay.classList.add('leaving');closeTimer=setTimeout(session.dispose,EXIT_MS);
    },3000);
    document.addEventListener('visibilitychange', revealContinue);
    window.addEventListener('pageshow', revealContinue);

    try {
      if (navigator.vibrate) navigator.vibrate(major ? [45, 55, 90] : 35);
    } catch (_) {}

    window.dispatchEvent(new CustomEvent('realm-breakthrough', {
      detail: { from: { ...from }, to: { ...to }, major }
    }));

    return completion;
  }

  function checkRealm() {
    const uid=owner();
    if(uid!==lastOwner){activeFeedback?.dispose();dungeonGuide?.dismiss();pendingPromotion=null;pendingDungeonGuide=null;lastOwner=uid;initialized=false;}
    if(blocked()){if(activeFeedback&&uid)activeFeedback.dispose();dungeonGuide?.dismiss();return;}
    if(dungeonGuide&&!document.getElementById('page-path')?.classList.contains('active-page'))dungeonGuide.dismiss();
    if(pendingPromotion&&uid===pendingPromotion.uid&&document.getElementById('page-path')?.classList.contains('active-page')){const p=pendingPromotion;pendingPromotion=null;showBreakthrough(p.from,p.to,p.summary);}
    if(pendingDungeonGuide===uid&&uid&&!activeFeedback&&!pendingPromotion)showDungeonGuide(uid);
    // 問道收益先完成光球吸收與進度條；保留舊境界，結束後才檢查跨境。
    if (window.isSoloCultivationFeedbackActive?.()) return;
    const value = currentScore();
    if (value == null) return;
    const currentIndex = realmIndexFor(value);

    if (!initialized) {
      initialized = true;
      lastRealmIndex = currentIndex;
      return;
    }

    if (currentIndex > lastRealmIndex) {
      const previousIndex = lastRealmIndex;
      lastRealmIndex = currentIndex;
      if(window.getCurrentUserData?.()?.stats?.realmDungeonGateV1?.manualPromotion&&REALMS[previousIndex].name!==REALMS[currentIndex].name&&previousIndex!==0)return;
      showBreakthrough(previousIndex, currentIndex);
      return;
    }

    if (currentIndex < lastRealmIndex) lastRealmIndex = currentIndex;
  }

  window.showPathRealmPromotion = (fromId,toId,receipt) => {
    const names={'path-qi-five':'煉氣','path-foundation':'築基','path-golden':'金丹','path-nascent':'元嬰','path-spirit':'化神','path-void':'煉虛','path-union':'合體','path-mahayana':'渡劫','path-tribulation':'半仙','path-immortal':'真仙'};
    const from=REALMS.findLastIndex(r=>r.name===names[fromId]),to=REALMS.findIndex(r=>r.name===names[toId]);
    const uid=owner();
    if(from<0||to<=from||!uid||receipt?.uid!==uid)return;
    const key=JSON.stringify([uid,fromId,toId]);if(playedPromotions.has(key))return;
    playedPromotions.add(key);lastOwner=uid;
    if(fromId==='path-qi-five'&&toId==='path-foundation'&&receipt.summary?.unlocked?.includes('武器副本'))pendingDungeonGuide=uid;
    loadStyle();initialized=true;lastRealmIndex=realmIndexFor(currentScore()||0);
    if(blocked()||!document.getElementById('page-path')?.classList.contains('active-page')){pendingPromotion={uid,from,to,summary:receipt.summary};return;}
    return showBreakthrough(from,to,receipt.summary);
  };
  window.showFirstQiBreakthrough = async () => {
    await window.waitForSoloCultivationFeedback?.();
    loadStyle();
    initialized = true;
    lastRealmIndex = realmIndexFor(currentScore() || 1);
    return showBreakthrough(0, 1);
  };

  function boot() {
    loadStyle();
    checkRealm();
    setInterval(checkRealm, 300);

    const scoreEl = document.getElementById('display-score');
    if (scoreEl) {
      new MutationObserver(checkRealm).observe(scoreEl, {
        childList: true,
        characterData: true,
        subtree: true
      });
    }

    window.addEventListener('xiuxian:stats-updated', checkRealm);
    window.addEventListener('xiuxian:solo-cultivation-feedback-end', checkRealm);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
