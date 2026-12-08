'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js'),A=require('../public/cultivation/tactical-animation.js'),FX=require('../public/cultivation/tactical-skill-effects.js'),T=require('../public/cultivation/tactical-threat-visuals.js');
const now=Date.UTC(2026,11,8);
const room=()=>R.create({id:'vine-vfx',players:[{uid:'hero',atk:200,maxHp:10000}],trial:{seed:'vfx',weaponDungeon:{id:'vine-forest',difficulty:0}},now});
function canvas(){let depth=0;const calls=[];const c=new Proxy({calls},{get(o,k){if(k in o)return o[k];return (...args)=>{assert(args.every(v=>typeof v!=='number'||Number.isFinite(v)));if(k==='save')depth++;if(k==='restore')assert(--depth>=0);calls.push([k,...args]);};},set(o,k,v){if(typeof v==='number')assert(Number.isFinite(v));o[k]=v;return true;}});return {c,depth:()=>depth};}
test('forest casts replay committed cells and merge real damage at contact; misses have no damage numbers',()=>{
 for(const role of ['vine-elite','vine','flanker'])for(const hit of [true,false]){
  const s=room(),hero=s.actors[0],m=s.actors.find(a=>a.dungeonRole===role);s.actors=[hero,m];s.blocks=[];Object.assign(hero,{x:5,y:10});Object.assign(m,{x:4,y:7});
  const target=hit?{x:5,y:10}:{x:4,y:10};const sk=m.dungeonSkills[0];
  m.intent=R.dungeonIntent(s,m,target);assert.equal(m.intent.kind,'attack');if(!hit&&m.intent.cells.some(p=>R.key(p)===R.key(hero)))Object.assign(hero,{x:8,y:12});
  const cells=structuredClone(m.intent.cells),next=R.apply(s,hero.uid,{type:'end'},now),scenes=A.plan(s,next,hero.uid),cast=scenes.find(v=>v.kind==='cast'&&v.skill===sk.id);
  assert(cast,sk.id);assert.deepEqual(cast.cells,cells);assert.equal(cast.style,sk.id);
  if(hit){assert(cast.parallelImpact);assert(cast.numbers.some(n=>n.uid===hero.uid&&n.damage>0));assert.equal(A.sample(cast,cast.impactStart-.01).find(a=>a.uid===hero.uid).hp,hero.hp);}
  else assert(!cast.numbers.some(n=>n.damage>0));
  const view={ox:0,oy:0,cell:30,width:s.width,height:s.height};
  for(const reducedMotion of [true,false])for(const above of [true,false])for(const p of [.1,.45,.8]){
   const {c,depth}=canvas();assert(FX.draw(c,{...cast,reducedMotion},p,view,above));assert.equal(depth(),0);
   assert.deepEqual(c.calls.filter(x=>x[0]==='rect'),cells.map(q=>['rect',q.x*30,q.y*30,30,30]));assert(c.calls.some(x=>x[0]==='clip'));
  }
 }
});
test('forest threat ground and movement tax share unique live locked cells',()=>{
 const s=room(),h=s.actors[0],m=s.actors[1],n=s.actors[2],q={x:5,y:11};
 for(const a of s.actors.slice(1))a.intent={kind:'advance',cells:[]};
 for(const a of [m,n])a.intent={kind:'attack',origin:{x:a.x,y:a.y},cells:[q],warning:'locked',version:3};
 const plan=T.derive(s,h.uid);assert.equal(plan.cells.length,1);assert(plan.cells[0].vine);assert.equal(plan.cells[0].attackers.length,2);assert.equal(R.forestDanger(s).size,1);
 const {c,depth}=canvas();T.drawGround(c,plan,{ox:0,oy:0,cell:30,width:s.width,height:s.height});T.drawContours(c,plan,{ox:0,oy:0,cell:30,width:s.width,height:s.height});assert.equal(depth(),0);
 m.x++;n.hp=0;assert.equal(T.derive(s,h.uid).cells.length,0);assert.equal(R.forestDanger(s).size,0);
});
