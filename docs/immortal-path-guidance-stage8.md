# 仙道晉升引導第八階段：發布驗收與回滾
日期 2026-12-09。基準 768d649：六組已觸發 CI 通過；管理後台未觸發。8298a02 的 WebKit bow-star-core teammate 逾時，768d649 兩引擎 18/18（含 core）已通過，新增診斷及雙端 setup revision/skill receipt 同步是測試 fixture 強化，非武器機制根因修復。保留原 15 秒、進度 >.6、至少兩幀、18 招、重播不得再入帳及錯誤為空的斷言；後續仍須反覆實機及網路抖動測試。
## 變更及驗收範圍
- 使用原 questStates 交易內 guidance-present 與刪除 fence，原子授權一次顯示。重複或已被更高優先級涵蓋的 ID 不再發許可；舊 guidance-ack 保留相容。只在安全且結算 host 可見時請求，取得許可後插入，實際可見才送曝光；帳號 epoch/刪除/劇情/狀態失效拒絕顯示。新提醒離線不顯示，重連或權威狀態變化重試；舊 outbox 仍保留。跨頁 storage 合併 seen 不重複寫入。伺服器提交成功但回應遺失、或許可到達前離開安全頁，可能漏掉一次提醒：選擇 at-most-once，而非跨裝置重複彈出；修為及仙道入口一直可用，無遊戲獎勵變更。
- 26 任務映射既有專項測試、全部九次大境界晉升（含真仙仙位/保留 earned/重複拒絕）、實際 questTransaction 的同帳號並發/不同帳號/刪除 fence、跨頁 ledger merge。新增自適應真實前端模組從題目→確認獎勵→結算→下一題測試；隔離 API fixture，非正式模型出題或 D1 資料庫。既有 Chromium/WebKit 地圖、領獎、劇情、導覽和結算測試保留。
- 管理後台工作流新增 realm-analytics、realm-reminder-state、quest-api 及 release test 觸發路徑。現有管理員身份驗證、90 天事件保留、小樣本及互補抑制、截斷不推論與既有刪除流程沿用；正式索引/TTL/規則/備份仍未驗證。許可收據位於既有 questStates，屬玩家進程，非 90 天分析事件；須核對正式帳號刪除含 questStates。
- 隔離效能測試：5000 筆純記憶體觀測、30 次 report、p50/p95、GC 後 heap/RSS 差異、同帳號 ledger 重複更新。初始防退化上限 p95<1s、heap 增量<16 MiB，非正式 SLA。無測試資料寫入正式環境；正式 DB 延遲與 CPU/RSS、Safari 實機仍需有權限的驗收。
## 必要發布門檻
- [ ] 最新 SHA 所有七組 CI 及武器副本獨立流程；以實際 Actions 結果核對，不以此文件推定成功。
- [ ] 反覆 WebKit 真機多人副本 18 招雙端動畫、續戰及抖動測試；正式自適應已核准教材、真實 A/D1 交易和斷線重試。
- [ ] Safari iPhone/iPad/macOS、橫直式、字體放大、長時間遊玩記憶體、效能及背景切換。
- [ ] 依 docs/admin-analytics-release.md 在隔離資料庫驗證備份、遷移、EXPLAIN、索引、TTL/排程/積壓、A/C/BD direct SDK/REST 授權、撤權/跨 UID/刪除含歷史備份；禁止正式假數據。
- [ ] 管理員確認實際資料抽樣、各分母/漏斗、刪除一致性、未成年隱私、正式延遲和資料庫成本。CI 合成測試不能替代。
## 回滾（未執行）
由授權者記錄現行健康 Render SHA、A/C/BD 備份與索引狀態；只在門檻簽核後部署指定 Online SHA。監看錯誤、交易延遲、CPU/RSS、讀寫量及重複獎勵；異常停止發布，回到實際已知健康 SHA，不反向遷移、不重放獎勵、不清空事件。既有 questStates realmReminderSeen 兼容舊版；保留真實收據及相容索引。重新驗證登入、仙道、玩法與管理權限，記錄實際回滾 SHA 和人工簽核。沒有正式環境權限或證據即保持阻擋。不合併 main、不主動部署 Render、不改遊戲平衡。

## 初輪 CI 實測（9bbe898）
- 修行回歸 4415 項：4414 通過、0 失敗、1 跳過。
- 5000 筆隔離資料投影 30 次：Chromium 工作 p50 15.88ms / p95 36.38ms，GC 後 heap +1,475,832 bytes / RSS +42,455,040 bytes；WebKit 工作 p50 10.57ms / p95 20.04ms，heap +1,474,264 bytes / RSS +37,236,736 bytes。此為兩個 Node runner 的合成投影，不是引擎自身的記憶體，也不是正式資料庫。兩者通過既定上限，RSS 未設定正式上限，仍須實機長期量測。
- 自適應 fixture 兩引擎首次失敗均為 HTTP 未宣告 UTF-8 而出現亂碼；補正 charset 並保留中文斷言，等待後續 CI。另補實際 IntersectionObserver 可見判斷，不以被裁切的區域計入曝光。

管理後台驗收觸發範圍加上 module-versions 及仙道結算相關資源、最終發布文件，避免僅變更前端或發布文件時漏掉管理後台工作流。82c2282 七組 CI 已全數通過；9bbe898 初輪效能與回歸通過，但雙引擎新 fixture 中文編碼失敗，d9943fd 修正後須重新驗收。以最終 SHA 的實際 Actions 結果為準。
