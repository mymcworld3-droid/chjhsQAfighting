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
  assert.match(trial,/mountBattleShell\(root,'trial'/);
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
