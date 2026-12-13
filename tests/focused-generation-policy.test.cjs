'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const P=require('../focused-generation-policy.cjs'),{createQuizTaskPlan}=require('../quiz-generation-tasks.cjs');
const ctx={regularSolo:true,adaptiveContext:{uid:'test',user:{gameSettings:{sourceMode:'focused'}}},subject:'數學',env:{}};
test('new policy is scoped to authenticated ordinary focused practice',()=>{
 assert.equal(P.enabled(ctx),true);
 for(const x of [{regularSolo:false},{correction:{}},{extension:true},{env:{FOCUSED_GENERATION_V2:'0'}},{adaptiveContext:null},{adaptiveContext:{...ctx.adaptiveContext,uid:''}},{adaptiveContext:{...ctx.adaptiveContext,user:{gameSettings:{sourceMode:'random'}}}},{subject:'unknown'}])assert.equal(P.enabled({...ctx,...x}),false);
});
test('subject strategies allow creativity without hard step caps',()=>{
 for(const subject of ['國文','英文','數學','物理','化學','生物','歷史','地理','公民','地科'])assert.ok(P.SUBJECTS[subject]);
 assert.match(P.depth('數學','hard').steps,/無固定上限/);
 assert.match(P.depth('英文','hard').instruction,/不必遵循固定分級/);
 assert.match(P.guidance('物理',{concept:'核心',name:'考法',id:'f',difficulty:'hard'},'challenge',{topic:'範圍'},'s'),/保持指定位置/);
});
test('open task accepts genuinely new form but still checks task identity, legacy remains strict',()=>{
 const options={difficulty:'easy',targetForm:'direct-application',batchId:'test'};
 const v2=createQuizTaskPlan({...options,openForm:true}),old=createQuizTaskPlan(options);
 const data={generation_task_id:v2.get(0).id,question_form:'novel-geometry-argument',reasoning_steps:8};
 assert.equal(v2.validate(data,0),true);assert.throws(()=>old.validate(data,0));
 assert.throws(()=>v2.validate({...data,generation_task_id:'bad'},0));
 assert.throws(()=>v2.validate({...data,question_form:'<script>'},0));
 assert.match(v2.prompt('base',0),/不規定題型/);
 assert.match(old.prompt('base',0),/任務分工不得擴張範圍或增加推理步數/);
});
test('blind review uses a shuffled option view without answer field and fails closed',()=>{
 const raw={correct:'A',wrong:['B','C','D'],exp:'private answer'};
 const b=P.blindCase(raw,()=>0);
 assert.notEqual(b.correctIndex,0);assert.equal(b.choices[b.correctIndex].text,'A');
 assert.equal(b.choices.some(x=>Object.hasOwn(x,'correct')),false);
 assert.doesNotThrow(()=>P.assertBlind({solvable:true,validIndices:[b.correctIndex],reason:'proof'},b.correctIndex));
 for(const x of [{solvable:false,validIndices:[b.correctIndex],reason:'x'},{solvable:true,validIndices:[b.correctIndex,0],reason:'x'},{solvable:true,validIndices:[0],reason:'x'}])assert.throws(()=>P.assertBlind(x,b.correctIndex));
});
test('server isolates bank/spare versions and requires review for focused v2',()=>{
 const s=fs.readFileSync(require.resolve('../server.js'),'utf8');
 assert.match(s,/openForm:focusedV2/);assert.match(s,/fastUnreviewed = !focusedV2/);
 assert.match(s,/bankMode:FocusedGeneration.VERSION/);assert.match(s,/FocusedGeneration.assertBlind/);
});
