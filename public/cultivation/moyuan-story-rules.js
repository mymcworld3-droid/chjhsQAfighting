/* Moyuan stage-four story: deterministic, side-effect-free rules.
 * Shared by the isolated simulator; production settlement must be integrated separately.
 */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.QAMoyuanStory=api;})(globalThis,function(){
"use strict";
const ID="story-moyuan";
const LINES=Object.freeze({intro:["現在的修士都只有這種程度了嗎…無妨。","你是誰！？","我沒有必要跟死人自我介紹。"],wrong:"連基本的充能都做不到嗎？哈哈",dodge:"太慢了。",run:"想跑？",recognize:"…",leave:"哼。算你好運，我們以後還會再見面的",aftermath:Object.freeze(["呼……我竟然還活著……","剛才若是再多挨一劍，恐怕就再也回不了宗門了。"])});
const TIMES=Object.freeze({escape:1200,entrance:700,smokeSpread:600,smokeFade:1000,dodge:180,shadowStep:32,shadowFade:420,afterimage:450,dash:350,trail:1200,scar:1800,slash:220,slashGap:100,slashFade:800,warning:250,teleport:150,swordGap:35,swordFlight:450,swordFade:1200,hitShake:200,finalHit:200,hitStop:80,knockback:300,follow:120,cgIn:250,cgHold:1000,cgZoom:1200,back:400,depart:600,departFade:1200});
const key=p=>p.x+","+p.y;
const square=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
const manhattan=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const point=p=>({x:p.x,y:p.y});
const inside=(s,p)=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.y>=0&&p.x<s.width&&p.y<s.height;
function legal(s,p,ignore){return inside(s,p)&&!s.blocks.some(b=>key(b)===key(p))&&!s.actors.some(a=>a.uid!==ignore&&a.hp>0&&p.x>=a.x&&p.y>=a.y&&p.x<a.x+(a.footprint?.width||1)&&p.y<a.y+(a.footprint?.height||1));}
function cells(s){return Array.from({length:s.width*s.height},(_,i)=>({x:i%s.width,y:Math.floor(i/s.width)}));}
// Eight one-cell-wide rays, from the fixed warning center to the board edges.
const SWORD_DIRECTIONS=Object.freeze([[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]].map(([x,y])=>Object.freeze({x,y})));
function swordRays(s,center,view=null){
 const rays=SWORD_DIRECTIONS.map((direction,index)=>{
   const cells=[point(center)];let n=1;
   while(inside(s,{x:center.x+direction.x*n,y:center.y+direction.y*n})){
     cells.push({x:center.x+direction.x*n,y:center.y+direction.y*n});n++;
   }
   return {index,direction,cells,center:point(center),edge:n};
 });
 // Equal travel distances keep the original center-crossing rhythm. Include the
 // visible canvas as well as the board, with enough margin for the blade and wake.
 const reach=ray=>{
   if(!view)return ray.edge;
   const d=ray.direction;
   const x=d.x>0?view.right-center.x:d.x<0?center.x-view.left:Infinity;
   const y=d.y>0?view.bottom-center.y:d.y<0?center.y-view.top:Infinity;
   const v=Math.min(x,y);return Math.max(ray.edge,Number.isFinite(v)?v:0);
 };
 const distance=Math.ceil(Math.max(...rays.map(reach)))+3;
 return rays.map(ray=>({...ray,distance,
   start:{x:center.x+ray.direction.x*distance,y:center.y+ray.direction.y*distance},
   end:{x:center.x-ray.direction.x*distance,y:center.y-ray.direction.y*distance}
 }));
}
function warningCells(s,p){return [...new Map(swordRays(s,p).flatMap(ray=>ray.cells).map(q=>[key(q),q])).values()];}
function swordThreat(s,center,p){return !!center&&swordRays(s,center).some(ray=>ray.cells.some(q=>key(q)===key(p)));}
function swordFlightPose(ray,age,times=TIMES){
 const local=age-ray.index*times.swordGap;
 if(local<0||local>=2*times.swordFlight)return null;
 const k=ray.distance*(1-local/times.swordFlight);
 return {x:ray.center.x+ray.direction.x*k,y:ray.center.y+ray.direction.y*k};
}
function swordFlightEnd(times=TIMES){return 2*times.swordFlight+(SWORD_DIRECTIONS.length-1)*times.swordGap;}
function swordHitTime(s,center,p,times=TIMES,rays=swordRays(s,center)){
 if(!inside(s,p))return null;
 const x=p.x-center.x,y=p.y-center.y;
 // Signed distance along each incoming and outgoing half of the same line.
 // The earliest sword wins, including one that has already crossed the center.
 const hits=rays.flatMap(ray=>{
   const d=ray.direction;
   if(x*d.y!==y*d.x)return [];
   const k=d.x?x/d.x:y/d.y;
   return [ray.index*times.swordGap+times.swordFlight*(1-(k+.5)/ray.distance)];
 });
 return hits.length?Math.round(Math.min(...hits)):null;
}
function lethalSwordDamage(hp){return {hp:0,damage:Math.max(0,hp)};}
function candidates(s,actor){return cells(s).filter(p=>legal(s,p,actor.uid)&&key(p)!==key(actor));}
function near(s,boss,hero){return candidates(s,boss).filter(p=>square(p,hero)<=2).sort((a,b)=>Math.abs(square(a,hero)-2)-Math.abs(square(b,hero)-2)||manhattan(a,boss)-manhattan(b,boss)||a.y-b.y||a.x-b.x)[0]||point(boss);}
function front(s,boss,hero,facing){if(square(boss,hero)===1&&(!facing||key(boss)===key({x:hero.x+(facing.x||0),y:hero.y+(facing.y||0)})))return point(boss);const aim={x:hero.x+(facing?.x||0),y:hero.y+(facing?.y||0)};return candidates(s,boss).filter(p=>square(p,hero)>=1).sort((a,b)=>square(a,hero)-square(b,hero)||(facing?manhattan(a,aim)-manhattan(b,aim):0)||manhattan(a,boss)-manhattan(b,boss)||a.y-b.y||a.x-b.x)[0]||point(boss);}
function dodge(s,boss,hero,unsafe=[]){const avoid=new Set(unsafe.map(key));return candidates(s,boss).filter(p=>!avoid.has(key(p))).sort((a,b)=>square(a,boss)-square(b,boss)||Math.abs(manhattan(a,hero)-manhattan(boss,hero))-Math.abs(manhattan(b,hero)-manhattan(boss,hero))||a.y-b.y||a.x-b.x)[0]||point(boss);}
// Compute the evasive move from the accepted cast, before any cast event is published.
function planShadowDodge(s,next,boss,hero,events,target){
 const affects=e=>e.target===boss.uid||e.actor===boss.uid||e.animation?.changes?.some(c=>c.uid===boss.uid)||e.animation?.numbers?.some(n=>n.uid===boss.uid)||e.animation?.moves?.some(m=>m.uid===boss.uid);
 const struck=events.some(affects)||events.some(e=>e.animation?.kind==='cast'&&e.animation.cells?.some(c=>key(c)===key(boss)));
 if(!struck)return null;
 const unsafe=[target];
 for(const e of events){const a=e.animation;if(a?.kind==='cast'||a?.kind==='impact'){unsafe.push(...(a.cells||[]));for(const ray of a.rays||[])unsafe.push(...(ray.cells||[]));}if(e.actor===hero.uid&&e.path)unsafe.push(...e.path);}
 // Keep both the old and post-cast player position free for dash skills.
 unsafe.push(point(hero));const finalHero=next.actors.find(a=>a.uid===hero.uid);if(finalHero)unsafe.push(point(finalHero));
 const forbidden=new Set(unsafe.filter(Boolean).map(key));
 const choices=candidates(s,boss).filter(p=>legal(next,p,boss.uid)&&!forbidden.has(key(p))).sort((a,b)=>square(a,boss)-square(b,boss)||Math.abs(manhattan(a,hero)-manhattan(boss,hero))-Math.abs(manhattan(b,hero)-manhattan(boss,hero))||a.y-b.y||a.x-b.x);
 return {from:point(boss),to:choices[0]||point(boss)};
}
function protectStoryBoss(next,boss,eventIds,dest){
 const restored={...boss,...dest},i=next.actors.findIndex(a=>a.uid===boss.uid);
 if(i<0)next.actors.push(restored);else next.actors[i]=restored;
 next.events=next.events.filter(e=>eventIds.has(e.id)||(e.target!==boss.uid&&e.actor!==boss.uid));
 for(const e of next.events){if(eventIds.has(e.id)||!e.animation)continue;const a=e.animation;for(const field of ['changes','numbers','moves'])if(Array.isArray(a[field]))a[field]=a[field].filter(v=>v.uid!==boss.uid);
   // Preserve authored visual segments, rays, cells and timing for a missed cast.
   for(const segment of a.weaponTimeline?.segments||[])for(const field of ['hits','moves','changes'])if(Array.isArray(segment[field]))segment[field]=segment[field].filter(v=>v.uid!==boss.uid);
 }
 return next;
}
function knockbackDirection(hero,boss){let dx=Math.sign(hero.x-boss.x),dy=Math.sign(hero.y-boss.y);if(dx&&dy){if(Math.abs(hero.x-boss.x)>=Math.abs(hero.y-boss.y))dy=0;else dx=0;}if(!dx&&!dy)dx=1;return {x:dx,y:dy};}
function knockback(s,hero,boss,count=Infinity){const d=knockbackDirection(hero,boss),route=[point(hero)];const limit=Math.min(Math.max(s.width,s.height),Math.max(0,count));for(let i=1;i<=limit;i++){const p={x:hero.x+d.x*i,y:hero.y+d.y*i};if(!legal(s,p,hero.uid))break;route.push(p);}return route;}
function wallKnockback(s,hero,boss){const direction=knockbackDirection(hero,boss),route=knockback(s,hero,boss),end=route.at(-1),next={x:end.x+direction.x,y:end.y+direction.y};const collision=!inside(s,next)?'boundary':s.blocks.some(b=>key(b)===key(next))?'terrain':'actor';return {route,direction,end,collision,contact:{x:end.x+direction.x*.44,y:end.y+direction.y*.44}};}
// Choose a cardinal attack position first, then use that same axis for impact,
// flight, wall contact and the follow-up. Never round a diagonal attack into a straight push.
function finalStrikePlan(s,hero,boss,facing){
 const dirs=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}];
 const options=[];
 for(const direction of dirs){
   const origin={x:hero.x-direction.x,y:hero.y-direction.y};
   if(!legal(s,origin,boss.uid))continue;
   const attacker={...boss,...origin},board={...s,actors:s.actors.map(a=>a.uid===boss.uid?attacker:a)};
   const hit=wallKnockback(board,hero,attacker);
   const follow={x:hit.end.x-direction.x,y:hit.end.y-direction.y};
   options.push({origin,hit,follow,preferred:facing?direction.x===-facing.x&&direction.y===-facing.y:false,distance:manhattan(origin,boss)});
 }
 options.sort((a,b)=>Number(b.hit.route.length>1)-Number(a.hit.route.length>1)||
   Number(b.hit.collision==='boundary')-Number(a.hit.collision==='boundary')||
   b.hit.route.length-a.hit.route.length||Number(b.preferred)-Number(a.preferred)||a.distance-b.distance);
 return options[0]||null;
}
function knockbackDuration(distance){return Math.min(360,Math.max(105,Math.round(80+distance*32)));}
function knockbackProgress(p){const t=Math.max(0,Math.min(1,p));return 1.35*t-.35*t*t;}
function escapeRoute(s,actor,order=[[1,0],[-1,0],[0,1],[0,-1]]){const queue=[[point(actor)]],seen=new Set([key(actor)]);for(let i=0;i<queue.length;i++){const route=queue[i],p=route.at(-1);const exits=order.filter(([dx,dy])=>!inside(s,{x:p.x+dx,y:p.y+dy}));if(exits.length){const [dx,dy]=exits[0];return [...route,{x:p.x+dx,y:p.y+dy}];}for(const [dx,dy] of order){const q={x:p.x+dx,y:p.y+dy};if(!seen.has(key(q))&&legal(s,q,actor.uid)){seen.add(key(q));queue.push([...route,q]);}}}return [point(actor)];}
// Panic is a presentation plan. The player and terrain remain solid; a fleeing beast
// can use space another beast is vacating if its ordinary route is blocked.
function panicEscapePlans(s,monsters,total=TIMES.escape){
 const dirs=[[1,0],[0,1],[-1,0],[0,-1]],vacating=new Set(monsters.map(a=>a.uid));
 const openBoard={...s,actors:s.actors.filter(a=>!vacating.has(a.uid))};
 const used=new Map();
 return monsters.map((a,i)=>{
   const n=i%4,order=dirs.slice(n).concat(dirs.slice(0,n));
   const options=order.map((_,j)=>escapeRoute(s,a,order.slice(j).concat(order.slice(0,j)))).filter(route=>route.length>1);
   if(!options.length)for(let j=0;j<4;j++){const route=escapeRoute(openBoard,a,order.slice(j).concat(order.slice(0,j)));if(route.length>1)options.push(route);}
   const exitKey=route=>key(route.at(-1));
   options.sort((a,b)=>(a.length+1.25*(used.get(exitKey(a))||0))-(b.length+1.25*(used.get(exitKey(b))||0)));
   const route=options[0]||[point(a)],trapped=route.length===1;
   if(!trapped)used.set(exitKey(route),(used.get(exitKey(route))||0)+1);
   const start=Math.min(total*.17,75+(i*53)%135),run=Math.min(total-start-65,Math.max(300,165+(route.length-1)*88));
   return {uid:a.uid,route,trapped,start,run,phase:i*.81};
 });
}
function panicEscapePose(plan,age){
 const {route,start,run,phase,trapped}=plan,origin=route[0],clamp=v=>Math.max(0,Math.min(1,v));
 const first=route[1]||origin,dx=first.x-origin.x,dy=first.y-origin.y;
 if(age<start){
   const q=clamp(age/start),jolt=Math.sin(Math.PI*q),tremble=Math.sin(q*Math.PI*5+phase)*jolt*.055;
   return {x:origin.x,y:origin.y,dx,dy,progress:0,lift:.17*jolt,sway:tremble,scaleX:1-.11*jolt,scaleY:1+.14*jolt,opacity:1,reacting:true};
 }
 const u=clamp((age-start)/Math.max(1,run)),progress=.24*u+.76*Math.pow(u,1.55);
 if(trapped)return {...origin,dx:0,dy:0,progress,reacting:false,lift:.13*Math.sin(Math.PI*u),sway:.045*Math.sin(u*20)*Math.sin(Math.PI*u),scaleX:1,scaleY:1,opacity:1-u};
 const k=progress*(route.length-1),i=Math.min(route.length-2,Math.floor(k)),f=k-i,a=route[i],b=route[i+1];
 const gait=Math.sin((age-start)*.035+phase),stride=Math.min(1,u*5),vanish=1-clamp((progress-.82)/.18);
 return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,dx:b.x-a.x,dy:b.y-a.y,progress,reacting:false,
   lift:Math.abs(gait)*.19*stride*vanish,sway:0,scaleX:1+.09*gait*stride,scaleY:1-.09*gait*stride,opacity:vanish};
}
function damageParts(maxHp,ratio,count){return Array.from({length:count},(_,i)=>Math.round(maxHp*ratio*(i+1)/count)-Math.round(maxHp*ratio*i/count));}
function damage(hp,amount){return Math.max(1,hp-Math.max(0,amount));}
function finalHp(hp,maxHp){return Math.min(hp,Math.max(1,Math.floor(maxHp*.1)));}
function create(){return {phase:"normal",round:1,warning:null,runSpoken:false,complete:false};}
const transitions={normal:{end:"entrance"},entrance:{ready:"r2"},r2:{end:"cross"},cross:{ready:"r3"},r3:{end:"swords"},swords:{ready:"r4"},r4:{end:"final"},final:{ready:"cg"},cg:{ready:"departure"},departure:{ready:"complete"}};
function transition(st,signal){const phase=transitions[st.phase]?.[signal];if(!phase)throw Error("Invalid Moyuan transition "+st.phase+" / "+signal);const round=phase==="r2"?2:phase==="r3"?3:phase==="r4"?4:st.round;return {...st,phase,round,runSpoken:round===st.round?st.runSpoken:false,complete:phase==="complete"};}
return Object.freeze({ID,LINES,TIMES,key,point,square,manhattan,inside,legal,cells,swordRays,warningCells,swordThreat,swordFlightPose,swordFlightEnd,swordHitTime,lethalSwordDamage,near,front,dodge,planShadowDodge,protectStoryBoss,knockback,wallKnockback,finalStrikePlan,knockbackDuration,knockbackProgress,escapeRoute,panicEscapePlans,panicEscapePose,damageParts,damage,finalHp,create,transition});
});
