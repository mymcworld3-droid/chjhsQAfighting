'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const S=require('../adaptive-learning-engine-beta-scope-parser.cjs');
const target=(text,patch={})=>({text,grade:null,subject:null,publisher:null,curriculumEdition:null,bookScheme:null,start:null,end:null,explicitIncludes:[],...patch});
const response=(targets,patch={})=>({targets,explicitExcludes:[],intent:'new',intentEvidence:null,preferredDifficulty:null,unresolved:[],...patch});
test('cross-volume chemistry preserves literal endpoints, publisher and ambiguous numbering',()=>{
 const raw='高二南一化學第三冊3-1到第四冊1-2，不考半衰期';
 const data=response([target('高二南一化學第三冊3-1到第四冊1-2',{grade:'高二',subject:'化學',publisher:'南一',start:{book:'第三冊',section:'3-1'},end:{book:'第四冊',section:'1-2'}})],{explicitExcludes:['不考半衰期']});
 const d=S.normalizeModelResult(raw,data);
 a.equal(d.targets[0].grade,'高中二年級');a.equal(d.targets[0].start.book,'第三冊');a.equal(d.targets[0].end.book,'第四冊');a.equal(d.targets[0].bookScheme,null);a.equal(d.targets[0].curriculumEdition,null);a.ok(d.warnings.includes('book-order-unverified'));a.deepEqual(d.explicitExcludes,['不考半衰期']);a.equal(d.resolutionStatus,'draft');a.deepEqual(d.confirmedConceptIds,[]);
 const out=S.attachCandidates(d);a.ok(out.targets[0].editionCandidates.candidates.every(x=>x.publisher==='南一'&&x.status==='candidate-unverified'));a.equal(out.targets[0].versionStatus,'uncertain');
});
test('physics and math multi-subject drafts preserve common grade and explicit exclusion',()=>{
 const raw='高二物理萬有引力、數學平面向量內積，不要三維向量，難度中等';
 const d=S.normalizeModelResult(raw,response([target('物理萬有引力',{grade:'高二',subject:'物理',explicitIncludes:['萬有引力']}),target('數學平面向量內積',{grade:'高二',subject:'數學',explicitIncludes:['平面向量內積']})],{explicitExcludes:['不要三維向量'],preferredDifficulty:'中等'}));
 a.equal(d.targets.length,2);a.equal(d.preferredDifficulty,3);a.equal(d.targets[1].explicitIncludes[0],'平面向量內積');a.equal(d.requiresConfirmation,true);
});
test('explicit numbered elective scheme is not mapped to a textbook ID',()=>{
 const raw='高二化學只算選修，選修III第2章';
 const d=S.normalizeModelResult(raw,response([target(raw,{grade:'高二',subject:'化學',bookScheme:'只算選修',start:{book:'選修III',section:'第2章'}})]));
 a.equal(d.targets[0].bookScheme,'只算選修');a.equal(d.targets[0].start.book,'選修III');a.ok(d.warnings.includes('book-order-unverified'));
});
test('incremental negation without a previous scope stays a draft',()=>{
 const raw='追加排除三維向量';
 const d=S.normalizeModelResult(raw,response([],{intent:'incremental',intentEvidence:'追加',explicitExcludes:['排除三維向量']}));
 a.equal(d.intent,'incremental');a.ok(d.warnings.includes('existing-scope-or-clarification-required'));a.deepEqual(d.targets,[]);
 const r=S.normalizeModelResult('錯題複習',response([],{intent:'review',intentEvidence:'錯題複習',unresolved:['錯題複習']}));
 a.equal(r.intent,'review');a.equal(r.resolutionStatus,'draft');
});
test('omitted negative and ambiguous exceptions are preserved for clarification',()=>{
 const raw='數學平面向量，不要空間向量，除了投影';
 const d=S.normalizeModelResult(raw,response([target('數學平面向量',{subject:'數學',explicitIncludes:['平面向量']})]));
 a.ok(d.unresolved.includes('不要空間向量'));a.ok(d.unresolved.includes('除了投影'));a.ok(d.warnings.includes('unparsed-exclusion'));a.ok(d.warnings.includes('ambiguous-exception'));
});
test('fabricated spans, source claims, contradictory intent and malformed data rejected',()=>{
 const raw='高二化學反應速率',good=response([target(raw,{grade:'高二',subject:'化學',explicitIncludes:['反應速率']})]);
 for(const patch of [{publisher:'翰林'},{curriculumEdition:'115學年度'},{grade:'高三'},{bookId:'made-up'},{start:{book:'第三冊',section:null}},{explicitIncludes:['化學平衡']}])a.throws(()=>S.normalizeModelResult(raw,{...good,targets:[{...good.targets[0],...patch}]}));
 a.throws(()=>S.normalizeModelResult(raw,{...good,verified:true}));
 a.throws(()=>S.normalizeModelResult(raw,{...good,intent:'review',intentEvidence:'高二'}));
 for(const x of ['', 'asdf','!!!','你好','x'.repeat(2001),'高二\u0000化學'])a.throws(()=>S.prepareScopeRequest(x));
 const req=S.prepareScopeRequest('高二數學向量內積');a.equal(req.provider,'gemini');a.equal(req.geminiOnly,true);a.match(req.prompt,/使用者資料/);
});
test('catalog candidates are filtered by explicit publisher/year and never auto-confirmed',()=>{
 const d=S.normalizeModelResult('高二翰林115學年度數學第三冊',response([target('高二翰林115學年度數學第三冊',{grade:'高二',subject:'數學',publisher:'翰林',curriculumEdition:'115學年度',start:{book:'第三冊',section:null}})]));
 const r=S.attachCandidates(d).targets[0].editionCandidates;
 a.ok(r.candidates.some(x=>x.bookId==='hanlin-115-math-3a'));a.ok(r.candidates.some(x=>x.bookId==='hanlin-115-math-3b'));a.ok(r.candidates.every(x=>x.publisher==='翰林'&&x.schoolYear===115&&x.status==='candidate-unverified'));
});
test('authorized injected Gemini contract uses existing task and validates both before and after routing',async()=>{
 const raw='高二物理萬有引力',data=response([target(raw,{grade:'高二',subject:'物理',explicitIncludes:['萬有引力']})]);
 let calls=0;
 const generateJSON=async(prompt,opts)=>{calls++;a.equal(opts.task,'general');a.equal(opts.geminiOnly,true);opts.validate(data);return {provider:'gemini-1-gemini-3.5-flash-lite',model:'gemini-3.5-flash-lite',data};};
 await a.rejects(S.createScopeParser({generateJSON})(raw),e=>e.code==='gemini-education-unverified');a.equal(calls,0);
 const parse=S.createScopeParser({generateJSON,authorize:()=>true,catalog:()=>null});
 const d=await parse(raw);a.equal(calls,1);a.equal(d.requiresConfirmation,true);a.equal(d.targets[0].versionStatus,'uncertain');
 await a.rejects(S.createScopeParser({authorize:()=>true,generateJSON:async()=>({provider:'openai-1',model:'gpt',data})})(raw),e=>e.code==='beta-provider-mismatch');
});
