'use strict';
// Competitive questions use the intersection of both curricula, never either player's
// private adaptive presentation or learning ledger.
const crypto=require('node:crypto'),Scope=require('./trial-tower-scope.cjs');
const Beta=require('./adaptive-learning-engine-beta-contract.cjs');
const Exclusions=require('./quiz-scope-exclusions.cjs');
const fail=message=>{throw Object.assign(Error(message),{status:409});};
const hash=(owner,id)=>crypto.createHash('sha256').update(JSON.stringify([owner,id])).digest('hex');
async function snapshot(tx,db,user,owner,{preview}={}){
  const source=Scope.snapshot(user);
  if(source.mode!=='adaptive')return {scope:{...source,units:source.units.map(u=>({...u,sharedExclusions:Exclusions.activeRules(user,u)}))},scopeKey:Scope.key(source)};
  const read=async(kind,id)=>{const s=await tx.get(db.collection('adaptiveEngineBetaV1_'+kind).doc(hash(owner,id)));return s.exists?s.data():null;};
  const id=source.adaptiveScopeId,head=await read('scopeHead',id);
  if(head?.ownerId!==owner||head.scopeId!==id||!Number.isSafeInteger(head.revision)||head.revision<1)fail('玩家的自適應範圍已變更，請重新選擇');
  const saved=await read('scope',id+':'+head.revision);
  if(!saved||saved.ownerId!==owner||saved.scopeId!==id||saved.revision!==head.revision)fail('玩家的自適應範圍無法核對');
  Beta.validate('scope',saved);
  if(!['confirmed','partial'].includes(saved.resolutionStatus))fail('請玩家先確認學習範圍');
  const editor=preview?null:require('./adaptive-learning-engine-beta-trusted-registry.cjs').productionEditor(process.env);
  const parts=saved.bundle?.parts||(saved.editor?[saved.editor]:[]),units=[];
  for(const part of parts){
    const selected=part.selectedIds.filter(v=>saved.confirmedConceptIds.includes(v));if(!selected.length)continue;
    const p=await (preview||editor.preview)(part.selection);
    if(p.graphHash!==part.graphHash)fail('玩家的教材範圍已更新，請重新確認');
    for(const id of selected){
      const node=p.graph.concepts.find(n=>n.id===id);
      if(!node||!['verified','catalog-practice'].includes(node.status)||node.level!=='skill')fail('共同題目的觀念範圍無法核對');
      const exclusions=[part.exclusionText,...(node.excludedContent||[])].filter(Boolean).join('；');
      units.push({path:[part.selection.subject,part.selection.grade,part.selection.bookId,node.name].join('/'),
        detail:node.name+(exclusions?'（不包含：'+exclusions+'）':''),sub_topics:[node.name],sharedExclusions:exclusions?[exclusions]:[]});
    }
  }
  if(!units.length)fail('玩家沒有可供共同出題的已確認觀念');
  return {scope:{...source,mode:'focused',units},scopeKey:crypto.createHash('sha256').update(JSON.stringify([Scope.key(source),saved.revision,parts.map(p=>p.graphHash)])).digest('hex')};
}
const normalized=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
function grade(level){
  const n={'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
  const m=String(level).match(/([一二三四五六七八九1-9])(?:年級|上|下)/),year=m?(n[m[1]]||Number(m[1])):1;
  if(/國小/.test(level))return year;if(/高中/.test(level))return year+9;if(/大學|研究所/.test(level))return 13;
  return year>3?year:year+6;
}
const levelFor=u=>{const p=u.path.split('/')[1]||'';return /國小|國中|高中|[七八九7-9](?:上|下|年級)/.test(p)?grade(p):null;};
function intersect(a,b){
  const low=grade(a.level)<=grade(b.level)?a.level:b.level;
  if(a.mode==='random'&&b.mode==='random')return {...a,level:low};
  if(a.mode==='bank'||b.mode==='bank'){
    if(a.mode!=='bank'||b.mode!=='bank')fail('雙方的題庫與章節範圍無法確認交集，請選擇共同題庫或共同章節');
    const child=(x,y)=>x===y||x.startsWith(y+'/');
    const source=child(a.source,b.source)?a.source:child(b.source,a.source)?b.source:'';
    if(!source)fail('雙方選擇的題庫沒有交集，請調整學習範圍');
    return {...a,source,level:low};
  }
  if(a.mode==='random'||b.mode==='random'){
    const focused=a.mode==='focused'?a:b,random=a.mode==='random'?a:b;
    const units=focused.units.filter(u=>levelFor(u)!==null&&levelFor(u)<=grade(random.level));
    if(!units.length)fail('雙方的學習範圍沒有可確認的交集，請調整範圍');
    return {...focused,units};
  }
  const units=[];
  for(const x of a.units)for(const y of b.units){
    if(normalized(x.path)!==normalized(y.path))continue;
    if((x.curriculum||y.curriculum)&&(!x.curriculum||!y.curriculum||x.curriculum.bookId!==y.curriculum.bookId||x.curriculum.edition!==y.curriculum.edition||x.curriculum.term!==y.curriculum.term||x.curriculum.schoolYear!==y.curriculum.schoolYear))continue;
    const left=x.sub_topics||[],right=y.sub_topics||[];
    let topics=left.length&&right.length?left.filter(t=>right.some(v=>normalized(v)===normalized(t))):left.length?left:right;
    if(left.length&&right.length&&!topics.length)continue;
    if(!topics.length&&normalized(x.detail)!==normalized(y.detail))continue;
    const conceptIds=x.curriculum?x.curriculum.conceptIds.filter(id=>y.curriculum.conceptIds.includes(id)):null;
    if(conceptIds&&!conceptIds.length)continue;
    const excluded=[...new Set([...(x.sharedExclusions||[]),...(y.sharedExclusions||[])])];
    units.push({...x,detail:topics.length?'共同考點：'+topics.join('、')+'（需同時符合雙方設定：'+[...new Set([x.detail,y.detail].filter(Boolean))].join('；')+'）':x.detail,sub_topics:[...topics],sharedExclusions:excluded,
      ...(conceptIds?{curriculum:{...x.curriculum,conceptIds}}:{})});
  }
  if(!units.length)fail('雙方的學習範圍沒有交集，請先選擇共同章節或觀念');
  return {...a,mode:'focused',units:[...new Map(units.map(u=>[JSON.stringify(u),u])).values()]};
}
async function commonSnapshot(tx,db,players,options){
  if(players.length!==2)fail('共同題目需要兩位玩家');
  const sources=[];for(const {uid,user} of players)sources.push(await snapshot(tx,db,user,uid,options));
  const scope=intersect(sources[0].scope,sources[1].scope);
  return {scope,scopeKey:crypto.createHash('sha256').update(JSON.stringify([sources.map((s,i)=>[players[i].uid,s.scopeKey]).sort(),scope])).digest('hex')};
}
module.exports={snapshot,intersect,commonSnapshot};
