'use strict';
// Full production bootstrap and shared game socket; only Auth/AI are fixtures.
const assert=require('node:assert/strict');
const {VERSION:readingVersion}=require('../public/cultivation/reading-scope.js');
const {createFixture,soloBufferEntry}=require('../tests/helpers/sparring-flow-fixture.cjs');
async function main(){
  const f=await createFixture(),contexts=[],errors=[],messages=[];
  const aProfile=f.db.doc('users/u1');
  await aProfile.set({...((await aProfile.get()).data()),storyProgressV1:{gender:'female'}});
  await f.db.doc('tacticalManuals/u1').set({version:3,weaponIds:['sword-wind','body-rock'],books:{'sword-wind':{exp:0},'body-rock':{exp:0}}});
  await f.db.doc('tacticalManuals/u2').set({version:3,weaponIds:['sword-flight',null],books:{'sword-flight':{exp:0}}});
  await new Promise(resolve=>f.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+f.server.address().port;
  const browser=await require('playwright').chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.TACTICAL_CHROMIUM?{executablePath:process.env.TACTICAL_CHROMIUM}:{})});
  try{
    async function player(uid,viewport){
      const context=await browser.newContext({viewport});contexts.push(context);
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      page.on('websocket',ws=>ws.on('framesent',packet=>{try{const p=JSON.parse(packet.payload);if(p.type==='request')messages.push(p.method);}catch(_){}}));
      const scope=JSON.stringify({mode:'focused',focusedGenerationVersion:'focused-generation-v2-phase1',source:'',units:[{path:'數學/國中一年級/整數',detail:'',topics:[]}],level:'國中一年級',weakSubjects:'',exclusionRevision:'',language:'zh-TW',readingVersion});
      await page.addInitScript(({uid,scope,entry})=>{
        if(location.pathname==='/app.html')localStorage.setItem('xiuxian:solo-unanswered:v1',JSON.stringify({version:2,uid,scope,active:null,queue:[entry],history:[]}));
      },{uid,scope,entry:soloBufferEntry(uid)});
      await page.goto(base+'/?qa=1&testUser='+uid);
      const frame=page.frameLocator('#game-frame');
      await frame.getByRole('dialog',{name:'青雲問道'}).getByRole('button',{name:'踏入青雲',exact:true}).click({timeout:30000});
      await frame.locator('#page-home.active-page').waitFor({timeout:60000});
      await frame.locator('#game-startup-gate').waitFor({state:'detached',timeout:60000});
      await frame.locator('#sp-invite-popup').waitFor({state:'attached',timeout:15000});
      assert.equal(await frame.locator('#gameplay-sparring-entry[data-sp-launcher]').count(),0,'authorization must complete after full startup without a retry');
      const count=await frame.locator('body').evaluate(body=>body.ownerDocument.defaultView.QASoloQuestionQueue.sparringBuffer().length);
      assert.equal(count,1,'actual browser solo queue must contain one signed question');
      return {page,frame,at:s=>frame.locator(s)};
    }
    const a=await player('u1',{width:393,height:852}),b=await player('u2',{width:1280,height:720});
    await a.at('[data-sect-destination="explore"]').click();await a.at('#gameplay-sparring-entry').click();
    await a.at('[data-sp="create"]:enabled').click();await a.at('[data-sp-settings] button[type="submit"]').click();
    await a.at('[data-sp="room-friends"]:visible').click();await a.at('[data-sp="invite-friend"]').click();
    await b.at('#sp-invite-popup[open] [data-invite="accept"]').click();
    await a.at('[data-sp-tab="lobby"]').click();
    for(const [p,gender,firstArt,gearCount] of [[a,'female','sword-wind',2],[b,'male','sword-flight',1]]){
      const self=p.at('.sp-duelist[data-self="true"]'),other=p.at('.sp-duelist[data-self="false"]');
      await self.locator('.sp-duelist-portrait').waitFor();
      assert.ok((await self.locator('.sp-duelist-portrait').getAttribute('src')).endsWith('player-'+gender+'-determined.png'));
      assert.equal(await self.locator('.sp-duelist-weapon').count(),gearCount);
      assert.equal(await self.locator('.sp-duelist-weapon img').first().getAttribute('src'),'/assets/weapons/'+firstArt+'-hd.webp');
      await other.locator('.sp-duelist-portrait').waitFor();
      assert.equal(await other.locator('.sp-duelist-weapon').count(),3-gearCount);
      await p.at('#sparring-lobby').evaluate(root=>Promise.all([...root.querySelectorAll('.sp-duelist img')].map(img=>img.decode())));
    }
    for(const p of [a,b]){await p.at('[data-sp="ready"]:enabled').click();await p.at('[data-sp="ready"]').filter({hasText:'取消準備'}).waitFor();}
    for(const uid of ['u1','u2']){
      const saved=(await f.db.doc('sparringQuestionBuffers/'+uid).get()).data();
      assert.equal(saved?.items?.length,1,'ready uploads the actual player buffer');
      assert.equal(saved.items[0].q,soloBufferEntry(uid).data.q);
    }
    await a.at('[data-sp="start"]:enabled').click();
    for(const p of [a,b]){
      await p.at('#tactical-combat:not([hidden]) canvas').waitFor();
      assert.equal(await p.at('#sparring-lobby').isVisible(),false,'confirmed start automatically closes both lobbies');
    }
    // Hold both players on question one until the shared next slot is stored.
    // This verifies actual background preparation, not just faster auto-next.
    const roomForPreload=(await f.rooms.perform(f.db,'u1',{action:'status'})).room;
    for(let i=0;i<100;i++){
      const snap=await f.db.doc(f.rooms.COLLECTIONS.matches+'/'+roomForPreload.matchId).get();
      if(snap.data()?.quiz?.sharedQuestions?.questions?.[1])break;
      await new Promise(r=>setTimeout(r,50));
    }
    const preloaded=(await f.db.doc(f.rooms.COLLECTIONS.matches+'/'+roomForPreload.matchId).get()).data().quiz;
    assert.ok(preloaded.sharedQuestions.questions[1],'second shared slot must be ready before either answer');
    assert.ok(preloaded.players.every(p=>p.answered===0));
    assert.equal(f.generated,0);
    console.log('Second shared question preloaded from both signed browser buffers; zero AI generation.');
    const questions=[];
    for(let slot=0;slot<2;slot++){
      for(const p of [a,b]){
        await p.at('#tactical-combat [data-pair-entry="'+slot+'"] [data-choice]:enabled').first().waitFor();
        assert.equal(await p.at('#tactical-combat .tc-sparring-quiz').count(),1);
        if(slot===0){
          // Compare the actual trial DOM's effective CSS, including later theme
          // overrides; do not assert the historical parchment palette.
          const styles=await p.at('#tactical-combat .tc-sparring-quiz').evaluate(view=>{
            const d=view.ownerDocument,read=(node,props)=>Object.fromEntries(props.map(key=>[key,getComputedStyle(node)[key]]));
            const trial=d.querySelector('#page-quiz .quiz-main-column > .glass-panel:first-child');
            const card=view.querySelector('.tc-question-sheet');
            const cardKeys=['backgroundColor','backgroundImage','borderRadius','borderLeftColor','borderLeftWidth','boxShadow'];
            const textKeys=['color'];
            return {trial:read(trial,cardKeys),sparring:read(card,cardKeys),
              trialInk:read(d.querySelector('#question-text'),textKeys),sparringInk:read(view.querySelector('[data-qy-stem]'),textKeys)};
          });
          assert.deepEqual(styles.sparring,styles.trial,JSON.stringify(styles));
          assert.deepEqual(styles.sparringInk,styles.trialInk,JSON.stringify(styles));
        }
      }
      assert.equal(await a.at('[data-question-text]').textContent(),await b.at('[data-question-text]').textContent());
      assert.deepEqual(await a.at('[data-choice]').allTextContents(),await b.at('[data-choice]').allTextContents());
      questions.push(await a.at('[data-question-text]').textContent());
      for(const p of [a,b]){await p.at('[data-choice]').filter({hasText:'3'}).click();await p.at('[data-qy-verdict="correct"]').waitFor();}
    }
    assert.deepEqual(new Set(questions.map(q=>q.trim())),new Set(['u1','u2'].map(uid=>soloBufferEntry(uid).data.q)));
    assert.equal(f.generated,0,'both slots use the combined browser buffers');
    for(const p of [a,b])await p.at('#tactical-combat [data-modal]').waitFor({state:'hidden'});
    // Exercise the actual next-round transition without pressing charge or
    // injecting the next quiz. Both players complete their action windows.
    await a.at('#tactical-combat [data-end]:enabled').click();
    await b.at('#tactical-combat [data-end]:enabled').click();
    const secondRound=[];
    for(let slot=0;slot<2;slot++){
      for(const p of [a,b])try{
        await p.at('#tactical-combat [data-pair-entry="'+slot+'"] [data-choice]:enabled').first().waitFor();
      }catch(error){
        const snap=await f.db.doc(f.rooms.COLLECTIONS.matches+'/'+roomForPreload.matchId).get();
        const q=snap.data()?.quiz;
        console.error('[Sparring next-round diagnostics]',{slot,round:q?.round,phase:q?.phase,turnUid:q?.turnUid,players:q?.players?.map(v=>({uid:v.uid,answered:v.answered,acted:v.acted,expired:v.expired,pending:!!v.pending})),generated:f.generated,messages:messages.slice(-30),errors,ui:await p.at('#tactical-combat').evaluate(root=>({turn:root.querySelector('[data-turn]')?.textContent,modal:root.querySelector('[data-modal]')?.innerText,notice:root.querySelector('[data-notice]')?.textContent}))});
        throw error;
      }
      const stem=await a.at('[data-question-text]').textContent();
      assert.equal(stem,await b.at('[data-question-text]').textContent());
      assert.deepEqual(await a.at('[data-choice]').allTextContents(),await b.at('[data-choice]').allTextContents());
      assert.ok(!questions.includes(stem),'new round must not reuse a previous slot');
      secondRound.push(stem);
      await a.at('[data-choice]').filter({hasText:'3'}).click();
      await a.at('[data-qy-verdict="correct"]').waitFor();
      await b.at('[data-choice]').filter({hasText:'1'}).click();
      await b.at('[data-qy-verdict="wrong"]').waitFor();
    }
    assert.notEqual(secondRound[0],secondRound[1]);
    assert.equal(f.generated,2,'once both buffers are exhausted, the next round generates only two shared questions');
    for(const p of [a,b])await p.at('#tactical-combat [data-modal]').waitFor({state:'hidden'});
    console.log('Second round automatically opens for both players; shared questions, independent correct/wrong feedback and return passed.');
    // Advance only the isolated server clock through the real turn-limit
    // settlement; leaving an active room intentionally cancels a match.
    const room=(await f.rooms.perform(f.db,'u1',{action:'status'})).room;
    await f.quiz.state(f.db,'u1',{matchId:room.matchId,seatId:room.seatId},{clock:()=>Date.now()+5000000});
    for(const p of [a,b]){await p.at('#tactical-combat [data-modal] [data-exit]').waitFor({timeout:20000});await p.at('#tactical-combat [data-modal] [data-exit]').click();}
    for(const p of [a,b]){await p.at('[data-sp-tab="history"]').click();await p.at('[data-sp-outcome]').first().waitFor();}
    assert.ok(messages.includes('room')&&messages.includes('watch-room')&&messages.includes('watch-match')&&messages.includes('question')&&messages.includes('quiz/answer'));
    assert.deepEqual(errors,[]);
    console.log('Full bootstrap, shared socket, friend popup, join/ready/start, identical two questions, answers, turn-limit settlement and both histories passed.');
  }finally{for(const c of contexts)await c.close();await browser.close();await f.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
