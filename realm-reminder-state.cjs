'use strict';
const R=require('./public/cultivation/quest-rules.js'),G=require('./public/cultivation/realm-guidance.js');
const ranks=R.PATH_REALMS.map(r=>r.id),tasks=new Map(R.PATH.map(q=>[q.id,q]));
function decode(id){
 if(typeof id!=='string'||id.length>256)return null;
 try{
  const [scope,type,task,...extra]=JSON.parse(id),[from,to,...more]=JSON.parse(scope);
  if(extra.length||more.length||ranks.indexOf(from)<0||ranks.indexOf(to)!==ranks.indexOf(from)+1||!['ready','capped','task'].includes(type)||
     (type==='task'?(!tasks.has(task)||tasks.get(task).metric==='score'||R.PATH_STAGE[task].id===to||ranks.indexOf(R.PATH_STAGE[task].id)>=ranks.indexOf(to)):task!==''))return null;
  if(JSON.stringify([JSON.stringify([from,to]),type,task])!==id)return null;
  return {from,to,type,task};
 }catch(_){return null;}
}
const normalize=raw=>[...new Set(Array.isArray(raw)?raw.filter(x=>decode(x)):[])].slice(0,300);
function acknowledge(raw,id,view){
 const seen=normalize(raw),e=decode(id);
 if(!e)return {seen,accepted:false};
 if(seen.includes(id))return {seen,accepted:true};
 const s=G.select(view,{uid:'verified',owner:'verified',fresh:true});
 if(s.currentId!==e.from||s.targetId!==e.to||['unknown','promoting','max'].includes(s.kind))return {seen,accepted:false};
 const rows=view.pathRows||[];
 const complete=row=>row&&!row.locked&&!row.realmLocked&&(row.complete||row.claimed);
 if(e.type==='ready'&&!s.ready||e.type==='capped'&&!s.full||e.type==='task'&&!complete(rows.find(q=>q.id===e.task)))return {seen,accepted:false};
 const scope=JSON.stringify([e.from,e.to]),add=(type,task='')=>seen.push(JSON.stringify([scope,type,task]));
 add(e.type,e.task);
 if(e.type==='ready')add('capped');
 if(e.type!=='task')for(const row of rows)if(complete(row)&&decode(JSON.stringify([scope,'task',row.id])))add('task',row.id);
 return {seen:normalize(seen),accepted:true};
}
// A display permit is consumed atomically with the existing account receipt.
// A duplicate acknowledgement is idempotent, but can never grant another display.
function present(raw,id,view){
 const prior=normalize(raw),e=decode(id);
 if(!e||prior.includes(id))return {seen:prior,accepted:prior.includes(id),granted:false};
 const state=G.select(view,{uid:'verified',owner:'verified',fresh:true});
 if(e.type==='capped'&&state.ready)return {seen:prior,accepted:false,granted:false};
 const result=acknowledge(prior,id,view);
 return {...result,granted:result.accepted&&!prior.includes(id)};
}
module.exports={decode,normalize,acknowledge,present};
