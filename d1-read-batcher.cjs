'use strict';
const Usage=require('./d1-usage.cjs');

// Only short-lived, pending SELECTs are shared. Never cache completed reads:
// reward transactions and authorization must observe subsequent writes.
class ReadBatcher {
  constructor(gateway,{delayMs=2,maxStatements=40,maxBytes=1_800_000}={}) {
    this.gateway=gateway;this.delayMs=delayMs;this.maxStatements=maxStatements;
    this.maxBytes=maxBytes;this.pending=new Map();this.bytes=0;this.timer=null;
  }
  read(statement,{active=()=>true}={}) {
    if(!/^SELECT\s/i.test(statement.sql))return Promise.reject(Error('Read batch accepts SELECT only'));
    const params=statement.params||[];
    if(!Array.isArray(params)||params.length>100||params.some(value=>value!==null&&typeof value!=='string'&&!(typeof value==='number'&&Number.isFinite(value))))
      return Promise.reject(Object.assign(Error('Invalid D1 read parameters'),{code:'invalid-argument'}));
    const key=JSON.stringify(statement),bytes=Buffer.byteLength(key);
    if(bytes>this.maxBytes)return Promise.reject(Object.assign(Error('D1 read exceeds batch limit'),{code:'invalid-argument'}));
    const existing=this.pending.get(key);
    if(existing){existing.active.push({active,feature:Usage.currentFeature()});return existing.promise;}
    if(this.pending.size&&(this.pending.size>=this.maxStatements||this.bytes+bytes>this.maxBytes))void this.flush();
    let resolve,reject;
    const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    this.pending.set(key,{statement,promise,resolve,reject,active:[{active,feature:Usage.currentFeature()}]});this.bytes+=bytes;
    if(!this.timer)this.timer=setTimeout(()=>void this.flush(),this.delayMs);
    return promise;
  }
  async flush() {
    clearTimeout(this.timer);this.timer=null;
    const pending=[...this.pending.values()];this.pending.clear();this.bytes=0;
    const entries=pending.filter(entry=>{const live=entry.active.filter(x=>x.active());if(live.length){const features=new Set(live.map(x=>x.feature));entry.feature=features.size===1?live[0].feature:'shared-read';return true;}entry.resolve(undefined);return false;});
    if(!entries.length)return;
    try {
      const results=await this.gateway(entries.map(entry=>entry.statement),{features:entries.map(entry=>entry.feature)});
      if(!Array.isArray(results)||results.length!==entries.length)throw Error('Invalid D1 read batch response');
      entries.forEach((entry,i)=>entry.resolve(results[i]));
    }catch(error){for(const entry of entries)entry.reject(error);}
  }
}
module.exports={ReadBatcher};
