'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Codec=require('../public/d1-codec.js');
async function harness(transport){
  let uid='u';const document=new EventTarget();document.hidden=false;
  const window=new EventTarget(),requests=[];
  const user={get uid(){return uid;},getIdToken:async()=> 'id-token'};
  const fetch=async(url,options)=>{
    if(url==='/api/data-config')return {ok:true,json:async()=>({backend:'d1',pollMs:5})};
    requests.push({url,body:JSON.parse(options.body),options});return transport(JSON.parse(options.body),options,requests.length);
  };
  const code=fs.readFileSync(require.resolve('../public/data-store.js'),'utf8')
    .replace(/^import[\s\S]*?;\n/gm,'').replace(/^export /gm,'');
  const context=vm.createContext({globalThis:{QAD1Codec:Codec},getAuth:()=>({currentUser:user}),getApp:()=>({}),fetch,native:{},window,document,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,AbortController,TextDecoder,queueMicrotask,console});
  await vm.runInContext('(async()=>{'+code+'\nthis.api={getFirestore,doc,collection,query,where,limit,startAfter,getDoc,getDocs,runTransaction,updateDoc,onSnapshot};})()',context);
  return {api:context.api,requests,window,document,setUid:v=>{uid=v;}};
}
test('D1 client retries explicit transaction conflicts and uses renewed snapshots',async()=>{
  let revision=1,gold=10,commits=0;
  const h=await harness(async body=>{
    if(body.action==='read')return {ok:true,json:async()=>({exists:true,version:revision,data:{gold}})};
    commits++;if(commits===1){revision++;gold=20;return {ok:false,json:async()=>({code:'aborted',error:'retry'})};}
    assert.equal(body.reads[0].version,2);gold=body.writes[0].data.gold;return {ok:true,json:async()=>({ok:true})};
  });
  const db=h.api.getFirestore(),ref=h.api.doc(db,'users','u');
  await h.api.runTransaction(db,async tx=>{const snap=await tx.get(ref);tx.update(ref,{gold:snap.data().gold+1});});
  assert.equal(commits,2);assert.equal(gold,21);
  assert.equal(h.requests.every(r=>r.options.headers.Authorization==='Bearer id-token'),true);
  assert.equal(ref.parent.id,'users');
});
test('D1 client listener supports Firebase metadata options and cancels stream when unsubscribed',async()=>{
  let streamController,aborted=false;
  const h=await harness(async(body,options)=>{
    assert.equal(body.action,'watch-many');
    options.signal.addEventListener('abort',()=>{aborted=true;streamController.close();});
    const stream=new ReadableStream({start(c){streamController=c;c.enqueue(new TextEncoder().encode('data: '+JSON.stringify({id:body.watches[0].id,result:{exists:true,version:1,data:{gold:10}}})+'\n\n'));}});
    return {ok:true,body:stream};
  });
  let got=0;
  const stop=h.api.onSnapshot(h.api.doc(h.api.getFirestore(),'users','u'),{includeMetadataChanges:true},snap=>{got++;assert.equal(snap.data().gold,10);});
  await new Promise(r=>setTimeout(r,45));assert.equal(got,1);stop();assert.equal(aborted,true);
  await new Promise(r=>setTimeout(r,15));assert.equal(h.requests.length,1);
});

test('back-forward cache suspends and restores listeners; leaving the page permanently stops them',async()=>{
  let connections=0,aborts=0;
  const h=await harness(async(body,options)=>{
    connections++;let controller;
    const stream=new ReadableStream({start(c){controller=c;c.enqueue(new TextEncoder().encode('data: '+JSON.stringify({id:body.watches[0].id,result:{exists:true,version:connections,data:{gold:connections}}})+'\n\n'));}});
    options.signal.addEventListener('abort',()=>{aborts++;controller.close();});
    return {ok:true,body:stream};
  });
  const versions=[];const stop=h.api.onSnapshot(h.api.doc(h.api.getFirestore(),'users','u'),snap=>versions.push(snap.version));
  await new Promise(r=>setTimeout(r,45));
  function lifecycle(name,persisted){const event=new Event(name);Object.defineProperty(event,'persisted',{value:persisted});h.window.dispatchEvent(event);}
  lifecycle('pagehide',true);await new Promise(r=>setTimeout(r,15));
  assert.equal(aborts,1);assert.equal(connections,1);
  lifecycle('pageshow',true);await new Promise(r=>setTimeout(r,90));
  assert.equal(connections,2);assert.deepEqual(versions,[1,2]);
  lifecycle('pagehide',false);lifecycle('pageshow',true);await new Promise(r=>setTimeout(r,70));
  assert.equal(aborts,2);assert.equal(connections,2);stop();
});
test('restoring a cached page under a different account cannot revive old subscriptions',async()=>{
  let connections=0;
  const h=await harness(async(body,options)=>{
    connections++;let controller;
    const stream=new ReadableStream({start(c){controller=c;}});
    options.signal.addEventListener('abort',()=>controller.close());return {ok:true,body:stream};
  });
  const stop=h.api.onSnapshot(h.api.doc(h.api.getFirestore(),'users','u'),()=>{});
  await new Promise(r=>setTimeout(r,35));
  const hide=new Event('pagehide');Object.defineProperty(hide,'persisted',{value:true});h.window.dispatchEvent(hide);
  h.setUid('other');const show=new Event('pageshow');Object.defineProperty(show,'persisted',{value:true});h.window.dispatchEvent(show);
  await new Promise(r=>setTimeout(r,90));assert.equal(connections,1);stop();
});
test('many independent game listeners share one stream and preserve delivery across subscription changes',async()=>{
  let live=0,maxLive=0;
  const h=await harness(async(body,options)=>{
    assert.equal(body.action,'watch-many');live++;maxLive=Math.max(maxLive,live);let streamController;
    const stream=new ReadableStream({start(c){streamController=c;for(const w of body.watches)c.enqueue(new TextEncoder().encode('data: '+JSON.stringify({id:w.id,result:{exists:true,version:1,data:{path:w.target.path}}})+'\n\n'));}});
    options.signal.addEventListener('abort',()=>{live--;streamController.close();},{once:true});return {ok:true,body:stream};
  });
  const received=[],stops=[];
  for(let i=0;i<12;i++)stops.push(h.api.onSnapshot(h.api.doc(h.api.getFirestore(),'gameConfig','catalog'+i),snap=>received.push(snap.data().path)));
  await new Promise(r=>setTimeout(r,45));
  assert.equal(h.requests.length,1);assert.equal(h.requests[0].body.watches.length,12);assert.equal(received.length,12);assert.equal(maxLive,1);
  stops[0]();await new Promise(r=>setTimeout(r,45));
  assert.equal(h.requests.length,2);assert.equal(h.requests[1].body.watches.length,11);assert.equal(received.length,12,'unchanged snapshots are deduplicated on reconnect');assert.equal(maxLive,1);
  for(const stop of stops)stop();await new Promise(r=>setTimeout(r,30));assert.equal(live,0);
});
