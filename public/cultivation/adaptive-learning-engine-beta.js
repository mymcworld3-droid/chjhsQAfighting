// Stage 1: independent, server-authorized preview shell. No old sourceMode,
// draft, answers, learning records or rewards are changed by this module.
import {mountScopeEditor} from './adaptive-learning-beta-scope-editor.js';
import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
const $=id=>document.getElementById(id);
const ENTRY='adaptive-learning-beta-entry', PANEL='adaptive-learning-beta-panel', CART='adaptive-learning-beta-cart';
const endpoint='/api/adaptive-learning-engine-beta/status';
let generation=0,context=false,timer=null,allowedUid='',allowedPhase='',bound=false;
let controller=null,disposeEditor=null,previousMode='focused';
function closePanel({restore=true}={}){
  const hadPanel=!!$(PANEL);disposeEditor?.();disposeEditor=null;$(PANEL)?.remove();$(CART)?.remove();
  const studio=$('scope-studio');if(studio)delete studio.dataset.adaptiveInline;
  if(hadPanel&&restore&&modeSelect()?.value==='adaptive'){modeSelect().value=previousMode;window.toggleSourceMode?.();}
  if(hadPanel)window.dispatchEvent(new Event('curriculum:scope-draft-change'));
}
const modeSelect=()=>$('set-source-mode');
const legacyMode=value=>['random','focused','bank','adaptive'].includes(value)?value:'focused';
const uid=()=>getMainUser()?.uid||'';
const studioOpen=()=>context&&$('scope-studio')?.hidden===false&&$('page-settings')?.classList.contains('active-page');
function hide(){
  allowedUid='';allowedPhase='';closePanel();
  const entry=$(ENTRY);if(entry){entry.hidden=true;entry.disabled=true;}
}
function reset(){
  generation++;controller?.abort();controller=null;
  context=false;clearInterval(timer);timer=null;hide();
}
function panelFor(){
  let panel=$(PANEL);if(panel)return panel;
  const studio=$('scope-studio'),picker=studio?.querySelector('.ss-picker-body'),cartHost=$('ss-cart-body')||studio?.querySelector('.ss-cart');
  if(!picker||!cartHost)return null;
  panel=document.createElement('section');panel.id=PANEL;panel.className='adaptive-beta-inline';
  panel.setAttribute('aria-labelledby','adaptive-beta-title');
  panel.innerHTML='<div class="beta-inline-heading"><strong id="adaptive-beta-title">自適應練習</strong><button type="button" data-beta-close>返回原出題模式</button></div><p role="status" data-beta-notice></p><div data-beta-editor></div>';
  const cart=document.createElement('section');cart.id=CART;cart.className='adaptive-beta-inline-cart';cart.setAttribute('aria-label','自適應已選範圍');
  cart.innerHTML='<h3>已選範圍</h3><p data-beta-cart-count aria-live="polite"></p><div data-beta-selected></div><div data-beta-bundle-selected></div>';
  picker.append(panel);cartHost.append(cart);studio.dataset.adaptiveInline='true';
  const back=()=>{closePanel();modeSelect()?.focus({preventScroll:true});};
  panel.querySelector('[data-beta-close]').addEventListener('click',back);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();}});
  return panel;
}
async function refresh({open=false}={}){
  const n=++generation,requestUid=uid(),entry=$(ENTRY);
  controller?.abort();controller=null;
  if(!entry||!studioOpen()||!requestUid){hide();return false;}
  if(allowedUid!==requestUid)hide();
  const request=new AbortController();controller=request;
  const timeout=setTimeout(()=>request.abort(),5000);
  let phase='',configuration=null;
  try{
    const options={signal:request.signal,cache:'no-store'};
    const response=await authenticatedMainFetch(endpoint,options);
    if(response.ok){const data=await response.json();if(data?.ok===true&&data?.enabled===true&&data?.phase==='preview-shell'){phase=data.phase;configuration=data.configuration??null;}}
    else if(response.status===404){
      const preview=await authenticatedMainFetch('/api/adaptive-learning-engine-beta/preview-status',options);
      if(preview.ok){const data=await preview.json();if(data?.ok===true&&data?.enabled===true&&data?.phase==='catalog-preview')phase=data.phase;}
    }
  }catch(_){}
  finally{clearTimeout(timeout);if(controller===request)controller=null;}
  if(n!==generation)return false;
  if(!studioOpen()||uid()!==requestUid||!phase){hide();return false;}
  if(allowedPhase&&allowedPhase!==phase)hide();
  allowedUid=requestUid;allowedPhase=phase;entry.hidden=false;entry.disabled=false;
  if(open){
    const existing=$(PANEL),panel=panelFor();
    if(panel&&!existing)try{
      const previewOnly=phase==='catalog-preview';
      const notices=configuration?[!configuration.storage?'尚未配置安全學習資料儲存，儲存與教師功能暫不可用。':'',!configuration.trust?'尚未配置獨立教材及題目證據，未核對範圍只能存草稿。':'',!configuration.modelConfigured?'AI 專用設定或授權尚未配置；合法已核准題目不受影響。':''].filter(Boolean):[];
      panel.querySelector('[data-beta-notice]').textContent=previewOnly?'搶先體驗 · 可瀏覽教材與勾選範圍；暫不儲存資料或提供正式 AI 題目。':['開發測試版 · 可使用已配置的學習功能；題目須通過驗證。',...notices].join(' ');
      modeSelect().value='adaptive';window.toggleSourceMode?.();
      disposeEditor?.();disposeEditor=mountScopeEditor(panel,{previewOnly,cart:$(CART)});
      window.dispatchEvent(new Event('curriculum:scope-draft-change'));
    }catch(_){hide();return false;}
  }
  return true;
}
function bind(){
  if(bound)return;bound=true;
  // Selecting the mode opens the editor. Explicit server activation saves it.
  const select=modeSelect();previousMode=legacyMode(select?.value);
  select?.addEventListener('focus',()=>{if(select.value!=='adaptive')previousMode=legacyMode(select.value);});
  select?.addEventListener('pointerdown',()=>{if(select.value!=='adaptive')previousMode=legacyMode(select.value);});
  select?.addEventListener('change',()=>{
    if(select.value!=='adaptive'){previousMode=legacyMode(select.value);closePanel({restore:false});return;}
    select.value=previousMode;
    if(!$(ENTRY).hidden&&!$(ENTRY).disabled&&studioOpen())void refresh({open:true});
  },true);
  window.addEventListener('qingyun:adaptive-mode-activated',()=>{if(context)previousMode='adaptive';});
  window.addEventListener('qingyun:scope-studio-closed',reset);
  window.addEventListener('focus',()=>{if(context)void refresh();});
  window.addEventListener('xiuxian:user-ready',()=>{if(context)void refresh();});
  document.addEventListener('visibilitychange',()=>{if(context&&!document.hidden)void refresh();});
}
export function openBetaContext(){
  // An import resolved after the original overlay closed cannot reopen it.
  if($('scope-studio')?.hidden!==false||window.curriculumStudioReturnPage?.()!=='page-settings'||!$('page-settings')?.classList.contains('active-page'))return;
  bind();reset();previousMode=legacyMode(modeSelect()?.value);context=true;
  void refresh({open:previousMode==='adaptive'});
  timer=setInterval(()=>{if(!studioOpen()){reset();return;}if(!document.hidden&&!controller)void refresh();},15000);
}
