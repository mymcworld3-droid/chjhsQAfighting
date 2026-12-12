'use strict';
// Fresh no-weapon accounts: real preview lobby -> real API -> actual battle UI
// -> independent settlement -> history. The harness does not create production
// accounts or pretend to cover the full registration/tutorial workflow.
module.exports=async function({make,db,rooms,assert,path,output}){
  const {database}=require('../tests/helpers/tactical-db.cjs'),V=require('../sparring-realtime-service.cjs');
  const baseline=structuredClone([...db.records]),root='#tactical-combat',lobby='#sparring-lobby';
  db.records.clear();for(const [k,v] of database({totalScore:0}).records)db.records.set(k,v);
  for(const uid of ['u1','u2'])delete db.records.get('users/'+uid).cultivationTraining;
  const permanent=structuredClone([...db.records]);
  const x=await make('u1',{width:393,height:852}),y=await make('u2',{width:667,height:375});
  const roomStatus=uid=>rooms.perform(db,uid,{action:'status'});
  async function tile(v,x,y){
    // Use measured iframe dimensions instead of the stage's nominal scale.
    // Landscape/mobile can have different visual and layout viewport widths.
    const point=await v.evaluate(({x,y})=>{const c=document.querySelector('#tactical-combat canvas'),r=c.getBoundingClientRect(),size=Math.min((r.width-20)/7,(r.height-24)/7);return {x:r.left+Math.round((r.width-size*7)/2)+(x+.5)*size,y:r.top+Math.round((r.height-size*7)/2)+(y+.5)*size,width:innerWidth,height:innerHeight};},{x,y});
    const frame=await v.page.locator('#game-frame').boundingBox();
    assert.ok(frame&&point.width>0&&point.height>0);
    await v.page.mouse.click(frame.x+point.x*frame.width/point.width,frame.y+point.y*frame.height/point.height);
  }
  try{
    for(const v of [x,y]){
      await v.evaluate(async()=>{
        window.__testPlayer={displayName:'初入仙途',stats:{totalScore:0}};
        window.QA_SPARRING_PUBLIC_ENABLED=true;
        const {mountSparringPreview}=await import('/cultivation/sparring-lobby.js');
        const {requestRoom,currentSparringUid,subscribeRoom}=await import('/cultivation/sparring-room-client.js');
        const section=document.createElement('section');section.id='page-gameplay';section.innerHTML='<div class="gameplay-entries"></div>';document.body.append(section);
        mountSparringPreview(document,{roomService:requestRoom,currentUid:currentSparringUid,subscribeRoom,openBattle:input=>window.openTacticalCombat('sparring-preview',input),pilot:false,fairOnly:true});
      });
      await v.locator('#gameplay-sparring-entry').click();
      await v.locator(lobby+' [data-sp="create"]:enabled').waitFor();
    }
    await x.locator(lobby+' [data-sp="create"]').click();
    await x.locator(lobby+' select[name="battleMode"]').selectOption('realtime');
    await x.locator(lobby+' [data-sp-settings] button[type="submit"]').click();
    await x.locator(lobby+' [data-sp-view="room"]').waitFor();
    const code=await x.locator(lobby+' [data-sp-room-code]').textContent();
    await y.locator(lobby+' #sp-code').fill(code);
    await y.locator(lobby+' [data-sp-join] button').click();
    await y.locator(lobby+' [data-sp-view="room"]').waitFor();
    await x.waitForFunction(()=>document.querySelector('#sparring-lobby [data-sp-count]').textContent==='2/2');
    for(const v of [x,y]){
      await v.locator(lobby+' [data-sp="ready"]').click();
      await v.waitForFunction(()=>document.querySelector('#sparring-lobby [data-sp="ready"]').textContent==='取消準備');
    }
    await x.locator(lobby+' [data-sp="start"]:enabled').click();
    for(const v of [x,y]){
      await v.locator(root+' canvas').waitFor();
      assert.equal(await v.locator(lobby).isVisible(),false,'realtime start enters the battle for both seats');
      await v.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('2,000 / 2,000'));
    }
    const a=(await roomStatus('u1')).room,b=(await roomStatus('u2')).room;
    const stored=()=>db.records.get(rooms.COLLECTIONS.matches+'/'+a.matchId);
    assert.ok(stored().powerSnapshots.every(p=>p.actor.manualSkills.length===0));
    await Promise.all([tile(x,2,3),tile(y,4,3)]);
    for(let i=0;i<30&&stored().realtime.actors.some((a,i)=>a.x!==[2,4][i]);i++)await new Promise(r=>setTimeout(r,100));
    assert.deepEqual(stored().realtime.actors.map(a=>a.x),[2,4]);
    // The shared server can commit both moves before the two independent
    // browsers have consumed the replies. Wait for an acknowledged revision
    // in the attacker before selecting the attack; position updates clear selection.
    const moveRevision=stored().revision;
    await x.page.waitForRequest(req=>{
      if(!req.url().endsWith('/api/sparring/realtime/state')||req.method()!=='POST')return false;
      const body=req.postDataJSON();return body.matchId===a.matchId&&Number.isSafeInteger(body.knownRevision)&&body.knownRevision>=moveRevision;
    });
    await x.waitForFunction(matchId=>!sessionStorage.getItem('qa-sparring-pending:u1:'+matchId),a.matchId);
    const attackReply=x.page.waitForResponse(res=>res.url().endsWith('/api/sparring/realtime/attack')&&res.request().method()==='POST');
    await x.evaluate(()=>document.querySelector('.tc-rw-outer [data-wheel-action="attack"]').click());
    await tile(x,4,3);
    const reply=await attackReply;assert.equal(reply.ok(),true,await reply.text());
    await y.waitForFunction(()=>document.querySelector('[data-sp-vital="self"]').textContent.includes('1,600 / 2,000'));
    await x.screenshot({path:path.join(output,'sparring-b20-newbie-portrait.png')});
    await y.screenshot({path:path.join(output,'sparring-b20-newbie-landscape.png')});
    await V.state(db,'u1',{matchId:a.matchId,seatId:a.seatId},{clock:()=>stored().realtime.deadlineMs});
    for(const [v,label,outcome] of [[x,'切磋勝利','win'],[y,'切磋落敗','loss']]){
      await v.locator(root+' [data-modal] [data-exit]').waitFor();
      assert.ok((await v.locator(root+' [data-modal]').textContent()).includes(label));
      await v.locator(root+' [data-modal] [data-exit]').click();
      await v.locator(root).waitFor({state:'hidden'});
      await v.locator(lobby+' [data-sp-tab="history"]').click();
      await v.locator(lobby+' [data-sp-outcome="'+outcome+'"]').waitFor();
    }
    const analytics=[...db.records].filter(([k])=>k.startsWith('playerAnalyticsEvents/'));
    assert.equal(analytics.length,2,'one verified battle event per participant');
    assert.deepEqual(analytics.map(([,e])=>[e.uid,e.type,e.mode,e.outcome]).sort(),[['u1','verified_battle','sparring','win'],['u2','verified_battle','sparring','loss']]);
    assert.deepEqual([...db.records].filter(([k])=>!k.startsWith('sparring')&&!k.startsWith('playerAnalyticsEvents/')),permanent);
    console.log('B20 zero-score no-weapon novice preview: lobby, join, ready, combat, win/loss, return and history passed on two mobile orientations');
  }finally{
    await x.page.context().close();await y.page.context().close();
    db.records.clear();for(const [k,v] of baseline)db.records.set(k,v);
  }
};
