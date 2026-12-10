'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
(async()=>{const b=await (process.env.REALM_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
try{const page=await b.newPage();
const css=fs.readFileSync('public/styles/quest-system.css','utf8');
await page.setContent('<style>'+css+' body{margin:0}#page-path{height:100dvh} .path-journey{height:100%;width:100%}</style><main id="page-path"><div class="path-journey"><nav class="path-stage-rail path-realm-rail">'+Array.from({length:10},(_,i)=>'<button class="path-stage-node" aria-pressed="'+(i===5)+'"><span class="path-emblem"></span><span>境界 '+i+'</span><small>任務</small></button>').join('')+'</nav><div class="path-stage-detail"><section class="path-stage-summary"><h2>當前境界</h2><div class="path-promotion"><button data-path-promote>晉升</button></div></section><section class="path-stage-tasks">'+Array.from({length:8},(_,i)=>'<article class="path-task"><h4>任務 '+i+'</h4><button>前往</button></article>').join('')+'</section></div></div></main>');
for(const [width,height] of [[320,568],[390,844],[768,1024],[667,375],[1440,900]]){
 await page.setViewportSize({width,height});
 const map=page.locator('.path-realm-rail'),n=await map.evaluate(e=>({x:e.scrollWidth-e.clientWidth,y:e.scrollHeight-e.clientHeight,ox:getComputedStyle(e).overflowX,oy:getComputedStyle(e).overflowY,dash:getComputedStyle(e.firstElementChild,'::after').borderTopStyle,verticalDash:getComputedStyle(e.firstElementChild,'::after').borderLeftStyle}));
 if(width<height){assert.ok(n.x>0&&n.ox==='auto'&&n.oy==='hidden'&&n.dash==='dashed');assert.ok(n.y<=1);}else{assert.equal(n.oy,'auto');assert.equal(n.ox,'hidden');assert.equal(n.verticalDash,'dashed');assert.ok(n.x<=1);if(height<500)assert.ok(n.y>0);}
 assert.equal(await map.locator('.path-island').count(),0);
 const first=await map.locator('.path-stage-node').first().boundingBox(),second=await map.locator('.path-stage-node').nth(1).boundingBox();
 if(width<height){assert.ok(second.x>=first.x+first.width&&Math.abs(second.y-first.y)<1);}else{assert.ok(second.y>=first.y+first.height&&Math.abs(second.x-first.x)<1);}
 const target=map.locator('[aria-pressed="true"]');await target.scrollIntoViewIfNeeded();assert.ok(await target.isVisible());
 const last=map.locator('.path-stage-node').last();await last.scrollIntoViewIfNeeded();assert.ok(await last.isVisible());
 assert.ok(await last.evaluate(e=>{const a=e.getBoundingClientRect(),v=e.parentElement.getBoundingClientRect();return a.left>=v.left-1&&a.right<=v.right+1&&a.top>=v.top-1&&a.bottom<=v.bottom+1;}),'last realm fully reachable');
 await page.locator('[data-path-promote]').scrollIntoViewIfNeeded();assert.ok(await page.locator('[data-path-promote]').isVisible());
}
// Exercise the real rail renderer with authoritative task snapshots and CSS.
const source=fs.readFileSync('public/cultivation/quest-system.js','utf8');
const railSource=source.slice(source.indexOf('  function pathStageRail('),source.indexOf('  function pathMarkup('));
await page.addScriptTag({content:fs.readFileSync('public/cultivation/quest-path-journey.js','utf8')});
await page.addScriptTag({content:railSource+'\\nwindow.renderRail=pathStageRail;'});
await page.evaluate(()=>{
 window.esc=s=>String(s);const row=(id,stage,extra={})=>({id,realmStage:stage,realmScore:0,complete:true,claimable:true,claimed:false,locked:false,realmLocked:false,...extra});
 window.dotRows=[row('a','path-qi-five'),row('b','path-qi-five'),row('c','path-foundation'),row('d','path-golden',{realmLocked:true}),row('e','path-nascent',{claimable:false})];
 window.paintRail=()=>{const {groups,activeId}=QAPathJourney.journey({pathRows:dotRows,realmGate:{currentId:'path-foundation'}});document.querySelector('.path-realm-rail').innerHTML=renderRail(groups,activeId,activeId,()=>'<span class="path-emblem"></span>',g=>g.locked?'future':'current');};paintRail();
});
const dots=()=>page.locator('.path-realm-claim-dot').count();
assert.equal(await dots(),2);
for(const [width,height] of [[320,568],[390,844],[667,375],[1440,900]]){
 await page.setViewportSize({width,height});
 const node=page.locator('[data-path-stage="path-qi-five"]');await node.scrollIntoViewIfNeeded();
 const fit=await node.evaluate(e=>{const dot=e.querySelector('.path-realm-claim-dot').getBoundingClientRect(),icon=e.querySelector('.path-emblem').getBoundingClientRect(),rail=e.parentElement.getBoundingClientRect();return {width:dot.width,dx:Math.abs(dot.right-icon.right),dy:Math.abs(dot.top-icon.top),inside:dot.left>=rail.left&&dot.right<=rail.right&&dot.top>=rail.top&&dot.bottom<=rail.bottom};});
 assert.ok(fit.width>=10&&fit.dx<=1&&fit.dy<=1&&fit.inside,JSON.stringify(fit));
 assert.match(await node.getAttribute('aria-label'),/2 項待領獎/);
}
await page.evaluate(()=>{dotRows[0].claimed=true;paintRail();});assert.equal(await dots(),2);
await page.evaluate(()=>{dotRows[1].claimed=true;paintRail();});assert.equal(await dots(),1);
assert.equal(await page.locator('[data-path-stage="path-qi-five"] .path-realm-claim-dot').count(),0);
await page.evaluate(()=>{dotRows[1].claimed=false;paintRail();});assert.equal(await dots(),2);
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
await page.evaluate(()=>{window.owner='foundation-fixture';window.score=19;window.dispatchEvent(new Event('xiuxian:stats-updated'));window.openWeaponDungeons=()=>window.dungeonVisits=(window.dungeonVisits||0)+1;window.score=20;window.showPathRealmPromotion('path-qi-five','path-foundation',{uid:window.owner,summary:{scoreBefore:19,scoreAfter:20,unlocked:['武器副本']}});});
await overlay.waitFor();assert.equal(await page.locator('#foundation-dungeon-guide').count(),0);
await page.waitForFunction(()=>document.querySelector('#realm-breakthrough-continue')?.getAttribute('aria-hidden')==='false');
await overlay.press('Enter');await overlay.waitFor({state:'detached'});
const guide=page.locator('#foundation-dungeon-guide');await guide.waitFor();
assert.match(await guide.innerText(),/尖峰石域/);assert.match(await guide.innerText(),/萬獸險域/);assert.match(await guide.innerText(),/妖藤密林/);
assert.match(await guide.innerText(),/每日補發三張副本券/);assert.doesNotMatch(await guide.innerText(),/耗券|扣券|不退券|消耗一張/);
assert.equal(await page.evaluate(()=>window.dungeonVisits||0),0);
await guide.getByRole('button',{name:'前往武器副本'}).click();await guide.waitFor({state:'detached'});
assert.equal(await page.evaluate(()=>window.dungeonVisits),1);
await page.evaluate(()=>window.showPathRealmPromotion('path-qi-five','path-foundation',{uid:window.owner,summary:{unlocked:['武器副本']}}));
assert.equal(await guide.count(),0);assert.equal(await overlay.count(),0);
console.log('Realm emblem rail, promotion receipt guards and foundation dungeon tutorial passed.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
