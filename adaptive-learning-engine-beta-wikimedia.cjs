'use strict';
// Limited, public, keyless Wikimedia Action API diagnostic. Discovery only.
// No user identifiers, untrusted free text, AI inference, database or raw
// reference publishing. Content-license/attribution and human review are separate.
const {createHash}=require('node:crypto');
const T=require('./adaptive-learning-engine-beta-fetch.cjs');
const F=require('./adaptive-learning-engine-beta-example-evidence.cjs');
const CASES=Object.freeze({
  'gravity-zh':Object.freeze({host:'zh.wikibooks.org',query:'萬有引力',concept:/萬有引力|万有引力|克[卜普]勒|開普勒|开普勒/u,example:/例[題题]|示例|範例|[習习][題题]|[練练][習习]/u}),
  'kinetics-en':Object.freeze({host:'en.wikibooks.org',query:'"rate equations" kinetics',concept:/rate equations?|reaction orders?|rate laws?|kinetics/iu,example:/\bexamples?\b|\bexercises?\b|\bquestions?\b|\bproblems?\b/iu}),
  'kinetics-zh':Object.freeze({host:'zh.wikibooks.org',query:'化學 反應速率',concept:/反[應应]速率|速率方程|反[應应][級级][數数]/u,example:/例[題题]|示例|範例|[習习][題题]|[練练][習习]/u}),
  'plane-dot-zh':Object.freeze({host:'zh.wikibooks.org',query:'向量 數量積',concept:/向量|內積|内积|数量积|數量積/u,example:/例[題题]|示例|範例|习题|習題|练习|練習/u}),
  'plane-dot-en':Object.freeze({host:'en.wikibooks.org',query:'"dot product" vectors',concept:/dot product|scalar product/iu,example:/\bexamples?\b|\bexercises?\b|\bproblems?\b/iu}),
});
function getCase(key){if(!Object.hasOwn(CASES,key))T.fail('unknown-public-concept',400);return CASES[key];}
function safeText(s,n=200){return typeof s==='string'&&!/[\u0000-\u001f\u007f<>]/u.test(s)&&s.length<=n&&s.trim()?s.trim():'';}
function positiveId(id){return Number.isSafeInteger(id)&&id>0;}
function sectionId(s){return typeof s==='string'&&/^[1-9]\d{0,3}$/.test(s);}
function createProvider({transport=T.requestBytes,timeoutMs=10000,maxCalls=8,pause=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now}={}){
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000||!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>8)T.fail('invalid-diagnostic-limits',400);
  let calls=0,active=false,stopped=false,lastAt=null;
  const discovered=new Map(),sections=new Map(),inspected=new Map();
  async function api(c,params){
    if(stopped||calls>=maxCalls||active)T.fail('diagnostic-budget-exhausted',429);
    active=true;
    try{
      if(lastAt!==null)await pause(Math.max(0,1100-(now()-lastAt)));
      lastAt=now();calls++;
      const u=new URL('https://'+c.host+'/w/api.php');
      for(const [k,v] of Object.entries({...params,format:'json',formatversion:'2',maxlag:'5'}))u.searchParams.set(k,String(v));
      const signal=AbortSignal.timeout(timeoutMs);
      const res=await T.abortable(transport(T.safeURL(u.href,{query:true}),{signal,maxBytes:256*1024,headers:{Accept:'application/json'}}),signal);
      if(res.status!==200){stopped=true;T.statusError(res.status);}
      if(!/^application\/json(?:;|$)/i.test(String(res.headers['content-type']||'')))T.fail('provider-invalid-response');
      if(/\b(?:noarchive|noai|none)\b/i.test(String(res.headers['x-robots-tag']||'')))T.fail('source-use-restricted',403);
      let data;try{data=JSON.parse(res.bytes.toString('utf8'));}catch{T.fail('provider-invalid-response');}
      if(data?.error||data?.errors){stopped=true;T.fail(data?.error?.code==='maxlag'?'provider-cooldown':'provider-api-error',503);}
      if(!data||typeof data!=='object'||Array.isArray(data))T.fail('provider-invalid-response');
      return data;
    }catch(e){stopped=true;throw e;}finally{active=false;}
  }
  return Object.freeze({
    async search(key){
      const c=getCase(key),d=await api(c,{action:'query',list:'search',srsearch:c.query,srnamespace:0,srlimit:5,srprop:''});
      if(!Array.isArray(d?.query?.search)||d.query.search.length>5)T.fail('provider-invalid-response');
      const seen=new Set(),hits=[];
      for(const row of d.query.search){
        if(row?.ns!==0||!positiveId(row.pageid)||seen.has(row.pageid)||!safeText(row.title))continue;
        seen.add(row.pageid);
        const hit=Object.freeze({pageId:row.pageid,title:safeText(row.title),url:'https://'+c.host+'/?curid='+row.pageid,discoveryStatus:'candidate',humanProvenanceStatus:'unverified',rightsStatus:'unknown'});
        discovered.set(key+':'+row.pageid,hit);hits.push(hit);
      }
      return {provider:'wikimedia-action-v1',key,hits};
    },
    async listSections(key,pageId){
      const c=getCase(key);
      if(!discovered.has(key+':'+pageId))T.fail('undiscovered-page',403);
      const d=await api(c,{action:'parse',pageid:pageId,prop:'sections|revid'});
      const p=d?.parse;
      if(p?.pageid!==pageId||!positiveId(p.revid)||!Array.isArray(p.sections)||p.sections.length>250)T.fail('provider-invalid-response');
      const out=[];
      for(const row of p.sections){
        const heading=safeText(row.line);
        if(!sectionId(row.index)||!heading)continue;
        const s=Object.freeze({pageId,revisionId:p.revid,section:row.index,heading,exampleHeading:c.example.test(heading),conceptHeading:c.concept.test(heading)});
        sections.set(key+':'+pageId+':'+row.index,s);out.push(s);
      }
      return out;
    },
    async inspectSection(key,pageId,section){
      const c=getCase(key),s=sections.get(key+':'+pageId+':'+section);
      if(!s)T.fail('undiscovered-section',403);
      const d=await api(c,{action:'parse',oldid:s.revisionId,section:s.section,prop:'wikitext|revid'});
      const p=d?.parse,w=typeof p?.wikitext==='string'?p.wikitext:p?.wikitext?.['*'];
      if(p?.pageid!==pageId||p?.revid!==s.revisionId||typeof w!=='string'||!w.trim()||w.length>100000)T.fail('provider-invalid-response');
      // A lexical signal is not proof that a complete, human-authored,
      // in-scope example exists. Never return or persist raw wikitext.
      const sectionHash=createHash('sha256').update(w).digest('hex');
      const candidates=F.extractCandidates(key,w,s.heading).map(q=>Object.freeze({...q,key,host:c.host,pageId,revisionId:s.revisionId,section:s.section,sectionHash,sourceURL:'https://'+c.host+'/?oldid='+s.revisionId}));
      inspected.set(key+':'+pageId+':'+section,s.revisionId);
      return Object.freeze({pageId,revisionId:s.revisionId,section:s.section,heading:s.heading,candidates,
        url:'https://'+c.host+'/?oldid='+s.revisionId,
        sectionHash,
        bytes:Buffer.byteLength(w),conceptSignal:c.concept.test(w)||s.conceptHeading,exampleSignal:c.example.test(w)||s.exampleHeading,
        humanProvenanceStatus:'unverified',rightsStatus:'unknown',scopeStatus:'unverified',stage3Approval:false});
    },
    async rightsMetadata(key,pageId,section){
      const c=getCase(key),s=sections.get(key+':'+pageId+':'+section);
      if(!s||inspected.get(key+':'+pageId+':'+section)!==s.revisionId)T.fail('uninspected-section',403);
      const d=await api(c,{action:'query',prop:'revisions',revids:s.revisionId,rvprop:'ids|timestamp',meta:'siteinfo',siprop:'rightsinfo'});
      const p=d?.query?.pages?.find(x=>x.pageid===pageId),r=p?.revisions?.find(x=>x.revid===s.revisionId);
      if(!r||typeof r.timestamp!=='string'||!Number.isFinite(Date.parse(r.timestamp)))T.fail('provider-invalid-response');
      const license=d?.query?.rightsinfo||{};
      const claim=typeof license.url==='string'&&/^(?:https?:)?\/\/creativecommons\.org\/licenses\/by-sa\/(?:3\.0|4\.0)(?:\/(?:deed\.[a-zA-Z-]{1,20}|legalcode))?\/?$/.test(license.url)?license.url:null;
      const url=claim&&/\/4\.0(?:\/|$)/.test(claim)?'https://creativecommons.org/licenses/by-sa/4.0/':null;
      return Object.freeze({pageId,revisionId:s.revisionId,revisionTimestamp:r.timestamp,siteLicenseURL:url,siteLicenseSignal:Boolean(url),siteLicenseReportedURL:claim,siteLicenseLabel:safeText(license.text,160)||null,historyURL:'https://'+c.host+'/w/index.php?curid='+pageId+'&action=history',rightsStatus:'unknown',humanProvenanceStatus:'unverified',stage3Approval:false});
    },
    usage:()=>({calls,maxCalls,stopped})
  });
}
module.exports={createProvider};
