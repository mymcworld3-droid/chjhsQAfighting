# 玩家切磋 V2.0 — A2 私人房間及代碼

承接 A1 0f73d34 / PR #274。A1 全站 3787 項：3783 通過、3 既有失敗、1 跳過，瀏覽器通過。A2 不修改任務獎勵、戰鬥、Render 或既有副本。

## 行為與隔離
- 專案 A playerRepository，沿用 Firestore/D1 交易；API POST /api/sparring/room 預設由 S.ENABLED=false 硬關閉，先返回404、不驗證或讀寫資料。只有本機測試注入 enabled:true，無環境變數或請求開關。正式主程式旗標仍 false。
- 僅私人 1v1；create/join/status/leave。UID 從主專案已驗證 token 取得，並確認 users 文件存在；拒絕自訂UID、非私人、非法設定、房間ID及代碼。不提供任意房間ID讀取。
- 伺服器使用密碼學亂數配置16位大寫十六進位代碼（64-bit）及獨立128-bit room ID；索引使用代碼雜湊。碰撞交易讀取後重試，最多8次。代碼只回傳當前成員。兩小時固定期限（本階段預設）；逾時立即無法加入／讀取，失效會員指標按需清理；不做全表掃描。
- 房間、代碼、會員、操作收據一次交易寫入。每帳號同時一房，房間最多2人；透過原子交易與 read-set 防競爭。重送同UID＋operationId＋相同內容不再執行；不同內容409。席位ID防延遲退出移除重加入席位；退出房主關房，訪客退出釋放席位；過期或已關閉不復活。
- sparringLobbyReceipts 與戰鬥收據分開，保留收據與代碼索引墓碑，避免重放；尚未實作實體清除／保留期及發行時限流；A3/A5前須規劃安全清理與每帳號／IP節流。專案 A Firestore 正式規則不在repo，啟用前須確認其 server-only 集合拒絕所有直接客戶端存取；D1 generic browser API 已明確禁止 sparring 命名空間（含 admin）。
- 大廳連線版顯示代碼、房型、設定、期限、我方／對手席位、手動重新整理與退出。無自動輪詢、好友通知、配對、準備、實戰或獎勵；網路失敗保留同一 operationId 重試，切換帳號清除 UI，無本地持久化。A1 原離線預覽仍可用。手動刷新／重入讀取不是 A5 即時同步。
- 地圖、武器雙滑軌及雙方 HP 不改；後續 B8 直接沿用問道試煉。回合制維持同時答題。

## 測試與進度
新增 tests/sparring-room.test.cjs，包含交易、碰撞、競爭、去重、身分、席位、過期、關房、硬關閉及真實本地 SQLite D1 adapter 的競爭／通用API隔離。現有 tactical-browser 加入雙帳號本地 HTTP A2 測試，直式及橫式測試，不接真實服務。CI 結果以 PR checks／留言為準。A3 尚未開始；保留 draft，不部署 Render。
