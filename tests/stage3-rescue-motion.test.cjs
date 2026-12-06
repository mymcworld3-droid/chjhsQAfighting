const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../public/cultivation/stage3-rescue-motion.mjs');
test('24 blades land at distinct times and all finish',async()=>{const m=await load();assert.equal(m.COUNT,24);for(let i=0;i<24;i++){assert.equal(m.fallProgress(0,i),0);assert.equal(m.fallProgress(1,i),1);}assert.ok(m.fallProgress(.3,0)>m.fallProgress(.3,8));});
test('fall accelerates, recoil decelerates and entrance eases both ends',async()=>{const m=await load();assert.ok(m.in3(.8)-m.in3(.7)>m.in3(.2)-m.in3(.1));assert.ok(m.out4(.1)>m.out4(1)-m.out4(.9));assert.ok(m.inOut(.6)-m.inOut(.4)>m.inOut(.2));for(const f of [m.in3,m.out3,m.out4,m.inOut]){assert.equal(f(0),0);assert.equal(f(1),1);}});
test('retreat is visual only, continuous and exits board',async()=>{const m=await load(),a={x:3,y:2,uid:'beast',hp:20,boss:true,footprint:{width:2,height:2}},h={x:4,y:4};const copy=structuredClone(a);const b=m.retreatPose(a,h,1,11,11,'burst'),f=m.retreatPose(a,h,0,11,11,'flee'),e=m.retreatPose(a,h,1,11,11,'flee');assert.equal(b.x,f.x);assert.equal(b.y,f.y);assert.deepEqual(a,copy);assert.equal(e.hp,20);assert.equal(e.opacity,0);assert.ok(e.x<0||e.y<0||e.x>=11||e.y>=11);});
test('all swords converge to senior disciple',async()=>{const m=await load(),p={x:50,y:50},o={x:80,y:80};for(let i=0;i<24;i++){assert.deepEqual(m.returnPosition(p,o,i,1,20),o);assert.deepEqual(m.returnPosition(p,o,i,0,20),m.polar(p,60,m.angle(i)));}});

test('each live target is assigned and all 24 blades launch and hit simultaneously',async()=>{
 const m=await load();for(let n=0;n<=11;n++)for(const boss of [false,true]){
 const actors=Array.from({length:n},(_,i)=>({uid:'e'+i,x:i%5,y:Math.floor(i/5),hp:20,boss:boss&&i===n-1}));
 const p=m.buildVolley(actors,{x:5,y:5},.2);
 assert.equal(p.swords.length,n?24:0);assert.equal(new Set(p.swords.map(s=>s.index)).size,p.swords.length);assert.equal(p.hits.length,n);
 for(const a of actors)assert.ok(p.swords.some(s=>s.uid===a.uid));
 for(const s of p.swords){const q=m.volleyPosition(s,s.impact);assert.ok(Math.hypot(q.x-s.target.x,q.y-s.target.y)<1e-8);assert.ok(p.duration>=s.stop);}
 if(n){assert.ok(p.swords.every(s=>s.launch===0&&s.impact===220&&s.stop===295));assert.ok(p.hits.every(a=>a.hit===220));assert.equal(p.duration,405);}
 }});
test('defeat pose holds then fades without changing original HP; recall starts at blade endpoint',async()=>{
 const m=await load(),a={uid:'a',x:1,y:2,hp:20},hit={hit:200};
 assert.equal(m.killPose(a,hit,199),a);assert.equal(m.killPose(a,hit,250).opacity,1);assert.equal(m.killPose(a,hit,375).opacity,0);assert.equal(a.hp,20);
 assert.deepEqual(m.recallPosition(a,{x:4,y:4},0,0),{x:1,y:2});assert.deepEqual(m.recallPosition(a,{x:4,y:4},0,1),{x:4,y:4});
});
test('approved dialogue and defeat timeline remain wired in simulator',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage3-simulator.js'),'utf8');
 for(const line of ['退後。剩下的，交給我。','師姐妳好狠心……','……遵命！','大師姐伸出手，將主角扶起。','她察覺到主角身上殘留的黑色劍氣，神情逐漸凝重。','師姐？'])assert.ok(s.includes(line),line);
 assert.ok(s.includes('buildVolley(remaining.map(pushed)'));assert.ok(!s.includes('TIMES.flee'));
});

test('stage five entrance keeps only the two remaining lines and no obsolete CG',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage3-simulator.js'),'utf8');
 assert.ok(s.includes("await dialogue([['玩家','……大師姐！？','confused'],['沈清霜','退後。剩下的，交給我。']]);"));
 assert.ok(!s.includes('誰准你們動我青雲宗的人？'));assert.ok(!s.includes('還不退下'));assert.ok(!s.includes('shen-entrance'));
});

test('stage 3 player expressions match each line and reuse the gender-aware portrait resolver',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage3-simulator.js'),'utf8');
 const expected={"牠怎麼又站起來了！？":"confused","不好！牠還有更多幫手！":"confused","……大師姐！？":"confused","大師姐！妳再晚一點來，就見不到我了！":"confused","師姐妳好狠心……":"confused","欸？師姐剛剛是在誇我嗎？":"happy","……遵命！":"happy","剛才我遇到了一個戴著面具的黑衣人……":"neutral","師姐？":"confused"};
 const rows=[...s.matchAll(/\['玩家','([^']+)','(neutral|confused|happy|determined)'\]/g)];
 assert.deepEqual(Object.fromEntries(rows.map(m=>[m[1],m[2]])),expected);
 assert.ok(s.includes('playerPortraitPath(hero().gender,expression)'));
 assert.ok(s.includes('preloadStoryPortraits(hero().gender)'));
 assert.ok(!s.includes("hero().gender+'-determined.png'"));
});

test('removed banter stays removed and adjacent approved lines stay intact',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/cultivation/stage3-simulator.js'),'utf8');
 assert.ok(!s.includes("['沈清霜','沒有。']"));assert.ok(!s.includes('明明就有！'));
 assert.ok(s.includes("['玩家','欸？師姐剛剛是在誇我嗎？','happy'],['沈清霜','再多說一句，就自己走回宗門。']"));
});

test('stage five simulator uses shared encounter and legacy preview redirects',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../public',p),'utf8');
 assert.ok(read('cultivation/stage3-simulator.js').includes('trial:{stage:5,seed,layoutVersion:4,stage5Rescue:true}'));
 assert.ok(read('stage3-simulator.html').includes('./stage5-simulator.html'));
 assert.ok(read('stage5-simulator.html').includes('第 5 關'));
});

test('gender-specific help CG is attached to the post-battle narration, not the entrance',()=>{
 const fs=require('node:fs'),path=require('node:path');const dir=path.join(__dirname,'../public');
 const s=fs.readFileSync(path.join(dir,'cultivation/stage3-simulator.js'),'utf8');
 for(const gender of ['male','female']){
  const name='shen-help-'+gender+'.webp';assert.ok(s.includes(name));
  const bytes=fs.readFileSync(path.join(dir,'assets/story/cg',name));assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');assert.ok(bytes.length>10000);
 }
 assert.ok(s.includes("['旁白','大師姐伸出手，將主角扶起。','neutral','help']"));
 assert.ok(s.includes("preloadHelpCG(hero().gender)"));assert.ok(s.includes("isNarrator&&!showCG?'hidden':''"));
 assert.ok(s.indexOf("await fxFrame(TIMES.return")<s.indexOf("'大師姐伸出手，將主角扶起。'"));
});
