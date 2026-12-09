'use strict';
// Server-clock bow reactions: only a committed voluntary NPC step can trigger.
const Bow=require('./public/cultivation/bow-weapon-rules.js');
const Catalog=require('./public/cultivation/bow-weapon-catalog.js');
const Prism=require('./public/cultivation/prism-weapon-rules.js');
const Combat=require('./dungeon-enemy-combat.cjs');
const {recordedMax}=require('./dungeon-player-combat.cjs');
const Progress=require('./dungeon-manual-progression.cjs');
const Objectives=require('./dungeon-objectives.cjs');
const point=p=>({x:p.x,y:p.y});
const health=e=>Number.isSafeInteger(e.battleHealth)?Math.max(0,e.battleHealth):recordedMax(e);
function create(room,map){
 if(!room.bowState)return null;
 let state=room.bowState,events=(room.bowEvents||[]).slice(-16),ledger=room.manualExp,progress=room.dungeonProgress;
 const board=Prism.boardForDungeon(map);
 function step(before,after,members,enemies,tick){
   state=Bow.timed(state,tick,10);
   const positions=Object.fromEntries(Object.entries(members).filter(([,m])=>m.position&&Combat.isAlive(m)).map(([id,m])=>[id,point(m.position)]));
   state.zones=state.zones.filter(z=>Object.hasOwn(positions,z.owner));
   if(before.position.x===after.position.x&&before.position.y===after.position.y)return after;
   if(Math.abs(before.position.x-after.position.x)+Math.abs(before.position.y-after.position.y)!==1)return after;
   const entered=Bow.enter(state,{actor:{uid:before.id,team:'enemy'},from:before.position,to:after.position,ownerPositions:positions,board});
   state=entered.state;let e={...after,position:point(after.position)};
   if(entered.extraMoveCost)e.bowDelayUntilTick=Math.max(e.bowDelayUntilTick||0,tick+entered.extraMoveCost);
   if(entered.stop){e.attack=null;e.intent='recover';e.bowDelayUntilTick=Math.max(e.bowDelayUntilTick||0,tick+1);}
   for(const hit of entered.events){
     if(health(e)<=0)break;
     const sk=Catalog.BY_SKILL[hit.skillId],owner=members[hit.owner];if(!sk||!owner||!Combat.isAlive(owner))continue;
     const prior={...e,position:point(e.position),battleHealth:health(e),battleMaxHealth:recordedMax(e)};
     const raw=Math.max(0,Math.round(hit.attack*hit.power)),damage=Math.min(health(e),raw);
     e.battleHealth=health(e)-damage;e.battleMaxHealth=recordedMax(e);
     const moves=[];
     if(hit.push&&health(e)>0&&e.kind!=='boss'){
       const origin=positions[hit.owner],d={x:Math.sign(e.position.x-origin.x),y:Math.sign(e.position.y-origin.y)};
       const actors=[...enemies.filter(v=>v.id!==e.id&&health(v)>0),e,...Object.entries(members).map(([uid,m])=>({...m,uid}))];
       const from=point(e.position),to=Bow.displacement(board,e,actors,d,hit.push);
       if(from.x!==to.x||from.y!==to.y){e.position=to;e.attack=null;e.intent='recover';moves.push({uid:e.id,from,to});}
     }
     const hits=[{enemyId:e.id,cell:point(hit.cell),damage,shieldDamage:0,remainingHealth:e.battleHealth,defeated:e.battleHealth===0}];
     const result={skillId:sk.id,skillName:sk.name,origin:positions[hit.owner],target:point(hit.cell),cost:0,hits,visualMoves:moves.map(m=>({enemyId:m.uid,from:m.from,to:m.to})),effectCells:[point(hit.cell)],totalDamage:damage,visualVersion:2,bowTrigger:true,tick,
       weaponTimeline:Bow.timeline({aim:hit.cell,cells:[hit.cell]},sk,positions[hit.owner],[{uid:e.id,cell:hit.cell,damage}],moves,'trigger')};
     events=[...events,{id:hit.castId+':'+e.id+':'+tick,uid:hit.owner,tick,result,beforeEnemies:[prior]}].slice(-16);
     if(!e.battleHealth){
       const snapshot={...room,battleAppliedTick:tick,enemies:[prior],members,manualExp:ledger,dungeonProgress:progress};
       progress=Objectives.combatProgress(snapshot,[],hit.owner);
       const xp=Progress.recordKills(snapshot,{enemies:[],result},hit.owner,sk.id);if(xp)ledger=xp.ledger;
     }
   }
   return e;
 }
 function patch(tick,other={}){
   state=Bow.timed(state,tick,10);
   // Merge XP deltas from the independent gravity clock without replacing
   // either source's committed award. Guardian can only be removed once.
   let merged=other.manualExp||room.manualExp;
   if(ledger!==room.manualExp){
     merged={...(merged||{})};
     for(const [uid,totals] of Object.entries(ledger||{})){
       merged[uid]={...(merged[uid]||{})};
       for(const [id,value] of Object.entries(totals)){
         const delta=value-(room.manualExp?.[uid]?.[id]||0);
         if(delta>0)merged[uid][id]=Math.min(1000000,(merged[uid][id]||0)+delta);
       }
     }
   }
   return {bowState:state,bowEvents:events,...(progress!==room.dungeonProgress?{dungeonProgress:progress}:{}),
     ...(merged!==room.manualExp?{manualExp:merged,manualProgressSession:room.manualProgressSession||room.assembledAtMs}:{})};
 }
 return {step,patch};
}
module.exports={create};
