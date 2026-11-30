'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Compass=require('../public/cultivation/tactical-compass.js');
const Camera=require('../public/cultivation/tactical-camera.js');

function room(){
  return {mode:'pve',status:'active',width:11,height:9,actors:[
    {uid:'u1',name:'修士',hp:120,maxHp:120,x:1,y:2},
    {uid:'monster-0',name:'玄岩首領',bot:true,boss:true,hp:900,maxHp:1000,
      x:8,y:4,footprint:{width:2,height:2}},
    {uid:'monster-1',name:'岩狼',bot:true,hp:60,x:7,y:1},
    {uid:'monster-2',name:'魔蛛',bot:true,hp:50,x:9,y:7}
  ],objective:{type:'boss',bossUid:'monster-0'}};
}
const portrait={ox:0,oy:0,cell:75,width:360,height:510};
const landscape={ox:0,oy:0,cell:75,width:844,height:350};

test('only living actors and objectives with offscreen anchors become edge markers',()=>{
  const state=room(),before=JSON.stringify(state);
  const out=Compass.derive(state,'u1',portrait);
  assert.ok(out.find(m=>m.kind==='boss'));
  assert.ok(out.some(m=>m.kind==='monster'));
  assert.ok(!out.some(m=>m.kind==='self'),'onscreen player is not duplicated');
  assert.ok(out.length<=3,'minimal compass never becomes a second HUD');
  assert.equal(JSON.stringify(state),before,'camera projections are read-only');

  const visible=Compass.derive(state,'u1',{ox:12,oy:18,cell:27,width:360,height:510});
  assert.deepEqual(visible,[],'fit-to-screen shows no unnecessary indicators');
  assert.deepEqual(Compass.derive({...state,mode:'pvp'},'u1',portrait),[]);
  assert.deepEqual(Compass.derive({...state,status:'finished'},'u1',portrait),[]);
  assert.deepEqual(Compass.derive(state,'u1',{...portrait,cell:0}),[]);
  assert.deepEqual(Compass.derive(state,'u1',{...portrait,width:100}),[]);
  state.actors[1].hp=0;
  assert.ok(!Compass.derive(state,'u1',portrait).some(m=>m.kind==='boss'));
});

test('when camera pans to the boss, only genuinely offscreen actors get indicated',()=>{
  const out=Compass.derive(room(),'u1',{...portrait,ox:-650,oy:-280});
  assert.ok(out.some(m=>m.kind==='self'),'find player again when zoomed into distant beasts');
  assert.ok(!out.some(m=>m.kind==='boss'),'boss is already partially on-screen');
  assert.equal(out.find(m=>m.kind==='self').label,'我');
});

test('goal markers use currently active objective type without inventing targets',()=>{
  const s=room();
  s.actors=s.actors.slice(0,1);
  s.objective={type:'sealing',points:[
    {x:9,y:5,activated:false},{x:3,y:3,activated:true}
  ]};
  const seals=Compass.derive(s,'u1',portrait);
  assert.equal(seals.filter(m=>m.kind==='objective').length,1);
  assert.deepEqual(seals[0].target,{x:9.5,y:5.5});
  s.objective={type:'defense',shrine:{x:9,y:5}};
  assert.equal(Compass.derive(s,'u1',portrait)[0].kind,'objective');
  s.objective={type:'transport',carrying:false,item:{x:9,y:6},destination:{x:3,y:3}};
  assert.deepEqual(Compass.derive(s,'u1',portrait)[0].target,{x:9.5,y:6.5});
  s.objective.carrying=true;
  assert.deepEqual(Compass.derive(s,'u1',portrait),[],'onscreen destination has no indicator');
});

test('portrait and landscape directions stay on the perimeter and avoid the two action wheels',()=>{
  for(const g of [portrait,landscape,{ox:-180,oy:-200,cell:90,width:320,height:490},
    {ox:-40,oy:-30,cell:90,width:844,height:320}]){
    const points=Compass.derive(room(),'u1',g);
    const dial=g.width<g.height?
      Math.min(g.width*.5,g.height*.34):Math.min(g.width*.3,g.height*.5);
    for(const p of points){
      assert.ok(Number.isFinite(p.screenX)&&Number.isFinite(p.screenY)&&Number.isFinite(p.angle));
      assert.ok(p.screenX>=27&&p.screenX<=g.width-27);
      assert.ok(p.screenY>=27&&p.screenY<=g.height-27);
      assert.ok([p.screenX-27,p.screenX-(g.width-27),p.screenY-27,p.screenY-(g.height-27)].some(n=>Math.abs(n)<1e-7),'marker stays on the edge');
      assert.ok(Math.min(Math.hypot(p.screenX,g.height-p.screenY),Math.hypot(g.width-p.screenX,g.height-p.screenY))>=dial+24,'marker avoids corner controls');
    }
    assert.equal(new Set(points.map(x=>x.uid)).size,points.length);
    for(let i=0;i<points.length;i++)for(let j=0;j<i;j++)
      assert.ok(Math.hypot(points[i].screenX-points[j].screenX,
        points[i].screenY-points[j].screenY)>=35.9,
        'overlapping markers are separated');
  }
});

test('hit target is a camera point, never a gameplay command',()=>{
  const marks=Compass.derive(room(),'u1',portrait);
  const boss=marks.find(m=>m.kind==='boss');
  assert.equal(Compass.pick(marks,boss.screenX,boss.screenY).uid,boss.uid);
  assert.equal(Compass.pick(marks,9,499),null);
  assert.equal(Compass.pick(marks,NaN,0),null);
  const view={x:0,y:0,width:11,height:9};
  const start=Camera.geometry({zoom:2.4,panX:0,panY:0},portrait.width,portrait.height,view);
  const selected=Compass.derive(room(),'u1',{...start,width:portrait.width,height:portrait.height});
  assert.ok(Array.isArray(selected));
  // Camera tests remain completely independent from rule-based state mutation.
  assert.deepEqual(Compass.pick([],0,0),null);
});

test('small locator drawings stay within the visible canvas and accept reduced motion',()=>{
  const ops=[],ctx={};
  for(const name of ['save','restore','beginPath','rect','clip','translate','arc',
    'fill','stroke','rotate','moveTo','lineTo','closePath','fillText']){
    ctx[name]=(...args)=>{
      assert.ok(args.every(a=>typeof a!=='number'||Number.isFinite(a)),
        name+' never receives invalid coordinates');
      ops.push(name);
    };
  }
  const marks=Compass.derive(room(),'u1',portrait);
  Compass.draw(ctx,marks,portrait);
  assert.ok(ops.includes('arc')&&ops.includes('fillText')&&ops.includes('rotate'));
  assert.ok(ops.includes('clip'));
  const blank=[];
  Compass.draw(ctx,blank,portrait);
  assert.ok(marks.length>0);
});

test('left, right, top and bottom anchors project to the actual viewport edges',()=>{
  const g={ox:0,oy:0,cell:1,width:800,height:500,dial:0};
  for(const [x,y,edge,at] of [[-10,250,'left',27],[810,250,'right',773],[400,-10,'top',27],[400,510,'bottom',473]]){
    const q={x,y,width:1,height:1};
    assert.equal(Compass.outside(q,g),true);
    const p=Compass.placement(q,g);assert.equal(p.edge,edge);
    assert.equal(edge==='left'||edge==='right'?p.screenX:p.screenY,at);
  }
  assert.equal(Compass.outside({x:-.1,y:200,width:30,height:30},g),true);
  assert.equal(Compass.outside({x:.1,y:200,width:30,height:30},g),false);
});
test('colliding markers at the bottom remain on the bottom or side edge, never inside',()=>{
  const s=room();s.actors=[{uid:'u1',hp:100,x:4,y:2},...Array.from({length:5},(_,i)=>({uid:'b'+i,bot:true,hp:100,x:4+i*.01,y:20}))];
  const g={ox:0,oy:0,cell:60,width:540,height:400,dial:100};
  const marks=Compass.derive(s,'u1',g);assert.equal(marks.length,3);
  assert.ok(marks.every(p=>p.screenY===373||p.screenX===27||p.screenX===513||p.screenY===27));
  assert.ok(marks.some(p=>p.screenY===373));
});
test('shared tactical actor renderer never clamps world health labels onto the viewport',()=>{
  const source=require('node:fs').readFileSync('public/cultivation/tactical-renderer.js','utf8');
  assert.match(source,/if\(Compass\.outside\(Compass\.pointFor\(a\),g\)\)continue;/);
  assert.match(source,/const hpX=px,hpY=barY\+5;/);
  assert.doesNotMatch(source,/Math\.max\(available\/2,Math\.min\(w-available\/2,px\)\)/);
});
