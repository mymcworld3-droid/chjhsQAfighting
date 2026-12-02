import './tactical-rules.js';
import './home-trial-ecology.js';
import './answer-cultivation-bonus.js';
import './manual-rules.js';
import { authenticatedMainFetch, getMainUser } from './data/project-repository.js';

const $=id=>document.getElementById(id);
const Ecology=globalThis.QAHomeTrialEcology;
const Tactical=globalThis.QATactical;
let initialized=false,selectedUid='',loadedPreview=null,query=null,lastQueryAt=0;
let previewImageKey='',previewImageRequest=0,previewImageFallback=false,previewAccountEpoch=0;

function currentUid(){return getMainUser?.()?.uid||'';}
function visible(){return $('page-home')?.classList.contains('active-page')===true;}
const formatStones=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:0});
function refreshSpiritStones(){
  const balance=$('home-spirit-stones-count'),host=$('home-spirit-stones');
  if(!balance||!host)return;
  // Read the same signed-in player stats used by the rest of the game.
  // Never show a previous account's balance after switching users.
  const uid=currentUid(),player=window.getCurrentUserData?.();
  const raw=player?.stats?.gold;
  const amount=uid&&(!player?.uid||player.uid===uid)&&raw!==null&&raw!==undefined&&String(raw).trim()!==''
    ?Number(raw):NaN;
  const valid=Number.isFinite(amount)&&amount>=0;
  const label=valid?formatStones.format(Math.floor(amount)):'—';
  if(balance.textContent!==label)balance.textContent=label;
  host.dataset.balanceLoaded=valid?'true':'false';
}
// Art-only loading: no extra API, polling or gameplay gates. The request token
// rejects old decodes, including account changes and rapid trial transitions.
const previewSizes='(orientation: portrait) 220px, 360px';
function clearPreviewImage(){
  previewImageRequest++;previewAccountEpoch++;previewImageKey='';previewImageFallback=false;
  const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
  if(disc)disc.dataset.imageState='loading';
}
function renderPreviewImage(preview,fallbackOnly=false){
  const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
  const image=$('home-trial-ecology-image');
  if(!disc||!image||!visible())return;
  const key=preview.image;
  if(previewImageKey===key&&!fallbackOnly)return;
  previewImageKey=key;previewImageFallback=fallbackOnly;
  const request=++previewImageRequest,uid=currentUid();
  disc.dataset.imageState='loading';
  const isCurrent=()=>request===previewImageRequest&&uid===currentUid();
  const load=async scene=>{
    const loader=new Image();
    loader.decoding='async';
    loader.sizes=previewSizes;
    loader.srcset=scene.smallImage+' 320w, '+scene.image+' 640w';
    loader.src=scene.smallImage;
    await loader.decode();
    if(!isCurrent())return;
    // The chosen responsive image is already decoded. No change in geometry.
    image.sizes=previewSizes;
    image.srcset=loader.srcset;
    image.src=scene.smallImage;
    disc.dataset.imageState='ready';
  };
  void (async()=>{
    try{await load(fallbackOnly?Ecology.DEFAULT:preview);}
    catch(_){
      if(!isCurrent())return;
      try{
        if(fallbackOnly||preview.image===Ecology.DEFAULT.image)throw Error('preview art unavailable');
        previewImageFallback=true;
        await load(Ecology.DEFAULT);
      }catch(_){
        if(isCurrent())disc.dataset.imageState='failed';
      }
    }
  })();
}
function display(preview){
  if(!preview)return;
  loadedPreview=preview;
  const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
  const image=$('home-trial-ecology-image'),name=$('home-trial-ecology-name');
  const stage=$('home-trial-ecology-stage');
  if(disc){
    disc.dataset.ecology=preview.id;
    disc.dataset.trialKind=preview.kind||'';
  }
  if(image)image.alt=preview.stage
    ? '問道試煉第 '+preview.stage+' 關，'+preview.name+'的生態場景圖片'
    : '問道試煉場地生態預覽圖片';
  if(name)name.textContent=preview.name;
  const kind=Ecology.KINDS[preview.kind];
  if(stage)stage.textContent=preview.stage
    ? '問道試煉 · 第 '+preview.stage+' 關'+(kind?' · '+kind:'')
    : '進入試煉後顯示目前關卡';
  renderPreviewImage(preview);
}
function refreshFromProgress(){
  const uid=currentUid();
  if(uid!==selectedUid){
    selectedUid=uid;lastQueryAt=0;query=null;loadedPreview=null;clearPreviewImage();
  }
  if(!uid){display(Ecology.DEFAULT);return;}
  // The saved user record is bound to the signed-in UID, and the deterministic
  // rules use the same seed and stage as the server that builds the battle.
  const player=window.getCurrentUserData?.();
  const info=(!player?.uid||player.uid===uid)?player?.tacticalTrialV1:null;
  const scene=Ecology.fromProgress(info,Tactical);
  if(scene && (!loadedPreview?.stage || scene.stage>loadedPreview.stage))display(scene);
  else if(!loadedPreview)display(Ecology.DEFAULT);
  else renderPreviewImage(loadedPreview);
}
async function syncTrialState(){
  const uid=currentUid();
  if(!uid||!visible()||query||Date.now()-lastQueryAt<30000)return;
  lastQueryAt=Date.now();
  const accountEpoch=previewAccountEpoch;
  const task=(async()=>{
    try{
      const response=await authenticatedMainFetch('/api/tactical/state?mode=pve');
      if(!response.ok)return;
      const data=await response.json().catch(()=>({}));
      if(currentUid()!==uid||previewAccountEpoch!==accountEpoch)return;
      // An active server battle outranks the next-stage approximation.
      const scene=Ecology.fromBattle(data.state);
      if(scene && (!loadedPreview?.stage || scene.stage>=loadedPreview.stage))display(scene);
    }catch(_){/* Preview must not interrupt navigation or question generation. */}
  })();
  query=task;
  try{await task;}finally{if(query===task)query=null;}
}
function renderAnswerBonus(){
  const node=$('home-answer-bonus'),rules=globalThis.QAAnswerCultivationBonus;
  if(!node||!rules)return;
  const uid=currentUid(),player=window.getCurrentUserData?.();
  node.hidden=!uid||!player||(player.uid&&player.uid!==uid);
  if(node.hidden)return;
  const state=rules.normalize(player.stats?.answerCultivationV1),manual=window.getCurrentTacticalManualState?.();
  const parts=[];
  // Show only known mastery data; fetching it must not become a visible status.
  if(manual)parts.push('武器精通 +'+(rules.maxedWeapons(manual,globalThis.QAManuals)*rules.PER_WEAPON)+'%');
  parts.push(state.remaining?'頓悟 +100% · 剩餘 '+state.remaining+' 題':'悟道值 '+state.progress+' / 10');
  const label=parts.join(' · ');
  if(node.textContent!==label)node.textContent=label;
  node.classList.toggle('is-awake',!!state.remaining);
}

const homeRealmBadges=Object.freeze({凡人:'00',煉氣:'01',築基:'02',金丹:'03',元嬰:'04',化神:'05',煉虛:'06',合體:'07',渡劫:'08',半仙:'09',真仙:'10'});
function refreshRealmDecoration(){
  const slot=$('xiuxian-avatar-slot'),panel=$('xiuxian-panel'),bar=$('xiuxian-progress');
  if(!slot||!panel)return;
  const uid=currentUid(),player=window.getCurrentUserData?.();
  const raw=player?.stats?.totalScore,realms=window.XIUXIAN_REALMS;
  let current=null,index=-1;
  if(uid&&player&&(!player.uid||player.uid===uid)&&typeof raw==='number'&&Number.isFinite(raw)&&raw>=0&&Array.isArray(realms)&&typeof window.limitImmortalRank==='function'){
    try{
      let candidate=0;
      for(let i=0;i<realms.length;i++)if(raw>=realms[i].need)candidate=i;
      index=window.limitImmortalRank(candidate,raw,realms);
      current=realms[index]||null;
    }catch(_){}
  }
  const badge=current&&Object.hasOwn(homeRealmBadges,current.name)?homeRealmBadges[current.name]:null;
  if(badge)slot.dataset.homeV2Badge=badge;else delete slot.dataset.homeV2Badge;
  const pct=bar?.style?.width;
  const displayed=$('xiuxian-realm')?.textContent?.trim(),sub=$('xiuxian-sub')?.textContent?.trim();
  panel.dataset.homeV2Near=String(!!(current&&index<realms.length-1&&displayed===current.name&&sub===current.sub&&typeof pct==='string'&&/^\d+(?:\.\d+)?%$/.test(pct)&&parseFloat(pct)>=90));
}

function update(){
  refreshRealmDecoration();
  renderAnswerBonus();
  refreshSpiritStones();
  refreshFromProgress();
  if(visible())void syncTrialState();
}
function forward(id){
  const button=$(id);
  if(button){button.click();return;}
  window.showToast?.('這項功能暫時無法開啟，請稍後重試。');
}
function activate(action){
  switch(action){
    case 'path':return window.openCultivationPathQuests ? window.openCultivationPathQuests() : window.showToast?.('仙道暫時無法開啟，請稍後重試。');
    case 'quest':return forward('quest-open');
    case 'meditation':return forward('xiuxian-meditate');
    case 'learning':return window.switchToPage?.('page-learning');
    case 'demon-domain':return typeof window.openTacticalCombat==='function'?window.openTacticalCombat('demon-domain'):window.showToast?.('戰場正在載入，請稍後再試。');
    case 'rank':
      window.switchToPage?.('page-rank');window.loadLeaderboard?.();return;
    case 'store':
      window.loadStoreItems?.();window.switchToPage?.('page-store');return;
  }
}
function mirrorAlert(sourceId,action){
  const target=document.querySelector('[data-home-alert="'+action+'"]');
  const source=$(sourceId);
  if(!target||!source)return;
  const sync=()=>{target.hidden=source.hidden;};
  sync();
  new MutationObserver(sync).observe(source,{attributes:true,attributeFilter:['hidden','aria-hidden']});
}
function init(){
  if(initialized||!$('home-realm-emblem'))return;
  initialized=true;
  const root=$('page-home');
  root.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-home-action]');
    if(button&&root.contains(button)&&!button.disabled&&button.getAttribute('aria-disabled')!=='true')activate(button.dataset.homeAction);
  });
  for(const name of ['xiuxian:user-data-ready','xiuxian:user-ready','xiuxian:stats-updated','xiuxian:tactical-power-updated','xiuxian:quest-progress-updated'])
    window.addEventListener(name,update);
  window.addEventListener('xiuxian:tactical-trial-updated',event=>{
    if(!currentUid()||event.detail?.uid!==currentUid())return;
    const scene=Ecology.fromBattle({mode:'pve',trial:event.detail.trial,
      terrain:event.detail.terrain,map:event.detail.map});
    if(scene){
      if(selectedUid!==currentUid()){
        selectedUid=currentUid();lastQueryAt=0;query=null;loadedPreview=null;clearPreviewImage();
      }
      display(scene);
    }
  });
  $('home-trial-ecology-image')?.addEventListener('error',()=>{
    // A late browser image failure must not hide the real stage or actions.
    const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
    const image=$('home-trial-ecology-image');
    if(disc&&disc.dataset.imageState==='ready'&&image?.complete&&!image.naturalWidth){
      if(loadedPreview&&!previewImageFallback&&loadedPreview.image!==Ecology.DEFAULT.image){
        renderPreviewImage(loadedPreview,true);
      }else disc.dataset.imageState='failed';
    }
  });
  const realmObserver=new MutationObserver(refreshRealmDecoration);
  for(const id of ['xiuxian-realm','xiuxian-sub','xiuxian-progress']){
    const node=$(id);if(node)realmObserver.observe(node,{attributes:true,attributeFilter:['style'],childList:true,characterData:true,subtree:true});
  }
  window.addEventListener('xiuxian:immortals-updated',refreshRealmDecoration);
  mirrorAlert('quest-ready-dot','quest');
  mirrorAlert('meditation-pending-dot','meditation');
  const observer=new MutationObserver(()=>{if(visible())update();});
  observer.observe(root,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
  window.addEventListener('pageshow',update);
  window.addEventListener('focus',update);
  update();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
