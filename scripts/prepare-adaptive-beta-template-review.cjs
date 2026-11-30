#!/usr/bin/env node
'use strict';
// Offline review preparation only. No model, HTTP, database or approval.
const {createHash}=require('node:crypto');
const Supply=require('../adaptive-learning-engine-beta-supply.cjs');
const Knowledge=require('../adaptive-learning-engine-beta-knowledge.cjs');
const provenance=require('../curriculum-data/human-reference-provenance.json');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const selections=[
 {grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'},
 {grade:'高中二年級',subject:'物理',bookId:'chwa-115-physics-i'},
 {grade:'高中二年級',subject:'化學',bookId:'longteng-108-chemistry-ii'}
];
function prepare({batch,role}={}){
 if(typeof batch!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(batch)||!['blind','custodian'].includes(role))throw Error('invalid review packet options');
 const graphs=selections.map(selection=>({selection,graph:Knowledge.previewKnowledge(selection)}));
 const items=Supply.templateIds.map(templateId=>{
  const meta=Supply.describeTemplate(templateId),seed=hash(['stage25-review-packet-v1',batch,templateId]),draft=Supply.instantiate(templateId,seed);
  const bindings=graphs.flatMap(({selection,graph})=>graph.concepts.filter(n=>n.level==='skill'&&n.kind===meta.kind&&n.key===meta.key&&n.assessmentModes.includes(meta.mode)).map(n=>({selection,conceptId:n.id,conceptName:n.name,descriptorHash:n.descriptorHash,status:n.status})));
  const sampleHash=hash([templateId,Supply.VERSION,seed,draft,bindings]);
  const publicFields={sampleHash,stem:draft.stem,type:draft.type,options:draft.options,scopeCandidates:bindings.map(({selection,conceptId,conceptName,status})=>({selection,conceptId,conceptName,status})),assessmentMode:meta.mode,difficulty:meta.difficulty,status:'pending-independent-review'};
  return role==='blind'?publicFields:{...publicFields,templateId,templateVersion:Supply.VERSION,seed,answer:draft.answer,solution:draft.solution,structureFingerprint:draft.structureFingerprint,scopeCandidates:bindings,requiredEvidence:['independent textbook TOC and concept boundary','question rights and delivery permission','independent deterministic, blind and quality review','trusted governance authorization','current scope and provider suitability']};
 });
 return {schema:1,mode:'offline-review-only',role,sourceKind:'project-parametric-candidate',humanOriginal:false,repositoryHumanApprovalRecords:provenance.schema===1&&Array.isArray(provenance.approvals)?provenance.approvals.length:null,usableForDelivery:false,usableForGeneration:false,releaseApproved:false,items};
}
if(require.main===module){
 try{const [role,batch,...extra]=process.argv.slice(2);if(extra.length)throw Error('invalid arguments');console.log(JSON.stringify(prepare({role,batch}),null,2));}
 catch{console.error('Usage: node scripts/prepare-adaptive-beta-template-review.cjs blind|custodian <batch-id>');process.exitCode=2;}
}
module.exports={prepare};
