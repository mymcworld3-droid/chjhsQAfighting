'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
const html=read('public/index.html');
const css=read('public/styles/home-wireframe.css');
const js=read('public/cultivation/home-wireframe.js');
const battle=read('public/cultivation/tactical-combat.js');
const Ecology=require('../public/cultivation/home-trial-ecology.js');
const Rules=require('../public/cultivation/tactical-rules.js');

test('homepage retains original player realm card, six shortcuts and main PvE action',()=>{
  assert.match(html,/id="xiuxian-panel"/);
  assert.match(html,/class="home-wireframe-rail is-left"/);
  assert.match(html,/class="home-wireframe-rail is-right"/);
  for(const action of ['path','rank','store','quest','meditation','learning']){
    assert.equal(html.split('data-home-action="'+action+'"').length-1,1,action);
    assert.match(js,new RegExp("case '"+action+"'"));
  }
  for(const id of ['quest-open','xiuxian-meditate','sect-learning-entry','xiuxian-path','btn-home-start','quest-spotlight']){
    assert.equal(html.split('id="'+id+'"').length-1,1,id);
  }
  assert.match(html,/id="btn-home-start"[^>]+onclick="startQuizFlow\(\)"/);
  assert.match(js,/window\.openQingyunWardrobe\(\)/);
  assert.match(html,/data-home-action="store" aria-label="幻化"/);
  assert.match(html,/id="page-launch-wardrobe"/);
  assert.doesNotMatch(html,/class="launch-wardrobe-entry"/);
  assert.doesNotMatch(html,/data-target="page-store"/);
  assert.doesNotMatch(html,/id="btn-home-pvp"|>鬥法論道<|我的訂正進度|home-correction-panel|home-correction-meter|home-correction-open/);
  assert.doesNotMatch(css,/btn-home-pvp|home-correction-card/);
  assert.doesNotMatch(js,/home-correction-progress|home-correction-panel/);
});


test('the four-point Learning shortcut opens the full-width list of learning features',()=>{
  assert.match(html,/data-home-action="learning"[^>]*><span class="home-learning-star"[^>]*>✦<\/span><span>學習/);
  assert.doesNotMatch(html,/data-home-action="raid"|id="sect-raid-entry"/);
  assert.doesNotMatch(read('public/main.js'),/cultivation\/raid-mode\.js/);

  let destination;
  const window={switchToPage:page=>{destination=page;}};
  const document={readyState:'loading',addEventListener(){}};
  vm.runInNewContext(js.replace(/^import .*$/gm,'')+"\nactivate('learning');",{document,window});
  assert.equal(destination,'page-learning');

  const page=html.match(/<section id="page-learning"[\s\S]+?<\/section>/)?.[0];
  assert.match(page,/class="page-section hidden"/);
  assert.match(page,/switchToPage\('page-home'\)/);
  assert.match(page,/<button class="learning-feature" id="daily-english-vocabulary"[^>]+onclick="switchToPage\('page-daily-vocabulary'\)"/);
  assert.match(page,/<strong>每日英文單字<\/strong>/);
  assert.match(html,/<section id="page-daily-vocabulary" class="page-section hidden"/);
  assert.match(html,/<script type="module" src="cultivation\/daily-vocabulary-page\.js\?/);
  assert.match(read('public/styles/learning-page.css'),/\.learning-feature\s*\{[^}]*width: 100%;/);
});


test('shortcut columns are in the page grid instead of viewport-fixed overlays',()=>{
  assert.match(css,/\.home-wireframe-rail\.is-left\{grid-area:left\}/);
  assert.match(css,/\.home-wireframe-rail\.is-right\{grid-area:right\}/);
  assert.doesNotMatch(css,/position:\s*fixed/);
  assert.match(css,/visibility:hidden!important;pointer-events:none!important/);
});

test('cultivation card uses approved wood, corner lines, and existing progress',()=>{
  assert.match(css,/background:rgba\(48,41,31,\.95\)!important/);
  assert.match(css,/top left\/12px 1px/);
  assert.match(css,/bottom right\/1px 12px/);
  assert.match(css,/\.xiuxian-bar>#xiuxian-progress\{background:linear-gradient/);
  assert.match(html,/id="xiuxian-progress" style="width:0%"/);
});

test('large circle displays current question-trial terrain image instead of a realm emblem',()=>{
  assert.match(html,/id="home-trial-ecology-image"/);
  assert.match(html,/id="home-trial-ecology-name"/);
  assert.match(html,/id="home-trial-ecology-stage"/);
  assert.doesNotMatch(html,/home-disc-symbol|走入宗門|生態觀景/);
  assert.match(css,/\.home-realm-disc img\{/);
  assert.match(css,/object-fit:cover/);
  assert.match(js,/Ecology\.fromBattle\(data\.state\)/);
  assert.match(js,/Ecology\.fromProgress\(info,Tactical\)/);
  assert.match(battle,/xiuxian:tactical-trial-updated/);
  assert.match(battle,/detail:\{uid,trial:next\.trial,terrain:next\.terrain,map:next\.map\}/);
});


test('each of the five real game biomes resolves to existing CG art',()=>{
  const biomeToId={0:'bamboo',13:'desert',14:'snow',2:'water',16:'ruins'};
  for(const [terrain,id] of Object.entries(biomeToId)){
    const view=Ecology.fromBattle({mode:'pve',trial:{stage:7,title:'真實關卡地形'},terrain:Number(terrain),map:'courtyard'});
    assert.equal(view.id,id);
    assert.equal(view.stage,7);
    assert.equal(view.name,'真實關卡地形');
    assert.equal(view.image,'assets/home-v2/portal-'+id+'.webp');
    assert.equal(view.smallImage,'assets/home-v2/portal-'+id+'-320.webp');
    assert.equal(fs.existsSync(path.join(base,'public',view.image)),true,view.image);
    assert.equal(fs.existsSync(path.join(base,'public',view.smallImage)),true,view.smallImage);
  }
  assert.equal(Ecology.fromBattle({mode:'pvp',trial:{stage:4},terrain:2}),null);
  assert.equal(Ecology.fromBattle({mode:'pve'}),null);
});


test('saved stage is deterministically reconstructed using the same trial generator',()=>{
  const seed='home-ecology-stage-test';
  for(const stage of [1,2,3,12]){
    const ground=Rules.stageLayout(seed,stage,2);
    const picture=Ecology.fromProgress({seed,stage},Rules);
    assert.equal(picture.stage,stage);
    assert.equal(picture.name,ground.title);
    assert.equal(picture.id,Ecology.resolveFromTerrain(ground.terrain).id);
  }
  assert.equal(Ecology.fromProgress({},Rules),null);
  assert.equal(Ecology.fromProgress({seed:'',stage:1},Rules),null);
  assert.equal(Ecology.fromProgress({seed,stage:0},Rules),null);
});


test('daily task, JSON/AI bank, and original battle systems stay mounted',()=>{
  assert.match(html,/class="home-daily-progress"/);
  assert.match(html,/id="quest-spotlight-slot"/);
  assert.match(read('public/cultivation/quest-system.js'),/recommendedDailyQuest\(\)/);
  assert.match(read('public/main.js'),/\.\/cultivation\/home-wireframe\.js/);
  assert.ok(read('ai-question-bank.cjs').length>100);
  assert.ok(read('daily-meditation-api.cjs').length>100);
  assert.match(battle,/window\.startBattleMatchmaking=\(\)=>open\('pvp'\)/);
  assert.doesNotMatch(js,/runTransaction|\.update\(/);
});


test('landscape uses the frozen 26:44:30 tracks and compact variant without new layouts',()=>{
  assert.match(css,/grid-template-columns:minmax\(0,26fr\) minmax\(0,44fr\) minmax\(0,30fr\)/);
  assert.match(css,/"realm emblem shortcuts"/);
  assert.match(css,/--home-scene-size:clamp\(180px,min\(30vw,48dvh\),420px\)/);
  assert.match(css,/grid-template-columns:minmax\(0,27fr\) minmax\(0,43fr\) minmax\(0,30fr\)/);
  assert.match(css,/--home-cta-height:48px/);
  assert.equal((html.match(/id="btn-home-start"/g)||[]).length,1);
  assert.match(html,/id="btn-home-start"[^>]+onclick="startQuizFlow\(\)"/);
  assert.match(html,/id="btn-home-free-quiz"[^>]+onclick="startFreeQuizFlow\(\)"/);
});

test('portrait keeps full-width realm and existing supporting content after trial',()=>{
  const portrait=css.slice(css.indexOf('/* Use the compact layout'));
  assert.match(portrait,/"realm realm realm"\s*"left emblem right"\s*"practice practice practice"\s*"daily daily daily"\s*"records records records"\s*"learning learning learning"/);
  assert.match(portrait,/clamp\(48px,14vw,64px\) minmax\(0,1fr\) clamp\(48px,14vw,64px\)/);
  assert.match(portrait,/:is\(\.home-profile-column,\.home-trial-column,\.home-shortcut-column\)\{display:contents\}/);
  assert.match(portrait,/\.home-spirit-stones\{\s*grid-area:realm/);
  assert.match(portrait,/\.home-wireframe-rail\{\s*position:relative;display:flex/);
  assert.match(portrait,/\.home-shortcut--diamond::before\{display:none!important\}/);
  assert.match(portrait,/\.home-practice\{width:min\(76%,350px\)/);
  assert.match(portrait,/:has\(#home-learning-slot:empty\)/);
  assert.match(portrait,/:has\(\.home-daily-progress>#quest-spotlight-slot\[hidden\]\):has\(#home-learning-slot:empty\)/);
  assert.doesNotMatch(css,/position:\s*fixed/);
  assert.doesNotMatch(js,/document\.body\.appendChild\(homeLeftRail\)|home-rails-portal|syncPortraitRails/);
  assert.match(html,/home-wireframe\.css\?v=20261210-scene-preload/);
});

test('daily progress, records and correction host preserve single instances and landscape profile order',()=>{
  const column=html.match(/<div class="home-profile-column">([\s\S]*?)<div id="home-learning-slot"><\/div>\s*<\/div>/)?.[1];
  assert.ok(column);
  assert.ok(column.indexOf('id="xiuxian-panel"')<column.indexOf('class="home-daily-progress"'));
  assert.ok(column.indexOf('class="home-daily-progress"')<column.indexOf('class="home-records"'));
  const growth=read('public/cultivation/player-growth-feedback.js');
  assert.match(growth,/getElementById\('home-learning-slot'\)/);
  assert.match(growth,/host\.appendChild\(slot\)/);
  assert.match(css,/#home-learning-slot:empty\{display:none\}/);
});


test('landscape follows approved unequal column proportions and the same seven shortcuts',()=>{
  assert.match(css,/grid-template-columns:minmax\(0,26fr\) minmax\(0,44fr\) minmax\(0,30fr\)/);
  assert.match(css,/\.home-practice\{[\s\S]*?width:min\(100%,360px\)/);
  assert.match(css,/\.home-shortcut-column\{\s*grid-area:shortcuts;display:grid/);
  const rail=html.match(/<div class="home-shortcut-column">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(rail);
  assert.equal((rail.match(/data-home-action="/g)||[]).length,7);
});

test('the four secondary homepage actions are diamonds and meditation/learning/demon domain are wide rectangles',()=>{
  const diamonds=['path','rank','store','quest'],wide=['meditation','learning','demon-domain'];
  for(const action of diamonds){
    const markup=html.match(new RegExp('<button class="home-wireframe-shortcut ([^"]+)"[^>]*data-home-action="'+action+'"'));
    assert.ok(markup,'shortcut '+action+' exists');
    assert.equal(markup[1],'home-shortcut--diamond',action+' is a diamond');
    assert.match(js,new RegExp("case '"+action+"'"),action+' keeps its navigation handler');
  }
  for(const action of wide){
    const markup=html.match(new RegExp('<button class="home-wireframe-shortcut ([^"]+)"[^>]*data-home-action="'+action+'"'));
    assert.ok(markup,'shortcut '+action+' exists');
    assert.equal(markup[1],'home-shortcut--wide',action+' is a wide rectangle');
  }
  assert.equal((html.match(/home-shortcut--diamond"/g)||[]).length,4);
  assert.equal((html.match(/home-shortcut--wide"/g)||[]).length,3);
  assert.match(css,/\.home-shortcut--diamond::before\s*\{[^}]*rotate\(45deg\)/s);
  assert.match(css,/\.home-shortcut--wide\s*\{[^}]*width:100%/s);
  assert.match(css,/\.home-shortcut--wide\s*\{[^}]*max-width:none/s);
  assert.match(css,/@media \(min-width:700px\) and \(max-width:899px\)/);
  assert.match(css,/@media \(max-width:699px\)/);
  assert.match(css,/pointer-events:none;/);
  assert.match(css,/touch-action:manipulation/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});



test('landscape has four utility diamonds and three full-width stacked meditation, learning and demon domain buttons',()=>{
  assert.match(html,/<output id="home-spirit-stones"[^>]*aria-live="polite"/);
  assert.match(html,/<strong id="home-spirit-stones-count">—<\/strong>/);
  assert.doesNotMatch(html,/class="home-wide-actions"/);
  const left=html.match(/<aside class="home-wireframe-rail is-left"[^>]*>([\s\S]*?)<\/aside>/)?.[1];
  const right=html.match(/<aside class="home-wireframe-rail is-right"[^>]*>([\s\S]*?)<\/aside>/)?.[1];
  assert.ok(left&&right);
  assert.deepEqual([...left.matchAll(/data-home-action="([^"]+)"/g)].map(m=>m[1]),['path','rank','store']);
  assert.deepEqual([...right.matchAll(/data-home-action="([^"]+)"/g)].map(m=>m[1]),['quest','meditation','learning','demon-domain']);
  assert.match(css,/"stones stones"\s*"path quest"\s*"rank store"\s*"meditation meditation"\s*"learning learning"\s*"demon demon"/);
  assert.match(css,/"stones stones stones stones"\s*"path rank quest store"\s*"meditation meditation meditation meditation"\s*"learning learning learning learning"\s*"demon demon demon demon"/);
  assert.match(css,/\.home-shortcut--wide\{[^}]*width:100%;[^}]*max-width:none;[^}]*flex-direction:row/s);
  assert.match(css,/\.home-wireframe-rail\{display:contents\}/);
  assert.match(html,/home-wireframe\.css\?v=20261210-scene-preload/);
  assert.match(read('public/main.js'),/modulePath === '\.\/cultivation\/home-wireframe\.js'/);
});


test('spirit-stone readout formats actual signed-in stats, tracks changes, and clears on account switch',()=>{
  assert.match(js,/player\?\.stats\?\.gold/);
  const amount={textContent:'—'},host={dataset:{}};
  let player={uid:'u1',stats:{gold:5602}},user={uid:'u1'};
  const document={readyState:'loading',addEventListener(){},
    getElementById(id){return id==='home-spirit-stones-count'?amount:id==='home-spirit-stones'?host:null;}};
  const context=vm.createContext({document,getMainUser:()=>user,
    window:{getCurrentUserData:()=>player},globalThis:{QAHomeTrialEcology:{},QATactical:{}}});
  vm.runInContext(js.replace(/^import .*$/gm,''),context);
  const refresh=()=>vm.runInContext('refreshSpiritStones()',context);
  refresh();assert.equal(amount.textContent,'5,602');assert.equal(host.dataset.balanceLoaded,'true');
  player.stats.gold=0;refresh();assert.equal(amount.textContent,'0');
  player.stats.gold=1234567;refresh();assert.equal(amount.textContent,'1,234,567');
  user={uid:'u2'};refresh();assert.equal(amount.textContent,'—');assert.equal(host.dataset.balanceLoaded,'false');
  player={uid:'u2',stats:{gold:84}};refresh();assert.equal(amount.textContent,'84');
  user=null;refresh();assert.equal(amount.textContent,'—');
  player={uid:'u2',stats:{}};user={uid:'u2'};refresh();assert.equal(amount.textContent,'—');
});



test('two approved orientations keep trial/free quiz and the three activity rows',()=>{
  assert.match(css,/--home-cta-height:64px/);
  assert.match(css,/--home-cta-height:54px/);
  assert.match(css,/#btn-home-free-quiz\{[^}]*min-height:44px/s);
  assert.match(css,/"path rank quest store"\s*"meditation meditation meditation meditation"\s*"learning learning learning learning"\s*"demon demon demon demon"/);
  assert.match(css,/"realm realm realm"\s*"left emblem right"\s*"practice practice practice"\s*"daily daily daily"\s*"records records records"\s*"learning learning learning"/);
  assert.match(html,/id="btn-home-start"[^>]*onclick="startQuizFlow\(\)"/);
  assert.ok(html.indexOf('id="home-trial-ecology-image"')<html.indexOf('id="btn-home-start"'));
  for(const action of ['meditation','learning','demon-domain'])assert.equal((html.match(new RegExp('data-home-action="'+action+'"','g'))||[]).length,1);
});

test('home bonus shows real available mastery only, no syncing label or cross-account value',()=>{
  const node={hidden:true,textContent:'',classList:{toggle(name,value){this[name]=value;}}};
  let uid='u1',player={uid:'u1',stats:{answerCultivationV1:{progress:3,remaining:0}}},manual;
  const document={readyState:'loading',addEventListener(){},getElementById:id=>id==='home-answer-bonus'?node:null};
  const bonusRules={normalize:state=>state,maxedWeapons:value=>{assert.ok(value);return value.count;},PER_WEAPON:15};
  const context=vm.createContext({document,getMainUser:()=>uid?{uid}:null,
    window:{getCurrentUserData:()=>player,getCurrentTacticalManualState:()=>manual},
    globalThis:{QAAnswerCultivationBonus:bonusRules}});
  vm.runInContext(js.replace(/^import .*$/gm,''),context);
  const render=()=>vm.runInContext('renderAnswerBonus()',context);
  render();assert.equal(node.hidden,false);assert.equal(node.textContent,'悟道值 3 / 10');
  assert.equal(node.classList['is-awake'],false);
  manual={count:2};render();assert.equal(node.textContent,'武器精通 +30% · 悟道值 3 / 10');
  manual={count:0};render();assert.equal(node.textContent,'武器精通 +0% · 悟道值 3 / 10');
  player.stats.answerCultivationV1.remaining=4;render();
  assert.equal(node.textContent,'武器精通 +0% · 頓悟 +100% · 剩餘 4 題');
  assert.equal(node.classList['is-awake'],true);
  uid='u2';render();assert.equal(node.hidden,true);
  uid='';render();assert.equal(node.hidden,true);
  assert.doesNotMatch(js,/武器精通同步中/);
});


test('stage 2 approved art and explicit boss markers do not change terrain or invent stage',()=>{
  assert.match(html,/class="home-v2-background" aria-hidden="true"/);
  assert.match(html,/class="home-v2-portal-ring" aria-hidden="true"/);
  assert.match(css,/inset:7\.5%;overflow:hidden;border-radius:50%/);
  assert.match(css,/portal-ring\.svg/);
  assert.match(css,/sect-landscape\.webp/);
  assert.match(css,/sect-portrait-540\.webp/);
  assert.match(css,/transition:opacity 240ms ease/);
  assert.equal(Ecology.resolveFromTerrain(999).id,'preview');
  assert.equal(Ecology.resolveFromTerrain(null).stage,null);
  assert.equal(Ecology.resolveFromTerrain(null).id,'preview');
  assert.equal(Ecology.fromBattle({mode:'pve',trial:{terrain:null,stage:5},terrain:13}).id,'desert');
  const boss=Ecology.fromBattle({mode:'pve',trial:{mode:'boss',stage:5,title:'真實首領',terrain:14}});
  assert.equal(boss.kind,'boss');assert.equal(boss.id,'snow');assert.equal(boss.name,'真實首領');
  assert.equal(Ecology.fromBattle({mode:'pve',trial:{stage:5,terrain:14}}).kind,null);
  assert.equal(Ecology.fromBattle({mode:'pve',trial:{stage:5,terrain:14,mode:'transport'}}).kind,null);
  assert.equal(Ecology.fromProgress({seed:'seed',stage:5,layoutVersion:4},Rules).kind,null);
});
test('decoded portal art uses fallback and discards stale account decodes, without replacing labels',async()=>{
  let uid='a',pending=[];
  const disc={dataset:{}},image={src:'',srcset:'',sizes:'',alt:''},name={},stage={};
  const nodes={'page-home':{classList:{contains:()=>true}},'home-trial-ecology-image':image,'home-trial-ecology-name':name,'home-trial-ecology-stage':stage};
  class FakeImage{decode(){return new Promise((resolve,reject)=>pending.push({resolve,reject,src:this.src}))}}
  const document={readyState:'loading',addEventListener(){},querySelector:()=>disc,getElementById:id=>nodes[id]};
  const context=vm.createContext({document,window:{},getMainUser:()=>({uid}),Image:FakeImage,globalThis:{QAHomeTrialEcology:Ecology}});
  vm.runInContext(js.replace(/^import .*$/gm,''),context);
  const run=s=>vm.runInContext(s,context);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  run("display(Ecology.resolveFromTerrain(13,'沙地',3))");
  assert.equal(disc.dataset.imageState,'loading');assert.equal(name.textContent,'沙地');
  await tick();const stale=pending.shift();uid='b';run("clearPreviewImage();display(Ecology.resolveFromTerrain(14,'雪地',8))");
  stale.resolve();await tick();assert.equal(image.src,'');
  pending.shift().reject(Error('404'));await tick();
  assert.match(pending[0].src,/portal-bamboo-320\.webp$/);pending.shift().resolve();await tick();
  assert.equal(disc.dataset.imageState,'ready');assert.match(image.src,/portal-bamboo-320\.webp$/);
  assert.equal(name.textContent,'雪地');assert.equal(stage.textContent,'問道試煉 · 第 8 關');
  run("display(Ecology.resolveFromTerrain(2,'水庭',9,'boss'))");await tick();
  pending.shift().reject(Error('404'));await tick();pending.shift().reject(Error('404'));await tick();
  assert.equal(disc.dataset.imageState,'failed');assert.equal(disc.dataset.trialKind,'boss');
  assert.equal(stage.textContent,'問道試煉 · 第 9 關 · 首領');
  // The same scene can retry on reconnect instead of remaining blank forever.
  run("display(Ecology.resolveFromTerrain(2,'水庭',9,'boss'))");await tick();
  pending.shift().resolve();await tick();
  assert.equal(disc.dataset.imageState,'ready');assert.match(image.src,/portal-water-320\.webp$/);
  pending.shift().reject(Error('high resolution failed'));await tick();
  assert.match(image.src,/portal-water-320\.webp$/);
});

test('eleven approved realm rings use the existing rank gate; unknown and account mismatch clear decoration',()=>{
  const names=['凡人','煉氣','築基','金丹','元嬰','化神','煉虛','合體','渡劫','半仙','真仙'];
  let uid='u1',player={uid,stats:{totalScore:0}},limit=null;
  const slot={dataset:{}},panel={dataset:{}},bar={style:{width:'95%'}},realm={textContent:'凡人'},sub={textContent:'test'};
  const nodes={'xiuxian-avatar-slot':slot,'xiuxian-panel':panel,'xiuxian-progress':bar,'xiuxian-realm':realm,'xiuxian-sub':sub};
  const document={readyState:'loading',addEventListener(){},getElementById:id=>nodes[id]};
  const window={getCurrentUserData:()=>player,XIUXIAN_REALMS:names.map((name,i)=>({name,need:i,sub:'test'})),limitImmortalRank:i=>limit??i};
  const ctx=vm.createContext({document,window,getMainUser:()=>uid?{uid}:null,globalThis:{}});
  vm.runInContext(js.replace(/^import .*$/gm,''),ctx);
  const refresh=()=>vm.runInContext('refreshRealmDecoration()',ctx);
  for(let i=0;i<names.length;i++){
    player.stats.totalScore=i;realm.textContent=names[i];refresh();
    const expected=String(i).padStart(2,'0');
    assert.equal(slot.dataset.homeV2Badge,expected);
    assert.ok(fs.existsSync(path.join(base,'public/assets/home-v2/badge-'+expected+'.svg')));
    assert.equal(panel.dataset.homeV2Near,String(i<10));
  }
  limit=9;realm.textContent='半仙';refresh();assert.equal(slot.dataset.homeV2Badge,'09');
  uid='u2';refresh();assert.equal(slot.dataset.homeV2Badge,undefined);assert.equal(panel.dataset.homeV2Near,'false');
  player={uid:'u2',stats:{totalScore:NaN}};refresh();assert.equal(slot.dataset.homeV2Badge,undefined);
  uid='';refresh();assert.equal(slot.dataset.homeV2Badge,undefined);
});
test('approved activity art and accessible interaction states preserve controls',()=>{
  for(const n of ['meditation','learning','demon'])assert.match(css,new RegExp('action-'+n+'\\.webp'));
  assert.match(css,/clip-path:polygon\(10px 0/);
  assert.match(css,/outline:2px solid #E5CEA0!important;outline-offset:3px/);
  assert.match(css,/brightness\(1\.06\)/);
  assert.match(css,/brightness\(\.94\)/);
  assert.match(css,/:disabled,\[aria-disabled="true"\]/);
  assert.match(css,/background:#E07152/);
  assert.match(html,/class="home-v2-quest-meter" max="1" value="0" hidden/);
  assert.match(js,/!button.disabled&&button.getAttribute\('aria-disabled'\)!=='true'/);
});

test('stage 4 animation timing, visibility and original breakthrough event guards',()=>{
  assert.match(css,/home-v2-orbit 80s linear infinite/);
  assert.match(css,/home-v2-drift 18s ease-in-out infinite alternate/);
  assert.match(css,/home-v2-breathe 4\.8s ease-in-out infinite alternate/);
  assert.match(css,/home-v2-upgrade 650ms ease-out 1/);
  assert.match(js,/window\.addEventListener\('realm-breakthrough',onConfirmedRealmBreakthrough\)/);
  assert.match(js,/pending\.uid!==currentUid\(\)/);
  assert.match(js,/Math\.ceil\(44\/state\.scale\)/);
  assert.doesNotMatch(js,/setInterval\(|requestAnimationFrame\(/);
});
test('confirmed same-account realm increase animates once; first load, stale, hidden and reduced motion never replay',()=>{
  let uid='a',hidden=false,reduced=false,active=true,score=0;
  const first={name:'凡人',sub:'初入仙途',need:0},next={name:'煉氣',sub:'一層',need:1},third={name:'築基',sub:'初期',need:20};
  const player={uid,stats:{totalScore:score}};
  const nodes={'page-home':{dataset:{},classList:{contains:()=>active}},'xiuxian-avatar-slot':{dataset:{}},'xiuxian-panel':{dataset:{}},'xiuxian-progress':{style:{width:'0%'}}};
  const doc={readyState:'loading',addEventListener(){},getElementById:id=>nodes[id],get hidden(){return hidden}};
  const ctx=vm.createContext({document:doc,window:{getCurrentUserData:()=>player,XIUXIAN_REALMS:[first,next,third],limitImmortalRank:i=>i,matchMedia:()=>({matches:reduced})},getMainUser:()=>({uid}),globalThis:{}});
  vm.runInContext(js.replace(/^import .*$/gm,''),ctx);
  const run=s=>vm.runInContext(s,ctx);
  const event=(from,to)=>{ctx.detail={from,to};run('onConfirmedRealmBreakthrough({detail})')};
  const flag=()=>nodes['xiuxian-panel'].dataset.homeV2Upgrade;
  run('refreshRealmDecoration()');event(first,next);assert.equal(flag(),undefined);
  player.stats.totalScore=1;run('refreshRealmDecoration()');event(first,next);assert.equal(flag(),'true');
  delete nodes['xiuxian-panel'].dataset.homeV2Upgrade;event(first,next);assert.equal(flag(),undefined);
  hidden=true;run('refreshHomeMotion()');player.stats.totalScore=20;event(next,third);assert.equal(flag(),undefined);
  hidden=false;run('refreshHomeMotion()');event(next,third);assert.equal(flag(),undefined);
  uid='b';player.uid='b';run('refreshRealmDecoration()');event(next,third);assert.equal(flag(),undefined);
  reduced=true;run('refreshHomeMotion()');assert.equal(nodes['page-home'].dataset.homeV2Motion,'off');
  active=false;run('refreshHomeMotion()');assert.equal(flag(),undefined);
});

test('home reconnect uses confirmed server snapshot; ignores old account and older stage without writes',async()=>{
  let uid='a',time=100000,player={uid:'a',stats:{gold:100},tacticalTrialV1:{seed:'seed-a',stage:4,layoutVersion:4}};
  const pending=[],requests=[];
  const disc={dataset:{}},image={src:'',srcset:'',sizes:'',alt:''},name={},stage={};
  const nodes={'page-home':{dataset:{},classList:{contains:()=>true}},'home-trial-ecology-image':image,'home-trial-ecology-name':name,'home-trial-ecology-stage':stage};
  const doc={readyState:'loading',addEventListener(){},querySelector:()=>disc,getElementById:id=>nodes[id]};
  class FakeImage{decode(){return Promise.resolve()}}
  const ctx=vm.createContext({document:doc,window:{getCurrentUserData:()=>player},getMainUser:()=>({uid}),Date:{now:()=>time},Image:FakeImage,
    globalThis:{QAHomeTrialEcology:Ecology,QATactical:Rules},
    authenticatedMainFetch:(url,init)=>{requests.push({url,init,uid});return new Promise(resolve=>pending.push(resolve))}});
  vm.runInContext(js.replace(/^import .*$/gm,''),ctx);
  const run=s=>vm.runInContext(s,ctx);
  const respond=(resolve,terrain,stage,title)=>resolve({ok:true,json:async()=>({state:{mode:'pve',trial:{terrain,stage,title,mode:'boss'}}})});
  run('refreshFromProgress()');assert.match(stage.textContent,/第 4 關/);
  const a=run('syncTrialState()');assert.equal(requests.length,1);
  uid='b';player={uid:'b',stats:{gold:300},tacticalTrialV1:{seed:'seed-b',stage:2,layoutVersion:4}};
  run('refreshFromProgress()');const b=run('syncTrialState()');assert.equal(requests.length,2);
  respond(pending.shift(),14,99,'不應顯示的舊帳號');await a;
  assert.match(stage.textContent,/第 2 關/);
  respond(pending.shift(),2,2,'水庭續戰');await b;
  assert.equal(name.textContent,'水庭續戰');assert.equal(disc.dataset.ecology,'water');assert.match(stage.textContent,/首領/);
  time+=31000;const c=run('syncTrialState()');respond(pending.shift(),13,1,'過期關卡');await c;
  assert.equal(name.textContent,'水庭續戰');
  time+=31000;const d=run('syncTrialState()');pending.shift()({ok:false});await d;
  assert.equal(name.textContent,'水庭續戰');
  time+=31000;const e=run('syncTrialState()');respond(pending.shift(),16,3,'重連後關卡');await e;
  assert.equal(name.textContent,'重連後關卡');assert.equal(disc.dataset.ecology,'ruins');
  assert.ok(requests.every(r=>r.url==='/api/tactical/state?mode=pve'&&r.init===undefined));
});
test('all approved biome and badge variants fit the declared single-current-scene first-screen budget',()=>{
  const size=name=>fs.statSync(path.join(base,'public/assets/home-v2',name)).size;
  const fixed=['action-demon.webp','action-learning.webp','action-meditation.webp','portal-ring.svg'].reduce((s,n)=>s+size(n),0)+Math.max(...Array.from({length:11},(_,i)=>size('badge-'+String(i).padStart(2,'0')+'.svg')));
  for(const id of ['bamboo','desert','snow','water','ruins']){
    assert.ok(fixed+size('sect-landscape.webp')+size('portal-'+id+'.webp')<=450000);
    assert.ok(fixed+size('sect-portrait-540.webp')+size('portal-'+id+'.webp')<=300000);
    assert.ok(fixed+size('sect-landscape-960.webp')+size('portal-'+id+'-320.webp')<=300000);
  }
});
