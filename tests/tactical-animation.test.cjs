'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../public/cultivation/tactical-rules.js');
const A=require('../public/cultivation/tactical-animation.js');
const now=2000000000000;
function battle(core='thunder',branch='lightning'){
  const s=R.create({id:'arena-animation',players:[{uid:'u1',name:'修士',atk:200,maxHp:2000,core,branch}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10,hp:1000});Object.assign(s.actors[1],{x:3,y:3,maxHp:2000,hp:2000});return s;
}
const timeline=(s,next)=>A.plan(s,next,'u1');
const apply=(s,type,p={})=>R.apply(s,'u1',{type,...p},now);
function endpoint(scene,uid,position){const sampled=A.sample(scene,1).find(a=>a.uid===uid);assert.ok(Math.abs(sampled.x-position.x)<1e-9);assert.ok(Math.abs(sampled.y-position.y)<1e-9);}

test('animation plans do not mutate snapshots and never replay initial, duplicate or stale states',()=>{
  const s=battle(),next=apply(s,'move',{x:2,y:3}),before=JSON.stringify([s,next]);
  const scenes=timeline(s,next);assert.equal(scenes.length,1);assert.equal(scenes[0].kind,'move');
  const middle=A.sample(scenes[0],.5).find(a=>a.uid==='u1');assert.ok(middle.x>1&&middle.x<2);endpoint(scenes[0],'u1',{x:2,y:3});
  assert.equal(JSON.stringify([s,next]),before);
  assert.deepEqual(A.plan(null,next,'u1'),[]);assert.deepEqual(timeline(next,next),[]);assert.deepEqual(timeline(next,s),[]);
  assert.deepEqual(timeline(s,{...next,id:'another-room'}),[]);assert.deepEqual(timeline(s,{...next,width:9}),[]);
  assert.deepEqual(timeline(next,{...next,newEnemies:[8]}),[],'revision-neutral introduction acknowledgements produce no combat replay');
});

test('all retired golden-core skills reject legacy commands without changing combat snapshots',()=>{
  let count=0;
  for(const [core,c] of Object.entries(R.CORES))for(const branch of c.branches){
    const s=battle(core,branch.id),before=JSON.stringify(s);
    assert.throws(()=>apply(s,'skill',{x:3,y:3}),/金丹技能已停用/,core+'.'+branch.id);
    assert.equal(JSON.stringify(s),before,'rejected legacy commands cannot mutate a battlefield');
    count++;
  }
  assert.equal(count,19);
});
test('two-cell attacks animate their whole ray even when empty and group simultaneous area damage',()=>{
  const s=battle();Object.assign(s.actors[1],{x:2,y:3});
  s.actors.push(R.actor({uid:'m2',name:'妖獸二',bot:true,team:'monster',maxHp:2000},{x:3,y:3}));
  const next=apply(s,'attack',{x:2,y:3}),scenes=timeline(s,next);
  assert.deepEqual(scenes.map(s=>s.kind),['cast','damage']);assert.equal(scenes[1].numbers.length,2);
  assert.deepEqual(scenes[0].cells,[{x:2,y:3},{x:3,y:3}]);
  const empty=timeline(s,apply(s,'attack',{x:1,y:2}));assert.deepEqual(empty.map(s=>s.kind),['cast']);
});

test('twenty monster types have visible attacks, dodges and movement styles in committed order',()=>{
  for(const profile of R.MONSTERS){
    let s=battle();s.width=11;s.height=11;Object.assign(s.actors[0],{x:5,y:5,hp:2000});
    const m=s.actors[1];m.species=profile.species;
    const spot=Array.from({length:121},(_,i)=>({x:i%11,y:Math.floor(i/11)})).find(p=>R.key(p)!==R.key(s.actors[0])&&R.monsterCells(s,{...m,...p},s.actors[0]).some(c=>R.key(c)===R.key(s.actors[0])));
    assert.ok(spot,profile.name);Object.assign(m,spot);R.prepareIntents(s);
    // Some ranged profiles reposition when too close, so select a legal warning.
    if(m.intent.kind!=='attack'){
      const alternative=Array.from({length:121},(_,i)=>({x:i%11,y:Math.floor(i/11)})).find(p=>R.dist(p,s.actors[0])>=(profile.move.minDistance||0)&&R.monsterCells(s,{...m,...p},s.actors[0]).some(c=>R.key(c)===R.key(s.actors[0])));
      Object.assign(m,alternative);R.prepareIntents(s);
    }
    const next=apply(s,'end'),scenes=timeline(s,next),attack=scenes.find(v=>v.kind==='cast'&&v.actor===m.uid);
    assert.ok(attack,profile.name);assert.deepEqual(attack.cells,m.intent.cells);
    assert.ok(scenes.some(v=>v.kind==='damage'||v.parallelImpact&&v.numbers.some(n=>n.uid==='u1')),profile.name);
    for(const scene of scenes)for(const a of A.sample(scene,.5))assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y),profile.name);
    Object.assign(m,{x:0,y:0,intent:{kind:'advance',cells:[]}});Object.assign(s.actors[0],{x:9,y:9});
    const advance=timeline(s,apply(s,'end')).find(v=>v.kind==='move'&&v.actor===m.uid);
    if(profile.move.steps){assert.ok(advance,profile.name);assert.equal(advance.style,profile.move.kind);}
    else assert.ok(timeline(s,apply(s,'end')).some(v=>v.kind==='guard'&&v.actor===m.uid));
  }
});

test('equipped manual pushes, throws and focus remain replayable without retired core skills',()=>{
  const manual=(id)=>{
    const s=R.create({id:'manual-animations',players:[{uid:'u1',name:'修士',atk:200,maxHp:2000,
      trainingAccessScore:68,manualSkills:[id]}],now});
    s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10,hp:1000});
    Object.assign(s.actors[1],{x:2,y:3,maxHp:2000,hp:2000});
    return s;
  };
  const fist=manual('rock-break'),pushed=apply(fist,'manual',{skillId:'rock-break',x:2,y:3});
  const cast=timeline(fist,pushed).find(x=>x.kind==='cast'&&x.skill==='rock-break');
  assert(cast&&cast.parallelImpact,'push impact is synchronized to the punch');
  assert(cast.moves.some(move=>move.uid==='monster-0'),'the pushed target follows its committed path');
  endpoint(cast,'monster-0',pushed.actors[1]);
  const throwBefore=manual('tiger-throw'),thrown=apply(throwBefore,'manual',{skillId:'tiger-throw',x:2,y:3});
  const throwCast=timeline(throwBefore,thrown).find(x=>x.kind==='cast'&&x.skill==='tiger-throw');
  assert(throwCast?.throwImpact,'the throw resolves at its committed impact beat');
  endpoint(throwCast,'monster-0',thrown.actors[1]);
  const before=manual('dragon-roar'),focused=apply(before,'manual',{skillId:'dragon-roar',x:1,y:3});
  const scenes=timeline(before,focused);
  assert(scenes.some(x=>x.kind==='cast'&&x.skill==='dragon-roar'));
  assert(scenes.some(x=>x.kind==='turn'),"focus ends the player's current turn");
});
test('manual lethal damage resolves before the victory scene and renders a completed attack',()=>{
  const s=R.create({id:'manual-victory',players:[{uid:'u1',name:'修士',atk:200,maxHp:2000,
    trainingAccessScore:68,manualSkills:['rock-fist']}],now});
  s.blocks=[];Object.assign(s.actors[0],{x:1,y:3,stamina:10});
  Object.assign(s.actors[1],{x:2,y:3,maxHp:2000,hp:1,intent:{kind:'wait',cells:[]}});
  const next=apply(s,'manual',{skillId:'rock-fist',x:2,y:3}),scenes=timeline(s,next);
  const cast=scenes.find(scene=>scene.kind==='cast'&&scene.skill==='rock-fist');
  assert(cast);
  assert.equal(cast.after.find(actor=>actor.uid==='monster-0').hp,0);
  assert.equal(scenes.at(-1).kind,'finish');
  assert.equal(scenes.at(-1).style,'victory');
  for(const progress of [0,.25,.75,1]){
    const sampled=A.sample(cast,progress);
    assert(sampled.every(actor=>Number.isFinite(actor.x)&&Number.isFinite(actor.y)));
  }
});
test('answers, guarding, end-turn, waiting and leaving all have bounded presentation beats',()=>{
  const s=battle();s.actors[0].stamina=2;
  const answered=R.answer(s,'u1',true,now),answer=timeline(s,answered)[0];assert.equal(answer.kind,'answer');assert.equal(answer.numbers[0].gain,4);
  const guard=apply(answered,'guard');assert.equal(timeline(answered,guard)[0].kind,'guard');
  const scenes=timeline(guard,apply(guard,'end'));assert.equal(scenes[0].kind,'turn');assert.equal(scenes.at(-1).kind,'turn');
  const left=timeline(s,R.forfeit(s,'u1',now));assert.deepEqual(left.map(s=>s.kind),['withdraw','finish']);
  for(const group of [scenes,left])assert.ok(group.reduce((sum,s)=>sum+s.duration,0)<=4200.001);
});

test('long battles keep event IDs unique and replay the latest multi-monster turn only once',()=>{
  let s=battle();s.actors[0].maxHp=s.actors[0].hp=10000;s.actors[1].intent={kind:'wait',cells:[]};
  for(let i=0;i<30;i++)s=apply(s,'end');
  const next=apply(s,'end');assert.equal(next.events.length,R.LIMITS.events);assert.equal(new Set(next.events.map(e=>e.id)).size,R.LIMITS.events);
  const scenes=timeline(s,next);assert.ok(scenes.length>=3);assert.ok(scenes.length<=5);assert.deepEqual(timeline(next,structuredClone(next)),[]);
  const legacy=structuredClone(s);legacy.events=[{id:'old:0',type:'move',actor:'u1',path:[{x:1,y:3},{x:2,y:3}],text:'舊版移動'}];legacy.revision=s.revision+1;
  assert.equal(timeline(s,legacy)[0].kind,'move','pre-animation move logs remain usable');
});

test('flying sword shares a fast, bounded path with its fading wake',()=>{
  const route=[{x:1,y:1},{x:2,y:1},{x:2,y:2},{x:3,y:2}];
  const scene={style:'flying-sword',actor:'hero',before:[{uid:'hero',flyingSword:route[0]}],path:route};
  const original=JSON.stringify(scene);
  assert.deepEqual(A.flyingSwordPose(scene,0).position,route[0]);
  assert.deepEqual(A.flyingSwordPose(scene,.86).position,route.at(-1));
  assert.equal(A.flyingSwordPose(scene,1).wake,0);
  for(let i=0;i<=100;i++){
    const pose=A.flyingSwordPose(scene,i/100);
    const {x,y}=pose.position;
    assert.ok((y===1&&x>=1&&x<=2)||(x===2&&y>=1&&y<=2)||(y===2&&x>=2&&x<=3));
    assert.ok(Number.isFinite(pose.angle));
    assert.deepEqual(pose.trail.at(-1),pose.position);
  }
  assert.equal(A.flyingSwordPose({...scene,before:[{uid:'hero'}]},.5),null);
  assert.equal(JSON.stringify(scene),original);
});

test('presentation clock adds real hit stops, faster release and a longer heavy finish without modifying the committed timeline',()=>{
  const scene={kind:'cast',skill:'sky-sever',actor:'u',duration:600,before:[{uid:'u'}],
    weaponTimeline:{durationMs:600,segments:[{impact:300,hits:[{uid:'e',damage:100}]}]}};
  const snapshot=JSON.stringify(scene),paced=A.paceScene(scene);
  assert.equal(JSON.stringify(scene),snapshot);assert.equal(paced.weaponTimeline,scene.weaponTimeline);
  assert.ok(paced.duration>=655);assert.ok(paced.pace.knots[1].ms>paced.pace.knots[2].ms-paced.pace.knots[1].ms);
  const hold=paced.pace.knots.findIndex((k,i)=>i>0&&k.p===paced.pace.knots[i-1].p);
  assert.ok(hold>0);const a=paced.pace.knots[hold-1],b=paced.pace.knots[hold];
  assert.equal(b.ms-a.ms,105);assert.ok(a.p>.5);assert.equal(A.playbackProgress(paced,a.ms+10),A.playbackProgress(paced,b.ms-10));
  assert.ok(A.pacedContact(paced,a.p)>0);assert.equal(A.playbackProgress(paced,0),0);assert.equal(A.playbackProgress(paced,paced.duration),1);
  let last=0;for(let t=0;t<=paced.duration;t+=5){const p=A.playbackProgress(paced,t);assert.ok(p>=last&&p<=1);last=p;}
});
test('light hits stay quick, misses never freeze and simultaneous targets share one hit stop',()=>{
  const light={kind:'cast',skill:'wind-slash',actor:'u',duration:280,before:[{uid:'u'}],
    weaponTimeline:{durationMs:280,segments:[{impact:140,hits:[{uid:'a',damage:2},{uid:'b',damage:3}]},{impact:140,hits:[{uid:'c',absorbed:1}]}]}};
  const p=A.paceScene(light),holds=s=>s.pace.knots.filter((k,i)=>i&&k.p===s.pace.knots[i-1].p);
  assert.equal(holds(p).length,1);assert.ok(p.duration<500);
  const miss=A.paceScene({...light,weaponTimeline:{durationMs:280,segments:[{impact:140,hits:[]}]}});
  assert.equal(holds(miss).length,0);
  const move={kind:'move',duration:200};assert.equal(A.paceScene(move),move);
  assert.equal(A.paceScene({...light,before:[{uid:'u',bot:true}]}).pace,undefined);
});
test('multihit stops remain chronological and queues have bounded total presentation duration',()=>{
  const scene={kind:'cast',skill:'sky-cloud',actor:'u',duration:500,before:[{uid:'u'}],impactStart:.25,
    strikeImpacts:[[{uid:'a',damage:10}],[{uid:'a',damage:10}]]};
  const paced=A.paceScene(scene);assert.equal(paced.pace.contactTimes.length,2);
  assert.equal(paced.pace.knots.filter((k,i)=>i&&k.p===paced.pace.knots[i-1].p).length,2);
  const queue=A.paceScenes(Array.from({length:12},()=>({...scene,weaponTimeline:{durationMs:500,segments:[{impact:125,hits:[{uid:'a',damage:10}]},{impact:285,hits:[{uid:'a',damage:10}]}]}})));
  assert.ok(queue.reduce((n,s)=>n+s.duration,0)<=4800.001);
  for(const s of queue)assert.ok(Math.abs(A.playbackProgress(s,s.duration)-1)<1e-9);
});

test('original slots other than deliberately paced four-step shove preserve their native clock',()=>{
  const manuals=require('../public/cultivation/manual-rules.js');
  for(const book of manuals.BOOKS.filter(b=>!b.release))for(const sk of book.skills){
    const scene={kind:'cast',skill:sk.id,actor:'u',duration:600,before:[{uid:'u'}],parallelImpact:true,impactStart:.4,numbers:[{uid:'e',damage:1}]};
    if(sk.id==='dragon-guard'){assert.equal(A.paceScenes([scene])[0].duration,680);continue;}
    const input=[scene];assert.equal(A.paceScenes(input),input,sk.id);
    assert.equal(A.playbackProgress(scene,300),.5);
  }
});


test('four-step shove preserves authored contacts and slows each committed beat, including V2 mirror copies',()=>{
 const scene={kind:'cast',skill:'dragon-guard',actor:'u',duration:460,before:[{uid:'u'}],impactStart:.15,numbers:[{uid:'e',damage:10}],parallelImpact:true};
 const queue=A.paceScenes(Array.from({length:4},()=>({...scene})));
 assert.equal(queue.reduce((n,s)=>n+s.duration,0),2720);
 for(const s of queue){assert.equal(A.playbackProgress(s,160),.15);assert.equal(A.playbackProgress(s,190),A.playbackProgress(s,255));assert.equal(A.playbackProgress(s,680),1);}
 const timeline={durationMs:600,segments:Array.from({length:4},(_,i)=>({start:i*150,impact:i*150+75,end:(i+1)*150,hits:[{uid:'e',damage:10}]})).flatMap(s=>[s,{...s,mirrorAvatar:true}])};
 const v2=A.paceScene({...scene,weaponTimeline:timeline});assert.equal(v2.duration,2720);
 assert.equal(v2.pace.contactTimes.length,4);
 for(let i=0;i<4;i++){assert.equal(A.playbackProgress(v2,i*680+160),(i*150+75)/600);assert.equal(A.playbackProgress(v2,i*680+195),A.playbackProgress(v2,i*680+250));}
 const miss=A.paceScene({...scene,numbers:[]});assert.equal(miss.pace.contactTimes.length,0);assert.equal(miss.pace.knots.filter((k,i)=>i&&k.p===miss.pace.knots[i-1].p).length,0);
});

test('realtime four-step chain shares the paced punch clock instead of rushing to the endpoint',()=>{
  const A=require('../public/cultivation/tactical-animation.js');
  const beats=Array.from({length:4},(_,i)=>A.chainPace({kind:'cast',style:'fist-chain',skill:'dragon-guard',actor:'hero',eventRevision:'1',duration:460,impactStart:.15,parallelImpact:true,numbers:[{uid:'beast',damage:10}],before:[{uid:'hero',x:i,y:0,hp:100,shield:0},{uid:'beast',x:i+1,y:0,hp:100-i*10,shield:0,bot:true}],after:[{uid:'hero',x:i+1,y:0,hp:100,shield:0},{uid:'beast',x:i+2,y:0,hp:90-i*10,shield:0,bot:true}],moves:[{uid:'hero',path:[{x:i,y:0},{x:i+1,y:0}],timing:'chain-advance'},{uid:'beast',path:[{x:i+1,y:0},{x:i+2,y:0}]}]})).map((s,i)=>({...s,started:1000+i*680}));
  const tracks=A.chainMotionTracks(beats);
  for(const [index,scene] of beats.entries())for(const ms of [0,160,260,500,679]){
    const t=scene.started+ms,p=A.playbackProgress(scene,ms),sample=A.sample(scene,p);
    for(const uid of ['hero','beast']){const pose=A.chainMotionPose(tracks.get(uid),uid,t);assert.ok(pose);assert.equal(pose.x,sample.find(a=>a.uid===uid).x);}
    if(index===0)assert.ok(A.chainMotionPose(tracks.get('hero'),'hero',t).x<=1);
  }
  assert.equal(A.chainMotionPose(tracks.get('hero'),'hero',3720),null);
});

test('shared realtime scheduling serializes conflicting movement but not independent beasts',()=>{
 const move=(actor,from,to)=>({kind:'move',style:'walk',actor,duration:300,moves:[{uid:actor,path:[{x:from,y:0},{x:to,y:0}]}],before:[{uid:actor,x:from,y:0,hp:100}],after:[{uid:actor,x:to,y:0,hp:100}],numbers:[]});
 const first=A.scheduleRealtimeScenes([], [move('hero',0,1)],1000);
 const second=A.scheduleRealtimeScenes(first.scenes,[move('hero',1,2),move('beast',4,5)],1100);
 assert.equal(second.batch[0].started,1300);assert.equal(second.batch[1].started,1100);
 assert.ok(A.motionTrackPose(second.scenes,'hero',1200).x<1);
 assert.equal(A.motionTrackPose(second.scenes,'hero',1300).x,1);
 assert.ok(A.motionTrackPose(second.scenes,'beast',1200).x>4);
 assert.equal(A.motionTrackPose(second.scenes,'hero',1600),null);
});
test('shared motion tracks hold origin until delayed authored animation begins',()=>{
 const s={kind:'move',style:'teleport',actor:'hero',started:1500,duration:300,moves:[{uid:'hero',path:[{x:1,y:0},{x:7,y:0}]}],before:[{uid:'hero',x:1,y:0,hp:100}],after:[{uid:'hero',x:7,y:0,hp:100}],numbers:[]};
 assert.equal(A.motionTrackPose([s],'hero',1000).x,1);
 const middle=A.motionTrackPose([s],'hero',1650);assert.equal(middle.x,7);assert.equal(middle.opacity,0);
});

test('lethal hits keep beasts on their authored movement until the final death fade',()=>{
 const beast={uid:'beast',bot:true,x:2,y:2,hp:100,shield:0},dead={...beast,x:4,hp:0};
 const s={kind:'cast',style:'fist-chain',actor:'hero',duration:680,started:1000,parallelImpact:true,impactStart:.15,before:[beast],after:[dead],moves:[{uid:'beast',path:[{x:2,y:2},{x:4,y:2}]}],numbers:[{uid:'beast',damage:100}]};
 assert.equal(A.actorTrackPose([s],'beast',1000).hp,100);
 const mid=A.actorTrackPose([s],'beast',1340);assert.ok(mid.hp>0&&mid.hp<100);assert.ok(mid.x>2&&mid.x<4);
 const near=A.actorTrackPose([s],'beast',1679);assert.ok(A.visibleActor(near));assert.ok(near.opacity>0&&near.opacity<1);assert.ok(near.x>3.9);
 assert.equal(A.actorTrackPose([s],'beast',1680),null);
 const hit={...s,moves:[],after:[{...beast,hp:0}]};assert.ok(A.visualUids(hit).includes('beast'));assert.equal(A.actorTrackPose([hit],'beast',1000).hp,100);
});
test('timeline lethal hit at impact remains visible with zero hp while effect finishes',()=>{
 const b={uid:'b',bot:true,x:2,y:2,hp:100,shield:0},after={...b,hp:0};
 const timeline={version:2,durationMs:600,segments:[{kind:'crash',start:0,impact:300,end:600,hits:[{uid:'b',damage:100}],moves:[]}]};
 const scene={kind:'cast',actor:'hero',skill:'gravity-crash',started:0,duration:600,weaponTimeline:timeline,before:[b],after:[after],moves:[],numbers:[]};
 const pose=A.actorTrackPose([scene],'b',450);assert.equal(pose.hp,0);assert.ok(pose.visualDying);assert.ok(A.visibleActor(pose));assert.equal(A.actorTrackPose([scene],'b',600),null);
});

test('incoming damage presentation is independent from the player movement and holds until the damage beat',()=>{
 const hero={uid:'hero',x:2,y:0,hp:100,maxHp:100,shield:0},hurt={...hero,hp:60};
 const hit={kind:'damage',actor:'beast',duration:400,started:1200,before:[hero],after:[hurt],moves:[],numbers:[{uid:'hero',damage:40}]};
 assert.equal(A.pendingHealth([hit],hurt,1100).hp,100);
 assert.equal(A.pendingHealth([hit],hurt,1400).hp,80);
 assert.equal(A.pendingHealth([hit],hurt,1600).hp,60);
 const next={...hurt,hp:30};
 const another={...hit,actor:'beast2',started:1400,before:[hurt],after:[next],numbers:[{uid:'hero',damage:30}]};
 assert.equal(A.pendingHealth([hit,another],next,1100).hp,100);
 assert.equal(A.pendingHealth([hit,another],next,1800).hp,30);
});
test('dying player is retained until lethal hit animation ends',()=>{
 const hero={uid:'hero',hp:100,shield:0,x:2,y:0},dead={...hero,hp:0};
 const hit={kind:'damage',actor:'beast',duration:400,before:[hero],after:[dead],moves:[],numbers:[{uid:'hero',damage:100}]};
 assert.ok(A.visibleActor(A.sample(hit,.95)[0]));
 assert.equal(!!A.visibleActor(A.sample(hit,1)[0]),false);
});
