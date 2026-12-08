'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../public/cultivation/bow-weapon-catalog.js');
const B=require('../public/cultivation/bow-weapon-rules.js');
const F=require('../public/cultivation/bow-weapon-effects.js');
const W=require('../public/cultivation/weapon-effects.js');
const point=(x,y)=>({x,y});
const view={ox:0,oy:0,cell:32,width:15,height:11};
const board={width:15,height:11,blocked:()=>false};
const origin=point(3,4),aim=point(7,4);
function canvas(){
 let depth=0,calls=0;
 const methods=['beginPath','moveTo','lineTo','closePath','arc','stroke','fill','fillRect'];
 const c={save(){depth++},restore(){depth--;assert.ok(depth>=0)},get depth(){return depth},get calls(){return calls}};
 for(const m of methods)c[m]=(...args)=>{assert.ok(args.every(Number.isFinite),m);calls++};
 return c;
}
for(const book of C.BOOKS)for(const sk of book.skills.filter(s=>s.kind!=='gravity-core'))test('bow painter '+sk.id,()=>{
 const at=sk.kind==='guard'?origin:sk.kind==='fan'?point(6,4):aim;
 const plan=B.selected(sk.kind==='crosswave'?{...board,waveCore:at}:board,origin,sk,at);
 assert.ok(plan);
 const timeline=W.normalize(B.timeline(plan,sk,origin,[]));
 assert.ok(timeline);
 if(sk.arrowSequence){
   assert.equal(timeline.durationMs,850);
   assert.deepEqual(timeline.segments.map(s=>s.impact),[230,390,550]);
   assert.equal(W.normalize({...timeline,durationMs:851}),null);
 }
 assert.equal(timeline.segments.length,sk.groupPull?2:sk.arrowSequence?3:sk.hits||1);
 assert.ok(F.profiles[sk.id]);
 const c=canvas();
 for(let i=0;i<20;i++)for(const above of [true,false])
   assert.ok(F.draw(c,{skill:sk.id,kind:'cast',weaponTimeline:timeline},i/20,view,above));
 assert.equal(c.depth,0);assert.ok(c.calls>0);
});
test('all eighteen skills have a distinct painter profile',()=>{
 assert.equal(new Set(Object.values(F.profiles).map(p=>p[0])).size,18);
});
test('shockwave timeline preserves one committed hit and shield absorption',()=>{
 const sk=C.BY_SKILL['bow-star-core'],plan=B.selected({...board,waveCore:aim},origin,sk,aim);
 const records=[{uid:'e',damage:160,absorbed:5,cell:point(8,4),beat:0}];
 const timeline=W.normalize(B.timeline(plan,sk,origin,records));
 assert.ok(timeline);assert.equal(timeline.segments.length,1);
 assert.equal(timeline.segments[0].hits[0].damage,160);
 assert.equal(timeline.segments[0].hits[0].absorbed,5);
 assert.equal(timeline.segments[0].moves.length,0);
 const actors=[{uid:'e',x:8,y:4,hp:1000,shield:5}];
 const before=W.sample(timeline,actors,[],0)[0],after=W.sample(timeline,actors,[],.99)[0];
 assert.equal(before.hp,1000);assert.equal(after.hp,840);assert.equal(after.x,8);assert.equal(after.shield,0);
});
test('persistent runes and moon marks draw without leaking Canvas state',()=>{
 const c=canvas(),actors=[{uid:'p',x:3,y:4,hp:100},{uid:'e',x:7,y:4,hp:100}];
 const zones=[{owner:'p',type:'guard',cells:[]},{owner:'p',type:'trap',cells:[aim]}];
 F.drawZones(c,{zones,marks:[{owner:'p',target:'e'}]},actors,view,100,true);
 assert.equal(c.depth,0);assert.ok(c.calls>0);
});
