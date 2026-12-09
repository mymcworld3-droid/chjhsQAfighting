const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../public/cultivation/weapon-geometry.js');
const C=require('../public/cultivation/bow-weapon-catalog.js');
const B=require('../public/cultivation/bow-weapon-rules.js');
const skill=id=>C.BY_SKILL[id];
const p=(x,y)=>({x,y});
const board=(walls=[])=>({width:12,height:12,blocked:q=>walls.some(w=>G.key(w)===G.key(q))});
const actor=(uid,x,y,team='enemy')=>({uid,position:p(x,y),hp:100,team});
test('released catalog: 6 bows, 18 unique skill IDs and ordinary unlock thresholds',()=>{
  assert.equal(C.RELEASED,true);assert.equal(C.BOOKS.length,6);
  assert.equal(Object.keys(C.BY_SKILL).length,18);
  for(const b of C.BOOKS)assert.deepEqual(b.skills.map(s=>s.levelRequired),[1,5,10]);
});
test('triple arrows retain piercing geometry and exclude two near tiles',()=>{
  const plan=B.selected(board([p(3,4)]),p(1,4),skill('bow-cloud-pierce'),p(6,4));
  assert.deepEqual(plan.cells,[p(4,4),p(5,4),p(6,4)]);
  assert.deepEqual(plan.arrows.map(a=>[a.cell,a.beat,a.delayMs]),[[p(4,4),0,0],[p(5,4),1,160],[p(6,4),2,320]]);
  assert.equal(B.selected(board(),p(1,4),skill('bow-cloud-pierce'),p(3,4)),null);
  assert.equal(B.selected(board([p(3,4)]),p(1,4),skill('bow-star-pull'),p(6,4)),null);
});
test('diamond is 13 cells; six hits share total power',()=>{
  const sk=skill('bow-cloud-rain'),plan=B.selected(board(),p(1,5),sk,p(5,5));
  assert.equal(plan.cells.length,13);
  const hits=B.hitIntents(plan,sk,p(1,5),[actor('e',5,5)]);
  assert.equal(hits.length,6);assert.ok(Math.abs(hits.reduce((s,h)=>s+h.power,0)-1.65)<1e-10);
});
test('fan applies slow only once per target without draining stamina',()=>{
  const sk=skill('bow-volley-ten'),plan=B.selected(board(),p(2,5),sk,p(5,5));
  assert.equal(plan.cells.length,10);
  const hits=B.hitIntents(plan,sk,p(2,5),[actor('e',5,5)]);
  assert.equal(hits.length,10);
  assert.equal(hits.reduce((s,h)=>s+(h.staminaLoss||0),0),0);
  assert.equal(hits.filter(h=>h.slow).length,1);
});
test('star arrows pull each hit target and stop before wall or occupied cell',()=>{
  const sk=skill('bow-star-pull'),a=actor('p',1,5,'player'),e=actor('e',5,5),f=actor('f',6,5);
  const plan=B.selected(board(),a.position,sk,p(6,5));
  assert.deepEqual(B.hitIntents(plan,sk,a.position,[f,e]).map(h=>h.uid),['e','f']);
  assert.deepEqual(B.moveIntents(board(),plan,sk,a,[f,e],[a,e,f]),[{uid:'e',from:p(5,5),to:p(3,5)},{uid:'f',from:p(6,5),to:p(4,5)}]);
  assert.deepEqual(B.displacement(board([p(3,5)]),e,[a,e],p(-1,0),2),p(4,5));
  assert.deepEqual(B.displacement(board(),e,[a,e,actor('b',4,5)],p(-1,0),2),p(5,5));
});
test('trap ignores forced movement, stops one voluntary step and disappears',()=>{
  const sk=skill('bow-trap-single'),origin=p(1,5),plan=B.selected(board(),origin,sk,p(4,5));
  const state=B.install(B.fresh(),plan,sk,{owner:'p',team:'player',castId:'c1',attack:450,origin});
  const args={actor:actor('e',5,5),from:p(5,5),to:p(4,5)};
  assert.equal(B.enter(state,{...args,forced:true}).events.length,0);
  const result=B.enter(state,args);assert.equal(result.stop,true);assert.equal(result.events.length,1);
  assert.equal(B.enter(result.state,args).events.length,0);
  assert.equal(B.expireOwner(B.expireOwner(state,'p'),'p').zones.length,0);
});
test('line damage is not repeated on initially hit enemies; movement tax remains',()=>{
  const sk=skill('bow-trap-line'),origin=p(1,5),plan=B.selected(board(),origin,sk,p(5,5));
  const s=B.install(B.fresh(),plan,sk,{owner:'p',team:'player',castId:'c2',attack:450,origin,initialHitIds:['e']});
  const result=B.enter(s,{actor:actor('e',4,5),from:p(4,5),to:p(5,5)});
  assert.equal(result.events.length,0);assert.equal(result.extraMoveCost,1);
});
test('field includes 25 tiles; entry and exit trigger once per enemy',()=>{
  const sk=skill('bow-trap-field'),origin=p(1,5),plan=B.selected(board(),origin,sk,p(5,5));
  assert.equal(plan.cells.length,25);
  const s=B.install(B.fresh(),plan,sk,{owner:'p',team:'player',castId:'c3',attack:450,origin});
  const args={actor:actor('e',7,5),from:p(7,5),to:p(8,5)};
  const result=B.enter(s,args);assert.equal(result.stop,true);assert.equal(result.events[0].power,.9);
  assert.equal(B.enter(result.state,args).events.length,0);
});
test('moon mark gives 200% at eight tiles; guard triggers once from outside',()=>{
  const origin=p(1,5),sk=skill('bow-moon-distance'),e=actor('e',9,5);
  const state=B.applyMark(B.fresh(),'p','e',2);
  const plan=B.selected(board(),origin,sk,e.position);
  const h=B.hitIntents(plan,sk,origin,[e],{state,owner:'p'})[0];
  assert.ok(Math.abs(h.power-2)<1e-10);assert.equal(h.consumeMark,true);
  const guard=skill('bow-moon-guard');
  const s=B.install(state,B.selected(board(),origin,guard,origin),guard,{owner:'p',team:'player',castId:'c4',attack:450,origin});
  const result=B.enter(s,{actor:e,from:p(4,5),to:p(3,5),board:board()});
  assert.equal(result.events[0].push,1);assert.equal(result.state.zones.length,0);
});

test('triple arrows hit three different cells in order; empty slots do not shift beats',()=>{
  const sk=skill('bow-cloud-pierce'),origin=p(1,4);
  assert.equal(sk.name,'三重箭矢');
  const plan=B.selected(board(),origin,sk,p(6,4));
  const hits=B.hitIntents(plan,sk,origin,[actor('far',6,4),actor('near',4,4),actor('middle',5,4)]);
  assert.deepEqual(hits.map(h=>[h.uid,h.beat,h.power]),[['near',0,.72],['middle',1,.72],['far',2,.72]]);
  assert.deepEqual(B.hitIntents(plan,sk,origin,[actor('far',6,4)]).map(h=>h.beat),[2]);
  const wall=B.selected(board([p(5,4)]),origin,sk,p(6,4));
  assert.deepEqual(wall.arrows.map(a=>a.valid),[true,false,true]);
  assert.deepEqual(B.hitIntents(wall,sk,origin,[actor('far',6,4)]).map(h=>h.beat),[2]);
  const edge=B.selected(board(),p(7,4),sk,p(11,4));
  assert.deepEqual(edge.arrows.map(a=>a.valid),[true,true,false]);
  const boss={...actor('boss',4,4),footprint:{width:2,height:1}};
  assert.equal(B.hitIntents(plan,sk,origin,[boss]).length,1);
});

test('all six third bow skills have no enemy stamina drain; cast cost is unchanged',()=>{
  for(const b of C.BOOKS){
    assert.equal(b.skills[2].staminaLoss,undefined);
    assert.equal(b.skills[2].cost,5);
  }
  const origin=p(2,5),sk=skill('bow-mountain-storm'),aim=p(5,5);
  const hits=B.hitIntents(B.selected(board(),origin,sk,aim),sk,origin,[actor('e',5,5)]);
  assert.equal(hits.length,1);assert.equal(hits[0].staminaLoss||0,0);
  assert.equal(hits[0].slow,1);assert.equal(sk.push,3);assert.equal(hits[0].power,1.58);
  assert.equal(skill('bow-trap-line').extraMoveCost,1);
});

test('volley queues next owner turn only, discounts every bow, refreshes without stacking',()=>{
 const origin=p(2,5),aim=p(5,5),sk=skill('bow-cloud-pierce');
 assert.equal(skill('bow-volley-ten').nextTurnBowBuff,true);
 const pending=B.queueVolley(B.queueVolley(B.fresh(),'p'),'p');
 assert.equal(B.skillCost(pending,'p',sk),2);
 assert.equal(B.volleyActive(B.expireOwner(pending,'other'),'p'),false);
 const active=B.expireOwner(pending,'p');
 for(const b of C.BOOKS)for(const s of b.skills)assert.equal(B.skillCost(active,'p',s),s.cost-1);
 assert.equal(B.skillCost(active,'other',sk),2);
 assert.equal(B.skillCost(active,'p',{id:'sword',cost:3}),3);
 const plan=B.selected(board(),origin,sk,aim),enemies=[actor('e',5,5)];
 assert.equal(B.hitIntents(plan,sk,origin,enemies,{state:pending,owner:'p'})[0].slow,0);
 assert.equal(B.hitIntents(plan,sk,origin,enemies,{state:active,owner:'p'})[0].slow,1);
 assert.equal(B.hitIntents(plan,sk,origin,enemies,{state:active,owner:'other'})[0].slow,0);
 const refreshed=B.queueVolley(active,'p');
 assert.equal(B.skillCost(refreshed,'p',sk),1);
 assert.equal(B.skillCost(B.expireOwner(refreshed,'p'),'p',sk),1);
 assert.equal(B.skillCost(B.expireOwner(B.expireOwner(refreshed,'p'),'p'),'p',sk),2);
 assert.equal(B.skillCost(B.expireOwner(active,'p'),'p',sk),2);
 const multi=skill('bow-volley-ten'),hits=B.hitIntents(B.selected(board(),origin,multi,aim),multi,origin,enemies,{state:active,owner:'p'});
 assert.equal(hits.filter(h=>h.slow).length,1);
 assert.equal(hits.reduce((n,h)=>n+(h.staminaLoss||0),0),0);
});
test('empowered trap snapshots slow at cast even after buff expires',()=>{
 const origin=p(1,5),sk=skill('bow-trap-single'),aim=p(4,5);
 const active=B.expireOwner(B.queueVolley(B.fresh(),'p'),'p');
 const state=B.install(active,B.selected(board(),origin,sk,aim),sk,{owner:'p',team:'player',castId:'buff-trap',attack:450,origin});
 const expired=B.expireOwner(state,'p');
 assert.equal(B.volleyActive(expired,'p'),false);
 const hit=B.enter(expired,{actor:actor('e',5,5),from:p(5,5),to:aim}).events[0];
 assert.equal(hit.slow,1);
});

test('ten-arrow volley covers three paths to fourth tile and its immediate neighbors',()=>{
 const sk=skill('bow-volley-ten'),origin=p(5,5);
 assert.equal(sk.range,4);assert.equal(sk.tipWidth,1);
 for(const d of G.CARDINAL){
   const tip=p(origin.x+4*d.x,origin.y+4*d.y),side=p(-d.y,d.x);
   const plan=B.selected(board(),origin,sk,tip);
   const expected=[1,2,3,4].map(n=>p(origin.x+n*d.x,origin.y+n*d.y));
   for(const n of [2,3,4])for(const sign of [-1,1])expected.push(p(origin.x+n*d.x+sign*side.x,origin.y+n*d.y+sign*side.y));
   assert.deepEqual(plan.cells.map(G.key).sort(),expected.map(G.key).sort());
   assert.equal(plan.paths.length,3);
   assert.deepEqual(plan.paths.map(r=>r.endpoint),[-1,0,1].map(n=>p(tip.x+n*side.x,tip.y+n*side.y)));
   const lateral=p(tip.x+side.x,tip.y+side.y);
   assert.equal(B.hitIntents(plan,sk,origin,[actor('wing',lateral.x,lateral.y)]).length,10);
   assert.equal(B.selected(board(),origin,sk,lateral),null);
   const shared=p(origin.x+d.x,origin.y+d.y);
   assert.equal(B.hitIntents(plan,sk,origin,[actor('shared',shared.x,shared.y)]).length,10);
 }
 const nearWall=board([p(7,6)]);
 const plan=B.selected(nearWall,origin,sk,p(9,5));
 assert.equal(plan.cells.some(q=>G.key(q)===G.key(p(7,6))),false);
 assert.equal(plan.cells.some(q=>G.key(q)===G.key(p(9,6))),false);
 assert.equal(plan.cells.some(q=>G.key(q)===G.key(p(9,4))),true);
 const edge=B.selected(board(),p(5,0),sk,p(9,0));
 assert.equal(edge.cells.length,7);assert.ok(edge.cells.every(q=>G.open(board(),q)));
 const frontEdge=B.selected(board(),p(9,5),sk,p(11,5));
 assert.ok(frontEdge.cells.every(q=>G.open(board(),q)));assert.equal(frontEdge.cells.length,4);

});

test('split-light arrows use the same three paths at their original three-tile range',()=>{
 const sk=skill('bow-volley-second'),origin=p(5,5);
 assert.equal(sk.range,3);assert.equal(sk.tipWidth,1);assert.equal(sk.cost,3);assert.equal(sk.power,1);assert.equal(sk.hits,5);
 for(const d of G.CARDINAL){
   const side=p(-d.y,d.x),tip=p(origin.x+3*d.x,origin.y+3*d.y);
   const plan=B.selected(board(),origin,sk,tip);
   const expected=[1,2,3].map(n=>p(origin.x+n*d.x,origin.y+n*d.y));
   for(const n of [2,3])for(const sign of [-1,1])expected.push(p(origin.x+n*d.x+sign*side.x,origin.y+n*d.y+sign*side.y));
   assert.deepEqual(plan.cells.map(G.key).sort(),expected.map(G.key).sort());
   assert.deepEqual(plan.paths.map(r=>r.endpoint),[-1,0,1].map(n=>p(tip.x+n*side.x,tip.y+n*side.y)));
   const hits=B.hitIntents(plan,sk,origin,[actor('wing',tip.x+side.x,tip.y+side.y)]);
   assert.equal(hits.length,5);assert.ok(Math.abs(hits.reduce((n,h)=>n+h.power,0)-1)<1e-10);
   assert.equal(B.hitIntents(plan,sk,origin,[actor('shared',origin.x+d.x,origin.y+d.y)]).length,5);
 }
 const plan=B.selected(board([p(7,6)]),origin,sk,p(8,5));
 assert.ok(!plan.cells.some(q=>G.key(q)===G.key(p(8,6))));
 assert.ok(plan.cells.some(q=>G.key(q)===G.key(p(8,4))));
 assert.equal(B.selected(board(),p(5,0),sk,p(8,0)).cells.length,5);
 const active=B.expireOwner(B.queueVolley(B.fresh(),'p'),'p');
 assert.equal(B.skillCost(active,'p',sk),2);
 assert.equal(B.hitIntents(B.selected(board(),origin,sk,p(8,5)),sk,origin,[actor('e',8,6)],{state:active,owner:'p'}).filter(h=>h.slow).length,1);
});

test('star arrows share triple-arrow endpoints and timing, preserve pull and wall blocking',()=>{
 const sk=skill('bow-star-pull'),cloud=skill('bow-cloud-pierce'),origin=p(5,5),a=actor('p',5,5,'player');
 assert.equal(sk.cost,2);assert.equal(sk.power,.73);assert.equal(sk.pull,2);
 for(const d of G.CARDINAL){
   const at=n=>p(origin.x+n*d.x,origin.y+n*d.y),aim=at(5);
   const plan=B.selected(board(),origin,sk,aim),ref=B.selected(board(),origin,cloud,aim);
   assert.deepEqual(plan.arrows,ref.arrows);assert.deepEqual(plan.cells,ref.cells);
   const foes=[5,4,3,2,1].map(n=>actor('e'+n,at(n).x,at(n).y));
   assert.deepEqual(B.hitIntents(plan,sk,origin,foes).map(h=>[h.uid,h.beat,h.delayMs,h.power]),[['e3',0,0,.73],['e4',1,160,.73],['e5',2,320,.73]]);
   assert.deepEqual(B.moveIntents(board(),plan,sk,a,foes.slice(0,3),[a,...foes.slice(0,3)]),[3,4,5].map(n=>({uid:'e'+n,from:at(n),to:at(n-2)})));
   const blocked=B.selected(board([at(4)]),origin,sk,at(3));
   assert.deepEqual(blocked.arrows.map(q=>q.valid),[true,false,false]);
   assert.deepEqual(B.hitIntents(blocked,sk,origin,foes).map(h=>h.uid),['e3']);
   assert.equal(B.selected(board([at(2)]),origin,sk,aim),null);
   assert.equal(B.selected(board(),origin,sk,at(2)),null);
   assert.deepEqual(B.hitIntents(plan,sk,origin,[foes[0]]).map(h=>h.beat),[2]);
 }
 const plan=B.selected(board(),origin,sk,p(10,5)),boss={...actor('boss',8,5),footprint:{width:2,height:1}};
 assert.equal(B.hitIntents(plan,sk,origin,[boss]).length,1);
 assert.equal(B.moveIntents(board(),plan,sk,a,[boss],[a,boss],()=>false).length,0);
});

test('new triple arrows preserve three distinct visual beats and fan paths',()=>{
 const origin=p(1,4),sk=skill('bow-cloud-pierce'),plan=B.selected(board(),origin,sk,p(6,4));
 const t=B.timeline(plan,sk,origin,[{uid:'e',cell:p(6,4),damage:80,beat:2}]);
 assert.equal(t.segments.length,3);assert.equal(t.segments[1].impact-t.segments[0].impact,160);assert.equal(t.segments[2].hits[0].damage,80);
 assert.equal(C.BOOKS.find(b=>b.id==='bow-star').tierRealm,'金丹');assert.equal(C.BOOKS.find(b=>b.id==='bow-trap').tierRealm,'築基');
});

test('star ruin: own core cast, four width-three arms, deduplicated hits, no pull or second wave',()=>{
 const sk=skill('bow-star-core'),origin=p(4,7),core=p(7,7),large={width:15,height:15,blocked:()=>false,waveCore:core};
 const plan=B.selected(large,origin,sk,core);
 assert.equal(B.selected({...large,waveCore:null},origin,sk,core),null);
 assert.equal(B.selected(large,origin,sk,origin),null);
 assert.equal(plan.cells.length,68);
 assert.equal(B.plans(large,origin,sk).aims.length,1);
 assert.equal(B.selected(large,origin,sk,p(8,7)),null);
 for(const q of plan.cells){const x=Math.abs(q.x-7),y=Math.abs(q.y-7);assert.ok(Math.max(x,y)<=6&&Math.min(x,y)<=1&&(x+y)>0);}
 const targets=[actor('overlap',8,8),actor('north',7,1),actor('outside',9,9)];
 const hits=B.hitIntents(plan,sk,origin,targets);
 assert.equal(hits.length,2);assert.ok(hits.every(h=>h.power===1.6&&h.beat===0));
 assert.equal(B.hitIntents(plan,sk,origin,targets,{phase:'final'}).length,0);
 assert.equal(B.moveIntents(large,plan,sk,actor('p',7,7,'player'),targets,targets).length,0);
 const clipped=B.selected({...large,blocked:q=>q.x===7&&q.y===6},origin,sk,core);
 assert.ok(!clipped.cells.some(q=>q.x===7&&q.y===6));
 assert.ok(clipped.cells.some(q=>q.x===7&&q.y===5));
 assert.equal(B.timeline(plan,sk,origin,hits).segments.length,1);
 assert.deepEqual(B.timeline(plan,sk,origin,hits).segments[0].origin,core);
});


test('round-two first skill targets are exact and isolated Star bonus never increases crowd output',()=>{
 const M=require('../public/cultivation/manual-rules.js');
 const expected={'bow-cloud':.72,'bow-mountain':.66,'bow-volley':.67,'bow-trap':.95,'bow-star':.73,'bow-moon':.82};
 for(const b of C.BOOKS)assert.equal(M.combatSkillAtLevel(b.skills[0],1).power,expected[b.id]);
 const origin=p(1,4),sk=skill('bow-star-pull'),plan=B.selected(board(),origin,sk,p(6,4));
 const one=B.hitIntents(plan,sk,origin,[actor('e',6,4)]);
 assert.equal(one.length,1);assert.ok(Math.abs(one[0].power-.90)<1e-10);
 const many=B.hitIntents(plan,sk,origin,[actor('e',6,4),actor('f',5,4)]);
 assert.equal(many.length,2);assert.ok(many.every(h=>h.power===.73));
});
test('occupied trap deals immediate damage, cannot hit same enemy twice, and can still catch a new enemy',()=>{
 const sk=skill('bow-trap-single'),origin=p(1,5),aim=p(4,5),plan=B.selected(board(),origin,sk,aim);
 const enemy=actor('e',4,5),hit=B.hitIntents(plan,sk,origin,[enemy]);
 assert.equal(hit.length,1);assert.equal(hit[0].power,.85);
 const s=B.install(B.fresh(),plan,sk,{owner:'p',team:'player',castId:'occupied',attack:100,origin,initialHitIds:['e']});
 const left=B.enter(s,{actor:enemy,from:aim,to:p(5,5)});
 assert.equal(left.events.length,0);assert.equal(left.stop,false);
 const back=B.enter(left.state,{actor:enemy,from:p(5,5),to:aim});assert.equal(back.events.length,0);
 const caught=B.enter(back.state,{actor:actor('f',5,5),from:p(5,5),to:aim});
 assert.equal(caught.events.length,1);assert.equal(caught.events[0].power,.95);assert.equal(caught.stop,true);assert.equal(caught.state.zones.length,0);
});
test('Star ruin isolated target bonus is capped at one hit',()=>{
 const sk=skill('bow-star-core'),origin=p(4,7),core=p(7,7),large={width:15,height:15,blocked:()=>false,waveCore:core};
 const plan=B.selected(large,origin,sk,core);
 const h=B.hitIntents(plan,sk,origin,[actor('one',8,8)]);
 assert.equal(h.length,1);assert.equal(h[0].power,1.85);
});
