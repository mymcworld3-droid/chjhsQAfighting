'use strict';
// Static visual baseline: real repository HTML/CSS/assets, no player session or APIs.
const {chromium,webkit}=require('playwright');
const engine=process.env.HOME_AUDIT_ENGINE==='webkit'?'webkit':'chromium';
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
// The real homepage module runs with an isolated account/data adapter, not
// the production auth or API. Only the browser's own image loader is exercised.
async function auditComponentRuntime(page,frame,out){
 const report=await frame.evaluate(async()=>{
   const names=['凡人','煉氣','築基','金丹','元嬰','化神','煉虛','合體','渡劫','半仙','真仙'];
   let uid='audit-a',player={uid,stats:{totalScore:0,gold:1280}};
   window.__auditHomeUid=uid;
   window.getCurrentUserData=()=>player;
   window.XIUXIAN_REALMS=names.map((name,i)=>({name,need:i,sub:'test'}));
   window.limitImmortalRank=(i)=>i;
   const emit=()=>window.dispatchEvent(new Event('xiuxian:user-data-ready'));
   const tick=()=>new Promise(r=>setTimeout(r,0));
   const slot=document.getElementById('xiuxian-avatar-slot'),panel=document.getElementById('xiuxian-panel');
   const realm=document.getElementById('xiuxian-realm'),sub=document.getElementById('xiuxian-sub'),bar=document.getElementById('xiuxian-progress');
   let badges=[];
   for(let i=0;i<names.length;i++){
     player.stats.totalScore=i;realm.textContent=names[i];sub.textContent='test';bar.style.width='95%';emit();await tick();
     // Wait for the browser to commit the changed pseudo-element style, rather than sampling a stale animation frame.
     const expected=String(i).padStart(2,'0');
     for(let attempt=0;attempt<40&&!getComputedStyle(slot,'::after').backgroundImage.includes('badge-'+expected+'.svg');attempt++)await new Promise(r=>setTimeout(r,25));
     badges.push({badge:slot.dataset.homeV2Badge,expected:String(i).padStart(2,'0'),near:panel.dataset.homeV2Near,art:getComputedStyle(slot,'::after').backgroundImage});
   }
   window.limitImmortalRank=()=>9;realm.textContent='半仙';emit();await tick();
   const capped=slot.dataset.homeV2Badge==='09';
   window.__auditHomeUid='audit-b';emit();await tick();
   const isolated=!slot.hasAttribute('data-home-v2-badge')&&panel.dataset.homeV2Near==='false'&&document.getElementById('home-spirit-stones-count').textContent==='—';
   window.__auditHomeUid=uid;
   window.limitImmortalRank=i=>i;player.stats.totalScore=2;realm.textContent='築基';emit();await tick();
   const calls=[];
   window.openCultivationPathQuests=()=>calls.push('path');
   window.switchToPage=id=>calls.push(id);
   window.loadLeaderboard=()=>calls.push('rank-load');
   window.loadStoreItems=()=>calls.push('store-load');
   window.openTacticalCombat=mode=>calls.push(mode);
   document.getElementById('quest-open').addEventListener('click',()=>calls.push('quest'));
   document.getElementById('xiuxian-meditate').addEventListener('click',()=>calls.push('meditation'));
   const button=action=>document.querySelector('[data-home-action="'+action+'"]');
   for(const action of ['path','rank','store','quest','meditation','learning','demon-domain']){if(action==='demon-domain')player.stats.totalScore=80;button(action).click();}
   const count=calls.length;
   const pathButton=button('path');
   pathButton.disabled=true;pathButton.click();pathButton.disabled=false;
   pathButton.setAttribute('aria-disabled','true');pathButton.click();pathButton.removeAttribute('aria-disabled');
   const disabledSafe=count===calls.length;
   document.getElementById('quest-ready-dot').hidden=false;document.getElementById('meditation-pending-dot').hidden=false;
   await tick();
   const redDots=['quest','meditation'].every(a=>!document.querySelector('[data-home-alert="'+a+'"]').hidden);
   document.getElementById('quest-ready-dot').hidden=true;document.getElementById('meditation-pending-dot').hidden=true;
   await tick();
   const clearedDots=['quest','meditation'].every(a=>document.querySelector('[data-home-alert="'+a+'"]').hidden);
   const summary=document.querySelector('.home-records>summary');summary.click();const opened=summary.parentElement.open;summary.click();
   return {badges,capped,isolated,calls,disabledSafe,redDots,clearedDots,records:opened&&!summary.parentElement.open};
 });
 await fs.writeFile(path.join(out,'component-runtime-partial.json'),JSON.stringify(report,null,2));
 console.log('Stage 3 component observations:',JSON.stringify(report));
 assert.equal(report.badges.length,11);
 for(const [i,b] of report.badges.entries()){assert.equal(b.badge,b.expected);assert.ok(b.art.includes('badge-'+b.expected+'.svg'),JSON.stringify(b));assert.equal(b.near,String(i<10))}
 assert.equal(report.capped,true);assert.equal(report.isolated,true);
 assert.deepEqual(report.calls,['path','page-rank','rank-load','store-load','page-store','quest','meditation','page-learning','demon-domain']);
 for(const k of ['disabledSafe','redDots','clearedDots','records'])assert.equal(report[k],true,k);
 const trial=frame.locator('#btn-home-start');await page.keyboard.press('Tab');await trial.focus();
 const focus=await trial.evaluate(e=>({style:getComputedStyle(e).outlineStyle,width:getComputedStyle(e).outlineWidth,offset:getComputedStyle(e).outlineOffset}));
 assert.equal(focus.style,'solid');assert.equal(focus.width,'2px');assert.equal(focus.offset,'3px');
 const before=await trial.boundingBox();await trial.hover();
 assert.equal(await trial.evaluate(e=>getComputedStyle(e).filter),'brightness(1.06)');
 await page.mouse.down();assert.equal(await trial.evaluate(e=>getComputedStyle(e).filter),'brightness(0.94)');
 await page.mouse.move(0,0);await page.mouse.up();const after=await trial.boundingBox();
 assert.ok(Math.abs(before.width-after.width)<1&&Math.abs(before.height-after.height)<1);
 // Actual keyboard activations of preserved inline primary/free handlers;
 // only their destinations are replaced in this isolated static browser fixture.
 await frame.evaluate(()=>{window.__homePrimary=[];window.startQuizFlow=()=>window.__homePrimary.push('trial');window.startFreeQuizFlow=()=>window.__homePrimary.push('free');});
 await trial.focus();await page.keyboard.press('Enter');
 await frame.locator('#btn-home-free-quiz').focus();await page.keyboard.press('Space');
 assert.deepEqual(await frame.evaluate(()=>window.__homePrimary),['trial','free']);
 const records=frame.locator('.home-records>summary');
 await records.focus();await page.keyboard.press('Enter');
 assert.equal(await records.evaluate(e=>e.parentElement.open),true);
 await page.keyboard.press('Space');
 assert.equal(await records.evaluate(e=>e.parentElement.open),false);
 report.primaryKeyboard=true;report.recordsKeyboard=true;
 report.focus=focus;report.hoverPressed=true;
 await fs.writeFile(path.join(out,'component-runtime.json'),JSON.stringify(report,null,2));
 console.log('Stage 3 runtime:',JSON.stringify({badges:report.badges.length,capped:report.capped,isolated:report.isolated,entryCalls:report.calls.length,disabledSafe:report.disabledSafe,redDots:report.redDots&&report.clearedDots,records:report.records,focus,hoverPressed:true}));
}

async function auditMotion(page,frame,out){
 await page.emulateMedia({reducedMotion:'no-preference'});
 const read=()=>frame.evaluate(()=>{const h=document.querySelector('#page-home');const s=q=>getComputedStyle(h.querySelector(q));return {state:h.dataset.homeV2Motion,ring:s('.home-v2-portal-ring').animationDuration,mist:s('.home-v2-mist').animationDuration,glow:s('.home-v2-cta-glow').animationDuration,ringName:s('.home-v2-portal-ring').animationName,upgrade:getComputedStyle(h.querySelector('#xiuxian-panel'),'::after').animationName}});
 await frame.waitForFunction(()=>document.querySelector('#page-home').dataset.homeV2Motion==='on');
 const active=await read();assert.equal(active.ring,'80s');assert.equal(active.mist,'18s');assert.equal(active.glow,'4.8s');
 // Existing event with same-account canonical rank fixture. No production reward mutation.
 await frame.evaluate(()=>{
   const p=window.getCurrentUserData(),list=window.XIUXIAN_REALMS;
   const from=list[p.stats.totalScore],to=list[p.stats.totalScore+1];
   window.__auditBreak={from,to};
   p.stats.totalScore++;window.dispatchEvent(new Event('xiuxian:stats-updated'));
   window.dispatchEvent(new CustomEvent('realm-breakthrough',{detail:{from,to}}));
 });
 assert.equal((await read()).upgrade,'home-v2-upgrade');
 assert.equal(await frame.locator('#xiuxian-panel').evaluate(e=>getComputedStyle(e,'::after').animationDuration),'0.65s');
 await frame.waitForFunction(()=>!document.querySelector('#xiuxian-panel').dataset.homeV2Upgrade);
 await frame.evaluate(()=>window.dispatchEvent(new CustomEvent('realm-breakthrough',{detail:window.__auditBreak})));
 assert.equal((await read()).upgrade,'none');
 await frame.evaluate(()=>{const h=document.querySelector('#page-home');h.classList.remove('active-page');h.classList.add('hidden')});
 await frame.waitForFunction(()=>document.querySelector('#page-home').dataset.homeV2Motion==='off');
 assert.equal((await read()).ringName,'none');
 await frame.evaluate(()=>{const h=document.querySelector('#page-home');h.classList.add('active-page');h.classList.remove('hidden')});
 await frame.waitForFunction(()=>document.querySelector('#page-home').dataset.homeV2Motion==='on');
 await frame.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
 assert.equal((await read()).ringName,'none');
 await frame.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await frame.waitForFunction(()=>document.querySelector('#page-home').dataset.homeV2Motion==='on');
 await page.emulateMedia({reducedMotion:'reduce'});
 await frame.waitForFunction(()=>document.querySelector('#page-home').dataset.homeV2Motion==='off');
 assert.equal((await read()).ringName,'none');
 await fs.writeFile(path.join(out,'motion-runtime.json'),JSON.stringify({active,exitStops:true,simulatedDocumentHiddenStops:true,reducedMotionStops:true,confirmedUpgrade650ms:true,duplicateIgnored:true},null,2));
 console.log('Stage 4 motion:',JSON.stringify(active));
}

async function auditPortalRuntime(page,frame,out){
 await page.route('**/cultivation/data/project-repository.js*',r=>r.fulfill({contentType:'text/javascript',body:
   "export const getMainUser=()=>window.__auditHomeUid?{uid:window.__auditHomeUid}:null; export const authenticatedMainFetch=async()=>({ok:false});"}));
 await frame.evaluate(async()=>{
   window.__auditHomeUid='';
   window.getCurrentUserData=()=>({uid:window.__auditHomeUid});
   await import('./cultivation/home-wireframe.js?audit=stage2');
 });
 const ready=async(id,kind,asset)=>{
   await frame.waitForFunction(({id,kind,asset})=>{
     const d=document.querySelector('.home-realm-disc'),im=document.getElementById('home-trial-ecology-image');
     return d.dataset.ecology===id&&d.dataset.trialKind===kind&&d.dataset.imageState==='ready'&&im.naturalWidth>0&&im.currentSrc.includes(asset);
   },{id,kind,asset},{timeout:10000});
 };
 await ready('preview','','portal-bamboo');
 const dispatch=async(terrain,stage,mode,title,uid='audit-a')=>frame.evaluate(({terrain,stage,mode,title,uid})=>{
   window.__auditHomeUid='audit-a';
   window.dispatchEvent(new CustomEvent('xiuxian:tactical-trial-updated',{detail:{uid,trial:{terrain,stage,mode,title},map:'unknown'}}));
 },{terrain,stage,mode,title,uid});
 const scenes=[[0,'bamboo','竹影溪谷'],[13,'desert','荒漠殘垣'],[14,'snow','雪嶺險徑'],[2,'water','碧水庭苑'],[16,'ruins','古陣遺墟']];
 const bounds=()=>frame.locator('.home-realm-disc').boundingBox();
 const original=await bounds();
 // First-request 404 forces the real browser decode to fail; retain stage/name.
 const rejectDesert=r=>r.fulfill({status:404,body:'audit only',headers:{'cache-control':'no-store'}});
 await page.route('**/assets/home-v2/portal-desert*.webp',rejectDesert);
 await dispatch(13,7,'elimination','荒漠殘垣');
 await ready('desert','elimination','portal-bamboo');
 assert.equal(await frame.locator('#home-trial-ecology-stage').textContent(),'問道試煉 · 第 7 關 · 討伐');
 assert.equal(await frame.locator('#home-trial-ecology-name').textContent(),'荒漠殘垣');
 await page.unroute('**/assets/home-v2/portal-desert*.webp',rejectDesert);
 for(const [terrain,id,title] of scenes){
   const kind=id==='snow'?'boss':'';
   await dispatch(terrain,12,kind||undefined,title);
   await ready(id,kind,'portal-'+id);
   const b=await bounds();
   assert.ok(Math.abs(b.width-original.width)<1&&Math.abs(b.height-original.height)<1,'fixed portal geometry during scene swaps');
   assert.equal(await frame.locator('#home-trial-ecology-name').textContent(),title);
   assert.equal(await frame.locator('#home-trial-ecology-stage').textContent(),'問道試煉 · 第 12 關'+(kind?' · 首領':''));
   await page.screenshot({path:path.join(out,'scene-'+id+'.png'),animations:'disabled'});
 }
 await dispatch(13,99,'boss','wrong account','other');
 assert.equal(await frame.locator('#home-trial-ecology-name').textContent(),'古陣遺墟');
 await dispatch(999,undefined,undefined,undefined);
 await ready('preview','','portal-bamboo');
 assert.equal(await frame.locator('#home-trial-ecology-stage').textContent(),'進入試煉後顯示目前關卡');
 await frame.evaluate(()=>{
   window.__auditHomeUid='';
   window.dispatchEvent(new Event('xiuxian:user-data-ready'));
 });
 await ready('preview','','portal-bamboo');
 if(await frame.locator('.home-v2-quest-meter').count())await auditComponentRuntime(page,frame,out);
 if(await frame.locator('.home-v2-cta-glow').count())await auditMotion(page,frame,out);
 // Empty source slots must disappear without a blank row.
 const empty=await frame.evaluate(()=>{const h=document.getElementById('page-home'),q=document.getElementById('quest-spotlight-slot'),l=document.getElementById('home-learning-slot');q.hidden=true;l.replaceChildren();return {daily:getComputedStyle(q.closest('.home-daily-progress')).display,learning:getComputedStyle(l).display}});
 assert.deepEqual(empty,{daily:'none',learning:'none'});
 // Rotate the existing stage, retaining its two logical canvases and original IDs.
 await page.setViewportSize({width:390,height:844});
 await frame.waitForFunction(()=>innerWidth===360&&innerHeight===640);
 await page.setViewportSize({width:1280,height:720});
 await frame.waitForFunction(()=>innerWidth===1280&&innerHeight===720);
 await fs.writeFile(path.join(out,'final-entry-runtime.json'),JSON.stringify({primaryKeyboard:true,recordsKeyboard:true,emptySlots:true,orientationRoundTrip:true,fixture:'isolated handlers and existing stage, not authenticated gameplay'},null,2));
 // No art or decorative overlay remains visible on another page.
 const hidden=await frame.evaluate(()=>{
   const home=document.querySelector('#page-home');home.classList.remove('active-page');home.classList.add('hidden');
   return getComputedStyle(home.querySelector('.home-v2-background')).display==='none';
 });
 assert.equal(hidden,true);
 const result={scenes:5,decoded404Fallback:true,explicitBoss:true,wrongAccountIgnored:true,unknownPreview:true,stablePortalGeometry:true,homeArtHiddenOnExit:true,fixture:'isolated module, real Chromium image decode, no production authentication'};
 await fs.writeFile(path.join(out,'portal-runtime.json'),JSON.stringify(result,null,2));
 console.log('Stage 2 runtime:',JSON.stringify(result));
}

(async()=>{
 await fs.mkdir(out,{recursive:true}); await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox']}:{})});
 const results=[];
 try{
 for(const [width,height] of mode==='high-dpr'?[[390,844],[844,390],[320,568],[568,320]]:sizes){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:Number(process.env.HOME_AUDIT_DPR||1),reducedMotion:'reduce',hasTouch:width<=899,serviceWorkers:'block'});
 const page=await ctx.newPage();
 await page.addInitScript(()=>{window.__homeCLS=null;try{if(PerformanceObserver.supportedEntryTypes?.includes('layout-shift')){window.__homeCLS=0;new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__homeCLS+=e.value}).observe({type:'layout-shift',buffered:true});}}catch(_){}});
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
  set('xiuxian-realm','築基');set('xiuxian-sub','後期');set('xiuxian-score','68 修為');set('xiuxian-next','32 修為');
  document.getElementById('xiuxian-progress').style.width='68%';
  set('home-spirit-stones-count','1,280');set('home-trial-ecology-name','竹影溪谷');set('home-trial-ecology-stage','問道試煉 · 第 12 關');
  const bonus=document.getElementById('home-answer-bonus');bonus.hidden=false;bonus.textContent='武器精通 +10% · 悟道值 6 / 10';
  const slot=document.getElementById('quest-spotlight-slot');slot.hidden=false;
  set('quest-spotlight-title','通過問道試煉');set('quest-spotlight-progress','3 / 5');set('quest-spotlight-reward','獎勵：示意');set('quest-spotlight-action','查看任務');
  const meter=home.querySelector('.home-v2-quest-meter');if(meter){meter.hidden=false;meter.max=5;meter.value=3;home.querySelector('#xiuxian-avatar-slot').dataset.homeV2Badge='02';}
  document.querySelector('main').scrollTop=0;
 });
 await frame.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3000))]));
 await page.waitForTimeout(800);
 // Wait for the actual selected initial image, not a fixed-delay guess. A failure still fails CI.
 if(mode!=='baseline')await frame.waitForFunction(()=>document.querySelector('#home-trial-ecology-image')?.naturalWidth>0,{},{timeout:10000});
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
   stage3Skin:(()=>{const meter=home.querySelector('.home-v2-quest-meter');if(!meter)return null;return {meterVisible:!meter.hidden&&meter.getBoundingClientRect().height>0,diamondDisplay:[...home.querySelectorAll('.home-shortcut--diamond')].map(e=>getComputedStyle(e,'::before').display),ctaLayers:['::before','::after'].map(p=>getComputedStyle(home.querySelector('#btn-home-start'),p).display),badge:getComputedStyle(home.querySelector('#xiuxian-avatar-slot'),'::after').backgroundImage,activityArt:[...home.querySelectorAll('.home-shortcut--wide')].map(e=>getComputedStyle(e).backgroundImage),resources:[...new Map(performance.getEntriesByType('resource').filter(e=>e.name.includes('/assets/home-v2/')).map(e=>[e.name,{name:e.name,bytes:e.encodedBodySize}])).values()]};})(),
   stage4:{cls:window.__homeCLS,freeText:getComputedStyle(home.querySelector('#btn-home-free-quiz')).color,realmText:getComputedStyle(home.querySelector('#xiuxian-realm')).color,mutedText:getComputedStyle(home.querySelector('.xiuxian-label')).color,ctaText:getComputedStyle(home.querySelector('#btn-home-start .font-sci')).color},
   ids:[...home.querySelectorAll('[id]')].map(e=>e.id).sort(),
   mainStyles:{paddingTop:getComputedStyle(document.querySelector('main')).paddingTop,paddingBottom:getComputedStyle(document.querySelector('main')).paddingBottom}};
 });
 const shellState=await page.evaluate(()=>window.QAGameStage?.getState());
 if(mode!=='baseline'&&width<=899){
  const target=frame.locator('[data-home-action="learning"]');await target.evaluate(e=>e.addEventListener('click',()=>window.__homeTouch=true,{once:true}));await target.tap();assert.equal(await frame.evaluate(()=>window.__homeTouch),true,'actual scaled touch reaches original button');
 }
 results.push({width,height,shellState,...measurement,externalFailures:[...new Set(externalFailures)]});
 await page.screenshot({path:path.join(out,width+'x'+height+'.png'),animations:'disabled'});
 if(mode!=='baseline'&&width===390){
   const stress=await frame.evaluate(()=>{const h=document.querySelector('#page-home'),set=(id,v)=>document.getElementById(id).textContent=v;set('home-spirit-stones-count','9,007,199,254,740,991');h.querySelector('#home-spirit-stones').dataset.homeV2Long='true';set('xiuxian-score','9,007,199,254,740,991 修為');set('xiuxian-next','已成真仙');set('xiuxian-progress-label','榜上有名，位列真仙');set('xiuxian-realm','真仙');set('quest-spotlight-title','長任務名稱測試：完成本週所有指定的問道試煉與修行目標');return {home:h.clientWidth,scroll:h.scrollWidth,stones:h.querySelector('#home-spirit-stones').scrollWidth,stonesClient:h.querySelector('#home-spirit-stones').clientWidth,score:h.querySelector('#xiuxian-score').scrollWidth,scoreClient:h.querySelector('#xiuxian-score').clientWidth};});
   assert.ok(stress.scroll<=stress.home+1&&stress.stones<=stress.stonesClient+1&&stress.score<=stress.scoreClient+1,'long values not horizontally clipped');
   await page.screenshot({path:path.join(out,'long-values.png'),animations:'disabled'});
   await fs.writeFile(path.join(out,'long-values.json'),JSON.stringify(stress,null,2));
 }
 if(mode==='branch'&&engine==='chromium'&&width===1280&&height===720&&measurement.stage2Art)await auditPortalRuntime(page,frame,out);
 await ctx.close();
 }
 await fs.writeFile(path.join(out,'measurements.json'),JSON.stringify({mode,fixture:'static original markup and sample values; no authenticated gameplay',results},null,2));
 assert.ok(results.every(r=>r.home?.w>0&&r.trial?.w>0&&r.actions.length===7),'actual homepage and all entries rendered');
 console.log(JSON.stringify(results.map(r=>({width:r.width,height:r.height,home:r.home,trial:r.trial,nav:r.nav,actions:r.actions,externalFailures:r.externalFailures})),null,2));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
