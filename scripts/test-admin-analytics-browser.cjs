'use strict';
// Actual admin navigation and analytics modules, isolated fixture API; no production accounts.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require('playwright');
const {buildReport}=require('../player-analytics-api.cjs').__test;
const E=require('../player-engagement.cjs');
const root=path.join(__dirname,'..','public','cultivation'),now=new Date('2026-12-09T04:00:00Z');
const day='2026-12-09',profile={uid:'test-player',cohortEligible:true,firstDay:'2026-12-09',seenDays:[day],lastDay:day};
const user={uid:'test-player',displayName:'測試修士',stats:{totalScore:20}};
const days=[{uid:user.uid,day,presenceAtMs:now.getTime(),presenceSeconds:60,presenceHours:Array.from({length:24},(_,i)=>i===12?60:0)}];
const samples=[{uid:user.uid,day,at:now,type:'verified_answer',mode:'trial',correct:true}];
const calls=[];
const html='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font-family:sans-serif;background:#101716;color:white}.hidden,[hidden]{display:none!important}#page-admin{padding:8px;box-sizing:border-box;max-width:100%}#page-admin *{box-sizing:border-box}.glass-panel{padding:10px}button{cursor:pointer}</style><button id="nav-admin" onclick="document.querySelector(\'#page-admin\').classList.remove(\'hidden\')">管理</button><main id="page-admin" class="hidden"><h2>管理後台</h2><section id="existing-admin-accounts" data-admin-section-title="帳號管理"><button id="existing-account-action">原有管理操作</button></section></main><script>window.__auth={currentUser:{uid:"admin",getIdToken:async()=>"test-token"}};window.getCurrentUserData=()=>window.__auth.currentUser?{uid:"admin",isAdmin:true}:null;window.__authCallbacks=[];window.logoutFixture=()=>{window.__auth.currentUser=null;window.__authCallbacks.forEach(f=>f(null));};</script><script src="/admin-panel-collapsible.js"></script><script type="module" src="/admin-player-analytics.js"></script></html>';
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost'),p=url.pathname;
  const send=(body,type='application/json',status=200)=>{res.writeHead(status,{'Content-Type':type});res.end(typeof body==='string'?body:JSON.stringify(body));};
  if(p==='/')return send(html,'text/html; charset=utf-8');
  if(p==='/firebase-app.js')return send('export const getApp=()=>({});','text/javascript');
  if(p==='/firebase-auth.js')return send('export const getAuth=()=>window.__auth; export const onAuthStateChanged=(a,f)=>{window.__authCallbacks.push(f);f(a.currentUser);};','text/javascript');
  if(['/admin-player-analytics.js','/admin-panel-collapsible.js'].includes(p)){
    const source=fs.readFileSync(path.join(root,p.slice(1)),'utf8').replaceAll('https://www.gstatic.com/firebasejs/10.7.1/','/');
    return send(source,'text/javascript');
  }
  if(p.startsWith('/api/admin/player-analytics')){
    if(req.headers.authorization!=='Bearer test-token')return send({error:'拒絕存取'},'application/json',403);
    let body='';for await(const chunk of req)body+=chunk;
    const input=JSON.parse(body||'{}');calls.push({p,input});
    if(p.endsWith('/players'))return send({...E.queryPlayers(E.playerRows({accounts:[user],profiles:[profile],days,today:day}),input),truncated:false});
    if(p.endsWith('/player'))return send(E.details({user,profile,days,events:samples,now:now.getTime(),range:input.range,truncated:false}));
    if(p.endsWith('/economy'))return send(require('../economy-analytics.cjs').report({accounts:[],pointers:[],events:[],listings:[],from:day,to:day}));
    if(p.endsWith('/insights'))return send(require('../operations-insights.cjs').report({today:day,range:input.range||7,profiles:[],days:[],events:[],listings:[]}));
    if(p.endsWith('/system'))return send({from:day,to:day,backend:'D1',process:require('../system-analytics.cjs').snapshot(),devices:[],buffer:{active:0,items:0},operations:[]});
    if(p.endsWith('/learning'))return send({from:day,to:day,learning:require('../learning-analytics.cjs').summarize(samples),operations:require('../learning-analytics.cjs').operations([]),referenceCoverage:{indexedGroups:0,coveredGroups:0,approvedQuestions:0,rows:[]},quality:{byDifficulty:{}}});
    if(p.endsWith('/balance'))return send(require('../combat-balance.cjs').report({accounts:[user.uid],manuals:[],days,events:samples,from:day,to:day,filters:input.filters}));
    if(p.endsWith('/online'))return send({online:1,asOf:now.toISOString(),truncated:false});
    const result=buildReport({visitors:[],players:[profile],days,events:samples,samples,accounts:[user],now,range:input.range,truncated:false});
    result.realmGuidance=require('../realm-analytics.cjs').report({events:[],from:day,to:day,now:now.getTime()});
    return send(result);
  }
  return send('not found','text/plain',404);
});
async function run(engine,name,origin){
  const browser=await engine.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin);await page.locator('#admin-dashboard-nav').waitFor({state:'attached'});
    await page.locator('#nav-admin').click();
    await page.locator('#apa-overview .apa-stat').first().waitFor();
    assert.equal(await page.locator('#admin-dashboard-nav button').count(),10);
    assert.equal(await page.locator('button[data-area=launch]').innerText(),'慶典營運');
    assert.match(await page.locator('#apa-overview').innerText(),/仙道晉升引導/);
    assert.match(await page.locator('#apa-overview').innerText(),/各境界成長漏斗/);
    assert.match(await page.locator('#apa-overview').innerText(),/各仙道任務未完成率/);
    assert.match(await page.locator('#apa-overview').innerText(),/前端自報/);
    assert.equal(calls.filter(x=>x.p.endsWith('/players')).length,0,'player list is lazy');
    await page.locator('button[data-area="players"]').click();
    await page.locator('#apa-player-list button').first().waitFor();
    assert.equal(await page.locator('#apa-player-list button').count(),1);
    await page.locator('#apa-player-filters input').fill('測試');
    await page.locator('#apa-player-filters select[name="realm"]').selectOption('築基');
    await page.locator('#apa-player-filters select[name="status"]').selectOption('light');
    await page.locator('#apa-player-filters button').click();
    await page.waitForFunction(()=>document.querySelector('#apa-list-status')?.textContent.includes('1 位符合'));
    assert.ok(calls.some(x=>x.p.endsWith('/players')&&x.input.search==='測試'&&x.input.realm==='築基'&&x.input.status==='light'));
    await page.locator('#apa-player-list button').first().click();
    await page.locator('#apa-player-detail .apa-timeline').waitFor();
    assert.match(await page.locator('#apa-player-detail').innerText(),/伺服器確認作答/);
    assert.equal(await page.locator('#apa-player-detail .apa-heat-cell').count(),168);
    await page.locator('#apa-player-detail button').first().click();
    assert.equal(await page.locator('#apa-player-detail').isVisible(),false);
    const accountCard=page.locator('.admin-collapse-card').filter({has:page.locator('#existing-admin-accounts')});
    await accountCard.locator('.admin-collapse-head').click();
    await page.locator('#existing-account-action').waitFor();
    await page.locator('button[data-area="engagement"]').click();
    await page.locator('#apa-participation .apa-heat-cell').first().waitFor();
    assert.match(await page.locator('#apa-participation').innerText(),/D30 留存/);
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'no page-wide overflow at '+width);
    }
    assert.equal(calls.filter(x=>x.p.endsWith('/balance')).length,0,'balance is lazy');
    await page.locator('button[data-area="battle"]').click();
    await page.locator('#apa-balance form').waitFor();
    assert.match(await page.locator('#apa-balance').innerText(),/武器持有、裝備及戰鬥表現/);
    await page.locator('#apa-balance form button').click();
    await page.locator('#apa-balance form').waitFor();
    await page.locator('button[data-area="modes"]').click();
    await page.locator('#apa-mode-participation table').waitFor();
    assert.match(await page.locator('#apa-mode-participation').innerText(),/問道試煉/);
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'balance overflow at '+width);
    }
    assert.equal(calls.filter(x=>x.p.endsWith('/learning')).length,0,'learning analytics lazy');
    await page.locator('button[data-area="learning"]').click();
    await page.locator('#apa-learning-detail form').waitFor();
    assert.match(await page.locator('#apa-learning-detail').innerText(),/首次觀測正確率/);
    await page.locator('#apa-learning-detail form button').click();
    await page.locator('#apa-learning-detail form').waitFor();
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'learning overflow at '+width);
    }
    for(const [area,id,title] of [['economy','apa-economy','資源產出'],['system','apa-system-detail','API 服務效能']]){
      assert.equal(calls.filter(x=>x.p.endsWith('/'+area)).length,0,'lazy '+area);
      await page.locator('button[data-area="'+area+'"]').click();
      await page.locator('#'+id+' .apa-stat').first().waitFor();
      assert.ok((await page.locator('#'+id).innerText()).includes(title));
      for(const width of [320,390,768,1280]){
        await page.setViewportSize({width,height:844});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'ops overflow '+area+' '+width);
      }
    }
    await page.locator('#apa-insights select').waitFor();
    assert.match(await page.locator('#apa-insights').innerText(),/智慧營運與異常偵測/);
    await page.locator('#apa-insights select').selectOption('balance');
    assert.match(await page.locator('#apa-insights').innerText(),/沒有達門檻/);
    // Exercise the navigation destinations at each supported width, including tools.
    for(const width of [320,390,768,1024,1280,1920]){
      await page.setViewportSize({width,height:844});
      for(const area of ['overview','players','engagement','modes','learning','battle','economy','launch','system','tools']){
        const button=page.locator('button[data-area="'+area+'"]');await button.click();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('#page-admin').getAttribute('data-admin-area'),area);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'overflow '+area+' at '+width);
      }
    }
    await page.evaluate(()=>window.logoutFixture());
    await page.locator('#admin-player-analytics').waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('[Admin analytics] PASS '+name+' navigation, filters, detail, heatmap, responsive widths, logout');
  }finally{await browser.close();}
}
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{
  const origin='http://127.0.0.1:'+server.address().port;
  for(const [engine,name] of [[chromium,'chromium'],[webkit,'webkit']]){calls.length=0;await run(engine,name,origin);}
}finally{server.close();}})().then(()=>require('./test-launch-celebration-browser.cjs').runAll()).catch(e=>{console.error(e);process.exitCode=1;});
