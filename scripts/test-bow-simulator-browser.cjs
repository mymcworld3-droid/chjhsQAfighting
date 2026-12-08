#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const express=require('express'),{chromium,webkit}=require('playwright');
const C=require('../public/cultivation/bow-weapon-catalog.js');
async function main(){
 const app=express();app.use(express.static(path.join(__dirname,'../public')));
 const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});
 const output=path.resolve(process.argv[2]||'/tmp/bow-simulator');fs.mkdirSync(output,{recursive:true});
 try{
  for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
   const browser=await launcher.launch({headless:true});
   try{
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    for(const viewport of [{width:390,height:844},{width:844,height:390}]){
     await page.setViewportSize(viewport);
     await page.goto('http://127.0.0.1:'+server.address().port+'/skill-simulator.html');
     await page.waitForFunction(()=>document.querySelector('#skill')?.options.length>0);
     await page.selectOption('#school','bow');assert.equal(await page.locator('#skill option').count(),18);
     await page.evaluate(async()=>{
       // Observe the actual renderer module used by the entry point, not a stale
        // query-string version (ES modules with different URLs have different prototypes).
        const entry=new URL('/cultivation/skill-simulator.js',location.origin);
        const source=await (await fetch(entry)).text();
        const specifier=source.match(/from\s+['"](\.\/tactical-renderer\.js(?:\?[^'"]*)?)['"]/)?.[1];
        if(!specifier)throw Error('Cannot resolve the live tactical renderer import');
        const {TacticalRenderer}=await import(new URL(specifier,entry).href);
       window.bowFrames=[];window.bowRenderer=null;
       const draw=TacticalRenderer.prototype.drawEffect,update=TacticalRenderer.prototype.update;
       TacticalRenderer.prototype.drawEffect=function(scene,p,above){
         const t=performance.now(),out=draw.call(this,scene,p,above);
         if(scene?.skill?.startsWith('bow-')&&scene.weaponTimeline&&scene.actor==='practice-player'){
           window.bowFrames.push({skill:scene.skill,p,above,ms:performance.now()-t,hits:scene.weaponTimeline.segments.flatMap(s=>s.hits).length});
         }return out;
       };
       TacticalRenderer.prototype.update=function(...args){window.bowRenderer=this;return update.apply(this,args);};
     });
     for(const book of C.BOOKS){
      const art=await page.request.get('http://127.0.0.1:'+server.address().port+'/assets/weapons/'+book.id+'.svg');
      assert.ok(art.ok(),book.id);
      for(const skill of book.skills){
       await page.selectOption('#skill',skill.id);
       await page.evaluate(()=>{window.bowFrames=[];});
       await page.locator('#demo').click();
       await page.waitForFunction(id=>window.bowFrames.some(f=>f.skill===id),skill.id);
       await page.waitForFunction(()=>!document.querySelector('#demo').disabled&&document.querySelector('#battle').getAttribute('aria-busy')==='false');
       assert.match(await page.locator('#message').textContent(),/已演示/);
       const report=await page.evaluate(()=>({frames:window.bowFrames.length,late:window.bowFrames.some(f=>f.p>.6),worst:Math.max(...window.bowFrames.map(f=>f.ms))}));
       assert.ok(report.frames>=4&&report.late,skill.id+' '+JSON.stringify(report));
       assert.ok(report.worst<500,skill.id+' draw stall');
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
       await page.locator('#battle').screenshot({path:path.join(output,engine+'-'+viewport.width+'-'+skill.id+'.png')});
       console.log(engine,viewport.width,skill.id,JSON.stringify(report));
      }
     }
     await page.selectOption('#skill','bow-star-side');await page.locator('#reset').click();
     assert.equal(await page.locator('#bow-direction').isVisible(),false);
     await page.evaluate(()=>window.bowRenderer.onSelect({x:7,y:4}));
     await page.waitForFunction(()=>!document.querySelector('#demo').disabled);
     const placed=await page.evaluate(()=>window.bowRenderer.state.weaponObjects?.objects.find(o=>o.type==='core'));
     assert.equal(placed?.sourceSkillId,'bow-star-side');
     assert.deepEqual(placed.position,{x:7,y:4});
     await page.selectOption('#skill','bow-star-core');
     await page.evaluate(()=>window.bowRenderer.onSelect({x:7,y:4}));
     await page.waitForFunction(()=>!document.querySelector('#demo').disabled);
     const wave=await page.evaluate(()=>({
       cast:window.bowRenderer.state.events.find(e=>e.skill==='bow-star-core'&&e.type==='cast'),
       object:window.bowRenderer.state.weaponObjects?.objects.find(o=>o.type==='core')
     }));
     assert.deepEqual(wave.cast?.animation?.weaponTimeline?.segments[0]?.origin,placed.position);
     assert.equal(wave.object?.id,placed.id,'crosswave does not consume the core');
     await page.emulateMedia({reducedMotion:'reduce'});
     await page.selectOption('#skill','bow-moon-guard');await page.locator('#demo').click();
     await page.waitForFunction(()=>!document.querySelector('#demo').disabled);
     assert.match(await page.locator('#message').textContent(),/已演示/);
     await page.emulateMedia({reducedMotion:'no-preference'});
    }
    assert.deepEqual(errors,[]);
   }finally{await browser.close();}
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
