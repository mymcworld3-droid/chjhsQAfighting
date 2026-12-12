'use strict';
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createFixture } = require('../tests/helpers/sparring-flow-fixture.cjs');

async function run() {
  const fixture = await createFixture({productionHtml:true,registerApi(app,{db,verifyToken}) {
    const {createHandler} = require('../quest-api.cjs').__test;
    app.get('/api/quests',createHandler({resolveA:()=>({db,auth:{verifyIdToken:verifyToken}})}));
  }});
  const engine = process.argv[2] || 'chromium';
  let browser;
  try {
    for (const uid of ['u1', 'u2']) {
      const profile = fixture.db.doc('users/' + uid);
      await profile.set({
        ...(await profile.get()).data(), isAdmin: uid === 'u2',
        storyProgressV1: { gender:'female' }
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
    const entry = at('[data-sect-destination]');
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
    assert.equal(await entry.count(), 3);
    for (const [width,height] of [[1440,900],[1920,1080],[1280,720],[1024,768],[768,1024],[390,844],[360,800],[430,932],[932,430],[844,390],[568,320],[320,568]]) {
      await page.setViewportSize({ width,height });
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      for (const link of await entry.all()) {
        await link.waitFor();
        const hit = await link.boundingBox();
        assert.ok(hit.width >= 43 && hit.height >= 43, JSON.stringify(hit));
        assert.ok(hit.x >= -1 && hit.y >= -1 && hit.x + hit.width <= width+1 && hit.y + hit.height <= height+1, JSON.stringify({width,height,hit}));
      }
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
    await entry.filter({ hasText:'問道' }).click();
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
    await adminFrame.locator('#sect-menu-open').click();
    await adminFrame.locator('#sect-menu').getByRole('button',{name:'設定',exact:true}).click();
    await adminFrame.locator('#sect-menu').getByRole('button',{name:'管理後台',exact:true}).click();
    await adminFrame.locator('#page-admin.active-page').waitFor();
    await adminPage.close();

    console.log(engine + ': scene entrances, Back, twelve viewports, both permission roles and three dialog flows passed.');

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
