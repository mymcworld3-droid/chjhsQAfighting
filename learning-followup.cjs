'use strict';
// Read-only observed-history analysis. No scheduled or assigned assessments.
const M=require('./learning-mastery.cjs'),C=require('./curriculum-catalog.cjs');
const DAY=86400000,offset=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const cell=()=>({n:0,correct:0});
const add=(c,r)=>{c.n++;c.correct+=Number(r.correct);};
const rate=(a,b)=>b?a/b:null;
const good=(r,invalid)=>r.authority==='settled'&&r.reviewed&&C.concept(r.conceptId)?.status==='scope-reviewed'&&r.question&&r.quality&&!invalid.has(r.quality)&&!r.unresolved&&r.difficulty!=='unknown';
const independent=r=>r.assistance==='no-observed-hint';
function summarize(rows,{helpers=[],invalidHashes=new Set(),from,to}={}){
 // Reuse strict canonical validation, including conflicting revisions.
 M.summarize(rows,{invalidHashes,from,to});
 if(!Array.isArray(helpers)||helpers.length>20000)throw Error('Invalid helper history');
 const hs=new Map();
 for(const h of helpers){
  if(!h||!M.hashOk(h.key)||!M.hashOk(h.question)||!M.hashOk(h.quality)||!M.hashOk(h.receiptKey)||!M.validDay(h.day)||h.day>to||!Number.isSafeInteger(h.at)||M.dayOf(h.at)!==h.day||!['discussion-before-known-settlement','explanation-after-settlement','question-check'].includes(h.kind)||!Number.isSafeInteger(h.version)||h.version<1)throw Error('Invalid helper projection');
  const old=hs.get(h.key);if(!old||old.version<h.version)hs.set(h.key,h);else if(old.version===h.version&&JSON.stringify(old)!==JSON.stringify(h))throw Error('Conflicting helper version');
 }
 const unique=new Map();for(const r of rows)if(!unique.has(r.key)||unique.get(r.key).version<r.version)unique.set(r.key,r);
 const ordered=[...unique.values()].sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key)),seen=new Set(),annotated=[];
 // Helper exposure BEFORE the answer is also prior exposure to that question.
 const helperRows=[...hs.values()].sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
 const earliest=new Map(),beforeReceipt=new Map();
 for(const r of ordered)if(r.question&&r.exposedAt!==undefined)earliest.set(r.question,Math.min(earliest.get(r.question)??Infinity,r.exposedAt));
 for(const h of helperRows)if(h.kind==='discussion-before-known-settlement'||h.kind==='question-check')beforeReceipt.set(h.receiptKey,Math.min(beforeReceipt.get(h.receiptKey)??Infinity,h.at));
 const unassisted=r=>independent(r)&&(beforeReceipt.get(r.key)??Infinity)>r.at;
 let k=0;for(let i=0;i<ordered.length;){
  let end=i+1;while(end<ordered.length&&ordered[end].at===ordered[i].at)end++;
  while(k<helperRows.length&&helperRows[k].at<=ordered[i].at)seen.add(helperRows[k++].question);
  const ties=new Map();for(let j=i;j<end;j++)if(ordered[j].question)ties.set(ordered[j].question,(ties.get(ordered[j].question)||0)+1);
  for(let j=i;j<end;j++){const r=ordered[j];annotated.push({...r,first:!!r.question&&!seen.has(r.question)&&(earliest.get(r.question)??Infinity)>r.at&&ties.get(r.question)===1});}
  for(let j=i;j<end;j++)if(ordered[j].question)seen.add(ordered[j].question);i=end;
 }
 const eligible=annotated.filter(r=>good(r,invalidHashes)),groups=new Map();
 for(const r of eligible){const key=JSON.stringify([r.conceptId,r.difficulty]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 const original=cell(),transfer=cell(),transferByHelp={'observed-explanation':cell(),'helper-exposure-unknown':cell()},retention=Object.fromEntries([1,7,30].map(n=>[n,{due:0,completed:0,correct:0,missing:0,pending:0}]));
 const helperUse={discussion:0,explanation:0,check:0,excludedInvalid:0},strategy=new Map();
 for(const h of helperRows.filter(h=>h.day>=from)){if(invalidHashes.has(h.quality)){helperUse.excludedInvalid++;continue;}helperUse[h.kind==='question-check'?'check':h.kind==='explanation-after-settlement'?'explanation':'discussion']++;}
 for(const r of eligible.filter(r=>r.day>=from&&r.first&&unassisted(r))){
  const v=r.strategy?.policyVersion,role=r.strategy?.role,target=r.strategy?.targetDifficulty;if(!Number.isSafeInteger(v)||v<1||v>10000||!['diagnostic','reinforce','review','challenge','practice'].includes(role)||!['easy','medium','hard'].includes(target))continue;
  const key=JSON.stringify([v,role,target,r.difficulty]),s=strategy.get(key)||{policyVersion:v,role,targetDifficulty:target,difficulty:r.difficulty,n:0,correct:0,matched:0};add(s,r);s.matched+=Number(target===r.difficulty);strategy.set(key,s);
 }
 let anchors=0,corrected=0,transferCompleted=0,retentionAnchors=0;const concepts=[];
 for(const rs of groups.values()){
  // One earliest observed wrong baseline per concept/difficulty per report.
  // Subsequent wrong answers do not create overlapping follow-up cohorts.
  const a=rs.find(r=>r.day>=from&&!r.correct&&unassisted(r));if(!a)continue;anchors++;
  const later=rs.filter(r=>r.at>a.at&&unassisted(r));
  const same=later.find(r=>r.question===a.question),fresh=later.find(r=>r.first&&r.question!==a.question);
  if(same){add(original,same);corrected+=Number(same.correct);}
  if(fresh){add(transfer,fresh);transferCompleted++;
   // Require a signed helper response after this exact baseline receipt.
   const assisted=helperRows.some(h=>h.kind==='explanation-after-settlement'&&h.receiptKey===a.key&&h.question===a.question&&h.at>a.at&&h.at<fresh.at&&!invalidHashes.has(h.quality));
   add(transferByHelp[assisted?'observed-explanation':'helper-exposure-unknown'],fresh);
  }
  const entry={conceptId:a.conceptId,difficulty:a.difficulty,original:same?{completed:true,correct:same.correct}:{completed:false,correct:null},transfer:fresh?{completed:true,correct:fresh.correct}:{completed:false,correct:null}};
  // Retention starts only after a successful independent-proxy NEW item.
  // Exact Taiwan calendar day, first eligible new item, not a scheduled test.
  if(fresh?.correct){retentionAnchors++;for(const n of [1,7,30]){
   const target=offset(fresh.day,n),t=retention[n];if(target>to){t.pending++;continue;}t.due++;
   const f=rs.find(r=>r.day===target&&r.at>fresh.at&&r.first&&unassisted(r)&&r.question!==a.question&&r.question!==fresh.question);
   if(f){t.completed++;t.correct+=Number(f.correct);}else t.missing++;
  }}
  concepts.push(entry);
 }
 const finish=x=>({...x,accuracy:rate(x.correct,x.n)});
 return {schemaVersion:1,definition:'observational-exact-taiwan-day-first-eligible-new-item',anchorDefinition:'earliest-observed-wrong-per-concept-difficulty',causal:false,historyComplete:false,anchors,original:{...finish(original),completion:rate(original.n,anchors),corrected},transfer:{...finish(transfer),completion:rate(transferCompleted,anchors)},retentionAnchors,retention:Object.fromEntries(Object.entries(retention).map(([n,x])=>[n,{...x,completion:rate(x.completed,x.due),accuracy:rate(x.correct,x.completed)}])),helperUse,transferByHelp:Object.fromEntries(Object.entries(transferByHelp).map(([k,v])=>[k,finish(v)])),strategy:[...strategy.values()].map(s=>({...finish(s),targetMatchRate:rate(s.matched,s.n)})),concepts};
}
module.exports={summarize};
