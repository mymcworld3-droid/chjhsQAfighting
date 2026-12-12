/* Canvas effects for the equipped manuals. The battlefield rules supply all
   cells, rays and movement; these drawings never decide damage or targeting. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QATacticalSkillEffects=api;
})(globalThis,()=>{
  'use strict';
  const manuals=()=>typeof module==='object'&&module.exports
    ?require('./manual-rules.js'):globalThis.QAManuals;
  const animation=()=>typeof module==='object'&&module.exports
    ?require('./tactical-animation.js'):globalThis.QATacticalAnimation;
  const rules=()=>typeof module==='object'&&module.exports
    ?require('./tactical-rules.js'):globalThis.QATactical;
  const moves=new Set([
    'wind-slash','wind-step','wind-thousand','flight-summon','sky-cloud','sky-sever','qingyun-return-wind',
    'rock-fist','rock-quake','rock-break','dragon-guard','dragon-roar','tiger-step','tiger-throw',
    'peak-sword-line','peak-sword-sweep','peak-sword-thrust','peak-sword-rain','wild-charge','wild-charge-wall','wild-shock','wild-echo','vine-command','vine-root','vine-flank'
  ]);
  const heavyMoves=new Set(['rock-fist','rock-quake','rock-break','dragon-guard','tiger-step','tiger-throw','wind-thousand','sky-sever']);
  const clamp=n=>Math.max(0,Math.min(1,n));
  const phase=(p,start,end)=>clamp((p-start)/(end-start));
  const pulse=p=>Math.sin(Math.PI*clamp(p));
  const point=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  function moveFor(skill){
    const move=manuals()?.BY_SKILL?.[skill]?.moveId||skill;
    return moves.has(move)?move:null;
  }
  // Keep the original weapon brush, including its golden fist polygon.
  const legacyMoves=new Set(['wind-slash','wind-step','wind-thousand','flight-summon','sky-cloud','sky-sever',
    'rock-fist','rock-quake','rock-break','dragon-guard','dragon-roar','tiger-step','tiger-throw']);
  function isLegacySkill(id){return legacyMoves.has(moveFor(id));}
  // Mixed V2 mirror casts retain their authoritative clock and motion. Only
  // the body artwork is delegated to V1; the shadow remains a V2 effect.
  function drawLegacySegment(ctx,scene,segment,timeline,view,above){
    if(!isLegacySkill(scene.skill)||!segment.mirror||segment.mirrorAvatar||segment.mirrorSuppressed||
      !segment.origin||!segment.cells?.length)return false;
    const move=moveFor(scene.skill),origin=segment.origin,cells=segment.cells;
    const bodies=timeline.segments.filter(s=>s.mirror&&!s.mirrorAvatar);
    const index=bodies.findIndex(s=>s.start===segment.start&&s.impact===segment.impact);
    const dx=cells.reduce((sum,p)=>sum+p.x-origin.x,0),dy=cells.reduce((sum,p)=>sum+p.y-origin.y,0);
    const axisX=Math.abs(dx)>=Math.abs(dy)?Math.sign(dx):0,axisY=axisX?0:Math.sign(dy);
    const centered=cells.filter(p=>axisX?p.y===origin.y&&Math.sign(p.x-origin.x)===axisX:axisY?p.x===origin.x&&Math.sign(p.y-origin.y)===axisY:false);
    const target=centered.at(-1)||segment.target||cells[0];
    const hitIds=new Set(segment.hits.map(h=>h.uid));
    const moves=segment.moves.filter(m=>m.uid===scene.actor||hitIds.has(m.uid)).map(m=>({...m,
      timing:m.uid===scene.actor&&move==='dragon-guard'?'chain-advance':move==='tiger-throw'?'manual-throw':'push'}));
    const before=(scene.before||[]).map(a=>{
      const path=moves.find(m=>m.uid===a.uid)?.path,contact=segment.hits.find(h=>h.uid===a.uid)?.cell;
      return {...a,...(a.uid===scene.actor?origin:path?.[0]||contact||{})};
    });
    const impactStart=move==='dragon-guard'?.15:move==='tiger-throw'?.72:move==='rock-fist'?.46:move==='rock-quake'||move==='tiger-step'?.32:.40;
    const beat={...scene,weaponTimeline:undefined,kind:'cast',origin,target,cells,moves,before,
      numbers:segment.hits,parallelImpact:segment.hits.length>0,impactStart,
      step:index+1,throwImpact:move==='tiger-throw',legacyBeatIndex:move==='tiger-step'?index:undefined};
    const at=move==='tiger-step'?animation().strikeTime(beat,index):impactStart;
    const start=move==='tiger-step'?Math.max(0,at-.15):0,end=move==='tiger-step'?Math.min(1,at+.15):1;
    const p=segment.impactProgress<0?start+(at-start)*segment.travel:at+(end-at)*segment.impactProgress;
    return drawLegacy(ctx,beat,p,view,above);
  }
  const vineMoves=new Set(['vine-command','vine-root','vine-flank']);
  // The warning snapshot is the only geometry source. Clip even the bright
  // release to committed tiles; no synthetic target, particles or hit cells.
  function drawVine(c,scene,progress,view,above){
    if(scene.kind!=='cast'||!vineMoves.has(scene.skill))return false;
    const {ox,oy,cell:s,width,height}=view,p=clamp(progress);
    const cells=[...new Map((scene.cells||[]).filter(q=>Number.isInteger(q.x)&&Number.isInteger(q.y)&&q.x>=0&&q.y>=0&&q.x<width&&q.y<height).map(q=>[q.x+','+q.y,q])).values()];
    if(!cells.length||p<=0||p>=1)return true;
    const contact=scene.impactStart??({'vine-command':.48,'vine-root':.42,'vine-flank':.32}[scene.skill]);
    const rise=clamp(p/contact),fade=1-clamp((p-contact)/(1-contact)),energy=Math.min(rise,fade);
    const light=scene.skill==='vine-flank'?'#d9fbe7':scene.skill==='vine-command'?'#d2efa2':'#a5e57b';
    const compact=scene.compactEffects||scene.reducedMotion||s<24||width*height>400;
    c.save();c.beginPath();for(const q of cells)c.rect(ox+q.x*s,oy+q.y*s,s,s);c.clip();
    c.lineCap='round';c.lineJoin='round';c.shadowBlur=0;
    for(const q of cells){
      const x=ox+(q.x+.5)*s,y=oy+(q.y+.5)*s;
      if(!above){
        c.globalAlpha=.20*energy;c.fillStyle='#427e43';c.fillRect(x-s*.49,y-s*.49,s*.98,s*.98);
        c.globalAlpha=.7*energy;c.strokeStyle=light;c.lineWidth=Math.max(1,s*.035);
        c.beginPath();c.ellipse(x,y,s*(.17+.23*rise),s*(.10+.18*rise),0,0,Math.PI*2);c.stroke();
        continue;
      }
      if(scene.skill==='vine-command'){
        // Converging jade sigil and four coiling spokes in each threatened tile.
        c.globalAlpha=.85*energy;c.strokeStyle=light;c.lineWidth=Math.max(1,s*.035);
        for(let i=0;i<(compact?2:4);i++){const a=i*Math.PI/(compact?1:2)+.5*(1-rise);
          c.beginPath();c.arc(x,y,s*(.22+.15*rise),a,a+1.1);c.stroke();}
        c.beginPath();c.moveTo(x-s*.23*rise,y);c.lineTo(x,y-s*.23*rise);c.lineTo(x+s*.23*rise,y);c.lineTo(x,y+s*.23*rise);c.closePath();c.stroke();
      }else if(scene.skill==='vine-root'){
        // Roots rise out of the marked ground and curl inward, then recede.
        for(const flip of [-1,1]){
          c.globalAlpha=.85*energy;c.strokeStyle='#315a35';c.lineWidth=Math.max(2,s*.12);
          c.beginPath();c.moveTo(x+flip*s*.36,y+s*.35);
          c.quadraticCurveTo(x+flip*s*.04,y+s*.18,x+flip*s*.17,y-s*.39*rise);c.stroke();
          c.globalAlpha=.9*energy;c.strokeStyle=light;c.lineWidth=Math.max(1,s*.028);c.stroke();
          if(!compact){c.fillStyle='#83c56d';c.beginPath();c.ellipse(x+flip*s*.17,y-s*.18*rise,s*.09,s*.045,flip*.6,0,Math.PI*2);c.fill();}
        }
      }else{
        // Claw streaks have no fictional leap/position change. Actual pursuit
        // is replayed separately from the committed movement event.
        const o=scene.origin||q,a=Math.atan2(q.y-o.y,q.x-o.x);
        c.save();c.translate(x,y);c.rotate(a);
        for(let i=0;i<(compact?2:3);i++){
          const off=(i-1)*s*.13;
          c.globalAlpha=.9*energy;c.strokeStyle=light;c.lineWidth=Math.max(1,s*.045);
          c.beginPath();c.moveTo(-s*.34,off+s*.13);c.quadraticCurveTo(0,off-s*.18,s*.34*rise,off-s*.12);c.stroke();
        }c.restore();
      }
      // A short contact ring on the affected tile, including misses; actual
      // victim flashes/HP/numbers come only from the damage event.
      if(p>=contact){const q=clamp((p-contact)/.28);c.globalAlpha=(1-q)*.9;c.strokeStyle='#efffe1';c.lineWidth=Math.max(1,s*.045);
        c.beginPath();c.ellipse(x,y,s*(.15+.29*q),s*(.11+.22*q),0,0,Math.PI*2);c.stroke();}
    }
    c.restore();return true;
  }
  const founderSkills=new Set(['qingyun-cut-cloud','qingyun-return-wind','qingyun-open-sky']);
  // A founder sword is a continuous ribbon of sword energy, not a collection
  // of tile decorations. All attack endpoints come from the committed cast.
  function drawFounder(c,scene,p,v,above){
    if(scene.kind!=='cast'||!founderSkills.has(scene.skill))return false;
    const size=v.cell,compact=scene.reducedMotion||scene.compactEffects;
    const origin=scene.origin||scene.before?.find(a=>a.uid===scene.actor);
    const cells=(scene.cells||[]).filter(z=>Number.isFinite(z.x)&&Number.isFinite(z.y));
    if(!origin||!cells.length||!Number.isFinite(size)||size<=0)return true;
    const at=z=>({x:v.ox+(z.x+.5)*size,y:v.oy+(z.y+.5)*size});
    const a=at(origin),end=at(cells.reduce((best,z)=>Math.hypot(z.x-origin.x,z.y-origin.y)>Math.hypot(best.x-origin.x,best.y-origin.y)?z:best,cells[0]));
    const len=Math.hypot(end.x-a.x,end.y-a.y);if(len<1)return true;
    const u={x:(end.x-a.x)/len,y:(end.y-a.y)/len},n={x:-u.y,y:u.x},range=len/size+.42;
    const pt=(x,y)=>({x:a.x+size*(u.x*x+n.x*y),y:a.y+size*(u.y*x+n.y*y)});
    const ultimate=scene.skill==='qingyun-open-sky',retreat=scene.skill==='qingyun-return-wind';
    const contact=Math.max(.1,Math.min(.85,scene.impactStart??.4)),travel=clamp((p-contact*.40)/(contact*.60)),charge=clamp(p/(contact*.55));
    const b=clamp((p-contact)/(1-contact)),hit=p>=contact,fade=hit?(1-b)**1.4:1;
    const peak=hit?fade:Math.sin(travel*Math.PI/2),tip=range*(1-(1-travel)**2);
    const green='#58c6ac',jade='#c3ffdf',gold='#f7d68b',white='#ffffec',deep='#226b70';
    const line=(pts,color,width,alpha)=>{if(pts.length<2||alpha<=0)return;c.globalAlpha=clamp(alpha);c.strokeStyle=color;c.lineWidth=Math.max(.8,size*width);c.beginPath();pts.forEach((z,i)=>i?c.lineTo(z.x,z.y):c.moveTo(z.x,z.y));c.stroke();};
    const light=(z,r,alpha)=>{if(alpha<=0)return;const g=c.createRadialGradient(z.x,z.y,0,z.x,z.y,Math.max(1,size*r));g.addColorStop(0,white);g.addColorStop(.23,gold);g.addColorStop(.55,'#7ee8bd88');g.addColorStop(1,'#377d7500');c.globalAlpha=clamp(alpha);c.fillStyle=g;c.beginPath();c.arc(z.x,z.y,Math.max(1,size*r),0,Math.PI*2);c.fill();};
    const arc=(z,r,aspect,angle,alpha,ink=gold,width=.025)=>{if(alpha<=0)return;c.globalAlpha=clamp(alpha);c.strokeStyle=ink;c.lineWidth=Math.max(.8,size*width);c.beginPath();c.ellipse(z.x,z.y,size*r,size*r*aspect,angle,0,Math.PI*2);c.stroke();};
    const blade=(start,finish,width,alpha,curve=0)=>{
      if(finish-start<.015||alpha<=0)return;const A=pt(start,0),B=pt(finish,0),mid=(start+finish)/2;
      const g=c.createLinearGradient(A.x,A.y,B.x,B.y);
      g.addColorStop(0,'#226b7000');g.addColorStop(.20,deep);g.addColorStop(.58,green);g.addColorStop(.86,gold);g.addColorStop(1,white);
      const C=pt(mid,width+curve),D=pt(mid,-width+curve);
      c.globalAlpha=clamp(alpha);c.fillStyle=g;c.beginPath();c.moveTo(A.x,A.y);c.quadraticCurveTo(C.x,C.y,B.x,B.y);c.quadraticCurveTo(D.x,D.y,A.x,A.y);c.closePath();c.fill();
      c.globalAlpha=clamp(alpha*.95);c.strokeStyle=white;c.lineWidth=Math.max(1,size*.033);c.beginPath();c.moveTo(A.x,A.y);c.quadraticCurveTo(C.x,C.y,B.x,B.y);c.stroke();
    };
    const weave=(length,alpha,width,twists)=>{
      const count=compact?12:28;
      for(let j=0;j<(compact?2:5);j++){
        const pts=[];for(let i=0;i<=count;i++){const k=i/count,env=Math.sin(Math.PI*k);pts.push(pt(length*k,Math.sin(k*Math.PI*twists-p*10+j*1.25)*width*env));}
        line(pts,j%3===0?gold:j%3===1?white:jade,j===0?.033:.019,alpha*(j===0?.92:.50));
      }
    };
    // Ceremonial sword formation is anchored to the caster. This is a
    // cosmetic aura outside the damage lane, never an additional strike.
    const angle=Math.atan2(u.y,u.x),anticipation=hit?0:Math.sin(Math.PI*clamp(p/contact));
    const sigil=hit?fade*.45:Math.min(1,charge)*(.7+.3*anticipation);
    const retreatMove=retreat&&scene.moves?.find(m=>m.uid===scene.actor&&m.timing==='founder-retreat');
    const retreatQ=retreatMove?animation().founderRetreatProgress(scene,p):0;
    const landing=retreatMove?at(retreatMove.path.at(-1)):a;
    const caster={x:a.x+(landing.x-a.x)*retreatQ,y:a.y+(landing.y-a.y)*retreatQ};
    c.save();try{
      c.lineCap='round';
      if(ultimate||!above){
        const radius=ultimate?1.05:.61;
        if(!above){
          light(caster,radius*1.45,sigil*.48);
          for(let j=0;j<(ultimate?3:2);j++)arc(caster,radius*(.55+j*.24),.58,angle*.1,sigil*(.85-j*.14),j===1?jade:gold,j===0?.065:.028);
          const count=compact?8:16;
          for(let i=0;i<count;i++){
            const th=i*Math.PI*2/count+p*.65,r=radius*size;
            const a1={x:caster.x+Math.cos(th)*r*.76,y:caster.y+Math.sin(th)*r*.44};
            const a2={x:caster.x+Math.cos(th)*r*.92,y:caster.y+Math.sin(th)*r*.53};
            line([a1,a2],i%2?jade:gold,.035,sigil*.84);
          }
        }else if(!hit){
          // Five suspended sword phantoms fold into one great blade.
          for(let j=-(compact?1:2);j<=(compact?1:2);j++){
            const th=angle+j*.32*(1-travel),d={x:Math.cos(th),y:Math.sin(th)},side={x:-d.y,y:d.x};
            const reach=size*(1.0+anticipation*.8),spread=size*j*.37*(1-travel);
            const base={x:caster.x-d.x*size*.55+side.x*spread,y:caster.y-d.y*size*.55+side.y*spread-size*.25};
            const tip={x:base.x+d.x*reach,y:base.y+d.y*reach},mid={x:base.x+d.x*reach*.78,y:base.y+d.y*reach*.78};
            c.globalAlpha=sigil*(j===0?.78:.40);c.fillStyle=j%2?jade:gold;c.strokeStyle=white;c.lineWidth=Math.max(1,size*.018);
            c.beginPath();c.moveTo(base.x-side.x*size*.065,base.y-side.y*size*.065);
            c.lineTo(mid.x-side.x*size*.11,mid.y-side.y*size*.11);c.lineTo(tip.x,tip.y);
            c.lineTo(mid.x+side.x*size*.11,mid.y+side.y*size*.11);c.lineTo(base.x+side.x*size*.065,base.y+side.y*size*.065);c.closePath();c.fill();c.stroke();
          }
        }
      }
      if(above&&retreatMove&&retreatQ>0&&p<1){
        const tailAlpha=(1-clamp((p-.65)/.35))*.92;
        // A wake grows behind the moving caster at the same sampler position.
        for(let j=0;j<(compact?3:7);j++){
          const sign=j%2?-1:1,pts=[];
          for(let i=0;i<=16;i++){
            const k=i/16,xx=a.x+(caster.x-a.x)*k,yy=a.y+(caster.y-a.y)*k;
            const wave=Math.sin(k*Math.PI)*Math.sin(k*7-p*10+j)*size*.19;
            pts.push({x:xx+n.x*(wave+sign*size*.07),y:yy+n.y*(wave+sign*size*.07)-size*.10*(1-k)});
          }
          line(pts,j===0?white:j%2?gold:jade,j===0?.065:.026,tailAlpha*(j===0?1:.65));
        }
        arc(caster,.24+retreatQ*.19,.55,angle,tailAlpha*.75,jade,.045);
        light(caster,.42,tailAlpha*.43);
      }
    }finally{c.restore();}
    c.save();
    try{
      c.lineCap='round';c.lineJoin='round';
      // Only the board clips the artwork. The committed cells determine
      // direction and reach, not the width of cosmetic sword pressure.
      c.beginPath();c.rect(v.ox,v.oy,v.width*size,v.height*size);c.clip();
      if(!above){
        if(!hit){light(a,ultimate?1.05:.65,charge*.65);for(let i=0;i<(compact?2:4);i++)arc(a,.20+(1-charge)*(.65+i*.12),.60,Math.atan2(u.y,u.x)+p*3,charge*.7,i%2?jade:gold);}
        if(tip>.01){
          blade(0,tip,ultimate?3.10:retreat?1.95:1.65,peak*.26);
          blade(0,tip,ultimate?2.05:retreat?1.30:1.15,peak*.55);
          blade(0,tip,ultimate?.95:retreat?.65:.53,peak*.78);
          weave(tip,peak*.58,ultimate?1.20:.68,ultimate?4:2.5);
        }
        if(hit){blade(0,range,ultimate?2.50:1.45,fade*.28);blade(0,range,ultimate?.72:.40,fade*.48);
          arc(end,.20+b*(ultimate?1.65:1.05),.7,Math.atan2(u.y,u.x),fade*.65,gold,.055);}
      }else{
        if(!hit&&charge>0){const gather=1-charge;for(let j=0;j<(compact?3:8);j++){
          const angle=j*2.39996+p*8,r=(.18+gather*.8)*size;
          const z={x:a.x+Math.cos(angle)*r,y:a.y+Math.sin(angle)*r};line([z,{x:a.x+(z.x-a.x)*.36,y:a.y+(z.y-a.y)*.36}],j%2?jade:gold,.025,charge*.78);
        }}
        if(tip>.01){
          if(ultimate){
            // A radiant straight greatsword emerges from the entire lane,
            // then dissolves into streaming gold-jade light.
            blade(0,tip,1.22,peak);blade(0,tip,.64,peak*.94);blade(0,tip,.23,peak);
            const tipPt=pt(tip,0),back=Math.max(0,tip-3.45),shoulder=Math.max(back,tip-.68);
            const shape=[pt(back,-.18),pt(shoulder,-.38),tipPt,pt(shoulder,.38),pt(back,.18)];
            c.globalAlpha=peak*.92;c.fillStyle=jade;c.strokeStyle=gold;c.lineWidth=Math.max(1,size*.035);c.beginPath();shape.forEach((z,i)=>i?c.lineTo(z.x,z.y):c.moveTo(z.x,z.y));c.closePath();c.fill();c.stroke();
            line([pt(back,0),tipPt],white,.056,peak);
            line([pt(back,-.34),pt(back,.34)],gold,.06,peak);
            weave(tip,peak,.64,5);
            // Faint, broad cloud blades flank the bright straight damage axis.
            blade(0,tip,1.45,peak*.32,1.02);blade(0,tip,1.45,peak*.32,-1.02);
            for(let j=0;j<(compact?3:9);j++){const k=(j+.5)/(compact?3:9),x=tip*k,side=j%2?1:-1;line([pt(Math.max(0,x-.75),side*.36),pt(x,side*.12)],j%3?jade:gold,.036,peak*.85);}
          }else{
            const head=pt(tip,0),w=(retreat?.60:.54)*(.65+.35*travel),forward=pt(tip+.12,0),left=pt(Math.max(0,tip-.40),-w),right=pt(Math.max(0,tip-.40),w),inside=pt(Math.max(0,tip-.32),0);
            c.globalAlpha=peak;c.fillStyle=retreat?jade:gold;c.strokeStyle=white;c.lineWidth=Math.max(1,size*.035);
            c.beginPath();c.moveTo(left.x,left.y);c.quadraticCurveTo(forward.x,forward.y,right.x,right.y);c.quadraticCurveTo(inside.x,inside.y,left.x,left.y);c.fill();c.stroke();
            blade(Math.max(0,tip-(retreat?2.4:1.8)),tip,.78,peak);
            if(retreat){blade(Math.max(0,tip-2.1),tip,.85,peak*.44,.86);blade(Math.max(0,tip-2.1),tip,.85,peak*.44,-.86);}
            weave(tip,peak*.92,retreat?.40:.28,retreat?4:3);
            if(retreat){for(let j=0;j<3;j++){const z=pt(Math.max(0,tip-j*.48),0);arc(z,.26+j*.09,.48,Math.atan2(u.y,u.x)+Math.PI/2,peak*(.55-j*.10),jade,.024);}}
            light(head,.31,peak*.46);
          }
        }
        if(hit){
          // Burst at the actual end and confirmed damaged targets; bounded.
          const contacts=(scene.numbers||[]).map(h=>scene.before?.find(x=>x.uid===h.uid)).filter(Boolean);
          const impactPoints=[end,...contacts.map(at)].slice(0,6),seen=new Set();
          for(const z of impactPoints){const key=Math.round(z.x)+','+Math.round(z.y);if(seen.has(key))continue;seen.add(key);
            light(z,(ultimate?1.55:1.05)+b*.68,fade*.82);
            arc(z,.16+b*(ultimate?1.35:.82),.70,0,fade*.86,gold,.045);
            for(let j=0;j<(compact?5:18);j++){const angle=j*2.39996,rr=size*(.12+b*((ultimate?.88:.60)+(j%4)*.19));const tail={x:z.x+Math.cos(angle)*rr*.48,y:z.y+Math.sin(angle)*rr*.48},head={x:z.x+Math.cos(angle)*rr,y:z.y+Math.sin(angle)*rr};line([tail,head],j%3?jade:gold,.023,fade*.9);}
          }
        }
      }
    }finally{c.restore();}
    // The synchronized retreat wake is already rendered at the sampled caster position.
    return true;
  }
  function draw(ctx,scene,progress,view,above){
    if(drawFounder(ctx,scene,progress,view,above))return true;
    if(drawVine(ctx,scene,progress,view,above))return true;
    const bows=typeof module==='object'&&module.exports?require('./bow-weapon-effects.js'):globalThis.QABowEffects;
    if(bows?.draw(ctx,scene,progress,view,above))return true;
    if(scene.weaponTimeline){
      const engine=typeof module==='object'&&module.exports?require('./weapon-effects.js'):globalThis.QAWeaponEffects;
      if(engine)return engine.draw(ctx,scene.weaponTimeline,progress,view,above,{
        reduced:scene.reducedMotion===true,skill:scene.skill,
        drawSegment:isLegacySkill(scene.skill)?segment=>drawLegacySegment(ctx,scene,segment,scene.weaponTimeline,view,above):undefined
      });
    }
    return drawLegacy(ctx,scene,progress,view,above);
  }
  function drawLegacy(ctx,scene,progress,view,above){
    const move=moveFor(scene.skill);
    if(!move||move==='qingyun-return-wind'||scene.kind!=='cast')return false;
    const p=clamp(progress),beat=pulse(p),{cell:size,ox,oy,width,height}=view;
    const c=ctx,center=pos=>({x:ox+(pos.x+.5)*size,y:oy+(pos.y+.5)*size});
    const origin=scene.origin||scene.before?.find(a=>a.uid===scene.actor)||{x:0,y:0};
    const target=scene.target||origin,from=center(origin),to=center(target);
    const cells=scene.cells||[],hit=cells.map(center);
    const jade='#9df8dc',white='#effff4',gold='#ffc77b',ember='#ff9563';
    const sword=move.startsWith('peak-sword-')||['wind-slash','wind-step','wind-thousand','flight-summon','sky-cloud','sky-sever'].includes(move);
    const ink=sword?jade:gold,bright=sword?white:'#fff2c9';
    const dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy)||1;
    const axis={x:dx/length,y:dy/length},side={x:-axis.y,y:axis.x};
    const strikeTime=index=>animation().strikeTime(scene,index);
    const glow=(color,blur)=>{c.shadowColor=color;c.shadowBlur=size*blur;};
    const circle=(at,r,alpha,color=ink,width=.025)=>{
      c.globalAlpha=clamp(alpha);c.strokeStyle=color;c.lineWidth=Math.max(1,size*width);
      c.beginPath();c.arc(at.x,at.y,Math.max(.1,r*size),0,Math.PI*2);c.stroke();
    };
    const stroke=(a,b,color,width,alpha)=>{
      c.globalAlpha=clamp(alpha);c.strokeStyle=color;c.lineWidth=Math.max(1,size*width);
      c.lineCap='round';c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
    };
    const sparks=(at,amount,color,spread=1,offset=0)=>{
      c.fillStyle=color;
      for(let i=0;i<amount;i++){
        const angle=i*2.399963+offset,travel=(.16+p*spread)*size*(.55+(i%4)*.17);
        const x=at.x+Math.cos(angle)*travel,y=at.y+Math.sin(angle)*travel*.72-p*size*.12;
        c.globalAlpha=(1-p)*(.45+(i%3)*.16);c.beginPath();c.arc(x,y,Math.max(1,size*(.018+(i%3)*.007)),0,Math.PI*2);c.fill();
      }
    };
    const impact=(at,phaseValue,color=ink)=>{
      const q=clamp(phaseValue);
      circle(at,.13+q*.48,pulse(q)*.9,color,.035);
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4,inner=(.1+q*.24)*size,outer=(.18+q*.46)*size;
        stroke({x:at.x+Math.cos(angle)*inner,y:at.y+Math.sin(angle)*inner},
          {x:at.x+Math.cos(angle)*outer,y:at.y+Math.sin(angle)*outer},bright,.025,pulse(q));
      }
    };
    const crescent=(at,angle,q,color=ink,scale=1)=>{
      const a=pulse(q);if(a<=0)return;
      c.save();c.translate(at.x,at.y);c.rotate(angle);glow(color,.18);
      for(const [offset,width,alpha] of [[0,.12,.18],[-.035,.055,.85],[-.065,.018,1]]){
        c.globalAlpha=a*alpha;c.strokeStyle=offset===-.065?bright:color;
        c.lineWidth=Math.max(1,size*width*scale);c.lineCap='round';c.beginPath();
        c.arc(-size*.14*scale,0,size*(.42+offset)*scale,-1.08+q*.7,1.08+q*.7);c.stroke();
      }
      c.restore();
    };
    const fist=(at,angle,q,scale=1)=>{
      const a=pulse(q);if(a<=0)return;
      c.save();c.translate(at.x,at.y);c.rotate(angle);
      glow(ember,.18);c.globalAlpha=a;c.fillStyle='#5b321e';c.strokeStyle=gold;c.lineWidth=Math.max(1,size*.035);
      c.beginPath();c.moveTo(-size*.25*scale,-size*.20*scale);
      c.lineTo(size*.1*scale,-size*.20*scale);c.lineTo(size*.24*scale,-size*.12*scale);
      c.lineTo(size*.24*scale,size*.12*scale);c.lineTo(size*.10*scale,size*.20*scale);
      c.lineTo(-size*.25*scale,size*.20*scale);c.closePath();c.fill();c.stroke();
      for(let i=-1;i<=1;i++)stroke({x:-size*.05*scale,y:i*size*.095*scale},{x:size*.17*scale,y:i*size*.095*scale},bright,.018,a);
      c.restore();
    };
    const beam=(start,end,t,color=ink,width=.1,strength=beat)=>{
      const q=clamp(t),tip=point(start,end,q);
      glow(color,.22);
      stroke(start,tip,color,width*2,.17*strength);
      stroke(start,tip,color,width,.65*strength);
      stroke(start,tip,bright,width*.26,.9*strength);
      return tip;
    };
    const heavyImpact=()=>{
      if(!heavyMoves.has(move)||(!scene.parallelImpact&&!scene.throwImpact)||
        !(p>scene.impactStart&&p<scene.impactStart+.26))return;
      const burst=phase(p,scene.impactStart,scene.impactStart+.26),force=pulse(burst);
      const victims=scene.throwImpact?(scene.moves||[]).filter(m=>m.timing==='manual-throw').map(m=>({uid:m.uid})):
        (scene.numbers||[]).filter(n=>n.uid!==scene.actor&&n.damage!==undefined);
      for(const number of victims){
        const victim=scene.before?.find(a=>a.uid===number.uid);if(!victim)continue;
        const motion=(scene.moves||[]).find(m=>m.uid===number.uid),path=motion?.path;
        let contact=center(victim);
        if(path?.length>1){
          const q=motion.timing==='manual-throw'?animation().throwProgress(scene,p):phase(p,scene.impactStart,1);
          const travel=motion.timing==='manual-throw'?q*q*(3-2*q):move==='dragon-guard'?q:1-(1-q)**3;
          const t=travel*(path.length-1),i=Math.min(path.length-2,Math.floor(t));
          contact=center(point(path[i],path[i+1],t-i));
        }
        const strength=(scene.step===4?1.15:1)*force,primary=sword?jade:gold,secondary=sword?white:ember;
        glow(secondary,.22);c.globalAlpha=Math.min(1,strength*.38);c.fillStyle=bright;
        c.beginPath();c.arc(contact.x,contact.y,size*(.20+burst*.18),0,Math.PI*2);c.fill();
        circle(contact,.20+burst*.65,strength*.9,primary,.065);
        circle(contact,.13+burst*.38,strength*.9,bright,.035);
        for(let i=0;i<10;i++){
          const angle=i*Math.PI/5,inner=(.18+burst*.25)*size,outer=(.42+burst*.5)*size;
          stroke({x:contact.x+Math.cos(angle)*inner,y:contact.y+Math.sin(angle)*inner},
            {x:contact.x+Math.cos(angle)*outer,y:contact.y+Math.sin(angle)*outer},i%2?primary:bright,.035,strength*.9);
        }
        for(let i=0;i<6;i++){
          const angle=i*Math.PI/3+.25,travel=(.2+burst*.5)*size;
          const x=contact.x+Math.cos(angle)*travel,y=contact.y+Math.sin(angle)*travel*.7;
          c.globalAlpha=strength*.8;c.fillStyle=i%2?secondary:primary;c.beginPath();
          c.moveTo(x,y-size*.06);c.lineTo(x+size*.055,y+size*.035);c.lineTo(x-size*.035,y+size*.04);c.closePath();c.fill();
        }
      }
    };
    c.save();c.beginPath();c.rect(ox,Math.max(0,oy-size*.35),size*width,size*(height+.35));c.clip();
    if(move==='sky-cloud'){
      const cuts=scene.cuts||rules().crossedSwordLines(scene.rays||[],target);
      const trailAlpha=1-phase(p,strikeTime(1)+.18,1);
      for(const [index,cut] of cuts.entries()){
        if(cut.length<2)continue;
        const time=p-strikeTime(index);
        if(time<=-.12)continue;
        const middle=cut.findIndex(tile=>tile.x===target.x&&tile.y===target.y)/(cut.length-1);
        const progress=time<0?middle*phase(time,-.12,0):middle+(1-middle)*phase(time,0,.065);
        const start=center(cut[0]),end=center(cut.at(-1)),tip=point(start,end,progress);
        if(!above){
          const strength=trailAlpha*phase(time,-.085,.065);
          if(strength<=0)continue;
          glow(jade,.12);
          stroke(start,tip,jade,.11,strength*.48);
          stroke(start,tip,white,.032,strength*.74);
        }else if(time<.13){
          const strength=phase(time,-.12,-.03)*(1-phase(time,.04,.13));
          const tail=point(start,end,Math.min(progress,phase(time,.015,.14)));
          glow(jade,.20);
          stroke(tail,tip,jade,index===0?.24:.32,strength*.65);
          stroke(tail,tip,white,.068,strength);
        }
      }
      const contact=above?animation().crossCutImpact(scene,p):null;
      if(contact){
        const {phase:q,strength,index}=contact,finish=index===1;
        for(const hit of contact.hits){
          const victim=scene.before.find(actor=>actor.uid===hit.uid);if(!victim)continue;
          const at=center(victim);
          glow(finish?white:jade,.21);
          c.globalAlpha=clamp(strength);c.fillStyle=white;
          c.beginPath();c.arc(at.x,at.y,size*((finish?.24:.16)+q*.22),0,Math.PI*2);c.fill();
          circle(at,(finish?.31:.22)+q*.52,strength*.8,finish?white:jade,.047);
          impact(at,q,finish?white:jade);
        }
      }
      c.restore();return true;
    }
    if(!above){
      // Ground marks follow the committed cells, including walls and truncated rays.
      const markedCells=move==='sky-sever'?[]:cells;
      for(const tile of markedCells){
        const at=center(tile);c.globalAlpha=beat*.1;c.fillStyle=ink;
        c.fillRect(ox+tile.x*size+2,oy+tile.y*size+2,size-4,size-4);
        if(move!=='wind-step')circle(at,.29+beat*.05,beat*.25,ink,.014);
      }
      // Both dungeon and tactical battles use the same explicit focus
      // animation flags from their authoritative combat results.
      if(scene.focusActivated){
        for(let i=0;i<3;i++)
          circle(from,.32+i*.17+p*.18,beat*(.82-i*.15),gold,.025);
      }
      if(scene.focusEmpowered){
        for(const at of hit.slice(0,12))
          circle(at,.24+beat*.12,beat*.65,gold,.024);
      }
      if(move==='dragon-roar'||move==='flight-summon'){
        c.save();c.translate((move==='dragon-roar'?from:to).x,(move==='dragon-roar'?from:to).y);
        c.rotate((move==='dragon-roar'?1:-1)*p*.9);
        circle({x:0,y:0},.58,beat*.75,ink,.025);
        circle({x:0,y:0},.42,beat*.45,bright,.015);
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4;
          stroke({x:Math.cos(angle)*size*.43,y:Math.sin(angle)*size*.43},
            {x:Math.cos(angle)*size*.56,y:Math.sin(angle)*size*.56},ink,.022,beat*.8);
        }
        c.restore();
      }
      c.restore();return true;
    }
    if(scene.focusActivated){
      // A bright but hollow gold release, so the avatar never vanishes
      // behind the effect as the six dungeon charges / trial buff begin.
      circle(from,.26+beat*.4,beat*.9,white,.038);
      sparks(from,14,gold,.64);
    }else if(scene.focusEmpowered){
      for(const at of hit.slice(0,10)){
        circle(at,.15+beat*.30,beat*.66,gold,.035);
        circle(at,.10+beat*.22,beat*.5,white,.016);
      }
    }
    if(move==='wild-shock'||move==='wild-echo'){
      // Per-wave event is emitted only after authoritative resolution, with
      // exact committed cells and the complete source footprint.
      const w=scene.footprint?.width||1,h=scene.footprint?.height||1,r=scene.waveRadius||1;
      const start=move==='wild-echo'?Math.max(0,r-1):0,reach=start+(r-start)*phase(p,.05,.82);
      const x=ox+(origin.x-reach)*size,y=oy+(origin.y-reach)*size;
      c.save();c.beginPath();for(const tile of cells)c.rect(ox+tile.x*size,oy+tile.y*size,size,size);c.clip();
      for(const [color,width,alpha] of [['#a7582a',.16,.2],['#d9914b',.08,.75],['#ffe2aa',.022,.9]]){
        c.globalAlpha=beat*alpha;c.strokeStyle=color;c.lineWidth=Math.max(1,size*width);c.strokeRect(x,y,(w+2*reach)*size,(h+2*reach)*size);
      }
      for(const at of hit){circle(at,.14+.2*p,beat*.44,ember,.022);}
      c.restore();
    }else if(move==='wild-charge'||move==='wild-charge-wall'){
      const at=move==='wild-charge-wall'?to:from;
      circle(at,.18+.48*p,beat*.8,gold,.035);sparks(at,12,ember,.75);
      if(!above&&!scene.reducedMotion)for(let i=0;i<9;i++){
        const angle=i*2.399963,travel=size*(.12+p*.42)*(1+(i%3)*.18);
        c.globalAlpha=beat*.17;c.fillStyle=i%2?'#d99b66':'#b67c54';c.beginPath();c.ellipse(at.x+Math.cos(angle)*travel,at.y+Math.sin(angle)*travel*.42,size*(.06+p*.1),size*(.025+p*.045),0,0,Math.PI*2);c.fill();
      }
      if(move==='wild-charge-wall')impact(at,p,ember);
    }else if(move.startsWith('peak-sword-')){
      // Restrict horizontal sword effects to the exact committed attack tiles.
      // Rain falls from above per tile rather than sweeping across the board.
      if(move==='peak-sword-rain'){
        for(const [i,at] of hit.entries()){
          const q=phase(p,.06+(i%3)*.035,.68+(i%3)*.035);
          const head={x:at.x,y:at.y-size*1.4*(1-q)};
          stroke({x:head.x-size*.12,y:head.y-size*.48},head,jade,.07,pulse(q));
          stroke({x:head.x-size*.12,y:head.y-size*.48},head,white,.024,pulse(q));
          if(q>.65)circle(at,.13+.25*q,beat*.65,jade,.022);
        }
      }else{
        c.save();c.beginPath();for(const tile of cells)c.rect(ox+tile.x*size,oy+tile.y*size,size,size);c.clip();
        const d=scene.direction||{x:Math.sign(dx),y:Math.sign(dy)},angle=Math.atan2(d.y,d.x);
        for(const at of hit){
          const forward=(at.x-from.x)*d.x+(at.y-from.y)*d.y;
          const q=phase(p,Math.min(.27,Math.max(0,forward/size-1)*.055),.88);
          if(move==='peak-sword-sweep')crescent(at,angle,q,jade,1.22);
          else {
            const start={x:at.x-d.x*size*.53,y:at.y-d.y*size*.53};
            const end={x:at.x+d.x*size*.53,y:at.y+d.y*size*.53};
            beam(start,end,q,jade,move==='peak-sword-thrust'?.095:.07,pulse(q));
          }
        }
        c.restore();
      }
    }else if(move==='wind-slash'){
      const end=hit.at(-1)||to,q=phase(p,.06,.8);
      const sweep=point(from,end,q);
      for(let i=2;i>=0;i--)crescent(point(from,end,Math.max(0,q-i*.1)),Math.atan2(dy,dx),q, jade,1-i*.13);
      if(q>.15)sparks(sweep,9,jade,.45);
    }else if(move==='wind-step'){
      c.save();c.beginPath();
      for(const tile of cells)c.rect(ox+tile.x*size,oy+tile.y*size,size,size);
      c.clip();c.translate(to.x,to.y);c.rotate(Math.atan2(dy,dx));
      for(let i=0;i<2;i++){
        const time=p-strikeTime(i);
        if(time<-.13||time>.18)continue;
        const strength=time<=0?1+time/.13:1-time/.18;
        const x=size*time*1.6,reach=size*1.5;
        glow(jade,.19);c.globalAlpha=strength*.5;c.fillStyle=jade;
        c.beginPath();c.moveTo(x,-reach);
        c.quadraticCurveTo(x+size*.42,0,x,reach);
        c.quadraticCurveTo(x+size*.14,0,x,-reach);c.closePath();c.fill();
        c.globalAlpha=strength;c.strokeStyle=white;c.lineWidth=Math.max(1,size*.045);
        c.beginPath();c.moveTo(x,-reach);c.quadraticCurveTo(x+size*.42,0,x,reach);c.stroke();
      }
      c.restore();
    }else if(move==='wind-thousand'){
      // Keep the impact beat unchanged, but let the piercing ray remain visible
      // after the hit. Both the beam and sword shadow now fade near the end
      // instead of making the beam vanish at 67% of the animation.
      const hitAt=strikeTime(0),lightHold=.72,lightEnd=.97;
      const end=hit.at(-1)||to,q=phase(p,.08,hitAt),tip=point(from,end,q);
      const light=phase(p,.08,.25)*(1-phase(p,lightHold,lightEnd));
      // Hold the large greatsword through the beam's afterglow, then fade it.
      const bladeAlpha=phase(p,.18,.33)*(1-phase(p,.86,1));
      if(bladeAlpha>0){
        c.save();c.translate(tip.x,tip.y);c.rotate(Math.atan2(dy,dx));glow('#71caff',.3);
        const unit=size*2.25;
        c.fillStyle='#8bddff';c.strokeStyle='#c8f4ff';c.lineWidth=Math.max(1,size*.04);
        c.beginPath();c.moveTo(-unit*.95,-unit*.125);c.lineTo(-unit*.18,-unit*.118);
        c.lineTo(unit*.16,0);c.lineTo(-unit*.18,unit*.118);c.lineTo(-unit*.95,unit*.125);c.closePath();
        c.globalAlpha=bladeAlpha*.52;c.fill();c.globalAlpha=bladeAlpha*.9;c.stroke();
        stroke({x:-unit*.95,y:-unit*.23},{x:-unit*.95,y:unit*.23},'#8bddff',.085,bladeAlpha*.9);
        stroke({x:-unit*1.20,y:0},{x:unit*.12,y:0},'#c8f4ff',.05,bladeAlpha*.8);
        c.restore();
      }
      if(light>0){
        beam(from,end,q,jade,.12,light);
        crescent(tip,Math.atan2(dy,dx),phase(p,.08,lightEnd),white,1.15);
        if(p>hitAt)impact(tip,phase(p,hitAt,lightEnd),jade);
      }
    }else if(move==='flight-summon'){
      const hadSword=!!scene.before?.find(a=>a.uid===scene.actor)?.flyingSword;
      if(hadSword){
        const flight=animation().flyingSwordPose(scene,p);
        if(flight){
          // Use the blade's actual drawing height and committed path. A short,
          // tapered wake follows the sword instead of lighting the entire route.
          const at=pt=>({x:ox+(pt.x+.5)*size,y:oy+(pt.y+.28)*size});
          const track=flight.trail.map(at),tip=at(flight.position),wake=flight.wake;
          glow(jade,.20);
          for(let i=1;i<track.length;i++){
            const strength=wake*(.28+.72*i/(track.length-1));
            stroke(track[i-1],track[i],jade,.18,strength*.24);
            stroke(track[i-1],track[i],jade,.075,strength*.83);
            stroke(track[i-1],track[i],white,.024,strength);
          }
          if(flight.launch>0)circle(at(scene.origin),.12+.18*(1-flight.launch),flight.launch*.55,jade,.023);
          if(flight.arrived){
            const q=flight.arrival,alpha=(1-q)*.8;
            glow(white,.1);
            circle(tip,.1+q*.28,alpha,jade,.025);
            for(let i=0;i<4;i++){
              const angle=flight.angle+i*Math.PI/2;
              const inner=(.09+q*.16)*size,outer=inner+size*.11*(1-q);
              stroke({x:tip.x+Math.cos(angle)*inner,y:tip.y+Math.sin(angle)*inner},
                {x:tip.x+Math.cos(angle)*outer,y:tip.y+Math.sin(angle)*outer},white,.018,alpha);
            }
          }
        }
      }else{
        circle(to,.12+p*.5,beat,jade,.035);circle(to,.44-p*.18,beat*.8,white,.018);
        for(let i=0;i<6;i++){
          const angle=i*Math.PI/3+p*3;
          stroke({x:to.x+Math.cos(angle)*size*.36,y:to.y+Math.sin(angle)*size*.36},
            {x:to.x+Math.cos(angle)*size*.18,y:to.y+Math.sin(angle)*size*.18},jade,.025,beat);
        }
        sparks(to,12,white,.55);
      }
    }else if(move==='sky-sever'){
      const hitAt=strikeTime(0),launchAt=hitAt-.14;
      const gather=phase(p,launchAt,hitAt),charge=phase(p,0,.17);
      for(const ray of scene.rays||[]){
        if(!ray.length||p>=hitAt)continue;
        const start=center(ray.at(-1));
        glow(jade,.23);
        if(p<launchAt){
          circle(start,.17+charge*.12,charge*.85,jade,.038);
          c.globalAlpha=charge;c.fillStyle=white;c.beginPath();
          c.arc(start.x,start.y,size*(.035+charge*.05),0,Math.PI*2);c.fill();
        }else{
          const tip=point(start,to,gather),tail=point(start,to,Math.max(0,gather-.28));
          stroke(tail,tip,jade,.17,.54);
          stroke(tail,tip,white,.065,1);
        }
      }
      if(p>=hitAt&&p<hitAt+.22){
        const q=phase(p,hitAt,hitAt+.22);
        glow(jade,.28);c.globalAlpha=1-q;c.fillStyle=white;c.beginPath();
        c.arc(to.x,to.y,size*(.14+q*.27),0,Math.PI*2);c.fill();
        circle(to,.15+q*.58,1-q,jade,.058);
      }
    }else if(move==='rock-fist'){
      const end=hit.at(-1)||to,q=phase(p,.04,.85),at=point(from,end,q);
      for(let i=0;i<3;i++){
        const tail=point(from,at,i*.25);circle(tail,.18+i*.05,(1-p)*.5,gold,.025);
      }
      fist(at,Math.atan2(dy,dx),phase(p,.02,.98),.95);
      if(p>.5)impact(at,phase(p,.5,1),gold);
    }else if(move==='rock-quake'){
      fist(to,Math.atan2(dy,dx),phase(p,.04,.85),1.25);
      for(const [i,at] of hit.entries())impact(at,phase(p,.16+i*.045,.86+i*.025),gold);
      if(p>.3)sparks(to,14,ember,.7);
    }else if(move==='rock-break'){
      const q=phase(p,.06,.9);fist(point(from,to,q),Math.atan2(dy,dx),q,1.2);
      for(const [i,at] of hit.entries()){
        const local=phase(p,.16+i*.04,.92);
        impact(at,local,ember);
        for(let j=0;j<3;j++){
          const shift=(j-1)*.18*size;
          stroke({x:at.x-side.x*size*.12+axis.x*shift,y:at.y-side.y*size*.12+axis.y*shift},
            {x:at.x+axis.x*size*(.2+local*.55)+side.x*shift,y:at.y+axis.y*size*(.2+local*.55)+side.y*shift},gold,.035,pulse(local));
        }
      }
    }else if(move==='dragon-guard'){
      const q=phase(p,.04,.9),advance=(scene.moves||[]).find(m=>m.timing==='chain-advance');
      const foot=advance?center(point(advance.path[0],advance.path.at(-1),p)):from;
      const aim=advance?{x:foot.x+axis.x*size*.8,y:foot.y+axis.y*size*.8}:to;
      const at=point(foot,aim,advance?phase(p,.02,.15):q);
      const burst=scene.parallelImpact?phase(p,scene.impactStart,scene.impactStart+.26):0;
      const force=scene.parallelImpact&&p>scene.impactStart&&p<scene.impactStart+.26?pulse(burst):0;
      fist(at,Math.atan2(dy,dx)+(Math.floor((scene.step||1)%2)?-.12:.12),q,1.18+force*.22);
      for(const tile of cells){
        const pushed=(scene.moves||[]).find(m=>m.timing!=='chain-advance'&&m.path?.[0]?.x===tile.x&&m.path[0].y===tile.y);
        let impactPoint=center(tile);
        if(pushed?.path.length>1&&scene.parallelImpact){
          const path=pushed.path,t=phase(p,scene.impactStart,1)*(path.length-1),i=Math.min(path.length-2,Math.floor(t));
          impactPoint=center(point(path[i],path[i+1],t-i));
        }
        impact(impactPoint,phase(p,.15,1),ember);
      }
      sparks(at,10,gold,.48);
    }else if(move==='dragon-roar'){
      for(let i=0;i<3;i++)circle(from,.2+i*.17+p*.18,beat*(.9-i*.18),i===1?bright:gold,.035-i*.006);
      for(let i=0;i<10;i++){
        const angle=i*Math.PI/5+p*2,r=size*(.25+p*.3);
        const start={x:from.x+Math.cos(angle)*r,y:from.y+Math.sin(angle)*r*.55};
        stroke(start,{x:start.x,y:start.y-size*(.25+.55*p)},i%2?gold:bright,.018,beat*.8);
      }
      sparks(from,16,gold,.8);
    }else if(move==='tiger-step'){
      const at=hit.length?hit[Math.floor(hit.length/2)]:to,angle=Math.atan2(dy,dx);
      for(const [i,offset] of [-.32,.32].entries()){
        if(Number.isInteger(scene.legacyBeatIndex)&&scene.legacyBeatIndex!==i)continue;
        const when=strikeTime(i),q=phase(p,when-.15,when+.15);
        fist({x:at.x+side.x*size*offset,y:at.y+side.y*size*offset},angle,q,.9);
        for(const cell of hit)impact(cell,q,gold);
      }
    }else if(move==='tiger-throw'){
      const q=phase(p,.05,.95);
      for(const at of hit){
        const reach=point(at,from,q);
        c.globalAlpha=beat*.8;c.strokeStyle=gold;c.lineWidth=Math.max(1,size*.055);c.lineCap='round';
        c.beginPath();c.moveTo(at.x,at.y);c.quadraticCurveTo(from.x+side.x*size*.35,from.y+side.y*size*.35,reach.x,reach.y);c.stroke();
        circle(at,.2+q*.15,beat,bright,.025);
      }
      crescent(from,Math.atan2(dy,dx)+Math.PI,phase(p,.1,.95),gold,1.1);
    }
    heavyImpact();c.restore();return true;
  }
  function drawMotion(ctx,scene,progress,view){
    const move=moveFor(scene.visualSkill);
    if(!move||!['dash','throw'].includes(scene.style))return false;
    const p=clamp(progress),beat=pulse(p),{cell:size,ox,oy,width,height}=view,c=ctx;
    const center=pos=>({x:ox+(pos.x+.5)*size,y:oy+(pos.y+.5)*size});
    const sword=move==='wind-step'||move==='peak-sword-thrust'||move==='qingyun-return-wind',color=sword?'#a5f6da':'#ffc77b';
    c.save();c.beginPath();c.rect(ox,Math.max(0,oy-size*.35),size*width,size*(height+.35));c.clip();
    c.strokeStyle=color;c.lineCap='round';c.lineJoin='round';c.shadowColor=color;c.shadowBlur=size*.16;
    for(const motion of scene.moves||[]){
      const route=motion.path||[];
      if(route.length<2)continue;
      const distance=(motion.timing==='chain-advance'?p:motion.timing==='manual-throw'?p*p*(3-2*p):scene.style==='dash'?1-(1-p)**3:p)*(route.length-1);
      const index=Math.min(route.length-2,Math.floor(distance)),fraction=distance-index;
      const start=center(route[0]),end=center(route.at(-1));
      const current=point(center(route[index]),center(route[index+1]),fraction);
      if(scene.style==='throw'){
        const lift=size*.28*beat,control={x:(start.x+end.x)/2,y:(start.y+end.y)/2-lift};
        for(const [widthScale,alpha] of [[.13,.18],[.035,.85]]){
          c.lineWidth=Math.max(1,size*widthScale);c.globalAlpha=beat*alpha;c.beginPath();
          c.moveTo(start.x,start.y);c.quadraticCurveTo(control.x,control.y,current.x,current.y);c.stroke();
        }
      }else{
        for(const [widthScale,alpha] of [[.18,.16],[.04,.75]]){
          c.lineWidth=Math.max(1,size*widthScale);c.globalAlpha=(1-p)*alpha;c.beginPath();
          c.moveTo(start.x,start.y);
          for(let i=1;i<=index;i++){const tile=center(route[i]);c.lineTo(tile.x,tile.y);}
          c.lineTo(current.x,current.y);c.stroke();
        }
        const previous=center(route[index]),next=center(route[index+1]);
        const dx=next.x-previous.x,dy=next.y-previous.y,length=Math.hypot(dx,dy)||1;
        const forward={x:dx/length,y:dy/length},side={x:-forward.y,y:forward.x};
        if(move==='wild-charge'&&!scene.reducedMotion){
          c.shadowBlur=0;for(let j=0;j<8;j++){
            const offset=(j%4-1.5)*size*.13,trail=(.18+(j%3)*.17)*size;
            c.globalAlpha=beat*.19;c.fillStyle=j%2?'#d4a06e':'#a66d48';c.beginPath();
            c.ellipse(current.x-forward.x*trail+side.x*offset,current.y-forward.y*trail+side.y*offset,size*(.08+.08*p),size*(.035+.045*p),0,0,Math.PI*2);c.fill();
          }c.shadowBlur=size*.16;
        }
        for(let i=0;i<5;i++){
          const offset=(i-2)*size*.1;
          c.globalAlpha=(1-p)*(.22+(i%2)*.18);c.lineWidth=Math.max(1,size*.02);c.beginPath();
          c.moveTo(current.x-forward.x*size*.25+side.x*offset,current.y-forward.y*size*.25+side.y*offset);
          c.lineTo(current.x-forward.x*size*.55+side.x*offset,current.y-forward.y*size*.55+side.y*offset);c.stroke();
        }
      }
      c.globalAlpha=beat*.75;c.lineWidth=Math.max(1,size*.03);c.beginPath();
      c.arc(current.x,current.y,size*(.16+beat*.12),0,Math.PI*2);c.stroke();
    }
    c.restore();return true;
  }
  return Object.freeze({moveFor,isLegacySkill,draw,drawMotion});
});
