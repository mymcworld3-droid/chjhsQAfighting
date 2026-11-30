'use strict';
// Stage 12: independent, rights-cleared public pattern cache. Never cache
// Grounding results/derivatives, source text, private scope or model drafts.
const {createHash}=require('node:crypto');
const E=require('./adaptive-learning-engine-beta-document-evidence.cjs');
const A=require('./adaptive-learning-engine-beta-reference-patterns.cjs');
const S=require('./adaptive-learning-engine-beta-reference-search.cjs');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const VERSION=1,DAY=86400000;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=(code,status=409)=>{throw Object.assign(Error(code),{code,status});};
const authorized=p=>(p?.independentReferenceCache===true||p?.grounding===true)&&['education','referenceDiscovery','referenceExtraction','referenceAnalysis','referenceContentProcessing','referenceCache'].every(k=>p?.[k]===true);
// Normalized exact and number-only variation guard. No original text retained.
const canonicalStem=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
function stemFingerprints(s){
 const v=canonicalStem(s);
 return [hash(v),hash(v.replace(/\d+/g,'#'))];
}
const revisionOK=x=>Number.isSafeInteger(x)&&x>0;
const classificationKeys=['scopeFit','purpose','stemStructure','dataPresentation','reasoningSteps','distractorMisconceptions','difficulty'];
function publicTarget(t){
 const p={bookId:t?.book?.bookId,conceptId:t?.node?.id,graphHash:t?.graphHash,assessmentMode:t?.mode,descriptorHash:t?.node?.descriptorHash,tocEvidenceHash:t?.node?.tocEvidenceHash};
 if(!C.isId(p.bookId)||!C.isId(p.conceptId)||!hex(p.graphHash)||!hex(p.descriptorHash)||!hex(p.tocEvidenceHash)||typeof p.assessmentMode!=='string'||p.assessmentMode.length>150||!p.assessmentMode.trim()||!/^[\p{L}\p{N}（）()、・．－\- /ⅠⅡⅢⅣⅤ]+$/u.test(p.assessmentMode)||/\d{6,}/.test(p.assessmentMode))fail('invalid-public-cache-target',400);
 return Object.freeze(p);
}
function cacheKey(p,revision){return hash([VERSION,p.bookId,p.conceptId,p.graphHash,p.assessmentMode,p.descriptorHash,p.tocEvidenceHash,revision]);}
const fromPublic=p=>({book:{bookId:p.bookId},node:{id:p.conceptId},graphHash:p.graphHash,mode:p.assessmentMode});
const expiry=(r,now)=>Number.isSafeInteger(r?.cacheValidUntil)&&r.cacheValidUntil>now?r.cacheValidUntil:0;
const sourceOK=(s,now)=>E.sourceValid(s,s?.url)&&s.allowGeminiProcessing===true&&s.allowIndependentPatternCache===true&&expiry(s,now)>0;
const reviewOK=(r,now)=>r?.allowGeminiProcessing===true&&r.publicContentPrivacyVerified===true&&r.allowIndependentPatternCache===true&&expiry(r,now)>0;
function semanticOK(a,p,s,r,now){
 return a?.status==='approved'&&a.revoked===false&&a.method==='human-pattern-review'&&a.origin==='independently-licensed-example'&&a.groundingDerived===false&&a.semanticVerified===true&&a.scopeVerified===true&&a.privacyVerified===true&&a.allowSharedPatternCache===true&&a.sourceFingerprint===p.sourceFingerprint&&a.patternHash===hash(p)&&a.sourceSnapshotHash===hash(s)&&a.reviewSnapshotHash===hash(r)&&typeof a.reviewEvidenceId==='string'&&a.reviewEvidenceId.trim().length>0&&expiry(a,now)>0;
}
// Registry callbacks are trusted server construction only. The independent
// catalog must provide original document evidence, not a Grounding citation
// or its derived record. No player id, raw query, scope or history enters it.
function createPublicCache({authorize=()=>false,readRevision,loadApproved,lookupSource,lookupReview,lookupPatternReview,now=Date.now,positiveTTL=7*DAY,negativeTTL=15*60000,maxEntries=256,maxFlights=8}={}){
 if(![readRevision,loadApproved,lookupSource,lookupReview,lookupPatternReview,now].every(x=>typeof x==='function'))throw TypeError('trusted independent reference registry required');
 for(const [n,min,max] of [[positiveTTL,1,7*DAY],[negativeTTL,1,30*60000],[maxEntries,1,1024],[maxFlights,1,32]])if(!Number.isSafeInteger(n)||n<min||n>max)throw RangeError('invalid reference cache limits');
 const cache=new Map(),flights=new Map();let epoch=0;
 const counts={hits:0,misses:0,negativeHits:0,joined:0,invalidations:0,loads:0};
 const time=()=>{const n=now();if(!Number.isSafeInteger(n)||n<0)fail('invalid-cache-clock',503);return n;};
 async function permit(){if(!authorized(await authorize()))fail('reference-cache-not-authorized',503);}
 async function revision(p){const v=await readRevision(p);if(!revisionOK(v))fail('reference-cache-registry-unavailable',503);return v;}
 function sweep(){const n=time();for(const [k,e] of cache)if(e.until<=n)cache.delete(k);}
 function put(k,e){sweep();cache.delete(k);cache.set(k,e);while(cache.size>maxEntries)cache.delete(cache.keys().next().value);}
 async function revalidate(row){
  const p=row.pattern,s=await lookupSource(p.sourceId),r=await lookupReview(p.sourceFingerprint),a=await lookupPatternReview(p.sourceFingerprint),n=time();
  return sourceOK(s,n)&&s.sourceId===p.sourceId&&s.revision===p.sourceRevision&&reviewOK(r,n)&&r.fingerprint===p.sourceFingerprint&&semanticOK(a,p,s,r,n)&&hash(s)===row.sourceHash&&hash(r)===row.reviewHash&&hash(a)===row.semanticHash&&row.until>n;
 }
 async function current(e,p,v,start){
  await permit();if(e.until<=time()||start!==epoch||await revision(p)!==v)return false;
  for(const row of e.rows)if(!await revalidate(row))return false;
  await permit();return start===epoch&&e.until>time()&&await revision(p)===v&&start===epoch;
 }
 async function build(p,v,start){
  counts.loads++;const snapshot=await loadApproved(p,v);
  if(!snapshot||snapshot.revision!==v||!Array.isArray(snapshot.rows)||snapshot.rows.length>24||typeof snapshot.complete!=='boolean')fail('invalid-independent-cache-catalog',503);
  const rows=[],seen=new Set();
  for(const item of snapshot.rows){
   if(item?.origin!=='independently-licensed-example'||item.groundingDerived!==false||!C.isId(item.sourceId)||!item.document||!A.normalize(item.classification))continue;
   const s=await lookupSource(item.sourceId);
   if(!sourceOK(s,time())||s.sourceId!==item.sourceId)continue;
   const x=E.extract(item.document,s,fromPublic(p));if(!x||seen.has(x.fingerprint))continue;
   const r=await lookupReview(x.fingerprint);
   if(!reviewOK(r,time())||!E.reviewMatches(x,r))continue;
   const pattern=A.patternFor({...x,license:r.license,sourceType:r.officialSourceVerified===true?'official':'human-attributed'},item.classification);
   if(!pattern)continue;
   const a=await lookupPatternReview(x.fingerprint),n=time();
   if(!semanticOK(a,pattern,s,r,n))continue;
   const until=Math.min(n+positiveTTL,expiry(s,n),expiry(r,n),expiry(a,n));
   const generationAllowed=s.allowPatternGeneration===true&&r.allowGeneration===true&&a.allowPatternGeneration===true;
   const stemHashes=generationAllowed?stemFingerprints(new TextDecoder('utf-8',{fatal:true}).decode(item.document.bytes.subarray(...x.binding.locator.question))):null;
   const row={pattern,sourceHash:hash(s),reviewHash:hash(r),semanticHash:hash(a),until,generationAllowed,stemHashes};
   if(!await revalidate(row))continue;
   seen.add(x.fingerprint);rows.push(row);
  }
  // Only a successful, explicitly exhaustive empty independent catalog may
  // become a shared negative. Errors, rejected records, partial results,
  // individual scope restrictions and provider failures are never negative.
  const negative=snapshot.complete&&snapshot.rows.length===0;
  const n=time(),e={rows,negative,until:rows.length?Math.min(...rows.map(x=>x.until)):n+negativeTTL};
  if(!await current(e,p,v,start))fail('reference-cache-invalidated');
  if(rows.length||negative)put(cacheKey(p,v),e);
  return e;
 }
 async function read(p,assertCaller,generation=false){
  if(typeof assertCaller!=='function')throw TypeError('caller scope check required');
  await assertCaller();await permit();const start=epoch,v=await revision(p),k=cacheKey(p,v);
  sweep();let e=cache.get(k),status='cold';
  if(e){
   if(await current(e,p,v,start)){cache.delete(k);cache.set(k,e);status=e.negative?'negative-hit':'warm';counts[e.negative?'negativeHits':'hits']++;}
   else{cache.delete(k);e=null;}
  }
  if(!e){
   counts.misses++;
   let f=flights.get(k);
   if(f){counts.joined++;status='joined';}
   else{
    if(flights.size>=maxFlights)fail('reference-cache-capacity',429);
    f=build(p,v,start);flights.set(k,f);
    // Do not create an unhandled rejected finally-promise.
    const clean=()=>{if(flights.get(k)===f)flights.delete(k);};
    f.then(clean,clean);
   }
   e=await f;
  }
  // Every waiter checks their own authorization and current private revision;
  // the public single-flight never inherits a leader's scope or identity.
  await assertCaller();if(!await current(e,p,v,start)){cache.delete(k);fail('reference-cache-invalidated');}
  const ranked=A.rankPatterns(e.rows.filter(x=>!generation||x.generationAllowed).map(x=>x.pattern),p);
  if(generation){
   const chosen=ranked.patterns.map(pattern=>{
    const row=e.rows.find(x=>x.pattern.sourceFingerprint===pattern.sourceFingerprint);
    return {referenceId:pattern.sourceFingerprint,pattern:structuredClone(pattern),snapshotHash:hash([v,row.sourceHash,row.reviewHash,row.semanticHash]),stemHashes:[...row.stemHashes]};
   });
   return {references:chosen,usableForGeneration:false};
  }
  // No promotion to generation here; stage 14 must revalidate rights and
  // semantic evidence again before consuming the abstract pattern.
  return {...structuredClone(ranked),cacheStatus:status,cacheEligible:e.rows.length>0,negative:e.negative,approvedReferences:[],usableForGeneration:false};
 }
 function invalidateSource(sourceId){
  if(!C.isId(sourceId))fail('invalid-cache-source',400);
  epoch++;counts.invalidations++;
  // Clear negative entries too: an authoritative catalog may have changed.
  for(const [k,e] of cache)if(e.negative||e.rows.some(x=>x.pattern.sourceId===sourceId))cache.delete(k);
 }
 function invalidateAll(){epoch++;cache.clear();counts.invalidations++;}
 return Object.freeze({read,invalidateSource,invalidateAll,inspect(){sweep();return {...counts,version:VERSION,entries:cache.size,inFlight:flights.size};}});
}
// The public cache is shared per service instance. All private constraints
// are checked before and after lookup by the existing stage-9 resolver.
function createReferenceCacheService({editor,teacherReader,...options}={}){
 const cache=createPublicCache(options),deps={editor,teacherReader};
 return Object.freeze({
  async get(session,owner,request){
   if(!authorized(await (options.authorize??(()=>false))()))fail('reference-cache-not-authorized',503);
   const p=publicTarget(await S.resolveTarget(session,owner,request,deps));
   const assertCaller=async()=>{const next=publicTarget(await S.resolveTarget(session,owner,request,deps));if(hash(next)!==hash(p))fail('reference-cache-scope-changed');};
   return cache.read(p,assertCaller);
  },
  // Internal only: generation still needs separate education/purpose approval,
  // scope and source rechecks, and independent question validation.
  async getForGeneration(session,owner,request){
   const allowed=async()=>{const p=await (options.authorize??(()=>false))();if(!authorized(p)||p.referenceGeneration!==true)fail('reference-generation-not-authorized',503);};
   await allowed();
   const p=publicTarget(await S.resolveTarget(session,owner,request,deps));
   const assertCaller=async()=>{await allowed();const next=publicTarget(await S.resolveTarget(session,owner,request,deps));if(hash(next)!==hash(p))fail('reference-cache-scope-changed');};
   return cache.read(p,assertCaller,true);
  },
  invalidateSource:cache.invalidateSource,invalidateAll:cache.invalidateAll,inspect:cache.inspect
 });
}
module.exports={VERSION,publicTarget,cacheKey,stemFingerprints,createReferenceCacheService};
