import './weapon-presentation.js';
import './community-presentation.js';
import './daily-meditation-rewards.js';
import './quest-rules.js';
import './realm-guidance.js';
import './quest-path-journey.js?v=20261210-clean-home';
import './realm-icons.js';
import { authenticatedMainFetch, getMainUser } from './data/project-repository.js';

(function () {
  'use strict';
  let snapshot = null, account = '', tab = 'daily', busy = false, dirty = true, timer = null, revision = 0, applyingReward = false, loadError = '';
  let selectedStage = null, previousActiveStage = null, promoting=false, focusPathTask=null, locatePathStage=false;
  // Only the server commits balances. Optimistic task receipts must never be
  // written into the legacy player document (which is also saved by gameplay).
  let serverSnapshot = null, confirmedRevision=-1, accountEpoch=0, previousGuidance=null;
  let lastQuestReadAt=0,lastBattleReceipt='',lastQuestInput='';
  const QUEST_READ_COOLDOWN=10000;
  const questBattleOpen=()=>document.body?.classList.contains('tactical-open');
  let guidanceLedger=null;
  const reminderOutbox=new Map(),reminderSending=new Set(),presenting=new Map();
  function outboxKey(uid){return 'qingyun:realm-reminder-outbox:v1:'+uid;}
  function queuedAcks(uid){if(!reminderOutbox.has(uid)){let ids=[];try{ids=JSON.parse(window.localStorage?.getItem(outboxKey(uid))||'[]');}catch(_){}reminderOutbox.set(uid,new Set(Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&id.length<=256).slice(0,300):[]));}return reminderOutbox.get(uid);}
  function saveAcks(uid){try{window.localStorage?.setItem(outboxKey(uid),JSON.stringify([...queuedAcks(uid)]));}catch(_){} }
  async function flushReminderAcks(uid){
    if(!uid||uid!==getMainUser()?.uid||reminderSending.has(uid)||window.analyticsAccountDeletionPending)return;
    const epoch=accountEpoch;reminderSending.add(uid);
    try{for(const id of [...queuedAcks(uid)]){
      if(getMainUser()?.uid!==uid||accountEpoch!==epoch||window.analyticsAccountDeletionPending)break;
      const result=await request('/api/quests/claim',{kind:'guidance-ack',id});
      if(getMainUser()?.uid!==uid||accountEpoch!==epoch)break;
      // An invalid or obsolete gate is not retried indefinitely. Network errors retain the outbox.
      queuedAcks(uid).delete(id);saveAcks(uid);
      reminderLedger().mergeSeen(uid,result.quests?.realmReminderSeen);
    }}catch(_){}finally{reminderSending.delete(uid);}
  }
  async function requestGuidanceDisplay(id,host){
    const uid=getMainUser()?.uid,epoch=accountEpoch;
    if(!uid||uid!==account||window.analyticsAccountDeletionPending||!safeReminderContext(host)||window.navigator?.onLine===false)return {granted:false,retry:true};
    if(presenting.has(uid))return {granted:false,retry:true};
    if(peekGuidanceReminder(true,host)?.id!==id)return {granted:false};
    const token={};presenting.set(uid,token);
    try{
      const result=await request('/api/quests/claim',{kind:'guidance-present',id});
      if(getMainUser()?.uid!==uid||accountEpoch!==epoch||window.analyticsAccountDeletionPending)return {granted:false};
      reminderLedger().mergeSeen(uid,result.quests?.realmReminderSeen);
      return {granted:result.reminderGranted===true};
    }catch(_){return {granted:false,retry:true};}
    finally{if(presenting.get(uid)===token)presenting.delete(uid);}
  }
  function guidance(){
    return window.QARealmGuidance.select(serverSnapshot,{uid:getMainUser()?.uid,owner:account,fresh:confirmedRevision===revision,promoting});
  }
  function actionablePathTasks(){
    const state=guidance();
    return window.QARealmGuidance.activeTasks(serverSnapshot,state);
  }
  function reminderLedger(){
    if(!guidanceLedger){let storage;try{storage=window.localStorage;}catch(_){}guidanceLedger=window.QARealmGuidance.ledger({storage});}
    return guidanceLedger;
  }
  function acceptSnapshot(value,startedRevision){
    serverSnapshot=value;
    confirmedRevision=startedRevision;
    projectClaims();
    const current=guidance();
    if(current.kind!=='unknown'&&current.kind!=='promoting'){
      reminderLedger().mergeSeen(account,value?.realmReminderSeen);
      reminderLedger().update(account,previousGuidance,current);
      if(value?.realmReminderSeen&&queuedAcks(account).size)void flushReminderAcks(account);
      previousGuidance=current;
    }
  }
  function safeReminderContext(host){
    if(document.hidden||window.isXiuxianBattleBusy?.()||window.isSoloCultivationFeedbackActive?.()||
      document.querySelector?.('#xiuxian-story-layer,#story-modal:not([hidden]),#realm-breakthrough-feedback,#battle-result-overlay:not([hidden]),#newbie-tutorial-layer'))return false;
    const opportunity=document.querySelector?.('#opportunity-overlay');
    const confirmedOpportunity=!!(opportunity&&host&&opportunity.contains(host)&&host.closest?.('[data-realm-confirmed-settlement]'));
    if(opportunity&&!confirmedOpportunity)return false;
    const quizPage=document.querySelector?.('#page-quiz.active-page');
    const confirmedSolo=!!(quizPage&&host&&quizPage.contains(host)&&host.id==='feedback-section'&&host.hasAttribute('data-realm-confirmed-settlement')&&!host.classList.contains('hidden'));
    const adaptive=quizPage?.querySelector?.('#adaptive-game-practice');
    const confirmedAdaptive=!!(adaptive&&host&&adaptive.contains(host)&&host.hasAttribute('data-realm-confirmed-settlement'));
    if(quizPage&&!confirmedOpportunity&&!confirmedSolo&&!confirmedAdaptive)return false;
    const battle=document.querySelector?.('#tactical-combat:not([hidden])');
    if(battle&&(!host||!battle.contains(host)||!host.closest?.('[data-realm-confirmed-settlement]')))return false;
    const cave=document.querySelector?.('#dongtian-overlay');
    if(cave&&(!host||!cave.contains(host)||!host.closest?.('[data-realm-confirmed-settlement]')))return false;
    return !host||host.isConnected===true;
  }
  function peekGuidanceReminder(safe=false,host){return reminderLedger().peek(getMainUser()?.uid,guidance(),safe&&safeReminderContext(host));}
  function acknowledgeGuidanceReminder(id,safe=false,host){
    const uid=getMainUser()?.uid;
    if(!reminderLedger().acknowledge(uid,guidance(),id,safe&&safeReminderContext(host)))return false;
    queuedAcks(uid).add(id);saveAcks(uid);void flushReminderAcks(uid);return true;
  }
  const pendingClaims = new Map();
  const claimKey = (kind,q,period) => JSON.stringify([kind,q.id,period,!!q.supplemental]);
  function optimisticSnapshot(base, pending) {
    if (!base) return null;
    const view = {...base};
    const paid = (q,kind,period) => q && pending.has(claimKey(kind,q,period));
    const mark = (q,kind,period) => paid(q,kind,period) ? {...q,claimed:true,claimable:false} : q;
    for (const [field,kind,period] of [['daily','daily',base.date],['commissions','commission',base.date],['weekly','weekly',base.weeklyKey]]) {
      view[field]=(base[field]||[]).map(q=>mark(q,kind,period));
    }
    view.pathTicketRewards=[];
    const rows=base.pathRows||[base.path].filter(Boolean);
    if(rows.some(q=>!q.claimed&&paid(q,'path','path'))){
      const updated=rows.map(q=>mark(q,'path','path'));
      const next=updated.findIndex(q=>!q.claimed);
      view.pathRows=updated.map(q=>({...q,sequenceLocked:false,
        claimable:!q.claimed&&!q.locked&&q.complete}));
      view.path=view.pathRows[next]||null;
      view.pathIndex=next<0?updated.length:next;
      view.pathCompleted=updated.filter(q=>q.claimed).length;
    }
    return view;
  }
  function projectClaims(){snapshot=optimisticSnapshot(serverSnapshot,pendingClaims);}
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pathVisible = () => !!$('page-path')?.classList.contains('active-page');
  const visible = () => $('page-home')?.classList.contains('active-page') || pathVisible();
  const materialNames = { 'raid-refine-key-ii': '淬靈玄印', 'raid-refine-key-iii': '玄天道印' };
  function rewardText(reward) {
    const parts = [];
    if (reward.gold) parts.push(`${reward.gold} 靈石`);
    if (reward.cultivation) parts.push(`${reward.cultivation} 修為`);
    if (reward.weaponDungeonTicket) parts.push(`副本券 ×${reward.weaponDungeonTicket}`);
    Object.entries(reward.materials || {}).forEach(([id, count]) => parts.push(`${materialNames[id] || id} ×${count}`));
    return parts.join(' · ');
  }
  function rewardMarkup(reward) {
    return globalThis.QARewardPresentation.renderList(reward,{variant:'general',preview:true});
  }
  function status(message, reward=null, suffix='', rewardState='') {
    // The path page already has a confirmed reward popup and a completed task state.
    // Keep pending/error messages visible, but remove the redundant success footer.
    const hidePathSuccess=pathVisible()&&rewardState==='claimed';
    for (const id of ['quest-status', 'quest-spotlight-status']) if ($(id)) $(id).textContent = id==='quest-status'&&hidePathSuccess?'':message;
    const receipt=$('quest-reward-receipt');
    if(receipt){
      receipt.innerHTML=pathVisible()?'':(rewardState?globalThis.QARewardPresentation.renderStatus(rewardState):'')+(reward?globalThis.QARewardPresentation.renderList(reward,{variant:'general'}):'');
      receipt.hidden=!receipt.innerHTML;
    }
    // Keep the home receipt as a compact record after the reward popup closes.
    const home=$('quest-spotlight-status');
    if(home&&reward){
      const cards=globalThis.QARewardPresentation.renderFeedback(reward);
      if(cards)home.innerHTML='已獲得 '+cards+esc(suffix||'。');
    }
  }
  // Reuse the existing snapshot. Rendering the home card never requests data.
  function recommendedQuest() {
    if (!snapshot || account !== getMainUser()?.uid) return null;
    const candidates = [];
    const add = (quests, kind) => (quests || []).forEach(q => {
      if (q && !q.claimed && !q.locked) candidates.push({ q, kind });
    });
    add(snapshot.pathRows||[snapshot.path], 'path');
    if (snapshot.date === window.XianxiaQuestRules.dateKey()) {
      add(snapshot.daily, 'daily'); add(snapshot.commissions, 'commission');
    }
    if (snapshot.weeklyKey === window.XianxiaQuestRules.weekKey()) add(snapshot.weekly, 'weekly');
    const ready = candidates.find(({ q }) => q.claimable);
    if (ready) return ready;
    const ratio = q => Math.min(1, Math.max(0, Number(q.current) || 0) / Math.max(1, Number(q.target) || 1));
    return candidates.sort((a, b) => ratio(b.q) - ratio(a.q))[0] || null;
  }
  // 主頁左側只呈現今日實際任務；仙道由獨立入口開啟。
  function recommendedDailyQuest() {
    if (!snapshot || account !== getMainUser()?.uid ||
        snapshot.date !== window.XianxiaQuestRules.dateKey()) return null;
    const rows = [
      ...(snapshot.daily || []).map(q => ({ q, kind: 'daily' })),
      ...(snapshot.commissions || []).map(q => ({ q, kind: 'commission' }))
    ];
    const available = rows.filter(({q}) => q && !q.claimed && !q.locked);
    return available.find(({q}) => q.claimable) ||
      available.sort((a,b) => Math.min(1,Number(b.q.current||0)/Math.max(1,Number(b.q.target||1))) -
                              Math.min(1,Number(a.q.current||0)/Math.max(1,Number(a.q.target||1))))[0] || null;
  }
  function renderSpotlight() {
    const slot = $('quest-spotlight-slot'), preview = $('quest-spotlight');
    if (!slot || !preview) return;
    slot.hidden = !getMainUser()?.uid;
    const item = recommendedDailyQuest(), q = item?.q;
    const current = account === getMainUser()?.uid ? snapshot : null;
    const ready = !!q?.claimable;
    const title = q?.title || (current?.date === window.XianxiaQuestRules.dateKey() ? '今日任務皆已完成' : '查看今日任務');
    const reward = q ? [q.reward.weaponDungeonTicket ? `副本券 ×${q.reward.weaponDungeonTicket}` : '',
      rewardText({ ...q.reward, weaponDungeonTicket: 0 })].filter(Boolean).join(' · ') : '查看完整任務與獎勵';
    const progressLabel = { solo: '答對', score: '修為', battle: '鬥法', raid: '通關',
      meditation: '閉關', dongtian: '洞天', correction: '訂正', activity: '活動' }[q?.metric] || '進度';
    $('quest-spotlight-kind').textContent = ready ? '獎勵可領' : ({ path: '仙道任務', daily: '日常任務', commission: '宗門委託', weekly: '每週任務' }[item?.kind] || '修行任務');
    $('quest-spotlight-title').textContent = title;
    $('quest-spotlight-progress').textContent = q ? (ready ? '✓ 已完成' : `${progressLabel} ${q.current}／${q.target}`) : '';
    // Visual only: same current-account structured record, never parse text.
    const meter=preview.querySelector?.('.home-v2-quest-meter');
    if(meter){
      const known=!!q&&typeof q.current==='number'&&Number.isFinite(q.current)&&q.current>=0&&typeof q.target==='number'&&Number.isFinite(q.target)&&q.target>0;
      meter.hidden=!known;
      meter.max=known?q.target:1;
      meter.value=known?Math.min(q.current,q.target):0;
    }
    $('quest-spotlight-reward').textContent = reward;
    $('quest-spotlight-reward').title = reward;
    preview.classList.toggle('quest-spotlight-ready', ready);
    preview.setAttribute('aria-label', `${title}${q ? `，進度 ${q.current}／${q.target}` : ''}，${reward}`);
  }
  function promotionReady(){
    return guidance().ready;
  }
  function syncQuestIndicator() {
    // One authoritative flag also covers dynamically rebuilt navigation.
    const canPromote=promotionReady();
    const state=guidance();
    const signature=JSON.stringify(state);
    if(syncQuestIndicator.guidanceSignature!==signature){
      syncQuestIndicator.guidanceSignature=signature;
      if(typeof CustomEvent==='function')window.dispatchEvent?.(new CustomEvent('xiuxian:realm-guidance-updated',{detail:state}));
    }
    document.documentElement?.classList.toggle('qa-realm-promotion-ready',canPromote);
    document.documentElement?.classList.toggle('qa-realm-promotion-capped',state.kind==='capped');
    const taskRoutes=window.QARealmGuidance.taskDestinations(actionablePathTasks());
    const root=document.documentElement;
    if(root?.getAttribute&&root.getAttribute('data-realm-task-routes')!==taskRoutes.join(' '))root.setAttribute('data-realm-task-routes',taskRoutes.join(' '));
    for(const [destination,selector] of [['solo','#page-home:not([data-home-novice]) #btn-home-start'],['solo','#btn-home-free-quiz'],['trial','#page-home[data-home-novice] #btn-home-start'],['trial','#gameplay-trial-entry'],['weaponTraining','#nav-training'],['weaponDungeon','#gameplay-weapon-dungeon-entry']]){
      const entry=document.querySelector?.(selector);
      if(!entry?.setAttribute)continue;
      const active=taskRoutes.includes(destination);
      if(active)entry.setAttribute('aria-description','有未完成的仙道任務');
      else if(entry.getAttribute?.('aria-description')==='有未完成的仙道任務')entry.removeAttribute?.('aria-description');
    }
    const ready = q => q?.claimable && !q.claimed && !q.locked;
    const current = account === getMainUser()?.uid ? snapshot : null;
    const pathReady = !!current && (!!(current.pathRows||[current.path]).some(ready));
    const dailyReady = !!current && current.date === window.XianxiaQuestRules.dateKey() &&
      [...current.daily,...(current.commissions||[])].some(ready);
    const weeklyReady = !!current && current.weeklyKey === window.XianxiaQuestRules.weekKey()
      && (current.weekly||[]).some(ready);
    const available = dailyReady || weeklyReady;
    if ($('quest-ready-dot')) $('quest-ready-dot').hidden = !available;
    if ($('home-path-ready-dot')) $('home-path-ready-dot').hidden = !pathReady;
    document.querySelector?.('[data-home-action="path"]')?.setAttribute('aria-label', canPromote ? '仙道，可晉升境界' : state.kind==='capped' ? (state.needsSeat?'仙道，修為滿溢，尚需仙位':'仙道，修為滿溢，尚有仙道任務') : pathReady ? '仙道，有獎勵可領取' : '仙道');
    document.querySelector?.('[data-home-action="quest"]')?.setAttribute('aria-label', available ? '任務，有獎勵可領取' : '任務');
    for (const [key, pending] of [['path', pathReady], ['daily', dailyReady], ['weekly', weeklyReady]]) {
      if ($('quest-' + key + '-dot')) $('quest-' + key + '-dot').hidden = !pending;
      const button = $('quest-tab-' + key);
      if (pending) button?.setAttribute('aria-description', '有任務獎勵可領取');
      else button?.removeAttribute('aria-description');
    }
    $('quest-open')?.setAttribute('aria-label', available ? '任務，有獎勵可領取' : '任務');
  }
  function card(q, kind) {
    const label = q.claimed ? '已領取' : q.locked ? '尚未解鎖' : q.supplemental ? '補領副本券' : q.claimable ? '領取獎勵' : '前往修行';
    return `<article class="quest-card ${kind === 'path' ? 'quest-path-card' : ''} ${q.claimable ? 'quest-ready' : ''} ${q.claimed ? 'quest-claimed' : ''}">
      <div class="quest-card-heading"><h4>${esc(q.title)}</h4>${globalThis.QACommunityPresentation.statusMarkup(q.claimed?'complete':q.claimable?'pending':'active',q.claimed?'已完成':q.claimable?'待領獎':'進行中')}</div>
      <p>${esc(q.description)}</p>
      <div class="quest-progress-label"><span>${q.locked ? `需 ${q.minScore} 修為 · 先繼續問道修行` : '任務進度'}</span><b>${q.current} / ${q.target}</b></div>
      <div class="quest-progress" data-qy-progress="linear" role="progressbar" aria-label="${esc(q.title)}" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${q.current}"><i style="width:${Math.round(q.current / q.target * 100)}%"></i></div>
      <div class="quest-reward"><i class="fa-solid fa-gift" aria-hidden="true"></i> ${globalThis.QARewardPresentation.renderStatus(q.claimed?'claimed':q.claimable?'pending':'obtainable')} ${rewardMarkup(q.reward)}</div>
      <button type="button" data-quest-id="${esc(q.id)}" data-quest-kind="${kind}" ${q.claimed || q.locked ? 'disabled' : ''} class="quest-action ${q.claimable ? 'quest-claim' : ''}">${label}</button>
    </article>`;
  }
  function pathStageRail(groups,activeId,selectedStage,badge,state) {
    return groups.map(g=>`<button type="button" class="path-stage-node is-${state(g)}" data-path-stage="${esc(g.id)}" aria-pressed="${g.id===selectedStage}" ${g.id===activeId?'aria-current="step"':''} aria-label="${esc(g.name)}，${g.completed}/${g.rows.length} 項達標${g.claimable?`，${g.claimable} 項待領獎`:``}"><span class="path-rail-emblem">${badge(g)}${g.claimable?`<span class="path-realm-claim-dot" aria-hidden="true"></span>`:``}</span><span>${esc(g.name)}</span><small>${g.id===activeId?'當前境界':g.locked?'未解鎖':g.completed+'/'+g.rows.length+' 達標'}</small></button>`).join('');
  }
  function pathMarkup(s) {
    const {groups,activeId}=globalThis.QAPathJourney.journey(s,window.XianxiaQuestRules.PATH);
    const focused=focusPathTask&&actionablePathTasks().find(q=>q.id===focusPathTask);
    if(focused&&groups.some(g=>g.id===focused.stage))selectedStage=focused.stage;
    else if(!groups.some(g=>g.id===selectedStage)||selectedStage===previousActiveStage) selectedStage=activeId;
    previousActiveStage=activeId;
    const group=groups.find(g=>g.id===selectedStage);
    const badge=(g,large=false)=>`<span class="path-emblem${large?' path-emblem-large':''}" aria-hidden="true">${window.getRealmIconMarkup(g.realmIcon)}</span>`;
    const reserveMarkup=s.realmGate?.reserve>0&&group?.id===activeId?`<p class="path-unlock-empty">暫存修為 ${s.realmGate.reserve}</p>`:'';
    if(!group)return '<p class="quest-empty">仙道任務已全部完成。</p>';
    const state=g=>g.locked?'future':g.id===activeId?'current':g.done?'done':'future';
    const player=window.getCurrentUserData?.();
    const score=Number(player?.stats?.totalScore)||0;
    const accessScore=window.getTrainingAccessScore?.()??score;
    const modes=globalThis.QAPathJourney.unlocks(group.id,{score,accessScore:group.locked?Math.min(accessScore,group.target-1):accessScore});
    const unlockMarkup=modes.length?modes.map(m=>`<div class="path-unlock-item${m.unlocked?' is-unlocked':' is-locked'}"><i class="fa-solid fa-${m.icon}" aria-hidden="true"></i><span>${esc(m.name)}</span><small>${m.planned?'尚未推出':m.unlocked?'已開放':'未解鎖'}</small></div>`).join(''):'<p class="path-unlock-empty">此境界暫無新增玩法</p>';
    const introMarkup=modes.filter(m=>m.description).map(m=>`<p class="path-mode-intro"><strong>${esc(m.name)}</strong>：${esc(m.description)}</p>`).join('');
    const next=s.realmGate?.next;
    const earlier=actionablePathTasks().filter(row=>row.stage!==group.id&&next?.missingTasks?.some(task=>task.id===row.id));
    const earlierMarkup=group.id===activeId&&earlier.length?'<button type="button" class="path-task-jump" data-path-task-jump="'+esc(earlier[0].id)+'">查看前置未完成任務（'+earlier.length+'）</button>':'';
    const gate=guidance(),missing=gate.missingTasks||[];
    const missingMarkup=gate.kind==='unknown'?'<small>正在確認晉升條件</small>':missing.filter(row=>row.metric!=='score').map(row=>`<button type="button" class="path-task-jump" data-path-task-jump="${esc(row.id)}" ${actionablePathTasks().some(t=>t.id===row.id)?'':'disabled'}>○ ${esc(row.title)}</button>`).join('');
    const promotionMarkup=next&&group.id===s.realmGate.currentId?`<div class="path-promotion"><small>修為 ${Math.min(s.realmGate.earned,next.score)} / ${next.score} · 本階段任務 ${group.completed} / ${group.rows.length}</small><button type="button" class="${promotionReady()&&next.ready?'path-promotion-ready':''}" data-path-promote="${esc(next.id)}" ${!promotionReady()||busy||pendingClaims.size?'disabled':''}>${promoting?'晉升中…':'晉升 '+esc(next.realm)}</button>${next.needsSeat?'<small>尚須取得仙榜仙位</small>':''}<div class="path-promotion-checks">${missingMarkup}</div>${earlierMarkup}</div>`:'';
    const rail=pathStageRail(groups,activeId,selectedStage,badge,state);
    const rows=[...group.rows].sort((a,b)=>Number(a.complete||a.claimed)-Number(b.complete||b.claimed)||Number(a.locked)-Number(b.locked)).map(q=>{
      const locked=q.locked;
      const routeLabels={solo:'前往自由問道',trial:'前往問道塔',weaponTraining:'前往武器修煉',weaponDungeon:'前往武器副本'};
      const label=q.claimed?'已領取':q.realmLocked?'境界未解鎖':locked?'尚未開啟':q.claimable?'領取獎勵':q.complete?'已達標':routeLabels[q.destination]||'前往修行';
      const progress=Math.min(100,Math.max(0,Math.round(Number(q.current)/Math.max(1,Number(q.target))*100)));
      return `<article data-path-task="${esc(q.id)}" class="path-task${q.claimed?' is-done':q.claimable?' is-ready':locked?' is-locked':''}">
        <div class="path-task-copy"><h4>${esc(q.title)} <small class="path-task-state">${q.claimed?'已領獎':q.complete?'已達標':q.locked?'未解鎖':'未完成'}</small></h4><p>${esc(q.description)}</p>
        <div class="path-task-progress"><span class="path-task-track" role="progressbar" aria-label="${esc(q.title)}" aria-valuemin="0" aria-valuemax="${q.target}" aria-valuenow="${q.current}"><i style="width:${progress}%"></i></span><small>${q.current} / ${q.target}</small></div>
        <div class="path-task-rewards">${rewardMarkup(q.reward)}</div></div>
        <button class="path-task-action${q.claimable?' is-claim':''}" type="button" data-quest-kind="path" data-quest-id="${esc(q.id)}" ${q.claimed||locked||(q.complete&&!q.claimable)?'disabled':''}>${q.claimed?'<i class="fa-solid fa-check" aria-hidden="true"></i> ':locked?'<i class="fa-solid fa-lock" aria-hidden="true"></i> ':''}${label}</button></article>`;
    }).join('');
    return `<div class="path-journey"><nav class="path-stage-rail path-realm-rail" aria-label="仙道境界進程">${rail}</nav>
      <div class="path-stage-detail">
      <section class="path-stage-summary" aria-label="${esc(group.name)}階段">
        <div class="path-stage-aura" aria-hidden="true"></div>${badge(group,true)}
        <h2>${esc(group.name)}</h2><span class="path-stage-status is-${state(group)}">${group.locked?'尚未突破此境界':group.id===activeId?(promotionReady()?'突破條件已達成':guidance().kind==='unknown'?'同步晉升條件中':'當前仙道階段'):group.done?'此階段條件已達成':'後續仙道階段'}</span>
        <div class="path-unlocks"><h3>此境界解鎖玩法</h3><div class="path-unlock-grid">${unlockMarkup}</div>${introMarkup}${reserveMarkup}</div>${promotionMarkup}
      </section>
      <section class="path-stage-tasks" aria-label="階段任務"><header><h3>${esc(group.name)} · 修行任務</h3><small>${group.completed} / ${group.rows.length} 達標 · ${group.claimed} 已領獎</small>${group.id!==activeId?'<button type="button" class="path-current-jump" data-path-current>返回當前境界</button>':''}</header>${rows}
      </section></div></div>`;
  }
  function render() {
    syncQuestIndicator();
    renderSpotlight();
    if (!$('quest-content')) return;
    ['path', 'daily', 'weekly'].forEach(key => {
      const button = $('quest-tab-' + key);
      button.setAttribute('aria-selected', String(tab === key));
      button.tabIndex = tab === key ? 0 : -1;
    });
    $('quest-content').setAttribute('aria-labelledby', tab === 'path' ? 'quest-title' : 'quest-tab-' + tab);
    $('quest-refresh').disabled = false;
    $('quest-refresh').hidden = !loadError;
    $('quest-content').classList.toggle('quest-path-layout',tab === 'path');
    $('quest-note').hidden = tab === 'path';
    if(tab === 'path') $('quest-note').textContent = '';
    if (!snapshot) {
      $('quest-content').innerHTML = loadError ? '<p class="quest-empty" data-qy-state="error">任務讀取失敗，請重試。</p>' : '';
      return;
    }
    $('quest-path-count').textContent = `${snapshot.pathCompleted ?? snapshot.pathIndex} / ${snapshot.pathTotal}`;
    const available = [...snapshot.daily,...(snapshot.commissions||[])].filter(q => q.claimable).length;
    $('quest-daily-count').textContent = available ? `${available} 項待領獎` : `${[...snapshot.daily,...(snapshot.commissions||[])].filter(q => q.claimed).length} / ${snapshot.daily.length+(snapshot.commissions||[]).length}`;
    const weekly = snapshot.weekly || [];
    const weeklyReadyCount = weekly.filter(q=>q.claimable).length;
    $('quest-weekly-count').textContent = weeklyReadyCount ? `${weeklyReadyCount} 項待領`
      : `${weekly.filter(q=>q.claimed).length} / ${weekly.length}`;
    $('quest-note').textContent = tab === 'path'
      ? ''
      : tab === 'weekly'
        ? `本週 ${snapshot.weeklyKey} 起（台灣時間週一 00:00 重置）· 7 天累積，不需要天天登入。請於週末前領取已完成獎勵。`
        : `今日 ${snapshot.date} · 原有日常任務與隨機宗門委託；台灣時間每日 00:00 重置。`;
    const content = $('quest-content');
    content.classList.toggle('quest-daily-grid', tab === 'daily' || tab === 'weekly');
    const oldRail=content.querySelector('.path-stage-rail'),oldTasks=content.querySelector('.path-stage-tasks');
    const oldJourney=content.querySelector('.path-journey');
    const activeControl=document.activeElement?.closest?.('[data-path-stage],[data-quest-id],[data-path-promote],[data-path-current],[data-path-task-jump]');
    const focusAttr=activeControl&&['data-path-stage','data-quest-id','data-path-promote','data-path-current','data-path-task-jump'].find(k=>activeControl.hasAttribute(k));
    const focusValue=focusAttr&&activeControl.getAttribute(focusAttr);
    const oldSelected=oldJourney?.querySelector('[data-path-stage][aria-pressed="true"]')?.dataset.pathStage;
    const railScroll=oldRail?.scrollTop,railLeft=oldRail?.scrollLeft,taskScroll=oldTasks?.scrollTop,detailScroll=oldJourney?.querySelector('.path-stage-detail')?.scrollTop;
    content.innerHTML = tab === 'path' ? pathMarkup(snapshot) : tab === 'daily' ?
      '<div class="quest-commission-heading"><i class="fa-solid fa-scroll"></i><b>今日宗門委託</b><small>每日隨機兩項 · 額外獎勵 · 不影響原日常</small></div>' +
      (snapshot.commissions||[]).map(q => card(q,'commission')).join('') +
      '<div class="quest-commission-heading"><i class="fa-solid fa-calendar-check"></i><b>原有日常任務</b></div>' +
      snapshot.daily.map(q => card(q, 'daily')).join('')
      : tab === 'weekly' ? (snapshot.weekly||[]).map(q => card(q,'weekly')).join('')
      : '';
    if(tab==='path'){
      const rail=content.querySelector('.path-stage-rail'),tasks=content.querySelector('.path-stage-tasks');
      const journey=content.querySelector('.path-journey');
      const same=oldSelected===selectedStage&&!locatePathStage;
      if(rail){
        if(same&&railScroll!=null){rail.scrollTop=railScroll;rail.scrollLeft=railLeft||0;}
        else {const node=rail.querySelector('[aria-pressed="true"]');
          if(node){const a=node.getBoundingClientRect(),b=rail.getBoundingClientRect();rail.scrollLeft+=a.left-b.left-(rail.clientWidth-a.width)/2;rail.scrollTop+=a.top-b.top-(rail.clientHeight-a.height)/2;}}
      }
      if(tasks&&same&&taskScroll!=null)tasks.scrollTop=taskScroll;
      const detail=journey?.querySelector('.path-stage-detail');
      if(detail&&same&&detailScroll!=null)detail.scrollTop=detailScroll;
      locatePathStage=false;
      if(focusAttr&&!focusPathTask){const control=[...content.querySelectorAll('['+focusAttr+']')].find(e=>e.getAttribute(focusAttr)===focusValue&&!e.disabled);control?.focus({preventScroll:true});}
      if(focusPathTask&&guidance().kind!=='unknown'){
        const task=[...content.querySelectorAll('[data-path-task]')].find(node=>node.dataset.pathTask===focusPathTask);
        focusPathTask=null;
        if(task){task.scrollIntoView?.({block:'nearest',inline:'nearest'});task.querySelector('button:not([disabled])')?.focus({preventScroll:true});}
      }
    }
  }
  async function request(path, body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await authenticatedMainFetch(path, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), signal: controller.signal });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok !== true) throw new Error(payload.error || '任務服務暫時無法使用');
      return payload;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('任務同步逾時');
      throw e;
    } finally { clearTimeout(timeout); }
  }
  function reconcileAccount() {
    const uid = getMainUser()?.uid || '';
    if (uid !== account) { account = uid; lastQuestReadAt=0;lastBattleReceipt='';lastQuestInput='';focusPathTask=null; accountEpoch+=1; confirmedRevision=-1; previousGuidance=null; snapshot = null; serverSnapshot = null; pendingClaims.clear(); selectedStage=null; previousActiveStage=null; loadError = ''; dirty = true; status(''); render(); }
    return uid;
  }
  async function refresh(force = false) {
    const uid = reconcileAccount();
    if (!uid || busy || (!force && !dirty)) return;
    const startedRevision = revision, startedEpoch=accountEpoch;
    busy = true; dirty = false;lastQuestReadAt=Date.now();
    try {
      const result = await request('/api/quests');
      if (getMainUser()?.uid !== uid || accountEpoch!==startedEpoch || revision!==startedRevision) return;
      acceptSnapshot(result.quests,startedRevision);
      const player=window.getCurrentUserData?.();
      if(player?.stats&&result.balances?.realmDungeonGateV1){
        const changed=player.stats.realmPathImmortalReady!==result.balances.realmPathImmortalReady;
        Object.assign(player.stats,result.balances);window.refreshCultivationRealmUI?.();
        if(changed&&result.balances.realmPathImmortalReady===true)window.dispatchEvent(new Event('xiuxian:immortals-updated'));
      }
      if(loadError){loadError=''; status('');}
    } catch (e) {
      dirty = true; confirmedRevision=-1;
      if (getMainUser()?.uid === uid&&accountEpoch===startedEpoch) { loadError = e.message || '同步失敗'; status(`${e.message}，請重試。`); }
    } finally {
      busy = false; reconcileAccount(); render();
      void drainClaims();
      if (revision !== startedRevision || accountEpoch!==startedEpoch || getMainUser()?.uid !== uid) invalidate();
    }
  }
  function invalidate({urgent=false}={}) {
    reconcileAccount();
    if(!account)return;
    // Keep at most one dirty revision while idle. During an in-flight read
    // advance once to prevent a pre-mutation snapshot from becoming fresh.
    if(!dirty)revision += 1;
    dirty = true;syncQuestIndicator();
    if(document.hidden||(!urgent&&questBattleOpen()))return;
    if(timer&&!urgent)return;
    clearTimeout(timer);
    const delay=urgent||!serverSnapshot?350:Math.max(350,QUEST_READ_COOLDOWN-(Date.now()-lastQuestReadAt));
    timer=setTimeout(()=>{timer=null;if(!document.hidden&&(urgent||!questBattleOpen())&&(visible()||!serverSnapshot))void refresh();},delay);
  }
  function confirmedBattle(event){
    const d=event.detail||{};if(d.uid!==getMainUser()?.uid||d.status!=='finished')return;
    const key=String(d.roomId||'')+':'+String(d.revision??'');
    if(key===lastBattleReceipt)return;
    lastBattleReceipt=key;invalidate({urgent:true});
  }
  function confirmedPlayerChange(e){
    if(applyingReward||e.detail?.source==='quest-reward')return;
    const player=window.getCurrentUserData?.();
    const next=JSON.stringify([getMainUser()?.uid,player?.questProgress,player?.stats?.totalScore,player?.stats?.realmDungeonGateV1,player?.tacticalTrialV1]);
    if(next===lastQuestInput)return;
    lastQuestInput=next;
    if(e.detail?.source==='tactical'&&questBattleOpen()){if(!dirty)revision++;dirty=true;return;}
    invalidate();
  }
  function claim(q, kind) {
    const uid = reconcileAccount();
    if (!uid || !snapshot || !q?.claimable || q.claimed || q.locked) return;
    const date=snapshot.date, weeklyKey=snapshot.weeklyKey;
    const period=kind==='weekly'?weeklyKey:kind==='path'?'path':date;
    if((kind==='daily'||kind==='commission')&&date!==window.XianxiaQuestRules.dateKey())return void refresh(true);
    if(kind==='weekly'&&weeklyKey!==window.XianxiaQuestRules.weekKey())return void refresh(true);
    const key=claimKey(kind,q,period);
    if(pendingClaims.has(key))return;
    // Lock only this receipt, never the whole page. Independent claims queue
    // behind the current network request without blocking navigation.
    if(!serverSnapshot)return;
    pendingClaims.set(key,{uid,q,kind,date,weeklyKey,period});
    projectClaims();
    render();
    status('獎勵結算中…',null,'','settling');
    void drainClaims();
  }
  async function drainClaims(){
    if(busy||!pendingClaims.size)return;
    const [key,job]=pendingClaims.entries().next().value;
    const {uid,q,kind,date,weeklyKey,period}=job;
    if(uid!==getMainUser()?.uid){reconcileAccount();return;}
    busy=true;
    const startedRevision=revision,startedEpoch=accountEpoch;
    try{
      const result=await request('/api/quests/claim',{kind,id:q.id,date,weeklyKey});
      if(getMainUser()?.uid!==uid||accountEpoch!==startedEpoch||pendingClaims.get(key)!==job)return;
      pendingClaims.delete(key);
      acceptSnapshot(result.quests,startedRevision);
      const data=window.getCurrentUserData?.();
      if(data?.stats){
        Object.assign(data.stats,result.balances);
        const rank=window.getXiuxianRealmIndex?.(data.stats.totalScore);
        if(Number.isFinite(rank))data.stats.rankLevel=rank;
        data.materialSystem={...(data.materialSystem||{}),inventory:{...(data.materialSystem?.inventory||{}),...result.materials}};
        window.dispatchEvent(new CustomEvent('material-system-updated',{detail:{...data.materialSystem,questReward:true}}));
        applyingReward=true;
        try{window.updateUIStats?.();window.refreshCultivationRealmUI?.();}
        finally{applyingReward=false;}
        window.dispatchEvent(new CustomEvent('xiuxian:stats-updated',{detail:{source:'quest-reward',...result.balances,weaponDungeonTickets:result.weaponDungeonTickets}}));
        if(Number.isSafeInteger(result.weaponDungeonTickets))window.dispatchEvent(new CustomEvent('xiuxian:weapon-dungeon-tickets',{detail:{uid,tickets:result.weaponDungeonTickets}}));
      }
      // Never celebrate an optimistic claim, a duplicate response, or a stale account.
      const reward=result.awarded?result.reward:null;
      if(reward){
        status('已獲得 '+rewardText(reward)+'。',reward,'。','claimed');
        const presentation=globalThis.QARewardPresentation;
        const options={uid,receiptId:JSON.stringify(['quest',kind,q.id,period,!!q.supplemental]),
          reward,important:false,isCurrent:()=>getMainUser()?.uid===uid&&accountEpoch===startedEpoch};
        try{
          // Task claims share the queued receipt.
          const kicker=({path:'仙道任務',daily:'日常任務',weekly:'每週任務',commission:'宗門委託'})[kind]||'修行任務';
          if(!presentation.showQueued({...options,kicker,title:'任務獎勵入袋',subtitle:q.title,
            focusTarget:()=>pathVisible()?$('quest-atlas-open'):$('quest-dialog')?.open?$('quest-tab-'+kind.replace('commission','daily')):document.querySelector('.sect-lobby-shortcuts [data-sect-destination="sect"]')||$('quest-open'),
            target:()=>$('quest-dialog')?.open||pathVisible()?$('quest-title'):$('quest-spotlight')}))presentation.celebrate(options);
        }catch(error){console.warn('[Quest] reward presentation unavailable:',error);}
      }else status('獎勵已領取，已同步最新資料。',null,'','claimed');
    }catch(e){
      if(getMainUser()?.uid===uid&&accountEpoch===startedEpoch&&pendingClaims.get(key)===job){
        pendingClaims.delete(key);projectClaims();
        loadError=e.message||'任務領獎失敗';dirty=true;confirmedRevision=-1;
        status(loadError+'，請重試。',null,'','unconfirmed');
      }
    }finally{
      busy=false;reconcileAccount();render();
      if(pendingClaims.size)void drainClaims();
      else if(dirty&&!loadError)void refresh();
    }
  }
  async function promoteRealm(target){
    const uid=reconcileAccount();
    const state=guidance();
    if(!uid||busy||promoting||pendingClaims.size||!state.ready||state.targetId!==target)return;
    const startedRevision=revision,startedEpoch=accountEpoch;
    busy=true;promoting=true;render();
    try{
      const result=await request('/api/quests/claim',{kind:'promote',id:target});
      if(getMainUser()?.uid!==uid||accountEpoch!==startedEpoch)return;
      if(result.promotion?.from!==state.currentId||result.promotion?.to!==target||result.quests?.realmGate?.currentId!==target||!Number.isFinite(result.balances?.totalScore))throw new Error('晉升結果尚未確認');
      const data=window.getCurrentUserData?.();
      if(data?.stats){
        Object.assign(data.stats,result.balances);
        const rank=window.getXiuxianRealmIndex?.(data.stats.totalScore);
        if(Number.isFinite(rank))data.stats.rankLevel=rank;
        window.showPathRealmPromotion?.(result.promotion.from,result.promotion.to,{uid,summary:result.promotionSummary});
        window.updateUIStats?.();window.refreshCultivationRealmUI?.();
        window.dispatchEvent(new CustomEvent('xiuxian:stats-updated',{detail:{source:'quest-reward',...result.balances}}));
      }
      promoting=false;acceptSnapshot(result.quests,startedRevision);selectedStage=result.promotion.to;locatePathStage=true;status('');
    }catch(e){if(getMainUser()?.uid===uid&&accountEpoch===startedEpoch){status(e.message||'晉升失敗，請重試。');dirty=true;confirmedRevision=-1;}}
    finally{busy=false;promoting=false;reconcileAccount();render();if(pendingClaims.size)void drainClaims();else if(dirty)void refresh(true);}
  }
  function go(destination, q = {}) {
    const actions = {
      scope: () => { window.switchToPage?.('page-settings'); window.openCurriculumStudio?.(); },
      solo: () => { if(window.startFreeQuizFlow)void window.startFreeQuizFlow();else status('自由問道尚未載入，請稍後再試。'); },
      trial: () => { void window.startQuizFlow?.(true); },
      weaponTraining: () => { if(window.openWeaponTraining)void window.openWeaponTraining();else $('nav-training')?.click(); },
      weaponDungeon: () => { void window.openWeaponDungeons?.(); },
      meditation: () => { void window.openDailyMeditation?.(); },
      enlightenment: () => { window.dispatchEvent(new CustomEvent('xiuxian:enlightenment-open')); },
      battle: () => { void window.startBattleMatchmaking?.(); },
      dongtian: () => { window.openDongtianPanel?.(); }
    };
    actions[destination]?.();
  }
  function mount() {
    if ($('quest-panel')) return;
    const entry = $('quest-open');
    if (!entry) return;
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/styles/quest-system.css?v=20261210-compact-quest'; document.head.append(link);
    const dialog = document.createElement('dialog'); dialog.id = 'quest-dialog'; dialog.className = 'quest-dialog'; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', 'quest-title');
    const panel = document.createElement('section'); panel.id = 'quest-panel'; panel.className = 'quest-panel'; panel.setAttribute('aria-label', '修行任務');
    panel.innerHTML = `<header class="quest-heading"><div><h3 id="quest-title">修行任務</h3></div><div class="quest-heading-actions"><button type="button" id="quest-atlas-open" class="quest-atlas-open" hidden><i class="fa-solid fa-book-open" aria-hidden="true"></i> 境界圖錄</button><button type="button" id="quest-refresh" hidden aria-label="重試任務">重試</button><button type="button" id="quest-close" data-sect-back-source="route" aria-label="關閉任務">✕</button></div></header>
      <div class="quest-tabs" role="tablist" aria-label="任務類別"><button id="quest-tab-path" type="button" role="tab" aria-controls="quest-content" aria-selected="false" tabindex="-1" hidden>仙道 <span id="quest-path-count"></span><span id="quest-path-dot" class="quest-tab-dot" hidden aria-hidden="true"></span></button><button id="quest-tab-daily" type="button" role="tab" aria-controls="quest-content" aria-selected="true">日常 <span id="quest-daily-count"></span><span id="quest-daily-dot" class="quest-tab-dot" hidden aria-hidden="true"></span></button><button id="quest-tab-weekly" type="button" role="tab" aria-controls="quest-content" aria-selected="false" tabindex="-1">每週 <span id="quest-weekly-count"></span><span id="quest-weekly-dot" class="quest-tab-dot" hidden aria-hidden="true"></span></button></div>
      <div class="quest-scroll" tabindex="0" role="region" aria-label="任務清單，可捲動"><p id="quest-note" class="quest-note"></p><div id="quest-content" role="tabpanel" aria-labelledby="quest-tab-daily"></div><p id="quest-status" role="status" aria-live="polite"></p><div id="quest-reward-receipt" hidden></div></div>`;
    dialog.append(panel); document.body.append(dialog);
    const pathEntry = document.querySelector('[data-home-action="path"]');
    const taskEntry = document.querySelector('[data-home-action="quest"]');
    const pathPage = $('page-path');
    let pathMode = false;
    function updateExpanded() {
      entry.setAttribute('aria-expanded', String(dialog.open && !pathMode));
      taskEntry?.setAttribute('aria-expanded', String(dialog.open && !pathMode));
      pathEntry?.setAttribute('aria-current', pathVisible() ? 'page' : 'false');
    }
    function openView(mode,taskId=null) {
      pathMode = mode === 'path';
      tab = pathMode ? 'path' : 'daily';
      if(pathMode){
        if(dialog.open)dialog.close();
        pathPage?.append(panel);
        window.switchToPage?.('page-path');
      }else{
        dialog.append(panel);
      }
      selectedStage=null;previousActiveStage=null;locatePathStage=pathMode;focusPathTask=pathMode&&typeof taskId==='string'?taskId:null;
      $('quest-title').textContent = pathMode ? '仙道' : '修行任務';
      panel.setAttribute('aria-label', pathMode ? '仙道任務' : '修行任務');
      $('quest-tab-path').hidden = !pathMode;
      $('quest-tab-daily').hidden = pathMode;
      $('quest-tab-weekly').hidden = pathMode;
      $('quest-atlas-open').hidden = !pathMode;
      if (!pathMode && !dialog.open) dialog.showModal();
      updateExpanded();
      panel.querySelector('.quest-scroll').scrollTop = 0;
      status(''); reconcileAccount(); render(); void refresh();
    }
    entry.addEventListener('click', () => openView('tasks'));
    window.openCultivationPathQuests = taskId => openView('path',taskId);
    function exitView(){
      if(pathVisible())window.switchToPage?.('page-home');
      else if(dialog.open)dialog.close();
    }
    $('quest-atlas-open').addEventListener('click', () => {
      exitView();
      $('xiuxian-path')?.click();
    });
    $('quest-close').addEventListener('click', exitView);
    dialog.addEventListener('close', updateExpanded);
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    const selectTab = key => {
      if (pathMode ? key !== 'path' : key === 'path') return;
      tab = key; render(); panel.querySelector('.quest-scroll').scrollTop = 0; void refresh();
    };
    ['path', 'daily', 'weekly'].forEach(key => $('quest-tab-' + key).addEventListener('click', () => selectTab(key)));
    panel.querySelector('.quest-tabs').addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const tabs=pathMode?['path']:['daily','weekly'],index=tabs.indexOf(tab);
      e.preventDefault(); selectTab(e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs.at(-1)
        : tabs[(index+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length]);
      $('quest-tab-' + tab).focus();
    });
    $('quest-refresh').addEventListener('click', () => { void refresh(true); });
    $('quest-content').addEventListener('click', e => {
      if(e.target.closest('[data-path-current]')&&tab==='path'){selectedStage=null;focusPathTask=null;locatePathStage=true;render();return;}
      const jump=e.target.closest('[data-path-task-jump]');
      if(jump&&tab==='path'&&actionablePathTasks().some(row=>row.id===jump.dataset.pathTaskJump)){focusPathTask=jump.dataset.pathTaskJump;render();return;}
      const stage=e.target.closest('[data-path-stage]');
      if(stage&&tab==='path'&&snapshot){focusPathTask=null;selectedStage=stage.dataset.pathStage;render();$('quest-content').querySelector('[data-path-stage][aria-pressed="true"]')?.focus({preventScroll:true});return;}
      const promotion=e.target.closest('[data-path-promote]');
      if(promotion){if(!promotion.disabled)void promoteRealm(promotion.dataset.pathPromote);return;}
      const b = e.target.closest('[data-quest-id]');
      if (!b || b.disabled || !snapshot) return;
      const kind = b.dataset.questKind;
      const q = kind === 'path' ? (snapshot.pathRows||[snapshot.path]).find(q => q?.id === b.dataset.questId && !q.claimed)
        : kind === 'commission' ? (snapshot.commissions||[]).find(q=>q.id===b.dataset.questId)
        : kind === 'weekly' ? (snapshot.weekly||[]).find(q=>q.id===b.dataset.questId)
        : snapshot.daily.find(q => q.id === b.dataset.questId);
      if (!q || q.id !== b.dataset.questId || q.claimed || q.locked) return;
      if(kind==='path'&&!q.claimable&&!actionablePathTasks().some(row=>row.id===q.id)){status('仙道任務正在同步或已完成，請確認最新進度。');void refresh(true);return;}
      if (q.claimable) void claim(q, kind); else { exitView(); go(q.destination, q); }
    });
    const navigationObserver = new MutationObserver(() => {
      updateExpanded();
      if (visible()) { reconcileAccount(); void refresh(); }
      if (!$('page-home')?.classList.contains('active-page') && dialog.open) dialog.close();
    });
    for(const page of [$('page-home'),pathPage])if(page)navigationObserver.observe(page,{attributes:true,attributeFilter:['class']});
    render();
  }
  mount();
  for(const name of ['xiuxian:user-data-ready','xiuxian:user-ready'])window.addEventListener(name,()=>{reconcileAccount();if(!serverSnapshot){if(!busy)invalidate({urgent:true});}else confirmedPlayerChange({});});
  ['xiuxian:quest-progress-updated','xiuxian:enlightenment-updated','xiuxian:story-chapter-completed','xiuxian:manual-growth-updated','xiuxian:manual-battle-settled','xiuxian:manual-loot'].forEach(name=>window.addEventListener(name,()=>invalidate()));
  window.addEventListener('xiuxian:tactical-trial-updated',confirmedBattle);
  window.addEventListener('xiuxian:quest-battle-closed',()=>{if(dirty)invalidate({urgent:true});});
  window.addEventListener('material-system-updated', e => { if (!e.detail?.questReward) invalidate(); });
  window.addEventListener('xiuxian:stats-updated',confirmedPlayerChange);
  document.addEventListener('visibilitychange', () => { if (!document.hidden&&(dirty||!serverSnapshot||Date.now()-lastQuestReadAt>=300000)) invalidate(); });
  // Only invalidate at a date change, without periodic API polling.
  setInterval(() => { if (snapshot && (snapshot.date !== window.XianxiaQuestRules.dateKey() ||
      snapshot.weeklyKey !== window.XianxiaQuestRules.weekKey())) invalidate(); }, 60000);
  window.refreshCultivationQuests = () => refresh(true);
  window.getRealmUserUid = () => getMainUser()?.uid || null;
  window.getRealmGuidanceAccountEpoch=()=>accountEpoch;
  window.getRealmPromotionGuidance = guidance;
  window.getRealmActionableTasks = actionablePathTasks;
  window.isRealmGuidanceSettlementSafe = safeReminderContext;
  window.peekRealmGuidanceReminder = peekGuidanceReminder;
  window.addEventListener('online',()=>{const uid=reconcileAccount();if(uid)void flushReminderAcks(uid);invalidate();});
  window.addEventListener('storage',e=>{const uid=getMainUser()?.uid;if(uid&&e.key===outboxKey(uid)){reminderOutbox.delete(uid);void flushReminderAcks(uid);}if(uid&&e.key==='qingyun:realm-guidance:v1:'+uid){try{reminderLedger().mergeSeen(uid,JSON.parse(e.newValue||'{}').seen);}catch(_){} }});
  window.addEventListener('xiuxian:immortals-updated',invalidate);
  window.acknowledgeRealmGuidanceReminder = acknowledgeGuidanceReminder;
  window.requestRealmGuidanceDisplay = requestGuidanceDisplay;
  void refresh();
})();
