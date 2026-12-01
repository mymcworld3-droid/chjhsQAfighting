# 玩家切磋 V2.0 — A4 房間設定與雙方準備
承接 PR #274 / ab2a5a5。A3 最終完整 browser success，3801 pass / 3 原始 main 獎勵失敗 / 1 skipped，Workers build failure。A4 保持 server/client gate=false。

- 房主可修改完整戰鬥設定（回合/即時、公平/自由、三張地圖），房型暫維持建立時決定，1v1及single固定。請求驗證UID、當前席位、房間revision；任何實質設定變更增加settingsVersion並取消雙方準備；無變更不重置。公開配對池原子搬移，目標滿時整筆拒絕。
- 雙方各自準備或取消準備；兩席才允許準備，個人readyVersion及settingsVersion防過期操作，互不衝突的雙方準備可並行。加入/離開重置剩餘成員準備。狀態 waiting/ready 隨雙方準備更新。
- 舊邀請綁定settingsVersion，變更設定後無法接受，重新邀請使用新ID。舊邀請仍可拒絕/撤銷，按需失效，不掃全表。
- 房主開始需兩位準備且當前revision一致，交易重驗兩個會員指標/席位，隨機128-bit matchId及seed，碰撞重試；一次交易寫獨立sparringMatches pending草稿、房間 active/matchId、索引移除、操作收據。房間active僅代表已保留場次，不代表戰鬥已開始。草稿沒有actor或clock，前端不取得seed，不啟動任何戰鬥、答題、獎勵或計時器。B6再實作可信戰力快照並重驗期限/成員。
- 開始後禁止再次準備、修改或加入其他房間。相同operationId重送不重複建場；不同操作碼再次開始拒絕。任一玩家離開pending場次時原子取消草稿、關房、解除雙方席位。期限沿用原房間期限；status按需標記逾期，其他路徑禁止復活。實體清理後續處理。
- UI沿用A3古金黑褐/直橫式，顯示雙方準備、房主設定與開始，未準備禁用開始，場次建立後明示尚未開放實戰。房間刷新仍手動，A5接入同步與重連。戰場按鍵、滑軌、雙方血量維持B8規格；不改試煉、魔域、PvP或獎勵。
- 新增A4單元/D1與雙帳號瀏覽器流程測試；CI以PR checks及留言為準。保留draft，不合併main，不部署Render。
