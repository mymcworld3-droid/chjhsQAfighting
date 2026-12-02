'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js');
const Bonus=require('../public/cultivation/answer-cultivation-bonus.js');
test('all ten native realms use the same level curve with increasing XP costs',()=>{
 for(const [i,realm] of ['煉氣','築基','金丹','元嬰','化神','煉虛','合體','渡劫','半仙','真仙'].entries()){
  const factor=1+i*.5;
  for(let level=1;level<=20;level++){
   const xp=M.totalExpForLevel(level,realm);
   assert.equal(xp,M.totalExpForLevel(level)*factor);
   assert.equal(M.levelForExp(xp,realm),level);
   if(level>1)assert.equal(M.levelForExp(xp-1,realm),level-1);
  }
  assert.equal(M.maxExp(realm),4180*factor);
  assert.equal(M.upgradeQuote(0,realm).gold,80*factor);
  assert.equal(M.upgradeQuote(M.totalExpForLevel(10,realm),realm),null);
 }
});
test('every public weapon uses its native realm, with stable legacy migration and real XP gains',()=>{
 for(const book of M.BOOKS){
  const id=book.id,factor=M.xpMultiplier(book.tierRealm);
  const old={books:{[id]:{exp:280,refinement:2}},weaponIds:[id,null]};
  const record=M.normalize(old);
  assert.equal(record.books[id].exp,280*factor);
  assert.deepEqual(M.normalize(record),record);
  assert.equal(M.publicState(record).library[0].level,5);
  assert.equal(M.publicState(record).library[0].skills.filter(s=>s.unlocked).length,2);
  record.books[id].exp+=1;
  assert.equal(M.normalize(record).books[id].exp,280*factor+1);
  assert.equal(M.publicState(record).library[0].upgrade.gold,(120*factor-1)*2);
  const full=M.normalize({books:{[id]:{exp:4180}},weaponIds:[id,null]});
  assert.equal(full.books[id].exp,M.maxExp(id));
  assert.equal(Bonus.maxedWeapons(full,M),1);
  assert.equal(M.publicState(full).library[0].level,20);
 }
});
