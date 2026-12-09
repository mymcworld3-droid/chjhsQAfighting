import './weapon-presentation.js';
// Phase 3: owned-manual collection art and filters.
// Presentational only: visibility, levels, skill unlocks and EXP come from the server.
import {manualVisualState,manualSkillVisualState} from './manual-visual-progression.js';
import {manualAnticipation} from './manual-anticipation.js';

export function filterOwnedManuals(state, filter='all') {
  // Keep the original armory view while matching the server's weapon order.
  const owned=Array.isArray(state?.weaponIds)&&typeof globalThis.QAManuals?.sortedOwnedWeapons==='function'
    ?globalThis.QAManuals.sortedOwnedWeapons(state.library,state.weaponIds)
    :(state?.library||[]).filter(book=>book?.owned===true);
  return ['sword','body','bow'].includes(filter)
    ?owned.filter(book=>book.school===filter):owned;
}

export function renderManualCollectionHeader(state, filter, {esc}) {
  const owned=filterOwnedManuals(state);
  const options=[
    {id:'all',title:Array.isArray(state?.weaponIds)?'全部武器':'全部功法',count:owned.length},
    {id:'sword',title:'劍修',count:owned.filter(book=>book.school==='sword').length},
    {id:'body',title:'體修',count:owned.filter(book=>book.school==='body').length}
  ];
  if(owned.some(book=>book.school==='bow')||globalThis.QAManuals?.RELEASE_BOW_WEAPONS)options.push({id:'bow',title:'弓修',count:owned.filter(book=>book.school==='bow').length});
  const tabs=options.map(item=>{
    const selected=item.id===filter;
    return `<button type="button" class="manual-library-filter ${selected?'is-selected':''}"
      data-manual-collection-filter="${item.id}" aria-pressed="${selected}">
      ${item.title}<span class="manual-library-filter-count">${item.count}</span>
    </button>`;
  }).join('');
  return `<div class="manual-library-heading">
    <div class="manual-library-heading-copy">
      <span class="manual-library-kicker">問道 · ${Array.isArray(state?.weaponIds)?'兵器閣':'藏經閣'}</span>
      <h3>${Array.isArray(state?.weaponIds)?'武器收藏':'功法收藏'} <span class="manual-library-owned-count">${owned.length} ${Array.isArray(state?.weaponIds)?'件':'本'}</span></h3>
      <p>${Array.isArray(state?.weaponIds)?'點選武器進入修煉頁面；裝備可在下方調整。':'點選功法進入修煉與強化頁面。'}</p>
    </div>
    <button type="button" class="manual-refresh" data-manual-refresh title="同步武器資料"
      aria-label="更新武器資料"><i class="fa-solid fa-rotate" aria-hidden="true"></i> 更新</button>
    <div class="manual-library-filters" role="group" aria-label="篩選已獲得武器">${tabs}</div>
  </div>`;
}

export function renderManualCollectionSummary(book,focusId,equipped,{esc,bookArt,label,totalExpForLevel}) {
  if(book.weaponType){
    const selected=book.id===focusId;
    const school=({sword:'劍修',body:'體修',bow:'弓修'})[book.school]||label(book.school);
    const worn=Array.isArray(equipped)&&equipped.includes(book.id);
    const tier=({'煉氣':'qi','築基':'foundation','金丹':'golden','元嬰':'nascent','化神':'ascended','合體':'union','渡劫':'tribulation'})[book.tierRealm]||'unknown';
    const mastery=globalThis.QAWeaponPresentation.mastery(book);
    const exp=mastery.current,target=mastery.max,progress=mastery.percent;
    const progressMarkup=progress===null?'':`<span class="manual-armory-exp" aria-hidden="true" style="--armory-progress:${progress.toFixed(2)}%"></span>`;
    return `<button type="button" class="manual-book-top manual-library-choice manual-native-card" data-feature-book="${esc(book.id)}" data-ritual-weapon="${esc(book.id)}" data-armory-tier="${tier}" data-armory-equipped="${worn}" data-manual-focus-hero="true" aria-controls="manual-training-screen" aria-pressed="${selected}">
      <span class="manual-native-card-art">${globalThis.QAWeaponPresentation.artMarkup(book,{className:'manual-library-cover'})}<span class="manual-armory-sheen" aria-hidden="true"></span>${worn?'<span class="manual-armory-worn"><i class="fa-solid fa-check" aria-hidden="true"></i> 已裝備</span>':''}</span>
      <strong>${globalThis.QAWeaponPresentation.refinementStars(book)}${esc(book.name)}</strong><span class="manual-native-school" data-weapon-realm="${esc(book.tierRealm||'')}">${esc(school)} · ${globalThis.QAWeaponPresentation.realmMarkup(book.tierRealm)}</span><span class="manual-native-level"${progress===null?'':` title="${Number(book.level)>=20?'熟練度已滿':esc(exp+' / '+target+' EXP')}"`}>${globalThis.QAWeaponPresentation.levelText(book)}/20${progressMarkup}</span>
    </button>`;
  }
  const visual=manualVisualState(book);
  const tierClass=({'煉氣':'qi','築基':'foundation','金丹':'golden','元嬰':'nascent'})[book.tierRealm]||'ascended';
  const anticipation=manualAnticipation(book,totalExpForLevel);
  const near=anticipation&&['near','imminent'].includes(anticipation.status);
  const current=book.id===focusId;
  const learned=(book.skills||[]).filter(skill=>skill.unlocked).length;
  const stage=Number(book.level)>=20?'圓滿':near?
    anticipation.status==='imminent'?'突破在即':'接近突破':
    learned===3?'三招皆已領悟':visual.label;
  const cover=bookArt(book.id);
  const art=book.weaponType?
    `<span class="manual-weapon-art manual-weapon-art--${esc(book.id)} manual-library-cover"
       role="img" aria-label="${esc(book.name)}武器圖像"></span>`:
    cover?`<img class="manual-book-art manual-library-cover" src="${esc(cover)}"
    alt="" loading="lazy" decoding="async">`:
    '<span class="manual-library-cover-fallback" aria-hidden="true">功法</span>';
  return `<button type="button" class="manual-book-top manual-library-choice"
      data-feature-book="${esc(book.id)}" data-manual-focus-hero="true" aria-controls="manual-training-screen" aria-pressed="${current}"
      aria-label="展示${esc(book.name)}，Lv. ${visual.level}，${esc(stage)}">
    <span class="manual-library-art-zone" data-manual-stage="${visual.stage}"
      data-manual-approach="${near?anticipation.status:'none'}">
      <span class="manual-library-cover-glow" aria-hidden="true"></span>
      <span class="manual-library-cover-wrap">${art}</span>
      <span class="manual-library-school-tag is-tier-${tierClass}">${esc(book.tierRealm||'煉氣')}${book.weaponType?'武器':'功法'}</span>
      ${current?'<span class="manual-library-featured-tag">修煉中</span>':''}
    </span>
    <span class="manual-library-card-info">
      <span class="manual-library-name-row"><strong>${esc(book.name)}</strong>
        <span class="manual-library-level">Lv. ${visual.level}</span></span>
      <span class="manual-library-brief">
        <span>${esc(label(book.school))}</span>
        <span class="manual-library-brief-state ${near?'is-approaching':''}">${esc(stage)}</span>
      </span>
    </span>
  </button>`;
}
