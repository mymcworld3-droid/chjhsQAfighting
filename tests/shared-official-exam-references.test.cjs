'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../shared-official-exam-references.cjs');
test('existing official original file records are reused without human approval or content mutation',()=>{
 const rows=S.load();assert.ok(rows.length>0);assert.ok(rows.every(r=>r.humanApproved===false&&r.sourceStatus==='official-source-and-answer-checked'&&r.file.startsWith('docs/reference-candidates/')));
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 const r=rows[0],type=r.type==='single-choice'?'single':'multiple';
 const target={book:{grade:r.grade,subject:r.subject},node:{id:'leaf',name:r.tags[0],status:'verified'},parent:{status:'verified'}};
 const h=S.hintsFor([target],type,rows);assert.ok(h.length);assert.deepEqual(Object.keys(h[0]),['conceptId','observedQuestionType','officialExampleCount']);
 assert.equal(S.hintsFor([{...target,node:{...target.node,name:'not a matching topic'}}],type,rows).length,0);
 assert.equal(S.hintsFor([{...target,book:{...target.book,grade:'高中三年級'}}],type,rows).length,0);
 assert.equal(S.hintsFor([{...target,node:{...target.node,status:'uncertain'}}],type,rows).length,0);
});
test('unverified sources, malformed answers and missing diagram cannot enter the local official corpus',()=>{
 const u='https://www.ceec.edu.tw/example.pdf';
 const source={id:'s',institution:'大學入學考試中心',subject:'數學',originalSourceUrl:u,officialAnswerUrl:u};
 const row={id:'r',sourceId:'s',originalQuestionType:'single-choice',conceptTags:['平面向量'],originalQuestion:{q:'完整文字',options:[{label:'A',text:'甲'},{label:'B',text:'乙'}]},officialAnswerMarks:['A'],transcriptionStatus:'draft-original-page-screenshot',evidence:{question:'original-page-screenshot',answer:'official-answer-screenshot'}};
 const build=(r,s=source)=>S.compile([['docs/reference-candidates/fixture.json',{sources:[s],records:[r]}]]);
 assert.equal(build(row).length,1);
 assert.equal(build(row,{...source,institution:'未知'}).length,0);
 assert.equal(build({...row,officialAnswerMarks:['C']}).length,0);
 assert.equal(build({...row,originalQuestion:{...row.originalQuestion,q:'如圖所示'}}).length,0);
 assert.equal(build({...row,evidence:{}}).length,0);
});
