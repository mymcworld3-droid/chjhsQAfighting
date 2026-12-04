const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const rulesSource = readFileSync(join(__dirname, '../public/cultivation/daily-meditation-rules.js'), 'utf8');
const context = vm.createContext({ Date, Intl, Math, Number, Object, String });
vm.runInContext(rulesSource.replace(/^export /gm, '') +
  '\nglobalThis.rules = { meditationDateKey, nextMeditationStreak, meditationReward };', context);
const { meditationDateKey, nextMeditationStreak, meditationReward } = context.rules;

test('daily meditation always resets at midnight in Taiwan', () => {
  assert.equal(meditationDateKey(new Date('2026-09-21T15:59:59Z')), '2026-09-21');
  assert.equal(meditationDateKey(new Date('2026-09-21T16:00:00Z')), '2026-09-22');
});

test('streak advances across month boundaries, breaks after missed day', () => {
  assert.equal(nextMeditationStreak('', 0, '2026-09-22'), 1);
  assert.equal(nextMeditationStreak('2026-09-21', 6, '2026-09-22'), 7);
  assert.equal(nextMeditationStreak('2026-08-31', 29, '2026-09-01'), 30);
  assert.equal(nextMeditationStreak('2024-02-28', 2, '2024-02-29'), 3);
  assert.equal(nextMeditationStreak('2026-09-20', 27, '2026-09-22'), 1);
  assert.equal(nextMeditationStreak('2026-09-22', 7, '2026-09-22'), 7);
  assert.equal(nextMeditationStreak('2026-09-23', 7, '2026-09-22'), 1);
});

test('early streak rewards start on day two, cultivation bonus on day three', () => {
  assert.equal(meditationReward(80, 1, 5).cultivation, 3);
  assert.equal(meditationReward(80, 1, 5).gold, 30);
  assert.equal(meditationReward(80, 2, 5).gold, 40);
  assert.equal(meditationReward(80, 3, 5).cultivation, 4);
  assert.equal(meditationReward(80, 3, 5).gold, 45);
  assert.equal(meditationReward(80, 7, 5).cultivation, 5);
  assert.equal(meditationReward(80, 7, 5).gold, 70);
});

test('every realm uses its own reward threshold', () => {
  const expected = [
    [0, 1, 10], [19, 1, 10], [20, 2, 20], [39, 2, 20], [40, 2, 20], [79, 2, 20],
    [80, 3, 30], [120, 4, 45], [240, 5, 60], [480, 6, 80],
    [840, 7, 100], [1320, 8, 130], [1920, 9, 160], [2640, 10, 200]
  ];
  for (const [score, cultivation, gold] of expected) {
    const reward = meditationReward(score, 1, 5);
    assert.equal(reward.cultivation, cultivation, 'cultivation at ' + score);
    assert.equal(reward.gold, gold, 'spirit stones at ' + score);
  }
});

test('three or four of five correct answers grant half base plus full streak; poor results grant only five stones', () => {
  const partial = meditationReward(80, 7, 3);
  assert.equal(partial.cultivation, 4);
  assert.equal(partial.gold, 55);
  for (const count of [0, 1, 2]) {
    const reward = meditationReward(2640, 90, count);
    assert.equal(reward.cultivation, 0);
    assert.equal(reward.gold, 5);
  }
});

test('streak bonus is capped from day ninety onwards', () => {
  assert.equal(meditationReward(2640, 90, 5).cultivation, 16);
  assert.equal(meditationReward(2640, 90, 5).gold, 400);
  assert.equal(meditationReward(2640, 10000, 5).cultivation, 16);
  assert.equal(meditationReward(2640, 10000, 5).gold, 400);
});

test('meditation challenge is registered and local check-in is no longer used', () => {
  const read = path => readFileSync(join(__dirname, '../public', path), 'utf8');
  const loader = read('main.js');
  const legacy = read('main-legacy.js');
  const theme = read('cultivation/cultivation-theme.js');
  const html = read('index.html');
  const meditation = read('cultivation/daily-meditation.js');
  assert.match(loader, /cultivation\/daily-meditation\.js/);
  assert.match(legacy, /window\.fetchDailyMeditationQuestion = fetchOneQuestion/);
  assert.match(theme, /window\.openDailyMeditation\?\.\(\)/);
  assert.doesNotMatch(theme, /localStorage\.setItem\(KEY/);
  assert.match(html, /id="xiuxian-meditation-streak"/);
  assert.match(meditation, /authenticatedMainFetch/);
  assert.doesNotMatch(meditation, /runTransaction|increment\(/);
  const api = readFileSync(join(__dirname, '../daily-meditation-api.cjs'), 'utf8');
  assert.match(api, /db\.runTransaction/);
  assert.match(api, /cultivation:reward\.cultivation/);
});


const mistakeSource = readFileSync(join(__dirname, '../public/cultivation/daily-meditation-mistakes.js'), 'utf8');
const mistakeContext = vm.createContext({ Math, Number, Object, Set, String, Map, Array });
vm.runInContext(mistakeSource.replace(/^export /gm, '') +
  '\nglobalThis.mistakes = { buildMeditationMistakePool, chooseMeditationMistakes };', mistakeContext);
const { buildMeditationMistakePool, chooseMeditationMistakes } = mistakeContext.mistakes;
const example = (q, correct, mode = 'infinite') => ({
  mode, question: q, options: ['第一項', '第二項', '第三項'],
  correctIdx: 1, userIdx: correct ? 1 : 0, isCorrect: correct, explanation: '錯題解析'
});

test('daily meditation draws wrong answers from solo and dongtian, not unrelated logs', () => {
  const logs = [
    { mode: 'dongtian', dongtianAnswers: [
      { q: '洞天錯題一', options: ['A', 'B'], correctIdx: 1, userIdx: 0, isCorrect: false, exp: '解析一' },
      { q: '洞天答對題', options: ['A', 'B'], correctIdx: 1, userIdx: 1, isCorrect: true }
    ] },
    example('問道錯題一', false),
    example('問道錯題二', false),
    example('問道答對題', true),
  ];
  const pool = buildMeditationMistakePool(logs);
  assert.equal(pool.total, 3);
  const picked = chooseMeditationMistakes(pool, 3, () => 0.5);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked.map(q => q.key)).size, 3);
  assert.ok(picked.some(q => q.source === '洞天錯題'));
  assert.ok(picked.every(q => q.data.ans >= 0));
});

test('previously wrong but later corrected questions are fallback only', () => {
  const logs = [
    example('修正題', true),
    example('未修正題', false),
    example('修正題', false),
    { ...example('缺少選項', false), options: [] },
    { ...example('跳過題', false), userIdx: -1 },
    { ...example('沒有正解', false), correctIdx: -1 }
  ];
  const pool = buildMeditationMistakePool(logs);
  assert.equal(pool.total, 2);
  assert.equal(pool.unresolved.length, 1);
  assert.equal(pool.reviewed.length, 1);
  assert.equal(chooseMeditationMistakes(pool, 3, () => 0).length, 2);
  assert.equal(chooseMeditationMistakes(pool, 1, () => 0)[0].data.q, '未修正題');
});

test('review logs support recurring wrong answers and mastered answers', () => {
  const logs = [
    { mode: 'daily-meditation', dailyMeditationAnswers: [
      { q: '再錯題', options: ['A', 'B'], correctIdx: 1, userIdx: 0, isCorrect: false },
      { q: '已掌握題', options: ['A', 'B'], correctIdx: 1, userIdx: 1, isCorrect: true }
    ] },
    { mode: 'dongtian', dongtianAnswers: [
      { q: '已掌握題', options: ['A', 'B'], correctIdx: 1, userIdx: 0, isCorrect: false }
    ] }
  ];
  const pool = buildMeditationMistakePool(logs);
  assert.equal(pool.total, 2);
  assert.equal(pool.unresolved[0].data.q, '再錯題');
  assert.equal(pool.reviewed[0].data.q, '已掌握題');
});

test('new meditation runner gets server sessions and never submits its own correct count', () => {
  const source = readFileSync(join(__dirname, '../public/cultivation/daily-meditation.js'), 'utf8');
  const api = readFileSync(join(__dirname, '../daily-meditation-api.cjs'), 'utf8');
  assert.match(source, /request\('start'\)/);
  assert.match(source, /questionId:session.question.id,choice,activeMs/);
  assert.match(source, /request\('finish',\{date:session\.date,runId:session\.runId\}\)/);
  assert.match(api, /daily\?\.plan\|\|dailyPlan\(\)/);
  assert.match(api, /sessionTotal\(c.session\)/);
  assert.match(api, /dailyMeditationAnswers:answers/);
});

test('meditation retries retain the original choice and final settlement survives status refresh failure',()=>{
 const source=readFileSync(join(__dirname,'../public/cultivation/daily-meditation.js'),'utf8');
 assert.match(source,/button\.disabled=session\.questionAnswered\|\|!!pendingAnswer/);
 assert.match(source,/retry\.onclick=\(\)=>void submitPendingAnswer\(\)/);
 assert.match(source,/const body=pendingAnswer/);
 assert.match(source,/request\('answer',body\);session=result\.session;pendingAnswer=null/);
 assert.match(source,/request\('next',\{date:session\.date,runId:session\.runId,questionId:session\.question\?\.id\}\)/);
 assert.match(source,/completed:true,session:null,personalStars/);
 assert.match(source,/今日閉關已結算；共修進度尚未同步/);
 assert.match(source,/if\(value\.realmGate\)player\.stats\.realmDungeonGateV1=value\.realmGate/);
 assert.match(source,/個人修為/);
 assert.match(source,/\.dm-milestones\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('cooperative reward catalog contains only current resources',()=>{
 const rules=require('../public/cultivation/daily-meditation-rules.js');
 assert.deepEqual([3,6,9,12,15].map(s=>rules.meditationCoopReward(20,s)),[{gold:20,cultivation:0,weaponDungeonTicket:0},{gold:20,cultivation:1,weaponDungeonTicket:0},{gold:40,cultivation:0,weaponDungeonTicket:0},{gold:20,cultivation:2,weaponDungeonTicket:0},{gold:20,cultivation:0,weaponDungeonTicket:1}]);
});
