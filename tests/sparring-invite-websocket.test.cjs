'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const WebSocket=require('ws');
const {attach,PATH}=require('../sparring-invite-websocket.cjs');
test('invitation socket authenticates, watches only its own inbox, and releases subscription',async()=>{
  const watchers=new Map();
  const db={collection(name){assert.equal(name,'sparringInviteIndex');return {doc(uid){return {onSnapshot(next){watchers.set(uid,next);return()=>watchers.delete(uid);}};}};}};
  const server=http.createServer();
  const transport=attach(server,{enabled:true,resolveA:()=>({db}),verify:async token=>{
    if(token==='a-token')return 'alice';
    if(token==='b-token')return 'bob';
    throw Object.assign(Error('denied'),{status:401});
  },guard:()=>{},maintenance:()=>false});
  const sockets=[];
  const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,20));}assert.fail('timed out waiting for websocket');};
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const host='127.0.0.1:'+server.address().port;
  async function client(token,origin='http://'+host){
    const ws=new WebSocket('ws://'+host+PATH,{origin});sockets.push(ws);
    const messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));ws.on('error',()=>{});
    await once(ws,'open');ws.send(JSON.stringify({type:'auth',token}));return {ws,messages};
  }
  try{
    const a=await client('a-token'),b=await client('b-token');
    await wait(()=>a.messages.some(m=>m.type==='ready')&&b.messages.some(m=>m.type==='ready'));
    assert.deepEqual([...watchers.keys()].sort(),['alice','bob']);
    watchers.get('alice')({private:'never transmit'});
    await wait(()=>a.messages.some(m=>m.type==='changed'));
    assert.deepEqual(a.messages,[{type:'ready'},{type:'changed'}]);
    assert.deepEqual(b.messages,[{type:'ready'}]);
    const invalid=await client('invalid');const badClosed=await once(invalid.ws,'close');assert.equal(badClosed[0],4401);
    assert.equal(watchers.size,2);
    a.ws.close();await wait(()=>!watchers.has('alice'));
    b.ws.close();await wait(()=>!watchers.has('bob'));
  }finally{
    for(const ws of sockets)ws.terminate();
    transport.stop();
    await new Promise(resolve=>server.close(resolve));
  }
});
