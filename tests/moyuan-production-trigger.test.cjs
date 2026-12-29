const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('production restores versioned story encounters and the original archive',()=>{
 const server=read('tactical-combat-api.cjs'),client=read('public/cultivation/tactical-combat.js');
 assert.match(server,/selection\.trialStoryVersion===1/);assert.match(server,/moyuanStory\)s\.moyuanFirstRound=true/);
 assert.match(client,/trialStoryVersion:1/);assert.match(client,/void launchMoyuanEncounter\(\);return true/);
 assert.match(read('public/main.js'),/cultivation\/story\/story-engine\.js/);
 assert.match(read('public/index.html'),/id="story-archive-launcher"/);
});
test('formal scene reuses the first-round map and real verified questions, not the preview answer controls',()=>{
 const s=read('public/cultivation/stage2-simulator.js');
 assert.match(s,/state=structuredClone\(source\)/);
 assert.match(s,/if\(formal\)\{void askFormal\(\);return;\}/);
 assert.match(s,/bridge\.answer\(q\.id,i,/);
 assert.match(s,/if\(formal\)await saveFormal\(\)/);
 assert.match(s,/\$\('wrong'\)\.hidden=true/);
});

// Exercise the real authenticated repository lifecycle, not only source strings.
test('stage four and five are regular battles, including legacy clients sending a story flag',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 for(const floor of [2,4,5]){
  const db=database(),now=Date.now();
  db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed:'0123456789abcdef0123456789abcdef',stage:floor,best:floor-1}});
  const s=await api.start(db,'u1',{mode:'pve',moyuanStory:true,trialFloor:floor},now);
  assert.equal(s.trial.stage,floor);assert.notEqual(s.moyuanFirstRound,true);assert.notEqual(s.moyuanPending,true);
  assert.notEqual(s.objective?.stage5Rescue,true);
  if(floor===5)assert.equal(s.objective.type,'boss');
 }
});
test('existing advanced account does not receive a stage-four story on unrelated clears',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 const db=database(),now=Date.now(),seed='0123456789abcdef0123456789abcdef';
 db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed,stage:12,best:11}});
 const s=await api.start(db,'u1',{mode:'pve',moyuanStory:true},now);
 assert.equal(s.trial.stage,12);assert.equal(s.moyuanPending,undefined);
 const raw=db.records.get(api.ROOMS+'/'+s.id);Object.assign(raw,{status:'finished',winner:'player',finishReason:'objective'});Object.assign(raw.actors[0],{answered:1,correct:1});
 await db.runTransaction(async tx=>{await api.settle(tx,db,raw);tx.set(db.collection(api.ROOMS).doc(s.id),raw);});
 assert.notEqual(raw.moyuanPending,true);
 assert.equal(db.records.get(api.PLAYERS+'/u1').moyuanStoryV1,undefined);
 const resume=await api.start(db,'u1',{mode:'pve',moyuanStory:true},now);
 assert.notEqual(resume.id,s.id);assert.equal(resume.trial.stage,13);
});

test('native encounter shares the live board and routes actions to the story controller without a simulator frame',()=>{
 const client=read('public/cultivation/tactical-combat.js'),story=read('public/cultivation/stage2-simulator.js');
 const block=client.slice(client.indexOf('async function launchMoyuanEncounter'),client.indexOf('let modalOpen='));
 assert.doesNotMatch(block,/createElement\('iframe'\)|trial-moyuan\.html|stage2-simulator\.html/);
 assert.match(block,/createMoyuanEncounter\(\{/);
 assert.match(block,/bridge,canvas,renderer,elements/);
 assert.match(block,/state=structuredClone\(next\)/);
 assert.match(block,/QAQuestionPresentation\.optionMarkup/);
 assert.match(client,/moyuanEncounter\.controller\.command\(command\)/);
 assert.match(story,/renderer=native\.renderer/);
 assert.match(story,/await native\.review\(q,/);
 assert.match(story,/renderer\.sprite=originalSprite/);
});

test('last beast defeat settles a regular stage-four victory immediately without retired story or another end-turn',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 const db=database(),now=Date.now(),seed='0123456789abcdef0123456789abcdef';
 db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed,stage:4,best:3}});
 const room=await api.start(db,'u1',{mode:'pve'},now);
 const raw=db.records.get(api.ROOMS+'/'+room.id),hero=raw.actors[0],beasts=raw.actors.filter(a=>a.bot);
 Object.assign(hero,{x:1,y:3,stamina:4,answered:1,correct:1});raw.blocks=[];
 beasts.forEach(a=>a.hp=0);Object.assign(beasts[0],{x:2,y:3,hp:1});
 const gold=db.records.get('users/u1').stats.gold;
 const hit=await api.command(db,'u1',{roomId:room.id,revision:room.revision,requestId:'moyuan-last-beast',type:'attack',x:2,y:3},now);
 assert.equal(hit.status,'finished');assert.equal(hit.winner,'player');
 assert.notEqual(hit.moyuanPending,true);
 assert.ok(db.records.get('users/u1').stats.gold>=gold,'victory cannot deduct gold');
 assert.equal(db.records.get(api.PLAYERS+'/u1').moyuanStoryV1,undefined);
 const pointer=db.records.get(api.PLAYERS+'/u1');
 assert.equal(pointer.trial.best,4);assert.equal(pointer.trial.stage,5);
 const settledGold=db.records.get('users/u1').stats.gold;
 const next=await api.start(db,'u1',{mode:'pve'},now+1);
 assert.equal(next.trial.stage,5);assert.notEqual(next.id,room.id);
 assert.equal(db.records.get('users/u1').stats.gold,settledGold,'starting the next floor cannot settle the last victory again');
});
test('previously completed story is not replayed in stage four',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 const db=database(),now=Date.now(),seed='0123456789abcdef0123456789abcdef';
 db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed,stage:4,best:3},moyuanStoryV1:{version:1,stage:2,completedAtMs:now-1}});
 const room=await api.start(db,'u1',{mode:'pve',moyuanStory:true},now);
 assert.equal(room.trial.stage,4);assert.equal(room.moyuanFirstRound,undefined);
});

test('player aftermath has two lines after Moyuan disappears and before settlement',()=>{
 const M=require('../public/cultivation/moyuan-story-rules.js');
 assert.equal(M.LINES.aftermath.length,2);
 const scene=read('public/cultivation/stage2-simulator.js');
 const finale=scene.slice(scene.indexOf('async function finale()'),scene.indexOf('async function end('));
 assert.match(finale,/await wait\(T\.depart\);state\.actors=state\.actors\.filter\(a=>a\.uid!==M\.ID\);render\(\);[\s\S]*?await wait\(T\.departFade\);[\s\S]*?await dialogue\('玩家',L\.aftermath\[i\],[\s\S]*?advance\('ready'\);state\.status='finished';[\s\S]*?await saveFormal\(\)/);
});

test('second end-turn, re-entry, verified charge and completion award stage reward exactly once',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 const db=database(),now=Date.now(),firstStage=await api.start(db,'u1',{mode:'pve'},now);
 const raw=db.records.get(api.ROOMS+'/'+firstStage.id),player=raw.actors[0],enemy=raw.actors[1];
 Object.assign(player,{x:1,y:3,stamina:4,correct:1,answered:1});Object.assign(enemy,{x:2,y:3,hp:1});raw.blocks=[];
 const firstClear=await api.command(db,'u1',{roomId:firstStage.id,revision:0,requestId:'moyuan-clear-001',type:'attack',x:2,y:3},now);
 assert.equal(firstClear.status,'finished');assert.notEqual(firstClear.moyuanPending,true);assert.equal(firstClear.nextStage,2);
 // Old unfinished stage-one story reservations must not pull the player backwards.
 const saved=db.records.get(api.PLAYERS+'/u1');saved.moyuanStoryV1={version:1,sourceRoomId:firstStage.id,stage:1};
 const stageTwo=await api.start(db,'u1',{mode:'pve',trialStoryVersion:1},now);
 assert.equal(stageTwo.trial.stage,2);assert.notEqual(stageTwo.id,firstStage.id);assert.equal(stageTwo.moyuanFirstRound,undefined);
 // Start an independent fourth-stage fixture without fabricating a clear/reward.
 const stageDb=database();stageDb.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed:'0123456789abcdef0123456789abcdef',stage:4,best:3}});
 const s=await api.start(stageDb,'u1',{mode:'pve',trialStoryVersion:1},now);
 assert.equal(s.trial.stage,4);
 const stageFour=stageDb.records.get(api.ROOMS+'/'+s.id);Object.assign(stageFour.actors[0],{answered:1,correct:1,stamina:0,hp:10000,maxHp:10000});
 assert.equal(s.moyuanFirstRound,true);assert.equal(s.moyuanPending,undefined);
 await assert.rejects(api.moyuanBegin(stageDb,'u1',{sourceRoomId:s.id},now),/沒有待播放/);
 const firstEnd=await api.command(stageDb,'u1',{roomId:s.id,revision:s.revision,requestId:'moyuan-first-end',type:'end'},now);
 assert.equal(firstEnd.status,'active');assert.equal(firstEnd.turn,2);assert.notEqual(firstEnd.moyuanPending,true);
 const before=structuredClone(firstEnd.actors);
 const clear=await api.command(stageDb,'u1',{roomId:s.id,revision:firstEnd.revision,requestId:'moyuan-end-001',type:'end'},now);
 assert.equal(clear.status,'active');assert.equal(clear.turn,2);assert.equal(clear.moyuanPending,true);assert.equal(clear.nextStage,undefined);
 assert.deepEqual(clear.actors.filter(a=>a.bot).map(a=>[a.x,a.y,a.hp]),before.filter(a=>a.bot).map(a=>[a.x,a.y,a.hp]));
 assert.equal(clear.actors[0].hp,before[0].hp);
 assert.equal((await api.command(stageDb,'u1',{roomId:s.id,revision:s.revision,requestId:'moyuan-end-001',type:'end'},now)).moyuanPending,true);
 await assert.rejects(api.command(stageDb,'u1',{roomId:s.id,revision:clear.revision,requestId:'moyuan-end-002',type:'end'},now),/劇情尚未結束/);
 const pointer=()=>stageDb.records.get(api.PLAYERS+'/u1'),gold=()=>stageDb.records.get('users/u1').stats.gold;
 const savedGold=gold();assert.equal(pointer().moyuanStoryV1.sourceRoomId,s.id);assert.equal(pointer().trial.stage,4);assert.equal(clear.rewarded.length,0);
 assert.equal((await api.start(stageDb,'u1',{mode:'pve',trialStoryVersion:1},now)).id,s.id);
 await assert.rejects(api.moyuanBegin(stageDb,'u2',{sourceRoomId:s.id},now),/沒有待播放/);
 const first=await api.moyuanBegin(stageDb,'u1',{sourceRoomId:s.id},now),second=await api.moyuanBegin(stageDb,'u1',{sourceRoomId:s.id},now);
 assert.notEqual(first.quizRoomId,second.quizRoomId);assert.equal(stageDb.records.get(api.ROOMS+'/'+first.quizRoomId).status,'finished');
 assert.equal(second.scene.id,s.id);assert.deepEqual(second.scene.blocks,clear.blocks);
 await assert.rejects(api.prepareQuestion(stageDb,'u1',first.quizRoomId,now),/失效/);
 const roomId=second.quizRoomId;
 await assert.rejects(api.moyuanStep(stageDb,'u1',{roomId},true,now),/尚未完成/);
 await assert.rejects(api.command(stageDb,'u1',{roomId,requestId:'moyuan-invalid-001',type:'leave'},now),/不可執行一般戰鬥指令/);
 const expected=await api.prepareQuestion(stageDb,'u1',roomId,now);
 const question=await api.commitQuestion(stageDb,'u1',expected,{q:'1+1=?',correct:'2',wrong:['1','3','4'],exp:'1+1=2'},now);
 const answer=await api.answer(stageDb,'u1',{roomId,questionId:question.id,choice:question.opts.indexOf('2'),timeTaken:1},now);
 assert.equal(answer.review.correct,true);assert.equal(answer.status,'active');assert.equal(gold(),savedGold);
 await api.moyuanStep(stageDb,'u1',{roomId,round:3},false,now);
 await api.moyuanStep(stageDb,'u1',{roomId,round:4},false,now);
 const complete=await api.moyuanStep(stageDb,'u1',{roomId},true,now);
 assert.equal(complete.seen,true);assert.equal(complete.scene.status,'finished');assert.equal(complete.scene.nextStage,5);assert.equal(complete.scene.moyuanPending,false);
 assert.ok(gold()>savedGold);const finalGold=gold();
 assert.equal((await api.moyuanStep(stageDb,'u1',{roomId},true,now)).seen,true);
 assert.equal(pointer().moyuanStoryV1.completedAtMs,now);assert.equal(gold(),finalGold);assert.equal(pointer().trial.stage,5);
 assert.equal(stageDb.records.get(api.ROOMS+'/'+s.id).moyuanPending,false);
 const after=await api.start(stageDb,'u1',{mode:'pve',trialStoryVersion:1},now);
 assert.equal(after.trial.stage,5);assert.notEqual(after.id,s.id);assert.equal(after.objective.stage5Rescue,true);
});

test('story restores only newly entered frontier floors; advanced replays stay ordinary',async()=>{
 const api=require('../tactical-combat-api.cjs').__test,{database}=require('./helpers/tactical-db.cjs');
 const seed='0123456789abcdef0123456789abcdef',now=Date.now();
 for(const floor of [4,5]){
   const db=database();db.records.set(api.PLAYERS+'/u1',{trial:{version:1,seed,stage:9,best:8}});
   const s=await api.start(db,'u1',{mode:'pve',trialFloor:floor,trialStoryVersion:1},now);
   assert.equal(s.trial.stage,floor);assert.notEqual(s.moyuanFirstRound,true);assert.notEqual(s.objective.stage5Rescue,true);
   assert.equal(db.records.get(api.PLAYERS+'/u1').trial.best,8);
 }
});
