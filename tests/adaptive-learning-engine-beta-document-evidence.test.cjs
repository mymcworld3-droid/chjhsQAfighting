'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{createHash}=require('node:crypto');
const E=require('../adaptive-learning-engine-beta-document-evidence.cjs');
const S=require('../adaptive-learning-engine-beta-reference-search.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const url='https://school.edu.tw/example-1';
const source={sourceId:'s1',revision:1,url,revoked:false,independentSource:true,fetchPermission:true,allowTemporaryExtraction:true,fetchRightsEvidence:'synthetic fixture only',pageKind:'individual-example',noFullExam:true};
const target={book:{bookId:'book1'},node:{id:'c1'},graphHash:'a'.repeat(64),mode:'計算',revision:1};
function doc(text,mime='text/plain'){const bytes=Buffer.from(text);return {requestedURL:url,canonicalURL:url,redirects:[],bytes,byteLength:bytes.length,contentHash:hash(bytes),contentType:mime};}
const text='Question: Synthetic fixture: calculate the result.\nAnswer: fixture answer\nAuthor: Fixture author\nLicense: CC BY 4.0';
const review=x=>({fingerprint:x.fingerprint,status:'approved',method:'human-original-source-comparison',authorship:'human-original',revoked:false,originalTextMatched:true,questionComplete:true,answerVerified:true,scopeVerified:true,rightsVerified:true,thirdPartyChecked:true,attributionReady:true,allowAnalysis:true,allowGeneration:true,allowSharedReuse:true,license:'CC-BY-4.0',reviewer:'synthetic fixture',reviewEvidence:'fixture only',rightsEvidenceId:'fixture only',answerEvidence:'fixture only',scopeEvidence:'fixture only',attribution:'fixture only',authorOrInstitution:'Fixture author',reviewedAt:'2026-01-01T00:00:00Z'});
test('individual excerpt binds original UTF-8 ranges, answer, author, license and target; no raw question in metadata',()=>{
 const x=E.extract(doc(text),source,target);a.ok(x);a.equal(x.answerPresent,true);a.equal(x.binding.hashes.question.length,64);a.equal(x.authorSignal,'Fixture author');
 const m=E.metadata(x,null);a.equal(m.eligibleForAnalysis,false);a.equal(m.answerEvidenceStatus,'present-unverified');a.ok(!JSON.stringify(m).includes('calculate the result'));
 a.equal(E.metadata(x,review(x)).eligibleForAnalysis,true);a.equal(E.metadata(x,review(x)).usableForGeneration,false);a.equal(E.metadata(x,review(x)).cacheEligible,false);
});
test('changed bytes, locators, concept, graph and revision invalidate old review',()=>{
 const x=E.extract(doc(text),source,target),r=review(x);
 for(const y of [E.extract(doc(text+' '),source,target),E.extract(doc(text),{...source,revision:2},target),E.extract(doc(text),source,{...target,mode:'理解'}),E.extract(doc(text),source,{...target,graphHash:'b'.repeat(64)})]){a.ok(y);a.equal(E.reviewMatches(y,r),false);}
 a.equal(E.extract({...doc(text),contentHash:'f'.repeat(64)},source,target),null);
});
test('missing answers, authors or required diagrams cannot become approved',()=>{
 for(const s of [text.replace('Answer: fixture answer\n',''),text.replace('Author: Fixture author\n',''),text.replace('calculate the result','calculate from figure below')]){
  const x=E.extract(doc(s),source,target);a.ok(x);a.equal(E.reviewMatches(x,review(x)),false);
 }
 const x=E.extract(doc(text),{...source,requiresRichMaterial:true},target);a.equal(x.supportMissing,true);a.equal(E.reviewMatches(x,review(x)),false);
});
test('source permissions, withdrawal, entire exams, PDF and redirects fail closed',()=>{
 for(const r of [{...source,revoked:true},{...source,noFullExam:false},{...source,fetchPermission:false},{...source,pageKind:'exam'},{...source,allowTemporaryExtraction:false}])a.equal(E.extract(doc(text),r,target),null);
 a.equal(E.extract(doc(text,'application/pdf'),source,target),null);
 a.equal(E.extract({...doc(text),redirects:[url]},source,target),null);
 a.equal(E.extract(doc(text+'\nnoai'),source,target),null);
 a.equal(E.extract(doc(text+'\nQuestion: Another exercise'),source,target),null);
});
test('HTML uses exact independent literal byte locator, not search snippet, scripts or unsupported markup',()=>{
 const d=doc('<p>例題：固定測試文字足夠長</p><p>答案：測試答案</p>','text/html');
 const span=s=>{const i=d.bytes.indexOf(Buffer.from(s));return [i,i+Buffer.byteLength(s)];};
 a.equal(E.extract(d,source,target),null);
 const loc={question:span('固定測試文字足夠長'),answer:span('測試答案')};
 a.ok(E.extract(d,{...source,locator:loc},target));
 a.equal(E.extract(d,{...source,locator:{...loc,answer:loc.question}},target),null);
 a.equal(E.extract(d,{...source,locator:{question:[0,15]}},target),null);
});
test('review requires independent evidence, correct author, rights and share-alike plan; no automatic promotion',()=>{
 const x=E.extract(doc(text),source,target),r=review(x);
 for(const patch of [{revoked:true},{authorship:'AI'},{answerVerified:false},{questionComplete:false},{allowSharedReuse:false},{authorOrInstitution:'different'},{rightsEvidenceId:''},{license:'CC-BY-NC-4.0'},{license:'CC-BY-SA-4.0'}])a.equal(E.reviewMatches(x,{...r,...patch}),false);
 a.equal(E.reviewMatches(x,{...r,license:'CC-BY-SA-4.0',shareAlikePlanVerified:true}),true);
});
test('internal evidence service denies missing extra authorization before search or fetch',async()=>{
 let count=0;const f=E.createExampleEvidenceService({authorize:()=>({education:true,grounding:true,referenceDiscovery:true}),lookupSource:()=>{count++;},transport:()=>{count++;}});
 await a.rejects(f(null,'u1',{}),e=>e.code==='example-extraction-not-authorized');a.equal(count,0);
});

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
test('stage 9 discovery to stage 10 evidence: only independently authorized URL, bounded transport, no approval or raw text',async()=>{
 const f=await fixture();let calls=[];
 const run=E.createExampleEvidenceService(serviceOptions(f,{lookupSource:async u=>u===url?source:null,transport:async(u,o)=>{
  calls.push(u.href);a.ok(!o.headers.Authorization);a.ok(!o.headers.Cookie);a.ok(o.maxBytes<=512*1024);
  if(u.pathname==='/robots.txt')return {status:404,headers:{},bytes:Buffer.alloc(0)};
  a.deepEqual(o.acceptedContentTypes,['text/plain','text/html']);
  return {status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(text)};
 }}));
 const result=await run(f.session,'u1',f.request);
 a.equal(result.httpCalls,2);a.equal(result.fetchAttempts,1);a.equal(calls.length,2);a.equal(result.candidates.length,1);
 a.equal(result.candidates[0].eligibleForAnalysis,false);a.deepEqual(result.approvedReferences,[]);a.ok(!JSON.stringify(result).includes('calculate the result'));
});
test('unapproved or withdrawn source never fetches or survives a race; scope revision remains authoritative',async()=>{
 const f=await fixture();
 let calls=0;
 const unapproved=E.createExampleEvidenceService(serviceOptions(f,{transport:async()=>{calls++;a.fail('unapproved fetch');}}));
 a.equal((await unapproved(f.session,'u1',f.request)).candidates.length,0);a.equal(calls,0);
 let row={...source};
 const withdrawn=E.createExampleEvidenceService(serviceOptions(f,{lookupSource:async()=>row,transport:async u=>{
  calls++;if(u.pathname==='/robots.txt')return {status:404,headers:{},bytes:Buffer.alloc(0)};
  row={...row,revoked:true};return {status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(text)};
 }}));
 a.equal((await withdrawn(f.session,'u1',f.request)).candidates.length,0);a.equal(calls,2);
});
test('review changed without a revision bump cannot retain approved analysis eligibility',async()=>{
 const f=await fixture(),t=await S.resolveTarget(f.session,'u1',f.request,{editor:f.editor}),x=E.extract(doc(text),source,t);
 let count=0;
 const run=E.createExampleEvidenceService(serviceOptions(f,{lookupSource:async()=>source,lookupReview:async()=>({...review(x),answerVerified:++count<3}),transport:async u=>u.pathname==='/robots.txt'?{status:404,headers:{},bytes:Buffer.alloc(0)}:{status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(text)}}));
 a.equal((await run(f.session,'u1',f.request)).candidates.length,0);a.equal(count,3);
});
