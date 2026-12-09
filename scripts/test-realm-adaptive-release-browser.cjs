'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root='http://realm-release.test',dir='public/cultivation/';
const S=require('../realm-reminder-state.cjs'),R=require('../public/cultivation/quest-rules.js'),Gate=require('../realm-dungeon-gate.cjs');
const user={stats:{totalScore:19,totalCorrect:1,realmDungeonGateV1:{manualPromotion:true,highestScore:0,reserve:1}},questProgress:{totals:{weaponUpgrade:3}}};
const snap={...R.view(user),realmGate:Gate.status(user.stats,{}, {},false,{user})};
const seen=new Map();let permits=0,failed=0;
(async()=>{
 const browser=await(process.env.REALM_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
 try{
  async function device(owner,offline=false){
   const ctx=await browser.newContext(),page=await ctx.newPage();let attempt=0;
   await page.route(root+'/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    const send=(body,status=200)=>route.fulfill({status,contentType:'application/json; charset=utf-8',body:JSON.stringify(body)});
    if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><main id="page-quiz" class="active-page"><div id="quiz-container"></div></main><script src="/realm-guidance.js"></script><script src="/daily-meditation-rewards.js"></script><script type="module" src="/boot.js"></script>'});
    if(path==='/boot.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:
     "import {openAdaptiveSolo,closeAdaptiveSolo} from './adaptive-learning-game-mode.js';window.closeAdaptiveSolo=closeAdaptiveSolo;window.openAdaptiveSolo=openAdaptiveSolo;window.owner="+JSON.stringify(owner)+";window.state=QARealmGuidance.select("+JSON.stringify(snap)+",{uid:owner,owner,fresh:true});window.L=QARealmGuidance.ledger();L.update(owner,null,state);window.getRealmUserUid=()=>owner;window.getRealmPromotionGuidance=()=>state;window.peekRealmGuidanceReminder=()=>L.peek(owner,state,true);window.acknowledgeRealmGuidanceReminder=()=>false;window.isRealmGuidanceSettlementSafe=h=>h.isConnected&&h.hasAttribute('data-realm-confirmed-settlement')&&!document.getElementById('xiuxian-story-layer');window.requestRealmGuidanceDisplay=async(id)=>{try{const r=await fetch('/permit',{method:'POST',body:JSON.stringify({id,owner})});if(!r.ok)return {granted:false,retry:true};const d=await r.json();L.mergeSeen(owner,d.seen);return d;}catch{return {granted:false,retry:true};}finally{window.permitFinished=true;}};window.openCultivationPathQuests=()=>window.navigated=true;window.switchToPage=()=>{};openAdaptiveSolo();"});
    if(path==='/data/project-repository.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:"export const getMainUser=()=>({uid:window.owner});export const authenticatedMainFetch=(url,init)=>fetch(url,init);"});
    if(path==='/permit'){
     if(offline&&attempt++===0){failed++;return send({},503);}
     const {id,owner:uid}=route.request().postDataJSON();const result=S.present(seen.get(uid)||[],id,snap);seen.set(uid,result.seen);if(result.granted)permits++;
     return send(result);
    }
    if(path.startsWith('/api/')){
     const req=route.request().postDataJSON(),action=req.action;
     if(action==='active')return send({ok:true,mode:'adaptive',scope:{scopeId:'s',revision:1,resolutionStatus:'confirmed',confirmedConceptIds:[]}});
     if(action==='history')return send({ok:true,attempts:[],reports:[]});
     if(action==='next')return send({ok:true,status:'presented',question:{presentationId:'fixture-question',type:'single',stem:'測試題',options:['甲','乙']}});
     if(action==='answer')return send({ok:true,result:'correct',presentationId:'fixture-question',durationMs:1000,reward:{cultivation:1,gold:0},answer:{indices:[0]},solution:'測試解析'});
     return send({ok:true});
    }
    const filename=dir+path.slice(1);
    if(fs.existsSync(filename)&&/\.(m?js)$/.test(filename))return route.fulfill({contentType:'text/javascript; charset=utf-8',body:fs.readFileSync(filename,'utf8')});
    return route.fulfill({status:404});
   });
   await page.goto(root+'/');
   await page.getByText('作答中；答案由伺服器批改。').waitFor();
   assert.equal(await page.locator('.mr-realm-guidance').count(),0);
   return {ctx,page,answer:async()=>{await page.getByRole('radio').first().check();await page.getByRole('button',{name:'提交答案'}).click();await page.getByText('正確答案：A. 甲').waitFor();}};
  }
  const a=await device('a'),b=await device('a');
  await Promise.all([a.answer(),b.answer()]);await a.page.waitForFunction(()=>document.querySelector('[data-realm-confirmed-settlement]'));
  await Promise.all([a.page.waitForFunction(()=>L.peek(owner,state,true)===null),b.page.waitForFunction(()=>L.peek(owner,state,true)===null)]);
  assert.equal(permits,1);
  const winner=await Promise.race([a,b].map(x=>x.page.locator('.mr-realm-guidance').waitFor({timeout:15000}).then(()=>x)));
  await winner.page.locator('.mr-realm-guidance').waitFor();assert.match(await winner.page.locator('.mr-realm-guidance').innerText(),/突破契機已至/);
  assert.equal(await a.page.locator('.mr-realm-guidance').count()+await b.page.locator('.mr-realm-guidance').count(),1);
  await winner.page.getByRole('button',{name:'下一題'}).click();await winner.page.getByText('作答中；答案由伺服器批改。').waitFor();assert.equal(await winner.page.locator('.mr-realm-guidance').count(),0);
  const c=await device('b',true),failedResponse=c.page.waitForResponse(r=>r.url().endsWith('/permit')&&r.status()===503);await c.answer();await failedResponse;
  await c.page.waitForFunction(()=>document.querySelector('[data-realm-confirmed-settlement]'));
  // A known failed transport before commit must not consume the pending reminder.
  assert.equal(failed,1);
  assert.equal(await c.page.locator('.mr-realm-guidance').count(),0);
  await c.page.waitForFunction(()=>window.permitFinished===true);
  await c.page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await c.page.locator('.mr-realm-guidance').waitFor();assert.equal(permits,2);
  await c.page.evaluate(()=>{window.owner='c';window.dispatchEvent(new Event('xiuxian:user-ready'));});
  await c.page.locator('.mr-realm-guidance').waitFor({state:'detached'});
  for(const x of [a,b,c])await x.ctx.close();
  console.log('Adaptive question → confirmed reward → server display permit → next question; cross-device/account/reconnect fixtures passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
