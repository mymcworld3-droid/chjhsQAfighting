'use strict';
// Trusted server-side stage 6. Never treat player/model payloads as evidence.
const {createHash}=require('node:crypto');
const Catalog=require('./curriculum-catalog.cjs');
const C=require('./adaptive-learning-engine-beta-curriculum.cjs');
const {describeTask}=require('./adaptive-learning-engine-beta-gemini-contract.cjs');
const {selectableBook}=require('./public/cultivation/curriculum-range-rules.js');
const guide=require('./curriculum-data/grade11-section-guidance.json');
const VERSION=1,depsDefault={catalog:Catalog.catalog,isSelectable:selectableBook};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=(prefix,...x)=>prefix+'-'+hash(x).slice(0,32);
const norm=x=>typeof x==='string'?x.normalize('NFKC').replace(/\s+/gu,'').toLowerCase():'';
const label=(x,max=200)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u001f\u007f<>]/u.test(x);
const unique=a=>[...new Map(a.map(x=>[norm(x),x])).values()];
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const canonical=s=>/^數學(?:A|B|甲|乙)$/.test(s)?'數學':s;
const sectionLabel=s=>norm(Catalog.sectionName(s));
const plane=[
 ['coordinate-dot','二維坐標內積計算','計算'],['bilinear','內積雙線性運算','運算推理'],['orthogonal','垂直條件與參數','條件判斷'],['length','向量長度與內積','計算'],['angle','兩平面向量夾角','計算']];
function mapped(b,s){
 const rows=b.units[s.chapterOrdinal-1]?.concepts?.filter(x=>x.name===s.name)||[];
 if(rows.length!==1||rows[0].status!=='scope-reviewed'||!rows[0].conceptId)return null;
 const c=Catalog.concept(rows[0].conceptId);
 return c?.status==='scope-reviewed'&&c.scopeReviewStatus==='reviewed'&&c.subject===canonical(b.subject)&&c.grades.includes(b.grade)?c:null;
}
function guidance(b,s){
 const rows=guide.rows.filter(r=>b.grade===guide.grade&&r.subject===b.subject&&r.term===b.term&&r.labels.some(x=>sectionLabel(x)===sectionLabel(s.name)));
 return rows.length===1?rows[0]:null;
}
function split(b,c,g){
 const a=g?.allowedContent||[],has=x=>a.includes(x);
 if(c?.conceptId==='math-plane-vector-dot-product')return ['plane-dot','僅二維向量',plane,['平面向量投影作為獨立考點']];
 if(c?.conceptId==='math-space-vector-dot-product')return ['space-dot','僅三維向量',[['coordinate-dot','三維坐標內積計算','計算'],['orthogonal','空間向量正交條件','條件判斷'],['length','空間向量長度','計算'],['angle','空間向量夾角','計算']],[]];
 if(c?.conceptId==='math-plane-vector-projection')return ['plane-projection','僅二維投影',[['projection','平面向量投影','計算']],[]];
 if(b.subject==='化學'&&has('速率式、反應級數及速率常數')&&has('初速法'))return ['rate-law','不使用積分速率律',[['rate-law','速率定律式','觀念辨識'],['order','反應級數','實驗數據判讀'],['constant','速率常數','計算'],['initial-rate','初速率法','實驗數據判讀']],[]];
 if(b.subject==='化學'&&has('平均與瞬時反應速率的意義'))return ['rate-basic','限本節',[['meaning','平均與瞬時反應速率','觀念辨識'],['graph','濃度時間圖','圖表判讀'],['ratio','反應式係數與各物質速率','計算']],[]];
 if(b.subject==='物理'&&has('兩質點間的萬有引力'))return ['gravity','平方反比與質量關係',[['force','兩質點間的萬有引力','計算'],['ratio','平方反比及質量關係','比例推理']],[]];
 if(b.subject==='物理'&&has('圓軌道速率、週期與軌道半徑'))return ['orbit','限圓軌道',[['centripetal','萬有引力提供向心力','觀念辨識'],['speed','圓軌道速率','計算'],['period','週期與軌道半徑','比例推理']],[]];
 if(b.subject==='物理'&&has('克卜勒三定律'))return ['kepler','限本節',[['laws','克卜勒三定律','觀念辨識'],['period','行星軌道與週期關係','比例推理'],['link','萬有引力和行星運動的關聯','觀念辨識']],[]];
 return ['general','深度待核對',a.map(x=>['editorial-'+hash(norm(x)).slice(0,16),x,null]),[]];
}
const toolsByKind=Object.freeze({'plane-dot':['平面向量坐標','向量長度','三角比'],'space-dot':['空間向量坐標','向量長度','三角比'],'plane-projection':['平面向量內積','向量長度'],'rate-law':['比例與比值','實驗資料表判讀','基本代數'],'rate-basic':['反應式係數','濃度與時間單位'],'gravity':['平方反比','基本代數'],'orbit':['向心力','圓周運動'],'kepler':['比例關係']});
const aliasesByKind=Object.freeze({'rate-law':{'initial-rate':['初速法'],'order':['反應的級數'],'constant':['速率常數 k']},'plane-dot':{'coordinate-dot':['二維向量內積計算'],'orthogonal':['垂直判定'],'angle':['平面向量夾角']},'gravity':{'ratio':['平方反比關係']}});
function template(b,s){
 const c=mapped(b,s),g=guidance(b,s),[kind,depth,rows,extra]=split(b,c,g);
 const sectionId=id('section',b.bookId,s.chapterOrdinal,s.sectionOrdinal,norm(s.name));
 const mainId=id('concept',sectionId,c?.conceptId||sectionLabel(s.name));
 const common={sectionId,bookId:b.bookId,kind,excludedContent:unique([...(c?.excludedContent||[]),...(g?.excludedContent||[]),...extra]),
  prerequisiteConceptIds:[...(c?.prerequisites||[])],prerequisiteNotes:c?.prerequisiteNotes||null,prerequisiteTools:[...(toolsByKind[kind]||[])],
  sourceLabels:[...(c?.sourceIds||[]),...(g?['curriculum-data/grade11-section-guidance.json']:[])]};
 const skills=rows.map(([key,name,mode])=>({...common,id:id('skill',mainId,key),key,parentId:mainId,canonicalConceptId:null,level:'skill',name,aliases:[...(aliasesByKind[kind]?.[key]||[])],allowedContent:[name],assessmentModes:mode?[mode]:[],depthLimit:depth,childIds:[]}));
 const main={...common,id:mainId,parentId:sectionId,canonicalConceptId:c?.conceptId||null,level:'main',name:c?.name||Catalog.sectionName(s.name),aliases:unique([...(c?.aliases||[]),...(g?.labels||[])].filter(x=>norm(x)!==norm(c?.name||Catalog.sectionName(s.name)))),allowedContent:unique(g?.allowedContent||c?.allowedContent||[]),assessmentModes:[],depthLimit:depth,childIds:skills.map(x=>x.id)};
 return {sectionId,main,skills};
}
// Only deterministic editorial templates cached. Independent evidence is
// recomputed every time, including revocation. No player or Gemini output cached.
function createTemplateCache({limit=128,ttlMs=300000,now=Date.now}={}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>3600000)fail('invalid-knowledge-cache');
 const m=new Map();
 return {get(b,s,revision=Catalog.revision){
  const k=hash([VERSION,revision,b,s.chapterOrdinal,s.sectionOrdinal,s.name]),t=now();if(!Number.isFinite(t))fail('invalid-clock');
  let e=m.get(k);if(!e||t<e.time||t-e.time>=ttlMs)e={time:t,value:template(b,s)};
  m.delete(k);m.set(k,e);while(m.size>limit)m.delete(m.keys().next().value);
  return structuredClone(e.value);
 },size:()=>m.size,clear:()=>m.clear()};
}
function evidence(n,toc,records){
 const descriptorHash=hash(n),tocEvidenceHash=hash(toc),refs=[];let conflict=false;
 for(const item of records){
  const r=item?.review,d=item?.document;
  if(r?.kind!=='concept-boundary'||r.conceptId!==n.id||r.sectionId!==n.sectionId||!C.validDocument(d,r)||r.scopeAuthorityVerified!==true)continue;
  if(r.descriptorHash!==descriptorHash||r.tocEvidenceHash!==tocEvidenceHash){conflict=true;continue;}
  refs.push({sourceId:id('boundary',d.canonicalURL),locator:r.locator,contentHash:d.contentHash});
 }
 const status=conflict?'conflict':toc.length&&refs.length&&n.allowedContent.length?'verified':'uncertain';
 return {...n,descriptorHash,tocEvidenceHash,status,evidenceRefs:status==='verified'?refs:[]};
}
function createKnowledgeBuilder({cache=createTemplateCache(),deps=depsDefault}={}){
 return (rangeInput,records=[])=>{
  if(!Array.isArray(records)||records.length>500)fail('invalid-boundary-records');
  const range=C.resolveRange(rangeInput,deps),out={schemaVersion:VERSION,registryRevision:Catalog.revision,status:range.status,reason:range.reason,chapters:[],sections:[],concepts:[],confirmedConceptIds:[],requiresConfirmation:true};
  out.conceptStatus='unresolved';
  if(range.status!=='verified')return out;
  const chapters=new Map();
  for(const s of range.sections){
   const b=C.findBook({grade:rangeInput.target.grade,subject:rangeInput.target.subject,bookId:s.bookId},deps),t=cache.get(b,s);
   const chapterId=id('chapter',b.bookId,s.chapterOrdinal,norm(s.chapter));
   if(!chapters.has(chapterId))chapters.set(chapterId,{id:chapterId,bookId:b.bookId,name:s.chapter,ordinal:s.chapterOrdinal,sectionIds:[]});
   chapters.get(chapterId).sectionIds.push(t.sectionId);
   out.sections.push({id:t.sectionId,parentId:chapterId,bookId:b.bookId,name:s.name,ordinal:s.ordinal,status:'verified',evidenceRefs:structuredClone(s.evidenceRefs),conceptIds:[t.main.id]});
   for(const n of [t.main,...t.skills])out.concepts.push(evidence(n,s.evidenceRefs,records));
  }
  out.chapters=[...chapters.values()];out.conceptStatus=out.concepts.some(n=>n.status==='conflict')?'conflict':out.concepts.length&&out.concepts.every(n=>n.status==='verified')?'verified':'uncertain';return out;
 };
}
// Public catalog preview only. The same stable IDs, but no verified claims.
function previewKnowledge(selection,{cache=createTemplateCache(),deps=depsDefault,allowLegacy=false}={}){
 const b=C.findBook(selection,deps,{allowLegacy}),out={schemaVersion:VERSION,registryRevision:Catalog.revision,status:'uncertain',conceptStatus:'uncertain',reason:'missing-independent-toc-evidence',chapters:[],sections:[],concepts:[],confirmedConceptIds:[],requiresConfirmation:true};
 const chapters=new Map();
 for(const s of C.sections(b)){
  const t=cache.get(b,s),chapterId=id('chapter',b.bookId,s.chapterOrdinal,norm(s.chapter));
  if(!chapters.has(chapterId))chapters.set(chapterId,{id:chapterId,bookId:b.bookId,name:s.chapter,ordinal:s.chapterOrdinal,sectionIds:[]});
  chapters.get(chapterId).sectionIds.push(t.sectionId);
  out.sections.push({id:t.sectionId,parentId:chapterId,bookId:b.bookId,name:s.name,ordinal:s.ordinal,status:'uncertain',evidenceRefs:[],conceptIds:[t.main.id]});
  for(const n of [t.main,...t.skills])out.concepts.push(evidence(n,[],[]));
 }
 out.chapters=[...chapters.values()];return out;
}

// Ordinary practice uses a selectable, source-backed edition's existing scope
// descriptors. "verified" here is local catalog-boundary verification, NOT
// independent signed source approval.
function catalogKnowledge(selection,{cache=createTemplateCache(),deps=depsDefault}={}){
 const b=C.findBook(selection,deps,{allowLegacy:true}),g=previewKnowledge(selection,{cache,deps,allowLegacy:true});
 const sourceBacked=!b.legacyVisible&&label(b.scopeSelectionStatus||'')&&Array.isArray(b.sources)&&b.sources.some(s=>typeof s.url==='string'&&s.url.startsWith('https://'));

 const ss=C.sections(b),byId=new Map(g.concepts.map(n=>[n.id,n]));
 for(const [i,s] of ss.entries()){
  const section=g.sections[i],parent=byId.get(section.conceptIds[0]),row=b.units[s.chapterOrdinal-1]?.concepts?.find(c=>c.name===s.name);
  const reviewed=mapped(b,s),guid=guidance(b,s);
  // A table of contents alone does not prove a detailed concept.
  const known=unique((guid?.allowedContent||reviewed?.allowedContent||row?.allowedContent||[]).filter(x=>label(x)));
  const provisional=!sourceBacked||!known.length;
  const allowed=known.length?known:[parent.name];
  const excluded=unique([...(parent.excludedContent||[]),...(row?.excludedContent||[])].filter(x=>label(x)));
  const proof=[{sourceId:'catalog-'+hash([b.bookId,b.scopeSelectionStatus]).slice(0,32),locator:'section '+s.ordinal,contentHash:hash([C.identity(b),b.scopeSelectionStatus,b.sources,b.scopeEvidence??null,s,allowed,excluded,reviewed??null,guid??null,row??null])}];
  section.status=provisional?'catalog-practice':'verified';section.evidenceRefs=provisional?[]:proof;
  const children=parent.childIds.map(id=>byId.get(id)).filter(Boolean);
  if(!children.length){
   for(const name of allowed){
    const child={...parent,id:id('skill',parent.id,'catalog-'+hash(norm(name)).slice(0,16)),key:'catalog-'+hash(norm(name)).slice(0,16),parentId:parent.id,canonicalConceptId:null,level:'skill',kind:'general',name,aliases:[],allowedContent:[name],assessmentModes:['標準應用'],depthLimit:'僅指定教材節次及考點',childIds:[]};
    children.push(child);g.concepts.push(child);byId.set(child.id,child);
   }
  }
  parent.childIds=children.map(n=>n.id);parent.allowedContent=allowed;parent.excludedContent=excluded;
  for(const n of [parent,...children]){
   n.excludedContent=excluded;
   if(n.level==='skill'&&!n.assessmentModes.length){n.assessmentModes=['標準應用'];n.depthLimit='僅指定教材節次及考點';}
   if(n.level==='skill'&&!n.allowedContent.length)continue;
   const {descriptorHash,tocEvidenceHash,status,evidenceRefs,...descriptor}=n;
   n.descriptorHash=hash(descriptor);n.tocEvidenceHash=hash(provisional?['catalog-practice',C.identity(b),s,allowed,excluded]:proof);n.status=provisional?'catalog-practice':'verified';n.evidenceRefs=provisional?[]:proof;
  }
 }
 if(g.sections.some(s=>s.status==='catalog-practice')){g.status='catalog-practice';g.reason='repository-catalog-scope-with-warning';g.conceptStatus='catalog-practice';}
 else if(g.sections.some(s=>s.status==='verified')){g.status='verified';g.reason='repository-catalog-scope';g.conceptStatus=g.concepts.every(n=>n.status==='verified')?'verified':'uncertain';}
 return g;
}

// Catalog practice is a separate eligibility state, never a verified source.
const practiceUsable=n=>n?.status==='verified'||n?.status==='catalog-practice';
function resolveAlias(graph,name){
 const ids=label(name)?graph.concepts.filter(n=>[n.name,...n.aliases].some(x=>norm(x)===norm(name))).map(n=>n.id):[];
 return {status:ids.length===1?'matched':ids.length?'ambiguous':'unresolved',ids};
}
// Only checks trusted current graph + explicit selection. This is not a
// substitute for stage 17 independent semantic question review.
function checkBoundary(graph,{skillId,confirmedIds=[],assessmentMode,requiredConceptIds=[],text='',personalExcludedIds=[]}={}){
 const deny=reason=>({allowed:false,reason,requiresSemanticReview:true});
 if(!Array.isArray(confirmedIds)||!Array.isArray(requiredConceptIds)||!Array.isArray(personalExcludedIds)||typeof text!=='string'||text.length>24000)return deny('invalid-boundary-request');
 const n=graph.concepts.find(x=>x.id===skillId),p=graph.concepts.find(x=>x.id===n?.parentId);
 if(!n||n.level!=='skill'||!practiceUsable(n)||!practiceUsable(p)||!confirmedIds.includes(skillId)||personalExcludedIds.includes(skillId)||personalExcludedIds.includes(p.id))return deny('unconfirmed-or-excluded-skill');
 if(!n.assessmentModes.includes(assessmentMode))return deny('assessment-mode-not-allowed');
 // Prerequisites can be used as tools, not independently selected skills.
 if(requiredConceptIds.some(x=>personalExcludedIds.includes(x)||(x!==skillId&&!n.prerequisiteConceptIds.includes(x)&&!graph.concepts.some(c=>c.id===x&&c.level==='skill'&&practiceUsable(c)&&confirmedIds.includes(x)&&!personalExcludedIds.includes(c.parentId)&&graph.concepts.some(p=>p.id===c.parentId&&practiceUsable(p))))))return deny('prerequisite-or-concept-unverified');
 const t=text.normalize('NFKC');
 if(['plane-dot','plane-projection'].includes(n.kind)&&/空間向量|三維|三度空間|立體向量|\b3D\b|外積|三階行列式|\\mathbb\s*\{R\}\s*\^\s*\{?3|[（(][^()（）,，]{1,18}[,，][^()（）,，]{1,18}[,，][^()（）,，]{1,18}[）)]/iu.test(t))return deny('plane-space-boundary');
 if(n.kind==='plane-dot'&&/投影/u.test(t))return deny('projection-not-selected');
 if(n.kind==='rate-law'&&/積分速率[律式]|微分方程|半衰期|integrated rate law/iu.test(t))return deny('rate-law-depth');
 if(n.excludedContent.some(x=>norm(t).includes(norm(x))))return deny('excluded-content');
 return {allowed:true,reason:'structural-boundary-passed',requiresSemanticReview:true};
}
const keys=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
function normalizeProposals(data){
 if(!keys(data,['concepts'])||!Array.isArray(data.concepts)||data.concepts.length>12)fail('invalid-concept-proposal');
 const names=['name','aliases','allowedContent','excludedContent','prerequisiteTools','assessmentModes','depthLimit'];
 const out=data.concepts.map(n=>{
  if(!keys(n,names)||!label(n.name)||!label(n.depthLimit,400)||!names.slice(1,-1).every(k=>Array.isArray(n[k])&&n[k].length<=40&&n[k].every(x=>label(x))&&unique(n[k]).length===n[k].length)||!n.allowedContent.length||n.allowedContent.some(x=>n.excludedContent.some(y=>norm(x)===norm(y))))fail('invalid-concept-proposal');
  return {...structuredClone(n),status:'uncertain',evidenceRefs:[]};
 });
 if(unique(out.map(n=>n.name)).length!==out.length)fail('duplicate-concept-proposal');return out;
}
function createConceptProposer({authorize=()=>false,router=require('./ai-router.js'),deps=depsDefault}={}){
 return async(selection,ordinal)=>{
  const b=C.findBook(selection,deps),s=C.sections(b).find(x=>x.ordinal===ordinal);if(!s)fail('unknown-section');
  if((await authorize())?.education!==true)fail('gemini-education-authorization-unverified',503);
  const task=describeTask('analyze'),prompt='只將公開教材節次拆成未核對候選觀念。不搜尋、不出題、不捏造證據。JSON concepts 陣列，每項 name, aliases, allowedContent, excludedContent, prerequisiteTools, assessmentModes, depthLimit。資料：'+JSON.stringify({book:C.identity(b),section:s});
  const r=await router.generateJSON(prompt,{task:task.task,geminiOnly:true,validate:normalizeProposals});
  if(!/^gemini-\d+-gemini-/i.test(r?.provider||'')||!/^gemini-/i.test(r?.model||'')||(await authorize())?.education!==true)fail('beta-provider-or-authorization-invalid',503);
  return {provider:'gemini',status:'uncertain',concepts:normalizeProposals(r.data).map(n=>({...n,id:id('proposal',b.bookId,s.ordinal,norm(n.name))})),confirmedConceptIds:[]};
 };
}
module.exports={VERSION,practiceUsable,previewKnowledge,catalogKnowledge,createTemplateCache,createKnowledgeBuilder,resolveAlias,checkBoundary,normalizeProposals,createConceptProposer};
