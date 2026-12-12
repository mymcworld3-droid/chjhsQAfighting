'use strict';
const crypto=require('node:crypto');
const path=require('node:path');
const K=require('./public/cultivation/knowledge-points.js');
const C=require('./curriculum-catalog.cjs');
const forms=require('./quiz-generation-tasks.cjs').QUESTION_FORMS;
const grades=new Set(require('./public/curriculum-data/index.json').entries.map(x=>x.grade));
const DAY=86400000,MIN_GROUP=5,day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const pct=(n,d)=>d?Math.round(1000*n/d)/10:null;
const avg=(n,d)=>d?Math.round(n/d):null;
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const difficulty=x=>['easy','medium','hard'].includes(x)?x:null;
const stamp=x=>x?.toMillis?.()??(x?new Date(x).getTime():0);
const validMs=x=>Number.isSafeInteger(x)&&x>=0&&x<=3600000?x:null;
// Only canonical curriculum labels, never custom scope text, options or answers.
function metadata(q,user,now){
  try{
    // Only the server-side Beta game bridge sets this on a verified question.
    if(q.beta&&q.serverLearningEvidence?.betaEvidence===true)return q.serverLearningEvidence;
    const subject=K.subject(q.subject),grade=grades.has(q.level)?q.level:grades.has(user?.profile?.educationLevel)?user.profile.educationLevel:null;
    const meta=q.meta||q,topic=String(q.learningTopic||q.topic||'');
    let publisher=null,chapter=null,concept=null,conceptId=null;
    if(subject&&grade){
      const candidates=[];
      for(const scope of (Array.isArray(user?.gameSettings?.focusedUnits)?user.gameSettings.focusedUnits:[]).slice(0,24)){
        if(!scope?.curriculum||!scope.sub_topics?.includes(topic))continue;
        try{const book=C.validateScope(scope,subject,grade);if(!book)continue;
          for(const unit of book.units.filter(u=>u.details.includes(topic)))candidates.push({publisher:book.publisher||book.edition||null,chapter:unit.name||unit.title||null});
        }catch(_){}
      }
      const unique=[...new Map(candidates.map(x=>[JSON.stringify(x),x])).values()];
      if(unique.length===1){publisher=unique[0].publisher;chapter=unique[0].chapter;}
      const explicit=q.adaptive?.standardConceptId||meta.standard_concept_id||meta.concept_id;
      const standard=explicit?C.concept(explicit):candidates.length===1?C.resolveConcept({subject,level:grade,name:topic}):null;
      if(standard&&standard.subject===subject&&standard.grades.includes(grade)){concept=standard.name;conceptId=standard.conceptId;}
    }
    const normalized=typeof q.q==='string'?q.q.normalize('NFKC').replace(/\s+/g,'').toLowerCase().slice(0,4000):'';
    let qualityHash=null;try{qualityHash=require('./question-quality-analytics.cjs').questionKey(q.q);}catch(_){}
    const policy=q.adaptive?.policyVersion,role=q.adaptive?.role;
    const strategy=Number.isSafeInteger(policy)&&policy>=1&&policy<=10000&&['diagnostic','reinforce','review','challenge','practice'].includes(role)&&difficulty(q.adaptive?.difficulty)?{policyVersion:policy,role,targetDifficulty:q.adaptive.difficulty}:null;
    return {version:1,...(strategy?{strategy}:{}),qualityHash,subject:subject||null,grade,publisher,chapter,concept,conceptId,conceptRegistryRevision:conceptId?require('./concept-registry/index.json').revision:null,points:K.labels(q,subject).slice(0,8).map(x=>x.name),
      form:forms.includes(meta.question_form)?meta.question_form:null,difficulty:difficulty(q.difficulty||q.adaptive?.difficulty),...(q.beta?{betaEvidence:true,qualityStatus:'beta-correction-unreconciled'}:{}),
      questionHash:normalized?digest(normalized):null,elapsedMs:Number.isSafeInteger(q.createdAtMs)&&q.createdAtMs>0?validMs(now-q.createdAtMs):null};
  }catch(_){return null;}
}
const opKinds=['generation','helper','report'];
const sources=['ai-bank','spare','player-buffer','pending','selected-bank','reading-practice','adaptive-beta','generated','unknown'];
const statuses=['ok','failed','confirmed','rejected','unavailable','duplicate','limit','issue','uncertain','valid'];
const issues=['answer','ambiguity','fact','calculation','conditions','duplicate','wording','scope','math-render','chemistry-render','answer-controls','none'];
let pending=0,minute=-1,writes=0;
function recordOperational(resolve,kind,raw,receipt=null){
  if(!opKinds.includes(kind)||pending>=32)return;
  const now=Date.now(),window=Math.floor(now/60000);if(window!==minute){minute=window;writes=0;}if(writes>=120)return;writes++;
  const record={type:'learning_operation',kind,day:day(now),at:new Date(now),expireAt:new Date(now+90*DAY),
    source:sources.includes(raw.source)?raw.source:'unknown',status:statuses.includes(raw.status)?raw.status:'failed',
    subject:K.subject(raw.subject)||null,issue:issues.includes(raw.issue)?raw.issue:null,
    durationMs:validMs(raw.durationMs),review:raw.review==='not-reviewed'?'not-reviewed':raw.review==='reviewed'?'reviewed':null};
  pending++;
  void Promise.resolve().then(()=>resolve().collection('playerAnalyticsEvents').doc(receipt?digest(['learning-op',kind,receipt,record.status]):crypto.randomUUID()).set(record)).catch(()=>{}).finally(()=>{pending--;});
}
// Express response completion observer; never adds work to the critical request path.
function observe(req,res,kind,resolve){
  if(typeof res.once!=='function')return;
  const started=Date.now(),original=res.json;let result=null;
  res.json=function(payload){result=payload;return original.call(this,payload);};
  res.once('finish',()=>{
    try{
      const p=result||{},ok=res.statusCode>=200&&res.statusCode<300;
      if(kind==='generation'&&(req.body?.quizMode==='classroom-draft'||req.body?.quizMode==='tactical-bank-fill'))return;
      const source=kind==='generation'?(req.__learningSource||(sources.includes(p.provider)?p.provider:ok&&(p.text||p.tacticalQuestion||p.dungeonQuestion||p.trialQuestion||p.avatarQuestion||p.towerQuestion||p.meditationSession)?'unknown':'unknown')):'unknown';
      const subject=K.subject(req.body?.subject);
      const issue=p.interfaceIssue?.kind==='math-render'&&subject==='化學'?'chemistry-render':p.interfaceIssue?.kind||req.__learningIssue||p.issueType;
      const status=kind==='report'?(statuses.includes(p.status)?p.status:ok?'rejected':'unavailable'):kind==='helper'&&ok&&statuses.includes(p.checkStatus)?p.checkStatus:ok?'ok':'failed';
      recordOperational(resolve,kind,{source,status,subject,issue,durationMs:Date.now()-started,review:p.reviewStatus});
    }catch(_){}
  });
}
let coverageCache;
function coverage(){
  if(coverageCache)return coverageCache;
  const index=require('./question-references/index.json'),policy=require('./human-reference-policy.cjs');
  const registry=require('./curriculum-data/human-reference-provenance.json');
  const files=new Map();
  for(const [subject,levels] of Object.entries(index))for(const [grade,concepts] of Object.entries(levels))for(const [label,file] of Object.entries(concepts)){
    const key=['question-references',subject,grade,file+'.json'].join('/');
    files.set(key,{subject,grade,label});
  }
  const approved=new Map();
  for(const row of Array.isArray(registry.approvals)?registry.approvals:[]){
    if(!files.has(row.file)||approved.has(row.file+':'+row.referenceHash))continue;
    try{const group=require(path.join(__dirname,row.file));const q=group.references.find(r=>r.id===row.referenceId&&policy.isApproved(r,row.file));if(q)approved.set(row.file+':'+row.referenceHash,row.file);}catch(_){}
  }
  const counts=new Map();for(const file of approved.values())counts.set(file,(counts.get(file)||0)+1);
  const groups=new Map();
  for(const [file,v] of files){const key=v.grade+'／'+v.subject,r=groups.get(key)||{grade:v.grade,subject:v.subject,groups:0,covered:0,approved:0};r.groups++;const n=counts.get(file)||0;r.covered+=Number(n>0);r.approved+=n;groups.set(key,r);}
  return coverageCache={indexedGroups:files.size,coveredGroups:new Set(approved.values()).size,approvedQuestions:approved.size,rows:[...groups.values()].map(r=>({...r,rate:pct(r.covered,r.groups)}))};
}
function summarize(events,{individual=false,filters={},invalidHashes=new Set()}={}){
  const verified=events.filter(e=>e.type==='verified_answer'&&typeof e.correct==='boolean');
  const submissions=events.filter(e=>e.type==='verified_submission'&&typeof e.correct==='boolean'&&e.uid&&!invalidHashes.has(e.learning?.qualityHash));
  const rows=verified.filter(e=>e.learning?.version===1&&e.uid&&e.learning.qualityStatus!=='beta-correction-unreconciled'&&!invalidHashes.has(e.learning.qualityHash)).sort((a,b)=>stamp(a.at)-stamp(b.at));
  const seen=new Set(),annotated=rows.map(e=>{const q=e.learning.questionHash,key=q?e.uid+':'+q:null,repeat=key?seen.has(key):null;if(key)seen.add(key);return {...e,repeat};});
  const dims=['grade','subject','publisher','chapter','concept','form','difficulty'];
  const f=Object.fromEntries(dims.filter(k=>typeof filters?.[k]==='string'&&filters[k].length<=120&&filters[k]).map(k=>[k,filters[k]]));
  // Limit rare-cell disclosure, including the selectable options.
  const available=(key)=>{const m=new Map();for(const e of annotated){const v=e.learning[key];if(v){if(!m.has(v))m.set(v,new Set());m.get(v).add(e.uid);}}return [...m].filter(([,u])=>individual||u.size>=MIN_GROUP).map(([v])=>v).sort();};
  const options=Object.fromEntries(dims.map(k=>[k,available(k)]));
  const selected=annotated.filter(e=>dims.every(k=>!f[k]||options[k].includes(f[k])&&e.learning[k]===f[k]));
  const count=xs=>{const users=new Set(xs.map(e=>e.uid)).size;if(!individual&&users<MIN_GROUP)return null;
    const first=xs.filter(e=>e.repeat===false),repeat=xs.filter(e=>e.repeat===true),timed=xs.filter(e=>Number.isFinite(e.learning.elapsedMs));
    return {n:xs.length,players:users,accuracy:pct(xs.filter(e=>e.correct).length,xs.length),firstN:first.length,firstAccuracy:pct(first.filter(e=>e.correct).length,first.length),repeatN:repeat.length,repeatAccuracy:pct(repeat.filter(e=>e.correct).length,repeat.length),timed:timed.length,meanMs:avg(timed.reduce((n,e)=>n+e.learning.elapsedMs,0),timed.length)};};
  const grouped=(fn)=>{const map=new Map();for(const e of selected)for(const label of fn(e)){if(!label)continue;if(!map.has(label))map.set(label,[]);map.get(label).push(e);}return [...map].flatMap(([label,xs])=>{const c=count(xs);return c?[{label,...c}]:[];}).sort((a,b)=>b.n-a.n).slice(0,100);};
  const byDimension=Object.fromEntries(dims.map(k=>[k,grouped(e=>[e.learning[k]])]));
  const points=grouped(e=>e.learning.points||[]),trend=grouped(e=>[e.day+'／'+(e.learning.difficulty||'未知')]).sort((a,b)=>a.label.localeCompare(b.label));
  return {signedSubmissions:individual||new Set(submissions.map(e=>e.uid)).size>=MIN_GROUP?submissions.length:null,signedSubmissionAccuracy:individual||new Set(submissions.map(e=>e.uid)).size>=MIN_GROUP?pct(submissions.filter(e=>e.correct).length,submissions.length):null,verified:individual||new Set(verified.map(e=>e.uid)).size>=MIN_GROUP?verified.length:null,covered:count(selected),options,filters:f,byDimension,points,trend,weakness:points.filter(p=>p.firstN>=10&&p.firstAccuracy<60).sort((a,b)=>a.firstAccuracy-b.firstAccuracy),minimumPlayers:individual?1:MIN_GROUP};
}
function operations(events){
  const rows=events.filter(e=>e.type==='learning_operation'&&opKinds.includes(e.kind));
  return opKinds.map(kind=>{
    const xs=rows.filter(e=>e.kind===kind),counts=Object.fromEntries(statuses.map(s=>[s,xs.filter(e=>e.status===s).length])),timed=xs.filter(e=>Number.isFinite(e.durationMs));
    const source=sources.map(key=>({key,count:xs.filter(e=>e.source===key).length})).filter(x=>x.count);
    const recognized=xs.filter(e=>['ai-bank','spare','player-buffer','generated'].includes(e.source)&&e.status==='ok');
    return {kind,total:xs.length,counts,source,meanMs:avg(timed.reduce((n,e)=>n+e.durationMs,0),timed.length),cacheHitRate:kind==='generation'?pct(recognized.filter(e=>e.source!=='generated').length,recognized.length):null,cacheDenominator:recognized.length,
      issues:issues.map(key=>({key,count:xs.filter(e=>e.issue===key).length})).filter(x=>x.count)};
  });
}
module.exports={metadata,summarize,operations,coverage,observe,recordOperational};
