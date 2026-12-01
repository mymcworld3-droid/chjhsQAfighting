// Stage 1: independent, server-authorized preview shell. No old sourceMode,
// draft, answers, learning records or rewards are changed by this module.
import {mountScopeEditor} from './adaptive-learning-beta-scope-editor.js';
import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
const $=id=>document.getElementById(id);
const ENTRY='adaptive-learning-beta-entry', DIALOG='adaptive-learning-beta-dialog';
const endpoint='/api/adaptive-learning-engine-beta/status';
let generation=0,context=false,timer=null,allowedUid='',allowedPhase='',bound=false;
let controller=null,disposeEditor=null,previousMode='focused';
const modeSelect=()=>$('set-source-mode');
const legacyMode=value=>['random','focused','bank'].includes(value)?value:'focused';
const uid=()=>getMainUser()?.uid||'';
const studioOpen=()=>context&&$('scope-studio')?.hidden===false&&$('page-settings')?.classList.contains('active-page');
function hide(){
  allowedUid='';allowedPhase='';disposeEditor?.();disposeEditor=null;
  const entry=$(ENTRY);if(entry){entry.hidden=true;entry.disabled=true;}
  if(modeSelect()?.value==='adaptive')modeSelect().value=previousMode;
  const dialog=$(DIALOG);if(dialog?.open)dialog.close();
}
function reset(){
  generation++;controller?.abort();controller=null;
  context=false;clearInterval(timer);timer=null;hide();
}
function dialogFor(){
  let dialog=$(DIALOG);
  if(dialog)return dialog;
  const studio=$('scope-studio');if(!studio)return null;
  dialog=document.createElement('dialog');dialog.id=DIALOG;
  dialog.className='ss-transfer-panel adaptive-beta-dialog';
  dialog.setAttribute('aria-labelledby','adaptive-beta-title');
  dialog.innerHTML='<div class="ss-transfer-head"><strong id="adaptive-beta-title">自適應學習引擎 <small>Beta</small></strong></div>'+
    '<div class="ss-transfer-body"><p role="status">開發驗收版本 · 範圍確認與答題預覽，正式 Beta 尚未開放。</p><div data-beta-editor></div></div>'+
    '<div class="ss-transfer-actions"><button type="button" data-beta-close autofocus>返回範圍選擇</button></div>';
  dialog.querySelector('[data-beta-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close();});
  dialog.addEventListener('close',()=>{disposeEditor?.();disposeEditor=null;const entry=$(ENTRY);if(studioOpen()&&entry&&!entry.hidden){const select=modeSelect();const control=select?.nextElementSibling; (control?.matches?.('.app-select-trigger')?control:select)?.focus({preventScroll:true});}});
  studio.append(dialog);return dialog;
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
    const dialog=dialogFor();
    if(dialog&&!dialog.open)try{
      const previewOnly=phase==='catalog-preview';
      const notices=configuration?[!configuration.storage?'尚未配置安全學習資料儲存，儲存與教師功能暫不可用。':'',!configuration.trust?'尚未配置獨立教材及題目證據，未核對範圍只能存草稿。':'',!configuration.modelConfigured?'AI 專用設定或授權尚未配置；合法已核准題目不受影響。':''].filter(Boolean):[];
      dialog.querySelector('.ss-transfer-body > p').textContent=previewOnly?'搶先體驗 · 可瀏覽教材與勾選範圍；暫不儲存資料或提供正式 AI 題目。':['開發測試版 · 可使用已配置的學習功能；題目須通過驗證。',...notices].join(' ');
      dialog.showModal();disposeEditor?.();disposeEditor=mountScopeEditor(dialog,{previewOnly});
    }catch(_){hide();return false;}
  }
  return true;
}
function bind(){
  if(bound)return;bound=true;
  // The menu item launches the separate Beta editor. Never persist an
  // unsupported sourceMode to the legacy question generator.
  const select=modeSelect();previousMode=legacyMode(select?.value);
  select?.addEventListener('focus',()=>{if(select.value!=='adaptive')previousMode=legacyMode(select.value);});
  select?.addEventListener('pointerdown',()=>{if(select.value!=='adaptive')previousMode=legacyMode(select.value);});
  select?.addEventListener('change',()=>{
    if(select.value!=='adaptive'){previousMode=legacyMode(select.value);return;}
    select.value=previousMode;
    if(!$(ENTRY).hidden&&!$(ENTRY).disabled&&studioOpen())void refresh({open:true});
  },true);
  window.addEventListener('qingyun:scope-studio-closed',reset);
  window.addEventListener('focus',()=>{if(context)void refresh();});
  window.addEventListener('xiuxian:user-ready',()=>{if(context)void refresh();});
  document.addEventListener('visibilitychange',()=>{if(context&&!document.hidden)void refresh();});
}
export function openBetaContext(){
  // An import resolved after the original overlay closed cannot reopen it.
  if($('scope-studio')?.hidden!==false||window.curriculumStudioReturnPage?.()!=='page-settings'||!$('page-settings')?.classList.contains('active-page'))return;
  bind();reset();previousMode=legacyMode(modeSelect()?.value);context=true;
  void refresh();
  timer=setInterval(()=>{if(!studioOpen()){reset();return;}if(!document.hidden&&!controller)void refresh();},15000);
}
