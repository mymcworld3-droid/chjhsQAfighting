const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const G=require('../public/cultivation/realm-guidance.js'),R=require('../public/cultivation/quest-rules.js'),Gate=require('../realm-dungeon-gate.cjs');
const source=fs.readFileSync(require.resolve('../public/cultivation/quest-system.js'),'utf8');
const opts={uid:'a',owner:'a',fresh:true};
function snapshot(score,highest=0,reserve=0,extra={}){
 const user={stats:{totalScore:score,realmDungeonGateV1:{manualPromotion:true,highestScore:highest,reserve},...extra.stats},questProgress:extra.progress};
 return {...R.view(user,{},undefined,null,extra.pointer,false,extra.weapons||0),realmGate:Gate.status(user.stats,{},extra.pointer||{},false,{user,weaponLevelFive:extra.weapons||0})};
}
test('all 26 live catalog tasks have exactly their own destination; no invented stage or difficulty',()=>{
 const map={score:'solo',solo:'solo',trialStage:'trial',weaponUpgrade:'weaponTraining',weaponLevelFive:'weaponTraining',weaponDungeonClear:'weaponDungeon'};
 assert.equal(R.PATH.length,26);
 const rows=R.PATH.map(q=>({...q,current:0,locked:false,realmLocked:false,claimed:false,complete:false,realmStage:R.PATH_STAGE[q.id].id}));
 const active=G.activeTasks({pathRows:rows},{kind:'normal'});
 assert.equal(active.length,26);
 for(const q of active)assert.equal(q.destination,map[q.metric]);
 assert.deepEqual(G.taskDestinations(active),['solo','trial','weaponDungeon','weaponTraining']);
 assert.deepEqual(active.filter(q=>q.metric==='trialStage').map(q=>q.target),[1,5,10]);
 assert.deepEqual(active.filter(q=>q.metric==='weaponDungeonClear').map(q=>q.target),[1,3,6,10,15,21,28]);
});
test('actual early realm excludes future unlocked previews, supports early objectives and removes achieved but unclaimed',()=>{
 const s=snapshot(0),state=G.select(s,opts);
 assert.equal(state.kind,'normal');
 const tasks=G.activeTasks(s,state);
 assert.ok(tasks.some(q=>q.id==='path-meditation'));
 assert.ok(tasks.some(q=>q.id==='path-first-answer'));
 assert.ok(!tasks.some(q=>q.destination==='weaponDungeon'||q.destination==='trial'));
 const complete=snapshot(19,0,1,{stats:{totalCorrect:1},progress:{totals:{weaponUpgrade:3}}});
 const result=G.activeTasks(complete,G.select(complete,opts));
 assert.equal(result.length,0);
 assert.deepEqual(G.activeTasks(s,G.select(s,{...opts,fresh:false})),[]);
 assert.deepEqual(G.activeTasks(s,G.select(s,{...opts,uid:'b'})),[]);
});
test('unlocked older realm requirements and partial progress remain visible, malformed and completed rows do not',()=>{
 const base={id:'x',title:'x',current:1,target:3,locked:false,realmLocked:false,complete:false,claimed:false,destination:'weaponDungeon',metric:'weaponDungeonClear',realmStage:'path-foundation'};
 const rows=[base,{...base,id:'complete',complete:true},{...base,id:'locked',locked:true},{...base,id:'wrong',destination:'trial'},{...base,id:'done',claimed:true},{...base,id:'bad',current:3}];
 assert.deepEqual(G.activeTasks({pathRows:rows},{kind:'capped'}).map(q=>q.id),['x']);
});
test('actual navigation distinguishes free questions, trial, weapon training and dungeon atlas',()=>{
 const calls=[],window={startFreeQuizFlow:()=>calls.push('solo'),startQuizFlow:()=>calls.push('trial'),openWeaponTraining:()=>calls.push('weaponTraining'),openWeaponDungeons:()=>calls.push('weaponDungeon')};
 const ctx={window,status:()=>{}};
 vm.runInNewContext(source.slice(source.indexOf('  function go('),source.indexOf('  function mount()'))+'\nthis.go=go;',ctx);
 for(const id of ['solo','trial','weaponTraining','weaponDungeon'])ctx.go(id);
 assert.deepEqual(calls,['solo','trial','weaponTraining','weaponDungeon']);
 delete window.startFreeQuizFlow;ctx.go('solo');assert.equal(calls.length,4,'unavailable free quiz must not open trial instead');
});
