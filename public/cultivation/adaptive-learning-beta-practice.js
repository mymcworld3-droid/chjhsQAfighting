// Beta-only UI: server owns presentation, grading, timing and attempt identity.
const URL='/api/adaptive-learning-engine-beta/study';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(label,fn)=>{const b=el('button',label);b.type='button';b.addEventListener('click',fn);return b;};
export function mountPractice(root,{api,active,scope,onClose,conceptNames={}}){
 let disposed=false,busy=false,current=null,submission=null,controls=[];
 const alive=()=>!disposed&&active();
 const call=(action,extra={})=>api({action,scopeId:scope.scopeId,scopeRevision:scope.revision,...extra},URL);
 const status=el('p'),body=el('div'),history=el('div'),actions=el('div'),progress=el('details'),progressBody=el('div'),hintText=el('p');
 progress.append(el('summary','學習進度'),progressBody);hintText.setAttribute('role','status');
 const pct=v=>Math.round(v*100)+'%';
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');actions.className='beta-scope-controls';
 const title=el('strong','自適應練習 · 範圍 v'+scope.revision);
 const next=button('領取題目',()=>void load()),submit=button('提交答案',()=>void finish('answer')),skip=button('跳題',()=>void finish('skip')),back=button('返回範圍',onClose);
 const hint=button('提示',()=>void revealHint());
 actions.append(next,submit,hint,skip,back);root.replaceChildren(title,status,body,hintText,actions,progress,history);
 function sync(){
  next.disabled=busy||Boolean(current);submit.disabled=busy||!current||!submission?.();skip.disabled=busy||!current;hint.disabled=busy||!current;controls.forEach(c=>c.disabled=busy);
 }
 async function list(){
  try{const r=await call('history');if(!alive())return;
   const labels={correct:'答對',incorrect:'答錯',skipped:'跳題',invalid:'無效'};
   history.replaceChildren(el('strong','學習足跡（最近 50 筆）'));
   const ul=el('ul');for(const a of r.attempts)ul.append(el('li',labels[a.result]+' · '+new Date(a.createdAt).toLocaleString('zh-TW')+' · '+Math.round(a.durationMs/1000)+' 秒 · 難度 '+a.difficulty+' · '+a.conceptIds.join('、')));history.append(ul);
   if(!r.attempts.length)history.append(el('p','尚無答題紀錄。'));
   renderProgress(r.progress);
  }catch{if(alive())history.replaceChildren(el('p','暫時無法讀取學習足跡。'));}
 }
 function renderProgress(p){
  if(!p||p.scopeId!==scope.scopeId||p.scopeRevision!==scope.revision)return;
  progressBody.replaceChildren(el('p','已練習 '+p.practiced+'/'+p.total+' 個觀念（'+pct(p.coverage)+'） · 已展示 '+p.exposed+' · 掌握 '+p.mastered+' · 弱點 '+p.weakCount+' · 待複習 '+p.dueCount));
  const list=el('ul');for(const c of p.concepts){const item=el('li');item.append(el('strong',conceptNames[c.conceptId]??c.conceptId),el('p',(c.effectiveSamples===0?'尚無有效估計':'掌握度 '+pct(c.mastery)+' · 信心 '+pct(c.confidence))+' · 有效權重 '+c.effectiveSamples.toFixed(2)+' · 樣本 '+c.samples+' · 難度 '+c.recommendedDifficulty+(c.weak?' · 待加強':'')+(c.variantDue?' · 錯題變式待練':'')+(c.reviewDue?' · 複習到期':c.dueAt?' · 下次 '+new Date(c.dueAt).toLocaleDateString('zh-TW'):'' )+(c.legacySamples?' · 舊紀錄 '+c.legacySamples+' 筆未納入估計':'')));list.append(item);}progressBody.append(list,el('small','掌握度為平滑估計，信心反映有效樣本量；不等於考試成績。'));
 }
 async function revealHint(){
  if(!alive()||busy||!current)return;busy=true;sync();try{const r=await call('hint',{presentationId:current.presentationId});if(alive())hintText.textContent=r.hint+'（使用提示後將降低本題掌握度更新權重）';}catch{if(alive())hintText.textContent='提示暫時無法提供。';}finally{busy=false;if(alive())sync();}
 }
 function show(q){
  current=q;controls=[];hintText.textContent='';body.replaceChildren(el('p',q.stem));body.style.whiteSpace='pre-wrap';
  if(q.type==='numeric'){
   const n=el('input');n.type='number';n.step='any';n.placeholder='輸入數值';n.setAttribute('aria-label','數值答案');
   const unit=el('input');unit.placeholder='單位（若題目需要）';unit.maxLength=80;unit.setAttribute('aria-label','單位');
   body.append(n,unit);controls=[n,unit];submission=()=>n.value!==''&&Number.isFinite(n.valueAsNumber)?{value:n.valueAsNumber,unit:unit.value.trim()}:null;
  }else{
   const fs=el('fieldset');fs.append(el('legend',q.type==='single'?'單選題':'多選題'));
   q.options.forEach((v,i)=>{const label=el('label');label.className='beta-scope-check';const input=el('input');input.type=q.type==='single'?'radio':'checkbox';input.name='beta-study-answer';input.value=String(i);label.append(input,el('span',String.fromCharCode(65+i)+'. '+v));fs.append(label);controls.push(input);});body.append(fs);
   submission=()=>{const indices=controls.filter(x=>x.checked).map(x=>Number(x.value));return indices.length?{indices}:null;};
  }
  controls.forEach(x=>x.addEventListener('input',sync));status.textContent='作答中；答案由伺服器批改。';sync();
  void call('prefetch').catch(()=>{});
 }
 async function load(){
  if(!alive()||busy||current)return;busy=true;sync();status.textContent='正在準備題目…';
  try{const r=await call('next');if(!alive())return;
   if(r.status==='presented'&&r.question)show(r.question);else status.textContent='已核准的題目準備中或供應不足，請稍後重試。';
  }catch{if(alive())status.textContent='領題失敗，請重新載入範圍或重試。';}finally{busy=false;if(alive())sync();}
 }
 async function finish(action){
  if(!alive()||busy||!current)return;const value=submission?.();if(action==='answer'&&!value)return;
  busy=true;sync();
  try{
   const q=current,r=await call(action,{presentationId:q.presentationId,...(action==='answer'?{submission:value}:{})});
   if(!alive())return;
   current=null;controls=[];submission=null;hintText.textContent='';body.replaceChildren(el('p',q.stem));
   const label=r.result==='correct'?'答對！':r.result==='incorrect'?'答錯':r.result==='invalid'?'此題已撤回，不計入有效作答':'已跳題';
   status.textContent=label+' · '+Math.round(r.durationMs/1000)+' 秒';
   if(r.answer){
    const answer=q.type==='numeric'?String(r.answer.value)+' '+r.answer.unit:r.answer.indices.map(i=>String.fromCharCode(65+i)+'. '+q.options[i]).join('、');
    body.append(el('strong','正確答案：'+answer),el('p',r.solution));
   }
   next.textContent='下一題';void list();
  }catch(e){if(alive())status.textContent=e.message==='study-idempotency-conflict'?'此題已在另一裝置處理，請重新開啟練習。':'提交未確認，請用同一答案重試。';}
  finally{busy=false;if(alive())sync();}
 }
 sync();void list();void load();
 return ()=>{disposed=true;root.replaceChildren();};
}
