'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {grade}=require('../adaptive-learning-engine-beta-grading.cjs');
const base={schemaVersion:1,createdAt:1,questionId:'q',language:'zh-TW',stem:'題幹',solution:'解析',conceptIds:['c'],primaryConceptId:'c',assessmentMode:'calculate',difficulty:2,prerequisiteSkills:[],sourceKind:'verified_original_no_reference',referenceIds:[],structureFingerprint:'a'.repeat(64),validationStatus:'approved',generatorVersion:'g',validatorVersion:'v',scopeCompatibility:[{editionId:'e',concepts:[{conceptId:'c',revision:1}]}],revision:1};
test('stage21 grading single multiple numeric and strict input',()=>{
 const single={...base,type:'single',options:['A','B'],answer:{indices:[1]}};
 a.equal(grade(single,{indices:[1]}).correct,true);a.equal(grade(single,{indices:[0]}).correct,false);a.throws(()=>grade(single,{indices:[0,1]}));
 const multi={...single,type:'multiple',options:['A','B','C'],answer:{indices:[0,2]}};
 a.deepEqual(grade(multi,{indices:[2,0]}),{normalized:{indices:[0,2]},correct:true});a.equal(grade(multi,{indices:[0]}).correct,false);a.throws(()=>grade(multi,{indices:[0,0]}));
 const numeric={...base,type:'numeric',options:[],answer:{value:10,tolerance:0.25,unit:'m'}};
 a.equal(grade(numeric,{value:10.25,unit:'m'}).correct,true);a.equal(grade(numeric,{value:10.26,unit:'m'}).correct,false);a.equal(grade(numeric,{value:10,unit:'cm'}).correct,false);a.throws(()=>grade(numeric,{value:'10',unit:'m'}));a.throws(()=>grade(numeric,{value:Infinity,unit:'m'}));
});
