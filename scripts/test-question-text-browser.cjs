'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const root = path.join(__dirname, '..', 'public');
const mathjax = path.dirname(require.resolve('mathjax/es5/tex-mml-chtml.js'));

const stem = [
  '二次函數在指定區間的**絕對最大值**',
  String.raw`\[ f(x)=x^3-3x^2+2 \]`,
  '| 已知 | 值 |\n| --- | --- |\n| 定義域 | \\([-1,3]\\) |',
  '1. 檢查端點\n2. 檢查臨界點',
  '這是 *比較* 題，請<u>標註</u>理由。'
].join('\n\n');
const explanation = '濃度為 **三位有效數字**。\n\n' + String.raw`\(\ce{H2O}\)` +
  '\n\n```matlab\n  fprintf("\\n"); % **literal**\n```';

async function check(engine, viewport, useChromium) {
  const browser = await engine.launch(useChromium && process.env.QA_CHROMIUM_PATH
    ? { executablePath:process.env.QA_CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage({ viewport });
    await page.route('https://qa.test/mathjax/**', route => route.fulfill({
      path:path.join(mathjax, new URL(route.request().url()).pathname.slice('/mathjax/'.length))
    }));
    await page.setContent('<main><div id="stem"></div><div id="options"></div><div id="explanation"></div></main>');
    await page.addStyleTag({ path:path.join(root, 'styles/question-presentation.css') });
    for (const name of ['math-guard','question-text','question-visual-engine','question-presentation','quiz-math']) {
      await page.addScriptTag({ path:path.join(root, 'cultivation', name + '.js') });
    }
    await page.evaluate(() => {
      window.MathJax = {
        loader:{load:['[tex]/noerrors','[tex]/mhchem']},
        tex:{packages:{'[+]':['noerrors','mhchem']},inlineMath:[['$','$'],['\\(','\\)']],displayMath:[['$$','$$'],['\\[','\\]']]},
        startup:{typeset:false}
      };
    });
    await page.addScriptTag({ url:'https://qa.test/mathjax/tex-mml-chtml.js' });
    await page.evaluate(async ({ stem, explanation }) => {
      const q = document.getElementById('stem'), options = document.getElementById('options');
      const exp = document.getElementById('explanation');
      q.innerHTML = window.QAQuestionPresentation.stemMarkup(stem);
      options.innerHTML = ['*端點*','臨界點','兩者','皆無'].map((choice, index) =>
        '<button type="button">' + window.QAQuestionPresentation.optionMarkup(choice, index) + '</button>').join('');
      options.firstElementChild.onclick = () => { void window.quizMathSet(exp, explanation); };
      await window.quizMathTypeset([q, options]);
    }, { stem, explanation });

    assert.equal(await page.locator('#stem strong').textContent(), '絕對最大值');
    assert.equal(await page.locator('#stem mjx-container').count(), 2);
    assert.equal(await page.locator('#stem th').count(), 2);
    assert.equal(await page.locator('#stem ol li').count(), 2);
    assert.equal(await page.locator('#stem u').textContent(), '標註');
    assert.equal(await page.locator('#options button').count(), 4);
    assert.equal(await page.locator('#options [data-qy-option-state]').count(), 0);
    await page.getByRole('button', { name:/端點/ }).click();
    await page.locator('#explanation mjx-container').waitFor();
    assert.equal(await page.locator('#explanation pre code').textContent(), '  fprintf("\\n"); % **literal**');
    assert.equal(await page.locator('mjx-merror, [data-invalid-tex]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const [engine, useChromium] of [[chromium,true],[webkit,false]]) {
    for (const viewport of [{width:390,height:844},{width:844,height:390},{width:1280,height:800}]) {
      await check(engine, viewport, useChromium);
      console.log(engine.name() + ' ' + viewport.width + '×' + viewport.height + ' passed');
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
