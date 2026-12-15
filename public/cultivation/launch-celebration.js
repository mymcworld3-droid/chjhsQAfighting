import './launch-weapon-skins.js';
import { authenticatedMainFetch, getMainUser } from './data/project-repository.js';
import { resolvePlayerAvatar } from './profile-avatar.js';

const CENTER = 'page-launch-celebration';
const SHOP = 'page-launch-shop';
const TRIAL = 'page-launch-trial';
const WARDROBE = 'page-launch-wardrobe';
const PREVIEW_PHASES = [['earning','活動期間'],['exchange','最後兌換'],['ended','常駐祖庭']];
const TABS = [['overview','慶典總覽'],['login','七日仙緣'],['daily','日常修行'],
  ['starter','初入仙途'],['realm','問道登仙'],['community','青雲共築'],['trial','開山試煉']];
const ACTIVITY_COPY = {
  overview:'青雲初啟・萬道爭鳴', login:'累計登入，七日仙緣', daily:'每日問道與靜心閉關',
  starter:'六項修行，初踏仙途', realm:'突破境界，循道登仙',
  community:'同心修行，復甦靈脈', trial:'自備武器・築基、金丹、化神'
};
const CATEGORIES = [['all','全部'],['weapon','武器'],['skin','武器外觀'],['frame','頭像框'],['keepsakes','紀念收藏'],['resource','資源'],['affordable','可兌換']];
const ASSETS = '/assets/launch-celebration/';
const WEAPON = 'sword-qingyun-founder';
const FRAME = 'qingyun-first-light';
const { SKINS, SKIN_NAMES, SKIN_WEAPONS, skinForWeapon, selectedSkin } = globalThis.QALaunchWeaponSkins;
const COMMUNITY_STAGES = ['靈脈初醒','靈氣匯聚','青雲鼎盛','萬道齊鳴','仙門大開'];
const NAME = {
  ...SKIN_NAMES, [WEAPON]:'青雲開山劍', [FRAME]:'青雲初啟', 'qingyun-pioneer':'青雲先行者',
  'qingyun-first-disciple':'初代修士', 'qingyun-path-begins':'仙途初啟', 'qingyun-builder':'青雲共築者',
  'qingyun-founder-token':'青雲開山令'
};
const SKIN_COLORS = {sword:'#bde7da',totem:'#c5c985',bow:'#bcdfef'};
const ART = {
  [WEAPON]:['founder-sword.webp',''],
  [SKINS.sword]:['skin-liuguang.webp',''],
  [SKINS.totem]:['skin-zhenyue.webp',''],
  [SKINS.bow]:['skin-zhuxing.webp',''],
  [FRAME]:['frame-first-light.png',''],
  'qingyun-first-disciple':['title-first-disciple.webp',''],
  'qingyun-path-begins':['title-path-begins.webp',''],
  'qingyun-builder':['title-builder.webp',''],
  'qingyun-pioneer':['title-pioneer.webp',''],
  'qingyun-founder-token':['founder-token.webp',''],
  'spirit-stones':['','/assets/items/gold.webp'],
  'weapon-dungeon-ticket':['','/assets/items/weapon-dungeon-ticket.webp']
};
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt = value => Number(value || 0).toLocaleString('zh-TW');
const time = value => new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short',hour12:false}).format(value);
const currentId = () => document.querySelector('.page-section.active-page')?.id;
const show = id => window.switchToPage?.(id);
const live = value => value && ['earning','exchange'].includes(value.phase);
const adminAccount = () => window.getCurrentUserData?.()?.isAdmin === true || state?.phase === 'admin-preview';
let state = null, owner = '', tab = 'overview', category = 'all', working = false, lastCheck = 0;
let collection = {}, selected = {}, armedAction = 'move', centerScroll = 0, trialFocus = '';
let requestSequence = 0, refreshPromise = null, soloQueue = Promise.resolve(), lastSeen = 0, receipt = null;
let statusRetryAt=0,titleRetryAt=0,personalReceipt=null;
let countdown = null, festivalClock = null, festivalClockAnchor = 0, festivalClockServer = 0, festivalEnter = true;
let guardianStrike = null, guardianTimer = null;
let preview = null;
const TITLE_IDS=new Set(['qingyun-pioneer','qingyun-first-disciple','qingyun-path-begins','qingyun-builder']);
let collectionOwner='',collectionRead=null,collectionReadAt=0,appearanceRevision=0;
const remoteTitles=new Map();
let titlesScheduled=false,titlesPending=false,titleEpoch=0;
function titleMarkup(id){
  return TITLE_IDS.has(id)?`<span class="launch-live-title"><strong>${escape(NAME[id])}</strong>${asset(...ART[id])}</span>`:'';
}
function paintTitle(node,id){
  const valid=TITLE_IDS.has(id)?id:'';
  if(node.dataset.launchRenderedTitle===valid&&node.hidden===!valid)return;
  node.dataset.launchRenderedTitle=valid;
  node.innerHTML=titleMarkup(valid);node.hidden=!valid;
}
function syncTitles(){
  if(document.visibilityState==='hidden'||Date.now()<titleRetryAt)return;
  const uid=getMainUser()?.uid||'';
  const own=uid&&collectionOwner===uid?selected.title:null;
  document.querySelectorAll('[data-launch-own-title]').forEach(node=>paintTitle(node,own));
  const now=Date.now(), missing=new Set();
  document.querySelectorAll('[data-launch-player-title]').forEach(node=>{
    const target=node.dataset.launchPlayerTitle;
    const page=node.closest('.page-section');
    if(page&&!page.classList.contains('active-page'))return;
    if(!uid||!/^[a-zA-Z0-9_-]{1,128}$/.test(target)){paintTitle(node,null);return;}
    if(target===uid){paintTitle(node,own);return;}
    const entry=remoteTitles.get(target);
    paintTitle(node,entry?.id);
    if(!entry||now-entry.at>300000)missing.add(target);
  });
  if(!uid||titlesPending||!missing.size)return;
  const ids=[...missing].slice(0,50),epoch=titleEpoch;
  titlesPending=true;
  let success=false;
  void api('profile',{uids:ids}).then(data=>{
    if(epoch!==titleEpoch||getMainUser()?.uid!==uid)return;
    ids.forEach(id=>remoteTitles.set(id,{id:TITLE_IDS.has(data.titles?.[id])?data.titles[id]:null,at:Date.now()}));
    while(remoteTitles.size>1000)remoteTitles.delete(remoteTitles.keys().next().value);
    success=true;titleRetryAt=0;
  }).catch(error=>{titleRetryAt=Date.now()+(error.status===429?60000:10000);}).finally(()=>{
    if(epoch!==titleEpoch)return;
    titlesPending=false;
    if(success)scheduleTitles();
  });
}
function scheduleTitles(){
  if(titlesScheduled)return;
  titlesScheduled=true;
  queueMicrotask(()=>{titlesScheduled=false;syncTitles();});
}
function acceptCollection(data,uid){
  if(!uid||getMainUser()?.uid!==uid||!data?.selected)return;
  collection=data.collection||{};selected=data.selected||{};
  collectionOwner=uid;collectionReadAt=Date.now();
  scheduleTitles();
}


async function api(path, input) {
  const response = await authenticatedMainFetch('/api/launch-celebration/' + path, input === undefined ? {} : {
    method:'POST', body:JSON.stringify(input)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw Object.assign(new Error(result.error || '慶典連線中斷，請稍後再試'), { status:response.status });
  return result;
}

function asset(file, fallback = '', alt = '', classes = '') {
  if (!file && !fallback) return '';
  return `<img class="${classes}" src="${escape(file ? ASSETS + file : fallback)}" alt="${escape(alt)}"
    ${file && fallback ? `data-launch-fallback="${escape(fallback)}"` : ''} decoding="async">`;
}

const seal = amount => `<span class="launch-seals">${asset('seal-mark.webp','/assets/interface/battle-resource-jade.svg')}<b>${fmt(amount)}</b><small>令印</small></span>`;
const button = (label, action, value = '', extra = '') =>
  `<button type="button" data-launch="${action}" data-value="${escape(value)}" ${extra}>${escape(label)}</button>`;
const metric = (value, max) => `<progress max="${max}" value="${Math.min(max,value)}"></progress> <span>${fmt(value)} / ${fmt(max)}</span>`;
const message = (text = '', error = false) => {
  const output = $(currentId())?.querySelector('[data-launch-message]');
  if (output) { output.textContent = text; output.classList.toggle('is-error', error); }
  else if (text && error) window.showToast?.(text);
};


/* Warm real event artwork after entering the signed-in home, independently of
   reward/status requests. Two low-priority decoders prevent a burst of large
   images from competing with login, questions or the battle renderer. */
const ART_GROUPS = {
  overview: ['hero-landscape.webp','seal-mark.webp', ...TABS.slice(1).map(([id])=>`activity-${id}.webp`),'promo-seals.webp'],
  shop: ['shop-landscape.webp','shop-portrait.webp','promo-collection.webp',
    ...Object.values(ART).map(([file])=>file).filter(Boolean),'/assets/items/gold.webp','/assets/items/weapon-dungeon-ticket.webp'],
  community: Array.from({length:5},(_,i)=>`community-stage-${i+1}.webp`),
  trial: ['ancestral-hall-entry.webp','guardian-portrait.webp','ancestral-hall-board.webp',
    'guardian-idle.webp','guardian-windup.webp','guardian-attack.webp',
    'qingyun-cut-cloud.webp','qingyun-return-wind.webp','qingyun-open-sky.webp']
};
const artUrl = file => file.startsWith('/') ? file : ASSETS + file;
const allArt = [...new Set(Object.values(ART_GROUPS).flat().map(artUrl))];
const artLoaded = new Set(), artRunning = new Set(), artAttempts = new Map();
const artFailed = new Set(), artRetryAt = new Map(), artPinned = new Map();
const artCritical = new Set(ART_GROUPS.overview.slice(0,8).map(artUrl));
let artQueue = [], artTimer = null, startupArt = false;
function artAllowed() {
  if (!getMainUser()?.uid || document.visibilityState === 'hidden') return false;
  const page = currentId();
  if ([CENTER,SHOP,TRIAL].includes(page)) return true;
  if (startupArt && !window.__xiuxianFeaturesReady) return true;
  return page === 'page-home' && (state?.phase !== 'ended' || adminAccount());
}
function artProgress() {
  window.dispatchEvent(new CustomEvent('xiuxian:launch-art-warmup',{detail:{
    total:allArt.length, ready:[...artLoaded], failed:[...artFailed], pending:artQueue.length, active:artRunning.size
  }}));
}
async function warmArt(url) {
  const early=window.QAHomeEntryArt;
  if (early?.has(url)) return true;
  const pending=early?.get(url);
  if (pending && await pending) return true;
  return new Promise(resolve=>{
    const image = new Image();
    let done=false;
    const finish=ok=>{
      if(done)return;
      done=true;clearTimeout(timer);image.onload=image.onerror=null;
      if(ok && artCritical.has(url)) artPinned.set(url,image);
      if(!ok) image.removeAttribute('src');
      resolve(ok);
    };
    const timer=setTimeout(()=>finish(false),8000);
    image.decoding='async';image.loading='eager';image.fetchPriority='low';
    const decode=()=>Promise.resolve().then(()=>image.decode?.()).then(()=>finish(image.naturalWidth>0),()=>finish(image.naturalWidth>0));
    image.onload=decode;image.onerror=()=>finish(false);
    image.src=url;
    if(image.complete && image.naturalWidth>0) decode();
  });
}
function scheduleArt(delay=80) {
  if(artTimer!==null) return;
  artTimer=setTimeout(()=>{artTimer=null;pumpArt();},delay);
}
function pumpArt() {
  if(!artAllowed())return;
  while(artRunning.size<2) {
    const index=artQueue.findIndex(url=>!artRunning.has(url)&&!artLoaded.has(url)&&!artFailed.has(url)&&(artRetryAt.get(url)||0)<=Date.now());
    if(index<0)break;
    const [url]=artQueue.splice(index,1);
    artRunning.add(url);artAttempts.set(url,(artAttempts.get(url)||0)+1);
    void warmArt(url).then(ok=>{
      artRunning.delete(url);
      if(ok){artLoaded.add(url);artRetryAt.delete(url);}
      else if(artAttempts.get(url)<2){artRetryAt.set(url,Date.now()+1500);artQueue.push(url);}
      else artFailed.add(url);
      artProgress();scheduleArt(30);
    });
  }
  if(artQueue.length && artRunning.size===0) {
    const next=Math.min(...artQueue.map(url=>artRetryAt.get(url)||Date.now()));
    scheduleArt(Math.max(80,next-Date.now()));
  }
  artProgress();
}
function queueArt(group='overview',urgent=false) {
  if(!artAllowed())return;
  const preferred=ART_GROUPS[group]||ART_GROUPS.overview;
  const ordered=group==='shop' && window.matchMedia?.('(orientation: portrait)')?.matches
    ? ['shop-portrait.webp',...preferred] : preferred;
  artQueue=[...new Set([...ordered.map(artUrl),...artQueue,...allArt])]
    .filter(url=>!artLoaded.has(url)&&!artRunning.has(url)&&!artFailed.has(url));
  // Only a user intent can accelerate the existing queue; never await images
  // before navigation. Already loaded resources stay deduplicated.
  if(urgent && artTimer!==null){clearTimeout(artTimer);artTimer=null;}
  if(artQueue.length)scheduleArt(urgent?0:100);
  artProgress();
}

// Display only an actual server-published schedule; a draft or an
// unavailable server must not turn into a fabricated countdown.
const validSchedule=view=>[view?.startAt,view?.earnEnd,view?.shopEnd].every(Number.isFinite)&&view.startAt<view.earnEnd&&view.earnEnd<view.shopEnd;
const shortDate=value=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric'}).format(value);
function scheduleMarkup(view){
  if(!validSchedule(view))return '';
  return `<div class="launch-public-schedule" aria-label="活動時間（台灣時間）"><small>活動時間 · 台灣時間</small><span>慶典開放 <b>${time(view.startAt)}</b></span><span>令印取得截止 <b>${time(view.earnEnd)}</b></span><span>寶閣兌換截止 <b>${time(view.shopEnd)}</b></span></div>`;
}
function banner() {
  const entry = document.querySelector('[data-launch-entry]');
  if (entry) {
    // Homepage discovery is independent of the server's reward/publication gate.
    // Keep the entry visible before launch and during status failures; retire it only
    // after a verified end. A draft or unavailable status never enables transactions.
    entry.hidden = state?.phase === 'ended' && !adminAccount();
    entry.dataset.launchPhase = state?.phase || 'unknown';
    entry.classList.toggle('is-exchange',state?.phase==='exchange');
    const art=entry.querySelector('.home-action-art');
    const src=ASSETS+(state?.phase==='exchange'?'promo-seals.webp':'hero-landscape.webp');
    if(art && art.getAttribute('src')!==src) art.src=src;
    entry.querySelector('b').hidden = adminAccount() || !(live(state) && state.balance > 0);
    entry.querySelector('small').textContent = adminAccount() ? '管理員預覽'
      : validSchedule(state) && state.phase==='exchange' ? shortDate(state.shopEnd)+' 兌換截止'
      : validSchedule(state) && state.phase==='earning' ? shortDate(state.earnEnd)+' 活動截止'
      : validSchedule(state) && state.phase==='inactive' ? shortDate(state.startAt)+' 開放'
      : state?.phase==='inactive' ? '尚未開放' : '查看慶典';
  }
  const permanent = document.querySelector('[data-launch-permanent]');
  if (permanent) permanent.hidden = !state?.permanentUnlocked || adminAccount();
}

function applyData(data) {
  if(personalReceipt&&data.phase==='earning'&&personalReceipt.asOf>=Number(data.now||0)&&personalReceipt.earned>=Number(data.earned||0)&&personalReceipt.spent>=Number(data.spent||0)){
    data={...data,earned:personalReceipt.earned,spent:personalReceipt.spent,balance:personalReceipt.balance,today:Math.max(data.today||0,personalReceipt.answers||0),contribution:Math.max(data.contribution||0,personalReceipt.contributed||0)};
  }
  state = data;
  lastCheck=Date.now();
  festivalClockAnchor=Date.now();festivalClockServer=Number(data.now)||festivalClockAnchor;
  if(data.selected)acceptCollection(data,getMainUser()?.uid);
  banner();
  if (currentId()==='page-home') queueArt('overview');
  if (countdown) clearTimeout(countdown);
  const deadline = data.phase === 'earning' ? data.earnEnd : data.phase === 'exchange' ? data.shopEnd : data.phase==='inactive'&&validSchedule(data)?data.startAt:null;
  if (deadline) countdown = setTimeout(() => void refresh(true), Math.min(2147483000,Math.max(1000, deadline - data.now + 100)));
}

async function refresh(force = false) {
  const uid = getMainUser()?.uid || '';
  if (preview && preview.uid!==uid) {
    preview = null;
    if ([CENTER,SHOP,TRIAL].includes(currentId())) show('page-home');
  }
  if (uid !== owner) {
    owner = uid; state = null; personalReceipt=null;collection = {}; selected = {}; lastSeen = 0; receipt = null;
    collectionOwner='';collectionRead=null;collectionReadAt=0;appearanceRevision++;
    remoteTitles.clear();titleEpoch++;titlesPending=false;scheduleTitles();
    clearTimeout(guardianTimer); guardianStrike = null;
    requestSequence++; refreshPromise = null; lastCheck = 0; statusRetryAt=0; titleRetryAt=0; banner();
  }
  if (!uid) return;
  // Preview never calls the settling status endpoint. Server independently rejects admin earning.
  if (preview || adminAccount()) { banner(); return state; }
  if (refreshPromise) return refreshPromise;
  if(Date.now()<statusRetryAt)return state;
  const statusTTL=live(state)?60000:300000;
  if (!force && Date.now() - lastCheck < statusTTL) return state;
  const sequence = ++requestSequence,revision=appearanceRevision;
  refreshPromise = (async () => {
    const data = await api('status');
    if (sequence !== requestSequence || getMainUser()?.uid !== uid) return null;
    lastCheck = Date.now();statusRetryAt=0;
    if(revision!==appearanceRevision&&data.selected){data.selected=selected;data.collection=collection;}
    applyData(data);
    if ([CENTER, SHOP, TRIAL].includes(currentId())) render();
    return data;
  })().catch(error => {
    if(sequence===requestSequence)statusRetryAt=Date.now()+(error.status===429?60000:5000);
    if ([CENTER, SHOP, TRIAL].includes(currentId())) message(error.message, true);
    return null;
  }).finally(() => { if (sequence === requestSequence) refreshPromise = null; });
  return refreshPromise;
}

function header(title, back, state, balance = true) {
  const exitLabel = preview?.origin === 'page-admin' ? '返回慶典營運' : '返回宗門';
  const previewBar = preview ? `<aside class="launch-preview-bar"><strong>管理員預覽</strong>
    <span>戰鬥試玩不計進度 · 寶閣可使用管理員專用額度</span>${back==='center'?button(exitLabel,'preview-close'):''}
    ${tabs(PREVIEW_PHASES,state.phase,'preview-phase','預覽階段')}</aside>` : '';
  const subtitle = title==='青雲慶典' ? '青雲初啟・萬道爭鳴' : title==='開山寶閣' ? '開山令印・限定珍藏' : '開山之試・以劍證道';
  const backLabel = back === 'center' ? '返回慶典' : exitLabel;
  return `<header class="launch-bar">${button(backLabel,back,'',`class="launch-back" aria-label="${backLabel}"`)}
    <div class="launch-title-lockup"><h2>${title}</h2><span>${subtitle}</span></div>${balance && (!preview || title==='開山寶閣') ? seal(state.balance) : ''}</header>
    ${previewBar}<p class="launch-message" role="status" aria-live="polite" data-launch-message></p>`;
}
function rows(items) {
  return `<ul class="launch-rows">${items.map(({ name, detail, amount, credited, action, label, badge, art }) =>
    `<li><div class="launch-row-content">${art ? asset(art,'','','launch-stage-thumb') : ''}<div><strong>${escape(name)}</strong>${detail ? `<div class="launch-detail">${detail}</div>` : ''}</div></div>
      ${amount ? seal(amount) : ''}
      ${credited ? '<small class="launch-earned">已入帳</small>' : action ? button(label || '前往', action) : `<small>${escape(badge || '未達成')}</small>`}
    </li>`).join('')}</ul>`;
}

function communityBody(state) {
  const r = state.rules, goals = r.goals;
  const completed = goals.filter(goal => state.global >= goal).length;
  const next = goals[completed], previous = goals[completed-1] || 0;
  const phase = completed ? COMMUNITY_STAGES[completed-1] : '靈脈沉寂';
  const scene = Math.max(1,completed);
  const qualified = state.contribution >= 20;
  const finished = completed === goals.length;
  const progress = (value,max) => Math.max(0,Math.min(100,100*value/Math.max(1,max)));
  const day = Math.max(0,Math.min(20,state.today || 0));
  const credited = index => Array.isArray(state.ledger)
    ? state.ledger.some(entry=>entry.id==='community/'+index)
    : !preview && qualified && state.global>=goals[index];
  const stageCards = goals.map((goal,index)=>{
    const reached = state.global >= goal, paid = credited(index);
    const status = paid ? '已入帳' : reached ? (qualified ? '已達成' : '待個人達標')
      : index===completed ? '復甦中' : '尚未復甦';
    return `<li class="launch-vein-node ${reached?'is-awake':index===completed?'is-next':'is-dormant'}" data-stage="${index+1}" data-state="${reached?'reached':index===completed?'next':'locked'}">
      <div class="launch-vein-art">${asset(`community-stage-${index+1}.webp`,'','','launch-stage-thumb')}<span class="launch-vein-rank">${['壹','貳','參','肆','伍'][index]}</span></div>
      <div class="launch-vein-node-copy"><strong>${COMMUNITY_STAGES[index]}</strong><small>${fmt(goal)} 題</small>
      <span class="launch-vein-reward">${seal(r.community)}</span><span class="launch-vein-status">${status}</span></div></li>`;
  }).join('');
  return `<section class="launch-vein" data-completed="${completed}">
    <figure class="launch-community-scene launch-vein-scene">
      ${asset(`community-stage-${scene}.webp`,'','目前靈脈景象')}
      <div class="launch-vein-aura" aria-hidden="true"></div>${festivalMotion('community')}
      <div class="launch-vein-heading"><span>宗門共築 · 全服同心</span><h3>青雲共築</h3><p>同心修行，復甦靈脈</p></div>
      <figcaption><span class="launch-vein-phase">靈脈 · ${phase}</span><strong>${completed} / ${goals.length} 階</strong></figcaption>
    </figure>
    <div class="launch-vein-meter"><div class="launch-vein-meter-top"><span>全服靈氣</span><strong>${fmt(state.global)} <small>/ ${fmt(goals.at(-1))} 題</small></strong></div>
      <div class="launch-vein-track" role="progressbar" aria-label="全服有效答題" aria-valuemin="0" aria-valuemax="${goals.at(-1)}" aria-valuenow="${Math.min(state.global,goals.at(-1))}"><i style="width:${progress(state.global,goals.at(-1))}%"></i></div>
      <div class="launch-vein-next"><span>${finished?'五階靈脈已全部復甦':`下一階 · ${COMMUNITY_STAGES[completed]}`}</span><span>${finished?'仙門大開':`尚需 ${fmt(next-state.global)} 題`}</span></div>
      ${finished?'':`<div class="launch-vein-track launch-vein-track-next" role="progressbar" aria-label="下一階復甦進度" aria-valuemin="0" aria-valuemax="${next-previous}" aria-valuenow="${Math.max(0,state.global-previous)}"><i style="width:${progress(state.global-previous,next-previous)}%"></i></div>`}
    </div>
    <h4 class="launch-vein-path-title">靈脈復甦之路</h4>
    <ol class="launch-vein-path" aria-label="五階靈脈里程碑">${stageCards}</ol>
    <section class="launch-vein-personal"><div class="launch-vein-personal-head">${asset('activity-community.webp','','','launch-vein-emblem')}<div><h4>吾之修行</h4><span class="launch-vein-qualification">${qualified?'已取得全服獎勵資格':'累計貢獻 20 題，解鎖全服獎勵'}</span></div></div>
      <div class="launch-vein-personal-stats"><div><small>我的貢獻</small><strong>${fmt(state.contribution)} <small>題</small></strong><div class="launch-vein-track" role="progressbar" aria-label="個人領獎資格" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${Math.min(state.contribution,20)}"><i style="width:${progress(state.contribution,20)}%"></i></div></div>
      <div><small>今日已計入</small><strong>${day} <small>/ 20 題</small></strong><div class="launch-vein-track" role="progressbar" aria-label="今日共築貢獻" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${day}"><i style="width:${progress(day,20)}%"></i></div></div></div>
      <p>${state.phase==='exchange'?'共築已結束，目前僅開放寶閣兌換。':'有效作答自動匯入靈脈，每日最多計入 20 題；達標獎勵自動入帳。'}</p>
      ${state.phase==='earning'?button('前往問道 · 匯聚靈氣','solo','','class="launch-primary launch-vein-cta"'):''}
    </section></section>`;
}

// Read only verified progress already supplied by the event server.
function festivalActivities(view){
  const r=view.rules, count=rows=>rows.filter(row=>row.credited).length;
  const clamp=(value,max)=>Math.max(0,Math.min(max,Number(value)||0));
  const daily=clamp(view.today,10), meditation=clamp(view.meditation,4);
  const global=clamp(view.global,r.goals.at(-1)), trial=view.trials.filter(row=>row.cleared).length;
  return [
    {id:'login',value:clamp(view.login,7),max:7,detail:'累計登入',unit:'日',reward:r.login*7},
    {id:'daily',value:daily,max:10,detail:'今日問道',unit:'題',reward:r.daily*28+r.meditation*4,extra:'閉關 '+meditation+'/4 日',complete:daily===10&&meditation===4},
    {id:'starter',value:count(view.tasks),max:view.tasks.length,detail:'已完成任務',unit:'項',reward:r.task*6},
    {id:'realm',value:count(view.realms),max:view.realms.length,detail:'已達境界',unit:'階',reward:r.realm*3},
    {id:'community',value:global,max:r.goals.at(-1),detail:'全服有效答題',unit:'題',reward:r.community*5,extra:'我的貢獻 '+fmt(view.contribution)+' 題',complete:global>=r.goals.at(-1)&&view.contribution>=20},
    {id:'trial',value:trial,max:view.trials.length,detail:'已通關',unit:'階',reward:r.trials.reduce((a,b)=>a+b,0)}
  ].map(item=>({...item,complete:item.complete??item.value>=item.max}));
}
// Each festival scene has its own bounded, decorative motion layer.
// Fixed positions and negative delays avoid random layout or JS animation loops.
function festivalMotion(theme='overview'){
  const counts={overview:18,login:9,daily:9,starter:10,realm:12,community:16,shop:12,trial:14};
  const count=counts[theme]||9;
  const motes=Array.from({length:count},(_,i)=>`<i class="launch-festival-mote" style="--mote-x:${8+(i*37)%89}%;--mote-y:${12+(i*23)%78}%;--mote-size:${2+i%4}px;--mote-delay:${-i*1.37}s;--mote-duration:${5+i%5}s"></i>`).join('');
  const ribbons=Array.from({length:3},(_,i)=>`<i class="launch-motion-ribbon" style="--ribbon-i:${i};--ribbon-delay:${-i*4}s"></i>`).join('');
  const ornaments=theme==='overview'
    ? '<span class="launch-festival-lanterns"><i class="launch-festival-lantern"></i><i class="launch-festival-lantern"></i><i class="launch-festival-lantern"></i></span><span class="launch-festival-lanterns launch-lanterns-distant"><i class="launch-festival-lantern"></i><i class="launch-festival-lantern"></i></span>'
    : ['community','realm','trial','shop'].includes(theme)?'<i class="launch-motion-array"></i><i class="launch-motion-array launch-motion-array-inner"></i>':'';
  return `<span class="launch-festival-atmosphere launch-motion-scene" data-motion-theme="${theme}" aria-hidden="true">
    <i class="launch-festival-mist"></i>${ribbons}${motes}${ornaments}
  </span>`;
}
function stopFestivalClock(){if(festivalClock!==null)clearInterval(festivalClock);festivalClock=null;}
function startFestivalClock(){
  stopFestivalClock();
  const target=$(CENTER)?.querySelector('[data-festival-countdown]');
  if(!target||preview||currentId()!==CENTER||document.visibilityState==='hidden')return;
  const deadline=Number(target.dataset.festivalCountdown);
  if(!Number.isFinite(deadline))return;
  const tick=()=>{
    if(!target.isConnected||currentId()!==CENTER||preview||document.visibilityState==='hidden'){stopFestivalClock();return;}
    const now=festivalClockServer+Math.max(0,Date.now()-festivalClockAnchor);
    const seconds=Math.max(0,Math.ceil((deadline-now)/1000));
    const days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),mins=Math.floor(seconds%3600/60),secs=seconds%60;
    target.textContent=seconds?`${days} 日 ${String(hours).padStart(2,'0')}:${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`:'活動階段確認中';
    if(!seconds)stopFestivalClock();
  };
  tick();if(deadline>festivalClockServer+Math.max(0,Date.now()-festivalClockAnchor))festivalClock=setInterval(tick,1000);
}
function centerBody(state) {
  const { rules:r } = state;
  if (tab === 'overview') {
    const activities=festivalActivities(state), exchange=state.phase==='exchange';
    const daily=activities.find(row=>row.id==='daily');
    const recommendation=activities.find(row=>row.id==='daily'&&!row.complete)||activities.find(row=>!row.complete);
    const deadline=exchange?state.shopEnd:state.earnEnd;
    return `<div class="launch-hero${exchange?' is-exchange':''}">
      ${festivalMotion()}
      <div class="launch-hero-copy"><span class="launch-hero-kicker"><i aria-hidden="true"></i>${exchange?'最後兌換':'開服限定慶典'}</span>
      <h3>${exchange?'開山寶閣兌換中':'青雲初啟・萬道爭鳴'}</h3>
      <p>聚天下之靈，鑄開山之劍。</p>
      <div class="launch-festival-time"><p class="launch-deadline">${exchange?'兌換截止 ':'活動截止 '}${time(deadline)}</p>
      ${preview?'<small>管理員階段預覽</small>':`<span class="launch-festival-countdown" data-festival-countdown="${deadline}" aria-label="活動剩餘時間"></span>`}</div></div></div>
      ${preview?'':scheduleMarkup(state)}
      <div class="launch-festival-summary">
        <div><small>${preview?'管理員專用令印':'可用令印'}</small><strong>${seal(state.balance)}</strong></div>
        <div><small>${exchange?'今日問道（已結算）':'今日問道'}</small><strong>${daily.value}<small> / 10 題</small></strong></div>
        <div><small>開山試煉</small><strong>${activities.at(-1).value}<small> / 3 階</small></strong></div>
        ${exchange?button('前往兌換','shop','','class="launch-summary-action"'):recommendation?button('繼續修行','tab',recommendation.id,'class="launch-summary-action"'):''}
      </div>
      <div class="launch-festival-section-label"><h4>慶典活動</h4><span>${exchange?'獎勵取得已結束':'選擇活動，繼續修行'}</span></div>
      <div class="launch-overview">${activities.map(item=>`<button type="button" data-launch="tab" data-value="${item.id}" data-activity-complete="${item.complete}">
        ${asset(`activity-${item.id}.webp`)}
        <div class="launch-overview-copy"><strong>${TABS.find(row=>row[0]===item.id)[1]}</strong><span class="launch-overview-description">${ACTIVITY_COPY[item.id]}</span>
        <span class="launch-card-progress-label"><span>${item.detail}</span><b>${fmt(item.value)}/${fmt(item.max)} ${item.unit}</b></span>
        <span class="launch-card-track" aria-hidden="true"><i style="width:${100*item.value/Math.max(1,item.max)}%"></i></span>
        ${item.extra?`<span class="launch-card-extra">${item.extra}</span>`:''}
        <span class="launch-card-reward">最多 <b>${item.reward}</b> 枚令印</span></div>
        <span class="launch-card-arrow" aria-hidden="true">${item.complete?'✓':'›'}</span></button>`).join('')}</div>`;
  }
  if (tab === 'login') return `<div class="launch-login-progress"><p>累計登入 ${state.login} / 7 日，每日首次登入自動入帳。</p><div class="launch-card-track"><i style="width:${Math.min(100,state.login/7*100)}%"></i></div></div>` + rows(
    Array.from({length:7},(_,i)=>({name:`第 ${i+1} 日`,amount:r.login,credited:state.login>i,badge:state.login===i&&state.phase==='earning'?'下次登入':'未解鎖'})));
  if (tab === 'daily') return `<p>每日台灣時間 00:00 重置。答對與答錯均計入有效作答。</p>` + rows([
    ...[5,10].map((max,index)=>({name:'每日問道・'+(index?'貳':'壹'),detail:metric(state.today,max),amount:r.daily,credited:state.today>=max,action:'solo',label:'前往問道'})),
    {name:'靜心閉關',detail:metric(state.meditation,4)+' 日',amount:r.meditation,credited:state.meditation===4,action:'meditation',label:'前往閉關'}
  ]);
  if (tab === 'starter') return rows(state.tasks.map(task=>({name:task.name,detail:escape(task.description)+' · '+metric(task.progress,task.target),
    amount:r.task,credited:task.credited,action:task.action})));
  if (tab === 'realm') return `<p>完成仙道的正式晉升可取得令印。</p>` + rows(state.realms.map(realm=>({
    name:realm.name,amount:r.realm,credited:realm.credited,action:'path',label:'前往仙道'})));
  if (tab === 'community') return communityBody(state);
  return trialScene(state,false);
}
function tabs(choices, active, action, label) {
  return `<nav class="launch-tabs${action==='tab'?' launch-activity-nav':''}" aria-label="${label}">${choices.map(([id,name])=>action==='tab'?
    `<button type="button" data-launch="tab" data-value="${id}" aria-pressed="${id===active}">${asset(id==='overview'?'seal-mark.webp':`activity-${id}.webp`)}<span>${name}</span></button>`:
    button(name,action,id,`aria-pressed="${id===active}"`)).join('')}</nav>`;
}

function renderCenter(state) {
  const root = $(CENTER);
  root.innerHTML = header('青雲慶典','home',state) + `<div class="launch-center-wrap">
    ${tabs(TABS,tab,'tab','慶典活動')}<div class="launch-content" data-activity="${tab}" data-festival-enter="${festivalEnter}">${['overview','community','trial'].includes(tab)?'':`<div class="launch-section-heading">${festivalMotion(tab)}${asset(`activity-${tab}.webp`)}<div><h3>${TABS.find(row=>row[0]===tab)[1]}</h3><p>${ACTIVITY_COPY[tab]}</p></div></div>`}${centerBody(state)}</div></div>
    <footer class="launch-bottom">${button('前往開山寶閣','shop','','class="launch-primary launch-treasure-cta" aria-label="前往開山寶閣"')}<small>以開山令印兌換限定珍寶</small></footer>`;
  festivalEnter=false;
  startFestivalClock();
}

const SHOP_GROUPS = [
  {id:'weapon',name:'鎮閣至寶',hint:'化神靈劍・開服首鑄',categories:['weapon']},
  {id:'appearance',name:'霓裳珍藏',hint:'限定武器外觀與頭像框',categories:['skin','frame']},
  {id:'keepsakes',name:'青雲紀藏',hint:'稱號與開山信物',categories:['title','memento']},
  {id:'resource',name:'修行補給',hint:'靈石與副本券',categories:['resource']}
];
const SHOP_KIND = {weapon:'化神境',skin:'限定外觀',frame:'限定頭像框',title:'限定稱號',memento:'永久紀念',resource:'修行資源'};
function collectionPreview() {
  const tile = (name, image) => `<li>${image}<span>${escape(name)}</span></li>`;
  const item = id => tile(NAME[id], asset(...ART[id]));
  return `<div class="launch-collection-preview">
    <ul class="launch-collection-weapons" aria-label="武器與限定外觀">${[WEAPON,...Object.values(SKINS)].map(item).join('')}</ul>
    <ul class="launch-collection-keepsakes" aria-label="慶典紀念品">${item(FRAME)}${item('qingyun-founder-token')}${tile('開山令印',asset('seal-mark.webp'))}</ul>
  </div>`;
}
function productCard(item, state) {
  const name = SKIN_NAMES[item.id] || item.name;
  const skinWeapon = SKIN_WEAPONS[item.id];
  const remaining = item.limit - item.bought;
  const art = ART[item.id], weapon = item.category === 'weapon';
  const priceOK = state.balance >= item.price;
  const label = remaining <= 0 ? (item.limit === 1 ? '已兌換' : '已達上限') : !item.eligible ? '資格未達' : !priceOK ? '令印不足' : weapon ? '兌換武器' : '兌換';
  const available = remaining>0&&item.eligible&&priceOK;
  const status = remaining<=0 ? 'sold' : !item.eligible ? 'locked' : available ? 'available' : 'unavailable';
  const artwork = art ? `<div class="launch-product-art${item.category==='title'?' launch-title-art':''}" data-item="${item.id}">${asset(...art, '', 'launch-art')}</div>` : '';
  const purchase = `<div class="launch-buy">${seal(item.price)}${button(label,'buy',item.id,available?'class="launch-primary"':'disabled')}</div>`;
  const limit = `<small class="launch-stock">剩餘 ${Math.max(0,remaining)} / ${item.limit}</small>`;
  const slot=Object.keys(SKINS).find(type=>SKINS[type]===item.id)||(['title','frame','memento'].includes(item.category)?item.category:'');
  const owned=!!state.collection?.[item.id];
  const applied=slot&&state.selected?.[slot]===item.id;
  const apply=slot&&owned?button(applied?'取消應用':slot==='memento'?'展示信物':'立即應用','shop-apply',item.id,'class="launch-shop-apply"'):'';
  if (weapon) return `<article class="launch-product launch-featured launch-treasure-feature" data-shop-state="${status}">
    <div class="launch-treasure-display"><div class="launch-treasure-halo" aria-hidden="true"></div>${artwork}<span class="launch-treasure-insignia">化神 · 首鑄</span></div>
    <div class="launch-treasure-info"><span class="launch-treasure-kicker">開山至寶</span><h3>${escape(name)}</h3>
      <p class="launch-treasure-lore">一劍開山，萬道歸宗。</p><p>開服首鑄 · 可提前收藏，化神境解鎖裝備</p>
      <div class="launch-treasure-attributes"><span>攻擊 <b>+220</b></span><span>生命 <b>+100</b></span></div>
      <div class="launch-treasure-meta">${limit}</div>${purchase}
    </div></article>`;
  return `<article class="launch-product launch-vault-slot" data-shop-state="${status}" data-kind="${item.category}">
    <div class="launch-vault-visual">${artwork}<span class="launch-vault-kind">${skinWeapon?`${skinWeapon.name}專用`:SHOP_KIND[item.category]}</span>
      ${remaining<=0?'<span class="launch-vault-owned">已收藏／兌完</span>':''}</div>
    <div class="launch-vault-description"><h3>${escape(name)}</h3>${item.requirement&&!preview?`<p class="launch-vault-requirement">${escape(item.requirement)}</p>`:''}${limit}</div>${purchase}${apply}
  </article>`;
}
function renderShop(state) {
  const root = $(SHOP), filtered = state.products.filter(item => category==='all' || item.category===category ||
      category==='keepsakes' && ['title','memento'].includes(item.category) ||
      category==='affordable' && item.eligible && item.bought<item.limit && item.price<=state.balance);
  const groups=SHOP_GROUPS.map(group=>({...group,items:filtered.filter(item=>group.categories.includes(item.category))})).filter(group=>group.items.length);
  const owned=state.products.filter(item=>item.limit===1&&item.bought>=item.limit).length;
  const collectible=state.products.filter(item=>item.limit===1).length;
  root.innerHTML = header('開山寶閣','center',state) + `<div class="launch-vault">
    <div class="launch-shop-scene">${festivalMotion('shop')}<div><span>青雲宗 · 藏寶之所</span><h3>開山寶閣</h3><p>聚令印，覓仙珍。</p></div><span class="launch-vault-collection">珍藏 ${owned} / ${collectible}</span></div>
    ${tabs(CATEGORIES,category,'category','寶閣商品')}
    <div class="launch-vault-shelves">${groups.length?groups.map(group=>`<section class="launch-vault-group" data-shelf="${group.id}">
      <div class="launch-vault-shelf-title"><h4>${group.name}</h4><span>${group.hint}</span></div>
      <div class="launch-catalog">${group.items.map(item=>productCard(item,state)).join('')}</div>
      </section>`).join(''):'<p class="launch-vault-empty">這個分類目前沒有可用商品。</p>'}</div>
    <details class="launch-shelf-promo"><summary>限定收藏揭曉</summary>
      <img src="${ASSETS}promo-collection.webp" decoding="async" width="1600" height="900"
        alt="限定收藏揭曉：青雲開山劍、${Object.values(SKIN_NAMES).join('、')}、青雲初啟頭像框、開山信物與開山令印">
    </details>
    <footer class="launch-rules">${preview?'管理員專用額度 · 兌換及應用會永久保存至自己的帳號，不計入全服慶典統計。':'台灣時間 '+time(state.shopEnd)+' 截止兌換，未使用的令印到期失效。'}</footer></div>`;
}

function trialSelection(view) {
  if(view.permanentUnlocked)return 2;
  if(view.nativeActive&&!view.nativeActive.permanent&&[0,1,2].includes(view.nativeActive.stage))return view.nativeActive.stage;
  if(preview&&/^[012]$/.test(trialFocus))return Number(trialFocus);
  const next=view.trials.findIndex(row=>!row.cleared);
  return next<0?2:next;
}
function trialScene(view,detail) {
  const permanent=view.permanentUnlocked, selected=trialSelection(view), row=view.trials[selected];
  const active=!!view.nativeActive&&view.nativeActive.permanent===permanent;
  const cleared=view.trials.filter(t=>t.cleared).length;
  const realm=active&&view.nativeActive.realm?view.nativeActive.realm:row.name;
  const stages=view.trials.map((t,i)=>{
    const locked=!preview&&!permanent&&i>0&&!view.trials[i-1].cleared;
    const status=t.cleared?'已通關':locked?'尚未解鎖':i===selected?'當前挑戰':preview?'可預覽':'已解鎖';
    return `<li class="launch-trial-node ${i===selected?'is-current':''} ${locked?'is-locked':t.cleared?'is-cleared':''}" data-stage="${i}" data-locked="${locked}"><span class="launch-trial-glyph" aria-hidden="true">${['壹','貳','參'][i]}</span><strong>${escape(t.name)}</strong><small>${status}</small>${seal(t.reward)}</li>`;
  }).join('');
  const title=permanent?'常駐青雲祖庭':'開山試煉';
  const enabled=view.phase==='earning'||permanent;
  return `<section class="launch-trial-world" data-selected="${selected}">
    <div class="launch-trial-poster launch-guardian-poster launch-trial-world-poster">
      ${permanent?'':festivalMotion('trial')}<div class="launch-trial-world-copy"><span class="launch-trial-kicker">宗門秘境 · 青雲祖庭</span><h3>${title}</h3>
        <p class="launch-trial-motto">以劍問道，破境登天。</p><p>自備武器 · 擊敗祖庭領主 · 免費挑戰</p>
        <span class="launch-trial-current">當前難度 · ${escape(realm)}</span></div>
      <div class="launch-trial-guardian">${asset('guardian-portrait.webp','','祖庭領主・守山')}<span>祖庭領主・守山</span></div>
    </div>
    ${permanent?`<div class="launch-trial-summary">有效通關 ${view.permanentWins} 次 · 首次取得開山劍，每五次通關可取得升星複本。</div>`:`<div class="launch-trial-road"><div class="launch-trial-road-heading"><h4>破境之路</h4><span>${cleared} / 3 已通關</span></div><ol class="launch-trial-road-nodes">${stages}</ol></div>`}
    <div class="launch-trial-command"><div><span>${permanent?'常駐挑戰':active?'尚有進行中的挑戰':cleared===3?'三境已破 · 可再次挑戰':'下一關 · '+escape(row.name)}</span>
      <strong>${!permanent&&!row.cleared?seal(row.reward):permanent?'祖庭傳承':'已取得首次通關獎勵'}</strong></div>
      ${detail&&preview&&!permanent?`<label class="launch-trial-preview-select">管理員試玩難度<select data-launch-preview-difficulty>${view.trials.map((t,i)=>`<option value="${i}" ${i===selected?'selected':''}>${escape(t.name)}</option>`).join('')}</select></label>`:''}
      ${enabled?detail?button(active?'繼續挑戰':'開始挑戰','start',selected,'class="launch-primary launch-trial-enter"'):button('進入青雲祖庭','trial-ui','','class="launch-primary launch-trial-enter"'):'<span class="launch-trial-closed">活動挑戰已結束</span>'}
      <p>${permanent?'沿用武器副本戰鬥及答題充能。':'通關前一難度才會解鎖下一難度；首次通關獎勵自動入帳。'}${active?' 進行中的戰鬥將保留。':''}</p></div></section>`;
}
function renderTrial(state) {
  const root = $(TRIAL), permanent=state.permanentUnlocked;
  root.innerHTML=header('青雲祖庭',permanent?'home':'center',state,!permanent)+trialScene(state,true);
}

function renderAnnouncement(view) {
  const root = $(CENTER);
  if (!root) return;
  const inactive = view?.phase === 'inactive';
  const ended = view?.phase === 'ended';
  const heading = ended ? '慶典已落幕' : inactive ? '開服慶典尚未開放' : '開服慶典';
  const detail = ended ? '本期令印取得與寶閣兌換已結束。'
    : inactive ? '正式開放後，即可累積開山令印並兌換限定獎勵。'
    : '目前尚未確認活動狀態，請重新確認。';
  root.innerHTML = header('青雲慶典','home',view || {},false) +
    `<div class="launch-hero">${festivalMotion()}<div class="launch-hero-copy"><h3>${heading}</h3><p>${detail}</p><p>青雲初啟・萬道爭鳴</p></div></div>
    ${scheduleMarkup(view)}
    <div class="launch-content"><h3>開山寶閣珍品</h3>
      <p>化神武器青雲開山劍、三款武器外觀、限定頭像框及紀念收藏。</p>
      ${collectionPreview()}
      <p class="launch-rules">此頁僅供查看活動介紹，正式開放前不會發放令印或獎勵。</p>
    </div><footer class="launch-bottom">${ended?'':button('重新確認活動狀態','refresh-status')}
    ${window.getCurrentUserData?.()?.isAdmin===true?button('管理員預覽','admin-preview'):''}</footer>`;
}

function render() {
  const view = preview?.view || state;
  const page = currentId();
  stopFestivalClock();
  if (page===CENTER && !preview && !live(view)) { renderAnnouncement(view); return; }
  if (!view) return;
  const renderPage = { [CENTER]:renderCenter,[SHOP]:renderShop,[TRIAL]:renderTrial }[page];
  if (!renderPage) return;
  if (!live(view) && (page!==TRIAL || !view.permanentUnlocked)) { show('page-home'); return; }
  const scroll = document.querySelector('main');
  const before = scroll?.scrollTop || 0;
  renderPage(view);
  if (scroll) scroll.scrollTop = before;
}
function visitCenter() {
  festivalEnter=true;show(CENTER); queueArt('overview',true); render();
  requestAnimationFrame(() => { const main=document.querySelector('main'); if(main)main.scrollTop=centerScroll; });
}
async function confirm(message, title, label) {
  return window.QADialogs?.confirmAction ? window.QADialogs.confirmAction(message,{title,confirmLabel:label}) : window.confirm(message);
}
function reveal(isPreview = false) {
  const dialog = document.createElement('dialog');
  dialog.className='launch-reveal';
  dialog.innerHTML=`<div>${asset(...ART[WEAPON], '青雲開山劍')}<strong>青雲開山劍</strong>
    <p>開服首鑄 · 永久收藏</p><p>正式晉升化神後可裝備</p>
    <form method="dialog"><button aria-label="略過動畫">返回寶閣</button>${isPreview?'':'<button value="weapon">查看武器</button>'}</form></div>`;
  dialog.addEventListener('close',()=>{const weapon=dialog.returnValue==='weapon';dialog.remove();if(weapon)show('page-training');});
  document.body.append(dialog);dialog.showModal();
}

async function openPreview(phase) {
  if (working) return;
  const uid = getMainUser()?.uid;
  if (!uid) return;
  const origin = currentId();
  const exitPage = preview?.origin || (origin==='page-admin'?'page-admin':'page-home');
  working = true;
  try {
    const { preview: view } = await api('admin',{action:'preview',phase});
    if (getMainUser()?.uid!==uid || currentId()!==origin) return;
    preview = { uid, view, commands: [], origin:exitPage };
    acceptCollection(view,uid);
    tab='overview'; festivalEnter=true; category='all'; centerScroll=0; trialFocus=''; armedAction='move';
    clearTimeout(guardianTimer); guardianStrike=null;
    show(phase==='ended'?TRIAL:CENTER); queueArt(phase==='ended'?'trial':'overview',true); render();
  } catch(error) {
    const status=adminRoot()?.querySelector('[data-launch-admin-status]');
    if (currentId()==='page-admin' && status) status.textContent=error.message;
    else message(error.message,true);
  } finally { working=false; }
}

async function perform(action, value) {
  if(action==='wardrobe')return openWardrobe();
  if(action==='wardrobe-tab'){
    if(currentId()!==WARDROBE||appearanceBusy||wardrobeEquipBusy||!WARDROBE_GROUPS.some(([slot])=>slot===value))return;
    wardrobeTab=value;
    renderWardrobe();
    $(WARDROBE).querySelector('[data-launch="wardrobe-tab"][aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if(action==='wardrobe-home'){show('page-home');return;}
  if (action==='preview-phase') { if (preview?.view.phase!==value) await openPreview(value); return; }
  if (action==='preview-close'||(action==='home'&&preview)) { const exit=preview?.origin||'page-home';preview=null;clearTimeout(guardianTimer);guardianStrike=null;show(exit);return; }
  if (action==='home') { show('page-home'); return; }
  if (action==='refresh-status') {
    const data = await refresh(true);
    if (currentId()===CENTER && !preview && !data) message('暫時無法確認活動狀態，請稍後再試。',true);
    return;
  }
  if (action==='center') { visitCenter(); return; }
  if (action==='tab') {
    if(!TABS.some(([id])=>id===value))return;
    if(tab===value)return;
    tab=value;festivalEnter=true;queueArt(value==='community'?'community':value==='trial'?'trial':'overview',true);
    const main=$(CENTER)?.closest('main');if(main)main.scrollTop=0;
    render();
    const active=$(CENTER)?.querySelector('.launch-activity-nav [aria-pressed="true"]');
    active?.focus({preventScroll:true});
    const nav=active?.parentElement;
    if(nav&&nav.scrollWidth>nav.clientWidth){nav.scrollLeft+=active.getBoundingClientRect().left-nav.getBoundingClientRect().left-(nav.clientWidth-active.clientWidth)/2;}
    return;
  }
  if (action==='category') { category=value; render(); $(SHOP).querySelector('[data-launch="category"][aria-pressed="true"]')?.focus({preventScroll:true}); return; }
  if (action==='shop') { centerScroll=document.querySelector('main')?.scrollTop||0; show(SHOP); queueArt('shop',true); render(); if(!preview)void refresh(false); return; }
  if (action==='trial-ui') { trialFocus=''; show(TRIAL); queueArt('trial',true); render(); return; }
  if (preview && ['solo','meditation','path','weapon','trial','dungeon'].includes(action)) {
    message('唯讀試玩不會進入正式玩法或累計活動進度；可前往開山試煉自由挑戰。'); return;
  }
  if (action==='solo') { window.startFreeQuizFlow?.(); return; }
  if (action==='meditation') { window.openDailyMeditation?.(); return; }
  if (action==='arm') { armedAction=value; render(); return; }
  const page = {path:'page-path',weapon:'page-training'}[action];
  if (page) { show(page); return; }
  if (action==='trial') { window.startQuizFlow?.(); return; }
  if (action==='dungeon') { window.openWeaponDungeons?.(); return; }
  if (working || (!state && !preview) || (adminAccount() && !preview)) return;
  if(action==='start'||action==='restart'){
    const view=preview?.view||state;
    if(view.phase!=='earning'&&!view.permanentUnlocked)return;
    if(Number(value)!==trialSelection(view))return;
    if(typeof window.openTacticalCombat!=='function'){message('戰鬥系統尚未就緒，請稍後再試。',true);return;}
    working=true;try{await window.openTacticalCombat('launch-dungeon',{stage:Number(value),permanent:view.permanentUnlocked===true,preview:!!preview});}
    catch(error){message(error.message,true);}finally{working=false;}return;
  }
  const uid = getMainUser()?.uid;
  working = true;
  try {
    const view=preview?.view||state;
    let response;
    if(action==='shop-apply'){
      const item=view.products.find(p=>p.id===value);
      const slot=Object.keys(SKINS).find(type=>SKINS[type]===value)||(['title','frame','memento'].includes(item?.category)?item.category:'');
      if(!slot||!view.collection?.[value])return;
      const ok=await changeAppearance(slot,view.selected?.[slot]===value?null:value);
      if(!ok||getMainUser()?.uid!==uid||currentId()!==SHOP)return;
      render();message('外觀已更新');return;
    }
    if (action==='buy') {
      const item = view.products.find(product=>product.id===value);
      if (!item || !await confirm(`花費 ${item.price} 枚${preview?'管理員專用':'開山'}令印兌換「${SKIN_NAMES[item.id] || item.name}」？${preview?'商品將實際加入自己的帳號。':''}`,'確認兌換','兌換')) return;
      if (getMainUser()?.uid!==uid) return;
      if (receipt?.id!==value) receipt={id:value,requestId:crypto.randomUUID()};
      response=preview?await api('admin',{action:'admin-redeem',phase:view.phase,...receipt}):await api('redeem',receipt);
      receipt=null;
      if (getMainUser()?.uid!==uid)return;
      if (response.balances?.gold!==undefined && window.getCurrentUserData?.()?.stats)
        window.getCurrentUserData().stats.gold=response.balances.gold;
    }
    if (!response||getMainUser()?.uid!==uid) return;
    if(preview&&response.preview){
      preview.view=response.preview;acceptCollection(response.preview,uid);
      window.dispatchEvent(new Event('xiuxian:celebration-appearance'));
    }else applyData(response);
    render();
    if (response.redeemed?.id===WEAPON && currentId()===SHOP) reveal();
    else if (response.redeemed) message('兌換成功，獎勵已入帳。');
  } catch(error) {
    if (action==='buy' && error.status && error.status<500) receipt=null;
    message(error.message,true);
    if (!preview && error.status===409 && ['cell','end'].includes(action)) void refresh(true);
  } finally { working=false; }
}

function creditSolo(quiz, choice, {evidenceOnly=false}={}) {
  const uid = getMainUser()?.uid;
  if (preview || adminAccount() || !uid || !quiz?.data || (evidenceOnly?!quiz.soloProof||!!quiz.bankQuestionId:state?.phase!=='earning'||!(quiz.soloProof||quiz.bankQuestionId))) return false;
  const input={question:quiz.data.q,options:quiz.data.opts,proof:quiz.soloProof,bankId:quiz.bankQuestionId,drawId:quiz.soloDrawId|| (quiz.soloDrawId=crypto.randomUUID()),choice,...(evidenceOnly?{evidenceOnly:true}:{})};
  soloQueue=soloQueue.then(async()=>{
    if (getMainUser()?.uid!==uid) return;
    const commit=async()=>{
      const result=await api('solo',input);
      if(getMainUser()?.uid!==uid||state?.phase!=='earning'||!result.personal)return;
      const p=result.personal;
      // The server's committed personal counters are monotone for earnings;
      // do not overwrite a more recent purchase or status snapshot.
      if(p.asOf<Number(state.now||0)||p.earned<Number(state.earned||0)||p.spent<Number(state.spent||0))return;
      personalReceipt=p;Object.assign(state,{earned:p.earned,spent:p.spent,balance:p.balance,today:Math.max(state.today||0,p.answers||0),contribution:Math.max(state.contribution||0,p.contributed||0)});
      showBalanceOnHome();
      if([CENTER,SHOP].includes(currentId()))render();
    };
    try { await commit(); }
    catch(error) {
      if (!error.status || error.status>=500) {
        await new Promise(resolve=>setTimeout(resolve,500));
        if (getMainUser()?.uid===uid) await commit();
      }
    }
  }).catch(()=>{});
  return true;
}

function showBalanceOnHome() {
  if (adminAccount() || preview || !state || !live(state) || currentId()!=='page-home') return;
  let baseline=lastSeen;
  try { baseline ||= Number(sessionStorage.getItem('launch-seals:'+owner))||0; } catch (_) {}
  if (state.earned>baseline) {
    const entry=document.querySelector('[data-launch-entry] small');
    if (entry) entry.textContent=`獲得開山令印 ×${state.earned-baseline}`;
    lastSeen=state.earned;
    try { sessionStorage.setItem('launch-seals:'+owner,String(lastSeen)); } catch (_) {}
  }
}

let appearanceBusy=false;
async function changeAppearance(slot, id) {
  const uid=getMainUser()?.uid;
  if(!uid||appearanceBusy)return false;
  appearanceBusy=true;
  try {
    const data=await api('appearance',{slot,id:id||null});
    if(getMainUser()?.uid!==uid)return false;
    appearanceRevision++;acceptCollection(data,uid);
    if(state){state.collection=collection;state.selected=selected;}
    if(preview?.uid===uid){preview.view.collection=collection;preview.view.selected=selected;}
    window.dispatchEvent(new Event('xiuxian:celebration-appearance'));
    window.showToast?.('外觀已更新');
    return true;
  } catch(error){window.showToast?.(error.message);return false;}
  finally{appearanceBusy=false;}
}
function skinControl(book) {
  const type=book?.weaponType,id=skinForWeapon(book),uid=getMainUser()?.uid;
  if(!id||!uid||collectionOwner!==uid||collection[id]?.category!=='skin')return '';
  const equipped=selected[type]===id;
  const original=window.QAWeaponPresentation?.art(book.id,{appearance:false})||'';
  const tile=(value,name,art,active,limited)=>`<button type="button" class="launch-skin-tile" data-launch-slot="${type}" data-launch-skin="${value}" aria-pressed="${active}" ${active?'disabled':''}>
    <span class="launch-skin-art">${art||'<span aria-hidden="true">◇</span>'}${active?'<i aria-hidden="true" class="launch-skin-check">✓</i>':''}</span>
    <strong>${escape(name)}</strong><small>${active?'已應用':limited?'開服限定':'原始外觀'}</small>
  </button>`;
  return `<section class="launch-appearance launch-skin-picker" aria-label="武器外觀">
    <div class="launch-skin-heading"><h4>武器外觀</h4><small>${SKIN_WEAPONS[id].name}專用 · 不影響屬性</small></div>
    <div class="launch-skin-options" role="group" aria-label="選擇武器外觀">
      ${tile('','原始外觀',asset('',original),!equipped,false)}
      ${tile(id,NAME[id],asset(...ART[id]),equipped,true)}
    </div></section>`;
}

const WARDROBE_GROUPS=[['avatar','頭像'],['frame','頭像框'],['title','稱號'],['memento','紀念信物']];
let wardrobeTab='title', wardrobeProducts=[], wardrobeProductsOwner='', wardrobeProductsFailed=false, wardrobeEquipBusy=false;
const frameClass=value=>typeof value==='string'&&/^frame-[a-z0-9_-]{1,60}$/i.test(value);
function wardrobeImage(value,classes=''){
  if(typeof value!=='string'||! /^(?:https?:\/\/|\/?assets\/)/i.test(value))return '';
  return asset('',value,'',classes);
}
function ordinaryWardrobeArt(type,value){
  if(type==='frame'&&frameClass(value))return `<span class="qy-wardrobe-frame-sample ${escape(value)}"><i class="fa-solid fa-user" aria-hidden="true"></i></span>`;
  return wardrobeImage(value,type==='avatar'?'qy-wardrobe-avatar-art':'');
}
function wardrobeMarkup(data,player){
  const owned=Object.entries(data.collection||{}).filter(([id])=>Object.hasOwn(NAME,id));
  const selected=data.selected||{}, equipped=player.equipped||{};
  const products=wardrobeProductsOwner===getMainUser()?.uid?wardrobeProducts:[];
  return `<section class="launch-profile-collection launch-wardrobe" aria-label="幻化收藏" data-launch-profile>
    <nav class="launch-wardrobe-tabs" aria-label="幻化分類">${WARDROBE_GROUPS.map(([slot,label])=>button(label,'wardrobe-tab',slot,`aria-pressed="${wardrobeTab===slot}"`)).join('')}</nav>
    ${WARDROBE_GROUPS.map(([slot,label])=>{
      const normal=products.filter(item=>item.type===slot);
      const limited=owned.filter(([,row])=>row.category===slot).map(([id])=>({id,name:NAME[id],art:asset(...ART[id]),source:'celebration',active:selected[slot]===id}));
      const ordinary=normal.map(item=>({id:item.id,name:item.name,art:ordinaryWardrobeArt(slot,item.value),source:'store',
        active:equipped[slot]===item.value&&(slot!=='frame'||!selected.frame)}));
      const defaultActive=slot==='avatar'?!equipped.avatar:slot==='frame'?!selected.frame&&!equipped.frame:!selected[slot];
      const defaultArt=slot==='avatar'?wardrobeImage(resolvePlayerAvatar({...player,equipped:{}},getMainUser()),'qy-wardrobe-avatar-art'):'';
      const fallback='<span class="launch-wardrobe-default" aria-hidden="true"><i class="fa-solid fa-minus"></i></span>';
      const item=row=>`<button type="button" class="launch-wardrobe-item" data-launch-wardrobe-slot="${slot}" data-launch-wardrobe-id="${escape(row.id)}" data-wardrobe-source="${row.source}" aria-pressed="${row.active}" ${row.active?'disabled':''}>
          <span class="launch-wardrobe-art">${row.art||fallback}${row.active?'<span class="launch-wardrobe-check" aria-hidden="true">✓</span>':''}</span>
          <strong>${escape(row.name)}</strong><small>${row.active?'使用中':row.id?'已收藏':'預設'}</small></button>`;
      const rows=[{id:'',name:slot==='avatar'?'帳號頭像':'不展示',art:defaultArt,source:'default',active:defaultActive},...ordinary,...limited];
      return `<section class="launch-wardrobe-group" data-wardrobe-group="${slot}" aria-label="${label}" ${wardrobeTab===slot?'':'hidden'}>
        ${wardrobeProductsFailed&&['avatar','frame'].includes(slot)?'<p class="launch-wardrobe-empty">普通收藏暫時無法讀取，請重新讀取。</p>':''}
        <div class="launch-wardrobe-grid" role="group" aria-label="${label}">${rows.map(item).join('')}</div>
        ${rows.length===1&&!wardrobeProductsFailed?'<p class="launch-wardrobe-empty">尚未取得其他收藏</p>':''}</section>`;
    }).join('')}
    </section>`;
}
function paintOrdinaryWardrobeFrame(root,player){
  if(selected.frame===FRAME)return;
  const avatar=root.querySelector('.xpp-avatar'),value=player.equipped?.frame;
  if(!avatar||!value)return;
  if(frameClass(value)){avatar.classList.add(value);return;}
  const art=wardrobeImage(value);
  if(art){avatar.classList.add('qy-wardrobe-standard-frame-holder');avatar.insertAdjacentHTML('beforeend',`<span class="qy-wardrobe-standard-frame" aria-hidden="true">${art}</span>`);}
}
function paintProfileDecorations(root,data,{skipFrame=false}={}){
    root.querySelector('.launch-profile-title')?.remove();
    if(!skipFrame)root.querySelector('.launch-profile-frame')?.remove();
    root.querySelector('.launch-profile-memento')?.remove();
    if (TITLE_IDS.has(data.selected?.title)) {
      const title=data.selected.title;
      const label=document.createElement('p');label.className='launch-profile-title';
      label.innerHTML=titleMarkup(title);
      root.querySelector('.xpp-identity')?.prepend(label);
    }
    if(data.selected?.memento==='qingyun-founder-token'){
      const badge=document.createElement('p');badge.className='launch-profile-memento';
      badge.innerHTML=`${asset('founder-token.webp','','')}<strong>青雲開山令</strong>`;
      root.querySelector('.xpp-identity')?.append(badge);
    }
    if(skipFrame)return;
    const avatar=root.querySelector('[data-xpp-avatar]')?.parentElement;
    const hasFrame=data.selected?.frame===FRAME;
    avatar?.classList.toggle('launch-frame-holder',hasFrame);
    if(avatar&&hasFrame)avatar.insertAdjacentHTML('beforeend',`<span class="launch-profile-frame" aria-hidden="true">${asset('frame-first-light.png')}</span>`);

}
async function decorateProfile(root, uid, self, isCurrent, supplied=null, options={}) {
  try{
    const data=supplied||(self?await readCollection():await api('profile',{uid}));
    if(!isCurrent())return;
    paintProfileDecorations(root,data,options);
  }catch(_){/* Cosmetics cannot prevent viewing a profile. */}
}

let wardrobeSequence=0;
function wardrobeHeader(){
  return `<header class="qy-wardrobe-heading qy-page-heading">
    <h2 id="qy-wardrobe-title">幻化</h2>
    <div class="qy-wardrobe-actions">
    <button type="button" data-launch="wardrobe-home" class="qy-wardrobe-back" data-sect-back-source="route" aria-label="返回宗門"><i class="fa-solid fa-angle-left" aria-hidden="true"></i><span>返回</span></button>
    </div>
    </header>`;
}
function renderWardrobe(){
  const root=$(WARDROBE);
  if(!root||currentId()!==WARDROBE)return;
  const player=window.getCurrentUserData?.()||{};
  const avatar=resolvePlayerAvatar(player,getMainUser());
  const name=player.displayName||player.name||'修士';
  const data={collection,selected};
  root.innerHTML=wardrobeHeader()+`<div class="launch-wardrobe-layout">
    <section class="launch-wardrobe-preview" aria-label="目前幻化">
      <div class="xpp-avatar"><img data-xpp-avatar alt="玩家頭像" ${avatar?'src="'+escape(avatar)+'"':'hidden'}><i class="fa-solid fa-user" ${avatar?'hidden':''} aria-hidden="true"></i></div>
      <div class="xpp-identity"><h2>${escape(name)}</h2></div>
      <dl class="qy-wardrobe-equipped">${WARDROBE_GROUPS.map(([slot,label])=>`<div><dt>${label}</dt><dd>${escape(NAME[selected[slot]]||(['avatar','frame'].includes(slot)?wardrobeProducts.find(item=>item.type===slot&&item.value===player.equipped?.[slot])?.name||(player.equipped?.[slot]?'已裝備':slot==='avatar'?'帳號頭像':'未使用'):'未使用'))}</dd></div>`).join('')}</dl>
    </section>${wardrobeMarkup(data,player)}</div>`;
  const portrait=root.querySelector('[data-xpp-avatar]');
  portrait?.addEventListener('error',()=>{portrait.hidden=true;portrait.nextElementSibling.hidden=false;},{once:true});
  paintProfileDecorations(root,data);
  paintOrdinaryWardrobeFrame(root,player);
}
async function openWardrobe(){
  const uid=getMainUser()?.uid,root=$(WARDROBE);
  if(!uid||!root)return;
  const sequence=++wardrobeSequence,revision=appearanceRevision;
  if(currentId()!==WARDROBE)wardrobeTab='avatar';
  show(WARDROBE);
  if(currentId()!==WARDROBE)return;
  const scroller=root.closest('main');
  if(scroller)scroller.scrollTop=0;
  root.innerHTML=wardrobeHeader()+'<p class="launch-wardrobe-loading" role="status">讀取幻化收藏…</p>';
  try{
    const [data,products]=await Promise.all([
      readCollection(),
      Promise.resolve().then(()=>window.loadOwnedWardrobeItems?.()||[]).then(items=>({items,failed:false}),()=>({items:[],failed:true}))
    ]);
    if(sequence!==wardrobeSequence||getMainUser()?.uid!==uid||currentId()!==WARDROBE)return;
    wardrobeProducts=products.items;wardrobeProductsOwner=uid;wardrobeProductsFailed=products.failed;
    if(revision===appearanceRevision)acceptCollection(data,uid);
    renderWardrobe();
  }catch(error){
    if(sequence!==wardrobeSequence||getMainUser()?.uid!==uid||currentId()!==WARDROBE)return;
    root.innerHTML=wardrobeHeader()+`<div class="launch-wardrobe-loading" role="status"><p>${escape(error.message)}</p>${button('重新讀取','wardrobe')}</div>`;
  }
}
window.openQingyunWardrobe=openWardrobe;
document.addEventListener('click',async event=>{
  const control=event.target.closest?.('#'+WARDROBE+' [data-launch-wardrobe-slot]');
  if(!control||control.disabled||appearanceBusy||wardrobeEquipBusy||currentId()!==WARDROBE)return;
  const uid=getMainUser()?.uid,sequence=wardrobeSequence,slot=control.dataset.launchWardrobeSlot,id=control.dataset.launchWardrobeId;
  const scroller=$(WARDROBE).closest('main');
  $(WARDROBE).querySelectorAll('[data-launch-wardrobe-slot]').forEach(b=>b.disabled=true);
  const source=control.dataset.wardrobeSource;
  wardrobeEquipBusy=true;
  try{
    if(source==='store'||(source==='default'&&['avatar','frame'].includes(slot))){
      const player=window.getCurrentUserData?.()||{};
      const needsWrite=source==='store'||!!player.equipped?.[slot];
      const ok=!needsWrite||await window.equipOwnedWardrobeItem?.(slot,id);
      if(!ok)throw Error('裝備更新失敗');
      if(getMainUser()?.uid!==uid)return;
      // Limited frames take precedence, so clear that choice when selecting
      // an ordinary frame or the no-frame option. Never write both overlays.
      if(slot==='frame'&&selected.frame&&!await changeAppearance('frame',null))throw Error('限定頭像框未能取消，請重試');
    }else await changeAppearance(slot,id);
  }catch(error){window.showToast?.(error.message);}
  finally{wardrobeEquipBusy=false;}
  if(sequence!==wardrobeSequence||getMainUser()?.uid!==uid||currentId()!==WARDROBE)return;
  const scrollTop=scroller?.scrollTop||0;
  renderWardrobe();
  if(scroller)scroller.scrollTop=scrollTop;
});

function readCollection(force=false) {
  const uid=getMainUser()?.uid;
  if(!uid)return Promise.reject(Error('請先登入'));
  if(collectionRead&&collectionRead.uid===uid)return collectionRead.promise;
  if(!force&&collectionOwner===uid&&Date.now()-collectionReadAt<300000)return Promise.resolve({collection,selected});
  const revision=appearanceRevision,entry={uid,promise:null};
  entry.promise=api('collection').then(data=>{
    if(getMainUser()?.uid!==uid)throw Error('帳號已切換');
    if(revision!==appearanceRevision)return {collection,selected};
    const changed=JSON.stringify(data.collection)!==JSON.stringify(collection)||JSON.stringify(data.selected)!==JSON.stringify(selected);
    acceptCollection(data,uid);
    if(changed)window.dispatchEvent(new Event('xiuxian:celebration-appearance'));
    return {collection,selected};
  }).finally(()=>{if(collectionRead===entry)collectionRead=null;});
  collectionRead=entry;return entry.promise;
}
function updateCollection(force=false) {
  if(document.visibilityState==='hidden')return;
  void readCollection(force).catch(()=>{});
}

const adminRoot=()=> $('admin-launch-celebration');
function adminForm(data) {
  const { config, defaults, enabled, totals, audit }=data, rule=config?.rules||defaults, locked=!!config?.publishedAt;
  const sums=[['參與玩家',totals.participants],['全服有效答題',totals.answers],['令印總產出',totals.earned],
    ['令印總消耗',totals.spent],['尚未花費',totals.earned-totals.spent],['化神武器兌換量',totals.purchases[WEAPON]||0],
    ['限定收藏',rule.products.filter(p=>['skin','frame','title','memento'].includes(p.category)).reduce((n,p)=>n+(totals.purchases[p.id]||0),0)]];
  const tasks=[['answers','初識大道'],['meditation','靜心悟道'],['weapon','百兵初識'],
    ['trial','初試鋒芒'],['path','仙道有成'],['dungeon','秘境尋寶']];
  const taskRates=tasks.map(([id,title])=>{
    const complete=totals.grants['task/'+id]||0;
    return `<li>${title} · ${fmt(complete)} / ${fmt(totals.participants)}${totals.participants?'（'+(100*complete/totals.participants).toFixed(1)+'%）':''}</li>`;
  }).join('');
  const input=(name,value,max=670)=>`<input name="${name}" type="number" required min="1" max="${max}" value="${value}" aria-label="${name}">`;
  return `<h3>開服慶典</h3><p>${locked?'規則已鎖定 · '+time(config.startAt):enabled?'草稿 · 可排程發布':'草稿 · 伺服器發布開關尚未啟用'}</p>
    ${button('預覽完整慶典','admin-preview')}
    <dl class="launch-admin-stats">${sums.map(([label,count])=>`<div><dt>${label}</dt><dd>${fmt(count)}</dd></div>`).join('')}</dl>
    <form data-launch-admin="draft"><fieldset ${locked?'disabled':''}><legend>活動規則及開山寶閣</legend>
    <label>台灣開始日期 <input type="date" name="startDate" value="${escape(config?.startDate||'')}" required></label>
    <div class="launch-admin-amounts">${[['login','七日仙緣'],['daily','每日問道每段'],['meditation','靜心閉關'],['task','初入仙途'],['realm','境界晉升'],['community','共築每段']].map(([id,label])=>`<label>${label} ${input(id,rule[id])}</label>`).join('')}
    ${rule.trials.map((n,i)=>`<label>試煉第 ${i+1} 次通關 ${input('trial'+i,n)}</label>`).join('')}
    ${rule.goals.map((n,i)=>`<label>共築第 ${i+1} 階 ${input('goal'+i,n,10000000)}</label>`).join('')}</div>
    <div class="launch-admin-table"><table><thead><tr><th>商品</th><th>價格</th><th>上限</th><th>兌換量</th></tr></thead><tbody>
    ${rule.products.map(p=>`<tr><th>${escape(p.name)}</th><td>${input(p.id+'-price',p.price)}</td><td>${input(p.id+'-limit',p.limit,30)}</td><td>${fmt(totals.purchases[p.id]||0)}</td></tr>`).join('')}</tbody></table></div>
    <button type="submit">儲存草稿</button></fieldset></form>
    ${!locked&&config?`<form data-launch-admin="tester"><label>先行者 UID <input name="uid" required maxlength="128"></label>
      <label>已核對的測試戰場代碼 <input name="evidence" required minlength="6" maxlength="250"></label><button>登錄先行者</button></form>
      ${button('公告並鎖定規則','publish','',enabled?'':'disabled')}`:''}
    <form data-launch-admin="ledger"><label>令印流水與武器紀錄 <input name="uid" placeholder="玩家 UID" required maxlength="128"></label><button>查詢</button></form>
    <output data-launch-admin-status role="status"></output><pre data-launch-admin-ledger hidden></pre>
    <details><summary>初入仙途任務完成率</summary><ul>${taskRates}</ul></details>
    <details><summary>令印入帳次數與管理操作</summary><pre>${escape(JSON.stringify({grants:totals.grants,audit},null,2))}</pre></details>`;
}
let adminData, adminBusy=false;
async function loadAdmin() {
  const root=adminRoot(), uid=getMainUser()?.uid;
  if (!root||!uid||adminBusy||!window.getCurrentUserData?.()?.isAdmin) return;
  root.hidden=false; adminBusy=true;
  try {
    const data=await api('admin',{action:'overview'});
    if (getMainUser()?.uid===uid){adminData=data;root.innerHTML=adminForm(data);}
  } catch(error){root.textContent=error.message;}
  finally{adminBusy=false;}
}
async function adminSubmit(action, form) {
  if (adminBusy || !adminData) return;
  const root=adminRoot(), uid=getMainUser()?.uid;
  const status=root.querySelector('[data-launch-admin-status]');
  adminBusy=true;
  try {
    const fields=form?new FormData(form):null;
    const input={action};
    if (action==='draft') {
      const n=key=>Number(fields.get(key)), products=adminData.defaults.products;
      input.startDate=fields.get('startDate');
      input.rules=Object.fromEntries(['login','daily','meditation','task','realm','community'].map(id=>[id,n(id)]));
      input.rules.trials=Array.from({length:3},(_,i)=>n('trial'+i));
      input.rules.goals=Array.from({length:5},(_,i)=>n('goal'+i));
      input.rules.products=products.map(({id})=>({id,price:n(id+'-price'),limit:n(id+'-limit')}));
    } else if (action==='ledger'||action==='tester') {
      input.uid=fields.get('uid').trim();
      if (action==='tester') input.evidence=fields.get('evidence');
    } else if (action==='publish' && !await confirm('公告後會鎖定日期、產出、價格和名單，並依指定日期開放。確定公告？','發布開服慶典','公告')) return;
    const data=await api('admin',input);
    if (getMainUser()?.uid!==uid) return;
    if (action==='ledger') {
      const ledger=root.querySelector('[data-launch-admin-ledger]');
      ledger.hidden=false;ledger.textContent=JSON.stringify({ledger:data.ledger,weapon:data.weapon},null,2);
      status.textContent=data.ledger?'已讀取真實流水':'這個帳號目前沒有慶典流水';
    } else {
      adminBusy=false;await loadAdmin();
      root.querySelector('[data-launch-admin-status]').textContent='已儲存';
    }
  } catch(error){status.textContent=error.message;}
  finally{adminBusy=false;}
}

function equippedSkin(weaponId) {
  const uid=getMainUser()?.uid;
  if(!uid||collectionOwner!==uid)return '';
  return selectedSkin(window.QAManuals?.BY_BOOK[weaponId],selected,collection);
}

window.QALaunchCelebration=Object.freeze({
  creditSolo,decorateProfile,skinControl,
  rememberPublicTitle(uid,title){if(!uid||uid===getMainUser()?.uid)return;remoteTitles.set(uid,{id:TITLE_IDS.has(title)?title:null,at:Date.now()});while(remoteTitles.size>1000)remoteTitles.delete(remoteTitles.keys().next().value);scheduleTitles();},
  async getAnnouncement() {
    const notice = await refresh();
    if (notice?.phase === 'ended' || !validSchedule(notice)) return '';
    return `青雲慶典｜開放 ${time(notice.startAt)}，令印取得至 ${time(notice.earnEnd)}，寶閣兌換至 ${time(notice.shopEnd)}（台灣時間）。`;
  },
  skinArt(weaponId) {
    const id=equippedSkin(weaponId);
    return id ? ASSETS+ART[id][0] : '';
  },
  skinColor(skillId) {
    const weaponId=window.QAManuals?.BY_SKILL[skillId]?.manualId;
    return equippedSkin(weaponId) ? SKIN_COLORS[window.QAManuals.BY_BOOK[weaponId].weaponType] : null;
  }
});
document.addEventListener('error',event=>{
  const media=event.target;
  if (!media?.matches?.('img[src*="/assets/launch-celebration/"],img[data-launch-fallback],.launch-page img,.launch-appearance img,.launch-profile-collection img,.launch-profile-frame img,.launch-reveal img')) return;
  const fallback=media.dataset.launchFallback;
  if (fallback && !media.dataset.launchAttemptedFallback) {
    delete media.dataset.launchFallback;
    media.dataset.launchAttemptedFallback='true';
    media.src=fallback;
  }
  else media.hidden=true;
},true);
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-launch-entry],[data-launch-permanent],[data-launch],[data-launch-skin]');
  if (!target) return;
  if (target.matches('[data-launch-entry],[data-launch-permanent]')) {
    const uid = getMainUser()?.uid || '';
    const origin = currentId();
    if (target.hasAttribute('data-launch-entry')) {
      if (adminAccount()) { await openPreview('earning'); return; }
      tab='overview';centerScroll=0;visitCenter();
      const data = await refresh(false);
      if (currentId()===CENTER && adminAccount() && !preview) { await openPreview('earning'); return; }
      if (currentId()===CENTER && !preview && !data && !live(state))
        message('暫時無法確認活動狀態，請稍後再試。',true);
    } else {
      await refresh(true);
      if (getMainUser()?.uid!==uid || currentId()!==origin) return;
      if (state?.permanentUnlocked) {show(TRIAL);render();}
    }
  } else if (target.hasAttribute('data-launch-skin')) {
    if(!target.disabled&&!appearanceBusy)void changeAppearance(target.dataset.launchSlot,target.dataset.launchSkin);
  }
  else if (target.dataset.launch==='publish') void adminSubmit('publish');
  else if (target.dataset.launch==='admin-preview') void openPreview('earning');
  else void perform(target.dataset.launch,target.dataset.value||'');
});
document.addEventListener('change',event=>{
  if(event.target.matches('[data-launch-preview-difficulty]')&&preview&&/^[012]$/.test(event.target.value)){
    trialFocus=event.target.value;render();$(TRIAL)?.querySelector('[data-launch-preview-difficulty]')?.focus({preventScroll:true});
  }
});
document.addEventListener('submit',event=>{
  const form=event.target.closest('[data-launch-admin]');
  if (!form) return;
  event.preventDefault();void adminSubmit(form.dataset.launchAdmin,form);
});
// Start on the real home without waiting for the status API, including admin
// preview and a temporarily unavailable event server. Never run during login.
const onHome = force => {
  if(currentId()==='page-home'){queueArt('overview');void window.preloadTacticalBattle?.({ancestral:true});}
  if(document.visibilityState==='hidden')return;
  void refresh(force).then(()=>{showBalanceOnHome();updateCollection();scheduleTitles();});
};
function warmOnIntent(event) {
  const target=event.target.closest?.('[data-launch-entry],[data-launch-permanent],[data-launch]');
  if(!target)return;
  const action=target.dataset.launch,value=target.dataset.value;
  if(target.hasAttribute('data-launch-entry'))queueArt('overview',true);
  else if(target.hasAttribute('data-launch-permanent')||action==='trial-ui'||(action==='tab'&&value==='trial'))queueArt('trial',true);
  else if(action==='shop')queueArt('shop',true);
  else if(action==='tab'&&value==='community')queueArt('community',true);
}
document.addEventListener('pointerover',warmOnIntent,{passive:true});
document.addEventListener('focusin',warmOnIntent);
document.addEventListener('pointerdown',warmOnIntent,{passive:true});
window.addEventListener('xiuxian:user-data-ready',()=>{
  if(currentId()===WARDROBE)void openWardrobe();
  startupArt=true;
  Promise.resolve(window.QAHomeEntryArt?.ready).then(()=>queueArt('overview'));
  onHome(false);
});
window.addEventListener('xiuxian:features-ready',()=>{if(getMainUser()?.uid)void window.preloadTacticalBattle?.({ancestral:true});});
window.addEventListener('xiuxian:sparring-auth-changed',()=>onHome(false));
window.addEventListener('xiuxian:page-switched',event=>{
  const page=event.detail?.pageId;
  if(page!==CENTER)stopFestivalClock();
  if (preview && ![CENTER,SHOP,TRIAL].includes(page)) preview=null;
  if (page==='page-home'||page==='page-gameplay') {startupArt=false;onHome(false);}
  if ([CENTER,SHOP,TRIAL].includes(page)){queueArt(page===SHOP?'shop':page===TRIAL?'trial':'overview',true);void window.preloadTacticalBattle?.({ancestral:true});}
  if (page!==WARDROBE)wardrobeSequence++;
  if (page==='page-training') updateCollection();
  scheduleTitles();
  if (page==='page-admin'&&$('page-admin')?.dataset.adminArea==='launch') void loadAdmin();
});
window.addEventListener('xiuxian:launch-dungeon-closed',()=>{if(currentId()!==TRIAL)return;if(preview)render();else void refresh(true).then(render);});
window.addEventListener('xiuxian:admin-area',()=>{if($('page-admin')?.dataset.adminArea==='launch')void loadAdmin();});
document.addEventListener('visibilitychange',()=>{
  document.documentElement.classList.toggle('launch-motion-paused',document.visibilityState==='hidden');
  if(document.visibilityState!=='visible'){stopFestivalClock();return;}
  if(currentId()===CENTER)startFestivalClock();
  const page=currentId();
  if(['page-home','page-gameplay',CENTER,SHOP,TRIAL].includes(page))onHome(false);
  if([CENTER,SHOP,TRIAL].includes(page))queueArt(page===SHOP?'shop':page===TRIAL?'trial':'overview',true);
});
// Only new explicit player-title slots trigger a batched lookup; ordinary
// combat DOM changes do not trigger reads or polling.
if(typeof MutationObserver==='function'){
  const selector='[data-launch-player-title],[data-launch-own-title]';
  new MutationObserver(records=>{
    if(records.some(record=>Array.from(record.addedNodes).some(node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector)))))scheduleTitles();
  }).observe(document.body,{childList:true,subtree:true});
}
window.addEventListener('xiuxian:celebration-appearance',scheduleTitles);
window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')scheduleTitles();});
onHome(false);
