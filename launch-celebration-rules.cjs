'use strict';

const DAY = 86400000;
const ID = 'qingyun-launch-1';
const SHOP_TOTAL = 570;
const MAX_SEALS = 670;
const TRIAL_BONUS = Object.freeze([30,35,35]);
const WEAPON_ID = 'sword-qingyun-founder';
const { SKINS, SKIN_NAMES } = require('./public/cultivation/launch-weapon-skins.js');
const FRAME = 'qingyun-first-light';
const TESTER = 'qingyun-pioneer';
const MEMENTO = 'qingyun-founder-token';
const TASKS = Object.freeze([
  ['answers', '初識大道', 10, '活動期間有效答題', 'solo'],
  ['meditation', '靜心悟道', 2, '活動期間完成每日閉關', 'meditation'],
  ['weapon', '百兵初識', 1, '任一正式武器達到 Lv.5', 'weapon'],
  ['trial', '初試鋒芒', 1, '通關問道試煉', 'trial'],
  ['path', '仙道有成', 3, '突破築基、金丹、元嬰（舊版任務紀錄仍有效）', 'path'],
  ['dungeon', '秘境尋寶', 1, '通關任一武器副本', 'dungeon']
].map(([id, name, target, description, action]) => Object.freeze({ id, name, target, description, action })));
const REALMS = Object.freeze([[20, '築基'], [80, '金丹'], [120, '元嬰']]);
const TRIALS = Object.freeze([
  { name: '築基', hint: '初入祖庭', difficulty: 0 },
  { name: '金丹', hint: '劍靈試煉', difficulty: 1 },
  { name: '化神', hint: '問劍祖庭', difficulty: 3 }
].map(Object.freeze));
const PRODUCTS = Object.freeze([
  [WEAPON_ID, '青雲開山劍', 'weapon', 150],
  [SKINS.sword, SKIN_NAMES[SKINS.sword], 'skin', 50],
  [SKINS.totem, SKIN_NAMES[SKINS.totem], 'skin', 50],
  [SKINS.bow, SKIN_NAMES[SKINS.bow], 'skin', 50],
  [FRAME, '青雲初啟', 'frame', 40],
  ['qingyun-first-disciple', '初代修士', 'title', 10, 1, 'founder'],
  ['qingyun-path-begins', '仙途初啟', 'title', 10, 1, 'golden'],
  ['qingyun-builder', '青雲共築者', 'title', 10, 1, 'community'],
  [MEMENTO, '青雲開山令', 'memento', 10, 1, 'founder'],
  ['spirit-stones', '靈石 ×200', 'resource', 10, 15],
  ['weapon-dungeon-ticket', '武器副本券 ×1', 'resource', 4, 10]
].map(([id, name, category, price, limit = 1, condition = '']) => Object.freeze({ id, name, category, price, limit, condition })));
const DEFAULT = Object.freeze({
  login: 20, daily: 5, meditation: 10, task: 20, realm: 10, community: 10,
  trials: Object.freeze([40, 50, 60]), goals: Object.freeze([500, 1500, 3000, 5000, 8000]),
  products: PRODUCTS
});
const CONDITIONS = Object.freeze({
  founder: '累計登入 5 日並完成 4 項初入仙途任務',
  golden: '正式晉升金丹境',
  community: '全服達成最終里程碑且個人貢獻至少 20 題'
});
const dateKey = now => new Date(now + 8 * 3600000).toISOString().slice(0, 10);
const cutoff = ms => dateKey(ms) === dateKey(ms - 1) ? false : true;
const totalProduced = r => r.login * 7 + r.daily * 28 + r.meditation * 4 + r.task * 6 + r.realm * 3 + r.community * 5 + r.trials.reduce((a, b) => a + b, 0);
const totalPrice = r => r.products.reduce((n, item) => n + item.price * item.limit, 0);
const fail = (message, status = 409) => Object.assign(Error(message), { status });

function draft(input = {}) {
  const date = input.startDate;
  if (typeof date !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) throw fail('請以台灣日期設定活動開始日', 400);
  const startAt = Date.parse(date + 'T00:00:00+08:00');
  if (!Number.isFinite(startAt) || dateKey(startAt) !== date || !cutoff(startAt)) throw fail('開始日期無效', 400);
  const number = (value, maximum = MAX_SEALS) => {
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) throw fail('價格、門檻與令印數量須為有效整數', 400);
    return value;
  };
  const source = input.rules || DEFAULT;
  const entries = Array.isArray(source.products) ? source.products : [];
  if (entries.length !== PRODUCTS.length || source.trials?.length !== 3 || source.goals?.length !== 5) throw fail('慶典活動或商品配置不完整', 400);
  const rules = Object.fromEntries(['login', 'daily', 'meditation', 'task', 'realm', 'community'].map(key => [key, number(source[key])]));
  rules.trials = Array.from(source.trials, value => number(value));
  rules.goals = Array.from(source.goals, value => number(value, 10000000));
  if (rules.goals.some((value, index) => index > 0 && value <= rules.goals[index - 1])) throw fail('共築門檻須依序遞增', 400);
  rules.products = PRODUCTS.map(product => {
    const row = entries.find(item => item?.id === product.id);
    return { ...product, price: number(row?.price), limit: number(row?.limit, product.category === 'resource' ? 30 : 1) };
  });
  if (totalProduced(rules) !== MAX_SEALS || totalPrice(rules) !== SHOP_TOTAL) throw fail('令印總產出須為 670 枚、寶閣總價須為 570 枚', 400);
  return { id: ID, version: 2, startDate: date, startAt, earnEnd: startAt + 14 * DAY, shopEnd: startAt + 17 * DAY, rules, publishedAt: null };
}

// Preserve announced prices and all settled receipts. Only new trial clears
// earn the extra reward under the upgraded dungeon rules.
function effectiveConfig(config) {
  if (!config) return config;
  const rules = config.rules;
  const products = rules.products.map(item => {
    const name = SKIN_NAMES[item.id];
    return name && name !== item.name ? { ...item, name } : item;
  });
  if (config.version >= 2) return { ...config, rules: { ...rules, products } };
  return { ...config, version: 2, rules: { ...rules, products, trials: rules.trials.map((n,i) => n + TRIAL_BONUS[i]) } };
}
function phase(config, now) {
  if (!config?.publishedAt || now < config.startAt) return 'inactive';
  if (now < config.earnEnd) return 'earning';
  return now < config.shopEnd ? 'exchange' : 'ended';
}

module.exports = { ID, DAY, MAX_SEALS, SHOP_TOTAL, effectiveConfig, WEAPON_ID, SKINS, FRAME, TESTER, MEMENTO, TASKS, REALMS, TRIALS, PRODUCTS, DEFAULT, CONDITIONS, dateKey, totalProduced, totalPrice, draft, phase, fail };
