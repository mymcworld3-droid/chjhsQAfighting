'use strict';
// Curated facts, not scraped textbook content. Scope filters are fail-closed.
const data=require('./curriculum-data/senior-english-attested-samples.json');
const byKey=new Map(data.rows.map(r=>[JSON.stringify([r.level,r.bookId,r.unit]),r]));
function lookup({subject,level,bookId,unit,selected}={}){
 if(subject!=='英文'||!Array.isArray(selected)||!selected.length)return null;
 const row=byKey.get(JSON.stringify([level,bookId,unit]));
 if(!row)return null;
 const lexical=selected.some(s=>/(字彙|單字|片語|搭配)/.test(s));
 const grammar=selected.some(s=>/(文法|句型)/.test(s));
 const out={kind:'attested-partial-reference',revision:data.revision,source:row.source,sourceLesson:row.sourceLesson};
 if(lexical){out.words=row.words;out.phrases=row.phrases;out.originalPractice=row.originalPractice;}
 if(grammar&&row.grammar.length)out.grammar=row.grammar;
 return out.words||out.grammar?out:null;
}
module.exports={lookup,REVISION:data.revision};
