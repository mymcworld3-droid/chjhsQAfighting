'use strict';
// Internal research candidate; no HTTP API, scheduler, or game balance effect.
const {createHash}=require('node:crypto');
const C=require('./curriculum-catalog.cjs');
const registryRevision=require('./concept-registry/index.json').revision;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hashOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const difficultyKeys=['easy','medium','hard','unknown'];
const helpKeys=['no-observed-hint','observed-hint','client-reported','unknown'];
const stamp=x=>x?.toMillis?.()??(x instanceof Date?x.getTime():typeof x==='number'?x:NaN);
const dayOf=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
// Resolve only an explicitly validated registry ID or a unique canonical name.
// Do not infer a concept from an arbitrary label or a changed registry version.
function conceptOf(l){
 if(l?.version!==1||!l.subject||!l.grade)return null;
 if(l.conceptRegistryRevision&&l.conceptRegistryRevision!==registryRevision)return null;
 const found=l.conceptId?C.concept(l.conceptId):l.concept?C.resolveConcept({subject:l.subject,level:l.grade,name:l.concept}):null;
 if(!found||found.subject!==l.subject||!found.grades.includes(l.grade))return null;
 return {id:found.conceptId,mapping:l.conceptId?'registry-id':'unique-name',reviewed:found.status==='scope-reviewed'};
}
function project(id,version,e){
 if(!['verified_answer','verified_submission'].includes(e?.type)||typeof e.correct!=='boolean')return null;
 if(e.type==='verified_submission'&&e.authority!=='signed-submission'||e.type==='verified_answer'&&e.authority&&e.authority!=='server-settlement')return null;
 const at=stamp(e.at);
 if(!Number.isSafeInteger(at)||at<0||at>253402214399999||!validDay(e.day)||dayOf(at)!==e.day)return null;
 const l=e.learning||{},concept=conceptOf(l),s=l.strategy;
 const prior=e.evidence?.priorExposureAtMs;
 const strategy=Number.isSafeInteger(s?.policyVersion)&&s.policyVersion>=1&&s.policyVersion<=10000&&['diagnostic','reinforce','review','challenge','practice'].includes(s.role)&&difficultyKeys.slice(0,3).includes(s.targetDifficulty)?{policyVersion:s.policyVersion,role:s.role,targetDifficulty:s.targetDifficulty}:null;
 return {key:hash(['learning-source-v1',id]),version,day:e.day,at,...(Number.isSafeInteger(prior)&&prior>=0&&prior<at?{exposedAt:prior}:{}),authority:e.type==='verified_answer'?'settled':'signed',correct:e.correct,
   question:hashOk(l.questionHash)?l.questionHash:null,quality:hashOk(l.qualityHash)?l.qualityHash:null,
   unresolved:l.qualityStatus==='beta-correction-unreconciled'||l.betaEvidence===true,
   conceptId:concept?.id??null,mapping:concept?.mapping??null,reviewed:concept?.reviewed??false,
   difficulty:difficultyKeys.includes(l.difficulty)?l.difficulty:'unknown',...(strategy?{strategy}:{}),
   assistance:helpKeys.includes(e.evidence?.assistance)?e.evidence.assistance:'unknown'};
}
// Regularized incomplete beta using a continued fraction (Lentz), with
// log factorials for the positive integer posterior parameters.
function fraction(a,b,x){
 const tiny=1e-300,clamp=v=>Math.abs(v)<tiny?tiny:v;
 let c=1,d=1/clamp(1-(a+b)*x/(a+1)),h=d;
 for(let m=1;m<=10000;m++){
  let k=m*(b-m)*x/((a+2*m-1)*(a+2*m));
  d=1/clamp(1+k*d);c=clamp(1+k/c);h*=d*c;
  k=-(a+m)*(a+b+m)*x/((a+2*m)*(a+2*m+1));
  d=1/clamp(1+k*d);c=clamp(1+k/c);const change=d*c;h*=change;
  if(Math.abs(change-1)<3e-13)return h;
 }
 throw Error('Beta continued fraction did not converge');
}
function posterior(correct,n){
 if(!Number.isSafeInteger(n)||!Number.isSafeInteger(correct)||n<0||correct<0||correct>n||n>20000)throw Error('Invalid mastery counts');
 if(!n)return {n:0,correct:0,mean:null,interval:null,state:'unobserved'};
 const a=correct+1,b=n-correct+1;
 let logBeta=0;
 // B(a,b)=(a-1)! (b-1)!/(a+b-1)!
 for(let i=1;i<a;i++)logBeta+=Math.log(i);
 for(let i=b;i<a+b;i++)logBeta-=Math.log(i);
 function cdf(x){
  if(x<=0)return 0;if(x>=1)return 1;
  const t=Math.exp(a*Math.log(x)+b*Math.log1p(-x)-logBeta);
  return Math.max(0,Math.min(1,x<(a+1)/(a+b+2)?t*fraction(a,b,x)/a:1-t*fraction(b,a,1-x)/b));
 }
 function quantile(p){let lo=0,hi=1;for(let i=0;i<48;i++){const mid=(lo+hi)/2;if(cdf(mid)<p)lo=mid;else hi=mid;}return (lo+hi)/2;}
 const interval=[quantile(.025),quantile(.975)],mean=a/(a+b);
 return {n,correct,mean,interval,state:n<10?'insufficient':interval[0]>=.75?'strong-evidence':interval[1]<.60?'needs-practice':'developing'};
}
const cell=()=>({n:0,correct:0});
const plus=(a,c)=>{a.n++;a.correct+=Number(c);};
function summarize(rows,{invalidHashes=new Set(),helperExposures=[],from,to,coverage='observed-history-only'}={}){
 if(!validDay(from)||!validDay(to)||from>to||!Array.isArray(rows)||rows.length>20000)throw Error('Invalid or oversized mastery history');
 const unique=new Map();
 for(const row of rows){
  if(!row||!hashOk(row.key)||!Number.isSafeInteger(row.version)||row.version<1||!validDay(row.day)||row.day>to||!Number.isSafeInteger(row.at)||dayOf(row.at)!==row.day||!['settled','signed'].includes(row.authority)||typeof row.correct!=='boolean'||!difficultyKeys.includes(row.difficulty)||!helpKeys.includes(row.assistance)||!(row.question===null||hashOk(row.question))||!(row.quality===null||hashOk(row.quality))||typeof row.unresolved!=='boolean'||typeof row.reviewed!=='boolean'||!(row.conceptId===null||typeof row.conceptId==='string'&&row.conceptId.length<=128)||![null,'registry-id','unique-name'].includes(row.mapping))throw Error('Invalid projected learning row');
  const prior=unique.get(row.key);
  if(!prior||row.version>prior.version)unique.set(row.key,row);
  else if(row.version===prior.version&&JSON.stringify(row)!==JSON.stringify(prior))throw Error('Conflicting canonical receipt version');
 }
 const ordered=[...unique.values()].sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
 if(!Array.isArray(helperExposures)||helperExposures.length>20000)throw Error('Invalid helper exposures');
 const exposureTimes=new Map();const mark=(q,t)=>{if(hashOk(q)&&Number.isSafeInteger(t)&&t>=0)exposureTimes.set(q,Math.min(exposureTimes.get(q)??Infinity,t));};
 for(const r of ordered)if(r.exposedAt!==undefined){if(!Number.isSafeInteger(r.exposedAt)||r.exposedAt<0||r.exposedAt>=r.at)throw Error('Invalid prior exposure');mark(r.question,r.exposedAt);}
 for(const h of helperExposures){if(!h||!hashOk(h.question)||!Number.isSafeInteger(h.at)||h.at<0||!validDay(h.day)||h.day>to||dayOf(h.at)!==h.day)throw Error('Invalid helper exposure');mark(h.question,h.at);}
 const mappingCoverage={settled:0,identified:0,reviewed:0,unknown:0};
 const seen=new Set(),groups=new Map(),excluded={signed:0,confirmedInvalid:0,unresolved:0,missingQuality:0,unknownQuestion:0,unknownConcept:0,ambiguousFirst:0}, totals={firstObserved:0,repeat:0,unknownIdentity:0,ambiguousOrder:0};
 for(let i=0;i<ordered.length;){
  let end=i+1;while(end<ordered.length&&ordered[end].at===ordered[i].at)end++;
  const tied=new Map();for(let j=i;j<end;j++){const q=ordered[j].question;if(q)tied.set(q,(tied.get(q)||0)+1);}
  for(let j=i;j<end;j++){
   const r=ordered[j],q=r.question;
   const exposure=!q?'unknownIdentity':seen.has(q)||(exposureTimes.get(q)??Infinity)<=r.at?'repeat':tied.get(q)>1?'ambiguousOrder':'firstObserved';
   if(r.day<from)continue;totals[exposure]++;
   if(r.authority==='signed'){excluded.signed++;continue;}
   mappingCoverage.settled++;if(r.conceptId){mappingCoverage.identified++;if(r.reviewed)mappingCoverage.reviewed++;}else mappingCoverage.unknown++;
   if(r.quality&&invalidHashes.has(r.quality)){excluded.confirmedInvalid++;continue;}
   if(r.unresolved){excluded.unresolved++;continue;}
   if(!r.quality){excluded.missingQuality++;continue;}
   if(!q){excluded.unknownQuestion++;continue;}
   if(!r.conceptId){excluded.unknownConcept++;continue;}
   if(exposure==='ambiguousOrder'){excluded.ambiguousFirst++;continue;}
   const concept=C.concept(r.conceptId);
   if(!concept){excluded.unknownConcept++;continue;}
   const k=JSON.stringify([r.conceptId,r.difficulty]),group=groups.get(k)||{conceptId:r.conceptId,name:concept.name,difficulty:r.difficulty,registryReviewed:concept.status==='scope-reviewed',first:cell(),repeat:cell(),assistance:Object.fromEntries(helpKeys.map(x=>[x,cell()])),mapping:{'registry-id':cell(),'unique-name':cell()},daily:new Map(),eligible:cell()};
   const daily=group.daily.get(r.day)||{day:r.day,first:cell(),repeat:cell(),eligible:cell(),assistance:Object.fromEntries(helpKeys.map(x=>[x,cell()]))};
   const kind=exposure==='firstObserved'?'first':'repeat',help=helpKeys.includes(r.assistance)?r.assistance:'unknown';
   for(const x of [group,daily]){plus(x[kind],r.correct);plus(x.assistance[help],r.correct);}
   // No-observed-hint is a proxy, not proof of independent student effort.
   // Unreviewed registry mappings and unknown difficulty are descriptive only.
   if(kind==='first'&&help==='no-observed-hint'&&r.difficulty!=='unknown'&&group.registryReviewed&&r.reviewed){plus(group.eligible,r.correct);plus(daily.eligible,r.correct);}
   if(group.mapping[r.mapping])plus(group.mapping[r.mapping],r.correct);
   group.daily.set(r.day,daily);groups.set(k,group);
  }
  for(let j=i;j<end;j++)if(ordered[j].question)seen.add(ordered[j].question);
  i=end;
 }
 const concepts=[...groups.values()].map(g=>{
  const {daily,eligible,...rest}=g;let n=0,c=0;
  return {...rest,mastery:posterior(eligible.correct,eligible.n),daily:[...daily.values()].sort((a,b)=>a.day.localeCompare(b.day)).map(d=>{n+=d.eligible.n;c+=d.eligible.correct;return {...d,cumulative:posterior(c,n)};})};
 }).sort((a,b)=>a.conceptId.localeCompare(b.conceptId)||a.difficulty.localeCompare(b.difficulty));
 return {schemaVersion:1,registryRevision,from,to,coverage,firstDefinition:'first-observed-in-provided-history-not-lifetime-first',assistanceDefinition:'no-observed-hint-is-not-proof-of-independence',qualityDefinition:'not-flagged-is-not-reviewed-valid',totals,excluded,mappingCoverage,concepts};
}
module.exports={project,posterior,summarize,validDay,dayOf,hash,hashOk,registryRevision};
