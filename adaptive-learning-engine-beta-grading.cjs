'use strict';
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const invalid=()=>{throw Object.assign(Error('study-answer-invalid'),{code:'study-answer-invalid',status:400});};
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
// No coercion, partial credit, client-supplied score or client-supplied key.
function grade(question,submission){
 const q=C.validate('question',question);
 if(q.validationStatus!=='approved')invalid();
 if(q.type==='numeric'){
  if(!exact(submission,['value','unit'])||typeof submission.value!=='number'||!Number.isFinite(submission.value)||Math.abs(submission.value)>1e100||typeof submission.unit!=='string'||submission.unit.length>80)invalid();
  const normalized={value:submission.value===0?0:submission.value,unit:submission.unit.trim()};
  return {normalized,correct:normalized.unit===q.answer.unit.trim()&&Math.abs(normalized.value-q.answer.value)<=q.answer.tolerance};
 }
 if(!exact(submission,['indices'])||!Array.isArray(submission.indices)||!submission.indices.length||submission.indices.length>q.options.length||new Set(submission.indices).size!==submission.indices.length||!submission.indices.every(i=>Number.isInteger(i)&&i>=0&&i<q.options.length)||(q.type==='single'&&submission.indices.length!==1))invalid();
 const indices=[...submission.indices].sort((a,b)=>a-b);
 return {normalized:{indices},correct:indices.length===q.answer.indices.length&&indices.every(i=>q.answer.indices.includes(i))};
}
module.exports={grade};
