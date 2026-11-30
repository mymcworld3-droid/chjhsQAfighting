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
