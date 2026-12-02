import {mountPractice} from './adaptive-learning-beta-practice.js';
import {mountExtraInputs} from './adaptive-learning-beta-extra-inputs.js';
// Stage 7 preview editor, no browser persistence or model calls.
// All authoritative selection/evidence/version checks are on the server.
import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
const URL='/api/adaptive-learning-engine-beta/scope-editor';
const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
const button=(txt,action)=>{const b=el('button',txt);b.type='button';b.addEventListener('click',action);return b;};
export function mountScopeEditor(panel,{previewOnly=false,cart=null,sharedFooter=false,onChange=()=>{}}={}){
 const root=panel.querySelector('[data-beta-editor]');if(!root)return ()=>{};
 const owner=getMainUser()?.uid,abort=new AbortController();let closed=false,serial=0,preview=null,selected=new Set(),saved=null,busy=false;
 const active=()=>!closed&&panel.isConnected&&!panel.hidden&&getMainUser()?.uid===owner;
 const selectedRoot=cart?.querySelector('[data-beta-selected]'),cartCount=cart?.querySelector('[data-beta-cart-count]');let bundleCount=0;let disposeExtra=()=>{};
 let syncChecks=()=>{};
 function renderCart(){
  if(!selectedRoot)return;
  selectedRoot.replaceChildren(el('h4','目前教材'));
  if(!selected.size)selectedRoot.append(el('p','尚未選取考點'));
  const concepts=new Map((preview?.graph?.concepts||[]).map(n=>[n.id,n]));
  for(const id of selected){const row=el('div');row.className='beta-cart-row';const remove=button('移除',()=>{if(busy)return;selected.delete(id);syncChecks();});remove.disabled=busy;row.append(el('span',(concepts.get(id)?.name||id)+(concepts.get(id)?.status==='catalog-practice'?' · 教材待核對':'')),remove);selectedRoot.append(row);}
  if(cartCount)cartCount.textContent='目前教材 '+selected.size+' 個考點；多科清單 '+bundleCount+' 個考點';
  const tab=document.getElementById('ss-tab-count');if(tab)tab.textContent=String(bundleCount||selected.size);
 }
 const status=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const savedList=el('select');savedList.setAttribute('aria-label','已儲存範圍');
 const grade=el('select'),subject=el('select'),book=el('select');
 grade.setAttribute('aria-label','年級');subject.setAttribute('aria-label','科目');book.setAttribute('aria-label','教材');
 const picker=el('div');picker.className='beta-scope-pickers';picker.append(grade,subject,book);
 const tree=el('div');tree.className='beta-scope-tree';
 const exclusion=el('textarea');exclusion.maxLength=1000;exclusion.rows=2;exclusion.placeholder='例如：不考三維向量、排除初速法';exclusion.setAttribute('aria-label','排除觀念');
 const counts=el('p'),warning=el('p'),controls=el('div');warning.className='beta-textbook-warning';warning.setAttribute('role','status');warning.hidden=true;controls.className='beta-scope-controls';
 const newBtn=button('新增範圍',()=>{saved=null;selected.clear();exclusion.value='';savedList.value='';render();});
 const saveBtn=button('儲存範圍',()=>void save()),undoBtn=button('撤銷上次修改',()=>void undo()),undoReportBtn=button('撤銷回報排除',()=>void undoReport());
 const personal=el('p');
 const activateBtn=button('啟用為遊戲出題模式',()=>void activate());
 const practiceRoot=el('div');let disposePractice=null,practiceBinding=null;
 const closePractice=()=>{disposePractice?.();disposePractice=null;practiceBinding=null;practiceRoot.hidden=true;};
 const startPractice=button('開始自適應練習',()=>{
  if(!active()||busy||!saved||!['confirmed','partial'].includes(saved.resolutionStatus))return;
  closePractice();const scope=saved;practiceBinding=scope.scopeId+':'+scope.revision;practiceRoot.hidden=false;
  disposePractice=mountPractice(practiceRoot,{api,scope,conceptNames:Object.fromEntries((preview?.graph?.concepts??[]).map(n=>[n.id,n.name])),active:()=>active()&&saved?.scopeId===scope.scopeId&&saved?.revision===scope.revision,onClose:closePractice,onScopeChanged:value=>{closePractice();saved=value;selected=new Set(value.editor.selectedIds);exclusion.value=value.editor.exclusionText;render();status.textContent='範圍已更新至 v'+value.revision+'；舊待答已清理。';void refreshList().catch(message);}});
 });
 practiceRoot.hidden=true;
 controls.append(newBtn,saveBtn,undoBtn,undoReportBtn,activateBtn,startPractice);
 if(sharedFooter){saveBtn.hidden=true;activateBtn.hidden=true;}
 root.replaceChildren(savedList,picker,counts,warning,tree,el('label','不考／尚未學習的內容'),exclusion,personal,controls,status,practiceRoot);
 if(previewOnly){savedList.hidden=true;for(const b of [saveBtn,undoBtn,undoReportBtn,activateBtn,startPractice])b.hidden=true;status.textContent='此預覽僅供選取與查看，關閉後不保留範圍。';}
 function opts(node,rows,placeholder){
  node.replaceChildren(new Option(placeholder,''));for(const [value,label] of rows)node.add(new Option(label,value));
 }
 function update(){
  counts.textContent='已選 '+selected.size+' 個考點'+(previewOnly?'；僅供預覽。':'');
  const pending=(preview?.graph?.concepts||[]).filter(n=>selected.has(n.id)&&n.status==='catalog-practice').length;
  warning.hidden=!pending;warning.textContent=pending?'⚠ '+pending+' 個考點的教材內容尚未完整核對，仍可儲存及出題，但題目可能與實際教材範圍有差異；如有問題請回報。':'';
  if(practiceBinding&&practiceBinding!==saved?.scopeId+':'+saved?.revision)closePractice();
  activateBtn.disabled=previewOnly||busy||!saved;
  startPractice.disabled=previewOnly||busy||!saved||!['confirmed','partial'].includes(saved.resolutionStatus);
  saveBtn.disabled=previewOnly||busy||!preview||(!selected.size&&!saved);undoBtn.disabled=previewOnly||busy||!saved||saved.revision<2;undoReportBtn.disabled=previewOnly||busy||!saved||saved.revision<2;
  renderCart();onChange();
  personal.textContent=saved?.personalExclusions?.length?'目前已生效排除：'+saved.personalExclusions.map(x=>x.skill).join('、'):'';
 }
 async function api(body,url=URL){
  if(!active())throw Error('closed');
  if(previewOnly&&(url!==URL||!['catalog','books','preview'].includes(body.action)))throw Error('beta-preview-read-only');
  const r=await authenticatedMainFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal});
  const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'scope-editor-unavailable');
  if(!active())throw Error('closed');return data;
 }
 const message=e=>{if(active())status.textContent=e.message==='authentication-required'?'登入狀態已失效，請重新登入。':e.message==='beta-disabled'?'自適應服務尚未啟用。':e.message==='beta-storage-not-configured'?'既有 D1 A 或帳號驗證服務尚未就緒，暫無法儲存；請聯絡管理員。':e.message==='scope-graph-changed'?'教材證據已變更，請重新載入並確認。':e.message==='stale-scope-revision'||e.message==='conflict'?'範圍已在其他裝置修改，請重新載入。':'暫時無法完成操作，請重試。';};
 function render(){
  tree.replaceChildren();syncChecks=update;if(!preview){update();return;}
  const g=preview.graph,map=new Map(g.concepts.map(n=>[n.id,n])),sec=new Map(g.sections.map(n=>[n.id,n])),checks=[];
  const leaves=n=>n.childIds.length?n.childIds:[n.id];
  function checkbox(name,ids,container,detail){
   const l=el('label');l.className='beta-scope-check';const input=el('input');input.type='checkbox';input.disabled=!ids.length;input.setAttribute('aria-label',name);
   const span=el('span',name);l.append(input,span);if(detail){const meta=el('small',detail);if(detail.includes('教材待核對'))meta.className='beta-textbook-warning-label';span.append(meta);}container.append(l);
   checks.push({input,ids});
   input.addEventListener('change',()=>{for(const id of ids)if(input.checked){if(selected.size<100)selected.add(id);}else selected.delete(id);sync();});
  }
  function sync(){for(const {input,ids} of checks){const n=ids.filter(x=>selected.has(x)).length;input.checked=ids.length>0&&n===ids.length;input.indeterminate=n>0&&n<ids.length;}update();}
  for(const ch of g.chapters){
   const d=el('details');const s=el('summary',ch.name);d.append(s);const children=ch.sectionIds.flatMap(x=>sec.get(x)?.conceptIds||[]).map(x=>map.get(x)).filter(Boolean);
   checkbox('整章選取',children.flatMap(leaves),d);
   for(const n of children){
    const sd=el('details');sd.className='beta-scope-section';sd.append(el('summary',sec.get(n.sectionId)?.name||n.name));
    checkbox(n.name,leaves(n),sd,n.status==='catalog-practice'?'教材待核對 · 可練習':n.status==='verified'?'已核對':'待確認');
    for(const cid of n.childIds){const c=map.get(cid);if(c)checkbox(c.name,[cid],sd,(c.status==='catalog-practice'?'教材待核對 · 可練習':c.status==='verified'?'已核對':'待確認')+' · '+c.depthLimit);}
    d.append(sd);
   }tree.append(d);
  }syncChecks=sync;sync();
 }
 let pairs=[],scopes=[];
 function subjects(){opts(subject,pairs.filter(x=>x.grade===grade.value).map(x=>[x.subject,x.subject]),'選擇科目');opts(book,[],'選擇教材');}
 async function loadBooks(){
  const n=++serial;preview=null;selected.clear();render();opts(book,[],'選擇教材');
  if(!grade.value||!subject.value)return;
  const data=await api({action:'books',grade:grade.value,subject:subject.value});if(n!==serial||!active())return;
  opts(book,data.books.map(b=>[b.bookId,[b.publisher,b.bookLabel||b.term,b.schoolYear?b.schoolYear+'學年度':''].filter(Boolean).join(' · ')]),'選擇教材');
 }
 async function loadPreview(){
  const n=++serial;preview=null;selected.clear();render();if(!book.value)return;
  const p=await api({action:'preview',selection:{grade:grade.value,subject:subject.value,bookId:book.value}});if(n!==serial||!active())return;preview=p;render();
 }
 function resetSaved(){closePractice();saved=null;savedList.value='';exclusion.value='';}
 grade.addEventListener('change',()=>{++serial;resetSaved();subjects();preview=null;selected.clear();render();});
 subject.addEventListener('change',()=>{resetSaved();void loadBooks().catch(message);});
 book.addEventListener('change',()=>{resetSaved();void loadPreview().catch(message);});
 async function refreshList(){
  const r=await api({action:'list'});scopes=r.scopes.filter(s=>s.editor);
  opts(savedList,scopes.map(s=>[s.scopeId,s.rawInput+' · v'+s.revision]),'重用已儲存範圍');
  if(saved)savedList.value=saved.scopeId;
 }
 async function restore(s){
  if(!s?.editor)return;const selection=s.editor.selection;
  grade.value=selection.grade;subjects();subject.value=selection.subject;await loadBooks();if(!active())return;
  book.value=selection.bookId;await loadPreview();if(!preview||preview.selection.bookId!==selection.bookId||!active())return;
  saved=s;selected=new Set(s.editor.selectedIds.flatMap(id=>{const n=preview.graph.concepts.find(n=>n.id===id);return n?(n.childIds.length?n.childIds:[id]):[];}));exclusion.value=s.editor.exclusionText;
  render();status.textContent=s.editor.graphHash!==preview.graphHash?'教材證據已有變更，請重新核對選取後儲存。':s.editor.unresolvedExclusions.length?'仍有未確認排除內容：'+s.editor.unresolvedExclusions.join('、'):'已載入版本 '+s.revision+'，請核對目前範圍。';
 }
 savedList.addEventListener('change',()=>{const s=scopes.find(x=>x.scopeId===savedList.value);if(s){setBusy(true);void restore(s).catch(message).finally(()=>{if(active())setBusy(false);});}else resetSaved();});
 function setBusy(v){busy=v;for(const c of [savedList,grade,subject,book,newBtn,exclusion])c.disabled=v;tree.inert=v;update();}
 async function save({activateAfter=false}={}){
  if(busy||!preview)return false;setBusy(true);
  try{
   const r=await api({action:'save',scope:{scopeId:saved?.scopeId||null,expectedRevision:saved?.revision||0,selection:preview.selection,selectedIds:[...selected],exclusionText:exclusion.value,graphHash:preview.graphHash}});
   saved=r.scope;selected=new Set(saved.editor.selectedIds);render();status.textContent='已儲存版本 '+saved.revision+' · '+(saved.resolutionStatus==='draft'?'待確認草稿（教材證據或排除內容未核對，暫不能出題）':saved.resolutionStatus==='partial'?'部分確認':'已確認')+(saved.editor.unresolvedExclusions.length?' · 未解析排除：'+saved.editor.unresolvedExclusions.join('、'):'');
   if(activateAfter){if(!['confirmed','partial'].includes(saved.resolutionStatus)){status.textContent='範圍已儲存，但尚未確認可出題的考點。請檢查教材證據及排除內容。';return false;}
    const activated=await api({action:'activate',scopeId:saved.scopeId,scopeRevision:saved.revision});window.onAdaptiveModeActivated?.(activated.scope);return true;}
   await refreshList();return true;
  }catch(e){message(e);return false;}finally{if(active())setBusy(false);}
 }
 async function activate(){
  if(busy||!saved)return;setBusy(true);
  try{const r=await api({action:'activate',scopeId:saved.scopeId,scopeRevision:saved.revision});if(!active())return;window.onAdaptiveModeActivated?.(r.scope);status.textContent='已啟用自適應出題模式 · '+(r.scope.resolutionStatus==='draft'?'範圍尚待確認，暫不能出題':'回到宗門即可開始修行');}catch(e){message(e);}finally{if(active())setBusy(false);}
 }
 async function undoReport(){
  if(busy||!saved||saved.revision<2)return;setBusy(true);
  try{const r=await api({action:'undo-exclusion',scopeId:saved.scopeId,scopeRevision:saved.revision},'/api/adaptive-learning-engine-beta/study');await restore(r.scope);await refreshList();if(active())status.textContent='已撤銷回報排除，新版本 '+r.scope.revision;}catch(err){if(active())status.textContent=err.message==='study-exclusion-undo-unavailable'?'最近一次變更不是回報排除；可使用撤銷上次修改。':'撤銷未完成，請重新核對範圍。';}finally{if(active())setBusy(false);}
 }
 async function undo(){
  if(busy||!saved||saved.revision<2)return;setBusy(true);
  try{const r=await api({action:'undo',scopeId:saved.scopeId,expectedRevision:saved.revision});await restore(r.scope);await refreshList();if(active())status.textContent='已撤銷至新版本 '+r.scope.revision;}catch(e){message(e);}finally{if(active())setBusy(false);}
 }
 update();
 void (async()=>{try{const r=await api({action:'catalog'});pairs=r.pairs;opts(grade,[...new Set(pairs.map(x=>x.grade))].map(x=>[x,x]),'選擇年級');subjects();if(!previewOnly){await refreshList();if(window.getCurrentUserData?.()?.gameSettings?.sourceMode==='adaptive'){const r=await api({action:'active'});if(active()&&r.scope?.editor)await restore(r.scope);else if(active()&&r.scope?.bundle)disposeExtra.restoreScope?.(r.scope);}}}catch(e){message(e);}})();
 disposeExtra=previewOnly?()=>{}:mountExtraInputs(root,{
  api,active,sharedFooter,cart:cart?.querySelector('[data-beta-bundle-selected]'),onSelectionCount:n=>{bundleCount=n;renderCart();onChange();},getSaved:()=>saved,currentPart:()=>preview&&selected.size?{selection:preview.selection,selectedIds:[...selected],exclusionText:exclusion.value,graphHash:preview.graphHash}:null,
  loadPart:async p=>{
   setBusy(true);try{resetSaved();grade.value=p.selection.grade;subjects();subject.value=p.selection.subject;await loadBooks();if(!active())return;
   book.value=p.selection.bookId;await loadPreview();if(!active()||preview?.selection.bookId!==p.selection.bookId)return;
   if(preview.graphHash!==p.graphHash)throw Error('scope-graph-changed');
   selected=new Set(p.selectedIds.filter(id=>preview.graph.concepts.some(n=>n.id===id)));exclusion.value=p.exclusionText;render();}finally{if(active())setBusy(false);}
  }
 });
 const dispose=()=>{closed=true;++serial;abort.abort();closePractice();disposeExtra();root.replaceChildren();};
 dispose.saveError=()=>bundleCount>0?disposeExtra.saveError?.():status.textContent;
 dispose.canSave=()=>!previewOnly&&!busy&&(bundleCount>0?!!disposeExtra.canSave?.():!!preview&&selected.size>0);
 dispose.saveForGame=async()=>{if(!dispose.canSave())return false;return bundleCount>0?await disposeExtra.saveForGame():await save({activateAfter:true});};
 return dispose;
}
