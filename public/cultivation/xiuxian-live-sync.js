// 仙途修行即時同步：收到修為變更事件後立即更新首頁面板。
(function () {
  'use strict';

  const REALMS = [
    { name: '凡人', sub: '初入仙途', need: 0 },
    { name: '煉氣', sub: '一層', need: 1 },
    { name: '煉氣', sub: '二層', need: 5 },
    { name: '煉氣', sub: '三層', need: 9 },
    { name: '煉氣', sub: '四層', need: 13 },
    { name: '煉氣', sub: '五層', need: 17 },
    { name: '築基', sub: '初期', need: 20 },
    { name: '築基', sub: '中期', need: 40 },
    { name: '築基', sub: '後期', need: 60 },
    { name: '金丹', sub: '丹成一品', need: 80 },
    { name: '元嬰', sub: '元嬰出竅', need: 120 },
    { name: '化神', sub: '神念通天', need: 240 },
    { name: '煉虛', sub: '虛空悟道', need: 480 },
    { name: '合體', sub: '天地合一', need: 840 },
    { name: '渡劫', sub: '雷劫問道', need: 1320 },
    { name: '半仙', sub: '仙門在望', need: 1920 },
    { name: '真仙', sub: '榜上仙位', need: 1920 }
  ];

  function realmFor(value) {
    let current = REALMS[0];
    for (const realm of REALMS) {
      if (value >= realm.need) current = realm;
      else break;
    }
    const index = REALMS.indexOf(current);
    return REALMS[window.limitImmortalRank(index, value, REALMS)] || current;
  }

  function nextRealm(value) {
    const current = realmFor(value);
    return REALMS[REALMS.indexOf(current) + 1] || null;
  }

  const blockedSelector='#xiuxian-story-layer,#story-modal:not([hidden]),#tactical-combat:not([hidden]),#page-quiz.active-page,#battle-result-overlay:not([hidden])';
  function blocked(){return !!(document.hidden||window.isXiuxianBattleBusy?.()||document.querySelector?.(blockedSelector));}
  const bound=new WeakSet();
  function wireShortcut(el,active,label){
    if(!el.setAttribute)return;
    if(active&&typeof window.openCultivationPathQuests==='function'){
      el.setAttribute('role','button');el.setAttribute('tabindex','0');el.setAttribute('aria-label',label);el.setAttribute('aria-controls','page-path');
    }else for(const k of ['role','tabindex','aria-label','aria-controls'])el.removeAttribute(k);
    if(bound.has(el))return;bound.add(el);
    const open=e=>{
      if(e.type==='keydown'&&!['Enter',' '].includes(e.key))return;
      if(blocked()||!['ready','capped'].includes(window.getRealmPromotionGuidance?.()?.kind)||typeof window.openCultivationPathQuests!=='function')return;
      e.preventDefault();window.openCultivationPathQuests();
    };
    el.addEventListener('click',open);el.addEventListener('keydown',open);
  }
  const setText=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  function refresh(score) {
    const value=Math.max(0,Number(score)||0),realm=realmFor(value),next=nextRealm(value);
    const scoreEl=document.getElementById('xiuxian-score'),realmEl=document.getElementById('xiuxian-realm'),subEl=document.getElementById('xiuxian-sub'),barEl=document.getElementById('xiuxian-progress'),nextEl=document.getElementById('xiuxian-next'),labelEl=document.getElementById('xiuxian-progress-label');
    if(!scoreEl||!realmEl||!subEl||!barEl||!nextEl||!labelEl)return false;
    if(typeof window.getRealmIconMarkup==='function'&&realmEl.dataset){
      if(realmEl.dataset.realm!==realm.name||!realmEl.querySelector('.realm-icon')){realmEl.dataset.realm=realm.name;realmEl.innerHTML=window.getRealmIconMarkup(realm.name)+'<span>'+realm.name+'</span>';}
    }else setText(realmEl,realm.name);
    setText(subEl,realm.sub);setText(scoreEl,`${value.toLocaleString()} 修為`);
    let percent=!next||next.name==='真仙'&&next.need<=value?100:Math.max(0,Math.min(100,(value-realm.need)/Math.max(1,next.need-realm.need)*100));
    let label=!next?'榜上有名，位列真仙':next.name==='真仙'&&value>=next.need?'半仙已成 · 爭奪真仙席位':`下一境界：${next.name} ${next.sub}`;
    let action=!next?'已成真仙':next.name==='真仙'&&value>=next.need?'需登上九州五大仙榜':`${Math.max(0,next.need-value).toLocaleString()} 修為`;
    const state=blocked()?null:window.getRealmPromotionGuidance?.();
    let kind='normal';
    if(state?.kind==='ready'||state?.kind==='capped'){
      kind=state.kind;percent=100;label='修為滿溢';
      action=kind==='ready'?'晉升'+state.targetRealm+' ›':state.needsSeat?'查看仙位條件 ›':'查看仙道任務 ›';
    }else if(state?.kind==='promoting'){kind='promoting';percent=100;label='境界晉升中';action='同步中';}
    else if(state?.kind==='unknown'&&next&&next.need-value<=1&&Number(window.getCurrentUserData?.()?.stats?.realmDungeonGateV1?.reserve)>0){kind='unknown';label='修為同步中';action='確認晉升條件';}
    barEl.style.width=percent+'%';setText(nextEl,action);setText(labelEl,label);
    const panel=document.getElementById('xiuxian-panel');if(panel?.dataset)panel.dataset.realmGuidance=kind;
    wireShortcut(nextEl,kind==='ready'||kind==='capped',label+'，'+action.replace(' ›',''));
    return true;
  }

  window.refreshXiuxianLiveSync = refresh;

  window.addEventListener('xiuxian:stats-updated', (event) => {
    const score = event.detail?.totalScore;
    if (score != null) refresh(Number(score));
  });

  window.addEventListener('xiuxian:realm-guidance-updated',()=>{const score=window.getCurrentUserData?.()?.stats?.totalScore;if(score!=null)refresh(score);});
  function boot() {
    const score = window.getCurrentUserData?.()?.stats?.totalScore;
    if (score != null) refresh(score);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
