import {drawBattleBackground} from './battle-background.js?v=20261130-background-v1';
import * as Camera from './dungeon-map-camera.js';
import './tactical-compass.js';
import {dungeonBossVisualPlan,drawBossTelegraph,drawBossAura,drawBossTransition} from './dungeon-boss-visuals.js';
import {drawDungeonEnvironment,drawDungeonCastWindup} from './dungeon-environment-effects.js';
import {dungeonWindupPose,dungeonHitPose,drawDungeonBeastWindup,drawDungeonEnemyImpacts} from './dungeon-enemy-animation.js';

// Stage-6-only deterministic canvas presentation. No gameplay mutations.
export const BIOMES=Object.freeze({
 bamboo:{name:'青竹幽徑',void:'#091711',wall:'#162b20',floor:'#34573d',clearing:'#456a4b',trim:'#b1d89d',line:'#709875',edge:'#203e30'},
 ruins:{name:'殘碑古道',void:'#1b1913',wall:'#312d25',floor:'#6c5944',clearing:'#877050',trim:'#e7c78e',line:'#ab946a',edge:'#493e2e'},
 frost:{name:'霜嶺石窟',void:'#0b1922',wall:'#1a3040',floor:'#3f6579',clearing:'#55859b',trim:'#c4e7f5',line:'#8fbccf',edge:'#28495f'},
 marsh:{name:'雲隱荒澤',void:'#0a1a1b',wall:'#163537',floor:'#316762',clearing:'#448079',trim:'#b1e3cf',line:'#76a8a5',edge:'#22514f'}
});
const partyColors=['#f0cf8a','#9bdcc0','#d8acd9','#f3b5a0'];
export const BEAST_COLORS=Object.freeze({
  wolf:'#f2b67d',wisp:'#80dfc9',golem:'#c9a383',
  guardian:'#edbd6a'
});
const glyphs=Object.freeze({wolf:'◆',wisp:'✦',golem:'⬟',guardian:'♜'});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const readyArt=image=>image?.complete&&image?.naturalWidth>0;
// The atlas URLs and source-cell sizes match tactical-renderer.js.
// Always retain the existing map glyph/flat-color fallback while images load.
function atlas(ctx,image,sourceX,sourceY,sourceSize,x,y,w,h){
  if(!readyArt(image)||typeof ctx.drawImage!=='function')return false;
  ctx.drawImage(image,sourceX,sourceY,sourceSize,sourceSize,x,y,w,h);
  return true;
}
const groundRow=Object.freeze({bamboo:0,ruins:1,frost:2,marsh:3});
const creatureFrame=Object.freeze({wolf:0,wisp:4,golem:7,guardian:12,boss:19});
export function hashCell(map,x,y){
  const s=(map.layoutId||map.seed||'v1')+':'+x+','+y;
  let h=2166136261;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  return (h>>>0)/4294967296;
}
export function drawWorld(ctx,map,camera,width,height,
  {members=[],selfUid='',showRoutes=false,enemies=[],currentTick=0,
    aimTile=null,visualTimeMs=0,objectives=null,art=null,
    rangeTiles=[],rangeKind='move',swordPreviewRoute=null,swordVisuals={},
    skillPreview=null,selectedPreview=null,
    animationUnderlay=null,animationOverlay=null,
    dangerPlan=null,showDangerGuidance=false,ambiencePlan=null,
    environmentPlan=null,bossTransition=null,displayTick=currentTick,
    windupTick=displayTick,enemyImpactScenes=[],
    reducedMotion=false,pendingAction=null,onBackground=null,compassDial}={}){
  const palette=BIOMES[map.biome]||BIOMES.ruins;
  const g=Camera.geometry(camera,map,width,height);
  const v=Camera.visibleTiles(camera,map,width,height);
  const cell=g.cell;
  ctx.fillStyle=palette.void;ctx.fillRect(0,0,width,height);
  const background=drawBattleBackground(ctx,width,height,{x:g.ox,y:g.oy,width:map.width*cell,height:map.height*cell},map.biome,map.arena==='boss'||enemies.some(e=>e?.kind==='boss'));
  onBackground?.(background);
  const walk=(x,y)=>x>=0&&x<map.width&&y>=0&&y<map.height&&
    map.tiles[y*map.width+x]!==0;
  for(let y=v.y0;y<=v.y1;y++)for(let x=v.x0;x<=v.x1;x++){
    const tile=map.tiles[y*map.width+x],sx=g.ox+x*cell,sy=g.oy+y*cell;
    const noise=hashCell(map,x,y);
    if(tile===0){
      if(!walk(x-1,y)&&!walk(x+1,y)&&!walk(x,y-1)&&!walk(x,y+1))continue;
      ctx.fillStyle=palette.wall;ctx.fillRect(sx,sy,cell+.5,cell+.5);
      const edge=Math.max(1,cell*.13);
      ctx.fillStyle=palette.edge;
      if(walk(x,y-1))ctx.fillRect(sx,sy,cell,edge);
      if(walk(x,y+1))ctx.fillRect(sx,sy+cell-edge,cell,edge);
      if(walk(x-1,y))ctx.fillRect(sx,sy,edge,cell);
      if(walk(x+1,y))ctx.fillRect(sx+cell-edge,sy,edge,cell);
    }else{
      ctx.fillStyle=tile===2?palette.clearing:palette.floor;
      ctx.fillRect(sx,sy,cell+.5,cell+.5);
      // The trial's 4-column, 128px terrain atlas is drawn only on real
      // walkable dungeon cells; off-map void and blockers remain legible.
      if(cell>=8){
        const row=groundRow[map.biome]??1;
        const frame=tile===2?3:Math.floor(noise*3);
        atlas(ctx,art?.ground,frame*128,row*128,128,
          sx,sy,cell+.5,cell+.5);
      }
      if(cell>=6){
        ctx.globalAlpha=.07+noise*.14;ctx.fillStyle=palette.edge;
        ctx.fillRect(sx+cell*(noise>.5?.24:.12),sy+cell*.28,cell*.48,cell*.1);
        ctx.globalAlpha=1;
      }
      if(cell>=12){
        ctx.strokeStyle=palette.line;ctx.globalAlpha=.075;
        ctx.lineWidth=.75;ctx.strokeRect(sx+.5,sy+.5,cell-1,cell-1);
        if(noise>.8){
          ctx.fillStyle=palette.trim;ctx.fillRect(sx+cell*.5,sy+cell*.65,cell*.1,cell*.12);
        }
        ctx.globalAlpha=1;
      }
    }
  }
  // Biome details follow the *world*, not the screen, as the camera moves.
  const visibleWorld={ox:g.ox,oy:g.oy,cell,
    left:-cell,top:-cell,right:width+cell,bottom:height+cell};
  drawDungeonEnvironment(ctx,environmentPlan,map,visibleWorld,
    visualTimeMs,reducedMotion,objectives);
  const boss=enemies.find(enemy=>enemy?.kind==='boss');
  const bossPlan=dungeonBossVisualPlan(boss,displayTick);
  if(bossPlan)drawBossAura(ctx,bossPlan,{
    ox:g.ox,oy:g.oy,cell,width:map.width,height:map.height
  },visualTimeMs,reducedMotion);
  // Same trial ambience engine. Screen-space motes remain decorative;
  // they never imply safe terrain or change the collision map.
  const ambience=globalThis.QATacticalAmbience;
  if(ambiencePlan&&ambience?.drawAtmosphere&&
      typeof ctx.clip==='function'&&
      typeof ctx.createLinearGradient==='function'&&!reducedMotion){
    ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    ambience.drawAtmosphere(ctx,ambiencePlan,{
      ox:0,oy:0,cell:Math.max(width/ambiencePlan.width,
        height/ambiencePlan.height)
    },visualTimeMs,false,'low');
    ctx.restore();
  }
  if(showRoutes){
    const paintPath=(points,color,alpha)=>{
      if(!Array.isArray(points)||!points.length)return;
      ctx.save();ctx.beginPath();
      points.forEach((p,i)=>{
        const sx=g.ox+(p.x+.5)*cell,sy=g.oy+(p.y+.5)*cell;
        if(i===0)ctx.moveTo(sx,sy);else ctx.lineTo(sx,sy);
      });
      ctx.strokeStyle=color;ctx.globalAlpha=alpha;
      ctx.lineWidth=clamp(cell*.22,1,6);ctx.lineCap='round';ctx.lineJoin='round';
      ctx.stroke();ctx.restore();
    };
    paintPath(map.mainRoute,palette.trim,.62);
    for(const branch of map.branches||[])paintPath(branch.route,palette.line,.55);
  }
  // 問道試煉 matching floor selection hints. Render before all danger
  // outlines and actors, so no attack/range mask hides their sprites.
  const moveOverlay=rangeKind==='move';
  const fillColor=moveOverlay?'rgba(166,176,180,.18)':
    rangeKind==='sword'?'rgba(85,225,209,.14)':
    rangeKind==='dash'?'rgba(245,199,111,.17)':'rgba(226,86,74,.17)';
  const strokeColor=moveOverlay?'rgba(223,229,236,.46)':
    rangeKind==='sword'?'rgba(125,255,228,.55)':
    rangeKind==='dash'?'rgba(251,219,131,.62)':'rgba(255,142,126,.58)';
  if(skillPreview){
    const paint=(cells,fill,stroke)=>{
      ctx.save();ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.lineWidth=clamp(cell*.05,.6,1.7);
      for(const p of cells||[]){
        if(!p||p.x<v.x0||p.x>v.x1||p.y<v.y0||p.y>v.y1||!walk(p.x,p.y))continue;
        const x=g.ox+p.x*cell,y=g.oy+p.y*cell;
        ctx.fillRect(x+.7,y+.7,Math.max(1,cell-1.4),Math.max(1,cell-1.4));
        if(cell>=12)ctx.strokeRect(x+1.3,y+1.3,Math.max(1,cell-2.6),Math.max(1,cell-2.6));
      }
      ctx.restore();
    };
    paint(skillPreview.cells,'rgba(229,199,115,.15)','rgba(229,204,135,.4)');
    paint(Object.values(skillPreview.byAim||{}).flatMap(v=>[...(v.mirrorSteps||[]),...(v.mirrorPlan?.parts||[]).filter(q=>q.avatar)].flatMap(q=>q.cells)),'rgba(165,134,235,.19)','#bba2eb88');
    paint(skillPreview.aims,'rgba(0,0,0,0)',skillPreview.pairs?.length?'#87e3c3':'rgba(229,204,135,.65)');
    if(skillPreview.first)paint([skillPreview.first],'rgba(79,216,167,.38)','#baffdf');
    paint(selectedPreview?.path?.slice(1),'rgba(233,207,129,.23)','#e5cc87');
    paint(selectedPreview?.cells,selectedPreview?.weavePlan?'rgba(79,216,167,.38)':'rgba(233,186,82,.4)',selectedPreview?.weavePlan?'#baffdf':'#ffe3a4');
    paint([...(selectedPreview?.mirrorSteps||[]),...(selectedPreview?.mirrorPlan?.parts||[]).filter(q=>q.avatar)].flatMap(q=>q.cells),'#a58ae866','#ddc4ff');
    for(const ray of selectedPreview?.rays||[])if(ray.depth>0)paint(ray.cells,ray.depth===1?'#eea45b44':'#b49ae744',ray.depth===1?'#ffc58c':'#d2bcff');
    paint(selectedPreview?.landings,'rgba(0,0,0,0)','#ffe8a6');
    if(selectedPreview?.hits?.length&&skillPreview.exact){
      const p=selectedPreview.aim,damage=selectedPreview.totalDamage;
      const x=g.ox+(p.x+.5)*cell,y=g.oy+(p.y-.18)*cell;
      ctx.save();ctx.textAlign='center';ctx.font='bold '+Math.max(10,Math.min(14,cell*.3))+'px sans-serif';
      ctx.fillStyle='#ffe3a4';ctx.fillText('預計 '+damage+' 傷害',x,y);ctx.restore();
    }
  }else if(Array.isArray(rangeTiles)&&rangeTiles.length){
    ctx.save();ctx.fillStyle=fillColor;ctx.strokeStyle=strokeColor;
    ctx.lineWidth=clamp(cell*.05,.6,1.7);
    for(const p of rangeTiles){
      if(!p||p.x<v.x0||p.x>v.x1||p.y<v.y0||p.y>v.y1||
        !walk(p.x,p.y))continue;
      const x=g.ox+p.x*cell,y=g.oy+p.y*cell;
      ctx.fillRect(x+.7,y+.7,Math.max(1,cell-1.4),Math.max(1,cell-1.4));
      if(cell>=12)ctx.strokeRect(x+1.3,y+1.3,
        Math.max(1,cell-2.6),Math.max(1,cell-2.6));
    }
    ctx.restore();
  }
  if(Array.isArray(swordPreviewRoute)&&swordPreviewRoute.length>1){
    // Keep the path line thin and underneath enemies/players.
    ctx.save();ctx.beginPath();
    swordPreviewRoute.forEach((p,i)=>{
      const x=g.ox+(p.x+.5)*cell,y=g.oy+(p.y+.5)*cell;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.strokeStyle='#79f4dd';ctx.lineWidth=clamp(cell*.095,1.5,4);
    ctx.setLineDash([clamp(cell*.24,3,9),clamp(cell*.12,2,5)]);
    ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#eaba81';
    for(const p of swordPreviewRoute.slice(1)){
      if(!enemies.some(e=>{
        const q=e?.position,span=e?.kind==='boss'?2:1;
        return q&&e.battleHealth!==0&&p.x>=q.x&&p.x<q.x+span&&
          p.y>=q.y&&p.y<q.y+span;
      }))continue;
      ctx.beginPath();ctx.arc(g.ox+(p.x+.5)*cell,g.oy+(p.y+.5)*cell,
        clamp(cell*.12,2,5),0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  // Reuse the trial's actual animated skill underlay; no old static
  // floor-square flashes remain to double-render the same attack.
  if(typeof animationUnderlay==='function')
    animationUnderlay(ctx,{ox:g.ox,oy:g.oy,cell,width:map.width,
      height:map.height},visualTimeMs);
  // Identical warning ground/contour renderer to 問道試煉.
  // Server-published C-room attack cells remain the only danger source.
  const threats=globalThis.QATacticalThreats;
  if(dangerPlan&&threats?.drawGround&&threats?.drawContours&&
      typeof ctx.clip==='function'&&typeof ctx.rect==='function'){
    const viewport={ox:g.ox,oy:g.oy,cell,
      width:map.width,height:map.height};
    threats.drawGround(ctx,dangerPlan,viewport);
    // Quake rings / charge rails / flame tongues are clipped to the
    // authoritative warning mask, never spilled onto a safe tile.
    if(bossPlan)drawBossTelegraph(ctx,bossPlan,map,viewport,
      visualTimeMs,reducedMotion);
    if(bossTransition)drawBossTransition(ctx,bossTransition.scene,
      viewport,bossTransition.progress,reducedMotion);
    ctx.save();
    ctx.globalAlpha=reducedMotion?1:.78+.22*
      Math.sin(visualTimeMs*.005);
    threats.drawContours(ctx,dangerPlan,viewport);
    ctx.restore();
    if(showDangerGuidance&&threats.drawGuidance)
      threats.drawGuidance(ctx,dangerPlan,viewport,reducedMotion);
  }else{
    // Attack telegraphs are painted after the animated skill underlay but below
    // all beast/player sprites, preserving legible red danger outlines.
    // A warning cell never masks the player or overwrites a creature marker.
    for(const beast of enemies){
      const warning=beast?.attack;
      if(!Array.isArray(warning?.cells))continue;
      for(const p of warning.cells){
        if(!walk(p.x,p.y)||p.x<v.x0||p.x>v.x1||p.y<v.y0||p.y>v.y1)continue;
        const x=g.ox+p.x*cell,y=g.oy+p.y*cell;
        ctx.save();
        ctx.fillStyle='rgba(231,74,56,.23)';
        ctx.fillRect(x+.7,y+.7,Math.max(1,cell-1.4),Math.max(1,cell-1.4));
        ctx.strokeStyle='#ff785f';ctx.lineWidth=clamp(cell*.095,1,3);
        ctx.strokeRect(x+1.2,y+1.2,Math.max(1,cell-2.4),Math.max(1,cell-2.4));
        if(cell>=13){
          ctx.fillStyle='#ffe4bb';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.font='bold '+Math.round(clamp(cell*.55,10,18))+'px sans-serif';
          ctx.fillText('!',x+cell*.5,y+cell*.5);
        }
        ctx.restore();
      }
    }
  
  }
  // Shared timeline of an *attempted* cast: glows only, no fake hits.
  if(pendingAction?.origin&&pendingAction.target)
    drawDungeonCastWindup(ctx,pendingAction,{ox:g.ox,oy:g.oy,cell},
      visualTimeMs,reducedMotion);
  // Player-selected aim is an outline under every character marker, not a
  // filled overlay that hides the NPC or player on the selected tile.
  if(aimTile&&walk(aimTile.x,aimTile.y)){
    const x=g.ox+aimTile.x*cell,y=g.oy+aimTile.y*cell;
    ctx.save();ctx.strokeStyle='#ffe5a3';
    ctx.lineWidth=clamp(cell*.12,1.5,3);
    ctx.setLineDash([Math.max(3,cell*.25),Math.max(2,cell*.13)]);
    ctx.strokeRect(x+2,y+2,Math.max(1,cell-4),Math.max(1,cell-4));
    ctx.restore();
  }
  function marker(point,label,color,glyph){
    if(!point)return;
    const sx=g.ox+(point.x+.5)*cell,sy=g.oy+(point.y+.5)*cell;
    if(sx<-60||sx>width+60||sy<-60||sy>height+60)return;
    const radius=clamp(cell*.48,5,16);
    ctx.save();
    ctx.beginPath();ctx.arc(sx,sy,radius*1.8,0,Math.PI*2);
    ctx.fillStyle=color;ctx.globalAlpha=.2;ctx.fill();ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(sx,sy,radius*.82,0,Math.PI*2);
    ctx.fillStyle=palette.void;ctx.strokeStyle=color;ctx.lineWidth=1.8;
    ctx.fill();ctx.stroke();
    ctx.fillStyle=color;ctx.font='bold '+Math.round(clamp(radius,10,18))+'px sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(glyph,sx,sy);
    if(cell>10){
      ctx.font='600 11px system-ui,"Noto Sans TC"';
      const tw=ctx.measureText(label).width+16;
      const textY=sy-radius-21;
      ctx.fillStyle='rgba(8,18,16,.88)';
      ctx.fillRect(sx-tw/2,textY-10,tw,19);
      ctx.fillStyle=color;ctx.fillText(label,sx,textY);
    }
    ctx.restore();
  }
  if(map.arena==='boss'){
    // The player sprites already mark the party entrance. An extra old
    // circular spawn marker would sit directly over their bodies.
  }else{
    if(objectives?.guardianStatus==='defeated')
      marker(map.guardianSite,'守鑰已破','#d4b46b','✦');
    else marker(map.guardianSite,'鎮鑰守護區','#e6acaa','◆');
    const portalOpen=objectives?.portalStatus==='open',
      portalReady=objectives?.portalStatus==='ready';
    marker(map.portalSite,
      portalOpen?'首領傳送門':portalReady?'可啟動傳送陣':'封印傳送陣',
      portalOpen?'#b5a5ff':portalReady?'#82e5db':'#8e9e99',
      portalOpen?'✦':'◇');
    // Do not draw the old round start marker under the player avatar.
  }
  // Render hostile creatures beneath player markers so characters remain
  // visible when the AI reaches melee distance (no damage in stage 9).
  for(const enemy of enemies){
    const pos=enemy?.position;
    if(!Number.isFinite(pos?.x)||!Number.isFinite(pos?.y)||
        !walk(Math.floor(pos.x),Math.floor(pos.y)))continue;
    const pose=dungeonWindupPose(enemy,windupTick,visualTimeMs,reducedMotion);
    const x=g.ox+(pos.x+.5+(pose?.dx||0))*cell,
      y=g.oy+(pos.y+.5+(pose?.dy||0))*cell-
        (Number(enemy.visualLift)||0)*cell;
    const center=enemy.kind==='boss'?1:.5;
    const worldX=g.ox+(pos.x+center)*cell,worldY=g.oy+(pos.y+center)*cell;
    if(worldX<0||worldX>=width||worldY<0||worldY>=height)continue;
    const color=BEAST_COLORS[enemy.kind]||'#e5bc9e';
    // Draw a subtle server-telegraph-linked charge around ordinary beasts
    // before their sprites; strike results remain separate committed events.
    if(enemy.kind!=='boss')
      drawDungeonBeastWindup(ctx,enemy,{ox:g.ox,oy:g.oy,cell},
        windupTick,visualTimeMs,reducedMotion);
    if(enemy.kind==='boss'){
      // A single 2x2 animated-looking painted beast. All attack cells,
      // players and HP derive from one server entity, never four fake NPCs.
      const left=g.ox+pos.x*cell,
        top=g.oy+pos.y*cell-(Number(enemy.visualLift)||0)*cell;
      const w=cell*2,ratio=clamp((enemy.battleHealth||0)/
        Math.max(1,enemy.battleMaxHealth||900),0,1);
      const alpha=enemy.visualOpacity??1;
      ctx.save();
      ctx.fillStyle='#e9645d';ctx.globalAlpha=.16*alpha;
      ctx.fillRect(left-cell*.2,top-cell*.2,w+cell*.4,w+cell*.4);
      ctx.globalAlpha=alpha;
      ctx.fillStyle='#301a1e';ctx.strokeStyle='#e8b86b';
      ctx.lineWidth=clamp(cell*.10,2,5);
      ctx.fillRect(left+2,top+2,w-4,w-4);
      ctx.strokeRect(left+2,top+2,w-4,w-4);
      ctx.beginPath();ctx.arc(left+w*.5,top+w*.5,w*.37,0,Math.PI*2);
      ctx.fillStyle='#733c34';ctx.fill();
      ctx.fillStyle='#ffe8b2';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold '+Math.round(clamp(cell*1.1,18,51))+'px sans-serif';
      const bossFrame=creatureFrame.boss;
      if(!atlas(ctx,art?.monsters,bossFrame%5*128,
          Math.floor(bossFrame/5)*128,128,
          left+w*.08,top+w*.05,w*.84,w*.9))
        ctx.fillText('♜',left+w*.5,top+w*.52);
      // Match the trial sprite-adjacent HP bar and HP/maxHP label.
      const bw=cell*.76*2,bx=left+w*.5-bw/2,by=top+w*.5+cell*.34*2;
      ctx.fillStyle='#14251c';ctx.fillRect(bx,by,bw,4);
      ctx.fillStyle='#df8a73';ctx.fillRect(bx,by,bw*ratio,4);
      const hpText=Math.ceil(Math.max(0,enemy.battleHealth||0))+
        '/'+(enemy.battleMaxHealth||900);
      const fontSize=clamp(cell*.23,9,14);
      ctx.font='700 '+fontSize+'px system-ui,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='top';ctx.lineJoin='round';
      ctx.lineWidth=2.8;ctx.strokeStyle='#15241b';
      ctx.strokeText(hpText,left+w*.5,by+5,w);
      ctx.fillStyle='#fff4de';ctx.fillText(hpText,left+w*.5,by+5,w);
      ctx.restore();continue;
    }
    const alerted=enemy.intent==='pursuit'||enemy.intent==='alert';
    const guardian=enemy.kind==='guardian';
    const r=clamp(cell*(guardian?.47:.35),guardian?6:4,guardian?17:12);
    const alpha=enemy.visualOpacity??1;
    ctx.save();
    ctx.beginPath();ctx.arc(x,y,r*1.55,0,Math.PI*2);
    ctx.globalAlpha=(alerted?.25:.14)*alpha;
    ctx.fillStyle=alerted?'#f47b76':color;ctx.fill();ctx.globalAlpha=alpha;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle='#231d19';ctx.strokeStyle=alerted?'#ff8f78':color;
    ctx.lineWidth=alerted?2.6:1.8;ctx.fill();ctx.stroke();
    ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+Math.round(clamp(r*1.4,10,18))+'px sans-serif';
    const frame=creatureFrame[enemy.kind]??0;
    if(!(cell>=11&&atlas(ctx,art?.monsters,frame%5*128,
      Math.floor(frame/5)*128,128,x-cell*.46,y-cell*.52,
      cell*.92,cell*.92)))
      ctx.fillText(glyphs[enemy.kind]||'◆',x,y);
    if(cell>=14){
      const max=Number.isSafeInteger(enemy.battleMaxHealth)?enemy.battleMaxHealth:60;
      const hp=Number.isSafeInteger(enemy.battleHealth)?enemy.battleHealth:max;
      const ratio=clamp(hp/Math.max(1,max),0,1),bar=cell*.76;
      const barY=y+cell*.34;
      ctx.fillStyle='#14251c';ctx.fillRect(x-bar/2,barY,bar,4);
      ctx.fillStyle='#df8a73';ctx.fillRect(x-bar/2,barY,bar*ratio,4);
      const hpText=Math.ceil(hp)+'/'+max,fontSize=clamp(cell*.23,9,14);
      ctx.font='700 '+fontSize+'px system-ui,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='top';
      ctx.lineJoin='round';ctx.lineWidth=2.8;ctx.strokeStyle='#15241b';
      ctx.strokeText(hpText,x,barY+5,cell*.97);
      ctx.fillStyle='#fff4de';ctx.fillText(hpText,x,barY+5,cell*.97);
    }
    ctx.restore();
  }
  members.slice(0,4).forEach((member,index)=>{
    const validPos=member?.position&&Number.isFinite(member.position.x)&&
      Number.isFinite(member.position.y)&&member.position.x>=0&&
      member.position.y>=0&&member.position.x<map.width&&
      member.position.y<map.height&&
      map.tiles[Math.floor(member.position.y)*map.width+
        Math.floor(member.position.x)]!==0;
    const point=validPos?member.position:map.spawnPads[index];
    if(!point)return;
    // Players may cross or share a tile. Offset markers locally rather than
    // inventing a server collision with teammates.
    const occupancy=members.slice(0,4).filter((other,j)=>{
      const q=other.position||map.spawnPads[j];
      return q?.x===point.x&&q?.y===point.y;
    });
    const slot=Math.max(0,occupancy.findIndex(other=>other.uid===member.uid));
    // Keep the local hero at the literal center, even when allies overlap.
    const offset=member.uid===selfUid?0:(occupancy.length>1?.22*cell:0);
    const recoil=dungeonHitPose(member.uid,enemyImpactScenes,reducedMotion);
    const sx=g.ox+(point.x+.5)*cell+offset*(slot%2?1:-1)+
        (recoil?.dx||0)*cell,
      sy=g.oy+(point.y+.5)*cell+offset*(slot>=2?1:-1)-
        (Number(member.visualLift)||0)*cell+(recoil?.dy||0)*cell;
    const radius=clamp(cell*.26,3,9);
    const sex=String(member?.gender||member?.avatarGender||
      member?.appearance?.gender||'male').toLowerCase();
    const playerArt=sex==='female'?art?.female:art?.male;
    const visible=g.ox+(point.x+.5)*cell>=0&&g.ox+(point.x+.5)*cell<width&&g.oy+(point.y+.5)*cell>=0&&g.oy+(point.y+.5)*cell<height;
    if(!visible)return;
    ctx.save();ctx.globalAlpha=member.visualOpacity??1;
    const painted=cell>=10&&atlas(ctx,playerArt,0,0,112,
      sx-cell*.55,sy-cell*.77,cell*1.10,cell*1.10);
    // No legacy circular player token, even if an avatar is still loading.
    // Use a compact humanoid silhouette as the offline/low-zoom fallback.
    if(!painted){
      ctx.save();
      ctx.fillStyle=partyColors[index];
      ctx.strokeStyle=member.uid===selfUid?'#fff5d1':partyColors[index];
      ctx.lineWidth=member.uid===selfUid?2:1.4;
      ctx.beginPath();
      ctx.moveTo(sx,sy-radius*1.5);
      ctx.lineTo(sx+radius*.77,sy-radius*.45);
      ctx.lineTo(sx+radius*.95,sy+radius*.8);
      ctx.lineTo(sx,sy+radius*.45);
      ctx.lineTo(sx-radius*.95,sy+radius*.8);
      ctx.lineTo(sx-radius*.77,sy-radius*.45);
      ctx.lineTo(sx,sy-radius*1.5);ctx.fill();ctx.stroke();
      ctx.restore();
    }
    const healthMax=Number.isSafeInteger(member.battleMaxHealth)&&
      member.battleMaxHealth>0?member.battleMaxHealth:100;
    const hp=Number.isSafeInteger(member.battleHealth)?
      Math.max(0,Math.min(healthMax,member.battleHealth)):healthMax;
    // Canvas-level fallback for the CSS-animated 金身蓄勢 halo. The gold
    // outline stays visible even on browsers that suppress animations or
    // compositor effects; all rings are outside the player sprite.
    if((member.visualOpacity??1)>.01&&Number.isSafeInteger(member.focusCharges)&&member.focusCharges>0&&
        !member.downed&&hp>0){
      const radius=clamp(cell*.56,10,31);
      ctx.save();ctx.strokeStyle='#ffe097';
      ctx.lineWidth=clamp(cell*.09,2,4);
      ctx.shadowColor='#ffc252';ctx.shadowBlur=clamp(cell*.32,7,22);
      ctx.globalAlpha=.94;
      ctx.beginPath();ctx.arc(sx,sy,radius,0,Math.PI*2);ctx.stroke();
      ctx.shadowBlur=0;
      ctx.fillStyle='#fff1ad';ctx.globalAlpha=.9;
      for(const angle of [-Math.PI*.62,-Math.PI*.13,Math.PI*.37,Math.PI*.85]){
        ctx.beginPath();
        ctx.arc(sx+Math.cos(angle)*radius,
          sy+Math.sin(angle)*radius,
          clamp(cell*.068,1.5,3.4),0,Math.PI*2);
        ctx.fill();
      }
      ctx.restore();
    }
    if(member.downed||hp===0){
      ctx.save();ctx.strokeStyle='#f3aaa2';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(sx-radius*.56,sy-radius*.56);
      ctx.lineTo(sx+radius*.56,sy+radius*.56);
      ctx.moveTo(sx+radius*.56,sy-radius*.56);
      ctx.lineTo(sx-radius*.56,sy+radius*.56);ctx.stroke();ctx.restore();
    }
    if(cell>=12){
      // The exact position, typography and colors used in tactical-renderer:
      // HP below each sprite, not a second floating header health widget.
      const max=Number.isSafeInteger(member.battleMaxHealth)&&
        member.battleMaxHealth>0?member.battleMaxHealth:100;
      const bar=cell*.76,barY=sy+cell*.34;
      ctx.save();ctx.fillStyle='#14251c';
      ctx.fillRect(sx-bar/2,barY,bar,4);
      ctx.fillStyle='#c8d895';
      ctx.fillRect(sx-bar/2,barY,bar*clamp(hp/max,0,1),4);
      const hpText=Math.ceil(hp)+'/'+max,fontSize=clamp(cell*.23,9,14);
      ctx.font='700 '+fontSize+'px system-ui,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='top';
      ctx.lineJoin='round';ctx.lineWidth=2.8;ctx.strokeStyle='#15241b';
      ctx.strokeText(hpText,sx,barY+5,cell*.97);
      ctx.fillStyle='#fff4de';ctx.fillText(hpText,sx,barY+5,cell*.97);
      if(reducedMotion&&member.lastDamage&&Number.isSafeInteger(currentTick)&&
        currentTick-member.lastDamage.tick>=0&&
        currentTick-member.lastDamage.tick<=2){
        ctx.fillStyle='#ffd0b4';ctx.textBaseline='middle';
        ctx.font='bold 11px system-ui';
        ctx.fillText('-'+member.lastDamage.amount,sx,sy-cell*.63);
      }
      ctx.restore();
    }
    ctx.restore();
    // Flying swords are persistent independent friendly units, owned by a
    // member but never attached to that member's rendering coordinates.
    const sword=swordVisuals?.[member.uid]||member.flyingSword;
    if(sword&&Number.isFinite(sword.x)&&Number.isFinite(sword.y)){
      const fx=g.ox+(sword.x+.5)*cell,fy=g.oy+(sword.y+.30)*cell;
      const tint=member.uid===selfUid?'#9cfce5':'#f6d7a2';
      ctx.save();ctx.translate(fx,fy);
      ctx.shadowColor=tint;ctx.shadowBlur=clamp(cell*.2,3,12);
      ctx.fillStyle=tint;ctx.strokeStyle=tint;
      ctx.lineWidth=clamp(cell*.055,1.3,3);
      ctx.beginPath();ctx.moveTo(0,-cell*.29);
      ctx.lineTo(cell*.06,cell*.07);ctx.lineTo(-cell*.06,cell*.07);
      ctx.closePath();ctx.fill();
      ctx.beginPath();ctx.moveTo(-cell*.12,cell*.09);
      ctx.lineTo(cell*.12,cell*.09);ctx.moveTo(0,cell*.09);
      ctx.lineTo(0,cell*.23);ctx.stroke();
      ctx.restore();
    }
  });
  // Trial manual VFX are split into two passes, preserving character
  // readability: target marks below sprites, glowing cuts and impacts above.
  if(typeof animationOverlay==='function')
    animationOverlay(ctx,{ox:g.ox,oy:g.oy,cell,width:map.width,
      height:map.height},visualTimeMs);
  // Narrow impact rings and confirmed damage numbers follow the actors;
  // no hitbox, health, or position in the server room is changed here.
  drawDungeonEnemyImpacts(ctx,enemyImpactScenes,{ox:g.ox,oy:g.oy,cell},
    members,reducedMotion);
  const shadow=ctx.createRadialGradient(width/2,height/2,Math.min(width,height)*.2,
    width/2,height/2,Math.max(width,height)*.78);
  shadow.addColorStop(0,'rgba(0,0,0,0)');shadow.addColorStop(1,'rgba(0,0,0,.43)');
  ctx.fillStyle=shadow;ctx.fillRect(0,0,width,height);
  const compass=globalThis.QATacticalCompass;
  if(compass&&typeof ctx.rotate==='function'&&typeof ctx.clip==='function'){
    const actors=enemies.filter(e=>e.position&&e.battleHealth!==0).map(e=>({uid:e.id,name:e.name,hp:e.battleHealth??1,bot:true,boss:e.kind==='boss',...e.position,...(e.kind==='boss'?{footprint:{width:2,height:2}}:{})}));
    const marks=compass.derive({mode:'pve',status:'active',actors},selfUid,{ox:g.ox,oy:g.oy,cell,width,height,dial:compassDial});
    compass.draw(ctx,marks,{width,height});
  }
  return g;
}
export function drawMinimap(ctx,map,geometry,width,height,
  {members=[],selfUid='',enemies=[],objectives=null}={}){
  const p=BIOMES[map.biome]||BIOMES.ruins;
  ctx.fillStyle=p.void;ctx.fillRect(0,0,width,height);
  const scale=Math.min((width-10)/map.width,(height-10)/map.height);
  const ox=(width-map.width*scale)/2,oy=(height-map.height*scale)/2;
  for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){
    const tile=map.tiles[y*map.width+x];
    if(tile!==0){
      ctx.fillStyle=tile===2?p.clearing:p.floor;
      ctx.fillRect(ox+x*scale,oy+y*scale,scale+.3,scale+.3);
    }
  }
  // Draw warning tiles below player and NPC minimap pins.
  for(const enemy of enemies){
    for(const tile of enemy?.attack?.cells||[]){
      if(tile.x<0||tile.y<0||tile.x>=map.width||tile.y>=map.height||
        map.tiles[tile.y*map.width+tile.x]===0)continue;
      ctx.fillStyle='rgba(253,111,82,.7)';
      ctx.fillRect(ox+tile.x*scale,oy+tile.y*scale,
        Math.max(scale,1.5),Math.max(scale,1.5));
    }
  }
  const portalColor=objectives?.portalStatus==='open'?'#c2b1ff':
    objectives?.portalStatus==='ready'?'#74e4d1':'#899a95';
  for(const [point,color] of (map.arena==='boss'?
    [[map.spawn,'#bde9ab']]:
    [[map.spawn,'#bde9ab'],[map.guardianSite,'#e6acaa'],
      [map.portalSite,portalColor]])){
    if(!point)continue;
    ctx.fillStyle=color;ctx.beginPath();
    ctx.arc(ox+(point.x+.5)*scale,oy+(point.y+.5)*scale,Math.max(2,scale),0,Math.PI*2);
    ctx.fill();
  }
  // Tiny hostile markers use the same server positions as the main map.
  for(const enemy of enemies){
    const pos=enemy?.position;
    if(!pos||pos.x<0||pos.y<0||pos.x>=map.width||pos.y>=map.height||
       map.tiles[pos.y*map.width+pos.x]===0)continue;
    ctx.fillStyle=enemy.intent==='pursuit'?'#fa8076':
      BEAST_COLORS[enemy.kind]||'#e1a989';
    if(enemy.kind==='boss'){
      ctx.fillRect(ox+pos.x*scale,oy+pos.y*scale,
        Math.max(3,scale*2),Math.max(3,scale*2));
    }else{
      ctx.beginPath();
      ctx.arc(ox+(pos.x+.5)*scale,oy+(pos.y+.5)*scale,
        Math.max(1.6,scale*.7),0,Math.PI*2);
      ctx.fill();
    }
  }
  // Team positions are drawn from authoritative member snapshots.
  members.slice(0,4).forEach((member,index)=>{
    const position=member.position||map.spawnPads[index];
    if(!position||position.x<0||position.y<0||position.x>=map.width||
       position.y>=map.height||map.tiles[position.y*map.width+position.x]===0)return;
    const x=ox+(position.x+.5)*scale,y=oy+(position.y+.5)*scale;
    if(Number.isSafeInteger(member.focusCharges)&&member.focusCharges>0&&
        !member.downed&&Number(member.battleHealth)!==0){
      ctx.save();ctx.strokeStyle='#ffe18a';ctx.lineWidth=Math.max(1,scale*.33);
      ctx.beginPath();ctx.arc(x,y,Math.max(3,scale*1.7),0,Math.PI*2);
      ctx.stroke();ctx.restore();
    }
    ctx.fillStyle=partyColors[index];ctx.beginPath();
    ctx.arc(x,y,Math.max(1.6,member.uid===selfUid?scale*.95:scale*.7),
      0,Math.PI*2);ctx.fill();
  });
  const x0=clamp((-geometry.ox)/geometry.cell,0,map.width);
  const y0=clamp((-geometry.oy)/geometry.cell,0,map.height);
  const x1=clamp((geometry.width-geometry.ox)/geometry.cell,0,map.width);
  const y1=clamp((geometry.height-geometry.oy)/geometry.cell,0,map.height);
  ctx.strokeStyle=p.trim;ctx.lineWidth=1.2;
  ctx.strokeRect(ox+x0*scale,oy+y0*scale,Math.max(.3,(x1-x0)*scale),
    Math.max(.3,(y1-y0)*scale));
}
