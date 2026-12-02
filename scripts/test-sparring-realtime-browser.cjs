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
    await x.evaluate(()=>document.querySelector('.tc-rw-outer [data-wheel-action="attack"]').click());
    await tile(x,4,3);
    await y.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('1,600 / 2,000'));
    await x.locator(root+' [data-close]').click();await x.locator(root).waitFor({state:'hidden'});
    assert.equal(await x.evaluate(input=>window.openTacticalCombat('sparring-preview',input),inputs[0]),true);
    await x.waitForFunction(()=>document.querySelector('[data-sp-vital="opponent"]').textContent.includes('1,600 / 2,000'));
    const V=require('../sparring-realtime-service.cjs'),m=stored();
    await V.state(db,'u1',{matchId:room.matchId,seatId:r.seatId},{clock:()=>m.realtime.deadlineMs});
    await x.locator(root+' [data-modal] [data-exit]').waitFor();
    await y.locator(root+' [data-modal] [data-exit]').waitFor();
    assert.match(await x.locator(root+' [data-modal]').textContent(),/切磋勝利/);
    assert.match(await y.locator(root+' [data-modal]').textContent(),/切磋落敗/);
    await x.locator(root+' [data-modal] [data-exit]').click();await y.locator(root+' [data-modal] [data-exit]').click();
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
  }finally{await x.page.close();await y.page.close();await run('u1','leave',{roomId:r.id,seatId:r.seatId});await run('u2','leave',{roomId:r.id,seatId:b.seatId});}
};
