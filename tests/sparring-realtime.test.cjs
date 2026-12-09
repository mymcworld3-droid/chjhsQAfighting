'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sparring-contract.cjs'),R=require('../sparring-room-service.cjs'),T=require('../sparring-realtime-rules.cjs'),V=require('../sparring-realtime-service.cjs'),Q=require('../sparring-quiz-service.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000,C=S.COLLECTIONS;
let serial=0;
const op=()=> 'b11-operation-'+(++serial);
async function setup(db=database(),mode='realtime',{start=true,mapId='courtyard'}={}){
  let now=at;const clock=()=>now;
  const run=(uid,action,data={},store=db)=>R.perform(store,uid,{action,...(action==='status'?{}:{operationId:op()}),...data},{now:clock});
  const a=(await run('u1','create',{settings:{battleMode:mode,mapId}})).room;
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
  const h=await setup(),before=structuredClone([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')));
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
  assert.deepEqual([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')),before);
  const analytics=[...h.db.records].filter(([k])=>k.startsWith('playerAnalyticsEvents/')).map(([,v])=>v);
  assert.equal(analytics.length,2);
  assert.deepEqual(analytics.map(v=>[v.uid,v.type,v.outcome]).sort(),[['u1','verified_battle','draw'],['u2','verified_battle','draw']]);
  assert.ok(analytics.every(v=>v.mode==='sparring'&&!('question' in v)&&!('choice' in v)));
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
test('B11/B14 production routes are hard disabled and only state/move/attack are registered',async()=>{
  const Api=require('../sparring-realtime-api.cjs');let checked=false;
  const res={code:200,set(){},status(n){this.code=n;return this;},json(v){this.body=v;}};
  await Api.createHandler({verify:async()=>{checked=true;}})({},res);
  assert.equal(res.code,404);assert.equal(checked,false);assert.equal(S.ENABLED,false);
  const routes=[];Api({post:(path,handler)=>routes.push(path)});
  assert.deepEqual(routes,['/api/sparring/realtime/state','/api/sparring/realtime/move','/api/sparring/realtime/attack']);
  await Api.createHandler({action:'attack',verify:async()=>{checked=true;}})({},res);assert.equal(res.code,404);assert.equal(checked,false);
  await Api.createHandler({action:'move',verify:async()=>{checked=true;}})({},res);assert.equal(res.code,404);assert.equal(checked,false);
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

const moveBody=(h,uid,x,y,expectedPositionRevision=0,operationId=op())=>({...h.inputs[uid],x,y,expectedPositionRevision,operationId});
const moving=(h,uid,body,db=h.db)=>V.move(db,uid,body,{clock:h.clock});
test('B13 all legal maps share original geometry and spawns; movement path costs one per cell',async()=>{
  const Rules=require('../public/cultivation/tactical-rules.js');
  for(const mapId of S.MAP_IDS){
    const h=await setup(database(),'realtime',{mapId}),m=match(h),v=await h.state('u1');
    const original=Rules.create({id:m.id,mode:'pvp',map:mapId,players:m.powerSnapshots.map(p=>p.actor),now:at,simultaneous:true});
    assert.deepEqual([v.map,v.width,v.height,v.terrain,v.blocks],[original.map,original.width,original.height,original.terrain,original.blocks]);
    assert.deepEqual(v.actors.map(a=>[a.x,a.y]),original.actors.map(a=>[a.x,a.y]));
    h.set(at+250);
    const dest={x:2,y:v.actors[0].y};
    const a=await moving(h,'u1',moveBody(h,'u1',dest.x,dest.y));
    assert.equal(a.operation.cost,1);assert.equal(energy(a.state).stamina,9);
    assert.deepEqual(a.operation.path,[{x:1,y:dest.y},dest]);assert.equal(energy(a.state).positionRevision,1);
    assert.equal(a.state.sequence,2);assert.equal(a.state.revision,1);
    assert.deepEqual((await h.state('u2')).events,a.state.events);
  }
});
test('B13 simultaneous independent moves and same-cell competition; first committed wins',async()=>{
  const h=await setup();h.set(at+100);
  const before=structuredClone([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')));
  const both=await Promise.all([moving(h,'u1',moveBody(h,'u1',2,3)),moving(h,'u2',moveBody(h,'u2',4,3))]);
  assert.equal(both.length,2);assert.deepEqual((await h.state('u1')).actors.map(a=>[a.x,a.y,a.stamina]),[[2,3,9],[4,3,9]]);
  const results=await Promise.allSettled([moving(h,'u1',moveBody(h,'u1',3,3,1)),moving(h,'u2',moveBody(h,'u2',3,3,1))]);
  assert.equal(results.filter(a=>a.status==='fulfilled').length,1);
  assert.equal(results.filter(a=>a.status==='rejected'&&a.reason.status===409).length,1);
  const v=await h.state('u1');assert.equal(v.actors.filter(a=>a.x===3&&a.y===3).length,1);
  assert.deepEqual(v.actors.map(a=>a.stamina).sort(),[8,9]);assert.equal(v.sequence,4);
  assert.deepEqual([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')),before);
});
test('B13 obstacles, occupied cells, bad positions, stale tabs, receipt replay and spoofing',async()=>{
  const h=await setup();h.set(at+250);
  const old=structuredClone(match(h));
  for(const [x,y] of [[3,1],[5,3],[1,3],[10,8]])await assert.rejects(moving(h,'u1',moveBody(h,'u1',x,y)),e=>e.status===409);
  await assert.rejects(moving(h,'u1',{...moveBody(h,'u1',2,3),cost:0}),e=>e.status===400);
  await assert.rejects(moving(h,'u2',moveBody(h,'u1',2,3)),e=>e.status===403);
  assert.deepEqual(match(h),old);
  const body=moveBody(h,'u1',4,1),a=await moving(h,'u1',body);
  assert.equal(a.operation.cost,a.operation.path.length-1);assert.equal(a.operation.cost,5);
  assert.ok(!a.operation.path.some(p=>p.x===3&&p.y===1));
  const snapshot=structuredClone(match(h)),replay=await moving(h,'u1',body);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.operation,a.operation);assert.deepEqual(match(h),snapshot);
  await assert.rejects(moving(h,'u1',{...body,x:2}),e=>e.status===409);
  await assert.rejects(moving(h,'u1',moveBody(h,'u1',2,3)),e=>e.status===409);
  const c=await moving(h,'u1',moveBody(h,'u1',4,2,1));assert.equal(energy(c.state).stamina,4);
  assert.equal((await moving(h,'u1',body)).state.sequence,3);
  h.set(at+1000);assert.equal(energy(await h.state('u1')).stamina,5);
});
test('B13 insufficient energy, legacy geometry, cutoff and terminal operation replay',async()=>{
  const h=await setup();const m=match(h);delete m.realtime.movementVersion;
  for(const a of m.realtime.actors){delete a.x;delete a.y;delete a.positionRevision;}
  assert.equal(energy(await h.state('u1')).x,1);
  spend(h,'u1',10,0);h.set(at+999);
  await assert.rejects(moving(h,'u1',moveBody(h,'u1',2,3)),e=>e.status===409);
  h.set(at+1000);const body=moveBody(h,'u1',2,3);
  const a=await moving(h,'u1',body);assert.equal(energy(a.state).stamina,0);
  assert.equal(match(h).realtime.movementVersion,1);
  h.set(at+180000);
  await assert.rejects(moving(h,'u1',moveBody(h,'u1',3,3,1)),e=>e.status===409);
  assert.equal(match(h).status,'finished');
  const result=await moving(h,'u1',body);assert.equal(result.replayed,true);assert.equal(result.state.phase,'finished');
  assert.deepEqual(result.operation,a.operation);assert.equal(result.state.events.at(-1).type,'deadline');
  assert.equal(energy(result.state).x,2);
});
test('B13 actual D1 cross-instance atomic move, operation replay and collision',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  const h=await setup(db);h.set(at+250);
  const body=moveBody(h,'u1',2,3),peer=moveBody(h,'u2',4,3);
  const results=await Promise.all([moving(h,'u1',body,db),moving(h,'u1',body,other),moving(h,'u2',peer,other)]);
  assert.equal(results.filter(x=>x.replayed).length,1);
  const v=await h.state('u1',other);assert.deepEqual(v.actors.map(a=>[a.x,a.y,a.stamina]),[[2,3,9],[4,3,9]]);
  assert.equal(v.sequence,3);assert.equal(v.revision,2);
  const race=await Promise.allSettled([moving(h,'u1',moveBody(h,'u1',3,3,1),db),moving(h,'u2',moveBody(h,'u2',3,3,1),other)]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  const final=await h.state('u2',db);assert.equal(final.actors.filter(a=>a.x===3).length,1);assert.equal(final.sequence,4);
  h.set(at+180000);const terminal=await h.state('u1',other);assert.equal(terminal.phase,'finished');assert.equal(terminal.sequence,5);
});
test('B13 forged event paths or positions fail closed',async()=>{
  const h=await setup();await moving(h,'u1',moveBody(h,'u1',2,3));
  const m=match(h);m.realtime.events[1].path[1]={x:3,y:1};
  await assert.rejects(h.state('u1'),e=>e.status===409);
});

const attackBody=(h,uid,x,y,expectedPositionRevision=1,skillId='attack',operationId=op())=>({...h.inputs[uid],x,y,expectedPositionRevision,skillId,operationId});
const attacking=(h,uid,body,db=h.db)=>V.attack(db,uid,body,{clock:h.clock});
async function approach(h){
  h.set(at+250);await moving(h,'u1',moveBody(h,'u1',2,3));await moving(h,'u2',moveBody(h,'u2',4,3));
}
test('B14 direct simultaneous attacks use same pre-damage board, both pay, no turn or cooldown',async()=>{
  const h=await setup();await approach(h);
  const a=attackBody(h,'u1',4,3),b=attackBody(h,'u2',2,3);
  const first=await attacking(h,'u1',a);assert.equal(first.state.pendingAttack.uid,'u1');
  assert.equal(energy(first.state).stamina,7);assert.equal(energy(first.state,'u2').hp,2000);
  const replay=await attacking(h,'u1',a);assert.equal(replay.replayed,true);assert.deepEqual(replay.operation,first.operation);
  const second=await attacking(h,'u2',b);assert.equal(second.state.pendingAttack,undefined);
  assert.deepEqual(second.state.actors.map(a=>[a.hp,a.stamina]),[[1600,7],[1600,7]]);
  assert.equal(second.state.events.at(-1).type,'attack-resolve');
  assert.deepEqual(second.state.events.at(-1).intents,[first.operation.sequence,second.operation.sequence]);
  for(let i=0;i<3;i++)await attacking(h,'u1',attackBody(h,'u1',4,3));
  h.set(at+350);const v=await h.state('u2');assert.equal(energy(v).stamina,1);
  assert.equal(energy(v,'u2').hp,400);assert.equal(v.pendingAttack,undefined);
});
test('B14 shield absorption, geometric miss, invalid range and spoofing',async()=>{
  const h=await setup();await approach(h);match(h).realtime.actors[1].shield=250;
  const snapshot=structuredClone(match(h));
  await assert.rejects(attacking(h,'u1',{...attackBody(h,'u1',4,3),damage:99999}),e=>e.status===400);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',6,3)),e=>e.status===409);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',3,1)),e=>e.status===409);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3,1,'breath')),e=>e.status===409);
  assert.deepEqual(match(h),snapshot);
  await attacking(h,'u1',attackBody(h,'u1',4,3));h.set(at+350);
  const v=await h.state('u2');assert.equal(energy(v,'u2').shield,0);assert.equal(energy(v,'u2').hp,1850);
  await attacking(h,'u1',attackBody(h,'u1',2,2));h.set(at+450);
  assert.equal(energy(await h.state('u2'),'u2').hp,1850);
});
test('B14 simultaneous lethal attacks produce one draw, freeze stamina and replay receipt',async()=>{
  const h=await setup();await approach(h);for(const a of match(h).realtime.actors)a.hp=400;
  const a=attackBody(h,'u1',4,3),b=attackBody(h,'u2',2,3);
  await attacking(h,'u1',a);const result=await attacking(h,'u2',b);
  assert.equal(result.state.phase,'finished');assert.equal(result.state.settlement.winner,'draw');
  assert.equal(result.state.settlement.reason,'hp');assert.equal(result.state.settlement.finishedAtMs,at+250);
  assert.deepEqual(result.state.actors.map(a=>a.hp),[0,0]);assert.equal(result.state.remainingMs,0);
  const before=structuredClone(match(h));h.set(at+50000);
  assert.deepEqual((await attacking(h,'u1',a)).state.settlement,result.state.settlement);
  assert.equal(energy(await h.state('u1')).stamina,7);assert.deepEqual(match(h),before);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3)),e=>e.status===409);
});
test('B14 move flushes accepted attack; lethal result cannot be escaped by move or leave',async()=>{
  const h=await setup();await approach(h);match(h).realtime.actors[1].hp=400;
  await attacking(h,'u1',attackBody(h,'u1',4,3));
  await assert.rejects(moving(h,'u2',moveBody(h,'u2',4,4,1)),e=>e.status===409);
  assert.equal((await h.state('u2')).settlement.winner,'u1');
  const other=await setup();await approach(other);match(other).realtime.actors[1].hp=400;
  await attacking(other,'u1',attackBody(other,'u1',4,3));await other.leave('u2');
  assert.equal((await other.state('u1')).settlement.winner,'u1');
  const third=await setup();await approach(third);await moving(third,'u2',moveBody(third,'u2',4,4,1));
  await attacking(third,'u1',attackBody(third,'u1',4,3));third.set(at+350);
  assert.equal(energy(await third.state('u2'),'u2').hp,2000);
});
test('B14 frozen weapon skills only; original coefficients, no retired or locked skill',async()=>{
  const db=database(),M=require('../public/cultivation/manual-rules.js');
  db.records.set('tacticalManuals/u1',{weaponIds:['sword-wind',null],books:{'sword-wind':{exp:0}}});
  const h=await setup(db);await approach(h);
  const snapshot=match(h).powerSnapshots[0],sk=snapshot.skillStats['wind-slash'];assert.ok(sk);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3)),e=>e.status===409);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3,1,'wind-step')),e=>e.status===409);
  await attacking(h,'u1',attackBody(h,'u1',4,3,1,'wind-slash'));h.set(at+350);
  const v=await h.state('u1');assert.equal(energy(v,'u2').hp,2000-Math.round(snapshot.attack*sk.power));assert.equal(energy(v).stamina,9-sk.cost);
  assert.equal(M.BY_SKILL['breath'],undefined);
});
test('B14 D1 cross-instance simultaneous cast and duplicate receipt; isolated permanent records',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  const h=await setup(db);await approach(h);const before=await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data()));
  const a=attackBody(h,'u1',4,3),b=attackBody(h,'u2',2,3);
  const result=await Promise.all([attacking(h,'u1',a,db),attacking(h,'u1',a,other),attacking(h,'u2',b,other)]);
  assert.equal(result.filter(x=>x.replayed).length,1);
  const v=await h.state('u1',other);assert.deepEqual(v.actors.map(a=>[a.hp,a.stamina]),[[1600,7],[1600,7]]);
  assert.equal(v.events.filter(e=>e.type==='attack-intent').length,2);assert.equal(v.events.filter(e=>e.type==='attack-resolve').length,1);
  h.set(at+180000);const terminal=await h.state('u2');assert.equal(terminal.settlement.reason,'time-limit');assert.equal(terminal.settlement.winner,'draw');
  assert.deepEqual(await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data())),before);
});

function equip(db,uid,id,level=20){
  const M=require('../public/cultivation/manual-rules.js');
  db.records.set('tacticalManuals/'+uid,{weaponIds:[id,null],books:{[id]:{exp:M.totalExpForLevel(level)}}});
}
test('B14 existing chain fist can advance into dead target tile and still settle; invalid focus target rejected',async()=>{
  const db=database();equip(db,'u1','body-dragon');
  const h=await setup(db);await approach(h);
  await moving(h,'u1',moveBody(h,'u1',3,3,1));match(h).realtime.actors[1].hp=1;
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3,2,'dragon-roar')),e=>e.status===409);
  const v=(await attacking(h,'u1',attackBody(h,'u1',4,3,2,'dragon-guard'))).state;
  assert.equal(v.phase,'finished');assert.equal(v.settlement.winner,'u1');assert.equal(energy(v,'u2').hp,0);
  assert.equal(energy(v).x,4);assert.equal(energy(v,'u2').x,4);assert.equal(energy(v).positionRevision,3);
  assert.deepEqual((await h.state('u2')).settlement,v.settlement);
});
test('B14 displacement updates opponent position revision and rejects stale move; no overlapping live actors',async()=>{
  const db=database();equip(db,'u1','sword-wind');
  const h=await setup(db);await approach(h);
  const v=(await attacking(h,'u1',attackBody(h,'u1',4,3,1,'wind-thousand'))).state;
  assert.equal(v.pendingAttack,undefined);assert.equal(energy(v,'u2').x,6);assert.equal(energy(v,'u2').positionRevision,2);
  assert.notEqual(energy(v).x,energy(v,'u2').x);
  await assert.rejects(moving(h,'u2',moveBody(h,'u2',5,3,1)),e=>e.status===409);
  const next=await moving(h,'u2',moveBody(h,'u2',5,3,2));assert.equal(energy(next.state,'u2').x,5);
});
test('B14 instantaneous time weapon objects persist and feed later unlocked attack; no turn advancement',async()=>{
  const db=database();equip(db,'u1','sword-time');
  const h=await setup(db);await approach(h);
  const snapshots=match(h).powerSnapshots[0];
  assert.ok(snapshots.skillStats['time-slash']);assert.ok(snapshots.skillStats['time-double']);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,3,1,'time-double')),e=>e.status===409);
  const a=(await attacking(h,'u1',attackBody(h,'u1',4,3,1,'time-slash'))).state;
  assert.ok(Object.keys(a.weaponObjects).length);assert.equal(a.pendingAttack,undefined);
  const b=(await attacking(h,'u1',attackBody(h,'u1',4,3,1,'time-double'))).state;
  assert.ok(energy(b,'u2').hp<energy(a,'u2').hp);assert.equal(b.pendingAttack,undefined);
  assert.equal(energy(b).stamina,9-snapshots.skillStats['time-slash'].cost-snapshots.skillStats['time-double'].cost);
  assert.equal((await h.state('u1')).sequence,b.sequence);
});
test('B14 accepted hit near deadline cannot regenerate or execute after KO; forged terminal HP fails closed',async()=>{
  const h=await setup();await approach(h);match(h).realtime.actors[1].hp=400;
  h.set(at+179950);const v=(await attacking(h,'u1',attackBody(h,'u1',4,3))).state;
  assert.equal(v.phase,'finished');assert.equal(v.settlement.finishedAtMs,at+179950);
  h.set(at+180000);assert.equal(energy(await h.state('u2')).stamina,8);
  match(h).realtime.actors[1].hp=1;
  await assert.rejects(h.state('u1'),e=>e.status===409);
});

test('B15 focus is server timed, halves body skill cost, no extra cooldown and no early expiry',async()=>{
  const db=database();equip(db,'u1','body-dragon');const h=await setup(db);
  const a=await attacking(h,'u1',attackBody(h,'u1',1,3,0,'dragon-roar'));
  assert.equal(energy(a.state).stamina,3);assert.equal(energy(a.state).focusUntilMs,at+10000);
  h.set(at+1000);const b=await attacking(h,'u1',attackBody(h,'u1',2,3,0,'dragon-strike'));
  assert.equal(b.operation.cost,1);assert.equal(energy(b.state).stamina,3);
  h.set(at+9999);assert.equal(energy(await h.state('u1')).focusUntilMs,at+10000);
  h.set(at+10000);assert.equal(energy(await h.state('u1')).focusUntilMs,null);
  const c=await attacking(h,'u1',attackBody(h,'u1',2,3,0,'dragon-strike'));assert.equal(c.operation.cost,2);
});
test('B15 gravity placement immediate trigger, lazy ticks, fifth trigger and exhaustion cleanup',async()=>{
  const db=database();equip(db,'u1','body-gravity');const h=await setup(db);
  const a=await attacking(h,'u1',attackBody(h,'u1',3,3,0,'gravity-core'));
  const core=v=>v.weaponObjects.objects.find(o=>o.type==='core');
  assert.equal(core(a.state).remainingTriggers,4);assert.equal(core(a.state).lastTrigger,at);
  const hp=energy(a.state,'u2').hp;assert.ok(hp<2000);
  h.set(at+1999);assert.equal(core(await h.state('u2')).remainingTriggers,4);
  h.set(at+4000);const b=await h.state('u2');assert.equal(core(b).remainingTriggers,2);assert.ok(energy(b,'u2').hp<hp);
  assert.deepEqual((await h.state('u1')).events,b.events);
  h.set(at+8000);const c=await h.state('u1');assert.equal(core(c).remainingTriggers,0);
  h.set(at+10000);assert.equal(core(await h.state('u1')),undefined);
});
test('B15 gravity crash consumes core and prevents later ticks; core blocks walking',async()=>{
  const db=database();equip(db,'u1','body-gravity');const h=await setup(db);
  await attacking(h,'u1',attackBody(h,'u1',3,3,0,'gravity-core'));
  await assert.rejects(moving(h,'u1',moveBody(h,'u1',3,3)),e=>e.status===409);
  const a=await attacking(h,'u1',attackBody(h,'u1',3,3,0,'gravity-crash'));
  assert.equal(energy(a.state).x,3);assert.equal(a.state.weaponObjects.objects.length,0);
  h.set(at+10000);const b=await h.state('u2');assert.equal(b.events.filter(e=>e.type==='core-tick').length,0);
});
test('B15 flying sword movement uses existing even-cell path, costs half distance, is idempotent',async()=>{
  const db=database();equip(db,'u1','sword-flight');const h=await setup(db);
  await attacking(h,'u1',attackBody(h,'u1',2,3,0,'flight-summon'));
  const body=attackBody(h,'u1',4,3,0,'sword-move'),a=await attacking(h,'u1',body);
  assert.equal(a.operation.cost,1);assert.deepEqual(energy(a.state).flyingSword,{x:4,y:3});
  assert.equal(energy(a.state).stamina,6);
  const b=await attacking(h,'u1',body);assert.equal(b.replayed,true);assert.equal(energy(b.state).stamina,6);
  await assert.rejects(attacking(h,'u1',attackBody(h,'u1',4,4,0,'sword-move')),e=>e.status===409);
});
test('B15 core ticks do not run at deadline and concurrent D1 polls trigger once',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs'),M=require('../public/cultivation/manual-rules.js');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  await db.doc('tacticalManuals/u1').set({weaponIds:['body-gravity',null],books:{'body-gravity':{exp:M.totalExpForLevel(20)}}});
  const h=await setup(db);h.set(at+178000);
  await attacking(h,'u1',attackBody(h,'u1',3,3,0,'gravity-core'));
  h.set(at+180000);
  const [a,b]=await Promise.all([h.state('u1',db),h.state('u2',other)]);
  assert.equal(a.phase,'finished');assert.deepEqual(a.settlement,b.settlement);
  assert.equal(a.events.filter(e=>e.type==='core-tick').length,0);
  assert.equal(a.weaponObjects.objects[0].remainingTriggers,4);
});

 // Enumerate the live catalog rather than maintaining a separate list that
 // silently omits newly released weapons. Each test commits an actual cast
 // through the isolated authenticated service; prerequisites use real casts.
const liveManuals=require('../public/cultivation/manual-rules.js');
for(const book of liveManuals.BOOKS)for(const sk of book.skills)test('B15 live catalog acceptance '+book.id+'/'+sk.id,async()=>{
  const db=database();equip(db,'u1',book.id);const h=await setup(db);
  const before=structuredClone([...db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')));
  const cast=async(id,x,y,first)=>{
    const v=await h.state('u1'),a=energy(v);
    const input={...attackBody(h,'u1',x,y,a.positionRevision,id),...(first?{first}:{})};
    const result=await attacking(h,'u1',input);
    h.set(h.clock()+100);return {result,input,state:await h.state('u1')};
  };
  if(['weave-thread','weave-domain'].includes(sk.id))await cast('weave-mark',1,2);
  if(sk.id==='weave-domain')await cast('weave-mark',1,4);
  if(sk.id==='mirror-swap')await cast('mirror-summon',1,2);
  if(['time-double','time-union'].includes(sk.id))await cast('time-slash',1,2);
  if(sk.id==='gravity-crash')await cast('gravity-core',1,2);
  if(sk.id==='bow-star-core')await cast('bow-star-side',3,2);
  let chosen=null;
  if(sk.id==='weave-thread')chosen={x:1,y:2,first:{x:1,y:3}};
  else{
    const v=await h.state('u1'),m=match(h);
    // Discover an actually legal geometry on the current board; pure
    // candidate checks never write, spend, or create a receipt.
    for(let y=0;y<v.height&&!chosen;y++)for(let x=0;x<v.width&&!chosen;x++){
      try{
        const res=T.attack(m,'u1',{x,y,skillId:sk.id,expectedPositionRevision:energy(v).positionRevision},h.clock());
        if(res.next){
          T.view({...m,status:res.next.phase,realtime:res.next},'u1',h.clock());
          chosen={x,y};
        }
      }catch(e){if(e.status!==409)throw e;}
    }
  }
  assert.ok(chosen,'no legal cast found for '+sk.id);
  const {result,input,state}=await cast(sk.id,chosen.x,chosen.y,chosen.first);
  assert.equal(result.operation.skillId,sk.id);assert.equal(result.operation.cost,sk.cost);
  assert.equal(state.pendingAttack,undefined);
  const repeated=await attacking(h,'u1',input);assert.equal(repeated.replayed,true);assert.deepEqual(repeated.operation,result.operation);
  assert.deepEqual([...db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')),before);
});
test('B15 live D1 core due race persists one trigger, repeat cast replaces original clock',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  await db.doc('tacticalManuals/u1').set({weaponIds:['body-gravity',null],books:{'body-gravity':{exp:liveManuals.totalExpForLevel(20)}}});
  const h=await setup(db),body=attackBody(h,'u1',1,2,0,'gravity-core');
  const a=await attacking(h,'u1',body),oldId=a.state.weaponObjects.objects[0].id;
  h.set(at+2000);
  const [x,y]=await Promise.all([h.state('u1',db),h.state('u2',other)]);
  assert.equal(x.events.filter(e=>e.type==='core-tick').length,1);assert.deepEqual(x.events,y.events);
  assert.equal(x.weaponObjects.objects[0].remainingTriggers,3);
  h.set(at+2500);const b=await attacking(h,'u1',attackBody(h,'u1',1,4,0,'gravity-core'));
  assert.notEqual(b.state.weaponObjects.objects[0].id,oldId);
  assert.equal(b.state.weaponObjects.objects[0].remainingTriggers,4);
  h.set(at+4000);const early=await h.state('u2',other);assert.equal(early.weaponObjects.objects[0].remainingTriggers,4);
  h.set(at+4500);const due=await h.state('u2',other);assert.equal(due.weaponObjects.objects[0].remainingTriggers,3);
  assert.equal(due.events.filter(e=>e.type==='core-tick').length,2);
  assert.equal((await attacking(h,'u1',body,other)).replayed,true);
});

test('B17 realtime settlement writes one private immutable history per player; no active or cancelled records',async()=>{
  const h=await setup(),history=uid=>R.perform(h.db,uid,{action:'list-history'},{now:h.clock});
  assert.deepEqual((await history('u1')).history,[]);
  h.set(at+180000);await Promise.all([h.state('u1'),h.state('u2')]);
  const a=await history('u1'),b=await history('u2');
  assert.equal(a.history.length,1);assert.equal(b.history.length,1);
  assert.deepEqual(a.history[0],{receiptId:b.history[0].receiptId,opponentName:'u2',battleMode:'realtime',powerMode:'fair',mapId:'courtyard',finishedAtMs:at+180000,durationMs:180000,outcome:'draw'});
  assert.equal(b.history[0].opponentName,'u1');assert.deepEqual((await history('u3')).history,[]);
  assert.ok(!JSON.stringify(a).includes(h.inputs.u2.seatId));assert.equal(a.nextCursor,null);
  await assert.rejects(R.perform(h.db,'u3',{action:'list-history',uid:'u1'},{now:h.clock}),e=>e.status===400);
  await h.state('u1');await h.leave('u1');await h.leave('u2');h.set(at+9000000);
  assert.deepEqual(await history('u1'),a);
  const cancelled=await setup(h.db);await cancelled.leave('u1');assert.deepEqual(await history('u1'),a);
});
test('B17 actual D1 concurrent terminal writes and bounded cursor pagination with identical completion times',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2','u3'])await db.doc('users/'+uid).set({uid,displayName:uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  const ids=[];
  for(let i=0;i<3;i++){
    const h=await setup(db);h.set(at+180000);
    const [a,b]=await Promise.all([h.state('u1',db),h.state('u2',other)]);
    assert.deepEqual(a.settlement,b.settlement);ids.push(a.settlement.receiptId);
    await h.leave('u1');await h.leave('u2');
  }
  const H=require('../sparring-history.cjs'),a=await H.list(other,'u1',{limit:2}),b=await H.list(db,'u1',{limit:2,cursor:a.nextCursor});
  assert.equal(a.history.length,2);assert.equal(b.history.length,1);assert.equal(b.nextCursor,null);
  assert.deepEqual([...a.history,...b.history].map(e=>e.receiptId),ids.sort().reverse());
  assert.deepEqual((await H.list(other,'u3',{cursor:a.nextCursor})).history,[]);
  await assert.rejects(H.list(db,'u1',{limit:31}),e=>e.status===400);
  await assert.rejects(H.list(db,'u1',{cursor:'invalid'}),e=>e.status===400);
  await assert.rejects(H.list(db,'missing',{}),e=>e.status===403);
});

// B18 series score and consent are room-local; old receipts remain readable.
async function rematch(h,uid='u1',action='rematch-offer',data={},store=h.db){
  const r=(await h.run(uid,'status',{},store)).room;
  return h.run(uid,action,{roomId:r.id,seatId:r.seatId,matchId:r.matchId,
    ...(action==='rematch-offer'?{expectedRevision:r.revision}:{offerId:r.rematch?.id}),...data},store);
}
test('B18 rematch requires peer consent; cancel, decline, expiry and old seat protection',async()=>{
  const h=await setup();h.set(at+180000);await h.state('u1');
  const prior=structuredClone(match(h)),oldSeat=h.inputs.u1.seatId;
  const offer=await rematch(h);assert.equal(offer.room.rematch.offeredBySelf,true);
  await assert.rejects(rematch(h,'u1','rematch-accept'),e=>e.status===403);
  await rematch(h,'u2','rematch-decline');assert.equal((await h.run('u1','status')).room.rematch,null);
  await rematch(h);await rematch(h,'u1','rematch-cancel');
  await rematch(h);h.set(at+210000);assert.equal((await h.run('u2','status')).room.rematch,null);
  await assert.rejects(rematch(h,'u2','rematch-accept',{offerId:offer.room.rematch.id}),e=>e.status===409);
  await rematch(h);const next=(await rematch(h,'u2','rematch-accept')).room;
  assert.notEqual(next.matchId,h.room.matchId);assert.equal(next.series.played,0);
  const m=h.db.records.get(C.matches+'/'+next.matchId);assert.equal(m.realtime.startedAtMs,at+210000);
  assert.deepEqual(m.realtime.actors.map(a=>[a.hp,a.maxHp,a.stamina,a.shield]),[[2000,2000,10,0],[2000,2000,10,0]]);
  assert.deepEqual(match(h),prior);
  await assert.rejects(h.run('u1','leave',{roomId:h.room.id,seatId:oldSeat}),e=>e.status===409);
  assert.equal((await h.state('u1')).phase,'finished');
  assert.equal((await R.perform(h.db,'u1',{action:'list-history'},{now:h.clock})).history.length,1);
});
test('B18 both sides and repeated same operation on separate D1 instances create exactly one next match',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,displayName:uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123}});
  const h=await setup(db);h.set(at+180000);await h.state('u1');await rematch(h);
  const peer=(await h.run('u2','status')).room,body={action:'rematch-accept',operationId:op(),roomId:peer.id,seatId:peer.seatId,matchId:peer.matchId,offerId:peer.rematch.id};
  const [a,b]=await Promise.all([R.perform(db,'u2',body,{now:h.clock}),R.perform(other,'u2',body,{now:h.clock})]);
  assert.equal(a.room.matchId,b.room.matchId);assert.equal([a,b].filter(x=>x.replayed).length,1);
  const current=(await h.run('u1','status',{},other)).room;
  assert.equal(current.matchId,a.room.matchId);assert.notEqual(current.seatId,h.inputs.u1.seatId);
  assert.equal((await db.collection(C.matches).limit(10).get()).docs.length,2);
  assert.equal((await require('../sparring-history.cjs').list(db,'u1',{})).history.length,1);
});
test('B18 series score early wins, draws, and fixed game cap',()=>{
  const Series=require('../sparring-series.cjs');
  for(const series of ['single','bo3','bo5']){
    const room={settings:{series},members:[{uid:'u1'},{uid:'u2'}]};
    const cap={single:1,bo3:3,bo5:5}[series],needed=Math.ceil(cap/2);let r=room;
    for(let i=0;i<needed;i++)r=Series.finish(r,{winner:'u1'});
    assert.equal(r.seriesScore.complete,true);assert.equal(r.seriesScore.winner,'u1');assert.equal(r.seriesScore.played,needed);
    r=room;for(let i=0;i<cap;i++)r=Series.finish(r,{winner:'draw'});
    assert.equal(r.seriesScore.winner,'draw');assert.equal(r.seriesScore.draws,cap);
    assert.throws(()=>Series.finish(r,{winner:'u2'}));
  }
});

test('B19 compact polls are authorized, return only time-dependent fields, preserve no-write polling and full terminal state',async()=>{
  const h=await setup(),v=await h.state('u1'),body={...h.inputs.u1,knownRevision:v.revision};
  const before=structuredClone([...h.db.records]);h.set(at+500);
  const delta=await V.state(h.db,'u1',body,{clock:h.clock});
  assert.equal(delta.unchanged,true);assert.equal(delta.sequence,v.sequence);assert.equal(delta.remainingMs,179500);
  assert.equal(v.nextSyncAtMs,at+180000);assert.equal(delta.nextSyncAtMs,at+180000);
  for(const key of ['events','visualEvents','loadouts','map','weaponObjects'])assert.equal(Object.hasOwn(delta,key),false);
  assert.ok(delta.actors.every(a=>!Object.hasOwn(a,'hp')&&Object.hasOwn(a,'stamina')));
  assert.deepEqual([...h.db.records],before);
  await assert.rejects(V.state(h.db,'u2',body,{clock:h.clock}),e=>e.status===403);
  await assert.rejects(V.state(h.db,'u1',{...body,knownRevision:-1},{clock:h.clock}),e=>e.status===400);
  const full=await V.state(h.db,'u1',{...body,knownRevision:v.revision+1},{clock:h.clock});assert.equal(full.unchanged,undefined);
  h.set(at+180000);const end=await V.state(h.db,'u1',body,{clock:h.clock});assert.equal(end.phase,'finished');assert.equal(end.unchanged,undefined);
  assert.deepEqual((await V.state(h.db,'u1',{...body,knownRevision:end.revision},{clock:h.clock})).settlement,end.settlement);
});
test('B19 invalid stale move cannot roll back already due accepted damage',async()=>{
  const h=await setup();await approach(h);
  const body=attackBody(h,'u1',4,3);await attacking(h,'u1',body);
  h.set(at+350);
  await assert.rejects(moving(h,'u2',moveBody(h,'u2',5,3,0)),e=>e.status===409);
  assert.equal(match(h).realtime.pendingAttack,null);assert.equal(match(h).realtime.actors[1].hp,1600);
  const retry=await attacking(h,'u1',body);assert.equal(retry.replayed,true);
  assert.equal(retry.state.actors[1].hp,1600);
});

test('WebSocket deadline scheduling wakes only for the next actual realtime transition',async()=>{
  const h=await setup();const initial=await h.state('u1');assert.equal(initial.nextSyncAtMs,at+180000);
  h.set(at+250);const moved=await moving(h,'u1',moveBody(h,'u1',2,3));assert.equal(moved.state.nextSyncAtMs,at+1000);
  h.set(at+1000);assert.equal((await h.state('u1')).nextSyncAtMs,at+180000);
  h.set(at+180000);assert.equal((await h.state('u1')).nextSyncAtMs,null);
});
