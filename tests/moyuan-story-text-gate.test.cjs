const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','public'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const moduleReady=import('data:text/javascript;base64,'+Buffer.from(read('cultivation/story/story-text-gate.js')).toString('base64'));
async function fixture(options={}){
 const {createStoryTextGate}=await moduleReady;
 let now=0,seq=0,text='',phase;const tasks=new Map();
 const advance=ms=>{const end=now+ms;while(true){const next=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;const [id,t]=next;tasks.delete(id);now=t.at;t.fn();}now=end;};
 const gate=createStoryTextGate({write:v=>{text=v;},onStatus:p=>{phase=p;},schedule:(fn,ms)=>{const id=++seq;tasks.set(id,{at:now+ms,fn});return id;},cancel:id=>tasks.delete(id),...options});
 return {gate,advance,get text(){return text;},get phase(){return phase;}};
}
test('typing is progressive and early presses cannot reveal or skip a line',async()=>{
 const f=await fixture();f.gate.play('太慢了。');assert.equal(f.text,'');assert.equal(f.gate.consume(),false);
 f.advance(55);assert.equal(f.text,'太');for(let i=0;i<20;i++)assert.equal(f.gate.consume(),false);
 f.advance(165);assert.equal(f.text,'太慢了。');assert.equal(f.phase,'reading');
 f.advance(649);assert.equal(f.gate.consume(),false);f.advance(1);assert.equal(f.gate.consume(),true);assert.equal(f.gate.consume(),false);
});
test('CG remains locked until recognition begins; ellipsis gets a longer pause',async()=>{
 const f=await fixture();f.gate.waitForLine();f.advance(10000);assert.equal(f.gate.consume(),false);
 f.gate.play('…');f.advance(55);assert.equal(f.text,'…');f.advance(949);assert.equal(f.gate.consume(),false);
 f.advance(1);assert.equal(f.gate.consume(),true);
});
test('new lines cancel stale timers and reduced motion retains reading lock',async()=>{
 const f=await fixture();f.gate.play('舊的對話');f.advance(55);f.gate.play('新句');f.advance(110);assert.equal(f.text,'新句');assert.equal(f.gate.consume(),false);
 f.gate.stop();f.advance(10000);assert.equal(f.gate.consume(),false);
 const r=await fixture({reduced:true});r.gate.play('新的完整對話');assert.equal(r.text,'新的完整對話');assert.equal(r.gate.consume(),false);r.advance(650);assert.equal(r.gate.consume(),true);
});
test('all modal inputs go through one gate and CG never unlocks prematurely',()=>{
 const s=read('cultivation/stage2-simulator.js');
 assert.match(s,/if\(!dialogueGate\?\.consume\(\)\)return/);
 assert.match(s,/if\(!event.repeat&&!event.isComposing\)dialogueResolve\?\.\(\)/);
 assert.match(s,/next\.disabled=phase!=='ready'/);
 assert.match(s,/if\(line\)revealDialogueLine\(line\);else dialogueGate\.waitForLine\(\)/);
 const finale=s.slice(s.indexOf('async function finale(){'),s.indexOf('async function end(){'));
 assert.ok(finale.indexOf('revealDialogueLine(L.recognize)')>finale.indexOf('picture.src=cgRecognition'));
 assert.doesNotMatch(finale,/\$\('continue'\)\.disabled=false/);
 assert.match(s,/speechGate\.play\(line\)/);
});
