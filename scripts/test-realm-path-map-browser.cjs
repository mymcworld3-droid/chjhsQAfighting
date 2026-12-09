'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
(async()=>{const b=await (process.env.REALM_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
try{const page=await b.newPage();
const css=fs.readFileSync('public/styles/quest-system.css','utf8');
await page.setContent('<style>'+css+' body{margin:0}#page-path{height:100dvh} .path-journey{height:100%;width:100%}</style><main id="page-path"><div class="path-journey"><nav class="path-stage-rail path-island-map">'+Array.from({length:10},(_,i)=>'<button class="path-stage-node" aria-pressed="'+(i===5)+'"><span class="path-island"><span class="path-emblem"></span><svg viewBox="0 0 100 42"><path d="M2 10L50 0 98 13 57 41Z"/></svg></span><span>境界 '+i+'</span><small>任務</small></button>').join('')+'</nav><div class="path-stage-detail"><section class="path-stage-summary"><h2>當前境界</h2><div class="path-promotion"><button data-path-promote>晉升</button></div></section><section class="path-stage-tasks">'+Array.from({length:8},(_,i)=>'<article class="path-task"><h4>任務 '+i+'</h4><button>前往</button></article>').join('')+'</section></div></div></main>');
for(const [width,height] of [[320,568],[390,844],[768,1024],[667,375],[1440,900]]){
 await page.setViewportSize({width,height});
 const map=page.locator('.path-island-map'),n=await map.evaluate(e=>({x:e.scrollWidth-e.clientWidth,y:e.scrollHeight-e.clientHeight,ox:getComputedStyle(e).overflowX,oy:getComputedStyle(e).overflowY,dash:getComputedStyle(e.firstElementChild,'::after').borderTopStyle,verticalDash:getComputedStyle(e.firstElementChild,'::after').borderLeftStyle}));
 if(width<height){assert.ok(n.y>0&&n.oy==='auto'&&n.verticalDash==='dashed');}else{assert.equal(n.ox,'auto');assert.equal(n.dash,'dashed');if(width<900)assert.ok(n.x>0);}
 const target=map.locator('[aria-pressed="true"]');await target.scrollIntoViewIfNeeded();assert.ok(await target.isVisible());
 await page.locator('[data-path-promote]').scrollIntoViewIfNeeded();assert.ok(await page.locator('[data-path-promote]').isVisible());
}
const f=fs.readFileSync('public/cultivation/realm-breakthrough-feedback.js','utf8');
await page.setContent('<main id="page-path" class="active-page"></main>');
await page.evaluate(()=>{window.getRealmUserUid=()=>window.owner;window.owner='a';window.score=79;window.getCurrentUserData=()=>({stats:{totalScore:window.score,realmDungeonGateV1:{manualPromotion:true}}});window.limitImmortalRank=i=>i;});
await page.addScriptTag({content:f});
await page.evaluate(()=>{window.score=80;window.dispatchEvent(new Event('xiuxian:stats-updated'));});
assert.equal(await page.locator('#realm-breakthrough-feedback').count(),0,'sync cannot replay manual major promotion');
await page.evaluate(()=>{const story=document.createElement('div');story.id='xiuxian-story-layer';document.body.append(story);window.showPathRealmPromotion('path-foundation','path-golden',{uid:'a',summary:{scoreBefore:79,scoreAfter:80,hpBonusDelta:100,unlocked:['魔域','沙盒探索']}});});
assert.equal(await page.locator('#realm-breakthrough-feedback').count(),0,'story defers receipt');
await page.evaluate(()=>{document.getElementById('xiuxian-story-layer').remove();window.dispatchEvent(new Event('xiuxian:stats-updated'));});
const overlay=page.locator('#realm-breakthrough-feedback');await overlay.waitFor();assert.match(await overlay.innerText(),/魔域/);assert.doesNotMatch(await overlay.innerText(),/沙盒探索/);
await page.evaluate(()=>{window.owner='b';window.dispatchEvent(new Event('xiuxian:stats-updated'));});await overlay.waitFor({state:'detached'});
await page.evaluate(()=>{window.owner='a';window.dispatchEvent(new Event('xiuxian:stats-updated'));window.showPathRealmPromotion('path-foundation','path-golden',{uid:'a'});});
assert.equal(await overlay.count(),0,'same receipt cannot replay after account switch');
console.log('Island map orientation and manual promotion receipt guards passed.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
