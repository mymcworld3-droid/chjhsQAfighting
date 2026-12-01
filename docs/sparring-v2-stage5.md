# 玩家切磋 V2.0 — A5 房間同步與重連
承接 PR #274 / 6c212ae，A4 最終完整瀏覽器成功；3810 pass / 3 基準獎勵失敗 / 1 skipped，Workers failure。A5 未開放，不部署Render，不合併main。

- 沿用合作副本的認證POST/SSE協議及共用 room-event-stream.js parser，新增切磋專用 /api/sparring/stream。前後端gate仍false。伺服器驗證主帳號、現有會員指標、roomId及seatId；以 A repository 的 doc.onSnapshot 發送投影，不讀取對手私人資料、seed、戰力或答題。不修改既有串流。
- 房間 revision 嚴格遞增；舊房間/舊席位/舊連線epoch/舊帳號generation不能覆蓋新狀態。背景status與操作請求分離，開始修改操作時取消過期status；同房較舊操作回應不倒退。離房、關房、過期或席位替換終止串流並重新讀取會員狀態。重新整理不依賴localStorage，已驗證UID恢復房間。
- 大廳開啟且前景、有房間才連線，關閉、頁面隱藏、換頁、卸載、帳號更新清理連線。正常背景同步不顯示文字、不觸發全域busy；只有明確操作請求暫時鎖防重複，連線連續三次異常才提示，401/403直接停止。短斷線指數退避1–30秒，15秒keepalive，35秒watchdog，4分鐘租期重驗token；重連時只接收較新revision。
- 成本：無房間不長連線、無心跳資料庫寫入，D1沿用既有共享watcher/pollMs（預設5秒，不等同毫秒級同步）；每程序最多256連線／每UID2條，初始status沿用A3帳號限流，64KiB backpressure。跨實例全域限流及真實網路壓測仍待正式開放前處理。
- 房間開始只保留pending，沒有角色、戰鬥或獎勵。A5 不新增在線判定或斷線懲罰，A4原2小時期限不變。B6接入戰力快照。Firestore正式server-only規則、資料清理、IP限流、跨程序好友通知仍須驗證。
- 新增server stream測試與雙帳號瀏覽器自動同步、刷新恢復、帳號切換；CI以PR檢查為準。

補充：背景好友提示合併為單一讀取，不走全域busy；帳號認證狀態變更立即清理；舊revision的關房封包不提前終止目前席位。新增client reconnect、退避、舊席位及帳號單元測試。
