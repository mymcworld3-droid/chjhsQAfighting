'use strict';
if(process.argv.slice(2).join(' ')!=='--live'||process.env.ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH!=='1'){console.error('Explicit opt-in required');process.exit(2);}
const {createProvider}=require('../adaptive-learning-engine-beta-wikimedia.cjs');
const p=createProvider();
const report={kind:'real-network-probe',provider:'wikimedia-action-v1',searchVerified:false,sectionRetrieved:false,exampleCandidateSignal:false,stage3Approval:false,rightsVerified:false,sourceHumanVerified:false,scopeVerified:false,results:[]};
const safe=e=>typeof e?.code==='string'&&/^[a-z][a-z0-9-]{1,60}$/.test(e.code)?e.code:'live-probe-failed';
(async()=>{
  try{
    for(const key of ['plane-dot-zh','plane-dot-en']){
      const t=Date.now(),r=await p.search(key);report.searchVerified=true;
      const rec={key,hits:r.hits,searchMs:Date.now()-t,sections:[]};report.results.push(rec);
      // At most two result pages per query, one section per page, never fetch
      // full books/exams. Stop when an example signal is found for this locale.
      for(const h of r.hits.slice(0,2)){
        if(p.usage().calls>=p.usage().maxCalls-1)break;
        const rows=await p.listSections(key,h.pageId);
        const pick=rows.find(s=>s.exampleHeading&&s.conceptHeading)||rows.find(s=>s.conceptHeading)||rows.find(s=>s.exampleHeading);
        if(!pick)continue;
        const s=await p.inspectSection(key,h.pageId,pick.section);rec.sections.push(s);report.sectionRetrieved=true;
        if(s.exampleSignal&&s.conceptSignal){report.exampleCandidateSignal=true;break;}
      }
      if(p.usage().calls>=p.usage().maxCalls-2)break;
    }
    if(!report.exampleCandidateSignal)report.blocker='no-example-section-signal';
  }catch(e){report.blocker=safe(e);}
  report.usage=p.usage();console.log(JSON.stringify(report,null,2));
  // Even a green transport probe is not stage 3B approval.
  if(!report.searchVerified||!report.sectionRetrieved||!report.exampleCandidateSignal||report.blocker)process.exitCode=2;
})().catch(()=>{console.error('Diagnostic unavailable');process.exitCode=2;});
