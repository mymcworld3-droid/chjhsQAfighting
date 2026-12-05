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

// Deterministic target allocation and presentation-only kill choreography.
export function actorCenter(a){return {x:a.x+(a.footprint?.width||(a.boss?2:1))/2-.5,y:a.y+(a.footprint?.height||(a.boss?2:1))/2-.5};}

export function bladeSlot(p,i,opening,lift=.65){
 const a=angle(i),gap=Number.isFinite(opening)?Math.atan2(Math.sin(a-opening),Math.cos(a-opening)):Math.PI;
 const q=polar(p,3+(Math.abs(gap)<.48?.65:0),a+(Math.abs(gap)<.48?Math.sign(gap||1)*.28:0));q.y-=lift;return q;
}

export function buildVolley(actors,center,opening){
 const ordered=actors.filter(a=>a.hp>0).map(a=>({uid:a.uid,boss:!!a.boss,point:actorCenter(a)})).sort((a,b)=>Number(a.boss)-Number(b.boss)||Math.atan2(a.point.y-center.y,a.point.x-center.x)-Math.atan2(b.point.y-center.y,b.point.x-center.x)||a.uid.localeCompare(b.uid));
 const normal=ordered.filter(a=>!a.boss),boss=ordered.filter(a=>a.boss);
 if(!ordered.length)return {swords:[],hits:[],duration:0};
 if(ordered.length>COUNT)throw Error('Too many rescue targets');
 const allocation=new Map(ordered.map(a=>[a.uid,1]));let spare=COUNT-ordered.length;
 for(const a of boss){const n=Math.min(7,spare);allocation.set(a.uid,1+n);spare-=n;}
 const extras=normal.length?normal:boss;
 for(let i=0;spare>0;i++,spare--){const a=extras[i%extras.length];allocation.set(a.uid,allocation.get(a.uid)+1);}
 const available=Array.from({length:COUNT},(_,i)=>i),swords=[],hits=[];
 const groups=[normal.slice(0,Math.ceil(normal.length/2)),normal.slice(Math.ceil(normal.length/2)),boss].filter(g=>g.length);
 let start=0;
 for(const group of groups){
   let lastHit=start;
   group.forEach((a,j)=>{
     const n=allocation.get(a.uid);let hit=0;
     for(let k=0;k<n;k++){
       available.sort((i,l)=>{const p=bladeSlot(center,i,opening),q=bladeSlot(center,l,opening);return Math.hypot(p.x-a.point.x,p.y-a.point.y)-Math.hypot(q.x-a.point.x,q.y-a.point.y)||i-l;});
       const index=available.shift(),from=bladeSlot(center,index,opening);
       const dx=a.point.x-from.x,dy=a.point.y-from.y,d=Math.hypot(dx,dy)||1;
       const end={x:a.point.x+dx/d*(a.boss?1.05:.65),y:a.point.y+dy/d*(a.boss?1.05:.65)};
       const launch=start+j*22+k*(a.boss?13:10),impact=launch+(a.boss?175:145);
       swords.push({index,uid:a.uid,from,target:a.point,end,launch,impact,stop:impact+75,boss:a.boss});
       hit=Math.max(hit,impact);
     }
     hits.push({uid:a.uid,point:a.point,hit,boss:a.boss});lastHit=Math.max(lastHit,hit);
   });
   start=lastHit+185;
 }
 return {swords:swords.sort((a,b)=>a.index-b.index),hits,duration:Math.max(...hits.map(a=>a.hit+185))};
}

export function volleyPosition(s,ms){
 if(ms<=s.launch)return s.from;
 if(ms<=s.impact)return mix(s.from,s.target,in3((ms-s.launch)/(s.impact-s.launch)));
 return mix(s.target,s.end,out3((ms-s.impact)/(s.stop-s.impact)));
}

export function killPose(a,hit,ms){
 if(!hit||ms<hit.hit)return a;
 const dt=ms-hit.hit,fade=clamp((dt-50)/125);
 return {...a,flash:1-clamp(dt/70),opacity:1-out3(fade),scaleX:1+.12*(1-clamp(dt/50)),scaleY:1-.14*out3(fade)};
}

export function recallPosition(start,origin,index,t){
 const f=inOut(t),mid=mix(start,origin,.5),dx=origin.x-start.x,dy=origin.y-start.y,d=Math.hypot(dx,dy)||1;
 const bend=(index%2?1:-1)*Math.min(2,d*.35);
 const control={x:mid.x-dy/d*bend,y:mid.y+dx/d*bend};
 return mix(mix(start,control,f),mix(control,origin,f),f);
}
