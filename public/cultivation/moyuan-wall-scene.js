// Female wall confrontation: a local, layered CG using the canonical portraits.
// Render once to a still image; the existing story CG player handles zoom and dialogue.
export const FEMALE_WALL_ASSETS=Object.freeze({female:'./assets/story/characters/player-female-determined.png',moyuan:'./assets/story/characters/moyuan.webp'});
export function composeFemaleWallCG(canvas,hero,boss){
 const w=1280,h=800;canvas.width=w;canvas.height=h;const g=canvas.getContext('2d');
 const gradient=(x0,y0,x1,y1,stops)=>{const a=g.createLinearGradient(x0,y0,x1,y1);for(const [p,c] of stops)a.addColorStop(p,c);return a;};
 g.fillStyle=gradient(0,0,w,h,[[0,'#141a20'],[.55,'#27292e'],[1,'#0b0c13']]);g.fillRect(0,0,w,h);
 // The right-hand stone wall is viewed in perspective; all geometry stays behind the portraits.
 g.save();g.beginPath();g.moveTo(846,0);g.lineTo(w,0);g.lineTo(w,h);g.lineTo(746,h);g.closePath();g.clip();
 g.fillStyle=gradient(746,0,w,0,[[0,'#686768'],[.32,'#424348'],[1,'#1b1e23']]);g.fillRect(740,0,540,h);
 for(let row=-1;row<9;row++){
   const y=row*108+25;g.strokeStyle='#171a20';g.lineWidth=5;g.beginPath();g.moveTo(740,y+40);g.lineTo(w,y-20);g.stroke();
   for(let col=0;col<4;col++){const x=760+col*170+(row%2?83:0);g.strokeStyle='#24252c';g.lineWidth=3;g.beginPath();g.moveTo(x,y+40);g.lineTo(x-12,y+140);g.stroke();}
 }
 for(let i=0;i<130;i++){const x=750+((i*173)%530),y=(i*97)%800;g.fillStyle=i%3?'#17192138':'#aaa29a19';g.fillRect(x,y,5+i%17,1+i%4);}
 g.restore();
 // Wall-contact fractures and suspended dust, kept clear of the character's face.
 g.strokeStyle='#242129';g.lineWidth=4;for(let i=0;i<7;i++){const a=-1.4+i*.53;g.beginPath();g.moveTo(950,410);g.lineTo(950+Math.cos(a)*67,410+Math.sin(a)*67);g.lineTo(950+Math.cos(a+.12)*134,410+Math.sin(a+.12)*134);g.stroke();}
 const halo=g.createRadialGradient(860,390,15,860,390,390);halo.addColorStop(0,'#b3a58f28');halo.addColorStop(1,'#b3a58f00');g.fillStyle=halo;g.fillRect(400,0,880,h);
 const portrait=(im,x,y,bw,bh)=>{const scale=Math.min(bw/im.naturalWidth,bh/im.naturalHeight),iw=im.naturalWidth*scale,ih=im.naturalHeight*scale;g.drawImage(im,x+(bw-iw)/2,y+(bh-ih),iw,ih);};
 g.save();g.shadowColor='#08090e';g.shadowBlur=25;g.shadowOffsetX=16;portrait(hero,590,50,640,810);g.restore();
 g.save();g.shadowColor='#030307';g.shadowBlur=24;portrait(boss,-65,20,820,880);g.restore();
 // Dark qi frames the confrontation without covering either face.
 for(let i=0;i<18;i++){const x=(i*127)%1280,y=570+(i*67)%230,r=45+(i%5)*17;const mist=g.createRadialGradient(x,y,0,x,y,r);mist.addColorStop(0,'#07060db0');mist.addColorStop(1,'#07060d00');g.fillStyle=mist;g.fillRect(x-r,y-r,r*2,r*2);}
 const vignette=g.createRadialGradient(w*.55,h*.42,240,w*.55,h*.42,780);vignette.addColorStop(0,'#03040a00');vignette.addColorStop(1,'#03040acd');g.fillStyle=vignette;g.fillRect(0,0,w,h);
 return canvas.toDataURL('image/png');
}
