import {TacticalRenderer} from './tactical-renderer.js?v=20261205-stage3-hunt-v2';
import {STORY_CHARACTERS} from './story/story-scripts.js';
import {storyDialogueStyles,storyDialogueMarkup} from './story/story-dialogue.js?v=1';
import {createStoryTextGate} from './story/story-text-gate.js?v=1';
const R=globalThis.QATactical,UID='stage3-preview-player',TOTAL=4,MAX_ENEMIES=11;
const PACK=[2,0,3,4,7,12];
const $=id=>document.getElementById(id),canvas=$('battle'),overlay=$('story-fx'),ctx=overlay.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const sister='./'+STORY_CHARACTERS.shen.image;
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
 rounds=0;sisterCell=null;mode='move';phase='opening';locked=true;$('skill').value='basic';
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
async function opening(){try{await dialogue([['玩家','不是吧……還來！？'],['玩家','以我現在的實力，根本不可能打得過牠們……'],['玩家','只能先想辦法活下來了！']]);phase='playing';}
 finally{locked=false;render();}}
function dialogue(lines,{entranceCG=false}={}){return (async()=>{renderer.setPaused(true);try{for(let i=0;i<lines.length;i++){
 const [who,line]=lines[i],modal=$('story-modal'),isPlayer=who==='玩家',showCG=entranceCG&&i===0&&entranceArt.complete&&entranceArt.naturalWidth>0;modal.className='story-modal'+(showCG?' cg cg-cutaway cg-silent shen-entrance':isPlayer?' player':'');
 modal.querySelector('.story-dialogue')?.remove();modal.insertAdjacentHTML('beforeend',storyDialogueMarkup({speaker:who,text:'',index:i+1,total:lines.length,nextLabel:i+1===lines.length?'繼續':'下一句',hint:'請閱讀劇情…'}));
 $('portrait').src=showCG?entranceArt.src:isPlayer?'./assets/story/characters/player-'+hero().gender+'-determined.png':sister;$('portrait').alt=showCG?'沈清霜現身，震懾圍攻主角的靈獸':isPlayer?'修士':'沈清霜';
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
function fxFrame(duration,draw){return new Promise(resolve=>{const start=performance.now();function tick(now){
 const rect=overlay.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
 if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,rect.width,rect.height);
 const elapsed=now-start,t=reduced.matches?.55:Math.min(1,elapsed/duration);draw(t,rect.width,rect.height);drawSister();if(reduced.matches?elapsed<180:t<1)requestAnimationFrame(tick);else resolve();
 }requestAnimationFrame(tick);});}
function beam(a,b,alpha,width){ctx.save();ctx.globalAlpha=Math.max(0,alpha);ctx.lineCap='round';ctx.shadowBlur=16;ctx.shadowColor='#72f5ce';
 for(const [w,color] of [[width,'#36bfa4'],[width*.4,'#b8ffea'],[width*.12,'#ffffff']]){ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,w);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}ctx.restore();}
function sword(x,y,angle,length,alpha){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=alpha;ctx.shadowBlur=12;ctx.shadowColor='#8fffe1';ctx.fillStyle='#c4ffea';ctx.beginPath();ctx.moveTo(length*.55,0);ctx.lineTo(-length*.28,-length*.065);ctx.lineTo(-length*.42,0);ctx.lineTo(-length*.28,length*.065);ctx.closePath();ctx.fill();ctx.strokeStyle='#d8fff0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-length*.3,-length*.14);ctx.lineTo(-length*.3,length*.14);ctx.stroke();ctx.restore();}
async function rescue(){
 const h=hero(),remaining=enemies(),giant=remaining.find(a=>a.uid==='escape-giant'),normal=remaining.filter(a=>a!==giant);
 const threat=giant||remaining[0];
 if(threat){say('靈獸凝聚最後一擊……');await fxFrame(650,t=>{const a=tilePoint(threat),b=tilePoint(h),r=renderer.cell*(.25+t*.65);ctx.save();ctx.globalAlpha=.6;ctx.strokeStyle='#e98b82';ctx.lineWidth=3;ctx.beginPath();ctx.arc(a.x,a.y,r,0,Math.PI*2);ctx.stroke();ctx.setLineDash([7,6]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.restore();});}
 say('一道青色劍光劃破戰場！');
 // The player has already survived four real enemy turns. The last
 // cinematic strike is intercepted and cannot take additional HP.
 await fxFrame(700,(t,w,height)=>{const p=tilePoint(h),a={x:-w*.1,y:p.y+height*.18},b={x:p.x+(w*.95-p.x)*Math.min(1,t*2),y:p.y-height*.22};beam(a,b,Math.sin(Math.PI*t),renderer.cell*.7);});
 const nearby=[];for(let y=0;y<state.height;y++)for(let x=0;x<state.width;x++){const p={x,y};if(R.dist(p,h)>0&&R.canOccupy(state,{uid:'shen-rescue'},p))nearby.push(p);}
 nearby.sort((a,b)=>R.dist(a,h)-R.dist(b,h)||R.dist(a,threat||h)-R.dist(b,threat||h));sisterCell=nearby[0]||{x:h.x,y:h.y};
 await fxFrame(400,(t)=>{const p=tilePoint(sisterCell);ctx.save();ctx.globalAlpha=Math.sin(Math.PI*t);ctx.strokeStyle='#b0ffe9';ctx.lineWidth=3;ctx.beginPath();ctx.arc(p.x,p.y,renderer.cell*(.4+t),0,Math.PI*2);ctx.stroke();ctx.restore();});
 // Preload the approved CG; a slow or failed image must never stall rescue.
 await Promise.race([entranceReady,wait(1400)]);
 await dialogue([['沈清霜','誰准你們動我青雲宗的人？'],['玩家','……大師姐！？'],['沈清霜','退後。剩下的，交給我。']],{entranceCG:true});
 const origin=()=>tilePoint(sisterCell);
 say('青霄御劍訣・萬劍歸一');
 await fxFrame(1500,(t)=>{const p=origin(),r=renderer.cell*(.6+Math.min(1,t*3)*1.3),fade=Math.min(1,t*5)*(1-Math.max(0,t-.84)/.16);
 ctx.save();ctx.globalAlpha=fade;ctx.strokeStyle='#8ff5d0';ctx.lineWidth=2;for(const radius of [r,r*.8]){ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.stroke();}ctx.restore();
 for(let i=0;i<12;i++){const angle=i*Math.PI/6+t*.8,from={x:p.x+Math.cos(angle)*r,y:p.y+Math.sin(angle)*r},target=normal.length?tilePoint(normal[i%normal.length]):{x:p.x+Math.cos(angle)*r*2,y:p.y+Math.sin(angle)*r*2},f=Math.max(0,Math.min(1,(t-.46-i*.012)*3));const x=from.x+(target.x-from.x)*f,y=from.y+(target.y-from.y)*f;sword(x,y,Math.atan2(target.y-from.y,target.x-from.x),renderer.cell*1.1,Math.max(0,fade));}
 });
 state={...state,actors:state.actors.map(a=>normal.some(n=>n.uid===a.uid)?{...a,hp:0,intent:null}:a)};render();
 if(giant){await fxFrame(950,(t)=>{const a=origin(),b=tilePoint({x:giant.x+(giant.footprint?.width||1)/2-.5,y:giant.y+(giant.footprint?.height||1)/2-.5});beam(a,b,Math.sin(Math.PI*t),renderer.cell*1.2);});}
 state={...state,actors:state.actors.map(a=>a.bot?{...a,hp:0,intent:null}:a),objective:{...state.objective,completed:true},status:'finished',winner:h.team,finishReason:'escape'};
 sisterCell=null;ctx.clearRect(0,0,overlay.width,overlay.height);render();
 await dialogue([['沈清霜','還能站起來嗎？'],['玩家','大師姐！妳再晚一點來，就見不到我了！'],['沈清霜','還有力氣抱怨，看來傷得不重。'],['沈清霜','把手給我。'],['沈清霜','不過，能撐到現在……做得不錯。'],['玩家','欸？師姐剛剛是在誇我嗎？'],['沈清霜','再多說一句，就自己走回宗門。'],['沈清霜','等等……你身上的劍氣是哪來的？'],['玩家','剛才我遇到了一個戴著面具的黑衣人……'],['沈清霜','先回宗門。這件事，路上慢慢說。']]);
 phase='won';say('逃脫成功 · 已存活 4 / 4 回合。');
}
const catalog=globalThis.QAManuals.BOOKS.filter(b=>b.tierRealm==='煉氣').flatMap(b=>b.skills).filter(s=>s.range>0&&['line','slash','cross','area','dash-cleave','cone','pierce','sweep','sword-array'].includes(s.kind));
$('skill').add(new Option('普通攻擊','basic'));for(const s of catalog)$('skill').add(new Option(s.name,s.id));
$('skill').onchange=()=>{if(!live())return;const id=$('skill').value;state={...state,actors:state.actors.map(a=>a.uid===UID?{...a,manualSkills:id==='basic'?[]:[id],manualSkillLevels:id==='basic'?{}:{[id]:20}}:a)};setMode('attack');};
$('move').onclick=()=>setMode('move');$('attack').onclick=()=>setMode('attack');$('correct').onclick=()=>charge(true);$('wrong').onclick=()=>charge(false);$('end').onclick=end;$('reset').onclick=reset;$('reset-view').onclick=()=>renderer.resetView();
renderer=new TacticalRenderer(canvas,tile,refresh,undefined,undefined,'.');reset();
window.addEventListener('pagehide',()=>{gate?.stop();renderer.destroy();},{once:true});
