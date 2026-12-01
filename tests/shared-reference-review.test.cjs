'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {build,makeWorklist}=require('../scripts/prepare-shared-reference-review.cjs');
test('shared worklist reuses existing source inventory without promoting or copying questions',()=>{
 const r=build();assert.equal(r.status,'offline-review-only');assert.deepEqual(r.sharedModes,['focused','adaptive']);assert.ok(r.candidates.length>0);assert.ok(r.candidates.some(x=>x.hasDraft));assert.equal(r.counts.adaptiveApproved,0);
 for(const row of [...r.candidates,...r.reviewed,...r.oldLeads]){assert.equal(row.usableForAdaptiveGeneration,false);for(const key of ['question','originalQuestion','correct','wrong','options','officialAnswerMarks','design'])assert.equal(Object.hasOwn(row,key),false);}
});
test('existing focused approval is a shared review lead, not adaptive authorization',()=>{
 const row={id:'r',file:'question-references/a/b/c.json',referenceHash:'h',status:'eligible',classification:'verified-human-original'};
 const a={referenceId:'r',referenceHash:'h',file:row.file,sourceTitle:'Example',originalSourceUrl:'https://example.edu.tw/example'};
 const r=makeWorklist({errors:[],rows:[row]},{approvals:[a]},[]);
 assert.equal(r.counts.focusedApproved,1);assert.equal(r.reviewed[0].adaptiveStatus,'needs-signed-scope-and-reuse-review');assert.equal(r.reviewed[0].usableForAdaptiveGeneration,false);
 assert.throws(()=>makeWorklist({errors:['invalid'],rows:[]},{approvals:[]},[]),/audit failed/);
 assert.throws(()=>makeWorklist({errors:[],rows:[row]},{approvals:[]},[]),/approval mismatch/);
});
