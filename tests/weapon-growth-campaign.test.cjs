'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/cultivation/manual-rules.js');
const {POLICIES,runCampaign,theoreticalCeiling}=require('../scripts/accept-weapon-growth.cjs');
test('growth ceiling reflects every distinct owned weapon, not copies or equipment slots',()=>{
  const ceiling=theoreticalCeiling();
  assert.equal(ceiling.attackBonus,M.BOOKS.length*M.MAX_LEVEL);
  assert.equal(ceiling.cultivationPercent,30*M.BOOKS.length);
  assert.equal(ceiling.attackAt200,200+ceiling.attackBonus);
});
test('new-player campaign plays real first four stages with bounded gold and server receipts',async()=>{
  const result=await runCampaign({school:'sword',accuracy:.7,seed:'a'},POLICIES[2],{maxStage:4});
  assert(result.rows.length>=1&&result.rows.length<=12);
  assert.equal(result.rows[0].before.owned,0);
  assert.equal(result.rows[0].battle.stage,1);
  assert(result.cleared>=1,'introductory trial must be reachable by the reference policy');
  assert.equal(result.final.gold,result.earned-result.spent);
  assert(result.spent<=Math.floor(.65*result.earned));
  console.log('GROWTH_SMOKE '+JSON.stringify({...result,rows:result.rows.map(r=>({stage:r.battle.stage,win:r.battle.win,answers:r.battle.answers,correct:r.battle.correct,natural:r.natural.firstExp,level:r.after.firstLevel,gold:r.after.gold,spent:r.totalSpent,score:r.after.score}))}));
});
