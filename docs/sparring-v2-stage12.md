# B12 即時制體力恢復（專項驗收通過）
- 接續 b6d0a59：B11 9/9 通過；全站 3859/3855 pass/3 既有失敗/1 skip，Workers build 仍失敗。
- 初始 10、上限 10，每 1000 ms 恢復 1。使用場次開始時間固定的全域 tick 格點（雙方同步）；每角色獨立的 stamina + staminaTickMs 代表最後持久化的整秒 tick。未滿一秒保留至下一個格點；滿體力期間多餘整秒不累積，消耗後下個格點才有新體力。不是每次消耗重啟一秒。180000 ms 整點最後一 tick 計入，然後封存；禁止截止時及其後操作。
- state 投影根據伺服器時間純計算，不寫入、不新增 tick 事件、不消耗正式體力；回傳 maxStamina、staminaRegenMs、每角色 stamina、nextStaminaAtMs（已滿或終止為 null）；不暴露 checkpoint 欄位。
- 只有開始、未來真實操作交易或原本終止交易會 checkpoint。新增純伺服器 spendStamina helper 供 B13+ 在驗證身分、操作收據與交易內呼叫；本階段沒有網路消耗端點、沒有實際移動/攻擊。測試用可信 fixture 觸發消耗，非公開能力。
- 舊 B11 未曾消耗的全滿隱藏場次可讀，缺 checkpoint 卻非全滿一律拒絕。取消時間和終止時間 clamp；對伺服器時鐘倒退不倒扣已持久化 tick，實際跨主機時間同步仍未驗證。
- 驗證 subsecond、cap、reconnect、多分頁、重複請求、精確截止、取消、舊資料、非法資料、D1 跨實例狀態讀取及結算競爭；B13 才測試真實操作去重與消耗交易。
- 不修改正式玩法、不改回合制、不引入答題、技能、獎勵及公開 UI。S.ENABLED=false，PR draft，不合併 main、不部署 Render。CI 結果見 PR。

- d0952a3 最終 CI：3865 tests / 3861 pass / 3 unchanged failures / 1 skip；B12 6/6、sparring-browser、mobile-battle 通過。Workers build 仍失敗。
