const test=require('node:test'),assert=require('node:assert/strict'),M=require('../public/cultivation/moyuan-story-rules.js');
function setup(){const hero={uid:'p',hp:100,x:1,y:2,stamina:5},boss={uid:M.ID,hp:99999,x:3,y:2};const state={width:7,height:7,blocks:[],actors:[hero,boss],events:[]};return {hero,boss,state,next:structuredClone(state)};}
test('shadow dodge excludes whole skill area and both player positions',()=>{
 const {hero,boss,state,next}=setup();next.actors[0].x=2;const cells=[{x:3,y:2},{x:3,y:3},{x:4,y:2}];
 const events=[{id:1,actor:'p',animation:{kind:'cast',cells}},{id:2,target:M.ID,animation:{changes:[{uid:M.ID,hp:1}]}}];
 const plan=M.planShadowDodge(state,next,boss,hero,events,cells[0]);assert.deepEqual(plan.from,{x:3,y:2});assert.notDeepEqual(plan.from,plan.to);assert.ok(!cells.some(p=>M.key(p)===M.key(plan.to)));assert.ok(M.legal(state,plan.to,M.ID));assert.ok(M.legal(next,plan.to,M.ID));assert.equal(boss.x,3);
 assert.equal(M.planShadowDodge(state,next,boss,hero,[{animation:{kind:'cast',cells:[{x:0,y:0}]}}],{x:0,y:0}),null);
});
test('accepted cast keeps original geometry and resource cost, but cannot damage or displace Moyuan',()=>{
 const {hero,boss,state,next}=setup();next.actors[0].stamina=3;next.actors[1].hp=12;
 next.events=[{id:1,actor:'p',animation:{kind:'cast',cells:[{x:3,y:2}],changes:[{uid:'p'},{uid:M.ID}],moves:[{uid:M.ID}],numbers:[{uid:M.ID,damage:10}]}},{id:2,target:M.ID},{id:3,actor:M.ID}];
 M.protectStoryBoss(next,boss,new Set(),{x:3,y:1});assert.equal(next.actors[0].stamina,3);assert.equal(next.actors[1].hp,boss.hp);assert.equal(next.actors[1].y,1);assert.equal(next.events.length,1);assert.deepEqual(next.events[0].animation.cells,[{x:3,y:2}]);assert.deepEqual(next.events[0].animation.changes,[{uid:'p'}]);assert.deepEqual(next.events[0].animation.moves,[]);assert.deepEqual(next.events[0].animation.numbers,[]);
});
test('teleport is rendered before publishing the cast and uses a short black shadow cue',()=>{
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage2-simulator.js'),'utf8');
 assert.match(src,/addFx\('shadow-dodge',plan,T.shadowFade\);\s*render\(\);speech\(L.dodge\);\s*if\(!reduce.matches\)await wait\(T.shadowStep\);[\s\S]*?state=next;preserveActive\(\);/);
 assert.match(src,/globalCompositeOperation='source-in';g.fillStyle='#050407'/);assert.equal(M.TIMES.shadowStep,32);
});

test('all Moyuan pursuit and retreat movements snap before the brief recovery; only the shadow travels',()=>{
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage2-simulator.js'),'utf8');
 assert.match(src,/async function teleport\(dest,\{scar=false\}=\{\}\)/);
 assert.match(src,/Object\.assign\(b,to\);render\(\);if\(!reduce\.matches\)await wait\(T\.shadowStep\)/);
 assert.match(src,/await teleport\(to,\{scar:true\}\)/);
 assert.match(src,/await teleport\(back\)/);
 assert.doesNotMatch(src,/await moveActor\(b,/);
 assert.match(src,/travel=1,sil=blackSilhouette/);
});
