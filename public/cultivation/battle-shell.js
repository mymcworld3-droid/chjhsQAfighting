// Shared battle presentation contract. No combat state or commands belong here.
const STYLE_ID='qa-battle-shell-style';
export const BATTLE_SHELL_REGIONS=Object.freeze([
  'header','title','status','headerActions','stage','resource','actions','objective','boss','overlay'
]);

// Presentation capabilities only. Unknown modes must supply a deliberate
// adapter instead of inheriting a fictitious turn or question policy.
export const BATTLE_MODE_ADAPTERS=Object.freeze({
  trial:Object.freeze({timing:'turn',questions:'per-turn',target:'direct',center:'end-turn',guard:false}),
  sparring:Object.freeze({timing:'turn',questions:'paired',target:'direct',center:'end-turn',guard:false}),
  'weapon-dungeon':Object.freeze({timing:'turn',questions:'per-turn',target:'direct',center:'end-turn',guard:false}),
  pvp:Object.freeze({timing:'turn',questions:'paired',target:'confirm',center:'end-turn',guard:true}),
  dungeon:Object.freeze({timing:'real-time',questions:'mode-owned',target:'direct',center:null,guard:false}),
  'demon-domain':Object.freeze({timing:'real-time',questions:'none',target:'direct',center:null,guard:false})
});
export function battleModeAdapter(mode){return Object.hasOwn(BATTLE_MODE_ADAPTERS,mode)?BATTLE_MODE_ADAPTERS[mode]:null;}
export function tacticalBattleMode(state){return state?.sparringPreview?'sparring':state?.demonDomain?'demon-domain':state?.mode==='pvp'?'pvp':state?.mode==='pve'?(state.weaponDungeon?'weapon-dungeon':'trial'):null;}

// Adapters supply existing elements; interactive controls and Canvas retain identity and parent.
// Reapplying after a trial rebuild is safe, and preserves Canvas/event identity.
export function mountBattleShell(root,mode,regions){
  const adapter=battleModeAdapter(mode);
  if(!root||!adapter||!regions?.header||!regions?.stage)return false;
  const doc=root.ownerDocument;
  if(!doc.getElementById(STYLE_ID)){
    const link=doc.createElement('link');
    link.id=STYLE_ID;link.rel='stylesheet';
    link.href='/styles/battle-shell.css?v=20261201-sparring-hud';
    doc.head.append(link);
  }
  root.classList.add('qa-battle-shell');
  root.dataset.battleShellMode=mode;
  root.dataset.battleTiming=adapter.timing;root.dataset.battleTarget=adapter.target;
  for(const name of BATTLE_SHELL_REGIONS){
    const element=regions[name];
    if(element&&root.contains(element))element.dataset.battleRegion=name;
  }
  mountBattleHeader(root,regions);
  mountBattleOverlays(root,regions.overlays);
  mountBattleFeedback(root);
  return true;
}
export function unmountBattleShell(root){
  if(!root)return;
  unmountBattleHeader(root);
  unmountBattleOverlays(root);
  unmountBattleFeedback(root);
  root.classList.remove('qa-battle-shell');
  delete root.dataset.battleShellMode;delete root.dataset.battleTiming;delete root.dataset.battleTarget;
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

/* Stage 7: presentation deltas only. A first snapshot, replay, room/stage
 * transition or reconnect baseline never produces a synthetic reward. */
const feedbackManagers=new WeakMap();
export function battleFeedbackDelta(previous,next){
  if(!previous)return [];
  const events=[];
  if(Number.isFinite(previous.stamina)&&Number.isFinite(next.stamina)&&previous.stamina!==next.stamina)
    events.push(next.stamina>previous.stamina?(next.autoRegen?'regen':'charge'):'spend');
  for(const [key,event] of [['turn','turn'],['objective','objective'],['bossPhase','boss'],['weapon','weapon'],['skill','skill']]){
    if(previous[key]!=null&&next[key]!=null&&previous[key]!==next[key]&&next[key]!=='')events.push(event);
  }
  return events;
}
export class BattleFeedbackManager{
  constructor(root){
    this.root=root;this.context=null;this.snapshots=new Map();this.animations=new Map();
    this.motion=root.ownerDocument?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.onMotion=()=>{if(this.motion?.matches)this.cancel();};
    this.motion?.addEventListener?.('change',this.onMotion);
  }
  cancel(){for(const animation of this.animations.values())animation.cancel();this.animations.clear();}
  reset(){this.cancel();this.context=null;this.snapshots.clear();delete this.root.dataset.battleLowHealth;}
  destroy(){this.reset();this.motion?.removeEventListener?.('change',this.onMotion);}
  pulse(node,kind){
    if(!node||node.hidden||node.disabled||this.root.hidden||this.motion?.matches||
      this.root.ownerDocument?.hidden||typeof node.animate!=='function')return;
    // Opacity and modest brightness only; no movement, hitbox or layout changes.
    const frames=kind==='spend'?[{opacity:1},{opacity:.73},{opacity:1}]:
      kind==='regen'?[{opacity:.88},{opacity:1}]:
      [{filter:'brightness(1)',opacity:.9},{filter:'brightness(1.24)',opacity:1},{filter:'brightness(1)',opacity:1}];
    this.animations.get(node)?.cancel();
    const animation=node.animate(frames,{duration:kind==='regen'?160:kind==='boss'?420:260,easing:'ease-out'});
    this.animations.set(node,animation);
    const clear=()=>{if(this.animations.get(node)===animation)this.animations.delete(node);};
    animation.onfinish=clear;animation.oncancel=clear;
  }
  sync(context,channel,next){
    if(!context||this.root.hidden)return [];
    if(this.context!==context){this.reset();this.context=context;}
    const previous=this.snapshots.get(channel),events=battleFeedbackDelta(previous,next);
    this.snapshots.set(channel,{...next});
    if(Number.isFinite(next.hp)&&Number.isFinite(next.maxHp)&&next.maxHp>0)
      this.root.dataset.battleLowHealth=String(next.hp>0&&next.hp/next.maxHp<=.25);
    const find=selector=>this.root.querySelector?.(selector);
    for(const event of events){
      if(event==='charge'||event==='regen'||event==='spend'){
        this.pulse(find('.qa-resource-value'),event);
        const before=Math.floor(previous.stamina),after=Math.floor(next.stamina);
        const low=Math.min(before,after),high=Math.max(before,after);
        for(const n of this.root.querySelectorAll?.('[data-energy-segment]')||[]){
          const i=Number(n.dataset.energySegment);
          if(i>=low&&i<high)this.pulse(n,event);
        }
      }else if(event==='weapon'||event==='skill'){
        const kind=event==='weapon'?'outer':'inner';
        this.pulse(find('.qa-action-stations [data-station-kind="'+kind+'"][aria-pressed="true"] .tc-rw-sector-label'),event);
      }else{
        const region=event==='turn'?'status':event==='objective'?'objective':'boss';
        this.pulse(find('[data-battle-region="'+region+'"]'),event);
      }
    }
    return events;
  }
}
export function mountBattleFeedback(root){
  unmountBattleFeedback(root);const manager=new BattleFeedbackManager(root);feedbackManagers.set(root,manager);return manager;
}
export function resetBattleFeedback(root){feedbackManagers.get(root)?.reset();}
export function unmountBattleFeedback(root){feedbackManagers.get(root)?.destroy();feedbackManagers.delete(root);}
export function syncBattleFeedback(root,context,channel,next){return feedbackManagers.get(root)?.sync(context,channel,next)||[];}
export function syncBattleSelection(root,context){
  const selected=kind=>{
    const node=root.querySelector?.('.qa-action-stations [data-station-kind="'+kind+'"][aria-pressed="true"]');
    if(!node)return '';
    return [node.dataset.weaponChoice??node.dataset.wheelChoice??node.dataset.wheelAction??node.dataset.skillId??'',kind==='outer'?node.querySelector('strong')?.textContent||'':''].join('|');
  };
  return syncBattleFeedback(root,context,'selection',{weapon:selected('outer'),skill:selected('inner')});
}
