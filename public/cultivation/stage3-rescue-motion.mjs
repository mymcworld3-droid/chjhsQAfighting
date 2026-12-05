// Stage 3 cinematic: time-normalized presentation only, no battle mutations.
export const COUNT=24;
export const TIMES=Object.freeze({threat:220,form:450,fall:600,burst:350,entrance:550,raise:450,flee:620,return:700});
export const clamp=t=>Math.max(0,Math.min(1,t));
export const in3=t=>clamp(t)**3;
export const out3=t=>1-(1-clamp(t))**3;
export const out4=t=>1-(1-clamp(t))**4;
export const inOut=t=>{t=clamp(t);return t<.5?4*t*t*t:1-(-2*t+2)**3/2;};
export const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
export const polar=(p,r,a)=>({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r});
export const angle=i=>i*Math.PI*2/COUNT;
export function fallProgress(t,i){return clamp((t*TIMES.fall-i*17)/200);}
export function returnPosition(center,origin,i,t,cell){
 const a=angle(i),f=in3(t),orb=polar(origin,cell*1.85*(1-f),a+Math.PI*in3(t));
 const start=polar(center,3*cell,a);
 return t===1?origin:mix(start,orb,out3(Math.min(1,t*1.65)));
}
export function edgeExit(a,width,height){
 const fw=a.footprint?.width||(a.boss?2:1),fh=a.footprint?.height||(a.boss?2:1);
 const candidates=[{x:-fw-1,y:a.y},{x:width+1,y:a.y},{x:a.x,y:-fh-1},{x:a.x,y:height+1}];
 return candidates.sort((p,q)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(q.x-a.x,q.y-a.y))[0];
}
export function retreatPose(a,h,t,width,height,phase){
 const dx=a.x+(a.footprint?.width||1)/2-h.x-.5,dy=a.y+(a.footprint?.height||1)/2-h.y-.5;
 const d=Math.hypot(dx,dy)||1;
 const pushed={x:clamp((a.x+dx/d*.7)/Math.max(1,width-1))*Math.max(1,width-1),y:clamp((a.y+dy/d*.7)/Math.max(1,height-1))*Math.max(1,height-1)};
 if(phase==='burst')return {...a,...mix(a,pushed,out4(t)),flash:Math.max(0,1-t*4)};
 const f=in3(t);
 return {...a,...mix(pushed,edgeExit(a,width,height),f),opacity:1-out3(Math.max(0,(t-.7)/.3))};
}
