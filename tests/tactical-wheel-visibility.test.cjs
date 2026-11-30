'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
// Resolve declarations on the named component roots, including shared selectors.
function declarations(css,selector){
  const result={};
  for(const [,selectors,body]of css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    if(!selectors.split(',').some(value=>value.trim()===selector))continue;
    for(const field of body.split(';')){
      const colon=field.indexOf(':');
      if(colon>=0)result[field.slice(0,colon).trim()]=field.slice(colon+1).trim();
    }
  }
  return result;
}
for(const [name,file,prefix]of [
  ['trial','styles/tactical-quarter-weapons.css','#tactical-combat.tc-quarter-layout.tc-modern-weapon-wheel'],
  ['dungeon','styles/dungeon-trial-wheel.css','#dungeon-map-view.tc-quarter-layout .dm-modern-weapon-wheel']
]){
  test(name+': opaque hit sectors cannot cover tracks or either sliding thumb',()=>{
    const css=read(file),style=part=>declarations(css,prefix+' '+part);
    const z=part=>Number(style(part)['z-index']);
    assert.equal(style('.tc-rw-guides').display,'block','rail SVG must be visible');
    for(const part of ['.tc-rw-outer','.tc-rw-inner'])
      assert(z(part)<z('.tc-rw-guides'),'tracks must be above the entire button stacking context');
    assert(z('.tc-rw-guides')<z('.tc-rw-slider'),'thumbs must be above tracks');
    assert(z('.tc-rw-slider')<z('.tc-rw-label-layer'),'text and paintings remain readable above thumbs');
    assert.equal(style('.tc-rw-slider')['pointer-events'],'none','thumbs must not intercept tap/drag events');
    assert.equal(style('.tc-rw-slider[hidden]').display,'none!important','absent choices still hide their thumb');
  });
}
test('both modes mount independent ActionWheel stations with static arcs',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const create=new Function(source.replace(/^export /gm,'')+';return createActionWheel;')();
  const children=[],ring={dataset:{},ownerDocument:{createElement:()=>({})},append:node=>children.push(node)};
  const wheel=create(ring);assert.equal(children[0],wheel);assert.equal(wheel.className,'tc-rightwheel-v3 qa-action-stations');
  const svg=wheel.innerHTML.slice(0,wheel.innerHTML.indexOf('</svg>'));
  assert.equal((svg.match(/<path /g)||[]).length,3);
  for(const radius of [99,84,57])assert(svg.includes('A '+radius+' '+radius));
  assert.equal((wheel.innerHTML.match(/data-rail=/g)||[]).length,0);assert.equal(ring.dataset.interaction,'direct-stations');
  assert.doesNotMatch(wheel.innerHTML,/data-end|結束回合/);
  for(const name of ['tactical-combat.js','dungeon-trial-wheel.js']){
    const src=read('cultivation/'+name);assert.match(src,/createActionWheel\(/);
    assert.doesNotMatch(src,/innerHTML='<svg class="tc-rw-guides"/);
  }
  const css=read('styles/battle-shell.css');
  assert.match(css,/battle-action-jade\.svg/);assert.match(css,/\.tc-wheel-skill-art/);
  assert.match(css,/\.tc-sector-end:disabled/);assert.match(css,/prefers-reduced-motion:reduce/);
});

test('actual cloned label overlays never acquire sector classes or their opaque backgrounds',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const layers=[];
  const element=()=>({className:'',dataset:{},style:{},children:[],innerHTML:'skill + picture',
    setAttribute(){},append(child){this.children.push(child);},
    get childElementCount(){return this.children.length;},
    classList:{toggle(){}}});
  const document={createElement:element};
  const sync=new Function('document',source.replace(/^export /gm,'')+';return syncRailLabels;')(document);
  const label=element();label.cloneNode=element;
  const button={disabled:false,querySelector:()=>label,getAttribute:()=> 'true',classList:{contains:()=>false}};
  const wheel={querySelector:()=>null,querySelectorAll:()=>[button],append:layer=>layers.push(layer)};
  for(const kind of ['inner','outer'])sync(wheel,kind);
  assert.equal(layers.length,2);
  for(const [i,kind]of ['inner','outer'].entries()){
    const classes=layers[i].className.split(/\s+/);
    assert(classes.includes('tc-rw-label-layer--'+kind));
    assert(!classes.some(name=>name.startsWith('tc-rw-sector')),
      'a full-dial label overlay must not match the opaque button or inner-sector rules');
    assert.equal(layers[i].children.length,1,'skill picture/text still cloned');
  }
  for(const css of ['styles/tactical-quarter-weapons.css','styles/dungeon-trial-wheel.css'])
    assert.doesNotMatch(read(css),/\.tc-rw-label-layer\.tc-rw-sector--/);
});

test('stations are bottom to top, independent and fit inside the quarter',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const {actionStationPosition,actionStationGlyph}=new Function(source.replace(/^export /gm,'')+';return {actionStationPosition,actionStationGlyph};')();
  for(const kind of ['outer','inner'])for(const count of [1,2,3]){
    const points=Array.from({length:count},(_,i)=>actionStationPosition(i,count,kind));
    const half=kind==='outer'?11.5:9.5;
    for(const p of points)assert(p.x-half>=0&&p.y-half>=0&&p.x+half<=100&&p.y+half<=100);
    for(let i=1;i<points.length;i++){assert(points[i].y<points[i-1].y);assert(Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y)>2*half);}
  }
  assert.equal(actionStationGlyph({value:'move',name:'移動'}),'↗');
  assert.equal(actionStationGlyph({value:'weapon:0',name:'伏虎圖騰'}),'虎');
  const css=read('styles/battle-shell.css');assert.match(css,/\.qa-numeric-cost/);assert.match(css,/clip-path:none!important/);
});

test('skill station and badge clear the central end-turn circle',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const {actionStationPosition}=new Function(source.replace(/^export /gm,'')+';return {actionStationPosition};')();
  for(const count of [1,2,3])for(let i=0;i<count;i++){
    const {x,y}=actionStationPosition(i,count,'inner');
    const dx=Math.max(0,Math.abs(82.5-x)-9.5),dy=Math.max(0,Math.abs(82.5-y)-9.5);
    assert(Math.hypot(dx,dy)>16,'skill square and center circle do not intersect');
    const badgeOffset=9.5+19*.12-19*.46/2;
    assert(Math.hypot(82.5-x-badgeOffset,82.5-y-badgeOffset)>16+19*.46/2,'cost badge is not covered by end turn');
  }
});

test('weapon stations use canonical artwork without a frame; only selected name visible',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const {renderWeaponStationLabel}=new Function(source.replace(/^export /gm,'')+';return {renderWeaponStationLabel};')();
  const doc={createElement:tag=>({tag,hidden:false,setAttribute(){},addEventListener(event,fn){this[event]=fn;}})};
  const label={ownerDocument:doc,children:[],append(...nodes){this.children.push(...nodes);}};
  const button={dataset:{}};
  renderWeaponStationLabel(button,label,{value:'weapon:0',name:'伏虎圖騰'},'body-tiger',id=>'/assets/weapons/'+id+'-hd.webp');
  assert.equal(button.dataset.weaponArtStation,'body-tiger');
  assert.equal(label.children[0].src,'/assets/weapons/body-tiger-hd.webp');
  assert.equal(label.children[1].hidden,true);
  assert.equal(label.children[2].textContent,'伏虎圖騰');
  label.children[0].error();assert.equal(label.children[0].hidden,true);assert.equal(label.children[1].hidden,false);
  for(const name of ['tactical-combat.js','dungeon-trial-wheel.js'])assert.match(read('cultivation/'+name),/renderWeaponStationLabel\(/);
  const css=read('styles/battle-shell.css');
  assert.match(css,/\[data-weapon-art-station\]\[data-station-kind="outer"\]\{\s*border:0!important;border-radius:0!important;background:transparent!important/);
  assert.match(css,/\[data-weapon-art-station\] strong\{display:none!important/);
  assert.match(css,/\[data-weapon-art-station\]\[aria-pressed="true"\] strong\{\s*display:block!important/);
});
