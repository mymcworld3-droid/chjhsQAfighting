'use strict';
// Server-owned realm gate: authoritative path receipts and dungeon clears.
// Existing attained realms are grandfathered; surplus cultivation stays banked.
const {DUNGEON_GATES,PATH_REALMS,pathPrerequisites,attainedPathScore,dungeonClearCount}=require('./public/cultivation/quest-rules.js');
const n=v=>Number.isFinite(Number(v))?Math.max(0,Math.floor(Number(v))):0;
const realms=PATH_REALMS.filter(g=>g.score>0&&g.score<=1920);
const attained=score=>realms.reduce((highest,g)=>n(score)>=g.score?g.score:highest,0);
function highest(stats){return attained(attainedPathScore(stats));}
function nextGate(stats,pointer,questState={}){
 const cleared=dungeonClearCount(pointer),passed=highest(stats);
 for(const g of realms){
   if(g.score<=passed)continue;
   const missing=pathPrerequisites(g.score,questState);
   const dungeon=DUNGEON_GATES.find(d=>d.score===g.score);
   const required=dungeon?.clears||0;
   if(missing.length||cleared<required)return {...g,realm:g.name,clears:required,missing};
 }
 return null;
}
function needsRead(stats,desired){
 return n(stats?.realmDungeonGateV1?.reserve)>0||realms.some(g=>g.score>highest(stats)&&n(desired)>=g.score);
}
function apply(stats={},desired=stats.totalScore,pointer={},questState={}){
 const previous=n(stats.totalScore),old=stats.realmDungeonGateV1;
 const total=n(desired)+n(old?.reserve),gate=nextGate(stats,pointer,questState);
 const score=gate?Math.min(total,gate.score-1):total;
 const reserve=total-score,highestScore=Math.max(highest(stats),attained(score));
 const state=old||reserve>0||attained(previous)!==attained(score)?{version:2,highestScore,reserve}:null;
 return {score,state};
}
function patch(stats,desired,pointer,questState){
 const {score,state}=apply(stats,desired,pointer,questState);
 return {'stats.totalScore':score,...(state?{'stats.realmDungeonGateV1':state}:{})};
}
function status(stats={},pointer={},questState={}){
 const gate=nextGate(stats,pointer,questState),cleared=dungeonClearCount(pointer);
 return {cleared,reserve:n(stats.realmDungeonGateV1?.reserve),next:gate?{realm:gate.realm,score:gate.score,required:gate.clears,remaining:Math.max(0,gate.clears-cleared),missingTasks:gate.missing.map(q=>({id:q.id,title:q.title})),locked:n(stats.totalScore)>=gate.score-1}:null};
}
module.exports={apply,patch,status,needsRead};
