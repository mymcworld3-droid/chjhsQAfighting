'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const key=uid=>'qingyun:free-practice-guide:v1:'+uid;
function harness(initial={}){
 const store=new Map(Object.entries(initial)),listeners=new Map(),timers=new Map(),nodes=new Map(),children=new Map(),scrolls=[];
 let owner='u1',page='home',scopeOpen=false,recap=false,layer=null,nextTimer=0,starts=0,blocked=false;
 function el(id){
   return {id:id.replace(/^#/,''),style:{},textContent:'',isConnected:true,hidden:false,disabled:false,
     closest:()=>null,getAttribute:()=>null,setAttribute(){},toggleAttribute(){},
     getClientRects(){return this.hidden?[]:[{}]},getBoundingClientRect(){return {left:20,right:280,top:200,bottom:244,height:44}},
     querySelector(s){if(!children.has(s))children.set(s,el(s));return children.get(s)},
     querySelectorAll(s){return s==='.fag-mask'?[0,1,2,3].map(i=>this.querySelector(s+i)):[]},
     remove(){if(layer===this)layer=null},scrollIntoView(x){scrolls.push({id,x})}
   };
 }
 for(const s of ['#page-home.active-page','#page-quiz.active-page','#scope-studio:not([hidden])','#btn-home-start','#dongfu-scope-save','#option-btn-0','#btn-next-step','#btn-quiz-home','.free-practice-recap[open]','.free-practice-recap[open] [data-recap-home]'])nodes.set(s,el(s));
 const document={documentElement:{clientWidth:390,clientHeight:844},body:{append(n){layer=n}},
   querySelector(s){
     if(s.startsWith('#first-visit-layer,'))return blocked?{}:null;
     if(s==='#page-home.active-page'&&page!=='home'||s==='#page-quiz.active-page'&&page!=='quiz'||s==='#scope-studio:not([hidden])'&&!scopeOpen||s.startsWith('.free-practice-recap')&&!recap)return null;
     return nodes.get(s)||null;
   },createElement:()=>el('guide'),addEventListener(s,fn){listeners.set('doc:'+s,fn)}};
 const window={getCurrentUserData:()=>({uid:owner}),getComputedStyle:()=>({}),addEventListener(s,fn){listeners.set(s,fn)},
   dispatchEvent(){},showToast(){},openCurriculumStudio(){scopeOpen=true},startFreeQuizFlow(){starts++;page='quiz'}};
 vm.runInNewContext(read('cultivation/first-answer-guide.js'),{window,document,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail}},setInterval(fn){timers.set(++nextTimer,fn);return nextTimer},clearInterval(id){timers.delete(id)}});
 return {window,store,scrolls,nodes,step:()=>window.firstFreePracticeGuideStep(owner),layer:()=>layer,starts:()=>starts,
   tick:()=>{for(const fn of timers.values())fn();},setOwner:v=>{owner=v},setPage:v=>{page=v},setScope:v=>{scopeOpen=v},setRecap:v=>{recap=v},block:v=>{blocked=v},
   scopeSaved:(uid=owner,origin='page-home')=>{scopeOpen=false;listeners.get('qingyun:tactical-tutorial')({detail:{uid,kind:'scope-saved',origin}})},title:()=>layer?.querySelector('h2').textContent};
}
test('new accounts enter the real free practice page; tactical controls are never locked',()=>{
 const h=harness();h.window.scheduleFirstAnswerGuide('u1',false);assert.equal(h.layer(),null);
 h.window.scheduleFirstAnswerGuide('u1',true);assert.equal(h.title(),'進入自由問道');
 assert.equal(h.window.firstAnswerGuideStep('u1'),-1);
 assert.equal(h.window.firstAnswerGuideMoveSelected('u1'),false);
 h.block(true);h.tick();assert.equal(h.layer(),null);h.block(false);h.tick();assert.ok(h.layer());
});
test('real scope save, confirmed answer, next question, recap and return drive the new tutorial',()=>{
 const h=harness();h.window.scheduleFirstAnswerGuide('u1',true);
 assert.equal(h.window.beginFirstFreePracticeGuide('u1'),true);assert.equal(h.step(),1);assert.equal(h.title(),'設定學習範圍');
 h.scopeSaved('foreign');assert.equal(h.step(),1);h.setScope(true);
 h.scopeSaved('u1','page-quiz');assert.equal(h.step(),1);h.setScope(true);
 h.scopeSaved();assert.equal(h.starts(),1);assert.equal(h.step(),2);h.tick();assert.equal(h.title(),'完成第一題');
 h.window.advanceFirstFreePracticeGuide('foreign','answered');assert.equal(h.step(),2);
 h.window.advanceFirstFreePracticeGuide('u1','next');assert.equal(h.step(),2);
 h.window.advanceFirstFreePracticeGuide('u1','answered');assert.equal(h.step(),3);assert.equal(h.title(),'繼續練習');
 h.window.advanceFirstFreePracticeGuide('u1','next');assert.equal(h.step(),4);assert.equal(h.title(),'結束修行');
 h.setRecap(true);h.window.advanceFirstFreePracticeGuide('u1','recap');assert.equal(h.step(),5);assert.equal(h.title(),'查看修行成果');
 h.window.advanceFirstFreePracticeGuide('u1','recap-home');assert.equal(h.step(),-1);assert.equal(JSON.parse(h.store.get(key('u1'))).status,'done');
 h.window.scheduleFirstAnswerGuide('u1',true);assert.equal(h.step(),-1);
});
test('only the first real free-practice question moves its correct option to A and the frame is exact',()=>{
 const h=harness();h.window.scheduleFirstAnswerGuide('u1',true);h.window.beginFirstFreePracticeGuide('u1');h.scopeSaved();h.tick();
 const q={data:{opts:['wrong','correct','other'],ans:1}};
 assert.equal(h.window.arrangeFreePracticeGuideAnswerA('foreign',q),false);
 assert.equal(h.window.arrangeFreePracticeGuideAnswerA('u1',q),true);assert.deepEqual(q.data,{opts:['correct','wrong','other'],ans:0});
 assert.equal(h.layer().querySelector('.fag-highlight').style.height,'44px');
 h.window.advanceFirstFreePracticeGuide('u1','answered');assert.equal(h.window.arrangeFreePracticeGuideAnswerA('u1',q),false);
});
test('scope cancellation, account changes and interrupted sessions are safe',()=>{
 const h=harness();h.window.scheduleFirstAnswerGuide('u1',true);h.window.beginFirstFreePracticeGuide('u1');
 h.setScope(false);h.tick();assert.equal(h.step(),0);
 h.window.beginFirstFreePracticeGuide('u1');h.scopeSaved();h.window.advanceFirstFreePracticeGuide('u1','answered');
 h.setOwner('u2');h.tick();assert.equal(h.layer(),null);assert.equal(h.step(),-1);
 h.setOwner('u1');h.setPage('home');h.window.scheduleFirstAnswerGuide('u1',false);assert.equal(h.step(),2);assert.equal(h.title(),'繼續自由問道');
 h.window.skipFirstAnswerGuide('u2');assert.equal(h.step(),2);h.window.skipFirstAnswerGuide('u1');assert.equal(h.step(),-1);
});
test('legacy done stays done, while a pending tactical tutorial migrates to current free practice',()=>{
 const h=harness({'qingyun:tactical-first-turn:v2:u1':JSON.stringify({status:'done',step:13})});
 h.window.scheduleFirstAnswerGuide('u1',true);assert.equal(h.step(),-1);
 const pending=harness({'qingyun:tactical-first-turn:v2:u1':JSON.stringify({status:'pending',step:8,roomId:'old'})});
 pending.window.scheduleFirstAnswerGuide('u1',false);assert.equal(pending.step(),0);assert.equal(pending.title(),'進入自由問道');
});
test('the actual free practice settlement updates onboarding, not the tactical question handler',()=>{
 const src=read('main-legacy.js');
 assert.match(src,/window\.beginFirstFreePracticeGuide\?\.\(uid\)/);
 assert.match(src,/window\.advanceFirstFreePracticeGuide\?\.\(session\.uid, 'answered'\)/);
 assert.match(src,/window\.advanceFirstFreePracticeGuide\?\.\(session\.uid, 'recap-home'\)/);
 assert.match(src,/if \(!trialQuestionSession && freePracticeSession\?\.uid === account\) window\.advanceFirstFreePracticeGuide/);
 assert.doesNotMatch(src,/guideStep===3 && index!==0/);
 const css=read('styles/first-visit.css');
 assert.match(css,/prefers-reduced-motion:reduce\)\{#first-answer-guide \.fag-highlight\{animation:none!important/);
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
test('settings is a direct accessible masthead destination and does not bypass existing routing',()=>{
 const html=read('index.html'),nav=read('cultivation/sect-navigation-v3.js'),css=read('styles/sect-navigation-v3.css');
 assert.match(html,/id="sect-settings"[^>]*aria-label="設定"[^>]*hidden/);
 assert.match(nav,/settings\.hidden = !visible/);
 assert.match(nav,/controlsAllowed\(\) && source && !isDisabled\(source\).*activateEntry\(settingsEntry, source\)/);
 assert.match(nav,/settings\.setAttribute\('aria-current','page'\)/);
 assert.match(css,/\.sect-settings-control\{[^}]*min-width:44px;min-height:44px/);
});
