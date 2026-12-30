const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = join(__dirname, '..');
const cacheSource = readFileSync(join(root, 'public/solo-question-cache.js'), 'utf8');
const legacy = readFileSync(join(root, 'public/main-legacy.js'), 'utf8');
const main = readFileSync(join(root, 'public/main.js'), 'utf8');
const index = readFileSync(join(root, 'public/index.html'), 'utf8');
const xianxia = readFileSync(join(root, 'public/xianxia.css'), 'utf8');
const server = readFileSync(join(root, 'server.js'), 'utf8');
const scope = (path = '數學/代數', level = '國中一年級') =>
  JSON.stringify({ mode: 'focused', path, level });
const makeQuiz = (q) => ({
  data: { q, opts: ['正解', '錯誤'], ans: 0, exp: '解析' },
  rank: '練氣', badge: '🎯 數學 | 代數'
});

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    dump() { return new Map(data); }
  };
}
function cacheAPI() {
  const context = {
    JSON, Number, Array, String, Object,
    QAQuestionVisualEngine: require('../public/cultivation/question-visual-engine.js'),
    QAAnswerConclusion: require('../public/cultivation/answer-conclusion.js')
  };
  vm.createContext(context);
  vm.runInContext(cacheSource.replaceAll('export const ', 'const ')
    .replaceAll('export function ', 'function ')
    + '\n;globalThis.__cache = { createSoloQuestionCache, SOLO_QUESTION_CACHE_KEY };', context);
  return context.__cache;
}

test('reload drops a conflicting signed active question and preserves valid prefetched questions', () => {
  assert.ok(index.indexOf('src="cultivation/answer-conclusion.js"') > 0);
  assert.ok(index.indexOf('src="cultivation/answer-conclusion.js"') < index.indexOf('src="main.js?v='));
  const { createSoloQuestionCache, SOLO_QUESTION_CACHE_KEY } = cacheAPI();
  const storage = createMemoryStorage();
  const opts = ['正確敘述', '錯誤敘述'];
  const exp = '答案為〈錯誤敘述〉。';
  const uid = 'uid-1';
  const range = scope();
  const bad = { ...makeQuiz('何者錯誤？'), soloProof: 'signed', data: { q: '何者錯誤？', opts, ans: 0, exp } };
  const valid = { ...bad, data: { ...bad.data, q: '找出錯誤選項。', ans: 1 } };
  storage.setItem(SOLO_QUESTION_CACHE_KEY, JSON.stringify({ version: 2, uid, scope: range, active: bad, queue: [valid] }));
  const cache = createSoloQuestionCache(storage);
  cache.activate(uid, range);
  assert.equal(cache.getActive(), null);
  assert.equal(cache.takeNext().data.ans, 1);
  assert.equal(cache.append(bad), false);
});

test('corrections retain origin and priority after reload without replacing an unfinished ordinary question', () => {
  const { createSoloQuestionCache } = cacheAPI();
  const storage = createMemoryStorage();
  const cache = createSoloQuestionCache(storage);
  cache.activate('uid-correction', scope());
  cache.setActive(makeQuiz('目前待答'));
  cache.append(makeQuiz('一般甲'));
  cache.append(makeQuiz('一般乙'));
  cache.append({ ...makeQuiz('訂正甲'), recoveryOrigin: '錯題甲', badge: '📝 訂正練習 | 數學' });
  cache.append({ ...makeQuiz('訂正乙'), recoveryOrigin: '錯題乙', badge: '📝 訂正練習 | 數學' });
  assert.deepEqual(Array.from(cache.getQueue(), q => q.data.q), ['一般甲', '一般乙', '訂正甲', '訂正乙']);
  const refreshed = createSoloQuestionCache(storage);
  refreshed.activate('uid-correction', scope());
  assert.equal(refreshed.takeNext().data.q, '目前待答');
  refreshed.consumeActive();
  assert.equal(refreshed.takeNext().recoveryOrigin, '錯題甲');
  refreshed.consumeActive();
  assert.equal(refreshed.takeNext().recoveryOrigin, '錯題乙');
  refreshed.consumeActive();
  assert.equal(refreshed.takeNext().data.q, '一般甲');
  refreshed.consumeActive();
  assert.equal(refreshed.takeNext().data.q, '一般乙');
});

test('browser cache module and bootstrap pass module syntax checks', () => {
  for (const name of ['solo-question-cache.js', 'main-legacy.js', 'main.js']) {
    const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
      input: readFileSync(join(root, 'public', name), 'utf8'), encoding: 'utf8'
    });
    assert.equal(result.status, 0, name + ': ' + result.stderr);
  }
});

test('active and all unanswered prefetched questions survive reload in the same account/range', () => {
  const { createSoloQuestionCache } = cacheAPI();
  const localStorage = createMemoryStorage();
  const first = createSoloQuestionCache(localStorage);
  assert.equal(first.activate('uid-1', scope()), true);
  first.append(makeQuiz('第 1 題'));
  first.append(makeQuiz('第 2 題'));
  first.append(makeQuiz('第 3 題'));
  assert.equal(first.takeNext().data.q, '第 1 題');
  assert.equal(first.pendingCount(), 3);
  const refreshed = createSoloQuestionCache(localStorage);
  refreshed.activate('uid-1', scope());
  assert.equal(refreshed.getActive().data.q, '第 1 題');
  assert.deepEqual(Array.from(refreshed.getQueue(), q => q.data.q), ['第 2 題', '第 3 題']);
  refreshed.consumeActive();
  assert.equal(refreshed.takeNext().data.q, '第 2 題');
  const refreshedAgain = createSoloQuestionCache(localStorage);
  refreshedAgain.activate('uid-1', scope());
  assert.equal(refreshedAgain.getActive().data.q, '第 2 題');
  assert.equal(refreshedAgain.getQueue().length, 1);
});

test('changing account or learning range discards prior local questions even after switching back', () => {
  const { createSoloQuestionCache } = cacheAPI();
  const storage = createMemoryStorage();
  const cache = createSoloQuestionCache(storage);
  cache.activate('user-A', scope());
  cache.append(makeQuiz('A 原範圍'));
  cache.activate('user-A', scope('數學/幾何'));
  assert.equal(cache.pendingCount(), 0);
  cache.append(makeQuiz('A 幾何'));
  cache.activate('user-B', scope('數學/幾何'));
  assert.equal(cache.pendingCount(), 0);
  cache.append(makeQuiz('B 幾何'));
  const afterReload = createSoloQuestionCache(storage);
  afterReload.activate('user-A', scope('數學/幾何'));
  assert.equal(afterReload.pendingCount(), 0);
});

test('invalid persisted records are ignored and storage-disabled browser remains usable', () => {
  const { createSoloQuestionCache, SOLO_QUESTION_CACHE_KEY } = cacheAPI();
  const storage = createMemoryStorage();
  storage.setItem(SOLO_QUESTION_CACHE_KEY, '{broken-json');
  const cache = createSoloQuestionCache(storage);
  cache.activate('uid', scope());
  assert.equal(cache.pendingCount(), 0);
  assert.equal(cache.append(makeQuiz('可恢復')), true);
  assert.equal(cache.isPersistent(), true);
  const blocked = createSoloQuestionCache({
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); }
  });
  blocked.activate('uid', scope());
  assert.equal(blocked.append(makeQuiz('僅本次會話')), true);
  assert.equal(blocked.isPersistent(), false);
});

test('seen-question history survives reload and blocks exact or long structural repeats', () => {
  const { createSoloQuestionCache } = cacheAPI();
  const storage = createMemoryStorage();
  const first = createSoloQuestionCache(storage);
  first.activate('uid-history', scope());

  const original = makeQuiz('小明買了 12 顆蘋果，平均分給 3 個人，每人可以分到幾顆？');
  original.meta = { concept_id: 'division', template_id: 'equal-share', question_form: 'scenario-modeling' };
  first.append(original);
  first.takeNext();
  first.consumeActive({ remember: true });

  assert.equal(first.getHistory().length, 1);
  assert.equal(first.getHistory()[0].template_id, 'equal-share');

  const refreshed = createSoloQuestionCache(storage);
  refreshed.activate('uid-history', scope());
  assert.equal(refreshed.getHistory().length, 1);
  assert.equal(refreshed.append(makeQuiz('小華買了 20 顆蘋果，平均分給 5 個人，每人可以分到幾顆？')), false);
  assert.equal(refreshed.append(makeQuiz('下列哪一個圖形具有四條等長的邊？')), true);
});

test('solo quiz uses restored active question before hitting the API and saves each prefetched result', () => {
  assert.match(legacy, /const takeNext = \(\) => soloQuestionCache.takeNext\(/);
  assert.match(legacy, /const BUFFER_SIZE = 5;/);
  assert.match(legacy, /if \(!quiz && isFetchingBuffer\)/);
  assert.match(legacy, /if \(isFetchingBuffer\) return firstReady \? bufferNextQuestionPromise : bufferFillPromise/);
  assert.match(legacy, /soloQuestionCache.append\(question\)/);
  assert.match(legacy, /soloQuestionCache.setActive\(generated\)/);
  assert.match(legacy, /soloQuestionCache\.consumeActive\(\{ remember: true \}\)/);
  assert.match(legacy, /recentSoloQuestionContext\(\)/);
  assert.match(legacy, /avoidQuestionMeta/);
  assert.match(legacy, /pickBankQuestionWithoutReplacement/);
  assert.match(legacy, /soloQuestionScope\(\) !== scope/);
  assert.match(legacy, /auth.currentUser\?\.uid !== uid/);
  assert.match(legacy, /const identity = JSON.stringify\(\[uid, scope\]\)/);
  assert.match(legacy, /source: mode === 'bank'/);
  assert.match(legacy, /topics: Array.isArray\(unit\?\.sub_topics\)/);
  assert.match(legacy, /data\?\.q === quiz\.data\?\.q/);
});

test('quiz exposes a responsive mouse and touch calculation whiteboard', () => {
  assert.match(index, /id="btn-quiz-whiteboard"/);
  assert.match(index, /id="quiz-whiteboard-panel"/);
  assert.match(index, /role="dialog"/);
  assert.match(index, /aria-modal="true"/);
  assert.match(index, /class="quiz-whiteboard-backdrop"/);
  assert.match(index, /id="quiz-whiteboard-question"/);
  assert.match(index, /id="quiz-whiteboard-canvas"/);
  assert.match(index, /onclick="clearQuizWhiteboard\(\)"/);
  assert.match(legacy, /window\.toggleQuizWhiteboard =/);
  assert.match(legacy, /window\.clearQuizWhiteboard =/);
  assert.match(legacy, /canvas\.addEventListener\('pointerdown'/);
  assert.match(legacy, /resetQuizWhiteboard\(\{ close: true \}\)/);
  assert.match(xianxia, /#quiz-whiteboard-canvas/);
  assert.match(xianxia, /height:\s*100dvh/);
  assert.match(xianxia, /\.quiz-whiteboard-question-wrap/);
  assert.match(xianxia, /max-height:\s*20dvh/);
  assert.match(xianxia, /quiz-whiteboard-question-wrap::before/);
  assert.match(xianxia, /quiz-whiteboard-question-wrap::after/);
  assert.match(xianxia, /touch-action:\s*none/);
});


test('quiz question includes contextual helper chat with responsive collapse', () => {
  assert.match(index, /id="quiz-helper-shell"/);
  assert.match(index, /id="quiz-helper-messages"/);
  assert.match(index, /id="quiz-helper-input"/);
  assert.match(index, /onsubmit="submitQuizHelper\(event\)"/);
  assert.match(legacy, /window\.toggleQuizHelper =/);
  assert.match(legacy, /window\.submitQuizHelper =/);
  assert.match(legacy, /fetch\('\/api\/question-helper'/);
  assert.match(legacy, /\(max-width: 1099px\)/);
  assert.match(index, /class="quiz-question-helper-layout"/);
  assert.match(index, /class="quiz-main-column"/);
  assert.match(index, /class="quiz-main-column"[\s\S]*id="options-container"[\s\S]*id="feedback-section"/);
  assert.match(legacy, /classList\.toggle\('helper-collapsed', !open\)/);
  assert.match(legacy, /const hadPreviousQuestion = !!quizHelperState\.question/);
  assert.match(legacy, /const wasOpen = shell \? !shell\.classList\.contains\('collapsed'\) : false/);
  assert.match(legacy, /setQuizHelperOpen\(hadPreviousQuestion \? wasOpen : defaultOpen, \{ remember: false \}\)/);
  assert.match(xianxia, /\.quiz-question-helper-layout\.helper-collapsed/);
  assert.match(xianxia, /\.quiz-helper-shell\.collapsed/);
  assert.match(xianxia, /@media \(min-width: 1100px\)/);
  assert.match(xianxia, /\.quiz-helper-shell:not\(\.collapsed\)[\s\S]*position:\s*fixed/);
  assert.match(xianxia, /right:\s*max\(16px, calc\(\(100vw - 1220px\) \/ 2 \+ 16px\)\)/);
  assert.match(xianxia, /grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(xianxia, /@media \(max-width: 1099px\)/);
  assert.match(xianxia, /width:\s*100vw/);
  assert.match(xianxia, /height:\s*100dvh/);
  assert.match(legacy, /quiz-helper-fullscreen-open/);
  assert.match(legacy, /function quizHelperAppendThinking\(\)/);
  assert.match(legacy, /quiz-helper-thinking-bubble/);
  assert.match(legacy, /requestId !== quizHelperState\.requestSerial/);
  assert.match(xianxia, /@keyframes quiz-helper-thinking-dot/);
  assert.match(xianxia, /quiz-helper-thinking-bubble span:nth-child\(3\)/);
  assert.match(server, /app\.post\('\/api\/question-helper'/);
  assert.match(server, /尚未作答/);
});


test('helper replies expose knowledge-point extended practice', () => {
  assert.match(index, /id="btn-extended-practice-stop"/);
  assert.match(legacy, /quiz-helper-practice-btn/);
  assert.match(legacy, /window\.startQuizExtendedPractice = async/);
  assert.match(legacy, /async function fetchExtendedPracticeQuestion\(practice = extendedPracticeState\)/);
  assert.match(legacy, /specificTopic: knowledgePoint/);
  assert.match(legacy, /extendedPracticeState\.active/);
  assert.match(legacy, /window\.endQuizExtendedPractice =/);
  assert.match(xianxia, /\.quiz-helper-practice-btn/);
  assert.match(xianxia, /\.quiz-extended-practice-stop/);
  assert.match(server, /knowledgePoint/);
  assert.match(server, /最適合延伸練習的核心知識點/);
});


test('the question card holds readable context and both tools in its header', () => {
  const header = index.slice(index.indexOf('<header class="quiz-card-tools">'), index.indexOf('id="question-text"'));
  assert.match(header, /id="quiz-badge"[\s\S]*id="quiz-badge-context"/);
  assert.match(header, /id="btn-quiz-whiteboard"[\s\S]*aria-controls="quiz-whiteboard-panel"/);
  assert.match(header, /id="quiz-helper-launcher"[\s\S]*aria-controls="quiz-helper-panel" aria-expanded="false"/);
  assert.match(legacy, /launcher\?\.setAttribute\('aria-expanded', String\(open\)\)/);
  assert.match(legacy, /if \(open && remember\) requestAnimationFrame/);
});

test('core import and page query change together to refresh browser cached code', () => {
  const coreVersion = main.match(/main-legacy\.js\?v=([^']+)/)?.[1];
  assert.ok(coreVersion);
  assert.equal(index.match(/src="main\.js\?v=([^"]+)"/)?.[1], coreVersion);
});

test('assistance on the exact active question survives reload and cannot replace an unanswered question',()=>{
  const {createSoloQuestionCache}=cacheAPI(),storage=createMemoryStorage(),cache=createSoloQuestionCache(storage);
  cache.activate('uid-help',scope());const quiz=makeQuiz('待答且已使用提示的題目');quiz.adaptive={questionId:'help-question'};
  cache.setActive(quiz);quiz.adaptiveHelp=2;quiz.adaptiveLessonHelp=true;
  assert.equal(cache.persistActive(quiz),true);assert.equal(cache.persistActive({...quiz,data:{...quiz.data,q:'另一題'}}),false);
  const reloaded=createSoloQuestionCache(storage);reloaded.activate('uid-help',scope());
  assert.equal(reloaded.getActive().adaptiveHelp,2);assert.equal(reloaded.getActive().adaptiveLessonHelp,true);assert.equal(reloaded.getActive().data.q,quiz.data.q);
  cache.consumeActive();assert.equal(cache.persistActive(quiz),false);
});

test('a ready challenge can move ahead of ordinary stock while active and correction questions keep priority',()=>{
  const {createSoloQuestionCache}=cacheAPI();
  const cache=createSoloQuestionCache(createMemoryStorage());
  cache.activate('player',scope());
  const active=makeQuiz('目前答題'),normal=makeQuiz('先準備的一般題');
  const challenge={...makeQuiz('新生成的進階題'),adaptive:{role:'challenge'}};
  const correction={...makeQuiz('需要訂正的練習'),recoveryOrigin:'已做錯的題'};
  cache.setActive(active);
  for(const quiz of [normal,challenge,correction])assert(cache.append(quiz));
  const draw=()=>cache.takeNext(quiz=>quiz.adaptive?.role==='challenge');
  for(const expected of [active,correction,challenge,normal]){
    assert.equal(draw(),expected);
    cache.consumeActive();
  }
});

test('upgrading the diagnostic policy replaces queued legacy easy diagnostics and retains the active question',()=>{
  const {createSoloQuestionCache}=cacheAPI();
  const cache=createSoloQuestionCache(createMemoryStorage());
  cache.activate('player',scope());
  const easy={role:'diagnostic',difficulty:'easy'};
  const active={...makeQuiz('正在回答的診斷'),adaptive:easy};
  const old={...makeQuiz('舊版簡單診斷'),adaptive:easy};
  const newQuiz={...makeQuiz('新版觀念練習'),adaptive:{...easy,policyVersion:2}};
  const correction={...makeQuiz('需要訂正的原題'),adaptive:easy,recoveryOrigin:'原題'};
  cache.setActive(active);
  for(const quiz of [old,newQuiz,correction])assert(cache.append(quiz));
  cache.discardLegacyDiagnostics(2);
  assert.equal(cache.takeNext(),active);
  assert.deepEqual(Array.from(cache.getQueue()),[newQuiz,correction]);
});

test('the shared refill reserves a challenge even when five ordinary questions are already ready',async()=>{
  const Rules=require('../public/cultivation/adaptive-learning-rules.js');
  const unit={path:'數學/八下/單元',detail:'幾何',sub_topics:[]};
  const scopeId='1'.repeat(24),conceptId='c_'+'2'.repeat(16);
  const stats={adaptiveLearningV1:{scopes:{[scopeId]:{recent:Array.from({length:2},()=>({
    conceptId,role:'diagnostic',difficulty:'medium',correct:true,help:0
  }))}}}};
  const {createSoloQuestionCache}=cacheAPI();
  const cache=createSoloQuestionCache(createMemoryStorage());
  cache.activate('player','range');
  for(const stem of ['三角形','正方形','圓形','角度','面積','梯形','平行四邊形','菱形','矩形','多邊形'])assert(cache.append(makeQuiz(stem)));
  const challenge={...makeQuiz('跨圖形推理'),adaptive:{scopeId,conceptId,scope:unit,role:'challenge',difficulty:'hard'}};
  const calls=[];
  const sandbox={
    auth:{currentUser:{uid:'player'}},currentUserData:{stats,gameSettings:{sourceMode:'focused',focusedUnits:[unit]}},
    window:{QAAdaptiveLearningRules:Rules},soloQuestionCache:cache,adaptiveSoloUnits:new Map([[scopeId,unit]]),
    syncSoloQuestionCache:()=> 'range',soloQuestionScope:()=> 'range',soloDraws:new WeakMap(),console,
    fetchOneQuestion:async target=>{calls.push(target);return challenge;}
  };
  vm.createContext(sandbox);
  vm.runInContext(`let isFetchingBuffer=false, bufferNextQuestionPromise=null, bufferFillPromise=null;
    let quizBuffer=[], soloCacheRevision=1;
    const BUFFER_SIZE=5;
    ${legacy.slice(legacy.indexOf('function pendingSoloChallenge('),legacy.indexOf('window.QASoloQuestionQueue ='))}
    globalThis.flow={fillBuffer,takeSoloQuestion};
  `,sandbox);
  await sandbox.flow.fillBuffer();
  assert.deepEqual(calls,[unit]);
  assert.equal(cache.pendingCount(),11);
  assert.equal(await sandbox.flow.takeSoloQuestion(),challenge);
  assert.equal(calls.length,1);
});

test('visual question cache round trip retains complete stem, options and explanation and rejects damaged entries',()=>{
 const {createSoloQuestionCache,SOLO_QUESTION_CACHE_KEY}=cacheAPI();
 const storage=createMemoryStorage();
 const visual='[[QYVISUAL:'+JSON.stringify({type:'table',headers:['項目','數值'],rows:Array.from({length:60},(_,i)=>['資料'+i+'x'.repeat(80),i])})+':QYVISUAL]]';
 const item=makeQuiz('依表判讀'+visual);item.data.opts=[visual,'B'];item.data.exp='解析'+visual;
 const cache=createSoloQuestionCache(storage);cache.activate('u-visual',scope());assert.equal(cache.setActive(item),true);
 const next=createSoloQuestionCache(storage);next.activate('u-visual',scope());
 assert.equal(next.getActive().data.q,item.data.q);assert.equal(next.getActive().data.opts[0],visual);assert.equal(next.getActive().data.exp,item.data.exp);
 const damaged=makeQuiz('壞題'+visual.slice(0,-4));assert.equal(next.append(damaged),false);
 const brokenChoice=makeQuiz('另一題');brokenChoice.data.opts=[visual.slice(0,-4),'B'];assert.equal(next.append(brokenChoice),false);
 const record=JSON.parse(storage.getItem(SOLO_QUESTION_CACHE_KEY));record.queue.push(damaged);storage.setItem(SOLO_QUESTION_CACHE_KEY,JSON.stringify(record));
 const again=createSoloQuestionCache(storage);again.activate('u-visual',scope());assert.equal(again.getQueue().length,0);
});

test('focused cold stock releases one easy warmup, then refills in waves of at most three to ten',async()=>{
  const {createSoloQuestionCache}=cacheAPI();
  const cache=createSoloQuestionCache(createMemoryStorage());
  cache.activate('player','range');
  let inFlight=0,maxInFlight=0,serial=0;const calls=[];
  const sandbox={auth:{currentUser:{uid:'player'}},currentUserData:{stats:{},gameSettings:{sourceMode:'focused',focusedUnits:[]}},
    window:{},soloQuestionCache:cache,adaptiveSoloUnits:new Map(),syncSoloQuestionCache:()=> 'range',soloQuestionScope:()=> 'range',soloDraws:new WeakMap(),console,
    fetchOneQuestion:async(_target,option)=>{const id=serial++;calls.push(option);inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);
      await new Promise(resolve=>setImmediate(resolve));inFlight--;return {...makeQuiz('題型'+String.fromCharCode(65+id)),meta:{template_id:'distinct-'+id}};}
  };
  vm.createContext(sandbox);
  vm.runInContext(`let isFetchingBuffer=false, bufferNextQuestionPromise=null, bufferFillPromise=null;
    let quizBuffer=[], soloCacheRevision=1;
    const BUFFER_SIZE=5;
    ${legacy.slice(legacy.indexOf('function pendingSoloChallenge('),legacy.indexOf('window.QASoloQuestionQueue ='))}
    globalThis.flow={fillBuffer,takeSoloQuestion};
  `,sandbox);
  const first=sandbox.flow.fillBuffer({firstReady:true});
  assert.equal(calls.length,1);assert.equal(calls[0].warmup,true);
  await first;assert(cache.pendingCount()>=1);
  await sandbox.flow.fillBuffer();
  assert.equal(cache.pendingCount(),10);assert.equal(calls.length,10);assert.equal(maxInFlight,3);
  assert(calls.slice(1).every(x=>!x.warmup));
});

test('comprehensive cold stock releases one easy warmup, then refills in waves of at most three to ten',async()=>{
  const {createSoloQuestionCache}=cacheAPI();
  const cache=createSoloQuestionCache(createMemoryStorage());
  cache.activate('player','range');
  let inFlight=0,maxInFlight=0,serial=0;const calls=[];
  const sandbox={auth:{currentUser:{uid:'player'}},currentUserData:{stats:{},gameSettings:{sourceMode:'random',focusedUnits:[]}},
    window:{},soloQuestionCache:cache,adaptiveSoloUnits:new Map(),syncSoloQuestionCache:()=> 'range',soloQuestionScope:()=> 'range',soloDraws:new WeakMap(),console,
    fetchOneQuestion:async(_target,option)=>{const id=serial++;calls.push(option);inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);
      await new Promise(resolve=>setImmediate(resolve));inFlight--;return {...makeQuiz('題型'+String.fromCharCode(65+id)),meta:{template_id:'distinct-'+id}};}
  };
  vm.createContext(sandbox);
  vm.runInContext(`let isFetchingBuffer=false, bufferNextQuestionPromise=null, bufferFillPromise=null;
    let quizBuffer=[], soloCacheRevision=1;
    const BUFFER_SIZE=5;
    ${legacy.slice(legacy.indexOf('function pendingSoloChallenge('),legacy.indexOf('window.QASoloQuestionQueue ='))}
    globalThis.flow={fillBuffer,takeSoloQuestion};
  `,sandbox);
  const first=sandbox.flow.fillBuffer({firstReady:true});
  assert.equal(calls.length,1);assert.equal(calls[0].warmup,true);
  await first;assert(cache.pendingCount()>=1);
  await sandbox.flow.fillBuffer();
  assert.equal(cache.pendingCount(),10);assert.equal(calls.length,10);assert.equal(maxInFlight,3);
  assert(calls.slice(1).every(x=>!x.warmup));
});


test('focused refill reduces concurrency above six ready questions without shrinking the queue',async()=>{
 const {createSoloQuestionCache}=cacheAPI(),cache=createSoloQuestionCache(createMemoryStorage());
 cache.activate('player','range');
 for(let i=0;i<7;i++)assert(cache.append(makeQuiz('已備題'+String.fromCharCode(65+i))));
 let inFlight=0,max=0,serial=0;
 const sandbox={auth:{currentUser:{uid:'player'}},currentUserData:{stats:{},gameSettings:{sourceMode:'focused',focusedUnits:[]}},
   window:{},soloQuestionCache:cache,adaptiveSoloUnits:new Map(),syncSoloQuestionCache:()=> 'range',soloQuestionScope:()=> 'range',soloDraws:new WeakMap(),console,
   fetchOneQuestion:async()=>{const id=serial++;inFlight++;max=Math.max(max,inFlight);await new Promise(r=>setImmediate(r));inFlight--;return makeQuiz('新增題'+String.fromCharCode(65+id));}};
 vm.createContext(sandbox);
 vm.runInContext('let isFetchingBuffer=false, bufferNextQuestionPromise=null, bufferFillPromise=null;let quizBuffer=[], soloCacheRevision=1;const BUFFER_SIZE=5;'+legacy.slice(legacy.indexOf('function pendingSoloChallenge('),legacy.indexOf('window.QASoloQuestionQueue ='))+';globalThis.flow={fillBuffer};',sandbox);
 await sandbox.flow.fillBuffer();
 assert.equal(cache.pendingCount(),10);assert.equal(serial,3);assert.equal(max,2);
});


test('focused English presentation is counted only once, survives reload and is scoped to the actual solo cache',()=>{
 const {createSoloQuestionCache}=cacheAPI(),storage=createMemoryStorage();
 const cache=createSoloQuestionCache(storage),range=scope(),scopeId='a'.repeat(24);
 cache.activate('u1',range);
 const make=(q,id,track,extra={})=>({...makeQuiz(q),sourceMode:'focused',soloProof:'test',adaptive:{scopeId,subject:'英文',questionId:id,languageTrack:track,languagePolicyVersion:'focused-language-outline-v1'},...extra});
 const first=make('Choose the correct word for this sentence.','question_1','lesson-outline');
 const second=make('What will you do next weekend?','question_2','application');
 assert(cache.append(first));assert(cache.append(second));
 assert.equal(cache.languageContext().focusedLanguagePresented.length,0);
 assert.equal(cache.languageContext().focusedLanguagePending.length,2);
 assert.equal(cache.markLanguagePresented(second),false);
 assert.equal(cache.takeNext(),first);
 assert.equal(cache.markLanguagePresented(first),true);
 assert.equal(cache.markLanguagePresented(first),false);
 const restored=createSoloQuestionCache(storage);restored.activate('u1',range);
 assert.equal(restored.markLanguagePresented(restored.getActive()),false);
 assert.equal(restored.languageContext().focusedLanguagePresented.length,1);
 restored.consumeActive({remember:true});
 assert.equal(restored.takeNext().adaptive.questionId,'question_2');
 assert.equal(restored.markLanguagePresented(restored.getActive()),true);
 assert.equal(restored.languageContext().focusedLanguagePresented.length,2);
 restored.consumeActive({remember:true});
 const correction=make('A new correction in a different context.','question_3','lesson-outline',{recoveryOrigin:'source'});
 assert(restored.append(correction));restored.takeNext();
 assert.equal(restored.markLanguagePresented(restored.getActive()),false);
 restored.activate('u2',range);
 assert.equal(restored.languageContext().focusedLanguagePresented.length,0);
 assert.equal(restored.languageContext().focusedLanguagePending.length,0);
});

test('Chinese focused presentation is counted, restored and forwarded by the live client',()=>{
 const {createSoloQuestionCache}=cacheAPI(),storage=createMemoryStorage(),cache=createSoloQuestionCache(storage),range=scope('國文/高中一年級','高中一年級'),scopeId='c'.repeat(24);cache.activate('u1',range);
 const item={...makeQuiz('這是一個國文模擬字形問題。'),sourceMode:'focused',soloProof:'test',adaptive:{scopeId,subject:'國文',questionId:'question_chinese1',languageTrack:'chinese-character-form',languagePolicyVersion:'focused-language-outline-v1'}};
 assert(cache.append(item));assert.equal(cache.languageContext().focusedLanguagePending[0].track,'chinese-character-form');assert.equal(cache.takeNext(),item);assert.equal(cache.markLanguagePresented(item),true);assert.equal(cache.markLanguagePresented(item),false);const restored=createSoloQuestionCache(storage);restored.activate('u1',range);assert.equal(restored.languageContext().focusedLanguagePresented.length,1);assert.equal(restored.markLanguagePresented(restored.getActive()),false);assert.ok(legacy.includes("['英文','國文'].includes(subject)?(soloQuestionCache.languageContext?.()||{}):{}"));
});


test('free practice strict draws never consume an unrelated queued or active question',()=>{
 const {createSoloQuestionCache}=cacheAPI(), cache=createSoloQuestionCache(createMemoryStorage());
 cache.activate('p',scope());
 const a={...makeQuiz('原本待答甲'),practiceRangeKey:'A'}, b={...makeQuiz('另一章節乙'),practiceRangeKey:'B'}, c={...makeQuiz('本章訂正丙'),practiceRangeKey:'B',recoveryOrigin:'錯題'};
 cache.setActive(a);cache.append(b);cache.append(c);
 assert.equal(cache.takeMatching(q=>q.practiceRangeKey==='C'),null);
 assert.equal(cache.getActive(),a);
 assert.equal(cache.takeMatching(q=>q.practiceRangeKey==='B'),c);
 cache.consumeActive();
 assert.equal(cache.takeMatching(q=>q.practiceRangeKey==='B'),b);
 cache.consumeActive();
 assert.equal(cache.takeNext(),a);
});

test('group progress survives reload and exclusion revisions, not account or selected range changes',()=>{
 const {createSoloQuestionCache}=cacheAPI(), local=createMemoryStorage();
 const old=JSON.stringify({mode:'focused',units:['A','B'],exclusionRevision:'1'}), newer=JSON.stringify({mode:'focused',units:['A','B'],exclusionRevision:'2'});
 let cache=createSoloQuestionCache(local);cache.activate('p',old);
 assert.equal(cache.beginPracticeGroup('A').number,1);
 assert.equal(cache.countPracticeAnswer('B'),false);
 for(let n=0;n<3;n++)assert.equal(cache.countPracticeAnswer('A'),true);
 cache=createSoloQuestionCache(local);cache.activate('p',old);
 assert.equal(cache.getPracticeGroup().answered,3);
 cache.activate('p',newer);
 assert.equal(cache.getPracticeGroup().answered,3);
 assert.equal(cache.countPracticeAnswer('A'),true);
 assert.equal(cache.countPracticeAnswer('A'),true);
 assert.equal(cache.countPracticeAnswer('A'),false);
 assert.equal(cache.beginPracticeGroup('B').number,2);
 assert.equal(cache.getPracticeGroup().answered,0);
 cache.activate('another',newer);assert.equal(cache.getPracticeGroup(),null);
 cache.beginPracticeGroup('A');cache.activate('another',scope('different'));assert.equal(cache.getPracticeGroup(),null);
});

test('free practice locks five successful answers to one selected unit, permits concepts, and rotates after five',async()=>{
 const {createSoloQuestionCache}=cacheAPI(), cache=createSoloQuestionCache(createMemoryStorage());
 const player={gameSettings:{sourceMode:'focused',focusedUnits:[{path:'數學/高中/上',detail:'向量',sub_topics:['內積','投影']},{path:'數學/高中/上',detail:'數列',sub_topics:['等差','等比']}]},profile:{}};
 const activeScope=scope();cache.activate('p',activeScope);
 let generated=0;const calls=[];
 const ctx={currentUserData:player,auth:{currentUser:{uid:'p'}},freePracticeSession:{uid:'p'},trialQuestionSession:null,
   document:{getElementById:()=>({classList:{contains:()=>true}})},window:{QAReadingScope:{normalizeFocusedUnits:units=>units}},
   soloQuestionCache:cache,syncSoloQuestionCache:()=>activeScope,soloQuestionScope:()=>activeScope,soloCacheRevision:1,
   isFetchingBuffer:false,fillBuffer:async()=>{},soloDraws:new WeakMap(),quizBuffer:[],
   fetchOneQuestion:async(unit,_,range)=>{calls.push(unit.detail);return {...makeQuiz('獨立題目'+String.fromCharCode(65+generated++)),practiceRangeKey:range.key,learningTopic:unit.sub_topics[generated%2]};}};
 vm.createContext(ctx);
 vm.runInContext(legacy.slice(legacy.indexOf('const FREE_PRACTICE_SUBJECTS'),legacy.indexOf('function soloQuestionScope()'))+
   legacy.slice(legacy.indexOf('async function takeGroupedSoloQuestion('),legacy.indexOf('window.QASoloQuestionQueue ='))+
   ';globalThis.groupFlow={takeGroupedSoloQuestion,freePracticeRanges};',ctx);
 const [a,b]=ctx.groupFlow.freePracticeRanges();
 cache.append({...makeQuiz('首道向量問題'),practiceRangeKey:a.key,learningTopic:'內積'});
 cache.append({...makeQuiz('數列等待題目'),practiceRangeKey:b.key,learningTopic:'等差'});
 const first=await ctx.groupFlow.takeGroupedSoloQuestion();
 assert.equal(first.practiceRangeKey,a.key);
 assert.equal(await ctx.groupFlow.takeGroupedSoloQuestion(),first,'resume preserves exact unanswered question');
 cache.consumeActive(); // skipped: no increment
 assert.equal(cache.getPracticeGroup().answered,0);
 const concepts=new Set();
 for(let n=0;n<5;n++){
   const q=await ctx.groupFlow.takeGroupedSoloQuestion();
   assert.equal(q.practiceRangeKey,a.key);concepts.add(q.learningTopic);
   cache.consumeActive();assert.equal(cache.countPracticeAnswer(q.practiceRangeKey),true);
 }
 assert.equal(concepts.size,2);
 assert.equal(cache.getPracticeGroup().answered,5);
 const next=await ctx.groupFlow.takeGroupedSoloQuestion();
 assert.equal(next.practiceRangeKey,b.key);assert.equal(cache.getPracticeGroup().number,2);
 assert.ok(calls.every(unit=>unit==='向量'));
});
