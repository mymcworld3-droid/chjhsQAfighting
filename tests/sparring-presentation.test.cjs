'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../sparring-contract.cjs'),Power=require('../sparring-power-snapshot.cjs');
const T=require('../sparring-realtime-rules.cjs'),R=require('../public/cultivation/tactical-rules.js');
const M=require('../public/cultivation/manual-rules.js'),A=require('../public/cultivation/tactical-animation.js');
const Targets=require('../public/cultivation/tactical-target-visuals.js');
const at=2000000000000;
function fixture(book=null,peerBook=null){
  const powerSnapshots=['u1','u2'].map((uid,team)=>{
    const id=team?peerBook:book;
    return Power.build({uid,team,user:{uid,displayName:uid,stats:{attack:200,maxHp:1000,totalScore:200}},powerMode:'fair',
      manual:id?{weaponIds:[id,null],books:{[id]:{exp:M.totalExpForLevel(20)}}}:{}});
  });
  const match={id:'sparring-match-'+'a'.repeat(32),mode:S.MODE,rulesVersion:S.VERSION,settings:S.normalizeSettings({battleMode:'realtime'}),
    teams:[{uid:'u1',team:0},{uid:'u2',team:1}],powerSnapshotVersion:Power.VERSION,powerSnapshots,status:'pending',createdAtMs:at,expiresAtMs:at+3600000,revision:1};
  match.realtime=T.initial(match,at);match.status='active';
  let now=at;
  const commit=next=>{match.realtime=next;match.status=next.phase;match.revision++;};
  const view=(uid='u1')=>{
    const v=T.view(match,uid,now);
    return {...v,id:v.matchId,mode:'pvp',sparringPreview:true,sparringRealtime:true,status:v.phase,phase:'action',turnUid:uid,quizRound:0,effects:[],events:v.visualEvents,
      actors:v.actors.map(a=>({...a,...v.loadouts.find(p=>p.uid===a.uid),core:'none',atk:a.attack,manualWeaponMode:true,manualRulesVersion:4,actions:0,turns:0,guard:0,shield:a.shield||0}))};
  };
  const move=(uid,x,y)=>{commit(T.move(match,uid,{x,y,expectedPositionRevision:match.realtime.actors.find(a=>a.uid===uid).positionRevision},now));};
  const cast=(skillId,x,y,first,uid='u1',flush=true)=>{
    const input={skillId,x,y,expectedPositionRevision:match.realtime.actors.find(a=>a.uid===uid).positionRevision,...(first?{first}:{})};
    let result=T.attack(match,uid,input,now);
    if(result.flushFirst){commit(T.advance(match,now,{flush:true}));result=T.attack(match,uid,input,now);}
    commit(result.next);
    if(flush){now+=100;commit(T.advance(match,now));}
    return view();
  };
  return {match,view,move,cast,commit,set:v=>now=v,clock:()=>now};
}
function scenes(before,after,uid='u1'){return A.paceScenes(A.plan(before,after,uid));}
function legal(h,sk){
  if(sk.id==='weave-thread')return {x:1,y:2,first:{x:1,y:3}};
  const v=h.view();
  for(let y=0;y<v.height;y++)for(let x=0;x<v.width;x++){
    try{if(T.attack(h.match,'u1',{skillId:sk.id,x,y,expectedPositionRevision:v.actors[0].positionRevision},h.clock()).next)return {x,y};}
    catch(e){if(e.status!==409)throw e;}
  }
  assert.fail('No legal target for '+sk.id);
}
for(const book of M.BOOKS)for(const sk of book.skills)test('shared realtime presentation: '+book.id+'/'+sk.id,()=>{
  const h=fixture(book.id);
  if(['weave-thread','weave-domain'].includes(sk.id))h.cast('weave-mark',1,2);
  if(sk.id==='weave-domain')h.cast('weave-mark',1,4);
  if(sk.id==='mirror-swap')h.cast('mirror-summon',1,2);
  if(['time-double','time-union'].includes(sk.id))h.cast('time-slash',1,2);
  if(sk.id==='gravity-crash')h.cast('gravity-core',1,2);
  if(sk.id==='bow-star-core')h.cast('bow-star-side',3,2);
  const before=h.view(),target=legal(h,sk),after=h.cast(sk.id,target.x,target.y,target.first);
  const snapshot=JSON.stringify([before,after]);
  const own=scenes(before,after),peer=scenes({...before,viewerUid:'u2'},after,'u2');
  assert.ok(own.some(s=>s.kind==='cast'&&s.skill===sk.id));
  assert.deepEqual(own,peer,'both viewers replay identical committed skill paths and hits');
  for(const s of own){
    assert.ok(Number.isFinite(s.duration)&&s.duration>0);
    for(const p of [0,.25,.5,.75,1])for(const a of A.sample(s,p)){
      assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y));assert.ok(a.hp>=0);
    }
    if(s.kind==='cast')assert.ok(A.visualUids(s).includes('u1'),'caster shares the authored presentation clock');
  }
  const last=own.at(-1);
  for(const a of A.sample(last,1)){
    const actual=after.actors.find(t=>t.uid===a.uid);
    assert.equal(a.x,actual.x,'committed x for '+a.uid);assert.equal(a.y,actual.y,'committed y for '+a.uid);
    assert.equal(a.hp,actual.hp,'committed HP for '+a.uid);
  }
  assert.equal(JSON.stringify([before,after]),snapshot);
  assert.deepEqual(A.plan(after,after,'u1'),[],'duplicate snapshots never replay VFX');
  assert.deepEqual(A.plan(null,after,'u1'),[],'reconnect renders current state without old VFX');
});

test('simultaneous attacks start together without phantom healing or missing reciprocal damage',()=>{
  for(const book of [null,'sword-wind','sword-prism']){
    const h=fixture(book,book);h.move('u1',2,3);h.move('u2',4,3);
    const before=h.view(),skill=book?M.BY_BOOK[book].skills[0].id:'attack';
    h.cast(skill,4,3,null,'u1',false);h.set(at+50);
    const after=h.cast(skill,2,3,null,'u2',false),snapshot=JSON.stringify(after);
    const planned=scenes(before,after),scheduled=A.scheduleRealtimeScenes([],planned,1000).scenes;
    const casts=scheduled.filter(s=>s.kind==='cast');
    assert.equal(casts.length,2);assert.equal(casts[0].started,casts[1].started);
    assert.notEqual(casts[0].eventRevision,casts[1].eventRevision);
    for(const uid of ['u1','u2']){
      const actual=after.actors.find(a=>a.uid===uid),original=before.actors.find(a=>a.uid===uid);
      assert.ok(actual.hp<original.hp);
      assert.equal(A.pendingHealth(scheduled,actual,1000).hp,original.hp,'HP holds until impact for '+uid);
      assert.equal(A.pendingHealth(scheduled,actual,10000).hp,actual.hp);
      for(let t=1000;t<=2200;t+=30){
        const hp=A.pendingHealth(scheduled,actual,t).hp;
        assert.ok(hp>=actual.hp&&hp<=original.hp,'no phantom heal or duplicate damage');
      }
      assert.ok(scheduled.some(s=>s.actor===uid&&s.before.find(a=>a.uid===uid).hp===original.hp));
    }
    assert.equal(JSON.stringify(after),snapshot);
  }
});

test('incoming player flash does not interrupt an independently committed movement path',()=>{
  const h=fixture();h.move('u1',2,3);h.move('u2',4,3);
  const before=h.view(),after=h.cast('attack',4,3),planned=scenes(before,after);
  const scheduled=A.scheduleRealtimeScenes([],planned,1000).scenes;
  let flash=0;for(let now=1000;now<=2200;now+=16)flash=Math.max(flash,A.realtimeHitFlash(scheduled,'u2',now));
  assert.ok(flash>0);
  assert.equal(A.realtimeHitFlash(scheduled,'u2',999),0);assert.equal(A.realtimeHitFlash(scheduled,'u2',10000),0);
  const start=h.view();h.move('u2',5,3);
  const move=scenes(start,h.view()).find(s=>s.kind==='move');
  const batch=A.scheduleRealtimeScenes(scheduled,[move],1100).batch;
  assert.equal(batch[0].started,1100,'incoming direct hit does not block movement');
});

test('sparring shares trial movement and skill landing previews without mutating battle state',()=>{
  const h=fixture('sword-wind');h.move('u1',2,3);h.move('u2',4,3);
  const state=h.view(),me=state.actors[0],snapshot=JSON.stringify(state);
  const move=Targets.derive(state,'u1','move',{x:2,y:2},R,null,null);
  assert.equal(move.valid,true);assert.equal(move.cost,1);assert.equal(move.route.length,2);
  const sk=R.manualSkillFor(me,'wind-thousand'),plan=R.skillPreviewPlan(state,me,sk);
  const aim=Targets.derive(state,'u1','manual:wind-thousand',{x:4,y:3},R,null,plan);
  assert.equal(aim.valid,true);assert.ok(aim.affected.some(a=>a.uid==='u2'));
  assert.ok(aim.landings.some(p=>p.x===6&&p.y===3));
  assert.equal(JSON.stringify(state),snapshot);
});

test('real-time player sword tracks hold their origin while a prior movement completes',()=>{
  const h=fixture('sword-flight'),before=h.view();h.move('u1',2,3);
  const walked=h.view(),walk=scenes(before,walked),after=h.cast('flight-summon',3,3);
  const scheduled=A.scheduleRealtimeScenes(A.scheduleRealtimeScenes([],walk,1000).scenes,scenes(walked,after),1010);
  const cast=scheduled.batch.find(s=>s.kind==='cast');assert.ok(cast.started>1010);
  assert.equal(A.actorTrackPose(scheduled.batch,'u1',1010).flyingSword,undefined);
  assert.ok(A.actorTrackPose(scheduled.batch,'u1',cast.started+cast.duration*.75));
});

test('finished realtime board uses the viewer UID to select victory, defeat and draw',()=>{
  const h=fixture(),before=h.view();
  for(const [winner,styles] of [['u1',['victory','defeat']],['u2',['defeat','victory']],['draw',['draw','draw']]]){
    const next={...before,status:'finished',revision:before.revision+1,winner};
    for(const [i,uid] of ['u1','u2'].entries())assert.equal(A.plan(before,next,uid).at(-1).style,styles[i]);
  }
});

test('stalled realtime sword frames keep subsequent motion on the same presentation clock',()=>{
  const h=fixture('sword-time'),before=h.view(),after=h.cast('time-slash',1,2);
  const cast=scenes(before,after).find(s=>s.kind==='cast');
  const pending=A.scheduleRealtimeScenes([], [cast],1000).scenes;
  const follow={...cast,kind:'move',skill:undefined,started:1000+cast.duration,duration:300};
  pending.push(follow);
  A.preserveRealtimeFrames(pending,1016);
  const beforeStart=pending.map(s=>s.started);
  A.preserveRealtimeFrames(pending,1316);
  assert.deepEqual(pending.map(s=>s.started-beforeStart.shift()),[236,236]);
  assert.equal(follow.started,pending[0].started+cast.duration);
  assert.ok(A.playbackProgress(pending[0],1316-pending[0].started)<.25,'frame stall cannot jump over sword release');
});

test('turn-based shared quiz revisions cannot hide combat moves, skill effects or damage',()=>{
  const Q=require('../sparring-quiz-rules.cjs'),View=require('../sparring-battle-view.cjs');
  const h=fixture('sword-wind'),match={...h.match,status:'pending',settings:S.normalizeSettings({battleMode:'turnBased'})};
  const s=Q.initial(match,at);
  // These outer-only increments model shared question leases / generation /
  // attachments, which intentionally do not touch the tactical board clock.
  s.revision+=40;
  Q.answer(s,'u1',true,at);Q.answer(s,'u1',true,at);
  Q.answer(s,'u2',true,at);Q.answer(s,'u2',true,at);
  const view=(uid='u1')=>View.project(match,s,uid,at).battle;
  const before=view(),peerBefore=view('u2');
  Q.command(s,'u1',s.round,{type:'move',x:2,y:3},at);
  const moved=view(),peerMoved=view('u2');
  assert.ok(moved.revision>Number(moved.events.at(-1).id.split(':')[0])+10);
  const walk=scenes(before,moved);
  assert.ok(walk.some(q=>q.kind==='move'&&q.moves.some(m=>m.uid==='u1')));
  assert.deepEqual(walk,scenes(peerBefore,peerMoved,'u2'));
  Q.command(s,'u1',s.round,{type:'manual',skillId:'wind-slash',x:5,y:3},at);
  const after=view(),peerAfter=view('u2');
  const skill=scenes(moved,after);
  assert.ok(skill.some(q=>q.kind==='cast'&&q.skill==='wind-slash'));
  assert.deepEqual(skill,scenes(peerMoved,peerAfter,'u2'));
  assert.ok(skill.some(q=>q.numbers?.some(n=>n.uid==='u2'&&n.damage>0)||q.weaponTimeline?.segments.some(b=>b.hits.some(n=>n.uid==='u2'&&n.damage>0))));
  assert.deepEqual(A.plan(after,after,'u1'),[]);
  assert.deepEqual(A.plan(null,after,'u1'),[]);
  assert.deepEqual(A.plan(after,{...after,revision:after.revision+1},'u1'),[]);
});
