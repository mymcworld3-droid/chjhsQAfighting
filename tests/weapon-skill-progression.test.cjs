'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js');
const R=require('../public/cultivation/tactical-rules.js');
const C=require('../public/cultivation/dungeon-skill-resolution.js');
const P=require('../public/cultivation/prism-weapon-rules.js');
const point=(x,y)=>({x,y});
const peak=s=>s.maxTargetPower??s.centerPower??s.power*(s.steps??1);

test('later damage techniques have strictly greater full-hit single-target output at equal mastery and stars',()=>{
  // Throw trades damage for displacement; focus buffs later actions.
  const strategic=new Set(['fist-throw','fist-focus']);
  for(const level of [1,5,10,20])for(const stars of [0,5])for(const book of M.BOOKS){
    const skills=book.skills.filter(s=>!strategic.has(s.kind)).map(s=>M.combatSkillAtLevel(s,level,stars));
    for(let i=1;i<skills.length;i++)assert.ok(peak(skills[i])>peak(skills[i-1]),
      `${book.name}: ${skills[i].name} must exceed ${skills[i-1].name} at Lv.${level}/${stars} stars`);
  }
  assert.equal(M.combatSkillAtLevel(M.BY_SKILL['tiger-throw'],1,0).power,4/3);
  assert.equal(M.BY_SKILL['dragon-roar'].power,0);
});

test('scatter reaches its increased cap against a real one-cell target in both combat modes',()=>{
  const scatter=M.combatSkillAtLevel(M.BY_SKILL['prism-scatter'],1,0);
  const reflect=M.combatSkillAtLevel(M.BY_SKILL['prism-reflect'],1,0);
  const board={width:9,height:9,blocked:()=>false},origin=point(4,4),aim=point(5,4);
  const plan=P.selected(board,origin,scatter,aim);
  const intents=P.hitIntents(plan,scatter,[{uid:'enemy',...point(0,0)}]);
  assert.deepEqual(intents.map(h=>h.power),[.8,.8]);
  assert.equal(intents.reduce((n,h)=>n+h.power,0),1.6);
  assert.ok(scatter.maxTargetPower>reflect.maxTargetPower);

  const state=R.create({id:'scatter-progression',mode:'pve',now:2000000000000,
    players:[{uid:'hero',name:'hero',atk:400,maxHp:10000,manualSkills:['prism-scatter']}]});
  state.width=9;state.height=9;state.blocks=[];
  Object.assign(state.actors[0],{...origin,atk:400,stamina:10,manualRulesVersion:4});
  Object.assign(state.actors[1],{uid:'enemy',...point(0,0),hp:10000,maxHp:10000,shield:0,guard:0,footprint:1});
  const preview=R.skillPreviewPlan(state,state.actors[0],scatter).byAim['5,4'];
  assert.equal(preview.hits.reduce((n,h)=>n+h.damage,0),640);
  const cast=R.apply(state,'hero',{type:'manual',skillId:'prism-scatter',...aim},2000000000000);
  assert.equal(cast.actors[1].hp,9360);

  const room={status:'assembled',battleAppliedTick:0,
    members:{hero:{uid:'hero',position:origin,battleHealth:1000,explorationStamina:10}},
    enemies:[{id:'enemy',kind:'wolf',position:point(0,0),battleHealth:10000,battleMaxHealth:10000}]};
  const map={width:9,height:9,tiles:Array(81).fill(1)};
  const out=C.resolveCast(room,'hero',map,scatter,{target:aim,seq:1,base:400});
  assert.equal(out.result.hits.reduce((n,h)=>n+h.damage,0),640);
  assert.equal(out.enemies[0].battleHealth,9360);
  assert.equal(out.members.hero.explorationStamina,6);
  assert.match(M.descriptionWithDamage(400,scatter),/第二段 80%/);
});
