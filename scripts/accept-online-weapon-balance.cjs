'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.argv[2]||path.join(__dirname,'..'),shard=Number(process.argv[3]),shards=Number(process.argv[4]),out=process.argv[5];
const M=require(path.resolve(root,'public/cultivation/manual-rules.js')),D=require(path.resolve(root,'public/cultivation/weapon-dungeon-rules.js'));
const {runBattle,v4DropPools}=require(path.resolve(root,'scripts/accept-new-weapon-balance.cjs'));
assert.equal(M.BOOKS.length,18);
const all=[...M.BOOKS.map(b=>[b]),...M.BOOKS.flatMap((b,i)=>M.BOOKS.slice(i+1).map(q=>[b,q]))];assert.equal(all.length,171);
const dungeons=D.CATALOG.flatMap(d=>D.DIFFICULTIES.map(t=>({mode:'dungeon',dungeonId:d.id,difficulty:t.index,stage:t.stage,realm:t.name})));assert.equal(dungeons.length,18);
const singleCases=[...dungeons,{mode:'single-target',terrain:'open'},{mode:'single-target',terrain:'wall'},{mode:'trial',stage:5},{mode:'trial',stage:10},{mode:'trial',stage:20}];
const rows=[];
for(const [i,books] of all.entries()){
 if(i%shards!==shard)continue;
 const single=books.length===1;
 for(const scenario of single?singleCases:dungeons)for(const [masteryLevel,stars] of single?[[1,0],[10,0],[20,5]]:[[10,0]])for(const seed of single?[{seed:'online-a',accuracy:.7},{seed:'online-b',accuracy:1}]:[{seed:'online-a',accuracy:.7}]){
  const row=runBattle(books,scenario,seed,masteryLevel,stars,{modernStats:true,masteryLevel,flightPolicy:true});
  assert.ok(Number.isFinite(row.enemyHpDamage)&&row.staminaSpent>=0);
  if(scenario.mode==='dungeon')assert.equal(row.outcome==='win',row.lordDefeated);
  rows.push(row);
 }
}
assert.equal(rows.length,all.reduce((n,b,i)=>n+(i%shards===shard?(b.length===1?23*3*2:18):0),0));
fs.writeFileSync(out,JSON.stringify({schema:1,shard,shards,rows,dropPools:shard===0?v4DropPools():null}));
console.log('completed '+rows.length+' cases');
