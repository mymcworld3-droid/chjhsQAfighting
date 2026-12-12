/* Shared V2 weapon timeline: visual-only, committed server events.
 * Arrays contain maps, not arrays, for Firestore compatibility. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QAWeaponEffects=api;
})(globalThis,()=>{
  'use strict';
  const clamp=n=>Math.max(0,Math.min(1,n)),point=p=>({x:p.x,y:p.y});
  const valid=p=>Number.isSafeInteger(p?.x)&&Number.isSafeInteger(p?.y)&&p.x>=0&&p.y>=0&&p.x<128&&p.y<128;
  const points=(a,max=1024)=>Array.isArray(a)&&a.every(valid)?a.slice(0,max).map(point):[];
  const kinds=new Set(['ray','shock','domain','echo','vortex','crash']);
  const colors=Object.freeze({ice:'#a9e7ff',gold:'#f9d68a',jade:'#72efc3',violet:'#bd9aff',copper:'#dfaa65'});
  const ink=k=>colors[k]||colors.gold,tone=k=>Object.hasOwn(colors,k)?k:'gold';
  const uid=s=>typeof s==='string'&&s.length>0&&s.length<=256;
  const amount=n=>Number.isFinite(n)&&n>=0?n:0;
  const lerp=(a,b,p)=>({x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p});
  function normalize(raw){
    if(raw?.version!==2||!Number.isInteger(raw.durationMs)||raw.durationMs<250||raw.durationMs>850||!Array.isArray(raw.segments)||!raw.segments.length||raw.segments.length>24)return null;
    const segments=[];let lastImpact=-1;
    for(const s of raw.segments){
      if(!s||!kinds.has(s.kind)||![s.start,s.impact,s.end].every(Number.isInteger)||s.start<0||s.impact<s.start||s.impact>=s.end||s.end>raw.durationMs||s.impact<lastImpact)return null;
      lastImpact=s.impact;
      const rays=Array.isArray(s.rays)?s.rays.slice(0,21).map(r=>({cells:points(r?.cells,256),tone:tone(r?.tone||s.tone),collision:valid(r?.collision)?point(r.collision):null})).filter(r=>r.cells.length>1):[];
      const moves=Array.isArray(s.moves)?s.moves.slice(0,64).filter(m=>uid(m?.uid)&&Array.isArray(m.path)&&m.path.length>=2&&m.path.length<=256&&m.path.every(valid)).map(m=>({uid:m.uid,path:points(m.path,256),style:['arc','swap','fall','slide','dash','gravity'].includes(m.style)?m.style:'slide'})):[];
      const hits=Array.isArray(s.hits)?s.hits.slice(0,128).filter(h=>uid(h?.uid)&&Number.isFinite(h.damage)&&h.damage>=0).map(h=>({uid:h.uid,damage:amount(h.damage),absorbed:amount(h.absorbed),...(valid(h.cell)?{cell:point(h.cell)}:{})})):[];
      const echoes=Array.isArray(s.echoes)?s.echoes.slice(0,8).filter(e=>valid(e?.position)).map(e=>({position:point(e.position),...(valid(e.to)?{to:point(e.to)}:{}),type:e.type==='time'?'time':'mirror',tone:tone(e.tone||(e.type==='time'?'gold':'violet'))})):[];
      segments.push({kind:s.kind,start:s.start,impact:s.impact,end:s.end,tone:tone(s.tone),
        ...(['weave-mark','weave-thread','weave-domain'].includes(s.weave)?{weave:s.weave,...(valid(s.mark)?{mark:point(s.mark)}:{})}:{}),
        ...(['strike','birth','pull','crash'].includes(s.gravity)?{gravity:s.gravity}:{}),
        ...(s.time===true?{time:true,timeEcho:s.timeEcho===true,timeConsume:s.timeConsume===true,timeBirth:s.timeBirth===true,...(valid(s.timeBirthAt)?{timeBirthAt:point(s.timeBirthAt)}:{})}:{}),
        ...(s.mirror===true?{mirror:true,mirrorAvatar:s.mirrorAvatar===true,mirrorSummon:s.mirrorSummon===true,mirrorSuppressed:s.mirrorSuppressed===true,...(valid(s.mirrorCenter)?{mirrorCenter:point(s.mirrorCenter)}:{})}:{}),
        ...(s.mirrorRoute===true?{mirrorRoute:true}:{}),
        ...(s.bell===true?{bell:true,waveFrom:Number.isFinite(s.waveFrom)?Math.max(0,Math.min(8,s.waveFrom)):0}:{}),
        ...(Number.isInteger(s.chargeMs)&&s.chargeMs>0&&s.chargeMs<=s.start?{chargeMs:s.chargeMs}:{}),
        origin:valid(s.origin)?point(s.origin):null,target:valid(s.target)?point(s.target):null,
        cells:points(s.cells),vertices:points(s.vertices,16),radius:Number.isFinite(s.radius)?Math.max(0,Math.min(8,s.radius)):0,rays,moves,hits,echoes});
    }
    return {version:2,durationMs:raw.durationMs,segments};
  }
  function active(timeline,p){
    const t=clamp(p)*timeline.durationMs;
    return timeline.segments.filter(s=>t>=s.start&&t<s.end).map(s=>({...s,
      progress:clamp((t-s.start)/Math.max(1,s.end-s.start)),
      travel:clamp((t-s.start)/Math.max(1,s.impact-s.start)),
      impactProgress:t<s.impact?-1:clamp((t-s.impact)/Math.max(1,s.end-s.impact))}));
  }
  function numberFrames(timeline,p){
    const t=clamp(p)*timeline.durationMs,out=[];
    for(const s of timeline.segments){
      const q=(t-s.impact)/Math.max(1,Math.min(200,timeline.durationMs-s.impact));
      if(q<0||q>=1)continue;
      const merged=new Map();
      for(const h of s.hits){
        const old=merged.get(h.uid);
        if(old){old.damage+=h.damage;old.absorbed+=h.absorbed;}
        else merged.set(h.uid,{...h});
      }
      for(const h of merged.values())out.push({...h,progress:q});
    }
    return out;
  }
  function routePose(path,q,style){
    q=clamp(q);const n=q*q*(3-2*q)*(path.length-1),i=Math.min(path.length-2,Math.floor(n));
    const pos=lerp(path[i],path[i+1],n-i);
    if(style==='gravity'){const a=path[i],b=path[i+1],arc=.12*Math.sin(Math.PI*(n-i));pos.x-=(b.y-a.y)*arc;pos.y+=(b.x-a.x)*arc;}
    return {...pos,lift:style==='fall'?Math.sin(Math.PI*q)*1.15:style==='arc'?Math.sin(Math.PI*q)*.16:0,opacity:style==='swap'?.35+.65*Math.abs(2*q-1):1};
  }
  // Meteor motion is vertical at both ends. The overhead transfer is hidden
  // at the apex, never a visible diagonal jump across the board.
  function meteorPose(origin,target,q){
    q=clamp(q);const height=2.65;
    if(q<.45){const u=q/.45;return {...origin,lift:height*(1-(1-u)**2),opacity:1,meteor:true};}
    if(q<.62){const u=(q-.45)/.17;return {...(u<.5?origin:target),lift:height,opacity:Math.abs(2*u-1),meteor:true};}
    const u=(q-.62)/.38;
    return {...target,lift:height*(1-u*u*u),opacity:1,meteor:true};
  }
  const CRATER_MS=1450;
  function meteorSegment(timeline){return timeline?.segments?.find(s=>s.gravity==='crash'&&s.origin&&s.target);}
  function meteorClock(scene){
    const s=meteorSegment(scene?.weaponTimeline);if(!s)return null;
    const duration=scene.weaponTimeline.durationMs,at=s.impact/duration;
    const stop=at+Math.min(.035,(1-at)*.12);
    return {duration:850,pace:{sourceDuration:duration,contactTimes:[at],knots:[
      {ms:0,p:0},{ms:230,p:at*.45},{ms:295,p:at*.62},{ms:455,p:at},
      {ms:470,p:stop},{ms:585,p:stop},{ms:850,p:1}]}};
  }
  function meteorImpactMs(scene){
    const s=meteorSegment(scene?.weaponTimeline);if(!s)return null;
    const at=s.impact/scene.weaponTimeline.durationMs,knots=scene.pace?.knots;
    if(!knots)return scene.duration*at;
    for(let i=1;i<knots.length;i++){const a=knots[i-1],b=knots[i];if(b.p>=at&&b.p>a.p)return a.ms+(b.ms-a.ms)*(at-a.p)/(b.p-a.p);}
    return scene.duration;
  }
  function meteorResidue(scene,elapsed){
    const s=meteorSegment(scene?.weaponTimeline),impact=meteorImpactMs(scene);
    if(!s||impact===null||elapsed<impact||elapsed>=impact+CRATER_MS)return null;
    return {target:s.target,cells:s.cells,age:elapsed-impact};
  }
  function drawMeteorCrater(ctx,residue,v){
    if(!residue||residue.age<0||residue.age>=CRATER_MS)return false;
    const at=center(v,residue.target),size=v.cell,age=residue.age;
    const fade=1-clamp((age-570)/(CRATER_MS-570)),radius=size*(.78+.14*clamp(age/100));
    const poly=(scale,offset=0)=>Array.from({length:15},(_,i)=>{
      const t=i*Math.PI*2/15+offset,r=radius*scale*(.89+.12*Math.sin(i*7.31));
      return {x:at.x+Math.cos(t)*r,y:at.y+Math.sin(t)*r*.72};});
    const shape=pts=>{ctx.beginPath();pts.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x,p.y));ctx.closePath();};
    ctx.save();ctx.beginPath();for(const tile of residue.cells||[])ctx.rect(v.ox+tile.x*size,v.oy+tile.y*size,size,size);ctx.clip();
    ctx.globalAlpha=fade*.76;ctx.fillStyle='#513427';shape(poly(1.16));ctx.fill();
    ctx.fillStyle='#201d22';shape(poly(.84,.14));ctx.fill();
    ctx.fillStyle='#121319';shape(poly(.55));ctx.fill();
    ctx.strokeStyle='#b07c57';ctx.lineWidth=Math.max(1,size*.052);shape(poly(.93));ctx.stroke();
    for(let i=0;i<11;i++){
      const t=i*Math.PI*2/11+.2,r=radius*(1.14+(i%4)*.24);
      const a={x:at.x+Math.cos(t)*radius*.62,y:at.y+Math.sin(t)*radius*.48};
      const b={x:at.x+Math.cos(t+.13)*r*.75,y:at.y+Math.sin(t+.13)*r*.52};
      const c={x:at.x+Math.cos(t)*r,y:at.y+Math.sin(t)*r*.74};
      ctx.strokeStyle='#241b21';ctx.globalAlpha=fade*.88;ctx.lineWidth=Math.max(1,size*.042);line(ctx,[a,b,c]);
      ctx.strokeStyle='#e7a86c';ctx.globalAlpha=fade*.43*(1-clamp(age/850));ctx.lineWidth=Math.max(1,size*.018);line(ctx,[a,b]);
    }
    ctx.restore();return true;
  }
  function drawMeteor(ctx,s,v,above,reduced){
    const size=v.cell,origin=center(v,s.origin),target=center(v,s.target),q=s.travel,b=s.impactProgress;
    ctx.save();ctx.lineCap='round';
    if(b<0){
      const pose=meteorPose(s.origin,s.target,q),ground=center(v,pose),head={x:ground.x,y:ground.y-pose.lift*size};
      if(!above){
        ctx.strokeStyle='#b99aee';ctx.lineWidth=Math.max(1,size*.035);ctx.globalAlpha=.5;ring(ctx,target,size*(.7-.35*q));
        ctx.strokeStyle='#e9bb78';ctx.globalAlpha=.6;ring(ctx,origin,size*(.38+.25*(1-q)));
      }else if(!reduced){
        const fall=q>=.62,tail=size*(fall?(.65+1.55*((q-.62)/.38)**2):.85);
        ctx.translate(head.x,head.y);ctx.globalAlpha=.76*pose.opacity;
        for(const [color,width,alpha] of [['#7351bd',.5,.3],['#d5a1ff',.27,.65],['#ffd090',.12,.95]]){
          ctx.strokeStyle=color;ctx.lineWidth=size*width;ctx.globalAlpha=alpha*pose.opacity;
          line(ctx,[{x:0,y:fall?-tail:tail*.8},{x:0,y:0}]);
        }
        if(fall){ctx.fillStyle='#fff0b3';ctx.globalAlpha=.85;ctx.beginPath();ctx.arc(0,0,size*.18,0,Math.PI*2);ctx.fill();}
      }
    }else if(!above){
      const shock=1-(1-b)**3;
      ctx.beginPath();for(const tile of s.cells)ctx.rect(v.ox+tile.x*size,v.oy+tile.y*size,size,size);ctx.clip();
      for(const [color,width,alpha] of [['#7b50a8',.17,.36],['#efad64',.075,.86],['#fff0bf',.025,.9]]){
        ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,size*width);ctx.globalAlpha=(1-b)**1.4*alpha;
        ctx.beginPath();ctx.ellipse(target.x,target.y,size*(.24+shock*3.25),size*(.16+shock*2.35),0,0,Math.PI*2);ctx.stroke();
      }
    }else{
      const burst=1-(1-b)**2;
      ctx.globalAlpha=(1-b)**3*.9;ctx.fillStyle='#fff1c9';ctx.beginPath();ctx.ellipse(target.x,target.y,size*(.2+burst*.7),size*(.16+burst*.52),0,0,Math.PI*2);ctx.fill();
      if(!reduced)for(let i=0;i<18;i++){
        const t=i*2.399963,dist=size*(.25+burst*(.7+i%5*.29)),x=target.x+Math.cos(t)*dist,y=target.y+Math.sin(t)*dist*.72-size*Math.sin(Math.PI*b)*(.25+i%4*.19);
        ctx.globalAlpha=(1-b)**1.4;ctx.fillStyle=i%3===0?'#ffd798':'#9c694a';
        ctx.beginPath();ctx.moveTo(x,y-size*.09);ctx.lineTo(x+size*.07,y+size*.06);ctx.lineTo(x-size*.06,y+size*.035);ctx.closePath();ctx.fill();
      }
    }
    ctx.restore();
  }
  // The core is a compact, dark stellar body, with a gold accretion rim and
  // violet orbit streams. It lives in the ground layer, never over HP bars.
  function coreSegment(timeline){return timeline?.segments?.find(s=>['birth','pull'].includes(s.gravity)&&s.origin);}
  function coreClock(scene){
    const s=coreSegment(scene?.weaponTimeline);if(!s)return null;
    const duration=scene.weaponTimeline.durationMs,at=s.impact/duration,begin=s.start/duration;
    const birth=s.gravity==='birth',stop=at+Math.min(.035,(1-at)*.18);
    const contact=birth?435:245,hold=birth?70:40,end=birth?690:410;
    const knots=[{ms:0,p:0}];
    if(begin>0)knots.push({ms:65,p:begin});
    knots.push({ms:birth?270:140,p:begin+(at-begin)*.52},{ms:contact,p:at},
      {ms:contact+10,p:stop},{ms:contact+10+hold,p:stop},{ms:end,p:1});
    return {duration:end,pace:{sourceDuration:duration,contactTimes:[at],knots}};
  }
  function coreEffectTiles(scenes){
    return scenes.flatMap(scene=>{const s=coreSegment(scene?.weaponTimeline);return s?[s.origin]:[];});
  }
  function drawCoreBody(ctx,a,size,phase,{strength=1,scale=1,alpha=1,reduced=false}={}){
    const r=size*.24*scale,spin=reduced?0:phase;
    ctx.save();ctx.translate(a.x,a.y);ctx.lineCap='round';
    const disk=(radius,color,opacity)=>{ctx.globalAlpha=alpha*opacity;ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,Math.max(.1,radius),0,Math.PI*2);ctx.fill();};
    disk(r*1.75,'#7a4db4',.15);disk(r*1.34,'#a77de2',.18);
    ctx.strokeStyle='#a77bea';ctx.globalAlpha=alpha*.55;ctx.lineWidth=Math.max(1,size*.035);
    ctx.beginPath();ctx.ellipse(0,0,r*2.15,r*.87,-.38+Math.sin(spin*.3)*.16,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#e5b76d';ctx.globalAlpha=alpha*.8;
    ctx.beginPath();ctx.ellipse(0,0,r*1.78,r*.69,.42,spin,spin+Math.PI*1.55);ctx.stroke();
    ctx.shadowColor='#c18dff';ctx.shadowBlur=size*.18*strength;
    disk(r,'#130d23',.98);
    ctx.shadowBlur=0;ctx.strokeStyle='#dcb9fa';ctx.globalAlpha=alpha*.9;ctx.lineWidth=Math.max(1,size*.03);ring(ctx,{x:0,y:0},r);
    disk(r*.68,'#2e1a46',.8);disk(r*.28,'#f0bf80',.95);
    if(!reduced)for(let i=0;i<8;i++){
      const angle=spin+i*Math.PI/4,rr=r*(1.28+(i%3)*.29);
      const x=Math.cos(angle)*rr,y=Math.sin(angle)*rr*.68;
      ctx.fillStyle=i%2?'#d6aaff':'#ffda96';ctx.globalAlpha=alpha*(.45+(i%3)*.22);
      ctx.beginPath();ctx.arc(x,y,Math.max(.8,size*.023),0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  function drawCorePulse(ctx,s,v,above,reduced){
    const a=center(v,s.origin),size=v.cell,q=s.travel,b=s.impactProgress,birth=s.gravity==='birth';
    ctx.save();ctx.lineCap='round';
    if(!above){
      // Clip the broad field to committed affected cells. Keep the actual
      // core itself legible even when there is no enemy on the field.
      ctx.save();ctx.beginPath();for(const p of s.cells)ctx.rect(v.ox+p.x*size,v.oy+p.y*size,size,size);ctx.clip();
      const contraction=b<0?1-q:0,fade=b<0?.8:Math.max(0,1-b);
      for(let i=0;i<3;i++){
        const radius=size*(.38+(2.6-i*.67)*contraction+(b>=0?b*.22:0));
        ctx.globalAlpha=fade*(.35-i*.055);ctx.strokeStyle=i===1?'#edbd79':'#9c75e2';ctx.lineWidth=Math.max(1,size*(i===0?.055:.027));ring(ctx,a,radius);
      }
      if(!reduced&&b<0)for(let i=0;i<12;i++){
        const angle=i*Math.PI/6+q*1.7,radius=size*(.45+(1-q)*(1.45+(i%4)*.38));
        const tail=radius+size*(.28+.38*q);
        ctx.globalAlpha=.35+.45*q;ctx.strokeStyle=i%3?'#b78af7':'#f6c57f';ctx.lineWidth=Math.max(1,size*.032);
        ctx.beginPath();ctx.moveTo(a.x+Math.cos(angle-.35)*tail,a.y+Math.sin(angle-.35)*tail);
        ctx.quadraticCurveTo(a.x+Math.cos(angle)*tail*.85,a.y+Math.sin(angle)*tail*.85,a.x+Math.cos(angle+.24)*radius,a.y+Math.sin(angle+.24)*radius);ctx.stroke();
      }
      // Each tether follows only an actual server-confirmed displacement.
      if(b<0)for(const move of s.moves){
        if(move.style!=='gravity')continue;
        const pos=center(v,routePose(move.path,q,move.style));
        const dx=a.x-pos.x,dy=a.y-pos.y;
        ctx.strokeStyle='#b58be9';ctx.globalAlpha=.32+.38*q;ctx.lineWidth=Math.max(1,size*.04);
        ctx.beginPath();ctx.moveTo(pos.x,pos.y);ctx.quadraticCurveTo(pos.x+dx*.53-dy*.15,pos.y+dy*.53+dx*.15,a.x,a.y);ctx.stroke();
      }
      if(b>=0){ctx.strokeStyle='#f9d9a2';ctx.lineWidth=Math.max(1,size*.045);ctx.globalAlpha=(1-b)**2*.85;ring(ctx,a,size*(.30+.52*b));}
      ctx.restore();
      const scale=birth&&b<0?.25+.75*clamp(q*2.2):1;
      drawCoreBody(ctx,a,size,q*4,{strength:b<0?.8+q*.5:1.25*(1-b),scale,alpha:birth&&b<0?.45+.55*q:1,reduced});
    }else if(b>=0){
      // A compact collapse flash and small hit sparks, not a second attack.
      ctx.globalAlpha=(1-b)**3*.72;ctx.fillStyle='#fff0c8';ctx.beginPath();ctx.arc(a.x,a.y,size*(.14+.14*b),0,Math.PI*2);ctx.fill();
      if(!reduced)for(const hit of s.hits.slice(0,16)){
        if(!hit.cell||!(hit.damage||hit.absorbed))continue;
        const pos=center(v,hit.cell);
        ctx.globalAlpha=(1-b)**2*.72;ctx.strokeStyle='#ddbcfa';ctx.lineWidth=Math.max(1,size*.035);ring(ctx,pos,size*(.12+.25*b));
      }
    }
    ctx.restore();
  }
  function motionPose(timeline,id,p){
    const t=clamp(p)*timeline.durationMs;let pose=null;
    for(const s of timeline.segments)for(const m of s.moves){
      const approach=m.style==='dash'||m.style==='gravity'||s.gravity==='crash'&&m.style==='fall'||s.mirror&&m.style==='swap';
      const start=approach||['fall','swap'].includes(m.style)?s.start:s.impact;
      if(m.uid!==id)continue;
      if(t<start){if(!pose)pose={...m.path[0],lift:0,opacity:1};continue;}
      const q=(t-start)/Math.max(1,(approach?s.impact:s.end)-start);
      pose=s.gravity==='crash'&&m.style==='fall'?meteorPose(m.path[0],m.path.at(-1),q):routePose(m.path,q,m.style);
    }
    return pose;
  }
  function sample(timeline,before,after,p){
    const t=clamp(p)*timeline.durationMs;
    return before.map(a=>{
      const final=after.find(b=>b.uid===a.uid),pose=motionPose(timeline,a.uid,p);
      let hp=a.hp,shield=a.shield||0,flash=0;
      for(const s of timeline.segments)if(t>=s.impact){
        const q=clamp((t-s.impact)/Math.max(1,Math.min(75,s.end-s.impact)));
        for(const h of s.hits.filter(h=>h.uid===a.uid)){hp-=h.damage*q;shield-=h.absorbed*q;flash=Math.max(flash,Math.sin(Math.PI*q)*.75);}
      }
      const out={...a,...pose,hp:Math.max(0,hp),shield:Math.max(0,shield),flash,lift:pose?.lift||0,opacity:pose?.opacity??1,scaleX:1,scaleY:1};
      if(p>=1&&final)Object.assign(out,final,{lift:0,opacity:1,flash:0,scaleX:1,scaleY:1});
      return out;
    });
  }
  const center=(v,p)=>({x:v.ox+(p.x+.5)*v.cell,y:v.oy+(p.y+.5)*v.cell});
  function line(ctx,pts){if(pts.length<2)return;ctx.beginPath();pts.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x,p.y));ctx.stroke();}
  function ring(ctx,p,r){ctx.beginPath();ctx.arc(p.x,p.y,Math.max(1,r),0,Math.PI*2);ctx.stroke();}
  function silhouette(ctx,a,size,color,alpha){
    ctx.fillStyle=color;ctx.strokeStyle=color;ctx.globalAlpha=alpha;
    ctx.beginPath();ctx.arc(a.x,a.y-size*.22,size*.12,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(a.x-size*.17,a.y+size*.3);ctx.lineTo(a.x-size*.1,a.y-size*.1);ctx.lineTo(a.x+size*.1,a.y-size*.1);ctx.lineTo(a.x+size*.17,a.y+size*.3);ctx.closePath();ctx.fill();
    ring(ctx,a,size*.35);
  }
  function clockRing(ctx,a,r,angle,color,alpha){
    ctx.strokeStyle=color;ctx.globalAlpha=alpha;ring(ctx,a,r);ring(ctx,a,r*.79);
    for(let i=0;i<12;i++){const t=angle+i*Math.PI/6,f=i%3===0?.65:.82;
      line(ctx,[{x:a.x+Math.cos(t)*r*f,y:a.y+Math.sin(t)*r*f},{x:a.x+Math.cos(t)*r,y:a.y+Math.sin(t)*r}]);}
  }
  const TIME_SOUNDS=Object.freeze(['prism-sword','prism-crystal','weave-domain']);
  function timeSoundCues(timeline,id){
    const s=timeline?.segments?.find(s=>s.time);
    if(!s||!['time-slash','time-double','time-union'].includes(id))return [];
    return [{at:s.start,id:'prism-sword',volume:.31,rate:id==='time-union'?.78:1.05},
      {at:s.impact,id:id==='time-union'?'weave-domain':'prism-crystal',volume:.34,rate:id==='time-union'?.82:1.15}];
  }
  function advanceTimeSound(timeline,id,elapsed,played,play,key){
    const cues=timeSoundCues(timeline,id);if(!cues.length)return false;let due=null;
    cues.forEach((cue,i)=>{if(elapsed>=cue.at&&!played.has(i)){played.add(i);due={...cue,index:i};}});
    if(due&&elapsed-due.at<=100)play(due.id,{volume:due.volume,rate:due.rate,key:key+':time:'+due.index});
    return true;
  }
  const PRISM_SOUNDS=Object.freeze(['prism-sword','prism-crystal','prism-split']);
  const isPrism=id=>['prism-slash','prism-reflect','prism-scatter'].includes(id);
  // The timeline's committed collision/hit data controls cues. One cue per
  // causal beat, never per ray or victim, including an empty wall collision.
  function prismSoundCues(timeline,id){
    if(!isPrism(id)||!timeline?.segments?.length)return [];
    const root=timeline.segments[0],cues=[{at:root.start,id:PRISM_SOUNDS[0],volume:.34}];
    const impact=s=>s.rays.some(r=>r.collision)||s.hits.some(h=>h.damage||h.absorbed);
    if(impact(root))cues.push({at:root.impact,id:PRISM_SOUNDS[1],volume:.32});
    const secondary=timeline.segments.filter(s=>s.start===root.impact);
    const beat=secondary.find(impact);
    if(beat)cues.push({at:beat.impact,id:id==='prism-scatter'&&timeline.segments.some(s=>s.start===beat.impact)?PRISM_SOUNDS[2]:PRISM_SOUNDS[1],volume:.29});
    return cues;
  }
  function advancePrismSound(timeline,id,elapsed,played,play,key){
    if(!isPrism(id)||!timeline)return false;
    const cues=prismSoundCues(timeline,id);
    let due=null;
    cues.forEach((cue,i)=>{
      if(elapsed<cue.at||played.has(i))return;
      played.add(i);due={...cue,index:i};
    });
    // A stalled frame must never queue multiple old sounds on resume.
    if(due&&elapsed-due.at<=100)play(due.id,{volume:due.volume,key:key+':prism:'+due.index});
    return true;
  }
  const BELL_SOUNDS=Object.freeze(['bell-wave']);
  const isBell=id=>['bell-strike','bell-shock','bell-echo'].includes(id);
  function bellSoundCues(timeline,id){
    if(!isBell(id)||!timeline?.segments?.length)return [];
    return timeline.segments.filter(s=>s.bell).map((s,i)=>({at:s.impact,id:BELL_SOUNDS[0],volume:.36-i*.035,rate:Math.max(.78,1.08-i*.10)}));
  }
  function advanceBellSound(timeline,id,elapsed,played,play,key){
    if(!isBell(id)||!timeline)return false;
    let due=null;
    bellSoundCues(timeline,id).forEach((cue,i)=>{
      if(elapsed<cue.at||played.has(i))return;
      played.add(i);due={...cue,index:i};
    });
    if(due&&elapsed-due.at<=100)play(due.id,{volume:due.volume,rate:due.rate,key:key+':bell:'+due.index});
    return true;
  }
  const WEAVE_SOUNDS=Object.freeze(['weave-thread','weave-domain']);
  function weaveSoundCues(timeline,id){
    const s=timeline?.segments?.find(s=>s.weave===id);
    if(!s)return [];
    return [{at:id==='weave-mark'?s.impact:Math.floor(s.impact*.45),id:WEAVE_SOUNDS[0],volume:.31},...(id==='weave-mark'?[]:[{at:s.impact,id:WEAVE_SOUNDS[1],volume:.34}])];
  }
  function advanceWeaveSound(timeline,id,elapsed,played,play,key){
    const cues=weaveSoundCues(timeline,id);
    if(!cues.length)return false;
    let due=null;
    cues.forEach((cue,i)=>{if(elapsed>=cue.at&&!played.has(i)){played.add(i);due={...cue,index:i};}});
    if(due&&elapsed-due.at<=100)play(due.id,{volume:due.volume,key:key+':weave:'+due.index});
    return true;
  }
  // Same six-point knuckle silhouette and three knuckle grooves as V1.
  // Only palette and energy trail vary; V2 impact markers remain authoritative.
  const fistPalettes={
    'bell-strike':{fill:'#5b321e',edge:'#ffc77b',bright:'#fff2c9',glow:'#e8a45e'},
    'mirror-strike':{fill:'#34294e',edge:'#c8b9ff',bright:'#f5eaff',glow:'#a884ed'},
    'gravity-strike':{fill:'#31213f',edge:'#e7bd83',bright:'#fff2ca',glow:'#a27be9'}
  };
  function drawWeaponFist(ctx,s,v,skill,reduced){
    const colors=fistPalettes[skill];if(!colors||s.kind!=='ray'||s.mirrorSuppressed||!s.origin||!s.cells.length)return false;
    const start=center(v,s.origin),end=center(v,s.rays[0]?.cells.at(-1)||s.target||s.cells.at(-1));
    const size=v.cell,angle=Math.atan2(end.y-start.y,end.x-start.x);
    const q=s.travel,b=s.impactProgress,at=lerp(start,end,q*q),alpha=b<0?Math.min(1,.25+q*2.8):Math.max(0,1-b*1.7);
    const scale=skill==='gravity-strike'?1.24:skill==='bell-strike'?1.12:1.02;
    ctx.save();ctx.translate(at.x,at.y);ctx.rotate(angle);ctx.lineCap='round';
    if(!reduced){for(let i=3;i>=1;i--){ctx.globalAlpha=alpha*.15/i;ctx.strokeStyle=colors.glow;ctx.lineWidth=size*.07;line(ctx,[{x:-size*(.28+i*.19),y:0},{x:-size*.18,y:0}]);}}
    ctx.globalAlpha=alpha*(s.mirrorAvatar?.72:1);ctx.fillStyle=s.mirrorAvatar?'#3a2458':colors.fill;
    ctx.strokeStyle=s.mirrorAvatar?'#cbb0ff':colors.edge;ctx.shadowColor=colors.glow;ctx.shadowBlur=reduced?0:size*.18;
    ctx.lineWidth=Math.max(1,size*.035);
    const u=size*scale;ctx.beginPath();ctx.moveTo(-u*.25,-u*.20);
    ctx.lineTo(u*.10,-u*.20);ctx.lineTo(u*.24,-u*.12);ctx.lineTo(u*.24,u*.12);
    ctx.lineTo(u*.10,u*.20);ctx.lineTo(-u*.25,u*.20);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.shadowBlur=0;ctx.strokeStyle=colors.bright;ctx.lineWidth=Math.max(1,size*.018);
    for(let i=-1;i<=1;i++)line(ctx,[{x:-u*.05,y:i*u*.095},{x:u*.17,y:i*u*.095}]);
    ctx.restore();return true;
  }
  function mirrorSeal(ctx,a,size,q,alpha,reduced){
    ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle='#d6b6ff';ctx.lineWidth=Math.max(1,size*.035);
    ring(ctx,a,size*(.26+.15*q));ring(ctx,a,size*.53);
    for(let i=0;i<4;i++){const t=i*Math.PI/2+(reduced?0:q*.75),r=size*.51;
      const pos=(d,k)=>({x:a.x+Math.cos(t+d)*r*k,y:a.y+Math.sin(t+d)*r*k});
      line(ctx,[pos(-.18,.82),pos(0,1.19),pos(.18,.82)]);
    }
    ctx.restore();
  }
  function mirrorBurst(ctx,a,size,b,reduced){
    const q=1-(1-b)**3;ctx.save();
    ctx.globalAlpha=(1-b)**3*.85;ctx.fillStyle='#f4e6ff';ctx.beginPath();ctx.arc(a.x,a.y,size*(.16+.34*q),0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=(1-b)**2*.78;ctx.strokeStyle='#c0a0ff';ctx.lineWidth=Math.max(1,size*.05);ring(ctx,a,size*(.3+.93*q));
    if(!reduced)for(let i=0;i<12;i++){
      const t=i*2.399963,r=size*(.24+q*(.55+i%3*.22)),x=a.x+Math.cos(t)*r,y=a.y+Math.sin(t)*r;
      ctx.fillStyle=i%3?'#a988f0':'#f2e7ff';ctx.globalAlpha=(1-b)**1.5*.8;
      ctx.beginPath();ctx.moveTo(x,y-size*.09);ctx.lineTo(x+size*.07,y+size*.045);ctx.lineTo(x-size*.045,y+size*.08);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  function mirrorRibbon(ctx,from,to,size,q,alpha,reduced){
    const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
    ctx.save();ctx.lineCap='round';
    for(const sign of [-1,1]){
      const pts=[];for(let i=0;i<=24;i++){const t=i/24,offset=reduced?0:sign*size*.28*Math.sin(Math.PI*t)*Math.sin(t*3*Math.PI-q*5);
        pts.push({x:from.x+dx*t+nx*offset,y:from.y+dy*t+ny*offset});}
      ctx.strokeStyle=sign<0?'#9767e9':'#ead7ff';ctx.globalAlpha=alpha*.66;ctx.lineWidth=Math.max(1,size*(sign<0?.10:.035));line(ctx,pts);
      if(!reduced){const head=pts[Math.round((sign<0?q:1-q)*24)];ctx.fillStyle='#f4eaff';ctx.globalAlpha=alpha*.95;ctx.beginPath();ctx.arc(head.x,head.y,size*.085,0,Math.PI*2);ctx.fill();}
    }
    ctx.restore();
  }
  function drawMirrorExtra(ctx,s,v,above,skill,reduced){
    if(!s.origin||s.mirrorSuppressed)return;
    const a=center(v,s.origin),size=v.cell,q=s.travel,b=s.impactProgress;
    if(skill==='mirror-summon'){
      if(!above){
        if(s.mirrorCenter&&s.mirrorAvatar){const pivot=center(v,s.mirrorCenter);mirrorSeal(ctx,pivot,size,q,.82,reduced);mirrorRibbon(ctx,pivot,a,size,q,.45*(1-Math.max(0,b)),reduced);}
        if(s.mirrorAvatar){mirrorSeal(ctx,a,size,q,.85*(1-Math.max(0,b)),reduced);
          if(b<0)silhouette(ctx,a,size,'#e2c7ff',.18+.50*q);}
      }else if(s.mirrorAvatar&&b>=0){mirrorBurst(ctx,a,size,b,reduced);}
    }else if(skill==='mirror-swap'){
      if(s.mirrorRoute&&s.target){
        if(!above){mirrorRibbon(ctx,a,center(v,s.target),size,q,.88*(1-Math.max(0,b)),reduced);}
        else if(b>=0)for(const cell of s.cells){const pos=center(v,cell);ctx.save();ctx.globalAlpha=(1-b)**2*.68;ctx.strokeStyle='#dabfff';ctx.lineWidth=Math.max(1,size*.032);ring(ctx,pos,size*(.09+.18*b));ctx.restore();}
      }else if(s.mirror&&s.kind==='shock'){
        if(!above)mirrorSeal(ctx,a,size,q,.8*(1-Math.max(0,b)),reduced);
        else if(b>=0)mirrorBurst(ctx,a,size,b,reduced);
      }
    }else if(skill==='mirror-strike'&&s.mirror&&above&&b>=0){
      for(const hit of s.hits.slice(0,8))if(hit.cell&&(hit.damage||hit.absorbed))mirrorBurst(ctx,center(v,hit.cell),size*.56,b,reduced);
    }
  }
  // Travelling crescent brush, following the same layered silhouette as Wind Slash.
  // All paths come from the committed V2 timeline, never the player's aim.
  const swordPalettes=Object.freeze({
    'prism-slash':{edge:'#9ee8ff',core:'#f4fcff',glow:'#579bff'},
    'weave-mark':{edge:'#84f5c6',core:'#eefff4',glow:'#279e79'}
  });
  function clipTiles(ctx,v,cells){
    ctx.beginPath();
    for(const p of cells)ctx.rect(v.ox+p.x*v.cell,v.oy+p.y*v.cell,v.cell,v.cell);
    ctx.clip();
  }
  const TIME_SCAR_MS=Object.freeze({'time-slash':1800,'time-double':2200,'time-union':2600,'qingyun-cut-cloud':700,'qingyun-return-wind':1000,'qingyun-open-sky':4000});
  // Temporal rays are exact center-to-center straight blades, not the
  // staircase formed by the discrete hit cells. Clip to authoritative tiles.
  function timeRay(ctx,ray,v,q,alpha,echo,scar=false,reduced=false){
    const cells=ray.cells;if(cells.length<2)return;
    const a=center(v,cells[0]),z=center(v,cells.at(-1)),b=lerp(a,z,q),size=v.cell;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<.001)return;
    const nx=-dy/len,ny=dx/len;
    const outer=echo?'#9d6bd1':'#ad7435',edge=echo?'#e0bbff':'#ffd17a';
    ctx.save();clipTiles(ctx,v,cells);ctx.lineCap='butt';
    for(const [color,width,opacity] of scar?
      [['#39212f',.29,.72],[outer,.19,.82],[edge,.09,.86],['#ffefb3',.025,.92]]:
      [[outer,.53,.32],[edge,.31,.72],['#ffe5ab',.17,.95],['#fff9e8',.062,1]]){
      ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,size*width);ctx.globalAlpha=alpha*opacity;
      ctx.shadowColor=edge;ctx.shadowBlur=!scar&&!reduced?size*.14:0;line(ctx,[a,b]);
    }
    ctx.shadowBlur=0;
    if(!scar){
      const width=size*.17,back=lerp(a,b,Math.max(0,1-size*.65/len));
      ctx.globalAlpha=alpha*.96;ctx.fillStyle='#fff6d5';
      ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(back.x+nx*width,back.y+ny*width);
      ctx.lineTo(back.x-nx*width,back.y-ny*width);ctx.closePath();ctx.fill();
    }
    if(!reduced){
      for(let i=0;i<Math.min(20,Math.ceil(len/size*5));i++){
        const t=(i+.5)/Math.min(20,Math.ceil(len/size*5)),p=lerp(a,b,t),sign=i%2?1:-1;
        const offset=size*(.11+(i%3)*.035)*sign;
        ctx.globalAlpha=alpha*(scar?.5:.78);ctx.strokeStyle=edge;ctx.lineWidth=Math.max(1,size*.025);
        const u={x:p.x+nx*offset,y:p.y+ny*offset};
        line(ctx,[u,{x:u.x+dx/len*size*.16,y:u.y+dy/len*size*.16}]);
      }
    }
    ctx.restore();
  }
  function timeBurst(ctx,s,v,reduced){
    const b=s.impactProgress;if(b<0||b>=1)return;
    const size=v.cell,q=1-(1-b)**3,seen=new Set();
    ctx.save();clipTiles(ctx,v,[...(s.origin?[s.origin]:[]),...s.cells]);
    for(const h of s.hits){
      if(!h.cell||!(h.damage||h.absorbed))continue;
      const key=h.cell.x+','+h.cell.y;if(seen.has(key)||seen.size>=16)continue;seen.add(key);
      const p=center(v,h.cell),r=size*(.12+q*.37);
      ctx.globalAlpha=(1-b)**2*.94;ctx.fillStyle='#fff5c9';
      ctx.beginPath();ctx.moveTo(p.x-r,p.y);ctx.lineTo(p.x,p.y-r);ctx.lineTo(p.x+r,p.y);ctx.lineTo(p.x,p.y+r);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#ffc66c';ctx.lineWidth=Math.max(1,size*.075);ring(ctx,p,size*(.16+q*.52));
      if(!reduced)for(let i=0;i<12;i++){
        const t=i*Math.PI/6,inner=size*(.12+.22*q),outer=inner+size*(.17+.19*q);
        ctx.strokeStyle=i%2?'#c29aff':'#fff3c2';ctx.lineWidth=Math.max(1,size*.035);
        line(ctx,[{x:p.x+Math.cos(t)*inner,y:p.y+Math.sin(t)*inner},{x:p.x+Math.cos(t)*outer,y:p.y+Math.sin(t)*outer}]);
      }
    }
    ctx.restore();
  }
  function timeImpactMs(scene){
    if(scene?.kind==='cast'&&String(scene.skill).startsWith('qingyun-')&&scene.origin&&scene.cells?.length)
      {const at=scene.impactStart??({'qingyun-cut-cloud':.40,'qingyun-return-wind':.42,'qingyun-open-sky':.48}[scene.skill]||.4),knots=scene.pace?.knots;
       if(knots)for(let i=1;i<knots.length;i++){const a=knots[i-1],b=knots[i];if(b.p>=at&&b.p>a.p)return a.ms+(b.ms-a.ms)*(at-a.p)/(b.p-a.p);}
       return scene.duration*at;}
    const t=scene?.weaponTimeline,s=t?.segments?.find(s=>s.time&&s.rays.length);if(!s)return null;
    const at=s.impact/t.durationMs,knots=scene.pace?.knots;
    if(knots)for(let i=1;i<knots.length;i++){const a=knots[i-1],b=knots[i];if(b.p>=at&&b.p>a.p)return a.ms+(b.ms-a.ms)*(at-a.p)/(b.p-a.p);}
    return scene.duration*at;
  }
  function timeResidue(scene,elapsed){
    const impact=timeImpactMs(scene);if(impact===null)return null;
    const lifetime=TIME_SCAR_MS[scene.skill]||1800,age=elapsed-impact;
    if(age<0||age>=lifetime)return null;
    if(String(scene.skill).startsWith('qingyun-'))return {founder:true,skill:scene.skill,origin:scene.origin,cells:scene.cells,age,lifetime};
    const rays=scene.weaponTimeline.segments.filter(s=>s.time).flatMap(s=>s.rays.map(ray=>({ray,echo:s.timeEcho}))).slice(0,4);
    return rays.length?{rays,age,lifetime}:null;
  }
  function drawTimeScars(ctx,residue,v){
    if(!residue||residue.age<0||residue.age>=residue.lifetime)return false;
    const fade=(1-clamp((residue.age-residue.lifetime*.35)/(residue.lifetime*.65)))**1.35;
    if(residue.founder){
      const points=[residue.origin,...residue.cells].map(p=>center(v,p));
      const first=points[0],last=points.reduce((best,p)=>Math.hypot(p.x-first.x,p.y-first.y)>Math.hypot(best.x-first.x,best.y-first.y)?p:best,first);
      const length=Math.hypot(last.x-first.x,last.y-first.y);if(length<1)return true;
      const nx=-(last.y-first.y)/length,ny=(last.x-first.x)/length,ultimate=residue.skill==='qingyun-open-sky';
      const age=residue.age/residue.lifetime,scale=ultimate?1.35:.85;
      ctx.save();try{
        // The glowing fringe may spill outside the original damage lane.
        // Other weapon scars retain their original tile clipping.
        ctx.beginPath();ctx.rect(v.ox,v.oy,v.width*v.cell,v.height*v.cell);ctx.clip();ctx.lineCap='round';
        ctx.strokeStyle='#57c6b6';ctx.globalAlpha=.14*fade;ctx.lineWidth=v.cell*(ultimate?1.75:1.10);line(ctx,[first,last]);
        for(const [ink,width,alpha] of [['#194e51',.48,.5],['#50b5a2',.29,.65],['#e8ca82',.12,.9],['#fffae1',.037,.98]]){
          ctx.strokeStyle=ink;ctx.globalAlpha=alpha*fade;ctx.lineWidth=Math.max(1,v.cell*width*scale);line(ctx,[first,last]);
        }
        for(let j=0;j<3;j++){
          const pts=[];for(let i=0;i<=24;i++){const t=i/24,base=lerp(first,last,t),offset=Math.sin(t*Math.PI*4-age*7+j*2.1)*Math.sin(t*Math.PI)*v.cell*.28*scale;
            pts.push({x:base.x+nx*offset,y:base.y+ny*offset});}
          ctx.strokeStyle=j===0?'#fff3be':'#8ce3cc';ctx.globalAlpha=fade*(.70-j*.12);ctx.lineWidth=Math.max(1,v.cell*.018);line(ctx,pts);
        }
      }finally{ctx.restore();}return true;
    }
    for(const {ray,echo} of residue.rays)timeRay(ctx,ray,v,1,.87*fade,echo,true);
    return true;
  }
  function drawSwordCrescent(ctx,s,v,skill,reduced){
    const palette=swordPalettes[skill];if(!palette||!s.rays.length)return false;
    const size=v.cell,travel=s.travel,b=s.impactProgress;
    const alpha=b<0?Math.min(1,.18+travel*3):(1-b)**1.55;
    ctx.save();clipTiles(ctx,v,[...(s.origin?[s.origin]:[]),...s.cells]);
    for(const ray of s.rays){
      const pts=ray.cells.map(p=>center(v,p)),n=pts.length-1;
      const position=t=>{const k=clamp(t)*n,i=Math.min(n-1,Math.floor(k));return lerp(pts[i],pts[i+1],k-i);};
      const end=pts[n],start=pts[0],angle=Math.atan2(end.y-start.y,end.x-start.x);
      const q=travel*travel*(3-2*travel);
      for(let i=reduced?0:2;i>=0;i--){
        const at=position(Math.max(0,q-i*.12)),u=size*(1-i*.16);
        ctx.save();ctx.translate(at.x,at.y);ctx.rotate(angle);
        ctx.globalAlpha=alpha*(i===0?.76:.27/i);
        ctx.fillStyle=i===0?palette.edge:palette.glow;
        ctx.shadowColor=palette.glow;ctx.shadowBlur=reduced?0:u*.18;
        // Filled curved blade, not a beam: a broad leading edge and tapered ends.
        ctx.beginPath();ctx.moveTo(-u*.34,-u*.46);
        ctx.quadraticCurveTo(u*.78,0,-u*.34,u*.46);
        ctx.quadraticCurveTo(u*.26,0,-u*.34,-u*.46);ctx.closePath();ctx.fill();
        ctx.shadowBlur=0;ctx.globalAlpha=alpha*(i===0?.98:.35/i);
        ctx.strokeStyle=palette.core;ctx.lineWidth=Math.max(1,u*.032);
        ctx.beginPath();ctx.moveTo(-u*.34,-u*.46);ctx.quadraticCurveTo(u*.78,0,-u*.34,u*.46);ctx.stroke();
        if(!reduced&&i===0){
          ctx.strokeStyle=palette.edge;ctx.globalAlpha=alpha*.68;ctx.lineWidth=Math.max(1,u*.028);
          for(let j=0;j<5;j++){
            const y=(j-2)*u*.14,x=-u*(.45+(j%2)*.16);
            line(ctx,[{x:x-u*.22,y:y*.7},{x,y}]);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();return true;
  }
  function swordImpact(ctx,s,v,skill,reduced){
    const palette=swordPalettes[skill]||(s.weave?{edge:'#8dffcc',core:'#effff5',glow:'#279e79'}:null);
    const b=s.impactProgress;if(!palette||b<0||b>=1)return;
    const size=v.cell,force=s.weave==='weave-domain'?1.28:s.weave==='weave-thread'?1.08:.9;
    const seen=new Set();ctx.save();
    for(const h of s.hits){
      if(!h.cell||!(h.damage>0||h.absorbed>0))continue;
      const key=h.cell.x+','+h.cell.y;if(seen.has(key)||seen.size>=16)continue;seen.add(key);
      const a=center(v,h.cell),q=1-(1-b)**3;
      ctx.globalAlpha=(1-b)**3*.86;ctx.fillStyle=palette.core;
      ctx.beginPath();ctx.arc(a.x,a.y,size*(.09+.14*q)*force,0,Math.PI*2);ctx.fill();
      ctx.globalAlpha=(1-b)**2*.86;ctx.strokeStyle=palette.edge;
      ctx.lineWidth=Math.max(1,size*.06);ring(ctx,a,size*(.18+.42*q)*force);
      if(!reduced){
        ctx.globalAlpha=(1-b)**1.6*.92;ctx.strokeStyle=palette.core;ctx.lineWidth=Math.max(1,size*.025);
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4+.22,inner=size*(.12+q*.36)*force,outer=inner+size*(.16+.10*(i%2))*force;
          line(ctx,[{x:a.x+Math.cos(angle)*inner,y:a.y+Math.sin(angle)*inner},{x:a.x+Math.cos(angle)*outer,y:a.y+Math.sin(angle)*outer}]);
        }
      }
    }
    ctx.restore();
  }
  function drawWeaveFormation(ctx,s,v,reduced){
    const pts=s.vertices.map(p=>center(v,p));if(pts.length<2)return;
    const size=v.cell,t=s.travel,b=s.impactProgress,domain=s.weave==='weave-domain';
    const alpha=b<0?.35+.65*t:(1-b)**1.4;
    const count=pts.length===2?1:pts.length,extend=Math.min(1,t*1.35);
    ctx.save();
    // Charge both ends, then snap the visible edges into place.
    for(const a of pts){
      ctx.globalAlpha=alpha*.85;ctx.strokeStyle='#d9fff0';ctx.lineWidth=Math.max(1,size*.035);
      ring(ctx,a,size*(.15+.22*t));ring(ctx,a,size*(.25+.22*t));
      if(!reduced)for(let j=0;j<4;j++){
        const k=j*Math.PI/2+t*.8,r=size*(.24+.22*t);
        line(ctx,[{x:a.x+Math.cos(k)*r,y:a.y+Math.sin(k)*r},{x:a.x+Math.cos(k)*(r+size*.12),y:a.y+Math.sin(k)*(r+size*.12)}]);
      }
    }
    ctx.save();clipTiles(ctx,v,s.cells);
    if(domain&&pts.length>2&&t>.45){
      ctx.save();ctx.beginPath();pts.forEach((a,i)=>ctx[i?'lineTo':'moveTo'](a.x,a.y));ctx.closePath();ctx.clip();
      ctx.fillStyle='#72efc3';ctx.globalAlpha=alpha*(b<0?.12*t:.34*(1-b));ctx.fill();
      if(!reduced){ctx.strokeStyle='#b8ffe2';ctx.lineWidth=Math.max(1,size*.025);ctx.globalAlpha=alpha*.46;
        for(const cell of s.cells.slice(0,196)){
          const a=center(v,cell);
          line(ctx,[{x:a.x-size*.48,y:a.y+size*.40},{x:a.x+size*.48,y:a.y-size*.40}]);
        }
      }
      ctx.restore();
    }
    for(let i=0;i<count;i++){
      const a=pts[i],z=pts[(i+1)%pts.length];
      for(const [width,color,opacity] of [[.23,'#219c77',.4],[.095,'#81ffd0',.95],[.028,'#f0fff7',1]]){
        ctx.globalAlpha=alpha*opacity;ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,size*width);
        line(ctx,[a,lerp(a,z,extend*.5)]);line(ctx,[z,lerp(z,a,extend*.5)]);
      }
    }
    if(b>=0){
      ctx.strokeStyle='#e4fff2';ctx.lineWidth=Math.max(1,size*.04);
      ctx.globalAlpha=(1-b)**2*.78;
      for(const cell of s.cells.slice(0,196)){
        const a=center(v,cell),height=size*(domain?.78:.40)*(1-b);
        line(ctx,[{x:a.x-size*.16,y:a.y},{x:a.x,y:a.y-height},{x:a.x+size*.16,y:a.y}]);
      }
    }
    ctx.restore();ctx.restore();
  }
  function draw(ctx,timeline,p,v,above,{reduced=false,drawSegment,skill}={}){
    if(!timeline)return false;
    const size=v.cell,at=p=>center(v,p);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    const ms=clamp(p)*timeline.durationMs;
    if(!above)for(const s of timeline.segments){
      if(!s.chargeMs||!s.origin||ms<s.start-s.chargeMs||ms>=s.start)continue;
      const a=at(s.origin),q=(ms-s.start+s.chargeMs)/s.chargeMs,r=size*(.08+.16*q);
      if(s.time){
        if(s.timeEcho&&s.timeConsume)silhouette(ctx,a,size,ink('gold'),.25+.22*q);
        clockRing(ctx,a,size*(.24+.15*q),reduced?0:-q*2.1,ink('gold'),.3+.55*q);
        continue;
      }
      ctx.strokeStyle='#effaff';ctx.lineWidth=Math.max(1,size*.045);ctx.globalAlpha=.25+.65*q;
      ring(ctx,a,r);line(ctx,[{x:a.x-r*1.7,y:a.y},{x:a.x,y:a.y-r*1.7},{x:a.x+r*1.7,y:a.y},{x:a.x,y:a.y+r*1.7},{x:a.x-r*1.7,y:a.y}]);
    }
    for(const s of active(timeline,p)){
      if(drawSegment?.(s)===true)continue;
      if(s.gravity==='crash'&&s.origin&&s.target){drawMeteor(ctx,s,v,above,reduced);continue;}
      if(['birth','pull'].includes(s.gravity)&&s.origin){drawCorePulse(ctx,s,v,above,reduced);continue;}
      const q=s.progress,b=s.impactProgress,origin=s.origin&&at(s.origin),target=s.target&&at(s.target),color=ink(s.tone);
      if(above)drawWeaponFist(ctx,s,v,skill,reduced);
      drawMirrorExtra(ctx,s,v,above,skill,reduced);
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(1,size*.045);
      if(!above){
        if(s.gravity&&origin){
          const a=s.gravity==='crash'?target:origin;
          if(a){
            const radius=s.gravity==='strike'?size*(.26+.2*(1-s.travel)):s.gravity==='crash'?size*(.35+1.5*(1-s.travel)):size*(.35+2.65*(1-s.travel));
            clockRing(ctx,a,radius,reduced?0:q*6,ink('violet'),.55*(1-q*.5));
            if(s.gravity!=='strike'){
              ctx.strokeStyle='#f4d38d';ctx.globalAlpha=.55*(1-q);ring(ctx,a,radius*.72);
              if(!reduced)for(let j=0;j<8;j++){const angle=j*Math.PI/4+q*7;const x=a.x+Math.cos(angle)*radius*.82,y=a.y+Math.sin(angle)*radius*.82;
                ctx.fillStyle='#e3be7a';ctx.fillRect(x-size*.035,y-size*.035,size*.07,size*.07);}
            }
          }
        }
        if(s.time&&origin){
          const fade=s.timeConsume&&ms>=380?clamp((550-ms)/170):1;
          clockRing(ctx,origin,size*(.39+(b>=0?.13*b:0)),reduced?0:-q*2.5,ink('gold'),.66*fade);
          if(s.timeConsume)silhouette(ctx,origin,size,ink('gold'),.45*fade);
          if(s.timeBirth&&b>=0){const born=at(s.timeBirthAt||s.origin),alpha=Math.min(1,b*4);silhouette(ctx,born,size,'#ffdf9f',.55*alpha);clockRing(ctx,born,size*(.36+.18*(1-b)),reduced?0:b*2.2,'#ffe2a3',.75*alpha);}
          if(s.timeConsume&&ms>=380&&!reduced){
            ctx.strokeStyle=ink('gold');ctx.globalAlpha=.7*fade;
            for(let i=0;i<8;i++){const t=i*Math.PI/4-q,r=size*(.38+(1-fade)*.5);line(ctx,[{x:origin.x+Math.cos(t)*r,y:origin.y+Math.sin(t)*r},{x:origin.x+Math.cos(t)*(r+.12*size),y:origin.y+Math.sin(t)*(r+.12*size)}]);}
          }
        }
        if(s.mirror&&origin){
          const alpha=s.mirrorSuppressed?.18:.6*(1-q*.6),r=size*(.24+.20*s.travel);
          ctx.strokeStyle=s.mirrorSummon?'#c3a1ff':color;ctx.globalAlpha=alpha;ring(ctx,origin,r);
          for(let i=0;i<4;i++){const a=i*Math.PI/2+q*.7;line(ctx,[{x:origin.x+Math.cos(a)*r,y:origin.y+Math.sin(a)*r},{x:origin.x+Math.cos(a)*r*1.24,y:origin.y+Math.sin(a)*r*1.24}]);}
          if(s.mirrorSummon&&s.mirrorAvatar&&b>=0)silhouette(ctx,origin,size,color,.48);
          if(s.mirrorSuppressed){ctx.strokeStyle='#9c90b9';ctx.globalAlpha=.38;line(ctx,[{x:origin.x-r,y:origin.y-r},{x:origin.x+r,y:origin.y+r}]);continue;}
          if(s.kind==='domain')for(const cell of s.cells){
            const a=at(cell);ctx.strokeStyle=color;ctx.globalAlpha=.55*(1-q);
            line(ctx,[origin,lerp(origin,a,s.travel)]);
          }
        }
        if(['shock','domain','crash','vortex'].includes(s.kind)){
          ctx.globalAlpha=.12*(1-q)+.07;
          for(const c of s.cells)ctx.fillRect(v.ox+c.x*size+1,v.oy+c.y*size+1,Math.max(1,size-2),Math.max(1,size-2));
          ctx.globalAlpha=.72*(1-q);
          if(s.kind==='shock'&&origin){
            const radius=s.bell?(s.waveFrom+(s.radius-s.waveFrom)*s.travel):s.radius*s.travel;
            const r=size*(.4+radius);ctx.strokeRect(origin.x-r,origin.y-r,2*r,2*r);
            if(s.bell){
              // Bronze double contour expands from the previous layer. The
              // inner inscription is translucent and below every character.
              ctx.strokeStyle='#f9d499';ctx.globalAlpha=.4*(1-q);
              const inset=Math.min(size*.12,r*.3);
              ctx.strokeRect(origin.x-r+inset,origin.y-r+inset,2*(r-inset),2*(r-inset));
              if(s.waveFrom===0){
                ctx.globalAlpha=.48*(1-q);ring(ctx,origin,size*.35);
                for(let i=0;i<4;i++){const angle=i*Math.PI/2;
                  line(ctx,[{x:origin.x+Math.cos(angle)*size*.2,y:origin.y+Math.sin(angle)*size*.2},{x:origin.x+Math.cos(angle)*size*.48,y:origin.y+Math.sin(angle)*size*.48}]);
                }
              }
            }
          }
          if(s.kind==='domain'&&s.vertices.length>1&&!s.weave){const pts=s.vertices.map(at);line(ctx,s.vertices.length>2?[...pts,pts[0]]:pts);}
          if(s.weave&&s.kind==='domain')drawWeaveFormation(ctx,s,v,reduced);
          if(s.kind==='vortex'&&origin){ring(ctx,origin,size*(.3+s.radius*(1-s.travel)));ring(ctx,origin,size*(.22+s.radius*(1-s.travel)*.65));}
          if(s.kind==='crash'&&target&&b>=0)for(let i=1;i<=3;i++)ring(ctx,target,size*(i*.27+b*i*.8));
        }
        if(s.time){for(const ray of s.rays)timeRay(ctx,ray,v,s.travel,b<0?.6+.4*s.travel:Math.max(0,1-b)**1.25,s.timeEcho,false,reduced);}
        else if(!drawSwordCrescent(ctx,s,v,skill||(s.weave==='weave-mark'?'weave-mark':null),reduced))for(const ray of s.rays){
          const pts=ray.cells.map(at),length=(pts.length-1)*s.travel,index=Math.min(pts.length-2,Math.floor(length));
          const trail=pts.slice(0,index+1).concat(lerp(pts[index],pts[index+1],length-index));
          for(const [width,alpha] of [[.19,.18],[.065,.9],[.018,.95]]){
            ctx.strokeStyle=width===.018?'#fffaf0':ink(ray.tone);ctx.lineWidth=Math.max(1,size*width);
            ctx.globalAlpha=alpha*(1-Math.max(0,b)*.85);line(ctx,trail);
          }
        }
        if(s.mark&&s.weave==='weave-mark'&&b>=0){
          const a=at(s.mark),r=size*(.20+.18*b);
          ctx.save();ctx.strokeStyle='#c8ffeb';ctx.globalAlpha=(1-b)**2*.95;ctx.lineWidth=Math.max(1,size*.05);
          ring(ctx,a,r*1.35);line(ctx,[{x:a.x,y:a.y-r},{x:a.x+r*.7,y:a.y},{x:a.x,y:a.y+r},{x:a.x-r*.7,y:a.y},{x:a.x,y:a.y-r}]);ctx.restore();
        }
        if(s.bell&&s.kind==='ray'&&origin&&s.rays[0]){
          const last=at(s.rays[0].cells.at(-1)),head=lerp(origin,last,s.travel);
          const angle=Math.atan2(last.y-origin.y,last.x-origin.x),nx=-Math.sin(angle),ny=Math.cos(angle);
          ctx.globalAlpha=.75*(1-Math.max(0,b));ctx.strokeStyle='#f6d39b';ctx.lineWidth=Math.max(1,size*.065);
          for(let i=0;i<2;i++){
            const a={x:head.x-Math.cos(angle)*size*.16*i,y:head.y-Math.sin(angle)*size*.16*i};
            const radius=size*(.18+.08*i);
            line(ctx,[{x:a.x+nx*radius,y:a.y+ny*radius},{x:a.x+Math.cos(angle)*radius*.55,y:a.y+Math.sin(angle)*radius*.55},{x:a.x-nx*radius,y:a.y-ny*radius}]);
          }
        }
        for(const e of s.echoes)silhouette(ctx,at(e.to?lerp(e.position,e.to,s.travel):e.position),size,ink(e.tone),.36);
        if(s.kind==='crash'&&origin&&target&&b<0){const a=lerp(origin,target,s.travel);ctx.globalAlpha=.8;ctx.strokeStyle=color;line(ctx,[{x:a.x,y:a.y-size*(1+Math.sin(Math.PI*s.travel))},a]);}
        for(const m of s.moves){
          const phase=['fall','swap','dash'].includes(m.style)?s.travel:Math.max(0,b);
          if(phase<=0)continue;const pos=routePose(m.path,phase,m.style),a=at(m.path[0]),z=at(pos);
          ctx.strokeStyle=color;ctx.globalAlpha=.35*(1-phase);ctx.lineWidth=Math.max(1,size*.06);
          if(m.style==='arc'){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo((a.x+z.x)/2+size*.18,(a.y+z.y)/2-size*.18,z.x,z.y);ctx.stroke();}
          else line(ctx,[a,z]);
        }
      }else if(b>=0&&!s.mirrorSuppressed){
        if(s.time)timeBurst(ctx,s,v,reduced);else swordImpact(ctx,s,v,skill,reduced);
        if(s.kind==='ray')for(const ray of s.rays){
          if(!ray.collision||b>.55)continue;
          const a=at(ray.collision),r=size*(.14+b*.4);
          ctx.strokeStyle='#f5fbff';ctx.lineWidth=Math.max(1,size*.035);ctx.globalAlpha=(1-b/.55)*.9;
          line(ctx,[{x:a.x-r,y:a.y},{x:a.x,y:a.y-r},{x:a.x+r,y:a.y},{x:a.x,y:a.y+r},{x:a.x-r,y:a.y}]);
        }
        if(s.gravity==='crash'&&target){ctx.strokeStyle='#f5dca3';ctx.globalAlpha=.72*(1-b);for(let j=1;j<=3;j++){const r=size*(.25+j*b);line(ctx,[{x:target.x-r,y:target.y},{x:target.x,y:target.y-r},{x:target.x+r,y:target.y},{x:target.x,y:target.y+r},{x:target.x-r,y:target.y}]);}}
        if(s.time&&b<.55)for(const h of s.hits.filter(h=>h.cell)){
          const a=at(h.cell),r=size*(.2+b*.38);ctx.strokeStyle='#ffe8aa';ctx.globalAlpha=.82*(1-b/.55);
          line(ctx,[{x:a.x-r,y:a.y-r},{x:a.x+r,y:a.y+r}]);line(ctx,[{x:a.x+r,y:a.y-r},{x:a.x-r,y:a.y+r}]);
        }
        const spots=s.rays.map(r=>r.collision).filter(Boolean).concat(s.hits.map(h=>h.cell).filter(Boolean)).slice(0,16);
        ctx.strokeStyle=color;ctx.globalAlpha=(1-b)*.85;
        for(const cell of spots){const a=at(cell);ring(ctx,a,size*(.14+b*.42));
          if(!reduced)for(let i=0;i<3;i++){const angle=i*2.094+q*3,d=size*(.08+b*.48);line(ctx,[{x:a.x+Math.cos(angle)*d,y:a.y+Math.sin(angle)*d},{x:a.x+Math.cos(angle)*(d+size*.08),y:a.y+Math.sin(angle)*(d+size*.08)}]);}
        }
        if(!reduced&&s.kind==='vortex'&&origin){ctx.fillStyle=color;for(let i=0;i<8;i++){const a=i*Math.PI/4+q*Math.PI*2,r=size*(.22+(1-q)*s.radius);ctx.beginPath();ctx.arc(origin.x+Math.cos(a)*r,origin.y+Math.sin(a)*r,Math.max(1,size*.035),0,Math.PI*2);ctx.fill();}}
      }
    }
    ctx.restore();return true;
  }
  function drawNumbers(ctx,timeline,p,v,actors=[]){
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+Math.max(10,Math.min(17,v.cell*.3))+'px sans-serif';ctx.lineWidth=3;
    const stacked=new Map();
    for(const h of numberFrames(timeline,p)){
      if(!h.damage&&!h.absorbed)continue;
      const pos=h.cell||actors.find(a=>a.uid===h.uid);if(!pos)continue;
      const i=stacked.get(h.uid)||0;stacked.set(h.uid,i+1);
      const a=center(v,pos),y=a.y-v.cell*(.55+h.progress*.6)-i*Math.max(10,v.cell*.28);
      ctx.globalAlpha=Math.min(1,(1-h.progress)*3);ctx.strokeStyle='#18201b';ctx.fillStyle=h.absorbed?'#b8e5f6':'#ffd39e';
      const label=h.damage?'−'+Math.round(h.damage):'護盾 −'+Math.round(h.absorbed);ctx.strokeText(label,a.x,y);ctx.fillText(label,a.x,y);
    }
    ctx.restore();
  }
  function drawObjects(ctx,state,actors,v,now=0,{reduced=false,blocked=()=>false,summoningOwners=[],timeBirths=[],coreEffects=[],drawCore=()=>false}={}){
    if(state?.version!==1||!Array.isArray(state.objects))return false;
    const clock=reduced?0:now/1000;
    ctx.save();ctx.lineWidth=Math.max(1,v.cell*.035);
    for(const o of state.objects.slice(0,64)){
      if(!o?.active)continue;
      const owner=actors.find(a=>a.uid===o.ownerUid),centerPoint=o.type==='mirror'&&valid(o.center)?o.center:null;
      if(centerPoint&&owner&&owner.hp!==0){const pivot=center(v,centerPoint),r=v.cell*.19;ctx.strokeStyle='#c3a1ff';ctx.globalAlpha=.72;ring(ctx,pivot,r);line(ctx,[{x:pivot.x-r,y:pivot.y},{x:pivot.x+r,y:pivot.y}]);line(ctx,[{x:pivot.x,y:pivot.y-r},{x:pivot.x,y:pivot.y+r}]);}
      const pos=o.positionMode==='point-symmetric'&&owner?(centerPoint?{x:2*centerPoint.x-owner.x,y:2*centerPoint.y-owner.y}:{x:v.width-1-owner.x,y:v.height-1-owner.y}):o.position;
      if(!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y)||pos.x<0||pos.y<0||pos.x>=v.width||pos.y>=v.height)continue;
      const a=center(v,pos),r=v.cell*.31,color=ink(o.type==='mark'?'jade':o.type==='echo'?'gold':'violet');
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.globalAlpha=.6;
      if(o.type==='mark'){
        ctx.globalAlpha=.55+.2*Math.sin(clock*2+(Number.isFinite(o.sequence)?o.sequence:0));
        line(ctx,[{x:a.x,y:a.y-r},{x:a.x+r*.7,y:a.y},{x:a.x,y:a.y+r},{x:a.x-r*.7,y:a.y},{x:a.x,y:a.y-r}]);
        ring(ctx,a,r*.25);
        if(!reduced)for(let i=0;i<3;i++){const t=clock*.8+i*2.094;ctx.globalAlpha=.24;line(ctx,[{x:a.x+Math.cos(t)*r*.45,y:a.y+Math.sin(t)*r*.45},{x:a.x+Math.cos(t)*r*.45,y:a.y+Math.sin(t)*r*.45-v.cell*.15}]);}
      }
      else if(o.type==='mirror'){
        if(!owner||owner.hp===0||summoningOwners.includes(o.ownerUid))continue;
        const disabled=blocked({x:Math.round(pos.x),y:Math.round(pos.y)});
        silhouette(ctx,a,v.cell,color,disabled?.13:.42);
        if(disabled){ctx.strokeStyle='#a394b9';ctx.globalAlpha=.4;line(ctx,[{x:a.x-r,y:a.y-r},{x:a.x+r,y:a.y+r}]);}
      }else if(o.type==='echo'){
        if(timeBirths.some(q=>q.uid===o.ownerUid&&q.x===pos.x&&q.y===pos.y))continue;
        silhouette(ctx,a,v.cell,color,.32);clockRing(ctx,a,r*1.2,-clock*.65,color,.57);
      }
      else if(o.type==='core'){
        if(coreEffects.some(p=>p.x===pos.x&&p.y===pos.y))continue;
        if(!drawCore(o,a))drawCoreBody(ctx,a,v.cell,clock*2.2,{strength:.8,alpha:o.remainingTriggers===0?.65:1,reduced});
      }
    }
    ctx.restore();return state.objects.length>0;
  }
  return Object.freeze({normalize,active,numberFrames,motionPose,sample,draw,drawNumbers,drawObjects,meteorPose,meteorClock,meteorImpactMs,meteorResidue,drawMeteorCrater,CRATER_MS,timeImpactMs,timeResidue,drawTimeScars,TIME_SCAR_MS,coreClock,coreEffectTiles,PRISM_SOUNDS,prismSoundCues,advancePrismSound,BELL_SOUNDS,bellSoundCues,advanceBellSound,WEAVE_SOUNDS,weaveSoundCues,advanceWeaveSound,TIME_SOUNDS,timeSoundCues,advanceTimeSound});
});
