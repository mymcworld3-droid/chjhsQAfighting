'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2],out=process.argv[3];
const files=fs.readdirSync(dir,{recursive:true}).filter(x=>/^(before|after)-\d+\.json$/.test(path.basename(x)));
const key=r=>JSON.stringify([r.weaponIds,r.mode,r.dungeonId,r.difficulty,r.stage,r.terrain,r.masteryLevel,r.stars,r.seed,r.accuracy]);
function read(side){
 const reports=files.filter(x=>path.basename(x).startsWith(side+'-')).map(x=>JSON.parse(fs.readFileSync(path.join(dir,x))));
 assert.equal(reports.length,36);assert.equal(new Set(reports.map(x=>x.shard)).size,36);
 const rows=reports.flatMap(x=>x.rows);assert.equal(rows.length,5238);assert.equal(new Set(rows.map(key)).size,rows.length);
 return {rows,drops:reports.find(x=>x.shard===0).dropPools};
}
const before=read('before'),after=read('after'),old=new Map(before.rows.map(r=>[key(r),r]));
for(const r of after.rows)assert.ok(old.has(key(r)));
const mean=(rows,k)=>rows.length?rows.reduce((n,r)=>n+(r[k]||0),0)/rows.length:null;
function stats(rows){
 const wins=rows.filter(r=>r.outcome==='win'),stamina=rows.reduce((n,r)=>n+r.staminaSpent,0),damage=rows.reduce((n,r)=>n+r.enemyHpDamage,0);
 return {n:rows.length,wins:wins.length,winRate:wins.length/rows.length,damagePerStamina:stamina?damage/stamina:null,damage,stamina,answers:mean(rows,'answers'),turns:mean(rows,'turns'),remainingHp:mean(rows,'remainingHp'),hpLoss:mean(rows,'observedHpLoss'),movement:mean(rows,'movementSpent'),noSafe:mean(rows,'warningEndTurnsWithoutReachableSafeCell'),winAnswers:mean(wins,'answers')};
}
function groups(fn,filter=()=>true){
 const keys=[...new Set(after.rows.filter(filter).map(fn))].sort();
 return Object.fromEntries(keys.map(k=>{const a=after.rows.filter(r=>filter(r)&&fn(r)===k),b=a.map(r=>old.get(key(r)));return [k,{before:stats(b),after:stats(a),improved:a.filter((r,i)=>r.outcome==='win'&&b[i].outcome!=='win').length,regressed:a.filter((r,i)=>r.outcome!=='win'&&b[i].outcome==='win').length}]}));
}
const solo=r=>r.weaponIds.length===1;
const result={totalPaired:after.rows.length,byWeapon:groups(r=>r.weaponIds[0],solo),byWeaponMastery:groups(r=>r.weaponIds[0]+':'+r.masteryLevel,solo),singleTarget:groups(r=>r.weaponIds[0]+':'+r.terrain,r=>solo(r)&&r.mode==='single-target'),byDungeon:groups(r=>r.dungeonId,r=>r.mode==='dungeon'),byDungeonTier:groups(r=>r.dungeonId+':'+r.difficulty,r=>r.mode==='dungeon'),byWeaponDungeon:groups(r=>r.weaponIds[0]+':'+r.dungeonId,r=>solo(r)&&r.mode==='dungeon'),byPair:groups(r=>r.weaponIds.join('+'),r=>!solo(r)),dropPools:after.drops};
assert.deepEqual(before.drops,after.drops);
fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({totalPaired:result.totalPaired,byWeapon:result.byWeapon,byDungeon:result.byDungeon}));
