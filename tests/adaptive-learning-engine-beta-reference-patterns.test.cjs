'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{createHash}=require('node:crypto');
const E=require('../adaptive-learning-engine-beta-document-evidence.cjs');
const S=require('../adaptive-learning-engine-beta-reference-search.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const url='https://school.edu.tw/example-1';
const source={allowGeminiProcessing:true,sourceId:'s1',revision:1,url,revoked:false,independentSource:true,fetchPermission:true,allowTemporaryExtraction:true,fetchRightsEvidence:'synthetic fixture only',pageKind:'individual-example',noFullExam:true};
const target={book:{bookId:'book1'},node:{id:'c1'},graphHash:'a'.repeat(64),mode:'計算',revision:1};
function doc(text,mime='text/plain'){const bytes=Buffer.from(text);return {requestedURL:url,canonicalURL:url,redirects:[],bytes,byteLength:bytes.length,contentHash:hash(bytes),contentType:mime};}
const text='Question: Synthetic fixture: calculate the result.\nAnswer: fixture answer\nAuthor: Fixture author\nLicense: CC BY 4.0';
const review=x=>({allowGeminiProcessing:true,publicContentPrivacyVerified:true,fingerprint:x.fingerprint,status:'approved',method:'human-original-source-comparison',authorship:'human-original',revoked:false,originalTextMatched:true,questionComplete:true,answerVerified:true,scopeVerified:true,rightsVerified:true,thirdPartyChecked:true,attributionReady:true,allowAnalysis:true,allowGeneration:true,allowSharedReuse:true,license:'CC-BY-4.0',reviewer:'synthetic fixture',reviewEvidence:'fixture only',rightsEvidenceId:'fixture only',answerEvidence:'fixture only',scopeEvidence:'fixture only',attribution:'fixture only',authorOrInstitution:'Fixture author',reviewedAt:'2026-01-01T00:00:00Z'});

const Editor=require('../adaptive-learning-engine-beta-scope-editor.cjs'),Cur=require('../adaptive-learning-engine-beta-curriculum.cjs');
const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'};
const permission=()=>({education:true,grounding:true,referenceDiscovery:true});
const scopeHash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function fixture(sel=selection,skill='coordinate-dot'){
 const b=Cur.findBook(sel),sections=Cur.sections(b);
 const document=s=>{const bytes=Buffer.from('synthetic '+s);return {canonicalURL:'https://school.edu.tw/'+s,bytes,contentHash:createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length,contentType:'text/plain',retrievedAt:100};};
 const review=(d,x)=>({canonicalURL:d.canonicalURL,contentHash:d.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'test fixture',reviewEvidence:'test fixture',rightsEvidence:'test fixture',locator:'p1',reviewedAt:200,...x});
 const d=document('toc'),proof={records:[{document:d,review:review(d,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:Cur.identity(b),sections:sections.map(s=>({...s,locator:'p'+s.ordinal}))})}],boundaryRecords:[]};
 const editor=Editor.createEditor({resolveEvidence:async()=>proof,uuid:()=> 's1',now:()=>1000});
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

const fullPermission=()=>({...permission(),referenceExtraction:true});
function serviceOptions(f,extra={}){
 return {editor:f.editor,authorize:fullPermission,searchBudget:S.createSearchBudget(),fetchBudget:require('../adaptive-learning-engine-beta-search.cjs').quota(),
 router:fakeRouter(async(p,q)=>{a.ok(!q.includes('PRIVATE'));return payload([hit(url,'二維坐標內積計算 例題')]);}),...extra};
}

const A=require('../adaptive-learning-engine-beta-reference-patterns.cjs');
const valid={scopeFit:true,purpose:'calculate',stemStructure:'direct',dataPresentation:'numeric',reasoningSteps:['select-relation','substitute','compute'],distractorMisconceptions:['wrong-relation'],difficulty:2};
const auth=()=>({...fullPermission(),referenceAnalysis:true,referenceContentProcessing:true});
const q=()=>require('../adaptive-learning-engine-beta-search.cjs').quota();
const pattern=(d=valid,s=source,t=target,body=text,kind='human-attributed')=>{const x=E.extract(doc(body),s,t);return A.patternFor({...x,license:'CC-BY-4.0',sourceType:kind},d);};
const rankingTarget={bookId:target.book.bookId,conceptId:target.node.id,graphHash:target.graphHash,assessmentMode:target.mode};
function response(u,body=text){return u.pathname==='/robots.txt'?{status:404,headers:{},bytes:Buffer.alloc(0)}:{status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(body)};}
test('pattern schema rejects freeform, unknown fields, invented approvals, wrong scope and difficulty',()=>{
 for(const x of [{...valid,scopeFit:false},{...valid,sourceApproved:true},{...valid,difficulty:6},{...valid,reasoningSteps:['copy source answer']},{...valid,distractorMisconceptions:['wrong-sign','wrong-sign']},{...valid,secondaryConceptIds:['other']}])a.equal(A.normalize(x),null);
 const p=pattern();a.equal(p.difficultyEvidence,'estimated');a.equal(p.difficultySampleSize,null);a.equal(p.qualityStatus,'candidate');a.equal(p.usableForGeneration,false);a.ok(!JSON.stringify(p).includes('calculate the result'));
});
test('retrieval selects two to three genuinely distinct patterns, not cosmetic variants or cross-scope rows',()=>{
 const p=pattern(),copy=pattern({...valid,dataPresentation:'symbolic'},source,target,text.replace('result','value')),
 second=pattern({...valid,purpose:'compare',stemStructure:'comparison',reasoningSteps:['compare','infer-condition']},source,target,text.replace('result','comparison')),
 third=pattern({...valid,purpose:'justify',stemStructure:'conditional',reasoningSteps:['evaluate-claim','justify-conclusion']},source,target,text.replace('result','claim')),
 cross=pattern({...valid,purpose:'design'},source,{...target,node:{id:'other'}},text.replace('result','experiment'));
 a.equal(p.structureFingerprint,copy.structureFingerprint);
 const r=A.rankPatterns([p,copy,second,third,cross],rankingTarget);a.equal(r.actual,3);a.equal(new Set(r.patterns.map(x=>x.structureFingerprint)).size,3);a.ok(r.patterns.every(x=>x.primaryConceptId==='c1'));
 a.equal(A.rankPatterns([p,copy],rankingTarget).status,'reference-insufficient');a.equal(A.rankPatterns([],rankingTarget).status,'no-reference');
});
test('ranking favors verified official source and unused structures; invalid fingerprints are dropped',()=>{
 const p=pattern(),official=pattern({...valid,purpose:'compare',reasoningSteps:['compare']},source,target,text.replace('result','comparison'),'official');
 const r=A.rankPatterns([p,official,{...p,structureFingerprint:'f'.repeat(64)}],rankingTarget,{limit:2,recentFingerprints:[p.structureFingerprint]});a.equal(r.patterns[0].sourceType,'official');a.equal(r.actual,2);
});
async function options(f,{row=source,reviewOverride,invoke,body=text,permission=auth}={}){
 const t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor}),x=E.extract(doc(body),row,t);
 const rv=reviewOverride??(x?review(x):null);
 return {...serviceOptions(f),authorize:permission,analysisBudget:q(),lookupSource:async()=>row,lookupReview:async()=>rv,
 transport:async u=>response(u,body),router:{...fakeRouter(async()=>payload([hit(url,'二維坐標內積計算 例題')])),requestGeminiHigh:invoke??(async()=>JSON.stringify(valid))}};
}
test('stage 10 to 11 Gemini-only analysis: exact approved excerpt and public scope, no learner data or raw output',async()=>{
 const f=await fixture();let calls=0;
 const opts=await options(f,{invoke:async(p,prompt,images,o)=>{
  calls++;a.equal(p.type,'gemini');a.deepEqual(images,[]);a.equal(o.maxOutputTokens,1024);a.ok(o.signal);a.match(prompt,/calculate the result/);a.ok(!/PRIVATE|0912345678|Fixture author|synthetic fixture only|https:\/\/school/.test(prompt));return JSON.stringify(valid);
 }});
 const out=await A.createPatternService(opts)(f.session,'u1',f.request);a.equal(calls,1);a.equal(out.actual,1);a.equal(out.status,'reference-insufficient');a.deepEqual(out.approvedReferences,[]);a.ok(!JSON.stringify(out).includes('calculate the result'));
});
test('no source or Gemini transfer authorization means no model analysis; no invented fallback',async()=>{
 const f=await fixture();let calls=0;const invoke=async()=>{calls++;return JSON.stringify(valid);};
 for(const row of [{...source,allowGeminiProcessing:false},{...source,revoked:true}]){
  const opts=await options(f,{row,invoke});a.equal((await A.createPatternService(opts)(f.session,'u1',f.request)).actual,0);
 }
 const opts=await options(f,{invoke});const original=await opts.lookupReview();
 for(const patch of [{answerVerified:false},{allowGeminiProcessing:false},{publicContentPrivacyVerified:false},{scopeVerified:false},{rightsVerified:false}]){
  a.equal((await A.createPatternService({...opts,analysisBudget:q(),searchBudget:S.createSearchBudget(),lookupReview:async()=>({...original,...patch})})(f.session,'u1',f.request)).actual,0);
 }
 await a.rejects(A.createPatternService({...opts,authorize:fullPermission})(f.session,'u1',f.request),e=>e.code==='reference-analysis-not-authorized');a.equal(calls,0);
});
test('privacy, malformed output and model scope mismatch fail closed',async()=>{
 const f=await fixture();let calls=0;
 const opts=await options(f,{body:text.replace('result','result 0912345678'),invoke:async()=>{calls++;return JSON.stringify(valid);}});
 a.equal((await A.createPatternService(opts)(f.session,'u1',f.request)).actual,0);a.equal(calls,0);
 for(const raw of ['not-json',JSON.stringify({...valid,scopeFit:false}),JSON.stringify({...valid,reasoningSteps:['raw answer']})]){
  const o=await options(f,{invoke:async()=>raw});a.equal((await A.createPatternService(o)(f.session,'u1',f.request)).actual,0);
 }
});
test('source or review withdrawal during model call discards results; scope revision is rechecked',async()=>{
 const f=await fixture();let withdrawn=false;const opts=await options(f,{invoke:async()=>{withdrawn=true;return JSON.stringify(valid);}});
 const rv=await opts.lookupReview();
 await a.rejects(A.createPatternService({...opts,lookupReview:async()=>({...rv,revoked:withdrawn})})(f.session,'u1',f.request),e=>e.code==='example-source-withdrawn');
 const g=await fixture(),o=await options(g,{invoke:async()=>{g.change({...g.scope,revision:2});return JSON.stringify(valid);}});
 await a.rejects(A.createPatternService(o)(g.session,'u1',g.request),e=>e.code==='stale-scope-revision');
});
test('analysis quota counts failure and bounds model calls, 429 cooldown never retries',async()=>{
 const f=await fixture();let calls=0;
 const opts=await options(f,{invoke:async()=>{calls++;throw Object.assign(Error('upstream'),{httpStatus:429});}});
 await a.rejects(A.createPatternService(opts)(f.session,'u1',f.request),e=>e.code==='reference-analysis-rate-limited');a.equal(calls,1);
 await a.rejects(A.createPatternService(opts)(f.session,'u1',f.request),e=>e.code==='provider-cooldown');a.equal(calls,1);
});

// Stage 12 isolated synthetic registry; never a real human approval.
const Cache=require('../adaptive-learning-engine-beta-reference-cache.cjs');
async function cacheFixture(f,{empty=false,partial=false,patch={},clock=()=>1000,loadHook,generation=false}={}){
 const t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor});
 const s={...source,allowIndependentPatternCache:true,cacheValidUntil:1000000000,...(generation?{allowPatternGeneration:true}:{})};
 const x=E.extract(doc(text),s,t);
 const rv={...review(x),allowIndependentPatternCache:true,cacheValidUntil:1000000000};
 const p=A.patternFor({...x,license:rv.license,sourceType:'human-attributed'},valid);
 const semantic={status:'approved',revoked:false,method:'human-pattern-review',origin:'independently-licensed-example',groundingDerived:false,semanticVerified:true,scopeVerified:true,privacyVerified:true,allowSharedPatternCache:true,sourceFingerprint:x.fingerprint,patternHash:scopeHash(p),sourceSnapshotHash:scopeHash(s),reviewSnapshotHash:scopeHash(rv),reviewEvidenceId:'synthetic fixture only',cacheValidUntil:1000000000,...(generation?{allowPatternGeneration:true}:{}),...patch};
 const state={revision:1,s,rv,semantic,loads:0,empty,partial,grounding:false};
 const svc=Cache.createReferenceCacheService({editor:f.editor,authorize:()=>({...auth(),referenceCache:true,referenceGeneration:generation}),now:clock,positiveTTL:100,negativeTTL:20,
  readRevision:async pub=>{a.ok(!JSON.stringify(pub).includes('PRIVATE'));return state.revision;},
  loadApproved:async(pub,revision)=>{state.loads++;a.equal(revision,state.revision);a.ok(!/PRIVATE|ownerId|scopeId|rawInput|0912345678/.test(JSON.stringify(pub)));if(loadHook)await loadHook();return {revision,complete:!state.partial,rows:state.empty?[]:[{sourceId:s.sourceId,origin:'independently-licensed-example',groundingDerived:state.grounding,document:doc(text),classification:valid}]};},
  lookupSource:async()=>state.s,lookupReview:async()=>state.rv,lookupPatternReview:async()=>state.semantic});
 return {svc,state};
}
test('stage12 cold/warm reuse is private-free and returns isolated copies',async()=>{
 const f=await fixture(),{svc,state}=await cacheFixture(f);
 const first=await svc.get(f.session,'u1',f.request);a.equal(first.cacheStatus,'cold');a.equal(first.actual,1);a.equal(first.cacheEligible,true);a.equal(first.usableForGeneration,false);
 a.ok(!JSON.stringify(first).includes('calculate the result'));first.patterns[0].purpose='design';
 const second=await svc.get(f.session,'u1',f.request);a.equal(second.cacheStatus,'warm');a.equal(second.patterns[0].purpose,'calculate');a.equal(state.loads,1);
});
test('stage12 TTL and catalog version invalidate; confirmed empty only gets short negative cache',async()=>{
 const f=await fixture();let now=1000;const {svc,state}=await cacheFixture(f,{clock:()=>now});
 await svc.get(f.session,'u1',f.request);now+=101;await svc.get(f.session,'u1',f.request);a.equal(state.loads,2);
 state.revision++;state.empty=true;let result=await svc.get(f.session,'u1',f.request);a.equal(result.negative,true);a.equal(state.loads,3);
 result=await svc.get(f.session,'u1',f.request);a.equal(result.cacheStatus,'negative-hit');now+=21;await svc.get(f.session,'u1',f.request);a.equal(state.loads,4);
 state.revision++;state.partial=true;await svc.get(f.session,'u1',f.request);await svc.get(f.session,'u1',f.request);a.equal(state.loads,6);
});
test('stage12 no caching of Grounding lineage, unreviewed classification, revoked rights or failed catalog',async()=>{
 const f=await fixture(),{svc,state}=await cacheFixture(f);
 state.grounding=true;for(let i=0;i<2;i++)a.equal((await svc.get(f.session,'u1',f.request)).actual,0);a.equal(state.loads,2);
 state.grounding=false;state.semantic={...state.semantic,semanticVerified:false};a.equal((await svc.get(f.session,'u1',f.request)).cacheEligible,false);
 state.semantic={...state.semantic,semanticVerified:true};a.equal((await svc.get(f.session,'u1',f.request)).actual,1);
 state.rv={...state.rv,revoked:true};a.equal((await svc.get(f.session,'u1',f.request)).actual,0);a.equal(svc.inspect().entries,0);
 const bad=await cacheFixture(f,{loadHook:()=>{throw Error('registry offline');}});for(let i=0;i<2;i++)await a.rejects(bad.svc.get(f.session,'u1',f.request),/registry offline/);a.equal(bad.state.loads,2);a.equal(bad.svc.inspect().entries,0);
});
test('stage12 cross-player single-flight without inherited scope or identity',async()=>{
 const f=await fixture();let entered,release;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const {svc,state}=await cacheFixture(f,{loadHook:async()=>{entered();await gate;}});
 const secondScope={...f.scope,ownerId:'u2'},secondSession={read:async()=>structuredClone(secondScope)};
 const first=svc.get(f.session,'u1',f.request);await started;
 const second=svc.get(secondSession,'u2',f.request);
 // Wait for the actual second join, not a timing-dependent sleep.
 for(let i=0;i<1000&&svc.inspect().joined===0;i++)await new Promise(r=>setImmediate(r));
 a.equal(svc.inspect().joined,1);release();const results=await Promise.all([first,second]);a.equal(state.loads,1);a.equal(results[1].cacheStatus,'joined');a.equal(results[1].actual,1);
});
test('stage12 withdrawal during flight and stale caller fail closed',async()=>{
 const f=await fixture();let entered,release;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const {svc}=await cacheFixture(f,{loadHook:async()=>{entered();await gate;}});
 const pending=svc.get(f.session,'u1',f.request);await started;svc.invalidateSource(source.sourceId);release();
 await a.rejects(pending,e=>e.code==='reference-cache-invalidated');a.equal(svc.inspect().entries,0);
 const g=await fixture(),o=await cacheFixture(g,{loadHook:async()=>g.change({...g.scope,revision:2})});
 await a.rejects(o.svc.get(g.session,'u1',g.request),e=>e.code==='stale-scope-revision');
});
test('stage12 rights expiry and change of semantic review snapshot discard warm entry',async()=>{
 const f=await fixture();let now=1000;const {svc,state}=await cacheFixture(f,{clock:()=>now});
 await svc.get(f.session,'u1',f.request);state.semantic={...state.semantic,cacheValidUntil:1000};a.equal((await svc.get(f.session,'u1',f.request)).actual,0);
 a.equal(svc.inspect().entries,0);
});


// Stage 14: synthetic fixtures only, never actual Gemini calls or human approval.
const Generator=require('../adaptive-learning-engine-beta-generator.cjs');
async function generatorFixture(f,{route='original',cache,permission=()=>({education:true,questionGeneration:true,referenceGeneration:true}),invoke,providers=[{type:'gemini',model:'gemini-3.1-flash-lite'}],difficulty=2,type='single'}={}){
 const scope=f.scope,link=scope.conceptVersions.find(x=>x.conceptId===f.n.id),mode=f.request.assessmentMode;
 const candidate={id:'fixture-plan',links:[{...link,graphHash:scope.editor.graphHash}],primaryConceptId:link.conceptId,assessmentMode:mode,difficulty,questionType:type,prerequisiteConceptIds:[],integrationVerified:false,route};
 const draft={scopeFit:true,stem:'求兩個平面向量 (1,2) 與 (2,1) 的內積。',options:type==='numeric'?[]:['4','5','6','7'],answer:type==='numeric'?{value:4,tolerance:0,unit:''}:type==='multiple'?{indices:[0,1]}:{indices:[0]},solution:'分量相乘後相加，得到 4。',conceptIds:[f.n.id],difficulty,type,assessmentMode:mode,reasoningSteps:['select-relation','compute'],stemStructure:'direct',dataPresentation:'numeric'};
 let calls=0;
 const run=Generator.createGenerator({editor:f.editor,loadSupply:async()=>[candidate],loadState:async()=>null,loadMetrics:async()=>[],cache,authorize:permission,budget:q(),now:()=>1000,uuid:()=> 'fixture-question',
  router:{buildTaskProviders:(task,o)=>{a.equal(task,'quiz-generate');a.equal(o.geminiOnly,true);return providers;},requestGeminiHigh:async(p,prompt,images,o)=>{calls++;a.equal(p.type,'gemini');a.deepEqual(images,[]);a.equal(o.maxOutputTokens,4096);a.ok(o.signal);a.ok(!/PRIVATE|0912345678|Fixture author|school\.edu|calculate the result/.test(prompt));return invoke?invoke(draft,prompt):JSON.stringify(draft);}}});
 return {run:()=>run(f.session,'u1',{scopeId:scope.scopeId,scopeRevision:scope.revision}),calls:()=>calls,draft};
}
test('stage14 original uses actual stage13 scheduler, Gemini-only and pending contract; no source invented',async()=>{
 const f=await fixture(),g=await generatorFixture(f);
 const result=await g.run();a.equal(g.calls(),1);a.equal(result.status,'pending-validation');a.equal(result.question.validationStatus,'pending');a.equal(result.question.validatorVersion,null);a.deepEqual(result.question.referenceIds,[]);a.equal(result.question.sourceKind,'verified_original_no_reference');a.deepEqual(result.requiredReviews,['deterministic','blind-solve','quality']);a.equal(result.usableForDelivery,false);
});
test('stage14 legal reference cache passes abstract codes only and server-bound provenance',async()=>{
 const f=await fixture(),{svc}=await cacheFixture(f,{generation:true});
 const g=await generatorFixture(f,{route:'reference-guided',cache:svc,invoke:(d,prompt)=>{a.match(prompt,/"referencePatterns":\[\{"purpose":"calculate"/);return JSON.stringify(d);}});
 const result=await g.run();a.equal(result.question.sourceKind,'reference_guided_original');a.equal(result.question.referenceIds.length,1);a.equal(result.referenceProofs[0].referenceId,result.question.referenceIds[0]);a.equal(result.referenceStatus,'insufficient');a.equal(result.usableForDelivery,false);
});
test('stage14 absent or unapproved refs never trigger reference-guided generation',async()=>{
 const f=await fixture(),{svc}=await cacheFixture(f,{generation:true,empty:true}),g=await generatorFixture(f,{route:'reference-guided',cache:svc});
 a.equal((await g.run()).status,'reference-insufficient');a.equal(g.calls(),0);
 const denied=await cacheFixture(f);const x=await generatorFixture(f,{route:'reference-guided',cache:denied.svc});await a.rejects(x.run(),e=>e.code==='reference-generation-not-authorized');a.equal(x.calls(),0);
 const z=await cacheFixture(f,{generation:true,patch:{allowPatternGeneration:false}});const h=await generatorFixture(f,{route:'reference-guided',cache:z.svc});a.equal((await h.run()).status,'reference-insufficient');a.equal(h.calls(),0);
});
test('stage14 rejects invented metadata, incorrect scope/type/difficulty and malformed answers',async()=>{
 const f=await fixture();
 for(const change of [{scopeFit:false},{sourceKind:'web_grounded_original'},{referenceIds:['fake']},{validationStatus:'approved'},{conceptIds:['outside']},{difficulty:5},{type:'numeric'},{stem:'計算三維向量 (1,2,3) 的內積。'},{answer:{indices:[9]}},{options:['A','Ａ','B','C']},{solution:'參考 https://invalid.example/'},{reasoningSteps:['unknown']}]){const g=await generatorFixture(f,{invoke:d=>JSON.stringify({...d,...change})});await a.rejects(g.run());}
});
test('stage14 reference copy and only-number-change guard uses normalized source fingerprints',async()=>{
 a.deepEqual(Cache.stemFingerprints('  Ａ，12。')[1],Cache.stemFingerprints('a 99')[1]);
 const f=await fixture(),{svc}=await cacheFixture(f,{generation:true});
 const g=await generatorFixture(f,{route:'reference-guided',cache:svc,invoke:d=>JSON.stringify({...d,stem:'Synthetic fixture: calculate the result.'})});
 await a.rejects(g.run(),e=>e.code==='generation-source-copy');
});
test('stage14 rechecks withdrawn reference and stale scope after model returns',async()=>{
 const f=await fixture(),{svc,state}=await cacheFixture(f,{generation:true});
 const g=await generatorFixture(f,{route:'reference-guided',cache:svc,invoke:d=>{state.rv={...state.rv,revoked:true};return JSON.stringify(d);}});
 await a.rejects(g.run(),e=>e.code==='generation-evidence-changed');
 const f2=await fixture(),h=await generatorFixture(f2,{invoke:d=>{f2.change({...f2.scope,revision:2});return JSON.stringify(d);}});
 await a.rejects(h.run(),e=>e.code==='stale-scope-revision');
});
test('stage14 authorization and provider fail closed; 429 no retry and no fallback',async()=>{
 const f=await fixture(),denied=await generatorFixture(f,{permission:()=>({education:true})});await a.rejects(denied.run(),e=>e.code==='generation-not-authorized');a.equal(denied.calls(),0);
 const other=await generatorFixture(f,{providers:[{type:'openai',model:'gpt'}]});await a.rejects(other.run(),e=>e.code==='generation-provider-unconfigured');a.equal(other.calls(),0);
 const g=await generatorFixture(f,{invoke:()=>{throw Object.assign(Error('secret upstream details'),{httpStatus:429});}});await a.rejects(g.run(),e=>e.code==='generation-rate-limited');await a.rejects(g.run(),e=>e.code==='provider-cooldown');a.equal(g.calls(),1);
});
test('stage14 numeric and multiple candidates remain pending with contract validation',async()=>{
 const f=await fixture();
 for(const type of ['multiple','numeric']){const g=await generatorFixture(f,{type});const result=await g.run();a.equal(result.question.type,type);a.equal(result.question.validationStatus,'pending');}
});


// Stage15 independent synthetic registry and fixed-code seed simulations.
const Supply=require('../adaptive-learning-engine-beta-supply.cjs');
test('stage15 12000 deterministic seeds, exact arithmetic and fixed structures across six templates',()=>{
 const structures=new Set();
 for(const id of Supply.templateIds){
  const unique=new Set();
  for(let i=0;i<2000;i++){
   const seed=scopeHash([id,i]),d=Supply.instantiate(id,seed);
   a.deepEqual(d,Supply.instantiate(id,seed));a.equal(d.type,'numeric');a.equal(d.options.length,0);a.ok(Number.isSafeInteger(d.answer.value));a.equal(d.answer.tolerance,0);
   const nums=[...d.stem.matchAll(/-?\d+/g)].map(x=>Number(x[0]));
   switch(id){
    case 'dot-direct':a.equal(d.answer.value,nums[0]*nums[2]+nums[1]*nums[3]);break;
    case 'dot-inverse':a.equal(d.answer.value,(nums[3]-nums[1]*nums[2])/nums[0]);break;
    case 'gravity-force':a.equal(d.answer.value,nums[0]*nums[1]/nums[2]**2);break;
    case 'gravity-ratio':a.equal(d.answer.value,nums[0]*nums[1]/nums[2]**2);break;
    case 'rate-stoichiometry':a.equal(d.answer.value,3*nums[2]);break;
    case 'rate-inverse':a.equal(d.answer.value,nums[2]/2);break;
    default:a.fail('unrecognized template');
   }
   unique.add(d.stem);structures.add(d.structureFingerprint);
  }
  a.ok(unique.size>5);
 }
 a.equal(structures.size,6);a.throws(()=>Supply.instantiate('eval',scopeHash('x')));a.throws(()=>Supply.instantiate('dot-direct','arbitrary code'));
});
async function supplyFixture(f,{entry=null,rightsPatch={},historyRows=[],onPool,policyPatch={}}={}){
 const policy={revision:1,validatorVersion:Verify.VERSION,generatorVersions:['fixture-gen',Supply.VERSION],reviewerVersions:{deterministic:Verify.DETERMINISTIC,'blind-solve':Verify.BLIND,quality:Quality.VERSION},...policyPatch};
 const state={poolRevision:1,entries:entry?[entry]:[],history:{revision:1,recent:historyRows},policy,rightsPatch,calls:0};
 const run=Supply.createSupplyService({editor:f.editor,loadPool:async(targets,modes)=>{state.calls++;a.ok(!/PRIVATE|0912345678|ownerId|scopeId|rawInput/.test(JSON.stringify([targets,modes])));if(onPool)await onPool(state);return {revision:state.poolRevision,entries:structuredClone(state.entries)};},readPolicy:async()=>state.policy,loadHistory:async()=>state.history,loadState:async()=>null,loadMetrics:async()=>[],now:()=>1000,
 lookupRights:async()=>{const q=state.entries[0]?.question;return q?{questionHash:Supply.questionHash(q),sourceKind:q.sourceKind,revoked:false,groundingDerived:false,rightsVerified:true,allowDelivery:true,evidenceId:'fixture-rights',validUntil:2000,referenceIds:q.referenceIds,...state.rightsPatch}:null;}});
 return {state,run:(opt={})=>run(f.session,'u1',{scopeId:f.scope.scopeId,scopeRevision:1},opt)};
}
function approvedFixture(f,type='numeric'){
 const q={schemaVersion:1,createdAt:100,questionId:'approved-fixture',language:'zh-TW',type:'numeric',stem:'平面向量 (2,3) 與 (4,5) 的內積為何？',options:[],answer:{value:23,tolerance:0,unit:''},solution:'2×4+3×5=23。',conceptIds:[f.n.id],primaryConceptId:f.n.id,assessmentMode:f.request.assessmentMode,difficulty:2,prerequisiteSkills:[],sourceKind:'verified_original_no_reference',referenceIds:[],structureFingerprint:scopeHash('approved'),validationStatus:'approved',generatorVersion:'fixture-gen',validatorVersion:Verify.VERSION,scopeCompatibility:[{editionId:f.scope.editionIds[0],concepts:[{...f.scope.conceptVersions[0]}]}],revision:1};
 if(type==='single'){q.type='single';q.options=['23','18','24','11'];q.answer={indices:[0]};}
 const pendingQuestion={...q,validationStatus:'pending',validatorVersion:null};
 const h=Supply.questionHash(q),ph=Supply.questionHash(pendingQuestion),raw=qualityReply(pendingQuestion);
 const qualityAssessment={rubricVersion:Quality.VERSION,scores:raw.scores,actualConcepts:raw.actualConcepts,prerequisiteConceptIds:raw.prerequisiteConceptIds,prerequisiteTools:raw.prerequisiteTools,assessmentMode:raw.assessmentMode,difficulty:raw.difficulty,contextKind:raw.contextKind,optionChecks:raw.optionChecks};
 const rh=scopeHash(qualityAssessment),reviews=['deterministic','blind-solve','quality'].map((stage,i)=>{
  const reason=['structure-only-passed','blind-agreement-not-approval','quality-rubric-passed-not-approval:'+rh][i];
  return {schemaVersion:1,createdAt:110,id:'review:'+scopeHash([q.validatorVersion,ph,stage,'passed',reason]),questionId:q.questionId,questionRevision:1,questionHash:ph,validatorVersion:q.validatorVersion,stage,decision:'passed',reason,reviewerVersion:[Verify.DETERMINISTIC,Verify.BLIND,Quality.VERSION][i]};
 });
 // Synthetic test-only independent registry receipt, never written to a live store.
 const approval={status:'approved',revoked:false,evidenceId:'fixture-governance',independentAuthorizationVerified:true,questionHash:h,pendingQuestionHash:ph,candidateHash:scopeHash([pendingQuestion,null,[]]),qualityAssessmentHash:rh,questionId:q.questionId,questionRevision:1,validatorVersion:q.validatorVersion,policyRevision:1,independentReviewsVerified:true,privacyVerified:true,scopeVerified:true,validUntil:2000,reviewHashes:reviews.map(scopeHash)};
 return {question:q,pendingQuestion,reviews,qualityAssessment,approval,governance:{version:Governance.VERSION,status:'active',revision:1,questionId:q.questionId,questionRevision:1,questionHash:h,approvalHash:scopeHash(approval)}};
}
test('stage15 actual stage13 scheduler reuses reviewed versioned pool, never delivers directly',async()=>{
 const f=await fixture(),entry=approvedFixture(f),g=await supplyFixture(f,{entry});
 const out=await g.run({difficultyMin:2,difficultyMax:2});a.equal(out.status,'verified-candidate');a.equal(out.question.questionId,entry.question.questionId);a.equal(out.usableForDelivery,false);a.equal(out.poolRevision,1);
});
test('stage15 revoked rights, stale validator, changed bytes, missing independent review and unverified candidates fall back only to pending template',async()=>{
 const f=await fixture();
 for(const [change,patch,policy] of [[e=>e,{revoked:true},{}],[e=>e,{}, {validatorVersion:'new-v2'}],[e=>({...e,question:{...e.question,answer:{value:0,tolerance:0,unit:''}}}),{},{}],[e=>({...e,reviews:e.reviews.slice(0,2)}),{},{}],[e=>({...e,question:{...e.question,validationStatus:'pending',validatorVersion:null}}),{},{}]]){
  const g=await supplyFixture(f,{entry:change(approvedFixture(f)),rightsPatch:patch,policyPatch:policy});
  const out=await g.run({difficultyMin:2,difficultyMax:2});a.equal(out.status,'pending-validation');a.equal(out.question.validationStatus,'pending');a.equal(out.question.sourceKind,'parametric_verified');a.equal(out.usableForDelivery,false);
 }
});
test('stage15 same template structure and same normalized stem cannot fill recent practice, missing supply stays missing',async()=>{
 const f=await fixture(),g=await supplyFixture(f),out=await g.run({difficultyMin:2,difficultyMax:2});
 const recent={questionId:out.question.questionId,structureFingerprint:out.question.structureFingerprint,stemHashes:Cache.stemFingerprints(out.question.stem)};
 g.state.history={revision:2,recent:[recent]};
 a.equal((await g.run({difficultyMin:2,difficultyMax:2})).status,'no-supply');
 const other=await g.run({difficultyMin:3,difficultyMax:3});a.equal(other.status,'pending-validation');a.notEqual(other.question.structureFingerprint,out.question.structureFingerprint);
});
test('stage15 actual physics and chemistry catalog evidence gates, pending template and exact units',async()=>{
 for(const [sel,skill,unit] of [[{grade:'高中二年級',subject:'物理',bookId:'chwa-115-physics-i'},'force',''],[{grade:'高中二年級',subject:'化學',bookId:'hanlin-115-chemistry-ii'},'ratio','mol/(L·s)']]){
  const f=await fixture(sel,skill),g=await supplyFixture(f),out=await g.run({difficultyMin:2,difficultyMax:2});
  a.equal(out.status,'pending-validation');a.equal(out.question.answer.unit,unit);a.deepEqual(out.question.conceptIds,[f.n.id]);a.deepEqual(out.requiredReviews,['deterministic','blind-solve','quality']);
 }
});
test('stage15 pool revision, rights withdrawal and scope race discard candidates',async()=>{
 const f=await fixture(),entry=approvedFixture(f);
 const x=await supplyFixture(f,{entry,onPool:s=>{if(s.calls===2)s.poolRevision++;}});await a.rejects(x.run(),e=>e.code==='supply-snapshot-changed');
 const y=await supplyFixture(f,{entry,onPool:s=>{if(s.calls===2)s.rightsPatch={revoked:true};}});await a.rejects(y.run(),e=>e.code==='supply-evidence-changed');
 const z=await supplyFixture(f,{onPool:s=>{if(s.calls===2)f.change({...f.scope,revision:2});}});await a.rejects(z.run(),e=>e.code==='stale-scope-revision');
});


// Stage 16: synthetic controlled Gemini replies, not real model calls.
const Verify=require('../adaptive-learning-engine-beta-validator.cjs');
const solved=(answer,optionTruth=[])=>JSON.stringify({status:'solved',answer,optionTruth,reasoning:['獨立計算並核對條件。']});
function pending(f,patch={}){return {question:{...approvedFixture(f).question,validationStatus:'pending',validatorVersion:null,...patch}};}
async function verifierFixture(f,{candidate=pending(f),invoke,permission=()=>({education:true,questionValidation:true,blindSolve:true,referenceGeneration:true}),providers=[{type:'gemini',model:'gemini-3.1-flash-lite'}],timeoutMs=30000,cache}={}){
 const state={candidate,calls:0};
 const run=Verify.createValidator({editor:f.editor,authorize:permission,cache,budget:q(),now:()=>1000,timeoutMs,loadCandidate:async()=>structuredClone(state.candidate),
 router:{buildTaskProviders:(task,o)=>{a.equal(task,'quiz-review');a.equal(o.geminiOnly,true);return providers;},requestGeminiHigh:async(p,prompt,images,o)=>{state.calls++;a.equal(p.type,'gemini');a.deepEqual(images,[]);a.equal(o.maxOutputTokens,2048);a.ok(o.signal);const data=JSON.parse(prompt.slice(prompt.lastIndexOf('資料：\n')+4));a.deepEqual(Object.keys(data),['type','stem','options']);a.ok(!/PRIVATE|0912345678|approved-fixture|fixture-rights/.test(prompt));return invoke?invoke(data,o):solved({value:23,unit:''});}}});
 return {state,run:()=>run(f.session,'u1',{scopeId:f.scope.scopeId,scopeRevision:1,questionId:candidate.question.questionId})};
}
test('stage16 true blind input, exact comparison and two hash-bound reviews never approve',async()=>{
 const f=await fixture(),c=pending(f,{solution:'原作者解析專屬標記：23。'}),g=await verifierFixture(f,{candidate:c,invoke:data=>{a.deepEqual(data,{type:c.question.type,stem:c.question.stem,options:[]});a.ok(!JSON.stringify(data).includes('原作者解析專屬標記'));return solved({value:23,unit:''});}});
 const out=await g.run();a.equal(out.status,'pending-quality');a.equal(g.state.calls,1);a.deepEqual(out.requiredReviews,['quality']);a.equal(out.usableForDelivery,false);a.equal(out.reviews.length,2);a.ok(out.reviews.every(x=>x.decision==='passed'&&x.questionHash===Supply.questionHash(c.question)));a.equal(c.question.validationStatus,'pending');
});
test('stage16 wrong answer, missing conditions, ambiguity and uncertainty isolated',async()=>{
 const f=await fixture();
 for(const [raw,reason] of [[solved({value:22,unit:''}),'blind-numeric-mismatch'],...['ambiguous','insufficient','uncertain'].map(status=>[JSON.stringify({status,answer:null,optionTruth:[],reasoning:['條件不足或解不唯一。']}),'blind-'+status]),['bad JSON','blind-invalid-json']]){
  const g=await verifierFixture(f,{invoke:()=>raw});const out=await g.run();a.equal(out.status,'quarantined');a.equal(out.reason,reason);a.notEqual(out.reviews[1].decision,'passed');a.equal(out.usableForDelivery,false);
 }
});
test('stage16 single and multiple options require complete independent truth set',async()=>{
 const f=await fixture(),c=pending(f,{type:'multiple',options:['甲','乙','丙','丁'],answer:{indices:[0,2]},stem:'選出所有符合條件的選項。'});
 for(const [answer,truth,ok] of [[{indices:[2,0]},[true,false,true,false],true],[{indices:[0]},[true,false,false,false],false],[{indices:[0,2]},[true,false,false,false],false],[{indices:[0,2]},[true,false],false]]){
  const g=await verifierFixture(f,{candidate:c,invoke:()=>solved(answer,truth)});a.equal((await g.run()).status,ok?'pending-quality':'quarantined');
 }
 const s=pending(f,{type:'single',options:['甲','乙','丙'],answer:{indices:[0]}});
 const g=await verifierFixture(f,{candidate:s,invoke:()=>solved({indices:[0,1]},[true,true,false])});a.equal((await g.run()).reason,'blind-nonunique-answer');
});
test('stage16 numeric tolerance, same-scale units and unit errors',async()=>{
 const f=await fixture(),c=pending(f,{answer:{value:23,tolerance:.1,unit:'m/s²'}});
 for(const [answer,ok] of [[{value:23.05,unit:'m/s^2'},true],[{value:23.1,unit:'m/s²'},true],[{value:23.2,unit:'m/s²'},false],[{value:23,unit:'m/s'},false],[{value:23,unit:'cm/s²'},false]]){
  const g=await verifierFixture(f,{candidate:c,invoke:()=>solved(answer)});a.equal((await g.run()).status,ok?'pending-quality':'quarantined');
 }
});
test('stage16 invalid schema, equivalent options, unsafe TeX and excessive tolerance stop before provider',async()=>{
 const f=await fixture();
 for(const [patch,reason] of [[{answer:{value:23,tolerance:10,unit:''}},'excessive-answer-tolerance'],[{answer:{value:23,tolerance:0,unit:'made-up-unit'}},'unsupported-answer-unit'],[{type:'single',options:['1/2','0.5','1'],answer:{indices:[0]}},'equivalent-numeric-options'],[{stem:'求 $\\frac{1}{2 的值。'},'invalid-or-unsafe-formula'],[{stem:'求 \\href{bad}{x}。'},'invalid-or-unsafe-formula'],[{type:'single',options:['A','Ａ'],answer:{indices:[0]}},'invalid-question-schema']]){
  const g=await verifierFixture(f,{candidate:pending(f,patch)});const out=await g.run();a.equal(out.reason,reason);a.equal(g.state.calls,0);
 }
 a.equal(Verify.safeFormulaText('計算 \\(\\frac{1}{2}\\)。'),true);
});
test('stage16 stage15 actual parametric candidate replay and arithmetic reject tampering',async()=>{
 const f=await fixture(),s=await supplyFixture(f),candidate=await s.run({difficultyMin:2,difficultyMax:2});
 const g=await verifierFixture(f,{candidate,invoke:()=>solved({value:candidate.question.answer.value,unit:candidate.question.answer.unit})});
 a.equal((await g.run()).status,'pending-quality');
 const bad={...candidate,question:{...candidate.question,answer:{...candidate.question.answer,value:candidate.question.answer.value+1}}};
 const h=await verifierFixture(f,{candidate:bad});a.equal((await h.run()).reason,'template-replay-mismatch');a.equal(h.state.calls,0);
});
test('stage16 current legal reference proof required before and after blind solve',async()=>{
 const f=await fixture(),{svc,state}=await cacheFixture(f,{generation:true}),g=await generatorFixture(f,{route:'reference-guided',cache:svc}),candidate=await g.run();
 const bad=await verifierFixture(f,{candidate,cache:svc,invoke:()=>{state.rv={...state.rv,revoked:true};return solved({indices:[0]},[true,false,false,false]);}});
 await a.rejects(bad.run(),e=>e.code==='validation-reference-withdrawn');
 const h=await verifierFixture(f,{candidate,cache:svc});await a.rejects(h.run(),e=>e.code==='validation-reference-withdrawn');a.equal(h.state.calls,0);
});
test('stage16 candidate mutation and scope change during blind call discard all passes',async()=>{
 const f=await fixture(),g=await verifierFixture(f,{invoke:()=>{g.state.candidate.question.answer.value=99;return solved({value:23,unit:''});}});
 await a.rejects(g.run(),e=>e.code==='validation-candidate-changed');
 const f2=await fixture(),h=await verifierFixture(f2,{invoke:()=>{f2.change({...f2.scope,revision:2});return solved({value:23,unit:''});}});
 await a.rejects(h.run(),e=>e.code==='stale-scope-revision');
});
test('stage16 timeout, provider failure, rate limit and non-Gemini never pass or retry',async()=>{
 const f=await fixture();
 const slow=await verifierFixture(f,{timeoutMs:5,invoke:async()=>{await new Promise(r=>setTimeout(r,25));return solved({value:23,unit:''});}});
 a.equal((await slow.run()).reason,'blind-timeout');a.equal(slow.state.calls,1);
 const error=await verifierFixture(f,{invoke:()=>{throw Error('private upstream failure');}});a.equal((await error.run()).reason,'blind-provider-failed');a.equal(error.state.calls,1);
 const limited=await verifierFixture(f,{invoke:()=>{throw Object.assign(Error('429'),{httpStatus:429});}});a.equal((await limited.run()).reason,'blind-rate-limited');await a.rejects(limited.run(),e=>e.code==='provider-cooldown');a.equal(limited.state.calls,1);
 const other=await verifierFixture(f,{providers:[{type:'openai',model:'gpt'}]});a.equal((await other.run()).reason,'blind-provider-unconfigured');a.equal(other.state.calls,0);
 const denied=await verifierFixture(f,{permission:()=>({education:true})});await a.rejects(denied.run(),e=>e.code==='validation-not-authorized');a.equal(denied.state.calls,0);
});


// Stage 17: synthetic model replies; no live provider.
const Quality=require('../adaptive-learning-engine-beta-quality.cjs');
function qualityReply(q,patch={}){
 return {status:'reviewed',scores:Object.fromEntries(Quality.DIMENSIONS.map(k=>[k,k==='distractorQuality'&&q.type==='numeric'||k==='referenceRelevance'&&q.sourceKind!=='reference_guided_original'?null:4])),actualConcepts:q.conceptIds.map(conceptId=>({conceptId,reasoningSteps:['select-relation','compute']})),prerequisiteConceptIds:q.prerequisiteSkills,prerequisiteTools:[],assessmentMode:q.assessmentMode,difficulty:q.difficulty,contextKind:'abstract',fatalIssues:[],optionChecks:q.options.map((_,index)=>({index,correct:q.answer.indices.includes(index),misconception:q.answer.indices.includes(index)?null:'arithmetic-error',quality:4})),...patch};
}
async function qualityFixture(f,{candidate=pending(f),qualityReplyFn,blindReplyFn,permission=()=>({education:true,questionValidation:true,blindSolve:true,qualityReview:true,referenceGeneration:true}),qualityTimeoutMs=30000,cache}={}){
 const state={candidate,blindCalls:0,qualityCalls:0};
 const run=Quality.createQualityValidator({editor:f.editor,authorize:permission,cache,budget:q(),qualityBudget:q(),now:()=>1000,qualityTimeoutMs,loadCandidate:async()=>structuredClone(state.candidate),
 router:{buildTaskProviders:(task,o)=>{a.equal(task,'quiz-review');a.equal(o.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiHigh:async(p,prompt,images,o)=>{
  a.equal(p.type,'gemini');a.deepEqual(images,[]);a.ok(o.signal);a.ok(!/PRIVATE|0912345678|approved-fixture|fixture-rights/.test(prompt));
  const input=JSON.parse(prompt.slice(prompt.lastIndexOf('資料：\n')+4));
  if(o.maxOutputTokens===2048){state.blindCalls++;a.deepEqual(Object.keys(input),['type','stem','options']);a.ok(!JSON.stringify(input).includes('原作者解析專屬標記'));return blindReplyFn?blindReplyFn(input):solved(candidate.question.type==='numeric'?{value:candidate.question.answer.value,unit:candidate.question.answer.unit}:candidate.question.answer,candidate.question.options.map((_,i)=>candidate.question.answer.indices.includes(i)));}
  a.equal(o.maxOutputTokens,3072);state.qualityCalls++;a.deepEqual(Object.keys(input),['question','boundary','referencePatterns']);a.ok(!Object.hasOwn(input,'blindResult'));a.ok(!Object.hasOwn(input,'difficulty'));a.ok(!Object.hasOwn(input.question,'conceptIds'));a.ok(!Object.hasOwn(input.question,'assessmentMode'));return qualityReplyFn?qualityReplyFn(input):JSON.stringify(qualityReply(candidate.question));
 }}});
 return {state,run:()=>run(f.session,'u1',{scopeId:f.scope.scopeId,scopeRevision:1,questionId:candidate.question.questionId})};
}
test('stage17 concurrent independent Gemini requests and hash-bound quality report still pending governance',async()=>{
 const f=await fixture(),c=pending(f,{solution:'原作者解析專屬標記：23。'});
 let arriveBlind,arriveQuality;const b=new Promise(r=>arriveBlind=r),v=new Promise(r=>arriveQuality=r);
 const g=await qualityFixture(f,{candidate:c,blindReplyFn:async()=>{arriveBlind();await v;return solved({value:23,unit:''});},qualityReplyFn:async(input)=>{a.equal(input.question.authorSolution,c.question.solution);a.equal(input.boundary.targets[0].id,c.question.primaryConceptId);arriveQuality();await b;return JSON.stringify(qualityReply(c.question));}});
 const out=await g.run();a.equal(g.state.blindCalls,1);a.equal(g.state.qualityCalls,1);a.equal(out.status,'pending-governance');a.equal(out.requiredGovernance,true);a.equal(out.usableForDelivery,false);a.equal(out.usableForGeneration,false);a.equal(out.reviews.length,3);a.ok(out.reviews.every(r=>r.decision==='passed'&&r.questionHash===Supply.questionHash(c.question)));a.equal(out.qualityAssessmentHash,scopeHash(out.qualityAssessment));a.ok(out.reviews[2].reason.endsWith(out.qualityAssessmentHash));a.equal(c.question.validationStatus,'pending');
});
test('stage17 each applicable rubric dimension independently vetoes despite high scores elsewhere',async()=>{
 const f=await fixture(),c=pending(f);
 for(const k of Quality.DIMENSIONS.filter(k=>!['distractorQuality','referenceRelevance'].includes(k))){
  const data=qualityReply(c.question);for(const n of Quality.DIMENSIONS)if(data.scores[n]!==null)data.scores[n]=5;data.scores[k]=3;
  const g=await qualityFixture(f,{candidate:c,qualityReplyFn:()=>JSON.stringify(data)});
  const out=await g.run();a.equal(out.reason,'quality-score-below-threshold:'+k);a.equal(out.status,'quarantined');a.equal(out.reviews[1].decision,'passed');a.equal(out.reviews[2].decision,'rejected');
 }
});
test('stage17 serious errors ambiguity missing conditions and fake literacy veto',async()=>{
 const f=await fixture(),c=pending(f);
 for(const flag of ['wrong-answer','out-of-scope','ambiguous','missing-conditions','fake-literacy','unverified-real-world']){
  const g=await qualityFixture(f,{candidate:c,qualityReplyFn:()=>JSON.stringify(qualityReply(c.question,{fatalIssues:[flag]}))});a.equal((await g.run()).reason,'quality-fatal:'+flag);
 }
 for(const contextKind of ['reading-only','decorative-story','unverified-real-world']){
  const g=await qualityFixture(f,{candidate:c,qualityReplyFn:()=>JSON.stringify(qualityReply(c.question,{contextKind}))});a.equal((await g.run()).reason,'quality-fake-literacy');
 }
});
test('stage17 inferred concepts prerequisites mode and five difficulty levels checked against trusted plan',async()=>{
 const f=await fixture(),c=pending(f);
 for(const [patch,reason] of [[{actualConcepts:[]},'quality-actual-concept-mismatch'],[{actualConcepts:[{conceptId:'unconfirmed',reasoningSteps:['compute']}]},'quality-actual-concept-mismatch'],[{prerequisiteConceptIds:['unconfirmed']},'quality-prerequisite-mismatch'],[{prerequisiteTools:['未核准工具']},'quality-prerequisite-mismatch'],[{assessmentMode:'不相容方式'},'quality-assessment-mode-mismatch'],[{difficulty:c.question.difficulty===5?1:5},'quality-difficulty-mismatch']]){
  const g=await qualityFixture(f,{candidate:c,qualityReplyFn:()=>JSON.stringify(qualityReply(c.question,patch))});a.equal((await g.run()).reason,reason);
 }
 for(let difficulty=1;difficulty<=5;difficulty++){const candidate=pending(f,{difficulty});const g=await qualityFixture(f,{candidate});a.equal((await g.run()).status,'pending-governance');}
});
test('stage17 complete option evidence and each distractor quality required',async()=>{
 const f=await fixture(),c=pending(f,{type:'multiple',options:['甲','乙','丙','丁'],answer:{indices:[0,2]},stem:'選出符合條件的選項。'});
 const ok=await qualityFixture(f,{candidate:c});a.equal((await ok.run()).status,'pending-governance');
 for(const [modify,reason] of [[d=>{d.scores.distractorQuality=3;},'quality-score-below-threshold:distractorQuality'],[d=>{d.optionChecks[1].quality=3;},'quality-option-below-threshold'],[d=>{d.optionChecks.pop();},'quality-invalid-option-evidence'],[d=>{d.optionChecks[1].misconception=null;},'quality-invalid-option-evidence'],[d=>{d.optionChecks[1].correct=true;d.optionChecks[1].misconception=null;},'quality-answer-disagreement']]){
  const d=qualityReply(c.question);modify(d);const g=await qualityFixture(f,{candidate:c,qualityReplyFn:()=>JSON.stringify(d)});a.equal((await g.run()).reason,reason);
 }
});
test('stage17 legal reference relevance and withdrawal invalidate reviews',async()=>{
 const f=await fixture(),{svc,state}=await cacheFixture(f,{generation:true}),gen=await generatorFixture(f,{route:'reference-guided',cache:svc}),candidate=await gen.run();
 const g=await qualityFixture(f,{candidate,cache:svc,qualityReplyFn:input=>{a.ok(input.referencePatterns.length>0);a.ok(!/sourceFingerprint|sourceId|questionHash|contentHash|license|snapshotHash/.test(JSON.stringify(input.referencePatterns)));const d=qualityReply(candidate.question);d.scores.referenceRelevance=3;return JSON.stringify(d);}});
 a.equal((await g.run()).reason,'quality-score-below-threshold:referenceRelevance');
 const h=await qualityFixture(f,{candidate,cache:svc,qualityReplyFn:()=>{state.rv={...state.rv,revoked:true};return JSON.stringify(qualityReply(candidate.question));}});
 await a.rejects(h.run(),e=>e.code==='validation-reference-withdrawn');
});
test('stage17 malformed uncertain errors timeout and blind veto',async()=>{
 const f=await fixture(),c=pending(f);
 for(const [fn,reason] of [[()=>JSON.stringify(qualityReply(c.question,{status:'uncertain'})),'quality-uncertain'],[()=>'{','quality-invalid-json'],[()=>JSON.stringify({...qualityReply(c.question),approved:true}),'quality-invalid-schema'],[()=>{throw Error('upstream private detail');},'quality-provider-failed']]){
  const g=await qualityFixture(f,{candidate:c,qualityReplyFn:fn});a.equal((await g.run()).reason,reason);
 }
 const timeout=await qualityFixture(f,{candidate:c,qualityTimeoutMs:5,qualityReplyFn:async()=>{await new Promise(r=>setTimeout(r,25));return JSON.stringify(qualityReply(c.question));}});a.equal((await timeout.run()).reason,'quality-timeout');
 const disagreement=await qualityFixture(f,{candidate:c,blindReplyFn:()=>solved({value:22,unit:''})});const out=await disagreement.run();a.equal(out.reason,'blind-numeric-mismatch');a.equal(out.reviews[2].decision,'passed');a.equal(out.usableForDelivery,false);
});
test('stage17 authorization scope mutation and deterministic rejection fail closed',async()=>{
 const f=await fixture(),denied=await qualityFixture(f,{permission:()=>({education:true,questionValidation:true,blindSolve:true})});await a.rejects(denied.run(),e=>e.code==='validation-not-authorized');a.equal(denied.state.qualityCalls,0);a.equal(denied.state.blindCalls,0);
 const bad=await qualityFixture(f,{candidate:pending(f,{answer:{value:23,tolerance:99,unit:''}})});a.equal((await bad.run()).reason,'excessive-answer-tolerance');a.equal(bad.state.qualityCalls,0);
 const changed=await qualityFixture(f,{qualityReplyFn:()=>{f.change({...f.scope,revision:2});return JSON.stringify(qualityReply(changed.state.candidate.question));}});await a.rejects(changed.run(),e=>e.code==='stale-scope-revision');
});


// Stage 18: controlled registry fixtures, never a real approval.
const Governance=require('../adaptive-learning-engine-beta-governance.cjs');
test('stage18 pending bytes, actual rubric hash and independent review receipt bind approved projection',async()=>{
 const f=await fixture(),e=approvedFixture(f),g=await supplyFixture(f,{entry:e});
 a.equal(Governance.verifyEntry(e,g.state.policy,1000),true);
 for(const mutate of [
  x=>delete x.pendingQuestion,x=>x.pendingQuestion.stem+='另有條件',x=>x.question.solution+='竄改',
  x=>x.qualityAssessment.scores.clarity=3,x=>x.qualityAssessment.actualConcepts[0].reasoningSteps=['compute'],
  x=>x.reviews[0].questionHash=x.approval.questionHash,x=>x.reviews[1].decision='uncertain',x=>x.reviews[2].reviewerVersion='stale',
  x=>x.reviews[2]=x.reviews[1],x=>x.approval.independentAuthorizationVerified=false,x=>x.approval.validUntil=1000,
  x=>x.approval.candidateHash='0'.repeat(64),x=>x.governance.questionRevision++,x=>x.approval.revoked=true,
  x=>x.governance.status='quarantined',x=>x.governance.status='withdrawn',x=>x.governance.status='superseded']){
  const copy=structuredClone(e);mutate(copy);a.equal(Governance.verifyEntry(copy,g.state.policy,1000),false);
 }
 a.equal(Governance.verifyEntry(e,{...g.state.policy,revision:2},1000),false);
 const candidate=pending(f),validator=await qualityFixture(f,{candidate}),result=await validator.run();
 a.equal(result.status,'pending-governance');a.equal(result.candidateHash,scopeHash([candidate.question,null,[]]));
 a.equal(result.usableForDelivery,false);a.equal(Object.hasOwn(result,'approval'),false);
 // Use the actual validator result rather than hand-crafted review records.
 const checked={...e,pendingQuestion:candidate.question,reviews:result.reviews,qualityAssessment:result.qualityAssessment};
 checked.approval={...e.approval,pendingQuestionHash:result.questionHash,candidateHash:result.candidateHash,qualityAssessmentHash:result.qualityAssessmentHash,reviewHashes:result.reviews.map(scopeHash)};
 checked.governance={...e.governance,approvalHash:scopeHash(checked.approval)};
 a.equal(Governance.verifyEntry(checked,g.state.policy,1000),true);
});
test('stage18 exact, shuffled options, fullwidth text, number variants and distinct structures',async()=>{
 const f=await fixture(),q={...approvedFixture(f).question,type:'single',stem:'求平面向量（２，３）的內積。',options:['6','12','20'],answer:{indices:[0]}};
 const other={...q,questionId:'different',stem:'求平面向量(2,3)的內積!',options:['20','6','12'],answer:{indices:[1]}};
 const a1=Governance.fingerprints(q),a2=Governance.fingerprints(other);
 a.equal(a1.exact,a2.exact);
 const changed={...other,stem:'求平面向量(7,8)的內積!',options:['56','14','20']};
 a.equal(Governance.fingerprints(changed).numbers,a1.numbers);
 const h={recent:[{questionId:q.questionId,structureFingerprint:q.structureFingerprint,fingerprints:a1}]};
 a.equal(Governance.recentDecision(other,null,h,1000).allowed,false);
 a.equal(Governance.recentDecision(changed,null,h,1000).reason,'number-variant');
 const distinct={...other,stem:'比較兩個向量的方向是否一致',options:['平行','垂直','相反'],structureFingerprint:scopeHash('new')};
 a.equal(Governance.recentDecision(distinct,null,h,1000).allowed,true);
});
test('stage18 20 exact and 5 structure windows, lexical similarity and invalid history',async()=>{
 const f=await fixture(),q=approvedFixture(f).question,fp=Governance.fingerprints(q);
 const row={questionId:'old-id',structureFingerprint:q.structureFingerprint};
 const fill=Array.from({length:19},(_,i)=>({questionId:'old-'+i,structureFingerprint:scopeHash('other'+i)}));
 a.equal(Governance.recentDecision(q,null,{recent:[row,...fill]},1000).allowed,true);
 a.equal(Governance.recentDecision(q,null,{recent:[...fill.slice(0,15),row,...fill.slice(15)]},1000).reason,'structure-repeat');
 a.equal(Governance.recentDecision(q,null,{recent:[{...row,fingerprints:fp},...fill]},1000).allowed,false);
 a.equal(Governance.recentDecision(q,null,{recent:[row,...fill,row]},1000).reason,'invalid-history');
 const long={...q,stem:'已知兩個平面向量的座標，請依照已給條件計算兩個向量內積，並核對每一項乘積以及最後的加總結果。'};
 const near={...long,questionId:'near',stem:long.stem.replace('核對','檢查'),structureFingerprint:scopeHash('new')};
 a.equal(Governance.recentDecision(near,null,{recent:[{...row,fingerprints:Governance.fingerprints(long)}]},1000).reason,'lexical-near-repeat');
 const distinct={...near,stem:'判斷三個平面向量是否可以形成閉合三角形，並寫出各個向量的方向。'};
 a.equal(Governance.recentDecision(distinct,null,{recent:[{...row,fingerprints:Governance.fingerprints(long)}]},1000).allowed,true);
 a.notEqual(Governance.fingerprints({...q,stem:'求 1.2 的平方。'}).exact,Governance.fingerprints({...q,stem:'求 12 的平方。'}).exact);
});
test('stage18 wrong review exception requires exact approved bytes and trusted due incorrect history',async()=>{
 const f=await fixture(),e=approvedFixture(f),q=e.question,h={recent:[{questionId:q.questionId,questionRevision:q.revision,questionHash:Supply.questionHash(q),outcome:'incorrect',structureFingerprint:q.structureFingerprint,stemHashes:Cache.stemFingerprints(q.stem),fingerprints:Governance.fingerprints(q,e.qualityAssessment)}],reviewIntent:{status:'unresolved',questionId:q.questionId,questionRevision:q.revision,questionHash:Supply.questionHash(q),dueAt:999}};
 a.equal(Governance.recentDecision(q,e.qualityAssessment,h,1000).reason,'due-wrong-review');
 for(const bad of [{...h,reviewIntent:{...h.reviewIntent,dueAt:1001}},{...h,reviewIntent:{...h.reviewIntent,questionHash:'0'.repeat(64)}},{...h,recent:[{...h.recent[0],outcome:'correct'}]}])a.equal(Governance.recentDecision(q,e.qualityAssessment,bad,1000).allowed,false);
 a.equal(Governance.recentDecision({...q,questionId:'other'},e.qualityAssessment,h,1000).allowed,false);
 const g=await supplyFixture(f,{entry:e,historyRows:h.recent});g.state.history.reviewIntent=h.reviewIntent;
 a.equal((await g.run({difficultyMin:2,difficultyMax:2})).status,'verified-candidate');
 g.state.rightsPatch={revoked:true};a.notEqual((await g.run({difficultyMin:2,difficultyMax:2})).status,'verified-candidate');
});
test('stage18 governance terminal states, stale revision and source withdrawal never supply',async()=>{
 const f=await fixture(),e=approvedFixture(f),g=await supplyFixture(f,{entry:e});
 for(const kind of ['wrong-question','source-withdrawn','superseded']){
  const event={expectedRevision:1,questionHash:e.governance.questionHash,kind,evidenceId:'fixture-event'};
  const next=Governance.isolate(e.governance,event);a.equal(next.revision,2);a.equal(e.governance.status,'active');
  a.throws(()=>Governance.isolate(next,event));a.throws(()=>Governance.isolate(e.governance,{...event,expectedRevision:0}));
  g.state.entries=[{...e,governance:next}];a.notEqual((await g.run({difficultyMin:2,difficultyMax:2})).status,'verified-candidate');
 }
 g.state.entries=[e,{...e,question:{...e.question,revision:2}}];await a.rejects(g.run(),x=>x.code==='duplicate-pool-question');
});


// Stage19: real D1 adapter against SQLite; synthetic registry only, no live approvals.
const Queue=require('../adaptive-learning-engine-beta-queue.cjs');
const BetaStore=require('../adaptive-learning-engine-beta-store.cjs');
const {setup:queueDb}=require('./helpers/d1-db.cjs');
async function durableFixture(f,{candidate=null,entry=null}={}){
 const {db}=queueDb();await db.doc('users/u1').set({uid:'u1'});await db.doc('users/u2').set({uid:'u2'});
 const verify=async req=>req.uid;
 const store=BetaStore.createStore({db,verify}),sc=await store.forRequest({uid:'u1'});
 await sc.append('scope',f.scope);const second=await store.forRequest({uid:'u2'});await second.append('scope',{...f.scope,ownerId:'u2'});
 const sf=await supplyFixture(f),policy=sf.state.policy;
 const e=entry??approvedFixture(f);
 const c=candidate??{question:e.pendingQuestion,templateProof:e.templateProof??null,referenceProofs:e.referenceProofs??[]};
 const reg=(kind,id)=>Queue.registryRef(db,kind,id);
 const rights={questionId:e.question.questionId,questionRevision:e.question.revision,questionHash:Supply.questionHash(e.question),sourceKind:e.question.sourceKind,revoked:false,groundingDerived:false,rightsVerified:true,allowDelivery:true,evidenceId:'fixture-rights',validUntil:9999999,referenceIds:e.question.referenceIds};
 // These receipts exist exclusively in the test SQLite fixture.
 await reg('policy','current').set(policy);await reg('question',e.question.questionId).set(e);await reg('rights',e.question.questionId).set(rights);
 let at=1000;const config={db,verify,authorize:async({operation,owner})=>owner==='u1'||(owner==='u2'&&operation!=='governance'),editor:f.editor,now:()=>at};
 const restart=()=>Queue.createQueue(config),service=restart(),api=await service.forRequest({uid:'u1'});
 const input={scopeId:f.scope.scopeId,scopeRevision:1,sessionId:'session1',conceptIds:e.question.conceptIds,assessmentMode:e.question.assessmentMode,difficulty:e.question.difficulty,idempotencyKey:'enqueue1'};
 const enqueue=(key='enqueue1',sessionId='session1')=>api.enqueue({...input,idempotencyKey:key,sessionId});
 async function prepare(key='enqueue1',sessionId='session1'){
  const w=await api.enqueue({...input,idempotencyKey:key,sessionId}),claim=await api.claim(w.id,'claim-'+key);
  await api.advance(w.id,claim.lease,'generate');await api.advance(w.id,claim.lease,'validate',c);await api.advance(w.id,claim.lease,'ready');return w.id;
 }
 return {db,reg,rights,policy,entry:e,candidate:c,api,service,config,restart,sc,input,prepare,enqueue,setTime:t=>{at=t;}};
}
test('stage19 D1 atomic enqueue and concurrent lease, owner isolation, retry idempotency and no answer leakage',async()=>{
 const f=await fixture(),d=await durableFixture(f);
 const [x,y]=await Promise.all([d.api.enqueue(d.input),d.api.enqueue(d.input)]);a.equal(x.id,y.id);
 const b=await d.service.forRequest({uid:'u2'});await a.rejects(b.claim(x.id,'foreign'),e=>e.code==='queue-work-unavailable');
 await a.rejects(d.api.enqueue({...d.input,difficulty:3}),e=>e.code==='queue-idempotency-conflict');
 const claims=await Promise.allSettled([d.api.claim(x.id,'worker-a'),d.api.claim(x.id,'worker-b')]);
 a.equal(claims.filter(x=>x.status==='fulfilled').length,1);const c=claims.find(x=>x.status==='fulfilled').value;
 const winner=claims[0].status==='fulfilled'?'worker-a':'worker-b';
 a.equal((await d.api.claim(x.id,winner)).lease,c.lease);
 await a.rejects(d.api.dispatch(x.id,'present1'),e=>e.code==='queue-not-ready');
 await d.api.advance(x.id,c.lease,'generate');await d.api.advance(x.id,c.lease,'validate',d.candidate);
 await d.api.advance(x.id,c.lease,'ready');
 const [p,q]=await Promise.all([d.api.dispatch(x.id,'present1'),d.api.dispatch(x.id,'present1')]);
 a.deepEqual(p,q);a.deepEqual(Object.keys(p),['presentationId','questionId','questionRevision','type','stem','options']);
 a.ok(!Object.hasOwn(p,'answer')&&!Object.hasOwn(p,'solution'));
 const recent=await d.db.collection('adaptiveEngineBetaV1_dispatchState').where('ownerId','==','u1').get();a.equal(recent.size,1);a.equal(recent.docs[0].data().recent.length,1);
 await a.rejects(d.api.dispatch(x.id,'present2'),e=>e.code==='queue-already-presented');
});
test('stage19 D1 worker restart resumes immutable candidate, expiry fences old lease, bounded retry and cancel',async()=>{
 const f=await fixture(),d=await durableFixture(f),w=await d.api.enqueue(d.input),c=await d.api.claim(w.id,'first');
 await d.api.advance(w.id,c.lease,'validate',d.candidate);
 d.setTime(1000+Queue.LEASE_MS+1);
 const fresh=await d.restart().forRequest({uid:'u1'}),recover=await fresh.recover(f.scope.scopeId);
 a.equal(recover.recovered,1);a.equal(recover.queued[0].retryCount,1);
 const next=await fresh.claim(w.id,'second');a.equal(next.state,'validating');a.deepEqual(next.candidate,d.candidate);a.notEqual(next.lease,c.lease);
 await a.rejects(d.api.advance(w.id,c.lease,'ready'),e=>e.code==='queue-lease-lost');
 d.setTime(1000+Queue.LEASE_MS+100);const extended=await fresh.advance(w.id,next.lease,'renew');d.setTime(1000+Queue.LEASE_MS+200);a.ok((await fresh.advance(w.id,next.lease,'renew')).leaseUntil>extended.leaseUntil);
 await fresh.advance(w.id,next.lease,'retry');const third=await fresh.claim(w.id,'third');await fresh.advance(w.id,third.lease,'retry');const fourth=await fresh.claim(w.id,'fourth');a.equal((await fresh.advance(w.id,fourth.lease,'retry')).state,'failed');
 a.equal((await fresh.claim(w.id,'fifth')).state,'failed');
 const cancelled=await fresh.enqueue({...d.input,idempotencyKey:'cancel'});a.equal((await fresh.cancel(cancelled.id)).state,'cancelled');await a.rejects(fresh.claim(cancelled.id,'worker'),e=>e.code==='queue-not-claimable');
});
test('stage19 concurrent devices atomically deduplicate and idempotency key cannot dispatch another work',async()=>{
 const f=await fixture(),d=await durableFixture(f),x=await d.prepare('a'),y=await d.prepare('b');
 const results=await Promise.allSettled([d.api.dispatch(x,'same'),d.api.dispatch(y,'same')]);
 a.equal(results.filter(x=>x.status==='fulfilled').length,1);
 const loser=results[0].status==='fulfilled'?y:x;
 await a.rejects(d.api.dispatch(loser,'different'),e=>e.code==='queue-recent-duplicate');
 a.equal((await d.db.collection('adaptiveEngineBetaV1_delivery').get()).size,1);
});
test('stage19 scope revision fence blocks stale dispatch and worker; recovery cancels old jobs',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=await d.prepare(),second=await d.api.enqueue({...d.input,idempotencyKey:'next'}),lease=await d.api.claim(second.id,'worker');
 await d.sc.append('scope',{...f.scope,revision:2});
 await a.rejects(d.api.dispatch(id,'stale'),e=>e.code==='queue-stale-scope');
 await a.rejects(d.api.advance(second.id,lease.lease,'generate'),e=>e.code==='queue-stale-scope');
 const result=await d.api.recover(f.scope.scopeId);a.equal(result.cancelled,2);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_work').where('state','==','cancelled').get()).size,2);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_delivery').get()).size,0);
});
test('stage19 missing approval, wrong candidate hash, policy changes and revocation block all dispatch',async()=>{
 const f=await fixture(),d=await durableFixture(f),w=await d.api.enqueue(d.input),c=await d.api.claim(w.id,'worker');
 await d.api.advance(w.id,c.lease,'validate',d.candidate);
 await d.reg('question',d.entry.question.questionId).delete();
 await a.rejects(d.api.advance(w.id,c.lease,'ready'),e=>e.code==='queue-governance-unavailable');
 await d.reg('question',d.entry.question.questionId).set({...d.entry,approval:{...d.entry.approval,candidateHash:'0'.repeat(64)}});
 await a.rejects(d.api.advance(w.id,c.lease,'ready'),e=>e.code==='queue-governance-unavailable');
 await d.reg('question',d.entry.question.questionId).set(d.entry);await d.api.advance(w.id,c.lease,'ready');
 await d.reg('policy','current').set({...d.policy,revision:2});await a.rejects(d.api.dispatch(w.id,'a'),e=>e.code==='queue-governance-unavailable');
 await d.reg('policy','current').set(d.policy);
 await d.reg('rights',d.entry.question.questionId).set({...d.rights,revoked:true});await a.rejects(d.api.dispatch(w.id,'a'),e=>e.code==='queue-rights-unavailable');
 await d.reg('rights',d.entry.question.questionId).set(d.rights);
 const event={expectedRevision:1,questionHash:d.entry.governance.questionHash,kind:'wrong-question',evidenceId:'test-only'};
 await a.rejects(d.service.isolate({uid:'u2'},d.entry.question.questionId,event),e=>e.code==='queue-not-authorized');
 a.equal((await d.service.isolate({uid:'u1'},d.entry.question.questionId,event)).status,'quarantined');
 await a.rejects(d.api.dispatch(w.id,'a'),e=>e.code==='queue-governance-unavailable');
 a.equal((await d.db.collection('adaptiveEngineBetaV1_delivery').get()).size,0);
});
test('stage19 source rights snapshots and revocation during D1 commit are atomically fenced',async()=>{
 const f=await fixture(),{svc}=await cacheFixture(f,{generation:true}),gen=await generatorFixture(f,{route:'reference-guided',cache:svc}),raw=await gen.run();
 const candidate={question:raw.question,templateProof:null,referenceProofs:raw.referenceProofs};
 const vr=await qualityFixture(f,{candidate,cache:svc}),result=await vr.run();a.equal(result.status,'pending-governance');
 const question={...candidate.question,validationStatus:'approved',validatorVersion:Verify.VERSION},qh=Supply.questionHash(question);
 const approval={status:'approved',revoked:false,evidenceId:'fixture-only',independentAuthorizationVerified:true,questionHash:qh,pendingQuestionHash:result.questionHash,candidateHash:result.candidateHash,qualityAssessmentHash:result.qualityAssessmentHash,questionId:question.questionId,questionRevision:question.revision,validatorVersion:Verify.VERSION,policyRevision:1,independentReviewsVerified:true,privacyVerified:true,scopeVerified:true,validUntil:9999999,reviewHashes:result.reviews.map(scopeHash)};
 const entry={question,pendingQuestion:candidate.question,referenceProofs:candidate.referenceProofs,reviews:result.reviews,qualityAssessment:result.qualityAssessment,approval,governance:{version:Governance.VERSION,status:'active',revision:1,questionId:question.questionId,questionRevision:question.revision,questionHash:qh,approvalHash:scopeHash(approval)}};
 const d=await durableFixture(f,{candidate,entry});await d.reg('policy','current').set({...d.policy,generatorVersions:[...d.policy.generatorVersions,question.generatorVersion]});
 const source={sourceId:'source-fixture',revision:1,revoked:false,groundingDerived:false,rightsVerified:true,allowGeneration:true,validUntil:9999999};
 await d.reg('source',source.sourceId).set(source);
 for(const p of candidate.referenceProofs)await d.reg('reference',p.referenceId).set({...p,sourceId:source.sourceId,sourceRevision:1,revoked:false,groundingDerived:false,allowGeneration:true,allowSharedReuse:true,validUntil:9999999});
 const id=await d.prepare();
 // Revoke after the transaction reads source, before the D1 guarded commit.
 let fired=false;const editor={...f.editor,preview:async(...args)=>{if(!fired){fired=true;await d.reg('source',source.sourceId).set({...source,revoked:true});}return f.editor.preview(...args);}};
 const restarted=await Queue.createQueue({...d.config,editor}).forRequest({uid:'u1'});
 await a.rejects(restarted.dispatch(id,'race'),e=>e.code==='queue-source-withdrawn');a.equal(fired,true);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_delivery').get()).size,0);
});
test('stage19 D1 privacy purge covers work/history/receipt and fenced owner cannot resurrect data',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=await d.prepare();await d.api.dispatch(id,'present');
 for(const k of ['work','delivery','dispatchState'])a.ok(BetaStore.PRIVATE_COLLECTIONS.includes('adaptiveEngineBetaV1_'+k));
 const result=await BetaStore.purgeOwnerBatch(d.db,'u1');a.equal(result.complete,true);
 for(const k of ['work','delivery','dispatchState'])a.equal((await d.db.collection('adaptiveEngineBetaV1_'+k).where('ownerId','==','u1').get()).size,0);
 await a.rejects(d.api.enqueue(d.input),e=>e.code==='queue-owner-unavailable');
 a.equal((await d.db.collection('adaptiveEngineBetaV1_scope').where('ownerId','==','u2').get()).size,1);
});


// Stage20: real D1 adapter + existing scheduler/supply/validator; no live API.
const Prefetch=require('../adaptive-learning-engine-beta-prefetch.cjs');
function prefetchRepo(d,{entries=[d.entry],ai=[],timing={answerMs:15000,prepareMs:15000}}={}){
 return {loadPool:async()=>({revision:1,entries:structuredClone(entries)}),readPolicy:async()=>(await d.reg('policy','current').get()).data(),lookupRights:async(id)=>(await d.reg('rights',id).get()).data(),
 loadHistory:async(session,owner)=>{const rows=await d.db.collection('adaptiveEngineBetaV1_dispatchState').where('ownerId','==',owner).get();return rows.docs[0]?.data()??{revision:0,recent:[]};},loadState:async()=>null,loadMetrics:async()=>[],loadSupply:async()=>structuredClone(ai),loadTiming:async()=>timing};
}
const prefetchPermission=()=>({education:true,questionGeneration:true,referenceGeneration:true,questionValidation:true,blindSolve:true,qualityReview:true});
function pfRequest(d,uid='u1',sessionId='session1'){return {req:{uid},scopeId:d.input.scopeId,scopeRevision:1,sessionId,difficultyMin:2,difficultyMax:2};}
test('stage20 persistent global and owner admission, reserve all review calls, restart and circuit expiry',async()=>{
 const f=await fixture(),d=await durableFixture(f),scope={scopeId:d.input.scopeId,scopeRevision:1},config={...d.config,limits:{globalSlots:2,ownerSlots:1,globalCalls:3,ownerCalls:3}};
 const b=Prefetch.createAdmission(config),one=await b.acquire({uid:'u1'},'u1',scope);
 await a.rejects(b.acquire({uid:'u1'},'u1',scope),e=>e.code==='prefetch-capacity');
 const two=await b.acquire({uid:'u2'},'u2',scope);
 await b.reserve({uid:'u1'},'u1',scope,one,['generate','blind','quality']);
 await a.rejects(b.reserve({uid:'u2'},'u2',scope,two,['blind']),e=>e.code==='prefetch-model-budget');
 await b.spend({uid:'u1'},'u1',scope,one,'generate',100);
 await a.rejects(b.spend({uid:'u1'},'u1',scope,one,'generate',100),e=>e.code==='prefetch-model-budget');
 await b.report({uid:'u1'},'u1',one,{httpStatus:429});
 const restarted=Prefetch.createAdmission(config),state=await restarted.inspect({uid:'u1'},'u1',scope);
 a.equal(state.globalCalls,3);a.equal(state.globalInputBytes,100);a.equal(state.remainingCalls,0);a.ok(state.blockedUntil>1000);
 await restarted.release({uid:'u1'},'u1',one);await restarted.release({uid:'u2'},'u2',two);
 d.setTime(Prefetch.SLOT_MS+2000);a.equal((await restarted.inspect({uid:'u1'},'u1',scope)).available,1);
 a.equal((await restarted.inspect({uid:'u1'},'u1',scope)).globalCalls,3);
 d.setTime(86400000+1000);a.equal((await restarted.inspect({uid:'u1'},'u1',scope)).remainingCalls,3);
});
test('stage20 verified pool survives model outage and first question is independently ready; dispatch remains stage19',async()=>{
 const f=await fixture(),d=await durableFixture(f),req=pfRequest(d),scope={scopeId:req.scopeId,scopeRevision:1};
 const admission=Prefetch.createAdmission(d.config),slot=await admission.acquire(req.req,'u1',scope);
 await admission.report(req.req,'u1',slot,{httpStatus:429});await admission.release(req.req,'u1',slot);
 const worker=Prefetch.createWorker({...d.config,repo:prefetchRepo(d),modelAuthorize:()=>false,router:{buildTaskProviders:()=>a.fail('no model'),requestGeminiHigh:()=>a.fail('no model')}});
 const out=await worker.tick([req]);a.equal(out[0].status,'ready');a.equal(out[0].ready,1);
 const presented=await d.api.dispatch(out[0].workId,'prefetch-first');a.equal(presented.questionId,d.entry.question.questionId);a.equal(Object.hasOwn(presented,'answer'),false);
 a.notEqual((await worker.tick([req]))[0].status,'ready');
});
test('stage20 real parameterized pipeline persists independent reviews but cannot self-approve; restart picks up real test receipt',async()=>{
 const f=await fixture(),d=await durableFixture(f),req=pfRequest(d),scope={scopeId:req.scopeId,scopeRevision:1},repo=prefetchRepo(d,{entries:[]});
 const expected=await Supply.createSupplyService({...repo,editor:f.editor,now:d.config.now})(d.sc,'u1',scope,{difficultyMin:2,difficultyMax:2,routes:['parametric']});
 a.equal(expected.status,'pending-validation');const q0=expected.question;let calls=[];
 const router={buildTaskProviders:(task,opt)=>{a.equal(opt.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiHigh:async(p,prompt,images,opt)=>{calls.push(opt.maxOutputTokens);return opt.maxOutputTokens===2048?solved({value:q0.answer.value,unit:q0.answer.unit}):JSON.stringify(qualityReply(q0));}};
 const config={...d.config,repo,router,modelAuthorize:prefetchPermission};
 const result=(await Prefetch.createWorker(config).tick([req]))[0];
 a.equal(result.status,'awaiting-governance');a.deepEqual(calls.sort(),[2048,3072]);
 const rows=await d.db.collection('adaptiveEngineBetaV1_work').where('ownerId','==','u1').get(),w=rows.docs[0].data();a.equal(w.state,'queued');a.ok(w.reviewEvidence);a.equal(w.candidate.question.validationStatus,'pending');
 await a.rejects(d.api.dispatch(w.id,'unapproved'),e=>e.code==='queue-not-ready');
 // Synthetic independent receipt only inside SQLite test; the worker never writes it.
 const pending=w.candidate.question,question={...pending,validationStatus:'approved',validatorVersion:Verify.VERSION},v=w.reviewEvidence,qh=Supply.questionHash(question);
 const approval={status:'approved',revoked:false,evidenceId:'stage20-test-only',independentAuthorizationVerified:true,questionHash:qh,pendingQuestionHash:v.questionHash,candidateHash:v.candidateHash,qualityAssessmentHash:v.qualityAssessmentHash,questionId:question.questionId,questionRevision:question.revision,validatorVersion:Verify.VERSION,policyRevision:1,independentReviewsVerified:true,privacyVerified:true,scopeVerified:true,validUntil:9999999,reviewHashes:v.reviews.map(scopeHash)};
 const e={question,pendingQuestion:pending,templateProof:w.candidate.templateProof,referenceProofs:[],reviews:v.reviews,qualityAssessment:v.qualityAssessment,approval,governance:{version:Governance.VERSION,status:'active',revision:1,questionId:question.questionId,questionRevision:question.revision,questionHash:qh,approvalHash:scopeHash(approval)}};
 await d.reg('question',question.questionId).set(e);await d.reg('rights',question.questionId).set({...d.rights,questionId:question.questionId,questionHash:qh,sourceKind:question.sourceKind,validUntil:9999999});
 d.setTime(62000);const resumed=(await Prefetch.createWorker({...config,modelAuthorize:()=>false}).tick([req]))[0];
 a.equal(resumed.status,'ready');a.equal(resumed.workId,w.id);a.equal(calls.length,2);
 a.equal((await d.api.dispatch(w.id,'approved')).questionId,question.questionId);
});
test('stage20 cached legal reference uses actual Gemini-only generator then independent parallel reviews; no unapproved dispatch',async()=>{
 const f=await fixture(),d=await durableFixture(f),{svc}=await cacheFixture(f,{generation:true}),req=pfRequest(d),gf=await generatorFixture(f,{route:'reference-guided',cache:svc,type:'numeric'});
 const target={id:'prefetch-reference-fixture',links:[{...f.scope.conceptVersions[0],graphHash:f.scope.editor.graphHash}],primaryConceptId:f.n.id,assessmentMode:f.request.assessmentMode,difficulty:2,questionType:'numeric',prerequisiteConceptIds:[],integrationVerified:false,route:'reference-guided'};
 let roles=[],releaseBlind,releaseQuality;const blind=new Promise(r=>releaseBlind=r),quality=new Promise(r=>releaseQuality=r);
 const router={buildTaskProviders:(task,opt)=>{a.equal(opt.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiHigh:async(p,prompt,images,opt)=>{
  roles.push(opt.maxOutputTokens);
  if(opt.maxOutputTokens===4096)return JSON.stringify(gf.draft);
  if(opt.maxOutputTokens===2048){releaseBlind();await quality;return solved({value:4,unit:''});}
  releaseQuality();await blind;
  return JSON.stringify(qualityReply({...gf.draft,sourceKind:'reference_guided_original',prerequisiteSkills:[]}));
 }};
 const worker=Prefetch.createWorker({...d.config,cache:svc,repo:prefetchRepo(d,{entries:[],ai:[target]}),router,modelAuthorize:prefetchPermission});
 const out=(await worker.tick([req]))[0];a.equal(out.status,'awaiting-governance');a.deepEqual(roles.sort(),[2048,3072,4096]);
 const work=(await d.db.collection('adaptiveEngineBetaV1_work').get()).docs[0].data();a.equal(work.candidate.question.sourceKind,'reference_guided_original');a.ok(work.candidate.referenceProofs.length);await a.rejects(d.api.dispatch(work.id,'no'),e=>e.code==='queue-not-ready');
});
test('stage20 fair owner pass, dynamic watermarks, scope fence and privacy inventory',async()=>{
 const f=await fixture(),d=await durableFixture(f),req=pfRequest(d),worker=Prefetch.createWorker({...d.config,repo:prefetchRepo(d,{timing:{answerMs:1000,prepareMs:30000}}),modelAuthorize:()=>false,router:{buildTaskProviders:()=>a.fail('no model')}});
 const results=await worker.tick([req,{...req,sessionId:'other'},pfRequest(d,'u2')]);a.equal(results[0].target,10);a.equal(results[1].status,'fairness-deferred');a.equal(results[0].status,'ready');a.equal(results[2].status,'ready');
 await d.sc.append('scope',{...f.scope,revision:2});a.equal((await worker.tick([req]))[0].status,'unavailable');
 a.ok(BetaStore.PRIVATE_COLLECTIONS.includes('adaptiveEngineBetaV1_prefetchControl'));await BetaStore.purgeOwnerBatch(d.db,'u1');
 a.equal((await d.db.collection('adaptiveEngineBetaV1_prefetchControl').where('ownerId','==','u1').get()).size,0);a.equal((await worker.tick([req]))[0].status,'unavailable');
});
test('stage20 provider failure never releases candidate; subsequent approved pool works despite circuit',async()=>{
 const f=await fixture(),d=await durableFixture(f),req=pfRequest(d),entries=[],repo=prefetchRepo(d,{entries});let calls=0;
 const worker=Prefetch.createWorker({...d.config,repo,modelAuthorize:prefetchPermission,router:{buildTaskProviders:()=>[{type:'gemini',model:'gemini-3.1-flash-lite'}],requestGeminiHigh:async()=>{calls++;throw Object.assign(Error('fixture rate limit'),{httpStatus:429});}}});
 const first=(await worker.tick([req]))[0];a.notEqual(first.status,'ready');a.ok(calls>=1);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_delivery').get()).size,0);
 entries.push(d.entry);const next=(await worker.tick([req]))[0];a.equal(next.status,'ready');a.equal((await d.api.dispatch(next.workId,'pool')).questionId,d.entry.question.questionId);
});


// Stage21: real D1 atomic practice, using existing synthetic approval fixture only.
test('stage21 cross-device next and submit are atomic, terminal replay and private history',async()=>{
 const f=await fixture(),d=await durableFixture(f),scopeId=d.input.scopeId,sessionId=Queue.studySessionId(scopeId,1);
 await d.prepare('study-a',sessionId);
 const other=await d.restart().forRequest({uid:'u1'});
 const [p,q]=await Promise.all([d.api.nextStudy(scopeId,1),other.nextStudy(scopeId,1)]);
 a.deepEqual(p,q);a.equal(p.status,'presented');a.ok(!('answer' in p.question)&&!('solution' in p.question));
 const id=p.question.presentationId;d.setTime(1400);
 const {value,unit}=d.entry.question.answer,input={value,unit};
 const results=await Promise.all([d.api.finishStudy(scopeId,1,id,'answer',input),other.finishStudy(scopeId,1,id,'answer',input)]);
 a.deepEqual(results[0],results[1]);a.equal(results[0].result,'correct');a.equal(results[0].durationMs,400);
 a.deepEqual(results[0].answer,d.entry.question.answer);a.ok(results[0].solution);
 a.equal((await d.api.studyHistory(scopeId,1)).attempts.length,1);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_studyEvent').where('ownerId','==','u1').get()).size,2);
 const evidence=await d.db.collection('playerAnalyticsEvents').where('uid','==','u1').get();a.equal(evidence.size,1);a.equal(evidence.docs[0].data().correct,true);a.equal(evidence.docs[0].data().mode,'adaptive');
 await a.rejects(other.finishStudy(scopeId,1,id,'skip'),e=>e.code==='study-idempotency-conflict');
 const foreign=await d.service.forRequest({uid:'u2'});await a.rejects(foreign.finishStudy(scopeId,1,id,'answer',input),e=>e.code==='study-presentation-unavailable');
 a.equal((await foreign.studyHistory(scopeId,1)).attempts.length,0);
 await d.sc.append('scope',{...f.scope,revision:2});
 await a.rejects(other.finishStudy(scopeId,1,id,'answer',input),e=>e.code==='queue-stale-scope');
 a.equal((await other.studyHistory(scopeId,2)).attempts.length,0);
});
test('stage21 skip terminal receipt does not reveal answer, count twice or write old game rewards',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('study-skip',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const before=(await d.db.doc('users/u1').get()).data();
 const r=await d.api.finishStudy(id,1,p.presentationId,'skip');
 a.equal(r.result,'skipped');a.ok(!('answer' in r)&&!('solution' in r));
 a.deepEqual(await d.api.finishStudy(id,1,p.presentationId,'skip'),r);
 a.deepEqual((await d.db.doc('users/u1').get()).data(),before);
 a.equal((await d.db.collection('playerAnalyticsEvents').where('uid','==','u1').get()).size,0);
 const history=await d.api.studyHistory(id,1);a.equal(history.attempts.length,1);a.equal(history.attempts[0].result,'skipped');
 await BetaStore.purgeOwnerBatch(d.db,'u1');
 for(const k of ['studyHead','studyEvent','attempt','delivery'])a.equal((await d.db.collection('adaptiveEngineBetaV1_'+k).where('ownerId','==','u1').get()).size,0);
});

test('stage21 withdrawn active question terminates exactly once without answer or valid scheduler count',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('withdraw-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const rows=()=>d.db.collection('adaptiveEngineBetaV1_studyScheduler').where('ownerId','==','u1').get();
 let state=(await rows()).docs[0].data().state;a.equal(state.active.length,1);
 d.setTime(2001);
 const {value,unit}=d.entry.question.answer;
 const r=await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit});
 a.equal(r.result,'invalid');a.ok(!('answer' in r)&&!('solution' in r));
 a.deepEqual(await d.api.finishStudy(id,1,p.presentationId,'skip'),r);
 state=(await rows()).docs[0].data().state;a.equal(state.active.length,0);a.equal(state.validAnswers,0);
 a.equal((await d.api.studyHistory(id,1)).attempts[0].result,'invalid');
 a.equal((await d.api.nextStudy(id,1)).status,'preparing');
});
test('stage21 scheduler state survives restart and consumes the terminal event once',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('scheduler-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const other=await d.restart().forRequest({uid:'u1'});
 const {value,unit}=d.entry.question.answer;
 await other.finishStudy(id,1,p.presentationId,'answer',{value,unit});
 await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit});
 const rows=await d.db.collection('adaptiveEngineBetaV1_studyScheduler').where('ownerId','==','u1').get();
 const state=rows.docs[0].data().state;
 a.equal(state.validAnswers,1);a.equal(state.active.length,0);
 for(const conceptId of d.entry.question.conceptIds){a.equal(state.rows[conceptId].presentedCount,1);a.equal(state.rows[conceptId].attemptedCount,1);a.equal(state.rows[conceptId].correctCount,1);}
});

test('stage22 durable mastery follows the atomic answer and server hint receipt across devices',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId,sessionId=Queue.studySessionId(id,1);
 await d.prepare('mastery-study',sessionId);
 const p=(await d.api.nextStudy(id,1)).question,other=await d.restart().forRequest({uid:'u1'});
 const hints=await Promise.all([d.api.studyHint(id,1,p.presentationId),other.studyHint(id,1,p.presentationId)]);
 a.deepEqual(hints[0],hints[1]);a.equal(hints[0].hintCount,1);a.ok(!('answer' in hints[0])&&!('solution' in hints[0]));
 const {value,unit}=d.entry.question.answer;
 await Promise.all([d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit}),other.finishStudy(id,1,p.presentationId,'answer',{value,unit})]);
 const history=await other.studyHistory(id,1),c=history.progress.concepts[0];
 const evidence=(await d.db.collection('playerAnalyticsEvents').where('uid','==','u1').get()).docs;a.equal(evidence.length,1);a.equal(evidence[0].data().evidence.assistance,'observed-hint');
 a.equal(history.attempts[0].hintCount,1);a.equal(history.progress.validAnswers,1);a.equal(history.progress.coverage,1);
 a.equal(c.samples,1);a.equal(c.effectiveSamples,.5);a.equal(c.independentSamples,0);a.equal(c.mastery,2.5/4.5);
 a.equal(c.recommendedDifficulty,2);a.equal(c.dueAt,1000+86400000);
 const foreign=await d.service.forRequest({uid:'u2'});a.equal((await foreign.studyHistory(id,1)).progress.validAnswers,0);
 await d.sc.append('scope',{...f.scope,revision:2});
 a.equal((await other.studyHistory(id,2)).progress.concepts[0].samples,0);
 await a.rejects(other.studyHint(id,1,p.presentationId),e=>e.code==='queue-stale-scope');
 await BetaStore.purgeOwnerBatch(d.db,'u1');a.equal((await d.db.collection('adaptiveEngineBetaV1_studyScheduler').where('ownerId','==','u1').get()).size,0);a.equal((await d.db.collection('playerAnalyticsEvents').where('uid','==','u1').get()).size,0);
});

test('stage22 supply excludes unresolved wrong structures beyond the recent dispatch window',async()=>{
 const f=await fixture(),entry=approvedFixture(f),g=await supplyFixture(f,{entry});
 const fp=Governance.fingerprints(entry.question,entry.qualityAssessment);
 const P=require('../adaptive-learning-engine-beta-scheduler.cjs');
 const state=P.newState({binding:P.scopeBinding(f.scope),targets:f.scope.conceptVersions.map(x=>({...x,graphHash:f.scope.editor.graphHash,modes:f.scope.assessmentModes}))});
 state.rows[f.n.id].learning={wrongVariant:{questionId:'old-wrong-question',structure:fp.structure,reasoning:fp.reasoning,afterIndex:3}};
 const pick=Supply.createSupplyService({editor:f.editor,loadPool:async()=>({revision:1,entries:[entry]}),readPolicy:async()=>g.state.policy,loadHistory:async()=>({revision:1,recent:[]}),loadState:async()=>state,loadMetrics:async()=>[],lookupRights:async()=>({questionHash:Supply.questionHash(entry.question),sourceKind:entry.question.sourceKind,revoked:false,groundingDerived:false,rightsVerified:true,allowDelivery:true,evidenceId:'fixture-rights',validUntil:2000,referenceIds:[]}),now:()=>1000});
 // Supply performs the private fingerprint exclusion before invoking scheduler.
 // With an empty pool route it returns no supply rather than enqueueing a loop.
 const r=await pick(f.session,'u1',{scopeId:f.scope.scopeId,scopeRevision:1},{routes:['verified-pool']});
 a.equal(r.status,'no-supply');
});

test('stage23 private report, independent review receipt, atomic correction, no economy debit or duplicate reward',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('report-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question,{value,unit}=d.entry.question.answer;
 await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit});
 const player=(await d.db.doc('users/u1').get()).data();
 const x=await d.api.studyReport(id,1,p.presentationId,'answer','原本的標示答案需要核對');
 const y=await d.api.studyReport(id,1,p.presentationId,'answer','不同說明仍然是同一回報');
 a.deepEqual(x,y);a.equal(x.report.status,'pending');
 a.equal((await d.api.studyReportStatus(id,1,x.report.id)).report.status,'pending');
 const proof={version:1,id:'review-proof',questionHash:Supply.questionHash(d.entry.question),issueType:'answer',revoked:false,reviewedAt:1000,status:'confirmed',globalIsolation:true,reviews:[{reviewerId:'r1',evidenceId:'e1',decision:'confirmed',reason:'fixture only'},{reviewerId:'r2',evidenceId:'e2',decision:'confirmed',reason:'fixture only'}]};
 const foreign=await d.service.forRequest({uid:'u2'});
 await a.rejects(foreign.studyReportStatus(id,1,x.report.id),e=>e.code==='study-report-unavailable');
 await a.rejects(d.service.registerStudyReview({uid:'u2'},proof),e=>e.code==='queue-not-authorized');
 await a.rejects(d.service.registerStudyReview({uid:'u1'},{...proof,reviews:[proof.reviews[0],proof.reviews[0]]}),e=>e.code==='study-review-evidence');
 await d.service.registerStudyReview({uid:'u1'},proof);
 const [one,two]=await Promise.all([d.api.studyReportStatus(id,1,x.report.id),d.api.studyReportStatus(id,1,x.report.id)]);
 a.deepEqual(one,two);a.equal(one.report.status,'confirmed');a.equal(one.compensation.compensated,false);
 const hist=await d.api.studyHistory(id,1);a.equal(hist.attempts[0].result,'invalid');a.equal(hist.progress.validAnswers,0);a.equal(hist.progress.concepts[0].mastery,.5);a.equal(hist.progress.concepts[0].dueAt,null);a.equal(hist.progress.coverage,0);
 a.equal((await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit})).result,'invalid');
 a.equal((await d.reg('question',p.questionId).get()).data().governance.status,'quarantined');
 a.deepEqual((await d.db.doc('users/u1').get()).data(),player);
 a.equal((await d.db.collection('adaptiveEngineBetaV1_studyCorrection').get()).size,1);
});
test('stage23 exact personal three-dimensional exclusion retains plane dot, clears pending and undo creates new revision',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('scope-report-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const {report}=await d.api.studyReport(id,1,p.presentationId,'scope','不要考三維向量的內積');
 await a.rejects(d.api.studyExclude(id,1,report.id,f.n.id,'不明觀念'),e=>e.code==='study-exclusion-unresolved');
 const {scope}=await d.api.studyExclude(id,1,report.id,f.n.id,'三維向量');
 a.equal(scope.revision,2);a.deepEqual(scope.confirmedConceptIds,f.scope.confirmedConceptIds);
 a.ok(scope.personalExclusions.some(x=>x.conceptId===f.n.id&&x.skill==='三維向量'));
 await a.rejects(d.api.nextStudy(id,1),e=>e.code==='queue-stale-scope');
 const other=await d.service.forRequest({uid:'u2'});a.equal((await other.studyHistory(id,1)).progress.scopeRevision,1);
 const undone=await d.api.studyUndoScope(id,2);a.equal(undone.scope.revision,3);a.deepEqual(undone.scope.personalExclusions,f.scope.personalExclusions);
 a.equal((await d.api.studyHistory(id,3)).progress.validAnswers,0);
});

test('stage23 two authenticated reviewer votes only, private task and immediate quarantine',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('votes-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const {report}=await d.api.studyReport(id,1,p.presentationId,'answer','標示答案需要獨立核對');
 const task={action:'review-task',questionHash:Supply.questionHash(d.entry.question),issueType:'answer'};
 await a.rejects(d.service.reviewStudy({uid:'u1'},task),e=>e.code==='queue-not-authorized');
 await d.db.doc('users/u3').set({uid:'u3'});
 for(const uid of ['u1','u2','u3'])await d.reg('studyReviewer',uid).set({ownerId:uid,revoked:false,allowReview:true,validUntil:3000});
 await a.rejects(d.service.reviewStudy({uid:'u1'},task),e=>e.code==='queue-not-authorized');
 a.equal((await d.service.reviewStudy({uid:'u2'},{action:'review-list'})).tasks.length,1);
 const result=await d.service.reviewStudy({uid:'u2'},task);
 a.ok(result.question.answer);a.ok(!('ownerId' in result)&&!('description' in result));
 const vote={...task,action:'review-vote',decision:'confirmed',globalIsolation:true,reason:'獨立核對測試用憑證'};
 a.equal((await d.service.reviewStudy({uid:'u2'},vote)).status,'submitted');
 a.equal((await d.service.reviewStudy({uid:'u2'},vote)).status,'submitted');
 a.equal((await d.reg('question',p.questionId).get()).data().governance.status,'active');
 a.equal((await d.service.reviewStudy({uid:'u3'},vote)).status,'confirmed');
 a.equal((await d.reg('question',p.questionId).get()).data().governance.status,'quarantined');
 a.equal((await d.api.studyReportStatus(id,1,report.id)).report.status,'confirmed');
});
test('stage23 subjective feedback is bounded, non-mastery and private',async()=>{
 const L=require('../adaptive-learning-engine-beta-study-ledger.cjs');
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('feedback-study',Queue.studySessionId(id,1));const p=(await d.api.nextStudy(id,1)).question;
 await d.api.studyReport(id,1,p.presentationId,'too-hard','本題偏難希望稍簡單');
 await d.api.studyReport(id,1,p.presentationId,'too-hard','重送同一題難度回饋');
 await d.api.studyReport(id,1,p.presentationId,'duplicate','重複的解題結構太多');
 const row=(await d.db.collection('adaptiveEngineBetaV1_studyFeedback').get()).docs[0].data();
 a.equal(row.entries.length,2);a.equal(L.preference(row.entries,f.n.id).preferenceOffset,0);
 a.equal(L.preference(row.entries,f.n.id).duplicateStructures.length,1);
 a.equal(L.preference([...row.entries,{...row.entries[0],questionHash:'other'}],f.n.id).preferenceOffset,-1);
 a.equal((await d.api.studyHistory(id,1)).progress.concepts[0].samples,0);
 const foreign=await d.service.forRequest({uid:'u2'});a.equal((await foreign.studyHistory(id,1)).reports.length,0);
});

test('stage23 durable correction resumes over 512 historical answers without truncation',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId,sessionId=Queue.studySessionId(id,1);
 await d.prepare('long-study',sessionId);
 const p=(await d.api.nextStudy(id,1)).question,{value,unit}=d.entry.question.answer;
 await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit});
 const db=d.db,owner='u1',key=(k,i)=>db.collection('adaptiveEngineBetaV1_'+k).doc(scopeHash([owner,i]));
 const original=(await key('attempt',p.presentationId).get()).data(),receipt=(await key('delivery',p.presentationId).get()).data(),event=(await key('studyEvent',p.presentationId+':terminal').get()).data();
 // Synthetic independent history fixtures; no fake production approval. All
 // clone records use another question hash, so only the first real receipt is corrected.
 const count=520,otherHash='f'.repeat(64);
 for(let from=0;from<count;from+=80)await db.runTransaction(async tx=>{
  for(let j=from;j<Math.min(count,from+80);j++){
   const pid='fixture-history:'+j,qid='fixture-question:'+j,at=1001+j;
   tx.set(key('attempt',pid),{...original,id:pid,idempotencyKey:pid,questionId:qid,createdAt:at});
   tx.set(key('delivery',pid),{...receipt,id:pid,questionId:qid,questionHash:otherHash,createdAt:at,terminal:{...receipt.terminal,at}});
   tx.set(key('studyEvent',pid+':terminal'),{...event,id:pid+':terminal',presentationId:pid,questionId:qid,at,sequence:j+2,role:'coverage'});
  }
 });
 const row=(await db.collection('adaptiveEngineBetaV1_studyScheduler').where('ownerId','==',owner).get()).docs[0],state=row.data();
 state.state.nextSequence=count+2;state.state.validAnswers=count+1;
 for(const c of original.conceptIds){state.state.rows[c].presentedCount=count+1;state.state.rows[c].attemptedCount=count+1;state.state.rows[c].correctCount=count+1;state.state.rows[c].lastAttemptIndex=count+1;}
 await row.ref.set(state);
 const proof={version:1,id:'long-review',questionHash:Supply.questionHash(d.entry.question),issueType:'answer',revoked:false,reviewedAt:1000,status:'confirmed',globalIsolation:true,reviews:[{reviewerId:'r1',evidenceId:'e1',decision:'confirmed',reason:'fixture only'},{reviewerId:'r2',evidenceId:'e2',decision:'confirmed',reason:'fixture only'}]};
 await d.service.registerStudyReview({uid:owner},proof);
 await a.rejects(d.api.studyHistory(id,1),e=>e.code==='study-correction-pending');
 const checkpoint=(await key('studyRebuild',id+':1').get()).data();a.equal(checkpoint.complete,false);a.ok(checkpoint.cursor);
 await a.rejects((await d.restart().forRequest({uid:owner})).studyHistory(id,1),e=>e.code==='study-correction-pending');
 const hist=await (await d.restart().forRequest({uid:owner})).studyHistory(id,1);
 a.equal(hist.progress.validAnswers,count);a.equal(hist.progress.concepts[0].samples,count);
 a.equal(hist.progress.concepts[0].presentedCount,count+1);
 a.equal((await key('studyRebuild',id+':1').get()).data().complete,true);
 a.equal((await key('attempt',p.presentationId).get()).data().result,'invalid');
 a.equal((await db.collection('adaptiveEngineBetaV1_studyCorrection').get()).size,1);
 a.equal((await d.api.studyHistory(id,1)).progress.validAnswers,count);
});

test('stage25 bounded concurrent admission, quota reservation and circuit survive restart without provider spend',async()=>{
 const f=await fixture(),d=await durableFixture(f),scope={scopeId:d.input.scopeId,scopeRevision:1},config={...d.config,limits:{globalSlots:2,ownerSlots:1,globalCalls:6,ownerCalls:3,globalMinute:3,ownerMinute:3}};
 const b=Prefetch.createAdmission(config),one=await b.acquire({uid:'u1'},'u1',scope),two=await b.acquire({uid:'u2'},'u2',scope);
 await Promise.all([b.reserve({uid:'u1'},'u1',scope,one,['generate','blind','quality']),b.reserve({uid:'u2'},'u2',scope,two,['generate','blind','quality'])]);
 for(const role of ['generate','blind','quality'])await b.spend({uid:'u1'},'u1',scope,one,role,100);
 await a.rejects(b.spend({uid:'u2'},'u2',scope,two,'generate',100),e=>e.status===429);
 await b.report({uid:'u1'},'u1',one,{httpStatus:429});
 const again=Prefetch.createAdmission(config);
 await a.rejects(again.spend({uid:'u2'},'u2',scope,two,'generate',100),e=>e.status===429);
 const state=await again.inspect({uid:'u2'},'u2',scope);
 a.equal(state.globalCalls,6);a.equal(state.globalInputBytes,300);a.equal(state.remainingCalls,0);a.ok(state.blockedUntil>1000);
 await Promise.all([again.release({uid:'u1'},'u1',one),again.release({uid:'u2'},'u2',two)]);
 a.equal((await again.inspect({uid:'u1'},'u1',scope)).globalCalls,6);
});

test('stage25 shared registry evidence audit reuses delivery rights, expires and rejects altered or withdrawn heads',async()=>{
 const {inspectSupply}=require('../scripts/audit-adaptive-beta-supply.cjs');
 const f=await fixture(),d=await durableFixture(f),lookup=async(k,id)=>(await d.reg(k,id).get()).data();
 const run=(entries=[d.entry],now=1000)=>inspectSupply({list:async()=>entries,lookup,now:()=>now});
 const ok=await run();a.equal(ok.registryVerified,1);a.equal(ok.status,'registry-evidence-confirmed-not-release-approval');a.equal(ok.releaseApproved,false);a.equal(ok.scopeCompatibilityVerified,false);
 a.ok(!JSON.stringify(ok).includes(d.entry.question.stem));a.ok(!JSON.stringify(ok).includes('fixture-rights'));
 a.equal((await run([],1000)).status,'empty-registry');
 a.equal((await run([d.entry,d.entry])).duplicateHeads,1);
 a.equal((await run([d.entry],2001)).registryVerified,0);
 await d.reg('rights',d.entry.question.questionId).set({...d.rights,revoked:true});a.equal((await run()).registryVerified,0);
 await d.reg('rights',d.entry.question.questionId).set(d.rights);
 await d.reg('question',d.entry.question.questionId).set({...d.entry,question:{...d.entry.question,stem:'changed'}});
 a.equal((await run()).registryVerified,0);
});

test('stage25 cross-device dispatch retries a mixed ready-work and committed receipt snapshot',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.prepare('mixed-snapshot',Queue.studySessionId(id,1));
 await d.api.studyHistory(id,1);
 const {D1Store}=require('../d1-store.cjs'),gateway=d.db.gateway;
 const independent=new D1Store('A',{gateway,pollMs:50});
 const second=await Queue.createQueue({...d.config,db:independent}).forRequest({uid:'u1'});
 let interleaved=false,winner;
 d.db.gateway=async statements=>{
  const result=await gateway(statements);
  // Capture the first device's ready query snapshot before the second commits.
  if(!interleaved&&statements.some(x=>x.sql.startsWith('SELECT path,id,data,version FROM documents')&&x.params.includes('adaptiveEngineBetaV1_work')&&x.params.includes('ready'))){
   interleaved=true;winner=await second.nextStudy(id,1);
  }
  return result;
 };
 try{
  const first=await d.api.nextStudy(id,1);a.equal(interleaved,true);a.deepEqual(first,winner);
  a.equal(first.status,'presented');
  a.equal((await independent.collection('adaptiveEngineBetaV1_studyEvent').where('ownerId','==','u1').get()).size,1);
  const {value,unit}=d.entry.question.answer;
  a.equal((await second.finishStudy(id,1,first.question.presentationId,'answer',{value,unit})).result,'correct');
  a.equal((await d.api.studyHistory(id,1)).progress.validAnswers,1);
  await a.rejects(d.api.finishStudy(id,1,first.question.presentationId,'skip'),e=>e.code==='study-idempotency-conflict');
 }finally{d.db.gateway=gateway;}
});


test('signed independent source catalog and scheduler descriptors are fail-closed, hash-bound and revocable (synthetic only)',async()=>{
 const crypto=require('node:crypto'),T=require('../adaptive-learning-engine-beta-trusted-registry.cjs');
 const {setup}=require('./helpers/d1-db.cjs'),{db,sql}=setup();
 const keys=crypto.generateKeyPairSync('ed25519'),key=keys.publicKey.export({type:'spki',format:'pem'});
 let clock=1000;const now=()=>clock,reg=T.createTrustedRegistry({db,key,now});
 const sign=(kind,id,payload,revision=1,revoked=false)=>{
  const body=JSON.stringify({schema:1,kind,id,revision,issuedAt:900,validUntil:2000,revoked,payload});
  return {body,signature:crypto.sign(null,Buffer.from(body),keys.privateKey).toString('base64')};
 };
 try{
  const f=await fixture(),t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor}),pub=Cache.publicTarget(t),id=scopeHash(pub);
  const s={...source,groundingDerived:false,rightsVerified:true,allowGeneration:true,allowPatternGeneration:true,allowEvidenceStorage:true,publicContentPrivacyVerified:true,rightsEvidenceId:'fixture-rights',allowIndependentPatternCache:true,cacheValidUntil:1900,validUntil:1900};
  const d=doc(text),x=E.extract(d,s,t);
  const rv={...review(x),groundingDerived:false,reviewedAt:new Date(800).toISOString(),allowIndependentPatternCache:true,cacheValidUntil:1900};
  const p=A.patternFor({...x,license:rv.license,sourceType:'human-attributed'},valid);
  const semantic={status:'approved',revoked:false,method:'human-pattern-review',origin:'independently-licensed-example',groundingDerived:false,semanticVerified:true,scopeVerified:true,privacyVerified:true,allowSharedPatternCache:true,allowPatternGeneration:true,sourceFingerprint:x.fingerprint,patternHash:scopeHash(p),sourceSnapshotHash:scopeHash(s),reviewSnapshotHash:scopeHash(rv),reviewEvidenceId:'fixture-only',cacheValidUntil:1900};
  const {bytes,...fields}=d,row={source:s,review:rv,semantic,document:{...fields,bytesBase64:bytes.toString('base64')},classification:valid};
  const payload={target:pub,rows:[row],complete:true,allowEvidenceStorage:true,privacyVerified:true},packet=sign('reference-catalog',id,payload);
  const access={evidenceId:'fixture-access',privacyVerified:true,independentRightsVerified:true,permissions:Object.fromEntries(['education','independentReferenceCache','referenceDiscovery','referenceExtraction','referenceAnalysis','referenceContentProcessing','referenceCache','referenceGeneration'].map(k=>[k,true]))};
  const cache=Cache.createReferenceCacheService({editor:f.editor,now,...reg.referenceRegistry});
  await a.rejects(cache.getForGeneration(f.session,'u1',f.request),e=>e.code==='reference-generation-not-authorized');
  a.equal((await reg.importPacket(packet)).status,'validated-no-write');
  a.equal(await reg.referenceRegistry.readRevision(pub),undefined);
  for(const bad of [{...row,source:{...s,groundingDerived:true}},{...row,review:{...rv,answerVerified:false}},{...row,semantic:{...semantic,patternHash:'f'.repeat(64)}},{...row,source:{...s,allowEvidenceStorage:false}}]){
   await a.rejects(reg.importPacket(sign('reference-catalog',id,{...payload,rows:[bad]}),{apply:true}));
  }
  await reg.importPacket(packet,{apply:true});
  await reg.importPacket(sign('reference-access','current',access),{apply:true});
  const refs=await cache.getForGeneration(f.session,'u1',f.request);
  a.equal(refs.references.length,1);a.equal(refs.references[0].referenceId,x.fingerprint);
  const read=async(k,id)=>(await Queue.registryRef(db,k,id).get()).data();
  a.equal((await read('reference',x.fingerprint)).snapshotHash,refs.references[0].snapshotHash);
  a.ok(!JSON.stringify(refs).includes('calculate the result'));
  const descriptor={id:'fixture-descriptor',links:[{conceptId:pub.conceptId,revision:t.revision,graphHash:pub.graphHash}],primaryConceptId:pub.conceptId,assessmentMode:pub.assessmentMode,difficulty:2,questionType:'numeric',prerequisiteConceptIds:[],integrationVerified:false,route:'reference-guided'};
  // use the confirmed scope revision of the concept, not the scope's own revision
  descriptor.links[0].revision=f.scope.conceptVersions.find(x=>x.conceptId===pub.conceptId).revision;
  const descriptors={evidenceId:'fixture-supply',scopeVerified:true,privacyVerified:true,candidates:[descriptor]};
  a.deepEqual(await reg.referenceRegistry.loadStudySupply(descriptor.links,[pub.assessmentMode]),[]);
  await a.rejects(reg.importPacket(sign('study-supply','current',{...descriptors,candidates:[{...descriptor,stem:'not a descriptor'}]}),{apply:true}));
  await reg.importPacket(sign('study-supply','current',descriptors),{apply:true});
  a.deepEqual(await reg.referenceRegistry.loadStudySupply(descriptor.links,[pub.assessmentMode]),[descriptor]);
  a.deepEqual(await reg.referenceRegistry.loadStudySupply([{...descriptor.links[0],revision:1+descriptor.links[0].revision}],[pub.assessmentMode]),[]);
  await reg.importPacket(sign('study-supply','current',null,2,true),{apply:true});
  a.deepEqual(await reg.referenceRegistry.loadStudySupply(descriptor.links,[pub.assessmentMode]),[]);
  // Full production-style flow through signed curriculum, source, candidate,
  // policy, supply, reviewer and D1 queue. The provider/reviewer are fixtures.
  const docs=[],materialize=records=>records.map(({document,review})=>{
   const {bytes,...fields}=document,documentId=scopeHash([fields.canonicalURL,fields.contentHash]);
   docs.push({documentId,...fields,bytesBase64:bytes.toString('base64')});return {documentId,review};
  });
  const curriculumRecords=materialize(f.proof.records),boundaryRecords=materialize(f.proof.boundaryRecords);
  await reg.importPacket(sign('curriculum',selection.bookId,{selection,documents:docs,records:curriculumRecords,boundaryRecords,allowEvidenceStorage:true,privacyVerified:true}),{apply:true});
  const strictEditor=require('../adaptive-learning-engine-beta-scope-editor.cjs').createEditor({resolveEvidence:reg.resolveEvidence,now});
  a.equal((await strictEditor.preview(selection)).graphHash,f.scope.editor.graphHash);
  const gen=await generatorFixture(f,{route:'reference-guided',cache,type:'numeric'}),raw=await gen.run();
  const cand={question:raw.question,templateProof:null,referenceProofs:raw.referenceProofs};
  const validation=await qualityFixture(f,{candidate:cand,cache}),verified=await validation.run();
  a.equal(verified.status,'pending-governance');
  const question={...cand.question,validationStatus:'approved',validatorVersion:Verify.VERSION},qh=scopeHash(question),qid=question.questionId;
  const policy={revision:1,validatorVersion:Verify.VERSION,generatorVersions:[question.generatorVersion],reviewerVersions:Object.fromEntries(verified.reviews.map(r=>[r.stage,r.reviewerVersion]))};
  await reg.importPacket(sign('policy','current',policy),{apply:true});
  const approval={status:'approved',revoked:false,evidenceId:'fixture-approval',independentAuthorizationVerified:true,independentReviewsVerified:true,privacyVerified:true,scopeVerified:true,questionHash:qh,pendingQuestionHash:verified.questionHash,candidateHash:verified.candidateHash,qualityAssessmentHash:verified.qualityAssessmentHash,questionId:qid,questionRevision:question.revision,validatorVersion:Verify.VERSION,policyRevision:1,validUntil:1800,reviewHashes:verified.reviews.map(scopeHash)};
  const entry={question,pendingQuestion:cand.question,templateProof:null,referenceProofs:cand.referenceProofs,reviews:verified.reviews,qualityAssessment:verified.qualityAssessment,approval,governance:{version:Governance.VERSION,status:'active',revision:1,questionId:qid,questionRevision:question.revision,questionHash:qh,approvalHash:scopeHash(approval)}};
  const rights={questionId:qid,questionRevision:question.revision,questionHash:qh,sourceKind:question.sourceKind,revoked:false,groundingDerived:false,rightsVerified:true,allowDelivery:true,evidenceId:'fixture-rights',validUntil:1800,referenceIds:question.referenceIds};
  await reg.importPacket(sign('candidate',qid,{pendingQuestion:cand.question,templateProof:null,referenceProofs:cand.referenceProofs,reviews:verified.reviews,qualityAssessment:verified.qualityAssessment,independentReviewEvidenceId:'fixture-independent',privacyVerified:true}),{apply:true});
  await reg.importPacket(sign('supply',qid,{entry,rights}),{apply:true});
  const audit=require('../scripts/audit-adaptive-beta-supply.cjs').inspectSupply;
  const report=await audit({list:async()=>[entry],lookup:read,now,requireSignatures:true,key});
  a.equal(report.registryVerified,1);a.equal(report.releaseApproved,false);a.ok(!JSON.stringify(report).includes(question.stem));
  a.equal((await audit({list:async()=>[entry],lookup:read,now,requireSignatures:true})).status,'signature-key-not-configured');
  const verify=async req=>req.uid,store=BetaStore.createStore({db,verify});
  for(const owner of ['u1','u2']){await db.doc('users/'+owner).set({uid:owner});await (await store.forRequest({uid:owner})).append('scope',{...f.scope,ownerId:owner});}
  const config={db,verify,authorize:async()=>true,editor:strictEditor,editorForTransaction:reg.editorForTransaction,registryVerifier:reg.verifyDelivery,reviewerAuthorize:reg.reviewerAuthorize,now};
  const queue=Queue.createQueue(config),one=await queue.forRequest({uid:'u1'}),two=await queue.forRequest({uid:'u2'}),scopeId=f.scope.scopeId,sessionId=Queue.studySessionId(scopeId,1);
  const input={scopeId,scopeRevision:1,sessionId,conceptIds:question.conceptIds,assessmentMode:question.assessmentMode,difficulty:question.difficulty,idempotencyKey:'strict-enqueue'};
  const prepare=async(api)=>{const w=await api.enqueue(input),claim=await api.claim(w.id,'strict-claim');await api.advance(w.id,claim.lease,'generate');await api.advance(w.id,claim.lease,'validate',cand);await api.advance(w.id,claim.lease,'ready');return w.id;};
  await prepare(one);const secondWork=await prepare(two);
  const presentation=(await one.nextStudy(scopeId,1)).question;
  a.equal(presentation.questionId,qid);a.ok(!('answer' in presentation)&&!('solution' in presentation));a.ok(!JSON.stringify(presentation).includes('Fixture author'));
  await a.rejects(two.studyHint(scopeId,1,presentation.presentationId),e=>e.code==='study-presentation-unavailable');
  const reportInput=await one.studyReport(scopeId,1,presentation.presentationId,'answer','測試用獨立核對');
  a.equal(reportInput.report.status,'pending');
  await Queue.registryRef(db,'studyReviewer','u2').set({ownerId:'u2',revoked:false,allowReview:true,validUntil:1900});
  await a.rejects(queue.reviewStudy({uid:'u2'},{action:'review-list'}),e=>e.code==='queue-not-authorized');
  const roleId=scopeHash('u2'),role=sign('study-reviewer',roleId,{ownerId:'u2',evidenceId:'fixture-role',independenceVerified:true,privacyVerified:true,allowReview:true});
  await reg.importPacket(role,{apply:true});
  const task=await queue.reviewStudy({uid:'u2'},{action:'review-task',questionHash:qh,issueType:'answer'});
  a.ok(task.question.answer);a.ok(!('ownerId' in task)&&!('description' in task));
  await reg.importPacket(sign('study-reviewer',roleId,null,2,true),{apply:true});
  await a.rejects(queue.reviewStudy({uid:'u2'},{action:'review-list'}),e=>e.code==='queue-not-authorized');
  // Revoke a source after the second transaction has read its signed evidence,
  // but before it commits. The first user's active receipt must also invalidate.
  const withdraw=sign('source-withdraw',s.sourceId,{expectedSourceRevision:1,evidenceId:'fixture-withdraw'},2);
  let raced=false;
  const raceQueue=Queue.createQueue({...config,editorForTransaction:tx=>{
   const editor=reg.editorForTransaction(tx);return {...editor,preview:async(...args)=>{const p=await editor.preview(...args);if(!raced){raced=true;await reg.importPacket(withdraw,{apply:true});}return p;}};
  }});
  const racer=await raceQueue.forRequest({uid:'u2'});
  await a.rejects(racer.dispatch(secondWork,'race'),e=>['queue-source-withdrawn','queue-reference-withdrawn','queue-signed-evidence-unavailable'].includes(e.code));
  a.equal(raced,true);
  a.equal((await db.collection('adaptiveEngineBetaV1_delivery').where('ownerId','==','u2').get()).size,0);
  const finished=await one.finishStudy(scopeId,1,presentation.presentationId,'answer',{value:4,unit:''});
  a.equal(finished.result,'invalid');a.ok(!('answer' in finished)&&!('solution' in finished));
  a.equal((await one.studyHistory(scopeId,1)).progress.validAnswers,0);
  a.equal((await audit({list:async()=>[entry],lookup:read,now,requireSignatures:true,key})).registryVerified,0);
  await BetaStore.purgeOwnerBatch(db,'u1');
  a.equal((await db.collection('adaptiveEngineBetaV1_delivery').where('ownerId','==','u1').get()).size,0);
  a.equal((await db.collection('adaptiveEngineBetaV1_scope').where('ownerId','==','u2').get()).size,1);
  await a.rejects(one.enqueue(input),e=>e.code==='queue-owner-unavailable');
  // The same signed source withdrawal defeats the previously warm cache.
  a.equal((await reg.importPacket(withdraw,{apply:true})).status,'already-imported');
  a.equal((await read('source',s.sourceId)).revoked,true);
  await a.rejects(cache.getForGeneration(f.session,'u1',f.request),e=>e.code==='reference-cache-registry-unavailable');
  const tombstone=await read('trustedReferenceCatalog',id);
  a.equal(tombstone.withdrawn,true);a.equal(Object.hasOwn(tombstone,'body'),false);
  a.equal((await read('trustedReferenceHead',id)).inactive,true);
  await a.rejects(reg.importPacket(sign('reference-catalog',id,payload,2),{apply:true}));
  a.equal((await reg.importPacket(packet,{apply:true})).status,'already-imported');
  a.equal((await read('source',s.sourceId)).revoked,true);
  await reg.importPacket(sign('reference-access','current',null,2,true),{apply:true});
  await a.rejects(cache.getForGeneration(f.session,'u1',f.request),e=>e.code==='reference-generation-not-authorized');
  clock=2001;a.equal(await reg.referenceRegistry.readRevision(pub),undefined);
 }finally{sql.close();}
});

test('activated adaptive scope grants base cultivation and gold exactly once across concurrent answer retries',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.db.doc('users/u1').update({stats:{totalScore:80,gold:7,totalAnswered:4,totalCorrect:3,unrelated:123}});
 await d.sc.activeMode(id,1);
 await d.prepare('reward-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question,other=await d.restart().forRequest({uid:'u1'});
 const {value,unit}=d.entry.question.answer;
 const results=await Promise.all([d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit}),other.finishStudy(id,1,p.presentationId,'answer',{value,unit})]);
 a.deepEqual(results[0],results[1]);a.deepEqual(results[0].reward,{cultivation:2,gold:30});
 const updated=(await d.db.doc('users/u1').get()).data();
 a.deepEqual(updated.stats,{totalScore:82,gold:37,totalAnswered:5,totalCorrect:4,unrelated:123,answerCultivationV1:{version:1,carry:0,progress:1,remaining:0},realmDungeonGateV1:{version:2,manualPromotion:false,highestScore:80,reserve:0}});
 a.equal(updated.questProgress.totals.solo,1);
 await a.rejects(other.finishStudy(id,1,p.presentationId,'skip'),e=>e.code==='study-idempotency-conflict');
 const foreign=await d.service.forRequest({uid:'u2'});await a.rejects(foreign.finishStudy(id,1,p.presentationId,'answer',{value,unit}),e=>e.code==='study-presentation-unavailable');
 a.equal((await d.db.doc('users/u2').get()).data().stats,undefined);
});

test('game-bound presentations cannot settle through solo API or a different context, and non-single stays in study',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.sc.activeMode(id,1);await d.prepare('game-type',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question;
 const binding=scopeHash(['fixture','game']);
 await a.rejects(d.api.nextStudy(id,1,binding),e=>e.code==='study-game-type-unsupported');
 await a.rejects(d.db.runTransaction(tx=>d.api.finishStudy(id,1,p.presentationId,'answer',{value:4,unit:''},{tx,binding})),e=>e.code==='study-game-binding-changed');
 const {value,unit}=d.entry.question.answer;
 a.equal((await d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit})).result,'correct');
});

test('adaptive game settlement consumes shared insight once; mode switch never credits a practice answer',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.db.doc('users/u1').update({stats:{totalScore:80,gold:7,totalAnswered:4,totalCorrect:3,answerCultivationV1:{version:1,carry:0,progress:0,remaining:2}}});
 await d.sc.activeMode(id,1);
 await d.prepare('insight-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question,other=await d.restart().forRequest({uid:'u1'});
 const {value,unit}=d.entry.question.answer;
 const results=await Promise.all([d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit}),other.finishStudy(id,1,p.presentationId,'answer',{value,unit})]);
 a.deepEqual(results[0],results[1]);a.deepEqual(results[0].reward,{cultivation:4,gold:30});
 const updated=(await d.db.doc('users/u1').get()).data();
 a.equal(updated.stats.totalScore,84);a.equal(updated.stats.answerCultivationV1.remaining,1);a.equal(updated.questProgress.totals.solo,1);
 const f2=await fixture(),d2=await durableFixture(f2),id2=d2.input.scopeId;
 await d2.db.doc('users/u1').update({stats:{totalScore:80,gold:7,totalAnswered:4,totalCorrect:3}});
 await d2.sc.activeMode(id2,1);
 await d2.prepare('switch-study',Queue.studySessionId(id2,1));
 const p2=(await d2.api.nextStudy(id2,1)).question;
 await d2.db.doc('users/u1').update({'gameSettings.sourceMode':'focused'});
 const v2=d2.entry.question.answer;
 const result=await d2.api.finishStudy(id2,1,p2.presentationId,'answer',{value:v2.value,unit:v2.unit});
 a.equal(result.result,'correct');a.equal(result.reward,undefined);
 const switched=(await d2.db.doc('users/u1').get()).data();
 a.deepEqual(switched.stats,{totalScore:80,gold:7,totalAnswered:4,totalCorrect:3});a.equal(switched.questProgress,undefined);
});

test('adaptive cultivation automatically reaches Golden Core and awards earned points exactly once',async()=>{
 const f=await fixture(),d=await durableFixture(f),id=d.input.scopeId;
 await d.db.doc('users/u1').update({stats:{totalScore:79,gold:0}});
 await d.sc.activeMode(id,1);await d.prepare('realm-gate-study',Queue.studySessionId(id,1));
 const p=(await d.api.nextStudy(id,1)).question,other=await d.restart().forRequest({uid:'u1'});
 const {value,unit}=d.entry.question.answer;
 const results=await Promise.all([d.api.finishStudy(id,1,p.presentationId,'answer',{value,unit}),other.finishStudy(id,1,p.presentationId,'answer',{value,unit})]);
 a.deepEqual(results[0],results[1]);a.equal(results[0].reward.cultivation,1);
 const stats=(await d.db.doc('users/u1').get()).data().stats;
 a.equal(stats.totalScore,80);a.deepEqual(stats.realmDungeonGateV1,{version:2,manualPromotion:false,highestScore:80,reserve:0});a.equal(stats.totalAnswered,1);
});

test('adaptive battle receipt and existing reward write are atomic, context-bound and not replayable',async()=>{
 const f=await fixture(),d=await durableFixture(f,{entry:approvedFixture(f,'single')}),id=d.input.scopeId;
 await d.db.doc('users/u1').update({stats:{totalScore:80,gold:7,totalAnswered:4,totalCorrect:3}});
 await d.sc.activeMode(id,1);await d.prepare('battle-single',Queue.studySessionId(id,1));
 const x=scopeHash(['battle','one']),y=scopeHash(['dungeon','two']);
 const p=(await d.api.nextStudy(id,1,x)).question;
 a.ok(!p.answer&&!p.solution);
 await a.rejects(d.api.finishStudy(id,1,p.presentationId,'answer',{indices:[0]}),e=>e.code==='study-game-binding-changed');
 a.equal((await d.api.nextStudy(id,1,y)).question.presentationId,p.presentationId);
 const finish=(tx,binding=y)=>d.api.finishStudy(id,1,p.presentationId,'answer',{indices:[0]},{tx,binding});
 await a.rejects(d.db.runTransaction(tx=>finish(tx,x)),e=>e.code==='study-game-binding-changed');
 await a.rejects(d.db.runTransaction(async tx=>{await finish(tx);throw Error('battle failed');}),/battle failed/);
 const result=await d.db.runTransaction(async tx=>{const r=await finish(tx);a.equal(r.result,'correct');a.equal(r.reward,undefined);tx.update(d.db.doc('users/u1'),{'stats.totalScore':82,'stats.totalAnswered':5,'stats.totalCorrect':4});return r;});
 a.equal(result.result,'correct');
 await a.rejects(d.db.runTransaction(tx=>finish(tx)),e=>e.code==='study-game-already-settled');
 a.deepEqual((await d.db.doc('users/u1').get()).data().stats,{totalScore:82,gold:7,totalAnswered:5,totalCorrect:4,realmDungeonGateV1:{version:2,manualPromotion:false,highestScore:80,reserve:0}});
 a.equal((await d.api.studyHistory(id,1)).progress.validAnswers,1);
});

test('actual dungeon adaptive delivery, grading and personal stamina receipt are replay-safe',async()=>{
 const f=await fixture(),d=await durableFixture(f,{entry:approvedFixture(f,'single')}),id=d.input.scopeId;
 const Dungeon=require('../dungeon-quiz-api.cjs').__test,Credit=require('../dungeon-quiz-credit.cjs'),Bridge=require('../adaptive-learning-engine-beta-game-bridge.cjs');
 const {D1Store}=require('../d1-store.cjs'),{gateway}=queueDb(),c=new D1Store('C',{gateway,pollMs:50});
 const roomId='dungeon123456789',room={id:roomId,mode:'dungeon',status:'assembled',assembledAtMs:100,expiresAtMs:2000,members:{u1:{explorationStamina:0},u2:{explorationStamina:0}}};
 await c.collection('dungeonRooms').doc(roomId).set(room);
 await d.db.doc('users/u1').update({stats:{totalScore:20,gold:7,totalAnswered:0,totalCorrect:0}});
 await d.sc.activeMode(id,1);await d.prepare('dungeon-single',Queue.studySessionId(id,1));
 const bridge=Bridge.createBridge({env:{NODE_ENV:'test',ADAPTIVE_LEARNING_ENGINE_BETA:'1'},serviceFactory:()=>({queue:d.service,worker:{tick:async()=>{throw Error('ready fixture should not invoke worker');}}})});
 const ctx=await Dungeon.prepareQuestion(d.db,c,'u1',roomId,0,1000);
 a.equal(ctx.adaptiveGame,true);
 const q=await bridge.prepare(d.db,'u1',{uid:'u1'},ctx),p=await Dungeon.commitAdaptiveQuestion(d.db,'u1',ctx,q);
 a.equal(p.adaptiveMode,true);a.ok(!('answerIndex' in p)&&!('explanation' in p)&&!('beta' in p));
 await a.rejects(Dungeon.answer(d.db,c,'u2',{roomId,questionId:p.id,choice:0},1000,bridge));
 const result=await Dungeon.answer(d.db,c,'u1',{roomId,questionId:p.id,choice:0},1000,bridge);
 a.equal(result.review.correct,true);a.equal(result.review.amount,4);
 const stats=(await d.db.doc('users/u1').get()).data().stats;
 a.equal(stats.totalAnswered,1);a.equal(stats.totalCorrect,1);
 a.equal((await d.api.studyHistory(id,1)).progress.validAnswers,1);
 const replay=await Dungeon.answer(d.db,c,'u1',{roomId,questionId:p.id,choice:0},1000,bridge);
 a.deepEqual(replay.review,result.review);a.deepEqual((await d.db.doc('users/u1').get()).data().stats,stats);
 const source=(await d.db.collection(Dungeon.COLLECTION).doc('u1').get()).data(),credited=Credit.credit(room,'u1',source,p.id,roomId);
 a.equal(credited.credit.granted,4);a.equal(credited.members.u2.explorationStamina,0);
 a.equal(Credit.credit({...room,members:credited.members},'u1',source,p.id,roomId).duplicate,true);
});

test('actual PvE adaptive answer uses battle stamina and cultivation only once',async()=>{
 const f=await fixture(),d=await durableFixture(f,{entry:approvedFixture(f,'single')}),id=d.input.scopeId;
 const Battle=require('../tactical-combat-api.cjs').__test,Bridge=require('../adaptive-learning-engine-beta-game-bridge.cjs');
 await d.db.doc('users/u1').update({displayName:'u1',stats:{attack:200,maxHp:1000,totalScore:30,gold:0,totalAnswered:0,totalCorrect:0},profile:{educationLevel:'高中二年級'},cultivationTraining:{equippedCore:{type:'thunder',grade:9}}});
 await d.sc.activeMode(id,1);await d.prepare('pve-single',Queue.studySessionId(id,1));
 const bridge=Bridge.createBridge({env:{NODE_ENV:'test',ADAPTIVE_LEARNING_ENGINE_BETA:'1'},serviceFactory:()=>({queue:d.service,worker:{tick:async()=>{throw Error('ready fixture should not invoke worker');}}})});
 const room=await Battle.start(d.db,'u1',{mode:'pve'},1000);
 const ctx=await Battle.prepareQuestion(d.db,'u1',room.id,1000);
 a.equal(ctx.adaptiveGame,true);
 const q=await bridge.prepare(d.db,'u1',{uid:'u1'},ctx),p=await Battle.commitAdaptiveQuestion(d.db,'u1',ctx,q,1000);
 a.equal(p.adaptiveMode,true);a.ok(!('answerIndex' in p)&&!('explanation' in p)&&!('beta' in p));
 const input={roomId:room.id,questionId:p.id,choice:0};
 const submit=()=>Battle.answer(d.db,'u1',input,1000,undefined,bridge);
 const first=await submit(),stats=(await d.db.doc('users/u1').get()).data().stats;
 a.equal(first.review.correct,true);a.equal(first.actors.find(x=>x.uid==='u1').answered,1);
 a.equal(stats.totalAnswered,1);a.equal(stats.totalCorrect,1);
 a.equal((await d.api.studyHistory(id,1)).progress.validAnswers,1);
 const retry=await submit();a.equal(retry.review.questionId,p.id);a.deepEqual((await d.db.doc('users/u1').get()).data().stats,stats);
 await a.rejects(Battle.answer(d.db,'u2',input,1000,undefined,bridge));
});
