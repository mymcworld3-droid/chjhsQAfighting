'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../public/cultivation/weapon-dungeon-rules.js'),M=require('../public/cultivation/manual-rules.js'),Rewards=require('../weapon-dungeon-rewards.cjs');
const C=require('../public/cultivation/bow-weapon-catalog.js');
test('forest has six authentic bow IDs and exact effective odds for all difficulty tiers',()=>{
 const pools=Rewards.previewPools(W.WEAPON_REALMS,W.VINE_ID);
 assert.deepEqual(Object.values(pools).flat().map(b=>b.id).sort(),C.BOOKS.map(b=>b.id).sort());
 const odds=[[30,20,50],[30,20,50],[0,20,80],[0,0,100],[0,0,100],[0,0,100]];
 for(const d of W.DIFFICULTIES){
  const info=W.selection({dungeonId:W.VINE_ID,difficulty:d.index},{allowHidden:true});
  const o=W.dropOdds(d.name,pools);
  assert.deepEqual([o.current,o.lower,o.none],odds[d.index]);
  const counts=[0,0,0];
  for(let value=0;value<100;value++)for(let pick=0;pick<2;pick++){
   const record=M.normalize({}),room={weaponDungeon:{...info,rewardWeaponType:'sword',lowerRealm:'真仙'}};
   const drop=Rewards.roll(room,'u1',record,max=>max===100?value:pick);
   const expected=value<30?pools[d.name]:value<50?pools[info.lowerRealm]:[];
   assert.equal(drop?.id??null,expected[pick]?.id??null);
   if(drop){assert.equal(M.BY_BOOK[drop.id].weaponType,'bow');assert.equal(record.books[drop.id].tierRealm,drop.tierRealm);}
   if(!pick)counts[!drop?2:drop.tierRealm===d.name?0:1]++;
   const saved=structuredClone(record);assert.deepEqual(Rewards.roll(room,'u1',record,()=>{throw Error('replayed roll');}),drop);
   assert.deepEqual(record,saved);
  }
  assert.deepEqual(counts,odds[d.index]);
 }
});
test('duplicate bow upgrades preserve mastery and fixed realm; five-star cap retains copies',()=>{
 const record=M.normalize({}),info=W.selection({dungeonId:W.VINE_ID,difficulty:0},{allowHidden:true});
 for(let i=0;i<8;i++){
  const drop=Rewards.roll({weaponDungeon:info},'u1',record,()=>0);
  assert.equal(drop.id,'bow-volley');assert.equal(drop.refinement,Math.min(5,i));assert.equal(drop.duplicate,i>0);
  if(i===0)record.books[drop.id].exp=123;
  assert.equal(record.books[drop.id].exp,123);assert.equal(M.copyCount(record.books[drop.id]),i+1);
  assert.equal(record.books[drop.id].tierRealm,'築基');
 }
});
test('malformed forest difficulty, forged realm and unknown dungeon cannot roll',()=>{
 for(const info of [{id:W.VINE_ID,difficulty:0,realm:'金丹'},{id:W.VINE_ID,difficulty:6,realm:'渡劫'},{id:'fake',difficulty:0,realm:'築基'}]){
  const rec=M.normalize({});assert.equal(Rewards.roll({weaponDungeon:info},'u1',rec,()=>{throw Error('invalid roll');}),null);assert.equal(Object.keys(rec.books).length,0);
 }
});
