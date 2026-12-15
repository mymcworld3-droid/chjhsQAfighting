const test=require('node:test'),assert=require('node:assert/strict');
const factory=()=>import('../public/cultivation/tower-preview-cache.mjs');
const data=(stage=1)=>({progress:{seed:'abc',stage,best:stage-1},active:null});
test('login, home and tower share one pending read; repeated open and return use cache',async()=>{
 const {createTowerPreviewCache}=await factory();let calls=0,resolve,time=100;
 const cache=createTowerPreviewCache({getUid:()=> 'u',now:()=>time,fetchPreview:()=>{calls++;return new Promise(r=>resolve=r)}});
 const a=cache.read({background:true}),b=cache.read({refresh:true});assert.equal(a,b);
 await Promise.resolve();assert.equal(calls,1);resolve(data());await a;
 for(let i=0;i<40;i++)await cache.read({refresh:true});
 assert.equal(calls,1);
 cache.publish('u',data(2));await cache.read();assert.equal(cache.peek().progress.stage,2);assert.equal(calls,1);
 time+=300001;const fresh=cache.read({refresh:true});await Promise.resolve();assert.equal(calls,2);resolve(data(2));await fresh;
});
test('old account and in-flight reads cannot overwrite a newer battle response',async()=>{
 const {createTowerPreviewCache}=await factory();let uid='a';const resolves=[];
 const cache=createTowerPreviewCache({getUid:()=>uid,fetchPreview:()=>new Promise(r=>resolves.push(r))});
 const old=cache.read();await Promise.resolve();uid='b';assert.equal(cache.peek(),null);
 const next=cache.read();await Promise.resolve();resolves.shift()(data(99));assert.equal(await old,null);
 cache.publish('b',data(5));resolves.shift()(data(1));await next;assert.equal(cache.peek().progress.stage,5);
 assert.equal(cache.publish('a',data(99)),false);
});
test('failed preload does not loop, manual recovery is throttled',async()=>{
 const {createTowerPreviewCache}=await factory();let time=0,calls=0;
 const cache=createTowerPreviewCache({getUid:()=> 'u',now:()=>time,fetchPreview:async()=>{calls++;if(calls===1)throw Error('offline');return data(3)}});
 await assert.rejects(cache.read({background:true}),/offline/);
 for(let i=0;i<10;i++)assert.equal(await cache.read({background:true}),null);
 await assert.rejects(cache.read({refresh:true}),/offline/);assert.equal(calls,1);
 time=30001;await cache.read({refresh:true});assert.equal(calls,2);assert.equal(cache.peek().progress.stage,3);
});
