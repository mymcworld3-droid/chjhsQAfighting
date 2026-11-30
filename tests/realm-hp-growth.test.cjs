'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const Access=require('../public/cultivation/training-access-rules.js');
const Raid=require('../raid-authority.cjs');

test('each breakthrough after Foundation adds 100 max HP, once per realm',()=>{
  for(const [cultivation,bonus] of [[0,0],[17,0],[20,0],[79,0],[80,100],[119,100],
    [120,200],[239,200],[240,300],[479,300],[480,400],[840,500],
    [1320,600],[1920,700],[99999,700]]) {
    assert.equal(Access.hpBonus({stats:{totalScore:cultivation}}),bonus,`score ${cultivation}`);
  }
  const attained={stats:{totalScore:82},trainingAccess:{version:2,highestRealmScore:240}};
  assert.equal(Access.hpBonus(attained),300,'previously earned realm HP remains after score deduction');
  const legacy={stats:{totalScore:2},cultivationTraining:{
    announced:true,equippedCore:{type:'sword'}},nascentSoulGrowth:{version:1,branches:{attack:1}}};
  assert.equal(Access.hpBonus(legacy),200,'legacy unlocks receive corresponding health');
});

test('browser combat applies earned realm HP and ignores retired nascent wrappers without saving it',()=>{
  const user={stats:{attack:200,hp:900,maxHp:1000,totalScore:240}};
  const window={QATrainingAccessRules:Access,getCurrentUserData:()=>user,getNascentSoulBattleSnapshot:()=>null,
    addEventListener:()=>{}};
  const document={readyState:'loading',addEventListener:()=>{}};
  const source=read('public/cultivation/cultivation-combat-stats.js')
    .replace(/^import .*;\n/gm,'');
  vm.runInNewContext(source,{window,document,console,Math,Number,CustomEvent:class {}});
  assert.deepEqual(JSON.parse(JSON.stringify(window.getCombatStats())),{attack:200,maxHp:1300,hp:1170});
  window.getNascentSoulBattleSnapshot=()=>({attackFlat:35,maxHpFlat:250});
  assert.deepEqual(JSON.parse(JSON.stringify(window.getCombatStats())),{attack:200,maxHp:1300,hp:1170});
  assert.equal(user.stats.maxHp,1000,'stored base maxHp must not be inflated');
  user.stats.totalScore=79;
  assert.equal(window.getCombatStats().maxHp,1000,'below Golden Core has no realm or retired soul bonus');
});

test('server trusted raid HP matches the browser even with retired growth saved on the account',()=>{
  const user={stats:{attack:200,maxHp:1000,totalScore:240}};
  const plain=Raid.trustedRaidPlayerSnapshot(user,'h');
  assert.equal(plain.maxHp,1300);
  assert.equal(plain.baseMaxHp,1300);
  assert.equal(plain.combatPower,660);
  const core={type:'ocean',grade:1};
  user.cultivationTraining={coreEnabled:true,equippedCore:core};
  user.nascentSoulGrowth={version:1,branches:{attack:10,vitality:10,core:10,cultivation:10}};
  const evolved=Raid.trustedRaidPlayerSnapshot(user,'h');
  assert.equal(evolved.baseMaxHp,1300);
  assert.equal(evolved.maxHp,1300);
  assert.equal(evolved.atk,200);
});

test('combat power UI explicitly includes realm HP, without counting it as an equipped artifact',()=>{
  const user={stats:{attack:200,maxHp:1000,totalScore:240}};
  const window={getCurrentUserData:()=>user,
    getEquippedGoldenCoreBattleSnapshot:()=>null,getNascentSoulBattleSnapshot:()=>null};
  const context={window,QATrainingAccessRules:Access,QASoulboundPool:require('../public/cultivation/soulbound-pool.js'),
    ARTIFACT_EQUIP_SLOTS:[],getArtifactById:()=>null,realmOrderByName:()=>0};
  const source=read('public/cultivation/combat-power.js')
    .replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
  vm.runInNewContext(source+'\nthis.calculate=getCurrentCombatPower;',context);
  assert.equal(context.calculate().base,660);
  assert.equal(context.calculate().equipment,0);
});
