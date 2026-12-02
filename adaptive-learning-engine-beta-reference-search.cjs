'use strict';
// Stage 9 internal discovery. No HTTP route, fetch, shared cache, question
// generation, or approval. Only trusted private repository + evidence inputs.
const {createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const Cur=require('./adaptive-learning-engine-beta-curriculum.cjs');
const K=require('./adaptive-learning-engine-beta-knowledge.cjs');
const E=require('./adaptive-learning-engine-beta-scope-editor.cjs');
const I=require('./adaptive-learning-engine-beta-scope-inputs.cjs');
const T=require('./adaptive-learning-engine-beta-fetch.cjs');
const {quota}=require('./adaptive-learning-engine-beta-search.cjs');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const norm=x=>typeof x==='string'?x.normalize('NFKC').replace(/\s+/gu,'').toLowerCase():'';
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const term=x=>typeof x==='string'&&x.trim()&&x.length<=150&&/^[\p{L}\p{N}（）()、・．－\- /ⅠⅡⅢⅣⅤ]+$/u.test(x)&&!/\d{6,}/.test(x);
const permission=p=>p?.education===true&&p?.grounding===true&&p?.referenceDiscovery===true;
const version=n=>parseInt(hash([n.descriptorHash,n.tocEvidenceHash,n.evidenceRefs]).slice(0,12),16)+1;
const requestValid=r=>keys(r,['scopeId','scopeRevision','conceptId','assessmentMode'])&&C.isId(r.scopeId)&&Number.isSafeInteger(r.scopeRevision)&&r.scopeRevision>0&&C.isId(r.conceptId)&&term(r.assessmentMode);
const publicLimits=Object.freeze({
 'plane-dot':'僅二維平面內積 不含三維 外積 獨立投影',
 'plane-projection':'僅二維平面投影 不含三維 外積',
 'space-dot':'僅三維內積 不含外積',
 'rate-law':'僅高中速率定律 不含積分速率律 半衰期 微分方程',
 'rate-basic':'僅反應速率基本定義與計量',
 gravity:'僅萬有引力與平方反比',
 orbit:'僅圓軌道',
 kepler:'僅克卜勒定律'
});
function sameSelection(a,b){return a?.grade===b?.grade&&a?.subject===b?.subject&&a?.bookId===b?.bookId;}
// Re-read scope head and independent current evidence. No caller-supplied
// query, source URL, graph, text, photo, teacher name or learner history.
async function resolveTarget(session,owner,request,{editor=E.createEditor(),teacherReader=I.createTeacherReader(),allowCatalogPractice=false}={}){
 if(!C.isUid(owner)||!requestValid(request))fail('invalid-reference-search');
 const scope=await session.read('scope',request.scopeId);
 if(!scope||scope.ownerId!==owner||scope.scopeId!==request.scopeId||scope.revision!==request.scopeRevision)fail('stale-scope-revision',409);
 C.validate('scope',scope);
 if(!['confirmed','partial'].includes(scope.resolutionStatus)||!scope.confirmedConceptIds.includes(request.conceptId)||!scope.assessmentModes.includes(request.assessmentMode))fail('reference-concept-unconfirmed',409);
 const parts=scope.bundle?.parts||(scope.editor?[scope.editor]:[]);
 const selected=parts.filter(x=>x.selectedIds.includes(request.conceptId));
 if(selected.length!==1||selected[0].unresolvedExclusions.length||scope.bundle?.teacherUnresolved.length)fail('reference-concept-unresolved',409);
 const part=selected[0],p=await editor.preview(part.selection);
 if(p.graphHash!==part.graphHash||(p.graph.status!=='verified'&&!(allowCatalogPractice&&p.graph.status==='catalog-practice'))||!sameSelection(p.selection,part.selection)||p.book.bookId!==part.selection.bookId||!scope.editionIds.includes(p.book.bookId))fail('scope-graph-changed',409);
 const n=p.graph.concepts.find(x=>x.id===request.conceptId),parent=p.graph.concepts.find(x=>x.id===n?.parentId);
 if(!n||!parent||n.bookId!==p.book.bookId||(!n.evidenceRefs?.length&&!(allowCatalogPractice&&n.status==='catalog-practice'))||(!parent.evidenceRefs?.length&&!(allowCatalogPractice&&parent.status==='catalog-practice'))||scope.conceptVersions.find(x=>x.conceptId===n.id)?.revision!==version(n))fail('reference-evidence-changed',409);
 const e=E.exclusions(p.graph,part.exclusionText,part.selectedIds);
 // A private constraint is never copied into a public query. If it is not
 // already a public hard boundary, defer this search rather than leak it.
 if(e.unresolved.length||e.excluded.has(n.id)||e.excluded.has(parent.id))fail('reference-personal-boundary',409);
 const fixed=(scope.personalExclusions||[]).filter(x=>[n.id,parent.id].includes(x.conceptId));
 if(fixed.some(x=>!n.excludedContent.some(y=>norm(y)===norm(x.skill))&&!(norm(x.skill)==='三維向量'&&['plane-dot','plane-projection'].includes(n.kind))))fail('reference-personal-boundary',409);
 if(!K.checkBoundary(p.graph,{skillId:n.id,confirmedIds:scope.confirmedConceptIds,assessmentMode:request.assessmentMode,personalExcludedIds:[...e.excluded]}).allowed)fail('reference-concept-unconfirmed',409);
 if(scope.bundle?.teacher){
  const teacher=await teacherReader(owner,scope.bundle.teacher),rule=I.teacherAllowed([p],teacher);
  if(!rule.allowed.has(n.id)||rule.unresolved.length)fail('teacher-scope-changed',409);
 }
 // Reconstruct public metadata from the actual catalog, not stored rawInput.
 const book=Cur.identity(Cur.findBook(part.selection,undefined,{allowLegacy:allowCatalogPractice}));
 if(!sameSelection(book,p.book))fail('scope-graph-changed',409);
 return {book,node:n,parent,mode:request.assessmentMode,graphHash:p.graphHash,revision:scope.revision};
}
function planQueries(target){
 const {book:b,node:n,parent:p,mode}=target;
 const common=[b.grade,b.subject,p.name,n.name,mode,n.depthLimit];
 const edition=[b.publisher,b.edition,b.schoolYear==null?null:b.schoolYear+'學年度',b.bookLabel??b.term].filter(x=>x!==null);
 if(!common.every(term)||!edition.every(term))fail('invalid-public-reference-label');
 const limit=publicLimits[n.kind]||'限指定教材細部考點與深度';
 const core=common.join(' '),suffix=' 個別例題 習題 人類原始命題 原作者 開放授權 不找整份考卷';
 const q1=[core,edition.join(' '),limit].join(' ')+suffix;
 const q2=[core,limit,'公開教材 教師 大學開放教材 單題'].join(' ')+suffix;
 if(q1.length>600||q2.length>600)fail('reference-query-too-long');
 // The second query relaxes publisher preference only, never the target,
 // grade, mode or depth. No aliases can introduce a new concept.
 return [{tier:'edition-first',query:q1},{tier:'source-broadening',query:q2}];
}
function rankCandidates(hits,target){
 const names=[target.node.name,...target.node.aliases].map(norm),parents=[target.parent.name,...target.parent.aliases].map(norm),seen=new Map();
 for(const hit of hits){
  let u;try{u=T.safeURL(hit.url);}catch(_){continue;}
  if(u.hostname==='vertexaisearch.cloud.google.com'||/\.pdf$/iu.test(u.pathname)||typeof hit.title!=='string'||hit.title.length>200)continue;
  const title=hit.title.normalize('NFKC');
  if(/整份|全卷|歷屆試卷|考卷下載|題庫下載|期中考試卷|期末考試卷|段考試卷|full exam|exam paper/iu.test(title))continue;
  const text=norm(title),leaf=names.some(x=>x&&text.includes(x)),parent=parents.some(x=>x&&text.includes(x));
  // Citation metadata is only a lead. Reject obvious out-of-scope titles,
  // but never infer that a title or domain establishes authorship or rights.
  if(!leaf&&!parent)continue;
  if(['plane-dot','plane-projection'].includes(target.node.kind)&&/三維|空間向量|立體向量|外積|3d/iu.test(title))continue;
  if(target.node.kind==='plane-dot'&&/投影/u.test(title))continue;
  if(target.node.kind==='rate-law'&&/積分速率|半衰期|微分方程|integrated rate/iu.test(title))continue;
  const publicHost=/(?:^|\.)(?:edu\.tw|gov\.tw|edu)$/i.test(u.hostname);
  const individual=/例題|習題|範例|example|exercise/iu.test(title);
  const score=(leaf?40:20)+(individual?10:0)+(publicHost?5:0)+(hit.tier==='edition-first'?2:0);
  const row={url:u.href,title,score,discoveryStatus:'candidate-unverified',humanProvenanceStatus:'unverified',rightsStatus:'unknown',scopeStatus:'unverified',answerEvidenceStatus:'unknown',sourceKind:'gemini-grounding',usableForGeneration:false,cacheEligible:false};
  if(!seen.has(u.href)||seen.get(u.href).score<score)seen.set(u.href,row);
 }
 // Diversify hosts before taking repeats. A host is not a verified structure.
 const sorted=[...seen.values()].sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url)),hosts=new Set(),first=[],rest=[];
 for(const x of sorted){const h=new URL(x.url).hostname;if(hosts.has(h))rest.push(x);else{hosts.add(h);first.push(x);}}
 return [...first,...rest].slice(0,8);
}
// Local limits in addition to existing Gemini per-model requests. Reservations
// are estimates, not a provider-enforced internal search count or currency cap.
function createSearchBudget({now=Date.now,globalSlots=3,ownerSlots=2,queryUnitsDaily=300,ownerUnitsDaily=30,unitsPerRequest=3,callQuota=quota({now})}={}){
 for(const v of [globalSlots,ownerSlots,queryUnitsDaily,ownerUnitsDaily,unitsPerRequest])if(!Number.isSafeInteger(v)||v<1||v>100000)fail('invalid-reference-budget');
 if(ownerSlots>globalSlots)fail('invalid-reference-budget');
 let day=-1,used=0,inFlight=0,blockedUntil=0;const owners=new Map(),active=new Map();
 function clock(){const t=now();if(!Number.isFinite(t))fail('invalid-clock');const d=Math.floor(t/86400000);if(d>day){day=d;used=0;owners.clear();}return t;}
 return {
  async run(owner,fn){
   if(!C.isUid(owner))fail('invalid-owner');
   const id=hash(owner);
   return callQuota.run(owner,async spend=>fn(async invoke=>{
    const t=clock(),count=owners.get(id)||0,slots=active.get(id)||0;
    if(t<blockedUntil)fail('reference-search-cooldown',429);
    if(inFlight>=globalSlots||slots>=ownerSlots)fail('reference-search-capacity',429);
    if(used+unitsPerRequest>queryUnitsDaily||count+unitsPerRequest>ownerUnitsDaily)fail('reference-search-budget',429);
    spend('search');used+=unitsPerRequest;owners.set(id,count+unitsPerRequest);inFlight++;active.set(id,slots+1);
    let reservationDay=day;
    try{
     const result=await invoke();
     const actual=result.queryCount;
     if(!Number.isSafeInteger(actual)||actual<1)fail('reference-query-meter-invalid',502);
     clock();
     // Charge at least reserved units (including failed calls); if provider
     // exceeds the estimate, stop further requests for this day.
     if(actual>unitsPerRequest){
      const extra=actual-unitsPerRequest;used+=extra;owners.set(id,(owners.get(id)||0)+extra);
      blockedUntil=Math.max(blockedUntil,(day+1)*86400000);fail('reference-query-budget-overrun',429);
     }
     // A request spanning midnight retains its initial charge; reserve on
     // current day as well, so midnight cannot restore in-flight capacity.
     if(reservationDay!==day){used+=unitsPerRequest;owners.set(id,(owners.get(id)||0)+unitsPerRequest);}
     return result;
    }catch(e){
     if(e?.httpStatus===429){blockedUntil=Math.max(blockedUntil,clock()+60000);callQuota.coolDown(60000);}
     throw e;
    }finally{inFlight--;const left=(active.get(id)||1)-1;if(left)active.set(id,left);else active.delete(id);}
   }));
  },
  snapshot(){clock();return {reservedQueryUnits:used,inFlight,blockedUntil,requestUsage:callQuota.snapshot()};}
 };
}
const sharedBudget=createSearchBudget();
function createReferenceSearch({editor=E.createEditor(),teacherReader=I.createTeacherReader(),authorize=()=>false,router=require('./ai-router.js'),budget=sharedBudget,maxCalls=2}={}){
 if(![1,2].includes(maxCalls))fail('invalid-reference-search-config');
 return async(session,owner,request)=>{
  if(!permission(await authorize()))fail('gemini-reference-authorization-unverified',503);
  const deps={editor,teacherReader},target=await resolveTarget(session,owner,request,deps),queries=planQueries(target).slice(0,maxCalls);
  const assertCurrent=async()=>{
   if(!permission(await authorize()))fail('gemini-reference-authorization-unverified',503);
   const next=await resolveTarget(session,owner,request,deps);
   if(next.graphHash!==target.graphHash||version(next.node)!==version(target.node))fail('scope-graph-changed',409);
  };
  return budget.run(owner,async reserve=>{
   const outcomes=await Promise.allSettled(queries.map(q=>reserve(async()=>{
    await assertCurrent();
    const provider=router.buildTaskProviders('quiz-escalate',{geminiOnly:true}).find(p=>p.type==='gemini'&&['gemini-3.5-flash-lite','gemini-3.1-flash-lite'].includes(p.model));
    if(!provider)fail('gemini-search-provider-unconfigured',503);
    const payload=await router.requestGeminiGrounding(provider,q.query,{authorize,purpose:'reference'});
    const result=Cur.discoveryCandidates(payload);
    return {queryCount:result.queryCount,hits:result.candidates.map(h=>({...h,tier:q.tier}))};
   })));
   await assertCurrent();
   if(outcomes.some(x=>x.status==='rejected'&&x.reason?.code==='reference-query-budget-overrun'))fail('reference-query-budget-overrun',429);
   const fulfilled=outcomes.filter(x=>x.status==='fulfilled');
   const candidates=rankCandidates(fulfilled.flatMap(x=>x.value.hits),target);
   return {status:!fulfilled.length?'unavailable':candidates.length?'candidates':'insufficient',provider:'gemini',conceptId:request.conceptId,scopeRevision:request.scopeRevision,assessmentMode:request.assessmentMode,candidates,searchesAttempted:outcomes.length,searchesCompleted:fulfilled.length,observedQueryCount:fulfilled.reduce((n,x)=>n+x.value.queryCount,0),partial:fulfilled.length!==outcomes.length,approvedReferences:[],usableForGeneration:false};
  });
 };
}
module.exports={resolveTarget,planQueries,rankCandidates,createSearchBudget,createReferenceSearch};
