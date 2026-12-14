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
