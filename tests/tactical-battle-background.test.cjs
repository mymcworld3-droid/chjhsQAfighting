const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
const source=read('cultivation/battle-background.js').replace(/^export /gm,'');
const load=document=>new Function('document',source+'\nreturn {battleBackgroundTheme,backgroundMargins,drawBattleBackground};')(document);
test('known terrain themes, aliases and boss status are presentation-only',()=>{
  const {battleBackgroundTheme:t}=load();
  for(const k of ['bamboo','ruins','stone','snow','water','desert'])assert.deepEqual(t(k,true),{theme:k,boss:true});
  assert.equal(t('frost').theme,'snow');assert.equal(t('marsh').theme,'water');assert.equal(t('__proto__').theme,'ruins');
});
test('background bands never enter grid, overlap, or leave screen',()=>{
  const {backgroundMargins:m}=load();
  for(const [w,h] of [[1280,720],[320,568],[768,1024],[844,390]])for(const board of [
    {x:w*.2,y:h*.2,width:w*.6,height:h*.6},{x:-100,y:-20,width:w*.7,height:h*.8},
    {x:-10,y:-10,width:w+20,height:h+20},{x:w+20,y:0,width:50,height:50}]){
    const bands=m(w,h,board);
    for(const [i,[x,y,a,b]]of bands.entries()){
      assert(x>=0&&y>=0&&x+a<=w&&y+b<=h&&a>0&&b>0);
      assert(x+a<=board.x||x>=board.x+board.width||y+b<=board.y||y>=board.y+board.height);
      for(const [u,v,c,d]of bands.slice(i+1))assert(x+a<=u||u+c<=x||y+b<=v||v+d<=y);
    }
  }
  assert.deepEqual(m(320,568,{x:0,y:0,width:320,height:568}),[]);
});
test('raster cache is bounded and does not regenerate per frame or zoom',()=>{
  let created=0;const gradient={addColorStop(){}};
  const ctx=new Proxy({}, {get:(o,k)=>k.startsWith('create')?()=>gradient:()=>{},set:()=>true});
  const {drawBattleBackground:draw}=load({createElement:()=>{created++;return {getContext:()=>ctx};}});
  const calls=[],target={drawImage:(...args)=>calls.push(args)};
  const board={x:100,y:100,width:200,height:200};
  for(let i=0;i<30;i++)assert(draw(target,600,400,{...board,x:100+i},'bamboo').painted);
  assert.equal(created,1);assert.equal(calls.length,120);
  for(const k of ['stone','ruins','snow','water','desert'])draw(target,600,400,board,k);
  draw(target,600,400,board,'bamboo');assert.equal(created,7);
  assert.equal(load().drawBattleBackground(target,600,400,board,'stone').painted,false);
});
test('both painters call the same off-grid component, without modifying geometry',()=>{
  for(const name of ['tactical-renderer.js','dungeon-map-painter.js']){
    const s=read('cultivation/'+name);assert.match(s,/import \{drawBattleBackground\} from '\.\/battle-background\.js/);assert.match(s,/drawBattleBackground\(/);
  }
});
