'use strict';
// Automatic ordinary realm progression; old reserve is released exactly once.
const {PATH_REALMS,projectPathCultivation}=require('./public/cultivation/quest-rules.js');
const realms=PATH_REALMS.filter(g=>g.score<=1920);
const ranks=[0,1,5,9,13,17,20,40,60,80,120,240,480,840,1320,1920];
function rankFor(score,immortal=false){return immortal&&score>=1920?16:ranks.findLastIndex(v=>score>=v);}
function needsRead(){return false;}
function apply(stats={},desired=stats.totalScore){return projectPathCultivation(stats,desired);}
function patch(stats={},desired=stats.totalScore){
 const {score,state}=apply(stats,desired);
 return {'stats.totalScore':score,'stats.realmDungeonGateV1':state};
}
function status(stats={},pointer={},questState={},immortalSeat=false){
 const {score,state}=apply(stats);
 const highest=state.highestScore,current=realms.find(g=>g.score===highest)||realms[0];
 const immortal=immortalSeat&&score>=1920;
 const gate=realms.find(g=>g.score>highest)||(!immortal?{id:'path-immortal',name:'真仙',score:1920}:null);
 return {autoPromotion:true,currentId:immortal?'path-immortal':current.id,reserve:0,earned:score,
  next:gate?{id:gate.id,realm:gate.name,score:gate.score,missingTasks:[],needsSeat:gate.id==='path-immortal'&&!immortalSeat,ready:false,locked:false}:null};
}
function promote(){return null;} // old clients cannot trigger a second promotion
module.exports={apply,patch,status,needsRead,promote,rankFor};
