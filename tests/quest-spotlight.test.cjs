const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/cultivation/quest-system.js'), 'utf8');
function fixture() {
  let user = { uid: 'u1' }, day = '2026-10-17', week = '2026-10-12';
  const elements = new Map();
  const rootClasses=new Set();
  const document = { documentElement:{classList:{toggle(name,value){if(value)rootClasses.add(name);else rootClasses.delete(name);}}}, getElementById(id) {
    if (!elements.has(id)) elements.set(id, { textContent: '', hidden: false,
      classes: new Set(), attributes: {}, classList: { toggle(name, value) {
        if (value) elements.get(id).classes.add(name); else elements.get(id).classes.delete(name);
      }, contains(name) { return elements.get(id).classes.has(name); } }, setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; } });
    return elements.get(id);
  } };
  const ctx = vm.createContext({ document, getMainUser: () => user,
    window: { QARealmGuidance: require('../public/cultivation/realm-guidance.js'), XianxiaQuestRules: { dateKey: () => day, weekKey: () => week } },
    authenticatedMainFetch() { throw Error('rendering must never fetch'); } });
  vm.runInContext(source.slice(source.indexOf('  let snapshot'), source.indexOf('  function mount()')) + `
    this.load = value => { snapshot = value; account = 'u1'; };
    this.setBusy = value => { busy = value; };
    this.setPromotion = value => { promoting=value; };
    this.setServer = value => { serverSnapshot=value; confirmedRevision=revision; };\n    this.markStale = () => { revision+=1; };\n    this.claimKey = claimKey;
  `, ctx);
  const meter={hidden:true,max:1,value:0};
  document.getElementById('quest-spotlight').querySelector=selector=>selector==='.home-v2-quest-meter'?meter:null;
  const data = { date: day, weeklyKey: week, path: null, daily: [], commissions: [], weekly: [], pathTicketRewards: [] };
  ctx.load(data);
  return { ctx, data, elements, meter, rootClasses, user: value => { user = value; },
    rollover: () => { day = '2026-10-19'; week = '2026-10-19'; } };
}
const quest = (id, current, target = 10, extra = {}) => ({ id, title: id, current, target,
  metric: 'solo', destination: 'solo', reward: { gold: 120, weaponDungeonTicket: 1 }, ...extra });

test('home recommendation offers ready rewards across categories before unfinished objectives', () => {
  const { ctx, data } = fixture();
  data.path = quest('path', 9);
  data.daily = [quest('daily', 10, 10, { claimable: true })];
  assert.equal(ctx.recommendedQuest().q.id, 'daily');
  assert.equal(ctx.recommendedQuest().kind, 'daily');
  data.pathTicketRewards.push(quest('supplement', 1, 1, { claimable: true, supplemental: true }));
  assert.equal(ctx.recommendedQuest().q.id, 'daily');
  assert.deepEqual(Array.from(ctx.optimisticSnapshot(data,new Map()).pathTicketRewards),[]);
});

test('nearest available objective wins without suggesting locked or already claimed quests', () => {
  const { ctx, data } = fixture();
  data.path = quest('path', 8);
  data.daily = [quest('locked', 10, 10, { claimable: true, locked: true }),
    quest('paid', 10, 10, { claimable: true, claimed: true }), quest('daily', 1, 3)];
  data.weekly = [quest('weekly', 45, 50)];
  assert.equal(ctx.recommendedQuest().q.id, 'weekly');
  data.weekly[0].claimed = true;
  assert.equal(ctx.recommendedQuest().q.id, 'path');
});

test('rollover and account changes cannot expose expired rewards or another player snapshot', () => {
  const { ctx, data, rollover, user, elements } = fixture();
  data.path = quest('path', 2);
  data.daily = [quest('daily', 10, 10, { claimable: true })];
  data.weekly = [quest('weekly', 10, 10, { claimable: true })];
  rollover();
  assert.equal(ctx.recommendedQuest().q.id, 'path');
  user({ uid: 'u2' });
  assert.equal(ctx.recommendedQuest(), null);
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-title').textContent, '查看今日任務');
  user(null); ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-slot').hidden, true);
});

test('home rendering reuses data, shows tickets first and keeps claims enabled while existing requests run', () => {
  const { ctx, data, elements } = fixture();
  data.daily = [quest('<任務>', 8)];
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-title').textContent, '<任務>');
  assert.equal(elements.get('quest-spotlight-progress').textContent, '答對 8／10');
  assert.equal(elements.get('quest-spotlight-reward').textContent, '副本券 ×1 · 120 靈石');
  assert.equal(elements.get('quest-spotlight-action').textContent, '繼續問道 →');
  data.daily[0].claimable = true; data.daily[0].current = 10;
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-action').textContent, '領取獎勵 →');
  assert.ok(elements.get('quest-spotlight').classes.has('quest-spotlight-ready'));
  ctx.setBusy(true); ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight').disabled, false);
  assert.equal(elements.get('quest-spotlight-action').textContent, '領取獎勵 →');
  ctx.status('獎勵已領取');
  assert.equal(elements.get('quest-spotlight-status').textContent, '獎勵已領取');
});

test('the main progress card prioritizes genuine daily progress over path or weekly objectives',()=>{
  const {ctx,data,elements}=fixture();
  data.path=quest('main-path',9,10,{claimable:true});
  data.weekly=[quest('weekly',45,50,{claimable:true})];
  data.daily=[quest('daily-solo-ten',9,10,{reward:{gold:80,cultivation:1,weaponDungeonTicket:0}})];
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-title').textContent,'daily-solo-ten');
  assert.equal(elements.get('quest-spotlight-progress').textContent,'答對 9／10');
  assert.equal(elements.get('quest-spotlight-reward').textContent,'80 靈石 · 1 修為');
  data.daily[0].claimed=true;
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-title').textContent,'今日任務皆已完成');
});

test('home daily shortcut never substitutes a path or weekly mission when daily rows are missing', () => {
  const {ctx,data,elements}=fixture();
  data.path=quest('path',10,10,{claimable:true});
  data.weekly=[quest('weekly',10,10,{claimable:true})];
  assert.equal(ctx.recommendedDailyQuest(),null);
  ctx.renderSpotlight();
  assert.equal(elements.get('quest-spotlight-title').textContent,'今日任務皆已完成');
});


test('optimistic receipts only mark matching task periods and leave the source snapshot untouched', () => {
  const {ctx,data}=fixture();
  const q=quest('daily',10,10,{claimable:true});
  data.daily=[q,quest('other',10,10,{claimable:true})];
  const pending=new Map([[ctx.claimKey('daily',q,data.date),{}]]);
  const view=ctx.optimisticSnapshot(data,pending);
  assert.equal(view.daily[0].claimed,true);
  assert.equal(view.daily[0].claimable,false);
  assert.equal(view.daily[1].claimable,true);
  assert.equal(data.daily[0].claimed,undefined);
  assert.equal(ctx.optimisticSnapshot({...data,date:'2026-10-18'},pending).daily[0].claimable,true);
});
test('optimistic path receipts do not unlock future realms or block other independent claims',()=>{
  const {ctx,data}=fixture();
  const q=quest('first',10,10,{claimable:true,complete:true});
  const next=quest('next',10,10,{complete:true,sequenceLocked:false,claimable:true});
  const future=quest('future',10,10,{complete:true,realmLocked:true,locked:true,claimable:false});
  data.path=q;data.pathRows=[q,next,future];
  const view=ctx.optimisticSnapshot(data,new Map([[ctx.claimKey('path',q,'path'),{}]]));
  assert.equal(view.path.id,'next');
  assert.equal(view.path.claimable,true);
  assert.equal(view.pathRows[2].claimable,false);
  const reverse=ctx.optimisticSnapshot(data,new Map([[ctx.claimKey('path',next,'path'),{}]]));
  assert.equal(reverse.path.id,'first');assert.equal(reverse.path.claimable,true);
  assert.equal(reverse.pathRows[1].claimed,true);
  assert.equal(data.path.id,'first');assert.equal(data.pathRows[1].claimed,undefined);
});

test('home progress meter reads numeric quest data, clears missing and cross-account values without disabling claims',()=>{
  const {ctx,data,elements,meter,user}=fixture();
  data.daily=[quest('numeric',3,5)];ctx.renderSpotlight();
  assert.equal(meter.hidden,false);assert.equal(meter.max,5);assert.equal(meter.value,3);
  data.daily=[quest('invalid',3,0)];ctx.renderSpotlight();assert.equal(meter.hidden,true);assert.equal(meter.value,0);
  data.daily=[quest('unknown','3',5)];ctx.renderSpotlight();assert.equal(meter.hidden,true);
  data.daily=[quest('ready',10,5,{claimable:true})];ctx.renderSpotlight();assert.equal(meter.value,5);
  ctx.setBusy(true);ctx.renderSpotlight();assert.equal(elements.get('quest-spotlight').disabled,false);
  user({uid:'u2'});ctx.renderSpotlight();assert.equal(meter.hidden,true);assert.equal(meter.value,0);
});

test('a later ready path task is recommended even if the first task is incomplete',()=>{
 const {ctx,data}=fixture();
 data.path=quest('first',0,10,{claimable:false});
 data.pathRows=[data.path,quest('later',10,10,{claimable:true}),quest('future',10,10,{locked:true,claimable:false})];
 assert.equal(ctx.recommendedQuest().q.id,'later');
});

test('promotion glow requires a current-account confirmed ready state and stops after settlement',()=>{
 const {ctx,data,rootClasses,user}=fixture();
 const flag='qa-realm-promotion-ready';
 data.pathRows=[];data.realmGate={currentId:'path-qi-five',earned:20,reserve:1,next:{id:'path-foundation',realm:'築基',score:20,missingTasks:[],needsSeat:false,ready:true}};
 ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),false,'optimistic data cannot enable glow');
 ctx.setServer(data);ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),true);
 ctx.setPromotion(true);ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),false);
 ctx.setPromotion(false);ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),true);
 ctx.markStale();ctx.syncQuestIndicator();assert.equal(rootClasses.has(flag),false,'invalidated server data cannot enable glow');
  ctx.setServer({...data,realmGate:{...data.realmGate,next:{...data.realmGate.next,ready:false}}});ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),false);
 ctx.setServer(data);user({uid:'u2'});ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),false);
 user(null);ctx.syncQuestIndicator();
 assert.equal(rootClasses.has(flag),false);
});
