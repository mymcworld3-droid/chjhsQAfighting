'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
test('festival and ordinary weapon dungeons use the same settlement renderer, with event-only rewards',()=>{
 const source=read('cultivation/tactical-combat.js');
 const fn=source.slice(source.indexOf('function dungeonSettlementMarkup('),source.indexOf('async function retryWeaponDungeon('));
 const render=new Function('esc',fn+'\nreturn dungeonSettlementMarkup;')(String);
 const base={info:{id:'ancestral-hall',name:'青雲祖庭',realm:'金丹',difficulty:1},result:{cleared:true,seals:40},win:true,celebrateFresh:true,dungeonCards:'<div class="wd-launch-reward">開山令印 × 40</div>',metrics:'<div>答對 3</div>',manualRecap:'',confirmed:true,launch:true};
 for(const practice of [false,true]){
  const html=render({...base,practice});
  for(const cls of ['wd-result--cleared','wd-result-crest','wd-result-hero','wd-result-body','wd-result-actions','wd-result-collapse'])assert.ok(html.includes(cls),cls);
  assert.match(html,/返回開山試煉/);assert.match(html,/再次挑戰/);
  assert.doesNotMatch(html,/本次未掉落武器|剩餘副本券/);
  if(practice)assert.match(html,/不記錄、不發獎勵/);
 }
 const pending=render({...base,result:null,confirmed:false,dungeonCards:''});
 assert.match(pending,/結算待確認/);assert.match(pending,/data-weapon-dungeon-retry disabled/);
 const fail=render({...base,result:{cleared:false},win:false,dungeonCards:''});
 assert.match(fail,/整裝再戰/);
 assert.match(source,/showModal\(dungeonSettlementMarkup\(\{info:\{\.\.\.state\.weaponDungeon/);
 assert.match(source,/!practice&&result\?\.cleared===true&&Number\.isSafeInteger\(result\.seals\)/);
});
test('one tactical module URL and shared preloading before opening a dungeon',()=>{
 const main=read('main.js'),dungeon=read('cultivation/weapon-dungeons-page.js'),tactical=read('cultivation/tactical-combat.js'),launch=read('cultivation/launch-celebration.js');
 const version=main.match(/modulePath === '\.\/cultivation\/tactical-combat\.js'\) \{\s*loadedModule = await import\(\x60\$\{modulePath\}\?v=([^\x60]+)\x60\)/)[1];
 assert.deepEqual([...dungeon.matchAll(/tactical-combat\.js\?v=([^']+)/g)].map(m=>m[1]),[version,version]);
 assert.match(launch,/preloadTacticalBattle\?\.\(\{ancestral:true\}\)/);
 assert.match(tactical,/if\(isDungeonChannel\(\)\)\{await Promise\.race\(\[preloadTacticalBattle\(\{room:next\}\)/);
});
