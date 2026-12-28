const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const main = fs.readFileSync(path.join(__dirname,'../public/main-legacy.js'),'utf8');
const editor = fs.readFileSync(path.join(__dirname,'../public/cultivation/quiz-scope-exclusion.js'),'utf8').replace(/^import .*;$/gm,'');
function section(start,end){
  const a=main.indexOf(start),b=main.indexOf(end,a);assert.ok(a>=0&&b>a);return main.slice(a,b);
}
function fixture({answered=false,trial=false,page='page-quiz'}={}){
  const quiz={data:{q:'超範圍題'},adaptive:{scope:{path:'物理/向量'}}};
  const auth={currentUser:{uid:'u1'}},player={};
  let opens=0,towers=0,syncs=0,trialNext=0;
  const handlers={}, nodes=new Map();
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.style={};this.value='';this.isConnected=true;}
    setAttribute(){}
    append(...children){this.children.push(...children);for(const child of children)if(child.id)nodes.set(child.id,child);}
    appendChild(child){this.append(child);}
    replaceChildren(){this.children=[];}
    addEventListener(name,fn){this[name]=fn;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    remove(){this.isConnected=false;if(this.id)nodes.delete(this.id);}
    focus(){}
  }
  const feedback={classList:{contains:()=>!answered}};
  const doc={getElementById:id=>id==='page-quiz'?{classList:{contains:()=>page==='page-quiz'}}:id==='feedback-section'?feedback:nodes.get(id),
    createElement:tag=>new Element(tag),head:new Element('head'),body:new Element('body')};
  const w={currentActiveQuiz:quiz,startQuizFlow(){towers++;},isTrialQuestionSessionActive:()=>trial,
    QATrialQuestion:{next(){trialNext++;}},addEventListener(name,fn){handlers[name]=fn;},
    dispatchEvent(e){handlers[e.type]?.(e);},showToast(){}};
  let resolveSave;
  const context={window:w,document:doc,auth,currentUserData:player,answeredSoloQuizzes:new WeakSet(answered?[quiz]:[]),
    pendingQuizScopeExclusions:null,trialQuestionSession:trial?{}:null,
    syncSoloQuestionCache(){syncs++;w.currentActiveQuiz=null;},
    openSoloQuestionPage(){opens++;w.currentActiveQuiz={data:{q:'新題'}};},
    getMainUser:()=>auth.currentUser,
    authenticatedMainFetch:async(_,init)=>{
      const action=JSON.parse(init.body).action;
      if(action==='add'&&resolveSave)await new Promise(resolve=>resolveSave=resolve);
      return {ok:true,json:async()=>({ok:true,state:{revision:'new'},rules:[]})};
    },
    QAQuestionPresentation:{setLearningStatus(node,key,message){node.textContent=message;}},
    CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},console};
  vm.createContext(context);
  vm.runInContext(section("window.addEventListener('qa:scope-exclusions-updated'",'function recentSoloQuestionContext'),context);
  vm.runInContext(editor,context);
  function find(root,label){if(root.textContent===label)return root;for(const child of root.children){const result=find(child,label);if(result)return result;}}
  return {quiz,w,context,doc,player,auth,find,counts:()=>({opens,towers,syncs,trialNext}),setPage:p=>page=p,
    holdSave(){resolveSave=()=>{};},releaseSave(){resolveSave();},async open(){await w.openQuizScopeExclusion();const root=nodes.get('quiz-scope-exclusion-dialog');nodes.get('quiz-scope-exclusion-text').value='不要考三維內積';return {root,save:find(root,'儲存禁出規則')};}};
}
test('scope save replaces unanswered free-practice question and closes the dialog even when the public entry opens the tower',async()=>{
  const h=fixture(),{root,save}=await h.open();await save.onclick();
  assert.deepEqual(h.counts(),{opens:1,towers:0,syncs:1,trialNext:0});
  assert.equal(h.w.currentActiveQuiz.data.q,'新題');assert.equal(root.isConnected,false);
  assert.equal(h.player.questionScopeExclusions.revision,'new');
});
test('scope save keeps answered review until explicit next',async()=>{
  const h=fixture({answered:true}),{root,save}=await h.open();await save.onclick();
  assert.equal(root.isConnected,false);assert.equal(h.w.currentActiveQuiz,h.quiz);
  assert.deepEqual(h.counts(),{opens:0,towers:0,syncs:0,trialNext:0});
  assert.equal(h.context.pendingQuizScopeExclusions.revision,'new');
});
test('scope save in tactical study calls the active trial replacement, not navigation to tower',async()=>{
  const h=fixture({trial:true}),{root,save}=await h.open();await save.onclick();
  assert.equal(root.isConnected,false);assert.deepEqual(h.counts(),{opens:0,towers:0,syncs:0,trialNext:1});
});
test('scope save response after leaving study persists rule without reopening the question or tower',async()=>{
  const h=fixture(),{save}=await h.open();h.holdSave();const saving=save.onclick();h.setPage('page-home');h.releaseSave();await saving;
  assert.deepEqual(h.counts(),{opens:0,towers:0,syncs:1,trialNext:0});
});
test('scope save response for a signed-out account cannot affect the new account',async()=>{
  const h=fixture(),{save}=await h.open();h.holdSave();const saving=save.onclick();h.auth.currentUser={uid:'u2'};h.releaseSave();await saving;
  assert.deepEqual(h.counts(),{opens:0,towers:0,syncs:0,trialNext:0});assert.equal(h.player.questionScopeExclusions,undefined);
});
test('verified wrong-question skip owns a guarded local replacement instead of the global tower entry',()=>{
  const code=section('        const skipVerifiedQuestion = () => {','        const retryReport =');
  for(const leave of [false,true]){
    let page='page-quiz',timer,opens=0,towers=0;const quiz={data:{q:'錯題'}},user={uid:'u1'};
    const ctx={window:{currentActiveQuiz:quiz,startQuizFlow(){towers++;}},quiz,user,auth:{currentUser:user},trial:null,soloQuizOpenSerial:0,
      document:{getElementById:()=>({classList:{contains:()=>page==='page-quiz'}})},closeReportModal(){},syncSoloQuestionCache(){},
      soloQuestionCache:{getActive:()=>quiz,consumeActive(){}},fillBuffer(){},setTimeout(fn){timer=fn;},openSoloQuestionPage(){opens++;}};
    vm.runInNewContext(code+'\nskipVerifiedQuestion();',ctx);
    if(leave)page='page-home';timer();assert.equal(opens,leave?0:1);assert.equal(towers,0);
  }
});
