// Visual-only Moyuan arrival. All distances are relative to a tactical cell.
const clamp=v=>Math.max(0,Math.min(1,v));
const tau=Math.PI*2;
const rgba=(rgb,a)=>'rgba('+rgb+','+clamp(a)+')';
const ease=v=>1-Math.pow(1-clamp(v),3);
export function entrancePose(age,times,cell,at,reduced=false){
  const p=clamp(age/times.entrance),landed=age>=times.entrance;
  const after=Math.max(0,age-times.entrance),spread=clamp(after/times.smokeSpread);
  const fade=1-clamp((after-times.smokeSpread)/times.smokeFade);
  // Descend from above the visible board, accelerate, then brake into the landing.
  const travel=p<.78 ? .86*Math.pow(p/.78,1.65) : .86+.14*ease((p-.78)/.22);
  const height=(Math.max(at.y+cell*.9,cell*3.2))*(1-travel);
  return {p,landed,after,spread,fade,height:reduced?0:height,reveal:reduced?1:ease((p-.08)/.34)};
}
function fog(ctx,x,y,rx,ry,alpha){
  if(alpha<=0||rx<=0||ry<=0)return;
  ctx.save();ctx.translate(x,y);ctx.scale(1,ry/rx);
  const g=ctx.createRadialGradient(0,0,0,0,0,rx);
  g.addColorStop(0,rgba('28,26,34',alpha*.88));
  g.addColorStop(.4,rgba('100,98,110',alpha*.66));
  g.addColorStop(.74,rgba('175,174,184',alpha*.27));
  g.addColorStop(1,rgba('180,180,192',0));
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,rx,0,tau);ctx.fill();ctx.restore();
}
function arc(ctx,x,y,rx,ry,start,end,color,width){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,start,end);ctx.stroke();
}
export function drawMoyuanEntrance(ctx,{at,cell:c,age,times,sprite,actorPlaced=false,reduced=false}){
  if(!Number.isFinite(c)||c<=0||age<0)return;
  const {p,landed,after,spread,fade,height,reveal}=entrancePose(age,times,c,at,reduced);
  if(fade<=0)return;
  const ground=at.y+c*.20,x=at.x,y=at.y-height;
  ctx.save();
  if(!landed){
    // A grounded shadow of gathered qi, not an attack indicator or targeting rune.
    const focus=ease(p*1.8);
    fog(ctx,x,ground,c*(.42+.35*focus),c*.21,.44*focus);
    if(!reduced){
      for(let i=0;i<3;i++){
        const a=p*3.8+i*tau/3;
        arc(ctx,x,ground,c*(.52+.23*focus),c*.17,a,a+1.5,rgba('190,184,198',.35*focus),Math.max(1,c*.018));
      }
      // Long ink-like wind ribbons corkscrew down from the sky behind the descending figure.
      for(let i=0;i<5;i++){
        const a=i*tau/5+p*6.2, length=c*(1.25+.25*(i%3));
        ctx.beginPath();
        for(let j=0;j<=24;j++){
          const u=j/24,theta=a+u*4.4,r=c*(.35+.20*u)*(1-.35*p);
          const px=x+Math.sin(theta)*r,py=y-u*length;
          if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
        }
        ctx.lineCap='round';ctx.lineJoin='round';
        ctx.strokeStyle=rgba('47,44,53',.52*reveal);ctx.lineWidth=c*.15;ctx.stroke();
        ctx.strokeStyle=rgba('185,181,194',.49*reveal);ctx.lineWidth=Math.max(1,c*.023);ctx.stroke();
      }
      for(let i=0;i<12;i++){
        const u=(i+1)/13,a=i*2.399+p*5;
        fog(ctx,x+Math.sin(a)*c*(.18+.21*u),y-c*u*1.7,c*(.24+.15*u),c*(.28+.2*u),reveal*(.48-.21*u));
      }
    }
  }
  // Draw the actual sprite in midair. Once the real board actor is committed,
  // the renderer takes over; there is never a second standing copy.
  if(!actorPlaced&&sprite?.complete&&sprite.naturalWidth>0){
    ctx.save();ctx.globalAlpha=reveal;
    const size=c*1.18;ctx.drawImage(sprite,x-size/2,y-size*.7,size,size);ctx.restore();
  }
  if(!landed&&!reduced){
    // Foreground cloud strands partly veil the lower robe and trail behind it.
    for(let i=0;i<4;i++){
      const a=i*2.399+p*7;
      fog(ctx,x+Math.cos(a)*c*.26,y+c*.16+Math.sin(a)*c*.12,c*.35,c*.23,.46*reveal);
    }
    for(let i=0;i<16;i++){
      const u=(i+1)/17,a=i*2.399+p*4.5,px=x+Math.sin(a)*c*(.32+.22*u),py=y-u*c*1.8;
      ctx.fillStyle=rgba('208,201,215',.62*reveal*(1-u*.65));ctx.beginPath();ctx.ellipse(px,py,Math.max(.7,c*.012),c*(.025+.025*u),0,0,tau);ctx.fill();
    }
  }
  if(landed){
    const burst=ease(spread);
    const radius=c*(.35+1.35*burst+.16*clamp(after/(times.smokeSpread+times.smokeFade)));
    const energy=(1-spread)*fade;
    if(!reduced){
      // A low, silver-grey wave follows the ground, then breaks into drifting wisps.
      for(let i=0;i<3;i++){
        const r=Math.max(c*.12,radius-c*.19*i);
        arc(ctx,x,ground,r,r*.42,i*.85,i*.85+Math.PI*1.55,rgba('198,192,205',energy*(.68-.15*i)),Math.max(1,c*(.026-.005*i)));
      }
      for(let i=0;i<18;i++){
        const a=i*2.399,variation=.77+.22*Math.sin(i*3.7);
        const r=radius*variation;
        const px=x+Math.cos(a)*r,py=ground+Math.sin(a)*r*.48;
        fog(ctx,px,py,c*(.28+.25*burst),c*(.16+.16*burst),fade*(.62-.25*spread));
        if(energy>.01){
          ctx.strokeStyle=rgba('193,188,200',energy*.48);ctx.lineWidth=Math.max(1,c*.014);ctx.beginPath();
          ctx.moveTo(x+Math.cos(a)*r*.69,ground+Math.sin(a)*r*.34);
          ctx.quadraticCurveTo(px,py-c*.16,px+Math.cos(a)*c*.19,py);ctx.stroke();
        }
      }
    }
    fog(ctx,x,ground,c*(.55+.28*burst),c*.27,fade*.48);
    for(let i=0;i<6;i++){
      const a=i*2.399+after*.0018;
      fog(ctx,x+Math.cos(a)*c*(.28+.33*burst),ground-c*.12+Math.sin(a)*c*.20,c*.34,c*.24,fade*(.37-.12*spread));
    }
  }
  ctx.restore();
}
