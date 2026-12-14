'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const R=require('../public/cultivation/tactical-rules.js');
const A=require('../public/cultivation/tactical-animation.js');
const Manuals=require('../public/cultivation/manual-rules.js');
const Effects=require('../public/cultivation/tactical-skill-effects.js');
const now=2000000000000;
const rendererSource=fs.readFileSync(require.resolve('../public/cultivation/tactical-renderer.js'),'utf8')
  .replace(/^import .*;$/gm,'').replace(/^export /gm,'');
const TacticalRenderer=new Function('globalThis',rendererSource+'\nreturn TacticalRenderer;')({
  ...require('./helpers/presentations.cjs'),
  QATactical:R,QATacticalAnimation:A,QATacticalCamera:{},QATacticalSkillEffects:Effects,QAManuals:Manuals,
  QALaunchWeaponSkins:require('../public/cultivation/launch-weapon-skins.js')
});

function fixture(skill){
  const s=R.create({id:'arena-effects',mode:'pve',players:[{
    uid:'hero',name:'修士',atk:100,maxHp:10000,trainingAccessScore:68,manualSkills:[skill]
  }],now});
  s.width=12;s.height=9;s.blocks=[];
  Object.assign(s.actors[0],{x:4,y:4,stamina:10});
  Object.assign(s.actors[1],{x:7,y:4,hp:3000,maxHp:3000,intent:{kind:'wait',cells:[]}});
  s.actors.push(R.actor({uid:'spare',bot:true,team:'monster',maxHp:3000},{x:10,y:8}));
  return s;
}
function context(){
  const calls=[],stack=[];
  const target={calls};
  return new Proxy(target,{
    get(o,key){
      if(key in o)return o[key];
      if(key==='measureText')return text=>({width:String(text).length*8});
      if(key==='createLinearGradient'||key==='createRadialGradient')return (...args)=>{
        assert(args.every(Number.isFinite),key);calls.push([key,...args]);
        return {addColorStop(offset,color){assert(offset>=0&&offset<=1);calls.push(['colorStop',offset,color]);}};
      };
      return (...args)=>{
        assert(args.every(value=>typeof value!=='number'||Number.isFinite(value)),String(key));
        if(key==='save')stack.push(1);
        if(key==='restore')assert(stack.pop(),'canvas restore without save');
        calls.push([key,...args]);
      };
    },
    set(o,key,value){
      if(typeof value==='number')assert(Number.isFinite(value),String(key));
      o[key]=value;return true;
    }
  });
}
const aim={
  'wind-step':{x:6,y:4},'rock-quake':{x:6,y:4},'tiger-step':{x:6,y:4},
  'sky-cloud':{x:7,y:4},'sky-sever':{x:7,y:4},'dragon-roar':{x:4,y:4}
};

test('every manual slot resolves to an animated skill using the committed battle events',()=>{
  for(const book of Manuals.BOOKS.filter(b=>!b.release&&b.school!=='bow'))for(const skill of book.skills){
    const before=fixture(skill.id),target=aim[skill.id]||{x:5,y:4};
    const after=R.apply(before,'hero',{type:'manual',skillId:skill.id,...target},now);
    const scenes=A.plan(before,after,'hero');
    const cast=scenes.find(scene=>scene.kind==='cast'&&scene.skill===skill.id);
    assert.ok(cast,skill.id);
    assert.equal(Effects.moveFor(skill.id),skill.moveId);
    assert.deepEqual(cast.cells,R.skillCells(before,before.actors[0],skill,target),skill.id);
    const snapshot=JSON.stringify(cast),view={cell:48,ox:0,oy:0,width:12,height:9};
    const first=context(),later=context();
    for(const above of [false,true]){
      assert(Effects.draw(first,cast,.25,view,above),skill.id);
      assert(Effects.draw(later,cast,.65,view,above),skill.id);
    }
    assert.notDeepEqual(first.calls,later.calls,'animation phase '+skill.id);
    assert.equal(JSON.stringify(cast),snapshot,'read-only '+skill.id);
  }
  assert.equal(Effects.moveFor('unknown'),null);
  assert.equal(Effects.draw(context(),{skill:'unknown',kind:'cast'},.5,{cell:48,ox:0,oy:0,width:12,height:9},true),false);
});

test('flying sword animation follows the previous sword position and each chain cast marks its step',()=>{
  const s=fixture('flight-summon');
  const summoned=R.apply(s,'hero',{type:'manual',skillId:'flight-summon',x:5,y:4},now);
  const moved=R.apply(summoned,'hero',{type:'manual',skillId:'flight-summon',x:6,y:4},now);
  const scene=A.plan(summoned,moved,'hero').find(item=>item.kind==='cast');
  assert.deepEqual(scene.origin,{x:5,y:4});
  assert.deepEqual(scene.target,{x:6,y:4});
  const chain=fixture('dragon-guard');
  Object.assign(chain.actors[1],{x:5,y:4});
  const after=R.apply(chain,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const casts=A.plan(chain,after,'hero').filter(item=>item.kind==='cast'&&item.skill==='dragon-guard');
  assert.deepEqual(casts.map(item=>item.step),[1,2,3,4]);
  assert.deepEqual(casts.map(item=>item.origin.x),[4,5,6,7]);
});

test('dash effects follow committed movement without changing endpoints',()=>{
  for(const [skill,monsterX,target] of [
    ['wind-step',7,{x:6,y:4}],['rock-quake',7,{x:6,y:4}],
    ['tiger-step',7,{x:6,y:4}]
  ]){
    const before=fixture(skill);
    before.actors[1].x=monsterX;
    const after=R.apply(before,'hero',{type:'manual',skillId:skill,...target},now);
    const scenes=A.plan(before,after,'hero');
    const movements=scenes.filter(scene=>scene.kind==='move'&&scene.visualSkill===skill);
    assert(movements.length,skill);
    for(const scene of movements){
      const original=JSON.stringify(scene),c=context();
      assert(Effects.drawMotion(c,scene,.5,{cell:48,ox:0,oy:0,width:12,height:9}),skill);
      for(const motion of scene.moves){
        const actor=A.sample(scene,1).find(item=>item.uid===motion.uid);
        assert.equal(actor.x,motion.path.at(-1).x);
        assert.equal(actor.y,motion.path.at(-1).y);
      }
      assert.equal(JSON.stringify(scene),original);
    }
  }
});

test('throw damage resolves with the committed landing in one animation',()=>{
  const before=fixture('tiger-throw');before.actors[1].x=5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'tiger-throw',x:5,y:4},now);
  const scenes=A.plan(before,after,'hero'),cast=scenes.find(s=>s.kind==='cast');
  assert(cast.throwImpact);assert(cast.parallelImpact);
  assert(!scenes.some(s=>(s.kind==='move'&&s.style==='throw')||s.kind==='damage'));
  assert.deepEqual(cast.numbers,[{uid:before.actors[1].uid,damage:300,absorbed:0}]);
  for(const motion of cast.moves){
    assert.equal(motion.timing,'manual-throw');
    const targetAt=p=>A.sample(cast,p).find(a=>a.uid===motion.uid);
    assert(targetAt(.5).lift>0);assert.equal(targetAt(.5).hp,3000);
    const landed=targetAt(cast.impactStart);
    assert.equal(landed.x,motion.path.at(-1).x);assert.equal(landed.y,motion.path.at(-1).y);
    assert(landed.lift<1e-9);assert.equal(targetAt(1).hp,2700);
    assert(targetAt(.82).hp<3000);
  }
  assert(A.impactPulse(cast,.82)>0);
});

test('the battlefield renderer uses manual effects for new and saved cast events',()=>{
  const before=fixture('wind-slash'),after=R.apply(before,'hero',{type:'manual',skillId:'wind-slash',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(scene=>scene.kind==='cast');
  const c=context(),renderer=Object.create(TacticalRenderer.prototype);
  Object.assign(renderer,{ctx:c,cell:48,ox:0,oy:0,state:after});
  for(const above of [false,true])renderer.drawEffect(cast,.5,above);
  assert(c.calls.some(call=>call[0]==='arc'));
  const unknown={...cast,skill:'old-custom',style:'line'};
  renderer.drawEffect(unknown,.5,true);
  assert(c.calls.some(call=>call[0]==='stroke'));
});

test('knockback and damage begin at the attack impact, including every step of the chain',()=>{
  for(const skill of ['wind-thousand','rock-break','dragon-guard']){
    const before=fixture(skill);before.actors[1].x=skill==='wind-thousand'?7:5;
    const after=R.apply(before,'hero',{type:'manual',skillId:skill,x:5,y:4},now);
    const snapshot=JSON.stringify([before,after]);
    const scenes=A.plan(before,after,'hero'),casts=scenes.filter(s=>s.skill===skill&&s.kind==='cast');
    assert.equal(casts.length,skill==='dragon-guard'?4:1,skill);
    for(const cast of casts){
      assert.equal(cast.parallelImpact,true,skill);
      const start=cast.before.find(a=>a.uid==='monster-0');
      const early=A.sample(cast,cast.impactStart/2).find(a=>a.uid==='monster-0');
      const impact=A.sample(cast,.7).find(a=>a.uid==='monster-0');
      const end=A.sample(cast,1).find(a=>a.uid==='monster-0');
      assert.equal(early.x,start.x,skill);assert.equal(early.hp,start.hp,skill);
      assert(impact.x>start.x&&impact.hp<start.hp,skill);
      assert.equal(end.x,cast.after.find(a=>a.uid==='monster-0').x,skill);
      assert.equal(end.hp,cast.after.find(a=>a.uid==='monster-0').hp,skill);
      assert(cast.numbers.some(n=>n.uid==='monster-0'),skill);
    }
    assert(!scenes.some(s=>s.kind==='move'&&s.style==='push'),skill);
    assert.equal(JSON.stringify([before,after]),snapshot,skill);
  }
});

test('chain strikes, knockback and forward steps flow continuously in all four directions',()=>{
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const before=fixture('dragon-guard');before.width=before.height=15;
    Object.assign(before.actors[0],{x:7,y:7});Object.assign(before.actors[1],{x:7+dx,y:7+dy});
    Object.assign(before.actors[2],{x:13,y:13});
    const after=R.apply(before,'hero',{type:'manual',skillId:'dragon-guard',x:7+dx,y:7+dy},now);
    const scenes=A.plan(before,after,'hero');
    const strikes=scenes.filter(s=>s.kind==='cast'&&s.skill==='dragon-guard');
    assert.equal(strikes.length,4);assert.equal(scenes.length,4);
    assert(strikes.every(s=>s.parallelImpact&&s.moves.some(m=>m.uid==='hero'&&m.timing==='chain-advance')));
    assert(strikes.every(s=>s.impactStart<=.2));
    assert(scenes.reduce((sum,s)=>sum+s.duration,0)<2000);
    for(let i=0;i<strikes.length;i++){
      const scene=strikes[i],start=scene.before.find(a=>a.uid==='hero');let previous=-1;
      for(const p of [0,.1,.25,.45,.6,.8,.95,1]){
        const actors=A.sample(scene,p),hero=actors.find(a=>a.uid==='hero'),enemy=actors.find(a=>a.uid==='monster-0');
        const distance=(hero.x-start.x)*dx+(hero.y-start.y)*dy;
        assert(distance>previous,'the attacker keeps moving throughout each strike');previous=distance;
        assert((enemy.x-hero.x)*dx+(enemy.y-hero.y)*dy>0,'the attacker does not pass through the target');
      }
      const enemyStart=scene.before.find(a=>a.uid==='monster-0');let lastDisplacement=0;
      for(const p of [.2,.3,.5,.8,1]){
        const enemy=A.sample(scene,p).find(a=>a.uid==='monster-0');
        const distance=(enemy.x-enemyStart.x)*dx+(enemy.y-enemyStart.y)*dy;
        assert(distance>lastDisplacement,'the pushed target keeps flowing after impact');lastDisplacement=distance;
      }
      if(i<strikes.length-1){
        const end=A.sample(scene,1).find(a=>a.uid==='hero'),next=A.sample(strikes[i+1],0).find(a=>a.uid==='hero');
        assert(Math.abs(end.x-next.x)<1e-9&&Math.abs(end.y-next.y)<1e-9,'no pause or jump between steps');
      }
    }
  }
});

test('chain advance stays continuous on empty or defeating strikes but stops at obstacles',()=>{
  const empty=fixture('dragon-guard');Object.assign(empty.actors[1],{x:10,y:7});
  const emptyAfter=R.apply(empty,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const emptyScenes=A.plan(empty,emptyAfter,'hero');
  assert.equal(emptyScenes.length,4);
  assert(emptyScenes.every(s=>s.moves.some(m=>m.uid==='hero'&&m.timing==='chain-advance')));

  const lethal=fixture('dragon-guard');Object.assign(lethal.actors[1],{x:5,hp:30});
  const defeated=R.apply(lethal,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const first=A.plan(lethal,defeated,'hero')[0];
  assert(first.parallelImpact&&first.moves.some(m=>m.uid==='hero'&&m.timing==='chain-advance'));
  assert(A.sample(first,.2).find(a=>a.uid==='hero').x>4);
  assert.equal(A.sample(first,1).find(a=>a.uid==='monster-0').hp,0);

  const blocked=fixture('dragon-guard');blocked.actors[1].x=5;blocked.blocks=[{x:6,y:4}];
  const stopped=R.apply(blocked,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const stoppedScenes=A.plan(blocked,stopped,'hero');
  assert.equal(stopped.actors[0].x,4);
  assert(!stoppedScenes.some(s=>s.moves.some(m=>m.uid==='hero')));

  const later=fixture('dragon-guard');later.actors[1].x=5;later.blocks=[{x:8,y:4}];
  const interrupted=R.apply(later,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const laterCasts=A.plan(later,interrupted,'hero').filter(s=>s.kind==='cast');
  assert.equal(interrupted.actors[0].x,6);assert.equal(laterCasts.length,3);
  assert(laterCasts.slice(0,2).every(s=>s.moves.some(m=>m.timing==='chain-advance')));
  assert(!laterCasts[2].moves.some(m=>m.uid==='hero'));
});

test('the chain movement trail follows the advancing character',()=>{
  const before=fixture('dragon-guard');before.actors[1].x=5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const cast=A.plan(before,after,'hero')[0],advance=cast.moves.find(m=>m.timing==='chain-advance');
  const c=context(),p=.25,view={cell:48,ox:0,oy:0,width:12,height:9};
  assert(Effects.drawMotion(c,{...cast,kind:'move',style:'dash',visualSkill:cast.skill,moves:[advance]},p,view));
  const arc=c.calls.filter(call=>call[0]==='arc').at(-1);
  assert(Math.abs(arc[1]-(advance.path[0].x+.5+p)*view.cell)<1e-9);
});

test('chain impacts add a short heavy reaction without slowing movement or shaking on a miss',()=>{
  const before=fixture('dragon-guard');before.actors[1].x=5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const cast=A.plan(before,after,'hero')[0],target=A.sample(cast,.25).find(a=>a.uid==='monster-0');
  assert.equal(A.impactPulse(cast,.1),0);assert(A.impactPulse(cast,.25)>.7);assert.equal(A.impactPulse(cast,.5),0);
  assert(target.scaleX>1.1&&target.scaleY<.9&&target.flash>.6);
  assert(target.x>5,'the target is still moving during the impact');

  const empty=fixture('dragon-guard');Object.assign(empty.actors[1],{x:10,y:7});
  const emptyAfter=R.apply(empty,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const miss=A.plan(empty,emptyAfter,'hero')[0];assert.equal(A.impactPulse(miss,.25),0);
  const hitCanvas=context(),missCanvas=context(),view={cell:48,ox:0,oy:0,width:12,height:9};
  Effects.draw(hitCanvas,cast,.25,view,true);Effects.draw(missCanvas,miss,.25,view,true);
  assert(hitCanvas.calls.filter(c=>c[0]==='closePath').length>missCanvas.calls.filter(c=>c[0]==='closePath').length);

  const blocked=fixture('dragon-guard');blocked.actors[1].x=5;blocked.blocks=[{x:6,y:4}];
  const blockedAfter=R.apply(blocked,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const stopped=A.plan(blocked,blockedAfter,'hero')[0];
  assert(stopped.parallelImpact&&stopped.numbers.some(n=>n.uid==='monster-0'));
  assert(A.impactPulse(stopped,.25)>0);assert.equal(A.sample(stopped,1).find(a=>a.uid==='monster-0').x,5);
});

test('body techniques and selected sword techniques land with weight while lighter sword moves stay light',()=>{
  const cases=[
    ['rock-fist',5,{x:5,y:4}],['rock-quake',7,{x:6,y:4}],['rock-break',5,{x:5,y:4}],
    ['dragon-guard',5,{x:5,y:4}],['tiger-step',7,{x:6,y:4}],
    ['wind-thousand',7,{x:5,y:4}],['sky-sever',7,{x:7,y:4}]
  ];
  for(const [skill,enemyX,point] of cases){
    const before=fixture(skill);before.actors[1].x=enemyX;
    const after=R.apply(before,'hero',{type:'manual',skillId:skill,...point},now);
    const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
    assert(cast.parallelImpact,skill);assert(A.impactPulse(cast,cast.impactStart+.1)>.5,skill);
    const enemy=A.sample(cast,cast.impactStart+.1).find(a=>a.uid==='monster-0');
    assert(enemy.scaleX>1&&enemy.scaleY<1,skill);
  }
  const before=fixture('wind-slash');
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-slash',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  assert(cast.parallelImpact);assert.equal(A.impactPulse(cast,cast.impactStart+.1),0);
});

test('renderer carries elapsed time across chain strikes without waiting a frame',()=>{
  const before=fixture('dragon-guard');before.actors[1].x=5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'dragon-guard',x:5,y:4},now);
  const renderer=Object.create(TacticalRenderer.prototype);
  Object.assign(renderer,{queue:A.plan(before,after,'hero'),scene:null,activity(){}});
  assert.equal(renderer.advance(1000),0);
  assert(Math.abs(renderer.advance(1500)-40/460)<1e-9);assert.equal(renderer.scene.step,2);
  assert(Math.abs(renderer.advance(2500)-120/460)<1e-9);assert.equal(renderer.scene.step,4);
  assert.equal(renderer.advance(2840),0);assert.equal(renderer.isAnimating,false);
});

test('area knockback preserves collision order and never invents movement through a wall',()=>{
  const before=fixture('wind-thousand');before.actors[1].x=6;
  before.actors.push(R.actor({uid:'far',bot:true,team:'monster',maxHp:3000},{x:8,y:4}));
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-thousand',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  assert.deepEqual(cast.moves.map(m=>m.uid),['far','monster-0']);
  for(const progress of [.5,.7,.95,1]){
    const actors=A.sample(cast,progress),near=actors.find(a=>a.uid==='monster-0'),far=actors.find(a=>a.uid==='far');
    assert(near.x<far.x,'targets must not pass through one another');
  }
  for(const move of cast.moves){
    const ending=after.actors.find(a=>a.uid===move.uid);
    assert.deepEqual(move.path.at(-1),{x:ending.x,y:ending.y});
  }
  const blocked=fixture('rock-break');blocked.actors[1].x=5;blocked.blocks=[{x:6,y:4}];
  const blockedAfter=R.apply(blocked,'hero',{type:'manual',skillId:'rock-break',x:5,y:4},now);
  assert.equal(blockedAfter.actors[1].x,5);
  assert(!A.plan(blocked,blockedAfter,'hero').some(s=>s.moves.some(m=>m.uid==='monster-0')));
});

test('reflected damage and a monster push retain their committed outcomes',()=>{
  const before=fixture('rock-break');before.actors[1].x=5;before.actors[1].counter=.5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'rock-break',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  assert(cast.parallelImpact);assert(cast.numbers.some(n=>n.uid==='hero'));
  assert.deepEqual(cast.reflections,[{actor:'monster-0',target:'hero'}]);
  assert.equal(A.sample(cast,1).find(a=>a.uid==='hero').hp,after.actors[0].hp);

  const fight=fixture('rock-fist');Object.assign(fight.actors[0],{x:5,y:4});
  Object.assign(fight.actors[1],{x:3,y:4,species:16,atk:100});
  fight.actors[2].intent={kind:'wait',cells:[]};R.prepareIntents(fight);
  const ended=R.apply(fight,'hero',{type:'end'},now);
  const monsterCast=A.plan(fight,ended,'hero').find(s=>s.kind==='cast'&&s.actor==='monster-0');
  assert(monsterCast.parallelImpact);assert(monsterCast.moves.some(m=>m.uid==='hero'));
  const endHero=A.sample(monsterCast,1).find(a=>a.uid==='hero');
  assert.equal(endHero.x,ended.actors[0].x);assert.equal(endHero.hp,ended.actors[0].hp);
});

test('the player stays in a fixed pose and moves only along committed paths',()=>{
  const before=fixture('rock-break');before.actors[1].x=5;before.actors[1].counter=.5;
  const after=R.apply(before,'hero',{type:'manual',skillId:'rock-break',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  for(const progress of [.25,.5,.75]){
    const player=A.sample(cast,progress).find(a=>a.uid==='hero');
    assert.deepEqual([player.x,player.y,player.scaleX,player.scaleY,player.lift],[4,4,1,1,0]);
  }

  const moved=R.apply(before,'hero',{type:'move',x:4,y:5},now);
  const walk=A.plan(before,moved,'hero').find(s=>s.kind==='move');
  const player=A.sample(walk,.5).find(a=>a.uid==='hero');
  assert(player.y>4&&player.y<5);
  assert.deepEqual([player.x,player.scaleX,player.scaleY,player.lift],[4,1,1,0]);
});

test('a three-cell cleave shows two full-width sweeps and resolves damage separately',()=>{
  const before=fixture('wind-step');
  Object.assign(before.actors[2],{x:7,y:3});
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-step',x:6,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  assert.deepEqual(after.events.filter(e=>e.type==='damage').map(e=>e.animation.strike),[0,0,1,1]);
  assert.deepEqual(cast.strikeImpacts.map(beat=>beat.map(n=>n.damage)),[[120,120],[120,120]]);
  const hp=p=>A.sample(cast,p).find(a=>a.uid==='monster-0').hp;
  assert.equal(hp(.2),3000);
  assert.equal(hp(.51),2880);
  assert.equal(hp(.93),2760);
  for(let strike=0;strike<2;strike++){
    const c=context();
    Effects.draw(c,cast,A.strikeTime(cast,strike),{cell:48,ox:0,oy:0,width:12,height:9},true);
    assert.equal(c.calls.filter(([name])=>name==='fill').length,1);
    assert(c.calls.some(([name,x,y])=>name==='moveTo'&&x===0&&y===-72));
    assert(c.calls.some(([name,,,x,y])=>name==='quadraticCurveTo'&&x===0&&y===72));
  }
});

test('crossed sword cuts sweep in sequence and leave trails that fade together',()=>{
  const before=fixture('sky-cloud');
  const after=R.apply(before,'hero',{type:'manual',skillId:'sky-cloud',x:7,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  assert.deepEqual(cast.cuts.map(line=>[line[0],line[2],line.at(-1)]),[
    [{x:5,y:2},{x:7,y:4},{x:9,y:6}],
    [{x:5,y:6},{x:7,y:4},{x:9,y:2}]
  ]);
  assert.deepEqual(cast.strikeImpacts.map(beat=>beat.map(n=>n.damage)),[[200],[200]]);
  const starts=p=>{
    const c=context(),lines=[];
    c.stroke=()=>{
      if(c.strokeStyle==='#effff4'&&c.lineWidth===48*.068)lines.push(c.calls.at(-2).join(','));
    };
    Effects.draw(c,cast,p,{cell:48,ox:0,oy:0,width:12,height:9},true);
    return lines;
  };
  assert.deepEqual(starts(A.strikeTime(cast,0)),['moveTo,264,120']);
  assert.deepEqual(starts(.41),[]);
  assert.deepEqual(starts(A.strikeTime(cast,1)),['moveTo,264,312']);
  for(let frame=0;frame<=100;frame++)assert(starts(frame/100).length<=1);
  const trails=p=>{
    const c=context(),lines=[];
    c.stroke=()=>{
      if(c.strokeStyle==='#effff4')lines.push({start:c.calls.at(-2),end:c.calls.at(-1),alpha:c.globalAlpha});
    };
    Effects.draw(c,cast,p,{cell:48,ox:0,oy:0,width:12,height:9},false);
    return lines;
  };
  assert.deepEqual(trails(.1),[]);
  const first=trails(.41),both=trails(.74);
  assert.deepEqual(first,[{start:['moveTo',264,120],end:['lineTo',456,312],alpha:.74}]);
  assert.deepEqual(both,[first[0],{start:['moveTo',264,312],end:['lineTo',456,120],alpha:.74}]);
  const fading=trails(.88);
  assert.equal(fading.length,2);
  assert(fading[0].alpha>0&&fading[0].alpha<both[0].alpha);
  assert.deepEqual(fading,both.map(line=>({...line,alpha:fading[0].alpha})));
  assert.deepEqual(trails(1),[]);
  assert(cast.duration<=500);
});

test('crossed sword cuts kick at each actual hit, with a stronger second strike',()=>{
  const before=fixture('sky-cloud');
  Object.assign(before.actors[1],{x:6,y:3});
  Object.assign(before.actors[2],{x:6,y:5});
  const aim={type:'manual',skillId:'sky-cloud',x:7,y:4};
  const after=R.apply(before,'hero',aim,now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  const first=A.strikeTime(cast,0)+.025,second=A.strikeTime(cast,1)+.025;
  assert(A.impactPulse(cast,first)>.5);
  assert(A.impactPulse(cast,second)>A.impactPulse(cast,first));
  assert.equal(A.impactPulse(cast,.49),0);
  const [firstTarget,unhit]=A.sample(cast,first).slice(1);
  const [settled,secondTarget]=A.sample(cast,second).slice(1);
  assert(firstTarget.sway>0&&firstTarget.flash>0);
  assert(unhit.flash<1e-9);assert(settled.flash<1e-9);
  assert(secondTarget.sway<0&&secondTarget.scaleX>firstTarget.scaleX);
  assert.deepEqual([secondTarget.x,secondTarget.y],[6,5]);
  const c=context();
  Effects.draw(c,cast,second,{cell:48,ox:0,oy:0,width:12,height:9},true);
  assert(c.calls.some(([name,x,y])=>name==='arc'&&x===312&&y===264),'flash appears on the struck tile');
  Object.assign(before.actors[1],{x:10,y:7});
  Object.assign(before.actors[2],{x:10,y:8});
  const miss=A.plan(before,R.apply(before,'hero',aim,now),'hero').find(s=>s.kind==='cast');
  assert.equal(A.impactPulse(miss,first),0);assert.equal(A.impactPulse(miss,second),0);
});

test('far break keeps its beam with the enlarged sword silhouette, then fades both together',()=>{
  const before=fixture('wind-thousand');
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-thousand',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  const drawAt=p=>{
    const c=context(),fills=[];
    c.fill=()=>{if(c.fillStyle==='#8bddff')fills.push(c.globalAlpha);};
    Effects.draw(c,cast,p,{cell:48,ox:0,oy:0,width:12,height:9},true);
    return {fills,calls:c.calls};
  };
  const peak=drawAt(.46),hold=drawAt(.715),fading=drawAt(.9),late=drawAt(.98);
  const hasBeam=frame=>frame.calls.some(([name,x,y])=>name==='moveTo'&&x===216&&y===216);
  assert(hasBeam(peak));assert(hasBeam(hold));assert(hasBeam(fading));
  assert(hold.calls.some(([name,x])=>name==='moveTo'&&x<-2*48));
  assert.deepEqual(hold.fills,peak.fills);
  assert(fading.fills[0]>0&&fading.fills[0]<hold.fills[0]);
  assert(late.fills[0]>0&&late.fills[0]<fading.fills[0]);
  assert.deepEqual(drawAt(1).fills,[]);assert(!hasBeam(drawAt(1)));
});

test('eight sword points light up before converging together',()=>{
  const before=fixture('sky-sever');
  const after=R.apply(before,'hero',{type:'manual',skillId:'sky-sever',x:7,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
  const drawAt=p=>{
    const c=context();
    Effects.draw(c,cast,p,{cell:48,ox:0,oy:0,width:12,height:9},true);
    return c.calls;
  };
  const ready=drawAt(.22),inbound=drawAt(.4);
  assert.equal(new Set(ready.filter(([name])=>name==='arc').map(([,x,y])=>x+','+y)).size,8);
  assert(!ready.some(([name])=>name==='lineTo'));
  assert.equal(new Set(inbound.filter(([name])=>name==='lineTo').map(String)).size,8);
  assert(drawAt(.47).some(([name,x,y])=>name==='arc'&&x===360&&y===216));
  assert(!drawAt(.8).some(([name])=>name==='lineTo'||name==='arc'));
});

test('damage numbers appear at impact on top of the manual animation',()=>{
  for(const skill of ['rock-break','tiger-throw']){
    const before=fixture(skill);before.actors[1].x=5;
    const after=R.apply(before,'hero',{type:'manual',skillId:skill,x:5,y:4},now);
    const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast');
    const early=context(),later=context(),renderer=Object.create(TacticalRenderer.prototype);
    Object.assign(renderer,{ctx:early,cell:48,ox:0,oy:0,state:after});renderer.drawEffect(cast,cast.impactStart-.05,true);
    const contact=cast.impactStart+.1;
    renderer.ctx=later;renderer.drawEffect(cast,contact,false);renderer.drawEffect(cast,contact,true);
    assert(!early.calls.some(call=>call[0]==='fillText'));
    const number=later.calls.find(call=>call[0]==='fillText'&&call[1].startsWith('−'));
    assert(number,skill);
    if(skill==='tiger-throw')assert.deepEqual(number.slice(0,3),['fillText','−300',168]);
  }
});


test('far-line break retains its beam through 90 percent and fades cleanly',()=>{
  const view={cell:48,ox:0,oy:0,width:12,height:9};
  for(const id of ['wind-thousand','flight-break']){
    const before=fixture(id);
    const after=R.apply(before,'hero',{type:'manual',skillId:id,x:5,y:4},now);
    const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast'&&s.skill===id);
    assert(cast,id);
    assert.equal(A.strikeTime(cast,0),.45,id+' keeps its hit timing');
    const strokesAt=p=>{
      const c=context(),result=[];
      c.stroke=()=>{if(['#9df8dc','#effff4','#8bddff','#c8f4ff'].includes(c.strokeStyle)&&c.globalAlpha>.01)result.push(c.strokeStyle);};
      assert.equal(Effects.draw(c,cast,p,view,true),true);
      return result;
    };
    assert(strokesAt(.9).length>0,id+' beam should remain at 90 percent');
    assert(strokesAt(.98).length>0,id+' should fade smoothly near the end');
    assert.equal(strokesAt(1).length,0,id+' must disappear completely');
    assert(after.events.some(e=>e.type==='damage'),id+' should still deal damage');
  }
});

test('original golden fist polygon is retained on V1 and V2 mirror body',()=>{
  const view={cell:48,ox:0,oy:0,width:12,height:9},before=[{uid:'hero',x:4,y:4},{uid:'e',x:5,y:4}];
  const base={kind:'cast',skill:'rock-fist',actor:'hero',origin:{x:4,y:4},target:{x:5,y:4},cells:[{x:5,y:4},{x:6,y:4}],before,numbers:[{uid:'e',damage:130}],parallelImpact:true,impactStart:.46,moves:[]};
  const normal=context();Effects.draw(normal,base,.46,view,true);
  const outline=c=>c.calls.some(([name,x,y])=>name==='moveTo'&&Math.abs(x+48*.25*.95)<1e-9&&Math.abs(y+48*.20*.95)<1e-9);
  assert.ok(outline(normal));
  const W=require('../public/cultivation/weapon-effects.js');
  const timeline=W.normalize({version:2,durationMs:350,segments:[
    {kind:'ray',tone:'ice',mirror:true,start:0,impact:175,end:350,origin:base.origin,target:base.cells[1],cells:base.cells,hits:[{uid:'e',damage:130,cell:{x:5,y:4}}]},
    {kind:'ray',tone:'violet',mirror:true,mirrorAvatar:true,start:0,impact:175,end:350,origin:{x:7,y:4},target:{x:5,y:4},cells:[{x:6,y:4},{x:5,y:4}],hits:[]}
  ]});
  const scene={...base,weaponTimeline:timeline},snapshot=JSON.stringify(scene),mixed=context();
  assert(Effects.draw(mixed,scene,.5,view,true));assert(outline(mixed));
  assert.equal(JSON.stringify(scene),snapshot);
  assert.equal(W.numberFrames(timeline,.5).reduce((sum,h)=>sum+h.damage,0),130);
});
test('original weapon dispatch recognizes all slots without replacing new weapons',()=>{
  for(const b of Manuals.BOOKS)for(const sk of b.skills)assert.equal(Effects.isLegacySkill(sk.id),!b.release&&b.school!=='bow',sk.id);
});

test('exclusive preview draws the actual cast without aborting the battlefield frame',()=>{
  const before=fixture('wind-slash');
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-slash',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(scene=>scene.kind==='cast');
  assert.ok(cast.cells.length);
  const paint=slot=>{
    const c=context(),renderer=Object.create(TacticalRenderer.prototype);
    Object.assign(renderer,{ctx:c,cell:48,ox:0,oy:0,state:after,uid:'hero',practiceSkin:slot,reducedMotion:{matches:false}});
    for(const above of [false,true])renderer.drawEffect(cast,.5,above);
    return c.calls;
  };
  const original=paint(null);
  assert.deepEqual(paint('totem'),original,'unrelated skin cannot change this weapon');
  assert.deepEqual(paint('bow'),original,'unrelated skin cannot change this weapon');
  const themed=paint('sword');assert.notDeepEqual(themed,original,'exclusive skin replaces the original painter');
  assert(themed.some(a=>a[0]==='createLinearGradient'),'replacement painter actually ran');
});

test('all nine Qingyun painters replace the attack, preserve geometry and balance canvas state',()=>{
  const base={kind:'cast',actor:'hero',origin:{x:2,y:3},target:{x:6,y:3},before:[],cells:[{x:4,y:3},{x:5,y:3},{x:6,y:3}],
    weaponTimeline:{durationMs:600,segments:[{start:0,impact:320,end:600,origin:{x:2,y:3},target:{x:6,y:3},cells:[{x:4,y:3},{x:5,y:3},{x:6,y:3}],rays:[{cells:[{x:2,y:3},{x:4,y:3},{x:6,y:3}]}],moves:[],hits:[{cell:{x:6,y:3}}]}]}};
  const groups={sword:['wind-slash','wind-step','wind-thousand'],totem:['rock-fist','rock-quake','rock-break'],bow:['bow-star-pull','bow-star-side','bow-star-core']};
  const results=[];
  for(const [kind,ids] of Object.entries(groups))for(const skill of ids){
    const scene={...base,skill},before=JSON.stringify(scene),c=context(),renderer=Object.create(TacticalRenderer.prototype);
    Object.assign(renderer,{ctx:c,reducedMotion:{matches:false}});
    const view={cell:48,ox:0,oy:0,width:12,height:9};
    for(const p of [0,.1,.3,.53,.55,.7,.95,1])for(const above of [false,true])assert.equal(renderer.drawQingyunTheme(scene,p,above,kind,view),true);
    assert(c.calls.some(a=>a[0]==='fill'||a[0]==='stroke'),skill);
    assert.equal(c.calls.filter(a=>a[0]==='save').length,c.calls.filter(a=>a[0]==='restore').length,skill);
    assert(c.calls.length<10000,skill);
    assert.equal(c.calls.filter(a=>a[0]==='fillRect').length,0,'no per-tile decorations');
    results.push(JSON.stringify(c.calls));
    const low=context();renderer.ctx=low;renderer.reducedMotion.matches=true;
    for(const p of [.1,.3,.55,.7,.95])for(const above of [false,true])renderer.drawQingyunTheme(scene,p,above,kind,view);
    const high=context();renderer.ctx=high;renderer.reducedMotion.matches=false;
    for(const p of [.1,.3,.55,.7,.95])for(const above of [false,true])renderer.drawQingyunTheme(scene,p,above,kind,view);
    assert(low.calls.length<=high.calls.length,skill+' reduced motion');
    assert.equal(JSON.stringify(scene),before,'visuals never mutate combat data');
    assert.equal(renderer.drawQingyunTheme({...scene,skill:'flight-slash'},.5,true,kind,view),false,'unrelated weapon stays original');
  }
  assert.equal(new Set(results).size,9,'nine distinct painters');
});

test('Qingyun comet nucleus has its own idle appearance and only applies to its source weapon',()=>{
  const renderer=Object.create(TacticalRenderer.prototype);
  Object.assign(renderer,{uid:'hero',practiceSkin:'bow'});
  const bow={type:'core',ownerUid:'hero',sourceSkillId:'bow-star-side'};
  assert.equal(renderer.isQingyunCore(bow),true);
  assert.equal(renderer.isQingyunCore({...bow,ownerUid:'enemy'}),false);
  assert.equal(renderer.isQingyunCore({type:'core',ownerUid:'hero'}),false,'gravity totem retains its own core');
  renderer.practiceSkin=null;assert.equal(renderer.isQingyunCore(bow),false);
  renderer.practiceSkin='sword';assert.equal(renderer.isQingyunCore(bow),false);
  renderer.practiceSkin='bow';
  const first=context(),later=context(),low=context();
  renderer.drawQingyunCore(first,{x:100,y:100},48,0);
  renderer.drawQingyunCore(later,{x:100,y:100},48,2);
  renderer.drawQingyunCore(low,{x:100,y:100},48,2,{reduced:true});
  assert.notDeepEqual(first.calls,later.calls);
  assert(low.calls.length<later.calls.length);
  for(const c of [first,later,low])assert.equal(c.calls.filter(a=>a[0]==='save').length,c.calls.filter(a=>a[0]==='restore').length);
  const W=require('../public/cultivation/weapon-effects.js');
  const state={version:1,objects:[{...bow,active:true,position:{x:2,y:3},remainingTriggers:5}]};
  const view={cell:48,ox:0,oy:0,width:12,height:9},original=context(),exclusive=context();
  W.drawObjects(original,state,[],view,1000);
  W.drawObjects(exclusive,state,[],view,1000,{drawCore:(o,a)=>{
    if(!renderer.isQingyunCore(o))return false;
    renderer.drawQingyunCore(exclusive,a,48,2);return true;
  }});
  assert(exclusive.calls.some(a=>a[0]==='createRadialGradient'));
  assert.notDeepEqual(original.calls,exclusive.calls);
});

test('founder sword uses three distinct continuous animations and impact-timed persistent scars',()=>{
  const W=require('../public/cultivation/weapon-effects.js'),view={cell:48,ox:0,oy:0,width:12,height:9};
  const results=[];
  for(const [skill,impactStart,duration,len,scar] of [['qingyun-cut-cloud',.40,620,3,700],['qingyun-return-wind',.42,760,3,1000],['qingyun-open-sky',.48,1250,5,4000]]){
    const scene={kind:'cast',actor:'hero',skill,origin:{x:2,y:4},cells:Array.from({length:len},(_,i)=>({x:i+3,y:4})),before:[{uid:'enemy',x:4,y:4}],numbers:[{uid:'enemy',damage:100}],moves:[{uid:'hero',path:[{x:2,y:4},{x:1,y:4}]}],impactStart,duration};
    const snapshot=JSON.stringify(scene),calls=[];
    for(const reducedMotion of [false,true]){
      const c=context();
      for(const p of [0,.1,.2,.35,impactStart,.55,.7,.95,1])for(const above of [false,true])assert.equal(Effects.draw(c,{...scene,reducedMotion},p,view,above),true);
      assert.equal(c.calls.filter(x=>x[0]==='save').length,c.calls.filter(x=>x[0]==='restore').length);
      assert(c.calls.some(x=>x[0]==='createLinearGradient'));
      assert(!c.calls.some(x=>x[0]==='fillRect'),'no per-cell decorations');
      calls.push(c.calls);
    }
    assert(calls[1].length<calls[0].length);results.push(JSON.stringify(calls[0]));
    assert.equal(JSON.stringify(scene),snapshot);
    const ms=W.timeImpactMs(scene);assert.equal(ms,duration*impactStart);
    assert.equal(W.TIME_SCAR_MS[skill],scar);
    assert.equal(W.timeResidue(scene,ms-1),null);
    const c=context();assert.equal(W.drawTimeScars(c,W.timeResidue(scene,ms+100),view),true);
    assert.equal(c.calls.filter(x=>x[0]==='save').length,c.calls.filter(x=>x[0]==='restore').length);
    assert.equal(W.timeResidue(scene,ms+scar),null);
  }
  assert.equal(new Set(results).size,3);
});

test('founder retreat plays simultaneously with its attack for all four directions, with or without a hit',()=>{
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])for(const hit of [true,false])for(const blocked of [true,false]){
    const origin={x:5,y:4},target={x:5+dx,y:4+dy},landing={x:5-dx,y:4-dy};
    const actors=[{uid:'hero',...origin,hp:1000,shield:0},{uid:'enemy',...target,hp:1000,shield:0}];
    const before={id:'founder',revision:1,width:12,height:9,status:'active',actors,events:[]};
    const events=[{id:'1:0',type:'cast',actor:'hero',skill:'qingyun-return-wind',animation:{kind:'cast',style:'line',origin,target,cells:[target]}}];
    if(hit)events.push({id:'1:1',type:'damage',actor:'hero',skill:'qingyun-return-wind',animation:{kind:'damage',numbers:[{uid:'enemy',damage:100}],changes:[{uid:'enemy',hp:900,shield:0}]}});
    if(!blocked)events.push({id:'1:2',type:'displace',actor:'hero',path:[origin,landing],animation:{kind:'move',style:'dash'}});
    const after={...before,revision:2,events,actors:[{...actors[0],...(blocked?origin:landing)},{...actors[1],hp:hit?900:1000}]};
    const snapshot=JSON.stringify([before,after]),scenes=A.plan(before,after,'hero');
    assert.equal(scenes.length,1,'no standalone retreat after cast');
    const cast=scenes[0];assert.equal(cast.skill,'qingyun-return-wind');
    assert.equal(cast.moves.some(m=>m.timing==='founder-retreat'),!blocked);
    const actorAt=p=>A.sample(cast,p).find(a=>a.uid==='hero');
    const distance=p=>0+(actorAt(p).x-origin.x)*-dx+(actorAt(p).y-origin.y)*-dy;
    assert.equal(distance(0),0);
    if(!blocked){assert(distance(.30)>0);assert(distance(.42)>distance(.30));assert(distance(.42)<1);assert.equal(distance(.7),1);}
    else assert.equal(distance(.42),0);
    assert.equal(actorAt(1).x,(blocked?origin:landing).x);assert.equal(actorAt(1).y,(blocked?origin:landing).y);
    if(hit){assert.equal(A.sample(cast,.30).find(a=>a.uid==='enemy').hp,1000);assert.equal(A.sample(cast,1).find(a=>a.uid==='enemy').hp,900);}
    const c=context(),view={cell:48,ox:0,oy:0,width:12,height:9};
    for(const p of [.1,.3,.42,.6,.9])for(const above of [false,true])assert(Effects.draw(c,cast,p,view,above));
    assert.equal(c.calls.filter(a=>a[0]==='save').length,c.calls.filter(a=>a[0]==='restore').length);
    assert.equal(JSON.stringify([before,after]),snapshot);
  }
});

test('founder sword pressure and afterglow extend beyond the damage lane without changing the cast',()=>{
  const W=require('../public/cultivation/weapon-effects.js'),view={cell:48,ox:0,oy:0,width:12,height:9};
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])for(const skill of ['qingyun-cut-cloud','qingyun-return-wind','qingyun-open-sky']){
    const origin={x:5,y:4},cells=Array.from({length:3},(_,i)=>({x:origin.x+dx*(i+1),y:origin.y+dy*(i+1)}));
    const scene={kind:'cast',skill,actor:'hero',origin,cells,before:[],numbers:[],moves:[],impactStart:.42,duration:760};
    const snapshot=JSON.stringify(scene),c=context();
    for(const above of [false,true])assert(Effects.draw(c,scene,.55,view,above));
    const bounds=c.calls.filter(a=>a[0]==='rect');
    assert(bounds.length>0);assert(bounds.every(a=>a[1]===0&&a[2]===0&&a[3]===576&&a[4]===432),'board clipping only');
    const side=([x,y])=>Math.abs((x-(origin.x+.5)*48)*dy-(y-(origin.y+.5)*48)*dx);
    assert(c.calls.some(a=>a[0]==='quadraticCurveTo'&&side(a.slice(1,3))>48),'broad pressure crosses damage lane');
    const scar=context();assert(W.drawTimeScars(scar,W.timeResidue(scene,400),view));
    assert(scar.calls.filter(a=>a[0]==='rect').every(a=>a[3]===576&&a[4]===432));
    assert.equal(JSON.stringify(scene),snapshot);
    assert.equal(c.calls.filter(a=>a[0]==='save').length,c.calls.filter(a=>a[0]==='restore').length);
  }
});

test('Qingyun far-line break holds the blade and follows the committed victim push',()=>{
  const before=fixture('wind-thousand');
  const after=R.apply(before,'hero',{type:'manual',skillId:'wind-thousand',x:5,y:4},now);
  const cast=A.plan(before,after,'hero').find(s=>s.kind==='cast'&&s.skill==='wind-thousand');
  assert(cast);assert.equal(A.strikeTime(cast,0),.45);
  const hit=cast.numbers.find(n=>n.uid!=='hero'&&n.damage>0);
  const route=cast.moves.find(m=>m.uid===hit.uid).path;
  assert(route.length>1);
  const view={cell:48,ox:0,oy:0,width:12,height:9},snapshot=JSON.stringify(cast);
  const paint=p=>{
    const c=context(),renderer=Object.create(TacticalRenderer.prototype);
    Object.assign(renderer,{ctx:c,reducedMotion:{matches:false}});
    assert(renderer.drawQingyunTheme(cast,p,true,'sword',view));
    return c.calls;
  };
  const flashCenters=p=>paint(p).filter(a=>a[0]==='createRadialGradient').map(a=>a.slice(1,3));
  assert.deepEqual(flashCenters(.40),[],'no victim flash before contact');
  assert(flashCenters(.45).some(([x,y])=>x===(route[0].x+.5)*48&&y===(route[0].y+.5)*48));
  assert(flashCenters(.56).some(([x])=>x>(route[0].x+.5)*48),'flash follows the pushed victim');
  assert(paint(.90).some(a=>a[0]==='stroke'),'afterglow is held');
  assert(paint(.98).some(a=>a[0]==='fill'),'greatsword fades near the end');
  assert(!paint(1).some(a=>a[0]==='stroke'||a[0]==='fill'),'no residual after completion');
  assert.equal(JSON.stringify(cast),snapshot);
});
