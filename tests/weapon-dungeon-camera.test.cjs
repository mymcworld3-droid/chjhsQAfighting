'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../public/cultivation/tactical-camera.js');
const view={x:0,y:0,width:11,height:15},hero={x:5,y:13},boss={x:4,y:1,footprint:{width:3,height:2}};
test('dungeon camera pans from hero to lord then returns, preserving map and fitting landscape and portrait',()=>{
 const originals=JSON.stringify([hero,boss,view]);
 for(const [w,h] of [[320,568],[667,375],[1440,900]]){
  const samples=[0,250,850,1450,1800,2350,2700].map(t=>C.dungeonIntroFrame(t,w,h,view,hero,boss));
  assert.deepEqual(samples.map(s=>s.phase),['player','pan','pan','boss','boss','return','done']);
  assert.deepEqual(samples[0].camera,samples[6].camera);
  assert.equal(samples[3].progress,1);assert.equal(samples[2].progress,.5);
  assert.deepEqual(samples[3].camera,samples[4].camera);
  assert.ok(samples[3].camera.zoom>=samples[0].camera.zoom);
  const check=(sample,a)=>{const g=C.geometry(sample.camera,w,h,view),cx=g.ox+(a.x+(a.footprint?.width||1)/2)*g.cell,cy=g.oy+(a.y+(a.footprint?.height||1)/2)*g.cell;assert.ok(cx>=0&&cx<=w&&cy>=0&&cy<=h);};
  check(samples[0],hero);check(samples[3],boss);
 }
 assert.equal(JSON.stringify([hero,boss,view]),originals);
});
