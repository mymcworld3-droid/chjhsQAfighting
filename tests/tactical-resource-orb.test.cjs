const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const normalize=s=>s.replace(/^import .*$/gm,'').replace(/^export /gm,'');
const {resourceOrbValues,ringMarkup}=new Function(normalize(read('public/cultivation/dungeon-quarter-controls.js'))+'\n'+normalize(read('public/cultivation/battle-resource-orb.js'))+'\nreturn {resourceOrbValues,ringMarkup};')();
test('ResourceOrb uses received capacity and clamps display without altering gameplay',()=>{
  assert.deepEqual(resourceOrbValues(4,10),{amount:4,max:10,filled:4});
  assert.deepEqual(resourceOrbValues(15,10),{amount:10,max:10,filled:10});
  assert.deepEqual(resourceOrbValues(-2,10),{amount:0,max:10,filled:0});
  assert.deepEqual(resourceOrbValues(3.5,12),{amount:3.5,max:12,filled:3});
  assert.equal((ringMarkup(12).match(/data-energy-segment=/g)||[]).length,12);
  assert.equal((ringMarkup(10).match(/data-dm-energy-segment=/g)||[]).length,10);
});
test('both controllers mount and update the same ResourceOrb, with existing quiz labels',()=>{
  const trial=read('public/cultivation/tactical-combat.js'),coop=read('public/cultivation/dungeon-map-view.js');
  for(const s of [trial,coop]){assert.match(s,/mountResourceOrb\(/);assert.match(s,/updateResourceOrb\(/);assert.doesNotMatch(s,/tc-bolt-fill/);}
  assert.match(coop,/autoRegeneration\?'自由答題':'答題充能'/);
  assert.match(trial,/me.questions.*R.LIMITS.questions/);
});
