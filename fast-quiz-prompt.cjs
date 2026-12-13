'use strict';
// Compact generation instruction. Existing server validation is always retained.
const MODES = new Set(['raid-quick-simple', 'raid-standard', 'battle-fast', 'immortal-fast', 'immortal-avatar', 'meditation-literacy','tactical','focused-fast','comprehensive-fast']);
const { ANSWER_AND_EXPLANATION_RULES, subjectReliabilityPrompt } = require('./quiz-answer-prompt.cjs');
const {COMPACT_VISUAL_PROMPT}=require('./question-visual-prompt.cjs');
const Knowledge = require('./public/cultivation/knowledge-points.js');
function quickQuizPrompt({ mode, subject, level, topic, rank, difficulty, previousQuestions = [],
  previousMeta = [], targetForm = '', quality = {}, retryIssue = '', randomSeed = '', knowledgePointId = '', generationTaskId = '', adaptiveFields = null, openFocused=false } = {}) {
  if(openFocused&&mode!=='focused-fast')throw Error('Open focused prompt is isolated to focused practice');
  if (!MODES.has(mode)) throw new Error('Unsupported fast quiz mode');
  const safe = (value, n=140) => String(value ?? '').slice(0,n);
  const quick = mode === 'raid-quick-simple';
  const topicLimit = ['tactical','focused-fast','comprehensive-fast'].includes(mode) ? 240 : 180;
  const previous = previousQuestions.slice(-10).map(value => safe(value,140));
  const previousForms = previousMeta.slice(-7).map(item => [safe(item.concept_id,45),safe(item.template_id,60),safe(item.question_form,35)]);
  const spec = {
    q: '完整題幹', correct: '唯一正解',
    wrong: ['確定錯誤一','確定錯誤二','確定錯誤三'],
    exp: openFocused?'完整必要且答案一致的解析':'精簡且答案一致的解析', subject: safe(subject,40), sub_topic: safe(topic,topicLimit),
    knowledge_points:[{subject:Knowledge.subject(subject),id:'清單中的 ID',name:'清單中的名稱'}],
    concept_id: '考點短ID', template_id: '解題骨架短ID', question_form: openFocused?'自行命名英文描述標籤':safe(targetForm,40),
    ...(generationTaskId ? {generation_task_id:safe(generationTaskId,100)} : {}),
    ...(adaptiveFields||{}),
    cognitive_level: quick ? 1 : (Number.parseInt(quality.cognitive,10) || 2),
    reasoning_steps: quick ? 1 : (Number.parseInt(quality.steps,10) || 2)
  };
  return [
    Knowledge.subject(subject)==='英文' ? '你是台灣國教專業教師。只出一道高品質英文科單選題；依本科核對規則選擇語言，解析使用繁體中文，回傳純 JSON。' : '你是台灣國教教師。出一道繁中單選題，只回傳 JSON。',
    openFocused?require('./focused-generation-policy.cjs').expandedAnswerRules(ANSWER_AND_EXPLANATION_RULES):ANSWER_AND_EXPLANATION_RULES,
    openFocused?COMPACT_VISUAL_PROMPT:['focused-fast','comprehensive-fast'].includes(mode) ? '快速題必須使用完整純文字及 TeX，不依賴圖形、圖表或外部資料；只考一步基本觀念或計算。' : COMPACT_VISUAL_PROMPT,
    subjectReliabilityPrompt(subject,openFocused?{examples:false}:undefined),
    '科目='+safe(subject,40)+'；程度='+safe(level,32)+'；指定範圍='+safe(topic,topicLimit)+'；難度='+
      (openFocused&&['國文','英文'].includes(Knowledge.subject(subject))?'理解與應用深度（排程標記 '+safe(difficulty,16)+'）':quick?'easy':safe(difficulty,16))+'；段位='+Number(rank||0)+'；隨機種子='+safe(randomSeed,24),
    '禁止超綱或跨科。',
    mode==='meditation-literacy' ? '素養情境可來自新聞時事、文章或數據，但必須實際運用本科已學知識；單純找文章主旨、作者態度或摘抄資訊，不可視為素養題。' : '',
    mode === 'tactical' ? '此題用於問道試煉，必須嚴格考查已儲存的指定章節、分流及核心考點；不得用同科其他章節、同年級其他單元、不同數學版本或個人預設年級代替。' : '',
    openFocused?'自由設計題型、推理方式及步數；依實際深度回報認知層級與推理步數，不限固定數字。':'題型='+safe(targetForm,40)+'；認知層級='+(quick?1:quality.cognitive||2)+
      '；推理步數='+(quick?1:quality.steps||2),
    !quick && quality.instruction ? '深度要求：'+safe(quality.instruction,300) : '',
    '獨立解題，唯一正解，三個錯誤選項互不等價。',
    Knowledge.promptFor(subject, knowledgePointId),
    '錯題須重寫 q、correct、wrong、exp；數學式用 $...$。解析不留「本題有錯」「答案錯誤」「更正」等修訂註記。',
    '最近題目：'+JSON.stringify(previous),
    '近期考點／骨架／形式：'+JSON.stringify(previousForms),
    retryIssue ? '前次錯誤：'+safe(retryIssue,280)+'。重新生成 JSON，不得僅改解析。' : '',
    '只回傳這個 JSON 結構（內容請依題目替換）：'+JSON.stringify(spec)
  ].filter(Boolean).join('\n');
}
module.exports = { MODES, quickQuizPrompt };
