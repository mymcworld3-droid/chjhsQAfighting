'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Camera=require('../public/cultivation/tactical-camera.js');
const source=fs.readFileSync(require.resolve('../public/cultivation/tactical-renderer.js'),'utf8')
 .replace(/^import .*;$/gm,'').replace('export class TacticalRenderer','class TacticalRenderer');
function fixture(){
 const frames=new Map(),timers=new Map(),listeners=new Map(),phases=[];
 let seq=0,rect={width:390,height:600};
 const document={hidden:false,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);}};
 const context={QATacticalCamera:Camera,document,
  requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),
  setTimeout:fn=>{timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)};
 const Renderer=vm.runInNewContext(source+'\nTacticalRenderer;',context);
 const renderer=Object.assign(Object.create(Renderer.prototype),{state:{id:'room',width:11,height:15},
  destroyed:false,reducedMotion:{matches:false},canvas:{dataset:{},getBoundingClientRect:()=>rect},draw(){}});
 const hero={x:5,y:13},boss={x:5,y:2,footprint:{width:2,height:2}};
 const step=now=>{assert.equal(frames.size,1);const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now);};
 return {renderer,frames,timers,listeners,phases,hero,boss,step,setRect:r=>{rect=r;},document,
  play:()=>renderer.playDungeonIntro(hero,boss,()=>true,phase=>phases.push(phase))};
}
test('a slow first frame and a stalled pan still present the boss before returning to the player',async()=>{
 const f=fixture();assert(f.renderer.prepareDungeonIntro(f.hero,f.boss));
 const done=f.play();f.step(5000);assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'player');
 f.step(10000);assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'boss');
 for(let i=1;i<=5;i++){f.step(10000+i*200);assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'boss');}
 f.step(11200);assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'return');
 f.step(12500);await done;assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'done');
 assert.deepEqual(f.phases,['player','boss','return','done']);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.equal(f.listeners.size,0);
});
test('lost canvas layout or a suspended animation cannot leave the dungeon intro pending',async()=>{
 const f=fixture();assert(f.renderer.prepareDungeonIntro(f.hero,f.boss));
 const done=f.play();f.setRect({width:0,height:0});f.step(100);
 assert.equal(f.timers.size,1);const timeout=f.timers.values().next().value;timeout();await done;
 assert.equal(f.renderer.canvas.dataset.dungeonCameraPhase,'done');assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.equal(f.listeners.size,0);
});
