/* Presentation only. Replay committed events; never change battle outcomes. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QATacticalAnimation=api;
})(globalThis,()=>{
  'use strict';
  const weaponEffects=()=>typeof module==='object'&&module.exports?require('./weapon-effects.js'):globalThis.QAWeaponEffects;
  const copy=actors=>actors.map(a=>({...a}));
  const clamp=n=>Math.max(0,Math.min(1,n));
  const smooth=n=>n*n*(3-2*n);
  const jumps=new Set(['leap','hop','fly','throw']);
  const manuals=()=>typeof module==='object'&&module.exports?require('./manual-rules.js'):globalThis.QAManuals;
  const moveFor=id=>manuals()?.BY_SKILL?.[id]?.moveId||id;
  const heavyMoves=new Set(['rock-fist','rock-quake','rock-break','dragon-guard','tiger-step','tiger-throw','wind-thousand','sky-sever']);
  const hitTime={'wind-slash':.40,'wind-step':.32,'wind-thousand':.45,'flight-summon':.45,
    'qingyun-cut-cloud':.40,'qingyun-return-wind':.42,'qingyun-open-sky':.48,'sky-cloud':.25,'sky-sever':.46,'rock-fist':.46,'rock-quake':.32,'rock-break':.40,'tiger-step':.32,'vine-command':.48,'vine-root':.42,'vine-flank':.32};
  const founderDuration={'qingyun-cut-cloud':620,'qingyun-return-wind':760,'qingyun-open-sky':1250};
  const vineDuration={'vine-command':560,'vine-root':460,'vine-flank':360};
  const quickSwordCast=move=>move==='sky-cloud'||move==='sky-sever';
  const throwProgress=(scene,p)=>clamp((p-.25)/(scene.impactStart-.25));
  function strikeTime(scene,index){
    const move=moveFor(scene.skill),first=scene.impactStart??hitTime[move]??.4;
    if(move==='sky-cloud')return index===0?first:first+.32;
    return index===0?first:first+(1-first)*.54;
  }
  // One flight clock for the blade and its wake. The path is authoritative;
  // only the heading (not the position) is blended around grid corners.
  function flyingSwordPose(scene,progress){
    if(scene?.style!=='flying-sword'||!scene.before?.some(a=>a.uid===scene.actor&&a.flyingSword))return null;
    const route=scene.path?.length>1?scene.path:[scene.origin,scene.target];
    if(route.some(pt=>!pt||!Number.isFinite(pt.x)||!Number.isFinite(pt.y)))return null;
    const steps=route.length-1,p=clamp(progress);
    const q=clamp((p-.025)/.82),distance=smooth(q)*steps;
    const at=d=>{
      const t=Math.max(0,Math.min(steps,d)),i=Math.min(steps-1,Math.floor(t)),f=t-i;
      return {x:route[i].x+(route[i+1].x-route[i].x)*f,y:route[i].y+(route[i+1].y-route[i].y)*f};
    };
    const position=at(distance),back=at(distance-.16),ahead=at(distance+.16);
    let angle=Math.atan2(ahead.y-back.y,ahead.x-back.x)+Math.PI/2;
    const rest=Math.PI/5,blend=(from,to,t)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*t;
    if(p<.08)angle=blend(rest,angle,smooth(clamp(p/.08)));
    if(p>.845)angle=blend(angle,rest,smooth(clamp((p-.845)/.155)));
    const tail=Math.max(0,distance-(.45+1.05*Math.sin(Math.PI*q)));
    const trail=[at(tail)];
    for(let i=Math.floor(tail)+1;i<distance;i++)trail.push(at(i));
    trail.push(position);
    const wake=clamp(p/.09)*(1-clamp((p-.845)/.125));
    return {position,angle,trail,wake,launch:1-clamp(p/.12),arrival:clamp((p-.845)/.155),arrived:p>=.845};
  }
  const swordFlightDuration=scene=>Math.min(640,230+45*Math.max(1,(scene.path?.length||2)-1));
  function duration(scene){
    if(scene.weaponTimeline)return scene.weaponTimeline.durationMs;
    if(flyingSwordPose(scene,0))return swordFlightDuration(scene);
    if(scene.kind==='move'){
      if(scene.style==='dash'&&scene.visualSkill==='wild-charge')return 150;
      if(scene.style==='dash'&&scene.visualSkill==='dragon-guard')return 200;
      if(scene.style==='teleport')return 360;
      if(jumps.has(scene.style))return 420;
      if(['dash','rush','push'].includes(scene.style))return 300;
      return Math.min(800,180+Math.max(...scene.moves.map(m=>m.path.length-1))*105);
    }
    if(scene.kind==='cast'&&founderDuration[scene.skill])return founderDuration[scene.skill];
    if(scene.kind==='cast'&&vineDuration[scene.skill])return vineDuration[scene.skill];
    if(scene.kind==='cast'&&scene.style==='wild-charge')return 260;
    if(scene.kind==='cast'&&scene.style==='wild-charge-wall')return 300;
    if(scene.kind==='cast'&&['wild-shock','wild-echo'].includes(scene.skill))return scene.skill==='wild-echo'?260:360;
    if(scene.kind==='cast'&&scene.style==='fist-chain')return 380;
    if(scene.kind==='cast'&&quickSwordCast(moveFor(scene.skill)))return 500;
    if(scene.kind==='damage'&&scene.skill==='dragon-guard')return 280;
    return {cast:420,impact:520,damage:420,restore:420,guard:420,answer:620,turn:300,dodge:300,withdraw:360,finish:650}[scene.kind]||300;
  }
  // Play a knockback at the impact of its originating attack. The server has
  // already resolved collisions and ordering; use only those committed paths.
  function combineKnockback(scenes){
    for(let i=0;i<scenes.length;i++){
      const cast=scenes[i];if(cast.kind!=='cast'||cast.weaponTimeline)continue;
      const hit=new Set(),numbers=[],moves=[],reflections=[];let j=i+1,hasDamage=false;
      const addNumber=number=>{
        const earlier=numbers.find(item=>item.uid===number.uid);
        if(earlier&&number.damage!==undefined&&earlier.damage!==undefined){
          earlier.damage+=number.damage;earlier.absorbed=(earlier.absorbed||0)+(number.absorbed||0);
          earlier.hits=(earlier.hits||1)+(number.hits||1);
        }else numbers.push({...number});
      };
      for(;j<scenes.length;j++){
        const scene=scenes[j];if(scene.eventRevision!==cast.eventRevision)break;
        if(scene.kind==='damage'){
          const direct=scene.actor===cast.actor&&(!cast.skill||scene.skill===cast.skill);
          const counter=hit.has(scene.actor)&&scene.numbers.some(n=>n.uid===cast.actor)&&
            ['counter','manual-counter'].includes(scene.skill);
          if(!direct&&!counter)break;
          hasDamage ||= direct;
          for(const number of scene.numbers){if(direct)hit.add(number.uid);addNumber(number);}
          if(counter)reflections.push({actor:scene.actor,target:cast.actor});
        }else if(scene.kind==='move'&&scene.style==='push'&&scene.moves.every(m=>hit.has(m.uid))){
          for(const move of scene.moves){
            const earlier=moves.find(m=>m.uid===move.uid);
            if(earlier)earlier.path.push(...move.path.slice(1));
            else moves.push({uid:move.uid,path:move.path.slice()});
          }
        }else break;
      }
      if(!hasDamage||!moves.length)continue;
      Object.assign(cast,{parallelImpact:true,impactStart:cast.style==='fist-chain'?.15:.45,numbers,moves,reflections,
        after:scenes[j-1].after,duration:cast.style==='fist-chain'?460:620});
      scenes.splice(i+1,j-i-1);
    }
  }
  // A chain strike and its committed forward step share one continuous beat.
  // Blocked steps have no dash event and therefore never advance visually.
  function combineChainAdvance(scenes){
    for(let i=0;i<scenes.length;i++){
      const cast=scenes[i];if(cast.kind!=='cast'||cast.style!=='fist-chain')continue;
      let j=i+1;const hits=new Set(),numbers=[],reflections=[];
      if(!cast.parallelImpact){
        // When a target is defeated or cannot be pushed, damage can precede
        // the step without a push event. Keep it at the same impact beat.
        for(;j<scenes.length;j++){
          const scene=scenes[j];if(scene.eventRevision!==cast.eventRevision||scene.kind!=='damage')break;
          const direct=scene.actor===cast.actor&&scene.skill===cast.skill;
          const counter=hits.has(scene.actor)&&scene.numbers.some(n=>n.uid===cast.actor)&&
            ['counter','manual-counter'].includes(scene.skill);
          if(!direct&&!counter)break;
          for(const number of scene.numbers){
            if(direct)hits.add(number.uid);
            const earlier=numbers.find(n=>n.uid===number.uid);
            if(earlier&&number.damage!==undefined&&earlier.damage!==undefined){
              earlier.damage+=number.damage;earlier.absorbed=(earlier.absorbed||0)+(number.absorbed||0);
              earlier.hits=(earlier.hits||1)+(number.hits||1);
            }else numbers.push({...number});
          }
          if(counter)reflections.push({actor:scene.actor,target:cast.actor});
        }
      }
      const step=scenes[j],actor=cast.before.find(a=>a.uid===cast.actor);
      if(!actor||step?.kind!=='move'||step.style!=='dash'||step.actor!==cast.actor||
        step.eventRevision!==cast.eventRevision||step.moves.length!==1||step.moves[0].uid!==cast.actor){
        if(numbers.length){
          Object.assign(cast,{parallelImpact:true,impactStart:.15,numbers,reflections,duration:460,after:scenes[j-1].after});
          scenes.splice(i+1,j-i-1);
        }
        continue;
      }
      const path=step.moves[0].path;
      if(path[0].x!==actor.x||path[0].y!==actor.y)continue;
      if(numbers.length)Object.assign(cast,{parallelImpact:true,impactStart:.15,numbers,reflections,duration:460});
      cast.moves=[...cast.moves,{uid:cast.actor,path:path.slice(),timing:'chain-advance'}];
      cast.after=step.after;
      scenes.splice(i+1,j-i);
    }
  }
  // Damage appears when its technique effect connects.
  function combineManualImpact(scenes){
    for(let i=0;i<scenes.length;i++){
      const cast=scenes[i];
      if(cast.kind!=='cast'||cast.weaponTimeline||cast.parallelImpact||cast.style==='fist-chain'||(!manuals()?.BY_SKILL?.[cast.skill]&&!String(cast.skill||'').startsWith('peak-sword-')&&!['wild-shock','wild-echo','wild-charge-wall'].includes(cast.skill)&&!vineDuration[cast.skill]))continue;
      let j=i+1;const hits=new Set(),numbers=[],reflections=[],strikeImpacts=[[],[]];
      for(;j<scenes.length;j++){
        const scene=scenes[j];if(scene.eventRevision!==cast.eventRevision||scene.kind!=='damage')break;
        const direct=scene.actor===cast.actor&&scene.skill===cast.skill;
        const counter=hits.has(scene.actor)&&scene.numbers.some(n=>n.uid===cast.actor)&&['counter','manual-counter'].includes(scene.skill);
        if(!direct&&!counter)break;
        for(const number of scene.numbers){
          if(direct)hits.add(number.uid);
          const strike=strikeImpacts[scene.strike];
          if(strike){
            const previous=strike.find(n=>n.uid===number.uid);
            if(previous){previous.damage+=number.damage;previous.absorbed=(previous.absorbed||0)+(number.absorbed||0);}
            else strike.push({...number});
          }
          const earlier=numbers.find(n=>n.uid===number.uid);
          if(earlier&&number.damage!==undefined&&earlier.damage!==undefined){
            earlier.damage+=number.damage;earlier.absorbed=(earlier.absorbed||0)+(number.absorbed||0);
            earlier.hits=(earlier.hits||1)+(number.hits||1);
          }else numbers.push({...number});
        }
        if(counter)reflections.push({actor:scene.actor,target:cast.actor});
      }
      if(!hits.size)continue;
      const separateHits=strikeImpacts.some(beat=>beat.length),move=moveFor(cast.skill);
      Object.assign(cast,{parallelImpact:true,impactStart:cast.impactStart??hitTime[move]??(cast.skill==='peak-sword-rain'?.65:.4),
        numbers,reflections,after:scenes[j-1].after,duration:cast.throwImpact?cast.duration:flyingSwordPose(cast,0)?swordFlightDuration(cast):quickSwordCast(move)?500:cast.skill==='wild-echo'?340:cast.skill==='wild-shock'?460:cast.skill==='wild-charge-wall'?360:founderDuration[cast.skill]||vineDuration[cast.skill]|| (separateHits?740:600),
        ...(separateHits?{strikeImpacts}:{})});
      scenes.splice(i+1,j-i-1);
    }
  }
  // Keep the retreat event's authoritative path, but play it during its cast.
  // An obstructed or lethal retreat has no committed dash and must not move.
  function combineFounderRetreat(scenes){
    for(let i=0;i<scenes.length-1;i++){
      const cast=scenes[i],step=scenes[i+1];
      if(cast.kind!=='cast'||cast.skill!=='qingyun-return-wind'||cast.weaponTimeline||
        step.kind!=='move'||step.style!=='dash'||step.actor!==cast.actor||
        step.eventRevision!==cast.eventRevision||step.moves.length!==1||
        (step.visualSkill&&step.visualSkill!==cast.skill))continue;
      const move=step.moves[0],actor=cast.before.find(a=>a.uid===cast.actor),path=move.path;
      if(move.uid!==cast.actor||!actor||path?.length!==2||
        path[0].x!==actor.x||path[0].y!==actor.y||
        Math.abs(path[1].x-path[0].x)+Math.abs(path[1].y-path[0].y)!==1)continue;
      const target=cast.target||cast.cells?.[0];
      if(target&&(path[1].x-path[0].x)*(target.x-actor.x)+(path[1].y-path[0].y)*(target.y-actor.y)>=0)continue;
      cast.moves=[...cast.moves,{...move,path:path.map(p=>({...p})),timing:'founder-retreat'}];
      cast.after=step.after;
      scenes.splice(i+1,1);
    }
  }
  function founderRetreatProgress(scene,p){
    const impact=scene.impactStart??.42,start=impact*.40,end=Math.min(.90,impact+.22);
    return smooth(clamp((p-start)/Math.max(.001,end-start)));
  }
  function combineManualThrow(scenes){
    for(let i=0;i<scenes.length-1;i++){
      const cast=scenes[i],thrown=scenes[i+1];
      if(cast.kind!=='cast'||moveFor(cast.skill)!=='tiger-throw'||thrown.kind!=='move'||
        thrown.style!=='throw'||thrown.actor!==cast.actor||thrown.eventRevision!==cast.eventRevision)continue;
      Object.assign(cast,{throwImpact:true,impactStart:.72,duration:720,after:thrown.after,
        moves:thrown.moves.map(m=>({...m,timing:'manual-throw'}))});
      scenes.splice(i+1,1);
    }
  }
  function plan(previous,next,uid){
    if(!previous||previous.id!==next.id||next.revision<=previous.revision||previous.width!==next.width||previous.height!==next.height)return [];
    // Sparring publishes an outer quiz/match revision, while the combat
    // event IDs are created by the independent tactical board clock.
    // Comparing the two clocks drops real moves, casts and hit animations
    // after question preparation/answering advances the outer revision.
    // Each authoritative battle event already has a stable unique ID.
    const seen=new Set(previous.events.map(e=>e.id)),events=next.events.filter(e=>{
      const revision=Number(String(e.id).split(':')[0]);
      return !seen.has(e.id)&&(next.sparringPreview||!Number.isFinite(revision)||revision>=previous.revision);
    });
    // Resolve leaps/tackles visually on arrival, while leaving the authoritative
    // order (including reflection and collision handling) untouched.
    for(let i=0;i<events.length;i++){
      const e=events[i];if(e.animation?.kind!=='move'||!['dash','leap','fly'].includes(e.animation.style))continue;
      const at=events.findIndex((v,j)=>j<i&&v.actor===e.actor&&v.animation?.kind==='cast'&&['lunge','pounce','dive'].includes(v.animation.style));
      if(at>=0){events.splice(i,1);events.splice(at,0,e);}
    }
    const covered=new Set(events.filter(e=>e.animation?.weaponGroup&&weaponEffects()?.normalize(e.animation.weaponTimeline)).map(e=>e.animation.weaponGroup));
    let actors=copy(previous.actors);const scenes=[];
    // Paired realtime attacks were calculated on the same pre-hit board.
    // Give each action that same visual origin, then merge only its changes
    // before planning later events. Otherwise the second cast can heal away
    // the first hit or make its own caster disappear before attacking.
    let simultaneous=null;
    const mergeAction=()=>{
      if(!simultaneous)return;
      for(const a of actors){
        const before=simultaneous.before.find(b=>b.uid===a.uid),after=simultaneous.after.find(b=>b.uid===a.uid);
        for(const key of Object.keys(a))if(JSON.stringify(a[key])!==JSON.stringify(before[key]))after[key]=a[key];
      }
    };
    for(const [index,event] of events.entries()){
      const raw=event.animation||(['move','monster-move','displace'].includes(event.type)?{kind:'move',style:'walk'}:null);
      if(!raw||raw.weaponGroup&&!raw.weaponTimeline&&covered.has(raw.weaponGroup))continue;
      if(simultaneous&&(simultaneous.id!==raw.simultaneousGroup||simultaneous.action!==raw.actionGroup)){
        mergeAction();
        actors=copy(simultaneous.id===raw.simultaneousGroup?simultaneous.before:simultaneous.after);
        if(simultaneous.id!==raw.simultaneousGroup)simultaneous=null;
      }
      if(raw.simultaneousGroup){
        simultaneous||={id:raw.simultaneousGroup,before:copy(actors),after:copy(actors)};
        simultaneous.action=raw.actionGroup;
      }
      const scene={...raw,sparringRealtime:next.sparringRealtime===true,actor:event.actor,skill:event.skill,label:event.text,eventRevision:raw.actionGroup||String(event.id).split(':')[0],numbers:(raw.numbers||[]).map(number=>({...number})),before:copy(actors)};
      if(raw.weaponTimeline){
        const timeline=weaponEffects()?.normalize(raw.weaponTimeline);
        if(timeline)scene.weaponTimeline=timeline;else delete scene.weaponTimeline;
      }
      for(const key of ['rays','cuts']){
        if(Array.isArray(raw[key]))scene[key]=raw[key].map(line=>Array.isArray(line)?line:line.cells);
      }
      if(scene.kind==='move'&&!scene.visualSkill&&['dash','throw'].includes(scene.style)){
        const revision=String(event.id).split(':')[0];
        const related=events.filter(other=>other.actor===event.actor&&(other.type==='cast'||other.type==='monster-attack')&&
          String(other.id).split(':')[0]===revision&&other.skill);
        const cast=related.find(other=>events.indexOf(other)>index)||related.at(-1);
        if(cast)scene.visualSkill=cast.skill;
      }
      if(scene.kind==='cast'&&['lunge','pounce','dive'].includes(scene.style)){
        const a=actors.find(a=>a.uid===scene.actor);if(a)scene.origin={x:a.x,y:a.y};
      }
      scene.moves=raw.moves||(scene.kind==='move'&&event.path?[{uid:event.actor,path:event.path}]:[]);
      if(scene.kind==='move'){
        scene.moves=scene.moves.filter(m=>m.path?.length>1&&actors.some(a=>a.uid===m.uid));
        if(!scene.moves.length)continue;
        for(const m of scene.moves){const a=actors.find(a=>a.uid===m.uid);Object.assign(a,m.path.at(-1));}
      }
      for(const change of raw.changes||[]){const a=actors.find(a=>a.uid===change.uid);if(a)Object.assign(a,change);}
      scene.after=copy(actors);scene.duration=duration(scene);
      // One area attack hits several enemies at the same instant. Reflections
      // retain their own beat because their source/skill differ.
      const last=scenes.at(-1);
      if(scene.kind==='damage'&&last?.kind==='damage'&&scene.eventRevision===last.eventRevision&&scene.actor===last.actor&&scene.skill===last.skill&&scene.strike===last.strike){
        for(const number of scene.numbers){
          const earlier=last.numbers.find(item=>item.uid===number.uid);
          if(earlier&&number.damage!==undefined&&earlier.damage!==undefined){
            Object.assign(earlier,{damage:earlier.damage+number.damage,
              absorbed:(earlier.absorbed||0)+(number.absorbed||0),hits:(earlier.hits||1)+1});
          }else last.numbers.push({...number});
        }
        last.after=scene.after;last.label=scene.label;
      }else scenes.push(scene);
    }
    combineKnockback(scenes);
    combineChainAdvance(scenes);
    combineManualThrow(scenes);
    combineManualImpact(scenes);
    combineFounderRetreat(scenes);
    if(previous.status!=='finished'&&next.status==='finished'&&!(next.objective?.stage5Rescue&&next.objective.type==='escape'&&next.objective.completed&&next.winner==='player')){
      const me=next.actors.find(a=>a.uid===uid),won=next.winner!=null&&(me?.team===next.winner||uid===next.winner),draw=next.winner==='draw';
      const scene={kind:'finish',style:won?'victory':draw?'draw':'defeat',actor:uid,label:draw?'平分秋色':won?next.mode==='pve'?'此關已破':'克敵制勝':'整裝再戰',before:copy(next.actors),after:copy(next.actors),moves:[],numbers:[]};
      scene.duration=duration(scene);scenes.push(scene);
    }
    // A busy four-monster turn remains short enough to read without building up
    // a delayed input queue. The server clock continues independently.
    const total=scenes.reduce((n,s)=>n+s.duration,0),scale=Math.min(1,4200/total);
    return scenes.map(s=>({...s,duration:s.duration*scale}));
  }
  // Presentation clock only: map wall-clock milliseconds to the original
  // authored timeline. Hits, routes, sound markers and event ordering stay intact.
  const finishers=new Set(['wind-thousand','sky-sever','rock-break','tiger-throw','prism-scatter',
    'bell-echo','weave-domain','mirror-swap','time-union','gravity-crash']);
  const weighted=new Set(['wind-step','rock-quake','dragon-guard','tiger-step','prism-reflect',
    'bell-shock','weave-thread','mirror-summon','time-double','gravity-core','dragon-roar']);
  const damaging=h=>Number(h?.damage)>0||Number(h?.absorbed)>0;
  function contactTimes(scene){
    if(scene?.weaponTimeline){
      const t=scene.weaponTimeline;
      return [...new Set(t.segments.filter(s=>s.hits?.some(damaging)).map(s=>s.impact/t.durationMs))].sort((a,b)=>a-b);
    }
    if(scene?.strikeImpacts?.some(h=>h?.some(damaging)))return scene.strikeImpacts.flatMap((h,i)=>h?.some(damaging)?[strikeTime(scene,i)]:[]);
    if(scene?.parallelImpact&&scene.numbers?.some(damaging))return [scene.impactStart??.4];
    return [];
  }
  // Four-step shove uses a deliberate rhythm rather than the generic short
  // cast clock. The original fist artwork and every committed route remain.
  const CHAIN_BEAT_MS=680;
  function chainPace(scene){
    const original=scene.duration,segments=scene.weaponTimeline?.segments;
    const beats=segments?Array.from(new Map(segments.map(s=>[s.start,s])).keys()).sort((x,y)=>x-y).map(start=>{
      const group=segments.filter(s=>s.start===start),first=group[0],total=scene.weaponTimeline.durationMs;
      return {start:start/total,at:first.impact/total,end:Math.max(...group.map(s=>s.end))/total,hit:group.some(s=>s.hits?.some(damaging))};
    }):[{start:0,at:scene.impactStart??.15,end:1,hit:!!scene.numbers?.some(damaging)}];
    const knots=[{ms:0,p:0}],contactTimes=[];
    for(const [i,beat] of beats.entries()){
      const offset=i*CHAIN_BEAT_MS,stop=beat.at+(beat.end-beat.start)*.10;
      if(beat.start>knots.at(-1).p)knots.push({ms:offset,p:beat.start});
      knots.push({ms:offset+160,p:beat.at},{ms:offset+185,p:Math.min(stop,beat.end)});
      if(beat.hit){contactTimes.push(beat.at);knots.push({ms:offset+260,p:Math.min(stop,beat.end)});}
      knots.push({ms:offset+CHAIN_BEAT_MS,p:beat.end});
    }
    return {...scene,duration:beats.length*CHAIN_BEAT_MS,pace:{knots,sourceDuration:original,contactTimes}};
  }
  function chainBeatProgress(elapsed,hit=true){
    return playbackProgress(chainPace({duration:CHAIN_BEAT_MS,impactStart:.15,numbers:hit?[{damage:1}]:[]}),elapsed);
  }
  function paceScene(scene){
    if(scene.kind==='cast'&&moveFor(scene.skill)==='dragon-guard')return chainPace(scene);
    const meteor=weaponEffects()?.meteorClock(scene);if(meteor)return {...scene,...meteor};
    const core=weaponEffects()?.coreClock?.(scene);if(core)return {...scene,...core};
    if(scene.kind!=='cast'||(!manuals()?.BY_SKILL?.[scene.skill]&&!scene.skill?.startsWith('bow-'))||scene.before?.find(a=>a.uid===scene.actor)?.bot)return scene;
    const move=moveFor(scene.skill),heavy=finishers.has(move),medium=weighted.has(move),chain=move==='dragon-guard';
    const profile=heavy?{pre:300,hold:105,tail:250}:medium?{pre:205,hold:72,tail:190}:{pre:125,hold:42,tail:145};
    // New sword V2 casts keep authored contacts but use a deliberate visual beat.
    // Setup slash is quick, thread snaps after tension, domain has a heavier release.
    const swordPace={
      'prism-slash':{pre:155,hold:62,tail:170},
      'weave-mark':{pre:160,hold:78,tail:180},
      'time-slash':{pre:145,hold:90,tail:230},
      'time-double':{pre:240,hold:120,tail:270},
      'time-union':{pre:365,hold:155,tail:340},
      'weave-thread':{pre:250,hold:105,tail:210},
      'weave-domain':{pre:340,hold:135,tail:280}
    }[move];
    if(scene.weaponTimeline&&swordPace)Object.assign(profile,swordPace);
    if(chain)Object.assign(profile,{pre:105,hold:48,tail:115});
    const original=scene.duration;
    const hits=contactTimes(scene).filter(p=>p>=0&&p<1);
    const authored=scene.weaponTimeline?.segments?.[0]?.impact;
    const nominal=authored!=null?authored/scene.weaponTimeline.durationMs:scene.impactStart??hitTime[move]??.4;
    const marks=hits.length?hits:[clamp(nominal)];
    const knots=[{ms:0,p:0}];let elapsed=0,last=0;
    const append=(ms,p)=>{if(ms>0){elapsed+=ms;knots.push({ms:elapsed,p});}last=p;};
    for(const [i,at] of marks.entries()){
      // Freeze a visibly committed frame, not the blank frame before contact.
      const following=marks[i+1]??1;
      const stop=hits.length?Math.min(at+Math.min(.055,18/(scene.weaponTimeline?.durationMs||original)),at+(following-at)*.28):at;
      const span=Math.max(0,stop-last),natural=span*original;
      const travel=i===0?Math.max(profile.pre,natural*1.04):Math.max(chain?65:85,natural*.92);
      if(span>0){
        // Slow anticipation then rapid release. No new motion or hit is invented.
        if(i===0){const middle=last+span*.43;append(travel*.72,middle);append(travel*.28,stop);}
        else append(travel,stop);
      }
      if(hits.length)append(profile.hold*(hits.length>=4?.72:1),stop);
    }
    append(Math.max(profile.tail,(1-last)*original*.9),1);
    return {...scene,duration:elapsed,pace:{knots,sourceDuration:original,contactTimes:hits}};
  }
  function paceScenes(scenes){
    // Standalone original weapons keep the original V1 animation clock.
    const paced=scenes.map(s=>s.kind==='cast'&&moveFor(s.skill)==='dragon-guard'?chainPace(s):s.kind==='cast'&&!s.weaponTimeline&&manuals()?.BY_SKILL?.[s.skill]&&!manuals().BY_BOOK[manuals().BY_SKILL[s.skill].manualId]?.release?s:paceScene(s));
    if(paced.every((s,i)=>s===scenes[i]))return scenes;
    const total=paced.reduce((sum,s)=>sum+s.duration,0);
    // Bound long multi-monster queues; the canonical plan still caps at 4200ms.
    const scale=Math.min(1,4800/Math.max(1,total));
    return paced.map(s=>scale===1?s:{...s,duration:s.duration*scale,
      ...(s.pace?{pace:{...s.pace,knots:s.pace.knots.map(k=>({...k,ms:k.ms*scale}))}}:{})});
  }
  const guardedSwordMoves=new Set(['prism-slash','weave-mark','weave-thread','weave-domain','time-slash','time-double','time-union']);
  const guardedFrame=scene=>guardedSwordMoves.has(moveFor(scene.skill))||scene.skill?.startsWith('bow-');
  function preserveSwordFrame(scene,now){
    if(!scene?.pace||!scene.weaponTimeline||!guardedFrame(scene))return scene;
    const last=scene.visualFrameAt??scene.started;
    // Clamp elapsed presentation, not server time. Normal refresh rates
    // preserve the authored pace; even a WebKit stall cannot skip impact.
    const gap=Math.max(0,now-last),lost=Math.max(0,gap-64);
    scene.started+=lost;scene.visualFrameAt=now;
    return scene;
  }
  function preserveRealtimeFrames(scenes,now){
    const guarded=scenes.filter(s=>s.started<=now&&s.pace&&s.weaponTimeline&&guardedFrame(s));
    const lost=Math.max(0,...guarded.map(s=>now-(s.visualFrameAt??s.started)-64));
    // Shift the entire pending presentation together so a stalled frame
    // cannot let a later movement overtake its sword strike. Server time and
    // accepted commands are independent of this visual clock.
    if(lost)for(const s of scenes)s.started+=lost;
    for(const s of guarded)s.visualFrameAt=now;
    return scenes;
  }
  function playbackProgress(scene,elapsed){
    if(!scene)return 0;
    if(!scene.pace)return clamp(elapsed/scene.duration);
    const knots=scene.pace.knots,t=Math.max(0,elapsed);
    for(let i=1;i<knots.length;i++){
      const a=knots[i-1],b=knots[i];
      if(t<=b.ms)return a.p+(b.p-a.p)*clamp((t-a.ms)/(b.ms-a.ms));
    }
    return 1;
  }
  // A real-time chain must use the same paced scenes as its punch VFX.
  // Hold the previous beat's endpoint between beats; never interpolate the
  // entire committed route on a separate, shorter movement clock.
  // All skill and ordinary movement use their authored scene clock.
  // V2 timelines store moves in segments (not scene.moves).
  function motionUids(scene){
    return [...new Set(scene.weaponTimeline
      ?scene.weaponTimeline.segments.flatMap(s=>s.moves.map(m=>m.uid))
      :(scene.moves||[]).map(m=>m.uid))];
  }
  function sceneMotionPose(scene,uid,p){
    if(!motionUids(scene).includes(uid))return null;
    if(scene.weaponTimeline)return weaponEffects()?.motionPose(scene.weaponTimeline,uid,p)||null;
    // Legacy dungeon scenes may not have a complete after/HP snapshot.
    // The shared sampler still supplies the exact displacement and lift.
    const actor=sample({...scene,numbers:[],after:scene.after||scene.before},p).find(a=>a.uid===uid);
    return actor?{x:actor.x,y:actor.y,lift:actor.lift||0,sway:actor.sway||0,scaleX:actor.scaleX||1,scaleY:actor.scaleY||1,opacity:actor.opacity??1}:null;
  }
  function motionTrackPose(scenes,uid,now){
    const track=scenes.filter(s=>motionUids(s).includes(uid)).sort((a,b)=>a.started-b.started);
    if(!track.length||now>=track.at(-1).started+track.at(-1).duration)return null;
    let previous=null;
    for(const scene of track){
      if(now<scene.started)return previous?sceneMotionPose(previous,uid,1):sceneMotionPose(scene,uid,0);
      if(now<scene.started+scene.duration)return sceneMotionPose(scene,uid,playbackProgress(scene,now-scene.started));
      previous=scene;
    }
    return null;
  }
  function visualUids(scene){
    const hits=scene.weaponTimeline?scene.weaponTimeline.segments.flatMap(s=>s.hits.map(h=>h.uid)):(scene.numbers||[]).map(h=>h.uid);
    const bots=new Set((scene.before||[]).filter(a=>a.bot).map(a=>a.uid));
    return [...new Set([...motionUids(scene),...hits.filter(uid=>bots.has(uid)),...(scene.kind==='cast'&&(bots.has(scene.actor)||scene.sparringRealtime)?[scene.actor]:[])])];
  }
  // Incoming hits add a flash without replacing a player's independently
  // committed movement with the attack's older position snapshot.
  function realtimeHitFlash(scenes,uid,now){
    let flash=0;
    for(const s of scenes){
      if(now<s.started||now>=s.started+s.duration)continue;
      const pose=sample(s,playbackProgress(s,now-s.started)).find(a=>a.uid===uid);
      flash=Math.max(flash,pose?.flash||0);
    }
    return flash;
  }
  function actorTrackPose(scenes,uid,now){
    const track=scenes.filter(s=>visualUids(s).includes(uid)).sort((a,b)=>a.started-b.started);
    if(!track.length||now>=track.at(-1).started+track.at(-1).duration)return null;
    let previous=null;
    for(const s of track){
      if(now<s.started&&previous)return sample(previous,1).find(a=>a.uid===uid)||null;
      if(now<s.started+s.duration)return sample(s,playbackProgress(s,Math.max(0,now-s.started))).find(a=>a.uid===uid)||null;
      previous=s;
    }
    return null;
  }
  function visibleActor(a){return a&&(a.hp>0||a.visualDying)&&((a.opacity??1)>0);}
  // Incoming damage is visual-only and independent of the player's movement.
  // Reconstruct the pending portion of each committed HP/shield change,
  // rather than overwriting the player's current position with a stale pose.
  function pendingHealth(scenes,actor,now){
    let hp=actor.hp,shield=actor.shield||0;
    for(const s of scenes){
      if(now>=s.started+s.duration)continue;
      const before=s.before?.find(a=>a.uid===actor.uid),after=s.after?.find(a=>a.uid===actor.uid);
      if(!before||!after||before.hp===after.hp&&(before.shield||0)===(after.shield||0))continue;
      const pose=sample(s,playbackProgress(s,Math.max(0,now-s.started))).find(a=>a.uid===actor.uid);
      if(pose){hp+=pose.hp-after.hp;shield+=(pose.shield||0)-(after.shield||0);}
    }
    return {hp:Math.max(0,Math.min(actor.maxHp||Infinity,hp)),shield:Math.max(0,shield)};
  }
  function scheduleRealtimeScenes(existing,planned,now){
    const pending=existing.filter(s=>s.started+s.duration>now),ends=new Map(),batch=[];
    const participants=s=>[...new Set([s.actor,...visualUids(s)].filter(Boolean))];
    for(const s of pending)for(const uid of participants(s))ends.set(uid,Math.max(ends.get(uid)||now,s.started+s.duration));
    for(const q of planned.filter(s=>s.kind!=='turn')){
      const ids=participants(q),start=Math.max(now,...ids.map(uid=>ends.get(uid)||now));
      const s={...q,started:start};batch.push(s);
      for(const uid of ids)ends.set(uid,start+s.duration);
    }
    return {scenes:[...pending,...batch],batch};
  }
  function chainMotionTracks(scenes){
    const chains=scenes.filter(s=>s.kind==='cast'&&(s.style==='fist-chain'||moveFor(s.skill)==='dragon-guard'));
    const tracks=new Map();
    for(const scene of chains){
      const group=chains.filter(s=>s.actor===scene.actor&&s.eventRevision===scene.eventRevision);
      const ids=new Set(group.flatMap(s=>[s.actor,...(s.moves||[]).map(m=>m.uid),
        ...(s.after||[]).filter(a=>{const b=s.before?.find(t=>t.uid===a.uid);return b&&(b.x!==a.x||b.y!==a.y);}).map(a=>a.uid)]));
      for(const uid of ids)tracks.set(uid,{scenes:group,endsAt:Math.max(...group.map(s=>s.started+s.duration))});
    }
    return tracks;
  }
  function chainMotionPose(track,uid,now){
    if(!track?.scenes?.length||now>=track.endsAt)return null;
    const scene=track.scenes.find(s=>now<s.started+s.duration);
    if(!scene)return null;
    const p=playbackProgress(scene,Math.max(0,now-scene.started));
    const actor=sample(scene,p).find(a=>a.uid===uid);
    return actor?{x:actor.x,y:actor.y,lift:actor.lift||0,sway:actor.sway||0,scaleX:actor.scaleX||1,scaleY:actor.scaleY||1}:null;
  }
  function pacedContact(scene,p){
    if(!scene?.pace||!scene.weaponTimeline)return 0;
    return Math.max(0,...scene.pace.contactTimes.map(at=>{
      const move=moveFor(scene.skill),force=move==='weave-domain'?1.35:move==='weave-thread'?1.15:move==='weave-mark'?1:.8;
      const age=(p-at)/.16;return age>=0&&age<1?force*(1-age)**2:0;
    }));
  }
  function crossCutImpact(scene,progress){
    if(scene?.kind!=='cast'||moveFor(scene.skill)!=='sky-cloud')return null;
    const index=progress>=strikeTime(scene,1)?1:0;
    const phase=(progress-strikeTime(scene,index))/.16;
    const hits=scene.strikeImpacts?.[index]?.filter(hit=>hit.uid!==scene.actor&&hit.damage!==undefined);
    if(phase<0||phase>=1||!hits?.length)return null;
    return {index,phase,hits,strength:(1-phase)**2*(index===0?.85:1.3)};
  }
  // A short contact pulse strengthens the hit without stopping the movement.
  function impactPulse(scene,progress){
    if(moveFor(scene?.skill)==='sky-cloud')return crossCutImpact(scene,progress)?.strength||0;
    if(scene?.kind==='cast'&&scene.skill==='wild-charge-wall'){const q=(progress-(scene.impactStart??.4))/.22;return q>0&&q<1?Math.sin(Math.PI*q):0;}
    if(scene?.kind!=='cast'||!heavyMoves.has(moveFor(scene.skill)))return 0;
    const landed=scene.throwImpact&&scene.moves?.some(m=>m.timing==='manual-throw');
    if(!landed&&(!scene.parallelImpact||!scene.numbers?.some(n=>n.uid!==scene.actor&&n.damage!==undefined)))return 0;
    const q=(progress-scene.impactStart)/.22;
    return q>0&&q<1?Math.sin(Math.PI*q)*(1-q*.2):0;
  }
  function sample(scene,progress){
    const p=clamp(progress),actors=sampleRaw(scene,p);
    for(const a of actors){
      const before=scene.before?.find(b=>b.uid===a.uid),after=scene.after?.find(b=>b.uid===a.uid);
      // A lethal hit keeps its sprite on the committed path until the final
      // beat. HP can reach zero before the visual death fade completes.
      if(before?.hp>0&&(after?.hp<=0||a.hp<=0)&&p<1){
        a.visualDying=true;
        a.opacity=Math.min(1,Math.max(0,(1-p)/.18));
      }
    }
    return actors;
  }
  function sampleRaw(scene,progress){
    if(scene.weaponTimeline&&weaponEffects())return weaponEffects().sample(scene.weaponTimeline,scene.before,scene.after||[],clamp(progress));
    const p=clamp(progress),beat=Math.sin(Math.PI*p),actors=copy(scene.before);
    const impact=scene.parallelImpact?clamp((p-scene.impactStart)/(1-scene.impactStart)):p;
    const crossed=moveFor(scene.skill)==='sky-cloud',cutImpact=crossed?crossCutImpact(scene,p):null;
    const weight=crossed?(cutImpact?.strength||0):impactPulse(scene,p);
    for(const a of actors){
      a.opacity=1;a.lift=0;a.scaleX=1;a.scaleY=1;a.flash=0;
      const move=(scene.moves||[]).find(m=>m.uid===a.uid);
      if(move){
        const advance=move.timing==='chain-advance',throwing=move.timing==='manual-throw',retreat=move.timing==='founder-retreat';
        const route=move.path,style=advance?'dash':throwing?'throw':scene.parallelImpact?'push':scene.style;
        const moveProgress=retreat?founderRetreatProgress(scene,p):advance?p:throwing?throwProgress(scene,p):scene.parallelImpact?impact:p;
        const teleport=style==='teleport',fast=['dash','rush','push'].includes(style);
        const flowingPush=!advance&&scene.style==='fist-chain'&&scene.parallelImpact;
        const t=(retreat||advance||flowingPush?moveProgress:fast?1-(1-moveProgress)**3:smooth(moveProgress))*(route.length-1),i=Math.min(route.length-2,Math.floor(t)),f=t-i;
        const from=route[i],to=route[i+1];
        if(teleport){Object.assign(a,p<.5?route[0]:route.at(-1));a.opacity=Math.abs(2*p-1);if(a.bot)a.scaleX=.55+.45*a.opacity;}
        else{a.x=from.x+(to.x-from.x)*f;a.y=from.y+(to.y-from.y)*f;}
        // Player sprites follow the committed path without changing pose or size.
        if(a.bot){
          if(jumps.has(style))a.lift=(throwing?Math.sin(Math.PI*moveProgress):beat)*(style==='fly'?.55:.8);
          else if(['heavy','sentinel'].includes(style)){a.lift=Math.abs(Math.sin(p*Math.PI*(route.length-1)))*.045;a.scaleY=1-beat*.045;}
          else if(style==='weave'){a.sway=Math.sin(p*Math.PI*6)*.055;}
          else if(style!=='sideways'&&style!=='push')a.lift=Math.abs(Math.sin(p*Math.PI*(route.length-1)*2))*.055;
        }
      }
      if(a.bot&&scene.actor===a.uid&&scene.kind==='cast'){
        const target=scene.target||a,dx=target.x-a.x,dy=target.y-a.y,length=Math.hypot(dx,dy)||1;
        a.x+=dx/length*beat*.12;a.y+=dy/length*beat*.12;a.scaleX=1+beat*.06;a.scaleY=1+beat*.06;
        if(scene.skill==='vine-root'||scene.skill==='vine-command'){a.x-=dx/length*beat*.12;a.y-=dy/length*beat*.12;a.scaleY*=1+.10*beat;}
        if(scene.skill==='vine-flank'){a.scaleX*=1+.09*beat;a.scaleY*=1-.12*beat;}
        if(scene.skill==='wild-charge'){a.scaleY*=1-.23*beat;a.scaleX*=1+.13*beat;}
        if(['wild-shock','wild-echo'].includes(scene.skill)){a.scaleY*=1-.18*beat;a.lift=.10*Math.sin(Math.PI*Math.min(1,p*2));}
        if(weight){a.scaleX*=1+weight*.10;a.scaleY*=1-weight*.08;}
      }
      const number=(scene.numbers||[]).find(n=>n.uid===a.uid);
      if(weight&&move?.timing==='manual-throw'&&!number){
        if(a.bot){a.scaleX*=1+weight*.18;a.scaleY*=1-weight*.16;}
        a.flash=weight*.6;
      }
      if((scene.kind==='damage'||scene.parallelImpact)&&number&&impact>0){
        const impactBeat=Math.sin(Math.PI*impact);
        a.flash=impactBeat*.6;
        if(a.bot&&!crossed&&scene.style!=='fist-chain'&&move?.timing!=='manual-throw')a.x+=Math.sin(impact*Math.PI*5)*(1-impact)*.07;
        if(weight&&!crossed&&a.uid!==scene.actor){
          a.flash=Math.max(a.flash,weight*.9);
          if(a.bot){a.scaleX*=1+weight*.18;a.scaleY*=1-weight*.16;}
        }
        const after=scene.after.find(b=>b.uid===a.uid);
        let lifeProgress=impact;
        if(scene.strikeImpacts){
          a.flash=0;
          for(const [index,beatNumbers] of scene.strikeImpacts.entries()){
            const hit=beatNumbers.find(n=>n.uid===a.uid);if(!hit)continue;
            const time=p-strikeTime(scene,index),progress=clamp(time/.12);
            a.hp-=hit.damage*progress;a.shield=Math.max(0,a.shield-(hit.absorbed||0)*progress);
            a.flash=Math.max(a.flash,Math.sin(Math.PI*progress)*.6);
            lifeProgress=progress;
          }
          if(cutImpact?.hits.some(hit=>hit.uid===a.uid)){
            a.flash=Math.max(a.flash,clamp(weight*.95));
            if(a.bot){
              a.sway=(cutImpact.index===0?1:-1)*weight*.14;
              a.scaleX*=1+weight*.16;a.scaleY*=1-weight*.12;
            }
          }
          if(p===1){a.hp=after.hp;a.shield=after.shield;}
        }else{a.hp+=(after.hp-a.hp)*impact;a.shield=after.shield;}
        if(after.hp<=0){a.opacity=1-smooth(clamp((lifeProgress-.35)/.65));if(a.bot)a.scaleY*=1-lifeProgress*.25;}
      }
      if(scene.kind==='restore'&&number){const after=scene.after.find(b=>b.uid===a.uid);a.hp=a.hp+(after.hp-a.hp)*p;a.shield=after.shield;}
      if(a.bot&&scene.kind==='dodge'&&scene.actor===a.uid)a.x+=beat*.18;
      if(scene.kind==='withdraw'&&scene.actor===a.uid){a.opacity=1-p;if(a.bot)a.lift=p*.3;}
    }
    return actors;
  }
  return Object.freeze({plan,sample,founderRetreatProgress,impactPulse,crossCutImpact,strikeTime,throwProgress,flyingSwordPose,CHAIN_BEAT_MS,chainPace,chainBeatProgress,paceScene,paceScenes,preserveSwordFrame,preserveRealtimeFrames,playbackProgress,pacedContact,motionUids,sceneMotionPose,motionTrackPose,visualUids,actorTrackPose,visibleActor,pendingHealth,realtimeHitFlash,scheduleRealtimeScenes,chainMotionTracks,chainMotionPose});
});
