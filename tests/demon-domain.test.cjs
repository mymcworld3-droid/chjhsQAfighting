'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const R=require('../public/cultivation/tactical-rules.js');
const M=require('../public/cultivation/manual-rules.js');
const D=require('../public/cultivation/demon-domain-rules.js');
function create(){return D.create(R,M,{uid:'hero',name:'修士',stats:{attack:200,maxHp:1000},manualState:{},id:'demon-test'});}
test('domain is large, starts full, has reachable beasts and never overlaps walls',()=>{
  const s=create(),h=s.actors[0];assert.equal(s.width,36);assert.equal(s.height,26);assert.equal(h.stamina,10);assert.equal(s.actors.length,18);
  for(const a of s.actors)assert.equal(R.blocked(s,a),false);
  assert.ok(R.path(s,h,{x:34,y:24},h.uid)?.length>20);
});
test('domain replenishes exactly one per second, capped at ten; ordinary battles unchanged',()=>{
  const s=create();s.actors[0].stamina=2;
  assert.equal(D.replenish(s,1).actors[0].stamina,3);
  assert.equal(D.replenish(s,4).actors[0].stamina,6);
  assert.equal(D.replenish(s,30).actors[0].stamina,10);
  assert.equal(s.actors[0].stamina,2);
  assert.equal(D.replenish(s,0),s);assert.equal(D.replenish(s,.5),s);
  const ordinary={...s,demonDomain:false};assert.equal(D.replenish(ordinary,5),ordinary);
  const finished={...s,status:'finished'};assert.equal(D.replenish(finished,5),finished);
});
test('movement spends stamina and remote beasts do not chase; domain survives old turn limit',()=>{
  const s=create(),h=s.actors[0],remote=s.actors.at(-1);
  const moved=R.apply(s,h.uid,{type:'move',x:3,y:13});assert.equal(moved.actors[0].stamina,9);
  moved.turn=60;
  const next=R.apply(moved,h.uid,{type:'end'});
  assert.equal(next.status,'active');assert.equal(next.turn,61);
  assert.equal(next.actors.at(-1).x,remote.x);assert.equal(next.actors.at(-1).y,remote.y);
});
test('home shortcut follows learning and passive mode has no question adapter',()=>{
  const html=fs.readFileSync('public/index.html','utf8');
  assert.match(html,/data-home-action="learning"[^\n]*\n\s*<button[^\n]*data-home-action="demon-domain"/);
  const shell=fs.readFileSync('public/cultivation/battle-shell.js','utf8');
  assert.match(shell,/'demon-domain':Object.freeze\(\{timing:'real-time',questions:'none'/);
});

test('safe zone protects spawn and prevents combat inside',()=>{
  const s=create(),hero=s.actors[0],beast=s.actors[1];
  assert.deepEqual(s.safeZone,{x:0,y:11,width:5,height:5});
  assert.deepEqual(s.respawnPoint,{x:2,y:13});
  assert.equal(D.inSafeZone(s,hero),true);
  assert.equal(R.canOccupy(s,beast,{x:4,y:13}),false);
  assert.throws(()=>R.apply(s,hero.uid,{type:'attack',x:6,y:13}),/安全區/);
  beast.intent={kind:'attack',cells:[{x:hero.x,y:hero.y}],origin:{x:beast.x,y:beast.y},shape:'line',power:100};
  const next=R.demonBeastStep(s,beast.uid);
  assert.equal(next.actors[0].hp,hero.maxHp);
  assert.equal(next.actors[1].x,beast.x);
  assert.equal(next,s);
  R.prepareIntents(s);assert.equal(s.actors[1].intent.kind,'wait');
  const outside=R.apply(s,hero.uid,{type:'move',x:5,y:13});
  assert.equal(D.inSafeZone(outside,outside.actors[0]),false);
  const back=R.apply(outside,hero.uid,{type:'move',x:4,y:13});
  assert.ok(back.actors.filter(a=>a.bot&&R.alive(a)).every(a=>a.intent.kind==='wait'));
});
test('death respawns player but preserves map and enemy progress',()=>{
  const s=create(),h=s.actors[0];
  Object.assign(h,{x:5,y:13,hp:1,stamina:0,slow:1});
  s.actors[2].hp=0;s.actors[1].hp=12;
  s.actors[1].intent={kind:'attack',cells:[{x:5,y:13}],origin:{x:6,y:13},shape:'line',power:1};
  const dead=R.demonBeastStep(s,s.actors[1].uid);
  assert.equal(dead.status,'finished');assert.equal(dead.actors[0].hp,0);
  const respawned=D.respawn(R,dead,123456);
  assert.equal(respawned.status,'active');assert.equal(respawned.deaths,1);
  assert.deepEqual({x:respawned.actors[0].x,y:respawned.actors[0].y},s.respawnPoint);
  assert.equal(respawned.actors[0].hp,h.maxHp);assert.equal(respawned.actors[0].stamina,10);
  assert.equal(respawned.actors[0].slow,0);assert.equal(respawned.actors[2].hp,0);
  assert.equal(respawned.actors[1].hp,12);assert.deepEqual(respawned.blocks,s.blocks);
  assert.equal(D.respawn(R,respawned),respawned);
});

test('independent deadlines execute only the due beast and player may act between them',()=>{
  const s=create(),h=s.actors[0],a=s.actors[1],b=s.actors[2];
  h.x=5;h.y=13; s.actors[2].x=5;s.actors[2].y=10;
  R.prepareIntents(s);
  const clock=D.createClock(s,0);assert.notEqual(clock.beasts[a.uid],clock.beasts[b.uid]);
  const before=JSON.stringify(s.actors[2]);
  const next=D.advance(R,s,clock,4000);
  assert.equal(JSON.stringify(next.actors[2]),before);
  assert.equal(next.turn,s.turn);
  const moved=R.apply(next,h.uid,{type:'move',x:5,y:14});
  assert.equal(moved.actors[0].actions,0);assert.equal(moved.actors[0].attacks,0);
  assert.equal(moved.turnUid,h.uid);
  assert.equal(D.intervalFor(a),4000);assert.equal(D.intervalFor(b),6000);
});
test('player-centered camera stays centered at map edges and after zoom',()=>{
  const C=require('../public/cultivation/tactical-camera.js'),view={x:0,y:0,width:36,height:26};
  for(const hero of [{x:0,y:0},{x:35,y:25},{x:2,y:13}]){
    const cam=C.normalize({zoom:3.2,follow:hero},800,500,view);
    const g=C.geometry(cam,800,500,view);assert.ok(Math.abs(g.ox+(hero.x+.5)*g.cell-400)<1e-8);assert.ok(Math.abs(g.oy+(hero.y+.5)*g.cell-250)<1e-8);
    assert.deepEqual(C.tileAt(cam,400,250,800,500,view),hero);
    assert.deepEqual(C.tileAt(C.zoomAt(cam,2,120,80,800,500,view),400,250,800,500,view),hero);
  }
});

test('movement and attacks are not limited by enemy actions; safety holds for real-time steps',()=>{
  const s=create(),h=s.actors[0];
  h.x=5;h.y=13;h.actions=R.LIMITS.actions;h.attacks=R.attackLimit(h);
  const moved=R.apply(s,h.uid,{type:'move',x:5,y:14});
  assert.equal(moved.actors[0].actions,0);assert.equal(moved.actors[0].attacks,0);
  const again=R.apply(moved,h.uid,{type:'move',x:4,y:14});
  assert.equal(D.inSafeZone(again,again.actors[0]),true);
  assert.equal(R.demonBeastStep(again,again.actors[1].uid),again);
});

test('a beast moves into range and attacks immediately on its first action without telegraphs',()=>{
  const s=create(),h=s.actors[0],m=s.actors[1];
  Object.assign(h,{x:5,y:13});Object.assign(m,{x:8,y:13});
  R.prepareIntents(s);
  assert.ok(s.actors.filter(a=>a.bot).every(a=>a.intent?.cells.length===0));
  const beforeHp=h.hp;
  const next=R.demonBeastStep(s,m.uid,1000),beast=next.actors[1];
  assert.notEqual(beast.x,m.x);assert.ok(next.actors[0].hp<beforeHp);
  assert.ok(next.events.some(e=>e.type==='monster-move'&&e.actor===m.uid));
  assert.ok(next.events.some(e=>e.type==='monster-attack'&&e.actor===m.uid));
  assert.ok(next.actors.filter(a=>a.bot).every(a=>!a.intent?.cells.length));
});
test('a beast that cannot reach attack range moves but does not deal damage',()=>{
  const s=create(),h=s.actors[0],m=s.actors[1];
  Object.assign(h,{x:5,y:13});Object.assign(m,{x:13,y:13});
  R.prepareIntents(s);
  const next=R.demonBeastStep(s,m.uid,1000);
  assert.equal(next.actors[0].hp,h.hp);
  assert.notEqual(next.actors[1].x,m.x);
  assert.ok(!next.actors[1].intent.cells.length);
});
test('ordinary trials still prepare attack warnings',()=>{
  const s=create();s.demonDomain=false;s.demonRealtime=false;
  Object.assign(s.actors[0],{x:5,y:13});Object.assign(s.actors[1],{x:6,y:13});
  R.prepareIntents(s);assert.equal(s.actors[1].intent.kind,'attack');assert.ok(s.actors[1].intent.cells.length);
});

test('beasts respawn independently at full health, original positions and fresh effects',()=>{
  const s=create(),a=s.actors[1],b=s.actors[2],clock=D.createClock(s,0);
  const spawnA={...a.demonSpawn},spawnB={...b.demonSpawn};
  Object.assign(a,{hp:0,x:8,y:13,shield:7,slow:1,counter:1});
  D.observeDeaths(R.alive,s,clock,1000);
  b.hp=0;D.observeDeaths(R.alive,s,clock,6000);
  let next=D.advance(R,s,clock,30999);
  assert.equal(next.actors[1].hp,0);assert.equal(next.actors[2].hp,0);
  next=D.advance(R,next,clock,31000);
  const revived=next.actors[1];
  assert.equal(revived.hp,a.maxHp);assert.equal(revived.shield,0);assert.equal(revived.slow,0);assert.equal(revived.counter,0);
  assert.deepEqual({x:revived.x,y:revived.y},spawnA);assert.equal(next.actors[2].hp,0);
  next=D.advance(R,next,clock,36000);
  assert.equal(next.actors[2].hp,b.maxHp);assert.deepEqual({x:next.actors[2].x,y:next.actors[2].y},spawnB);
});
test('defeating all beasts never ends exploration; occupied spawn waits until clear',()=>{
  const s=create(),h=s.actors[0],a=s.actors[1],spawn=a.demonSpawn;
  for(const m of s.actors.slice(1))m.hp=0;
  Object.assign(h,spawn);
  const clock=D.createClock(s,0);
  const next=D.advance(R,s,clock,D.BEAST_RESPAWN_MS-1);
  assert.equal(next.status,'active');
  const due=D.advance(R,next,clock,D.BEAST_RESPAWN_MS);
  assert.equal(due.actors[1].hp,0);assert.ok(due.actors.slice(2).every(R.alive));
  const moved=R.apply(due,h.uid,{type:'move',x:5,y:13});
  const revived=D.advance(R,moved,clock,D.BEAST_RESPAWN_MS+100);
  assert.equal(revived.actors[1].hp,a.maxHp);assert.equal(revived.status,'active');
});
test('fresh entry resets player position and every beast; player death does not reset beast timers',()=>{
  const s=create(),clock=D.createClock(s,0),a=s.actors[1];
  a.hp=0;D.observeDeaths(R.alive,s,clock,1000);
  const fallen={...s,status:'finished',actors:[{...s.actors[0],x:7,y:13,hp:0},...s.actors.slice(1)]};
  const returned=D.respawn(R,fallen);
  assert.equal(returned.actors[1].hp,0);
  assert.equal(clock.respawns[a.uid],31000);
  assert.ok(R.alive(D.advance(R,returned,clock,31000).actors[1]));
  const fresh=create();
  assert.deepEqual({x:fresh.actors[0].x,y:fresh.actors[0].y},D.SPAWN);
  assert.ok(fresh.actors.slice(1).every(m=>m.hp===m.maxHp));
});
test('paused local exploration does not consume respawn time',()=>{
  const s=create(),a=s.actors[1],clock=D.createClock(s,0);
  a.hp=0;D.observeDeaths(R.alive,s,clock,0);
  D.pauseClock(clock,60000);
  assert.equal(clock.respawns[a.uid],90000);
  const next=D.advance(R,s,clock,89999);assert.equal(next.actors[1].hp,0);
  assert.ok(R.alive(D.advance(R,next,clock,90000).actors[1]));
});

test('Demon Domain fixed camera ignores zoom while ordinary trial cameras still zoom',()=>{
  const C=require('../public/cultivation/tactical-camera.js'),view={x:0,y:0,width:36,height:26};
  for(const [w,h] of [[800,500],[390,844]])for(const follow of [{x:0,y:0},{x:35,y:25},{x:2,y:13}]){
    const cam=C.normalize({zoom:1,fixedZoom:true,follow},w,h,view);
    const initial=C.geometry(cam,w,h,view);
    assert.equal(initial.zoom,C.DEMON_ZOOM);
    for(const z of [.75,1,2,8]){
      const next=C.zoomAt(cam,z,10,20,w,h,view);
      assert.equal(next.fixedZoom,true);
      assert.equal(C.geometry(next,w,h,view).cell,initial.cell);
      assert.deepEqual(C.tileAt(next,w/2,h/2,w,h,view),follow);
    }
    assert.equal(C.zoomAt(C.create(),2,w/2,h/2,w,h,view).zoom,2);
  }
});
