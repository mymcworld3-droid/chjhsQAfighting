'use strict';
const D=require('./curriculum-data/senior-chinese-supplements.json');
const study=D.lexicalStudy;
const compact=x=>String(x||'').replace(/\s+/gu,'');
const Public=require('./focused-language-evidence.cjs');
const FORM=['chinese-idiom','chinese-classical-sense'];
function compatible(f){const s=String(f?.concept||'')+' '+String(f?.name||'');return !!f&&!f.discovered&&!f.focusedFollowup&&/成語|詞義|字義|古今異義|語詞辨析|詞語運用|詞語辨析|字詞訓詁/.test(s)&&!/字音|注音|讀音|字形|句法|作者生平|文學史/.test(s);}
function lookup(scope,targets){
 if(scope?.subject!=='國文'||!Array.isArray(targets)||!targets.length||!targets.every(compatible))return undefined;
 if(!scope.selected?.some(s=>/成語|詞義|字義|字詞訓詁|詞語|語文/.test(String(s?.name||s))))return undefined;
 const row=D.rows.find(r=>r.bookId===scope.bookId&&r.unit===scope.lesson);if(!row)return undefined;
 const groups=study.idiomGroups.filter(g=>g.themes.includes(row.articleId)).map(({id,items})=>({id,items}));
 const original=Public.lookup({subject:'國文',level:row.level,bookId:row.bookId,unit:row.unit});
 const senses=study.classicalSenses.filter(s=>s.workTitles?!!original&&s.workTitles.includes(original.title)&&original.excerpts.includes(s.quote):new RegExp(s.lessonPattern).test(row.unit));
 if(!groups.length&&!senses.length)return undefined;
 return {kind:'supplementary-lexical-reference-not-textbook',groups,senses};
}
function instruction(s){return s?'\n[國文詞義補充資料] '+JSON.stringify(s)+'\n僅在主要考點確為詞義、成語或訓詁時，才可選擇此延伸材料；非課本指定詞表。成語題用自編自然語境、單一空格，四選項恰為同一組四成語，正解須符合 meaning 與 usage，question_form 為 chinese-idiom；不得將多義詞的其他合法義項一概判錯。古義題以所列公版摘句完整呈現，明確標示考查詞語與篇名，四選項恰為 meaning 與 wrong，question_form 為 chinese-classical-sense。不得推定出版社原文版本。可改用一般核心考法，不強制使用上述素材。':'';}
function candidateIssue(raw,s,track){const form=String(raw?.question_form||'');if(!FORM.includes(form))return '';if(track!=='chinese-core'||!s)return '詞義補充題不符合範圍或排程';const q=String(raw?.q||'');const opts=[raw?.correct,...(Array.isArray(raw?.wrong)?raw.wrong:[])].map(x=>String(x||'').trim());if(opts.length!==4||new Set(opts).size!==4)return '詞義題須有四個不同選項';if(form==='chinese-idiom'){return /_{2,}|＿{2,}|（\s*）/.test(q)&&!opts.some(x=>q.includes(x))&&s.groups.some(g=>g.items.length===4&&g.items.every(i=>opts.includes(i.word)))?'':'成語題須使用同組四個詞及完整語境空格';}
 return s.senses.some(x=>compact(q).includes(compact(x.quote))&&q.includes(x.title)&&q.includes('「'+x.word+'」')&&opts[0]===x.meaning&&x.wrong.every(w=>opts.slice(1).includes(w)))?'':'古義題須符合指定摘句、詞義與選項';
}
module.exports={lookup,instruction,candidateIssue,compatible};
