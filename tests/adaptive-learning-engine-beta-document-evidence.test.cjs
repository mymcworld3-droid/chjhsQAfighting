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
