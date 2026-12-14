'use strict';
const Catalog=require('../curriculum-catalog.cjs');
const E=require('../focused-language-evidence.cjs');
const English=require('../focused-english-evidence.cjs');
const rows=[];
for(const level of ['高中一年級','高中二年級'])for(const subject of ['國文','英文']){
 const shard=Catalog.catalog(level,subject);
 for(const book of shard?.books||[]){
  if(!book.publisher)continue;
  const units=(book.units||[]).map(u=>{const original=!!E.lookup({subject,level,bookId:book.bookId,unit:u.unit});const english=English.lookup({subject,level,bookId:book.bookId,unit:u.unit,selected:u.details||[]});return {unit:u.unit,basis:original?'public-original-reference':english?'attested-partial-reference':'outline-only',original,lexical:!!english?.words,grammar:!!english?.grammar};});
  rows.push({level,subject,bookId:book.bookId,edition:book.edition,total:units.length,matched:units.filter(u=>u.original).length,lexical:units.filter(u=>u.lexical).length,grammar:units.filter(u=>u.grammar).length,units});
 }
}
const totals={};
for(const r of rows){const t=totals[r.subject]??={books:0,units:0,matched:0,lexical:0,grammar:0};t.books++;t.units+=r.total;t.matched+=r.matched;t.lexical+=r.lexical;t.grammar+=r.grammar;}
console.log(JSON.stringify({revision:E.REVISION,englishRevision:English.REVISION,totals,books:rows,note:'Original and partial lexical/grammar references are distinct, neither is complete verified publisher content.'},null,2));
