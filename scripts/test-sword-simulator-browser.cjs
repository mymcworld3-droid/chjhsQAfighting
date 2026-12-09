#!/usr/bin/env node
'use strict';
// Actual simulator page, shared painter, committed battle events, phone orientations.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const express=require('express'),{chromium,webkit}=require('playwright');
const skills=['prism-slash','weave-mark','weave-thread','weave-domain','time-slash','time-double','time-union'];
const crescents=new Set(['prism-slash','weave-mark']);
const temporal=new Set(['time-slash','time-double','time-union']);
async function main(){
  const app=express();app.use(express.static(path.join(__dirname,'../public')));
  const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});
  const output=path.resolve(process.argv[2]||'/tmp/sword-simulator');fs.mkdirSync(output,{recursive:true});
  try{
    for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]){
      const browser=await launcher.launch({headless:true});
      try{
        const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
        const errors=[];page.on('pageerror',e=>errors.push(String(e)));
        await page.addInitScript(()=>{
          window.swordVfx={frames:[],curves:0,scars:0,beams:0,last:null};
          const C=CanvasRenderingContext2D.prototype,curve=C.quadraticCurveTo,stroke=C.stroke;
          C.stroke=function(...args){if(this.canvas.id==='battle'){if(this.strokeStyle==='#ffefb3')window.swordVfx.scars++;if(this.strokeStyle==='#fff9e8')window.swordVfx.beams++;}return stroke.apply(this,args);};
          C.quadraticCurveTo=function(...args){if(this.canvas.id==='battle')window.swordVfx.curves++;return curve.apply(this,args);};
        });
        for(const viewport of [{width:390,height:844},{width:844,height:390}]){
          await page.setViewportSize(viewport);
          await page.goto('http://127.0.0.1:'+server.address().port+'/skill-simulator.html');
          await page.waitForFunction(()=>document.querySelector('#skill').options.length===18);
          assert.equal(await page.locator('#vfx-version').getAttribute('data-ready'),'true','loaded VFX version');
          await page.selectOption('#school','body');assert.equal(await page.locator('#skill option').count(),18);
          await page.selectOption('#school','sword');
          await page.evaluate(async()=>{
            const {TacticalRenderer}=await import('/cultivation/tactical-renderer.js?v=20261206-stage5-near-death-v1');
            const draw=TacticalRenderer.prototype.drawEffect;
            TacticalRenderer.prototype.drawEffect=function(scene,p,above){
              const start=performance.now(),curves=window.swordVfx.curves;
              const result=draw.call(this,scene,p,above);
              if(scene?.weaponTimeline&&scene.actor==='practice-player'){
                window.swordVfx.frames.push({skill:scene.skill,p,above,curves:window.swordVfx.curves-curves,
                  ms:performance.now()-start,hold:scene.pace?.knots?.filter((k,i,a)=>i&&k.p===a[i-1].p).map((k,i)=>k.p),
                  hits:scene.weaponTimeline.segments.flatMap(s=>s.hits).filter(h=>h.damage||h.absorbed).length,
                  duration:scene.duration});
                if(window.swordVfx.frames.length>3000)window.swordVfx.frames.shift();
                window.swordVfx.last={timeline:scene.weaponTimeline,pace:scene.pace,duration:scene.duration};
              }
              return result;
            };
          });
          const resources=await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name));
          for(const [name,version] of [['tactical-renderer','20261206-stage5-near-death-v1'],['weapon-effects','20261202-time-straight-v1'],['tactical-animation','20261206-stage5-near-death-v1']])assert.ok(resources.some(url=>url.includes(name+'.js?v='+version)),name);
          for(const id of skills){
            await page.selectOption('#skill',id);
            await page.evaluate(()=>{window.swordVfx.frames=[];window.swordVfx.last=null;window.swordVfx.scars=0;window.swordVfx.beams=0;});
            await page.locator('#demo').click();
            await page.waitForFunction(id=>window.swordVfx.frames.some(f=>f.skill===id),id);
            await page.waitForFunction(()=>document.querySelector('#demo').disabled===false&&document.querySelector('#battle').getAttribute('aria-busy')==='false');
            assert.match(await page.locator('#message').textContent(),/已演示/);
            const report=await page.evaluate(()=>{
              const {frames,last}=window.swordVfx;
              const times=frames.map(f=>f.ms).sort((a,b)=>a-b);
              return {frames:frames.length,curves:frames.filter(f=>!f.above).reduce((n,f)=>n+f.curves,0),
                worst:Math.max(...times),p95:times[Math.floor((times.length-1)*.95)],
                hits:frames[0].hits,progress:[Math.min(...frames.map(f=>f.p)),Math.max(...frames.map(f=>f.p))],
                hold:last.pace?.knots.flatMap((k,i,a)=>i&&k.p===a[i-1].p?[Math.round(k.ms-a[i-1].ms)]:[])||[],
                contact:last.timeline.segments[0].impact/last.timeline.durationMs,
                duration:last.duration};
            });
            assert.ok(report.frames>=4,id+' missing animation frames');
            assert.ok(report.hits>0,id+' fixture missed');
            assert.ok(report.progress[1]>report.contact,engine+' '+id+' no post-impact frame '+JSON.stringify(report));
            if(crescents.has(id))assert.ok(report.curves>0,id+' no crescent drawing');
            if(temporal.has(id)){
              assert.ok(await page.evaluate(()=>window.swordVfx.beams>0),id+' missing straight blade');
              const initial=await page.evaluate(()=>window.swordVfx.scars);
              await page.waitForFunction(n=>window.swordVfx.scars>n,initial);
              await page.locator('#battle').screenshot({path:path.join(output,engine+'-'+viewport.width+'-'+id+'-residue.png')});
            }
            assert.ok(report.worst<500,id+' extreme draw stall');
            const expected={'prism-slash':62,'weave-mark':78,'weave-thread':105,'weave-domain':135,'time-slash':90,'time-double':120,'time-union':155}[id];
            assert.ok(report.hold.includes(expected),id+' incorrect contact hold '+JSON.stringify(report));
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal page overflow');
            console.log(engine,viewport,id,JSON.stringify(report));
            await page.locator('#battle').screenshot({path:path.join(output,engine+'-'+viewport.width+'-'+id+'-settled.png')});
          }
          await page.emulateMedia({reducedMotion:'reduce'});
          await page.locator('#demo').click();
          await page.waitForFunction(()=>document.querySelector('#demo').disabled===false);
          assert.match(await page.locator('#message').textContent(),/已演示/);
          await page.emulateMedia({reducedMotion:'no-preference'});
        }
        assert.deepEqual(errors,[]);
      }finally{await browser.close();}
    }
    console.log('Sword simulator browser acceptance passed');
  }finally{await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
