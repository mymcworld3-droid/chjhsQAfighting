'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const ui=read('public/cultivation/quest-system.js');
test('仙道 and regular tasks use separate entry views and preserve atlas access',()=>{
  assert.match(read('public/index.html'),/data-home-action="path" aria-label="仙道"[^>]*>.*<span>仙道<\/span>/);
  assert.match(read('public/cultivation/home-wireframe.js'),/case 'path':return window.openCultivationPathQuests/);
  assert.match(ui,/entry.addEventListener\('click', \(\) => openView\('tasks'\)\)/);
  assert.match(ui,/window.openCultivationPathQuests = taskId => openView\('path',taskId\)/);
  assert.match(ui,/\$\('quest-tab-path'\)\.hidden = !pathMode/);
  assert.match(ui,/\$\('quest-tab-daily'\)\.hidden = pathMode/);
  assert.match(ui,/\$\('quest-tab-weekly'\)\.hidden = pathMode/);
  assert.match(ui,/\$\('xiuxian-path'\)\?\.click\(\)/);
  assert.match(ui,/const available = dailyReady \|\| weeklyReady/);
  assert.match(ui,/\$\('home-path-ready-dot'\)\.hidden = !pathReady/);
});

test('仙道 uses a dedicated page route, while normal tasks retain their dialog',()=>{
 assert.match(read('public/index.html'),/id="page-path" class="page-section hidden/);
 assert.match(ui,/window.switchToPage\?\.\('page-path'\)/);
 assert.match(ui,/if \(!pathMode && !dialog.open\) dialog.showModal\(\)/);
 assert.match(ui,/pathPage\?\.append\(panel\)/);
 assert.match(ui,/此境界解鎖玩法/);
});

test('realm summary shows unlocks directly below the stage status without duplicate stage-goal card',()=>{
 assert.doesNotMatch(ui,/class="path-stage-progress"|階段目標|目標修為 \$\{group.target\}/);
 assert.match(ui,/class="path-stage-status[^\n]*\n\s*<div class="path-unlocks">/);
});

test('portrait realm rail scrolls horizontally, landscape scrolls vertically, detail remains reachable',()=>{
 const css=read('public/styles/quest-system.css');
 assert.match(ui,/class="path-stage-detail"/);
 assert.doesNotMatch(ui,/class="path-island"|path-island-map/);
 assert.match(ui,/class="path-rail-emblem">\$\{badge\(g\)\}\$\{g\.claimable\?`<span class="path-realm-claim-dot"/);
 assert.match(css,/\.path-stage-rail\.path-realm-rail\{[^}]*flex-direction:column;[^}]*overflow-y:auto;overflow-x:hidden/);
 assert.match(css,/\.path-stage-rail\.path-realm-rail\{[^}]*flex-direction:row;[^}]*overflow-x:auto;overflow-y:hidden/);
 assert.match(css,/\.path-stage-detail\{[^}]*display:flex;flex-direction:column;overflow-y:auto/);
 assert.match(ui,/rail\.scrollLeft\+=a\.left-b\.left/);
 assert.match(ui,/rail\.scrollTop\+=a\.top-b\.top/);
 assert.match(ui,/data-path-current/);
 assert.match(ui,/aria-current="step"/);
});

test('path title, atlas and refresh share one heading row without a stray tab count',()=>{
 assert.match(ui,/<div class="quest-heading-actions"><button[^>]*id="quest-atlas-open"[^\n]*id="quest-refresh"[^\n]*<\/header>/);
 assert.doesNotMatch(ui,/<div class="quest-scroll"[^>]*><button[^>]*id="quest-atlas-open"/);
 const css=read('public/styles/quest-system.css');
 assert.match(css,/\.quest-dialog-path \.quest-tabs\{display:none!important\}/);
 assert.match(css,/#page-path \.quest-heading\{flex-wrap:nowrap/);
});

test('task and home progress claims show queued modals only for confirmed server awards',async()=>{
 const vm=require('node:vm');
 const reward={gold:120,weaponDungeonTicket:1},serverReward={gold:80,weaponDungeonTicket:1};
 async function run(kind,{awarded=true,fail=false,stale=false,epochChanged=false,home=false,supplemental=false}={}){
  let uid='u1',resolveRequest;
  const calls=[],data={stats:{gold:7,totalScore:0}};
  const q={id:'mission',title:'初戰靈獸',claimable:true,complete:true,reward,supplemental};
  const snapshot={date:'2026-11-27',weeklyKey:'2026-11-23',path:q,pathRows:[q],daily:[q],weekly:[q],commissions:[q]};
  const pending=new Map();
  const context=vm.createContext({
   busy:false,snapshot,serverSnapshot:snapshot,pendingClaims:pending,
   claimKey:(k,q,p)=>JSON.stringify([k,q.id,p,!!q.supplemental]),
   projectClaims(){},dirty:false,loadError:'',applyingReward:false,revision:0,accountEpoch:0,confirmedRevision:0,
   acceptSnapshot(value,revision){context.serverSnapshot=value;context.confirmedRevision=revision;},
   reconcileAccount:()=>uid,getMainUser:()=>({uid}),
   render(){},visible:()=>false,refresh(){},pathVisible:()=>!home&&kind==='path',
   status:(...args)=>calls.push(['status',...args]),rewardText:r=>String(r.gold),
   $:id=>id==='quest-dialog'?{open:!home&&kind!=='path'}:id==='quest-reward-receipt'?{id}:null,
   window:{XianxiaQuestRules:{dateKey:()=>snapshot.date,weekKey:()=>snapshot.weeklyKey},
     getCurrentUserData:()=>data,dispatchEvent(){}},
   CustomEvent:class{},console,
   request:(path,body)=>{calls.push(['request',path,body]);return new Promise((resolve,reject)=>{resolveRequest=()=>{if(stale)uid='u2';if(epochChanged)context.accountEpoch+=2;if(fail)reject(Error('未入帳'));else resolve({awarded,reward:awarded?serverReward:null,balances:{gold:87,totalScore:0},materials:{},quests:snapshot});};});},
   QARewardPresentation:{showQueued:options=>{calls.push(['modal',options]);return true;},celebrate:options=>calls.push(['sound',options])}
  });
  const begin=ui.indexOf('  function claim(q, kind)'),end=ui.indexOf('  function go(',begin);
  assert.ok(begin>=0&&end>begin);
  vm.runInContext(ui.slice(begin,end)+'\nthis.claim=claim;',context);
  context.claim(q,kind);context.claim(q,kind);
  assert.equal(calls.filter(c=>c[0]==='request').length,1,'same receipt is locked while pending');
  assert.equal(calls[0][4],'settling');assert.equal(data.stats.gold,7);
  assert.equal(calls.some(c=>['inline','sound','modal'].includes(c[0])),false);
  assert.equal(calls[1][1],'/api/quests/claim');
  assert.equal(calls[1][2].weeklyKey,snapshot.weeklyKey);
  assert.equal(calls[1][2].date,snapshot.date);
  resolveRequest();await new Promise(setImmediate);
  return {calls,data,pending};
 }
 for(const kind of ['path','daily','weekly','commission']){
  const {calls,data,pending}=await run(kind),modal=calls.find(c=>c[0]==='modal');
  assert.equal(calls.filter(c=>c[0]==='modal').length,1);
  assert.equal(modal[1].reward.gold,80,'use server reward, never optimistic amount');
  assert.equal(modal[1].isCurrent(),true);
  assert.equal(modal[1].subtitle,'初戰靈獸');
  assert.equal(modal[1].title,'任務獎勵入袋');
  assert.equal(data.stats.gold,87);assert.equal(pending.size,0);
  assert.equal(calls.some(c=>c[0]==='sound'),false);
  assert.equal(calls.some(c=>c[0]==='status'&&c[4]==='claimed'),true);
 }
 for(const opt of [{awarded:false},{fail:true},{stale:true},{epochChanged:true}]){
  const {calls,data}=await run('path',opt);
  assert.equal(calls.some(c=>['modal','inline','sound'].includes(c[0])),false);
  if(opt.fail||opt.stale||opt.epochChanged)assert.equal(data.stats.gold,7);
  if(opt.fail)assert.equal(calls.at(-1)[4],'unconfirmed');
 }
 for(const kind of ['daily','commission','weekly']){
  const home=await run(kind,{home:true});
  assert.equal(home.calls.filter(c=>c[0]==='sound').length,0);
  assert.equal(home.calls.filter(c=>c[0]==='modal').length,1);
  assert.equal(home.calls.find(c=>c[0]==='modal')[1].reward.gold,80);
 }
 for(const opt of [{awarded:false},{fail:true},{stale:true}]){
  const home=await run('daily',{home:true,...opt});
  assert.equal(home.calls.some(c=>['modal','sound'].includes(c[0])),false);
 }
 const supplemental=await run('path',{supplemental:true});
 assert.deepEqual(JSON.parse(supplemental.calls.find(c=>c[0]==='modal')[1].receiptId),['quest','path','mission','path',true]);
});

test('path uses a bounded flex scroller, compact dark reward amounts and no inline receipt',()=>{
 const css=read('public/styles/quest-system.css');
 assert.match(css,/#page-path \.quest-scroll\{display:flex;flex-direction:column;flex:1 1 0;min-height:0;overflow:hidden/);
 assert.match(css,/#page-path \.quest-path-layout\{display:flex;flex-direction:column;flex:1 1 0;min-height:0;overflow:hidden/);
 assert.match(css,/#page-path #quest-reward-receipt\{display:none!important\}/);
 assert.match(css,/#page-path \.path-task-rewards \.mr-reward-amount\{[^}]*color:#422c17/);
 assert.match(css,/#page-path \.path-stage-detail\{position:static;top:auto\}/);
 assert.match(ui,/receipt\.innerHTML=pathVisible\(\)\?'':/);
});

test('path success footer clears after settlement while pending errors and regular receipts remain',()=>{
 const vm=require('node:vm');
 let pathOpen=true;
 const nodes=Object.fromEntries(['quest-status','quest-spotlight-status','quest-reward-receipt'].map(id=>[id,{textContent:'',innerHTML:'',hidden:false}]));
 const start=ui.indexOf('  function status('),end=ui.indexOf('  // Reuse the existing snapshot',start);
 assert.ok(start>=0&&end>start);
 const context={ $:id=>nodes[id],pathVisible:()=>pathOpen,esc:String,QARewardPresentation:{
  renderStatus:state=>state,renderList:()=>'<span>30 靈石</span>',renderFeedback:()=>'<b>30</b>靈石'
 }};
 vm.runInNewContext(ui.slice(start,end)+'\nthis.status=status;',context);
 context.status('獎勵結算中…',null,'','settling');
 assert.equal(nodes['quest-status'].textContent,'獎勵結算中…');
 context.status('已獲得 30 靈石。',{gold:30},'。','claimed');
 assert.equal(nodes['quest-status'].textContent,'');
 assert.equal(nodes['quest-reward-receipt'].hidden,true);
 context.status('獎勵已領取，已同步最新資料。',null,'','claimed');
 assert.equal(nodes['quest-status'].textContent,'');
 context.status('領取失敗，請重試。',null,'','unconfirmed');
 assert.equal(nodes['quest-status'].textContent,'領取失敗，請重試。');
 pathOpen=false;
 context.status('已獲得 30 靈石。',{gold:30},'。','claimed');
 assert.equal(nodes['quest-status'].textContent,'已獲得 30 靈石。');
 assert.equal(nodes['quest-reward-receipt'].hidden,false);
 assert.match(nodes['quest-spotlight-status'].innerHTML,/<b>30<\/b>靈石/);
});
