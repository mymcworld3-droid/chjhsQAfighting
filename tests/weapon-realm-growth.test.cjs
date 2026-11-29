'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js');
const {profiles,weighted,longGrowth}=require('../scripts/accept-weapon-realm-growth.cjs');
test('all tier basics have equal-cost numeric advantage and all special cycles count setup',()=>{
 if(M.BOOKS.length!==12)return;
 const rows=profiles();assert.equal(rows.length,12);
 for(const school of ['sword','body']){
  const groups=['煉氣','築基','金丹'].map(tier=>rows.filter(r=>r.school===school&&r.tier===tier));
  for(const g of groups)assert.equal(g.length,2);
  for(let i=1;i<groups.length;i++)assert(Math.min(...groups[i].map(r=>r.base))>Math.max(...groups[i-1].map(r=>r.base)));
 }
 for(const row of rows){assert.equal(row.advanced.length,2);assert(row.cycles.length>=2);for(const c of row.cycles){assert(c.stamina>0&&c.power>0&&Number.isFinite(c.efficiency));}}
 assert.equal(rows.find(r=>r.id==='sword-flight').cycles[0].stamina,6);
 assert.equal(rows.find(r=>r.id==='body-gravity').cycles[0].stamina,9);
});
test('long-growth sensitivity caps mastery and preserves XP receipts and flat live attack rule',()=>{
 if(M.BOOKS.length!==12)return;
 const {rows}=longGrowth();assert.equal(rows.at(-1).maxed,12);assert.equal(rows.at(-1).current,240);assert.equal(rows.at(-1).proposed,308);
 const one={books:{'sword-time':{exp:M.MAX_EXP}}};assert.equal(M.manualAttackBonus(one),20);assert.equal(weighted(one),32);
});

test('matched advanced source and paid setup cycles meet realm efficiency references',()=>{
 if(M.BOOKS.length!==12)return;
 const rows=profiles();
 const wind=M.BY_SKILL['wind-thousand'],flight=M.BY_SKILL['flight-break'];
 assert.equal(flight.cost,wind.cost);assert.equal(flight.power/wind.power,1.25);
 const weave=rows.find(r=>r.id==='sword-weave'),time=rows.find(r=>r.id==='sword-time');
 assert.equal(weave.cycles[1].efficiency,.75);
 assert(time.cycles[1].efficiency>=time.target);
 assert.equal(M.BY_SKILL['time-union'].maxTargetPower,4*M.BY_SKILL['time-union'].power);
 assert.equal(M.BY_SKILL['weave-domain'].powers.polygon,4.2);
});

test('neutral controlled single-target battle uses real engine and attributes all spent stamina',()=>{
 const {runBattle}=require('../scripts/accept-new-weapon-balance.cjs');
 const row=runBattle([M.BY_BOOK['sword-wind']],{mode:'single-target',terrain:'open'},{seed:'realm-smoke',accuracy:.9},1,0,{masteryLevel:10});
 assert.equal(row.initialEnemyHp,2400);
 assert(row.enemyHpDamage<=2400);
 assert.equal(Object.values(row.actionStats).reduce((n,v)=>n+v.stamina,0),row.staminaSpent);
 assert.equal(Object.values(row.actionStats).reduce((n,v)=>n+v.damage,0),row.enemyHpDamage);
 assert(row.actions>0);
});
