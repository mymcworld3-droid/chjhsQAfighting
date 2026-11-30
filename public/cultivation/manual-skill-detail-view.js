import './weapon-presentation.js';
// A single skill-details surface for the selected, already-owned manual.
// Weapon mastery automatically determines skill damage.
export function renderManualSkillDetail(book,skillId,{esc,skillArt,descriptionWithDamage,attack=200,gold=0,equipped=[],moveIdOf,weaponIds=null}={}){
  const skill=book?.skills?.find(item=>item.id===skillId);
  if(!book?.owned||!skill)return '';
  const fmt=value=>Math.max(0,Math.round(Number(value)||0)).toLocaleString('zh-TW');
  const art=skillArt(skill);
  const other=equipped.find(id=>moveIdOf(id)===moveIdOf(skill.id));
  const full=!other&&equipped.length>=3;
  const locked=!skill.unlocked;
  const missing=[
    !skill.mastered?'功法 Lv. '+skill.levelRequired:null
  ].filter(Boolean);
  const bonus=globalThis.QAManuals.skillDamageBonus(book.level)*100;
  const gain=skill.kind==='fist-focus'?'強化效果與體力消耗依招式說明':
    '隨武器 Lv. '+fmt(book.level)+' 自動成長 · 技能傷害 +'+Number(bonus.toFixed(2))+'% · Lv.20 +50%';
  const weaponMode=Array.isArray(weaponIds);
  const worn=weaponMode&&weaponIds.includes(book.id);
  const equipment=weaponMode?
    (locked?`<p class="manual-focus-skill-lock">尚需 ${esc(missing.join('、')||'符合領悟條件')}</p>`:
      `<button type="button" data-manual-equip="${esc(skill.id)}" ${worn?'disabled':''}>
        ${worn?'此武器已裝備':'裝備整件武器（三招自動啟用）'}</button>`):
    locked?
    `<p class="manual-focus-skill-lock"><i class="fa-solid fa-lock" aria-hidden="true"></i>
      尚需 ${esc(missing.join('、')||'符合領悟條件')}</p>`:
    `<button type="button" data-manual-equip="${esc(skill.id)}" ${other===skill.id||full?'disabled':''}>
      ${other===skill.id?'此配置已裝備':other?'改用本功法版本':full?'配置已滿，請先卸下技能':'裝備到所選配置'}
    </button>`;
  return `<section class="manual-focus-skill ${locked?'is-locked':'is-learned'}"
    data-manual-skill="${esc(skill.id)}" aria-label="${esc(skill.name)}招式詳細資料">
    <div class="manual-focus-skill-head">
      <span class="manual-focus-skill-title">${weaponMode?'技能簡介':'招式詳情 · 第 '+(book.skills.indexOf(skill)+1)+' 招'}</span>
      <button type="button" data-manual-close-skill aria-label="關閉招式詳細資料">
        <i class="fa-solid fa-xmark" aria-hidden="true"></i> 收起
      </button>
    </div>
    ${globalThis.QAWeaponPresentation.skillMarkup(skill,{icon:art,description:descriptionWithDamage(attack,skill)})}
    ${!locked?`<small class="manual-focus-skill-benefit">${esc(gain)}</small>`:''}
    <div class="manual-focus-skill-actions">${equipment}
    </div>
  </section>`;
}
