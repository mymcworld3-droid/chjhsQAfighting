'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Q=require('../sparring-quiz-rules.cjs'),V=require('../sparring-quiz-service.cjs'),R=require('../sparring-room-service.cjs'),S=require('../sparring-contract.cjs');
const {database}=require('./helpers/tactical-db.cjs');
const at=2000000000000;
let serial=0;
const op=()=>('b7-operation-'+(++serial));
async function setup(db=database(),settings={}){
  let t=at;const clock=()=>t,opts={clock};
  const run=(uid,action,data={})=>R.perform(db,uid,{action,...(action==='status'?{}:{operationId:op()}),...data},{now:clock});
  const a=(await run('u1','create',{settings})).room,b=(await run('u2','join',{code:a.code})).room;
  const ready=(uid,r)=>run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
  await Promise.all([ready('u1',(await run('u1','status')).room),ready('u2',b)]);
  const host=(await run('u1','status')).room;
  const room=(await run('u1','start',{roomId:host.id,seatId:host.seatId,expectedRevision:host.revision})).room;
  const inputs={u1:{matchId:room.matchId,seatId:host.seatId},u2:{matchId:room.matchId,seatId:b.seatId}};
  const state=uid=>V.state(db,uid,inputs[uid],opts);
  const question=async(uid,label)=>{
    const context=await V.prepare(db,uid,inputs[uid],opts);
    return context.pending||V.commit(db,uid,context,{q:'Question '+label,correct:'A',wrong:['B','C','D'],exp:'Explanation '+label},opts);
  };
  const answer=(uid,q,choice='A',round=1)=>V.answer(db,uid,{...inputs[uid],round,questionId:q.id,choice:q.opts.indexOf(choice)},opts);
  const end=(uid,round=1)=>V.end(db,uid,{...inputs[uid],round},opts);
  return {db,run,room,inputs,opts,state,question,answer,end,set:v=>t=v};
}
test('B7 simultaneous shared questions and independent answers and first completion; cap, correct/wrong, full second action window',async()=>{
  const h=await setup();const [a,b]=await Promise.all([h.question('u1','A1'),h.question('u2','B1')]);
  assert.equal((await h.state('u1')).question.id,a.id);assert.equal((await h.state('u2')).question.id,b.id);
  assert.ok(!('answerIndex' in a)&&!('explanation' in a));
  await Promise.all([h.answer('u1',a),h.answer('u2',b,'B')]);
  const a2=await h.question('u1','A2');h.set(at+10000);
  const first=await h.answer('u1',a2);assert.equal(first.turnUid,'u1');assert.equal(first.players[0].stamina,10);
  assert.equal(first.answerDeadlineMs,at+60000);assert.equal(first.actionDeadlineMs,at+40000);
  const b2=await h.question('u2','B2');h.set(at+45000);
  const second=await h.answer('u2',b2);
  assert.equal(second.turnUid,'u2');assert.equal(second.actionDeadlineMs,at+75000);assert.equal(second.players[1].stamina,7);
  const next=await h.end('u2');assert.equal(next.round,2);assert.equal(next.players[0].stamina,10);
});
test('B7 both idle absolute deadline and zero gains; deterministic alternation',async()=>{
  const h=await setup();await h.state('u1');h.set(at+Q.ABSOLUTE_MS);
  let s=await h.state('u2');assert.equal(s.turnUid,'u1');assert.ok(s.players.every(p=>p.expired&&p.stamina===2));
  h.set(at+Q.ABSOLUTE_MS+60000);s=await h.state('u1');assert.equal(s.round,2);assert.equal(s.phase,'answer');
  h.set(at+2*Q.ABSOLUTE_MS+60000);s=await h.state('u1');assert.equal(s.turnUid,'u2');
});
test('B7 answers expire at exact deadline, stale requests and cross-account question IDs rejected',async()=>{
  const h=await setup(),a=await h.question('u1','private'),b=await h.question('u2','other');
  await assert.rejects(h.answer('u2',a));await assert.rejects(V.state(h.db,'u3',h.inputs.u1,h.opts));
  assert.equal((await h.state('u2')).question.id,b.id);
  h.set(at+Q.ABSOLUTE_MS);await assert.rejects(h.answer('u1',a));
  assert.ok((await h.state('u1')).players.every(p=>p.stamina===2));
});
test('B7 concurrent duplicate answer credits once and mismatched replay rejected; no permanent records change',async()=>{
  const h=await setup(),a=await h.question('u1','once'),before=structuredClone([...h.db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')));
  const results=await Promise.all([h.answer('u1',a),h.answer('u1',a)]);
  assert.equal(results.filter(s=>s.replayed).length,1);assert.equal((await h.state('u1')).players[0].stamina,6);
  await assert.rejects(h.answer('u1',a,'B'));
  assert.deepEqual([...h.db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')),before);
  const m=h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId);
  assert.equal(m.status,'pending');assert.deepEqual(m.actors,[]);assert.equal(m.clocks,null);
  assert.equal(m.powerSnapshots[0].attack,400);
});
test('B7 generation lease blocks parallel costs, stale scope/round commits, duplicate stems and releases',async()=>{
  const h=await setup(),ctx=await V.prepare(h.db,'u1',h.inputs.u1,h.opts);
  await assert.rejects(V.prepare(h.db,'u1',h.inputs.u1,h.opts),e=>e.status===429);
  await V.release(h.db,'u1',ctx,h.opts);
  const fresh=await V.prepare(h.db,'u1',h.inputs.u1,h.opts);
  const parsed={q:'same stem',correct:'A',wrong:['B','C','D'],exp:'solution'};
  await assert.rejects(V.commit(h.db,'u1',ctx,parsed,h.opts));
  await V.commit(h.db,'u1',fresh,parsed,h.opts);
  const other=await V.prepare(h.db,'u2',h.inputs.u2,h.opts);
  assert.equal(other.pending.q,parsed.q);
  h.db.records.get('users/u2').profile.educationLevel='高中一年級';
  assert.equal((await V.prepare(h.db,'u2',h.inputs.u2,h.opts)).pending.id,other.pending.id,'round scope is frozen for both players');
  await h.answer('u2',other.pending);
  const next=await V.prepare(h.db,'u2',h.inputs.u2,h.opts);
  await assert.rejects(V.commit(h.db,'u2',next,parsed,h.opts),/重複/);
  await V.release(h.db,'u2',next,h.opts);

});
test('B7 source mode uses saved bank scope, realtime and cancelled match denied',async()=>{
  const h=await setup();for(const uid of ['u1','u2'])h.db.records.get('users/'+uid).gameSettings={sourceMode:'bank',source:'數學/test.json'};
  const c=await V.prepare(h.db,'u1',h.inputs.u1,h.opts);assert.equal(c.bankSource,'數學/test.json');
  const rt=await setup(database(),{battleMode:'realtime'});await assert.rejects(rt.state('u1'));
  await h.run('u2','leave',{roomId:h.room.id,seatId:h.inputs.u2.seatId});
  await assert.rejects(h.state('u1'),e=>e.status===410);
});
test('B7 cap retains only actual gain and bounded lazy advancement stops after sixty windows',async()=>{
  const h=await setup();let a=await h.question('u1','1');await h.answer('u1',a);a=await h.question('u1','2');await h.answer('u1',a);
  await h.end('u1');h.set(at+50000);await h.state('u2');await h.end('u2');
  a=await h.question('u1','3');const s=await h.answer('u1',a,'A',2);assert.equal(s.review.gain,0);
  h.set(at+7000000);const done=await h.state('u1');assert.equal(done.phase,'finished');assert.equal(done.windows,60);
});
test('B7 production endpoint hard gate rejects before identity and generation route uses trusted provider',async()=>{
  const Api=require('../sparring-quiz-api.cjs');let called=false;
  const res={code:200,set(){},status(n){this.code=n;return this;},json(v){this.body=v;}};
  await Api.createHandler('state',{verify:async()=>{called=true;}})({},res);assert.equal(res.code,404);assert.equal(called,false);
  const server=require('node:fs').readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
  assert.ok(server.includes("const tacticalMode = String(quizMode || '') === 'tactical' || sparringMode;"));
  assert.ok(server.includes("if(!require('./sparring-contract.cjs').ENABLED)return res.status(404)"));
  assert.ok(server.includes("sparringQuiz.release(lease.db,lease.uid,lease)"));
});
test('B7 D1 cross-instance duplicate answer transaction only credits once',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000},profile:{educationLevel:'高中一年級'}});
  const h=await setup(db),a=await h.question('u1','D1'),body={...h.inputs.u1,round:1,questionId:a.id,choice:a.opts.indexOf('A')};
  const results=await Promise.all([V.answer(db,'u1',body,h.opts),V.answer(other,'u1',body,h.opts)]);
  assert.equal(results.filter(s=>s.replayed).length,1);assert.equal((await h.state('u1')).players[0].stamina,6);
});

test('B8 battle projection reuses map and immutable actors, isolates own questions and reviews',async()=>{
  const h=await setup(),a=await h.question('u1','private A'),b=await h.question('u2','private B');
  const s=await h.state('u1'),other=await h.state('u2');
  assert.equal(s.battle.viewerUid,'u1');assert.equal(s.battle.sparringPreview,true);
  assert.equal(s.battle.actors.length,2);assert.deepEqual(s.battle.actors.map(x=>[x.hp,x.maxHp,x.shield,x.stamina]),[[2000,2000,0,2],[2000,2000,0,2]]);
  assert.equal(s.battle.question.id,a.id);assert.equal(other.battle.question.id,b.id);
  assert.equal(s.battle.question.q,other.battle.question.q);assert.deepEqual(s.battle.question.opts,other.battle.question.opts);assert.ok(!('answerIndex' in s.battle.question));
  assert.ok(!('seed' in s.battle)&&!('powerSnapshots' in s.battle));
  const answered=await h.answer('u1',a);
  assert.equal(answered.battle.actors[0].stamina,6);assert.equal(answered.battle.review.questionId,a.id);
  assert.equal((await h.state('u2')).battle.review,null);
  const draft=h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId);
  assert.deepEqual(draft.actors,[]);assert.equal(draft.clocks,null);assert.equal(draft.status,'pending');
});

const TR=require('../public/cultivation/tactical-rules.js'),M=require('../public/cultivation/manual-rules.js');
let commandSerial=0;
const bodyFor=(h,uid,s,command)=>({...h.inputs[uid],round:s.round,revision:s.revision,actionRevision:s.battle.actionRevision,operationId:'b9-command-'+(++commandSerial),...command});
const act=(h,uid,s,cmd)=>V.command(h.db,uid,bodyFor(h,uid,s,cmd),h.opts);
async function charge(h,uid){let s;for(let i=0;i<2;i++)s=await h.answer(uid,await h.question(uid,uid+'-charge-'+(++serial)));return s;}
test('B9 authoritative movement, attack, stamina, animation, stale action revision and duplicate receipt',async()=>{
  const h=await setup(),start=await charge(h,'u1'),peer=await h.state('u2');
  assert.equal(start.battle.actionRevision,peer.battle.actionRevision);
  await assert.rejects(act(h,'u2',peer,{type:'move',x:4,y:3}));
  const body=bodyFor(h,'u1',start,{type:'move',x:3,y:3});
  const results=await Promise.all([V.command(h.db,'u1',body,h.opts),V.command(h.db,'u1',body,h.opts)]);
  assert.equal(results.filter(x=>x.replayed).length,1);
  let s=await h.state('u1');assert.deepEqual([s.battle.actors[0].x,s.battle.actors[0].y,s.players[0].stamina],[3,3,8]);
  assert.ok(s.battle.events.some(e=>e.animation?.kind==='move'));
  await assert.rejects(V.command(h.db,'u1',{...body,x:2},h.opts));
  await assert.rejects(act(h,'u1',start,{type:'attack',x:5,y:3}));
  const beforePeer=await h.question('u2','independent-peer'),afterPeer=await h.answer('u2',beforePeer);
  assert.equal(afterPeer.battle.actionRevision,s.battle.actionRevision);
  s=await act(h,'u1',s,{type:'attack',x:5,y:3});
  assert.equal(s.battle.actors[1].hp,1600);assert.equal(s.players[0].stamina,6);
  s=await act(h,'u1',s,{type:'attack',x:5,y:3});
  assert.equal(s.battle.actors[1].hp,1200);assert.equal(s.players[0].stamina,4);
  assert.equal(s.battle.actors[0].attacks,2);
  await assert.rejects(act(h,'u1',s,{type:'attack',x:5,y:3}));
  await assert.rejects(act(h,'u1',s,{type:'move',x:999,y:3}));
  await assert.rejects(V.command(h.db,'u1',{...bodyFor(h,'u1',s,{type:'move',x:2,y:3}),hp:9999},h.opts));
  assert.equal((await h.state('u2')).battle.actors[1].hp,1200);
  const ended=await act(h,'u1',s,{type:'end'});assert.equal(ended.phase,'waiting-answer');
  const b2=await h.answer('u2',await h.question('u2','peer second'));
  assert.equal(b2.turnUid,'u2');assert.equal(b2.battle.actors[1].hp,1200);assert.equal(b2.battle.actors[1].attacks,0);
});
test('B9 locked legal weapon snapshot, shield absorption and knockback use original skill executor',async()=>{
  const db=database();db.records.set('tacticalManuals/u1',{weaponIds:['body-bell',null],books:{'body-bell':{exp:M.totalExpForLevel(10),refinement:5}}});
  const h=await setup(db),s=await charge(h,'u1');
  const frozen=structuredClone(s.battle.actors[0].sparringSkillStats);
  db.records.delete('tacticalManuals/u1');db.records.get('users/u1').stats.attack=9000;
  const before=structuredClone([...db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')));
  const moved=await act(h,'u1',s,{type:'move',x:3,y:3});
  await assert.rejects(act(h,'u1',moved,{type:'attack',x:5,y:3}));
  await assert.rejects(act(h,'u1',moved,{type:'manual',x:5,y:3,skillId:'sky-sever'}));
  // Server-side fixture only: existing damage executor must absorb shield
  // before HP. No client API may grant shields or synthetic skills.
  db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId).quiz.board.actors[1].shield=100;
  const latest=await h.state('u1'),hit=await act(h,'u1',latest,{type:'manual',x:3,y:3,skillId:'bell-shock'});
  const target=hit.battle.actors[1];assert.equal(target.shield,0);
  assert.ok(target.hp<2000&&target.hp>0);assert.equal(target.x,6);
  assert.deepEqual(hit.battle.actors[0].sparringSkillStats,frozen);
  assert.ok(hit.battle.events.some(e=>e.animation?.numbers?.some(n=>n.absorbed===100)));
  assert.deepEqual([...db.records].filter(([k])=>k.startsWith('users/')||k.startsWith('tacticalManuals/')),before);
});
test('B9 frozen flying sword move preserves original summon and motion effects',async()=>{
  const db=database();db.records.set('tacticalManuals/u1',{weaponIds:['sword-flight',null],books:{'sword-flight':{exp:M.totalExpForLevel(10),refinement:0}}});
  const h=await setup(db);let s=await charge(h,'u1');
  s=await act(h,'u1',s,{type:'manual',skillId:'flight-summon',x:2,y:3});
  assert.deepEqual(s.battle.actors[0].flyingSword,{x:2,y:3});
  const before=s.players[0].stamina;s=await act(h,'u1',s,{type:'sword-move',x:4,y:3});
  assert.deepEqual(s.battle.actors[0].flyingSword,{x:4,y:3});assert.equal(s.players[0].stamina,before-1);
});
test('B9 deadline, lazy turn limit and HP victory do not invoke permanent settlement',async()=>{
  const h=await setup();let s=await charge(h,'u1');
  s=await act(h,'u1',s,{type:'move',x:3,y:3});
  // Server fixture puts opponent at lethal HP to exercise the original KO.
  h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId).quiz.board.actors[1].hp=400;
  const finalCommand=bodyFor(h,'u1',await h.state('u1'),{type:'attack',x:5,y:3});
  s=await V.command(h.db,'u1',finalCommand,h.opts);
  assert.equal(s.battle.status,'finished');assert.equal(s.battle.winner,'u1');assert.equal(s.phase,'finished');
  assert.equal(s.battle.settlement.winner,'u1');assert.equal(s.battle.settlement.reason,'hp');
  const finalReplay=await V.command(h.db,'u1',finalCommand,h.opts);
  assert.equal(finalReplay.replayed,true);assert.deepEqual(finalReplay.battle.settlement,s.battle.settlement);
  assert.deepEqual((await h.state('u2')).battle.settlement,s.battle.settlement);
  assert.equal(s.battle.actors[1].hp,0);assert.ok(!s.battle.rewarded&&!s.battle.reward);
  await assert.rejects(act(h,'u1',s,{type:'move',x:2,y:3}));
  const other=await setup();const before=await charge(other,'u1');other.set(at+30000);
  await assert.rejects(act(other,'u1',before,{type:'move',x:2,y:3}));
  assert.equal((await other.state('u1')).phase,'waiting-answer');
  other.set(at+7000000);const finished=await other.state('u2');assert.equal(finished.battle.winner,'draw');assert.equal(finished.battle.finishReason,'turn-limit');
});
test('B9 D1 transaction prevents racing distinct commands and exact duplicate double spend',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000},profile:{educationLevel:'高中一年級'}});
  const h=await setup(db),s=await charge(h,'u1'),a=bodyFor(h,'u1',s,{type:'move',x:2,y:3}),b=bodyFor(h,'u1',s,{type:'move',x:3,y:3});
  const outcomes=await Promise.allSettled([V.command(db,'u1',a,h.opts),V.command(other,'u1',b,h.opts)]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  const winning=outcomes[0].status==='fulfilled'?a:b,latest=await h.state('u1');
  const replay=await V.command(other,'u1',winning,h.opts);assert.equal(replay.replayed,true);
  assert.equal(replay.players[0].stamina,latest.players[0].stamina);
  assert.equal((await h.state('u1')).battle.actors[0].x,winning.x);
});

test('B10 simultaneous settlement persists one receipt and isolates all non-sparring records',async()=>{
  const h=await setup(),before=structuredClone([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')));
  await h.state('u1');h.set(at+7000000);
  const [a,b]=await Promise.all([h.state('u1'),h.state('u2')]);
  assert.equal(a.battle.settlement.winner,'draw');assert.deepEqual(a.battle.settlement,b.battle.settlement);
  assert.equal(a.battle.settlement.windows,60);
  const key=S.COLLECTIONS.operations+'/'+a.battle.settlement.receiptId;
  assert.equal(h.db.records.get(key).kind,'settlement');
  assert.equal(h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId).status,'finished');
  assert.equal(h.db.records.get(S.COLLECTIONS.rooms+'/'+h.room.id).status,'finished');
  const snapshot=structuredClone([...h.db.records]);
  assert.deepEqual((await h.state('u1')).battle.settlement,a.battle.settlement);
  assert.deepEqual([...h.db.records],snapshot);
  assert.ok(!JSON.stringify(a).includes(h.inputs.u2.seatId));
  await assert.rejects(V.state(h.db,'u3',h.inputs.u1,h.opts));
  await assert.rejects(V.state(h.db,'u2',h.inputs.u1,h.opts));
  assert.deepEqual([...h.db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')),before);
  const analytics=[...h.db.records].filter(([k])=>k.startsWith('playerAnalyticsEvents/')).map(([,v])=>v);
  assert.equal(analytics.length,2);
  assert.deepEqual(analytics.map(v=>[v.uid,v.type,v.outcome]).sort(),[['u1','verified_battle','draw'],['u2','verified_battle','draw']]);
  assert.ok(analytics.every(v=>v.mode==='sparring'&&!('question' in v)&&!('choice' in v)));
  await h.run('u1','leave',{roomId:h.room.id,seatId:h.inputs.u1.seatId});
  assert.equal((await h.run('u1','status')).room,null);
  assert.equal((await h.run('u2','status')).room.status,'finished');
  assert.deepEqual((await h.state('u2')).battle.settlement,a.battle.settlement);
  await h.run('u2','leave',{roomId:h.room.id,seatId:h.inputs.u2.seatId});
  assert.equal((await h.run('u2','status')).room,null);
  assert.equal(h.db.records.get(S.COLLECTIONS.rooms+'/'+h.room.id).status,'closed');
  assert.deepEqual((await h.state('u1')).battle.settlement,a.battle.settlement);
});
test('B10 D1 cross-instance settlement and replay share a single immutable receipt',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123},profile:{educationLevel:'高中一年級'},questProgress:{test:1}});
  const h=await setup(db),before=await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data()));
  await h.state('u1');h.set(at+7000000);
  const [a,b]=await Promise.all([V.state(db,'u1',h.inputs.u1,h.opts),V.state(other,'u2',h.inputs.u2,h.opts)]);
  assert.deepEqual(a.battle.settlement,b.battle.settlement);
  const receipt=(await other.doc(S.COLLECTIONS.operations+'/'+a.battle.settlement.receiptId).get()).data();
  assert.deepEqual(receipt.result,a.battle.settlement);
  assert.deepEqual((await V.state(other,'u1',h.inputs.u1,h.opts)).battle.settlement,receipt.result);
  assert.deepEqual(await Promise.all(['u1','u2'].map(async uid=>(await db.doc('users/'+uid).get()).data())),before);
});
test('B9/B10 no retired healing or shield skills may be granted by client',async()=>{
  const h=await setup(),s=await charge(h,'u1');
  const record=h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId);
  record.quiz.board.actors[0].hp=1000;
  for(const skillId of ['breath','renew','drain','barrier','cleanse']){
    const current=await h.state('u1');
    await assert.rejects(act(h,'u1',current,{type:'manual',skillId,x:current.battle.actors[0].x,y:current.battle.actors[0].y}));
  }
  const after=await h.state('u1');
  assert.equal(after.battle.actors[0].hp,1000);assert.equal(after.battle.actors[0].shield,0);
  assert.equal(after.players[0].stamina,s.players[0].stamina);
});

test('B10 HP ratio rather than raw HP or shield; reject forged winner; double KO draws',()=>{
  const Settle=require('../sparring-settlement.cjs');
  const match={id:'sparring-match-'+'a'.repeat(32),roomId:'sparring-room-'+'b'.repeat(32),mode:S.MODE,status:'pending',createdAtMs:at,teams:[{uid:'u1',team:0},{uid:'u2',team:1}]};
  const room={id:match.roomId,status:'active',matchId:match.id,members:[{uid:'u1',team:0,seatId:'c'.repeat(64)},{uid:'u2',team:1,seatId:'d'.repeat(64)}]};
  const state={phase:'finished',windows:60,board:{id:match.id,status:'finished',sparringCombat:true,updatedAtMs:at+1,finishReason:'turn-limit',winner:'u2',actors:[{uid:'u1',team:'u1',hp:600,maxHp:2000,shield:2000},{uid:'u2',team:'u2',hp:400,maxHp:1000,shield:0}]}};
  assert.equal(Settle.build(match,room,state,at+2).result.winner,'u2');
  state.board.winner='u1';assert.throws(()=>Settle.build(match,room,state,at+2));
  state.board.actors[1].hp=300;state.board.winner='draw';
  assert.equal(Settle.build(match,room,state,at+2).result.winner,'draw');
  state.board.finishReason='hp';state.windows=3;state.board.actors.forEach(a=>a.hp=0);
  assert.equal(Settle.build(match,room,state,at+2).result.winner,'draw');
});
test('B10 a return racing lazy final clock cannot cancel a completed match',async()=>{
  const h=await setup();await h.state('u1');h.set(at+7000000);
  await h.run('u1','leave',{roomId:h.room.id,seatId:h.inputs.u1.seatId});
  assert.equal((await h.run('u2','status')).room.status,'finished');
  const state=await h.state('u2');assert.equal(state.battle.settlement.winner,'draw');
  assert.equal(h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId).status,'finished');
  assert.equal((await h.run('u1','status')).room,null);
});
test('B9 shared healing and shield effect caps; no skill is introduced or granted',()=>{
  const a={hp:1900,maxHp:2000,shield:100};
  assert.deepEqual(TR.restoreVitals(a,.15,.25),{heal:100,shield:400});
  assert.deepEqual(a,{hp:2000,maxHp:2000,shield:500});
  assert.deepEqual(TR.restoreVitals(a,.15,.1),{heal:0,shield:0});
  assert.deepEqual(TR.restoreVitals(a,0,2),{heal:0,shield:1500});
  assert.equal(a.shield,a.maxHp);
  assert.equal(Object.values(M.BY_SKILL).some(skill=>skill.kind==='restore'||skill.leech||skill.shield),false);
});

test('B17 turn-based lazy leave settlement writes matching history without private data or rewards',async()=>{
  const h=await setup(database(),{powerMode:'free',mapId:'bamboo'});await h.state('u1');
  h.set(at+7000000);await h.run('u1','leave',{roomId:h.room.id,seatId:h.inputs.u1.seatId});
  const a=await R.perform(h.db,'u1',{action:'list-history'},{now:()=>at+7000000});
  const b=await R.perform(h.db,'u2',{action:'list-history'},{now:()=>at+7000000});
  assert.equal(a.history.length,1);assert.equal(b.history.length,1);
  assert.equal(a.history[0].receiptId,b.history[0].receiptId);assert.equal(a.history[0].battleMode,'turnBased');
  assert.equal(a.history[0].powerMode,'free');assert.equal(a.history[0].mapId,'bamboo');
  assert.equal(a.history[0].outcome,'draw');assert.equal(a.history[0].opponentName,'u2');
  assert.ok(a.history[0].durationMs>0);
  assert.deepEqual(Object.keys(a.history[0]).sort(),['receiptId','opponentName','battleMode','powerMode','mapId','finishedAtMs','durationMs','outcome'].sort());
});

test('B18 turn-based fresh match resets quiz and retains series score and old receipt',async()=>{
  const h=await setup(database(),{series:'bo3'});await h.state('u1');h.set(at+7000000);
  await h.state('u1');
  const a=(await h.run('u1','status')).room;
  assert.equal(a.series.played,1);assert.equal(a.series.draws,1);assert.equal(a.series.complete,false);
  const offer=(await h.run('u1','rematch-offer',{roomId:a.id,seatId:a.seatId,matchId:a.matchId,expectedRevision:a.revision})).room;
  const b=(await h.run('u2','status')).room;
  const next=(await h.run('u2','rematch-accept',{roomId:b.id,seatId:b.seatId,matchId:b.matchId,offerId:offer.rematch.id})).room;
  assert.notEqual(next.matchId,a.matchId);assert.equal(next.series.played,1);
  const state=await V.state(h.db,'u2',{matchId:next.matchId,seatId:next.seatId},h.opts);
  assert.equal(state.round,1);assert.deepEqual(state.players.map(p=>p.stamina),[2,2]);
  assert.equal((await h.state('u1')).battle.settlement.winner,'draw');
});

test('B19 first reconnect after idle does not restart the absolute quiz clock; room status settles abandoned matches once',async()=>{
  const h=await setup();h.set(at+Q.ABSOLUTE_MS+1);
  const v=await h.state('u1');assert.equal(v.phase,'action');assert.equal(v.turnUid,'u1');
  assert.equal(v.actionDeadlineMs,at+Q.ABSOLUTE_MS+30000);
  assert.ok(v.players.every(p=>p.expired&&p.stamina===2));
  h.set(at+6900000);const a=(await h.run('u1','status')).room,b=(await h.run('u2','status')).room;
  assert.equal(a.status,'finished');assert.equal(b.series.played,1);
  assert.deepEqual((await h.state('u1')).battle.settlement,(await h.state('u2')).battle.settlement);
  assert.equal((await require('../sparring-history.cjs').list(h.db,'u1',{})).history.length,1);
});
test('B19 lost quiz answer response retries same question and choice across real D1 connections',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,displayName:uid,stats:{attack:200,maxHp:1000,totalScore:10,gold:123},profile:{educationLevel:'高中二年級'},quizSettings:{mode:'bank'}});
  const h=await setup(db),a=await h.question('u1','lost');
  const body={...h.inputs.u1,round:1,questionId:a.id,choice:a.opts.indexOf('A')};
  const [x,y]=await Promise.all([V.answer(db,'u1',body,h.opts),V.answer(other,'u1',body,h.opts)]);
  assert.equal([x,y].filter(v=>v.replayed).length,1);assert.equal((await h.state('u1')).players[0].stamina,6);
  await assert.rejects(V.answer(other,'u2',body,h.opts));
  h.set(at+6900000);await Promise.all([V.state(db,'u1',h.inputs.u1,h.opts),V.state(other,'u2',h.inputs.u2,h.opts)]);
  assert.equal((await V.answer(other,'u1',body,h.opts)).replayed,true);
  assert.equal((await require('../sparring-history.cjs').list(other,'u1',{})).history.length,1);
});

test('B19 expired entered turn-based match settles once; never-entered reservation still expires',async()=>{
  const entered=await setup();await entered.state('u1');entered.set(at+R.TTL_MS);
  assert.equal((await entered.run('u1','status')).room,null);
  const m=entered.db.records.get(S.COLLECTIONS.matches+'/'+entered.room.matchId);
  assert.equal(m.status,'finished');assert.equal(m.result.winner,'draw');
  assert.equal((await require('../sparring-history.cjs').list(entered.db,'u1',{})).history.length,1);
  assert.equal((await entered.run('u2','status')).room,null);
  const unused=await setup();unused.set(at+R.TTL_MS);
  assert.equal((await unused.run('u1','status')).room,null);
  assert.equal(unused.db.records.get(S.COLLECTIONS.matches+'/'+unused.room.matchId).status,'expired');
  assert.equal((await require('../sparring-history.cjs').list(unused.db,'u1',{})).history.length,0);
});

const focused=(topics,detail='向量')=>({sourceMode:'focused',focusedUnits:[{path:'數學/高中二年級/第三冊/平面向量',detail,sub_topics:topics}]});
test('common quiz intersects both saved topic lists; questions, ordering and grading stay identical across slots',async()=>{
  const db=database();
  db.records.get('users/u1').gameSettings=focused(['向量內積','向量長度']);
  db.records.get('users/u2').gameSettings=focused(['向量內積','向量夾角']);
  const h=await setup(db),ctx=await V.prepare(db,'u2',h.inputs.u2,h.opts);
  assert.equal(ctx.subject,'數學');assert.equal(ctx.level,'高中二年級');
  assert.match(ctx.topic,/向量內積/);assert.doesNotMatch(ctx.topic,/向量長度|向量夾角/);
  const b=await V.commit(db,'u2',ctx,{q:'共同第一題',correct:'A',wrong:['B','C','D'],exp:'共同解析'},h.opts);
  const a=(await V.prepare(db,'u1',h.inputs.u1,h.opts)).pending;
  assert.equal(a.q,b.q);assert.deepEqual(a.opts,b.opts);assert.notEqual(a.id,b.id);
  assert.ok(!('answerIndex' in a)&&!('explanation' in b)&&!('scopeKey' in a));
  await h.answer('u1',a,'A');
  const second=await h.question('u1','共同第二題');await h.answer('u1',second,'A');
  const slow=await h.state('u2');assert.equal(slow.question.id,b.id);assert.equal(slow.review,null);
  const wrong=await h.answer('u2',b,'B');assert.equal(wrong.review.correct,false);assert.equal(wrong.review.explanation,'共同解析');
  const peerSecond=(await V.prepare(db,'u2',h.inputs.u2,h.opts)).pending;
  assert.equal(peerSecond.q,second.q);assert.deepEqual(peerSecond.opts,second.opts);
  assert.equal((await h.state('u1')).players[0].stamina,10);
  assert.equal((await h.state('u2')).players[1].stamina,3);
});
test('empty intersection generates easy shared foundations with identical questions and options',async()=>{
  const db=database();db.records.get('users/u1').gameSettings=focused(['向量長度']);db.records.get('users/u2').gameSettings=focused(['向量內積']);
  for(const uid of ['u1','u2'])db.records.get('users/'+uid).profile={educationLevel:'高中二年級'};
  const h=await setup(db),ctx=await V.prepare(db,'u1',h.inputs.u1,h.opts);
  assert.equal(ctx.subject,'數學');assert.equal(ctx.level,'高中一年級');assert.equal(ctx.difficulty,'easy');
  assert.match(ctx.topic,/共同基礎/);assert.doesNotMatch(ctx.topic,/向量長度|向量內積/);
  const a=await V.commit(db,'u1',ctx,{q:'共同基礎測試題',correct:'A',wrong:['B','C','D'],exp:'共同解析'},h.opts);
  const b=(await V.prepare(db,'u2',h.inputs.u2,h.opts)).pending;
  assert.equal(a.q,b.q);assert.deepEqual(a.opts,b.opts);assert.notEqual(a.id,b.id);
  assert.equal((await h.answer('u1',a)).review.correct,true);
  assert.equal((await h.answer('u2',b,'B')).review.correct,false);
});
test('simultaneous viewers wait for one shared generation and only the producer spends a generation receipt',async()=>{
  const h=await setup();let generated=0;const ratesBefore=[...h.db.records].filter(([k])=>k.startsWith('sparringRateLimits/')).length;
  const question=async uid=>{
    const c=await V.prepare(h.db,uid,h.inputs[uid],h.opts);
    if(c.pending)return c.pending;
    generated++;
    await new Promise(resolve=>setTimeout(resolve,25));
    return V.commit(h.db,uid,c,{q:'只產生一次的共同題',correct:'A',wrong:['B','C','D'],exp:'共同解析'},h.opts);
  };
  const [a,b]=await Promise.all([question('u1'),question('u2')]);
  assert.equal(generated,1);assert.equal(a.q,b.q);assert.deepEqual(a.opts,b.opts);
  assert.equal([...h.db.records].filter(([k])=>k.startsWith('sparringRateLimits/')).length,ratesBefore+1);
  await assert.rejects(h.answer('u2',a),/失效/);
});
test('failed generation releases the shared lease and wakes the other viewer without stale producer commit',async()=>{
  const h=await setup(),old=await V.prepare(h.db,'u1',h.inputs.u1,h.opts);
  const waiting=V.prepare(h.db,'u2',h.inputs.u2,{...h.opts,waitMs:20});
  await V.release(h.db,'u1',old,h.opts);const next=await waiting;
  assert.ok(next.leaseId);assert.notEqual(next.leaseId,old.leaseId);
  const parsed={q:'重新產生的共同題',correct:'A',wrong:['B','C','D'],exp:'解析'};
  await assert.rejects(V.commit(h.db,'u1',old,parsed,h.opts),/變更/);
  const b=await V.commit(h.db,'u2',next,parsed,h.opts),a=(await V.prepare(h.db,'u1',h.inputs.u1,h.opts)).pending;
  assert.equal(a.q,b.q);assert.deepEqual(a.opts,b.opts);
});
test('new round recomputes intersection while current shared questions survive either player editing scope',async()=>{
  const db=database();for(const uid of ['u1','u2'])db.records.get('users/'+uid).gameSettings=focused(['向量內積']);
  const h=await setup(db),q=await h.question('u1','fixed');
  db.records.get('users/u2').gameSettings=focused(['向量長度']);
  const same=(await V.prepare(db,'u2',h.inputs.u2,h.opts)).pending;assert.equal(same.q,q.q);
  await h.answer('u1',q);await h.answer('u1',await h.question('u1','second'));
  await h.answer('u2',same);await h.answer('u2',await h.question('u2','second'));
  await h.end('u1');assert.equal((await h.end('u2')).round,2);
  const next=await V.prepare(db,'u1',h.inputs.u1,h.opts);
  assert.equal(next.difficulty,'easy');assert.match(next.topic,/共同基礎/);
});
test('D1 separate instances atomically select one shared question and return identical ordered options',async()=>{
  const {setup:local}=require('./helpers/d1-db.cjs'),{D1Store}=require('../d1-store.cjs');
  const {db,gateway}=local(),other=new D1Store('A',{gateway,pollMs:50});
  for(const uid of ['u1','u2'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000},profile:{educationLevel:'高中二年級'},gameSettings:focused(['向量內積'])});
  const h=await setup(db);let generated=0;
  const next=async(store,uid)=>{
    const ctx=await V.prepare(store,uid,h.inputs[uid],{...h.opts,waitMs:25});if(ctx.pending)return ctx.pending;
    generated++;await new Promise(resolve=>setTimeout(resolve,25));
    return V.commit(store,uid,ctx,{q:'D1 共同題目',correct:'A',wrong:['B','C','D'],exp:'D1 解析'},h.opts);
  };
  const [a,b]=await Promise.all([next(db,'u1'),next(other,'u2')]);
  assert.equal(generated,1);assert.equal(a.q,b.q);assert.deepEqual(a.opts,b.opts);
  const [right,wrong]=await Promise.all([h.answer('u1',a),V.answer(other,'u2',{...h.inputs.u2,round:1,questionId:b.id,choice:b.opts.indexOf('B')},h.opts)]);
  assert.equal(right.review.correct,true);assert.equal(wrong.review.correct,false);
});

test('prefetch shares exactly one future slot while first question and private answers stay untouched',async()=>{
  const h=await setup();
  const generationCount=()=>['u1','u2'].reduce((n,uid)=>n+(h.db.records.get('sparringRateLimits/'+require('node:crypto').createHash('sha256').update(JSON.stringify([uid,'quiz-generate'])).digest('hex'))?.count||0),0);
  const baseline= generationCount();
  const a=await h.question('u1','first'),b=await h.question('u2','first');
  const payload=uid=>({...h.inputs[uid],prefetchRound:1});
  const [x,y]=await Promise.all(['u1','u2'].map(uid=>V.prepare(h.db,uid,payload(uid),h.opts)));
  assert.equal([x,y].filter(v=>v.leaseId).length,1);
  const producer=x.leaseId?'u1':'u2',ctx=x.leaseId?x:y,other=x.leaseId?y:x;
  assert.deepEqual(other.pending,{preloaded:false});
  assert.equal(ctx.slot,1);assert.equal(ctx.prefetch,true);assert.ok(ctx.history.includes(a.q));
  assert.equal((await h.state('u1')).question.id,a.id);
  assert.equal((await h.state('u2')).question.id,b.id);
  // One player submits while the same player's prefetch is still running.
  const first=producer==='u1'?a:b;
  await h.answer(producer,first);
  const waiting=V.prepare(h.db,producer,h.inputs[producer],{...h.opts,waitMs:20});
  const ack=await V.commit(h.db,producer,ctx,{q:'預載第二題',correct:'A',wrong:['B','C','D'],exp:'解析'},h.opts);
  assert.deepEqual(ack,{preloaded:true});
  const next=(await waiting).pending;
  const peer=producer==='u1'?'u2':'u1',peerFirst=peer==='u1'?a:b;
  assert.equal((await h.state(peer)).question.id,peerFirst.id);
  await assert.rejects(h.answer(peer,next),/失效/);
  assert.deepEqual((await V.prepare(h.db,peer,payload(peer),h.opts)).pending,{preloaded:true});
  await h.answer(peer,peerFirst,'B');
  const peerNext=(await V.prepare(h.db,peer,h.inputs[peer],h.opts)).pending;
  assert.equal(next.q,peerNext.q);assert.deepEqual(next.opts,peerNext.opts);assert.notEqual(next.id,peerNext.id);
  assert.ok(!('answerIndex' in next)&&!('explanation' in next));
  assert.equal(generationCount()-baseline,2,'only two shared quiz generations; room and invitation rate counters are unrelated');
});
test('failed prefetch releases only its own lease; stale round cannot generate or overwrite a new question',async()=>{
  const h=await setup();
  await assert.rejects(V.prepare(h.db,'u1',{...h.inputs.u1,prefetchRound:1},h.opts),/變更/);
  const a=await h.question('u1','first'),ctx=await V.prepare(h.db,'u1',{...h.inputs.u1,prefetchRound:1},h.opts);
  await V.release(h.db,'u1',ctx,h.opts);
  assert.equal((await h.state('u1')).question.id,a.id);
  await h.answer('u1',a);
  const next=await h.question('u1','second');
  await assert.rejects(V.commit(h.db,'u1',ctx,{q:'late',correct:'A',wrong:['B','C','D'],exp:'解析'},h.opts),/變更/);
  assert.equal((await h.state('u1')).question.id,next.id);
  await h.answer('u1',next);
  await h.answer('u2',await h.question('u2','first'));
  await h.answer('u2',await h.question('u2','second'));
  await h.end('u1');await h.end('u2');
  await assert.rejects(V.prepare(h.db,'u2',{...h.inputs.u2,prefetchRound:1},h.opts),/變更/);
  const fresh=await h.question('u2','round-two');
  assert.equal((await h.state('u2')).question.id,fresh.id);
});

test('draw from both actual signed solo buffers, share the same slots and skip AI until exhausted',async()=>{
  const Buffers=require('../sparring-question-buffer.cjs'),Receipt=require('../solo-question-receipt.cjs');
  const key=Buffer.from('fixture-only-sparring-buffer-key');
  const h=await setup();
  const parsed=label=>({q:'Buffer question '+label,correct:'A',wrong:['B','C','D'],exp:'Explanation '+label,subject:'數學',sub_topic:'整數',difficulty:'easy'});
  const item=(uid,label)=>{const q=parsed(label);return {proof:Receipt.issue(uid,q,{difficulty:q.difficulty},key),question:q.q,options:['B','A','D','C']};};
  const publish=(uid,items)=>Buffers.publish(h.db,uid,{roomId:h.room.id,seatId:h.inputs[uid].seatId,items},{...h.opts,verifyProof:(owner,body)=>Receipt.read(owner,body,key)});
  // The foreign signature, altered stem and duplicate cannot populate either queue.
  const altered={...item('u1','altered'),question:'Tampered question'};
  assert.deepEqual(await publish('u1',[item('u1','A'),item('u1','A'),item('u2','foreign'),altered]),{accepted:1});
  assert.deepEqual(await publish('u2',[item('u2','B')]),{accepted:1});
  await assert.rejects(Buffers.publish(h.db,'u3',{roomId:h.room.id,seatId:h.inputs.u1.seatId,items:[]},h.opts),/席位/);
  const [a,b]=await Promise.all(['u1','u2'].map(uid=>V.prepare(h.db,uid,h.inputs[uid],h.opts)));
  assert.ok(a.pending&&b.pending&&!a.leaseId&&!b.leaseId);
  assert.equal(a.pending.q,b.pending.q);assert.deepEqual(a.pending.opts,b.pending.opts);
  assert.notEqual(a.pending.id,b.pending.id);assert.ok(!('answerIndex' in a.pending)&&!('explanation' in a.pending));
  const prefetch=await V.prepare(h.db,'u1',{...h.inputs.u1,prefetchRound:1},h.opts);
  assert.deepEqual(prefetch.pending,{preloaded:true});
  assert.equal((await h.state('u1')).question.id,a.pending.id);
  await h.answer('u1',a.pending);await h.answer('u2',b.pending,'B');
  const [a2,b2]=await Promise.all(['u1','u2'].map(uid=>V.prepare(h.db,uid,h.inputs[uid],h.opts)));
  assert.equal(a2.pending.q,b2.pending.q);assert.deepEqual(a2.pending.opts,b2.pending.opts);
  assert.deepEqual(new Set([a.pending.q,a2.pending.q]),new Set([parsed('A').q,parsed('B').q]));
  assert.equal([...h.db.records.keys()].filter(k=>['u1','u2'].some(uid=>k==='sparringRateLimits/'+require('node:crypto').createHash('sha256').update(JSON.stringify([uid,'quiz-generate'])).digest('hex'))).length,0);
  assert.equal((await h.answer('u1',a2.pending)).review.correct,true);
  assert.equal((await h.answer('u2',b2.pending,'B')).review.correct,false);
  await h.end('u1');await h.end('u2');
  const fallback=await V.prepare(h.db,'u1',h.inputs.u1,h.opts);
  assert.ok(fallback.leaseId&&!fallback.pending,'no buffered stem can be reused in later rounds');
  await assert.rejects(V.commit(h.db,'u1',fallback,parsed('A'),h.opts),/重複/);
  await V.release(h.db,'u1',fallback,h.opts);
});
test('buffer bank IDs resolve only from the saved bank; stale scopes cannot enter shared draw',async()=>{
  const B=require('../sparring-question-buffer.cjs');
  const db=database();
  const row={id:'bank-a',q:'Bank question',correct:'A',wrong:['B','C','D'],exp:'Trusted solution',subject:'數學',difficulty:'easy'};
  db.records.get('users/u1').gameSettings={sourceMode:'bank',source:'math/a.json'};
  const h=await setup(db);
  const bank={load(source){assert.equal(source,'math/a.json');return {questions:[row]};}};
  assert.deepEqual(await B.publish(db,'u1',{roomId:h.room.id,seatId:h.inputs.u1.seatId,items:[{bankQuestionId:'wrong-id'},{bankQuestionId:'bank-a',answerIndex:3,exp:'forged'}]},{...h.opts,bank}),{accepted:1});
  const saved=db.records.get(B.COLLECTION+'/u1');
  assert.equal(saved.items[0].exp,'Trusted solution');assert.equal(saved.items[0].correct,'A');
  db.records.get('users/u1').gameSettings={sourceMode:'random'};
  const q=await V.prepare(db,'u2',h.inputs.u2,h.opts);
  assert.ok(q.leaseId&&!q.pending,'outdated buffer scope cannot be used');
  await V.release(db,'u2',q,h.opts);
});


test('new personal L1 proof cannot enter shared sparring buffer; reviewed and legacy proofs still work',()=>{
  const Buffers=require('../sparring-question-buffer.cjs'),Receipt=require('../solo-question-receipt.cjs');
  const key=Buffer.from('fixture-only-focused-risk-key');
  const user={gameSettings:{sourceMode:'random'},profile:{educationLevel:'高中二年級'}};
  function item(label,focusedReviewLevel){
    const q={q:'請選出適當答案 '+label,correct:'甲',wrong:['乙','丙','丁'],exp:'依題意，答案為甲。',subject:'數學',sub_topic:'向量',difficulty:'medium'};
    return {proof:Receipt.issue('u1',q,{difficulty:'medium',focusedReviewLevel},key),question:q.q,options:['乙','甲','丁','丙']};
  }
  const items=[item('快速題',1),item('審查題',2),item('深度題',3),item('舊題',undefined)];
  assert.equal(Receipt.read('u1',items[0],key).focusedReviewLevel,1);
  const result=Buffers.decode('u1',user,items,{verifyProof:(uid,body)=>Receipt.read(uid,body,key)});
  assert.equal(result.length,3);assert.ok(!result.some(q=>q.q.includes('快速題')));
  assert.ok(result.some(q=>q.q.includes('舊題')));
});
