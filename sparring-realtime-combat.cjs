'use strict';
const Rules=require('./public/cultivation/tactical-rules.js');
const Manuals=require('./public/cultivation/manual-rules.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const fields=['flyingSword','flyingSwordPower','flyingSwordBalanceVersion','flyingSwordManualId'];
const data=a=>Object.fromEntries(fields.filter(k=>a[k]!==undefined).map(k=>[k,clone(a[k])]));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function skill(match,uid,id){
  const p=match.powerSnapshots.find(p=>p.uid===uid);
  if(!p)fail('非即時切磋成員',403);
  if(id==='attack'&&!p.actor.manualSkills.length)return Rules.BASIC;
  const sk=p.actor.manualSkills.includes(id)&&Object.hasOwn(p.skillStats,id)&&Object.hasOwn(Manuals.BY_SKILL,id)?p.skillStats[id]:null;
  if(!sk||sk.id!==id||!Number.isInteger(sk.cost)||sk.cost<1||sk.cost>10||
    ['fist-focus','gravity-core','gravity-crash'].includes(sk.kind))fail('技能未解鎖或尚未支援即時制');
  return sk;
}
function simulate(match,state,actors,uid,input){
  const sk=skill(match,uid,input.skillId);
  const b=Rules.create({id:match.id,mode:'pvp',map:match.settings.mapId,players:match.powerSnapshots.map(p=>p.actor),now:match.createdAtMs,simultaneous:true});
  b.sparringRealtime=true;b.events=[];b.eventSequence=state.sequence;b.weaponObjects=clone(state.weaponObjects||{});
  for(const a of b.actors){
    const p=match.powerSnapshots.find(p=>p.uid===a.uid),v=actors.find(v=>v.uid===a.uid);
    Object.assign(a,{x:v.x,y:v.y,hp:v.hp,shield:v.shield,stamina:v.stamina,atk:p.attack,sparringSkillStats:clone(p.skillStats)},data(v.combat||{}));
  }
  if(!Rules.inside(b,input))fail('目標超出戰場');
  if(input.first&&!Rules.inside(b,input.first))fail('第一目標超出戰場');
  if(input.first&&sk.kind!=='weave-thread')fail('此技能不接受第一目標',400);
  const after=Rules.sparringRealtimeCast(b,uid,sk.id,{x:input.x,y:input.y},input.first||null);
  const effects=after.actors.map(a=>({uid:a.uid,x:a.x,y:a.y,hp:a.hp,shield:a.shield,combat:data(a)}));
  const objects=after.weaponObjects||{};
  const own=actors.find(a=>a.uid===uid),self=effects.find(a=>a.uid===uid);
  const pairable=equal(objects,state.weaponObjects||{})&&effects.every(e=>{
    const old=actors.find(a=>a.uid===e.uid);
    return e.x===old.x&&e.y===old.y&&equal(e.combat,old.combat||{});
  })&&self.hp===own.hp&&self.shield===own.shield;
  return {effects,objects,pairable,cost:sk.cost};
}
module.exports={skill,simulate};
