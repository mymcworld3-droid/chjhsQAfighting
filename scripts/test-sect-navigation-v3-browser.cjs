'use strict';
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createFixture } = require('../tests/helpers/sparring-flow-fixture.cjs');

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
    await page.goto(base + '/?qa=1&testUser=u1', { waitUntil:'domcontentloaded', timeout:45000 });
    const frame = page.frameLocator('#game-frame');
    const at = selector => frame.locator(selector);
    const entry = at('.sect-lobby-shortcuts button');
    const trial = at('#btn-home-start');
    const toggle = at('#sect-menu-open');
    const back = at('#sect-back');
    const menu = at('#sect-menu');
    const title = frame.getByRole('dialog', { name:'青雲問道' });
    await title.getByRole('button', { name:'踏入青雲', exact:true }).click({ timeout:45000 });
    await at('#page-home.active-page').waitFor({ timeout:60000 });
    await at('#game-startup-gate').waitFor({ state:'detached', timeout:60000 });
    await toggle.waitFor();
    assert.equal(await at('#bottom-nav').isVisible(), false);
    assert.equal(await back.isVisible(), false);
    await at('#sect-lobby-portrait:not([hidden])').waitFor();
    assert.equal(await entry.count(), 8);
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
      const mainAction = await trial.boundingBox();
      assert.ok(mainAction.height >= 43 && mainAction.y >= 0 && mainAction.y + mainAction.height <= height+1,JSON.stringify({width,height,mainAction}));
      for (const link of await entry.all()) {
        await link.waitFor();
        const hit = await link.boundingBox();
        assert.ok(hit.width >= 43 && hit.height >= 43, JSON.stringify(hit));
        assert.ok(hit.x >= -1 && hit.y >= -1 && hit.x + hit.width <= width+1 && hit.y + hit.height <= height+1, JSON.stringify({width,height,hit}));
        assert.ok(mainAction.y+mainAction.height <= hit.y+1, 'shortcut ribbon sits below the trial button');
        assert.ok(mainAction.width * mainAction.height > 1.6 * hit.width * hit.height, 'trial is the largest action');
      }
      await at('.home-v2-backdrop-art img').evaluate(img => img.decode().catch(() => {}));
      await capture('home',width,height);
      await toggle.click();
      await menu.waitFor();
      const panel = await menu.boundingBox();
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width+1, JSON.stringify(panel));
      assert.equal(await menu.locator('nav button').count(), 8);
      await capture('menu',width,height);
      await menu.getByRole('button',{name:'設定',exact:true}).click();
      assert.equal(await menu.getByRole('button',{name:'管理後台',exact:true}).count(),0);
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

    const bag = entry.filter({hasText:'行囊'});
    await bag.click();
    await menu.getByRole('button',{name:/武器裝備/}).waitFor();
    await menu.getByRole('button',{name:'幻化',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    assert.equal(await bag.evaluate(el=>el===el.ownerDocument.activeElement),true);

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
    for (const [label,selector] of [['坊市','#page-store'],['仙友','#page-social'],['設定','#page-settings']]) {
      await entry.filter({hasText:label}).click();
      await at(selector+'.active-page').waitFor();
      await back.click();
      await at('#page-home.active-page').waitFor();
    }

    await entry.filter({ hasText:'學習' }).click();
    await at('#page-learning.active-page').waitFor();
    await capture('learning',390,844);
    await at('#daily-english-vocabulary').click();
    await at('#page-daily-vocabulary.active-page').waitFor();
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
    await capture('training',390,844);
    await back.click();
    await at('#page-home.active-page').waitFor();

    await entry.filter({ hasText:'歷練' }).click();
    await at('#page-gameplay.active-page').waitFor();
    await capture('exploration',390,844);
    await toggle.click();
    await menu.getByRole('button',{name:'宗門事務',exact:true}).click();
    await menu.getByRole('button',{name:'任務',exact:true}).click();
    await at('#quest-dialog[open]').waitFor();
    await at('#quest-dialog .quest-card').first().waitFor();
    await capture('quests',390,844);
    await page.keyboard.press('Escape');
    await at('#quest-dialog[open]').waitFor({state:'hidden'});
    await at('#page-gameplay.active-page').waitFor();
    await toggle.click();
    await menu.getByRole('button',{name:'設定',exact:true}).click();
    await menu.getByRole('button',{name:'帳號與學習設定',exact:true}).click();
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

    const adminPage = await context.newPage();
    await adminPage.goto(base+'/?qa=1&testUser=u2',{waitUntil:'domcontentloaded',timeout:45000});
    const adminFrame = adminPage.frameLocator('#game-frame');
    await adminFrame.getByRole('dialog',{name:'青雲問道'}).getByRole('button',{name:'踏入青雲',exact:true}).click({timeout:45000});
    await adminFrame.locator('#page-home.active-page').waitFor({timeout:60000});
    await adminFrame.locator('#game-startup-gate').waitFor({state:'detached',timeout:60000});
    await adminFrame.locator('#sect-lobby-portrait[src$="/player-male.webp"]:not([hidden])').waitFor();
    await adminFrame.locator('.sect-lobby-shortcuts button').filter({hasText:'修煉'}).click();
    const adminTraining = adminFrame.locator('#manual-training-root');
    const typeFilters = adminTraining.getByRole('group',{name:'依武器類型篩選收藏'});
    await typeFilters.getByRole('button',{name:/圖騰/}).click();
    const firstTotem = adminTraining.locator('[data-feature-book][data-ritual-weapon^="body-"]').first();
    await firstTotem.click();
    const details = adminTraining.locator('[data-manual-training-screen]:not([hidden])');
    await details.getByRole('heading',{name:/武器修煉/}).first().waitFor();
    assert.equal(await details.locator('[data-manual-school]').count(), 0);
    await details.getByRole('button',{name:'返回武器收藏'}).click();
    await adminTraining.locator('[data-manual-pick-slot="0"]').click();
    const weaponPicker = adminTraining.getByRole('dialog',{name:'選擇裝備武器'});
    await weaponPicker.getByRole('heading',{name:'選擇已持有的武器'}).waitFor();
    await weaponPicker.getByRole('button',{name:'關閉',exact:true}).click();
    await adminFrame.locator('#sect-back').click();
    await adminFrame.locator('#page-home.active-page').waitFor();
    await adminFrame.locator('#sect-menu-open').click();
    await adminFrame.locator('#sect-menu').getByRole('button',{name:'設定',exact:true}).click();
    await adminFrame.locator('#sect-menu').getByRole('button',{name:'管理後台',exact:true}).click();
    await adminFrame.locator('#page-admin.active-page').waitFor();
    await adminPage.close();

    console.log(engine + ': real battlefield, eight shortcuts, twelve viewports, empty and owned armory flows, both permission roles and three dialogs passed.');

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
run().catch(error => { console.error(error); process.exitCode=1; });
