import { getApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

(function () {
  'use strict';
  const ID = 'admin-player-analytics';
  let balanceSeq=0,balanceCache=null,balanceBusy=false,balanceFilters={};
  let learningSeq=0,learningCache=null,learningBusy=false,learningFilters={};
  let opsSeq=0;const opsCache=new Map(),opsBusy=new Map();
  const STATUS={high:'高活躍',regular:'一般活躍',light:'輕度活躍',risk:'潛在流失',dormant:'沉睡',unknown:'尚無追蹤'};
  let listPage=0,listSeq=0,detailSeq=0,owner=null,selected=null,listLoaded=false;
  let loading = false, queued = false, requestId = 0, loaded = false, range = 7;
  const NAMES = { dungeon_started:'多人副本開始',dungeon_exit:'多人副本退出',verified_answer:'伺服器確認作答', verified_battle:'伺服器確認戰鬥',
    question_started: '進入問道題目', answer_completed: '完成有效作答',
    social_participated: '參與多人玩法', question_load_failed: '題目載入失敗',
    app_load_success: '功能模組成功載入', app_load_failed: '功能模組載入失敗', battle_completed: '已驗證戰鬥結算'
  };
  const MODES = { tower:'試煉之塔',immortal:'化身問鼎',trial:'問道試煉', weaponDungeon:'武器副本', sparring:'玩家切磋', enlightenment:'悟道試煉', solo: '問道', raid: '團本', duel: '鬥法', meditation: '閉關', dungeon: '多人副本', other: '其他' };
  function authUser() {
    try { return getAuth(getApp()).currentUser; } catch (_) { return null; }
  }
  function isAdmin() {
    const player = window.getCurrentUserData?.();
    const user = authUser();
    return !!user && player?.isAdmin === true && (!player.uid || player.uid === user.uid);
  }
  function node(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = String(text);
    return e;
  }
  function value(n) { return Number(n || 0).toLocaleString('zh-TW'); }
  function ratio(n) { return n == null ? '—' : Number(n).toFixed(1) + '%'; }
  function note(text) { return node('span', 'apa-note', text); }
  function style() {
    if (document.getElementById('apa-style')) return;
    const s = node('style'); s.id = 'apa-style';
    s.textContent = [
      '#admin-player-analytics{color:#e5dac6;font-size:12px}',
      '#admin-player-analytics .apa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}',
      '#admin-player-analytics h3{font-size:15px;font-weight:850;color:#f0dab2}',
      '#admin-player-analytics .apa-note{color:#968c7d;line-height:1.65;font-size:11px}',
      '#admin-player-analytics .apa-actions{display:flex;flex-wrap:wrap;gap:7px;align-items:center}',
      '#admin-player-analytics .apa-balance-scroll{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;margin:8px 0 14px}',
      '#admin-player-analytics .apa-balance-table{border-collapse:collapse;width:100%;font-size:12px;white-space:nowrap;text-align:left}',
      '#admin-player-analytics .apa-balance-table th,#admin-player-analytics .apa-balance-table td{padding:8px;border-bottom:1px solid #40514b}',
      '#admin-player-analytics .apa-balance-table th{color:#e0ca9c}',
      '#admin-player-analytics .apa-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:12px 0}',
      '#admin-player-analytics .apa-filters input,#admin-player-analytics .apa-filters select{min-width:0;width:100%;box-sizing:border-box;font-size:16px;padding:8px;background:#151e1d;color:#eee;border:1px solid #49655d;border-radius:6px}',
      '#admin-player-analytics .apa-player-list{display:grid;gap:7px;margin:8px 0}',
      '#admin-player-analytics .apa-player-row{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) auto;align-items:center;gap:8px;text-align:left;min-height:46px;overflow-wrap:anywhere}',
      '#admin-player-analytics .apa-player-row span{display:block;overflow-wrap:anywhere}',
      '#admin-player-analytics .apa-heat-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}',
      '#admin-player-analytics .apa-heat{display:grid;grid-template-columns:32px repeat(24,minmax(20px,1fr));min-width:550px;gap:3px;align-items:center;font-size:10px;text-align:center}',
      '#admin-player-analytics .apa-heat-cell{height:20px;border-radius:3px;background:#253432}',
      '#admin-player-analytics .apa-detail{margin:12px 0;border-top:1px solid #43574c;padding-top:10px}',
      '#admin-player-analytics .apa-timeline{max-height:350px;overflow:auto;display:grid;gap:6px}',
      '#admin-player-analytics .apa-timeline > div{padding:8px;border-bottom:1px solid #35433e;overflow-wrap:anywhere}',
      '#admin-player-analytics .apa-note{overflow-wrap:anywhere}',
      '@media(max-width:520px){#admin-player-analytics .apa-player-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}#admin-player-analytics .apa-player-row>span:last-child{grid-column:1/-1}#admin-player-analytics .apa-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '#admin-player-analytics button{padding:7px 10px;border:1px solid rgba(216,177,93,.25);border-radius:8px;background:#191711;color:#ddcba4;cursor:pointer;font-size:11px}',
      '#admin-player-analytics button[aria-pressed="true"]{background:#41341c;border-color:#c5a15a;color:#ffe7ab}',
      '#admin-player-analytics button:disabled{opacity:.5;cursor:default}',
      '#admin-player-analytics .apa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:14px 0}',
      '#admin-player-analytics .apa-stat{background:rgba(19,18,16,.76);border:1px solid rgba(216,177,93,.14);border-radius:10px;padding:11px;min-width:0}',
      '#admin-player-analytics .apa-label{font-size:11px;color:#b7a584;font-weight:800}',
      '#admin-player-analytics .apa-number{font-size:23px;color:#f0dfb7;font-weight:900;margin:3px 0;font-variant-numeric:tabular-nums}',
      '#admin-player-analytics[hidden],#admin-player-analytics [hidden]{display:none!important}',
      '#admin-player-analytics .apa-trend{display:flex;align-items:end;gap:6px;overflow-x:auto;min-height:120px;padding:8px;background:#101b1b;border-radius:8px}',
      '#admin-player-analytics .apa-trend-col{flex:1 0 37px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:10px}',
      '#admin-player-analytics .apa-hbar{display:grid;grid-template-columns:minmax(65px,1fr) minmax(50px,2fr) auto;align-items:center;gap:10px;margin:8px 0}',
      '#admin-player-analytics .apa-track{height:10px;background:#253433;border-radius:4px;overflow:hidden}',
      '#admin-player-analytics .apa-fill{height:100%;background:#65a99d;border-radius:4px}',
      '#admin-player-analytics .apa-section{margin:16px 0 7px;font-size:13px;font-weight:800;color:#dcc18c}',
      '#admin-player-analytics .apa-chart{display:flex;align-items:end;gap:8px;height:112px;padding:13px 7px 0;background:#100f0d;border:1px solid rgba(216,177,93,.14);border-radius:9px}',
      '#admin-player-analytics .apa-barcol{min-width:0;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:end;gap:4px;height:100%}',
      '#admin-player-analytics .apa-bar{min-height:2px;width:70%;max-width:54px;background:#bd9a53;border-radius:3px 3px 0 0}',
      '#admin-player-analytics .apa-barcol small{font-size:9px;color:#968c7d;white-space:nowrap}',
      '#admin-player-analytics .apa-events{margin-top:8px;max-height:245px;overflow:auto;border:1px solid rgba(216,177,93,.13);border-radius:9px}',
      '#admin-player-analytics .apa-event{display:grid;grid-template-columns:minmax(90px,1.2fr) minmax(45px,.5fr) minmax(78px,1fr) minmax(62px,.7fr);gap:8px;padding:9px 10px;border-bottom:1px solid rgba(216,177,93,.1);align-items:center}',
      '#admin-player-analytics .apa-event:last-child{border-bottom:none}',
      '#admin-player-analytics .apa-event small{color:#928878;font-size:10px;overflow-wrap:anywhere}',
      '#admin-player-analytics .apa-defs{border-top:1px solid rgba(216,177,93,.16);margin-top:12px;padding-top:12px}',
      '#admin-player-analytics .apa-defs p{margin:5px 0}',
      '@media(max-width:520px){#admin-player-analytics .apa-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#admin-player-analytics .apa-event{grid-template-columns:minmax(85px,1fr) 42px 76px}#admin-player-analytics .apa-event small:last-child{display:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function mount() {
    if (!isAdmin()) return null;
    const uid=authUser()?.uid;if(owner&&owner!==uid)clearPrivate();owner=uid;
    const page = document.getElementById('page-admin');
    if (!page) return null;
    const exists = document.getElementById(ID);
    if (exists) return exists;
    style();
    const panel = node('section', 'glass-panel p-4 rounded-xl mb-4');
    panel.id = ID;
    panel.dataset.adminSectionTitle = '營運與玩家分析';
    panel.dataset.adminDashboard = '1';
    panel.dataset.adminSectionSummary = '首題、首三題、D1／D7、學習及多人參與';
    panel.dataset.adminSectionIcon = 'fa-chart-simple';
    panel.innerHTML = [
      '<div class="apa-head"><div><h3><i class="fa-solid fa-chart-simple"></i> 玩家事件與留存分析</h3>',
      '<span class="apa-note">台灣時間（UTC+8）・僅統計事件追蹤啟用後的資料</span></div>',
      '<div class="apa-actions"><button type="button" data-range="7" aria-pressed="true">近 7 日</button>',
      '<button type="button" data-range="30" aria-pressed="false">近 30 日</button>',
      '<button type="button" id="apa-refresh">更新</button></div></div>',
      '<p id="apa-status" class="apa-note" role="status">讀取中…</p>',
      '<div id="apa-overview" data-analytics-area="overview"></div>',
      '<div data-analytics-area="players"><h4 class="apa-section">玩家活動履歷</h4><form id="apa-player-filters" class="apa-filters">',
      '<input name="search" maxlength="100" placeholder="暱稱或 UID" aria-label="搜尋暱稱或 UID"><select name="realm" aria-label="境界"><option value="">所有境界</option></select>',
      '<select name="status" aria-label="活躍分類"><option value="">所有活躍狀態</option></select>',
      '<select name="tag" aria-label="玩家標籤"><option value="">所有標籤</option><option value="new">新玩家</option><option value="returning">回流玩家</option></select>',
      '<button type="submit">搜尋／更新</button></form><p id="apa-list-status" class="apa-note" role="status"></p><div id="apa-player-list" class="apa-player-list"></div>',
      '<div class="apa-actions"><button id="apa-prev" type="button">上一頁</button><button id="apa-next" type="button">下一頁</button></div>',
      '<section id="apa-player-detail" class="apa-detail" hidden></section></div>',
      '<div id="apa-participation" data-analytics-area="engagement"></div>',
      '<div data-analytics-area="engagement"><div class="apa-grid" id="apa-grid"></div></div>',
      '<div id="apa-modes" data-analytics-area="modes"></div>',
      '<div id="apa-learning" data-analytics-area="learning"></div>',
      '<div id="apa-learning-detail" data-analytics-area="learning"></div>',
      '<div id="apa-battle" data-analytics-area="battle"></div>',
      '<div id="apa-balance" data-analytics-area="battle"></div>',
      '<div id="apa-mode-participation" data-analytics-area="modes"></div>',
      '<div id="apa-system" data-analytics-area="system"></div>',
      '<div data-analytics-area="system" id="apa-insights"></div>',
      '<div id="apa-system-detail" data-analytics-area="system"></div>',
      '<div id="apa-economy" data-analytics-area="economy"></div>',
      '<div data-analytics-area="learning"><h4 class="apa-section">最近 7 天有效答題量（舊事件）</h4><div class="apa-chart" id="apa-chart"></div></div>',
      '<div data-analytics-area="engagement"><h4 class="apa-section">最近玩家事件（最多 25 筆）</h4><div class="apa-events" id="apa-events"></div></div>',
      '<div class="apa-defs" data-analytics-area="engagement">',
      '<p class="apa-note">首題開始率：所選期間已結束的 7／30 個台灣日曆日中，首次到訪並在當日成功顯示問道題目的瀏覽器比例；清除 Cookie 或換裝置會成為新訪客。</p>',
      '<p class="apa-note">首三題完成率：同期新建玩家帳號中，已滿首題開始後 24 小時觀察期，且在首題後 24 小時內完成 3 題的比例；略過題目不計。</p>',
      '<p class="apa-note">D1／D7：依 Firebase 帳號建立日期固定分群，第 1／7 個台灣日曆日有回訪即算留存。只使用已結束的完整觀察日（不含今天），分母另行顯示。</p>',
      '<p class="apa-note">有效答題：問道、閉關、鬥法及團本的已完成作答（以事件識別碼去重）。社交參與：成功提交鬥法或團本行動；不以開啟頁面計算。</p>',
      '<p class="apa-note">載入失敗率分開計算：最近 7 天問道題目失敗／（顯示成功＋失敗），以及已登入玩家功能模組啟動失敗／全部啟動結果；未成功進入登入流程的失敗不在後者分母。社交與 D1 的比較僅代表相關，不能推論多人玩法造成留存成長。</p>',
      '<p class="apa-note">匿名 Cookie 與已登入玩家分開計算。追蹤功能停用、封鎖請求或網路中斷會使資料低估；事件不記錄題幹、答案、Email 或 IP。歷史資料不補算。</p>',
      '</div>'
    ].join('');
    const heading = page.querySelector('h2');
    const nav=page.querySelector('#admin-dashboard-nav');
    if(nav)nav.after(panel);
    else if (heading?.nextSibling) page.insertBefore(panel, heading.nextSibling);
    else page.prepend(panel);
    panel.querySelectorAll('[data-range]').forEach(button => button.addEventListener('click', () => {
      range = Number(button.dataset.range);
      panel.querySelectorAll('[data-range]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.range) === range)));
      if(selected)void loadDetail(selected);
      balanceCache=null;balanceSeq++;balanceBusy=false;void loadBalance();learningCache=null;learningSeq++;learningBusy=false;void loadLearning();invalidateOps();void loadOps();
      void load();
    }));
    panel.querySelector('#apa-refresh').addEventListener('click', () => {balanceCache=null;balanceSeq++;balanceBusy=false;void loadBalance();learningCache=null;learningSeq++;learningBusy=false;void loadLearning();invalidateOps();void loadOps();void load();});
    const form=panel.querySelector('#apa-player-filters');
    for(const [key,label] of Object.entries(STATUS)){const option=node('option','',label);option.value=key;form.elements.status.append(option);}
    form.addEventListener('submit',e=>{e.preventDefault();listPage=0;void loadPlayers();});
    panel.querySelector('#apa-prev').addEventListener('click',()=>{listPage=Math.max(0,listPage-1);void loadPlayers();});
    panel.querySelector('#apa-next').addEventListener('click',()=>{listPage++;void loadPlayers();});
    selectArea();
    return panel;
  }
  function card(parent, label, metric, subtitle) {
    const el = node('div', 'apa-stat');
    el.append(node('div', 'apa-label', label), node('div', 'apa-number', metric), note(subtitle));
    parent.append(el);
  }
  function selectArea(){
    const panel=document.getElementById(ID),area=document.getElementById('page-admin')?.dataset.adminArea||'overview';
    if(!panel)return;
    panel.hidden=!['overview','players','engagement','modes','learning','battle','economy','system'].includes(area);
    panel.querySelectorAll('[data-analytics-area]').forEach(el=>{el.hidden=el.dataset.analyticsArea!==area;});
    if(area==='players'&&!listLoaded&&isAdmin())void loadPlayers();
    if(['modes','battle'].includes(area)&&isAdmin())void loadBalance();
    if(area==='learning'&&isAdmin())void loadLearning();
    if(['economy','system'].includes(area)&&isAdmin())void loadOps();
  }
  function bars(parent,title,rows){
    parent.append(node('h4','apa-section',title));
    if(!rows.length){parent.append(note('尚無資料'));return;}
    const max=Math.max(1,...rows.map(r=>r.count));
    for(const r of rows){
      const line=node('div','apa-hbar'),track=node('div','apa-track'),fill=node('div','apa-fill');
      fill.style.width=(r.count/max*100)+'%';track.append(fill);
      line.append(node('span','',r.label),track,node('strong','',value(r.count)));parent.append(line);
    }
  }
  const minutes=s=>s==null?'—':(s/60).toFixed(1)+' 分鐘';
  function heat(parent,data){
    parent.append(node('h4','apa-section','每週活躍時段 · 台灣時間'));
    if(!data?.sampledDays){parent.append(note('尚無分時互動樣本；不以舊登入紀錄推估。'));return;}
    const wrap=node('div','apa-heat-scroll'),grid=node('div','apa-heat');wrap.append(grid);parent.append(wrap);
    grid.append(node('span','','時間'));
    for(let h=0;h<24;h++)grid.append(node('span','',String(h).padStart(2,'0')));
    const max=Math.max(1,...data.cells.flat());
    data.cells.forEach((row,d)=>{grid.append(node('span','','一二三四五六日'[d]));row.forEach((s,h)=>{const cell=node('div','apa-heat-cell');cell.style.backgroundColor='rgba(100,190,160,'+(.10+.9*s/max)+')';cell.title='週'+'一二三四五六日'[d]+' '+h+'時：'+minutes(s);cell.setAttribute('aria-label',cell.title);grid.append(cell);});});
    parent.append(note('色深代表有效互動抽樣時長；'+data.sampledDays+' 筆玩家日樣本，未追蹤不代表沒有活動。'));
  }
  function participation(data,panel){
    const root=panel.querySelector('#apa-participation'),p=data.participation;root.replaceChildren();
    const grid=node('div','apa-grid');root.append(grid);
    for(const n of [1,7,14,30]){const r=data['d'+n];if(r)card(grid,'D'+n+' 留存',ratio(r.rate),value(r.returned)+'／'+value(r.eligible)+' 位成熟玩家');}
    if(!p)return;
    card(grid,'回流玩家（7日）',value(p.returning),'至少14個完整日未活動後回訪');
    card(grid,'新玩家（7日）',value(p.newPlayers),'註冊日已有追蹤');
    bars(root,'已追蹤玩家活躍分類',Object.entries(p.classification).map(([k,count])=>({label:STATUS[k]||k,count})));
    bars(root,'新手流失漏斗 · 同批成熟帳號',p.funnel.steps.map(x=>({label:x.label,count:x.count})));
    root.append(note('漏斗使用首題及前三題既有事件；非新手教學完成率。每階段皆為前一階段子集合。'));
    heat(root,p.heatmap);
  }
  async function adminPost(path,body){
    const user=authUser();if(!user||!isAdmin())throw Error('沒有管理員權限');
    const token=await user.getIdToken();
    if(authUser()?.uid!==user.uid||!isAdmin())throw Error('登入已變更');
    const res=await fetch('/api/admin/player-analytics/'+path,{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json().catch(()=>({}));
    if(res.status===401||res.status===403){if(authUser()?.uid===user.uid)clearPrivate();throw Error('登入或權限已失效');}
    if(!res.ok)throw Error(data.error||'資料讀取失敗');
    if(authUser()?.uid!==user.uid||!isAdmin())throw Error('登入已變更');
    return data;
  }
  function clearDetail(panel){selected=null;detailSeq++;const el=panel.querySelector('#apa-player-detail');el.hidden=true;el.replaceChildren();}
  async function loadPlayers(){
    const panel=document.getElementById(ID);if(!panel||!isAdmin())return;
    const f=panel.querySelector('#apa-player-filters'),status=panel.querySelector('#apa-list-status'),list=panel.querySelector('#apa-player-list');
    const seq=++listSeq;listLoaded=true;clearDetail(panel);list.replaceChildren();status.textContent='讀取玩家資料…';
    const input={search:f.elements.search.value,realm:f.elements.realm.value,status:f.elements.status.value,returning:f.elements.tag.value==='returning',newOnly:f.elements.tag.value==='new',page:listPage};
    try{
      const d=await adminPost('players',input);if(seq!==listSeq||!isAdmin())return;
      listPage=d.page;const realm=f.elements.realm,old=input.realm;realm.replaceChildren();const all=node('option','','所有境界');all.value='';realm.append(all);
      d.realms.forEach(r=>{const o=node('option','',r);o.value=r;realm.append(o);});realm.value=old;
      status.textContent=(d.truncated?'資料達查詢上限，僅列可取得結果。 ':'')+value(d.total)+' 位符合；第 '+(d.page+1)+'／'+Math.max(1,Math.ceil(d.total/25))+' 頁';
      panel.querySelector('#apa-prev').disabled=d.page===0;panel.querySelector('#apa-next').disabled=(d.page+1)*25>=d.total;
      for(const r of d.rows){const b=node('button','apa-player-row');b.type='button';const first=node('span');first.append(node('strong','',r.name),node('small','apa-note',r.uid));
        const second=node('span','',r.realm+' · '+STATUS[r.classification]+(r.returning?' · 回流':'')+(r.newPlayer?' · 新玩家':''));
        b.append(first,second,node('span','apa-note','近7日 '+r.active7+'天 · 30日 '+minutes(r.seconds30)));b.addEventListener('click',()=>void loadDetail(r.uid));list.append(b);}
      if(!d.rows.length)list.append(note('沒有符合條件的玩家。'));
    }catch(e){if(seq===listSeq){status.textContent=e.message;listLoaded=false;}}
  }
  async function loadDetail(uid){
    const panel=document.getElementById(ID),root=panel?.querySelector('#apa-player-detail');if(!root||!isAdmin())return;
    selected=uid;const seq=++detailSeq;root.hidden=false;root.replaceChildren(note('讀取玩家活動履歷…'));
    try{
      const d=await adminPost('player',{uid,range});if(seq!==detailSeq||!isAdmin())return;
      root.replaceChildren(node('h3','',d.name+' · '+d.realm));
      const close=node('button','','關閉履歷');close.type='button';close.addEventListener('click',()=>clearDetail(panel));root.append(close);
      const grid=node('div','apa-grid');root.append(grid);
      card(grid,'活躍狀態',STATUS[d.classification],d.lastDay?'最近 '+d.lastDay:'尚無追蹤');
      card(grid,'有效遊玩估計',minutes(d.seconds),d.from+' ～ '+d.to);
      card(grid,'活躍天數',d.active7+'／7',d.active30+'／30 日');
      card(grid,'可信作答',value(d.verifiedAnswers),'正確率 '+ratio(d.accuracy)+'；舊事件 '+value(d.legacyAnswers)+' 題（不相加）');
      card(grid,'戰鬥結算',value(d.battles),'勝利 '+value(d.wins)+' 次');
      card(grid,'多人副本',value(d.dungeonStarts)+' 次開始',value(d.dungeonExits)+' 次退出／解散（非戰敗）');
      card(grid,'回流狀態',d.returning?'近期回流':'未觀察到回流',d.returnDays.join('、')||'最近7日');
      if(d.truncated)root.append(note('資料達查詢上限，履歷與統計可能不完整。'));
      bars(root,'每日有效遊玩分鐘（僅有抽樣的日期）',d.daily.filter(r=>r.seconds!==null).map(r=>({label:r.day.slice(5),count:Math.round(r.seconds/60*10)/10})));
      heat(root,d.heatmap);
      if(d.learning){learningTrend(root,d.learning.trend);learningBreakdown(root,'個別玩家每日分難度進步曲線',d.learning.trend);learningBreakdown(root,'個別玩家弱點候選',d.learning.weakness);root.append(note('僅本玩家的可信樣本；不是公開排行榜。'));}
      root.append(node('h4','apa-section','最近活動時間軸（最多100筆）'));
      const timeline=node('div','apa-timeline');root.append(timeline);
      for(const e of d.timeline){const at=e.at?new Date(e.at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):e.day;
        timeline.append(node('div','',at+' · '+(NAMES[e.type]||'遊戲事件')+' · '+(MODES[e.mode]||'其他')+(typeof e.correct==='boolean'?(e.correct?' · 正確':' · 錯誤'):'')+(e.outcome?' · '+({win:'勝利',loss:'失敗',draw:'平手'}[e.outcome]||'') :'')+(e.phase?' · '+({start:'集結出發',left:'主動離隊',disbanded:'隊伍解散',cancelled:'取消出發'}[e.phase]||''):'')));}
      if(!d.timeline.length)timeline.append(note('此期間沒有事件。'));
    }catch(e){if(seq===detailSeq)root.replaceChildren(note(e.message));}
  }
  function clearPrivate(){
    const panel=document.getElementById(ID);if(!panel)return;
    requestId++;listSeq++;detailSeq++;balanceSeq++;balanceCache=null;balanceBusy=false;balanceFilters={};learningSeq++;learningCache=null;learningBusy=false;learningFilters={};invalidateOps();loaded=false;listLoaded=false;listPage=0;selected=null;
    panel.remove();owner=null;
  }
  function balanceTable(parent,title,headers,rows){
    parent.append(node('h4','apa-section',title));
    if(!rows.length){parent.append(note('尚無符合條件的可信樣本。'));return;}
    const wrap=node('div','apa-balance-scroll'),table=node('table','apa-balance-table'),head=node('thead'),tr=node('tr');
    headers.forEach(h=>{const th=node('th','',h);th.scope='col';tr.append(th);});head.append(tr);table.append(head);
    const body=node('tbody');for(const row of rows){const tr=node('tr');row.forEach(x=>tr.append(node('td','',x==null?'—':x)));body.append(tr);}
    table.append(body);wrap.append(table);parent.append(wrap);
  }
  const fmt=n=>n==null?'—':value(n);
  const powerLabel=k=>({fair:'公平',free:'自由',turnBased:'回合制',realtime:'即時'})[k]||k||'—';
  function renderBalance(d){
    const root=document.getElementById('apa-balance'),modes=document.getElementById('apa-mode-participation');if(!root||!modes)return;
    root.replaceChildren();modes.replaceChildren();
    const msg=d.truncated?'資料達查詢上限；以下為部分樣本。':'來源：已提交的伺服器事件；不補算歷史。';
    modes.append(note(msg+' 分母為期間有活動或可信事件的不同帳號；各玩法可重疊。'));
    balanceTable(modes,'玩法參與（已接入）',['玩法','玩家數','參與率','可信作答','結算人次','退出'],d.modes.filter(r=>r.participants>0).map(r=>[r.label,r.participants,ratio(r.rate),r.answers,r.battles,r.exits]));
    root.append(note(msg+' 現有武器庫存為當下快照，不受歷史戰鬥篩選。'));
    const grid=node('div','apa-grid');root.append(grid);card(grid,'有詳細戰鬥樣本',value(d.coverage.selected),'全期間 '+value(d.coverage.enriched)+' 人次');card(grid,'有技能追蹤樣本',value(d.coverage.skills),'未完整技能分組 '+value(d.coverage.partial)+' 人次');card(grid,'武器庫存涵蓋',value(d.inventoryAccounts),'帳號 '+value(d.accounts)+' 人');
    const form=node('form','apa-filters'),labels={mode:'玩法',realm:'境界',dungeon:'副本',difficulty:'難度索引',stage:'關卡',powerMode:'切磋戰力模式',level:'武器等級',stars:'武器星級'};
    for(const [k,label] of Object.entries(labels)){const select=node('select');select.name=k;select.setAttribute('aria-label',label);const all=node('option','','所有'+label);all.value='';select.append(all);
      for(const v of d.options[k]||[]){const o=node('option','',k==='mode'?(MODES[v]||v):k==='powerMode'?powerLabel(v):v);o.value=v;select.append(o);}
      select.value=d.filters[k]||'';form.append(select);}
    const submit=node('button','','套用戰鬥篩選');submit.type='submit';form.append(submit);
    form.addEventListener('submit',e=>{e.preventDefault();balanceFilters=Object.fromEntries(new FormData(form));balanceCache=null;balanceBusy=false;balanceSeq++;void loadBalance();});
    root.append(form);
    balanceTable(root,'武器持有、裝備及戰鬥表現',['武器','持有數／率','裝備數／持有率','結算裝備人次','勝率','技能使用人次／率','樣本提示'],d.weapons.map(w=>[w.name,w.owned+'／'+ratio(w.ownershipRate),w.equipped+'／'+ratio(w.equipRate),w.settled,ratio(w.winRate),w.usedBattles+'／'+ratio(w.useRate),w.sampleWarning?'少於30筆':'僅描述統計']));
    root.append(note('勝率依結算時裝備計算，同場兩把武器均可計入，不代表單一武器造成勝負。使用率分母為有技能追蹤的篩選樣本。'));
    balanceTable(root,'技能施放與傷害',['技能','施放','立即造成傷害或吸收護盾的施放比例','命中次數','實扣HP','護盾吸收','每次施放平均HP傷害','消耗體力'],d.skills.map(s=>[s.name,s.casts,ratio(s.damageCastRate),s.hits,s.damage,s.absorbed,fmt(s.damagePerCast),s.stamina]));
    balanceTable(root,'即時切磋技能施放（伺服器已接受指令，不混入傷害樣本）',['技能','次數'],(d.realtimeCasts||[]).map(r=>[r.name,r.casts]));
    root.append(note('命中比例只計立即生命／護盾傷害；純輔助、延遲及控場技能不可直接比較。延遲傷害另累計於傷害量；數字為實際扣血而非技能倍率。'));
    balanceTable(root,'關卡與難度 · 已結算或退出樣本',['玩法','副本','難度','關卡','切磋模式','結束樣本','通關／勝率','失敗率','退出率','平均勝利秒數','重試樣本','平均體力'],d.stages.map(s=>[MODES[s.mode]||s.mode,s.dungeon,s.difficulty,s.stage,[s.powerMode,s.battleMode].filter(Boolean).map(powerLabel).join('／')||'—',s.attempts,ratio(s.clearRate),ratio(s.lossRate),ratio(s.exitRate),fmt(s.clearSeconds),s.retryObserved?s.retries+'／'+s.retryObserved:'—',fmt(s.meanStamina)]));
    root.append(note('未結束的戰鬥不在分母；重試為已識別的問道試煉重試，不是全玩法重試數。'));
    balanceTable(root,'敵人造成的實際傷害',['敵人種類 ID','命中','總扣血','每次平均扣血','致死次數'],d.enemies.map(r=>[r.id,r.hits,r.damage,fmt(r.damagePerHit),r.deaths]));
    balanceTable(root,'死亡原因',['原因','玩家人次'],d.causes.map(r=>[r.cause==='hazard'?'陣眼危害':r.cause==='opponent'?'對手':r.cause,r.count]));
    balanceTable(root,'切磋配對 · 戰力差距',['戰力模式','戰鬥模式','參戰人次','平均攻擊比','平均生命比','任一戰力差距≥1.5倍比例','平手率'],d.pairs.map(r=>[powerLabel(r.powerMode),powerLabel(r.battleMode),r.participants,fmt(r.meanAttackRatio),fmt(r.meanHpRatio),ratio(r.gapRate),ratio(r.drawRate)]));
    root.append(note('戰力差距為較大值除以較小值；此指標不等於配對等待時間或技術實力。'));
  }
  async function loadBalance(){
    const area=document.getElementById('page-admin')?.dataset.adminArea;
    if(!['modes','battle'].includes(area)||!isAdmin()||balanceBusy)return;
    if(balanceCache){renderBalance(balanceCache);return;}
    const seq=++balanceSeq;balanceBusy=true;
    const target=document.getElementById(area==='battle'?'apa-balance':'apa-mode-participation');
    target?.replaceChildren(note('讀取可信戰鬥樣本…'));
    try{const data=await adminPost('balance',{range,filters:balanceFilters});if(seq!==balanceSeq||!isAdmin())return;balanceCache=data;renderBalance(data);}
    catch(e){if(seq===balanceSeq)target?.replaceChildren(note(e.message));}
    finally{if(seq===balanceSeq)balanceBusy=false;}
  }
  const learningDimensions={grade:'年級',subject:'科目',publisher:'出版社／版本',chapter:'章節',concept:'標準觀念',form:'題型',difficulty:'難度'};
  const learningLabels={easy:'簡單',medium:'中等',hard:'困難','direct-application':'直接應用','inverse-reasoning':'反向推理','error-analysis':'錯誤分析','scenario-modeling':'情境建模','data-interpretation':'資料判讀',comparison:'比較','multi-step':'多步推理','concept-transfer':'觀念遷移'};
  const learningName=v=>learningLabels[v]||v;
  const learningRows=rows=>rows.map(r=>[learningName(r.label),r.n,r.players,ratio(r.accuracy),r.firstN,ratio(r.firstAccuracy),r.repeatN,ratio(r.repeatAccuracy),r.timed,r.meanMs==null?'—':(r.meanMs/1000).toFixed(1)]);
  function learningTrend(root,rows){
    const data=(rows||[]).filter(r=>r.firstAccuracy!=null&&r.firstN>0);if(!data.length)return;
    const dates=[...new Set(data.map(r=>r.label.split('／')[0]))].sort();
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 235');svg.setAttribute('width','100%');svg.setAttribute('role','img');svg.setAttribute('aria-label','各難度首次觀測作答每日正確率');
    const add=(name,attrs,text)=>{const el=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!=null)el.textContent=text;svg.append(el);return el;};
    const start=Date.parse(dates[0]),span=Math.max(86400000,Date.parse(dates.at(-1))-start),x=d=>48+(Date.parse(d)-start)*528/span,y=v=>200-v*1.75;
    for(const n of [0,25,50,75,100]){add('line',{x1:48,x2:576,y1:y(n),y2:y(n),stroke:'#40514b'});add('text',{x:42,y:y(n)+4,fill:'currentColor','font-size':11,'text-anchor':'end'},n+'%');}
    dates.forEach((d,i)=>{if(i===0||i===dates.length-1||i%Math.max(1,Math.ceil(dates.length/6))===0)add('text',{x:x(d),y:219,fill:'currentColor','font-size':10,'text-anchor':'middle'},d.slice(5));});
    for(const [key,color] of [['easy','#6abda7'],['medium','#e0ca9c'],['hard','#e28b86']]){
      let prev=null;for(const d of dates){const row=data.find(r=>r.label===d+'／'+key);if(!row){prev=null;continue;}const point=[x(d),y(row.firstAccuracy)];if(prev&&Date.parse(d)-Date.parse(prev.day)===86400000)add('line',{x1:prev.x,y1:prev.y,x2:point[0],y2:point[1],stroke:color,'stroke-width':2});const dot=add('circle',{cx:point[0],cy:point[1],r:3,fill:color});const label=document.createElementNS(ns,'title');label.textContent=d+' '+learningName(key)+' '+row.firstAccuracy+'%（'+row.firstN+'題）';dot.append(label);prev={day:d,x:point[0],y:point[1]};}
    }root.append(svg,note('綠：簡單　金：中等　紅：困難；無樣本日不連線。詳細題數見下表。'));
  }
  function learningBreakdown(root,title,rows){
    balanceTable(root,title,['分類','作答','玩家','正確率','首次觀測','首次正確率','重複','重複正確率','時間樣本','平均秒數'],learningRows(rows||[]));
  }
  function renderLearning(d){
    const root=document.getElementById('apa-learning-detail');if(!root)return;
    root.replaceChildren();const l=d.learning;
    root.append(note((d.truncated?'資料達查詢上限，統計不完整。 ':'')+'僅採可信作答；聚合分類至少5位不同玩家，不足不公開。首次為所選期間首次觀測，不是終身首次；時間含預載等待。'));
    const grid=node('div','apa-grid');root.append(grid);
    card(grid,'可信作答總數',fmt(l.verified),'伺服器結算；所選期間（小樣本隱藏）');
    card(grid,'一般問道已驗證提交',fmt(l.signedSubmissions),'非權威獎勵結算；正確率 '+ratio(l.signedSubmissionAccuracy)+'；不與可信作答相加');
    card(grid,'有分類資料的作答',fmt(l.covered?.n),'符合篩選條件');
    card(grid,'首次觀測正確率',ratio(l.covered?.firstAccuracy),fmt(l.covered?.firstN)+' 次');
    card(grid,'重複作答正確率',ratio(l.covered?.repeatAccuracy),fmt(l.covered?.repeatN)+' 次');
    const form=node('form','apa-filters');
    for(const [k,label] of Object.entries(learningDimensions)){const select=node('select');select.name=k;select.setAttribute('aria-label',label);const all=node('option','','所有'+label);all.value='';select.append(all);
      for(const v of l.options[k]||[]){const option=node('option','',learningName(v));option.value=v;select.append(option);}select.value=l.filters[k]||'';form.append(select);}
    const apply=node('button','','套用學習篩選');apply.type='submit';form.append(apply);
    form.addEventListener('submit',e=>{e.preventDefault();learningFilters=Object.fromEntries(new FormData(form));learningCache=null;learningBusy=false;learningSeq++;void loadLearning();});root.append(form);
    for(const [k,label] of Object.entries(learningDimensions))learningBreakdown(root,label+'表現',l.byDimension[k]);
    learningBreakdown(root,'固定知識點表現（多標籤可重疊）',l.points);
    learningBreakdown(root,'弱點候選（首次觀測至少10題且低於60%）',l.weakness);
    learningTrend(root,l.trend);
    learningBreakdown(root,'每日分難度學習趨勢',l.trend);
    root.append(note('同難度、首次觀測是描述性比較，不能證明學習因果。出版社與章節僅在官方教材唯一對應時顯示。'));
    const quality=d.quality;
    balanceTable(root,'歷史題目品質 · 已記錄的不同題目',['難度','已記錄題目','AI審核確認有誤','確認比例'],Object.entries(quality.byDifficulty||{}).map(([k,v])=>[learningName(k),v.generated,v.confirmed,ratio(v.rate)]));
    root.append(note('此表為原品質系統累計值，非期間統計；AI 確認不是人工證明。'));
    const opLabels={generation:'出題',helper:'問道助手',report:'錯題回報'};
    for(const o of d.operations){
      balanceTable(root,opLabels[o.kind]+' · 請求結果',['指標','數值'],[['已觀測請求',o.total],['平均回應毫秒',fmt(o.meanMs)],...Object.entries(o.counts).map(([k,v])=>[k,v]),...(o.kind==='generation'?[['已辨識來源的快取命中比例',ratio(o.cacheHitRate)],['來源分母',o.cacheDenominator]]:[])]);
      if(o.source.length)bars(root,opLabels[o.kind]+'來源',o.source.map(x=>({label:x.key,count:x.count})));
      if(o.issues.length)bars(root,opLabels[o.kind]+'問題類型',o.issues.map(x=>({label:x.key,count:x.count})));
    }
    root.append(note('生成時間為請求端到端服務時間，非純模型推理；助手使用量與成功率不代表學習成效；診斷問題不是已確認錯題。'));
    const cov=d.referenceCoverage;
    const cg=node('div','apa-grid');root.append(cg);card(cg,'已索引參考觀念',fmt(cov.indexedGroups),'以索引檔案分組');card(cg,'有人類核准原題的觀念',fmt(cov.coveredGroups),'已核准 '+fmt(cov.approvedQuestions)+' 題');
    balanceTable(root,'人工參考題庫覆蓋（不含生成題）',['年級','科目','已索引觀念','已核准覆蓋','已核准題數','覆蓋比例'],cov.rows.map(r=>[r.grade,r.subject,r.groups,r.covered,r.approved,ratio(r.rate)]));
    root.append(note('分母僅為現有索引的觀念檔案，不代表全課綱；核准須通過既有來源及權利政策。'));
  }
  async function loadLearning(){
    if(document.getElementById('page-admin')?.dataset.adminArea!=='learning'||!isAdmin()||learningBusy)return;
    if(learningCache){renderLearning(learningCache);return;}
    const seq=++learningSeq;learningBusy=true;const root=document.getElementById('apa-learning-detail');root?.replaceChildren(note('讀取學習及題庫統計…'));
    try{const data=await adminPost('learning',{range,filters:learningFilters});if(seq!==learningSeq||!isAdmin())return;learningCache=data;renderLearning(data);}
    catch(e){if(seq===learningSeq)root?.replaceChildren(note(e.message));}finally{if(seq===learningSeq)learningBusy=false;}
  }
  const resourceLabels={gold:'金幣／靈石',cultivation:'修為',materials:'材料（件）',tickets:'武器副本券',fragments:'煉器碎片',artifacts:'法寶（件）',weapons:'兵器（把）'};
  const sourceLabels={trial:'問道試煉',weaponDungeon:'武器副本',duel:'鬥法',dungeon:'多人副本',raid:'團本',quest:'任務',meditation:'閉關',meditationCoop:'好友共修',dismantle:'分解',answer:'答題',enlightenment:'悟道',weaponEntry:'副本入場',weaponRefill:'副本券補發',vocabulary:'每日單字',questionCompensation:'錯題補償',legacyDuel:'舊版鬥法入帳'};
  function invalidateOps(){opsSeq++;opsCache.clear();opsBusy.clear();}
  function renderEconomy(root,d){
    root.replaceChildren();root.append(note((d.truncated?'資料達查詢上限，僅為部分樣本。 ':'')+'資源流水只含已接入且提交成功的伺服器交易；未接入的來源不可視為零。資產為當下快照，不隨日期篩選改變。'));
    const grid=node('div','apa-grid');root.append(grid);
    card(grid,'已記錄資源交易',value(d.events),'近'+range+'日');
    card(grid,'市集成交筆數',value(d.market.sales),'歷史儲存紀錄，非新增貨幣');
    card(grid,'市集成交金額',value(d.market.volume),'雙方轉移，不計產出');
    card(grid,'同品項價格變動',ratio(d.market.priceChange),'前後半段各至少5筆，同品項 '+value(d.market.matchedItems)+' 種');
    balanceTable(root,'資源產出／消耗／淨流量',['資源','觀測筆數','產出','消耗','淨變動'],d.flows.map(r=>[resourceLabels[r.resource],r.observations,fmt(r.produced),fmt(r.consumed),fmt(r.net)]));
    balanceTable(root,'資源來源及用途',['來源','資源','交易筆數','產出','消耗'],d.sources.flatMap(s=>s.flows.filter(r=>r.observations).map(r=>[sourceLabels[s.source]||s.source,resourceLabels[r.resource],r.observations,fmt(r.produced),fmt(r.consumed)])));
    balanceTable(root,'每日資源流量',['日期','資源','產出','消耗','淨變動'],d.daily.flatMap(x=>x.flows.filter(r=>r.observations).map(r=>[x.day,resourceLabels[r.resource],fmt(r.produced),fmt(r.consumed),fmt(r.net)])));
    balanceTable(root,'玩家資產分布（不含管理員）',['資源','觀測帳號','總量','中位數','第90百分位'],d.assets.map(r=>[resourceLabels[r.resource],r.samples,fmt(r.total),fmt(r.median),fmt(r.p90)]));
    for(const r of d.assets.filter(x=>x.bands.some(b=>b.count!=null)))bars(root,resourceLabels[r.resource]+'資產級距（不足5人隱藏）',r.bands.filter(b=>b.count!=null).map(b=>({label:b.max==null?b.min+' 以上':b.min+' ～ '+(b.max-1),count:b.count})));
    balanceTable(root,'玩家市集流通',['類別','成交筆數','成交金額'],d.market.types.map(r=>[({material:'材料',artifact:'法寶',recipe:'配方'})[r.type],r.sales,r.volume]));
    root.append(note('期間刊登 '+value(d.market.listed)+' 筆；同期間成交 '+value(d.market.soldFromListed)+' 筆；售出比例 '+ratio(d.market.sellThrough)+'。以儲存的刊登狀態為準，不等同商店購買率；D1 市集寫入目前停用。價格變動不是全面通膨率。'));
    balanceTable(root,'伺服器武器掉落觀測',['來源','觀測次數','掉落次數','觀測比例'],d.drops.map(r=>[sourceLabels[r.source],r.rolls,r.drops,ratio(r.rate)]));
    for(const r of d.drops)if(r.items.length)bars(root,(sourceLabels[r.source]||r.source)+'掉落武器',r.items.map(i=>({label:i.name,count:i.count})));
    root.append(note('只含已記錄的獎勵機會（含保底及新手贈予），不等同設定機率。已接入的副本券補發僅計實際保存的補發；尚未接入的法寶抽取、商店購買與客戶端資源異動不推估。副本券存量只計已保存數量，不預先補發。'));
  }
  function renderSystem(root,d){
    root.replaceChildren();const p=d.process;
    root.append(note((d.truncated?'部分樣本。 ':'')+'API、AI、資料庫計數為本程序啟動至今；非跨實例、非7／30日歷史。裝置與出題事件使用所選日期。'));
    const grid=node('div','apa-grid');root.append(grid);
    card(grid,'目前資料後端',d.backend,'僅伺服器判定');
    card(grid,'營運警示',value(p.alerts.length),'預設至少20筆樣本');
    card(grid,'有效 Buffer 文件',value(d.buffer.active),'未過期 '+value(d.buffer.items)+' 題；最多100份文件');
    card(grid,'程序記憶體',fmt(Math.round(p.memory.rss/1048576))+' MB','RSS；非玩家裝置記憶體');
    balanceTable(root,'API 服務效能',['功能','請求','5xx／失敗','4xx','中斷','平均ms','P95上界ms'],p.api.map(r=>[r.label,r.calls,r.failures,r.clientErrors,r.aborted,fmt(r.meanMs),fmt(r.p95Ms)]));
    balanceTable(root,'管理查詢資料庫樣本',['後端','查詢','失敗','平均ms','P95上界ms'],p.database.map(r=>[r.label,r.calls,r.failures,fmt(r.meanMs),fmt(r.p95Ms)]));
    balanceTable(root,'D1 Gateway 實際用量',['分類','呼叫','讀取列','寫入列','SQL敘述','錯誤','耗時ms'],Object.entries(p.d1.counters).filter(([k])=>k==='gateway:all').map(([k,r])=>[k,r.calls,r.rowsRead,r.rowsWritten,r.statements,r.errors,r.ms]));
    balanceTable(root,'D1 功能用量（本程序）',['功能','批次觸及','已知讀取列','已知寫入列','SQL敘述','失敗敘述','缺少列數 metadata','交易重試'],Object.entries(p.d1.counters).filter(([k])=>k.startsWith('gateway-feature:')).map(([k,r])=>[k.slice(16),r.calls,r.rowsRead,r.rowsWritten,r.statements,r.errors,r.metadataMissing??'—',p.d1.counters['transaction-retry:'+k.slice(16)]?.retries??0]));
    root.append(note('列數為 Worker 已回傳之 metadata，缺失或失敗不代表零費用。shared-read 為跨功能共用查詢，只計一次；批次觸及數不可加總。D1 Watch 背景輪詢另列。Firebase 僅計管理查詢樣本；未接入 Cloudflare 帳單。'));
    balanceTable(root,'AI 模型用量',['模型','嘗試','失敗','平均ms','Token樣本','輸入','輸出','思考','快取','總Token','設定費率估算USD','實際成本'],p.ai.map(r=>[r.label,r.calls,r.failures,fmt(r.meanMs),r.tokenSamples,r.tokenSamples?r.input:'—',r.tokenSamples?r.output:'—',r.tokenSamples?r.thought:'—',r.tokenSamples?r.cached:'—',r.tokenSamples?r.totalTokens:'—',r.estimatedCostUsd==null?'—':r.estimatedCostUsd.toFixed(6),'未接入帳單']));
    root.append(note('僅在伺服器設定費率且該模型每次嘗試皆有Token資料時估算；不含帳單折扣、搜尋、儲存或稅金。'));
    const o=d.operations.find(x=>x.kind==='generation');if(o)card(grid,'已辨識來源快取命中',ratio(o.cacheHitRate),'分母 '+value(o.cacheDenominator)+' 次');
    balanceTable(root,'裝置載入觀測（前端自報）',['瀏覽器','裝置','樣本','失敗','失敗率','平均載入ms'],d.devices.map(r=>[r.browser==='safari'?'Safari':'其他',r.kind,r.samples,r.failures,ratio(r.samples?100*r.failures/r.samples:null),fmt(r.meanMs)]));
    root.append(note('瀏覽器粗分類及載入時間為前端診斷，非可信績效數據；未登入或無法送出事件的故障未涵蓋。'));
    balanceTable(root,'異常警示（非自動處分）',['服務','項目','原因','值','樣本'],p.alerts.map(r=>[r.kind,r.label,r.reason==='error-rate'?'失敗率≥5%':'P95≥5000ms',r.reason==='error-rate'?r.value+'%':r.value+' ms',r.samples]));
    if(!p.alerts.length)root.append(note('目前未觀測到達門檻的警示，不代表服務一定正常。'));
  }
  async function loadOps(){
    const area=document.getElementById('page-admin')?.dataset.adminArea;if(!['economy','system'].includes(area)||!isAdmin())return;
    const root=document.getElementById(area==='economy'?'apa-economy':'apa-system-detail');if(!root||opsBusy.has(area))return;
    const render=area==='economy'?renderEconomy:renderSystem;
    if(area==='system')void loadInsights();
    if(opsCache.has(area)){render(root,opsCache.get(area));return;}
    const seq=opsSeq;opsBusy.set(area,seq);root.replaceChildren(note('讀取營運資料…'));
    try{const d=await adminPost(area,{range});if(seq!==opsSeq||!isAdmin())return;opsCache.set(area,d);render(root,d);}
    catch(e){if(seq===opsSeq)root.replaceChildren(note(e.message));}finally{if(opsBusy.get(area)===seq)opsBusy.delete(area);}
  }
  const insightCategories={engagement:'參與度',integrity:'資料／行為異常',balance:'武器平衡',dungeon:'關卡',learning:'學習',economy:'經濟',market:'交易',quality:'題庫品質',system:'服務'};
  const ci=(r,adjusted)=>r?ratio(r.rate)+'（Wilson '+ratio(r.low)+'–'+ratio(r.high)+'；n='+r.n+(adjusted?'；校正界限 '+ratio(adjusted.low)+'–'+ratio(adjusted.high):'')+'）':'—';
  const strata=a=>a.map(x=>Array.isArray(x)?x.flat().join(' / '):MODES[x]||x||'—').join(' · ');
  function renderInsights(root,d){
    root.replaceChildren();root.append(node('h3','apa-section','智慧營運與異常偵測'));
    root.append(note('本期 '+d.start+' ～ '+d.end+'（完整台灣日）；對照期自 '+d.previousStart+'。只供人工複核，不是作弊、流失或失衡的定論。'));
    if(Object.values(d.truncated||{}).some(Boolean))root.append(note('部分來源達查詢上限：'+Object.entries(d.truncated).filter(([,v])=>v).map(([k])=>k).join('、')+'；相關推論暫停。'));
    const grid=node('div','apa-grid');root.append(grid);
    card(grid,'待人工複核',value(d.alertCount),'候選訊號，非違規數');
    card(grid,'近期未回訪族群',fmt(d.active?.risk),'7–13日未觀測到活動');
    card(grid,'沉睡族群',fmt(d.active?.dormant),'至少14日未觀測到活動');
    card(grid,'回流族群',fmt(d.active?.returning),'依既有回流定義');
    const filter=node('select');filter.setAttribute('aria-label','警示類別');const all=node('option','','所有類別');all.value='';filter.append(all);
    for(const [key,label] of Object.entries(insightCategories)){const option=node('option','',label);option.value=key;filter.append(option);}
    root.append(filter);const alertRoot=node('div');root.append(alertRoot);
    const renderAlerts=()=>{alertRoot.replaceChildren();const rows=d.alerts.filter(a=>!filter.value||a.category===filter.value);
      balanceTable(alertRoot,'整合警示及建議',['分類','候選訊號','判定依據','樣本','建議人工檢查'],rows.map(a=>[insightCategories[a.category],a.title,a.detail,a.samples,a.action]));
      if(!rows.length)alertRoot.append(note('沒有達門檻的可見訊號；不能解讀為全部正常。'));};
    filter.addEventListener('change',renderAlerts);renderAlerts();
    root.append(note('稀少族群不顯示（不足5人）；不列出玩家姓名、UID或行為名單。高作答量是觀測候選，不是作弊證據。'));
    balanceTable(root,'武器差異候選（'+d.weapons.tested+' 組符合比較門檻）',['武器','固定條件','首次觀測勝率（95%區間）','比較組勝率（95%區間）','方向'],d.weapons.rows.map(r=>[r.weapon,strata(r.stratum),ci(r.observed,r.adjustedObserved),ci(r.reference,r.adjustedReference),r.direction==='high'?'偏高':'偏低']));
    balanceTable(root,'副本難度候選（'+d.stages.tested+' 組）',['固定條件','通關率（95%區間）','退出率（95%區間）','方向'],d.stages.rows.map(r=>[strata(r.stratum),ci(r.clear,r.adjustedClear),ci(r.exit,r.adjustedExit),r.direction==='low'?'通關偏低':r.direction==='high'?'通關偏高':'退出偏高']));
    balanceTable(root,'學習弱點候選（'+d.learning.tested+' 組）',['年級／科目／難度／觀念','首次觀測正確率（95%區間）'],d.learning.rows.map(r=>[strata(r.stratum),ci(r.observed,r.adjusted)]));
    root.append(note('每組至少30位不同玩家，每人只取首次觀測；武器比較組排除重疊玩家，固定境界、等級、星級、第二武器、玩法與關卡等已知條件。表內95% Wilson區間為描述性估計；警示另以各分析族群 Bonferroni–Hoeffding 同時界限判定，並非因果證明；玩家相關性仍可能造成偏差。'));
    balanceTable(root,'資源異常產出',['資源','前期每日中位數','本期每日中位數','前／本期觀測日','本期事件'],d.economy.resources.map(r=>[resourceLabels[r.resource],fmt(r.baseline),fmt(r.recent),r.baselineDays+'／'+r.recentDays,r.currentEvents]));
    balanceTable(root,'市集價格離群（非舞弊判定）',['類別','歷史單價中位數','離群單價中位數','離群筆數','比較筆數'],d.economy.trades.map(r=>[r.category,fmt(r.baseline),fmt(r.observed),r.count,r.reference]));
    balanceTable(root,'題目品質及回報',['觀測項目','數量'],[['生成請求',fmt(d.quality.generatedRequests)],['失敗請求',fmt(d.quality.failedRequests)],...d.quality.reportIssues.map(r=>[r.issue,r.count])]);
    root.append(note('新紀錄可排除已由品質系統確認的錯題；舊題雜湊未對應者無法回溯。回報事件不是獨立已確認錯題；出題成功也不等於內容正確。資源變化可能源於新接入事件而非實際通膨。'));
    balanceTable(root,'歷史趨勢（缺樣本不補零）',['日期','活躍玩家','可信作答','金幣淨流水'],d.history.map(r=>[r.day,fmt(r.active),fmt(r.answers),fmt(r.goldNet)]));
  }
  async function loadInsights(){
    const area=document.getElementById('page-admin')?.dataset.adminArea,root=document.getElementById('apa-insights');if(area!=='system'||!root||!isAdmin()||opsBusy.has('insights'))return;
    if(opsCache.has('insights')){renderInsights(root,opsCache.get('insights'));return;}
    const seq=opsSeq;opsBusy.set('insights',seq);root.replaceChildren(note('讀取異常分析…'));
    try{const d=await adminPost('insights',{range});if(seq!==opsSeq||!isAdmin())return;opsCache.set('insights',d);renderInsights(root,d);}
    catch(e){if(seq===opsSeq)root.replaceChildren(note(e.message));}finally{if(opsBusy.get('insights')===seq)opsBusy.delete('insights');}
  }
  function renderRealmGuidance(target,d){
    target.append(node('h4','apa-section','仙道晉升引導 · 觀測分析'));
    if(!d){target.append(note('尚未接入此版本資料'));return;}
    if(d.truncated){target.append(note('事件查詢已截斷，暫不計算仙道比例，請縮短期間。'));return;}
    const grid=node('div','apa-grid');target.append(grid);
    const fraction=r=>fmt(r?.n)+'／'+fmt(r?.d)+' 位';
    card(grid,'已觀測玩家',fmt(d.observed),'期間內至少一次權威任務同步');
    card(grid,'修為滿溢比例',ratio(d.full.rate),fraction(d.full)+'（有下一境界）');
    card(grid,'滿溢且未達晉升條件',ratio(d.blocked.rate),fraction(d.blocked));
    card(grid,'滿溢停滯觀測時間',d.stagnation.medianHours==null?'—':d.stagnation.medianHours+' 小時',fmt(d.stagnation.samples)+' 位樣本');
    balanceTable(target,'各境界成長漏斗 · 同批已觀測玩家',['目標境界','觀測','滿溢率','可晉升率','晉升率','可晉升轉換率','確認晉升人數','可晉升至晉升中位小時'],d.funnel.map(r=>[r.realm,fmt(r.observed),ratio(r.full.rate),ratio(r.ready.rate),ratio(r.converted.rate),ratio(r.readyConversion.rate),fmt(r.confirmedPromotions),r.readyDelay.medianHours==null?'—':r.readyDelay.medianHours]));
    balanceTable(target,'各仙道任務未完成率（已解鎖）',['境界','任務','未完成／觀測','未完成率'],d.tasks.map(r=>[r.stage,r.title,fraction(r),ratio(r.rate)]));
    balanceTable(target,'結算提醒 · 前端自報（跨裝置按帳號去重）',['類型','點擊／曝光玩家','點擊率'],d.reminders.map(r=>[({ready:'可晉升',capped:'修為滿溢',task:'任務完成'})[r.type],fraction(r),ratio(r.rate)]));
    target.append(note(d.from+' ～ '+d.to+'；採期間內最後觀測狀態，不等於全服即時狀態。停滯時間從期間首次滿溢觀測至今，可能有未觀測的變化；可晉升延遲只計同期間有前置觀測及確認晉升者。小樣本及互補小群組抑制，— 不代表零。未追蹤、未完成觀察期間及網路中斷不補算；曝光與點擊不是伺服器證明的玩家行為。'));
  }
  function renderOverview(data,panel){
    const o=data.overview;if(!o)return;
    const target=panel.querySelector('#apa-overview');target.replaceChildren();
    const grid=node('div','apa-grid');target.append(grid);
    card(grid,'近期活躍在線',value(o.online),'最近 90 秒；截至 '+new Date(o.asOf).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'}));
    grid.lastElementChild.id='apa-live-online';
    for(const [label,n,desc] of [['DAU',o.dau,'今日活躍'],['WAU',o.wau,'近 7 日活躍'],['MAU',o.mau,'近 30 日活躍'],['帳號總數',o.accounts,'現有玩家文件']])card(grid,label,n==null?'—':value(n),desc);
    card(grid,'有效遊玩估計',o.sampledPlayers?(o.seconds/3600).toFixed(1)+' 小時':'—',value(o.sampledPlayers)+' 位抽樣玩家');
    card(grid,'D1 留存',ratio(data.d1.rate),value(data.d1.eligible)+' 位成熟玩家');
    card(grid,'D7 留存',ratio(data.d7.rate),value(data.d7.eligible)+' 位成熟玩家');
    const trend=node('div','apa-trend');target.append(node('h4','apa-section','每日活躍玩家 · '+o.from+' ～ '+o.to),trend);
    const max=Math.max(1,...o.trend.map(r=>r.active));
    for(const r of o.trend){const col=node('div','apa-trend-col'),b=node('div','apa-bar');b.style.height=Math.max(1,r.active/max*82)+'px';b.title=r.day+'：'+r.active;col.append(node('small','',r.active),b,node('small','',r.day.slice(5)));trend.append(col);}
    bars(target,'境界分布（主要境界，不含真仙席位判定）',o.realms||[]);
    bars(target,'熱門玩法 · 已驗證參戰人次',o.verifiedModes.filter(r=>r.battles>0).map(r=>({label:MODES[r.key]||r.key,count:r.battles})).sort((a,b)=>b.count-a.count));
    target.append(note('活躍包含登入或事件；未接入玩法不列為零。今天尚未結束。'));
    renderRealmGuidance(target,data.realmGuidance);
    const insights=node('button','','查看智慧營運與異常偵測');insights.type='button';insights.addEventListener('click',()=>document.querySelector('#admin-dashboard-nav button[data-area="system"]')?.click());target.append(insights);
    const modes=panel.querySelector('#apa-modes');modes.replaceChildren();
    bars(modes,'舊版各玩法作答事件（非防作弊成績）',o.modes.map(r=>({label:MODES[r.key]||r.key,count:r.answers})));
    bars(modes,'新版可信作答次數',o.verifiedModes.filter(r=>r.answers>0).map(r=>({label:MODES[r.key]||r.key,count:r.answers})));
    modes.append(note('兩個來源分開，不相加；尚未覆蓋全部玩法。'));
    const learn=panel.querySelector('#apa-learning');learn.replaceChildren();const lg=node('div','apa-grid');learn.append(lg);
    card(lg,'伺服器驗證作答',value(o.answers),'目前已接入的玩法');card(lg,'可信正確率',ratio(o.answers?100*o.correct/o.answers:null),value(o.correct)+'／'+value(o.answers)+' 題');
    const battle=panel.querySelector('#apa-battle');battle.replaceChildren();const bg=node('div','apa-grid');battle.append(bg);
    card(bg,'可信戰鬥人次',value(o.battles),'每位參戰者分別計算');card(bg,'勝利人次',value(o.wins),'非武器勝率');
    bars(battle,'新接入戰鬥模式',o.verifiedModes.filter(r=>r.battles>0).map(r=>({label:MODES[r.key]||r.key,count:r.battles})));
    const sys=panel.querySelector('#apa-system');sys.replaceChildren();const sg=node('div','apa-grid');sys.append(sg);
    card(sg,'題目載入失敗率（7日）',ratio(data.loading.rate),value(data.loading.failed)+' 次');
    card(sg,'模組載入失敗率（7日）',ratio(data.loading.appRate),value(data.loading.appFailures)+' 次');
    selectArea();
  }
  function render(data) {
    const panel = document.getElementById(ID);
    if (!panel) return;
    const grid = panel.querySelector('#apa-grid');
    grid.replaceChildren();
    renderOverview(data,panel);
    participation(data,panel);
    if (data.engagement) {
      const e = data.engagement;
      card(grid, '近期活躍在線', value(e.online), '最近 90 秒收到有效互動樣本');
      card(grid, '有效遊玩估計（7 天）', e.sampledPlayers ? (e.sampledSeconds/3600).toFixed(1)+' 小時' : '—', value(e.sampledPlayers)+' 位有互動樣本的玩家');
      card(grid, '每人平均有效遊玩（7 天）', e.sampledPlayers ? (e.sampledSeconds/e.sampledPlayers/60).toFixed(1)+' 分鐘' : '—', '不含背景及長時間未互動');
      card(grid, '已驗證戰鬥結算（7 天）', value(e.verifiedBattles), '已驗證勝利 '+value(e.verifiedWins)+' 次；目前僅已接入的結算');
    }
    card(grid, '首題開始率', ratio(data.visitors.rate),
      value(data.visitors.started) + '／' + value(data.visitors.total) + ' 位新訪客');
    card(grid, '首三題完成率', ratio(data.firstThree.rate),
      value(data.firstThree.completed) + '／' + value(data.firstThree.started) + ' 位首題玩家');
    card(grid, 'D1 留存率', ratio(data.d1.rate),
      value(data.d1.returned) + '／' + value(data.d1.eligible) + ' 位成熟群組玩家');
    card(grid, 'D7 留存率', ratio(data.d7.rate),
      value(data.d7.returned) + '／' + value(data.d7.eligible) + ' 位成熟群組玩家');
    card(grid, '每週有效答題數', value(data.weekly.answers),
      '問道 ' + value(data.weekly.solo) + ' · 團本 ' + value(data.weekly.raid) + ' · 鬥法 ' + value(data.weekly.duel) + ' · 閉關 ' + value(data.weekly.meditation));
    card(grid, '社交參與率（7 天）', ratio(data.social.rate),
      value(data.social.participants) + '／' + value(data.social.active) + ' 位活躍玩家');
    card(grid, '題目載入失敗率（7 天）', ratio(data.loading.rate),
      value(data.loading.failed) + ' 次失敗／' + value(data.loading.success + data.loading.failed) + ' 次載入');
    card(grid, '功能模組載入失敗率', ratio(data.loading.appRate),
      value(data.loading.appFailures) + ' 次失敗／' + value(data.loading.appLoads) + ' 次啟動');
    card(grid, '社交玩家 D1', ratio(data.social.cohortD1Social.rate),
      '首日參與多人 ' + value(data.social.cohortD1Social.eligible) + ' 人；未參與 ' + ratio(data.social.cohortD1Other.rate));
    card(grid, '載入失敗玩家 D1', ratio(data.failureRetention.cohortD1Failure.rate),
      '首日遇過模組失敗 ' + value(data.failureRetention.cohortD1Failure.eligible) + ' 人；未遇過 ' + ratio(data.failureRetention.cohortD1Other.rate));
    const chart = panel.querySelector('#apa-chart');
    chart.replaceChildren();
    const top = Math.max(1, ...data.daily.map(d => Number(d.answers) || 0));
    data.daily.forEach(item => {
      const col = node('div', 'apa-barcol');
      const amount = Number(item.answers) || 0;
      const bar = node('div', 'apa-bar');
      bar.style.height = String(Math.max(2, amount / top * 70)) + 'px';
      bar.title = item.day + '：' + amount + ' 題';
      col.append(node('small', '', amount), bar, node('small', '', item.day.slice(5)));
      chart.appendChild(col);
    });
    const events = panel.querySelector('#apa-events');
    events.replaceChildren();
    if (!data.recentEvents.length) events.appendChild(node('p', 'apa-note', '尚無事件資料。'));
    data.recentEvents.forEach(item => {
      const row = node('div', 'apa-event');
      row.append(node('span', '', NAMES[item.type] || '遊戲事件'),
        node('small', '', MODES[item.mode] || '其他'),
        node('small', '', item.at ? new Date(item.at).toLocaleString('zh-TW', {timeZone:'Asia/Taipei', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'}) : item.day),
        node('small', '', '玩家 #' + item.player));
      events.appendChild(row);
    });
    const status = '新訪客群組：' + data.from + '～' + data.to +
      '；D1／D7 已排除未成熟群組。' +
      (data.truncated ? ' 資料量超出單次查詢上限，結果不完整，請縮短期間。' : '');
    panel.querySelector('#apa-status').textContent = status;
  }
  async function load() {
    const panel = mount();
    if (!panel || !isAdmin()) return;
    if (loading) { queued = true; requestId++; return; }
    const user = authUser(), id = ++requestId;
    loading = true;
    panel.querySelector('#apa-status').textContent = '正在彙整事件與固定玩家群組…';
    panel.querySelector('#apa-refresh').disabled = true;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/player-analytics', {
        method:'POST', cache:'no-store',
        headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + token },
        body:JSON.stringify({range})
      });
      const data = await res.json().catch(() => ({}));
      if(res.status===401||res.status===403){clearPrivate();return;}
      if (!res.ok) throw new Error(data.error || '統計服務讀取失敗：' + res.status);
      if (id !== requestId || authUser()?.uid !== user.uid || !isAdmin()) return;
      render(data); loaded = true;
    } catch (error) {
      if (id === requestId) panel.querySelector('#apa-status').textContent = error.message || '分析資料讀取失敗。';
    } finally {
      loading = false;
      panel.querySelector('#apa-refresh').disabled = false;
      if (queued) { queued = false; void load(); }
    }
  }
  let onlinePending=false;
  async function refreshOnline(){
    const page=document.getElementById('page-admin'),el=document.getElementById('apa-live-online'),user=authUser();
    if(onlinePending||!user||!isAdmin()||!el||!page||page.classList.contains('hidden')||page.dataset.adminArea!=='overview'||document.visibilityState!=='visible')return;
    onlinePending=true;
    try{
      const token=await user.getIdToken();
      const response=await fetch('/api/admin/player-analytics/online',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
      if(response.status===401||response.status===403){clearPrivate();return;}
      if(!response.ok)throw Error('online');
      const data=await response.json();
      const current=document.getElementById('apa-live-online');
      if(!current||authUser()?.uid!==user.uid||!isAdmin())return;
      current.querySelector('.apa-number').textContent=(data.truncated?'至少 ':'')+value(data.online);
      current.querySelector('.apa-note').textContent='最近 90 秒；截至 '+new Date(data.asOf).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'});
    }catch(_){if(authUser()?.uid===user.uid&&isAdmin())document.getElementById('apa-live-online')?.querySelector('.apa-note')?.replaceChildren('在線更新失敗；保留上次數字');}
    finally{onlinePending=false;}
  }
  function boot() {
    mount();
    try{onAuthStateChanged(getAuth(getApp()),u=>{if(!u||owner&&owner!==u.uid)clearPrivate();});}catch(_){}
    window.addEventListener('xiuxian:user-data-ready',()=>{if(!isAdmin())clearPrivate();});
    window.addEventListener('xiuxian:admin-area',()=>{selectArea();void refreshOnline();});
    setInterval(refreshOnline,60000);
    window.addEventListener('xiuxian:user-ready', () => { if (mount() && !loaded && !document.getElementById('page-admin')?.classList.contains('hidden')) void load(); });
    window.addEventListener('xiuxian:user-data-ready', () => { if (mount() && !loaded && !document.getElementById('page-admin')?.classList.contains('hidden')) void load(); });
    // Layouts that were already mounted may become visible after role changes.
    document.addEventListener('click', event => {
      if (event.target.closest?.('#nav-admin') && mount()) { if(!loaded)void load();else void refreshOnline(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
