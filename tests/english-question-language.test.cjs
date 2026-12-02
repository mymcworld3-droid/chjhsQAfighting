'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {englishLanguageIssue}=require('../english-question-language.cjs');
const {quickQuizPrompt}=require('../fast-quiz-prompt.cjs');
const {subjectReliabilityPrompt}=require('../quiz-answer-prompt.cjs');
const target={subject:'英文',topic:'科普、社會議題與人文'};
const valid={
 q:'A city introduced a bicycle sharing program to reduce traffic in its busiest shopping district.\n\nA year later, researchers observed fewer motorcycles downtown but heavier traffic in several nearby neighborhoods.\n\nWhich conclusion is best supported by both paragraphs?',
 correct:'The program may have shifted some traffic to nearby neighborhoods.',
 wrong:['Traffic fell everywhere.','Motorcycle traffic increased downtown.','The researchers did not study traffic.'],
 exp:'核心區車流下降，但鄰近區域負荷提高。'
};
test('rejects the reported Chinese science reading item even without subject metadata',()=>{
 assert.match(englishLanguageIssue({q:'根據長篇閱讀文章內容，前段提及共享單車計畫，後段則指出外圍交通負荷增加。何者正確？',correct:'交通負荷轉移',wrong:['沒有改變','同步下降','全面解決']},target),/英文/);
});
test('requires both actual English paragraphs and English question and options',()=>{
 assert.equal(englishLanguageIssue(valid,target),'');
 assert.match(englishLanguageIssue({...valid,q:'According to the article, which conclusion is best supported?'},target),/兩個完整英文段落/);
 assert.match(englishLanguageIssue({...valid,q:valid.q.split('\n\n').slice(1).join('\n\n')},target),/兩個完整英文段落/);
 assert.match(englishLanguageIssue({...valid,wrong:['全面解決',...valid.wrong.slice(1)]},target),/英文/);
 assert.equal(englishLanguageIssue({...valid,subject:'英語',sub_topic:'跨段落比較'}),'');
});
test('preserves bilingual vocabulary, translation and other subjects',()=>{
 assert.equal(englishLanguageIssue({q:'Choose the Chinese meaning of sustainable.',correct:'永續的',wrong:['短暫的','快速的','昂貴的']},{subject:'英文',topic:'翻譯寫作'}),'');
 assert.equal(englishLanguageIssue({q:'下列敘述何者正確？',correct:'甲',wrong:['乙','丙','丁']},{subject:'國文',topic:'長篇閱讀'}),'');
});
test('regular and fast prompts explicitly distinguish English reading and explanation',()=>{
 assert.match(subjectReliabilityPrompt('英文'),/原文、問題及四個選項全部用英文/);
 const prompt=quickQuizPrompt({mode:'focused-fast',subject:'英文',topic:target.topic});
 assert.match(prompt,/英文科單選題/);
 assert.match(prompt,/至少兩個完整英文段落/);
 assert.doesNotMatch(prompt,/高品質繁體中文單選題/);
});
