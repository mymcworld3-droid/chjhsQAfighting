'use strict';
// Stage22: bounded, configurable learning evidence, not a calibrated ability score.
// All updates originate in the authoritative terminal transaction.
const DAY=86400000;
const POLICY=Object.freeze({priorAlpha:2,priorBeta:2,confidenceSamples:4,assistedWeight:.5,integratedWeight:.5,window:4,raiseAt:.75,lowerAt:.25,intervalDays:Object.freeze([1,3,7,14]),variantGap:2,weakBelow:.65,masteredAt:.8});
const initial=()=>({alpha:2,beta:2,samples:0,independentSamples:0,assistedSamples:0,integratedSamples:0,recommendedDifficulty:2,window:[],reviewStep:0,dueAt:null,wrongVariant:null});
const int=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
function validate(r){
 if(!r||!finite(r.alpha)||r.alpha<2||!finite(r.beta)||r.beta<2||!int(r.samples)||!int(r.independentSamples,0,r.samples)||!int(r.assistedSamples,0,r.samples)||!int(r.integratedSamples,0,r.samples)||!int(r.recommendedDifficulty,1,5)||!Array.isArray(r.window)||r.window.length>=POLICY.window||!r.window.every(x=>typeof x==='boolean')||!int(r.reviewStep,0,3)||(r.dueAt!==null&&!int(r.dueAt))||(r.wrongVariant!==null&&(!int(r.wrongVariant.afterIndex)||!hex(r.wrongVariant.structure)||(r.wrongVariant.reasoning!==null&&!hex(r.wrongVariant.reasoning))||typeof r.wrongVariant.questionId!=='string')))throw Error('invalid-mastery-state');
 return r;
}
function metric(raw){
 const r=validate(raw??initial()),effectiveSamples=r.alpha+r.beta-4,mastery=r.alpha/(r.alpha+r.beta),confidence=effectiveSamples/(effectiveSamples+POLICY.confidenceSamples);
 return {mastery,confidence,effectiveSamples,samples:r.samples,independentSamples:r.independentSamples,assistedSamples:r.assistedSamples,integratedSamples:r.integratedSamples,recommendedDifficulty:r.recommendedDifficulty,dueAt:r.dueAt,reviewStep:r.reviewStep,variantDueIndex:r.wrongVariant?.afterIndex??null,weak:effectiveSamples>=2&&confidence>=.25&&mastery<POLICY.weakBelow,mastered:r.independentSamples>=4&&confidence>=.5&&mastery>=POLICY.masteredAt};
}
function distinct(v,q){
 return !v||v.questionId!==q.questionId&&v.structure!==q.structure&&(v.reasoning===null||q.reasoning===null||v.reasoning!==q.reasoning);
}
function update(raw,{correct,hintCount,conceptCount,difficulty,at,index,questionId,structure,reasoning}){
 const r=structuredClone(validate(raw??initial()));
 if(typeof correct!=='boolean'||!int(hintCount,0,100)||!int(conceptCount,1,4)||!int(difficulty,1,5)||!int(at,0,Number.MAX_SAFE_INTEGER-14*DAY)||!int(index,1,Number.MAX_SAFE_INTEGER-POLICY.variantGap)||typeof questionId!=='string'||!hex(structure)||(reasoning!==null&&!hex(reasoning)))throw Error('invalid-mastery-evidence');
 const independent=conceptCount===1&&hintCount===0,weight=(hintCount?POLICY.assistedWeight:1)*(conceptCount===1?1:POLICY.integratedWeight/conceptCount);
 r.samples++;r.independentSamples+=Number(independent);r.assistedSamples+=Number(hintCount>0);r.integratedSamples+=Number(conceptCount>1);
 if(correct)r.alpha+=weight;else r.beta+=weight;
 // Only comparable, independent results at the recommendation level steer it.
 // Reset the window after every decision; no consecutive single-result flips.
 if(independent&&difficulty===r.recommendedDifficulty){
  r.window.push(correct);
  if(r.window.length===POLICY.window){
   const accuracy=r.window.filter(Boolean).length/POLICY.window;
   r.recommendedDifficulty=Math.max(1,Math.min(5,r.recommendedDifficulty+(accuracy>=POLICY.raiseAt?1:accuracy<=POLICY.lowerAt?-1:0)));
   r.window=[];
  }
 }
 if(!correct){
  // Multi-concept failures are ambiguous: diagnose with distinct single-concept
  // items rather than declaring every implicated skill independently wrong.
  r.reviewStep=0;r.dueAt=at+DAY;
  r.wrongVariant={questionId,structure,reasoning,afterIndex:index+POLICY.variantGap};
 }else{
  if(independent&&r.wrongVariant&&index>r.wrongVariant.afterIndex&&distinct(r.wrongVariant,{questionId,structure,reasoning}))r.wrongVariant=null;
  if(r.dueAt===null)r.dueAt=at+DAY;
  else if(independent&&at>=r.dueAt){r.reviewStep=Math.min(3,r.reviewStep+1);r.dueAt=at+POLICY.intervalDays[r.reviewStep]*DAY;}
  // Early and assisted successes never postpone an already scheduled review.
 }
 return validate(r);
}
function progress(scope,state,now){
 const concepts=scope.conceptVersions.map(c=>{
  const r=state.rows[c.conceptId]??{},v=metric(r.learning);
  return {conceptId:c.conceptId,conceptRevision:c.revision,...v,presentedCount:r.presentedCount??0,attemptedCount:r.attemptedCount??0,correctCount:r.correctCount??0,legacySamples:Math.max(0,(r.attemptedCount??0)-v.samples),reviewDue:v.dueAt!==null&&v.dueAt<=now,variantDue:v.variantDueIndex!==null&&state.validAnswers>=v.variantDueIndex};
 });
 const total=concepts.length,practiced=concepts.filter(x=>x.attemptedCount>0).length,exposed=concepts.filter(x=>x.presentedCount>0).length,mastered=concepts.filter(x=>x.mastered).length;
 return {scopeId:scope.scopeId,scopeRevision:scope.revision,validAnswers:state.validAnswers,total,practiced,exposed,mastered,coverage:total?practiced/total:0,weakCount:concepts.filter(x=>x.weak).length,dueCount:concepts.filter(x=>x.reviewDue||x.variantDue).length,concepts};
}
module.exports={DAY,POLICY,initial,metric,update,progress,distinct};
