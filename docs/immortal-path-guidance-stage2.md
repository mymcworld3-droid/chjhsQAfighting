# 仙道晉升引導：第二階段共用狀態
2026-12-09，Online。承接 docs/immortal-path-guidance-stage1.md。

- 新增 public/cultivation/realm-guidance.js：只讀伺服器 realmGate/pathRows；unknown、normal、tasks-complete、capped、ready、promoting、max。以 earned（含 reserve）和 next.score 判定滿溢，以 next.ready 和完整前置條件判定可晉升；仙榜 needsSeat 及舊境界未完成任務保持有效。未知或失效資料不允許晉升。
- quest-system.js 共用 getter getRealmPromotionGuidance()、xiuxian:realm-guidance-updated 事件。沿用既有 API、350ms debounce、既有登入及玩法事件；更新不侷限於首頁。revision 拒絕過期 GET；帳號 epoch 防止切換後採用舊回應。既有晉升按鈕及光效以共用狀態為準。
- 提醒 ledger 依帳號、當前/下一境界及事件/任務 ID 去重；瀏覽器本地儲存 pending 和 seen，儲存不可用則記憶體。peekRealmGuidanceReminder(true) 只供已確認安全結算畫面查詢，acknowledgeRealmGuidanceReminder(id,true) 只在實際顯示後呼叫。ready > capped > task。同一次安全呈現合併低優先通知，未呈現不消耗。劇情、戰鬥及隱藏頁面保護；第四階段仍須由具體玩法確認答題、技能演出等安全點。此階段不新增提示 UI 或伺服器寫入；跨裝置及多分頁全域去重尚未保證。
- 第一階段 2c8ac14 修行回歸通過；武器副本 Chromium/WebKit 在 768x1024 的三島排列 ordered/separated 失敗。此提交隔離舊兩島 margin 與三島規則並增加直式地圖可捲動高度；未改測試斷言，等待新 CI 驗證。
- 第二階段初版 c2e9d48：新增六項純狀態/ledger 測試全數通過；完整測試 4394 項，4392 通過、1 失敗、1 跳過。失敗源為既有領獎 VM fixture 未提供新 revision/epoch/acceptSnapshot 依賴；補足 fixture 並新增同 UID 切換 epoch 防回應測試，原領獎斷言保留。最新 CI 需以後續提交實際結果為準。
- 資源清單依 Git blob SHA 更新。無主頁新增區塊、無任務/數值/平衡修改、無合併 main、無主動部署 Render。Safari 實機、效能、正式環境與跨裝置提醒去重尚未驗收。

第三階段：協調 cultivation-theme.js 與 xiuxian-live-sync.js 兩個 renderer 使用同一 getter；在原修為區域和仙道入口區分 capped/ready，保持原佈局及鍵盤可操作性，避免劇情期間任何提示。結算提示實際呈現保留第四階段；先驗證本階段最新 CI。
