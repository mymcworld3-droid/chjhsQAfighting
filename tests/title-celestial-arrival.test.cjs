'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const source = read('public/cultivation/title-screen/title-screen.js');
const css = read('public/styles/title-screen.css');

function harness({ reduce = false, slow = false, onGuest } = {}) {
  let now = 0, serial = 0, active, enters = 0, logins = 0, removed = false;
  const timers = new Map(), media = { matches: reduce, addEventListener() {} };
  function node() {
    const classes = new Set(), handlers = new Map();
    return {
      hidden: false, inert: false, disabled: false, dataset: {}, style: { setProperty(){}, removeProperty(key){ delete this[key]; } },
      classList: { add(...names){names.forEach(n=>classes.add(n));}, remove(...names){names.forEach(n=>classes.delete(n));},
        contains(n){return classes.has(n);}, toggle(n,v){v?classes.add(n):classes.delete(n);} },
      addEventListener(type,fn){if(!handlers.has(type))handlers.set(type,[]);handlers.get(type).push(fn);},
      removeEventListener(type,fn){handlers.set(type,(handlers.get(type)||[]).filter(handler=>handler!==fn));},
      emit(type,event={}){for(const fn of handlers.get(type)||[])fn(event);},
      setAttribute(){}, removeAttribute(){}, append(){}, focus(){active=this;},
      getClientRects(){return [];}, remove(){removed=true;}
    };
  }
  const screen=node(), action=node(), menu=node(), enter=node(), login=node(), guest=node(), status=node(),
    panel=node(), body=node(), close=node(), particles=node(), version=node(), wordmark=node(), art=node(), fallback=node();
  panel.hidden=true;
  wordmark.complete=true;wordmark.naturalWidth=100;wordmark.parentElement=node();
  art.complete=!slow;art.naturalWidth=100;
  menu.querySelector=()=>fallback;
  const nodes={'[data-title-enter]':enter,'.qy-title-action':action,'[data-title-login]':login,
    '[data-title-guest]':guest,'[data-title-status]':status,'#qy-title-name img':wordmark,
    '.qy-title-panel-backdrop':panel,'[data-title-panel-body]':body,footer:menu,
    '[data-title-close]':close,'.qy-title-particles':particles,'.qy-title-version':version};
  screen.querySelector=selector=>nodes[selector];
  screen.querySelectorAll=()=>[art,wordmark];
  const document={hidden:false,activeElement:null,querySelectorAll:()=>[],createElement:tag=>tag==='section'?screen:node(),
    body:{append(){}},addEventListener(){}};
  const later=(fn,ms)=>{const id=++serial;timers.set(id,{fn,time:now+ms});return id;};
  const clear=id=>timers.delete(id);
  function advance(ms) {
    const end=now+ms;
    while(true){
      const next=[...timers].filter(([,v])=>v.time<=end).sort((a,b)=>a[1].time-b[1].time)[0];
      if(!next)break;
      const [id,v]=next;timers.delete(id);now=v.time;v.fn();
    }
    now=end;
  }
  const context={window:{matchMedia:q=>q.includes('prefers-reduced')?media:{matches:false},innerWidth:900,
    QAGameAudio:{unlock(){}}},document,location:{search:''},URLSearchParams,AbortController,
    localStorage:{getItem:()=>null},setTimeout:later,clearTimeout:clear,
    requestAnimationFrame:fn=>later(()=>fn(now),16),cancelAnimationFrame:clear,
    titleArt:{sword:'sword.webp',wordmark:'wordmark.svg',layers:[],frontMist:['mist-front','mist.webp']}};
  vm.runInNewContext(source.replace(/^import .*;\n/m,'').replaceAll('export function ','function ').replaceAll('export const ','const ')+
    '\nthis.mount=mountTitleScreen;this.duration=TITLE_INTRO_DURATION;this.exitDuration=TITLE_EXIT_DURATION;this.fadeDuration=LOADING_DISSOLVE_MS;',context);
  const api=context.mount({pending:true,onEnter:()=>enters++,onGuest,onLogin:async()=>{logins++;return null;}});
  return {api,screen,action,menu,enter,login,guest,status,art,document,media,advance,
    get enters(){return enters;},get logins(){return logins;},get removed(){return removed;},get active(){return active;},
    get duration(){return context.duration;},get exitDuration(){return context.exitDuration;},get fadeDuration(){return context.fadeDuration;}};
}
test('an explicit guest click enters only after anonymous auth is observed',async()=>{
  const user={uid:'guest',isAnonymous:true};
  const h=harness({reduce:true,onGuest:async()=>({user})});
  h.api.setAuthState(null);
  h.guest.emit('click');
  await new Promise(setImmediate);
  assert.equal(h.enters,0);
  h.api.setAuthState(user);
  assert.equal(h.enter.hidden,true);
  assert.match(h.status.textContent,/正在進入宗門/);
  h.advance(0);
  assert.equal(h.enters,1);

  const returning=harness({reduce:true});
  returning.api.setAuthState(user);
  returning.advance(0);
  assert.equal(returning.enters,0);
  assert.equal(returning.enter.hidden,false);
});
test('a failed guest request restores the controls without granting entry',async()=>{
  const h=harness({reduce:true,onGuest:async()=>{throw Error('offline');}});
  h.api.setAuthState(null);
  h.guest.emit('click');
  await new Promise(setImmediate);
  assert.equal(h.guest.disabled,false);
  assert.match(h.status.textContent,/請再試一次/);
  h.api.setAuthState({uid:'guest',isAnonymous:true});
  h.advance(0);
  assert.equal(h.enters,0);
  assert.equal(h.enter.hidden,false);
});
test('first paint is locked, layers reveal in order, auth does not restart the scene',()=>{
  const h=harness();
  assert.equal(h.screen.dataset.titleIntro,'preparing');
  assert.equal(h.action.inert,true);
  h.api.setAuthState({uid:'one',displayName:'清風'});
  h.enter.emit('click');assert.equal(h.enters,0);
  h.advance(32);assert.equal(h.screen.dataset.titleIntro,'playing');
  h.advance(h.duration-1);assert.equal(h.action.inert,true);
  h.advance(1);assert.equal(h.screen.dataset.titleIntro,'ready');
  assert.equal(h.action.inert,false);assert.equal(h.enter.hidden,false);assert.equal(h.active,h.enter);
  h.enter.emit('click');h.enter.emit('click');
  assert.equal(h.screen.classList.contains('qy-title-entering'),true);
  h.advance(h.exitDuration-1);assert.equal(h.enters,0);
  h.advance(1);assert.equal(h.enters,1);
  for(const [layer,delay] of [['far',160],['palace',740],['sword',1500],['footer',2650],['action',2900]])
    assert.ok(css.includes('.qy-title-'+layer+' { --reveal-delay: '+delay+'ms'),layer);
  assert.ok(css.includes('--reveal-y: clamp(-150px, -16vh, -88px)'));
  assert.match(css,/translate var\(--reveal-duration/);
});
test('slow pictures cannot block the title; late arrivals fade in and reduced motion skips the sequence',()=>{
  const h=harness({slow:true});h.api.setAuthState(null);
  h.advance(799);assert.equal(h.screen.dataset.titleIntro,'preparing');
  h.advance(33);assert.equal(h.screen.dataset.titleIntro,'playing');
  assert.equal(h.art.classList.contains('qy-title-image-waiting'),true);
  h.advance(h.duration);assert.equal(h.action.inert,false);
  h.art.emit('load');assert.equal(h.art.classList.contains('qy-title-image-waiting'),false);
  const reduced=harness({reduce:true});reduced.api.setAuthState(null);
  assert.equal(reduced.screen.dataset.titleIntro,'ready');assert.equal(reduced.action.inert,false);
  const skipped=harness({slow:true});skipped.api.setAuthState(null);
  skipped.screen.emit('keydown',{key:'Escape',preventDefault(){}});
  assert.equal(skipped.screen.dataset.titleIntro,'ready');
  skipped.advance(6000);assert.equal(skipped.screen.dataset.titleIntro,'ready');
});
test('login and logout animate only the action area; rapid auth changes invalidate old swaps',()=>{
  const h=harness();h.api.setAuthState(null);h.advance(32+h.duration);
  h.api.setAuthState({uid:'one'});assert.equal(h.action.inert,true);
  assert.equal(h.action.classList.contains('qy-title-auth-leaving'),true);
  h.login.emit('click');h.enter.emit('click');assert.equal(h.logins,0);assert.equal(h.enters,0);
  h.advance(150);assert.equal(h.enter.hidden,false);
  assert.equal(h.action.classList.contains('qy-title-auth-arriving'),true);
  h.api.setAuthState(null);h.advance(150);assert.equal(h.login.hidden,false);assert.equal(h.enter.hidden,true);
  h.advance(420);assert.equal(h.action.inert,false);
  assert.equal(h.screen.dataset.titleIntro,'ready');
  assert.equal(h.screen.classList.contains('qy-title-intro'),false);
  h.api.setAuthState({uid:'two'});h.api.destroy();h.advance(6000);
  assert.equal(h.removed,true);assert.equal(h.enters,0);
});

test('arrival uses the repository cloud images instead of drawing a new veil',()=>{
  assert.match(source,/src="assets\/cloud-left\.png"/);
  assert.match(source,/src="assets\/cloud-right\.png"/);
  assert.match(source,/titleIntroArt = 'existing-assets'/);
  assert.ok(css.includes('translate3d(-104%, -3%, 0)'));
  assert.ok(css.includes('translate3d(104%, 3%, 0)'));
  assert.ok(css.includes('scale: 1.065'));
  const veil=css.match(/#qy-title-screen \.qy-title-intro-veil \{[^}]+\}/)?.[0];
  assert.ok(veil);
  assert.ok(!veil.includes('gradient('));
  const h=harness({slow:true});h.art.classList.add('qy-title-intro-cloud');h.api.setAuthState(null);
  h.advance(832);h.art.emit('load');
  assert.equal(h.art.hidden,true,'late opening clouds must not obscure the revealed scene');
});

test('the loader dissolves through the title and a replacement account clears the old motion',async()=>{
  const h=harness();h.api.setAuthState({uid:'one'});h.advance(32+h.duration);
  h.enter.emit('click');h.advance(h.exitDuration);
  let dissolved=false;
  const fade=h.api.fadeToLoader().then(()=>{dissolved=true;});
  assert.equal(h.screen.classList.contains('qy-title-loading-handoff'),true);
  h.advance(32);await Promise.resolve();
  assert.ok(Number(h.screen.style.opacity)<1 && Number(h.screen.style.opacity)>0);
  assert.equal(dissolved,false);
  h.api.setAuthState(null);await fade;
  assert.equal(h.screen.classList.contains('qy-title-loading-handoff'),false);
  assert.equal(h.screen.classList.contains('qy-title-entering'),false);
  h.advance(6000);assert.equal(h.enters,1);
  assert.equal(h.screen.style.opacity,undefined);
  const next=harness();const nextFade=next.api.fadeToLoader();
  next.advance(next.fadeDuration+32);await nextFade;
  assert.equal(next.screen.style.opacity,'0');

  const reduced=harness({reduce:true});await reduced.api.fadeToLoader();
  assert.equal(reduced.screen.classList.contains('qy-title-loading-handoff'),false);
});
