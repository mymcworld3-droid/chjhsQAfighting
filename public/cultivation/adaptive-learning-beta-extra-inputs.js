import {mountPractice} from './adaptive-learning-beta-practice.js';
// Extra input methods for the existing scope dialog. All data live only in
// this mounted editor until explicit save. No storage or public search.
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
async function photoPNG(file){
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('invalid-image');
 const bitmap=await createImageBitmap(file);
 try{
  if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40000000)throw Error('invalid-image');
  const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height)),canvas=el('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const png=canvas.toDataURL('image/png');
  if(png.length>2800000)throw Error('image-too-large');
  return png;
 }finally{bitmap.close();}
}
export function mountExtraInputs(root,{api,currentPart,getSaved,active,loadPart,cart,sharedFooter=false,onSelectionCount=()=>{}}){
 let parts=[],saved=null,teacher=null,png=null,plan=null,busy=false,alive=true;
 const wrap=el('details');wrap.className='beta-scope-extra';wrap.append(el('summary','圖片、教師與多科範圍'));
 const note=el('p','教材待核對的範圍仍可加入及練習；如有超綱請回報。'),status=el('p');status.setAttribute('aria-live','polite');
 const partList=el('div'),list=el('select');list.setAttribute('aria-label','已儲存多科範圍');
 const raw=el('textarea');raw.rows=3;raw.maxLength=2000;raw.placeholder='新增兩平面向量夾角；排除垂直判定';raw.setAttribute('aria-label','增量修改文字');
 const photo=el('input');photo.type='file';photo.accept='image/png,image/jpeg,image/webp';photo.setAttribute('aria-label','教材範圍照片');
 const image=el('img');image.alt='待上傳照片預覽';image.hidden=true;
 const consent=el('input');consent.type='checkbox';const label=el('label');label.append(consent,document.createTextNode('已裁切姓名、學號等個資，允許私下交由 Gemini 辨識'));
 const classId=el('select'),assignmentId=el('select');
 classId.setAttribute('aria-label','班級');assignmentId.setAttribute('aria-label','教師作業');
 let classroomRows=[],assignmentRows=[],classRole='';
 function options(node,rows,hint){node.replaceChildren(new Option(hint,''));for(const [id,name] of rows)node.add(new Option(name,id));}
 async function loadClasses(){const r=await call('classes');classroomRows=r.classes;options(classId,r.classes.map(c=>[c.classId,c.name]),'選擇班級');options(assignmentId,[],'選擇已發布作業');classRole='';}
 async function loadAssignments(){const r=await call('assignments',{classId:classId.value});classRole=r.role;assignmentRows=r.assignments;options(assignmentId,r.assignments.map(a=>[a.assignmentId,a.title+' · v'+a.version]),'選擇已發布作業');}
 function assignmentRef(){const a=assignmentRows.find(x=>x.assignmentId===assignmentId.value);if(!a||!classId.value)throw Error('請選擇班級與作業');return {classId:classId.value,assignmentId:a.assignmentId,version:a.version};}
 const practiceRoot=el('div');practiceRoot.hidden=true;let disposePractice=null;
 const closePractice=()=>{disposePractice?.();disposePractice=null;practiceRoot.hidden=true;practiceRoot.replaceChildren();};
 const teacherInfo=el('p'),low=el('p'),proposal=el('pre');proposal.className='beta-scope-proposal';proposal.hidden=true;
 const call=(action,fields={})=>api({action,...fields},'/api/adaptive-learning-engine-beta/scope-inputs');
 const tell=t=>{if(alive&&active())status.textContent=t;};
 const action=async fn=>{if(busy||!alive||!active())return false;busy=true;onSelectionCount(parts.reduce((s,p)=>s+p.selectedIds.length,0));for(const b of [...buttons,classId,assignmentId,photo,consent,raw,list])b.disabled=true;try{return await fn();}catch(e){tell(e.message==='gemini-private-image-unverified'||e.message==='gemini-education-unverified'?'Gemini 私人資料辨識授權尚未驗收；可直接手動輸入。':e.message==='beta-storage-not-configured'?'尚未配置安全學習資料儲存，請管理者確認 D1 A 與刪除生命週期。':'操作未完成：'+e.message);return false;}finally{busy=false;if(alive&&active()){for(const b of [...buttons,classId,assignmentId,photo,consent,raw,list])b.disabled=false;apply.disabled=!plan?.applicable;onSelectionCount(parts.reduce((s,p)=>s+p.selectedIds.length,0));}}};
 function render(){
  if(!alive||!active())return;
  plan=null;apply.disabled=true;activateMode.disabled=!saved;startPractice.disabled=!saved||!['confirmed','partial'].includes(saved.resolutionStatus);partList.replaceChildren();
  for(const [i,p] of parts.entries()){
   const row=el('div');row.className='beta-scope-extra-row';row.append(el('span',[p.selection.grade,p.selection.subject,p.selection.bookId,p.selectedIds.length+' 個考點'].join(' · ')),btn('編輯',()=>void action(()=>loadPart(p))),btn('移除',()=>{if(busy)return;parts.splice(i,1);render();}));partList.append(row);
  }
  const count=parts.reduce((s,p)=>s+p.selectedIds.length,0);onSelectionCount(count);
  if(cart){cart.replaceChildren(el('h4','已加入多科範圍'));if(!parts.length)cart.append(el('p','尚未加入其他教材'));for(const [i,p] of parts.entries()){
   const row=el('div');row.className='beta-cart-row';row.append(el('span',[p.selection.grade,p.selection.subject,p.selection.bookId,p.selectedIds.length+' 個考點'].join(' · ')),btn('移除',()=>{if(busy)return;parts.splice(i,1);render();}));cart.append(row);
  }}
  note.textContent='共 '+parts.length+' 本教材／'+count+' 個考點；教材尚未核對的部分仍可練習，請留意可能的範圍差異。';
 }
 function restore(scope){
  if(!scope?.bundle)return;
  closePractice();saved=scope;parts=scope.bundle.parts.map(({unresolvedExclusions,...p})=>p);teacher=scope.bundle.teacher;
  if(teacher){classId.value=teacher.classId;assignmentId.value=teacher.assignmentId;}
  teacherInfo.textContent=teacher?'已綁定教師作業，修改需重新核對。':'未綁定教師作業';
  render();tell('已載入多科範圍 v'+scope.revision);
 }
 const add=btn('加入／更新目前教材',()=>{if(busy)return;const p=currentPart();if(!p){tell('請先在上方選取教材及考點');return;}const i=parts.findIndex(x=>x.selection.bookId===p.selection.bookId);if(i<0){if(parts.length>=8){tell('最多八本教材');return;}parts.push(p);}else parts[i]=p;render();});
 const save=btn('儲存多科範圍',()=>void action(async()=>{const r=await call('save',{scope:{scopeId:saved?.scopeId||null,expectedRevision:saved?.revision||0,parts,teacher}});restore(r.scope);await refresh();tell('已儲存多科範圍 v'+saved.revision+' · '+(saved.resolutionStatus==='confirmed'?'已確認':saved.resolutionStatus==='partial'?'部分確認':'草稿'));}));
 const undo=btn('撤銷多科修改',()=>void action(async()=>{if(!saved||saved.revision<2){tell('尚無上一版本');return;}const r=await call('undo',{scopeId:saved.scopeId,expectedRevision:saved.revision});restore(r.scope);await refresh();}));
 const fresh=btn('新建多科範圍',()=>{if(busy)return;closePractice();saved=null;parts=[];teacher=null;list.value='';teacherInfo.textContent='';render();});
 const preview=btn('預覽增量修改',()=>void action(async()=>{const r=await call('increment',{parts,text:raw.value});plan=r.plan;proposal.hidden=false;proposal.textContent=plan.unresolved.length?'尚未解析：'+plan.unresolved.join('、'):'已解析；請核對後按套用。';tell(plan.applicable?'可套用至尚未儲存的草稿':'有歧義，不會套用');}));
 const apply=btn('確認套用增量',()=>{if(busy||!plan?.applicable)return;parts=plan.parts;render();tell('已套用，尚未儲存');});
 const parse=btn('Gemini 解析範圍文字',()=>void action(async()=>{const r=await call('parse',{text:raw.value});proposal.hidden=false;proposal.textContent=JSON.stringify({targets:r.draft.targets,explicitExcludes:r.draft.explicitExcludes,unresolved:r.draft.unresolved,warnings:r.draft.warnings},null,2);tell('僅解析草稿，請手動選取對應教材及考點');}));
 const recognize=btn('辨識照片',()=>void action(async()=>{if(!png||!consent.checked){tell('請先確認照片及隱私同意');return;}const r=await call('image',{image:png.split(',')[1],consent:true});png=null;image.hidden=true;image.removeAttribute('src');photo.value='';consent.checked=false;raw.value=r.draft.transcript;low.textContent=r.draft.lowConfidence?'含低信心文字，請逐項核對：'+r.draft.lines.filter(x=>x.confidence==='uncertain').map(x=>x.text).join('、'):'仍須核對所有辨識文字；不自動套用。';tell('辨識結果已放入可編輯文字欄');}));
 photo.addEventListener('change',()=>void action(async()=>{png=null;image.hidden=true;image.removeAttribute('src');consent.checked=false;png=await photoPNG(photo.files[0]);if(!alive||!active())return;image.src=png;image.hidden=false;tell('請確認照片無個人資訊再辨識');}));
 const bindTeacher=btn('核對教師指定作業',()=>void action(async()=>{if(saved?.bundle?.teacher){tell('已儲存的教師綁定不可任意更換');return;}const ref=assignmentRef();const r=await call('teacher',{assignment:ref});teacher=ref;teacherInfo.textContent=r.teacher.parts?'教師已明確指定 '+r.teacher.parts.reduce((n,p)=>n+p.selectedIds.length,0)+' 個考點；可套用其範圍。':'作業原有分類：'+(r.teacher.points.join('、')||'未標註考點')+'（未必可對應細部考點）';if(r.teacher.parts){parts=structuredClone(r.teacher.parts);render();}tell('儲存時會重新檢查班級成員及教師範圍，不允許擴張');}));
 const wrong=btn('查看目前範圍錯題考點',()=>void action(async()=>{const s=getSaved();if(!s){tell('請先儲存單科範圍');return;}const r=await call('wrong',{scopeId:s.scopeId,expectedRevision:s.revision});if(!r.conceptIds.length){tell('目前沒有符合已確認範圍的錯題紀錄');return;}tell('已找到 '+r.conceptIds.length+' 個錯題考點，請在目前教材確認。');await loadPart({...s.editor,selectedIds:r.conceptIds});}));
 const designate=btn('教師：指定目前組合給此作業',()=>void action(async()=>{if(classRole!=='teacher'){tell('僅班級授權教師可以指定範圍');return;}const r=await call('designate',{assignment:assignmentRef(),parts});tell('已指定 '+r.assignment.partCount+' 本教材；新作業版本 '+r.assignment.version);await loadAssignments();}));
 classId.addEventListener('change',()=>void action(async()=>{if(classId.value)await loadAssignments();else{options(assignmentId,[],'選擇已發布作業');assignmentRows=[];classRole='';}}));
 const refreshBtn=btn('重新載入多科清單',()=>void action(refresh));
 const activateMode=btn('啟用多科為遊戲出題模式',()=>void action(async()=>{if(!saved)return;const r=await api({action:'activate',scopeId:saved.scopeId,scopeRevision:saved.revision});if(!alive||!active())return;window.onAdaptiveModeActivated?.(r.scope);tell('已啟用多科自適應出題模式。');}));
 const startPractice=btn('開始多科自適應練習',()=>{if(busy||!saved||!['confirmed','partial'].includes(saved.resolutionStatus))return;closePractice();const scope=saved;practiceRoot.hidden=false;disposePractice=mountPractice(practiceRoot,{api,scope,active:()=>alive&&active()&&saved?.scopeId===scope.scopeId&&saved?.revision===scope.revision,onClose:closePractice,onScopeChanged:value=>{restore(value);void refresh().catch(()=>{});}});});
 const buttons=[add,save,undo,fresh,preview,apply,parse,recognize,bindTeacher,designate,wrong,refreshBtn];
 async function refresh(){const r=await api({action:'list'});list.replaceChildren(new Option('重用多科範圍',''));for(const s of r.scopes.filter(s=>s.bundle)){const op=new Option(s.rawInput+' · v'+s.revision,s.scopeId);op.scope=s;list.add(op);}if(saved)list.value=saved.scopeId;}
 list.addEventListener('change',()=>{if(!busy&&list.selectedOptions[0]?.scope)restore(list.selectedOptions[0].scope);});
 wrap.append(note,list,refreshBtn,partList,add,fresh,save,undo,activateMode,startPractice,practiceRoot,el('p','教師指定作業（僅現行班級成員及已發布作業）'),classId,assignmentId,bindTeacher,designate,teacherInfo,el('p','照片辨識（不保存、不公開搜尋）'),photo,image,label,recognize,low,raw,parse,preview,apply,proposal,wrong,status);
 wrap.addEventListener('toggle',()=>{if(wrap.open)void action(async()=>{try{await refresh();}catch(e){tell(e.message==='beta-storage-not-configured'?'尚未配置安全學習資料儲存。':'無法載入已儲存範圍。');}await loadClasses();});});
 root.append(wrap);render();
 if(sharedFooter){save.hidden=true;activateMode.hidden=true;}
 const dispose=()=>{alive=false;closePractice();png=null;image.removeAttribute('src');};dispose.restoreScope=restore;
 dispose.saveError=()=>status.textContent;
 dispose.canSave=()=>alive&&active()&&!busy&&parts.length>0;
 dispose.saveForGame=()=>action(async()=>{const current=currentPart(),next=structuredClone(parts);if(current){const i=next.findIndex(p=>p.selection.bookId===current.selection.bookId);if(i>=0)next[i]=current;else{if(next.length>=8){tell('最多八本教材');return false;}next.push(current);}}
  const r=await call('save',{scope:{scopeId:saved?.scopeId||null,expectedRevision:saved?.revision||0,parts:next,teacher}});restore(r.scope);
  if(!['confirmed','partial'].includes(saved.resolutionStatus)){tell('範圍已儲存，但尚未確認可出題的考點。');return false;}
  const activated=await api({action:'activate',scopeId:saved.scopeId,scopeRevision:saved.revision});window.onAdaptiveModeActivated?.(activated.scope);return true;});return dispose;
}
