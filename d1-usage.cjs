'use strict';
// Bounded process-local aggregate only. Never retain SQL, UIDs, bindings or data.
const {AsyncLocalStorage}=require('node:async_hooks');
const context=new AsyncLocalStorage(),counts=new Map(),MAX=512;
const FEATURES=new Set(['data','alliance-chat','friends','sparring','sparring-websocket','invitations','raid','raid-room','dungeon','tactical','meditation','quests','quest','generate-quiz','question-helper','verify-report','admin','admin-analytics','admin-d1-usage','refinery','adaptive','adaptive-learning','adaptive-engine','market','dongtian','identity','vocabulary','player','inventory','analytics','learning','launch-celebration','launch-status','launch-profile','launch-collection','launch-redeem','d1-watch','analytics-retention','background','shared-read','other-api']);
function classify(path){const [root,action]=String(path||'').split('/').filter(Boolean);if(root==='admin'&&action==='player-analytics')return 'admin-analytics';if(root==='admin'&&action==='d1-usage')return 'admin-d1-usage';if(root==='launch-celebration'&&['status','profile','collection','redeem'].includes(action))return 'launch-'+action;return FEATURES.has(root)&&!['background','shared-read','d1-watch','analytics-retention'].includes(root)?root:'other-api';}
const featureLabel=v=>FEATURES.has(v)?v:'other-api';
const currentFeature=()=>context.getStore()||'background';
const started=Date.now();
const label=v=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9_/-]{0,63}$/.test(v)?v:'other';
function withUsage(feature,work){return context.run(featureLabel(feature),work);}
function record(kind,group='other',values={}){
  let key=label(kind)+':'+label(group);
  if(!counts.has(key)&&counts.size>=MAX)key='other:other';
  let row=counts.get(key);if(!row){row={calls:0,rowsRead:0,rowsWritten:0,statements:0,errors:0,ms:0,metadataMissing:0,retries:0};counts.set(key,row);}
  row.calls++;
  for(const field of ['rowsRead','rowsWritten','statements','errors','ms','metadataMissing','retries'])if(Number.isFinite(values[field])&&values[field]>=0)row[field]+=values[field];
}
const known=new Set(['users','playerProfiles','global_chat','allianceFriendChats','friendRequestInboxes','friendRequestOutboxes','worldImmortals','gameConfig','products','marketListings','exam_logs','rooms','dongtians','dongtianIndex','dongtianPlays','dongtianReports','raidRooms','sparringRooms','sparringMatches','sparringInviteIndex','sparringRateLimits','dungeonRooms','tacticalBattleRooms','tacticalBattlePlayers']);
function logical(kind,role,path){
  const root=String(path).split('/')[0];
  const group=known.has(root)?root:['sparring','raid','dungeon','tactical','adaptiveEngine','adaptive','meditation','quest','playerAnalytics','launchCelebration','questionQuality','dongtian'].find(prefix=>root.startsWith(prefix))||'other';
  record(kind,(['A','BD','C'].includes(role)?role:'other')+'/'+group);
  record('feature',currentFeature());
}
function snapshot(){return {startedAtMs:started,atMs:Date.now(),counters:Object.fromEntries([...counts].map(([k,v])=>[k,{...v}]))};}
// A coalesced SELECT can serve several unrelated features. Count its actual
// SQL rows once in shared-read, rather than charging the first request or
// multiplying the cost. Direct transactions use their active feature.
function wrapGateway(gateway){
  return async (statements,{features}={})=>{
    const at=Date.now(),fallback=currentFeature();
    const labels=statements.map((_,i)=>featureLabel(features?.[i]||fallback));
    let result;
    try{result=await gateway(statements);return result;}
    finally{
      const valid=Array.isArray(result)&&result.length===statements.length;
      const groups=new Map();
      for(let i=0;i<statements.length;i++){
        const meta=valid?result[i]?.meta:null;
        const read=Number.isFinite(meta?.rows_read)&&meta.rows_read>=0;
        const written=Number.isFinite(meta?.rows_written)&&meta.rows_written>=0;
        const v=groups.get(labels[i])||{rowsRead:0,rowsWritten:0,statements:0,metadataMissing:0,errors:0};
        v.statements++;v.rowsRead+=read?meta.rows_read:0;v.rowsWritten+=written?meta.rows_written:0;
        v.metadataMissing+=Number(!read||!written);v.errors+=Number(!valid||result[i]?.success===false);
        groups.set(labels[i],v);
      }
      const total={rowsRead:0,rowsWritten:0,statements:0,metadataMissing:0,errors:Number(!valid||result?.some?.(r=>r?.success===false))||0,ms:Date.now()-at};
      for(const [feature,v] of groups){
        for(const k of ['rowsRead','rowsWritten','statements','metadataMissing'])total[k]+=v[k];
        // Calls count batches touching a feature and are not additive.
        record('gateway-feature',feature,v);
      }
      record('gateway','all',total);
      if(total.metadataMissing)record('gateway-meta-missing','other',{statements:total.metadataMissing});
      require('./system-analytics.cjs').record('database','D1 gateway',total.ms,total.errors?'failed':'ok');
    }
  };
}
function transactionAttempt(){record('transaction-attempt',currentFeature());}
function transactionRetry(){record('transaction-retry',currentFeature(),{retries:1});}
module.exports={withUsage,logical,record,snapshot,wrapGateway,currentFeature,classify,transactionAttempt,transactionRetry};
