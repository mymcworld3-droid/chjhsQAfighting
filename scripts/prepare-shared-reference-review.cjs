'use strict';
// Offline, metadata-only handoff from focused reference inventory to the
// existing adaptive signed reference-catalog review workflow. Never a live
// generation source, never a new approval or an automatic signature.
const fs=require('node:fs'),path=require('node:path');
const {audit}=require('./audit-human-reference-provenance.cjs');
const {buildQueue,sourceOverrides}=require('./prepare-human-reference-review.cjs');
const ROOT=path.join(__dirname,'..');
function makeWorklist(report,registry,batches){
 if(report.errors.length)throw Error('focused reference audit failed');
 const queue=buildQueue(batches);
 const sources=new Map(),records=new Map();
 for(const [,batch] of batches){
  for(const s of batch.sources||[])sources.set(s.id,sourceOverrides(s));
  for(const r of batch.records||[])records.set(r.id,{record:r,hasDraft:!!r.originalQuestion,answerRechecked:false});
  for(const u of batch.upgrades||[]){const x=records.get(u.id);if(x)x.hasDraft=true;}
  for(const a of batch.answerRechecks||[]){const x=records.get(a.id);if(x&&a.match===true)x.answerRechecked=true;}
 }
 const byHash=new Map(registry.approvals.map(x=>[x.referenceHash,x]));
 const reviewed=report.rows.filter(r=>r.status==='eligible'&&r.classification==='verified-human-original').map(r=>{
  const a=byHash.get(r.referenceHash);if(!a||a.referenceId!==r.id||a.file!==r.file)throw Error('approval mismatch');
  return {referenceId:r.id,file:r.file,referenceHash:r.referenceHash,sourceTitle:a.sourceTitle,sourceInstitution:a.sourceAuthorOrInstitution,originalSourceUrl:a.originalSourceUrl,locator:a.originalQuestionNumberOrLocator,rightsBasis:a.rightsBasis,focusedStatus:'approved',adaptiveStatus:'needs-signed-scope-and-reuse-review',usableForAdaptiveGeneration:false};
 });
 const candidates=[...records.values()].map(({record:r,hasDraft,answerRechecked})=>{
  const s=sources.get(r.sourceId);if(!s)throw Error('unknown source');
  return {id:r.id,subject:s.subject,sourceId:r.sourceId,sourceTitle:s.title,sourceInstitution:s.institution,originalSourceUrl:s.originalSourceUrl,officialAnswerUrl:s.officialAnswerUrl||null,locator:r.originalQuestionNumberOrLocator,conceptTags:Array.isArray(r.conceptTags)?r.conceptTags:[],questionType:r.originalQuestionType,hasDraft,answerRechecked,focusedStatus:'pending-human-review',adaptiveStatus:'pending-human-review',usableForAdaptiveGeneration:false};
 }).sort((a,b)=>Number(b.hasDraft)-Number(a.hasDraft)||Number(b.answerRechecked)-Number(a.answerRechecked)||a.id.localeCompare(b.id));
 const oldLeads=report.rows.filter(r=>r.status!=='eligible'&&['exam-claimed-unverified','other-human-source-claimed-unverified'].includes(r.classification)).map(r=>({referenceId:r.id,file:r.file,referenceHash:r.referenceHash,classification:r.classification,focusedStatus:'quarantined',adaptiveStatus:'needs-original-source-review',usableForAdaptiveGeneration:false}));
 return {schema:1,status:'offline-review-only',sharedModes:['focused','adaptive'],counts:{focusedApproved:reviewed.length,originalCandidates:candidates.length,completeDrafts:candidates.filter(r=>r.hasDraft).length,legacySourceLeads:oldLeads.length,adaptiveApproved:0},reviewed,candidates,oldLeads,sourceInventoryCounts:queue.counts};
}
function build(root=ROOT){
 const registry=JSON.parse(fs.readFileSync(path.join(root,'curriculum-data/human-reference-provenance.json'),'utf8'));
 const dir=path.join(root,'docs/reference-candidates');
 const batches=fs.readdirSync(dir).filter(f=>/^high-school-2-batch-\d+\.json$/.test(f)).map(f=>[Number(f.match(/(\d+)\.json$/)[1]),JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))]).sort((a,b)=>a[0]-b[0]);
 return makeWorklist(audit(root),registry,batches);
}
if(require.main===module){const report=build(),out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report.counts));}
module.exports={build,makeWorklist};
