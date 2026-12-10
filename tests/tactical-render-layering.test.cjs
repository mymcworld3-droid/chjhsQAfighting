'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('attack range outlines, selected target frames and danger hints paint below all actor sprites and HP bars',()=>{
  const source=fs.readFileSync(path.resolve(__dirname,'../public/cultivation/tactical-renderer.js'),'utf8');
  const draw=source.slice(source.indexOf('  draw(){'));
  const actorStart=draw.indexOf('    const positions=actors.filter(A.visibleActor).sort((a,b)=>a.y-b.y);');
  const actorDraw=draw.indexOf('    for(const a of positions){');
  const actorEnd=draw.indexOf('    for(const a of positions){',actorDraw+10);
  assert.ok(actorStart>0&&actorDraw>actorStart&&actorEnd>actorDraw);
  const overlays=[
    'for(const p of plan?.cells||[])fill(p,',
    'for(const p of plan?.aims||[])fill(p,',
    'for(const p of preview.path.slice(1))fill(p,',
    'for(const p of preview.landings)fill(p,',
    'for(const p of preview.cells)fill(p,',
    'Threats.drawGround(c,this.threatPlan,',
    'Threats.drawContours(c,this.threatPlan,viewport);',
    'Threats.drawGuidance(c,this.threatPlan,viewport,reduced);',
    'Targets.drawFocus(c,this.hoverPlan||this.targetPlan,',
    "if(this.selection&&!animating)fill(this.selection,'#fff0','#fff1ba');"
  ];
  for(const item of overlays){
    const i=draw.indexOf(item);
    assert.ok(i>0&&i<actorStart,
      'tactical overlay must paint before player and monster sprites: '+item);
    assert.equal(draw.indexOf(item,actorStart),-1,
      'never repaint tactical frames on top of sprites: '+item);
  }
  const underEffect=draw.indexOf("if(scene)this.drawEffect(scene,progress,false);");
  assert.ok(underEffect>0&&underEffect<actorStart,
    'under-sprite effect pass is retained');
  assert.ok(draw.indexOf("const drawn=customDrawn|| (a.bot?this.sprite('monsters',",actorDraw)>actorDraw&&draw.indexOf("const customDrawn=ancestralArt",actorDraw)>actorDraw&&draw.indexOf("const customDrawn=ancestralArt",actorDraw)<actorEnd,
    'hero and beast atlas sprites still paint after all range frames');
  assert.ok(draw.indexOf("c.strokeText(hpText",actorDraw)>actorDraw,
    'HP labels still paint after all range frames');
  assert.ok(draw.indexOf('Impact.drawHitEffects(c,scene,progress,viewport,A);',actorEnd)>actorEnd,
    'existing committed impact effects stay on top of sprites');
});

test('aims are cyan dashed outlines above the orange attack preview, not another damage area',()=>{
 const root=path.resolve(__dirname,'../public');
 const read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const tactical=read('cultivation/tactical-renderer.js');
 const dungeon=read('cultivation/dungeon-map-painter.js');
 const block=tactical.slice(tactical.indexOf('const plan=this.displaySkillPreview||this.skillPreview;'),tactical.indexOf("if(myTurn&&this.mode==='sword-move'&&this.selection"));
 assert.match(block,/if\(!preview\)for\(const p of plan\?\.cells\|\|\[\]\)fill\(p,'#f0983829','#ffac5c66'\)/);
 assert.match(block,/for\(const p of preview.cells\)fill\(p,'#f18b366b','#ffc078'\)/);
 assert.match(block,/setLineDash\([^\n]+\);\s*for\(const p of plan\?\.aims\|\|\[\]\)fill\(p,'#fff0','#77edff'\);\s*c.restore\(\)/);
 assert.ok(block.indexOf('for(const p of preview.cells)')<block.indexOf('for(const p of plan?.aims||[])'));
 assert.match(dungeon,/if\(!selectedPreview\)paint\(skillPreview.cells,'#f0983829','#ffac5c66'\)/);
 assert.match(dungeon,/paint\(selectedPreview\?\.cells,'#f18b366b','#ffc078'\)/);
 assert.match(dungeon,/paint\(skillPreview.aims,'rgba\(0,0,0,0\)','#77edff',true\)/);
 assert.match(read('styles/tactical-combat.css'),/\.tc-range-aim\{border:2px dashed #77edff\}/);
 assert.match(read('cultivation/tactical-combat.js'),/data-attack-range-key/);
});
