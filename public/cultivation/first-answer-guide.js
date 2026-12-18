// Free practice onboarding on the actual, current pages. No combat or simulated rewards.
(function () {
  'use strict';
  const KEY = 'qingyun:free-practice-guide:v1:';
  const LEGACY_KEY = 'qingyun:tactical-first-turn:v2:';
  const stages = [
    { target:'#btn-home-start', title:'進入自由問道', text:'點選自由問道，依照自己的學習範圍開始練習。' },
    { target:'#dongfu-scope-save', title:'設定學習範圍', text:'選擇出題模式、科目與章節，確認已選範圍後按「儲存出題範圍」。' },
    { target:'#option-btn-0', title:'完成第一題', text:'先閱讀題目，點選 A 完成第一題。需要計算時可以使用白板，也可以向問道助手提問。' },
    { target:'#btn-next-step', title:'繼續練習', text:'查看答題結果與題解，點選下一題，繼續自由問道。' },
    { target:'#btn-quiz-home', title:'結束修行', text:'自由問道不限題數，隨時可以點選「結束修行」，查看本次學習成果。' },
    { target:'.free-practice-recap[open] [data-recap-home]', title:'查看修行成果', text:'這裡記錄練習時間、答題數、正確率與修為變化。看完後點選「返回宗門」。' }
  ];
  let account='',step=0,timer=null,layer=null,scrollRequest=null,highlightedTarget=null;
  function read(key,uid){try{return JSON.parse(localStorage.getItem(key+uid)||'null');}catch(_){return null;}}
  function persist(status){if(account)try{localStorage.setItem(KEY+account,JSON.stringify({status,step}));}catch(_){}}
  function notifyProgress(uid){window.dispatchEvent?.(new CustomEvent('qingyun:first-guide-progress',{detail:{uid}}));}
  function hide(){layer?.remove();layer=null;highlightedTarget=null;}
  function cancel(){
    const previous=account;
    if(timer!==null)clearInterval(timer);
    timer=null;hide();account='';step=0;scrollRequest=null;
    if(previous)notifyProgress(previous);
  }
  function finish(skipped=false){
    if(account)persist('done');
    if(!skipped)window.showToast?.('已完成自由問道教學！開始你的修行吧。');
    cancel();
  }
  function setStep(next){step=next;persist('pending');hide();scrollRequest=null;notifyProgress(account);}
  function visible(el){
    return !!el && el.getClientRects().length>0 && !el.closest?.('.hidden,[hidden]') &&
      !['hidden','collapse'].includes(window.getComputedStyle?.(el)?.visibility);
  }
  function actionable(el){return visible(el)&&!el.disabled&&el.getAttribute?.('aria-disabled')!=='true'&&!el.closest?.('[inert]');}
  const select=s=>document.querySelector(s);
  function blocked(){
    return !!select('#first-visit-layer,#game-startup-gate,#startup-cloud-curtain,#xiuxian-story-layer,#dongtian-overlay,'+
      '#opportunity-overlay,#custom-alert-modal:not(.hidden),#custom-confirm-modal:not(.hidden),#report-modal:not(.hidden),'+
      '#quiz-whiteboard-panel:not(.hidden),body.quiz-helper-fullscreen-open #quiz-helper-panel,#tactical-combat:not([hidden]),'+
      'dialog[open]:not(.free-practice-recap)');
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
    const padding = step === 2 && target.id === "option-btn-0" ? 0 : 5;
    const left = Math.max(bounds.left, rect.left - padding);
    const top = Math.max(bounds.top, rect.top - padding);
    const right = Math.min(bounds.right, rect.right + padding);
    const bottom = Math.min(bounds.bottom, rect.bottom + padding);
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
    card.style.visibility = area < 52 ? 'hidden' : '';
    card.style.pointerEvents = area >= 52 ? 'auto' : '';
    card.style.left = (bounds.left + bounds.right) / 2 + 'px';
    card.style.maxWidth = Math.max(0,bounds.right - bounds.left - 2 * margin) + 'px';
    card.style.maxHeight = (area >= 52 ? area : Math.min(140,bounds.bottom - bounds.top - 2 * margin)) + 'px';
    const cardHeight = card.getBoundingClientRect().height;
    card.style.top = (area < 52 ? bounds.top + margin : above >= cardHeight ? top - gap - cardHeight : bottom + gap) + 'px';
  }

  function show(target,guide){
    const host=target.closest?.('dialog[open]')||document.body;
    if(layer&&(!layer.isConnected||(layer.parentElement&&layer.parentElement!==host)))hide();
    if(!layer){
      layer=document.createElement('section');layer.id='first-answer-guide';
      layer.setAttribute('role','status');layer.setAttribute('aria-live','polite');
      layer.innerHTML='<div class="fag-mask"></div>'.repeat(4)+'<div class="fag-highlight"></div><div class="fag-card">'+
        '<small></small><h2></h2><p></p><div class="fag-actions"><button type="button" data-guide-skip>略過教學</button></div></div>';
      layer.querySelector('[data-guide-skip]').onclick=()=>finish(true);
      host.append(layer);
    }
    layer.toggleAttribute('data-guide-scope',step===1);
    layer.querySelector('small').textContent='自由問道教學';
    layer.querySelector('h2').textContent=guide.title;layer.querySelector('p').textContent=guide.text;
    highlightedTarget=target;position(target);
  }
  function tick(){
    if(!account)return;
    if(window.getCurrentUserData?.()?.uid!==account){cancel();return;}
    if(blocked()){hide();return;}
    const scope=visible(select('#scope-studio:not([hidden])'));
    const home=visible(select('#page-home.active-page'));
    const quiz=visible(select('#page-quiz.active-page'));
    if(step===1&&!scope){setStep(0);}
    if(scope&&step!==1){hide();return;}
    const recap=visible(select('.free-practice-recap[open]'));
    if(step===5&&!recap&&quiz)setStep(4);
    // Leaving or reloading the quiz must not strand a guide on stale controls.
    if(home&&step>=3&&!recap)setStep(2);
    let guide=stages[step],target=null;
    if(home&&(step===0||step===2)){
      guide=step===0?stages[0]:{...stages[0],title:'繼續自由問道',text:'已儲存學習範圍，點選自由問道繼續教學。'};
      target=select(guide.target);
    }else if(step===1&&scope){
      target=select(guide.target);
    }else if(quiz&&!window.isTrialQuestionSessionActive?.()&&step>=2){
      if(recap&&step!==5)setStep(5);
      guide=stages[step];
      const adaptive=visible(select('#adaptive-game-practice'));
      if(adaptive&&step===2){
        const submit=select('#adaptive-game-practice [data-free-guide-submit]');
        if(actionable(submit)) {target=submit;guide={title:'提交答案',text:'確認所選或輸入的答案後，按「提交答案」。'};}
        else if(actionable(select('#adaptive-game-practice [data-free-guide-next]'))){
          target=select('#adaptive-game-practice [data-free-guide-next]');guide={title:'領取題目',text:'點選領取題目，開始自適應練習。'};
        }else{
          target=select('#adaptive-game-practice [data-free-guide-question]');
          guide={title:'完成第一題',text:'閱讀題目並選擇或輸入答案，再提交答案。'};
        }
      }else if(adaptive&&step===3)target=select('#adaptive-game-practice [data-free-guide-next]');
      else if(adaptive&&step===4)target=select('#adaptive-game-practice [data-free-guide-end]');
      else target=select(guide.target);
    }
    if(!visible(target)||(!actionable(target)&&step!==1)){hide();return;}
    if(!reveal(target,viewportBounds(target))){hide();return;}
    show(target,guide);
  }
  window.scheduleFirstAnswerGuide=(uid,newAccount=false)=>{
    if(!uid)return;
    const previous=read(KEY,uid),legacy=read(LEGACY_KEY,uid);
    if(previous?.status==='done'||(!previous&&legacy?.status==='done'))return;
    if(!newAccount&&previous?.status!=='pending'&&legacy?.status!=='pending')return;
    if(timer!==null&&account===uid)return;
    cancel();account=uid;
    // A fresh page has no previous practice or recap; retain only saved scope.
    step=previous?.status==='pending'&&previous.step>=2?2:0;
    persist('pending');notifyProgress(uid);timer=setInterval(tick,160);tick();
  };
  window.cancelFirstAnswerGuide=cancel;
  window.refreshFirstAnswerGuide=tick;
  window.skipFirstAnswerGuide=uid=>{if(uid===account)finish(true);};
  window.firstFreePracticeGuideStep=uid=>uid&&uid===account?step:-1;
  // Tactical callers are kept compatible but must never lock ordinary battle actions.
  window.firstAnswerGuideStep=()=>-1;
  window.firstAnswerGuideMoveSelected=()=>false;
  window.beginFirstFreePracticeGuide=uid=>{
    if(!uid||uid!==account||step!==0)return false;
    if(typeof window.openCurriculumStudio!=='function'){window.showToast?.('範圍設定準備中，請稍後再試。');return true;}
    window.openCurriculumStudio({returnPage:'page-home'});
    if(!visible(select('#scope-studio:not([hidden])'))){window.showToast?.('範圍設定準備中，請稍後再試。');return true;}
    setStep(1);tick();return true;
  };
  window.arrangeFreePracticeGuideAnswerA=(uid,quiz)=>{
    if(uid!==account||step!==2||!quiz?.data||window.isTrialQuestionSessionActive?.())return false;
    const data=quiz.data,answer=Number(data.ans);
    if(!Array.isArray(data.opts)||data.opts.length<2||!Number.isInteger(answer)||answer<0||answer>=data.opts.length)return false;
    if(answer!==0){[data.opts[0],data.opts[answer]]=[data.opts[answer],data.opts[0]];data.ans=0;}
    return true;
  };
  window.advanceFirstFreePracticeGuide=(uid,kind)=>{
    if(!uid||uid!==account)return;
    if(kind==='answered'&&step===2)setStep(3);
    else if(kind==='next'&&step===3)setStep(4);
    else if(kind==='recap'&&step>=3&&step<=4)setStep(5);
    else if(kind==='recap-home'&&step===5){finish();return;}
    else return;
    tick();
  };
  window.addEventListener('qingyun:tactical-tutorial',event=>{
    const detail=event.detail||{};
    if(!account||detail.uid!==account||step!==1||detail.kind!=='scope-saved'||detail.origin!=='page-home')return;
    setStep(2);void window.startFreeQuizFlow?.();
  });
  document.addEventListener('keydown',event=>{if(layer&&event.key==='Escape')hide();});
  window.addEventListener('resize',tick);
  window.visualViewport?.addEventListener('resize',tick);
  document.addEventListener('scroll',()=>{if(layer&&highlightedTarget&&visible(highlightedTarget))position(highlightedTarget);},{capture:true,passive:true});
})();
