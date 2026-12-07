'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Guard=require('../public/cultivation/math-guard.js');
const {questionQualityIssue}=require('../question-quality.cjs');
const broken=[
  '$'+String.fromCharCode(12)+'rac{1}{2}$',
  '$x'+String.fromCharCode(9)+'heta$',
  '$x'+String.fromCharCode(10)+'eq 2$',
  '$'+String.fromCharCode(8)+'eta$',
  '$'+String.fromCharCode(13)+'ightarrow$',
  '$\\frca{1}{2}$','$\\frac{1}$','$\\sqrt{}$','$x^$',
  '$x\\right)+\\left(y$','$\\\\frac{1}{2}$',
  '分數 \\frac{1}', '$$  $$'
];
test('reject silent JSON escape damage, unknown commands, missing operands and invalid delimiter order',()=>{
  for(const v of broken)assert.equal(Guard.inspectQuestionField(v).valid,false,JSON.stringify(v));
});
test('preserve valid shorthand fractions, vectors, matrix rows, chemistry and multilingual prose',()=>{
  for(const v of [
    '$\\frac12$','$\\sqrt[3]{x}+\\theta$',
    '$$\\begin{aligned}x&=2\\\\y&=3\\end{aligned}$$',
    '$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$',
    '$x^{2}$','$\\text{m/s}+\\vec{a}$','計算 \\frac{1}{2}',
    'English reading: The next day, Mia saw a flower.','中文換行\n第二段',
    '2H₂ + O₂ → 2H₂O','$\\mathrm{H}_2\\mathrm{O}$','價格為 \\$50'
  ])assert.equal(Guard.inspectQuestionField(v).valid,true,JSON.stringify(v));
});
test('generation checks every field, not just the question stem',()=>{
  const q={q:'計算 $1+1$。',correct:'2',wrong:['1','3','4'],exp:'相加可得 2。'};
  assert.equal(questionQualityIssue(q),'');
  for(const v of broken.slice(0,11)){
    for(const field of ['q','correct','exp'])assert.notEqual(questionQualityIssue({...q,[field]:v}),'',field+':'+JSON.stringify(v));
    assert.notEqual(questionQualityIssue({...q,wrong:['1','3',v]}),'');
  }
});
