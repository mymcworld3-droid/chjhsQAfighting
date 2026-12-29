import './home-trial-ecology.js';
import './contextual-asset-preloader.js';
import {getMainUser} from './data/project-repository.js';
import {peekTowerPreview,readTowerPreview,preloadTowerPreview} from './tower-preview.js?v=20261215-tower-preload-v1';

const MAX=1000000;
let artEpoch=0,artController=null,artKey='',styleReady=null;
const assets=()=>globalThis.QAContextualAssets;
let panel,host,epoch=0,model=null,selected=1,center=1,trigger=null,scrollTimer,opening=false,owner='',returnPage='',programmaticUntil=0;
const $=s=>panel?.querySelector(s);
const isOpen=()=>!!panel&&!panel.hidden;
const entry=()=>document.getElementById('gameplay-trial-entry');
const num=n=>Math.max(1,Math.min(MAX,Math.trunc(Number(n)||1)));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function ensure(){
  if(panel)return true;
  host=document.querySelector('#page-gameplay .gameplay-shell');if(!host)return false;
  const style=document.createElement('link');style.id='tower-floor-style';style.rel='stylesheet';style.href='/styles/tower-floor-menu.css?v=20261215-sky-path-v1';document.head.append(style);
  styleReady=new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);resolve();};style.addEventListener('load',done,{once:true});style.addEventListener('error',done,{once:true});timer=setTimeout(done,1200);if(style.sheet)done();});
  panel=document.createElement('section');panel.id='qy-tower-menu';panel.hidden=true;panel.setAttribute('aria-labelledby','qyt-title');
  panel.innerHTML="<div class=\"qyt-world\">\n  <div class=\"qyt-landscape\" aria-hidden=\"true\"><img data-art alt=\"\" src=\"/assets/home-v2/portal-bamboo.webp\" draggable=\"false\"></div>\n  <div class=\"qyt-shade\" aria-hidden=\"true\"></div>\n  <header class=\"qyt-mast\">\n    <div class=\"qyt-brand\"><span class=\"qyt-sect-mark\" aria-hidden=\"true\">道</span><div><p>青雲宗 · 歷練</p><h2 id=\"qyt-title\">問道塔</h2></div></div>\n    <div class=\"qyt-mast-actions\"><span data-best>同步進度中</span><button type=\"button\" class=\"qyt-return\" data-close data-sect-back-source=\"local\" aria-label=\"返回\">‹ 返回</button></div>\n  </header>\n  <div class=\"qyt-stage\">\n    <div class=\"qyt-stage-name\"><span data-kind class=\"qyt-kind\">試煉</span><p class=\"qyt-stage-index\" data-floor>第 1 層</p><h3 data-scene>竹影溪谷</h3><span data-lock class=\"qyt-state\">同步中</span></div>\n    <div class=\"qyt-intel\">\n      <div class=\"qyt-intel-line\"><span class=\"qyt-insignia\" aria-hidden=\"true\"><i class=\"fa-solid fa-crosshairs\"></i></span><div><small>試煉目標</small><strong data-objective>—</strong></div></div>\n      <div class=\"qyt-intel-line\"><span class=\"qyt-insignia\" aria-hidden=\"true\"><i class=\"fa-solid fa-paw\"></i></span><div><small>鎮守靈獸</small><strong data-enemies>—</strong></div></div>\n      <div class=\"qyt-loot\"><small>首次通關獎勵</small><div data-reward-icons class=\"qyt-rewards\"><span><img src=\"/assets/items/gold.webp\" alt=\"\"><small>靈石</small></span><span><img src=\"/assets/items/cultivation.webp\" alt=\"\"><small>修為</small></span><span><img src=\"/assets/books/sword-flight.png\" alt=\"\"><small>武器機會</small></span></div><p data-reward></p></div>\n    </div>\n  </div>\n  <div class=\"qyt-path\">\n    <div class=\"qyt-path-top\"><span class=\"qyt-path-label\">登塔之路 <small>左右滑動選關</small></span><button type=\"button\" data-current class=\"qyt-text-button\"><i class=\"fa-solid fa-location-crosshairs\" aria-hidden=\"true\"></i> 目前進度</button></div>\n    <div class=\"qyt-rail\"><button type=\"button\" class=\"qyt-arrow\" data-prev aria-label=\"上一層\">‹</button><div class=\"qyt-track\" data-track tabindex=\"0\" aria-label=\"滑動選擇樓層\"></div><button type=\"button\" class=\"qyt-arrow\" data-next aria-label=\"下一層\">›</button></div>\n    <div class=\"qyt-foot\"><details class=\"qyt-jump\"><summary>跳至樓層 <span aria-hidden=\"true\">⌄</span></summary><div class=\"qyt-jump-fields\"><input data-jump type=\"number\" min=\"1\" max=\"1000000\" inputmode=\"numeric\" aria-label=\"指定樓層\"><button type=\"button\" data-go>前往</button></div></details><p data-status role=\"status\" aria-live=\"polite\"></p></div>\n    <button type=\"button\" class=\"qyt-enter\" data-enter disabled>同步進度中</button><button type=\"button\" data-refresh class=\"qyt-text-button qyt-refresh\" hidden>重新同步</button>\n  </div>\n</div>";
  host.append(panel);
  panel.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-close'))closeTowerMenu();
    else if(b.hasAttribute('data-refresh'))void load({refresh:true});
    else if(!model)return;
    else if(b.dataset.floor)select(Number(b.dataset.floor),true);
    else if(b.hasAttribute('data-prev'))select(selected-1,true);
    else if(b.hasAttribute('data-next'))select(selected+1,true);
    else if(b.hasAttribute('data-go')){select($('[data-jump]').value,true);b.closest('details').open=false;}
    else if(b.hasAttribute('data-current'))select(model.active?.floor||model.progress.stage,true);
    else if(b.hasAttribute('data-enter'))enter();
  });
  panel.addEventListener('keydown',e=>{
    if(e.target.matches('input')){if(e.key==='Enter'){e.preventDefault();select(e.target.value,true);e.target.closest('details').open=false;}return;}
    if(model&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();select(selected+(e.key==='ArrowLeft'?-1:1),true);}
  });
  const track=$('[data-track]');
  track.addEventListener('scroll',()=>{
    clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{
      if(!model||!isOpen()||performance.now()<programmaticUntil)return;
      const mid=track.getBoundingClientRect().left+track.clientWidth/2;
      const cards=[...track.querySelectorAll('button')];
      if(!cards.length)return;
      const nearest=cards.reduce((a,b)=>Math.abs(a.getBoundingClientRect().left+a.offsetWidth/2-mid)<Math.abs(b.getBoundingClientRect().left+b.offsetWidth/2-mid)?a:b);
      select(Number(nearest.dataset.floor),false);
    },140);
  },{passive:true});
  let drag=null,suppressClick=false;
  track.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();suppressClick=false;}},true);
  track.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;drag={x:e.clientX,left:track.scrollLeft,moved:false};});
  track.addEventListener('pointermove',e=>{if(!drag)return;if(!(e.buttons&1)){drag=null;return;}if(Math.abs(e.clientX-drag.x)>5){drag.moved=true;track.setPointerCapture(e.pointerId);track.scrollLeft=drag.left+drag.x-e.clientX;}});
  track.addEventListener('pointerup',()=>{if(drag?.moved){suppressClick=true;setTimeout(()=>{suppressClick=false;},0);}drag=null;});track.addEventListener('pointercancel',()=>{drag=null;suppressClick=false;});
  window.addEventListener('xiuxian:user-data-ready',()=>{if(isOpen()&&owner!==getMainUser()?.uid)closeTowerMenu(false);});
  window.addEventListener('xiuxian:page-switched',e=>{if(e.detail?.pageId&&e.detail.pageId!=='page-gameplay')closeTowerMenu(false);});
  // Category changes and programmatic opens are mutually exclusive.
  host.querySelector('.gameplay-entries')?.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&b.id!=='gameplay-trial-entry')closeTowerMenu(false);},true);
  window.addEventListener('xiuxian:weapon-menu-opened',()=>closeTowerMenu(false));
  window.addEventListener('xiuxian:sparring-menu-opened',()=>closeTowerMenu(false));
  window.addEventListener('xiuxian:tower-battle-closed',()=>queueMicrotask(()=>{if(isOpen()&&!document.body.classList.contains('tactical-open')&&owner===getMainUser()?.uid)void load({refresh:false});}));
  return true;
}
function limit(){return Math.min(MAX,Math.max(model.progress.stage,model.active?.floor||1)+20);}
function layoutFor(f){try{const version=model.active?.floor===f&&!model.active.restart?model.active.layoutVersion??4:4;if(version===0)return null;return globalThis.QATactical.stageLayout(model.progress.seed,f,version);}catch(_){return null;}}
function paintTrack(){
  const track=$('[data-track]'),end=limit(),start=Math.max(1,Math.min(end-10,selected-5));
  center=selected;
  track.innerHTML=Array.from({length:Math.min(11,end-start+1)},(_,i)=>{
    const n=start+i,locked=n>model.progress.stage,cleared=n<=model.progress.best;
    const active=model.active?.floor===n,boss=n%5===0,status=active?'續戰':cleared?'已通關':locked?'未解鎖':boss?'首領':'可挑戰';
    const icon=active?'fa-play':cleared?'fa-check':locked?'fa-lock':boss?'fa-crown':'fa-khanda';
    return '<button type="button" data-floor="'+n+'" data-boss="'+boss+'" data-locked="'+locked+'" data-cleared="'+cleared+'" data-active="'+active+'" aria-current="'+(n===selected)+'" aria-label="第 '+n+' 層，'+status+'"><span class="qyt-node"><i class="fa-solid '+icon+'" aria-hidden="true"></i><strong>'+n+'</strong></span><small>'+status+'</small></button>';
  }).join('');
}
function select(f,scroll){
  if(!model)return;
  selected=Math.min(limit(),num(f));
  if(scroll||Math.abs(selected-center)>=4){programmaticUntil=performance.now()+280;paintTrack();const node=$('[data-floor="'+selected+'"]');if(node){const track=$('[data-track]');track.scrollLeft+=node.getBoundingClientRect().left-track.getBoundingClientRect().left-(track.clientWidth-node.offsetWidth)/2;}}
  else $('[data-track]').querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(Number(b.dataset.floor)===selected)));
  paint();
}
function sceneFor(f){const layout=layoutFor(f);return globalThis.QAHomeTrialEcology?.resolveFromTerrain(layout?.terrain,layout?.title,f,layout?.mode);}
function warmTowerArt(scene){
  const url='/'+(scene?.image||'assets/home-v2/portal-bamboo.webp'),small='/'+(scene?.smallImage||'assets/home-v2/portal-bamboo-320.webp');
  const key=owner+'|'+selected+'|'+url;if(artKey===key)return;artKey=key;
  artController?.abort();artController=new AbortController();const signal=artController.signal,token=++artEpoch,image=$('[data-art]');
  const commit=src=>{if(token===artEpoch&&model&&!signal.aborted&&image.getAttribute('src')!==src)image.src=src;};
  const loader=assets();if(!loader){commit(url);return;}
  if(loader.getImage(url)||window.QAHomeEntryArt?.has?.(url))commit(url);
  else if(loader.getImage(small)||window.QAHomeEntryArt?.has?.(small))commit(small);
  const prepare=async()=>{if(image.getAttribute('src')!==url){if(await loader.warmImage(small,{priority:true,signal}))commit(small);if(await loader.warmImage(url,{priority:true,signal}))commit(url);}
    if(!signal.aborted){const near=[selected-1,selected+1].filter(n=>n>=1&&n<=limit()).map(n=>sceneFor(n)?.image).filter(Boolean).map(url=>'/'+url);void loader.warmImages(near,{max:2,signal});}};
  void prepare();
}
function paint(){
  const p=model.progress,layout=layoutFor(selected),locked=selected>p.stage,cleared=selected<=p.best,active=model.active;
  const scene=globalThis.QAHomeTrialEcology?.resolveFromTerrain(layout?.terrain,layout?.title,selected,layout?.mode);
  $('[data-best]').textContent='最高通關：第 '+p.best+' 層';
  $('[data-floor]').textContent='第 '+selected+' 層';
  $('[data-scene]').textContent=scene?.name||'試煉場景';
  const kind=layout?.objective?.type||layout?.mode||'elimination';
  warmTowerArt(scene);
  panel.dataset.kind=kind;panel.dataset.locked=String(locked);
  const kinds={elimination:'靈獸討伐',boss:'首領試煉',defense:'靈陣鎮守',sealing:'秘境封印'};
  $('[data-kind]').textContent=kinds[kind]||'試煉';
  $('[data-lock]').textContent=locked?'未解鎖':active?.floor===selected?'進行中':cleared?'已通關':'可挑戰';
  const names={elimination:'擊敗所有靈獸',boss:'擊敗守塔首領',defense:'守護靈陣',sealing:'完成靈陣封印'};
  $('[data-objective]').textContent=names[kind]||'進入戰場後確認';
  $('[data-enemies]').textContent=layout?.enemies?.map(e=>e.name).filter(Boolean).join('、')||'進入戰場後確認';
  $('[data-reward-icons]').hidden=cleared;
  $('[data-reward]').textContent=cleared?'已領取首次通關獎勵':'依實際戰鬥結算';
  $('[data-jump]').value=selected;$('[data-jump]').max=limit();$('[data-prev]').disabled=selected===1;$('[data-next]').disabled=selected===limit();
  const other=active&&active.floor!==selected;
  $('[data-status]').textContent=other?'請先完成或離開第 '+active.floor+' 層戰鬥。':active?.restart?'舊版本未完成的劇情戰鬥將重新開始，已完成樓層不受影響。':'';
  const enter=$('[data-enter]');enter.disabled=locked||!!other||opening;enter.textContent=locked?'尚未解鎖':other?'已有進行中戰鬥':active?.floor===selected?(active.restart?'重新挑戰第 ':'繼續第 ')+selected+' 層':(cleared?'重新挑戰第 ':'進入第 ')+selected+' 層';
}
async function load({refresh=false}={}){
  const uid=getMainUser()?.uid,token=++epoch;opening=false;
  const cached=peekTowerPreview();
  if(cached){model={...cached,uid};delete panel.dataset.loading;$('[data-refresh]').hidden=true;select(model.active?.floor||model.progress.stage,true);}
  else model=null;
  if(!cached){panel.dataset.loading='true';$('[data-enter]').disabled=true;$('[data-enter]').textContent='同步進度中';$('[data-refresh]').hidden=true;$('[data-status]').textContent='正在取得樓層資料…';$('[data-track]').replaceChildren();}
  try{
    const data=await readTowerPreview({refresh});
    if(token!==epoch||!isOpen()||uid!==getMainUser()?.uid||!data)return;
    if(data===cached)return;
    model={...data,uid};delete panel.dataset.loading;select(model.active?.floor||model.progress.stage,true);
  }catch(e){if(token===epoch&&isOpen()){delete panel.dataset.loading;$('[data-status]').textContent=e.message;$('[data-refresh]').hidden=false;if(!model)$('[data-enter]').textContent='無法進入';}}
}
function enter(){
  if(!model||opening||selected>model.progress.stage||(model.active&&model.active.floor!==selected))return;
  if(typeof window.openTacticalCombat!=='function')return;
  opening=true;const floor=selected;paint();
  // Keep the page subview mounted behind the battle, like the weapon atlas.
  Promise.resolve(window.openTacticalCombat('pve',{trialFloor:floor})).catch(e=>{if(isOpen())$('[data-status]').textContent=e.message;}).finally(()=>{opening=false;if(isOpen()&&!document.body.classList.contains('tactical-open')&&model)paint();});
}
export function closeTowerMenu(restoreFocus=true){
  if(!isOpen())return;
  ++epoch;opening=false;model=null;clearTimeout(scrollTimer);artController?.abort();artKey='';++artEpoch;
  panel.hidden=true;delete host.dataset.towerActive;entry()?.setAttribute('aria-expanded','false');entry()?.removeAttribute('aria-pressed');
  const destination=returnPage;returnPage='';
  if(restoreFocus){
    if(destination==='page-home'&&document.getElementById('page-gameplay')?.classList.contains('active-page'))window.switchToPage?.('page-home');
    (trigger?.isConnected?trigger:entry())?.focus?.({preventScroll:true});
  }
}
export async function openTowerMenu(){
  const account=getMainUser()?.uid;if(!account){window.showToast?.('請先登入');return;}
  if(!ensure())return;
  const page=document.getElementById('page-gameplay');
  if(isOpen()&&page?.classList.contains('active-page'))return;
  const origin=document.querySelector('.page-section.active-page')?.id;
  if(!page?.classList.contains('active-page'))window.switchToPage?.('page-gameplay');
  if(!page?.classList.contains('active-page'))return;
  if(isOpen())return;
  await styleReady;if(account!==getMainUser()?.uid||!page.classList.contains('active-page')||isOpen())return;
  trigger=entry()||document.activeElement;owner=account;returnPage=origin==='page-home'?'page-home':'page-gameplay';
  $('[data-close]').setAttribute('aria-label',returnPage==='page-home'?'返回宗門':'返回歷練');
  window.dispatchEvent(new CustomEvent('xiuxian:tower-menu-opened'));
  host.dataset.towerActive='true';panel.hidden=false;
  entry()?.setAttribute('aria-expanded','true');entry()?.setAttribute('aria-pressed','true');
  page.scrollTop=0;document.querySelector('body > main')?.scrollTo?.({top:0,behavior:'instant'});
  $('[data-track]')?.focus?.({preventScroll:true});
  await load({refresh:true});
}
// Preload the small static shell and shared snapshot after login, not on every tap.
window.addEventListener('xiuxian:user-ready',()=>{if(getMainUser()?.uid){ensure();void preloadTowerPreview();}});
function warmTowerEntry(){const cached=peekTowerPreview();if(!cached?.progress)return;const n=cached.active?.floor||cached.progress.stage;let scene;try{const l=globalThis.QATactical.stageLayout(cached.progress.seed,n,cached.active?.layoutVersion||4);scene=globalThis.QAHomeTrialEcology.resolveFromTerrain(l.terrain,l.title,n,l.mode);}catch(_){}if(scene)void assets()?.warmImages(['/'+scene.smallImage,'/'+scene.image],{max:2,priority:true});}
window.addEventListener('xiuxian:page-switched',e=>{if(e.detail?.pageId==='page-gameplay'){window.prefetchXiuxianContext?.('tower');warmTowerEntry();}});
