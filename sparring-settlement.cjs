'use strict';
// B10. A receipt is one immutable, server-derived result per match.
// Never call tactical rewards, rankings, task counters or account updates.
const {createHash}=require('node:crypto');
const S=require('./sparring-contract.cjs');
const fail=(msg,status=409)=>{throw Object.assign(Error(msg),{status});};
const id=matchId=>createHash('sha256').update(JSON.stringify(['sparring-settlement-v1',matchId])).digest('hex');
function build(match,room,state,now){
  const b=state?.board,limit=S.RULES.turnBased.turnLimit;
  if(match?.mode!==S.MODE||match.status!=='pending'||room?.status!=='active'||room.id!==match.roomId||room.matchId!==match.id||
    state.phase!=='finished'||b?.status!=='finished'||b.sparringCombat!==true||b.id!==match.id||
    !Number.isSafeInteger(state.windows)||state.windows<0||state.windows>limit||
    !Array.isArray(b.actors)||b.actors.length!==2||!Array.isArray(room.members)||room.members.length!==2||
    !Array.isArray(match.teams)||match.teams.length!==2)fail('無效的切磋結算');
  const actors=match.teams.map((t,i)=>{
    const a=b.actors.find(x=>x.uid===t.uid),m=room.members[i];
    if(!a||m.uid!==t.uid||m.team!==t.team||a.team!==t.uid||
      !/^[a-f0-9]{64}$/.test(m.seatId||'')||!Number.isFinite(a.hp)||!Number.isFinite(a.maxHp)||a.maxHp<=0||a.hp<0||a.hp>a.maxHp)fail('結算角色資料不一致');
    return {uid:a.uid,hp:a.hp,maxHp:a.maxHp};
  });
  if(actors[0].uid===actors[1].uid)fail('結算成員重複');
  const [a,c]=actors;let winner;
  if(b.finishReason==='hp'){
    if(a.hp>0&&c.hp>0)fail('生命尚未歸零');
    winner=a.hp===0&&c.hp===0?'draw':a.hp>0?a.uid:c.uid;
  }else if(b.finishReason==='turn-limit'){
    if(state.windows!==limit)fail('尚未達到回合上限');
    const delta=a.hp/a.maxHp-c.hp/c.maxHp;
    winner=Math.abs(delta)<1e-9?'draw':delta>0?a.uid:c.uid;
  }else fail('未授權的結算原因');
  if(winner!==b.winner)fail('結算勝負不一致');
  const receiptId=id(match.id),finishedAtMs=b.updatedAtMs;
  if(!Number.isSafeInteger(finishedAtMs)||finishedAtMs<match.createdAtMs||finishedAtMs>now)fail('結算時間無效');
  const result={receiptId,matchId:match.id,roomId:room.id,winner,reason:b.finishReason,windows:state.windows,finishedAtMs,actors};
  return {mode:S.MODE,kind:'settlement',version:1,matchId:match.id,roomId:room.id,seats:room.members.map(m=>({uid:m.uid,seatId:m.seatId})),result};
}
function authorize(match,receipt,uid,seatId){
  if(!receipt||receipt.mode!==S.MODE||receipt.kind!=='settlement'||receipt.version!==1||receipt.matchId!==match.id||receipt.roomId!==match.roomId||
    receipt.result?.receiptId!==id(match.id)||JSON.stringify(receipt.result)!==JSON.stringify(match.result)||match.quiz?.phase!=='finished')fail('切磋結算資料不一致');
  if(!receipt.seats?.some(s=>s.uid===uid&&s.seatId===seatId))fail('非此場次席位',403);
}
module.exports={id,build,authorize};
