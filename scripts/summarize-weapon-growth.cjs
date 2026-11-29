'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function aggregate(shards){
  assert.equal(shards.length,12);assert.equal(new Set(shards.map(s=>s.shard)).size,12);
  for(const s of shards){assert.equal(s.maxStage,20);assert.equal(s.runs.length,6);}
  const runs=shards.flatMap(s=>s.runs),natural=runs.filter(r=>!r.fixedBook),weapons=runs.filter(r=>r.fixedBook);
  assert.equal(natural.length,48);assert.equal(weapons.length,24);assert.equal(new Set(weapons.map(r=>r.fixedBook)).size,12);
  const average=a=>a.length?a.reduce((n,v)=>n+v,0)/a.length:null;
  function group(rows){
    const eligible=rows.filter(r=>r.firstLv5ClearStage!==null&&r.firstLv5ClearStage<=4);
    const attempts=rows.flatMap(r=>r.rows);
    return {campaigns:rows.length,reach5By4:eligible.length,reach5By2:eligible.filter(r=>r.firstLv5ClearStage<=2).length,
      reach5At3Or4:eligible.filter(r=>r.firstLv5ClearStage>=3).length,
      cleared20:rows.filter(r=>r.cleared===20).length,failedAttempts:attempts.filter(r=>!r.battle.win).length,
      attempts:attempts.length,averageCleared:average(rows.map(r=>r.cleared)),
      averageAnswers:average(rows.map(r=>r.totalAnswers)),answerAccuracy:attempts.reduce((n,r)=>n+r.battle.correct,0)/Math.max(1,attempts.reduce((n,r)=>n+r.battle.answers,0)),
      averageFinalAttack:average(rows.map(r=>r.final.attack)),maxFinalAttack:Math.max(...rows.map(r=>r.final.attack)),
      maxFirstLevel:Math.max(...rows.map(r=>r.final.firstLevel||0)),maxOwned:Math.max(...rows.map(r=>r.final.owned)),
      maxMaxed:Math.max(...rows.map(r=>r.final.maxed)),averageGoldSpent:average(rows.map(r=>r.spent))};
  }
  const by=(rows,key)=>Object.fromEntries([...new Set(rows.map(key))].sort().map(k=>[k,group(rows.filter(r=>key(r)===k))]));
  const normal=natural.filter(r=>r.policy==='milestone-dual'&&r.scenario.accuracy>=.7);
  return {schema:1,ceiling:shards[0].ceiling,overall:group(natural),byPolicy:by(natural,r=>r.policy),
    byAccuracy:by(natural,r=>String(r.scenario.accuracy)),byPolicyAccuracy:by(natural,r=>r.policy+':'+r.scenario.accuracy),
    byWeapon:by(weapons,r=>r.fixedBook),normalTarget:group(normal),
    normalCases:normal.map(r=>({school:r.scenario.school,accuracy:r.scenario.accuracy,seed:r.scenario.seed,
      level5:r.firstLv5ClearStage,cleared:r.cleared,finalLevel:r.final.firstLevel,attack:r.final.attack})),
    targetMet:normal.filter(r=>r.firstLv5ClearStage!==null&&r.firstLv5ClearStage<=4).length>=Math.ceil(normal.length*.75)};
}
if(require.main===module){
  const dir=process.argv[2]||'/tmp/growth-shards';
  const shards=fs.readdirSync(dir,{recursive:true}).filter(p=>/^weapon-growth-\d+\.json$/.test(path.basename(p))).map(p=>JSON.parse(fs.readFileSync(path.join(dir,p),'utf8')));
  const result=aggregate(shards);
  fs.writeFileSync('/tmp/weapon-growth-summary.json',JSON.stringify(result,null,2)+'\n');
  console.log('GROWTH_SUMMARY '+JSON.stringify(result));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    '# Weapon growth campaign\n\nNormal milestone-dual, 70/90%: '+result.normalTarget.reach5By4+'/'+result.normalTarget.campaigns+' reach Lv.5 by stage 4.\n\nTarget met (>=75%): '+result.targetMet+'\n\nSee JSON for failure counts and all per-weapon statistics.\n');
}
module.exports={aggregate};
