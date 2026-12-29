'use strict';
// Release gate: exact stage.html and index.html bytes, every production stylesheet,
// real main/bootstrap/navigation, real event API + isolated D1. No replacement
// HTML, CSS, page switching, preloader, or client-side event implementations.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('../tests/helpers/sparring-flow-fixture.cjs');
const Rules=require('../launch-celebration-rules.cjs'),Store=require('../launch-celebration-store.cjs');
const {createHandler}=require('../launch-celebration-api.cjs').__test;
const engine=process.argv[2]||'chromium';
const publicDir=path.resolve(__dirname,'../public');
const hero='/assets/launch-celebration/hero-landscape.webp';
const tailwind=process.env.SECT_TAILWIND_JS?fs.readFileSync(process.env.SECT_TAILWIND_JS):null;
const out=process.env.LAUNCH_SCREENSHOT_DIR||'artifacts/launch-celebration';
const sizes=[[1180,820],[390,844],[820,1180],[1280,720],[320,568],[780,430]];
async function main(){
  process.env.LAUNCH_CELEBRATION_ENABLED='1';
  const now=Date.now(),config=Rules.draft({startDate:Rules.dateKey(now)}),env={LAUNCH_CELEBRATION_ENABLED:'1',NODE_ENV:'test'};
  // The published event uses the real rule engine; the test clock is isolated.
  const eventNow=config.startAt+1000;
  let holdHero=false,releaseHero,heroRequested;
  const f=await createFixture({productionHtml:true,
    assetDelay:async url=>{if(holdHero&&url===hero){heroRequested?.();await new Promise(resolve=>{const previous=releaseHero;releaseHero=()=>{previous?.();resolve();};});}},
    registerApi(app,{db,verifyToken}){
      require('../tactical-combat-api.cjs')(app,{resolve:()=>({db}),verify:async req=>(await verifyToken(String(req.get('authorization')||'').replace(/^Bearer /,''))).uid});
      const opts={resolve:()=>({db,auth:{verifyIdToken:verifyToken}}),clock:()=>eventNow,env};
      for(const action of ['status','collection'])app.get('/api/launch-celebration/'+action,createHandler(action,opts));
      for(const action of ['admin','solo','redeem','appearance','profile','trial-start','trial-action'])app.post('/api/launch-celebration/'+action,createHandler(action,opts));
    }
  });
  let browser,context;
  try{
    await Store.configRef(f.db).set({...config,publishedAt:config.startAt-1});
    for(const uid of ['u1','u2']){
      const ref=f.db.doc('users/'+uid),p=(await ref.get()).data();
      await ref.set({...p,isAdmin:uid==='u2',storyProgressV1:{gender:'female'},stats:{...p.stats,totalScore:120,realmDungeonGateV1:{manualPromotion:true,highestScore:120}}});
      await f.db.doc('tacticalManuals/'+uid).set({version:3,weaponIds:['sword-wind','body-rock'],books:{'sword-wind':{exp:1080},'body-rock':{exp:1080}}});
    }
    await new Promise(resolve=>f.server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+f.server.address().port;
    for(const [url,file] of [['/','stage.html'],['/app.html','index.html']]){
      const res=await fetch(base+url);assert.equal(res.status,200);
      assert.deepEqual(Buffer.from(await res.arrayBuffer()),fs.readFileSync(path.join(publicDir,file)),file+' must be byte-identical');
    }
    browser=await require('playwright')[engine].launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox'],...(process.env.TACTICAL_CHROMIUM?{executablePath:process.env.TACTICAL_CHROMIUM}:{})}:{})});
    fs.mkdirSync(out,{recursive:true});
    for(const uid of ['u1','u2']){
      context=await browser.newContext({viewport:{width:1180,height:820},deviceScaleFactor:1,hasTouch:true,isMobile:true,ignoreHTTPSErrors:true});
      // Only identity SDK is replaced. Allow the actual production CDN assets;
      // no external database, auth, AI or other production network requests.
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin===base)return route.continue();
        if(url.hostname==='cdn.tailwindcss.com'&&tailwind)return route.fulfill({status:200,contentType:'application/javascript',body:tailwind});
        const sdk=/^\/firebasejs\/10\.7\.1\/firebase-(app|auth|firestore)\.js$/.exec(url.pathname);
        if(url.hostname==='www.gstatic.com'&&sdk){
          const response=await context.request.get(base+'/test-sdk/'+sdk[1]+'.js');
          return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:await response.body()});
        }
        if(['cdn.tailwindcss.com','cdn.jsdelivr.net','cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)&&route.request().method()==='GET')return route.continue();
        return route.abort();
      });
      const page=await context.newPage(),errors=[],loads=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.on('response',response=>{if(response.url().startsWith(base)&&response.status()>=400&&/\.(webp|png|css|js)(\?|$)/.test(response.url()))loads.push(response.url()+' '+response.status());});
      await page.addInitScript(()=>{
        if(location.pathname!=='/app.html')return;
        const seen={first:null,curtain:false};
        window.__productionHomeAudit=seen;
        window.addEventListener('xiuxian:startup-cloud-transition-completed',()=>{seen.curtain=true;});
        const observer=new MutationObserver(()=>{
          const home=document.querySelector('#page-home.active-page:not(.hidden)');
          if(!home||seen.first)return;
          seen.first={images:[...home.querySelectorAll('.home-action-art')].map(img=>({src:img.getAttribute('src'),complete:img.complete,width:img.naturalWidth,decoded:window.QAHomeEntryArt?.has(img.getAttribute('src'))===true})),sceneReady:window.QAHomeEntryArt?.has('/assets/home-v2/portal-bamboo-320.webp')===true&&window.QAHomeEntryArt?.has('/assets/home-v2/portal-ring.svg')===true,heroReady:window.QAHomeEntryArt?.has('/assets/launch-celebration/hero-landscape.webp')===true};
          observer.disconnect();
        });
        observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
      });
      // Real HTTP delay, not a mock image or a Playwright route/unroute race.
      holdHero=true;
      const requested=new Promise(resolve=>{heroRequested=resolve;});
      const nav=page.goto(base+'/?testUser='+uid,{waitUntil:'commit'});
      await nav;
      let timer;
      try{await Promise.race([requested,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('production hero was not requested before home')),30000);})]);}
      finally{clearTimeout(timer);}
      const frame=page.frameLocator('#game-frame');
      try{assert.equal(await frame.locator('#page-home.active-page:not(.hidden)').count(),0,'home revealed before image response');}
      finally{holdHero=false;releaseHero?.();releaseHero=null;}
      // A fresh browser must finish the actual introductory overlay before
      // reaching the title. Exercise both manual progression and skip.
      const intro=frame.locator('#qy-project-intro');
      await intro.waitFor({timeout:30000});
      assert.equal(await frame.locator('#qy-title-screen').count(),0,'title mounted before introduction finished');
      if(uid==='u1'){
        for(let scene=1;scene<=7;scene++){
          const ready=frame.locator('#qy-project-intro[data-scene="'+scene+'"][data-phase="ready"]');
          await ready.waitFor({timeout:15000});
          assert.ok(await ready.locator('[data-intro-next]').isEnabled());
          await ready.locator('[data-intro-next]').click();
        }
      }else{
        await intro.locator('[data-intro-skip]').click();
      }
      await intro.waitFor({state:'detached',timeout:15000});
      assert.equal(await frame.locator('body').evaluate(body=>body.ownerDocument.defaultView.localStorage.getItem('qingyun:project-intro:v1')),'seen');
      const title=frame.getByRole('dialog',{name:'青雲問道'});
      await title.waitFor({timeout:30000});
      assert.equal(await frame.locator('#game-startup-gate').isVisible(),false,'loading stays behind the title');
      assert.equal(await frame.locator('#page-home.active-page:not(.hidden)').count(),0,'preload must wait for player entry');
      await title.getByRole('button',{name:'踏入青雲',exact:true}).click();
      await title.waitFor({state:'detached',timeout:90000});
      await frame.locator('#page-home.active-page:not(.hidden)').waitFor({timeout:90000});
      await frame.locator('#game-startup-gate').waitFor({state:'detached',timeout:90000});
      await frame.locator('body').evaluate(async body=>{await body.ownerDocument.fonts.ready;});
      const audit=await frame.locator('body').evaluate(body=>body.ownerDocument.defaultView.__productionHomeAudit);
      assert.equal(audit.first.heroReady,true,JSON.stringify(audit));
      assert.equal(audit.first.sceneReady,true,JSON.stringify(audit));
      assert.equal(audit.first.images.length,3);
      assert.ok(audit.first.images.every(i=>i.complete&&i.width>0&&i.decoded),JSON.stringify(audit));
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height});
        assert.equal(await frame.locator('#home-shortcuts [data-launch-entry]').isVisible(),true);
        const layers=frame.locator('#page-home .home-action-art');
        assert.equal(await layers.count(),3);
        const paint=await layers.evaluateAll(imgs=>imgs.map(img=>{
          const style=getComputedStyle(img),r=img.getBoundingClientRect(),p=img.parentElement.getBoundingClientRect();
          return {src:img.currentSrc,ready:img.complete&&img.naturalWidth>0,visible:style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0,position:style.position,w:r.width,h:r.height,pw:p.width,ph:p.height};
        }));
        assert.ok(paint.every(p=>p.ready),JSON.stringify(paint));
        const portrait=frame.locator('#sect-lobby-portrait:not([hidden])');
        await portrait.waitFor();
        assert.ok(await portrait.evaluate(el=>el.complete&&el.naturalWidth>0));
        assert.ok(await frame.locator('#btn-home-start').isVisible());
        const free=await frame.locator('#btn-home-start').boundingBox(),trial=await frame.locator('#gameplay-trial-entry').boundingBox();
        assert.ok(trial&&free&&trial.y>=free.y+free.height-1&&trial.height>=44,'Trial must be directly below free practice: '+JSON.stringify({free,trial,width,height}));
        const links=frame.locator('.sect-lobby-shortcuts button');
        assert.equal(await links.count(),4);
        for(const link of await links.all())assert.ok(await link.isVisible());
        await page.screenshot({path:path.join(out,engine+'-production-'+uid+'-home-'+width+'x'+height+'.png'),animations:'disabled'});
      }
      await page.setViewportSize({width:1180,height:820});
      const headerWasVisible=await frame.locator('.app-corner-header').isVisible();
      await frame.locator('#gameplay-trial-entry').click();
      await frame.locator('#qy-tower-menu').waitFor({state:'visible'});
      await frame.locator('#sect-back').click();
      await frame.locator('#page-home.active-page').waitFor();
      assert.equal(await frame.locator('#qy-tower-menu').isHidden(),true);
      await frame.locator('#sect-menu-open').click();
      await frame.locator('#sect-menu').getByRole('button',{name:'劇情',exact:true}).click();
      await frame.locator('#xiuxian-story-archive').waitFor();
      assert.equal(await frame.locator('#xiuxian-story-archive [data-story-chapter]').count(),2);
      await frame.locator('.story-archive-close').click();
      await frame.locator('#home-shortcuts [data-launch-entry] .home-action-art').waitFor();
      await frame.getByRole('button',{name:'開服慶典',exact:true}).click();
      const center=frame.locator('#page-launch-celebration.active-page');
      await center.locator('.launch-overview').waitFor({timeout:30000});
      assert.ok(await center.evaluate((el,hero)=>getComputedStyle(el).backgroundImage.includes(hero),hero));
      const lanterns=center.locator('.launch-festival-lantern');
      assert.equal(await lanterns.count(),5);
      assert.equal(await center.locator('.launch-festival-lanterns:not(.launch-lanterns-distant) .launch-festival-lantern').count(),3);
      assert.equal(await center.locator('.launch-lanterns-distant .launch-festival-lantern').count(),2);
      assert.ok((await lanterns.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).animationName))).every(name=>name==='festival-lantern'));
      assert.ok((await center.locator('.launch-lanterns-distant .launch-festival-lantern').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).animationDuration))).every(duration=>duration==='7s'));
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.ok((await lanterns.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).animationName))).every(name=>name==='none'));
      await page.emulateMedia({reducedMotion:'no-preference'});
      assert.equal(await center.locator('.launch-activity-nav button').count(),7);
      assert.equal(await frame.locator('#bottom-nav').isHidden(),true);
      assert.equal(await frame.locator('.app-corner-header').isHidden(),true);
      await center.locator('.launch-overview img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      await page.screenshot({path:path.join(out,engine+'-production-'+uid+'-celebration.png'),animations:'disabled'});
      await center.getByRole('button',{name:'前往開山寶閣'}).click();
      const shop=frame.locator('#page-launch-shop.active-page');
      await shop.locator('.launch-featured').waitFor();
      await shop.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
      if(uid==='u2'){
        // Admin preview has a separate real self-only wallet since the full
        // admin celebration feature was introduced. Test exact eligibility,
        // plus denial of the ordinary player redemption route and no writes
        // from merely opening the shop; dedicated browser tests exercise purchase.
        const expected=Store.preview({...config,publishedAt:config.startAt-1},'earning',eventNow);
        const buttons=await shop.locator('[data-launch="buy"]').evaluateAll(nodes=>nodes.map(n=>({id:n.dataset.value,disabled:n.disabled})));
        assert.equal(buttons.length,expected.products.length);
        assert.equal(new Set(buttons.map(n=>n.id)).size,expected.products.length);
        for(const item of expected.products){
          const actual=buttons.find(n=>n.id===item.id);assert.ok(actual,item.id);
          assert.equal(actual.disabled,!(item.eligible&&item.bought<item.limit&&item.price<=expected.balance),item.id);
        }
        assert.ok(buttons.every(n=>!n.disabled),'fresh admin private wallet supports every configured item');
        await assert.rejects(Store.transact(f.db,uid,'redeem',{id:expected.products[0].id,requestId:'admin-normal-route-denied'},eventNow,env),{status:403});
        assert.equal((await Store.playerRef(f.db,uid).get()).exists,false,'preview and rejected ordinary redemption do not write');
      }
      await page.screenshot({path:path.join(out,engine+'-production-'+uid+'-shop.png'),animations:'disabled'});
      assert.equal(await frame.locator('#sect-back').isVisible(),false);
      await shop.getByRole('button',{name:'返回慶典',exact:true}).click();
      await center.getByRole('button',{name:'開山試煉',exact:true}).click();
      await center.getByRole('button',{name:'進入青雲祖庭'}).click();
      const trial=frame.locator('#page-launch-trial.active-page');
      const warm=await frame.locator('body').evaluate(async body=>{
        const win=body.ownerDocument.defaultView;
        const [styles,sprites]=await win.preloadTacticalBattle({ancestral:true});
        return {styles,sprites,script:typeof win.openTacticalCombat,root:body.querySelector('#tactical-combat')?.hidden??true};
      });
      assert.equal(warm.script,'function');assert.equal(warm.root,true);
      assert.ok(warm.styles.every(Boolean),JSON.stringify(warm));
      assert.ok(warm.sprites.every(x=>x.ok)&&warm.sprites.some(x=>x.id==='ancestor-idle'),JSON.stringify(warm));
      const beforePlayer=(await f.db.doc('users/'+uid).get()).data();
      const beforeManual=(await f.db.doc('tacticalManuals/'+uid).get()).data();
      const beforePointer=(await f.db.doc('tacticalBattlePlayers/'+uid).get()).data();
      await trial.getByRole('button',{name:'開始挑戰',exact:true}).click();
      const battle=frame.locator('#tactical-combat:not([hidden])');
      await battle.locator('canvas').waitFor({timeout:30000});
      await battle.locator('[data-end]').waitFor();
      // Wait for the real intro camera, then acknowledge any actual bestiary
      // overlay. Enabled wheel buttons alone do not mean the overlay is gone.
      await frame.locator('#tactical-combat:not([data-dungeon-camera])').waitFor({timeout:30000});
      for(let i=0;i<8;i++){
        const modal=battle.locator('[data-modal]:not([hidden])');
        const ack=modal.locator('[data-intro-ack]');
        if(await ack.isVisible()){await ack.click();await page.waitForTimeout(300);continue;}
        if(await modal.isVisible())throw Error('Unexpected battle overlay: '+await modal.innerText());
        break;
      }
      await battle.locator('[data-modal]').waitFor({state:'hidden',timeout:20000});
      await battle.locator('[data-end]:enabled').waitFor({timeout:20000});
      assert.match(await battle.locator('[data-actors]').innerText(),/祖庭領主.*祖庭劍靈/s);
      assert.equal(await trial.locator('.launch-board').count(),0);
      assert.equal(await battle.locator('[data-quiz]').isVisible(),true);
      const pointer=(await f.db.doc('tacticalBattlePlayers/'+uid).get()).data();
      if(uid==='u1'){
        const roomId=pointer.roomIds['launch-dungeon'];
        const before=(await f.db.doc('tacticalBattleRooms/'+roomId).get()).data();
        assert.equal(before.actors.length,3);assert.equal(before.actors[0].stamina,2);
        assert.deepEqual(before.actors[0].manualWeaponIds,['sword-wind','body-rock']);
        await battle.locator('[data-end]').click();
        await battle.locator('[data-turn]').filter({hasText:'第 2 回合'}).waitFor({timeout:20000});
        const after=(await f.db.doc('tacticalBattleRooms/'+roomId).get()).data();
        assert.equal(after.turn,2);assert.ok(after.actors[0].stamina<10);
        assert.equal(pointer.roomIds['weapon-dungeon'],beforePointer?.roomIds?.['weapon-dungeon']);
      }else{
        await battle.locator('[data-quiz]:enabled').click();
        await battle.locator('[data-end]:enabled').waitFor({timeout:20000});
        await battle.locator('[data-end]').click();
        await battle.locator('[data-turn]').filter({hasText:'第 2 回合'}).waitFor({timeout:20000});
        assert.deepEqual((await f.db.doc('users/'+uid).get()).data(),beforePlayer);
        assert.deepEqual((await f.db.doc('tacticalManuals/'+uid).get()).data(),beforeManual);
        assert.deepEqual((await f.db.doc('tacticalBattlePlayers/'+uid).get()).data(),beforePointer);
      }
      await page.screenshot({path:path.join(out,engine+'-production-'+uid+'-ancestral.png'),animations:'disabled'});
      await battle.locator('[data-close]').click();
      assert.equal(await frame.locator('#sect-back').isVisible(),false);
      await trial.getByRole('button',{name:'返回慶典',exact:true}).click();
      await center.getByRole('button',{name:'返回宗門',exact:true}).click();
      await frame.locator('#page-home.active-page').waitFor();
      assert.equal(await frame.locator('#bottom-nav').isVisible(),false);
      assert.equal(await frame.locator('#sect-menu-open').isVisible(),true);
      assert.equal(await frame.locator('.app-corner-header').isVisible(),headerWasVisible);
      assert.deepEqual(loads,[],'production asset responses');
      assert.deepEqual(errors,[],'uncaught production browser errors');
      if(uid==='u2')assert.equal((await Store.playerRef(f.db,uid).get()).exists,false,'admin preview must not create event progress');
      await context.close();context=null;
      console.log(engine+' '+uid+': byte-identical production startup, first home, six sizes, festival and shop passed');
    }
  }finally{holdHero=false;releaseHero?.();if(context)await context.close();if(browser)await browser.close();await f.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
