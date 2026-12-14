'use strict';

// Applies inside existing JSON strings; no extra request or schema field.
const QUESTION_TEXT_RULES = [
  '[自主排版] 使用自然的臺灣教材用語。沒有固定關鍵字或必用格式，短題可純文字。可強調否定、條件或精度，不得用外觀暗示正解。',
  '**粗體**、*斜體*、~~刪除線~~、<u>底線</u>、<sup>上標</sup>、<sub>下標</sub>。可用 Markdown 表格（含分隔列）、- 或 1. 條列、單或三反引號程式碼（保留縮排）。',
  String.raw`數學用 \(行內\) 或 \[獨立\]，支援 $...$、$$...$$ 與 mhchem。定界符成對，公式內無 Markdown。`,
  String.raw`只序列化一次：\n 換行、\n\n 分段，TeX 的每個反斜線寫成兩個，如 "\\(x=1\\)"。選項不編號，解析引用內容。禁用其他 HTML、CSS、JavaScript，JSON 外無圍欄。`
].join('\n');

module.exports = { QUESTION_TEXT_RULES };
