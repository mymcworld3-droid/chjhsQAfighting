'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../public/cultivation/training-access-rules.js');
test('activity thresholds, permanent access, and account isolation',()=>{
 for(const [score,weapon,golden] of [[0,false,false],[19,false,false],[20,true,false],[79,true,false],[80,true,true],[120,true,true]]){
  const p={uid:'u',stats:{totalScore:score}};
  assert.equal(A.activityAllowsAccount(p,'u','weapon-dungeon'),weapon);
  assert.equal(A.activityAllowsAccount(p,'u','demon-domain'),golden);
  assert.equal(A.activityAllowsAccount(p,'u','sandbox'),golden);
  assert.equal(A.activityAllowsAccount(p,'other','sandbox'),false);
 }
 assert.equal(A.activityAllowsAccount(null,'u','sandbox'),false);
 assert.equal(A.activityAllows({stats:{totalScore:0},trainingAccess:{version:2,highestRealmScore:80}},'sandbox'),true);
 assert.equal(A.activityAllows({stats:{totalScore:999}},'toString'),false);
});
