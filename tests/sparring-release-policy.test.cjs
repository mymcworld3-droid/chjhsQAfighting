'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../sparring-release-policy.cjs');
const {spawnSync}=require('node:child_process');
const cfg={SPARRING_RELEASE_MODE:'pilot',GAME_DATA_BACKEND:'d1',SPARRING_PILOT_UIDS:'u1,u2'};
test('R0 production pilot is default dark and rejects incorrect backend, missing or duplicate identities',()=>{
  for(const env of [{},{...cfg,GAME_DATA_BACKEND:'firestore'},{...cfg,SPARRING_RELEASE_MODE:'public'},{...cfg,SPARRING_PILOT_UIDS:'u1'},{...cfg,SPARRING_PILOT_UIDS:'u1,u1'},{...cfg,SPARRING_PILOT_UIDS:'u1,a/b'}])assert.equal(P.config(env).enabled,false);
  const p=P.createPolicy(P.config(cfg));p.guard({isD1:true,role:'A'},'u1');
  assert.throws(()=>p.guard({isD1:true,role:'A'},'u3'),e=>e.status===403);
  assert.throws(()=>p.guard({isD1:true,role:'C'},'u1'),e=>e.status===503);
  assert.throws(()=>p.guard({},'u1'),e=>e.status===503);
  assert.throws(()=>p.settings({format:'1v1',powerMode:'free'}),e=>e.status===409);
  assert.throws(()=>p.settings({format:'2v2',powerMode:'fair'}),e=>e.status===409);
  assert.throws(()=>p.room({settings:{format:'1v1',powerMode:'fair'},members:[{uid:'u1'},{uid:'u3'}]}),e=>e.status===403);
});
test('R0 default capability is dark before auth or repository',async()=>{
  let calls=0;const res={set(){},json(v){this.body=v;}};
  await require('../sparring-room-api.cjs').createCapabilitiesHandler({verify:async()=>{calls++;},resolveA:()=>{calls++;}})({},res);
  assert.deepEqual(res.body,{enabled:false,powerModes:[]});assert.equal(calls,0);
});
test('R0 pilot real D1 rejects free rooms and direct non-pilot battle/quiz access; capabilities auth-bound',()=>{
  const script=`
const assert=require('node:assert/strict');
const R=require('./sparring-room-service.cjs'),S=require('./sparring-contract.cjs'),V=require('./sparring-realtime-service.cjs'),Q=require('./sparring-quiz-service.cjs');
const {setup}=require('./tests/helpers/d1-db.cjs');
const {db}=setup();const at=2000000000000;
const run=(uid,action,extra={})=>R.perform(db,uid,{action,operationId:'r0-operation-'+(++serial),...extra},{now:()=>at});
let serial=0;
(async()=>{
assert.equal(S.ENABLED,true);
for(const uid of ['u1','u2','u3'])await db.doc('users/'+uid).set({uid,stats:{attack:200,maxHp:1000}});
await assert.rejects(run('u3','create'),e=>e.status===403);
await assert.rejects(run('u1','create',{settings:{powerMode:'free'}}),e=>e.status===409);
await assert.rejects(run('u1','quick',{settings:{powerMode:'free'}}),e=>e.status===409);
const a=(await run('u1','create',{settings:{battleMode:'realtime'}})).room;
await assert.rejects(run('u3','join',{code:a.code}),e=>e.status===403);
await assert.rejects(run('u1','invite',{roomId:a.id,targetUid:'u3'}),e=>e.status===403);
const b=(await run('u2','join',{code:a.code})).room;
const status=uid=>R.perform(db,uid,{action:'status'},{now:()=>at});
const host=(await status('u1')).room;
await assert.rejects(run('u1','set-settings',{roomId:a.id,seatId:host.seatId,expectedRevision:host.revision,settings:{...host.settings,powerMode:'free'}}),e=>e.status===409);
for(const uid of ['u1','u2']){const r=(await status(uid)).room;await run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});}
const ready=(await status('u1')).room;
const started=(await run('u1','start',{roomId:a.id,seatId:ready.seatId,expectedRevision:ready.revision})).room;
const input={matchId:started.matchId,seatId:ready.seatId},clock=()=>at;
assert.equal((await V.state(db,'u1',input,{clock})).actors[0].maxHp,2000);
await assert.rejects(V.state(db,'u3',input,{clock}),e=>e.status===403);
await assert.rejects(Q.prepare(db,'u3',input,{clock}),e=>e.status===403);
const matchRef=db.doc(S.COLLECTIONS.matches+'/'+input.matchId),match=(await matchRef.get()).data();
await matchRef.set({...match,settings:{...match.settings,powerMode:'free'}});
await assert.rejects(V.state(db,'u1',input,{clock}),e=>e.status===403);
const Cap=require('./sparring-room-api.cjs').createCapabilitiesHandler;
for(const uid of ['u1','u3']){const res={set(){},json(v){this.body=v;}};await Cap({resolveA:()=>({db}),verify:async()=>uid})({},res);assert.equal(res.body.enabled,uid==='u1');}
console.log('R0 production pilot D1 guard verified');
})().catch(e=>{console.error(e);process.exitCode=1});
`;
  const r=spawnSync(process.execPath,['-e',script],{cwd:require('node:path').join(__dirname,'..'),env:{...process.env,...cfg},encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stderr||r.stdout);assert.match(r.stdout,/R0 production pilot D1 guard verified/);
});
test('R0 all sparring collections and tactical manual direct writes are fenced from ordinary browser accounts',()=>{
  const D=require('../d1-browser-api.cjs'),R=require('../sparring-room-service.cjs');
  for(const col of Object.values(R.COLLECTIONS))for(const admin of [false,true]){
    const path=col+'/sample';
    assert.equal(D.mayRead({role:'A',path,uid:'u1',admin}),false,path);
    assert.throws(()=>D.authorizeWrite({role:'A',path,before:null,after:{},operation:{type:'set'},context:{uid:'u1',admin,decoded:{}}}),e=>e.status===403,path);
  }
  assert.throws(()=>D.authorizeWrite({role:'A',path:'tacticalManuals/u1',before:null,after:{books:{}},operation:{type:'set'},context:{uid:'u1',admin:false,decoded:{}}}),e=>e.status===403);
});
