'use strict';
const test=require('node:test');const a=require('node:assert/strict');
const C=require('../adaptive-learning-engine-beta-chemistry-oer.cjs');
const cfg=C.SOURCES.bccampus,rate=cfg.targets[0],law=cfg.targets[1];
const index='<a href="/introductorychemistry/chapter/reaction-rates/">Reaction Rates</a><a href="https://opentextbc.ca/introductorychemistry/chapter/rate-laws/">Rate Laws</a>';
const rights='<p>Copyright © 2014 by Jessie A. Key is licensed under a <a href="https://creativecommons.org/licenses/by/4.0/">Creative Commons Attribution 4.0 International License</a></p>';
const reaction='<h3>Example 17.1</h3><p>For the reaction 2A = B the rate of formation of B is 2 M/s. Calculate the rate of consumption of A.</p><h4>Solution</h4><p>The consumption rate is 4 M/s by the given coefficients.</p><h2>Instantaneous Rate</h2>';
const table='<table><tr><th>trial</th><th>rate</th><th>concentration</th></tr><tr><td>1</td><td>2</td><td>1</td></tr><tr><td>2</td><td>4</td><td>2</td></tr><tr><td>3</td><td>6</td><td>3</td></tr></table>';
const initial='<h3>Example 17.3</h3><p>Given initial rate and reactant concentration, determine the rate law and rate constant.</p>'+table+'<h4>Solution</h4><p>The rate doubles as concentration doubles, so the order is one.</p><h2>Key Takeaways</h2>';
test('catalog only discovers exact topic links, excludes scripts, external and arbitrary paths',()=>{
 const hits=C.discover('bccampus',index+'<script><a href="/introductorychemistry/chapter/rate-laws/">Rate Laws</a></script><a href="https://evil.invalid/introductorychemistry/chapter/rate-laws/">Rate Laws</a>');
 a.equal(hits.length,2);a.equal(hits[0].target,rate);
 a.equal(C.discover('bccampus','<a href="/introductorychemistry/chapter/rate-laws/">Unrelated</a>').length,0);
});
test('page-level author and CC license claim required; book-wide or NC license insufficient',()=>{
 a.equal(C.licenseSignal('bccampus',rights),true);
 a.equal(C.licenseSignal('bccampus',rights.replace('/by/','/by-nc-sa/')),false);
 a.equal(C.licenseSignal('bccampus',rights.replace('Jessie A. Key','Unknown')),false);
});
test('exact individual blocks retain only hashes and require task, answer and table data',()=>{
 const c=C.blocks('bccampus',law,initial+rights);a.equal(c.length,1);a.equal(c[0].tableRows,3);a.equal(c[0].approved,false);a.match(c[0].questionHash,/^[a-f0-9]{64}$/);a.equal(c[0].stem,undefined);
 a.equal(C.blocks('bccampus',law,initial.replace(table,'' )).length,0);
 a.equal(C.blocks('bccampus',law,initial.replace('determine','derive')).length,0);
 a.equal(C.blocks('bccampus',law,initial.replace('Given','<img src="x">Given')).length,0);
 a.equal(C.blocks('bccampus',rate,reaction).length,1);
});
test('exact candidate binding and genuine human review fields required; cannot use site claim alone',()=>{
 const b=C.blocks('bccampus',law,initial)[0];const c={...b,source:'bccampus',sourceURL:'https://opentextbc.ca'+law.path,documentHash:'a'.repeat(64),author:cfg.author,license:cfg.license,licenseURL:cfg.licenseURL,pageLicenseSignal:true};
 const e={...c,status:'approved',method:'human-original-source-comparison',authorship:'human-original',curriculumCode:'CJe-Va-1',scopeVerified:true,originalTextMatched:true,answerVerified:true,rightsVerified:true,thirdPartyChecked:true,attributionReady:true,allowAnalysis:true,allowGeneration:true,allowSharedReuse:true,revoked:false,reviewer:'synthetic fixture',reviewEvidence:'fixture',rightsEvidence:'fixture',attribution:'fixture',reviewedAt:'2026-01-01'};
 a.equal(C.candidateEvidenceMatches(c,e),true);
 for(const patch of [{documentHash:'b'.repeat(64)},{questionHash:'c'.repeat(64)},{answerBlockHash:'d'.repeat(64)},{rightsVerified:false},{scopeVerified:false},{revoked:true},{allowSharedReuse:false},{reviewer:''}])a.equal(C.candidateEvidenceMatches(c,{...e,...patch}),false);
 a.equal(C.candidateEvidenceMatches({...c,knownIssue:'source-error'},e),false);
 a.equal(C.candidateEvidenceMatches(c,{pageLicenseSignal:true}),false);
});
test('real adapter fixture uses robots checked bounded catalog and chapters, no PDF or approval',async()=>{
 const urls=[];const transport=async(u,o)=>{urls.push(u.href);a.equal(u.hostname,cfg.host);a.ok(o.maxBytes<=1024*1024);const html=u.pathname===rate.path?reaction+rights:u.pathname===law.path?initial+rights:index;
 return u.pathname==='/robots.txt'?{status:404,headers:{},bytes:Buffer.alloc(0)}:{status:200,headers:{'content-type':'text/html'},bytes:Buffer.from(html)};
 };
 const r=await C.run({source:'bccampus',transport});a.equal(r.catalogVerified,true);a.equal(r.individualCandidate,true);a.equal(r.calls,6);a.equal(r.coverage.length,2);a.equal(r.stage3Approval,false);a.equal(r.rightsVerified,false);a.ok(urls.every(u=>!u.endsWith('.pdf')));
});
test('robots restriction stays a blocker, never bypassed',async()=>{
 const r=await C.run({source:'bccampus',transport:async()=>({status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from('User-agent: *\nDisallow: /')})});
 a.equal(r.blocker,'robots-denied');a.equal(r.calls,1);a.equal(r.stage3Approval,false);
});
