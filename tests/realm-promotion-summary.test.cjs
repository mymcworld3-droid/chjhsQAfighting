const {test}=require('node:test'),assert=require('node:assert/strict');
const J=require('../public/cultivation/quest-path-journey.js'),A=require('../public/cultivation/training-access-rules.js'),Gate=require('../realm-dungeon-gate.cjs'),R=require('../public/cultivation/quest-rules.js');
const claimed={pathClaimed:R.PATH.map(q=>q.id)};
const player=(score,highest,reserve)=>({stats:{totalScore:score,realmDungeonGateV1:{manualPromotion:true,highestScore:highest,reserve}}});
test('promotion reports confirmed effective/reserve transfer and only actual live unlocks',()=>{
 const before=player(79,20,41),next=Gate.promote(before.stats,claimed,'path-golden');
 const after={stats:{totalScore:next.score,realmDungeonGateV1:next.state}};
 assert.deepEqual(J.promotionSummary(before,after,A),{scoreBefore:79,scoreAfter:119,reserveBefore:41,reserveAfter:1,hpBonusDelta:100,unlocked:['魔域']});
 assert.equal(Gate.promote(after.stats,claimed,'path-golden'),null);
});
test('foundation unlocks weapon dungeon, not sandbox or duplicate reward',()=>{
 const before=player(19,0,1),next=Gate.promote(before.stats,claimed,'path-foundation');
 const after={stats:{totalScore:next.score,realmDungeonGateV1:next.state}};
 assert.deepEqual(J.promotionSummary(before,after,A).unlocked,['武器副本']);
 assert.equal(J.promotionSummary(after,after,A).hpBonusDelta,0);
 assert.deepEqual(J.promotionSummary(after,after,A).unlocked,[]);
});
