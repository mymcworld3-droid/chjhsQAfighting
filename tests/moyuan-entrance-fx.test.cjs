const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require('../public/cultivation/moyuan-story-rules.js');
const source=fs.readFileSync(path.join(__dirname,'../public/cultivation/moyuan-entrance-fx.js'),'utf8');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('arrival descends from above the board into the target tile within the specified timing',async()=>{
 const {entrancePose}=await load(),c=50,at={x:100,y:300},T=M.TIMES;
 let last=Infinity;
 for(let t=0;t<=T.entrance;t+=10){const p=entrancePose(t,T,c,at);assert.ok(p.height<=last);last=p.height;}
 assert.ok(entrancePose(0,T,c,at).height>at.y);
 assert.equal(entrancePose(T.entrance,T,c,at).height,0);
 assert.equal(entrancePose(T.entrance+T.smokeSpread+T.smokeFade,T,c,at).fade,0);
 assert.equal(entrancePose(100,T,c,at,true).height,0);
});
test('draws a descending sprite, avoids duplicate actor after landing, and fades without unbalanced canvas state',async()=>{
 const {drawMoyuanEntrance}=await load();let depth=0,draws=0;
 const ctx=new Proxy({}, {get(_,key){if(key==='save')return()=>depth++;if(key==='restore')return()=>depth--;if(key==='drawImage')return()=>draws++;if(key==='createRadialGradient')return()=>({addColorStop(){}});return(...args)=>{for(const n of args.filter(a=>typeof a==='number'))assert.ok(Number.isFinite(n));};},set(){return true;}});
 const opts={at:{x:120,y:230},cell:48,times:M.TIMES,sprite:{complete:true,naturalWidth:128}};
 drawMoyuanEntrance(ctx,{...opts,age:350});assert.equal(draws,1);assert.equal(depth,0);
 drawMoyuanEntrance(ctx,{...opts,age:700,actorPlaced:true});assert.equal(draws,1);assert.equal(depth,0);
 drawMoyuanEntrance(ctx,{...opts,age:1700,actorPlaced:true});assert.equal(depth,0);
 drawMoyuanEntrance(ctx,{...opts,age:2300,actorPlaced:true});assert.equal(depth,0);
});
