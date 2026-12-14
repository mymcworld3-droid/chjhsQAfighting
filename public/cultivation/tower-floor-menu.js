import './home-trial-ecology.js';
import {authenticatedMainFetch,getMainUser} from './data/project-repository.js';

const MAX=1000000;
let dialog,epoch=0,model=null,selected=1,center=1,trigger=null,scrollTimer,opening=false,owner='',programmaticUntil=0;
const $=s=>dialog?.querySelector(s);
const num=n=>Math.max(1,Math.min(MAX,Math.trunc(Number(n)||1)));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const css=`
#qy-tower-menu{box-sizing:border-box;width:min(920px,calc(100% - 24px));max-width:none;max-height:calc(100dvh - 24px);padding:0;margin:auto;border:1px solid #b79b655f;border-radius:18px;background:#101d22;color:#e7dfc9;box-shadow:0 22px 90px #000a;overflow:auto;font:inherit}
#qy-tower-menu::backdrop{background:#04090cbb;backdrop-filter:blur(6px)}
#qy-tower-menu *{box-sizing:border-box}
#qy-tower-menu button,#qy-tower-menu input{font:inherit}
#qy-tower-menu button{cursor:pointer;color:#e7dfc9;border:1px solid #8f9f8954;border-radius:9px;background:#263a3a;padding:9px 14px;min-height:44px}
#qy-tower-menu button:disabled{opacity:.45;cursor:not-allowed}
#qy-tower-menu button:focus-visible,#qy-tower-menu input:focus-visible{outline:2px solid #e3c482;outline-offset:3px}
.qyt-shell{padding:clamp(14px,3vw,28px);display:grid;gap:14px}
.qyt-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.qyt-head h2{font-size:clamp(22px,3vw,30px);letter-spacing:.15em;margin:0;color:#e5c88f}
.qyt-head p,.qyt-muted{margin:2px 0;color:#a8b9b6;font-size:12px}
.qyt-art{position:relative;min-height:155px;aspect-ratio:2.7;overflow:hidden;border:1px solid #6d8a7d66;border-radius:14px;background:#1d3437}
.qyt-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.qyt-art:after{content:'';position:absolute;inset:0;background:linear-gradient(0deg,#091214ef,transparent 95%);pointer-events:none}
.qyt-caption{position:absolute;z-index:1;bottom:13px;left:16px;right:16px;display:flex;justify-content:space-between;align-items:end;gap:8px}
.qyt-caption strong{display:block;font-size:clamp(24px,4vw,36px);color:#f1dbab}
.qyt-caption small{font-size:13px}
.qyt-track{display:flex;align-items:stretch;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:thin;padding:5px max(2px,calc((100% - clamp(76px,16vw,108px))/2)) 10px;touch-action:pan-x;overscroll-behavior-x:contain}
.qyt-track button{flex:0 0 clamp(76px,16vw,108px);scroll-snap-align:center;display:grid;place-items:center;gap:5px;padding:10px 6px;min-height:76px}
.qyt-track button[aria-current=true]{border-color:#e1c17a;background:#41534b;box-shadow:inset 0 0 15px #c9aa5b22}
.qyt-track button[data-boss=true] strong{color:#e0b96f}
.qyt-track button strong{font-size:21px}
.qyt-track button small{font-size:11px;color:#afc4be}
.qyt-track button[data-locked=true]{background:#1b292d;color:#92a3a5}
.qyt-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.qyt-controls input{width:100px;background:#0e1a20;color:#f1e2c6;border:1px solid #647c78;border-radius:8px;padding:9px;min-height:44px}
.qyt-info{padding:12px;border:1px solid #688a7c44;border-radius:10px;background:#1b2c30;display:grid;gap:7px}
.qyt-info p{margin:0;font-size:13px;line-height:1.6}
.qyt-rewards{display:flex;gap:9px;flex-wrap:wrap;align-items:center}
.qyt-rewards span{display:flex;align-items:center;gap:5px;padding:5px 10px;border:1px solid #9cae8a33;border-radius:8px;color:#dacda9;font-size:12px}
.qyt-rewards img{width:28px;height:28px;object-fit:contain}
.qyt-rewards[hidden]{display:none}
#qy-tower-menu [data-enter]{background:linear-gradient(120deg,#c6a869,#e0c690);color:#192a29;border-color:#edd5a4;font-weight:bold;letter-spacing:.08em;min-height:48px;width:100%}
#qy-tower-menu [data-status]{min-height:18px;font-size:12px;color:#e0c188;margin:0}
@media(max-width:480px){#qy-tower-menu{width:calc(100% - 16px);max-height:calc(100dvh - 16px);border-radius:12px}.qyt-shell{gap:10px}.qyt-art{aspect-ratio:2;min-height:128px}.qyt-controls{gap:6px}.qyt-controls button{padding:8px 10px}.qyt-track{gap:8px}}
@media(prefers-reduced-motion:reduce){#qy-tower-menu *{scroll-behavior:auto!important}}
`;
function ensure(){
  if(dialog)return;
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  dialog=document.createElement('dialog');dialog.id='qy-tower-menu';dialog.setAttribute('aria-labelledby','qyt-title');
  dialog.innerHTML='<div class="qyt-shell"><header class="qyt-head"><div><h2 id="qyt-title">問道塔</h2><p data-best>同步進度中</p></div><button type="button" data-close aria-label="返回歷練">返回</button></header><div class="qyt-art"><img alt="" data-art><div class="qyt-caption"><div><small>TRIAL FLOOR</small><strong data-floor>第 1 層</strong><small data-scene></small></div><small data-lock></small></div></div><div class="qyt-track" data-track tabindex="0" aria-label="滑動選擇樓層"></div><div class="qyt-controls"><button data-prev aria-label="上一層">‹</button><button data-next aria-label="下一層">›</button><label>跳至 <input data-jump type="number" min="1" max="1000000" inputmode="numeric" aria-label="指定樓層"></label><button data-go>前往</button><button data-current>目前進度</button></div><div class="qyt-info"><p data-objective></p><p data-enemies></p><div class="qyt-rewards" data-reward-icons><span><img src="/assets/items/gold.webp" alt="">靈石</span><span><img src="/assets/items/cultivation.webp" alt="">修為</span><span><img src="/assets/books/sword-flight.png" alt="">武器掉落機會</span></div><p data-reward class="qyt-muted"></p></div><p data-status role="status" aria-live="polite"></p><button data-enter disabled>同步進度中</button><button data-refresh hidden>重新同步</button></div>';
  document.body.append(dialog);
  dialog.addEventListener('close',()=>{++epoch;opening=false;model=null;clearTimeout(scrollTimer);trigger?.focus?.();});
  dialog.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-close'))dialog.close();
    else if(b.hasAttribute('data-refresh'))void load();
    else if(!model)return;
    else if(b.dataset.floor)select(Number(b.dataset.floor),true);
    else if(b.hasAttribute('data-prev'))select(selected-1,true);
    else if(b.hasAttribute('data-next'))select(selected+1,true);
    else if(b.hasAttribute('data-go'))select($('[data-jump]').value,true);
    else if(b.hasAttribute('data-current'))select(model.active?.floor||model.progress.stage,true);
    else if(b.hasAttribute('data-enter'))enter();
  });
  dialog.addEventListener('keydown',e=>{
    if(e.target.matches('input')){if(e.key==='Enter'){e.preventDefault();select(e.target.value,true);}return;}
    if(model&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();select(selected+(e.key==='ArrowLeft'?-1:1),true);}
  });
  const track=$('[data-track]');
  track.addEventListener('scroll',()=>{
    clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{
      if(!model||!dialog.open||performance.now()<programmaticUntil)return;
      const mid=track.getBoundingClientRect().left+track.clientWidth/2;
      const cards=[...track.querySelectorAll('button')];
      if(!cards.length)return;
      const nearest=cards.reduce((a,b)=>Math.abs(a.getBoundingClientRect().left+a.offsetWidth/2-mid)<Math.abs(b.getBoundingClientRect().left+b.offsetWidth/2-mid)?a:b);
      select(Number(nearest.dataset.floor),false);
    },140);
  },{passive:true});
  let drag=null;
  track.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;drag={x:e.clientX,left:track.scrollLeft,moved:false};});
  track.addEventListener('pointermove',e=>{if(!drag)return;if(!(e.buttons&1)){drag=null;return;}if(Math.abs(e.clientX-drag.x)>5){drag.moved=true;track.setPointerCapture(e.pointerId);track.scrollLeft=drag.left+drag.x-e.clientX;}});
  track.addEventListener('pointerup',()=>{drag=null;});track.addEventListener('pointercancel',()=>{drag=null;});
  window.addEventListener('xiuxian:user-data-ready',()=>{if(dialog.open&&owner!==getMainUser()?.uid)dialog.close();});
}
function limit(){return Math.min(MAX,Math.max(model.progress.stage,model.active?.floor||1)+20);}
function layoutFor(f){try{const version=model.active?.floor===f&&!model.active.restart?model.active.layoutVersion??4:4;if(version===0)return null;return globalThis.QATactical.stageLayout(model.progress.seed,f,version);}catch(_){return null;}}
function paintTrack(){
  const track=$('[data-track]'),end=limit(),start=Math.max(1,Math.min(end-10,selected-5));
  center=selected;
  track.innerHTML=Array.from({length:Math.min(11,end-start+1)},(_,i)=>{
    const n=start+i,locked=n>model.progress.stage,cleared=n<=model.progress.best;
    return '<button type="button" data-floor="'+n+'" data-boss="'+(n%5===0)+'" data-locked="'+locked+'" aria-current="'+(n===selected)+'"><strong>'+n+'</strong><small>'+(model.active?.floor===n?'續戰':cleared?'已通關':locked?'未解鎖':n%5===0?'首領':'可挑戰')+'</small></button>';
  }).join('');
}
function select(f,scroll){
  if(!model)return;
  selected=Math.min(limit(),num(f));
  if(scroll||Math.abs(selected-center)>=4){programmaticUntil=performance.now()+280;paintTrack();const node=$('[data-floor="'+selected+'"]');if(node){const track=$('[data-track]');track.scrollLeft+=node.getBoundingClientRect().left-track.getBoundingClientRect().left-(track.clientWidth-node.offsetWidth)/2;}}
  else $('[data-track]').querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(Number(b.dataset.floor)===selected)));
  paint();
}
function paint(){
  const p=model.progress,layout=layoutFor(selected),locked=selected>p.stage,cleared=selected<=p.best,active=model.active;
  const scene=globalThis.QAHomeTrialEcology?.resolveFromTerrain(layout?.terrain,layout?.title,selected,layout?.mode);
  $('[data-best]').textContent='最高通關：第 '+p.best+' 層'+(active?' · 第 '+active.floor+' 層有進行中戰鬥':'');
  $('[data-floor]').textContent='第 '+selected+' 層';
  $('[data-scene]').textContent=scene?.name||'試煉場景';
  $('[data-art]').src='/'+(scene?.image||'assets/home-v2/portal-bamboo.webp');
  $('[data-lock]').textContent=locked?'未解鎖':active?.floor===selected?'進行中':cleared?'已通關':'可挑戰';
  const names={elimination:'擊敗所有靈獸',boss:'擊敗守塔首領',defense:'守護靈陣',sealing:'完成靈陣封印'};
  $('[data-objective]').textContent='挑戰目標：'+(names[layout?.objective?.type||layout?.mode]||'進入戰場後確認');
  $('[data-enemies]').textContent='敵人：'+(layout?.enemies?.map(e=>e.name).filter(Boolean).join('、')||'進入戰場後確認');
  $('[data-reward-icons]').hidden=cleared;
  $('[data-reward]').textContent=cleared?'重戰不重複發放首次通關獎勵；保留正常答題與武器熟練度規則。':'首次通關可獲得靈石、修為與武器掉落機會（依既有結算規則）。';
  $('[data-jump]').value=selected;$('[data-jump]').max=limit();$('[data-prev]').disabled=selected===1;$('[data-next]').disabled=selected===limit();
  const other=active&&active.floor!==selected;
  $('[data-status]').textContent=other?'請先完成或離開第 '+active.floor+' 層戰鬥。':active?.restart?'舊劇情戰鬥將轉為普通試煉，已完成樓層不受影響。':'';
  const enter=$('[data-enter]');enter.disabled=locked||!!other||opening;enter.textContent=locked?'尚未解鎖':other?'已有進行中戰鬥':active?.floor===selected?(active.restart?'重新挑戰第 ':'繼續第 ')+selected+' 層':(cleared?'重新挑戰第 ':'進入第 ')+selected+' 層';
}
async function load(){
  const uid=getMainUser()?.uid,token=++epoch;model=null;
  $('[data-enter]').disabled=true;$('[data-enter]').textContent='同步進度中';$('[data-refresh]').hidden=true;$('[data-status]').textContent='正在取得樓層資料…';$('[data-track]').replaceChildren();
  try{
    const res=await authenticatedMainFetch('/api/tactical/tower'),data=await res.json();
    if(!res.ok||!data.state?.progress)throw Error(data.error||'無法取得樓層資料');
    if(token!==epoch||!dialog.open||uid!==getMainUser()?.uid)return;
    model={...data.state,uid};select(model.active?.floor||model.progress.stage,true);
  }catch(e){if(token===epoch&&dialog.open){$('[data-status]').textContent=e.message;$('[data-refresh]').hidden=false;$('[data-enter]').textContent='無法進入';}}
}
function enter(){
  if(!model||opening||selected>model.progress.stage||(model.active&&model.active.floor!==selected))return;
  if(typeof window.openTacticalCombat!=='function')return;
  opening=true;const floor=selected;dialog.close();void window.openTacticalCombat('pve',{trialFloor:floor});
}
export async function openTowerMenu(){
  if(!getMainUser()?.uid){window.showToast?.('請先登入');return;}
  ensure();if(dialog.open)return;owner=getMainUser()?.uid;
  window.switchToPage?.('page-gameplay');trigger=document.activeElement;
  dialog.showModal();await load();
}
