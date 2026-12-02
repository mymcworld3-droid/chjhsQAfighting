'use strict';
// Stage 5: server-side textbook candidates, independent evidence, range draft.
// Never accept document bytes or review assertions from a player or a model.
const {createHash}=require('node:crypto');
const Catalog=require('./curriculum-catalog.cjs');
const {selectableBook}=require('./public/cultivation/curriculum-range-rules.js');
const {describeTask}=require('./adaptive-learning-engine-beta-gemini-contract.cjs');
const T=require('./adaptive-learning-engine-beta-fetch.cjs');
const {quota}=require('./adaptive-learning-engine-beta-search.cjs');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const sha=b=>createHash('sha256').update(b).digest('hex');
const norm=x=>typeof x==='string'?x.normalize('NFKC').replace(/\s+/gu,''):'';
const label=x=>typeof x==='string'&&x.trim()&&x.length<=200&&!/[\u0000-\u001f\u007f<>]/u.test(x);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x);
const unique=a=>new Set(a).size===a.length;
const canon=s=>/^數學(?:A|B|甲|乙)$/.test(s)?'數學':s;
const depsDefault={catalog:Catalog.catalog,isSelectable:selectableBook};
const fields=['bookId','grade','subject','publisher','edition','schoolYear','term','bookLabel'];
function identity(b){
 return {bookId:b.bookId,grade:b.grade,subject:b.subject,publisher:b.publisher??'未標註出版社',edition:b.edition,schoolYear:b.schoolYear??null,term:b.term,bookLabel:b.bookLabel??null};
}
const sameBook=(a,b)=>!!a&&!!b&&fields.every(k=>a[k]===b[k]);
function findBook({grade,subject,bookId}={},deps=depsDefault,{allowLegacy=false}={}){
 if(!label(grade)||!label(subject)||!id(bookId))fail('invalid-book-selection');
 const tracks=subject==='數學'?['數學','數學A','數學B','數學甲','數學乙']:[subject];
 let found=null;
 for(const track of tracks)for(const b of deps.catalog(grade,track)?.books||[]){
  if(b.bookId!==bookId||!deps.isSelectable(b)||(!label(b.publisher)&&!(allowLegacy&&b.legacyVisible===true))||canon(b.subject)!==canon(subject)||b.grade!==grade)continue;
  if(found&&JSON.stringify(found)!==JSON.stringify(b))fail('catalog-book-conflict',409);
  found=b;
 }
 if(!found)fail('catalog-book-unresolved',409);
 return found;
}
function sections(b){
 if(!Array.isArray(b.units)||!b.units.length||b.units.length>100)fail('catalog-sections-invalid',409);
 const out=[];
 for(const [i,u] of b.units.entries()){
  if(!label(u.unit)||!Array.isArray(u.details)||!u.details.length||u.details.length>100||!u.details.every(label)||!unique(u.details.map(norm)))fail('catalog-sections-invalid',409);
  for(const [j,name] of u.details.entries())out.push({chapter:u.unit,chapterOrdinal:i+1,name,sectionOrdinal:j+1,ordinal:out.length+1});
 }
 if(out.length>1000)fail('catalog-sections-invalid',409);
 return out;
}
function searchPlan(selection,deps=depsDefault){
 const b=findBook(selection,deps);
 // Only the selected catalog's public labels, never rawInput, ownerId, photos,
 // learning history, arbitrary text, model URLs or personal exclusions.
 const terms=[b.grade,b.subject,b.publisher,b.edition,b.schoolYear==null?null:b.schoolYear+'學年度',b.bookLabel??b.term];
 if(terms.some(t=>t!==null&&(!label(t)||!/^[\p{L}\p{N}（）()、・．－\- /ⅠⅡⅢⅣⅤ]+$/u.test(t)||/\d{6,}/.test(t))))fail('catalog-public-label-invalid');
 const role=describeTask('search');
 return {book:identity(b),provider:role.provider,api:role.api,tool:role.tool,query:terms.filter(Boolean).join(' ')+' 教科書 目次 章節',requiresEducationPermission:true,requiresGroundingPermission:true};
}
function safeURL(s){try{return T.safeURL(s).href;}catch{return null;}}
function discoveryCandidates(payload){
 if(!payload||payload.status!=='completed'||!Array.isArray(payload.steps)||payload.steps.length>100)fail('grounding-response-invalid',502);
 const calls=payload.steps.filter(s=>s?.type==='google_search_call'&&Array.isArray(s.arguments?.queries)&&s.arguments.queries.some(q=>typeof q==='string'&&q.trim()));
 if(!calls.length||!payload.steps.some(s=>s?.type==='google_search_result'))fail('grounding-not-observed',502);
 const candidates=[],seen=new Set();
 for(const step of payload.steps)if(step?.type==='model_output'&&Array.isArray(step.content)){
  for(const b of step.content)if(b?.type==='text'&&typeof b.text==='string'&&Array.isArray(b.annotations)){
   for(const a of b.annotations){
    if(a?.type!=='url_citation'||!label(a.title)||!Number.isSafeInteger(a.start_index)||!Number.isSafeInteger(a.end_index)||a.start_index<0||a.end_index<=a.start_index||a.end_index>b.text.length)continue;
    const url=safeURL(a.url);if(!url||seen.has(url)||new URL(url).hostname==='vertexaisearch.cloud.google.com')continue;
    seen.add(url);if(candidates.length<8)candidates.push({url,title:a.title,status:'candidate-unverified',sourceKind:'gemini-grounding'});
   }
  }
 }
 return {candidates,queryCount:calls.reduce((n,s)=>n+s.arguments.queries.filter(q=>typeof q==='string'&&q.trim()).length,0)};
}
// Independent source reader: an internal approved registry supplies the URL,
// not a client or citation. The existing robots/DNS/SSRF limits stay in effect.
function createEvidenceReader({lookup=()=>null,fetchHosts=[],transport=T.requestBytes}={}){
 const f=T.createFetchProvider({allowedHosts:fetchHosts,transport});
 return async sourceId=>{
  if(!id(sourceId))fail('invalid-source-id');
  const record=await lookup(sourceId);
  if(!record||record.sourceId!==sourceId||record.independentSource!==true||record.fetchPermission!==true||record.revoked!==false||!safeURL(record.url))fail('curriculum-source-unapproved',403);
  return f.fetchDocument(record.url);
 };
}
function validDocument(d,r){
 return !!d&&!!r&&Buffer.isBuffer(d.bytes)&&d.bytes.length>0&&d.bytes.length<=4*1024*1024&&
 ['application/pdf','text/html','text/plain'].includes(d.contentType)&&!!safeURL(d.canonicalURL)&&
 d.contentHash===sha(d.bytes)&&d.byteLength===d.bytes.length&&Number.isSafeInteger(d.retrievedAt)&&d.retrievedAt>=0&&
 r.canonicalURL===d.canonicalURL&&r.contentHash===d.contentHash&&r.status==='approved'&&r.revoked===false&&
 r.independentSource===true&&r.originalTextMatched===true&&r.rightsVerified===true&&r.allowMetadataReuse===true&&
 !!label(r.reviewer)&&!!label(r.reviewEvidence)&&!!label(r.rightsEvidence)&&!!label(r.locator)&&
 Number.isSafeInteger(r.reviewedAt)&&r.reviewedAt>=d.retrievedAt;
}
const sectionFields=['chapter','chapterOrdinal','name','sectionOrdinal','ordinal'];
function verifiedBook(b,records=[]){
 if(!Array.isArray(records)||records.length>20)fail('invalid-curriculum-evidence');
 const meta=identity(b),expected=sections(b),support=[],conflicts=[];
 for(const item of records){
  const r=item?.review,d=item?.document;
  if(r?.kind!=='textbook-toc'||r.book?.bookId!==b.bookId||!validDocument(d,r)||r.sourceKind!=='publisher-toc'||r.publisherAuthorityVerified!==true)continue;
  if(!sameBook(r.book,meta)||!Array.isArray(r.sections)||r.sections.length!==expected.length||r.sections.some((x,i)=>!x||!label(x.locator)||sectionFields.some(k=>x[k]!==expected[i][k]))){
   conflicts.push({url:d.canonicalURL,contentHash:d.contentHash,reason:'identity-or-order-conflict'});continue;
  }
  support.push({url:d.canonicalURL,contentHash:d.contentHash,locator:r.locator,locators:r.sections.map(x=>x.locator)});
 }
 const status=conflicts.length?'conflict':support.length?'verified':'uncertain';
 return {book:meta,status,sections:expected.map((x,i)=>({...x,status,evidenceRefs:status==='verified'?support.map(s=>({sourceId:'toc-'+sha(s.url).slice(0,32),locator:s.locators[i],contentHash:s.contentHash})):[]})),evidence:support.map(({locators,...s})=>s),conflicts};
}
function matchSection(rows,value){
 if(!label(value))return [];
 return rows.filter(x=>norm(x.name)===norm(value)||norm(/^\d+\s*[-－–]\s*\d+(?=\s|$)/u.exec(x.name)?.[0])===norm(value));
}
function matchBoundary(rows,value,end=false){
 const direct=matchSection(rows,value);
 if(direct.length)return direct;
 if(!label(value))return [];
 const n=norm(value);
 const chapterRows=rows.filter(x=>norm(x.chapter)===n||norm(/^第\s*[一二三四五六七八九十\d]+\s*章(?=\s|$)/u.exec(x.chapter)?.[0])===n);
 if(!chapterRows.length||new Set(chapterRows.map(x=>x.chapterOrdinal)).size!==1)return [];
 return [end?chapterRows.at(-1):chapterRows[0]];
}
function bookMatches(meta,requested){return !requested||[meta.bookLabel,meta.term].some(x=>x&&norm(x)===norm(requested));}
function sequenceValid(record,books,scheme){
 const r=record?.review,d=record?.document;
 if(!label(scheme)||!validDocument(d,r)||r.kind!=='book-sequence'||!['publisher-sequence','school-course-plan'].includes(r.sourceKind)||r.sequenceAuthorityVerified!==true||norm(r.bookScheme)!==norm(scheme)||!Array.isArray(r.books)||r.books.length<2||r.books.length>30||!r.books.every(x=>x&&id(x.bookId))||!unique(r.books.map(x=>x.bookId)))return false;
 const start=r.books.findIndex(x=>x.bookId===books[0].book.bookId);
 return start>=0&&start+books.length<=r.books.length&&books.every((b,i)=>sameBook(r.books[start+i],b.book));
}
function resolveRange({target,selection,records=[],sequence=null}={},deps=depsDefault){
 if(!target||!label(target.grade)||!label(target.subject)||!selection||!Array.isArray(selection.bookIds)||!selection.bookIds.length||selection.bookIds.length>20||!selection.bookIds.every(id)||!unique(selection.bookIds))fail('invalid-curriculum-range');
 const books=selection.bookIds.map(bookId=>findBook({grade:target.grade,subject:target.subject,bookId},deps));
 const states=books.map(b=>verifiedBook(b,records));
 const result=(status,reason,sections=[])=>({status,reason,books:states,sections,requiresConfirmation:true,requiresConceptResolution:true,resolutionStatus:'draft',confirmedConceptIds:[]});
 const year=/^(\d{3})學年度$/.exec(target.curriculumEdition||'');
 if(books.some(b=>(target.publisher&&target.publisher!==b.publisher&&target.publisher!==b.edition)||(year&&b.schoolYear!==Number(year[1]))))return result('conflict','requested-edition-mismatch');
 if(books.some(b=>b.publisher!==books[0].publisher||b.edition!==books[0].edition||b.schoolYear!==books[0].schoolYear||b.subject!==books[0].subject||b.grade!==books[0].grade))return result('conflict','mixed-editions');
 if(target.curriculumEdition&&!year&&!books.every(b=>[b.curriculumEdition,b.edition].some(x=>x&&norm(x)===norm(target.curriculumEdition))))return result('uncertain','requested-curriculum-edition-unresolved');
 if(states.some(b=>b.status==='conflict'))return result('conflict','source-conflict');
 if(states.some(b=>b.status!=='verified'))return result('uncertain','missing-independent-toc-evidence');
 if(books.length>1&&!sequenceValid(sequence,states,target.bookScheme))return result('uncertain','book-order-unverified');
 if(books.length>1&&target.start?.book&&!target.end?.book)return result('uncertain','requested-end-book-unresolved');
 if(!bookMatches(states[0].book,target.start?.book)||!bookMatches(states.at(-1).book,target.end?.book))return result('uncertain','requested-book-label-unresolved');
 const first=states[0].sections,last=states.at(-1).sections;
 const start=selection.startSection===null?first.slice(0,1):matchBoundary(first,selection.startSection);
 const end=selection.endSection===null?last.slice(-1):matchBoundary(last,selection.endSection,true);
 if(start.length!==1||end.length!==1)return result('uncertain','ambiguous-section');
 if(target.start?.section&&matchBoundary(first,target.start.section).every(s=>s.ordinal!==start[0].ordinal))return result('conflict','start-section-mismatch');
 const requestedEnd=target.end?.section??(books.length===1?target.start?.section:null);
 if(requestedEnd&&matchBoundary(last,requestedEnd,true).every(s=>s.ordinal!==end[0].ordinal))return result('conflict','end-section-mismatch');
 if(books.length===1&&start[0].ordinal>end[0].ordinal)return result('conflict','reversed-section-range');
 const selected=states.flatMap((b,i)=>b.sections.filter(s=>(i!==0||s.ordinal>=start[0].ordinal)&&(i!==states.length-1||s.ordinal<=end[0].ordinal)).map(s=>({...s,bookId:b.book.bookId})));
 return result('verified','independent-evidence-matched',selected);
}
function createCurriculumSearch({authorize=()=>false,router=require('./ai-router.js'),budget=quota(),deps=depsDefault}={}){
 return async(ownerId,selection)=>{
  const plan=searchPlan(selection,deps),permission=await authorize();
  if(permission?.education!==true||permission?.grounding!==true)fail('gemini-grounding-authorization-unverified',503);
  return budget.run(ownerId,async spend=>{
   spend('search');
   const provider=router.buildTaskProviders('quiz-escalate',{geminiOnly:true}).find(p=>p.type==='gemini'&&['gemini-3.5-flash-lite','gemini-3.1-flash-lite'].includes(p.model));
   if(!provider)fail('gemini-search-provider-unconfigured',503);
   const payload=await router.requestGeminiGrounding(provider,plan.query,{authorize});
   const current=await authorize();
   if(current?.education!==true||current?.grounding!==true)fail('gemini-grounding-authorization-unverified',503);
   return {...discoveryCandidates(payload),book:plan.book,provider:'gemini',status:'candidate-unverified',verified:false};
  });
 };
}
module.exports={identity,findBook,sections,searchPlan,discoveryCandidates,createEvidenceReader,validDocument,verifiedBook,resolveRange,createCurriculumSearch};
