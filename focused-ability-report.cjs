'use strict';
// Read-only operational analysis. No inferred causes, research claims, or AI scoring.
const Rules=require('./public/cultivation/adaptive-learning-rules.js');
const Priority=require('./focused-learning-priority.cjs');
const VERSION='focused-ability-report-v1';
const ratio=(a,b)=>b?Math.round(100*a/b):null;
function row(input,now){
 const r=Rules.row(input),stable=r.u>=3&&r.uc/r.u>=.75&&r.w===0&&r.recent.slice(-3).every(Boolean);
 const status=!r.n?'unpracticed':!r.u?'assisted-only':r.u>=2&&r.uc/r.u<.6?'unstable':stable?'stable':'insufficient';
 const follow=r.focusedFollowup;
 return {attempts:r.n,independent:r.u,correct:r.uc,accuracy:ratio(r.uc,r.u),status,reviewDue:!!(r.u&&r.dueAt&&r.dueAt<=now),
  ...(follow?{followup:{stage:follow.stage,due:follow.stage!=='complete'&&follow.dueAt<=now,dueAt:follow.dueAt}}:{})};
}
function build(scope,plan,raw,{now=Date.now(),overlayStatus='not-loaded',followupsEnabled=true}={}){
 const state=Rules.scopeState(raw,scope.scopeId);
 const summary={answered:state.answered,skipped:state.skipped,lastAt:state.updatedAt||null};
 const common={version:VERSION,scope:{subject:scope.subject,topic:scope.topic,level:scope.level},summary,asOf:now,
  basis:'existing-adaptive-observations',overlayStatus,followupsEnabled};
 if(!plan)return {...common,available:false,reason:'no-existing-plan'};
 const concepts=plan.concepts.map(c=>{
  const methods=plan.facets.filter(f=>f.conceptId===c.id).map(f=>({id:f.id,name:f.name,discovered:f.discovered===true,...row(state.facets[f.id],now)}));
  const stats=row(state.concepts[c.id],now);
  return {id:c.id,name:c.name,...stats,observedMethods:methods.filter(m=>m.independent>0).length,knownMethods:methods.length,methods};
 });
 const methods=concepts.flatMap(c=>c.methods.map(m=>({...m,concept:c.name})));
 const counters=Object.fromEntries(['unpracticed','assisted-only','unstable','stable','insufficient'].map(k=>[k,methods.filter(m=>m.status===k).length]));
 const followups=methods.filter(m=>m.followup).map(m=>({id:m.id,concept:m.concept,name:m.name,...m.followup})).sort((a,b)=>Number(b.due)-Number(a.due)||a.dueAt-b.dueAt);
 const knownIds=new Set(methods.map(m=>m.id));
 const unmatched=Object.keys(state.facets).filter(id=>!knownIds.has(id)&&Rules.row(state.facets[id]).n>0).length;
 const totals=concepts.reduce((s,c)=>({independent:s.independent+c.independent,correct:s.correct+c.correct,attempts:s.attempts+c.attempts}),{independent:0,correct:0,attempts:0});
 const decision=Priority.decide(plan,raw,{now,subject:scope.subject,followupsEnabled});
 const target=decision.targets[0];
 const priorities=methods.filter(m=>m.status==='unstable'||m.status==='unpracticed'||m.status==='assisted-only'||m.reviewDue)
  .sort((a,b)=>Number(b.status==='unstable')-Number(a.status==='unstable')||Number(b.reviewDue)-Number(a.reviewDue)||a.independent-b.independent).slice(0,5)
  .map(m=>({concept:m.concept,name:m.name,status:m.status,reviewDue:m.reviewDue,independent:m.independent,correct:m.correct}));
 return {...common,available:true,provisional:!!plan.provisional,
  summary:{...summary,...totals,accuracy:ratio(totals.correct,totals.independent),knownConcepts:concepts.length,stableConcepts:concepts.filter(c=>c.status==='stable').length,
    knownMethods:methods.length,observedMethods:methods.filter(m=>m.independent>0).length,coverage:ratio(methods.filter(m=>m.independent>0).length,methods.length),
    discovered:methods.filter(m=>m.discovered).length,unmatched},
  counters,concepts,followups,priorities,recommendation:target?{role:decision.role,concept:target.concept,name:target.name,difficulty:target.difficulty,followup:target.focusedFollowup?.kind||null}:null};
}
module.exports={VERSION,row,build};
