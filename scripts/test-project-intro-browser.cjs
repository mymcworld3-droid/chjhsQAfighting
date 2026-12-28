const {chromium,webkit}=require('playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../public');
const fixture=`<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="./styles/project-intro.css"></head><body style="background:#23443b;color:white"><button id="admin-project-intro-preview">管理後台 · 觀看</button><button id="settings-project-intro-preview">設定 · 觀看</button><script>window.getCurrentUserData=()=>({isAdmin:window.testAdmin===true});window.QAProjectIntroReady=import('./cultivation/project-intro.js').then(intro=>{intro.bindProjectIntroEntries();return intro.playFirstProjectIntro()}).then(()=>{document.body.dataset.titleReady='1';});</script></body></html>`;
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/intro-fixture.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fixture);}
  const name=path.resolve(root,'.'+u.pathname);
  if(!name.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(name,(error,data)=>{
    if(error){res.writeHead(404);return res.end();}
    const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp'}[path.extname(name)]||'application/octet-stream';
    res.writeHead(200,{'Content-Type':mime});res.end(data);
  });
});
const assert=require('node:assert/strict');
(async()=>{
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const engine=process.env.INTRO_BROWSER==='webkit'?webkit:chromium;
let browser;
try { browser=await engine.launch({headless:true}); }
catch(error){server.close();throw error;}
const url='http://127.0.0.1:'+server.address().port+'/intro-fixture.html';
async function checked(size,motion='reduce'){
  const context=await browser.newContext({viewport:size,reducedMotion:motion,deviceScaleFactor:1});
  const p=await context.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(url);
  const dlg=p.locator('#qy-project-intro'), next=p.locator('[data-intro-next]'), skip=p.locator('[data-intro-skip]');
  await dlg.waitFor();
  assert.equal(await dlg.getAttribute('data-scene'),'1');
  if(motion==='no-preference'){
    assert.equal(await next.isDisabled(),true);
    await next.dispatchEvent('click'); assert.equal(await dlg.getAttribute('data-scene'),'1');
    assert.equal(await p.locator('body').getAttribute('data-title-ready'),null);
  }
  for(let i=1;i<=7;i++){
    await p.waitForFunction(i=>document.querySelector('#qy-project-intro')?.dataset.scene===String(i) && document.querySelector('#qy-project-intro')?.dataset.phase==='ready',i);
    const bounds=await p.evaluate(()=>{
      const r=e=>e.getBoundingClientRect();
      const shell=document.querySelector('.qyi-shell'),stage=document.querySelector('.qyi-stage'),head=document.querySelector('.qyi-header'),foot=document.querySelector('.qyi-footer');
      const art=document.querySelector('.qyi-art'),copy=document.querySelector('.qyi-copy');
      const checks={width:innerWidth,height:innerHeight,scrollHeight:shell.scrollHeight,clientHeight:shell.clientHeight,stageTop:r(stage).top,headBottom:r(head).bottom,stageBottom:r(stage).bottom,footTop:r(foot).top,artBottom:r(art).bottom,copyTop:r(copy).top,artRight:r(art).right,copyLeft:r(copy).left,overflow:[...document.querySelectorAll('.qyi-art *,.qyi-copy *')].filter(e=>{const a=r(e);return a.width>0&&(a.left < -1||a.right > innerWidth+1||a.top<0||a.bottom>innerHeight+1)}).map(e=>e.className)};
      return checks;
    });
    assert.ok(bounds.stageTop>=bounds.headBottom-1 && bounds.stageBottom<=bounds.footTop+1,JSON.stringify(bounds));
    assert.ok(bounds.artBottom<=bounds.copyTop+1 || bounds.artRight<=bounds.copyLeft+1,JSON.stringify(bounds));
    assert.deepEqual(bounds.overflow,[],JSON.stringify(bounds));
    if(process.env.INTRO_SCREENSHOTS && [1,2,6,7].includes(i)){fs.mkdirSync(process.env.INTRO_SCREENSHOTS,{recursive:true});await p.screenshot({path:path.join(process.env.INTRO_SCREENSHOTS,'qyi-'+size.width+'x'+size.height+'-'+i+'.png')});}
    if(i<7){
      await next.dispatchEvent('click');
      if(motion==='no-preference'){assert.equal(await dlg.getAttribute('data-phase'),'exit');assert.equal(await next.isDisabled(),true);await next.dispatchEvent('click');assert.equal(await dlg.getAttribute('data-scene'),String(i));}
    }else await next.click();
  }
  await dlg.waitFor({state:'detached'});
  await p.waitForFunction(()=>document.body.dataset.titleReady==='1');
  assert.equal(await p.evaluate(()=>localStorage.getItem('qingyun:project-intro:v1')),'seen');
  assert.equal(await p.evaluate(()=>localStorage.getItem('qingyun:first-visit:v1')),null);
  await p.reload();await p.waitForFunction(()=>document.body.dataset.titleReady==='1');assert.equal(await dlg.count(),0);
  // Management entry is guarded and does not change first-visit state.
  await p.locator('#admin-project-intro-preview').click();assert.equal(await dlg.count(),0);
  await p.evaluate(()=>window.testAdmin=true);
  await p.locator('#admin-project-intro-preview').click();await dlg.waitFor();
  assert.equal(await dlg.getAttribute('data-scene'),'1');
  await skip.click();await dlg.waitFor({state:'detached'});
  await p.locator('#settings-project-intro-preview').click();await dlg.waitFor();await p.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  await context.close();console.log('PASS',size,motion);
}
try{
 await Promise.all([
  checked({width:1280,height:720},'no-preference'),
  checked({width:390,height:844}),
  checked({width:320,height:568}),
  checked({width:667,height:375}),
  checked({width:844,height:390}),
  checked({width:768,height:1024})
 ]);
 const p=await browser.newPage();
 await p.goto(url+'?qa=1');await p.waitForFunction(()=>document.body.dataset.titleReady==='1');assert.equal(await p.locator('#qy-project-intro').count(),0);
 console.log('PASS QA bypass');
 await p.evaluate(()=>localStorage.setItem('qingyun:first-visit:v1','{"completed":true}'));
 await p.goto(url);await p.waitForFunction(()=>document.body.dataset.titleReady==='1');assert.equal(await p.locator('#qy-project-intro').count(),0);console.log('PASS returning player');
}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
