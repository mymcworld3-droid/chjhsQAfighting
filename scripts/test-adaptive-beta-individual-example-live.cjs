'use strict';
if(process.argv[2]!=='--live'||process.env.ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH!=='1'||process.argv.length!==4){console.error('Explicit opt-in and a fixed concept required');process.exit(2);}
const {createProvider}=require('../adaptive-learning-engine-beta-wikimedia.cjs');
const key=process.argv[3],allowed=['plane-dot-zh','gravity-zh','kinetics-en','kinetics-zh'];
if(!allowed.includes(key)){console.error('Unknown diagnostic case');process.exit(2);}
const p=createProvider();const t=Date.now();
const report={kind:'real-single-example-probe',key,searchVerified:false,sectionRetrieved:false,individualCandidate:false,siteLicenseSignal:false,rightsVerified:false,sourceHumanVerified:false,scopeVerified:false,stage3Approval:false,sections:[]};
const safe=e=>typeof e?.code==='string'&&/^[a-z][a-z0-9-]{1,60}$/.test(e.code)?e.code:'live-probe-failed';
(async()=>{
 try{
  const r=await p.search(key);report.searchVerified=true;report.searchMs=Date.now()-t;report.hits=r.hits;
  // Skip broad tables of contents/print editions before bounded inspection.
  const relevant=r.hits.filter(h=>!/(?:print(?:able)? version|\/目录$|\/目錄$|\/内容$|\/內容$)/iu.test(h.title));
  for(const h of relevant.slice(0,2)){
   if(p.usage().calls>=6)break;
   const rows=await p.listSections(key,h.pageId);
   const picks=[...rows.filter(s=>s.exampleHeading&&s.conceptHeading),...rows.filter(s=>s.exampleHeading&&!s.conceptHeading),...rows.filter(s=>s.conceptHeading&&!s.exampleHeading)].slice(0,key==='plane-dot-zh'?3:2);
   for(const row of picks){
    if(p.usage().calls>=7)break;
    const s=await p.inspectSection(key,h.pageId,row.section);
    report.sectionRetrieved=true;report.sections.push(s);
    if(s.candidates.length){
     report.individualCandidate=true;
     const rights=await p.rightsMetadata(key,h.pageId,row.section);
     report.siteLicenseSignal=rights.siteLicenseSignal;report.rightsMetadata=rights;break;
    }
   }
   if(report.individualCandidate)break;
  }
  if(!report.individualCandidate)report.blocker='no-individual-candidate';
  else if(!report.siteLicenseSignal)report.blocker='site-license-not-confirmed';
 }catch(e){report.blocker=safe(e);}
 report.usage=p.usage();report.totalMs=Date.now()-t;console.log(JSON.stringify(report,null,2));
 if(report.blocker||!report.searchVerified||!report.individualCandidate||!report.siteLicenseSignal)process.exitCode=2;
})().catch(()=>{console.error('Diagnostic unavailable');process.exitCode=2;});
