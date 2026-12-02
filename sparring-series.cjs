'use strict';
const MAX={single:1,bo3:3,bo5:5},OFFER_MS=30000;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
function empty(){return {played:0,wins:[0,0],draws:0,complete:false,winner:null};}
function finish(room,result){
  const cap=MAX[room.settings.series||'single'],prior=room.seriesScore||empty();
  if(!cap||prior.complete||prior.played>=cap||!['draw',...room.members.map(m=>m.uid)].includes(result.winner))fail('系列賽結算無效');
  const wins=[...prior.wins],draws=prior.draws+(result.winner==='draw'?1:0),played=prior.played+1;
  if(result.winner!=='draw')wins[room.members.findIndex(m=>m.uid===result.winner)]++;
  const complete=Math.max(...wins)>=Math.ceil(cap/2)||played>=cap;
  return {...room,seriesScore:{played,wins,draws,complete,winner:complete?(wins[0]===wins[1]?'draw':room.members[wins[0]>wins[1]?0:1].uid):null},rematch:null};
}
function offer(room,now){
  const o=room.rematch;
  return o&&o.matchId===room.matchId&&o.expiresAtMs>now&&!(room.returnedUids||[]).length?o:null;
}
function project(room,uid,now){
  const o=offer(room,now),score=room.seriesScore||empty(),i=room.members.findIndex(m=>m.uid===uid);
  return {series:{played:score.played,selfWins:score.wins[i],opponentWins:score.wins[1-i],draws:score.draws,complete:score.complete,winner:score.complete?(score.winner==='draw'?'draw':score.winner===uid?'win':'loss'):null,maxGames:MAX[room.settings.series||'single']},canRematch:room.status==='finished'&&!(room.returnedUids||[]).length,
    rematch:o?{id:o.id,expiresAtMs:o.expiresAtMs,remainingMs:o.expiresAtMs-now,offeredBySelf:o.uid===uid}:null};
}
module.exports={empty,finish,offer,project,OFFER_MS};
