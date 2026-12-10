'use strict';
const Combat = require('./public/cultivation/tactical-rules.js');
const Manuals = require('./public/cultivation/manual-rules.js');
const Dungeons = require('./public/cultivation/weapon-dungeon-rules.js');
const { fail, TRIALS } = require('./launch-celebration-rules.cjs');
const VERSION = 2;
// Use the matching Peak Stone difficulty multipliers at the standard base attack.
const SCALE = 200;
function loadout(uid,user,manual) {
  if (!user) throw fail('找不到玩家資料',404);
  const actor=require('./tactical-combat-api.cjs').playerActor(user,uid,null,{},manual);
  if (!actor.manualSkills.length) throw fail('請先在武器修煉裝備至少一把武器',403);
  return actor;
}
function start(id,uid,stage,now,permanent,user,manual) {
  const level=permanent?2:stage,own=loadout(uid,user,manual);
  const difficulty=TRIALS[level].difficulty, definition=Dungeons.DIFFICULTIES[difficulty];
  const layout=Dungeons.layout('launch-'+level,difficulty,Dungeons.ID);
  const lord=layout.enemies.find(e=>e.weaponDungeonLord),spirit=layout.enemies.find(e=>e.name==='尖峰石靈');
  const combat=Combat.create({id,now,players:[own]});
  Object.assign(combat,{width:9,height:9,blocks:[{x:1,y:3},{x:7,y:3},{x:1,y:6},{x:7,y:6}],
    trial:{version:1,stage:definition.stage,layoutVersion:4,title:'青雲祖庭・'+definition.name},
    weaponDungeon:{id:'ancestral-hall',difficulty,realm:definition.name,totemDamageMultiplier:1},
    objective:{type:'boss',bossUid:'ancestral-guardian',completed:false}});
  const player=combat.actors[0];
  Object.assign(player,{x:4,y:7,stamina:Combat.LIMITS.stamina});
  const enemy=(spec,uid,name,pos)=>Combat.actor({...spec,uid,name,team:'monster',bot:true,
    atk:Math.round(SCALE*spec.attackFactor),maxHp:Math.round(SCALE*spec.hpFactor)},pos);
  combat.actors=[player,enemy(lord,'ancestral-guardian','祖庭領主・守山',{x:4,y:1}),
    enemy(spirit,'ancestral-sword-spirit','祖庭劍靈',{x:3,y:4})];
  Combat.prepareIntents(combat);
  return {version:VERSION,stage:level,permanent,combat,demonstrated:true};
}
function act(run,uid,input,now) {
  if(run.version!==VERSION)throw fail('舊版試煉已更新，請重新挑戰');
  const {type,skillId,x,y,revision,first}=input;
  if(revision!==run.combat.revision)throw fail('戰場已更新，請重新同步');
  if(run.combat.status!=='active')throw fail('本場試煉已結束');
  if(!['manual','move','end','sword-move','guard'].includes(type))throw fail('試煉指令無效',400);
  const hero=run.combat.actors[0];
  if(type==='manual'&&!hero.manualSkills.includes(skillId))throw fail('尚未裝備或解鎖此武器技能',403);
  if(!['end','guard'].includes(type)&&(!Number.isInteger(x)||!Number.isInteger(y)||!Combat.inside(run.combat,{x,y})))throw fail('試煉目標無效',400);
  if(first!=null&&(!Number.isInteger(first.x)||!Number.isInteger(first.y)||!Combat.inside(run.combat,first)))throw fail('試煉目標無效',400);
  let combat;
  try{combat=Combat.apply(run.combat,uid,{type,skillId,x,y,first},now);}
  catch(error){throw fail(error.message);}
  if(type==='end'&&combat.status==='active')combat.actors[0].stamina=Combat.LIMITS.stamina;
  return {...run,combat};
}
function view(run) {
  if(!run||run.version!==VERSION)return null;
  const {combat}=run,hero=combat.actors[0];
  return {id:combat.id,stage:run.stage,permanent:run.permanent,name:'青雲祖庭・'+combat.weaponDungeon.realm,hint:'擊敗祖庭領主即可通關；劍靈會同時追擊。',
    width:combat.width,height:combat.height,blocks:combat.blocks,
    actors:combat.actors.map(({uid,name,bot,boss,x,y,hp,maxHp,stamina,footprint,intent,atk})=>({uid,name,bot,x,y,hp,maxHp,stamina,atk,...(boss?{boss}:{}),...(footprint?{footprint}:{}),...(intent?{intent}:{})})),
    weapons:(hero.manualWeaponIds||[]).filter(Boolean).map(id=>({id,name:Manuals.BY_BOOK[id].name,level:Math.max(...Manuals.BY_BOOK[id].skills.map(skill=>hero.manualSkillLevels?.[skill.id]||1)),stars:hero.manualRefinements?.[id]||0})),
    turn:combat.turn,revision:combat.revision,status:combat.status,won:combat.winner==='player',demonstrated:true,
    skills:hero.manualSkills.map(id=>{const skill=Manuals.combatSkillAtLevel(Manuals.BY_SKILL[id],hero.manualSkillLevels?.[id],hero.manualRefinements?.[Manuals.BY_SKILL[id].manualId]);return {id,name:skill.name,cost:skill.cost,range:skill.range,description:skill.description,kind:skill.kind};}),
    events:combat.events.slice(-8).map(({id,type,actor,text,skill,animation})=>({id,type,actor,text,skill,animation}))};
}
module.exports={VERSION,start,act,view,loadout};
