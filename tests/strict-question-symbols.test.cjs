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
  '$A'+String.fromCharCode(13)+'ightleftharpoons B$',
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
    'English reading: The next day, Mia saw a flower.','中文換行\n第二段','English text\r\nThe next paragraph.', '$A\\rightarrow B$',
    '2H₂ + O₂ → 2H₂O','$\\mathrm{H}_2\\mathrm{O}$','價格為 \\$50'
  ])assert.equal(Guard.inspectQuestionField(v).valid,true,JSON.stringify(v));
});
test('generation checks every field, not just the question stem',()=>{
  const q={q:'計算 $1+1$。',correct:'2',wrong:['1','3','4'],exp:'相加可得 2。'};
  assert.equal(questionQualityIssue(q),'');
  for(const v of broken){
    for(const field of ['q','correct','exp'])assert.notEqual(questionQualityIssue({...q,[field]:v}),'',field+':'+JSON.stringify(v));
    assert.notEqual(questionQualityIssue({...q,wrong:['1','3',v]}),'');
  }
});

test('chemistry macros, equilibrium arrows and explicit scripts are correctly guarded',()=>{
 const valid=[
   String.raw`硫酸根 \ce{SO4^2-}。`,
   '$\\ce{2H2 + O2 -> 2H2O}$',
   '$\\ce{N2 + 3H2 <=> 2NH3}$',
   '$\\ce{Ag+ + Cl- -> AgCl v}$',
   '$\\ce{^{14}_6C}$','$\\ce{CuSO4.5H2O}$',
   '$\\pu{0.1 mol/L}$','$\\rightleftharpoons$',
   '離子 \\mathrm{SO}_4^{2-}'
 ];
 for(const v of valid)assert.equal(Guard.inspectQuestionField(v).valid,true,v);
 for(const v of ['$\\ce{}$','$\\ce{ }$','$\\ce H2O$','反應 \\ce','反應 \\ce{H2O','$\\pu{}$','$\\ce{SO4^}$','$\\ce{H2O}\\frca{1}{2}$'])
   assert.equal(Guard.inspectQuestionField(v).valid,false,v);
 assert.equal(Guard.normalizeMathText('硫酸根 \\ce{SO4^2-}。'),'硫酸根 \\(\\ce{SO4^2-}\\)。');
 assert.equal(Guard.normalizeMathText('離子 \\mathrm{SO}_4^{2-}'),'離子 \\(\\mathrm{SO}_4^{2-}\\)');
 assert.equal(Guard.normalizeMathText('反應 \\rightleftharpoons 生成物'),'反應 ⇌ 生成物');
});
