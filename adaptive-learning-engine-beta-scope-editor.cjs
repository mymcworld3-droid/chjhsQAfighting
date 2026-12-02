'use strict';
const {createHash,randomUUID}=require('node:crypto');
const Catalog=require('./curriculum-catalog.cjs');
const index=require('./public/curriculum-data/index.json');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Cur=require('./adaptive-learning-engine-beta-curriculum.cjs');
const K=require('./adaptive-learning-engine-beta-knowledge.cjs');
const {selectableBook}=require('./public/cultivation/curriculum-range-rules.js');
const {betaEnabled,earlyPreviewEnabled}=require('./adaptive-learning-engine-beta-api.cjs');
const {createProductionStore}=require('./adaptive-learning-engine-beta-privacy.cjs');
const path='/api/adaptive-learning-engine-beta/scope-editor';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const norm=x=>x.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const keys=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const text=(x,n)=>typeof x==='string'&&x.trim()&&x.length<=n&&!/[\u0000-\u001f\u007f<>]/u.test(x);
const ids=x=>Array.isArray(x)&&x.length<=100&&x.every(C.isId)&&new Set(x).size===x.length;
const selectionValid=s=>keys(s,['grade','subject','bookId'])&&text(s.grade,80)&&text(s.subject,80)&&C.isId(s.bookId);
const pairs=index.entries.map(e=>({grade:e.grade,subject:e.subject}));
function books(grade,subject,{allowLegacy=false}={}){
 if(!pairs.some(p=>p.grade===grade&&p.subject===subject))fail('unknown-catalog-subject');
 return (Catalog.catalog(grade,subject)?.books||[]).filter(b=>selectableBook(b)&&b.grade===grade&&b.subject===subject&&(b.publisher||allowLegacy&&b.legacyVisible===true)).map(Cur.identity);
}
const cache=K.createTemplateCache(),build=K.createKnowledgeBuilder({cache});
function revision(n){return parseInt(hash([n.descriptorHash,n.tocEvidenceHash,n.evidenceRefs]).slice(0,12),16)+1;}
function graphHash(g){return hash([g.registryRevision,g.status,g.conceptStatus,g.sections.map(s=>[s.id,s.status,s.evidenceRefs]),g.concepts.map(n=>[n.id,n.status,n.descriptorHash,n.tocEvidenceHash,n.evidenceRefs])]);}
// Exact phrase/alias matching only. Unknown or ambiguous language stays pending.
// Explicit exclusion of an existing hard boundary never broadens the scope.
function exclusions(graph,raw,selectedIds=[]){
 if(typeof raw!=='string'||raw.length>1000||/[\u0000-\u0008\u000b-\u001f\u007f<>]/u.test(raw))fail('invalid-exclusion-text');
 const chunks=raw.split(/[、，,；;。\n]+/u).map(x=>x.trim()).filter(Boolean);
 if(chunks.length>40||chunks.some(x=>x.length>200))fail('invalid-exclusion-text');
 const excluded=new Set(),pending=[],constraints=[];
 for(const chunk of new Set(chunks)){
  const phrase=chunk.replace(/^(?:請)?(?:不要考|不想考|不考|不要|排除|不含|尚未學|未學|沒學|不包含)\s*/u,'').trim();
  if(!phrase){pending.push(chunk);continue;}
  const matches=graph.concepts.filter(n=>[n.name,...n.aliases].some(x=>norm(x)===norm(phrase)));
  if(matches.length===1){
   const n=matches[0];excluded.add(n.id);for(const child of n.childIds)excluded.add(child);
   continue;
  }
  const chosen=graph.concepts.filter(n=>selectedIds.includes(n.id)&&!excluded.has(n.id));
  const bounded=chosen.filter(n=>n.level==='skill'&&n.excludedContent.some(x=>norm(x)===norm(phrase)||(norm(phrase)==='三維向量'&&['三維','空間向量'].includes(norm(x)))));
  if(!matches.length&&chosen.length&&bounded.length===chosen.length){for(const n of bounded)constraints.push({conceptId:n.id,skill:phrase});continue;}
  pending.push(chunk);
 }
 return {excluded,unresolved:[...new Set(pending)],constraints};
}
function createEditor({resolveEvidence=async()=>({records:[],boundaryRecords:[]}),now=Date.now,uuid=randomUUID,catalogPractice=false}={}){
 async function preview(selection){
  if(!selectionValid(selection))fail('invalid-book-selection');
  const b=Cur.findBook(selection,undefined,{allowLegacy:catalogPractice}),proof=b.publisher?await resolveEvidence(selection):{records:[],boundaryRecords:[]};
  if(!proof||!Array.isArray(proof.records)||!Array.isArray(proof.boundaryRecords))fail('evidence-unavailable',503);
  const input={target:{grade:selection.grade,subject:selection.subject,start:null,end:null},selection:{bookIds:[selection.bookId],startSection:null,endSection:null},records:proof.records};
  const verified=b.publisher?build(input,proof.boundaryRecords):{status:'uncertain'};
  const graph=verified.status==='verified'?verified:catalogPractice&&verified.status!=='conflict'?K.catalogKnowledge(selection,{cache}):K.previewKnowledge(selection,{cache});
  if(verified.status==='conflict'){graph.status='conflict';graph.reason=verified.reason;}
  if(graph.concepts.length>500)fail('scope-too-large',409);
  return {book:Cur.identity(b),selection,graph,graphHash:graphHash(graph)};
 }
 async function save(session,owner,body){
  if(!keys(body,['scopeId','expectedRevision','selection','selectedIds','exclusionText','graphHash'])||!(body.scopeId===null||C.isId(body.scopeId))||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||!ids(body.selectedIds)||typeof body.graphHash!=='string')fail('invalid-scope-save');
  if(body.scopeId===null&&!body.selectedIds.length)fail('empty-new-scope');
  if((body.scopeId===null)!==(body.expectedRevision===0))fail('invalid-scope-revision');
  const current=body.scopeId===null?null:await session.read('scope',body.scopeId);
  if(body.scopeId!==null&&(!current?.editor||current.revision!==body.expectedRevision))fail('stale-scope-revision',409);
  if(current?.editor&&current.editor.selection.bookId!==body.selection?.bookId)fail('use-new-scope-for-other-book',409);
  const p=await preview(body.selection);
  if(p.graphHash!==body.graphHash)fail('scope-graph-changed',409);
  const g=p.graph,byId=new Map(g.concepts.map(n=>[n.id,n]));
  if(body.selectedIds.some(x=>!byId.has(x)||(byId.get(x).level!=='skill'&&byId.get(x).childIds.length)))fail('unknown-or-nonleaf-concept');
  const e=exclusions(g,body.exclusionText,body.selectedIds),selected=body.selectedIds.filter(x=>!e.excluded.has(x));
  const confirmed=e.unresolved.length?[]:selected.filter(x=>{
   const n=byId.get(x),parent=byId.get(n.parentId);
   return (g.status==='verified'||catalogPractice&&g.status==='catalog-practice')&&n.level==='skill'&&(n.status==='verified'||catalogPractice&&n.status==='catalog-practice')&&(parent?.status==='verified'||catalogPractice&&parent?.status==='catalog-practice')&&n.assessmentModes.length&&!e.excluded.has(n.parentId);
  });
  const modes=[...new Set(confirmed.flatMap(x=>byId.get(x).assessmentModes))];
  const scopeId=body.scopeId||uuid(),resolutionStatus=confirmed.length?(confirmed.length===selected.length?'confirmed':'partial'):'draft';
  // The explicit user choices are saved privately even when no concept has
  // sufficient source evidence. They cannot be used as question authorization.
  const personalExclusions=[...e.excluded].filter(x=>byId.has(x)).map(x=>({conceptId:x,skill:byId.get(x).name})).concat(e.constraints);
  const value=C.validate('scope',{schemaVersion:C.VERSION,createdAt:now(),ownerId:owner,scopeId,revision:body.expectedRevision+1,confirmedConceptIds:confirmed,conceptVersions:confirmed.map(x=>({conceptId:x,revision:revision(byId.get(x))})),assessmentModes:modes,personalExclusions,editionIds:confirmed.length?[p.book.bookId]:[],resolutionStatus,rawInput:[p.book.grade,p.book.subject,p.book.publisher,p.book.bookLabel||p.book.term].join(' ').slice(0,2000),locale:'zh-TW',editor:{selection:p.selection,selectedIds:selected,exclusionText:body.exclusionText,graphHash:p.graphHash,unresolvedExclusions:e.unresolved}});
  return session.append('scope',value);
 }
 async function undo(session,owner,{scopeId,expectedRevision}){
  if(!C.isId(scopeId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<2)fail('no-previous-scope');
  const current=await session.read('scope',scopeId);
  if(!current||current.revision!==expectedRevision)fail('stale-scope-revision',409);
  const old=await session.readScopeRevision(scopeId,expectedRevision-1);
  if(!old?.editor)fail('no-previous-editor-scope',409);
  const p=await preview(old.editor.selection);
  // Undo is a new version, revalidated against current evidence; never revive
  // an old head or old jobs. Changed descriptor requires explicit new choices.
  if(p.graphHash!==old.editor.graphHash)fail('scope-graph-changed',409);
  return save(session,owner,{scopeId,expectedRevision,selection:old.editor.selection,selectedIds:old.editor.selectedIds,exclusionText:old.editor.exclusionText,graphHash:p.graphHash});
 }
 return {preview,save,undo};
}
function createHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req),storeFactory=()=>createProductionStore({env,verify}),editor=require('./adaptive-learning-engine-beta-trusted-registry.cjs').productionEditor(env)}={}){
 const publicEditor=createEditor();
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const full=betaEnabled(env),previewOnly=!full&&earlyPreviewEnabled(env);
  const stillAllowed=()=>full?betaEnabled(env):earlyPreviewEnabled(env);
  if(!full&&!previewOnly)return res.status(404).json({ok:false,error:'beta-disabled'});
  try{
   const owner=await verify(req);if(!C.isUid(owner))fail('authentication-required',401);
   if(!stillAllowed())fail('beta-disabled',404);
   const b=req.body;if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>16000)fail('invalid-request');
   let result;
   if(keys(b,['action'])&&b.action==='catalog')result={pairs};
   else if(keys(b,['action','grade','subject'])&&b.action==='books')result={books:books(b.grade,b.subject,{allowLegacy:full&&!require('./adaptive-learning-engine-beta-api.cjs').productionTrustConfigured(env)})};
   else if(keys(b,['action','selection'])&&b.action==='preview')result=await (previewOnly?publicEditor:editor).preview(b.selection);
   else{
    if(previewOnly)fail('beta-preview-read-only',403);
    const session=await storeFactory().forRequest(req);
    if(keys(b,['action'])&&b.action==='list')result=await session.listScopes();
    else if(keys(b,['action'])&&b.action==='active')result=await session.activeMode();
    else if(keys(b,['action','scopeId','scopeRevision'])&&b.action==='activate')result=await session.activeMode(b.scopeId,b.scopeRevision);
    else if(keys(b,['action','scope'])&&b.action==='save')result={scope:await editor.save(session,owner,b.scope)};
    else if(keys(b,['action','scopeId','expectedRevision'])&&b.action==='undo')result={scope:await editor.undo(session,owner,b)};
    else fail('invalid-request');
   }
   if(await verify(req)!==owner||!stillAllowed())fail('identity-or-gate-changed',403);
   return res.json({ok:true,...result});
  }catch(e){
   const status=[400,401,403,404,409,429,503].includes(e?.status)?e.status:503;
   const safe=typeof e?.code==='string'&&/^[a-z][a-z0-9-]{0,60}$/.test(e.code)?e.code:'scope-editor-unavailable';
   return res.status(status).json({ok:false,error:safe});
  }
 };
}
function register(app,options){app.post(path,createHandler(options));}
module.exports={path,books,exclusions,createEditor,createHandler,register};
