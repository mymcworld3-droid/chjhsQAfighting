/* Shared unreleased bow geometry and combat intents. No direct mutation of
 * authoritative game state; tactical/dungeon adapters must commit the result.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./weapon-geometry.js'),require('./bow-weapon-catalog.js'));
  else root.QABowRules=factory(root.QAWeaponGeometry,root.QABowCatalog);
})(globalThis,function factory(G,C){
  'use strict';
  const point=p=>({x:p.x,y:p.y}), key=G.key, same=(a,b)=>key(a)===key(b);
  const id=a=>String(a.uid??a.id), pos=a=>a.position||a, live=a=>!a.downed&&a.hp!==0&&a.battleHealth!==0;
  const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const square=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
  const direction=(a,b)=>({x:Math.sign(b.x-a.x),y:Math.sign(b.y-a.y)});
  const unique=ps=>[...new Map(ps.map(p=>[key(p),point(p)])).values()];
  const isBowSkill=sk=>!!C.BY_SKILL[sk?.id];
  const supports=sk=>isBowSkill(sk)&&sk.kind!=='gravity-core';
  const translate=(p,d,n=1)=>({x:p.x+d.x*n,y:p.y+d.y*n});
  const covers=(a,p)=>G.footprint(a,pos(a)).some(q=>same(p,q));
  const isCardinal=d=>Math.abs(d.x)+Math.abs(d.y)===1;
  const ray=(board,origin,d,sk)=>{
    if(!isCardinal(d))return [];
    if(!sk.pierce)return G.traceRay(board,origin,d,sk.range).cells;
    return Array.from({length:sk.range},(_,i)=>translate(origin,d,i+1)).filter(p=>G.inside(board,p));
  };
  const area=(board,center,radius,metric)=> {
    const cells=[];
    for(let y=center.y-radius;y<=center.y+radius;y++)for(let x=center.x-radius;x<=center.x+radius;x++){
      const p={x,y};if(metric(center,p)<=radius&&G.open(board,p))cells.push(p);
    }
    return cells;
  };
  // Never trust a client-supplied cell list. The aim is revalidated every cast.
  function selected(board,origin,sk,aim,side=1){
    if(!supports(sk)||!G.open(board,origin)||!(sk.kind==='crosswave'?G.inside(board,aim):G.open(board,aim)))return null;
    const n=dist(origin,aim),d=direction(origin,aim),aligned=origin.x===aim.x||origin.y===aim.y;
    if(sk.kind==='guard')return same(origin,aim)?{aim:point(aim),cells:area(board,origin,sk.radius,square),direction:d}:null;
    if(sk.kind==='crosswave'){
      const core=board.waveCore;
      if(!core||!same(core,aim)||!G.inside(board,core))return null;
      const cells=[];
      for(const dir of G.CARDINAL){
        const lateral={x:-dir.y,y:dir.x};
        for(let step=1;step<=sk.range;step++)for(let offset=-1;offset<=1;offset++){
          const p=translate(translate(core,dir,step),lateral,offset);
          if(G.open(board,p))cells.push(p);
        }
      }
      return {aim:point(core),core:point(core),direction:{x:0,y:0},cells:unique(cells),flight:[]};
    }
    if(n<(sk.minRange||1)||n>sk.range)return null;
    let cells,flight=[],arrows,paths;
    if(sk.kind==='ray'){
      if(!aligned)return null;
      flight=ray(board,origin,d,sk);
      if(!flight.some(p=>same(p,aim)))return null;
      cells=flight.filter((p,i)=>i+1>=(sk.minRange||1)&&G.open(board,p));
      if(sk.arrowSequence){
        // Separate arrow endpoints; keep empty/blocked slots in the visual sequence.
        arrows=Array.from({length:3},(_,beat)=>{
          const cell=translate(origin,d,(sk.minRange||1)+beat);
          return {cell,beat,delayMs:beat*sk.arrowIntervalMs,valid:G.open(board,cell)&&flight.some(p=>same(p,cell))};
        });
        cells=arrows.filter(a=>a.valid).map(a=>a.cell);
      }
    }else if(sk.kind==='fan'){
      if(!aligned||!isCardinal(d))return null;
      if(sk.tipWidth){
        // Rasterize three straight shots to the maximum-range tile and its two
        // adjacent tiles. Stop each path independently at walls or edges.
        const perpendicular={x:-d.y,y:d.x},w=sk.tipWidth;
        const local={width:sk.range+1,height:2*w+1,blocked:()=>false};
        paths=Array.from({length:2*w+1},(_,i)=>{
          const offset=i-w,endpoint=translate(translate(origin,d,sk.range),perpendicular,offset);
          const route=G.segment(local,{x:0,y:w},{x:sk.range,y:i}).cells.slice(1);
          let prev=origin;const cells=[];
          for(const q of route){
            const next=translate(translate(origin,d,q.x),perpendicular,q.y-w);
            if(G.collision(board,prev,{x:next.x-prev.x,y:next.y-prev.y}))break;
            cells.push(next);prev=next;
          }
          return {endpoint,cells};
        });
        cells=unique(paths.flatMap(path=>path.cells));
      }else{
        const dirs=[G.rotate(d,-1),d,G.rotate(d,1)];
        cells=unique(dirs.flatMap(dir=>G.traceRay(board,origin,dir,sk.range).cells));
      }
      if(!cells.some(p=>same(p,aim)))return null;
    }else{
      if(!sk.pierce&&!G.segment(board,origin,aim).valid)return null;
      if(sk.kind==='diamond')cells=area(board,aim,sk.radius,dist);
      else if(sk.kind==='square')cells=area(board,aim,sk.radius,square);
      else if(sk.kind==='trap')cells=[point(aim)];
      else if(sk.kind==='crossline'){
        if(!aligned||!isCardinal(d))return null;
        const perpendicular={x:-d.y,y:d.x};
        cells=Array.from({length:sk.length},(_,i)=>translate(aim,perpendicular,i-Math.floor((sk.length-1)/2))).filter(p=>G.open(board,p));
      }else return null;
    }
    return {aim:point(aim),direction:d,side:side===-1?-1:1,flight,cells:unique(cells),...(arrows?{arrows}:{}),...(paths?{paths}:{})};
  }
  function plans(board,origin,sk){
    const aims=[],byAim={},all=[];
    for(let y=0;y<board.height;y++)for(let x=0;x<board.width;x++){
      const p={x,y},plan=selected(board,origin,sk,p);
      if(plan){aims.push(p);byAim[key(p)]=plan;all.push(...plan.cells);}
    }
    return {aims,byAim,cells:unique(all)};
  }
  // Forced displacement is stepwise and cannot cross walls, occupied tiles
  // or a closed diagonal corner. Adapters can veto boss movement.
  function displacement(board,actor,actors,d,count,canMove=()=>true){
    let p=point(pos(actor));
    if(!canMove(actor)||(!d.x&&!d.y))return p;
    for(let i=0;i<count;i++){
      const next=translate(p,d);
      if(G.collision(board,p,d)||!G.canPlace(board,actor,next,actors))break;
      p=next;
    }
    return p;
  }
  const targets=(plan,actors)=>actors.filter(live).map(a=>({a,cell:plan.cells.find(p=>covers(a,p))})).filter(x=>x.cell).sort((a,b)=>plan.cells.findIndex(p=>same(p,a.cell))-plan.cells.findIndex(p=>same(p,b.cell))||id(a.a).localeCompare(id(b.a)));
  const volleyActive=(state,owner)=> (state?.volley||[]).some(b=>b.owner===owner&&b.remaining===1);
  const skillCost=(state,owner,sk)=>isBowSkill(sk)&&volleyActive(state,owner)?Math.max(0,sk.cost-1):sk.cost;
  const skillSlow=(state,owner,sk)=>Math.max(sk.slow||0,supports(sk)&&volleyActive(state,owner)?1:0);
  function queueVolley(state,owner){
    const s=copy(state);
    // Keep an existing active turn while refreshing (not stacking) the next one.
    s.volley=s.volley.filter(b=>b.owner!==owner||b.remaining!==2);
    s.volley.push({owner,remaining:2});return s;
  }
  function marked(state,owner,target){return (state?.marks||[]).some(m=>m.owner===owner&&m.target===target&&m.remaining>0);}
  // Returns ordered intents, not final damage. Existing server owns attack
  // scaling, shields, resistance, HP, resource deduction and commit.
  function hitIntents(plan,sk,origin,enemies,{state,owner,phase='initial'}={}){
    if(!plan||!supports(sk)||sk.kind==='trap'&&sk.initialPower==null||sk.kind==='guard')return [];
    if(phase==='final'&&!sk.groupPull)return [];
    const list=targets(plan,enemies);
    if(sk.firstOnly)list.splice(1);
    const out=[];
    for(const {a,cell} of list){
      const uid=id(a),hasMark=marked(state,owner,uid);
      const power=phase==='final'?sk.finalPower:(sk.initialPower??sk.power)+(sk.distanceBonus||0)*Math.max(0,dist(origin,cell)-(sk.minRange||1))+(hasMark?(sk.markBonus||0):0)+(list.length===1?(sk.soloBonus||0):0);
      const count=sk.hits||1;
      const arrow=sk.arrowSequence?plan.arrows?.find(q=>q.valid&&same(q.cell,cell)):null;
      for(let i=0;i<count;i++)out.push({uid,cell:point(cell),power:power/count,beat:arrow?arrow.beat:i,...(arrow?{delayMs:arrow.delayMs}:{}),
        ...(i===count-1?{slow:skillSlow(state,owner,sk),staminaLoss:sk.staminaLoss||0,mark:sk.mark||0,consumeMark:!!(hasMark&&sk.markBonus)}:{})});
    }
    return out;
  }
  function moveIntents(board,plan,sk,actor,enemies,actors,canMove=()=>true){
    const out=[],snapshot=actors.map(a=>({...a,position:point(pos(a))}));
    const find=a=>snapshot.find(q=>id(q)===id(a))||{...a,position:point(pos(a))};
    const move=(a,d,n)=>{const s=find(a),from=point(pos(s)),to=displacement(board,s,snapshot,d,n,canMove);
      if(!same(from,to)){s.position=to;out.push({uid:id(a),from,to});}};
    const list=targets(plan,enemies);if(sk.firstOnly)list.splice(1);
    for(const {a} of list){
      if(sk.groupPull){
        for(let i=0;i<sk.groupPull;i++){
          const p=pos(find(a)),before=dist(p,plan.aim);
          const options=G.CARDINAL.filter(d=>dist(translate(p,d),plan.aim)<before);
          const dir=options.find(d=>!same(displacement(board,find(a),snapshot,d,1,canMove),p));
          if(!dir)break;move(a,dir,1);
        }
      }else if(sk.push)move(a,plan.direction,sk.push);
      else if(sk.pull)move(a,{x:-plan.direction.x,y:-plan.direction.y},sk.pull);
      else if(sk.side)move(a,{x:-plan.direction.y*plan.side,y:plan.direction.x*plan.side},sk.side);
    }
    if(sk.selfBack)move(actor,{x:-plan.direction.x,y:-plan.direction.y},sk.selfBack);
    return out;
  }
  // Serializable, battle-local status. Expiry is driven by completed owner
  // turns, not wall-clock time. Trap and guard hooks must run before each
  // voluntary movement step is committed.
  const fresh=()=>({zones:[],marks:[],volley:[]});
  const copy=s=>({zones:(s?.zones||[]).map(z=>({...z,cells:z.cells.map(point),used:[...z.used]})),marks:(s?.marks||[]).map(m=>({...m})),volley:(s?.volley||[]).map(b=>({...b}))});
  function install(state,plan,sk,{owner,team,castId,attack,origin,initialHitIds=[]}){
    const s=copy(state);
    if(!plan||!supports(sk)||!Number.isFinite(attack)||attack<0||typeof castId!=='string')return s;
    if(sk.kind!=='trap'&&sk.kind!=='guard'&&!sk.zone)return s;
    if(s.zones.some(z=>z.castId===castId))return s;
    const type=sk.zone||(sk.kind==='trap'?'trap':'guard');
    s.zones.push({castId,owner,team,skillId:sk.id,attack,type,origin:point(origin),cells:plan.cells.map(point),used:type==='line'||type==='trap'?[...new Set(initialHitIds.map(String))]:[],remaining:sk.duration,power:sk.triggerPower??sk.power,extraMoveCost:sk.extraMoveCost||0,slow:skillSlow(state,owner,sk)});
    return s;
  }
  function applyMark(state,owner,target,remaining){
    const s=copy(state);s.marks=s.marks.filter(m=>m.owner!==owner||m.target!==target);
    if(remaining>0)s.marks.push({owner,target,remaining});return s;
  }
  function expireOwner(state,owner){
    const s=copy(state);
    s.zones=s.zones.map(z=>z.owner===owner?{...z,remaining:z.remaining-1}:z).filter(z=>z.remaining>0);
    s.marks=s.marks.map(m=>m.owner===owner?{...m,remaining:m.remaining-1}:m).filter(m=>m.remaining>0);
    s.volley=s.volley.map(b=>b.owner===owner?{...b,remaining:b.remaining-1}:b).filter(b=>b.remaining>0);
    return s;
  }
  // Real-time adapters use their authoritative integer clocks. Existing
  // deadlines never refresh merely because a snapshot is read or rejoined.
  // The conversion interval is supplied by the mode, never by a client.
  function timed(state,now,interval){
    if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(interval)||interval<1)throw new RangeError('invalid bow clock');
    const s=copy(state),stamp=row=>Number.isSafeInteger(row.expiresAt)?row:{...row,expiresAt:now+row.remaining*interval};
    return {zones:s.zones.map(stamp).filter(z=>z.expiresAt>now),marks:s.marks.map(stamp).filter(m=>m.expiresAt>now),volley:s.volley};
  }
  // Pure path probe for a trusted movement transaction. Caller commits the
  // returned state only after charging the cost and resolving actual hits.
  function probeRoute(state,{actor,route,budget,stepCost=1,ownerPositions={},board}){
    let s=copy(state),cost=0,stopped=false;const path=[point(route[0])],events=[];
    for(const to of route.slice(1)){
      const result=enter(s,{actor,from:path.at(-1),to,ownerPositions,board});
      const charge=stepCost+result.extraMoveCost;
      if(cost+charge>budget)break;
      cost+=charge;path.push(point(to));s=result.state;events.push(...result.events);
      if(result.stop||result.events.some(h=>h.push)){stopped=true;break;}
    }
    return {state:s,path,cost,events,stopped};
  }
  function enter(state,{actor,from,to,forced=false,ownerPositions={},board}){
    const s=copy(state),events=[];let stop=false,extraMoveCost=0;
    if(forced||same(from,to))return {state:s,events,stop,extraMoveCost};
    for(const z of s.zones){
      if(z.team===actor.team||z.owner===id(actor))continue;
      const inside=p=>z.type==='guard'?square(ownerPositions[z.owner]||z.origin,p)<=2:z.cells.some(c=>same(c,p));
      if(!inside(to)&&!(['field','trap'].includes(z.type)&&inside(from)))continue;
      if(z.type==='guard'&&inside(from))continue;
      if(z.type==='guard'&&board&&!G.segment(board,ownerPositions[z.owner]||z.origin,to).valid)continue;
      if(z.type==='line')extraMoveCost+=z.extraMoveCost;
      if(z.used.includes(id(actor)))continue;
      z.used.push(id(actor));
      const event={uid:id(actor),owner:z.owner,skillId:z.skillId,castId:z.castId,power:z.power,attack:z.attack,cell:point(to),...(z.slow?{slow:z.slow}:{})};
      if(z.type==='trap'||z.type==='field')stop=true;
      if(z.type==='guard'&&marked(s,z.owner,id(actor)))event.push=1;
      events.push(event);
      if(z.type==='trap'||z.type==='guard')z.remaining=0;
    }
    s.zones=s.zones.filter(z=>z.remaining>0);
    return {state:s,events,stop,extraMoveCost};
  }
  // One bounded, Firestore-safe V2 timeline for all eighteen attacks.
  // Records contain only committed hit amounts and movement paths.
  function timeline(plan,sk,origin,records=[],moves=[],phase='cast'){
    if(sk.kind==='crosswave')origin=plan.core;
    const tone=sk.manualId==='bow-star'?'violet':sk.manualId==='bow-trap'?'jade':sk.manualId==='bow-mountain'?'copper':sk.manualId==='bow-volley'?'gold':'ice';
    const count=phase==='trigger'?1:sk.groupPull?2:sk.arrowSequence?3:Math.max(1,sk.hits||1);
    const durationMs=sk.arrowSequence?850:count>1?650:570,segments=[];
    const paths=new Map();
    for(const m of moves){
      const old=paths.get(m.uid);
      const path=m.path||[m.from,m.to];
      if(path.length<2)continue;
      if(old)old.path.push(...path.slice(1).map(point));
      else paths.set(m.uid,{uid:m.uid,path:path.map(point),style:m.style||'slide'});
    }
    const kind=['diamond','square','trap','guard','crossline','crosswave'].includes(sk.kind)?'domain':'ray';
    let flight=plan.flight||[];
    if(sk.firstOnly&&records.length){const at=flight.findIndex(p=>same(p,records[0].cell));if(at>=0)flight=flight.slice(0,at+1);}
    const rays=plan.paths?.length?plan.paths.filter(p=>p.cells.length).map(p=>({cells:[point(origin),...p.cells.map(point)],tone})):sk.kind==='ray'&&flight.length?[{cells:[point(origin),...flight.map(point)],tone}]:[];
    for(let i=0;i<count;i++){
      const impact=sk.arrowSequence&&phase!=='trigger'?230+i*(sk.arrowIntervalMs||160):count===1?290:sk.groupPull?(i===0?185:475):190+Math.round(i*260/(count-1));
      const start=Math.max(0,impact-(sk.groupPull&&i===1?95:145));
      const end=sk.groupPull&&i===0?445:Math.min(durationMs,impact+200);
      segments.push({kind,start,impact,end,tone,origin:point(origin),target:point(plan.aim),
        cells:sk.arrowSequence&&plan.arrows?.[i]?(plan.arrows[i].valid?[point(plan.arrows[i].cell)]:[]):plan.cells.map(point),rays:sk.arrowSequence&&plan.arrows?.[i]?.valid?[{cells:[point(origin),...flight.filter(p=>dist(origin,p)<=dist(origin,plan.arrows[i].cell)).map(point)],tone}]:sk.arrowSequence?[]:rays,hits:records.filter(h=>(h.beat||0)===i).map(h=>({uid:h.uid,damage:h.damage,absorbed:h.absorbed||0,cell:point(h.cell)})),
        moves:i===(sk.groupPull?0:count-1)?[...paths.values()]:[]});
    }
    return {version:2,durationMs,segments};
  }
  return Object.freeze({supports,selected,plans,hitIntents,displacement,moveIntents,fresh,install,applyMark,expireOwner,timed,probeRoute,enter,timeline,volleyActive,queueVolley,skillCost});
});
