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
  assert.match(js,/window\.switchToPage\?\.\('page-store'\)/);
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
  assert.match(css,/\.home-wireframe-rail\{[^}]*position:relative!important/);
  assert.doesNotMatch(css,/position:fixed!important/);
  assert.match(css,/\.home-wireframe-rail\.is-left\{grid-area:left\}/);
  assert.match(css,/\.home-wireframe-rail\.is-right\{grid-area:right\}/);
  assert.match(css,/visibility:hidden!important;pointer-events:none!important/);
});

test('cultivation card uses the warm ink panel and keeps the scene separate',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 3:'),css.indexOf('/* Sect home redesign V1.0 — stage 4:'));
  assert.match(stage,/\.home-profile-column>#xiuxian-panel\{[^}]*background:linear-gradient\(145deg,rgba\(48,40,29,\.96\),rgba\(24,21,17,\.98\)\)!important/s);
  assert.match(stage,/#xiuxian-panel::before\{[^}]*background:radial-gradient[^}]*pointer-events:none/s);
  assert.match(stage,/#xiuxian-panel \.xiuxian-identity\{[^}]*flex-direction:row!important/s);
  assert.match(stage,/#xiuxian-panel \.xiuxian-bar>div\{[^}]*background:linear-gradient\(90deg,#9c7542,#ebd19c\)!important/s);
});

test('full-width scene displays current question-trial terrain image instead of a realm emblem',()=>{
  assert.match(html,/id="home-trial-ecology-image"/);
  assert.match(html,/id="home-trial-ecology-name"/);
  assert.match(html,/id="home-trial-ecology-stage"/);
  assert.doesNotMatch(html,/home-disc-symbol|走入宗門|生態觀景/);
  assert.match(css,/\.home-scene-backdrop>img\{/);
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
    assert.equal(fs.existsSync(path.join(base,'public',view.image)),true,view.image);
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

test('landscape uses realm, central scene and CTA, and two right shortcut columns',()=>{
  const landscape=css.slice(css.indexOf('@media (orientation:landscape){'));
  assert.match(landscape,/"realm emblem shortcuts"/);
  assert.match(css,/\.home-trial-column\{\s*grid-area:emblem;display:flex/);
  assert.match(css,/\.home-profile-column\{\s*grid-area:realm;display:flex/);
  assert.match(css,/--home-scene-size:min\(460px,52dvh,40vw\)/);
  assert.match(landscape,/flex-direction:column;align-items:center;text-align:center/);
  assert.match(landscape,/@media \(orientation:landscape\) and \(max-height:460px\)/);
  assert.equal((html.match(/id="btn-home-start"/g)||[]).length,1);
  assert.match(html,/id="btn-home-start"[^>]+onclick="startQuizFlow\(\)"/);
  assert.match(html,/id="btn-home-free-quiz"[^>]+onclick="startFreeQuizFlow\(\)"/);
});

test('portrait keeps the full-width realm and places all learning records below the free quiz',()=>{
  const v7=css.slice(css.indexOf('/* v7 FINAL orientation-specific overrides.'));
  const portrait=v7.slice(v7.indexOf('@media (orientation:portrait){'),v7.indexOf('@media (orientation:landscape){'));
  assert.ok(v7.length>1500);
  assert.match(portrait,/"realm realm realm"\s*"left emblem right"\s*"practice practice practice"\s*"daily daily daily"\s*"records records records"\s*"learning learning learning"!important/);
  assert.match(portrait,/\.home-profile-column\{\s*display:contents!important/);
  assert.match(portrait,/\.home-profile-column>#xiuxian-panel\{\s*grid-area:realm!important/);
  for(const [selector,area] of [['.home-daily-progress','daily'],['.home-records','records'],['#home-learning-slot','learning']]){
    assert.ok(portrait.includes('.home-profile-column>'+selector+'{grid-area:'+area+'!important}'));
  }
  assert.match(portrait,/:has\(#home-learning-slot:empty\)\{[^}]*grid-template-rows:repeat\(5,auto\)/);
  assert.match(portrait,/:has\(\.home-daily-progress>#quest-spotlight-slot\[hidden\]\):has\(#home-learning-slot:empty\)\{[^}]*grid-template-rows:repeat\(4,auto\)/);
  assert.match(portrait,/\.home-shortcut-column>\.home-spirit-stones\{\s*display:none!important/);
  assert.match(portrait,/\.home-shortcut-column>\.home-wireframe-rail\{\s*display:flex!important/);
  assert.match(portrait,/\.home-shortcut--diamond::before\{\s*display:none!important/);
  assert.match(portrait,/\.home-wireframe-shortcut,\s*body\.ui-cleanup #page-home \.home-shortcut-column>\.home-wireframe-rail\.is-right \.home-shortcut--wide\{/);
  assert.match(portrait,/\.home-shortcut-column>\.home-wireframe-rail \.home-wireframe-shortcut:first-child\{\s*border-radius:12px 12px 0 0!important/);
  assert.doesNotMatch(v7,/position:fixed!important/);
  assert.doesNotMatch(js,/document\.body\.appendChild\(homeLeftRail\)|home-rails-portal|syncPortraitRails/);
  assert.match(html,/home-wireframe\.css\?v=20261201-sect-home-v12/);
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

test('landscape centerline uses equal side tracks and shared shortcut grid',()=>{
  assert.match(css,/grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.6fr\) minmax\(0,1fr\)!important/);
  assert.match(css,/\.home-trial-column>\.home-practice\{\s*align-self:center!important;margin-inline:auto!important;\s*width:100%!important;max-width:var\(--home-scene-size\)/);
  assert.match(css,/\.home-shortcut-column\{\s*grid-area:shortcuts;display:grid;\s*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/\.home-shortcut-column>\.home-wireframe-rail\{\s*grid-area:auto!important;display:grid!important;\s*grid-template-rows:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/\.home-shortcut-column\{display:contents\}/);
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
  assert.match(css,/\.home-shortcut--diamond::before\s*\{[^}]*transform:rotate\(45deg\)/s);
  assert.match(css,/\.home-shortcut--wide\s*\{[^}]*width:100%!important/s);
  assert.match(css,/\.home-shortcut--wide\s*\{[^}]*max-width:175px!important/s);
  assert.match(css,/@media \(orientation:landscape\)\s*\{\s*body\.ui-cleanup #page-home \.home-shortcut-column\{/);
  assert.match(css,/@media \(orientation:portrait\)\s*\{\s*body\.ui-cleanup #page-home \.home-shortcut-column\{/);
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
  const v7=css.slice(css.indexOf('/* v7 FINAL orientation-specific overrides.'));
  const landscape=v7.slice(v7.indexOf('@media (orientation:landscape){'));
  assert.match(landscape,/"stones stones"\s*"path quest"\s*"rank store"\s*"\. \."\s*"meditation meditation"\s*"learning learning"/);
  assert.match(landscape,/"stones stones stones stones"\s*"path rank quest store"\s*"\. \. \. \."\s*"meditation meditation meditation meditation"\s*"learning learning learning learning"/);
  assert.match(landscape,/"learning learning"\s*"demon demon"/);
  assert.match(landscape,/"learning learning learning learning"\s*"demon demon demon demon"/);
  assert.match(landscape,/\.home-shortcut--wide\{\s*width:100%!important;\s*max-width:none!important/);
  assert.match(landscape,/\.home-shortcut--wide\{[^}]*flex-direction:row!important/s);
  assert.match(landscape,/\.home-shortcut-column>\.home-wireframe-rail\{\s*display:contents!important/);
  assert.match(html,/home-wireframe\.css\?v=20261201-sect-home-v12/);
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


test('reference: landscape uses two wide rows, portrait retains scene and places progress below practice',()=>{
  const v7=css.slice(css.indexOf('/* v7 FINAL orientation-specific overrides.'));
  assert.match(v7,/@media \(orientation:landscape\) and \(min-width:900px\)/);
  assert.match(v7,/"path rank quest store"\s*"\. \. \. \."\s*"meditation meditation meditation meditation"\s*"learning learning learning learning"/);
  assert.match(v7,/--home-wide-height:clamp\(62px,10dvh,92px\)/);
  assert.match(v7,/grid-template-areas:[\s\S]*"realm realm realm"\s*"left emblem right"\s*"practice practice practice"\s*"daily daily daily"\s*"records records records"\s*"learning learning learning"!important/);
  assert.match(v7,/\.home-profile-column\{\s*display:contents!important/);
  assert.match(v7,/\.home-shortcut-column>\.home-wireframe-rail\.is-right\{\s*grid-area:right!important/);
  assert.match(html,/id="btn-home-start"[^>]*onclick="startQuizFlow\(\)"/);
  assert.ok(html.indexOf('id="home-trial-ecology-image"')<html.indexOf('id="btn-home-start"'));
  assert.equal((html.match(/data-home-action="meditation"/g)||[]).length,1);
  assert.equal((html.match(/data-home-action="learning"/g)||[]).length,1);
});

test('stage one defines scoped responsive content geometry without replacing the existing shortcut skin',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 1:'),css.indexOf('/* Sect home redesign V1.0 — stage 2:'));
  assert.ok(stage.startsWith('/* Sect home redesign V1.0'));
  assert.match(stage,/min-width:1100px/);
  assert.match(stage,/grid-template-columns:minmax\(0,1fr\) minmax\(0,2fr\) minmax\(0,1fr\)!important/);
  assert.match(stage,/min-width:768px\) and \(max-width:1099px/);
  assert.match(stage,/grid-template-areas:"emblem shortcuts" "realm realm"!important/);
  assert.match(stage,/max-width:767px/);
  assert.match(stage,/grid-template-areas:"emblem" "shortcuts" "realm"!important/);
  assert.match(stage,/height:auto!important/);
  assert.match(stage,/orientation:portrait/);
  assert.match(stage,/width:min\(100%,520px\)!important/);
  assert.match(stage,/min-height:max\(44px,clamp\(52px,9dvh,82px\)\)!important/);
  // Check every added selector, including comma-separated selector groups.
  const clean=stage.replace(/\/\*[\s\S]*?\*\//g,'');
  for(const match of clean.matchAll(/([^{}]+)\{/g)){
    const selectors=match[1].trim();
    if(selectors.startsWith('@media'))continue;
    for(const selector of selectors.split(',')){
      assert.ok(selector.trim().startsWith('body.ui-cleanup #page-home'),selector);
      assert.doesNotMatch(selector,/\b(?:nav|header|footer)\b|home-shortcut--diamond|home-wireframe-shortcut/);
    }
  }
  assert.doesNotMatch(stage,/position:fixed|z-index|pointer-events|background:|border-radius:/);
});

test('stage two uses exactly one live image in an isolated decorative backdrop with no circle clipping',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 2:'),css.indexOf('/* Sect home redesign V1.0 — stage 3:'));
  const home=html.slice(html.indexOf('<div id="page-home"'),html.indexOf('<section id="page-learning"'));
  assert.equal((html.match(/id="home-trial-ecology-image"/g)||[]).length,1);
  assert.match(home,/<div class="home-layout">\s*<div class="home-scene-backdrop"[^>]*aria-hidden="true">\s*<img id="home-trial-ecology-image"/);
  assert.match(home,/<div class="home-realm-disc"[^>]*>\s*<span id="home-trial-ecology-name"/);
  assert.match(stage,/\.home-layout\{\s*position:relative;\s*isolation:isolate;/);
  assert.match(stage,/\.home-scene-backdrop\{[^}]*position:absolute;[^}]*width:100%;[^}]*z-index:-1;[^}]*pointer-events:none;/s);
  assert.match(stage,/mask-image:linear-gradient/);
  assert.match(stage,/\.home-scene-backdrop::after\{[^}]*pointer-events:none;[^}]*linear-gradient\(90deg/s);
  assert.match(stage,/\.home-realm-disc\{[^}]*aspect-ratio:auto!important;[^}]*background:transparent!important;[^}]*border:0!important;[^}]*border-radius:0!important/s);
  assert.match(stage,/\.home-realm-disc::after\{\s*content:none!important;\s*display:none!important/);
  assert.match(stage,/\.home-scene-backdrop>img\[hidden\]\{display:none!important\}/);
  assert.match(stage,/orientation:portrait/);
  assert.match(stage,/max-height:460px/);
  assert.doesNotMatch(stage,/position:fixed|animation:|backdrop-filter:|url\(/);
  const clean=stage.replace(/\/\*[\s\S]*?\*\//g,'');
  for(const match of clean.matchAll(/([^{}]+)\{/g)){
    const selectors=match[1].trim();
    if(selectors.startsWith('@media'))continue;
    for(const selector of selectors.split(',')){
      assert.ok(selector.trim().startsWith('body.ui-cleanup #page-home'),selector);
      assert.doesNotMatch(selector,/\b(?:nav|header|footer)\b|home-shortcut|home-wireframe-rail|data-home-action/);
    }
  }
});

test('full-width scene follows every real biome and falls back without blocking the action',()=>{
  const listeners={};
  const attrs={src:Ecology.DEFAULT.image};
  const image={hidden:false,complete:true,naturalWidth:0,
    getAttribute:key=>attrs[key],setAttribute:(key,value)=>{attrs[key]=value;},
    addEventListener:(name,fn)=>{listeners[name]=fn;}};
  const disc={dataset:{}},backdrop={dataset:{}},name={},stage={};
  const elements={'home-trial-ecology-image':image,'home-trial-ecology-name':name,'home-trial-ecology-stage':stage};
  const document={readyState:'loading',addEventListener(){},
    getElementById:id=>elements[id],
    querySelector:selector=>selector.includes('home-scene-backdrop')?backdrop:disc};
  const context=vm.createContext({document,window:{},globalThis:{QAHomeTrialEcology:Ecology,QATactical:Rules}});
  vm.runInContext(js.replace(/^import .*$/gm,''),context);
  vm.runInContext('bindSceneImage()',context);
  assert.equal(image.hidden,true);
  listeners.load();assert.equal(image.hidden,false);
  for(const terrain of [0,13,14,2,16]){
    context.preview=Ecology.fromBattle({mode:'pve',terrain,trial:{stage:42,title:'真實關卡 '+terrain}});
    vm.runInContext('display(preview)',context);
    assert.equal(attrs.src,context.preview.image);
    assert.equal(backdrop.dataset.ecology,context.preview.id);
    assert.equal(disc.dataset.ecology,context.preview.id);
    assert.equal(name.textContent,context.preview.name);
    assert.equal(stage.textContent,'問道試煉 · 第 42 關');
    listeners.load();assert.equal(image.hidden,false);
    listeners.error();assert.equal(image.hidden,true);
    assert.equal(stage.textContent,'問道試煉 · 第 42 關');
  }
  context.preview=Ecology.DEFAULT;
  vm.runInContext('display(preview)',context);
  assert.equal(image.hidden,false);
  assert.equal(attrs.src,Ecology.DEFAULT.image);
  assert.equal(name.textContent,'問道試煉');
  assert.equal(stage.textContent,'進入試煉後顯示目前關卡');
});

test('stage three styles only home content and the three explicitly allowed activity buttons',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 3:'),css.indexOf('/* Sect home redesign V1.0 — stage 4:'));
  assert.ok(stage.startsWith('/* Sect home redesign V1.0 — stage 3:'));
  const clean=stage.replace(/\/\*[\s\S]*?\*\//g,'');
  const seen=new Set();
  for(const match of clean.matchAll(/([^{}]+)\{/g)){
    const selectors=match[1].trim();
    if(selectors.startsWith('@media'))continue;
    for(const selector of selectors.split(',')){
      const s=selector.trim();
      assert.ok(s.startsWith('body.ui-cleanup #page-home '),s);
      assert.doesNotMatch(s,/\b(?:nav|header|footer)\b|home-shortcut--diamond|home-wireframe-shortcut/);
      const action=s.match(/\[data-home-action="([^"]+)"\]/)?.[1];
      if(s.includes('.home-wireframe-rail'))assert.ok(action,s);
      if(action){
        assert.ok(['meditation','learning','demon-domain'].includes(action),s);
        seen.add(action);
      }else{
        assert.match(s,/#xiuxian-panel|\.home-daily-progress|\.home-records|#player-learning-progress|\.home-stats|\.home-practice|\.home-spirit-stones/);
      }
    }
  }
  assert.deepEqual([...seen].sort(),['demon-domain','learning','meditation']);
  assert.match(stage,/#btn-home-start\{[^}]*background:linear-gradient\(140deg,#edd4a1/s);
  assert.match(stage,/#quest-spotlight\.quest-spotlight-ready\{[^}]*border-color:#ddbc7a!important/s);
  assert.match(stage,/\.growth-learning\[open\]>summary::after\{content:"−"\}/);
  assert.match(stage,/\[data-growth-trial\]\{[^}]*min-height:44px/s);
  assert.match(stage,/#quest-spotlight-status:empty\{display:none\}/);
  assert.doesNotMatch(stage,/position:fixed|pointer-events:auto|animation:|backdrop-filter:|url\(/);
  for(const id of ['xiuxian-score','xiuxian-progress','xiuxian-next','quest-spotlight','quest-spotlight-status','home-spirit-stones-count','home-answer-bonus','home-learning-slot','btn-home-start','btn-home-free-quiz']){
    assert.equal(html.split('id="'+id+'"').length-1,1,id);
  }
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

test('stage four keeps home safe-area padding and bounded motion scoped away from protected controls',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 4:'),css.indexOf('/* Sect home redesign V1.0 — stage 5:'));
  assert.ok(stage.startsWith('/* Sect home redesign V1.0 — stage 4:'));
  assert.match(stage,/padding-left:max\([^;]+env\(safe-area-inset-left,0px\)/);
  assert.match(stage,/padding-right:max\([^;]+env\(safe-area-inset-right,0px\)/);
  assert.match(stage,/padding-bottom:max\(16px,env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(stage,/\.home-scene-backdrop::before\{[^}]*pointer-events:none/s);
  assert.match(stage,/@media\(prefers-reduced-motion:no-preference\)\{\s*body\.ui-cleanup #page-home\.active-page:not\(\.hidden\) \.home-scene-backdrop::before\{\s*animation:qy-home-mist-drift 24s ease-in-out infinite/);
  assert.match(stage,/@media\(prefers-reduced-motion:reduce\)\{\s*body\.ui-cleanup #page-home \.home-scene-backdrop::before\{animation:none!important;transform:none!important/);
  assert.match(stage,/#btn-home-start\{min-height:max\(44px,clamp\(52px,9dvh,82px\)\)!important/);
  assert.doesNotMatch(stage,/position:fixed|backdrop-filter:|url\(|data-home-action="(?:path|rank|quest|store)"|#bottom-nav|#nav-grid|#brand-home|home-shortcut--diamond/);
  assert.match(html,/<img id="home-trial-ecology-image"[^>]*decoding="async" loading="lazy"/);
  assert.equal((html.match(/id="home-trial-ecology-image"/g)||[]).length,1);
});

test('final polish fades the scene top and compensates only permitted home touch targets',()=>{
  const stage=css.slice(css.indexOf('/* Sect home redesign V1.0 — stage 5:'),css.indexOf('/* Sect home art direction V1.1'));
  assert.match(stage,/mask-image:linear-gradient\(to bottom,transparent 0%,#000 14%,#000 74%,transparent 100%\)/);
  assert.match(stage,/--home-wide-height:max\(clamp\(42px,7.6dvh,72px\),var\(--home-touch-min,44px\)\)/);
  assert.match(stage,/min-height:max\(var\(--home-touch-min,44px\),clamp\(52px,9dvh,82px\)\)/);
  assert.match(stage,/data-home-motion-paused="true"[^}]*animation-play-state:paused!important/s);
  assert.doesNotMatch(stage,/position:fixed|backdrop-filter:|url\(|data-home-action="(?:path|rank|quest|store)"|#bottom-nav|#nav-grid|#brand-home|home-shortcut--diamond/);
  const listeners={},root={dataset:{},style:{value:'',getPropertyValue(){return this.value},setProperty(key,v){assert.equal(key,'--home-touch-min');this.value=v}}};
  let width=1280,observeCallback,disconnected=false;
  const frame={id:'game-frame',offsetWidth:1280,parentElement:{id:'game-stage'},getBoundingClientRect:()=>({width})};
  const document={readyState:'loading',hidden:false,addEventListener(n,f){listeners['doc:'+n]=f;}};
  const window={frameElement:frame,parent:{ResizeObserver:class{constructor(fn){observeCallback=fn;}observe(el){assert.equal(el,frame.parentElement);}disconnect(){disconnected=true;}}},addEventListener(n,f){listeners[n]=f;}};
  const ctx=vm.createContext({document,window,root});
  vm.runInContext(js.replace(/^import .*$/gm,''),ctx);
  const minimum=scale=>vm.runInContext('homeTouchMinimum('+scale+')',ctx);
  assert.equal(minimum(1),44);assert.equal(minimum(2),44);assert.equal(minimum(390/720),82);
  assert.equal(minimum(320/360),50);assert.equal(minimum(0),44);
  vm.runInContext('bindHomePresentation(root)',ctx);assert.equal(root.style.value,'44px');
  width=1280*390/720;observeCallback();assert.equal(root.style.value,'82px');
  document.hidden=true;listeners['doc:visibilitychange']();assert.equal(root.dataset.homeMotionPaused,'true');
  document.hidden=false;listeners['doc:visibilitychange']();assert.equal(root.dataset.homeMotionPaused,'false');
  width=1280;listeners.resize();assert.equal(root.style.value,'44px');
  listeners.pagehide({persisted:true});assert.equal(disconnected,false);
  listeners.pagehide({persisted:false});assert.equal(disconnected,true);
});

test('all seven home shortcut routes preserve the original action owners',()=>{
  const calls=[];
  const buttons={'quest-open':{click:()=>calls.push('quest')},'xiuxian-meditate':{click:()=>calls.push('meditation')}};
  const document={readyState:'loading',addEventListener(){},getElementById:id=>buttons[id]};
  const window={openCultivationPathQuests:()=>calls.push('path'),switchToPage:id=>calls.push(id),
    loadLeaderboard:()=>calls.push('leaderboard'),loadStoreItems:()=>calls.push('store-items'),
    openTacticalCombat:mode=>calls.push(mode)};
  const context=vm.createContext({document,window});
  vm.runInContext(js.replace(/^import .*$/gm,''),context);
  for(const action of ['path','quest','meditation','learning','demon-domain','rank','store']){
    vm.runInContext('activate('+JSON.stringify(action)+')',context);
  }
  assert.deepEqual(calls,['path','quest','meditation','page-learning','demon-domain','page-rank','leaderboard','store-items','page-store']);
});

test('v1.1 keeps the live scene bright, differentiates three activities and shares one portrait tile skin',()=>{
  const style=css.slice(css.indexOf('/* Sect home art direction V1.1'),css.indexOf('/* Sect home reference V1.2'));
  assert.match(style,/filter:brightness\(1\.20\) saturate\(1\.15\)/);
  assert.match(style,/data-ecology="snow"/);
  assert.match(style,/data-home-action="learning"[^}]*--home-tile-border:#93b9c4/s);
  assert.match(style,/data-home-action="demon-domain"[^}]*--home-tile-border:#c98971/s);
  assert.match(style,/data-home-action="meditation"[^}]*--home-tile-border:#d3b371/s);
  const portrait=style.slice(style.indexOf('@media(orientation:portrait)'));
  assert.match(portrait,/\.home-wireframe-rail \.home-wireframe-shortcut,\s*body\.ui-cleanup #page-home \.home-shortcut-column>\.home-wireframe-rail\.is-right \.home-shortcut--wide\{[^}]*border-radius:7px!important[^}]*font:600 12px/s);
  assert.doesNotMatch(style,/#bottom-nav|#nav-grid|#brand-home|position:fixed/);
  for(const [title,subtitle] of [['閉關','靜心悟道'],['學習','以學入道'],['魔域','踏入禁地']]){
    assert.ok(html.includes('<span>'+title+'</span><small class="home-activity-subtitle" aria-hidden="true">'+subtitle+'</small>'));
  }
});

test('v1.2 uses live calligraphic text, an ornamental plaque and activity artwork without changing navigation',()=>{
  const style=css.slice(css.indexOf('/* Sect home reference V1.2'));
  assert.match(style,/font-family:"Qingyun Home Calligraphy"/);
  assert.match(style,/#btn-home-start \.font-sci\{[^}]*color:#43250f!important/s);
  assert.match(style,/#btn-home-start>div:first-child\{display:none!important\}/);
  assert.match(style,/data:image\/svg\+xml,/);
  assert.match(style,/meditation-ai\.webp/);
  assert.match(style,/--home-activity-art:/);
  assert.match(style,/--home-corner-art:/);
  assert.doesNotMatch(style,/#bottom-nav|#nav-grid|#brand-home|position:fixed/);
  assert.equal(Ecology.SCENES[0].image,'assets/story/backgrounds/story-bg-01-sect-courtyard.png');
  assert.match(html,/id="home-trial-ecology-image" src="assets\/story\/backgrounds\/story-bg-01-sect-courtyard\.png"/);
  assert.match(html,/id="btn-home-start"[^>]*onclick="startQuizFlow\(\)"/);
});
