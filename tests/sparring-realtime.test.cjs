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

 // B12 fixtures use the server-only spend helper, not a new gameplay route.
function spend(h,uid,cost,offset){
  const m=match(h);m.realtime=T.spendStamina(m,uid,cost,at+offset);
  return m;
}
const energy=(s,uid='u1')=>s.actors.find(a=>a.uid===uid);
test('B12 full initial stamina, whole-second tick grid, subsecond remainder and independent actors',async()=>{
  const h=await setup();const initial=await h.state('u1');
  assert.equal(initial.maxStamina,10);assert.equal(initial.staminaRegenMs,1000);
  assert.equal(energy(initial).stamina,10);assert.equal(energy(initial).nextStaminaAtMs,null);
  spend(h,'u1',4,250);
  for(const [offset,n,next] of [[250,6,1000],[999,6,1000],[1000,7,2000],[1999,7,2000],[2000,8,3000],[3001,9,4000],[4000,10,null]]){
    h.set(at+offset);const s=await h.state('u1');assert.equal(energy(s).stamina,n);
    assert.equal(energy(s).nextStaminaAtMs,next===null?null:at+next);
    assert.equal(energy(s,'u2').stamina,10);
    assert.ok(!('staminaTickMs' in energy(s)));
  }
});
test('B12 cap discards surplus whole ticks, spend preserves tick phase, insufficient/stale spend is rejected',async()=>{
  const h=await setup();spend(h,'u1',10,0);const old=structuredClone(match(h));
  assert.throws(()=>T.spendStamina(old,'u1',1,at+999),e=>e.status===409);
  assert.deepEqual(match(h),old);
  spend(h,'u1',1,1500);
  assert.equal(energy(match(h).realtime).stamina,0);assert.equal(energy(match(h).realtime).staminaTickMs,at+1000);
  h.set(at+2000);assert.equal(energy(await h.state('u1')).stamina,1);
  h.set(at+60000);assert.equal(energy(await h.state('u1')).stamina,10);
  spend(h,'u1',7,60500);
  h.set(at+60500);assert.equal(energy(await h.state('u1')).stamina,3);
  h.set(at+60999);assert.equal(energy(await h.state('u1')).stamina,3);
  h.set(at+61000);assert.equal(energy(await h.state('u1')).stamina,4);
  assert.throws(()=>T.spendStamina(match(h),'u1',1,at+59999),e=>e.status===409);
  assert.throws(()=>T.spendStamina(match(h),'u1',0,at+61000),e=>e.status===400);
  assert.throws(()=>T.spendStamina(match(h),'u3',1,at+61000),e=>e.status===403);
  h.set(at+59999);assert.equal(energy(await h.state('u1')).stamina,3);
});
test('B12 many polls, reconnect and tabs project identical stamina without writes or event increments',async()=>{
  const h=await setup();spend(h,'u1',8,0);spend(h,'u2',3,0);
  const before=structuredClone([...h.db.records]);
  h.set(at+2500);
  const views=await Promise.all(Array.from({length:12},(_,i)=>h.state(i%2?'u1':'u2')));
  for(const v of views){assert.equal(energy(v).stamina,4);assert.equal(energy(v,'u2').stamina,9);assert.equal(v.sequence,1);assert.equal(v.revision,0);}
  h.set(at+8000);
  assert.equal(energy(await h.state('u1')).stamina,10);
  assert.deepEqual([...h.db.records],before);
  await assert.rejects(V.state(h.db,'u1',{...h.inputs.u1,stamina:10},{clock:h.clock}),e=>e.status===400);
  await assert.rejects(V.state(h.db,'u1',{...h.inputs.u1,staminaTickMs:at},{clock:h.clock}),e=>e.status===400);
});
test('B12 exact deadline includes last complete tick then freezes; cancellation freezes at partial second',async()=>{
  const h=await setup();spend(h,'u1',10,179000);
  h.set(at+179999);const active=await h.state('u1');assert.equal(energy(active).stamina,0);assert.equal(energy(active).nextStaminaAtMs,at+180000);
  assert.throws(()=>T.spendStamina(match(h),'u1',1,at+180000),e=>e.status===409);
  h.set(at+180000);const finished=await h.state('u1');assert.equal(energy(finished).stamina,1);assert.equal(energy(finished).nextStaminaAtMs,null);
  const stored=structuredClone(match(h));assert.equal(energy(stored.realtime).staminaTickMs,at+180000);
  h.set(at+300000);const replay=await h.state('u1');assert.equal(energy(replay).stamina,1);assert.deepEqual(match(h),stored);
  assert.deepEqual(replay.settlement,finished.settlement);
  const c=await setup();spend(c,'u1',10,0);c.set(at+1999);await c.leave('u2');
  const cancelled=match(c);assert.equal(cancelled.realtime.phase,'cancelled');assert.equal(energy(cancelled.realtime).stamina,1);
  assert.equal(energy(cancelled.realtime).staminaTickMs,at+1000);
  assert.equal(energy(T.view(cancelled,'u1',at+50000)).stamina,1);
  assert.equal(energy(T.view(cancelled,'u1',at+50000)).nextStaminaAtMs,null);
});
test('B12 legacy B11 full records remain readable; malformed or unaligned stamina checkpoints fail closed',async()=>{
  const h=await setup(),m=match(h);
  delete m.realtime.staminaVersion;for(const a of m.realtime.actors)delete a.staminaTickMs;
  const original=structuredClone(m);h.set(at+2500);
  assert.equal(energy(await h.state('u1')).stamina,10);assert.deepEqual(m,original);
  m.realtime.actors[0].stamina=9;await assert.rejects(h.state('u1'),e=>e.status===409);
  m.realtime.actors[0].stamina=10;spend(h,'u1',4,2500);
  assert.equal(match(h).realtime.staminaVersion,1);assert.equal(energy(match(h).realtime).staminaTickMs,at+2000);
  for(const invalid of [at-1000,at+1,at+181000,NaN,null]){
    match(h).realtime.actors[0].staminaTickMs=invalid;
    await assert.rejects(h.state('u1'),e=>e.status===409);
  }
});
test('B12 D1 multi-instance polling never writes stamina; deadline race checkpoints once with stable receipt',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  const h=await setup(db),ref=db.doc(C.matches+'/'+h.room.matchId);
  const m=(await ref.get()).data();m.realtime=T.spendStamina(m,'u1',9,at+178500);await ref.set(m);
  const before=await ref.get(),usersBefore=await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data()));
  h.set(at+179500);
  const polls=await Promise.all([h.state('u1'),h.state('u1',other),h.state('u2',other)]);
  for(const v of polls){assert.equal(energy(v).stamina,2);assert.equal(v.revision,0);}
  const still=await ref.get();assert.equal(still.version,before.version);assert.deepEqual(still.data(),before.data());
  h.set(at+180000);
  const [a,b,c]=await Promise.all([h.state('u1'),h.state('u2',other),h.run('u2','status',{},other)]);
  assert.equal(energy(a).stamina,3);assert.equal(energy(b).stamina,3);assert.deepEqual(a.settlement,b.settlement);assert.equal(c.room.status,'finished');
  const terminal=await ref.get();assert.equal(terminal.version,before.version+1);assert.equal(terminal.data().revision,1);
  assert.equal(energy(terminal.data().realtime).staminaTickMs,at+180000);
  h.set(at+200000);assert.equal(energy(await h.state('u1',other)).stamina,3);assert.equal((await ref.get()).version,terminal.version);
  assert.deepEqual(await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data())),usersBefore);
});
