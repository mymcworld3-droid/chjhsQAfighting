// Shared presentation only: no authentication, story progression, or battle state.
const escapeHtml = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');

export function storyDialogueStyles(scope) {
  return `
      ${scope} .story-dialogue{position:absolute;z-index:5;left:50%;bottom:clamp(14px,3vh,34px);transform:translateX(-50%);width:min(calc(100vw - 28px),940px);min-height:170px;padding:20px 22px 17px;border:1px solid rgba(216,177,93,.3);border-radius:22px;background:linear-gradient(145deg,rgba(17,18,15,.91),rgba(5,6,5,.94));box-shadow:0 22px 75px rgba(0,0,0,.64),inset 0 1px rgba(255,255,255,.025);backdrop-filter:blur(10px)}
      ${scope} .story-speaker{display:flex;align-items:center;gap:8px;color:#e0bd68;font-size:11px;font-weight:900;letter-spacing:.08em}
      ${scope} .story-speaker:before{content:"";width:18px;height:1px;background:#b99143}
      ${scope} .story-text{min-height:66px;margin:10px 0 12px;color:#ddd3bf;font-size:clamp(13px,1.55vw,16px);line-height:1.85;font-weight:650;white-space:pre-line}
      ${scope} .story-actions{display:flex;align-items:center;justify-content:space-between;gap:8px}
      ${scope} .story-actions-left{display:flex;align-items:center;gap:7px;color:#716b5e;font-size:8px}
      ${scope} .story-actions button{min-height:38px;padding:0 15px;border-radius:12px;font-size:9px;font-weight:900}
      ${scope} .story-later{border:1px solid rgba(255,255,255,.08);background:#0a0b0a;color:#827d72}
      ${scope} .story-next{border:1px solid rgba(216,177,93,.55);background:linear-gradient(135deg,#8f6724,#51360e);color:#fff0c6}
      ${scope} .story-line-progress{height:3px;margin-top:11px;border-radius:999px;background:rgba(255,255,255,.055);overflow:hidden}
      ${scope} .story-line-progress i{display:block;height:100%;background:linear-gradient(90deg,#806026,#d7b65e);transition:width .2s ease}
      @media(max-width:680px){${scope} .story-dialogue{bottom:9px;min-height:190px;padding:17px}${scope} .story-text{font-size:13px}}
  `;
}

export function storySpeechMarkup(speaker, text) {
  return `<div class="story-speaker">${escapeHtml(speaker)}</div><div class="story-text">${escapeHtml(text)}</div>`;
}

export function storyDialogueMarkup({speaker, text, index=1, total=1, nextLabel='下一句', allowLater=false, hint='點擊任意處 / Enter / Space'} = {}) {
  const percent = Math.max(0, Math.min(100, Math.round(index / Math.max(1,total) * 100)));
  return `<section class="story-dialogue" role="dialog" aria-live="polite">
    ${storySpeechMarkup(speaker,text)}
    <div class="story-actions">
      <div class="story-actions-left"><span>${index} / ${total}</span><span>${escapeHtml(hint)}</span></div>
      <div style="display:flex;gap:7px">${allowLater ? '<button type="button" class="story-later">稍後再看</button>' : ''}<button type="button" class="story-next">${escapeHtml(nextLabel)}</button></div>
    </div>
    <div class="story-line-progress"><i style="width:${percent}%"></i></div>
  </section>`;
}
