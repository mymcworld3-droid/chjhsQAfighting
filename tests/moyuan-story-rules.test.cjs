const test=require('node:test'),assert=require('node:assert/strict'),M=require('../public/cultivation/moyuan-story-rules.js');
function board(){return {width:9,height:9,blocks:[{x:5,y:4}],actors:[{uid:'p',hp:1000,x:4,y:4},{uid:M.ID,hp:1000,x:0,y:0}]};}
test('round order and illegal duplicate events',()=>{let s=M.create();assert.throws(()=>M.transition(s,'ready'));for(const [sig,p] of [['end','entrance'],['ready','r2'],['end','cross'],['ready','r3'],['end','swords'],['ready','r4'],['end','final'],['ready','cg'],['ready','departure'],['ready','complete']]){s=M.transition(s,sig);assert.equal(s.phase,p)}assert.equal(s.round,4);assert.equal(s.complete,true);assert.throws(()=>M.transition(s,'end'))});
test('Chebyshev dash, eight-ray warning, boundary clipping',()=>{const s=board(),[p,b]=s.actors;assert.equal(M.square({x:6,y:6},p),2);assert.equal(M.manhattan({x:6,y:6},p),4);assert.equal(M.square(M.near(s,b,p),p),2);assert.equal(M.warningCells(s,p).length,33);assert.equal(M.warningCells(s,{x:0,y:0}).length,25)});
test('front and dodge respect terrain and actors',()=>{const s=board(),[p,b]=s.actors;const front=M.front(s,b,p,{x:1,y:0});assert.equal(M.square(front,p),1);assert(M.legal(s,front,b.uid));const escape=M.dodge(s,b,p,[{x:1,y:0}]);assert(M.legal(s,escape,b.uid));assert.notDeepEqual(escape,{x:1,y:0});});
test('damage sums once per move; minimum 1 and final never heals',()=>{for(const hp of [1,7,999,1000,1234]){for(const [ratio,count] of [[.3,2],[.6,8]])assert.equal(M.damageParts(hp,ratio,count).reduce((a,b)=>a+b,0),Math.round(hp*ratio));assert.equal(M.damage(1,100),1);assert.equal(M.finalHp(1,hp),1);assert(M.finalHp(hp,hp)<=Math.max(1,Math.floor(hp*.1)));}});
test('knockback respects obstacles and escape leaves map',()=>{const s=board(),[p,b]=s.actors;b.x=3;b.y=4;assert.equal(M.knockback(s,p,b,3).length,1);s.blocks=[];assert.equal(M.knockback(s,p,b,3).length,4);const route=M.escapeRoute(s,b);assert.equal(M.inside(s,route.at(-1)),false);});

test('final knockback travels all the way to the first solid boundary in every cardinal direction',()=>{
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const p={uid:'p',hp:1000,x:6,y:6},b={uid:M.ID,hp:1000,x:p.x-dx,y:p.y-dy};
  const s={width:13,height:13,blocks:[],actors:[p,b]},hit=M.wallKnockback(s,p,b);
  assert.equal(hit.route.length,7);assert.equal(hit.collision,'boundary');assert.deepEqual(hit.end,{x:6+6*dx,y:6+6*dy});assert.deepEqual(hit.direction,{x:dx,y:dy});
  assert.ok(hit.route.every(q=>M.legal(s,q,p.uid)));assert.equal(p.x,6);assert.equal(p.y,6);
 }
});
test('wall contact respects terrain and adjacent collision without crossing blocked cells',()=>{
 const p={uid:'p',hp:1000,x:1,y:2},b={uid:M.ID,hp:1000,x:0,y:2};
 const s={width:12,height:5,blocks:[{x:7,y:2}],actors:[p,b]};
 let hit=M.wallKnockback(s,p,b);assert.deepEqual(hit.end,{x:6,y:2});assert.equal(hit.collision,'terrain');assert.equal(hit.contact.x,6.44);
 s.blocks=[{x:2,y:2}];hit=M.wallKnockback(s,p,b);assert.equal(hit.route.length,1);assert.equal(hit.collision,'terrain');
 s.blocks=[];s.actors.push({uid:'other',hp:1,x:4,y:2});hit=M.wallKnockback(s,p,b);assert.deepEqual(hit.end,{x:3,y:2});assert.equal(hit.collision,'actor');
});
test('knockback stays fast over a long distance and reaches the wall with nonzero incoming speed',()=>{
 assert.equal(M.knockbackProgress(0),0);assert.equal(M.knockbackProgress(1),1);assert.ok(M.knockbackProgress(.5)>.5);assert.ok(1-M.knockbackProgress(.99)>.005);
 assert.ok(M.knockbackDuration(1)<M.knockbackDuration(6));assert.ok(M.knockbackDuration(100)<=360);
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const simulator=read('public/cultivation/stage2-simulator.js'),css=read('public/styles/stage2-simulator.css');
 assert.match(simulator,/strike=M\.finalStrikePlan\(state,h,boss\(\),facing\)/);assert.match(simulator,/await launchToWall\(h,strike\.hit\);await teleport\(strike\.follow\)/);
 assert.match(simulator,/addFx\('wall-impact'.*shake\('wall-hit-shake'\)/);
 assert.match(css,/wallHitShake 230ms/);
});

test('panicked beasts stagger reactions, scatter along legal paths and disappear before the ambush',()=>{
 const hero={uid:'p',hp:100,x:4,y:4},beasts=[{uid:'a',hp:10,x:3,y:3},{uid:'b',hp:10,x:5,y:5},{uid:'c',hp:10,x:3,y:5}];
 const s={width:9,height:9,blocks:[{x:2,y:3},{x:6,y:5}],actors:[hero,...beasts]};
 const before=JSON.stringify(s),plans=M.panicEscapePlans(s,beasts);
 assert.equal(plans.length,3);assert.equal(new Set(plans.map(p=>p.start)).size,3);
 assert.ok(new Set(plans.map(p=>M.key(p.route.at(-1)))).size>1);
 for(const plan of plans){
  assert.ok(plan.start+plan.run<M.TIMES.escape);
  assert.ok(!M.inside(s,plan.route.at(-1)));
  assert.ok(plan.route.slice(0,-1).every(q=>M.key(q)!==M.key(hero)&&!s.blocks.some(b=>M.key(b)===M.key(q))));
  const start=M.panicEscapePose(plan,0),react=M.panicEscapePose(plan,plan.start/2),early=M.panicEscapePose(plan,plan.start+plan.run*.25),late=M.panicEscapePose(plan,plan.start+plan.run*.75),end=M.panicEscapePose(plan,M.TIMES.escape);
  assert.equal(start.opacity,1);assert.equal(react.reacting,true);assert.ok(react.lift>0);assert.ok(early.progress<.25);assert.ok(late.progress>early.progress);
  assert.equal(end.opacity,0);assert.equal(end.x,plan.route.at(-1).x);assert.equal(end.y,plan.route.at(-1).y);
 }
 assert.equal(JSON.stringify(s),before);
});
test('a beast surrounded by terrain fades in place rather than crossing solid cells',()=>{
 const a={uid:'a',hp:10,x:1,y:1},s={width:3,height:3,blocks:[{x:0,y:1},{x:1,y:0},{x:2,y:1},{x:1,y:2}],actors:[a]};
 const [plan]=M.panicEscapePlans(s,[a]);assert.equal(plan.trapped,true);
 const end=M.panicEscapePose(plan,M.TIMES.escape);assert.equal(end.x,1);assert.equal(end.y,1);assert.equal(end.opacity,0);
});

test('final strike aligns attacker, player, wall and follow-up on one cardinal axis',()=>{
 const p={uid:'p',hp:100,x:5,y:5},b={uid:M.ID,hp:100,x:4,y:4};
 for(const dir of [{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}]){
   // Leave only the intended attack side free among the other possible strike sides,
   // and keep the corresponding outward path unobstructed.
   const s={width:11,height:11,actors:[p,b],blocks:[{x:p.x-dir.y,y:p.y+dir.x},{x:p.x+dir.y,y:p.y-dir.x}]};
   const plan=M.finalStrikePlan(s,p,b,{x:-dir.x,y:-dir.y});
   assert.ok(plan);const d=plan.hit.direction;
   assert.equal(Math.abs(d.x)+Math.abs(d.y),1);
   assert.deepEqual(plan.origin,{x:p.x-d.x,y:p.y-d.y});
   assert.deepEqual(plan.follow,{x:plan.hit.end.x-d.x,y:plan.hit.end.y-d.y});
   for(const q of plan.hit.route){assert.equal(Math.abs((q.x-p.x)*d.y-(q.y-p.y)*d.x),0);}
   assert.equal(plan.hit.collision,'boundary');assert.ok(plan.hit.route.length>1);
 }
});
test('final strike prefers a clear long knockback, and cannot select a diagonal fallback',()=>{
 const p={uid:'p',hp:100,x:2,y:2},b={uid:M.ID,hp:100,x:1,y:1};
 const s={width:12,height:6,actors:[p,b],blocks:[{x:2,y:1},{x:2,y:3}]};
 const plan=M.finalStrikePlan(s,p,b);assert.deepEqual(plan.origin,{x:1,y:2});assert.deepEqual(plan.hit.end,{x:11,y:2});assert.deepEqual(plan.follow,{x:10,y:2});
 s.blocks.push({x:1,y:2},{x:3,y:2});assert.equal(M.finalStrikePlan(s,p,b),null);
});

test('eight rays reach the board edge and leave all off-axis cells safe',()=>{
 const s={width:13,height:9,blocks:[],actors:[]},center={x:3,y:4},rays=M.swordRays(s,center);
 assert.equal(rays.length,8);assert.equal(new Set(rays.map(r=>M.key(r.direction))).size,8);
 const warned=new Set(M.warningCells(s,center).map(M.key));
 for(const p of M.cells(s)){const dx=Math.abs(p.x-center.x),dy=Math.abs(p.y-center.y);const expected=dx===0||dy===0||dx===dy;assert.equal(warned.has(M.key(p)),expected);assert.equal(M.swordThreat(s,center,p),expected);assert.equal(M.swordHitTime(s,center,p)!==null,expected);}
 for(const ray of rays){assert.ok(!M.inside(s,ray.start));assert.ok(ray.cells.every(p=>M.inside(s,p)));assert.deepEqual(ray.cells[0],center);}
});
test('each individual sword is lethal, with collision timing matching its ray',()=>{
 const s={width:11,height:11,blocks:[],actors:[]},center={x:5,y:5},T=M.TIMES;
 for(const ray of M.swordRays(s,center)){
  const p=ray.cells.at(-1),opposite=M.swordRays(s,center)[(ray.index+4)%8],k=ray.cells.length-1;
  const incoming=ray.index*T.swordGap+T.swordFlight*(1-(k+.5)/ray.distance);
  const outgoing=opposite.index*T.swordGap+T.swordFlight*(1-(-k+.5)/opposite.distance);
  assert.equal(M.swordHitTime(s,center,p),Math.round(Math.min(incoming,outgoing)));
 }
 for(const hp of [1,100,99999])assert.deepEqual(M.lethalSwordDamage(hp),{hp:0,damage:hp});
 assert.equal(M.swordHitTime(s,center,{x:6,y:7}),null);
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage2-simulator.js'),'utf8');
 assert.match(src,/state\.winner='monster';state\.finishReason='story-sword-defeat'/);
 assert.match(src,/await wait\(Math\.max\(0,flightEnd-hitAt\)\);return;/);
});

test('each sword crosses center without stopping and exits beyond the opposite visible edge',()=>{
 const s={width:13,height:9,blocks:[],actors:[]},center={x:2,y:3},view={left:-3,right:16,top:-2,bottom:11},T=M.TIMES;
 const rays=M.swordRays(s,center,view);
 for(const ray of rays){
   const launch=ray.index*T.swordGap,mid=launch+T.swordFlight;
   assert.deepEqual(M.swordFlightPose(ray,launch),ray.start);
   assert.deepEqual(M.swordFlightPose(ray,mid),center);
   const before=M.swordFlightPose(ray,mid-100),after=M.swordFlightPose(ray,mid+100);
   assert.ok(Math.abs(before.x+after.x-2*center.x)<1e-9);assert.ok(Math.abs(before.y+after.y-2*center.y)<1e-9);
   const last=M.swordFlightPose(ray,launch+2*T.swordFlight-1);
   assert.ok(last.x<view.left-1||last.x>view.right+1||last.y<view.top-1||last.y>view.bottom+1);
   assert.equal(M.swordFlightPose(ray,launch+2*T.swordFlight),null);
 }
 assert.equal(M.swordFlightEnd(),2*T.swordFlight+7*T.swordGap);
 assert.equal(M.swordHitTime(s,center,{x:3,y:5},T,rays),null);
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage2-simulator.js'),'utf8');
 assert.match(src,/const flightEnd=M\.swordFlightEnd\(\)/);
 assert.match(src,/M\.swordFlightPose\(ray,age\)/);
});
test('outgoing sword can be the first lethal contact',()=>{
 const s={width:51,height:51,blocks:[],actors:[]},center={x:25,y:25},T=M.TIMES,p={x:24,y:25};
 const rays=M.swordRays(s,center),first=rays[0],opposite=rays[4];
 const outgoing=T.swordFlight*(1+.5/first.distance),incoming=4*T.swordGap+T.swordFlight*(1-1.5/opposite.distance);
 assert.ok(outgoing<incoming);assert.equal(M.swordHitTime(s,center,p,T,rays),Math.round(outgoing));
});
