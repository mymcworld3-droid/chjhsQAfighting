'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../public/cultivation/manual-rules.js'),C=require('../public/cultivation/bow-weapon-catalog.js'),B=require('../public/cultivation/bow-weapon-rules.js'),W=require('../public/cultivation/weapon-presentation.js'),D=require('../public/cultivation/weapon-dungeon-rules.js'),Rewards=require('../weapon-dungeon-rewards.cjs');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
test('bow weapon attributes use the same realm and star table; live catalog follows release gate',()=>{
 assert.equal(M.RELEASE_BOW_WEAPONS,C.RELEASED);
 for(const b of C.BOOKS){
  assert.equal(M.BY_BOOK[b.id],C.RELEASED?b:undefined);
  assert.deepEqual(M.weaponStats(b.id),M.WEAPON_STATS[b.tierRealm]);
  const stats=M.weaponStats(b.id,5);assert.equal(stats.attack,Math.round(M.WEAPON_STATS[b.tierRealm].attack*1.25));
  assert.equal(W.art(b.id),'/assets/weapons/'+b.id+'-hd.webp');
  const image=fs.readFileSync(path.join(__dirname,'../public',W.art(b.id).slice(1)));assert.equal(image.toString('ascii',8,16),'WEBPVP8X');assert.ok(image[20]&16);assert.equal(image.readUIntLE(24,3)+1,768);assert.equal(image.readUIntLE(27,3)+1,768);
  assert.ok(b.description&&b.skills.every(s=>s.description));
 }
});
test('every bow phase scales by +50% at mastery 20; the shared core retains totem calibration',()=>{
 for(const b of C.BOOKS)for(const s of b.skills){
  const one=M.combatSkillAtLevel(s,1),max=M.combatSkillAtLevel(s,20),stars=M.combatSkillAtLevel(s,20,5);
  for(const k of ['power','initialPower','finalPower','triggerPower','distanceBonus','markBonus','soloBonus']){
   if(s[k]===undefined)continue;
   const reference=s.id==='bow-star-side'?(M.BY_SKILL['gravity-core']||require('../public/cultivation/new-weapon-drafts.js').BY_SKILL['gravity-core']):null;
   const referencePower=reference?M.combatSkillAtLevel(reference,1)[k]:s[k];
   near(one[k],referencePower);near(max[k],referencePower*1.5);near(stars[k],referencePower*1.5*1.25);
  }
  assert.equal(max.weaponLevel,20);
  assert.ok(M.descriptionWithDamage(450,max).includes('目前裝備總攻擊'));
 }
});
test('isolated release candidate reuses owned weapon normalization, unlocks and mastery rewards',()=>{
 const module={exports:{}},source=fs.readFileSync(path.join(__dirname,'../public/cultivation/manual-rules.js'),'utf8');
 vm.runInNewContext(source,{module,require:id=>{assert.equal(id,'./bow-weapon-catalog.js');return {...C,RELEASED:true};}});
 const Q=module.exports;assert.equal(Q.BOOKS.length,M.BOOKS.filter(b=>b.school!=='bow').length+6);
 for(const b of C.BOOKS)for(const level of [1,5,10,20]){
  const state=Q.publicState({books:{[b.id]:{exp:Q.totalExpForLevel(level)}},weaponIds:[b.id,null]});
  assert.equal(state.weaponIds[0],b.id);assert.equal(state.library[0].level,level);
  assert.equal(state.equipped.length,level<5?1:level<10?2:3);
  assert.equal(state.equipmentStats.attack,Q.WEAPON_STATS[b.tierRealm].attack);
  assert.equal(Q.killExpAwards(5,[b.id],b.id)[b.id],Q.expForBeast(5));
 }
});
test('candidate and live Forest pools contain matching-realm bows; Wild stays totem-only and Peak sword-only',()=>{
 for(const realm of ['煉氣','築基','金丹']){
  const catalog=[...M.BOOKS.filter(b=>b.school!=='bow'),...C.BOOKS];
  assert.equal(Rewards.poolFor(realm,D.VINE_ID,catalog).filter(b=>b.school==='bow').length,2);
  assert.ok(Rewards.poolFor(realm,D.WILD_ID,catalog).every(b=>b.weaponType==='totem'));
  assert.equal(Rewards.poolFor(realm,D.WILD_ID,catalog).filter(b=>b.school==='bow').length,0);
  assert.equal(Rewards.poolFor(realm,D.ID,catalog).some(b=>b.school==='bow'),false);
  assert.equal(Rewards.poolFor(realm,D.WILD_ID).filter(b=>b.school==='bow').length,0);
  assert.equal(Rewards.poolFor(realm,D.VINE_ID).filter(b=>b.school==='bow').length,C.RELEASED?2:0);
 }
 assert.equal(Rewards.poolFor('金丹','unknown',[...M.BOOKS,...C.BOOKS]).length,0);
});
test('timed bow control never refreshes on rejoin; route budget cannot consume an unpaid trap',()=>{
 const p=(x,y)=>({x,y}),board={width:15,height:11,blocked:()=>false},sk=C.BY_SKILL['bow-trap-single'],origin=p(3,4),aim=p(7,4);
 let state=B.install(B.fresh(),B.selected(board,origin,sk,aim),sk,{owner:'p',team:0,castId:'trap',attack:450,origin});
 state=B.timed(state,1000,10000);assert.equal(state.zones[0].expiresAt,21000);
 assert.equal(B.timed(state,20000,10000).zones[0].expiresAt,21000);
 assert.equal(B.timed(state,21000,10000).zones.length,0);
 const args={actor:{uid:'e',team:1},route:[p(5,4),p(6,4),aim,p(8,4)],board};
 const short=B.probeRoute(state,{...args,budget:1});assert.equal(short.events.length,0);assert.equal(short.state.zones.length,1);
 const hit=B.probeRoute(state,{...args,budget:3});assert.equal(hit.cost,2);assert.equal(hit.stopped,true);assert.equal(hit.events.length,1);assert.equal(hit.path.at(-1).x,7);assert.equal(hit.state.zones.length,0);
});
