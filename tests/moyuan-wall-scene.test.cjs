const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','public');
test('female wall scene uses both canonical portraits and the shared CG player',async()=>{
 const src=fs.readFileSync(path.join(root,'cultivation/moyuan-wall-scene.js'),'utf8');
 const {composeFemaleWallCG,FEMALE_WALL_ASSETS}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
 const calls=[],gradient=()=>({addColorStop(){}});
 const ctx=new Proxy({}, {get(_,key){if(key==='drawImage')return(...args)=>calls.push(args);if(key==='createLinearGradient'||key==='createRadialGradient')return gradient;return()=>{};},set(){return true;}});
 const canvas={getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,test'},hero={naturalWidth:1024,naturalHeight:1536},boss={naturalWidth:1024,naturalHeight:1536};
 assert.equal(composeFemaleWallCG(canvas,hero,boss),'data:image/png;base64,test');assert.equal(canvas.width,1280);assert.equal(canvas.height,800);
 assert.deepEqual(calls.map(c=>c[0]),[hero,boss]);
 for(const a of Object.values(FEMALE_WALL_ASSETS))assert.ok(fs.existsSync(path.join(root,a)));
 const sim=fs.readFileSync(path.join(root,'cultivation/stage2-simulator.js'),'utf8');
 assert.match(sim,/wallCGFor\(hero\(\).gender\)/);assert.match(sim,/dialogue\('？？','',wallArt,true\)/);assert.doesNotMatch(sim,/女主角版本 CG 尚未製作/);
});

test('approved male and female wall CGs exist, are valid WebP images and take priority over the fallback',()=>{
 const images=['assets/story/characters/moyuan-wall.webp','assets/story/characters/moyuan-wall-female.webp'];
 for(const asset of images){const data=fs.readFileSync(path.join(root,asset));assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');assert.ok(data.length>100000);}
 const sim=fs.readFileSync(path.join(root,'cultivation/stage2-simulator.js'),'utf8');
 assert.match(sim,/cgFemale='\.\/assets\/story\/characters\/moyuan-wall-female\.webp'/);
 assert.match(sim,/load\(cg\);load\(cgFemale\)/);
 assert.match(sim,/const art=gender==='female'\?cgFemale:cg/);
 assert.ok(sim.indexOf('if(ready(im))return art;')<sim.indexOf('if(femaleWallCG)return femaleWallCG;'));
});

test('approved diptych is split into two preloaded WebP inserts before the original recognition line',()=>{
 const sim=fs.readFileSync(path.join(root,'cultivation/stage2-simulator.js'),'utf8');
 for(const name of ['moyuan-jade-closeup.webp','moyuan-recognition-closeup.webp']){
   const data=fs.readFileSync(path.join(root,'assets/story/characters',name));
   assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');
 }
 assert.match(sim,/load\(cgJade\);load\(cgRecognition\)/);
 assert.match(sim,/Promise\.all\(\[prepareCloseup\(cgJade\),prepareCloseup\(cgRecognition\)\]\)/);
 const finale=sim.slice(sim.indexOf('async function finale(){'),sim.indexOf('async function end(){'));
 const order=["dialogue('？？','',wallArt,true)","$('continue').disabled=true","picture.src=cgJade","picture.src=cgRecognition","$('line').textContent=L.recognize","$('continue').disabled=false","await pending"];
 for(let i=0;i<order.length;i++){assert.ok(finale.includes(order[i]));if(i)assert.ok(finale.indexOf(order[i])>finale.indexOf(order[i-1]));}
 const css=fs.readFileSync(path.join(root,'styles/stage2-simulator.css'),'utf8');
 assert.match(css,/cg-cutaway \.story-art img\{object-fit:contain/);
 assert.match(css,/cg-silent \.story-dialogue\{visibility:hidden;pointer-events:none\}/);
});

test('close-ups fade in from opposite sides and hold before dialogue',()=>{
 const sim=fs.readFileSync(path.join(root,'cultivation/stage2-simulator.js'),'utf8'),css=fs.readFileSync(path.join(root,'styles/stage2-simulator.css'),'utf8');
 assert.match(sim,/picture\.src=cgJade[^\n]*classList\.add\('cg-from-right'\)[^\n]*CLOSEUP_FADE\+CLOSEUP_HOLD.jade/);
 assert.match(sim,/picture\.src=cgRecognition[^\n]*classList\.add\('cg-from-left'\)[^\n]*CLOSEUP_FADE\+CLOSEUP_HOLD.recognition/);
 assert.match(css,/moyuanFadeRight\{from\{opacity:0;transform:translateX\(7vw\)/);
 assert.match(css,/moyuanFadeLeft\{from\{opacity:0;transform:translateX\(-7vw\)/);
});
