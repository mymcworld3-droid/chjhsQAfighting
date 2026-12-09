'use strict';
const Rules=require('./public/cultivation/tactical-rules.js');
const Manuals=require('./public/cultivation/manual-rules.js');
const Objects=require('./public/cultivation/weapon-special-objects.js');
const Bow=require('./public/cultivation/bow-weapon-rules.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const FOCUS_MS=10000,CORE_TICK_MS=2000,BOW_WINDOW_MS=10000;
const fields=['flyingSword','flyingSwordPower','flyingSwordBalanceVersion','flyingSwordManualId','bowSlowUntilMs'];
const data=a=>Object.fromEntries(fields.filter(k=>a[k]!==undefined).map(k=>[k,clone(a[k])]));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function skill(match,uid,id){
  const p=match.powerSnapshots.find(p=>p.uid===uid);
  if(!p)fail('非即時切磋成員',403);
  if(id==='attack'&&!p.actor.manualSkills.length)return Rules.BASIC;
  const key=id==='sword-move'?'flight-summon':id;
  const sk=p.actor.manualSkills.includes(key)&&Object.hasOwn(p.skillStats,key)&&Object.hasOwn(Manuals.BY_SKILL,key)?p.skillStats[key]:null;
  if(!sk||sk.id!==key||!Number.isInteger(sk.cost)||sk.cost<1||sk.cost>10)fail('技能未解鎖');
  return id==='sword-move'?{...sk,id,kind:'sword-move'}:sk;
}
function board(match,state,actors,now){
  const b=Rules.create({id:match.id,mode:'pvp',map:match.settings.mapId,players:match.powerSnapshots.map(p=>p.actor),now:match.createdAtMs,simultaneous:true});
  b.sparringRealtime=true;b.realtimeAtMs=now;b.events=[];b.eventSequence=state.sequence;b.weaponObjects=clone(state.weaponObjects||{});
  if(state.bowState)b.bowState=Bow.timed(state.bowState,now,BOW_WINDOW_MS);
  for(const a of b.actors){
    const p=match.powerSnapshots.find(p=>p.uid===a.uid),v=actors.find(v=>v.uid===a.uid);
    Object.assign(a,{x:v.x,y:v.y,hp:v.hp,shield:v.shield,stamina:v.stamina,atk:p.attack,sparringSkillStats:clone(p.skillStats)},data(v.combat||{}));
    if((v.combat?.focusUntilMs||0)>now)a.fistFocusUntil=2;
  }
  return b;
}
function costFor(match,state,actors,uid,input,now){
  const sk=skill(match,uid,input.skillId),own=actors.find(a=>a.uid===uid);
  if(sk.kind==='sword-move'){
    const b=board(match,state,actors,now),a=b.actors.find(a=>a.uid===uid),route=Rules.swordRoute(b,a,input);
    const steps=route?route.length-1:0;
    if(!steps||steps%2||Rules.at(b,input))fail('飛劍只能沿最短路徑移動偶數格且落點須為空地');
    return steps/2;
  }
  return (own.combat?.focusUntilMs||0)>now&&sk.school==='body'&&sk.kind!=='fist-focus'?Math.ceil(sk.cost/2):sk.cost;
}
function effectsOf(after,actors,uid,focusUntilMs){
  return after.actors.map(a=>{
    const old=actors.find(v=>v.uid===a.uid),combat=data(a);
    const focus=a.uid===uid&&focusUntilMs!==undefined?focusUntilMs:old.combat?.focusUntilMs;
    if(focus!==undefined)combat.focusUntilMs=focus;
    return {uid:a.uid,x:a.x,y:a.y,hp:a.hp,shield:a.shield,combat};
  });
}
function simulate(match,state,actors,uid,input,now){
  const sk=skill(match,uid,input.skillId),b=board(match,state,actors,now),cost=costFor(match,state,actors,uid,input,now);
  if(!Rules.inside(b,input))fail('目標超出戰場');
  if(input.first&&!Rules.inside(b,input.first))fail('第一目標超出戰場');
  if(input.first&&sk.kind!=='weave-thread'&&!sk.side)fail('此技能不接受第一目標',400);
  const after=Rules.sparringRealtimeCast(b,uid,sk.id,{x:input.x,y:input.y},input.first||null);
  const effects=effectsOf(after,actors,uid,sk.kind==='fist-focus'?Math.min(state.deadlineMs,now+FOCUS_MS):undefined);
  const objects=after.weaponObjects||{},own=actors.find(a=>a.uid===uid),self=effects.find(a=>a.uid===uid);
  const bowState=after.bowState?Bow.timed(after.bowState,now,BOW_WINDOW_MS):undefined;
  const staminaLoss=after.actors.map(a=>({uid:a.uid,loss:Math.max(0,actors.find(v=>v.uid===a.uid).stamina-a.stamina-(a.uid===uid?cost:0))}));
  const pairable=sk.school!=='bow'&&equal(objects,state.weaponObjects||{})&&effects.every(e=>{
    const old=actors.find(a=>a.uid===e.uid);
    return e.x===old.x&&e.y===old.y&&equal(e.combat,old.combat||{});
  })&&self.hp===own.hp&&self.shield===own.shield;
  return {effects,objects,pairable,cost,visuals:after.events,...(bowState?{bowState}:{}),...(sk.school==='bow'?{staminaLoss}:{})};
}
function bowMove(match,state,actors,uid,route,now,budget){
  const b=board(match,state,actors,now);
  b.bowState||=Bow.fresh();
  const moved=Rules.sparringRealtimeBowMove(b,uid,route,budget);
  return {effects:effectsOf(moved.state,actors),bowState:moved.state.bowState,path:moved.route,cost:moved.cost,visuals:moved.state.events};
}
function nextCore(state){
  return Objects.normalize(state.weaponObjects).objects.filter(o=>o.type==='core')
    .map(o=>({object:o,at:(o.lastTrigger??o.generatedAt)+CORE_TICK_MS}))
    .sort((a,b)=>a.at-b.at||a.object.sequence-b.object.sequence)[0]||null;
}
function tickCore(match,state,actors,job){
  const o=job.object,at=job.at;
  if(o.remainingTriggers===0)return {effects:actors.map(a=>({uid:a.uid,x:a.x,y:a.y,hp:a.hp,shield:a.shield,combat:clone(a.combat||{})})),
    objects:Objects.clear(state.weaponObjects,o.ownerUid,'core')};
  const b=board(match,state,actors,at),after=Rules.sparringRealtimeCoreTick(b,o.ownerUid,at);
  return {effects:effectsOf(after,actors),objects:after.weaponObjects,visuals:after.events};
}
module.exports={skill,simulate,costFor,bowMove,nextCore,tickCore,FOCUS_MS,CORE_TICK_MS,BOW_WINDOW_MS};
