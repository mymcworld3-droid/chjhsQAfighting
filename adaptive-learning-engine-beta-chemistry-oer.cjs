'use strict';
// Source-specific open textbook catalog discovery, bounded HTML only.
// Diagnostic metadata only; neither a general HTML parser nor approval.
const {createHash}=require('node:crypto');
const T=require('./adaptive-learning-engine-beta-fetch.cjs');
const hash=v=>createHash('sha256').update(v).digest('hex');
const SOURCES=Object.freeze({
  bccampus:Object.freeze({host:'opentextbc.ca',index:'https://opentextbc.ca/introductorychemistry/',author:'Jessie A. Key',license:'CC-BY-4.0',licenseURL:'https://creativecommons.org/licenses/by/4.0/',targets:Object.freeze([
    Object.freeze({path:'/introductorychemistry/chapter/reaction-rates/',title:'Reaction Rates',items:Object.freeze([{number:'17.1',kind:'stoichiometric-rate'}])}),
    Object.freeze({path:'/introductorychemistry/chapter/rate-laws/',title:'Rate Laws',items:Object.freeze([{number:'17.3',kind:'initial-rate-order'}])})
  ])}),
  chem1:Object.freeze({host:'www.chem1.com',index:'https://www.chem1.com/acad/webtext/dynamics/index.html',author:'Stephen Lower',license:'CC-BY-SA-3.0',licenseURL:'https://creativecommons.org/licenses/by-sa/3.0/',targets:Object.freeze([
    Object.freeze({path:'/acad/webtext/dynamics/dynamics-1.html',title:'Rates of reactions and rate laws',items:Object.freeze([{number:'1',kind:'stoichiometric-rate'},{number:'4',kind:'initial-rate-order',knownIssue:'source-solution-comparison-inconsistent'}])})
  ])})
});
const ADVANCED=/\b(?:integrated rate|differential equations?|calculus|Arrhenius|Michaelis|enzyme|activation energy|half.life|logarithm|pH|buffer|tangent|mechanism|derive)\b/i;
const EXTERNAL=/\[image\]|(?:figure|diagram|graph|table)\s+(?:above|below|shown|[0-9])|https?:\/\//i;
function decode(s){
  const entities={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",times:'×',minus:'−',ndash:'−',mdash:'—',rarr:'→',middot:'·',frac14:'¼',frac12:'½',lsquo:"'",rsquo:"'"};
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,12});/gi,(m,k)=>{
    if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'�';}
    return Object.hasOwn(entities,k.toLowerCase())?entities[k.toLowerCase()]:m;
  });
}
function inert(html){
  if(typeof html!=='string'||html.length>1024*1024||/\u0000/.test(html))T.fail('invalid-html');
  return html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
}
function attribute(tag,name){
  const r=new RegExp('\\b'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i').exec(tag);
  return r?decode(r[1]??r[2]??r[3]):'';
}
function textLines(html){
  return decode(inert(html)
    .replace(/<img\b[^>]*>/gi,' [image] ')
    .replace(/<sup\b[^>]*>/gi,'^').replace(/<\/sup\s*>/gi,'')
    .replace(/<\/(?:td|th)\s*>/gi,' | ')
    .replace(/<\/(?:tr|li|p|h[1-6]|div|section|article|caption)\s*>|<br\b[^>]*>/gi,'\n')
    .replace(/<[^>]*>/g,''))
    .split(/\r?\n/).map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
}
function discover(source,html){
  const cfg=SOURCES[source];if(!cfg)T.fail('unknown-chemistry-source',400);
  const clean=inert(html),seen=new Set(),out=[];
  for(const m of clean.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){
    let u;try{u=T.safeURL(new URL(attribute(m[1],'href'),cfg.index).href);}catch{continue;}
    if(u.hostname!==cfg.host||seen.has(u.pathname))continue;
    const label=textLines(m[2]).join(' ').toLowerCase();
    const target=cfg.targets.find(x=>x.path===u.pathname&&label.includes(x.title.toLowerCase()));
    if(!target)continue;seen.add(u.pathname);out.push({url:u.href,target});
  }
  return out;
}
function licenseSignal(source,html){
  const cfg=SOURCES[source];if(!cfg)return false;
  const clean=inert(html),text=textLines(clean).join(' ');
  // Author and exact page-level license link + textual license statement.
  // No inference from a book cover, arbitrary link, or generic CC icon.
  const expected=source==='bccampus'?/Copyright\s*©?\s*2014\s+by\s+Jessie A\. Key\s+is licensed under a\s+Creative Commons Attribution 4\.0 International License/i:/This work is licensed under a\s+Creative Commons Attribution[- ]Share\s*Alike 3\.0 License/i;
  const link=[...clean.matchAll(/<a\b([^>]*)>/gi)].some(m=>{
    const href=attribute(m[1],'href').replace(/^http:/,'https:').replace(/\/$/,'');
    return href===cfg.licenseURL.replace(/\/$/,'');
  });
  return text.includes(cfg.author)&&expected.test(text)&&link;
}
function blocks(source,target,html){
  const lines=textLines(html),out=[];
  for(const item of target.items){
    const marker=new RegExp('^(?:Problem\\s+)?Example\\s+'+item.number.replace('.','\\.')+'\\s*[:.]?\\s*$','i');
    const i=lines.findIndex(x=>marker.test(x));if(i<0)continue;
    const solution=lines.findIndex((x,j)=>j>i&&j<=i+40&&/^Solution\b\s*[:]?/i.test(x));
    if(solution<0)continue;
    const stemLines=lines.slice(i+1,solution),stem=stemLines.join('\n');
    const stop=lines.findIndex((x,j)=>j>solution&&(/^(?:Problem\s+)?Example\s+\d|^Key Takeaways$|^Instantaneous Rate$|^License$|^What you should be able to do|^Reaction order$|^Observing rate|^For information about|^©/i.test(x)));
    const solutionLines=lines.slice(solution,stop>solution?Math.min(stop,solution+40):solution+40);
    const answer=solutionLines.join('\n');
    if(stem.length<30||stem.length>6000||answer.length<20||answer.length>12000||ADVANCED.test(stem)||EXTERNAL.test(stem))continue;
    if(!/\b(?:what|find|determine|calculate)\b/i.test(stem))continue;
    let tableRows=0;
    if(item.kind==='stoichiometric-rate'){
      if(!/\brate of (?:formation|consumption|disappearance)\b/i.test(stem)||!/\d/.test(stem)||!/[→=]/.test(stem))continue;
    }else{
      if(!/\binitial[- ]rate/i.test(stem)||!/\b(?:order|rate law)\b/i.test(stem)||!/\b(?:concentration|pressures?)\b/i.test(stem))continue;
      tableRows=stemLines.filter(x=>x.split('|').filter(v=>/\d/.test(v)).length>=3).length;
      if(tableRows<3)continue;
    }
    out.push(Object.freeze({locator:'example:'+item.number,kind:item.kind,questionHash:hash(stem),answerBlockHash:hash(answer),tableRows,
      hasAnswerBlock:true,knownIssue:item.knownIssue||null,scopeStatus:'candidate-unverified',rightsStatus:'unknown',humanProvenanceStatus:'unverified',approved:false}));
  }
  return out;
}
function candidateEvidenceMatches(candidate,evidence){
  // Trusted human registry records only. Structural validation does NOT authenticate the reviewer.
  if(!candidate||!evidence||candidate.knownIssue!==null||candidate.pageLicenseSignal!==true)return false;
  const cfg=SOURCES[candidate.source];if(!cfg||!cfg.targets.some(t=>'https://'+cfg.host+t.path===candidate.sourceURL&&t.items.some(i=>'example:'+i.number===candidate.locator&&i.kind===candidate.kind&&!i.knownIssue)))return false;
  if(candidate.author!==cfg.author||candidate.license!==cfg.license||candidate.licenseURL!==cfg.licenseURL)return false;
  if(!['documentHash','questionHash','answerBlockHash'].every(k=>typeof candidate[k]==='string'&&/^[a-f0-9]{64}$/.test(candidate[k])))return false;
  if(!['source','sourceURL','author','license','licenseURL','locator','kind','documentHash','questionHash','answerBlockHash'].every(k=>candidate[k]===evidence[k]))return false;
  if(evidence.status!=='approved'||evidence.method!=='human-original-source-comparison'||evidence.authorship!=='human-original'||evidence.curriculumCode!=='CJe-Va-1'||evidence.scopeVerified!==true||evidence.originalTextMatched!==true||evidence.answerVerified!==true||evidence.rightsVerified!==true||evidence.thirdPartyChecked!==true||evidence.attributionReady!==true||evidence.allowAnalysis!==true||evidence.allowGeneration!==true||evidence.allowSharedReuse!==true||evidence.revoked!==false)return false;
  if(cfg.license==='CC-BY-SA-3.0'&&evidence.shareAlikePlanVerified!==true)return false;
  return ['reviewer','reviewEvidence','rightsEvidence','attribution'].every(k=>typeof evidence[k]==='string'&&evidence[k].trim().length>0&&evidence[k].length<=2000)&&typeof evidence.reviewedAt==='string'&&Number.isFinite(Date.parse(evidence.reviewedAt));
}
async function run({source,transport=T.requestBytes,now=Date.now}={}){
  const cfg=SOURCES[source];if(!cfg)T.fail('unknown-chemistry-source',400);
  const report={source,kind:'real-catalog-example-probe',catalogVerified:false,individualCandidate:false,stage3Approval:false,rightsVerified:false,scopeVerified:false,sourceHumanVerified:false,calls:0,documents:[],candidates:[],coverage:[]};
  const start=now();
  // Every HTTP request (including robots and redirect hops) counted; fixed source only.
  const f=T.createFetchProvider({allowedHosts:[cfg.host],maxBytes:1024*1024,transport:(u,o)=>{
    if(report.calls>=8)T.fail('diagnostic-budget-exhausted',429);
    report.calls++;return transport(u,o);
  }});
  async function doc(url){
    const d=await f.fetchDocument(url);
    if(d.contentType!=='text/html'||d.canonicalURL!==url)T.fail('unexpected-document');
    return {...d,html:new TextDecoder('utf-8',{fatal:true}).decode(d.bytes)};
  }
  try{
    const index=await doc(cfg.index),hits=discover(source,index.html);
    report.catalogVerified=hits.length>0;report.indexHash=index.contentHash;report.discovered=hits.map(h=>h.url);
    if(!hits.length)T.fail('no-catalog-match');
    for(const h of hits){
      const d=await doc(h.url),claim=licenseSignal(source,d.html);
      report.documents.push({url:h.url,documentHash:d.contentHash,byteLength:d.byteLength,pageLicenseSignal:claim,author:cfg.author,license:cfg.license,licenseURL:cfg.licenseURL});
      for(const b of blocks(source,h.target,d.html))report.candidates.push({...b,source,sourceURL:h.url,documentHash:d.contentHash,author:cfg.author,license:cfg.license,licenseURL:cfg.licenseURL,pageLicenseSignal:claim});
    }
    report.coverage=[...new Set(report.candidates.filter(c=>c.pageLicenseSignal&&!c.knownIssue).map(c=>c.kind))];
    report.individualCandidate=report.coverage.length>0;
    if(!report.individualCandidate)report.blocker='no-licensed-page-candidate';
    else if(source==='bccampus'&&report.coverage.length!==2)report.blocker='incomplete-chemistry-coverage';
  }catch(e){report.blocker=typeof e?.code==='string'&&/^[a-z][a-z0-9-]{1,60}$/.test(e.code)?e.code:'live-probe-failed';}
  report.totalMs=now()-start;return report;
}
module.exports={SOURCES,discover,licenseSignal,blocks,candidateEvidenceMatches,run};
