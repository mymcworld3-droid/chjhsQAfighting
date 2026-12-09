import './manual-rules.js?v=20261129-skill-balance-v2';
import {TacticalRenderer} from './tactical-renderer.js?v=20261202-sparring-feel-v1';
import './moyuan-story-rules.js?v=10';
import {drawMoyuanEntrance,entranceTiming} from './moyuan-entrance-fx.js?v=4';
import {composeFemaleWallCG,FEMALE_WALL_ASSETS} from './moyuan-wall-scene.js?v=1';
import {storyDialogueStyles,storyDialogueMarkup,storySpeechMarkup} from './story/story-dialogue.js?v=1';
import {createStoryTextGate} from './story/story-text-gate.js?v=1';
export function createMoyuanEncounter(native=null){
let disposed=false;
const events=new AbortController();
const storyStyle=document.createElement('style');storyStyle.textContent=storyDialogueStyles('#story-modal')+storyDialogueStyles('#speech');document.head.append(storyStyle);
const R=globalThis.QATactical,M=globalThis.QAMoyuanStory,T=M.TIMES,L=M.LINES;
const formal=!!native||document.body.dataset.trialEncounter==='moyuan'||new URLSearchParams(location.search).get('encounter')==='1';
const bridge=native?.bridge||(formal&&window.parent!==window?window.parent.QAMoyuanEncounterBridge?.attach(window):null);
let UID='stage2-preview-player',formalSaving=false,formalError=false,serverRound=2;
const $=id=>native?(native.elements[id]||native.elements['story-modal'].querySelector('#'+id)):document.getElementById(id),canvas=native?.canvas||$('battle'),overlay=$('story-fx'),ctx=overlay.getContext('2d');
const portrait='./assets/story/characters/moyuan.webp',sprite='./assets/world-map/players/moyuan.webp',cg='./assets/story/characters/moyuan-wall.webp',cgFemale='./assets/story/characters/moyuan-wall-female.webp',cgJade='./assets/story/characters/moyuan-jade-closeup.webp',cgRecognition='./assets/story/characters/moyuan-recognition-closeup.webp';
const images={};function load(src){if(images[src])return images[src];const im=new Image();im.decoding='async';im.src=src;images[src]=im;return im;}
load(portrait);load(sprite);load(cg);load(cgFemale);load('./assets/story/characters/player-male-determined.png');load(FEMALE_WALL_ASSETS.female);load(cgJade);load(cgRecognition);
const ready=im=>im?.complete&&im.naturalWidth>0;
const CLOSEUP_HOLD=Object.freeze({jade:1000,recognition:650}),CLOSEUP_FADE=850;
async function prepareCloseup(src){const im=images[src];if(!ready(im))try{await im.decode();}catch(_){}return ready(im);}
let femaleWallCG;
async function wallCGFor(gender){
 const art=gender==='female'?cgFemale:cg,im=images[art];
 if(!ready(im))try{await im.decode();}catch(_){}
 if(ready(im))return art;
 if(gender!=='female')return null;
 if(femaleWallCG)return femaleWallCG;
 const girl=images[FEMALE_WALL_ASSETS.female],enemy=images[portrait];
 try{await Promise.all([girl,enemy].map(im=>ready(im)?Promise.resolve():im.decode()));if(ready(girl)&&ready(enemy))femaleWallCG=composeFemaleWallCG(document.createElement('canvas'),girl,enemy);}catch(e){console.warn('Female wall CG unavailable',e);}
 return femaleWallCG||null;
}
let state,story,busy=false,mode='move',facing=null,renderer,fx=[],frame=0,fxTimer=0,speechTimer=0,dialogueResolve=null,dialogueGate=null,speechGate=null,serial=0;
const hero=()=>state.actors.find(a=>a.uid===UID),boss=()=>state.actors.find(a=>a.uid===M.ID);
const live=()=>!disposed&&!busy&&!formalError&&!!story&&!story.complete&&state?.status==='active'&&!renderer?.isAnimating;
const say=text=>{if(disposed)return;if(native)native.notice(text||'');else $('message').textContent=text||'';};
const wait=ms=>new Promise((resolve,reject)=>setTimeout(()=>disposed?reject(Error('劇情已關閉')):resolve(),ms));
const reduce=matchMedia('(prefers-reduced-motion:reduce)');
const anim=(ms,step)=>new Promise((resolve,reject)=>{if(disposed)return reject(Error('劇情已關閉'));if(reduce.matches){step(1);resolve();return;}const start=performance.now();function tick(t){if(disposed)return reject(Error('劇情已關閉'));const p=Math.min(1,(t-start)/ms);step(p);if(p<1)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});
const playerArt=()=> './assets/story/characters/player-'+hero().gender+'-determined.png';
class StoryRenderer extends TacticalRenderer{
 sprite(id,sx,sy,sw,sh,x,y,w,h){
   if(id==='monsters'&&this.state?.actors?.some(a=>a.uid===M.ID)){
     const im=images[sprite];if(ready(im)){this.ctx.drawImage(im,x,y,w,h);return true;}
     return false;
   }
   return super.sprite(id,sx,sy,sw,sh,x,y,w,h);
 }
}
function render({visualOnly=false}={}){
 if(disposed)return;
 if(!visualOnly)state.revision++;
 if(native){native.render(state);refresh();return;}
 renderer.update(state,UID,mode==='attack'?($('skill').value==='basic'?'attack':'manual:'+$('skill').value):'move',null);
 refresh();
}
function refresh(){
 if(disposed)return;
 if(native){native.refresh({phase:story?.phase,round:story?.round,ready:live(),retry:!busy&&(formalSaving||formalError||story?.phase==='defeated'),saving:formalSaving});return;}
 if(!state)return;const p=hero(),disabled=!live();
 $('round').textContent=formal&&['normal','entrance'].includes(story.phase)?'墨淵突襲 · 劇情開始':formal&&story.phase==='defeated'?'挑戰失敗':'第 '+(story.phase==='normal'?state.turn:story.round)+' 回合';
 $('actor-status').textContent='體力 '+p.stamina+' / '+R.LIMITS.stamina+' · 出手 '+p.attacks+' / '+R.attackLimit(p);
 $('hp').textContent='生命 '+p.hp+' / '+p.maxHp;
 for(const id of ['move','attack','correct','wrong','skill','end','reset','reset-view','seed','gender'])if($(id))$(id).disabled=disabled;
 if(story.complete){$('reset').disabled=false;if($('seed'))$('seed').disabled=false;if($('gender'))$('gender').disabled=false;}
 $('correct').disabled=disabled||p.questions>=R.LIMITS.questions;if($('wrong'))$('wrong').disabled=$('correct').disabled;
 if(formal){if($('wrong'))$('wrong').hidden=true;$('correct').textContent='答題充能';$('reset').hidden=story.phase!=='defeated'&&!formalSaving&&!formalError;$('reset').disabled=busy;$('reset').textContent=formalSaving?'重試儲存':'重新挑戰';}
 $('move').setAttribute('aria-pressed',String(mode==='move'));$('attack').setAttribute('aria-pressed',String(mode==='attack'));
}
function setMode(m){mode=m;render();}
function newRound(){const p=hero();Object.assign(p,{turns:story.round,questions:0,attacks:0,actions:0,guard:0,slow:0,stamina:p.stamina,counter:0});state.turn=story.round;state.turnUid=UID;state.status='active';state.winner=null;state.finishReason='';mode='move';native?.resetAction();render();}
function reset(){
 if(formal){void startFormal();return;}
 if(busy||dialogueResolve)return;
 clearTimeout(speechTimer);speechGate?.stop();$('speech').hidden=true;fx=[];facing=null;story=M.create();
 state=R.create({id:'stage2-preview-'+(++serial),mode:'pve',players:[{uid:UID,name:'修士',gender:$('gender').value,atk:200,maxHp:1000}],trial:{stage:4,seed:$('seed').value.trim()||'stage-4-preview',layoutVersion:4}});
  state.moyuanFirstRound=true;
 $('stage-title').textContent=state.trial.title;state.turnUid=UID;mode='move';$('skill').value='basic';say('');render();renderer.resetView();
}
function speech(line){
 if(disposed)return;
 clearTimeout(speechTimer);speechGate?.stop();
 const bubble=$('speech');bubble.innerHTML=storySpeechMarkup('？？','');bubble.hidden=false;
 const text=bubble.querySelector('.story-text');text.setAttribute('aria-label',line);text.setAttribute('aria-live','off');
 speechGate=createStoryTextGate({write:value=>{text.textContent=value;},characterMs:48,holdMs:1200,shortHoldMs:1200,reduced:reduce.matches,
   onStatus:phase=>{if(phase==='ready')bubble.hidden=true;}});
 speechGate.play(line);
}
function dialogue(who,line,art=who==='玩家'?playerArt():portrait,isCG=false,{index=1,total=1}={}){
 return new Promise((resolve,reject)=>{
   if(disposed)return reject(Error('劇情已關閉'));
   // Never leave a stale combat notice or a floating speech bubble behind the dialogue.
   say('');clearTimeout(speechTimer);speechGate?.stop();$('speech').hidden=true;
   const onAbort=()=>reject(Error('劇情已關閉'));events.signal.addEventListener('abort',onAbort,{once:true});
   const modal=$('story-modal');modal.className='story-modal'+(native?' tc-moyuan-dialogue':'')+(who==='玩家'?' player':'')+(isCG?' cg':'');
   modal.querySelector('.story-dialogue')?.remove();
   modal.insertAdjacentHTML('beforeend',storyDialogueMarkup({speaker:who,text:'',index,total,nextLabel:index<total?'下一句':'繼續',hint:'請閱讀劇情…'}));
   modal.querySelector('.story-speaker').id='speaker';modal.querySelector('.story-text').id='line';
   const next=modal.querySelector('.story-next');next.id='continue';
   $('portrait').src=art;$('portrait').alt=isCG?'劇情插圖':who==='玩家'?'修士':'？？';
   const text=$('line'),hint=modal.querySelector('.story-actions-left span:last-child');
   const section=modal.querySelector('.story-dialogue');section.setAttribute('aria-live','off');
   next.disabled=true;dialogueGate?.stop();
   dialogueGate=createStoryTextGate({write:value=>{text.textContent=value;},reduced:reduce.matches,onStatus:phase=>{
     next.disabled=phase!=='ready';
     modal.classList.toggle('story-reading',phase!=='ready'&&phase!=='closed');
     hint.textContent=phase==='ready'?'點擊任意處 / Enter / Space':phase==='reading'?'請稍候…':'請閱讀劇情…';
     if(phase==='ready')next.focus({preventScroll:true});
   }});
   modal.hidden=false;renderer.setPaused(true);
   dialogueResolve=()=>{if(!dialogueGate?.consume())return;dialogueResolve=null;dialogueGate=null;modal.hidden=true;renderer.setPaused(false);events.signal.removeEventListener('abort',onAbort);resolve();};
   next.onclick=()=>dialogueResolve?.();
   if(line)revealDialogueLine(line);else dialogueGate.waitForLine();
 });
}
function revealDialogueLine(line){
 $('line').setAttribute('aria-label',line);
 dialogueGate?.play(line);
}
$('story-modal').onclick=event=>{if(!event.target.closest?.('button,a,input,textarea,select,[data-story-no-advance]'))dialogueResolve?.();};
document.addEventListener('keydown',event=>{
 if(!dialogueResolve||!['Enter',' '].includes(event.key))return;
 // Intercept even on the focused next button, preventing native auto-repeat.
 event.preventDefault();event.stopImmediatePropagation();
 if(!event.repeat&&!event.isComposing)dialogueResolve?.();
},{capture:true,signal:events.signal});
document.addEventListener('keyup',event=>{if(dialogueResolve&&['Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}},{capture:true,signal:events.signal});
function preserveActive(){if(!story.complete){state.status='active';state.winner=null;state.finishReason='';if(state.objective)state.objective.completed=false;}}
function advance(signal){story=M.transition(story,signal);}
function tilePoint(p){return {x:renderer.ox+(p.x+.5)*renderer.cell,y:renderer.oy+(p.y+.5)*renderer.cell};}
function addFx(kind,data,duration){fx.push({kind,data,duration,start:performance.now()});if(fxTimer){clearTimeout(fxTimer);fxTimer=0;cancelAnimationFrame(frame);frame=requestAnimationFrame(drawFX);}}
function shake(kind='shake'){if(reduce.matches)return;const wrap=canvas.parentElement;wrap.classList.remove('shake','rift-cut-shake','rift-settle-shake','wall-hit-shake');void wrap.offsetWidth;wrap.classList.add(kind);}
function smoke(p,r,alpha){const g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,Math.max(1,r));g.addColorStop(0,'rgba(17,13,23,'+alpha+')');g.addColorStop(.48,'rgba(69,63,74,'+(alpha*.7)+')');g.addColorStop(1,'rgba(92,87,99,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();}
let shadowSprite;
function blackSilhouette(){const im=images[sprite];if(!ready(im))return null;if(!shadowSprite){shadowSprite=document.createElement('canvas');shadowSprite.width=im.naturalWidth;shadowSprite.height=im.naturalHeight;const g=shadowSprite.getContext('2d');g.drawImage(im,0,0);g.globalCompositeOperation='source-in';g.fillStyle='#050407';g.fillRect(0,0,shadowSprite.width,shadowSprite.height);}return shadowSprite;}
function shadowMist(x,y,r,a){const g=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,r));g.addColorStop(0,'rgba(3,2,5,'+a+')');g.addColorStop(.48,'rgba(15,12,20,'+a*.85+')');g.addColorStop(1,'rgba(22,18,29,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
function blade(x,y,angle,length,opacity){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=opacity;const w=length*.075;ctx.fillStyle='#17131d';ctx.strokeStyle='#a69baa';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-length*.48,-w);ctx.lineTo(length*.34,-w*.55);ctx.lineTo(length*.53,0);ctx.lineTo(length*.34,w*.55);ctx.lineTo(-length*.48,w);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#6c2d3a';ctx.fillRect(-length*.43,-.8,length*.77,1.6);ctx.fillStyle='#25212b';ctx.fillRect(-length*.55,-w*2,length*.06,w*4);ctx.fillRect(-length*.75,-w*.55,length*.21,w*1.1);ctx.restore();}
function drawFX(now){
 if(disposed)return;
 fxTimer=0;const r=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
 if(native){const parent=overlay.offsetParent?.getBoundingClientRect();if(parent){overlay.style.left=(r.left-parent.left)+'px';overlay.style.top=(r.top-parent.top)+'px';overlay.style.width=r.width+'px';overlay.style.height=r.height+'px';}}
 if(overlay.width!==Math.round(r.width*dpr)||overlay.height!==Math.round(r.height*dpr)){overlay.width=Math.round(r.width*dpr);overlay.height=Math.round(r.height*dpr);}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,r.width,r.height);
 if(!renderer?.cell||!state){frame=requestAnimationFrame(drawFX);return;}
 const c=renderer.cell;
 if(story.warning){ctx.save();ctx.fillStyle='rgba(174,38,47,.27)';ctx.strokeStyle='rgba(247,113,113,.62)';ctx.lineWidth=1;for(const p of M.warningCells(state,story.warning)){const q=tilePoint(p);ctx.fillRect(q.x-c/2,q.y-c/2,c,c);ctx.strokeRect(q.x-c/2+.5,q.y-c/2+.5,c-1,c-1);}ctx.restore();}
 fx=fx.filter(f=>now-f.start<f.duration);
 for(const f of fx){const age=now-f.start,p=Math.min(1,age/f.duration),d=f.data,opacity=1-p;ctx.save();
   if(f.kind==='entrance'){
     drawMoyuanEntrance(ctx,{at:tilePoint(d.at),cell:c,age,times:T,sprite:images[sprite],actorPlaced:d.actorPlaced,reduced:reduce.matches,viewport:{width:r.width,height:r.height}});
   }else if(f.kind==='shadow-dodge'){
     const a=tilePoint(d.from),b=tilePoint(d.to),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),nx=len?-dy/len:0,ny=len?dx/len:0;
     const flash=Math.max(0,1-age/125),travel=1,sil=blackSilhouette();
     // The body is already at the destination: only an ink silhouette remains at the origin.
     if(sil){ctx.save();ctx.globalAlpha=opacity*.88;ctx.drawImage(sil,a.x-c*.59,a.y-c*.826,c*1.18,c*1.18);ctx.restore();}
     if(len>0){
       for(let i=0;i<15;i++){const u=i/14*travel,side=Math.sin(i*2.399+age*.008)*c*.12;shadowMist(a.x+dx*u+nx*side,a.y+dy*u+ny*side,c*(.12+.16*(1-u)),opacity*(.36+.32*flash));}
       for(let k=-1;k<=1;k++){const off=k*c*.11;ctx.strokeStyle='rgba(5,3,8,'+opacity*(k===0?.92:.52)+')';ctx.lineWidth=Math.max(1,c*(k===0?.075:.023));ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x+nx*off,a.y+ny*off);ctx.lineTo(a.x+dx*travel+nx*off,a.y+dy*travel+ny*off);ctx.stroke();}
     }
     for(const q of [a,b])for(let i=0;i<7;i++){const angle=i*2.399+age*.004,spread=c*(.10+p*.38);shadowMist(q.x+Math.cos(angle)*spread,q.y+Math.sin(angle)*spread*.72,c*(.20+.18*p),opacity*.68);}
   }else if(f.kind==='panic-escape'){
     // Ground dust and short motion streaks follow the actual staggered escape routes.
     for(const plan of d.plans){
       const pose=M.panicEscapePose(plan,age),q=tilePoint(pose);
       if(pose.reacting&&age<plan.start){
         const pulse=Math.sin(Math.PI*age/plan.start);
         ctx.strokeStyle='rgba(222,209,177,'+(.7*pulse)+')';ctx.lineWidth=Math.max(1,c*.025);
         for(const sign of [-1,1]){ctx.beginPath();ctx.moveTo(q.x+sign*c*.34,q.y-c*.41);ctx.lineTo(q.x+sign*c*.51,q.y-c*.62);ctx.moveTo(q.x+sign*c*.43,q.y-c*.26);ctx.lineTo(q.x+sign*c*.62,q.y-c*.32);ctx.stroke();}
         continue;
       }
       for(let k=1;k<=5;k++){
         const past=age-k*62;if(past<plan.start||past>plan.start+plan.run)continue;
         const old=M.panicEscapePose(plan,past),puff=tilePoint(old),fade=(1-k/6)*Math.min(1,(past-plan.start)/70);
         if(old.opacity<=0)continue;
         const sideways=Math.sin(k*2.399+plan.phase)*c*.12;
         const px=puff.x-old.dx*c*.23-old.dy*sideways,py=puff.y+c*.22-old.dy*c*.23+old.dx*sideways;
         const rad=c*(.12+.055*k),g=ctx.createRadialGradient(px,py,0,px,py,rad);
         g.addColorStop(0,'rgba(166,151,124,'+(fade*.39)+')');g.addColorStop(1,'rgba(139,126,104,0)');
         ctx.fillStyle=g;ctx.beginPath();ctx.arc(px,py,rad,0,Math.PI*2);ctx.fill();
       }
       if(!plan.trapped&&pose.opacity>0&&pose.progress>.08){
         ctx.strokeStyle='rgba(222,213,187,'+(pose.opacity*.55)+')';ctx.lineWidth=Math.max(1,c*.025);ctx.lineCap='round';
         for(let k=-1;k<=1;k++){const off=k*c*.13,px=q.x-pose.dx*c*.35-pose.dy*off,py=q.y-pose.dy*c*.35+pose.dx*off-c*.04;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px-pose.dx*c*.46,py-pose.dy*c*.46);ctx.stroke();}
       }
     }
   }else if(f.kind==='smoke'){
     const at=tilePoint(d.at),y=at.y;
     for(let i=0;i<10;i++){const a=i*2.399+age*.002;smoke({x:at.x+Math.cos(a)*c*.35*(.3+p),y:y+Math.sin(a)*c*.25},c*(.24+.42*p),opacity*.65);}
   }else if(f.kind==='afterimage'){const q=tilePoint(d.at),im=images[sprite];if(ready(im)){ctx.globalAlpha=.55*opacity;ctx.drawImage(im,q.x-c*.59,q.y-c*.82,c*1.18,c*1.18);}smoke(q,c*.72,opacity*.65);}
   else if(f.kind==='trail'){const a=tilePoint(d.from),b=tilePoint(d.to),v=Math.min(1,age/T.dash);for(let i=0;i<28;i++){const k=i/27*v,q={x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k};smoke(q,c*(.12+.4*i/27),opacity*(.13+.46*i/27));}ctx.strokeStyle='rgba(22,16,27,'+(opacity*.65)+')';ctx.lineWidth=c*.09;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v);ctx.stroke();}
   else if(f.kind==='slash'){const q=tilePoint(d.at),a=d.dir*Math.PI/4;ctx.translate(q.x,q.y);ctx.rotate(a);const l=c*2.6;ctx.globalAlpha=opacity;ctx.fillStyle='#100c16';ctx.strokeStyle='#786879';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-l/2,-c*.08);ctx.quadraticCurveTo(0,-c*.36,l/2,0);ctx.quadraticCurveTo(0,c*.22,-l/2,-c*.08);ctx.fill();ctx.stroke();}
   else if(f.kind==='swords'){
     for(const ray of d.rays){
       const at=M.swordFlightPose(ray,age);if(!at)continue;
       const q=tilePoint(at),dx=ray.direction.x,dy=ray.direction.y,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
       // Same heading and velocity on both sides of the center; the wake follows
       // the blade until both have passed beyond the visible battlefield.
       for(let j=1;j<7;j++)smoke({x:q.x+ux*c*j*.19,y:q.y+uy*c*j*.19},c*.16,(1-j/7)*.6);
       blade(q.x,q.y,Math.atan2(-dy,-dx),c*1.1,1);
     }
   }
   else if(f.kind==='knockback-flight'){
     const a=tilePoint(d.from),b=tilePoint(d.to),v=M.knockbackProgress(Math.min(1,age/d.ms)),tail=Math.max(0,v-.32);
     const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len>0){
       const nx=-dy/len,ny=dx/len;
       for(let i=0;i<13;i++){const u=tail+(v-tail)*i/12;smoke({x:a.x+dx*u,y:a.y+dy*u},c*(.16+.16*i/12),opacity*(.12+.34*i/12));}
       for(let i=-2;i<=2;i++){const off=i*c*.085,begin=Math.max(0,tail-.06*Math.abs(i)),end=Math.max(begin,v-.035*Math.abs(i));ctx.strokeStyle='rgba(192,180,196,'+(opacity*(i===0?.80:.38))+')';ctx.lineWidth=Math.max(1,c*(i===0?.045:.018));ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x+dx*begin+nx*off,a.y+dy*begin+ny*off);ctx.lineTo(a.x+dx*end+nx*off,a.y+dy*end+ny*off);ctx.stroke();}
     }
   }
   else if(f.kind==='wall-impact'){
     const q=tilePoint(d.contact),dx=d.direction.x,dy=d.direction.y,nx=-dy,ny=dx,spread=1-Math.pow(1-p,3),burst=Math.max(0,1-age/150);
     // The wall sends the debris back into the playable area, never through the obstacle.
     for(let i=0;i<16;i++){const side=Math.sin(i*2.399),back=.16+.62*spread*(.5+.5*Math.cos(i*3.7));const lateral=side*c*(.18+.83*spread);
       const px=q.x-dx*c*back+nx*lateral,py=q.y-dy*c*back+ny*lateral;
       smoke({x:px,y:py},c*(.13+.21*spread),opacity*.60);
       const size=c*(.025+.028*(i%3));ctx.fillStyle='rgba(172,157,160,'+opacity*.8+')';ctx.beginPath();ctx.moveTo(px,py-size);ctx.lineTo(px+size,py+size*.4);ctx.lineTo(px-size*.5,py+size);ctx.closePath();ctx.fill();
     }
     if(burst>0){for(let i=-3;i<=3;i++){const lateral=i*c*.16,back=c*(.28+.17*(3-Math.abs(i)));ctx.strokeStyle='rgba(235,216,209,'+burst*.9+')';ctx.lineWidth=Math.max(1,c*.028);ctx.beginPath();ctx.moveTo(q.x+nx*lateral*.25,q.y+ny*lateral*.25);ctx.lineTo(q.x-dx*back+nx*lateral,q.y-dy*back+ny*lateral);ctx.stroke();}}
     ctx.save();ctx.translate(q.x,q.y);ctx.rotate(Math.atan2(dy,dx));ctx.strokeStyle='rgba(193,164,175,'+opacity*.72+')';ctx.lineWidth=Math.max(1,c*.025);ctx.beginPath();ctx.ellipse(0,0,c*(.07+.12*spread),c*(.24+.78*spread),0,Math.PI*.5,Math.PI*1.5);ctx.stroke();ctx.restore();
   }
   else if(f.kind==='impact'){const q=tilePoint(d.at);smoke(q,c*(.5+p),opacity*.75);ctx.strokeStyle='rgba(158,139,160,'+opacity+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(q.x,q.y,c*(.15+p*.95),0,Math.PI*2);ctx.stroke();}
   else if(f.kind==='number'){const q=tilePoint(d.at);ctx.globalAlpha=opacity;ctx.font='bold '+Math.max(15,c*.28)+'px system-ui';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#20131a';ctx.strokeText('−'+d.amount,q.x,q.y-c*(.65+p));ctx.fillStyle='#f6a199';ctx.fillText('−'+d.amount,q.x,q.y-c*(.65+p));}
   ctx.restore();
 }
 if(fx.length||story.warning)frame=requestAnimationFrame(drawFX);else fxTimer=setTimeout(()=>{fxTimer=0;frame=requestAnimationFrame(drawFX);},120);
}
function applyDamage(amount){const h=hero(),before=h.hp;h.hp=M.damage(h.hp,amount);const actual=before-h.hp;if(actual)addFx('number',{at:M.point(h),amount:actual},650);render();shake();}
function temporaryActors(positions){
 const old=renderer.state;renderer.state={...state,turnUid:'',actors:state.actors.map(a=>positions[a.uid]?{...a,...positions[a.uid]}:a)};renderer.draw();renderer.state=old;
}
function pathPosition(route,p){if(route.length===1)return route[0];const f=p*(route.length-1),i=Math.min(route.length-2,Math.floor(f)),t=f-i,a=route[i],b=route[i+1];return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
async function moveActor(actor,route,ms){if(route.length<2)return;await anim(ms,p=>temporaryActors({[actor.uid]:pathPosition(route,p)}));Object.assign(actor,route.at(-1));render();}
async function launchToWall(actor,hit){
 const {route,direction,end,contact,collision}=hit;
 if(route.length>1){const ms=M.knockbackDuration(route.length-1);addFx('knockback-flight',{from:route[0],to:end,ms},ms+230);
   await anim(ms,p=>temporaryActors({[actor.uid]:pathPosition(route,M.knockbackProgress(p))}));Object.assign(actor,end);render();}
 addFx('wall-impact',{contact,direction,collision},680);shake('wall-hit-shake');
 // A short impact freeze followed by a visual-only recoil within the final legal cell.
 await wait(90);
 if(!reduce.matches){await anim(130,p=>{const recoil=.16*Math.sin(Math.PI*p)*(1-p);temporaryActors({[actor.uid]:{x:end.x-direction.x*recoil,y:end.y-direction.y*recoil}});});render();}
 else await wait(130);
}
async function teleport(dest,{scar=false}={}){
 const b=boss();if(!b)return;const from=M.point(b),to=M.point(dest);
 if(M.key(from)===M.key(to))return;
 // The actual character snaps immediately; only the ink trace survives.
 if(!reduce.matches)addFx('shadow-dodge',{from,to},scar?T.scar:T.shadowFade);
 Object.assign(b,to);render();if(!reduce.matches)await wait(T.shadowStep);
}
async function entrance(){
 const monsters=state.actors.filter(a=>a.bot&&a.hp>0),plans=M.panicEscapePlans(state,monsters,T.escape);
 if(!reduce.matches&&plans.length)addFx('panic-escape',{plans},T.escape+320);
 // Startle, scatter and accelerate independently; no text or pre-round warning.
 await anim(T.escape,p=>temporaryActors(Object.fromEntries(plans.map(plan=>{
   const pose=M.panicEscapePose(plan,p*T.escape);
   return [plan.uid,{x:pose.x,y:pose.y,lift:pose.lift,sway:pose.sway,scaleX:pose.scaleX,scaleY:pose.scaleY,opacity:pose.opacity}];
 }))));
 state.actors=state.actors.filter(a=>!a.bot);state.effects=[];render();
 const h=hero(),pos=M.cells(state).filter(p=>M.legal(state,p,null)).sort((a,b)=>Math.abs(M.manhattan(a,h)-4)-Math.abs(M.manhattan(b,h)-4)||b.x-a.x||a.y-b.y)[0];
 if(!pos)throw Error('無合法登場位置');
 const arrival={at:pos,actorPlaced:false},timing=entranceTiming(T);addFx('entrance',arrival,T.entrance+T.smokeSpread+T.smokeFade);
 await wait(timing.cut);shake('rift-cut-shake');await wait(timing.settle-timing.cut);
 const b=R.actor({uid:M.ID,name:'？？',team:'monster',bot:true,species:0,atk:1,maxHp:2049,level:1},pos);arrival.actorPlaced=true;state.actors.push(b);render();shake('rift-settle-shake');await wait(T.entrance+T.smokeSpread-timing.settle);
 for(let i=0;i<L.intro.length;i++)await dialogue(i===1?'玩家':'？？',L.intro[i],undefined,false,{index:i+1,total:L.intro.length});
 advance('ready');newRound();
}
async function cross(){
 const h=hero(),b=boss(),to=M.near(state,b,h);await teleport(to,{scar:true});
 const hits=M.damageParts(h.maxHp,.30,2);for(let i=0;i<2;i++){addFx('slash',{at:M.point(h),dir:i?1:-1},T.slash+T.slashFade);await wait(T.slash);applyDamage(hits[i]);if(!i)await wait(T.slashGap);}
 story.warning=M.point(h);await wait(T.warning);advance('ready');newRound();
}
async function swords(){
 const h=hero();await teleport(M.front(state,boss(),h,facing));
 const center=story.warning,c=renderer.cell,rect=canvas.getBoundingClientRect();
 const view=c>0?{left:-renderer.ox/c-.5,right:(rect.width-renderer.ox)/c-.5,top:-renderer.oy/c-.5,bottom:(rect.height-renderer.oy)/c-.5}:null;
 const rays=M.swordRays(state,center,view),hitAt=M.swordHitTime(state,center,h,T,rays);
 const flightEnd=M.swordFlightEnd();
 addFx('swords',{at:center,rays},flightEnd);
 if(hitAt!==null){
   await wait(hitAt);
   const lethal=M.lethalSwordDamage(h.hp);h.hp=lethal.hp;
   addFx('number',{at:M.point(h),amount:lethal.damage},650);
   addFx('impact',{at:M.point(h)},T.hitShake+200);
   story={...story,phase:'defeated',warning:null,complete:true};
   state.status='finished';state.winner='monster';state.finishReason='story-sword-defeat';
   state.turnUid='';if(state.objective)state.objective.completed=false;
   render();shake('wall-hit-shake');say('挑戰失敗');
   // Finish the remaining sword effects without advancing the story or awarding victory.
   await wait(Math.max(0,flightEnd-hitAt));return;
 }
 await wait(flightEnd);
 story.warning=null;advance('ready');newRound();
}
async function finale(){
 const h=hero(),strike=M.finalStrikePlan(state,h,boss(),facing);
 if(strike)await teleport(strike.origin);
 const b=boss();addFx('impact',{at:M.point(h)},T.finalHit+T.hitShake);await wait(T.finalHit);shake();await wait(T.hitStop);
 // In a completely enclosed cell, retain the impact but do not invent a diagonal attack.
 if(strike){await launchToWall(h,strike.hit);await teleport(strike.follow);}
 const before=h.hp;h.hp=M.finalHp(h.hp,h.maxHp);if(before>h.hp)addFx('number',{at:M.point(h),amount:before-h.hp},650);render();advance('ready');
 const wallArt=await wallCGFor(hero().gender),useCG=!!wallArt;
 const [jadeReady,recognitionReady]=useCG?await Promise.all([prepareCloseup(cgJade),prepareCloseup(cgRecognition)]):[false,false];
 if(!useCG)say('壓牆 CG 尚未載入；使用立繪驗證劇情。');
 await wait(T.cgIn);
 if(useCG){
   const art=$('story-modal'),picture=$('portrait');
   const pending=dialogue('？？','',wallArt,true);
   $('continue').disabled=true;art.classList.add('cg-opening','cg-silent');
   await wait(T.cgHold);art.classList.add('cg-zoom');await wait(T.cgZoom);
   // Gentle directional reveals of the jade and Moyuan's reaction.
   // Both images are separate crops of the approved diptych; no new dialogue.
   if(jadeReady||recognitionReady){
     art.classList.remove('cg-opening','cg-zoom');art.classList.add('cg-cutaway');
     if(jadeReady){picture.src=cgJade;picture.alt='玉佩泛起靈光';picture.classList.remove('cg-from-left','cg-from-right');void picture.offsetWidth;picture.classList.add('cg-from-right');await wait(CLOSEUP_FADE+CLOSEUP_HOLD.jade);}
     if(recognitionReady){picture.src=cgRecognition;picture.alt='墨淵察覺異樣';picture.classList.remove('cg-from-left','cg-from-right');void picture.offsetWidth;picture.classList.add('cg-from-left');await wait(CLOSEUP_FADE+CLOSEUP_HOLD.recognition);}
     picture.classList.remove('cg-from-left','cg-from-right');
   }
   art.classList.remove('cg-silent');revealDialogueLine(L.recognize);
   await pending;
 }
 else await dialogue('？？',L.recognize,portrait);advance('ready');
 const back=M.cells(state).filter(p=>M.legal(state,p,M.ID)&&M.square(p,h)>M.square(b,h)).sort((a,c)=>M.square(a,b)-M.square(c,b)||M.manhattan(a,b)-M.manhattan(c,b))[0]||M.point(b);
 await teleport(back);await dialogue('？？',L.leave);addFx('smoke',{at:M.point(b)},T.depart+T.departFade);await wait(T.depart);state.actors=state.actors.filter(a=>a.uid!==M.ID);render();
 // Let the departing mist fully dissipate before the survivor speaks.
 await wait(T.departFade);
 for(let i=0;i<L.aftermath.length;i++)await dialogue('玩家',L.aftermath[i],undefined,false,{index:i+1,total:L.aftermath.length});
 advance('ready');state.status='finished';state.winner='player';state.finishReason='story-complete';if(state.objective)state.objective.completed=true;render();say(formal?'':'此關已破（模擬結算；未發放獎勵）');if(formal)await saveFormal();
}
async function end(forced=false){
 if(disposed||(!forced&&!live()))return;busy=true;refresh();say('');
 try{if(!formal&&story.phase==='normal'){
   if(!state.moyuanPending)state=R.apply(state,UID,{type:'end'});
   if(!state.moyuanPending){render();return;}
   delete state.moyuanPending;delete state.moyuanFirstRound;state.objective={type:'story',completed:false};
   while(renderer.isAnimating&&!disposed)await wait(40);
  }
  if(formal)await syncFormalRound();advance('end');if(story.phase==='entrance')await entrance();else if(story.phase==='cross')await cross();else if(story.phase==='swords')await swords();else if(story.phase==='final')await finale();}
 catch(e){if(!disposed){formalError=formal;say('演出中斷：'+e.message+'。請重新挑戰。');console.error(e);}}finally{busy=false;refresh();}
}
function charge(correct){if(!live())return;if(formal){void askFormal();return;}try{state=R.answer(state,UID,correct);preserveActive();render();if(!correct&&boss())speech(L.wrong);say('');}catch(e){say(e.message);}}
function checkRun(old){if(!boss()||story.runSpoken)return;const h=hero();const outside=story.phase==='r3'&&story.warning&&M.swordThreat(state,story.warning,old)&&!M.swordThreat(state,story.warning,h);const far=story.phase==='r4'&&M.square(h,boss())>M.square(old,boss());if(outside||far){story.runSpoken=true;speech(L.run);}}
async function tile(p,requested=null){
 if(!live())return;const h=hero(),old=M.point(h),before=boss()&&structuredClone(boss()),eventIds=new Set(state.events.map(e=>e.id));
 try{
  if(requested?.type==='guard'){state=R.apply(state,UID,requested);preserveActive();render();return;}
  if(requested?.type==='move'||(!requested&&mode==='move')){
   state=R.apply(state,UID,{type:'move',...p});preserveActive();const delta={x:Math.sign(hero().x-old.x),y:Math.sign(hero().y-old.y)};if(delta.x||delta.y)facing=delta;render();checkRun(old);say('');return;
  }
  const id=native?null:$('skill').value,command=requested||(id==='basic'?{type:'attack',...p}:{type:'manual',skillId:id,...p});
  // Resolve the legal command once, privately, so resource costs and cast geometry remain intact.
  const autoEnd=!!native&&command.type==='manual'&&R.manualSkillFor(h,command.skillId)?.kind==='fist-focus';
  const next=R.apply(state,UID,command),newEvents=next.events.filter(e=>!eventIds.has(e.id));
  if(before){
    const plan=M.planShadowDodge(state,next,before,h,newEvents,p);
    M.protectStoryBoss(next,before,eventIds,plan?.to||M.point(before));
    if(plan){
      busy=true;
      // Publish only the teleport first, not the player's cast or any damage events.
      state={...state,actors:state.actors.map(a=>a.uid===M.ID?{...a,...plan.to}:a)};
      if(!reduce.matches)addFx('shadow-dodge',plan,T.shadowFade);
      // Keep the event clock unchanged until the accepted cast is published.
      render({visualOnly:true});speech(L.dodge);
      if(!reduce.matches)await wait(T.shadowStep);
    }
  }
  state=next;preserveActive();
  const preludeTrigger=!formal&&story.phase==='normal'&&state.moyuanPending;
  if(autoEnd||preludeTrigger)busy=true;
  render();checkRun(old);say('');
  if(autoEnd||preludeTrigger){while(renderer.isAnimating&&!disposed)await wait(40);if(!disposed)await end(true);}
 }catch(e){say(e.message);}finally{if(busy){busy=false;refresh();}}
}
async function syncFormalRound(){
 while(serverRound<story.round){await bridge.round(serverRound+1);serverRound++;}
}
async function saveFormal(){
 formalSaving=true;
 try{await syncFormalRound();await bridge.complete();formalSaving=false;}catch(e){say('劇情紀錄未能儲存，請重試。');console.error(e);refresh();}
}
async function startFormal(){
 if(busy)return;
 if(formalSaving){busy=true;try{await saveFormal();}finally{busy=false;refresh();}return;}
 if(!bridge){say('請從問道試煉進入。');return;}
 busy=true;formalError=false;
 try{
  const source=await bridge.begin();if(disposed||!source)return;
  if(![2,4].includes(source.trial?.stage))throw Error('墨淵劇情資料不正確，請返回宗門重新進入。');
  const player=source.actors.find(a=>!a.bot);if(!player)throw Error('未找到玩家');
  UID=player.uid;story=M.create();facing=null;fx=[];serverRound=2;state=structuredClone(source);
  clearTimeout(speechTimer);speechGate?.stop();$('speech').hidden=true;
  // Preserve the actual prelude battlefield and living beasts, including player position and stamina.
  Object.assign(state,{status:'active',winner:null,finishReason:'',turnUid:UID,turn:1,events:[],effects:[],objective:{type:'story',completed:false},newEnemies:[]});
  delete state.bowState;delete state.weaponObjects;delete state.pveMetrics;delete state.moyuanFirstRound;delete state.moyuanPending;
  Object.assign(hero(),{actions:0,attacks:0,questions:0,guard:0,counter:0,slow:0});
  if(!native){
  $('stage-title').textContent=source.trial?.title||'第 '+source.trial?.stage+' 關';
  const title='問道試煉 · 第 '+source.trial.stage+' 關';document.title=title;document.querySelector('.brand h1').textContent=title;
  const choices=$('skill');choices.replaceChildren();
  for(const id of hero().manualSkills||[]){const skill=R.manualSkillFor(hero(),id);if(skill)choices.add(new Option(skill.name,id));}
  if(!choices.options.length)choices.add(new Option('普通攻擊','basic'));
  }
  mode='move';native?.resetAction();say('');advance('end');render();if(!native)renderer.resetView();
  await entrance();
 }catch(e){formalError=true;say(e.message||'劇情暫時無法載入');console.error(e);}
 finally{busy=false;refresh();if(!native&&!disposed&&formalError){$('reset').hidden=false;$('reset').disabled=false;}}
}
async function askFormal(){
 if(!live()||!bridge)return;
 busy=true;refresh();
 if(native){
   try{await syncFormalRound();
     if(native.study&&native.useStudy?.()){
       let lastReview=null,answeredId=null;
       await native.study({
         answer(review){if(disposed)return review;if(answeredId===review.questionId)return lastReview;
           const staminaBefore=hero().stamina;state=R.answer(state,UID,review.correct);preserveActive();render();
           answeredId=review.questionId;lastReview={...review,gain:hero().stamina-staminaBefore};return lastReview;},
         refund(amount,skipped){if(disposed||!Number.isFinite(amount)||(!skipped&&amount<=0))return;const p=hero();if(skipped)p.questions=Math.min(R.LIMITS.questions,p.questions+1);p.stamina=Math.min(R.LIMITS.stamina,p.stamina+Math.max(0,amount));render();}
       });
       if(!disposed&&lastReview&&!lastReview.correct&&boss())speech(L.wrong);
       return;
     }
     const q=await bridge.question(),started=performance.now();if(disposed)return;
     const i=await native.choose(q);if(disposed||i==null)return;
     const review=await bridge.answer(q.id,i,(performance.now()-started)/1000);if(disposed)return;
     const staminaBefore=hero().stamina;state=R.answer(state,UID,review.correct);preserveActive();render();
     await native.review(q,{...review,gain:hero().stamina-staminaBefore});if(!disposed&&!review.correct&&boss())speech(L.wrong);
   }catch(e){say(e.message);}finally{if(!disposed){busy=false;refresh();}}
   return;
 }
 const panel=$('formal-quiz'),question=$('formal-question'),options=$('formal-options'),next=$('formal-next');
 panel.hidden=false;question.textContent='正在取得題目…';options.replaceChildren();next.hidden=true;renderer.setPaused(true);
 try{
  await syncFormalRound();
  const q=await bridge.question(),started=performance.now();
  question.textContent=q.q;
  for(const [i,text] of q.opts.entries()){
   const btn=document.createElement('button');btn.type='button';btn.textContent=text;options.append(btn);
   btn.onclick=async()=>{
    for(const b of options.children)b.disabled=true;
    try{
     const review=await bridge.answer(q.id,i,(performance.now()-started)/1000);
     state=R.answer(state,UID,review.correct);preserveActive();
     question.textContent=q.q+'\n\n'+(review.correct?'答題成功':'答題失敗')+'\n'+(review.explanation||'');
     options.children[review.answerIndex]?.classList.add('correct-choice');
     next.hidden=false;next.focus();
     next.onclick=()=>{panel.hidden=true;renderer.setPaused(false);busy=false;render();if(!review.correct&&boss())speech(L.wrong);};
    }catch(e){question.textContent=q.q+'\n'+e.message;for(const b of options.children)b.disabled=false;}
   };
  }
 }catch(e){question.textContent=e.message;next.hidden=false;next.onclick=()=>{panel.hidden=true;renderer.setPaused(false);busy=false;refresh();};}
}
let originalSprite;
if(native){
 renderer=native.renderer;originalSprite=renderer.sprite;
 renderer.sprite=function(id,sx,sy,sw,sh,x,y,w,h){
   if(id==='monsters'&&this.state?.actors?.some(a=>a.uid===M.ID)){const im=images[sprite];if(ready(im)){this.ctx.drawImage(im,x,y,w,h);return true;}return false;}
   return originalSprite.call(this,id,sx,sy,sw,sh,x,y,w,h);
 };
}else{
const catalog=globalThis.QAManuals.BOOKS.filter(b=>b.tierRealm==='煉氣').flatMap(b=>b.skills).filter(s=>s.range>0&&['line','slash','cross','area','dash-cleave','cone','pierce','sweep','sword-array'].includes(s.kind));
$('skill').add(new Option('普通攻擊','basic'));for(const s of catalog)$('skill').add(new Option(s.name,s.id));
$('skill').onchange=()=>{if(!live())return;if(formal){setMode('attack');return;}const p=hero(),id=$('skill').value;p.manualSkills=id==='basic'?[]:[id];p.manualSkillLevels=id==='basic'?{}:{[id]:20};setMode('attack');};
$('move').onclick=()=>setMode('move');$('attack').onclick=()=>setMode('attack');$('correct').onclick=()=>charge(true);if($('wrong'))$('wrong').onclick=()=>charge(false);$('end').onclick=()=>end();$('reset').onclick=reset;$('reset-view').onclick=()=>renderer.resetView();
renderer=new StoryRenderer(canvas,tile,refresh,undefined,undefined,'.');
if(formal){document.body.classList.add('formal-encounter');$('formal-exit').hidden=false;$('formal-exit').onclick=()=>bridge?.exit();$('reset').hidden=true;if($('wrong'))$('wrong').hidden=true;void startFormal();}else reset();
}
frame=requestAnimationFrame(drawFX);
const destroy=()=>{if(disposed)return;disposed=true;events.abort();cancelAnimationFrame(frame);clearTimeout(fxTimer);clearTimeout(speechTimer);speechGate?.stop();dialogueGate?.stop();storyStyle.remove();if(native){renderer.sprite=originalSprite;renderer.setPaused(false);}else renderer.destroy();};
if(!native)window.addEventListener('pagehide',destroy,{once:true});
return {start:startFormal,live,command:cmd=>cmd.type==='end'?end():tile({x:cmd.x,y:cmd.y},cmd),question:askFormal,destroy};
}
// The standalone preview is deliberately independent of the real battle shell.
if(document.getElementById('battle')&&document.getElementById('story-fx')&&!document.getElementById('tactical-combat'))createMoyuanEncounter();
