import { authenticatedMainFetch, getMainUser } from './data/project-repository.js';

const CENTER = 'page-launch-celebration';
const SHOP = 'page-launch-shop';
const TRIAL = 'page-launch-trial';
const PREVIEW_PHASES = [['earning','活動期間'],['exchange','最後兌換'],['ended','常駐祖庭']];
const TABS = [['overview','慶典總覽'],['login','七日仙緣'],['daily','日常修行'],
  ['starter','初入仙途'],['realm','問道登仙'],['community','青雲共築'],['trial','開山試煉']];
const ACTIVITY_COPY = {
  overview:'青雲初啟・萬道爭鳴', login:'累計登入，七日仙緣', daily:'每日問道與靜心閉關',
  starter:'六項修行，初踏仙途', realm:'突破境界，循道登仙',
  community:'同心修行，復甦靈脈', trial:'自備武器，挑戰金丹領主'
};
const CATEGORIES = [['all','全部'],['weapon','武器'],['skin','武器外觀'],['frame','頭像框'],['keepsakes','紀念收藏'],['resource','資源'],['affordable','可兌換']];
const ASSETS = '/assets/launch-celebration/';
const WEAPON = 'sword-qingyun-founder';
const FRAME = 'qingyun-first-light';
const COMMUNITY_STAGES = ['靈脈初醒','靈氣匯聚','青雲鼎盛','萬道齊鳴','仙門大開'];
const NAME = {
  [WEAPON]:'青雲開山劍', 'qingyun-liuguang':'青雲・流光', 'qingyun-zhenyue':'青雲・鎮岳',
  'qingyun-zhuxing':'青雲・逐星', [FRAME]:'青雲初啟', 'qingyun-pioneer':'青雲先行者',
  'qingyun-first-disciple':'初代修士', 'qingyun-path-begins':'仙途初啟', 'qingyun-builder':'青雲共築者',
  'qingyun-founder-token':'青雲開山令'
};
const SKINS = {sword:'qingyun-liuguang',totem:'qingyun-zhenyue',bow:'qingyun-zhuxing'};
const SKIN_COLORS = {sword:'#bde7da',totem:'#c5c985',bow:'#bcdfef'};
const ART = {
  [WEAPON]:['founder-sword.webp','/assets/weapons/sword-wind-hd.webp'],
  'qingyun-liuguang':['skin-liuguang.webp','/assets/weapons/sword-sky-hd.webp'],
  'qingyun-zhenyue':['skin-zhenyue.webp','/assets/books/body-rock.png'],
  'qingyun-zhuxing':['skin-zhuxing.webp',''],
  [FRAME]:['frame-first-light.png',''],
  'qingyun-first-disciple':['title-first-disciple.webp',''],
  'qingyun-path-begins':['title-path-begins.webp',''],
  'qingyun-builder':['title-builder.webp',''],
  'qingyun-pioneer':['title-pioneer.webp',''],
  'qingyun-founder-token':['founder-token.webp',''],
  'spirit-stones':['','/assets/items/gold.webp'],
  'weapon-dungeon-ticket':['','']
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
let countdown = null;
let guardianStrike = null, guardianTimer = null;
let preview = null;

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
  shop: ['shop-landscape.webp','shop-portrait.webp','founder-sword.webp','promo-collection.webp',
    ...Object.values(ART).map(([file])=>file).filter(Boolean),'founder-sword-icon.webp','/assets/items/gold.webp'],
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
    entry.querySelector('small').textContent = adminAccount() ? '管理員試玩・無獎勵' : state?.phase === 'exchange' ? '開山寶閣兌換中'
      : state?.phase === 'earning' ? '限定武器・外觀' : state?.phase === 'inactive' ? '尚未開放・查看慶典' : '查看慶典';
  }
  const permanent = document.querySelector('[data-launch-permanent]');
  if (permanent) permanent.hidden = !state?.permanentUnlocked || adminAccount();
}

function applyData(data) {
  state = data;
  collection = data.collection || collection;
  selected = data.selected || selected;
  banner();
  if (currentId()==='page-home') queueArt('overview');
  if (countdown) clearTimeout(countdown);
  const deadline = data.phase === 'earning' ? data.earnEnd : data.phase === 'exchange' ? data.shopEnd : null;
  if (deadline) countdown = setTimeout(() => void refresh(true), Math.max(1000, deadline - data.now + 100));
}

async function refresh(force = false) {
  const uid = getMainUser()?.uid || '';
  if (preview && preview.uid!==uid) {
    preview = null;
    if ([CENTER,SHOP,TRIAL].includes(currentId())) show('page-home');
  }
  if (uid !== owner) {
    owner = uid; state = null; collection = {}; selected = {}; lastSeen = 0; receipt = null;
    clearTimeout(guardianTimer); guardianStrike = null;
    requestSequence++; refreshPromise = null; lastCheck = 0; banner();
  }
  if (!uid) return;
  // Preview never calls the settling status endpoint. Server independently rejects admin earning.
  if (preview || adminAccount()) { banner(); return state; }
  if (refreshPromise) return refreshPromise;
  if (!force && Date.now() - lastCheck < 30000) return state;
  const sequence = ++requestSequence;
  refreshPromise = (async () => {
    const data = await api('status');
    if (sequence !== requestSequence || getMainUser()?.uid !== uid) return null;
    lastCheck = Date.now();
    applyData(data);
    if ([CENTER, SHOP, TRIAL].includes(currentId())) render();
    return data;
  })().catch(error => {
    if ([CENTER, SHOP, TRIAL].includes(currentId())) message(error.message, true);
    return null;
  }).finally(() => { if (sequence === requestSequence) refreshPromise = null; });
  return refreshPromise;
}

function header(title, back, state, balance = true) {
  const exitLabel = preview?.origin === 'page-admin' ? '返回慶典營運' : '返回宗門';
  const previewBar = preview ? `<aside class="launch-preview-bar"><strong>管理員預覽</strong>
    <span>唯讀試玩 · 不計進度、不發獎勵</span>${back==='center'?button(exitLabel,'preview-close'):''}
    ${tabs(PREVIEW_PHASES,state.phase,'preview-phase','預覽階段')}</aside>` : '';
  const subtitle = title==='青雲慶典' ? '青雲初啟・萬道爭鳴' : title==='開山寶閣' ? '開山令印・限定珍藏' : '開山之試・以劍證道';
  const backLabel = back === 'center' ? '返回慶典' : exitLabel;
  return `<header class="launch-bar">${button(backLabel,back,'',`class="launch-back" aria-label="${backLabel}"`)}
    <div class="launch-title-lockup"><h2>${title}</h2><span>${subtitle}</span></div>${balance && !preview ? seal(state.balance) : ''}</header>
    ${previewBar}<p class="launch-message" role="status" aria-live="polite" data-launch-message></p>`;
}
function rows(items) {
  return `<ul class="launch-rows">${items.map(({ name, detail, amount, credited, action, label, badge, art }) =>
    `<li><div class="launch-row-content">${art ? asset(art,'','','launch-stage-thumb') : ''}<div><strong>${escape(name)}</strong>${detail ? `<div class="launch-detail">${detail}</div>` : ''}</div></div>
      ${amount ? seal(amount) : ''}
      ${credited ? '<small class="launch-earned">已入帳</small>' : action ? button(label || '前往', action) : `<small>${escape(badge || '未達成')}</small>`}
    </li>`).join('')}</ul>`;
}

function centerBody(state) {
  const { rules:r } = state;
  if (tab === 'overview') return `<div class="launch-hero${state.phase==='exchange'?' is-exchange':''}">
    <span class="launch-hero-kicker">壹・開服限定慶典</span>
    <h3>${state.phase==='exchange'?'開山寶閣兌換中':'青雲初啟・萬道爭鳴'}</h3>
    <p>聚天下之靈，鑄開山之劍。</p><p class="launch-deadline">${state.phase === 'exchange' ? '兌換截止 ' + time(state.shopEnd) : '活動截止 ' + time(state.earnEnd)}</p></div>
    <div class="launch-overview">${[
      ['login', r.login * 7], ['daily',r.daily * 28 + r.meditation * 4], ['starter',r.task * 6],
      ['realm',r.realm * 3], ['community',r.community * 5], ['trial',r.trials.reduce((a,b)=>a+b,0)]
    ].map(([id, maximum]) => `<button type="button" data-launch="tab" data-value="${id}">${asset(`activity-${id}.webp`)}<div class="launch-overview-copy"><strong>${TABS.find(row=>row[0]===id)[1]}</strong><span class="launch-overview-description">${ACTIVITY_COPY[id]}</span><span class="launch-card-reward">最多 <b>${maximum}</b> 枚令印</span></div></button>`).join('')}</div>`;
  if (tab === 'login') return `<p>累計登入 ${state.login} / 7 日，每日首次登入自動入帳。</p>` + rows(
    Array.from({length:7},(_,i)=>({name:`第 ${i+1} 日`,amount:r.login,credited:state.login>i,badge:'未解鎖'})));
  if (tab === 'daily') return `<p>每日台灣時間 00:00 重置。答對與答錯均計入有效作答。</p>` + rows([
    ...[5,10].map((max,index)=>({name:'每日問道・'+(index?'貳':'壹'),detail:metric(state.today,max),amount:r.daily,credited:state.today>=max,action:'solo',label:'前往問道'})),
    {name:'靜心閉關',detail:metric(state.meditation,4)+' 日',amount:r.meditation,credited:state.meditation===4,action:'meditation',label:'前往閉關'}
  ]);
  if (tab === 'starter') return rows(state.tasks.map(task=>({name:task.name,detail:escape(task.description)+' · '+metric(task.progress,task.target),
    amount:r.task,credited:task.credited,action:task.action})));
  if (tab === 'realm') return `<p>完成仙道的正式晉升可取得令印。</p>` + rows(state.realms.map(realm=>({
    name:realm.name,amount:r.realm,credited:realm.credited,action:'path',label:'前往仙道'})));
  if (tab === 'community') {
    const stage = Math.max(0,r.goals.findLastIndex(goal => state.global>=goal));
    return `<figure class="launch-community-scene">${asset(`community-stage-${stage+1}.webp`)}<figcaption>${COMMUNITY_STAGES[stage]}</figcaption></figure>
      <p>我的貢獻 ${fmt(state.contribution)} / 20 題 · 每日最多計入 20 題</p>
      <p>全服有效答題 ${metric(state.global,r.goals.at(-1))}</p>` + rows(r.goals.map((goal,index)=>({
      name:COMMUNITY_STAGES[index],art:`community-stage-${index+1}.webp`,detail:fmt(goal)+' 題',amount:r.community,
      credited:state.global>=goal&&state.contribution>=20,badge:state.global>=goal?'待達個人門檻':'共築中'})));
  }
  return `<div class="launch-trial-poster"><h3>青雲祖庭</h3><p>使用目前裝備的武器；金丹級領主與劍靈同場。免費挑戰，前三次通關共可獲得 ${r.trials.reduce((a,b)=>a+b,0)} 枚令印。</p></div>` + rows(state.trials.map((trial,index)=>({
    name:trial.name,detail:escape(trial.hint),amount:trial.reward,credited:trial.cleared,badge:preview?'可試玩':index&&!state.trials[index-1].cleared?'待解鎖':'可挑戰'
  }))) + (state.phase==='earning'?button('進入青雲祖庭','trial-ui'):'');
}
function tabs(choices, active, action, label) {
  return `<nav class="launch-tabs${action==='tab'?' launch-activity-nav':''}" aria-label="${label}">${choices.map(([id,name])=>action==='tab'?
    `<button type="button" data-launch="tab" data-value="${id}" aria-pressed="${id===active}">${asset(id==='overview'?'seal-mark.webp':`activity-${id}.webp`)}<span>${name}</span></button>`:
    button(name,action,id,`aria-pressed="${id===active}"`)).join('')}</nav>`;
}

function renderCenter(state) {
  const root = $(CENTER);
  root.innerHTML = header('青雲慶典','home',state) + `<div class="launch-center-wrap">
    ${tabs(TABS,tab,'tab','慶典活動')}<div class="launch-content" data-activity="${tab}">${tab==='overview'?'':`<div class="launch-section-heading">${asset(`activity-${tab}.webp`)}<div><h3>${TABS.find(row=>row[0]===tab)[1]}</h3><p>${ACTIVITY_COPY[tab]}</p></div></div>`}${centerBody(state)}</div></div>
    <footer class="launch-bottom">${button('前往開山寶閣','shop','','class="launch-primary launch-treasure-cta" aria-label="前往開山寶閣"')}<small>以開山令印兌換限定珍寶</small></footer>`;
  root.querySelector('.launch-center-wrap [aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}

function productCard(item, state) {
  const remaining = item.limit - item.bought;
  const art = ART[item.id], weapon = item.category === 'weapon';
  const priceOK = state.balance >= item.price;
  const label = preview ? '僅供預覽' : remaining <= 0 ? (item.limit === 1 ? '已兌換' : '已達上限') : !item.eligible ? '資格未達' : !priceOK ? '令印不足' : weapon ? '兌換武器' : '兌換';
  const subtitle = weapon ? '化神境 · 開服首鑄 · 可提前收藏' : item.requirement || ({skin:'限定武器外觀',frame:'特殊頭像框',title:'限定稱號',memento:'永久紀念信物',resource:'修行資源'})[item.category];
  return `<article class="launch-product ${weapon?'launch-featured':''}">
    ${art ? `<div class="launch-product-art${item.category==='title'?' launch-title-art':''}" data-item="${item.id}">${asset(...art, '', 'launch-art')}</div>` : ''}
    <div><h3>${escape(item.name)}</h3><p>${escape(subtitle)}</p>
      ${weapon ? '<p>基礎攻擊 +220 · 基礎生命 +100</p><a href="/skill-simulator.html?launch=1&amp;skill=qingyun-cut-cloud" target="_blank" rel="noopener">查看技能</a>' : ''}<small>剩餘 ${remaining} / ${item.limit}</small></div>
    <div class="launch-buy">${seal(item.price)}${button(label,'buy',item.id,!preview&&remaining>0&&item.eligible&&priceOK?'class="launch-primary"':'disabled')}</div>
  </article>`;
}
function renderShop(state) {
  const root = $(SHOP), filtered = state.products.filter(item => category==='all' || item.category===category ||
      category==='keepsakes' && ['title','memento'].includes(item.category) ||
      category==='affordable' && item.eligible && item.bought<item.limit && item.price<=state.balance);
  root.innerHTML = header('開山寶閣','center',state) + `<div class="launch-shop-scene"><div><span>開服珍藏</span><h3>開山寶閣</h3><p>化神靈劍・限定外觀・修行資源</p></div></div>
    <details class="launch-shelf-promo"><summary>限定收藏揭曉</summary><img src="${ASSETS}promo-collection.webp" loading="lazy" width="1600" height="900"
      alt="開服紀念收藏：流光劍、鎮岳圖騰、青雲開山劍、逐星弓、紀念頭像框、紀念信物與開山令印"></details>` + tabs(CATEGORIES,category,'category','寶閣商品') +
    `<div class="launch-catalog">${filtered.length?filtered.map(item=>productCard(item,state)).join(''):'<p>這個分類目前沒有可用商品。</p>'}</div>
    <footer class="launch-rules">台灣時間 ${time(state.shopEnd)} 截止兌換，未使用的令印到期失效。</footer>`;
}

function renderTrial(state) {
  const root = $(TRIAL), run = null;
  const permanent = state.permanentUnlocked;
  const stages = permanent ? [[2,{name:'挑戰祖庭'}]] : state.trials.map((row,index)=>[index,row]);
  root.innerHTML = header('青雲祖庭',permanent?'home':'center',state,!permanent) +
    `<div class="launch-trial-poster launch-guardian-poster"><div><h3>${permanent?'常駐青雲祖庭':'開山試煉'}</h3>
    <p>${permanent?`有效通關 ${state.permanentWins} 次。首次取得青雲開山劍，每五次通關可取得一個升星複本。`:'金丹難度 · 自備武器 · 擊敗領主即可通關。免費挑戰，答題充能及戰鬥操作與武器副本相同；前三次勝利依序發放令印。'}</p></div>
    ${asset('guardian-portrait.webp','','祖庭劍靈・守山')}</div>
    <div class="launch-stage-list">${stages.map(([index,row])=>button(run?.status==='active'&&run.stage===index?'繼續'+row.name:row.name,'start',index,
      !preview&&!permanent&&index>0&&!state.trials[index-1].cleared?'disabled':'')).join('')}${run?.status==='active'?button('重新挑戰','restart',run.stage):''}</div>` +
    '<p class="launch-rules">進入正式戰場；尚未完成的挑戰會自動續戰。</p>';
  if (trialFocus) root.querySelector(`[data-launch="cell"][data-value="${trialFocus}"]`)?.focus({preventScroll:true});
}

function playGuardianStrike(before, after) {
  const enemy = after?.actors.find(a=>a.boss);
  if (!enemy?.boss || before.id!==after.id) return;
  const attack = run => run.events.findLast(event=>event.type==='monster-attack'&&event.actor===enemy.uid);
  const next = attack(after);
  if (!next || next.id===attack(before)?.id) return;
  clearTimeout(guardianTimer);
  guardianStrike = after.id;
  guardianTimer = setTimeout(()=>{
    guardianStrike = null;
    const sprite = $(TRIAL)?.querySelector('[data-boss-pose="attack"]');
    if (sprite) sprite.dataset.bossPose = sprite.dataset.bossRestPose;
  },420);
}

function battle(run) {
  const [hero,...enemies] = run.actors, enemy=enemies.find(a=>a.boss)||enemies[0];
  const restPose = ['boss-attack','attack'].includes(enemy.intent?.kind) ? 'windup' : 'idle';
  const hasGuardian = enemy.boss && enemy.hp>0;
  const sprite = hasGuardian ? `<div class="launch-sprites" aria-hidden="true"><div class="launch-guardian"
    style="grid-area:${enemy.y+1} / ${enemy.x+1} / span ${enemy.footprint?.height||1} / span ${enemy.footprint?.width||1}"
    data-boss-pose="${guardianStrike===run.id?'attack':restPose}" data-boss-rest-pose="${restPose}">
    ${['idle','windup','attack'].map(pose=>asset(`guardian-${pose}.webp`,'','',pose)).join('')}</div></div>` : '';
  const cast = run.events.findLast(event => event.actor===hero.uid && event.animation?.kind==='cast' && event.skill);
  const cells = Array.from({length:run.width*run.height},(_,i)=>{
    const x=i%run.width,y=Math.floor(i/run.width),same=p=>p.x===x&&p.y===y;
    const onHero=same(hero), onEnemy=enemies.find(a=>a.hp>0&&x>=a.x&&y>=a.y&&x<a.x+(a.footprint?.width||1)&&y<a.y+(a.footprint?.height||1));
    const rock=run.blocks.some(same), danger=enemies.some(a=>a.hp>0&&a.intent?.cells?.some(same));
    const glint=cast?.animation?.cells?.some(same);
    const text=onHero?'修士':onEnemy?(onEnemy.boss?'領主':'劍靈'):rock?'石障':'空地';
    return button(text,'cell',x+','+y,`class="launch-tile${onHero?' is-player':''}${onEnemy?(onEnemy.boss?' is-guardian':' is-enemy'):''}${rock?' is-rock':''}${danger?' in-danger':''}${glint?' has-trail':''}${glint&&cast.skill==='qingyun-open-sky'?' is-long-trail':''}"
       aria-label="${x+1} 欄 ${y+1} 列 ${text}${danger?' 敵方預警':''}" ${rock||run.status!=='active'?'disabled':''}`);
  }).join('');
  return `<section class="launch-battle" aria-label="${escape(run.name)}">
    <p><strong>${escape(run.name)}</strong> · 回合 ${run.turn} · 體力 ${hero.stamina} / 10</p>
    <p>${escape(run.hint)}${run.weapons?.length?' · '+run.weapons.map(w=>escape(w.name)+' Lv.'+w.level).join('／'):''}${preview?' · 試玩不記錄':''}</p>
    <div class="launch-vitals"><span>${escape(hero.name)} ${metric(hero.hp,hero.maxHp)}</span>${enemies.map(a=>`<span>${escape(a.name)} ${metric(a.hp,a.maxHp)}</span>`).join('')}</div>
    <div class="launch-board" style="--launch-cols:${run.width};--launch-rows:${run.height}">${cells}${sprite}</div>
    ${run.status==='active'?`<div class="launch-action-list">${button('移動','arm','move',`aria-pressed="${armedAction==='move'}"`)}
      ${run.skills.map(skill=>`<button type="button" class="launch-skill-action" data-launch="arm" data-value="${escape(skill.id)}"
      title="${escape(skill.description)}" aria-pressed="${armedAction===skill.id}">${skill.id.startsWith('qingyun-')?asset(skill.id+'.webp'):''}<span>${escape(skill.name)} · ${fmt(skill.cost)}</span></button>`).join('')}
      ${button('結束回合','end')}</div>`:`<p role="status">${run.won?(preview?'試玩通關・不記錄、不發獎勵':'試煉通關'):'試煉結束，可以重新挑戰'}</p>`}
    <p class="launch-log">${escape(run.events.at(-1)?.text || '')}</p></section>`;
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
    `<div class="launch-hero"><h3>${heading}</h3><p>${detail}</p><p>青雲初啟・萬道爭鳴</p></div>
    <div class="launch-content"><h3>開山寶閣珍品</h3>
      <p>化神武器青雲開山劍、三款武器外觀、限定頭像框及紀念收藏。</p>
      <figure class="launch-community-scene">${asset('promo-collection.webp','','慶典限定收藏介紹')}</figure>
      <p class="launch-rules">此頁僅供查看活動介紹，正式開放前不會發放令印或獎勵。</p>
    </div><footer class="launch-bottom">${ended?'':button('重新確認活動狀態','refresh-status')}
    ${window.getCurrentUserData?.()?.isAdmin===true?button('管理員預覽','admin-preview'):''}</footer>`;
}

function render() {
  const view = preview?.view || state;
  const page = currentId();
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
  show(CENTER); queueArt('overview',true); render();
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
    tab='overview'; category='all'; centerScroll=0; trialFocus=''; armedAction='move';
    clearTimeout(guardianTimer); guardianStrike=null;
    show(phase==='ended'?TRIAL:CENTER); queueArt(phase==='ended'?'trial':'overview',true); render();
  } catch(error) {
    const status=adminRoot()?.querySelector('[data-launch-admin-status]');
    if (currentId()==='page-admin' && status) status.textContent=error.message;
    else message(error.message,true);
  } finally { working=false; }
}

function trialCommand(action,value) {
  if (action==='end') { trialFocus=''; return {type:'end'}; }
  trialFocus=value;
  const [x,y]=value.split(',').map(Number);
  return armedAction==='move'?{type:'move',x,y}:{type:'manual',skillId:armedAction,x,y};
}

async function performPreview(action,value,session) {
  const { view } = session;
  if (action==='buy') { message('管理員試玩不可兌換或領取獎勵。'); return; }
  const reset=action==='start'||action==='restart';
  if (!reset && (!['cell','end'].includes(action) || view.run?.status!=='active')) return;
  const commands=reset?[]:[...session.commands,trialCommand(action,value)];
  const stage=reset?Number(value):view.run.stage;
  const { run } = await api('admin',{action:'preview-trial',stage,permanent:view.permanentUnlocked,commands});
  if (preview!==session || getMainUser()?.uid!==session.uid) return;
  if (reset) {
    clearTimeout(guardianTimer); guardianStrike=null; trialFocus=''; armedAction='move';
  } else if (currentId()===TRIAL) playGuardianStrike(view.run,run);
  session.commands=commands; view.run=run;
  // Only transient combat state changes; no task completion or simulated rewards.
  render();
}

async function perform(action, value) {
  if (action==='preview-phase') { if (preview?.view.phase!==value) await openPreview(value); return; }
  if (action==='preview-close'||(action==='home'&&preview)) { const exit=preview?.origin||'page-home';preview=null;clearTimeout(guardianTimer);guardianStrike=null;show(exit);return; }
  if (action==='home') { show('page-home'); return; }
  if (action==='refresh-status') {
    const data = await refresh(true);
    if (currentId()===CENTER && !preview && !data) message('暫時無法確認活動狀態，請稍後再試。',true);
    return;
  }
  if (action==='center') { visitCenter(); return; }
  if (action==='tab') { tab=value; queueArt(value==='community'?'community':value==='trial'?'trial':'overview',true); render(); $(CENTER).querySelector('.launch-center-wrap [aria-pressed="true"]')?.focus({preventScroll:true}); return; }
  if (action==='category') { category=value; render(); $(SHOP).querySelector('[data-launch="category"][aria-pressed="true"]')?.focus({preventScroll:true}); return; }
  if (action==='shop') { centerScroll=document.querySelector('main')?.scrollTop||0; show(SHOP); queueArt('shop',true); render(); return; }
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
    if(typeof window.openTacticalCombat!=='function'){message('戰鬥系統尚未就緒，請稍後再試。',true);return;}
    working=true;try{await window.openTacticalCombat('launch-dungeon',{stage:Number(value),permanent:view.permanentUnlocked===true,preview:!!preview});}
    catch(error){message(error.message,true);}finally{working=false;}return;
  }
  const uid = getMainUser()?.uid;
  working = true;
  try {
    if (preview) { await performPreview(action,value,preview); return; }
    let response;
    if (action==='buy') {
      const item = state.products.find(product=>product.id===value);
      if (!item || !await confirm(`花費 ${item.price} 枚開山令印兌換「${item.name}」？`,'確認兌換','兌換')) return;
      if (getMainUser()?.uid!==uid) return;
      if (receipt?.id!==value) receipt={id:value,requestId:crypto.randomUUID()};
      response=await api('redeem',receipt);
      receipt=null;
      if (response.balances?.gold!==undefined && window.getCurrentUserData?.()?.stats)
        window.getCurrentUserData().stats.gold=response.balances.gold;
    } else if (action==='start'||action==='restart') {
      if (action==='restart'&&!await confirm('捨棄目前戰局並重新挑戰？','重新挑戰','重新開始')) return;
      response=await api('trial-start',{stage:Number(value),restart:action==='restart'});
      trialFocus=''; armedAction='move';
    } else if (['cell','end'].includes(action) && state.run?.status==='active') {
      const before = state.run;
      response=await api('trial-action',{runId:before.id,revision:before.revision,...trialCommand(action,value)});
      if (getMainUser()?.uid===uid && currentId()===TRIAL) playGuardianStrike(before,response.run);
    }
    if (!response||getMainUser()?.uid!==uid) return;
    applyData(response);render();
    if (response.redeemed?.id===WEAPON && currentId()===SHOP) reveal();
    else if (response.redeemed) message('兌換成功，獎勵已入帳。');
  } catch(error) {
    if (action==='buy' && error.status && error.status<500) receipt=null;
    message(error.message,true);
    if (!preview && error.status===409 && ['cell','end'].includes(action)) void refresh(true);
  } finally { working=false; }
}

function creditSolo(quiz, choice) {
  const uid = getMainUser()?.uid;
  if (preview || adminAccount() || !uid || state?.phase!=='earning' || !quiz?.data || !(quiz.soloProof || quiz.bankQuestionId)) return;
  const input={question:quiz.data.q,options:quiz.data.opts,proof:quiz.soloProof,bankId:quiz.bankQuestionId,drawId:quiz.soloDrawId||crypto.randomUUID(),choice};
  soloQueue=soloQueue.then(async()=>{
    if (getMainUser()?.uid!==uid) return;
    try { await api('solo',input); }
    catch(error) {
      if (!error.status || error.status>=500) {
        await new Promise(resolve=>setTimeout(resolve,500));
        if (getMainUser()?.uid===uid) await api('solo',input);
      }
    }
  }).catch(()=>{});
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

async function changeAppearance(slot, id) {
  const uid=getMainUser()?.uid;
  try {
    const data=await api('appearance',{slot,id:id||null});
    if (getMainUser()?.uid!==uid) return;
    collection=data.collection;selected=data.selected;
    window.dispatchEvent(new Event('xiuxian:celebration-appearance'));
    window.showToast?.('外觀已更新');
  } catch(error){window.showToast?.(error.message);}
}
function skinControl(type) {
  const id=SKINS[type];
  if (!collection[id]) return '';
  const equipped=selected[type]===id;
  const [file,fallback]=ART[id];
  return `<details class="launch-appearance"><summary>外觀</summary><div>${asset(file,fallback,NAME[id])}
    <div><strong>${NAME[id]}</strong><p>${equipped?'目前已裝備':'已收藏'} · 外觀及技能視覺</p>
    <button type="button" data-launch-slot="${type}" data-launch-skin="${equipped?'':id}">${equipped?'恢復原始外觀':'裝備此外觀'}</button>
    <a href="/skill-simulator.html?skin=${type}" target="_blank" rel="noopener">預覽特效</a></div></div></details>`;
}

const profileSelect = (slot,label,owned,chosen) => owned.length?`<label>${label}<select data-launch-slot="${slot}">
  <option value="">原始設定</option>${owned.map(id=>`<option value="${id}" ${chosen===id?'selected':''}>${NAME[id]}</option>`).join('')}</select></label>`:'';
async function decorateProfile(root, uid, self, isCurrent) {
  const paint = data => {
    root.querySelector('.launch-profile-title')?.remove();
    root.querySelector('.launch-profile-frame')?.remove();
    root.querySelector('[data-launch-profile]')?.remove();
    if (data.selected?.title && NAME[data.selected.title]) {
      const title = data.selected.title;
      const label=document.createElement('p');label.className='launch-profile-title';
      label.innerHTML=`${asset(...(ART[title] || []))}<strong>${escape(NAME[title])}</strong>`;
      root.querySelector('.xpp-identity')?.prepend(label);
    }
    const avatar=root.querySelector('[data-xpp-avatar]')?.parentElement;
    const hasFrame=data.selected?.frame===FRAME;
    avatar?.classList.toggle('launch-frame-holder',hasFrame);
    if (avatar && hasFrame) avatar.insertAdjacentHTML('beforeend',`<span class="launch-profile-frame" aria-hidden="true">${asset('frame-first-light.png')}</span>`);
    if (!self) return;
    const entries=Object.entries(data.collection||{}).filter(([id])=>Object.hasOwn(NAME,id));
    if (!entries.length) return;
    const titles=entries.filter(([,row])=>row.category==='title').map(([id])=>id);
    const frames=entries.filter(([,row])=>row.category==='frame').map(([id])=>id);
    const mementos=entries.filter(([,row])=>row.category==='memento');
    root.insertAdjacentHTML('beforeend',`<section class="launch-profile-collection" data-launch-profile><h3>開服收藏</h3>
      ${profileSelect('title','稱號',titles,data.selected.title)}${profileSelect('frame','頭像框',frames,data.selected.frame)}
      ${mementos.length?`<details><summary>收藏圖鑑</summary>${mementos.map(([id])=>`${asset(...ART[id],NAME[id])} <span>${NAME[id]}</span>`).join('')}</details>`:''}</section>`);
  };
  try {
    const data=self?await api('collection'):await api('profile',{uid});
    if (!isCurrent()) return;
    if (self) { collection=data.collection;selected=data.selected; }
    paint(data);
    if (self) root.onchange=async event=>{
      const input=event.target.closest('select[data-launch-slot]');
      if (!input) return;
      input.disabled=true;
      await changeAppearance(input.dataset.launchSlot,input.value);
      if (isCurrent()) paint({collection,selected});
    };
  } catch (_) { /* Cosmetics have no bearing on opening a profile. */ }
}

function updateCollection() {
  const uid=getMainUser()?.uid;
  if (!uid) return;
  void api('collection').then(data=>{
    if(getMainUser()?.uid!==uid)return;
    const changed=JSON.stringify(data.collection)!==JSON.stringify(collection)||JSON.stringify(data.selected)!==JSON.stringify(selected);
    collection=data.collection;selected=data.selected;
    if(changed)window.dispatchEvent(new Event('xiuxian:celebration-appearance'));
  }).catch(()=>{});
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

window.QALaunchCelebration=Object.freeze({
  creditSolo,decorateProfile,skinControl,
  skinArt(id) {
    const book=window.QAManuals?.BY_BOOK[id], equipped=selected[book?.weaponType];
    return equipped===SKINS[book?.weaponType] && equipped?ASSETS+ART[equipped][0]:'';
  },
  skinColor(skillId) {
    const skill=window.QAManuals?.BY_SKILL[skillId], type=window.QAManuals?.BY_BOOK[skill?.manualId]?.weaponType;
    return selected[type]?SKIN_COLORS[type]:null;
  }
});
document.addEventListener('error',event=>{
  const media=event.target;
  if (!media?.matches?.('img[src*="/assets/launch-celebration/"],img[data-launch-fallback],.launch-page img,.launch-appearance img,.launch-profile-collection img,.launch-profile-frame img,.launch-reveal img')) return;
  const path=new URL(media.src,location.href).pathname;
  const replacement={
    'founder-sword-icon.webp':'/assets/weapons/sword-wind-hd.webp',
    'qingyun-cut-cloud.webp':'/assets/books/sword-wind.png',
    'qingyun-return-wind.webp':'/assets/books/sword-flight.png',
    'qingyun-open-sky.webp':'/assets/books/sword-sky.png'
  };
  const fallback=media.dataset.launchFallback||replacement[path.split('/').at(-1)];
  if (fallback) { delete media.dataset.launchFallback;media.src=fallback; }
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
      const data = await refresh(true);
      if (currentId()===CENTER && adminAccount() && !preview) { await openPreview('earning'); return; }
      if (currentId()===CENTER && !preview && !data && !live(state))
        message('暫時無法確認活動狀態，請稍後再試。',true);
    } else {
      await refresh(true);
      if (getMainUser()?.uid!==uid || currentId()!==origin) return;
      if (state?.permanentUnlocked) {show(TRIAL);render();}
    }
  } else if (target.hasAttribute('data-launch-skin')) void changeAppearance(target.dataset.launchSlot,target.dataset.launchSkin);
  else if (target.dataset.launch==='publish') void adminSubmit('publish');
  else if (target.dataset.launch==='admin-preview') void openPreview('earning');
  else void perform(target.dataset.launch,target.dataset.value||'');
});
document.addEventListener('submit',event=>{
  const form=event.target.closest('[data-launch-admin]');
  if (!form) return;
  event.preventDefault();void adminSubmit(form.dataset.launchAdmin,form);
});
// Start on the real home without waiting for the status API, including admin
// preview and a temporarily unavailable event server. Never run during login.
const onHome = force => {
  if(currentId()==='page-home')queueArt('overview');
  void refresh(force).then(showBalanceOnHome);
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
  startupArt=true;
  Promise.resolve(window.QAHomeEntryArt?.ready).then(()=>queueArt('overview'));
  onHome(false);
});
window.addEventListener('xiuxian:sparring-auth-changed',()=>onHome(false));
window.addEventListener('xiuxian:page-switched',event=>{
  const page=event.detail?.pageId;
  if (preview && ![CENTER,SHOP,TRIAL].includes(page)) preview=null;
  if (page==='page-home'||page==='page-gameplay') {startupArt=false;onHome(live(state));}
  if ([CENTER,SHOP,TRIAL].includes(page)) queueArt(page===SHOP?'shop':page===TRIAL?'trial':'overview',true);
  if (page==='page-training') updateCollection();
  if (page==='page-admin'&&$('page-admin')?.dataset.adminArea==='launch') void loadAdmin();
});
window.addEventListener('xiuxian:launch-dungeon-closed',()=>{if(currentId()!==TRIAL)return;if(preview)render();else void refresh(true).then(render);});
window.addEventListener('xiuxian:admin-area',()=>{if($('page-admin')?.dataset.adminArea==='launch')void loadAdmin();});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible')return;
  const page=currentId();
  if(['page-home','page-gameplay',CENTER,SHOP,TRIAL].includes(page))onHome(false);
  if([CENTER,SHOP,TRIAL].includes(page))queueArt(page===SHOP?'shop':page===TRIAL?'trial':'overview',true);
});
onHome(false);
