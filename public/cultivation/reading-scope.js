/* Language practice is grade based; never a publisher/textbook reference. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QAReadingScope=api;})(globalThis,()=>{
'use strict';
const VERSION='reading-v1',TEXTBOOK_VERSION='senior-textbook-v12',TOPIC='閱讀理解';
const subject=value=>['國文','國語','國語文'].includes(value)?'國文':['英文','英語'].includes(value)?'英文':'';
function grade(value){
 const s=String(value||''),m=s.match(/(國小|國中|高中|高職)([一二三四五六1-6])年級/),n='一二三四五六'.indexOf(m?.[2])+1||Number(m?.[2]);
 if(m)return (m[1]==='國小'?0:m[1]==='國中'?6:9)+n;
 const j=s.match(/^([七八九789])(?:上|下|年級)/);
 if(j)return ({七:7,八:8,九:9})[j[1]]||Number(j[1]);
 return /大學|研究所/.test(s)?12:/國小/.test(s)?3:/高中|高職/.test(s)?10:7;
}
const name=n=>n<=6?'國小'+'一二三四五六'[n-1]+'年級':n<=9?'國中'+'一二三'[n-7]+'年級':'高中'+'一二三'[Math.min(2,n-10)]+'年級';
function unit(s,g){const v=subject(s);return {path:v+'/'+name(grade(g))+'/閱讀理解/'+v,detail:TOPIC,sub_topics:[]};}
function normalizeUnits(items,profileGrade){
 const out=[],seen=new Set();
 for(const u of Array.isArray(items)?items:[]){
   const parts=String(u?.path||'').split('/'),s=subject(parts[0]),v=s?unit(s,parts[1]||profileGrade):u;
   if(!s){out.push(v);continue;}
   if(!seen.has(v.path)){seen.add(v.path);out.push(v);}
 }return out;
}
// Only solo focused practice opts into exact high-school textbook scopes.
// Combat and legacy grade-based reading continue using normalizeUnits.
const seniorLanguage=(s,g)=>!!subject(s)&&['高中一年級','高中二年級'].includes(g);
function isSeniorTextbookUnit(u){
 const parts=String(u?.path||'').split('/');
 return seniorLanguage(parts[0],parts[1])&&typeof u.curriculum?.bookId==='string'&&
  !!u.curriculum.bookId&&typeof u.curriculum.edition==='string'&&!!u.curriculum.edition&&
  typeof u.curriculum.term==='string'&&!!u.curriculum.term&&Array.isArray(u.sub_topics)&&u.sub_topics.length>0;
}
function normalizeFocusedUnits(items,profileGrade){
 const out=[],seenReading=new Set();
 for(const u of Array.isArray(items)?items:[]){
   if(isSeniorTextbookUnit(u)){out.push(u);continue;}
   const v=normalizeUnits([u],profileGrade)[0];
   if(!v)continue;
   if(subject(String(v.path||'').split('/')[0])){
     if(seenReading.has(v.path))continue;
     seenReading.add(v.path);
   }
   out.push(v);
 }
 return out;
}
const readingId=v=>/^reading:[a-f0-9]{24}:[123]$/.test(String(v||''))?String(v):'';
return Object.freeze({VERSION,TEXTBOOK_VERSION,TOPIC,subject,grade,name,unit,normalizeUnits,normalizeFocusedUnits,seniorLanguage,isSeniorTextbookUnit,readingId});
});
