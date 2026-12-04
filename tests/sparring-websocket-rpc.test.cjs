'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const WebSocket=require('ws');
const {attach,PATH}=require('../sparring-invite-websocket.cjs');
const {setup}=require('./helpers/d1-db.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const wait=async predicate=>{
  for(let i=0;i<200;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,20));}
  assert.fail('timed out waiting for sparring websocket');
};
test('two authenticated WebSockets create, invite, join, ready, start and move; history stays outside RPC', {timeout:30000},async()=>{
  const {db,sql}=setup(),seed=database();
  for(const [path,value] of seed.records){if(path==='users/u1')value.friends=['u2'];if(path==='users/u2')value.friends=['u1'];await db.doc(path).set(value);}
  const server=http.createServer(),clients=[];
  const transport=attach(server,{enabled:true,resolveA:()=>({db}),verify:async token=>{
    if(!['u1','u2','u3'].includes(token))throw Object.assign(Error('denied'),{status:401});
    return token;
  },guard:()=>{},maintenance:()=>false});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const host='127.0.0.1:'+server.address().port;
  let serial=0;
  const op=()=> 'socket-operation-'+(++serial);
  async function client(uid){
    const ws=new WebSocket('ws://'+host+PATH,{origin:'http://'+host});clients.push(ws);
    const packets=[];ws.on('message',raw=>packets.push(JSON.parse(raw.toString())));ws.on('error',()=>{});
    await once(ws,'open');ws.send(JSON.stringify({type:'auth',token:uid}));
    await wait(()=>packets.find(p=>p.type==='ready'));
    async function rpc(method,body){
      const id='request-'+(++serial);
      ws.send(JSON.stringify({type:'request',id,method,body}));
      const reply=await wait(()=>packets.find(p=>p.type==='response'&&p.id===id));
      if(!reply.ok)throw Object.assign(Error(reply.error),{status:reply.status});
      return reply.data;
    }
    const room=(action,payload={})=>rpc('room',{action,...(!['status','list-friends','list-invites','list-public','list-history'].includes(action)?{operationId:op()}:{}),...payload});
    return {ws,packets,rpc,room};
  }
  try{
    const a=await client('u1'),b=await client('u2'),outsider=await client('u3');
    const hostRoom=(await a.room('create',{visibility:'private',settings:{battleMode:'realtime',powerMode:'fair',mapId:'courtyard'}})).room;
    await a.rpc('watch-room',{roomId:hostRoom.id,seatId:hostRoom.seatId});
    await assert.rejects(outsider.rpc('watch-room',{roomId:hostRoom.id,seatId:hostRoom.seatId}),e=>e.status===410);
    await wait(()=>b.packets.some(p=>p.type==='changed'));b.packets.splice(0);
    const invitation=await a.room('invite',{roomId:hostRoom.id,targetUid:'u2'});
    await wait(()=>b.packets.some(p=>p.type==='changed'));
    const incoming=(await b.room('list-invites')).invites;
    assert.equal(incoming[0].id,invitation.inviteId);
    assert.deepEqual((await outsider.room('list-invites')).invites,[]);
    const guest=(await b.room('accept',{inviteId:invitation.inviteId})).room;
    await wait(()=>a.packets.find(p=>p.channel==='room'&&p.room?.members.length===2));
    assert.ok(a.packets.filter(p=>p.room).every(p=>!JSON.stringify(p.room).includes(guest.seatId)));
    for(const [client,r] of [[a,(await a.room('status')).room],[b,guest]]){
      await client.room('ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
    }
    const r=(await a.room('status')).room;
    const started=(await a.room('start',{roomId:r.id,seatId:r.seatId,expectedRevision:r.revision})).room;
    const inputA={matchId:started.matchId,seatId:hostRoom.seatId},inputB={matchId:started.matchId,seatId:guest.seatId};
    const initial=(await a.rpc('watch-match',{...inputA,battleMode:'realtime'})).state;
    await b.rpc('watch-match',{...inputB,battleMode:'realtime'});
    await assert.rejects(outsider.rpc('watch-match',{...inputA,battleMode:'realtime'}),e=>e.status===403);
    await wait(()=>b.packets.some(p=>p.channel==='match'));b.packets.splice(0);
    const actor=initial.actors.find(x=>x.uid==='u1');
    const command={...inputA,operationId:op(),x:2,y:actor.y,expectedPositionRevision:actor.positionRevision};
    const move=await a.rpc('realtime/move',command);
    assert.equal(move.state.actors.find(x=>x.uid==='u1').x,2);
    await wait(()=>b.packets.find(p=>p.channel==='match'&&p.matchId===started.matchId));
    const updated=(await b.rpc('realtime/state',inputB)).state;
    assert.equal(updated.revision,move.state.revision);
    assert.equal((await a.rpc('realtime/move',command)).replayed,true);
    assert.ok(b.packets.filter(p=>p.type==='event').every(p=>!JSON.stringify(p).includes(inputA.seatId)));
    await assert.rejects(b.rpc('room',{action:'list-history'}),e=>e.status===400);
    await assert.rejects(b.rpc('question',{...inputB,quizMode:'solo'}),e=>e.status===400);
    await a.rpc('unwatch',{channel:'match'});
    await a.room('leave',{roomId:r.id,seatId:r.seatId});
    await wait(()=>b.packets.some(p=>p.channel==='match'&&p.status===410));
  }finally{
    for(const ws of clients)ws.terminate();transport.stop();
    await new Promise(resolve=>server.close(resolve));
    sql.close();
  }
});
