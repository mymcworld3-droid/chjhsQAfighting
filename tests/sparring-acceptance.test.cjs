'use strict';
// B20: end-to-end server acceptance across the complete 1v1 settings matrix.
// No release flag, synthetic damage, or changes to the existing economy.
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sparring-contract.cjs'),R=require('../sparring-room-service.cjs');
const Q=require('../sparring-quiz-service.cjs'),V=require('../sparring-realtime-service.cjs');
const H=require('../sparring-history.cjs'),TR=require('../public/cultivation/tactical-rules.js');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000;
let serial=0;
const op=()=> 'b20-operation-'+(++serial);
const permanent=db=>structuredClone([...db.records].filter(([key])=>!key.startsWith('sparring')));
async function open(db,settings,entry){
  let now=at;const clock=()=>now;
  const run=(uid,action,data={})=>R.perform(db,uid,{action,...(['status','list-public','list-history','list-invites'].includes(action)?{}:{operationId:op()}),...data},{now:clock});
  if(entry==='invite'){
    db.records.get('users/u1').friends=['u2'];db.records.get('users/u2').friends=['u1'];
  }
  const a=(await run('u1',entry==='quick'?'quick':'create',entry==='quick'?{settings}:{settings,visibility:entry==='public'?'public':entry==='invite'?'friends':'private'})).room;
  let b;
  if(entry==='quick')b=(await run('u2','quick',{settings})).room;
  else if(entry==='public'){
    assert.ok((await run('u2','list-public')).rooms.some(x=>x.id===a.id));
    b=(await run('u2','join-public',{roomId:a.id})).room;
  }else if(entry==='invite'){
    const invite=await run('u1','invite',{roomId:a.id,targetUid:'u2'});
    await assert.rejects(run('u3','accept',{inviteId:invite.inviteId}),e=>e.status===404);
    b=(await run('u2','accept',{inviteId:invite.inviteId})).room;
  }else b=(await run('u2','join',{code:a.code})).room;
  assert.equal(a.id,b.id);
  for(const uid of ['u1','u2']){
    const r=(await run(uid,'status')).room;
    await run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
  }
  const host=(await run('u1','status')).room;
  const room=(await run('u1','start',{roomId:host.id,seatId:host.seatId,expectedRevision:host.revision})).room;
  assert.deepEqual(room.settings,S.normalizeSettings(settings));
  const inputs={u1:{matchId:room.matchId,seatId:host.seatId},u2:{matchId:room.matchId,seatId:b.seatId}};
  const service=settings.battleMode==='realtime'?V:Q;
  const state=uid=>service.state(db,uid,inputs[uid],{clock});
  const match=()=>db.records.get(S.COLLECTIONS.matches+'/'+room.matchId);
  return {clock,set:v=>now=v,run,room,inputs,state,match,service};
}
async function charge(db,h,uid){
  let s;
  for(let i=0;i<2;i++){
    const context=await Q.prepare(db,uid,h.inputs[uid],{clock:h.clock});
    const q=await Q.commit(db,uid,context,{q:'B20 distinct question '+op(),correct:'A',wrong:['B','C','D'],exp:'fixture explanation'},{clock:h.clock});
    s=await Q.answer(db,uid,{...h.inputs[uid],round:1,questionId:q.id,choice:q.opts.indexOf('A')},{clock:h.clock});
  }
  return s;
}
function firingPosition(board){
  const [a,b]=board.actors,choices=[];
  for(let y=0;y<board.height;y++)for(let x=0;x<board.width;x++){
    const p={x,y},d=TR.dist(p,b);
    if(d<1||d>2||x!==b.x&&y!==b.y||!TR.sight(board,p,b))continue;
    const route=TR.path(board,a,p,a.uid);
    if(route&&route.length>1&&route.length-1<=8)choices.push({x,y,cost:route.length-1});
  }
  choices.sort((a,b)=>a.cost-b.cost);
  assert.ok(choices.length,'map must allow a legal first-round approach and attack');
  return choices[0];
}
for(const entry of ['private','public','invite','quick'])
for(const battleMode of ['turnBased','realtime'])
for(const powerMode of ['fair','free'])
for(const mapId of S.MAP_IDS)test('B20 full 1v1 '+[entry,battleMode,powerMode,mapId].join('/'),async()=>{
  const db=database(),settings={battleMode,powerMode,mapId,series:'single'};
  Object.assign(db.records.get('users/u2').stats,{attack:300,maxHp:1800,gold:123,totalScore:55});
  const h=await open(db,settings,entry),frozen=structuredClone(h.match().powerSnapshots);
  if(powerMode==='fair')assert.deepEqual(frozen.map(p=>[p.attack,p.maxHp]),[[400,2000],[400,2000]]);
  else {assert.notEqual(frozen[0].attack,frozen[1].attack);assert.notEqual(frozen[0].maxHp,frozen[1].maxHp);}
  // Simulate an ordinary out-of-battle account edit; the current match must
  // still use its original snapshot, and settlement must not undo the edit.
  db.records.get('users/u1').stats.attack=9000;
  const before=permanent(db);
  const rt=battleMode==='realtime';
  let s=rt?await h.state('u1'):await charge(db,h,'u1');
  let board=rt?s:s.battle;
  const [actor,peer]=board.actors,dest=firingPosition(board);
  const base={...h.inputs.u1,operationId:op()};
  const move=rt?{...base,x:dest.x,y:dest.y,expectedPositionRevision:actor.positionRevision}:
    {...base,round:s.round,revision:s.revision,actionRevision:board.actionRevision,type:'move',x:dest.x,y:dest.y};
  const command=(body)=>rt?V.move(db,'u1',body,{clock:h.clock}):Q.command(db,'u1',body,{clock:h.clock});
  await command(move);
  assert.equal((await command(move)).replayed,true);
  s=await h.state('u1');board=rt?s:s.battle;
  assert.deepEqual([board.actors[0].x,board.actors[0].y],[dest.x,dest.y]);
  const strike=rt?{...h.inputs.u1,operationId:op(),skillId:'attack',x:peer.x,y:peer.y,expectedPositionRevision:board.actors[0].positionRevision}:
    {...h.inputs.u1,operationId:op(),round:s.round,revision:s.revision,actionRevision:board.actionRevision,type:'attack',x:peer.x,y:peer.y};
  const attack=body=>rt?V.attack(db,'u1',body,{clock:h.clock}):Q.command(db,'u1',body,{clock:h.clock});
  await attack(strike);
  if(rt)h.set(at+1000);
  const replay=await attack(strike);assert.equal(replay.replayed,true);
  const [left,right]=await Promise.all([h.state('u1'),h.state('u2')]);
  const x=rt?left:left.battle,y=rt?right:right.battle;
  assert.equal(x.actors[1].hp,frozen[1].maxHp-frozen[0].attack);
  assert.equal(y.actors[1].hp,x.actors[1].hp);
  assert.ok((rt?x.visualEvents:x.events).some(e=>e.animation?.kind==='move'));
  assert.deepEqual(h.match().powerSnapshots,frozen);
  await assert.rejects(h.service.state(db,'u3',h.inputs.u1,{clock:h.clock}),e=>e.status===403);
  await assert.rejects(h.service.state(db,'u2',h.inputs.u1,{clock:h.clock}),e=>e.status===403);
  h.set(at+(rt?180000:6900000));
  const [endA,endB]=await Promise.all([h.state('u1'),h.state('u2')]);
  const a=rt?endA.settlement:endA.battle.settlement,b=rt?endB.settlement:endB.battle.settlement;
  assert.deepEqual(a,b);assert.equal(a.winner,'u1');
  for(const [uid,outcome] of [['u1','win'],['u2','loss']]){
    const history=(await H.list(db,uid,{})).history;
    assert.equal(history.length,1);assert.equal(history[0].receiptId,a.receiptId);assert.equal(history[0].outcome,outcome);
    assert.deepEqual([history[0].battleMode,history[0].powerMode,history[0].mapId],[battleMode,powerMode,mapId]);
  }
  assert.deepEqual((await H.list(db,'u3',{})).history,[]);
  assert.deepEqual(permanent(db),before);
});
