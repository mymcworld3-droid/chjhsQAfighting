'use strict';
// One-time score-coordinate conversion before switching the realm thresholds.
// Pure and idempotent. No change to gold, weapons, mastery, inventory or quest IDs.
const OLD=[0,1,2,3,4,5,6,16,22,28,68,188,428,788,1268,1868];
const NEXT=[0,1,5,9,13,17,20,40,60,80,120,240,480,840,1320,1920];
const MAJOR_OLD=[0,6,28,68,188,428,788,1268,1868];
const MAJOR_NEXT=[0,20,80,120,240,480,840,1320,1920];
const n=x=>Number.isFinite(Number(x))?Math.max(0,Math.floor(Number(x))):0;
function rank(score,table){return table.findLastIndex(v=>n(score)>=v);}
function mapScore(score){score=n(score);const i=rank(score,OLD);return i===OLD.length-1?NEXT[i]+score-OLD[i]:NEXT[i]+Math.floor((score-OLD[i])*(NEXT[i+1]-NEXT[i])/(OLD[i+1]-OLD[i]));}
function patch(user){
 const s=user?.stats;
 if(!s||s.totalScore===undefined||s.realmDungeonGateV1?.version===2)return null;
 const previous=n(s.totalScore),score=mapScore(previous),old=s.realmDungeonGateV1||{};
 const oldGate=[0,28,68,188,428,788,1268,1868],newGate=[0,80,120,240,480,840,1320,1920];
 const out={'stats.totalScore':score,'stats.rankLevel':n(s.rankLevel)===16&&previous>=1868?16:rank(score,NEXT),
 'stats.realmDungeonGateV1':{version:2,highestScore:newGate[Math.max(rank(previous,oldGate),rank(old.highestScore,oldGate))],reserve:n(old.reserve)}};
 if(user.trainingAccess?.version===1)out.trainingAccess={version:2,highestRealmScore:MAJOR_NEXT[rank(user.trainingAccess.highestRealmScore,MAJOR_OLD)]};
 return out;
}
module.exports={OLD,NEXT,mapScore,patch};
