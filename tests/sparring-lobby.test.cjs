'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('../sparring-contract.cjs');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const src=read('public/cultivation/sparring-lobby.js');
const {pathToFileURL}=require('node:url');
// Load the real module so its static presentation dependencies resolve.
const load=()=>import(pathToFileURL(path.join(__dirname,'../public/cultivation/sparring-lobby.js')).href);
test('A1 public loading gate is false, preview has no boot side effects or transport',async()=>{
  const main=read('public/main.js');assert.match(main,/window\.QA_SPARRING_PUBLIC_ENABLED = false;/);
  assert.match(main,/QA_SPARRING_PUBLIC_ENABLED === true \? \['\.\/cultivation\/sparring-lobby\.js'\] : \[\]/);
  assert.doesNotMatch(src.replace(/\/\/[^\n]*/g,''),/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|setInterval)\b/);
  const ui=await load();assert.equal(ui.mountSparringPreview(undefined),null);assert.equal(S.ENABLED,false);
});
test('A1 preview settings align with A0 server contract and reject unreleased maps/modes',async()=>{
  const ui=await load();
  const s=ui.previewSettings();const {visibility,...settings}=s;
  assert.equal(visibility,'private');assert.deepEqual(S.normalizeSettings(settings),S.DEFAULT_SETTINGS);
  assert.equal(ui.previewSettings({battleMode:'realtime',mapId:'ruins'}).mapId,'ruins');
  assert.throws(()=>ui.previewSettings({mapId:'unknown'}));assert.throws(()=>ui.previewSettings({battleMode:'pvp'}));
  assert.throws(()=>ui.previewSettings({visibility:'admin'}));
});
test('A1 preview reuses existing entry class and does not expose active controls or fake rooms',()=>{
  assert.match(src,/#page-gameplay \.gameplay-entries/);assert.match(src,/gameplay-dungeon-entry/);
  assert.doesNotMatch(src,/showModal\(|createElement\('dialog'\)/);assert.match(src,/shell\.append\(root\)/);assert.match(src,/尚未建立房間/);
  assert.match(src,/每輪雙方答相同兩題/);assert.match(src,/優先從雙方待答題目緩衝合併隨機抽取；不足時依共同範圍補題/);assert.match(src,/不會發送通知/);
  assert.match(read('public/cultivation/player-profile.js'),/if \(alreadyFriend\) window\.dispatchEvent\(new CustomEvent\('xiuxian:sparring-friend-profile'/);
  const css=read('public/styles/sparring-lobby.css');
  assert.match(css,/@media\(orientation:landscape\)/);assert.match(css,/@media\(orientation:portrait\)/);
  assert.doesNotMatch(css,/nav-grid|tc-quarter|\.gameplay-atlas/);
});

test('R2 static expedition launcher survives unavailable authorization and only mounts connected lobby on capability',()=>{
  const html=read('public/index.html'),main=read('public/main.js');
  assert.match(html,/id="gameplay-sparring-entry"[^>]*data-sp-launcher/);
  assert.match(main,/if\(!capability\)\{sparringPilotController\?\.destroy\(\)/);
  assert.match(main,/loadSparringPilotSafely\(\{open:true\}\)/);
  assert.match(src,/launcher\.replaceWith\(entry\)/);
  assert.match(src,/entry\.replaceWith\(launcher\)/);
});

test('R3 sparring stays in expedition content and never opens a modal',()=>{
  const css=read('public/styles/sparring-lobby.css'),layout=read('public/styles/gameplay-page.css');
  assert.match(src,/createElement\('section'\);root\.id='sparring-lobby'/);
  assert.match(src,/shell\.dataset\.sparringActive='true'/);
  assert.match(src,/delete shell\.dataset\.sparringActive/);
  assert.doesNotMatch(css,/position:fixed|::backdrop/);
  assert.match(layout,/data-sparring-active="true"\]>\.gameplay-atlas\{display:none!important\}/);
});
