# 專注與自適應共用真人參考來源

兩種模式共用既有 `question-references/`、真人原題來源核准清單及 `docs/reference-candidates/` 的原始來源盤點。不要為自適應重新搜尋已收集的同一題，也不要複製另一份未經核實的題庫。

離線準備共用工作清單：

```sh
node scripts/prepare-shared-reference-review.cjs shared-reference-worklist.json
node --test tests/shared-reference-review.test.cjs
```

清單重用既有真人題稽核和 PDF 候選盤點，含原始網址、題號、科目、已有完整草稿／答案複核狀態，不含題幹、選項、答案或設計文字，不是正式供應題。舊庫自編與改編題不當作真人原題；舊考試來源自述只能成為查證線索。已通過專注核准的原題亦須核對自適應特定教材版本、細考點、深度、原始文件、AI 分析／生成／快取及共享權利、獨立語意審核與撤回期限。

沿用現有 adaptive signed reference-catalog、reference-access 和 trusted registry 匯入流程；符合該流程的同一原始來源可供自適應使用，無須重新找題。既有正式全文 PDF 不直接送入自適應只允許個別例題文字證據的擷取器；需合法且忠實的個別例題證據及獨立核准，不以本地轉錄或自動生成簽章替代。未有合格資料時保持 fail-closed。不得從此清單自動寫核准、模型 prompt、正式資料庫或共享快取。

本輪只建立來源共用的離線準備入口，並不宣稱已將任何原題正式派發或啟用；目前專注核准清單仍為空。未呼叫模型、未操作 Render。
