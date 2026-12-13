'use strict';
// Learning priorities only: never prescribe a question structure or creative form.
const Rules=require('./public/cultivation/adaptive-learning-rules.js');
const VERSION='focused-learning-priority-v1';
const profiles=Object.freeze({
  國文:[.25,.40,.20,.15],英文:[.30,.30,.25,.15],數學:[.35,.25,.25,.15],
  物理:[.30,.30,.25,.15],化學:[.25,.30,.30,.15],生物:[.20,.45,.25,.10],
  歷史:[.25,.35,.30,.10],地理:[.25,.35,.30,.10],公民:[.25,.35,.30,.10],
  地科:[.25,.40,.25,.10],社會:[.25,.35,.30,.10],自然:[.25,.35,.30,.10]
});
const known=r=>r.u>=3&&r.uc/r.u>=.75&&r.w===0&&r.recent.slice(-3).every(Boolean);
function evidence(state,facet,plan,now){
  const c=Rules.row(state.concepts[facet.conceptId]),r=Rules.row(state.facets[facet.id]);
  const methods=plan.facets.filter(f=>f.conceptId===facet.conceptId);
  const tested=methods.filter(f=>Rules.row(state.facets[f.id]).u>0).length;
  const coverage=tested/Math.max(1,methods.length);
  const mastery=(c.uc+2)/(c.u+4),uncertainty=1/(1+r.u);
  const due=Boolean(r.u&&r.dueAt&&r.dueAt<=now);
  const weak=r.u>=2&&r.uc/r.u<.6;
  const status=!r.n?'未練習':!r.u?'尚無獨立作答證據':weak?'表現不穩定':known(r)?'目前表現穩定':'證據仍不足';
  return {conceptIndependent:c.u,conceptCorrect:c.uc,facetIndependent:r.u,facetCorrect:r.uc,
    observedMethods:tested,knownMethods:methods.length,coverage,mastery,uncertainty,due,weak,status,
    stableConcept:known(c),stableFacet:known(r)};
}
function distinctFirst(ordered){
  const first=[],rest=[],seen=new Set();
  for(const f of ordered){if(seen.has(f.conceptId))rest.push(f);else{first.push(f);seen.add(f.conceptId);}}
  return [...first,...rest];
}
function decide(plan,raw,{now=Date.now(),pending=[],conceptId='',subject='',followupsEnabled=true}={}){
  const state=Rules.scopeState(raw,plan.scopeId);
  // Pending is a scheduling hint only; never evidence of a correct answer.
  const active=pending.filter(x=>x&&x.scopeId===plan.scopeId&&plan.facets.some(f=>f.id===x.facetId&&f.conceptId===x.conceptId)).slice(0,10);
  const baseline=Rules.decide(plan,raw,{now,pending:active,conceptId});
  const info=new Map(plan.facets.map(f=>[f.id,evidence(state,f,plan,now)]));
  const stableCount=plan.concepts.filter(c=>known(Rules.row(state.concepts[c.id]))).length;
  const familiarity=stableCount/Math.max(1,plan.concepts.length);
  const practiced=plan.facets.filter(f=>Rules.row(state.facets[f.id]).u>0).length;
  const coverage=practiced/Math.max(1,plan.facets.length);
  const summary={version:VERSION,knownConcepts:plan.concepts.length,stableConcepts:stableCount,
    knownFacets:plan.facets.length,independentlyPracticedFacets:practiced};
  const attach=(decision,targets=decision.targets)=>({...decision,learningSummary:summary,targets:targets.map(f=>({...f,learningEvidence:{...info.get(f.id)}}))});
  const early=Rules.earlyChallenge(state);
  const recovery=plan.concepts.some(c=>{const r=Rules.row(state.concepts[c.id]);return r.w>=Rules.POLICY.lessonWrongStreak&&(Rules.needsLesson(state,c.id)||r.n===r.taughtThrough)&&!active.some(x=>x.conceptId===c.id);});
  // Keep established lesson, explicit correction and early challenge contracts.
  if(conceptId||recovery)return attach(baseline);
  // Prioritize a missing independent correction result or an overdue delayed
  // check, but avoid duplicating an already queued follow-up for the same anchor.
  const followups=(followupsEnabled?plan.facets:[]).flatMap(f=>{
    const v=Rules.row(state.facets[f.id]).focusedFollowup;
    if(!v||v.stage==='complete'||v.dueAt>now||active.some(x=>x.facetId===f.id&&x.focusedFollowup?.anchorId===v.anchorId&&x.focusedFollowup?.kind===v.stage))return [];
    return [{...f,difficulty:v.difficulty,focusedFollowup:{kind:v.stage,anchorId:v.anchorId},followupDueAt:v.dueAt}];
  }).sort((a,b)=>a.followupDueAt-b.followupDueAt||a.id.localeCompare(b.id));
  if(followups.length){const kind=followups[0].focusedFollowup.kind,role=kind==='delayed'?'review':'reinforce';return attach({...baseline,role,requestedRole:role},followups.filter(f=>f.focusedFollowup.kind===kind));}
  if(baseline.role==='challenge'&&early.length&&!active.some(x=>x.role==='challenge'&&early.includes(x.conceptId)))return attach(baseline);
  if(baseline.role==='diagnostic')return attach(baseline,distinctFirst(baseline.targets));
  const queued=id=>active.filter(x=>x.facetId===id).length;
  const recentIds=new Set(state.recent.slice(-2).map(x=>x.facetId));
  const available=plan.facets.filter(f=>!queued(f.id));
  let pool=available.length?available:plan.facets.slice(),role='reinforce';
  const fresh=pool.filter(f=>!recentIds.has(f.id));if(fresh.length)pool=fresh;
  const ready=pool.filter(f=>info.get(f.id).stableConcept);
  const due=pool.filter(f=>info.get(f.id).due);
  const recent=state.recent.slice(-8);
  const challengeCount=recent.filter(x=>x.role==='challenge').length+active.filter(x=>x.role==='challenge').length;
  const reviewCount=recent.filter(x=>x.role==='review').length+active.filter(x=>x.role==='review').length;
  const window=recent.length+active.length+1;
  const targetChallenge=ready.length?.12+.55*familiarity+.13*coverage:0;
  if(due.length&&reviewCount/window<.20){role='review';pool=due;}
  else if(ready.length&&challengeCount/window<targetChallenge){role='challenge';pool=ready;}
  const weights=profiles[subject]||profiles.自然;
  const priority=f=>{
    const e=info.get(f.id);
    return weights[0]*(1-e.mastery)+weights[1]*(1-e.coverage)+weights[2]*e.uncertainty+weights[3]*Number(e.due)
      +(e.weak?.18:0)+(!e.facetIndependent?.08:0)-.12*queued(f.id)-(recentIds.has(f.id)?.06:0);
  };
  const ordered=distinctFirst(pool.slice().sort((a,b)=>priority(b)-priority(a)||a.id.localeCompare(b.id)));
  const targets=ordered.map(f=>{
    const e=info.get(f.id),c=Rules.row(state.concepts[f.conceptId]);
    const difficulty=role==='challenge'?'hard':c.w>=2?'easy':role==='review'&&e.stableConcept&&e.stableFacet?'hard':
      c.level>=2&&e.facetIndependent>0&&!e.weak?'hard':'medium';
    return {...f,difficulty};
  });
  return attach({...baseline,role,requestedRole:role},targets);
}
module.exports={VERSION,decide,evidence};
