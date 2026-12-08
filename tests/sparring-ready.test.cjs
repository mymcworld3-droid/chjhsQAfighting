'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {database}=require('./helpers/tactical-db.cjs');
const R=require('../sparring-room-service.cjs'),S=require('../sparring-contract.cjs');
const C=R.COLLECTIONS,at=2000000000000;
let serial=0;
const op=()=>('a4-operation-'+(++serial).toString(36).padStart(8,'0'));
const run=(db,uid,action,data={},opts={})=>R.perform(db,uid,{action,...(!['status','list-public','list-invites','list-friends'].includes(action)?{operationId:op()}:{}),...data},{now:()=>at,...opts});
const status=async(db,uid,opts)=>(await run(db,uid,'status',{},opts)).room;
const create=async(db,uid,visibility='private')=>(await run(db,uid,'create',{visibility})).room;
const seat=r=>({roomId:r.id,seatId:r.seatId});
const setting=(db,uid,r,settings,extra={})=>run(db,uid,'set-settings',{...seat(r),expectedRevision:r.revision,settings:{...r.settings,...settings},...extra});
const ready=(db,uid,r,value=true,extra={})=>run(db,uid,'ready',{...seat(r),settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:value,...extra});
const start=(db,uid,r,extra={},opts={})=>run(db,uid,'start',{...seat(r),expectedRevision:r.revision,...extra},opts);
const leave=(db,uid,r)=>run(db,uid,'leave',seat(r));
const record=(db,col,id)=>db.records.get(col+'/'+id);
const matches=db=>[...db.records].filter(([k])=>k.startsWith(C.matches+'/'));
async function pair(db,visibility='private'){
  const a=await create(db,'u1',visibility);
  const b=(await run(db,'u2','join',{code:a.code})).room;
  return [await status(db,'u1'),b];
}
async function both(db,a,b){
  await Promise.all([ready(db,'u1',a),ready(db,'u2',b)]);
  return status(db,'u1');
}
test('A4 host-only complete settings; stale revision and forged seat rejected; no-op preserves readiness',async()=>{
  const db=database(),[a,b]=await pair(db);
  await assert.rejects(setting(db,'u2',b,{mapId:'ruins'}),e=>e.status===403);
  await assert.rejects(setting(db,'u1',a,{mapId:'ruins'},{seatId:b.seatId}),e=>e.status===409);
  await assert.rejects(setting(db,'u1',a,{mapId:'ruins'},{expectedRevision:0}),e=>e.status===409);
  await assert.rejects(setting(db,'u1',a,{}, {settings:{mapId:'ruins'}}),e=>e.status===400);
  const r=await both(db,a,b);
  const same=(await setting(db,'u1',r,{})).room;
  assert.equal(same.revision,r.revision);assert.equal(same.status,'ready');
  const next=(await setting(db,'u1',same,{mapId:'ruins'})).room;
  assert.equal(next.settingsVersion,1);assert.equal(next.status,'waiting');assert.ok(next.members.every(m=>!m.ready));
  assert.equal(next.settings.mapId,'ruins');
});
test('A4 both players can prepare concurrently; only own flag changes; cancellation and stale ready rejected',async()=>{
  const db=database(),single=await create(db,'u1');
  await assert.rejects(ready(db,'u1',single),e=>e.status===409);
  const b=(await run(db,'u2','join',{code:single.code})).room,a=await status(db,'u1');
  const first=(await ready(db,'u1',a)).room;
  assert.deepEqual(first.members.map(m=>m.ready),[true,false]);
  const second=(await ready(db,'u2',b)).room;assert.equal(second.status,'ready');
  const cancel=(await ready(db,'u2',second,false)).room;assert.equal(cancel.status,'waiting');
  assert.deepEqual(cancel.members.map(m=>m.ready),[true,false]);
  await assert.rejects(ready(db,'u2',b),e=>e.status===409);
  const old=await status(db,'u2');await setting(db,'u1',await status(db,'u1'),{battleMode:'realtime'});
  await assert.rejects(ready(db,'u2',old),e=>e.status===409);
});
test('A4 public index moves atomically to exact new mode/power; guest exit reopens correct pool',async()=>{
  const db=database(),[a,b]=await pair(db,'public');
  const r=(await setting(db,'u1',a,{battleMode:'realtime',powerMode:'free'})).room;
  assert.equal(record(db,C.discovery,'turnBased-fair').entries.length,0);
  assert.equal(record(db,C.discovery,'realtime-free').entries[0].id,r.id);
  assert.deepEqual((await run(db,'u3','list-public')).rooms,[]);
  await leave(db,'u2',b);
  const list=(await run(db,'u3','list-public')).rooms;
  assert.equal(list.length,1);assert.equal(list[0].settings.battleMode,'realtime');
  const joined=(await run(db,'u3','quick',{settings:{battleMode:'realtime',powerMode:'free'}})).room;
  assert.equal(joined.id,r.id);
});
test('A4 full target index rolls back settings and readiness atomically',async()=>{
  const db=database(),[a,b]=await pair(db,'public'),r=await both(db,a,b);
  db.records.set(C.discovery+'/realtime-free',{entries:Array.from({length:R.MAX_PUBLIC},(_,i)=>({id:'sparring-room-'+i.toString(16).padStart(32,'0'),expiresAtMs:at+R.TTL_MS}))});
  await assert.rejects(setting(db,'u1',r,{battleMode:'realtime',powerMode:'free'}),e=>e.status===429);
  assert.deepEqual(await status(db,'u1'),r);
  assert.equal(record(db,C.discovery,'turnBased-fair').entries[0].id,a.id);
});
test('A4 start requires current host, two ready seats and exact revision; one pending draft only',async()=>{
  const db=database(),[a,b]=await pair(db,'public');
  await assert.rejects(start(db,'u1',a),e=>e.status===409);
  await assert.rejects(start(db,'u2',b),e=>e.status===403);
  const r=await both(db,a,b);
  await assert.rejects(start(db,'u1',r,{expectedRevision:a.revision}),e=>e.status===409);
  const operationId=op(),bothStarts=await Promise.allSettled([start(db,'u1',r,{operationId}),start(db,'u1',r)]);
  assert.equal(bothStarts.filter(x=>x.status==='fulfilled').length,1);
  const current=await status(db,'u1');assert.equal(current.status,'active');assert.equal(current.matchStatus,'pending');
  assert.equal(matches(db).length,1);
  const draft=record(db,C.matches,current.matchId);
  assert.equal(draft.status,'pending');assert.deepEqual(draft.actors,[]);assert.equal(draft.clocks,null);
  assert.equal(draft.roomId,r.id);assert.deepEqual(draft.settings,r.settings);
  assert.deepEqual(draft.teams,[{uid:'u1',team:0},{uid:'u2',team:1}]);
  assert.equal(draft.expiresAtMs,r.expiresAtMs);assert.ok(!('seed' in current));
  assert.equal(record(db,C.discovery,'turnBased-fair').entries.length,0);
  assert.equal((await status(db,'u2')).matchId,current.matchId);
  assert.deepEqual((await run(db,'u3','list-public')).rooms,[]);
  await assert.rejects(ready(db,'u2',await status(db,'u2'),false),e=>e.status===409);
  await assert.rejects(setting(db,'u1',current,{mapId:'ruins'}),e=>e.status===409);
  await assert.rejects(create(db,'u1'),e=>e.status===409);
  if(bothStarts[0].status==='fulfilled')assert.equal((await start(db,'u1',r,{operationId})).room.matchId,current.matchId);
  await leave(db,'u2',await status(db,'u2'));
  assert.equal(record(db,C.matches,current.matchId).status,'cancelled');
  assert.equal(await status(db,'u1'),null);assert.equal(await status(db,'u2'),null);
});
test('A4 expiry invalidates pending match on status; stale start cannot create a new match',async()=>{
  const db=database(),[a,b]=await pair(db),r=await both(db,a,b),p=(await start(db,'u1',r)).room;
  const opts={now:()=>p.expiresAtMs};
  assert.equal(await status(db,'u1',opts),null);
  assert.equal(record(db,C.matches,p.matchId).status,'expired');
  assert.equal(await status(db,'u2',opts),null);
  await assert.rejects(start(db,'u1',r,{},opts),e=>e.status===409);
});
test('A4 settings changes invalidate old invites; new invitation is independently accepted',async()=>{
  const db=database();db.records.get('users/u1').friends=['u2'];db.records.get('users/u2').friends=['u1'];
  const a=await create(db,'u1','friends'),i=await run(db,'u1','invite',{roomId:a.id,targetUid:'u2'});
  await setting(db,'u1',a,{mapId:'bamboo'});
  assert.deepEqual((await run(db,'u2','list-invites')).invites,[]);
  await assert.rejects(run(db,'u2','accept',{inviteId:i.inviteId}),e=>e.status===409);
  const next=await run(db,'u1','invite',{roomId:a.id,targetUid:'u2'});
  assert.notEqual(next.inviteId,i.inviteId);
  const joined=(await run(db,'u2','accept',{inviteId:next.inviteId})).room;
  assert.equal(joined.settings.mapId,'bamboo');assert.equal(joined.settingsVersion,1);
});
test('A4 actual D1 cross-instance concurrent ready/start commits one draft',async()=>{
  const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=setup(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid});
  const [a,b]=await pair(db);
  await Promise.all([ready(db,'u1',a),ready(other,'u2',b)]);
  const r=await status(db,'u1');assert.equal(r.status,'ready');
  const results=await Promise.allSettled([start(db,'u1',r),start(other,'u1',r)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const p=await status(db,'u1'),draft=(await db.doc(C.matches+'/'+p.matchId).get()).data();
  assert.equal(draft.status,'pending');assert.deepEqual(draft.actors,[]);
  assert.equal((await status(other,'u2')).matchId,p.matchId);
});
test('A4 start colliding random match ID retries without overwriting existing record',async()=>{
  const db=database(),[a,b]=await pair(db),r=await both(db,a,b);
  const occupied='sparring-match-'+'a'.repeat(32),fresh='sparring-match-'+'b'.repeat(32);
  db.records.set(C.matches+'/'+occupied,{sentinel:true});
  const ids=[occupied,fresh];
  const p=(await start(db,'u1',r,{}, {makeMatch:()=>({matchId:ids.shift(),seed:'c'.repeat(32)})})).room;
  assert.equal(p.matchId,fresh);assert.deepEqual(record(db,C.matches,occupied),{sentinel:true});
});
test('preparation art follows both seats, exposes only equipped IDs, and matches the frozen battle',async()=>{
  const db=database();
  db.records.get('users/u1').storyProgressV1={gender:'female',privateFlag:'never publish'};
  db.records.get('users/u1').email='private@example.invalid';
  const kit=(...ids)=>({version:3,weaponIds:ids,books:Object.fromEntries([...ids.filter(Boolean),'sword-sky'].map(id=>[id,{exp:0}]))});
  db.records.set('tacticalManuals/u1',kit('sword-wind','body-rock'));
  const [a,b]=await pair(db,'public');
  assert.deepEqual(a.members.map(m=>m.appearance),[
    {gender:'female',weaponIds:['sword-wind','body-rock']},{gender:'male',weaponIds:[]}
  ]);
  assert.deepEqual(b.members,a.members);
  assert.doesNotMatch(JSON.stringify(b),/private@example|privateFlag|sword-sky|masteryLevel/);
  assert.equal(R.streamView(record(db,C.rooms,a.id),'u3',at),null);
  db.records.set('tacticalManuals/u2',kit('sword-flight',null));
  const r=await both(db,a,b);
  assert.deepEqual(r.members[1].appearance,{gender:'male',weaponIds:['sword-flight']});
  const live=(await start(db,'u1',r)).room;
  const draft=record(db,C.matches,live.matchId);
  for(let i=0;i<2;i++){
    assert.deepEqual(live.members[i].appearance.weaponIds,draft.powerSnapshots[i].actor.manualWeaponIds.filter(Boolean));
    assert.equal(live.members[i].appearance.gender,draft.powerSnapshots[i].gender);
  }
});
