#!/usr/bin/env node
'use strict';
// Isolated browser fixture: real entry markup, CSS, preview module and status handler.
// Only identity and host page are simulated; no production accounts/data or AI.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),express=require('express');
const {register}=require('../adaptive-learning-engine-beta-api.cjs');
const {register:registerEditor,createEditor}=require('../adaptive-learning-engine-beta-scope-editor.cjs');
const {register:registerInputs,createInputs}=require('../adaptive-learning-engine-beta-scope-inputs.cjs');
const {createStore}=require('../adaptive-learning-engine-beta-store.cjs');
const {setup}=require('../tests/helpers/d1-db.cjs');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../public');
async function main(){
  const app=express(),env={NODE_ENV:'test',ADAPTIVE_LEARNING_ENGINE_BETA:'0'};
  let rejectIdentity=false,delay=0,requests=0;
  app.use('/api/adaptive-learning-engine-beta/status',(req,res,next)=>{requests++;next();});
  app.use(express.json());
  const browserQuestions=[{presentationId:'fixture-single',questionId:'fixture1',questionRevision:1,type:'single',stem:'單選測試題',options:['A','B']},{presentationId:'fixture-multiple',questionId:'fixture2',questionRevision:1,type:'multiple',stem:'多選測試題',options:['A','B','C']},{presentationId:'fixture-numeric',questionId:'fixture3',questionRevision:1,type:'numeric',stem:'數值測試題',options:[]}];
  const states=new Map();
  // Only the answer-service fixture is synthetic; real UI, route gate and auth are exercised.
  const serviceFactory=()=>({queue:{forRequest:async req=>{const k=req.get('x-test-user'),state=states.get(k)??{index:0,attempts:[],reports:[]};states.set(k,state);return {nextStudy:async()=>state.index<browserQuestions.length?{status:'presented',question:browserQuestions[state.index]}:{status:'preparing'},finishStudy:async(_id,_rev,pid,action,submission)=>{const q=browserQuestions[state.index];assert.equal(pid,q.presentationId);const answer=[{indices:[1]},{indices:[0,2]},{value:23,unit:''}][state.index];if(action==='answer')assert.deepEqual(submission,answer);const result=action==='skip'?'skipped':'correct';state.index++;state.attempts.push({result,createdAt:Date.now(),durationMs:1000,difficulty:2,conceptIds:['fixture']});return {presentationId:pid,result,durationMs:1000,...(action==='answer'?{answer,solution:'測試解析'}:{})};},studyHint:async(_id,_rev,pid)=>({presentationId:pid,hint:'測試作答策略',hintCount:1}),studyReport:async(id,rev,pid,issueType,description)=>{assert.ok(browserQuestions.some(q=>q.presentationId===pid));const r={id:'fixture-report',scopeId:id,scopeRevision:rev,questionId:'fixture1',questionRevision:1,issueType,description,status:'pending'};state.reports=[r];return {report:r,conceptIds:['fixture']};},studyReportStatus:async()=>({report:state.reports[0]}),studyHistory:async(id,rev)=>({attempts:state.attempts,reports:state.reports,progress:{scopeId:id,scopeRevision:rev,total:1,practiced:state.index?1:0,exposed:1,mastered:0,weakCount:0,dueCount:0,coverage:state.index?1:0,concepts:[{conceptId:'fixture',mastery:.6,confidence:.2,effectiveSamples:state.index,samples:state.index,recommendedDifficulty:2}]}})};}},worker:{tick:async()=>[]}});
  register(app,{env,serviceFactory,verify:async req=>{const uid=req.get('x-test-user');if(delay)await new Promise(r=>setTimeout(r,delay));if(rejectIdentity||!uid)throw Object.assign(Error('fixture auth'),{status:401});return uid;}});
  const {db}=setup();await db.doc('users/u1').set({uid:'u1'});await db.doc('users/u2').set({uid:'u2'});
  const verify=async req=>req.get('x-test-user');
  // Test-only textbook and concept evidence, validated by the actual editor.
  const Cur=require('../adaptive-learning-engine-beta-curriculum.cjs'),{createHash}=require('node:crypto');
  const selection={grade:'高中二年級',subject:'數學A',bookId:'hanlin-115-math-3a'},book=Cur.findBook(selection);
  const document=id=>{const bytes=Buffer.from('synthetic browser '+id);return {canonicalURL:'https://school.edu.tw/'+id,bytes,contentHash:createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length,contentType:'text/plain',retrievedAt:100};};
  const review=(doc,fields)=>({canonicalURL:doc.canonicalURL,contentHash:doc.contentHash,status:'approved',revoked:false,independentSource:true,originalTextMatched:true,rightsVerified:true,allowMetadataReuse:true,reviewer:'browser test fixture',reviewEvidence:'test only',rightsEvidence:'test only',locator:'p1',reviewedAt:200,...fields});
  const toc=document('toc'),proof={records:[{document:toc,review:review(toc,{kind:'textbook-toc',sourceKind:'publisher-toc',publisherAuthorityVerified:true,book:Cur.identity(book),sections:Cur.sections(book).map(s=>({...s,locator:'p'+s.ordinal}))})}],boundaryRecords:[]};
  const editor=createEditor({resolveEvidence:async()=>proof});
  const preview=await editor.preview(selection),node=preview.graph.concepts.find(x=>x.key==='coordinate-dot'),parent=preview.graph.concepts.find(x=>x.id===node.parentId);
  for(const x of [node,parent]){const doc=document(x.id);proof.boundaryRecords.push({document:doc,review:review(doc,{kind:'concept-boundary',conceptId:x.id,sectionId:x.sectionId,scopeAuthorityVerified:true,descriptorHash:x.descriptorHash,tocEvidenceHash:x.tocEvidenceHash})});}
  registerEditor(app,{env,verify,storeFactory:()=>createStore({db,verify}),editor});
  registerInputs(app,{env,verify,storeFactory:()=>createStore({db,verify}),inputs:createInputs({editor,resolveClassroom:()=>db})});
  app.get('/cultivation/data/project-repository.js',(_,res)=>res.type('text/javascript').send("export const getMainUser=()=>window.fixtureUid?{uid:window.fixtureUid}:null;export const authenticatedMainFetch=(url,init={})=>fetch(url,{...init,headers:{...init.headers,'x-test-user':window.fixtureUid||''}});"));
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),entry=html.match(/<select id="set-source-mode"[\s\S]*?<\/select>/)[0];
  app.get('/',(_,res)=>res.type('html').send('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/styles/curriculum-studio.css"><style>body{margin:0;background:#0b0f12}button,select{font:inherit}</style><section id="page-settings" class="active-page"><nav id="nav-grid"><button>宗門</button></nav></section><section id="scope-studio"><div class="ss-workspace"><div class="ss-picker"><div class="ss-picker-body"><div class="dongfu-scope-content">'+entry+'<button id="legacy-control">原有範圍</button></div></div></div><div class="ss-cart"></div></div></section><script>window.fixtureUid="u1";window.curriculumStudioReturnPage=()=>"page-settings";window.soloSelectedUnits=[{detail:"原有範圍"}];</script><script type="module">import {openBetaContext} from "/cultivation/adaptive-learning-engine-beta.js";window.openBetaContext=openBetaContext;openBetaContext();</script>'));
  app.use(express.static(root));
  const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});
  let browser;try{
    browser=await chromium.launch({headless:true,args:['--no-sandbox']});
    for(const viewport of [{width:360,height:640},{width:640,height:360},{width:768,height:1024},{width:1024,height:768}]){
      states.clear();env.ADAPTIVE_LEARNING_ENGINE_BETA='0';rejectIdentity=false;delay=0;
      const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto('http://127.0.0.1:'+server.address().port);
      await page.waitForFunction(()=>typeof window.openBetaContext==='function');
      const entry=page.locator('#adaptive-learning-beta-entry'),dialog=page.locator('#adaptive-learning-beta-dialog');
      const before=requests;
      await page.waitForFunction(()=>document.getElementById('adaptive-learning-beta-entry').hidden);
      assert.equal(await entry.evaluate(n=>n.hidden&&n.disabled),true);
      env.ADAPTIVE_LEARNING_ENGINE_BETA='1';await page.evaluate(()=>window.openBetaContext());await page.waitForFunction(()=>!document.getElementById('adaptive-learning-beta-entry').hidden&&!document.getElementById('adaptive-learning-beta-entry').disabled);
      const rect=await page.locator('#set-source-mode').boundingBox();assert.ok(rect&&rect.width<=viewport.width&&rect.x>=0&&rect.x+rect.width<=viewport.width+1);
      assert.equal(await page.locator('#set-source-mode').inputValue(),'focused');
      await page.locator('#set-source-mode').selectOption('adaptive');await dialog.waitFor({state:'visible'});
      const bounds=await dialog.boundingBox();assert.ok(bounds&&bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1);
      await dialog.getByLabel('年級',{exact:true}).selectOption('高中二年級');
      await dialog.getByLabel('科目',{exact:true}).selectOption('數學A');
      await dialog.getByLabel('教材',{exact:true}).selectOption('hanlin-115-math-3a');
      await dialog.locator('.beta-scope-tree details').first().waitFor();
      const chapter=dialog.locator('.beta-scope-tree > details').filter({hasText:'平面向量'}).first();
      await chapter.locator(':scope > summary').click();
      const section=chapter.locator('.beta-scope-section').filter({hasText:'平面向量的內積'}).first();
      await section.locator('summary').click();
      const leaf=section.getByLabel('二維坐標內積計算',{exact:true});await leaf.check();
      assert.equal(await chapter.getByLabel('整章選取',{exact:true}).evaluate(n=>n.indeterminate),true);
      await dialog.getByLabel('排除觀念',{exact:true}).fill('不考三維');
      await dialog.getByRole('button',{name:'儲存範圍',exact:true}).click();
      await dialog.getByRole('status').filter({hasText:'已儲存版本'}).waitFor();
      await dialog.getByRole('button',{name:'儲存範圍',exact:true}).waitFor({state:'visible'});
      await page.waitForFunction(()=>!document.querySelector('[data-beta-editor] select').disabled);
      const practice=dialog.getByRole('button',{name:'開始自適應練習',exact:true});
      // An unresolved exclusion must still block practice. Save a separately
      // confirmed version, with the fixture's verified two-dimensional boundary.
      await dialog.getByLabel('排除觀念',{exact:true}).fill('');
      await dialog.getByRole('button',{name:'儲存範圍',exact:true}).click();
      await dialog.getByRole('status').filter({hasText:'已儲存版本 2 · 已確認'}).waitFor();
      await practice.click();
      await dialog.getByText('單選測試題',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'提示',exact:true}).click();
      await dialog.getByText(/測試作答策略/).waitFor();
      assert.equal(await dialog.getByText('測試解析',{exact:true}).count(),0);
      await dialog.getByText('題目回報',{exact:true}).click();
      await dialog.getByLabel('回報類型',{exact:true}).selectOption('too-hard');
      await dialog.getByLabel('回報說明',{exact:true}).fill('這道測試題難度偏高');
      await dialog.getByRole('button',{name:'送出回報',exact:true}).click();
      await dialog.getByText('待獨立審核／回饋已記錄',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'查看回報',exact:true}).click();
      await dialog.getByText('待獨立審核／回饋已記錄',{exact:true}).waitFor();
      await dialog.getByText('題目回報',{exact:true}).click();
      await dialog.locator('fieldset input[type=radio]').nth(1).check();
      await dialog.getByRole('button',{name:'提交答案',exact:true}).click();
      await dialog.getByText('測試解析',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'下一題',exact:true}).click();
      await dialog.getByText('多選測試題',{exact:true}).waitFor();
      const answers=dialog.locator('fieldset input[type=checkbox]');
      await answers.nth(0).check();await answers.nth(2).check();
      await dialog.getByRole('button',{name:'提交答案',exact:true}).click();
      await dialog.getByText('測試解析',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'下一題',exact:true}).click();
      await dialog.getByLabel('數值答案',{exact:true}).fill('23');
      await dialog.getByRole('button',{name:'提交答案',exact:true}).click();
      await dialog.getByText('測試解析',{exact:true}).waitFor();
      await dialog.getByText('學習足跡（最近 50 筆）',{exact:true}).waitFor();
      await dialog.getByText('學習進度',{exact:true}).click();
      await dialog.getByText(/已練習 1\/1 個觀念/).waitFor();
      const extra=dialog.locator('.beta-scope-extra');
      await dialog.getByRole('button',{name:'返回範圍',exact:true}).click();
      await extra.locator('summary').click();
      // Opening the section refreshes lists and classroom metadata asynchronously.
      // Wait for that cycle before modifying the bundle (do not race the busy guard).
      await page.waitForFunction(()=>document.querySelector('.beta-scope-extra select[aria-label="班級"]')?.options[0]?.textContent==='選擇班級'&&!document.querySelector('.beta-scope-extra select[aria-label="班級"]').disabled);
      await extra.getByRole('button',{name:'加入／更新目前教材',exact:true}).click();
      await extra.locator('.beta-scope-extra-row').filter({hasText:'1 個考點'}).waitFor();
      const bundleSaved=page.waitForResponse(r=>r.url().endsWith('/api/adaptive-learning-engine-beta/scope-inputs')&&r.request().postDataJSON()?.action==='save');
      await extra.getByRole('button',{name:'儲存多科範圍',exact:true}).click();
      const bundleResponse=await bundleSaved,bundleData=await bundleResponse.json();
      assert.equal(bundleResponse.status(),200,JSON.stringify(bundleData));
      assert.equal(bundleData.scope.resolutionStatus,'confirmed');
      assert.equal(bundleData.scope.revision,1);
      await extra.locator('p').filter({hasText:'已儲存多科範圍 v1 · 已確認'}).waitFor();
      await extra.getByRole('button',{name:'開始多科自適應練習',exact:true}).click();
      await extra.getByText(/自適應練習 · 範圍 v1/).waitFor();await extra.getByRole('button',{name:'返回範圍',exact:true}).click();
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement?.id==='set-source-mode');
      await page.locator('#set-source-mode').selectOption('adaptive');await dialog.waitFor({state:'visible'});
      env.ADAPTIVE_LEARNING_ENGINE_BETA='0';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await dialog.waitFor({state:'hidden'});await page.waitForFunction(()=>document.getElementById('adaptive-learning-beta-entry').hidden&&document.getElementById('adaptive-learning-beta-entry').disabled);
      env.ADAPTIVE_LEARNING_ENGINE_BETA='1';rejectIdentity=true;await page.evaluate(()=>window.openBetaContext());await page.waitForTimeout(200);assert.equal(await entry.evaluate(n=>n.hidden&&n.disabled),true);
      rejectIdentity=false;delay=200;await page.evaluate(()=>{window.openBetaContext();setTimeout(()=>{window.fixtureUid='';window.dispatchEvent(new Event('focus'));},20);});await page.waitForTimeout(350);assert.equal(await entry.evaluate(n=>n.hidden&&n.disabled),true);
      await page.evaluate(()=>{window.fixtureUid='u1';window.openBetaContext();});await page.waitForFunction(()=>!document.getElementById('adaptive-learning-beta-entry').hidden&&!document.getElementById('adaptive-learning-beta-entry').disabled);
      await page.locator('#set-source-mode').selectOption('adaptive');await dialog.waitFor({state:'visible'});await dialog.locator('[data-beta-close]').click();await dialog.waitFor({state:'hidden'});
      assert.deepEqual(await page.evaluate(()=>window.soloSelectedUnits),[{detail:'原有範圍'}]);assert.equal(await page.locator('#set-source-mode').inputValue(),'focused');
      assert.equal(await page.locator('#nav-grid button').count(),1);assert.equal(await page.locator('#legacy-control').isVisible(),true);
      await page.evaluate(()=>{document.getElementById('scope-studio').hidden=true;window.dispatchEvent(new Event('qingyun:scope-studio-closed'));});assert.equal(await entry.evaluate(n=>n.hidden&&n.disabled),true);
      assert.deepEqual(errors,[]);assert.ok(requests>before);console.log('Adaptive Beta preview passed '+viewport.width+'x'+viewport.height);await page.close();
    }
    // Production early access: real UI, read-only scope route, no fixture answers or private writes.
    env.NODE_ENV='production';env.ADAPTIVE_LEARNING_ENGINE_BETA='0';rejectIdentity=false;delay=0;
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const calls=[];page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/adaptive-learning-engine-beta/'))calls.push(r.postDataJSON()?.action);});
    await page.goto('http://127.0.0.1:'+server.address().port);
    const entry=page.locator('#adaptive-learning-beta-entry'),dialog=page.locator('#adaptive-learning-beta-dialog');
    await page.waitForFunction(()=>!document.getElementById('adaptive-learning-beta-entry').hidden&&!document.getElementById('adaptive-learning-beta-entry').disabled);await page.locator('#set-source-mode').selectOption('adaptive');await dialog.waitFor({state:'visible'});
    await dialog.getByText(/搶先體驗/).waitFor();
    await dialog.getByLabel('年級',{exact:true}).selectOption(selection.grade);
    await dialog.getByLabel('科目',{exact:true}).selectOption(selection.subject);
    await dialog.getByLabel('教材',{exact:true}).selectOption(selection.bookId);
    const chapter=dialog.locator('.beta-scope-tree > details').first();await chapter.locator('summary').first().click();
    await chapter.getByLabel('整章選取',{exact:true}).check();
    assert.equal(await dialog.getByRole('button',{name:'儲存範圍',exact:true}).count(),0);
    assert.equal(await dialog.getByRole('button',{name:'開始自適應練習',exact:true}).count(),0);
    assert.equal(await dialog.locator('.beta-scope-extra').count(),0);
    assert.ok(calls.includes('preview')&&calls.every(x=>['catalog','books','preview'].includes(x)));
    env.ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW='0';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>document.getElementById('adaptive-learning-beta-entry').hidden&&document.getElementById('adaptive-learning-beta-entry').disabled);await dialog.waitFor({state:'hidden'});await page.close();
    console.log('Adaptive Beta authenticated production catalog early access passed');
    env.ADAPTIVE_LEARNING_ENGINE_BETA='1';
    const fullPage=await browser.newPage({viewport:{width:390,height:844}});await fullPage.goto('http://127.0.0.1:'+server.address().port);
    const fullEntry=fullPage.locator('#adaptive-learning-beta-entry'),fullDialog=fullPage.locator('#adaptive-learning-beta-dialog');
    await fullPage.waitForFunction(()=>!document.getElementById('adaptive-learning-beta-entry').hidden&&!document.getElementById('adaptive-learning-beta-entry').disabled);await fullPage.locator('#set-source-mode').selectOption('adaptive');await fullDialog.getByText(/開發測試版/).waitFor();
    await fullDialog.getByRole('button',{name:'儲存範圍',exact:true}).waitFor({state:'visible'});
    await fullDialog.getByText(/尚未配置安全學習資料儲存/).waitFor();
    await fullDialog.locator('.beta-scope-extra').waitFor({state:'visible'});await fullPage.close();
    console.log('Adaptive Beta production development entry and configuration hints passed');
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
