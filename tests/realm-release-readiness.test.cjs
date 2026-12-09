'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../public/cultivation/quest-rules.js'),G=require('../public/cultivation/realm-guidance.js'),S=require('../realm-reminder-state.cjs'),Gate=require('../realm-dungeon-gate.cjs');
const from='path-qi-five',to='path-foundation',scope=JSON.stringify([from,to]),id=(type,task='')=>JSON.stringify([scope,type,task]);
const row={id:'path-first-answer',metric:'solo',complete:true,locked:false,claimed:false};
const view={realmGate:{currentId:from,earned:20,reserve:1,next:{id:to,realm:'築基',score:20,ready:true,missingTasks:[]}},pathRows:[row]};
test('server reminder acknowledgements validate scope and suppress already completed lower priorities',()=>{
 const a=S.acknowledge([],id('ready'),view);assert.equal(a.accepted,true);assert.ok(a.seen.includes(id('capped')));assert.ok(a.seen.includes(id('task',row.id)));
 assert.deepEqual(S.acknowledge(a.seen,id('ready'),view),a);
 assert.equal(S.acknowledge([],id('task','path-weapon-dungeon-first'),view).accepted,false);
 assert.equal(S.acknowledge([],id('ready'),{...view,realmGate:{...view.realmGate,next:{...view.realmGate.next,ready:false}}}).accepted,false);
 assert.deepEqual(S.normalize(['invalid',id('ready'),id('ready')]),[id('ready')]);
 const stored=R.normalizeState({realmReminderSeen:a.seen});assert.deepEqual(stored.realmReminderSeen,a.seen);
 const client=G.ledger(),state=G.select(view,{uid:'b',owner:'b',fresh:true});client.update('b',null,state);assert.equal(client.peek('b',state,true).type,'ready');
 client.mergeSeen('b',a.seen);assert.equal(client.peek('b',state,true),null);
 client.update('c',null,state);assert.equal(client.peek('c',state,true).type,'ready');
});
test('all major gates preserve banked cultivation and require explicit correct target; true immortal additionally requires seat',()=>{
 const realms=R.PATH_REALMS,claimed={pathClaimed:R.PATH.map(q=>q.id)};
 for(let i=1;i<realms.length;i++){
  const prev=realms[i-1],next=realms[i],threshold=i===realms.length-1?1920:next.score;
  const stats={totalScore:threshold-1,realmDungeonGateV1:{manualPromotion:true,highestScore:prev.score,reserve:1}};
  assert.equal(Gate.promote(stats,claimed,prev.id,true),null);
  if(next.id==='path-immortal')assert.equal(Gate.promote(stats,claimed,next.id,false),null);
  const p=Gate.promote(stats,claimed,next.id,true);assert.ok(p,next.id);assert.equal(p.score+p.state.reserve,threshold);
  const after={totalScore:p.score,realmDungeonGateV1:p.state,...(p.immortal?{realmPathImmortalReady:true}:{})};
  assert.equal(Gate.promote(after,claimed,next.id,true),null);
 }
});
