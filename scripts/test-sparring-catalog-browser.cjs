'use strict';
// B20: real dual-browser renderer acceptance of the current weapon catalog.
// Commands go through the real isolated service; both clients independently
// receive committed effects through the existing authenticated state endpoint.
// No fake response events, renderer stubs, production data or release changes.
module.exports=async function({make,db,rooms,assert,path,output,bowCandidate=false}){
  const M=require('../public/cultivation/manual-rules.js');
  const T=require('../sparring-realtime-rules.cjs'),V=require('../sparring-realtime-service.cjs');
  const {database}=require('../tests/helpers/tactical-db.cjs');
  const baseline=structuredClone([...db.records]);
  const root='#tactical-combat';
  const x=await make('u1',{width:360,height:640}),y=await make('u2',{width:1280,height:720});
  let serial=0,verified=0;
  const op=()=> 'b20-browser-'+(++serial);
  const run=(uid,action,data={})=>rooms.perform(db,uid,{action,...(action==='status'?{}:{operationId:op()}),...data});
  try{
    const books=M.BOOKS.filter(b=>bowCandidate?b.school==='bow':b.school!=='bow');
    assert.equal(M.BOOKS.length,12+(M.RELEASE_BOW_WEAPONS?6:0));assert.equal(books.flatMap(b=>b.skills).length,bowCandidate?18:36);
    for(const v of [x,y])await v.evaluate(async()=>{
      // Observe the actual renderer module used by the entry point, not a stale
        // query-string version (ES modules with different URLs have different prototypes).
        const entry=new URL('/cultivation/tactical-combat.js',location.origin);
        const source=await (await fetch(entry)).text();
        const specifier=source.match(/from\s+['"](\.\/tactical-renderer\.js(?:\?[^'"]*)?)['"]/)?.[1];
        if(!specifier)throw Error('Cannot resolve the live tactical renderer import');
        const {TacticalRenderer}=await import(new URL(specifier,entry).href);
      const original=TacticalRenderer.prototype.drawEffect;
      window.__spB20Draws=[];
      TacticalRenderer.prototype.drawEffect=function(scene,...args){
        const result=original.call(this,scene,...args);
        if(this.state?.sparringRealtime&&(scene.skill||scene.visualSkill)){
          const key=[this.state.id,scene.skill||scene.visualSkill];
          if(!window.__spB20Draws.some(a=>a[0]===key[0]&&a[1]===key[1]))window.__spB20Draws.push(key);
        }
        return result;
      };
    });
    for(const book of books)for(const sk of book.skills){
      if(verified===(bowCandidate?9:18))await x.setViewportSize({width:667,height:375});
      db.records.clear();
      for(const [k,v] of database().records)db.records.set(k,v);
      db.records.set('tacticalManuals/u1',{weaponIds:[book.id,null],books:{[book.id]:{exp:M.totalExpForLevel(20)}}});
      const a=(await run('u1','create',{settings:{battleMode:'realtime',powerMode:'fair'}})).room;
      const b=(await run('u2','join',{code:a.code})).room;
      for(const uid of ['u1','u2']){
        const r=(await run(uid,'status')).room;
        await run(uid,'ready',{roomId:r.id,seatId:r.seatId,settingsVersion:r.settingsVersion,readyVersion:r.readyVersion,ready:true});
      }
      const host=(await run('u1','status')).room;
      const room=(await run('u1','start',{roomId:host.id,seatId:host.seatId,expectedRevision:host.revision})).room;
      const inputs=[{matchId:room.matchId,seatId:host.seatId,battleMode:'realtime'},{matchId:room.matchId,seatId:b.seatId,battleMode:'realtime'}];
      const input={matchId:room.matchId,seatId:host.seatId};
      const before=structuredClone([...db.records].filter(([k])=>!k.startsWith('sparring')));
      const cast=async(id,x,y,first)=>{
        const state=await V.state(db,'u1',input);
        const body={...input,operationId:op(),skillId:id,x,y,expectedPositionRevision:state.actors[0].positionRevision,...(first?{first}:{})};
        const response=await V.attack(db,'u1',body);
        // Flush an accepted simultaneous direct hit on the original clock.
        if(response.state.pendingAttack)await new Promise(r=>setTimeout(r,120));
        const stateAfter=await V.state(db,'u1',input);
        return {body,response,stateAfter};
      };
      // Identical real prerequisite casts to B15; no fake objects.
      if(['weave-thread','weave-domain'].includes(sk.id))await cast('weave-mark',1,2);
      if(sk.id==='weave-domain')await cast('weave-mark',1,4);
      if(sk.id==='mirror-swap')await cast('mirror-summon',1,2);
      if(['time-double','time-union'].includes(sk.id))await cast('time-slash',1,2);
      if(sk.id==='gravity-crash')await cast('gravity-core',1,2);
      if(sk.id==='bow-star-core')await cast('bow-star-side',3,2);
      // Each browser mounts the same pre-cast authoritative snapshot first.
      await Promise.all([x,y].map(async(v,i)=>{
        assert.equal(await v.evaluate(async input=>{window.QA_SPARRING_PUBLIC_ENABLED=true;return window.openTacticalCombat('sparring-preview',input);},inputs[i]),true);
        await v.locator(root+' canvas').waitFor();
        await v.locator(root+' [data-sparring-vitals]').waitFor();
      }));
      let chosen=null;
      if(sk.id==='weave-thread')chosen={x:1,y:2,first:{x:1,y:3}};
      else{
        const v=await V.state(db,'u1',input),m=db.records.get(rooms.COLLECTIONS.matches+'/'+room.matchId);
        for(let yy=0;yy<v.height&&!chosen;yy++)for(let xx=0;xx<v.width&&!chosen;xx++){
          try{
            const now=Date.now(),res=T.attack(m,'u1',{x:xx,y:yy,skillId:sk.id,expectedPositionRevision:v.actors[0].positionRevision},now);
            if(res.next){T.view({...m,status:res.next.phase,realtime:res.next},'u1',now);chosen={x:xx,y:yy};}
          }catch(e){if(e.status!==409)throw e;}
        }
      }
      assert.ok(chosen,'no legal cast for '+sk.id);
      const {body,response,stateAfter}=await cast(sk.id,chosen.x,chosen.y,chosen.first);
      assert.equal(response.operation.skillId,sk.id);
      assert.ok(stateAfter.visualEvents.some(e=>e.skill===sk.id&&e.animation),'missing committed animation: '+sk.id);
      await Promise.all([x,y].map(v=>v.waitForFunction(({matchId,skill})=>window.__spB20Draws.some(a=>a[0]===matchId&&a[1]===skill),{matchId:room.matchId,skill:sk.id},{timeout:10000})));
      if(sk.id==='dragon-roar')for(const v of [x,y]){
        const aura=v.locator(root+' [data-focus-uid="u1"]');
        await aura.waitFor({state:'visible'});
        assert.match(await aura.textContent(),/蓄勢 \d+ 秒/);
        assert.doesNotMatch(await aura.getAttribute('title'),/回合/);
      }
      const replay=await V.attack(db,'u1',body);
      assert.equal(replay.replayed,true);
      assert.deepEqual(replay.operation,response.operation);
      assert.deepEqual([...db.records].filter(([k])=>!k.startsWith('sparring')),before);
      if(verified%9===0)await x.screenshot({path:path.join(output,'sparring-b20-'+sk.id+'.png')});
      console.log('B20 dual browser rendered '+book.id+'/'+sk.id);
      verified++;
      await Promise.all([x,y].map(async v=>{
        await v.evaluate(()=>document.querySelector('#tactical-combat [data-close]').click());
        await v.locator(root).waitFor({state:'hidden'});
      }));
    }
    assert.equal(verified,bowCandidate?18:36);
    console.log('B20 real dual-browser '+verified+'/'+verified+' rendered; phone portrait/landscape and desktop');
  }finally{
    await x.page.context().close();await y.page.context().close();
    db.records.clear();for(const [k,v] of baseline)db.records.set(k,v);
  }
};
