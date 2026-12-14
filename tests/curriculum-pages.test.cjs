const test=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const {join}=require('node:path');const {execFileSync}=require('node:child_process');const base=join(__dirname,'../public');const read=p=>readFileSync(join(base,p),'utf8');const pages=read('cultivation/curriculum-pages.js'),scope=read('cultivation/curriculum-scope.js'),studio=read('cultivation/scope-fullscreen.js'),css=read('styles/curriculum-studio.css'),main=read('main.js');
test('paginated curriculum module loads after data selector and fullscreen wrapper',()=>{
  execFileSync(process.execPath,['--check',join(base,'cultivation/curriculum-pages.js')]);
  const pos=p=>main.indexOf("'./cultivation/"+p+".js'");
  assert.ok(pos('curriculum-scope')>=0&&pos('curriculum-scope')<pos('scope-fullscreen'));
  assert.ok(pos('scope-fullscreen')<pos('curriculum-pages'));
  assert.match(studio,/window\.resetCurriculumPages\?\.\(\)/);
});
test('three progressive pages retain chapter selection with visible edition and semester controls',()=>{
  assert.match(pages,/\['cs-grade','cs-subject'\]/);
  assert.match(pages,/\['選年級','選科目','選章節'\]/);
  assert.doesNotMatch(pages,/cs-cards-3|cs-cards-4/);
  assert.match(pages,/cs-catalog-field/);
  assert.match(pages,/setPage\(Math\.min\(2,stage\+1\)\)/);
  assert.match(pages,/native\.dispatchEvent\(new Event\('change',\{bubbles:true\}\)\)/);
  assert.match(pages,/const last=\$\('cs-stage-2'\)/);
  assert.match(pages,/last\.append\(catalogFields,search,tools,chapter,message\)/);
  assert.doesNotMatch(pages,/\$\('cs-add'\)|chapter,add/);
  assert.match(pages,/window\.openCurriculumPage=page/);
  assert.match(pages,/id="cs-prev" class="cs-back"/);
  assert.doesNotMatch(pages,/cs-page-tab-|cs-page-path|cs-page-progress|cs-page-tabs/);
  assert.match(pages,/if\(active===0\) window.closeCurriculumStudio\?\.\(\)/);
  assert.match(pages,/id="cs-stage-/);
  assert.match(pages,/id="cs-cards-/);
  assert.match(pages,/\$\('ss-tab-cart'\)\?\.click\(\)/);
  assert.match(scope,/curriculum:options-ready/);
  assert.match(scope,/async function loadCatalogue/);
  assert.match(scope,/AUTO_TERM='全學年'/);
  assert.match(scope,/function addChecked\(\)/);
  assert.match(scope,/setChapterSelection\(i,c\.checked\)/);
  assert.match(scope,/setTopicSelection\(i,j,box\.checked\)/);
  assert.match(scope,/el\('cs-all'\)\.onclick=selectAllCurrentChapters/);
  assert.match(scope,/el\('cs-clear'\)\.onclick=clearCurrentSelection/);
  assert.doesNotMatch(scope,/id="cs-add"/);
  assert.doesNotMatch(scope,/項待加入/);
});
test('only one stage is visible while pages support scrolling, progress and mobile tiles',()=>{
  assert.match(pages,/item\.hidden = i!==active/);
  assert.match(pages,/setPage\(active-1\)/);
  assert.match(pages,/back\.textContent = active===0\s*\? \(window\.curriculumStudioReturnPage\?\.\(\) === 'page-quiz' \? '← 返回問道試煉' : '← 返回設定'\)\s*: '← 返回上一步'/);
  assert.doesNotMatch(css,/cs-page-tab|cs-page-path|cs-page-progress|cs-pages-top/);
  assert.match(css,/#scope-studio \.cs-scope \.cs-back/);
  assert.match(css,/#scope-studio \.cs-stage\[hidden\]\{display:none!important\}/);
  assert.match(css,/#scope-studio \.cs-choice-grid/);
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/#scope-studio \.cs-scope \.cs-choice\.is-selected/);
});

test('compact senior range view keeps source details and custom range available without repeated visual noise',()=>{
 assert.match(pages,/<details class="cs-range-panel"/);
 assert.match(pages,/evidenceHelp\.id='cs-evidence-help'/);
 assert.match(pages,/cs-course-context/);
 assert.match(scope,/cs-evidence-label/);
 assert.match(scope,/cs-selected-points/);
 assert.match(scope,/cs-selected-copy/);
 assert.match(css,/\.cs-topic-picker:not\(\[open\]\)>label\{display:none!important\}/);
 assert.match(css,/\.cs-senior-lessons\{grid-template-columns:minmax\(0,1fr\)!important/);
});
