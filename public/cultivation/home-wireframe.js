import './tactical-rules.js';
import './home-trial-ecology.js';
import './manual-rules.js';
import { getMainUser } from './data/project-repository.js';
import {peekTowerPreview,preloadTowerPreview} from './tower-preview.js?v=20261215-tower-preload-v1';

const $=id=>document.getElementById(id);
const Ecology=globalThis.QAHomeTrialEcology;
const Tactical=globalThis.QATactical;
let initialized=false,selectedUid='',loadedPreview=null;
let previewImageKey='',previewImageRequest=0,previewImageFallback=false,previewAccountEpoch=0,previewImagePending=null;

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
  host.dataset.homeV2Long=String(label.length>15);
}
// Art-only loading: no extra API, polling or gameplay gates. The request token
// rejects old decodes, including account changes and rapid trial transitions.
const previewSizes='(max-width: 699px) 220px, 360px';
function compactArt(){return $('page-home')?.dataset?.homeV2Compact==='true';}
function syncHomeViewport(){
  const root=$('page-home');if(!root)return;
  try{
    const state=window.parent?.QAGameStage?.getState(),w=state?.width||window.innerWidth;
    if(!state||!(state.scale>0))return;
    const compact=String(w>=700&&w<=899);
    const changed=root.dataset.homeV2Compact!==compact;
    root.dataset.homeV2Compact=compact;root.dataset.homeV2Narrow=String(w<=899);
    root.style.setProperty('--home-v2-hit',Math.ceil(44/state.scale)+'px');
    if(changed&&loadedPreview){previewImageKey='';renderPreviewImage(loadedPreview);}
  }catch(_){/* Same-origin stage unavailable: keep logical sizing. */}
}
let realmMotionSnapshot=null,realmMotionPending=null;
function motionAllowed(){return visible()&&!document.hidden&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;}
function resetRealmMotion(){
  realmMotionSnapshot=null;realmMotionPending=null;
  const panel=$('xiuxian-panel');if(panel?.dataset)delete panel.dataset.homeV2Upgrade;
}
function refreshHomeMotion(){
  const root=$('page-home');if(!root?.dataset)return;
  root.dataset.homeV2Motion=motionAllowed()?'on':'off';
  if(!motionAllowed()){
    realmMotionPending=null;
    const panel=$('xiuxian-panel');if(panel?.dataset)delete panel.dataset.homeV2Upgrade;
  }
}
function recordRealmMotion(uid,index,current){
  const old=realmMotionSnapshot;
  const valid=!!uid&&!!current&&Number.isInteger(index)&&index>=0;
  if(!valid||!old||old.uid!==uid){
    realmMotionPending=null;
    const panel=$('xiuxian-panel');if(panel?.dataset)delete panel.dataset.homeV2Upgrade;
  }else if(index!==old.index){
    realmMotionPending=index>old.index&&motionAllowed()?{uid,from:old.realm,to:current,index}:null;
  }
  realmMotionSnapshot=valid?{uid,index,realm:current}:null;
}
function onConfirmedRealmBreakthrough(event){
  // Existing breakthrough event, confirmed against the same current account,
  // canonical rank and previous observed rank. No inferred change on first load.
  refreshRealmDecoration();
  const pending=realmMotionPending,now=realmMotionSnapshot,d=event.detail;
  realmMotionPending=null;
  if(!pending||!now||!motionAllowed()||pending.uid!==currentUid()||now.uid!==pending.uid||now.index!==pending.index)return;
  const same=(a,b)=>a&&b&&a.name===b.name&&a.sub===b.sub&&a.need===b.need;
  if(!same(d?.from,pending.from)||!same(d?.to,pending.to))return;
  const panel=$('xiuxian-panel');if(panel?.dataset)panel.dataset.homeV2Upgrade='true';
}
function clearPreviewImage(){
  previewImageRequest++;previewAccountEpoch++;previewImageKey='';previewImageFallback=false;previewImagePending=null;
  const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
  if(disc){disc.dataset.imageState='loading';disc.dataset.ecology='preview';}
}
function decodeScene(url){
  const absolute='/'+url.replace(/^\//,'');
  if(window.QAHomeEntryArt?.has(absolute))return Promise.resolve();
  const early=window.QAHomeEntryArt?.get?.(absolute);
  if(early)return early.then(ok=>{if(!ok)throw Error('scene art unavailable');});
  // Some Safari versions can reject or stall decode() even after load.
  // An actual loaded image is usable; a bounded timeout permits fallback.
  return new Promise((resolve,reject)=>{
    const loader=new Image();let done=false,timer;
    const finish=ok=>{if(done)return;done=true;window.clearTimeout?.(timer);loader.onload=loader.onerror=null;ok?resolve():reject(Error('scene art unavailable'));};
    loader.decoding='async';loader.fetchPriority='high';
    loader.onload=()=>finish(loader.naturalWidth>0);
    loader.onerror=()=>finish(false);
    timer=window.setTimeout?.(()=>finish(loader.complete&&loader.naturalWidth>0),2200);
    loader.src=url;
    if(loader.complete&&loader.naturalWidth>0){finish(true);return;}
    if(typeof loader.decode==='function')Promise.resolve().then(()=>loader.decode()).then(()=>finish(true),()=>{
      if(loader.complete)finish(loader.naturalWidth>0);
      else if(!window.setTimeout)finish(false);
    });
  });
}
function renderPreviewImage(preview,fallbackOnly=false){
  const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
  const image=$('home-trial-ecology-image');
  if(!disc||!image)return Promise.resolve();
  const key=preview.image+'|'+compactArt();
  if(previewImageKey===key&&!fallbackOnly)return previewImagePending||Promise.resolve();
  previewImageKey=key;previewImageFallback=fallbackOnly;
  const request=++previewImageRequest,uid=currentUid();
  disc.dataset.imageState='loading';
  const isCurrent=()=>request===previewImageRequest&&uid===currentUid();
  const commit=url=>{
    if(!isCurrent())return;
    // No responsive candidate reselection after decoding: the real element
    // receives the exact URL that succeeded, not an independent srcset.
    image.srcset='';image.sizes='';image.src=url;
    disc.dataset.imageState='ready';
  };
  const task=(async()=>{
    const scene=fallbackOnly?Ecology.DEFAULT:preview;
    const candidates=[scene.smallImage,...(scene.smallImage!==Ecology.DEFAULT.smallImage?[Ecology.DEFAULT.smallImage]:[])];
    for(const url of candidates){
      try{
        await decodeScene(url);
        if(!isCurrent())return;
        previewImageFallback=url!==preview.smallImage;
        commit(url);
        // Upgrade only after showing a working compact image. A failed
        // upgrade never clears the scene or blocks first paint.
        if(!compactArt()&&!previewImageFallback&&scene.image!==url){
          void decodeScene(scene.image).then(()=>commit(scene.image),()=>{});
        }
        return;
      }catch(_){if(!isCurrent())return;}
    }
    if(isCurrent()){disc.dataset.imageState='failed';previewImageKey='';}
  })();
  previewImagePending=task;
  return task;
}
window.QAPrepareHomeScene=async()=>{
  refreshNoviceHome();
  const portrait=refreshLobbyPortrait();
  refreshFromProgress();
  const cached=peekTowerPreview();if(cached)applyTowerPreview(cached);
  await Promise.allSettled([previewImagePending,portrait]);
};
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
    ? '問道塔第 '+preview.stage+' 層，'+preview.name+'的生態場景圖片'
    : '問道塔場地生態預覽圖片';
  if(name)name.textContent=preview.name;
  const kind=Ecology.KINDS[preview.kind];
  if(stage){
    stage.toggleAttribute('data-home-stage-known',Boolean(preview.stage));
    stage.textContent=preview.stage
      ? '問道塔 · 第 '+preview.stage+' 層'+(kind?' · '+kind:'')
      : '試煉場景預覽';
  }
  renderPreviewImage(preview);
}
function refreshFromProgress(){
  const uid=currentUid();
  if(uid!==selectedUid){
    selectedUid=uid;loadedPreview=null;clearPreviewImage();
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
function applyTowerPreview(value){
  if(!value?.progress)return;
  const active=value.active,p=value.progress;
  const scene=active&&!active.restart
    ?Ecology.fromBattle({mode:'pve',trial:{stage:active.floor,title:active.title,mode:active.kind,terrain:active.terrain},terrain:active.terrain,map:active.map})
    :Ecology.fromProgress({...p,layoutVersion:4},Tactical);
  if(scene)display(scene);
}
async function syncTrialState(){
  const uid=currentUid();if(!uid||!visible())return;
  const accountEpoch=previewAccountEpoch;
  const cached=peekTowerPreview();
  if(cached){applyTowerPreview(cached);return;}
  const data=await preloadTowerPreview();
  if(currentUid()===uid&&previewAccountEpoch===accountEpoch&&visible())applyTowerPreview(data);
}
const homeRealmBadges=Object.freeze({凡人:'00',煉氣:'01',築基:'02',金丹:'03',元嬰:'04',化神:'05',煉虛:'06',合體:'07',渡劫:'08',半仙:'09',真仙:'10'});
let portraitJob=null;
function refreshLobbyPortrait() {
  const portrait=$('sect-lobby-portrait');
  if(!portrait)return Promise.resolve(false);
  const uid=currentUid(),player=window.getCurrentUserData?.();
  const gender=uid&&(!player?.uid||player.uid===uid)&&player?.storyProgressV1?.gender;
  if(!['female','male'].includes(gender)||$('page-home')?.hasAttribute('data-home-novice')){
    portraitJob=null;portrait.hidden=true;portrait.removeAttribute('src');return Promise.resolve(false);
  }
  const source='/assets/home-v2/lobby/player-'+gender+'.webp?v=neutral';
  const key=uid+'|'+source;
  if(portraitJob?.key===key)return portraitJob.promise;
  const entry={key,promise:null};portraitJob=entry;
  const current=()=>portraitJob===entry&&uid===currentUid()&&portrait.getAttribute('src')===source;
  if(portrait.getAttribute('src')!==source){portrait.hidden=true;portrait.src=source;}
  const commit=()=>{const ok=!!portrait.naturalWidth&&(!portrait.currentSrc||portrait.currentSrc.endsWith(source));if(current()&&ok)portrait.hidden=false;return current()&&ok;};
  // The browser can already have decoded the cached image before any load
  // event listener is installed. Do not wait for a second event.
  if(portrait.complete&&portrait.naturalWidth){entry.promise=Promise.resolve(commit());return entry.promise;}
  const warm=window.QAHomeEntryArt?.warmPortrait?.(player,uid);
  entry.promise=Promise.resolve(warm).then(async()=>{
    if(!current())return false;
    try{await portrait.decode?.();}catch(_){}
    return commit();
  }).catch(()=>false);
  return entry.promise;
}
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
  recordRealmMotion(uid,index,current);
  const badge=current&&Object.hasOwn(homeRealmBadges,current.name)?homeRealmBadges[current.name]:null;
  if(badge)slot.dataset.homeV2Badge=badge;else delete slot.dataset.homeV2Badge;
  const pct=bar?.style?.width;
  const displayed=$('xiuxian-realm')?.textContent?.trim(),sub=$('xiuxian-sub')?.textContent?.trim();
  panel.dataset.homeV2Near=String(!!(current&&index<realms.length-1&&displayed===current.name&&sub===current.sub&&typeof pct==='string'&&/^\d+(?:\.\d+)?%$/.test(pct)&&parseFloat(pct)>=90));
}

function refreshNoviceHome(){
  const root=$('page-home'),button=$('btn-home-start'),label=$('home-novice-action-label');
  const more=$('home-novice-more'),tools=more?.parentElement;
  if(!root||!button||!label||!tools)return;
  const step=window.firstAnswerGuideStep?.(currentUid())??-1;
  const novice=step>=0;
  const training=step>=10;
  if(novice)root.dataset.homeNovice=training?'training':'trial';
  else {
    delete root.dataset.homeNovice;
    more.setAttribute('aria-expanded','false');
  }
  label.hidden=!novice;
  tools.hidden=!novice;
  if(training)button.dataset.homeTrain='true';
  else delete button.dataset.homeTrain;
  if(novice){
    const text=training?(step>=13?'繼續武器修煉':'前往修煉・裝備武器'):(step===0?'開始問道':'繼續試煉');
    if(label.textContent!==text)label.textContent=text;
  }
}
function update(){
  refreshNoviceHome();
  refreshLobbyPortrait();
  refreshRealmDecoration();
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
    case 'rank':
      window.switchToPage?.('page-rank');window.loadLeaderboard?.();return;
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
  syncHomeViewport();refreshHomeMotion();
  try{
    const stage=window.parent?.document?.getElementById('game-stage');
    if(stage&&typeof ResizeObserver==='function')new ResizeObserver(syncHomeViewport).observe(stage);
  }catch(_){}
  window.addEventListener('resize',syncHomeViewport,{passive:true});
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>{resetRealmMotion();refreshHomeMotion();refreshRealmDecoration();});
  window.addEventListener('realm-breakthrough',onConfirmedRealmBreakthrough);
  $('xiuxian-panel')?.addEventListener('animationend',event=>{
    if(event.animationName==='home-v2-upgrade')delete $('xiuxian-panel').dataset.homeV2Upgrade;
  });
  window.addEventListener('qingyun:first-guide-progress',update);
  const portrait = $('sect-lobby-portrait');
  portrait?.addEventListener('load',()=>{if(portrait.naturalWidth&&portrait.getAttribute('src')&&(!portrait.currentSrc||portrait.currentSrc.endsWith(portrait.getAttribute('src')))&&portraitJob?.key.startsWith(currentUid()+'|'))portrait.hidden=false;});
  portrait?.addEventListener('error',()=>{portrait.hidden=true;portraitJob=null;});
  $('btn-home-start')?.addEventListener('click',event=>{
    if(event.currentTarget.dataset.homeTrain!=='true')return;
    event.stopImmediatePropagation();
    const training=$('nav-training');
    if(training&&!training.hidden&&!training.disabled&&!training.classList.contains('hidden'))training.click();
    else window.showToast?.('修煉正在準備，請稍後再試。');
  },true);
  $('home-novice-more')?.addEventListener('click',event=>{
    const button=event.currentTarget;
    button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));
  });
  $('home-novice-skip')?.addEventListener('click',()=>{
    window.skipFirstAnswerGuide?.(currentUid());
    $('btn-home-start')?.focus({preventScroll:true});
  });
  root.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-home-action]');
    if(button&&root.contains(button)&&!button.disabled&&button.getAttribute('aria-disabled')!=='true')activate(button.dataset.homeAction);
  });
  for(const name of ['xiuxian:user-data-ready','xiuxian:user-ready','xiuxian:stats-updated','xiuxian:tactical-power-updated','xiuxian:quest-progress-updated'])
    window.addEventListener(name,event=>{if(name==='xiuxian:user-data-ready'||name==='xiuxian:user-ready')resetRealmMotion();update();});
  window.addEventListener('xiuxian:tower-preview-updated',event=>{if(event.detail?.uid===currentUid()&&visible())applyTowerPreview(event.detail.value);});
  window.addEventListener('xiuxian:tactical-trial-updated',event=>{
    if(!currentUid()||event.detail?.uid!==currentUid())return;
    if(peekTowerPreview())return;
    const scene=Ecology.fromBattle({mode:'pve',trial:event.detail.trial,
      terrain:event.detail.terrain,map:event.detail.map});
    if(scene){
      if(selectedUid!==currentUid()){
        selectedUid=currentUid();loadedPreview=null;clearPreviewImage();
      }
      display(scene);
    }
  });
  $('home-trial-ecology-image')?.addEventListener('error',()=>{
    // A late browser image failure must not hide the real stage or actions.
    const disc=document.querySelector('#home-realm-emblem .home-realm-disc');
    const image=$('home-trial-ecology-image');
    if(disc&&disc.dataset.imageState==='ready'&&image?.complete&&!image.naturalWidth){
      // A late high-resolution image failure restores the already warmed
      // compact artwork of the SAME scene before attempting a default.
      if(loadedPreview&&!previewImageFallback&&!image.src.endsWith(loadedPreview.smallImage)){
        image.srcset='';image.src=loadedPreview.smallImage;
      }else if(loadedPreview&&!previewImageFallback&&loadedPreview.image!==Ecology.DEFAULT.image){
        renderPreviewImage(loadedPreview,true);
      }else{disc.dataset.imageState='failed';previewImageKey='';}
    }
  });
  const realmObserver=new MutationObserver(refreshRealmDecoration);
  for(const id of ['xiuxian-realm','xiuxian-sub','xiuxian-progress']){
    const node=$(id);if(node)realmObserver.observe(node,{attributes:true,attributeFilter:['style'],childList:true,characterData:true,subtree:true});
  }
  window.addEventListener('xiuxian:immortals-updated',refreshRealmDecoration);
  mirrorAlert('quest-ready-dot','quest');
  mirrorAlert('meditation-pending-dot','meditation');
  const observer=new MutationObserver(()=>{resetRealmMotion();refreshHomeMotion();if(visible())update();else refreshRealmDecoration();});
  observer.observe(root,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{resetRealmMotion();refreshHomeMotion();if(!document.hidden)update();else refreshRealmDecoration();});
  window.addEventListener('pageshow',()=>{resetRealmMotion();syncHomeViewport();refreshHomeMotion();update();});
  window.addEventListener('focus',update);
  update();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
