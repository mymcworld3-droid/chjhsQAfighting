// New-player tactical walkthrough. Advance only after real, server-confirmed actions.
// It is deliberately non-modal: tutorial highlights must not intercept map or quiz input.
(function () {
  'use strict';
  const KEY = 'qingyun:tactical-first-turn:v2:';
  const stages = [
    { target: '#btn-home-start', title: '進入問道試煉', text: '點選「問道試煉」，進入你的第一場戰鬥。' },
    { target: '#tactical-combat [data-quiz]', title: '答題充能', text: '先按左側的「答題充能」，答題可以補充移動與攻擊需要的體力。' },
    { target: '#btn-giveup', title: '選擇學習範圍', text: '按「設定範圍」，選擇適合自己的年級、科目及章節，儲存後會返回這道試煉題目。' },
    { target: '#options-container', title: '完成第一題', text: '請選擇正確的選項！' },
    { target: '#btn-next-step, #tactical-combat .tc-pair-next[data-dismiss]', title: '返回戰場', text: '看完答題結果後，點選「返回戰場」，繼續戰鬥教學。' },
    { target: '#tactical-combat canvas', title: '向右移動一格', text: '已選擇移動！請點選角色正右方第一格，只移動一格，靠近靈狼。' },
    { target: '#tactical-combat [data-wheel-action="attack-ring"], #tactical-combat [data-action="attack"]', title: '選擇攻擊', text: '移動完成！請先按右盤的「攻擊」按鈕（若已裝備武器，請選擇武器與招式），再選擇戰場格子。' },
    { target: '#tactical-combat canvas', title: '選擇靈狼方向', text: '靈狼現在位於你正右方兩格。已選擇攻擊！請點選戰場上閃動的靈狼所在格子，發動攻擊。' },
    { target: '#tactical-combat canvas', title: '擊殺這隻靈獸', text: '已學會基本攻擊！繼續攻擊靈狼；體力不足時，可以再答題充能。' },
    { target: '#tactical-combat [data-tutorial-collapse]', title: '收起戰場', text: '第一關通關了！請按結算畫面的「收起戰場」，回到宗門。' },
    { target: '#nav-training', title: '前往修煉', text: '點選下方的「修煉」，進入兵器閣，準備裝備並升級武器。' },
    { target: '#manual-training-root [data-manual-pick-slot="0"]', title: '選擇武器槽', text: '點選「武器一」的裝備欄，開啟已持有武器的選擇清單。' },
    { target: '#manual-training-root [data-manual-pick-skill], #manual-training-root [data-manual-guide-finish]', title: '裝備武器', text: '選擇一把已持有的武器；已解鎖的招式將自動啟用。若已裝備，點選目前武器即可確認裝備。' },
    { target: '#manual-training-root [data-manual-training-screen]:not([hidden]) [data-manual-upgrade]:not(:disabled)', title: '升級武器', text: '點選武器名稱下方的金色升級按鈕，使用靈石提升武器等級；戰鬥擊殺也能增加經驗。Lv.5 解鎖第二招，Lv.10 解鎖第三招。若靈石不足，可先閱讀升級說明，再繼續修行。' }
  ];
  const endTurnGuide={target:'#tactical-combat [data-end]',title:'結束回合',text:'每回合最多只能攻擊兩次（攻擊與技能合計）。你已出手兩次，請點選閃動的「結束回合」，讓靈獸行動，下一回合再繼續戰鬥。'};
  const events = ['entered', 'question', 'scope-saved', 'answered', 'battle-returned', 'moved', 'attack-selected', 'attacked', 'stage-cleared', 'battle-closed', 'training-opened', 'slot-opened', 'skill-equipped', 'weapon-upgraded'];
  let account = '', roomId = '', step = 0, timer = null, layer = null, scrollRequest = null, highlightedTarget = null;
  let guidedAttacks=0, endTurnLearned=false;
  const needsEndTurn=()=>step===8&&guidedAttacks>=2&&!endTurnLearned;
  // Keep saved step numbers stable: step 5 has an explicit control-selection substep.
  let moveSelected=false, weaponSelected=false;
  const moveGuide={target:'#tactical-combat [data-wheel-action="move"], #tactical-combat [data-action="move"]',title:'選擇移動',text:'答題已完成！先點選右盤外圈的「移動」按鈕，之後才能點選戰場格子。'};
  const weaponGuide={target:'#tactical-combat .tc-rw-inner [data-wheel-choice^="manual:"]',title:'選擇攻擊招式',text:'已選擇武器，請先點選右盤內圈的攻擊招式，再點選戰場格子。'};
  const currentGuide=()=>needsEndTurn()?endTurnGuide:step===5&&!moveSelected?moveGuide:step===6&&weaponSelected?weaponGuide:stages[step];
  const tutorialMove={x:2,y:3},tutorialEnemy={x:4,y:3};
  function read(uid) {
    try { return JSON.parse(localStorage.getItem(KEY + uid) || 'null'); } catch (_) { return null; }
  }
  function notifyProgress(uid) {
    window.dispatchEvent?.(new CustomEvent('qingyun:first-guide-progress', { detail:{uid} }));
  }
  function persist(status) {
    if (!account) return;
    try { localStorage.setItem(KEY + account, JSON.stringify({ status, step, roomId, guidedAttacks, endTurnLearned })); } catch (_) {}
  }
  function hide() { layer?.remove(); layer = null; highlightedTarget = null; }
  function cancel() {
    const previousAccount=account;
    if (timer !== null) clearInterval(timer);
    timer = null;
    hide();
    account = ''; roomId = ''; scrollRequest=null;
    guidedAttacks=0; endTurnLearned=false; moveSelected=false; weaponSelected=false;
    if(previousAccount)notifyProgress(previousAccount);
  }
  function finish() {
    if (account) persist('done');
    window.showToast?.('好了，接下來開始盡情修煉吧！');
    cancel();
  }
  function visible(el) {
    return !!el && el.getClientRects().length > 0 && !el.closest?.('.hidden,[hidden]') &&
      !['hidden','collapse'].includes(window.getComputedStyle?.(el)?.visibility);
  }
  function actionable(el) {
    return visible(el) && !el.disabled && el.getAttribute?.('aria-disabled') !== 'true' && !el.closest?.('[inert]');
  }
  function blocked() {
    return !!document.querySelector(
      '#first-visit-layer,#game-startup-gate,#startup-cloud-curtain,' +
      '#scope-studio:not([hidden]),#xiuxian-story-layer,#dongtian-overlay,' +
      '#opportunity-overlay,#custom-alert-modal:not(.hidden),#report-modal:not(.hidden)' +
      (step === 4 || step === 9 ? '' : ',#tactical-combat [data-modal]:not([hidden])')
    );
  }
  function available() {
    if (blocked()) return false;
    const home = document.querySelector('#page-home.active-page[data-home-novice]');
    if (home && (step === 0 || step === 10)) return false;
    if (step === 0) return visible(document.querySelector('#page-home'));
    if (step === 2 || step === 3 || step === 4)
      return (visible(document.querySelector('#page-quiz')) &&
        visible(document.querySelector('#quiz-container'))) ||
        (step === 4 && visible(document.querySelector('#tactical-combat')));
    if (step === 10) return visible(document.querySelector('#nav-training'));
    if (step >= 11) return visible(document.querySelector('#page-training'));
    return visible(document.querySelector('#tactical-combat'));
  }
  function viewportBounds(target) {
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
    const right = Math.min(document.documentElement.clientWidth, left + (viewport?.width ?? document.documentElement.clientWidth));
    const bottom = Math.min(document.documentElement.clientHeight, top + (viewport?.height ?? document.documentElement.clientHeight));
    const bounds = {left, top, right, bottom};
    // Controls in the dock or the masthead are themselves valid guide targets.
    if (!target.closest?.('dialog[open]')) {
      for (const [selector, edge] of [['.app-corner-header','top'],['#bottom-nav','bottom']]) {
        const chrome = document.querySelector(selector);
        if (!visible(chrome) || chrome.contains?.(target)) continue;
        const rect = chrome.getBoundingClientRect();
        if (edge === 'top' && rect.top <= top + 2 && rect.bottom > top) bounds.top = rect.bottom;
        if (edge === 'bottom' && rect.bottom >= bottom - 2 && rect.top < bottom) bounds.bottom = rect.top;
      }
    }
    return bounds;
  }
  function visiblePortion(target, bounds) {
    const rect = target.getBoundingClientRect();
    const clip = {...bounds};
    // A modal in the top layer escapes clipping by its original page ancestors.
    const outer = target.closest?.('dialog[open]')?.parentElement || document.body;
    for (let parent = target.parentElement; parent && parent !== outer; parent = parent.parentElement) {
      const style = window.getComputedStyle?.(parent);
      if (!style || (style.overflowX === 'visible' && style.overflowY === 'visible')) continue;
      const box = parent.getBoundingClientRect();
      const left = box.left + parent.clientLeft, top = box.top + parent.clientTop;
      if (style.overflowX !== 'visible') {
        clip.left = Math.max(clip.left, left);
        clip.right = Math.min(clip.right, left + parent.clientWidth);
      }
      if (style.overflowY !== 'visible') {
        clip.top = Math.max(clip.top, top);
        clip.bottom = Math.min(clip.bottom, top + parent.clientHeight);
      }
    }
    const visibleRect = {
      left:Math.max(rect.left,clip.left), right:Math.min(rect.right,clip.right),
      top:Math.max(rect.top,clip.top), bottom:Math.min(rect.bottom,clip.bottom)
    };
    // Multi-option panels and battle maps can be larger than the scrollport.
    // For those targets require the visible area to fill the available space.
    const width = Math.min(rect.right - rect.left, clip.right - clip.left);
    const height = Math.min(rect.bottom - rect.top, clip.bottom - clip.top);
    return {rect: visibleRect, ready:width > 0 && height > 0 &&
      visibleRect.right - visibleRect.left >= width - 1 &&
      visibleRect.bottom - visibleRect.top >= height - 1};
  }
  function reveal(target, bounds) {
    if (visiblePortion(target, bounds).ready) {
      scrollRequest = null;
      return true;
    }
    const layout = [bounds.left,bounds.top,bounds.right,bounds.bottom].join('/');
    if (scrollRequest?.target !== target || scrollRequest.step !== step || scrollRequest.layout !== layout)
      scrollRequest = {target,step,layout,attempts:0,next:0};
    const now = Date.now();
    if (scrollRequest.attempts < 2 && now >= scrollRequest.next) {
      scrollRequest.attempts++;
      scrollRequest.next = now + 800;
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      target.scrollIntoView?.({block:'center',inline:'nearest',behavior:reduceMotion?'instant':'smooth'});
    }
    return visiblePortion(target, bounds).ready;
  }
  function position(target) {
    const bounds = viewportBounds(target);
    const {rect} = visiblePortion(target,bounds);
    if (rect.right <= rect.left || rect.bottom <= rect.top) { hide(); return; }
    const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
    const left = Math.max(bounds.left + 4, rect.left - 5);
    const top = Math.max(bounds.top + 4, rect.top - 5);
    const right = Math.max(left, Math.min(bounds.right - 4, rect.right + 5));
    const bottom = Math.max(top, Math.min(bounds.bottom - 4, rect.bottom + 5));
    Object.assign(layer.querySelector('.fag-highlight').style, {
      left: left + 'px', top: top + 'px', width: (right - left) + 'px', height: (bottom - top) + 'px'
    });
    const masks = layer.querySelectorAll('.fag-mask');
    const boxes = [[0, 0, width, top], [0, bottom, width, height - bottom],
      [0, top, left, bottom - top], [right, top, width - right, bottom - top]];
    masks.forEach((mask, i) => {
      const [x, y, w, h] = boxes[i];
      Object.assign(mask.style, { left: x + 'px', top: y + 'px',
        width: Math.max(0, w) + 'px', height: Math.max(0, h) + 'px' });
    });
    const card = layer.querySelector('.fag-card');
    const margin = 10, gap = 12;
    const above = Math.max(0, top - gap - bounds.top - margin);
    const below = Math.max(0, bounds.bottom - margin - bottom - gap);
    const area = Math.max(above,below);
    const map = target.tagName === 'CANVAS';
    card.style.visibility = area < 52 && !map ? 'hidden' : '';
    card.style.pointerEvents = area >= 52 ? 'auto' : '';
    card.style.left = (bounds.left + bounds.right) / 2 + 'px';
    card.style.maxWidth = Math.max(0,bounds.right - bounds.left - 2 * margin) + 'px';
    card.style.maxHeight = (area >= 52 ? area : Math.min(140,bounds.bottom - bounds.top - 2 * margin)) + 'px';
    const cardHeight = card.getBoundingClientRect().height;
    card.style.top = (area < 52 ? bounds.top + margin : above >= cardHeight ? top - gap - cardHeight : bottom + gap) + 'px';
  }
  function show(target, guide = currentGuide()) {
    // Native modal dialogs are in the top layer; a body overlay cannot appear above them.
    const host=target.closest?.('dialog[open]')||document.body;
    if(layer&&(!layer.isConnected||(layer.parentElement&&layer.parentElement!==host)))hide();
    if (!layer) {
      layer = document.createElement('section');
      layer.id = 'first-answer-guide';
      layer.setAttribute('role', 'status');
      layer.setAttribute('aria-live', 'polite');
      layer.innerHTML = '<div class="fag-mask"></div>'.repeat(4) +
        '<div class="fag-highlight"></div><div class="fag-card">' +
        '<small></small><h2></h2><p></p><div class="fag-actions">' +
        '<button type="button" data-guide-skip>略過教學</button>' +
        '<span class="fag-prompt">依提示完成操作</span></div></div>';
      layer.querySelector('[data-guide-skip]').onclick = finish;
      host.append(layer);
    }
    layer.querySelector('small').textContent = '新手教學 · ' + (step + 1) + ' / ' + stages.length;
    layer.querySelector('h2').textContent = guide.title;
    layer.querySelector('p').textContent = guide.text;
    layer.toggleAttribute('data-guide-map', !needsEndTurn() && ((step === 5 && moveSelected) || step === 7 || step === 8));
    highlightedTarget=target;
    position(target);
  }
  function tick() {
    if (!account) return;
    if (window.getCurrentUserData?.()?.uid !== account) { cancel(); return; }
    if (!available()) {
      hide();
      if (!blocked() && (step === 0 || step === 10) && document.querySelector('#page-home.active-page[data-home-novice]')) {
        const action = document.querySelector('#btn-home-start');
        if (actionable(action)) {
          reveal(action, viewportBounds(action));
          return;
        }
      }
      scrollRequest = null;
      return;
    }
    let guide=currentGuide(),target=null;
    if(step===4){
      // The server answer event can precede the actual feedback render. Wait
      // for the visible return button rather than scrolling a hidden/stale one.
      target=Array.from(document.querySelectorAll(guide.target)).find(el=>actionable(el)&&el.textContent.includes('返回戰場'))||null;
    }else if(step===12){
      target=document.querySelector('#manual-training-root [data-manual-pick-weapon].is-current:not(:disabled)')||document.querySelector('#manual-training-root [data-manual-pick-weapon]:not(:disabled)');
      if(!visible(target))target=document.querySelector(guide.target);
      // Closing a picker or refreshing the page must not strand the final step.
      if(!visible(target)){guide=stages[11];target=document.querySelector(guide.target);}
    }else if(step===13){
      target=document.querySelector(guide.target);
      if(!visible(target)){
        target=document.querySelector('#manual-training-root [data-manual-training-screen]:not([hidden]) [data-manual-upgrade-help]');
        if(visible(target))guide={title:'武器升級說明',text:'目前靈石不足或武器已達靈石升級上限。點選升級說明，了解如何累積經驗或取得靈石。'};
        else {
          target=document.querySelector('#manual-training-root:not(.manual-detail-active) [data-feature-book][data-armory-equipped="true"]')||
            document.querySelector('#manual-training-root:not(.manual-detail-active) [data-feature-book]');
          if(visible(target))guide={title:'開啟武器修煉',text:'點選武器收藏中已持有的武器，進入武器修煉頁面。'};
          else {
            target=document.querySelector('#manual-training-root:not(.manual-detail-active) [data-manual-collection-filter="all"]');
            guide={title:'查看全部武器',text:'切換至全部武器，選擇一件武器進入修煉。'};
          }
        }
      }
    }else if(step===5&&!moveSelected){
      target=document.querySelector('#tactical-combat .tc-rw-outer [data-wheel-action="move-menu"]');
      if(!visible(target))target=document.querySelector(guide.target);
    }else if(step===6&&!weaponSelected){
      target=document.querySelector('#tactical-combat .tc-rw-outer [data-wheel-action="attack"]');
      if(!visible(target))target=document.querySelector('#tactical-combat .tc-rw-outer [data-weapon-choice]');
      if(!visible(target))target=document.querySelector(guide.target);
    }else target=document.querySelector(guide.target);
    if (!actionable(target)) { scrollRequest = null; hide(); return; }
    const scrollTarget = step === 3 ? target.querySelector('button:not(:disabled)') || target : target;
    if (!reveal(scrollTarget, viewportBounds(scrollTarget))) { hide(); return; }
    show(target,guide);
  }
  window.scheduleFirstAnswerGuide = (uid, newAccount = false) => {
    const previous=read(uid);
    if (!uid || previous?.status === 'done') return;
    if (!newAccount && previous?.status !== 'pending') return;
    if (timer !== null && account === uid) return;
    cancel();
    account = uid;
    // Preserve post-combat navigation after refresh, while old unfinished
    // battle actions restart so they cannot target a different battlefield.
    const resume=previous?.status==='pending'&&Number.isInteger(previous.step)&&
      previous.step>=8&&previous.step<stages.length;
    step=resume?previous.step:0;
    roomId=resume?String(previous.roomId||''):'';
    guidedAttacks=resume?Math.min(2,Math.max(0,Number(previous.guidedAttacks)||0)):0;
    endTurnLearned=resume&&previous.endTurnLearned===true;
    // A browser refresh physically closes the previous result screen.
    // Requiring its now-gone button would strand returning new players.
    const battleVisible=visible(document.querySelector('#tactical-combat'));
    const nextStage=Number(window.getCurrentUserData?.()?.tacticalTrialV1?.stage||0);
    if(!battleVisible&&previous?.status==='pending'&&nextStage>=2&&step<10)step=10;
    else if(resume&&!battleVisible&&step===9)step=10;
    persist('pending');
    notifyProgress(account);
    timer = setInterval(tick, 160);
    tick();
  };
  window.cancelFirstAnswerGuide = cancel;
  window.refreshFirstAnswerGuide = tick;
  window.skipFirstAnswerGuide = uid => { if (uid && uid === account) finish(); };
  window.firstAnswerGuideStep = uid => uid && uid === account ? step : -1;
  window.firstAnswerGuideMoveSelected = uid => uid === account && step === 5 && moveSelected;
  // A solo receipt authenticates the option multiset, not presentation order.
  // Move the signed correct choice to A without changing grading or question.
  window.arrangeFirstGuideAnswerA = (uid,quiz) => {
    if(uid !== account || step < 1 || step > 3 || !quiz?.data)return false;
    const data=quiz.data,answer=Number(data.ans);
    if(!Array.isArray(data.opts)||data.opts.length<2||
       !Number.isInteger(answer)||answer<0||answer>=data.opts.length)return false;
    if(answer!==0){
      [data.opts[0],data.opts[answer]]=[data.opts[answer],data.opts[0]];
      data.ans=0;
    }
    return true;
  };
  window.addEventListener('qingyun:tactical-tutorial', event => {
    const detail = event.detail || {};
    if (!account || detail.uid !== account) return;
    // The victory stage also teaches ending a round once; keep persisted stage
    // numbers stable and let a real victory override any unfinished hint.
    if(step===8 && (detail.kind==='attacked'||detail.kind==='ended')){
      if(detail.stage!==1||!roomId||detail.roomId!==roomId||endTurnLearned)return;
      if(detail.kind==='attacked')guidedAttacks=Math.min(2,guidedAttacks+1);
      else {if(needsEndTurn())endTurnLearned=true;guidedAttacks=0;}
      persist('pending');hide();tick();return;
    }
    if(step===13&&detail.kind==='upgrade-explained'&&detail.acknowledged===true){finish();return;}
    if((step===5&&detail.kind==='move-selected')||(step===6&&detail.kind==='attack-weapon-selected')){
      if(detail.stage!==1||!roomId||detail.roomId!==roomId)return;
      if(step===5)moveSelected=true;
      else weaponSelected=true;
      hide();tick();return;
    }
    if(detail.kind !== events[step]) return;
    if (step===0) {
      if(detail.stage!==1 || !detail.roomId)return;
      roomId=detail.roomId;
    } else if(step<=9 && detail.roomId && roomId && detail.roomId!==roomId)return;
    if (step===2 && detail.origin!=='page-quiz')return;
    if (step>=4 && step<=9 && detail.stage!==1)return;
    if (step===5 && (!moveSelected || detail.x!==tutorialMove.x || detail.y!==tutorialMove.y))return;
    if (step===7 && (detail.x!==tutorialEnemy.x || detail.y!==tutorialEnemy.y))return;
    if (step===8 && detail.won!==true)return;
    if (step===12 && detail.verified!==true)return;
    if (step===13 && (detail.verified!==true||!detail.weaponId||Number(detail.level)<2))return;
    if (step===stages.length-1){finish();return;}
    if(step===7)guidedAttacks=1;
    moveSelected=false;weaponSelected=false;
    step++;
    persist('pending');
    notifyProgress(account);
    hide();
    tick();
  });
  document.addEventListener('keydown', event => {
    if (layer && event.key === 'Escape') hide(); // Pauses the hint, never marks it complete.
  });
  window.addEventListener('resize', tick);
  window.visualViewport?.addEventListener('resize',tick);
  // Scroll events do not bubble from nested quiz and training containers.
  document.addEventListener('scroll',()=>{
    if(layer&&highlightedTarget&&visible(highlightedTarget))position(highlightedTarget);
  },{capture:true,passive:true});
})();