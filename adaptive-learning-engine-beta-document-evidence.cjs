'use strict';
// Stage 10 internal evidence only. No browser endpoint, raw source cache,
// automatic human approval, model prompt, or question-bank write.
const {createHash}=require('node:crypto');
const T=require('./adaptive-learning-engine-beta-fetch.cjs');
const S=require('./adaptive-learning-engine-beta-reference-search.cjs');
const {quota}=require('./adaptive-learning-engine-beta-search.cjs');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const P=require('./adaptive-learning-engine-beta-supply-policy.cjs');
const hash=v=>createHash('sha256').update(v).digest('hex');
const digest=v=>hash(JSON.stringify(v));
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const label=(v,n=300)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/u.test(v);
const permitted=p=>p?.education===true&&p?.grounding===true&&p?.referenceDiscovery===true&&p?.referenceExtraction===true;
const safe=v=>{try{return T.safeURL(v).href===v&&!/\.pdf$/iu.test(new URL(v).pathname)&&!/%/.test(new URL(v).pathname);}catch{return false;}};
const limit=256*1024;
const flags=['question','answer','author','license','support'];
function sourceValid(r,url){
 return Boolean(r&&safe(url)&&r.url===url&&C.isId(r.sourceId)&&Number.isSafeInteger(r.revision)&&r.revision>0&&r.revoked===false&&r.independentSource===true&&r.fetchPermission===true&&r.allowTemporaryExtraction===true&&label(r.fetchRightsEvidence,1000)&&['individual-example','example-excerpt'].includes(r.pageKind)&&r.noFullExam===true);
}
function range(b,r){
 if(!Array.isArray(r)||r.length!==2||!r.every(Number.isSafeInteger)||r[0]<0||r[1]<=r[0]||r[1]>b.length||r[1]-r[0]>16000)return null;
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(r[0],r[1]));}catch{return null;}
 // Literal text only. Never render HTML, execute scripts or follow images.
 // Unsupported rich formatting is sent for a different reviewed extractor.
 if(!text.trim()||/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)||/&(?:#\w+|\w+);/u.test(text))return null;
 return {hash:hash(b.subarray(r[0],r[1])),text:text.trim()};
}
// A simple text-only single-example excerpt can be located without an
// inventory of question text. Multiple labelled items are ambiguous.
function plainLocator(bytes){
 let str;try{str=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return null;}
 const re=/^(Question|Example|題目|例題|Answer|Solution|答案|解答|Author|Institution|作者|命題機構|License|授權|Data|資料)\s*[:：]\s*/gmiu;
 const matches=[...str.matchAll(re)],out={};
 const kind=x=>/^(question|example|題目|例題)$/iu.test(x)?'question':/^(answer|solution|答案|解答)$/iu.test(x)?'answer':/^(author|institution|作者|命題機構)$/iu.test(x)?'author':/^(license|授權)$/iu.test(x)?'license':'support';
 for(let i=0;i<matches.length;i++){
  const m=matches[i],k=kind(m[1]);if(out[k])return null;
  const start=m.index+m[0].length,end=matches[i+1]?.index??str.length;
  out[k]=[Buffer.byteLength(str.slice(0,start)),Buffer.byteLength(str.slice(0,end))];
 }
 return out.question?out:null;
}
function extract(document,record,target){
 if(!sourceValid(record,record?.url)||!document||document.canonicalURL!==record.url||document.requestedURL!==record.url||!Array.isArray(document.redirects)||document.redirects.length!==0||!Buffer.isBuffer(document.bytes)||document.bytes.length<1||document.bytes.length>limit||document.byteLength!==document.bytes.length||!hex(document.contentHash)||hash(document.bytes)!==document.contentHash||!['text/plain','text/html'].includes(document.contentType))return null;
 let full;try{full=new TextDecoder('utf-8',{fatal:true}).decode(document.bytes);}catch{return null;}
 if(/(?:noai|noarchive|noindex|not for (?:ai|reuse)|禁止(?:擷取|轉載|转载|人工智慧|AI))/iu.test(full))return null;
 // The server registry may supply exact byte locators for a known excerpt
 // HTML page; raw model outputs and client offsets are never accepted.
 const locator=record.locator??(document.contentType==='text/plain'?plainLocator(document.bytes):null);
 if(!locator||typeof locator!=='object'||Array.isArray(locator)||Object.keys(locator).some(k=>!flags.includes(k))||!locator.question)return null;
 const parts={},intervals=[];
 for(const k of flags){
  if(locator[k]==null)continue;
  const p=range(document.bytes,locator[k]);if(!p)return null;
  if(intervals.some(r=>r[0]<locator[k][1]&&locator[k][0]<r[1]))return null;
  intervals.push(locator[k]);parts[k]=p;
 }
 if(parts.question.text.length<8||parts.question.text.length>8000)return null;
 const needsSupport=/如[圖图]|下[圖图表]|上[圖图表]|附[圖图]|見[圖图表]|[圖图表]\s*\d|(?:figure|diagram|graph|table)\s+(?:above|below|shown|\d)/iu.test(parts.question.text);
 const richMaterial=record.requiresRichMaterial===true;
 const supportMissing=richMaterial||(needsSupport&&!parts.support);
 const ranges=Object.fromEntries(flags.filter(k=>parts[k]).map(k=>[k,[...locator[k]]]));
 const hashes=Object.fromEntries(flags.filter(k=>parts[k]).map(k=>[k,parts[k].hash]));
 const binding={sourceId:record.sourceId,sourceRevision:record.revision,sourceURL:record.url,contentHash:document.contentHash,locator:ranges,hashes,bookId:target.book.bookId,conceptId:target.node.id,graphHash:target.graphHash,assessmentMode:target.mode};
 const fingerprint=digest(binding);
 return {binding,fingerprint,answerPresent:!!parts.answer,authorPresent:!!parts.author,licensePresent:!!parts.license,supportMissing,
  // Do not return original text to the client or pass it to AI.
  authorSignal:parts.author?.text??null,licenseSignal:parts.license?.text??null};
}
function reviewMatches(x,r){
 if(!x||!r||!x.answerPresent||!x.authorPresent||x.supportMissing||r.fingerprint!==x.fingerprint||r.status!=='approved'||r.method!=='human-original-source-comparison'||r.authorship!=='human-original'||r.revoked!==false)return false;
 if(!['originalTextMatched','questionComplete','answerVerified','scopeVerified','rightsVerified','thirdPartyChecked','attributionReady','allowAnalysis','allowGeneration','allowSharedReuse'].every(k=>r[k]===true))return false;
 if(!['CC-BY-4.0','CC-BY-SA-4.0','CC-BY-SA-3.0','CC0-1.0','explicit-permission','public-domain'].includes(r.license))return false;
 if(r.license.startsWith('CC-BY-SA')&&r.shareAlikePlanVerified!==true)return false;
 if(r.license!=='explicit-permission'&&r.license!=='public-domain'&&!x.licensePresent)return false;
 if(!['reviewer','reviewEvidence','rightsEvidenceId','answerEvidence','scopeEvidence','attribution','authorOrInstitution'].every(k=>label(r[k],2000))||r.authorOrInstitution!==x.authorSignal)return false;
 if(typeof r.reviewedAt!=='string'||!Number.isFinite(Date.parse(r.reviewedAt)))return false;
 return P.referenceEligible({origin:'independently-licensed-example',rightsStatus:'verified',allowAnalysis:r.allowAnalysis,allowGeneration:r.allowGeneration,allowSharedReuse:r.allowSharedReuse,revoked:r.revoked,rightsEvidenceId:r.rightsEvidenceId});
}
function metadata(x,review){
 const approved=reviewMatches(x,review);
 return {binding:x.binding,fingerprint:x.fingerprint,extractionQuality:approved?'complete':'partial',humanProvenanceStatus:approved?'verified':'unverified',
  authorOrInstitution:approved?review.authorOrInstitution:null,answerEvidenceStatus:approved?'verified':x.answerPresent?'present-unverified':'unknown',
  scopeStatus:approved?'verified':'unverified',rightsStatus:approved?'verified':'unknown',license:approved?review.license:'unknown',
  supportMissing:x.supportMissing,answerPresent:x.answerPresent,authorPresent:x.authorPresent,licensePresent:x.licensePresent,
  eligibleForAnalysis:approved,usableForGeneration:false,cacheEligible:false};
}
const sharedBudget=quota({maxConcurrent:3,fetchDaily:120,ownerFetchDaily:12,fetchPerMinute:20});
function createExampleEvidenceService({authorize=()=>false,lookupSource=async()=>null,lookupReview=async()=>null,editor,teacherReader,router,searchBudget,fetchBudget=sharedBudget,transport=T.requestBytes,consumeApproved=null}={}){
 const deps={editor,teacherReader},search=S.createReferenceSearch({...deps,authorize,router,budget:searchBudget});
 return async(session,owner,request)=>{
  if(!permitted(await authorize()))T.fail('example-extraction-not-authorized',503);
  const target=await S.resolveTarget(session,owner,request,deps);
  const targetKey=t=>digest([t.book.bookId,t.node.id,t.graphHash,t.mode,t.revision]);
  const current=async()=>{if(!permitted(await authorize()))T.fail('example-extraction-not-authorized',503);if(targetKey(await S.resolveTarget(session,owner,request,deps))!==targetKey(target))T.fail('example-scope-changed',409);};
  const discovery=await search(session,owner,request);await current();
  return fetchBudget.run(owner,async spend=>{
   const results=[];let attempts=0,httpCalls=0;
   for(const hit of discovery.candidates){
    if(attempts>=2||httpCalls>=4)break;
    if(!safe(hit.url))continue;
    // Independent authorization record is never supplied by Gemini, player,
    // or search result. A missing registry entry is not implied permission.
    const row=await lookupSource(hit.url);if(!sourceValid(row,hit.url))continue;
    const record=structuredClone(row),recordHash=digest(record);attempts++;
    const fresh=async()=>{const latest=await lookupSource(record.url);return sourceValid(latest,record.url)&&digest(latest)===recordHash;};
    await current();if(!await fresh())continue;
    const fetcher=T.createFetchProvider({allowedHosts:[new URL(record.url).hostname],maxBytes:limit,timeoutMs:10000,transport:async(u,o)=>{
     if(u.href!==record.url&&u.href!==new URL('/robots.txt',record.url).href)T.fail('example-redirect-not-authorized',403);
     if(httpCalls>=4)T.fail('example-fetch-budget',429);
     await current();if(!await fresh())T.fail('example-source-withdrawn',403);
     spend('fetch');httpCalls++;
     return transport(u,{...o,acceptedContentTypes:u.pathname==='/robots.txt'?['text/plain']:['text/plain','text/html'],headers:{Accept:u.pathname==='/robots.txt'?'text/plain':'text/plain,text/html'}});
    }});
    let document;try{document=await fetcher.fetchDocument(record.url);}catch(e){if([409,429,503].includes(e?.status))throw e;continue;}
    await current();if(!await fresh())continue;
    const x=extract(document,record,target);if(!x)continue;
    const review=await lookupReview(x.fingerprint);
    await current();if(!await fresh())continue;
    // Re-read review after scope and source checks. Nothing is persisted.
    const latest=await lookupReview(x.fingerprint);
    const reviewed=review&&latest&&digest(review)===digest(latest)&&reviewMatches(x,latest)?digest(latest):null;
    results.push({x,recordHash,reviewed,document:consumeApproved&&reviewed?document:null});
   }
   await current();
   // A consumer is server-owned, never a player-provided argument. It may
   // inspect only the exact approved excerpt with additional AI transfer rights.
   async function live(item){
    await current();
    const b=item.x.binding,r=await lookupSource(b.sourceURL);
    if(!sourceValid(r,b.sourceURL)||digest(r)!==item.recordHash)return null;
    const v=item.reviewed?await lookupReview(item.x.fingerprint):null;
    if(item.reviewed&&(!v||digest(v)!==item.reviewed||!reviewMatches(item.x,v)))return null;
    const last=await lookupSource(b.sourceURL);
    if(!sourceValid(last,b.sourceURL)||digest(last)!==item.recordHash)return null;
    return {source:last,review:v};
   }
   const processed=[];
   for(const item of results){
    const state=await live(item);if(!state)continue;
    let analysis=null;
    if(consumeApproved&&item.document&&state.source.allowGeminiProcessing===true&&state.review?.allowGeminiProcessing===true&&state.review.publicContentPrivacyVerified===true){
     const excerpt={};
     for(const k of ['question','answer','support']){
      const loc=item.x.binding.locator[k];if(!loc)continue;
      const p=range(item.document.bytes,loc);
      if(!p||p.hash!==item.x.binding.hashes[k])T.fail('example-content-changed',409);
      excerpt[k]=p.text;
     }
     const assertFresh=async()=>{
      const v=await live(item);
      if(!v||v.source.allowGeminiProcessing!==true||v.review?.allowGeminiProcessing!==true||v.review.publicContentPrivacyVerified!==true)T.fail('example-source-withdrawn',409);
     };
     await assertFresh();
     analysis=await consumeApproved({excerpt,target,binding:item.x.binding,fingerprint:item.x.fingerprint,license:state.review.license,sourceType:state.review.officialSourceVerified===true?'official':'human-attributed',assertFresh});
     await assertFresh();
    }
    processed.push({item,analysis});
   }
   // Revalidate all earlier results again after any later model calls. No
   // persistent writes or promotion; future consumers must revalidate again.
   const final=[];
   for(const {item,analysis} of processed){
    const state=await live(item);if(!state)continue;
    const row=metadata(item.x,state.review);
    if(consumeApproved&&analysis!==null)row.analysis=analysis;
    final.push(row);
   }
   await current();
   return {status:final.length?'evidence-candidates':'insufficient',candidates:final,fetchAttempts:attempts,httpCalls,approvedReferences:[],usableForGeneration:false};
  });
 };
}
module.exports={sourceValid,plainLocator,extract,reviewMatches,metadata,createExampleEvidenceService};
