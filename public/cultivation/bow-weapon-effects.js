/* Bow-only Canvas presentation. No targeting, resource or damage mutation. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QABowEffects=api;
})(globalThis,()=>{
 'use strict';
 const profiles=Object.freeze({
 'bow-cloud-pierce':['pierce','#91dfff'], 'bow-cloud-retreat':['retreat','#a6e6fc'], 'bow-cloud-rain':['rain','#bcecff'],
 'bow-mountain-push':['heavy','#e8ad63'], 'bow-mountain-screen':['screen','#f4ca86'], 'bow-mountain-storm':['storm','#ffb469'],
 'bow-volley-first':['chain','#ffcf74'], 'bow-volley-second':['split','#f8df96'], 'bow-volley-ten':['volley','#ffba53'],
 'bow-star-pull':['tether','#c6a2ff'], 'bow-star-side':['orbit','#ae85f6'], 'bow-star-core':['crosswave','#c69bff'],
 'bow-trap-single':['trap','#82f1bc'], 'bow-trap-line':['line','#8ee5b3'], 'bow-trap-field':['field','#c9eb9e'],
 'bow-moon-mark':['mark','#a4d5ff'], 'bow-moon-guard':['guard','#b6dfff'], 'bow-moon-distance':['lunar','#c5e5ff']
 });
 const clamp=n=>Math.max(0,Math.min(1,n)),mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
 const center=(v,p)=>({x:v.ox+(p.x+.5)*v.cell,y:v.oy+(p.y+.5)*v.cell});
 const line=(c,a,b,w,alpha,color)=>{c.globalAlpha=clamp(alpha);c.lineWidth=Math.max(.8,w);c.strokeStyle=color;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();};
 const ring=(c,a,r,w,alpha,color,start=0,end=Math.PI*2)=>{c.globalAlpha=clamp(alpha);c.strokeStyle=color;c.lineWidth=Math.max(.8,w);c.beginPath();c.arc(a.x,a.y,Math.max(.5,r),start,end);c.stroke();};
 function arrow(c,a,b,q,ink,size,{heavy=false,moon=false,ghost=false}={}){
   const head=mix(a,b,q),len=Math.hypot(b.x-a.x,b.y-a.y)||1,dx=(b.x-a.x)/len,dy=(b.y-a.y)/len;
   const tail={x:head.x-dx*Math.min(len*q,size*(heavy?2.8:1.6)),y:head.y-dy*Math.min(len*q,size*(heavy?2.8:1.6))};
   const back={x:head.x-dx*size*(heavy?.46:.28),y:head.y-dy*size*(heavy?.46:.28)},w=size*(heavy?.19:.11);
   line(c,tail,head,size*(heavy?.16:.09),.19,ink);
   line(c,tail,head,size*.035,ghost?.55:.95,ink);
   c.globalAlpha=.95;c.fillStyle='#f4fdff';c.beginPath();c.moveTo(head.x,head.y);c.lineTo(back.x-dy*w,back.y+dx*w);c.lineTo(back.x+dy*w,back.y-dx*w);c.closePath();c.fill();
   if(moon)for(const side of [-1,1])ring(c,back,size*.22,size*.02,.78,ink,Math.atan2(dy,dx)+side*.7,Math.atan2(dy,dx)+side*.7+1.8);
 }
 function sparks(c,a,size,q,ink,count=8){
   for(let i=0;i<count;i++){const angle=i*2.39996,r=size*(.12+q*(.55+(i%3)*.17));const b={x:a.x+Math.cos(angle)*r,y:a.y+Math.sin(angle)*r};
     line(c,mix(a,b,.72),b,size*.024,(1-q)*.8,ink);}
 }
 function rune(c,a,size,alpha,ink){
   ring(c,a,size*.28,size*.025,alpha,ink);ring(c,a,size*.19,size*.015,alpha*.8,ink);
   for(let i=0;i<4;i++){const th=Math.PI/4+i*Math.PI/2;line(c,{x:a.x+Math.cos(th)*size*.14,y:a.y+Math.sin(th)*size*.14},{x:a.x+Math.cos(th)*size*.31,y:a.y+Math.sin(th)*size*.31},size*.024,alpha,ink);}
 }
 function draw(c,scene,p,v,above){
   if(scene.weaponTimeline?.segments?.some(s=>s.gravity))return false;
   const profile=profiles[scene.skill];if(!profile||scene.kind!=='cast'||!scene.weaponTimeline)return false;
   const [type,ink]=profile,size=v.cell,t=p*scene.weaponTimeline.durationMs,segments=scene.weaponTimeline.segments;
   c.save();c.lineCap='round';c.lineJoin='round';c.shadowColor=ink;c.shadowBlur=scene.reducedMotion?0:Math.min(12,size*.12);
   for(const [index,s] of segments.entries()){
     if(t<s.start||t>=s.end||!s.origin||!s.target)continue;
     const q=clamp((t-s.start)/Math.max(1,s.impact-s.start)),impact=t>=s.impact,b=clamp((t-s.impact)/Math.max(1,s.end-s.impact));
     const from=center(v,s.origin),to=center(v,s.target),cells=s.cells||[],hitCells=s.hits.map(h=>h.cell).filter(Boolean);
     const end=s.rays[0]?.cells.at(-1),rayTo=end?center(v,end):to;
     if(type==='crosswave'){
       // One simultaneous outward pulse, clipped to the exact committed cells.
       const reach=Math.max(1,...cells.map(p=>Math.max(Math.abs(p.x-s.origin.x),Math.abs(p.y-s.origin.y))));
       const front=reach*(impact?1:q);
       for(const cell of cells){
         const r=Math.max(Math.abs(cell.x-s.origin.x),Math.abs(cell.y-s.origin.y));
         const wave=Math.max(0,1-Math.abs(front-r)/1.65);
         const trail=r<=front?(impact?(1-b)*.22:.18):0;
         const a=center(v,cell);
         if(!above){c.globalAlpha=Math.min(.72,trail+wave*(impact?1-b:.9)*.5);c.fillStyle=ink;c.fillRect(a.x-size*.49,a.y-size*.49,size*.98,size*.98);}
         else if(wave>.05){c.globalAlpha=wave*(impact?1-b:.95);c.fillStyle='#ede0ff';c.fillRect(a.x-size*.46,a.y-size*.46,size*.92,size*.92);}
       }
       if(above){ring(c,from,size*(.25+q*.65),size*.055,(impact?1-b:q)*.85,ink);
         if(impact)for(const cell of hitCells.slice(0,20)){const a=center(v,cell);ring(c,a,size*(.15+b*.55),size*.04,1-b,ink);if(!scene.reducedMotion)sparks(c,a,size,b,ink,9);}}
       continue;
     }
     if(!above){
       if(['trap','line','field','guard','screen','rain','core'].includes(type)){
         for(const cell of cells){const a=center(v,cell);c.globalAlpha=(impact?1-b:q)*.10;c.fillStyle=ink;c.fillRect(a.x-size*.46,a.y-size*.46,size*.92,size*.92);
           if(['trap','line','field'].includes(type))rune(c,a,size,.6*(impact?1-b:q),ink);}
       }
       if(type==='core')for(let j=0;j<3;j++)ring(c,to,size*(.25+j*.35+(index===0?1-q:b)),size*.035,(1-b)*.55,ink,t*.012+j,t*.012+j+4.6);
       if(type==='guard')for(let j=0;j<2;j++)ring(c,from,size*(.5+j*.7+q*.65),size*.035,(1-b)*.65,ink,t*.01,t*.01+5.3);
       continue;
     }
     if(!impact){
       if(type==='rain'||type==='field'||type==='trap'){
         const points=type==='trap'?[s.target]:type==='field'?cells.filter((p,i)=>i===0||i===cells.length-1||i===4||i===cells.length-5):cells.filter((p,i)=>i%3===index%3);
         for(const cell of points.slice(0,12)){const a=center(v,cell);arrow(c,{x:a.x-size*.38,y:a.y-size*2.1},a,q,ink,size);}
       }else if(type==='guard'){if(scene.style==='bow-trigger')arrow(c,from,to,q,ink,size,{moon:true});else ring(c,from,size*(.45+q*.65),size*.075,q,ink,t*.014,t*.014+4.9);}
       else if(type==='screen'||type==='line'){for(const cell of cells.slice(0,5))arrow(c,from,center(v,cell),q,ink,size,{ghost:true});}
       else if(type==='split'||type==='volley'){
         const d={x:Math.sign(s.target.x-s.origin.x),y:Math.sign(s.target.y-s.origin.y)};
         const ends=s.rays.length?s.rays.map(r=>r.cells.at(-1)).filter(Boolean):[-1,0,1].map(k=>cells.filter(p=>{const x=p.x-s.origin.x,y=p.y-s.origin.y;return x*d.y-y*d.x===k*(x*d.x+y*d.y);}).sort((a,b)=>Math.hypot(b.x-s.origin.x,b.y-s.origin.y)-Math.hypot(a.x-s.origin.x,a.y-s.origin.y))[0]).filter(Boolean);
         for(const cell of ends)arrow(c,from,center(v,cell),q,ink,size);
       }else if(type==='core'&&index===1){ring(c,to,size*(1.9-1.65*q),size*.06,q,ink);}
       else if(!['pierce','tether'].includes(type)||s.rays.length){
         arrow(c,from,rayTo,q,ink,size,{heavy:['heavy','storm','lunar'].includes(type),moon:['mark','lunar'].includes(type),ghost:type==='pierce'});
         if(type==='storm'||type==='lunar')for(const k of [-1,1]){const a=mix(from,rayTo,q);ring(c,a,size*(.2+.15*q),size*.025,.45,ink,k*t*.016,k*t*.016+2.1);}
       }
     }else{
       for(const cell of hitCells.slice(0,20)){const a=center(v,cell);ring(c,a,size*(.12+b*.43),size*.036,(1-b)*.85,ink);
         if(!scene.reducedMotion)sparks(c,a,size,b,ink,type==='heavy'||type==='lunar'?12:6);}
       if(['tether','orbit','core','retreat','heavy','storm'].includes(type))for(const m of s.moves){
         const a=center(v,m.path[0]),z=center(v,m.path.at(-1)),head=mix(a,z,b);
         line(c,a,head,size*.09,(1-b)*.35,ink);line(c,head,z,size*.025,(1-b)*.85,ink);
         if(type==='orbit'||type==='core')ring(c,head,size*.37,size*.035,(1-b)*.8,ink,t*.017,t*.017+4.5);
       }
       if(type==='mark')for(const cell of hitCells){const a=center(v,cell);ring(c,{x:a.x,y:a.y-size*.45},size*.21,size*.055,1-b,ink,.5,5);}
       if(type==='core'&&index===1||type==='lunar'||type==='storm')ring(c,to,size*(.25+b*1.05),size*.065,(1-b)*.8,ink);
       if(type==='trap'||type==='field'||type==='line')for(const cell of cells.slice(0,25))rune(c,center(v,cell),size,1-b,ink);
     }
   }
   c.restore();return true;
 }
 function drawZones(c,state,actors,v,now=0,reduced=false){
   if(!state)return;
   c.save();const size=v.cell,phase=reduced?.7:.58+.14*Math.sin(now/260);
   for(const z of state.zones||[]){
     const owner=actors.find(a=>a.uid===z.owner);if(!owner||owner.hp===0)continue;
     const ink=z.type==='guard'?'#a5d8ff':'#8ee6ad';
     if(z.type==='guard'){
       const a=center(v,owner.position||owner);ring(c,a,size*1.85,size*.032,phase,ink);ring(c,a,size*1.62,size*.017,phase*.7,ink);
       const pos=owner.position||owner;for(let y=pos.y-2;y<=pos.y+2;y++)for(let x=pos.x-2;x<=pos.x+2;x++){if(x<0||y<0||x>=v.width||y>=v.height||Math.max(Math.abs(x-pos.x),Math.abs(y-pos.y))!==2)continue;const p=center(v,{x,y});c.globalAlpha=.12;c.fillStyle=ink;c.fillRect(p.x-size*.46,p.y-size*.46,size*.92,size*.92);}
       continue;
     }
     for(const cell of z.cells){const a=center(v,cell);c.globalAlpha=.10;c.fillStyle=ink;c.fillRect(a.x-size*.46,a.y-size*.46,size*.92,size*.92);rune(c,a,size,phase,ink);}
   }
   for(const mark of state.marks||[]){
     const target=actors.find(a=>a.uid===mark.target);if(!target||target.hp===0)continue;
     const a=center(v,target.position||target);ring(c,{x:a.x,y:a.y-size*.47},size*.15,size*.045,.9,'#c5e5ff',.65,5.55);
   }
   c.restore();
 }
 return Object.freeze({profiles,draw,drawZones});
});
