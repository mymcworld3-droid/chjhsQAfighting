// Moyuan: a sword-cut spatial rift. Presentation only; no terrain or combat mutation.
const clamp=v=>Math.max(0,Math.min(1,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const rgba=(rgb,a)=>'rgba('+rgb+','+clamp(a)+')';
const tau=Math.PI*2;
// A short cut, then a single fast step; the rest of the original scene is aftermath.
export const entranceTiming=times=>({
  cut:Math.round(times.entrance*.14),
  step:Math.round(times.entrance*.35),
  settle:Math.round(times.entrance*.52)
});
export function entrancePose(age,times,cell,at,reduced=false){
  const timing=entranceTiming(times),p=clamp(age/times.entrance),landed=age>=timing.settle;
  const after=Math.max(0,age-timing.settle);
  const fade=1-clamp((age-times.entrance-times.smokeSpread)/times.smokeFade);
  const cut=smooth(age/timing.cut);
  const open=smooth((age-timing.cut)/(timing.step-timing.cut))*(1-smooth(after/(times.smokeSpread*.8)));
  const reveal=smooth((age-timing.step)/((timing.settle-timing.step)*.45));
  const progress=clamp((age-timing.step)/(timing.settle-timing.step));
  const step=1-Math.pow(1-progress,3);
  return {p,landed,after,fade,cut,open:reduced?0:open,reveal,
    offsetX:reduced?0:cell*.55*(1-step),offsetY:reduced||landed?0:-cell*.28*(1-step),
    seal:1-smooth(after/(times.smokeSpread*.95)),burst:smooth(after/times.smokeSpread)};
}
function mist(ctx,x,y,rx,ry,a){
  if(a<=0||rx<=0||ry<=0)return;
  ctx.save();ctx.translate(x,y);ctx.scale(1,ry/rx);
  const g=ctx.createRadialGradient(0,0,0,0,0,rx);
  g.addColorStop(0,rgba('15,12,20',a));g.addColorStop(.48,rgba('69,62,78',a*.64));g.addColorStop(1,rgba('98,91,108',0));
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,rx,0,tau);ctx.fill();ctx.restore();
}
// Irregular tapered crack, deliberately unlike a circular teleport gate.
const teeth=[0,-.09,.13,-.12,.08,-.15,.10,-.05,0];
function edge(i,side,length,width){
 const u=i/(teeth.length-1),taper=Math.pow(Math.sin(Math.PI*u),.72);
 return {x:(u-.5)*length,y:teeth[i]*length*.28+side*width*taper*(.75+.23*Math.sin(i*4.1+side))};
}
function strokeCrack(ctx,length,width,side,color,weight){
 ctx.beginPath();for(let i=0;i<teeth.length;i++){const q=edge(i,side,length,width);if(!i)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);}
 ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.lineJoin='miter';ctx.stroke();
}
function rift(ctx,x,y,c,pose){
 const {cut,open,p,seal,landed}=pose;
 const length=c*2.9*Math.max(.03,cut)*seal;
 const width=c*.46*open;
 if(length<.5||seal<=0)return;
 ctx.save();ctx.translate(x,y);ctx.rotate(-1.02);
 if(open>.005){
   ctx.beginPath();
   for(let i=0;i<teeth.length;i++){const q=edge(i,1,length,width);if(!i)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);}
   for(let i=teeth.length-1;i>=0;i--){const q=edge(i,-1,length,width);ctx.lineTo(q.x,q.y);}
   ctx.closePath();
   const g=ctx.createLinearGradient(0,-width,0,width);
   g.addColorStop(0,'#34202d');g.addColorStop(.28,'#100b15');g.addColorStop(.5,'#030207');g.addColorStop(.75,'#100b15');g.addColorStop(1,'#34202d');
   ctx.fillStyle=g;ctx.fill();
 }
 const intensity=seal*(.65+.35*Math.sin(Math.PI*p));
 for(const side of [-1,1]){
   strokeCrack(ctx,length,width,side,rgba('37,18,33',intensity*.9),c*.11);
   strokeCrack(ctx,length,width,side,rgba('132,52,73',intensity*.85),Math.max(1,c*.042));
   strokeCrack(ctx,length,width,side,rgba('211,190,202',intensity*.95),Math.max(.7,c*.014));
 }
 // Smaller broken spatial fractures branch outward from the cut.
 if(!landed||seal>.18)for(let i=1;i<teeth.length-1;i+=2){
   const side=i%4===1?1:-1,q=edge(i,side,length,width),reach=c*(.15+.22*open)*seal;
   ctx.strokeStyle=rgba('177,116,139',intensity*.65);ctx.lineWidth=Math.max(.7,c*.012);
   ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+reach*.34,q.y+side*reach*.54);ctx.lineTo(q.x+reach*.1,q.y+side*reach);ctx.stroke();
 }
 ctx.restore();
}
function fragments(ctx,x,y,c,pose){
 const {p,open,after,fade,burst,landed}=pose;
 const a=landed?fade:open;
 if(a<=0)return;
 for(let i=0;i<22;i++){
   const angle=i*2.399,dist=c*(.38+.12*(i%5)+1.30*burst);
   const px=x+Math.cos(angle)*dist,py=y+Math.sin(angle)*dist*.73-c*.20;
   const size=c*(.035+.024*(i%3))*(1-.55*burst);
   ctx.save();ctx.translate(px,py);ctx.rotate(angle+p*1.4+after*.001);
   ctx.fillStyle=rgba(i%3===0?'195,160,179':'50,29,44',a*(.8-.3*burst));
   ctx.beginPath();ctx.moveTo(0,-size*1.8);ctx.lineTo(size,0);ctx.lineTo(0,size);ctx.lineTo(-size*.5,0);ctx.closePath();ctx.fill();ctx.restore();
 }
}
export function drawMoyuanEntrance(ctx,{at,cell:c,age,times,sprite,actorPlaced=false,reduced=false,viewport}){
 if(!Number.isFinite(c)||c<=0||age<0)return;
 const pose=entrancePose(age,times,c,at,reduced);
 if(pose.fade<=0)return;
 const {p,landed,after,fade,open,reveal,offsetX,offsetY,seal,burst}=pose;
 const x=at.x,y=at.y,ground=y+c*.20,rx=x+c*.42,ry=y-c*.48;
 ctx.save();
 if(!reduced){
   // Darken the surroundings only while the cut opens; no white flash or strobe.
   if(viewport?.width>0&&viewport?.height>0){
     const gloom=(landed?seal:smooth(p/.28))*.23;
     ctx.fillStyle=rgba('9,6,13',gloom);ctx.fillRect(0,0,viewport.width,viewport.height);
   }
   mist(ctx,rx,ry,c*(.6+.75*open),c*(.5+.65*open),Math.max(open*.62,seal*.10*p));
   rift(ctx,rx,ry,c,pose);
   fragments(ctx,rx,ry,c,pose);
   // A thin slashing trail cuts the rift open, then is absorbed into its edges.
   if(p<.38&&p>0){
     const q=1-smooth(p/.38);ctx.save();ctx.translate(rx,ry);ctx.rotate(-1.02);
     ctx.strokeStyle=rgba('216,204,216',q*.85);ctx.lineWidth=Math.max(1,c*.025);
     ctx.beginPath();ctx.moveTo(-c*1.55,0);ctx.lineTo(-c*1.55+c*3.1*pose.cut,0);ctx.stroke();ctx.restore();
   }
 }
 // The existing battle sprite steps out of the torn space, not from above.
 // After the actor is placed, only the real board renderer draws it.
 if(!actorPlaced&&reveal>0&&sprite?.complete&&sprite.naturalWidth>0){
   ctx.save();ctx.globalAlpha=reveal;
   const size=c*1.18;ctx.drawImage(sprite,x+offsetX-size/2,y+offsetY-size*.7,size,size);ctx.restore();
 }
 if(!landed&&!reduced&&open>0){
   for(let i=0;i<5;i++){
     const a=i*2.399+p*3.5;
     mist(ctx,rx+Math.cos(a)*c*.3,ry+Math.sin(a)*c*.48,c*.34,c*.18,open*.31);
   }
 }
 if(landed){
   // Collapse the seam and release a short ground-level wave of dark qi.
   if(!reduced){
     const energy=(1-burst)*fade;
     for(let k=0;k<2;k++){
       const r=c*(.40+1.34*burst-.12*k);
       ctx.strokeStyle=rgba(k?'88,44,65':'173,147,165',energy*.66);ctx.lineWidth=Math.max(1,c*.018);
       ctx.beginPath();ctx.ellipse(x,ground,r,r*.34,0,k*.7,Math.PI*1.75+k*.7);ctx.stroke();
     }
     for(let i=0;i<12;i++){
       const a=i*2.399,dist=c*(.32+1.20*burst);
       mist(ctx,x+Math.cos(a)*dist,ground+Math.sin(a)*dist*.42,c*(.23+.22*burst),c*.16,fade*.40);
     }
   }
   mist(ctx,x,ground,c*(.5+.35*burst),c*.20,fade*.46);
 }
 ctx.restore();
}
