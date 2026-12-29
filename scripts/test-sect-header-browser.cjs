'use strict';
// Real stage/index/production assets with only identity and data isolated.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('../tests/helpers/sparring-flow-fixture.cjs');
const engine=process.argv[2]||'chromium';
const out=process.env.SECT_HEADER_SCREENSHOT_DIR||'artifacts/sect-header';
const sizes=[[390,844],[780,430],[820,1180],[1280,720],[320,568]];
async function main(){
  const f=await createFixture({productionHtml:true});
  let browser;
  try{
    const ref=f.db.doc('users/u1'),p=(await ref.get()).data();
    await ref.set({...p,storyProgressV1:{gender:'female'},stats:{...p.stats,totalScore:120,realmDungeonGateV1:{manualPromotion:true,highestScore:120}}});
    await new Promise(resolve=>f.server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+f.server.address().port;
    for(const [url,file] of [['/','stage.html'],['/app.html','index.html']]){
      const r=await fetch(base+url);assert.equal(r.status,200);
      assert.deepEqual(Buffer.from(await r.arrayBuffer()),fs.readFileSync(path.join(__dirname,'../public',file)));
    }
    browser=await require('playwright')[engine].launch({headless:true,...(engine==='chromium'?{args:['--no-sandbox']}: {})});
    const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,ignoreHTTPSErrors:true,reducedMotion:'reduce'});
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin===base)return route.continue();
      const sdk=/^\/firebasejs\/10\.7\.1\/firebase-(app|auth|firestore)\.js$/.exec(url.pathname);
      if(url.hostname==='www.gstatic.com'&&sdk){
        const response=await ctx.request.get(base+'/test-sdk/'+sdk[1]+'.js');
        return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:await response.body()});
      }
      if(['cdn.tailwindcss.com','cdn.jsdelivr.net','cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)&&route.request().method()==='GET')return route.continue();
      return route.abort();
    });
    const page=await ctx.newPage();
    await page.goto(base+'/?testUser=u1',{waitUntil:'domcontentloaded',timeout:45000});
    const frame=page.frameLocator('#game-frame'),at=s=>frame.locator(s);
    const intro=at('#qy-project-intro');
    await intro.waitFor({timeout:30000});await intro.locator('[data-intro-skip]').click();
    await intro.waitFor({state:'detached',timeout:15000});
    const title=frame.getByRole('dialog',{name:'青雲問道'});
    await title.getByRole('button',{name:'踏入青雲',exact:true}).click({timeout:45000});
    await title.waitFor({state:'detached',timeout:90000});
    await at('#page-home.active-page:not(.hidden)').waitFor({timeout:90000});
    await at('#game-startup-gate').waitFor({state:'detached',timeout:90000});
    await at('#sect-menu-open:not([hidden])').waitFor();
    const back=at('#sect-back'),menu=at('#sect-menu');
    fs.mkdirSync(out,{recursive:true});
    const report=[];
    async function capture(id){
      const section=at('#'+id+'.active-page');
      await section.waitFor();
      await back.waitFor();
      assert.equal(await section.locator('[data-sect-back-source]:visible').count(),0,'duplicate local back '+id);
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height});
        await page.waitForFunction(({width,height})=>{
          const f=document.getElementById('game-frame'),r=f?.getBoundingClientRect();
          return r&&Math.abs(r.width-width)<=1&&Math.abs(r.height-height)<=1;
        },{width,height});
        await section.evaluate(async el=>{await el.ownerDocument.fonts.ready;await new Promise(r=>el.ownerDocument.defaultView.requestAnimationFrame(()=>el.ownerDocument.defaultView.requestAnimationFrame(r)));});
        const hit=await back.boundingBox();
        assert.ok(hit&&hit.width>=43&&hit.height>=43&&hit.x>=0&&hit.y>=0&&hit.x+hit.width<=width+1&&hit.y+hit.height<=height+1,JSON.stringify({id,width,height,hit}));
        const layout=await section.evaluate(el=>{
          const d=el.ownerDocument,rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
          const h=d.querySelector('#sect-page-title');
          return {title:rect(el.querySelector('h2')),sharedTitle:h&&!h.hidden?h.textContent:null,sharedTitleRect:h&&!h.hidden?rect(h):null,titleFits:h&&!h.hidden?h.scrollWidth<=h.clientWidth+1&&h.scrollHeight<=h.clientHeight+1:null,back:rect(d.getElementById('sect-back')),right:rect(d.querySelector('header.app-corner-header > div')),main:rect(d.querySelector('body > main')),scrollWidth:d.documentElement.scrollWidth,clientWidth:d.documentElement.clientWidth};
        });
        assert.ok(layout.scrollWidth<=layout.clientWidth+1,JSON.stringify(layout));
        if(['page-learning','page-daily-vocabulary','page-rank','page-settings'].includes(id)){
          assert.equal(layout.sharedTitle,{'page-learning':'學習','page-daily-vocabulary':'每日英文單字','page-rank':'九州仙榜','page-settings':'設定'}[id]);
          assert.ok(layout.sharedTitleRect.width>0&&layout.titleFits,JSON.stringify(layout));
          assert.ok(layout.back.right<=layout.sharedTitleRect.x&&layout.sharedTitleRect.right<=layout.right.x,JSON.stringify(layout));
          assert.ok(layout.sharedTitleRect.y>=layout.back.y-1&&layout.sharedTitleRect.bottom<=layout.back.bottom+1&&layout.sharedTitleRect.bottom<=layout.main.y+1,JSON.stringify(layout));
          const titleId={'page-learning':'learning-page-title','page-daily-vocabulary':'daily-vocabulary-title','page-rank':'rank-page-title','page-settings':'settings-page-title'}[id];
          const original=section.locator('#'+titleId);
          assert.equal(await original.count(),1);
          assert.equal(await section.getAttribute('aria-labelledby'),titleId);
          assert.ok(await original.evaluate(el=>(el.closest('.learning-heading,.settings-heading')||el).getBoundingClientRect().width<=1.1));
          if(id==='page-daily-vocabulary')assert.ok(await section.locator('[data-dv-date]').isVisible());
          if(id==='page-rank'){
            const refresh=await section.locator('#leaderboard-refresh').boundingBox();
            assert.ok(refresh&&refresh.height>=43&&refresh.x>=0&&refresh.y>=layout.main.y-1&&refresh.x+refresh.width<=width+1,JSON.stringify(refresh));
          }
          if(id==='page-settings'){
            const audio=section.locator('#game-audio-settings');
            assert.equal(await audio.evaluate(el=>el.parentElement.id),'page-settings');
            assert.ok(await audio.isVisible());
            const toggle=await audio.locator('[data-sfx-toggle]').boundingBox();
            assert.ok(toggle&&toggle.height>=43&&toggle.x>=0&&toggle.x+toggle.width<=width+1,JSON.stringify(toggle));
          }
        }else assert.equal(layout.sharedTitle,null,'unmigrated page retains original heading');
        report.push({id,width,height,...layout});
        await page.screenshot({path:path.join(out,engine+'-'+id+'-'+width+'x'+height+'.png'),animations:'disabled'});
      }
      await page.setViewportSize({width:390,height:844});
    }
    await at('.sect-lobby-shortcuts button').filter({hasText:'學習'}).click();
    await capture('page-learning');
    await at('#daily-english-vocabulary').click();
    await capture('page-daily-vocabulary');
    await at('[data-dv-action="cards"]').click();
    await at('[data-dv-action="reveal"]').waitFor();
    assert.equal(await at('#sect-page-title').textContent(),'每日英文單字');
    await back.click();
    await at('[data-dv-action="cards"]').waitFor();
    assert.equal(await at('#sect-page-title').textContent(),'每日英文單字');
    await back.click();await at('#page-learning.active-page').waitFor();
    assert.equal(await at('#sect-page-title').textContent(),'學習');
    await back.click();await at('#page-home.active-page').waitFor();
    await at('#sect-menu-open').click();await menu.getByRole('button',{name:'九州仙榜',exact:true}).click();
    await capture('page-rank');
    await at('#leaderboard-refresh').click();
    await at('#page-rank.active-page #leaderboard-body').waitFor();
    assert.equal(await at('#sect-page-title').textContent(),'九州仙榜');
    await back.click();await at('#page-home.active-page').waitFor();
    await at('#sect-settings').click();await capture('page-settings');
    const audioToggle=at('#game-audio-settings [data-sfx-toggle]');
    const oldSound=await audioToggle.getAttribute('aria-checked');
    await audioToggle.click();assert.notEqual(await audioToggle.getAttribute('aria-checked'),oldSound);
    await audioToggle.click();assert.equal(await audioToggle.getAttribute('aria-checked'),oldSound);
    const profile=at('#page-settings .dongfu-profile-card .dongfu-collapse-head');
    const expanded=await profile.getAttribute('aria-expanded');
    await profile.click();assert.notEqual(await profile.getAttribute('aria-expanded'),expanded);
    await profile.click();assert.equal(await profile.getAttribute('aria-expanded'),expanded);
    await back.click();await at('#page-home.active-page').waitFor();
    assert.equal(await back.isVisible(),false);
    assert.equal(await at('#sect-page-title').isVisible(),false);
    fs.writeFileSync(path.join(out,engine+'-geometry.json'),JSON.stringify(report,null,2));
    console.log(engine+': real header routes and five viewport captures passed');
  }finally{await browser?.close();await f.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
