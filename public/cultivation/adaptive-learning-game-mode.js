import {mountPractice} from './adaptive-learning-beta-practice.js?v=20261218-free-guide';
import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
const SCOPE='/api/adaptive-learning-engine-beta/scope-editor';
let generation=0,dispose=null,panel=null,abort=null,panelOwner='';
const $=id=>document.getElementById(id),uid=()=>getMainUser()?.uid||'';
export function closeAdaptiveSolo(){
 generation++;abort?.abort();abort=null;dispose?.();dispose=null;panel?.remove();panel=null;panelOwner='';
}
export async function openAdaptiveSolo(){
 closeAdaptiveSolo();
 const owner=uid(),page=$('page-quiz'),container=$('quiz-container');
 if(!owner||!page||!container)return;
 const n=generation;panelOwner=owner;abort=new AbortController();const signal=abort.signal;
 const active=()=>generation===n&&uid()===owner&&page.classList.contains('active-page');
 for(const id of ['quiz-container','quiz-loading','feedback-section','solo-progress-panel','btn-giveup'])$(id)?.classList.add('hidden');
 panel=document.createElement('section');panel.id='adaptive-game-practice';panel.className='glass-panel p-4 rounded-xl space-y-3';container.before(panel);
 const root=panel,notice=document.createElement('p');notice.setAttribute('role','status');notice.textContent='載入已儲存自適應範圍…';root.append(notice);
 const api=async(body,url=SCOPE)=>{
  if(!active())throw Error('identity-or-page-changed');
  const res=await authenticatedMainFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await res.json();if(!active())throw Error('identity-or-page-changed');
  if(!res.ok||!data.ok)throw Error(data.error||'adaptive-unavailable');return data;
 };
 const leave=()=>window.leaveQuizPage?.();
 const configure=()=>{window.switchToPage?.('page-settings');window.openCurriculumStudio?.();};
 const error=message=>{if(!active())return;notice.textContent=message;for(const [name,fn] of [['編輯學習範圍',configure],['返回宗門',leave]]){const b=document.createElement('button');b.type='button';b.textContent=name;b.className='btn-cyber-primary px-4 py-3 rounded-lg';b.onclick=fn;root.append(b);}};
 try{
  const r=await api({action:'active'});
  if(r.mode!=='adaptive'||!r.scope){error('尚未啟用有效的自適應範圍，請重新設定。');return;}
  if(!['confirmed','partial'].includes(r.scope.resolutionStatus)){error('已儲存範圍仍待教材證據確認，暫不能出題。');return;}
  const mount=scope=>{dispose?.();let group=null;
  const groupLabel=document.createElement('p');groupLabel.className='text-xs text-amber-300/90';groupLabel.setAttribute('role','status');
  const updateGroup=next=>{if(!next||!active())return;group=next;groupLabel.textContent='第 '+group.number+' 組 · '+group.answered+'/5 · 目前學習範圍';if(!groupLabel.isConnected)root.prepend(groupLabel);};
  dispose=mountPractice(root,{api,scope,active,onClose:leave,onScopeChanged:mount,closeLabel:'結束修行',
   onPracticeAnswer:(correct,gain,id)=>updateGroup(window.recordFreePracticeAnswer?.(correct,gain,'adaptive:'+id,group?.key)),
   onPracticeQuestion:()=>{updateGroup(window.beginAdaptiveFreePracticeGroup?.(scope.scopeId,scope.revision));window.advanceFirstFreePracticeGuide?.(owner,'next');},
   onConfirmedReward:(host,id)=>{
    if(!active()||!id)return;
    host.setAttribute('data-realm-confirmed-settlement','');
    globalThis.QARewardPresentation?.attachGuidance?.(host,{uid:owner,receiptId:'adaptive:'+id,isCurrent:()=>active()&&host.isConnected&&host.hasAttribute('data-realm-confirmed-settlement'),beforeNavigate:()=>{if(!active())return false;closeAdaptiveSolo();return true;}});
   },
   onReceiptEnd:host=>{globalThis.QARewardPresentation?.detachGuidance?.(host);host.removeAttribute('data-realm-confirmed-settlement');}
  });};
  mount(r.scope);
 }catch(e){error(e.message==='beta-storage-not-configured'?'尚未配置安全學習資料儲存。':'自適應出題暫時不可用，請核對已啟用範圍與伺服器設定。');}
}
window.addEventListener('xiuxian:user-ready',()=>{if(panel&&uid()!==panelOwner)closeAdaptiveSolo();});
