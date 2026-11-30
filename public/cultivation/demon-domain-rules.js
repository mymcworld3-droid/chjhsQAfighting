/* Isolated, non-rewarding local exploration; no question or persistence calls. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QADemonDomain=api;
})(globalThis,()=>{
  'use strict';
  const WIDTH=36,HEIGHT=26,MAX_STAMINA=10;
  const SAFE_ZONE=Object.freeze({x:0,y:11,width:5,height:5});
  const SPAWN=Object.freeze({x:2,y:13});
  const inSafeZone=(s,p)=>!!(s?.demonDomain&&s.safeZone&&p&&p.x>=s.safeZone.x&&p.x<s.safeZone.x+s.safeZone.width&&p.y>=s.safeZone.y&&p.y<s.safeZone.y+s.safeZone.height);
  function create(R,M,{uid,name,gender,stats={},manualState,id}){
    const normalized=M.weaponize(manualState);
    const manualSkills=[...normalized.equipped];
    const equipment=M.equippedWeaponStats(normalized);
    const baseAttack=stats.baseAttack??stats.attack??200,baseMaxHp=stats.baseMaxHp??stats.maxHp??1000;
    const player={uid,name,gender,atk:baseAttack+equipment.attack,maxHp:baseMaxHp+equipment.maxHp,
      enemyScaleAttack:baseAttack,manualBaseAttack:baseAttack,manualBaseMaxHp:baseMaxHp,
      manualEquipmentAttack:equipment.attack,manualEquipmentMaxHp:equipment.maxHp,
      manualWeaponMode:true,manualRulesVersion:4,manualWeaponIds:[...normalized.weaponIds],manualSkills,
      manualSkillLevels:Object.fromEntries(manualSkills.map(k=>[k,M.levelForExp(normalized.books[M.BY_SKILL[k].manualId]?.exp)])),
      manualRefinements:Object.fromEntries(Object.entries(normalized.books).map(([k,v])=>[k,M.refinementFor(v)]))};
    const s=R.create({id,players:[player]});
    s.demonDomain=true;s.width=WIDTH;s.height=HEIGHT;s.safeZone={...SAFE_ZONE};s.respawnPoint={...SPAWN};s.deaths=0;
    s.blocks=[];s.actors=[s.actors[0]];
    Object.assign(s.actors[0],{...SPAWN,stamina:MAX_STAMINA});
    // Sparse broken walls leave multiple open routes in every region.
    for(const x of [9,18,27])for(let y=2;y<HEIGHT-2;y++)
      if(y%7!==2&&y%7!==3&&y!==13&&y!==14)s.blocks.push({x,y,kind:'rock'});
    const positions=[[6,13],[6,5],[6,21],[12,6],[13,15],[13,22],[16,3],[16,19],[21,6],[21,14],[21,22],[25,10],[30,4],[30,14],[30,23],[33,8],[33,19]];
    const species=[0,8,18,0,8,0,18,8,0,18,8,0,18,0,8,18,8];
    for(let i=0;i<positions.length;i++){
      const [x,y]=positions[i],profile=R.monsterProfile(species[i]);
      s.actors.push(R.actor({uid:'demon-beast-'+i,name:profile.name,bot:true,team:'monster',species:species[i],
        atk:Math.round(baseAttack*(.35+.05*(i%3))),maxHp:Math.round(baseAttack*(2.6+.4*(i%3))),level:1},{x,y}));
    }
    R.prepareIntents(s);return s;
  }
  function replenish(state,elapsedSeconds){
    if(!state?.demonDomain||state.status!=='active'||!Number.isSafeInteger(elapsedSeconds)||elapsedSeconds<=0)return state;
    const hero=state.actors[0],stamina=Math.min(MAX_STAMINA,hero.stamina+elapsedSeconds);
    if(stamina===hero.stamina)return state;
    return {...state,actors:[{...hero,stamina},...state.actors.slice(1)]};
  }
  function respawn(R,state,now=Date.now()){
    if(!state?.demonDomain||state.status!=='finished'||R.alive(state.actors[0]))return state;
    const s=JSON.parse(JSON.stringify(state)),old=s.actors[0];
    s.actors[0]=R.actor({...old,shield:0},s.respawnPoint);
    Object.assign(s.actors[0],{stamina:MAX_STAMINA,turns:old.turns});
    s.effects=[];delete s.weaponObjects;
    s.status='active';s.winner=null;s.finishReason='';s.turnUid=old.uid;
    s.turnStartedAtMs=now;s.updatedAtMs=now;s.deadlineMs=0;
    s.deaths=(s.deaths||0)+1;s.revision++;
    R.prepareIntents(s);return s;
  }
  return Object.freeze({WIDTH,HEIGHT,MAX_STAMINA,SAFE_ZONE,SPAWN,inSafeZone,create,replenish,respawn});
});
