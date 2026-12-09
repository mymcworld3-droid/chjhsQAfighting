'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../public/cultivation/weapon-dungeon-rules.js'),M=require('../public/cultivation/manual-rules.js');
test('Forest v3 progressively strengthens higher tiers while preserving low-tier and escape budgets',()=>{
 const rows=D.VINE_BALANCE;
 assert.equal(rows.length,6);assert.deepEqual(rows.map(r=>r.bossHp),[5.8,7.2,9,11.5,14.5,18]);
 assert.equal(rows[0].bossAtk,.78);assert.equal(rows.at(-1).bossAtk,1.95);
 for(let i=0;i<rows.length;i++){
  assert.equal(rows[i].version,3);assert.equal(rows[i].escapeBudget,2);
  if(i)for(const k of ['bossHp','bossAtk','rootHp','rootAtk','wolfHp','wolfAtk'])assert.ok(rows[i][k]>rows[i-1][k],k);
  const layout=D.layout('round-two',i,D.VINE_ID);assert.equal(layout.weaponDungeon.vineBalance.version,3);assert.equal(layout.enemies.length,7);
 }
});
test('modern prism caps decrease but preserve higher-skill damage and reflection ratio',()=>{
 const a=M.combatSkillAtLevel(M.BY_SKILL['prism-reflect'],1),b=M.combatSkillAtLevel(M.BY_SKILL['prism-scatter'],1);
 assert.ok(Math.abs(a.maxTargetPower-1.53)<1e-10);assert.equal(b.maxTargetPower,1.6);
 assert.ok(b.maxTargetPower>a.maxTargetPower);assert.equal(a.powers.reflected/a.powers.initial,2);
 assert.equal(a.cost,4);assert.equal(b.cost,4);
});
