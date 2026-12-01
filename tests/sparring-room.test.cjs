'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {database}=require('./helpers/tactical-db.cjs');
const R=require('../sparring-room-service.cjs'),Api=require('../sparring-room-api.cjs');
const C=R.COLLECTIONS,at=2000000000000;
const opts={now:()=>at};
const run=(db,uid,body,o=opts)=>R.perform(db,uid,body,o);
const create=(db,uid='u1',op='create0001',o=opts)=>run(db,uid,{action:'create',operationId:op},o);
const join=(db,uid,code,op='join000001',o=opts)=>run(db,uid,{action:'join',code,operationId:op},o);
const leave=(db,uid,roomId,op='leave00001',o=opts,seatId=db.records.get(C.rooms+'/'+roomId)?.members.find(m=>m.uid===uid)?.seatId||'0'.repeat(64))=>run(db,uid,{action:'leave',roomId,seatId,operationId:op},o);
const status=(db,uid,o=opts)=>run(db,uid,{action:'status'},o);
const records=(db,col)=>[...db.records].filter(([k])=>k.startsWith(col+'/'));
test('A2 authoritative create, settings, code and membership; no existing writes',async()=>{
  const db=database(),before=structuredClone(db.records);
  const a=await run(db,'u1',{action:'create',operationId:'create0001',settings:{battleMode:'realtime',powerMode:'free',mapId:'ruins'}});
  assert.match(a.room.code,/^[A-F0-9]{16}$/);assert.equal(a.room.hostUid,'u1');
  assert.equal(a.room.expiresAtMs,at+R.TTL_MS);assert.equal(a.room.settings.battleMode,'realtime');
  assert.equal(a.room.members.length,1);assert.equal(a.room.status,'waiting');
  assert.deepEqual(await status(db,'u1'),a);assert.deepEqual(await status(db,'u2'),{room:null});
  assert.equal(records(db,C.codes).length,1);assert.equal(records(db,C.lobbyReceipts).length,1);
  for(const [k,v]of before)assert.deepEqual(db.records.get(k),v);
  await assert.rejects(run(db,'u2',{action:'create',operationId:'create0002',uid:'u1'}));
  await assert.rejects(run(db,'u2',{action:'create',operationId:'create0002',visibility:'invalid'}));
  await assert.rejects(create(db,'missing'),e=>e.status===404);
});
test('A2 unique code collision retries atomically; room ids are distinct',async()=>{
  const db=database(),candidates=[{roomId:'sparring-room-'+'a'.repeat(32),code:'AAAAAAAAAAAAAAAA'},
    {roomId:'sparring-room-'+'b'.repeat(32),code:'AAAAAAAAAAAAAAAA'},
    {roomId:'sparring-room-'+'c'.repeat(32),code:'BBBBBBBBBBBBBBBB'}];
  const o={...opts,makeCandidate:()=>candidates.shift()};
  const a=await create(db,'u1','create0001',o),b=await create(db,'u2','create0002',o);
  assert.notEqual(a.room.code,b.room.code);assert.notEqual(a.room.id,b.room.id);
  assert.equal(records(db,C.rooms).length,2);assert.equal(records(db,C.codes).length,2);
});
test('A2 concurrent guest joins never exceed two seats; losing guest remains isolated',async()=>{
  const db=database(),a=(await create(db)).room;
  const outcomes=await Promise.allSettled([join(db,'u2',a.code),join(db,'u3',a.code)]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(x=>x.status==='rejected')[0].reason.status,409);
  const host=(await status(db,'u1')).room;assert.equal(host.members.length,2);assert.equal(host.revision,1);
  const winner=host.members[1].uid,loser=winner==='u2'?'u3':'u2';
  const joined=(await status(db,winner)).room;assert.notEqual(joined.seatId,host.seatId);
  assert.deepEqual({...joined,seatId:host.seatId,readyVersion:host.readyVersion},host);assert.ok(joined.members.every(m=>!Object.hasOwn(m,'seatId')));assert.deepEqual(await status(db,loser),{room:null});
  await assert.rejects(create(db,winner,'othercreate'));
});
test('A2 duplicate requests and payload conflicts; no replay after leave',async()=>{
  const db=database();const [a,b]=await Promise.all([create(db),create(db)]);
  assert.equal(a.room.id,b.room.id);assert.equal(records(db,C.rooms).length,1);
  assert.equal([a,b].filter(x=>x.replayed).length,1);
  await assert.rejects(run(db,'u1',{action:'create',operationId:'create0001',settings:{mapId:'ruins'}}),e=>e.status===409);
  await join(db,'u2',a.room.code);await join(db,'u2',a.room.code);
  await leave(db,'u2',a.room.id);assert.deepEqual(await join(db,'u2',a.room.code),{room:null,replayed:true});
  assert.equal((await status(db,'u1')).room.members.length,1);
  await leave(db,'u1',a.room.id);
  assert.deepEqual(await create(db),{room:null,replayed:true});
  const fresh=await create(db,'u1','create0002');assert.notEqual(fresh.room.id,a.room.id);
  await leave(db,'u1',a.room.id).then(x=>assert.equal(x.replayed,true));
  assert.equal((await status(db,'u1')).room.id,fresh.room.id);
  await assert.rejects(leave(db,'u1',a.room.id,'newleave01'),e=>e.status===409);
});
test('A2 host close clears both pointers; guest leave frees seat, outsiders cannot alter room',async()=>{
  const db=database(),a=(await create(db)).room;
  await join(db,'u2',a.code);await leave(db,'u3',a.id);
  assert.equal((await status(db,'u1')).room.members.length,2);
  await leave(db,'u2',a.id);
  assert.equal((await status(db,'u1')).room.members.length,1);
  await join(db,'u3',a.code,'join000002');
  await leave(db,'u1',a.id);
  assert.deepEqual(await status(db,'u1'),{room:null});assert.deepEqual(await status(db,'u3'),{room:null});
  assert.equal(db.records.get(C.rooms+'/'+a.id).status,'closed');
  await assert.rejects(join(db,'u2',a.code,'join000003'),e=>e.status===404);
});
test('A2 stale leave cannot remove a new seat in the same room',async()=>{
  const db=database(),a=(await create(db)).room;
  const first=(await join(db,'u2',a.code)).room;
  await leave(db,'u2',a.id);const second=(await join(db,'u2',a.code,'join000002')).room;
  assert.notEqual(first.seatId,second.seatId);
  await assert.rejects(leave(db,'u2',a.id,'delayedleave',opts,first.seatId),e=>e.status===409);
  assert.equal((await status(db,'u2')).room.seatId,second.seatId);
  assert.deepEqual(await join(db,'u2',a.code),{room:null,replayed:true});
});
test('A2 exact expiry boundary, stale pointers and old codes cannot resurrect rooms',async()=>{
  const db=database(),a=(await create(db)).room;
  const expired={now:()=>at+R.TTL_MS};
  await assert.rejects(join(db,'u2',a.code,'join000001',expired),e=>e.status===404);
  assert.deepEqual(await status(db,'u1',expired),{room:null});
  assert.deepEqual(await create(db,'u1','create0001',expired),{room:null,replayed:true});
  const b=await create(db,'u1','create0002',expired);assert.notEqual(b.room.id,a.id);
  assert.equal(b.room.expiresAtMs,at+2*R.TTL_MS);
});
test('A2 API hard gate rejects before identity or repository; test handler trusts verified identity only',async()=>{
  const db=database();let resolved=0,verified=0;
  const response=()=>({code:200,set(){},status(code){this.code=code;return this;},json(v){this.body=v;return this;}});
  const resolveA=()=>{resolved++;return {db};},verify=async()=>{verified++;return 'u1';};
  const req={body:{action:'create',operationId:'create0001'}};
  let res=response();await Api.createHandler({resolveA,verify})(req,res);
  assert.equal(res.code,404);assert.equal(resolved,0);assert.equal(verified,0);
  res=response();await Api.createHandler({enabled:true,resolveA,verify})(req,res);
  assert.equal(res.body.ok,true);assert.equal(res.body.room.hostUid,'u1');
  res=response();await Api.createHandler({enabled:true,resolveA,verify})({body:{...req.body,uid:'u2'}},res);
  assert.equal(res.code,400);
  res=response();await Api.createHandler({enabled:true,resolveA,verify:async()=>{throw Object.assign(Error('no auth'),{status:401});}})(req,res);
  assert.equal(res.code,401);
});

test('A2 actual local D1 adapter concurrent writers and private generic API',async()=>{
  const {setup}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {mayRead,executeCommit}=require('../d1-browser-api.cjs');
  const {Codec}=require('../d1-store.cjs');
  const {db,gateway}=setup(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2','u3'])await db.doc('users/'+uid).set({uid});
  const a=(await create(db)).room;
  const both=await Promise.allSettled([join(db,'u2',a.code),join(other,'u3',a.code)]);
  assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await status(db,'u1')).room.members.length,2);
  for(const admin of [false,true]){
    const context={uid:'u1',admin,decoded:{}};
    assert.equal(mayRead({role:'A',path:C.rooms+'/'+a.id,data:a,uid:'u1',admin}),false);
    await assert.rejects(executeCommit(db,{writes:[{target:{role:'A',path:C.rooms+'/'+a.id,kind:'doc'},type:'set',data:Codec.encode({fake:true})}]},context),e=>e.status===403);
  }
  assert.equal((await status(db,'u1')).room.members.length,2);
});
