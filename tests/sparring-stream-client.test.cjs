'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/cultivation/sparring-room-client.js'),'utf8').replace(/^import [^\n]+;\s*$/gm,'').replace(/^export (const|function|async function)\b/gm,'$1');
function harness(){
  let uid='u1',now=100000,serial=0;const timers=new Map(),sessions=[],updates=[],errors=[],ends=[],requests=[];
  const context={getMainUser:()=>uid?{uid}:null,Date:{now:()=>now},AbortController,Error,JSON,Number,Math,
    setTimeout(fn,delay){const id=++serial;timers.set(id,{fn,delay});return id;},
    clearTimeout(id){timers.delete(id);},
    authenticatedMainFetch:async(url,init)=>{requests.push({url,body:JSON.parse(init.body)});return {};},
    readRoomEvents:(response,next,signal,progress)=>new Promise((resolve,reject)=>{
      sessions.push({next,signal,progress,resolve,reject});signal.addEventListener('abort',resolve,{once:true});
    })
  };
  const subscribe=vm.runInNewContext(source+'\nsubscribeRoom',context);
  const room={id:'room1',seatId:'seat1',viewerUid:'u1'};
  const stop=subscribe(room,v=>updates.push(v),e=>errors.push(e),e=>ends.push(e));
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const push=(rev,i=sessions.length-1,extra={})=>sessions[i].next({room:{...room,revision:rev,...extra}});
  const advance=delay=>{const found=[...timers].find(([,v])=>v.delay===delay);assert.ok(found,'retry '+delay);timers.delete(found[0]);now+=delay;found[1].fn();};
  return {stop,flush,push,advance,sessions,updates,errors,ends,requests,timers,changeUid:v=>uid=v};
}
test('A5 client reconnect retains monotone revision and ignores wrong seat, stop cancels timers',async()=>{
  const h=harness();await h.flush();
  assert.equal(h.requests[0].url,'/api/sparring/stream');assert.equal(h.requests[0].body.seatId,'seat1');
  h.push(5);h.push(4);h.push(6,0,{seatId:'wrong'});h.sessions[0].resolve();await h.flush();
  h.advance(1000);await h.flush();h.push(4);h.push(6);
  assert.deepEqual(h.updates.map(v=>v.revision),[5,6]);assert.equal(h.errors.length,0);
  h.stop();await h.flush();assert.equal(h.timers.size,0);
});
test('A5 client repeated network errors back off silently until third failure, terminal denial stops',async()=>{
  const h=harness();await h.flush();
  for(const [i,delay] of [1000,2000,4000].entries()){
    h.sessions[i].reject(Error('network'));await h.flush();assert.equal(h.errors.length,i===2?1:0);h.advance(delay);await h.flush();
  }
  h.sessions[3].reject(Object.assign(Error('expired'),{status:410}));await h.flush();
  assert.equal(h.ends.length,1);assert.equal(h.timers.size,0);h.stop();
});
test('A5 old account cannot deliver or reconnect, including keepalive without changes',async()=>{
  const h=harness();await h.flush();h.push(1);h.changeUid('u2');h.sessions[0].progress();h.push(2);await h.flush();
  assert.deepEqual(h.updates.map(v=>v.revision),[1]);assert.equal(h.timers.size,0);assert.equal(h.sessions[0].signal.aborted,true);
});
