'use strict';
// All actions are release-locked, owner-bound, private and server-resolved.
// A composite scope combines independent selected books; it never infers
// intervening sections or cross-volume ordering.
const {randomUUID,createHash}=require('node:crypto');
const C=require('./adaptive-learning-engine-beta-contract.cjs');
const E=require('./adaptive-learning-engine-beta-scope-editor.cjs');
const V=require('./adaptive-learning-engine-beta-scope-image.cjs');
const {betaEnabled,productionStorageConfigured}=require('./adaptive-learning-engine-beta-api.cjs');
const {createProductionStore}=require('./adaptive-learning-engine-beta-privacy.cjs');
const {createScopeParser}=require('./adaptive-learning-engine-beta-scope-parser.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {requireD1}=require('./adaptive-learning-engine-beta-store.cjs');
const PATH='/api/adaptive-learning-engine-beta/scope-inputs';
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const norm=x=>x.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validClassId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const canonicalSubject=s=>({數學A:'數學',數學B:'數學',數學甲:'數學',數學乙:'數學',地球科學:'地科',公民與社會:'公民'})[s]||s;
const subjectMatches=(book,subject)=>subject==='綜合'||canonicalSubject(book)===canonicalSubject(subject);
const isLeaf=n=>n.level==='skill'||!n.childIds.length;
function validateParts(parts){
 if(!Array.isArray(parts)||!parts.length||parts.length>8)fail('invalid-scope-parts');
 const seen=new Set();let total=0;
 for(const p of parts){
  if(!keys(p,['selection','selectedIds','exclusionText','graphHash'])||!keys(p.selection,['grade','subject','bookId'])||!C.isId(p.selection.bookId)||typeof p.selection.grade!=='string'||typeof p.selection.subject!=='string'||!Array.isArray(p.selectedIds)||p.selectedIds.some(x=>!C.isId(x))||new Set(p.selectedIds).size!==p.selectedIds.length||typeof p.exclusionText!=='string'||p.exclusionText.length>1000||!(/^[a-f0-9]{64}$/).test(p.graphHash)||seen.has(p.selection.bookId))fail('invalid-scope-parts');
  seen.add(p.selection.bookId);total+=p.selectedIds.length;
 }
 if(total>100)fail('scope-too-large');return parts;
}
// Teacher-selected points are read from current published classroom assignment
// metadata only. No question, answer, roster or personal name leaves this reader.
// Active membership, room ownership, teacher approval and assignment version
// are checked in one database transaction. Legacy untagged points remain unknown.
function createTransactionalTeacherReader({db,now=Date.now}={}){
 return async(tx,owner,ref)=>{
  if(!keys(ref,['classId','assignmentId','version'])||!validClassId(ref.classId)||!validClassId(ref.assignmentId)||!Number.isSafeInteger(ref.version)||ref.version<1)fail('invalid-teacher-assignment');
   const room=(await tx.get(db.collection('classrooms').doc(ref.classId))).data();
   if(!room||room.id!==ref.classId||room.status!=='active'||!room.members?.some(m=>m.uid===owner)||!room.assignmentIds?.includes(ref.assignmentId)||!C.isUid(room.ownerUid))fail('teacher-scope-forbidden',403);
   const assignment=(await tx.get(db.collection('classroomAssignments').doc(ref.assignmentId))).data();
   const teacher=(await tx.get(db.collection('classroomTeacherAccounts').doc(room.ownerUid))).data();
   const user=(await tx.get(db.collection('users').doc(room.ownerUid))).data();
   if(!(teacher?.status==='approved'||user?.isAdmin===true)||!assignment||assignment.classId!==room.id||assignment.id!==ref.assignmentId||assignment.teacherUid!==room.ownerUid||assignment.status!=='published'||assignment.dueAtMs&&assignment.dueAtMs<now())fail('teacher-scope-unavailable',403);
   if(assignment.version!==ref.version)fail('teacher-scope-changed',409);
   const points=[...new Set((assignment.questions||[]).flatMap(q=>Array.isArray(q.knowledge_points)?q.knowledge_points:[]).map(x=>typeof x==='string'?x:x?.name).filter(x=>typeof x==='string'&&x.trim()&&x.length<=200))];
   const explicit=assignment.adaptiveBetaScope;
   let parts=null;
   if(explicit?.schemaVersion===1){
    parts=validateParts(explicit.parts);
   }
   return {classId:ref.classId,assignmentId:ref.assignmentId,version:assignment.version,subject:assignment.subject,points,parts};
 };
}
function createTeacherReader({resolve=()=>playerRepository.resolve().db,now=Date.now}={}){
 return async(owner,ref)=>{const db=resolve();return db.runTransaction(tx=>createTransactionalTeacherReader({db,now})(tx,owner,ref));};
}
function teacherAllowed(previews,teacher){
 if(teacher.parts){
  const allowed=new Set(),unresolved=[];
  for(const p of previews){
   const part=teacher.parts.find(x=>JSON.stringify(x.selection)===JSON.stringify(p.selection));
   if(!part||part.graphHash!==p.graphHash||!subjectMatches(p.book.subject,teacher.subject))continue;
   const leaves=new Set(p.graph.concepts.filter(isLeaf).map(n=>n.id));
   for(const x of part.selectedIds){if(leaves.has(x))allowed.add(x);else unresolved.push('教師考點需重新核對');}
  }
  return {allowed,unresolved:[...new Set(unresolved)]};
 }
 const nodes=previews.filter(p=>subjectMatches(p.book.subject,teacher.subject)).flatMap(p=>p.graph.concepts.filter(isLeaf));
 const allowed=new Set(),unresolved=[];
 for(const name of teacher.points){
  const matches=nodes.filter(n=>[n.name,...n.aliases].some(s=>norm(s)===norm(name)));
  if(matches.length!==1)unresolved.push(name);else allowed.add(matches[0].id);
 }
 return {allowed,unresolved};
}
function incrementPlan(previews,parts,raw){
 if(typeof raw!=='string'||raw.length>2000||!raw.trim()||/[\u0000-\u0008\u000b-\u001f\u007f<>]/u.test(raw))fail('invalid-increment-text');
 const next=structuredClone(parts),unresolved=[];
 for(const clause of raw.split(/[，,；;。\n]+/u).map(x=>x.trim()).filter(Boolean)){
  const m=/^(新增|加入|追加|再加|排除|不考|不要考|不要|取消|刪除|移除)\s*(.+)$/u.exec(clause);
  if(!m){unresolved.push(clause);continue;}
  const matches=previews.flatMap((p,i)=>p.graph.concepts.filter(n=>[n.name,...n.aliases].some(x=>norm(x)===norm(m[2]))).map(n=>({n,i})));
  if(matches.length!==1){unresolved.push(clause);continue;}
  const {n,i}=matches[0],leafIds=n.childIds.length?n.childIds:[n.id],set=new Set(next[i].selectedIds);
  // Additions are only explicit exact leaf choices. Removing a parent removes
  // its children, but adding a broad parent requires manual selection.
  const add=['新增','加入','追加','再加'].includes(m[1]);
  if(add&&!isLeaf(n)){unresolved.push(clause);continue;}
  for(const id of leafIds)add?set.add(id):set.delete(id);
  next[i].selectedIds=[...set];
 }
 validateParts(next);
 return {parts:next,unresolved,requiresConfirmation:true,applicable:unresolved.length===0};
}
function createInputs({editor=E.createEditor(),resolveClassroom=()=>playerRepository.resolve().db,teacherReader=createTeacherReader({resolve:resolveClassroom}),now=Date.now,uuid=randomUUID}={}){
 // Use the existing class profile, not a client-supplied roster or teacher flag.
 async function classes(owner){
  const db=resolveClassroom();
  return db.runTransaction(async tx=>{
   const profile=(await tx.get(db.collection('classroomProfiles').doc(owner))).data();
   const user=(await tx.get(db.collection('users').doc(owner))).data();
   const account=(await tx.get(db.collection('classroomTeacherAccounts').doc(owner))).data();
   const rows=[];
   for(const classId of [...new Set(profile?.classIds||[])].filter(validClassId).slice(0,20)){
    const r=(await tx.get(db.collection('classrooms').doc(classId))).data();
    if(!r||r.id!==classId||r.status!=='active')continue;
    const managing=r.ownerUid===owner&&(account?.status==='approved'||user?.isAdmin===true);
    if(managing||r.members?.some(m=>m.uid===owner))rows.push({classId,name:r.name,role:managing?'teacher':'student'});
   }
   return rows;
  });
 }
 async function assignments(owner,classId){
  if(!validClassId(classId))fail('invalid-class-id');
  const db=resolveClassroom();
  return db.runTransaction(async tx=>{
   const room=(await tx.get(db.collection('classrooms').doc(classId))).data(),user=(await tx.get(db.collection('users').doc(owner))).data(),account=(await tx.get(db.collection('classroomTeacherAccounts').doc(owner))).data();
   const managing=room?.ownerUid===owner&&(account?.status==='approved'||user?.isAdmin===true);
   if(!room||room.status!=='active'||(!managing&&!room.members?.some(m=>m.uid===owner)))fail('teacher-scope-forbidden',403);
   const rows=[];
   for(const assignmentId of [...new Set(room.assignmentIds||[])].filter(validClassId).slice(-30)){
    const a=(await tx.get(db.collection('classroomAssignments').doc(assignmentId))).data();
    if(a?.id===assignmentId&&a.classId===classId&&a.teacherUid===room.ownerUid&&a.status==='published'&&(!a.dueAtMs||a.dueAtMs>=now()))rows.push({assignmentId,title:a.title,version:a.version,subject:a.subject,explicitScope:a.adaptiveBetaScope?.schemaVersion===1});
   }
   return {role:managing?'teacher':'student',assignments:rows};
  });
 }
 async function designate(owner,assignment,parts){
  if(!keys(assignment,['classId','assignmentId','version'])||!validClassId(assignment.classId)||!validClassId(assignment.assignmentId)||!Number.isSafeInteger(assignment.version)||assignment.version<1)fail('invalid-teacher-assignment');
  const p=await previews(parts),selected=[];
  for(const [i,part] of parts.entries()){
   if(!part.selectedIds.length)continue;
   const v=await editor.save({append:async(k,v)=>v},owner,{scopeId:null,expectedRevision:0,...part});
   if(v.editor.unresolvedExclusions.length)fail('teacher-exclusion-unresolved',409);
   if(v.editor.selectedIds.length)selected.push({selection:part.selection,selectedIds:v.editor.selectedIds,exclusionText:v.editor.exclusionText,graphHash:part.graphHash});
  }
  if(!selected.length)fail('empty-teacher-scope');
  const db=resolveClassroom();requireD1(db);
  return db.runTransaction(async tx=>{
   const room=(await tx.get(db.collection('classrooms').doc(assignment.classId))).data();
   const user=(await tx.get(db.collection('users').doc(owner))).data(),account=(await tx.get(db.collection('classroomTeacherAccounts').doc(owner))).data();
   if(!room||room.status!=='active'||room.ownerUid!==owner||!(account?.status==='approved'||user?.isAdmin===true)||!room.assignmentIds?.includes(assignment.assignmentId))fail('teacher-scope-forbidden',403);
   const ref=db.collection('classroomAssignments').doc(assignment.assignmentId),a=(await tx.get(ref)).data();
   if(!a||a.classId!==assignment.classId||a.teacherUid!==owner||a.status!=='published'||a.dueAtMs&&a.dueAtMs<now())fail('teacher-scope-unavailable',403);
   if(a.version!==assignment.version)fail('teacher-scope-changed',409);
   if(p.some(x=>!subjectMatches(x.book.subject,a.subject)))fail('teacher-subject-mismatch',409);
   const version=a.version+1;
   // Preserve the assignment questions and submissions. Only teacher-selected
   // private scope metadata changes; no automatic curriculum verification.
   tx.update(ref,{adaptiveBetaScope:{schemaVersion:1,parts:selected},version,updatedAtMs:now()});
   return {classId:assignment.classId,assignmentId:assignment.assignmentId,version,partCount:selected.length};
  });
 }
 async function previews(parts){
  validateParts(parts);const out=[];
  for(const p of parts){
   const v=await editor.preview(p.selection);
   if(v.graphHash!==p.graphHash)fail('scope-graph-changed',409);
   const nodes=new Set(v.graph.concepts.filter(isLeaf).map(n=>n.id));
   if(p.selectedIds.some(x=>!nodes.has(x)))fail('unknown-or-nonleaf-concept');
   out.push(v);
  }
  const all=parts.flatMap(x=>x.selectedIds);
  if(new Set(all).size!==all.length)fail('duplicate-scope-concept');
  return out;
 }
 async function save(session,owner,b){
  if(!keys(b,['scopeId','expectedRevision','parts','teacher'])||!(b.scopeId===null||C.isId(b.scopeId))||!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||(b.scopeId===null)!==(b.expectedRevision===0))fail('invalid-composite-save');
  const current=b.scopeId?await session.read('scope',b.scopeId):null;
  if(b.scopeId&&(!current?.bundle||current.revision!==b.expectedRevision))fail('stale-scope-revision',409);
  if(current?.bundle?.teacher&&JSON.stringify(current.bundle.teacher)!==JSON.stringify(b.teacher))fail('teacher-scope-fixed',409);
  const p=await previews(b.parts),teacher=b.teacher===null?null:await teacherReader(owner,b.teacher);
  const restriction=teacher?teacherAllowed(p,teacher):null;
  if(restriction&&b.parts.some(x=>x.selectedIds.some(id=>!restriction.allowed.has(id))))fail('outside-teacher-scope',409);
  const values=[],validated=[];
  for(const [i,original] of b.parts.entries()){
   const inherited=teacher?.parts?.find(x=>JSON.stringify(x.selection)===JSON.stringify(original.selection))?.exclusionText||'';
   const exclusionText=[...new Set([inherited,original.exclusionText].filter(Boolean).flatMap(x=>x.split(/[、，,；;。\n]+/u).map(x=>x.trim()).filter(Boolean)))].join('；');
   const part={...original,exclusionText};
   if(!part.selectedIds.length){values.push({...part,unresolvedExclusions:E.exclusions(p[i].graph,exclusionText,[]).unresolved});continue;}
   // Reuse the stage 7 evidence, natural exclusion, and leaf checks without
   // writing intermediate scopes; only the final composite is committed.
   const v=await editor.save({append:async(kind,value)=>value},owner,{scopeId:null,expectedRevision:0,...part});
   values.push(v.editor);validated.push(v);
  }
  if(!b.scopeId&&!values.some(x=>x.selectedIds.length))fail('empty-new-scope');
  const pending=values.some(x=>x.unresolvedExclusions.length)||!!restriction?.unresolved.length;
  const confirmed=pending?[]:validated.flatMap(v=>v.confirmedConceptIds);
  const selectedCount=values.reduce((n,p)=>n+p.selectedIds.length,0);
  const scope=C.validate('scope',{schemaVersion:C.VERSION,createdAt:now(),ownerId:owner,scopeId:b.scopeId||uuid(),revision:b.expectedRevision+1,confirmedConceptIds:confirmed,conceptVersions:pending?[]:validated.flatMap(v=>v.conceptVersions),assessmentModes:pending?[]:[...new Set(validated.flatMap(v=>v.assessmentModes))],personalExclusions:validated.flatMap(v=>v.personalExclusions),editionIds:pending?[]:[...new Set(validated.flatMap(v=>v.editionIds))],resolutionStatus:confirmed.length?(confirmed.length===selectedCount?'confirmed':'partial'):'draft',rawInput:p.map(v=>[v.book.grade,v.book.subject,v.book.publisher,v.book.bookLabel||v.book.term].join(' ')).join('；').slice(0,2000),locale:'zh-TW',bundle:{parts:values,teacher:b.teacher,teacherUnresolved:restriction?.unresolved||[]}});
  // Recheck assignment version and authority just before the immutable write.
  if(teacher){const check=await teacherReader(owner,b.teacher);if(hash(check)!==hash(teacher))fail('teacher-scope-changed',409);}
  return session.append('scope',scope);
 }
 async function undo(session,owner,{scopeId,expectedRevision}){
  if(!C.isId(scopeId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<2)fail('no-previous-scope');
  const current=await session.read('scope',scopeId);
  if(!current?.bundle||current.revision!==expectedRevision)fail('stale-scope-revision',409);
  const old=await session.readScopeRevision(scopeId,expectedRevision-1);
  if(!old?.bundle)fail('no-previous-composite-scope',409);
  return save(session,owner,{scopeId,expectedRevision,teacher:old.bundle.teacher,parts:old.bundle.parts.map(({unresolvedExclusions,...p})=>p)});
 }
 return {save,undo,previews,classes,assignments,designate,increment:async(parts,raw)=>incrementPlan(await previews(parts),parts,raw),teacher:teacherReader};
}
function createHandler({env=process.env,verify=req=>require('./raid-question-ticket.cjs').verifyMainIdentity(req),storeFactory=()=>createProductionStore({env,verify}),inputs=createInputs({editor:require('./adaptive-learning-engine-beta-trusted-registry.cjs').productionEditor(env),resolveClassroom:()=>require('./server-repositories.cjs').playerRepository.resolve({env}).db}),vision=V.createVision(),parse=createScopeParser()}={}){
 return async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!betaEnabled(env))return res.status(404).json({ok:false,error:'beta-disabled'});
  try{
   const owner=await verify(req);if(!C.isUid(owner))fail('authentication-required',401);
   if(!betaEnabled(env))fail('beta-disabled',404);
   const b=req.body;if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>(b.action==='image'?2800000:35000))fail('invalid-request');
   let result;
   if(env.NODE_ENV==='production'&&['classes','assignments','designate','teacher'].includes(b.action)&&!productionStorageConfigured(env))fail('beta-storage-not-configured',503);
   if(keys(b,['action','image','consent'])&&b.action==='image')result={draft:await vision({image:b.image,consent:b.consent})};
   else if(keys(b,['action','text'])&&b.action==='parse')result={draft:await parse(b.text)};
   else if(keys(b,['action','parts','text'])&&b.action==='increment')result={plan:await inputs.increment(b.parts,b.text)};
   else if(keys(b,['action'])&&b.action==='classes')result={classes:await inputs.classes(owner)};
   else if(keys(b,['action','classId'])&&b.action==='assignments')result=await inputs.assignments(owner,b.classId);
   else if(keys(b,['action','assignment','parts'])&&b.action==='designate')result={assignment:await inputs.designate(owner,b.assignment,b.parts)};
   else if(keys(b,['action','assignment'])&&b.action==='teacher')result={teacher:await inputs.teacher(owner,b.assignment)};
   else{
    const session=await storeFactory().forRequest(req);
    if(keys(b,['action','scope'])&&b.action==='save')result={scope:await inputs.save(session,owner,b.scope)};
    else if(keys(b,['action','scopeId','expectedRevision'])&&b.action==='undo')result={scope:await inputs.undo(session,owner,b)};
    else if(keys(b,['action','scopeId','expectedRevision'])&&b.action==='wrong')result=await session.wrongConcepts(b.scopeId,b.expectedRevision);
    else fail('invalid-request');
   }
   if(await verify(req)!==owner||!betaEnabled(env))fail('identity-or-gate-changed',403);
   return res.json({ok:true,...result});
  }catch(e){
   const status=[400,401,403,404,409,429,503].includes(e?.status)?e.status:503;
   return res.status(status).json({ok:false,error:typeof e?.code==='string'&&/^[a-z][a-z0-9-]{0,60}$/.test(e.code)?e.code:'scope-input-unavailable'});
  }
 };
}
function register(app,options){app.post(PATH,createHandler(options));}
module.exports={PATH,validateParts,createTeacherReader,createTransactionalTeacherReader,teacherAllowed,incrementPlan,createInputs,createHandler,register};
