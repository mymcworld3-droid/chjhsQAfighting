'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../public/cultivation/tactical-rules.js'),Manuals=require('../public/cultivation/manual-rules.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/cultivation/skill-simulator.js'),'utf8');
const artSource=fs.readFileSync(require('node:path').join(__dirname,'../public/cultivation/manual-art.js'),'utf8');
const {skillArt,bookArt}=new Function(artSource.replace(/^export const /gm,'const ')+String.fromCharCode(10)+'return {skillArt,bookArt};')();
function boot(search=''){
  class Element{
    constructor(){this.listeners={};this.dataset={};this.value='';this.children=[];this.hidden=false;this.disabled=false;this.checked=false;this.textContent='';this.style={};this.classList={toggle(){}};}
    addEventListener(name,fn){this.listeners[name]=fn;}
    setAttribute(name,value){this[name]=value;}
    replaceChildren(...children){this.children=children;this.value=children[0]?.value||'';}
    fire(name='click'){return this.listeners[name]?.({target:this});}
  }
  const ids=['battle','school','skill','reset','reset-view','next-turn','cast-self','free-cast',
    'message','actor-status','battle-status','tool-hint','glyph','skill-name','skill-stats','skill-description','skill-count','weapon-name','demo','bow-direction','bow-left','bow-right'];
  const els=Object.fromEntries(ids.map(id=>[id,new Element()]));
  els.school.value='sword';els['free-cast'].checked=true;
  const tools=['cast','hero','monster','block'].map(tool=>{const b=new Element();b.dataset.tool=tool;return b;});
  let render;
  class TacticalRenderer{
    constructor(canvas,onTile,onActivity){this.select=onTile;this.onActivity=onActivity;this.isAnimating=false;render=this;}
    update(state,uid,mode){this.state=state;this.uid=uid;this.mode=mode;}
    resetView(){this.didReset=true;}
  }
  const document={
    querySelector:selector=>els[selector.slice(1)],
    querySelectorAll:selector=>selector==='[data-tool]'?tools:[],
    getElementById:id=>els[id],createElement:()=>new Element()
  };
  const context={document,TacticalRenderer,structuredClone,console,skillArt,bookArt,URLSearchParams,location:{search}};
  context.globalThis=context;context.QATactical=R;context.QAManuals=Manuals;
  context.QALaunchWeaponSkins=require('../public/cultivation/launch-weapon-skins.js');
  context.QAWeaponObjects=require('../public/cultivation/weapon-special-objects.js');
  context.QAWeaveRules=require('../public/cultivation/weave-weapon-rules.js');
  context.QABowCatalog=require('../public/cultivation/bow-weapon-catalog.js');
  context.QABowRules=require('../public/cultivation/bow-weapon-rules.js');
  vm.runInNewContext(source.replace(/^import .*;$/gm,''),context);
  return {els,tools,get renderer(){return render;}};
}
test('festival skin previews open the corresponding weapon in the simulator',()=>{
  for(const [slot,name] of [['sword','流風靈劍'],['totem','玄嶽圖騰'],['bow','牽星靈弓']]){
    const app=boot('?skin='+slot),{els}=app;
    const skins=require('../public/cultivation/launch-weapon-skins.js');
    const skin=skins.SKINS[slot],bookId=skins.SKIN_WEAPONS[skin].id;
    assert.equal(els['weapon-name'].textContent,skins.SKIN_NAMES[skin]+' · '+name);
    assert.equal(els.school.value,'skin:'+slot);
    assert.equal(app.renderer.practiceSkin,slot);
    assert.equal(els.skill.children.length,3);
    for(const option of els.skill.children){
      const skill=Manuals.BY_SKILL[option.value]||require('../public/cultivation/bow-weapon-catalog.js').BY_SKILL[option.value];
      assert.equal(skill.manualId,bookId);
      els.skill.value=option.value;els.skill.fire('change');els.demo.fire();
      assert.match(els.message.textContent,/已演示/);
    }
    els.school.value=slot==='totem'?'body':slot;els.school.fire('change');
    assert.equal(app.renderer.practiceSkin,null);
    assert.ok(els.skill.children.length>3);
    assert.ok(els.skill.children.some(option=>option.textContent.includes(name)));
    assert.equal(els['weapon-name'].textContent.includes('青雲・'),false);
  }
});
test('simulator offers all weapon-specific techniques, casts against the real rules and places pieces',()=>{
  const app=boot(),{els,tools}=app;
  assert.equal(els.skill.children.length,Manuals.RELEASE_NEW_WEAPONS?18:9);
  assert.equal(app.renderer.mode,'manual:wind-slash');
  const before=app.renderer.state.actors.find(actor=>actor.uid==='practice-beast-1').hp;
  app.renderer.select({x:4,y:4});
  assert(app.renderer.state.actors.find(actor=>actor.uid==='practice-beast-1').hp<before);
  tools.find(button=>button.dataset.tool==='monster').fire();
  app.renderer.select({x:9,y:7});
  assert(R.at(app.renderer.state,{x:9,y:7})?.bot);
  app.renderer.select({x:9,y:7});
  assert.equal(R.at(app.renderer.state,{x:9,y:7}),undefined);
  tools.find(button=>button.dataset.tool==='block').fire();
  app.renderer.select({x:9,y:7});
  assert(R.blocked(app.renderer.state,{x:9,y:7}));
  tools.find(button=>button.dataset.tool==='hero').fire();
  app.renderer.select({x:2,y:4});
  assert.equal(app.renderer.state.actors[0].x,2);
  els.school.value='body';els.school.fire('change');
  assert.equal(els.skill.children.length,Manuals.RELEASE_NEW_WEAPONS?18:9);
  assert.equal(app.renderer.mode,'manual:rock-fist');
  els.skill.value='dragon-roar';els.skill.fire('change');
  assert.equal(els['cast-self'].hidden,false);
  els['cast-self'].fire();
  assert.equal(R.focusTurns(app.renderer.state.actors[0]),2);
  els.reset.fire();
  assert.equal(app.renderer.state.actors[0].x,3);
  assert.equal(R.focusTurns(app.renderer.state.actors[0]),0);
});
test('summoned sword can be moved through a second cast in free mode',()=>{
  const app=boot(),{els}=app;
  els.skill.value='flight-summon';els.skill.fire('change');
  app.renderer.select({x:4,y:4});
  assert.equal(app.renderer.state.actors[0].flyingSword.x,4);
  app.renderer.select({x:7,y:4});
  assert.equal(app.renderer.state.actors[0].flyingSword.x,4,'out-of-range recast preserves the sword');
  assert.match(els.message.textContent,/距離玩家兩格內/);
  app.renderer.select({x:5,y:4});
  assert.equal(app.renderer.state.actors[0].flyingSword.x,5);
});

for(const book of Manuals.BOOKS.filter(b=>b.school!=='bow'))for(const skill of book.skills)test('simulator demo: '+skill.id,()=>{
  const app=boot(),{els}=app;
  els.school.value=book.school;els.school.fire('change');
  assert.ok(els.skill.children.some(o=>o.value===skill.id&&o.textContent.includes(book.name)));
  els.skill.value=skill.id;els.skill.fire('change');
  assert.equal(els['weapon-name'].textContent,book.name);
  els.demo.fire();
  assert.match(els.message.textContent,/已演示/);
  assert.ok(app.renderer.state.events.some(e=>e.type==='cast'&&e.actor==='practice-player'),skill.id);
});

for(const book of require('../public/cultivation/bow-weapon-catalog.js').BOOKS)for(const skill of book.skills)test('bow practice demo: '+skill.id,()=>{
  const app=boot(),{els}=app;
  els.school.value='bow';els.school.fire('change');
  assert.equal(els.skill.children.length,18);
  els.skill.value=skill.id;els.skill.fire('change');
  assert.equal(els['weapon-name'].textContent,book.name);
  assert.equal(els.glyph.style.backgroundImage,'url(".'+skillArt(skill)+'")');
  assert.equal(bookArt(book.id),'/assets/weapons/'+book.id+'-hd.webp');
  els.demo.fire();
  assert.match(els.message.textContent,/已演示/);
  const cast=app.renderer.state.events.find(e=>e.type==='cast'&&e.skill===skill.id);
  assert.ok(cast,skill.id);
  const W=require('../public/cultivation/weapon-effects.js');
  assert.ok(W.normalize(cast.animation.weaponTimeline),skill.id);
  assert.equal(Manuals.BY_SKILL[skill.id],Manuals.RELEASE_BOW_WEAPONS?skill:undefined);
});
test('star bow core uses common gravity placement and hides obsolete side controls',()=>{
  const app=boot(),{els}=app;els.school.value='bow';els.school.fire('change');
  els.skill.value='bow-star-side';els.skill.fire('change');
  assert.equal(els['bow-direction'].hidden,true);
  els.demo.fire();
  const cast=app.renderer.state.events.find(e=>e.type==='cast'&&e.skill==='bow-star-side');
  assert.ok(cast);assert.equal(cast.animation.weaponTimeline.segments[0].gravity,'birth');
  assert.ok(app.renderer.state.weaponObjects.objects.some(o=>o.type==='core'));
});
