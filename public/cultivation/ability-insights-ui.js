import './community-presentation.js';
import './knowledge-points.js';
import './ability-insights-core.js';
import { authenticatedMainFetch, getMainUser } from './data/project-repository.js';
import { getApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getFirestore, collection, getDocs, query, where, orderBy, limit } from '../data-store.js';

(function () {
  'use strict';
  const Core = globalThis.QAAbilityInsights;
  if (!Core) return;
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let currentSubject = null, chart = null, history = [], historyUid = '',
    historyFetchedAt = 0, historyLoading = null, historyError = '',
    latestReport = null, latestTrend = null, latestSkills = [], renderEpoch = 0, aiBusy = false,
    lastRenderedSubject = null, currentView = 'knowledge';
  const ms = 5 * 60 * 1000;
  const description = '保守估計 = (答對數 + 2) / (答題數 + 4)。少量樣本會趨近 50%；這不是 AI 評分、智力測驗或考試成績。';
  const statusClass = value => value === '表現穩定' ? 'good' :
    value === '優先補強' ? 'needs' : value === '持續鞏固' ? 'review' : 'unknown';
  const percent = value => value == null ? '—' : String(value) + '%';
  function canShow() {
    return !!$('knowledgeChart') && $('page-settings')?.classList.contains('active-page') &&
      !document.querySelector('.dongfu-analysis-card.is-collapsed');
  }

  // The existing analysis card is now a scope-first learning report.
  let analysisMode='focused', selectedUnitKey='', reportUid='', focusedCache=null, focusedFlight=null, focusEpoch=0, latestSettings={};
  const focusedReports=new Map();let historyRows=[],historyCursor=null,historyFullAt=0,historyEpoch=0;
  function resetHistory(uid=''){historyEpoch++;historyUid=uid;historyRows=[];history=[];historyCursor=null;historyFullAt=0;historyFetchedAt=0;historyLoading=null;historyError='';}
  const statuses={unpracticed:'未練習','assisted-only':'尚無獨立證據',insufficient:'證據仍不足',unstable:'表現不穩定',stable:'目前表現穩定'};
  const stageText={independent:'待獨立檢驗',delayed:'待延後檢驗',complete:'本次檢驗完成'};
  const roleText={diagnostic:'建立學習證據',reinforce:'觀念探索與補強',review:'複習檢驗',challenge:'進階挑戰'};
  const dateText=n=>Number.isFinite(n)&&n>0?new Date(n).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
  const meter=(value,label)=>value==null?'<div class="focus-meter is-unknown" aria-label="尚無獨立證據"></div>':
    '<div class="focus-meter" role="meter" aria-label="'+escape(label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.max(0,Math.min(100,value))+'"><span style="width:'+Math.max(0,Math.min(100,value))+'%"></span></div>';
  const metric=(label,value,detail)=>'<div class="focus-stat"><small>'+escape(label)+'</small><strong>'+escape(value)+'</strong><span>'+escape(detail)+'</span></div>';
  const countText=x=>x.independent?x.correct+'/'+x.independent+' 題無提示答對':x.attempts?'尚無無提示紀錄':'尚未練習';
  function settingsUnits(){
    const rows=Array.isArray(latestSettings.focusedUnits)?latestSettings.focusedUnits:[];
    const unique=new Map();
    for(const unit of rows){if(!unit||typeof unit.path!=='string'||!unit.path)continue;const key=JSON.stringify(unit);if(!unique.has(key))unique.set(key,unit);}
    return [...unique].map(([key,unit])=>({key,unit,label:(unit.path.split('/')[0]||'')+' · '+(unit.detail||unit.path.split('/').at(-1))+(unit.sub_topics?.length?'（'+unit.sub_topics.length+' 個細項）':'')}));
  }
  function initNewLayout(canvas){
    if($('focus-analysis-root'))return;
    const controls=$('chart-controls'),root=$('ability-insights-panel'),frame=canvas.parentElement;
    if(!controls||!root||!frame)return;
    const historical=document.createElement('section');historical.id='focus-analysis-history';historical.hidden=true;
    const node=document.createElement('section');node.id='focus-analysis-root';node.className='focus-analysis';
    node.innerHTML='<div class="focus-intro"><span>LEARNING INSIGHTS</span><h3>學習能力分析</h3><p>知道自己練了什麼、還需要補強什麼，再決定下一步。</p></div>'+
      '<nav class="focus-tabs" aria-label="學習分析面向"><button type="button" data-focus-mode="focused" aria-pressed="true">專注研修</button><button type="button" data-focus-mode="history" aria-pressed="false">歷史總覽</button></nav>'+
      '<section id="focus-analysis-current"><div id="focus-scope-tools" class="focus-scope-tools"><label for="focus-scope-select">學習範圍</label><div><select id="focus-scope-select" aria-label="選擇學習範圍"></select><button id="focus-analysis-refresh" type="button" aria-label="更新學習分析">更新</button></div></div><div id="focus-analysis-content" aria-live="polite"></div></section>';
    controls.before(node);
    node.after(historical);
    const desc=controls.parentElement?.querySelector('[data-i18n="analysis_desc"]');
    for(const old of [desc,$('percentile-display'),controls,$('ability-chart-views'),frame,root])if(old)historical.append(old);
    node.querySelectorAll('[data-focus-mode]').forEach(btn=>btn.addEventListener('click',()=>{
      analysisMode=btn.dataset.focusMode;
      updateMode();
      window.renderKnowledgeGraph?.(currentSubject);
    }));
    $('focus-scope-select').addEventListener('change',()=>{
      const selected=settingsUnits()[Number($('focus-scope-select').value)];
      selectedUnitKey=selected?.key||'';focusedCache=null;cancelFocused();void loadFocused();
    });
    $('focus-analysis-refresh').addEventListener('click',()=>{focusedReports.delete((getMainUser()?.uid||'')+'\n'+selectedUnitKey);focusedCache=null;cancelFocused();void loadFocused();});
    updateMode();
  }
  function updateMode(){
    const focused=analysisMode==='focused';
    $('focus-analysis-root')?.querySelectorAll('[data-focus-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.focusMode===analysisMode)));
    if($('focus-analysis-current'))$('focus-analysis-current').hidden=!focused;
    if($('focus-analysis-history'))$('focus-analysis-history').hidden=focused;
    if(focused&&chart){chart.destroy();chart=null;}
  }
  function cancelFocused(){
    focusEpoch++;focusedFlight?.controller.abort();focusedFlight=null;const refresh=$('focus-analysis-refresh');if(refresh)refresh.disabled=false;
  }
  function clearFocused(uid=''){
    cancelFocused();focusedCache=null;focusedReports.clear();reportUid=uid;selectedUnitKey='';analysisMode='focused';latestSettings={};
    const select=$('focus-scope-select');if(select)select.replaceChildren();
    const box=$('focus-analysis-content');if(box)box.replaceChildren();
    updateMode();
  }
  function setFocusMessage(message,action=''){
    const content=$('focus-analysis-content');if(!content)return;
    content.replaceChildren();
    const p=document.createElement('p');p.className='focus-empty';p.textContent=message;content.append(p);
    if(action){const button=document.createElement('button');button.type='button';button.className='focus-primary';button.textContent=action==='scope'?'設定學習範圍':'重新載入';button.onclick=()=>action==='scope'?window.openCurriculumStudio?.():(focusedReports.delete((getMainUser()?.uid||'')+'\n'+selectedUnitKey),focusedCache=null,void loadFocused());content.append(button);}
  }
  function showFocusedReport(report){
    const content=$('focus-analysis-content');if(!content)return;
    if(!report.available){setFocusMessage(report.summary?.answered?'這個範圍已有作答紀錄，但目前沒有可核對的觀念計畫，暫時無法計算涵蓋率。回到專注練習後再查看。':'尚未建立這個範圍的觀念計畫。先開始專注練習，分析會隨作答累積。');return;}
    const s=report.summary,c=report.counters,rec=report.recommendation,follow=report.followups;
    const groups=[['stable','表現穩定'],['unstable','需要補強'],['insufficient','證據不足'],['assisted-only','只有提示紀錄'],['unpracticed','尚未練習']];
    const stats=metric('觀念穩定',s.stableConcepts+' / '+s.knownConcepts,'依目前練習證據')+
      metric('考法涵蓋',s.observedMethods+' / '+s.knownMethods,(s.coverage??'—')+'% 已知考法有無提示作答')+
      metric('無提示正確率',percent(s.accuracy),s.independent?s.correct+' / '+s.independent+' 題':'尚無無提示紀錄')+
      metric('範圍答題',s.answered,'跳過 '+s.skipped+' 題');
    const due=follow.filter(f=>f.due&&f.stage!=='complete').length,waiting=follow.filter(f=>f.stage!=='complete'&&!f.due).length,done=follow.filter(f=>f.stage==='complete').length;
    const methodMarkup=m=>'<div class="focus-method"><div><b>'+escape(m.name)+'</b>'+(m.discovered?'<span class="focus-tag">新探索</span>':'')+'</div><small>'+escape(statuses[m.status]||'證據仍不足')+' · '+escape(countText(m))+(m.reviewDue?' · 到期複習':'')+'</small>'+meter(m.accuracy,m.name)+'</div>';
    const conceptMarkup=x=>'<details class="focus-concept"><summary><div><b>'+escape(x.name)+'</b><small>'+escape(statuses[x.status]||'證據仍不足')+' · 考法 '+x.observedMethods+'/'+x.knownMethods+'</small></div><span>'+percent(x.accuracy)+'</span></summary>'+meter(x.accuracy,x.name)+'<small class="focus-concept-note">'+escape(countText(x))+'</small><div>'+x.methods.map(methodMarkup).join('')+'</div></details>';
    const ordered=report.concepts.slice().sort((a,b)=>Number(b.status==='unstable')-Number(a.status==='unstable')||a.observedMethods/a.knownMethods-b.observedMethods/b.knownMethods);
    content.innerHTML='<div class="focus-scope-caption">'+escape(report.scope.level+' · '+report.scope.topic)+'</div><div class="focus-stats">'+stats+'</div>'+
      '<section class="focus-section focus-next"><div class="focus-section-heading"><h4>下一步研修</h4><span>'+escape(rec?(roleText[rec.role]||'持續練習'):'尚無建議')+'</span></div>'+
      (rec?'<h5>'+escape(rec.concept)+'</h5><p>'+escape(rec.name)+'</p><small>依目前紀錄估計；實際投放仍會考量待答題與最新作答。</small>':'<p>完成幾題後再查看學習方向。</p>')+
      '<div class="focus-actions"><button class="focus-primary" type="button" data-focus-practice>繼續專注練習</button><button type="button" data-focus-settings>調整範圍</button></div></section>'+
      '<section class="focus-section"><div class="focus-section-heading"><h4>學習證據分布</h4><span>'+s.knownMethods+' 個已知考法</span></div><div class="focus-distribution" aria-label="學習證據分布">'+groups.map(([key,label])=>'<div><span class="focus-dot state-'+key+'"></span><span>'+label+'</span><b>'+c[key]+'</b></div>').join('')+'</div><div class="focus-stacked">'+groups.map(([key,label])=>'<span class="state-'+key+'" title="'+label+' '+c[key]+'" style="width:'+(s.knownMethods?100*c[key]/s.knownMethods:0)+'%"></span>').join('')+'</div><small>未練習不是弱點；涵蓋率只代表目前已辨識的考法。</small></section>'+
      '<section class="focus-section"><div class="focus-section-heading"><h4>補強與探索</h4><span>目前優先觀察的考法</span></div>'+(report.priorities.length?'<div class="focus-follow-list">'+report.priorities.slice(0,3).map(x=>'<div><b>'+escape(x.concept+' · '+x.name)+'</b><small>'+escape(statuses[x.status]||'證據仍不足')+(x.independent?' · 無提示答對 '+x.correct+'/'+x.independent+' 題':'')+(x.reviewDue?' · 到期複習':'')+'</small></div>').join('')+'</div>':'<p class="focus-muted">目前沒有明顯的優先補強項目；持續練習以累積不同情境的證據。</p>')+'<small>只根據作答表現提出方向，不推定你的錯誤原因。</small></section>'+
      '<section class="focus-section"><div class="focus-section-heading"><h4>訂正與後續檢驗</h4><span>'+follow.length+' 項目前追蹤</span></div><div class="focus-follow-counts">'+metric('待進行',due,'已到期')+metric('等待中',waiting,'尚未到期')+metric('本次完成',done,'非永久掌握')+'</div>'+
      (follow.length?'<div class="focus-follow-list">'+follow.map(x=>'<div><b>'+escape(x.concept+' · '+x.name)+'</b><small>'+escape(stageText[x.stage]||'待檢驗')+(x.stage==='complete'?'':x.due?' · 已到期':' · '+dateText(x.dueAt))+'</small></div>').join('')+'</div>':'<p class="focus-muted">尚無新版訂正追蹤。完成訂正題後才會開始檢驗。</p>')+
      '<small>使用提示不算獨立通過；延後檢驗須再次進入同一範圍。'+(report.followupsEnabled?'':' 目前檢驗排程已停用。')+'</small></section>'+
      '<section class="focus-section"><div class="focus-section-heading"><h4>觀念與考法</h4><span>點開查看詳細證據</span></div><div class="focus-concepts">'+ordered.map(conceptMarkup).join('')+'</div></section>'+
      '<details class="focus-method-note"><summary>資料依據與限制</summary><p>依現有學習觀察紀錄計算；無提示是系統未觀察到提示，不保證完全獨立。不是正式考試成績，也不代表已驗證學習成效。穩定判斷需至少三次無提示作答、正確率達 75%、近期無連錯及近期無提示紀錄為正確。</p><p>新增考法 '+s.discovered+' 項；未能對應目前計畫的歷史考法 '+s.unmatched+' 項，未納入已知涵蓋率。'+(report.provisional?' 現有計畫為初步範圍分析。':'')+' 最後作答：'+dateText(s.lastAt)+'。分析更新：'+dateText(report.asOf)+'。</p></details>';
    const practice=content.querySelector('[data-focus-practice]');
    practice.disabled=latestSettings.sourceMode!=='focused'||typeof window.startQuizFlow!=='function';
    practice.addEventListener('click',()=>void window.startQuizFlow?.());
    if(settingsUnits().length>1){const note=document.createElement('small');note.className='focus-practice-note';note.textContent='練習仍依你已儲存的所有範圍安排；如只想練此單元，請調整範圍。';content.querySelector('.focus-actions')?.after(note);}
    content.querySelector('[data-focus-settings]')?.addEventListener('click',()=>window.openCurriculumStudio?.());
    if(practice.disabled)practice.textContent='請先啟用專注練習';
  }
  async function loadFocused(){
    const uid=getMainUser()?.uid||'',select=$('focus-scope-select'),tools=$('focus-scope-tools');
    if(!canShow()||analysisMode!=='focused'||!select||!tools)return;
    const units=settingsUnits();
    tools.hidden=!units.length;
    if(!uid||!units.length){cancelFocused();focusedCache=null;selectedUnitKey='';const refresh=$('focus-analysis-refresh');if(refresh)refresh.disabled=false;setFocusMessage(uid?'尚未選擇專注練習範圍。先設定要研修的課程，再查看精細學習分析。':'請登入後查看學習紀錄。',uid?'scope':'');return;}
    let i=units.findIndex(x=>x.key===selectedUnitKey);if(i<0)i=0;
    const selected=units[i];selectedUnitKey=selected.key;
    select.replaceChildren(...units.map((x,j)=>{const opt=document.createElement('option');opt.value=String(j);opt.textContent=x.label;return opt;}));select.value=String(i);
    const key=uid+'\n'+selected.key;
    focusedCache=focusedReports.get(key)||null;
    if(focusedCache&&Date.now()-focusedCache.at<ms){showFocusedReport(focusedCache.report);return;}
    if(focusedFlight?.key===key)return;
    cancelFocused();const epoch=focusEpoch,controller=new AbortController();focusedFlight={key,controller};
    $('focus-analysis-refresh').disabled=true;setFocusMessage('正在讀取既有學習紀錄…');
    try{
      const res=await authenticatedMainFetch('/api/adaptive-learning/report',{method:'POST',body:JSON.stringify({adaptiveScope:selected.unit}),signal:controller.signal});
      const data=await res.json().catch(()=>({}));
      if(!res.ok||!data.ok||data.report?.version!=='focused-ability-report-v1')throw Error('學習分析暫時無法讀取');
      if(epoch!==focusEpoch||uid!==getMainUser()?.uid||selectedUnitKey!==selected.key)return;
      focusedCache={key,at:Date.now(),report:data.report};focusedReports.set(key,focusedCache);
      while(focusedReports.size>12)focusedReports.delete(focusedReports.keys().next().value);
      if(canShow()&&analysisMode==='focused')showFocusedReport(data.report);
    }catch(e){if(epoch===focusEpoch&&uid===getMainUser()?.uid&&canShow()&&analysisMode==='focused')setFocusMessage('暫時無法讀取此範圍，原有學習紀錄不受影響。','retry');}
    finally{if(epoch===focusEpoch){focusedFlight=null;const btn=$('focus-analysis-refresh');if(btn)btn.disabled=false;}}
  }

  function mount() {
    const canvas = $('knowledgeChart');
    if (!canvas) return null;
    if (!$('ability-insights-style')) {
      const link = document.createElement('link');
      link.id = 'ability-insights-style'; link.rel = 'stylesheet';
      link.href = '/styles/ability-insights.css?v=focused-report-v1'; document.head.appendChild(link);
    }
    const frame = canvas.parentElement;
    frame?.classList.add('ai-ability-chart-frame');
    if (frame && !$('ability-chart-empty')) {
      const empty = document.createElement('div');
      empty.id = 'ability-chart-empty';
      empty.className = 'ai-ability-chart-empty';
      empty.hidden = true;
      empty.setAttribute('role', 'status');
      empty.textContent = '尚無可呈現的作答數據；先完成幾題，圖譜就會開始成長。';
      frame.append(empty);
    }
    if (frame && !$('ability-chart-views')) {
      const controls = document.createElement('nav');
      controls.id = 'ability-chart-views';
      controls.className = 'ai-ability-views';
      controls.setAttribute('aria-label', '切換能力圖譜分析面向');
      controls.innerHTML = [
        ['knowledge', '知識掌握'], ['skills', '推理能力'], ['trend', '學習趨勢']
      ].map(([value, label]) => '<button type="button" data-ability-view="' + value +
        '" aria-pressed="false">' + label + '</button>').join('');
      controls.addEventListener('click', event => {
        const button = event.target.closest('[data-ability-view]');
        if (!button) return;
        currentView = button.dataset.abilityView;
        if (latestReport) drawChart(latestReport);
      });
      frame.before(controls);
    }
    if (!$('ability-insights-panel')) {
      const root = document.createElement('section');
      root.id = 'ability-insights-panel'; root.className = 'ai-ability-panel';
      root.innerHTML = `
        <p class="ai-ability-definition">每科固定 8 個知識點，依題目標記累積能力；出題範圍另行保存。未標記的舊題不推算知識點。</p>
        <div id="ai-ability-summary" class="ai-ability-stats" aria-live="polite"></div>
        <div id="ai-ability-priority" class="ai-ability-priority"></div>
        <div class="ai-ability-head"><h4>能力細項</h4><small>點選科目查看固定知識點</small></div>
        <div id="ai-ability-list" class="ai-ability-list"></div>
        <div class="ai-ability-skills"><div class="ai-ability-head"><h4>推理題型能力</h4>
          <small>依 AI 題目提供的題型標記；無紀錄則留白</small></div>
          <div id="ai-ability-skills-list" class="ai-ability-skill-grid"></div></div>
        <details class="ai-ability-method"><summary>診斷方法與數據限制</summary><p>${escape(description)}</p>
        <p>少於 5 題的知識點不判定熟練；8 題以上才有中等證據。圖表節點固定，沒有資料的知識點會留白而非 0 分。
        近期趨勢與推理題型僅使用最新最多 160 筆可讀取的已分類的答題紀錄；題型維度須由題目原本提供標記才會納入，舊題目與其他玩法不一定涵蓋。數據不適合跨玩家公平排名。</p></details>
        <section class="ai-ability-coach"><div class="ai-ability-head"><h4>AI 學習教練</h4><span>主動啟用</span></div>
        <p>根據各知識點答題數及正確數提供個人化練習建議。點擊才會將科目與彙總統計傳送至已設定的 AI 供應商，不傳送題目、姓名或完整作答紀錄。</p>
        <button type="button" id="ai-ability-request">讓 AI 制訂補強計畫</button>
        <div id="ai-ability-response" role="status" aria-live="polite"></div></section>`;
      canvas.closest('.relative')?.after(root);
      $('ai-ability-request')?.addEventListener('click', () => void askCoach());
    }
    initNewLayout(canvas);
    return canvas;
  }
  function showSummary(report, trend) {
    const target = $('ai-ability-summary');
    if (!target) return;
    const inScope = currentSubject
      ? report.topics.filter(x => x.subject === currentSubject) : report.topics;
    const stats = currentSubject ? report.subjects.find(x => x.name === currentSubject) || Core.sum([]) : report;
    const coverage = inScope.filter(x => x.total).length;
    const delta = trend?.delta;
    target.innerHTML = [
      ['有紀錄答題',stats.total,stats.correct+' 題答對'],
      ['保守表現估計',percent(stats.estimate),stats.total?'原始正確率 '+percent(stats.rawAccuracy):'尚無足夠紀錄'],
      ['已練習知識點',coverage+' / '+inScope.length,'未作答的項目不列為弱點'],
      ['近 7 日趨勢',delta==null?'—':(delta>0?'+':'')+delta+'pp',trend?(trend.recent.count+' 題，'+(trend.previous.count?'對比前 7 日':'前期無資料')):'最新答題紀錄尚未載入']
    ].map(([label,value,detail])=>globalThis.QACommunityPresentation.metricMarkup(label,value,{detail})).join('');
  }
  function showPriority(report) {
    const node = $('ai-ability-priority');
    if (!node) return;
    const scoped = Core.aiSummary(report, currentSubject).priorities;
    const strong = report.topics.filter(x => x.total >= 5 && x.estimate >= 78 &&
      (!currentSubject || x.subject === currentSubject))
      .sort((a, b) => b.estimate - a.estimate || b.total - a.total);
    const recommendation = scoped[0];
    node.innerHTML = `<div class="ai-ability-priority-heading">
      <span>${recommendation ? '下一步的修煉目標' : '目前診斷'}</span></div>
      <p>${recommendation
        ? escape(recommendation.subject + ' · ' + recommendation.topic) +
          '　' + (recommendation.total < 5 ? '先完成至少 5 題，以建立可靠判斷。' :
            '已練習 ' + recommendation.total + ' 題；建議先複習此知識點再練 5 題。')
        : '目前沒有足夠的知識點紀錄。先在問道練習數題，即可累積圖譜。'}</p>
      ${strong.length ? '<small>較穩定項目：' + escape(strong.map(x => x.topic).slice(0,2).join('、')) + '</small>' : ''}
      ${recommendation ? '<button type="button" data-ability-copy="' +
        escape(recommendation.subject + '｜' + recommendation.topic) + '">複製此練習知識點</button>' +
        (recommendation.total >= 5 && recommendation.estimate < 78 ?
          '<button type="button" data-ability-start>開始悟道試煉 · 5 題</button>' : '') : ''}`;
    node.querySelector('[data-ability-start]')?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('xiuxian:enlightenment-open', {
        detail:{subject:recommendation.subject,topic:recommendation.topic}
      }));
    });
    node.querySelector('[data-ability-copy]')?.addEventListener('click', event => {
      const topic = event.currentTarget.dataset.abilityCopy;
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(topic).then(() => {
          event.currentTarget.textContent = '已複製練習知識點';
        }).catch(() => {
          event.currentTarget.textContent = '複製失敗，請手動選取';
        });
      }
    });
  }
  function showDetails(report) {
    const node = $('ai-ability-list');
    if (!node) return;
    const items = (currentSubject ? report.topics.filter(x => x.subject === currentSubject) : report.subjects.map(x => ({
      subject: x.name, topic: x.name, ...x, status: x.total < 5 ? (x.total ? '需要更多題' : '尚未練習') :
        x.estimate < 60 ? '優先補強' : x.estimate < 78 ? '持續鞏固' : '表現穩定'
    }))).slice().sort((a, b) => {
      const priority = x => x.total === 0 ? 3 : x.total < 5 ? 2 : x.estimate < 60 ? 0 : 1;
      return priority(a) - priority(b) || (a.estimate ?? 100) - (b.estimate ?? 100) || a.topic.localeCompare(b.topic, 'zh');
    });
    const markup = item => `<div class="ai-ability-item">
      <div class="ai-ability-item-head"><b>${escape(item.topic)}</b>
        <span class="ai-ability-state is-${statusClass(item.status)}">${item.status}</span></div>
      <div class="ai-ability-meter" ${item.estimate == null ? 'role="img" aria-label="尚無作答資料，不予評分"' :
        'role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
        item.estimate + '" aria-label="' + escape(item.topic) + ' 的保守能力估計"'}>
        ${item.estimate == null ? '<span class="is-unknown"></span>' :
          '<span style="width:' + item.estimate + '%"></span>'}</div>
      <small>${item.total ? escape('答對 ' + item.correct + '/' + item.total + ' · 原始 ' +
        percent(item.rawAccuracy) + ' · 保守估計 ' + percent(item.estimate) +
        ' · 證據 ' + (item.confidence || '不足')) : '尚無作答資料 · 不予評分'}</small>
    </div>`;
    const observed = items.filter(x => x.total);
    const none = items.filter(x => !x.total);
    const first = observed.slice(0, currentSubject ? 12 : 14);
    node.innerHTML = !items.length ? '<p>尚無知識點分類，請先開始問道答題。</p>' :
      first.map(markup).join('') +
      ((observed.length > first.length || none.length) ? '<details><summary>查看更多／尚未練習的知識點（' +
      (observed.length - first.length + none.length) + '）</summary>' +
      [...observed.slice(first.length), ...none].map(markup).join('') + '</details>' : '');
  }
  function showSkills(records = []) {
    const node = $('ai-ability-skills-list');
    if (!node) return;
    const skills = Core.skillStats(records, currentSubject);
    latestSkills = skills;
    const used = skills.filter(x => x.total > 0);
    if (!used.length) {
      node.innerHTML = '<p class="ai-ability-skill-empty">尚無可辨識題型的作答紀錄。此欄會隨新題目累積，不會以 0 分代替未知能力。</p>';
      return;
    }
    node.innerHTML = skills.map(skill => `<div class="ai-ability-skill">
      <div><b>${escape(skill.topic)}</b>
        <span>${skill.total ? percent(skill.estimate) : '尚無資料'}</span></div>
      <div class="ai-ability-skill-track">${skill.total
        ? '<span style="width:' + skill.estimate + '%"></span>' : ''}</div>
      <small>${skill.total
        ? escape(skill.correct + '/' + skill.total + ' 題 · 證據' + skill.confidence)
        : '未有可分類紀錄'}</small>
      </div>`).join('');
  }
  function initFilters(report) {
    const controls = $('chart-controls'); if (!controls) return;
    const labels = [{ id: null, name: '綜合' }, ...report.subjects]
      .map(x => ({ id: x.id === null ? null : x.name, name: x.name }));
    if (currentSubject && !labels.some(x => x.id === currentSubject)) currentSubject = null;
    controls.replaceChildren();
    for (const item of labels) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = item.name; button.dataset.subj = item.id || 'all';
      button.className = 'ai-ability-filter' + (currentSubject === item.id ? ' is-active' : '');
      button.setAttribute('aria-pressed', String(currentSubject === item.id));
      button.addEventListener('click', () => window.renderKnowledgeGraph(item.id));
      controls.append(button);
    }
  }
  function drawChart(report) {
    const ctx = $('knowledgeChart');
    if (!ctx) return;
    if (chart) { chart.destroy(); chart = null; }
    const empty = $('ability-chart-empty');
    for (const button of document.querySelectorAll('#ability-chart-views [data-ability-view]')) {
      const selected = button.dataset.abilityView === currentView;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    if (!window.Chart) {
      ctx.hidden = true;
      if (empty) { empty.hidden = false; empty.textContent = '圖表元件暫時無法載入；下方的能力細項仍可正常查看。'; }
      return;
    }
    const trend = Core.recentTrend(history, currentSubject);
    const skills = Core.skillStats(history, currentSubject);
    let axes, chartType, title, series;
    if (currentView === 'trend') {
      const last = trend.recent, prev = trend.previous;
      axes = [{ name: '前 7 日', ...prev, total: prev.count, estimate: prev.accuracy },
        { name: '近 7 日', ...last, total: last.count, estimate: last.accuracy }];
      chartType = 'bar';
      title = '最近兩週 · 答題表現';
      series = axes.map(x => x.estimate);
    } else if (currentView === 'skills') {
      axes = skills;
      chartType = axes.filter(x => x.total > 0).length >= 3 ? 'radar' : 'bar';
      title = '八種推理能力 · 樣本校正';
      series = axes.map(x => x.estimate);
    } else {
      axes = currentSubject ? report.topics.filter(x => x.subject === currentSubject) : report.domains;
      chartType = 'radar';
      title = currentSubject ? currentSubject + ' · 知識點掌握' : '綜合 · 十科能力';
      series = axes.map(x => x.estimate);
    }
    const known = axes.filter(x => x.total > 0).length;
    if (!axes.length || (!known && currentView !== 'knowledge')) {
      ctx.hidden = true;
      if (empty) {
        empty.hidden = false;
        empty.textContent = currentView === 'skills' ?
          '目前尚無標記推理題型的作答紀錄。完成新題目後，八種推理能力會逐步顯示。' :
          currentView === 'trend' ? '目前沒有近期可分類的答題紀錄，無法計算趨勢。' :
          '尚無此科的作答資料；未練習不是零分。';
      }
      return;
    }
    ctx.hidden = false;
    if (empty) empty.hidden = true;
    const useRadar = chartType === 'radar';
    const labels = axes.map(x => {
      const name = String(x.topic || x.name);
      return name.length > 9 ? name.slice(0, 9) + '…' : name;
    });
    chart = new window.Chart(ctx, {
      type: chartType,
      data: { labels, datasets: [{
        label: '保守估計 (%)',
        data: series,
        spanGaps: false,
        borderColor: '#dfbc79', pointBackgroundColor: '#efd19a', pointBorderColor: '#dfbc79',
        pointRadius: useRadar ? 4 : 0,
        backgroundColor: useRadar ? 'rgba(226,188,121,.18)' :
          axes.map(x => x.total ? 'rgba(226,188,121,.75)' : 'rgba(226,188,121,.12)'),
        borderWidth: 2
      }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260 },
        plugins: {
          legend: { display: false },
          title: { display: true, color: '#f4e6c7', text: title,
            font: { size: 13, family: "'Noto Serif TC',serif" } },
          tooltip: { callbacks: { title: context => {
            return context[0] ? String(axes[context[0].dataIndex].topic || axes[context[0].dataIndex].name) : '';
          }, label: context => {
            const entry = axes[context.dataIndex];
            return entry.total ? ' ' + entry.estimate + '% · ' +
              (entry.correct == null ? entry.total + ' 題' : entry.correct + '/' + entry.total + ' 題') :
              ' 尚無紀錄（不是 0 分）';
          } } }
        },
        scales: useRadar ? {
          r: { min: 0, max: 100, beginAtZero: true,
            angleLines: { color: 'rgba(214,181,124,.18)' }, grid: { color: 'rgba(214,181,124,.16)' },
            pointLabels: { color: '#d8c7a8', font: { size: 10 } },
            ticks: { stepSize: 25, color: '#b19d7c', backdropColor: 'transparent' } }
        } : {
          x: { min: 0, max: 100, ticks: { color: '#d8c7a8' },
            grid: { color: 'rgba(214,181,124,.12)' } },
          y: { ticks: { color: '#d8c7a8', font: { size: 10 } }, grid: { display: false } }
        },
        indexAxis: useRadar ? undefined : 'y'
      }
    });
  }
  function stamp(value){return typeof value?.toMillis==='function'?value.toMillis():typeof value?.toDate==='function'?value.toDate().getTime():typeof value==='number'?value:new Date(value).getTime();}
  async function loadRecent(uid) {
    if (!uid) return;
    if(historyUid!==uid)resetHistory(uid);
    if (historyFetchedAt && Date.now()-historyFetchedAt<ms) return;
    if (historyLoading) return historyLoading;
    const epoch=historyEpoch;
    const pending=(async()=>{
      try{
        const db=getFirestore(getApp()),ref=collection(db,'exam_logs');
        const full=!historyCursor||!historyFullAt||Date.now()-historyFullAt>=1800000;
        const records=await getDocs(query(ref,where('uid','==',uid),...(full?[]:[where('timestamp','>=',historyCursor)]),orderBy('timestamp','desc'),limit(160)));
        if(getMainUser()?.uid!==uid||epoch!==historyEpoch)return;
        const rows=records.docs.map(x=>({id:x.id,data:x.data()}));
        // If at least a full window of new answers arrived, it supersedes the
        // old window. Otherwise merge by immutable record ID, including ties.
        const replace=full||rows.length>=160,merged=new Map((replace?[]:historyRows).map(x=>[x.id,x]));
        rows.forEach(x=>merged.set(x.id,x));
        historyRows=[...merged.values()].sort((a,b)=>stamp(b.data.timestamp)-stamp(a.data.timestamp)||a.id.localeCompare(b.id)).slice(0,160);
        historyCursor=historyRows[0]?.data.timestamp||null;
        if(replace)historyFullAt=Date.now();
        history=historyRows.map(x=>x.data).filter(x=>x.subject);
        historyFetchedAt=Date.now();historyError='';
      }catch(error){
        if(getMainUser()?.uid===uid&&epoch===historyEpoch){historyError='近期趨勢無法載入（保留上次統計）';historyFetchedAt=Date.now();}
        console.warn('[Ability analysis] recent logs unavailable:',error?.code||error?.message);
      }finally{if(historyLoading===pending)historyLoading=null;}
    })();
    historyLoading=pending;return pending;
  }
  async function askCoach() {
    if (aiBusy || !latestReport || latestReport.total === 0) return;
    const btn = $('ai-ability-request'), replyBox = $('ai-ability-response');
    if (!btn || !replyBox) return;
    const uid = getMainUser()?.uid;
    if (!uid) { replyBox.textContent = '請先登入才能取得 AI 建議。'; return; }
    const subject = currentSubject;
    const summary = Core.aiSummary(latestReport, subject, latestTrend, latestSkills);
    if (!summary.topics.length) { replyBox.textContent = '此科目尚沒有已答題的知識點。'; return; }
    aiBusy = true; btn.disabled = true; btn.textContent = '正在整理個人化練習策略…';
    replyBox.textContent = '僅傳送分類彙總，不會傳送題目或個人身分。';
    try {
      const response = await authenticatedMainFetch('/api/learning/ability-coach', {
        method: 'POST', body: JSON.stringify({ summary })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.error || '無法取得 AI 建議');
      if (uid !== getMainUser()?.uid || subject !== currentSubject) return;
      const advice = payload.advice;
      const readable = text => window.QAMathGuard?.expandTextEscapes?.(text) ?? String(text ?? '');
      replyBox.replaceChildren();
      const source = document.createElement('small');
      source.className = 'ai-ability-coach-source';
      source.textContent = payload.source === 'local' ?
        '統計備用建議 · AI 暫時不可用' : 'AI 學習策略 · 依玩家答題統計產生';
      replyBox.append(source);
      const heading = document.createElement('h5'); heading.textContent = readable(advice.headline); replyBox.append(heading);
      const explanation = document.createElement('p'); explanation.textContent = readable(advice.explanation); replyBox.append(explanation);
      const list = document.createElement('ol');
      for (const step of advice.plan || []) {
        const li = document.createElement('li');
        const title = document.createElement('b'); title.textContent = (step.subject ? readable(step.subject) + ' · ' : '') + readable(step.topic) + ' · 建議 ' + step.questions + ' 題';
        const reason = document.createElement('p'); reason.textContent = readable(step.reason);
        const action = document.createElement('p'); action.textContent = readable(step.action);
        li.append(title, reason, action); list.append(li);
      }
      replyBox.append(list);
      const footer = document.createElement('small'); footer.textContent =
        payload.source === 'local' ? '這是規則式備用方案，不代表 AI 已完成診斷，也不會修改玩家資料。' :
          'AI 建議僅供學習參考，不會修改能力分數或獎勵。';
      replyBox.append(footer);
    } catch (error) {
      if(uid!==getMainUser()?.uid||subject!==currentSubject)return;
      replyBox.textContent = (error?.message || 'AI 暫時不可用') +
        '。仍可依上方「下一步修煉目標」進行練習。';
    } finally { aiBusy = false; if (btn) { btn.disabled = false; btn.textContent = '重新生成補強計畫'; } }
  }
  function render({ map = {}, targetSubject = null, onPercentile, settings = {} } = {}) {
    const ctx = mount(); if (!ctx) return;
    currentSubject = globalThis.QAKnowledgePoints.subject(targetSubject) || null;
    const uid = getMainUser()?.uid || '';
    if(uid!==reportUid)clearFocused(uid);
    latestSettings=settings;
    updateMode();
    if(analysisMode==='focused'){void loadFocused();return;}
    if(!canShow())return;
    if (uid !== historyUid) {
      resetHistory(uid);
      if ($('ai-ability-response')) $('ai-ability-response').replaceChildren();
    }
    if (currentSubject !== lastRenderedSubject) {
      lastRenderedSubject = currentSubject;
      if ($('ai-ability-response')) $('ai-ability-response').replaceChildren();
      if ($('ai-ability-request') && !aiBusy) $('ai-ability-request').textContent = '讓 AI 制訂補強計畫';
    }
    const report = Core.build(map);
    latestReport = report;
    initFilters(report);
    // Existing percentile is an explicit opt-in on the old page, not an AI score.
    if (typeof onPercentile === 'function') onPercentile(currentSubject, map);
    const trend = Core.recentTrend(history, currentSubject);
    latestTrend = trend;
    showSummary(report, historyFetchedAt ? trend : null);
    showPriority(report); showDetails(report); showSkills(history); drawChart(report);
    if (historyError && $('ai-ability-summary')) {
      $('ai-ability-summary').setAttribute('title', historyError);
    }
    const button = $('ai-ability-request');
    if (button) button.disabled = aiBusy || !report.topics.some(x => x.total > 0 && (!currentSubject || x.subject === currentSubject));
    const serial = ++renderEpoch;
    if (canShow() && uid && (!historyFetchedAt||Date.now()-historyFetchedAt>=ms)) {
      void loadRecent(uid).then(() => {
        if (serial === renderEpoch && uid === getMainUser()?.uid && canShow() && analysisMode==='history') {
          const updated = Core.recentTrend(history, currentSubject); latestTrend = updated;
          showSummary(latestReport, updated); showSkills(history);
          if (currentView !== 'knowledge') drawChart(latestReport);
        }
      });
    }
  }
  // Existing main-legacy entry point will delegate to the richer module after loading.
  window.QAAbilityGraph = { render };
  window.addEventListener('dongfu:analysis-open',()=>requestAnimationFrame(()=>{if(canShow())window.renderKnowledgeGraph?.(currentSubject);}));
  window.addEventListener('xiuxian:user-ready',()=>{const uid=getMainUser()?.uid||'';if(reportUid!==uid){clearFocused(uid);resetHistory(uid);latestReport=null;$('ai-ability-response')?.replaceChildren();}});
  window.addEventListener('xiuxian:learning-progress',event=>{if(event.detail?.uid===getMainUser()?.uid){focusedReports.clear();focusedCache=null;cancelFocused();historyFetchedAt=0;}});
})();
