const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('production no longer loads or reserves interactive story encounters',()=>{
 const server=read('tactical-combat-api.cjs'),client=read('public/cultivation/tactical-combat.js');
 assert.doesNotMatch(server,/stage5Rescue:campaign\.stage===5/);
 assert.doesNotMatch(server,/selection\.moyuanStory===true/);
 assert.doesNotMatch(client,/moyuanStory:true/);
 assert.match(client,/function maybeLaunchMoyuan\(\)\{return false;\}/);
 assert.doesNotMatch(read('public/main.js'),/cultivation\/story\/story-engine\.js/);
 assert.doesNotMatch(read('public/index.html'),/id="story-archive-launcher"/);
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
