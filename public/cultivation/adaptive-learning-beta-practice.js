// Beta-only UI: server owns presentation, grading, timing and attempt identity.
import {recordQualityAnswer} from './learning-quality-survey.mjs';
const URL='/api/adaptive-learning-engine-beta/study';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const rich=(tag,text)=>{
 const node=el(tag,text);
 if(window.quizMathSet)void window.quizMathSet(node,text);
 else node.style.whiteSpace='pre-wrap';
 return node;
};
const button=(label,fn)=>{const b=el('button',label);b.type='button';b.addEventListener('click',fn);return b;};
export function mountPractice(root,{api,active,scope,onClose,onScopeChanged,conceptNames={},onConfirmedReward,onReceiptEnd,onPracticeAnswer,onPracticeQuestion,closeLabel='返回範圍'}){
 let disposed=false,busy=false,current=null,last=null,submission=null,controls=[];
 const alive=()=>!disposed&&active();
 const call=(action,extra={})=>api({action,scopeId:scope.scopeId,scopeRevision:scope.revision,...extra},URL);
 const status=el('p'),body=el('div'),history=el('div'),actions=el('div'),progress=el('details'),progressBody=el('div'),hintText=el('p');
 progress.append(el('summary','學習進度'),progressBody);hintText.setAttribute('role','status');
 const pct=v=>Math.round(v*100)+'%';
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');actions.className='beta-scope-controls';
 const title=el('strong','自適應練習 · 範圍 v'+scope.revision);
 const textbookWarning=el('p');textbookWarning.className='beta-textbook-warning';textbookWarning.setAttribute('role','status');textbookWarning.hidden=true;
 const next=button('領取題目',()=>void load()),submit=button('提交答案',()=>void finish('answer')),skip=button('跳題',()=>void finish('skip')),back=button(closeLabel,onClose);
 next.dataset.freeGuideNext='';submit.dataset.freeGuideSubmit='';back.dataset.freeGuideEnd='';body.dataset.freeGuideQuestion='';
 const hint=button('提示',()=>void revealHint());
 const reportPanel=el('details'),issue=el('select'),description=el('textarea'),reportStatus=el('p'),reportRows=el('div'),exclusionPanel=el('div');
 reportPanel.append(el('summary','題目回報'));issue.setAttribute('aria-label','回報類型');description.setAttribute('aria-label','回報說明');description.maxLength=1200;description.placeholder='請具體描述問題';
 for(const [key,label] of [['answer','本題有誤'],['scope','本題超過學習範圍'],['wording','題意不清'],['render','公式或圖表異常'],['too-easy','太簡單'],['too-hard','太難'],['duplicate','題目重複']])issue.add(new Option(label,key));
 const reportButton=button('送出回報',()=>void sendReport());reportStatus.setAttribute('role','status');
 reportPanel.append(issue,description,reportButton,reportStatus,exclusionPanel,reportRows);
 actions.append(next,submit,hint,skip,back);root.replaceChildren(title,textbookWarning,status,body,hintText,actions,reportPanel,progress,history);
 void (async()=>{const parts=scope.bundle?.parts??(scope.editor?[scope.editor]:[]);try{const previews=await Promise.all(parts.map(p=>api({action:'preview',selection:p.selection},'/api/adaptive-learning-engine-beta/scope-editor')));if(!alive())return;const count=previews.reduce((sum,p,i)=>sum+p.graph.concepts.filter(n=>parts[i].selectedIds.includes(n.id)&&n.status==='catalog-practice').length,0);if(count){textbookWarning.textContent='⚠ 本範圍含 '+count+' 個教材待核對考點。仍可作答，但可能與實際教材範圍有差異；可使用「本題超過學習範圍」回報。';textbookWarning.hidden=false;}}catch{if(alive()){textbookWarning.textContent='⚠ 暫無法確認教材核對狀態；請留意題目是否符合學習範圍。';textbookWarning.hidden=false;}}})();
 async function reportAction(fn){if(!alive()||busy)return;busy=true;sync();try{await fn();}catch(e){if(alive())reportStatus.textContent=e.message==='study-correction-pending'?'正在分批更正學習紀錄，請重試。':'操作未完成：'+e.message;}finally{busy=false;if(alive())sync();}}
 function showReport(r){
  if(!alive())return;
  const labels={pending:'待獨立審核／回饋已記錄',confirmed:'已確認',rejected:'未確認',withdrawn:'已撤回'};
  reportStatus.textContent=labels[r.report.status]+(r.compensation?' · '+r.compensation.reason:'');
  if(r.report.status==='confirmed'&&['answer','wording','render'].includes(r.report.issueType)&&current?.questionId===r.report.questionId&&current?.questionRevision===r.report.questionRevision){current=null;submission=null;controls=[];body.replaceChildren(el('p','此題已確認有誤，不計入學習紀錄。'));hintText.textContent='';next.textContent='下一題';}
  exclusionPanel.replaceChildren();
  if(r.report.issueType==='scope'&&r.report.status==='pending'){
   const concept=el('select'),phrase=el('input');concept.setAttribute('aria-label','精確排除觀念');phrase.setAttribute('aria-label','排除內容');phrase.placeholder='完整觀念名稱或已知邊界，例如三維向量';
   for(const id of (r.conceptIds??[]).filter(id=>scope.confirmedConceptIds.includes(id)))concept.add(new Option(conceptNames[id]??id,id));
   exclusionPanel.append(el('p','只修改你的範圍。請選定觀念及精確排除內容；未能核對時不會修改。'),concept,phrase,button('確認排除',()=>void reportAction(async()=>{const v=await call('exclude',{reportId:r.report.id,conceptId:concept.value,phrase:phrase.value});if(alive())onScopeChanged?.(v.scope);})));
  }
 }
 async function sendReport(){const q=current??last;if(!q)return;await reportAction(async()=>{const r=await call('report',{presentationId:q.presentationId,issueType:issue.value,description:description.value});showReport(r);void list();});}
 function renderReports(rows=[]){reportRows.replaceChildren();for(const r of rows){const row=el('p');row.append(el('span',r.issueType+' · '+r.status+' '),button('查看回報',()=>void reportAction(async()=>{showReport(await call('report-status',{reportId:r.id}));void list();})));reportRows.append(row);}}

 function sync(){
  if(onPracticeAnswer)back.disabled=busy;
  reportButton.disabled=busy||!(current??last);next.disabled=busy||Boolean(current);submit.disabled=busy||!current||!submission?.();skip.disabled=busy||!current;hint.disabled=busy||!current;controls.forEach(c=>c.disabled=busy);
 }
 async function list(){
  try{const r=await call('history');if(!alive())return;
   const labels={correct:'答對',incorrect:'答錯',skipped:'跳題',invalid:'無效'};
   history.replaceChildren(el('strong','學習足跡（最近 50 筆）'));
   const ul=el('ul');for(const a of r.attempts)ul.append(el('li',labels[a.result]+' · '+new Date(a.createdAt).toLocaleString('zh-TW')+' · '+Math.round(a.durationMs/1000)+' 秒 · 難度 '+a.difficulty+' · '+a.conceptIds.join('、')));history.append(ul);
   if(!r.attempts.length)history.append(el('p','尚無答題紀錄。'));
   renderProgress(r.progress);renderReports(r.reports);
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
  current=q;last=q;controls=[];hintText.textContent='';body.replaceChildren(rich('div',q.stem));
  if(q.type==='numeric'){
   const n=el('input');n.type='number';n.step='any';n.placeholder='輸入數值';n.setAttribute('aria-label','數值答案');
   const unit=el('input');unit.placeholder='單位（若題目需要）';unit.maxLength=80;unit.setAttribute('aria-label','單位');
   body.append(n,unit);controls=[n,unit];submission=()=>n.value!==''&&Number.isFinite(n.valueAsNumber)?{value:n.valueAsNumber,unit:unit.value.trim()}:null;
  }else{
   const fs=el('fieldset');fs.append(el('legend',q.type==='single'?'單選題':'多選題'));
   q.options.forEach((v,i)=>{const label=el('label');label.className='beta-scope-check';const input=el('input');input.type=q.type==='single'?'radio':'checkbox';input.name='beta-study-answer';input.value=String(i);label.append(input,rich('span',String.fromCharCode(65+i)+'. '+v));fs.append(label);controls.push(input);});body.append(fs);
   submission=()=>{const indices=controls.filter(x=>x.checked).map(x=>Number(x.value));return indices.length?{indices}:null;};
  }
  controls.forEach(x=>x.addEventListener('input',sync));status.textContent='作答中；答案由伺服器批改。';sync();
  void call('prefetch').catch(()=>{});
 }
 async function load(){
  if(!alive()||busy||current)return;onReceiptEnd?.(body);busy=true;sync();status.textContent='正在準備題目…';
  try{const r=await call('next');if(!alive())return;
   if(r.status==='presented'&&r.question){show(r.question);onPracticeQuestion?.();}else{const reason={'awaiting-governance':'題目已完成程式驗證，仍等待獨立治理核准。','busy-or-budget':'出題配額或並行容量暫時不足。','supply-insufficient':'目前沒有符合範圍及品質要求的題目。','candidate-rejected':'候選題未通過品質驗證，未派發。','retry-later':'題目驗證暫未完成，請稍後重試。'}[r.preparationStatus]||'符合品質要求的題目準備中或供應不足，請稍後重試。';const config={'trusted-registry-not-configured':'尚未配置獨立來源及題目核准儲存庫。','model-configuration-missing':'既有 Gemini 出題服務尚未就緒。'}[r.configurationNotice];status.textContent=[reason,config].filter(Boolean).join(' ');}
  }catch(e){if(alive())status.textContent=e.message==='beta-storage-not-configured'?'既有 D1 A 或帳號驗證服務尚未就緒。':e.message==='study-correction-pending'?'正在分批更正學習紀錄，請再次領題。':'領題失敗，請重新載入範圍或重試。';}finally{busy=false;if(alive())sync();}
 }
 async function finish(action){
  if(!alive()||busy||!current)return;const value=submission?.();if(action==='answer'&&!value)return;
  busy=true;sync();
  try{
   const q=current,r=await call(action,{presentationId:q.presentationId,...(action==='answer'?{submission:value}:{})});
   if(!alive())return;
   current=null;controls=[];submission=null;hintText.textContent='';body.replaceChildren(rich('div',q.stem));
   const label=r.result==='correct'?'答對！':r.result==='incorrect'?'答錯':r.result==='invalid'?'此題已撤回，不計入有效作答':'已跳題';
   status.textContent=label+' · '+Math.round(r.durationMs/1000)+' 秒'+(r.reward?' · 修為 +'+r.reward.cultivation+' · 靈石 +'+r.reward.gold:'');
   if(r.reward)window.refreshAdaptiveRewardStats?.();
   if(r.answer){
    const answer=q.type==='numeric'?String(r.answer.value)+' '+r.answer.unit:r.answer.indices.map(i=>String.fromCharCode(65+i)+'. '+q.options[i]).join('、');
    body.append(rich('strong','正確答案：'+answer),rich('div',r.solution));
   }
   if(action==='answer'&&['correct','incorrect'].includes(r.result)&&r.presentationId===q.presentationId)onPracticeAnswer?.(r.result==='correct',Number(r.reward?.cultivation)||0,q.presentationId);
   if(action==='answer'&&r.result==='correct'&&r.reward&&r.presentationId===q.presentationId)onConfirmedReward?.(body,q.presentationId);
   next.textContent='下一題';void list();
   if(action==='answer'&&['correct','incorrect'].includes(r.result))recordQualityAnswer('adaptive',q.presentationId);
  }catch(e){if(alive())status.textContent=e.message==='study-idempotency-conflict'?'此題已在另一裝置處理，請重新開啟練習。':'提交未確認，請用同一答案重試。';}
  finally{busy=false;if(alive())sync();}
 }
 sync();void list();void load();
 return ()=>{disposed=true;onReceiptEnd?.(body);root.replaceChildren();};
}
