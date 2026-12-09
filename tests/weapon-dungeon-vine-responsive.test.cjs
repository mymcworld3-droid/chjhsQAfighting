'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../public/cultivation/tactical-camera.js'),A=require('../public/cultivation/tactical-ambience.js');
test('forest viewport resize retains square cells and center point unless pan must clamp',()=>{
 const view={x:0,y:0,width:11,height:15};
 const sizes=[[320,568],[390,844],[844,390],[768,1024],[1024,768],[1440,900]];
 for(const [w,h] of sizes)for(const [nw,nh] of sizes){
  const cam={zoom:1.7,panX:0,panY:0},next=C.resizeAroundCenter(cam,{width:w,height:h},nw,nh,view);
  const before=C.geometry(cam,w,h,view),after=C.geometry(next,nw,nh,view);
  assert(after.cell>0);assert.equal(after.zoom,1.7);
  const x=(nw/2-after.ox)/after.cell,y=(nh/2-after.oy)/after.cell;
  assert(Math.abs(x-(w/2-before.ox)/before.cell)<.1);
  assert(Math.abs(y-(h/2-before.oy)/before.cell)<.1);
  const tile={x:5,y:7};assert.deepEqual(C.tileAt(next,after.ox+5.5*after.cell,after.oy+7.5*after.cell,nw,nh,view),tile);
 }
});
test('forest mobile and unknown-memory Safari cap backing pixels independently of logical grid',()=>{
 for(const [w,h,mem] of [[390,844,null],[844,390,null],[768,1024,4],[1440,900,8]]){
  const q=A.forestQuality(w,h,3,mem);
  assert(q.ratio>=1&&q.ratio<=(q.compact?1.5:2));
  assert(q.ambientDelay>=83);
 }
 assert.equal(A.forestQuality(390,844,3,null).compact,true);
 assert.equal(A.forestQuality(1440,900,3,8).compact,false);
});
