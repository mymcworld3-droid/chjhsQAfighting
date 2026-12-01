'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sparring-contract.cjs'),R=require('../sparring-room-service.cjs'),T=require('../sparring-realtime-rules.cjs'),V=require('../sparring-realtime-service.cjs'),Q=require('../sparring-quiz-service.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000,C=S.COLLECTIONS;
let serial=0;
const op=()=> 'b11-operation-'+(++serial);
async function setup(db=database(),mode='realtime',{start=true}={}){
  let now=at;const clock=()=>now;
  const run=(uid,action,data={},store=db)=>R.perform(store,uid,{action,...(action==='status'?{}:{operationId:op()}),...data},{now:clock});
  const a=(await run('u1','create',{settings:{battleMode:mode}})).room;
  const b=(await run('u2','join',{code:a.code})).room;
  const ready=(uid,r)=>run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
  await Promise.all([ready('u1',(await run('u1','status')).room),ready('u2',b)]);
  const host=(await run('u1','status')).room;
  const body={action:'start',operationId:op(),roomId:host.id,seatId:host.seatId,expectedRevision:host.revision};
  const begin=(store=db)=>R.perform(store,'u1',body,{now:clock});
  const room=start?(await begin()).room:host;
  const inputs={u1:{matchId:room.matchId,seatId:a.seatId},u2:{matchId:room.matchId,seatId:b.seatId}};
  const state=(uid,store=db)=>V.state(store,uid,inputs[uid],{clock});
  return {db,room,inputs,state,run,begin,clock,set:v=>now=v,leave:uid=>run(uid,'leave',{roomId:room.id,seatId:inputs[uid].seatId})};
}
const match=h=>h.db.records.get(C.matches+'/'+h.room.matchId);
test('B11 independent timeline starts atomically at server reservation, two viewers share deadline, no polling writes',async()=>{
  const h=await setup();
  assert.equal(h.room.matchStatus,'active');
  const m=match(h);assert.equal(m.status,'active');assert.equal(m.quiz,undefined);assert.equal(m.clocks,null);assert.deepEqual(m.actors,[]);
  assert.equal(m.realtime.startedAtMs,at);assert.equal(m.realtime.deadlineMs,at+180000);
  assert.deepEqual(m.realtime.events,[{sequence:1,type:'start',atMs:at}]);
  const snapshot=structuredClone([...h.db.records]);h.set(at+999);
  const [a,b]=await Promise.all([h.state('u1'),h.state('u2')]);
  assert.equal(a.remainingMs,179001);assert.equal(a.elapsedMs,999);
  assert.equal(b.deadlineMs,a.deadlineMs);assert.equal(a.sequence,1);
  assert.deepEqual(a.actors.map(x=>[x.hp,x.maxHp,x.stamina]),[[2000,2000,10],[2000,2000,10]]);
  assert.ok(!JSON.stringify(a).includes(h.inputs.u2.seatId));assert.ok(!('powerSnapshots' in a));assert.ok(!('round' in a));
  assert.deepEqual([...h.db.records],snapshot);
  h.set(at-1000);assert.equal((await h.state('u1')).remainingMs,180000);
  h.set(at+1000);const replay=await h.begin();assert.equal(replay.replayed,true);assert.equal(replay.room.matchId,h.room.matchId);
  assert.deepEqual(match(h),m);
});
test('B11 exact deadline, immutable receipt, no permanent data changes, reconnect and separate return',async()=>{
  const h=await setup(),before=structuredClone([...h.db.records].filter(([k])=>!k.startsWith('sparring')));
  h.set(at+179999);assert.equal((await h.state('u1')).phase,'active');
  h.set(at+180000);
  const [a,b]=await Promise.all([h.state('u1'),h.state('u2')]);
  assert.equal(a.phase,'finished');assert.equal(a.remainingMs,0);assert.equal(a.sequence,2);
  assert.deepEqual(a.events,[{sequence:1,type:'start',atMs:at},{sequence:2,type:'deadline',atMs:at+180000}]);
  assert.deepEqual(a.settlement,b.settlement);assert.equal(a.settlement.winner,'draw');assert.equal(a.settlement.reason,'time-limit');
  const receipt=h.db.records.get(C.operations+'/'+a.settlement.receiptId);assert.equal(receipt.battleMode,'realtime');
  assert.equal(match(h).status,'finished');assert.equal((await h.run('u2','status')).room.status,'finished');
  h.set(at+300000);assert.deepEqual((await h.state('u1')).settlement,a.settlement);
  await h.leave('u1');assert.equal((await h.run('u1','status')).room,null);
  assert.equal((await h.run('u2','status')).room.status,'finished');
  await h.leave('u2');assert.equal((await h.run('u2','status')).room,null);
  assert.deepEqual((await h.state('u2')).settlement,a.settlement);
  assert.deepEqual([...h.db.records].filter(([k])=>!k.startsWith('sparring')),before);
});
test('B11 mode, account, seat, request clock and operation spoofing are rejected',async()=>{
  const h=await setup();
  for(const payload of [{now:at+180000},{elapsedMs:180000},{hp:0},{type:'move'},{operationId:'fake-op-123'},{round:1}]){
    await assert.rejects(V.state(h.db,'u1',{...h.inputs.u1,...payload},{clock:h.clock}),e=>e.status===400);
  }
  await assert.rejects(V.state(h.db,'u3',h.inputs.u1,{clock:h.clock}),e=>e.status===403);
  await assert.rejects(V.state(h.db,'u2',h.inputs.u1,{clock:h.clock}),e=>e.status===403);
  await assert.rejects(Q.state(h.db,'u1',h.inputs.u1,{clock:h.clock}),e=>e.status===410);
  await assert.rejects(Q.prepare(h.db,'u1',h.inputs.u1,{clock:h.clock}),e=>e.status===410);
  const turn=await setup(database(),'turnBased');
  await assert.rejects(turn.state('u1'),e=>e.status===410);
  assert.equal((await Q.state(turn.db,'u1',turn.inputs.u1,{clock:turn.clock})).phase,'answer');
  const m=match(h);m.realtime.deadlineMs++;
  await assert.rejects(h.state('u1'),e=>e.status===409);
});
test('B11 delayed first poll and lobby deadline reconciliation use original deadline, not connection time',async()=>{
  const h=await setup();h.set(at+400000);
  const room=(await h.run('u2','status')).room;
  assert.equal(room.status,'finished');assert.equal(room.matchStatus,'finished');
  const s=await h.state('u1');assert.equal(s.settlement.finishedAtMs,at+180000);
  const late=await setup();late.set(at+R.TTL_MS);
  assert.equal((await late.run('u1','status')).room,null);
  assert.equal(match(late).status,'finished');assert.equal(match(late).result.finishedAtMs,at+180000);
  await assert.rejects(late.state('u2'),e=>e.status===410);
});
test('B11 pre-deadline leave cancels, at-deadline leave settles exactly once',async()=>{
  const h=await setup();h.set(at+179999);await h.leave('u1');
  const m=match(h);assert.equal(m.status,'cancelled');assert.equal(m.realtime.phase,'cancelled');
  assert.deepEqual(m.realtime.events.at(-1),{sequence:2,type:'cancel',atMs:at+179999});
  assert.equal(m.result,null);await assert.rejects(h.state('u2'),e=>e.status===410);
  const other=await setup();other.set(at+180000);await other.leave('u1');
  const result=await other.state('u2');assert.equal(result.phase,'finished');
  assert.equal((await other.run('u1','status')).room,null);
  assert.equal((await other.run('u2','status')).room.status,'finished');
});
test('B11 rejects room with insufficient remaining TTL without partial start',async()=>{
  const h=await setup(database(),'realtime',{start:false});h.set(at+R.TTL_MS-180000);
  await assert.rejects(h.begin(),e=>e.status===409);
  assert.equal((await h.run('u1','status')).room.status,'ready');
  assert.ok(![...h.db.records.keys()].some(k=>k.startsWith(C.matches+'/')));
});
test('B11 D1 cross-instance deadline/status race persists one result and timeline',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123},profile:{educationLevel:'高中一年級'}});
  const h=await setup(db);
  const before=await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data()));
  h.set(at+180000);
  const [a,b,c]=await Promise.all([h.state('u1'),h.state('u2',other),h.run('u2','status',{},other)]);
  assert.deepEqual(a.settlement,b.settlement);assert.equal(c.room.status,'finished');
  const stored=(await other.doc(C.matches+'/'+h.room.matchId).get()).data();
  assert.equal(stored.revision,1);assert.equal(stored.realtime.sequence,2);
  const receipt=(await db.doc(C.operations+'/'+a.settlement.receiptId).get()).data();assert.deepEqual(receipt.result,a.settlement);
  assert.deepEqual(await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data())),before);
});
test('B11 production route is hard disabled and only state is registered',async()=>{
  const Api=require('../sparring-realtime-api.cjs');let checked=false;
  const res={code:200,set(){},status(n){this.code=n;return this;},json(v){this.body=v;}};
  await Api.createHandler({verify:async()=>{checked=true;}})({},res);
  assert.equal(res.code,404);assert.equal(checked,false);assert.equal(S.ENABLED,false);
  const routes=[];Api({post:(path,handler)=>routes.push(path)});
  assert.deepEqual(routes,['/api/sparring/realtime/state']);
});

test('B11 mixed D1 read versions retry rather than overwrite terminal receipt',async()=>{
  const h=await setup();const original=structuredClone(match(h));h.set(at+180000);
  const done=await h.state('u1');
  const completed=structuredClone(match(h)),room=h.db.records.get(C.rooms+'/'+h.room.id);
  // Simulate a stale active match read with newer terminal room; D1 must
  // restart the transaction, not return an inconsistency or rewrite result.
  let attempts=0;
  const db={...h.db,isD1:true,async runTransaction(work){
    for(;;){
      attempts++;
      try{return await h.db.runTransaction(tx=>work({...tx,get:async r=>{
        if(attempts===1&&r.key===C.matches+'/'+h.room.matchId)return {exists:true,data:()=>structuredClone(original)};
        return tx.get(r);
      }}));}catch(e){if(e.code!=='aborted'||attempts>=2)throw e;}
    }
  }};
  const replay=await V.state(db,'u2',h.inputs.u2,{clock:h.clock});
  assert.equal(attempts,2);assert.deepEqual(replay.settlement,done.settlement);
  assert.deepEqual(match(h),completed);assert.deepEqual(h.db.records.get(C.rooms+'/'+h.room.id),room);
});
