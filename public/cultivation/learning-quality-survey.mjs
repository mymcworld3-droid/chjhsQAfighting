// Voluntary per-device, per-account feedback. Never count skips, invalid answers,
// or rewards. Only the fixed five survey ratings leave the browser.
import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
export const FIRST=10, INTERVAL=30;
export const SURVEYS=Object.freeze({
 adaptive:Object.freeze({title:'自適應練習品質調查',category:'自適應品質調查',questions:['題目與正確答案的可靠程度','是否符合你的學習範圍','難度是否適合目前程度','答案解析是否清楚','弱點練習與複習安排是否有幫助']}),
 focused:Object.freeze({title:'專注練習品質調查',category:'專注品質調查',questions:['題目與正確答案的可靠程度','是否符合指定考點','難度是否適合目前程度','答案解析是否清楚','題型是否多樣且不過度重複']})
});
export function cleanState(value){
 return {count:Number.isSafeInteger(value?.count)&&value.count>=0?value.count:0,
 next:Number.isSafeInteger(value?.next)&&value.next>=FIRST?value.next:FIRST,
 recent:Array.isArray(value?.recent)?value.recent.filter(x=>typeof x==='string'&&x.length<=200).slice(-128):[],
 pending:typeof value?.pending==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(value.pending)?value.pending:null};
}
export function advanceSurvey(value,receipt){
 const s=cleanState(value);
 if(typeof receipt!=='string'||!receipt||receipt.length>200||s.recent.includes(receipt))return s;
 return {...s,count:Math.min(Number.MAX_SAFE_INTEGER,s.count+1),recent:[...s.recent,receipt].slice(-128)};
}
export function surveyDue(value){const s=cleanState(value);return s.count>=s.next;}
export function finishSurvey(value){const s=cleanState(value);return {...s,next:Math.min(Number.MAX_SAFE_INTEGER,s.count+INTERVAL),pending:null};}
const memory=new Map();
const uid=()=>getMainUser()?.uid||'';
const key=(owner,mode)=>'qingyun-quality-v1:'+encodeURIComponent(owner)+':'+mode;
function read(owner,mode){const k=key(owner,mode);try{const raw=localStorage.getItem(k);if(raw)return cleanState(JSON.parse(raw));}catch{}return cleanState(memory.get(k));}
function write(owner,mode,state){const k=key(owner,mode);memory.set(k,state);try{localStorage.setItem(k,JSON.stringify(state));}catch{}}
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
let showing=null;
function style(){
 if(document.getElementById('learning-quality-style'))return;
 const n=el('style');n.id='learning-quality-style';n.textContent='#learning-quality-dialog{width:min(460px,calc(100vw - 24px));max-height:88dvh;overflow:auto;box-sizing:border-box;padding:18px;border:1px solid #927b4b;border-radius:14px;background:#141b21;color:#f0e4ce;font:inherit}#learning-quality-dialog::backdrop{background:#071011bb}#learning-quality-dialog h3{font-size:18px;margin:0 0 8px}#learning-quality-dialog p,#learning-quality-dialog legend{font-size:13px;line-height:1.6}#learning-quality-dialog fieldset{border:0;padding:8px 0;margin:0}#learning-quality-dialog fieldset>div{display:flex;gap:5px;justify-content:space-between}#learning-quality-dialog label{flex:1;display:flex;align-items:center;justify-content:center;gap:4px;min-height:42px;border:1px solid #776746;border-radius:8px;cursor:pointer}#learning-quality-dialog label:has(input:checked){background:#51452e;color:#fff1c7}#learning-quality-dialog input{accent-color:#cbb07b}#learning-quality-dialog .quality-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}#learning-quality-dialog button{min-height:44px;flex:1;padding:8px;border:1px solid #927b4b;background:#302c23;color:inherit;border-radius:8px;font:inherit}#learning-quality-dialog button:disabled{opacity:.6}';document.head.append(n);
}
function show(owner,mode){
 if(showing||owner!==uid()||!surveyDue(read(owner,mode)))return;
 const cfg=SURVEYS[mode],s=read(owner,mode);
 const requestId=s.pending||globalThis.crypto?.randomUUID?.();
 if(!requestId)return;
 write(owner,mode,{...s,pending:requestId});
 style();
 const dialog=el('dialog');dialog.id='learning-quality-dialog';dialog.setAttribute('aria-labelledby','learning-quality-title');
 const title=el('h3',cfg.title);title.id='learning-quality-title';
 const info=el('p','請依最近練習體驗評分：1 分很不滿意，5 分非常滿意。選填調查、不影響獎勵或學習進度。評分會交給遊戲管理員（可辨識玩家帳號），不附題目、答案或學習紀錄。');
 const form=el('form'),groups=[],status=el('p');status.setAttribute('role','status');
 for(const [i,question] of cfg.questions.entries()){
  const field=el('fieldset'),legend=el('legend',question),row=el('div');field.append(legend,row);
  const inputs=[];for(let rating=1;rating<=5;rating++){const label=el('label'),input=el('input');input.type='radio';input.name='quality-'+i;input.value=String(rating);input.required=true;input.setAttribute('aria-label',question+' '+rating+' 分');label.append(input,el('span',String(rating)));row.append(label);inputs.push(input);}groups.push(inputs);form.append(field);
 }
 const actions=el('div');actions.className='quality-actions';
 const skip=el('button','略過調查'),submit=el('button','送出回饋');skip.type='button';submit.type='submit';actions.append(skip,submit);form.append(status,actions);dialog.append(title,info,form);
 let busy=false,closed=false,pendingRatings=null;
 const dispose=()=>{if(closed)return;closed=true;if(showing?.dialog===dialog)showing=null;if(dialog.open)dialog.close();dialog.remove();};
 const complete=()=>{if(owner===uid())write(owner,mode,finishSurvey(read(owner,mode)));dispose();};
 skip.onclick=()=>{if(!busy)complete();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)complete();});
 dialog.addEventListener('close',dispose);
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||closed||owner!==uid())return;
  const ratings=pendingRatings||groups.map(g=>Number(g.find(n=>n.checked)?.value));
  if(!ratings.every(n=>Number.isInteger(n)&&n>=1&&n<=5)){status.textContent='請完成五項評分。';return;}
  pendingRatings=ratings;busy=true;submit.disabled=true;skip.disabled=true;groups.flat().forEach(n=>n.disabled=true);status.textContent='送出中…';
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),15000);
  try{
   const r=await authenticatedMainFetch('/api/game-issues',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,category:cfg.category,ratings}),signal:ctl.signal});
   const result=await r.json();if(closed||owner!==uid()){dispose();return;}if(!r.ok||!result.ok)throw Error('survey-unavailable');
   complete();window.showToast?.('感謝你的學習品質回饋！');
  }catch{if(!closed&&owner===uid()){status.textContent='回饋尚未確認送出，可重試或略過。';submit.disabled=false;skip.disabled=false;}}
  finally{clearTimeout(timeout);busy=false;}
 };
 showing={owner,dialog,dispose};document.body.append(dialog);
 try{dialog.showModal();}catch{dispose();}
}
export function recordQualityAnswer(mode,receipt,owner=uid()){
 if(!Object.hasOwn(SURVEYS,mode)||!owner||owner!==uid())return false;
 const before=read(owner,mode),after=advanceSurvey(before,receipt);
 if(after.count===before.count)return false;
 write(owner,mode,after);
 if(surveyDue(after))show(owner,mode);
 return true;
}
function reconcile(){if(showing&&showing.owner!==uid())showing.dispose();}
window.addEventListener('xiuxian:user-ready',reconcile);
window.addEventListener('focus',reconcile);
