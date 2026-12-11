import './weapon-presentation.js';
// Server-backed, per-book XP changes in the current PvE room.
// This projection never writes experience or unlocks: room ledgers alone decide.
const finiteCount=value=>{
  const number=Number(value);
  return Number.isFinite(number)?Math.max(0,Math.min(100000000,Math.trunc(number))):0;
};

export function manualXpDelta(previous,next,uid,catalog){
  if(!previous||!next||!uid||previous.id!==next.id||
    previous.mode!==next.mode||!['pve','dungeon'].includes(next.mode)||
    (next.mode==='pve'&&(previous.createdAtMs!==next.createdAtMs||previous.trial?.stage!==next.trial?.stage))||
    !(next.mode==='dungeon'?next.status==='assembled':
      ['active','finished'].includes(next.status))||
    (next.mode==='dungeon'&&
      (previous.manualProgressSession||previous.assembledAtMs)!==
      (next.manualProgressSession||next.assembledAtMs))||
    Number(next.revision)<Number(previous.revision))return null;
  const ownedCatalog=catalog?.BY_BOOK||{};
  const perBook=new Map();
  for(const [field,multiplier] of [
    ['manualExp',1],
    ['manualKills',finiteCount(catalog?.EXP_PER_KILL||50)]
  ]){
    const before=previous[field]?.[uid]||{},after=next[field]?.[uid]||{};
    for(const [bookId,amount] of Object.entries(after)){
      if(!Object.prototype.hasOwnProperty.call(ownedCatalog,bookId))continue;
      const difference=Math.max(0,finiteCount(amount)-finiteCount(before[bookId]));
      if(!difference)continue;
      perBook.set(bookId,(perBook.get(bookId)||0)+difference*multiplier);
    }
  }
  const books=[...perBook.entries()].map(([id,earned])=>({
    id,name:ownedCatalog[id].name,school:ownedCatalog[id].school,
    ...(ownedCatalog[id].weaponType?{weaponType:ownedCatalog[id].weaponType}:{}),
    earned:Math.min(100000000,earned),
    ...(next.manualClearExp?{clear:Math.min(earned,Math.max(0,finiteCount(next.manualClearExp?.[uid]?.[id])-finiteCount(previous.manualClearExp?.[uid]?.[id])))}:{})
  })).filter(row=>row.earned>0).sort((a,b)=>b.earned-a.earned||a.id.localeCompare(b.id));
  if(!books.length)return null;
  return {books,total:books.reduce((sum,row)=>sum+row.earned,0),roomId:next.id};
}

// Live combat uses a text-only cue anchored to the exact equipped weapon.
export function renderManualXpToast(delta,{esc,bookArt,floating=false}={}){
  if(floating){
    if(!delta?.books?.length)return '';
    const escape=typeof esc==='function'?esc:v=>String(v);
    return `<div class="tc-manual-xp-floats" data-manual-xp-toast aria-label="武器經驗增加">${delta.books.slice(0,3).map(book=>`<div class="tc-manual-xp-float" data-manual-xp-weapon="${escape(book.id)}" aria-label="${escape(book.name)}"><small class="tc-manual-xp-fallback-name">${escape(book.name)}</small><b>+${finiteCount(book.earned).toLocaleString('zh-TW')} 經驗值</b></div>`).join('')}</div>`;
  }
  if(!delta?.books?.length)return '';
  const escape=typeof esc==='function'?esc:v=>String(v);
  const image=typeof bookArt==='function'?bookArt:()=>null;
  const kind=delta.books.some(book=>book.weaponType)?'武器':'功法';
  const compact=delta.books.slice(0,3);
  const lines=compact.map(book=>{
    const cover=image(book.id);
    const art=globalThis.QAWeaponPresentation.artMarkup(book)||(cover?`<img src="${escape(cover)}" alt="" loading="lazy" decoding="async">`:
      '<i class="fa-solid fa-book" aria-hidden="true"></i>');
    return `<div class="tc-manual-xp-entry tc-manual-xp-entry--${book.school==='body'?'body':'sword'}">
      <span class="tc-manual-xp-art">${art}</span>
      <span class="tc-manual-xp-name">${escape(book.name)}${book.clear>0?`<small>通關 +${book.clear.toLocaleString('zh-TW')} · 擊殺 +${(book.earned-book.clear).toLocaleString('zh-TW')}</small>`:''}</span>
      <b class="tc-manual-xp-value">+${book.earned.toLocaleString('zh-TW')} EXP</b>
    </div>`;
  }).join('');
  const extra=delta.books.length>compact.length
    ?`<small class="tc-manual-xp-more">另外 ${delta.books.length-compact.length} ${kind==='武器'?'件':'本'}${kind}也獲得經驗，可在戰後查看。</small>`:'';
  return `<div class="tc-manual-xp-toast" data-manual-xp-toast
    aria-label="本場${kind}經驗增加">
    <div class="tc-manual-xp-top"><span><i class="fa-solid fa-sparkles" aria-hidden="true"></i>
      ${delta.books.some(book=>book.clear>0)?'通關 · ':''}${kind}修煉</span><strong>+${delta.total.toLocaleString('zh-TW')} EXP</strong></div>
    <div class="tc-manual-xp-entries">${lines}</div>
    ${extra}
  </div>`;
}


// Keep the cue attached even when the wheel changes size, orientation or
// selection. The overlay lives outside the interactive/clipped wheel sectors.
const trackedFloatHosts=new WeakSet();
export function trackManualXpFloats(host){
  if(!host||trackedFloatHosts.has(host))return;
  trackedFloatHosts.add(host);
  const tick=()=>{
    const rows=[...host.querySelectorAll('[data-manual-xp-weapon]')];
    if(!host.isConnected||!rows.length){trackedFloatHosts.delete(host);return;}
    const frame=host.getBoundingClientRect();
    const root=host.closest('#tactical-combat,#dungeon-map-view');
    const stations=[...(root?.querySelectorAll('[data-weapon-art-station]')||[])];
    const offsets=new Map();
    for(const row of rows){
      const id=row.dataset.manualXpWeapon;
      const station=stations.find(node=>node.dataset.weaponArtStation===id&&node.getBoundingClientRect().width>0);
      const art=station?.querySelector('.qa-wheel-weapon-art:not([hidden])');
      const artRect=art?.getBoundingClientRect();
      const rect=artRect?.width&&artRect?.height?artRect:station?.getBoundingClientRect();
      row.classList.toggle('is-unanchored',!rect);
      const size={width:row.offsetWidth,height:row.offsetHeight};
      const key=rect?id:'fallback';
      const offset=offsets.get(key)||0;
      const x=rect?rect.left+rect.width/2-frame.left:frame.width-85;
      const y=rect?rect.top-frame.top-8:frame.height-110;
      // Reserve the text width and height so small portrait screens never clip it.
      const labelX=Math.max(size.width/2+4,Math.min(frame.width-size.width/2-4,x));
      const labelY=Math.max(size.height+10,y-offset);
      row.style.left=labelX+'px';
      row.style.top=labelY+'px';
      offsets.set(key,offset+size.height+6);
    }
    for(const burst of host.querySelectorAll('[data-manual-xp-burst]')){
      const station=stations.find(node=>node.dataset.weaponArtStation===burst.dataset.manualXpBurst&&node.getBoundingClientRect().width>0);
      const art=station?.querySelector('.qa-wheel-weapon-art:not([hidden])');
      const artRect=art?.getBoundingClientRect();
      const rect=artRect?.width&&artRect?.height?artRect:station?.getBoundingClientRect();
      burst.hidden=!rect;
      if(!rect)continue;
      burst.style.left=(rect.left+rect.width/2-frame.left)+'px';
      burst.style.top=(rect.top+rect.height/2-frame.top)+'px';
      burst.style.setProperty('--burst-size',Math.max(32,Math.min(72,Math.max(rect.width,rect.height)+12))+'px');
    }
    requestAnimationFrame(tick);
  };
  tick();
}

// The dungeon and trial use this same book artwork/EXP toast; only the
// verified A-side mastery snapshot may add exact level and percentage text.
export function renderManualXpProgress(delta,manualState,catalog,{esc}={}){
  if(!delta?.books?.length||!Array.isArray(manualState?.library)||
    typeof catalog?.mastery!=='function')return '';
  const escape=typeof esc==='function'?esc:value=>String(value??'');
  const owned=new Map(manualState.library.filter(book=>book?.owned)
    .map(book=>[book.id,book]));
  const list=delta.books.slice(0,3).map(row=>{
    const book=owned.get(row.id);
    if(!book)return '';
    if(book.weaponType)return `<div class="tc-manual-xp-progress-item" data-manual-xp-progress="${escape(row.id)}"><strong>${escape(book.name)}</strong>${globalThis.QAWeaponPresentation.masteryMarkup(book)}${renderManualGoldHint(book,catalog)}</div>`;
    const mastery=catalog.mastery(book.totalExp??book.exp);
    if(!Number.isInteger(mastery.level)||mastery.level<1)return '';
    const capped=mastery.level>=catalog.MAX_LEVEL;
    const percent=capped?100:Math.max(0,Math.min(100,mastery.progress));
    const fmt=value=>Math.max(0,Math.trunc(Number(value)||0))
      .toLocaleString('zh-TW');
    const next=capped?'已達最高等級':
      '距 Lv. '+(mastery.level+1)+' 還差 '+
        fmt(mastery.expToNext-mastery.expInLevel)+' EXP';
    const label='Lv. '+mastery.level+(capped?'（滿級）':
      ' → Lv. '+(mastery.level+1));
    return `<div class="tc-manual-xp-progress-item"
      data-manual-xp-progress="${escape(row.id)}">
      <div class="tc-manual-xp-progress-title">
        <strong>${escape(book.name)}</strong>
        <span>${escape(label)}</span>
      </div>
      <div class="tc-manual-xp-progress-track" role="progressbar"
        aria-label="${escape(book.name)}目前功法等級進度"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
        <span style="width:${percent}%"></span>
      </div>
      <small>${capped?'最高 Lv. '+mastery.level:
        fmt(mastery.expInLevel)+' / '+fmt(mastery.expToNext)+' EXP · '+
        escape(next)}</small>
    </div>`;
  }).filter(Boolean);
  return list.length?`<div class="tc-manual-xp-progress"
    data-manual-progress-confirmed aria-label="功法等級進度，已依角色帳號確認">
    ${list.join('')}
  </div>`:'';
}


// Use only the server's next-level quote. This is advice, never a purchase.
export function renderManualGoldHint(book,catalog){
  const quote=book?.upgrade;
  if(!quote||!Number.isSafeInteger(quote.gold)||quote.gold<=0||
      !Number.isInteger(quote.targetLevel)||quote.targetLevel!==Number(book.level)+1||
      quote.targetLevel>(catalog?.MAX_GOLD_LEVEL||10))return '';
  return `<small class="tc-manual-gold-hint">兵器閣 · ${quote.gold.toLocaleString('zh-TW')} 靈石可升至 Lv. ${quote.targetLevel}</small>`;
}

// One compact inline celebration for every genuinely confirmed transition.
// Never infer a prior level by subtracting room EXP (caps and other sessions
// make that unreliable). No initial snapshot, no celebration.
const shownGrowth=new Map();
export function battleGrowthAlreadyShown(uid,reward){
  if(!uid||!reward)return false;
  const key=JSON.stringify([uid,reward.bookId]);
  const prior=shownGrowth.get(key);
  return reward.kind==='unlock'?!!prior?.skills.has(reward.skillId):
    reward.kind==='manual-upgrade'&&Number(reward.level)<=Number(prior?.level||0);
}
export function renderManualGrowth(before,after,earnings,uid,{esc,floating=false}={}){
  if(!uid||!Array.isArray(before?.library)||!Array.isArray(after?.library)||!earnings?.books?.length)return '';
  const escape=typeof esc==='function'?esc:v=>String(v??'');
  const old=new Map(before.library.filter(b=>b?.owned).map(b=>[b.id,b]));
  const ids=new Set(earnings.books.map(b=>b.id));
  const rows=[];
  for(const book of after.library.filter(b=>b?.owned&&ids.has(b.id))){
    const previous=old.get(book.id);
    if(!previous||!Number.isInteger(book.level)||!Number.isInteger(previous.level))continue;
    const key=JSON.stringify([uid,book.id]);
    const seen=shownGrowth.get(key)||{level:0,skills:new Set()};
    const oldSkills=new Map((previous.skills||[]).map(s=>[s.id,s]));
    const unlocks=(book.skills||[]).filter(s=>[5,10].includes(s.levelRequired)&&s.unlocked===true&&oldSkills.get(s.id)?.unlocked===false&&!seen.skills.has(s.id));
    const levelUp=book.level>previous.level&&book.level>seen.level;
    if(!levelUp&&!unlocks.length)continue;
    seen.level=Math.max(seen.level,book.level);
    for(const s of unlocks)seen.skills.add(s.id);
    shownGrowth.set(key,seen);
    if(floating){
      if(levelUp)rows.push(`<span class="tc-level-up-burst" data-manual-xp-burst="${escape(book.id)}" aria-hidden="true"><span class="tc-level-up-halo"></span><span class="tc-level-up-core"></span><svg class="tc-level-up-sparks" viewBox="0 0 100 100" fill="none" focusable="false"><path d="M50 6v13M50 81v13M6 50h13M81 50h13M19 19l9 9M72 72l9 9M19 81l9-9M72 28l9-9" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M35 12l1 5m29 66 1 5M12 65l5-1m66-29 5-1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>`);
      rows.push(`<div class="tc-manual-xp-float tc-manual-xp-float--growth" data-manual-xp-weapon="${escape(book.id)}" aria-label="${escape(book.name)}"><small class="tc-manual-xp-fallback-name">${escape(book.name)}</small>${levelUp?`<b class="tc-level-up-label">等級提升 <svg class="tc-level-up-mark" viewBox="0 0 16 18" width="16" height="18" fill="none" aria-hidden="true" focusable="false"><path d="M3 8L8 3L13 8M3 14L8 9L13 14" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg> Lv. ${book.level}</b>`:''}${unlocks.map(skill=>`<small>領悟 · ${escape(skill.name)}</small>`).join('')}</div>`);
      continue;
    }
    rows.push(`<div class="tc-manual-growth-row"><strong>${escape(book.name)}</strong>${levelUp?`<span>Lv. ${previous.level} → ${book.level}</span>`:''}${unlocks.map(s=>`<small>第${s.levelRequired===5?'二':'三'}招領悟 · ${escape(s.name)}</small>`).join('')}</div>`);
  }
  if(shownGrowth.size>256)shownGrowth.delete(shownGrowth.keys().next().value);
  if(floating)return rows.join('');
  return rows.length?`<div class="tc-manual-growth" data-manual-growth role="status" aria-live="polite"><b>✦ 武器突破</b>${rows.join('')}</div>`:'';
}
