const test=require('node:test'),assert=require('node:assert/strict');
const {selectTrialFloor,retiredStoryRoom}=require('../tactical-combat-api.cjs').__test;
test('tower selects only unlocked integer floors without changing frontier',()=>{
 const progress={stage:8,best:7};
 assert.equal(selectTrialFloor(progress,undefined),8);
 assert.equal(selectTrialFloor(progress,1),1);
 assert.equal(selectTrialFloor(progress,8),8);
 for(const n of [0,9,1.5,'2',NaN,Infinity])assert.throws(()=>selectTrialFloor(progress,n));
 assert.deepEqual(progress,{stage:8,best:7});
});
test('only old story trial rooms require migration',()=>{
 assert.equal(retiredStoryRoom({mode:'pve',moyuanPending:true}),true);
 assert.equal(retiredStoryRoom({mode:'pve',objective:{stage5Rescue:true}}),true);
 assert.equal(retiredStoryRoom({mode:'pve',storyRestoredV1:true,moyuanPending:true}),false);
 assert.equal(retiredStoryRoom({mode:'pve',storyRestoredV1:true,objective:{stage5Rescue:true}}),false);
 assert.equal(retiredStoryRoom({mode:'pve',objective:{type:'boss'}}),false);
 assert.equal(retiredStoryRoom({mode:'pve',weaponDungeon:{},moyuanPending:true}),false);
});

const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
const seed='0123456789abcdef0123456789abcdef';
test('server refuses locked floors, permits replay, preserves frontier and settles only once',async()=>{
 const db=database(),now=Date.now(),key=api.PLAYERS+'/u1';
 db.records.set(key,{trial:{version:1,seed,stage:4,best:3}});
 await assert.rejects(api.start(db,'u1',{mode:'pve',trialFloor:5},now),/尚未解鎖/);
 const replay=await api.start(db,'u1',{mode:'pve',trialFloor:1},now);
 assert.equal(replay.trial.stage,1);
 assert.equal(db.records.get(key).trial.stage,4);
 assert.equal((await api.towerState(db,'u1')).active.floor,1);
 await assert.rejects(api.start(db,'u1',{mode:'pve',trialFloor:4},now),/進行中/);
 const raw=db.records.get(api.ROOMS+'/'+replay.id);
 Object.assign(raw,{status:'finished',winner:'player',finishReason:'objective'});
 Object.assign(raw.actors[0],{answered:1,correct:1});
 await db.runTransaction(async tx=>{await api.settle(tx,db,raw);tx.set(db.collection(api.ROOMS).doc(raw.id),raw);});
 assert.equal(db.records.get('users/u1').stats.gold,0);
 assert.equal(db.records.get(key).trial.best,3);
 const next=await api.start(db,'u1',{mode:'pve',trialFloor:4},now);
 assert.equal(next.trial.stage,4);
 assert.notEqual(next.moyuanFirstRound,true);
 assert.equal(next.objective.stage5Rescue,undefined);
});
test('legacy suspended story is replaced without resetting progress or rewarding the retired room',async()=>{
 const db=database(),now=Date.now(),key=api.PLAYERS+'/u1';
 db.records.set(key,{trial:{version:1,seed,stage:4,best:3}});
 const old=await api.start(db,'u1',{mode:'pve',trialFloor:4},now);
 const raw=db.records.get(api.ROOMS+'/'+old.id);
 raw.moyuanPending=true;raw.moyuanFirstRound=true;
 const before=(await api.towerState(db,'u1')).active;
 assert.equal(before.restart,true);
 const normal=await api.start(db,'u1',{mode:'pve',trialFloor:4},now);
 assert.notEqual(normal.id,old.id);assert.notEqual(normal.moyuanPending,true);
 assert.equal(db.records.get(key).trial.best,3);
 assert.equal(db.records.get(api.ROOMS+'/'+old.id).finishReason,'story-retired');
 assert.equal(db.records.get('users/u1').stats.gold,0);
});
test('restored story HTTP endpoints reject requests without an authenticated story reservation',async()=>{
 const routes={};require('../tactical-combat-api.cjs')({get(){},post(p,fn){routes[p]=fn;}},{resolve:()=>({db:database()}),verify:async()=> 'u1'});
 for(const action of ['begin','round','complete']){
   const res={statusCode:200,set(){},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}};
   await routes['/api/tactical/moyuan/'+action]({body:{}},res);
   assert.equal(res.statusCode,action==='begin'?403:409);
 }
});

test('old formal story URLs return to the game without booting a story player',()=>{
 const fs=require('node:fs'),path=require('node:path');
 for(const name of ['trial-moyuan.html','trial-shen.html']){
  const html=fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
  assert.match(html,/http-equiv="refresh"/);assert.doesNotMatch(html,/<script/);
 }
});

test('tower selector is a gameplay subview and not a modal',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.join(__dirname,'../public/cultivation/tower-floor-menu.js'),'utf8');
 assert.match(src,/querySelector\('#page-gameplay \.gameplay-shell'\)/);
 assert.match(src,/createElement\('section'\)/);
 assert.match(src,/host\.append\(panel\)/);
 assert.match(src,/data-sect-back-source=\\?"local\\?"/);
 assert.doesNotMatch(src,/showModal\(|::backdrop|createElement\('dialog'\)/);
});

test('tower uses a unified expedition scene and accessible floor path',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
 const src=read('cultivation/tower-floor-menu.js'),css=read('styles/tower-floor-menu.css');
 for(const token of ['qyt-world','qyt-landscape','qyt-stage','qyt-path','qyt-node','data-current','data-jump'])assert.ok(src.includes(token),token);
 assert.match(css,/dungeon-button\.png/);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.match(css,/orientation:portrait/);
 assert.match(css,/orientation:landscape/);
 assert.doesNotMatch(src,/qyt-shell|qyt-controls|qyt-art/);
});

test('start response exposes authoritative campaign without extra preview query',async()=>{
 const db=database(),now=Date.now();
 db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed,stage:8,best:7}});
 const replay=await api.start(db,'u1',{mode:'pve',trialFloor:2},now);
 assert.equal(replay.trial.stage,2);assert.equal(replay.towerProgress.stage,8);assert.equal(replay.towerProgress.best,7);
 const resumed=await api.start(db,'u1',{mode:'pve',trialFloor:2},now);
 assert.deepEqual(resumed.towerProgress,replay.towerProgress);
});
