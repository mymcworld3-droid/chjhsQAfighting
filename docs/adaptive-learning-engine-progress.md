# 自適應學習引擎 Beta — 開發進度與架構基線

規格：V1.2，docs/adaptive-learning-engine-beta.md（文末 V1.2 優先條款）。
目標分支：main。基準提交：`8614dff06518962901e123a010dbfddc5d37a453`（2026-11-28）。
階段 0｜最新 main 盤點與架構基線：**passed**。階段 1｜Beta 入口及功能開關：**passed**。階段 2A｜共用資料契約與隔離基礎：**passed**。階段 2B｜程式層級隱私清除、資料層及回滾：**passed**（正式部署驗收依使用者指示延至第 25 階段，仍未驗證）。第 3A 階段：**passed**（798b63a 的 21/21 CI 全綠）。第 3B 階段：**工程驗收 passed；外部驗收 deferred/blocked**（標準 Gemini Google Search Grounding 的使用與年齡條款不符本案分析/共享目的；Brave 不再是必要依賴；Wikimedia 真實搜尋及章節擷取通過，數學/物理及化學速率計量單題候選與頁級授權訊號通過；初速率法、單題人工證據及適齡 AI 待驗收）。最新通過工程開發階段：23；第24階段依使用者指定 skipped，未宣稱真人驗收；當前第25階段 **blocked（正式服務）**；工程測試已通過但發布必需條件未齊全，第26階段發布鎖保持關閉。
本文件與測試修正為同一提交；提交 SHA 由 `git log -1 --format=%H -- docs/adaptive-learning-engine-progress.md` 或 GitHub 檔案歷史取得，不在提交內容內自我引用雜湊。Beta 僅完成獨立開發預覽入口；正式環境未啟用。

## 0A. 實際程式盤點與重用清單

以下是固定基準 SHA 的 Git tree（2566 entries，未截斷）、AGENTS.md、package.json、CI、相關原始檔案及文件的盤點。不是照設計規格假定模組已存在。

| 領域 | 現有程式及能力 | Beta 缺口與處理方向 |
|---|---|---|
| 入口與 UI | public/index.html（page-learning、page-quiz、既有 focused 選項）；public/main.js（載入及開關慣例）；public/main-legacy.js（單人出題、預取及答題）；public/cultivation/home-wireframe.js（學習入口）；public/cultivation/gameplay-page.js（歷練導覽）；public/styles/learning-page.css | index.html 的現行文字是「專注練習 (自訂單元)」（約 L1183），page-learning 靜態清單目前僅每日英文單字。搜尋「專注學習」只回傳新規格，尚無證據證明它是獨立靜態卡片。第 1 階段應先核對實際呈現與既有入口，將 Beta 放在對應專注學習入口之後，不擅自新建全域導覽，也不將 Beta 變成舊 sourceMode 的未支援值。 |
| 範圍與教材 | public/cultivation/curriculum-scope.js（年級、科目、版本及冊次延遲載入、章節勾選及 focusedUnits）；curriculum-catalog.cjs（validateScope、scopeConcepts、scopePrompt、questionIssue）；curriculum-data/books/、concept-registry/、public/curriculum-data/index.json、public/cultivation/curriculum-range-rules.js；docs/grade11-curriculum-versions.md | 優先重用有來源及版本的資料、穩定 ID 與既有跨版本規則；缺真實網路證據的細觀念仍須待驗證。新增自然語言、跨冊消歧、來源定位、confirmed/uncertain/excluded、個人 revision；不把現有 AI 拆解當出版社官方證據。 |
| 適性學習 V1 | adaptive-learning-api.cjs（/api/adaptive-learning/plan、lesson；registry 優先，AI 分析與暫定 fallback、adaptiveScopePlans、cache/pending、帳號及 focusedUnits 驗證）；public/cultivation/adaptive-learning-rules.js（POLICY、MIX 6 補強/2 複習/2 挑戰，1/3/7 天、三難度）；public/cultivation/adaptive-learning.js（stats.adaptiveLearningV1、提示/答題、outbox）；docs/adaptive-learning.md | 已有背景適性學習，不是新 Beta。保留既有政策與舊模式行為；Beta 獨立 scope revisions、五級難度及 40/30/20/10 配額，重用純函式與安全 UI，不將舊計畫當 verified 或把新掌握度覆蓋 V1。 |
| 真人參考 | quiz-references.cjs 讀取 question-references/index.json，selectReferences 及 referencePrompt 兩層使用 human-reference-policy.cjs；curriculum-data/human-reference-provenance.json 的 approvals 目前為 0；docs/human-reference-provenance.md、AGENTS.md | 有歷史候選檔不代表有可用真人參考。嚴禁 AI 簽核人類原題、改寫匯入或繞過 gate。Beta 必須真實檢索且不依靠預建題庫；依法可使用的抽象題型分析獨立保存，不把 AI 分析當批准的原題，也不得直接輸送未批准舊題原文。若需要完整原題重用，依既有政策由真人批准；權利不明則跳過或只使用合法抽象結構，無來源須標明。 |
| 出題與排程 | server.js /api/generate-quiz（生成、CurriculumCatalog、referencesFor、taskPlan、adaptiveContext、scopeExclusions、題型/近期骨架及題庫選擇）；quiz-generation-tasks.cjs；fast-quiz-prompt.cjs；quiz-answer-prompt.cjs；ai-router.js | 沿用題型與台灣學科提示詞，不讓模型決定整個範圍；增加 Beta 專屬考點排程、網路來源及 provenance、多題型 schema。 |
| 品質與答案 | question-format.cjs、question-quality.cjs、numeric-calculation-guard.cjs（有界算術解析，不 eval）、server.js reviewCandidate（validIndices、範圍、相似度）、question-report-api.cjs | 既有 reviewCandidate 雖要求先解題但同一請求內仍提供標示答案及解析；不是嚴格盲解。server.js 的 independentReview 在部分 legacy OpenAI-only 路徑可為 null。Beta 必須獨立 fail-closed，不移植此例外，另加盲解、全部多選正解比對、深度與可讀性 rubric。舊模式不在本階段變更。 |
| 已審核 AI 題庫 | ai-question-bank.cjs（Drive OAuth、scopeCode、fingerprint、compatible、publish）；docs/ai-drive-question-bank.md；bank-catalog.cjs、public/banks/ | 可重用合法且版本相符的已審核原創題；不得冒充真人。Drive 既有配置與實際 OAuth 可用性未確認；補題現有單實例記憶體工作並非持久佇列。 |
| 並行與暫存 | quiz-generation-tasks.cjs、quiz-spare-pool.cjs（server-only Map、TTL 8 分鐘、每範圍 4 題）、public/solo-question-cache.js（local storage、結構相似度）；public/main-legacy.js 預取迴圈 | 重用去重、限量、併發策略；Beta 需持久化 job/lease/owner/revision、原子領題、失敗降級，不以瀏覽器存活或記憶體快取當持久工作。 |
| 學習足跡及回報 | adaptive-learning.js、adaptive-learning-rules.js、quiz-history-view.js、solo-learning-rules.js（獎勵）、quiz-scope-exclusions.cjs（/api/quiz/scope-exclusions）、public/cultivation/quiz-scope-exclusion.js、question-report-api.cjs（/api/verify-report、awardOnce）、study-question-bridge.js、question-presentation.js | 重用呈現、身份、歷史與冪等設計；Beta 的超綱修正需新 revision、撤銷及舊題清理，錯題不計弱點；不得新增獎勵或改舊模式。 |
| 資料層及部署 | Node/Express server.js；server-repositories.cjs；firebase-admin-projects.cjs；d1-store.cjs；cloudflare/d1/src/worker.mjs 與 migrations；public/data-store.js、public/cultivation/data/project-repository.js；docs/cloudflare-d1-setup.md、docs/ai-drive-question-bank.md | 文件描述 Render 後端、Firestore 或 Cloudflare D1 gateway、GitHub Pages 前端；實際正式 backend/worker/secret 狀態未確認。沿 repository abstraction 設計相容交易及持久 job；沒有確認常駐 worker 就不得假定可用。 |

### 依賴圖（現況與後續隔離）

```text
既有 focusedUnits / curriculum-scope → curriculum-catalog
  → adaptive-learning-api → adaptive-learning-rules / adaptiveScopePlans
  → server.js generate-quiz → task plan + quiz-references/human-reference-policy
  → ai-router → format/quality/scope/review → spare pool / AI bank / client quiz
  → adaptive-learning.js / stats.adaptiveLearningV1 / report API
新 Beta（尚未實作）：
  獨立入口 → scope parser / curriculum resolver / revision store
  → web SearchProvider / safe FetchProvider / reference patterns
  → scheduler → generator → independent blind solve + quality gate
  → durable queue → authenticated serve/answer → feedback & scope revision
  共用：auth/repository/catalog/presentation/pure validation；舊流程不替換。
```

### 網路搜尋與部署能力（第 0 階段結論）

- ai-router.js 實際讀到 Gemini REST generateContent（contents/generationConfig）、OpenAI-compatible chat/completions（messages），路由具模型/timeout/validate 設定；未見真實搜尋工具參數或搜尋結果證據處理。現有 `.env.example` 宣告 Gemini/OpenAI 相容 provider 及 Firebase/D1 連線欄位，未見專用搜尋服務欄位。不能把生成 API 或本聊天室的網路工具算成遊戲部署已具備 web search。
- GitHub 已讀寫授權。正式 Render 搜尋 API 憑證、模型搜尋能力、實際出站網路與合法來源擷取均**未驗證**；未讀取或輸出秘密值。第 3 階段需選擇實際合法 provider，驗證服務及憑證是否可用；缺配置時列阻塞，不用 mock 充當上線結果。第 0 階段不發真人題、不匯入任何來源。
- 入口候選的實際瀏覽器畫面、正式資料庫後端和工作執行型態仍待相應階段驗證。規格的品質目標均未實測。
- 隔離決策：不修改 AGENTS.md 或 human-reference-policy，不新增 feature flag、不修改現有遊戲資料及玩法。第 1 階段才新增預設關閉的獨立入口及開關，正式第 26 階段才可開放。

## 0B. 基準測試與既存 CI 回歸

基準 CI：
- Cultivation regression tests [46147986611](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46147986611)，Node 24，`npm install --no-audit --no-fund`、`npm run check:module-versions`、`node --test --test-reporter=tap --test-timeout=60000 tests/*.test.cjs`。module versions 步驟已走完，測試 3323，3321 pass、1 fail、1 其餘（以原始 TAP summary 為準）。失敗位於 tests/weapon-dungeons.test.cjs:602，公開萬獸險域進度回傳非 undefined。前一提交 c918fd4 的同類 workflow 亦失敗；不將其誤認為 Beta 改動造成。
- Tactical browser acceptance [46147986695](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46147986695)：success。
- Pages build and deployment [46147986032](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46147986032)：success；基準 commit check-runs 的 Workers Builds: qingyun-d1-gateway 亦 success。
- 前一提交的 Dungeon co-op browser acceptance [46135990210](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46135990210)：success，非本 SHA 的新增驗收。
- 本地執行環境：Node v22.16.0，git ls-remote 無法解析 github.com，沒有本地專案 clone，因此沒有聲稱執行本地 Node 回歸測試；以 GitHub Actions Node 24 的真實結果作本階段驗收。不得將靜態核對當作測試通過。

已定位既存錯誤：public/cultivation/weapon-dungeon-rules.js 的 WILD_ID 已 hidden:false，docs/weapon-dungeons.md 明確記錄萬獸險域正式開放，tactical-combat-api.cjs:513–530 的 weaponDungeonState 僅過濾未公開副本。原測試先斷言 p.byDungeon 正確，下一行卻要求相同條件再讀為 undefined，與公開契約矛盾。修正最後的過時隱藏斷言，改為檢查普通 API 重讀仍保留完整 byDungeon、石域 legacy 進度及票券不變、可見萬獸險域清關與解鎖值一致、六階 locked flags 正確；保留所有既有重送、通關、前階解鎖、票券斷言，不更改產品規則或刪測試。需由新 CI 驗證。

本次變更檔案：
- docs/adaptive-learning-engine-progress.md（本盤點/交接紀錄）。
- tests/weapon-dungeons.test.cjs（0A 基準回歸測試契約修正，僅測試）。

## 後續驗收及進度

| 階段 | 狀態 |
|---|---|
| 0 | passed — 124e2e2 基準 CI 全部成功 |
| 1 | passed — 917be25 全部 23 項 CI checks 成功，四種 Chromium 尺寸通過 |
| 2A | passed — 6017cd0 21 checks 全部成功 |
| 2B | passed — 7ad19d3 22/22 checks 成功；程式層級驗收完成，正式 Firebase/D1/部署/隔離回滾延至第 25 階段、未驗證 |
| 3A | passed — 798b63a 21/21 checks 成功，13 項新增測試通過 |
| 3B | blocked — Wikimedia 真實搜尋及章節擷取已通過；個別例題原始權利/真人/台灣課綱及適齡 AI 待驗收 |
| 4–9 | passed — 第9階段 0f2cbd1 21/21；最新 main 1a1bc41 22/22 success |
| 10 | passed — 0a2a1d3 21/21 checks；3544 pass／0 fail／1 skipped |
| 11 | in_progress — 題型分析與檢索排序提交待 CI |
| 12–24 | not_started |
| 25 | not_started — 含延後的正式部署、安全、生命週期、備份與回滾驗收 |
| 26 | not_started — 全部必要驗收通過後才能發布 |

接續時先讀完整規格與本文件，核對最新 main 的 CI。若仍有失敗，修正本階段阻塞，不降低驗收。若本次測試修正的 CI 通過，記錄真實 run URL、測試數與提交 SHA，再開始第 1 階段。未確認正式搜尋服務不等於現有搜尋已啟用；第 3 階段需完成真實驗證。

## 第 0 階段最終驗收（2026-11-28）

提交 `124e2e21cc50a839c359e2f745935a4cfd30f52d`：
- 回歸 [46150632032](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46150632032)：success；3323 tests、3322 pass、0 fail、0 cancelled、1 skipped/其他（依 TAP）。
- 戰鬥瀏覽器 [46150632059](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46150632059)：success。
- Pages [46150631534](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46150631534)：success。
- 新武器候選驗收 [46150632056](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46150632056)：success；所有 21 個 check-runs（含 Worker）均 completed/success。第 0 階段通過。

## 第 1 階段｜入口及功能開關

基準 SHA：`124e2e21cc50a839c359e2f745935a4cfd30f52d`。實際確認專注入口是洞府 → 範圍設定 → 範圍研修所的「專注練習 (自訂單元)」，由 scope-fullscreen.js 移動 set-source-mode 所在 block，沒有名為「專注學習」的獨立卡片。因此採既有選單正下方的獨立按鈕，沿用研修所配色與原生 dialog；不插入未支援的 sourceMode、不新增全域導覽、不變更草稿或舊儲存行為。只有 page-settings 開啟的研修所提供預覽，不在戰鬥或答題入口啟用。

- `adaptive-learning-engine-beta-api.cjs` + server.js：獨立 GET /api/adaptive-learning-engine-beta/status，沿用 verifyMainIdentity，no-store、缺身份/配置/錯誤 fail closed；無資料寫入、無題目發放。環境開關 ADAPTIVE_LEARNING_ENGINE_BETA=1 且 NODE_ENV 為 development/test 才可預覽，正式 release 常數 false，直到第 26 階段才可按驗收調整。.env.example 預設 0，不改正式部署設定。
- public/index.html、public/cultivation/scope-fullscreen.js、public/cultivation/adaptive-learning-engine-beta.js、public/styles/curriculum-studio.css：靜態預設隱藏，從設定研修所按需載入；伺服器同意後才顯示；每次點擊重新驗證、前景定期刷新及失敗隱藏，關閉安全返回既有範圍、不保存新資料，帳號切換不接受遲到回應。未提供正式出題，顯示實際開發預覽狀態。module-versions 同步更新。
- tests/adaptive-learning-engine-beta.test.cjs：預設/正式關閉、驗證權限、停用、失效與舊模式契約。
- scripts/test-adaptive-learning-engine-beta-browser.cjs 及 tactical-browser workflow：真實 Chromium，以隔離 fixture 身份與宿主頁、實際入口 HTML/CSS、前端 module 和後端 handler 驗證手機/平板直橫式、關閉及 Escape、帳號切換、舊模式與選擇保留。不是正式網站全流程或真實帳號驗收。
- 測試命令：`node --test tests/adaptive-learning-engine-beta.test.cjs`（包含於完整回歸）、`npm run check:module-versions`、`node scripts/test-adaptive-learning-engine-beta-browser.cjs`（CI）。目前本地尚無完整 checkout；本提交 CI 實測結果待確認，不標 passed。
- 尚未驗證正式搜尋與憑證、正式瀏覽器真實帳號及完整學習流程（後續階段）。不改正式開關，不實作第 2 階段。CI 通過後才記錄第 1 階段 passed 並進第 2 階段。

## 第 1 階段最終驗收（2026-11-28）
基準 `917be256e5e33b8554ecbb50af8506b3a7baf34e`。完整回歸 [46152230445](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230445)：3328 tests、3327 pass、0 fail、1 skipped。實際 Chromium [46152230500](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230500) 日誌明列 Adaptive Beta preview passed 360x640、640x360、768x1024、1024x768。另 [新武器](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230513)、[參考題稽核](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230438)、[合作副本](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230459)、[Pages](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46152230173) 與 Worker 全部成功（23 checks）。第 1 階段 passed。

## 第 2A 階段｜資料契約與伺服器隔離基礎
基準 `917be256e5e33b8554ecbb50af8506b3a7baf34e`。第 2 階段拆 A/B：先建立嚴格資料契約及 server-only repository，下一子階段確認實際資料層存取規則與帳號刪除/回滾；不跳至第 3 階段。
- 新增 adaptive-learning-engine-beta-contract.cjs：13 種 v1 schema（edition, section, concept, scope, source, reference, question, review, job, queue, attempt, mastery, report），未知欄位/版本 fail closed，單選、多選、數值、來源證據、觀念版本、範圍及掌握度基本一致性。schema 通過不代表教材或真人來源已確認。舊 q/correct/wrong/exp 轉為 pending candidate，不沿用舊核准、不改舊資料。
- 新增 adaptive-learning-engine-beta-store.cjs：獨立 adaptiveEngineBetaV1_* 文件集合；私有鍵依驗證 owner + record ID 雜湊，scope 每次 append immutable revision + head 原子更新；拒絕跨帳號、舊 revision 工作、未確認考點、不允許玩家讀 shared 題目。shared 候選只准 server-only append；暫不支援批准/正式發題/queue 寫入/作答記帳，避免偽造未實作安全流程。不註冊新資料路由，不從正式玩家建立資料。
- d1-browser-api.cjs：Beta 集合及任何未來版本前綴在通用瀏覽器 API 一律拒絕，包含管理員、query/doc/watch/交易讀寫；buildTarget 在資料庫查詢前拒絕，不洩漏存在性。沿用現有 D1/Firestore transaction 介面，不改舊資料結構與既有 API。
- tests/adaptive-learning-engine-beta-contract.test.cjs：13 schema roundtrip、錯誤格式/版本、舊題轉換、兩帳號相同 scope ID、交易/版本、D1 SQLite 實際 adapter fixture、通用 API 阻擋，未審核題不能進 queue。全為 synthetic fixture，不作真實教材/真人來源。
- 測試命令：node --test tests/adaptive-learning-engine-beta-contract.test.cjs（完整 CI glob 自動包含）、npm run check:module-versions、既有完整回歸及瀏覽器 workflow。本地未執行完整 checkout；新 CI 待確認。
- 遷移/回滾：D1 使用既有 documents 通用結構，無 DDL/批次搬遷；舊 users、focusedUnits、adaptiveLearningV1、舊題庫不被重寫。未知版本拒絕並保留原資料，日後新增版本須以明確轉換及測試處理；關閉 Beta 即停止新路由，先保留合法 Beta 資料，不自動逆向覆蓋 legacy。第 2B 補可驗證的匯出、清除與回滾演練，禁止對真實玩家啟用持久寫入直至確認。
- 阻塞與後續：專案只有 firestore-c.rules，未找到 A 專案實際生效的 Firestore Rules；不能從 D1 的 API 拒絕推斷 Firestore 亦安全。既有 public/account-delete.js 的帳號刪除沒有 Beta 集合清除。第 2B 需整合經認證的資料清除、確認 Firestore A/D1 後端隔離及保留期限/停用測試；正式搜尋服務仍屬第 3 階段。正式 Beta 保持 release-locked；本階段沒有啟用新資料路由。CI 完成後仍需先完成 2B，才能標記第 2 階段 passed。

## 第 2A 階段最終驗收（2026-11-28）
基準 `6017cd0f1332a6dc1d94850f8c65ca9baed8e63c`。完整回歸 [46155720131](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46155720131)：3347 tests、3346 pass、0 fail、1 skipped。另 [戰鬥瀏覽器](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46155720104)、[武器候選](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46155720107)、[Pages](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46155718915) 與 Worker 全部成功（21 checks）。第 2A 通過。

## 第 2B 階段｜帳號清除、權限、遷移回滾
- Firestore A 正式 Rules 未能取得，不能宣稱已驗證或直接覆寫既有 Rules。改採 D1 A 專用 Beta 儲存：production factory 必須明確 D1 + STORAGE_REQUIRED=1，底層只接受 D1Store A（唯一例外為明確標示的隔離記憶體測試 fixture）。沒有 Beta 資料讀寫 HTTP 路由；唯一新增 POST 是經身份驗證的本人清除。原有 Firestore A 遊戲資料不搬遷、不更動。若既有遊戲仍使用 Firestore，不啟用 Beta 持久化。
- purgeOwnerBatch：先提交獨立 hashed deletion fence，全部 private read/append transaction 檢查 fence；再逐集合按 ownerId 查詢、有限批次交易清除 scope/head/job/queue/attempt/mastery/report，重試直到完整；不影響其他玩家或 shared collection。fence 僅保存 schemaVersion、blocked、complete 與雜湊鍵，不存原 UID 或學習內容；屬最小化的假名化安全標記，保留防止遲到工作復活已刪資料。尚未建立經 Auth 刪除確認後的保留期限與自動回收，後續需納入維運驗收，不宣稱所有 metadata 皆抹除。
- delete-my-data 由已驗證 A token 推導 owner，拒絕 body UID；驗證撤銷及 account provider，已綁定要求最近 5 分鐘認證，未綁定匿名沿用原有一次確認政策。Beta 關閉時仍能清除。客戶端保留原有確認及 Google reauth，清除完成後才刪 canonical user/Auth；失敗保留帳號可重試。啟用 STORAGE_REQUIRED 後通用 D1 canonical user 刪除亦須交易核對 complete fence，包括管理員；未啟用前保留舊行為。若 D1 憑證缺失但已要求 D1，fail closed；部署前 Firestore-only 且從未允許 Beta 持久化時可以回傳 not-configured。不可在啟用後清除 STORAGE_REQUIRED 或 D1 憑證來繞過清除。
- legacy Firestore→D1 CLI 與 admin migration 拒絕 reserved Beta 前綴來源或 snapshot；既有嚴格 final 對帳保留。禁止將未知 Firestore 文件當可信 Beta 資料匯入。新增 docs/adaptive-learning-engine-data-operations.md 說明版本、回滾及核驗流程。
- 測試包含 D1 SQLite 實際 adapter fixture 的分頁、重送、跨帳號、舊版讀寫、rollback backend、fence、權限；前端 VM 測試保留原有刪除流程與新增失敗情境。正式資料庫未執行刪除、匯入或回滾；測試資料均 synthetic。正式 Firestore Rules、D1 部署憑證、實際資料保留/備份清除仍待核驗；直接 Firebase Auth 刪除或其他管理服務的刪除事件尚無生命週期 hook，正式持久寫入前必須補完或取得等效受控清除證據，不能以 fixture 代替正式驗收。
- 本提交 CI 未確認；維持第 2B in_progress，不提前進入第 3 階段。正式 Beta release flag 仍 false。

## 第 2B 補強｜外部帳號生命週期與回滾（2026-11-28）
基準 `705a243bb5f773d963858ba9f22564daa54b37bd`。已核對 [完整回歸 46157574019](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46157574019)：3356 tests、3355 pass、0 fail、1 skipped。參考題稽核 46157574046、Pages 46157573388、Worker success；開始補強時 tactical 46157574009、candidate 46157574138 尚 in_progress，須再查最終狀態。
- 新增 adaptive-learning-engine-beta-lifecycle.cjs：server-only、有持久 D1 checkpoint 與 10 分鐘 lease，每次掃描一個集合至多 10 筆（測試可調 1–20），每 60 秒續接。使用 Firebase Admin A getUser；只有明確 auth/user-not-found 或已有合法 deletion fence 才清除。禁用帳號、暫時網路、權限、配額錯誤不推斷帳號已刪；錯誤保留 checkpoint，下次重試，不記錄個資。所有七個 private collections 都輪巡。並非即時 Firebase trigger；實際清理延遲取決於資料規模、服務持續運作及配額，部署前須量測。
- server.js 啟動 opt-in lifecycle；STORAGE_REQUIRED=1 與 LIFECYCLE_ENABLED=1 才排程，maintenance 停止；Beta release 仍鎖定、正式 flag 不改。production persistence factory 要求 lifecycle enabled；私有 repository 每次 read/append 重新驗證身份，既有 handle 不能代替重新認證。
- fence 在恢復舊資料時仍阻止讀寫，對帳會再次清除；purge 開始時清除完成標記重設，完成後重新標記。fence 暫保留為無原 UID 的最小假名化安全標記，不能宣稱無限期保留已獲法律核准；在備份最長保留期、最大 lease/replay horizon、Auth 不重用 UID/失效條件未確認前不自動回收。補充資料保留表與恢復演練操作。未實作自動刪除學習紀錄或無條件 job TTL，避免破壞未來冪等；第 19 階段需設計 terminal job/queue 安全 TTL，正式上線前第 25 階段驗收備份和保留。
- 新增 tests/adaptive-learning-engine-beta-lifecycle.test.cjs 六項 SQLite D1 fixture：外部 Auth 刪除、暫時故障、lease、restore replay、retained handle、開關與維護。命令 node --test tests/adaptive-learning-engine-beta-lifecycle.test.cjs tests/adaptive-learning-engine-beta-privacy.test.cjs tests/adaptive-learning-engine-beta-contract.test.cjs；完整 CI glob 自動執行。本次尚未取得新 CI 結果。
- 部署阻塞：Render 連線可列工作區但 service 查詢明確要求使用者確認 workspace，未自行選取；Firebase A 正式 Rules 及 D1 實際部署憑證/隔離沒有可授權驗證途徑。沒有修改正式環境、刪除真實資料或執行正式 restore。需有部署授權、有效 Rules 與只讀/隔離測試環境，驗證真實 Auth deletion、D1 權限、備份與回復，才可記錄第 2 階段 passed。第 3 階段未開始。禁止用本地 fixture 或正式 flag 未開啟替代上述驗收。

- 提交前重查 705a243：tactical browser 46157574009 已 success；candidate 46157574138 尚有 4 個 balance jobs 執行中，沒有已知失敗，仍待全部結束。

## 第 2B 部署查核與唯讀驗收工具（2026-11-28）
基準 `75eac3559aa7f6ba3a19e596abf8b26a4da28b6f`。完整回歸 [46157959330](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46157959330) 實際日誌：3362 tests、3361 pass、0 fail、1 skipped；新增六項生命週期測試均 ok。基準 check-runs 本次提交前查核：17/22 success；其餘 candidate-balance (5):in_progress、candidate-balance (6):in_progress、candidate-balance (10):in_progress、candidate-balance (7):in_progress、mobile-battle:in_progress。未完成檢查不得計通過。
- 已取得使用者確認的 Render 工作區，僅 list/get service 及 list deploys。唯一對應 repository 的服務 chjhsQAlegend（srv-dat3u3rncjis73d13mt0）設定 stamina-battle、billing suspended、autoDeploy=no，2026-11-19 最近兩次 build_failed；並非目前 main 的可用後端。工作區沒有對應此 repo 的 main 服務。未讀取環境變數秘密、未重新啟用或部署、未改帳務或資料。GitHub Actions secrets/environments/deployments metadata 查詢不可取得；不從中推論憑證是否存在。
- 新增 scripts/audit-adaptive-beta-deployment.cjs：必須顯式 --read-only；使用現有伺服器憑證向固定 Firebase Rules REST GET 端點取得 A 預設資料庫生效 release/ruleset，核對 project/resource 並只輸出規則內容 SHA-256 與 reserved collection 數；D1 先以無憑證固定 aggregate SELECT 驗證 401，再以服務憑證同一查詢核對 A/BD/C 筆數，不傳送 UID、讀取玩家內容或執行寫入。禁止重導向，限制 HTTP timeout。錯誤輸出僅受控狀態，不回傳私密錯誤/規則原文/密鑰。即使 readOnlyChecksPassed=true，stage2Approval 仍為 false；此工具不能替代 Rules 語意評估、Auth 外部刪除與實際隔離 restore。
- 新增 tests/adaptive-learning-engine-beta-deployment-audit.test.cjs 四項測試：固定唯讀請求及不洩漏、未授權閘道停止、異常 namespace、錯專案/URL/無憑證。使用 synthetic fixture，不是正式驗收；測試命令 node --test tests/adaptive-learning-engine-beta-deployment-audit.test.cjs（納入完整 CI）；本次新測試尚未執行完成。
- 目前明確阻塞：需指定實際承載 main 的後端或隔離 staging 執行環境，並有 A Rules 讀取權限及 D1 測試憑證。正式 Rules 語意、外部 Auth 刪除、D1 真實回復/備份保留仍未驗收。正式 Beta 關閉，未啟動第 3 階段。既有遊戲功能未修改，無正式玩家破壞性測試。

## 第 2B 程式驗收完成、指定部署服務查核（2026-11-28）
基準 `380e7412017a297fd2e342730cddacd53db98679`。完整回歸 [46158268594](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46158268594)：3366 tests、3365 pass、0 fail、1 skipped、0 cancelled；唯讀部署 audit 新增四項測試（TAP 48–51）全部 ok。基準 commit 22/22 check-runs completed/success；[手機/戰鬥瀏覽器 46158268606](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46158268606)、[新武器候選 46158268612](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46158268612)、[Pages 46158268521](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46158268521)、Worker check 均 success。無已知程式測試失敗。
- 使用者指定真實 Render 服務名稱 chjhsqafighting-2；重新查已確認的 Render 工作區（含 preview），共 19 個服務，該名稱沒有出現在回傳清單，repo 相符者仍為先前舊 stamina-battle 服務 chjhsQAlegend。不能將舊服務 suspended 狀態套到指定服務。對推定公開網址 https://chjhsqafighting-2.onrender.com/api/data-config 與 /api/adaptive-learning-engine-beta/status 的唯讀存取均不可取得；不能由此判定真實服務停機。瀏覽器工具無 originating browser context，Render connector 無 server shell/exec 能力。未讀秘密或正式玩家資料，未變更部署。
- 唯讀 audit 已通過 fixture CI，仍未在正確服務執行。解除阻塞：取得正確 Render 服務 dashboard URL / srv- ID 並確認連線帳號具有其讀取權限；或由已授權維運者在正確部署版本之 shell 執行 node scripts/audit-adaptive-beta-deployment.cjs --read-only，提供工具輸出的無密鑰 JSON 與部署 SHA。不要貼上環境變數或服務帳號憑證。之後另驗證有效 Rules 的重疊 allow 語意及隔離 Auth/D1 清除、備份回復與保留期限。唯讀輸出不是完整安全驗收。
- 本次僅更新進度/維運文件，不修改已通過的產品程式或測試。第 2B 程式驗收完成，正式環境仍 blocked；第 3 階段尚未開始，正式 release flag 維持 false。不可為取得綠燈而縮減必要驗收。

## 第 2B 指定服務 ID 再查核（2026-11-28）
- 使用者已提供 chjhsqafighting-2 的確切服務 ID srv-dbvai3rl550s7397ic9g、部署 ID dep-dc5ee48u01pc738fad3g 並授權唯讀。使用先前確認的 Render workspace 分別查 get_service、get_deploy、list_deploys，三項均回傳 404 not found。這是目前連線可見性/服務歸屬未確認的阻塞，不證明服務已刪除、停機或帳務異常；不需再次向使用者索取 ID。對推定公開網址 /api/data-config、/api/adaptive-learning-engine-beta/status 的讀取仍不可取得。未取得正確服務的部署 SHA、憑證或伺服器執行權限，未執行正式唯讀 CLI。未存取玩家資料，未更動 Render 設定、帳務、Rules、D1 或 Auth。
- 最新 main 已前進至 `30c891347e59739cee2923c23858ae368bfe9912`，相較 b1e198f 新增獨立 question visual engine 及其測試、規格、manifest；不覆寫其他開發成果。b1e198f 的 6/6 checks completed/success（回歸 46160203877、瀏覽器 46160203908、Pages 46160202883）；本次基準 7/21 checks success、14 pending，0 failure。回歸 [46160549733](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160549733)、瀏覽器 [46160549767](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160549767)、候選 [46160549723](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160549723)、Pages [46160549366](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160549366)。本次僅文件更新，無新增程式測試；最新提交 CI 待查。
- 下一步：在 ChatGPT 重新連接有指定服務權限的 Render 帳號/工作區，或由使用者在該服務的已授權 shell 執行現有唯讀診斷（若 shell 或新版程式不可用則不得自行啟用付費方案、部署或暴露憑證）。僅提供診斷無密鑰 JSON、實際部署 SHA。即使唯讀診斷通過，仍需驗證有效 Rules 語意、獨立測試帳號的生命週期、隔離 D1 回復及備份保留。第 2B blocked；第 3 尚未開始，正式 Beta release lock 保持不變。

## 第 2B Render 連線恢復與部署版本查核（2026-11-29，Asia/Taipei）
- 正確的 Chjhsqafighting-2 Render 連線現可讀取指定服務 srv-dbvai3rl550s7397ic9g。已核實 repository、main 分支、Free 方案、未暫停、自動部署 no。指定部署 dep-dc5ee48u01pc738fad3g 為最新 live，完成時間 2026-11-28T14:37:58.472985Z（台灣 22:37），實際部署 SHA 917be256e5e33b8554ecbb50af8506b3a7baf34e，非最新 main。基準 cf0ba58 相對 live 領先 7 commits、23 changed files，包含第 2A/B 程式及唯讀診斷 CLI。原服務存取 404 阻塞已解除；不再要求服務 ID 或重連帳號。
- 基準 `cf0ba581777d77cc66eba1874aade0c29bb66703` 的 6/6 checks 成功，完整回歸 [46160664029](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160664029) 實際 TAP：3370 tests、3369 pass、0 fail、1 skipped、0 cancelled；[瀏覽器 46160663971](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160663971)、[Pages 46160663408](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46160663408) success。上一程式提交 30c8913 的 21/21 checks 已全部成功。無已知失敗；未重跑或放寬測試。
- 現有部署不包含 scripts/audit-adaptive-beta-deployment.cjs；目前 Render 連線沒有遠端 shell/exec 能力。已嘗試讀取確認服務 URL 的 /api/data-config、/api/adaptive-learning-engine-beta/status，工具無法取得 HTTP 回應，不能據此宣稱服務故障或 Beta 實際 HTTP 驗收成功。基準程式 RELEASE_ADAPTIVE_LEARNING_ENGINE_BETA=false；沒有改動開關或正式環境設定。此次僅有唯讀部署授權，不觸發正式部署、變更方案或環境變數、不觸碰正式資料。
- 下一步：經使用者另行明確授權部署通過 CI 的指定 main 版本（保持 Beta 關閉），或提供具合法憑證的獨立測試環境。在可用的執行環境執行既有唯讀 CLI，另驗證實際 Firebase Rules 語意、D1 權限、隔離 Auth 帳號生命週期、備份還原及保留期限。即使部署更新，Free 方案 shell 能力仍須確認；不可假設部署即代表完成驗收。第 2B 仍 blocked，第 3 階段尚未開始。本次只更新文件，沒有新增程式測試，提交後查 CI。


## 第 2B 程式驗收結案及第 3A 實作（2026-11-29）
- 使用者明確取消本輪 Render 部署，正式環境必要驗收延至第 25 階段。原正式阻塞項不移除、不標記通過：實際部署 SHA 與唯讀 CLI、Firebase A 生效 Rules 語意、D1 權限、隔離真實 Auth 帳號生命週期、備份保留與實際還原、fence 保留/回收。第 26 階段發布鎖未變更。此前取得部署授權不再適用於本輪，未呼叫 Render deploy 或設定寫入。
- `7ad19d39f96be83470317f89c247ce5cf5f41a71` 的 22/22 checks completed/success；[完整回歸 46165506515](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46165506515) TAP 3378 tests、3377 pass、0 fail、1 skipped；[瀏覽器 46165506546](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46165506546)、[合作副本 46165506452](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46165506452)、[新武器候選 46165506451](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46165506451)、[Pages 46165505424](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46165505424)、Worker 全成功。原回歸提示詞失敗已修復；第 2B 程式驗收結案。最新 main 基準 `bc1ae543d8ad42733f37870b88967b1d2b8d8321` 同時有其他聊天室提交的既有題目圖像防護改動，與 7ad19d3 相比未變更 Beta 資料契約/隔離/驗收模組；其新 CI 尚待確認，不覆蓋或重寫其他成果。
- 新增 `adaptive-learning-engine-beta-fetch.cjs`：HTTPS only、無內嵌認證/非標準埠/數值 IP/本地網域、IPv4 非公開網段與混合 DNS 拒絕、逐次 DNS 解析固定實際 socket lookup、TLS hostname 驗證、無自動轉址、robots 每跳檢查、核准 host、拒絕含 query/編碼路徑、最多 3 次跳轉、4 MiB 文件預設上限、15 秒整體超時、MIME/PDF signature、無壓縮或截斷回應。robots 採安全保守子集，不宣稱完整 RFC 9309 支援；不支援的限制需人工核對。來源 bytes 不執行、不渲染、不寫入原題庫。
- 新增 `adaptive-learning-engine-beta-search.cjs`：真實 Brave Web API adapter（官方文件 https://api-dashboard.search.brave.com/api-reference/web/search/get）、固定供應商端點與 token header、zh-hant/TW、安全搜尋、只允許公開教材標籤欄位、限制搜尋結果數、保留原排序、排除不安全/帶 query URL、未驗證候選；每個 discovery lease 綁 owner hash、5 分鐘有效、限 256 組；配額目前是單程序限制（每日搜尋 100、fetch HTTP 300；單 owner 10/40，每分鐘 15/30、最多 3 併發且每 owner 1），429 cooldown，不做多金鑰/自動重試繞過。每個 robots/redirect request 計費，trace ID 串接、真實文件 SHA-256、時間/MIME、來源契約 v1。供應商 key 僅 server env，預設關閉，production 不可啟用，未註冊 HTTP route。來源 usePolicy/答案/真人皆 unknown/unverified，擷取 bytes 不等於解析完整；未寫入玩家資料或共用題庫。
- 新增 13 項測試 `tests/adaptive-learning-engine-beta-search.test.cjs`：node --test tests/adaptive-learning-engine-beta-search.test.cjs，測安全 URL/IPv4/DNS pin/TLS/憑證隔離、大小/壓縮/截斷/超時、robots、重導向、provider 結果/429/5xx、配額、owner 隔離、來源 metadata。fixture 明示非真實搜尋，CI 未驗證。`scripts/test-adaptive-beta-search-live.cjs --live` 為 opt-in 真實 provider 診斷，最多一個搜尋與兩個合法擷取嘗試，不輸出密鑰或原文；無核准網域或憑證則阻塞。新增 `.env.example` 欄位預設關閉，未改正式 env。無可證明的 Brave API key 與已授權來源配置，真實 provider 請求及實際擷取尚未執行；本聊天室外部查閱 API 文件不是遊戲服務實測。第 3A 提交待 CI，第 3B 未通過，不提前進入第 4 階段。第 25 階段正式安全驗收保留。

## 第 3A 測試查核及第 3B 獨立真實網路診斷（2026-11-29）
- 基準 `798b63ae9bd95a5fe21b6b42db3ef714545aa923`，完整回歸 [46166357915](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46166357915) 實際 TAP：3391 tests、3390 pass、0 fail、1 skipped、0 cancelled；新增搜尋/擷取測試 TAP 65–77 全部 ok。candidate-regression 成功。基準 check-runs 查核 13/21 success；其餘 candidate-balance (6):in_progress、candidate-balance (7):in_progress、candidate-balance (1):in_progress、candidate-balance (5):in_progress、candidate-balance (10):in_progress、candidate-balance (4):in_progress、candidate-browser (tactical):in_progress、mobile-battle:in_progress。未完成的 CI 不算通過，3A 完整驗收仍待確認；本次僅補獨立實測工具，不進第 4 階段。
- 本地 Node 22.16.0；僅查 BRAVE_SEARCH_API_KEY 是否存在（false），DNS 對 api.search.brave.com、stv.naer.edu.tw、raw.githubusercontent.com 均不可解析；沒有執行成功的本地真實請求。未讀取任何正式部署秘密。
- 核對 Brave 官方 https://api-dashboard.search.brave.com/api-reference/web/search/get 與 https://api-dashboard.search.brave.com/documentation/guides/authentication，真實 GET Web API 需 X-Subscription-Token，既有 adapter 使用該接口。不能用聊天的網路搜尋結果冒充 Provider API 回應。
- 新增 `scripts/test-adaptive-beta-fetch-live.cjs --live`：不依賴搜尋憑證，使用既有 FetchProvider 真實下載兩個固定公開來源（技術控制 RFC 9309，https://www.rfc-editor.org/rfc/rfc9309.txt；課綱 PDF，https://stv.naer.edu.tw/data/course_outline/pta_18538_240851_60502.pdf）。兩者只作傳輸診斷、記錄 URL、時間、bytes、MIME、SHA-256，重新核對雜湊；不保存或輸出原文、不匯入題庫、不核准真人來源。RFC robots https://www.rfc-editor.org/robots.txt 可公開查閱，權利 https://trustee.ietf.org/license-info；愛學網授權 https://stv.naer.edu.tw/about/copyright.jsp 有使用限制，公開課綱僅作閱覽/傳輸測試，不宣稱取得重製或商用授權；每次皆由原有 robots/DNS 政策檢查，任何拒絕即停止，不繞過。技術控制成功不等於教育文件或搜尋成功。
- 新增 `.github/workflows/adaptive-beta-live-network.yml`，僅變更 workflow 或固定擷取腳本時觸發 main 的一次獨立實測，亦可手動 dispatch；不是 Render 部署。只讀 checkout、不保存 git credentials、不寫入玩家/題庫、不讀正式環境變數。public-document job 真實 HTTPS；brave-provider job 僅使用已存在的 GitHub Actions secret BRAVE_SEARCH_API_KEY（不新增/修改 secret、無則現有 CLI 明確 exit 2），最多 1 次搜尋及 2 次候選擷取，核准教育網域限 stv.naer.edu.tw,www.naer.edu.tw。無憑證/robots 不許/空結果/外站錯誤會明確標記未驗證，不以 workflow 綠燈或固定文件下載替代真實搜尋。真實測試未完成前 3B 不通過，不開始第 4 階段。正式 Beta 維持關閉，正式部署驗收保留第 25 階段。

## 第 3B 實際網路結果與跨功能回歸查核（2026-11-29）
- 3A 基準 798b63ae9bd95a5fe21b6b42db3ef714545aa923 最終 21/21 checks completed/success，13 項搜尋安全測試與完整回歸 3390 pass、0 fail、1 skipped。第 3A 通過。第 3 階段整體仍未通過。
- [真實網路診斷 46166636064](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46166636064)：public-document job 141045514412 實際 HTTPS 成功擷取 https://www.rfc-editor.org/rfc/rfc9309.txt，25265 bytes，SHA-256 f633915daaa15b943cae56545d333bcf3ba4d156599e4555499686d6699fb207，transportVerified=true。此為真實公開技術文件，非搜尋結果或教育題庫。原國教院自然科學 PDF 實際回報 too-large；curriculumFetchVerified=false，job exit 2。brave-provider job 141045514537 回報 search-provider-unconfigured、searchVerified=false、fetchVerified=false、exit 2；未成功呼叫 Brave。未取得憑證，不猜測、不偽造，也不降低安全限制。
- 保留原 PDF 與 4 MiB 上限，追加國教院公開綜合型高中數學領域 PDF（https://stv.naer.edu.tw/data/course_outline/pta_18541_2882726_61833.pdf）及課綱索引 HTML（https://stv.naer.edu.tw/teaching/course_outline.jsp）作有限獨立測試。來源在公開官方網站查得；實際檔案大小、robots、HTTP 結果仍由既有 FetchProvider 判定，不假定可下載。索引 HTML 另報 curriculumIndexFetchVerified，不算 PDF 擷取成功。所有 raw bytes 僅於記憶體作雜湊，未匯入題庫或傳給模型；權利與適用年級另待驗證，不將綜高文件當普高教材。既有固定 RFC 成功不等於真實搜尋成功，原 oversized 診斷保留。
- 最新 main 其他功能提交 2e578cd2d71c49d768b68cde5ff8459e6f51d8aa [回歸 46166700764](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46166700764) 3393 tests、3372 pass、20 fail、1 skipped；候選回歸 46166700784 同樣失敗。18 個 deferred-extension-practice 測試因 VM 缺 questionOriginText helper（含衍生錯誤），knowledge-points 缺 historyText，question-visual-transport 的 import/換行 escape 錯誤。接續 main 已含另一聊天室提交 `507227bd9c8040bfc1a18bdae6c7366008838c3e`，核對其修正：載入實際 questionOriginText、historyText、正確 import 移除與換行，並新增圖像 round-trip 測試。保留該提交，不重複修改或放寬既有測試；實際新 CI 待確認。
- 本次只改獨立擷取診斷與兩份文件；原 live workflow 因腳本變更自動重新執行。缺憑證仍需使用者於 Actions Secrets 安全配置 BRAVE_SEARCH_API_KEY（或隔離環境執行），不得向聊天提供密鑰。不觸發 Render 部署，不改正式環境/玩家資料，release lock 保持 false。第 3B 仍 blocked，待新 CI、至少一份教育 PDF 實際擷取成功與真實 Brave 搜尋及候選來源擷取證據。不得先進第 4 階段。

## 第 3B 教育文件實際擷取通過、搜尋憑證阻塞（2026-11-29）
- 基準 `c8124298c703383504cc3947b3987472598ff59c` 全部 8 checks 結束：7 success、1 failure（僅 brave-provider）。[完整回歸 46219712296](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46219712296) job 141211477114，`node --test --test-reporter=tap --test-timeout=60000 tests/*.test.cjs`，3395 tests、3394 pass、0 fail、1 skipped、0 cancelled；[瀏覽器 46219712297](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46219712297)、[Pages 46219711938](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46219711938)、Worker 均 success。前一修復提交 507227bd9c8040bfc1a18bdae6c7366008838c3e 最終 21/21 checks success，包含武器候選完整驗收。先前 20 項失敗已解除，沒有已知程式回歸失敗，不重寫已修復功能。
- [真實網路診斷 46219712331](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46219712331) public-document job 141211477328 completed/success，2026-11-29T03:18:12Z 日誌 transportVerified=true、curriculumFetchVerified=true、curriculumIndexFetchVerified=true。實際原始 bytes 重新雜湊相符：
  - https://www.rfc-editor.org/rfc/rfc9309.txt — text/plain，25265 bytes，retrievedAt=1795922286269，SHA-256 `f633915daaa15b943cae56545d333bcf3ba4d156599e4555499686d6699fb207`。
  - https://stv.naer.edu.tw/data/course_outline/pta_18541_2882726_61833.pdf — application/pdf，817386 bytes，retrievedAt=1795922290338，SHA-256 `650d47df3edb1e23c35feb8143f2337bcd276f5a768d022680e8fcfa3c89b01e`。
  - https://stv.naer.edu.tw/teaching/course_outline.jsp — text/html，67228 bytes，retrievedAt=1795922292916，SHA-256 `9064fcbf03d1bba14cf0111a4e779b5701121b7fe0a3e463c664760cc093f7ec`。
  - 原自然科學 PDF https://stv.naer.edu.tw/data/course_outline/pta_18538_240851_60502.pdf 仍 too-large，4 MiB 安全限制未改。以上固定來源只證明傳輸及內容追蹤；humanProvenanceStatus=unverified、usePolicy=unknown、extractionQuality=partial，未驗證教材版本、解析全文、答案或使用權；不匯入原題庫。
- 同一真實診斷 brave-provider job 141211477186 completed/failure，exit 2，search-provider-unconfigured、searchVerified=false、fetchVerified=false、stage3Approval=false。表示 runner 未取得符合 adapter 要求的憑證，不能推斷帳戶是否存在、不能宣稱已送出 Brave 搜尋或成功擷取搜尋結果。無權限或可用 key 時不重複猜測、不繞過認證、不修改正式環境。
- 本次僅記錄上述新證據並更新進度/維運文件，未新增程式或測試；提交後仍須核對該文件提交的 CI。第 3A passed，第 3B blocked；下一步唯一必要外部輸入為合法可用的 Brave Search API key（在 GitHub Actions Secrets 安全配置 BRAVE_SEARCH_API_KEY，勿貼聊天或原始碼），然後以既有 workflow 的 Run workflow 重做真實搜尋及搜尋候選文件擷取。若尚未設定 key，反覆提交文件或重跑無法解除阻塞。第 4 階段不得開始，直至必要驗收全數通過。未觸發 Render 部署、未改正式環境或玩家資料，release lock 仍 false；正式部署驗收仍列第 25 階段。


## 第 3B｜V1.2 效率及搜尋策略修訂（2026-11-29）
- 基準 `6273221e1f1b2cbae0ee80780ba3feb62f69fa9b`；提交前核對 21/21 checks completed/success（以此次讀到的 6273221 為準），回歸 https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46224995686 。
- 使用者要求改 Gemini 自找同觀念範例，取消 Brave 必要依賴與整卷下載。核對官方 Gemini Developer API terms（https://ai.google.dev/gemini-api/terms）及 Cloud terms（https://cloud.google.com/terms/service-terms）：標準 Grounding 不允許分析/共用資料庫等需求；Developer API 另有限制未成年應用。未取得專案適用的書面許可，不呼叫該服務作此用途，不提供假真實結果。原 Brave 工作流程/安全測試保留作可選歷史診斷；其缺 key 不再是必要阻塞，真實合規搜尋仍未驗收。
- 本次新增 adaptive-learning-engine-beta-supply-policy.cjs 及 tests/adaptive-learning-engine-beta-supply-policy.test.cjs：純策略，保守拒絕 Google Grounding 及未知/無權利來源；依 ready/inFlight、答題速度、準備耗時、全域槽位、剩餘預算規劃首題/補題並行數；不接現行遊戲路由、資料庫、模型或 worker。不是已完成共用快取、真正並行出題、盲解或第19/20階段。測試命令 node --test tests/adaptive-learning-engine-beta-supply-policy.test.cjs；完整 CI glob 納入，提交前尚未取得新 CI。
- 不部署 Render、不改正式環境、憑證、玩家資料或發布鎖。第 3B blocked；下一步取得明確適用合約或另選符合用途與年齡要求的 provider，執行真實搜尋及單題來源核對。不得跳到第 4 階段；第 25/26 階段安全與發布門檻不變。

- 提交 `0efddcb593665985cbb818c3d62d72010d293bd3` 已實際更新 main，兩個新檔以 git hash-object 核對與 GitHub blob 完全相同；本地 Node v22.16.0 執行 node --test tests/adaptive-learning-engine-beta-supply-policy.test.cjs，6 tests / 6 pass / 0 fail / 0 skipped。非全庫測試、非真實網路驗收。提交 CI 已觸發：[完整回歸 46226112069](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46226112069)、[瀏覽器 46226112045](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46226112045)、[候選 46226112121](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46226112121)、[Pages 46226111573](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46226111573)。查核時 3/21 checks success、18 in_progress，尚未確認全綠；不得因本地六項通過而進入下一階段。此後續提交只更新進度證據，仍須查其 CI。


## 第 3B｜無金鑰開放教材 discovery 與供應商比較（2026-11-29）
- 基準 `9cc2e5cba98b99a80bafa795fe94e9ad7920be05`：6/6 checks completed/success；前程式提交 0efddcb 最終 21/21 全綠，含完整回歸 https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46226112069 。保留所有舊測試。
- 依官方 Wikimedia API 使用及授權政策、Tavily 保留與第三方權利說明、OpenAI under-18 指南比較，詳見 V1.2 規格補充。選擇 Wikimedia Action API 先做無 key、低成本小規模真實搜尋診斷；Tavily 為有 key 的候選，未註冊、未花費、未獲本案適用合約。OpenAI 為待安全驗證的獨立生成候選；不接未核准模型、不送玩家資料。
- 新增 adaptive-learning-engine-beta-wikimedia.cjs、tests/adaptive-learning-engine-beta-wikimedia.test.cjs、scripts/test-adaptive-beta-wikimedia-live.cjs、.github/workflows/adaptive-beta-open-education-live.yml。重用安全 DNS pin/HTTPS/無轉址/限大小傳輸；補 User-Agent 聯絡連結；固定搜尋詞及固定 API，真實搜尋後才允許檢查命中頁章節及鎖 revision 的個別段落，不下載全考卷，不輸出原文，只有雜湊/metadata/關鍵字訊號。最多 8 次、序列請求、限流/錯誤停止；不核准真人/權利/範圍，不寫共用快取或資料庫。無公開路由。新增五個 fixture 測試：固定 query、頁/段落/revision 綁定、限流/配額；命令 node --test tests/adaptive-learning-engine-beta-wikimedia.test.cjs；新 CI 與真實診斷待執行，fixture 不作真實證據。
- 第 3B blocked：需核對真實搜尋命中的完整單題（不用整卷）、來源許可及真人歸屬、台灣課綱適用性、模型的適齡安全與實際延遲/成本。不得以診斷訊號冒充參考題或自動人工核准，不部署 Render，不改憑證、資料或 release lock，不進第4階段。


## 第 3B｜開放教材真實搜尋結果（2026-11-29）
- 程式提交 `54dc01a2c9cbf15470074f40c9585e349f4abfb3`；[真實網路診斷 46228047851](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46228047851) job 141237420310 completed/success，2026-11-29 05:11:46 UTC（台灣 13:11:46）。實際 searchVerified=true、sectionRetrieved=true、exampleCandidateSignal=true；rightsVerified=false、sourceHumanVerified=false、scopeVerified=false、stage3Approval=false。沒有 secret 或 API 付費請求；不是正式服務延遲測試。
- 中文查詢「向量 數量積」367ms，5 個候選；第一名 pageId 30944「高中数学/向量与复数/向量的点积与夹角」，revision 139541、section 7「数量积与投影」、13,560 bytes、SHA-256 40cb6deb4f6881026c9e029a257316dc6bf6e0ad27958d43dfdc9ce61041a816，https://zh.wikibooks.org/?oldid=139541 。只取單段落，未下載整卷、未保存原文。英文查詢 1,142ms（含限速等待），5 候選；pageId 98315 MATLAB Programming/Arrays/Basic vector operations，revision 2760058 section 4，501 bytes，SHA-256 e6b97c4cf88541bc4e8f4451bf115789c1ca7fb929ed1a7d9d7317093908a341；有概念訊號但無例題訊號，不視為合格候選。總 7 次 API 請求、上限 8，約 6.8 秒整段 probe；僅單次量測。搜尋結果包括微積分、程式設計等不適用內容，必須按概念/課綱邊界再篩選。
- 獨立以聊天網路工具核對中文現行頁面（https://zh.wikibooks.org/wiki/高中数学/向量与复数/向量的点积与夹角）：可見相關例題 16，二維座標、內積為零的垂直條件、求一個實參數；只記抽象考點，不抄原題。該工具不能讀取指定 oldid 或 history，故未宣稱現行頁與 139541 逐字一致或原始真人/權利已核准。頁面另有高維、外部來源等內容；不能直接當台灣學習白名單或完整可靠題庫。Wikimedia Terms 第7節要求核對 footer/history/discussion、原著歸屬、適用授權、改作標示及相同方式分享；來源個別例外/第三方內容仍需核查。不得將這些候選匯入 question-references 或給生成器。
- 另以公開網站查閱台灣教育來源：教育雲 https://market.cloud.edu.tw/resources/web/1809514 、https://market.cloud.edu.tw/resources/web/1809511 （反應速率，權利欄為著作權所有僅供教育使用，不推定允許全服重用）；https://market.cloud.edu.tw/resources/video/1852945 （平面向量內積，CC BY-NC-ND）；https://market.cloud.edu.tw/resources/web/1808115 （平面向量，CC BY-SA，但仍需核對單題與範圍）。皆為後續 discovery 候選，不下載附件、不擅自核准。Tavily 的 cache 許可不替代出版方權利。OpenStax 官網現行 help 顯示 CC BY-NC-SA，與部分舊版前言不同，必須按具體版本核對，不當作全面可商用來源。
- [完整回歸 46228047825](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46228047825) job 141237420110 已通過：node --test --test-reporter=tap --test-timeout=60000 tests/*.test.cjs；3411 tests、3410 pass、0 fail、1 skipped、0 cancelled。新增五項 TAP 84–88 全部 ok。候選回歸已 success；本次程式提交最後查核 16/22 checks success、0 failure、6 尚未結束；[候選 46228047835](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46228047835)、[瀏覽器 46228047903](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46228047903)。本次證據文件提交不改程式，仍需核對新 CI。
- 第 3B 仍 blocked，但不再是缺搜尋金鑰：開放教材真實搜尋與局部擷取已通過。尚需同 revision 單題權利與作者證據、台灣課綱審核，並驗證適齡生成/盲解服務及成本。下一步優先在此架構擴充高二數/物/化公開概念案例、權利及來源證據 gate，不重跑已驗證成功的同一測試來冒充進展；需要人工核准的原題仍維持原規定。不得進第4階段或開啟正式 Beta，未部署 Render、未改環境、未匯入資料。


## 第3B｜三科個別範例搜尋與來源證據 gate（2026-11-29）
- 基準 0be8fc114932ca4b741f7925b8c7d7ea61d8c75c 6/6 checks success，前一程式提交 54dc01a 22/22 success（包含原真實搜尋）。不重寫已完成流程。讀取 AGENTS.md 與 docs/human-reference-provenance.md；不匯入、修改或核准真人題庫。
- 新增 adaptive-learning-engine-beta-example-evidence.cjs、tests/adaptive-learning-engine-beta-example-evidence.test.cjs、scripts/test-adaptive-beta-individual-example-live.cjs、.github/workflows/adaptive-beta-individual-examples-live.yml；擴充原 Wikimedia adapter 三個固定 query、個別題目 hash/定位及同 revision 站點權利 metadata。保守單行/標記解析、初步 scope 篩選，可能漏掉複雜數學、多行、圖表題；不宣稱正式範圍或授權通過。可信人工證據 gate 純函式驗證 metadata 綁定與必要欄位，無真實人工簽核或持久權限路由，絕不能信任玩家 payload。新測試四項；舊測試及安全傳輸不減。新真實 CI 每個 concept 最多8個請求，max-parallel 1，失敗不取消其他科目，不以綠燈替代人工證據。程式提交 CI 待查。
- 官方來源核對：Wikimedia API revisions https://www.mediawiki.org/wiki/API:Revisions；CC BY-SA 及署名要求沿用 V1.2。OpenAI under-18 指引及 data controls（見規格）核對，現階段無本專案隔離帳戶授權及可用 key 證據，未呼叫付費 AI API，未證明適齡服務可上線。OpenStax 明示 AI ingestion restriction，不將內容送模型。未部署 Render、未變更 release flag、不開始第4階段。


## 第3B｜單題篩選實測與修正（2026-11-29）
- 初次程式提交 47fad92：Unicode regex 未轉義 literal 雙左大括號，導致新舊搜尋測試載入失敗，回歸 run 46230318040 有2項失敗；已於 ef7484f 修正，不刪測試。修正後 [回歸 46230370336](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230370336) 3415 tests、3414 pass、0 fail、1 skipped，新增4項全通過。原真實搜尋的 54dc01a 22/22 仍為既有證據。
- [單題實測 46230370302](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230370302) 4個案例皆真實搜尋及章節擷取成功；未通過完整單題診斷。數學 275ms，revision 139541「数量积的坐标计算公式」段落 hash 3fd988e8fb13f21694c727bbdf56afe0126ba3d1f15b699a5a840ca2e72b2995，兩個候選 line:81 (9072f4173a64a9019d6ac827f005478c93764b8d65155c044fefb974f92addef)、line:96 (b3bb746ebc7eae3947118d60e08f20c185302096d7fcd61eaac223135a05dbda)。revision timestamp 2021-01-12T23:30:24Z；siteLicenseURL=null，不能宣稱授權確認。物理 190ms，化學英文251ms、中文322ms，三者只找到相關章節，未找到符合保守篩選的單題。所有 stage3Approval=false。中文化學搜尋命中目錄等；物理優先頁消耗3次段落額度導致未檢查第二個候選。改為非數學每頁最多2段、排除目錄/印刷全書、辨識 CC BY-SA 4.0 localized deed URL、只記公開站點宣告，不放寬單題門檻。不新增假題或人工簽核。修正後 CI 尚待執行。
- 新增 adaptive-learning-engine-beta-ai-probe.cjs、tests/adaptive-learning-engine-beta-ai-probe.test.cjs、scripts/test-adaptive-beta-ai-live.cjs 及手動 workflow .github/workflows/adaptive-beta-ai-live.yml。僅隔離 synthetic 平面向量數值生成、一個獨立盲解與一個獨立品質審核並行，最多3請求、每次最多800 completion tokens、固定 OpenAI endpoint、store:false、timeout/拒絕轉址/不輸出內容或密鑰、統計 token/耗時。此為診斷，不是真實學習者安全、全科題目品質或正式端點驗收；不自動呼叫付費 API。需已獲授權的隔離帳戶、顯式 ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED=1 與 ADAPTIVE_BETA_OPENAI_API_KEY；本地僅查環境變數存在性，未配置，未讀取值、未請求供應商。三個 fixture 測試待 CI，禁止將 fixture 當真正模型結果。OpenAI under-18/data controls 仍需實際帳戶與安全措施核對，ageSafetyAcceptance 永遠 false。保持 Beta 關閉、不部署Render。


## 第3B｜數學單題及站點權利 metadata 通過、剩餘科目（2026-11-29）
- 39f5060 [完整回歸 46230658180](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230658180) 3418 tests、3417 pass、0 fail、1 skipped，AI 診斷三項 fixture 通過，非真實模型呼叫。
- [單題實測 46230658189](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230658189) 數學 job 141245478202 success，搜尋237ms、整段5658ms、6次 API 請求，兩個原候選 hash 相同。站點授權實際回傳 https://creativecommons.org/licenses/by-sa/4.0/deed.zh，已正規化為 CC BY-SA 4.0 URL；siteLicenseSignal=true，但單題權利、真人與課綱仍未核准。物理 job 141245478515 375ms、5次請求、4565ms，未找到單題；英文化學 job 141245478481 206ms、6次請求、5617ms，無單題；中文化學 job 141245478484 已完成，250ms、4次請求、3453ms，無單題。查核物理漏掉簡體「习题」因 regexp 只接受繁體題字，修正兩模組並新增回歸測試，維持 scope/權利門檻。原合法單題 gate 不放寬。
- Pages run 46230657759 build failure：進度 Markdown 直接寫出雙左大括號被 Jekyll Liquid 當成未閉合變數；改為文字/HTML entity，不更改 Pages 設定。此提交後重新執行 CI；新結果未確認。保持 3B blocked，不部署 Render、不啟用 Beta。AI key/適齡設定仍未獲驗證；沒有執行付費診斷。


## 第3B｜物理單題診斷通過與最新 CI 查核（2026-11-29）
- 程式提交 59771b509c8ab1aca97523deadda73fbe38a1776，簡體「习题」辨識修正已實測。真實單題 workflow [46230840502](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230840502) 數學 job 141246045279 success，物理 job 141246045577 success：搜尋125ms，整段4459ms、5次請求，revision 187252（2026-09-11T14:15:10Z）、section 8「习题」、line:2、questionHash 1b5e361a9d352a36df754124e4ad1c73a24bbebb3a3948b58d12aaa31f58947e、sectionHash c63e9ee72f0e875b7b2cd79e0fc200cea6488c7d5377cf475bc4e0d8ae147086，https://zh.wikibooks.org/?oldid=187252 。站點 CC BY-SA 4.0 訊號 true，單題權利/真人/台灣課綱仍未核准。沒有整卷下載、沒有原文入庫。化學案例最新查核：[["individual-example (kinetics-en)","completed","failure"],["individual-example (kinetics-zh)","in_progress",null]]；已完成日誌摘要：[{"name":"individual-example (kinetics-en)","lines":["  \"searchVerified\": true,","  \"sectionRetrieved\": true,","  \"individualCandidate\": false,","  \"siteLicenseSignal\": false,","  \"searchMs\": 273,","  \"blocker\": \"no-individual-candidate\",","    \"calls\": 6,","  \"totalMs\": 5697","##[error]Process completed with exit code 2."]}]。沒有合格單題不得以章節或生成題代替。
- [完整回歸 46230840595](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230840595) job 141246045506 已通過：3419 tests、3418 pass、0 fail、1 skipped；新增簡體回歸測試 TAP59 ok。 [Pages 46230840427](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46230840427) build 已 success，修復先前 Liquid 文件語法錯誤。程式提交最後查核 14/26 success、2 failure、10 pending；本文件證據提交另觸發 CI，不能宣稱全部通過。第3B blocked，待化學個別合法來源、人類證據及適齡 AI 實際授權測試；不部署 Render、不啟用 Beta、不進第4階段。


## 第3B｜化學開放教材目錄及個別例題檢索（2026-11-29）
- 基準 87c85c741f4770b668d6c9ce3a17ec498750091b 已查 5/6 checks success、mobile-battle in_progress；前程式 59771b5 已確認 math/physics 真實例題、完整回歸、Pages build 等成功，chemistry 英文/中文均 no-individual-candidate（非程式載入錯誤），其餘待最終查核。既有 Wikimedia 檔案與工作流程不修改，不重跑數學物理真實診斷。
- 以網路查閱原始教材章節與授權（詳規格），確認 BCcampus 例17.1、17.3 的原題和解答可見，頁級 Jessie A. Key 2014 CC BY 4.0；全書 NC-SA 不自動延伸到各頁，須核對例題本身的第三方權利。Chem1 例1 可見，例4 原解說有比較控制變因不一致疑點，不列合格。國教院愛學網 CJe-Va-1 觀念對照只作範圍線索，未核准台灣出版社/冊別。這些是人工可核查候選，不是人工核准、不是遊戲 API 實測。
- 新增 adaptive-learning-engine-beta-chemistry-oer.cjs、tests/adaptive-learning-engine-beta-chemistry-oer.test.cjs、scripts/test-adaptive-beta-chemistry-oer-live.cjs、.github/workflows/adaptive-beta-chemistry-oer-live.yml。固定來源目錄搜尋章節連結，逐題解析題幹、同頁資料表及解答區塊，保留題號/hash/頁權利宣告不保存原文。上限 8 HTTP/source、1MiB/document，安全傳輸及 robots 沿用；範圍保守拒絕外部圖、積分等。不視站點 license 為原題權利核准；HTML 來源 gate 綁定原頁/題目/解答 hash 及真人證據，無人工審核記錄。新增六個測試，待 CI；真實來源工作流程只針對化學、不依賴 key、不下載整卷、不部署 Render。
- 適齡 AI 隔離診斷維持 manual workflow，僅 synthetic 題、最多3次模型呼叫。沒有可核實帳戶授權或 key 的證據，未讀秘密、未觸發付費測試；需驗證實際帳戶 under-18 安全條件及預算。第3B blocked，保留發版鎖及全部必要審核。


## 第3B｜化學真實診斷結果、AI 零費用前置檢查（2026-11-29）
- 基準 87c85c7 最後查核 6/6 success；59771b5 最終24/26 success，僅 Wikimedia 兩個化學個別例題診斷失敗，其他程式、瀏覽器、武器、Pages、數學物理全部成功。無需重跑數學及物理真實搜尋。
- 化學程式提交 5c82e1f197eeb0aba396a95ff58355717aa90335；[獨立真實診斷 46231377863](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46231377863)。BCcampus job 141247727611 failure：1次 HTTP、301ms、robots-denied，未讀取目錄/例題，未放寬安全策略或改走代理。BCcampus 兩題仍是已透過普通公開網頁核查的候選，不能算遊戲 provider 擷取成功。Chem1 job 141247727757 success：4次 HTTP、469ms、catalogVerified=true，真實從原站目錄取得章節 https://www.chem1.com/acad/webtext/dynamics/dynamics-1.html，32356 bytes；indexHash f19af9f013c45e829c791eba91647578baa528e8f66a3ad1dbadcf8b2de73b7e、documentHash 2235c1a54bbfc2c83c8bc23cf3aa9273b3954a1ac84aaa09204630ab554e200a；example:1、questionHash 7c895f270d85ea7f1dbd79e813652bdaae3b711eda144a47ec2a0e2c9da80e97、answerBlockHash 6a6e29c6f3960a3c3c4b92ec3c90131b52f675728cb14a4e117f8a552b3afc58、頁作者 Stephen Lower、CC-BY-SA-3.0 訊號 true。例4 不得核准（原解說控制變因比較疑點）；初速率法/級數實際個別例題仍缺，不能將一般教材表格改成真人命題。所有 rightsVerified/sourceHumanVerified/scopeVerified/stage3Approval 仍 false，未寫入原題庫。
- [完整回歸 46231377890](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46231377890) job 141247727660 success：3425 tests、3424 pass、0 fail、1 skipped；新增6項 TAP32–37 全通過。程式提交當前 19/23 success、1 failure、3 pending；失敗為 BCcampus robots 政策拒絕，不是程式回歸，不將其改成假通過。
- 其他來源抽查：Wikibooks A-level Chemistry/AQA/Module 4/Kinetics 的表格屬教學說明，並非獨立原始問題，且文字數值有不一致；不改寫入庫。Peverati 新版 Physical Chemistry 1 (https://peverati.github.io/pchem1/new/index.html) 明示 AI 協作撰寫部分例題且 NC-SA，不能當已核實人類原題；現行 GitHub LICENSE 也為 NC-SA。繼續尋找獨立且明確許可的來源或取得 BCcampus 正規 API/授權，不繞過 robots，不要求完整考卷。
- 新增 .github/workflows/adaptive-beta-ai-readiness.yml，使用隔離專用 secret ADAPTIVE_BETA_OPENAI_API_KEY 僅判斷是否存在符合基本格式的值，不輸出密鑰、長度、雜湊，不傳輸到外部、不花費、不設定批准。即使配置存在也不等於有效、具合法使用權或符合未成年安全條件；實際最多3次呼叫的手動診斷仍需明確批准及預算。此 workflow 結果待查。第3B blocked，不部署 Render、不開啟 Beta。


## 第3B｜隔離 AI 預檢確切阻塞（2026-11-29）
- [AI readiness 46231686435](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46231686435) job 141248661826 completed/failure，實際輸出 keyConfigured=false、realRequest=false、paidCalls=0、accountApprovalVerified=false、ageSafetyAcceptance=false、stage3Approval=false、blocker=ai-provider-unconfigured。只表示 dedicated Actions secret 未提供符合基本格式的值，不推定任何既有正式帳戶/密鑰存在與否；無請求、無費用、未讀取或輸出 secret 值。不得使用正式環境金鑰替代。需要獲授權管理員於 repository Actions Secrets 安全設定 ADAPTIVE_BETA_OPENAI_API_KEY，確認適用帳戶、預算與安全要求，再手動運行 Adaptive Beta isolated synthetic AI diagnostic；不得在聊天貼 key。
- 化學實作提交 5c82e1f 最後查核：{"total":23,"success":20,"failed":["chemistry-example (bccampus)"],"pending":["candidate-balance (5)","candidate-balance (6)"]}；預檢文件提交 1524ef5 查核：{"total":7,"success":3,"failed":["no-spend-preflight"],"pending":["deploy","Workers Builds: qingyun-d1-gateway","mobile-battle"]}。回歸 3424 pass 已確認，外部 robots 拒絕與缺少憑證不得改成綠燈。下一輪優先找獨立合法初速率/級數來源，針對 BCcampus 正規授權/明確許可的 API 查證（不繞過 robots），整理三科既有候選原始證據供真人審核。若無可用權利與真人核准，僅保留未核准候選。第3B仍 blocked，不進第4階段。未部署Render、未啟用Beta、未改正式資料。此文件提交再觸發一般 CI，尚未核對最終結果。


## 第3B-E｜無額外 API 的自動化工程驗收（2026-11-29）
- 基準 514e1e44f268d47484c53e2bc86e776c4c0b54e2；查核 5/6 success，mobile-battle 尚在執行；化學程式提交 5c82e1f 最終22/23 success，唯一 failure 為 BCcampus robots-denied。原真實三科搜尋成功證據保留，初速率例題與真人/權利核准仍未完成。
- 依使用者要求自行驗收，修訂 V1.2 為工程與外部服務兩條 gate。新增5項隔離測試：2,304對二維向量正/錯答案（4,608次判定）及邊界；429/壞 JSON/超 token 拒絕；盲解與品質審核實際並行且不帶答案；錯答案/品質拒絕/多餘欄位拒絕；超大與截斷回應拒絕。修正既有隔離 probe 要求兩種審核 JSON 嚴格單鍵，不改正式路由。測試使用 fixture，不是假稱模型請求；所有 stage3Approval/ageSafetyAcceptance 仍 false。新 CI 待查。
- 第3B-E 必要程式 CI 全綠後可進入第4階段隔離開發；第3B-X 的初速率/反應級數與權利/人評仍移交第9–12及24，合規實際 AI 移交第24–25。無額外 API 依賴或費用，不以 AI 代替真人簽核，不重新跑已成功搜尋，不更改正式環境、Beta 開關或 Render。第26發布條件不減。


## 第3B-E｜Gemini-only 與最後集中實戰驗收（2026-11-29）
- 基準 01166a761e40d4b9759d692b69b12e4542bfeef9；[完整回歸 46232123331](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46232123331) job 141250026036 success，3430 tests、3429 pass、0 fail、1 skipped，前輪5項新增測試全部通過；基準 checks 21/21 success，failed=[]，pending=[]。不再重跑已成功的真人範例搜尋。
- 依使用者要求，開發只做必要程式正確性及 CI；真正 Gemini 搜尋/生成、三科答題品質、連續答題、速度與成本驗收集中第24–25階段。既有外部阻塞如實保留，不當作每階段工程門檻；第26發布門檻及每題 runtime 獨立審核不減。
- 新增 adaptive-learning-engine-beta-gemini-contract.cjs 與 tests/adaptive-learning-engine-beta-gemini-contract.test.cjs：全模型角色固定 Gemini，搜尋指定 Google Search Grounding，要求教育與 grounding 適用許可；ai-router.js 新增可選 geminiOnly 避免缺 Gemini key 時 fallback 到其他供應商。沒有接入 live search 或正式路由；既有遊戲預設不變。新測試與CI待查，沒有實際模型呼叫、付費、修改憑證或部署Render。Google官方條款限制仍未解除，最後驗收前須確認適用合約，不以 fixture 或聊天測試冒充 API 成功。第3B-E 工程驗收等必要CI完成後接第4階段。


## 第4階段｜自然語言與版本解析（2026-11-29）
- 基準 2f4b4a98e8151050959316cca33df1a0f07eed9b 的 21/21 checks 已全綠，第三階段工程門檻通過。外部授權/真實 Gemini 搜尋等未驗收保留至24–25，原歷史診斷不重跑。
- 新增 adaptive-learning-engine-beta-scope-parser.cjs、tests/adaptive-learning-engine-beta-scope-parser.test.cjs。沿用 Gemini scope/general 任務及 geminiOnly、CurriculumCatalog/catalog 與 selectableBook。以嚴格 schema 擷取原文片段：年級、科目、出版社、課綱版本、冊序、起訖章節、多科、觀念、否定、增量/複習與難度。不得從冊號推定選修或學期；實際教材目錄提供未核准候選，缺失/衝突保持 draft，所有 confirmedConceptIds 為空。保留原始輸入；未解析否定及除了歧義標示待澄清；不接入公共搜尋、不建立 scope revision/持久資料、不派發題目。模型輸出非可信資料，逐欄驗證原文、schema、來源角色，禁止捏造版本、額外欄位及跨公司 fallback。
- createScopeParser 預設拒絕 live Gemini；只有可信 server construction 的教育用途許可才能注入既有 generateJSON，現無 live route，fixture 只測試契約。正式授權、真實模型與教材證據核對依最新開發順序延至24–25，不擅自呼叫 API。新增8項測試，覆蓋數物化、跨冊、不同冊序、單/多科、增量排除、歧義、垃圾/幻覺、實際目錄候選及 Gemini-only 注入；命令 node --test tests/adaptive-learning-engine-beta-scope-parser.test.cjs；完整 CI 待查。未部署Render、未啟用Beta、未改舊遊戲或真人題庫。


## 第5階段｜教材搜尋與章節驗證（2026-11-29）
- 第4階段 552c37b 的21/21 checks 全部 success；[完整回歸 46233381976](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46233381976) 3440 tests、3439 pass、0 fail、1 skipped；8項新增測試皆通過。最新 main 基準 9187702bbd1f99a258f1510d3cc66d7d4070bd41，已比對中間 2 個提交均為不重疊的技能模擬器相關變更，保留，不回退。最新基準其他玩法 CI 仍以實際結果為準。
- 新增 adaptive-learning-engine-beta-curriculum.cjs 與 tests/adaptive-learning-engine-beta-curriculum.test.cjs。沿用既有 catalog/selectableBook、Gemini-only contract、3A 安全 URL/fetch 與 quota。搜尋詞只由已選的公開目錄 metadata 形成，不送玩家原文、身分、照片、歷史或排除。ai-router.js 新增 requestGeminiGrounding（既有 Gemini 憑證、單次 gemini-3.6-flash Interactions / google_search、store:false、30秒 timeout、512KiB response limit、既有模型 request reservation）；無第二供應商、無重試切 key。預設拒絕，兩種許可需可信服務端確認。Google 官方 REST/annotation 文件 https://ai.google.dev/gemini-api/docs/google-search 與 https://ai.google.dev/gemini-api/docs/interactions-overview 。實際 API 相容、授權、搜尋 query 計費待24–25。store:false 不等於零保留。
- 搜尋候選需真實工具 call/result 及 URL annotation（fixture 測試，不宣稱 live），只保留未核准 metadata，禁止把模型文字當證據。獨立文件 reader 只接受可信 registry 的已授權 sourceId，使用既有 DNS/robots/SSRF/fetch 限制。證據核對綁實際 bytes SHA-256、URL、原文比對、權利、獨立來源、定位、精確教材 identity 和完整章節順序；課綱不代替出版社目次，矛盾一律 conflict。跨冊須獨立連續冊序證據、同出版社/分流/學年度、起訖明確，未確認冊標不自動映射。結果始終 draft、confirmedConceptIds=[]，不接正式路由或持久化、不發題。
- 新增9項 fixture 測試：實際本地目錄、hash/權利/版本、來源衝突、跨冊、同名/逆序、grounding 工具證據、拒絕未授權/無 fallback、原生 REST mock、安全獨立 reader。命令 node --test tests/adaptive-learning-engine-beta-curriculum.test.cjs；提交後 CI 待核對。未建立可信 review registry 或通用 PDF/HTML 語意解析，未新增未收錄教材目錄；此階段只解析已選 catalog 候選，目錄外及實際來源核對須後續接入。未呼叫真實 Gemini、未答題、未部署Render、未啟用Beta，所有第24–25外部與安全驗收保留。

- 第5階段補強整章範圍：只依已核對目次的實際章名/明確章標識定位，不猜章號，整章取首尾節；同出版社/同年仍不得混合不同版別，未知課綱字串與不明結束冊保留 uncertain。新增一項回歸測試（累計10項）。


## 第6階段｜階層式知識點與邊界（2026-11-29）
- 第5階段 047b7e2d701b30c46487a39aaa16c591ce26f446 21/21 checks success；[回歸 46234371054](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46234371054) 3486 tests、3485 pass、0 fail、1 skipped，整章補強測試通過。最新基準 3f0491ea911782a20fa281eb0a3e38604ed4e410，保留 1 個技能動畫/模擬器等不重疊提交，未回退。
- 新增 adaptive-learning-engine-beta-knowledge.cjs 與 tests/adaptive-learning-engine-beta-knowledge.test.cjs。重用第5階段 range resolver、實際教材目錄、scope-reviewed concept-registry mapping、grade11-section-guidance。章/節/主觀念/細部考點、精確別名、穩定 scoped hash ID，保留既有 canonical ID；編輯性細分平面/空間內積、投影、化學速率/級數/初速率、物理引力/圓軌道/克卜勒。先備 ID/notes 不等於可獨立出題。未核對細分全部 uncertain，不冒充出版社證據，不自動擴張。
- 觀念證據須獨立可信 review、原文件 hash、descriptor hash、TOC evidence hash、section ID、scope 權威及權利；缺失/撤回 uncertain，衝突 conflict。每次重算證據，僅公開編輯模板 TTL/LRU cache，無玩家或已核准結果。結構 guard 需已確認且核對 parent/leaf、考查方式、排除限制，區分平面/三維、投影、積分速率律；不代替語意審核。Gemini-only analyze proposal 僅公開 metadata、教育授權預設拒絕，輸出 uncertain，無來源與自動核准。未接持久 registry、UI 或實際 scope 確認。新增8項 fixture 回歸，CI 待查；未真實 Gemini、未答題、未新增 API、未部署Render、未啟用Beta，第24–25驗收不減。

- 第6階段補強：三科細部考點的精確別名與先備工具候選；先備仍不是已選考點，無獨立證據不核准。分開 range status 與 conceptStatus，避免僅章節通過被誤解為觀念已通過。新增實際平面/空間向量不同冊的 ID、先備、別名回歸（累計9項）。


## 第7階段｜範圍確認介面與持久版本（2026-11-29）
- 第6階段 d206131 最終21/21 CI success；回歸46235364382：3498 tests、3497 pass、0 fail、1 skipped。393b645 基準22/22 success；接續最新 a7496641856a22edf98ae9abe1e96fde52e2b27d，保留其他動畫更新。
- 新增 scope editor 服務/獨立 preview-only endpoint、現有 dialog 的階層式勾選與部分選取、教材選擇、待確認提示、精確別名排除（無法確定者保留草稿）、私人儲存/重用、撤銷建立新 revision；重用第6階段穩定ID及來源核對。無證據只展示 catalog 候選，不自動確認。既有 D1 A 私有 scope/head、身份驗證、deletion fence 與不可變版本；新增可選 editor metadata、歷史讀取、owner-scoped bounded list、舊 job/queue read 的 revision fence。舊 job 實體不刪除，後續19階段仍須在原子領題/派發/完成時重驗 revision。未修改舊 scope/遊戲記錄。
- 目前 editor 每個範圍選定一本教材，最多100個細部選取、清單最多50筆；多冊/多科 scope 組合與更自由的 Gemini 排除語意留後續整合，未知語意不放行。可信來源 registry 尚未接實際資料，預設只存 draft，正式模型/答題不測。第7階段新增5項工程測試並擴充既有四尺寸 Chromium fixture（手機/平板、直橫式、選取及儲存）；CI 待查。未新增AI API、未部署Render、未開啟Beta。

- 第7階段補強：排除詞若只符合部分已選考點，須保留未解析，不將其他考點默認安全；可保存既有範圍的全取消選取、載入期間避免競態、檢測來源 graph 變更。修正 Chromium fixture 的 JSON header 保留。新增真實 D1 SQLite fixture 的部分確認/撤回測試及排除詞負面案例（共7項）。


## 第8階段｜圖片、教師範圍及增量解析（2026-11-29）
- 第7階段 e544839 回歸3511 tests／3510 pass／0 fail／1 skipped，四尺寸 Chromium 360×640、640×360、768×1024、1024×768 全部成功；基準 CI 21/21 success，其他候選武器 CI [] 未結束。接續最新 f2061c60002d38a3fbf209fee869d3a98047abbb，保留並行技能動畫提交。
- 新增私人 scope-inputs route 與圖片模組、原有 dialog 的進階輸入區：瀏覽器先縮圖/Canvas PNG，server 驗證 PNG CRC、像素/尺寸/壓縮上限、重編碼去 metadata、明示同意、Gemini-only requestGeminiHigh、25秒 timeout，教育及私人影像授權預設拒絕；無公開搜尋/照片持久化、無原始錯誤日誌。OCR 僅教材文字候選、低信心標示、手動核對；照片可見個資仍須使用者先裁切，不能宣稱完整匿名或供應商零保留。實際 Gemini 留24–25。
- 多冊多科組合最多8本100考點，重用第7階段逐冊證據及排除，單一原子 immutable scope revision、私人儲存/重用/撤銷，禁止舊單冊編輯器覆寫。跨冊是明確各冊選取聯集，不猜中間冊次。現階段組合一律 draft：正式 per-part 供題/teacher 版本 gate 尚未接19階段派發，不能排程或繞過審核。精確別名增量預覽、歧義保留、手動套用；Gemini 複雜解析沿用第4階段授權，預設不 live。教師範圍採既有已發布作業 knowledge_points，交易核對現行班級成員、教師權限、作業版本及科目；只准精確單一 leaf，不傳題幹、答案或名單；UI 目前手動輸入班級/作業代碼及版本，未做教師端獨立範圍設定。錯題入口只讀 owner/current scope 的最多100筆已記錄 incorrect attempt 並交集 confirmed IDs，尚未有正式作答寫入。7項 fixture 測試新增，CI 待查。未新增外部 API、未部署Render、未開啟Beta。

- 第8階段首提交 5a5fe85 完整回歸 3519 tests／3518 pass／0 fail／1 skipped，7項新增皆過；第7階段最終21/21 checks success。第二次補強使用真實 classroom knowledge_points 的物件結構（廣泛分類不視為細考點），新增班級／作業下拉及教師正式指定已選冊/考點的 preview-only 寫入服務：只允許現行核准班級教師、已發布且版本一致之作業、D1 A，保留題幹、答案及學生提交，增加作業版本；學生綁定精確考點/教材 graph hash，繼承教師排除，不放寬。多冊可依逐冊真實證據形成 partial/confirmed，未核對仍 draft；19階段前所有 bundle job 維持禁止。錯題限當前 revision。新增2項程式測試與四尺寸隔離多科 UI 儲存測試，CI待查。沒有真實教師/學生資料寫入或 Gemini 請求。


## 第9階段｜知識點查詢規劃與並行搜尋（2026-11-29）
- 第8階段 4cf3193 回歸3521 tests／3520 pass／0 fail／1 skipped；9項新增全過，四尺寸 Beta Chromium 步驟與 mobile-battle success。當次查核 21/21 success，其他武器 CI [] 尚未結束。最新 main b9be1903b7f7b66a9795eb314b4a6c24046303e2，保留 1 個非重疊戰鬥改動。
- 新增 adaptive-learning-engine-beta-reference-search.cjs：僅內部 server service，不接玩家路由；重新讀本人 scope head、版本、逐冊 graph hash、leaf/parent 獨立證據、concept revision、assessment mode、個人排除與教師現行權限，前後重驗。查詢只從本地 catalog 與已核對公開細考點名稱、主觀念、學年/出版社/冊別、考查方式和公開深度限制生成；第一路優先同教材、第二路僅放寬來源出版社，不放寬觀念。沒有 rawInput、照片、姓名、學習紀錄、任意網址或個人排除文字；私人邊界不能以公開限制表示時拒絕。
- 重用 ai-router.js requestGeminiGrounding 及 Gemini-only 模型、既有憑證與 per-model 配額，新增 reference purpose 與額外用途許可 gate（教育+Grounding+範例 discovery，預設拒絕）。最多2路並行，沿用 request quota（每人/每日/每分鐘），新增 process-local 全域3槽／單人2槽、預估每次3 query units、全域日300／每人日30、失敗亦扣預留、實測 queryCount 超估即當日停止，429 冷卻；不代表可約束供應商內部 query 次數或實際金額，跨實例持久配額與 token/費用預算第19–20、24–25完成。不重試、不跨供應商、不占生成工作槽（尚未整合實際 worker，既有 Gemini 模型總配額仍共享）。
- 只接受既有 Grounding tool evidence 與 URL annotation，候選 metadata 在當次請求暫存；按細考點/主觀念名稱、例題訊號及教育機構域名啟發式排序，URL 去重、域名多樣性、排除明顯超綱與整卷／PDF 連結。無原文擷取、不下載任何檔案、不從網址／標題推定真人、權利、答案或範圍；結果一律 candidate-unverified、cacheEligible=false、usableForGeneration=false、approvedReferences=[]，不能進共用快取或生成提示。實際單題定位、合法來源、真人與結構差異驗證留10–12；此階段不宣稱已有2–3種合格結構。
- 9項工程 fixture 測試涵蓋真實本地三科教材、範圍/撤回/身份、查詢隱私、候選排名、並行、revision race、用途授權、成本與限流。提交後 CI 待查，沒有實際付費搜尋、生成或答題；不新增外部API、不部署Render、不開Beta。


## 第10階段｜真人單題擷取及權利證據（2026-11-29）
- 第9階段 0f2cbd1f887bac07de9c5a4fe6d702cdbe1082bd 21/21 checks success；最新 main 1a1bc4100277a06ab52ff0862491b59a39aaf0f9 22/22 checks success，保留其兩筆戰鬥更新。
- 新增 server-only adaptive-learning-engine-beta-document-evidence.cjs：重用第9階段 Gemini discovery 與 scope 重驗，需額外 referenceExtraction 授權及獨立可信來源 registry 明示暫時擷取權；預設拒絕。只接受單題/必要片段頁，重用安全 HTTPS、robots、DNS pin、無憑證與上限；每輪最多2頁／4次 HTTP、256KiB、10秒/頁，沿用每人/全域配額。拒絕 PDF、轉址、整卷及使用限制，不送私人資料或原文給 Gemini。
- 以原始 bytes SHA-256、精確 UTF-8 byte range、題幹/答案/作者/授權/文字資料各 hash、教材 book/leaf/graph/assessment mode 綁定 fingerprint。純文字單題標籤可自動定位；HTML 僅允許可信來源 registry 提供的 literal 文字定位。複雜公式、圖片、外部表格及未支援版面需後續安全 extractor／人工核對；缺答案、作者或必要資料不核准。搜尋摘要不是原題；站點權利訊號不是題目權利。只有可信人工 review registry 以 fingerprint 核對真人、完整性、答案、範圍、權利、歸屬、第三方與 share-alike 才可標為分析候選，仍禁止生成/共享快取；來源及 review 撤回在讀取期間重驗。沒有填入實際人工核准或修改題庫。
- 新增7項隔離 fixture 測試，非真實來源或人工審核；CI待查。實際 registry、rich material 擷取、人評及 Gemini 合約/搜尋/出題留第24–25階段；第11階段只能使用經可信 gate 的候選，無則不足。無額外 API、無正式資料寫入、不部署Render、不開啟Beta。

- 後續安全補強：真實傳輸在 HTTP headers 即拒絕非文字 MIME（不收集 PDF body），最終核對完整 source/review snapshot 及 fingerprint，不以同 revision 或 approved 字串代替；新增3項第9→10整合 fixture（授權、撤回及 review race）和1項 MIME 回歸。實際 CI 尚待查。


## 第11階段｜真人題型分析與檢索排序（2026-11-29）
- 第10階段 0a2a1d3f939f0cde586afae83e0f7d548898664a 全部21/21 checks success；[完整回歸](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46244109785) 3545 tests／3544 pass／0 fail／1 skipped，11項新增測試通過。
- 新增 server-only adaptive-learning-engine-beta-reference-patterns.cjs，沿用第10階段可信 source/review snapshot、原始 bytes locator/hash 和 scope/head 重驗。只有真人、題目完整、答案、範圍、合法權利全核准且獨立明示 Gemini processing 與公開內容隱私核對的片段才可進分析；額外 referenceAnalysis/referenceContentProcessing 用途 gate 預設拒絕。原文暫時在記憶體內使用，不傳使用者 ID、scope 原文、教師/學習紀錄、作者／reviewer 名稱、來源網址；額外個資訊號拒絕。無新增 API 或正式路由。
- 既有 Gemini analyze/quiz-review routing，單題最多1次呼叫、20秒、1024 output tokens，另獨立 process-local 分析請求限額全域60/日、單人6/日、10/分、3併發；429 冷卻、不重試。保留第9–10階段搜尋與擷取額度。分析輸出使用固定代碼、主考點由可信 scope 綁定，不能新增次要考點或自由文字；難度1–5只標估計、結構/推理/干擾觀念待語意審核，禁止自動核准或供生成。模型處理授權與來源/審核/範圍前後重新核對，撤回不保留結果。
- 依教材、細考點、graph、考查方式精確篩選，題文 hash、來源及抽象結構指紋去重，僅換資料呈現不算不同結構；優先可信官方標記、未近期使用、合法授權與來源多樣性。排序器支援2–3個，現行第10階段每輪最多2頁，因此 cold round 至多2個，第三個與近期使用資料可於第12階段合法快取與第19階段派發時接入；不足如實回報，不擴張範圍或補造來源。模型分類候選尚未語意審核，禁止生成和共用快取。8項新增 fixture 測試，非真實 Gemini 或真人核准，CI待查。未部署Render、未公開Beta、未做第24–25階段實戰驗收。


## 第12階段｜獨立授權來源快取與自動累積（2026-11-29）
- 第11階段 b9fea30ab1877bf696fde7b24bcb0bd0ebe06766 全部21/21 checks success；[完整回歸 46244826278](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46244826278) 3553 tests、3552 pass、0 fail、1 skipped。最新 main 94150032772ca3e9431fe8f5f1e6b4bacbeb9559 6/6 checks success，保留並行武器成長與其他更新。
- 新增 server-only adaptive-learning-engine-beta-reference-cache.cjs：只從可信獨立授權 catalog 取得原始 bytes、精確 locator、真人來源/答案/課綱/權利 review，另需獨立真人抽象結構審核與公開內容隱私、Gemini processing、共享快取許可；全數綁定 source/review/semantic snapshots、原始 fingerprint 及結構 hash。禁止 Grounding 或其衍生資料入快取，禁止任何模型自動核准。未核准、缺證據、撤回皆不供生成。
- 快取鍵含 schema/教材/細考點/graph/考查方式/descriptor/TOC hash/獨立 catalog revision；每筆含來源與授權 snapshot hash、最短 rights TTL。預設正快取7日、負快取15分鐘（僅完整且空的獨立 catalog，拒絕把 API 錯誤、來源不合格或私人排除當成負快取）；256項 LRU、8個同時載入、每 catalog 最多24筆，單 process single-flight。冷載入經第10/11階段驗證，自動累積已獨立核准的結構；暖讀逐筆重查 source/review/semantic 和 catalog revision，每位 waiter 各自重驗私有 scope/教師權限。撤回失效、全清除及 in-flight epoch fence；內部統計無身份/原文/URL。快取為 process-local，重啟後依獨立 registry 重建，跨實例持久佇列/原子發題重驗待第19階段；未接正式獨立 registry、管理端寫入或實際 Gemini，無自動人工審核；未開路由。此階段不快取搜尋摘要/原始題文/玩家資料，不允許生成。
- 擴充 tests/adaptive-learning-engine-beta-reference-patterns.test.cjs 六項隔離 fixture（冷暖、TTL/版本/負快取、未核准/撤回/錯誤、兩玩家 single-flight、競態、權利期限）。命令 node --test tests/adaptive-learning-engine-beta-reference-patterns.test.cjs；完整 CI 待查。實際搜尋、答題、授權與效能集中24–25，不部署Render、不公開Beta。


## 第13階段｜知識點涵蓋排程器（2026-11-29）
- 第12階段 44a6165b71f9dce1456c0db37a9ef6bbe3f8ee15 21/21 checks success；[完整回歸 46280420293](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46280420293) 3580 tests、3579 pass、0 fail、1 skipped，第12階段六項測試全部通過。最新 main 同 SHA。
- 新增 server-only adaptive-learning-engine-beta-scheduler.cjs。以可信 scope/head、版本、graph、細考點及考查方式驗證候選；重用第9階段 resolveTarget 的教材證據、私人排除、教師權限與深度 guard。只接受已確認且各自符合考查方式的跨觀念 targets（最多4個），需可信整合標記；必要先備保守限制為已確認且至少一種考查方式可用，不將先備當獨立練習。來源 supply 由可信服務端注入，非玩家或 AI 任意標籤；不新增批准、生成、發題或 API。正式第14–18階段來源/語意審核及第19階段原子派發必須重驗。
- 平衡模式40/30/20/10，另採弱點25/50/15/10及考前25/20/45/10初始配額（可後續校準）；最近40次有效作答與在途保留的 role deficit，沒有可用角色時比例重分配。對有供應的 C 個考點從 C 次未服務開始最早截止優先，目標2C次有效作答內至少練一次；非無條件保證（供應撤回、持續跳題、未完成工作、跨觀念及難度限制可能影響）。無合格供應回傳 searchPriority=high，不放寬範圍。私人 mastery/confidence/dueAt 僅讀可信同版本資料，未確認視為低信心，不在本階段計算新掌握度；五級難度、手動上下限，依曝光輪替考查方式和題型。
- 獨立純狀態 ledger：reserve 只保留、不曝光；presented 才計曝光；有效 answered 按各獨立考點結果更新，跳題/無效/取消不計有效作答，先備不計練習。scope binding、單調 sequence、終止事件重複不入帳、容量10、相同在途已審核題不再保留。純函式狀態不等於持久交易或正式答題驗證；第19/21/22/23階段接入原子領題、可信逐考點作答、掌握度與錯題撤回重播。現階段 adapter 只做內部規劃預覽，未接正式 supply registry 或私有 ledger persistence；最多400考點×方式驗證組合、512個候選，效能實測延至25。
- 新增8項隔離測試含2000次配額模擬、1200次稀疏供應防飢餓、曝光/跳題/無效/重複、跨觀念/先備/超綱、輪替與難度、容量/取消、弱點/複習與舊版本、外部帳號拒絕。命令 node --test tests/adaptive-learning-engine-beta-scheduler.test.cjs；CI 待查。非實際答題或模型品質測試。不呼叫 Gemini、不部署Render、不開Beta；第24–25真實搜尋/答題/安全與成本驗收不變。


## 第14階段｜真人參考引導的 AI 原創出題（2026-11-30）
- 第13階段 2da6e6a4bbf66bc9d98130341ffcaa2d787954fc 21/21 checks success；[完整回歸 46281252265](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46281252265) 3588 tests、3587 pass、0 fail、1 skipped。2000次配額及1200次稀疏供應長程模擬和其餘六項新增均通過。最新 main 同 SHA。
- 新增 server-only adaptive-learning-engine-beta-generator.cjs；使用第13階段 scheduler 的可信供應/私人 ledger/掌握度與選擇，不接受外部自訂題目計畫；第9階段 scope/head、graph、教師權限、私人排除及版本重驗。跨觀念單冊且所有考點、先備皆須通過；跨冊綜合暫拒絕（既有 question scopeCompatibility 要求每一 edition 包含完整考點集合），不得錯寫相容性。五級難度、三種題型、考查方式固定由排程決定。題幹選項答案解析與推理代碼嚴格 schema，重用既有 contract 及結構性超綱 guard，語意與答案正確性仍須第16–18階段獨立審核。
- 擴充第12階段 internal getForGeneration：原始來源、真人權利/答案/範圍、語意審核與 cache snapshot 全部有效，另要求 source 和獨立 semantic review 明示 allowPatternGeneration、review allowGeneration、服務端 referenceGeneration 許可；禁止 Grounding 衍生資料，未授權或不足如實回報。提示只含抽象固定代碼（最多3個）及公開教材知識點，不傳原題、答案、來源ID、作者、URL、私人資料、照片或掌握度。原始題幹暫時計算正規化及數字替換指紋，拒絕相同或只換數字的相同題幹；不儲存原文，不宣稱能偵測所有改寫，語意/結構去重留18。每次模型前後重跑排程、範圍、來源快取及權利 snapshot。來源 ID/證據由服務端填入，新增 reference_guided_original 類別避免誤認 Grounding 衍生；原創無參考使用既有類別且 pending，不冒充真人題。所有生成一律 pending/validatorVersion=null/usableForDelivery=false，不寫題庫、不發題、不核准。
- Gemini-only 既有 quiz-generate provider 與 requestGeminiHigh，單次一題、30秒、4096 output token、process-local 4併發／全域400日／每人40日／20分（先扣預留，429冷卻，暫不重試、不切供應商）；額外 questionGeneration 用途授權預設拒絕。reference-guided 無合格參考即停止；original 由排程明確選擇才可無參考生成。無正式 registry、持久排程或公開路由；真實適齡/合約、供應、成本、跨冊整合及語意品質待後續驗收，不部署 Render、不開Beta。
- 擴充 tests/adaptive-learning-engine-beta-reference-patterns.test.cjs 八項隔離測試（實際 scheduler 與 cache fixture、抽象提示/真實來源ID契約、來源不足、錯誤 schema/超綱、抄題指紋、撤回/範圍競態、Gemini-only/限流、三題型）。沒有呼叫真實 API 或真人核准，CI待查。命令 node --test tests/adaptive-learning-engine-beta-reference-patterns.test.cjs；實際搜尋及答題集中24–25。


## 第15階段｜已驗證題池與參數化引擎（2026-11-30）
- 第14階段 c4536452bf6254b1fa442138be1f1f45b473a658 21/21 checks success；[完整回歸 46328378307](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46328378307) 3596 tests／3595 pass／0 fail／1 skipped，八項新增測試通過。提交前 main 前進至 d58f3c626225177a01edc230a7828fbbed3ac5ee（4筆獨立前期修行候選改版，無本階段檔案衝突），已保留並接續。
- 新增 server-only adaptive-learning-engine-beta-supply.cjs，重用第13階段排程與第9階段 scope/head、教材 graph、教師、私人排除、先備及結構 guard。可信題池只取 approved 且相符現行 generator/validator/reviewer versions、三份獨立 passed review、題目完整 hash/revision、未撤回的獨立 approval/rights receipt 及期限；第14階段 reference_guided_original 另核對第12階段即時合法 cache 的全部 reference snapshots。拒絕 Grounding 衍生；授權原題另需真人與歸屬/重用證據；原創與模板也需權利核對。完整 snapshot、個人歷史與現行 scope 前後重驗，不接受玩家 supplied 候選。僅單冊相容（跨冊綜合暫不支援）；不建立核准、發題或正式路由。
- 固定 JS 公式白名單6個（數學平面內積直接/反求；物理萬有引力數值/比例；化學反應速率係數正向/標準化），精確整數與零容差數值題，seed 由模板版本/考點/觀念 revision/私人歷史 revision 確定，無 eval 或 AI 任意程式碼。只允許目前已核對 leaf kind/key/mode，難度2或3，未涵蓋其他考點/題型不冒充。候選 sourceKind=parametric_verified（路徑名稱非核准），一律 pending/validatorVersion=null/requiredReviews 三層，無真人來源或自動核准。近20次題目ID及正規化/換數字指紋、近5次結構去重；同一模板不同種子不算結構變化，無合格供應不放寬。可信既有題池與模板均只回傳內部 candidate/usableForDelivery=false；持久題池、AI管線統一派發與原子交易留19–20，真正 approval 生產留16–18，正式歷史與重播留21–23。
- 六項新增隔離測試：6模板×2000種子共12000次確定性及獨立算式模擬、題池版本/權利/審核、近期重複、三科教材 evidence、撤回與版本競態。命令 node --test tests/adaptive-learning-engine-beta-reference-patterns.test.cjs；CI待查。未呼叫 Gemini、不部署 Render、不開Beta、不改真人題庫。實際搜尋/答題與品質驗收留24–25。

- 第15階段初次 CI 98f7395：完整回歸與 candidate-regression 同一失敗，3609 tests／3607 pass／1 fail／1 skipped；12000 種子模擬本身通過。教材整合 fixture 誤選龍騰選修化學II（3-1 反應速率定律，rate-law），不存在 rate-basic ratio leaf；依現行 catalog 與 section guidance 改用翰林選修化學II（3-1 反應速率）。保留所有驗證與六模板，不強行新增未核對考點。修正後全量 CI 待查。


## 第16階段｜獨立盲解及程式驗證（2026-11-30）
- 第15階段修正提交 8f2f0d206088dc76590a5c90be04e5dfc6368f3b 21/21 checks success；[完整回歸 46329560736](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46329560736) 3609 tests／3608 pass／0 fail／1 skipped，全部六項第15階段測試與12000種子通過。
- 新增 server-only adaptive-learning-engine-beta-validator.cjs，可信私有候選 reader、scope/head、教材/教師/私人排除及先備、來源快取 evidence 前後重驗；只接受目前 revision 的 pending 原創、獨立合法參考引導及參數化候選。reference-guided 必須第12階段 cache 即時核對所有 snapshot；不送授權原題或 Grounding 衍生內容。無 player supplied candidate、無正式 API/DB 寫入或自動批准。
- 重用 contract、結構超綱 guard；有界公式 delimiter/brace 語法、不安全 TeX、外部連結及個資訊號拒絕，不是完整渲染或語意證明。數值選項額外檢查同尺度數字/簡單分數等價。數值容差暫定最多答案絕對值1%（零值1e-8）；已知單位白名單和同尺度別名，未知或不同尺度不擅自換算。參數模板版本/seed/ID/題幹/答案/解析/結構全重播及獨立算式/單位/零容差；不執行任意程式碼。一般 AI 題 deterministic 通過僅結構 gate，非證明答案。
- Gemini-only quiz-review 獨立請求，無搜尋、原始答案/解析、來源/玩家ID、模型原輸出或私人 scope 進 prompt；只題幹/選項/題型。獨立解答及逐選項布林判斷，單選唯一、多選完整集合、數值單位容差比較。歧義/缺條件拒絕，不確定/格式錯/逾時/429/供應失敗隔離；不重試、不切 provider。30秒/2048 tokens、process-local 4併發/400日/每人40日/20分，額外 education/questionValidation/blindSolve 授權預設拒絕。未呼叫真實 API，模型一致不是正確性證明。
- 回傳固定原因及兩個獨立 review（pending question 全量 hash、revision、validator/reviewer version），不回傳盲解原文、不寫核准。即使兩者通過仍 pending-quality/usableForDelivery=false；17語意品質、18治理必須重驗 pending immutable hash 與可信批准狀態轉換，不能直接把 pending review 當成 approved pool 的完整 hash。19–23持久與發題待整合。
- 九項隔離測試（盲解隔離、錯答案/缺條件/歧義、完整選項、數值單位/容差、公式/等價選項、參數重播與竄改、授權撤回、候選/範圍競態、逾時/限流/供應失敗）。CI待查。真實搜尋/答題24–25，不部署 Render、不開Beta、不改真人題庫。


## 第17階段｜人類可讀性、範圍及挑戰性審核（2026-11-30）
- 第16階段 551aaa4865295e5f204947cd74d74179944223e8 21/21 checks success；[完整回歸 46330381343](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46330381343) 3618 tests／3617 pass／0 fail／1 skipped。main 隨後含兩筆獨立境界門檻修訂，完整保留，無本階段檔案衝突。
- 新增 server-only adaptive-learning-engine-beta-quality.cjs，Gemini-only quiz-review 獨立品質請求與第16階段盲解於 deterministic gate 通過後並行，無彼此輸出、原作者模型狀態或玩家資訊；品質可看原作者答案/解析以獨立核對，不傳給盲解。沿用第16階段可信候選、scope/head、教師、來源權利、版本前後重驗；參考僅傳合法抽象代碼，不傳原題。額外 education/questionValidation/qualityReview 授權預設拒絕，30秒/3072 tokens，獨立 process-local 4併發／400日／每人40日／20分，429冷卻、不重試、不切 provider。實際 API 延24–25。
- 十維 rubric：清楚、完整、簡潔、範圍、推理正確、正解唯一、干擾項、情境真實性、挑戰性、參考相關性；每必要維度至少4/5，數值題干擾項、無參考題相關性為明確 null（非自動滿分）；各選項亦須至少4分、完整正誤集合一致、錯項具固定迷思碼。重大錯誤一票否決，純閱讀、裝飾故事、未驗證時事不當素養。五級實際難度與排程精確一致；未知/不匹配考查方式、實際考點（含推理代碼）、先備考點或工具拒絕，不信任原出題標籤。模型提取與 rubric 仍屬 AI 判斷，非證明或真人評審。
- 獨立報告只保留固定代碼、公共白名單ID、分數，不保留自由文本；passed quality review reason 綁定 assessment hash、pending question hash/revision/validator/reviewer versions。三關都通過僅 pending-governance/usableForDelivery=false；18須驗證 immutable pending hash、rubric hash、治理與撤回及可信批准狀態轉換；不寫 approved、不入正式題池/佇列。保留16原獨立介面。人工抽樣未執行，不偽造人評；24–25需按科目/難度/模式分層記錄真人評分、分歧、採納/拒絕原因、延遲/成本、校準門檻。
- 新增八項 fixture：並行資訊隔離及 hash、逐維低分、重大錯誤/假素養、實際考點及先備/考查方式/五級難度、干擾項、合法參考相關及撤回、逾時/格式/盲解否決、授權與 scope 競態。CI 待查。未呼叫真實 Gemini、不部署 Render、不公開 Beta、不修改真人題庫。


### 第17階段 CI 阻礙及第一批跨功能測試修正（2026-11-30）
- 967813e 完整回歸 3629 tests／3478 pass／150 fail／1 skipped，第17階段8項全部通過；前一境界門檻提交 3f0740b 的失敗測試名稱集合與本提交完全一致（150項，無新增或消失）。不能視為全綠或跳過第17驗收。
- 依 docs/early-progression-v3.md 與現行 realm-threshold-migration.cjs／training-access-rules.js，第一批調整答題靈石、真仙、修煉場景、鬥法修為池、團本入場 fixture 的境界座標；保留獎勵、交易、權限、舊版遷移及重播斷言，不改正式門檻與遊戲程式。其餘失敗仍需逐項釐清，未刪除/跳過測試。修正後CI待查；第18階段尚未開始。

- 第一批 19232a2 完整回歸 3629 tests／3501 pass／127 fail／1 skipped，減少23項失敗。第二批發現正式 nascent-growth.js、innate-ability.js 仍沿用68/188與對手68，修正為120/240與120，更新靜態版號；同步七個本命抽取、元嬰、神通與鬥法相關測試的現行境界 fixture，保留原傷害、獎勵、權限、失敗與重播斷言及歷史version:1舊座標。CI待查，尚未進入第18階段。

- 第三批同步閉關、洞天、問道、突破、金丹切換、團本角色及玩家資料的11個回歸測試檔案境界座標；原有獎勵金額、傷害、交易和條件不變。保留非現行門檻測試資料及舊版存檔。第二/三批待 CI 確認，尚未達第18階段門檻。

- 第二批 cecdec6 回歸 3629／3549 pass／79 fail／1 skipped；第三批 09e0241 回歸 3629／3580 pass／48 fail／1 skipped。較150初始失敗已消除102項。第四批修正閉關碎精正式門檻改引用 Growth.THRESHOLD（120），同步問道修為/進度、洞天、任務、劇情、五仙、團本成員及新境界跨模組契約測試；保留原獎勵與交易斷言。全量CI仍待驗證，不提前開始18。

- 第五批修正團本碎精結算 eligibility 引用 Growth.THRESHOLD，與 raid-room-api 當前120入場快照一致；團本公開招募、入場、票券、難度及碎精測試同步新座標；戰棋專用 fixture 可選修為，僅在已明確依賴金丹獎懲/生命的案例使用82，預設30及其他測試不變。未更動傷害/獎勵數值；舊活動房間未實際資料遷移，正式遷移仍依既有維護規範獨立驗證。第四/五批CI待查。

- 第四批 ae98a0f 回歸 3629／3606 pass／22 fail／1 skipped；第五批 c71d29e 回歸 3629／3627 pass／1 fail／1 skipped。剩餘唯一失敗為 nascent-soul 靜態斷言仍要求舊68門檻，修正為要求正式 Growth.THRESHOLD 引用且實際值120（額外數值斷言），保留原碎精獎勵規則；完整 CI 仍待查。


## 第18階段｜題目結構去重及審核題治理（2026-11-30）
- 第17階段最終境界修正 1b728b0：21/21 CI，3629 tests／3628 pass／0 fail／1 skipped；最新 main 346648a：19/19 CI（包含新 campaign matrix）、3636 tests／3635 pass／0 fail／1 skipped。保留其間所有獨立改版。
- 新增治理模組並接入15供應服務，17結果增加 candidateHash。可信 registry receipt 必須綁定 pending/approved 全量 hash、proof、三個獨立 review、rubric、policy revision、有效期與治理頭；只允許狀態/validatorVersion 變換，不自行生成批准或重寫舊 review。缺證據、撤回、過期、版本變動、低分及重複 head 均拒絕，權利及範圍前後重驗。
- 20/5窗口、排序不敏感與換數字、結構及推理碼、保守詞面 Jaccard 初始門檻0.85；故意錯題例外限定可信到期未解決同hash題，仍受完整審核及權利 gate。舊歷史保留原指紋防護，後續持久歷史需記新版 hash。治理 terminal 事件無持久寫入；19/23接持久 CAS、授權、派發、撤回。語意近似為文字代理，不宣稱實測語意品質。
- 新增5項工程測試（真實17輸出綁定、竄改/版本、選項/數字、20/5窗口、到期錯題及來源撤回、終止狀態）。測試 fixture 合成獨立批准只在測試內；沒有真人核准記錄、真實API、Render部署或公開Beta。CI待查。

- 第18階段 ea44afc 首輪完整回歸 3641 tests／3639 pass／1 fail／1 skipped，4/5新增測試通過；近似改寫案例實際 Jaccard 約0.822 未達初設0.85。調整為同考點／考查模式／題型且每題至少12個不同 shingle 的0.80門檻，保留原失敗測試，新增不同推理情境反例及小數點區分、實際17輸出轉接可信測試 receipt、先備工具重新核對。此為保守工程預設，24–25以真實題目校準，並非實測語意模型。修正後CI待查。


## 第19階段｜D1持久工作佇列與版本隔離（2026-11-30）
- 第18階段 becdab1 完整回歸 3641 tests／3640 pass／0 fail／1 skipped，五項新增測試均通過；全部21項 CI success。
- 新增 server-only adaptive-learning-engine-beta-queue.cjs。使用現有 D1 A document store 和 optimistic SQL version guard，不新增正式資料表或啟用外部路由。work/delivery/dispatchState 私有 collection 納入刪除與 lifecycle，registry 為可信 server-only policy/question/rights/reference/source current heads；不提供核准寫入或假造人工 receipt。原 stage2 append job/queue 禁止直接派發不變。
- 工作 queued→fetching→generating→validating→ready→presented；retry/reject/cancel/fail，60秒租約（可續租）、最多3次重試、每 owner/scope revision最多10個活動工作；候選與 template/reference proof hash 不可變，重啟可恢復 validating，scope 更新拒舊工作並可分批回收。交易只做資料與本地教材核對，不執行模型。真實教師 scope 必須有使用同一 D1 交易的可信 teacherReader；未接入時拒絕，不走非交易外部讀取。
- ready 和 dispatch 均核對原始候選、三層審核、批准和治理 head、policy、權利、參考與來源 snapshots及有效期，重新解析已核對教材範圍及先備；派發以同一交易寫 presented、唯一 receipt、owner全域最近20題去重歷史，版本衝突回滾重試，重播同 receipt不重複計數且重驗最新授權，不返回答案／解析。權利改變使 ready receipt失效；跨伺服器共享 D1 版本 guard，而非記憶體鎖。可信管理端隔離 CAS 不可復活。未建立真實批准 registry、正式 worker 排程、教師交易 adapter、答題／錯題歷史寫入或公開API；20–23整合，24–25真實端到端及部署驗收。
- 七項新增 SQLite 實際 D1 adapter fixture：並行 enqueue/claim/dispatch、跨帳號、lease續租/重啟/重試/取消、scope 競態回收、治理／權利／版本、來源撤回競態、資料刪除 fence；只使用合成測試 registry，不寫正式 D1，不部署 Render、不公開Beta。CI待查。

- 第19階段 59a71f9 初輪完整回歸 3648 tests／3646 pass／1 fail／1 skipped，七項19新增D1測試全通過。唯一失敗為既有 lifecycle 全種類清除測試固定30次掃描上限，新增3個私有種類後不足以掃完整輪。依每種類3筆fixture加1空頁推導4×PRIVATE_COLLECTIONS.length上限，保留完整cycle、每種類刪除及保留live/disabled/shared斷言，不修改正式清除邏輯、不跳過測試。修正後必要CI待查。


## 第20階段｜並行預取與安全降級（2026-11-30）
- 第19階段修正7746da9：21/21 CI success，3648 tests／3647 pass／0 fail／1 skipped，新增七組D1及既有 lifecycle 均通過。
- 新增 server-only createWorker/tick，沿用 planSupply（低4、目標5–8、上限10、動態最多4），首題優先、缺題優先、同級依持久 lastServedAt，每批每owner先處理一項以公平；多owner工作並行，重複tick可使用全域/個人槽。每次先回收過期舊scope與租約，重啟優先處理持久候選或同目標重新規劃，審核全通過但無獨立receipt保留reviewEvidence、延後60秒再查；不重做審核、不自行批准。第19階段原子dispatch gate不變，並行候選增加工作內去重。
- 依序已驗證池→合法參考快取引導→固定參數模板→無參考原創。生成與審核透過實際14/16/17模組，Gemini-only且各自授權，雙審核並行；參數題也需雙審核和獨立receipt。模型熔斷可選既有合法已驗證池；缺合法來源/配額/審核時顯示準備中、供應不足、稍後重試，不派發替代未審題。無實際搜尋或Grounding請求，搜尋與實際供應商費用驗證留24–25。
- D1共用預取 admission 180秒槽、全域8/每人最多4，依planSupply收緊；UTC日全域400/每人40模型請求預留、每分鐘20/6實際呼叫、output上限預留1600000/160000、prompt bytes日限24000000/2400000（均可向下配置），生成完整預留3角色、模板2角色，角色一次性消耗、未用不退還以防重啟繞限；429及連續錯誤持久退避/jitter與熔斷，成功不清未到期冷卻。這些為保守工程成本代理，非實際計費金額或token用量。個人quota記錄加入刪除清單，全域只存不含UID的限時槽及總量。每次付費請求前核對身份、scope head、授權及持久配額。正式啟動排程與授權repo、作答速度實測及管理介面未接，tick是可信server orchestration入口；21–23接用戶答題與持久掌握資料，24–25實測效能/真人/供應商合約，不部署Render、不開Beta。
- 新增六組SQLite/D1工程測試：全域配額重啟與熔斷、已驗證池離線、參數審核待治理/重啟、真人參考引導與雙審核並行、多人公平/動態水位/隱私、API故障降級。合成receipt僅test fixture。CI待查。

- 第20階段首輪CI 14dd76e 的回歸有一個測試模組載入失敗（3592個已載入測試／3590 pass／1 fail／1 skipped）：供應服務新增目標篩選的區域變數 target 與原有 target resolver 同名。重新命名 selectionTarget，保留完整測試和篩選邏輯；修正後CI待查，未視為第20階段通過。


### 第21階段｜答題介面與學習足跡（in_progress，CI 待查）
- 第20階段修正 e7785e8：Cultivation regression tests 46356491119、Tactical browser acceptance 46356491079、Pages build 46356490743 全部成功；未另行部署 Render。
- 新增 D1 同 scope revision 跨裝置唯一 active presentation、既有原子派發重用、伺服器單選/多選/數值批改、終結 receipt 與 attempt、presented/terminal 知識點事件、答題耗時（伺服器 wall clock）、跳題不揭答案、最近50筆學習足跡、清除資料集合。以 presentationId + canonical submission hash 防重送，衝突不重複寫入。無舊模式遊戲獎勵寫入；後續如接獎勵必須以同一終結 receipt 為唯一鍵。
- Beta-only 介面採既有範圍工作室/按鈕樣式，正式 release lock 保持 false。預取呼叫重用第20階段工作器；預設只讀 D1 實際核准 registry pool，無付費模型權限、無假造核准、無搜尋；合法參考 cache / 教師交易授權 / 正式完整供應 repo 尚待連接。範圍版次切換後不得續答舊題。
- 新增工程測試（SQLite/D1 並發、重送、隔離、跳題、清除與批改）；無本地 checkout 網路，透過 GitHub CI 驗證。需補本階段專屬手機瀏覽器、撤回後 active 清理、完整排程 state 消費與治理供應接線，尚未宣告第21階段通過。真人搜尋/答題/效能/人工評估仍留24–25。

- 實作期間 main 並行更新至 e8ef653；以該提交為父提交，只帶入 Beta 相關變更與靜態資源版號，保留戰鬥介面及既有 CI。更新 route regression fixture，CI 尚未通過前不得進入第22階段。

- 第21階段修正（72bac18 CI 3658 pass／1 fail／1 skipped）：測試時鐘 4100 超出獨立核准 fixture 有效期 2000，改成 1400（400ms），新增過期題目撤回測試而非放寬核准。D1 studyScheduler 接既有第13階段 observe，原子呈現／答題／跳題／無效事件，同 scope 版次及跨裝置共享；預取保留可信選擇 role/route，舊呈現缺 sequence 時不偽造歷史。來源撤回／核准過期後清理 active 與 ready，不外洩解析、不增有效作答。獨立參考 registry adapter 只讀現有 source/review/semantic 及版本 catalog、授權憑證；缺資料 fail closed；預設不啟用付費模型，未寫入或偽造真人 receipt。新增手機／平板三題型 Playwright fixture（真實 UI/HTTP gate，合成服務），沿用既有 browser CI。新增 D1 清除集合與排程重啟測試。第21階段仍 in_progress，待全部必要 CI；第22階段不得在此修正未驗收前宣告完成。

- 第21階段 f95d706 CI：3671 pass／2 fail／1 skipped；新武器公版回歸同樣兩項失敗，手機平板練習按鈕因預設無教材證據與排除未解析而停用。修正工程 fixture：提交只帶 value/unit、不帶正解 tolerance；瀏覽器使用經實際 editor 驗證的合成目錄與觀念邊界，先保留原排除儲存測試，再清除未解析排除並儲存確認版後作答。正式核准與範圍 gate 不變。保留 main 的並行戰鬥介面變更，CI 待重新驗收，未開始22。

- 第21階段 0e91ccb 與最新 a2a7d33：完整 regression、新武器 acceptance、Pages 都通過（a2a7d33 runs 46361327729/46361327734/46361327500）；Tactical browser 46361327715 剩多科儲存失敗，三題型已走完。原因為單科 fixture 使用核准證據 editor，但多科 inputs 另建無證據 editor，graphHash 不一致；多科改共用同一 test-only editor，等待展開時非同步班級清單刷新，新增 HTTP 200、confirmed、revision 1 與畫面斷言。保留全部測試與正式 gate。修正後 CI 待確認，未開第22階段。

### 第21階段｜passed（2026-11-30）
- a6c8010 回歸 46370405570、Tactical browser 46370405633、Pages 46370403637 全部成功。最新 f355310 的回歸 46370706917、Tactical browser 46370706978、新武器 46370706901、合作副本 46370707122、Pages 46370706285 全部成功；保留其他主分支戰鬥改版。

### 第22階段｜個人掌握度、弱點與間隔複習（in_progress）
- 沿用 scope binding、studyScheduler D1 私有資料與第13階段 observe；同一 terminal receipt 更新權重、計數、難度、複習與變式，不另建帳本或寫 legacy 獎勵。Beta(2,2) 先驗，effective=alpha+beta−4、confidence=effective/(effective+4)（樣本量指標非校準機率）；提示權重0.5、無獨立細項的綜合題每考點0.5/N，乘法合併。只用可信終結事件；無效／跳題不更新；既有21階段無 learning 欄位的歷史仍保留曝光及作答數，未推測其權重或回溯；正式Beta尚未開放。提示為題型通用策略，非題目專屬解析；伺服器 receipt 一次、跨裝置冪等，無正解資訊。
- 每觀念初始難度2，同建議難度的4次單觀念無提示作答形成一窗，>=75%升1、<=25%降1、其餘維持，清窗避免震盪；供應與新派發使用建議±1，無合格供應不跳級；舊待答維持，過時ready取消重新規劃。錯題至少經2次其他有效作答後優先不同結構單觀念診斷，保留第18階段語意／數字／結構去重，無法取得合法變式不偽造題目。間隔1/3/7/14天，僅到期後的獨立正確推進，錯誤重置1天，提早/提示正確不延後期限。參數為初始工程設定，24–25再校準；合成工程測試非真實答題品質。
- history 附 scope 版本個人進度：曝光/有效練習/掌握、有效樣本權重、信心、弱點、到期/變式及難度；練習區以可展開學習進度顯示，同現有樣式與人類可讀考點名。新增純模型、原子D1提示/答題/重送/範圍隔離與手機平板UI工程測試；未驗證正式來源供應狀態、未部署Render、發布鎖不變。已判定有誤的歷史作答撤銷與補償留23，不宣告22通過直至CI。

- 第22階段補強：供應端讀取 scope-bound 私有 wrongVariant 指紋，對已驗證池及模板候選提早排除相同題或相同解題結構，避免滾動去重視窗結束後重複入列／取消；派發交易再次檢查。新增超過近期視窗的工程回歸。CI待查。

### 第22階段｜passed（2026-11-30）
- e82a946 regression 46373023572、tactical 46373023554、co-op 46373023587、new weapons 46373023540、Pages 46373022879 全部通過；31ad484 regression 46374977392、tactical 46374977306、co-op 46374977366、Pages 46374976527 全部通過。

### 第23階段｜in_progress（2026-11-30）
- 私有回報依 presentation/issue 固定鍵，七種分流；只有答案、題意、顯示錯誤可由治理授權的兩名不同獨立 reviewer 憑證確認，客戶端不能提交核准。未有可信證據維持 pending，不自動寫全服 registry。明確 globalIsolation 才透過既有 G.isolate 隔離，已確認全域錯題以私有原始作答憑證精確比對修正，來源到期不等於題目錯誤。保留原始 terminal event，重播剩餘有效事件（上限512 attempts/1024 events，超過 fail closed；長歷史需分段重播驗收），同D1交易將錯誤 attempt 標 invalid、保存 correction receipt 並重算掌握度、難度、複習；每帳號分別更正，無重複獎勵。沿用 question-report-api 的題目補償鍵；Beta 無遊戲資源扣除，零修為/靈石/體力，拒絕虛構 dungeon room refund receipt。既有副本退款不改。精確個人排除限本題確認考點與已核對邊界，新的 scope revision 原子取消舊 active/ready/worker；撤銷新版本重新核對教材與教師證據，不復活舊題。新增私有刪除集合與工程測試；獨立人工審核 receipt 生產端、真實模型審核、長歷史與效能驗收留24–25，發布鎖仍關閉。

- 第23階段補強：治理授權且兩位獨立審核者確認的全域隔離在登記時立即生效，不依賴玩家輪詢；UI 僅顯示原題考點作精確排除，並提供回報排除專用撤銷與已生效排除清單。確認錯題後清除當前錯題介面。CI待驗收。

### 第23階段補強（2026-11-30，in_progress）
- f0e2418 回歸46377063471、Tactical46377063523、新武器46377063502、Pages46377062806均成功；3538861 全部6項CI成功。新增獨立審核 task/vote 接線：D1 server-only studyReviewer 授權（帳號、效期、撤銷），兩個不同已驗證帳號各提交一票，不顯示他人票或回報者私有資料；一致才能形成可信結果，全域隔離需兩票同意；分歧保留治理處理。正式審核者仍須配置真實授權，不自動建立。難度偏好須兩道不同題一致，最多偏移1級且不更改掌握度/原建議難度範圍；重複題結構私有排除，40筆有界回饋，scope版本隔離。D1 分頁 checkpoint 64筆/交易、最多4頁/請求；全域錯題 epoch 變更重播，原始事件不變，修正回執、cursor、局部模型同交易；完整前不發新題、不更新公開掌握度，下一請求繼續。新增手機/平板回報、兩獨立審核、回饋測試。尚須最新CI與長紀錄測試驗收；未部署Render。

### 第24階段｜skipped（使用者指定）
- 使用者明確要求跳過第24階段完整真人/真實搜尋與出題答題驗收；不是 passed，沒有生成任何真人樣本、核准或測試結果。第25階段仍需服務、安全、效能、成本與資料隔離驗收，26發布鎖不能因跳過而自動放行。

- 補強續：獨立審核者不得是該題回報者，新增受權限保護的審核任務列表；修正重算順序（舊無sequence事件時間順序，stage23+依sequence），重播期間拒絕過時排程，避免並行投票、排除、重送造成不一致。新增520筆隔離SQLite/D1工程長歷史重啟測試，跨請求續接、無截斷、只修正指定錯誤題。CI待確認。

### 第23階段｜passed（2026-11-30）
- f986281 全部必要 CI 成功：regression 46390436568（3697 passed/1 skipped/0 failed；520筆分段重播），tactical 46390436657，新武器 46390436557，Pages 46390435465。保留所有修正。第24階段 skipped（使用者指定）。

### 第25階段｜in_progress（2026-11-30）
- Render 唯讀：同 repo main 的 chjhsQAfighting-2 運行 c04d285（deploy dep-dc6i6lp5efls738uuvb0 live，手動，2026-11-30 07:19:44 UTC），autoDeploy=no，free、not_suspended、HTTP healthCheckPath 空；舊 stamina-battle 服務 suspended。CPU、memory、request count、p95 metrics 無資料，不能判定實際延遲/負載；本次未改設定/觸發部署。當前 main 更新較新，不能以舊正式服務代表新版驗收。
- 新增受限並行 quota/429/circuit 的 D1 fixture；SQLite 隔離備份/復原及重新套用最新 deletion fence，再清理舊備份資料，非正式 D1 Time Travel 操作。新增固定正式入口 GET、Cloudflare aggregate SELECT、既有 D1 gateway/Firestore 規則唯讀稽核工作流（無 mutation、無 paid calls、無私有資料輸出）；憑證不足或入口未證明關閉即 blocked，不能假稱通過。容器 DNS 無法查詢正式入口，改用 GitHub runner；正式備份保留及還原演練、真實 Auth lifecycle、規則人工核對及適齡/合法真人供應仍未驗證。CI 待驗收，發布鎖保持關閉。正式回滾流程：先停用 Beta、保留 storage-required/lifecycle 設定、禁止舊備份復活已刪除帳號，隔離還原後重套最新 fence 並重新驗證再服務；禁止未經核准對正式庫執行還原。

### 第25階段｜blocked（2026-11-30）
- 70bf530 完整回歸 46392689583：3705 passed / 0 failed / 1 skipped；新增並行配額、429熔斷、隔離SQLite還原、唯讀稽核單元測試均通過。Tactical 46392689538、Pages 46392688095 通過；新武器 46392689546 於本次初查尚有1個 balance job 執行中。
- 正式唯讀稽核 46392689316：實際 GET 正式服務 Beta status 為 404 且 JSON 確認關閉；Cloudflare D1 固定 SELECT 成功，A/BD/C Beta documents 均0。Gateway URL、service token、Firebase A service account 在 GitHub Actions runner 中均未配置，gateway 與 Firestore rules unavailable，exit 2 為正確 fail-closed，不將其改成成功。Runner backend 預設並非 Render 實際配置；新稽核明確分隔兩者並輸出非敏感 blocker、跨讀取計數一致性、合法供應缺口。未使用正式付費模型、未修改正式資料或 Render。
- 第26階段 release locked（未發布）：正式 D1 為空，無合法已核准供應的證據；仍需以現有秘密管理配置 CI 專用審核憑證（D1_WORKER_URL、D1_SERVICE_TOKEN、FIREBASE_A_SERVICE_ACCOUNT_JSON；不在聊天/程式碼/日誌分享值），核對現行規則、Auth lifecycle、實際 runtime、備份保留及隔離還原、真實模型適齡與合法供應及負載。不得以跳過24豁免。新增 eventual production guard：D1 backend、sticky storage/lifecycle、HTTPS gateway、有效長度 token、正確 Firebase A service account 形狀；不可越過硬鎖，不改開發預覽及獨立資料清理。不部署Render，不開放Beta。最新補強CI待驗收。

- 最新並行戰鬥整合 c289bdf 的回歸 46393574247 出現8項舊 tactical wheel 測試失敗（已移除 detail marker／改用共用兩武器 station、舊 fixture 缺少 mode adapter）。依現行 PvP/PvE 共用介面更新測試，保留伺服器權威、槽位與技能選擇驗收；補回 modern inner rail 金身蓄勢強化視覺及減少動態效果；非重做戰鬥功能。新 CI 待驗收。

### 第25階段正式阻塞追蹤（2026-11-30）
- 8841e47 regression 46394332669：3708 passed / 0 failed / 1 skipped；Tactical 46394332886 與新武器 46394332769 失敗源於 scripts/test-tactical-browser.cjs 重複宣告 hero；後續 f6fafc8 已將該測試改用 duelHero/duelTarget，保留其共享戰鬥及跨瀏覽器更新，待最新 CI。fc598a3 稽核 46393984835 仍因缺 gateway/Firebase runner secrets blocked，正式入口仍關閉、Cloudflare aggregate read confirmed，無正式寫入。
- 實際檢查 curriculum-data/human-reference-provenance.json：approvals=[]；不能把現有真人題候選或教材證據等同合法核准。沿用 stage19 派發 registry 驗證，抽取共用唯讀 evidence verifier，新增正式 Cloudflare A shared registry 供應稽核（最多256題、固定 SELECT、hash 綁定、到期、撤回、獨立審核及 rights/source 複核；不查私有 collection、不輸出題文/答案/證據 ID、不寫入）。即使 registry evidence confirmed 仍不等同完整個人 scope、合法參考快取、適齡模型、效能或發布驗收。未建立真人核准、未啟用模型、未部署 Render，24 skipped、25 blocked、26 release lock=false。CI 待查。

- f6fafc8 Tactical 46395266348 已成功（重複宣告已修正），co-op 46395266241、Pages 46395264646 通過；regression 46395266317 的 stage21 跨裝置 next 偶發 queue-idempotency-conflict：D1 非快照多次讀取可在 CAS 前遇到舊 work 與新 receipt。新增只讀版本驗證，僅在實際版本變動時重試 domain error / read-only return，真實冪等衝突仍拒絕；維持原寫入CAS。新增雙 D1Store 確定性插入並行 dispatch 測試（合成資料），CI待查。

### 第25階段｜工程續接與正式阻塞（2026-11-30）
- 1d5ac70 regression 46396223796（3711 passed / 0 failed / 1 skipped，確定性跨裝置 race test 成功）、Tactical 46396223707、新武器 46396223753、Pages 46396223155 全部通過。544d43a 新武器 46397637159、Tactical 46397637176、Pages 46397635150 成功；regression 46397637348 在 module-versions 預檢失敗，未執行 tests。依最新 Git tree 3c774ba 同步過期 blob 指紋：cultivation/manual-loadout-view.js、cultivation/manual-training-page.js、styles/manual-training-layout.css，不改武器收藏程式。
- 不重跑已知缺秘密的正式稽核 46395901764。正式核准題0、repo human approvals 0，既有教材 catalog 不等於獨立 TOC/leaf 證據。實查 scope editor、inputs 預設 resolveEvidence 回空，study service modelAuthorize 預設 false，仍無受信任教材證據/模型授權的正式注入，不能因已有模板而開放。保持原有 fail-closed。
- 重用六個原生參數化模板及現有高中教材 catalog preview，新增離線審核候選工具（blind/custodian 分離，sampleHash，課綱候選標記不確定，無真人來源宣稱、不寫核准、不調模型、不操作正式 D1）。僅為待審候選準備，不是第24階段真人端到端測試，不是獨立盲解結果。執行 node scripts/prepare-adaptive-beta-template-review.cjs blind|custodian <batch-id>；batch-id 由持有者保密，不共享 custodian 檔/seed；樣本仍須既有驗證、合法權利和治理程序，不得以 sampleHash 代替 approval hash。
- 正式下一步：配置 CI gateway URL/token 及 Firebase A 稽核服務帳號（勿在聊天或日誌公開），配置真實已授權 TOC/邊界證據與適齡模型權限、獨立審核及權利憑證，再接正式受信任 repo/authorization；確認備份保留、實際 lifecycle、效能與服務版本。第24 skipped、第25 blocked、第26 release locked。此次不部署 Render、不修改正式資料、不重跑正式稽核。新增工程 CI 待確認。


### 第25階段｜正式受信任接線（2026-11-30）
- 基準 74c86d1：4 workflows、21 checks 全數成功（46395901764 缺憑證正式稽核保留，不重跑）。
- 新增 D1 A server-only 受信任匯入與教材證據讀取，外部 Ed25519 簽署原始 envelope，教材 TOC/leaf 繼續由現有 curriculum/knowledge 檢驗；缺失、撤回或無效證據不確認。scope editor、inputs、study 使用同一正式 resolver。
- 獨立審核候選進隔離 registry key，不是供應題；只有另行簽署的正式 supply packet 與既有 policy、candidate、三項獨立審核、治理及 rights/reference/source 驗證一致才能建立 canonical head；不生成任何人工核准，不覆蓋已存在的題。模型僅 Gemini，獨立適齡/隱私/合約收據及明確環境授權前拒絕。
- 本輪僅工程與合成 fixture，不匯入任何真實文件/核准、不配置信任金鑰、不呼叫模型、不部署 Render；新增 CI 待查。未完成真實授權來源、候選獨立審核、實際模型設定、正式資料權限/備份/生命週期及24–25驗收；第26階段發布鎖不變。

- 第一輪 e0a5298 regression 46410314039 與 Pages 46410312614 成功；其他 CI 查核中。後續加強原始證據保存授權、精確供應權利欄位、單題權利原子撤回與正向/負向合成匯入測試。無真實核准、資料或憑證寫入；正式 release lock 不變。


### 第25階段｜來源級合法證據接線（2026-11-30）
- 最新 4ad272d：24 checks，20 success / 4 failure。regression 46419007515、candidate-regression 46419007786 同一舊繪製標記斷言失敗；核實光圈仍在 actors / HP 前，測試改用實際繪製區塊。shared-hud 46419007526 兩瀏覽器選項新增狀態文字導致舊整顆按鈕 regex 失敗，改以實際 option content 選取；WebKit 動畫驗收保留四格路徑與三個中間格，改以實際非整數影格而非固定更新頻率判定。新CI待查。
- 新增外部簽署 reference-catalog、reference-access、source-withdraw；沿用單題原始來源、答案、作者、權利、語意審核及固定代碼 pattern，原始文件另須合法保存及隱私確認。原子寫入 canonical source / patternReview / patternSemantic / reference 與 catalog；snapshotHash 與現有 cache 相同；撤回來源使快取與既有供應的 dispatch 失效。移除 catalog 的 reference 永久撤回，不允許重播復活。正式 study 使用簽署來源讀取，停用時不 fallback；只允許獨立來源 cache，不因 cache 啟用而允許 Google Grounding。未匯入真實資料、未呼叫模型、未部署 Render、未重跑缺憑證稽核。第24/25正式驗收與26 release lock 維持阻塞。

- 補強正式 signed study-supply：僅抽象 scheduler descriptor，禁止題文及額外欄位；scope/graph/revision 綁定，未簽署不 fallback。dispatch 和唯讀 supply audit 對新來源另查 catalog head / patternReview / patternSemantic / snapshot hash；撤回、過期、指紋變更拒絕。新增合成整合測試（簽署匯入、dry run、權利不足、Grounding、語意 hash、快取、撤回、重播、descriptor 範圍）。

- 291eccc regression 46421163412 成功；shared-hud Chromium 仍在 PvP 舊 data-continue 等待失敗（新 UI 已逐題批改），修正為明確答對 verdict + 下一題/返回戰場，維持兩題真實作答。ef44e78 regression 46421516228 成功。來源撤回補上 bounded source→catalog index（每來源最多32份），原子停用 affected catalog 並移除目前 D1 signed packet 原文，未受影響來源須取得新簽章 catalog；不修改玩家成績。正式備份/歷史資料保留清除仍需另行授權稽核。最新CI待查。


### 第25階段｜正式派發簽章及交易一致性（2026-11-30）
- 基準 b3a99c7 regression 46422179333、Tactical 46422179433、co-op 46422179239、Chromium shared-hud 通過；WebKit 46422181818 在暫停副本時鐘後等待武器槽逾時。測試保持伺服器權威，暫停時持續推送同 revision 真實房間快照至 UI 收到，不注入瀏覽器狀態、不跳過武器選擇。新 CI 待查。
- 新增 production strict signed verifier：canonical question / rights / policy 不是信任來源，需每次核對 Ed25519 policy、candidate、supply envelope 與既有治理，所有參考須重新核對簽署 access/catalog、canonical reference/source/review/semantic，且持久撤回收據不得存在。新的 policy/supply 匯入保存簽署封包；匯入也使用同一 strict verifier。正式 queue / worker 共用 verifier，ready→dispatch→resume→hint→answer 皆驗證，供應選擇讀取也拒絕未簽署。教材證據改由 queue 的同一 D1 transaction 讀取；scope/教師/來源撤回錯誤轉入現有失效流程。舊開發 fixture 不受正式嚴格模式影響。
- 合成測試覆蓋簽章竄改、權利修改、缺少 policy、撤回後 canonical 回復仍拒絕；未匯入真實資料、不呼叫模型、不重跑正式缺憑證稽核、不部署 Render。24/25 真實驗收尚未完成，26 硬鎖不變。

- 正式 reviewer 權限由獨立簽署 study-reviewer 收據取代未簽署 allowlist，綁定使用者 hash、隱私與獨立性；共同審核重查兩份原始權限指紋，撤回後不可發布。正式 reviewer 不可查看本人已派發題目，不回傳回報人/敘述；開啟題目須再驗證合法供應。政策允許獨立簽署高版本緊急撤回。來源原文匯入加上既有保守 PII screen。正式唯讀稽核改用同一簽章驗證器，缺 key 明確 blocked，不重跑已知缺憑證工作流。
- 擴充隔離 SQLite 整合測試：簽署教材→來源→候選→治理→正式 queue→派發→跨帳號拒絕→reviewer 授權/撤回→派發交易中來源撤回→未完成題目 invalid 無答案或有效計數→刪除使用者隔離；無真實核准或付費呼叫。CI待驗收。

- 12c4e27 regression 46424061843 成功：3741 passed / 0 failed / 1 skipped；Chromium/WebKit shared-hud 46424061885、co-op、Pages 成功。111344e 的完整簽署來源→實際 D1 queue→跨帳號與 reviewer 隔離→撤回競態→失效及清除整合測試（ok 197）已成功；整體 regression 46424794921 因並行戰鬥更新將 actor filter 從 R.alive 改 A.visibleActor，4 個舊渲染順序字串斷言失敗（3739 pass / 4 fail / 1 skipped）。已核實 actor/HP 繪製仍在 guardian、seal、threat、target overlay 後；更新四項斷言以現行 actor pass 為準，不刪除驗收。
- 注意：修改稽核腳本意外由既有 push path 規則排入正式唯讀稽核 46424794844（非手動 rerun，工具無取消能力，已完成 exit 2）。實查仍 closed-confirmed、empty-registry、gateway/Firebase credentials missing、paidCalls=0、productionWrites=0、releaseApproved=false。不得當作驗收通過。將該正式 workflow 改為 workflow_dispatch only，保留全部驗收，新增獨立公鑰 repo variable 接線；後續普通工程 commit 不再自動打正式服務。只有在具備完整憑證、獨立證據並明確授權後才啟動。第24/25仍 blocked，26硬鎖不變，未部署Render。

- 12c4e27 最終 6 workflows / 24 checks 全成功。81bbf95 完整 regression 46425196267 成功（3743 passed / 0 failed / 1 skipped；完整 signed lifecycle 再次通過）、Pages 成功；正式稽核不再自動觸發。並行 a5b93da WebKit shared-hud 46424590690 在固定低血量首領案例等待勝利 UI 逾時；原測試暫停計時器但 /clock 仍可推進 AI。僅對既有確定性四格與低血量首領 fixture 凍結 world（其他真實 AI/時鐘/警告驗收不變），等待實際 hero motion idle、明確選取 wind-slash、檢查真實 skill API response 及伺服器勝利後再等待雙人 UI；未修改正式遊戲程式，不跳過勝利、獎勵或跨裝置驗收。最新 cross-browser CI 待查。

### 第24–26階段｜最後工程門檻（2026-11-30）
- b2a3eab shared browser 46425901718 / co-op 46425901695 / tactical 46425901882 成功；後續 main 544f327 4 workflows / 21 checks 全成功，regression 46435485153：3750 pass / 0 fail / 1 skipped，signed lifecycle 再次通過。保留後續 Lite-only 更新。
- 補強兩個正式接線缺口：教師指定 scope 使用正式 D1 A 的同一派發交易讀取 membership/assignment/version/teacher；撤回及離班等轉現有 invalid 路徑。正式 Beta worker 使用獨立 ADAPTIVE_BETA_GEMINI_API_KEY，固定 Lite allowlist，不使用一般遊戲 GEMINI_API_KEY(S)，signed model receipt 新增 credentialHash 綁定獨立 key；正式 production gate 另檢查明確 registry flag 及 Ed25519 公鑰。新增隔離測試，CI待驗收。未設定 key、未呼叫模型、未跑正式稽核、未部署 Render。
- 第24仍 skipped（使用者指定），真人搜尋、出題、獨立驗題及實際答題不能記 passed；25仍 blocked：正式 D1/Gateway/Firebase 權限與實際 runtime、合法獨立簽署教材/來源/供應、適齡模型合約/實際帳戶及限額、正式備份保留與隔離恢復、實際性能及成本、人工驗收均未通過；26 hard lock=false。管理者依 release checklist 分項驗收，不得以 CI 取代。

- 4df331c regression 46445875339 成功：3753 pass / 0 fail / 1 skipped；新增教師 transaction、隔離 Lite key、正式 trust guard 測試皆通過。Pages 46445873829 通過；其餘 CI 初查尚執行中。再補強專用 key 不得等於任何一般遊戲 key、執行期間換 key 不得沿用舊 router、正式未配置專用 key 時禁止匯入未綁定 model 授權。正式 gate 不變。新增 docs/adaptive-learning-engine-release-checklist.md，區分程式驗收、正式憑證、合法證據、人工驗收；24 skipped 不變，25 blocked，26 release locked。沒有重跑正式稽核或部署 Render。

### 搶先體驗（使用者允許先公開，2026-11-30）
- 25919c6 四個 workflow、21 checks 全部成功。使用者同意先將尚未公開的專案內 Beta 介面開放；正式派發硬鎖不變。新增獨立登入後 catalog-preview 狀態與只讀 scope-editor 三項 action，僅可瀏覽教材、查看觀念、暫時勾選，不讀取正式證據/個人資料、不寫入、不呼叫 AI；正式 status、study、scope-inputs 及保存仍封鎖。可用 ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW=0 緊急關閉。新增 server 與 browser 合成測試；CI 待查。未修改 repo 可見性、未部署 Render、未重跑正式稽核；24 skipped、25 blocked、26正式發布 locked。

### 完整開發測試版（使用者明確授權，2026-11-30）
- 最新基準 80f0722：5 workflows / 22 checks 全成功。依使用者要求解除整體發布硬鎖，production 預設啟用完整登入後 Beta；ADAPTIVE_LEARNING_ENGINE_BETA=0 可退回唯讀目錄，另設 PREVIEW=0 可全部隱藏。這不是正式驗收通過。保留 D1 A、sticky storage、lifecycle、身分、教師權限、獨立 signed source/curriculum/supply/rights/model、審核、配額及撤回；缺憑證／合法證據只限制該功能，不隱藏整體入口，不生成假核准。新增設定訊息、實際 worker preparation 狀態。私人照片與複雜文字外送仍須另行適齡／隱私授權；無正式資料或模型呼叫。本輪不部署 Render，不觸發正式稽核；24 skipped、25正式驗收 blocked、26僅開發測試開放、正式驗收未批准。CI待確認。

- 前端同步完整開發測試版：登入後設定提示（無秘密）、個別儲存錯誤、待核准/供應不足/容量/品質狀態提示，保留原有題型與學習進度 UI；補上多科範圍的自適應練習入口，使用同一 scope revision/作答服務。新增正式模式隔離瀏覽器 fixture，不呼叫真實模型或存正式資料。CI待查。

### 學習品質調查（2026-12-01）
兩種模式各自評分五項，沿用管理員問題回報的身分、速率限制、重試冪等與管理頁；伺服器只接受固定五項 1–5 評分，不收集題目、作答內容、診斷或自由文字。分類為自適應品質調查及專注品質調查。舊回報功能不變。先前 f9808c7 四項 CI 已全數成功。

- 出題模式選單新增自適應練習（Beta）選項，移除選單下方入口；選取時開啟獨立引擎，返回時保留原有專注／綜合／題庫設定，不把新模式寫入不支援的舊派發器。兩種品質調查各以目前裝置的登入帳號分開累計：第10題首次、每次送出或略過後再30題；僅確定完成的有效作答，排除跳題、撤回、重複回執。送至現行管理員問題回報介面，固定五項評分，無題目或作答文字。未部署 Render。CI待確認。

### 第四種出題模式（2026-12-01）
第一階段：持久化玩家 mode 與已擁有 scope ID，交易檢查 owner、head/revision、刪除 fence。取題使用當前 head，草稿仍不能派發。自適應有效答對以同一終結 receipt/D1 交易給予基礎修為（80 前 +1，80 起 +2）與既有基礎靈石，重送不再發放；答錯暫不扣資源，未接高階加成、錯題獎勵追回、戰鬥回合。戰鬥 scope snapshot 對 adaptive 明確拒絕，不退化為隨機出題。未部署 Render。CI 待確認。

- 前端單科／多科可明確啟用為遊戲出題模式；模式保存在玩家設定、scope 最新版本由伺服器核對。正常修行頁掛載同一已驗證作答流程，顯示基礎獎勵；不進舊出題 buffer、不將已選模式無聲降級。試煉/副本尚未完成回合綁定，暫顯示原因，需切換其他模式。CI 待查。

- 新增跨裝置同一答題回執並行結算的基礎獎勵測試，與修行頁模式載入、有效作答及卸載的瀏覽器 fixture；修正 activation 後舊範圍 baseline、同帳號獎勵 UI 刷新及登出卸載。尚未完成戰鬥模式回合接線，不宣稱已通過全部 CI。

- ac37cc2 回歸發現 13 項 VM 舊專注延伸流程缺少模組 import 與一項範圍 footer 既有斷言，已改為明確 game mode adapter 的可選清理 hook（舊流程無此 adapter 時無副作用），保留舊摘要並另加自適應提示。沒有刪除測試。新 CI 待確認。

### 遊戲模式整合續接（2026-12-01）
- 基準 e7e8663 已有跨裝置模式/範圍保存及修行基礎獎勵交易；21 checks 成功，mobile-battle 失敗在修行領題 fixture 的 JSON Content-Type。補明確 header，保留原測試。
- 新增內部 gameBinding：選題只允許戰場現有單選格式；同一 owner/scope 只保留一份 active，轉換場景重新綁定，舊畫面不能結算；戰鬥結算可在 A 同一交易使用既有簽署驗證、學習 ledger，不再發修行基礎獎勵。普通 study API 無法傳入 game transaction；尚待接上實際戰場及副本，不宣稱已完成。CI待查。

- 修行進階結算重用元嬰修為、武器精通/頓悟與 solo 任務計數，與既有終結 receipt 同一 D1 交易；新增共享頓悟跨裝置重送及切換其他模式不給獎勵測試。同步瀏覽器 fixture 的 JSON header 行為及 active HTTP 200、scope id/revision 斷言。保留 gameBinding 的戰鬥隔離，不以此宣稱試煉／副本已接通；未實作錯題獎勵追回。未呼叫模型、未改正式資料、不部署 Render；新 CI 待查。

- 自適應修為使用現有 RealmGate 與同一 A 交易中的武器副本通關資料，避免第四模式繞過境界突破條件；未解鎖的額外修為進既有 reserve。新增 79→80 門檻並行作答測試，確認不重複累計；CI 待驗收。未部署 Render。

- 遊戲後端：問道試煉/PvE 及多人副本使用已確認 scope 與同一簽署 queue；先支援 2–4 選項單選，其他題型保留修行。原遊戲 A 交易結算 Beta ledger 和既有獎勵，副本 C 沿用 A 序號領體力；回報走獨立 Beta 治理，不呼叫舊付費審核。共同 PvP 與其他未接線玩法維持明確拒絕，不悄悄降級。前端與 CI 待驗收。

- 前端問道試煉依已保存自適應模式使用伺服器單題戰鬥介面；副本不預取多個綁定題。兩者作答完成納入既有自適應品質調查，保留解析及回報，暫不使用未授權的舊 AI 助手／舊訂正獎勵。CI待驗收。

- 關閉副本自適應背景綁題（只在玩家實際領題時綁定），失效題可重新領取；新增實際副本 API + D1 學習交易 + C 領體力的跨帳號、重送測試。修正修行瀏覽器 fixture 離開範圍設定時殘留遮罩。CI 待確認，未部署 Render。

- 舊 PvE 專注/綜合/題庫仍走共享單人庫；更新原有靜態路由斷言以驗證新增自適應分支且保留舊路由，未移除測試。另新增實際 PvE 發題、作答、獎勵與跨帳號重送測試。CI 待驗收。
