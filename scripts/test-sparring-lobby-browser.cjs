'use strict';
// Uses the real static preview module in a local browser with no live API.
module.exports=async function sparringLobbyAcceptance({browser,base,output,assert,path}){
  for(const viewport of [{width:360,height:640},{width:1280,height:720}]){
    const context=await browser.newContext({viewport});
    try{
      const page=await context.newPage(),errors=[],api=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>{if(/\/api\//.test(r.url()))api.push(r.url());});
      await page.route(base+'/sparring-a1-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css"></head><body><section id="page-gameplay"><div class="gameplay-shell"><div class="gameplay-entries"><button id="existing">武器副本</button></div></div></section><div id="friend"></div></body></html>'}));
      await page.goto(base+'/sparring-a1-test');
      await page.evaluate(async()=>{window.__sp=await import('/cultivation/sparring-lobby.js');});
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),0,'module import alone is dark');
      await page.evaluate(()=>{window.__controller=window.__sp.mountSparringPreview(document);window.__sp.mountSparringPreview(document);});
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),1);
      await page.locator('#gameplay-sparring-entry').click();
      const root=page.locator('#sparring-lobby');
      assert.equal(await root.isVisible(),true);
      const bounds=await root.boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+.5&&bounds.y+bounds.height<=viewport.height+.5);
      await root.locator('[data-sp="create"]').click();
      await root.locator('select[name="battleMode"]').selectOption('realtime');
      assert.match(await root.locator('[data-sp-rules]').textContent(),/每秒恢復 1 點/);
      await root.locator('select[name="battleMode"]').selectOption('turnBased');
      assert.match(await root.locator('[data-sp-rules]').textContent(),/雙方同時各答兩題/);
      await root.locator('select[name="mapId"]').selectOption('bamboo');
      await root.locator('[data-sp-settings] button[type="submit"]').click();
      assert.match(await root.locator('.sp-notice').textContent(),/青竹幽徑.*尚未建立房間/);
      await page.screenshot({path:path.join(output,'sparring-a1-'+(viewport.width<viewport.height?'portrait':'landscape')+'.png')});
      await root.locator('[data-sp="back"]').click();
      await root.locator('[data-sp="quick"]').click();assert.match(await root.locator('.sp-notice').textContent(),/不會開始配對/);
      await root.locator('#sp-code').fill('TEST123');await root.locator('[data-sp-join] button').click();assert.match(await root.locator('.sp-notice').textContent(),/不會加入房間/);
      await root.locator('[data-sp-tab="history"]').click();assert.equal(await root.locator('[data-sp-view="history"]').isVisible(),true);
      await page.keyboard.press('Escape');assert.equal(await root.isVisible(),false);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'gameplay-sparring-entry');
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('xiuxian:sparring-friend-profile',{detail:{container:document.querySelector('#friend'),uid:'u2',name:'<b>道友</b>'}})));
      await page.locator('[data-sp-friend-entry]').click();assert.equal(await root.locator('[data-sp-view="friends"]').isVisible(),true);
      assert.equal(await root.locator('[data-sp-peer]').textContent(),'邀請對象：<b>道友</b>');assert.equal(await root.locator('[data-sp-peer] b').count(),0);
      await page.evaluate(()=>window.dispatchEvent(new Event('xiuxian:user-data-ready')));
      assert.equal(await root.isVisible(),false);assert.equal(await page.locator('[data-sp-friend-entry]').count(),0);
      await page.evaluate(()=>window.__controller.destroy());
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),0);assert.equal(await page.locator('#existing').count(),1);
      assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  console.log('Sparring A1 private lobby: portrait/landscape, settings, friend preview, focus and no network passed.');
  // Two isolated browser accounts use the actual A2 handler, not fake room data.
  const contexts=[],errors=[];
  try{
    async function player(uid,viewport){
      const context=await browser.newContext({viewport});contexts.push(context);
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      await page.route(base+'/sparring-a2-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css"></head><body><section id="page-gameplay"><div class="gameplay-shell"><div class="gameplay-entries"><button id="existing">武器副本</button></div></div></section></body></html>'}));
      await page.goto(base+'/sparring-a2-test');
      await page.evaluate(async uid=>{
        sessionStorage.testUid=uid;
        const ui=await import('/cultivation/sparring-lobby.js');
        const api=await import('/cultivation/sparring-room-client.js');
        ui.mountSparringPreview(document,{roomService:api.requestRoom});
      },uid);
      await page.locator('#gameplay-sparring-entry').click();
      const root=page.locator('#sparring-lobby');
      await root.locator('[data-sp="create"]').waitFor();
      await page.waitForFunction(()=>!document.querySelector('[data-sp="create"]').disabled);
      return {page,root};
    }
    const a=await player('u1',{width:360,height:640}),b=await player('u2',{width:1280,height:720});
    await a.root.locator('[data-sp="create"]').click();
    await a.root.locator('[data-sp-settings] button[type="submit"]').click();
    await a.root.locator('[data-sp-view="room"]').waitFor();
    const code=await a.root.locator('[data-sp-room-code]').textContent();assert.match(code,/^[A-F0-9]{16}$/);
    await b.root.locator('#sp-code').fill(code.toLowerCase());
    await b.root.locator('[data-sp-join] button').click();
    await b.root.locator('[data-sp-view="room"]').waitFor();
    assert.equal(await b.root.locator('[data-sp-count]').textContent(),'2/2');
    assert.match(await b.root.locator('[data-sp-members]').textContent(),/訪客（我方）/);
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp-count]').textContent==='2/2');
    for(const p of [a,b])await p.page.screenshot({path:path.join(output,'sparring-a2-'+(p===a?'portrait':'landscape')+'.png')});
    await b.root.locator('[data-sp="leave"]').click();
    await b.root.locator('[data-sp-view="lobby"]').waitFor();
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp-count]').textContent==='1/2');
    await a.root.locator('[data-sp="leave"]').click();
    await a.root.locator('[data-sp-view="lobby"]').waitFor();
    await b.root.locator('#sp-code').fill(code);await b.root.locator('[data-sp-join] button').click();
    await b.root.locator('.sp-notice').waitFor();assert.match(await b.root.locator('.sp-notice').textContent(),/不存在或已過期/);
    // A3: public discovery, quick match, real durable friend invitation.
    await a.root.locator('[data-sp="quick"]').click();
    await a.root.locator('[data-sp-view="room"]').waitFor();
    const publicCode=await a.root.locator('[data-sp-room-code]').textContent();
    await b.root.locator('[data-sp="list-public"]').click();
    await b.root.locator('[data-sp="join-public"]').waitFor();
    assert.ok(!(await b.root.locator('[data-sp-public]').textContent()).includes(publicCode));
    await b.root.locator('[data-sp="quick"]').click();
    await b.root.locator('[data-sp-view="room"]').waitFor();
    assert.equal(await b.root.locator('[data-sp-room-code]').textContent(),publicCode);
    await b.root.locator('[data-sp="leave"]').click();await b.root.locator('[data-sp-view="lobby"]').waitFor();
    await a.root.locator('[data-sp="room-friends"]').click();
    await a.root.locator('[data-sp="invite-friend"]').waitFor();
    await a.root.locator('[data-sp="invite-friend"]').click();
    await a.root.locator('[data-sp="revoke"]').waitFor();
    await b.root.locator('[data-sp-tab="friends"]').click();
    await b.root.locator('[data-sp="accept"]').waitFor();
    await b.page.screenshot({path:path.join(output,'sparring-a3-invite-landscape.png')});
    await b.root.locator('[data-sp="accept"]').click();
    await b.root.locator('[data-sp-view="room"]').waitFor();
    assert.equal(await b.root.locator('[data-sp-count]').textContent(),'2/2');
    await b.root.locator('[data-sp="leave"]').click();await b.root.locator('[data-sp-view="lobby"]').waitFor();
    await a.root.locator('[data-sp-tab="lobby"]').click();
    await a.root.locator('[data-sp="leave"]').click();await a.root.locator('[data-sp-view="lobby"]').waitFor();
    assert.deepEqual(errors,[]);
  }finally{for(const context of contexts)await context.close();}
  console.log('Sparring A2 actual local API: private create, code join, refresh, guest leave, host close and expired code rejection passed.');
};
