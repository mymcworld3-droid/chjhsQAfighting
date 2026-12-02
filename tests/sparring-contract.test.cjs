'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../sparring-contract.cjs');
const roomId='sparring-room-'+'a'.repeat(32),matchId='sparring-match-'+'b'.repeat(32);
const now=2000000000000,seed='c'.repeat(32);
const room=()=>S.createRoom({roomId,hostUid:'u1',now});
const ready=()=>({...room(),status:'ready',members:[{uid:'u1',team:0,ready:true},{uid:'u2',team:1,ready:true}]});
const draft=()=>S.createMatchDraft(ready(),{matchId,seed,now});
test('A0 is dark and uses distinct collections and mode',()=>{
  assert.equal(S.ENABLED,false);assert.equal(S.MODE,'sparring');
  const collections=Object.values(S.COLLECTIONS);
  assert.equal(new Set(collections).size,collections.length);
  assert.ok(collections.every(c=>c.startsWith('sparring')));
  for(const existing of ['users','rooms','tacticalBattleRooms','tacticalBattlePlayers','tacticalManuals','dungeonRooms','dungeonRoomMemberships','raidRooms','friendRequestInboxes']){
    assert.ok(!collections.includes(existing));
  }
});
test('verified turn-based contract and provisional realtime defaults',()=>{
  assert.deepEqual(S.RULES.turnBased,{simultaneousQuestions:true,questionsPerPlayer:2,
    initialStamina:2,maxStamina:10,correct:4,wrong:1,answerMs:50000,actionMs:30000,
    moveCost:1,attacks:2,actions:16,turnLimit:60});
  assert.deepEqual(S.RULES.realtime,{simultaneousActions:true,questionsPerPlayer:0,
    initialStamina:10,maxStamina:10,regenMs:1000,moveCost:1,durationMs:180000});
  assert.ok(Object.isFrozen(S.RULES.turnBased));
});
test('only stage-appropriate settings accepted; no authority fields from input',()=>{
  const input={battleMode:'realtime',powerMode:'free',mapId:'ruins'};
  assert.deepEqual(S.normalizeSettings(input),{...input,format:'1v1',series:'single'});
  for(const bad of [{format:'2v2'},{series:'bo7'},{mapId:'unknown'},{battleMode:'pvp'},
    {powerMode:'admin'},{durationMs:1},{atk:9999},JSON.parse('{"__proto__":{}}'),[],null]){
    assert.throws(()=>S.normalizeSettings(bad));
  }
});
test('new room is isolated, waiting, and immutable across factory calls',()=>{
  const a=room(),b=room();assert.equal(a.status,'waiting');assert.equal(a.matchId,null);
  assert.deepEqual(a.members,[{uid:'u1',team:0,ready:false}]);
  a.members[0].ready=true;a.settings.mapId='ruins';
  assert.equal(b.members[0].ready,false);assert.equal(b.settings.mapId,'courtyard');
  assert.deepEqual(S.membership(b,'u1'),{mode:'sparring',rulesVersion:1,uid:'u1',roomId});
  assert.throws(()=>S.membership(b,'u2'),e=>e.status===403);
  for(const invalid of [{roomId:'arena-0123456789abcdef',hostUid:'u1',now},
    {roomId,hostUid:'a/b',now},{roomId,hostUid:'u1',now:-1},{roomId,hostUid:'u1',now,visibility:'unknown'}]){
    assert.throws(()=>S.createRoom(invalid));
  }
});
test('match draft requires two distinct ready players and a new match identifier',()=>{
  const a=ready(),m=S.createMatchDraft(a,{matchId,seed,now});
  assert.equal(m.status,'pending');assert.deepEqual(m.actors,[]);assert.equal(m.clocks,null);
  assert.equal(m.result,null);assert.equal(m.eventSequence,0);assert.equal(a.matchId,null);
  assert.deepEqual(m.teams,[{uid:'u1',team:0},{uid:'u2',team:1}]);
  assert.throws(()=>S.createMatchDraft(room(),{matchId,seed,now}));
  assert.throws(()=>S.createMatchDraft({...a,matchId},{matchId,seed,now}));
  assert.throws(()=>S.createMatchDraft({...a,members:[a.members[0],{uid:'u1',team:1,ready:true}]},{matchId,seed,now}));
  assert.throws(()=>S.createMatchDraft(a,{matchId:roomId,seed,now}));
  assert.throws(()=>S.createMatchDraft(a,{matchId,seed:'invalid',now}));
});
test('operation receipts isolate player, operation and match',()=>{
  const id=S.operationReceiptId(matchId,'u1','operation1');
  assert.match(id,/^[a-f0-9]{64}$/);
  assert.equal(id,S.operationReceiptId(matchId,'u1','operation1'));
  assert.notEqual(id,S.operationReceiptId(matchId,'u2','operation1'));
  assert.notEqual(id,S.operationReceiptId(matchId,'u1','operation2'));
  assert.notEqual(id,S.operationReceiptId('sparring-match-'+'d'.repeat(32),'u1','operation1'));
  assert.throws(()=>S.operationReceiptId(roomId,'u1','operation1'));
});
test('room projection exposes only member-visible fields',()=>{
  const a=ready();a.code='private-code';a.pending={u2:{answerIndex:2}};
  a.members[1].privateScope='secret';a.seed=seed;a.receipts={secret:true};
  const view=S.memberRoomView(a,'u1');
  assert.equal(view.members[1].uid,'u2');
  for(const k of ['code','pending','seed','receipts'])assert.ok(!Object.hasOwn(view,k));
  assert.ok(!Object.hasOwn(view.members[1],'privateScope'));
  assert.throws(()=>S.memberRoomView(a,'outsider'),e=>e.status===403);
  assert.throws(()=>S.memberRoomView({...a,mode:'pvp'},'u1'));
});
test('vitals always self/opponent by viewer; bounded HP, separate shield, no private fields',()=>{
  const m=draft();m.actors=[{uid:'u1',name:'甲',realm:'築基',hp:130,maxHp:100,shield:12,knowledgeScope:'secret'},
    {uid:'u2',name:'乙',hp:-10,maxHp:200,shield:40,answerIndex:1}];
  const a=S.duelVitals(m,'u1'),b=S.duelVitals(m,'u2');
  assert.deepEqual(a.self,{uid:'u1',name:'甲',realm:'築基',hp:100,maxHp:100,ratio:1,shield:12});
  assert.equal(a.opponent.hp,0);assert.equal(a.opponent.ratio,0);assert.equal(a.opponent.shield,40);
  assert.deepEqual(a.self,b.opponent);assert.deepEqual(a.opponent,b.self);
  assert.ok(!Object.hasOwn(a.opponent,'answerIndex'));
  assert.throws(()=>S.duelVitals(m,'outsider'));
  assert.throws(()=>S.duelVitals({...m,actors:[m.actors[0],{...m.actors[1],uid:'u3'}]},'u1'));
  assert.throws(()=>S.duelVitals({...m,actors:[m.actors[0],{...m.actors[1],maxHp:0}]},'u1'));
});
