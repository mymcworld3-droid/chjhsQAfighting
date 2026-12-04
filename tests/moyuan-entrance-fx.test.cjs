const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require('../public/cultivation/moyuan-story-rules.js');
const source=fs.readFileSync(path.join(__dirname,'../public/cultivation/moyuan-entrance-fx.js'),'utf8');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('rift cuts open before the sprite steps out and seals within existing arrival timings',async()=>{
 const {entrancePose}=await load(),c=50,at={x:100,y:300},T=M.TIMES;
 const start=entrancePose(0,T,c,at),cut=entrancePose(200,T,c,at),emerge=entrancePose(490,T,c,at),end=entrancePose(T.entrance,T,c,at);
 assert.equal(start.cut,0);assert.equal(start.reveal,0);assert.ok(cut.open>0);assert.equal(cut.reveal,0);
 assert.ok(emerge.reveal>0&&emerge.reveal<1);assert.ok(emerge.offsetX>0);
 assert.equal(end.offsetX,0);assert.equal(end.offsetY,0);assert.equal(end.reveal,1);
 assert.equal(entrancePose(T.entrance+T.smokeSpread,T,c,at).open,0);
 assert.equal(entrancePose(T.entrance+T.smokeSpread+T.smokeFade,T,c,at).fade,0);
 assert.equal(entrancePose(490,T,c,at,true).offsetX,0);assert.equal(entrancePose(490,T,c,at,true).open,0);
});
test('rendering draws no premature or duplicate actor, and balances canvas state',async()=>{
 const {drawMoyuanEntrance}=await load();let depth=0,draws=0;
 const gradient=()=>({addColorStop(){}});
 const ctx=new Proxy({}, {get(_,key){if(key==='save')return()=>depth++;if(key==='restore')return()=>depth--;if(key==='drawImage')return()=>draws++;if(key==='createRadialGradient'||key==='createLinearGradient')return gradient;return(...args)=>{for(const n of args.filter(a=>typeof a==='number'))assert.ok(Number.isFinite(n));};},set(){return true;}});
 const opts={at:{x:120,y:230},cell:48,times:M.TIMES,sprite:{complete:true,naturalWidth:128},viewport:{width:640,height:480}};
 for(const age of [0,100,200]){drawMoyuanEntrance(ctx,{...opts,age});assert.equal(draws,0);assert.equal(depth,0);}
 drawMoyuanEntrance(ctx,{...opts,age:490});assert.equal(draws,1);assert.equal(depth,0);
 for(const age of [700,900,1700,2300]){drawMoyuanEntrance(ctx,{...opts,age,actorPlaced:true});assert.equal(draws,1);assert.equal(depth,0);}
 drawMoyuanEntrance(ctx,{...opts,age:490,reduced:true});assert.equal(draws,2);assert.equal(depth,0);
});
