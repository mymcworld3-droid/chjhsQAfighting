'use strict';
// Read-only, bounded decision support. No player identifiers leave this module.
const M=require('./public/cultivation/manual-rules.js'),Eng=require('./player-engagement.cjs');
const MIN=30,SMALL=5,DAY=86400000;
const pct=(x,n)=>n?Math.round(1000*x/n)/10:null;
const round=x=>Math.round(x*10)/10;
const stamp=x=>x?.toMillis?.()??x?.toDate?.()?.getTime?.()??(x?new Date(x).getTime():0);
const med=xs=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;};
function wilson(k,n,z=1.959963984540054){
 if(!Number.isSafeInteger(k)||!Number.isSafeInteger(n)||n<=0||k<0||k>n)return null;
 const p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
 return {n,k,rate:pct(k,n),low:round(Math.max(0,c-h)*100),high:round(Math.min(1,c+h)*100)};
}
function simultaneous(r,m){if(!r)return null;const radius=Math.sqrt(Math.log(2*Math.max(1,m)/0.05)/(2*r.n));const p=r.k/r.n;return {low:Math.max(0,p-radius)*100,high:Math.min(1,p+radius)*100};}
function grouped(rows,key){const map=new Map();for(const r of rows){const k=key(r);if(k==null)continue;if(!map.has(k))map.set(k,[]);map.get(k).push(r);}return map;}
function firstPer(rows){const m=new Map();for(const r of rows)if(r.uid&&!m.has(r.uid))m.set(r.uid,r);return [...m.values()];}
function binary(rows,test){const xs=firstPer(rows);return wilson(xs.filter(test).length,xs.length);}
const known=v=>typeof v==='string'&&v.length<=100?v:null;
const integer=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const safeGroup=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)?v:null;
const realmSet=new Set(['凡人','煉氣','練氣','築基','金丹','元嬰','化神','煉虛','合體','大乘','渡劫','真仙']);
const realm=v=>realmSet.has(v)?v:null;
function weaponRows(events){
 const rows=events.filter(e=>e.type==='verified_battle'&&['win','loss','draw'].includes(e.outcome)&&e.balance?.version===1&&['trial','weaponDungeon','sparring','duel'].includes(e.mode)&&e.uid).sort((a,b)=>stamp(a.at)-stamp(b.at));
 const strata=new Map();
 for(const e of rows){
  const b=e.balance,ws=b.weapons||[];if(!realm(b.realm)||!Array.isArray(ws)||ws.length<1||ws.length>2)continue;
  if(e.mode==='sparring'&&(!['fair','free'].includes(b.powerMode)||!['realtime','turnBased'].includes(b.battleMode)))continue;
  if(['trial','weaponDungeon'].includes(e.mode)&&integer(b.stage)==null)continue;
  if(e.mode==='weaponDungeon'&&(!safeGroup(b.dungeon)||integer(b.difficulty)==null))continue;
  for(const w of ws){
   if(!M.BY_BOOK[w.id]||integer(w.level)==null||integer(w.stars)==null)continue;
   const peer=ws.find(x=>x.id!==w.id);
   if(peer&&(!M.BY_BOOK[peer.id]||integer(peer.level)==null||integer(peer.stars)==null))continue;
   const stratum=[e.mode,b.realm,b.stage??null,b.dungeon??null,b.difficulty??null,b.variant??null,b.powerMode??null,b.battleMode??null,b.map??null,w.level,w.stars,peer?.id??null,peer?.level??null,peer?.stars??null];
   const key=JSON.stringify(stratum);if(!strata.has(key))strata.set(key,[]);strata.get(key).push({uid:e.uid,weapon:w.id,outcome:e.outcome,stratum});
  }
 }
 const comparisons=[...strata.values()].reduce((n,xs)=>n+new Set(xs.map(x=>x.weapon)).size,0),family=Math.max(1,2*comparisons);
 const results=[];let tested=0;
 for(const xs of strata.values()){
  const groups=grouped(xs,x=>x.weapon);
  for(const [id,own] of groups){
   const target=firstPer(own),ids=new Set(target.map(x=>x.uid)),control=firstPer(xs.filter(x=>x.weapon!==id&&!ids.has(x.uid)));
   if(target.length<MIN||control.length<MIN)continue;
   tested++;
   const a=binary(target,x=>x.outcome==='win'),b=binary(control,x=>x.outcome==='win');
   const ac=simultaneous(a,family),bc=simultaneous(b,family);
   const high=ac.low>bc.high&&100*(a.k/a.n-b.k/b.n)>=15,low=ac.high<bc.low&&100*(b.k/b.n-a.k/a.n)>=15;
   if(high||low)results.push({weapon:M.BY_BOOK[id].name,stratum:target[0].stratum,observed:a,reference:b,adjustedObserved:ac,adjustedReference:bc,direction:high?'high':'low'});
  }
 }
 return {tested,family,rows:results.sort((a,b)=>Math.abs(b.observed.rate-b.reference.rate)-Math.abs(a.observed.rate-a.reference.rate)).slice(0,40)};
}
function stageRows(events){
 const rows=events.filter(e=>e.uid&&['trial','weaponDungeon'].includes(e.mode)&&e.balance?.version===1&&['verified_battle','verified_exit'].includes(e.type)&&['win','loss','exit'].includes(e.outcome)).sort((a,b)=>stamp(a.at)-stamp(b.at));
 const groups=grouped(rows,e=>{const b=e.balance,ws=b.weapons||[];if(!realm(b.realm)||integer(b.stage)==null||!ws.length||ws.length>2||ws.some(w=>!M.BY_BOOK[w.id]||integer(w.level)==null||integer(w.stars)==null))return null;
 if(e.mode==='weaponDungeon'&&(!safeGroup(b.dungeon)||integer(b.difficulty)==null))return null;
 return JSON.stringify([e.mode,b.realm,b.dungeon??null,b.difficulty??null,b.stage,b.variant??null,ws.map(w=>[w.id,w.level,w.stars]).sort()]);});
 const family=Math.max(1,2*groups.size);let tested=0;const output=[];
 for(const [k,xs] of groups){const a=binary(xs,x=>x.outcome==='win'),exit=binary(xs,x=>x.outcome==='exit');if(!a||a.n<MIN)continue;tested++;
 const ac=simultaneous(a,family),ec=simultaneous(exit,family);
 if(ac.high<30||ac.low>90||ec.low>20){const v=JSON.parse(k);output.push({stratum:v.slice(0,6).concat([v[6].map(w=>[M.BY_BOOK[w[0]].name,w[1],w[2]])]),clear:a,exit,adjustedClear:ac,adjustedExit:ec,direction:ac.high<30?'low':ac.low>90?'high':'exit'});}}
 return {tested,family,rows:output.slice(0,40)};
}
function learningRows(events,invalidHashes=new Set()){
 const rows=events.filter(e=>e.uid&&e.type==='verified_answer'&&typeof e.correct==='boolean'&&e.learning?.version===1&&!invalidHashes.has(e.learning.qualityHash)&&e.learning.questionHash&&['easy','medium','hard'].includes(e.learning.difficulty)&&e.learning.grade&&e.learning.subject).sort((a,b)=>stamp(a.at)-stamp(b.at));
 const seen=new Map(),groups=new Map();
 for(const e of rows){if(!seen.has(e.uid))seen.set(e.uid,new Set());const hashes=seen.get(e.uid);if(hashes.has(e.learning.questionHash))continue;hashes.add(e.learning.questionHash);
 const l=e.learning;for(const point of (Array.isArray(l.points)?l.points:[]).slice(0,8)){if(!known(point))continue;const k=JSON.stringify([l.grade,l.subject,l.difficulty,point]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}}
 const family=Math.max(1,groups.size);let tested=0;const result=[];
 for(const [k,xs] of groups){const a=binary(xs,x=>x.correct);if(!a||a.n<MIN)continue;tested++;const adjusted=simultaneous(a,family);if(adjusted.high<60)result.push({stratum:JSON.parse(k),observed:a,adjusted});}
 return {tested,family,rows:result.sort((a,b)=>a.observed.rate-b.observed.rate).slice(0,40)};
}
function activity(profiles,days,events,today){
 const groups=grouped(days,d=>d.uid),counts={tracked:0,risk:0,dormant:0,returning:0};
 for(const p of profiles){if(!p.uid)continue;const a=Eng.activity(p,groups.get(p.uid)||[],today);if(a.inactive==null)continue;counts.tracked++;counts.risk+=Number(a.classification==='risk');counts.dormant+=Number(a.classification==='dormant');counts.returning+=Number(a.returning);}
 const hide=n=>n>=SMALL?n:null;
 const impossible=new Set(days.filter(d=>d.uid&&Number(d.presenceSeconds)>86400).map(d=>d.uid));
 const verified=grouped(events.filter(e=>e.uid&&e.type==='verified_answer'),e=>e.uid);
 // At least 100 verified answers in one day AND > 5x cohort daily median. This is not proof of automation.
 const byPlayerDay=grouped(events.filter(e=>e.uid&&e.type==='verified_answer'),e=>JSON.stringify([e.uid,e.day]));
 const daily=[...byPlayerDay.values()].map(x=>x.length),median=med(daily),volume=new Set();
 if(verified.size>=MIN&&daily.length>=MIN&&median>0)for(const xs of byPlayerDay.values())if(xs.length>=100&&xs.length>5*median)volume.add(xs[0].uid);
 return {tracked:hide(counts.tracked),risk:hide(counts.risk),dormant:hide(counts.dormant),returning:hide(counts.returning),impossiblePresence:hide(impossible.size),highVolume:hide(volume.size),volumeBaseline:verified.size>=MIN&&daily.length>=MIN?median:null};
}
function economic(events,listings,start,end,previousStart){
 const current=events.filter(e=>e.day>=start&&e.day<=end&&e.type==='economy_flow'),prior=events.filter(e=>e.day>=previousStart&&e.day<start&&e.type==='economy_flow');
 const rows=[];
 for(const resource of ['gold','cultivation','materials','tickets','fragments','artifacts','weapons']){
  const valid=require('./economy-analytics.cjs').validAmount;
  const a=prior.filter(e=>valid(resource,e.amounts?.[resource])),b=current.filter(e=>valid(resource,e.amounts?.[resource]));
  const daily=xs=>[...grouped(xs,e=>e.day).values()].map(ds=>ds.reduce((s,e)=>s+Math.max(0,e.amounts[resource]),0));
  const av=daily(a),bv=daily(b);if(a.length<MIN||b.length<MIN||av.length<5||bv.length<5)continue;
  const baseline=med(av),recent=med(bv),mad=med(av.map(v=>Math.abs(v-baseline)));
  if(baseline>0&&recent>=2*baseline&&recent>baseline+3*1.4826*mad)rows.push({resource,baseline,recent,baselineDays:av.length,recentDays:bv.length,previousEvents:a.length,currentEvents:b.length});
 }
 const sold=listings.filter(x=>x.status==='sold'&&['material','artifact','recipe'].includes(x.type)&&safeGroup(x.itemId)&&Number.isSafeInteger(x.price)&&x.price>0&&Number.isSafeInteger(x.quantity)&&x.quantity>0&&Number.isSafeInteger(x.completedAtMs)&&x.completedAtMs>=0&&x.completedAtMs<=8640000000000000-28800000&&x.buyerUid&&x.sellerUid&&x.buyerUid!==x.sellerUid);
 const groups=grouped(sold,x=>x.type+':'+x.itemId),trades=[];
 for(const [key,xs] of groups){
  const before=xs.filter(x=>{const d=Eng.dayOf(x.completedAtMs);return d>=previousStart&&d<start;}),after=xs.filter(x=>{const d=Eng.dayOf(x.completedAtMs);return d>=start&&d<=end;});
  if(before.length<20||after.length<5||new Set(before.flatMap(x=>[x.buyerUid,x.sellerUid])).size<10||new Set(after.flatMap(x=>[x.buyerUid,x.sellerUid])).size<5)continue;
  const prices=before.map(x=>x.price/x.quantity),m=med(prices),mad=med(prices.map(x=>Math.abs(x-m))),high=after.filter(x=>x.price/x.quantity>=3*m&&x.price/x.quantity>m+5*1.4826*mad);
  const peers=new Set(high.flatMap(x=>[x.buyerUid,x.sellerUid]));
  if(high.length>=5&&peers.size>=5)trades.push({category:key.split(':')[0],baseline:m,observed:med(high.map(x=>x.price/x.quantity)),count:high.length,reference:before.length});
 }
 return {resources:rows,trades:trades.slice(0,20)};
}
function report({profiles=[],days=[],events=[],listings=[],invalidHashes=new Set(),process={},today,range,truncated={}}){
 const end=Eng.shift(today,-1),start=Eng.shift(today,-range),previousStart=Eng.shift(start,-range);
 const inRange=e=>e.day>=start&&e.day<=end,window=events.filter(inRange),d=days.filter(inRange);
 const limited=!!truncated.events||!!truncated.days;
 const active=activity(profiles,days,window,today);
 const empty=()=>({tested:0,rows:[]});
 const weapons=truncated.events?empty():weaponRows(window),stages=truncated.events?empty():stageRows(window),learning=truncated.events||truncated.quality?empty():learningRows(window,invalidHashes);
 const economy=economic(truncated.events?[]:events,truncated.listings?[]:listings,start,end,previousStart);
 const history=Array.from({length:range*2},(_,i)=>{const day=Eng.shift(previousStart,i),ds=days.filter(x=>x.day===day),es=events.filter(x=>x.day===day);const users=new Set(ds.map(x=>x.uid).filter(Boolean)).size;
 const answers=es.filter(x=>x.type==='verified_answer'),gold=es.filter(x=>x.type==='economy_flow'&&Number.isSafeInteger(x.amounts?.gold));
 return {day,active:!truncated.days&&users>=SMALL?users:null,answers:!truncated.events&&new Set(answers.map(x=>x.uid).filter(Boolean)).size>=SMALL?answers.length:null,goldNet:!truncated.events&&gold.length>=MIN?gold.reduce((s,x)=>s+x.amounts.gold,0):null};});
 const generation=window.filter(e=>e.type==='learning_operation'&&e.kind==='generation'),fail=generation.filter(e=>e.status==='failed');
 const quality={generatedRequests:truncated.events||generation.length<MIN?null:generation.length,failedRequests:truncated.events||generation.length<MIN?null:fail.length,reportIssues:truncated.events?[]:[...grouped(window.filter(e=>e.type==='learning_operation'&&e.kind==='report'&&['confirmed','ok'].includes(e.status)&&e.issue),e=>e.issue)].filter(([,xs])=>xs.length>=5).map(([issue,xs])=>({issue,count:xs.length}))};
 const alerts=[];
 const add=(category,title,detail,samples,action)=>alerts.push({category,title,detail,samples,action});
 if(!limited&&!truncated.profiles&&active.risk!=null)add('engagement','近期未回訪族群','最後活動距今7–13日',active.risk,'檢查新手流程及內容節奏，勿視為已流失。');
 if(!limited&&active.impossiblePresence!=null)add('integrity','有效時間紀錄異常','單日取樣超過24小時',active.impossiblePresence,'先查時間分區、重複事件與計數器。');
 if(!limited&&active.highVolume!=null)add('integrity','可信作答量偏高','單日≥100且超過觀測中位數5倍',active.highVolume,'抽查重送與伺服器節流；不代表作弊。');
 for(const w of weapons.rows)add('balance',w.weapon+' 勝率差異候選',w.direction==='high'?'高於同條件比較組':'低於同條件比較組',w.observed.n,'檢查配對、技能及樣本組成，不直接調整數值。');
 for(const s of stages.rows)add('dungeon','關卡表現候選','固定境界與裝備組合；'+s.direction,s.clear.n,'核對關卡機制及逃生路線。');
 for(const l of learning.rows)add('learning','知識點弱點候選',l.stratum.join('／'),l.observed.n,'人工檢查題目難度與教學內容。');
 for(const r of economy.resources)add('economy','資源產出變化',r.resource+' 已記錄日產出中位數增加',r.currentEvents,'確認事件接入變更及獎勵來源。');
 for(const r of economy.trades)add('market','市集單價離群群組',r.category+' 價格偏高（歷史儲存紀錄）',r.count,'人工核對物品稀有度與市場狀態。');
 if(quality.generatedRequests&&fail.length/generation.length>=.1)add('quality','出題失敗比例偏高','已觀測請求失敗率 '+pct(fail.length,generation.length)+'%',generation.length,'查看生成／驗證錯誤，不等同錯題率。');
 for(const a of (process.alerts||[]).slice(0,60))add('system',a.kind+'／'+a.label,a.reason==='p95'?'P95 上界 '+a.value+' ms':'失敗率 '+a.value+'%',a.samples,'核對程序計數及供應商狀態。');
 return {start,end,previousStart,range,truncated,active:limited||truncated.profiles?null:active,weapons,stages,learning,economy,quality,history,alerts:alerts.slice(0,120),alertCount:alerts.length,minimum:MIN};
}
module.exports={wilson,simultaneous,report,weaponRows,stageRows,learningRows,economic,activity};
