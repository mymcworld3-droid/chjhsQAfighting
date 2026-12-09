'use strict';
// Bounded process-local aggregate only. Never retain SQL, UIDs, bindings or data.
const {AsyncLocalStorage}=require('node:async_hooks');
const context=new AsyncLocalStorage(),counts=new Map(),MAX=256;
const started=Date.now();
const label=v=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9_/-]{0,63}$/.test(v)?v:'other';
function withUsage(feature,work){return context.run(label(feature),work);}
function record(kind,group='other',values={}){
  let key=label(kind)+':'+label(group);
  if(!counts.has(key)&&counts.size>=MAX)key='other:other';
  let row=counts.get(key);if(!row){row={calls:0,rowsRead:0,rowsWritten:0,statements:0,errors:0,ms:0};counts.set(key,row);}
  row.calls++;
  for(const field of ['rowsRead','rowsWritten','statements','errors','ms'])if(Number.isFinite(values[field])&&values[field]>=0)row[field]+=values[field];
}
const known=new Set(['users','playerProfiles','global_chat','allianceFriendChats','friendRequestInboxes','friendRequestOutboxes','worldImmortals','gameConfig','products','marketListings','exam_logs','rooms','dongtians','dongtianIndex','dongtianPlays','dongtianReports','raidRooms','sparringRooms','sparringMatches','sparringInviteIndex','sparringRateLimits','dungeonRooms','tacticalBattleRooms','tacticalBattlePlayers']);
function logical(kind,role,path){
  const root=String(path).split('/')[0];
  const group=known.has(root)?root:['sparring','raid','dungeon','tactical','adaptiveEngine','meditation','quest','playerAnalytics','dongtian'].find(prefix=>root.startsWith(prefix))||'other';
  record(kind,(['A','BD','C'].includes(role)?role:'other')+'/'+group);
  record('feature',context.getStore()||'background');
}
function snapshot(){return {startedAtMs:started,atMs:Date.now(),counters:Object.fromEntries([...counts].map(([k,v])=>[k,{...v}]))};}
function wrapGateway(gateway){
  return async statements=>{
    const at=Date.now();let result;
    try{result=await gateway(statements);return result;}
    finally{
      const rows=(Array.isArray(result)?result:[]).reduce((a,r)=>({rowsRead:a.rowsRead+(Number(r?.meta?.rows_read)||0),rowsWritten:a.rowsWritten+(Number(r?.meta?.rows_written)||0)}),{rowsRead:0,rowsWritten:0});
      record('gateway','all',{...rows,statements:statements.length,errors:result?0:1,ms:Date.now()-at});
      require('./system-analytics.cjs').record('database','D1 gateway',Date.now()-at,result?'ok':'failed');
      // Missing meta on a failed request is unknown, not proof of zero billed rows.
      if(result?.some(r=>!Number.isFinite(r?.meta?.rows_read)||!Number.isFinite(r?.meta?.rows_written)))record('gateway-meta-missing');
    }
  };
}
module.exports={withUsage,logical,record,snapshot,wrapGateway};
