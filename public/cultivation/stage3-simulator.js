import {TacticalRenderer} from './tactical-renderer.js?v=20261206-stage5-near-death-v1';
import {STORY_CHARACTERS,playerPortraitPath} from './story/story-scripts.js';
import {storyDialogueStyles,storyDialogueMarkup} from './story/story-dialogue.js?v=1';
import {createStoryTextGate} from './story/story-text-gate.js?v=1';
import {COUNT,TIMES,clamp,in3,out3,out4,inOut,mix,polar,angle,fallProgress,edgeExit,retreatPose,bladeSlot,buildVolley,volleyPosition,killPose,recallPosition} from './stage3-rescue-motion.mjs?v=3';
export function createShenEncounter(native=null){
const R=globalThis.QATactical;
let disposed=false,frame=0;
const lifetime=new AbortController();
const formal=!!native||document.body.dataset.trialEncounter==='shen'||new URLSearchParams(location.search).has('encounter');
let UID='stage5-preview-player',encounter=native?.encounter||null;
const $=id=>native?native.elements[id]:document.getElementById(id),canvas=native?.renderer.canvas||$('battle'),overlay=$('story-fx'),ctx=overlay.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const sister='./'+STORY_CHARACTERS.shen.image;
const portraitCache=new Map();
function preloadStoryPortraits(gender){for(const expression of ['neutral','confused','happy','determined']){const src='./'+playerPortraitPath(gender,expression);if(portraitCache.has(src))continue;const img=new Image();img.decoding='async';img.src=src;portraitCache.set(src,img);}}
const art=new Image();art.decoding='async';art.src='./assets/story/characters/shen-battle.webp?v=1';
const style=document.createElement('style');style.textContent=storyDialogueStyles('#story-modal');document.head.append(style);
let state,renderer,phase='opening',mode='move',serial=0,locked=false,nextLine=null,gate=null;
const hero=()=>state.actors[0],enemies=()=>state.actors.filter(a=>a.bot&&R.alive(a));
const say=t=>{if(disposed)return;if(native)native.notice(t);else $('message').textContent=t;};
const wait=ms=>new Promise((resolve,reject)=>setTimeout(()=>disposed?reject(Error('劇情已關閉')):resolve(),ms));
const live=()=>phase==='playing'&&!locked&&!renderer?.isAnimating&&state.status==='active';
const tilePoint=p=>({x:renderer.ox+(p.x+.5)*renderer.cell,y:renderer.oy+(p.y+.5)*renderer.cell});
function refresh(){
 if(disposed||native||!state)return;const h=hero(),disabled=!live();
 $('round').textContent=phase==='won'?'逃脫成功':phase==='lost'?'逃脫失敗':phase==='rescue'?'劇情演出':state.objective?.type==='escape'?'絕境求生':'第 '+state.turn+' 回合';
 const escaping=state.objective?.type==='escape';
 $('progress').textContent=escaping?'盡力抵抗獸群':'擊破巖甲巨獸第一管生命';$('survival').hidden=true;
 $('objective-title').textContent=escaping?'絕境求生 · 獸群圍攻':'首領 · 巖甲巨獸';
 const boss=state.actors.find(a=>a.boss);$('boss-health').textContent=boss?'首領生命 '+boss.hp+' / '+boss.maxHp+' · '+(escaping?'第二管':'第一管'):'';
 $('actor-status').textContent='體力 '+h.stamina+' / '+R.LIMITS.stamina+' · 出手 '+h.attacks+' / '+R.attackLimit(h);
 $('hp').textContent='生命 '+h.hp+' / '+h.maxHp;
 for(const id of ['move','attack','correct','wrong','skill','end'])if($(id))$(id).disabled=disabled;
 if($('correct'))$('correct').disabled=$('wrong').disabled=disabled||h.questions>=R.LIMITS.questions;
 for(const id of ['reset','seed','gender','reset-view'])if($(id))$(id).disabled=locked||renderer.isAnimating||phase==='rescue'||phase==='opening';
 $('move')?.setAttribute('aria-pressed',String(mode==='move'));$('attack')?.setAttribute('aria-pressed',String(mode==='attack'));
}
function render(){if(disposed)return;if(native){native.render(state);return;}renderer.update(state,UID,mode==='attack'?($('skill').value==='basic'?'attack':'manual:'+$('skill').value):'move',null);refresh();}
function setMode(m){if(!live())return;mode=m;render();}
function reset(){
 if(locked||renderer?.isAnimating||phase==='rescue'||encounter)return;
 gate?.stop();nextLine=null;$('story-modal').hidden=true;ctx.clearRect(0,0,overlay.width,overlay.height);
 sisterCell=null;renderer.storyActorPose=null;mode='move';phase='playing';locked=false;$('skill').value='basic';
 const seed=$('seed').value.trim()||'stage-5-preview';
 state=R.create({id:'stage5-preview-'+(++serial),mode:'pve',players:[{uid:UID,name:'修士',gender:$('gender').value,atk:200,maxHp:1000}],trial:{stage:5,seed,layoutVersion:4,stage5Rescue:true}});
 preloadStoryPortraits(hero().gender);$('stage-title').textContent=state.trial.title+' · 絕境逢生';
 render();renderer.resetView();say('先擊破巖甲巨獸的第一管生命。');
}
async function opening(){preloadStoryPortraits(hero().gender);await dialogue([['玩家','牠怎麼又站起來了！？','confused'],['玩家','不好！牠還有更多幫手！','confused']]);}
function dialogue(lines){return (async()=>{renderer.setPaused(true);try{for(let i=0;i<lines.length;i++){
 const [who,line,expression='neutral']=lines[i],modal=$('story-modal'),isPlayer=who==='玩家',isNarrator=who==='旁白';
 if(disposed)throw Error('劇情已關閉');
 modal.className='story-modal'+(native?' tc-shen-dialogue':'')+(isPlayer?' player':'');
 modal.querySelector('.story-dialogue')?.remove();modal.insertAdjacentHTML('beforeend',storyDialogueMarkup({speaker:who,text:'',index:i+1,total:lines.length,nextLabel:i+1===lines.length?'繼續':'下一句',hint:'請閱讀劇情…'}));
 $('portrait').style.visibility=isNarrator?'hidden':'';
 $('portrait').src=isPlayer?'./'+playerPortraitPath(hero().gender,expression):sister;$('portrait').alt=isPlayer?'修士':'沈清霜';
 const text=modal.querySelector('.story-text'),next=modal.querySelector('.story-next'),hint=modal.querySelector('.story-actions-left span:last-child');
 text.setAttribute('aria-label',line);next.disabled=true;modal.hidden=false;
 
 await new Promise((resolve,reject)=>{const cancel=()=>reject(Error('劇情已關閉'));lifetime.signal.addEventListener('abort',cancel,{once:true});gate=createStoryTextGate({write:t=>{text.textContent=t;},reduced:reduced.matches,onStatus:p=>{next.disabled=p!=='ready';hint.textContent=p==='ready'?'點擊任意處 / Enter / Space':'請閱讀劇情…';if(p==='ready')next.focus({preventScroll:true});}});
 nextLine=()=>{if(gate.consume()){nextLine=null;lifetime.signal.removeEventListener('abort',cancel);resolve();}};next.onclick=()=>nextLine?.();gate.play(line);});
 }}finally{$('story-modal').hidden=true;nextLine=null;if(!disposed)renderer.setPaused(false);}})();}
$('story-modal').onclick=e=>{if(!e.target.closest('button'))nextLine?.();};
document.addEventListener('keydown',e=>{if(nextLine&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)nextLine();}},{capture:true,signal:lifetime.signal});
function charge(correct){if(!live())return;try{state=R.answer(state,UID,correct);say('');render();}catch(e){say(e.message);}}
function tile(p){if(!live())return;try{const id=$('skill').value,cmd=mode==='move'?{type:'move',...p}:id==='basic'?{type:'attack',...p}:{type:'manual',skillId:id,...p};
 const previous=state.turn,wasEscape=state.objective.type==='escape';state=R.apply(state,UID,cmd);say('');render();if(state.turn>previous||state.status==='finished'||!wasEscape&&state.objective.type==='escape')void finishTurn(previous,wasEscape);
 }catch(e){say(e.message);}}
async function settle(){while(renderer.isAnimating)await wait(45);}
async function finishTurn(previous,wasEscape){
 locked=true;refresh();try{
  await settle();
  
  if(hero().hp<=0||state.status==='finished'&&state.winner==='monster'){phase='lost';say('挑戰失敗。重置戰場即可重新挑戰。');return;}
  if(state.objective?.type!=='escape')return;
  if(!wasEscape){await opening();say('巖甲巨獸召來獸群！盡力抵抗！');}
  if(state.status==='finished'&&state.winner==='player'&&state.objective.completed){phase='rescue';render();await rescue();return;}
  mode='move';if(wasEscape)say('獸群持續圍攻！');
 }catch(e){phase='error';say('演出中斷：'+e.message+'。請重置戰場。');console.error(e);}
 finally{locked=false;render();}
}
async function end(){if(!live())return;const previous=state.turn,wasEscape=state.objective.type==='escape';try{state=R.apply(state,UID,{type:'end'});render();await finishTurn(previous,wasEscape);}catch(e){say(e.message);}}
let sisterCell=null;
function drawSister(){if(!sisterCell)return;const p=tilePoint(sisterCell),c=renderer.cell;ctx.save();ctx.beginPath();ctx.ellipse(p.x,p.y+c*.18,c*.28,c*.12,0,0,Math.PI*2);ctx.fillStyle='#0005';ctx.fill();ctx.beginPath();ctx.ellipse(p.x,p.y+c*.15,c*.34,c*.2,0,0,Math.PI*2);ctx.strokeStyle='#a2d8c4';ctx.lineWidth=1.5;ctx.stroke();if(art.complete&&art.naturalWidth){const size=c*1.18;ctx.drawImage(art,p.x-size/2,p.y-size*.76,size,size);}else{ctx.fillStyle='#a9f5df';ctx.beginPath();ctx.arc(p.x,p.y,c*.24,0,Math.PI*2);ctx.fill();}ctx.restore();}
function fxFrame(duration,draw){return new Promise((resolve,reject)=>{const start=performance.now(),cancel=()=>reject(Error('劇情已關閉'));lifetime.signal.addEventListener('abort',cancel,{once:true});function tick(now){
 if(disposed){reject(Error('劇情已關閉'));return;}
 if(native){const r=canvas.getBoundingClientRect(),host=overlay.parentElement.getBoundingClientRect();Object.assign(overlay.style,{left:(r.left-host.left)+'px',top:(r.top-host.top)+'px',width:r.width+'px',height:r.height+'px'});}
 const rect=overlay.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
 if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
 const elapsed=now-start,t=clamp(elapsed/(reduced.matches?120:duration));try{draw(reduced.matches?1:t,rect.width,rect.height);drawSister();}catch(error){lifetime.signal.removeEventListener('abort',cancel);reject(error);return;}if(t<1)frame=requestAnimationFrame(tick);else{lifetime.signal.removeEventListener('abort',cancel);resolve();}
 }frame=requestAnimationFrame(tick);});}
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
 const h=hero(),remaining=enemies(),threat=remaining.find(a=>a.boss)||remaining[0];
 const center=()=>tilePoint(h),c=()=>renderer.cell;
 // The player is critically wounded. This last strike is narrative only.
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
 await dialogue([['玩家','……大師姐！？','confused'],['沈清霜','退後。剩下的，交給我。']]);
 // Each blade owns a single target. One synchronized volley, including the giant.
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
 await dialogue([['沈清霜','還能站起來嗎？'],['玩家','大師姐！妳再晚一點來，就見不到我了！','confused'],['沈清霜','還有力氣抱怨，看來傷得不重。'],['玩家','大師姐…你怎麼這樣…','confused'],['沈清霜','……'],['沈清霜','把手給我。'],['旁白','大師姐伸出手，將主角扶起。'],['沈清霜','不過，能在這麼多靈獸的圍攻下撐到現在……'],['沈清霜','做得不錯。'],['玩家','欸？師姐剛剛是在誇我嗎？','happy'],['沈清霜','再多說一句，就自己走回宗門。'],['玩家','……遵命！','happy']]);
 await dialogue([['旁白','兩人準備離開時，大師姐忽然停下腳步。'],['旁白','她察覺到主角身上殘留的黑色劍氣，神情逐漸凝重。'],['沈清霜','等等……你身上的劍氣是哪來的？'],['玩家','剛才我遇到了一個戴著面具的黑衣人……','neutral'],['沈清霜','……'],['玩家','師姐？','confused'],['沈清霜','先回宗門。這件事，路上慢慢說。']]);
 sisterCell=null;
 await fxFrame(450,(t,w,height)=>{ctx.save();ctx.globalAlpha=inOut(t);ctx.fillStyle='#080e0d';ctx.fillRect(0,0,w,height);ctx.restore();});
 }finally{renderer.storyActorPose=null;sisterCell=null;ctx.clearRect(0,0,overlay.width,overlay.height);if(!disposed)renderer.draw();}
 phase='won';say('此關已破 · 絕境逢生');if(encounter)encounter.complete();
}
if(native){
 renderer=native.renderer;
 state=structuredClone(encounter.scene);UID=hero().uid;state.events=[];phase=encounter.kind==='opening'?'opening':'rescue';locked=true;
 preloadStoryPortraits(hero().gender);
}else{
const catalog=globalThis.QAManuals.BOOKS.filter(b=>b.tierRealm==='煉氣').flatMap(b=>b.skills).filter(s=>s.range>0&&['line','slash','cross','area','dash-cleave','cone','pierce','sweep','sword-array'].includes(s.kind));
if(!formal){
$('skill').add(new Option('普通攻擊','basic'));for(const s of catalog)$('skill').add(new Option(s.name,s.id));
$('skill').onchange=()=>{if(!live())return;const id=$('skill').value;state={...state,actors:state.actors.map(a=>a.uid===UID?{...a,manualSkills:id==='basic'?[]:[id],manualSkillLevels:id==='basic'?{}:{[id]:20}}:a)};setMode('attack');};
$('move').onclick=()=>setMode('move');$('attack').onclick=()=>setMode('attack');$('correct').onclick=()=>charge(true);$('wrong').onclick=()=>charge(false);$('end').onclick=end;$('reset').onclick=reset;$('reset-view').onclick=()=>renderer.resetView();
}
renderer=new TacticalRenderer(canvas,tile,refresh,undefined,undefined,'.');
if(formal&&window.parent!==window){
 try{encounter=window.parent.QAShenEncounterBridge?.attach(window)||null;}catch(_){}
}
if(encounter){
 document.body.classList.add('formal-encounter','shen-formal-encounter');
 $('round').after($('message'));
 state=structuredClone(encounter.scene);UID=hero().uid;state.events=[];phase=encounter.kind==='opening'?'opening':'rescue';locked=true;
 $('stage-title').textContent=state.trial.title+' · 絕境逢生';preloadStoryPortraits(hero().gender);render();renderer.resetView();
 void (encounter.kind==='opening'?opening().then(()=>encounter.complete()):rescue()).catch(error=>{console.error(error);encounter.fail();});
}else if(formal){const controls=document.querySelector('.controls');if(controls)controls.hidden=true;say('正式劇情未取得戰場資料。');}else reset();
}
 const destroy=()=>{if(disposed)return;disposed=true;lifetime.abort();gate?.stop();nextLine=null;style.remove();cancelAnimationFrame(frame);renderer.storyActorPose=null;ctx.clearRect(0,0,overlay.width,overlay.height);if(!native)renderer.destroy();};
 if(!native)window.addEventListener('pagehide',destroy,{once:true});
 return {async start(){if(!native||disposed)return;try{if(encounter.kind==='opening'){await opening();if(!disposed)encounter.complete();}else{await rescue();}}catch(error){if(!disposed){console.error(error);encounter.fail(error);}}},destroy};
}
// Simulator remains available for developer testing only; importing the runtime does not mount it.
if(document.getElementById('battle')&&document.getElementById('story-fx')&&!document.getElementById('tactical-combat'))createShenEncounter();
