'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const engines = require('playwright');
const { setup } = require('../tests/helpers/d1-db.cjs');
const Rules = require('../launch-celebration-rules.cjs');
const Store = require('../launch-celebration-store.cjs');
const { createHandler } = require('../launch-celebration-api.cjs').__test;
const { PROJECT_IDS } = require('../firebase-admin-projects.cjs');

const sprites = path.resolve(__dirname, '../public');
const index = fs.readFileSync(path.join(sprites, 'index.html'), 'utf8');
const shortcuts = index.match(/<div class="home-shortcut-column"[^>]*>[\s\S]+?<\/div>/)[0];
const sections = index.match(/<section id="page-launch-[^>]+><\/section>/g).join('');
const earlyArt=index.match(/<script id="home-entry-art-preload">[\s\S]*?<\/script>/)[0];
const start = Rules.draft({ startDate: '2027-01-01' });
const uid = 'browser-player';
const env = { LAUNCH_CELEBRATION_ENABLED: '1', NODE_ENV: 'test' };

const html = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${earlyArt}
<link rel="stylesheet" href="/styles/home-wireframe.css"><link rel="stylesheet" href="/styles/player-profile.css">
<link rel="stylesheet" href="/styles/content-format.css"><link rel="stylesheet" href="/styles/launch-celebration.css"><link rel="stylesheet" href="/styles/wardrobe-page.css"><style>
*{box-sizing:border-box}body{margin:0;background:#172b22;color:ivory}body .hidden{display:none!important}
main{height:100vh;overflow:auto}button{background:none} [hidden]{display:none!important}
</style><body class="ui-cleanup xianxia-theme"><header class="app-corner-header">宗門標題<span data-launch-own-title hidden></span></header><main>
<section class="page-section hidden" id="page-home"><div class="home-layout">
 <div class="home-profile-column">宗門<span data-launch-own-title hidden></span><span data-launch-player-title="peer-title" hidden></span><span data-launch-player-title="peer-invalid" hidden></span></div><div class="home-trial-column">問道試煉</div>
 ${shortcuts}</div>
<button id="open-admin" onclick="switchToPage('page-admin')">管理</button></section>
${sections}
<section id="page-admin" class="page-section hidden"><h2>管理後台</h2>
<section id="admin-launch-celebration" data-admin-section-title="慶典營運" hidden></section></section></main><nav id="bottom-nav">主要導覽</nav>
<script>
window.__wardrobePlayer={uid:'${uid}',isAdmin:false,stats:{},equipped:{avatar:'',frame:''}};
window.getCurrentUserData=()=>window.__wardrobePlayer;
window.loadOwnedWardrobeItems=async()=>[
  {id:'fixture-avatar',type:'avatar',name:'測試頭像',value:'/assets/launch-celebration/guardian-portrait.webp'},
  {id:'fixture-frame',type:'frame',name:'測試頭像框',value:'/assets/launch-celebration/frame-first-light.png'}
];
window.equipOwnedWardrobeItem=async(type,id)=>{
  const items=await window.loadOwnedWardrobeItems(),row=items.find(i=>i.id===id&&i.type===type);
  if(id&&!row)return false;
  window.__wardrobePlayer.equipped[type]=row?.value||'';return true;
};
window.QADialogs={confirmAction:async()=>true};
window.openTacticalCombat=async(mode,options)=>{window.__launchHandoff={mode,options};};
window.addEventListener('xiuxian:launch-art-warmup',event=>{window.__launchWarmup=event.detail;});
window.switchToPage=id=>{
  document.querySelectorAll('.page-section').forEach(el=>{
    el.classList.toggle('active-page',el.id===id);el.classList.toggle('hidden',el.id!==id);
  });
  document.querySelector('main').scrollTo(0,0);
  window.dispatchEvent(new CustomEvent('xiuxian:page-switched',{detail:{pageId:id}}));
};
window.QAHomeEntryArt.ready.then(result=>{
  window.__firstHomeArt=result;
  window.switchToPage('page-home');
});
</script>
<script src="/cultivation/admin-panel-collapsible.js"></script>
<script src="/cultivation/manual-rules.js"></script><script src="/cultivation/weapon-presentation.js"></script>
<script type="module" src="/cultivation/launch-celebration.js"></script></body></html>`;

async function run(name, options = {}) {
  const { db } = setup();
  await db.doc('launchCelebrationPlayers/peer-title').set({eventId:Rules.ID,collection:{'qingyun-builder':{category:'title'}},selected:{title:'qingyun-builder'}});
  await db.doc('launchCelebrationPlayers/peer-invalid').set({eventId:Rules.ID,collection:{},selected:{title:'qingyun-builder'}});
  await db.doc('users/' + uid).set({uid,isAdmin:false,stats:{gold:0,realmDungeonGateV1:{manualPromotion:true,highestScore:120}}});
  await db.doc('tacticalManuals/'+uid).set({books:{'sword-wind':{exp:1080}},weaponIds:['sword-wind',null]});
  let adminMode=false;
  const setAdmin=async value=>{adminMode=value;await db.doc('users/'+uid).set({isAdmin:value},{merge:true});};
  await Store.configRef(db).set({...start,publishedAt:start.startAt-1});
  await db.doc('launchCelebrationTesters/'+uid).set({verifiedAt:start.startAt-2,evidence:'browser fixture'});
  const totals = db.doc(`launchCelebrationTotals/${Rules.ID}-0`);
  let now = start.startAt + 1000;
  const auth={ verifyIdToken:async token=>{
    assert.equal(token,'fixture-token');
    return {uid,aud:PROJECT_IDS.A,iss:'https://securetoken.google.com/'+PROJECT_IDS.A};
  }};
  const app = express();
  app.use(express.json());
  app.get('/',(req,res)=>res.type('html').send(adminMode?html.replace('isAdmin:false,stats:{}','isAdmin:true,stats:{}'):html));
  app.get('/cultivation/data/project-repository.js',(req,res)=>res.type('js').send(`
    export const getMainUser=()=>({uid:'${uid}'});
    export const authenticatedMainFetch=(url,init={})=>fetch(url,{...init,headers:{Authorization:'Bearer fixture-token','Content-Type':'application/json'}});
  `));
  for(const action of ['status','collection'])
    app.get('/api/launch-celebration/'+action,createHandler(action,{resolve:()=>({db,auth}),clock:()=>now,env}));
  for(const action of ['admin','redeem','appearance','profile','trial-start','trial-action'])
    app.post('/api/launch-celebration/'+action,createHandler(action,{resolve:()=>({db,auth}),clock:()=>now,env}));
  app.use(express.static(sprites));
  const server=await new Promise(resolve=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener));});
  let browser;
  try{
    browser=await engines[name].launch({headless:true,...options});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const decodedFiles=locator=>locator.evaluateAll(images=>Promise.all(images.map(async img=>{
      await img.decode();
      return new URL(img.currentSrc||img.src).pathname.split('/').at(-1);
    })));
    const checkBackground=async (locator,file)=>{
      await locator.waitFor();
      // Wait for the actual expected artwork, not merely the presence of a
      // hero element: a status refresh may replace the announcement hero.
      await page.waitForFunction(({selector,file})=>{
        const el=document.querySelector(selector);
        return !!el&&getComputedStyle(el).backgroundImage.includes('/'+file);
      },{selector:await locator.evaluate(el=>{
        const page=el.closest('.page-section');
        const cls=Array.from(el.classList).find(name=>name.startsWith('launch-')||name==='celebration-entry');
        return page&&cls?'#'+page.id+' .'+cls:el.id?'#'+el.id:'.'+cls;
      }),file});
      const css=await locator.evaluate(el=>getComputedStyle(el).backgroundImage);
      const src=css.match(/url\("?([^"\)]+)"?\)/)?.[1];
      assert.ok(src?.endsWith('/'+file),css);
      await page.evaluate(async url=>{const img=new Image();img.src=url;await img.decode();},src);
    };
    const warmRequests=[];
    page.on('request',req=>{if(req.url().includes('/assets/launch-celebration/'))warmRequests.push(new URL(req.url()).pathname.split('/').at(-1));});
    // Cold cache: withhold a critical scene response, ensure home is not revealed
    // before the actual image has decoded, then release the same request.
    let releaseHero,heroRequested,heroContinued;
    const continued=new Promise(resolve=>{heroContinued=resolve;});
    const held=new Promise(resolve=>{releaseHero=resolve;});
    const requested=new Promise(resolve=>{heroRequested=resolve;});
    const heroRoute='**/assets/home-v2/portal-bamboo-320.webp';
    await page.route(heroRoute,async route=>{heroRequested();await held;await route.continue();heroContinued();});
    const navigation=page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
    await requested;await navigation;
    assert.equal(await page.locator('#page-home').isHidden(),true);
    releaseHero();await continued;// Released route remains registered; future requests proceed immediately.
    await page.locator('[data-launch-entry][data-launch-phase=earning]').waitFor();
    const first=await page.evaluate(()=>window.__firstHomeArt);
    assert.equal(first.timedOut,false);
    assert.equal(first.total,3,'only the three first-frame scene assets block startup');
    for(const file of ['sect-portrait-540.webp','portal-bamboo-320.webp','portal-ring.svg'])
      assert.ok(first.ready.includes('/assets/home-v2/'+file),file);
    const layers=page.locator('#page-home .home-action-art');
    assert.equal(await layers.count(),3);
    assert.deepEqual(await decodedFiles(layers),['action-meditation.webp','action-learning.webp','hero-landscape.webp']);
    for(const layer of await layers.all()){
      const paint=await layer.evaluate(el=>{const css=getComputedStyle(el),rect=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();return {visible:css.display!=='none'&&css.visibility==='visible'&&Number(css.opacity)>0,position:css.position,width:rect.width,height:rect.height,parentWidth:parent.width,parentHeight:parent.height,mask:css.maskImage||css.webkitMaskImage};});
      assert.ok(paint.visible&&paint.position==='absolute'&&paint.width>0&&paint.height>0&&Math.abs(paint.width-paint.parentWidth)<=4&&Math.abs(paint.height-paint.parentHeight)<=4&&paint.mask.includes('gradient'),JSON.stringify(paint));
    }
    // Startup intentionally loads only the visible celebration tile. Verify
    // the group's actual decoded assets after each user-intent navigation.
    const overviewArt=['hero-landscape.webp','seal-mark.webp',...['login','daily','starter','realm','community','trial'].map(x=>'activity-'+x+'.webp'),'promo-seals.webp'];
    const communityArt=Array.from({length:5},(_,i)=>'community-stage-'+(i+1)+'.webp');
    const shopArt=['shop-portrait.webp','promo-collection.webp','founder-sword.webp','skin-liuguang.webp','skin-zhenyue.webp','skin-zhuxing.webp','frame-first-light.png','title-first-disciple.webp','title-path-begins.webp','title-builder.webp','title-pioneer.webp','founder-token.webp','/assets/items/gold.webp','/assets/items/weapon-dungeon-ticket.webp'];
    const trialArt=['ancestral-hall-entry.webp','guardian-portrait.webp','ancestral-hall-board.webp','guardian-idle.webp','guardian-windup.webp','guardian-attack.webp','qingyun-cut-cloud.webp','qingyun-return-wind.webp','qingyun-open-sky.webp'];
    const waitDecodedGroup=async files=>{
      const expected=files.map(file=>file.startsWith('/')?file:'/assets/launch-celebration/'+file);
      await page.waitForFunction(expected=>{
        const warm=window.__launchWarmup;
        return !!warm&&expected.every(url=>warm.ready.includes(url))&&warm.active===0&&warm.pending===0;
      },expected,{timeout:45000});
      const warmed=await page.evaluate(()=>window.__launchWarmup);
      assert.deepEqual(warmed.failed,[]);
      return warmed;
    };
    const initialWarm=await waitDecodedGroup(overviewArt.slice(0,2));
    assert.deepEqual(initialWarm.ready.slice().sort(),overviewArt.slice(0,2).map(file=>'/assets/launch-celebration/'+file).sort());
    assert.equal(initialWarm.total,new Set([...overviewArt,...communityArt,...shopArt,'shop-landscape.webp',...trialArt]).size);
    assert.equal(await page.locator('#page-home').isVisible(),true);
    // The home fixture intentionally displays a peer's builder title, so its image
    // is a visible home resource rather than speculative shop prefetch.
    for(const file of [...communityArt,...shopArt,...trialArt].filter(file=>!file.startsWith('/')&&file!=='title-builder.webp'))
      assert.ok(!warmRequests.includes(file),'unvisited activity must not preload: '+file);
    for(const viewport of [{width:320,height:568},{width:390,height:844},{width:699,height:900},{width:820,height:1180},{width:780,height:430},{width:1280,height:720}]){
      await page.setViewportSize(viewport);
      await page.waitForFunction(()=>{
        const entry=document.querySelector('[data-launch-entry]');
        const home=entry.closest('.home-layout');
        const learning=home.querySelector('[data-home-action=learning]');
        const l=learning.getBoundingClientRect(),actual=entry.getBoundingClientRect();
        return entry.previousElementSibling===learning&&entry.parentElement===learning.parentElement
          &&actual.top>=l.bottom-1&&actual.top-l.bottom<=12
          &&Math.abs(actual.left-l.left)<=1&&Math.abs(actual.width-l.width)<=1
          &&actual.height>=l.height+20&&actual.height<=l.height+36
          &&actual.left>=0&&actual.right<=window.innerWidth+1;
      });
      assert.equal(await page.locator('[data-launch-entry]').count(),1);
      await checkBackground(page.locator('[data-launch-entry]'),'hero-landscape.webp');
      assert.deepEqual(await decodedFiles(page.locator('[data-launch-entry] img')),['seal-mark.webp','hero-landscape.webp']);
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('[data-launch-entry]').click();
    const center=page.locator('#page-launch-celebration');
    await checkBackground(center.locator('.launch-hero'),'hero-landscape.webp');
    await waitDecodedGroup(overviewArt);
    assert.equal(await page.locator('#bottom-nav').isHidden(),true);
    assert.equal(await page.locator('.app-corner-header').isHidden(),true);
    const full=await page.locator('main').boundingBox();
    assert.ok(Math.abs(full.x)<=1&&Math.abs(full.y)<=1&&Math.abs(full.width-390)<=1&&Math.abs(full.height-844)<=1);
    assert.deepEqual(await decodedFiles(center.locator('.launch-overview img')),
      ['login','daily','starter','realm','community','trial'].map(name=>`activity-${name}.webp`));
    assert.equal(await center.locator('.launch-activity-nav button').count(),7);
    assert.equal(await center.locator('.launch-overview button').count(),6);
    assert.equal(await center.locator('.launch-card-track').count(),6);
    assert.match(await center.locator('.launch-overview [data-value=login]').innerText(),/1\/7 日/);
    assert.match(await center.locator('.launch-overview [data-value=trial]').innerText(),/0\/3 階/);
    const schedule=center.locator('.launch-public-schedule');
    await schedule.waitFor();
    assert.equal(await schedule.locator('span').count(),3);
    assert.match(await schedule.innerText(),/台灣時間/);
    assert.match(await schedule.innerText(),/令印取得截止/);
    assert.match(await schedule.innerText(),/寶閣兌換截止/);
    const clock=center.locator('[data-festival-countdown]');
    await clock.waitFor();
    const firstClock=await clock.innerText();
    assert.match(firstClock,/\d+ 日 \d\d:\d\d:\d\d/);
    await page.waitForFunction(initial=>document.querySelector('[data-festival-countdown]')?.textContent!==initial,firstClock);
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await center.locator('.launch-festival-mist').evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await center.getByRole('button',{name:'繼續修行',exact:true}).click();
    assert.equal(await center.locator('.launch-content').getAttribute('data-activity'),'daily');
    assert.equal(await center.locator('[data-festival-countdown]').count(),0);
    await center.getByRole('button',{name:'慶典總覽',exact:true}).click();
    const screenshotDir=process.env.LAUNCH_SCREENSHOT_DIR;
    const capture=async label=>{
      if(!screenshotDir)return;
      fs.mkdirSync(screenshotDir,{recursive:true});
      await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.querySelectorAll('.active-page img')).filter(img=>!img.hidden).map(img=>img.decode().catch(()=>{})));});
      await page.screenshot({path:path.join(screenshotDir,name+'-'+label+'.png'),animations:'disabled'});
    };
    for(const [width,height] of [[320,568],[390,844],[820,1180],[1180,820],[1280,720],[780,430]]){
      await page.setViewportSize({width,height});
      const layout=await center.evaluate(el=>{
        const footer=el.querySelector('.launch-bottom'),cards=el.querySelector('.launch-overview'),main=el.closest('main');
        return {gap:footer.getBoundingClientRect().top-cards.getBoundingClientRect().bottom,
          position:getComputedStyle(footer).position,overflow:main.scrollWidth-main.clientWidth,
          cards:cards.children.length,header:el.querySelector('.launch-title-lockup h2').getBoundingClientRect().width};
      });
      assert.equal(layout.cards,6);
      assert.ok(layout.gap>=0&&layout.position!=='sticky'&&layout.position!=='fixed',JSON.stringify(layout));
      assert.ok(layout.overflow<=1&&layout.header>0,JSON.stringify(layout));
      assert.match(await center.locator('.launch-treasure-cta').evaluate(el=>getComputedStyle(el).backgroundImage),/gradient/);
      assert.equal(await center.locator('.launch-treasure-cta').evaluate(el=>getComputedStyle(el).color),'rgb(54, 39, 19)');
      if(width===1180||width===390){await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('overview-'+width);}
    }
    await page.setViewportSize({width:390,height:844});
    await center.getByRole('button',{name:'青雲共築',exact:true}).click();
    await waitDecodedGroup(communityArt);
    assert.deepEqual(await decodedFiles(center.locator('.launch-stage-thumb')),
      [1,2,3,4,5].map(stage=>`community-stage-${stage}.webp`));
    assert.deepEqual(await decodedFiles(center.locator('.launch-community-scene img')),['community-stage-1.webp']);
    assert.equal(await center.locator('.launch-vein-node').count(),5);
    assert.equal(await center.locator('.launch-vein[data-completed="0"]').count(),1);
    assert.equal(await center.locator('.launch-vein-node[data-state="next"]').count(),1);
    assert.match(await center.locator('.launch-vein-phase').innerText(),/靈脈沉寂/);
    assert.equal(await center.getByRole('button',{name:'前往問道 · 匯聚靈氣'}).isEnabled(),true);
    for(const [width,height] of [[320,568],[390,844],[820,1180],[1180,820],[1280,720],[780,430]]){
      await page.setViewportSize({width,height});
      const layout=await center.locator('.launch-vein').evaluate(el=>{
        const main=el.closest('main'),scene=el.querySelector('.launch-vein-scene'),path=el.querySelector('.launch-vein-path');
        return {overflow:main.scrollWidth-main.clientWidth,scene:scene.getBoundingClientRect().width,
          width:el.getBoundingClientRect().width,columns:getComputedStyle(path).gridTemplateColumns.split(' ').length};
      });
      assert.ok(layout.overflow<=1&&layout.scene<=layout.width+1,JSON.stringify(layout));
      assert.equal(layout.columns,width<=950?1:5);
      if(width===1180||width===390){await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('community-'+width);}
    }
    await page.setViewportSize({width:390,height:844});
    await center.getByRole('button',{name:'七日仙緣',exact:true}).first().click();
    assert.match(await center.innerText(),/累計登入 1 \/ 7 日/);
    assert.equal(await center.locator('.launch-tabs').evaluate(el=>getComputedStyle(el).flexDirection),'row');
    const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
    assert.equal(await noOverflow(),true);
    await center.getByRole('button',{name:'前往開山寶閣'}).click();
    const shop=page.locator('#page-launch-shop');
    await checkBackground(shop.locator('.launch-shop-scene'),'shop-portrait.webp');
    await waitDecodedGroup(shopArt);
    assert.equal(await shop.locator('.launch-vault-group').count(),4);
    assert.equal(await shop.locator('.launch-treasure-feature').count(),1);
    assert.equal(await shop.locator('.launch-vault-slot').count(),10);
    assert.deepEqual(await decodedFiles(shop.locator('[data-item="weapon-dungeon-ticket"] img')),['weapon-dungeon-ticket.webp']);
    for(const [width,height] of [[320,568],[390,844],[820,1180],[1180,820],[1280,720],[780,430]]){
      await page.setViewportSize({width,height});
      const layout=await shop.locator('.launch-vault').evaluate(el=>{
        const main=el.closest('main'),grid=el.querySelector('[data-shelf=appearance] .launch-catalog'),feature=el.querySelector('.launch-treasure-feature');
        return {overflow:main.scrollWidth-main.clientWidth,width:el.getBoundingClientRect().width,
          columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
          feature:getComputedStyle(feature).gridTemplateColumns.split(' ').length,
          slotsFit:Array.from(grid.children).every(slot=>slot.scrollWidth<=slot.clientWidth+1)};
      });
      assert.ok(layout.overflow<=1&&layout.slotsFit,JSON.stringify(layout));
      assert.equal(layout.columns,width<=850?2:4);
      assert.equal(layout.feature,width<=600?1:2);
      if(width===390){await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('shop-390');}
    }
    await shop.getByRole('button',{name:'武器外觀',exact:true}).click();
    assert.equal(await shop.locator('.launch-vault-slot').count(),3);
    assert.deepEqual(await shop.locator('.launch-vault-kind').allTextContents(),['流風靈劍專用','玄嶽圖騰專用','牽星靈弓專用']);
    assert.equal(await shop.locator('.launch-treasure-feature').count(),0);
    await shop.getByRole('button',{name:'全部',exact:true}).click();
    await page.setViewportSize({width:1100,height:680});
    await checkBackground(shop.locator('.launch-shop-scene'),'shop-landscape.webp');
    await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('shop-1100');
    await page.setViewportSize({width:390,height:844});
    await shop.getByText('限定收藏揭曉',{exact:true}).click();
    const poster=shop.locator('.launch-shelf-promo img');
    await poster.scrollIntoViewIfNeeded();
    assert.deepEqual(await decodedFiles(poster),['promo-collection.webp']);
    assert.match(await poster.getAttribute('alt'),/青雲・流風、青雲・玄嶽、青雲・牽星/);
    await shop.getByText('限定收藏揭曉',{exact:true}).click();
    assert.deepEqual(await decodedFiles(shop.locator('.launch-title-art img')),
      ['title-first-disciple.webp','title-path-begins.webp','title-builder.webp']);
    await page.waitForFunction(expected=>{
      const images=Array.from(document.querySelectorAll('#page-launch-shop img'));
      return Object.entries(expected).every(([name,size])=>images.some(img=>
        new URL(img.currentSrc||img.src,location.href).pathname==='/assets/launch-celebration/'+name&&
        img.complete&&img.naturalWidth===size&&img.naturalHeight===size));
    },{
      'seal-mark.webp':256,'founder-sword.webp':1024,'founder-token.webp':512,'frame-first-light.png':512,
      'skin-liuguang.webp':1024,'skin-zhenyue.webp':1024,'skin-zhuxing.webp':1024
    });
    await shop.getByRole('button',{name:'頭像框',exact:true}).click();
    await shop.locator('[data-launch=buy]').click();
    await shop.getByText('兌換成功，獎勵已入帳。').waitFor();
    assert.match(await shop.innerText(),/已兌換/);
    assert.equal(await shop.locator('.launch-vault-slot[data-shop-state="sold"]').count(),1);
    assert.equal(await shop.locator('[data-launch=buy]').isDisabled(),true);
    assert.equal((await db.doc('launchCelebrationPlayers/'+uid).get()).data().spent,40);
    await page.evaluate(()=>window.openQingyunWardrobe());
    const profile=page.locator('#page-launch-wardrobe');
    await profile.locator('.launch-wardrobe').waitFor();
    assert.equal(await profile.evaluate(el=>el.classList.contains('launch-page')),false);
    assert.equal(await profile.locator('.launch-bar,.launch-title-lockup').count(),0);
    assert.equal(await profile.locator('.qy-wardrobe-equipped>div').count(),4);
    assert.equal(await profile.locator('.launch-wardrobe-preview').evaluate(el=>{
      const expected=getComputedStyle(document.documentElement).getPropertyValue('--qy-surface').trim();
      const probe=document.createElement('span');probe.style.backgroundColor=expected;document.body.append(probe);
      const same=getComputedStyle(el).backgroundColor===getComputedStyle(probe).backgroundColor;probe.remove();return same;
    }),true);
    // The current wardrobe has one route-level back button; the old
    // shop shortcut has been removed to keep the page focused on cosmetics.
    assert.equal(await profile.getByRole('button',{name:'雲間坊市'}).count(),0);
    assert.equal(await profile.getByRole('button',{name:'返回宗門'}).count(),1);
    assert.equal(await profile.locator('[data-sect-back-source=route]').count(),1);
    assert.equal(await profile.locator('.launch-wardrobe-group').count(),4);
    assert.equal(await profile.locator('.launch-wardrobe-group:visible').count(),1);
    assert.equal(await profile.locator('[data-wardrobe-group=avatar]').isVisible(),true);
    assert.equal(await profile.locator('a[href*="skill-simulator"]').count(),0);
    await profile.locator('[data-launch-wardrobe-id=fixture-avatar]').click();
    await profile.locator('.xpp-avatar>img[data-xpp-avatar][src*="guardian-portrait"]').waitFor();
    await profile.locator('[data-launch-wardrobe-id=fixture-avatar][aria-pressed=true]').waitFor();
    await profile.locator('[data-launch-wardrobe-slot=avatar][data-launch-wardrobe-id=""]').click();
    await profile.locator('[data-launch-wardrobe-slot=avatar][data-launch-wardrobe-id=""][aria-pressed=true]').waitFor();
    await profile.getByRole('button',{name:'稱號',exact:true}).click();
    await profile.locator('[data-launch-wardrobe-slot=title][data-launch-wardrobe-id=qingyun-pioneer]').click();
    const title=profile.locator('.launch-profile-title');
    await title.getByText('青雲先行者').waitFor();
    await profile.getByRole('button',{name:'返回宗門'}).click();
    await page.locator('#page-home [data-launch-own-title]').getByText('青雲先行者').waitFor();
    await page.evaluate(()=>{const node=document.createElement('span');node.dataset.launchPlayerTitle='peer-title';node.hidden=true;document.querySelector('#page-home').append(node);});
    await page.locator('#page-home [data-launch-player-title=peer-title]').last().getByText('青雲共築者').waitFor();
    assert.equal(await page.locator('[data-launch-player-title=peer-invalid]').isHidden(),true);
    await page.evaluate(()=>window.openQingyunWardrobe());
    await profile.locator('.launch-profile-title').getByText('青雲先行者').waitFor();
    await profile.getByRole('button',{name:'稱號',exact:true}).click();
    assert.deepEqual(await decodedFiles(title.locator('img')),['title-pioneer.webp']);
    await profile.locator('[data-launch-wardrobe-slot=title][data-launch-wardrobe-id=""]').click();
    await profile.locator('.launch-profile-title').waitFor({state:'detached'});
    assert.equal(await page.locator('#page-home [data-launch-own-title]').getAttribute('hidden'),'');
    await profile.locator('[data-launch-wardrobe-slot=title][data-launch-wardrobe-id=qingyun-pioneer]').click();
    await title.getByText('青雲先行者').waitFor();
    await profile.getByRole('button',{name:'頭像框',exact:true}).click();
    assert.equal(await profile.locator('.launch-wardrobe-group:visible').count(),1);
    await profile.locator('[data-launch-wardrobe-slot=frame][data-launch-wardrobe-id=qingyun-first-light]').click();
    const frameImage=profile.locator('.launch-profile-frame img');
    await frameImage.evaluate(img=>img.decode());
    const fit=await frameImage.evaluate(img=>{
      const avatar=img.closest('.xpp-avatar'),frame=img.getBoundingClientRect(),face=avatar.getBoundingClientRect();
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      return {overflow:getComputedStyle(avatar).overflow,frameWidth:frame.width,avatarWidth:face.width,
        centerAlpha:ctx.getImageData(canvas.width/2,canvas.height/2,1,1).data[3]};
    });
    assert.equal(fit.overflow,'visible');
    assert.ok(fit.frameWidth>fit.avatarWidth);
    assert.equal(fit.centerAlpha,0);
    await profile.locator('[data-launch-wardrobe-id=fixture-frame]').click();
    await profile.locator('.qy-wardrobe-standard-frame').waitFor();
    assert.equal(await profile.locator('.launch-profile-frame').count(),0);
    assert.equal(await profile.locator('[data-launch-wardrobe-id=fixture-frame]').getAttribute('aria-pressed'),'true');
    await profile.locator('[data-launch-wardrobe-slot=frame][data-launch-wardrobe-id=""]').click();
    await profile.locator('.launch-profile-frame').waitFor({state:'detached'});
    assert.equal(await profile.locator('.xpp-avatar').evaluate(el=>getComputedStyle(el).overflow),'hidden');
    assert.equal(await profile.locator('[data-launch-wardrobe-slot=frame][data-launch-wardrobe-id=""]').getAttribute('aria-pressed'),'true');
    assert.equal(await profile.locator('select').count(),0);
    const checkWardrobeGeometry=async()=>{
      const layout=await profile.evaluate(root=>{
        const tolerance=1.5, main=root.closest('main');
        const contains=(outer,inner)=>inner.left>=outer.left-tolerance&&inner.right<=outer.right+tolerance&&inner.top>=outer.top-tolerance&&inner.bottom<=outer.bottom+tolerance;
        const problems=[];
        for(const card of root.querySelectorAll('.launch-wardrobe-item')){
          if(!card.getClientRects().length)continue;
          const rect=card.getBoundingClientRect(),art=card.querySelector('.launch-wardrobe-art').getBoundingClientRect(),
            title=card.querySelector('strong').getBoundingClientRect(),status=card.querySelector('small').getBoundingClientRect();
          const img=card.querySelector('img')?.getBoundingClientRect();
          if(!contains(rect,art)||!contains(rect,title)||!contains(rect,status)||art.bottom>title.top+tolerance||title.bottom>status.top+tolerance||img&&!contains(art,img))
            problems.push(card.dataset.launchWardrobeId||'default');
        }
        return {problems,overflow:main.scrollWidth-main.clientWidth,header:root.querySelector('.qy-wardrobe-heading').getBoundingClientRect().top,mainTop:main.getBoundingClientRect().top};
      });
      assert.deepEqual(layout.problems,[],JSON.stringify(layout));
      assert.ok(layout.overflow<=1.5,JSON.stringify(layout));
      assert.ok(layout.header>=layout.mainTop-1.5,JSON.stringify(layout));
    };
    for(const [width,height] of [[320,568],[390,844],[768,1024],[820,1180],[1180,820],[1473,835]]){
      await page.setViewportSize({width,height});
      for(const label of ['頭像','稱號','頭像框','紀念信物']){
        await profile.getByRole('button',{name:label,exact:true}).click();
        assert.equal(await profile.locator('.launch-wardrobe-group:visible').count(),1);
        await profile.locator('.launch-wardrobe-group:visible .launch-wardrobe-item img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
        assert.ok(await profile.locator('.launch-wardrobe-layout').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await checkWardrobeGeometry();
      }
      await page.locator('main').evaluate(el=>{el.scrollTop=el.scrollHeight;});
      await checkWardrobeGeometry();
      await page.locator('main').evaluate(el=>{el.scrollTop=0;});
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(async owner=>{
      const publicCard=document.createElement('div');
      publicCard.innerHTML='<div class="xpp-avatar"><img data-xpp-avatar alt="" hidden></div><div class="xpp-identity"></div>';
      document.querySelector('#page-launch-wardrobe').append(publicCard);
      await window.QALaunchCelebration.decorateProfile(publicCard,owner,true,()=>true);
      if(publicCard.querySelector('[data-launch-profile]'))throw Error('duplicate wardrobe in profile');
      publicCard.remove();
    },uid);
    await page.evaluate(()=>switchToPage('page-launch-shop'));
    assert.deepEqual(await page.evaluate(async()=>{
      const {art}=window.QAWeaponPresentation;
      const urls=[art('sword-qingyun-founder'),art('sword-qingyun-founder',{detail:true})];
      return await Promise.all(urls.map(async url=>{const img=new Image();img.src=url;await img.decode();return img.naturalWidth;}));
    }),[1024,1024]);
    await shop.getByRole('button',{name:'返回慶典'}).click();
    assert.match(await center.innerText(),/累計登入 1 \/ 7 日/);
    await page.setViewportSize({width:1100,height:680});
    assert.equal(await center.locator('.launch-tabs').evaluate(el=>getComputedStyle(el).flexDirection),'column');
    assert.equal(await noOverflow(),true);
    await center.getByRole('button',{name:'開山試煉',exact:true}).click();
    await center.getByRole('button',{name:'進入青雲祖庭'}).click();
    const trial=page.locator('#page-launch-trial');
    await checkBackground(trial.locator('.launch-trial-poster'),'ancestral-hall-entry.webp');
    await waitDecodedGroup(trialArt);
    for(const file of [...overviewArt,...communityArt,...shopArt,...trialArt,'shop-landscape.webp'].filter(file=>!file.startsWith('/')))
      assert.ok(warmRequests.includes(file),'unrequested after visiting activity: '+file);
    assert.deepEqual(await decodedFiles(trial.locator('.launch-guardian-poster img')),['guardian-portrait.webp']);
    assert.equal(await trial.locator('[data-launch=start]').count(),1);
    assert.deepEqual(await trial.locator('.launch-trial-node strong').allTextContents(),['築基','金丹','化神']);
    assert.equal(await trial.locator('.launch-trial-node[data-locked=true]').count(),2);
    for(const [width,height] of [[320,568],[390,844],[820,1180],[1180,820],[1280,720],[780,430]]){
      await page.setViewportSize({width,height});
      assert.ok(await trial.locator('.launch-trial-world').evaluate(el=>el.closest('main').scrollWidth<=el.closest('main').clientWidth+1));
      if(width===390||width===1180){await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('trial-'+width);}
    }
    await trial.getByRole('button',{name:'開始挑戰',exact:true}).click();
    await page.waitForFunction(()=>window.__launchHandoff?.mode==='launch-dungeon');
    assert.deepEqual(await page.evaluate(()=>window.__launchHandoff.options),{stage:0,permanent:false,preview:false});
    assert.equal(await trial.locator('.launch-board').count(),0);
    assert.equal(await trial.locator('.launch-trial-node[data-stage="1"]').getAttribute('data-locked'),'true');
    await trial.getByRole('button',{name:'返回慶典'}).click();
    await center.getByRole('button',{name:'返回宗門'}).click();
    assert.equal(await page.locator('#bottom-nav').isVisible(),true);
    assert.equal(await page.locator('.app-corner-header').isVisible(),true);
    await setAdmin(true);
    await page.reload();
    await page.locator('#open-admin').click();
    await page.locator('[data-area=launch]').click();
    await page.getByRole('button',{name:/慶典營運.*點擊展開/}).click();
    const admin=page.locator('#admin-launch-celebration');
    await admin.getByText(/規則已鎖定/).waitFor();
    assert.equal(await admin.getByRole('button',{name:'儲存草稿'}).isDisabled(),true);
    await admin.getByPlaceholder('玩家 UID').fill(uid);
    await admin.getByRole('button',{name:'查詢',exact:true}).click();
    await admin.getByText('已讀取真實流水').waitFor();
    await setAdmin(false);
    now=start.earnEnd;
    await totals.set({answers:7999});
    await page.reload();
    await page.locator('[data-launch-entry][data-launch-phase=exchange]').waitFor();
    await checkBackground(page.locator('[data-launch-entry]'),'promo-seals.webp');
    assert.deepEqual(await decodedFiles(page.locator('[data-launch-entry] .home-action-art')),['promo-seals.webp']);
    await page.locator('[data-launch-entry]').click();
    await center.locator('.launch-hero.is-exchange').waitFor();
    await checkBackground(center.locator('.launch-hero'),'promo-seals.webp');
    await center.getByRole('button',{name:'青雲共築',exact:true}).click();
    assert.deepEqual(await decodedFiles(center.locator('.launch-community-scene img')),['community-stage-4.webp']);
    assert.equal(await center.locator('.launch-vein-node[data-state="reached"]').count(),4);
    assert.equal(await center.locator('.launch-vein-node[data-state="next"]').count(),1);
    assert.equal(await center.locator('.launch-vein-cta').count(),0);
    await totals.set({answers:8000});
    await page.reload();
    await page.locator('[data-launch-entry]').click();
    await center.getByRole('button',{name:'青雲共築',exact:true}).click();
    assert.deepEqual(await decodedFiles(center.locator('.launch-community-scene img')),['community-stage-5.webp']);
    assert.equal(await center.locator('.launch-vein-node[data-state="reached"]').count(),5);
    assert.equal(await center.locator('.launch-vein-node[data-state="next"]').count(),0);
    assert.match(await center.locator('.launch-vein-next').innerText(),/五階靈脈已全部復甦/);

    env.LAUNCH_CELEBRATION_ENABLED='0';
    await Store.configRef(db).set(start);
    const playerRef=Store.playerRef(db,uid);
    const playerBeforePreview=(await playerRef.get()).data();
    await page.reload();
    await page.locator('[data-launch-entry][data-launch-phase=inactive]').waitFor();
    // A visible pre-launch entry is informational only, even for regular accounts.
    await page.evaluate(()=>{window.getCurrentUserData=()=>({uid:'browser-player',isAdmin:false,stats:{}});});
    await page.locator('[data-launch-entry]').click();
    await center.getByRole('heading',{name:'開服慶典尚未開放'}).waitFor();
    assert.deepEqual(await center.locator('.launch-collection-weapons li').allTextContents(),['青雲開山劍','青雲・流風','青雲・玄嶽','青雲・牽星']);
    assert.equal(await center.getByRole('button',{name:'前往開山寶閣'}).count(),0);
    assert.equal(await center.getByRole('button',{name:'管理員預覽'}).count(),0);
    assert.equal(await center.locator('.launch-seals').count(),0);
    assert.equal(await center.locator('.launch-public-schedule').count(),0,'unpublished dates remain private');
    assert.deepEqual((await playerRef.get()).data(),playerBeforePreview);
    await center.getByRole('button',{name:'返回宗門'}).click();
    await setAdmin(true);
    await page.reload();
    // Admin accounts bypass the settling status request and therefore do not
    // enqueue speculative warmup on home. Verify the visible tile, then the
    // decoded overview after navigating into the isolated preview.
    await checkBackground(page.locator('[data-launch-entry]'),'hero-landscape.webp');
    assert.deepEqual(await decodedFiles(page.locator('[data-launch-entry] img')),['seal-mark.webp','hero-landscape.webp']);
    await page.locator('[data-launch-entry]').click();
    await center.getByText('管理員預覽',{exact:true}).waitFor();
    await checkBackground(center.locator('.launch-hero'),'hero-landscape.webp');
    await waitDecodedGroup(overviewArt);
    assert.equal(await page.locator('#bottom-nav').isHidden(),true);
    await page.setViewportSize({width:1180,height:820});
    await page.locator('main').evaluate(el=>el.scrollTop=0);await capture('admin-overview-1180');
    await page.setViewportSize({width:390,height:844});
    await center.getByRole('button',{name:'返回宗門'}).click();
    assert.equal(await page.locator('#page-home').isVisible(),true);
    await page.locator('#open-admin').click();
    await page.locator('[data-area=launch]').click();
    const previewPanel=page.getByRole('button',{name:/慶典營運.*點擊展開/});
    if(await previewPanel.getAttribute('aria-expanded')==='false') await previewPanel.click();
    await admin.getByRole('button',{name:'預覽完整慶典'}).click();
    await center.getByText('管理員預覽',{exact:true}).waitFor();
    assert.equal(await center.locator('.launch-overview button').count(),6);
    await center.getByRole('button',{name:'前往開山寶閣'}).click();
    await shop.getByRole('button',{name:'頭像框',exact:true}).click();
    assert.equal(await shop.locator('[data-launch=buy]').isDisabled(),true);
    assert.equal(await shop.locator('[data-launch=buy]').innerText(),'已兌換');
    assert.equal(await shop.locator('.launch-bar .launch-seals').count(),1);
    assert.equal(await page.locator('#bottom-nav').isHidden(),true);
    await shop.getByRole('button',{name:'返回慶典',exact:true}).click();
    await center.getByRole('button',{name:'開山試煉',exact:true}).click();
    await center.getByRole('button',{name:'進入青雲祖庭'}).click();
    await trial.locator('[data-launch-preview-difficulty]').selectOption('2');
    await trial.getByRole('button',{name:'開始挑戰',exact:true}).click();
    await page.waitForFunction(()=>window.__launchHandoff?.options.stage===2);
    assert.deepEqual(await page.evaluate(()=>window.__launchHandoff.options),{stage:2,permanent:false,preview:true});
    assert.equal(await page.locator('#bottom-nav').isHidden(),true);
    await trial.getByRole('button',{name:'最後兌換',exact:true}).click();
    await checkBackground(center.locator('.launch-hero'),'promo-seals.webp');
    await center.getByRole('button',{name:'常駐祖庭',exact:true}).click();
    await trial.getByText('常駐青雲祖庭',{exact:true}).waitFor();
    await trial.getByRole('button',{name:'開始挑戰',exact:true}).click();
    await page.waitForFunction(()=>window.__launchHandoff?.options.permanent===true);
    assert.deepEqual(await page.evaluate(()=>window.__launchHandoff.options),{stage:2,permanent:true,preview:true});
    await trial.getByRole('button',{name:'返回慶典營運',exact:true}).click();
    await page.locator('#page-admin.active-page').waitFor();
    assert.deepEqual((await playerRef.get()).data(),playerBeforePreview);
    await admin.getByRole('button',{name:'預覽完整慶典'}).click();
    await center.getByRole('button',{name:'前往開山寶閣'}).click();
    await shop.getByRole('button',{name:'紀念收藏',exact:true}).click();
    const token=shop.locator('.launch-vault-slot').filter({has:page.locator('[data-item="qingyun-founder-token"]')});
    await token.locator('[data-launch=buy]').click();
    await shop.getByText('兌換成功，獎勵已入帳。').waitFor();
    await token.getByRole('button',{name:'展示信物'}).click();
    await token.getByRole('button',{name:'取消應用'}).waitFor();
    const adminBought=(await playerRef.get()).data();
    assert.equal(adminBought.selected.memento,'qingyun-founder-token');
    assert.equal(adminBought.adminShop.spent,10);
    assert.equal(adminBought.spent,playerBeforePreview.spent);
    assert.deepEqual(adminBought.purchases,playerBeforePreview.purchases);
    await page.evaluate(()=>window.openQingyunWardrobe());
    await profile.getByRole('button',{name:'紀念信物',exact:true}).click();
    await profile.locator('[data-launch-wardrobe-id="qingyun-founder-token"]').waitFor();
    for(const [width,height] of [[320,568],[390,844],[1180,820]]){
      await page.setViewportSize({width,height});
      await profile.locator('[data-launch-wardrobe-id="qingyun-founder-token"] img').evaluate(img=>img.decode());
      await checkWardrobeGeometry();
    }
    await page.setViewportSize({width:390,height:844});
    // A failed status request must not remove the entry or expose a live shop.
    await setAdmin(false);
    await page.route('**/api/launch-celebration/status',route=>route.fulfill({status:503,contentType:'application/json',body:'{"ok":false,"error":"status unavailable"}'}));
    await page.reload();
    await page.locator('[data-launch-entry]').click();
    await center.getByText('暫時無法確認活動狀態，請稍後再試。',{exact:true}).waitFor();
    assert.equal(await center.getByRole('button',{name:'前往開山寶閣'}).count(),0);
    await page.unroute('**/api/launch-celebration/status');
    // Only a verified completed event removes the home entry.
    env.LAUNCH_CELEBRATION_ENABLED='1';
    await Store.configRef(db).set({...start,publishedAt:start.startAt-1});
    now=start.shopEnd;
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('[data-launch-entry]')?.dataset.launchPhase==='ended');
    assert.equal(await page.locator('[data-launch-entry]').isHidden(),true);
    assert.deepEqual(errors,[]);
    console.log(name+': responsive celebration, pre-launch discovery, real D1 redemption, trial and isolated admin preview passed');
  } finally {
    env.LAUNCH_CELEBRATION_ENABLED='1';
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
async function runAll(names=['chromium','webkit']) {
  for(const name of names){
    const executablePath=process.env.LAUNCH_CHROMIUM_EXECUTABLE;
    await run(name,name==='chromium'&&executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
  }
}
if(require.main===module)runAll(process.argv[2]?[process.argv[2]]:undefined)
  .catch(error=>{console.error(error);process.exitCode=1;});
module.exports={runAll};
