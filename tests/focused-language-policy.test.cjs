'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const L=require('../focused-language-policy.cjs');
const scopeId='a'.repeat(24),other='b'.repeat(24),scope={scopeId,balanced:true};
const obs=(i,track,id=scopeId)=>({id:'question_'+i,scopeId:id,track});
test('lesson and application targets balance recent presentations and pending reservations',()=>{
 assert.equal(L.selectTrack({scope}),'lesson-outline');
 assert.equal(L.selectTrack({scope,slot:1}),'application');
 assert.equal(L.selectTrack({scope,slot:2}),'lesson-outline');
 const presented=Array.from({length:7},(_,i)=>obs(i,'lesson-outline'));
 const pending=Array.from({length:3},(_,i)=>obs(i+10,'application'));
 assert.equal(L.selectTrack({scope,presented,pending}),'application');
 assert.equal(L.selectTrack({scope:{...scope,balanced:false},presented,pending}),'');
 assert.equal(L.selectTrack({scope,enabled:false}),'');
 const allApplication=Array.from({length:4},(_,i)=>obs(i+20,'application'));
 assert.equal(L.selectTrack({scope,presented:allApplication}),'lesson-outline');
});
test('presented and pending are deduplicated and scope isolated, invalid labels ignored',()=>{
 const a=obs(1,'lesson-outline'),b=obs(2,'application');
 assert.deepEqual(L.normalize([a,a,b,obs(3,'application',other),obs(4,'fake')],scopeId,20),[{id:a.id,track:a.track},{id:b.id,track:b.track}]);
 assert.equal(L.selectTrack({scope,presented:[a,b],pending:[a]}),'lesson-outline');
 assert.equal(L.selectTrack({scope,presented:[obs(1,'lesson-outline',other)]}),'lesson-outline');
 const many=Array.from({length:40},(_,i)=>obs(i,'application'));
 assert.equal(L.normalize(many,scopeId,20).length,20);
});
test('catalogue evidence respects exact selected unit and never claims full text or official word list',()=>{
 const units=[{unit:'Lesson 1 Sleep',details:['L1 主題字彙與搭配','L1 文法與句型應用'],concepts:[{name:'L1 主題字彙與搭配',allowedContent:['睡眠與健康'],excludedContent:['未核實的單字表']}]},{unit:'Lesson 2 Travel',details:['L2 主題字彙與搭配'],concepts:[]}];
 const book={bookId:'book',edition:'翰林版',units};
 const catalog={validateScope:()=>book};
 const s={subject:'英文',level:'高中二年級',curriculum:{bookId:'book'},topic:units[0].unit,sub_topics:[units[0].details[0]]};
 const desc=L.describe(s,catalog);
 assert.equal(desc.lesson,units[0].unit);assert.equal(desc.balanced,true);
 assert.deepEqual(desc.selected[0].allowed,['睡眠與健康']);
 assert.match(L.instruction(desc,'lesson-outline'),/不是完整課文、正式單字表/);
 assert.match(L.reviewInstruction(desc,'lesson-outline'),/只貼課名或題意不自足，approved=false/);
 assert.doesNotMatch(L.instruction(desc),/L2 主題字彙與搭配/);
 assert.equal(L.describe({...s,sub_topics:[units[0].details[1]]},catalog).balanced,false);
 assert.equal(L.describe({...s,curriculum:undefined},catalog).basis,'scope-only');
 assert.equal(L.describe({...s,subject:'數學'},catalog),null);
 const chinese=L.describe({...s,subject:'國文'},catalog);
 assert.match(L.instruction(chinese),/實質連結已列的課名/);
});
test('metadata and supply keys separate tracks without trusting generator labels',()=>{
 const m={scopeId,questionId:'question_1'};
 assert.deepEqual(L.attach(m,'lesson-outline'),{...m,languageTrack:'lesson-outline',languagePolicyVersion:L.VERSION});
 assert.equal(L.attach(m,'fake'),m);assert.equal(m.languageTrack,undefined);
 const s=fs.readFileSync(require.resolve('../server.js'),'utf8');
 assert.match(s,/languageSupplyKey=focusedLanguage\?/);
 assert.match(s,/minimum:\(discovered\|\|languageTrack==='lesson-outline'\|\|focusedFollowup\)\?Math\.max\(2,minimum\):minimum/);
 assert.match(s,/languagePolicy\.reviewInstruction\(focusedLanguage,languageTrack\)/);
 assert.match(s,/bankQuestion\.adaptive=FocusedGeneration\.languagePolicy\.attach/);
 assert.match(s,/parsed\.adaptive=FocusedGeneration\.languagePolicy\.attach/);
});

test('public original evidence is grade and exact lesson isolated and never official textbook',()=>{
 const E=require('../focused-language-evidence.cjs');
 const x=E.lookup({subject:'國文',level:'高中一年級',bookId:'longteng-108-chinese-1',unit:'第1課 桃花源記'});
 assert.equal(x.author,'陶淵明');assert.equal(x.kind,'public-original-reference');
 assert.equal(E.lookup({subject:'國文',level:'高中三年級',bookId:'x',unit:'第1課 桃花源記'}),null);
 assert.equal(E.lookup({subject:'國文',level:'高中一年級',bookId:'x',unit:'第1課 桃花源記（改寫）'}),null);
 const base={subject:'英文',level:'高中一年級',bookId:'longteng-108-english-2',unit:'L3 The Birthmark'};
 assert.ok(E.lookup(base));assert.equal(E.lookup({...base,bookId:'sanmin-108-english-2'}),null);
 const unit={unit:'第1課 桃花源記',details:['字詞訓詁'],concepts:[]};
 const desc=L.describe({subject:'國文',level:'高中一年級',curriculum:{},topic:unit.unit,sub_topics:unit.details},{validateScope:()=>({bookId:'longteng-108-chinese-1',edition:'龍騰版',units:[unit]})});
 assert.ok(desc.publicOriginal);assert.match(L.instruction(desc),/非出版社課本版本/);
 assert.notEqual(L.supplyVersion(desc),L.supplyVersion({}));assert.match(L.reviewInstruction(desc),/approved=false/);
});

test('expanded public original catalogue recognizes only explicit variants and excludes other grades',()=>{
 const E=require('../focused-language-evidence.cjs');
 const base={subject:'國文',level:'高中二年級',bookId:'longteng-108-chinese-4'};
 assert.equal(E.lookup({...base,unit:'第3課 虬髯客傳'}).title,'虯髯客傳');
 assert.equal(E.lookup({...base,unit:'第3課 虯髯客傳改寫'}),null);
 assert.equal(E.lookup({...base,unit:'第1課 大同與小康'}).author,'《禮記》禮運');
 assert.equal(E.lookup({...base,level:'高中三年級',unit:'第1課 大同與小康'}),null);
 const data=require('../curriculum-data/senior-language-public.json');
 assert.equal(new Set(data.works.map(w=>w.subject+':'+(w.title||w.bookId+':'+w.unit))).size,data.works.length);
 for(const w of data.works){assert.match(w.url,/^https:\/\//);assert.equal(w.rights,'public-domain-original');assert.ok(w.notes.length);}
});

test('senior English partial lexical evidence matches exact book and title and selected facet',()=>{
 const E=require('../focused-english-evidence.cjs'),data=require('../curriculum-data/senior-english-attested-samples.json');
 const base={subject:'英文',level:'高中一年級',bookId:'longteng-108-english-1',unit:'L1 Firsts in Life',selected:['L1 主題字彙與搭配']};
 const hit=E.lookup(base);assert.ok(hit.words.includes('recall'));assert.equal(hit.kind,'attested-partial-reference');
 for(const change of [{level:'高中三年級'},{bookId:'hanlin-108-english-1'},{unit:'L1 Another Lesson'},{selected:['L1 文法與句型應用']},{subject:'國文'},{selected:[]}])assert.equal(E.lookup({...base,...change}),null);
 const mismatch={...base,level:'高中二年級',bookId:'longteng-108-english-4',unit:'L1 The Bet'};assert.equal(E.lookup(mismatch),null);
 const grammar={...base,level:'高中二年級',bookId:'longteng-108-english-3',unit:'L7 Bodies Speak Louder Than Words',selected:['L7 文法與句型應用']};
 assert.ok(E.lookup(grammar).grammar.length);assert.equal(E.lookup(grammar).words,undefined);
 const unit={unit:base.unit,details:base.selected,concepts:[]};
 const desc=L.describe({...base,curriculum:{},topic:unit.unit,sub_topics:unit.details},{validateScope:()=>({bookId:base.bookId,edition:'龍騰版',units:[unit]})});
 assert.ok(desc.englishEvidence);assert.match(L.instruction(desc,'lesson-outline'),/不是完整或最新版出版社詞表/);
 assert.notEqual(L.supplyVersion(desc),L.supplyVersion({}));
 assert.match(L.reviewInstruction(desc),/approved=false/);
 assert.equal(new Set(data.rows.map(x=>x.bookId+':'+x.unit)).size,data.rows.length);
 for(const row of data.rows){assert.ok(row.words.length<=6);assert.ok(row.phrases.length<=2);if(row.bookId.startsWith('sanmin-108-english-')&&row.bookId.endsWith('-edition-b')){const n=Number(row.bookId.match(/english-(\d+)-edition-b/)[1]);assert.ok(n>=1&&n<=4);assert.equal(row.source,'https://shop.wordup.com.tw/product/'+(1302+n));assert.ok(row.words.length>0&&row.grammar.length===0);}else assert.match(row.source,/^https:\/\/www\.junyiacademy\.org\/topics\//);}
});

test('senior evidence status manifest agrees with server registry and exact lesson metadata',()=>{
 const status=require('../public/curriculum-supplements/senior-language-evidence-status.json'),zh=require('../curriculum-data/senior-language-public.json'),en=require('../curriculum-data/senior-english-attested-samples.json');
 assert.equal(status.revision,require('../public/cultivation/reading-scope.js').TEXTBOOK_VERSION);
 assert.deepEqual(status.originalChinese,zh.works.filter(w=>w.subject==='國文').flatMap(w=>[w.title,...(w.aliases||[])]).sort());
 assert.deepEqual(status.originalEnglish,zh.works.filter(w=>w.subject==='英文').map(w=>[w.bookId,w.unit]));
 assert.deepEqual(status.english,en.rows.map(w=>({bookId:w.bookId,unit:w.unit,lexical:w.words.length>0,grammar:w.grammar.length>0})));
 const Catalog=require('../curriculum-catalog.cjs');
 for(const row of en.rows){
   const book=Catalog.catalog(row.level,'英文').books.find(b=>b.bookId===row.bookId);
   assert.ok(book?.units.some(u=>u.unit===row.unit),row.unit);
 }
 const book={bookId:'longteng-108-english-1',edition:'龍騰版',term:'第一學期',units:[{unit:'L1 Firsts in Life',details:['L1 主題字彙與搭配'],concepts:[]}]};
 const scope={subject:'英文',level:'高中一年級',curriculum:{bookId:book.bookId},sub_topics:book.units[0].details,detail:'第一學期 · L1 Firsts in Life'};
 const catalog={validateScope:()=>book};
 assert.ok(L.describe(scope,catalog).englishEvidence);
 assert.ok(L.describe({...scope,detail:scope.detail+'－'+scope.sub_topics[0]},catalog).englishEvidence);
 assert.equal(L.describe({...scope,detail:'第一學期 · L1 Wrong Lesson'},catalog).basis,'scope-only');
});
test('new senior textbook analysis, blind-spot expansion and lesson prompts use the same scope evidence',()=>{
 const A=require('../adaptive-learning-api.cjs').__test;
 const scope=A.scopeFor({path:'國文/高中一年級/第一學期/龍騰版/國文',detail:'第一學期 · 第1課 桃花源記',sub_topics:['第1課 桃花源記｜字詞訓詁與句法'],curriculum:{bookId:'longteng-108-chinese-1',edition:'龍騰版',term:'第一學期',schoolYear:null,conceptIds:[]}});
 assert.match(A.analysisPrompt(scope),/指定語文教材依據/);
 assert.match(A.analysisPrompt(scope),/非出版社課本版本/);
 const src=fs.readFileSync(require.resolve('../adaptive-learning-api.cjs'),'utf8');
 assert.match(src,/scopeInstruction:scope=>.*\+languageScopeInstruction\(scope\)/);
 assert.match(src,/methods:concept\.methods\.map\(m=>m\.name\)\}\)\+languageScopeInstruction\(c\.scope\)/);
 assert.doesNotMatch(A.analysisPrompt(A.scopeFor({path:'數學/高中一年級/自訂/數學',detail:'數與式'})),/指定語文教材依據/);
});

test('explicit senior grouped selections never expand to unidentified anthologies',()=>{
 const E=require('../focused-language-evidence.cjs');
 const base={subject:'國文',level:'高中二年級',bookId:'kiwi-108-chinese-3'};
 const x=E.lookup({...base,unit:'第9課 唐宋詩選（登高、金銅仙人辭漢歌、魯山山行）'});
 assert.deepEqual(x.components.map(c=>c.title),['登高','金銅仙人辭漢歌','魯山山行']);
 assert.ok(x.components.every(c=>c.url.startsWith('https://')&&c.notes.length));
 assert.equal(E.lookup({...base,unit:'第9課 唐宋詩選'}),null);
 assert.equal(E.lookup({...base,unit:'第9課 唐宋詩選（登高、夜雨寄北）'}),null);
 assert.equal(E.lookup({...base,level:'高中三年級',unit:'第9課 唐宋詩選（登高、金銅仙人辭漢歌、魯山山行）'}),null);
 const C=require('../curriculum-catalog.cjs');
 for(const bookId of ['kiwi-108-chinese-1','kiwi-108-chinese-3','hanlin-108-chinese-3','hanlin-108-chinese-4','nani-108-chinese-3']){
  const level=bookId.endsWith('-1')?'高中一年級':'高中二年級';
  const book=C.catalog(level,'國文').books.find(b=>b.bookId===bookId);
  assert.ok(book.units.some(u=>E.lookup({subject:'國文',level,bookId,unit:u.unit})?.components?.length>=2),bookId);
 }
});

test('new classical narratives and named anthologies use exact scope matching',()=>{
 const E=require('../focused-language-evidence.cjs');
 const base={subject:'國文',level:'高中一年級',bookId:'longteng-108-chinese-1'};
 assert.equal(E.lookup({...base,unit:'第7課 范進中舉'}).author,'吳敬梓《儒林外史》第三回');
 assert.equal(E.lookup({...base,unit:'第7課 范進中舉（改寫）'}),null);
 const poem=E.lookup({...base,bookId:'sanmin-108-chinese-1',unit:'第5課 樂府詩選（陌上桑、長干行）'});
 assert.deepEqual(poem.components.map(x=>x.title),['陌上桑','長干行']);
 assert.match(poem.components[0].author,/漢樂府/);
 assert.equal(E.lookup({...base,unit:'第3課 樂府古詩選'}),null);
});

test('Chinese classical context stays separate from confirmed selection and lexical notes are anchored',()=>{
 const E=require('../focused-language-evidence.cjs'),d=require('../curriculum-data/senior-language-public.json'),C=require('../curriculum-catalog.cjs');
 for(const r of d.contextualReferences){
  const b=C.catalog(r.level,'國文').books.find(b=>b.bookId===r.bookId);assert.ok(b?.units.some(u=>u.unit===r.unit),r.unit);
  assert.equal(E.lookup({subject:'國文',...r}),null);assert.equal(E.lookupContext({subject:'國文',...r}).kind,r.kind);assert.ok(['classical-context-only','work-context-only'].includes(r.kind));
  assert.equal(E.lookupContext({subject:'國文',...r,level:'高中三年級'}),null);
 }
 const status=require('../public/curriculum-supplements/senior-language-evidence-status.json');
 assert.deepEqual(status.contextChinese,d.contextualReferences.filter(r=>r.kind==='classical-context-only').map(r=>[r.bookId,r.unit]));
 assert.deepEqual(status.workChinese,d.contextualReferences.filter(r=>r.kind==='work-context-only').map(r=>[r.bookId,r.unit]));
 for(const w of d.works)for(const l of w.lexicalNotes||[])assert.ok(w.excerpts.includes(l.excerpt)&&l.explanation);
 const x=E.lookup({subject:'國文',level:'高中一年級',bookId:'longteng-108-chinese-1',unit:'第1課 桃花源記'});
 assert.equal(x.lexicalNotes.length,3);assert.match(L.instruction({subject:'國文',publicOriginal:x}),/不是出版社注釋/);
 assert.match(L.reviewInstruction({subject:'國文',classicalContext:d.contextualReferences[0]}),/未核實教材選文/);
});

test('senior Chinese coverage enumerates every indexed publisher unit without conflating background and original',()=>{
 const audit=require('../curriculum-data/senior-chinese-coverage.json'),E=require('../focused-language-evidence.cjs'),C=require('../curriculum-catalog.cjs');
 const totals={};let count=0;
 for(const b of audit.books){const book=C.catalog(b.level,'國文').books.find(x=>x.bookId===b.bookId);assert.deepEqual(b.units.map(u=>u.unit),book.units.map(u=>u.unit));for(const u of b.units){const key={subject:'國文',level:b.level,bookId:b.bookId,unit:u.unit};const actual=E.lookup(key)?'public-original-reference':E.lookupContext(key)?.kind||'outline-only';assert.equal(u.status,actual);totals[actual]=(totals[actual]||0)+1;count++;}}
 assert.equal(count,244);assert.deepEqual(totals,audit.totals);
});

test('Sanmin edition B samples cover nine main lessons per book, never leak to other editions or grammar-only scope',()=>{
 const E=require('../focused-english-evidence.cjs'),data=require('../curriculum-data/senior-english-attested-samples.json');
 for(let n=1;n<=4;n++){
  const bookId='sanmin-108-english-'+n+'-edition-b',rows=data.rows.filter(r=>r.bookId===bookId);
  assert.equal(rows.length,9);
  for(const r of rows){
   const key={subject:'英文',level:r.level,bookId,unit:r.unit,selected:['單字與片語']};
   assert.deepEqual(E.lookup(key).words,r.words);
   assert.equal(E.lookup({...key,bookId:'sanmin-108-english-'+n}),null);
   assert.equal(E.lookup({...key,selected:['文法與句型']}),null);
  }
 }
});

test('original English thematic extensions are scope-isolated and not attested evidence',()=>{
 const E=require('../focused-english-original-theme.cjs'),data=require('../curriculum-data/senior-english-original-theme.json'),C=require('../curriculum-catalog.cjs');assert.equal(data.rows.length,102);assert.equal(new Set(data.rows.map(r=>r.bookId+':'+r.unit)).size,data.rows.length);
 for(const r of data.rows){assert.ok(C.catalog(r.level,'英文').books.find(b=>b.bookId===r.bookId)?.units.some(u=>u.unit===r.unit));const base={subject:'英文',level:r.level,bookId:r.bookId,unit:r.unit};assert.ok(E.lookup({...base,selected:['字彙']}).words.length);assert.equal(E.lookup({...base,selected:['文法']}).words,undefined);assert.equal(E.lookup({...base,selected:['閱讀理解']}),null);assert.equal(E.lookup({...base,bookId:'unrelated',selected:['字彙']}),null);}
 const r=data.rows[0],context={subject:'英文',originalTheme:E.lookup({subject:'英文',...r,selected:['字彙']})};assert.match(L.instruction(context,'application'),/originalTheme/);assert.doesNotMatch(L.instruction(context,'lesson-outline'),/originalTheme/);assert.notEqual(L.supplyVersion(context),L.supplyVersion({}));
});

test('senior English coverage distinguishes attested from self-authored and includes every indexed unit',()=>{
 const C=require('../curriculum-catalog.cjs'),a=require('../curriculum-data/senior-english-coverage.json'),e=require('../curriculum-data/senior-english-attested-samples.json'),o=require('../curriculum-data/senior-english-original-theme.json');
 const key=r=>r.bookId+'|'+r.unit,ek=new Set(e.rows.map(key)),ok=new Set(o.rows.map(key));let total=0;const books=new Set();
 for(const b of a.books){assert.ok(!books.has(b.bookId));books.add(b.bookId);const actual=C.catalog(b.level,'英文').books.find(x=>x.bookId===b.bookId);assert.deepEqual(b.units.map(x=>x.unit),actual.units.map(x=>x.unit));for(const u of b.units){total++;assert.equal(u.attested,ek.has(key({...u,bookId:b.bookId})));assert.equal(u.originalExtension,ok.has(key({...u,bookId:b.bookId})));assert.ok(u.attested||u.originalExtension);}}
 assert.equal(books.size,16);assert.equal(total,171);assert.equal(a.totals.attested,ek.size);assert.equal(a.totals.originalExtension,ok.size);assert.equal(a.totals.noLexicalSupport,0);
});

test('publisher metadata does not turn into original textbook content; Kiwi context is complete and chapter is corrected',()=>{
 const E=require('../focused-language-evidence.cjs'),a=require('../curriculum-data/senior-chinese-coverage.json');
 for(const b of a.books.filter(b=>b.bookId.startsWith('kiwi-'))){assert.ok(b.units.every(u=>u.status!=='outline-only'));}
 const q={subject:'國文',level:'高中二年級',bookId:'kiwi-108-chinese-3',unit:'第1課 紅樓夢（節錄）'},r=E.lookupContext(q);assert.match(r.notes.join(' '),/第二十九回/);assert.doesNotMatch(r.notes.join(' '),/第四十回/);assert.equal(E.lookup(q),null);
 const meta=E.lookupContext({subject:'國文',level:'高中一年級',bookId:'kiwi-108-chinese-1',unit:'第9課 他鄉與故鄉'});assert.equal(meta.evidenceBasis,'publisher-metadata');assert.match(L.instruction({subject:'國文',classicalContext:meta}),/自編考點不是原文事實/);
});

test('all indexed senior Chinese units have reference or explicitly provisional background; no unverified anthology expansion',()=>{
 const a=require('../curriculum-data/senior-chinese-coverage.json'),E=require('../focused-language-evidence.cjs');assert.equal(a.totals['outline-only']||0,0);assert.equal(Object.values(a.totals).reduce((x,y)=>x+y,0),244);
 const key={subject:'國文',level:'高中一年級',bookId:'nani-108-chinese-1',unit:'第8課 梧桐樹'};const hit=E.lookupContext(key);assert.equal(hit.evidenceBasis,'indirect-index');assert.equal(hit.author,undefined);assert.equal(E.lookup(key),null);assert.match(L.instruction({subject:'國文',classicalContext:hit}),/不得把候選作者、篇目、情節、譯本當作已核實教材/);assert.equal(E.lookupContext({...key,bookId:'hanlin-108-chinese-1'}),null);
});

test('rechecked classical excerpts stay within named anthology components and protect textual variants',()=>{
 const E=require('../focused-language-evidence.cjs'),a=require('../curriculum-data/senior-language-public.json');const x=E.lookup({subject:'國文',level:'高中二年級',bookId:'kiwi-108-chinese-3',unit:'第9課 唐宋詩選（登高、金銅仙人辭漢歌、魯山山行）'});assert.ok(x.components.find(p=>p.title==='登高').excerpts.length);assert.equal(x.components.find(p=>p.title==='金銅仙人辭漢歌').excerpts,undefined);assert.ok(x.components.find(p=>p.title==='魯山山行').variantNote);for(const w of a.works)for(const p of w.components||[])for(const n of p.lexicalNotes||[]){assert.ok(p.excerpts.includes(n.excerpt));assert.ok(w.excerpts.includes(n.excerpt));assert.ok(n.explanation);}
 const r=a.contextualReferences.find(r=>r.evidenceBasis==='legacy-unverified');const safe=E.lookupContext({subject:'國文',...r});assert.equal(safe.author,undefined);assert.equal(safe.url,undefined);assert.notDeepEqual(safe.notes,r.notes);assert.match(L.instruction({subject:'國文',classicalContext:safe}),/legacy-unverified/);assert.match(L.instruction({subject:'國文',publicOriginal:x}),/異文差異作唯一判分依據/);
});

test('new classical notes carry anchored translations and focus, never official annotations',()=>{
 const d=require('../curriculum-data/senior-language-public.json');for(const title of ["晚遊六橋待月記","鹿港乘桴記","始得西山宴遊記","左忠毅公逸事","漁父","蒹葭","馮諼客孟嘗君"]){const w=d.works.find(x=>x.title===title);assert.ok(w.lexicalNotes.length>=3);for(const n of w.lexicalNotes){assert.ok(w.excerpts.includes(n.excerpt));assert.ok(n.translation&&n.focus&&n.explanation);}assert.match(L.instruction({subject:'國文',publicOriginal:w}),/其他表達不得僅因用字不同判錯/);}
});
test('cross-index English grammar references are separate from lexical scope and publisher claims',()=>{
 const E=require('../focused-english-evidence.cjs'),d=require('../curriculum-data/senior-english-attested-samples.json'),a=require('../curriculum-data/senior-english-coverage.json');assert.equal(a.grammarReferenceSummary.units,d.rows.filter(r=>r.grammar.length).length);assert.equal(a.grammarReferenceSummary.patterns,d.rows.reduce((n,r)=>n+r.grammar.length,0));
 const rows=d.rows.filter(r=>r.grammar.some(g=>g.verificationMethod==='corroborated-public-search-index-excerpts'));assert.equal(rows.length,4);for(const r of rows){const key={subject:'英文',level:r.level,bookId:r.bookId,unit:r.unit};const hit=E.lookup({...key,selected:['文法與句型']});assert.ok(hit.grammar.length);assert.equal(hit.words,undefined);assert.equal(E.lookup({...key,selected:['單字']}).grammar,undefined);assert.equal(E.lookup({...key,bookId:'not-same-book',selected:['文法']}),null);for(const g of hit.grammar){assert.equal(g.status,'teacher-reference-not-publisher-verified');assert.ok(g.sources.length>=2&&g.originalPractice.example&&g.originalPractice.explanation);}}
});

test('senior Chinese supplements cover exact 244 catalogue units and reference original articles and curated words',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),C=require('../curriculum-catalog.cjs');assert.equal(D.rows.length,244);assert.equal(new Set(D.rows.map(r=>r.bookId+'|'+r.unit)).size,244);
 for(const r of D.rows){const book=C.catalog(r.level,'國文').books.find(b=>b.bookId===r.bookId);assert.ok(book?.units.some(u=>u.unit===r.unit));const x=E.lookup({subject:'國文',...r,selected:['主題思想與情境應用','字詞訓詁與句法']});assert.ok(x.article.text.length>=60&&x.dictionary.length);assert.ok(x.dictionary.every(w=>w.source.startsWith('https://dict.')));assert.equal(E.lookup({subject:'英文',...r,selected:['字詞']}),null);assert.equal(E.lookup({subject:'國文',...r,level:'高中三年級',selected:['字詞']}),null);assert.equal(E.lookup({subject:'國文',...r,unit:'未選課文',selected:['字詞']}),null);assert.equal(E.lookup({subject:'國文',...r,selected:['作者作品與文化背景']}),null);}
});
test('Chinese small quota scheduling preserves English balancing, scope and pending dedupe',()=>{
 const E=require('../focused-chinese-supplements.cjs'),D=require('../curriculum-data/senior-chinese-supplements.json');const r=D.rows.find(r=>r.articleId==='teacher'),base={subject:'國文',...r,selected:['主題思想與情境應用','字詞訓詁與句法']};
 const scope={subject:'國文',scopeId,chineseSupplement:E.lookup(base)},history=[];const counts={};
 for(let i=0;i<20;i++){const track=L.selectTrack({scope,presented:history});counts[track]=(counts[track]||0)+1;history.push(obs(i,track));}assert.deepEqual(counts,{'chinese-core':16,'chinese-extension':2,'chinese-pronunciation':1,'chinese-character-form':1});
 const vocabOnly={...scope,chineseSupplement:E.lookup({...base,selected:['字詞訓詁與句法']})};const textOnly={...scope,chineseSupplement:E.lookup({...base,selected:['內容與觀點']})};
 for(let i=0;i<20;i++){assert.notEqual(L.selectTrack({scope:vocabOnly,presented:history.slice(0,i)}),'chinese-extension');assert.ok(['chinese-core','chinese-extension'].includes(L.selectTrack({scope:textOnly,presented:history.slice(0,i)})));}
 assert.equal(L.selectTrack({scope,enabled:false}),'');assert.equal(L.selectTrack({scope:{...scope,chineseSupplement:undefined}}),'');
 const first=L.selectTrack({scope,presented:history.slice(0,4),slot:0}),next=L.selectTrack({scope,presented:history.slice(0,4),pending:[obs(40,first)],slot:0});assert.equal(next,L.selectTrack({scope,presented:history.slice(0,4),slot:1}));
 assert.equal(L.selectTrack({scope:{scopeId,balanced:true,subject:'英文'},presented:history}),'lesson-outline');
 assert.doesNotMatch(L.instruction(scope,'chinese-core'),/自編補充文章/);assert.match(L.instruction(scope,'chinese-extension'),/自編補充文章/);
 assert.doesNotMatch(L.instruction(scope,'chinese-pronunciation'),/shapeDistractors/);assert.doesNotMatch(L.instruction(scope,'chinese-character-form'),/zhuyin/);
});
test('Chinese supplemental candidate checks anchor full text and dictionary answers before independent review',()=>{
 const E=require('../focused-chinese-supplements.cjs'),D=require('../curriculum-data/senior-chinese-supplements.json'),r=D.rows.find(r=>r.articleId==='ideal'),scope={subject:'國文',chineseSupplement:E.lookup({subject:'國文',...r,selected:['主題思想與情境應用','字詞訓詁與句法']})};
 const a=scope.chineseSupplement.article,w=scope.chineseSupplement.dictionary.find(w=>w.word==='籌劃');
 assert.equal(L.candidateIssue({q:'自編補充文章：'+a.text+'何者正確？',question_form:'chinese-extension'},scope,'chinese-extension'),'');
 assert.ok(L.candidateIssue({q:'自編補充文章：只保留標題',question_form:'chinese-extension'},scope,'chinese-extension'));
 const sound={q:'「籌劃」的「籌」字如何讀？',correct:w.sound,wrong:['ㄔㄡ','ㄔㄡˇ','ㄔㄡˋ'],question_form:'chinese-pronunciation'};assert.equal(L.candidateIssue(sound,scope,'chinese-pronunciation'),'');assert.ok(L.candidateIssue({...sound,correct:'ㄔㄡˇ'},scope,'chinese-pronunciation'));
 const form={q:'大家共同____活動，何者字形正確？',correct:w.word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(L.candidateIssue(form,scope,'chinese-character-form'),'');assert.ok(L.candidateIssue({...form,wrong:['甲','乙','丙']},scope,'chinese-character-form'));
 assert.ok(L.candidateIssue(form,scope,'chinese-core'));assert.equal(L.candidateIssue(form,scope,'application'),'');
});

test('every Chinese lesson has a usable shape word and public supplements retain their exact label and full passage',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');for(const r of D.rows){const s=E.lookup({subject:'國文',...r,selected:['語文與表現手法','內容與觀點']});assert.ok(s.eligible.characterForm&&s.eligible.pronunciation);for(const a of s.additionalArticles){const pd=a.kind==='public-domain-supplement';if(pd)assert.ok(a.author&&a.source.startsWith('https://zh.wikisource.org/'));else assert.equal(a.kind,'original-thematic-supplement');const q=(pd?'公版補充閱讀 '+a.author+' '+a.title:'自編補充文章 '+a.title)+'：'+a.text+'何者正確？';assert.equal(E.candidateIssue({q,question_form:'chinese-extension'},{chineseSupplement:s},'chinese-extension'),'');if(pd)assert.ok(E.candidateIssue({q:q.replace('公版補充閱讀','自編補充文章'),question_form:'chinese-extension'},{chineseSupplement:s},'chinese-extension'));}}
 const r=D.rows.find(r=>r.articleId==='teacher'),s={subject:'國文',scopeId,chineseSupplement:E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法','主題思想與情境應用']})};const facets=[{id:'a',concept:'作者生平',name:'作者作品'},{id:'b',concept:'字音辨析',name:'詞語讀音'},{id:'c',concept:'字形辨析',name:'錯別字'},{id:'d',concept:'篇章理解',name:'主旨比較'},{id:'e',concept:'字詞訓詁',name:'詞義解釋'}];assert.deepEqual(E.compatibleTargets(facets,'chinese-pronunciation').map(f=>f.id),['b']);assert.deepEqual(E.compatibleTargets(facets,'chinese-character-form').map(f=>f.id),['c']);assert.deepEqual(E.compatibleTargets(facets,'chinese-extension').map(f=>f.id),['d']);for(let i=0;i<20;i++)assert.equal(L.selectTrack({scope:{...s,availableChineseTracks:['chinese-core']},presented:[]}), 'chinese-core');
});

test('batch 20 alternate passages and available-track quota retain exact scope',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');
 for(const r of D.rows){assert.ok(D.articles[r.articleId]);for(const id of r.additionalArticleIds||[])assert.ok(D.articles[id]);assert.equal(new Set(r.lexicon).size,r.lexicon.length);for(const w of r.lexicon)assert.ok(D.dictionary[w]);}
 for(const id of ['pd-spring-view','pd-ascending','pd-autumn-mountain','pd-send-yuan','pd-yellow-crane','pd-drinking-five','alt-farewell','alt-teacher','alt-landscape','alt-family','alt-ethics','alt-war'])assert.ok(D.rows.some(r=>r.additionalArticleIds?.includes(id)),id);
 for(const w of ['憧憬','眷戀','蹣跚','斑斕','踟躕'])assert.ok(D.rows.some(r=>r.lexicon.includes(w)),w);
 const r=D.rows.find(r=>r.articleId==='farewell'),s={subject:'國文',scopeId,chineseSupplement:E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法','主題思想與情境應用']}),availableChineseTracks:['chinese-core','chinese-extension']},history=[];let extensions=0;
 for(let i=0;i<20;i++){const track=L.selectTrack({scope:s,presented:history});history.push(obs(i,track));if(track==='chinese-extension')extensions++;}assert.equal(extensions,2);
});

test('batch 21 contextual polyphones require the exact selected word and curated sound options',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');const poly=Object.values(D.dictionary).filter(w=>w.pronunciationKind==='context-polyphone');assert.ok(poly.length>=6);for(const w of poly){const other=D.dictionary[w.contrastWord];assert.equal(other.char,w.char);assert.notEqual(other.sound,w.sound);assert.ok(w.soundDistractors.includes(other.sound));assert.equal(new Set([w.sound,...w.soundDistractors]).size,4);const r=D.rows.find(r=>r.lexicon.includes(w.word));assert.ok(r);const s={chineseSupplement:E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法']})};const item={q:'詞語「'+w.word+'」中的「'+w.char+'」字如何讀？',correct:w.sound,wrong:w.soundDistractors,question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(item,s,'chinese-pronunciation'),'');assert.ok(E.candidateIssue({...item,q:item.q+w.contrastWord},s,'chinese-pronunciation'));assert.ok(E.candidateIssue({...item,correct:other.sound,wrong:[w.sound,...w.soundDistractors.filter(x=>x!==other.sound)]},s,'chinese-pronunciation'));assert.ok(E.candidateIssue({...item,wrong:['ㄅㄚ','ㄅㄛ','ㄅㄞ']},s,'chinese-pronunciation'));assert.ok(E.candidateIssue(item,{chineseSupplement:{dictionary:[]}},'chinese-pronunciation'));assert.ok(E.project(s.chineseSupplement,'chinese-pronunciation').dictionary.find(x=>x.word===w.word).soundDistractors);}
});
test('batch 21 source and mapping integrity',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json');for(const id of ["pd-river-snow","pd-bamboo","pd-old-friend","pd-qinhuai","pd-moon-far","pd-baidi","alt-ecology","alt-identity","alt-media","alt-work","alt-art","alt-history"])assert.ok(D.rows.some(r=>r.additionalArticleIds?.includes(id)),id);for(const w of ["蹊蹺","踉蹌","躑躅","蹧蹋","重量","重複","行走","行業","音樂","快樂"])assert.ok(D.rows.some(r=>r.lexicon.includes(w)),w);for(const r of D.rows){assert.equal(new Set(r.additionalArticleIds||[]).size,(r.additionalArticleIds||[]).length);for(const id of r.additionalArticleIds||[])assert.ok(D.articles[id]);}});

test('batch 22 lexical supplement is scoped and opt-in to compatible core concepts',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),X=require('../focused-chinese-lexical.cjs');const r=D.rows.find(r=>r.articleId==='teacher');const ctx={subject:'國文',bookId:r.bookId,lesson:r.unit,selected:[{name:'字詞訓詁與句法'}]};const facet={concept:'詞義辨析',name:'成語運用'};const hit=X.lookup(ctx,[facet]);assert.ok(hit.groups.length);assert.equal(X.lookup({...ctx,subject:'英文'},[facet]),undefined);assert.equal(X.lookup({...ctx,lesson:'未選課文'},[facet]),undefined);assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);assert.equal(X.lookup(ctx,[{...facet,focusedFollowup:true}]),undefined);const opts=hit.groups[0].items.map(i=>i.word);const item={q:'為避免日後災害，應先____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(L.candidateIssue(item,{chineseLexical:hit},'chinese-core'),'');assert.ok(L.candidateIssue({...item,wrong:['甲','乙','丙']},{chineseLexical:hit},'chinese-core'));assert.ok(L.candidateIssue(item,{},'chinese-core'));assert.match(L.instruction({...ctx,chineseLexical:hit},'chinese-core'),/國文詞義補充資料/);assert.doesNotMatch(L.instruction({...ctx,chineseLexical:hit},'chinese-pronunciation'),/國文詞義補充資料/);for(const sense of D.lexicalStudy.classicalSenses.filter(s=>!s.workTitles)){const row=D.rows.find(r=>new RegExp(sense.lessonPattern).test(r.unit));assert.ok(row);const h=X.lookup({...ctx,bookId:row.bookId,lesson:row.unit},[facet]);const q=sense.title+'：'+sense.quote+'；「'+sense.word+'」是何義？';const v={q,correct:sense.meaning,wrong:sense.wrong,question_form:'chinese-classical-sense'};assert.equal(L.candidateIssue(v,{chineseLexical:h},'chinese-core'),'');assert.ok(L.candidateIssue({...v,q:'無原文'},{chineseLexical:h},'chinese-core'));assert.ok(L.candidateIssue({...v,correct:sense.wrong[0],wrong:[sense.meaning,...sense.wrong.slice(1)]},{chineseLexical:h},'chinese-core'));}});

test('lesson lexicon exact edition keys and source-anchored preferred practice',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');assert.equal(D.lessonLexicon.rows.length,244);assert.equal(new Set(D.lessonLexicon.rows.map(r=>JSON.stringify([r.level,r.bookId,r.unit]))).size,244);for(const row of D.lessonLexicon.rows){assert.equal(row.publisherNotesVerified,false);const base={subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true};const s=E.lookup(base);assert.ok(s);const sound=E.project(s,'chinese-pronunciation').dictionary;if(!row.wordIds.length){assert.ok(sound.every(w=>!w.evidenceTier));continue;}assert.ok(sound.every(w=>w.evidenceTier==='public-original-excerpt'&&row.wordIds.includes(w.word)&&w.quote.includes(w.word)));for(const w of sound){const all=['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x);const v={q:'公版原作 '+w.title+'：'+w.quote+'。「'+w.char+'」字怎麼讀？',correct:w.sound,wrong:w.soundDistractors||all.filter(x=>x!==w.sound),question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'');assert.ok(E.candidateIssue({...v,q:'「'+w.word+'」的「'+w.char+'」字怎麼讀？'},{chineseSupplement:s},'chinese-pronunciation'));}const shapes=E.project(s,'chinese-character-form').dictionary.filter(w=>w.evidenceTier);for(const w of shapes){const v={q:'公版原作 '+w.title+'：'+w.quote.replace(w.word,'____')+'。請填字形。',correct:w.word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...v,q:'一般語境____'},{chineseSupplement:s},'chinese-character-form'));}assert.equal(E.lookup({...base,bookId:'not-real'}),null);}});

test('batch 24 exact original sense and contextual pronunciation stay in their lesson',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');const r=D.lessonLexicon.rows.find(r=>r.wordIds.includes('數'));assert.ok(r);const scope={chineseSupplement:E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法'],preferLessonWords:true})};const w=E.project(scope.chineseSupplement,'chinese-pronunciation').dictionary.find(x=>x.word==='數');const raw={q:'公版原作 鴻門宴：范增數目項王。「數」如何讀？',correct:w.sound,wrong:w.soundDistractors,question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(raw,scope,'chinese-pronunciation'),'');assert.ok(E.candidateIssue({...raw,correct:'ㄕㄨˋ',wrong:['ㄘㄨˋ','ㄕㄨˇ','ㄘㄨˊ']},scope,'chinese-pronunciation'));const facet={concept:'詞義辨析',name:'古今異義'};for(const sense of D.lexicalStudy.classicalSenses.filter(s=>s.workTitles)){const row=D.rows.find(r=>{const p=require('../focused-language-evidence.cjs').lookup({subject:'國文',...r});return p&&sense.workTitles.includes(p.title)&&p.excerpts.includes(sense.quote);});assert.ok(row);const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]};const hit=X.lookup(ctx,[facet]);assert.ok(hit.senses.some(s=>s.id===sense.id));const v={q:sense.title+'：'+sense.quote+'；「'+sense.word+'」意義為何？',correct:sense.meaning,wrong:sense.wrong,question_form:'chinese-classical-sense'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue({...v,q:sense.title+'：「'+sense.word+'」意義為何？'},hit,'chinese-core'));}});

test('batch 25 newly sourced words match exact works and component selections',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),P=require('../focused-language-evidence.cjs');const words=["句讀","林壑","傴僂","嵐","矜","潺潺","簟","皎"];for(const word of words){const e=D.lessonLexicon.entries.find(x=>x.word===word);assert.ok(e&&e.quote.includes(word)&&e.source.startsWith('https://dict.revised.moe.edu.tw/'));const rows=D.lessonLexicon.rows.filter(r=>r.wordIds.includes(word));assert.ok(rows.length);for(const row of rows){const work=P.lookup({subject:'國文',...row});assert.ok(work&&e.workTitles.includes(work.title));const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word));}const other=D.lessonLexicon.rows.find(r=>!r.wordIds.includes(word));const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word&&w.evidenceTier));}for(const row of D.lessonLexicon.rows){assert.equal(new Set(row.wordIds).size,row.wordIds.length);assert.equal(row.publisherNotesVerified,false);}});

test('batch 26 source-bound novels and lyrics support reading and safe spelling',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),P=require('../focused-language-evidence.cjs');for(const word of ["蘸","桑梓","癩蝦蟆","倭墮髻","緗","杜康","執手","的盧"]){const e=D.lessonLexicon.entries.find(w=>w.word===word);assert.ok(e&&e.quote.includes(e.word)&&e.textCheckedAt);const rows=D.lessonLexicon.rows.filter(r=>r.wordIds.includes(word));assert.ok(rows.length);for(const row of rows){const work=P.lookup({subject:'國文',...row});assert.ok(work&&e.workTitles.includes(work.title));const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word));if(e.shapeDistractors.length===3){const q='公版原作 '+e.title+'：'+e.quote.replace(word,'____')+'。請填字形。';const item={q,correct:word,wrong:e.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(item,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...item,q:q+word},{chineseSupplement:s},'chinese-character-form'));}}}const a=D.lessonLexicon.entries.find(w=>w.word==='的盧');assert.equal(a.shapeDistractors.length,0);assert.match(a.variantNote,/的顱/);});

test('batch 27 source-bound classical selections and modern poetry remain scoped',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),P=require('../focused-language-evidence.cjs');for(const word of ["肯綮","硎","短褐","度","荇","溯","瞥然","萇弘化碧"]){const e=D.lessonLexicon.entries.find(w=>w.word===word);assert.ok(e&&e.quote.includes(word)&&e.source.startsWith('https://dict.revised.moe.edu.tw/')&&e.textCheckedAt);const rows=D.lessonLexicon.rows.filter(r=>r.wordIds.includes(word));assert.ok(rows.length);for(const row of rows){const work=P.lookup({subject:'國文',...row});assert.ok(work&&e.workTitles.includes(work.title));const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word));if(e.shapeDistractors.length===3){const item={q:'公版原作 '+e.title+'：'+e.quote.replace(word,'____')+'。請填字形。',correct:word,wrong:e.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(item,{chineseSupplement:s},'chinese-character-form'),'');}if(word==='度'){const v={q:'公版原作 '+e.title+'：'+e.quote+'。「度」如何讀？',correct:e.sound,wrong:e.soundDistractors,question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'');assert.ok(E.candidateIssue({...v,q:v.q+' 寧信度'},{chineseSupplement:s},'chinese-pronunciation'));}}const unrelated=D.lessonLexicon.rows.find(r=>!r.wordIds.includes(word));const s=E.lookup({subject:'國文',...unrelated,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word&&w.evidenceTier));}});

test('batch 28 verified word mappings and batch classical meanings preserve exact lesson scope',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),P=require('../focused-language-evidence.cjs');for(const word of ["陟","奩","宛然","悒悒","麈尾","筵席","不暇","曲筆","更籌","玉漏"]){const e=D.lessonLexicon.entries.find(x=>x.word===word);assert.ok(e.quote.includes(word)&&e.textCheckedAt);const rows=D.lessonLexicon.rows.filter(r=>r.wordIds.includes(word));assert.ok(rows.length);for(const r of rows){assert.ok(e.workTitles.includes(P.lookup({subject:'國文',...r}).title));const s=E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(s.eligible.pronunciation);assert.ok(E.project(s,'chinese-pronunciation').dictionary.some(w=>w.word===word));}}for(const id of ["xiang-sanwu","xiang-yi","drunk-yiwen","chushi-cheng","chushi-qin","chushi-yuan","red-xing","lake-dao","candle-yin","guest-ke","unity-ji2","hong-yi","laoshan-kan","laoshan-yin","lugang-you","lugang-fu","yueyang-ju","left-er","left-geng","fisher-ju","reed-zu","feng-ze","feng-shi","feng-shuo","boat-huan","mountain-he"]){const x=D.lexicalStudy.classicalSenses.find(s=>s.id===id);assert.ok(x&&x.quote.includes(x.word)&&new Set([x.meaning,...x.wrong]).size===4);assert.ok(D.rows.some(r=>{const w=P.lookup({subject:'國文',...r});return w&&x.workTitles.includes(w.title)&&w.excerpts.includes(x.quote);}));}});

test('batch 28 second pass adds Taiwanese prose without assuming publisher versions',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),P=require('../focused-language-evidence.cjs');for(const word of ["糴","悵惘","戕"]){const w=D.lessonLexicon.entries.find(x=>x.word===word);assert.ok(w&&w.quote.includes(word));for(const r of D.lessonLexicon.rows.filter(r=>r.wordIds.includes(word))){assert.equal(r.publisherNotesVerified,false);assert.ok(w.workTitles.includes(P.lookup({subject:'國文',...r}).title));const s=E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法'],preferLessonWords:true});assert.ok(E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word));}}});

test('all 244 units have public supplementary reading and runtime pools include scoped modern and general vocabulary',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');
 const seen=new Set(),general=new Set(),direct=new Set(),modernSeen=new Set();
 for(const r of D.rows){
  const s=E.lookup({subject:'國文',...r,selected:['主題思想與情境應用','字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});
  const reading=E.project(s,'chinese-extension');assert.ok(reading.additionalArticles.some(a=>a.kind==='public-domain-supplement'),r.unit);
  for(const id of [r.articleId,...r.additionalArticleIds])seen.add(id);
  const sound=E.project(s,'chinese-pronunciation').dictionary,shape=E.project(s,'chinese-character-form').dictionary;
  for(const w of [...sound,...shape]){if(w.evidenceTier)direct.add(w.word);else if(w.referenceKind)modernSeen.add(w.word);else general.add(w.word);}
  for(const w of sound.filter(w=>w.referenceKind)){const all=['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x);const v={q:'課文相關詞彙 '+w.title+'：「'+w.word+'」的「'+w.char+'」怎麼讀？',correct:w.sound,wrong:w.soundDistractors||all.filter(x=>x!==w.sound),question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'');assert.ok(E.candidateIssue({...v,q:v.q.replace('課文相關詞彙','公版原作')},{chineseSupplement:s},'chinese-pronunciation'));}
 }
 assert.equal(seen.size,Object.keys(D.articles).length);
 assert.equal(direct.size,D.lessonLexicon.entries.length);
 assert.equal(general.size,Object.keys(D.dictionary).length);
 assert.equal(modernSeen.size,4);
 for(const ref of D.lessonLexicon.publisherScopedReferences){const s=E.lookup({subject:'國文',...ref,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});const words=E.project(s,'chinese-pronunciation').dictionary;for(const id of ref.reusableExistingWordIds)assert.ok(words.some(w=>w.word===id));}
});

test('batch 33 all new thematic words have exact mapped runtime supply and contextual polyphones',()=>{const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs');for(const word of ["反駁","駁斥","辯駁","謹慎","審慎","慎重","諷刺","譏諷","嘲諷","惋惜","寂寥","蕭瑟","縝密","縱容","倉促","妥協","協調","踐踏","蹂躪","啟迪","啟發","遷徙","遷移","梗概","角度","差異","傳記","傳承","參加","參差","供給","供奉","差別","出差"]){const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length);for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});const v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong:w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),question_form:'chinese-pronunciation'};assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'');}const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}}const w=D.dictionary['澄清'],r=D.rows.find(r=>r.lexicon.includes(w.word)),s=E.lookup({subject:'國文',...r,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});assert.equal(E.candidateIssue({q:'他公開說明事實，以____誤會。',correct:w.word,wrong:w.shapeDistractors,question_form:'chinese-character-form'},{chineseSupplement:s},'chinese-character-form'),'');assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===w.word));});


test('batch 34 mapped thematic vocabulary and idiom group are available only in compatible scopes',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["俯瞰","仰望","眺望","凝望","迂迴","迴響","綺麗","絢麗","瑰麗","璀璨","陶冶","薰陶","憔悴","佇立","徬徨","忐忑","愧疚","沮喪","惆悵","徘徊","迂腐","歸咎","壓抑","逼迫","衡量","反思","稱讚","稱職","反省","節省","強迫","強壯","累積","勞累"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);
  assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){
   const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true});
   const wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound);
   const v={q:'「'+word+'」中的「'+w.char+'」字如何讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord)assert.ok(E.candidateIssue({...v,q:v.q+' '+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));
   if(w.shapeDistractors.length===3){const p={q:'請選出符合所述詞義的正確字形：'+w.meaning+'，____。',correct:w.word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const group=D.lexicalStudy.idiomGroups.find(g=>g.id==='learning-depth-and-pace'),facet={concept:'詞義辨析',name:'成語運用'};
 assert.equal(new Set(group.items.map(i=>i.word)).size,4);
 for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=group.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(g=>g.id===group.id),mapped);if(mapped){const opts=group.items.map(i=>i.word),v={q:'先熟悉基本操作，再逐步練習複雜技巧，這種學習方式稱為____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}
});


test('batch 35 exact lesson maps, distinct sound and spelling options, and contextual idioms',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["埋怨","埋藏","背負","背叛","調整","調查","假設","假期","處事","處所","露水","露面","倒立","跌倒","散步","散文","鞭策","懈怠","挫折","堅毅","堅韌","毅力","怠惰","驅策","譴責","詆毀","詭辯","敷衍","隱瞞","隱諱","蒙蔽","喧囂","靜謐","寧謐","澎湃","蜿蜒","崎嶇","奔波","投奔","剎那","霎時","頃刻","瞬息","抱怨","埋沒"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['persistence-and-efficiency','sincerity-and-conduct']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='persistence-and-efficiency'?'實驗屢次失敗，他仍繼續改良方法，始終____。':'他嘴上贊成朋友的計畫，內心其實反對，真是____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 36 verified dictionary links, contextual readings, and compatible idiom scope',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 assert.equal(D.dictionary['澎湃'].zhuyin,'ㄆㄥ ㄆㄞˋ');
 for(const word of ["著作","著力","數落","數量","和睦","附和","不禁","禁令","磨練","石磨","相逢","相貌","結巴","結束","拮据","窘迫","匱乏","寬裕","窘困","貧乏","窮困","充裕","咀嚼","醞釀","斐然","釀製","論著","專著","著述","閒暇","匡正","釀成","寒噤"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」字怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['adaptability-and-rules','help-and-harm']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='adaptability-and-rules'?'他明知河水已改道，卻仍依原來的渡河位置尋找遺失物，無異於____。':'同學家中突然失火無處可住，他立即提供住所，堪稱____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 37 scoped source-linked vocabulary and evidence-based idiom contrasts',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 assert.equal(D.dictionary['澎湃'].source,'https://dict.concised.moe.edu.tw/dictView.jsp?ID=2890');
 for(const word of ["應該","應急","薄弱","薄荷","折騰","折扣","解釋","解送","記載","載重","氣餒","懊悔","悔恨","後悔","剝削","榨取","壓榨","宰割","掣肘","遏止","遏制","竄改","削減","謄寫","編纂","撰寫","撰述","撰文","彙編","繕寫","謄錄","記述","甄選","遴選","草擬"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['emphasis-and-proportion','evidence-and-independent-judgment']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='emphasis-and-proportion'?'文章原本已頗完整，結尾添上一句精妙評論，使全文更加有力，真是____。':'他先查閱原始紀錄、比對觀測數據，再修正自己的結論，做到了____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 38 thematic dictionary vocabulary, paired readings and scoped idioms',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["校對","校園","縫紉","縫隙","扁舟","扁平","詮釋","闡述","闡釋","剖析","辨析","校訂","勘誤","鑑賞","補白","揣測","揣摩","揣度","臆度","臆測","猜測","推想","辨別","辨明","辨識","鑑別","判別","分辨","區別","識別","辯解","辯論","辯證","申辯","徵求","酌情","徵兆","徵候","警兆","前兆","勘察","勘查","勘測","勘驗","縫合","接縫","解剖","剖開"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['imitation-and-originality','attention-and-decision']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='imitation-and-originality'?'他不顧身形照搬別人的服裝搭配，反而顯得不協調，無異於____。':'他每見到一種新興才藝便放棄原先的學習目標，總是____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 39 dictionary scope, Taiwan readings and compatible lexical choices',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const [a,b] of [['提防','提拔'],['泊車','湖泊'],['勁敵','勁頭']]){assert.ok(!D.dictionary[a].contrastWord&&!D.dictionary[b].contrastWord);}
 assert.equal(D.dictionary['提防'].sound,'ㄊㄧˊ');assert.equal(D.dictionary['湖泊'].sound,'ㄅㄛˊ');assert.equal(D.dictionary['勁頭'].sound,'ㄐㄧㄥˋ');
 for(const word of ["咽喉","嗚咽","冠軍","衣冠塚","漂浮","漂白","勉勵","勸勉","勉強","提拔","提攜","懇切","誠懇","誠信","慷慨","吝嗇","饋贈","謙遜","謙卑","恭敬","虔誠","懇辭","跋扈","驕縱","桀驁","倨傲","藐視","蔑視","輕蔑","睥睨","漠視","恪守","提防","防備","戒備","警戒","勁敵","勁頭","泊車","湖泊","漂流","哽咽"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['humility-and-self-regard','commitment-and-speech']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='humility-and-self-regard'?'他雖然成就非凡，卻仍謙虛聽取不同意見，真是____。':'他答應照顧朋友的家人，即使遭遇困難也確實履約，堪稱____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 40 verified paired readings, same-sound exceptions, and achievement idioms',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 assert.equal(D.dictionary['模樣'].sound,'ㄇㄛˊ');assert.equal(D.dictionary['模型'].sound,'ㄇㄛˊ');assert.ok(!D.dictionary['模樣'].contrastWord&&!D.dictionary['模型'].contrastWord);
 assert.ok(!["差遣","差錯","奔喪","喪失","盛飯","盛大","降落","投降","行列","行為","模樣","模型","角落","姿態","舛錯","失誤","閃失","排列","淪喪","樂意","舉動","行動","隆重","盛況","樂器","感染","傳染","自傳","著陸","屏障"].includes('角色'));
 for(const word of ["差遣","差錯","奔喪","喪失","盛飯","盛大","降落","投降","行列","行為","模樣","模型","角落","姿態","舛錯","失誤","閃失","排列","淪喪","樂意","舉動","行動","隆重","盛況","樂器","感染","傳染","自傳","著陸","屏障"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  if(w.contrastWord)assert.match(w.sourceBasis,/full reading checked/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['achievement-and-setbacks','perspective-and-ambition']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='achievement-and-setbacks'?'平時默默無聞的他首次參賽便奪得冠軍，令人驚訝，堪稱____。':'他制定計畫時兼顧未來十年的資源與發展，不只看眼前利益，可謂____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 41 source-evidence distinctions and scoped Chinese word and idiom supply',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["星宿","繫鞋帶","稟告"])assert.match(D.dictionary[word].sourceBasis,/character entry explicitly lists/);
 for(const word of ["房間","間接","參閱","人參","暈倒","日暈","宿舍","星宿","繫念","繫鞋帶","暈眩","纖維","嘔吐","脆弱","孱弱","羸弱","纖細","稟賦","驀然","倏忽","踴躍","蹤跡","閃爍","燦爛","凜冽","凜然","稟告","蕭條"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['fear-and-composure','change-and-time']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='fear-and-composure'?'警報突然響起，其他人慌張失措，他卻像平日一樣冷靜指揮大家離開，堪稱____。':'這項設備二十年來完全沒有改變，連外觀和功能都維持原狀，可說是____。',correct:opts[3],wrong:opts.slice(0,3),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 42 evidence-tiered readings and scoped cooperation and remedy idioms',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 assert.match(D.dictionary['厭惡'].sourceBasis,/Revised Dictionary/);
 assert.equal(D.dictionary['傳播'].zhuyin,'ㄔㄨㄢˊ ㄅㄛˋ');
 for(const word of ["朝陽","朝廷","鮮明","鮮少","中間","中毒","空間","空缺","興奮","興趣","惡劣","厭惡","難得","災難","鮮豔","彰顯","朝政","激動","傳說","傳播","塞車"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ['cooperation-and-divergence','root-cause-and-remedy']){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='cooperation-and-divergence'?'上游的防洪設施一旦失效，下游村落也會遭殃，兩者有如____。':'只擦乾地板無法停止漏水，他關閉水源以消除漏水的來源，這才是____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 43 scoped contextual polyphones, spelling and idiom evidence',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["參與","與其","旋轉","旋風","珍藏","寶藏","種類","種植","方便","盡力","竭力","傾力","極力","開闢","開墾","復辟","轉折"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.sourceBasis,/official Concised Dictionary/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){
   const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){const other=D.dictionary[w.contrastWord];assert.equal(other.contrastWord,word);assert.ok(wrong.includes(other.sound));assert.ok(row.lexicon.includes(other.word));assert.ok(E.candidateIssue({...v,q:v.q+other.word},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ["direction-and-judgment","expression-and-implication"]){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='direction-and-judgment'?'他希望減少浪費，卻不斷購買用不上的物品，行為與目標____。':'主持人一開始就提出今天要討論的主題，完全沒有迂迴鋪陳，可說是____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 44 scope-safe polyphones and educational idiom contrasts',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 const words=["堵塞","要塞","屏息","屏風","率領","效率","曲折","曲調","假裝","假日","當然","上當","酬勞","酬謝","祕訣","訣竅","矜持","供詞","口供","折服","傳統","傳奇","貽誤","盤桓","忌憚","寧靜"];
 for(const word of words){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 assert.equal(D.dictionary['供詞'].sound,'ㄍㄨㄥ');assert.equal(D.dictionary['口供'].sound,'ㄍㄨㄥ');
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ["teaching-method-and-equity","progress-and-self-limitation"]){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),correctIndex=1,v={q:id==='teaching-method-and-equity'?'教師依學生的個別能力設計不同練習，讓每人依適合的方式學習，這是____。':'作品已達優良水準，作者仍反覆檢討細節，希望更進一步改善品質，這是____。',correct:opts[correctIndex],wrong:opts.filter((_,i)=>i!==correctIndex),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 45 contextual readings, rhetorical vocabulary and source-tiered idioms',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["航行","銀行","省略","省親","稱號","對稱","好奇","友好","航程","盡頭","渲染","晦暗","譬喻","烘托","比擬","襯托"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 for(const id of ["integrity-and-public-action","speech-evidence-and-certainty"]){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:id==='integrity-and-public-action'?'他自己原本不受影響，仍公開發言替遭受不公平待遇的同事主持公道，可說是____。':'這次旅行他親眼看見火山噴發，也親耳聽見隆隆聲響，這是他____的經歷。',correct:opts[id==='integrity-and-public-action'?3:1],wrong:opts.filter((_,i)=>i!==(id==='integrity-and-public-action'?3:1)),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 46 contextual readings and emotional-state idioms remain scope-bound',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["縱橫","橫財","畜牧","畜生","可汗","血汗","調皮","調動","欣慰","憤懣","懊喪","悵然","惘然","惶恐","惶惑","欣然","恐懼"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'},g=D.lexicalStudy.idiomGroups.find(g=>g.id==='emotional-state-and-relief');
 assert.equal(new Set(g.items.map(i=>i.word)).size,4);
 for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===g.id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:'長達數月的繁重任務終於完成，他放下心中的壓力，頓覺____。',correct:opts[0],wrong:opts.slice(1),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}
});


test('batch 47 dictionary readings and compatibility idioms stay within selected units',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["殷勤","殷紅","彈奏","彈丸","禪宗","禪讓","伺候","窺伺","繚繞","迴盪","迴旋","嫻熟","棋譜","詼諧","幽默","祈求","冀望","迸發","踱步","侍奉","服侍","侍候"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 assert.equal(D.dictionary['嫻熟'].zhuyin,'ㄒㄧㄢˊ ㄕㄡˊ');
 assert.equal(D.dictionary['踱步'].sound,'ㄉㄨㄛˋ');
 const facet={concept:'詞義辨析',name:'成語運用'},g=D.lexicalStudy.idiomGroups.find(g=>g.id==='compatibility-and-appearance');
 assert.equal(new Set(g.items.map(i=>i.word)).size,4);
 for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===g.id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:'展覽將細緻的木雕與柔和的燈光搭配，讓雕刻紋理和光影層次各自更加突出，兩者____。',correct:opts[2],wrong:opts.filter((_,i)=>i!==2),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}
});


test('batch 48 verified word readings and literary contrasts remain in selected scope',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 assert.ok(Object.keys(D.dictionary).length>=500);
 for(const word of ["切磋","切身","民間","間諜","折疊","縹緲","氤氳","間隔","削弱","切割","蒼涼","蒼翠","澄澈","減弱","蒼茫","旖旎","切斷","折斷","分隔","切實","睿智","恣意","人間"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 assert.equal(D.dictionary['削弱'].sound,'ㄒㄩㄝˋ');assert.equal(D.dictionary['間隔'].sound,'ㄐㄧㄢˋ');assert.equal(D.dictionary['切磋'].sound,'ㄑㄧㄝ');assert.equal(D.dictionary['切身'].sound,'ㄑㄧㄝˋ');assert.equal(D.dictionary['睿智'].shapeDistractors.length,0);
 const facet={concept:'詞義辨析',name:'成語運用'},g=D.lexicalStudy.idiomGroups.find(g=>g.id==='writing-quality-and-depth');
 assert.equal(new Set(g.items.map(i=>i.word)).size,4);
 for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===g.id),mapped);if(mapped){const opts=g.items.map(i=>i.word),v={q:'這份研究報告只匆匆列出現象，完全未分析原因或證據，論述流於____。',correct:opts[3],wrong:opts.slice(0,3),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}
});


test('batch 49 verified readings and decision idioms stay within scope',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["長度","長輩","少年","少許","程度","猜度","塞責","塞內","分量","分寸","堤防","蓬勃","提倡","便捷","夾雜","夾克","角逐","關口","水準"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 const stems={'fairness-and-private-interest':['他為使親友取得補助款，故意偽造審核文件，這種行為屬於____。',2],'response-to-pressure':['他明知排放廢水會使後續整治代價更高，卻為節省眼前開銷而採取此法，無異於____。',2],'income-and-expenditure':['他一方面承接新業務增加收入，另一方面減少不必要的採購，這種做法稱為____。',3]};
 for(const id of Object.keys(stems)){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),[q,k]=stems[id],v={q,correct:opts[k],wrong:opts.filter((_,i)=>i!==k),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});


test('batch 50 contextual polyphones and preparation and reasoning idioms stay in selected units',()=>{
 const D=require('../curriculum-data/senior-chinese-supplements.json'),E=require('../focused-chinese-supplements.cjs'),X=require('../focused-chinese-lexical.cjs');
 for(const word of ["挑選","挑戰","背包","背影","懸崖","窺測","揀選","磋商","諮詢","韶光","寡人"]){
  const w=D.dictionary[word],rows=D.rows.filter(r=>r.lexicon.includes(word));assert.ok(rows.length,word);assert.match(w.source,/^https:\/\/dict\.concised\.moe\.edu\.tw\/dictView\.jsp\?ID=\d+$/);assert.equal(w.zhuyin.split(' ')[word.indexOf(w.char)],w.sound);
  for(const row of rows){const s=E.lookup({subject:'國文',...row,selected:['字詞訓詁與句法'],preferLessonWords:true,includeAllWords:true}),wrong=w.soundDistractors||['','ˊ','ˇ','ˋ'].map(x=>w.sound.replace(/[ˊˇˋ]/g,'')+x).filter(x=>x!==w.sound),v={q:'「'+word+'」中的「'+w.char+'」怎麼讀？',correct:w.sound,wrong,question_form:'chinese-pronunciation'};
   assert.equal(E.candidateIssue(v,{chineseSupplement:s},'chinese-pronunciation'),'',word);
   if(w.contrastWord){assert.equal(D.dictionary[w.contrastWord].contrastWord,word);assert.ok(row.lexicon.includes(w.contrastWord));assert.ok(E.candidateIssue({...v,q:v.q+w.contrastWord},{chineseSupplement:s},'chinese-pronunciation'));assert.ok(E.candidateIssue({...v,correct:wrong[0],wrong:[w.sound,...wrong.slice(1)]},{chineseSupplement:s},'chinese-pronunciation'));}
   if(w.shapeDistractors.length===3){const p={q:'請選出表示下列詞義的正確字形：'+w.meaning+'，____。',correct:word,wrong:w.shapeDistractors,question_form:'chinese-character-form'};assert.equal(E.candidateIssue(p,{chineseSupplement:s},'chinese-character-form'),'');assert.ok(E.candidateIssue({...p,q:p.q+word},{chineseSupplement:s},'chinese-character-form'));}
  }
  const other=D.rows.find(r=>!r.lexicon.includes(word));if(other){const s=E.lookup({subject:'國文',...other,selected:['字詞訓詁與句法'],includeAllWords:true});assert.ok(!E.project(s,'chinese-pronunciation').dictionary.some(x=>x.word===word&&!x.evidenceTier&&!x.referenceKind));}
 }
 const facet={concept:'詞義辨析',name:'成語運用'};
 const stems={'preparation-and-execution':['實驗尚未開始，他依照既定操作流程，逐項完成器材檢查與設定，整個程序____。',2],'reasoning-and-problem-solving':['老師只示範一題，學生便自行推導出三道同類題目的解法，展現了____的能力。',3]};
 for(const id of Object.keys(stems)){const g=D.lexicalStudy.idiomGroups.find(g=>g.id===id);assert.equal(new Set(g.items.map(i=>i.word)).size,4);for(const row of D.rows){const ctx={subject:'國文',bookId:row.bookId,lesson:row.unit,selected:[{name:'字詞訓詁與句法'}]},hit=X.lookup(ctx,[facet]),mapped=g.themes.includes(row.articleId);assert.equal(!!hit?.groups.some(x=>x.id===id),mapped);if(mapped){const opts=g.items.map(i=>i.word),[q,k]=stems[id],v={q,correct:opts[k],wrong:opts.filter((_,i)=>i!==k),question_form:'chinese-idiom'};assert.equal(X.candidateIssue(v,hit,'chinese-core'),'');assert.ok(X.candidateIssue(v,hit,'chinese-pronunciation'));assert.equal(X.lookup(ctx,[{concept:'作者觀點',name:'主旨'}]),undefined);}}}
});
