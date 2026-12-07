'use strict';
module.exports=async function({make,db,rooms,assert,path,output}){
  let serial=0;const run=(uid,action,data={})=>rooms.perform(db,uid,{action,...(action==='status'?{}:{operationId:'b16-browser-'+(++serial)}),...data});
  db.records.delete('tacticalManuals/u1');db.records.delete('tacticalManuals/u2');
  const a=(await run('u1','create',{settings:{battleMode:'realtime',powerMode:'fair'}})).room;
  const b=(await run('u2','join',{code:a.code})).room;
  for(const uid of ['u1','u2']){const r=(await run(uid,'status')).room;await run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});}
  const r=(await run('u1','status')).room,room=(await run('u1','start',{roomId:r.id,seatId:r.seatId,expectedRevision:r.revision})).room;
  const x=await make('u1',{width:360,height:640}),y=await make('u2',{width:1280,height:720});
  const inputs=[{matchId:room.matchId,seatId:r.seatId,battleMode:'realtime'},{matchId:room.matchId,seatId:b.seatId,battleMode:'realtime'}];
  const root='#tactical-combat',stored=()=>db.records.get(rooms.COLLECTIONS.matches+'/'+room.matchId);
  async function tile(v,x,y){
    const point=await v.evaluate(({x,y})=>{const c=document.querySelector('#tactical-combat canvas'),r=c.getBoundingClientRect(),size=Math.min((r.width-20)/7,(r.height-24)/7);return {x:Math.round((r.width-size*7)/2)+(x+.5)*size,y:Math.round((r.height-size*7)/2)+(y+.5)*size};},{x,y});
    await v.locator(root+' canvas').click({position:point});
  }
  try{
    for(const v of [x,y])await v.evaluate(async()=>{
      // Observe the actual renderer module used by the entry point, not a stale
        // query-string version (ES modules with different URLs have different prototypes).
        const entry=new URL('/cultivation/tactical-combat.js',location.origin);
        const source=await (await fetch(entry)).text();
        const specifier=source.match(/from\s+['"](\.\/tactical-renderer\.js(?:\?[^'"]*)?)['"]/)?.[1];
        if(!specifier)throw Error('Cannot resolve the live tactical renderer import');
        const {TacticalRenderer}=await import(new URL(specifier,entry).href);
      const draw=TacticalRenderer.prototype.drawEffect,audio=window.QAGameAudio;
      window.__spFeedback={sounds:[],flash:false};
      window.QAGameAudio={...audio,preload:audio?.preload?.bind(audio)||(()=>{}),play(id,options){window.__spFeedback.sounds.push(id);return audio?.play?.(id,options);}};
      TacticalRenderer.prototype.drawEffect=function(...args){
        if(this.state?.sparringRealtime){
          const now=performance.now();
          if(this.state.actors.some(a=>globalThis.QATacticalAnimation.realtimeHitFlash(this.realtimeScenes||[],a.uid,now)>0))window.__spFeedback.flash=true;
        }
        return draw.apply(this,args);
      };
    });
    for(const [i,v] of [x,y].entries()){
      assert.equal(await v.evaluate(async input=>{window.QA_SPARRING_PUBLIC_ENABLED=true;return window.openTacticalCombat('sparring-preview',input);},inputs[i]),true);
      await v.locator(root+' canvas').waitFor();
      assert.equal(await v.locator(root+' [data-quiz]').isVisible(),false);assert.equal(await v.locator(root+' [data-end]').isVisible(),false);
      assert.match(await v.locator(root+' [data-turn]').textContent(),/即時切磋/);
      await v.locator(root+' [data-realtime-energy]').waitFor();
      await v.waitForFunction(()=>document.querySelector('#tactical-combat [data-wheel-action="attack"]')!==null);
      await v.screenshot({path:path.join(output,'sparring-b16-'+i+'.png')});
    }
    await Promise.all([tile(x,2,3),tile(y,4,3)]);
    for(let i=0;i<30&&stored().realtime.actors.some((a,i)=>a.x!==[2,4][i]);i++)await new Promise(r=>setTimeout(r,100));
    assert.deepEqual(stored().realtime.actors.map(a=>a.x),[2,4]);
    // A committed move can reach the fixture before its HTTP response has
    // unlocked the attack rail. Wait for the actual interactive UI as a user
    // would, instead of clicking a still-disabled action programmatically.
    await x.waitForFunction(()=>!document.querySelector('.tc-rw-outer [data-wheel-action="attack"]').disabled);
    const attempts=[];
    await x.page.route('**/api/sparring/realtime/attack',async route=>{
      attempts.push(route.request().postDataJSON().operationId);
      if(attempts.length===1){await route.fetch();await route.fulfill({status:503,contentType:'application/json',body:'{"error":"QA committed attack response lost"}'});return;}
      if(attempts.length===2){await route.abort('internetdisconnected');return;}
      await route.fulfill({response:await route.fetch()});
    });
    await x.evaluate(()=>document.querySelector('.tc-rw-outer [data-wheel-action="attack"]').click());
    await tile(x,4,3);
    await y.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('1,600 / 2,000'));
    for(const v of [x,y])await v.waitForFunction(()=>window.__spFeedback.flash&&window.__spFeedback.sounds.includes('combat-impact'));
    console.log('Realtime duel shares trial hit flash and combat-impact audio on both viewers');
    await x.locator(root+' [data-close]').click();await x.locator(root).waitFor({state:'hidden'});
    assert.equal(await x.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[0]),true);
    await x.waitForFunction(()=>document.querySelector('[data-sp-vital="opponent"]').textContent.includes('1,600 / 2,000'));
    for(let i=0;i<40&&attempts.length<3;i++)await new Promise(r=>setTimeout(r,100));
    assert.ok(attempts.length>=3);assert.equal(new Set(attempts).size,1);
    assert.equal(stored().realtime.events.filter(e=>e.type==='attack-intent').length,1);
    await x.page.unroute('**/api/sparring/realtime/attack');
    console.log('B19 actual browser lost attack, offline retry, close/reopen and same receipt passed');
    const V=require('../sparring-realtime-service.cjs'),m=stored();
    await V.state(db,'u1',{matchId:room.matchId,seatId:r.seatId},{clock:()=>m.realtime.deadlineMs});
    await x.locator(root+' [data-modal] [data-exit]').waitFor();
    await y.locator(root+' [data-modal] [data-exit]').waitFor();
    assert.match(await x.locator(root+' [data-modal]').textContent(),/切磋勝利/);
    assert.match(await y.locator(root+' [data-modal]').textContent(),/切磋落敗/);
    // Mount the same private lobby transport used in production previews.
    for(const v of [x,y])await v.evaluate(async()=>{
      const {mountSparringPreview}=await import('/cultivation/sparring-lobby.js');
      const {requestRoom,currentSparringUid,subscribeRoom}=await import('/cultivation/sparring-room-client.js');
      if(!document.querySelector('#page-gameplay .gameplay-entries')){const section=document.createElement('section');section.id='page-gameplay';section.innerHTML='<div class="gameplay-entries"></div>';document.body.append(section);}
      mountSparringPreview(document,{roomService:requestRoom,currentUid:currentSparringUid,subscribeRoom,openBattle:input=>window.openTacticalCombat('sparring-preview',input)});
    });
    for(const v of [x,y])await v.locator(root+' [data-modal] [data-sparring-rematch]').click();
    const lobby='#sparring-lobby';
    await x.locator(lobby+' [data-sp="rematch-offer"]').waitFor();
    // Assert physical reachability inside the clipped stage, not just visibility.
    for(const v of [x,y]){
      const offer=v.locator(lobby+' [data-sp="rematch-offer"]');
      await offer.waitFor({state:'visible'});
      await offer.scrollIntoViewIfNeeded();
      const geometry=await offer.evaluate(button=>{
        const panel=button.closest('#sparring-lobby'),scroller=panel.querySelector('.sp-content');
        const r=button.getBoundingClientRect(),s=scroller.getBoundingClientRect();
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return {inside:r.top>=s.top-1&&r.bottom<=s.bottom+1&&r.top>=0&&r.bottom<=innerHeight+1,
          hit:hit===button||button.contains(hit),scrollable:getComputedStyle(scroller).overflowY==='auto'};
      });
      assert.deepEqual(geometry,{inside:true,hit:true,scrollable:true},'rematch control must be physically reachable in stage');
      await v.screenshot({path:path.join(output,'sparring-b18-rematch-'+(v===x?'portrait':'landscape')+'.png')});
    }
    await x.locator(lobby+' [data-sp="rematch-offer"]').click();
    await y.locator(lobby+' [data-sp="rematch-decline"]').click();
    await x.locator(lobby+' [data-sp="rematch-offer"]').waitFor();
    await x.locator(lobby+' [data-sp="rematch-offer"]').click();
    await y.locator(lobby+' [data-sp="rematch-accept"]').click();
    const fresh=(await run('u2','status')).room;
    // UI mutation response is asynchronous; wait for server-confirmed new ID.
    let newRoom=fresh;for(let i=0;i<40&&newRoom.matchId===room.matchId;i++){await new Promise(r=>setTimeout(r,100));newRoom=(await run('u2','status')).room;}
    assert.notEqual(newRoom.matchId,room.matchId);
    for(const v of [x,y]){
      await v.locator(lobby+' [data-sp="battle-preview"]').waitFor();
      await v.locator(lobby+' [data-sp="refresh-room"]').click();
      await v.waitForFunction(()=>!document.querySelector('#sparring-lobby [data-sp="refresh-room"]').disabled);
      await v.locator(lobby+' [data-sp="battle-preview"]').click();
      await v.locator(root+' canvas').waitFor();
      await v.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('2,000 / 2,000'));
    }
    const freshMatch=db.records.get(rooms.COLLECTIONS.matches+'/'+newRoom.matchId);
    assert.deepEqual(freshMatch.realtime.actors.map(a=>[a.hp,a.stamina,a.shield]),[[2000,10,0],[2000,10,0]]);
    await V.state(db,'u2',{matchId:newRoom.matchId,seatId:newRoom.seatId},{clock:()=>freshMatch.realtime.deadlineMs});
    for(const v of [x,y]){await v.locator(root+' [data-modal] [data-exit]').waitFor();assert.match(await v.locator(root+' [data-modal]').textContent(),/平分秋色/);await v.locator(root+' [data-modal] [data-exit]').click();}
    console.log('B18 browser mutual rematch, decline, fresh match, draw and return passed');
    await x.locator(root).waitFor({state:'hidden'});await y.locator(root).waitFor({state:'hidden'});
    console.log('B16 real browser realtime move/attack, dual HUD, reconnect and settlement passed');
    // Use the same authenticated room endpoint and actual lobby DOM in each browser.
    for(const [v,outcome] of [[x,'win'],[y,'loss']]){
      await v.evaluate(async()=>{
        const {mountSparringPreview}=await import('/cultivation/sparring-lobby.js');
        const {requestRoom,currentSparringUid}=await import('/cultivation/sparring-room-client.js');
        if(!document.querySelector('#page-gameplay .gameplay-entries')){const section=document.createElement('section');section.id='page-gameplay';section.innerHTML='<div class="gameplay-entries"></div>';document.body.append(section);}
        const controller=mountSparringPreview(document,{roomService:requestRoom,currentUid:currentSparringUid});
        controller.open();
      });
      await v.locator('#sparring-lobby [data-sp-tab="history"]').click();
      await v.locator('#sparring-lobby [data-sp-outcome="'+outcome+'"]').first().waitFor();
      assert.match(await v.locator('#sparring-lobby [data-sp-history]').textContent(),/即時制/);
      await v.locator('#sparring-lobby [data-sp="close"]').click();
    }
    console.log('B17 real browser private history winner/loser passed');
  }finally{await x.page.close();await y.page.close();for(const uid of ['u1','u2']){const current=(await run(uid,'status')).room;if(current)await run(uid,'leave',{roomId:current.id,seatId:current.seatId});}}
};
