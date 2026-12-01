#!/usr/bin/env node
'use strict';
// Offline visual fixture: real index markup, real styles/assets and real stage shell;
// no production auth/API calls. Fixture text/handlers are not gameplay acceptance.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const postcss=require('postcss'),tailwind=require('tailwindcss');
const root=path.resolve(__dirname,'../public');
const out=process.env.HOME_BROWSER_OUTPUT||'/tmp/sect-home-browser';
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const homeCSS=fs.readFileSync(path.join(root,'styles/home-wireframe.css'),'utf8');
const marker='/* Sect home art direction V1.1';
assert(homeCSS.includes(marker));
const beforeCSS=homeCSS.slice(0,homeCSS.indexOf(marker));
const homeJS=fs.readFileSync(path.join(root,'cultivation/home-wireframe.js'),'utf8');
// Exercise the actual presentation binder without running auth, API, or other game modules.
const binder=homeJS.slice(homeJS.indexOf('function homeTouchMinimum('),homeJS.indexOf('function init(){'));
assert(binder.includes('function bindHomePresentation('));
const runBinder='(()=>{'+binder+';bindHomePresentation(document.getElementById("page-home"));})()';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff'};
const fa=path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'));
const fixture=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
 .replace(/<link\b[^>]*\bhref=["']https?:\/\/[^>]*>/gi,'')
 .replace('</head>','<link rel="stylesheet" href="/__tailwind.css"><link rel="stylesheet" href="/__fa/css/all.min.css"></head>')
 // Tailwind preflight must precede application CSS, as in the CDN version.
 .replace('<link rel="stylesheet" href="/__tailwind.css">','')
 .replace('<link rel="stylesheet" href="style.css">','<link rel="stylesheet" href="/__tailwind.css"><link rel="stylesheet" href="style.css">');
const devices=[
 ['desktop',1440,900,false],['desktop-canvas',1280,720,false],
 ['ipad-landscape',1180,820,true],['ipad-classic',1024,768,true],
 ['ipad-portrait',820,1180,true],['phone-portrait',390,844,true],
 ['phone-standard',360,800,true],['phone-small',320,568,true],['phone-landscape',844,390,true]
];
const protectedSelectors=['#brand-home','#brand-home .app-brand-wordmark','#user-info','#bottom-nav .glass-capsule','#nav-grid>button[data-target="page-home"]',
 ...Array.from({length:7},(_,i)=>'#nav-grid>button:nth-child('+(i+1)+')').flatMap(s=>[s,s+' i',s+' > span']),
 ...['path','rank','quest','store'].flatMap(a=>['[data-home-action="'+a+'"]','[data-home-action="'+a+'"]::before','[data-home-action="'+a+'"] i','[data-home-action="'+a+'"] > span'])];
const controls=['#btn-home-start','#btn-home-free-quiz','#quest-spotlight','.home-records>summary','.growth-learning>summary',
 '[data-home-action="meditation"]','[data-home-action="learning"]','[data-home-action="demon-domain"]'];
const snapshots=[];
async function boot(frame){
 await frame.evaluate(()=>{
   const home=document.getElementById('page-home');
   for(const node of document.querySelectorAll('.page-section')){node.classList.add('hidden');node.classList.remove('active-page');}
   document.getElementById('login-screen').classList.add('hidden');
   home.classList.remove('hidden');home.classList.add('active-page');
   document.getElementById('bottom-nav').classList.remove('hidden');
   document.getElementById('user-info').textContent='青雲行者';
   const nav=document.querySelector('#nav-grid');
   // Match a signed-in seven-entry rail without running account/permission code.
   const settings=nav.querySelector('[data-target="page-settings"]');
   for(const label of ['修煉','歷練','仙盟','洞天','管理']){
     const b=settings.cloneNode(true);b.removeAttribute('onclick');b.removeAttribute('data-target');b.classList.remove('active-nav-btn');
     const text=b.querySelector('span[data-i18n]');text.removeAttribute('data-i18n');text.textContent=label;
     nav.insertBefore(b,settings);
   }
   const values={'xiuxian-realm':'真仙','xiuxian-sub':'榜上仙位','xiuxian-score':'5,975 修為','xiuxian-next':'已成真仙',
     'home-spirit-stones-count':'252,173','home-trial-ecology-name':'竹影溪谷','home-trial-ecology-stage':'問道試煉 · 第 42 關',
     'home-answer-bonus':'武器精通 +30% · 悟道值 3 / 10','quest-spotlight-kind':'日常任務','quest-spotlight-progress':'0 / 1',
     'quest-spotlight-title':'靜心閉關','quest-spotlight-reward':'靈石 ×30','quest-spotlight-action':'開始閉關 →',
     'display-score':'5,975','display-accuracy':'82%','display-streak':'6','display-best-streak':'18'};
   for(const [id,v] of Object.entries(values))document.getElementById(id).textContent=v;
   document.getElementById('xiuxian-progress').style.width='100%';
   document.getElementById('home-answer-bonus').hidden=false;
   document.getElementById('quest-spotlight-slot').hidden=false;
   document.getElementById('home-avatar-container').innerHTML='<div style="width:100%;height:100%;border:1px solid #b89b5e66;background:#30291f;display:grid;place-items:center;color:#e6c990;font-size:24px">仙</div>';
   document.getElementById('home-learning-slot').innerHTML='<section id="player-learning-progress" class="growth-learning-card"><details class="growth-learning"><summary>我的訂正進步 <span>5 個近期概念</span></summary><ul><li><span>數學 · 平面向量內積</span><b>訂正成功 3 次</b></li></ul><button type="button" data-growth-trial>挑戰悟道試煉</button></details></section>';
   const css=document.createElement('link');css.rel='stylesheet';css.href='/styles/player-growth.css';document.head.append(css);
   window.__homeClicks=[];
   window.startQuizFlow=()=>window.__homeClicks.push('trial');
   window.startFreeQuizFlow=()=>window.__homeClicks.push('free');
   home.addEventListener('click',e=>{
     const b=e.target.closest('[data-home-action],#quest-spotlight,[data-growth-trial]');
     if(b)window.__homeClicks.push(b.dataset.homeAction||b.id||'growth');
   });
 });
 await frame.evaluate(()=>document.fonts.ready);
 await frame.evaluate(runBinder);
}
async function styles(frame){
 return frame.evaluate(selectors=>selectors.map(selector=>{
   const [s,pseudo]=selector.split('::'),el=document.querySelector(s);assertElement(el,s);
   const c=getComputedStyle(el,pseudo?'::'+pseudo:null);
   return [selector,...['display','color','backgroundColor','backgroundImage','border','borderRadius','fontFamily','fontSize','fontWeight','letterSpacing','lineHeight','boxShadow','padding','width','height','transform','opacity','position'].map(k=>c[k])];
   function assertElement(el,s){if(!el)throw Error('Missing protected '+s);}
 }),await frame.evaluate(()=>matchMedia('(orientation:portrait)').matches)?protectedSelectors.filter(s=>!s.includes('data-home-action')):protectedSelectors);
}
async function reach(frame,selector,minimum=true){
 const loc=frame.locator(selector);
 await loc.evaluate(async el=>{
   el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
   // The unchanged fixed dock is not part of native scrollIntoView's layout.
   // Use the real home scroller to expose the control, just like a further swipe.
   const main=document.querySelector('main'),dock=document.querySelector('#bottom-nav .glass-capsule');
   const r=el.getBoundingClientRect(),limit=dock.getBoundingClientRect().top;
   if(r.bottom>limit)main.scrollTop+=r.bottom-limit+12;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 const m=await loc.evaluate(el=>{
   const r=el.getBoundingClientRect(),nav=document.querySelector('#bottom-nav .glass-capsule').getBoundingClientRect();
   const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
   return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,navTop:nav.top,
     viewport:[innerWidth,innerHeight],hit:!!hit&&(el===hit||el.contains(hit))};
 });
 assert(m.x>=-1&&m.x+m.width<=m.viewport[0]+1,selector+' horizontal '+JSON.stringify(m));
 if(minimum)assert(m.height>=43.5,selector+' logical touch height '+JSON.stringify(m));
 assert(m.y>=-1&&m.bottom<=m.navTop+1&&m.hit,selector+' must be reachable above rail '+JSON.stringify(m));
 return m;
}
async function protectedPositions(frame){
 return frame.evaluate(()=>['#brand-home','#user-info','#bottom-nav .glass-capsule',...Array.from({length:7},(_,i)=>'#nav-grid>button:nth-child('+(i+1)+')')].map(s=>{
   const r=document.querySelector(s).getBoundingClientRect();
   return [s,...[r.x,r.y,r.width,r.height].map(v=>Math.round(v*100)/100)];
 }));
}
async function sceneMetrics(page){
 return page.evaluate(async()=>{
   const img=document.getElementById('home-trial-ecology-image'),bg=document.querySelector('.home-scene-backdrop'),button=document.getElementById('btn-home-start');
   const path=new URL(img.currentSrc,location.href).pathname;
   const entries=()=>performance.getEntriesByType('resource').filter(e=>e.name===img.currentSrc&&e.initiatorType==='img');
   const loaded=entries(),before=button.getBoundingClientRect().toJSON();
   const times=await new Promise(resolve=>{
     const samples=[];let handle,done=false;
     const finish=()=>{if(done)return;done=true;cancelAnimationFrame(handle);clearTimeout(timeout);resolve(samples);};
     const tick=t=>{samples.push(t);if(samples.length>=25)finish();else handle=requestAnimationFrame(tick);};
     const timeout=setTimeout(finish,1800);handle=requestAnimationFrame(tick);
   });
   const intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
   const after=button.getBoundingClientRect().toJSON();
   return {path,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,loading:img.loading,decoding:img.decoding,
     resourceEntries:loaded.length,resourceMs:loaded.map(e=>Math.round(e.duration*100)/100),
     encodedBytes:loaded.map(e=>e.encodedBodySize??null),transferBytes:loaded.map(e=>e.transferSize??null),
     additionalSceneRequests:entries().length-loaded.length,
     stableButtonGeometry:JSON.stringify(before)===JSON.stringify(after),frameSamples:intervals.length,
     medianFrameMs:intervals.length?Math.round(intervals[Math.floor(intervals.length/2)]*100)/100:null,
     maxFrameMs:intervals.length?Math.round(intervals.at(-1)*100)/100:null,
     mask:getComputedStyle(bg).maskImage||getComputedStyle(bg).webkitMaskImage};
 });
}
async function checkContrast(page){
 const pairs=[
   ['#home-trial-ecology-name','#3a3835'],['#home-trial-ecology-stage','#3a3835'],
   ['#home-answer-bonus','#3a3835'],['#btn-home-free-quiz','#3a3835'],
   ['#btn-home-start .font-sci','#c69a52'],['#btn-home-start .font-mono','#c69a52'],
   ['#quest-spotlight-title','#52412a'],['#xiuxian-panel .xiuxian-realm','#30281d'],
   ['[data-home-action="meditation"]','#796239'],['[data-home-action="learning"]','#385961'],
   ['[data-home-action="demon-domain"]','#794738']
 ];
 // Conservative representative backdrops: translucent dark text scrims over white,
 // or the lightest dark / darkest gold stops of the actual CSS gradients.
 const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
   .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const results=[];
 for(const [selector,bg] of pairs){
   const fg=await page.locator(selector).evaluate(el=>getComputedStyle(el).color);
   const rgb=fg.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);
   const back=bg.slice(1).match(/.{2}/g).map(x=>parseInt(x,16));
   const a=luminance(rgb),b=luminance(back),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   assert(ratio>=4.5,selector+' contrast '+ratio.toFixed(2)+' < 4.5');
   results.push({selector,foreground:fg,assumedBackground:bg,ratio:Number(ratio.toFixed(2))});
 }
 return results;
}
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const tw=(await postcss([tailwind({content:[{raw:html,extension:'html'}]})]).process('@tailwind base;@tailwind components;@tailwind utilities;',{from:undefined})).css;
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost'),name=url.pathname;
   let data,file;
   try{
     if(name==='/app.html'||name==='/index.html'){
       data=fixture;
       if(url.searchParams.has('baseline'))data=data.replace(/href="styles\/home-wireframe\.css[^"]*"/,'href="/__baseline.css"');
       file='index.html';
     }else if(name==='/__tailwind.css'){data=tw;file='style.css';}
     else if(name==='/__baseline.css'){data=beforeCSS;file='style.css';}
     else{
       const base=name.startsWith('/__fa/')?fa:root;
       file=path.resolve(base,name.startsWith('/__fa/')?name.slice(6):'.'+name);
       if(!file.startsWith(base+path.sep))throw Error('outside root');
       data=fs.readFileSync(file);
     }
     res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(data);
   }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
   for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
     const browser=await launcher.launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox']}: {})});
     try{
       for(const [device,width,height,hasTouch] of devices){
         const ctx=await browser.newContext({viewport:{width,height},hasTouch,reducedMotion:'reduce',deviceScaleFactor:1});
         await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
         const page=await ctx.newPage(),before=await ctx.newPage(),errors=[];
         page.on('pageerror',e=>errors.push(e.message));
         // Direct logical viewport for responsive CSS + stage shell below for physical fit.
         await before.goto(origin+'/app.html?baseline=1');await boot(before);
         await page.goto(origin+'/app.html');await boot(page);
         assert.deepEqual(await styles(page),await styles(before),engine+' '+device+' protected computed styles');
         assert.deepEqual(await protectedPositions(page),await protectedPositions(before),engine+' '+device+' header/dock geometry');
         await before.waitForFunction(()=>{const img=document.getElementById('home-trial-ecology-image');return img?.complete&&img.naturalWidth>0;});
         await before.emulateMedia({reducedMotion:'no-preference'});
         const baselinePerformance=await sceneMetrics(before);
         await before.emulateMedia({reducedMotion:'reduce'});
         await before.screenshot({path:path.join(out,engine+'-'+device+'-before.png'),animations:'disabled'});
         await before.close();
         const scene=page.locator('#home-trial-ecology-image');
         await page.waitForFunction(()=>{const img=document.getElementById('home-trial-ecology-image');return img?.complete&&img.naturalWidth>0;});
         assert.equal(await scene.getAttribute('loading'),'lazy');
         assert.equal(await page.locator('#home-trial-ecology-image').count(),1);
         assert.equal(await page.locator('.home-scene-backdrop').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
         const motion=()=>page.locator('.home-scene-backdrop').evaluate(el=>getComputedStyle(el,'::before').animationName);
         assert.equal(await motion(),'none');
         await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await motion(),'qy-home-mist-drift');
         const performance=await sceneMetrics(page);
         assert(performance.stableButtonGeometry,'decorative motion must not move the control layout');
         assert.equal(performance.additionalSceneRequests,0,'motion must not request scene assets');
         assert.match(performance.mask,/linear-gradient/);
         await page.locator('#page-home').evaluate(el=>el.dataset.homeMotionPaused='true');
         assert.equal(await page.locator('.home-scene-backdrop').evaluate(el=>getComputedStyle(el,'::before').animationPlayState),'paused');
         await page.locator('#page-home').evaluate(el=>el.dataset.homeMotionPaused='false');
         await page.locator('#page-home').evaluate(el=>el.classList.remove('active-page'));
         assert.equal(await motion(),'none');
         await page.locator('#page-home').evaluate(el=>el.classList.add('active-page'));
         await page.emulateMedia({reducedMotion:'reduce'});
         const geometry=await page.evaluate(()=>{
           const main=document.querySelector('main'),home=document.getElementById('page-home'),r=home.getBoundingClientRect();
           return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,mainWidth:main.clientWidth,mainScrollWidth:main.scrollWidth,homeLeft:r.left,homeRight:r.right};
         });
         assert(geometry.documentWidth<=geometry.width+1&&geometry.mainScrollWidth<=geometry.mainWidth+1,JSON.stringify(geometry));
         const contrast=await checkContrast(page);
         const tiles=await page.evaluate(()=>{
           const portrait=matchMedia('(orientation:portrait)').matches;
           const actions=[...document.querySelectorAll('#page-home [data-home-action]')].map(el=>{
             const c=getComputedStyle(el),small=el.querySelector('small');
             return {action:el.dataset.homeAction,radius:c.borderRadius,border:c.borderTopStyle,
               background:c.backgroundImage,fontSize:c.fontSize,
               subtitle:small?getComputedStyle(small).display:null};
           });
           return {portrait,actions};
         });
         if(tiles.portrait){
           assert.equal(new Set(tiles.actions.map(t=>t.radius)).size,1,'portrait shared corner treatment');
           assert.equal(new Set(tiles.actions.map(t=>t.fontSize)).size,1,'portrait shared typography');
           assert(tiles.actions.every(t=>t.border==='solid'&&t.background.includes('linear-gradient')));
         }else{
           assert(tiles.actions.filter(t=>t.subtitle!==null).every(t=>t.subtitle==='block'),'landscape activity subtitles');
         }
         await page.screenshot({path:path.join(out,engine+'-'+device+'.png'),animations:'disabled'});
         for(const selector of controls)await reach(page,selector);
         for(const action of ['path','rank','quest','store']){
           const selector='[data-home-action="'+action+'"]';
           await reach(page,selector,false);
           await page.locator(selector).click();
           assert.equal(await page.evaluate(()=>window.__homeClicks.at(-1)),action);
         }
         await page.locator('.home-records>summary').click();assert.equal(await page.locator('.home-records').getAttribute('open'),'');
         await page.locator('.growth-learning>summary').click();assert.equal(await page.locator('.growth-learning').getAttribute('open'),'');
         await reach(page,'[data-growth-trial]');
         await page.locator('[data-growth-trial]').click();
         for(const [selector,action] of [['#btn-home-start','trial'],['#btn-home-free-quiz','free'],['#quest-spotlight','quest-spotlight'],...['meditation','learning','demon-domain'].map(a=>['[data-home-action="'+a+'"]',a])]){
           await reach(page,selector);await page.locator(selector).click();
           assert.equal(await page.evaluate(()=>window.__homeClicks.at(-1)),action);
         }
         await page.locator('main').evaluate(el=>el.scrollTop=el.scrollHeight);
         await page.screenshot({path:path.join(out,engine+'-'+device+'-records.png'),animations:'disabled'});
         assert.deepEqual(errors,[]);
         await page.goto(origin+'/stage.html');
         const handle=await page.locator('#game-frame').elementHandle();
         const frame=await handle.contentFrame();
         await frame.waitForSelector('#page-home',{state:'attached'});await boot(frame);
         const fit=await page.evaluate(()=>window.QAGameStage.getState());
         assert(fit.width<=width+1&&fit.height<=height+1);
         const touch=[];
         const logicalMinimum=await frame.locator('#page-home').evaluate(el=>parseFloat(el.style.getPropertyValue('--home-touch-min')));
         assert.equal(logicalMinimum,Math.ceil(44/Math.min(1,Math.max(.25,fit.scale))),engine+' '+device+' physical compensation');
         for(const selector of controls){
           const m=await reach(frame,selector),physicalWidth=m.width*fit.scale,physicalHeight=m.height*fit.scale;
           assert(physicalHeight>=43.5&&physicalWidth>=43.5,selector+' physical dimensions '+JSON.stringify({physicalWidth,physicalHeight,fit}));
           touch.push({selector,logicalWidth:m.width,logicalHeight:m.height,physicalWidth,physicalHeight,protected:false});
         }
         await frame.locator('.growth-learning>summary').click();
         const growth=await reach(frame,'[data-growth-trial]');
         assert(growth.width*fit.scale>=43.5&&growth.height*fit.scale>=43.5,'growth challenge physical dimensions');
         touch.push({selector:'[data-growth-trial]',logicalWidth:growth.width,logicalHeight:growth.height,physicalWidth:growth.width*fit.scale,physicalHeight:growth.height*fit.scale,protected:false});
         await frame.locator('.growth-learning>summary').click();
         for(const action of ['path','rank','quest','store']){
           const selector='[data-home-action="'+action+'"]',m=await reach(frame,selector,false);
           touch.push({selector,logicalWidth:m.width,logicalHeight:m.height,physicalWidth:m.width*fit.scale,physicalHeight:m.height*fit.scale,protected:true});
         }
         // Report protected dimensions; never enlarge or restyle these buttons.
         await frame.locator('main').evaluate(el=>el.scrollTop=0);
         await page.locator('#game-stage').screenshot({path:path.join(out,engine+'-'+device+'-stage.png'),animations:'disabled'});
         snapshots.push({engine,device,geometry,fit,contrast,touch,performance,baselinePerformance,tiles});
         fs.writeFileSync(path.join(out,'geometry.json'),JSON.stringify(snapshots,null,2));
         console.log('PASS '+engine+' '+device+' protected styles/geometry, contrast, motion/performance sample, fixture clicks and scaled touch targets');
         await ctx.close();
       }
     }finally{await browser.close();}
   }
 }finally{server.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
