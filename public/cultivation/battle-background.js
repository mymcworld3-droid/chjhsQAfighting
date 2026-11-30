/* Shared static landscape material for the non-playable screen margins.
 * No DOM layers, input handlers, camera writes, timers or gameplay authority.
 * A bounded low-resolution raster is reused between frames. */
const palettes=Object.freeze({
  stone:['#28332f','#37423d','#202b29','#67736c'],
  bamboo:['#26352d','#354b3d','#1d3028','#758f76'],
  desert:['#39332c','#514538','#2d2b26','#9a8469'],
  snow:['#2b383d','#40515a','#243138','#879ca6'],
  water:['#25373a','#355056','#203034','#769b99'],
  ruins:['#302f29','#484437','#252a26','#8a8067']
});
const aliases=Object.freeze({frost:'snow',marsh:'water'});
export function battleBackgroundTheme(theme,boss=false){
  const key=aliases[theme]||theme;
  return {theme:Object.hasOwn(palettes,key)?key:'ruins',boss:boss===true};
}
// Four disjoint rectangles strictly outside the real grid bounding rectangle.
// Round outwards by a CSS pixel so no backdrop blends into rounded tile edges.
export function backgroundMargins(width,height,board){
  if(![width,height,board?.x,board?.y,board?.width,board?.height].every(Number.isFinite)||width<=0||height<=0||board.width<=0||board.height<=0)return [];
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  const x0=clamp(Math.floor(board.x)-1,width),y0=clamp(Math.floor(board.y)-1,height);
  const x1=clamp(Math.ceil(board.x+board.width)+1,width),y1=clamp(Math.ceil(board.y+board.height)+1,height);
  return [[0,0,width,y0],[0,y1,width,height-y1],[0,y0,x0,y1-y0],[x1,y0,width-x1,y1-y0]].filter(r=>r[2]>0&&r[3]>0);
}
const cache=new Map();
const LIMIT=4;
function makeCanvas(w,h){
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function polygon(c,points,fill){
  c.fillStyle=fill;c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();c.fill();
}
function landscape(c,w,h,plan){
  const [base,far,near,mist]=palettes[plan.theme];
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,base);sky.addColorStop(.52,far);sky.addColorStop(1,near);
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  c.save();c.scale(w/1000,h/600);
  // Layered ink-wash silhouettes: no grid lines, platforms or enemy-like figures.
  c.globalAlpha=.54;
  polygon(c,[[0,300],[0,184],[72,149],[142,70],[202,141],[250,95],[327,194],[419,131],[490,224],[598,103],[658,157],[733,78],[820,185],[906,123],[1000,205],[1000,600],[0,600]],near);
  c.globalAlpha=.52;
  polygon(c,[[0,340],[0,266],[84,204],[148,292],[225,185],[291,258],[372,235],[442,351],[562,301],[642,196],[726,256],[792,177],[878,286],[1000,238],[1000,600],[0,600]],base);
  c.globalAlpha=.72;
  polygon(c,[[0,600],[0,420],[95,329],[155,411],[236,318],[305,444],[432,414],[521,460],[641,370],[722,433],[815,320],[903,395],[1000,328],[1000,600]],near);
  // Biome-specific material strokes, placed in the two outer wings.
  c.globalAlpha=.20;c.strokeStyle=mist;c.lineWidth=1.8;c.lineCap='round';
  for(const side of [0,1]){
    c.save();if(side){c.translate(1000,0);c.scale(-1,1);}
    if(plan.theme==='bamboo'){
      for(let i=0;i<7;i++){const x=14+i*35,y=160+(i%3)*45;c.beginPath();c.moveTo(x,570);c.quadraticCurveTo(x-18,365,x+12,y);c.stroke();for(let k=0;k<4;k++){const yy=y+50+k*58;c.beginPath();c.moveTo(x,yy);c.lineTo(x+(k%2?24:-22),yy-18);c.stroke();}}
    }else if(plan.theme==='water'||plan.theme==='desert'){
      for(let i=0;i<13;i++){const y=300+i*21;c.beginPath();c.moveTo(-25,y);c.bezierCurveTo(55,y-21,160,y+13,240,y-8);c.stroke();}
    }else{
      for(let i=0;i<8;i++){const x=15+i*28,y=348+(i%3)*38;c.beginPath();c.moveTo(x-12,600);c.lineTo(x+18,y+55);c.lineTo(x+5,y);c.stroke();}
    }
    c.restore();
  }
  // Static feathered mist: soft gradients rather than animated particles.
  c.globalAlpha=1;
  for(const [x,y,rx,ry] of [[100,270,260,36],[920,210,280,48],[225,470,380,55],[800,425,320,44]]){
    c.save();c.translate(x,y);c.scale(rx,ry);
    const fog=c.createRadialGradient(0,0,0,0,0,1);
    fog.addColorStop(0,mist+'38');fog.addColorStop(1,mist+'00');
    c.fillStyle=fog;c.fillRect(-1,-1,2,2);c.restore();
  }
  if(plan.boss){
    // Subdued warm ritual glow restricted to the same off-board layer.
    for(const x of [0,1000]){
      c.save();c.translate(x,310);c.scale(370,280);
      const aura=c.createRadialGradient(0,0,0,0,0,1);
      aura.addColorStop(0,'#9b675a40');aura.addColorStop(1,'#9b675a00');
      c.fillStyle=aura;c.fillRect(-1,-1,2,2);c.restore();
    }
  }
  c.restore();
  const shade=c.createRadialGradient(w/2,h*.46,Math.min(w,h)*.25,w/2,h*.46,Math.hypot(w,h)*.61);
  shade.addColorStop(0,'#121c1800');shade.addColorStop(1,'#121c1840');
  c.fillStyle=shade;c.fillRect(0,0,w,h);
}
function material(plan,portrait){
  const key=plan.theme+'|'+Number(plan.boss)+'|'+Number(portrait);
  if(cache.has(key)){const hit=cache.get(key);cache.delete(key);cache.set(key,hit);return hit;}
  const w=portrait?432:768,h=portrait?768:432;
  const canvas=makeCanvas(w,h),c=canvas?.getContext('2d');
  if(!c)return null;
  landscape(c,w,h,plan);cache.set(key,canvas);
  if(cache.size>LIMIT)cache.delete(cache.keys().next().value);
  return canvas;
}
export function drawBattleBackground(ctx,width,height,board,theme,boss=false){
  const plan=battleBackgroundTheme(theme,boss);
  const bands=backgroundMargins(width,height,board);
  if(!bands.length)return {...plan,bands:0,painted:false};
  const bitmap=material(plan,height>width);
  if(!bitmap||typeof ctx.drawImage!=='function')return {...plan,bands:bands.length,painted:false};
  const sx=bitmap.width/width,sy=bitmap.height/height;
  for(const [x,y,w,h]of bands)ctx.drawImage(bitmap,x*sx,y*sy,w*sx,h*sy,x,y,w,h);
  return {...plan,bands:bands.length,painted:true};
}
