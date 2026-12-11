import './bow-weapon-catalog.js';
import './manual-rules.js?v=20261129-skill-balance-v2';
import {skillArt,bookArt} from './manual-art.js';
import './tactical-rules.js?v=20261206-stage5-near-death-v1';
import {TacticalRenderer} from './tactical-renderer.js?v=20261211-qingyun-theme-v4';
import './launch-weapon-skins.js';

const R=globalThis.QATactical,Manuals=globalThis.QAManuals;
const uid='practice-player',canvas=document.getElementById('battle');
// Report the loaded painter API rather than just the HTML build tag.
const vfxVersion=document.getElementById('vfx-version');
const W=globalThis.QAWeaponEffects;
if(vfxVersion){const ready=typeof W?.drawTimeScars==='function'&&W.TIME_SCAR_MS?.['time-union']===2600;
  vfxVersion.textContent=ready?'歲輪直線特效 V1':'特效版本未同步';
  vfxVersion.dataset.ready=String(ready);
}
const $=selector=>document.querySelector(selector);
const controls=['#school','#skill','#reset','#reset-view','#next-turn','#cast-self','#free-cast','#demo'];
const hints={
  cast:'點擊紅色或金色格子施放招式。飛劍可再次施放來移動。',
  hero:'點擊空格放置角色。',
  monster:'點擊空格放置靈獸，再點靈獸可移除。',
  block:'點擊空格放置障礙，再點障礙可移除。'
};
// Keep every weapon-specific skill ID, including shared moves with different power.
const search=globalThis.location?.search?new URLSearchParams(globalThis.location.search):null;
const previewSkin=search?.get('skin');
const {SKINS,SKIN_NAMES,SKIN_WEAPONS}=globalThis.QALaunchWeaponSkins;
const skinSlot=value=>typeof value==='string'&&value.startsWith('skin:')&&Object.hasOwn(SKINS,value.slice(5))?value.slice(5):null;
const previewBook=slot=>slot?SKIN_WEAPONS[SKINS[slot]]:null;
const skillMatchesOption=(skill,value)=>{
  const slot=skinSlot(value);
  return slot?skill.manualId===previewBook(slot).id:skill.school===value;
};
const bowBooks=globalThis.QABowCatalog?.BOOKS||[];
const books=[...new Map([...Manuals.BOOKS,...bowBooks,...(search?.has('launch')?[Manuals.LAUNCH_WEAPON]:[])].map(b=>[b.id,b])).values()],techniques=books.flatMap(book=>book.skills);
const bookFor=sk=>books.find(b=>b.id===sk.manualId);
const isBow=sk=>sk.school==='bow';
const skillFor=(player,sk)=>isBow(sk)?R.bowPracticeSkill(sk.id):R.manualSkillFor(player,sk.id);
const castSkill=(battle,sk,aim,first=null)=>isBow(sk)?R.bowPracticeCast(battle,uid,sk.id,aim,first):R.apply(battle,uid,{type:'manual',skillId:sk.id,...aim,...(first?{first}:{})});
const bowDescription=sk=>{const parts=[sk.kind==='trap'||sk.kind==='guard'?'觸發傷害 '+Math.round(sk.power*100)+'%':'總傷害 '+Math.round(sk.power*100)+'% 攻擊力'];if(sk.kind==='trap'&&sk.initialPower!=null){parts[0]='直接命中 '+Math.round(sk.initialPower*100)+'% · 伏擊 '+Math.round(sk.triggerPower*100)+'%（同敵一次）';}if(sk.soloBonus)parts.push('僅命中一敵 +'+Math.round(sk.soloBonus*100)+'%');if(sk.minRange)parts.push('最短射程 '+sk.minRange+' 格');if(sk.pierce)parts.push('可穿牆');if(sk.selfBack)parts.push('後撤 '+sk.selfBack+' 格');if(sk.push)parts.push('擊退 '+sk.push+' 格');if(sk.pull)parts.push('牽引 '+sk.pull+' 格');if(sk.side)parts.push('選擇左右橫移 '+sk.side+' 格');if(sk.kind==='crosswave')parts.push('以引力星核為中心 · 四向寬三格 · 每向六格 · 單次命中');if(sk.groupPull)parts.push('聚怪後爆發');if(sk.hits)parts.push(sk.hits+' 段');if(sk.slow)parts.push('緩速');if(sk.staminaLoss)parts.push('扣除 '+sk.staminaLoss+' 體力');if(sk.duration)parts.push('持續 '+sk.duration+' 回合');if(sk.zone==='line')parts.push('每格額外消耗 1 體力');if(sk.kind==='trap'||sk.zone==='field')parts.push('中斷自主移動');if(sk.mark)parts.push('追月印記');if(sk.kind==='guard')parts.push('敵人進入警戒區反擊一次');if(sk.distanceBonus)parts.push('超過 '+sk.minRange+' 格後每格 +'+Math.round(sk.distanceBonus*100)+'%，有印記 +'+Math.round(sk.markBonus*100)+'%，上限 '+Math.round((sk.power+sk.distanceBonus*(sk.range-sk.minRange)+sk.markBonus)*100)+'%');return parts.join(' · ');};
let chosen=techniques[0],tool='cast',state,renderer,nextBeast=0,selection=null,battleSerial=0;
const hero=()=>state.actors.find(actor=>actor.uid===uid);
const announce=text=>{$('#message').textContent=text;};
function previewStats(){
  const host=typeof window==='object'?window:globalThis;
  for(const context of [host,host.parent,host.opener]){
    try{const stats=context?.getCombatStats?.();if(stats)return stats;}catch(_){}
  }
  return {attack:200,maxHp:20000};
}
function newBattle(){
  const stats=previewStats();
  const battle=R.create({id:'manual-practice-'+Date.now()+'-'+(++battleSerial),mode:'pve',players:[{
    uid,name:'修士',atk:stats.attack,maxHp:stats.maxHp,trainingAccessScore:1920,manualSkills:[chosen.id],
    manualWeaponMode:true,manualRulesVersion:4,manualWeaponIds:[null,null]
  }]});
  battle.width=isBow(chosen)?15:11;battle.height=isBow(chosen)?11:9;battle.ground=Array(battle.width*battle.height).fill(0);battle.blocks=[];
  const player=battle.actors[0];Object.assign(player,{x:3,y:4,stamina:10});
  battle.actors=[player,...[[6,3],[6,4],[6,5],[8,4]].map(([x,y],index)=>
    R.actor({uid:'practice-beast-'+index,name:'靈獸',team:'monster',bot:true,
      species:index%2?8:0,atk:50,maxHp:5000,level:1},{x,y}))];
  R.prepareIntents(battle);
  return battle;
}
function refreshControls(){
  if(!state)return;
  const player=hero(),busy=renderer?.isAnimating||false;
  for(const selector of controls)$(selector).disabled=busy;
  if($('#bow-direction'))$('#bow-direction').hidden=!chosen.side||!isBow(chosen)||tool!=='cast';
  for(const id of ['#bow-left','#bow-right'])if($(id))$(id).disabled=busy||!selection?.choosing;
  document.querySelectorAll('[data-tool]').forEach(button=>{
    button.disabled=busy;
    button.setAttribute('aria-pressed',String(button.dataset.tool===tool));
  });
  const focus=R.focusTurns(player);
  $('#actor-status').textContent=`體力 ${player.stamina} / ${R.LIMITS.stamina} · 出手 ${player.attacks} / ${R.attackLimit(player)}`+
    (focus?` · 蓄勢 ${focus} 回合`:'');
  $('#battle-status').textContent=state.status==='finished'?'本場演武已結束，請重置戰場':hints[tool];
  $('#tool-hint').textContent=tool==='cast'&&chosen.kind==='mirror-summon'?'選擇一至三格內的對稱中心，蜃影將出現在對側':tool==='cast'&&chosen.kind==='weave-thread'?'點選第一端點，再點第二端點施放':hints[tool];
  $('#cast-self').hidden=chosen.range!==0||tool!=='cast';
  $('#cast-self').textContent='施放'+chosen.name;
  const slot=skinSlot($('#school').value);
  $('#weapon-name').textContent=slot?SKIN_NAMES[SKINS[slot]]+' · '+bookFor(chosen).name:bookFor(chosen).name;
  $('#cast-self').disabled=busy||state.status!=='active';
  $('#next-turn').disabled=busy||state.status!=='active';
  const glyph=$('#glyph'),art=skillArt(chosen)||bookArt(chosen.manualId);
  glyph.textContent=art?'':isBow(chosen)?'弓':chosen.school==='sword'?'劍':'拳';
  glyph.style.backgroundImage=art?'url(".'+art+'")':'';
  glyph.classList.toggle('has-art',!!art);
  $('#skill-name').textContent=chosen.name;
  $('#skill-stats').textContent=`${chosen.cost} 體力 · ${chosen.unlimited?'無固定射程':chosen.range===0?'自身':chosen.kind==='weave-thread'?'兩端點':chosen.range+' 格'}`;
  $('#skill-description').textContent=isBow(chosen)?bowDescription(chosen):Manuals.descriptionWithDamage(player.atk,R.manualSkillFor(player,chosen.id),
    {flyingSwordReady:!!player.flyingSword});
  if(isBow(chosen)&&chosen.side&&tool==='cast')$('#tool-hint').textContent=selection?.choosing?'已選目標，按左移或右移施放（以射擊方向為準）':'先選射擊目標，再按左移或右移';
}
function render(selected=selection){
  if(!state||!renderer)return;
  renderer.update(state,uid,tool==='cast'?'manual:'+chosen.id:'inspect',selected);
  refreshControls();
}
function setSkill(id){
  const next=techniques.find(skill=>skill.id===id);
  if(!next||!skillMatchesOption(next,$('#school').value))return;
  const changedSchool=isBow(chosen)!==isBow(next);chosen=next;selection=null;
  const copy=changedSchool?newBattle():structuredClone(state);
  copy.actors.find(actor=>actor.uid===uid).manualSkills=isBow(chosen)?[]:[chosen.id];
  copy.revision++;
  state=copy;
  setTool('cast');
  announce('');
}
function updateSkillOptions(){
  const school=$('#school').value,select=$('#skill');
  const slot=skinSlot(school);
  renderer.practiceSkin=slot;
  const available=techniques.filter(item=>skillMatchesOption(item,school));
  select.replaceChildren(...available.map(skill=>{
    const option=document.createElement('option');option.value=skill.id;option.textContent=(slot?SKIN_NAMES[SKINS[slot]]:bookFor(skill).name)+' · '+skill.name;return option;
  }));
  $('#skill-count').textContent=available.length+' 招';
  if(available.length)setSkill(available[0].id);
}
function setTool(value){
  tool=value;selection=null;
  render();
}
function prepareCast(){
  const current=structuredClone(state),player=current.actors.find(actor=>actor.uid===uid);
  if($('#free-cast').checked){
    player.stamina=R.LIMITS.stamina;player.attacks=0;player.actions=0;player.cooldowns={};
  }
  return current;
}
// A separate, disposable practice fixture. No gameplay save or combat rule is changed.
function demoBattle(){
  const battle=newBattle(),player=battle.actors[0];
  let positions=[[4,4],[5,3],[6,5],[7,4],[5,4],[7,3],[3,6]];
  if(isBow(chosen)){positions=chosen.kind==='fan'?[[5,2],[6,4],[5,6]]:chosen.kind==='guard'?[[6,4],[7,5]]:chosen.kind==='trap'?[[8,4],[8,5]]:chosen.id==='bow-moon-distance'?[[11,4]]:[[7,4],[7,3],[7,5],[8,4]];if(chosen.id==='bow-star-side')positions=[[7,4],[7,3],[8,5],[9,5]];if(chosen.kind==='crosswave')positions=[[5,4],[6,3],[7,2],[7,6],[10,4]];}
  if(chosen.kind==='flying-sword')positions.splice(0,1);
  if(chosen.kind==='mirror-swap')positions.splice(3,1); // keep symmetric landing free
  if(chosen.kind==='gravity-crash'||chosen.kind==='gravity-core')positions.splice(0,1);
  battle.actors=[player,...positions.map(([x,y],i)=>R.actor({
    uid:'demo-beast-'+i,name:'演武靈獸',team:'monster',bot:true,species:i%2?8:0,
    atk:50,maxHp:5000,level:1},{x,y}))];
  if(['prism-reflect','prism-scatter'].includes(chosen.kind))battle.blocks=[{x:8,y:4,kind:'stone'}];
  const board={width:battle.width,height:battle.height,blocked:p=>R.blocked(battle,p)};
  const add=(type,position)=>{
    battle.weaponObjects=globalThis.QAWeaponObjects.add(battle.weaponObjects,{
      type,position,board,ownerUid:uid,generatedAt:0,...(type==='core'&&chosen.kind==='crosswave'?{sourceSkillId:'bow-star-side'}:{}),occupied:p=>!!R.at(battle,p)});
  };
  if(['weave-thread','weave-domain'].includes(chosen.kind)){
    add('mark',{x:4,y:2});add('mark',{x:7,y:5});add('mark',{x:5,y:6});
  }
  if(chosen.kind==='mirror-swap'||chosen.kind==='mirror-strike')battle.weaponObjects=globalThis.QAWeaponObjects.add(battle.weaponObjects,{type:'mirror',center:{x:5,y:4},board,ownerUid:uid,generatedAt:0});
  if(['time-double','time-union'].includes(chosen.kind)){
    add('echo',{x:3,y:2});add('echo',{x:3,y:6});
    if(chosen.kind==='time-union')add('echo',{x:6,y:4});
  }
  if(chosen.kind==='gravity-crash')add('core',{x:4,y:4});
  if(chosen.kind==='crosswave')add('core',{x:7,y:4});
  if(chosen.id==='bow-moon-distance')battle.bowState=globalThis.QABowRules.applyMark(undefined,uid,battle.actors[1].uid,2);
  if(chosen.id==='bow-cloud-pierce')battle.blocks=[{x:5,y:4,kind:'stone'}];
  R.prepareIntents(battle);
  return battle;
}
function demonstrate(){
  if(renderer.isAnimating)return;
  try{
    // The demo control sits below the board on phones. Return the actual
    // animation to the visible viewport before starting its wall clock.
    const bounds=canvas.getBoundingClientRect?.();
    const viewport=globalThis.innerHeight;
    if(bounds&&viewport&&(bounds.top<0||bounds.bottom>viewport)){
      canvas.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});
    }
    state=demoBattle();selection=null;tool='cast';render();
    const player=hero(),plan=R.skillPreviewPlan(state,player,skillFor(player,chosen));
    const choices=Object.values(chosen.kind==='weave-thread'?plan.byPair||{}:plan.byAim)
      .filter(p=>p.valid);
    const hitScore=p=>p.hits.reduce((sum,h)=>sum+h.damage,0);
    // Prefer the wall-facing ray in reflection/scatter demos; otherwise use
    // the real preview's highest-hit legal aim, with area as a tie breaker.
    const wallAim=['prism-reflect','prism-scatter'].includes(chosen.kind)&&
      choices.find(p=>p.aim.x===4&&p.aim.y===4);
    const trapAim=chosen.id==='bow-trap-single'&&choices.find(p=>p.aim.x===6&&p.aim.y===4);
    const best=wallAim||trapAim||choices.sort((a,b)=>hitScore(b)-hitScore(a)||b.cells.length-a.cells.length)[0];
    if(!best)throw new Error(plan.reason||'目前沒有合法的演示目標');
    state=castSkill(state,chosen,best.aim,best.first||null);
    render();announce('已演示 '+chosen.name+'，可再次演示或自由配置戰場。');
  }catch(error){announce(error.message);}
}
function castAt(point){
  if(state.status!=='active'){announce('請先重置戰場。');return;}
  try{
    const current=prepareCast();
    let first=null;
    if(isBow(chosen)&&chosen.side){
      const plan=R.skillPreviewPlan(current,current.actors.find(a=>a.uid===uid),chosen);
      if(!plan.byAim[R.key(point)])throw new Error('請選擇合法弓箭目標');
      selection={...point,choosing:true};announce('選擇左移或右移');render();return;
    }
    if(chosen.kind==='weave-thread'){
      const plan=R.skillPreviewPlan(current,current.actors.find(a=>a.uid===uid),chosen);
      const choice=globalThis.QAWeaveRules.choose(plan,selection,point);
      selection=choice.selection;announce(choice.reason||'');
      if(!choice.confirm){render();return;}
      first=selection.first;
    }
    state=castSkill(current,chosen,point,first);selection=null;
    announce('');
    render();
  }catch(error){announce(error.message);}
}
function castSide(sign){
  if(!selection?.choosing||!chosen.side||renderer.isAnimating)return;
  try{
    const aim={x:selection.x,y:selection.y},current=prepareCast(),player=current.actors.find(a=>a.uid===uid);
    const d={x:Math.sign(aim.x-player.x),y:Math.sign(aim.y-player.y)};
    const first={x:aim.x-d.y*sign,y:aim.y+d.x*sign};
    state=castSkill(current,chosen,aim,first);selection=null;announce('');render();
  }catch(error){announce(error.message);}
}
function editAt(point){
  const copy=structuredClone(state),player=copy.actors.find(actor=>actor.uid===uid);
  const actor=R.at(copy,point),block=copy.blocks.find(item=>R.key(item)===R.key(point));
  if(globalThis.QAGravityRules?.blocks(copy.weaponObjects,point)){announce('此格已有引力星核，無法放置。');return;}
  if(tool==='hero'){
    if(block||actor&&actor.uid!==uid){announce('此格已有靈獸或障礙。');return;}
    Object.assign(player,point);
  }else if(tool==='monster'){
    if(block||actor?.uid===uid){announce('此格已有角色或障礙。');return;}
    if(actor)copy.actors=copy.actors.filter(item=>item.uid!==actor.uid);
    else copy.actors.push(R.actor({uid:'placed-beast-'+(++nextBeast),name:'靈獸',
      team:'monster',bot:true,species:0,atk:50,maxHp:5000,level:1},point));
  }else if(tool==='block'){
    if(actor){announce('此格已有角色或靈獸。');return;}
    if(block)copy.blocks=copy.blocks.filter(item=>R.key(item)!==R.key(point));
    else copy.blocks.push({...point,kind:'stone'});
  }
  copy.revision++;
  if(copy.status==='active')R.prepareIntents(copy);
  state=copy;announce('');render();
}
function onTile(point){
  if(tool==='cast')castAt(point);
  else editAt(point);
}
function start(){
  state=newBattle();
  renderer=new TacticalRenderer(canvas,onTile,refreshControls,undefined,undefined,'.');
  renderer.practiceSkin=null;
  $('#school').addEventListener('change',updateSkillOptions);
  $('#skill').addEventListener('change',event=>setSkill(event.target.value));
  document.querySelectorAll('[data-tool]').forEach(button=>button.addEventListener('click',()=>setTool(button.dataset.tool)));
  $('#demo').addEventListener('click',demonstrate);
  $('#bow-left')?.addEventListener('click',()=>castSide(-1));
  $('#bow-right')?.addEventListener('click',()=>castSide(1));
  $('#cast-self').addEventListener('click',()=>castAt({x:hero().x,y:hero().y}));
  $('#reset').addEventListener('click',()=>{
    state=newBattle();selection=null;announce('');render();
  });
  $('#reset-view').addEventListener('click',()=>renderer.resetView());
  $('#next-turn').addEventListener('click',()=>{
    try{state=R.apply(state,uid,{type:'end'});announce('');render();}
    catch(error){announce(error.message);}
  });
  updateSkillOptions();
  // Shareable preset URLs use the real demo rather than a second VFX renderer.
  if(search){
    const slot=Object.hasOwn(SKINS,previewSkin)?previewSkin:null;
    const requested=techniques.find(sk=>sk.id===search.get('skill'));
    const preset=requested||books.find(book=>book.id===previewBook(slot)?.id)?.skills[0];
    if(preset){
      const value=slot&&skillMatchesOption(preset,'skin:'+slot)?'skin:'+slot:preset.school;
      $('#school').value=value;updateSkillOptions();$('#skill').value=preset.id;setSkill(preset.id);
      if(search.get('demo')==='1')demonstrate();
    }
  }
}
start();
