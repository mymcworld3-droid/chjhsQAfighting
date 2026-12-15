import './weapon-presentation.js';
import './weapon-dungeon-rules.js';
import './training-access-rules.js';
import {authenticatedMainFetch,getMainUser} from './data/project-repository.js';
import {weaponDungeonTicketMarkup} from './spirit-stone-ui.js?v=20261125-stone-reward-icon-v2';
const access=globalThis.QATrainingAccessRules;
const unlocked=id=>access.activityAllowsAccount(window.getCurrentUserData?.(),getMainUser()?.uid,id);
function requireActivity(id){if(unlocked(id))return true;window.showToast?.(access.activityMessage(id));return false;}
let panel=null,data=null,loading=false,serial=0,trigger=null,selectedId=null,selectedTier=0,atlasScroll=0,detailOpening=false,atlasOpening=false;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const catalog=()=>Array.isArray(data?.dungeons)?data.dungeons:[];
const selected=()=>catalog().find(d=>d.id===selectedId);
const activeId=()=>data?.active?.dungeonId||data?.dungeonId;
const isResume=(d,i)=>data?.active&&activeId()===d.id&&data.active.difficulty===i;
const canEnter=(d,t)=>!loading&&t&&(isResume(d,t.index)||(!d.locked&&!t.locked&&!data.active&&data.tickets>0));
const theme=d=>d.theme==='stone'?' wd-stone':d.theme==='desert'?' wd-desert':d.theme==='forest'?' wd-forest':'';
function ensureStyle(){
  if(!document.getElementById('weapon-dungeons-style')){const link=document.createElement('link');link.id='weapon-dungeons-style';link.rel='stylesheet';link.href='/styles/weapon-dungeons.css?v=20261211-living-atlas-v1';document.head.append(link);}
}
function ensure(){
  if(panel)return true;
  const host=document.querySelector('#page-gameplay .gameplay-shell')||document.querySelector('#page-gameplay');
  if(!host)return false;
  ensureStyle();
  panel=document.createElement('section');panel.id='weapon-dungeons-panel';panel.setAttribute('aria-labelledby','weapon-dungeons-title');panel.hidden=true;host.append(panel);
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-wd-close]')){hidePanel();return;}
    if(event.target.closest('[data-wd-back]')){hidePanel();return;}
    if(loading||!data)return;
    const button=event.target.closest('[data-wd-difficulty]');
    if(button&&selected()){selectDifficulty(Number(button.dataset.wdDifficulty));return;}
    const start=event.target.closest('[data-wd-enter]');
    if(start&&!start.disabled&&selected())void enter(selectedTier);
  });

  return true;
}
function showPanel(){
  const page=document.getElementById('page-gameplay');
  if(panel.hidden)atlasScroll=page?.scrollTop||0;
  panel.hidden=false;panel.parentElement?.setAttribute('data-wd-open','true');
}
function hidePanel(restoreFocus=true){
  if(detailOpening||atlasOpening){serial++;detailOpening=false;atlasOpening=false;}
  if(!panel||panel.hidden)return;
  if(loading){serial++;loading=false;}
  panel.hidden=true;panel.removeAttribute('data-wd-entering');panel.parentElement?.removeAttribute('data-wd-open');
  if(restoreFocus){
    const page=document.getElementById('page-gameplay');
    if(atlas&&page)page.scrollTop=atlasScroll;
    const focus=trigger?.isConnected!==false&&trigger?.closest?.('[data-atlas-dungeon]')?trigger:
      atlas?atlas.querySelector?.('[data-atlas-dungeon]')||trigger:trigger;
    focus?.focus?.({preventScroll:true});
  }
}
const count=d=>d.difficulties.filter(t=>Number(d.clears[t.index])>0).length;
const traits=d=>'<div class="wd-traits">'+d.traits.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>';
function sceneHero(d){
  return `<section class="wd-hero${theme(d)}"><img class="wd-island" src="${esc(islandArt(d.id))}" alt="" draggable="false"><div class="wd-scene-caption"><small>${esc(d.subtitle)} · 單人挑戰</small><h3>${esc(d.name)}</h3>${traits(d)}<div class="wd-bonus"><i class="fa-solid fa-bolt" aria-hidden="true"></i> ${esc(d.bonus)}</div></div></section>`;
}
function detail(d){
  return `<div class="wd-expedition">${sceneHero(d)}<section class="wd-preparation" aria-label="挑戰準備">
  <div class="wd-section-heading"><h3>選擇挑戰境界</h3><span>已征服 ${count(d)} / ${d.difficulties.length}</span></div>
  <div class="wd-difficulties" role="group" aria-label="選擇副本難度" style="--wd-selected-index:${selectedTier}"><span class="wd-difficulty-selection" aria-hidden="true"></span>${d.difficulties.map(t=>{
    const resume=isResume(d,t.index),cleared=Number(d.clears[t.index])||0;
    const badge=globalThis.QAWeaponPresentation.difficultyState({locked:t.locked,clears:cleared,resume});
    return `<button type="button" data-wd-difficulty="${t.index}" data-qy-difficulty="${badge.key}" class="${t.index===selectedTier?'active ':''}${t.locked?'locked':''}" aria-pressed="${t.index===selectedTier}" ${loading?'disabled':''}><i class="fa-solid ${t.locked?'fa-lock':cleared?'fa-circle-check':resume?'fa-play':'fa-diamond'}" aria-hidden="true"></i><strong>${globalThis.QAWeaponPresentation.realmMarkup(t.name,{kind:'difficulty'})}</strong><small>${esc(resume?'續戰':t.locked?'未解鎖':cleared?'已通關':'可挑戰')}</small></button>`;
  }).join('')}</div>
  <div class="wd-tier-preview" data-wd-preview aria-live="polite">${tierPreview(d)}</div>
  <details class="wd-intel"><summary>秘境情報與掉落規則</summary><p>${esc(d.description)}</p><ol>${d.tactics.map(t=>'<li>'+esc(t)+'</li>').join('')}</ol><p>通關時擲一次，三種結果互斥。若該階沒有可掉落武器，則不發放。重複武器累計持有數，精煉提升一星（最高五星），不改變原有武器等階。</p></details><div class="wd-action"><button type="button" class="wd-enter" data-wd-enter ${canEnter(d,currentTier(d))?'':'disabled'}>${tierAction(d)}</button></div></section></div>`;
}
const defaultTier=d=>d&&data?.active&&activeId()===d.id&&d.difficulties.some(t=>t.index===data.active.difficulty)?data.active.difficulty:0;
const currentTier=d=>d?.difficulties.find(t=>t.index===selectedTier);
function tierAction(d){
  const t=currentTier(d);
  if(!t)return '選擇挑戰境界';
  if(loading)return '正在進入秘境…';
  if(isResume(d,t.index))return '繼續挑戰';
  if(d.locked)return d.unlockMessage||'先通關尖峰石域一次';
  if(t.locked)return '通過前一難度解鎖';
  if(data.active)return '其他挑戰進行中';
  if(data.tickets<1)return '副本券不足';
  return (Number(d.clears[t.index])?'再次挑戰 · ':'開始挑戰 · ')+weaponDungeonTicketMarkup(1);
}
function rewardGroup(d,realm,chance,next=false){
  const pool=(d.rewardPools??data?.rewardPools)?.[realm],known=Array.isArray(pool);
  const individual=known&&pool.length?chance/pool.length:null;
  const art=globalThis.QAWeaponPresentation.art;
  const items=known?pool.map(book=>{
    const url=art(book.id);
    return '<div class="wd-reward-item" data-wd-reward-id="'+esc(book.id)+'">'+(url?'<img src="'+esc(url)+'" alt="" decoding="async" draggable="false">':'<i class="fa-solid fa-gem" aria-hidden="true"></i>')+'<small>'+esc(book.name)+(d.id==='vine-forest'&&individual!==null?' · '+Number(individual.toFixed(2))+'%':'')+'</small></div>';
  }).join(''):'';
  return '<section class="wd-reward'+(next?' wd-reward-next':'')+'"><div class="wd-reward-label"><small>'+chance+'% '+esc(realm)+'武器</small><b>'+(!known?'掉落池待同步':pool.length?(next?'低一階掉落':'當階掉落'):'此階暫無武器')+'</b></div>'+(items?'<div class="wd-reward-items" aria-label="'+esc(realm)+'可掉落武器">'+items+'</div>':'')+'</section>';
}
function tierPreview(d){
  const t=currentTier(d);
  if(!t)return '';
  const badge=globalThis.QAWeaponPresentation.difficultyState({locked:t.locked,clears:Number(d.clears[t.index])||0,resume:isResume(d,t.index)});
  const pools=d.rewardPools??data?.rewardPools;
  const lower=t.lowerRealm??globalThis.QAWeaponDungeons.lowerRealm(t.name);
  const odds=globalThis.QAWeaponDungeons.dropOdds(t.name,pools),{known,none}=odds;
  return '<div class="wd-preview-title"><strong>可能獲得'+(d.rewardWeaponType==='sword'?' · 僅劍類':d.rewardWeaponType==='bow'?' · 僅弓類':d.rewardWeaponType==='totem'?' · 僅圖騰類':'')+'</strong><small>'+globalThis.QAWeaponPresentation.realmMarkup(t.name,{kind:'difficulty'})+' · '+esc(badge.label)+'</small></div><div class="wd-reward-pair">'+rewardGroup(d,t.name,odds.current)+rewardGroup(d,lower,odds.lower,true)+'</div><small class="wd-no-drop">'+(known?'實際未掉落武器機率 '+none+'%':'基礎未掉落機率 50%（空池時增加）')+'</small>';
}
function selectDifficulty(index){
  const d=selected();
  if(loading||!d?.difficulties.some(t=>t.index===index))return;
  selectedTier=index;
  void preloadDetailArt(data,d,index);
  const picker=panel.querySelector?.('.wd-difficulties');
  picker?.style.setProperty('--wd-selected-index',String(index));
  picker?.querySelectorAll('[data-wd-difficulty]').forEach(button=>{
    const active=Number(button.dataset.wdDifficulty)===index;
    button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
  });
  const preview=panel.querySelector?.('[data-wd-preview]'),action=panel.querySelector?.('[data-wd-enter]');
  if(preview)preview.innerHTML=tierPreview(d);
  if(action){action.disabled=!canEnter(d,currentTier(d));action.innerHTML=tierAction(d);}
}

function paint(message=''){
  const d=selected(),destination=(atlasEntries||globalThis.QAWeaponDungeons?.CATALOG?.filter(entry=>!entry.hidden)||[]).find(entry=>entry.id===selectedId);
  panel.innerHTML=`<header><div class="wd-heading"><button type="button" data-wd-close data-wd-back data-qy-nav-action="back" data-sect-back-source="local" aria-label="返回秘境選擇"><svg class="wd-nav-glyph" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h2 id="weapon-dungeons-title" tabindex="-1">武器秘境</h2></div><details class="wd-tickets"><summary><strong>副本券 ${data?weaponDungeonTicketMarkup(data.tickets):'同步中'}</strong><svg class="wd-info-glyph" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/></svg></summary><span class="wd-ticket-help">每日補發 3 張 · 補發上限 5 張<br>臺灣時間 00:00</span></details></header>
    <div class="wd-body">
    ${data?.active?'<div class="wd-active">已有進行中的挑戰，完成或離場後才能開啟其他挑戰。</div>':''}
    ${!data?(destination?'<div class="wd-expedition wd-loading">'+sceneHero(destination)+'<section class="wd-preparation wd-pending" aria-busy="'+loading+'"><p data-qy-state="'+(loading?'loading':'error')+'">'+(loading?'正在讀取秘境資料…':'秘境資料未能同步，請返回後重新開啟。')+'</p></section></div>':'<p data-qy-state="'+(loading?'loading':'error')+'">'+(loading?'正在讀取秘境資料…':'秘境資料未能同步，請返回後重新開啟。')+'</p>'):d?detail(d):'<p data-qy-state="error">此秘境目前未開放，請返回島嶼選擇。</p>'}
    <p class="wd-message" role="status" aria-live="polite"${message?' data-qy-state="'+(loading?'syncing':'error')+'"':''}>${esc(message)}</p></div>`;

}
async function enter(difficulty){
  const d=selected(),tier=d?.difficulties.find(t=>t.index===difficulty);
  if(!requireActivity('weapon-dungeon')||!d||!canEnter(d,tier))return;
  const account=getMainUser()?.uid,token=++serial;loading=true;panel.setAttribute('data-wd-entering','true');paint('正在進入秘境…');
  try{
    const battle=await import('./tactical-combat.js?v=20261215-context-assets-v2');
    if(serial!==token||getMainUser()?.uid!==account)return;
    loading=false;hidePanel(false);
    await battle.openTacticalCombat('weapon-dungeon',{dungeonId:d.id,difficulty,...(isResume(d,difficulty)&&data.active.roomId?{resumeRoomId:data.active.roomId}:{})});
  }catch(error){if(serial===token&&getMainUser()?.uid===account){loading=false;paint(error.message||'副本暫時無法開啟');showPanel();}}
  finally{if(serial===token){loading=false;panel.removeAttribute('data-wd-entering');}}
}
export async function openWeaponDungeons(dungeonId=null,origin=null){
  const account=getMainUser()?.uid;
  if(!account){window.showToast?.('請先登入後挑戰武器副本');return;}
  if(!requireActivity('weapon-dungeon')||!ensure())return;
  window.prefetchXiuxianContext?.('dungeon');void window.preloadTacticalBattle?.();
  window.dispatchEvent(new CustomEvent('xiuxian:weapon-menu-opened'));
  navigatingToAtlas=true;
  try{window.switchToPage?.('page-gameplay');}finally{navigatingToAtlas=false;}
  if(typeof dungeonId!=='string'||!dungeonId){
    hidePanel(false);
    // On a cold cache, keep the existing launcher instead of showing a
    // blank balance/half-loaded map. Warm opens do not wait for the network.
    const token=++serial;atlasOpening=true;
    try{
      const ready=await preloadWeaponDungeons();
      if(serial!==token||getMainUser()?.uid!==account||!unlocked('weapon-dungeon'))return;
      if(!ready){window.showToast?.('副本資料同步失敗，請稍後重試');return;}
      await preloadAtlasArt();
      if(serial===token&&getMainUser()?.uid===account&&unlocked('weapon-dungeon')){atlasOpening=false;openAtlas();}
    }finally{if(serial===token)atlasOpening=false;}
    return;
  }
  if(atlasOpening){serial++;atlasOpening=false;}
  trigger=origin||document.activeElement;
  openAtlas();
  // Keep the atlas visible until the complete detail is available. Never show
  // a half-height loading panel and replace its entire DOM a moment later.
  if(detailOpening)return;
  const token=++serial;detailOpening=true;
  try{
    const ready=await refreshAtlasTickets();
    if(serial!==token||getMainUser()?.uid!==account||!unlocked('weapon-dungeon'))return;
    if(!ready){window.showToast?.('副本資料同步失敗，請稍後重試');return;}
    const destination=ready.dungeons?.find(d=>d.id===dungeonId);
    if(!destination){window.showToast?.('此秘境目前未開放');return;}
    if(destination.locked&&(ready.active?.dungeonId||ready.dungeonId)!==destination.id){window.showToast?.(destination.unlockMessage||'請先完成前一座秘境');return;}
    await preloadDetailArt(ready,destination);
    if(serial!==token||getMainUser()?.uid!==account||!unlocked('weapon-dungeon'))return;
    data=ready;selectedId=dungeonId;selectedTier=defaultTier(destination);loading=false;
    paint();showPanel();
    const page=document.getElementById('page-gameplay');if(page)page.scrollTop=0;
    panel.querySelector?.('#weapon-dungeons-title')?.focus?.({preventScroll:true});
  }finally{if(serial===token)detailOpening=false;}
}
// Both orientations use the same island atlas. Portrait has a separate launcher state.
const landscape=()=>window.matchMedia?.('(orientation: landscape)')?.matches===true;
let atlas=null,atlasCategory='weapon',atlasShown=false,navigatingToAtlas=false;
let atlasTickets=null,atlasTicketEpoch=0,atlasTicketRequest=null,atlasActive=null,quickResumeBusy=false;
let atlasProgress=new Map(),atlasEntries=null,atlasRenderedKey='';
let atlasSnapshot=null,snapshotAccount='',snapshotAt=0,preloadOwner='';
const SNAPSHOT_TTL=300000;
const taiwanDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
let snapshotDay='',snapshotRoomId='',snapshotServerAt=0;
function onGameplay(){return !!document.getElementById('page-gameplay')?.classList?.contains('active-page');}
function atlasTicketMarkup(){
  return '武器副本券 '+weaponDungeonTicketMarkup(atlasTickets===null?'—':atlasTickets);
}
function setAtlasTickets(value){
  atlasTickets=Number.isSafeInteger(value)&&value>=0?value:null;
  const balance=atlas?.querySelector?.('[data-atlas-tickets]');
  if(balance&&balance.dataset.balance!==String(atlasTickets)){balance.innerHTML=atlasTicketMarkup();balance.dataset.balance=String(atlasTickets);}
}
function progressMarkup(id){
  const d=atlasProgress.get(id);
  if((id==='beast-wilds'||id==='vine-forest')&&d?.locked)return '<span class="wd-atlas-lock"><i class="fa-solid fa-lock" aria-hidden="true"></i> '+esc(d.unlockMessage||globalThis.QAWeaponDungeons.unlockMessage(id))+'</span>';
  if(!d)return '<span>進度同步中</span>';
  const cleared=count(d),total=d.difficulties.length;
  return '<span class="wd-atlas-pips" aria-hidden="true">'+d.difficulties.map(t=>'<i class="'+(Number(d.clears[t.index])>0?'is-cleared':t.locked?'is-locked':'is-ready')+'"></i>').join('')+'</span><span>已征服 '+cleared+' / '+total+'</span>';
}
// Map previews use the same confirmed pools as the difficulty panel. They
// never promise a drop or change which difficulty the player may enter.
function atlasAvailability(id){
  const d=atlasProgress.get(id);
  if(!d)return 'unknown';
  if(atlasActive?.dungeonId===id)return 'resume';
  if(d.locked)return 'locked';
  if(atlasActive)return 'busy';
  return atlasTickets>0?'ready':atlasTickets===0?'no-tickets':'unknown';
}
function atlasLootMarkup(entry){
  const d=atlasProgress.get(entry.id),status=atlasAvailability(entry.id);
  if(!d||status==='locked')return esc(entry.subtitle);
  const tier=d.difficulties.find(t=>t.index===(atlasActive?.dungeonId===d.id?atlasActive.difficulty:0));
  const pools=d.rewardPools??atlasSnapshot?.rewardPools;
  const lower=tier&&(tier.lowerRealm??globalThis.QAWeaponDungeons.lowerRealm(tier.name));
  const books=tier?[...(pools?.[tier.name]||[]),...(pools?.[lower]||[])]:[];
  const seen=new Set(),icons=[];
  for(const book of books){
    if(!book?.id||seen.has(book.id))continue;
    const url=globalThis.QAWeaponPresentation.art(book.id);
    if(!url||!/^\/assets\/weapons\/[a-z0-9-]+\.webp$/i.test(url))continue;
    seen.add(book.id);
    icons.push('<span class="wd-atlas-loot-icon" title="'+esc(book.name)+'" style="background-image:url(&quot;'+esc(url)+'&quot;)" aria-hidden="true"></span>');
    if(icons.length===2)break;
  }
  const label=status==='resume'?'繼續挑戰':status==='ready'?'可挑戰':status==='no-tickets'?'副本券不足':status==='busy'?'其他挑戰進行中':'選擇難度';
  return '<span class="wd-atlas-action-label">'+esc(label)+'</span>'+(icons.length?'<span class="wd-atlas-loot" aria-label="可能掉落武器"><span>可能掉落</span>'+icons.join('')+'</span>':'');
}
function refreshAtlasPresentation(){
  atlas?.querySelectorAll?.('[data-atlas-dungeon]').forEach(node=>{
    const id=node.dataset.atlasDungeon,entry=atlasProgress.get(id)||(atlasEntries||globalThis.QAWeaponDungeons?.CATALOG||[]).find(d=>d.id===id);
    node.dataset.atlasAvailability=atlasAvailability(id);
    const slot=node.querySelector('[data-atlas-loot]');
    if(slot&&entry){const markup=atlasLootMarkup(entry);if(slot.innerHTML!==markup)slot.innerHTML=markup;}
  });
}
function setAtlasProgress(state){
  const previous=(atlasEntries||globalThis.QAWeaponDungeons?.CATALOG?.filter(d=>!d.hidden)||[]).map(d=>d.id).join(',');
  atlasEntries=Array.isArray(state?.dungeons)?state.dungeons:null;
  atlasProgress=new Map((atlasEntries||[]).filter(d=>Array.isArray(d.difficulties)&&Array.isArray(d.clears)).map(d=>[d.id,d]));
  const next=(atlasEntries||globalThis.QAWeaponDungeons?.CATALOG?.filter(d=>!d.hidden)||[]).map(d=>d.id).join(',');
  if(atlas&&atlasCategory==='weapon'&&previous!==next)atlas.innerHTML=atlasMarkup('weapon');
  atlas?.querySelectorAll?.('[data-atlas-progress]').forEach(slot=>{const markup=progressMarkup(slot.dataset.atlasProgress);if(slot.innerHTML!==markup)slot.innerHTML=markup;});
  const wild=atlasProgress.get('beast-wilds'),node=atlas?.querySelector?.('[data-atlas-dungeon="beast-wilds"]');
  if(node){node.dataset.dungeonLocked=wild?.locked===false?'false':'true';node.setAttribute('aria-label',wild?.locked===false?'選擇萬獸險域':wild?'萬獸險域：先通關尖峰石域一次':'萬獸險域：解鎖狀態同步中');}
  const forest=atlasProgress.get('vine-forest'),forestNode=atlas?.querySelector?.('[data-atlas-dungeon="vine-forest"]');
  if(forestNode){forestNode.dataset.dungeonLocked=forest?.locked===false?'false':'true';forestNode.setAttribute('aria-label',forest?.locked===false?'選擇妖藤密林':forest?.unlockMessage||'妖藤密林：解鎖狀態同步中');}
  const route=atlas?.querySelector?.('.wd-atlas-route:not(.wd-expedition-route)');if(route)route.dataset.unlocked=String(wild?.locked===false);
  atlas?.querySelectorAll?.('[data-route-to]').forEach(path=>{path.dataset.unlocked=String(atlasProgress.get(path.dataset.routeTo)?.locked===false);});
}
function setAtlasActive(state){
  setAtlasProgress(state);
  const active=state?.active,d=state?.dungeons?.find(d=>d.id===(active?.dungeonId||state.dungeonId)),tier=d?.difficulties.find(t=>t.index===active?.difficulty);
  atlasActive=active?.roomId&&tier?{roomId:active.roomId,dungeonId:d.id,difficulty:tier.index,name:d.name,realm:tier.name,account:getMainUser()?.uid}:null;
  const slot=atlas?.querySelector?.('[data-atlas-resume-slot]');
  if(slot){const markup=atlasResumeMarkup();if(slot.innerHTML!==markup)slot.innerHTML=markup;}
  refreshAtlasPresentation();
}
function atlasResumeMarkup(){
  return atlasActive?'<button type="button" class="wd-quick-resume" data-atlas-resume '+(quickResumeBusy?'disabled':'')+'><i class="fa-solid fa-play" aria-hidden="true"></i><span><strong>繼續挑戰</strong><small>'+esc(atlasActive.name)+' · '+esc(atlasActive.realm)+'</small></span></button>':'';
}
async function quickResume(){
  const active=atlasActive;
  if(!requireActivity('weapon-dungeon')||!active||quickResumeBusy||panel&&!panel.hidden||getMainUser()?.uid!==active.account)return;
  quickResumeBusy=true;
  const slot=atlas?.querySelector?.('[data-atlas-resume-slot]');
  if(slot)slot.innerHTML=atlasResumeMarkup();
  try{
    const fresh=await refreshAtlasTickets();
    if(!fresh||getMainUser()?.uid!==active.account||atlasActive?.roomId!==active.roomId){window.showToast?.('續戰狀態已更新，請重新選擇');return;}
    const battle=await import('./tactical-combat.js?v=20261215-context-assets-v2');
    if(atlasActive?.roomId!==active.roomId||getMainUser()?.uid!==active.account)return;
    await battle.openTacticalCombat('weapon-dungeon',{dungeonId:active.dungeonId,difficulty:active.difficulty,resumeRoomId:active.roomId});
  }catch(error){window.showToast?.(error.message||'續戰暫時無法開啟');}
  finally{quickResumeBusy=false;const current=atlas?.querySelector?.('[data-atlas-resume-slot]');if(current)current.innerHTML=atlasResumeMarkup();}
}
// All opens share one account-scoped snapshot and one in-flight request.
function invalidateAtlasTickets({clear=false}={}){
  atlasTicketEpoch++;atlasTicketRequest=null;snapshotAt=0;snapshotDay='';snapshotRoomId='';snapshotServerAt=0;
  if(clear){atlasSnapshot=null;snapshotAccount='';preloadOwner='';setAtlasTickets(null);setAtlasActive(null);}
}
function acceptAtlasPreview(uid,preview,roomId=''){
  if(!uid||uid!==getMainUser()?.uid||!unlocked('weapon-dungeon')||!Array.isArray(preview?.dungeons)||!Number.isSafeInteger(preview.tickets))return false;
  if(preview.grantDay!==undefined&&preview.grantDay!==Math.floor((Date.now()+8*3600000)/86400000))return false;
  if(preview.asOf&&snapshotAccount===uid&&preview.asOf<snapshotServerAt)return false;
  if(preview.asOf&&snapshotAccount===uid&&snapshotRoomId===roomId&&preview.asOf===snapshotServerAt)return true;
  // Development-only islands retain server access checks; do not replace an
  // existing expanded catalog with a public-only battle receipt.
  if(atlasSnapshot?.dungeons?.some(d=>!preview.dungeons.some(x=>x.id===d.id)))return false;
  atlasTicketEpoch++;atlasTicketRequest=null;
  atlasSnapshot=preview;snapshotAccount=uid;preloadOwner=uid;snapshotAt=Date.now();snapshotDay=taiwanDay();snapshotRoomId=roomId;snapshotServerAt=Number(preview.asOf)||snapshotServerAt;
  setAtlasTickets(preview.tickets);setAtlasActive(preview);
  if(data&&selectedId){data=preview;if(panel&&!panel.hidden)paint();}
  return true;
}
function acceptTicketBalance(event){
  const {uid,tickets}=event.detail||{};
  if(uid!==getMainUser()?.uid)return;
  if(snapshotAccount!==uid||snapshotDay!==taiwanDay()||!Number.isSafeInteger(tickets)||!atlasSnapshot){invalidateAtlasTickets();return;}
  // A reward receipt updates only the confirmed balance; do not extend the
  // freshness of the unrelated unlock/resume projection.
  atlasTicketEpoch++;atlasTicketRequest=null;atlasSnapshot={...atlasSnapshot,tickets};
  snapshotServerAt=Math.max(snapshotServerAt,Number(event.detail.asOf)||0);
  setAtlasTickets(tickets);setAtlasActive(atlasSnapshot);
  if(data&&selectedId){data=atlasSnapshot;if(panel&&!panel.hidden)paint();}
}
function refreshAtlasTickets(){
  const account=getMainUser()?.uid;
  if(!account||!unlocked('weapon-dungeon')){invalidateAtlasTickets({clear:true});return Promise.resolve(null);}
  if(preloadOwner&&preloadOwner!==account)invalidateAtlasTickets({clear:true});
  preloadOwner=account;
  if(atlasTicketRequest?.account===account)return atlasTicketRequest.promise;
  if(atlasSnapshot&&snapshotAccount===account&&snapshotDay===taiwanDay()&&Date.now()-snapshotAt<SNAPSHOT_TTL&&snapshotAt>0)return Promise.resolve(atlasSnapshot);
  const epoch=++atlasTicketEpoch;
  const promise=(async()=>{
    try{
      const response=await authenticatedMainFetch('/api/tactical/weapon-dungeons'),result=await response.json();
      if(epoch!==atlasTicketEpoch||getMainUser()?.uid!==account||!unlocked('weapon-dungeon'))return null;
      if(!response.ok||!result.ok||!Array.isArray(result.state?.dungeons))throw Error('副本券同步失敗');
      atlasSnapshot=result.state;snapshotAccount=account;snapshotAt=Date.now();snapshotDay=taiwanDay();snapshotRoomId=result.state.active?.roomId||'';snapshotServerAt=Number(result.state.asOf)||0;
      setAtlasTickets(atlasSnapshot.tickets);setAtlasActive(atlasSnapshot);
      // Detail/drop art is prepared for the selected island, not every island.
      return atlasSnapshot;
    }catch(error){
      // Do not blank already rendered balances, unlocks or resume controls.
      // An expired snapshot is not returned for a new detail/challenge.
      return null;
    }finally{if(atlasTicketRequest?.epoch===epoch)atlasTicketRequest=null;}
  })();
  atlasTicketRequest={account,epoch,promise};
  return promise;
}
const atlasArt={ 'peak-stone':'/assets/dungeons/peak-stone.png','beast-wilds':'/assets/dungeons/beast-wilds.png','vine-forest':'/assets/dungeons/vine-forest.png' };
const artRequests=new Map();
const forestArtFallback='/assets/training/layers/landscape-island-secret.webp';
let forestArtFailed=false;
function islandArt(id){return id==='vine-forest'&&forestArtFailed?forestArtFallback:atlasArt[id]||forestArtFallback;}
function refreshForestArt(){
  for(const node of document.querySelectorAll?.('[data-atlas-dungeon="vine-forest"] img, .wd-forest .wd-island')||[]){
    const url=islandArt('vine-forest');if(node.getAttribute('src')!==url)node.setAttribute('src',url);
  }
}
function preloadArt(url){
  if(!url||typeof Image!=='function')return Promise.resolve();
  if(globalThis.QAContextualAssets?.warmImage)return globalThis.QAContextualAssets.warmImage(url,{priority:true}).then(ok=>{if(url===atlasArt['vine-forest']){forestArtFailed=!ok;refreshForestArt();}return ok;});
  if(artRequests.has(url))return artRequests.get(url);
  const image=new Image();
  const task=new Promise(resolve=>{
    let done=false;
    const finish=ok=>{if(done)return;done=true;clearTimeout(timer);image.onload=null;image.onerror=null;
      if(url===atlasArt['vine-forest']){forestArtFailed=!ok;refreshForestArt();}
      resolve(ok);};
    const timer=setTimeout(()=>finish(false),1800);
    image.onload=()=>{if(typeof image.decode==='function')image.decode().then(()=>finish(true),()=>finish(true));else finish(true);};
    image.onerror=()=>finish(false);
    image.src=url;
  });
  artRequests.set(url,task);
  // Defer cleanup until after insertion, even if a cached image resolves synchronously.
  void task.then(ok=>{if(!ok&&artRequests.get(url)===task)artRequests.delete(url);});
  return task;
}
function preloadAtlasArt(){
  // Only warm published destinations; development-only art must not delay existing entries.
  const entries=atlasEntries||globalThis.QAWeaponDungeons?.CATALOG?.filter(d=>!d.hidden)||[];
  const islands=entries.map(d=>atlasArt[d.id]).filter(Boolean);
  return Promise.all([...new Set([...islands,'/assets/dungeons/dungeon-button.png',(window.matchMedia?.('(orientation: portrait)')?.matches?'/assets/scenes/mountains-portrait-ai.webp':'/assets/scenes/mountains-landscape-ai.webp')])].map(preloadArt));
}
function preloadDetailArt(state,d,index=null){
  const pools=d.rewardPools??state.rewardPools;
  const tiers=d.difficulties||[],active=state.active;
  const tier=tiers.find(t=>t.index===(index??(active?.dungeonId===d.id?active.difficulty:defaultTier(d))))||tiers[0];
  const realms=tier?[tier.name,tier.lowerRealm??globalThis.QAWeaponDungeons.lowerRealm(tier.name)]:[];
  const art=globalThis.QAWeaponPresentation.art;
  const rewards=realms.flatMap(realm=>(pools?.[realm]||[]).map(book=>art(book.id)));
  // All six forest bows are only six small static icons: warm once, so changing
  // difficulty never introduces a second visual loading phase.
  const forestRewards=d.id==='vine-forest'?Object.values(pools||{}).flat().map(book=>art(book.id)):[];
  const warm=[...new Set([...rewards,...forestRewards])];
  return Promise.all([preloadAtlasArt(),preloadArt(atlasArt[d.id]),...warm.map(preloadArt)]);
}
function preloadWeaponDungeons(){
  if(!getMainUser()?.uid||!unlocked('weapon-dungeon'))return Promise.resolve(null);
  void preloadAtlasArt();
  if(onGameplay())void window.preloadTacticalBattle?.();
  return refreshAtlasTickets();
}
function expeditionRouteMarkup(){
  const leg=(id,d)=>`<path data-route-to="${id}" data-unlocked="${atlasProgress.get(id)?.locked===false}" d="${d}" vector-effect="non-scaling-stroke"/>`;
  return `<svg class="wd-atlas-route wd-expedition-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <g class="wd-route-landscape">${leg('beast-wilds','M 17 38 C 29 36 35 68 51 61')}${leg('vine-forest','M 51 61 C 65 66 69 25 84 40')}</g>
    <g class="wd-route-portrait">${leg('beast-wilds','M 35 17 C 21 30 79 32 65 49')}${leg('vine-forest','M 65 49 C 83 65 20 67 39 83')}</g>
  </svg>`;
}
function atlasMarkup(category){
  const gate=category==='weapon'?'weapon-dungeon':null;
  if(gate&&!unlocked(gate))return '<div class="gameplay-atlas-heading"><button type="button" class="gameplay-atlas-back" data-atlas-back data-sect-back-source="portrait" aria-label="返回歷練">‹ 返回</button><h3>'+esc(access.ACTIVITIES[gate].name)+'</h3></div><p class="gameplay-atlas-hint" role="status"><i class="fa-solid fa-lock" aria-hidden="true"></i> '+esc(access.activityMessage(gate))+'</p>';
  if(category==='coop'&&window.QA_COOP_DUNGEON_ENABLED===true){
    return `<div class="gameplay-atlas-heading"><h3>合作副本</h3></div><div class="gameplay-atlas-sites"><button type="button" class="gameplay-atlas-node" data-atlas-coop><img src="/assets/training/layers/landscape-island-secret.webp" alt="" draggable="false"><span class="gameplay-atlas-name"><span>合作秘境</span></span><small>組隊挑戰</small></button></div>`;
  }
  const entries=atlasEntries||globalThis.QAWeaponDungeons?.CATALOG?.filter(d=>!d.hidden)||[];
  const expedition=['peak-stone','beast-wilds','vine-forest'].every(id=>entries.some(d=>d.id===id));
  return `<div class="gameplay-atlas-heading"><button type="button" class="gameplay-atlas-back" data-atlas-back data-sect-back-source="portrait" aria-label="返回歷練">‹ 返回</button><h3>武器副本</h3><span class="gameplay-atlas-tickets" data-atlas-tickets aria-live="polite">${atlasTicketMarkup()}</span></div>
    ${expedition?'<div class="wd-atlas-scroll" tabindex="0" role="region" aria-label="武器副本地圖，可捲動探索">':''}
    <div class="gameplay-atlas-sites${expedition?' wd-three-islands':''}">${expedition?expeditionRouteMarkup():entries.some(d=>d.id==='peak-stone')&&entries.some(d=>d.id==='beast-wilds')?`<svg class="wd-atlas-route" data-unlocked="${atlasProgress.get('beast-wilds')?.locked===false}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M 27 39 C 42 39 58 61 73 61" vector-effect="non-scaling-stroke"/></svg>`:''}${entries.map(d=>`<button type="button" class="gameplay-atlas-node" data-atlas-dungeon="${esc(d.id)}" data-atlas-theme="${esc(d.theme)}" data-atlas-availability="${atlasAvailability(d.id)}" ${d.id!==globalThis.QAWeaponDungeons.ID?`data-dungeon-locked="${atlasProgress.get(d.id)?.locked!==false}"`:''} aria-label="${d.id!==globalThis.QAWeaponDungeons.ID&&atlasProgress.get(d.id)?.locked!==false?esc(d.name+'：'+(d.unlockMessage||'解鎖狀態同步中')):'選擇'+esc(d.name)}">
      <img src="${esc(islandArt(d.id))}" alt="" draggable="false">
      <span class="gameplay-atlas-name"><span>${esc(d.name)}</span></span>
      <small class="wd-atlas-summary" data-atlas-loot>${atlasLootMarkup(d)}</small><span class="wd-atlas-progress" data-atlas-progress="${esc(d.id)}">${progressMarkup(d.id)}</span></button>`).join('')}</div>${expedition?'</div>':''}
    <div class="wd-atlas-footer"><div data-atlas-resume-slot>${atlasResumeMarkup()}</div><p class="gameplay-atlas-hint"><i class="fa-solid fa-compass" aria-hidden="true"></i> ${expedition?'<span class="wd-scroll-landscape">向右捲動探索秘境</span><span class="wd-scroll-portrait">向下捲動探索秘境</span>':'選擇秘境，查看可挑戰的境界'}</p></div>`;
}
function selectCategory(category='weapon'){
  if(detailOpening||panel&&!panel.hidden)hidePanel(false);
  atlasCategory=category==='coop'&&window.QA_COOP_DUNGEON_ENABLED===true?'coop':'weapon';
  if(!atlas)return;
  const gate=atlasCategory==='weapon'?'weapon-dungeon':null;
  atlas.dataset.realmLocked=String(!!gate&&!unlocked(gate));
  const renderKey=atlasCategory+':'+atlas.dataset.realmLocked;
  if(atlasRenderedKey!==renderKey){atlas.innerHTML=atlasMarkup(atlasCategory);atlasRenderedKey=renderKey;}
  for(const [id,key] of [['gameplay-weapon-dungeon-entry','weapon'],['gameplay-dungeon-entry','coop']]){
    const button=document.getElementById(id);
    if(landscape())button?.setAttribute('aria-pressed',String(atlas.parentElement?.dataset.sparringActive!=='true'&&key===atlasCategory));
    else button?.removeAttribute?.('aria-pressed');
  }
}
function openAtlas(category='weapon'){
  if(!atlas)return;
  window.dispatchEvent(new CustomEvent('xiuxian:weapon-menu-opened'));
  if(atlasCategory!==category)selectCategory(category);
  const alreadyShown=atlasShown;atlasShown=true;atlas.parentElement?.setAttribute('data-wd-atlas','true');
  const page=document.getElementById('page-gameplay');
  if(page&&!alreadyShown&&!landscape())page.scrollTop=0;
}
function closeAtlas(restoreFocus=true){
  if(detailOpening||atlasOpening){serial++;detailOpening=false;atlasOpening=false;}
  atlasShown=false;atlas?.parentElement?.removeAttribute('data-wd-atlas');
  if(restoreFocus){
    const page=document.getElementById('page-gameplay');if(page)page.scrollTop=0;
    document.getElementById('gameplay-weapon-dungeon-entry')?.focus?.({preventScroll:true});
  }
}
function mountAtlas(target){
  const shell=document.querySelector('#page-gameplay .gameplay-shell');
  if(!shell||atlas)return;
  ensureStyle();
  atlas=document.createElement('section');atlas.id='gameplay-dungeon-atlas';atlas.className='gameplay-atlas';
  atlas.setAttribute('aria-label','副本選擇');shell.append(atlas);shell.dataset.atlasReady='true';
  atlas.addEventListener('click',event=>{
    if(event.target.closest('[data-atlas-back]')){closeAtlas();return;}
    if(event.target.closest('[data-atlas-resume]')){void quickResume();return;}
    const node=event.target.closest('[data-atlas-dungeon]');
    if(node){if(detailOpening||quickResumeBusy||panel&&!panel.hidden)return;
      // Returning from battle leaves the atlas visible during its refresh. A
      // destination click supersedes that navigation, sharing the same fresh
      // server snapshot rather than silently dropping the player's input.
      if(atlasOpening&&!atlasShown&&!landscape())return;
      const entry=atlasProgress.get(node.dataset.atlasDungeon);if(!atlasOpening&&entry?.locked&&atlasActive?.dungeonId!==entry.id){window.showToast?.(entry.unlockMessage||'請先完成前一座秘境');return;}
      void openWeaponDungeons(node.dataset.atlasDungeon,node);return;}
    if(event.target.closest('[data-atlas-coop]')&&window.QA_COOP_DUNGEON_ENABLED===true)void window.openDungeonLobby?.();
  });
  // Preserve the inactive cooperative mode and its existing portrait launcher.
  target.addEventListener('click',event=>{
    if(!landscape()||window.QA_COOP_DUNGEON_ENABLED!==true||!event.target.closest('#gameplay-dungeon-entry'))return;
    event.preventDefault();event.stopImmediatePropagation();selectCategory('coop');
  },true);
  const media=window.matchMedia?.('(orientation: landscape)');
  media?.addEventListener?.('change',()=>{if(!panel||panel.hidden)selectCategory('weapon');});
  const page=document.getElementById('page-gameplay');
  let active=page?.classList.contains('active-page');
  const refreshVisible=()=>{
    if(!navigatingToAtlas)void preloadWeaponDungeons();
  };
  window.addEventListener('xiuxian:page-switched',event=>{
    if(event.detail?.pageId==='page-gameplay')refreshVisible();
    else if(event.detail?.pageId){hidePanel(false);closeAtlas(false);}
  });
  window.addEventListener('xiuxian:user-data-ready',()=>{
    if(preloadOwner!==(getMainUser()?.uid||'')){hidePanel(false);closeAtlas(false);serial++;data=null;loading=false;selectedId=null;selectedTier=0;invalidateAtlasTickets({clear:true});}
    void preloadWeaponDungeons();
  });
  window.addEventListener('xiuxian:tower-menu-opened',()=>{hidePanel(false);closeAtlas(false);});
  window.addEventListener('xiuxian:weapon-dungeon-preview',event=>{const d=event.detail||{};acceptAtlasPreview(d.uid,d.preview,d.roomId);});
  window.addEventListener('xiuxian:weapon-dungeon-tickets',acceptTicketBalance);
  window.addEventListener('xiuxian:weapon-dungeon-closed',event=>{
    const d=event?.detail||{};
    if(d.uid===getMainUser()?.uid&&d.roomId&&snapshotRoomId===d.roomId&&snapshotDay===taiwanDay()&&(d.status==='active'||d.preview&&snapshotServerAt>=Number(d.preview.asOf||0)))return;
    if(d.preview&&acceptAtlasPreview(d.uid,d.preview,d.roomId))return;
    invalidateAtlasTickets();
    if(onGameplay())void preloadWeaponDungeons();
  });
  if(page&&typeof MutationObserver==='function'){
    new MutationObserver(()=>{
      const next=page.classList.contains('active-page');
      if(!next&&active){hidePanel(false);closeAtlas(false);}
      if(next&&!active&&(!panel||panel.hidden)){selectCategory('weapon');refreshVisible();}
      active=next;
    }).observe(page,{attributes:true,attributeFilter:['class']});
  }
  for(const event of ['xiuxian:user-ready','xiuxian:user-data-ready','xiuxian:stats-updated','xiuxian:training-access-updated','realm-breakthrough']){
    window.addEventListener(event,e=>{
      updateActivityEntries();
      if(event==='xiuxian:stats-updated'&&['daily-meditation','quest-reward'].includes(e?.detail?.source)&&e.detail.weaponDungeonTickets===undefined&&e.detail.weaponDungeonTicketChanged===true)invalidateAtlasTickets();
      if(!unlocked('weapon-dungeon'))invalidateAtlasTickets({clear:true});
      else if(onGameplay()||(!atlasSnapshot&&event==='xiuxian:user-ready'))void preloadWeaponDungeons();
      if(!panel||panel.hidden){
        const gate=atlasCategory==='weapon'?'weapon-dungeon':null;
        const locked=!!gate&&!unlocked(gate);
        if(locked!==(atlas.dataset.realmLocked==='true')){selectCategory(atlasCategory);if(!locked&&page?.classList.contains('active-page'))refreshVisible();}
      }
    });
  }
  selectCategory('weapon');
  if(active)refreshVisible();
  void preloadWeaponDungeons();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&onGameplay())void preloadWeaponDungeons();});
}
function updateActivityEntries(){
  const entry=document.getElementById('gameplay-weapon-dungeon-entry');
  if(!entry)return;
  const locked=!unlocked('weapon-dungeon');
  entry.dataset.realmLocked=String(locked);
  entry.setAttribute('aria-disabled',String(locked));
  const hint=entry.querySelector('small');
  if(hint)hint.textContent=locked?access.activityMessage('weapon-dungeon'):'單人秘境 · 武器掉落 · 六階挑戰';
  const icon=entry.querySelector('i:last-child');
  if(icon)icon.className='fa-solid '+(locked?'fa-lock':'fa-chevron-right');
}
function mount(){
  const target=document.querySelector('#page-gameplay .gameplay-entries');
  if(!target||document.getElementById('gameplay-weapon-dungeon-entry'))return;
  const button=document.createElement('button');button.type='button';button.id='gameplay-weapon-dungeon-entry';button.className='gameplay-dungeon-entry';
  button.innerHTML='<i class="fa-solid fa-mountain" aria-hidden="true"></i><span><strong>武器副本</strong><small>單人秘境 · 武器掉落 · 六階挑戰</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
  button.addEventListener('click',()=>{if(atlasOpening||!requireActivity('weapon-dungeon'))return;if(landscape()&&atlas){selectCategory('weapon');void preloadWeaponDungeons();}else void openWeaponDungeons();});
  // Sparring may mount before or after weapon dungeons; preserve the same relative order.
  const sparring=document.getElementById('gameplay-sparring-entry');
  if(sparring?.parentElement===target)target.insertBefore(button,sparring);
  else target.append(button);
  updateActivityEntries();mountAtlas(target);
}
window.openWeaponDungeons=openWeaponDungeons;
window.preloadWeaponDungeons=preloadWeaponDungeons;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
export const featureReady=Promise.resolve();
