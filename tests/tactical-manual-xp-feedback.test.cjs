'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/cultivation/tactical-manual-xp-feedback.js'),'utf8');
const {manualXpDelta,renderManualXpToast,trackManualXpFloats,renderManualXpProgress,renderManualGrowth,battleGrowthAlreadyShown,renderManualGoldHint}=vm.runInNewContext(
  source.replace(/^import .*;\n/gm,'').replaceAll('export function ','function ')+
    '\n({manualXpDelta,renderManualXpToast,trackManualXpFloats,renderManualXpProgress,renderManualGrowth,battleGrowthAlreadyShown,renderManualGoldHint})',require('./helpers/presentations.cjs'),
  {filename:'tactical-manual-xp-feedback.js'});
const catalog={
  BY_BOOK:{
    'sword-wind':{id:'sword-wind',name:'流風劍訣',school:'sword'},
    'body-rock':{id:'body-rock',name:'玄嶽鍛體訣',school:'body'},
    'sword-flight':{id:'sword-flight',name:'御劍真訣',school:'sword'},
    'sword-sky':{id:'sword-sky',name:'八方劍典',school:'sword'},
    'body-dragon':{id:'body-dragon',name:'龍象真身訣',school:'body'}
  },EXP_PER_KILL:50
};
const room=(options={})=>({
  id:'arena-1234567890123456',revision:10,status:'active',mode:'pve',
  manualExp:{u1:{'sword-wind':25},u2:{'body-rock':300}},
  manualKills:{u1:{}},...options
});
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);
const opts={esc:escape,bookArt:id=>'/assets/books/'+id+'.png'};

test('a new room, resumed first snapshot or wrong mode never fabricates a live gain',()=>{
  const old=room(),next=room({revision:11,manualExp:{u1:{'sword-wind':40}}});
  assert.equal(manualXpDelta(null,next,'u1',catalog),null);
  assert.equal(manualXpDelta(room({id:'different'}),next,'u1',catalog),null);
  assert.equal(manualXpDelta(room({mode:'pvp'}),next,'u1',catalog),null);
  assert.equal(manualXpDelta(old,room({mode:'pvp'}),'u1',catalog),null);
  assert.equal(manualXpDelta(old,room({status:'waiting'}),'u1',catalog),null);
});

test('same-room authoritative per-book delta returns only newly recorded EXP',()=>{
  const old=room(),next=room({revision:11,manualExp:{u1:{'sword-wind':60}}});
  const result=manualXpDelta(old,next,'u1',catalog);
  assert.equal(result.total,35);
  assert.equal(result.books[0].name,'流風劍訣');
  assert.equal(result.books[0].earned,35);
  assert.match(renderManualXpToast(result,opts),/\+35 EXP/);
  assert.match(renderManualXpToast(result,opts),/tc-manual-xp-entry--sword/);
});

test('unchanged, rewound and older-revision ledgers never replay a popup',()=>{
  const original=room(),same=room({revision:11});
  assert.equal(manualXpDelta(original,same,'u1',catalog),null);
  assert.equal(manualXpDelta(room({manualExp:{u1:{'sword-wind':100}}}),original,'u1',catalog),null);
  assert.equal(manualXpDelta(room({revision:12}),original,'u1',catalog),null);
});

test('only the requesting player ledger is counted and unknown IDs are ignored',()=>{
  const first=room(),second=room({revision:11,
    manualExp:{u1:{'sword-wind':26,'unknown':10000},u2:{'body-rock':1200}}});
  const delta=manualXpDelta(first,second,'u1',catalog);
  assert.equal(delta.total,1);
  assert.equal(delta.books.length,1);
  assert.equal(manualXpDelta(first,second,'u2',catalog)?.total,900);
});

test('mixed modern XP and legacy kills are accounted individually but only once',()=>{
  const first=room();
  const second=room({revision:11,
    manualExp:{u1:{'sword-wind':55}},
    manualKills:{u1:{'body-rock':2}}});
  const delta=manualXpDelta(first,second,'u1',catalog);
  assert.equal(delta.total,130);
  assert.deepEqual(Array.from(delta.books.map(b=>[b.id,b.earned])),
    [['body-rock',100],['sword-wind',30]]);
  assert.match(renderManualXpToast(delta,opts),/tc-manual-xp-entry--body/);
  assert.equal(manualXpDelta(second,second,'u1',catalog),null);
});

test('negative, invalid and non-finite input does not show experience',()=>{
  const old=room();
  const next=room({revision:11,
    manualExp:{u1:{'sword-wind':-3,'body-rock':Infinity,'sword-flight':'nan'}},
    manualKills:{u1:{'sword-sky':-3}}});
  assert.equal(manualXpDelta(old,next,'u1',catalog),null);
});

test('multi-book updates display concise top three and accurate combined total',()=>{
  const old=room({manualExp:{u1:{}}});
  const next=room({revision:11,manualExp:{u1:{
    'sword-wind':10,'body-rock':20,'sword-flight':30,'sword-sky':40,'body-dragon':50
  }}});
  const delta=manualXpDelta(old,next,'u1',catalog);
  assert.equal(delta.total,150);
  const html=renderManualXpToast(delta,opts);
  assert.equal((html.match(/tc-manual-xp-entry--/g)||[]).length,3);
  assert.match(html,/另外 2 本功法也獲得經驗/);
  assert.match(html,/\+150 EXP/);
});

test('HTML metadata is escaped; the renderer never mutates combat snapshots',()=>{
  const malicious={BY_BOOK:{
    'sword-wind':{name:'<svg onload=alert(1)>',school:'sword'}
  },EXP_PER_KILL:50};
  const old=room(),next=room({revision:11,manualExp:{u1:{'sword-wind':27}}});
  const before=JSON.stringify([old,next]);
  const html=renderManualXpToast(manualXpDelta(old,next,'u1',malicious),opts);
  assert.doesNotMatch(html,/<svg onload/);
  assert.match(html,/&lt;svg onload/);
  assert.equal(JSON.stringify([old,next]),before);
  assert.equal(renderManualXpToast(null,opts),'');
});

test('dungeon uses the same book-art popup only on a real private C-ledger delta',()=>{
  const previous=room({id:'dungroom000001',mode:'dungeon',status:'assembled',
    assembledAtMs:12345,manualProgressSession:12345,manualExp:{u1:{'sword-wind':0}}});
  const next={...previous,revision:11,manualExp:{u1:{'sword-wind':35}}};
  const delta=manualXpDelta(previous,next,'u1',catalog);
  assert.equal(delta.total,35);
  const html=renderManualXpToast(delta,opts);
  assert.match(html,/sword-wind-hd\.webp/);
  assert.match(html,/流風劍訣/);
  assert.match(html,/\+35 EXP/);
  assert.match(html,/tc-manual-xp-toast/);
  assert.equal(manualXpDelta(next,{...next,revision:12},'u1',catalog),null);
  assert.equal(manualXpDelta(previous,next,'u2',catalog),null);
  assert.equal(manualXpDelta(null,next,'u1',catalog),null);
  assert.equal(manualXpDelta(previous,{...next,manualProgressSession:999},'u1',catalog),null);
  assert.equal(manualXpDelta(previous,{...next,status:'waiting'},'u1',catalog),null);
  assert.equal(manualXpDelta(previous,{...next,revision:9},'u1',catalog),null);
});

test('verified A-side mastery data adds accurate next-level bar without fabricated unlocks',()=>{
  const manuals=require('../public/cultivation/manual-rules.js');
  const previous=room({id:'dungroom000001',mode:'dungeon',
    status:'assembled',manualProgressSession:12345,manualExp:{u1:{'sword-wind':0}}});
  const next={...previous,revision:11,manualExp:{u1:{'sword-wind':35}}};
  const delta=manualXpDelta(previous,next,'u1',manuals);
  assert.equal(delta.books[0].weaponType,manuals.BY_BOOK['sword-wind'].weaponType);
  const state=manuals.publicState({version:2,school:'sword',
    books:{'sword-wind':{exp:35}},equipped:['wind-slash']},6);
  const progress=renderManualXpProgress(delta,state,manuals,{esc:escape});
  assert.match(progress,/data-qy-weapon-mastery/);
  assert.match(progress,/role="progressbar"/);
  assert.match(progress,/Lv\. 1 → Lv\. 2/);
  assert.match(progress,/35 \/ 40 EXP/);
  assert.match(progress,/距 Lv\. 2 還差 5 EXP/);
  assert.match(progress,/aria-valuenow="87"/);
  assert.equal(renderManualXpProgress(delta,{library:[]},manuals,{esc:escape}),'');
  const capped=manuals.publicState({version:2,school:'sword',
    books:{'sword-wind':{exp:manuals.MAX_EXP}}},6);
  const maximum=renderManualXpProgress(delta,capped,manuals,{esc:escape});
  assert.match(maximum,/最高 Lv\. 20/);
  assert.match(maximum,/aria-valuenow="100"/);
});

test('live EXP renders during play but cannot cover a finished battle result',()=>{
  const ui=fs.readFileSync(path.join(__dirname,'../public/cultivation/tactical-combat.js'),'utf8');
  const fn=ui.slice(ui.indexOf('function showLiveManualXp('),ui.indexOf('// The menu stays outside',ui.indexOf('function showLiveManualXp(')));
  const render=new Function('status',`
    const host={innerHTML:''},state={mode:'pve',status},opened=true,root={hidden:false},document={hidden:false};
    const $=()=>host,clearLiveManualXp=()=>{host.innerHTML='';},renderManualXpToast=()=>'<span>+35 EXP</span>',
      esc=x=>x,bookArt=()=>'',trackManualXpFloats=()=>{},battleBreakthroughEstimate=()=>null,battleLoadouts=null,
      uid='u1',Manuals={},battleMasteryBaseline=null,window={};
    let manualXpTimer=null;const setTimeout=()=>1;
    ${fn}
    showLiveManualXp({total:35});return host.innerHTML;
  `);
  assert.match(render('active'),/\+35 EXP/);
  assert.equal(render('finished'),'');
});


test('clear delta is a subset of total and a reused room cannot replay another stage',()=>{
  const a=room({trial:{stage:3},manualClearExp:{},manualExp:{u1:{'sword-wind':20}}});
  const b={...a,revision:11,manualExp:{u1:{'sword-wind':80,'body-rock':50}},manualClearExp:{u1:{'sword-wind':40,'body-rock':40}}};
  const delta=manualXpDelta(a,b,'u1',catalog);
  assert.deepEqual(Array.from(delta.books.map(x=>[x.id,x.earned,x.clear])),[['sword-wind',60,40],['body-rock',50,40]]);
  assert.match(renderManualXpToast(delta,opts),/通關 \+40 · 擊殺 \+20/);
  assert.equal(manualXpDelta(a,{...b,trial:{stage:4}},'u1',catalog),null);
  assert.equal(manualXpDelta(b,b,'u1',catalog),null);
});
test('confirmed growth reveals both weapons and both skill milestones once, never on initial sync',()=>{
  const Manuals=require('../public/cultivation/manual-rules.js');
  const state=(a,b)=>Manuals.publicState({books:{'sword-wind':{exp:a},'body-rock':{exp:b}}});
  const before=state(270,1070),after=state(280,1080),delta={books:[{id:'sword-wind'},{id:'body-rock'}]};
  assert.equal(renderManualGrowth(null,after,delta,'growth-user',{esc:escape}),'');
  const html=renderManualGrowth(before,after,delta,'growth-user',{esc:escape});
  assert.match(html,/Lv\. 4 → 5/);
  assert.match(html,/Lv\. 9 → 10/);
  assert.match(html,/第二招領悟/);
  assert.match(html,/第三招領悟/);
  assert.equal(renderManualGrowth(before,after,delta,'growth-user',{esc:escape}),'');
  assert.equal(battleGrowthAlreadyShown('growth-user',{kind:'unlock',bookId:'sword-wind',skillId:'wind-step'}),true);
  assert.equal(battleGrowthAlreadyShown('other-user',{kind:'manual-upgrade',bookId:'sword-wind',level:5}),false);
  assert.match(renderManualGoldHint(before.library.find(b=>b.id==='sword-wind'),Manuals),/20 靈石可升至 Lv\. 5/);
  assert.equal(renderManualGoldHint(after.library.find(b=>b.id==='body-rock'),Manuals),'');
});

test('live text is per weapon with no central card or progress meter',()=>{
  const html=renderManualXpToast({books:[{id:'sword-wind',name:'流風',earned:35},{id:'body-rock',name:'玄嶽',earned:20}]},{...opts,floating:true});
  assert.match(html,/data-manual-xp-weapon="sword-wind"[\s\S]*\+35 經驗值/);
  assert.match(html,/data-manual-xp-weapon="body-rock"[\s\S]*\+20 經驗值/);
  assert.doesNotMatch(html,/tc-manual-xp-entry|progressbar|<img/);
  assert.equal(renderManualXpToast(null,{...opts,floating:true}),'');
});
test('floating level-ups belong to each confirmed weapon and cannot replay',()=>{
  const Manuals=require('../public/cultivation/manual-rules.js');
  const state=(a,b)=>Manuals.publicState({books:{'sword-wind':{exp:a},'body-rock':{exp:b}}});
  const before=state(270,1070),after=state(280,1080),delta={books:[{id:'sword-wind'},{id:'body-rock'}]};
  const options={esc:escape,floating:true};
  assert.equal(renderManualGrowth(null,after,delta,'floating-user',options),'');
  const html=renderManualGrowth(before,after,delta,'floating-user',options);
  assert.match(html,/data-manual-xp-weapon="sword-wind"[\s\S]*等級提升 <svg class="tc-level-up-mark"[\s\S]*?<\/svg> Lv\. 5/);
  assert.match(html,/data-manual-xp-weapon="body-rock"[\s\S]*等級提升 <svg class="tc-level-up-mark"[\s\S]*?<\/svg> Lv\. 10/);
  assert.equal((html.match(/class="tc-level-up-mark"/g)||[]).length,2);
  assert.match(html,/M3 8L8 3L13 8M3 14L8 9L13 14/);
  assert.equal((html.match(/class="tc-level-up-burst"/g)||[]).length,2);
  assert.match(html,/data-manual-xp-burst="sword-wind"/);
  assert.match(html,/data-manual-xp-burst="body-rock"/);
  assert.equal((html.match(/class="tc-level-up-halo"/g)||[]).length,2);
  assert.equal((html.match(/class="tc-level-up-sparks"/g)||[]).length,2);
  assert.doesNotMatch(html,/等級提升！/);
  assert.doesNotMatch(html,/class="tc-manual-growth"/);
  assert.equal(renderManualGrowth(before,after,delta,'floating-user',options),'');
});

test('ascension effects remain pointer-transparent, weapon-local and respect reduced motion',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../public/styles/tactical-manual-xp-feedback.css'),'utf8');
  assert.match(css,/\.tc-level-up-burst\{[\s\S]*?pointer-events:none/);
  assert.match(css,/@keyframes tc-level-halo/);
  assert.match(css,/@keyframes tc-level-sparks/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*?\.tc-level-up-burst\{display:none!important\}/);
  assert.match(source,/dataset\.weaponArtStation===burst\.dataset\.manualXpBurst/);
  assert.doesNotMatch(renderManualXpToast({books:[{id:'sword-wind',name:'流風',earned:35}]},{...opts,floating:true}),/tc-level-up-burst/);
});
