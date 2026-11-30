'use strict';
// Candidate only: no live entry point imports this module yet.
// All inputs (legacy state, trial/dungeon records, server time, first exercise)
// must come from the same trusted transaction, never the browser.
const OLD=Object.freeze([0,1,2,3,4,5,6,16,22,28,68,188,428,788,1268,1868]);
const NEW=Object.freeze([0,1,5,9,13,17,20,40,60,80,120,240,480,840,1320,1920]);
const DAY=86400000, RELEASE=10;
const GATES=Object.freeze([
 {score:20,realm:'築基',trial:3,clears:0},
 {score:80,realm:'金丹',trial:10,clears:2,age:DAY},
 ...[[120,'元嬰',3],[240,'化神',6],[480,'煉虛',10],[840,'合體',15],[1320,'渡劫',21],[1920,'半仙',28]].map(([score,realm,clears])=>({score,realm,clears}))
].map(Object.freeze));
const n=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const tier=(score,table=NEW)=>table.findLastIndex(t=>n(score)>=t);
function mapLegacy(score){
 score=n(score);const i=tier(score,OLD);
 if(i===OLD.length-1)return NEW[i]+score-OLD[i];
 return NEW[i]+Math.floor((score-OLD[i])*(NEW[i+1]-NEW[i])/(OLD[i+1]-OLD[i]));
}
// Explicit migration only after identifying a pre-cutover account. It changes
// the score coordinate, not gold, equipment, mastery, tickets or quest IDs.
function migrateLegacy(stats={}){
 const score=mapLegacy(stats.totalScore);
 const old=stats.realmDungeonGateV1||{};
 return {score,state:{version:2,highestScore:Math.max(NEW[tier(score)],NEW[tier(mapLegacy(n(old.highestScore)))]),reserve:n(old.reserve),startedAtMs:null}};
}
function initial(){return {score:0,state:{version:2,highestScore:0,reserve:0,startedAtMs:null}};}
function clearCount(pointer={}){
 const p=pointer?.weaponDungeonV1;
 return [p,...Object.values(p?.byDungeon||{})].reduce((sum,d)=>sum+(Array.isArray(d?.clears)?d.clears.reduce((a,v)=>a+n(v),0):0),0);
}
function gateStatus(g,state,pointer,now){
 const trial=n(pointer?.trial?.best),clears=clearCount(pointer);
 const start=state.startedAtMs;
 const ageOK=!g.age||(Number.isSafeInteger(start)&&start>0&&n(now)>=start&&n(now)-start>=g.age);
 return {...g,trial,cleared:clears,trialRemaining:Math.max(0,(g.trial||0)-trial),clearRemaining:Math.max(0,g.clears-clears),
  waitMs:g.age?(Number.isSafeInteger(start)&&start>0?Math.max(0,g.age-Math.max(0,n(now)-start)):g.age):0,
  ready:trial>=(g.trial||0)&&clears>=g.clears&&ageOK};
}
function apply(record,{delta=0,pointer={},now,firstExercise=false,check=false}={}){
 if(record?.state?.version!==2||!Number.isSafeInteger(now)||now<=0||!Number.isSafeInteger(delta))throw Error('candidate requires v2 record, integer delta and trusted time');
 const before=n(record.score),old=record.state;
 const state={version:2,highestScore:Math.max(NEW[tier(before)],n(old.highestScore)),reserve:n(old.reserve),startedAtMs:old.startedAtMs??null};
 if(state.startedAtMs===null&&firstExercise===true&&delta>0)state.startedAtMs=now;
 let score=Math.max(0,before+delta);
 const pending=GATES.filter(g=>g.score>state.highestScore);
 const blocked=pending.map(g=>gateStatus(g,state,pointer,now)).find(g=>!g.ready);
 const cap=blocked?blocked.score-1:Number.MAX_SAFE_INTEGER;
 if(score>cap){state.reserve+=score-cap;score=cap;}
 // Reserve is not spent to conceal a wrong-answer deduction. A genuine
 // positive settlement or a server-authorized breakthrough check may release
 // at most ten points, and never jump over the next major threshold.
 if((delta>0||check===true)&&delta>=0&&state.reserve>0){
   const next=pending.find(g=>g.score>score);
   const room=Math.max(0,Math.min(cap,next?next.score:Number.MAX_SAFE_INTEGER)-score);
   const release=Math.min(RELEASE,state.reserve,room);
   score+=release;state.reserve-=release;
 }
 state.highestScore=Math.max(state.highestScore,NEW[tier(score)]);
 const next=GATES.find(g=>g.score>state.highestScore);
 return {score,state,next:next?gateStatus(next,state,pointer,now):null};
}
const EARLY_HP=Object.freeze([1,1.15,1.25,1.35,1.5,1.4,1.4,1.4,1.4,1.6]);
function trialHpFactor(stage){return EARLY_HP[n(stage)-1]||1;}
module.exports=Object.freeze({OLD,NEW,DAY,RELEASE,GATES,tier,mapLegacy,migrateLegacy,initial,clearCount,gateStatus,apply,trialHpFactor});
