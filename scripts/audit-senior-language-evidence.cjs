'use strict';
const Catalog=require('../curriculum-catalog.cjs');
const E=require('../focused-language-evidence.cjs');
const rows=[];
for(const level of ['高中一年級','高中二年級'])for(const subject of ['國文','英文']){
 const shard=Catalog.catalog(level,subject);
 for(const book of shard?.books||[]){
  if(!book.publisher)continue;
  const units=(book.units||[]).map(u=>({unit:u.unit,basis:E.lookup({subject,level,bookId:book.bookId,unit:u.unit})?'public-original-reference':'outline-only'}));
  rows.push({level,subject,bookId:book.bookId,edition:book.edition,total:units.length,matched:units.filter(u=>u.basis==='public-original-reference').length,units});
 }
}
const totals={};
for(const r of rows){const t=totals[r.subject]??={books:0,units:0,matched:0};t.books++;t.units+=r.total;t.matched+=r.matched;}
console.log(JSON.stringify({revision:E.REVISION,totals,books:rows,note:'Public-original match is not verified publisher text, vocabulary or grammar.'},null,2));
