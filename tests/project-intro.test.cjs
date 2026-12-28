'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const source = read('public/cultivation/project-intro.js');
const modulePromise = import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
test('seven scenes use the intended concepts and the existing review interval', async () => {
  const { INTRO_SCENES } = await modulePromise;
  assert.equal(INTRO_SCENES.length, 7);
  assert.match(INTRO_SCENES[3].markup, /第 1 天.*第 3 天.*第 7 天/s);
  assert.match(INTRO_SCENES[4].markup, /Flash-Lite/);
  assert.match(INTRO_SCENES[6].copy, /學習助手/);
  for (const scene of INTRO_SCENES) assert.match(scene.markup, /data-reveal/);
});
test('first visit does not change old onboarding storage, and QA / prior visits bypass', async () => {
  const { INTRO_KEY, shouldShowProjectIntro } = await modulePromise;
  const map = new Map();
  const storage = {getItem: key => map.get(key) ?? null};
  assert.equal(shouldShowProjectIntro(storage), true);
  assert.equal(shouldShowProjectIntro(storage, '?qa=1'), false);
  map.set('qingyun:first-visit:v1', '{"completed":false}');
  assert.equal(shouldShowProjectIntro(storage), false);
  map.clear(); map.set(INTRO_KEY, 'seen');
  assert.equal(shouldShowProjectIntro(storage), false);
  assert.equal(shouldShowProjectIntro({getItem(){throw Error('blocked');}}), true);
});
test('title and auth wait for a single fail-open introduction; replay uses privileged admin guard', () => {
  const html = read('public/index.html'), main = read('public/main-legacy.js');
  assert.match(html, /QAProjectIntroReady = import\(.*project-intro\.js/);
  assert.match(html, /intro\.bindProjectIntroEntries\(\); return intro\.playFirstProjectIntro\(\)/);
  assert.match(html, /catch\(error => console\.warn\('\[Project intro\]'/);
  assert.match(html, /await window\.QAProjectIntroReady;\s*if \(!document\.getElementById\('qy-title-screen'\)\)/);
  assert.match(main, /Promise\.resolve\(window\.QAProjectIntroReady\)\.then\(ensureWelcomeTitleScreen\)/);
  assert.match(main, /onAuthStateChanged\(auth, async \(user\) => \{\s*await window\.QAProjectIntroReady;/);
  assert.match(main, /if \(\(auth\.currentUser\?\.uid \?\? null\) !== \(user\?\.uid \?\? null\)\) return;/);
  assert.match(main, /if \(!welcomeTitleScreen && window\.QAInitialTitle\)/);
  assert.match(html, /id="page-admin"[\s\S]*id="admin-project-intro-preview"/);
  assert.match(source, /getCurrentUserData\?\.\(\)\?\.isAdmin !== true/);
  assert.match(html, /id="settings-project-intro-preview"/);
  assert.doesNotMatch(source, /fetch\(|setDoc\(|updateDoc\(/);
});

function deferred() {
  let resolve;
  const promise = new Promise(r => {resolve = r});
  return {promise, resolve};
}
test('the next button waits for every entrance and exit animation; skip cancels without stale unlock', async () => {
  const {openProjectIntro,INTRO_KEY} = await modulePromise;
  const animations = [], storage = new Map();
  const create = () => ({
    dataset:{reveal:'rise',delay:'100'}, attrs:{}, listeners:{}, disabled:false, isConnected:true,
    setAttribute(k,v){this.attrs[k]=v}, addEventListener(k,cb){this.listeners[k]=cb},
    focus(){}, getClientRects(){return [1]}, animate(){
      const d = deferred();
      const a = {finished:d.promise, finish:()=>d.resolve(),cancel:()=>d.resolve()};
      animations.push(a);return a;
    }
  });
  const next=create(), skip=create(), status=create(), progress=create(), stage=create(), dialog=create();
  stage.querySelectorAll=()=>[create(),create()];
  stage.querySelector=()=>create();
  dialog.querySelector=s=>({'[data-intro-next]':next,'[data-intro-skip]':skip,'[data-intro-stage]':stage,'[data-intro-status]':status,'.qyi-progress':progress}[s]);
  dialog.showModal=()=>{}; dialog.close=()=>{};dialog.remove=()=>{};
  global.document={activeElement:create(), createElement:()=>dialog,body:{append(){}}};
  global.window={matchMedia:()=>({matches:false}),localStorage:{setItem:(k,v)=>storage.set(k,v)}};
  const flush=()=>new Promise(r=>setImmediate(r));
  try {
    const result=openProjectIntro({source:'first'});
    assert.equal(dialog.dataset.scene,'1');assert.equal(next.disabled,true);
    next.listeners.click();assert.equal(dialog.dataset.scene,'1');
    const entrance=animations.slice(); entrance[0].finish(); await flush();
    assert.equal(next.disabled,true);
    entrance.slice(1).forEach(a=>a.finish());await flush();
    assert.equal(dialog.dataset.phase,'ready');assert.equal(next.disabled,false);
    next.listeners.click();next.listeners.click();
    assert.equal(dialog.dataset.phase,'exit');assert.equal(dialog.dataset.scene,'1');assert.equal(next.disabled,true);
    animations.at(-1).finish();await flush();
    assert.equal(dialog.dataset.scene,'2');assert.equal(next.disabled,true);
    skip.listeners.click();next.listeners.click();
    animations.at(-1).finish();await flush();
    assert.equal(await result,false);assert.equal(next.disabled,true);
    assert.equal(storage.get(INTRO_KEY),'seen');
    assert.equal(storage.has('qingyun:first-visit:v1'),false);
  } finally { delete global.document;delete global.window; }
});
