'use strict';
// Uses the real static preview module in a local browser with no live API.
module.exports=async function sparringLobbyAcceptance({browser,base,output,assert,path}){
  for(const viewport of [{width:360,height:640},{width:1280,height:720}]){
    const context=await browser.newContext({viewport});
    try{
      const page=await context.newPage(),errors=[],api=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>{if(/\/api\//.test(r.url()))api.push(r.url());});
      await page.route(base+'/sparring-a1-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css"></head><body><section id="page-gameplay"><div class="gameplay-shell"><div class="gameplay-entries"><button id="existing" aria-pressed="true">武器副本</button></div><section class="gameplay-atlas" id="test-atlas">武器副本地圖</section></div></section><div id="friend"></div></body></html>'}));
      await page.goto(base+'/sparring-a1-test');
      await page.evaluate(async()=>{window.__sp=await import('/cultivation/sparring-lobby.js');});
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),0,'module import alone is dark');
      await page.evaluate(()=>{window.__controller=window.__sp.mountSparringPreview(document);window.__sp.mountSparringPreview(document);});
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),1);
      await page.locator('#gameplay-sparring-entry').click();
      const root=page.locator('#sparring-lobby');
      assert.equal(await root.isVisible(),true);
      const bounds=await root.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width+.5);
      assert.deepEqual(await root.evaluate(el=>({tag:el.tagName,parent:el.parentElement.className,fixed:getComputedStyle(el).position==='fixed',modal:el.matches(':modal')})),{tag:'SECTION',parent:'gameplay-shell',fixed:false,modal:false});
      assert.equal(await page.locator('#test-atlas').isVisible(),false);
      await root.locator('.sp-lobby-grid').waitFor();
      const layout=await root.evaluate(el=>{
        const grid=el.querySelector('.sp-lobby-grid'),tools=grid.querySelector('.sp-lobby-tools'),rooms=grid.querySelector('.sp-public-card');
        const a=tools.getBoundingClientRect(),b=rooms.getBoundingClientRect();
        return {wide:el.clientWidth>=660,sideBySide:b.left>=a.right-1,stacked:b.top>=a.bottom-1,overflow:grid.scrollWidth>grid.clientWidth+1};
      });
      assert.equal(layout.overflow,false,'lobby grid must not overflow horizontally');
      const presentation=await root.evaluate(el=>{
        const match=el.querySelector('.sp-match-card'),rooms=el.querySelector('.sp-public-card'),join=el.querySelector('.sp-join-card'),header=el.querySelector('.sp-header');
        const a=rooms.getBoundingClientRect(),b=join.getBoundingClientRect();
        return {flat:getComputedStyle(match).backgroundImage==='none'&&getComputedStyle(match).borderTopWidth==='0px',
          header:header.contains(el.querySelector('.sp-preview')),joinBelow:b.top>=a.bottom-1,
          noOverflow:join.scrollWidth<=join.clientWidth+1};
      });
      assert.deepEqual(presentation,{flat:true,header:true,joinBelow:true,noOverflow:true});

      assert.equal(layout.wide?layout.sideBySide:layout.stacked,true,'layout follows available panel width');
      if(viewport.width<viewport.height)assert.equal(layout.stacked,true,'portrait stacks lobby cards');
      await page.screenshot({path:path.join(output,'sparring-online-lobby-'+(viewport.width<viewport.height?'portrait':'landscape')+'.png')});
      if(viewport.width>viewport.height){await page.locator('#existing').click();assert.equal(await root.isVisible(),false);await page.locator('#gameplay-sparring-entry').click();}
      assert.equal(await root.isVisible(),true);
      await root.locator('[data-sp="create"]').click();
      await root.locator('select[name="battleMode"]').selectOption('realtime');
      assert.match(await root.locator('[data-sp-rules]').textContent(),/每秒恢復 1 點/);
      await root.locator('select[name="battleMode"]').selectOption('turnBased');
      assert.match(await root.locator('[data-sp-rules]').textContent(),/每輪雙方答相同兩題/);
      await root.locator('select[name="mapId"]').selectOption('bamboo');
      await root.locator('[data-sp-settings] button[type="submit"]').click();
      assert.match(await root.locator('.sp-notice').textContent(),/青竹幽徑.*尚未建立房間/);
      await page.screenshot({path:path.join(output,'sparring-a1-'+(viewport.width<viewport.height?'portrait':'landscape')+'.png')});
      await root.locator('[data-sp="back"]').click();
      await root.locator('[data-sp="quick"]').click();assert.match(await root.locator('.sp-notice').textContent(),/不會開始配對/);
      await root.locator('#sp-code').fill('TEST123');await root.locator('[data-sp-join] button').click();assert.match(await root.locator('.sp-notice').textContent(),/不會加入房間/);
      await root.locator('[data-sp-tab="history"]').click();assert.equal(await root.locator('[data-sp-view="history"]').isVisible(),true);
      await page.keyboard.press('Escape');assert.equal(await root.isVisible(),false);
      assert.equal(await page.locator('.gameplay-shell').getAttribute('data-sparring-active'),null);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'gameplay-sparring-entry');
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('xiuxian:sparring-friend-profile',{detail:{container:document.querySelector('#friend'),uid:'u2',name:'<b>道友</b>'}})));
      await page.locator('[data-sp-friend-entry]').click();assert.equal(await root.locator('[data-sp-view="friends"]').isVisible(),true);
      assert.equal(await root.locator('[data-sp-peer]').textContent(),'邀請對象：<b>道友</b>');assert.equal(await root.locator('[data-sp-peer] b').count(),0);
      await page.evaluate(()=>window.dispatchEvent(new Event('xiuxian:user-data-ready')));
      assert.equal(await root.isVisible(),false);assert.equal(await page.locator('[data-sp-friend-entry]').count(),0);
      await page.evaluate(()=>window.__controller.destroy());
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),0);assert.equal(await page.locator('#existing').count(),1);
      // The restricted production pilot must not display a usable free-mode selector.
      await page.evaluate(()=>window.__controller=window.__sp.mountSparringPreview(document,{pilot:true}));
      await page.locator('#gameplay-sparring-entry').click();
      assert.match(await root.locator('.sp-preview').textContent(),/目前開放公平切磋/);
      assert.equal(await root.locator('[data-sp-quick-power] option[value="free"]').evaluate(option=>option.disabled),true);
      await root.locator('[data-sp="create"]').click();
      assert.equal(await root.locator('select[name="powerMode"] option[value="free"]').evaluate(option=>option.disabled),true);
      assert.equal(await root.locator('select[name="powerMode"]').inputValue(),'fair');
      assert.equal(await root.locator('[data-sp-quick-power]').inputValue(),'fair');
      await page.evaluate(()=>window.__controller.destroy());
      console.log('R0 pilot lobby free-mode controls disabled '+viewport.width+'x'+viewport.height);
      await page.evaluate(()=>window.__controller=window.__sp.mountSparringPreview(document,{pilot:false,fairOnly:true}));
      await page.locator('#gameplay-sparring-entry').click();
      assert.match(await root.locator('.sp-preview').textContent(),/1v1 · 目前開放公平切磋/);
      assert.equal(await root.locator('[data-sp-quick-power] option[value="free"]').evaluate(option=>option.disabled),true);
      await root.locator('[data-sp="create"]').click();
      assert.equal(await root.locator('select[name="powerMode"] option[value="free"]').evaluate(option=>option.disabled),true);
      assert.equal(await root.locator('select[name="powerMode"]').inputValue(),'fair');
      await page.evaluate(()=>window.__controller.destroy());
      // Actual HTML launcher survives unavailable authorization / controller destruction.
      await page.evaluate(()=>{const button=document.createElement('button');button.id='gameplay-sparring-entry';button.dataset.spLauncher='';button.textContent='玩家切磋';document.querySelector('.gameplay-entries').append(button);});
      assert.equal(await page.locator('#gameplay-sparring-entry[data-sp-launcher]').isVisible(),true);
      await page.evaluate(()=>window.__controller=window.__sp.mountSparringPreview(document,{pilot:false,fairOnly:true}));
      assert.equal(await page.locator('#gameplay-sparring-entry').count(),1);
      assert.equal(await page.locator('#gameplay-sparring-entry[data-sp-launcher]').count(),0);
      await page.locator('#gameplay-sparring-entry').click();assert.equal(await root.isVisible(),true);
      await page.evaluate(()=>window.__controller.destroy());
      assert.equal(await page.locator('#gameplay-sparring-entry[data-sp-launcher]').isVisible(),true);
      console.log('R2 static expedition launcher replacement and restoration passed '+viewport.width+'x'+viewport.height);
      assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  console.log('Sparring A1 private lobby: portrait/landscape, settings, friend preview, focus and no network passed.');
  // Use the real expedition stylesheet and an application flex shell, with
  // a reserved header and actual visible bottom dock, on compact and tall phones.
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:768,height:1024}]){
    const context=await browser.newContext({viewport});
    try{
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.route(base+'/sparring-fullbleed-test',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css"><style>
      *{box-sizing:border-box}body{margin:0;height:100dvh;display:flex;flex-direction:column;overflow:hidden}header.app-corner-header{position:fixed;inset:0 0 auto;height:42px}main{flex:1;min-height:0;margin-top:42px}#bottom-nav{position:fixed;inset:auto 0 0;height:64px}@media(max-width:700px){#bottom-nav{height:60px}}
      </style></head><body class="ui-cleanup"><header class="app-corner-header">青雲問道</header><main><section id="page-gameplay" class="gameplay-page active-page"><div class="gameplay-shell"><div class="gameplay-heading">歷練</div><div class="gameplay-entries"><button>武器副本</button></div></div></section></main><nav id="bottom-nav">導覽</nav></body></html>`}));
      await page.goto(base+'/sparring-fullbleed-test');
      await page.evaluate(async()=>{const ui=await import('/cultivation/sparring-lobby.js');window.__controller=ui.mountSparringPreview(document);});
      await page.locator('#gameplay-sparring-entry').click();
      const root=page.locator('#sparring-lobby');
      await page.waitForFunction(()=>document.querySelector('#sparring-preview-style')?.sheet&&getComputedStyle(document.querySelector('#sparring-lobby')).maxHeight==='none');
      const check=async()=>{
        const result=await root.evaluate(el=>{
          const b=el.getBoundingClientRect(),header=document.querySelector('.app-corner-header').getBoundingClientRect(),nav=document.querySelector('#bottom-nav').getBoundingClientRect(),content=el.querySelector('.sp-content');
          return {left:b.left,top:b.top-header.bottom,right:innerWidth-b.right,bottom:nav.top-b.bottom,scroll:getComputedStyle(content).overflowY,overflow:content.scrollWidth>content.clientWidth+1,radius:getComputedStyle(el).borderRadius};
        });
        for(const name of ['left','top','right','bottom'])assert.ok(Math.abs(result[name])<1.5,name+': '+JSON.stringify(result));
        assert.equal(result.scroll,'auto');assert.equal(result.overflow,false);assert.equal(result.radius,'0px');
      };
      await check();
      assert.equal(await root.locator('.sp-duel-banner').isVisible(),true);
      await page.screenshot({path:path.join(output,'sparring-fullbleed-'+viewport.width+'x'+viewport.height+'.png')});
      await root.locator('[data-sp="create"]').click();await check();
      await root.locator('[data-sp-settings] button[type="submit"]').scrollIntoViewIfNeeded();
      assert.equal(await root.locator('[data-sp-settings] button[type="submit"]').isVisible(),true);
      await root.locator('[data-sp="back"]').click();
      await root.locator('[data-sp-tab="history"]').click();await check();
      await root.locator('[data-sp="close"]').click();
      assert.equal(await root.isVisible(),false);
      assert.equal(await page.locator('.gameplay-shell').getAttribute('data-sparring-active'),null);
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  // Two isolated browser accounts use the actual A2 handler, not fake room data.
  const contexts=[],errors=[];
  try{
    async function player(uid,viewport,sync=false){
      const context=await browser.newContext({viewport});contexts.push(context);
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      await page.route(base+'/sparring-a2-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles/gameplay-page.css"></head><body><section id="page-gameplay"><div class="gameplay-shell"><div class="gameplay-entries"><button id="existing">武器副本</button></div></div></section></body></html>'}));
      await page.goto(base+'/sparring-a2-test');
      await page.evaluate(async ({uid,sync})=>{
        sessionStorage.testUid=uid;
        const ui=await import('/cultivation/sparring-lobby.js');
        const api=await import('/cultivation/sparring-room-client.js');
        window.__controller=ui.mountSparringPreview(document,{roomService:api.requestRoom,...(sync?{subscribeRoom:api.subscribeRoom,currentUid:api.currentSparringUid}:{})});
      },{uid,sync});
      await page.locator('#gameplay-sparring-entry').click();
      const root=page.locator('#sparring-lobby');
      await root.locator('[data-sp="create"]').waitFor();
      await page.waitForFunction(()=>!document.querySelector('[data-sp="create"]').disabled);
      assert.equal(await root.locator('.sp-match-card [data-sp-match-filters]').isVisible(),true);
      assert.equal(await root.locator('.sp-match-card [data-sp="quick"]').isVisible(),true);
      assert.equal(await root.locator('.sp-public-card [data-sp="list-public"]').isVisible(),true);
      return {page,root};
    }
    const a=await player('u1',{width:360,height:640}),b=await player('u2',{width:1280,height:720});
    await a.root.locator('[data-sp="create"]').click();
    await a.root.locator('[data-sp-settings] button[type="submit"]').click();
    await a.root.locator('[data-sp-view="room"]').waitFor();
    const code=await a.root.locator('[data-sp-room-code]').textContent();assert.match(code,/^[A-F0-9]{16}$/);
    assert.equal(await a.root.locator('.sp-duelist-empty').count(),1,'one unoccupied seat is clearly shown');
    assert.equal(await a.root.locator('[data-sp-members] [data-ready]').count(),1,'empty seat is not a player');
    assert.equal(await a.root.locator('.sp-room-primary [data-sp="room-friends"]').isVisible(),true);
    assert.equal(await a.root.locator('.sp-room-secondary [data-sp="edit-settings"]').isVisible(),true);
    const roomLayout=await a.root.locator('[data-sp-view="room"]').evaluate(el=>{
      const slots=[...el.querySelectorAll('.sp-duelist')].map(n=>n.getBoundingClientRect());
      return {twoSeats:slots.length===2&&slots[1].left>=slots[0].right-1,overflow:el.scrollWidth>el.clientWidth+1};
    });
    assert.deepEqual(roomLayout,{twoSeats:true,overflow:false});

    await b.root.locator('#sp-code').fill(code.toLowerCase());
    await b.root.locator('[data-sp-join] button').click();
    await b.root.locator('[data-sp-view="room"]').waitFor();
    assert.equal(await b.root.locator('[data-sp-count]').textContent(),'2/2');
    assert.equal(await b.root.locator('.sp-duelist-empty').count(),0);
    assert.equal(await b.root.locator('[data-sp-members] .sp-duelist').first().getAttribute('data-self'),'true');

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
    await a.root.locator('[data-sp-tab="lobby"]').click();
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp-count]').textContent==='2/2');
    assert.equal(await a.root.locator('[data-sp="start"]').isEnabled(),false);
    assert.equal(await b.root.locator('[data-sp="edit-settings"]').isVisible(),false);
    await a.root.locator('[data-sp="ready"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp="ready"]').textContent==='取消準備');
    await b.root.locator('[data-sp="ready"]').click();
    await b.page.waitForFunction(()=>document.querySelector('[data-sp="ready"]').textContent==='取消準備');
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.page.waitForFunction(()=>!document.querySelector('[data-sp="start"]').disabled);
    await a.root.locator('[data-sp="edit-settings"]').click();
    await a.root.locator('select[name="mapId"]').selectOption('bamboo');
    await a.root.locator('[data-sp-settings] button[type="submit"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp-room-settings]').textContent.includes('青竹幽徑'));
    assert.equal(await a.root.locator('[data-sp-members] [data-ready="false"]').count(),2);
    await b.root.locator('[data-sp="refresh-room"]').click();
    await b.page.waitForFunction(()=>document.querySelector('[data-sp="ready"]').textContent==='準備');
    await a.root.locator('[data-sp="ready"]').click();
    await b.root.locator('[data-sp="ready"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp="ready"]').textContent==='取消準備');
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.page.waitForFunction(()=>!document.querySelector('[data-sp="start"]').disabled);
    await a.page.screenshot({path:path.join(output,'sparring-a4-ready-portrait.png')});
    await a.root.locator('[data-sp="start"]').click();
    await a.page.waitForFunction(()=>document.querySelector('[data-sp-room-phase]').textContent.includes('場次已建立'));
    assert.equal(await a.root.locator('[data-sp="start"]').isVisible(),false);
    await b.root.locator('[data-sp="refresh-room"]').click();
    await b.page.waitForFunction(()=>document.querySelector('[data-sp-room-phase]').textContent.includes('場次已建立'));
    await b.page.screenshot({path:path.join(output,'sparring-a4-pending-landscape.png')});
    await b.root.locator('[data-sp="leave"]').click();await b.root.locator('[data-sp-view="lobby"]').waitFor();
    await a.root.locator('[data-sp="refresh-room"]').click();
    await a.root.locator('[data-sp-view="lobby"]').waitFor();
    // A5: two independent live clients; no manual refresh to see updates.
    await a.page.evaluate(()=>window.__controller.destroy());await b.page.evaluate(()=>window.__controller.destroy());
    const x=await player('u1',{width:360,height:640},true),y=await player('u2',{width:1280,height:720},true);
    await x.root.locator('[data-sp="create"]').click();
    await x.root.locator('[data-sp-settings] button[type="submit"]').click();
    await x.root.locator('[data-sp-view="room"]').waitFor();
    const liveCode=await x.root.locator('[data-sp-room-code]').textContent();
    await y.root.locator('#sp-code').fill(liveCode);await y.root.locator('[data-sp-join] button').click();
    await y.root.locator('[data-sp-view="room"]').waitFor();
    await x.page.waitForFunction(()=>document.querySelector('[data-sp-count]').textContent==='2/2');
    await x.root.locator('[data-sp="ready"]').click();await y.root.locator('[data-sp="ready"]').click();
    await x.page.waitForFunction(()=>!document.querySelector('[data-sp="start"]').disabled);
    await x.root.locator('[data-sp="edit-settings"]').click();
    await x.root.locator('select[name="mapId"]').selectOption('ruins');
    await x.root.locator('[data-sp-settings] button[type="submit"]').click();
    await y.page.waitForFunction(()=>document.querySelector('[data-sp-room-settings]').textContent.includes('古陣遺墟'));
    assert.equal(await y.root.locator('[data-sp-members] [data-ready="false"]').count(),2);
    // A disabled Ready button or remote revision can leave focus on body.
    // Escape still closes, and does not abandon the authoritative room.
    await y.page.evaluate(()=>document.activeElement?.blur());
    assert.equal(await y.page.evaluate(()=>document.activeElement===document.body),true);
    // Close/reopen and full page remount restore authoritative membership.
    await y.page.keyboard.press('Escape');await y.root.waitFor({state:'hidden'});
    await y.page.reload();
    await y.page.evaluate(async()=>{const ui=await import('/cultivation/sparring-lobby.js'),api=await import('/cultivation/sparring-room-client.js');window.__controller=ui.mountSparringPreview(document,{roomService:api.requestRoom,subscribeRoom:api.subscribeRoom,currentUid:api.currentSparringUid});});
    await y.page.locator('#gameplay-sparring-entry').click();
    await y.root.locator('[data-sp-view="room"]').waitFor();
    assert.equal(await y.root.locator('[data-sp-room-code]').textContent(),liveCode);
    await x.root.locator('[data-sp="ready"]').click();await y.root.locator('[data-sp="ready"]').click();
    await x.page.waitForFunction(()=>!document.querySelector('[data-sp="start"]').disabled);
    await x.root.locator('[data-sp="start"]').click();
    await y.page.waitForFunction(()=>document.querySelector('[data-sp-room-phase]').textContent.includes('雙方戰力已鎖定'));
    assert.match(await x.root.locator('[data-sp-room-phase]').textContent(),/雙方戰力已鎖定/);
    await y.root.locator('[data-sp="leave"]').click();
    await x.root.locator('[data-sp-view="lobby"]').waitFor();
    await y.root.locator('[data-sp-view="lobby"]').waitFor();
    await x.page.evaluate(()=>{sessionStorage.testUid='u3';window.dispatchEvent(new Event('xiuxian:user-data-ready'));});
    await x.root.waitFor({state:'hidden'});
    await x.page.locator('#gameplay-sparring-entry').click();
    assert.equal(await x.root.locator('[data-sp-room-code]').textContent(),'');
    await x.page.evaluate(()=>window.__controller.destroy());await y.page.evaluate(()=>window.__controller.destroy());
    assert.deepEqual(errors,[]);
  }finally{for(const context of contexts)await context.close();}
  console.log('Sparring A2 actual local API: private create, code join, refresh, guest leave, host close and expired code rejection passed.');
};
