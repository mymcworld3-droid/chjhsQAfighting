# 青雲問道｜自適應學習引擎 Beta 發布門檻
更新：2026-11-30。此文件為驗收清單，**不是發布授權或正式驗收證明**。

## 1. 工程與正式驗收的分界

| 階段 | 現況 | 仍需證據 |
|---|---|---|
| 1–23 | 既有核心工程；合成驗收已逐階完成 | 新版完整回歸、必要瀏覽器及整合測試皆成功 |
| 24 | skipped（原使用者指定） | 若要宣稱完整真人／實際答題驗收，需另行明確授權及執行；不得改標 passed。不得以 skipped 替代正式來源和品質證據 |
| 25 | blocked | 下列正式合法供應、服務、權限、生命週期、安全、性能及成本實測 |
| 26 | locked | 25 所有必要證據通過，明確人工發布決策；不得由此文件或 CI 自動開鎖 |

基準 544f327：4 workflows / 21 checks 全成功，3750 pass / 0 fail / 1 skip。4df331c：完整回歸 3753 pass / 0 fail / 1 skip（run 46445875339）；其餘工作流程見同 commit CI。b2a3eab 的共享戰場跨瀏覽器與多人副本均成功。最後更新後須再次查最新 main 的完整 CI，不以舊 commit 成功代替新版本。工程 fixture 是合成資料與隔離 SQLite/D1 介面，並非實際正式服務或人類批准。

## 2. 管理者提供的正式憑證與設定（不要傳至聊天、Git 或日誌）

| 項目 | 位置／用途 | 限制 |
|---|---|---|
| D1_WORKER_URL、D1_SERVICE_TOKEN | 授權的正式服務及 CI 唯讀稽核秘密 | HTTPS、A 命名空間、正確 gateway 驗證；不得公開 |
| FIREBASE_A_SERVICE_ACCOUNT_JSON | 正式 A 身分服務與 CI 規則／Auth 稽核 | 專用最小權限，確認實際 project |
| CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN | CI 正式 D1 aggregate / registry 唯讀稽核 | 最小唯讀權限；歷史可讀不等同本次已驗證 |
| ADAPTIVE_BETA_TRUSTED_REVIEW_PUBLIC_KEY | 正式 server 設定；Actions repository variable 供唯讀稽核 | Ed25519 公鑰；私鑰僅獨立保管者持有 |
| ADAPTIVE_BETA_TRUSTED_REGISTRY_ENABLED=1 | 有合法證據後由管理者設定 | 不會自行開啟發布鎖 |
| ADAPTIVE_BETA_GEMINI_API_KEY | 授權隔離診斷及正式 Beta 專用環境，與一般遊戲 key 分離 | 不得重用 GEMINI_API_KEY(S)；沒有合法帳戶授權便不設置 |
| ADAPTIVE_BETA_GEMINI_AUTHORIZATION_ID、ADAPTIVE_BETA_GEMINI_AUTHORIZED=1 | 專用帳戶授權及明確模型開關 | signed model receipt 綁定 accountBinding、credentialHash、教育合約、未成年人安全、隱私；無授權不呼叫 |
| GAME_DATA_BACKEND=d1、ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED=1、ADAPTIVE_LEARNING_ENGINE_LIFECYCLE_ENABLED=1 | 正式 A 持久資料及刪除生命週期 | storage-required / lifecycle 在回滾中保留；禁止由 CI 預設值推斷正式設定 |

最後的 ADAPTIVE_LEARNING_ENGINE_BETA 啟用和程式內硬鎖變更不得提前執行。模型專用憑證並非讀取已合法批准供應題的必要條件，但若要驗收實際 AI 功能，必須完整授權。

## 3. 合法資料與獨立簽署證據（不由工程自動產生）

- [ ] curriculum：各指定教材版本的合法目次及葉節點範圍／深度證據、原始 bytes/hash/定位、保存及隱私權利。
- [ ] reference-access / reference-catalog：獨立原始真人題、原作者／出處、答案、考查邊界、個別使用條件（含分析、快取、生成及共享）、語意審核、保存權、撤回期限。禁止 Google Grounding 衍生資料進入題庫或共用快取。
- [ ] study-supply：僅使用抽象候選描述，綁定教材、scope、graph、版本與模式；非批准題。
- [ ] policy / candidate / supply：當前 validator、generator、獨立 deterministic／blind／quality reviews 與人工核准、隱私、權利及供應題 exact hashes。必須獨立核准，不能從 fixture、AI 評分或舊 canonical approved 補造。
- [ ] study-reviewer：獨立 reviewer 的身份與職權、期限、隱私及利益迴避；兩位不同且有權者才形成治理結果。
- [ ] model：適用服務合約、未成年使用安全、資料保存及地域等政策、實際帳戶與費用授權，專用 key hash 簽署綁定；不得以 API key 格式或模型診斷成功當作合規證明。
- [ ] 匯入均先使用 `node scripts/import-adaptive-beta-trusted-registry.cjs <signed-file>` dry run；取得明確寫入授權後才使用 `--apply`。只允許受信任 A registry；不得將私有學習者的 work、歷史、照片、回報或題目自動轉為共享人工審核資料。可由隔離候選準備與人工保管流程供應合法題。未獲額外授權的照片與複雜自然語言外送仍 fail-closed。

## 4. 正式人工與實測（合成測試不能替代）

- [ ] 管理者核對實際運行版本、D1/Firestore/Auth 配置及有效規則，確認 A/BD/C 隔離、匿名拒絕、帳號身分、班級成員／教師權限、刪除及 fence；正式 Beta status 仍 closed。
- [ ] 合法題庫經核准且可在實際教材範圍供應；合法參考不足時拒絕或明確顯示供應不足，不能虛構真人題。
- [ ] 在隔離環境做真實 Lite 生成、獨立盲解、品質分層人工抽樣、各題型正確性及實際答題；另行批准測試帳戶與費用。原第24 skipped 需保留；第25必要品質證據不得豁免。
- [ ] 正式資料備份保留、刪除資料及來源撤回、隔離復原演練、重新套用最新 deletion fence；禁止未經批准還原正式資料。
- [ ] 實際負載、並行／超時／429、D1 讀寫與簽章驗證延遲、配額、真實 token 與成本、錯誤率及監控告警；先由管理者訂定驗收門檻與測試流量，不憑 fixture 宣稱 p95 或價格已通過。
- [ ] 記錄人工驗收人、時間、測試版本、證據位置、通過／失敗與剩餘風險。禁止貼上 secrets 或學生個資。
- [ ] 準備回滾：先停用 Beta，維持 storage-required/lifecycle、隔離備份、核對 fence 及來源撤回；不得復活刪除帳號或舊授權。

## 5. 正式操作順序（需管理者另行授權）

1. 完成最新工程 CI 與程式檢視。
2. 安全配置獨立憑證及合法簽署證據；先在隔離環境 dry run。
3. 在憑證完整、取得明確授權後，手動執行 Adaptive Beta stage 25 read-only audit；不要重跑已知缺憑證的稽核。既有 CI 工程測試不觸碰正式服務。
4. 依明確核准進行實際供應、答題、效能、成本、安全、生命週期及備份驗收；保存證據。既有最後正式稽核 46424794844 為 blocked（gateway/Firebase 憑證缺少、空 registry、closed-confirmed、0 正式寫入、0 付費呼叫）；此為歷史結果，不是今日重新驗證。
5. 所有必要門檻完成後由管理者另行作第26階段決策。此輪不部署 Render，不改正式資料，不呼叫模型，不發佈 Beta。

目前 **RELEASE_ADAPTIVE_LEARNING_ENGINE_BETA = false**。不得因本文件、測試或任何單一 gate 成功自動開鎖。

## 6. 搶先體驗與正式發布分離（2026-11-30）
使用者允許先開放專案內的登入後教材目錄預覽。獨立 /preview-status 與 scope-editor read-only catalog/books/preview 不使用私有儲存庫、正式來源或模型。勾選僅存在於目前開啟的畫面；不得儲存、作答或修改教師範圍。ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW=0 可關閉此入口。正式 status/派發、正式題庫及第26階段硬鎖完全不變。這不是正式合規或品質驗收；部署仍需另行操作。

## 7. 最新使用者決策：完整開發測試版（取代本文件前述全域硬鎖條款）
正式服務程式中的整體硬鎖移除，production 預設開放登入後完整開發測試介面；不代表第24–25實測通過或正式產品批准。ADAPTIVE_LEARNING_ENGINE_BETA=0 退回 catalog-only；同時 ADAPTIVE_LEARNING_ENGINE_BETA_PREVIEW=0 全部隱藏。資料保存與教師功能仍須安全 D1 A / lifecycle；確認 scope 與派發仍須合法獨立簽署教材及題目；模型仍須獨立 Lite 憑證、授權、配額。設定不足顯示狀態、不得冒充核准。上述正式驗收證據及管理者事項不取消。人工稽核仍維持手動，不在本輪執行。未部署 Render。

## 2026-12-02：一般自適應練習整合既有服務

D1 A 已啟用時不再要求兩個自適應專用儲存／生命週期開關；仍要求有效 D1 與 Firebase A 設定、非維護模式、帳號驗證及刪除 fence。若日後回退 Firestore，須事先保留 `ADAPTIVE_LEARNING_ENGINE_STORAGE_REQUIRED=1` 以繼續清理歷史資料。沒有獨立簽章庫時，僅從既有具來源及考點證據的教材目錄建立一般練習範圍；缺證據或衝突維持不可出題。使用既有 Gemini 文字出題服務、D1 配額及獨立盲解與品質驗證；三關通過的單選原創題僅供該玩家作答，不建立人工核准或共享題庫紀錄。不啟用外部搜尋、私人照片或未授權參考題；已設定獨立簽章庫的路徑保留原驗證規則。舊範圍證據版本變更時須重新確認與儲存。CI 模型回應為測試替身，不代表正式 Firebase／D1／Gemini 已實測。

### 一般自適應練習：教材核對警告
所有已登入玩家均可使用既有可選教材中的章節。未核對教材內容採獨立 `catalog-practice` 狀態，保留空的 evidenceRefs，不宣稱獨立來源核准。以現有考點或目錄節名建立一般 AI 原創練習範圍；選取、已選清單與作答畫面提醒可能與實際教材有差異，不要求另行確認。來源檢索與簽章題庫維持原有獨立來源條件，既有教師作業、玩家排除、品質及配額檢查不變。舊範圍可能需要重新儲存以更新版本。沒有 Render 部署。
