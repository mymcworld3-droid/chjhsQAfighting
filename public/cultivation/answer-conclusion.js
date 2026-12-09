(function (root) {
  'use strict';

  const clean = value => String(value ?? '').normalize('NFKC').trim();
  const textAnswerKey = value => clean(value)
    .replace(/^\s*(?:\\\(|\\\[|\$\$?)/, '')
    .replace(/(?:\\\)|\\\]|\$\$?)\s*$/, '')
    .replace(/^(['"])([\s\S]*)\1$/, '$2')
    .replace(/[’‘]/g, "'")
    .replace(/[「」『』"\s。，．；;！!]/g, '').replace(/\.+$/, '')
    .toLowerCase();

  // Read a complete quoted option before attempting the legacy short forms.
  // A quoted option can contain spaces, commas, parentheses, or inline math.
  const quoted = ['〈〉', '《》', '「」', '『』', '“”', '""']
    .map(([open, close]) => `${open}([^${close}\\n]{1,1200})${close}`);
  const short = String.raw`['（(]?\s*(\${1,2}[^$\n]{1,180}\${1,2}|\\\([^\n]{1,180}?\\\)|[+-]?\s*\\(?:dfrac|tfrac|frac)\s*\{[+-]?\d{1,24}\}\s*\{[+-]?\d{1,24}\}|[^\s,，。；;\n〈〉《》「」『』“”"'（）()]{1,100})`;
  const conclusion = new RegExp(String.raw`(?:正確答案|標準答案|最終答案|唯一正解|答案應為|答案為|答案是|正解為|正解是|故選|應選|因此選)\s*(?:[:：]|為|是)?\s*(?:` + [...quoted, short].join('|') + ')', 'gi');

  function explicitChoiceAnswers(explanation) {
    const answers = [];
    for (const match of clean(explanation).matchAll(conclusion)) {
      answers.push(match.slice(1).find(value => value !== undefined).trim());
      if (answers.length === 6) break;
    }
    return answers;
  }

  function choiceAnswerMismatch(correct, wrong, explanation) {
    const expected = textAnswerKey(correct);
    const alternatives = new Set(wrong.map(textAnswerKey));
    return explicitChoiceAnswers(explanation).some(answer => {
      const stated = textAnswerKey(answer);
      return stated !== expected && alternatives.has(stated);
    });
  }

  const api = { explicitChoiceAnswers, choiceAnswerMismatch, textAnswerKey };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QAAnswerConclusion = api;
})(globalThis);
