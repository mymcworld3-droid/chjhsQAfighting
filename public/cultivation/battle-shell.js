// Shared battle presentation contract. No combat state or commands belong here.
const STYLE_ID='qa-battle-shell-style';
export const BATTLE_SHELL_REGIONS=Object.freeze([
  'header','title','status','headerActions','stage','resource','actions','objective','boss','overlay'
]);

// Adapters supply existing elements; interactive controls and Canvas retain identity and parent.
// Reapplying after a trial rebuild is safe, and preserves Canvas/event identity.
export function mountBattleShell(root,mode,regions){
  if(!root||!mode||!regions?.header||!regions?.stage)return false;
  const doc=root.ownerDocument;
  if(!doc.getElementById(STYLE_ID)){
    const link=doc.createElement('link');
    link.id=STYLE_ID;link.rel='stylesheet';
    link.href='/styles/battle-shell.css?v=20261130-overlay-v1';
    doc.head.append(link);
  }
  root.classList.add('qa-battle-shell');
  root.dataset.battleShellMode=mode;
  for(const name of BATTLE_SHELL_REGIONS){
    const element=regions[name];
    if(element&&root.contains(element))element.dataset.battleRegion=name;
  }
  mountBattleHeader(root,regions);
  mountBattleOverlays(root,regions.overlays);
  return true;
}
export function unmountBattleShell(root){
  if(!root)return;
  unmountBattleHeader(root);
  unmountBattleOverlays(root);
  root.classList.remove('qa-battle-shell');
  delete root.dataset.battleShellMode;
}

/* BattleHeader: shared presentation only, no mode-specific combat logic. */
const headerParts=new WeakMap();
export function mountBattleHeader(root,{header,title,status,headerActions,objective,boss,context=''}={}){
  if(!header||!title||!status||!headerActions||
    ![header,title,status,headerActions].every(n=>root.contains(n)))return false;
  unmountBattleHeader(root);
  const doc=root.ownerDocument,moves=[];
  const remember=node=>moves.push({node,parent:node.parentNode,next:node.nextSibling});
  const group=doc.createElement('div');group.className='qa-battle-title-group';
  const label=doc.createElement('span');label.className='qa-battle-context';label.hidden=true;
  remember(title);title.parentNode.insertBefore(group,title);group.append(label,title);
  remember(status);header.insertBefore(status,headerActions);
  let stack=null;
  if(objective&&boss&&root.contains(objective)&&root.contains(boss)&&objective.parentNode===boss.parentNode){
    stack=doc.createElement('div');stack.className='qa-battle-objective-stack';
    remember(objective);remember(boss);
    objective.parentNode.insertBefore(stack,objective);stack.append(objective,boss);
  }
  headerParts.set(root,{group,label,stack,moves});
  setBattleHeaderContext(root,context);
  return true;
}
export function setBattleHeaderContext(root,context){
  const label=headerParts.get(root)?.label;if(!label)return;
  const text=String(context||'');if(label.textContent!==text)label.textContent=text;
  label.hidden=!text;
}
export function unmountBattleHeader(root){
  const parts=headerParts.get(root);if(!parts)return;
  for(const {node,parent,next} of parts.moves.slice().reverse()){
    if(parent)parent.insertBefore(node,next?.parentNode===parent?next:null);
  }
  parts.stack?.remove();parts.group.remove();headerParts.delete(root);
}

// Shared presentation registry. Controllers retain visibility, focus, inertness,
// pause policy, keyboard handling and all network calls.
const overlayManagers=new WeakMap();
export const BATTLE_OVERLAY_KINDS=Object.freeze(['objective','boss','notice','warning','inspector','peek','scrim','loadout','skill','dialog','quiz','settlement']);
export class BattleOverlayManager{
  constructor(root){this.root=root;this.nodes=new Map();}
  register(kind,node){
    if(!BATTLE_OVERLAY_KINDS.includes(kind)||!node||!this.root.contains(node))return false;
    if(!this.nodes.has(node))this.nodes.set(node,{previous:node.dataset.battleOverlay});
    node.dataset.battleOverlay=kind;return true;
  }
  visible(){return [...this.nodes.keys()].filter(node=>this.root.contains(node)&&!node.hidden).map(node=>node.dataset.battleOverlay);}
  destroy(){for(const [node,{previous}] of this.nodes){
    if(previous===undefined)delete node.dataset.battleOverlay;else node.dataset.battleOverlay=previous;
  }this.nodes.clear();}
}
export function mountBattleOverlays(root,groups={}){
  unmountBattleOverlays(root);
  const manager=new BattleOverlayManager(root);overlayManagers.set(root,manager);
  for(const [kind,nodes] of Object.entries(groups||{}))for(const node of Array.isArray(nodes)?nodes:[nodes])manager.register(kind,node);
  return manager;
}
export function registerBattleOverlay(root,kind,node){return overlayManagers.get(root)?.register(kind,node)||false;}
export function unmountBattleOverlays(root){overlayManagers.get(root)?.destroy();overlayManagers.delete(root);}
export function describeBattleSkill(button,description){
  if(!button)return;
  const text=String(description||'').trim();
  if(text)button.setAttribute('aria-description',text);else button.removeAttribute('aria-description');
  const base=button.getAttribute('aria-label')||button.title;
  if(base)button.title=text?base+' · '+text:base;
}
