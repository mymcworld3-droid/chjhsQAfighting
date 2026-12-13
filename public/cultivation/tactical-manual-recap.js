import './weapon-presentation.js';
// Only the server-confirmed per-room manual ledgers are used here.
// This is a visual recap. No XP, loot, or level updates are issued by the client.
const count = value => Number.isFinite(Number(value))
  ? Math.max(0,Math.min(100000000,Math.trunc(Number(value)))):0;
const format = value => count(value).toLocaleString('zh-TW');

export function manualBattleEarnings(battle,uid,manuals) {
  if(!battle||typeof uid!=='string'||!uid)return null;
  const trial=battle.mode==='pve'&&battle.status==='finished'&&Array.isArray(battle.rewarded)&&battle.rewarded.includes(uid);
  const coop=battle.mode==='dungeon'&&battle.status==='assembled'&&battle.bossEncounter?.status==='defeated'&&Object.prototype.hasOwnProperty.call(battle.members||{},uid);
  if(!trial&&!coop)return null;
  const modern=battle.manualExp?.[uid]||{};
  const legacy=battle.manualKills?.[uid]||{};
  const permitted=manuals?.BY_BOOK||{};
  const ids=[...new Set([...Object.keys(modern),...Object.keys(legacy)])]
    .filter(id=>Object.prototype.hasOwnProperty.call(permitted,id));
  const books=ids.map(id=>{
    const earned=count(modern[id])+count(legacy[id])*count(manuals?.EXP_PER_KILL||50);
    const info=permitted[id];
    return {id,name:info.name,school:info.school,earned,...(battle.manualClearExp?{clear:Math.min(earned,count(battle.manualClearExp[uid]?.[id]))}:{}),...(info.weaponType?{weaponType:info.weaponType}:{})};
  }).filter(row=>row.earned>0).sort((a,b)=>b.earned-a.earned||a.id.localeCompare(b.id));
  return {books,total:books.reduce((sum,row)=>sum+row.earned,0),roomId:String(battle.id||'')};
}

function masteryHint(book,manuals) {
  if(!book)return null;
  const level=count(book.level)||1, exp=count(book.totalExp??book.exp);
  const next=(book.skills||[]).find(skill=>!skill.unlocked);
  const maxed=level>=20;
  const progress=Math.min(100,Math.max(0,Number(book.progress)||0));
  let headline='';
  if(next){
    const master=next.mastered===true;
    if(!master){
      const goalLevel=count(next.levelRequired);
      const needed=Math.max(0,count(manuals.totalExpForLevel(goalLevel))-exp);
      headline='距離第 '+goalLevel+' 級招式門檻尚需 '+format(needed)+' EXP';
    }
    else headline='招式尚未解鎖，可在修煉頁確認';
  }else headline='三招皆已領悟';
  return {
    level,progress,expInLevel:count(book.expInLevel),expToNext:count(book.expToNext),
    remaining:maxed?0:Math.max(0,count(book.expToNext)-count(book.expInLevel)),
    maxed,headline,
    skillName:next?.name||''
  };
}

export function renderManualBattleRecap(battle,uid,manuals,manualState=null,{esc,bookArt,syncFailed=false,collapsed=false}={}) {
  const result=manualBattleEarnings(battle,uid,manuals);
  if(!result)return '';
  const escape=typeof esc==='function'?esc:(x=>String(x));
  const art=typeof bookArt==='function'?bookArt:(()=>null);
  if(!result.books.length){
    return `<section class="tc-manual-recap tc-manual-recap--empty" data-manual-recap
      aria-label="本場功法修煉紀錄">
      <div class="tc-manual-recap-title"><span>武器熟練度</span></div>
      <p>本場沒有記錄功法 EXP。</p>
    </section>`;
  }
  const weaponMode=result.books.some(row=>row.weaponType);
  const kind=weaponMode?'武器':'功法';
  const library=new Map((manualState?.library||[]).filter(x=>x.owned).map(book=>[book.id,book]));
  const rows=result.books.map(row=>{
    const server=library.get(row.id),mastery=masteryHint(server,manuals);
    const weapon=server?.weaponType?globalThis.QAWeaponPresentation.artMarkup(server):'';
    const image=art(row.id);
    const imageMarkup=weapon||(image?`<img src="${escape(image)}" alt="" decoding="async" loading="lazy">`:
      '<i class="fa-solid fa-book-open" aria-hidden="true"></i>');
    const known=mastery&&(mastery.maxed||server.expInLevel!=null&&server.expToNext!=null&&Number.isFinite(Number(server.expInLevel))&&Number.isFinite(Number(server.expToNext))&&mastery.expToNext>0);
    const level=mastery?`<span class="tc-manual-recap-level">Lv. ${mastery.level}</span>`:'';
    const progress=known?`<div class="tc-manual-recap-progress-meta"><span>${mastery.maxed?'已滿級':format(mastery.expInLevel)+' / '+format(mastery.expToNext)+' EXP'}</span></div>
      <div class="tc-manual-recap-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${mastery.maxed?100:mastery.progress}" aria-label="${escape(row.name)}熟練度"><span style="width:${mastery.maxed?100:mastery.progress}%"></span></div>`:
      `<p class="tc-manual-recap-sync">${syncFailed?'最新功法等級暫時無法取得':'正在同步功法等級…'}</p>`;
    const summary=`<article class="tc-manual-recap-card tc-manual-recap--${row.school==='body'?'body':'sword'}" data-manual-recap-book="${escape(row.id)}">
      <span class="tc-manual-recap-icon">${imageMarkup}</span>
      <div class="tc-manual-recap-info">
        <div class="tc-manual-recap-card-top">
          <span class="tc-manual-recap-name"><strong>${escape(row.name)}</strong>${level}</span>
          <span class="tc-manual-recap-exp">+${format(row.earned)} <small>EXP</small></span>
        </div>
        ${progress}
      </div>
    </article>`;
    const sources=row.clear!==undefined?'擊殺 +'+format(row.earned-row.clear)+' EXP · 通關 +'+format(row.clear)+' EXP':'舊紀錄 · 未區分經驗來源';
    const goal=mastery?`<div class="tc-manual-recap-goal"><small>${mastery.maxed?'功法已達最高等級':'尚需 '+format(mastery.remaining)+' EXP 升級'}</small>${mastery.skillName?`<strong>下一招 · ${escape(mastery.skillName)}</strong>`:''}<small>${escape(mastery.headline)}</small></div>`:'';
    const upgrade=server?.upgrade&&Number.isSafeInteger(server.upgrade.gold)&&server.upgrade.gold>0&&server.upgrade.targetLevel===server.level+1&&server.upgrade.targetLevel<=10?`<small class="tc-manual-gold-hint">修煉 · ${format(server.upgrade.gold)} 靈石可升至 Lv. ${server.upgrade.targetLevel}</small>`:'';
    return {summary,detail:`<div class="tc-manual-recap-detail-row"><strong>${escape(row.name)}</strong><small class="tc-manual-exp-sources">${sources}</small>${goal}${upgrade}</div>`};
  });
  const total=`<strong>${kind}熟練度</strong><span class="tc-manual-recap-total">+${format(result.total)} <small>EXP</small></span>`;
  const cards=`<div class="tc-manual-recap-list">${rows.map(row=>row.summary).join('')}</div>`;
  const details=rows.map(row=>row.detail).join('');
  return `<section class="tc-manual-recap tc-manual-recap--compact" data-manual-recap aria-label="本場${kind}修煉紀錄">
    ${collapsed?`<details class="tc-manual-recap-fold">
      <summary class="tc-manual-recap-title">${total}<span class="tc-manual-recap-chevron" aria-hidden="true"></span></summary>
      ${cards}<div class="tc-manual-recap-details">${details}</div>
    </details>`:`<div class="tc-manual-recap-title">${total}</div>
      ${cards}<details class="tc-manual-recap-details"><summary>經驗明細</summary>${details}</details>`}
  </section>`;
}


// A compact victory summary for the cooperative HUD, without a second modal.
export function renderManualEarningsSummary(result,esc=v=>String(v??'')){
  if(!result?.books?.length)return '';
  return '<div class="tc-manual-earnings-summary" data-manual-earnings-summary><b>武器熟練度 +'+format(result.total)+' EXP</b>'+
    result.books.map(row=>'<small>'+esc(row.name)+' +'+format(row.earned)+' EXP'+
      (row.clear!==undefined?' · 擊殺 +'+format(row.earned-row.clear)+' / 通關 +'+format(row.clear):' · 舊紀錄')+'</small>').join('')+'</div>';
}
