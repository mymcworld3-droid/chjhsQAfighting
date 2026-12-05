import {TacticalRenderer} from './tactical-renderer.js?v=20261205-shen-dialogue-v4';
import {STORY_CHARACTERS,playerPortraitPath} from './story/story-scripts.js';
import {storyDialogueStyles,storyDialogueMarkup} from './story/story-dialogue.js?v=1';
import {createStoryTextGate} from './story/story-text-gate.js?v=1';
import {COUNT,TIMES,clamp,in3,out3,out4,inOut,mix,polar,angle,fallProgress,edgeExit,retreatPose,bladeSlot,buildVolley,volleyPosition,killPose,recallPosition} from './stage3-rescue-motion.mjs?v=2';
const R=globalThis.QATactical,UID='stage3-preview-player',TOTAL=4,MAX_ENEMIES=11;
const PACK=[2,0,3,4,7,12];
const $=id=>document.getElementById(id),canvas=$('battle'),overlay=$('story-fx'),ctx=overlay.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const sister='./'+STORY_CHARACTERS.shen.image;
const portraitCache=new Map();
function preloadStoryPortraits(gender){for(const expression of ['neutral','confused','happy','determined']){const src='./'+playerPortraitPath(gender,expression);if(portraitCache.has(src))continue;const img=new Image();img.decoding='async';img.src=src;portraitCache.set(src,img);}}
const art=new Image();art.decoding='async';art.src='./assets/story/characters/shen-battle.webp?v=1';
const entranceArt=new Image();entranceArt.decoding='async';entranceArt.src='./assets/story/cg/shen-entrance.png?v=1';
const entranceReady=entranceArt.decode().then(()=>true,()=>false);
const style=document.createElement('style');style.textContent=storyDialogueStyles('#story-modal')+`
 #story-modal.shen-entrance .story-art img{animation:shenEntranceReveal .7s ease-out both}
 #story-modal.shen-entrance .story-dialogue{min-height:0;padding:12px 16px}
 #story-modal.shen-entrance .story-text{min-height:0;margin:6px 0}
 @keyframes shenEntranceReveal{from{opacity:0}to{opacity:1}}
 @media(prefers-reduced-motion:reduce){#story-modal.shen-entrance .story-art img{animation:none}}
 `;document.head.append(style);
let state,renderer,rounds=0,phase='opening',mode='move',serial=0,locked=false,nextLine=null,gate=null;
const hero=()=>state.actors[0],enemies=()=>state.actors.filter(a=>a.bot&&R.alive(a));
const say=t=>{$('message').textContent=t;};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const live=()=>phase==='playing'&&!locked&&!renderer?.isAnimating&&state.status==='active';
const tilePoint=p=>({x:renderer.ox+(p.x+.5)*renderer.cell,y:renderer.oy+(p.y+.5)*renderer.cell});
function refresh(){
 if(!state)return;const h=hero(),disabled=!live();
 $('round').textContent=phase==='won'?'逃脫成功':phase==='lost'?'逃脫失敗':phase==='rescue'?'劇情演出':'第 '+Math.min(TOTAL,rounds+1)+' 回合';
 $('progress').textContent='已存活 '+rounds+' / '+TOTAL+' 回合';$('survival').value=rounds;
 $('actor-status').textContent='體力 '+h.stamina+' / '+R.LIMITS.stamina+' · 出手 '+h.attacks+' / '+R.attackLimit(h);
 $('hp').textContent='生命 '+h.hp+' / '+h.maxHp;
 for(const id of ['move','attack','correct','wrong','skill','end'])$(id).disabled=disabled;
 $('correct').disabled=$('wrong').disabled=disabled||h.questions>=R.LIMITS.questions;
 for(const id of ['reset','seed','gender','reset-view'])$(id).disabled=locked||renderer.isAnimating||phase==='rescue'||phase==='opening';
 $('move').setAttribute('aria-pressed',String(mode==='move'));$('attack').setAttribute('aria-pressed',String(mode==='attack'));
}
function render(){renderer.update(state,UID,mode==='attack'?($('skill').value==='basic'?'attack':'manual:'+$('skill').value):'move',null);refresh();}
function setMode(m){if(!live())return;mode=m;render();}
function openCells(s,a,entry,minDistance=3){
 const h=s.actors[0],cells=[],targetDistance=4;
 for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
  const p={x,y},foot=R.footprint({...a,...p}),distance=Math.min(...foot.map(q=>R.dist(q,h)));
  if(distance<minDistance||!R.canOccupy(s,a,p))continue;
  const exits=[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>R.canOccupy(s,a,{x:x+dx,y:y+dy})).length;
  if(a.boss&&!exits)continue;
  cells.push({p,score:Math.abs(distance-targetDistance)*2+R.dist(p,entry)*.7-exits*.25});
 }
 return cells.sort((a,b)=>a.score-b.score||a.p.y-b.p.y||a.p.x-b.p.x).map(c=>c.p);
}
function spawn(s,uid,giant=false,index=0){
 if(s.actors.filter(a=>a.bot&&R.alive(a)).length>=MAX_ENEMIES)return false;
 const h=s.actors[0],species=giant?8:PACK[index%PACK.length],profile=R.monsterProfile(species);
 const a=R.actor({uid,bot:true,team:'monster',name:giant?'狂暴巨獸':profile.name,species,level:3,role:'chase',
 atk:Math.round(h.atk*(giant?1.3:.64+(index%3)*.05)),maxHp:Math.round(h.atk*(giant?14:3.2+(index%3)*.3)),...(giant?{boss:true,bossKind:'rock'}:{})},{x:0,y:0});
 a.escapeHunt=true;
 const entries=[{x:s.width-1,y:Math.floor(s.height/2)},{x:Math.floor(s.width/2),y:0},{x:Math.floor(s.width/2),y:s.height-1},{x:0,y:Math.floor(s.height/2)}];
 const entry=entries[index%entries.length];
 const p=openCells(s,a,entry)[0]||(giant?openCells(s,a,entry,2)[0]:null);
 if(!p)return false;Object.assign(a,p);s.actors.push(a);return true;
}
function reset(){
 if(locked||renderer?.isAnimating||phase==='rescue')return;
 gate?.stop();nextLine=null;$('story-modal').hidden=true;ctx.clearRect(0,0,overlay.width,overlay.height);
 rounds=0;sisterCell=null;renderer.storyActorPose=null;mode='move';phase='opening';locked=true;$('skill').value='basic';
 const requestedSeed=$('seed').value.trim()||'stage-3-preview',battleId='stage3-preview-'+(++serial);
 const createBoard=seed=>R.create({id:battleId,mode:'pve',players:[{uid:UID,name:'修士',gender:$('gender').value,atk:200,maxHp:1000}],trial:{stage:3,seed,layoutVersion:4}});
 state=createBoard(requestedSeed);
 // Escape is simulator-only. The shared engine still resolves actual moves,
 // attacks and deaths; no elimination victory or answer prerequisite applies.
 state={...state,trial:{...state.trial,mode:'escape'},objective:{type:'escape',rounds:TOTAL,completedRounds:0,completed:false},pveMetrics:{...state.pveMetrics,mode:'escape'}};
 // Reserve a mobile 2x2 giant on the opening board. On rare crowded layouts,
 // regenerate via the same stage generator rather than shrinking the giant.
 for(let attempt=0;!spawn(state,'escape-giant',true);attempt++){
  if(attempt>=15)throw new Error('無法配置巨獸，請更換地圖種子');
  const alternate=createBoard(requestedSeed+':giant-'+(attempt+1));
  state={...alternate,trial:{...alternate.trial,mode:'escape'},objective:{type:'escape',rounds:TOTAL,completedRounds:0,completed:false},pveMetrics:{...alternate.pveMetrics,mode:'escape'}};
 }
 for(const a of state.actors.filter(a=>a.bot&&!a.boss)){a.escapeHunt=true;a.role='chase';a.atk=Math.max(a.atk,Math.round(hero().atk*.66));a.hp=a.maxHp=Math.max(a.maxHp,Math.round(hero().atk*3.2));}
 for(let i=0;i<4;i++)spawn(state,'escape-initial-'+i,false,i);
 R.prepareIntents(state);$('stage-title').textContent=state.trial.title+' · 絕境逢生';
 render();renderer.resetView();say('狂暴巨獸已在戰場！存活四個完整回合，不必擊敗所有靈獸。');
 void opening();
}
async function opening(){preloadStoryPortraits(hero().gender);try{await dialogue([['玩家','不是吧……還來！？','confused'],['玩家','以我現在的實力，根本不可能打得過牠們……','confused'],['玩家','只能先想辦法活下來了！','determined']]);phase='playing';}
 finally{locked=false;render();}}
function dialogue(lines,{entranceCG=false}={}){return (async()=>{renderer.setPaused(true);try{for(let i=0;i<lines.length;i++){
 const [who,line,expression='neutral']=lines[i],modal=$('story-modal'),isPlayer=who==='玩家',isNarrator=who==='旁白',showCG=entranceCG&&i===0&&entranceArt.complete&&entranceArt.naturalWidth>0;modal.className='story-modal'+(showCG?' cg cg-cutaway cg-silent shen-entrance':isPlayer?' player':'');
 modal.querySelector('.story-dialogue')?.remove();modal.insertAdjacentHTML('beforeend',storyDialogueMarkup({speaker:who,text:'',index:i+1,total:lines.length,nextLabel:i+1===lines.length?'繼續':'下一句',hint:'請閱讀劇情…'}));
 $('portrait').style.visibility=isNarrator?'hidden':'';
 $('portrait').src=showCG?entranceArt.src:isPlayer?'./'+playerPortraitPath(hero().gender,expression):sister;$('portrait').alt=showCG?'沈清霜現身，震懾圍攻主角的靈獸':isPlayer?'修士':'沈清霜';
 const text=modal.querySelector('.story-text'),next=modal.querySelector('.story-next'),hint=modal.querySelector('.story-actions-left span:last-child');
 text.setAttribute('aria-label',line);next.disabled=true;modal.hidden=false;
 if(showCG){await wait(reduced.matches?0:800);modal.classList.remove('cg-silent');}
 await new Promise(resolve=>{gate=createStoryTextGate({write:t=>{text.textContent=t;},reduced:reduced.matches,onStatus:p=>{next.disabled=p!=='ready';hint.textContent=p==='ready'?'點擊任意處 / Enter / Space':'請閱讀劇情…';if(p==='ready')next.focus({preventScroll:true});}});
 nextLine=()=>{if(gate.consume()){nextLine=null;resolve();}};next.onclick=()=>nextLine?.();gate.play(line);});
 }}finally{$('story-modal').hidden=true;nextLine=null;renderer.setPaused(false);}})();}
$('story-modal').onclick=e=>{if(!e.target.closest('button'))nextLine?.();};
document.addEventListener('keydown',e=>{if(nextLine&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)nextLine();}},true);
function charge(correct){if(!live())return;try{state=R.answer(state,UID,correct);say('');render();}catch(e){say(e.message);}}
function tile(p){if(!live())return;try{const id=$('skill').value,cmd=mode==='move'?{type:'move',...p}:id==='basic'?{type:'attack',...p}:{type:'manual',skillId:id,...p};
 const previous=state.turn;state=R.apply(state,UID,cmd);say('');render();if(state.turn>previous||hero().hp<=0)void finishTurn(previous);
 }catch(e){say(e.message);}}
async function settle(){while(renderer.isAnimating)await wait(45);}
async function finishTurn(previous){
 locked=true;refresh();try{
 await settle();
 if(hero().hp<=0||state.status==='finished'&&state.winner==='monster'){phase='lost';say('逃脫失敗。重置戰場即可重新挑戰。');return;}
 if(state.turn<=previous)return;
 rounds=Math.min(TOTAL,rounds+1);
 state={...state,objective:{...state.objective,completedRounds:rounds}};
 if(rounds===TOTAL){phase='rescue';render();await rescue();return;}
 // Reinforcements appear only after the completed enemy turn. Each new
 // enemy receives a normal telegraph before it can deal any damage.
 const next=structuredClone(state);
 if(!next.actors.some(a=>a.uid==='escape-giant'))spawn(next,'escape-giant',true);
 for(let i=0;i<2;i++)spawn(next,'escape-wave-'+rounds+'-'+i,false,rounds*2+i+2);
 R.prepareIntents(next);next.revision++;state=next;mode='move';
 say(['','更多靈獸從不同方向逼近！注意巨獸的警示範圍。','增援再次出現，利用地形拉開距離。','最後一波靈獸增援！撐過這次敵方行動！'][rounds]);render();
 }catch(e){phase='error';say('演出中斷：'+e.message+'。請重置戰場。');console.error(e);}
 finally{locked=false;render();}
}
async function end(){if(!live())return;const previous=state.turn;try{state=R.apply(state,UID,{type:'end'});render();await finishTurn(previous);}catch(e){say(e.message);}}
let sisterCell=null;
function drawSister(){if(!sisterCell)return;const p=tilePoint(sisterCell),c=renderer.cell;ctx.save();ctx.beginPath();ctx.ellipse(p.x,p.y+c*.18,c*.28,c*.12,0,0,Math.PI*2);ctx.fillStyle='#0005';ctx.fill();ctx.beginPath();ctx.ellipse(p.x,p.y+c*.15,c*.34,c*.2,0,0,Math.PI*2);ctx.strokeStyle='#a2d8c4';ctx.lineWidth=1.5;ctx.stroke();if(art.complete&&art.naturalWidth){const size=c*1.18;ctx.drawImage(art,p.x-size/2,p.y-size*.76,size,size);}else{ctx.fillStyle='#a9f5df';ctx.beginPath();ctx.arc(p.x,p.y,c*.24,0,Math.PI*2);ctx.fill();}ctx.restore();}
function fxFrame(duration,draw){return new Promise((resolve,reject)=>{const start=performance.now();function tick(now){
 const rect=overlay.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
 if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
 const elapsed=now-start,t=clamp(elapsed/(reduced.matches?120:duration));try{draw(reduced.matches?1:t,rect.width,rect.height);drawSister();}catch(error){reject(error);return;}if(t<1)requestAnimationFrame(tick);else resolve();
 }requestAnimationFrame(tick);});}
function beam(a,b,alpha,width){ctx.save();ctx.globalAlpha=Math.max(0,alpha);ctx.lineCap='round';ctx.shadowBlur=16;ctx.shadowColor='#72f5ce';
 for(const [w,color] of [[width,'#36bfa4'],[width*.4,'#b8ffea'],[width*.12,'#ffffff']]){ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,w);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}ctx.restore();}
function sword(x,y,angle,length,alpha){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=alpha;ctx.shadowBlur=12;ctx.shadowColor='#8fffe1';ctx.fillStyle='#c4ffea';ctx.beginPath();ctx.moveTo(length*.55,0);ctx.lineTo(-length*.28,-length*.065);ctx.lineTo(-length*.42,0);ctx.lineTo(-length*.28,length*.065);ctx.closePath();ctx.fill();ctx.strokeStyle='#d8fff0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-length*.3,-length*.14);ctx.lineTo(-length*.3,length*.14);ctx.stroke();ctx.restore();}
// Layered formation and physical blades. Each effect uses current board geometry.
function ring(p,r,a=1,w=2){if(r<=0||a<=0)return;ctx.save();ctx.globalAlpha=clamp(a);ctx.strokeStyle='#8affdf';ctx.lineWidth=w;ctx.shadowColor='#46d6bc';ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.stroke();ctx.restore();}
function formation(p,c,t,opacity=1,open=NaN){
 const radius=3*c,rot=out3(t)*Math.PI*.8;
 ring(p,radius,opacity,2);ring(p,radius*.82,opacity*.65,1);ring(p,radius*.39,opacity*.75,1);
 ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=clamp(opacity);ctx.strokeStyle='#a8fbe0';ctx.lineWidth=1.2;
 for(let i=0;i<COUNT;i++){const a=angle(i)+rot;ctx.save();ctx.rotate(a);ctx.beginPath();ctx.moveTo(radius*.86,-c*.07);ctx.lineTo(radius*.92,0);ctx.lineTo(radius*.86,c*.07);ctx.moveTo(radius*.97,-c*.07);ctx.lineTo(radius*.97,c*.07);ctx.stroke();ctx.restore();}
 ctx.rotate(-2*rot);for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(radius*.4,0);ctx.lineTo(radius*.75,-c*.15);ctx.lineTo(radius*.75,c*.15);ctx.closePath();ctx.stroke();}
 ctx.restore();
}
function sparks(p,c,t,count=12){ctx.save();ctx.globalAlpha=1-clamp(t);ctx.fillStyle='#caffee';for(let i=0;i<count;i++){const a=i*2.39996,q=polar(p,c*(.1+out4(t)*(.4+(i%5)*.16)),a);ctx.fillRect(q.x,q.y,2,2);}ctx.restore();}
function blades(p,c,open=NaN,lift=0,aim=0,targets=[]){
 for(let i=0;i<COUNT;i++){const slot=bladeSlot({x:0,y:0},i,open,lift),q={x:p.x+slot.x*c,y:p.y+slot.y*c};
 const target=targets[i],dir=target?Math.atan2(target.y-q.y,target.x-q.x):angle(i);
 const turn=Math.atan2(Math.sin(dir-Math.PI/2),Math.cos(dir-Math.PI/2));
 sword(q.x,q.y,Math.PI/2+turn*aim,c*.92,1);
 }
}
function poseEnemies(pose){renderer.storyActorPose=pose;renderer.draw();}
async function rescue(){
 const h=hero(),remaining=enemies(),threat=remaining.find(a=>a.uid==='escape-giant')||remaining[0];
 const center=()=>tilePoint(h),c=()=>renderer.cell;
 // Four real enemy turns have already finished. This last strike is narrative only.
 try{
 if(threat){say('靈獸凝聚最後一擊……');await fxFrame(TIMES.threat,t=>{const a=tilePoint(threat),b=center();ring(a,c()*(.3+in3(t)*.6),.65);beam(a,b,t*.55,c()*.08);});}
 state={...state,actors:state.actors.map(a=>a.bot?{...a,intent:null}:a)};render();
 say('青霄御劍陣');
 await fxFrame(TIMES.form,t=>{const p=center(),size=c();ctx.save();ctx.globalAlpha=.8;ctx.fillStyle='#caffee';for(let i=0;i<32;i++){const q=polar(p,size*(.1+3*(1-in3(t))),i*2.39996);ctx.fillRect(q.x,q.y,2,2);}ctx.restore();formation(p,size*out4(t),t);});
 await fxFrame(TIMES.fall,t=>{const p=center(),size=c();formation(p,size,1);
 for(let i=0;i<COUNT;i++){const f=fallProgress(t,i);if(f<=0)continue;const q=polar(p,3*size,angle(i)),y=q.y-size*5*(1-in3(f));
 if(f<1)beam({x:q.x,y:y-size*(.3+f*f*1.8)},{x:q.x,y},.7,size*.12);
 sword(q.x,y,Math.PI/2,size*.92,1);if(f===1){const impact=clamp((t*TIMES.fall-i*17-200)/140);ring(q,size*(.12+out4(impact)*.45),1-impact);sparks(q,size*.55,impact,6);}
 }});
 // Fast shockwave, then hold the displaced visual poses during the entrance.
 await fxFrame(TIMES.burst,t=>{const p=center(),size=c();const k=out4(t);formation(p,size,1);blades(p,size);ring(p,size*(.2+5*k),1-t,Math.max(1,size*.12*(1-t)));sparks(p,size*3,t,24);poseEnemies(a=>a.bot?retreatPose(a,h,t,state.width,state.height,'burst'):a);});
 const nearby=[];for(let y=0;y<state.height;y++)for(let x=0;x<state.width;x++){const p={x,y};if(R.dist(p,h)>0&&R.canOccupy(state,{uid:'shen-rescue'},p))nearby.push(p);}
 nearby.sort((a,b)=>R.dist(a,h)-R.dist(b,h)||R.dist(a,threat||h)-R.dist(b,threat||h));
 const landing=nearby[0]||{x:h.x,y:h.y-1},entry=edgeExit(landing,state.width,state.height),opening=Math.atan2(entry.y-h.y,entry.x-h.x);
 await fxFrame(TIMES.entrance,t=>{const p=center(),size=c(),f=inOut(t);formation(p,size,1);blades(p,size,opening);sisterCell=mix(entry,landing,f);
 const here=tilePoint(sisterCell);for(let i=3;i>=1;i--){const prev=tilePoint(mix(entry,landing,inOut(Math.max(0,t-i*.055))));if(art.complete&&art.naturalWidth){ctx.save();ctx.globalAlpha=.16*(1-t)*i/3;ctx.drawImage(art,prev.x-size*.59,prev.y-size*.90,size*1.18,size*1.18);ctx.restore();}if(!reduced.matches)beam(prev,here,.38*(1-t),size*.15);}
 if(t>.84)sparks(tilePoint(landing),size*.65,(t-.84)/.16,10);
 });
 sisterCell=landing;
 const pushed=a=>retreatPose(a,h,1,state.width,state.height,'burst');
 const plan=buildVolley(remaining.map(pushed),h,opening);
 const targets=()=>plan.swords.map(s=>tilePoint(s.target));
 await fxFrame(TIMES.raise,t=>{const p=center(),size=c();formation(p,size,1,1-t*.45);blades(p,size,opening,out3(t)*.65,inOut(t),targets());});
 await Promise.race([entranceReady,wait(180)]);
 await dialogue([['沈清霜','誰准你們動我青雲宗的人？'],['玩家','……大師姐！？','confused'],['沈清霜','退後。剩下的，交給我。']],{entranceCG:true});
 // Each blade owns a single target. Two ordered normal waves, then the giant.
 if(plan.swords.length){
 const hitById=new Map(plan.hits.map(hit=>[hit.uid,hit]));
 say('萬劍歸一');
 await fxFrame(plan.duration,t=>{
   const ms=t*plan.duration,p=center(),size=c();
   formation(p,size,1,.55*(1-out3(t)*.5));
   for(const s of plan.swords){
     const q=tilePoint(volleyPosition(s,ms)),prev=tilePoint(volleyPosition(s,Math.max(0,ms-25))),target=tilePoint(s.target),from=tilePoint(s.from);
     const dir=Math.atan2(target.y-from.y,target.x-from.x);
     if(ms>s.launch&&ms<s.stop)beam(prev,q,.75,size*.13);
     sword(q.x,q.y,dir,size*.92,1);
   }
   for(const hit of plan.hits){const dt=ms-hit.hit;if(dt<0||dt>175)continue;
     const q=tilePoint(hit.point),f=dt/175,power=hit.boss?1.65:.85;
     ring(q,size*power*(.15+out4(f)),1-f,Math.max(1,size*.085*(1-f)));
     sparks(q,size*power,f,hit.boss?20:9);
     if(dt<75){const alpha=1-dt/75;for(const dir of [Math.PI*.25,-Math.PI*.25]){const a=polar(q,size*power,dir),b=polar(q,size*power,dir+Math.PI);beam(a,b,alpha,size*(hit.boss?.24:.13));}}
   }
   poseEnemies(a=>a.bot?killPose(pushed(a),hitById.get(a.uid),ms):a);
 });
 }
 // Cinematic defeats every beast without granting player kill credit.
 renderer.storyActorPose=null;
 state={...state,actors:state.actors.filter(a=>!a.bot),objective:{...state.objective,completed:true},status:'finished',winner:h.team,finishReason:'escape'};render();
 await fxFrame(TIMES.return,t=>{const p=center(),o=tilePoint(landing),size=c();formation(p,size,1,1-out3(t));
 for(let i=0;i<COUNT;i++){const start=plan.swords[i]?.end||bladeSlot(h,i,opening,.65),q=tilePoint(recallPosition(start,landing,i,t)),prev=tilePoint(recallPosition(start,landing,i,Math.max(0,t-.055)));
 if(t<.97){beam(prev,q,.44*(1-t),size*.08);sword(q.x,q.y,Math.atan2(q.y-prev.y,q.x-prev.x),size*.9,1-in3(t));}}
 if(t>.8){sword(o.x+size*.55,o.y-size*.4,-Math.PI/2,size*1.4,out3((t-.8)/.2));ring(o,size*out4((t-.8)/.2),1-t);}
 });
 await dialogue([['沈清霜','還能站起來嗎？'],['玩家','大師姐！妳再晚一點來，就見不到我了！','confused'],['沈清霜','還有力氣抱怨，看來傷得不重。'],['玩家','師姐妳好狠心……','confused'],['沈清霜','……'],['沈清霜','把手給我。'],['旁白','大師姐伸出手，將主角扶起。'],['沈清霜','不過，能在這麼多靈獸的圍攻下撐到現在……'],['沈清霜','做得不錯。'],['玩家','欸？師姐剛剛是在誇我嗎？','happy'],['沈清霜','沒有。'],['玩家','明明就有！','happy'],['沈清霜','再多說一句，就自己走回宗門。'],['玩家','……遵命！','happy']]);
 await dialogue([['旁白','兩人準備離開時，大師姐忽然停下腳步。'],['旁白','她察覺到主角身上殘留的黑色劍氣，神情逐漸凝重。'],['沈清霜','等等……你身上的劍氣是哪來的？'],['玩家','剛才我遇到了一個戴著面具的黑衣人……','neutral'],['沈清霜','……'],['玩家','師姐？','confused'],['沈清霜','先回宗門。這件事，路上慢慢說。']]);
 sisterCell=null;
 await fxFrame(450,(t,w,height)=>{ctx.save();ctx.globalAlpha=inOut(t);ctx.fillStyle='#080e0d';ctx.fillRect(0,0,w,height);ctx.restore();});
 }finally{renderer.storyActorPose=null;sisterCell=null;ctx.clearRect(0,0,overlay.width,overlay.height);renderer.draw();}
 phase='won';say('逃脫成功 · 已存活 4 / 4 回合。');
}
const catalog=globalThis.QAManuals.BOOKS.filter(b=>b.tierRealm==='煉氣').flatMap(b=>b.skills).filter(s=>s.range>0&&['line','slash','cross','area','dash-cleave','cone','pierce','sweep','sword-array'].includes(s.kind));
$('skill').add(new Option('普通攻擊','basic'));for(const s of catalog)$('skill').add(new Option(s.name,s.id));
$('skill').onchange=()=>{if(!live())return;const id=$('skill').value;state={...state,actors:state.actors.map(a=>a.uid===UID?{...a,manualSkills:id==='basic'?[]:[id],manualSkillLevels:id==='basic'?{}:{[id]:20}}:a)};setMode('attack');};
$('move').onclick=()=>setMode('move');$('attack').onclick=()=>setMode('attack');$('correct').onclick=()=>charge(true);$('wrong').onclick=()=>charge(false);$('end').onclick=end;$('reset').onclick=reset;$('reset-view').onclick=()=>renderer.resetView();
renderer=new TacticalRenderer(canvas,tile,refresh,undefined,undefined,'.');reset();
window.addEventListener('pagehide',()=>{gate?.stop();renderer.destroy();},{once:true});
