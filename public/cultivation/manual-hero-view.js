import './weapon-presentation.js';
import {stoneCostMarkup} from './spirit-stone-ui.js?v=20261125-stone-price-art-v1';
// Phase 1 of the stamina cultivation redesign: a read-only visual
// projection of the existing, server-authoritative manual and skill data.
// Selecting a book here changes only the current view, not the learned school.
import {manualVisualState,manualSkillVisualState,renderManualVisualMilestones} from './manual-visual-progression.js';
import {manualAnticipation} from './manual-anticipation.js';
import {renderManualSkillDetail} from './manual-skill-detail-view.js?v=20261125-stone-price-art-v1';

export function renderManualHero(state, selectedBookId, { esc, bookArt, skillArt, label, totalExpForLevel, selectedSkillId=null, descriptionWithDamage=()=>'', moveIdOf=()=>null, equipped=[], attack=200, skinMarkup=()=>'' }) {
  const weaponMode=Array.isArray(state?.weaponIds);
  const owned=weaponMode&&typeof globalThis.QAManuals?.sortedOwnedWeapons==='function'
    ?globalThis.QAManuals.sortedOwnedWeapons(state.library,state.weaponIds)
    :(state?.library||[]).filter(book=>book.owned);
  const chosen=owned.find(book=>book.id===selectedBookId)
    || owned.find(book=>book.school===state?.school)
    || owned[0] || null;
  const schoolButtons=['sword','body'].map(school=>
    `<button type="button" class="manual-hero-school ${state?.school===school?'is-selected':''}"
      data-manual-school="${school}" aria-pressed="${state?.school===school}">
      <i class="fa-solid ${school==='sword'?'fa-khanda':'fa-hand-fist'}" aria-hidden="true"></i>
      ${label(school)}</button>`).join('');
  const heading=`<div class="manual-hero-top">
    <div class="manual-hero-brand"><span class="manual-hero-kicker">問道 · ${weaponMode?'兵器閣':'功法閣'}</span>
      <h2>${weaponMode?'武器修煉':'功法修煉'}</h2></div>
    <div class="manual-hero-schools" role="group" aria-label="選擇修行流派">${schoolButtons}</div>
  </div>`;
  if(!chosen) return {
    bookId:'',
    html:`<section class="manual-hero manual-hero--empty" aria-label="武器修煉">
      ${heading}<div class="manual-hero-empty-state">
        <i class="fa-solid fa-book-open" aria-hidden="true"></i>
        <strong>你的修行之路即將開始</strong>
        <p>選擇劍修或體修，即可免費習得第一件入門武器。</p>
      </div></section>`
  };

  const book=chosen;
  const tierClass=({'煉氣':'qi','築基':'foundation','金丹':'golden','元嬰':'nascent'})[book.tierRealm]||'ascended';
  const copies=esc(globalThis.QAWeaponPresentation.copiesText(book));
  const visual=manualVisualState(book);
  const growth=renderManualVisualMilestones(book,esc);
  const anticipation=manualAnticipation(book,totalExpForLevel);
  const nextNote=anticipation?
    anticipation.status==='pending'?'領悟條件待同步確認':
    '距第 '+(anticipation.targetLevel===5?'二':'三')+' 招等級門檻尚差 '+Math.max(0,anticipation.remaining).toLocaleString('zh-TW')+' EXP':
    '';
  const near=anticipation&&['near','imminent'].includes(anticipation.status);
  const fmt=value=>Math.max(0,Math.round(Number(value)||0)).toLocaleString('zh-TW');
  const maxed=Number(book.level)>=20;
  const learnedCount=book.skills.filter(skill=>skill.unlocked).length;
  const next=book.skills.find(skill=>!skill.unlocked);
  const progressLabel=maxed?'靈紋完整':
    `${fmt(book.expInLevel)} / ${fmt(book.expToNext)} EXP`;
  const damageBonus=globalThis.QAManuals.skillDamageBonus(book.level)*100;
  const bonusText=Number(damageBonus.toFixed(2)).toLocaleString('zh-TW');
  const cover=bookArt(book.id),skin=globalThis.QALaunchCelebration?.skinArt(book.id);
  const coverMarkup=weaponMode?
    globalThis.QAWeaponPresentation.artMarkup(book,{className:'manual-hero-cover',detail:true,appearance:true}):
    cover?`<img class="manual-hero-cover" src="${esc(skin||cover)}" ${skin?`data-launch-fallback="${esc(cover)}"`:''} alt="${esc(book.name)}封面" decoding="async" fetchpriority="high">`:
    '<span class="manual-hero-cover-fallback" aria-hidden="true">卷</span>';
  const steps=book.skills.map((skill,index)=>{
    const unlocked=!!skill.unlocked;
    const skillState=manualSkillVisualState(skill);
    const missing=[
      !skill.mastered?`${weaponMode?'武器':'功法'} Lv. ${skill.levelRequired}`:null
    ].filter(Boolean).join(' · ');
    const detail=unlocked?
      (weaponMode?`${fmt(skill.cost)} 體力`:`隨武器 Lv. ${fmt(book.level)} · ${fmt(skill.cost)} 體力`):
      (missing||'尚未符合解鎖條件');
    const art=skillArt(skill);
    const artMarkup=art
      ?`<img src="${esc(art)}" alt="" loading="lazy" decoding="async">`
      :'<span aria-hidden="true">✦</span>';
    return `<button type="button" class="manual-hero-step ${unlocked?'is-unlocked':'is-locked'} is-${skillState} ${next?.id===skill.id?'is-next':''} ${near&&next?.id===skill.id?'is-approaching':''}"
        data-manual-skill-visual="${skillState}"
        data-manual-jump-skill="${esc(skill.id)}" aria-expanded="${selectedSkillId===skill.id}" aria-label="查看${esc(skill.name)}，${esc(detail)}">
      ${weaponMode?`<span class="manual-hero-node-tier">第 ${index+1} 式</span>`:''}
      <span class="manual-hero-node">${artMarkup}</span>
      ${weaponMode?'':`<span class="manual-hero-node-tier">第 ${index+1} 招 · Lv. ${fmt(skill.levelRequired)}</span>`}
      <strong>${esc(skill.name)}</strong>
      <small>${weaponMode&&unlocked?'<i class="fa-solid fa-bolt" aria-hidden="true"></i> ':''}${esc(detail)}</small>
      <span class="manual-hero-node-status">${weaponMode?`<i class="fa-solid ${unlocked?'fa-circle-check':'fa-lock'}" aria-hidden="true"></i> Lv. ${fmt(skill.levelRequired)} ${unlocked?'領悟':'解鎖'}`:(unlocked?'已領悟':'武器等級未達')}</span>
    </button>`;
  }).join('');
  const upgrade=book.upgrade;
  const needGold=upgrade&&Number(state.gold||0)<Number(upgrade.gold||0);
  const action=upgrade
    ?`<button type="button" class="manual-hero-upgrade" data-manual-upgrade="${esc(book.id)}"
      ${needGold?'disabled':''} title="升至 Lv. ${fmt(upgrade.targetLevel)}，消耗 ${fmt(upgrade.gold)} 靈石${needGold?'（靈石不足）':''}">
      <i class="fa-solid fa-arrow-up-right-dots" aria-hidden="true"></i>
      ${needGold?'靈石不足 · ':''}升級 ${stoneCostMarkup(upgrade.gold)}</button>`
    :maxed?'':`<span class="manual-hero-max-level">Lv.10 後需以武器技能擊殺靈獸累積 EXP</span>`;

  const carousel=weaponMode?`<div class="manual-native-carousel">
    <button type="button" data-manual-browse-weapon="prev" aria-label="上一件武器" ${owned.length<2?'disabled':''}>‹</button>
    <strong>${globalThis.QAWeaponPresentation.refinementStars(book)}${esc(book.name)}</strong>
    <button type="button" data-manual-browse-weapon="next" aria-label="下一件武器" ${owned.length<2?'disabled':''}>›</button>
    <span class="manual-native-dots" aria-label="第 ${owned.indexOf(book)+1} 件，共 ${owned.length} 件">${owned.map(item=>'<i class="'+(item.id===book.id?'is-current':'')+'"></i>').join('')}</span>
  </div>`:'';
  // Present account totals separately from the selected weapon's contribution.
  const statCard=(icon,title,value)=>`<div class="manual-polish-stat"><i class="fa-solid ${icon}" aria-hidden="true"></i><b>${value}</b><span>${title}</span></div>`;
  const totalsMarkup=weaponMode&&state.battleMaxHp!=null?`<section class="manual-polish-totals" aria-label="當前裝備總屬性">
    <strong>當前裝備總屬性</strong><div class="manual-polish-stat-grid manual-polish-stat-grid--two">
      ${statCard('fa-khanda','總攻擊力',fmt(attack))}
      ${statCard('fa-heart','總生命值',fmt(state.battleMaxHp))}
    </div></section>`:'';
  const mastery=weaponMode?globalThis.QAWeaponPresentation.mastery(book):null;
  const weaponMasteryMarkup=weaponMode?`
    <div class="manual-polish-level"><span class="manual-hero-mastery-level">Lv. ${mastery.level}</span><span class="manual-polish-cap">/ 20</span><span class="manual-hero-mastery-status">${maxed?'靈紋完整':esc(visual.label)}</span></div>
    <div class="manual-polish-progress qy-weapon-mastery" data-qy-weapon-mastery>
      <span data-qy-progress="linear" role="progressbar" aria-label="${esc(book.name)}熟練度" aria-valuemin="0" aria-valuemax="100" ${mastery.percent===null?'aria-valuetext="熟練度尚未同步"':'aria-valuenow="'+mastery.percent+'"'}><i style="width:${mastery.percent??0}%"></i></span>
      <small>${maxed?'熟練度已達上限':mastery.percent===null?'熟練度同步中':fmt(mastery.current)+' / '+fmt(mastery.max)+' EXP'}</small>
    </div>
    <div class="manual-polish-section"><div class="manual-polish-heading"><strong>武器屬性</strong>${book.equipmentStats?`<small>${state.weaponIds.includes(book.id)?'已裝備 · 已生效':'未裝備 · 裝備後生效'}</small>`:''}</div>
      <div class="manual-polish-stat-grid ${book.equipmentStats?'':'manual-polish-stat-grid--one'}">
        ${book.equipmentStats?statCard('fa-khanda','攻擊加成','+'+fmt(book.equipmentStats.attack))+statCard('fa-heart','生命加成','+'+fmt(book.equipmentStats.maxHp)):''}
        ${statCard('fa-fire','技能傷害','+'+bonusText+'%')}
      </div>
      ${book.refinement?`<small class="manual-hero-weapon-copies">精煉 ${fmt(book.refinement)} 星 · 本武器傷害 +${globalThis.QAManuals?.refinementPercent(book.refinement)??book.refinement*5}%</small>`:''}
    </div>
    <div class="manual-polish-benefit ${maxed?'is-active':''}"><i class="fa-solid fa-star" aria-hidden="true"></i><div><strong>修煉增益</strong><small>永久修為加成 · ${maxed?'已啟用':'Lv. 20 啟用'}</small></div><b>+100%</b></div>
    <div class="manual-polish-section manual-polish-milestones"><strong>招式領悟</strong>${growth}
      <small class="manual-polish-learned">${learnedCount===book.skills.length?'三式皆已領悟':'已領悟 '+learnedCount+' / '+book.skills.length+' 式'}</small>
      ${nextNote?`<small class="manual-hero-next-inline">${esc(nextNote)}</small>`:''}
    </div>`:'';
  const masteryMarkup=`<div class="manual-hero-details">
          <div class="manual-hero-title-row">
            <div><span class="manual-hero-eyebrow">${weaponMode?'正在查看的武器':'正在查看的功法'}</span>
              <h3>${esc(book.name)}</h3>${book.firstForge?'<small>開服首鑄</small>':''}${book.realmReady===false?'<small>正式晉升化神後可裝備與修煉</small>':''}</div>
          </div>
          <div class="manual-hero-mastery" data-manual-mastery-stage="${visual.stage}">
            <div class="manual-hero-mastery-heading">
              <strong>修煉熟練度</strong>
              ${weaponMode?`<span class="manual-hero-stage-badge">${maxed?'修煉圓滿':esc(visual.label)}</span>`:`<span class="manual-hero-mastery-level">Lv. ${visual.level}</span>`}
            </div>
            ${weaponMode?weaponMasteryMarkup:`<div class="manual-hero-mastery-summary">
              <span class="manual-hero-stage-badge">${esc(visual.label)}</span>
              <span class="manual-hero-mastery-status">${progressLabel}</span>
            </div>
            ${book.equipmentStats?`<small class="manual-hero-equipment-stats">裝備時：攻擊 +${fmt(book.equipmentStats.attack)} · 生命 +${fmt(book.equipmentStats.maxHp)}${state.weaponIds?.includes(book.id)?' · 已生效':' · 未裝備'}</small>`:''}
            ${state.battleMaxHp?`<small class="manual-hero-combat-total">目前裝備總攻擊 ${fmt(attack)} · 總生命 ${fmt(state.battleMaxHp)}</small>`:''}
            <small class="manual-hero-attack-bonus">技能傷害 +${bonusText}% · Lv.20 +50%</small>
            ${weaponMode&&book.refinement?`<small class="manual-hero-weapon-copies">精煉 ${book.refinement} 星 · 本武器傷害 +${globalThis.QAManuals?.refinementPercent(book.refinement)??book.refinement*5}%</small>`:''}
            ${weaponMode?globalThis.QAWeaponPresentation.masteryMarkup(book):''}
            ${growth}
            ${nextNote?`<small class="manual-hero-next-inline">${esc(nextNote)}</small>`:''}
            <small class="manual-hero-mastery-footnote">Lv.1、5、10 領悟招式；${visual.level>=20?'已啟用：永久修為 +100%':'Lv.20 永久修為 +100%'}</small>`}
          </div>
${weaponMode?'':`<div class="manual-hero-actions">${action}
            ${upgrade?'<span class="manual-hero-tip">靈石只可升至 Lv.10；之後需戰鬥修煉</span>':''}
          </div>`}
        </div>`;
  const skillMarkup=renderManualSkillDetail(book,selectedSkillId,{esc,skillArt,descriptionWithDamage,attack,
    gold:state.gold,equipped,moveIdOf,weaponIds:weaponMode?state.weaponIds:null});
  return {
    bookId:book.id,
    html:`<section class="manual-hero${weaponMode?' manual-native-hero':''} manual-hero--${book.school} manual-hero--tier-${visual.stage} ${near?'manual-hero--approaching':''} ${anticipation?.status==='imminent'?'manual-hero--imminent':''}"
      data-ritual-weapon="${esc(book.id)}" data-manual-visual-stage="${visual.stage}" data-manual-visual-level="${visual.level}"
      aria-label="武器修煉焦點">
      ${heading}
      <div class="manual-hero-main">
        <div class="manual-hero-art-stage">
          ${weaponMode?`<img class="manual-ritual-disc" src="/assets/ui/qingyun_misty_brown_disc.png" width="1280" height="1280" alt="" aria-hidden="true" decoding="async" draggable="false">
          <span class="manual-ritual-seal" aria-hidden="true"><img class="manual-ritual-wheel" src="/assets/ui/qingyun_gold_frame.png" width="1280" height="1280" alt="" decoding="async" draggable="false"></span>`:`<div class="manual-hero-art-halo" aria-hidden="true"></div>
          <div class="manual-hero-qi-ring" aria-hidden="true"><span class="manual-hero-qi-orbit"></span><span class="manual-hero-qi-seal"></span></div>
          <span class="manual-hero-qi-spark manual-hero-qi-spark--one" aria-hidden="true"></span>
          <span class="manual-hero-qi-spark manual-hero-qi-spark--two" aria-hidden="true"></span>`}
          ${coverMarkup}
          <span class="manual-hero-art-caption manual-hero-tier-badge is-tier-${tierClass}">${esc(book.tierRealm||'煉氣')}${weaponMode?'武器':'功法'}</span>
        </div>
        ${carousel}
        ${weaponMode?skinMarkup(book):''}
        ${weaponMode?`<div class="manual-hero-actions manual-hero-upgrade-primary" aria-label="目前武器升級">
          <span class="manual-hero-upgrade-level">Lv. ${fmt(book.level)}${upgrade?' → Lv. '+fmt(upgrade.targetLevel):maxed?' · 已達滿級':''}</span>
          ${action}
          ${needGold||!upgrade?`<button type="button" class="manual-hero-upgrade-help" data-manual-upgrade-help="${esc(book.id)}">升級說明</button>`:''}
          ${upgrade?'<span class="manual-hero-tip">靈石可升至 Lv.10，之後以戰鬥提升</span>':''}
        </div>`:''}
        ${totalsMarkup}
        ${weaponMode?'':masteryMarkup}
      </div>
      <div class="manual-hero-path">
        ${weaponMode?'<div class="manual-native-skills-panel">':''}
        <div class="manual-hero-path-heading"><strong>${weaponMode?'武器招式':'三招修行路線'}</strong><small>${weaponMode?`已領悟 ${learnedCount} / ${book.skills.length}`:'技能隨武器等級成長，點選查看效果'}</small></div>
        <div class="manual-hero-path-grid">${steps}</div>
        ${weaponMode?'</div>':''}
        ${weaponMode?`<div class="manual-shared-detail" data-manual-detail-mode="${skillMarkup?'skill':'mastery'}">${skillMarkup||masteryMarkup}</div>`:skillMarkup}
      </div>
    </section>`
  };
}
