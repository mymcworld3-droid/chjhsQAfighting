'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
(async()=>{
 const browser=await (process.env.REALM_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
 try{
 const page=await browser.newPage();
 const css=fs.readFileSync('public/styles/quest-system.css','utf8');
 const guidance=fs.readFileSync('public/cultivation/realm-guidance.js','utf8');
 const rules=fs.readFileSync('public/cultivation/quest-rules.js','utf8');
 const source=fs.readFileSync('public/cultivation/quest-system.js','utf8');
 const safe=source.slice(source.indexOf('  function safeReminderContext('),source.indexOf('  function peekGuidanceReminder('));
 await page.setContent('<style>'+css+'</style><main style="max-width:300px;color:#c9b47e"><button id="btn-home-free-quiz">自由問道<span class="home-free-quiz-task" hidden>仙道任務</span></button><button id="btn-home-start"><span class="font-sci">問道試煉</span></button><button id="nav-training"><div class="training-nav-orb" style="position:relative">修煉</div></button><button id="gameplay-weapon-dungeon-entry"><strong>武器副本</strong></button><section id="gameplay-dungeon-atlas"><div class="gameplay-atlas-heading"><h3>武器副本</h3></div><div class="gameplay-atlas-sites"><button data-atlas-dungeon="peak-stone">尖峰石域</button></div></section><section id="page-quiz"><div id="feedback-section"></div></section></main>');
 await page.addScriptTag({content:guidance});await page.addScriptTag({content:rules});await page.addScriptTag({content:safe+'\nwindow.safe=safeReminderContext;'});
 await page.evaluate(()=>{
  window.rows=XianxiaQuestRules.PATH.map(q=>({...q,current:0,locked:false,complete:false,claimed:false}));
  window.renderTasks=()=>{
   const routes=QARealmGuidance.taskDestinations(QARealmGuidance.activeTasks({pathRows:rows,realmGate:{autoPromotion:true}},{kind:'normal'}));
   document.documentElement.dataset.realmTaskRoutes=routes.join(' ');
  };
  renderTasks();
 });
 const has=async (selector,pseudo)=> (await page.locator(selector).evaluate((e,p)=>getComputedStyle(e,p).content,pseudo)).includes('仙道任務');
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:667,height:375},{width:1440,height:900}]){
  await page.setViewportSize(viewport);
  assert.equal(await page.locator('.home-free-quiz-task').isHidden(),true);
  assert.equal(await has('#btn-home-start .font-sci','::after'),false);
  assert.equal(await has('#gameplay-weapon-dungeon-entry strong','::after'),false);
  assert.equal(await has('#gameplay-dungeon-atlas h3','::after'),false);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.realmTaskRoutes),'');
  assert.equal(await has('[data-atlas-dungeon]','::after'),false,'no specific difficulty assignment');
 }
 await page.evaluate(()=>{rows=rows.map(q=>q.destination==='trial'?{...q,complete:true}:q);renderTasks();});
 assert.equal(await has('#btn-home-start .font-sci','::after'),false);
 await page.evaluate(()=>{const el=document.createElement('div');el.id='xiuxian-story-layer';document.body.append(el);});
 assert.equal(await has('#btn-home-free-quiz','::before'),false);
 await page.evaluate(()=>document.getElementById('xiuxian-story-layer').remove());
 assert.equal(await page.locator('.home-free-quiz-task').isHidden(),true);
 assert.deepEqual(await page.evaluate(()=>{
  const quiz=document.getElementById('page-quiz'),host=document.getElementById('feedback-section');
  quiz.classList.add('active-page');
  const before=safe(host);host.setAttribute('data-realm-confirmed-settlement','');const after=safe(host);
  const adaptive=document.createElement('section');adaptive.id='adaptive-game-practice';quiz.append(adaptive);const receipt=document.createElement('div');adaptive.append(receipt);const adaptiveBefore=safe(receipt);receipt.setAttribute('data-realm-confirmed-settlement','');const adaptiveAfter=safe(receipt);adaptive.remove();
  host.classList.add('hidden');const hidden=safe(host);
  const op=document.createElement('div');op.id='opportunity-overlay';document.body.append(op);
  const pending=safe(op);op.setAttribute('data-realm-confirmed-settlement','');const settled=safe(op);
  const story=document.createElement('div');story.id='xiuxian-story-layer';document.body.append(story);const blocked=safe(op);
  return [before,after,hidden,pending,settled,blocked,adaptiveBefore,adaptiveAfter];
 }),[false,true,false,false,true,false,false,true]);
 console.log('Automatic progression has no compulsory route markers; confirmed settlement guards passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
