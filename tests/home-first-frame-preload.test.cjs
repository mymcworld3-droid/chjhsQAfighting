'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');
const home=fs.readFileSync(require.resolve('../public/cultivation/home-wireframe.js'),'utf8');
const legacy=fs.readFileSync(require.resolve('../public/main-legacy.js'),'utf8');
test('head warms visible home and only selected account portrait; no other gender or festival panel sweep',async()=>{
 const requests=[],window={innerWidth:390,devicePixelRatio:1};
 class Image{set src(url){requests.push(url);this.naturalWidth=100;this.complete=true;queueMicrotask(()=>this.onload?.());}decode(){return Promise.resolve();}removeAttribute(){}}
 const script=html.match(/<script id="home-entry-art-preload">([\s\S]*?)<\/script>/)[1];
 vm.runInNewContext(script,{window,Image,matchMedia:()=>({matches:true}),setTimeout,clearTimeout});
 const art=window.QAHomeEntryArt;
 const a=art.warmPortrait({uid:'a',storyProgressV1:{gender:'female'}},'a'),b=art.warmPortrait({uid:'a',storyProgressV1:{gender:'female'}},'a');
 assert.equal(a,b);await a;await art.ready;
 assert.equal(requests.filter(x=>x.includes('player-female')).length,1);
 assert(!requests.some(x=>x.includes('player-male')||x.includes('sect-landscape')||x.includes('activity-')));
 await art.warmPortrait({uid:'a',storyProgressV1:{gender:'male'}},'b');
 assert(!requests.some(x=>x.includes('player-male')));
});
test('actual home portrait is prepared while home is still hidden and does not wait for a new load event',async()=>{
 let uid='a',gender='male',source='',novice=false;
 const image={hidden:true,complete:true,naturalWidth:100,getAttribute:()=>source,removeAttribute(){source='';},set src(v){source=v;}};
 const window={getCurrentUserData:()=>({uid,storyProgressV1:{gender}})};
 const code=home.slice(home.indexOf('let portraitJob=null;'),home.indexOf('function refreshRealmDecoration()'));
 const ctx=vm.createContext({window,currentUid:()=>uid,$:id=>id==='sect-lobby-portrait'?image:{hasAttribute:()=>novice}});
 vm.runInContext(code,ctx);
 assert.equal(await vm.runInContext('refreshLobbyPortrait()',ctx),true);
 assert.equal(image.hidden,false);assert.match(source,/player-male\.webp\?v=neutral/);
 uid='b';gender='female';assert.equal(await vm.runInContext('refreshLobbyPortrait()',ctx),true);assert.match(source,/player-female/);
 novice=true;await vm.runInContext('refreshLobbyPortrait()',ctx);assert.equal(image.hidden,true);assert.equal(source,'');
 assert.match(legacy,/warmPortrait\?\.\(currentUserData,user.uid\)/);
 assert.match(home,/QAPrepareHomeScene=async\(\)=>\{[\s\S]*?refreshLobbyPortrait\(\)/);
});
