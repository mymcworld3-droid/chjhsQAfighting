// Shared battle presentation contract. No combat state or commands belong here.
const STYLE_ID='qa-battle-shell-style';
export const BATTLE_SHELL_REGIONS=Object.freeze([
  'header','title','status','headerActions','stage','resource','actions','objective','overlay'
]);

// Each adapter supplies existing elements; never reparent or duplicate controls.
// Reapplying after a trial rebuild is safe, and preserves Canvas/event identity.
export function mountBattleShell(root,mode,regions){
  if(!root||!mode||!regions?.header||!regions?.stage)return false;
  const doc=root.ownerDocument;
  if(!doc.getElementById(STYLE_ID)){
    const link=doc.createElement('link');
    link.id=STYLE_ID;link.rel='stylesheet';
    link.href='/styles/battle-shell.css?v=20261130-shell-v1';
    doc.head.append(link);
  }
  root.classList.add('qa-battle-shell');
  root.dataset.battleShellMode=mode;
  for(const name of BATTLE_SHELL_REGIONS){
    const element=regions[name];
    if(element&&root.contains(element))element.dataset.battleRegion=name;
  }
  return true;
}
export function unmountBattleShell(root){
  if(!root)return;
  root.classList.remove('qa-battle-shell');
  delete root.dataset.battleShellMode;
}
