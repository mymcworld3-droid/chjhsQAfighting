'use strict';
const test=require('node:test');const a=require('node:assert/strict');
const F=require('../adaptive-learning-engine-beta-example-evidence.cjs');
const {createProvider}=require('../adaptive-learning-engine-beta-wikimedia.cjs');
test('individual example screen accepts narrow synthetic stems, not generic signals',()=>{
 a.equal(F.screen('plane-dot-zh','平面向量內積為零時，求出參數 a？'),'candidate');
 a.equal(F.screen('gravity-zh','已知行星質量與距離，計算萬有引力。'),'candidate');
 a.equal(F.screen('kinetics-en','Given the rate law and reactant concentration, determine the reaction order.'),'candidate');
 a.notEqual(F.screen('plane-dot-zh','向量內積的例題介紹'),'candidate');
 a.notEqual(F.screen('plane-dot-zh','求出三維空間向量內積，已知平面投影？'),'candidate');
 a.notEqual(F.screen('gravity-zh','求地球衛星變軌後的萬有引力？'),'candidate');
 a.notEqual(F.screen('kinetics-en','Given the reactant concentration, calculate integrated rate law with ln.'),'candidate');
 a.notEqual(F.screen('kinetics-zh','反應速率：如圖，求出反應物濃度？'),'candidate');
});
test('extract bounded individual hashes, no answer text or raw stem; exercise lists only',()=>{
 const r=F.extractCandidates('plane-dot-zh',"== 習題 ==\n# 平面向量內積為零時，求出參數 a？答案：2\n# 平面向量內積為零時，求出參數 b？\n== 說明 ==\n# 平面向量內積為零時，求出參數 c？");
 a.equal(r.length,2);a.equal(r[0].locator,'line:2');a.match(r[0].questionHash,/^[a-f0-9]{64}$/);a.equal(r[0].approved,false);a.equal(r[0].stem,undefined);a.equal(r[0].answer,undefined);
});
test('rights metadata alone cannot unlock; trusted evidence must bind the exact version and item',()=>{
 const c={key:'plane-dot-zh',host:'zh.wikibooks.org',pageId:1,revisionId:2,section:'3',sectionHash:'b'.repeat(64),locator:'line:4',questionHash:'a'.repeat(64),sourceURL:'https://zh.wikibooks.org/?oldid=2'};
 const e={...c,status:'approved',method:'human-original-source-comparison',authorship:'human-original',scopeVerified:true,originalTextMatched:true,answerVerified:true,rightsVerified:true,allowAnalysis:true,allowGeneration:true,allowSharedReuse:true,revoked:false,thirdPartyChecked:true,attributionReady:true,license:'CC-BY-SA-4.0',shareAlikePlanVerified:true,reviewer:'synthetic',reviewEvidence:'fixture',rightsEvidence:'fixture',authorOrInstitution:'fixture',attribution:'fixture',reviewedAt:'2026-01-01T00:00:00Z'};
 a.equal(F.verifyEvidence(c,e),true);
 for(const patch of [{revisionId:3},{sectionHash:'c'.repeat(64)},{questionHash:'d'.repeat(64)},{revoked:true},{shareAlikePlanVerified:false},{rightsVerified:false},{authorship:'unknown'},{scopeVerified:false},{answerVerified:false},{reviewer:''},{license:'CC-BY-ND-4.0'},{allowSharedReuse:false},{sourceURL:'https://unrelated.org/'}])a.equal(F.verifyEvidence(c,{...e,...patch}),false);
 a.equal(F.verifyEvidence(c,{siteLicenseSignal:true}),false);
});
test('rights lookup requires inspected search hit and returns site claim only',async()=>{
 const replies=[{query:{search:[{ns:0,pageid:7,title:'Gravitation'}]}},{parse:{pageid:7,revid:19,sections:[{index:'1',line:'習題'}]}},{parse:{pageid:7,revid:19,wikitext:'# 已知行星質量與距離，計算萬有引力。'}},{query:{pages:[{pageid:7,revisions:[{revid:19,timestamp:'2020-01-01T00:00:00Z'}]}],rightsinfo:{url:'//creativecommons.org/licenses/by-sa/4.0/deed.zh-hant',text:'CC BY-SA 4.0'}}}];
 let i=0;const p=createProvider({pause:async()=>{},now:()=>100,transport:async()=>({status:200,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify(replies[i++]))})});
 await p.search('gravity-zh');await p.listSections('gravity-zh',7);
 await a.rejects(p.rightsMetadata('gravity-zh',7,'1'),e=>e.code==='uninspected-section');
 const s=await p.inspectSection('gravity-zh',7,'1');a.equal(s.candidates.length,1);
 const r=await p.rightsMetadata('gravity-zh',7,'1');a.equal(r.siteLicenseSignal,true);a.equal(r.siteLicenseURL,'https://creativecommons.org/licenses/by-sa/4.0/');a.equal(r.rightsStatus,'unknown');a.equal(r.stage3Approval,false);
});

test('simplified Chinese exercise headings do not hide otherwise relevant candidates',()=>{
 const list=F.extractCandidates('gravity-zh','== 习题 ==\n# 已知行星质量和距离，计算万有引力。');
 a.equal(list.length,1);a.equal(list[0].approved,false);
});
