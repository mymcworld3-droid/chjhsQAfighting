'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');

function harness(initial = {}) {
  const store = new Map(Object.entries(initial)), listeners = new Map(), timers = new Map();
  const nodes = new Map(), children = new Map(), scrolls=[];
  let current = 'page-home', owner = 'new-account', layer = null, nextId = 0, launched = 0;
  function element(id = '') {
    return { id, style: {}, textContent: id.startsWith('#btn-next-step')?'返回戰場':'', hidden: false, isConnected: true,
      scrollIntoView(options){scrolls.push({id,options});},
      getClientRects() { return this.hidden ? [] : [{}]; },
      closest() { return null; },
      getBoundingClientRect() { return { left: 20, top: 120, right: 190, bottom: 165, height: 50 }; },
      setAttribute() {}, toggleAttribute() {}, focus() {}, remove() { if (layer === this) layer = null; },
      querySelector(selector) {
        if (!children.has(selector)) children.set(selector, element(selector));
        return children.get(selector);
      },
      querySelectorAll(selector) {
        return selector === '.fag-mask' ? Array.from({ length: 4 }, (_, i) =>
          this.querySelector('.fag-mask-' + i)) : [];
      }
    };
  }
  for (const id of ['page-home', 'page-quiz', 'page-training', 'quiz-container', 'tactical-combat',
    'btn-home-start', 'btn-giveup', 'options-container', 'option-btn-0', 'nav-training']) nodes.set('#' + id, element(id));
  for (const name of ['#tactical-combat [data-quiz]',
    '#tactical-combat [data-wheel-action="move"], #tactical-combat [data-action="move"]',
    '#tactical-combat [data-wheel-action="attack-ring"], #tactical-combat [data-action="attack"]',
    '#tactical-combat [data-end]', '#tactical-combat canvas', '#tactical-combat [data-tutorial-collapse]',
    '#btn-next-step, #tactical-combat .tc-pair-next[data-dismiss]',
    '#manual-training-root [data-manual-pick-slot="0"]',
    '#manual-training-root [data-manual-pick-skill], #manual-training-root [data-manual-guide-finish]',
    '#manual-training-root [data-manual-training-screen]:not([hidden]) [data-manual-upgrade]:not(:disabled)',
    '#options-container button:not(:disabled)'])
    nodes.set(name, element(name));
  const blocked = { value: false };
  const document = {
    documentElement: { clientWidth: 390, clientHeight: 844 },
    querySelector(selector) {
      if (selector.startsWith('#first-visit-layer,')) return blocked.value ? {} : null;
      const node = nodes.get(selector);
      if (!node) return null;
      if (selector === '#page-home') node.hidden = current !== 'page-home';
      if (selector === '#page-quiz' || selector === '#quiz-container') node.hidden = current !== 'page-quiz';
      if (selector === '#tactical-combat') node.hidden = current !== 'battle';
      if (selector === '#page-training') node.hidden = current !== 'page-training';
      if (selector === '#nav-training') node.hidden = false;
      return node;
    },
    querySelectorAll(selector){const node=nodes.get(selector);return node?[node]:[];},
    createElement() { return element('guide'); },
    body: { append(node) { layer = node; } },
    addEventListener(name, callback) { listeners.set('doc:' + name, callback); }
  };
  const progress = [];
  const window = {
    dispatchEvent(event) { if(event.type==='qingyun:first-guide-progress')progress.push(event.detail.uid); },
    getCurrentUserData: () => ({ uid: owner }),
    getComputedStyle: node => node.computedStyle,
    addEventListener(name, callback) { listeners.set(name, callback); },
    showToast() { launched++; }
  };
  const ctx = vm.createContext({
    document, window, CustomEvent: class {constructor(type, {detail}) { this.type = type; this.detail = detail; }}, localStorage: {
      getItem: key => store.get(key) || null,
      setItem: (key, val) => store.set(key, val)
    },
    setInterval(fn) { const id = ++nextId; timers.set(id, fn); return id; },
    clearInterval(id) { timers.delete(id); }
  });
  vm.runInContext(read('cultivation/first-answer-guide.js'), ctx);
  return {
    window, store, timers, scrolls, progress, layer: () => layer, notices: () => launched,
    target:selector=>nodes.get(selector),
    setTarget(selector,shown=true){if(shown)nodes.set(selector,element(selector));else nodes.delete(selector);},
    page(value) { current = value; },
    owner(value) { owner = value; },
    block(value) { blocked.value = value; },
    tick() { for (const cb of timers.values()) cb(); },
    event(kind, origin = '', uid = owner, details = {}) {
      listeners.get('qingyun:tactical-tutorial')({ detail: { kind, origin, uid,
        roomId: 'arena-newbie', stage: 1, ...details } });
    }
  };
}
const key = uid => 'qingyun:tactical-first-turn:v2:' + uid;
test('new accounts begin at the real trial entry, without submitting a demo question', () => {
  const h = harness();
  h.window.scheduleFirstAnswerGuide('new-account', false);
  assert.equal(h.layer(), null);
  h.window.scheduleFirstAnswerGuide('new-account', true);
  assert.match(h.layer().querySelector('h2').textContent, /進入問道試煉/);
  h.block(true); h.tick(); assert.equal(h.layer(), null);
  h.block(false); h.tick(); assert.ok(h.layer());
});
test('skipping from the home page clears the active guide and notifies the same account', () => {
  const h = harness();
  h.window.scheduleFirstAnswerGuide('new-account', true);
  h.window.skipFirstAnswerGuide('another-account');
  assert.equal(h.window.firstAnswerGuideStep('new-account'), 0);
  h.window.skipFirstAnswerGuide('new-account');
  assert.equal(h.window.firstAnswerGuideStep('new-account'), -1);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).status, 'done');
  assert.deepEqual(h.progress, ['new-account', 'new-account']);
});
test('battle onboarding proceeds through the first real victory, closing and verified skill equipment', () => {
  const h = harness(); h.window.scheduleFirstAnswerGuide('new-account', true);
  h.event('attacked'); assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 0);
  h.event('entered'); h.page('battle'); h.tick();
  assert.equal(h.layer().querySelector('h2').textContent, '答題取得體力');
  assert.match(h.layer().querySelector('p').textContent, /答題充能/);
  h.event('question'); h.page('page-quiz'); h.tick();
  assert.match(h.layer().querySelector('h2').textContent, /學習範圍/);
  h.event('scope-saved', 'page-settings');
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 2);
  h.event('scope-saved', 'page-quiz');
  assert.match(h.layer().querySelector('h2').textContent, /完成第一題/);
  h.event('answered');
  assert.match(h.layer().querySelector('h2').textContent, /返回戰場/);
  h.event('battle-returned'); h.page('battle'); h.window.refreshFirstAnswerGuide();
  assert.match(h.layer().querySelector('h2').textContent, /選擇移動/);
  assert.equal(h.window.firstAnswerGuideMoveSelected('new-account'),false);
  h.event('moved','','new-account',{x:2,y:3});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,5,'map cannot bypass move button');
  h.event('move-selected','','new-account',{roomId:'wrong-room'});
  assert.equal(h.window.firstAnswerGuideMoveSelected('new-account'),false);
  h.event('move-selected');
  assert.equal(h.window.firstAnswerGuideMoveSelected('new-account'),true);
  assert.match(h.layer().querySelector('h2').textContent, /向右移動一格/);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 5);
  h.event('attack-selected');assert.equal(JSON.parse(h.store.get(key('new-account'))).step,5);
  h.event('moved', '', 'new-account', {x:3,y:3});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 5);
  h.event('moved', '', 'new-account', {x:2,y:3});
  assert.match(h.layer().querySelector('h2').textContent, /選擇攻擊/);
  h.event('attack-selected');assert.match(h.layer().querySelector('h2').textContent, /選擇靈狼方向/);
  h.event('attacked', '', 'new-account', {x:3,y:3});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 7);
  h.event('attacked', '', 'new-account', {x:4,y:3});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 8);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).status, 'pending');
  h.event('stage-cleared','', 'new-account',{won:false});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,8);
  h.event('stage-cleared','', 'new-account',{won:true});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,9);
  h.event('battle-closed');h.page('page-home');
  assert.match(h.layer().querySelector('h2').textContent,/前往修煉/);
  h.event('training-opened');h.page('page-training');h.tick();
  assert.match(h.layer().querySelector('h2').textContent,/選擇武器槽/);
  h.event('slot-opened');
  assert.match(h.layer().querySelector('h2').textContent,/裝備武器/);
  h.event('skill-equipped','', 'new-account',{verified:false});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,12);
  h.event('skill-equipped','', 'new-account',{verified:true});
  assert.match(h.layer().querySelector('h2').textContent,/升級武器/);
  h.event('weapon-upgraded','','new-account',{verified:false,weaponId:'starter',level:2});
  assert.equal(h.window.firstAnswerGuideStep('new-account'),13);
  h.event('weapon-upgraded','','new-account',{verified:true,weaponId:'starter',level:2});
  assert.equal(h.layer(), null);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).status, 'done');
  assert.equal(h.notices(), 1);
  h.window.scheduleFirstAnswerGuide('new-account', true);
  assert.equal(h.timers.size, 0);
});
test('account changes and interrupted attempts never cross-complete another account', () => {
  const h = harness(); h.window.scheduleFirstAnswerGuide('new-account', true);
  h.event('entered', '', 'different'); assert.equal(JSON.parse(h.store.get(key('new-account'))).step, 0);
  h.event('entered'); h.owner('different'); h.tick();
  assert.equal(h.timers.size, 0);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).status, 'pending');
  h.owner('new-account'); h.page('page-home');
  h.window.scheduleFirstAnswerGuide('new-account', false);
  assert.match(h.layer().querySelector('h2').textContent, /進入問道試煉/);
});
test('scope editor retains its opener instead of always navigating to settings', () => {
  const legacy = read('main-legacy.js');
  const segment = legacy.slice(legacy.indexOf('window.openQuizScopeSettings ='),
    legacy.indexOf('// 問道題目錯誤回報'));
  const calls = [], quiz = { data: { q: '題目' }, answered: false };
  const ctx = vm.createContext({
    isAnswering: false, trialQuestionSession: null, document: {
      querySelector: () => ({ id: 'page-quiz' })
    },
    window: { currentActiveQuiz: quiz, openCurriculumStudio: arg => calls.push(arg) }
  });
  vm.runInContext(segment, ctx);
  assert.equal(ctx.window.openQuizScopeSettings(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ returnPage: 'page-quiz' }]);
  assert.equal(quiz.answered, false);
  ctx.isAnswering = true;
  assert.equal(ctx.window.openQuizScopeSettings(), false);
  assert.equal(calls.length, 1);
  const studio = read('cultivation/scope-fullscreen.js');
  assert.match(studio, /returnPage = options\?\.returnPage \|\| activePage/);
  assert.match(studio, /kind: 'scope-saved', origin/);
  assert.match(studio, /scopeChanged && origin === 'page-quiz'/);
  assert.match(read('cultivation/curriculum-pages.js'), /curriculumStudioReturnPage/);
});
test('tutorial listens to confirmed move/attack and first validated answer', () => {
  const src = read('cultivation/tactical-combat.js');
  assert.match(src, /tutorialEvent\('entered'\)/);
  assert.match(src, /tutorialEvent\('question'\)/);
  assert.match(src, /tutorialEvent\('answered'\)/);
  assert.match(src, /committed\.revision>request\.revision/);
  for (const stage of ['moved','attacked']) assert.match(src,new RegExp("tutorialEvent\\('"+stage+"'"));
  assert.match(src, /tutorialEvent\('attack-selected'\)/);
  assert.match(src, /const startTutorialActions=guidedAnswer&&tutorialStep\(\)===5/);
  assert.match(src, /tutorialEvent\('move-selected'\)/);
  assert.match(src, /step===5&&!window\.firstAnswerGuideMoveSelected\?\.\(uid\)/);
  assert.doesNotMatch(src, /selectWheel\('move',true\)/);
  const legacy=read('main-legacy.js');
  assert.doesNotMatch(legacy,/settlement\.startTutorialActions === true && review\.correct === true/);
  assert.match(src,/tutorialEvent\('battle-returned'\)/);
});

test('only the learner’s real first guided question is rearranged to A, and remains scoped to the account', () => {
  const h=harness();h.window.scheduleFirstAnswerGuide('new-account',true);
  const quiz={data:{q:'1+1=?',opts:['3','4','2','5'],ans:2,exp:'2'}};
  assert.equal(h.window.arrangeFirstGuideAnswerA('new-account',quiz),false,'no battle entered');
  h.event('entered');h.page('battle');h.event('question');
  assert.equal(h.window.arrangeFirstGuideAnswerA('other-account',quiz),false);
  assert.equal(h.window.arrangeFirstGuideAnswerA('new-account',quiz),true);
  assert.deepEqual(quiz.data.opts,['2','4','3','5']);
  assert.equal(quiz.data.ans,0);
  h.event('scope-saved','page-quiz');h.event('answered');h.event('battle-returned');
  assert.equal(h.window.arrangeFirstGuideAnswerA('new-account',quiz),false,'no further question reordering during action tutorial');
});
test('the first stage guide ignores events from unrelated rooms or later stages', () => {
  const h=harness();h.window.scheduleFirstAnswerGuide('new-account',true);
  h.event('entered','', 'new-account',{roomId:'other-room',stage:2});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,0);
  h.event('entered');h.event('question','', 'new-account',{roomId:'other-room'});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,1);
  h.event('question');h.event('scope-saved','page-quiz');h.event('answered');h.event('battle-returned');h.page('battle');
  h.event('attack-selected','', 'new-account',{stage:2});
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,5);
});

test('a refresh after the verified first victory resumes at 修煉 instead of an unavailable result button', () => {
  const stored = JSON.stringify({status:'pending',step:9,roomId:'arena-newbie'});
  const h=harness({[key('new-account')]:stored});
  h.window.scheduleFirstAnswerGuide('new-account',false);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,10);
  assert.match(h.layer().querySelector('h2').textContent,/前往修煉/);
});
test('progress saved during an uncompleted battle does not falsely skip the fight after reload',()=>{
  const stored=JSON.stringify({status:'pending',step:8,roomId:'arena-newbie'});
  const h=harness({[key('new-account')]:stored});
  h.window.scheduleFirstAnswerGuide('new-account',false);
  assert.equal(JSON.parse(h.store.get(key('new-account'))).step,8);
  assert.equal(h.layer(),null,'must first re-enter the ongoing battlefield');
});

test('tutorial highlights pulse on controls and exact move/attack tiles, including an idle attack map', () => {
  const css=read('styles/first-visit.css');
  const renderer=read('cultivation/tactical-renderer.js');
  const guide=read('cultivation/first-answer-guide.js');
  assert.match(css,/animation:fag-highlight-pulse 1\.2s ease-in-out infinite/);
  assert.match(css,/@keyframes fag-highlight-pulse/);
  assert.match(css,/prefers-reduced-motion:reduce\)\{#first-answer-guide \.fag-highlight\{animation:none!important/);
  assert.match(guide,/toggleAttribute\('data-guide-map', !needsEndTurn\(\) && \(\(step === 5 && moveSelected\) \|\| step === 7 \|\| step === 8\)\)/);
  assert.match(renderer,/const pulse=reduced\?1:\(1-Math\.cos\(now\*2\*Math\.PI\/1200\)\)\/2/);
  assert.match(renderer,/!reduced&&\(guideTarget\|\|objectiveFxActive/);
});

function reachFirstAttack(h){
  h.window.scheduleFirstAnswerGuide('new-account',true);
  h.event('entered');h.page('battle');h.event('question');h.page('page-quiz');
  h.event('scope-saved','page-quiz');h.event('answered');h.event('battle-returned');h.page('battle');
  h.event('move-selected');h.event('moved','','new-account',{x:2,y:3});
  h.event('attack-selected');h.event('attacked','','new-account',{x:4,y:3});
}
test('after two confirmed attacks flash the end-turn control once, then return to the kill objective',()=>{
  const h=harness();reachFirstAttack(h);
  assert.match(h.layer().querySelector('h2').textContent,/擊殺這隻靈獸/);
  h.event('attacked','','new-account',{roomId:'wrong-room'});
  assert.match(h.layer().querySelector('h2').textContent,/擊殺這隻靈獸/);
  h.event('attacked');
  assert.match(h.layer().querySelector('h2').textContent,/結束回合/);
  assert.match(h.layer().querySelector('p').textContent,/每回合最多只能攻擊兩次/);
  h.event('ended','','new-account',{roomId:'wrong-room'});
  assert.match(h.layer().querySelector('h2').textContent,/結束回合/);
  h.event('ended');
  assert.match(h.layer().querySelector('h2').textContent,/擊殺這隻靈獸/);
  h.event('attacked');h.event('attacked');
  assert.match(h.layer().querySelector('h2').textContent,/擊殺這隻靈獸/);
  h.event('stage-cleared','','new-account',{won:true});
  assert.match(h.layer().querySelector('h2').textContent,/收起戰場/);
});
test('early confirmed victory overrides end-turn hint, and an early end resets attack count',()=>{
  const h=harness();reachFirstAttack(h);
  h.event('ended');h.event('attacked');
  assert.match(h.layer().querySelector('h2').textContent,/擊殺這隻靈獸/);
  h.event('attacked');
  assert.match(h.layer().querySelector('h2').textContent,/結束回合/);
  h.event('stage-cleared','','new-account',{won:true});
  assert.match(h.layer().querySelector('h2').textContent,/收起戰場/);
});

test('weapon-era step 11 opens weapon one and final step targets an available weapon',()=>{
 const h=harness({[key('new-account')]:JSON.stringify({status:'pending',step:11})});
 h.page('page-training');h.window.scheduleFirstAnswerGuide('new-account',false);
 assert.match(h.layer().querySelector('h2').textContent,/選擇武器槽/);
 h.setTarget('#manual-training-root [data-manual-pick-skill], #manual-training-root [data-manual-guide-finish]',false);
 h.setTarget('#manual-training-root [data-manual-pick-weapon].is-current:not(:disabled)');
 h.event('slot-opened');assert.match(h.layer().querySelector('h2').textContent,/裝備武器/);
 h.setTarget('#manual-training-root [data-manual-pick-weapon].is-current:not(:disabled)',false);h.tick();
 assert.match(h.layer().querySelector('h2').textContent,/選擇武器槽/);
 h.setTarget('#manual-training-root [data-manual-pick-weapon]:not(:disabled)');h.tick();
 assert.match(h.layer().querySelector('h2').textContent,/裝備武器/);
 h.event('skill-equipped','','new-account',{verified:false});assert.equal(h.window.firstAnswerGuideStep('new-account'),12);
 h.event('skill-equipped','','new-account',{verified:true,weaponId:'starter'});assert.equal(h.notices(),0);
 assert.equal(h.window.firstAnswerGuideStep('new-account'),13);
 h.event('upgrade-explained','','new-account',{acknowledged:true});assert.equal(h.notices(),1);
});
test('real weapon picker dispatches slot-opened and only server-confirmed equipment completes tutorial',()=>{
 const page=read('cultivation/manual-training-page.js'),guide=read('cultivation/first-answer-guide.js');
 assert.match(page,/if\(slot===0\)\{tutorialManualEvent\('slot-opened'\)/);
 assert.match(page,/state\.weaponIds\?\.\[0\]===job\.weaponId/);
 assert.match(page,/server\.weaponIds\?\.\[0\]!==weaponId/);
 assert.match(guide,/target\.closest\?\.\('dialog\[open\]'\)/);
});

test('upgrade tutorial guides through weapon collection, detail upgrade, and unavailable upgrade explanation',()=>{
 const h=harness({[key('new-account')]:JSON.stringify({status:'pending',step:13})});
 const upgrade='#manual-training-root [data-manual-training-screen]:not([hidden]) [data-manual-upgrade]:not(:disabled)';
 const collection='#manual-training-root:not(.manual-detail-active) [data-feature-book][data-armory-equipped="true"]';
 const help='#manual-training-root [data-manual-training-screen]:not([hidden]) [data-manual-upgrade-help]';
 h.setTarget(upgrade,false);h.setTarget(collection);h.page('page-training');
 h.window.scheduleFirstAnswerGuide('new-account',false);
 assert.match(h.layer().querySelector('h2').textContent,/開啟武器修煉/);
 h.setTarget(collection,false);h.setTarget(upgrade);h.tick();
 assert.match(h.layer().querySelector('h2').textContent,/升級武器/);
 h.setTarget(upgrade,false);h.setTarget(help);h.tick();
 assert.match(h.layer().querySelector('h2').textContent,/武器升級說明/);
 h.event('upgrade-explained','','new-account',{acknowledged:true,weaponId:'starter'});
 assert.equal(h.notices(),1);
});


test('modern right-wheel controls and weapon skill selection precede grid guidance',()=>{
  const h=harness();h.window.scheduleFirstAnswerGuide('new-account',true);
  h.event('entered');h.page('battle');h.event('question');h.page('page-quiz');
  h.event('scope-saved','page-quiz');h.event('answered');h.event('battle-returned');h.page('battle');
  h.setTarget('#tactical-combat [data-wheel-action="move"], #tactical-combat [data-action="move"]',false);
  h.setTarget('#tactical-combat .tc-rw-outer [data-wheel-action="move-menu"]');
  h.tick();assert.match(h.layer().querySelector('h2').textContent,/選擇移動/);
  h.event('move-selected');h.event('moved','','new-account',{x:2,y:3});
  h.setTarget('#tactical-combat [data-wheel-action="attack-ring"], #tactical-combat [data-action="attack"]',false);
  h.setTarget('#tactical-combat .tc-rw-outer [data-weapon-choice]');
  h.setTarget('#tactical-combat .tc-rw-inner [data-wheel-choice^="manual:"]');
  h.tick();assert.match(h.layer().querySelector('h2').textContent,/選擇攻擊/);
  h.event('attack-weapon-selected');
  assert.match(h.layer().querySelector('h2').textContent,/選擇攻擊招式/);
  h.event('attacked','','new-account',{x:4,y:3});
  assert.equal(h.window.firstAnswerGuideStep('new-account'),6);
  h.event('attack-selected');
  assert.match(h.layer().querySelector('h2').textContent,/選擇靈狼方向/);
});

test('return-to-battle guide waits for feedback then scrolls exactly once per visible button',()=>{
 const h=harness(),selector='#btn-next-step, #tactical-combat .tc-pair-next[data-dismiss]';
 const target=h.target(selector);target.textContent='下一題';
 h.window.scheduleFirstAnswerGuide('new-account',true);
 h.event('entered');h.page('battle');h.event('question');h.page('page-quiz');h.event('scope-saved','page-quiz');h.event('answered');
 assert.equal(h.scrolls.length,0);assert.equal(h.layer(),null);
 target.textContent='返回戰場';target.hidden=true;h.tick();assert.equal(h.scrolls.length,0);
 target.hidden=false;target.getBoundingClientRect=()=>({left:20,top:1200,right:190,bottom:1245,height:45});
 h.tick();assert.equal(h.scrolls.length,1);assert.equal(h.scrolls[0].options.block,'center');assert.equal(h.scrolls[0].options.behavior,'smooth');assert.equal(h.layer(),null);
 target.getBoundingClientRect=()=>({left:20,top:410,right:190,bottom:455,height:45});
 h.tick();h.tick();assert.equal(h.scrolls.length,1);assert.match(h.layer().querySelector('h2').textContent,/返回戰場/);
 h.setTarget(selector);
 h.tick();assert.equal(h.scrolls.length,1,'an already reachable replacement does not jump');
 h.target(selector).getBoundingClientRect=()=>({left:20,top:1200,right:190,bottom:1245,height:45});
 h.tick();assert.equal(h.scrolls.length,2,'an offscreen replacement gets its own scroll');
 h.event('battle-returned');h.page('battle');h.tick();assert.equal(h.scrolls.length,2);
});

test('scope selection scrolls when its button is clipped by a nested panel',()=>{
 const h=harness();
 const button=h.target('#btn-giveup');
 const panel={clientLeft:0,clientTop:0,clientWidth:350,clientHeight:180,
   computedStyle:{overflowX:'hidden',overflowY:'auto'},
   getBoundingClientRect:()=>({left:0,top:50})};
 button.parentElement=panel;
 button.getBoundingClientRect=()=>({left:20,right:170,top:210,bottom:254});
 h.window.scheduleFirstAnswerGuide('new-account',true);
 h.event('entered');h.page('battle');h.event('question');h.page('page-quiz');
 h.tick();h.tick();
 assert.equal(h.layer(),null);
 assert.equal(h.scrolls.length,1);
 assert.equal(h.scrolls[0].id,'btn-giveup');
 button.getBoundingClientRect=()=>({left:20,right:170,top:95,bottom:139});
 h.tick();
 assert.match(h.layer().querySelector('h2').textContent,/選擇學習範圍/);
});

test('the first and eleventh hints point to the actual compact home action',()=>{
 const home='#page-home.active-page[data-home-novice]';
 const training='#btn-home-start[data-home-train="true"]';
 const h=harness();
 h.setTarget(home);
 h.window.scheduleFirstAnswerGuide('new-account',true);
 assert.equal(h.layer().querySelector('small').textContent,'新手教學');
 assert.match(h.layer().querySelector('p').textContent,/開始問道/);
 h.window.cancelFirstAnswerGuide();
 h.store.set(key('new-account'),JSON.stringify({status:'pending',step:10,roomId:'arena-newbie'}));
 h.window.scheduleFirstAnswerGuide('new-account');
 assert.equal(h.layer(),null,'wait for the home action to switch to training');
 h.setTarget(training);
 h.target(training).getBoundingClientRect=()=>({left:30,right:245,top:200,bottom:245});
 h.tick();
 assert.equal(h.layer().querySelector('small').textContent,'新手教學');
 assert.match(h.layer().querySelector('p').textContent,/前往修煉・裝備武器/);
 assert.equal(h.layer().querySelector('.fag-highlight').style.top,'195px');
});
test('step four frames A alone and waits if A is unavailable',()=>{
 const h=harness();
 const a=h.target('#option-btn-0');
 h.target('#options-container').getBoundingClientRect=()=>({left:12,right:325,top:130,bottom:430});
 a.getBoundingClientRect=()=>({left:20,right:300,top:180,bottom:224});
 h.window.scheduleFirstAnswerGuide('new-account',true);
 h.event('entered');h.page('battle');h.event('question');h.page('page-quiz');h.event('scope-saved','page-quiz');
 assert.match(h.layer().querySelector('h2').textContent,/完成第一題/);
 assert.equal(h.layer().querySelector('.fag-highlight').style.top,'180px');
 assert.equal(h.layer().querySelector('.fag-highlight').style.height,'44px');
 a.disabled=true;
 h.tick();
 assert.equal(h.layer(),null);
});
