'use strict';
const crypto=require('node:crypto'),S=require('./sparring-contract.cjs'),Q=require('./sparring-quiz-rules.cjs');
const Scope=require('./trial-tower-scope.cjs'),Visual=require('./public/cultivation/question-visual-engine.js');
const Difficulty=require('./public/cultivation/adaptive-learning-rules.js');
const C=S.COLLECTIONS,fail=Q.fail,clone=x=>JSON.parse(JSON.stringify(x));
const {project}=require('./sparring-battle-view.cjs');
const Settlement=require('./sparring-settlement.cjs'),History=require('./sparring-history.cjs');
const retry=(db,message)=>{if(db.isD1)throw Object.assign(Error(message),{code:'aborted',status:409});fail(message);};
const ref=(db,c,id)=>db.collection(c).doc(id);
const get=async(tx,r)=>{const s=await tx.get(r);return s.exists?s.data():null;};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fingerprint=x=>String(x).normalize('NFC').replace(/\s+/g,'').toLowerCase();
const binding=(uid,id,round,slot)=>hash([uid,'sparring',id,round,slot]);
const validId=(v,p)=>typeof v==='string'&&new RegExp('^'+p+'-[a-f0-9]{32}$').test(v);
function validate(input,fields){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!fields.includes(k)))fail('切磋答題請求格式錯誤',400);
  if(!validId(input.matchId,'sparring-match')||typeof input.seatId!=='string'||!/^[a-f0-9]{64}$/.test(input.seatId))fail('場次或席位無效',400);
}
async function load(tx,db,uid,input,now){
  const Release=require('./sparring-release-policy.cjs').policy;Release.guard(db,uid);
  const mref=ref(db,C.matches,input.matchId),match=await get(tx,mref);
  if(!match||match.id!==input.matchId||match.mode!==S.MODE||match.rulesVersion!==S.VERSION||!['pending','finished'].includes(match.status)||match.settings?.battleMode!=='turnBased'||!(match.expiresAtMs>now))fail('切磋場次已失效',410);
  Release.match(match);
  const roomRef=ref(db,C.rooms,match.roomId),room=await get(tx,roomRef),user=await get(tx,ref(db,'users',uid));
  const settlementRef=ref(db,C.operations,Settlement.id(match.id)),stored=await get(tx,settlementRef);
  if(match.status==='finished'){
    if(!user||(user.uid!==undefined&&user.uid!==uid))fail('登入身分無效',403);
    if(!stored)retry(db,'切磋結算版本已變更');
    Settlement.authorize(match,stored,uid,input.seatId);
    return {mref,match,user,state:match.quiz,p:Q.player(match.quiz,uid),changed:false,terminal:true};
  }
  if(stored||room?.status==='finished'||room?.matchId!==match.id)retry(db,'切磋場次版本已變更');
  if(!user||(user.uid!==undefined&&user.uid!==uid)||!room||room.status!=='active'||room.matchId!==match.id||room.expiresAtMs<=now||
    room.settingsVersion!==match.settingsVersion&&!(room.settingsVersion===undefined&&match.settingsVersion===0)||
    JSON.stringify(S.normalizeSettings(room.settings))!==JSON.stringify(S.normalizeSettings(match.settings)))fail('切磋場次已失效',410);
  if(!Array.isArray(room.members)||room.members.length!==2||room.members.some((m,i)=>m.uid!==match.teams?.[i]?.uid||m.team!==match.teams[i].team))fail('切磋成員已變更',409);
  for(const member of room.members){
    const ptr=await get(tx,ref(db,C.memberships,member.uid));
    if(!ptr||ptr.uid!==member.uid||ptr.roomId!==room.id||ptr.seatId!==member.seatId||ptr.mode!==S.MODE)retry(db,'切磋席位已變更');
  }
  if(!room.members.some(m=>m.uid===uid&&m.seatId===input.seatId))fail('非此場次席位',403);
  // Validate immutable snapshot shape even on restore. No current equipment read.
  Q.validateMatch(match);
  const state=Q.advance(match.quiz||Q.initial(match,match.createdAtMs),now);
  return {db,mref,match,user,state,p:Q.player(state,uid),room,roomRef,settlementRef,changed:!match.quiz||state.revision!==match.quiz.revision};
}
function save(tx,c,now){
  if(c.terminal)fail('切磋場次已結算',409);
  const next={...c.match,quiz:c.state,revision:c.match.revision+1,updatedAtMs:now};
  if(c.state.phase==='finished'){
    const receipt=Settlement.build(c.match,c.room,c.state,now);
    next.status='finished';next.result=receipt.result;
    tx.set(c.settlementRef,receipt);History.write(tx,c.db,{...c.match,quiz:c.state,result:receipt.result},receipt);
    tx.set(c.roomRef,{...require('./sparring-series.cjs').finish(c.room,receipt.result),status:'finished',returnedUids:[],revision:c.room.revision+1,updatedAtMs:now});
  }
  tx.set(c.mref,next);c.match=next;
}
function scopeOf(user){const scope=Scope.snapshot(user);return {scope,scopeKey:Scope.key(scope)};}
function matching(p,context){return p.lease?.id===context.leaseId&&p.lease.scopeKey===context.scopeKey;}
const SharedScope=require('./sparring-shared-scope.cjs');
const Buffers=require('./sparring-question-buffer.cjs');
const sharedWaiters=new WeakMap();
const sharedKey=(id,round,slot)=>[id,round,slot].join(':');
function wakeShared(db,key){for(const done of sharedWaiters.get(db)?.get(key)||[])done();}
function waitShared(db,key,ms){
  let map=sharedWaiters.get(db);if(!map){map=new Map();sharedWaiters.set(db,map);}
  return new Promise(resolve=>{
    let timer;const done=()=>{clearTimeout(timer);const listeners=map.get(key);listeners?.delete(done);if(!listeners?.size)map.delete(key);resolve();};
    if(!map.has(key))map.set(key,new Set());map.get(key).add(done);timer=setTimeout(done,ms);
  });
}
async function poolFor(tx,db,c){
  const s=c.state;
  if(s.sharedQuestions?.round===s.round)return s.sharedQuestions;
  const players=[];
  for(const member of s.players){
    const user=member.uid===c.p.uid?c.user:await get(tx,ref(db,'users',member.uid));
    if(!user||(user.uid!==undefined&&user.uid!==member.uid))fail('切磋玩家資料已失效');
    players.push({uid:member.uid,user});
  }
  const source=await SharedScope.commonSnapshot(tx,db,players);
  const ownDifficulty=players.map(({user})=>Difficulty.generalDifficulty(user.stats));
  const difficulty=['easy','medium','hard'].find(v=>ownDifficulty.includes(v))||'medium';
  const contexts=Array.from({length:S.RULES.turnBased.questionsPerPlayer},(_,slot)=>{
    const pick=Scope.pick(source.scope,{},(s.round-1)*S.RULES.turnBased.questionsPerPlayer+slot);
    pick.difficulty=source.scope.sharedFallback?'easy':difficulty;
    return {subject:pick.subject,topic:pick.specificTopic,bankSource:pick.bankSource||'',adaptiveScope:pick.adaptiveScope||null,adaptivePending:[],sharedExclusions:pick.adaptiveScope?.sharedExclusions||[],level:pick.level,difficulty:pick.difficulty};
  });
  return s.sharedQuestions={version:1,round:s.round,scopeKey:source.scopeKey,contexts,questions:[null,null],leases:[null,null]};
}
function attachShared(p,q,s){
  p.pending={...clone(q),id:hash([p.uid,q.id]),sharedQuestionId:q.id,sharedRound:s.round,sharedSlot:p.answered};
  p.lease=null;return Q.publicQuestion(p.pending);
}
async function state(db,uid,input,{clock=Date.now}={}){
  validate(input,['matchId','seatId']);
  return db.runTransaction(async tx=>{const now=clock(),c=await load(tx,db,uid,input,now);if(c.p.pending&&!c.p.pending.sharedQuestionId){let key;try{key=scopeOf(c.user).scopeKey;}catch(_){}if(key!==c.p.pending.scopeKey){c.p.pending=null;c.state.revision++;c.changed=true;}}if(c.changed)save(tx,c,now);return project(c.match,c.state,uid,now);});
}
async function prepare(db,uid,input,{clock=Date.now,wait=true,waitMs=5000}={}){
  validate(input,['matchId','seatId','prefetchRound']);
  const prefetch=input.prefetchRound!==undefined;
  if(prefetch&&(!Number.isSafeInteger(input.prefetchRound)||input.prefetchRound<1))fail('預載回合無效',400);
  let expectedRound=null,expectedSlot=null;
  for(;;){
    const leaseId=crypto.randomUUID();
    const result=await db.runTransaction(async tx=>{
      const now=clock(),c=await load(tx,db,uid,input,now),{state:s,p}=c;
      Q.canAnswer(s,uid,s.round);
      if(prefetch&&(s.round!==input.prefetchRound||!s.sharedQuestions?.questions?.[0]))fail('預載回合已變更');
      const pool=await poolFor(tx,db,c),slot=prefetch?1:p.answered,q=pool.questions[slot];
      if(expectedRound!==null&&(expectedRound!==s.round||expectedSlot!==slot))fail('待答題已變更');
      if(prefetch&&q)return {pending:{preloaded:true}};
      if(q){
        if(p.pending?.sharedQuestionId===q.id){if(c.changed)save(tx,c,now);return {pending:Q.publicQuestion(p.pending)};}
        const pending=attachShared(p,q,s);s.revision++;save(tx,c,now);return {pending};
      }
      const lease=pool.leases[slot];
      if(lease&&lease.expiresAtMs>now){
        if(prefetch)return {pending:{preloaded:false}};
        if((lease.uid===uid&&!lease.prefetch)||!wait)fail('共同題目正在產生中',429);
        return {waiting:sharedKey(input.matchId,s.round,slot),round:s.round,slot};
      }
      const history=[...new Set([...pool.questions.filter(Boolean).map(q=>q.q),...s.players.flatMap(x=>x.history)])].slice(-24);
      const cached=await Buffers.draw(tx,db,{...c,now},history);
      if(cached){
        const opts=[cached.correct,...cached.wrong];
        for(let i=opts.length-1;i>0;i--){const j=crypto.randomInt(i+1);[opts[i],opts[j]]=[opts[j],opts[i]];}
        const shared={id:crypto.randomUUID(),q:cached.q,opts,answerIndex:opts.indexOf(cached.correct),explanation:cached.exp,subject:cached.subject,topic:cached.topic,difficulty:cached.difficulty,level:pool.contexts[slot]?.level,scopeKey:pool.scopeKey};
        pool.questions[slot]=shared;pool.leases[slot]=null;
        s.bufferUsed=[...new Set([...(s.bufferUsed||[]),Buffers.fingerprint(shared.q)])].slice(-120);
        const pending=prefetch?{preloaded:true}:attachShared(p,shared,s);
        s.revision++;save(tx,c,now);return {pending,analyticsSource:'player-buffer'};
      }
      const rateRef=ref(db,'sparringRateLimits',hash([uid,'quiz-generate'])),rate=await get(tx,rateRef),window=Math.floor(now/60000);
      const count=rate?.window===window?Number(rate.count)||0:0;
      if(count>=6)fail('切磋出題過於頻繁，請稍後再試',429);
      const context={...clone(pool.contexts[slot]),matchId:input.matchId,roomId:input.matchId,seatId:input.seatId,round:s.round,index:p.totalAnswered+(prefetch?slot-p.answered:0),
        slot,batchSlot:0,scopeKey:pool.scopeKey,leaseId,sharedQuestion:true,...(prefetch?{prefetch:true}:{}),history:[...new Set([...pool.questions.filter(Boolean).map(q=>q.q),...s.players.flatMap(x=>x.history)])].slice(-24),historyMeta:[]};
      const claim={id:leaseId,scopeKey:pool.scopeKey,expiresAtMs:s.answerDeadlineMs};
      if(!prefetch){p.pending=null;p.lease=claim;}
      pool.leases[slot]={...claim,uid,...(prefetch?{prefetch:true}:{})};s.revision++;
      tx.set(rateRef,{window,count:count+1});save(tx,c,now);return context;
    });
    if(!result.waiting)return result;
    // Same-process completion wakes immediately. A bounded fallback handles
    // reconnects and other server instances without generating a second copy.
    expectedRound=result.round;expectedSlot=result.slot;
    await waitShared(db,result.waiting,waitMs);
  }
}
async function commit(db,uid,ctx,parsed,{clock=Date.now,adaptive=false}={}){
  if(adaptive)fail('共同切磋題目不可使用個人自適應作答憑證');
  const opts=[parsed?.correct,...(Array.isArray(parsed?.wrong)?parsed.wrong:[])].map(v=>Visual.transportText(v,1000));
  if(opts.length!==4)fail('題目選項未通過驗證');
  let answerIndex=0;
  for(let i=3;i>0;i--){const j=crypto.randomInt(i+1);[opts[i],opts[j]]=[opts[j],opts[i]];if(answerIndex===i)answerIndex=j;else if(answerIndex===j)answerIndex=i;}
  const q={id:crypto.randomUUID(),q:Visual.transportText(parsed.q,4000),opts,answerIndex,explanation:Visual.transportText(parsed.exp,5000),
    subject:ctx.subject||String(parsed.subject||'題庫').slice(0,40),topic:ctx.topic||'',difficulty:ctx.difficulty||'medium',level:ctx.level,meta:{...require('./public/cultivation/knowledge-points.js').metadata(parsed,ctx.subject),question_form:parsed.question_form||''},scopeKey:ctx.scopeKey};
  if(!q.explanation)fail('題目解析缺失');
  if(require('./quiz-scope-exclusions.cjs').exclusionIssue(q,ctx.sharedExclusions||[]))fail('共同題目涉及雙方已排除的範圍');
  if(!q.q||q.opts.some(v=>!v)||new Set(q.opts).size!==q.opts.length)fail('題目內容未通過驗證');
  const result=await db.runTransaction(async tx=>{
    const now=clock(),c=await load(tx,db,uid,ctx,now),{state:s,p}=c,pool=s.sharedQuestions;
    Q.canAnswer(s,uid,ctx.round);
    const lease=pool?.leases?.[ctx.slot];
    const validPosition=ctx.prefetch?ctx.slot===1&&p.answered<=1&&lease?.prefetch===true&&p.totalAnswered+(ctx.slot-p.answered)===ctx.index:p.answered===ctx.slot&&p.totalAnswered===ctx.index&&matching(p,ctx)&&!lease?.prefetch;
    if(!validPosition||pool?.round!==ctx.round||pool.scopeKey!==ctx.scopeKey||lease?.id!==ctx.leaseId||lease.uid!==uid||lease.expiresAtMs<=now)fail('待答題已變更');
    if((s.bufferUsed||[]).includes(Buffers.fingerprint(q.q))||[...pool.questions.filter(Boolean).map(q=>q.q),...s.players.flatMap(x=>x.history)].some(v=>fingerprint(v)===fingerprint(q.q)))fail('本場題目重複，請重新取得');
    pool.questions[ctx.slot]=q;pool.leases[ctx.slot]=null;
    // Prefetch only fills the shared pool: no private pending ID or answer
    // is published until that player requests the next unlocked slot.
    const pending=ctx.prefetch?{preloaded:true}:attachShared(p,q,s);s.revision++;save(tx,c,now);return pending;
  });
  wakeShared(db,sharedKey(ctx.matchId,ctx.round,ctx.slot));return result;
}
async function release(db,uid,ctx,{clock=Date.now}={}){
  if(!ctx?.leaseId)return;
  try{await db.runTransaction(async tx=>{const now=clock(),c=await load(tx,db,uid,ctx,now),pool=c.state.sharedQuestions;
    const lease=pool?.leases?.[ctx.slot];
    if((ctx.prefetch?lease?.prefetch===true:matching(c.p,ctx))&&pool?.round===ctx.round&&lease?.id===ctx.leaseId&&lease.uid===uid){
      if(!ctx.prefetch)c.p.lease=null;pool.leases[ctx.slot]=null;c.state.revision++;save(tx,c,now);
    }
  });}catch(_){}
  wakeShared(db,sharedKey(ctx.matchId,ctx.round,ctx.slot));
}
async function answer(db,uid,input,{clock=Date.now,betaFinish}={}){
  validate(input,['matchId','seatId','round','questionId','choice']);
  if(!Number.isSafeInteger(input.round)||input.round<1||typeof input.questionId!=='string'||input.questionId.length>100||!Number.isInteger(input.choice)||input.choice<0||input.choice>3)fail('作答資料無效',400);
  return db.runTransaction(async tx=>{
    const now=clock(),c=await load(tx,db,uid,input,now),{state:s,p,user}=c;
    const rr=ref(db,C.operations,hash(['quiz',c.match.id,uid,input.round,input.questionId])),receipt=await get(tx,rr);
    if(receipt){if(receipt.uid!==uid||receipt.matchId!==c.match.id||receipt.round!==input.round||receipt.questionId!==input.questionId||receipt.choice!==input.choice)fail('本題已作答');if(c.changed)save(tx,c,now);return {...project(c.match,s,uid,now),replayed:true};}
    Q.canAnswer(s,uid,input.round);
    let q=p.pending;
    if(!q||q.id!==input.questionId||input.choice>=q.opts.length)fail('待答題已失效');
    if(q.sharedQuestionId){
      if(q.sharedRound!==s.round||q.sharedSlot!==p.answered||s.sharedQuestions?.questions?.[p.answered]?.id!==q.sharedQuestionId)fail('共同待答題已失效');
    }else if(scopeOf(user).scopeKey!==q.scopeKey)fail('待答題已失效');
    const analyticsAllowed=await require('./analytics-privacy.cjs').mayWriteOwnerAnalytics(tx,db,uid);
    const creditCelebration=await require('./launch-celebration-store.cjs').prepareActivity(tx,db,uid,{now,question:q.q,receipt:'sparring:'+q.id,user});
    if(q.beta){
      const finish=betaFinish||require('./adaptive-learning-engine-beta-game-bridge.cjs').finish;
      q=await finish(db,tx,uid,q,input.choice,binding(uid,c.match.id,s.round,p.answered));
    }
    if(!Number.isInteger(q.answerIndex)||q.answerIndex<0||q.answerIndex>=q.opts.length)fail('答案驗證失敗');
    const correct=input.choice===q.answerIndex,gain=Q.answer(s,uid,correct,now);
    p.review={questionId:q.id,correct,choice:input.choice,answerIndex:q.answerIndex,explanation:String(q.explanation||''),gain};
    p.history=[...p.history,q.q].slice(-24);p.pending=null;p.lease=null;
    tx.set(rr,{uid,matchId:c.match.id,round:input.round,questionId:q.id,choice:input.choice,gain,correct,learningKind:q.beta?'adaptive-ledger':'sparring-answer',createdAtMs:now});
    creditCelebration();
    if(analyticsAllowed)require('./player-analytics-api.cjs').writeVerifiedSample(tx,db,uid,hash([c.match.id,input.round,q.id]),'sparring','verified_answer',correct,now,null,require('./learning-analytics.cjs').metadata(q,user,now));
    save(tx,c,now);return project(c.match,s,uid,now);
  });
}
async function end(db,uid,input,{clock=Date.now}={}){
  validate(input,['matchId','seatId','round']);
  if(!Number.isSafeInteger(input.round)||input.round<1)fail('回合無效',400);
  return db.runTransaction(async tx=>{const now=clock(),c=await load(tx,db,uid,input,now);Q.end(c.state,uid,input.round,now);save(tx,c,now);return project(c.match,c.state,uid,now);});
}
function normalizeCommand(input){
  validate(input,['matchId','seatId','round','revision','actionRevision','operationId','type','x','y','skillId','first']);
  const {type,round,revision,actionRevision,operationId}=input;
  if(!['move','sword-move','attack','manual','end'].includes(type)||!Number.isSafeInteger(round)||round<1||
    !Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(actionRevision)||actionRevision<0||
    typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(operationId))fail('戰鬥指令格式錯誤',400);
  const point=p=>p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===2&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.y>=0&&p.x<64&&p.y<64;
  const command={type};
  if(type==='end'){if(['x','y','first','skillId'].some(k=>Object.hasOwn(input,k)))fail('結束回合不接受目標',400);}
  else{
    if(!point({x:input.x,y:input.y}))fail('目標座標無效',400);
    Object.assign(command,{x:input.x,y:input.y});
    if(type==='manual'){
      if(typeof input.skillId!=='string'||!/^[a-z0-9-]{1,64}$/.test(input.skillId))fail('技能無效',400);
      command.skillId=input.skillId;
      if(input.skillId==='weave-thread'||input.skillId==='bow-star-side'){if(!point(input.first))fail('第一端點無效',400);command.first={x:input.first.x,y:input.first.y};}
      else if(Object.hasOwn(input,'first'))fail('技能不接受第一端點',400);
    }else if(['skillId','first'].some(k=>Object.hasOwn(input,k)))fail('指令不接受技能參數',400);
  }
  return {command,round,revision,actionRevision,operationId};
}
async function command(db,uid,input,{clock=Date.now}={}){
  const p=normalizeCommand(input),fingerprint=hash([p.round,p.revision,p.actionRevision,p.command]);
  return db.runTransaction(async tx=>{
    const now=clock(),c=await load(tx,db,uid,input,now),s=c.state;
    const rr=ref(db,C.operations,hash(['combat',c.match.id,uid,p.operationId])),receipt=await get(tx,rr);
    if(receipt){if(receipt.uid!==uid||receipt.matchId!==c.match.id||receipt.round!==p.round||receipt.fingerprint!==fingerprint)fail('此操作代碼已使用');if(c.changed)save(tx,c,now);return {...project(c.match,s,uid,now),replayed:true};}
    if(p.revision>s.revision||p.actionRevision!==s.board.actionRevision||p.round!==s.round)fail('戰場版本已變更');
    // Validate against the exact authoritative board, not client HP,
    // damage, stamina, equipment, position or target-preview data.
    Q.command(s,uid,p.round,p.command,now);
    tx.set(rr,{uid,matchId:c.match.id,round:p.round,fingerprint,createdAtMs:now});save(tx,c,now);
    return project(c.match,s,uid,now);
  });
}
async function reconcileRoom(tx,db,match,room,now){
  if(match?.status!=='pending'||match.roomId!==room.id||match.id!==room.matchId||match.settings?.battleMode!=='turnBased')retry(db,'切磋場次版本已變更');
  Q.validateMatch(match);
  const s=Q.advance(match.quiz||Q.initial(match,match.createdAtMs),now);
  if(s.phase!=='finished')return null;
  const settlementRef=ref(db,C.operations,Settlement.id(match.id));
  if(await get(tx,settlementRef))retry(db,'切磋結算版本已變更');
  const c={db,match,room,state:s,mref:ref(db,C.matches,match.id),roomRef:ref(db,C.rooms,room.id),settlementRef};
  const receipt=Settlement.build(match,room,s,now);
  save(tx,c,now);
  return {...require('./sparring-series.cjs').finish(room,receipt.result),status:'finished',returnedUids:[],revision:room.revision+1,updatedAtMs:now};
}
module.exports={state,prepare,commit,release,answer,end,command,binding,reconcileRoom};
