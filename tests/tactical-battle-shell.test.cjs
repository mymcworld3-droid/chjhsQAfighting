const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('public/cultivation/battle-shell.js');
const load=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('shared shell marks existing regions, loads stylesheet once and cleans mode',async()=>{
  const {mountBattleShell,unmountBattleShell}=await load();
  const links=[],classes=new Set();
  const doc={getElementById:id=>links.find(l=>l.id===id),createElement:()=>({}),head:{append:l=>links.push(l)}};
  const header={dataset:{}},stage={dataset:{}},resource={dataset:{}},outsider={dataset:{}};
  const children=[header,stage,resource];
  const root={ownerDocument:doc,dataset:{},classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},contains:n=>children.includes(n)};
  assert.equal(mountBattleShell(root,'trial',{header,stage,resource,actions:outsider}),true);
  assert.equal(root.dataset.battleShellMode,'trial');
  assert.equal(header.dataset.battleRegion,'header');
  assert.equal(stage.dataset.battleRegion,'stage');
  assert.equal(resource.dataset.battleRegion,'resource');
  assert.equal(outsider.dataset.battleRegion,undefined);
  assert.equal(mountBattleShell(root,'dungeon',{header,stage}),true);
  assert.equal(links.length,1);
  assert.equal(root.dataset.battleShellMode,'dungeon');
  unmountBattleShell(root);
  assert.equal(classes.has('qa-battle-shell'),false);
  assert.equal(root.dataset.battleShellMode,undefined);
  assert.equal(mountBattleShell(root,'trial',{header}),false);
});
test('both live adapters share shell, with scoped header styling',()=>{
  const trial=read('public/cultivation/tactical-combat.js');
  const dungeon=read('public/cultivation/dungeon-map-view.js');
  const css=read('public/styles/battle-shell.css');
  assert.match(trial,/mountBattleShell\(root,battleMode/);
  assert.match(dungeon,/mountBattleShell\(root,'dungeon'/);
  assert.match(trial,/unmountBattleShell\(root\)/);
  assert.match(css,/\[data-battle-region="header"\]/);
  assert.match(css,/border-bottom:0!important/);
});

test('trial header remains below weapon dungeon settlement',()=>{
  const css=read('public/styles/battle-shell.css');
  const legacy=read('public/styles/tactical-combat.css');
  assert(Number(css.match(/--battle-layer-header:(\d+)/)[1])<Number(legacy.match(/\.tc-modal:has\(\.tc-dungeon-settlement\)\{z-index:(\d+)/)[1]));
  assert.match(css,/#dungeon-map-view\.qa-battle-shell\.tc-quarter-layout\{--battle-layer-header:11;/);
});

test('shared header preserves nodes and restores legacy layout',async()=>{
  const {mountBattleHeader,unmountBattleHeader,setBattleHeaderContext}=await load();
  class Node{
    constructor(){this.children=[];this.dataset={};this.textContent='';}
    get nextSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]||null;}
    insertBefore(n,next){n.remove();const i=next?this.children.indexOf(next):this.children.length;assert(i>=0);this.children.splice(i,0,n);n.parentNode=this;}
    append(...nodes){for(const n of nodes)this.insertBefore(n,null);}
    remove(){if(this.parentNode){const a=this.parentNode.children;a.splice(a.indexOf(this),1);this.parentNode=null;}}
    contains(n){return this===n||this.children.some(c=>c.contains(n));}
  }
  const root=new Node(),header=new Node(),title=new Node(),status=new Node(),headerActions=new Node(),button=new Node(),stage=new Node(),objective=new Node(),boss=new Node(),canvas=new Node();
  root.ownerDocument={createElement:()=>new Node()};
  root.append(header,stage);header.append(title,headerActions);headerActions.append(button,status);stage.append(canvas,objective,boss);
  for(let i=0;i<2;i++){
    assert(mountBattleHeader(root,{header,title,status,headerActions,objective,boss,context:'第 39 關'}));
    assert.equal(header.children[1],status);assert.equal(headerActions.children[0],button);
    assert.equal(stage.children[0],canvas);assert.deepEqual(stage.children[1].children,[objective,boss]);
    setBattleHeaderContext(root,'即時戰鬥');assert.equal(header.children[0].children[0].textContent,'即時戰鬥');
  }
  unmountBattleHeader(root);
  assert.deepEqual(header.children,[title,headerActions]);assert.deepEqual(headerActions.children,[button,status]);assert.deepEqual(stage.children,[canvas,objective,boss]);
});

test('overlay manager registers existing nodes, changes kind and restores metadata without changing visibility',async()=>{
  const {mountBattleOverlays,registerBattleOverlay,unmountBattleOverlays}=await load();
  const panel={dataset:{},hidden:true},quiz={dataset:{battleOverlay:'previous'},hidden:false},outside={dataset:{}};
  const root={contains:n=>n===panel||n===quiz};
  const manager=mountBattleOverlays(root,{inspector:panel,quiz,notice:outside});
  assert.equal(panel.dataset.battleOverlay,'inspector');assert.equal(outside.dataset.battleOverlay,undefined);
  assert.deepEqual(manager.visible(),['quiz']);
  assert(registerBattleOverlay(root,'settlement',panel));assert.equal(panel.hidden,true);
  panel.hidden=false;assert.deepEqual(manager.visible(),['settlement','quiz']);
  assert.equal(registerBattleOverlay(root,'invalid',panel),false);
  unmountBattleOverlays(root);assert.equal(panel.dataset.battleOverlay,undefined);assert.equal(quiz.dataset.battleOverlay,'previous');
  assert.equal(panel.hidden,false);assert.equal(quiz.hidden,false);
});
test('skill description retains accessible name and exact cost',async()=>{
  const {describeBattleSkill}=await load();const attrs={'aria-label':'直拳 · 2 體力'};
  const button={title:'',getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k]};
  describeBattleSkill(button,'向前攻擊');assert.equal(button.title,'直拳 · 2 體力 · 向前攻擊');assert.equal(attrs['aria-label'],'直拳 · 2 體力');
  describeBattleSkill(button,'');assert.equal(button.title,'直拳 · 2 體力');assert.equal(attrs['aria-description'],undefined);
});

test('feedback deltas ignore initial, identical and unrelated snapshots',async()=>{
  const {battleFeedbackDelta:delta}=await load();
  const before={stamina:2,turn:'1:u',objective:'sealed',bossPhase:1,weapon:'move',skill:'player'};
  assert.deepEqual(delta(null,before),[]);
  assert.deepEqual(delta(before,{...before,revision:9,hp:40}),[]);
  assert.deepEqual(delta(before,{...before,stamina:6}),['charge']);
  assert.deepEqual(delta(before,{...before,stamina:3,autoRegen:true}),['regen']);
  assert.deepEqual(delta(before,{...before,stamina:0,turn:'2:u',objective:'ready',bossPhase:2,weapon:'tiger',skill:'throw'}),['spend','turn','objective','boss','weapon','skill']);
});
test('feedback manager is scoped, skips replay and reduced motion, resets on new battle',async()=>{
  const {BattleFeedbackManager}=await load();
  let count=0,cancelled=0;
  const motion={matches:false,addEventListener(){},removeEventListener(){}};
  const node={animate(){count++;return {cancel(){cancelled++;}};}};
  const root={dataset:{},ownerDocument:{defaultView:{matchMedia:()=>motion}},querySelector:()=>node,querySelectorAll:()=>[]};
  const manager=new BattleFeedbackManager(root);
  const snapshot={stamina:2,hp:100,maxHp:100,turn:'1'};
  assert.deepEqual(manager.sync('room1','state',snapshot),[]);
  assert.equal(count,0);
  assert.deepEqual(manager.sync('room1','state',{...snapshot,stamina:6,hp:25}),['charge']);
  assert.equal(count,1);assert.equal(root.dataset.battleLowHealth,'true');
  manager.sync('room1','state',{...snapshot,stamina:6,hp:25});assert.equal(count,1);
  motion.matches=true;manager.onMotion();assert.equal(cancelled,1);
  manager.sync('room1','state',{...snapshot,stamina:3});assert.equal(count,1);
  assert.equal(root.dataset.battleLowHealth,'false');
  motion.matches=false;
  manager.sync('room2','state',{...snapshot,stamina:1});assert.equal(count,1);
  manager.destroy();assert.equal(root.dataset.battleLowHealth,undefined);
});
test('both modes use committed state and selection feedback, not clock text',()=>{
  const trial=read('public/cultivation/tactical-combat.js'),coop=read('public/cultivation/dungeon-map-view.js');
  assert.match(trial,/syncBattleFeedback\(root,trialFeedbackContext\(\),'state'/);
  assert.match(trial,/syncBattleSelection\(root,trialFeedbackContext\(\)\)/);
  assert.match(coop,/syncBattleFeedback\(this.root,this.feedbackContext\(\),'resource'/);
  assert.match(coop,/syncBattleSelection\(this.root,this.feedbackContext\(\)\)/);
  assert.match(coop,/resetBattleFeedback\(this.root\)/);
  const css=read('public/styles/battle-shell.css');
  assert.match(css,/data-battle-low-health="true"/);assert.match(css,/inset:0;z-index:2;pointer-events:none/);
});

test('live mode capabilities preserve explicit PvP confirmation and real-time co-op',async()=>{
 const {battleModeAdapter:adapter,tacticalBattleMode:mode}=await load();
 assert.equal(mode({mode:'pve'}),'trial');
 assert.equal(mode({mode:'pve',weaponDungeon:{id:'peak-stone'}}),'weapon-dungeon');
 assert.equal(mode({mode:'pvp'}),'pvp');assert.equal(mode({mode:'unknown'}),null);
 assert.equal(adapter('pvp').target,'confirm');assert.equal(adapter('pvp').questions,'paired');
 assert.equal(adapter('pvp').guard,true);assert.equal(adapter('dungeon').center,null);
 assert.equal(adapter('trial').target,'direct');assert.equal(adapter('__proto__'),null);
 const trial=read('public/cultivation/tactical-combat.js');
 assert.match(trial,/if\(adapter\?\.target==='direct'&&/);
 assert.match(trial,/dock.append\(command.querySelector\('\[data-execute\]'\),command.querySelector\('\[data-guard\]'\)\)/);
 assert.doesNotMatch(trial,/actions.addEventListener\('pointerdown'/);
});
