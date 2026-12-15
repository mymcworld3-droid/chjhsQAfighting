// Read-only stage layout. Server pathRows is authoritative; grouping only reflects actual realm access and independent task receipts.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QAPathJourney=api;})(globalThis,()=>{
 const milestones=[
 ['path-qi-five','煉氣','煉氣'],['path-foundation','築基','築基'],['path-golden','金丹','金丹'],
 ['path-nascent','元嬰','元嬰'],['path-spirit','化神','化神'],['path-void','煉虛','煉虛'],
 ['path-union','合體','合體'],['path-mahayana','渡劫','渡劫'],['path-tribulation','半仙','半仙'],
 ['path-immortal','仙道精進','真仙']
 ];
 // Only live gameplay gates; retired cultivation systems and disabled co-op are excluded.
 const modes=Object.freeze([
  {stage:'path-qi-five',name:'問道試煉',icon:'khanda',threshold:0},
  {stage:'path-qi-five',name:'武器修煉',icon:'book-open',threshold:0},
  {stage:'path-foundation',name:'武器副本',icon:'mountain',threshold:20},
  {stage:'path-qi-five',name:'每日閉關',icon:'yin-yang',threshold:0},
  {stage:'path-mahayana',name:'五仙問鼎',icon:'crown',threshold:1320,currentScoreOnly:true}
 ].map(Object.freeze));
 function unlocks(stage,{score=0,accessScore=score}={}){
  return modes.filter(m=>m.stage===stage).map(m=>({...m,unlocked:!m.planned&&Number(m.currentScoreOnly?score:accessScore)>=m.threshold}));
 }
 function journey(snapshot,catalog){
  if(snapshot?.realmGate?.autoPromotion===true){
   const thresholds=[0,20,80,120,240,480,840,1320,1920,1920];
   const current=milestones.findIndex(m=>m[0]===snapshot.realmGate.currentId);
   const groups=milestones.map((m,i)=>({id:m[0],name:i===9?'真仙':m[1],realmIcon:m[2],target:thresholds[i],rows:[],locked:i>current,done:i<current,claimable:0,claimed:0,completed:0}));
   return {groups,activeId:groups[current]?.id||groups[0].id};
  }
  const byId=new Map((snapshot?.pathRows||[snapshot?.path].filter(Boolean)).map(q=>[q.id,q]));
  const groups=[];
  for(const m of milestones){
   const rows=[...byId.values()].filter(q=>q.realmStage===m[0]);
   if(rows.length)groups.push({id:m[0],name:m[1],realmIcon:m[2],target:rows[0].realmScore,rows,
    locked:rows.some(q=>q.realmLocked),claimable:rows.filter(q=>q.claimable===true&&!q.claimed&&!q.locked&&!q.realmLocked).length,claimed:rows.filter(q=>q.claimed).length,completed:rows.filter(q=>q.complete||q.claimed).length,done:rows.every(q=>q.complete||q.claimed)});
  }
  const active=groups.find(g=>g.id===snapshot?.realmGate?.currentId)||groups.find(g=>!g.locked&&!g.done)||groups.filter(g=>!g.locked).at(-1)||groups[0]||null;
  return {groups,activeId:active?.id||null};
 }
 function promotionSummary(before,after,access){
  const a=access.score(before),b=access.score(after),scoreBefore=Number(before.stats?.totalScore)||0,scoreAfter=Number(after.stats?.totalScore)||0;
  return {scoreBefore,scoreAfter,reserveBefore:Number(before.stats?.realmDungeonGateV1?.reserve)||0,reserveAfter:Number(after.stats?.realmDungeonGateV1?.reserve)||0,hpBonusDelta:access.hpBonus(after)-access.hpBonus(before),
   unlocked:modes.filter(m=>!m.planned&&m.threshold>(m.currentScoreOnly?scoreBefore:a)&&m.threshold<=(m.currentScoreOnly?scoreAfter:b)).map(m=>m.name)};
 }
 return Object.freeze({journey,unlocks,promotionSummary});
});
