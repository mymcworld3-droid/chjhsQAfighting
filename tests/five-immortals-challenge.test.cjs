const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, '../public/cultivation/five-immortals.js'), 'utf8');

test('Five Immortals requires Tribulation realm at 1320 cultivation', () => {
  assert.match(source, /const TRIBULATION_SCORE = 1320/);
  assert.match(source, /currentScore\(\) >= TRIBULATION_SCORE/);
  assert.match(source, /latestUser\.stats\?\.totalScore[\s\S]*TRIBULATION_SCORE/);
});

test('Five Immortals challenge uses junior-high questions by subject', () => {
  assert.match(source, /const QUIZ_LEVEL = '國中三年級'/);
  assert.match(source, /subject: role\.subject/);
  assert.match(source, /level, difficulty: QUIZ_DIFFICULTY/);
  assert.match(source, /const ELEMENTARY_QUIZ_LEVEL = '國小高年級'/);
  assert.match(source, /國小' : '國中'/);
});

test('challenge continues after correct answers and ends on first wrong answer', () => {
  assert.match(source, /challenge\.streak \+= 1/);
  assert.match(source, /setTimeout\(\(\) => nextQuestion\(serial\), 550\)/);
  assert.match(source, /challenge\.active = false;\s*await finishChallenge\(serial\)/);
});

test('challenger must strictly beat current record and ties do not replace owner', () => {
  assert.match(source, /if \(streak <= liveTarget\) return/);
  assert.match(source, /challengeScore: streak/);
  assert.match(source, /同分不換榜/);
});

test('Five Immortals challenge is unlimited and preserves one-seat-per-player rule', () => {
  assert.match(source, /沒有挑戰次數限制/);
  assert.match(source, /再次問鼎/);
  assert.match(source, /alreadyOwnsOther/);
  assert.match(source, /一名修士同時只能據有一席仙位/);
});

test('old Five Immortals records migrate safely as zero challenge score', () => {
  assert.match(source, /Number\(owners\[id\]\?\.challengeScore\) \|\| 0/);
  assert.match(source, /owner\.challengeScore = Math\.max\(0, Number\(owner\.challengeScore\) \|\| 0\)/);
});


test('Five Immortals hides game instructions behind a circular info button', () => {
  assert.match(source, /id=\"five-immortals-help\"/);
  assert.match(source, /class=\"five-immortals-help\"/);
  assert.match(source, /id=\"five-immortals-guide\"[\s\S]*hidden/);
  assert.match(source, /guide\.hidden = !guide\.hidden/);
  assert.match(source, /aria-expanded/);
  assert.match(source, /同分不換榜/);
  assert.match(source, /每名修士同時只能據有一席仙位/);
});

test('five-immortal challenges use separate cohort seat documents',()=>{
  assert.match(source,/seatId\(cohort, item\.id\)/);
  assert.match(source,/seatId\(cohort, role\.id\)/);
  assert.match(source,/challenge = \{ active: true, serial, cohort: currentGroup\(\)/);
  assert.match(source,/fs\.where\('cohort', '==', cohort\)/);
  assert.match(source,/WRONG_COHORT/);
});

test('rank page contains only the standard ranking UI; challenge is opened separately in gameplay', () => {
  const html = readFileSync(join(__dirname, '../public/index.html'), 'utf8');
  const rank = html.slice(html.indexOf('id="page-rank"'), html.indexOf('id="page-settings"'));
  const gameplay = html.slice(html.indexOf('id="page-gameplay"'), html.indexOf('id="page-training"'));
  assert.match(rank, /id="leaderboard-body"/);
  assert.match(rank, /id="leaderboard-refresh"/);
  assert.doesNotMatch(rank, /五大仙|五仙問鼎|five-immortals/);
  assert.match(gameplay, /id="gameplay-five-immortals-entry"/);
  assert.doesNotMatch(source, /getElementById\('page-rank'\)/);
});

test('opening the ranking page does not mount or load the Five Immortals challenge; gameplay entry loads it on demand', async () => {
  const vm = require('node:vm');
  const els = new Map(), events = new Map(), entryEvents = new Map();
  let gameplayHidden = true, inserted = 0, queries = 0;
  const entry = { addEventListener: (name, fn) => entryEvents.set(name, fn), setAttribute: (name, value) => { entry[name] = value; } };
  const entries = { after(box) {
    inserted++;
    els.set(box.id, box);
    for (const id of ['five-immortal-list','five-immortal-lock']) {
      els.set(id, {innerHTML:'', textContent:'', querySelectorAll:()=>[], querySelector:()=>null});
    }
  } };
  els.set('gameplay-five-immortals-entry', entry);
  els.set('page-gameplay',{classList:{contains:()=>gameplayHidden},querySelector:selector=>selector==='.gameplay-entries'?entries:null});
  // A rank DOM mutation would be a regression: the challenge may not use it.
  els.set('page-rank',{querySelector(){throw Error('must not mount in ranking');}});
  const document = {readyState:'complete', getElementById:id=>els.get(id)||null,
    createElement:()=>({hidden:false,querySelector:()=>null}),head:{appendChild(el){els.set(el.id,el);}}};
  const window = {getCurrentUserData:()=>({stats:{totalScore:1500},profile:{educationLevel:'國中一年級'}}),
    getLeaderboardEducationGroup:()=> 'junior', addEventListener:(name,fn)=>events.set(name,fn)};
  const auth = {currentUser:{uid:'me'}};
  const fs = {getFirestore:()=>({}), collection:()=>({}), where:()=>({}), query:()=>({}),
    getDocs:async()=>{queries++;return {forEach(){}};}};
  const testImport=async url=>url.includes('firebase-app')?{getApp:()=>({})}:url.includes('firebase-auth')?{getAuth:()=>auth}:fs;
  vm.runInNewContext(source.replace(/^import .*;$/gm,'').replaceAll('import(', 'testImport('),
    {window,document,testImport,console,resolvePlayerAvatar:()=>'',playerRepository:{}});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  for(const event of ['xiuxian:user-data-ready','xiuxian:stats-updated','xiuxian:quest-progress-updated','focus','xiuxian:page-switched'])events.get(event)?.();
  await tick();assert.equal(inserted,0);assert.equal(queries,0,'ranking never reads the challenge board');
  gameplayHidden=false;
  entryEvents.get('click')();await tick();
  assert.equal(inserted,1);assert.equal(queries,1);
  assert.equal(els.get('five-immortals').hidden,false);assert.equal(entry['aria-expanded'],'true');
  assert.match(els.get('five-immortal-list').innerHTML,/儒仙/);
  entryEvents.get('click')();assert.equal(els.get('five-immortals').hidden,true);
  gameplayHidden=true;events.get('focus')();events.get('xiuxian:page-switched')();await tick();
  assert.equal(queries,1);
  gameplayHidden=false;entryEvents.get('click')();await tick();
  assert.equal(inserted,1,'reopening uses the same section');assert.equal(queries,2);
});
