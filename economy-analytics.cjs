'use strict';
const crypto=require('node:crypto');
const W=require('./public/cultivation/weapon-dungeon-rules.js');
const M=require('./public/cultivation/manual-rules.js');
const DAY=86400000,day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const RES=['gold','cultivation','materials','tickets','fragments','artifacts','weapons'];
const SOURCES=['trial','weaponDungeon','duel','dungeon','raid','quest','meditation','meditationCoop','dismantle','answer','enlightenment','weaponEntry','weaponRefill','vocabulary','questionCompensation','legacyDuel','launchCelebration'];
const n=v=>Number.isSafeInteger(v)&&v>=0?v:0;
// Legacy duels can settle half-point cultivation; other resources remain integers.
const validAmount=(resource,v)=>resource==='cultivation'?Number.isFinite(v)&&Number.isSafeInteger(v*2):Number.isSafeInteger(v);
const signed=(resource,v)=>validAmount(resource,v)?v:0;
const sumInventory=v=>Object.values(v&&typeof v==='object'?v:{}).reduce((s,x)=>s+n(x),0);
const pct=(a,b)=>b?Math.round(a/b*1000)/10:null;
const sum=(rows,key)=>rows.reduce((s,r)=>s+n(r[key]),0);
const median=xs=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;};
function write(tx,db,uid,receipt,source,delta,now,drop=null){
  if(!SOURCES.includes(source)||!Number.isSafeInteger(now)||now<0||typeof receipt!=='string'||!receipt)return;
  const amounts=Object.fromEntries(RES.filter(k=>signed(k,delta[k])!==0).map(k=>[k,signed(k,delta[k])]));
  // No UID, inventory, item names, free text or account balances in the record.
  const loot=drop&&drop.observed===true?{observed:true,weapon:M.BY_BOOK[drop.weapon]?drop.weapon:null}:null;
  if(!Object.keys(amounts).length&&!loot)return;
  const id=crypto.createHash('sha256').update(JSON.stringify(['economy-v1',source,uid,receipt])).digest('hex');
  tx.set(db.collection('playerAnalyticsEvents').doc(id),{type:'economy_flow',source,day:day(now),at:new Date(now),expireAt:new Date(now+90*DAY),amounts,...(loot?{loot}:{})});
}
function writeRefill(tx,db,uid,previous,progress,now){
 const difference=n(progress?.tickets)-n(previous?.tickets);
 if(difference>0&&Number.isSafeInteger(progress?.grantDay)&&(!Number.isSafeInteger(previous?.grantDay)||progress.grantDay>previous.grantDay))
  write(tx,db,uid,String(progress.grantDay),'weaponRefill',{tickets:difference},now);
}
function distribution(values){
  if(values.length<5)return {samples:values.length,total:null,median:null,p90:null,bands:[]};
  const sorted=[...values].sort((a,b)=>a-b);
  const bands=[0,1,100,1000,10000,100000,1000000].map((min,i)=>({min,max:[0,1,100,1000,10000,100000,1000000][i+1]??null,count:values.filter(v=>v>=min&&(i===6||v<[0,1,100,1000,10000,100000,1000000][i+1])).length})).map(b=>({...b,count:b.count>=5?b.count:null}));
  return {samples:values.length,total:values.reduce((a,b)=>a+b,0),median:median(values),p90:sorted[Math.ceil(sorted.length*.9)-1],bands};
}
function report({accounts=[],pointers=[],events=[],listings=[],from,to,now=Date.now(),truncated=false}){
  const flow=events.filter(e=>e.type==='economy_flow'&&SOURCES.includes(e.source)&&e.day>=from&&e.day<=to);
  const aggregate=rows=>RES.map(resource=>{const observed=rows.filter(e=>validAmount(resource,e.amounts?.[resource]));const produced=observed.reduce((s,e)=>s+Math.max(0,e.amounts[resource]),0),consumed=observed.reduce((s,e)=>s+Math.max(0,-e.amounts[resource]),0);return {resource,observations:observed.length,produced:observed.length?produced:null,consumed:observed.length?consumed:null,net:observed.length?produced-consumed:null};});
  const accountIds=new Set(accounts.map(a=>a.uid)),resources={gold:[],cultivation:[],materials:[],artifacts:[],fragments:[],tickets:[]};
  for(const a of accounts){const u=a.raw||{};if(u.isAdmin===true){accountIds.delete(a.uid);continue;}for(const [k,v] of [['gold',u.stats?.gold],['cultivation',u.stats?.totalScore],['fragments',u.forgeFragments]])if(validAmount(k,v)&&v>=0)resources[k].push(v);
    if(u.materialSystem?.inventory)resources.materials.push(sumInventory(u.materialSystem.inventory));if(u.artifactSystem?.inventory)resources.artifacts.push(sumInventory(u.artifactSystem.inventory));}
  for(const p of pointers)if(accountIds.has(p.uid)&&Number.isSafeInteger(p.raw?.weaponDungeonV1?.tickets)&&p.raw.weaponDungeonV1.tickets>=0)resources.tickets.push(p.raw.weaponDungeonV1.tickets);
  const marketRows=listings.filter(x=>['material','artifact','recipe'].includes(x.type)&&['active','sold','cancelled','canceled'].includes(x.status)&&n(x.price)>0&&n(x.quantity)>0);
  const created=marketRows.filter(x=>Number.isSafeInteger(x.createdAtMs)&&day(x.createdAtMs)>=from&&day(x.createdAtMs)<=to);
  const sales=marketRows.filter(x=>x.status==='sold'&&Number.isSafeInteger(x.completedAtMs)&&day(x.completedAtMs)>=from&&day(x.completedAtMs)<=to&&x.buyerUid&&x.sellerUid&&x.buyerUid!==x.sellerUid);
  const mid=Date.parse(from+'T00:00:00+08:00')+Math.floor((Date.parse(to+'T00:00:00+08:00')-Date.parse(from+'T00:00:00+08:00'))/DAY/2+0.5)*DAY;
  const groups=new Map();
  for(const x of sales){if(typeof x.itemId!=='string'||x.itemId.length>160)continue;const key=x.type+':'+x.itemId;if(!groups.has(key))groups.set(key,[[],[]]);groups.get(key)[Number(x.completedAtMs>=mid)].push(x.price/x.quantity);}
  const changes=[...groups.values()].filter(([a,b])=>a.length>=5&&b.length>=5).map(([a,b])=>100*(median(b)/median(a)-1));
  const loot=flow.filter(x=>x.loot?.observed===true);
  return {from,to,truncated,events:flow.length,flows:aggregate(flow),sources:SOURCES.flatMap(source=>{const rows=flow.filter(e=>e.source===source);return rows.length?[{source,count:rows.length,flows:aggregate(rows)}]:[];}),
    daily:[...new Set(flow.map(e=>e.day))].sort().map(day=>({day,flows:aggregate(flow.filter(e=>e.day===day))})),
    assets:Object.entries(resources).map(([resource,values])=>({resource,...distribution(values)})),
    market:{observed:marketRows.length,listed:created.length,soldFromListed:created.filter(x=>sales.includes(x)).length,sales:sales.length,volume:sum(sales,'price'),sellThrough:pct(created.filter(x=>sales.includes(x)).length,created.length),matchedItems:changes.length,priceChange:median(changes),
      types:['material','artifact','recipe'].map(type=>({type,sales:sales.filter(x=>x.type===type).length,volume:sum(sales.filter(x=>x.type===type),'price')}))},
    drops:SOURCES.flatMap(source=>{const rows=loot.filter(e=>e.source===source);if(!rows.length)return [];const hits=rows.filter(e=>e.loot.weapon);return [{source,rolls:rows.length,drops:hits.length,rate:pct(hits.length,rows.length),items:[...new Set(hits.map(e=>e.loot.weapon))].map(id=>({id,name:M.BY_BOOK[id]?.name||'未知',count:hits.filter(e=>e.loot.weapon===id).length}))}];})};
}
module.exports={write,writeRefill,report,sumInventory,distribution,validAmount};
