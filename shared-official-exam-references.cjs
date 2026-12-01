'use strict';
// User-authorized reuse of existing official examination source files.
// This is local educational metadata, NOT a signed reference approval.
// No source text, answer, URLs, personal data or claimed rights reach a model.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const norm=x=>String(x??'').normalize('NFKC').replace(/\s+/gu,'');
const official=x=>{try{const u=new URL(x);return u.protocol==='https:'&&u.hostname==='www.ceec.edu.tw'&&!u.username&&!u.password&&!u.port;}catch{return false;}};
const label=x=>typeof x==='string'&&x.length<=80&&/^[\p{L}\p{N}（）()、・．－\- /ⅠⅡⅢⅣⅤ]+$/u.test(x)&&!/\d{6,}/.test(x);
function compile(batches){
 const sources=new Map(),records=new Map(),visual=new Set(),answers=new Map();
 for(const [file,b] of batches){
  for(const s of b.sources||[])sources.set(s.id,s);
  for(const r of b.records||[])records.set(r.id,{...r,file});
  for(const u of b.upgrades||[]){if(records.has(u.id))records.set(u.id,{...records.get(u.id),...u,file});}
  for(const v of b.draftReviewChecks||[])if(v.method==='visual comparison of question page and official answer screenshot'&&official(v.originalSourceUrl)&&Number.isInteger(v.questionPdfPage)&&Number.isInteger(v.answerPdfPage))visual.add(v.id);
  for(const a of b.answerRechecks||[])if(a.match===true&&official(a.officialAnswerUrl)&&Array.isArray(a.observedMarks))answers.set(a.id,a.observedMarks);
 }
 const result=[];
 for(const r of records.values()){
  const s=sources.get(r.sourceId),q=r.originalQuestion;
  if(!s||s.institution!=='大學入學考試中心'||!official(s.originalSourceUrl)||!official(r.originalSourceUrl||s.originalSourceUrl)||!official(r.officialAnswerUrl||s.officialAnswerUrl)||!q||typeof q.q!=='string'||!q.q.trim()||!Array.isArray(q.options)||q.options.length<2||q.options.length>5||!['single-choice','multiple-choice'].includes(r.originalQuestionType))continue;
  const opts=q.options.map(x=>x?.label),marks=r.officialAnswerMarks;
  if(new Set(opts).size!==opts.length||q.options.some(x=>typeof x?.label!=='string'||typeof x?.text!=='string'||!x.text.trim())||!Array.isArray(marks)||!marks.length||new Set(marks).size!==marks.length||!marks.every(x=>opts.includes(x))||(r.originalQuestionType==='single-choice'&&marks.length!==1))continue;
  const evidence=r.evidence||{};
  const page=visual.has(r.id)||(/screenshot/i.test(r.transcriptionStatus||'')&&!/unavailable|missing/i.test(r.transcriptionStatus||'')&&/screenshot/i.test(evidence.question||''));
  const answer=visual.has(r.id)||(/official-answer-(?:screenshot|text-layer)/i.test(evidence.answer||''))||hash(answers.get(r.id)??[])===hash(marks);
  if(!page||!answer)continue;
  // An original diagram, table without data, or incomplete shared stem must
  // never be inferred. Restrict this initial corpus to standalone text.
  if(q.sharedStem||q.figure||q.image||q.asset||/如[圖图]|[下上附見][圖图表]|[圖图]\s*\d|表\s*\d|題組|上題|前題/u.test(q.q)||q.options.some(x=>/如[圖图]|[圖图]\s*\d|原圖|缺圖/u.test(x.text)))continue;
  if((r.flags||[]).some(x=>/missing[- ]?(?:figure|image|stem|material)|缺圖|缺少圖|原圖未|原圖實體|待補圖|待轉錄|incomplete/i.test(x)))continue;
  const tags=(r.conceptTags||[]).filter(label);if(!tags.length)continue;
  result.push({id:r.id,file:r.file,subject:s.subject,grade:'高中二年級',tags,type:r.originalQuestionType,sourceUrl:r.originalSourceUrl||s.originalSourceUrl,answerUrl:r.officialAnswerUrl||s.officialAnswerUrl,locator:r.originalQuestionNumberOrLocator,sourceStatus:'official-source-and-answer-checked',humanApproved:false,question:q,answerMarks:marks,contentHash:hash([q,marks])});
 }
 return result.sort((a,b)=>a.id.localeCompare(b.id));
}
let bank;
function load(){
 if(bank)return bank;
 const dir=path.join(__dirname,'docs/reference-candidates');
 const batches=fs.readdirSync(dir).filter(f=>/^high-school-2-batch-\d+\.json$/.test(f)).sort((a,b)=>Number(a.match(/\d+/g).at(-1))-Number(b.match(/\d+/g).at(-1))).map(f=>['docs/reference-candidates/'+f,JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))]);
 bank=compile(batches);return bank;
}
// Exact leaf match only. Parent/other tags cannot broaden a selected scope.
// Only the selected curriculum name and observed question format are passed
// to the AI, never the stored exam question or answer.
function hintsFor(targets,questionType,rows=load()){
 const result=[];
 for(const t of targets){
  if(t.book?.grade!=='高中二年級'||t.node?.status!=='verified'||t.parent?.status!=='verified')continue;
  const subject=t.book.subject?.startsWith('數學')?'數學':t.book.subject;
  const names=new Set([t.node.name,...(t.node.aliases||[])].map(norm));
  const type={single:'single-choice',multiple:'multiple-choice'}[questionType];if(!type)continue;
  const matches=rows.filter(r=>r.grade===t.book.grade&&r.subject===subject&&r.type===type&&r.tags.some(x=>names.has(norm(x))));
  if(matches.length)result.push({conceptId:t.node.id,observedQuestionType:type,officialExampleCount:Math.min(3,matches.length)});
 }
 return result;
}
module.exports={compile,load,hintsFor};
