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
    return V.commit(db,uid,context,{q:'Question '+label,correct:'A',wrong:['B','C','D'],exp:'Explanation '+label},opts);
  };
  const answer=(uid,q,choice='A',round=1)=>V.answer(db,uid,{...inputs[uid],round,questionId:q.id,choice:q.opts.indexOf(choice)},opts);
  const end=(uid,round=1)=>V.end(db,uid,{...inputs[uid],round},opts);
  return {db,run,room,inputs,opts,state,question,answer,end,set:v=>t=v};
}
test('B7 simultaneous independent questions and first completion; cap, correct/wrong, full second action window',async()=>{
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
  await assert.rejects(V.commit(h.db,'u2',other,parsed,h.opts));
  h.db.records.get('users/u2').profile.educationLevel='高中一年級';
  await assert.rejects(V.commit(h.db,'u2',other,{...parsed,q:'different'},h.opts));
  await V.release(h.db,'u2',other,h.opts);
  const updated=await V.prepare(h.db,'u2',h.inputs.u2,h.opts);assert.equal(updated.level,'高中一年級');
});
test('B7 source mode uses saved bank scope, realtime and cancelled match denied',async()=>{
  const h=await setup();h.db.records.get('users/u1').gameSettings={sourceMode:'bank',source:'數學/test.json'};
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
  assert.ok(!JSON.stringify(s).includes(b.q));assert.ok(!('answerIndex' in s.battle.question));
  assert.ok(!('seed' in s.battle)&&!('powerSnapshots' in s.battle));
  const answered=await h.answer('u1',a);
  assert.equal(answered.battle.actors[0].stamina,6);assert.equal(answered.battle.review.questionId,a.id);
  assert.equal((await h.state('u2')).battle.review,null);
  const draft=h.db.records.get(S.COLLECTIONS.matches+'/'+h.room.matchId);
  assert.deepEqual(draft.actors,[]);assert.equal(draft.clocks,null);assert.equal(draft.status,'pending');
});
