'use strict';
// Manual major-realm promotions. The effective score cannot cross the next
// gate without an explicit server transaction; earned cultivation is banked.
const {PATH_REALMS,pathPrerequisites,attainedPathScore,earnedPathScore}=require('./public/cultivation/quest-rules.js');
const n=v=>Number.isFinite(Number(v))?Math.max(0,Math.floor(Number(v))):0;
const realms=PATH_REALMS.filter(g=>g.score<=1920);
const nextFor=highest=>realms.find(g=>g.score>highest);
function needsRead(stats,desired){
 return !stats?.realmDungeonGateV1?.manualPromotion||n(stats?.realmDungeonGateV1?.reserve)>0||n(desired)>= (nextFor(attainedPathScore(stats))?.score??Infinity);
}
function capped(total,highest){
 const next=nextFor(highest),score=next?Math.min(total,next.score-1):total;
 return {score,state:{version:2,manualPromotion:true,highestScore:highest,reserve:total-score}};
}
function apply(stats={},desired=stats.totalScore){
 return capped(n(desired)+n(stats?.realmDungeonGateV1?.reserve),attainedPathScore(stats));
}
function patch(stats,desired,pointer,questState){
 const {score,state}=apply(stats,desired);
 return {'stats.totalScore':score,'stats.realmDungeonGateV1':state};
}
function status(stats={},pointer={},questState={},immortalSeat=false){
 const highest=attainedPathScore(stats),current=realms.find(g=>g.score===highest)||realms[0];
 const gate=nextFor(highest)||(!stats.realmPathImmortalReady?{id:'path-immortal',name:'真仙',score:1920}:null);
 const earned=earnedPathScore(stats);
 const missing=gate?pathPrerequisites(gate.id==='path-immortal'?2640:gate.score,questState):[];
 const needsSeat=gate?.id==='path-immortal'&&!immortalSeat;
 return {currentId:stats.realmPathImmortalReady&&immortalSeat?'path-immortal':current.id,reserve:n(stats.realmDungeonGateV1?.reserve),earned,next:gate?{id:gate.id,realm:gate.name,score:gate.score,missingTasks:missing.map(q=>({id:q.id,title:q.title})),needsSeat,ready:earned>=gate.score&&!missing.length&&!needsSeat,locked:earned>=gate.score}:null};
}
function promote(stats,questState,target,immortalSeat=false){
 const s=status(stats,null,questState,immortalSeat),gate=s.next;
 if(!gate||gate.id!==target||!gate.ready)return null;
 const result=capped(s.earned,gate.id==='path-immortal'?1920:gate.score);
 return {...result,immortal:gate.id==='path-immortal',from:s.currentId,to:gate.id};
}
module.exports={apply,patch,status,needsRead,promote};
