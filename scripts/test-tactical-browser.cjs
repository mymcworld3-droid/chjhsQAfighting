#!/usr/bin/env node
'use strict';
// Local-only browser harness. No production accounts, AI keys or database writes.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const express=require('express');
const {database}=require('../tests/helpers/tactical-db.cjs');
const register=require('../tactical-combat-api.cjs'),service=register.__test;
const Rules=require('../public/cultivation/tactical-rules.js');
const Stage=require('../public/game-stage-rules.js');
let playwright;try{playwright=require('playwright');}catch(_){playwright=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright');}
const output=path.resolve(process.argv[2]||'/tmp/tactical-browser');fs.mkdirSync(output,{recursive:true});
async function main(){
  const db=database(),app=express();app.use(express.json());
  const sparringDb=database();
  sparringDb.records.get('users/u1').friends=['u2'];
  sparringDb.records.get('users/u2').friends=['u1'];
  app.post('/api/sparring/room',require('../sparring-room-api.cjs').createHandler({enabled:true,resolveA:()=>({db:sparringDb}),verify:async req=>{
    const uid=req.get('x-test-user');if(!['u1','u2','u3'].includes(uid))throw Object.assign(Error('test identity required'),{status:401});return uid;
  }}));
  // Test-only snapshot adapter for the serialized in-memory fixture.
  const originalCollection=sparringDb.collection.bind(sparringDb);
  sparringDb.collection=name=>{
    const c=originalCollection(name),originalDoc=c.doc.bind(c);
    c.doc=id=>{
      const r=originalDoc(id);r.onSnapshot=(next,error)=>{
        let stopped=false,last=null;
        const tick=async()=>{try{const snap=await r.get();const signature=JSON.stringify(snap.data());if(!stopped&&signature!==last){last=signature;next(snap);}}catch(e){if(!stopped)error(e);}};
        const timer=setInterval(tick,40);void tick();return ()=>{stopped=true;clearInterval(timer);};
      };return r;
    };return c;
  };
  app.post('/api/sparring/stream',require('../sparring-room-api.cjs').createStreamHandler({enabled:true,resolveA:()=>({db:sparringDb}),verify:async req=>{
    const uid=req.get('x-test-user');if(!['u1','u2','u3'].includes(uid))throw Object.assign(Error('test identity required'),{status:401});return uid;
  }}));
  const sparringQuiz=require('../sparring-quiz-service.cjs'),sparringRooms=require('../sparring-room-service.cjs');
  const verifySparring=async req=>{const uid=req.get('x-test-user');if(!['u1','u2','u3'].includes(uid))throw Object.assign(Error('test identity required'),{status:401});return uid;};
  for(const action of ['state','move','attack'])app.post('/api/sparring/realtime/'+action,require('../sparring-realtime-api.cjs').createHandler({action,enabled:true,resolveA:()=>({db:sparringDb}),verify:verifySparring}));
  for(const action of ['state','answer','command'])app.post('/api/sparring/quiz/'+action,require('../sparring-quiz-api.cjs').createHandler(action,{enabled:true,resolveA:()=>({db:sparringDb}),verify:verifySparring}));
  app.post('/api/generate-quiz',(req,res,next)=>{if(req.body.quizMode!=='sparring')return next();
    void(async()=>{try{const uid=await verifySparring(req),ctx=await sparringQuiz.prepare(sparringDb,uid,{matchId:req.body.matchId,seatId:req.body.seatId,...(req.body.prefetchRound!==undefined?{prefetchRound:req.body.prefetchRound}:{})});
      const q=ctx.pending||await sparringQuiz.commit(sparringDb,uid,ctx,{q:'QA '+uid+' 第 '+ctx.index+' 題：1+2=?',correct:'3',wrong:['1','2','4'],exp:'1+2=3'});
      res.json({tacticalQuestion:q});
    }catch(e){res.status(e.status||500).json({error:e.message});}})();
  });
  const legacy=fs.readFileSync(path.join(__dirname,'../public/main-legacy.js'),'utf8');
  const index=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
  const mathDir=process.env.TACTICAL_MATHJAX_DIR,mathStart=index.indexOf('window.MathJax = {');
  const mathHead=mathDir?'<script>'+index.slice(mathStart,index.indexOf('</script>',mathStart))+'</script><script src="/test-mathjax/es5/tex-mml-chtml.js"></script>':'';
  if(mathDir)app.use('/test-mathjax',express.static(mathDir));
  const sheets=[...index.matchAll(/<link\b[^>]*>/g)].map(m=>m[0]).filter(tag=>/rel="stylesheet"/.test(tag))
    .map(tag=>tag.match(/href="([^"]+)"/)?.[1]).filter(href=>href&&!/^https?:/.test(href));
  const theme=[...new Set([...sheets,'xianxia-bright-accents.css','styles/xianxia-quiet.css','styles/page-layout-unified.css','styles/interface-cleanup.css','styles/interface-cleanup-pages.css'])]
    .map(href=>'<link rel="stylesheet" href="/'+href+'">').join('');
  const cloud=legacy.slice(legacy.indexOf('function ensureGameStartupGateStyle()'),legacy.indexOf('\nfunction gameStartupTip('))+
    legacy.slice(legacy.indexOf('const STARTUP_CLOUD_ASSETS ='),legacy.indexOf('\nasync function enterHomeWithStartupCloudCurtain()'));
  app.get('/test-cloud.js',(_,res)=>res.type('text/javascript').send(cloud));
  db.records.get('users/u1').displayName='青雲修士';db.records.get('users/u2').displayName='雲岫道友';
  let loseMoveResponse=true,loseIntroResponse=false,checkedQuestionTools=false;
  app.post('/api/question-helper',(req,res)=>res.json({answer:'把等式兩邊做相同的運算，便能保持相等。',questionIssue:null}));
  app.post('/api/tactical/report-question',async(req,res)=>{
    try{const state=await service.reportQuestion(db,req.get('x-test-user'),req.body,{review:async()=>({status:'rejected',reason:'測試審核已完成，未確認實質錯誤。'})});res.json({ok:true,state});}
    catch(e){res.status(e.status||500).json({error:e.message});}
  });
  app.use('/api/tactical/acknowledge-enemy',(req,res,next)=>{
    if(loseIntroResponse){loseIntroResponse=false;const json=res.json.bind(res);res.json=()=>{res.status(503);return json({error:'介紹已保存，但回應遺失，請重試'});};}next();
  });
  app.use('/api/tactical/action',(req,res,next)=>{
    if(req.body.type==='move'&&loseMoveResponse){loseMoveResponse=false;const json=res.json.bind(res);res.json=()=>{res.status(503);return json({error:'模擬已提交但回應遺失'});};}next();
  });
  register(app,{resolve:()=>({db}),verify:async req=>{
    const uid=req.get('x-test-user');if(!['u1','u2','u3'].includes(uid))throw Object.assign(Error('test identity required'),{status:401});return uid;
  }});
  app.post('/api/generate-quiz',async(req,res)=>{
    try{const uid=req.get('x-test-user'),expected=await service.prepareQuestion(db,uid,req.body.roomId);
      const q=expected.pending||await service.commitQuestion(db,uid,expected,{q:mathDir?'若 \\(x+2=5\\)，則 \\(x\\) 的值為何？':'若 x + 2 = 5，則 x 的值為何？',correct:'3',wrong:['1','2',mathDir?'\\(4\\)':'4'],exp:mathDir?'等號兩邊同減 \\(2\\)，得到 \\(x=3\\)。':'等號兩邊同減 2，得到 x = 3。'});
      res.json({tacticalQuestion:q});
    }catch(e){res.status(e.status||500).json({error:e.message});}
  });
  app.get('/cultivation/data/project-repository.js',(req,res)=>res.type('text/javascript').send(`export const getMainUser=()=>({uid:sessionStorage.testUid||'u1'});export const authenticatedMainFetch=(url,init={})=>fetch(url,{...init,headers:{...init.headers,'Content-Type':'application/json','X-Test-User':getMainUser().uid}});`));
  // This isolated harness exercises real room/state endpoints without loading
  // production Firebase configuration through the shared socket's feature flag.
  app.get('/data-store.js',(_req,res)=>res.type('text/javascript').send('export const gameRealtimeEnabled=false;'));
  if(process.env.TACTICAL_FONT_DIR)app.use('/test-font',express.static(process.env.TACTICAL_FONT_DIR));
  app.get(['/','/index.html','/stage.html'],(_,res)=>res.sendFile(path.join(__dirname,'../public/stage.html')));
  app.get('/app.html',(req,res)=>res.type('html').send(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>青雲問道 · 戰場測試</title><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/app-stage-bridge.js"></script>${theme}${mathHead}${process.env.TACTICAL_FONT_DIR?'<link rel="stylesheet" href="/test-font/400.css">':''}<style>body{margin:0;font-family:'Noto Sans TC',system-ui;background:#101a17}button{font:inherit}#tactical-combat :is(h1,h2,h3){font-family:'Noto Sans TC',serif!important}</style></head><body class="xianxia-theme ui-cleanup"><button id="entry" onclick="openTacticalCombat(\'pve\')">問道塔</button><button id="duel-entry" onclick="startBattleMatchmaking()">鬥法論道</button><script src="/test-cloud.js"></script><script>window.__testPlayer={displayName:'青雲修士',stats:{totalScore:30},cultivationTraining:{equippedCore:{type:'thunder',grade:9}}};window.getCurrentUserData=()=>window.__testPlayer;</script><script src="/cultivation/quiz-math.js"></script><script type="module" src="/cultivation/tactical-combat.js"></script></body></html>`));
  app.use(express.static(path.join(__dirname,'../public')));
  const server=await new Promise(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server));});
  const base='http://127.0.0.1:'+server.address().port;
  let browser;
  const engine=process.env.BATTLE_BROWSER_ENGINE||'chromium';
  try{browser=await playwright[engine].launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox'],...(process.env.TACTICAL_CHROMIUM?{executablePath:process.env.TACTICAL_CHROMIUM}:{})}:{})});}
  catch(e){server.close();throw e;}
  const errors=[];
  async function make(uid,viewport){const context=await browser.newContext({viewport,deviceScaleFactor:2});await context.addInitScript(uid=>sessionStorage.testUid=uid,uid);
    await context.addInitScript(()=>{const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.closest('#tactical-combat'))window.__battleDraws=(window.__battleDraws||0)+1;return Reflect.apply(clear,this,args);};});
    // Capture the actual pixels sourced from tactical sprite atlases.
    await context.addInitScript(()=>{
      window.__objectiveFrames=[];
      const original=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(...args){
        const src=String(args[0]?.currentSrc||args[0]?.src||'');
        const type=src.includes('/assets/shrines/guardian-atlas.webp')?'guardian':
          src.includes('/assets/seals/seal-atlas.webp')?'seal':null;
        if(type&&this.canvas?.closest?.('#tactical-combat')&&args.length>=9){
          window.__objectiveFrames.push([type,args[1],args[2]]);
          if(window.__objectiveFrames.length>240)window.__objectiveFrames.splice(0,100);
        }
        return Reflect.apply(original,this,args);
      };
    });
    await context.addInitScript(()=>{window.__pickersSeen=0;window.__pickerObserver=new MutationObserver(()=>{if(document.querySelector('#tactical-combat [data-map],#tactical-combat [data-branch]'))window.__pickersSeen++;});window.__pickerObserver.observe(document,{childList:true,subtree:true});});
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    const frame=()=>page.frames().find(f=>f!==page.mainFrame()&&/\/app\.html(?:[?#]|$)/.test(f.url()));
    const ready=async()=>{await page.frameLocator('#game-frame').locator('#entry').waitFor();await frame().waitForFunction(()=>typeof window.openTacticalCombat==='function');};
    await page.goto(base);await ready();
    return {page,locator:(...args)=>page.frameLocator('#game-frame').locator(...args),evaluate:(...args)=>frame().evaluate(...args),
      waitForFunction:(...args)=>frame().waitForFunction(...args),screenshot:(...args)=>page.screenshot(...args),
      reload:async()=>{await page.reload();await ready();},setViewportSize:async size=>{
        await page.setViewportSize(size);
        await page.waitForFunction(target=>{const s=window.QAGameStage.getState(),f=document.getElementById('game-frame');
          return s.mode===target.mode&&Math.abs(s.designWidth-target.designWidth)<.15&&Math.abs(f.contentDocument.documentElement.clientWidth-s.designWidth)<=1&&Math.abs(s.width-target.width)<.15&&Math.abs(s.height-target.height)<.15;},Stage.fit(size));
      }};}
  // Annular buttons have a quarter-circle bounding box, but their actual
  // clickable wedge is narrow. Playwright's default box-center click lands in
  // the inner ring; click the visible sector label instead.
  async function clickWheelSector(locator){
    for(let attempt=0;attempt<2;attempt++){
      await locator.waitFor({state:'visible'});
      // Resolve the target in the live iframe, not Playwright's cached hover
      // offset after a stage resize. Verify a real hit before physical click.
      await locator.evaluate(button=>{
        window.__wheelProbe=[];window.__wheelProbeNode=button;
        for(const type of ['pointerdown','pointerup','click'])button.addEventListener(type,event=>{
          window.__wheelProbe.push({type,target:event.target.tagName});
        },{once:true});
      });
      // Like the map-cell helper, map iframe-local coordinates through the
      // outer game-stage scale. Locator.click can retain stale frame offsets
      // after the camera-focused iframe is resized to another orientation.
      const local=await locator.evaluate(button=>{
        const rect=button.getBoundingClientRect();
        const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
        const hit=document.elementFromPoint(x,y);
        return {x,y,disabled:button.disabled,hit:hit===button||button.contains(hit),target:hit?.outerHTML?.slice(0,240)};
      });
      assert.equal(local.disabled,false);
      assert(local.hit,'station center must hit the actual button: '+JSON.stringify(local));
      const page=locator.page(),frame=await page.locator('#game-frame').boundingBox();
      const scale=await page.evaluate(()=>window.QAGameStage.getState().scale);
      await page.mouse.move(frame.x+local.x*scale,frame.y+local.y*scale);
      await page.mouse.click(frame.x+local.x*scale,frame.y+local.y*scale);
      const selected=await locator.evaluate(button=>({weapon:button.dataset.weaponChoice,pressed:button.getAttribute('aria-pressed'),
        choices:[...document.querySelectorAll('[data-wheel-choice]')].map(node=>node.dataset.wheelChoice),
        inert:!!button.closest('[inert]'),replaced:button!==window.__wheelProbeNode,
        events:window.__wheelProbe,notice:document.querySelector('[data-notice]')?.textContent}));
      if(selected.weapon===undefined||selected.pressed==='true')return;
      // Resize/hover or a poll may replace the target between actionability
      // checks and dispatch. Retry one physical click only when none arrived.
      // A delivered click that fails to select remains an immediate failure.
      if(!attempt&&!selected.inert&&(selected.replaced||!selected.events.length))continue;
      assert.equal(selected.pressed,'true',JSON.stringify(selected));
    }
  }

  const read=page=>page.evaluate(async()=>{const mode=document.querySelector('#tactical-combat')?.dataset.mode||'pve';const r=await fetch('/api/tactical/state?mode='+mode,{headers:{'X-Test-User':sessionStorage.testUid||'u1'}});return (await r.json()).state;});
  async function cell(view,x,y){const s=await read(view),point=await view.evaluate(({x,y,width,height})=>{
    const r=document.querySelector('canvas').getBoundingClientRect(),size=Math.min((r.width-20)/width,(r.height-24)/height);
    return {x:r.left+Math.round((r.width-size*width)/2)+(x+.5)*size,y:r.top+Math.round((r.height-size*height)/2)+(y+.5)*size};
  },{x,y,width:s.width,height:s.height});const frame=await view.page.locator('#game-frame').boundingBox(),stage=await view.page.evaluate(()=>window.QAGameStage.getState());
    await view.page.mouse.click(frame.x+point.x*stage.scale,frame.y+point.y*stage.scale);
  }
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.15,`${a} vs ${b}`);
  async function ratio(view,{cloud=false,dialog=false}={}){
    const outer=await view.page.evaluate(()=>({stage:window.QAGameStage.getState(),width:innerWidth,height:innerHeight,scrollX,scrollY,
      background:getComputedStyle(document.body).backgroundColor})),expected=Stage.fit(outer);
    const stage=outer.stage;for(const k of ['width','height','left','top'])near(stage[k],expected[k]);
    near(stage.width/stage.height,stage.mode==='portrait'?9/16:16/9);assert.equal(outer.scrollX,0);assert.equal(outer.scrollY,0);assert.equal(outer.background,'rgb(0, 0, 0)');
    const actual=await view.evaluate(({cloud,dialog})=>{
      const selectors=['#tactical-combat',...(cloud?['#startup-cloud-curtain']:[]),...(dialog?['.tc-dialog']:[])];
      const main=document.querySelector('#tactical-combat [data-main]'),css=getComputedStyle(main);
      const buttons=[...document.querySelectorAll('#tactical-combat [data-end],#tactical-combat [data-guard],#tactical-combat [data-action],#tactical-combat [data-quiz],#tactical-combat [data-execute],#tactical-combat [data-sync],#tactical-combat [data-leave]')];
      return {width:document.documentElement.clientWidth,height:document.documentElement.clientHeight,overflow:document.documentElement.scrollWidth>innerWidth,
        mainPadding:[parseFloat(css.paddingTop),parseFloat(css.paddingBottom)],buttons:buttons.map(b=>{const r=b.getBoundingClientRect();return {name:b.textContent,left:r.left,right:r.right,top:r.top,bottom:r.bottom};}),
        rects:selectors.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return {selector:s,x:r.x,y:r.y,width:r.width,height:r.height};})};
    },{cloud,dialog});
    assert.equal(actual.width,stage.designWidth);assert.equal(actual.height,stage.designHeight);assert.equal(actual.overflow,false);
    assert.deepEqual(actual.mainPadding,[0,0],'battle content must not inherit page-header/navigation padding');
    for(const b of actual.buttons)assert.ok(b.left>=0&&b.right<=actual.width+.1&&b.top>=0&&b.bottom<=actual.height+.1,`${JSON.stringify(b)} must remain visible inside the ${actual.width} × ${actual.height} stage`);
    for(const r of actual.rects){if(r.selector==='.tc-dialog'){assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=actual.width+.1&&r.y+r.height<=actual.height+.1);}
      else{near(r.x,0);near(r.y,0);near(r.width,actual.width);near(r.height,actual.height);}}
  }
  async function originalQuizStyle(view){
    const pairs=await view.evaluate(()=>{
      const old=document.createElement('div');old.id='page-quiz';old.inert=true;old.setAttribute('aria-hidden','true');
      old.style.cssText='position:fixed;left:-10000px;top:0;width:900px;pointer-events:none';
      old.innerHTML='<div class="quiz-main-column"><div class="glass-panel"><h3 id="question-text">原問道題卡</h3></div><div id="options-container"></div></div>';
      const options=[...document.querySelectorAll('.tc-quiz .tc-options>button')];
      for(const button of options)old.querySelector('#options-container').append(button.cloneNode(true));
      document.body.append(old);
      const style=(el,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(el)[k]]));
      try{return [
        ['question card',old.querySelector('.glass-panel'),document.querySelector('.tc-question-sheet'),['backgroundColor','borderLeftColor','borderRadius','borderLeftWidth']],
        ['question text',old.querySelector('#question-text'),document.querySelector('.tc-question'),['color','fontSize','fontWeight','lineHeight','letterSpacing']],
        ...options.map((el,i)=>['option '+i,old.querySelectorAll('#options-container>button')[i],el,['backgroundColor','backgroundImage','borderColor','borderRadius','color','fontSize']])
      ].map(([name,a,b,keys])=>({name,original:style(a,keys),current:style(b,keys)}));}finally{old.remove();}
    });
    for(const pair of pairs)assert.deepEqual(pair.current,pair.original,pair.name+' must keep the original question-page appearance');
  }
  async function mathMatchesField(view,review=false){
    if(!mathDir)return;
    await view.locator((review?'.tc-feedback-text':'.tc-question')+' mjx-container').first().waitFor();
    const formulas=await view.evaluate(()=>[...document.querySelectorAll('.tc-quiz mjx-container')].map(root=>{
      const field=getComputedStyle(root.parentElement);
      return {color:field.color,ink:field.webkitTextFillColor,glyphs:[root,...root.querySelectorAll('*')].map(el=>{
        const glyph=getComputedStyle(el);
        return {color:glyph.color,ink:glyph.webkitTextFillColor};
      })};
    }));
    assert.ok(formulas.reduce((count,formula)=>count+formula.glyphs.length,0)>10,'use real MathJax output');
    for(const {color,ink,glyphs} of formulas)for(const glyph of glyphs)assert.deepEqual(glyph,{color,ink});
  }
  async function acknowledgeIntros(view){
    for(let i=0;i<20&&await view.locator('[data-intro-ack]').count();i++){
      await view.waitForFunction(()=>!document.querySelector('[data-intro-ack]').disabled);await ratio(view,{dialog:true});
      const name=await view.locator('.tc-encounter h2').textContent(),profile=Rules.MONSTERS.find(p=>p.name===name);
      assert.ok(profile);assert.ok((await view.locator('.tc-enemy-attack').textContent()).includes(profile.attackText));
      const button=await view.evaluate(()=>{const r=document.querySelector('[data-intro-ack]').getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight};});
      assert.ok(button.top>=0&&button.bottom<=button.height,'introduction confirmation remains inside the stage');
      await view.locator('[data-intro-ack]').click();
      await view.waitForFunction(name=>!document.querySelector('[data-intro-ack]')||document.querySelector('.tc-encounter h2').textContent!==name,name);
    }
    assert.equal(await view.locator('[data-intro-ack]').count(),0);
  }
  async function enemyDemoChecks(view){
    const checkpoint=structuredClone([...db.records]),traffic=[];
    const track=request=>{if(request.url().includes('/api/'))traffic.push(request.url());};view.page.on('request',track);
    const canvas=view.locator('[data-enemy-demo] canvas');await canvas.waitFor();
    const phase=name=>view.waitForFunction(name=>document.querySelector('[data-enemy-demo] canvas')?.dataset.demoPhase===name,name,{timeout:18000});
    const pixels=()=>view.evaluate(()=>{const c=document.querySelector('[data-enemy-demo] canvas'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<p.length;i+=4)h=Math.imul(h^p[i]^p[i+1]<<8^p[i+2]<<16,16777619);return h;});
    const moment=()=>view.evaluate(()=>new Promise(resolve=>{let count=0;function next(){if(++count===12)resolve();else requestAnimationFrame(next);}requestAnimationFrame(next);}));
    try{
      await phase('warning');await ratio(view,{dialog:true});await view.screenshot({path:path.join(output,'enemy-demo-wolf-mobile.png')});
      await phase('hit');const before=await pixels();await moment();assert.notEqual(await pixels(),before,'the actual attack changes canvas pixels over time');
      await view.locator('[data-demo-toggle]').click();assert.equal(await view.locator('[data-demo-toggle]').getAttribute('aria-pressed'),'true');
      const still=await pixels();await moment();assert.equal(await pixels(),still,'pause freezes the current simulation frame');
      await view.locator('[data-demo-replay]').click();assert.equal(await view.locator('[data-demo-toggle]').getAttribute('aria-pressed'),'false','replay restarts a paused demonstration');
      await phase('escape');await phase('success');
      assert.match(await view.locator('[data-demo-caption]').textContent(),/生命不減/);
      await view.locator('[data-demo-replay]').click();await phase('movement');
      await view.page.emulateMedia({reducedMotion:'reduce'});await view.locator('[data-demo-next]').waitFor();
      const reduced=await pixels();await moment();assert.equal(await pixels(),reduced,'reduced motion uses a steady manual preview');
      const step=await canvas.getAttribute('data-demo-step');await view.locator('[data-demo-next]').click();assert.notEqual(await canvas.getAttribute('data-demo-step'),step);
      await view.page.emulateMedia({reducedMotion:'no-preference'});
      await view.locator('[data-demo-toggle]').click();
      const coverage=await view.evaluate(async()=>{
        const {EnemyDemo}=await import('/cultivation/tactical-enemy-demo.js'),template=document.querySelector('.tc-encounter'),results=[];template.hidden=true;
        try{
        for(let species=0;species<20;species++){
          const card=template.cloneNode(true),profile=window.QATactical.monsterProfile(species);card.hidden=false;card.style.animation='none';card.setAttribute('aria-hidden','true');
          card.querySelector('h2').textContent=profile.name;card.querySelector('.tc-enemy-attack h3').textContent=profile.attackName;card.querySelector('.tc-enemy-attack p').textContent=profile.attackText;
          const details=card.querySelectorAll('.tc-enemy-details dd');details[0].textContent=profile.moveText;details[1].textContent=profile.tip;
          template.parentElement.append(card);const host=card.querySelector('[data-enemy-demo]');
          const demo=new EnemyDemo(host,species);demo.paused=true;
          try{
            await Promise.all(Object.values(demo.renderer.images).map(img=>img.complete?null:new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});})));
            for(const beat of demo.demo.beats){
              const hashes=[];for(const p of [.2,.6]){
                demo.elapsed=beat.start+beat.duration*p;demo.refresh();const c=host.querySelector('canvas'),bytes=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                let hash=0;for(let i=0;i<bytes.length;i+=4)hash=Math.imul(hash^bytes[i]^bytes[i+1]<<8^bytes[i+2]<<16,16777619);hashes.push(hash);
              }
              results.push({species,phase:beat.phase,animated:!!beat.scene,changed:hashes[0]!==hashes[1]});
            }
            const rect=card.getBoundingClientRect(),buttons=[...card.querySelectorAll('.tc-enemy-footer button,.tc-demo-tools button:not([hidden])')].map(b=>b.getBoundingClientRect());
            results.push({species,phase:'layout',animated:false,cell:demo.renderer.cell,layout:rect.top>=0&&rect.bottom<=innerHeight&&buttons.every(b=>b.top>=rect.top&&b.bottom<=rect.bottom)});
          }finally{demo.destroy();card.remove();}
        }}finally{template.hidden=false;}return results;
      });
      assert.equal(new Set(coverage.map(r=>r.species)).size,20);assert.ok(coverage.filter(r=>r.animated).every(r=>r.changed),'every monster simulation really animates its moves and attacks');
      assert.ok(coverage.filter(r=>r.phase==='layout').every(r=>r.layout),'every monster introduction keeps its simulation and confirmation buttons visible');
      assert.ok(coverage.find(r=>r.species===0&&r.phase==='layout').cell>25,'the compact camera makes adjacent attacks legible on a phone');
      for(const size of [{width:1280,height:720},{width:393,height:852}]){
        await view.setViewportSize(size);await ratio(view,{dialog:true});
        const footer=await view.evaluate(()=>[...document.querySelectorAll('.tc-enemy-footer button,.tc-demo-tools button:not([hidden])')].map(b=>{const r=b.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight};}));
        assert.ok(footer.every(b=>b.top>=0&&b.bottom<=b.height),'simulation and acknowledgement controls remain inside the stage');
      }
      assert.deepEqual([...db.records],checkpoint,'all demonstrations preserve the real room, stamina, rewards and seen-species records');assert.deepEqual(traffic,[],'watching and controlling demos never calls the API');
    }finally{view.page.off('request',track);}
  }
  async function correct(page){
    await page.locator('[data-quiz]').click();await page.locator('[data-choice]').first().waitFor();await ratio(page,{dialog:true});await originalQuizStyle(page);await mathMatchesField(page);
    if(!checkedQuestionTools){
      await page.locator('[data-helper-toggle]').click();assert.equal(await page.locator('[data-helper-panel] [role=dialog]').isVisible(),true);await page.screenshot({path:path.join(output,'question-helper-popup.png')});await page.locator('[data-helper-input]').fill('可以解釋第一步嗎？');await page.locator('[data-helper-send]').click();
      await page.waitForFunction(()=>document.querySelectorAll('[data-helper-messages] p').length===2);
      await page.locator('[data-helper-panel] [data-tool-close]').click();await page.locator('[data-report-toggle]').click();assert.equal(await page.locator('[data-report-panel] [role=dialog]').isVisible(),true);await page.screenshot({path:path.join(output,'question-report-popup.png')});await page.locator('[data-report-reason]').fill('請檢查本題條件是否充分');await page.locator('[data-report-send]').click();
      await page.waitForFunction(()=>document.querySelector('[data-report-status]').textContent.includes('未確認'));
      await page.locator('[data-report-panel] [data-tool-close]').click();checkedQuestionTools=true;
    }
    const orientation=await page.evaluate(()=>innerWidth<innerHeight?'portrait':'landscape');
    await page.screenshot({path:path.join(output,'question-'+orientation+'.png')});
    await page.locator('[data-choice]:enabled [data-qy-option-content]').filter({hasText:/^3$/}).click();await page.locator('[data-continue]').waitFor();await originalQuizStyle(page);await mathMatchesField(page,true);
    await page.locator('[data-continue]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'question-review-'+orientation+'.png')});
    await page.locator('[data-continue]').click();await page.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
  }
  async function completeRound(view){
    for(let i=0;i<2;i++){
      await view.locator('[data-choice]').first().waitFor();
      await view.locator('[data-choice]:enabled [data-qy-option-content]').filter({hasText:/^3$/}).click();
      await view.locator('[data-qy-verdict="correct"]').waitFor();
      const next=view.locator(i===0?'[data-next-pair-question]':'.tc-pair-reviewed-actions [data-dismiss]');
      await next.waitFor();
      assert.equal(await view.locator('.tc-dialog-heading [data-dismiss]').count(),i===0?1:0);
      assert.equal(await view.locator('[data-modal] [data-dismiss]').count(),1);
      await next.click();
    }
    await view.locator('[data-modal]').waitFor({state:'hidden'});
  }
  async function ambientVisualChecks(view){
    const before=await read(view);
    const details=await view.evaluate(()=>{
      const game=document.querySelector('#tactical-combat .tc-arena canvas');
      const lib=window.QATacticalAmbience;
      return {library:!!lib,theme:game?.dataset.ambientTheme,
        width:game?.width,height:game?.height,draws:window.__battleDraws||0};
    });
    assert.equal(details.library,true,'the decorative-only renderer module must load');
    assert.equal(details.theme,
      await view.evaluate(room=>window.QATacticalAmbience.themeFor(room),before),
      'battle visuals must use the actual habitat');
    assert.ok(details.width>100&&details.height>100,'battle canvas renders at real resolution');
    await view.page.waitForTimeout(370);
    const later=await view.evaluate(()=>window.__battleDraws||0);
    assert.ok(later>details.draws,'idle creatures and air particles continue to animate');
    assert.ok(later-details.draws<=14,'idle rendering is rate-limited');

    await view.page.emulateMedia({reducedMotion:'reduce'});
    await view.page.waitForTimeout(130);
    const frozen=await view.evaluate(()=>window.__battleDraws||0);
    await view.page.waitForTimeout(280);
    const stopped=await view.evaluate(()=>window.__battleDraws||0);
    assert.ok(stopped-frozen<=1,'reduced motion stops the ambient render loop');
    await view.page.emulateMedia({reducedMotion:'no-preference'});
    await view.page.waitForTimeout(150);
    const resumed=await view.evaluate(()=>window.__battleDraws||0);
    assert.ok(resumed>stopped,'ambient motion resumes when allowed');
    const after=await read(view);
    assert.equal(after.revision,before.revision,'visual ambience never changes battle state');
    assert.equal(after.actors[0].stamina,before.actors[0].stamina);
    await view.screenshot({path:path.join(output,'phase2-ambience-bamboo.png')});
  }

  async function liveCreatureCardChecks(view){
    const initial=await read(view),key=service.ROOMS+'/'+initial.id;
    const room=db.records.get(key),monster=room.actors.find(a=>a.bot&&a.hp>0);
    assert.ok(monster,'stage must have at least one inspectable living creature');
    const hp=monster.hp,startingRevision=room.revision;
    await view.setViewportSize({width:393,height:852});
    await view.locator('[data-beast-toggle]').click();
    await view.locator('[data-beast-select]').first().click();
    await view.locator('[data-beast-panel]').waitFor({state:'visible'});
    await view.locator('[data-beast-demo]').focus();
    const position=await view.evaluate(()=>{
      const panel=document.querySelector('[data-beast-panel]');
      panel.scrollTop=Math.min(48,Math.max(0,panel.scrollHeight-panel.clientHeight));
      return panel.scrollTop;
    });
    monster.hp=Math.max(1,hp-1);room.revision++;
    // A visibility sync goes through the real client-side acceptance path;
    // the inspector is open, so the hidden sync control cannot be clicked.
    await view.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await view.waitForFunction(expected=>
      document.querySelector('[data-beast-panel] .tc-beast-hp-row b')
        ?.textContent.trim().startsWith(expected+' /'),Math.max(1,hp-1));
    assert.equal(await view.evaluate(()=>document.activeElement?.hasAttribute('data-beast-demo')),
      true,'refresh preserves focus on the same inspector action');
    const afterScroll=await view.evaluate(()=>document.querySelector('[data-beast-panel]').scrollTop);
    assert.ok(Math.abs(afterScroll-position)<3,'refresh preserves card reading position');
    assert.equal(await view.evaluate(()=>document.querySelector('.tc-main').inert),true);
    monster.hp=hp;room.revision++;
    await view.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await view.waitForFunction(expected=>
      document.querySelector('[data-beast-panel] .tc-beast-hp-row b')
        ?.textContent.trim().startsWith(expected+' /'),hp);
    await view.locator('[data-beast-close]').last().click();
    assert.equal(await view.evaluate(()=>document.querySelector('.tc-main').inert),false);
    assert.equal(room.revision,startingRevision+2);
    assert.equal((await read(view)).actors[0].stamina,initial.actors[0].stamina,
      'refreshing live creature data cannot consume player energy');
  }

  async function visualResilienceChecks(view){
    const initial=await read(view),key=service.ROOMS+'/'+initial.id,room=db.records.get(key);
    const original=structuredClone(room);
    await view.setViewportSize({width:393,height:852});
    const dimensions=await view.evaluate(()=>{
      const c=document.querySelector('#tactical-combat .tc-arena canvas');
      const r=c.getBoundingClientRect();
      return {pixels:c.width*c.height,ratio:c.width/c.height,
        stageWidth:r.width,stageHeight:r.height,
        deviceRatio:devicePixelRatio,
        ambient:c.dataset.ambientTheme};
    });
    assert.ok(dimensions.pixels<=3300000+1,'canvas backing store respects memory budget');
    assert.ok(dimensions.stageWidth>0&&dimensions.stageHeight>0);
    assert.equal(dimensions.ambient,
      await view.evaluate(room=>QATacticalAmbience.themeFor(room),initial));
    await view.evaluate(()=>{
      const c=document.querySelector('#tactical-combat .tc-arena canvas');
      const r=c.getBoundingClientRect(),x=r.left+r.width*.43,y=r.top+r.height*.44;
      const event=(type,id,clientX,clientY)=>c.dispatchEvent(new PointerEvent(type,{
        pointerId:id,pointerType:'touch',isPrimary:id===601||id===602,
        clientX,clientY,bubbles:true,cancelable:true
      }));
      // Missing the last move event must not turn a drag into an attack.
      event('pointerdown',601,x,y);event('pointerup',601,x+24,y+13);
      c.dispatchEvent(new MouseEvent('click',{clientX:x+24,clientY:y+13,bubbles:true}));
      // A two-finger pinch must never turn into a grid command.
      event('pointerdown',602,x-25,y);event('pointerdown',603,x+25,y);
      event('pointermove',603,x+60,y+2);
      event('pointerup',603,x+60,y+2);event('pointerup',602,x-25,y);
      c.dispatchEvent(new MouseEvent('click',{clientX:x+60,clientY:y,bubbles:true}));
    });
    const afterGesture=await read(view);
    assert.equal(afterGesture.revision,initial.revision,'dragging and pinching commit no actions');
    assert.equal(afterGesture.actors[0].stamina,initial.actors[0].stamina);
    const drawCount=await view.evaluate(()=>window.__battleDraws||0);
    await view.evaluate(()=>{
      const c=document.querySelector('.tc-arena canvas'),r=c.getBoundingClientRect();
      const x=r.left+r.width*.50,y=r.top+r.height*.51;
      const pointer=(type,clientX)=>c.dispatchEvent(new PointerEvent(type,{
        pointerId:608,pointerType:'touch',isPrimary:true,clientX,clientY:y,
        bubbles:true,cancelable:true
      }));
      pointer('pointerdown',x);
      for(let i=1;i<=26;i++)pointer('pointermove',x+i*1.5);
      pointer('pointerup',x+39);
    });
    await view.page.waitForTimeout(95);
    const drawDifference=(await view.evaluate(()=>window.__battleDraws||0))-drawCount;
    assert.ok(drawDifference<=7,'26 fast pointer movements should coalesce into a few canvas frames');
    assert.equal((await read(view)).revision,initial.revision);

    // The authoritative room can advance while retaining the SAME room ID
    // and tile dimensions. That must invalidate the cached habitat and camera.
    room.trial={...room.trial,stage:(room.trial?.stage||1)+1,
      layoutHash:'phase4-new-layout-same-dimensions',biome:'荒漠殘垣',title:'荒漠殘垣'};
    room.terrain=13;
    room.ground=Array(room.width*room.height).fill(13);
    room.blocks=original.blocks.map(block=>({...block,kind:'rock'}));
    room.revision=initial.revision+1;
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(()=>document.querySelector('.tc-arena canvas')?.dataset.ambientTheme==='desert');
    assert.equal((await read(view)).id,initial.id);
    await view.screenshot({path:path.join(output,'phase4-same-size-desert.png')});
    Object.assign(room,{trial:original.trial,terrain:original.terrain,ground:original.ground,
      blocks:original.blocks,revision:room.revision+1});
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(expected=>
      document.querySelector('.tc-arena canvas')?.dataset.ambientTheme===expected,
      await view.evaluate(room=>QATacticalAmbience.themeFor(room),initial));
    const final=await read(view);
    assert.equal(final.trial.stage,initial.trial.stage);
    assert.equal(final.actors[0].stamina,initial.actors[0].stamina);
    assert.equal(final.revision,initial.revision+2,'only fixture revisions changed');
    await ratio(view);
  }

  async function targetPreviewChecks(view){
    const snapshot=await read(view),player=snapshot.actors.find(a=>a.uid==='u1');
    assert.ok(player&&snapshot.mode==='pve','a real active PvE room is required');
    const reachable=Rules.moveCells(snapshot,player).find(p=>
      !(snapshot.objective?.hazards||[]).some(h=>h.x===p.x&&h.y===p.y));
    assert.ok(reachable,'at least one legal movement target is needed');
    await view.setViewportSize({width:393,height:852});
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-action="move"]').click());
    const position=async tile=>view.evaluate(({tile,width,height})=>{
      const canvas=document.querySelector('#tactical-combat .tc-arena canvas');
      const r=canvas.getBoundingClientRect();
      const g=QATacticalCamera.geometry(QATacticalCamera.create(),r.width,r.height,
        {x:0,y:0,width,height});
      return {x:r.left+g.ox+(tile.x+.5)*g.cell,
        y:r.top+g.oy+(tile.y+.5)*g.cell};
    },{tile,width:snapshot.width,height:snapshot.height});
    const target=await position(reachable);
    const moveCost=Rules.path(snapshot,player,reachable,'u1').length-1;
    await view.evaluate(p=>{
      const canvas=document.querySelector('#tactical-combat .tc-arena canvas');
      canvas.dispatchEvent(new PointerEvent('pointermove',{
        pointerId:161,pointerType:'mouse',isPrimary:true,clientX:p.x,clientY:p.y,bubbles:true
      }));
    },target);
    await view.waitForFunction(cost=>
      document.querySelector('.tc-arena canvas')?.dataset.hoverPreviewCost===String(cost),moveCost);
    assert.equal(await view.locator('.tc-arena canvas').getAttribute('data-hover-preview-valid'),'true');
    assert.equal((await read(view)).revision,snapshot.revision,
      'mouse route preview does not execute movement');
    await view.screenshot({path:path.join(output,'phase6-route-preview-portrait.png')});
    // Holding a tile previews the same actual path. A subsequent synthetic
    // click on release must not commit a move or spend stamina.
    await view.evaluate(async p=>{
      const c=document.querySelector('#tactical-combat .tc-arena canvas');
      c.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',bubbles:true}));
      const pointer=type=>c.dispatchEvent(new PointerEvent(type,{
        pointerId:162,pointerType:'touch',isPrimary:true,
        clientX:p.x,clientY:p.y,bubbles:true,cancelable:true
      }));
      pointer('pointerdown');
      await new Promise(resolve=>setTimeout(resolve,570));
      pointer('pointerup');
      c.dispatchEvent(new MouseEvent('click',{
        clientX:p.x,clientY:p.y,bubbles:true,cancelable:true
      }));
    },target);
    assert.equal(await view.locator('.tc-arena canvas').getAttribute('data-hover-preview-cost'),String(moveCost));
    assert.equal((await read(view)).revision,snapshot.revision,
      'touch preview does not trigger an automatic battle action');
    assert.equal((await read(view)).actors[0].stamina,player.stamina);

    // The active skill preview must use the real two-tier weapon wheel,
    // not the hidden basic attack tab carried over for PvP compatibility.
    db.records.set(service.MANUALS+'/u1',{
      version:2,school:'sword',books:{'sword-wind':{exp:0}},equipped:[]
    });
    await service.updateLoadout(db,'u1',{index:0,weaponId:'sword-wind'});
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(()=>
      !!document.querySelector('#tactical-combat [data-weapon-choice="0"]'));
    await clickWheelSector(view.locator('[data-weapon-choice="0"]'));
    await clickWheelSector(view.locator('[data-wheel-choice="manual:wind-slash"]'));
    const attackSnapshot=await read(view);
    const attackPlayer=attackSnapshot.actors.find(a=>a.uid==='u1');
    const selectedSkill=Rules.manualSkillFor(attackPlayer,'wind-slash');
    const attackMode='manual:wind-slash';
    const attack=Rules.aimCells(attackSnapshot,attackPlayer,selectedSkill)[0]||
      (selectedSkill.range===0?{x:attackPlayer.x,y:attackPlayer.y}:null);
    assert.ok(attack,'the selected attack must have at least one aimable tile');
    const pointer=await position(attack);
    await view.evaluate(p=>{
      const c=document.querySelector('#tactical-combat .tc-arena canvas');
      c.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',bubbles:true}));
      c.dispatchEvent(new PointerEvent('pointermove',{
        pointerId:163,pointerType:'mouse',isPrimary:true,
        clientX:p.x,clientY:p.y,bubbles:true
      }));
    },pointer);
    const visual=require('../public/cultivation/tactical-target-visuals.js');
    const expectation=visual.derive(attackSnapshot,'u1',attackMode,attack,Rules);
    const diagnostic=await view.evaluate(()=>({
      cost:document.querySelector('.tc-arena canvas')?.dataset.hoverPreviewCost,
      valid:document.querySelector('.tc-arena canvas')?.dataset.hoverPreviewValid,
      targets:document.querySelector('.tc-arena canvas')?.dataset.hoverPreviewTargets,
      wheel:document.querySelector('[data-wheel-choice][aria-pressed="true"]')?.dataset.wheelChoice
    }));
    assert.equal(diagnostic.cost,String(expectation.cost),
      'active attack preview should use equipped skill: '+JSON.stringify({diagnostic,skill:selectedSkill.id,expected:expectation.cost}));
    assert.equal(diagnostic.targets,String(expectation.affected.length));
    await view.screenshot({path:path.join(output,'phase6-attack-focus-portrait.png')});
    await view.setViewportSize({width:844,height:390});await ratio(view);
    await view.screenshot({path:path.join(output,'phase6-attack-focus-landscape.png')});
    assert.equal((await read(view)).revision,attackSnapshot.revision,'visual previews cannot commit actions');
    assert.equal((await read(view)).actors[0].stamina,attackPlayer.stamina);
  }

  async function threatReadabilityChecks(view){
    const initial=await read(view),key=service.ROOMS+'/'+initial.id;
    const room=db.records.get(key),original=structuredClone(room);
    const hero=room.actors.find(a=>a.uid==='u1');
    const wolf=room.actors.find(a=>a.bot&&a.hp>0);
    assert.ok(hero&&wolf,'a living hero and an enemy are required');
    await view.setViewportSize({width:393,height:852});
    const near={x:hero.x,y:hero.y};
    wolf.intent={version:2,kind:'attack',origin:{x:wolf.x,y:wolf.y},
      target:near,cells:[near,near],text:'下次：鎖定攻擊'};
    room.revision++;
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(()=>document.querySelector('.tc-arena canvas')?.dataset.threatened==='true');
    const visible=await view.evaluate(()=>{
      const canvas=document.querySelector('.tc-arena canvas');
      const live=document.querySelector('[data-threat-a11y]');
      const src=window.QATacticalThreats;
      return {module:!!src,cells:Number(canvas.dataset.threatCells),
        description:canvas.getAttribute('aria-description'),alert:live?.textContent,
        alive:!!live,hidden:getComputedStyle(live).clipPath};
    });
    assert.equal(visible.module,true,'battlefield loads the threat projection module');
    assert.ok(visible.cells>=1,'a locked attack is visible on the current tile');
    assert.match(visible.description,/紅色斜紋框/);
    assert.match(visible.alert,/受到攻擊或場地危險預告/);
    assert.match(visible.hidden,/inset/,'accessible danger narration is not a new visual panel');
    // Inspect an actual rendered Canvas frame, not merely source order.
    // Dangerous border strokes must precede both actor sprites and HP labels.
    const paintOrder=await view.evaluate(async()=>{
      const canvas=document.querySelector('#tactical-combat .tc-arena canvas');
      const ctx=canvas.getContext('2d'),events=[];
      const stroke=ctx.stroke,drawImage=ctx.drawImage,strokeText=ctx.strokeText,clear=ctx.clearRect;
      ctx.clearRect=function(...args){events.length=0;return clear.apply(this,args);};
      ctx.stroke=function(...args){
        if(['#f5a28b','#ffc69b','#ffe0a1'].includes(String(this.strokeStyle).toLowerCase()))
          events.push('telegraph');
        return stroke.apply(this,args);
      };
      ctx.drawImage=function(img,...args){
        if(/creatures-atlas|player-(male|female)/.test(String(img?.src||'')))
          events.push('actor');
        return drawImage.apply(this,[img,...args]);
      };
      ctx.strokeText=function(text,...args){
        if(String(text).includes('/'))events.push('hp');
        return strokeText.apply(this,[text,...args]);
      };
      try{await new Promise(resolve=>setTimeout(resolve,210));return events.slice();}
      finally{ctx.stroke=stroke;ctx.drawImage=drawImage;ctx.strokeText=strokeText;ctx.clearRect=clear;}
    });
    const dangerPaint=paintOrder.indexOf('telegraph');
    assert.ok(dangerPaint>=0,'an actual attack warning outline is drawn');
    assert.ok(paintOrder.indexOf('hp')>dangerPaint,
      'attack range frames must be below player and beast health text');
    if(paintOrder.includes('actor'))assert.ok(paintOrder.indexOf('actor')>dangerPaint,
      'attack range frames must be below player and beast sprites');
    await view.screenshot({path:path.join(output,'phase5-danger-mobile.png')});
    await ratio(view);
    // An enemy displaced after locking its intent cannot attack from a stale origin.
    wolf.intent.origin={x:-4,y:-4};room.revision++;
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(()=>document.querySelector('.tc-arena canvas')?.dataset.threatened==='false');
    Object.assign(room,{actors:original.actors,objective:original.objective,
      revision:room.revision+1});
    await view.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
    await view.waitForFunction(expected=>
      document.querySelector('.tc-arena canvas')?.dataset.threatCells===String(expected),
      await view.evaluate(room=>QATacticalThreats.derive(room,'u1').cells.length,initial));
    assert.equal((await read(view)).actors[0].stamina,initial.actors[0].stamina,
      'warning visuals never submit actions or consume stamina');
    await view.setViewportSize({width:844,height:390});
    await ratio(view);
  }

  async function beastInspectorChecks(view){
    const initial=await read(view),living=initial.actors.filter(a=>a.bot&&a.hp>0),monster=living[0];
    assert.ok(monster,'first PvE stage has at least one living creature');
    await view.locator('[data-beast-toggle]').waitFor();
    assert.equal(await view.locator('[data-beast-count]').textContent(),String(living.length));
    await view.locator('[data-beast-toggle]').click();
    await view.locator('[data-beast-roster]').waitFor({state:'visible'});
    assert.equal(await view.locator('[data-beast-select]').count(),initial.actors.filter(a=>a.bot).length);
    await view.locator('[data-beast-select]').first().click();
    await view.locator('[data-beast-panel]').waitFor({state:'visible'});
    const beast=Rules.monsterProfile(monster.species);
    const panel=await view.locator('[data-beast-panel]').textContent();
    assert.ok(panel.includes(beast.attackText)&&panel.includes(beast.moveText)&&panel.includes(beast.tip),
      'battle information must come from existing monster rules');
    assert.equal(await view.locator('[data-beast-dismiss]').isVisible(),true,'inspection catches accidental map taps');
    await view.screenshot({path:path.join(output,'beast-inspector-mobile.png')});
    await ratio(view);
    // Keyboard focus must stay inside the open dialog, not wander to the
    // action wheels behind it. Closing returns to its original trigger.
    await view.locator('[data-beast-demo]').focus();
    await view.page.keyboard.press('Tab');
    assert.equal(await view.evaluate(()=>document.activeElement?.hasAttribute('data-beast-close')),true);
    await view.page.keyboard.press('Shift+Tab');
    assert.equal(await view.evaluate(()=>document.activeElement?.hasAttribute('data-beast-demo')),true);
    await view.page.keyboard.press('Escape');
    await view.locator('[data-beast-panel]').waitFor({state:'hidden'});
    assert.equal(await view.evaluate(()=>document.activeElement?.hasAttribute('data-beast-toggle')),true,
      'Escape restores the previous keyboard focus');
    assert.equal(await view.evaluate(()=>document.querySelector('.tc-main').inert),false);
    await view.locator('[data-beast-toggle]').click();
    await view.locator('[data-beast-select]').first().click();
    await view.locator('[data-beast-panel]').waitFor({state:'visible'});
    assert.equal(await view.locator('[data-beast-demo]').count(),1);
    await view.locator('[data-beast-demo]').click();
    await view.locator('[data-enemy-demo] canvas').waitFor();
    assert.equal(await view.evaluate(()=>document.querySelector('.tc-main').inert),true,
      'question and creature demo modals retain their keyboard isolation');
    assert.equal(await view.locator('.tc-encounter h2').textContent(),beast.name);
    await view.locator('[data-dismiss]').click();
    assert.equal(await view.evaluate(()=>document.querySelector('.tc-main').inert),false,
      'closing a modal restores battlefield controls');
    await view.locator('[data-beast-panel]').waitFor({state:'hidden'});
    assert.equal(await view.locator('[data-beast-toggle]').isVisible(),true);

    // A touch hold must open a panel without causing a combat command.
    await view.evaluate(async({x,y,width,height})=>{
      const canvas=document.querySelector('.tc-arena canvas'),r=canvas.getBoundingClientRect();
      const g=QATacticalCamera.geometry(QATacticalCamera.create(),r.width,r.height,{x:0,y:0,width,height});
      const clientX=r.left+g.ox+(x+.5)*g.cell,clientY=r.top+g.oy+(y+.5)*g.cell;
      const dispatch=type=>canvas.dispatchEvent(new PointerEvent(type,{
        pointerId:88,pointerType:'touch',isPrimary:true,clientX,clientY,bubbles:true,cancelable:true
      }));
      dispatch('pointerdown');await new Promise(resolve=>setTimeout(resolve,570));dispatch('pointerup');
      canvas.dispatchEvent(new MouseEvent('click',{clientX,clientY,bubbles:true,cancelable:true}));
    },{x:monster.x,y:monster.y,width:initial.width,height:initial.height});
    await view.locator('[data-beast-panel]').waitFor({state:'visible'});
    await view.locator('[data-beast-close]').last().click();
    const after=await read(view);
    assert.equal(after.revision,initial.revision,'inspection and demonstrations are read-only');
    assert.equal(after.actors[0].stamina,initial.actors[0].stamina,'inspection does not consume energy');
    assert.equal(await view.locator('.tc-quarter-action [data-end]').count(),1,
      'existing quarter-circle controls remain mounted');
  }

  async function rangePreviewChecks(view){
    const current=await read(view),key=service.ROOMS+'/'+current.id,saved=db.records.get(key);
    const room=Rules.create({id:current.id,mode:'pve',players:[{...saved.actors[0],core:'thunder',branch:'lightning'}]});
    room.pendingIntroductions={u1:[]};
    Object.assign(room.actors[0],{x:3,y:3,stamina:8,knowledgeScope:saved.actors[0].knowledgeScope});
    room.blocks=[{x:3,y:2}];room.actors=[room.actors[0],...[[4,3],[5,3],[4,4]].map(([x,y],i)=>Rules.actor({uid:'monster-'+i,name:'演武妖獸',bot:true,team:'monster',atk:100,maxHp:1000,species:i},{x,y,intent:{kind:'advance',cells:[],text:'下次：向你接近'}}))];
    room.revision=saved.revision+1;db.records.set(key,room);
    await view.setViewportSize({width:393,height:852});await view.locator('[data-sync]').click();
    await view.waitForFunction(()=>document.querySelector('[data-stamina] strong').textContent==='8'&&!document.querySelector('[data-end]').disabled);
    await view.locator('[data-action="move"]').click();
    const sample=(positions,duration)=>view.evaluate(({positions,duration})=>new Promise(resolve=>{
      const started=performance.now(),samples=[];
      function frame(now){const canvas=document.querySelector('#tactical-combat canvas'),r=canvas.getBoundingClientRect(),size=Math.min((r.width-20)/7,(r.height-24)/7),ox=Math.round((r.width-size*7)/2),oy=Math.round((r.height-size*7)/2),scale=canvas.width/r.width;
        samples.push(positions.map(p=>Array.from(canvas.getContext('2d').getImageData(Math.floor((ox+(p.x+.8)*size)*scale),Math.floor((oy+(p.y+.8)*size)*scale),1,1).data)));
        if(now-started>=duration)resolve(samples);else requestAnimationFrame(frame);
      }requestAnimationFrame(frame);
    }),{positions,duration});
    const pulse=await sample([{x:2,y:3}],1500),values=pulse.map(p=>p[0][0]);
    assert.ok(Math.max(...values)-Math.min(...values)>8,'reachable gray cells must visibly pulse');
    await view.page.emulateMedia({reducedMotion:'reduce'});
    const still=await sample([{x:2,y:3}],180);assert.deepEqual(still[0],still.at(-1),'reduced motion keeps a steady gray range');
    await view.screenshot({path:path.join(output,'range-move-mobile.png')});await ratio(view);
    await view.page.emulateMedia({reducedMotion:'no-preference'});
    const quiet=()=>view.evaluate(()=>new Promise(resolve=>{const before=window.__battleDraws;let frames=0;function frame(){if(++frames===8)resolve(window.__battleDraws-before);else requestAnimationFrame(frame);}requestAnimationFrame(frame);}));
    await view.locator('[data-quiz]').click();await view.locator('[data-choice]').first().waitFor();
    assert.equal(await quiet(),0,'question dialog pauses the battle animation');await view.locator('[data-dismiss]').click();
    assert.ok(await quiet()>0,'closing the question resumes the move preview');
    await view.locator('[data-close]').click();assert.equal(await quiet(),0,'closing the battle stops drawing');
    await view.locator('#entry').click();await view.locator('.tc-arena canvas').waitFor();await view.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    assert.ok(await quiet()>0,'resuming a closed battle rebuilds its interactive renderer');
    await view.locator('[data-action="attack"]').click();
    const colors=(await sample([{x:2,y:3},{x:1,y:3},{x:2,y:2},{x:0,y:3}],0))[0];
    assert.ok(colors[0][0]-colors[0][1]>25&&colors[1][0]-colors[1][1]>25,'both cells of a cardinal ray are red');
    assert.ok(colors[2][0]-colors[2][1]<25&&colors[3][0]-colors[3][1]<25,'diagonals and third cells are outside the normal attack range');
    assert.equal(await quiet(),0,'static attack ranges do not keep repainting');
    await cell(view,4,3);assert.match(await view.locator('[data-execute]').textContent(),/向右攻擊/);
    await view.screenshot({path:path.join(output,'range-attack-mobile.png')});await ratio(view);
    await view.locator('[data-execute]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    const hit=await read(view);assert.deepEqual(hit.actors.slice(1).map(a=>a.hp),[800,800,1000]);assert.equal(hit.actors[0].stamina,6);
    await view.locator('[data-action="skill"]').click();
    const diagonal=(await sample([{x:2,y:2}],0))[0][0];assert.ok(diagonal[0]-diagonal[1]>25,'area core uses its own diamond aiming range');
    await cell(view,4,3);await view.screenshot({path:path.join(output,'range-core-mobile.png')});await ratio(view);
    await view.locator('[data-execute]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    const cast=await read(view);assert.deepEqual(cast.actors.slice(1).map(a=>a.hp),[520,520,720]);assert.equal(cast.actors[0].stamina,2);
    saved.revision=cast.revision+1;db.records.set(key,saved);await view.locator('[data-sync]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    await view.locator('[data-action="move"]').click();await ratio(view);
  }
  async function animationChecks(view){
    const checkpoint=new Map([...db.records].map(([k,v])=>[k,structuredClone(v)]));
    const current=await read(view),key=service.ROOMS+'/'+current.id,saved=structuredClone(db.records.get(key));
    const room=Rules.create({id:current.id,mode:'pve',players:[{...saved.actors[0],core:'ocean',branch:'surge',maxHp:10000}]});
    room.pendingIntroductions={u1:[]};room.blocks=[];Object.assign(room.actors[0],{x:2,y:3,stamina:10,knowledgeScope:saved.actors[0].knowledgeScope});
    room.actors=[room.actors[0],...[[0,3,2],[8,4,2],[12,6,6],[3,6,0]].map(([species,x,y],i)=>Rules.actor({uid:'monster-'+i,name:Rules.monsterProfile(species).name,bot:true,team:'monster',species,atk:100,maxHp:2000},{x,y}))];
    Rules.prepareIntents(room);room.revision=saved.revision+1;db.records.set(key,room);
    await view.setViewportSize({width:393,height:852});await view.locator('[data-sync]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    // Simulate an authoritative per-room EXP ledger update. UI must show only
    // the same-room increment, remain click-through, and never replay on sync.
    room.manualExp={u1:{'sword-wind':35}};room.revision++;
    await view.locator('[data-sync]').click();
    await view.locator('[data-manual-xp-toast]').waitFor();
    await view.screenshot({path:path.join(output,'live-manual-exp-mobile.png')});
    assert.match(await view.locator('[data-manual-xp-toast]').textContent(),/\+35 經驗值/);
    assert.equal(await view.locator('[data-manual-xp-weapon="sword-wind"]').count(),1);
    assert.equal(await view.locator('.tc-manual-xp-entry,.tc-manual-xp-progress').count(),0);
    const xpAnchor=await view.locator('[data-manual-xp-weapon="sword-wind"]').evaluate(row=>{
      const host=row.closest('[data-manual-xp-host]'),frame=host.getBoundingClientRect();
      const station=document.querySelector('#tactical-combat [data-weapon-art-station="sword-wind"]');
      if(!station)return {fallback:row.classList.contains('is-unanchored')};
      const art=station.querySelector('.qa-wheel-weapon-art:not([hidden])');
      const rect=art?.getBoundingClientRect(),anchor=rect?.width&&rect?.height?rect:station.getBoundingClientRect();
      return {above:parseFloat(row.style.top)+frame.top<=anchor.top,center:parseFloat(row.style.left)+frame.left,expected:anchor.left+anchor.width/2,width:row.offsetWidth,frameLeft:frame.left,frameRight:frame.right};
    });
    if('fallback'in xpAnchor)assert.equal(xpAnchor.fallback,true);
    else{
      assert.equal(xpAnchor.above,true);
      const expected=Math.max(xpAnchor.frameLeft+xpAnchor.width/2+4,Math.min(xpAnchor.frameRight-xpAnchor.width/2-4,xpAnchor.expected));
      assert.ok(Math.abs(xpAnchor.center-expected)<2,'XP follows the earning weapon station');
    }
    assert.equal(await view.locator('[data-manual-xp-host]').evaluate(node=>getComputedStyle(node).pointerEvents),'none');
    await view.evaluate(()=>{window.__firstManualXpToast=document.querySelector('[data-manual-xp-toast]');});
    await view.locator('[data-sync]').click();
    assert.equal(await view.locator('[data-manual-xp-toast]').evaluate(node=>node===window.__firstManualXpToast),true,
      'repeating an identical server snapshot must not replay the XP cue');
    await view.locator('[data-manual-xp-toast]').waitFor({state:'detached',timeout:5000});
    // Restore the ledger to its old baseline before the actual combat checks.
    room.manualExp={u1:{}};room.revision++;
    await view.locator('[data-sync]').click();
    assert.equal(await view.locator('[data-manual-xp-toast]').count(),0);
    await view.evaluate(()=>{
      window.__animationHistory=[];const canvas=document.querySelector('#tactical-combat canvas');
      window.__animationObserver=new MutationObserver(()=>{const kind=canvas.dataset.animation;if(kind)window.__animationHistory.push({kind,locked:document.querySelector('[data-end]').disabled,result:!!document.querySelector('[data-next-stage]')});});
      window.__animationObserver.observe(canvas,{attributes:true,attributeFilter:['data-animation']});
    });
    const reset=()=>view.evaluate(()=>{window.__animationHistory=[];});
    const idle=()=>view.waitForFunction(()=>document.querySelector('#tactical-combat canvas').getAttribute('aria-busy')==='false'&&!document.querySelector('[data-end]').disabled);
    const beat=()=>view.evaluate(()=>new Promise(resolve=>{let frames=0;function next(){if(++frames===8)resolve();else requestAnimationFrame(next);}requestAnimationFrame(next);}));
    await view.locator('[data-action="move"]').click();await cell(view,2,2);await view.locator('[data-execute]').click();
    await view.locator('canvas[data-animation="move"]').waitFor();assert.equal(await view.locator('[data-end]').isDisabled(),true);
    await beat();await view.screenshot({path:path.join(output,'animation-move-mobile.png')});await idle();
    assert.equal((await read(view)).actors[0].stamina,9);await reset();
    await view.locator('[data-action="attack"]').click();await cell(view,3,2);await view.locator('[data-execute]').click();
    await view.locator('canvas[data-animation="cast"]').waitFor();await beat();await view.screenshot({path:path.join(output,'animation-attack-mobile.png')});
    await view.locator('canvas[data-animation="damage"]').waitFor();await beat();await view.screenshot({path:path.join(output,'animation-damage-mobile.png')});await idle();
    const attackHistory=await view.evaluate(()=>window.__animationHistory);assert.ok(attackHistory.some(e=>e.kind==='cast'));assert.ok(attackHistory.some(e=>e.kind==='damage'));assert.ok(attackHistory.every(e=>e.locked&&!e.result));
    await reset();await view.locator('[data-action="skill"]').click();await cell(view,3,2);await view.locator('[data-execute]').click();
    await view.locator('canvas[data-animation="cast"]').waitFor();await beat();await view.screenshot({path:path.join(output,'animation-core-mobile.png')});await idle();
    const coreHistory=await view.evaluate(()=>window.__animationHistory);assert.ok(coreHistory.some(e=>e.kind==='move'),'ocean push is visible after its hit');
    await reset();await view.locator('[data-end]').click();await idle();
    const monsters=await view.evaluate(()=>window.__animationHistory);assert.ok(monsters.filter(e=>e.kind==='move').length>=2,'a multi-monster turn shows individual movement');assert.ok(monsters.filter(e=>e.kind==='turn').length>=2);
    // Guard, answer recovery and focus/visibility changes use the same real UI.
    await view.locator('[data-guard]').click();await view.locator('canvas[data-animation="guard"]').waitFor();
    await view.locator('[data-leave]').click();await view.locator('[data-dismiss]').waitFor();
    const pausedDraws=await view.evaluate(()=>new Promise(resolve=>{const before=window.__battleDraws;let frames=0;function next(){if(++frames===8)resolve(window.__battleDraws-before);else requestAnimationFrame(next);}requestAnimationFrame(next);}));
    assert.equal(pausedDraws,0,'opening the leave dialog freezes the active action without skipping it');
    await view.locator('[data-dismiss]').click();await view.locator('canvas[data-animation="guard"]').waitFor();await beat();await view.screenshot({path:path.join(output,'animation-guard-mobile.png')});await idle();
    await correct(view);assert.equal((await read(view)).actors[0].stamina,7);
    await reset();await view.locator('[data-sync]').click();await idle();assert.deepEqual(await view.evaluate(()=>window.__animationHistory),[],'same snapshot cannot replay an action');
    await view.page.emulateMedia({reducedMotion:'reduce'});await reset();
    await view.locator('[data-guard]').click();await idle();assert.deepEqual(await view.evaluate(()=>window.__animationHistory),[],'reduced motion applies the final state immediately');
    await view.page.emulateMedia({reducedMotion:'no-preference'});
    // A lethal strike must finish its impact/fade before opening the result.
    // Seed an owned book and a server-side EXP ledger; clients must never
    // create or award the EXP as a result of the victory animation.
    const manuals=require('../public/cultivation/manual-rules.js');
    db.records.set(service.MANUALS+'/u1',manuals.normalize({
      school:'sword',books:{'sword-wind':{exp:0}},starterClaimed:true,
      loadouts:[],equipped:[]
    }));
    const lethal=db.records.get(key);
    lethal.manualExp={u1:{'sword-wind':70}};lethal.actors[0].attacks=0;lethal.actors[0].stamina=10;
    lethal.actors=lethal.actors.slice(0,2);Object.assign(lethal.actors[1],{x:lethal.actors[0].x+1,y:lethal.actors[0].y,hp:1});lethal.revision++;
    await view.locator('[data-sync]').click();await idle();await reset();
    await view.locator('[data-action="attack"]').click();await cell(view,lethal.actors[1].x,lethal.actors[1].y);await view.locator('[data-execute]').click();
    await view.locator('canvas[data-animation="damage"]').waitFor();assert.equal(await view.locator('[data-next-stage]').count(),0);
    await view.locator('canvas[data-animation="finish"]').waitFor();await beat();await view.screenshot({path:path.join(output,'animation-victory-mobile.png')});
    await view.locator('[data-next-stage]').waitFor();assert.equal(await view.locator('.tc-arena canvas').getAttribute('aria-busy'),'false');
    // Server commits the exact amount before the client displays a recap.
    const awarded=await service.manualsState(db,'u1');
    assert.equal(awarded.library.find(book=>book.id==='sword-wind').totalExp,70);
    const disclosure=view.locator('.tc-manual-recap-fold');
    const weaponRecap=disclosure.locator('[data-manual-recap-book="sword-wind"]');
    await disclosure.locator('summary').waitFor();
    assert.match(await view.locator('.tc-manual-recap-total').textContent(),/\+70/);
    assert.equal(await disclosure.evaluate(el=>el.open),false);
    assert.equal(await weaponRecap.isVisible(),false);
    assert.equal(await disclosure.locator('.tc-manual-recap-goal').isVisible(),false);
    const compactHeight=await disclosure.evaluate(el=>el.getBoundingClientRect().height);
    assert(compactHeight<84,'collapsed weapon recap height: '+compactHeight);
    await disclosure.locator('summary').click();
    await weaponRecap.locator('.tc-manual-recap-progress-meta').waitFor();
    assert.match(await weaponRecap.locator('.tc-manual-recap-level').textContent(),/Lv\. 2/);
    assert.equal(await disclosure.locator('.tc-manual-recap-goal').isVisible(),true);
    assert.match(await disclosure.locator('.tc-manual-recap-goal').textContent(),/下一招.*突進橫斬/);
    await disclosure.locator('summary').click();
    const mobileExpRecap=await view.locator('[data-manual-recap]').evaluate(node=>({scroll:node.scrollWidth,client:node.clientWidth}));
    assert(mobileExpRecap.scroll<=mobileExpRecap.client+2,
      'battle EXP recap must fit portrait: '+JSON.stringify(mobileExpRecap));
    await view.evaluate(()=>window.__animationObserver.disconnect());
    saved.revision=(await read(view)).revision+1;db.records.clear();for(const [k,v]of checkpoint)db.records.set(k,v);db.records.set(key,saved);
    await view.locator('[data-exit]').click();await view.locator('#entry').click();await view.locator('#startup-cloud-curtain').waitFor({state:'detached'});await idle();
  }
  async function animationRenderingCoverage(view){
    const result=await view.evaluate(async()=>{
      const {TacticalRenderer}=await import('/cultivation/tactical-renderer.js'),R=window.QATactical,A=window.QATacticalAnimation;
      const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;left:0;top:0;width:300px;height:300px;z-index:30000';document.body.append(canvas);
      const renderer=new TacticalRenderer(canvas,()=>{}),checks=[];
      const fixture=(core='thunder',branch='lightning')=>{
        const s=R.create({id:'render-coverage',players:[{uid:'u1',name:'修士',core,branch,maxHp:10000}],now:2000000000000});
        s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,hp:5000,stamina:10});Object.assign(s.actors[1],{x:3,y:3,hp:2000,maxHp:2000});return s;
      };
      const render=(before,next)=>{
        renderer.update(before,'u1','attack',null);renderer.state=next;
        for(const scene of A.plan(before,next,'u1')){
          const hashes=[];renderer.queue=[];
          for(const progress of [.2,.6]){
            renderer.scene={...scene,started:performance.now()-scene.duration*progress};renderer.draw();
            const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
            let hash=2166136261;for(let i=0;i<pixels.length;i+=4)hash=Math.imul(hash^pixels[i]^pixels[i+1]<<8^pixels[i+2]<<16,16777619);
            hashes.push(hash);
          }checks.push({kind:scene.kind,style:scene.style,changed:hashes[0]!==hashes[1]});
        }
      };
      try{
        for(const [core,c]of Object.entries(R.CORES))for(const branch of c.branches){
          const s=fixture(core,branch.id),sk=branch.skill,p=sk.range===0?s.actors[0]:sk.kind==='blink'?{x:2,y:3}:{x:3,y:3};
          const next=R.apply(s,'u1',{type:'skill',x:p.x,y:p.y},2000000000000);render(s,next);
          if(sk.kind==='meteor'){next.actors[1].intent={kind:'wait',cells:[]};render(next,R.apply(next,'u1',{type:'end'},2000000000000));}
        }
        for(const profile of R.MONSTERS){
          const s=fixture();s.width=11;s.height=11;Object.assign(s.actors[0],{x:5,y:5});const m=s.actors[1];m.species=profile.species;
          const spots=Array.from({length:121},(_,i)=>({x:i%11,y:Math.floor(i/11)}));
          const origin=spots.find(p=>R.key(p)!==R.key(s.actors[0])&&R.dist(p,s.actors[0])>=(profile.move.minDistance||0)&&R.monsterCells(s,{...m,...p},s.actors[0]).some(c=>R.key(c)===R.key(s.actors[0])));
          Object.assign(m,origin);R.prepareIntents(s);render(s,R.apply(s,'u1',{type:'end'},2000000000000));
          Object.assign(m,{x:0,y:0,intent:{kind:'advance',cells:[]}});Object.assign(s.actors[0],{x:9,y:9});render(s,R.apply(s,'u1',{type:'end'},2000000000000));
        }
        const s=fixture();render(s,R.answer(s,'u1',true));render(s,R.apply(s,'u1',{type:'guard'}));
        return checks;
      }finally{renderer.destroy();canvas.remove();}
    });
    assert.ok(result.length>150,'render every core, monster attack and monster movement through the real canvas');
    assert.ok(result.every(r=>r.changed),'different action phases must produce visibly different pixels');
  }
  async function weaponBattleChecks(view){
    const current=await read(view),key=service.ROOMS+'/'+current.id,saved=structuredClone(db.records.get(key));
    const fixtures=[
      {type:'sword',label:'劍',points:[[7,5],[9,7],[6,5],[10,6]],damage:[200,200,0,0],aim:[7,6],cells:9,cost:2},
      {type:'spear',label:'槍',points:[[7,6],[8,6],[9,6],[10,6],[11,6]],damage:[180,180,180,180,0],aim:[7,6],cells:4,cost:2},
      {type:'saber',label:'刀',points:[[7,4],[8,8],[9,6]],damage:[230,230,0],aim:[7,6],cells:10,cost:3},
      {type:'hammer',label:'錘',points:[[5,5],[6,5],[7,5],[5,6],[7,6],[5,7],[6,7],[7,7],[8,6]],damage:[300,300,300,300,300,300,300,300,0],cells:8,cost:3},
      {type:'bow',label:'弓',points:[[11,11],[7,6]],damage:[170,0],aim:[11,11],cost:2}
    ];
    await view.setViewportSize({width:393,height:852});
    for(const fixture of fixtures){
      const previous=await read(view),room=Rules.create({id:current.id,mode:'pve',players:[{...saved.actors[0],weapon:{type:fixture.type,realm:1},atk:200}],trial:saved.trial});
      room.width=room.height=13;room.blocks=[];room.ground=Array(169).fill(0);room.pendingIntroductions={u1:[]};
      Object.assign(room.actors[0],{x:6,y:6,stamina:10});
      room.actors=[room.actors[0],...fixture.points.map(([x,y],i)=>Rules.actor({uid:'weapon-target-'+i,name:'演武妖獸',bot:true,team:'monster',species:0,atk:100,maxHp:2000},{x,y,intent:{kind:'wait',cells:[],text:'演武中'}}))];
      room.revision=previous.revision+1;db.records.set(key,room);
      await view.locator('[data-sync]').click();await view.waitForFunction(()=>document.querySelector('[data-stamina] strong').textContent==='10'&&!document.querySelector('[data-end]').disabled);
      assert.match(await view.locator('.tc-actor.is-self').textContent(),/築基境/);
      assert.equal(await view.locator('[data-action="attack"]').textContent(),fixture.label+' · '+fixture.cost);
      await view.locator('[data-action="attack"]').click();
      if(fixture.aim)await cell(view,...fixture.aim);
      if(fixture.cells)assert.match(await view.locator('[data-selection]').textContent(),new RegExp(fixture.cells+' 格'));
      else assert.match(await view.locator('[data-skill]').textContent(),/方形五格/);
      assert.equal(await view.locator('[data-execute]').isEnabled(),true);
      await view.screenshot({path:path.join(output,'weapon-range-'+fixture.type+'-mobile.png')});await ratio(view);
      await view.locator('[data-execute]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
      const hit=await read(view);assert.deepEqual(hit.actors.slice(1).map(a=>2000-a.hp),fixture.damage,fixture.type+' applies the previewed footprint');
      assert.equal(hit.actors[0].stamina,10-fixture.cost);assert.equal(hit.actors[0].attacks,1);assert.equal(hit.actors[0].hp,room.actors[0].hp);
    }
    saved.revision=(await read(view)).revision+1;db.records.set(key,saved);await view.locator('[data-sync]').click();await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    await view.locator('[data-action="move"]').click();
  }
  async function captureTrialGeometry(viewport,armed){
    const checkpoint=structuredClone([...db.records]);let v;
    try{
      if(armed)db.records.set('tacticalManuals/u3',{weaponIds:['sword-wind',null],books:{'sword-wind':{exp:0,refinement:0}}});
      else db.records.delete('tacticalManuals/u3');
      v=await make('u3',viewport);
      await v.locator('#entry').click();
      await v.locator('#tactical-combat[data-battle-shell-mode="trial"] .qa-action-stations').waitFor();
      await v.waitForFunction(()=>['tactical-quarter-style','tactical-quarter-weapons-style','qa-battle-shell-style'].every(id=>document.getElementById(id)?.sheet));
      return await v.evaluate(()=>{
        const r=document.querySelector('#tactical-combat'),box=s=>{const a=r.querySelector(s).getBoundingClientRect();return {x:a.x,y:a.y,w:a.width,h:a.height,right:a.right,bottom:a.bottom};};
        return {energy:box('.tc-quarter-energy'),action:box('.tc-quarter-action'),end:box('[data-end]'),quiz:box('[data-quiz]')};
      });
    }finally{
      if(v)await v.page.context().close();
      db.records.clear();for(const [k,value]of checkpoint)db.records.set(k,value);
    }
  }
  async function modeEntryChecks(){
    const checkpoint=structuredClone([...db.records]),views=[];
    try{
      for(const viewport of [{width:393,height:852},{width:1280,height:720},{width:768,height:1024}]){
        db.records.clear();for(const [k,v]of structuredClone(checkpoint))db.records.set(k,v);
        const trial=await service.start(db,'u3',{mode:'pve'});
        delete db.records.get(service.PLAYERS+'/u3').roomIds;
        const original=structuredClone(db.records.get(service.ROOMS+'/'+trial.id));
        const view=await make('u3',viewport);views.push(view);
        await view.locator('#duel-entry').click();await view.locator('[data-start]:enabled').waitFor();
        assert.equal(await view.locator('[data-title]').textContent(),'鬥法論道');
        assert.equal(await view.locator('.tc-arena canvas,.tc-encounter,[data-resume]').count(),0);
        assert.equal(await read(view),null,'duel entry never restores a legacy trial');
        await view.locator('[data-start]').click();await view.locator('.tc-waiting').waitFor();
        const waiting=await read(view);assert.equal(waiting.mode,'pvp');assert.equal(waiting.status,'waiting');
        assert.deepEqual(db.records.get(service.ROOMS+'/'+trial.id),original);
        await view.screenshot({path:path.join(output,'duel-entry-'+viewport.width+'.png')});
        await view.locator('[data-close]').click();await view.locator('#entry').click();
        await view.locator('#startup-cloud-curtain').waitFor({state:'detached'});await view.locator('.tc-encounter').waitFor();
        assert.equal((await read(view)).id,trial.id);await acknowledgeIntros(view);await ratio(view);
        await view.locator('[data-quiz]').click();await view.locator('[data-choice]').first().waitFor();
        const question=(await read(view)).question.id;
        // Switching while a sheet is open must clear the previous mode's modal.
        await view.evaluate(()=>window.startBattleMatchmaking());await view.locator('.tc-waiting').waitFor();
        assert.equal(await view.locator('[data-modal]').isHidden(),true);
        assert.equal((await read(view)).id,waiting.id);
        const guestTrial=await service.start(db,'u2',{mode:'pve'}),guest=await make('u2',viewport);views.push(guest);
        await guest.locator('#duel-entry').click();await guest.locator('[data-code]').fill(waiting.id.replace('arena-',''));
        await guest.locator('[data-join]').click();await guest.locator('.tc-arena canvas').waitFor();
        await view.locator('.tc-arena canvas').waitFor({timeout:15000});
        for(const player of [view,guest]){
          const duel=await read(player);assert.equal(duel.id,waiting.id);assert.equal(duel.mode,'pvp');
          assert.equal(duel.actors.length,2);assert.ok(duel.actors.every(a=>!a.bot));
          assert.equal(await player.locator('[data-title]').textContent(),'鬥法論道');await ratio(player);
        }
        await view.reload();await view.locator('#duel-entry').click();await view.locator('.tc-arena canvas').waitFor();
        assert.equal((await read(view)).id,waiting.id,'reload restores the duel, even with a saved trial');
        await view.evaluate(()=>window.openTacticalCombat('pve'));await view.locator('#startup-cloud-curtain').waitFor({state:'detached'});
        assert.equal((await read(view)).id,trial.id);assert.equal((await read(view)).question.id,question);
        assert.equal(await view.locator('[data-title]').textContent(),'問道試煉');await ratio(view);
        await guest.evaluate(()=>window.openTacticalCombat('pve'));await guest.locator('#startup-cloud-curtain').waitFor({state:'detached'});
        assert.equal((await read(guest)).id,guestTrial.id);
        await view.page.context().close();await guest.page.context().close();
      }
      console.log('Mode navigation browser checks passed: mobile, desktop and tablet; legacy trial to duel hub, matchmaking, room-code join with both trials unfinished, modal cleanup, refresh/resume and preserved trial questions.');
    }finally{
      for(const view of views)await view.page.context().close();
      db.records.clear();for(const [k,v]of checkpoint)db.records.set(k,v);
    }
  }
  async function sharedPvpChecks(){
    const a=await make('u1',{width:393,height:852}),b=await make('u2',{width:1280,height:720});
    try{
      await a.locator('#duel-entry').click();await a.locator('[data-start]:enabled').click();
      await a.locator('.tc-waiting').waitFor();const waiting=await read(a);
      await b.locator('#duel-entry').click();await b.locator('[data-code]').fill(waiting.id.replace('arena-',''));
      await b.locator('[data-join]').click();
      await a.locator('.qa-action-stations').waitFor();await b.locator('.qa-action-stations').waitFor();
      for(const player of [a,b]){
        assert.equal(await player.locator('#tactical-combat').getAttribute('data-battle-shell-mode'),'pvp');
        assert.equal(await player.locator('.qa-resource-orb').count(),1);
        assert.equal(await player.locator('.qa-action-stations .tc-rw-slider').count(),0);
        assert.equal(await player.locator('.qa-pvp-dock [data-execute]').count(),1);
        assert.equal(await player.locator('.qa-pvp-dock [data-guard]').count(),1);
        await player.locator('[data-choice]').first().waitFor();
      }
      await completeRound(a);await a.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
      assert.equal((await read(a)).turnUid,'u1');
      for(const [width,height] of [[320,568],[844,390],[768,1024],[1280,720]]){
        await a.setViewportSize({width,height});
        const check=await a.evaluate(()=>{
          const root=document.querySelector('#tactical-combat'),dock=root.querySelector('.qa-pvp-dock');
          const items=[dock,...dock.querySelectorAll(':scope>button'),...root.querySelectorAll('.qa-action-stations button'),root.querySelector('[data-end]')];
          return items.every(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;})&&
            root.querySelector('canvas').dataset.battleBackground&&root.dataset.battleTarget==='confirm';
        });
        assert(check,'PvP shared HUD bounds '+width+'x'+height);
        await a.screenshot({path:path.join(output,'shared-pvp-'+width+'x'+height+'.png')});
      }
      await clickWheelSector(a.locator('.qa-action-stations [data-wheel-action="move-menu"]'));
      const before=await read(a),hero=before.actors.find(n=>n.uid==='u1');
      const target=Rules.moveCells(before,hero).find(p=>p.x!==hero.x||p.y!==hero.y);
      assert(target,'PvP fixture needs a reachable cell');
      await cell(a,target.x,target.y);
      assert.equal((await read(a)).revision,before.revision,'aim alone must not execute in PvP');
      assert(await a.locator('[data-execute]').isEnabled(),'valid PvP target can be confirmed');
      assert(await a.locator('[data-guard]').isVisible());
      loseMoveResponse=false;await a.locator('[data-execute]').click();
      await a.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
      const after=await read(a);assert.equal(after.actors.find(n=>n.uid==='u1').x,target.x);assert.equal(after.actors.find(n=>n.uid==='u1').y,target.y);
      await a.locator('[data-end]').click();assert.equal((await read(a)).phase,'waiting-answer');
      await completeRound(b);await b.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
      assert.equal((await read(b)).turnUid,'u2');assert.equal((await read(b)).actors.find(n=>n.uid==='u2').stamina,10);
      console.log('Shared PvP four viewport, paired quiz and confirmation verified',engine);
    }finally{await a.page.context().close();await b.page.context().close();}
  }
  try{
    // Validate the restored story-enabled entry and legacy room migration in both browsers.
    if(process.env.TACTICAL_SHEN_ONLY||process.env.TACTICAL_MOYUAN_ONLY){
      const floor=process.env.TACTICAL_SHEN_ONLY?5:4,now=Date.now(),seed='0123456789abcdef0123456789abcdef';
      db.records.set(service.PLAYERS+'/u1',{trial:{version:1,seed,stage:floor,best:floor-1}});
      let old=null;
      if(floor===4){
        old=await service.start(db,'u1',{mode:'pve',trialFloor:floor},now);
        const raw=db.records.get(service.ROOMS+'/'+old.id);
        raw.moyuanPending=true;raw.moyuanFirstRound=true;
      }
      const view=await make('u1',{width:393,height:852});
      try{
        await view.page.emulateMedia({reducedMotion:'reduce'});
        await view.evaluate(()=>{
          // The isolated combat harness lacks the real app shell; use the same
          // in-page host contract as index.html, without a dialog or backdrop.
          const page=document.createElement('section');page.id='page-gameplay';page.className='page-section active-page';
          page.innerHTML='<div class="gameplay-shell"><div class="gameplay-entries"><button id="gameplay-trial-entry" type="button">問道塔</button></div></div>';
          document.body.append(page);void window.openTowerMenu();
        });
        const menu=view.locator('#qy-tower-menu');
        await menu.waitFor({state:'visible'});
        assert.equal(await menu.evaluate(n=>n.tagName==='SECTION'&&n.parentElement.matches('#page-gameplay .gameplay-shell')&&!n.closest('dialog')),true);
        assert.equal(await menu.locator('.qyt-world').count(),1);
        assert.equal(await menu.locator('.qyt-jump').getAttribute('open'),null);
        await view.waitForFunction(n=>document.querySelector('#qy-tower-menu [data-floor]')?.textContent==='第 '+n+' 層'&&!document.querySelector('#qy-tower-menu [data-enter]')?.disabled,floor);
        assert.match(await menu.locator('[data-best]').textContent(),new RegExp('第 '+(floor-1)+' 層'));
        await menu.locator('[data-next]').click();
        await view.waitForFunction(()=>document.querySelector('#qy-tower-menu [data-enter]').disabled);
        assert.equal(await menu.locator('[data-lock]').textContent(),'未解鎖');
        await menu.locator('[data-current]').click();
        await view.waitForFunction(()=>!document.querySelector('#qy-tower-menu [data-enter]').disabled);
        await menu.locator('[data-enter]').click();
        await view.locator('#tactical-combat canvas').first().waitFor({state:'visible',timeout:30000});
        const pointer=db.records.get(service.PLAYERS+'/u1'),room=db.records.get(service.ROOMS+'/'+pointer.roomIds.pve);
        assert.equal(room.trial.stage,floor);
        assert.notEqual(room.moyuanPending,true);
        assert.equal(!!room.objective?.stage5Rescue,floor===5);
        assert.equal(!!room.moyuanFirstRound,floor===4);
        assert.equal(room.storyRestoredV1,true);
        assert.equal(await view.locator('#story-modal').count(),0);
        if(old){assert.notEqual(room.id,old.id);assert.equal(db.records.get(service.ROOMS+'/'+old.id).finishReason,'story-retired');}
        if(floor===5)assert.equal(room.objective.type,'boss');
        assert.equal(pointer.trial.best,floor-1);
        assert.deepEqual(errors,[]);
        console.log('Tower floor selection, lock, restored story eligibility and legacy migration verified',engine,floor);
      }finally{await view.page.context().close();}
    }
    if(process.env.TACTICAL_SHEN_ONLY){
      const now=Date.now(),seed='0123456789abcdef0123456789abcdef';
      db.records.set(service.PLAYERS+'/u1',{trial:{version:1,seed,stage:5,best:4}});
      const original=await service.start(db,'u1',{mode:'pve',trialStoryVersion:1},now);
      const raw=db.records.get(service.ROOMS+'/'+original.id);
      raw.blocks=[];raw.pendingIntroductions={};
      Object.assign(raw.actors[0],{x:2,y:3,stamina:10,answered:1,correct:1});
      Object.assign(raw.actors[1],{x:4,y:3,hp:1});
      const escaped=await service.command(db,'u1',{roomId:original.id,revision:raw.revision,requestId:'shen-browser-attack',type:'attack',x:4,y:3},now);
      assert.equal(escaped.objective.type,'escape');assert.equal(escaped.status,'active');
      const source=db.records.get(service.ROOMS+'/'+original.id),h=source.actors[0],boss=source.actors.find(a=>a.boss);
      Object.assign(h,{hp:h.maxHp,shield:0,guard:0,counter:0});
      assert.ok(boss.atk>=Math.ceil(h.maxHp*.95));
      Object.assign(boss,{intent:{version:2,kind:'boss-attack',cells:[{x:h.x,y:h.y}],origin:{x:boss.x,y:boss.y},target:{x:h.x,y:h.y},power:1}});
      const pointer=db.records.get(service.PLAYERS+'/u1');pointer.bestiary={version:1,seen:[...new Set(source.actors.filter(a=>a.bot).map(a=>a.species))]};source.pendingIntroductions={};
      const view=await make('u1',{width:393,height:852});await view.page.emulateMedia({reducedMotion:'reduce'});
      await view.evaluate(()=>{
        const observe=()=>{const c=document.querySelector('#tactical-combat .tc-arena>canvas');if(c&&!window.__firstTrialCanvas)window.__firstTrialCanvas=c;};
        new MutationObserver(observe).observe(document.body,{childList:true,subtree:true});observe();
      });
      const nextLine=async()=>{
        await view.waitForFunction(()=>{const b=document.querySelector('#story-modal .story-next');return b&&!b.disabled&&!b.closest('[hidden]');},undefined,{timeout:30000});
        await view.locator('#story-modal .story-next').click();
      };
      const verifyBoard=async()=>{
        const v=await view.evaluate(()=>{
          const root=document.getElementById('tactical-combat'),board=root.querySelector('.tc-arena>canvas'),fx=root.querySelector('.tc-shen-fx');
          return {same:board===window.__firstTrialCanvas,visible:!root.hidden&&board.getBoundingClientRect().width>0,frames:document.querySelectorAll('iframe[src*="simulator"],iframe[src*="trial-shen"]').length,wheel:!!root.querySelector('.tc-quarter-action'),energy:!!root.querySelector('.tc-quarter-energy'),background:getComputedStyle(fx).backgroundColor,pointer:getComputedStyle(fx).pointerEvents};
        });
        assert.deepEqual(v,{same:true,visible:true,frames:0,wheel:true,energy:true,background:'rgba(0, 0, 0, 0)',pointer:'none'});
      };
      await view.locator('#entry').click();
      await view.locator('#tactical-combat.tc-shen-active').waitFor({timeout:30000});
      await verifyBoard();await nextLine();await nextLine();
      await view.waitForFunction(()=>!document.querySelector('#story-modal')&&!document.querySelector('[data-end]').disabled,undefined,{timeout:30000});
      assert.equal(db.records.get(service.ROOMS+'/'+source.id).status,'active');
      await view.evaluate(()=>document.querySelector('[data-end]').click());
      await view.locator('#tactical-combat.tc-shen-active').waitFor({timeout:30000});
      await verifyBoard();
      const rescued=db.records.get(service.ROOMS+'/'+source.id);assert.equal(rescued.objective.rescueReady,true);assert.ok(rescued.actors[0].hp>=1&&rescued.actors[0].hp<=Math.max(1,Math.floor(h.maxHp*.1)));
      await view.waitForFunction(()=>document.querySelector('#story-modal .story-text')?.textContent.includes('大師姐'),undefined,{timeout:30000});
      await verifyBoard();
      // Two arrival lines, twelve aftermath lines and seven departure lines.
      for(let i=0;i<21;i++)await nextLine();
      await view.waitForFunction(()=>!document.querySelector('#story-modal')&&!document.querySelector('.tc-shen-fx')&&!document.querySelector('#tactical-combat').classList.contains('tc-shen-active')&&!document.querySelector('[data-modal]').hidden,undefined,{timeout:30000});
      assert.equal(db.records.get(service.ROOMS+'/'+source.id).status,'finished');
      assert.equal(db.records.get(service.PLAYERS+'/u1').trial.stage,6);
      assert.deepEqual(errors,[]);
      console.log('Native Shen opening, arrival, formation, dialogue and settlement verified',engine);
      return;
    }
    if(process.env.TACTICAL_MOYUAN_ONLY){
      const now=Date.now(),seed='0123456789abcdef0123456789abcdef';
      db.records.set(service.PLAYERS+'/u1',{trial:{version:1,seed,stage:4,best:3}});
      const original=await service.start(db,'u1',{mode:'pve',trialStoryVersion:1},now);
      const source=db.records.get(service.ROOMS+'/'+original.id);
      Object.assign(source.actors[0],{answered:1,correct:1,stamina:0,x:3,y:3,hp:10000,maxHp:10000});
      source.blocks=[];source.pendingIntroductions={};
      const pointer=db.records.get(service.PLAYERS+'/u1');
      pointer.bestiary={version:1,seen:[...new Set(source.actors.filter(a=>a.bot).map(a=>a.species))]};
      assert.equal(source.moyuanPending,undefined);
      assert.ok(source.actors.some(a=>a.bot&&a.hp>0));
      const gold=db.records.get('users/u1').stats.gold;
      const view=await make('u1',{width:393,height:852});
      await view.page.emulateMedia({reducedMotion:'reduce'});
      await view.evaluate(()=>{
        const observe=()=>{const c=document.querySelector('#tactical-combat .tc-arena canvas:not(.tc-moyuan-fx)');if(c&&!window.__firstTrialCanvas)window.__firstTrialCanvas=c;};
        new MutationObserver(observe).observe(document.body,{childList:true,subtree:true});observe();
      });
      await view.locator('#entry').click();
      await view.waitForFunction(()=>document.querySelector('[data-turn]')?.textContent.includes('第 1 回合')&&document.querySelector('[data-end]')&&!document.querySelector('[data-end]').disabled,undefined,{timeout:30000});
      assert.equal(await view.locator('#tactical-combat.tc-moyuan-active').count(),0);
      assert.equal(await view.locator('#story-modal').count(),0);
      assert.equal(await view.locator('[data-turn]').textContent(),'第 1 回合 · 你的行動');
      await view.evaluate(()=>document.querySelector('[data-end]').click());
      await view.waitForFunction(()=>document.querySelector('[data-turn]')?.textContent.includes('第 2 回合')&&!document.querySelector('[data-end]').disabled,undefined,{timeout:30000});
      assert.equal(await view.locator('#tactical-combat.tc-moyuan-active').count(),0);
      assert.notEqual(db.records.get(service.ROOMS+'/'+source.id).moyuanPending,true);
      await view.evaluate(()=>document.querySelector('[data-end]').click());
      await view.locator('#tactical-combat.tc-moyuan-active').waitFor({timeout:30000});
      assert.doesNotMatch(await view.locator('[data-turn]').textContent(),/墨淵|突襲|劇情|異動/);
      for(let i=0;i<3;i++){
        await view.waitForFunction(()=>{const b=document.querySelector('#story-modal .story-next');return b&&!b.disabled&&!b.closest('[hidden]');},undefined,{timeout:30000});
        await view.locator('#story-modal .story-next').click();
      }
      await view.waitForFunction(()=>document.querySelector('[data-turn]')?.textContent.includes('第 2 回合')&&!document.querySelector('[data-quiz]').disabled,undefined,{timeout:30000});
      const layout=await view.evaluate(()=>{
        const board=document.querySelector('#tactical-combat .tc-arena canvas:not(.tc-moyuan-fx)'),fx=document.querySelector('.tc-moyuan-fx'),a=board.getBoundingClientRect(),b=fx.getBoundingClientRect();
        const style=getComputedStyle(fx),ctx=board.getContext('2d'),pixel=ctx.getImageData(Math.floor(board.width/2),Math.floor(board.height/2),1,1).data;
        return {header:document.querySelector('[data-turn]').textContent,fxBackground:style.backgroundColor,fxPointer:style.pointerEvents,fxDirectChild:fx.parentElement===board.parentElement,boardPainted:pixel[3]>0, same:board===window.__firstTrialCanvas,frames:document.querySelectorAll('iframe[src*="simulator"],iframe[src*="trial-moyuan"]').length,wheel:!!document.querySelector('.tc-quarter-action'),energy:!!document.querySelector('.tc-quarter-energy'),overlay:[Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.width-b.width),Math.abs(a.height-b.height)]};
      });
      assert.equal(layout.same,true,'the existing battlefield canvas must survive the story transition');
      assert.equal(layout.header,'第 2 回合 · 你的行動');
      assert.equal(layout.fxBackground,'rgba(0, 0, 0, 0)','FX canvas must not cover the actual board with the ordinary canvas background');
      assert.equal(layout.fxPointer,'none');assert.equal(layout.fxDirectChild,false);assert.equal(layout.boardPainted,true);
      assert.equal(layout.frames,0);assert.equal(layout.wheel,true);assert.equal(layout.energy,true);
      assert.ok(layout.overlay.every(n=>n<3),JSON.stringify(layout));
      await view.evaluate(()=>document.querySelector('[data-quiz]').click());
      await view.locator('.tc-quiz [data-moyuan-choice]').first().waitFor({timeout:30000});
      const storyId=db.records.get(service.PLAYERS+'/u1').moyuanStoryV1.quizRoomId;
      const storyRoom=db.records.get(service.ROOMS+'/'+storyId);
      assert.equal(storyRoom.moyuanQuizOnly,true);
      const answerIndex=storyRoom.pending.u1.answerIndex;
      await view.locator('[data-moyuan-choice="'+answerIndex+'"]').click();
      await view.locator('.tc-quiz [data-qy-verdict="correct"]').waitFor({timeout:30000});
      await view.locator('[data-moyuan-return]').click();
      await view.waitForFunction(()=>!document.querySelector('[data-end]').disabled,undefined,{timeout:30000});
      await view.evaluate(()=>document.querySelector('[data-end]').click());
      await view.waitForFunction(()=>document.querySelector('[data-turn]')?.textContent.includes('第 3 回合')&&!document.querySelector('[data-end]').disabled,undefined,{timeout:30000});
      assert.equal(db.records.get(service.ROOMS+'/'+source.id).status,'active');
      assert.equal(db.records.get(service.ROOMS+'/'+source.id).moyuanPending,true);
      assert.equal(db.records.get('users/u1').stats.gold,gold);
      await view.locator('[data-close]').click();
      await view.waitForFunction(()=>!document.querySelector('#story-modal')&&!document.querySelector('.tc-moyuan-fx')&&document.querySelector('#tactical-combat').hidden);
      assert.deepEqual(errors,[]);
      console.log('Native Moyuan battlefield, verified quiz, next round and cleanup passed');
      return;
    }
    if(process.env.TACTICAL_PVP_ONLY){await sharedPvpChecks();assert.deepEqual(errors,[]);return;}
    // The focused battle-layout job does not run the separate legacy
    // navigation/quiz harness, which has its own entry mode and fixtures.
    if(process.env.TACTICAL_BOW_CANDIDATE_ONLY){
      await require('./test-sparring-catalog-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output,bowCandidate:true});
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.TACTICAL_SPARRING_ONLY){
      const lobbyCheckpoint=structuredClone([...sparringDb.records]);
      await require('./test-sparring-lobby-browser.cjs')({browser,base,output,assert,path});
      sparringDb.records.clear();for(const [k,v] of lobbyCheckpoint)sparringDb.records.set(k,v);
      await require('./test-sparring-battle-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output,captureTrialGeometry});
    await require('./test-sparring-realtime-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output});
      await require('./test-sparring-newbie-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output});
      await require('./test-sparring-catalog-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output});
      assert.deepEqual(errors,[]);return;
    }
    const sparringCheckpoint=structuredClone([...sparringDb.records]);
    await require('./test-sparring-lobby-browser.cjs')({browser,base,output,assert,path});
    // Each integration fixture starts with a clean independent database.
    // No previous room membership, operation receipts or rate counters.
    sparringDb.records.clear();for(const [k,v] of sparringCheckpoint)sparringDb.records.set(k,v);
    await require('./test-sparring-battle-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output,captureTrialGeometry});
    await require('./test-sparring-realtime-browser.cjs')({make,db:sparringDb,rooms:sparringRooms,assert,path,output});
    if(!process.env.TACTICAL_SKETCH_ONLY)await modeEntryChecks();
    if(process.env.TACTICAL_NAV_ONLY){assert.deepEqual(errors,[]);return;}
    if(process.env.TACTICAL_SKETCH_ONLY){
      const quick=await make('u1',{width:1280,height:720});
      await quick.locator('#entry').click();
      await quick.locator('.tc-arena canvas').waitFor();
      await quick.locator('#startup-cloud-curtain').waitFor({state:'detached'});
      if(await quick.locator('[data-intro-ack]').count()){
        await quick.locator('[data-intro-ack]').click();
        await quick.locator('[data-intro-ack]').waitFor({state:'detached'});
      }
      await beastInspectorChecks(quick);
      await liveCreatureCardChecks(quick);
      await ambientVisualChecks(quick);
      await visualResilienceChecks(quick);
      await threatReadabilityChecks(quick);
      await targetPreviewChecks(quick);
      const validate=async()=>{
        const layout=await quick.evaluate(()=>{
          const root=document.querySelector('#tactical-combat');
          const main=root.querySelector('.tc-main').getBoundingClientRect();
          const rect=selector=>{const r=root.querySelector(selector).getBoundingClientRect();return {x:(r.left-main.left)/main.width,y:(r.top-main.top)/main.height,w:r.width/main.width,h:r.height/main.height}};
          const visible=[...root.querySelectorAll('button')].filter(button=>{
            const css=getComputedStyle(button);
            return css.display!=='none'&&css.visibility!=='hidden'&&button.getClientRects().length>0&&
              button.getBoundingClientRect().width>1&&button.getBoundingClientRect().height>1;
          }).map(button=>button.dataset.action||Object.keys(button.dataset).find(key=>['beastToggle','close','end','loadoutToggle','quiz'].includes(key))||Object.keys(button.dataset).join(','));
          const button=root.querySelector('.tc-quarter-energy>[data-quiz]');
          const segments=[...root.querySelectorAll('[data-energy-segment]')];
          const charging={total:segments.length,
            filled:segments.filter(segment=>segment.classList.contains('is-filled')).length,
            number:Number(root.querySelector('[data-energy-number]')?.textContent),
            ready:button.classList.contains('is-charge-ready'),
            disabled:button.disabled,
            animation:getComputedStyle(button).animationName,
            background:getComputedStyle(button).backgroundImage,
            lightning:!!root.querySelector('.tc-bolt-fill'),jade:getComputedStyle(root.querySelector('.qa-resource-orb')).backgroundImage,max:root.querySelector('.qa-resource-limit')?.textContent,quizCount:root.querySelectorAll('.qa-resource-orb [data-quiz]').length};
          const header=root.querySelector('[data-battle-region="header"]');
          const boxes=[header.querySelector('.qa-battle-title-group'),header.querySelector('[data-battle-region="status"]'),header.querySelector('[data-battle-region="headerActions"]')].map(n=>n.getBoundingClientRect());
          const stack=root.querySelector('.qa-battle-objective-stack');
          const validHeader=boxes.every(r=>r.width>0&&r.left>=-1&&r.right<=innerWidth+1)&&boxes[0].right<=boxes[1].left+1&&boxes[1].right<=boxes[2].left+1&&!!stack&&getComputedStyle(stack).pointerEvents==='none';
          const actionWheel=root.querySelector('[data-battle-region="actions"]');
          const actionArt=getComputedStyle(actionWheel).backgroundImage;
          const actionRails=actionWheel.querySelectorAll('.tc-rightwheel-v3 .tc-rw-slider').length;
          const endButtons=actionWheel.querySelectorAll('[data-end]').length;
          const stations=[...actionWheel.querySelectorAll('[data-station-kind]')];
          const end=actionWheel.querySelector('[data-end]');
          const bounds=actionWheel.getBoundingClientRect();
          const contained=r=>r.left>=bounds.left-1&&r.top>=bounds.top-1&&r.right<=bounds.right+1&&r.bottom<=bounds.bottom+1;
          const discrete=stations.length>0&&stations.every(n=>{
            const b=n.getBoundingClientRect(),css=getComputedStyle(n),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
            const round=parseFloat(css.borderRadius);
            return b.width>0&&b.width<actionWheel.clientWidth*.3&&Math.abs(b.width-b.height)<2&&contained(b)&&css.clipPath==='none'&&
              (n.hasAttribute('data-weapon-art-station')?round===0&&parseFloat(css.borderTopWidth)===0:n.dataset.stationKind==='outer'?round>=49:round>0&&round<49)&&(!n.disabled?hit===n||n.contains(hit):true);
          });
          const eb=end.getBoundingClientRect(),endStyle=getComputedStyle(end);
          const endRound=contained(eb)&&Math.abs(eb.width-eb.height)<2&&parseFloat(endStyle.borderRadius)>=49&&endStyle.clipPath==='none';
          const costs=[...actionWheel.querySelectorAll('.qa-numeric-cost')].every(n=>{const b=n.getBoundingClientRect();return /^\d+$/.test(n.textContent)&&b.width>0&&Math.abs(b.width-b.height)<2&&contained(b)&&parseFloat(getComputedStyle(n).borderRadius)>=49;});
          
          const board=root.querySelector('.tc-arena>canvas'),background={theme:board.dataset.battleBackground,bands:Number(board.dataset.battleBackgroundBands),painted:board.dataset.battleBackgroundPainted};
          return {background,actionArt,actionRails,endButtons,discrete,endRound,costs,validHeader,charging,map:rect('.tc-arena>canvas'),energy:rect('.tc-quarter-energy'),
            actions:rect('.tc-quarter-action'),visible,
            titleDisplay:getComputedStyle(root.querySelector('.tc-top')).display,
            actorDisplay:getComputedStyle(root.querySelector('.tc-actors')).display,
            margin:getComputedStyle(root.querySelector('.tc-main')).overflow};
        });
        assert.equal(layout.titleDisplay,'flex','title/turn/收起 header remains visible');
        assert(layout.validHeader,'three shared header islands must not overlap or overflow');
        assert.match(await quick.locator('#tactical-combat').getAttribute('data-battle-low-health'),/^(true|false)$/);
        assert.match(layout.background.theme,/^(stone|bamboo|desert|snow|water|ruins)(-boss)?$/);
        assert.equal(layout.background.painted,String(layout.background.bands>0),'visible non-grid margins are painted');
        assert.match(layout.actionArt,/battle-action-jade\.svg/);assert.equal(layout.actionRails,0);assert.equal(layout.endButtons,1);assert(layout.discrete,'real independent button hit areas and shape');assert(layout.endRound,'end turn is an independent round button');assert(layout.costs,'numeric cost badges remain circular and inside wheel');
        assert.equal(await quick.locator('[data-close]').isVisible(),true,'收起 stays visible');
        assert.equal(layout.actorDisplay,'none');
        assert.equal(layout.charging.total,10,'green energy bar has ten visible segments');
        assert.equal(layout.charging.filled,layout.charging.number,'live stamina number matches illuminated segments');
        assert.equal(layout.charging.lightning,false,'retired lightning is absent');
        assert.match(layout.charging.jade,/battle-resource-jade\.svg/);
        assert.equal(layout.charging.max,'/ 10');assert.equal(layout.charging.quizCount,1);
        assert.match(layout.charging.background,/gradient/,'charging surface is a green gradient');
        assert.equal(layout.charging.ready,!layout.charging.disabled,'pulse only appears when quiz is actionable');
        if(layout.charging.ready)assert.equal(layout.charging.animation,'qa-jade-charge');
        for(const required of ['beastToggle','close','end','loadoutToggle','quiz'])
          assert(layout.visible.includes(required),'missing '+required+' control');
        assert.equal(await quick.locator('.tc-quarter-energy .tc-left-move').count(),0,'left dial is for charging only');
        const wheelState=await read(quick);
        const worn=wheelState.actors.find(actor=>actor.uid==='u1').manualWeaponIds||[];
        assert.equal(await quick.locator('.tc-rw-outer .tc-rw-sector--outer').count(),
          1+Math.max(1,worn.filter(Boolean).length),'move plus equipped weapons or fallback attack');
        assert.equal(await quick.locator('.tc-rightwheel-v3').count(),1,'modern right wheel exists');
        assert.ok(Math.abs(layout.energy.x)<.015&&Math.abs(layout.energy.y+layout.energy.h-1)<.015);
        assert.ok(Math.abs(layout.actions.x+layout.actions.w-1)<.015&&Math.abs(layout.actions.y+layout.actions.h-1)<.015);
        assert.ok(Math.abs(layout.map.x)<.015&&Math.abs(layout.map.y)<.015);
        assert.ok(layout.map.w>.98&&layout.map.h>.98);
        return layout;
      };
      for(const [width,height,label]of [[1280,720,'sketch-landscape'],[393,852,'sketch-portrait'],[844,390,'sketch-phone-landscape'],[320,568,'sketch-compact-portrait'],[768,1024,'sketch-tablet-portrait']]){
        await quick.setViewportSize({width,height});
        const layout=await validate();
        await quick.screenshot({path:path.join(output,label+'.png')});
        console.log('Sketch layout verified '+label,JSON.stringify(layout));
      }
      await quick.setViewportSize({width:1280,height:720});
      const battle=await read(quick),key=service.ROOMS+'/'+battle.id,room=db.records.get(key);
      room.blocks=[];room.revision++;
      Object.assign(room.actors[0],{x:1,y:1,stamina:8,attacks:0,actions:0});
      Object.assign(room.actors[1],{x:2,y:1,hp:500});
      room.pendingIntroductions={u1:[]};
      await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
      await quick.waitForFunction(()=>document.querySelector('[data-energy-number]')?.textContent==='8');
      assert.equal(await quick.locator('[data-energy-segment].is-filled').count(),8);
      await quick.waitForFunction(()=>document.querySelector('[data-quiz]')?.classList.contains('is-charge-ready'));
      // Verify disabled/no pulse BEFORE attacking: killing the final enemy
      // can finish the trial and freeze its last displayed state.
      const full=db.records.get(key);
      full.actors[0].stamina=10;
      full.actors[0].questions=2;
      full.revision++;
      await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
      await quick.waitForFunction(()=>{
        const btn=document.querySelector('[data-quiz]');
        return document.querySelector('[data-energy-number]')?.textContent==='10' &&
          btn?.disabled&&!btn.classList.contains('is-charge-ready');
      });
      assert.equal(await quick.locator('[data-energy-segment].is-filled').count(),10);
      full.actors[0].stamina=8;
      full.actors[0].questions=0;
      full.revision++;
      await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
      await quick.waitForFunction(()=>
        document.querySelector('[data-energy-number]')?.textContent==='8'&&
        document.querySelector('[data-quiz]')?.classList.contains('is-charge-ready'));
      // Seed a real owned sword during this SOLO trial. The API must update
      // the live actor without a restart; both weapon stations were empty.
      db.records.set(service.MANUALS+'/u1',
        {version:2,school:'sword',books:{'sword-wind':{exp:0}},equipped:[]});
      await service.updateLoadout(db,'u1',{index:0,weaponId:'sword-wind'});
      await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
      await quick.waitForFunction(()=>
        !!document.querySelector('[data-weapon-choice="0"]'));
      assert.equal(await quick.locator('[data-weapon-choice="0"]').count(),1);
      await clickWheelSector(quick.locator('[data-weapon-choice="0"]'));
      assert.equal(await quick.locator('[data-wheel-choice^="manual:"]').count(),1);
      assert.equal(await quick.locator('[data-wheel-choice="manual:wind-step"]').count(),0);
      await clickWheelSector(quick.locator('[data-wheel-choice="manual:wind-slash"]'));
      await cell(quick,2,1);
      await quick.waitForFunction(()=>document.querySelector('[data-energy-number]')?.textContent==='6');
      const result=await read(quick);
      assert.ok(result.actors[1].hp<500,'the map click executes a valid directional attack without confirmation');
      assert.equal(result.actors[0].stamina,6);
      assert.equal(await quick.locator('[data-energy-segment].is-filled').count(),6);
      // Restore two v4 missions in the real UI in both orientations. The
      // backing store is local and the normal server remains authoritative.
      for(const [stage,size] of [[6,{width:393,height:852}],[8,{width:844,height:390}]]){
        const key=service.ROOMS+'/'+result.id,saved=db.records.get(key);
        const mission=Rules.create({id:result.id,players:[saved.actors[0]],trial:{seed:'browser-v4-0',stage,layoutVersion:4}});
        mission.pendingIntroductions={u1:[]};mission.revision=saved.revision+1;
        mission.blocks=[];Object.assign(mission.actors[0],{x:1,y:1,stamina:10,answered:1,correct:1});
        if(stage===8){
          mission.actors=mission.actors.slice(0,2);Object.assign(mission.actors[1],{x:6,y:6});
          mission.objective={type:'sealing',points:[{x:2,y:1,kind:'shield',hp:2,maxHp:2,activated:false}],completed:false};
        }
        db.records.set(key,mission);await quick.setViewportSize(size);await quick.reload();await quick.locator('#entry').click();
        await quick.locator('.tc-arena canvas').waitFor();await quick.locator('#startup-cloud-curtain').waitFor({state:'detached'});
        assert.match(await quick.locator('[data-objective]').textContent(),stage===6?/鎮守.*靈陣/:/封印.*攻擊陣眼/);
        if(stage===6){
          assert.equal(await quick.locator('[data-seal-inspector-toggle]').isVisible(),false,
            'defense shrine is not a seal and must not show the inspector');
          await quick.waitForFunction(()=>window.__objectiveFrames?.some(f=>
            f[0]==='guardian'&&f[1]===0&&f[2]===0),null,{timeout:12000});
          const hp=mission.objective.maxHp;
          mission.objective.hp=Math.max(1,Math.floor(hp*.40));mission.revision++;
          await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
          await quick.waitForFunction(()=>window.__objectiveFrames?.some(f=>
            f[0]==='guardian'&&f[1]===160&&f[2]===0));
          assert.match(await quick.locator('[data-objective]').textContent(),/靈陣/);
          assert.equal((await read(quick)).objective.hp,mission.objective.hp);
          await quick.locator('[data-end]>span').click();
          await quick.waitForFunction(()=>document.querySelector('[data-objective]')?.textContent.includes('1 / 4 回合'));
          assert.equal((await read(quick)).objective.completedRounds,1);
        }else{
          await quick.waitForFunction(()=>window.__objectiveFrames?.some(f=>
            f[0]==='seal'&&f[1]===0&&f[2]===0),null,{timeout:12000});
          const before=await read(quick);
          await quick.locator('[data-seal-inspector-toggle]').click();
          await quick.locator('[data-seal-inspector-roster]').waitFor({state:'visible'});
          assert.match(await quick.locator('[data-seal-inspector-roster]').textContent(),/護靈陣眼/);
          await quick.locator('[data-seal-inspector-select]').first().click();
          await quick.locator('[data-seal-inspector-panel]').waitFor({state:'visible'});
          assert.equal(await quick.locator('[data-seal-inspector-panel]').getAttribute('data-battle-overlay'),'inspector');
          assert.ok((await quick.locator('[data-seal-inspector-panel]').textContent()).includes('2 / 2'));
          await quick.screenshot({path:path.join(output,'seal-inspector-landscape.png')});
          assert.equal(await quick.locator('[data-seal-range-toolbar]').count(),0);
          assert.equal(await quick.locator('[data-seal-inspector-range]').count(),0);
          await quick.locator('[data-seal-inspector-locate]').click();
          assert.equal((await read(quick)).revision,before.revision,
            'viewing and locating a seal must not commit a battle action');
          await quick.setViewportSize({width:393,height:852});
          await quick.locator('[data-seal-inspector-toggle]').click();
          await quick.locator('[data-seal-inspector-select]').first().click();
          const bounds=await quick.evaluate(()=>{
            const p=document.querySelector('[data-seal-inspector-panel]').getBoundingClientRect();
            const s=document.querySelector('#tactical-combat').getBoundingClientRect();
            return {left:p.left-s.left,right:p.right-s.left,top:p.top-s.top,bottom:p.bottom-s.top,w:s.width,h:s.height};
          });
          assert(bounds.left>=-1&&bounds.right<=bounds.w+1&&
            bounds.top>=-1&&bounds.bottom<=bounds.h+1,
            'portrait seal information sheet remains within the game stage');
          await quick.screenshot({path:path.join(output,'seal-inspector-portrait.png')});
          await quick.locator('[data-seal-inspector-locate]').click();
          assert.equal((await read(quick)).revision,before.revision,
            'camera focus cannot consume stamina or send attacks');
          await quick.setViewportSize({width:844,height:390});
          // Earlier '定位陣眼' deliberately pans the camera. The shared
          // grid-click helper assumes the default camera, so reset it before
          // asserting the unchanged attack-to-seal behavior.
          await quick.evaluate(()=>{
            document.querySelector('.tc-arena canvas').dispatchEvent(
              new KeyboardEvent('keydown',{key:'0',bubbles:true}));
          });
          // A short tap in the default movement mode must not open the seal panel.
          await cell(quick,2,1);
          assert.equal(await quick.locator('[data-seal-inspector-panel]').isVisible(),false);
          assert.equal((await read(quick)).revision,before.revision);
          await clickWheelSector(quick.locator('[data-weapon-choice="0"]'));
          await clickWheelSector(quick.locator('[data-wheel-choice="manual:wind-slash"]'));
          // A hold in attack mode must inspect rather than execute the selected skill.
          for(const pointerType of ['touch','mouse']){
            await quick.evaluate(async({pointerType,width,height})=>{
              const canvas=document.querySelector('.tc-arena canvas'),r=canvas.getBoundingClientRect();
              const g=QATacticalCamera.geometry(QATacticalCamera.create(),r.width,r.height,{x:0,y:0,width,height});
              const clientX=r.left+g.ox+2.5*g.cell,clientY=r.top+g.oy+1.5*g.cell;
              const dispatch=type=>canvas.dispatchEvent(new PointerEvent(type,{pointerId:92,pointerType,button:0,isPrimary:true,clientX,clientY,bubbles:true,cancelable:true}));
              dispatch('pointerdown');await new Promise(resolve=>setTimeout(resolve,570));dispatch('pointerup');
              canvas.dispatchEvent(new MouseEvent('click',{clientX,clientY,bubbles:true,cancelable:true}));
            },{pointerType,width:mission.width,height:mission.height});
            await quick.locator('[data-seal-inspector-panel]').waitFor({state:'visible'});
            await quick.locator('[data-seal-inspector-panel] [data-seal-inspector-close]').click();
            assert.equal((await read(quick)).revision,before.revision);
            assert.equal((await read(quick)).objective.points[0].hp,2);
            await quick.waitForTimeout(850);
          }
          await cell(quick,2,1);
          await quick.waitForFunction(()=>document.querySelector('[data-energy-number]')?.textContent==='8');
          assert.equal((await read(quick)).objective.points[0].hp,1);
          await quick.waitForFunction(()=>window.__objectiveFrames?.some(f=>
            f[0]==='seal'&&f[1]===0&&f[2]===128),null,{timeout:12000});
        }
      }
      // Phase-three boss UI: use the same local authoritative room fixture.
      // Inspect both phases without altering the existing control layout.
      {
        const roomKey=service.ROOMS+'/'+result.id,saved=db.records.get(roomKey);
        const bossRoom=Rules.create({id:result.id,mode:'pve',players:[saved.actors[0]],
          trial:{seed:'browser-v4-boss-visual',stage:10,layoutVersion:4}});
        bossRoom.pendingIntroductions={u1:[]};bossRoom.revision=saved.revision+1;
        const boss=bossRoom.actors.find(a=>a.boss);
        assert.ok(boss,'stage 10 must contain a real 2×2 boss');
        db.records.set(roomKey,bossRoom);
        await quick.setViewportSize({width:393,height:852});
        await quick.reload();await quick.locator('#entry').click();
        await quick.locator('.tc-arena canvas').waitFor();
        await quick.locator('#startup-cloud-curtain').waitFor({state:'detached'});
        await quick.locator('[data-boss-hud]').waitFor({state:'visible'});
        await quick.waitForFunction(()=>document.querySelector('.tc-arena canvas')?.dataset.battleBackground?.endsWith('-boss'));
        assert.ok((await quick.locator('[data-boss-name]').textContent()).includes(boss.name));
        assert.equal(await quick.locator('[data-boss-phase]').textContent(),'第一階段');
        assert.equal(await quick.locator('[data-boss-health]').getAttribute('aria-valuenow'),String(boss.hp));
        await ratio(quick);
        await quick.screenshot({path:path.join(output,'boss-phase-one-portrait.png')});
        boss.hp=Math.floor(boss.maxHp*.43);boss.phase=2;boss.revision++;
        bossRoom.revision++;
        boss.intent={...boss.intent,text:'下次：第二階段攻擊'};
        await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
        await quick.waitForFunction(()=>document.querySelector('[data-boss-phase]')?.textContent==='第二階段');
        assert.equal(await quick.locator('[data-boss-hud]').getAttribute('data-phase'),'2');
        assert.equal(await quick.locator('[data-boss-hud]').getAttribute('data-battle-overlay'),'boss');
        assert.equal(await quick.locator('[data-boss-health]').getAttribute('aria-valuenow'),String(boss.hp));
        assert.match(await quick.locator('[data-boss-intent]').textContent(),/第二階段攻擊/);
        await quick.locator('[data-boss-announcement]').waitFor({state:'visible'});
        assert.match(await quick.locator('[data-boss-announcement]').textContent(),/靈壓暴漲/);
        await quick.screenshot({path:path.join(output,'boss-second-phase-portrait.png')});
        await quick.setViewportSize({width:844,height:390});await ratio(quick);
        await quick.screenshot({path:path.join(output,'boss-second-phase-landscape.png')});
        // Zoom into the real stage-ten room: at least one living creature
        // should move outside the camera, receiving a non-command edge badge.
        await quick.evaluate(()=>{
          const canvas=document.querySelector('#tactical-combat .tc-arena canvas');
          const r=canvas.getBoundingClientRect();
          canvas.dispatchEvent(new WheelEvent('wheel',{
            deltaY:-2200,clientX:r.left+r.width*.45,
            clientY:r.top+r.height*.48,bubbles:true,cancelable:true
          }));
        });
        await quick.waitForFunction(()=>Number(document.querySelector('.tc-arena canvas')?.dataset.compassCount)>0);
        const marker=await quick.evaluate(()=>{
          const canvas=document.querySelector('.tc-arena canvas');
          const items=JSON.parse(canvas.dataset.compassMarkers||'[]');
          return items.find(item=>item[0]==='boss')||
            items.find(item=>item[0]==='self')||items[0];
        });
        assert.ok(marker&&['self','boss','monster','objective'].includes(marker[0]),
          'an offscreen creature must have a usable compass marker');
        assert.ok(marker[1]>10&&marker[1]<1280-10,'edge marker stays inside the battle canvas');
        await quick.screenshot({path:path.join(output,'phase7-offscreen-compass-landscape.png')});
        const navigationBefore=await read(quick);
        await quick.evaluate(item=>{
          const canvas=document.querySelector('.tc-arena canvas'),r=canvas.getBoundingClientRect();
          canvas.dispatchEvent(new MouseEvent('click',{
            clientX:r.left+item[1],clientY:r.top+item[2],
            bubbles:true,cancelable:true
          }));
        },marker);
        if(marker[0]==='self'||marker[0]==='boss'){
          await quick.waitForFunction(kind=>
            !JSON.parse(document.querySelector('.tc-arena canvas')?.dataset.compassMarkers||'[]')
              .some(item=>item[0]===kind),marker[0]);
        }
        assert.equal((await read(quick)).revision,navigationBefore.revision,
          'clicking an offscreen camera compass must not submit a battle action');
        assert.equal((await read(quick)).actors[0].stamina,navigationBefore.actors[0].stamina);
        await quick.evaluate(()=>{
          const canvas=document.querySelector('.tc-arena canvas');
          canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'0',bubbles:true}));
        });
        await quick.waitForFunction(()=>document.querySelector('.tc-arena canvas')?.dataset.compassCount==='0');
        const shortcuts=await quick.locator('.tc-arena canvas').getAttribute('aria-keyshortcuts');
        assert.match(shortcuts,/Home.*B.*N.*0/);
        const current=await read(quick);await quick.page.waitForTimeout(220);
        assert.equal((await read(quick)).revision,current.revision,
          'boss effects never commit a battle action');
        assert.equal((await read(quick)).actors[0].stamina,current.actors[0].stamina);
      }
      // Reference drawing requires the densest case: movement, two owned
      // weapons and all three unlocked techniques. Use normal server loadout
      // transactions in the local fixture, after all original battle tests.
      {
        const Manuals=require('../public/cultivation/manual-rules.js');
        const exp=Manuals.totalExpForLevel(20);
        db.records.set(service.MANUALS+'/u1',{version:3,school:'body',
          books:{'body-tiger':{exp},'body-dragon':{exp}},weaponIds:['body-dragon','body-tiger']});
        await service.updateLoadout(db,'u1',{index:0,weaponId:'body-dragon'});
        await service.updateLoadout(db,'u1',{index:1,weaponId:'body-tiger'});
        await quick.evaluate(()=>document.querySelector('#tactical-combat [data-sync]').click());
        await quick.waitForFunction(()=>document.querySelectorAll('.qa-action-stations .tc-rw-sector--outer').length===3);
        const sizes=[[1280,720],[393,852],[844,390],[320,568],[768,1024],[1180,820]];
        for(const [width,height] of sizes){
          await quick.setViewportSize({width,height});
          await clickWheelSector(quick.locator('[data-weapon-choice="1"]'));
          await quick.waitForFunction(()=>document.querySelectorAll('.qa-action-stations .tc-rw-sector--inner').length===3);
          await quick.waitForFunction(()=>[...document.querySelectorAll('.qa-action-stations .tc-wheel-skill-art')].length===3&&
            [...document.querySelectorAll('.qa-action-stations .tc-wheel-skill-art')].every(img=>img.complete&&img.naturalWidth>0));
          await quick.waitForFunction(()=>{const art=[...document.querySelectorAll('.qa-wheel-weapon-art')];return art.length===2&&art.every(img=>img.complete&&img.naturalWidth>0&&!img.hidden);});
          const geometry=await quick.evaluate(()=>{
            const wheel=document.querySelector('[data-interaction="direct-stations"]');
            const outer=[...wheel.querySelectorAll('.tc-rw-sector--outer')],inner=[...wheel.querySelectorAll('.tc-rw-sector--inner')];
            const end=wheel.querySelector('[data-end]'),all=[...outer,...inner,end],rects=all.map(n=>n.getBoundingClientRect());
            const center=r=>[r.left+r.width/2,r.top+r.height/2],hit=(n,r)=>{const [x,y]=center(r),h=document.elementFromPoint(x,y);return n===h||n.contains(h);};
            const bounds=wheel.getBoundingClientRect(),contained=r=>r.left>=bounds.left-1&&r.top>=bounds.top-1&&r.right<=bounds.right+1&&r.bottom<=bounds.bottom+1;
            const labelChecks=outer.map(n=>{const label=n.querySelector('strong'),r=label.getBoundingClientRect(),weapon=n.hasAttribute('data-weapon-art-station'),selected=n.getAttribute('aria-pressed')==='true',art=n.querySelector('.qa-wheel-weapon-art');return {name:label.textContent,weapon,selected,art:art?.getAttribute('src'),visible:contained(r)&&r.width>0&&r.height>0&&getComputedStyle(label).visibility!=='hidden',hidden:getComputedStyle(label).display==='none'};});
            const badges=inner.map(n=>{const b=n.querySelector('.qa-numeric-cost'),r=b?.getBoundingClientRect();return {text:b?.textContent,visible:!!r&&contained(r)&&Math.abs(r.width-r.height)<2&&parseFloat(getComputedStyle(b).borderRadius)>=49};});
            return {outer:outer.length,inner:inner.length,ids:inner.map(n=>n.dataset.wheelChoice),
              hit:all.every((n,i)=>!n.disabled&&hit(n,rects[i])),shape:all.every((n,i)=>{const r=rects[i],c=getComputedStyle(n),round=parseFloat(c.borderRadius);return contained(r)&&Math.abs(r.width-r.height)<2&&c.clipPath==='none'&&(n.hasAttribute('data-weapon-art-station')?round===0&&parseFloat(c.borderTopWidth)===0&&c.backgroundColor==='rgba(0, 0, 0, 0)'&&c.boxShadow==='none':n.dataset.stationKind==='inner'?round>0&&round<49:round>=49);}),
              order:[outer,inner].every(g=>g.every((n,i)=>!i||n.getBoundingClientRect().top<g[i-1].getBoundingClientRect().top)),
              labelChecks,badges,sliders:wheel.querySelectorAll('.qa-action-stations .tc-rw-slider').length};
          });
          assert.deepEqual(geometry.ids,['manual:tiger-fist','manual:tiger-step','manual:tiger-throw']);
          assert(geometry.outer===3&&geometry.inner===3&&geometry.hit&&geometry.shape&&geometry.order&&geometry.sliders===0,JSON.stringify({width,height,geometry}));
          assert.equal(geometry.labelChecks.filter(x=>x.weapon).length,2);
          assert.equal(geometry.labelChecks.filter(x=>x.weapon&&x.selected).length,1);
          assert(geometry.labelChecks.every(x=>!x.weapon?x.visible:x.art?.includes('/assets/weapons/')&&(x.selected?x.visible:x.hidden)),JSON.stringify(geometry.labelChecks));
          assert(geometry.badges.every(x=>x.visible&&/^\d+$/.test(x.text)),JSON.stringify(geometry.badges));
          const before=await read(quick);
          for(const id of geometry.ids)await clickWheelSector(quick.locator('[data-wheel-choice="'+id+'"]'));
          const after=await read(quick);
          assert.equal(after.revision,before.revision,'selecting a skill is not a battle action');
          assert.equal(after.actors.find(a=>a.uid==='u1').stamina,before.actors.find(a=>a.uid==='u1').stamina);
          await quick.screenshot({path:path.join(output,'actionwheel-full-'+width+'x'+height+'.png')});
          console.log('Full ActionWheel reference layout verified',width+'x'+height,JSON.stringify(geometry));
        }
      }
      assert.deepEqual(errors,[]);
      console.log('Tactical browser layout, creature inspector, boss phases and real server attacks passed.');
      return;
    }
    const mobile=await make('u1',{width:393,height:852});
    await mobile.locator('#entry').click();await mobile.locator('#startup-cloud-curtain').waitFor();
    await mobile.locator('.tc-arena canvas').waitFor();await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    await ratio(mobile);
    assert.deepEqual((await read(mobile)).newEnemies,[0]);await mobile.locator('.tc-encounter').waitFor();await ratio(mobile,{dialog:true});
    await enemyDemoChecks(mobile);
    await mobile.screenshot({path:path.join(output,'enemy-intro-wolf-mobile.png')});
    await mobile.reload();await mobile.locator('#entry').click();await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});await mobile.locator('[data-intro-ack]').waitFor();
    assert.deepEqual((await read(mobile)).newEnemies,[0],'unread encounter survives refresh');await acknowledgeIntros(mobile);
    await mobile.reload();await mobile.locator('#entry').click();await mobile.locator('.tc-arena canvas').waitFor();await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    assert.equal(await mobile.locator('[data-intro-ack]').count(),0,'acknowledged species does not repeat after refresh');
    assert.equal(await mobile.locator('[data-start],[data-map],[data-branch]').count(),0,'trial entry skips both pickers');
    assert.equal((await read(mobile)).trial.stage,1);await beastInspectorChecks(mobile);await ambientVisualChecks(mobile);await correct(mobile);
    assert.equal((await read(mobile)).actors[0].stamina,6);
    assert.equal(await mobile.evaluate(()=>getCurrentUserData().stats.totalScore),31,'answer progress updates the existing account UI immediately');
    const beforeMove=await read(mobile),pos=Rules.neighbours(beforeMove,beforeMove.actors[0]).find(p=>!Rules.at(beforeMove,p));
    await cell(mobile,pos.x,pos.y);await mobile.locator('[data-execute]').click();await mobile.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    const moved=await read(mobile);assert.equal(moved.actors[0].stamina,5,'lost move response retry must not charge twice');assert.equal(Rules.key(moved.actors[0]),Rules.key(pos));
    await mobile.locator('[data-end]').click();await mobile.waitForFunction(()=>document.querySelector('[data-turn]').textContent.includes('第 2')&&!document.querySelector('[data-end]').disabled);
    await mobile.locator('[data-end]').click();await mobile.waitForFunction(()=>document.querySelector('[data-turn]').textContent.includes('第 3')&&!document.querySelector('[data-end]').disabled);
    await mobile.screenshot({path:path.join(output,'battle-mobile.png')});
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const rect=await mobile.locator('.tc-arena canvas').boundingBox();assert.ok(rect.height>200,'mobile board must remain playable');
    await mobile.reload();await mobile.waitForFunction(()=>typeof window.openTacticalCombat==='function');await mobile.locator('#entry').click();await mobile.locator('.tc-arena canvas').waitFor();await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    assert.equal((await read(mobile)).turn,3,'refresh resumes the same room');
    for(const [width,height,name]of [[1280,720,'battle-landscape'],[1024,768,'battle-tablet-landscape'],[768,1024,'battle-tablet-portrait'],[1920,800,'battle-ultrawide'],[844,390,'battle-phone-landscape']]){
      await mobile.setViewportSize({width,height});await ratio(mobile);await mobile.screenshot({path:path.join(output,name+'.png')});
    }
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await rangePreviewChecks(mobile);
    await animationChecks(mobile);
    await animationRenderingCoverage(mobile);
    await weaponBattleChecks(mobile);
    // Reproduce the reported exhausted-stamina view with the densest later-stage HUD.
    const room=await read(mobile),key=service.ROOMS+'/'+room.id,saved=db.records.get(key);
    let denseStage=10;while(true){const layout=Rules.stageLayout('layout-fit',denseStage);if(layout.width===11&&layout.enemies.length===4)break;denseStage++;}
    const dense=Rules.create({id:room.id,mode:'pve',players:[{...saved.actors[0],name:'《九州》陳長青',maxHp:2400}],trial:{seed:'layout-fit',stage:denseStage}});
    dense.pendingIntroductions={u1:[]};
    Object.assign(dense.actors[0],{stamina:0,questions:2,attacks:1});dense.revision=saved.revision+1;db.records.set(key,dense);
    await mobile.locator('[data-sync]').click();await mobile.waitForFunction(()=>document.querySelector('[data-stamina] strong').textContent==='0');
    for(const size of [{width:393,height:852},{width:1280,height:720}]){
      await mobile.setViewportSize(size);await mobile.screenshot({path:path.join(output,'battle-exhausted-'+(size.width<size.height?'mobile':'landscape')+'.png')});
      await ratio(mobile);assert.equal(await mobile.locator('.tc-actor').count(),5);
      assert.equal(await mobile.locator('[data-end]').isEnabled(),true,'end turn stays usable when stamina and questions are exhausted');
    }
    await mobile.setViewportSize({width:393,height:852});
    await mobile.locator('[data-end]').click();await mobile.waitForFunction(()=>document.querySelector('[data-turn]').textContent.includes('第 2 回合'));await ratio(mobile);
    saved.revision=(await read(mobile)).revision+1;db.records.set(key,saved);await mobile.locator('[data-sync]').click();
    await mobile.waitForFunction(()=>!document.querySelector('[data-end]').disabled);await ratio(mobile);
    const prior=await read(mobile),raw=db.records.get(service.ROOMS+'/'+prior.id),hero=raw.actors[0],monster=raw.actors[1];
    raw.blocks=[];hero.stamina=5;monster.x=hero.x+1;monster.y=hero.y;monster.hp=1;
    await mobile.locator('[data-sync]').click();await mobile.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    await mobile.locator('[data-action="attack"]').click();await cell(mobile,monster.x,monster.y);await mobile.locator('[data-execute]').click();
    await mobile.locator('[data-next-stage]').waitFor();await mobile.locator('[data-next-stage]').click();
    await mobile.locator('#startup-cloud-curtain.is-closed').waitFor();await ratio(mobile,{cloud:true});await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    const next=await read(mobile);assert.equal(next.trial.stage,2);assert.equal(next.trial.seed,prior.trial.seed);assert.notEqual(next.id,prior.id);
    assert.deepEqual(next.newEnemies,[8],'stage two introduces the new rock beast');
    await mobile.setViewportSize({width:393,height:852});await mobile.screenshot({path:path.join(output,'enemy-intro-rock-mobile.png')});await acknowledgeIntros(mobile);
    assert.equal(await mobile.evaluate(()=>window.__pickersSeen),0);await mobile.evaluate(()=>window.__pickerObserver.disconnect());
    await mobile.setViewportSize({width:393,height:852});await ratio(mobile);await mobile.screenshot({path:path.join(output,'trial-stage-2-mobile.png')});
    await mobile.reload();await mobile.waitForFunction(()=>typeof window.openTacticalCombat==='function');await mobile.locator('#entry').click();await mobile.locator('.tc-arena canvas').waitFor();await mobile.locator('#startup-cloud-curtain').waitFor({state:'detached'});
    assert.equal((await read(mobile)).id,next.id,'refresh resumes the current randomized stage');
    assert.equal(await mobile.locator('[data-intro-ack]').count(),0);
    // Two unseen species in one stage are introduced in order; a lost
    // acknowledgement response can be retried without duplicate progress.
    const introKey=service.ROOMS+'/'+next.id,introSaved=structuredClone(db.records.get(introKey)),introRoom=db.records.get(introKey);
    introRoom.actors.push(...[1,2].map((species,i)=>Rules.actor({uid:'intro-'+i,name:Rules.monsterProfile(species).name,bot:true,team:'monster',species},{x:i,y:0})));
    introRoom.pendingIntroductions={u1:[1,2]};introRoom.revision++;await mobile.locator('[data-sync]').click();await mobile.locator('[data-intro-ack]').waitFor();
    assert.equal(await mobile.locator('.tc-encounter h2').textContent(),'玄甲山豬');await mobile.screenshot({path:path.join(output,'enemy-intro-boar-mobile.png')});
    loseIntroResponse=true;await mobile.locator('[data-intro-ack]').click();
    await mobile.locator('.tc-enemy-error:not([hidden])').waitFor();assert.ok(db.records.get(service.PLAYERS+'/u1').bestiary.seen.includes(1));
    await acknowledgeIntros(mobile);
    assert.ok(db.records.get(service.PLAYERS+'/u1').bestiary.seen.includes(2));
    introSaved.revision=introRoom.revision+1;db.records.set(introKey,introSaved);await mobile.locator('[data-sync]').click();await mobile.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    await mobile.locator('[data-leave]').click();await mobile.locator('[data-forfeit]').click();await mobile.locator('[data-exit]').click();
    await mobile.evaluate(()=>window.startBattleMatchmaking());await mobile.locator('[data-start]').click();await mobile.locator('.tc-waiting').waitFor();
    const waiting=await read(mobile),p2=await make('u2',{width:1280,height:720});await p2.evaluate(()=>window.openTacticalCombat('pvp'));
    await p2.locator('[data-code]').fill(waiting.id.replace('arena-',''));await p2.locator('[data-join]').click();await p2.locator('.tc-arena canvas').waitFor();
    await mobile.locator('.tc-arena canvas').waitFor({timeout:15000});assert.equal((await read(p2)).id,waiting.id);
    await ratio(mobile);await ratio(p2);
    for(const player of [mobile,p2]){
      assert.equal(await player.locator('#tactical-combat').getAttribute('data-battle-shell-mode'),'pvp');
      assert.equal(await player.locator('#tactical-combat').getAttribute('data-battle-target'),'confirm');
      assert.equal(await player.locator('.qa-resource-orb').count(),1);
      assert.equal(await player.locator('.qa-action-stations').count(),1);
      assert.equal(await player.locator('.qa-action-stations .tc-rw-slider').count(),0);
      assert.equal(await player.locator('.qa-pvp-dock [data-guard]').count(),1);
      assert.equal(await player.locator('.qa-pvp-dock [data-execute]').count(),1);
    }
    await mobile.locator('[data-choice]').first().waitFor();await p2.locator('[data-choice]').first().waitFor();
    await completeRound(mobile);await mobile.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    const firstReady=await read(mobile);assert.equal(firstReady.turnUid,'u1');assert.equal(firstReady.deadlineMs-firstReady.turnStartedAtMs,30000);
    assert.equal(firstReady.answerDeadlineMs-firstReady.turnStartedAtMs,50000);
    await p2.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p2.waitForFunction(()=>document.querySelector('[data-quiz-clock]').textContent.includes('秒'));
    assert.equal(await p2.locator('[data-choice]').count(),4,'opponent sync preserves the unanswered sheet');
    const beforeAim=await read(mobile);
    await clickWheelSector(mobile.locator('.qa-action-stations [data-wheel-action="move-menu"]'));
    const duelHero=beforeAim.actors.find(a=>a.uid==='u1'),duelTarget=Rules.moveCells(beforeAim,duelHero).find(p=>p.x!==duelHero.x||p.y!==duelHero.y);
    if(duelTarget){await cell(mobile,duelTarget.x,duelTarget.y);assert.equal((await read(mobile)).revision,beforeAim.revision,'PvP aiming must not send an action');}
    assert(await mobile.locator('[data-guard]').isVisible());
    assert(await mobile.locator('[data-execute]').isVisible());
    await mobile.locator('[data-end]').click();assert.equal((await read(mobile)).phase,'waiting-answer');
    await completeRound(p2);await p2.waitForFunction(()=>!document.querySelector('[data-end]').disabled);
    assert.equal((await read(p2)).actors.find(a=>a.uid==='u2').stamina,10);
    assert.equal((await read(p2)).turnUid,'u2');
    await p2.screenshot({path:path.join(output,'duel-landscape.png')});
    assert.deepEqual(errors,[]);console.log('Browser checks passed: 20 live enemy introductions with movement/hit/dodge simulations, compact cameras retaining full attack shapes, pause/replay/manual steps and zero API calls or account mutations; shared 16:9 / 9:16 stage, six screen sizes, original question styles, visible controls with four enemies and zero stamina, gray/red ranges, all five weapon footprints and realm labels, white MathJax, persistent introductions, ordered combat effects/input lock, every core/monster canvas effect, paused action resume, reduced motion/no duplicate replay, defeat before results, lost-response retry, trial progression and two-player synchronization.');
  }catch(error){console.error('Browser page errors:',errors);throw error;}
  finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
