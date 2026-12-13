'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
(async()=>{
 const engine=process.env.REALM_BROWSER==='webkit'?webkit:chromium;
 const executablePath=engine===chromium?process.env.TACTICAL_CHROMIUM:undefined;
 const browser=await engine.launch({headless:true,executablePath});
 try{
  const page=await browser.newPage();
  const css=fs.readFileSync('public/styles/daily-meditation-rewards.css','utf8');
  const ledger=fs.readFileSync('public/cultivation/realm-guidance.js','utf8');
  const presentation=fs.readFileSync('public/cultivation/daily-meditation-rewards.js','utf8');
  const quest=fs.readFileSync('public/cultivation/quest-system.js','utf8');
  const safe=quest.slice(quest.indexOf('  function safeReminderContext('),quest.indexOf('  function peekGuidanceReminder('));
  assert.ok(safe.includes('data-realm-confirmed-settlement'));
  await page.setContent('<style>'+css+'</style><main id="result" style="width:min(300px,100%);padding:4px;box-sizing:border-box"><h2>已確認結算</h2><div data-trial-realm-guidance></div><p>獲得修為</p></main>');
  await page.addScriptTag({content:ledger});await page.addScriptTag({content:presentation});
  await page.addScriptTag({content:safe+'\nwindow.isRealmGuidanceSettlementSafe=safeReminderContext;'});
  await page.evaluate(()=>{
   window.owner='a';window.getRealmUserUid=()=>owner;window.telemetry=[];window.trackRealmReminderAnalytics=async(uid,event,action)=>{window.telemetry.push({uid,event,action});return true;};window.L=QARealmGuidance.ledger();
   window.state={kind:'capped',currentId:'qi',targetId:'foundation',targetRealm:'築基',full:true,missingTasks:[{id:'weapon',metric:'weaponUpgrade',title:'初煉靈兵'}]};
   window.getRealmPromotionGuidance=()=>state;
   window.peekRealmGuidanceReminder=(safe,host)=>L.peek(owner,state,safe&&isRealmGuidanceSettlementSafe(host));
   window.acknowledgeRealmGuidanceReminder=(id,safe,host)=>L.acknowledge(owner,state,id,safe&&isRealmGuidanceSettlementSafe(host));
   window.requestRealmGuidanceDisplay=async(id,host)=>({granted:L.acknowledge(owner,state,id,isRealmGuidanceSettlementSafe(host))});
   window.openCultivationPathQuests=()=>window.navigations=(window.navigations||0)+1;
   window.mountReceipt=()=>{const uid=owner;QARewardPresentation.attachGuidance(document.getElementById('result'),{uid,receiptId:'receipt-'+uid,isCurrent:()=>owner===uid});};
   L.update(owner,null,state);
   const story=document.createElement('div');story.id='xiuxian-story-layer';document.body.append(story);mountReceipt();
  });
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.mr-realm-guidance').count(),0);
  assert.equal(await page.evaluate(()=>L.peek(owner,state,true)?.type),'capped');
  assert.equal(await page.evaluate(()=>telemetry.length),0);
  await page.evaluate(()=>document.getElementById('xiuxian-story-layer').remove());
  await page.locator('.mr-realm-guidance').waitFor();
  await page.waitForFunction(()=>L.peek(owner,state,true)===null);
  await page.waitForFunction(()=>telemetry.some(e=>e.action==='exposure'));
  assert.match(await page.locator('.mr-realm-guidance').innerText(),/修為已滿溢/);
  assert.match(await page.locator('[data-trial-realm-guidance] .mr-realm-guidance').innerText(),/尚缺 初煉靈兵/);
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:667,height:375},{width:1440,height:900}]){
   await page.setViewportSize(viewport);assert.ok(await page.locator('#result').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  }
  await page.evaluate(()=>{
    const host=document.getElementById('result');host.setAttribute('data-realm-confirmed-settlement','');host.classList.add('tc-dialog');
    document.body.classList.add('xianxia-theme','ui-cleanup');
    const battle=document.createElement('div');battle.id='tactical-combat';document.body.append(battle);battle.append(host);
    const competing=document.createElement('style');competing.textContent='#tactical-combat .tc-dialog button{background:#1b1812!important;color:#34291a!important}';document.head.append(competing);
  });
  const cappedButton=page.getByRole('button',{name:'查看仙道任務'});
  const cappedStyle=await cappedButton.evaluate(button=>{
    const css=getComputedStyle(button);return {bg:css.backgroundColor,fg:css.color};
  });
  assert.deepEqual(cappedStyle,{bg:'rgb(236, 200, 120)',fg:'rgb(45, 32, 18)'});
  await cappedButton.click();assert.equal(await page.evaluate(()=>window.navigations),1);
  await page.waitForFunction(()=>telemetry.some(e=>e.action==='click'));
  assert.deepEqual(await page.evaluate(()=>telemetry.map(e=>[e.uid,e.event.target,e.action])),[['a','foundation','exposure'],['a','foundation','click']]);
  await page.evaluate(()=>{
    const host=document.getElementById('result');document.body.append(host);
    host.removeAttribute('data-realm-confirmed-settlement');host.classList.remove('tc-dialog');
    document.getElementById('tactical-combat').remove();
  });
  await page.evaluate(()=>{QARewardPresentation.detachGuidance();mountReceipt();});
  await page.waitForTimeout(100);assert.equal(await page.locator('.mr-realm-guidance').count(),0,'same gate does not repeat');
  await page.evaluate(()=>{const old=state;state={...state,kind:'ready',missingTasks:[],ready:true};L.update(owner,old,state);window.dispatchEvent(new Event('xiuxian:realm-guidance-updated'));});
  await page.locator('.mr-realm-guidance').waitFor();assert.match(await page.locator('.mr-realm-guidance').innerText(),/突破契機已至/);
  await page.evaluate(()=>{owner='b';window.dispatchEvent(new Event('xiuxian:user-ready'));});await page.locator('.mr-realm-guidance').waitFor({state:'detached'});
  await page.evaluate(()=>{L.update(owner,null,state);const battle=document.createElement('div');battle.id='tactical-combat';document.body.append(battle);battle.append(document.getElementById('result'));mountReceipt();});
  await page.waitForTimeout(100);assert.equal(await page.locator('.mr-realm-guidance').count(),0,'live battle not allowed');
  await page.evaluate(()=>{
    const host=document.getElementById('result');host.setAttribute('data-realm-confirmed-settlement','');host.classList.add('tc-dialog');
    document.body.classList.add('xianxia-theme','ui-cleanup');
    const next=document.createElement('button');next.setAttribute('data-next-stage','');next.textContent='前往第 5 關';host.append(next);
  });
  // A confirmed settlement must signal the state/receipt transition; a live battle must never consume a reminder.
  await page.evaluate(()=>window.dispatchEvent(new Event('xiuxian:realm-guidance-updated')));
  await page.locator('.mr-realm-guidance').waitFor();assert.match(await page.locator('.mr-realm-guidance').innerText(),/突破契機已至/);
  const primary=page.locator('.mr-realm-promote-primary');await primary.waitFor();
  const style=await primary.evaluate(button=>{const css=getComputedStyle(button);return {bg:css.backgroundImage,height:button.getBoundingClientRect().height,opacity:css.opacity,beforeNext:!!(button.parentElement.compareDocumentPosition(document.querySelector('[data-next-stage]'))&Node.DOCUMENT_POSITION_FOLLOWING)};});
  assert.match(style.bg,/linear-gradient/);assert.ok(style.height>=48);assert.equal(style.opacity,'1');assert.equal(style.beforeNext,true);
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await primary.evaluate(b=>getComputedStyle(b).animationName),'none');
  await page.evaluate(()=>document.getElementById('tactical-combat').remove());
  console.log('Confirmed settlement guidance, deferred story, priority, account and battle guards passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
