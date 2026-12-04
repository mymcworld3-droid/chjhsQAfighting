const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('real settled trial reserves a one-time account story; no duplicate trial reward',()=>{
 const s=read('tactical-combat-api.cjs');
 assert.match(s,/if\(s.status!=='finished'\|\|s.moyuanQuizOnly\)return updates/);
 assert.match(s,/if\(cleared\)\{[\s\S]*?moyuanStoryV1/);
 assert.match(s,/progress\?\.completedAtMs\)return \{seen:true\}/);
 assert.match(s,/moyuanPending:false/);
 assert.match(s,/moyuanQuizOnly\)throw error/);
 const client=read('public/cultivation/tactical-combat.js');
 assert.match(client,/state\.rewarded\?\.includes\(uid\)&&state\.moyuanPending\)\{launchMoyuanEncounter/);
 assert.match(client,/moyuanStory:true/);
 assert.match(client,/state\.moyuanPending=false;removeMoyuanEncounter\(\);hideModal\(\);resultDialog\(\)/);
});
test('formal scene reuses cleared map and real verified questions, not the preview answer controls',()=>{
 const s=read('public/cultivation/stage2-simulator.js');
 assert.match(s,/state=structuredClone\(source\)/);
 assert.match(s,/if\(formal\)\{void askFormal\(\);return;\}/);
 assert.match(s,/bridge\.answer\(q\.id,i,/);
 assert.match(s,/if\(formal\)await saveFormal\(\)/);
 assert.match(s,/\$\('wrong'\)\.hidden=true/);
});
