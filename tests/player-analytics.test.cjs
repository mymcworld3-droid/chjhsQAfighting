const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../player-analytics-api.cjs');
const { dayOf, plusDays, percent, buildReport, daysWith, recordEvent } = register.__test;

test('Taiwan calendar boundary and day addition are stable at midnight', () => {
  assert.equal(dayOf(new Date('2026-10-15T16:05:00Z')), '2026-10-16');
  assert.equal(dayOf(new Date('2026-10-15T15:59:59Z')), '2026-10-15');
  assert.equal(plusDays('2026-10-16', -7), '2026-10-09');
  assert.equal(percent(0, 0), null);
  assert.equal(percent(1, 3), 33.3);
});
test('90-day activity list is unique and sorted', () => {
  const days = daysWith(['2026-01-01', '2026-10-16', '2026-10-15'], '2026-10-16');
  assert.deepEqual(days, ['2026-10-15', '2026-10-16']);
});
test('fixed matured D1 and D7 cohorts exclude too-recent players', () => {
  const now = new Date('2026-10-16T04:00:00Z');
  const players = [
    { uid: 'a', firstDay: '2026-10-15', cohortEligible: true, firstQuestionAt: new Date('2026-10-15T04:00:00Z'), firstThreeAt: new Date('2026-10-15T06:00:00Z'), seenDays: ['2026-10-15','2026-10-16'], socialDays: ['2026-10-15'] },
    { uid: 'e', firstDay: '2026-10-13', cohortEligible: true, seenDays: ['2026-10-13','2026-10-14'], socialDays: ['2026-10-13'] },
    { uid: 'f', firstDay: '2026-10-08', cohortEligible: true, seenDays: ['2026-10-08','2026-10-15'], socialDays: [] },
    { uid: 'b', firstDay: '2026-10-09', cohortEligible: true, firstQuestionAt: now, seenDays: ['2026-10-09','2026-10-16'], socialDays: [] },
    { uid: 'c', firstDay: '2026-10-16', cohortEligible: true, firstQuestionAt: now, seenDays: ['2026-10-16'], socialDays: [] },
    { uid: 'd', firstDay: '2026-10-14', cohortEligible: true, seenDays: ['2026-10-14'], socialDays: [] },
    { uid: 'old', firstDay: '2026-10-09', cohortEligible: false, seenDays: ['2026-10-09', '2026-10-16'] }
  ];
  const daily = [
    { uid: 'a', day: '2026-10-16', answers: 2, starts: 2, social: 1, loadFailures: 1, soloAnswers: 1, raidAnswers: 1, appLoads: 1, appFailures: 1 },
    { uid: 'b', day: '2026-10-16', answers: 3, starts: 1, social: 0, loadFailures: 0, duelAnswers: 3, appLoads: 1 }
  ];
  const report = buildReport({
    visitors: [{firstDay:'2026-10-15',started:true,firstStartDay:'2026-10-15'}, {firstDay:'2026-10-14',started:false,firstStartDay:null}],
    players, days:daily, events:[], now, range:7, truncated:false
  });
  assert.deepEqual(report.visitors, { total:2, started:1, rate:50 });
  assert.deepEqual(report.firstThree, { completed:1, started:1, rate:100 });
  assert.deepEqual(report.d1, { returned:1, eligible:4, rate:25 });
  assert.deepEqual(report.d7, { returned:1, eligible:1, rate:100 });
  assert.deepEqual(report.weekly, { answers:5, active:2, solo:1, raid:1, duel:3, meditation:0 });
  assert.deepEqual({ participants:report.social.participants, rate:report.social.rate }, { participants:1, rate:50 });
  assert.deepEqual(report.loading, { success:3, failed:1, rate:25, appLoads:2, appFailures:1, appRate:50 });
  assert.equal(report.social.cohortD1Social.rate, 100);
  assert.equal(report.social.cohortD1Other.rate, 0);
});

function fakeFirestore() {
  const buckets = new Map();
  const writes = [];
  const access = (collection, id) => {
    if (!buckets.has(collection)) buckets.set(collection, new Map());
    const bucket = buckets.get(collection);
    return { bucket, id,
      async get() { return snap(bucket.get(id)); }
    };
  };
  const snap = data => ({ exists: !!data, data: () => structuredClone(data) });
  const db = {
    collection(name) { return { doc(id) { return access(name, id); } }; },
    async runTransaction(fn) {
      const tx = {
        get(ref) { return ref.get(); },
        set(ref, data, opts) { writes.push(ref); ref.bucket.set(ref.id, opts?.merge ? { ...ref.bucket.get(ref.id), ...data } : data); },
        update(ref, data) { writes.push(ref); ref.bucket.set(ref.id, { ...ref.bucket.get(ref.id), ...data }); },
        create(ref, data) { if (ref.bucket.has(ref.id)) throw Error('already exists'); writes.push(ref); ref.bucket.set(ref.id, data); }
      };
      return fn(tx);
    }
  };
  return { db, buckets, writes };
}
test('steady question starts write two documents, answers three, without losing counts or deduplication', async () => {
  const {db,buckets,writes}=fakeFirestore();
  const a={auth:{getUser:async()=>({metadata:{creationTime:'2026-10-16T00:00:00Z'}})}};
  const send=(type,id)=>recordEvent(db,a,'alice','a'.repeat(32),{type,mode:'solo',eventId:id},'2026-10-16',new Date('2026-10-16T10:00:00Z'));
  await send('answer_completed','answer001');
  writes.length=0;
  await send('question_started','question02');
  assert.equal(writes.length,2);
  writes.length=0;
  await send('answer_completed','answer002');
  assert.equal(writes.length,3);
  writes.length=0;
  await send('answer_completed','answer002');
  assert.equal(writes.length,0);
  const daily=[...buckets.get('playerAnalyticsDaily').values()][0];
  assert.equal(daily.answers,2);assert.equal(daily.starts,1);
  assert.equal(buckets.get('playerAnalyticsPlayers').get('alice').totalAnswers,2);
  assert.equal(buckets.get('playerAnalyticsEvents').size,3);
});
test('event retries with identical id are deduplicated and skip never counts', async () => {
  const { db, buckets } = fakeFirestore();
  const a = { auth: { async getUser() { return { metadata: { creationTime: '2026-10-16T00:00:00Z' } }; } } };
  const now = new Date('2026-10-16T10:00:00Z');
  const params = [db, a, 'uid1', 'a'.repeat(32), { type:'answer_completed',mode:'solo',eventId:'question123' }, '2026-10-16', now];
  assert.deepEqual(await recordEvent(...params), { duplicate:false });
  assert.deepEqual(await recordEvent(...params), { duplicate:true });
  const daily = [...buckets.get('playerAnalyticsDaily').values()][0];
  assert.equal(daily.answers, 1);
  const player = buckets.get('playerAnalyticsPlayers').get('uid1');
  assert.equal(player.totalAnswers, 1);
  assert.ok(player.firstQuestionAt); // successful answer also implies a loaded question
  assert.equal(buckets.get('playerAnalyticsEvents').size, 1);
});
test('admin report rejects non-admin tokens and missing tokens', async () => {
  const routes = new Map();
  const db = { collection(name) {
    assert.equal(name, 'users');
    return { doc() { return { async get() { return { data:()=>({ isAdmin:false }) }; } }; } };
  } };
  const a = { db, auth: { async verifyIdToken() {
    return { uid:'uid123', aud:'question-learning', iss:'https://securetoken.google.com/question-learning' };
  } } };
  register({ post(path, handler) { routes.set(path, handler); } }, { resolve:()=>a, logger:{ error(){} } });
  async function request(token) {
    const result = { code:200, payload:null,
      set(){}, status(n){ this.code=n; return this; }, json(v){ this.payload=v; return this; }
    };
    await routes.get('/api/admin/player-analytics')({
      get(name) { return name === 'authorization' ? token : ''; },
      body:{ range:7 }
    }, result);
    return result;
  }
  assert.equal((await request('')).code, 401);
  assert.equal((await request('Bearer fake-token')).code, 403);
});

test('presence uses server time, deduplicates tabs and does not count idle gaps', async () => {
  const {db,buckets}=fakeFirestore();
  const {recordPresence}=register.__test;
  const start=Date.parse('2026-12-08T01:00:00Z');
  for(const delta of [0,1000,60000,61000,240000,300000]) await recordPresence(db,'alice',new Date(start+delta));
  const daily=[...buckets.get('playerAnalyticsDaily').values()][0];
  assert.equal(daily.presenceSeconds,120);
  assert.equal(daily.presenceAtMs,start+300000);
  await recordPresence(db,'alice',new Date('2026-12-08T16:00:00Z'));
  assert.equal([...buckets.get('playerAnalyticsDaily').values()][1].presenceSeconds,0);
});
test('verified battle events deduplicate receipt and reject unsupported outcomes', async () => {
  const {db,buckets}=fakeFirestore();
  const {recordVerifiedBattle}=register.__test;
  const now=new Date('2026-12-08T01:00:00Z');
  assert.equal(await recordVerifiedBattle(db,'alice','receipt','duel','win',now),true);
  assert.equal(await recordVerifiedBattle(db,'alice','receipt','duel','win',now),false);
  assert.equal(await recordVerifiedBattle(db,'alice','receipt2','dungeon','invalid',now),false);
  assert.equal([...buckets.get('playerAnalyticsDaily').values()][0].verifiedBattles,1);
  assert.equal(buckets.get('playerAnalyticsEvents').size,1);
});

test('dashboard uses distinct accounts, Taiwan dates and separates verified from legacy counts',()=>{
  const now=new Date('2026-12-08T15:00:00Z');
  const days=[{uid:'a',day:'2026-12-08',presenceAtMs:now.getTime(),presenceSeconds:60,soloAnswers:3},{uid:'a',day:'2026-12-07'},{uid:'b',day:'2026-12-05'},{uid:'c',day:'2026-11-20'},{uid:'old',day:'2026-11-01'}];
  const samples=[{day:'2026-12-08',type:'verified_answer',mode:'trial',correct:true},{day:'2026-12-08',type:'answer_completed',mode:'solo'},{day:'2026-12-08',type:'verified_battle',mode:'sparring',outcome:'loss'}];
  const o=register.__test.overview({now,days,samples,accounts:[{stats:{totalScore:20}},{stats:{totalScore:0}}],range:7});
  assert.deepEqual([o.dau,o.wau,o.mau,o.online,o.seconds,o.answers,o.correct,o.battles],[1,2,3,1,60,1,1,1]);
  assert.equal(o.modes[0].answers,3);assert.equal(o.trend.at(-1).active,1);assert.equal(o.accounts,2);
  assert.equal(o.realms.find(x=>x.label==='築基').count,1);
});
test('immutable verified projection stores no question text and is keyed by trusted receipt',async()=>{
  const {db,buckets}=fakeFirestore();
  await db.runTransaction(async tx=>{for(let i=0;i<2;i++)register.__test.writeVerifiedSample(tx,db,'alice','receipt','trial','verified_answer',true,Date.parse('2026-12-08T10:00:00Z'));});
  const rows=[...buckets.get('playerAnalyticsEvents').values()];assert.equal(rows.length,1);assert.equal(rows[0].correct,true);assert.equal(rows[0].question,undefined);
});

test('raw analytics documents cannot be read or written through the generic D1 browser API even by admins',()=>{
  const {mayRead,authorizeWrite}=require('../d1-browser-api.cjs');
  for(const col of ['playerAnalyticsVisitors','playerAnalyticsPlayers','playerAnalyticsDaily','playerAnalyticsEvents','playerAnalyticsDeletionFences']){
    const path=col+'/example';
    for(const admin of [true,false]){
      assert.equal(mayRead({role:'A',path,data:{uid:'alice'},uid:'alice',admin}),false);
      assert.throws(()=>authorizeWrite({role:'A',path,before:null,after:{uid:'alice'},context:{uid:'alice',admin}}),/無權/);
    }
  }
});
test('online endpoint rejects non-admin and missing credentials before querying analytics',async()=>{
  const routes=new Map(),a={db:{collection(name){assert.equal(name,'users');return {doc(){return {get:async()=>({data:()=>({isAdmin:false})})};}};}},auth:{verifyIdToken:async()=>({uid:'alice',aud:'question-learning',iss:'https://securetoken.google.com/question-learning'})}};
  register({post(path,h){routes.set(path,h);}},{resolve:()=>a,logger:{error(){}}});
  for(const [token,expected] of [['',401],['Bearer fake-token',403]]){
    const res={code:200,set(){},status(n){this.code=n;return this;},json(){}};
    await routes.get('/api/admin/player-analytics/online')({get:()=>token},res);
    assert.equal(res.code,expected);
  }
});

test('server-only dungeon phases deduplicate by player, session and phase and never claim a loss',async()=>{
  const {db,buckets}=fakeFirestore();
  const now=new Date('2026-12-09T10:00:00Z');
  assert.equal(await register.recordDungeonPhase(db,'alice','session','start',now),true);
  assert.equal(await register.recordDungeonPhase(db,'alice','session','start',now),false);
  assert.equal(await register.recordDungeonPhase(db,'alice','session','left',now),true);
  assert.equal(await register.recordDungeonPhase(db,'alice','session','loss',now),false);
  const rows=[...buckets.get('playerAnalyticsEvents').values()];
  assert.deepEqual(rows.map(r=>r.type),['dungeon_started','dungeon_exit']);
  assert.ok(rows.every(r=>!('outcome' in r)&&!('roomId' in r)));
  const detail=require('../player-engagement.cjs').details({user:{},profile:null,days:[],events:rows,now:now.getTime(),range:7});
  assert.equal(detail.dungeonStarts,1);assert.equal(detail.dungeonExits,1);assert.equal(detail.battles,0);
});
test('cooperative transition projects each actual member without persisting private room data',async()=>{
  const {markAnalytics,flushAnalytics}=require('../dungeon-room-api.cjs').__test;
  const {db,buckets}=fakeFirestore(),at=Date.parse('2026-12-09T10:00:00Z');
  const source={status:'assembled',assembledAtMs:at-10000,members:{alice:{uid:'alice'},bob:{uid:'bob'}},bossEncounter:{status:'defeated'}};
  const marked=markAnalytics({...source},'room-id',source,'win',at);
  assert.deepEqual(JSON.parse(JSON.stringify(marked)),source);
  flushAnalytics(marked,()=>({db}),{warn(){}});await new Promise(resolve=>setImmediate(resolve));
  const events=buckets.get('playerAnalyticsEvents');assert.equal(events.size,2);
  // Reward receipt uses the same ID as the automatic victory projection.
  const id=require('../dungeon-victory-reward.cjs').receiptId('room-id','room-id:'+source.assembledAtMs,'alice');
  assert.equal(await register.recordVerifiedBattle(db,'alice',id,'dungeon','win',new Date(at)),false);
  flushAnalytics(markAnalytics({},'room-id',source,'left',at,'alice'),()=>({db}),{warn(){}});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(events.size,2);
});
