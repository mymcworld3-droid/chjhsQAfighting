#!/usr/bin/env node
'use strict';
// Isolated browser acceptance: fixture identity, signed quiz receipts, real combat API.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const express=require('express'),playwright=require('playwright');
const register=require('../tactical-combat-api.cjs'),API=register.__test;
const M=require('../public/cultivation/manual-rules.js'),R=require('../public/cultivation/tactical-rules.js');
const Rewards=require('../weapon-dungeon-rewards.cjs'),W=require('../public/cultivation/weapon-dungeon-rules.js');
const forestOnly=process.env.VINE_FOREST_ACCEPTANCE==='1';
const Receipt=require('../solo-question-receipt.cjs'),{database}=require('../tests/helpers/tactical-db.cjs');
const output=path.resolve(process.argv[2]||'/tmp/weapon-dungeon-browser');fs.mkdirSync(output,{recursive:true});
async function main(){
 const db=database(),key=Buffer.alloc(32,42),app=express();app.use(express.json());
 db.records.get('users/u1').stats.totalScore=20;
 db.records.set(API.MANUALS+'/u1',M.weaponize({books:{'body-rock':{exp:1080},'sword-wind':{exp:0}},weaponIds:['body-rock','sword-wind']}));
 const ordinary=await API.start(db,'u1',{mode:'pve'});
 if(forestOnly){
  const player=db.records.get(API.PLAYERS+'/u1'),progress=W.progress(null,Date.now());
  W.recordClear(progress,W.ID,0);W.recordClear(progress,W.WILD_ID,0);
  player.weaponDungeonV1=progress;
 }
 // Isolated fixture uses HTTP, without importing Firebase or connecting to a real database.
 app.get('/data-store.js',(_,res)=>res.type('text/javascript').send('export const gameRealtimeEnabled=false;'));
 db.records.get(API.PLAYERS+'/u1').bestiary={version:1,seen:Array.from({length:20},(_,i)=>i)};
 app.get('/cultivation/data/project-repository.js',(_,res)=>res.type('text/javascript').send(
  "export const getMainUser=()=>({uid:'u1'});export const authenticatedMainFetch=(url,init={})=>fetch(url,{...init,headers:{...init.headers,'Content-Type':'application/json'}});"));
 let question=0;
 app.get('/fixture-quiz',(_,res)=>{
  const parsed={q:'二加三是多少？（驗收 '+(++question)+'）',correct:'5',wrong:['3','4','6'],exp:'二加三等於五。',subject:'數學'};
  res.json({data:{q:parsed.q,opts:[parsed.correct,...parsed.wrong]},soloProof:Receipt.issue('u1',parsed,{difficulty:'easy'},key)});
 });
 app.post('/api/tactical/answer',async(req,res)=>{try{
  res.json({ok:true,state:await API.answer(db,'u1',req.body,Date.now(),(uid,input)=>Receipt.read(uid,input,key))});
 }catch(e){res.status(e.status||500).json({error:e.message});}});
 let menuReads=0;
 app.use('/api/tactical/weapon-dungeons',(_req,_res,next)=>{menuReads++;setTimeout(next,250);});
 register(app,{resolve:()=>({db}),verify:async()=> 'u1',allowHiddenWeaponDungeons:false});
 app.get('/test',(_,res)=>res.type('html').send(`<!doctype html><html><head>
  <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css">
  <style>body{margin:0;background:#14251e;color:#ede5cf}#fixture-study{position:fixed;inset:0;z-index:1000;background:#14251e;padding:20px}button{min-height:32px}</style></head>
  <body class="xianxia-theme ui-cleanup"><div id="page-gameplay" class="page-section active-page gameplay-page"><div class="gameplay-shell"><header class="gameplay-heading"><h2>歷練</h2></header><div class="gameplay-entries"></div></div></div>
  <section id="fixture-study" hidden><button id="fixture-answer">回答</button><p id="fixture-explanation"></p><button id="fixture-next">返回戰場</button></section>
  <script>window.getCurrentUserData=()=>({stats:{totalScore:20}});window.switchToPage=()=>{};
  window.QATrialQuestion={open(options){window.__study=options;document.getElementById('fixture-study').hidden=false;
    document.getElementById('fixture-explanation').textContent='';document.getElementById('fixture-answer').disabled=false;},
    close(){const panel=document.getElementById('fixture-study');const wasOpen=!panel.hidden;panel.hidden=true;return wasOpen;},next(){}};
  document.getElementById('fixture-answer').onclick=async()=>{try{const quiz=await(await fetch('/fixture-quiz')).json();
   const result=await window.__study.submit(quiz,0,Date.now());result.applyProgress();
   document.getElementById('fixture-explanation').textContent=result.review.explanation;
   document.getElementById('fixture-answer').disabled=true;
  }catch(e){document.getElementById('fixture-explanation').textContent='ERROR: '+e.message;}};
  document.getElementById('fixture-next').onclick=()=>window.__study.next();</script>
  <script type="module" src="/cultivation/weapon-dungeons-page.js"></script></body></html>`));
 app.use(express.static(path.join(__dirname,'../public')));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});let browser,page;
 try{
  const engine=process.env.BATTLE_BROWSER_ENGINE||'chromium';
  browser=await playwright[engine].launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox'],...(process.env.TACTICAL_CHROMIUM?{executablePath:process.env.TACTICAL_CHROMIUM}:{})}:{})});
  page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'no-preference'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/test');
  await page.waitForFunction(()=>typeof window.preloadWeaponDungeons==='function');
  if(forestOnly){
   const read=()=>API.state(db,'u1',Date.now(),'weapon-dungeon'),progress=()=>API.weaponDungeonState(db,'u1',Date.now());
   await page.evaluate(()=>window.preloadWeaponDungeons());
   await page.locator('#gameplay-weapon-dungeon-entry').click();
   const forest=page.locator('[data-atlas-dungeon="vine-forest"]');await forest.waitFor();
   assert.equal(await page.locator('[data-atlas-dungeon]').count(),3);
   await forest.click();await page.locator('[data-wd-difficulty="0"]').waitFor();
   assert.match(await page.locator('[data-wd-preview]').textContent(),/僅弓類/);
   assert.equal(await page.locator('[data-wd-difficulty]').count(),6);
   assert.equal(await page.locator('[data-wd-difficulty="1"]').getAttribute('data-qy-difficulty'),'locked');
   const imageBytes=fs.readFileSync(path.join(__dirname,'../public/assets/dungeons/vine-forest.png'));
   assert.equal(require('node:crypto').createHash('sha256').update(imageBytes).digest('hex'),'39a747ad8adf2f50cc0f0e2c18ac977bd610ffea12dfd02c61c1567570dacab4','approved forest artwork must match the original bytes');
   const manifest=require('../public/module-versions.json');
   assert.equal(manifest.files['assets/dungeons/vine-forest.png'],require('node:crypto').createHash('sha1').update('blob '+imageBytes.length+'\0').update(imageBytes).digest('hex'));
   await page.waitForFunction(()=>{const im=document.querySelector('.wd-island');return im?.complete&&im.naturalWidth>0;});
   assert.equal(await page.locator('.wd-island').getAttribute('src'),'/assets/dungeons/vine-forest.png');
   const rgba=await page.locator('.wd-island').evaluate(img=>{
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;let transparent=0,opaque=0;
    for(let i=3;i<data.length;i+=4){if(data[i]===0)transparent++;if(data[i]===255)opaque++;}
    return {width:c.width,height:c.height,transparent,opaque};
   });
   assert.equal(rgba.width,1254);assert.equal(rgba.height,1254);
   assert(rgba.transparent>0&&rgba.opaque>0,'official forest asset must have transparent and opaque pixels');
   for(const viewport of [{width:320,height:568},{width:393,height:852},{width:844,height:390},{width:768,height:1024},{width:1280,height:720}]){
    await page.setViewportSize(viewport);assert(await page.locator('#weapon-dungeons-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('[data-wd-enter]').scrollIntoViewIfNeeded();assert(await page.locator('[data-wd-enter]').isVisible());
   }
   await page.setViewportSize({width:393,height:852});await page.locator('[data-wd-enter]').click();
   await page.locator('#tactical-combat canvas').waitFor();await page.waitForFunction(()=>document.querySelector('[data-objective]')?.textContent.includes('妖藤密林'));
   const room=await read();assert.equal(room.weaponDungeon.id,W.VINE_ID);assert.equal(room.width,11);assert.equal(room.height,15);assert.equal((await progress()).tickets,3);
   for(const viewport of [{width:320,height:568},{width:844,height:390},{width:393,height:852}]){
    await page.setViewportSize(viewport);
    await page.waitForFunction(()=>{const c=document.querySelector('#tactical-combat canvas');return c?.width>0&&c?.height>0&&c.dataset.forestQuality==='compact';});
    await page.screenshot({path:path.join(output,'forest-battle-'+viewport.width+'.png')});
   }
   await page.locator('[data-close]').click();await page.evaluate(()=>window.openWeaponDungeons());
   await page.locator('[data-atlas-resume]').waitFor();await page.locator('[data-atlas-resume]').click();
   await page.locator('#tactical-combat canvas').waitFor();await page.locator('.wd-portal').waitFor({state:'detached'});
   assert.equal((await read()).id,room.id);assert.equal((await progress()).tickets,3);
   // A full reload simulates loss of the frontend session, not a new dungeon.
   await page.reload();await page.waitForFunction(()=>typeof window.preloadWeaponDungeons==='function');
   await page.evaluate(()=>window.openWeaponDungeons());await page.locator('[data-atlas-resume]').waitFor();await page.locator('[data-atlas-resume]').click();
   await page.locator('#tactical-combat canvas').waitFor();await page.locator('.wd-portal').waitFor({state:'detached'});
   assert.equal((await read()).id,room.id);assert.equal((await progress()).tickets,3);
   const raw=db.records.get(API.ROOMS+'/'+room.id),lord=raw.actors.find(a=>a.weaponDungeonLord);
   raw.blocks=[];Object.assign(raw.actors[0],{x:lord.x,y:lord.y+2,stamina:10});lord.hp=1;R.prepareIntents(raw);
   const cmd={roomId:room.id,type:'manual',skillId:'rock-fist',x:lord.x,y:lord.y+1,revision:raw.revision,requestId:'forest-browser-final-blow'};
   const win=await API.command(db,'u1',cmd,Date.now());assert.equal(win.weaponDungeonResult.cleared,true);
   const inventory=structuredClone(db.records.get(API.MANUALS+'/u1'));
   assert.deepEqual((await API.command(db,'u1',cmd,Date.now())).weaponDungeonResult,win.weaponDungeonResult);
   assert.deepEqual(db.records.get(API.MANUALS+'/u1'),inventory);assert.equal((await progress()).tickets,2);
   await page.waitForFunction(()=>document.querySelector('[data-sync]')?.disabled===false);
   await page.evaluate(()=>document.querySelector('[data-sync]').click());await page.locator('[data-wd-result="cleared"]').waitFor();
   assert.match(await page.locator('.tc-dialog').textContent(),/已擊敗妖藤菁英/);
   assert.deepEqual(errors,[]);console.log('Public forest browser: responsive selector, start, resume, full reload, settlement and replay passed '+engine);
   return;
  }
  // Loading begins before any click. Repeated preloads share one request.
  const warmed=await page.evaluate(()=>Promise.all([window.preloadWeaponDungeons(),window.preloadWeaponDungeons()]));
  assert.equal(warmed[0].tickets,3);assert.deepEqual(warmed[0],warmed[1]);
  assert.equal(menuReads,1,'one shared preload before opening');
  await page.locator('#gameplay-weapon-dungeon-entry').click();
  await page.locator('[data-atlas-dungeon="peak-stone"]').waitFor();
  assert.equal(await page.locator('[data-wd-difficulty]').count(),0);
  assert.equal(await page.locator('.gameplay-entries').isVisible(),false);
  assert.equal(await page.locator('[data-atlas-back]').isVisible(),true);
  await page.waitForFunction(()=>{const img=document.querySelector('[data-atlas-dungeon="peak-stone"] img');return img?.complete&&img.naturalWidth>0;});
  await page.waitForFunction(()=>document.querySelector('[data-atlas-tickets] .game-resource-amount')?.textContent==='3');
  await page.waitForFunction(()=>document.querySelector('[data-atlas-progress]')?.textContent.includes('已征服 0 / 6'));
  // Production theme may give nested sections an opaque surface. The atlas
  // must remain transparent without fading its interactive content.
  const simulatedTheme=await page.addStyleTag({content:'body.xianxia-theme #page-gameplay section{background:#172f27!important;box-shadow:0 0 12px black}'}); 
  for(const viewport of [{width:393,height:852},{width:1180,height:820}]){
   await page.setViewportSize(viewport);
   const appearance=await page.locator('#gameplay-dungeon-atlas').evaluate(el=>{
    const layers=[el,...el.querySelectorAll('.gameplay-atlas-heading,.wd-atlas-scroll,.gameplay-atlas-sites,.wd-atlas-footer')];
    return {transparent:layers.every(n=>{const s=getComputedStyle(n);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.backgroundImage==='none'&&s.boxShadow==='none';}),
      scene:getComputedStyle(el.parentElement).backgroundImage.includes('mountains-landscape-ai.webp'),
      opaque:[...el.querySelectorAll('[data-atlas-dungeon]')].every(n=>getComputedStyle(n).opacity==='1')};
   });
   assert(appearance.transparent&&appearance.scene&&appearance.opaque,'atlas must reveal its scene at '+viewport.width+'x'+viewport.height);
  }
  await simulatedTheme.evaluate(el=>el.remove());
  await page.setViewportSize({width:393,height:852});
  await page.screenshot({path:path.join(output,'dungeon-islands.png')});
  await page.locator('[data-atlas-back]').click();
  assert.equal(await page.locator('.gameplay-entries').isVisible(),true);
  assert.equal(await page.locator('#gameplay-dungeon-atlas').isVisible(),false);
  await page.locator('#gameplay-weapon-dungeon-entry').click();
  await page.locator('[data-atlas-dungeon="peak-stone"]').click();
  await page.locator('[data-wd-difficulty="0"]').waitFor();
  assert.equal(menuReads,1,'warm reopening and detail share preloaded state');
  assert.equal(await page.locator('.wd-loading').count(),0,'complete detail shown without loading layout');
  assert.equal(await page.locator('[data-wd-difficulty]').count(),6);
  const expectedSwordIds=M.BOOKS.filter(b=>b.weaponType==='sword'&&['築基','煉氣'].includes(b.tierRealm)).map(b=>b.id).sort();
  assert.deepEqual(await page.locator('[data-wd-reward-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.wdRewardId).sort()),expectedSwordIds);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-wd-reward-id] img')).every(img=>img.complete&&img.naturalWidth>0));
  assert.equal(await page.locator('#weapon-dungeons-panel header button').count(),1);
  assert.equal(await page.locator('[data-wd-back]').isVisible(),true);
  assert.equal(await page.locator('[data-wd-back] svg path').count(),1);
  assert.equal(await page.locator('[data-wd-back] svg').isVisible(),true);
  assert.equal(await page.locator('.wd-tickets .game-stone-sr-only').evaluate(el=>el.getBoundingClientRect().width<=1),true);
  assert.equal(await page.locator('.wd-ticket-help').isVisible(),false);
  await page.locator('.wd-tickets summary').click();
  assert.equal(await page.locator('.wd-ticket-help').isVisible(),true);
  await page.locator('.wd-tickets summary').click();
  assert.equal(await page.locator('.wd-intel ol').isVisible(),false);
  assert.equal(await page.locator('[data-wd-difficulty="1"]').getAttribute('data-qy-difficulty'),'locked');
  assert.match(await page.locator('.wd-tickets').textContent(),/副本券\s*3\b/);
  assert.match(await page.locator('.wd-tickets').textContent(),/補發上限 5 張/);
  for(const viewport of [{width:320,height:568},{width:393,height:852},{width:768,height:1024},{width:1180,height:820},{width:360,height:640},{width:667,height:375},{width:568,height:320}]){
   await page.setViewportSize(viewport);
   const bounds=await page.locator('#weapon-dungeons-panel').boundingBox();
   assert(bounds.x>=0&&bounds.x+bounds.width<=viewport.width+1);
   assert.equal(await page.locator('#weapon-dungeons-panel').evaluate(el=>el.tagName==='SECTION'&&!!el.closest('#page-gameplay')&&getComputedStyle(el).position!=='fixed'),true);
   assert.equal(await page.locator('dialog:modal').count(),0);
   const layout=await page.locator('#weapon-dungeons-panel').evaluate(el=>{const visible=['header','[data-wd-enter]','.wd-difficulties','.wd-reward-pair'].map(s=>el.querySelector(s));return {inside:visible.every(n=>{const a=n.getBoundingClientRect(),b=el.getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1}),rail:el.querySelector('.wd-difficulties').scrollWidth<=el.querySelector('.wd-difficulties').clientWidth+1,root:el.scrollWidth<=el.clientWidth+1};});
   assert(layout.inside&&layout.rail&&layout.root,'no horizontal overflow at '+viewport.width+'x'+viewport.height);
   const rewards=await page.locator('#weapon-dungeons-panel').evaluate(el=>{
     const prep=el.querySelector('.wd-preparation').getBoundingClientRect(),preview=el.querySelector('.wd-tier-preview').getBoundingClientRect(),
       pair=el.querySelector('.wd-reward-pair').getBoundingClientRect(),icons=[...el.querySelectorAll('.wd-reward-item img')].map(n=>n.getBoundingClientRect()),
       intel=el.querySelector('.wd-intel').getBoundingClientRect(),action=el.querySelector('.wd-action').getBoundingClientRect();
     return {fullWidth:Math.abs(pair.width-preview.width)<3&&preview.width>=prep.width-50,
       ordered:pair.bottom<=intel.top+1&&intel.bottom<=action.top+1,
       iconHeight:Math.min(...icons.map(r=>r.height)),iconsInside:icons.every(r=>r.left>=pair.left-1&&r.right<=pair.right+1)};
   });
   assert(rewards.fullWidth&&rewards.ordered&&rewards.iconsInside,'reward preview uses available width without overlapping controls '+JSON.stringify({viewport,rewards}));
   if(viewport.width>=800&&viewport.height>=520||viewport.width>=600&&viewport.height>=780)
     assert(rewards.iconHeight>=64,'large screens must enlarge reward art');
   if(viewport.height<=450)assert(rewards.iconHeight<=32,'short landscape must retain compact art');

   await page.locator('[data-wd-enter]').scrollIntoViewIfNeeded();assert.equal(await page.locator('[data-wd-enter]').isVisible(),true);
   await page.screenshot({path:path.join(output,'selection-'+viewport.width+'.png')});
   console.log('Dungeon selection viewport passed',viewport.width+'x'+viewport.height);
  }
  // Landscape uses the complete gameplay tab and restores the identical atlas on return.
  await page.setViewportSize({width:1180,height:820});
  const panel=page.locator('#weapon-dungeons-panel'),atlas=page.locator('#gameplay-dungeon-atlas');
  const originalAtlas=await atlas.innerHTML();
  assert.equal(await page.locator('.gameplay-heading').isVisible(),false);
  assert.equal(await page.locator('.gameplay-entries').isVisible(),false);
  assert.equal(await atlas.isVisible(),false);
  const full=await panel.evaluate(el=>{
    const shell=el.parentElement,s=getComputedStyle(shell),a=el.getBoundingClientRect(),b=shell.getBoundingClientRect();
    return {width:a.width,available:b.width-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),height:a.height,availableHeight:b.height-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom),area:getComputedStyle(el).gridArea};
  });
  assert(Math.abs(full.width-full.available)<2);assert(full.height>=full.availableHeight-2);assert.match(full.area,/detail/);
  await panel.locator('[data-wd-close]').click();
  await atlas.waitFor({state:'visible'});
  assert.equal(await panel.isVisible(),false);
  assert.equal(await page.locator('.gameplay-heading').isVisible(),true);
  assert.equal(await page.locator('.gameplay-entries').isVisible(),true);
  assert.equal(await atlas.innerHTML(),originalAtlas);
  await atlas.locator('[data-atlas-dungeon="peak-stone"]').click();
  await page.locator('[data-wd-difficulty="0"]').waitFor({state:'visible'});
  assert.equal(await atlas.isVisible(),false);
  assert.equal((await API.weaponDungeonState(db,'u1')).tickets,3);
  await page.setViewportSize({width:393,height:852});
  const rail=page.locator('.wd-difficulties');
  await rail.scrollIntoViewIfNeeded();
  assert.equal(await rail.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  const row=await rail.locator('button').evaluateAll(items=>items.map(b=>Math.round(b.getBoundingClientRect().top)));
  assert.equal(new Set(row).size,1);
  await page.locator('[data-wd-difficulty="1"]').click();
  assert.equal(await page.locator('[data-wd-enter]').isDisabled(),true);
  assert.equal(await page.locator('[data-wd-difficulty="1"]').getAttribute('aria-pressed'),'true');
  assert.equal(await rail.evaluate(el=>el.style.getPropertyValue('--wd-selected-index')),'1');
  assert.match(await page.locator('[data-wd-preview]').textContent(),/30% 金丹武器/);
  assert.match(await page.locator('[data-wd-preview]').textContent(),/20% 築基武器/);
  assert.equal((await API.weaponDungeonState(db,'u1')).tickets,3);
  await page.locator('[data-wd-difficulty="0"]').click();
  // Observe actual phase mutations before entry, rather than racing a short
  // live phase with Playwright's RAF polling on loaded WebKit runners.
  await page.evaluate(()=>{
   window.__dungeonCameraEvidence=[];
   const observer=new MutationObserver(records=>{
    for(const record of records){
     const canvas=record.target;
     if(canvas.tagName!=='CANVAS'||canvas.closest('#tactical-combat')===null)continue;
     const phase=canvas.dataset.dungeonCameraPhase;
     if(phase)window.__dungeonCameraEvidence.push({phase,inert:canvas.closest('#tactical-combat').inert});
    }
   });
   observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-dungeon-camera-phase']});
   window.__dungeonCameraObserver=observer;
  });
  await page.locator('[data-wd-enter]').click();
  await page.locator('#tactical-combat canvas').waitFor();
  await page.waitForFunction(()=>window.__dungeonCameraEvidence.some(e=>e.phase==='boss'&&e.inert));
  await page.waitForFunction(()=>document.querySelector('#tactical-combat canvas')?.dataset.dungeonCameraPhase==='done'&&!document.querySelector('#tactical-combat').inert);
  const cameraEvidence=await page.evaluate(()=>{window.__dungeonCameraObserver.disconnect();return window.__dungeonCameraEvidence;});
  assert(cameraEvidence.some(e=>e.phase==='boss'&&e.inert),'boss reveal must actually render while input is locked');
  await page.waitForFunction(()=>!document.querySelector('#tactical-combat [data-quiz]').disabled);
  const read=()=>API.state(db,'u1',Date.now(),'weapon-dungeon');
  let room=await read();assert(room.weaponDungeon);assert.equal((await API.state(db,'u1',Date.now(),'pve')).id,ordinary.id);
  assert.equal((await API.weaponDungeonState(db,'u1')).tickets,3);
  const clickSector=async selector=>{const target=page.locator(selector);
   assert(await target.evaluate(button=>{const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit===button||button.contains(hit);}));
   await target.click();
  };
  await clickSector('[data-weapon-choice="1"]');
  assert.equal(await page.locator('[data-wheel-choice^="manual:"]').count(),1,'locked sword techniques are absent');
  assert.equal(await page.locator('[data-wheel-choice="manual:wind-step"]').count(),0);
  assert.equal(await page.locator('#tactical-combat').getAttribute('data-battle-shell-mode'),'weapon-dungeon');
  await page.waitForFunction(()=>[...document.querySelectorAll('.qa-wheel-weapon-art')].length===2&&[...document.querySelectorAll('.qa-wheel-weapon-art')].every(i=>i.complete&&i.naturalWidth>0));
  for(const viewport of [{width:320,height:568},{width:393,height:852},{width:844,height:390},{width:768,height:1024},{width:1280,height:720}]){
   await page.setViewportSize(viewport);
   assert(await page.locator('.qa-action-stations').evaluate(w=>[...w.querySelectorAll('button')].every(n=>{const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&(hit===n||n.contains(hit));})));
   await page.screenshot({path:path.join(output,'shared-weapon-dungeon-'+viewport.width+'x'+viewport.height+'.png')});
  }
  await page.setViewportSize({width:393,height:852});
  for(let i=1;i<=2;i++){
   await page.locator('[data-quiz]').click();await page.locator('#fixture-answer').click();
   await page.waitForFunction(()=>document.getElementById('fixture-explanation').textContent==='二加三等於五。');
   assert.equal((await read()).actors[0].answered,i);
   await page.locator('#fixture-next').click();await page.locator('#tactical-combat canvas').waitFor();
  }
  room=await read();assert.equal(room.actors[0].stamina,10);assert.equal(room.actors[0].questions,2);
  assert.equal((await API.weaponDungeonState(db,'u1')).tickets,3);
  await page.locator('[data-close]').click();await page.evaluate(()=>window.openWeaponDungeons());
  await page.waitForFunction(()=>document.querySelector('[data-atlas-tickets] .game-resource-amount')?.textContent==='3');
  await page.locator('[data-atlas-resume]').waitFor({state:'visible'});
  assert.doesNotMatch(await page.locator('[data-atlas-resume]').textContent(),/耗券|扣券/);
  await page.locator('[data-atlas-resume]').click();await page.locator('#tactical-combat canvas').waitFor();
  await page.locator('.wd-portal').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.querySelector('[data-sync]')?.disabled===false);
  assert.equal((await read()).id,room.id);assert.equal((await API.weaponDungeonState(db,'u1')).tickets,3);
  const raw=db.records.get(API.ROOMS+'/'+room.id);
  raw.blocks=[];
  const remainingGuards=raw.actors.filter(a=>a.bot&&!a.weaponDungeonLord&&a.hp>0).length;
  assert(remainingGuards===6,'guards must remain alive for the boss-only victory regression');
  Object.assign(raw.actors[0],{x:6,y:3,stamina:10});raw.actors[1].hp=1;R.prepareIntents(raw);
  // Force a current-tier roll only in this isolated fixture. The real roll,
  // inventory transaction and public artwork still execute; probability tests
  // separately cover all 100 values.
  const originalRoll=Rewards.roll;let victory;
  try{Rewards.roll=(...args)=>originalRoll(...args,()=>0);
   victory=await API.command(db,'u1',{roomId:room.id,type:'manual',skillId:'rock-fist',x:6,y:2,revision:raw.revision,requestId:'browser-final-blow'},Date.now());
  }finally{Rewards.roll=originalRoll;}
  assert.ok(victory.manualDrops?.u1?.id,'real transaction awards a weapon');
  assert.equal(M.BY_BOOK[victory.manualDrops.u1.id].weaponType,'sword');
  assert.equal(victory.status,'finished');
  assert.equal(victory.weaponDungeonResult.cleared,true);
  assert.equal(victory.actors.filter(a=>a.bot&&!a.weaponDungeonLord&&a.hp>0).length,remainingGuards);
  await page.waitForFunction(()=>document.querySelector('[data-sync]')?.disabled===false);
  await page.evaluate(()=>document.querySelector('[data-sync]').click());
  await page.locator('[data-weapon-dungeon-menu]').waitFor();
  assert.match(await page.locator('.tc-dialog').textContent(),/尖峰石域.*通關/);
  assert.match(await page.locator('.tc-dialog').textContent(),/已擊敗石域領主/);
  assert.equal(await page.locator('[data-manual-xp-toast]').count(),0,'live XP must not obscure the results');
  assert.equal(await page.locator('[data-wd-result="cleared"]').count(),1);
  assert.match(await page.locator('.wd-result-unlock').textContent(),/首次解鎖.*金丹/);
  assert.equal(await page.locator('.wd-result-crest svg').isVisible(),true);
  const rewardImage=page.locator('.mr-reward-item--weapon img');await rewardImage.waitFor();
  await page.waitForFunction(()=>{const im=document.querySelector('.mr-reward-item--weapon img');return im?.complete&&im.naturalWidth>0});
  await page.locator('.wd-result .mr-reward-skip').waitFor({state:'detached'});
  for(const viewport of [{width:320,height:568},{width:667,height:375},{width:1180,height:820}]){
   await page.setViewportSize(viewport);const settled=page.locator('.tc-dungeon-settlement');assert.equal(await settled.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   await settled.evaluate(el=>{el.scrollTop=0;});
   const geometry=await settled.evaluate(el=>{const a=el.querySelector('.wd-result-crest').getBoundingClientRect(),b=el.querySelector('.wd-result-body').getBoundingClientRect(),f=el.querySelector('.wd-result-actions').getBoundingClientRect(),p=el.getBoundingClientRect();return {crest:a.top>=p.top-1,footer:f.top>=b.bottom-1,modal:document.elementFromPoint(p.left+3,p.top+3)?.closest('.tc-dungeon-settlement')===el};});
   assert(geometry.crest&&geometry.footer&&geometry.modal,'settlement content must not be covered by battle header or action bar '+viewport.width+'x'+viewport.height);
   await page.screenshot({path:path.join(output,'victory-top-'+viewport.width+'.png'),animations:'disabled'});
   await page.locator('[data-weapon-dungeon-retry]').scrollIntoViewIfNeeded();assert.equal(await page.locator('[data-weapon-dungeon-retry]').isVisible(),true);
   await page.screenshot({path:path.join(output,'victory-'+viewport.width+'.png'),animations:'disabled'});
  }
  await page.setViewportSize({width:393,height:852});
  await page.screenshot({path:path.join(output,'victory.png'),animations:'disabled'});
  await page.locator('[data-weapon-dungeon-retry]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-wd-result]')&&!!document.querySelector('#tactical-combat canvas')&&!document.querySelector('.wd-portal'));
  const retryRoom=await read();assert.notEqual(retryRoom.id,room.id);assert.equal((await API.weaponDungeonState(db,'u1')).tickets,2);
  await API.command(db,'u1',{roomId:retryRoom.id,type:'leave',requestId:'browser-retry-forfeit'},Date.now());
  await page.waitForFunction(()=>document.querySelector('[data-sync]')?.disabled===false);
  await page.evaluate(()=>document.querySelector('[data-sync]').click());
  await page.locator('[data-wd-result="failed"]').waitFor();assert.equal(await page.locator('.wd-result-unlock').count(),0);assert.doesNotMatch(await page.locator('[data-wd-result="failed"]').innerText(),/不退還|消耗.*券|不耗券/);assert.equal((await API.weaponDungeonState(db,'u1')).tickets,2);
  await page.screenshot({path:path.join(output,'failure-settlement.png'),animations:'disabled'});
  await page.locator('[data-weapon-dungeon-menu]').click();
  assert.equal((await API.weaponDungeonState(db,'u1')).clears[0],1);
  await page.locator('[data-atlas-dungeon="peak-stone"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-wd-difficulty="1"]')?.dataset.qyDifficulty==='ready');
  await page.locator('[data-wd-difficulty="1"]').click();assert.equal(await page.locator('[data-wd-enter]').isDisabled(),false);
  assert.match(await page.locator('.wd-tickets').textContent(),/副本券\s*2\b/);
  assert.match(await page.locator('.wd-tickets').textContent(),/補發上限 5 張/);
  assert.equal((await API.weaponDungeonState(db,'u1')).clears[0],1);assert.deepEqual(errors,[]);
  console.log('Weapon dungeon verified: responsive selector, hidden locked skills, two signed quiz answers, free resume, victory and next-tier unlock.');
  // All three dungeons are public; forged flags cannot bypass locked difficulties or prerequisites.
  const publicGate=await page.evaluate(async()=>{
   const list=await(await fetch('/api/tactical/weapon-dungeons?allowHidden=true')).json();
   const denied=await fetch('/api/tactical/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    activity:'weapon-dungeon',dungeonId:'beast-wilds',difficulty:1,requestId:'locked-browser-denied',allowHidden:true,allowHiddenWeaponDungeons:true})});
   const forestDenied=await fetch('/api/tactical/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({activity:'weapon-dungeon',dungeonId:'vine-forest',difficulty:0,requestId:'locked-forest-browser-denied',allowHidden:true,allowHiddenWeaponDungeons:true})});
   return {ids:list.state.dungeons.map(d=>d.id),status:denied.status,forestStatus:forestDenied.status};
  });
  assert.deepEqual(publicGate,{ids:['peak-stone','beast-wilds','vine-forest'],status:403,forestStatus:403});
  assert.equal((await API.weaponDungeonState(db,'u1')).tickets,2);
  const wildPage=await browser.newPage({viewport:{width:393,height:852}}),wildErrors=[];
  wildPage.on('pageerror',e=>wildErrors.push(e.message));
  try{
   await wildPage.goto('http://127.0.0.1:'+server.address().port+'/test');
   await wildPage.locator('#gameplay-weapon-dungeon-entry').click();
   await wildPage.locator('[data-atlas-dungeon="beast-wilds"]').waitFor();
   assert.equal(await wildPage.locator('[data-atlas-dungeon]').count(),3);
   const wildArt=wildPage.locator('[data-atlas-dungeon="beast-wilds"] img');
   assert.equal(await wildArt.getAttribute('src'),'/assets/dungeons/beast-wilds.png');
   await wildPage.waitForFunction(()=>{const el=document.querySelector('[data-atlas-dungeon="beast-wilds"] img');return el?.complete&&el.naturalWidth>0});
   const rgba=await wildArt.evaluate(img=>{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data;let transparent=0,opaque=0;for(let i=3;i<data.length;i+=4){if(data[i]===0)transparent++;if(data[i]===255)opaque++;}return {width:c.width,height:c.height,transparent,opaque};});
   assert.equal(rgba.width,1312);assert.equal(rgba.height,1199);assert.ok(rgba.transparent>0&&rgba.opaque>0,'Original RGBA Wilds asset must contain transparent and opaque pixels');
   for(const viewport of [{width:320,height:568},{width:393,height:852},{width:768,height:1024},{width:667,height:375},{width:1180,height:820}]){
    await wildPage.setViewportSize(viewport);await wildPage.locator('[data-atlas-dungeon="beast-wilds"]').waitFor();
    await wildPage.waitForFunction(()=>{const el=document.querySelector('[data-atlas-dungeon="beast-wilds"] img');return el?.complete&&el.naturalWidth>0});
    await wildPage.waitForFunction(()=>document.querySelector('.wd-expedition-route [data-route-to="beast-wilds"]')?.dataset.unlocked==='true');
     const placement=await wildPage.evaluate(()=>{
      const scroll=document.querySelector('.wd-atlas-scroll'),map=scroll.querySelector('.wd-three-islands');
      scroll.scrollLeft=0;scroll.scrollTop=0;
      const nodes=[...map.querySelectorAll('[data-atlas-dungeon]')],rects=nodes.map(el=>el.getBoundingClientRect()),m=map.getBoundingClientRect();
      const [p,w,f]=rects,portrait=matchMedia('(orientation:portrait)').matches,css=getComputedStyle(scroll);
      const separated=rects.every((a,i)=>rects.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1));
      const route=map.querySelector(portrait?'.wd-route-portrait':'.wd-route-landscape'),legs=[...route.querySelectorAll('path')];
      const dashed=legs.length===2&&legs.every(path=>getComputedStyle(path).strokeDasharray!=='none'&&path.getTotalLength()>0);
      const axis=portrait?css.overflowY==='auto'&&css.overflowX==='hidden'&&scroll.scrollHeight>scroll.clientHeight&&scroll.scrollWidth<=scroll.clientWidth+1:css.overflowX==='auto'&&css.overflowY==='hidden'&&scroll.scrollWidth>scroll.clientWidth&&scroll.scrollHeight<=scroll.clientHeight+1;
      const ordered=portrait?p.bottom<w.top&&w.bottom<f.top&&w.left>p.left&&w.left>f.left:p.right<w.left&&w.right<f.left&&w.top>p.top&&w.top>f.top;
      const contained=rects.every(r=>r.left>=m.left-1&&r.right<=m.right+1&&r.top>=m.top-1&&r.bottom<=m.bottom+1&&r.width>0&&r.height>0);
      const nameplates=nodes.every(el=>getComputedStyle(el.querySelector('.gameplay-atlas-name')).backgroundImage.includes('dungeon-button.png'));
      const connected=legs.map(path=>path.dataset.routeTo).join(',')==='beast-wilds,vine-forest'&&getComputedStyle(route).display!=='none'&&legs[0].dataset.unlocked==='true'&&legs[1].dataset.unlocked==='false';
      if(portrait)scroll.scrollTop=scroll.scrollHeight;else scroll.scrollLeft=scroll.scrollWidth;
      const view=scroll.getBoundingClientRect(),last=nodes[2].getBoundingClientRect(),reachable=(portrait?scroll.scrollTop>0:scroll.scrollLeft>0)&&last.left>=view.left-1&&last.right<=view.right+1&&last.top>=view.top-1&&last.bottom<=view.bottom+1;
      return {separated,ordered,contained,nameplates,dashed,axis,connected,reachable};
     });
     assert.deepEqual(placement,{separated:true,ordered:true,contained:true,nameplates:true,dashed:true,axis:true,connected:true,reachable:true},'Scrollable staggered weapon atlas '+viewport.width+'x'+viewport.height);
     await wildPage.screenshot({path:path.join(output,'wild-atlas-'+viewport.width+'.png')});
   }
   const motion=await wildPage.evaluate(()=>{
     const route=document.querySelector('.wd-route-landscape [data-route-to="beast-wilds"]');
     const locked=document.querySelector('.wd-route-landscape [data-route-to="vine-forest"]');
     const atlas=document.getElementById('gameplay-dungeon-atlas');
     const mist=getComputedStyle(atlas.querySelector('.gameplay-atlas-sites'),'::before');
     return {flow:getComputedStyle(route).animationName,locked:getComputedStyle(locked).animationName,mist:mist.animationName,
       previews:[...atlas.querySelectorAll('[data-atlas-dungeon]')].map(el=>({id:el.dataset.atlasDungeon,state:el.dataset.atlasAvailability,icons:el.querySelectorAll('.wd-atlas-loot-icon').length}))};
   });
   assert.equal(motion.flow,'wd-atlas-route-flow');assert.equal(motion.locked,'none');assert.equal(motion.mist,'wd-atlas-mist');
   assert.ok(motion.previews.some(p=>p.id==='vine-forest'&&p.state==='locked'&&p.icons===0));
   assert.ok(motion.previews.some(p=>p.id==='peak-stone'&&p.icons>0));
   await wildPage.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await wildPage.locator('.wd-route-landscape [data-route-to="beast-wilds"]').evaluate(el=>getComputedStyle(el).animationName),'none');
   await wildPage.emulateMedia({reducedMotion:'no-preference'});
   await wildPage.locator('[data-atlas-dungeon="beast-wilds"]').click();
   await wildPage.locator('[data-wd-difficulty="0"]').waitFor();
   assert.equal(await wildPage.locator('[data-wd-difficulty]').count(),6);
   assert.match(await wildPage.locator('.wd-bonus').textContent(),/弦修/);
   assert.equal(await wildPage.locator('.wd-island').getAttribute('src'),'/assets/dungeons/beast-wilds.png');
   assert.match(await wildPage.locator('[data-wd-preview]').textContent(),/僅圖騰類/);
   for(const id of await wildPage.locator('[data-wd-preview] [data-wd-reward-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.wdRewardId))){
    assert.equal(require('../public/cultivation/manual-rules.js').BY_BOOK[id].weaponType,'totem');
   }
   for(const viewport of [{width:320,height:568},{width:393,height:852},{width:768,height:1024},{width:667,height:375},{width:1180,height:820}]){
    await wildPage.setViewportSize(viewport);await wildPage.waitForFunction(()=>{const el=document.querySelector('.wd-island');return el?.complete&&el.naturalWidth>0});
    const fit=await wildPage.locator('#weapon-dungeons-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.wd-island').complete&&el.querySelector('.wd-island').naturalWidth>0);
    assert.ok(fit,'Wilds selection '+viewport.width+'x'+viewport.height);await wildPage.locator('[data-wd-enter]').scrollIntoViewIfNeeded();assert.ok(await wildPage.locator('[data-wd-enter]').isVisible());
    await wildPage.screenshot({path:path.join(output,'wild-selection-'+viewport.width+'.png')});
   }
   await wildPage.locator('[data-wd-enter]').click();
   await wildPage.locator('#tactical-combat canvas').waitFor();
   await wildPage.waitForFunction(()=>document.querySelector('[data-objective]')?.textContent.includes('萬獸險域'));
   const wild=await read();assert.equal(wild.weaponDungeon.id,'beast-wilds');assert.equal(wild.width,11);assert.equal(wild.height,15);assert.equal(wild.terrain,13);
   assert.match(await wildPage.locator('[data-objective]').textContent(),/弦修 \+15%/);
   assert.equal((await API.weaponDungeonState(db,'u1',Date.now())).tickets,2);
   await wildPage.screenshot({path:path.join(output,'public-beast-wilds.png'),animations:'disabled'});
   assert.deepEqual(wildErrors,[]);
  }finally{await wildPage.close();}
  console.log('Public Beast Wilds verified: locked tier rejected, public atlas and 11x15 battlefield, entry leaves shared ticket balance unchanged.');
 }catch(error){if(page)console.error('Dungeon browser diagnostic',await page.evaluate(()=>({notice:document.querySelector('[data-notice]')?.textContent,modal:document.querySelector('[data-modal]')?.textContent,portal:!!document.querySelector('.wd-portal'),syncDisabled:document.querySelector('[data-sync]')?.disabled,entryError:document.querySelector('.wd-message')?.textContent,detailHidden:document.querySelector('#weapon-dungeons-panel')?.hidden,tiers:[...document.querySelectorAll('[data-wd-difficulty]')].map(n=>[n.dataset.wdDifficulty,n.dataset.qyDifficulty]),atlasVisible:document.querySelector('.gameplay-shell')?.dataset.wdAtlas})).catch(()=>null));if(page)await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});throw error;}
 finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
