'use strict';
// Snapshot only the actual unanswered browser queue. Never accept client answer indices,
// explanations, or unsigned AI questions as authority. This is a private server collection.
const crypto=require('node:crypto'),path=require('node:path');
const S=require('./sparring-contract.cjs'),Scope=require('./trial-tower-scope.cjs');
const Receipt=require('./solo-question-receipt.cjs'),Exclusions=require('./quiz-scope-exclusions.cjs');
const Visual=require('./public/cultivation/question-visual-engine.js');
const MathGuard=require('./public/cultivation/math-guard.js');
const catalog=require('./bank-catalog.cjs').createBankCatalog(path.join(__dirname,'public'));
const COLLECTION='sparringQuestionBuffers',MAX=10;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const ref=(db,col,id)=>db.collection(col).doc(id);
const get=async(tx,r)=>{const s=await tx.get(r);return s.exists?s.data():null;};
const fingerprint=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const scopeKey=user=>{try{return Scope.key(Scope.snapshot(user));}catch(_){return '';}};
const text=(v,max)=>typeof v==='string'&&Visual.fieldFits(v,max)?Visual.transportText(v,max):'';
function canonical(raw){
  const q=text(raw?.q,4000),exp=text(raw?.exp,5000),correct=text(raw?.correct,1000);
  const wrong=Array.isArray(raw?.wrong)?raw.wrong.map(v=>text(v,1000)):[];
  if(!q||!exp||!correct||wrong.length!==3||wrong.some(v=>!v)||new Set([correct,...wrong]).size!==4||Visual.answerIssue(q,[correct,...wrong])||!Visual.inspectInline(exp).valid)return null;
  if([q,exp,correct,...wrong].some(v=>!MathGuard.inspectQuestionField(Visual.plainText(v)).valid))return null;
  return {q,exp,correct,wrong,subject:String(raw.subject||'綜合').slice(0,40),topic:String(raw.topic||raw.sub_topic||'綜合').slice(0,240),difficulty:['easy','medium','hard'].includes(raw.difficulty)?raw.difficulty:'medium'};
}
function decode(uid,user,items,{verifyProof=Receipt.read,bank=catalog}={}){
  const scope=Scope.snapshot(user),result=new Map();
  // The adaptive study ledger has its own private tickets, not the solo queue.
  if(scope.mode==='adaptive')return [];
  let bankRows=null;
  for(const item of items){
    if(!item||typeof item!=='object'||Array.isArray(item))continue;
    let parsed=null;
    if(scope.mode==='bank'){
      if(typeof item.bankQuestionId!=='string'||item.bankQuestionId.length>160)continue;
      if(!bankRows)bankRows=bank.load(scope.source).questions;
      parsed=bankRows.find(q=>q.id===item.bankQuestionId);
    }else if(typeof item.proof==='string'&&item.proof.length<=180000&&typeof item.question==='string'&&item.question.length<=12000&&Array.isArray(item.options)&&item.options.length===4&&item.options.every(v=>typeof v==='string'&&v.length<=12000)){
      try{
        const signed=verifyProof(uid,{proof:item.proof,question:item.question,options:item.options});
        // Newly introduced fast personal-practice questions have no independent review.
        // Keep legacy receipts and reviewed questions eligible; don't import L1 into shared combat.
        if(signed&&signed.focusedReviewLevel!==1&&!signed.recoveryOrigin&&!signed.adaptive?.focusedFollowup&&signed.adaptive?.role!=='challenge'){
          parsed={q:signed.q,exp:signed.explanation,correct:signed.opts[signed.answerIndex],wrong:signed.opts.filter((_,i)=>i!==signed.answerIndex),subject:signed.subject,topic:signed.topic,difficulty:signed.difficulty};
        }
      }catch(_){}
    }
    const q=canonical(parsed);
    if(q&&!result.has(fingerprint(q.q)))result.set(fingerprint(q.q),q);
  }
  return [...result.values()].slice(0,MAX);
}
async function publish(db,uid,input,{clock=Date.now,verifyProof,bank}={}){
  require('./sparring-release-policy.cjs').policy.guard(db,uid);
  if(!input||Object.keys(input).some(k=>!['roomId','seatId','items'].includes(k))||!/^sparring-room-[a-f0-9]{32}$/.test(input.roomId||'')||!/^[a-f0-9]{64}$/.test(input.seatId||'')||!Array.isArray(input.items)||input.items.length>MAX)fail('切磋題目緩衝格式錯誤');
  return db.runTransaction(async tx=>{
    const now=clock(),room=await get(tx,ref(db,S.COLLECTIONS.rooms,input.roomId)),ptr=await get(tx,ref(db,S.COLLECTIONS.memberships,uid)),user=await get(tx,ref(db,'users',uid)),r=ref(db,COLLECTION,uid),old=await get(tx,r);
    if(!user||(user.uid!==undefined&&user.uid!==uid)||!room||room.id!==input.roomId||room.mode!==S.MODE||room.rulesVersion!==S.VERSION||!['waiting','ready','active','finished'].includes(room.status)||!(room.expiresAtMs>now)||room.settings?.battleMode!=='turnBased'||ptr?.uid!==uid||ptr.mode!==S.MODE||ptr.rulesVersion!==S.VERSION||ptr.roomId!==room.id||ptr.seatId!==input.seatId||!room.members?.some(m=>m.uid===uid&&m.seatId===input.seatId))fail('切磋席位已變更',403);
    require('./sparring-release-policy.cjs').policy.room(room);
    const key=scopeKey(user),items=key?decode(uid,user,input.items,{verifyProof,bank}):[];
    if(old?.roomId===room.id&&old.seatId===input.seatId&&old.scopeKey===key&&JSON.stringify(old.items)===JSON.stringify(items))return {accepted:items.length};
    if(old?.roomId===room.id&&old.seatId===input.seatId&&now-old.updatedAtMs<500)fail('題目緩衝更新過於頻繁',429);
    tx.set(r,{uid,roomId:room.id,seatId:input.seatId,scopeKey:key,items,updatedAtMs:now,expiresAtMs:room.expiresAtMs});
    return {accepted:items.length};
  });
}
async function draw(tx,db,c,history,{randomInt=crypto.randomInt}={}){
  const used=new Set([...history,...(c.state.bufferUsed||[])].map(fingerprint)),unique=new Map(),exclusions=[],sources=[];
  for(const member of c.room.members){
    const user=member.uid===c.p.uid?c.user:await get(tx,ref(db,'users',member.uid));
    const key=scopeKey(user);
    const units=user?.gameSettings?.focusedUnits;
    if(Array.isArray(units))exclusions.push(...units.flatMap(u=>Exclusions.activeRules(user,u)));
    const row=await get(tx,ref(db,COLLECTION,member.uid));
    if(!key||!row||row.uid!==member.uid||row.roomId!==c.room.id||row.seatId!==member.seatId||row.scopeKey!==key||!(row.expiresAtMs>c.now)||!Array.isArray(row.items))continue;
    sources.push(...row.items.slice(0,MAX));
  }
  for(const raw of sources){const q=canonical(raw),id=fingerprint(q?.q);
    if(q&&!used.has(id)&&!unique.has(id)&&!Exclusions.exclusionIssue(q,exclusions))unique.set(id,q);
  }
  const choices=[...unique.values()];
  return choices.length?choices[randomInt(choices.length)]:null;
}
module.exports={COLLECTION,MAX,publish,decode,draw,fingerprint};
