'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { questionIntegrityIssue, arithmeticExpected, explicitSolutionAnswer, numericAnswer } =
  require('../question-answer-integrity.cjs');
const { questionQualityIssue } = require('../question-quality.cjs');

test('an explicit solution answer cannot disagree with the stored correct choice', () => {
  const good = { q: '下列何者正確？', correct: 'A', wrong: ['B', 'C', 'D'], exp: '正確答案：A，因為 A 符合題意。' };
  const bad = { ...good, exp: '正確答案：B，所以選 B。' };
  assert.equal(questionIntegrityIssue(good), '');
  assert.match(questionIntegrityIssue(bad), /解析所標示的最終答案/);
  assert.match(questionQualityIssue(bad), /解析所標示的最終答案/);
  assert.deepEqual(explicitSolutionAnswer('答案為 4，因此正解為 4。'), ['4', '4']);
});

test('the reported work and energy question requires the false statement named in the solution', () => {
  const zeroWork = '作用力與位移垂直時，該力對物體作功為零';
  const friction = '摩擦力作功一定會使物體的力學能增加';
  const others = ['動能的單位與功的單位相同，皆為焦耳', '保守力作功與路徑無關，僅與起點和終點的位置有關'];
  const reported = {
    q: '關於功與能量的觀念，下列敘述何者錯誤？',
    correct: zeroWork, wrong: [friction, ...others],
    exp: '摩擦力作功不一定使物體的力學能增加。答案為〈' + friction + '〉。'
  };
  assert.match(questionQualityIssue(reported), /最終答案與 correct 不一致/);
  assert.equal(questionQualityIssue({ ...reported, correct: friction, wrong: [zeroWork, ...others] }), '');
});

test('explicit choice quotes preserve spaces, punctuation and math', () => {
  const correct = 'Force is perpendicular to displacement (angle is 90°), so work is zero';
  const question = { q: '選出正確的敘述。', correct, wrong: ['Force', 'Velocity', 'Weight'] };
  for (const [open, close] of ['〈〉', '《》', '「」', '『』', '“”', '""']) {
    const exp = '答案為' + open + correct + close + '。';
    assert.deepEqual(explicitSolutionAnswer(exp), [correct.replace(/\s/g, '').toLowerCase()]);
    assert.equal(questionIntegrityIssue({ ...question, exp }), '');
    assert.match(questionIntegrityIssue({ ...question, correct: 'Force', wrong: [correct, 'Velocity', 'Weight'], exp }), /最終答案/);
  }
  assert.deepEqual(explicitSolutionAnswer('答案為〈$\\frac{7}{5}$〉。'), ['7/5']);
});

test('a mathematically wrong numeric answer cannot be published even if the explanation repeats it', () => {
  const wrong = { q: '2 + 2 = ?', correct: '5', wrong: ['3', '4', '6'], exp: '2 + 2 = 5。' };
  assert.equal(arithmeticExpected(wrong.q), '4');
  assert.match(questionIntegrityIssue(wrong), /數值答案/);
  assert.match(questionQualityIssue(wrong), /數值答案/);
  assert.equal(questionIntegrityIssue({ ...wrong, correct: '4', wrong: ['3', '5', '6'], exp: '2 + 2 = 4。' }), '');
  // We must not interpret arbitrary expressions or intermediate algebra as a simple answer.
  assert.equal(arithmeticExpected('已知 x^2 + 2x = 4，求 x'), null);
});

test('review commentary inside the learning explanation is not a repaired question', () => {
  const original = { q: '關於函數，下列何者正確？', correct: '連續', wrong: ['可微', '不可積', '無界'], exp: '原答案有誤，應修正為連續。' };
  assert.match(questionIntegrityIssue(original), /解析包含題目出錯/);
  assert.match(questionIntegrityIssue({ ...original, exp: '本題有錯，應更正答案。' }), /解析包含題目出錯/);
  assert.equal(questionIntegrityIssue({ ...original, exp: '連續函數在閉區間上有界，故此敘述成立。' }), '');
});

test('exactly one correct choice is required after whitespace and Unicode normalization', () => {
  const x = { q: '選出 1 + 1 的正解', correct: '2', wrong: ['２', '3', '4'], exp: '2 是正解。' };
  assert.match(questionIntegrityIssue(x), /結構有誤/);
  assert.equal(questionIntegrityIssue({ ...x, wrong: ['5', '3', '4'] }), '');
});

test('English apostrophes carry meaning and do not turn distinct alternatives into duplicates',()=>{
  const {answerKey}=require('../question-answer-integrity.cjs');
  assert.notEqual(answerKey("it's"),answerKey('its'));
  assert.equal(answerKey('it’s'),answerKey("it's"));
  assert.equal(answerKey('"it\'s"'),answerKey("it's"));
  assert.notEqual(answerKey("students'"),answerKey('students'));
  assert.notEqual(answerKey('-2'),answerKey('2'));
  assert.notEqual(answerKey('1.4'),answerKey('14'));
});

test('the reported point-to-line question cannot label 3/5 correct when its solution concludes 7/5', () => {
  const reported={q:'點 $(2,1)$ 到直線 $3x-4y+5=0$ 的距離為何？',
    correct:'$\\frac{3}{5}$',wrong:['$\\frac{7}{5}$','$\\frac{1}{5}$','$\\frac{9}{5}$'],
    exp:'由點到直線距離公式，$d=\\frac{|3(2)-4(1)+5|}{\\sqrt{3^2+(-4)^2}}=\\frac{7}{5}$。因此距離為 $\\frac{7}{5}$。'};
  assert.match(questionQualityIssue(reported),/最終答案與 correct 不一致/);
  assert.equal(questionQualityIssue({...reported,correct:reported.wrong[0],wrong:[reported.correct,...reported.wrong.slice(1)]}), '');
  assert.match(questionIntegrityIssue({...reported,exp:'代入並約分，答案為 1.4。'}),/最終答案/);
  assert.match(questionIntegrityIssue({...reported,exp:'代入並約分，答案為 \\(\\dfrac{7}{5}\\)。'}),/最終答案/);
});

test('numeric answer comparison understands fractions and decimals without merging different decimal places', () => {
  for(const [input,result] of [['$\\frac{14}{10}$','7/5'],['\\dfrac{7}{5}','7/5'],['1.40','7/5'],
    ['-0.50','-1/2'],['\\frac{-2}{4}','-1/2'],['-\\tfrac{2}{4}','-1/2'],['-\\frac{-2}{4}','1/2'],['0.00','0']])assert.equal(numericAnswer(input),result);
  const duplicate={q:'下列何者正確？',correct:'$\\frac{7}{5}$',wrong:['1.4','1','3'],exp:'答案為 $\\frac{7}{5}$。'};
  assert.match(questionIntegrityIssue(duplicate),/結構有誤/);
  assert.equal(questionIntegrityIssue({...duplicate,correct:'1.4',wrong:['14','1','3'],exp:'代入求得答案為 1.4。'}),'');
  for(const unsafe of ['process.exit()','1/0','\\sqrt{2}','x+1','1.4 公尺','2^3'])assert.equal(numericAnswer(unsafe),null);
});

test('only final numeric conclusions are checked; intermediate quantities are not mistaken for the requested answer', () => {
  const q={q:'求長方體的體積。',correct:'8',wrong:['4','6','10'],exp:'因此面積為 4，再乘以高 2，答案為 8。'};
  assert.equal(questionIntegrityIssue(q),'');
  assert.equal(questionIntegrityIssue({...q,exp:'先計算底面積為 4。再乘以高 2，因此體積為 8。'}),'');
  assert.match(questionIntegrityIssue({...q,exp:'代入題目條件，因此體積為 12。'}),/最終答案/,'a numeric conclusion absent from all choices is also invalid');
});

test('all quiz generation modes share independent solving and concise explanation instructions', () => {
  const {ANSWER_AND_EXPLANATION_RULES}=require('../quiz-answer-prompt.cjs');
  const {quickQuizPrompt,MODES}=require('../fast-quiz-prompt.cjs');
  const server=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
  assert.match(server,/\$\{ANSWER_AND_EXPLANATION_RULES\}/);
  for(const mode of MODES)assert.ok(quickQuizPrompt({mode}).includes(ANSWER_AND_EXPLANATION_RULES));
  assert.match(ANSWER_AND_EXPLANATION_RULES,/先只依 q.*獨立求解/);
  assert.match(ANSWER_AND_EXPLANATION_RULES,/正負號、常數項/);
  assert.match(ANSWER_AND_EXPLANATION_RULES,/2–4 個短句/);
  assert.match(ANSWER_AND_EXPLANATION_RULES,/最後一句固定用「答案為/);
  assert.match(ANSWER_AND_EXPLANATION_RULES,/不逐項分析錯誤選項/);
});

test('reliability examples are valid questions with one correct choice and matching explanations',()=>{
  const {RELIABILITY_EXAMPLES}=require('../quiz-answer-prompt.cjs');
  for(const example of Object.values(RELIABILITY_EXAMPLES)) {
    assert.equal(questionQualityIssue(example),'');
    assert.equal(new Set([example.correct,...example.wrong]).size,4);
    assert.ok(example.exp.endsWith('答案為 '+example.correct+'。'));
  }
});

test('subject checks are selected by curriculum aliases and do not overwhelm other subjects with irrelevant examples',()=>{
  const {subjectReliabilityPrompt}=require('../quiz-answer-prompt.cjs');
  assert.equal(subjectReliabilityPrompt('數學A'),subjectReliabilityPrompt('數學'));
  assert.equal(subjectReliabilityPrompt('英語'),subjectReliabilityPrompt('英文'));
  assert.match(subjectReliabilityPrompt('數學'),/定義域、分母不為零/);
  assert.match(subjectReliabilityPrompt('英文'),/恰有一處錯誤/);
  assert.match(subjectReliabilityPrompt('化學'),/原子數與電荷/);
  assert.match(subjectReliabilityPrompt('物理'),/量綱一致/);
  assert.match(subjectReliabilityPrompt('國文'),/引文、人名、作者/);
  assert.match(subjectReliabilityPrompt('歷史'),/年代、人物、事件先後/);
  assert.match(subjectReliabilityPrompt('地理'),/地區、季節、半球/);
  assert.match(subjectReliabilityPrompt('生物'),/一般情況與例外/);
  assert.match(subjectReliabilityPrompt('公民'),/限定制度、地區/);
  assert.match(subjectReliabilityPrompt('地球科學'),/自轉、公轉/);
  assert.doesNotMatch(subjectReliabilityPrompt('數學'),/Kevin/);
  assert.doesNotMatch(subjectReliabilityPrompt('英文',{examples:false}),/Kevin|格式示例/);
});

test('correctness instructions precede examples and vary-by-session data across combat modes',()=>{
  const {QUESTION_RELIABILITY_RULES,subjectReliabilityPrompt}=require('../quiz-answer-prompt.cjs');
  const {MODES,quickQuizPrompt}=require('../fast-quiz-prompt.cjs');
  assert.match(QUESTION_RELIABILITY_RULES,/每個 wrong 必須有明確不成立的理由/);
  assert.match(QUESTION_RELIABILITY_RULES,/若需近似須先指定取位/);
  assert.match(QUESTION_RELIABILITY_RULES,/改出同範圍、同難度/);
  for(const mode of MODES) {
    const prompt=quickQuizPrompt({mode,subject:'英文',topic:'目前單元',previousQuestions:['之前的一題']});
    assert.ok(prompt.indexOf(QUESTION_RELIABILITY_RULES)<prompt.indexOf(subjectReliabilityPrompt('英文')));
    assert.ok(prompt.indexOf(QUESTION_RELIABILITY_RULES)<prompt.indexOf('科目=英文'));
    assert.ok(prompt.includes('不得抄題或用示例取代指定單元'));
  }
});
