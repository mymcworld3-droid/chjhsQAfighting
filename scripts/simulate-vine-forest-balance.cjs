'use strict';
// Reproducible heuristic playthroughs, not human playtest data.
// Run: node scripts/simulate-vine-forest-balance.cjs
const R=require('../public/cultivation/tactical-rules.js'),W=require('../public/cultivation/weapon-dungeon-rules.js'),M=require('../public/cultivation/manual-rules.js');
const builds=[
 {name:'sword',skills:['wind-slash','flight-slash'],books:['sword-wind','sword-flight']},
 {name:'totem',skills:['rock-fist','dragon-strike'],books:['body-rock','body-dragon']},
 {name:'bow',skills:['bow-cloud-pierce','bow-mountain-push'],books:['bow-cloud','bow-mountain']}
];
const profiles=[{name:'fragile',base:1.2,hp:.65,stars:0},{name:'standard',base:1,hp:1,stars:0},{name:'refined',base:.9,hp:1.25,stars:5}];
function simulate(){
 const now=Date.UTC(2026,11,8),results=[];
 for(let d=0;d<6;d++)for(const [bi,build] of builds.entries())for(const profile of profiles)for(const accuracy of [.5,.75,1])for(const strategy of ['direct','avoid']){
  const base=Math.round((200+25*d)*profile.base),equipment=build.books.map(id=>M.weaponStats(id,profile.stars));
  const atk=base+equipment.reduce((n,w)=>n+w.attack,0),maxHp=Math.round((800+150*d)*profile.hp)+equipment.reduce((n,w)=>n+w.maxHp,0);
  let s=R.create({id:'sim',players:[{uid:'hero',atk,enemyScaleAttack:base,maxHp,manualSkills:build.skills,manualWeaponIds:build.books,manualWeaponMode:true,manualRulesVersion:4,manualBaseAttack:base,manualBaseMaxHp:maxHp,manualRefinements:Object.fromEntries(build.books.map(id=>[id,profile.stars]))}],trial:{seed:'sim-'+bi,weaponDungeon:{id:W.VINE_ID,difficulty:d}},now});
  if(s.actors[0].manualSkills.length!==build.skills.length)throw Error('Unavailable loadout '+build.name);
  let turns=0,ans=0,stuck=0,actions=0;
  const apply=cmd=>{try{s=R.apply(s,'hero',cmd,now);actions++;return true;}catch(error){if(error.status!==409)throw error;return false;}};
  while(s.status==='active'&&turns<18){
   turns++;
   for(let j=0;j<2&&s.status==='active';j++){const correct=Math.floor((ans+1)*accuracy)>Math.floor(ans*accuracy);s=R.answer(s,'hero',correct,now);ans++;}
   for(let k=0;k<5&&s.status==='active';k++){
    let h=s.actors[0],boss=s.actors[1],danger=R.forestDanger(s),choices=[];
    const dist=p=>Math.min(...R.footprint(boss).map(q=>R.dist(p,q)));
    const enemies=s.actors.filter(a=>a.bot&&R.alive(a));
    if(strategy==='avoid'&&danger.has(R.key(h))){
     const safe=R.moveCells(s,h).filter(p=>!danger.has(R.key(p))).sort((a,b)=>dist(a)-dist(b)||a.cost-b.cost);
     if(safe.length&&apply({type:'move',x:safe[0].x,y:safe[0].y}))continue;
    }
    if(h.attacks<R.attackLimit(h))for(const id of h.manualSkills){
     const sk=R.manualSkillFor(h,id);if(!sk||R.techniqueCost(h,sk,s)>h.stamina)continue;
     for(const p of R.aimCells(s,h,sk)){
      const cells=R.skillCells(s,h,sk,p);let score=0;
      for(const e of enemies)if(R.footprint(e).some(q=>cells.some(c=>R.key(c)===R.key(q))))score+=(e===boss?10:1)*(sk.power||1);
      if(score)choices.push({id,p,score});
     }
    }
    choices.sort((a,b)=>b.score-a.score);let did=false;
    for(const c of choices)if(apply({type:'manual',skillId:c.id,x:c.p.x,y:c.p.y})){did=true;break;}
    if(did)continue;
    h=s.actors[0];
    const moves=R.moveCells(s,h).filter(p=>strategy==='direct'||!danger.has(R.key(p))).sort((a,b)=>dist(a)-dist(b)||a.cost-b.cost);
    const dest=moves.find(p=>dist(p)<dist(h));if(dest&&apply({type:'move',x:dest.x,y:dest.y}))continue;
    if(strategy==='avoid'&&danger.has(R.key(h))&&h.attacks<R.attackLimit(h))apply({type:'guard'});
    if(!R.moveCells(s,h).length&&h.stamina>=2)stuck++;break;
   }
   if(s.status==='active'&&!apply({type:'end'}))throw Error('End failed');
  }
  results.push({d,build:build.name,profile:profile.name,base,atk,maxHp,accuracy,strategy,win:s.winner==='player',status:s.status,turns,hp:s.actors[0].hp,stuck,actions});
 }
 return results;
}
function summarize(results){
 const row=a=>({n:a.length,wins:a.filter(r=>r.win).length,losses:a.filter(r=>r.status==='finished'&&!r.win).length,capped:a.filter(r=>r.status==='active').length,meanTurns:+(a.reduce((n,r)=>n+r.turns,0)/a.length).toFixed(2),stuck:a.reduce((n,r)=>n+r.stuck,0)});
 return {total:row(results),tiers:Array.from({length:6},(_,d)=>({realm:W.DIFFICULTIES[d].name,...row(results.filter(r=>r.d===d))})),builds:builds.map(b=>({name:b.name,...row(results.filter(r=>r.build===b.name))})),profiles:profiles.map(p=>({name:p.name,...row(results.filter(r=>r.profile===p.name))})),strategies:['direct','avoid'].map(strategy=>({strategy,...row(results.filter(r=>r.strategy===strategy))})),accuracy:[.5,.75,1].map(accuracy=>({accuracy,...row(results.filter(r=>r.accuracy===accuracy))}))};
}
module.exports={simulate,summarize};
if(require.main===module)console.log(JSON.stringify(summarize(simulate()),null,2));
