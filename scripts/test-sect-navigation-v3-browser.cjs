'use strict';
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { VERSION:readingVersion } = require('../public/cultivation/reading-scope.js');
const { createFixture, soloBufferEntry } = require('../tests/helpers/sparring-flow-fixture.cjs');

async function run() {
  const fixture = await createFixture({productionHtml:true,registerApi(app,{db,verifyToken}) {
    const {createHandler} = require('../quest-api.cjs').__test;
    app.get('/api/quests',createHandler({resolveA:()=>({db,auth:{verifyIdToken:verifyToken}})}));
    require('../tactical-combat-api.cjs')(app,{
      resolve:()=>({db}),
      verify:async req=>(await verifyToken(String(req.get('authorization')||'').replace(/^Bearer /,''))).uid
    });
  }});
  const engine = process.argv[2] || 'chromium';
  let browser;
  try {
    for (const uid of ['u1', 'u2']) {
      const profile = fixture.db.doc('users/' + uid);
      await profile.set({
        ...(await profile.get()).data(), isAdmin: uid === 'u2',
        storyProgressV1: { gender:uid === 'u2' ? 'male' : 'female' }
      });
    }
    await new Promise(resolve => fixture.server.listen(0, '127.0.0.1', resolve));
    const opts = { headless:true };
    if (engine === 'chromium' && process.env.TACTICAL_CHROMIUM)
      opts.executablePath = process.env.TACTICAL_CHROMIUM;
    browser = await require('playwright')[engine].launch(opts);
    const context = await browser.newContext({ viewport:{ width:1440,height:900 }, reducedMotion:'reduce', serviceWorkers:'block', ignoreHTTPSErrors:true });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const base = 'http://127.0.0.1:' + fixture.server.address().port;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const tailwind = process.env.SECT_TAILWIND_JS;
      if (url.hostname === 'cdn.tailwindcss.com' && tailwind)
        return route.fulfill({status:200, contentType:'application/javascript', body:await readFile(tailwind)});
      const fontAwesome = process.env.SECT_FA_CACHE;
      if (fontAwesome && url.hostname === 'cdnjs.cloudflare.com' && url.pathname.startsWith('/ajax/libs/font-awesome/6.4.0/')) {
        if (url.pathname.endsWith('/all.min.css'))
          return route.fulfill({status:200,contentType:'text/css',body:await readFile(join(fontAwesome,'all.min.css'))});
        if (url.pathname.endsWith('/fa-solid-900.woff2'))
          return route.fulfill({status:200,contentType:'font/woff2',headers:{'access-control-allow-origin':'*'},body:await readFile(join(fontAwesome,'fa-solid-900.woff2'))});
      }
      if (url.hostname === 'www.gstatic.com') {
        const sdk = /^\/firebasejs\/10\.7\.1\/firebase-(app|auth|firestore)\.js$/.exec(url.pathname);
        if (sdk) {
          const response = await context.request.get(base+'/test-sdk/'+sdk[1]+'.js');
          return route.fulfill({ status:200, contentType:'application/javascript',
            headers:{'access-control-allow-origin':'*'}, body:await response.body() });
        }
      }
      if (url.origin === base || ['cdn.tailwindcss.com','cdn.jsdelivr.net','cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname))
        return route.continue();
      return route.abort();
    });
    const scope = JSON.stringify({mode:'focused',source:'',units:[{path:'數學/國中一年級/整數',detail:'',topics:[]}],level:'國中一年級',weakSubjects:'',exclusionRevision:'',language:'zh-TW',readingVersion});
    const practiceQuestion = soloBufferEntry('u1');
    await page.addInitScript(({scope,entry}) => {
      if (location.pathname === '/app.html') localStorage.setItem('xiuxian:solo-unanswered:v1',JSON.stringify({version:2,uid:'u1',scope,active:null,queue:[entry],history:[]}));
    },{scope,entry:practiceQuestion});
    await page.goto(base + '/?qa=1&testUser=u1', { waitUntil:'domcontentloaded', timeout:45000 });
    const frame = page.frameLocator('#game-frame');
    const at = selector => frame.locator(selector);
    const entry = at('.sect-lobby-shortcuts button');
    const festival = at('#page-home [data-launch-entry]');
    const trial = at('#btn-home-start');
    const freeQuiz = at('#btn-home-free-quiz');
    const toggle = at('#sect-menu-open');
    const back = at('#sect-back');
    const settings = at('#sect-settings');
    const menu = at('#sect-menu');
    const title = frame.getByRole('dialog', { name:'青雲問道' });
    await title.getByRole('button', { name:'踏入青雲', exact:true }).click({ timeout:45000 });
    await at('#page-home.active-page').waitFor({ timeout:60000 });
    await at('#game-startup-gate').waitFor({ state:'detached', timeout:60000 });
    await toggle.waitFor();
    assert.equal(await at('#bottom-nav').isVisible(), false);
    assert.equal(await back.isVisible(), false);
    await at('#sect-lobby-portrait[src$="/player-female.webp?v=neutral"]:not([hidden])').waitFor();
    assert.deepEqual(await entry.allTextContents(), ['修煉','學習','歷練','任務']);
    const hamburger = await toggle.evaluate(button => {
      const styles = getComputedStyle(button);
      return {children:button.childElementCount, hasImage:!!button.querySelector('img'), border:styles.borderTopWidth,
        background:styles.backgroundColor, stroke:button.firstElementChild.className};
    });
    assert.deepEqual(hamburger,{children:1,hasImage:false,border:'0px',background:'rgba(0, 0, 0, 0)',stroke:'sect-menu-lines'});
    for (const [width,height] of [[1440,900],[1920,1080],[1280,720],[1024,768],[768,1024],[390,844],[360,800],[430,932],[932,430],[844,390],[568,320],[320,568]]) {
      await page.setViewportSize({ width,height });
      // The outer window and the embedded game's layout settle independently.
      await page.waitForFunction(({width,height}) => {
        const frame = document.getElementById('game-frame');
        const hit = frame?.contentDocument?.getElementById('btn-home-start')?.getBoundingClientRect();
        const stage = frame?.getBoundingClientRect();
        return hit?.height >= 43 && Math.abs(stage.width-width) <= 1 &&
          Math.abs(stage.height-height) <= 1 && stage.top+hit.bottom <= height+1;
      }, {width,height});
      const settingsHit = await settings.boundingBox();
      assert.ok(settingsHit?.width>=43&&settingsHit.height>=43&&settingsHit.x>=0&&settingsHit.x+settingsHit.width<=width+1,JSON.stringify({width,height,settingsHit}));
      const mainAction = await trial.boundingBox();
      assert.ok(mainAction.height >= 43 && mainAction.y >= 0 && mainAction.y + mainAction.height <= height+1,JSON.stringify({width,height,mainAction}));
      const practice = await freeQuiz.boundingBox();
      assert.ok(practice?.height >= 43 && practice.y >= mainAction.y+mainAction.height-1 &&
        practice.y+practice.height <= height+1 && practice.x >= mainAction.x-1 &&
        practice.x+practice.width <= mainAction.x+mainAction.width+1,
        JSON.stringify({width,height,mainAction,practice}));
      const badge = await freeQuiz.evaluate(element => {
        const icon = element.querySelector('.home-free-quiz-task');
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(element.firstChild);
        const label = range.getBoundingClientRect();
        const mark = icon.getBoundingClientRect();
        return {visible:mark.width > 0, overlap:mark.left < label.right && mark.right > label.left &&
          mark.top < label.bottom && mark.bottom > label.top};
      });
      assert.deepEqual(badge,{visible:true,overlap:false},`${width}×${height}`);
      for (const link of await entry.all()) {
        await link.waitFor();
        const hit = await link.boundingBox();
        assert.ok(hit.width >= 43 && hit.height >= 43, JSON.stringify(hit));
        assert.ok(hit.x >= -1 && hit.y >= -1 && hit.x + hit.width <= width+1 && hit.y + hit.height <= height+1, JSON.stringify({width,height,hit}));
        assert.ok(practice.y+practice.height <= hit.y+1, 'shortcut ribbon sits below free practice');
        assert.ok(mainAction.width * mainAction.height > 1.6 * hit.width * hit.height, 'trial is the largest action');
      }
      const event = await festival.boundingBox();
      const wallet = await at('#home-spirit-stones').boundingBox();
      assert.ok(event?.height >= 44 && event.x >= width/2 && event.x+event.width <= width+1 &&
        event.y >= wallet.y+wallet.height && event.y+event.height <= mainAction.y &&
        event.x < wallet.x+wallet.width && wallet.x < event.x+event.width,JSON.stringify({width,height,event,wallet}));
      await checkPortrait(at('#sect-lobby-portrait'),width,height);
      await at('.home-v2-backdrop-art img').evaluate(img => img.decode().catch(() => {}));
      await capture('home',width,height);
      await toggle.click();
      await menu.waitFor();
      const panel = await menu.boundingBox();
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width+1, JSON.stringify(panel));
      const rows = await menu.locator('nav button').evaluateAll(controls => controls.map(control => {
        const {x, y} = control.getBoundingClientRect();
        return {x, y, label:control.textContent};
      }));
      assert.ok(rows.every((row,index) => row.x === rows[0].x && (!index || row.y > rows[index-1].y)), JSON.stringify(rows));
      assert.equal(rows.some(row=>['任務','修煉','學習','歷練','行囊','武器裝備','問道試煉','自由問道','開服慶典'].includes(row.label)),false);
      for (const label of ['坊市','幻化']) assert.equal(rows.filter(row=>row.label===label).length,1,label);
      assert.equal(await menu.getByRole('button',{name:'管理後台',exact:true}).count(),0);
      assert.ok((await menu.evaluate(el=>getComputedStyle(el).backgroundImage)).includes('linear-gradient'));
      const textInset = await menu.evaluate(element => {
        const panel = element.querySelector('.sect-menu-panel');
        const padding = Number.parseFloat(getComputedStyle(panel).paddingLeft);
        const fade = Math.min(64,Math.max(34,element.clientWidth*.13));
        return padding >= fade;
      });
      assert.equal(textInset,true,'the list starts after the translucent strip');
      await capture('menu',width,height);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state:'hidden' });
      assert.equal(await toggle.evaluate(el => el === el.ownerDocument.activeElement), true);
    }

    await page.setViewportSize({ width:390,height:844 });
    await page.emulateMedia({reducedMotion:'no-preference'});
    await at('#page-home[data-home-v2-motion="on"]').waitFor();
    assert.equal(await at('#sect-lobby-portrait').evaluate(el=>getComputedStyle(el).animationName),'sect-lobby-idle');
    await page.emulateMedia({reducedMotion:'reduce'});
    await at('#page-home[data-home-v2-motion="off"]').waitFor();
    assert.equal(await at('#sect-lobby-portrait').evaluate(el=>getComputedStyle(el).animationName),'none');

    assert.equal(await at('#home-realm-emblem .home-realm-disc').isVisible(),false);
    assert.equal(await at('#page-home .home-records').isVisible(),false);
    assert.equal(await at('#page-home .home-daily-progress').isVisible(),false);
    assert.equal(await festival.isVisible(),true);

    await freeQuiz.click();
    await at('#page-quiz.active-page').getByRole('heading',{name:practiceQuestion.data.q,exact:true}).waitFor();
    assert.equal(await at('#tactical-combat').isVisible(),false);
    assert.equal(await at('#page-quiz :is(#btn-quiz-home,[data-i18n="btn_back_home"])').count(),1);
    await at('#btn-quiz-home').click();
    await at('#page-home.active-page').waitFor();

    await trial.click();
    const battle = at('#tactical-combat:not([hidden])');
    await battle.locator('canvas[aria-keyshortcuts]').waitFor({timeout:45000});
    await at('#startup-cloud-curtain').waitFor({state:'detached',timeout:45000});
    assert.equal(await toggle.isHidden(),true);
    const acknowledge = battle.locator('[data-intro-ack]');
    if (await acknowledge.isVisible()) await acknowledge.click();
    await capture('trial',390,844);
    await battle.locator('[data-close]:enabled').click();
    await battle.waitFor({state:'hidden',timeout:30000});
    await at('#page-home.active-page').waitFor();

    await entry.filter({hasText:'任務'}).click();
    await at('#quest-dialog[open] .quest-card').first().waitFor();
    await page.keyboard.press('Escape');
    await at('#quest-dialog[open]').waitFor({state:'hidden'});
    for (const [label,selector] of [['坊市','#page-store'],['幻化','#page-launch-wardrobe'],['仙友','#page-social']]) {
      await toggle.click();
      await menu.getByRole('button',{name:label,exact:true}).click();
      await at(selector+'.active-page').waitFor();
      assert.equal(await at(selector+' [data-sect-back-source]:visible').count(),0);
      assert.equal(await at('#brand-home').isVisible(),false);
      if (label === '幻化') {
        await at('#page-launch-wardrobe h2').filter({hasText:'幻化'}).waitFor();
        assert.equal(await at('#page-launch-wardrobe').getByRole('button',{name:/坊市/}).count(),0);
        await toggle.click();
        await menu.getByRole('button',{name:'坊市',exact:true}).click();
        await at('#page-store.active-page').waitFor();
        assert.equal(await at('#page-store .launch-return-wardrobe').isVisible(),false);
        await back.click();
        await at('#page-launch-wardrobe.active-page').waitFor();
      }
      await back.click();
      await at('#page-home.active-page').waitFor();
    }

    await page.emulateMedia({reducedMotion:'no-preference'});
    await at('body').evaluate(body => {
      const document = body.ownerDocument, win = document.defaultView;
      win.addEventListener('qingyun:sect-route', () => win.requestAnimationFrame(() => {
        win.navigationFirstFrame = {
          moving:body.classList.contains('scene-page-sliding'),
          brand:win.getComputedStyle(document.querySelector('.xianxia-brand')).display,
          back:win.getComputedStyle(document.getElementById('sect-back')).display !== 'none'
        };
      }),{once:true});
    });
    await entry.filter({ hasText:'學習' }).click();
    const learning = at('#page-learning.active-page');
    await learning.waitFor();
    await page.waitForFunction(() => document.getElementById('game-frame')?.contentWindow?.navigationFirstFrame);
    const firstFrame = await at('body').evaluate(body => body.ownerDocument.defaultView.navigationFirstFrame);
    assert.deepEqual(firstFrame,{moving:true,brand:'none',back:true});
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await learning.locator('.learning-features button').count(),2);
    for (const name of [/每日英文單字/,/自由問道/]) {
      const button = learning.getByRole('button',{name});
      await button.hover();
      const style = await button.evaluate(el => {
        const css = getComputedStyle(el);
        return {filter:css.getPropertyValue('backdrop-filter') || css.getPropertyValue('-webkit-backdrop-filter'), image:css.backgroundImage};
      });
      assert.match(style.filter,/blur\(9px\)/);
      assert.equal(style.image,'none');
    }
    await capture('learning',390,844);
    await at('#daily-english-vocabulary').click();
    await at('#page-daily-vocabulary.active-page').waitFor();
    assert.equal(await at('[data-dv-back]').isVisible(),false);
    await at('[data-dv-action="cards"]').click();
    await at('[data-dv-action="reveal"]').waitFor();
    await back.click();
    await at('#page-daily-vocabulary.active-page [data-dv-action="cards"]').waitFor();
    await capture('vocabulary',390,844);
    await back.click();
    await at('#page-learning.active-page').waitFor();
    await back.click();
    await at('#page-home.active-page').waitFor();

    await entry.filter({ hasText:'修煉' }).click();
    await at('#page-training.active-page').waitFor();
    const trainingRoot = at('#manual-training-root');
    await trainingRoot.getByText('通過問道試煉首關即可取得入門武器。', {exact:false}).waitFor();
    assert.equal(await trainingRoot.locator('[data-manual-school]').count(), 0);
    assert.equal(await trainingRoot.locator('.manual-library,.manual-loadout').count(),0);
    await capture('training',390,844);
    await trainingRoot.getByRole('button',{name:'前往問道試煉'}).click();
    await battle.locator('canvas[aria-keyshortcuts]').waitFor({timeout:45000});
    await at('#startup-cloud-curtain').waitFor({state:'detached',timeout:45000});
    if(await acknowledge.isVisible())await acknowledge.click();
    await battle.locator('[data-close]:enabled').click();
    await battle.waitFor({state:'hidden',timeout:30000});
    await back.click();
    await at('#page-home.active-page').waitFor();

    await entry.filter({ hasText:'歷練' }).click();
    await at('#page-gameplay.active-page').waitFor();
    await capture('exploration',390,844);
    // A V3 duel uses the same global navigation as the weapon atlas.
    await at('#gameplay-sparring-entry').click();
    await at('#sparring-lobby').waitFor();
    assert.equal(await back.isVisible(),true);
    assert.equal(await toggle.isVisible(),true);
    assert.equal(await at('#sparring-lobby [data-sp="close"]').isVisible(),false);
    await back.click();
    await at('#sparring-lobby').waitFor({state:'hidden'});
    assert.equal(await at('#page-gameplay.active-page').isVisible(),true);
    await capture('exploration-landscape',1180,820);
    const map=at('#gameplay-dungeon-atlas');
    await map.waitFor();
    const geometry=()=>at('#page-gameplay').evaluate(el=>{
      const main=el.parentElement,shell=el.querySelector('.gameplay-shell');
      return {padding:getComputedStyle(main).paddingBottom,
        gap:Math.abs(main.getBoundingClientRect().bottom-shell.getBoundingClientRect().bottom)};
    });
    let bounds=await geometry();
    assert.equal(bounds.padding,'0px');assert(bounds.gap<=2,JSON.stringify(bounds));
    await at('#gameplay-sparring-entry').click();
    await at('#sparring-lobby').waitFor();
    assert.equal(await back.isVisible(),true);assert.equal(await toggle.isVisible(),true);
    assert.equal(await at('#sparring-lobby [data-sp="close"]').isVisible(),false);
    assert.equal(await at('.gameplay-entries').isVisible(),true);
    assert.equal(await at('#sparring-lobby').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    bounds=await geometry();assert.equal(bounds.padding,'0px');assert(bounds.gap<=2,JSON.stringify(bounds));
    await at('#sparring-lobby [data-sp="create"]').scrollIntoViewIfNeeded();
    assert.equal(await at('#sparring-lobby [data-sp="create"]').isVisible(),true);
    await back.click();
    await at('#page-home.active-page').waitFor();
    await page.setViewportSize({width:390,height:844});
    await entry.filter({hasText:'任務'}).click();
    await at('#quest-dialog[open] .quest-card').first().waitFor();
    await capture('quests',390,844);
    await page.keyboard.press('Escape');
    await at('#quest-dialog[open]').waitFor({state:'hidden'});
    await settings.click();
    await at('#page-settings.active-page').waitFor();
    await capture('settings',390,844);

    await at('body').evaluate(body => body.ownerDocument.defaultView.alert('系統訊息與很長的繁體中文測試內容。'.repeat(24)));
    const alert = at('#custom-alert-modal');
    await alert.waitFor();
    await capture('alert',390,844);
    await alert.getByRole('button',{name:'確定'}).click();
    await alert.waitFor({state:'hidden'});
    await frame.locator('#btn-game-issue-report').click();
    await at('#game-issue-dialog[open]').waitFor();
    await capture('issue-report',390,844);
    await page.keyboard.press('Escape');
    await at('#game-issue-dialog[open]').waitFor({state:'hidden'});
    const denied = await at('body').evaluate(body => body.ownerDocument.defaultView.switchToPage('page-admin'));
    assert.equal(denied,false);
    await back.click();
    await at('#page-home.active-page').waitFor();
    await at('body').evaluate(body => body.ownerDocument.defaultView.scheduleFirstAnswerGuide('u1',true));
    await at('#first-answer-guide').waitFor();
    assert.equal(await at('#page-home[data-home-novice]').count(),0);
    assert.equal(await entry.first().isVisible(),true);
    assert.equal(await festival.isVisible(),true);
    assert.equal(await settings.isVisible(),true);
    await trial.click();
    await at('#scope-studio:not([hidden])').waitFor();
    await at('#first-answer-guide h2').filter({hasText:'設定學習範圍'}).waitFor();
    await at('#first-answer-guide [data-guide-skip]').click();
    await at('#ss-close').click();
    await at('#scope-studio').waitFor({state:'hidden'});

    const adminPage = await context.newPage();
    await adminPage.goto(base+'/?qa=1&testUser=u2',{waitUntil:'domcontentloaded',timeout:45000});
    const adminFrame = adminPage.frameLocator('#game-frame');
    await adminFrame.getByRole('dialog',{name:'青雲問道'}).getByRole('button',{name:'踏入青雲',exact:true}).click({timeout:45000});
    await adminFrame.locator('#page-home.active-page').waitFor({timeout:60000});
    await adminFrame.locator('#game-startup-gate').waitFor({state:'detached',timeout:60000});
    const adminPortrait = adminFrame.locator('#sect-lobby-portrait[src$="/player-male.webp?v=neutral"]:not([hidden])');
    await adminPortrait.waitFor();
    for (const [width,height] of [[320,568],[568,320]]) {
      await adminPage.setViewportSize({width,height});
      await adminPage.waitForFunction(({width,height}) => {
        const stage = document.getElementById('game-frame')?.getBoundingClientRect();
        return stage && Math.abs(stage.width-width) <= 1 && Math.abs(stage.height-height) <= 1;
      },{width,height});
      await checkPortrait(adminPortrait,width,height);
    }
    await adminPage.setViewportSize({width:1440,height:900});
    await adminFrame.locator('.sect-lobby-shortcuts button').filter({hasText:'修煉'}).click();
    const adminTraining = adminFrame.locator('#manual-training-root');
    const typeFilters = adminTraining.getByRole('group',{name:'依武器類型篩選收藏'});
    await typeFilters.getByRole('button',{name:/圖騰/}).click();
    const firstTotem = adminTraining.locator('[data-feature-book][data-ritual-weapon^="body-"]').first();
    await firstTotem.click();
    const details = adminTraining.locator('[data-manual-training-screen]:not([hidden])');
    await details.getByRole('heading',{name:/武器修煉/}).first().waitFor();
    assert.equal(await details.locator('[data-manual-school]').count(), 0);
    assert.equal(await adminFrame.locator('#sect-back').isVisible(),false);
    await details.getByRole('button',{name:'返回武器收藏'}).click();
    await details.waitFor({state:'hidden'});
    await adminTraining.locator('[data-manual-pick-slot="0"]').click();
    const weaponPicker = adminTraining.getByRole('dialog',{name:'選擇裝備武器'});
    await weaponPicker.getByRole('heading',{name:'選擇已持有的武器'}).waitFor();
    await weaponPicker.getByRole('button',{name:'關閉',exact:true}).click();
    await adminFrame.locator('#sect-back').click();
    await adminFrame.locator('#page-home.active-page').waitFor();
    await adminFrame.locator('#sect-menu-open').click();
    await adminFrame.locator('#sect-menu').getByRole('button',{name:'管理後台',exact:true}).click();
    await adminFrame.locator('#page-admin.active-page').waitFor();
    await adminPage.close();

    console.log(engine + ': unobscured portrait backgrounds, twelve viewports, real battlefield, drawer, armory, role checks and dialogs passed.');

    async function capture(name,width,height) {
      if (!process.env.SECT_SCREENSHOT_DIR) return;
      const folder = process.env.SECT_SCREENSHOT_DIR;
      await mkdir(folder,{recursive:true});
      await page.screenshot({path:join(folder,engine+'-'+name+'-'+width+'x'+height+'.png'), animations:'disabled'});
    }
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
async function checkPortrait(locator,width,height) {
  const result = await locator.evaluate(async img => {
    await img.decode();
    const home = img.closest('#page-home');
    const scene = img.closest('.home-v2-background');
    const layout = home.querySelector('.sect-lobby-layout');
    const bounds = img.getBoundingClientRect();
    const scale = Math.min(bounds.width/img.naturalWidth,bounds.height/img.naturalHeight);
    const paintedWidth = img.naturalWidth*scale, paintedHeight = img.naturalHeight*scale;
    const [xAnchor,yAnchor] = getComputedStyle(img).objectPosition.split(' ').map(parseFloat);
    const x = bounds.left+(bounds.width-paintedWidth)*xAnchor/100;
    const y = bounds.top+(bounds.height-paintedHeight)*yAnchor/100;
    // Cover both portraits' hair and faces, including the idle drift.
    const face = {left:x+paintedWidth*.45,right:x+paintedWidth*.74,top:y-3,bottom:y+paintedHeight*.20};
    const controls = home.querySelectorAll('#xiuxian-panel,.home-records,.home-daily-progress,#home-learning-slot,.home-spirit-stones,[data-launch-entry],.home-trial-column,.sect-lobby-shortcuts');
    const collisions = [...controls].filter(control => {
      const box = control.getBoundingClientRect();
      return box.width>0 && box.height>0 && face.left<box.right && face.right>box.left && face.top<box.bottom && face.bottom>box.top;
    }).map(control => control.id || control.className);
    return {face,collisions,paintedHeight,scene:scene?.className,position:getComputedStyle(img.parentElement).position,
      sceneDepth:scene ? Number(getComputedStyle(scene).zIndex) : null,layoutDepth:Number(getComputedStyle(layout).zIndex),
      viewport:{width:img.ownerDocument.documentElement.clientWidth,height:img.ownerDocument.documentElement.clientHeight}};
  });
  const {face,viewport} = result;
  const details = JSON.stringify({width,height,...result});
  assert.equal(result.scene,'home-v2-background',details);
  assert.equal(result.position,'absolute',details);
  assert.ok(result.sceneDepth < result.layoutDepth,details);
  assert.ok(result.paintedHeight >= 180 && face.left >= 0 && face.right <= viewport.width && face.top >= 0 && face.bottom <= viewport.height,details);
  assert.deepEqual(result.collisions,[],details);
}

run().catch(error => { console.error(error); process.exitCode=1; });
