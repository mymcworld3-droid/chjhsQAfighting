'use strict';
const test=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const K=require('../adaptive-learning-engine-beta-knowledge.cjs'),C=require('../adaptive-learning-engine-beta-curriculum.cjs');
const grade='高中二年級',math={grade,subject:'數學A',bookId:'hanlin-115-math-3a'},chem={grade,subject:'化學',bookId:'longteng-108-chemistry-ii'},phys={grade,subject:'物理',bookId:'chwa-115-physics-i'};
function doc(s){const bytes=Buffer.from('synthetic '+s);return {canonicalURL:'https://school.edu.tw/'+s,bytes,contentHash:crypto.createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length,contentType:'text/plain',retrievedAt:100};}
function review(d,extra){return {canonicalURL:d.canonicalURL,contentHash:d.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'test fixture',reviewEvidence:'test fixture',rightsEvidence:'test fixture',locator:'p1',reviewedAt:200,...extra};}
function fixture(sel,match){const b=C.findBook(sel),s=C.sections(b).find(match);a.ok(s);const d=doc(b.bookId);return {target:{grade,subject:sel.subject,start:{section:s.name},end:null},selection:{bookIds:[b.bookId],startSection:s.name,endSection:s.name},records:[{document:d,review:review(d,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:C.identity(b),sections:C.sections(b).map(x=>({...x,locator:'p'+x.ordinal}))})}]};}
const mathInput=()=>fixture(math,s=>s.name.includes('平面向量的內積'));
function proof(n){const d=doc(n.id);return {document:d,review:review(d,{kind:'concept-boundary',conceptId:n.id,sectionId:n.sectionId,scopeAuthorityVerified:true,descriptorHash:n.descriptorHash,tocEvidenceHash:n.tocEvidenceHash})};}
test('knowledge hierarchy reuses existing canonical ID and stable scoped skill IDs',()=>{
 const build=K.createKnowledgeBuilder(),input=mathInput(),g=build(input),again=build(input),root=g.concepts[0];
 a.equal(g.status,'verified');a.equal(g.chapters.length,1);a.equal(g.sections.length,1);a.equal(root.canonicalConceptId,'math-plane-vector-dot-product');a.equal(root.parentId,g.sections[0].id);a.equal(root.childIds.length,5);
 a.deepEqual(g.concepts.map(x=>x.id),again.concepts.map(x=>x.id));a.equal(new Set(g.concepts.map(x=>x.id)).size,g.concepts.length);
 a.ok(g.concepts.every(x=>x.status==='uncertain'&&!x.evidenceRefs.length));a.deepEqual(g.confirmedConceptIds,[]);a.equal(K.resolveAlias(g,'平面向量的內積').ids[0],root.id);
});
test('knowledge unverified textbook and ambiguous alias never auto-expand or confirm',()=>{
 const build=K.createKnowledgeBuilder(),input=mathInput(),g=build(input),n=g.concepts[0];
 a.deepEqual(build({...input,records:[]}).concepts,[]);a.equal(K.resolveAlias({...g,concepts:[...g.concepts,{...n,id:'other'}]},n.name).status,'ambiguous');a.equal(K.resolveAlias(g,'三維向量').status,'unresolved');
});
test('knowledge actual chemistry and physics catalogs are separate with explicit boundaries',()=>{
 const build=K.createKnowledgeBuilder(),cg=build(fixture(chem,s=>s.name.includes('反應速率定律'))),pg=build(fixture(phys,s=>s.name.includes('萬有引力定律')));
 a.ok(cg.concepts.some(n=>n.name==='初速率法'));a.ok(cg.concepts.some(n=>n.name==='反應級數'));a.ok(cg.concepts.some(n=>n.excludedContent.includes('大學積分速率律')));
 a.ok(pg.concepts.some(n=>n.name==='兩質點間的萬有引力'));a.ok(pg.concepts.every(n=>!n.name.includes('初速率')));a.ok([...cg.concepts,...pg.concepts].every(n=>n.status==='uncertain'));
});
test('knowledge evidence is bound to descriptor, textbook hash and revocation even on cache hit',()=>{
 const build=K.createKnowledgeBuilder(),input=mathInput(),g=build(input),n=g.concepts.find(x=>x.key==='coordinate-dot'),r=proof(n);
 const status=records=>build(input,records).concepts.find(x=>x.id===n.id).status;
 a.equal(status([r]),'verified');a.equal(status([{...r,review:{...r.review,revoked:true}}]),'uncertain');
 a.equal(status([r,{...r,review:{...r.review,descriptorHash:'wrong'}}]),'conflict');a.equal(status([{...r,document:{...r.document,bytes:Buffer.from('changed')}}]),'uncertain');
});
test('knowledge plane/space and projection guard requires confirmed verified leaf and parent',()=>{
 const build=K.createKnowledgeBuilder(),input=mathInput(),g=build(input),root=g.concepts[0],n=g.concepts.find(x=>x.key==='coordinate-dot'),r=proof(root),p=proof(n);
 const q={skillId:n.id,confirmedIds:[n.id],assessmentMode:'計算',text:'求 (1,2) 與 (3,4) 內積'};
 a.equal(K.checkBoundary(g,q).allowed,false);a.equal(K.checkBoundary(build(input,[p]),q).allowed,false);
 const v=build(input,[r,p]);a.equal(K.checkBoundary(v,q).allowed,true);a.equal(K.checkBoundary(v,q).requiresSemanticReview,true);
 for(const text of ['三維向量內積','求 (1,2,3) 與 (3,4,5) 內積','外積','求平面向量投影'])a.equal(K.checkBoundary(v,{...q,text}).allowed,false);
 a.equal(K.checkBoundary(v,{...q,personalExcludedIds:[root.id]}).allowed,false);a.equal(K.checkBoundary(v,{...q,requiredConceptIds:['unknown']}).allowed,false);a.equal(K.checkBoundary(v,{...q,assessmentMode:'未知'}).allowed,false);
});
test('knowledge basic rate law excludes integrated kinetics',()=>{
 const build=K.createKnowledgeBuilder(),input=fixture(chem,s=>s.name.includes('反應速率定律')),g=build(input),n=g.concepts.find(x=>x.key==='initial-rate');
 const v=build(input,[proof(g.concepts[0]),proof(n)]),q={skillId:n.id,confirmedIds:[n.id],assessmentMode:'實驗數據判讀',text:'比較實驗初速'};
 a.equal(K.checkBoundary(v,q).allowed,true);a.equal(K.checkBoundary(v,{...q,text:'使用積分速率律求半衰期'}).allowed,false);
});
test('knowledge template cache bounded, cloned and revision-scoped',()=>{
 let t=100;const cache=K.createTemplateCache({limit:1,ttlMs:10,now:()=>t}),b=C.findBook(math),s=C.sections(b).find(x=>x.name.includes('平面向量的內積'));
 cache.get(b,s,'v1').main.allowedContent.push('fake');a.ok(!cache.get(b,s,'v1').main.allowedContent.includes('fake'));cache.get(b,s,'v2');a.equal(cache.size(),1);t+=11;a.deepEqual(cache.get(b,s,'v2'),cache.get(b,s,'v2'));cache.clear();a.equal(cache.size(),0);
});
test('knowledge Gemini proposals deny by default, use existing router and cannot self-verify',async()=>{
 const b=C.findBook(math),s=C.sections(b).find(x=>x.name.includes('平面向量的內積'));let calls=0;
 const n={name:'測試考點',aliases:[],allowedContent:['二維運算'],excludedContent:['三維'],prerequisiteTools:[],assessmentModes:['計算'],depthLimit:'二維'};
 const router={generateJSON:async(prompt,opts)=>{calls++;a.ok(!prompt.includes('private'));a.equal(opts.geminiOnly,true);a.equal(opts.task,'quiz-review');opts.validate({concepts:[n]});return {provider:'gemini-1-gemini-fixture',model:'gemini-fixture',data:{concepts:[n]}};}};
 await a.rejects(K.createConceptProposer({router})(math,s.ordinal),e=>e.code==='gemini-education-authorization-unverified');a.equal(calls,0);
 const r=await K.createConceptProposer({router,authorize:()=>({education:true})})({...math,rawInput:'private'},s.ordinal);a.equal(calls,1);a.equal(r.concepts[0].status,'uncertain');a.deepEqual(r.concepts[0].evidenceRefs,[]);a.deepEqual(r.confirmedConceptIds,[]);
 a.throws(()=>K.normalizeProposals({concepts:[{...n,status:'verified'}]}));a.throws(()=>K.normalizeProposals({concepts:[{...n,excludedContent:['二維運算']}]}));
});

test('knowledge separate real plane and space placements, aliases, and prerequisite tools',()=>{
 const build=K.createKnowledgeBuilder(),p=build(mathInput());
 const s=build(fixture({grade,subject:'數學A',bookId:'hanlin-114-math-4a'},x=>x.name.includes('空間向量的內積')));
 const aRoot=p.concepts[0],bRoot=s.concepts[0];
 a.equal(aRoot.canonicalConceptId,'math-plane-vector-dot-product');a.equal(bRoot.canonicalConceptId,'math-space-vector-dot-product');
 a.notEqual(aRoot.id,bRoot.id);a.ok(bRoot.prerequisiteConceptIds.includes(aRoot.canonicalConceptId));a.ok(!s.concepts.some(n=>n.canonicalConceptId===aRoot.canonicalConceptId));a.equal(s.conceptStatus,'uncertain');
 a.ok(aRoot.prerequisiteTools.includes('三角比'));a.equal(K.resolveAlias(p,'垂直判定').status,'matched');
 const c=build(fixture(chem,x=>x.name.includes('反應速率定律')));
 a.equal(K.resolveAlias(c,'初速法').ids[0],c.concepts.find(n=>n.key==='initial-rate').id);
});
