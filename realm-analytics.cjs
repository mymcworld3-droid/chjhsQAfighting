'use strict';
// Observations of the authoritative quest transaction, not client-reported cultivation.
const crypto=require('node:crypto'),R=require('./public/cultivation/quest-rules.js'),{fenceRef}=require('./analytics-privacy.cjs');
const DAY=86400000,MIN=5,TYPE='realm_observation',REMINDER='realm_reminder';
const day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const realms=new Map(R.PATH_REALMS.map(r=>[r.id,r])),tasks=new Set(R.PATH.map(q=>q.id));
const key=(...parts)=>crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const observationRef=(db,uid,now)=>db.collection('playerAnalyticsEvents').doc(key('realm-day-v1',uid,day(now)));
const validTime=v=>Number.isSafeInteger(v)&&v>=0;
async function prepare(tx,db,uid,now){
 const ref=observationRef(db,uid,now),[fence,old]=await Promise.all([tx.get(fenceRef(db,uid)),tx.get(ref)]);
 return fence.exists?null:{ref,old:old.exists?old.data():null,uid,now};
}
function projection(snapshot){
 const g=snapshot?.realmGate,n=g?.next;
 if(!realms.has(g?.currentId)||!(n===null||realms.has(n?.id)))return null;
 const eligible=[],missing=[];
 for(const q of snapshot.pathRows||[])if(tasks.has(q.id)&&q.realmLocked!==true&&q.locked!==true){
  eligible.push(q.id);if(!q.complete&&!q.claimed)missing.push(q.id);
 }
 return {current:g.currentId,target:n?.id||null,full:!!n&&g.earned>=n.score,ready:n?.ready===true,seat:n?.needsSeat===true,eligible,missing,
  gateMissing:(n?.missingTasks||[]).map(q=>q.id).filter(id=>tasks.has(id))};
}
function record(tx,ctx,snapshot,promotion=null){
 if(!ctx)return false;
 const {uid,now,ref,old}=ctx,p=projection(snapshot);if(!p)return false;
 const gates={...(old?.gates||{})};
 if(p.target){
  const prior=gates[p.target]||{};
  gates[p.target]={...prior,firstAt:prior.firstAt??now,
   ...(p.full?{fullAt:prior.fullAt??now}:{}),...(p.ready?{readyAt:prior.readyAt??now}:{}),latest:p};
 }
 if(promotion&&realms.has(promotion.to)){
  const prior=gates[promotion.to]||{};
  gates[promotion.to]={...prior,promotedAt:prior.promotedAt??now};
 }
 if(old&&JSON.stringify(old.latest)===JSON.stringify(p)&&JSON.stringify(old.gates)===JSON.stringify(gates))return false;
 tx.set(ref,{uid,type:TYPE,day:day(now),at:new Date(now),expireAt:new Date(now+90*DAY),observedAt:now,latest:p,gates});
 return true;
}
// Browser telemetry is authenticated but is not proof of a human seeing/clicking.
// Count a single reminder per account, gate, type, task and Taiwan calendar day.
function reminderSpec(item){
 const {target,type,taskId='',action}=item||{};
 if(!realms.has(target)||target==='path-qi-five'||!['ready','capped','task'].includes(type)||!['exposure','click'].includes(action)||
   (type==='task'?!tasks.has(taskId):taskId!==''))return null;
 return {target,type,taskId,action};
}
async function reminder(db,uid,item,now){
 const s=reminderSpec(item);if(!s)return {accepted:false};
 const ref=db.collection('playerAnalyticsEvents').doc(key('realm-reminder-v1',uid,day(now),s.target,s.type,s.taskId));
 return db.runTransaction(async tx=>{
  const [fence,obs,old]=await Promise.all([tx.get(fenceRef(db,uid)),tx.get(observationRef(db,uid,now)),tx.get(ref)]);
  if(fence.exists)return {accepted:false};
  const prior=old.exists?old.data():null;
  if(s.action==='click'){
   if(!prior||prior.uid!==uid||!validTime(prior.exposedAt))return {accepted:false};
   if(!validTime(prior.clickedAt))tx.update(ref,{clickedAt:now});
   return {accepted:true};
  }
  if(prior)return {accepted:true};
  const p=obs.data()?.latest;
  if(!p||p.target!==s.target||(s.type==='ready'&&!p.ready)||(s.type==='capped'&&!p.full)||
   (s.type==='task'&&(!p.eligible.includes(s.taskId)||p.missing.includes(s.taskId))))return {accepted:false};
  tx.set(ref,{uid,type:REMINDER,day:day(now),at:new Date(now),expireAt:new Date(now+90*DAY),target:s.target,reminder:s.type,taskId:s.taskId,exposedAt:now});
  return {accepted:true};
 });
}
// Suppress small groups and complements. No UID, task histories or individual timestamps leave this report.
const count=n=>n===0||n>=MIN?n:null;
function ratio(n,d){return d>=MIN&&(n===0||n>=MIN)&&(d-n===0||d-n>=MIN)?{n,d,rate:Math.round(n/d*1000)/10}:{n:null,d:count(d),rate:null};}
function duration(xs){
 if(xs.length<MIN)return {samples:count(xs.length),medianHours:null};
 const a=[...xs].sort((x,y)=>x-y),m=(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
 return {samples:a.length,medianHours:Math.round(m/3600000*10)/10};
}
function report({events,from,to,now,truncated=false}){
 const empty={from,to,truncated,observed:null,full:ratio(0,0),blocked:ratio(0,0),stagnation:duration([]),tasks:[],funnel:[],reminders:[]};
 if(truncated)return empty;
 const rows=events.filter(e=>e.type===TYPE&&e.day>=from&&e.day<=to&&typeof e.uid==='string'&&validTime(e.observedAt)&&e.observedAt<=now&&e.latest);
 const latest=new Map(),groups=new Map();
 for(const e of rows.sort((a,b)=>a.observedAt-b.observedAt)){
  latest.set(e.uid,e.latest);
  for(const [target,g] of Object.entries(e.gates||{})){
   if(!realms.has(target))continue;
   const k=JSON.stringify([e.uid,target]),v=groups.get(k)||{uid:e.uid,target};
   for(const f of ['firstAt','fullAt','readyAt','promotedAt'])if(validTime(g[f])&&g[f]<=now)v[f]=Math.min(v[f]??Infinity,g[f]);
   groups.set(k,v);
  }
 }
 const current=[...latest].filter(([,p])=>p.target),full=current.filter(([,p])=>p.full),blocked=full.filter(([,p])=>!p.ready);
 const stalled=blocked.flatMap(([uid,p])=>{const v=groups.get(JSON.stringify([uid,p.target]));return validTime(v?.fullAt)?[now-v.fullAt]:[]});
 const values=[...groups.values()];
 const funnel=R.PATH_REALMS.slice(1).map(realm=>{
  const all=values.filter(v=>v.target===realm.id),entered=all.filter(v=>validTime(v.firstAt)&&(!validTime(v.promotedAt)||v.firstAt<v.promotedAt));
  const capped=entered.filter(v=>validTime(v.fullAt)&&(!validTime(v.promotedAt)||v.fullAt<=v.promotedAt));
  const ready=capped.filter(v=>validTime(v.readyAt)&&(!validTime(v.promotedAt)||v.readyAt<=v.promotedAt));
  const promoted=ready.filter(v=>validTime(v.promotedAt));
  return {realm:realm.realmIcon,observed:count(entered.length),full:ratio(capped.length,entered.length),ready:ratio(ready.length,entered.length),
   converted:ratio(promoted.length,entered.length),readyConversion:ratio(promoted.length,ready.length),
   confirmedPromotions:count(all.filter(v=>validTime(v.promotedAt)).length),readyDelay:duration(promoted.map(v=>v.promotedAt-v.readyAt))};
 });
 const taskRows=R.PATH.map(q=>{
  const eligible=[...latest.values()].filter(p=>p.eligible?.includes(q.id));
  return {id:q.id,title:q.title,stage:R.PATH_STAGE[q.id].realmIcon,...ratio(eligible.filter(p=>p.missing?.includes(q.id)).length,eligible.length)};
 });
 const reminders=['ready','capped','task'].map(type=>{
  const es=events.filter(e=>e.type===REMINDER&&e.reminder===type&&e.day>=from&&e.day<=to&&validTime(e.exposedAt)&&e.exposedAt<=now);
  const owners=new Set(es.map(e=>e.uid)),clicked=new Set(es.filter(e=>validTime(e.clickedAt)&&e.clickedAt>=e.exposedAt&&e.clickedAt<=now).map(e=>e.uid));
  return {type,...ratio(clicked.size,owners.size)};
 });
 return {from,to,truncated:false,observed:count(latest.size),full:ratio(full.length,current.length),blocked:ratio(blocked.length,current.length),stagnation:duration(stalled),tasks:taskRows,funnel,reminders};
}
module.exports={prepare,record,reminder,report,projection,reminderSpec,TYPE,REMINDER};
