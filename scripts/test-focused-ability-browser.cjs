'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
const R=require('../focused-ability-report.cjs'),Rules=require('../public/cultivation/adaptive-learning-rules.js');
const scopeId='a'.repeat(24),conceptId='c_'+'1'.repeat(16),f1='f_'+'1'.repeat(16),f2='f_'+'2'.repeat(16);
const scope={scopeId,subject:'數學',topic:'向量與幾何',level:'高中二年級'};
const facets=[{id:f1,conceptId,concept:'向量',name:'內積適用條件',forms:['comparison']},{id:f2,conceptId,concept:'向量',name:'投影推理',forms:['comparison'],discovered:true}];
const plan={scopeId,concepts:[{id:conceptId,name:'向量',methods:facets}],facets};
const now=Date.now(),raw=Rules.record(null,{scopeId,conceptId,facetId:f1,questionId:'question_123',difficulty:'medium',role:'reinforce',focusedFollowup:{kind:'correction',anchorId:'original_123'}},{correct:true,help:0,at:now-4*86400000});
const report=R.build(scope,plan,raw,{now});
const empty=R.build({...scope,topic:'尚未練習的範圍'},null,null,{now});
(async()=>{
 const engine=process.env.REALM_BROWSER==='webkit'?webkit:chromium,browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const css=fs.readFileSync('public/styles/ability-insights.css','utf8');
  await page.setContent('<style>*{box-sizing:border-box}body{margin:0;background:#171914;color:#eee}main{padding:12px}section{min-width:0}'+css+'</style><main id="page-settings" class="active-page"><div class="dongfu-analysis-card is-collapsed"><p data-i18n="analysis_desc">舊說明</p><div id="percentile-display" hidden></div><div id="chart-controls"></div><div class="relative"><canvas id="knowledgeChart"></canvas></div></div></main><style id="ability-insights-style"></style>');
  for(const file of ['knowledge-points.js','ability-insights-core.js'])await page.addScriptTag({content:fs.readFileSync('public/cultivation/'+file,'utf8')});
  await page.evaluate(({report,empty})=>{
    window.uid='u1';window.getMainUser=()=>window.uid?{uid:window.uid}:null;
    window.settings={sourceMode:'focused',focusedUnits:[{path:'數學/高中二年級/下學期',detail:'向量與幾何'},{path:'數學/高中二年級/下學期',detail:'尚未練習的範圍'}]};
    window.calls=[];window.report=report;window.empty=empty;window.practice=0;
    window.startQuizFlow=()=>window.practice++;
    window.openCurriculumStudio=()=>window.scopeOpened=true;
    window.authenticatedMainFetch=async(_url,init)=>{const detail=JSON.parse(init.body).adaptiveScope.detail;window.calls.push([window.uid,detail]);return {ok:true,json:async()=>({ok:true,report:detail==='向量與幾何'&&window.uid==='u1'?window.report:window.empty})};};
    window.getApp=()=>null;window.getFirestore=()=>null;window.collection=()=>null;window.query=()=>null;window.where=()=>null;window.orderBy=()=>null;window.limit=()=>null;window.getDocs=async()=>({docs:[]});
    window.QACommunityPresentation={metricMarkup:(label,value)=>'<div>'+label+' '+value+'</div>'};
    window.renderKnowledgeGraph=subject=>window.QAAbilityGraph.render({targetSubject:subject,settings:window.settings,map:{}});
  },{report,empty});
  const src=fs.readFileSync('public/cultivation/ability-insights-ui.js','utf8').replace(/^import .*;\n/gm,'');
  await page.addScriptTag({content:src});
  await page.evaluate(()=>window.renderKnowledgeGraph());
  assert.equal(await page.evaluate(()=>window.calls.length),0,'collapsed analysis must not buy reads');
  await page.evaluate(()=>{document.querySelector('.dongfu-analysis-card').classList.remove('is-collapsed');window.dispatchEvent(new Event('dongfu:analysis-open'));});
  await page.locator('.focus-stats').waitFor();
  assert.equal(await page.locator('#focus-analysis-history').isVisible(),false);
  assert.match(await page.locator('#focus-analysis-content').textContent(),/考法涵蓋1 \/ 2/);
  assert.match(await page.locator('.focus-follow-list').last().textContent(),/已到期/);
  await page.locator('.focus-concept summary').click();
  assert.match(await page.locator('.focus-concept').textContent(),/投影推理/);
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:667,height:375},{width:1440,height:900}]){
   await page.setViewportSize(viewport);
   assert.ok(await page.locator('#focus-analysis-root').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'report must fit viewport');
  }
  await page.locator('[data-focus-practice]').click();assert.equal(await page.evaluate(()=>window.practice),1);
  await page.locator('#focus-scope-select').selectOption('1');
  await page.locator('.focus-empty').waitFor();assert.match(await page.locator('.focus-empty').textContent(),/尚未建立/);
  await page.locator('#focus-scope-select').selectOption('0');await page.locator('.focus-stats').waitFor();
  await page.locator('[data-focus-mode="history"]').click();
  assert.equal(await page.locator('#focus-analysis-current').isVisible(),false);assert.equal(await page.locator('#focus-analysis-history').isVisible(),true);
  await page.locator('[data-focus-mode="focused"]').click();await page.locator('.focus-stats').waitFor();
  await page.evaluate(()=>{window.uid='u2';window.dispatchEvent(new Event('xiuxian:user-ready'));window.renderKnowledgeGraph();});
  await page.waitForFunction(()=>document.querySelector('.focus-empty')?.textContent.includes('尚未建立'));
  assert.equal(await page.locator('.focus-stats').count(),0);
  assert.equal(await page.locator('#focus-analysis-content').textContent().then(x=>x.includes('投影推理')),false);
  assert.deepEqual(errors,[]);console.log('Scope-first ability report browser fixtures passed',process.env.REALM_BROWSER||'chromium');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
