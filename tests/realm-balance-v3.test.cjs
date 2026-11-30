const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function read(rel) { return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'); }

const theme = read('public/cultivation/cultivation-theme.js');
const rules = read('public/cultivation/cultivation-rules.js');
const battle = read('public/cultivation/battle-mode-v2.js');
const artifacts = read('public/cultivation/artifact-catalog.js');

test('realm pacing reaches Foundation at 20 cultivation after five Qi layers, with Golden Core at 80', () => {
  assert.match(theme, /name: '築基', sub: '初期', need: 20/);
  assert.match(theme, /name: '築基', sub: '中期', need: 40/);
  assert.match(theme, /name: '築基', sub: '後期', need: 60/);
  assert.match(theme, /name: '金丹', sub: '丹成一品', need: 80/);
  assert.match(rules, /const GOLDEN_CORE_SCORE = 80;/);
  assert.match(battle, /const FOUNDATION_SCORE = 20;/);
});

test('every active realm table transitions directly from Qi five to Foundation at twenty cultivation', () => {
  const files = ['public/main-legacy.js', 'public/cultivation/cultivation-theme.js',
    'public/cultivation/xiuxian-live-sync.js', 'public/cultivation/realm-breakthrough-feedback.js',
    'public/cultivation/cultivation-progression-v2.js'];
  for (const file of files) {
    const source = read(file);
    const table = vm.runInNewContext(source.match(/const (?:FALLBACK_)?REALMS = (\[[\s\S]*?\n\s*\]);/)[1]);
    const realmAt = score => table.filter(row => score >= row.need && row.name !== '真仙').at(-1);
    assert.deepEqual(Array.from(table.filter(row => row.name === '煉氣'), row => row.sub), ['一層','二層','三層','四層','五層'], file);
    assert.equal(realmAt(17).sub, '五層', file);
    for (const score of [20,21,25,30,35,39]) {
      assert.equal(realmAt(score).name, '築基', file + ':' + score);
      assert.equal(realmAt(score).sub, '初期', file + ':' + score);
    }
    assert.equal(realmAt(40).sub, '中期');
    assert.equal(realmAt(60).sub, '後期');
    assert.equal(realmAt(80).name, '金丹');
  }
});

test('legacy saved realm indices cannot mislabel players after removing Qi layers six through nine', () => {
  const source = read('public/main-legacy.js');
  const table = source.match(/const REALMS = (\[[\s\S]*?\n\]);/)[1];
  const functions = source.slice(source.indexOf('function getRankName('), source.indexOf('// Linking a provider'));
  const runtime = vm.runInNewContext('const REALMS = ' + table + ';\n' + functions + '\n({getRankName,getRankMarkup,calculateRankFromScore})',
    {window:{limitImmortalRank:index => index}});
  for (const [oldRank,score,label] of [[5,17,'煉氣 五層'],[6,20,'築基 初期'],[9,25,'築基 初期'],
    [10,30,'築基 初期'],[13,80,'金丹 丹成一品'],[14,120,'元嬰 元嬰出竅']]) {
    assert.equal(runtime.getRankName(oldRank,'tester',score), label);
    assert.equal(runtime.getRankMarkup(oldRank,'tester',score).trim(), label);
  }
});

test('post-nascent-soul curve grows with investable cultivation bonuses', () => {
  const expected = [['元嬰',120],['化神',240],['煉虛',480],['合體',840],['渡劫',1320],['半仙',1920],['真仙',1920]];
  for (const [name, need] of expected) assert.match(theme, new RegExp("name: '" + name + "'.*need: " + need));
  assert.match(artifacts, /id: 'golden-core'.*need: 80/);
  assert.match(artifacts, /id: 'mahayana'.*need: 1320/);
});

test('base +2 answer gaps increase after Nascent Soul while spirit bonuses shorten the grind', () => {
  const thresholds = [80, 120, 240, 480, 840, 1320, 1920];
  const answerGaps = thresholds.slice(1).map((need, index) => (need - thresholds[index]) / 2);
  assert.deepEqual(answerGaps, [20, 60, 120, 180, 240, 300]);
  for (let i = 1; i < answerGaps.length; i += 1) assert.ok(answerGaps[i] >= answerGaps[i - 1]);
  const fullyTrainedGaps = thresholds.slice(2).map((need, index) => (need - thresholds[index + 1]) / 12);
  assert.deepEqual(fullyTrainedGaps, [10, 20, 30, 40, 50]);
});
