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
function lookupContext({subject,level,bookId,unit}={}){if(subject!=='國文'||!data.grades.includes(level))return null;const row=(data.contextualReferences||[]).find(x=>x.level===level&&x.bookId===bookId&&x.unit===unit);return row?{...row,revision:data.revision}:null;}
module.exports={lookup,lookupContext,REVISION:data.revision};
