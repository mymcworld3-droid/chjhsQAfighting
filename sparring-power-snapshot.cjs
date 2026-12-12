'use strict';
// Server-only, detached, versioned power data. No combat, growth or rewards.
const Manuals=require('./public/cultivation/manual-rules.js');
const Training=require('./public/cultivation/training-access-rules.js');
const {trustedRaidPlayerSnapshot}=require('./raid-authority.cjs');
const VERSION=1;
const FAIR=Object.freeze({attack:400,maxHp:2000,skillLevel:1,refinement:0});
const MAX_ATTACK=1000000,MAX_HP=10000000;
const fail=(msg,status=409)=>{throw Object.assign(Error(msg),{status});};
function finiteBound(n,max){return Number.isSafeInteger(n)&&n>=1&&n<=max;}
function build({uid,team,user,manual,powerMode}){
  if(typeof uid!=='string'||!uid||!user||typeof user!=='object'||(user.uid!==undefined&&user.uid!==uid)||![0,1].includes(team))fail('切磋玩家身分或資料不符');
  if(!['fair','free'].includes(powerMode))fail('切磋戰力模式不支援');
  // Use precisely the existing tactical authority and catalog; the old
  // golden core, artifacts, soul bonuses and independent skill levels remain retired.
  const trusted=trustedRaidPlayerSnapshot(user,uid);
  const state=Manuals.weaponize(Manuals.enforceLaunchRealm(manual,user.stats));
  const totals=Manuals.weaponCombatStats({attack:trusted.atk,maxHp:trusted.maxHp},state);
  if(!finiteBound(totals.attack,MAX_ATTACK)||!finiteBound(totals.maxHp,MAX_HP))fail('玩家戰力資料超出安全範圍');
  const fair=powerMode==='fair',attack=fair?FAIR.attack:totals.attack,maxHp=fair?FAIR.maxHp:totals.maxHp;
  const weapons=state.weaponIds.map(id=>{
    if(!id)return null;
    const book=Manuals.BY_BOOK[id],owned=state.books[id];
    if(!book||!owned)fail('武器配置無效');
    const level=Manuals.levelForExp(owned.exp),stars=Manuals.refinementFor(owned);
    return {id,tierRealm:book.tierRealm,masteryLevel:level,stars,
      effectiveLevel:fair?FAIR.skillLevel:level,effectiveStars:fair?FAIR.refinement:stars};
  });
  const manualSkills=[],manualSkillLevels={},manualRefinements={},skillStats={};
  for(const weapon of weapons.filter(Boolean)){
    if(weapon.effectiveStars)manualRefinements[weapon.id]=weapon.effectiveStars;
    for(const skill of Manuals.BY_BOOK[weapon.id].skills){
      // Unlocks use actual owned mastery, not the equalized combat multiplier.
      if(!Manuals.unlocked(state,skill.id))continue;
      manualSkills.push(skill.id);
      if(weapon.effectiveLevel>1)manualSkillLevels[skill.id]=weapon.effectiveLevel;
      skillStats[skill.id]=Manuals.combatSkillAtLevel(skill,weapon.effectiveLevel,weapon.effectiveStars);
    }
  }
  // Only explicit combat fields are retained. No email, profile, learning
  // scope, inventory, raw records or unselected weapon stats.
  return JSON.parse(JSON.stringify({
    version:VERSION,uid,team,powerMode,name:trusted.name,
    gender:user.storyProgressV1?.gender==='female'?'female':'male',
    realm:Manuals.realmForScore(Training.score(user)).name,
    weapons,attack,maxHp,
    actor:{uid,team,name:trusted.name,gender:user.storyProgressV1?.gender==='female'?'female':'male',
      realm:Manuals.realmForScore(Training.score(user)).name,
      atk:attack,baseAtk:attack,hp:maxHp,maxHp,baseMaxHp:maxHp,shield:0,core:'none',
      manualWeaponMode:true,manualRulesVersion:4,manualWeaponIds:state.weaponIds,
      manualSkills,manualSkillLevels,manualRefinements,
      manualBaseAttack:fair?attack:totals.baseAttack,manualBaseMaxHp:fair?maxHp:totals.baseMaxHp,
      manualEquipmentAttack:fair?0:totals.equipment.attack,manualEquipmentMaxHp:fair?0:totals.equipment.maxHp},
    skillStats
  }));
}
function createPair(room,records){
  if(!room||room.status!=='ready'||room.matchId!==null||!Array.isArray(room.members)||room.members.length!==2||
    !room.members.every((m,i)=>m.ready===true&&m.team===i)||new Set(room.members.map(m=>m.uid)).size!==2||
    !Array.isArray(records)||records.length!==2||room.hostUid!==room.members[0].uid)fail('切磋成員尚未準備完成');
  return room.members.map((m,i)=>{
    if(records[i]?.uid!==m.uid||records[i].seatId!==m.seatId)fail('切磋席位已變更');
    return build({...records[i],team:m.team,powerMode:room.settings.powerMode});
  });
}
module.exports=Object.freeze({VERSION,FAIR,build,createPair});
