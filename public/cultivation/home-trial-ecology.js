/* Home thumbnail is derived from the server-confirmed trial terrain or
   the same deterministic stage-layout generator; never invent a stage. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QAHomeTrialEcology=api;
})(globalThis,()=>{
  'use strict';
  const SCENES=Object.freeze({
    0:Object.freeze({id:'bamboo',name:'竹影溪谷',image:'assets/home-v2/portal-bamboo.webp',smallImage:'assets/home-v2/portal-bamboo-320.webp',filter:'bamboo'}),
    13:Object.freeze({id:'desert',name:'荒漠殘垣',image:'assets/home-v2/portal-desert.webp',smallImage:'assets/home-v2/portal-desert-320.webp',filter:'desert'}),
    14:Object.freeze({id:'snow',name:'雪嶺險徑',image:'assets/home-v2/portal-snow.webp',smallImage:'assets/home-v2/portal-snow-320.webp',filter:'snow'}),
    2:Object.freeze({id:'water',name:'碧水庭苑',image:'assets/home-v2/portal-water.webp',smallImage:'assets/home-v2/portal-water-320.webp',filter:'water'}),
    16:Object.freeze({id:'ruins',name:'古陣遺墟',image:'assets/home-v2/portal-ruins.webp',smallImage:'assets/home-v2/portal-ruins-320.webp',filter:'ruins'})
  });
  const DEFAULT=Object.freeze({id:'preview',name:'問道試煉',image:'assets/home-v2/portal-bamboo.webp',smallImage:'assets/home-v2/portal-bamboo-320.webp',filter:'bamboo'});
  const SAFE_MAPPINGS=Object.freeze({courtyard:2,bamboo:0,ruins:16});
  const KINDS=Object.freeze({elimination:'討伐',defense:'鎮守',sealing:'封印',boss:'首領'});
  function knownTerrain(terrain){
    return terrain!==null&&terrain!==undefined&&terrain!==''&&Object.hasOwn(SCENES,Number(terrain));
  }
  function resolveFromTerrain(terrain,title,stage,kind){
    const item=knownTerrain(terrain)?SCENES[Number(terrain)]:DEFAULT;
    const stageNumber=Number.isSafeInteger(Number(stage))&&Number(stage)>0?Number(stage):null;
    return Object.freeze({...item,name:String(title||item.name).slice(0,40),stage:stageNumber,kind:stageNumber&&Object.hasOwn(KINDS,kind)?kind:null});
  }
  function fromBattle(state){
    if(state?.mode!=='pve'||!state?.trial)return null;
    // Ground biome is authoritative even when the grid shape is courtyard/bamboo/ruins.
    const terrain=state.trial.terrain;
    const kind=state.trial.mode??state.objective?.type;
    if(knownTerrain(terrain))
      return resolveFromTerrain(terrain,state.trial.title,state.trial.stage,kind);
    if(knownTerrain(state.terrain))
      return resolveFromTerrain(state.terrain,state.trial.title,state.trial.stage,kind);
    return resolveFromTerrain(Object.hasOwn(SAFE_MAPPINGS,state.map)?SAFE_MAPPINGS[state.map]:undefined,state.trial.title,state.trial.stage,kind);
  }
  function fromProgress(progress,rules){
    if(!progress?.seed||!Number.isInteger(Number(progress.stage))||Number(progress.stage)<1||!rules?.stageLayout)return null;
    try{
      const layout=rules.stageLayout(String(progress.seed),Number(progress.stage),Number(progress.layoutVersion)||2);
      return resolveFromTerrain(layout.terrain,layout.title,layout.stage);
    }catch(_){return null;}
  }
  return Object.freeze({SCENES,DEFAULT,KINDS,fromBattle,fromProgress,resolveFromTerrain});
});
