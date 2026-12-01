'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const R=require('../sparring-room-service.cjs'),Api=require('../sparring-room-api.cjs'),Stream=require('../sparring-room-stream.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000,opts={now:()=>at};
const run=(db,uid,body)=>R.perform(db,uid,body,opts);
function response(){
  const req=new EventEmitter(),res=new EventEmitter(),packets=[];
  Object.assign(res,{writableLength:0,set(){},flushHeaders(){},write(v){if(v.startsWith('data: '))packets.push(JSON.parse(v.slice(6)));return true;},end(){this.writableEnded=true;this.emit('close');}});
  return {req,res,packets};
}
test('A5 stream projects members only, ignores duplicate/old revision and closes on seat replacement',async()=>{
  const db=database(),a=(await run(db,'u1',{action:'create',operationId:'create-a5'})).room;
  const raw=()=>structuredClone(db.records.get(R.COLLECTIONS.rooms+'/'+a.id));
  const {req,res,packets}=response();let callback,unsub=0,released=0;
  Stream.streamRoom({req,res,ref:{onSnapshot(cb){callback=cb;return()=>unsub++;}},uid:'u1',initial:a,project:R.streamView,clock:()=>at,release:()=>released++});
  const emit=r=>callback({exists:true,data:()=>r});
  emit(raw());assert.equal(packets.length,1);
  await run(db,'u2',{action:'join',operationId:'join-a500',code:a.code});const latest=raw();emit(latest);emit({...latest,revision:0});emit({...latest,status:'closed',revision:0});
  assert.equal(packets.length,2);assert.equal(packets[1].room.members.length,2);
  assert.ok(packets[1].room.members.every(m=>!Object.hasOwn(m,'seatId')));
  const changed=structuredClone(latest);changed.members[0].seatId='a'.repeat(64);changed.revision++;
  emit(changed);assert.equal(packets.at(-1).status,410);assert.equal(unsub,1);assert.equal(released,1);
  req.emit('aborted');assert.equal(released,1);
});
test('A5 abort, slow consumer, finite lease, synchronous invalidation release listener',async()=>{
  const initial={id:'room',seatId:'seat',revision:1,expiresAtMs:at+10000};
  for(const mode of ['abort','slow','lease','sync']){
    const {req,res}=response();let released=0,unsub=0,callback;
    Stream.streamRoom({req,res,ref:{onSnapshot(cb){callback=cb;if(mode==='sync')cb({exists:false});return()=>unsub++;}},uid:'u1',initial,project:r=>r,clock:()=>at,release:()=>released++,keepaliveMs:5,ttlMs:mode==='lease'?10:10000});
    if(mode==='abort')req.emit('aborted');
    if(mode==='slow'){res.writableLength=1000000;callback({exists:true,data:()=>({...initial,revision:2})});}
    if(mode==='lease')await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(released,1,mode);assert.equal(unsub,1,mode);
  }
});
test('A5 per-process limiter bounds simultaneous connections and releases idempotently',()=>{
  const limit=Stream.createLimiter(),one=limit('u1'),two=limit('u1');
  assert.ok(one&&two);assert.equal(limit('u1'),null);one();one();const again=limit('u1');assert.ok(again);again();two();
  const all=Array.from({length:Stream.MAX_TOTAL},(_,i)=>limit('user'+i));assert.ok(all.every(Boolean));assert.equal(limit('overflow'),null);all.forEach(fn=>fn());
});
test('A5 endpoint hard-gated and denies mismatched seat without listener',async()=>{
  const db=database(),a=(await run(db,'u1',{action:'create',operationId:'create-a5'})).room;let verified=0;
  const verify=async()=>{verified++;return 'u2';};
  const makeRes=()=>({code:200,set(){},status(code){this.code=code;return this;},json(v){this.body=v;return this;}});
  const req={body:{roomId:a.id,seatId:a.seatId}};
  let res=makeRes();await Api.createStreamHandler({verify,resolveA:()=>({db})})(req,res);
  assert.equal(res.code,404);assert.equal(verified,0);
  res=makeRes();await Api.createStreamHandler({enabled:true,verify,resolveA:()=>({db}),perform:(db,uid,body)=>run(db,uid,body)})(req,res);
  assert.equal(res.code,410);assert.equal(verified,1);
});
test('A5 actual D1 subscription sees cross-instance transaction and closes on host leave',async()=>{
  const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=setup(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid});
  const a=(await run(db,'u1',{action:'create',operationId:'create-a5'})).room;
  const {req,res,packets}=response();let released=0;
  Stream.streamRoom({req,res,ref:db.collection(R.COLLECTIONS.rooms).doc(a.id),uid:'u1',initial:a,project:R.streamView,clock:()=>at,release:()=>released++});
  const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,20));}assert.fail('snapshot timeout');};
  try{
    await run(other,'u2',{action:'join',operationId:'join-a500',code:a.code});await until(()=>packets.some(p=>p.room?.members.length===2));
    await run(other,'u1',{action:'leave',operationId:'leave-a50',roomId:a.id,seatId:a.seatId});await until(()=>packets.some(p=>p.status===410));assert.equal(released,1);
  }finally{req.emit('aborted');}
});
