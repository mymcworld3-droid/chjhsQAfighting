'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
(async()=>{
 const engine=process.env.REALM_BROWSER==='webkit'?webkit:chromium,browser=await engine.launch({headless:true});
 try{
 const page=await browser.newPage();
 const css=fs.readFileSync('public/styles/quest-system.css','utf8');
 const live=fs.readFileSync('public/cultivation/xiuxian-live-sync.js','utf8');
 await page.setContent('<style>body{margin:0;background:#25251c;color:white}#xiuxian-panel{width:min(100%,320px);box-sizing:border-box;padding:8px}.xiuxian-row{display:flex;justify-content:space-between;gap:4px}.xiuxian-bar{height:8px;background:#333}.xiuxian-bar>div{height:100%}button{position:relative}'+css+'</style><main id="page-home"><section id="xiuxian-panel"><span id="xiuxian-realm"></span><span id="xiuxian-sub"></span><span id="xiuxian-score"></span><div class="xiuxian-bar"><div id="xiuxian-progress"></div></div><div class="xiuxian-row"><span id="xiuxian-progress-label"></span><span id="xiuxian-next"></span></div></section><button data-home-action="path"><span>仙道</span><b id="home-path-ready-dot"></b></button></main>');
 await page.evaluate(()=>{window.limitImmortalRank=i=>i;window.getCurrentUserData=()=>({stats:{totalScore:19}});window.state={kind:'normal'};window.getRealmPromotionGuidance=()=>window.state;window.openCultivationPathQuests=()=>window.opens=(window.opens||0)+1;});
 await page.addScriptTag({content:live});
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:768,height:1024},{width:667,height:375},{width:1440,height:900}]){
  await page.setViewportSize(viewport);
  for(const kind of ['capped','ready']){
   await page.evaluate(kind=>{window.state={kind,targetRealm:'築基'};document.documentElement.classList.toggle('qa-realm-promotion-ready',kind==='ready');document.documentElement.classList.toggle('qa-realm-promotion-capped',kind==='capped');window.dispatchEvent(new Event('xiuxian:realm-guidance-updated'));},kind);
   assert.equal(await page.locator('#xiuxian-progress-label').textContent(),'修為滿溢');
   assert.equal(await page.locator('#xiuxian-next').getAttribute('role'),'button');
   assert.ok(await page.locator('.xiuxian-row').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   const previous=await page.evaluate(()=>window.opens||0);await page.locator('#xiuxian-next').press('Enter');assert.equal(await page.evaluate(()=>window.opens),previous+1);
   await page.evaluate(()=>{const s=document.createElement('div');s.id='xiuxian-story-layer';document.body.append(s);});
   assert.equal(await page.locator('#xiuxian-next').evaluate(e=>getComputedStyle(e).visibility),'hidden');
   assert.equal(await page.locator('[data-home-action="path"]').evaluate(e=>getComputedStyle(e).animationName),'none');
   await page.evaluate(()=>document.getElementById('xiuxian-story-layer').remove());
  }
 }
 console.log('Realm guidance browser fixtures passed',process.env.REALM_BROWSER||'chromium');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
