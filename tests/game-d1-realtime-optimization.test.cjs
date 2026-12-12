'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PublicReadCache}=require('../d1-public-cache.cjs');
const Usage=require('../d1-usage.cjs');
const {createEvents,events}=require('../game-realtime-events.cjs');
const {attach,PATH}=require('../sparring-invite-websocket.cjs');
const http=require('node:http'),{once}=require('node:events'),WebSocket=require('ws');
test('shared display cache coalesces, expires, invalidates and never caches failures',async()=>{
  let now=100,calls=0;const cache=new PublicReadCache({ttlMs:10,clock:()=>now,max:2});
  const load=async()=>++calls;
  assert.deepEqual(await Promise.all([cache.read('key','catalog',load),cache.read('key','catalog',load)]),[1,1]);
  now+=11;assert.equal(await cache.read('key','catalog',load),2);
  cache.invalidate(new Set(['other']));assert.equal(await cache.read('key','catalog',load),2);
  cache.invalidate(new Set(['catalog']));assert.equal(await cache.read('key','catalog',load),3);
  await assert.rejects(cache.read('bad','catalog',()=>{throw Error('offline');}));
  assert.equal(await cache.read('bad','catalog',load),4);
  assert.ok(cache.entries.size<=2);
});
test('D1 aggregate metrics separate physical gateway and logical feature counters, no private SQL or UID',async()=>{
  const before=Usage.snapshot().counters['gateway:all']?.calls||0;
  const gateway=Usage.wrapGateway(async()=>[{meta:{rows_read:4,rows_written:2}}]);
  await Usage.withUsage('alliance-chat',async()=>{
    Usage.logical('document-read','A','users/private-user-id');
    await gateway([{sql:'PRIVATE SQL',params:['private-user-id']}]);
  });
  const result=Usage.snapshot(),row=result.counters['gateway:all'];
  assert.equal(row.calls,before+1);assert.ok(row.rowsRead>=4&&row.rowsWritten>=2);
  assert.ok(result.counters['feature:alliance-chat'].calls>=1);assert.ok(result.counters['gateway-feature:alliance-chat'].rowsRead>=4);
  assert.doesNotMatch(JSON.stringify(result),/private-user-id|PRIVATE SQL/);
});
test('private event delivery is scoped to exact account and unsubscribe stops delivery',()=>{
  const bus=createEvents(),a=[],b=[];
  const stop=bus.subscribe('alice',p=>a.push(p));bus.subscribe('bob',p=>b.push(p));
  bus.publish('alice','friend-chat');bus.publish('alice','forbidden');
  assert.deepEqual(a,[{type:'event',channel:'friend-chat'}]);assert.deepEqual(b,[]);
  stop();bus.publish('alice','friend-chat');assert.equal(a.length,1);
});
test('game socket can receive private hints without sparring entitlement or D1 reads', {timeout:10000},async()=>{
  const server=http.createServer(),clients=[];
  const transport=attach(server,{enabled:false,generalEnabled:true,singleWriter:true,resolveA:()=>({db:{collection(){assert.fail('must not read D1');}}}),verify:async token=>token,maintenance:()=>false});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const host='127.0.0.1:'+server.address().port;
  async function client(token){
    const ws=new WebSocket('ws://'+host+PATH,{origin:'http://'+host});clients.push(ws);
    const packets=[];ws.on('message',raw=>packets.push(JSON.parse(raw.toString())));ws.on('error',()=>{});
    await once(ws,'open');ws.send(JSON.stringify({type:'auth',token,scope:'game'}));
    return {ws,packets};
  }
  async function wait(predicate){for(let i=0;i<100;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,10));}assert.fail('socket timeout');}
  try{
    const a=await client('alice'),b=await client('bob');
    await wait(()=>a.packets[0]?.type==='ready'&&b.packets[0]?.type==='ready');
    assert.deepEqual(a.packets[0],{type:'ready',game:true,singleWriter:true,sparring:false});
    events.publish('alice','friend-chat');await wait(()=>a.packets.some(p=>p.channel==='friend-chat'));
    assert.equal(b.packets.length,1);
    a.ws.send(JSON.stringify({type:'request',id:'a1',method:'room',body:{action:'status'}}));
    const denied=await wait(()=>a.packets.find(p=>p.id==='a1'));assert.equal(denied.status,403);
  }finally{for(const ws of clients)ws.terminate();transport.stop();await new Promise(resolve=>server.close(resolve));}
});
test('D1 public display cache is opt-in only and local commit invalidates it',async()=>{
  const {setup}=require('./helpers/d1-db.cjs');const {db,sql}=setup();
  try{
    const ref=db.doc('gameConfig/artifactCatalogV1');await ref.set({version:1});
    assert.equal((await db.readPublic(ref)).data().version,1);
    await ref.update({version:2});assert.equal((await db.readPublic(ref)).data().version,2);
    const user=db.doc('users/alice');await user.set({gold:1});
    assert.equal((await db.readPublic(user)).data().gold,1);
    await user.update({gold:2});assert.equal((await db.readPublic(user)).data().gold,2);
  }finally{sql.close();}
});
