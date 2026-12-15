const test=require('node:test'),assert=require('node:assert/strict');
test('shared weapon read coalesces, reuses mutation and isolates accounts',async()=>{
 const {createManualReadCache}=await import('../public/cultivation/manual-read-cache.mjs');let uid='a',calls=0;const pending=[];
 const cache=createManualReadCache({getUid:()=>uid,fetchState:()=>{calls++;return new Promise(r=>pending.push(r));}});
 const first=cache.read(),second=cache.read();assert.equal(first,second);await Promise.resolve();assert.equal(calls,1);
 const committed={library:[{id:'x',exp:5}]};cache.publish(uid,committed);pending.shift()({library:[]});assert.equal(await first,committed);
 for(let i=0;i<20;i++)assert.equal(await cache.read(),committed);assert.equal(calls,1);
 uid='b';assert.equal(cache.peek(),null);const other=cache.read();await Promise.resolve();pending.shift()({library:[]});await other;assert.equal(calls,2);
 assert.equal(cache.publish('a',committed),false);
});
