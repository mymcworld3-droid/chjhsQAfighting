'use strict';
// Only display-only browser reads use this cache. Never transaction/authorization reads.
class PublicReadCache{
  constructor({ttlMs=5000,max=128,clock=Date.now}={}){this.ttlMs=ttlMs;this.max=max;this.clock=clock;this.entries=new Map();}
  read(key,group,load){
    const old=this.entries.get(key);
    if(old&&(old.pending||old.expires>this.clock()))return old.promise;
    this.entries.delete(key);
    while(this.entries.size>=this.max)this.entries.delete(this.entries.keys().next().value);
    const entry={group,pending:true,expires:0,promise:null};
    entry.promise=Promise.resolve().then(load).then(value=>{entry.pending=false;entry.expires=this.clock()+this.ttlMs;return value;},error=>{if(this.entries.get(key)===entry)this.entries.delete(key);throw error;});
    this.entries.set(key,entry);return entry.promise;
  }
  invalidate(groups){for(const [key,entry] of this.entries)if(!groups||groups.has(entry.group))this.entries.delete(key);}
}
module.exports={PublicReadCache};
