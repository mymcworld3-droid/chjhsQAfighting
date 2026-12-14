'use strict';
const data=require('./curriculum-data/senior-english-original-theme.json');
const byKey=new Map(data.rows.map(r=>[JSON.stringify([r.level,r.bookId,r.unit]),r]));
function lookup({subject,level,bookId,unit,selected}={}){
 if(subject!=='英文'||!Array.isArray(selected)||!selected.length)return null;
 const row=byKey.get(JSON.stringify([level,bookId,unit]));if(!row)return null;
 const lexical=selected.some(s=>/(字彙|單字|片語|搭配)/.test(s));const grammar=selected.some(s=>/(文法|句型)/.test(s));
 if(!lexical&&!grammar)return null;
 return {kind:'original-theme-extension',revision:data.revision,...(lexical?{words:row.words,phrases:row.phrases}:{}),...(grammar?{practice:row.practice}:{})};
}
module.exports={lookup,REVISION:data.revision};
