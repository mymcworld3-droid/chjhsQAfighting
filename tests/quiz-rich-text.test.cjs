const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Text = require('../public/cultivation/question-text.js');
const guard = require('../public/cultivation/math-guard.js');
const Visual = require('../public/cultivation/question-visual-engine.js');
const { questionQualityIssue, removeUnstableOptionLabels } = require('../question-quality.cjs');
const legacy = fs.readFileSync(path.join(__dirname, '..', 'public/main-legacy.js'), 'utf8');
const rich = value => Text.render(value, { guard, visual:Visual });

test('formula inequalities, aligned rows and HTML-like text remain literal browser text', () => {
  assert.equal(rich('$a<b$'), '$a&lt;b$');
  assert.equal(rich(String.raw`\[\begin{aligned}x&<y\\y&>0\end{aligned}\]`),
    String.raw`\[\begin{aligned}x&amp;&lt;y\\y&amp;&gt;0\end{aligned}\]`);
  assert.equal(rich(String.raw`\(\text{<img src=x onerror=alert(1)>}\)`),
    String.raw`\(\text{&lt;img src=x onerror=alert(1)&gt;}\)`);
  assert.equal(rich('範圍 $0 &lt; x &lt; 3$'), '範圍 $0 &lt; x &lt; 3$');
});

test('escaped dollars and valid formulas survive formatting alongside images', () => {
  const input = String.raw`售價 \$20，答案 $\frac{1}{2}$ ![圖](/quiz.png)`;
  const output = rich(input);
  assert.ok(output.includes(String.raw`售價 \$20，答案 $\frac{1}{2}$`));
  assert.ok(output.includes('<img src="/quiz.png"'));
  assert.match(rich(String.raw`$\frac{1}{2$`), /data-invalid-tex/);
});

test('formatting is authored by the question and plain text stays plain', () => {
  assert.equal(rich('何者錯誤？NOT supported'), '何者錯誤？NOT supported');
  assert.equal(rich('計算 x*y*z 或 2**3**4 的值。'), '計算 x*y*z 或 2**3**4 的值。');
  assert.equal(rich('何者**錯誤**？與 *NOT*、<u>指定詞</u>、~~刪除~~'),
    '何者<strong>錯誤</strong>？與 <em>NOT</em>、<u>指定詞</u>、<del>刪除</del>');
  assert.equal(rich('H<sub>2</sub>O 與 10<sup>3</sup>'), 'H<sub>2</sub>O 與 10<sup>3</sup>');
  assert.equal(rich('**未完成 <u>底線'), '**未完成 &lt;u&gt;底線');
  assert.equal(rich('<u class="outer">詞</u>'), '&lt;u class=&quot;outer&quot;&gt;詞&lt;/u&gt;');
  assert.equal(rich('　 x ＜ 3 ＆ y &ge; 0'), '　 x &lt; 3 &amp; y ≥ 0');
});

test('paragraphs, accessible tables and lists retain content and protected pipes', () => {
  const input = '一行\n接續\n\n- **條件**\n- 其他\n\n3. 第三步\n5. 第五步\n\n| 名稱 | 值 |\n| --- | --- |\n| 絕對值 | \\(|x|\\) |';
  const html = rich(input);
  assert.match(html, /class="qy-question-paragraph">一行<br>接續/);
  assert.match(html, /<ul[^>]*><li><strong>條件<\/strong><\/li><li>其他<\/li><\/ul>/);
  assert.match(html, /<ol[^>]*><li value="3">第三步<\/li><li value="5">第五步<\/li><\/ol>/);
  assert.match(html, /<thead>.*<th[^>]*scope="col">名稱<\/th>/);
  assert.equal((html.match(/<td /g) || []).length, 2);
  assert.ok(html.includes(String.raw`\(|x|\)`));
  assert.match(rich('| a | b |\n| 1 | 2 |'), /<tbody><tr>/);
  assert.match(rich('a | b\n--- | ---\n1 | 2'), /<thead>/);
  assert.doesNotMatch(rich('a | b\n--- | --- | ---\n1 | 2'), /<table>/);
});

test('code protects indentation, formatting characters and literal escapes', () => {
  const code = '  fprintf("\\n");\n  <sub>literal</sub> **literal** $a $\n\tx = 3 * 5;';
  const html = rich('試讀 `A < B`\n\n```matlab\n' + code + '\n```\n\n**問句**');
  assert.match(html, /<code class="tex2jax_ignore">A &lt; B<\/code>/);
  assert.match(html, /<pre class="qy-question-code tex2jax_ignore"><code>  fprintf\(&quot;\\n&quot;\);/);
  assert.match(html, /&lt;sub&gt;literal&lt;\/sub&gt; \*\*literal\*\* \$a \$\n\tx = 3 \* 5;/);
  assert.match(html, /<strong>問句<\/strong>/);
  assert.doesNotMatch(rich('```text\n<u>未關閉'), /<pre|<u>/);
  assert.equal(Visual.inspectInline('`[[QYVISUAL:literal`').valid, true);
  assert.match(rich('`[[QYVISUAL:literal`'), /<code[^>]*>\[\[QYVISUAL:literal/);
  assert.equal(removeUnstableOptionLabels('`選項 A`，選項 B'), '`選項 A`，相關敘述');
});

test('formatting cannot hide duplicate options, contradictory answers or answer cues', () => {
  const question = { q:'計算 3 + 4 的值。', correct:'7', wrong:['6','8','9'], exp:'相加結果為 7。答案為 7。' };
  assert.equal(questionQualityIssue({ ...question, q:'計算 3 + 4 的**值**。' }), '');
  assert.match(questionQualityIssue({ ...question, q:'計算 3 + 4 的值。', correct:'**7**' }), /洩漏答案/);
  assert.match(questionQualityIssue({ ...question, wrong:['*7*','8','9'] }), /結構有誤/);
  assert.match(questionQualityIssue({ ...question, exp:'答案為 **8**。' }), /不一致/);
  assert.match(questionQualityIssue({ ...question, q:'<u class="other">字</u>' }), /HTML/);
  assert.match(questionQualityIssue({ ...question, q:'```matlab\nx = 3;' }), /未閉合/);
  assert.equal(questionQualityIssue({
    q:'哪個字串含有星號？', correct:'`*m*`', wrong:['m','M1','M2'],
    exp:'此字串前後各有一個星號。答案為〈`*m*`〉。'
  }), '');
  assert.equal(Text.inspect('範例 `$foo (\"\\text{a}\")`', guard).valid, true);
});

test('solo question, all four choices and explanation share the safe queued renderer', () => {
  assert.ok(legacy.includes('QAQuestionPresentation.stemMarkup(data.q, window.quizMathRichText || formatQuizRichText)'));
  assert.ok(legacy.includes('questionTextEl.innerHTML = renderedQuestion;'));
  assert.ok(legacy.includes('quiz-rich-option'));
  assert.ok(legacy.includes('QAQuestionPresentation.optionMarkup(optText, idx, {rich:window.quizMathRichText || formatQuizRichText})'));
  assert.ok(legacy.includes('window.quizMathSet(fbText, explanationText)'));
  assert.match(legacy, /function parseMarkdownImages\(text\) \{[\s\S]*return formatQuizRichText\(text\)/);
});

test('MathJax is rerun for the full options set and feedback after dynamic updates', () => {
  assert.ok(legacy.includes('window.quizMathClear?.([questionTextEl, container]);'));
  assert.ok(legacy.includes('const mathTargets = [questionTextEl, container, whiteboardQuestionEl].filter(Boolean);'));
  assert.ok(legacy.includes('if (window.quizMathTypeset) void window.quizMathTypeset(mathTargets);'));
  assert.ok(legacy.includes('window.quizMathSet(fbText, explanationText)'));
  assert.ok(legacy.includes('window.quizMathSet(fbText, currentExp)'));
});
