'use strict';
module.exports=async function({make,db,rooms,assert,path,output,captureTrialGeometry}){
  const viewports=[{width:360,height:640},{width:1280,height:720}];
  const baseline=[];
  for(const [i,viewport]of viewports.entries())baseline.push(await captureTrialGeometry(viewport,i===0));
  let seq=0;
  const op=()=>('b8-browser-'+(++seq));
  const run=(uid,action,data={})=>rooms.perform(db,uid,{action,...(action==='status'?{}:{operationId:op()}),...data});
  // Explicit QA fixture: one owned low-level weapon and one unarmed player.
  db.records.set('tacticalManuals/u1',{weaponIds:['sword-wind',null],books:{'sword-wind':{exp:0,refinement:0}}});
  db.records.delete('tacticalManuals/u2');
  const a=(await run('u1','create',{settings:{powerMode:'fair'}})).room;
  const b=(await run('u2','join',{code:a.code})).room;
  for(const uid of ['u1','u2']){
    const r=(await run(uid,'status')).room;
    await run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
  }
  const r=(await run('u1','status')).room;
  const room=(await run('u1','start',{roomId:r.id,seatId:r.seatId,expectedRevision:r.revision})).room;
  const x=await make('u1',viewports[0]),y=await make('u2',viewports[1]);
  const inputs=[{matchId:room.matchId,seatId:r.seatId},{matchId:room.matchId,seatId:b.seatId}];
  try{
    for(const [i,v] of [x,y].entries()){
      await v.evaluate(async()=>{
        window.showToast=message=>{window.__sparringTestError=String(message);};
        // Observe the actual renderer module used by the entry point, not a stale
        // query-string version (ES modules with different URLs have different prototypes).
        const entry=new URL('/cultivation/tactical-combat.js',location.origin);
        const source=await (await fetch(entry)).text();
        const specifier=source.match(/from\s+['"](\.\/tactical-renderer\.js(?:\?[^'"]*)?)['"]/)?.[1];
        if(!specifier)throw Error('Cannot resolve the live tactical renderer import');
        const {TacticalRenderer}=await import(new URL(specifier,entry).href);
        const original=TacticalRenderer.prototype.drawEffect;
        window.__spRendered=[];
        TacticalRenderer.prototype.drawEffect=function(scene,progress,above){
          if(this.state?.sparringPreview&&scene&&above){
            const key=[scene.eventRevision,scene.kind,scene.skill||''].join(':');
            if(!window.__spRendered.some(r=>r.key===key))window.__spRendered.push({key,kind:scene.kind,skill:scene.skill});
          }
          return original.apply(this,arguments);
        };
      });
      console.log('B8 opening viewer',i);
      assert.equal(await v.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[i]),false);
      const opened=await v.evaluate(async input=>{window.QA_SPARRING_PUBLIC_ENABLED=true;return window.openTacticalCombat('sparring-preview',input);},inputs[i]);
      assert.equal(opened,true,await v.evaluate(()=>window.__sparringTestError||'preview did not open'));
      await v.locator('#tactical-combat[data-battle-shell-mode="sparring"] canvas').waitFor();
      await v.waitForFunction(()=>{const root=document.querySelector('#tactical-combat');return ['tactical-quarter-style','tactical-quarter-weapons-style','qa-battle-shell-style'].every(id=>document.getElementById(id)?.sheet)&&getComputedStyle(root.querySelector('[data-sparring-vitals]')).display==='grid'&&getComputedStyle(root.querySelector('.tc-quarter-action')).position==='absolute';});
      const layout=await v.evaluate(()=>{
        const r=document.querySelector('#tactical-combat'),box=s=>{const a=r.querySelector(s).getBoundingClientRect();return {x:a.x,y:a.y,w:a.width,h:a.height,right:a.right,bottom:a.bottom};};
        return {canvas:box('canvas'),energy:box('.tc-quarter-energy'),action:box('.tc-quarter-action'),hud:box('[data-sparring-vitals]'),
          self:r.querySelector('[data-sp-vital="self"]').textContent,other:r.querySelector('[data-sp-vital="opponent"]').textContent,
          target:r.dataset.battleTarget,rails:r.querySelectorAll('.tc-rw-inner,.tc-rw-outer').length,
          close:!!r.querySelector('[data-close]'),dial:parseFloat(getComputedStyle(r.querySelector('.tc-quarter-action')).width),viewport:innerWidth, end:box('[data-end]'),quiz:box('[data-quiz]')};
      });
      assert.equal(layout.target,'direct');assert.equal(layout.rails,2);assert.ok(layout.close);
      assert.ok(layout.self.includes('2,000 / 2,000')&&layout.other.includes('2,000 / 2,000'));
      assert.ok(Math.abs(layout.energy.bottom-layout.canvas.bottom)<2&&Math.abs(layout.action.bottom-layout.canvas.bottom)<2);
      assert.ok(layout.hud.bottom<=layout.canvas.y+2,JSON.stringify(layout));
      assert.ok(Math.abs(layout.energy.x-layout.canvas.x)<2&&Math.abs(layout.action.right-layout.canvas.right)<2,JSON.stringify(layout));
      assert.ok(layout.end.bottom<=layout.canvas.bottom+2&&layout.end.right<=layout.canvas.right+2,JSON.stringify(layout));
      // The existing trial CSS intentionally permits different left/right widths.
      // Compare each physical control against the actual trial at this viewport.
      for(const key of ['energy','action','end','quiz'])for(const field of ['x','y','w','h','right','bottom'])assert.ok(Math.abs(layout[key][field]-baseline[i][key][field])<2,JSON.stringify({key,field,sparring:layout[key],trial:baseline[i][key]}));
      await v.locator('#tactical-combat [data-pair-entry="0"] [data-choice]:enabled').first().waitFor();
      await v.screenshot({path:path.join(output,i?'sparring-quiz-landscape.png':'sparring-quiz-portrait.png')});
      // Temporarily return to the arena to inspect the readonly loadout.
      await v.locator('#tactical-combat .tc-dialog-heading [data-dismiss]').click();
      await v.locator('#tactical-combat [data-loadout-toggle]').click();
      assert.match(await v.locator('#tactical-combat [data-loadout-menu]').textContent(),/本場配置已鎖定/);
      assert.equal(await v.locator('#tactical-combat [data-loadout-menu] button').count(),0);
      await v.locator('#tactical-combat [data-loadout-toggle]').click();
      await v.screenshot({path:path.join(output,i?'sparring-b8-landscape.png':'sparring-b8-portrait.png')});
    }
    console.log('B8 geometry and readonly configuration passed');
    assert.equal(await x.locator('#tactical-combat [data-weapon-choice]').count(),1);
    assert.equal(await y.locator('#tactical-combat .tc-rw-outer [data-wheel-action="attack"]').count(),1);
    console.log('B8 opening first question');
    await x.locator('#tactical-combat [data-quiz]').click();
    await x.locator('#tactical-combat [data-choice]').first().waitFor();
    assert.ok(await x.locator('#tactical-combat [data-sparring-vitals]').isVisible());
    assert.ok(await x.evaluate(()=>{const root=document.querySelector('#tactical-combat'),hud=root.querySelector('[data-sparring-vitals]').getBoundingClientRect(),modal=root.querySelector('[data-modal]').getBoundingClientRect();return hud.bottom<=modal.top+2;}));
    assert.match(await x.locator('#tactical-combat [data-question-text]').textContent(),/QA u1/);
    await x.screenshot({path:path.join(output,'sparring-b8-quiz-portrait.png')});
    await y.locator('#tactical-combat [data-quiz]').click();
    await y.locator('#tactical-combat [data-choice]').first().waitFor();
    assert.equal(await y.locator('#tactical-combat [data-question-text]').textContent(),await x.locator('#tactical-combat [data-question-text]').textContent());
    assert.deepEqual(await y.locator('#tactical-combat [data-choice]').allTextContents(),await x.locator('#tactical-combat [data-choice]').allTextContents());
    await y.locator('#tactical-combat [data-modal] .tc-dialog-heading [data-dismiss]').click();
    console.log('Both real viewers received identical common question and ordered options');
    let lostAnswer=0;
    await x.page.route('**/api/sparring/quiz/answer',async route=>{
      const response=await route.fetch();
      if(lostAnswer++===0){await route.fulfill({status:503,contentType:'application/json',body:'{"error":"QA committed answer response lost"}'});return;}
      await route.fulfill({response});
    });
    await x.locator('#tactical-combat [data-choice]').filter({hasText:'3'}).click();
    await x.locator('#tactical-combat [data-qy-verdict="correct"]').waitFor();
    assert.equal(lostAnswer,2);await x.page.unroute('**/api/sparring/quiz/answer');
    console.log('B19 actual browser lost answer response replayed once');
    await y.waitForFunction(()=>document.querySelector('[data-sp-vital="opponent"]').textContent.includes('體力 6/10'));
    assert.equal(await y.locator('#tactical-combat [data-qy-verdict]').count(),0,'peer review remains private');
    await x.locator('#tactical-combat [data-pair-entry="1"] [data-choice]:enabled').first().waitFor();
    await x.locator('#tactical-combat [data-choice]').filter({hasText:'3'}).click();
    await x.locator('#tactical-combat [data-qy-verdict="correct"]').waitFor();
    await x.locator('#tactical-combat [data-modal]').waitFor({state:'hidden'});
    await x.waitForFunction(()=>!document.querySelector('#tactical-combat [data-end]').disabled);
    // Original station handlers remain in use, now backed by B9 commands.
    await x.evaluate(()=>document.querySelector('#tactical-combat [data-weapon-choice]').click());
    assert.equal(await x.locator('#tactical-combat .tc-rw-inner [data-wheel-choice^="manual:"]').count(),1);
    await x.evaluate(()=>document.querySelector('#tactical-combat .tc-rw-outer [data-wheel-action="move-menu"]').click());
    const point=await x.evaluate(()=>{
      const canvas=document.querySelector('#tactical-combat canvas'),r=canvas.getBoundingClientRect(),size=Math.min((r.width-20)/7,(r.height-24)/7);
      return {x:Math.round((r.width-size*7)/2)+2.5*size,y:Math.round((r.height-size*7)/2)+3.5*size};
    });
    await x.locator('#tactical-combat canvas').click({position:point});
    await x.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('體力 9/10'));
    await y.waitForFunction(()=>document.querySelector('[data-sp-vital="opponent"]').textContent.includes('體力 9/10'));
    const stored=db.records.get(rooms.COLLECTIONS.matches+'/'+room.matchId).quiz.board;
    assert.deepEqual([stored.actors[0].x,stored.actors[0].y],[2,3]);
    for(const v of [x,y])await v.waitForFunction(()=>window.__spRendered.some(s=>s.kind==='move'));
    await x.waitForFunction(()=>document.querySelector('#tactical-combat canvas').getAttribute('aria-busy')==='false');
    await x.locator('#tactical-combat [data-close]').click();
    await x.locator('#tactical-combat').waitFor({state:'hidden'});
    assert.equal(await x.locator('#tactical-combat [data-sparring-vitals]').count(),0);
    assert.equal(await x.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[0]),true);
    await x.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('體力 9/10'));
    // QA-only opponent HP fixture, then a real authorized command and result.
    const quiz=require('../sparring-quiz-service.cjs');
    db.records.get(rooms.COLLECTIONS.matches+'/'+room.matchId).quiz.board.actors[1].hp=1;
    const latest=await quiz.state(db,'u1',inputs[0]);
    const terminal=await quiz.command(db,'u1',{...inputs[0],round:latest.round,revision:latest.revision,actionRevision:latest.battle.actionRevision,operationId:'b10-browser-ko',type:'manual',skillId:'wind-slash',x:5,y:3});
    assert.equal(terminal.battle.settlement.winner,'u1');
    await x.locator('#tactical-combat [data-modal] [data-exit]').waitFor();
    assert.match(await x.locator('#tactical-combat [data-modal]').textContent(),/切磋勝利/);
    await y.locator('#tactical-combat [data-modal] [data-exit]').waitFor();
    assert.match(await y.locator('#tactical-combat [data-modal]').textContent(),/切磋落敗/);
    for(const v of [x,y])assert.ok(await v.evaluate(()=>window.__spRendered.some(s=>s.kind==='cast'&&s.skill==='wind-slash')),'both viewers must actually render the committed skill before settlement');
    await x.evaluate(()=>window.addEventListener('xiuxian:sparring-return-lobby',()=>window.__sparringReturned=true,{once:true}));
    await x.locator('#tactical-combat [data-modal] [data-exit]').click();
    await x.waitForFunction(()=>window.__sparringReturned===true);
    assert.equal((await run('u1','status')).room,null);
    assert.equal((await run('u2','status')).room.status,'finished');
    // Reopening emulates reconnect; the terminal modal intentionally disables
    // the background close button while a result is displayed.
    assert.equal(await y.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[1]),true);
    await y.locator('#tactical-combat [data-modal] [data-exit]').waitFor();
    await y.locator('#tactical-combat [data-modal] [data-exit]').click();
    await y.locator('#tactical-combat').waitFor({state:'hidden'});
    assert.equal((await run('u2','status')).room,null);
    assert.equal(db.records.get(rooms.COLLECTIONS.rooms+'/'+room.id).status,'closed');
    console.log('B10 server settlement, winner and loser UI, independent lobby return and terminal reconnect passed');
    assert.equal(await y.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[1]),true);
    await y.evaluate(()=>{sessionStorage.testUid='u3';window.dispatchEvent(new Event('xiuxian:sparring-auth-changed'));});
    await y.locator('#tactical-combat').waitFor({state:'hidden'});
    console.log('B8 portrait and landscape shared controls, readonly weapons, dual vitals, quiz overlay and resume passed.');
  }finally{
    await x.page.close();await y.page.close();
    await run('u1','leave',{roomId:r.id,seatId:r.seatId});
  }
};
