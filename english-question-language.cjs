'use strict';
const Knowledge=require('./public/cultivation/knowledge-points.js');
const longReading=/(?:長篇閱讀|科普[、，,／/ ]|科普閱讀|跨段落|推論與作者態度)/;
const reading=/(?:閱讀|篇章|跨段落|科普|作者態度|reading comprehension)/i;
const words=s=>(String(s||'').match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)||[]).length;
const han=s=>/\p{Script=Han}/u.test(String(s||''));
function englishLanguageIssue(question={},target={}){
  if(Knowledge.subject(target.subject||question.subject)!=='英文')return '';
  const q=String(question.q||'');
  const options=[question.correct,...(Array.isArray(question.wrong)?question.wrong:[])];
  const selected=target.scope?.sub_topics;
  const topic=[target.topic,question.sub_topic,question.adaptive?.concept,Array.isArray(selected)&&selected.length===1?selected[0]:''].filter(Boolean).join(' ');
  if(!words(q)&&!options.some(words))return '英文科題目不得只有中文，必須實際考查英文內容';
  if(!reading.test(topic))return '';
  if(han(q)||options.some(han)||words(q)<8||options.length!==4||options.some(s=>!words(s)))return '英文閱讀原文、問題及四個選項須使用英文';
  if(longReading.test(topic)){
    const parts=q.trim().split(/\r?\n\s*\r?\n/).map(s=>s.trim()).filter(Boolean);
    const last=parts.at(-1)||'';
    if(parts.length<3||parts.slice(0,-1).filter(s=>words(s)>=12).length<2||words(last)<3||!last.includes('?'))return '英文長篇閱讀須提供至少兩個完整英文段落，再另起一段列出英文問題';
  }else if(words(q)<18){
    return '英文閱讀題須提供足夠的英文原文及問題';
  }
  return '';
}
module.exports={englishLanguageIssue};
