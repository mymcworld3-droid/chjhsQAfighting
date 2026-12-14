'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'public/cultivation/tactical-combat.js'),'utf8');
const styles=fs.readFileSync(path.join(root,'public/styles/tactical-question-pair.css'),'utf8');
const mainHtml=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
const mainCss=fs.readFileSync(path.join(root,'public/styles/quiz-scroll.css'),'utf8');
const mainJs=fs.readFileSync(path.join(root,'public/main-legacy.js'),'utf8');
const cut=(from,to)=>{
  const start=source.indexOf(from),end=source.indexOf(to,start);
  assert.ok(start>=0&&end>start,'source anchors must exist: '+from);
  return source.slice(start,end);
};
const sample=id=>({id,q:'第 '+id+' 題：下面哪個答案正確？',opts:['甲','乙','丙','丁'],subject:'國文',topic:'字義'});
const display=x=>String(x);
const presentation=require('../public/cultivation/question-presentation.js');
const sheet=new Function('rich','esc','pairChoices','state','globalThis',
  cut('function questionSheet(','function setQuizContext(')+'return questionSheet;'
)(display,display,[-1,-1],{mode:'pve'},{QAQuestionPresentation:presentation});
const makeLayout=new Function('quizTools','questionSheet','pairQuestions','state','pairDisplayIndex','pairReviews','globalThis',
  cut('function pairWhiteboardMarkup(){','async function submitPair(){')+'return pairLayout;'
);
const layout=(index=0,reviews=[])=>makeLayout(
  ()=>'<section class="tc-question-tools"></section>',sheet,[sample('1'),sample('2')],
  {quizRound:0},index,reviews,{QAQuestionPresentation:presentation}
)();

test('each stamina question keeps the free-question card, four answer rows and two tools in the footer',()=>{
  const stem=sheet(sample('1'),null,0);
  const common=['text-lg font-bold leading-relaxed relative z-10 text-white',
    'w-full text-left p-4 bg-slate-700 hover:bg-slate-600 rounded-lg transition border',
    'quiz-footer-actions'];
  for(const fragment of common){
    assert.ok(mainHtml.includes(fragment)||mainJs.includes(fragment),'main quiz lacks canonical fragment '+fragment);
    assert.ok(stem.includes(fragment),'stamina quiz has drifted from main quiz: '+fragment);
  }
  assert.match(stem,/glass-panel p-6 rounded-2xl mb-4 border-l-4/);
  assert.match(stem,/quiz-card-tools absolute top-3 right-3/);
  assert.match(mainHtml,/class="glass-panel relative quiz-sheet"/);
  assert.equal((stem.match(/data-choice-for="0"/g)||[]).length,4);
  assert.equal((stem.match(/class="flex-1 py-3 text-gray-600 text-xs text-center/g)||[]).length,2);
  assert.doesNotMatch(stem,/data-dismiss/);
  assert.match(stem,/data-question-report-for="0"/);
  assert.match(stem,/data-question-helper-for="0"/);
  assert.match(stem,/quiz-whiteboard-toggle/);
});

test('stamina questions are reviewed one at a time, with explanation before advancing',()=>{
  const rendered=layout();
  assert.equal((rendered.match(/class="tc-pair-entry"/g)||[]).length,1);
  assert.equal((rendered.match(/data-submit-pair/g)||[]).length,1);
  assert.match(rendered,/點選答案後直接批改/);
  assert.doesNotMatch(rendered,/一次送出兩題/);
  assert.match(rendered,/quiz-main-column tc-pair-column/);
  assert.match(rendered,/quiz-question-helper-layout helper-collapsed/);
  assert.match(styles,/\.tc-pair-list\{display:flex;flex-direction:column/);
  assert.doesNotMatch(styles,/grid-template-columns:repeat\(2/);
});

test('there is only one way back to the battlefield before and after the final review',()=>{
  const review={opts:sample('2').opts,answerIndex:0,choice:0,correct:true,gain:4,explanation:'甲正確'};
  const inProgress=layout(1);
  const lastReview=layout(1,[review,review]);
  for(const rendered of [inProgress,lastReview])assert.equal((rendered.match(/data-dismiss/g)||[]).length,1);
  assert.match(inProgress,/data-dismiss aria-label="返回戰場"/);
  assert.match(lastReview,/tc-pair-next" data-dismiss/);
  assert.match(mainCss,/body\.trial-question-active #quiz-container:has\(#feedback-section:not\(\.hidden\)\) #btn-quiz-home\s*\{\s*display:none!important/);
});

test('stamina sheet uses full available width without the main page 820px cap, retaining whiteboard and option sizing',()=>{
  assert.match(mainCss,/max-width:\s*820px/); // Legacy main page remains unchanged.
  assert.match(styles,/grid-template-columns:minmax\(0,1fr\)/);
  assert.match(styles,/width:100%!important;\s*max-width:none!important;/);
  assert.doesNotMatch(styles,/width:min\(820px,100%\)/);
  assert.match(mainCss,/min-height:\s*68px/);
  assert.match(styles,/min-height:68px/);
  assert.match(mainCss,/padding:\s*16px 20px/);
  assert.match(styles,/padding:16px 20px/);
  assert.match(styles,/padding:60px 32px 30px/);
  assert.match(source,/function redrawPairWhiteboard\(\)/);
  assert.match(layout(),/data-pair-whiteboard-canvas/);
});

test('review reproduces the main feedback structure without changing either question',()=>{
  const reviewed=sheet(sample('1'),{
    q:sample('1').q,opts:sample('1').opts,answerIndex:0,choice:1,
    correct:false,gain:1,explanation:'依據條件可得甲'
  },0);
  assert.match(reviewed,/bg-slate-950\/50 p-4 rounded-lg/);
  assert.match(mainHtml,/bg-slate-950\/50 p-4 rounded-lg/);
  assert.match(reviewed,/題解參悟/);
  assert.match(reviewed,/bg-green-600/);
  assert.match(reviewed,/bg-red-600/);
  assert.match(styles,/\.tc-feedback-section\.glass-panel/);
});

test('PvE uses the shared answer page and its ordinary cultivation feedback',()=>{
  const legacy=fs.readFileSync(path.join(root,'public/main-legacy.js'),'utf8');
  assert.match(source,/const study=window\.QATrialQuestion/);
  assert.match(source,/root\.hidden=true;\s*await study\.open/);
  assert.match(legacy,/renderQuiz\(quiz\.data, quiz\.rank, quiz\.badge, \{ onAnswer: choose \}\)/);
  assert.match(legacy,/handleAnswer\(review\.choice, review\.answerIndex, quiz\.data\.q, review\.explanation, settlement\)/);
  assert.match(legacy,/beginSoloCultivationFeedback/);
});


test('the tactical stem and whiteboard set their own ink and share formula color rules with options',()=>{
  assert.match(styles,/\.tc-question-sheet \.tc-question\{\s*color:#000!important;/);
  assert.match(styles,/\.tc-pair-whiteboard \.quiz-whiteboard-question\{\s*color:#000!important;/);
  assert.doesNotMatch(styles,/-webkit-text-fill-color:|mjx-container|\.katex/);
  assert.match(styles,/\.tc-options > button\{/);
  assert.match(styles,/color:#eee8d5!important/);
});

test('PvE returns to the battlefield after each answer and can reopen charging until both uses are spent',async()=>{
  const rules=require('../public/cultivation/tactical-rules.js');
  const eligibility=source.slice(source.indexOf('function canQuestion()'),source.indexOf('async function api('));
  const soloPage=source.slice(source.indexOf('async function soloBattleQuestion()'),source.indexOf('async function question()'));
  const setup=new Function('R','state','study',`
    const uid='hero',epoch=0,clockOffset=0,root={hidden:false},renderer={setPaused(){}};
    const moyuanEncounter=null,shenEncounter=null;
    const window={QATrialQuestion:study},document={querySelector:()=>null};
    const myActor=()=>state.actors[0],valid=()=>true,close=()=>{},hideModal=()=>{},paint=()=>{},$=()=>null;
    const tutorialStep=()=>-1,tutorialEvent=()=>{};
    ${eligibility}${soloPage}
    return {canQuestion,soloBattleQuestion,root};
  `);
  const hero={uid:'hero',hp:100,questions:0,stamina:10};
  const state={id:'test',mode:'pve',status:'active',turn:1,turnUid:hero.uid,actors:[hero]};
  let callbacks,open=false,advanced=0;
  const study={
    open(options){callbacks=options;open=true;},
    close(){const wasOpen=open;open=false;return wasOpen;},
    next(){advanced++;}
  };
  const flow=setup(rules,state,study);
  for(let use=1;use<=2;use++){
    assert.equal(flow.canQuestion(),true);
    await flow.soloBattleQuestion();
    assert.equal(flow.root.hidden,true);
    if(use===1){
      await callbacks.skip();
      assert.equal(advanced,1);
      assert.equal(flow.root.hidden,true);
    }
    hero.questions=use;
    callbacks.next();
    assert.equal(flow.root.hidden,false);
    assert.equal(advanced,1);
  }
  assert.equal(flow.canQuestion(),false);
});
