/* Presentation-only battlefield camera. All game rules continue to use
   server-authoritative integer map coordinates. Also runnable in Node tests. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QATacticalCamera=api;
})(globalThis,()=>{
  'use strict';
  const MIN_ZOOM=.75,MAX_ZOOM=3.2,DEMON_ZOOM=3.2;
  const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
  const finite=(value,otherwise=0)=>Number.isFinite(Number(value))?Number(value):otherwise;
  const create=()=>({zoom:1,panX:0,panY:0});
  function geometry(camera,w,h,view){
    const width=Math.max(1,finite(w,1)),height=Math.max(1,finite(h,1));
    const vx=Math.max(1,finite(view?.width,1)),vy=Math.max(1,finite(view?.height,1));
    const zoom=camera?.fixedZoom?DEMON_ZOOM:clamp(finite(camera?.zoom,1),MIN_ZOOM,MAX_ZOOM);
    const cell=Math.max(1,Math.min((width-20)/vx,(height-24)/vy))*zoom;
    const centerX=Math.round((width-cell*vx)/2)-finite(view?.x)*cell;
    const centerY=Math.round((height-cell*vy)/2)-finite(view?.y)*cell;
    // Keep map in view even at maximum zoom, while allowing a little drag
    // at the default fully fitted zoom.
    const limitX=Math.max(24,(cell*vx-width)/2+24);
    const limitY=Math.max(24,(cell*vy-height)/2+24);
    const follow=camera?.follow;
    const panX=follow?width/2-centerX-(follow.x+.5)*cell:clamp(finite(camera?.panX),-limitX,limitX);
    const panY=follow?height/2-centerY-(follow.y+.5)*cell:clamp(finite(camera?.panY),-limitY,limitY);
    return {cell,ox:centerX+panX,oy:centerY+panY,width,height,zoom,panX,panY,limitX,limitY};
  }
  function normalize(camera,w,h,view){
    const g=geometry(camera,w,h,view);
    return {zoom:g.zoom,panX:g.panX,panY:g.panY,...(camera?.fixedZoom?{fixedZoom:true}:{}),...(camera?.follow?{follow:{...camera.follow}}:{})};
  }
  function pan(camera,dx,dy,w,h,view){
    return normalize({...camera,panX:finite(camera?.panX)+finite(dx),
      panY:finite(camera?.panY)+finite(dy)},w,h,view);
  }
  function zoomAt(camera,newZoom,x,y,w,h,view){
    if(camera?.fixedZoom)return normalize(camera,w,h,view);
    const before=geometry(camera,w,h,view);
    const worldX=(finite(x,w/2)-before.ox)/before.cell;
    const worldY=(finite(y,h/2)-before.oy)/before.cell;
    const next=geometry({zoom:clamp(finite(newZoom,1),MIN_ZOOM,MAX_ZOOM)},w,h,view);
    return normalize({zoom:next.zoom,...(camera?.follow?{follow:camera.follow}:{}),
      panX:finite(x,w/2)-worldX*next.cell-next.ox,
      panY:finite(y,h/2)-worldY*next.cell-next.oy},w,h,view);
  }
  // Keep the world point beneath the viewport center during orientation changes.
  function resizeAroundCenter(camera,previous,w,h,view){
    if(!previous?.width||!previous?.height||camera?.fixedZoom||camera?.follow)return normalize(camera,w,h,view);
    const before=geometry(camera,previous.width,previous.height,view),next=geometry({zoom:before.zoom},w,h,view);
    const wx=(previous.width/2-before.ox)/before.cell,wy=(previous.height/2-before.oy)/before.cell;
    return normalize({zoom:before.zoom,panX:w/2-next.ox-wx*next.cell,panY:h/2-next.oy-wy*next.cell},w,h,view);
  }
  function tileAt(camera,x,y,w,h,view){
    const g=geometry(camera,w,h,view);
    return {x:Math.floor((x-g.ox)/g.cell),y:Math.floor((y-g.oy)/g.cell)};
  }
  // World-coordinate cinematic. No combat positions or server state change.
  const DUNGEON_INTRO_MS=2700;
  function dungeonIntroFrame(elapsed,w,h,view,hero,boss){
    const t=clamp(finite(elapsed),0,DUNGEON_INTRO_MS),ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
    const p=t<250?0:t<1450?ease((t-250)/1200):t<2000?1:1-ease((t-2000)/700);
    const a=geometry(create(),w,h,view),z=clamp(44/a.cell,1,2.2),zoom=z+(clamp(54/a.cell,z,MAX_ZOOM)-z)*p;
    const center=a=>({x:finite(a.x)+(finite(a.footprint?.width,1))/2,y:finite(a.y)+(finite(a.footprint?.height,1))/2});
    const h0=center(hero),b0=center(boss),x=h0.x+(b0.x-h0.x)*p,y=h0.y+(b0.y-h0.y)*p;
    const g=geometry({zoom},w,h,view);
    return {camera:normalize({zoom,panX:w/2-g.ox-x*g.cell,panY:h/2-g.oy-y*g.cell},w,h,view),phase:t<250?'player':t<1450?'pan':t<2000?'boss':t<DUNGEON_INTRO_MS?'return':'done',progress:p};
  }
  return Object.freeze({MIN_ZOOM,MAX_ZOOM,DEMON_ZOOM,create,geometry,normalize,pan,zoomAt,resizeAroundCenter,tileAt,dungeonIntroFrame,DUNGEON_INTRO_MS});
});
