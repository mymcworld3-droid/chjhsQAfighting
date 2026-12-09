'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../public/cultivation/realm-guidance.js');
const P=require('../public/cultivation/daily-meditation-rewards.js');
const a={kind:'normal',currentId:'qi',targetId:'foundation',missingTasks:[{id:'upgrade',metric:'weaponUpgrade'}],full:false};
const b={...a,kind:'tasks-complete',missingTasks:[]};
const c={...a,kind:'capped',full:true};
const d={...b,kind:'ready',full:true,targetRealm:'築基'};
test('authoritative missing-task baseline survives reconnect and does not manufacture initial completion',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 let l=G.ledger({storage});
 l.update('a',null,a);assert.equal(l.peek('a',a,true),null);
 l=G.ledger({storage});l.update('a',null,b);assert.equal(l.peek('a',b,true).type,'task');
 l.update('b',null,b);assert.equal(l.peek('b',b,true),null);
 const e=l.peek('a',b,true);assert.equal(l.acknowledge('a',b,e.id,false),false);
 l=G.ledger({storage});assert.equal(l.peek('a',b,true).id,e.id);
});
test('ready wins over capped and completed task; acknowledgement consumes lower notices for same gate',()=>{
 const l=G.ledger();l.update('a',null,a);l.update('a',a,c);l.update('a',c,d);
 const e=l.peek('a',d,true);assert.equal(e.type,'ready');assert.equal(l.acknowledge('a',d,e.id,true),true);
 assert.equal(l.peek('a',d,true),null);
});
test('copy distinguishes task, capped, immortal seat and confirmed ready; never derives rewards',()=>{
 assert.equal(P.guidanceCopy({type:'task'},a).title,'仙道任務完成');
 assert.equal(P.guidanceCopy({type:'capped'},c).action,'查看仙道任務');
 assert.equal(P.guidanceCopy({type:'capped'},{...c,needsSeat:true}).action,'查看仙位條件');
 assert.equal(P.guidanceCopy({type:'ready'},d).action,'前往晉升');
 assert.equal(P.guidanceCopy(null,d),null);
});
