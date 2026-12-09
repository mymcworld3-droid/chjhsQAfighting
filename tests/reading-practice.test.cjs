'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Scope=require('../public/cultivation/reading-scope.js'),R=require('../reading-practice.cjs');
test('language selections collapse by subject and grade, leaving other disciplines untouched',()=>{
 const math={path:'數學/高中二年級/南一',detail:'平面向量',sub_topics:['內積']};
 const rows=Scope.normalizeUnits([{path:'國文/高中二年級/南一',detail:'課文一'},{path:'國文/高中二年級/翰林',detail:'課文二'},{path:'英文/國中二年級/康軒',detail:'文法'},math]);
 assert.deepEqual(rows,[Scope.unit('國文','高中二年級'),Scope.unit('英文','國中二年級'),math]);
 assert.equal(Scope.grade('高中二年級'),11);
});
test('every original grade-band starter has three independent, labeled reading questions and exact article evidence',()=>{
 for(const subject of ['國文','英文'])for(let grade=1;grade<=12;grade++){
   const set=R.seed(subject,Scope.name(grade),'medium');
   assert.equal(set.rows.length,3);
   assert.equal(new Set(set.rows.map(q=>q.q.split('\n\n').slice(0,-1).join('\n\n'))).size,1);
   assert.equal(new Set(set.rows.map(q=>q.template_id)).size,3);
   for(const q of set.rows){assert.equal(q.wrong.length,3);assert.equal(q.subject,subject);assert.equal(q.sub_topic,'閱讀理解');assert.ok(q.exp.includes('原文依據：'));assert.ok(Scope.readingId(q.template_id));}
 }
});
test('ordinary reading returns one original set without an AI call, resumes at unanswered members and never repeats a known stem',async()=>{
 let calls=0;const service=R.createService({generateJSON:async()=>{calls++;throw Error('offline')}});
 const args={subject:'英文',level:'高中二年級',difficulty:'medium',group:true};
 const rows=await service.pick(args);assert.equal(rows.length,3);
 const more=await service.pick({...args,history:[rows[0].q],historyMeta:[{template_id:rows[0].template_id}]});
 assert.deepEqual(more,rows.slice(1));assert.equal(calls,0);
 await assert.rejects(service.pick({...args,history:rows.map(q=>q.q)}),/暫無新題/);assert.equal(calls,1);
});
test('all three reading questions are distinct in the browser queue and history despite identical passages',async()=>{
 const {createSoloQuestionCache}=await import('../public/solo-question-cache.js');
 const cache=createSoloQuestionCache();cache.activate('u','reading');
 const rows=R.seed('國文','高中二年級','medium').rows;
 const questions=rows.map(q=>({data:{q:q.q,opts:[q.correct,...q.wrong],ans:0,exp:q.exp},meta:{template_id:q.template_id},rank:'1',badge:'閱讀',soloProof:'test-signed'}));
 for(const q of questions)assert.equal(cache.append(q),true);
 assert.equal(cache.append(questions[0]),false);
 for(let i=0;i<3;i++){assert.equal(cache.takeNext().meta.template_id,questions[i].meta.template_id);cache.consumeActive({remember:true});}
 assert.equal(cache.getHistory().length,3);assert.equal(cache.append(questions[1]),false);
});
test('different publishers do not obstruct common language reading scope',()=>{
 const Shared=require('../sparring-shared-scope.cjs');
 const a={mode:'focused',level:'高中二年級',units:[{path:'國文/高中二年級/南一',detail:'第一課',sub_topics:[]}]};
 const b={mode:'focused',level:'高中一年級',units:[{path:'國文/高中一年級/翰林',detail:'第二課',sub_topics:[]}]};
 assert.deepEqual(Shared.intersect(a,b).units[0],{...Scope.unit('國文','高中一年級'),sharedExclusions:[]});
});
