# 自適應學習引擎 Beta — V1 資料與維運契約

## 邊界與部署前檢查
- Beta 資料只在 D1 namespace A 的 adaptiveEngineBetaV1_* 集合，與 legacy users、focusedUnits、stats.adaptiveLearningV1 分開。禁止在 Firestore A/BD/C 建立同名前綴的可信 Beta 資料。通用 D1 browser API 禁止任何 adaptiveEngineBeta 前綴，即使 admin。後端才可使用 service credential；不得把 credential 交給前端。
- Firestore A 實際 Rules 不在 repo，未宣稱正式 Rules 安全；不新增會覆蓋其他功能的完整 Rules。正式管理員需以實際部署權限檢查 reserved collections 不存在、客戶端不可讀寫、Admin SDK 權限受限。若要以 Firestore 儲存 Beta，必須另行設計及驗收，禁止 fallback。
- 在任何正式 Beta 持久寫入之前，確認 GAME_DATA_BACKEND=d1、D1 Worker namespace A、服務端身份驗證、完整回歸與 ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED=1；保留該 sticky 設定與 D1 憑證至全部資料安全移除。正式 release 另由第 26 階段控制。當前沒有正式個人資料寫入路由。
- 未啟用前的 Firestore-only 部署沒有 Beta 資料，無須建立新資料庫；若已要求 D1 但缺憑證，不得回報清除成功。D1 中所有個人集合需納入 PRIVATE_COLLECTIONS；新增版本前同步清除、授權與索引測試。

## 版本與遷移
V1 為初始獨立集合，不需要搬移 legacy 或 DDL。舊題僅可透過 fromLegacyQuestion 轉為 pending candidate；原資料不變，禁止複製 approval、答案曝光。未來 V2 採新集合、明確轉換、逐筆核對 schema/owner/版本與引用；先在隔離資料庫測 dry-run、寫入、重送、壞資料拒絕及回滾。不得就地覆蓋未知版本或讓轉換自行核准題目。
原有 Firestore→D1 遷移維持完整 path 對帳，reserved Beta 來源必須停機人工稽核，不可透過 legacy CLI 或 admin migration 匯入；切勿為通過對帳而刪除 Beta 資料。已持久化後不得重新執行舊全量 Firestore 覆寫或將 D1 資料倒回 legacy。

## 帳號清除與保留
本人清除 endpoint 先驗證 A token 及綁定帳號近期認證，不接受 owner payload；建立交易 fence，再以 ownerId 分頁刪除 7 個個人集合，全部掃描完成才標示 complete；STORAGE_REQUIRED=1 時，D1 browser API 交易必須驗證 complete fence 才能刪除 canonical user。每批 50，滿批表示仍需重試；客戶端確認 complete 後才進入既有角色與 Auth 刪除。網路錯誤、權限或資料庫錯誤可重試，不報成功。其他玩家及合法抽象共用題型不刪除；共用資料不得保存個人資訊。fence 雜湊鍵屬假名化安全 metadata，保留以阻止延遲寫入；沒有原始 UID/內容/答案。未完成 Auth 刪除的帳號可重試清除但不可繼續 Beta 寫入。正式上線前須確認備份/日誌保留期限、fence 回收條件與帳號刪除涵蓋全部新資料版本，補上直接 Firebase Auth 刪除及外部管理工具的生命週期清除 hook（或等效經驗證的受控刪除與對帳機制）；備份恢復後先重放刪除 fence，不得復活已刪資料。

## 回滾演練
1. 關閉 ADAPTIVE_LEARNING_ENGINE_BETA，保留 schema 及清除 endpoint；停止未來 worker、等 lease 失效。不改 legacy sourceMode、學習足跡、獎勵。
2. 保留私有且加密的 D1 備份（僅管理服務可取；不提交 Git），記錄 schema/版本、集合計數、合法保留期限。真實備份與恢復只能經部署授權執行，本階段不觸碰正式資料。
3. 如需 rollback legacy backend，維持 STORAGE_REQUIRED=1 與同一 D1 gateway，Beta 新寫入拒絕，但原 D1 清除仍可執行。切勿把 D1 帳號資料直接切回過時 Firestore；既有遊戲資料回滾依 docs/cloudflare-d1-setup.md，Beta 不授權整站資料遷移。
4. 回到 D1 時核對原資料、已刪帳號 fence、scope revision、schema、其他帳號資料與 legacy 不變，再依正式 release gate 開放。CI fixture 演練採 SQLite D1 adapter，正式部署演練另須核實。不得藉由還原將已刪帳號復活。

## 外部帳號生命週期與保留補充
- ADAPTIVE_LEARNING_ENGINE_LIFECYCLE_ENABLED=1、STORAGE_REQUIRED=1 才運作；關閉 Beta 或 legacy rollback 不影響清除。維護期間暫停，恢復後從 D1 durable checkpoint 續跑。10 分鐘租約避免多實例同時掃描；每分鐘一個 bounded page。Firebase A Admin getUser 只有明確 auth/user-not-found 才視為外部刪除；禁用、權限錯誤、暫時斷線或限流不可視為刪除。現有 fence 是已開始清除的證據，即使 Auth 尚存亦重掃其私有資料。
- 使用專用測試帳號及隔離 D1 演練：從 Auth 刪除測試帳號（不走遊戲 UI），等待完整掃描並核對七個集合及他人資料；停止服務再啟動驗證 checkpoint；故障注入驗證不誤刪；不得以正式玩家作測試。不允許以直接刪 canonical user 推論 Auth 已刪。外部管理工具若直接刪 Auth，對帳會處理；若只刪 legacy profile 而不刪 Auth，需由原有帳號維運流程完成，不自動推斷應刪除仍有效帳號。
- 保留策略：學習範圍、作答、掌握度、回報保留至玩家清除或合法保留期限；尚未引入個人照片或原始上傳暫存。暫定 terminal job/queue 30 天上限，須在第 19 階段設計並驗收過期、引用、冪等 tombstone，當前尚未啟用 TTL。共同來源依授權與撤回規則，第 12 階段實作；不得包含個資。備份暫定最長 30 天、實際服務方案與法規須正式核對，不宣稱已設定。
- 刪除 fence 僅儲存 hashed key、schemaVersion、blocked、complete。雜湊仍屬假名化資料；暫不自動刪除，因無法在缺乏備份/重放證據時安全決定回收時間。正式驗收需證明備份最大年齡、所有寫入重新驗證、工作最大有效期、UID 不重用，再制定回收條件並記錄。不得任意清除 fence。對帳 checkpoint 不儲存原始 UID（cursor 為文件雜湊鍵）。
- 恢復時保持 maintenance，保留或重放較新的 fence，先執行完整對帳及核對刪除者資料為零，再解除維護。SQLite 測試模擬還原刪除前私有文件但保留較新 fence，證明禁止存取並重新清除；不代表正式 D1 備份已還原。若無可驗證的較新 fence 備份，不得開放恢復後的 Beta。

## 唯讀部署診斷（第 2B）
在已獲授權的正確後端部署/隔離環境、已具備現有服務端憑證時執行：
```bash
node scripts/audit-adaptive-beta-deployment.cjs --read-only
```
不新增或改變正式帳務、部署、規則或資料。CLI 讀取 Firebase Rules API 的 default Firestore release 與 ruleset（官方 API：https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases/get 與 https://firebase.google.com/docs/reference/rules/rest/v1/projects.rulesets/get），只回報規則 SHA-256、保留前綴集合數。D1 僅送固定 aggregate SELECT（不取得任何玩家記錄內容），先確認無 token 得 401 再進行已授權查詢。拒絕重導向與非 HTTPS，禁止將 API 憑證或規則原文貼到聊天/GitHub。缺權限或不可連線回報 unavailable；readOnlyChecksPassed 僅為有限探測成功，不代表 Firestore 規則語意完整安全（需檢查重疊 allow）、實際 Auth 刪除、回滾或正式備份保留已通過，stage2Approval 永遠 false。需另外在隔離帳號及 D1 資料庫完成具證據的測試。Render 查核目前對應服務 suspended 且為 stamina-battle，不能用其作 main 驗收；勿為繼續開發自行恢復帳務或改分支。

### 指定 Render 服務的接續方式
使用者已指定 chjhsqafighting-2 為現有後端；目前 connector 回傳清單不含此服務，不應將 chjhsQAlegend 視為其替代。請由 Render Dashboard 開啟指定服務，取得服務 URL 或 srv- ID，確認正確工作區與授權連線，核對部署 commit SHA。在可用且獲授權的 shell 中執行上述唯讀 CLI（若部署尚未包含此檔，勿擅自為驗收觸發部署或改設定）。只需提供無憑證的 JSON 報告與 commit SHA，禁止提供 API key、Firebase 私鑰、D1 token。若方案不支援 shell，可使用具同等合法憑證與隔離環境的維運端執行；不建立公開診斷端點、不將密鑰移入 GitHub。正式規則語意與隔離刪除/還原另需驗證，程式 CI 全綠不代表正式部署驗收已完成。

### 指定服務 ID 的查核結果（2026-11-28）
正確服務 ID 已取得：srv-dbvai3rl550s7397ic9g，指定部署 dep-dc5ee48u01pc738fad3g。現有 Render 連線三項直接查詢均 404，不需重複提供 ID。請先確認 Render 連線帳號及可存取工作區，或以有權限的服務 shell 執行現有唯讀診斷。不得將 404 當作部署停機證據，不得用舊服務替代。無可用 shell 時保留阻塞，不新增公開診斷 API、不傳送私鑰，不改正式部署。只讀報告不等同隔離演練驗收。

### Render 連線已恢復（2026-11-29）
指定服務可讀，repo 與 main 分支核對一致；live 部署 917be25（第 1 階段），自動部署關閉、Free 方案。第 2 階段 CLI 尚未部署。先取得另行部署授權或獨立測試環境，保持 Beta 關閉；不因唯讀查核自行部署或升級方案。現有連線不支援直接執行遠端 shell，部署完成後亦須有合法執行環境及實際證據。避免重新詢問服務識別資訊。正式資料不可作破壞性測試；隔離演練與 Rules 語意查核仍不可省略。


### 驗收順序修訂（2026-11-29）
使用者取消本輪 Render 部署；第 2B 程式驗收與正式部署驗收拆開，第 25 階段補做正式部署 SHA、唯讀診斷、Rules 語意、D1 實際權限、獨立測試帳號外部刪除、實際備份還原、保留期限與 fence 回收證據。以上全部仍未驗證，任何一項未完成均禁止第 26 階段公開 Beta。不觸發 Render 部署、不改正式環境、方案及玩家資料。第 3 階段真實搜尋須在獨立開發環境 opt-in 驗證；不把搜尋憑證加入 repo 或輸出至聊天。


### 第 3B 真實網路驗收（獨立 CI）
在 GitHub Actions 的 Adaptive Beta live network diagnostics 工作流程執行公開文件診斷和 Brave 真實搜尋診斷。若需搜尋憑證，使用者自行於 GitHub repository Settings → Secrets and variables → Actions 設定 `BRAVE_SEARCH_API_KEY`（不要貼到聊天、repo、日誌）；或於獨立開發環境以既有安全憑證執行 CLI。此操作不需 Render 部署、不改正式玩家資料。工作流程只讀，單次搜尋可能消耗 provider 配額；無 key 不送出搜尋。固定來源成功僅證明擷取傳輸，不能代替搜尋到的來源、版權/真人審核。工作流程缺憑證或網路錯誤時需保留 blocked 證據，不要刪除或放寬安全測試。正式網路及部署驗收在第 25 階段仍必須重做。


### 第 3B 實測紀錄（2026-11-29）
真實診斷 46166636064：RFC 9309 25265 bytes 與 SHA-256 驗證成功；國教院自然科學課綱 PDF too-large，Brave search-provider-unconfigured。保留 4 MiB 上限及原來源，追加官方綜高數學課綱 PDF 和課綱索引 HTML，索引成功不能替代 PDF 或搜尋成功；所有內容只做傳輸診斷，不保存/交給模型。僅在隔離測試配置合法 GitHub secret BRAVE_SEARCH_API_KEY 後重跑。不部署 Render、不調整正式環境、不以 3A 全綠替代 3B 真實搜尋驗收。


### 第 3B 真實教育文件擷取驗收更新（2026-11-29）
46219712331 public-document 成功：綜高數學課綱 PDF 817386 bytes、課綱索引 HTML 67228 bytes、RFC 9309 25265 bytes，實際 SHA-256 與 URL/時間詳見進度文件；原超限 PDF 仍拒絕，未放寬安全政策。這是傳輸驗收，不是搜尋、教材解析或授權審核。brave-provider 仍 search-provider-unconfigured，未成功搜尋。請於 GitHub Actions Secrets 安全配置合法 BRAVE_SEARCH_API_KEY 後手動 Run workflow，先確認搜尋及其候選擷取結果；不需 Render 部署。正式驗收仍延至第 25 階段。


### V1.2 現行搜尋驗收（優先於上述 Brave 歷史操作）
Brave 不再是必要依賴，整卷下載不再為驗收前提。既有工作流程僅保留可選歷史傳輸診斷，勿因其缺 key 要求重新配置。標準 Gemini Developer API 的年齡限制及 Google Search Grounding 的分析/共享限制與本案用途不符；未取得明確適用合約前不呼叫該服務作此用途。Google Grounding 結果及衍生資料不得進入共用快取、出題提示或題庫。需另行核對適齡服務與可合法分析、共享的來源，才可接入並實測；目前第 3B blocked，不能以 fixture、聊天搜尋或舊傳輸診斷取代。保持正式 Beta 關閉，不部署 Render。


### V1.2 開放教材診斷
新的 Adaptive Beta open education live diagnostic 不需任何 secret，僅對固定 Wikimedia API 發送公共教材詞，使用具聯絡連結的 User-Agent、序列限額與錯誤即停。手動執行時 ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH=1 node scripts/test-adaptive-beta-wikimedia-live.cjs --live。禁止輸出原文、寫入題庫或視 keyword signal 為來源權利/真人核准。後續需驗證適用授權及署名、修改標示、同方式分享要求（如適用）、撤回與安全。既有 Brave 歷史診斷不再必要；Tavily/OpenAI 目前僅候選，不需使用者傳任何密鑰至聊天。不部署 Render。


### 開放教材真實診斷結果
2026-11-29 的 run 46228047851 已通過：中文公開查詢 367ms，取得頁 30944 revision 139541 section 7 的 13,560 bytes；共 7 次請求，不需 key。具體結果與 SHA-256 見進度文件。成功僅限 discovery/章節讀取，stage3Approval=false。網站公開不代表每題權利與人類命題已核實，保持既有 gate；不以英文程式設計結果代替台灣高中範圍。後續優先補充不同科目與精確單題證據，適齡 AI 仍未驗證，不要求整卷下載、不部署 Render。


### 三科真實個別例題診斷
Adaptive Beta individual example live diagnostic，單科命令 ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH=1 node scripts/test-adaptive-beta-individual-example-live.cjs --live plane-dot-zh（或 gravity-zh、kinetics-en、kinetics-zh）。只讀、無金鑰、無玩家資料，最大8請求，結果只含候選定位/hash/站點權利訊號；無個別合法題就 exit 2，stage3Approval 永遠 false。人工證據必須核對原始作者、答案、課綱、來源權利與共享條件，不能由診斷自動核准。適齡 AI 需確認實際帳戶及合法設定，store:false 不替代 ZDR。不部署 Render。


### 適齡 AI 候選隔離診斷
Adaptive Beta isolated synthetic AI diagnostic 只可手動 Run workflow，管理員先確認隔離帳戶合法使用、預算、帳戶設定及安全要求，再於 Actions Secrets 設置 ADAPTIVE_BETA_GEMINI_API_KEY 並勾選 approved；不要提供給聊天或寫入 Git。最多3次付費請求，無學習者資料、無原題、無正式資料寫入；只報布林結果與 token/延遲。若沒有權限或 key 則不呼叫。即使通過也不等於未成年產品整體合規或 stage3 通過。正式開放前仍須驗證實際安全、隱私及資料保留。


### 化學開放教材單題診斷
Adaptive Beta chemistry open textbook diagnostic 只讀 BCcampus / Chem1 原站固定目錄與命中章節，命令 ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH=1 node scripts/test-adaptive-beta-chemistry-oer-live.cjs --live bccampus（或 chem1）。每來源最多8次 HTTP、每文件1MiB，robots/DNS 限制不放寬。章節只取例題與解答區塊 hash/權利宣告，不保存原文；頁級 license、已知答案問題和人類核准分開。CC BY-SA 3.0 必須獨立審查 SA，不能將站點授權自動視為單題權利證明。無 key，不部署 Render。


### 無費用 AI 設定前置檢查
Adaptive Beta isolated AI readiness 只檢查隔離專用 Actions secret ADAPTIVE_BETA_GEMINI_API_KEY 是否存在且基本格式符合，輸出布林與 blocker；完全不呼叫 AI 端點，不讀任何正式憑證或玩家資料，不輸出 secret 值、長度或雜湊。預檢成功不代表 API key 有效、帳戶許可、年齡安全或 ZDR 通過。缺少隔離 secret 時保留 blocker，不擅自使用既有 Gemini 或其他正式 API key。真正模型診斷仍由獲授權管理員手動批准執行。


### 無額外 API 的工程驗收與正式驗收分離
第3B-E 可由自動化工程測試與既有真實搜尋證據驗收；第3B-X 外部來源、人工證據及實際適齡模型配置仍需在第9–12、24–25階段完成，詳 V1.2 最新修訂。OpenAI 專用 key 是可選測試途徑，非開發必須；沒有合規模型配置時，正式 Beta 維持禁用，不讀正式 key 或玩家資料。禁止將 fixture 成功作為真實 API 成功。保留原失敗日誌及安全門檻，不部署 Render。


### Gemini-only／最後集中實際答題驗收
現行優先條款：只用 Gemini 進行 Beta 模型任務，不新增其他 AI 或搜尋 API 金鑰。既有 OpenAI/Brave/Wikimedia/Chem1 診斷保留歷史，不作每階段門檻。工程期不執行真實模型答題，24–25階段統一做實際 Gemini 搜尋、生成、盲解、品質與效能驗收；先確認適用教育與 Grounding 用途授權，否則不可 live 或發布。正式路由不得跨公司 fallback，所有來源及 runtime 每題審核不減，不部署 Render。


### 受信任匯入接線（第25階段）
預設停用；僅外部獨立審核保管者持有 Ed25519 私鑰，正式 server-only 配置 ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY（PEM 公鑰）、ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED=1 及既有 D1 A sticky 設定。不可在 repo 內生成/保存簽署私鑰或假核准。原始 JSON body 字串以 Ed25519 簽署（base64 signature），外層僅 body、signature；body 欄位 schema=1、kind、id、revision、issuedAt、validUntil（毫秒）、revoked、payload。signed body 上限 1,350,000 bytes，過大拒絕；同一教材的文件以 documentId（SHA256(JSON.stringify([canonicalURL,contentHash]))）去重。原始文件只能在確有合法保存權且無個資時由獨立保管者輸入。現有 curriculum/knowledge 規格仍適用。curriculum/model 可用更高 revision 的 revoked=true、payload=null 收據撤回；過期或不可驗證不啟用。
匯入工具 node scripts/import-adaptive-beta-trusted-registry.cjs <signed-file> 預設 dry run（仍需授權 D1 A 讀取）；另行授權後才使用 --apply。candidate payload 包含 pendingQuestion、templateProof、referenceProofs、reviews、qualityAssessment、independentReviewEvidenceId、privacyVerified；只存隔離候選。policy payload 為既有 governance policy；supply payload 為 entry、rights，必須與已獨立匯入的 candidate 完整一致，沿用現有 verifyRegistryEvidence，reference/source 必須已存在合法可信 registry，不由此工具自行核准或抓取。不能覆寫已存在的 question/rights，既有治理撤回機制保留。model 另需 ADAPTIVE_BETA_GEMINI_AUTHORIZATION_ID 對應獨立收據 accountBinding、ADAPTIVE_BETA_GEMINI_AUTHORIZED=1、provider=gemini、合約/適齡/隱私證據及明確權限；這不取代實際帳戶驗收。禁止共享個資、Google Grounding 衍生資料或未知權利文件。未獲獨立簽署證據時不要執行 apply。此工程不更動第26階段硬發布鎖。

補強：curriculum payload 必須額外明示 allowEvidenceStorage=true、privacyVerified=true；只有目次中繼資料使用權不足以保存原始文件。供應題撤回可由獨立保管者提交 kind=withdraw、id=questionId、revision=expectedGovernanceRevision+1、revoked=false，payload 精確包含 questionRevision、questionHash、expectedGovernanceRevision、evidenceId；沿用 governance.isolate 並原子性撤回 rights，重送原供應收據不得復活。此僅限單題權利撤回；來源級撤回仍須由既有 source/reference registry 管理程序完成。


### 來源級獨立簽署接線（第25階段）
同一 envelope 新增 reference-access（id=current、payload={evidenceId,privacyVerified,independentRightsVerified,permissions}；permissions 精確為 education,independentReferenceCache,referenceDiscovery,referenceExtraction,referenceAnalysis,referenceContentProcessing,referenceCache,referenceGeneration 的布林，最後一項可 false；撤回高 revision revoked=true/null）、reference-catalog（id=SHA256(JSON.stringify(publicTarget))，payload={target,rows,complete,allowEvidenceStorage,privacyVerified}；target 使用 Cache.publicTarget 的六欄及順序；rows 最多24項，每項 source,review,semantic,document,classification；document 為 E.extract 所需欄位，以 bytesBase64 代替 bytes；body 900000 bytes 上限）、source-withdraw（id=sourceId、revision=expectedSourceRevision+1、payload={expectedSourceRevision,evidenceId}）。所有 source / review / semantic 的 expiry 不得超過 envelope；source 須明確獨立、非 Grounding、保存/隱私、分析生成及權利憑證，review 與 semantic 使用既有精確 hash 契約。catalog 更新保留未撤回且內容一致的來源，已撤回來源及已移除 reference 不可復活；更新 revision 使舊 snapshotHash 失效。來源撤回不需枚舉玩家或改已結算成績。正式 study 僅用受信任讀取，不以舊未簽署 catalog 或未配置金鑰 fallback。未配置合法資料不得 --apply。獨立 cache 授權不等同 Google Grounding 或 Gemini 實際帳戶使用權。

另支援 study-supply（id=current、payload={evidenceId,scopeVerified,privacyVerified,candidates}；candidates 最多512個既有 scheduler descriptor，僅 original/reference-guided；撤回高 revision revoked=true/null）。它只提供候選規劃，不核准或直接派發題目；正式 study 不回退舊未簽署 studySupply。新來源的派發及唯讀稽核同步核對 canonical head、獨立 review/semantic 及 snapshot 指紋；來源級撤回維持 fail-closed。

來源撤回同時透過受信任 source→catalog index（最多32份/來源，與匯入原子寫入）將受影響 catalog head 標 inactive 並以不含原文的 tombstone 替代目前簽署封包。不可自行修改原簽章。其他合法例題可由獨立保管者重新簽署較高 revision 的 catalog；已撤回來源不能復活。未確認的歷史/備份副本清除仍屬正式維運門檻，不能聲稱已刪除。若舊 source 缺索引且沒有新型原文保存標誌，先停用並記錄 storageCleanupPending；異常新型索引拒絕操作，需人工修復。

正式派發需保存原始簽署 policy（trustedPolicy/current）及 supply（trustedSupply/questionId）封包，與獨立 candidate 相符。未簽署的舊 canonical head 不得用於正式供應；不得擅自補簽或從 canonical 產生核准，舊資料需保管者重新獨立驗證及另行授權遷移。簽章、期限、權利、撤回、catalog 與語意證據在同一 D1 queue transaction 重讀；教材證據亦由同一 transaction editor 讀取，避免讀取競態。授權失效使待派發及未完成題目拒絕服務，已完成紀錄不因一般來源撤回自動改分。實際備份、效能、正式憑證及獨立資料權利仍需正式驗收。

正式 review 角色新增 study-reviewer envelope（id=SHA256(JSON.stringify(ownerId))、payload={ownerId,evidenceId,independenceVerified,privacyVerified,allowReview}；三個布林均 true；高 revision revoked=true/null 立即撤回）。正式 review endpoint 不讀取未簽署 studyReviewer allowlist，雙票須仍與投票時的簽署收據 hash 一致；不能自行補簽、不能查看本人已派發題目或回報人資料。policy/current 支援更高 revision revoked=true/null 緊急停止。未配置公鑰且正式 registry 非空時，唯讀供應稽核 status=signature-key-not-configured；空 registry 仍明確 empty-registry，絕非核准。原文匯入沿用分析前保守個資檢查，不能取代人工隱私核驗。

正式 Stage25 read-only workflow 已限定手動觸發（workflow_dispatch），不再因改稽核腳本而自動接觸正式服務。既有 fixture regression 仍正常執行。具備合法證據及完整秘密後，人工配置 repository variable ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY（Ed25519 公鑰，不是私鑰），確認環境與書面授權再執行；缺憑證/空 registry 均 blocked，不豁免正式驗收。

Lite-only 政策：Beta 隔離診斷改用專用 Gemini Flash-Lite 憑證，原有 OpenAI 專用憑證不再讀取。Grounding 若目前 Lite 不支援，回傳不可用，不切換非 Lite 模型。此變更不代表任何適齡或部署驗收已通過。

### 正式模型獨立憑證與教師範圍（最後工程）
正式 Beta 的模型 worker 只讀 server-side ADAPTIVE_BETA_GEMINI_API_KEY，固定 Gemini 3.5/3.1 Flash-Lite，不使用一般遊戲 GEMINI_API_KEY(S)。獨立 model 簽署 payload 需增加 credentialHash=SHA256(專用 key 的原始 UTF-8 bytes)，由具合法授權的保管者私下計算並簽署；不得把 key 或 digest 放到公開 repo、聊天或稽核輸出。更換 key 必須重新簽署授權，舊收據不能使用。未配置 dedicated key 不允許模型；已核准供應不依賴模型。實際模型合約、適齡、保存政策及 key 所屬帳戶仍由管理者驗證。教師範圍的 membership、assignment、teacher role 與版號使用正式 D1 A 同一派發交易；不跨資料庫推定教師授權。正式 Beta gate 須有有效 Ed25519 公鑰及 registry enable；仍保持硬鎖 false。

專用 key 若與一般遊戲 key 池相同，視為未配置；既有 router 期間更換 key 立即拒絕並須重新建立服務與簽署授權。正式匯入 model 授權若無專用 key 或未綁定 credentialHash 拒絕（撤回收據除外）。發布前順序、管理者設定及人工證據見 [release checklist](adaptive-learning-engine-release-checklist.md)。

最新：使用者允許完整開發測試版，取代前述全域硬鎖與唯讀預覽限制。production 預設啟用，保留個別權限與資料防護，不因此啟用未授權 AI 或未核准題目。設定 ADAPTIVE_LEARNING_ENGINE_BETA=0 回退目錄，PREVIEW=0 同時關閉目錄。儲存與教師功能需要正式 D1 A 安全配置；未核對教材可保存草稿，不可確認或發題。正式審核清單仍未通過，無 Render 部署。
