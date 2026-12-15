'use strict';
const crypto = require('node:crypto');
const { playerRepository } = require('./server-repositories.cjs');
const { PROJECT_IDS } = require('./firebase-admin-projects.cjs');
const Rules = require('./public/cultivation/daily-meditation-rules.js');
const Literacy = require('./daily-meditation-literacy.cjs');
const {SETS,getDailySet,dailyPlan} = require('./daily-meditation-set.cjs');
const Knowledge = require('./public/cultivation/knowledge-points.js');
const WeaponDungeons = require('./public/cultivation/weapon-dungeon-rules.js');
const Quests = require('./public/cultivation/quest-rules.js');
const RealmGate = require('./realm-dungeon-gate.cjs');
const SESSIONS = 'meditationSessions', RESULTS = 'meditationDailyResults';
const fail = (message, status = 409) => Object.assign(new Error(message), { status });
const count = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
const validUid = uid => typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
const friends = (user, uid) => [...new Set((Array.isArray(user?.friends) ? user.friends : []).filter(x => validUid(x) && x !== uid))].slice(0,100);
const dayId = (uid,date) => date + '_' + uid;
function dailyResult(user, result, uid, date) {
  if (result?.date === date && result.uid === uid && result.completed === true) return result;
  // Keep today's already-settled personal reward when rolling out the new system.
  if (user?.dailyMeditation?.lastDate === date && user.dailyMeditation.lastResult) return {
    uid,date,completed:true,legacy:true,total:user.dailyMeditation.lastResult.total===5?5:3,stars:Math.min(user.dailyMeditation.lastResult.total===5?5:3,count(user.dailyMeditation.lastResult.correct)),
    answerTimeMs:null,rewardScore:count(user.stats?.totalScore),claimed:[]
  };
  return null;
}
const resultTotal = result => result?.total===5?5:3;
const sessionTotal = session => session?.version>=2?Literacy.TOTAL:session?.questions?.length||Literacy.TOTAL;
function publicRow(user, result, uid) {
  return {uid,name:String(user.displayName || '修士').slice(0,40),stars:Math.min(resultTotal(result),count(result.stars)),
    correct:Math.min(resultTotal(result),count(result.stars)),total:resultTotal(result),
    answerTimeMs:typeof result.answerTimeMs === 'number' && Number.isFinite(result.answerTimeMs) ? count(result.answerTimeMs) : null};
}
function publicSession(session) {
  if (!session) return null;
  const index=session.index, entry=session.questions[index], answer=session.answers[index];
  return {date:session.date,runId:session.runId||'',mode:session.version>=2?'literacy':'review',total:sessionTotal(session),index,answered:session.answers.length,correct:session.answers.filter(x=>x.isCorrect).length,
    questionAnswered:!!answer,question:entry?{id:entry.id,q:entry.data.q,opts:entry.data.opts,source:entry.source,subject:entry.subject||'',level:session.level||''}:null,
    feedback:answer?{isCorrect:answer.isCorrect,correctIdx:entry.data.ans,userIdx:answer.userIdx,exp:entry.data.exp || ''}:null};
}
function economy(user) {
  return {gold:count(user.stats?.gold),score:count(user.stats?.totalScore),rank:count(user.stats?.rankLevel),
    realmGate:user.stats?.realmDungeonGateV1||null};
}
function createService({db,now=Date.now,random=Math.random,dailySets=getDailySet(db,{now,random}),logger=console}={}) {
  const dateNow=()=>Rules.meditationDateKey(new Date(now()));
  const refs=(uid,date)=>({user:db.collection('users').doc(uid),session:db.collection(SESSIONS).doc(dayId(uid,date)),result:db.collection(RESULTS).doc(dayId(uid,date))});
  function sameDay(date) { if(date!==dateNow())throw fail('已跨日，請重新確認今日閉關'); }
  async function own(tx,uid,date) {
    const r=refs(uid,date),[u,s,d]=await Promise.all([tx.get(r.user),tx.get(r.session),tx.get(r.result)]);
    if(!u.exists)throw fail('玩家資料不存在',404);
    const user=u.data();if(user.uid && user.uid!==uid)throw fail('玩家身分不符',403);
    return {refs:r,user,session:s.exists?s.data():null,result:dailyResult(user,d.exists?d.data():null,uid,date),resultExists:d.exists};
  }
  async function context(tx,uid,date) {
    const c=await own(tx,uid,date),ids=friends(c.user,uid);
    const pairs=await Promise.all(ids.map(async id=>{
      const [u,d]=await Promise.all([tx.get(db.collection('users').doc(id)),tx.get(refs(id,date).result)]);
      if(!u.exists || !friends(u.data(),id).includes(uid))return null;
      const user=u.data(),result=dailyResult(user,d.exists?d.data():null,id,date);
      return result?publicRow(user,result,id):null;
    }));
    c.rows=pairs.filter(Boolean);
    if(c.result)c.rows.push(publicRow(c.user,c.result,uid));
    c.stars=Math.min(15,Math.max(count(c.result?.bestStars),c.rows.reduce((sum,row)=>sum+row.stars,0)));
    return c;
  }
  function view(c,uid,date) {
    const claimed=Array.isArray(c.result?.claimed)?c.result.claimed:[];
    const milestones=Rules.MEDITATION_COOP_STEPS.map(step=>({stars:step.stars,
      reward:Rules.meditationCoopReward(c.result?.rewardScore ?? count(c.user.stats?.totalScore),step.stars),
      claimed:claimed.includes(step.stars),claimable:!!c.result && c.stars>=step.stars && !claimed.includes(step.stars)}));
    return {date,completed:!!c.result,record:c.user.dailyMeditation || {},personalStars:c.result?Math.min(resultTotal(c.result),count(c.result.stars)):0,personalTotal:c.result?resultTotal(c.result):c.session?sessionTotal(c.session):Literacy.TOTAL,
      stars:c.stars,milestones,claimable:milestones.some(x=>x.claimable),
      rankings:c.result?Rules.rankMeditators(c.rows):[],session:c.result?null:publicSession(c.session)};
  }
  async function status(uid,body={}) {
    const date=dateNow();
    const result=await db.runTransaction(async tx=>{
      const personal=body.personal===true;
      const c=personal?await own(tx,uid,date):await context(tx,uid,date);sameDay(date);
      if(personal){c.rows=[];c.stars=Math.min(15,Math.max(count(c.result?.bestStars),count(c.result?.stars)));return {...view(c,uid,date),personalOnly:true};}
      if(c.result && (!c.resultExists || count(c.result.bestStars)<c.stars))tx.set(c.refs.result,{...c.result,bestStars:c.stars});
      return view(c,uid,date);
    });
    // Login already requests this status without awaiting it from the normal
    // quiz path. Elect today's one background job even if nobody opens 閉關.
    void dailySets.ensure(uid).catch(()=>logger.warn?.('[Daily meditation] scheduling unavailable'));
    return result;
  }
  async function start(uid) {
    const date=dateNow();
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date);sameDay(date);
      if(c.result)return {completed:true,session:null};
      if(c.session)return {completed:false,session:publicSession(c.session)};
      // Existing v1/v2 sessions keep their progress. New sessions all reference
      // the same server-prepared daily set, regardless of player grade/scope.
      const snap=await tx.get(db.collection(SETS).doc(date)),daily=snap.exists?snap.data():null;
      const plan=daily?.plan||dailyPlan();
      const questions=daily?.status==='ready'&&daily.questions?.length===Literacy.TOTAL?daily.questions:[];
      const session={uid,date,version:3,runId:crypto.randomUUID(),level:plan[0].level,
        plan,index:0,questions,answers:[],issuedAtMs:questions.length?now():0};
      tx.set(c.refs.session,session);
      return {completed:false,session:publicSession(session)};
    });
  }
  async function prepareQuestion(uid) {
    const date=dateNow();
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date),s=c.session;sameDay(date);
      if(s?.version===3&&!c.result){
        if(s.answers[s.index])throw fail('本題已作答，請先進入下一題');
        if(!s.questions[s.index]){
          const snap=await tx.get(db.collection(SETS).doc(date)),daily=snap.exists?snap.data():null;
          if(daily?.status!=='ready'||daily.questions?.length!==Literacy.TOTAL)throw fail('今日閉關題庫正在準備中，請稍後重新同步。',503);
          s.questions=daily.questions;s.issuedAtMs=now();tx.set(c.refs.session,s);
        }
        return {pending:publicSession(s)};
      }
      if(!s||s.version!==2||c.result)throw fail('請先開始今日五題素養閉關');
      const entry=s.questions[s.index];
      if(s.answers[s.index])throw fail('本題已作答，請先進入下一題');
      const domain=s.plan[s.index];
      return {date,runId:s.runId,index:s.index,subject:domain.subject,level:s.level,topic:domain.focus,
        form:domain.form,history:s.questions.map(q=>q.data.q),pending:entry?publicSession(s):null};
    });
  }
  async function commitQuestion(uid,expected,parsed) {
    Literacy.assertQuestion(parsed,expected);
    const opts=[parsed.correct,...parsed.wrong].map(x=>String(x).trim());let ans=0;
    for(let i=3;i>0;i--){const j=Math.floor(random()*(i+1));[opts[i],opts[j]]=[opts[j],opts[i]];if(ans===i)ans=j;else if(ans===j)ans=i;}
    const question={id:crypto.randomUUID(),source:'素養題 · '+expected.subject,subject:expected.subject,
      data:{q:String(parsed.q).trim(),opts,ans,exp:String(parsed.exp).trim(),...Knowledge.metadata(parsed,expected.subject)}};
    const date=dateNow();
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date),s=c.session;sameDay(date);
      if(!s||c.result||s.version!==2||s.date!==expected.date||s.runId!==expected.runId||s.index!==expected.index||s.answers[s.index])
        throw fail('閉關題目進度已更新，請重新同步');
      if(s.questions[s.index])return publicSession(s);
      if(s.plan[s.index].subject!==expected.subject||s.level!==expected.level)throw fail('閉關出題範圍不符');
      if(s.questions.some(q=>q.data.q===question.data.q))throw fail('閉關題目重複，請重新準備');
      s.questions.push(question);s.issuedAtMs=now();tx.set(c.refs.session,s);
      return publicSession(s);
    });
  }
  async function answer(uid,body) {
    const date=dateNow();
    if(body.date&&body.date!==date)throw fail('已跨日，請重新確認今日閉關');
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date),s=c.session;sameDay(date);
      if(!s || c.result)throw fail('今日閉關已完成或尚未開始，請重新確認');
      if(body.runId&&body.runId!==s.runId)throw fail('閉關場次已更新，請重新同步');
      const previous=s.answers.find(x=>x.questionId===body.questionId);
      if(previous) {
        if(previous.userIdx!==body.choice)throw fail('這題已經作答，不能更換答案');
        return {session:publicSession(s)};
      }
      const q=s.questions[s.index];
      if(!q || q.id!==body.questionId || s.answers.length!==s.index)throw fail('題目已更新，請重新同步');
      if(!Number.isInteger(body.choice)||body.choice<0||body.choice>=q.data.opts.length)throw fail('請選擇有效答案',400);
      const elapsed=Math.max(0,now()-s.issuedAtMs);
      const activeMs=Math.min(30*60*1000,elapsed,count(body.activeMs));
      if(typeof body.activeMs!=='number'||!Number.isFinite(body.activeMs)||body.activeMs<0)throw fail('作答時間無效，請重新同步',400);
      s.answers.push({questionId:q.id,q:q.data.q,options:q.data.opts,correctIdx:q.data.ans,userIdx:body.choice,
        isCorrect:body.choice===q.data.ans,exp:q.data.exp || '',source:q.source,subject:q.subject||'',...Knowledge.metadata(q.data,q.subject),activeMs});
      const creditCelebration=await require('./launch-celebration-store.cjs').prepareActivity(tx,db,uid,{now:now(),question:q.data.q,receipt:s.runId+':'+q.id,user:c.user});
      const analytics=require('./player-analytics-api.cjs'),L=require('./learning-analytics.cjs');
      if(await require('./analytics-privacy.cjs').mayWriteOwnerAnalytics(tx,db,uid))analytics.writeVerifiedSample(tx,db,uid,s.runId+':'+q.id,'meditation','verified_answer',body.choice===q.data.ans,now(),null,L.metadata({...q.data,subject:q.subject,level:s.level,createdAtMs:s.issuedAtMs},c.user,now()));
      creditCelebration();
      tx.set(c.refs.session,s);return {session:publicSession(s)};
    });
  }
  async function next(uid,body={}) {
    const date=dateNow();
    if(body.date&&body.date!==date)throw fail('已跨日，請重新確認今日閉關');
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date),s=c.session;sameDay(date);
      if(!s || c.result)throw fail('請重新確認今日閉關');
      if(body.runId&&body.runId!==s.runId)throw fail('閉關場次已更新，請重新同步');
      // A replay of an earlier next request must never advance a later question.
      if(body.questionId&&s.questions[s.index]?.id!==body.questionId){
        if(s.answers.some(a=>a.questionId===body.questionId))return {session:publicSession(s)};
        throw fail('題目已更新，請重新同步');
      }
      if(s.answers.length===s.index+1 && s.index<sessionTotal(s)-1){s.index++;s.issuedAtMs=now();tx.set(c.refs.session,s);}
      return {session:publicSession(s)};
    });
  }
  async function finish(uid,body={}) {
    const date=dateNow();
    if(body.date&&body.date!==date)throw fail('已跨日，請重新確認今日閉關');
    return db.runTransaction(async tx=>{
      const c=await own(tx,uid,date),user=c.user;sameDay(date);
      if(c.result)return {completed:true,awardedNow:false,record:user.dailyMeditation,economy:economy(user)};
      if(body.runId&&c.session?.runId!==body.runId)throw fail('閉關場次已更新，請重新同步');
      if(!c.session || c.session.answers.length!==sessionTotal(c.session))throw fail('請完成'+(sessionTotal(c.session)===5?'五':'三')+'題後再出關');
      const total=sessionTotal(c.session),full=c.session.answers.filter(x=>x.isCorrect).length===total;
      const answers=c.session.answers,correct=answers.filter(x=>x.isCorrect).length,old=user.dailyMeditation || {};
      if(old.lastDate>date)throw fail('閉關日期異常，請重新同步');
      const streak=Rules.nextMeditationStreak(old.lastDate,old.streak,date),score=count(user.stats?.totalScore);
      const reward=Rules.meditationReward(score,streak,correct,total);
      const answerTimeMs=answers.reduce((sum,row)=>sum+row.activeMs,0);
      const record={lastDate:date,streak,totalDays:count(old.totalDays)+1,bestStreak:Math.max(streak,count(old.bestStreak)),
        lastResult:{correct,total,mode:c.session.version>=2?'literacy':'review',stars:correct,answerTimeMs,cultivation:reward.cultivation,
          gold:reward.gold,realm:reward.realm},updatedAt:new Date(now())};
      const desired=score+record.lastResult.cultivation;
      const gateSnap=RealmGate.needsRead(user.stats,desired)?await tx.get(db.collection('tacticalBattlePlayers').doc(uid)):null;
      const questSnap=RealmGate.needsRead(user.stats,desired)?await tx.get(db.collection('questStates').doc(uid)):null;
      const patch={dailyMeditation:record,questProgress:Quests.recordEvent(user.questProgress,'meditation',date),
        ...RealmGate.patch(user.stats,desired,gateSnap?.exists?gateSnap.data():null,questSnap?.exists?questSnap.data():{}),'stats.gold':count(user.stats?.gold)+reward.gold};
      const creditCelebration=await require('./launch-celebration-store.cjs').prepareActivity(tx,db,uid,{now:now(),meditation:true,user});
      creditCelebration();
      require('./economy-analytics.cjs').write(tx,db,uid,date,'meditation',{gold:reward.gold,cultivation:patch['stats.totalScore']-score},now());
      tx.update(c.refs.user,patch);
      const result={uid,date,completed:true,total,stars:correct,answerTimeMs,rewardScore:score,claimed:[],bestStars:correct,finishedAtMs:now()};
      tx.set(c.refs.result,result);
      tx.set(db.collection('exam_logs').doc('meditation_'+dayId(uid,date)),{uid,mode:'daily-meditation',topic:c.session.version>=2?'閉關素養題':'閉關錯題',
        question:'每日閉關 · '+correct+'/'+total,isCorrect:full,correctCount:correct,totalCount:total,
        dailyMeditationAnswers:answers,timestamp:new Date(now())});
      user.dailyMeditation=record;user.stats ||= {};user.stats.totalScore=patch['stats.totalScore'];user.stats.gold=patch['stats.gold'];if(patch['stats.realmDungeonGateV1'])user.stats.realmDungeonGateV1=patch['stats.realmDungeonGateV1'];
      return {completed:true,awardedNow:true,record,economy:economy(user)};
    });
  }
  async function claim(uid,body) {
    if(!Rules.MEDITATION_COOP_STEPS.some(x=>x.stars===body.stars))throw fail('獎勵節點不正確',400);
    const date=dateNow();
    if(body.date && body.date!==date)throw fail('共修獎勵已跨日，請重新查看');
    return db.runTransaction(async tx=>{
      const c=await context(tx,uid,date);sameDay(date);
      if(!c.result)throw fail('請先完成自己的閉關題目');
      const claimed=Array.isArray(c.result.claimed)?c.result.claimed:[];
      if(claimed.includes(body.stars))return {...view(c,uid,date),claimedNow:false,economy:economy(c.user)};
      if(c.stars<body.stars)throw fail('好友共修星星尚未達到此節點');
      const reward=Rules.meditationCoopReward(c.result.rewardScore,body.stars),user=c.user,patch={};
      // The active weapon dungeon uses a separate authoritative player pointer.
      // Bonus tickets may exceed the daily refill cap, just like path rewards.
      const dungeonRef=db.collection('tacticalBattlePlayers').doc(uid);
      const gateRead=reward.cultivation>0&&RealmGate.needsRead(user.stats,count(user.stats?.totalScore)+reward.cultivation);
      const dungeonSnap=reward.weaponDungeonTicket||gateRead?await tx.get(dungeonRef):null;
      const questSnap=gateRead?await tx.get(db.collection('questStates').doc(uid)):null;
      const pointer=dungeonSnap?.exists?dungeonSnap.data():{};
      if(reward.cultivation)Object.assign(patch,RealmGate.patch(user.stats,count(user.stats?.totalScore)+reward.cultivation,pointer,questSnap?.exists?questSnap.data():{}));
      let weaponDungeonTickets;
      if(reward.weaponDungeonTicket){
        const progress=WeaponDungeons.progress(pointer.weaponDungeonV1,now());
        require('./economy-analytics.cjs').writeRefill(tx,db,uid,pointer.weaponDungeonV1,progress,now());
        progress.tickets+=reward.weaponDungeonTicket;weaponDungeonTickets=progress.tickets;
        tx.set(dungeonRef,{...pointer,weaponDungeonV1:progress});
      }
      patch['stats.gold']=count(user.stats?.gold)+reward.gold;
      require('./economy-analytics.cjs').write(tx,db,uid,date+':'+body.stars,'meditationCoop',{gold:reward.gold,cultivation:Number.isSafeInteger(patch['stats.totalScore'])?patch['stats.totalScore']-count(user.stats?.totalScore):0,tickets:reward.weaponDungeonTicket||0},now());
      user.stats ||= {};user.stats.gold=patch['stats.gold'];
      if(reward.cultivation){user.stats.totalScore=patch['stats.totalScore'];if(patch['stats.realmDungeonGateV1'])user.stats.realmDungeonGateV1=patch['stats.realmDungeonGateV1'];}
      tx.update(c.refs.user,patch);
      c.result={...c.result,claimed:[...claimed,body.stars],bestStars:c.stars};
      tx.set(c.refs.result,c.result);
      return {...view(c,uid,date),claimedNow:true,reward,economy:economy(user),...(weaponDungeonTickets!==undefined?{weaponDungeonTickets}:{})};
    });
  }
  return {status,start,prepareQuestion,commitQuestion,answer,next,finish,claim};
}
function createHandler({action='status',resolveA=()=>playerRepository.resolve(),now=Date.now,random=Math.random,logger=console}={}) {
  return async (req,res)=>{
    res.set?.('Cache-Control','private, no-store');
    try {
      const match=/^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(req.get?.('authorization')||''));
      if(!match)throw fail('請先登入再閉關',401);
      const a=resolveA();let identity;
      try{identity=await a.auth.verifyIdToken(match[1],true);}catch(_){throw fail('登入已失效，請重新登入',401);}
      if(!validUid(identity?.uid)||identity.aud!==PROJECT_IDS.A||identity.iss!=='https://securetoken.google.com/'+PROJECT_IDS.A)throw fail('登入身分驗證失敗',401);
      const service=createService({db:a.db,now,random});
      return res.json({ok:true,...await service[action](identity.uid,req.body||{})});
    }catch(error){if(!error.status)logger.error('[Meditation]',error.message);return res.status(error.status||503).json({ok:false,error:error.status?error.message:'閉關同步未完成，請重試原操作'});}
  };
}
module.exports=app=>{for(const action of ['status','start','answer','next','finish','claim'])app.post('/api/meditation/'+action,createHandler({action}));};
module.exports.__test={createService,createHandler,publicSession,dayId,RESULTS,SESSIONS,dailyResult,sessionTotal,resultTotal};
