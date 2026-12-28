const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../public/cultivation/realm-guidance.js');
const Gate=require('../realm-dungeon-gate.cjs'),R=require('../public/cultivation/quest-rules.js');
const options={uid:'a',owner:'a',fresh:true};
const row=(id,metric='solo')=>({id,metric,title:id,destination:'solo',current:0,target:1,locked:false});
function snap({earned=20,reserve=1,missing=[],ready=earned>=20&&!missing.length,needsSeat=false,currentId='path-qi-five',targetId='path-foundation',score=20,rows=missing}={}){
 return {pathRows:rows,realmGate:{currentId,earned,reserve,next:{id:targetId,realm:'築基',score,missingTasks:missing.map(q=>({id:q.id,title:q.title})),needsSeat,ready}}};
}
const select=(s,opts={})=>G.select(s,{...options,...opts});
test('actual server gate releases 19 effective + 1 legacy reserve without a manual reminder',()=>{
 const user={stats:{totalScore:19,totalCorrect:1,realmDungeonGateV1:{manualPromotion:true,highestScore:0,reserve:1}},questProgress:{totals:{weaponUpgrade:3}}};
 const snapshot={...R.view(user),realmGate:Gate.status(user.stats,{}, {},false,{user})};
 assert.equal(snapshot.realmGate.earned,20);
 assert.equal(snapshot.realmGate.currentId,'path-foundation');
 assert.equal(snapshot.realmGate.reserve,0);
 assert.equal(select(snapshot).kind,'normal');
 assert.equal(select(snapshot).ready,false);
 assert.ok(snapshot.pathRows.some(q=>q.complete&&!q.claimed));
});

test('normal, tasks complete before score, capped with old realm task, ready and processing',()=>{
 const xp=row('xp','score'),old=row('old');
 assert.equal(select(snap({earned:19,reserve:0,missing:[xp,old]})).kind,'normal');
 assert.equal(select(snap({earned:19,reserve:0,missing:[xp]})).kind,'tasks-complete');
 const capped=select(snap({missing:[old]}));
 assert.equal(capped.kind,'capped');assert.equal(capped.missingTasks[0].id,'old');
 assert.equal(select(snap()).kind,'ready');
 assert.equal(select(snap(),{promoting:true}).kind,'promoting');
 assert.equal(select(snap(),{promoting:true}).ready,false);
});
test('immortal seat blocks at 1920, max stops, absent and inconsistent data fail closed',()=>{
 const s=snap({earned:1920,reserve:0,score:1920,targetId:'path-immortal',needsSeat:true,ready:false});
 assert.equal(select(s).kind,'capped');assert.equal(select(s).needsSeat,true);
 assert.equal(select({...s,realmGate:{...s.realmGate,next:null}}).kind,'max');
 assert.equal(select(snap(),{fresh:false}).kind,'unknown');
 assert.equal(select(snap(),{uid:'b'}).kind,'unknown');
 assert.equal(select(null).kind,'unknown');
 assert.equal(select(snap({earned:19,ready:true})).kind,'unknown');
 assert.equal(select(snap({missing:[row('old')],rows:[]})).kind,'unknown');
});
test('reserve alone is not full, missing score tasks do not fabricate task reminders',()=>{
 const xp=row('xp','score');
 const a=select(snap({earned:18,reserve:1,missing:[xp]}));
 assert.equal(a.full,false);assert.equal(a.kind,'tasks-complete');
 assert.deepEqual(G.candidates(a,select(snap())).map(e=>e.type),['ready']);
});
test('reminders queue by account and realm, survive reload, acknowledge only on safe presentation',()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};
 const old=row('old'),before=select(snap({earned:19,reserve:0,missing:[old]})),full=select(snap({missing:[old]})),ready=select(snap());
 let l=G.ledger({storage});
 l.update('a',null,before);l.update('a',before,full);l.update('a',full,ready);
 assert.equal(l.peek('a',ready,false),null);
 assert.equal(l.peek('b',ready,true),null);
 const e=l.peek('a',ready,true);assert.equal(e.type,'ready');
 assert.equal(l.acknowledge('a',ready,e.id,false),false);
 l=G.ledger({storage});assert.equal(l.peek('a',ready,true).id,e.id);
 assert.equal(l.acknowledge('a',ready,e.id,true),true);
 l.update('a',full,ready);assert.equal(l.peek('a',ready,true),null);
 l=G.ledger({storage});l.update('a',null,ready);assert.equal(l.peek('a',ready,true),null);
 const next=select(snap({currentId:'path-foundation',targetId:'path-golden',earned:80,score:80}));
 l.update('a',ready,next);assert.equal(l.peek('a',next,true).type,'ready');
});
test('stale task reminder is suppressed when task becomes incomplete again; unsafe storage falls back to memory',()=>{
 const l=G.ledger({storage:{getItem(){throw Error('denied')},setItem(){throw Error('denied')}}});
 const q=row('q'),a=select(snap({earned:18,reserve:0,missing:[q]})),b=select(snap({earned:18,reserve:0,missing:[]}));
 l.update('a',a,b);assert.equal(l.peek('a',b,true).type,'task');
 l.update('a',b,a);assert.equal(l.peek('a',a,true),null);
});
