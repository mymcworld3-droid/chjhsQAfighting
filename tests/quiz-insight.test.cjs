'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../public/cultivation/answer-cultivation-bonus.js'),H=require('../public/cultivation/quiz-insight.js');
const project=raw=>H.project('u1',{uid:'u1',stats:{answerCultivationV1:raw}});
test('ten verified correct answers fill ten seals, then burn for the next three correct answers',()=>{
 let state=B.normalize(null);
 for(let i=0;i<10;i++){
   const view=project(state);
   assert.equal(view.lit,i);assert.equal(view.burning,false);
   state=B.award(state,2,true,1).state;
 }
 for(let remaining=3;remaining>0;remaining--){
   const view=project(state);
   assert.equal(view.burning,true);assert.equal(view.lit,10);assert.equal(view.value,remaining);
   assert.equal(view.unit,'題');assert.match(view.accessible,/額外增加 100%/);
   state=B.award(state,0,false,1).state;assert.deepEqual(project(state),view);
   state=B.award(state,2,true,1).state;
 }
 assert.equal(project(state).burning,false);assert.equal(project(state).lit,0);
 assert.equal(project(B.award(state,2,true,1).state).lit,1);
});
test('account switch and absent stats cannot project a previous account gauge',()=>{
 assert.equal(H.project('u2',{uid:'u1',stats:{answerCultivationV1:{remaining:3}}}),null);
 assert.equal(H.project('',{uid:'u1',stats:{}}),null);
 assert.equal(H.project('u1',{uid:'u1'}),null);
 assert.equal(project({remaining:999}).value,3);assert.equal(project({progress:999}).lit,9);
});
test('HUD only lives in shared quiz page, with lifecycle gates, no network calls and reduced motion',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const html=read('public/index.html'),source=read('public/cultivation/quiz-insight.js'),css=read('public/styles/quiz-insight.css'),legacy=read('public/main-legacy.js');
 assert.equal((html.match(/id="quiz-insight"/g)||[]).length,1);
 assert.ok(html.indexOf('id="page-quiz"')<html.indexOf('id="quiz-container"'));
 assert.ok(html.indexOf('id="quiz-container"')<html.indexOf('id="quiz-insight"'));
 const card=html.slice(html.indexOf('class="quiz-main-column"'),html.indexOf('id="quiz-whiteboard-panel"'));
 assert.match(card,/id="question-text"[^>]*>[\s\S]*?<\/h3>\s*<section id="quiz-insight"/);
 assert.match(card,/id="quiz-insight"[\s\S]*?class="qy-insight-meter"/);
 assert.doesNotMatch(html,/id="home-answer-bonus"/);
 assert.match(source,/xiuxian:stats-updated/);assert.match(source,/!container.classList.contains\('hidden'\)/);
 assert.match(source,/owner!==uid/);assert.doesNotMatch(source,/fetch\(|setInterval\(|updateDoc\(/);
 assert.match(css,/data-insight-mode=burning/);assert.match(css,/qy-insight-burn/);
 assert.match(css,/prefers-reduced-motion:reduce/);assert.match(legacy,/QAQuizInsight\?\.install/);
});

test('golden spirit wisps retain fixed pixel aspect across wide screens and pause when hidden',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const html=read('public/index.html'),css=read('public/styles/quiz-insight.css');
 assert.match(html,/<div class="qy-insight-flames" aria-hidden="true"><\/div>/);
 assert.doesNotMatch(html,/<svg class="qy-insight-flames"/);
 assert.match(css,/background-repeat:repeat-x/);
 assert.match(css,/background-size:102px 24px/);
 assert.match(css,/background-size:79px 19px/);
 assert.match(css,/data-insight-mode=burning\]\[data-insight-paused=false\] .qy-insight-flames::before/);
 assert.match(css,/prefers-reduced-motion:reduce[\s\S]*?\.qy-insight-flames::after\{animation:none!important/);
});
