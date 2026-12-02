# B17 切磋歷史（待 CI 驗收）
- B16 f8f7ec3 專項及兩 browser workflow 通過；全站 3923/3919 pass/3 unchanged failures/1 skip，Workers failure 持續。
- 回合制 save、回合制 leave 懶結算、即時制 finalize 統一使用伺服器 receipt 建立每位玩家一筆獨立歷史；同一筆原子交易、確定性 receiptId 文件鍵，無額外獎勵。取消及未完成場次不記錄。
- 每帳號雜湊命名之 sparringHistory 子集合，僅伺服器讀寫；既有 gated room route 的 list-history 操作，只依驗證帳號取資料，不接受 uid 或對手查詢；每頁 1–30，預設 20，完成時間 + receiptId 排序及游標，等時無重漏。只投影對手當時公開暱稱、模式、戰力、地圖、完成時間、從房主開始至結算的持續時間、自己的勝/敗/平手和不透明 receiptId。不含席位、UID、題目、私人帳號資料。
- 既有隱藏開發版結算收據不回填（未公開，避免未經驗證的批次遷移）；此版本開始的新結算皆記錄。歷史不受原場次 2h TTL 限制。
- 大廳歷史分頁採獨立讀取及取消舊請求，切換帳號/關閉清除結果；不影響房間操作。無排行榜或永久資源。PR draft，gate false，不合併 main、不部署 Render。

- 871dfa8 最終 CI：3926 / 3922 pass / 3 unchanged failures / 1 skip；B17 3/3，兩 browser workflow 通過；Workers 既有失敗。
