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
const entry = index.match(/<button class="celebration-entry"[\s\S]+?<\/button>/)[0];
const sections = index.match(/<section id="page-launch-[^>]+><\/section>/g).join('');
const start = Rules.draft({ startDate: '2027-01-01' });
const uid = 'browser-player';
const env = { LAUNCH_CELEBRATION_ENABLED: '1', NODE_ENV: 'test' };

const html = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/styles/home-wireframe.css"><link rel="stylesheet" href="/styles/launch-celebration.css"><style>
*{box-sizing:border-box}body{margin:0;background:#172b22;color:ivory}body .hidden{display:none!important}
main{height:100vh;overflow:auto}button{background:none} [hidden]{display:none!important}
</style><body class="ui-cleanup"><main>
<section class="page-section active-page" id="page-home"><div class="home-layout">
 <div class="home-profile-column">宗門</div><div class="home-trial-column">問道試煉</div>
 <div class="home-shortcut-column"><aside class="home-wireframe-rail is-left">
 <button class="home-wireframe-shortcut" data-home-action="store">商店</button></aside><aside class="home-wireframe-rail is-right">
 <button class="home-wireframe-shortcut" data-home-action="demon-domain">魔域</button></aside>${entry}</div></div>
<button id="open-admin" onclick="switchToPage('page-admin')">管理</button></section>
${sections}
<section id="page-admin" class="page-section hidden"><h2>管理後台</h2>
<section id="admin-launch-celebration" data-admin-section-title="慶典營運" hidden></section></section></main>
<script>
window.getCurrentUserData=()=>({uid:'${uid}',isAdmin:true,stats:{}});
window.QADialogs={confirmAction:async()=>true};
window.switchToPage=id=>{
  document.querySelectorAll('.page-section').forEach(el=>{
    el.classList.toggle('active-page',el.id===id);el.classList.toggle('hidden',el.id!==id);
  });
  document.querySelector('main').scrollTo(0,0);
  window.dispatchEvent(new CustomEvent('xiuxian:page-switched',{detail:{pageId:id}}));
};
</script>
<script src="/cultivation/admin-panel-collapsible.js"></script>
<script type="module" src="/cultivation/launch-celebration.js"></script></body></html>`;

async function run(name, options = {}) {
  const { db } = setup();
  await db.doc('users/' + uid).set({uid,isAdmin:true,stats:{gold:0,realmDungeonGateV1:{manualPromotion:true,highestScore:120}}});
  await Store.configRef(db).set({...start,publishedAt:start.startAt-1});
  const auth={ verifyIdToken:async token=>{
    assert.equal(token,'fixture-token');
    return {uid,aud:PROJECT_IDS.A,iss:'https://securetoken.google.com/'+PROJECT_IDS.A};
  }};
  const app = express();
  app.use(express.json());
  app.get('/',(req,res)=>res.type('html').send(html));
  app.get('/cultivation/data/project-repository.js',(req,res)=>res.type('js').send(`
    export const getMainUser=()=>({uid:'${uid}'});
    export const authenticatedMainFetch=(url,init={})=>fetch(url,{...init,headers:{Authorization:'Bearer fixture-token','Content-Type':'application/json'}});
  `));
  for(const action of ['status','collection'])
    app.get('/api/launch-celebration/'+action,createHandler(action,{resolve:()=>({db,auth}),clock:()=>start.startAt+1000,env}));
  for(const action of ['admin','redeem','trial-start','trial-action'])
    app.post('/api/launch-celebration/'+action,createHandler(action,{resolve:()=>({db,auth}),clock:()=>start.startAt+1000,env}));
  app.use(express.static(sprites));
  const server=await new Promise(resolve=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener));});
  let browser;
  try{
    browser=await engines[name].launch({headless:true,...options});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('[data-launch-entry]').waitFor();
    for(const viewport of [{width:390,height:844},{width:820,height:1180},{width:780,height:430}]){
      await page.setViewportSize(viewport);
      await page.waitForFunction(({width,height})=>{
        const entry=document.querySelector('[data-launch-entry]');
        const home=entry.closest('.home-layout');
        const demon=home.querySelector('[data-home-action=demon-domain]');
        const available=(width<height?home:entry.parentElement).getBoundingClientRect();
        const actual=entry.getBoundingClientRect();
        return actual.top>=demon.getBoundingClientRect().bottom&&actual.width>=available.width-(width<height?48:2);
      },viewport);
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('[data-launch-entry]').click();
    const center=page.locator('#page-launch-celebration');
    await center.getByRole('button',{name:'七日仙緣',exact:true}).first().click();
    assert.match(await center.innerText(),/累計登入 1 \/ 7 日/);
    assert.equal(await center.locator('.launch-tabs').evaluate(el=>getComputedStyle(el).flexDirection),'row');
    const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
    assert.equal(await noOverflow(),true);
    await center.getByRole('button',{name:'前往開山寶閣'}).click();
    const shop=page.locator('#page-launch-shop');
    await shop.getByRole('button',{name:'頭像框',exact:true}).click();
    await shop.locator('[data-launch=buy]').click();
    await shop.getByText('兌換成功，獎勵已入帳。').waitFor();
    assert.match(await shop.innerText(),/已兌換/);
    assert.equal((await db.doc('launchCelebrationPlayers/'+uid).get()).data().spent,40);
    await shop.getByRole('button',{name:'返回慶典'}).click();
    assert.match(await center.innerText(),/累計登入 1 \/ 7 日/);
    await page.setViewportSize({width:1100,height:680});
    assert.equal(await center.locator('.launch-tabs').evaluate(el=>getComputedStyle(el).flexDirection),'column');
    assert.equal(await noOverflow(),true);
    await center.getByRole('button',{name:'開山試煉',exact:true}).click();
    await center.getByRole('button',{name:'進入青雲祖庭'}).click();
    const trial=page.locator('#page-launch-trial');
    await trial.getByRole('button',{name:'初識青雲',exact:true}).click();
    await trial.getByRole('button',{name:'開雲斬 · 2'}).click();
    await trial.getByRole('button',{name:'4 欄 4 列 劍靈',exact:true}).click();
    await trial.getByText('試煉通關',{exact:true}).waitFor();
    await trial.getByRole('button',{name:'返回慶典'}).click();
    await center.getByRole('button',{name:'返回宗門'}).click();
    await page.locator('#open-admin').click();
    await page.locator('[data-area=launch]').click();
    await page.getByRole('button',{name:/慶典營運.*點擊展開/}).click();
    const admin=page.locator('#admin-launch-celebration');
    await admin.getByText(/規則已鎖定/).waitFor();
    assert.equal(await admin.getByRole('button',{name:'儲存草稿'}).isDisabled(),true);
    await admin.getByPlaceholder('玩家 UID').fill(uid);
    await admin.getByRole('button',{name:'查詢',exact:true}).click();
    await admin.getByText('已讀取真實流水').waitFor();
    assert.deepEqual(errors,[]);
    console.log(name+': responsive celebration, real D1 redemption, trial and admin passed');
  } finally {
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
