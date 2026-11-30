'use strict';
const test=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const S=require('../adaptive-learning-engine-beta-reference-search.cjs'),E=require('../adaptive-learning-engine-beta-scope-editor.cjs'),Cur=require('../adaptive-learning-engine-beta-curriculum.cjs');
const {requestGeminiGrounding}=require('../ai-router.js');
const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'};
const permission=()=>({education:true,grounding:true,referenceDiscovery:true});
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function fixture(sel=selection,skill='coordinate-dot'){
 const b=Cur.findBook(sel),sections=Cur.sections(b);
 const document=s=>{const bytes=Buffer.from('synthetic '+s);return {canonicalURL:'https://school.edu.tw/'+s,bytes,contentHash:crypto.createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length,contentType:'text/plain',retrievedAt:100};};
 const review=(d,x)=>({canonicalURL:d.canonicalURL,contentHash:d.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'test fixture',reviewEvidence:'test fixture',rightsEvidence:'test fixture',locator:'p1',reviewedAt:200,...x});
 const d=document('toc'),proof={records:[{document:d,review:review(d,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:Cur.identity(b),sections:sections.map(s=>({...s,locator:'p'+s.ordinal}))})}],boundaryRecords:[]};
 const editor=E.createEditor({resolveEvidence:async()=>proof,uuid:()=> 's1',now:()=>1000});
 const p=await editor.preview(sel),n=p.graph.concepts.find(x=>x.key===skill),parent=p.graph.concepts.find(x=>x.id===n.parentId);
 for(const x of [n,parent]){const d=document(x.id);proof.boundaryRecords.push({document:d,review:review(d,{kind:'concept-boundary',conceptId:x.id,sectionId:x.sectionId,scopeAuthorityVerified:true,descriptorHash:x.descriptorHash,tocEvidenceHash:x.tocEvidenceHash})});}
 const verified=await editor.preview(sel);
 let scope=await editor.save({append:async(k,v)=>v},'u1',{scopeId:null,expectedRevision:0,selection:sel,selectedIds:[n.id],exclusionText:'',graphHash:verified.graphHash});
 scope.rawInput='私人資料 PRIVATE 0912345678';
 const session={read:async()=>structuredClone(scope)},request={scopeId:scope.scopeId,scopeRevision:1,conceptId:n.id,assessmentMode:n.assessmentModes[0]};
 return {editor,proof,request,session,n,parent,get scope(){return scope;},change:x=>{scope=x;}};
}
const hit=(url,title)=>({url,title,type:'url_citation',start_index:0,end_index:2});
function payload(hits,queries=['public search']){
 return {status:'completed',steps:[{type:'google_search_call',arguments:{queries}},{type:'google_search_result',result:[]},{type:'model_output',content:[{type:'text',text:'example',annotations:hits}]}]};
}
function fakeRouter(invoke){
 return {buildTaskProviders:(task,o)=>{a.equal(o.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiGrounding:invoke};
}
test('reference search plans exact verified public leaf, edition and depth with no learner data',async()=>{
 const f=await fixture(),t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor}),q=S.planQueries(t);
 a.equal(q.length,2);for(const x of q){a.match(x.query,/高中二年級/);a.match(x.query,/二維坐標內積計算/);a.match(x.query,/僅二維/);a.ok(!/PRIVATE|0912345678|u1/.test(x.query));}
 a.match(q[0].query,/翰林/);a.ok(!q[1].query.includes('翰林'));
});
test('reference search rejects wrong owner, stale revision, unverified leaf and withdrawn source before spending',async()=>{
 const f=await fixture();let calls=0;const run=S.createReferenceSearch({editor:f.editor,authorize:permission,router:fakeRouter(async()=>{calls++;return payload([]);}),budget:S.createSearchBudget()});
 await a.rejects(run(f.session,'u2',f.request));await a.rejects(run(f.session,'u1',{...f.request,scopeRevision:2}));await a.rejects(run(f.session,'u1',{...f.request,conceptId:f.parent.id}));await a.rejects(run(f.session,'u1',{...f.request,assessmentMode:'實驗數據判讀'}));
 f.proof.boundaryRecords[0].review.revoked=true;await a.rejects(run(f.session,'u1',f.request));a.equal(calls,0);
});
test('reference search uses exact public chemistry and physics scopes without expanding depth',async()=>{
 for(const [sel,skill,regex] of [[{grade:selection.grade,subject:'化學',bookId:'longteng-108-chemistry-ii'},'initial-rate',/初速率法.*不使用積分速率律/],[{grade:selection.grade,subject:'物理',bookId:'chwa-115-physics-i'},'force',/兩質點間的萬有引力/]]){
  const f=await fixture(sel,skill),t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor});
  for(const q of S.planQueries(t))a.match(q.query,regex);
 }
});
test('reference discovery ranks individual topic citations, deduplicates, rejects obvious over-scope and full exams',async()=>{
 const f=await fixture(),t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor});
 const rows=S.rankCandidates([
  {url:'https://school.edu.tw/a',title:'二維坐標內積計算 例題',tier:'edition-first'},
  {url:'https://school.edu.tw/a',title:'二維坐標內積計算 例題'},
  {url:'https://school.edu.tw/b',title:'二維坐標內積計算 三維向量'},
  {url:'https://school.edu.tw/exam.pdf',title:'二維坐標內積計算 例題'},
  {url:'https://example.org/c',title:'平面向量的內積 範例'},
  {url:'https://example.org/d',title:'平面向量的內積 考卷下載'},
  {url:'https://127.0.0.1/x',title:'二維坐標內積計算'}
 ],t);
 a.deepEqual(rows.map(x=>x.url),['https://school.edu.tw/a','https://example.org/c']);
 a.ok(rows.every(x=>!x.usableForGeneration&&!x.cacheEligible&&x.rightsStatus==='unknown'));
});
test('reference search parallel limited calls, no fallback, ephemeral unverified results only',async()=>{
 const f=await fixture();let active=0,peak=0,calls=0;
 const run=S.createReferenceSearch({editor:f.editor,authorize:permission,budget:S.createSearchBudget(),router:fakeRouter(async(p,q,o)=>{calls++;a.equal(o.purpose,'reference');a.ok(!q.includes('PRIVATE'));active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,15));active--;return payload([hit('https://school.edu.tw/a','二維坐標內積計算 例題')]);})});
 const r=await run(f.session,'u1',f.request);a.equal(calls,2);a.equal(peak,2);a.equal(r.candidates.length,1);a.deepEqual(r.approvedReferences,[]);a.equal(r.usableForGeneration,false);a.equal(r.observedQueryCount,2);
});
test('reference search discards results after scope revision changes while search runs',async()=>{
 const f=await fixture();
 const run=S.createReferenceSearch({editor:f.editor,authorize:permission,budget:S.createSearchBudget(),maxCalls:1,router:fakeRouter(async()=>{f.change({...f.scope,revision:2});return payload([hit('https://school.edu.tw/a','二維坐標內積計算 例題')]);})});
 await a.rejects(run(f.session,'u1',f.request),e=>e.code==='stale-scope-revision');
});
test('reference search defaults deny and reference-specific grounding permission required',async()=>{
 const f=await fixture();let calls=0;const router=fakeRouter(async()=>{calls++;return payload([]);});
 await a.rejects(S.createReferenceSearch({editor:f.editor,router})(f.session,'u1',f.request),e=>e.code==='gemini-reference-authorization-unverified');
 await a.rejects(requestGeminiGrounding({type:'gemini',model:'gemini-3.1-flash-lite',key:'fixture'},'public query',{purpose:'reference',authorize:()=>({education:true,grounding:true}),fetcher:()=>a.fail('network')}));
 a.equal(calls,0);
});
test('reference budget reserves estimates, limits owner/global slots and stops overrun without retry',async()=>{
 let now=1000;const b=S.createSearchBudget({now:()=>now,globalSlots:1,ownerSlots:1,queryUnitsDaily:6,ownerUnitsDaily:6,unitsPerRequest:3});
 await b.run('u1',async reserve=>{const p=reserve(async()=>{await new Promise(r=>setTimeout(r,15));return {queryCount:1};});await a.rejects(reserve(async()=>({queryCount:1})),e=>e.code==='reference-search-capacity');await p;});
 a.equal(b.snapshot().reservedQueryUnits,3);
 await a.rejects(b.run('u1',reserve=>reserve(async()=>({queryCount:4}))),e=>e.code==='reference-query-budget-overrun');
 a.equal(b.snapshot().reservedQueryUnits,7);
 await a.rejects(b.run('u2',reserve=>reserve(async()=>({queryCount:1}))),e=>e.code==='reference-search-cooldown');
 now+=86400000;await b.run('u2',reserve=>reserve(async()=>({queryCount:1})));a.equal(b.snapshot().reservedQueryUnits,3);
});
test('reference budget counts failed requests, shares global capacity across owners and never joins generation',async()=>{
 const b=S.createSearchBudget({globalSlots:1,ownerSlots:1});let release;const held=new Promise(r=>{release=r;});
 const first=b.run('u1',reserve=>reserve(async()=>{await held;throw Object.assign(Error('rate'),{httpStatus:429});}));
 await new Promise(r=>setImmediate(r));await a.rejects(b.run('u2',reserve=>reserve(async()=>({queryCount:1}))),e=>e.code==='reference-search-capacity');
 release();await a.rejects(first);a.equal(b.snapshot().reservedQueryUnits,3);a.equal(b.snapshot().inFlight,0);
});
