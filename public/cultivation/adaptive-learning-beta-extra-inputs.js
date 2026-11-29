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
export function mountExtraInputs(root,{api,currentPart,getSaved,active,loadPart}){
 let parts=[],saved=null,teacher=null,png=null,plan=null,busy=false,alive=true;
 const wrap=el('details');wrap.className='beta-scope-extra';wrap.append(el('summary','圖片、教師與多科範圍'));
 const note=el('p','組合範圍仍為草稿，須核對來源後才能供題。'),status=el('p');status.setAttribute('aria-live','polite');
 const partList=el('div'),list=el('select');list.setAttribute('aria-label','已儲存多科範圍');
 const raw=el('textarea');raw.rows=3;raw.maxLength=2000;raw.placeholder='新增兩平面向量夾角；排除垂直判定';raw.setAttribute('aria-label','增量修改文字');
 const photo=el('input');photo.type='file';photo.accept='image/png,image/jpeg,image/webp';photo.setAttribute('aria-label','教材範圍照片');
 const image=el('img');image.alt='待上傳照片預覽';image.hidden=true;
 const consent=el('input');consent.type='checkbox';const label=el('label');label.append(consent,document.createTextNode('已裁切姓名、學號等個資，允許私下交由 Gemini 辨識'));
 const classId=el('input'),assignmentId=el('input'),version=el('input');
 classId.placeholder='班級代碼';assignmentId.placeholder='作業代碼';version.placeholder='作業版本';version.type='number';version.min='1';
 classId.setAttribute('aria-label','班級代碼');assignmentId.setAttribute('aria-label','作業代碼');version.setAttribute('aria-label','作業版本');
 const teacherInfo=el('p'),low=el('p'),proposal=el('pre');proposal.className='beta-scope-proposal';proposal.hidden=true;
 const call=(action,fields={})=>api({action,...fields},'/api/adaptive-learning-engine-beta/scope-inputs');
 const tell=t=>{if(alive&&active())status.textContent=t;};
 const action=async fn=>{if(busy||!alive||!active())return;busy=true;for(const b of buttons)b.disabled=true;try{await fn();}catch(e){tell(e.message==='gemini-private-image-unverified'||e.message==='gemini-education-unverified'?'Gemini 私人資料辨識授權尚未驗收；可直接手動輸入。':'操作未完成：'+e.message);}finally{busy=false;if(alive&&active())for(const b of buttons)b.disabled=false;}};
 function render(){
  if(!alive||!active())return;
  plan=null;apply.disabled=true;partList.replaceChildren();
  for(const [i,p] of parts.entries()){
   const row=el('div');row.className='beta-scope-extra-row';row.append(el('span',[p.selection.grade,p.selection.subject,p.selection.bookId,p.selectedIds.length+' 個考點'].join(' · ')),btn('編輯',()=>void action(()=>loadPart(p))),btn('移除',()=>{if(busy)return;parts.splice(i,1);render();}));partList.append(row);
  }
  note.textContent='共 '+parts.length+' 本教材／'+parts.reduce((s,p)=>s+p.selectedIds.length,0)+' 個考點；組合仍為草稿。';
 }
 function restore(scope){
  if(!scope?.bundle)return;
  saved=scope;parts=scope.bundle.parts.map(({unresolvedExclusions,...p})=>p);teacher=scope.bundle.teacher;
  if(teacher){classId.value=teacher.classId;assignmentId.value=teacher.assignmentId;version.value=teacher.version;}
  teacherInfo.textContent=teacher?'已綁定教師作業，修改需重新核對。':'未綁定教師作業';
  render();tell('已載入多科範圍 v'+scope.revision);
 }
 const add=btn('加入／更新目前教材',()=>{if(busy)return;const p=currentPart();if(!p){tell('請先在上方選取教材及考點');return;}const i=parts.findIndex(x=>x.selection.bookId===p.selection.bookId);if(i<0){if(parts.length>=8){tell('最多八本教材');return;}parts.push(p);}else parts[i]=p;render();});
 const save=btn('儲存多科範圍',()=>void action(async()=>{const r=await call('save',{scope:{scopeId:saved?.scopeId||null,expectedRevision:saved?.revision||0,parts,teacher}});restore(r.scope);await refresh();tell('已儲存多科草稿 v'+saved.revision);}));
 const undo=btn('撤銷多科修改',()=>void action(async()=>{if(!saved||saved.revision<2){tell('尚無上一版本');return;}const r=await call('undo',{scopeId:saved.scopeId,expectedRevision:saved.revision});restore(r.scope);await refresh();}));
 const fresh=btn('新建多科範圍',()=>{if(busy)return;saved=null;parts=[];teacher=null;list.value='';teacherInfo.textContent='';render();});
 const preview=btn('預覽增量修改',()=>void action(async()=>{const r=await call('increment',{parts,text:raw.value});plan=r.plan;proposal.hidden=false;proposal.textContent=plan.unresolved.length?'尚未解析：'+plan.unresolved.join('、'):'已解析；請核對後按套用。';tell(plan.applicable?'可套用至尚未儲存的草稿':'有歧義，不會套用');}));
 const apply=btn('確認套用增量',()=>{if(busy||!plan?.applicable)return;parts=plan.parts;render();tell('已套用，尚未儲存');});
 const parse=btn('Gemini 解析範圍文字',()=>void action(async()=>{const r=await call('parse',{text:raw.value});proposal.hidden=false;proposal.textContent=JSON.stringify({targets:r.draft.targets,explicitExcludes:r.draft.explicitExcludes,unresolved:r.draft.unresolved,warnings:r.draft.warnings},null,2);tell('僅解析草稿，請手動選取對應教材及考點');}));
 const recognize=btn('辨識照片',()=>void action(async()=>{if(!png||!consent.checked){tell('請先確認照片及隱私同意');return;}const r=await call('image',{image:png.split(',')[1],consent:true});png=null;image.hidden=true;image.removeAttribute('src');photo.value='';consent.checked=false;raw.value=r.draft.transcript;low.textContent=r.draft.lowConfidence?'含低信心文字，請逐項核對：'+r.draft.lines.filter(x=>x.confidence==='uncertain').map(x=>x.text).join('、'):'仍須核對所有辨識文字；不自動套用。';tell('辨識結果已放入可編輯文字欄');}));
 photo.addEventListener('change',()=>void action(async()=>{png=null;image.hidden=true;image.removeAttribute('src');consent.checked=false;png=await photoPNG(photo.files[0]);if(!alive||!active())return;image.src=png;image.hidden=false;tell('請確認照片無個人資訊再辨識');}));
 const bindTeacher=btn('核對教師指定作業',()=>void action(async()=>{if(saved?.bundle?.teacher){tell('已儲存的教師綁定不可任意更換');return;}const ref={classId:classId.value.trim(),assignmentId:assignmentId.value.trim(),version:Number(version.value)};const r=await call('teacher',{assignment:ref});teacher=ref;teacherInfo.textContent='教師指定考點：'+(r.teacher.points.join('、')||'未標註考點');tell('儲存時會重新檢查班級成員及教師範圍，不允許擴張');}));
 const wrong=btn('查看目前範圍錯題考點',()=>void action(async()=>{const s=getSaved();if(!s){tell('請先儲存單科範圍');return;}const r=await call('wrong',{scopeId:s.scopeId,expectedRevision:s.revision});if(!r.conceptIds.length){tell('目前沒有符合已確認範圍的錯題紀錄');return;}tell('已找到 '+r.conceptIds.length+' 個錯題考點，請在目前教材確認。');await loadPart({...s.editor,selectedIds:r.conceptIds});}));
 const refreshBtn=btn('重新載入多科清單',()=>void action(refresh));
 const buttons=[add,save,undo,fresh,preview,apply,parse,recognize,bindTeacher,wrong,refreshBtn];
 async function refresh(){const r=await api({action:'list'});list.replaceChildren(new Option('重用多科範圍',''));for(const s of r.scopes.filter(s=>s.bundle)){const op=new Option(s.rawInput+' · v'+s.revision,s.scopeId);op.scope=s;list.add(op);}if(saved)list.value=saved.scopeId;}
 list.addEventListener('change',()=>{if(!busy&&list.selectedOptions[0]?.scope)restore(list.selectedOptions[0].scope);});
 wrap.append(note,list,refreshBtn,partList,add,fresh,save,undo,el('p','教師指定作業（僅現行班級成員及已發布作業）'),classId,assignmentId,version,bindTeacher,teacherInfo,el('p','照片辨識（不保存、不公開搜尋）'),photo,image,label,recognize,low,raw,parse,preview,apply,proposal,wrong,status);
 wrap.addEventListener('toggle',()=>{if(wrap.open)void action(refresh);});
 root.append(wrap);render();
 return ()=>{alive=false;png=null;image.removeAttribute('src');};
}
