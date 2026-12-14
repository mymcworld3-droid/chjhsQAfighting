'use strict';
// Local curated evidence only; never crawl arbitrary URLs at request time.
const data=require('./curriculum-data/senior-language-public.json');
function lookup({subject,level,bookId,unit}){
 if(!data.grades.includes(level)||!bookId||typeof unit!=='string')return null;
 const title=unit.replace(/^第[一二三四五六七八九十\d]+[課回]\s*/u,'').trim();
 const hit=data.works.find(w=>w.subject===subject&&w.rights==='public-domain-original'&&
  (subject==='國文'?(w.title===title||(w.aliases||[]).includes(title)):w.bookId===bookId&&w.unit===unit));
 return hit?{...hit,revision:data.revision,kind:'public-original-reference'}:null;
}
function lookupContext({subject,level,bookId,unit}={}){if(subject!=='國文'||!data.grades.includes(level))return null;const row=(data.contextualReferences||[]).find(x=>x.level===level&&x.bookId===bookId&&x.unit===unit);if(!row)return null; if(['legacy-unverified','indirect-index'].includes(row.evidenceBasis||'legacy-unverified'))return {bookId:row.bookId,unit:row.unit,level:row.level,title:row.title,kind:row.kind,evidenceBasis:row.evidenceBasis||'legacy-unverified',notes:['僅有待核實的書目或間接背景；以指定細項的自足自編題幹練習，不使用未核實的作者、篇目、作品事實或原句。'],revision:data.revision}; return {...row,revision:data.revision};}
module.exports={lookup,lookupContext,REVISION:data.revision};
