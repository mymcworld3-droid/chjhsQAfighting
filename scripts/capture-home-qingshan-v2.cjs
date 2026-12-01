'use strict';
// Static visual baseline: real repository HTML/CSS/assets, no player session or APIs.
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const fs=require('node:fs/promises'),path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'public');
const out=path.resolve(process.argv[3]||'home-visual');
const mode=process.argv[4]||'baseline';
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json'};
const server=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const file=path.resolve(root,'.'+(name==='/'?'/stage.html':name==='/app.html'?'/index.html':name));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
 const body=await fs.readFile(file);
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(body);
}catch{res.writeHead(404).end()}});
const sizes=[[1280,720],[390,844],[844,390],[1440,900],[768,1024],[430,932],[320,568],[568,320],[1024,768]];
(async()=>{
 await fs.mkdir(out,{recursive:true}); await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const results=[];
 try{
 for(const [width,height] of mode==='baseline'?sizes.slice(0,2):sizes){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
 const page=await ctx.newPage();
 const externalFailures=[];
 page.on('requestfailed',r=>{if(!r.url().startsWith('http://127.0.0.1:'))externalFailures.push(r.url().split('?')[0])});
 await page.route('**/main.js*',r=>r.abort());
 await page.route('**/cultivation/daily-vocabulary-page.js*',r=>r.abort());
 await page.route('**/api/**',r=>r.abort());
 await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
 const shell=await page.waitForSelector('#game-frame',{state:'attached'});
 const frame=await shell.contentFrame();
 await frame.waitForSelector('#page-home',{state:'attached'});
 await frame.evaluate(()=>{
  document.body.classList.add('ui-cleanup','xianxia-theme');
  document.getElementById('login-screen')?.classList.add('hidden');
  document.getElementById('bottom-nav')?.classList.remove('hidden');
  document.querySelectorAll('.page-section').forEach(el=>{el.classList.add('hidden');el.classList.remove('active-page');el.style.display='none'});
  const home=document.getElementById('page-home');home.classList.remove('hidden');home.classList.add('active-page');home.style.removeProperty('display');
  // Fixed illustrative fixture, never actual user records. Same fixture on base/head.
  const set=(id,value)=>{const e=document.getElementById(id);if(e)e.textContent=value};
  set('xiuxian-realm','築基期');set('xiuxian-sub','初入仙途');set('xiuxian-score','68 修為');set('xiuxian-next','32 修為');
  document.getElementById('xiuxian-progress').style.width='68%';
  set('home-spirit-stones-count','1,280');set('home-trial-ecology-name','竹影溪谷');set('home-trial-ecology-stage','問道試煉 · 第 12 關');
  const bonus=document.getElementById('home-answer-bonus');bonus.hidden=false;bonus.textContent='武器精通 +10% · 悟道值 6 / 10';
  const slot=document.getElementById('quest-spotlight-slot');slot.hidden=false;
  set('quest-spotlight-title','通過問道試煉');set('quest-spotlight-progress','3 / 5');set('quest-spotlight-reward','獎勵：示意');set('quest-spotlight-action','查看任務');
  document.querySelector('main').scrollTop=0;
 });
 await frame.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3000))]));
 await page.waitForTimeout(800);
 const measurement=await frame.evaluate(()=>{
  const bounds=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),bottom:Math.round(r.bottom)}};
  const b=s=>bounds(document.querySelector(s));
  const home=document.querySelector('#page-home');
  const actions=[...home.querySelectorAll('[data-home-action]')].map(e=>({action:e.dataset.homeAction,...bounds(e)}));
  const rail=document.querySelector('#bottom-nav'),head=document.querySelector('.app-corner-header');
  return {viewport:[innerWidth,innerHeight],docWidth:document.documentElement.scrollWidth,homeWidth:home.clientWidth,homeScrollWidth:home.scrollWidth,
   home:b('#page-home'),layout:b('#page-home>.home-layout'),realm:b('#xiuxian-panel'),portal:b('#home-realm-emblem'),trial:b('#btn-home-start'),free:b('#btn-home-free-quiz'),
   daily:b('.home-daily-progress'),records:b('.home-records'),stones:b('#home-spirit-stones'),header:bounds(head),nav:bounds(rail),actions,
   headerMarkup:head?.outerHTML,navMarkup:rail?.outerHTML,
   imageLoaded:document.querySelector('#home-trial-ecology-image')?.naturalWidth>0,
   stage2Art:(()=>{const bg=home.querySelector('.home-v2-background'),ring=home.querySelector('.home-v2-portal-ring'),image=home.querySelector('#home-trial-ecology-image');
     if(!bg||!ring)return null;
     return {loaded:image.naturalWidth>0,background:getComputedStyle(bg).backgroundImage,ring:getComputedStyle(ring).backgroundImage,
       decorative:getComputedStyle(bg).pointerEvents==='none'&&getComputedStyle(ring).pointerEvents==='none'&&bg.getAttribute('aria-hidden')==='true'&&ring.getAttribute('aria-hidden')==='true',
       assets:performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/assets/home-v2/'))};})(),
   ids:[...home.querySelectorAll('[id]')].map(e=>e.id).sort(),
   mainStyles:{paddingTop:getComputedStyle(document.querySelector('main')).paddingTop,paddingBottom:getComputedStyle(document.querySelector('main')).paddingBottom}};
 });
 const shellState=await page.evaluate(()=>window.QAGameStage?.getState());
 results.push({width,height,shellState,...measurement,externalFailures:[...new Set(externalFailures)]});
 await page.screenshot({path:path.join(out,width+'x'+height+'.png'),animations:'disabled'});
 await ctx.close();
 }
 await fs.writeFile(path.join(out,'measurements.json'),JSON.stringify({mode,fixture:'static original markup and sample values; no authenticated gameplay',results},null,2));
 assert.ok(results.every(r=>r.home?.w>0&&r.trial?.w>0&&r.actions.length===7),'actual homepage and all entries rendered');
 console.log(JSON.stringify(results.map(r=>({width:r.width,height:r.height,home:r.home,trial:r.trial,nav:r.nav,actions:r.actions,externalFailures:r.externalFailures})),null,2));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
