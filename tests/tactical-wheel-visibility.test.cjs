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
test('both modes mount one shared ActionWheel with all seven guides',()=>{
  const source=read('cultivation/tactical-wheel-rails.js');
  const create=new Function(source.replace(/^export /gm,'')+';return createActionWheel;')();
  const children=[],ring={ownerDocument:{createElement:()=>({})},append:node=>children.push(node)};
  const wheel=create(ring);assert.equal(children[0],wheel);assert.equal(wheel.className,'tc-rightwheel-v3');
  const svg=wheel.innerHTML.slice(0,wheel.innerHTML.indexOf('</svg>'));
  assert.equal((svg.match(/<path /g)||[]).length,7);
  for(const radius of [95,79,70,54])assert(svg.includes('A '+radius+' '+radius));
  assert.equal((wheel.innerHTML.match(/data-rail=/g)||[]).length,2);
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
