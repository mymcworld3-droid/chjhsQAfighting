'use strict';
const test=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const C=require('../adaptive-learning-engine-beta-curriculum.cjs');
const {requestGeminiGrounding}=require('../ai-router.js');
const grade='高中二年級',subject='化學';
const book=n=>({bookId:'fixture-'+n,grade,subject,publisher:'測試出版社',edition:'測試版',schoolYear:115,term:'選修化學'+n,bookLabel:'第'+n+'冊',units:[{unit:'章'+n,details:['1-1 觀念甲','1-2 觀念乙']},{unit:'第二章',details:['2-1 觀念丙']}]});
const b1=book(1),b2=book(2),b3=book(3);
const deps={catalog:()=>({books:[b1,b2,b3]}),isSelectable:()=>true};
const doc=s=>{const bytes=Buffer.from('synthetic document '+s);return {canonicalURL:'https://school.edu.tw/'+s,bytes,contentHash:crypto.createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length,retrievedAt:100,contentType:'text/plain'};};
const review=(d,patch)=>({canonicalURL:d.canonicalURL,contentHash:d.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'fixture only',reviewEvidence:'fixture only',rightsEvidence:'fixture only',locator:'p1',reviewedAt:200,...patch});
const record=b=>{const document=doc(b.bookId);return {document,review:review(document,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:C.identity(b),sections:C.sections(b).map(x=>({...x,locator:'p'+x.ordinal}))})};};
const sequence=()=>{const document=doc('sequence');return {document,review:review(document,{kind:'book-sequence',sourceKind:'school-course-plan',sequenceAuthorityVerified:true,bookScheme:'只算選修',books:[b1,b2,b3].map(C.identity)})};};
const base={target:{grade,subject,publisher:b1.publisher,curriculumEdition:'115學年度',bookScheme:'只算選修',start:{book:'第1冊',section:'1-2'},end:{book:'第2冊',section:'2-1'}},selection:{bookIds:[b1.bookId,b2.bookId],startSection:'1-2',endSection:'2-1'},records:[record(b1),record(b2)],sequence:sequence()};
test('curriculum search plan uses real local catalog public metadata only',()=>{
 const p=C.searchPlan({grade,subject:'數學A',bookId:'hanlin-115-math-3a',rawInput:'secret player data'});
 a.equal(p.provider,'gemini');a.equal(p.api,'interactions');a.match(p.query,/翰林/);a.match(p.query,/115學年度/);a.ok(!p.query.includes('secret'));
 a.throws(()=>C.searchPlan({grade,subject,bookId:'unknown'},deps),e=>e.code==='catalog-book-unresolved');
});
test('curriculum independent evidence binds exact bytes, edition, publisher authority and rights',()=>{
 a.equal(C.verifiedBook(b1,[]).status,'uncertain');
 const r=record(b1),v=C.verifiedBook(b1,[r]);a.equal(v.status,'verified');a.equal(v.sections[0].evidenceRefs[0].locator,'p1');
 a.equal(C.verifiedBook(b1,[{...r,document:{...r.document,bytes:Buffer.from('different')}}]).status,'uncertain');
 for(const patch of [{sourceKind:'official-curriculum'},{rightsVerified:false},{revoked:true},{independentSource:false},{publisherAuthorityVerified:false}])a.equal(C.verifiedBook(b1,[{...r,review:{...r.review,...patch}}]).status,'uncertain');
 a.equal(C.verifiedBook(b1,[{...r,review:{...r.review,book:{...r.review.book,schoolYear:114}}}]).status,'conflict');
});
test('curriculum conflicting order blocks even with agreeing evidence',()=>{
 const r=record(b1),bad=record(b1);bad.review.sections.reverse();
 const v=C.verifiedBook(b1,[r,bad]);a.equal(v.status,'conflict');a.ok(v.sections.every(s=>s.evidenceRefs.length===0));
});
test('curriculum inclusive cross-book range requires contiguous independent sequence and literal endpoints',()=>{
 const r=C.resolveRange(base,deps);a.equal(r.status,'verified');a.equal(r.sections.length,5);a.equal(r.sections[0].name,'1-2 觀念乙');a.equal(r.sections.at(-1).name,'2-1 觀念丙');a.equal(r.requiresConfirmation,true);a.deepEqual(r.confirmedConceptIds,[]);
 a.equal(C.resolveRange({...base,sequence:null},deps).reason,'book-order-unverified');
 a.equal(C.resolveRange({...base,target:{...base.target,bookScheme:null}},deps).reason,'book-order-unverified');
 a.equal(C.resolveRange({...base,selection:{...base.selection,bookIds:[b1.bookId,b3.bookId]},records:[record(b1),record(b3)]},deps).reason,'book-order-unverified');
 a.equal(C.resolveRange({...base,records:[record(b1)]},deps).reason,'missing-independent-toc-evidence');
 a.equal(C.resolveRange({...base,selection:{...base.selection,startSection:'1-1'}},deps).reason,'start-section-mismatch');
 a.equal(C.resolveRange({...base,target:{...base.target,start:{book:'第三冊',section:'1-2'}}},deps).reason,'requested-book-label-unresolved');
});
test('curriculum same-name sections do not merge and reversed/mismatched selections fail',()=>{
 const selection={bookIds:[b1.bookId],startSection:'1-2',endSection:'1-1'},target={grade,subject,start:null,end:null};
 a.equal(C.resolveRange({target,selection,records:[record(b1)]},deps).reason,'reversed-section-range');
 a.equal(C.resolveRange({target,selection:{...selection,startSection:'不存在'},records:[record(b1)]},deps).reason,'ambiguous-section');
 a.equal(C.resolveRange({...base,target:{...base.target,curriculumEdition:'114學年度'}},deps).reason,'requested-edition-mismatch');
});
const grounded={status:'completed',steps:[{type:'google_search_call',arguments:{queries:['public curriculum']}},{type:'google_search_result',result:[]},{type:'model_output',content:[{type:'text',text:'fixture citation',annotations:[{type:'url_citation',title:'教材',url:'https://school.edu.tw/toc',start_index:0,end_index:7},{type:'url_citation',title:'unsafe',url:'https://127.0.0.1/toc',start_index:0,end_index:7}]}]}]};
test('curriculum grounding requires actual tool steps and citations, not model text',()=>{
 const r=C.discoveryCandidates(grounded);a.equal(r.candidates.length,1);a.equal(r.queryCount,1);a.equal(r.candidates[0].status,'candidate-unverified');
 a.throws(()=>C.discoveryCandidates({...grounded,steps:grounded.steps.slice(2)}),e=>e.code==='grounding-not-observed');
 a.throws(()=>C.discoveryCandidates({...grounded,status:'in_progress'}),e=>e.code==='grounding-response-invalid');
});
test('curriculum search denies by default, no fallback and no learner identity in search',async()=>{
 let calls=0;const router={buildTaskProviders:(task,opts)=>{a.equal(opts.geminiOnly,true);return [{type:'gemini',model:'gemini-3.1-flash-lite'}];},requestGeminiGrounding:async(p,q)=>{calls++;a.ok(!q.includes('player'));return grounded;}};
 const selection={grade,subject,bookId:b1.bookId};
 await a.rejects(C.createCurriculumSearch({router,deps})('player',selection),e=>e.code==='gemini-grounding-authorization-unverified');a.equal(calls,0);
 const r=await C.createCurriculumSearch({router,deps,authorize:()=>({education:true,grounding:true})})('player',selection);
 a.equal(r.verified,false);a.equal(calls,1);
 await a.rejects(C.createCurriculumSearch({router:{buildTaskProviders:()=>[]},deps,authorize:()=>({education:true,grounding:true})})('player',selection),e=>e.code==='gemini-search-provider-unconfigured');
});
test('curriculum native Gemini REST fixture is bounded stateless and permission-gated',async()=>{
 const provider={type:'gemini',name:'gemini-fixture',model:'gemini-3.1-flash-lite',key:'not-a-real-secret'};
 let calls=0;const fetcher=async(url,o)=>{calls++;a.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');a.equal(o.redirect,'error');const b=JSON.parse(o.body);a.equal(b.store,false);a.deepEqual(b.tools,[{type:'google_search'}]);a.equal(b.generation_config.thinking_level,'high');return new Response(JSON.stringify(grounded));};
 await a.rejects(requestGeminiGrounding(provider,'public curriculum',{fetcher}),e=>e.code==='gemini-grounding-authorization-unverified');a.equal(calls,0);
 const r=await requestGeminiGrounding(provider,'public curriculum',{fetcher,authorize:()=>({education:true,grounding:true})});a.equal(r.status,'completed');a.equal(calls,1);
});
test('curriculum evidence reader rejects unapproved discovery URL before network',async()=>{
 const reader=C.createEvidenceReader({fetchHosts:['school.edu.tw'],lookup:()=>({sourceId:'src1',url:'https://school.edu.tw/toc',independentSource:false,fetchPermission:true,revoked:false}),transport:()=>a.fail('unexpected network')});
 await a.rejects(reader('src1'),e=>e.code==='curriculum-source-unapproved');
 await a.rejects(reader('https://school.edu.tw/toc'),e=>e.code==='invalid-source-id');
});

test('curriculum entire chapter preserves both verified boundaries and unknown curriculum labels stay unresolved',()=>{
 const target={grade,subject,start:{section:'章1'},end:null};
 const selection={bookIds:[b1.bookId],startSection:'章1',endSection:'章1'};
 const r=C.resolveRange({target,selection,records:[record(b1)]},deps);
 a.equal(r.status,'verified');a.deepEqual(r.sections.map(s=>s.name),['1-1 觀念甲','1-2 觀念乙']);
 a.equal(C.resolveRange({target:{...target,curriculumEdition:'未核對課綱'},selection,records:[record(b1)]},deps).reason,'requested-curriculum-edition-unresolved');
 const other={...b2,edition:'不同版'};
 const otherDeps={...deps,catalog:()=>({books:[b1,other]})};
 a.equal(C.resolveRange({...base,records:[record(b1),record(other)]},otherDeps).reason,'mixed-editions');
});
