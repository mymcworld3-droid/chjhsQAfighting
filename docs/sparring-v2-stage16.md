# B16 即時戰場與勝負（待驗收）
- B15 42/42、36/36，3923/3919 pass/3 unchanged failures/1 skip；browser/mobile 通過。
- 沿用 tactical-combat buildGame、canvas、兩圈技能站、武器配置唯讀、雙方 HUD。房間按鈕依 battleMode 路由；即時制 hidden gate 不變。即時體力球為非互動讀值，隱藏答題/結束回合/同步；不走 quiz、普通戰鬥 API。350 ms 前景背景輪詢，單讀取 in-flight、錯誤退避；同 revision 新時間仍更新體力。保留原操作收據重試，不以讀取鎖操作；單個寫入仍串列避免過期位置。
- 伺服器保存最近 64 個原 tactical 動畫事件，攻擊 resolve、星核 tick、移動接入既有動畫 renderer concurrent scenes；不啟動魔域相機。重連直接顯示現況，不重播全場。原始完整操作時間軸仍留伺服器。UI 倒數、HP、護盾、體力、蓄勢、星核次數及勝負/平手，沿原結算收據離場。無永久獎勵。
- 追加雙帳號真實 API / 360x640 及 1280x720 瀏覽器測試。實際 CI 結果見 PR；尚未完成正式環境網路延遲、多人負載或 SSE，B19/B20 驗收。S.ENABLED=false, PR draft, no main merge, no Render deployment.

- 7562a00 第一輪：雙帳號 Sparring Browser 通過；全站 3923/3917 pass/5 fail/1 skip。兩新增失敗為原 PvE 答題測試函式的外部依賴、原蓄勢顯示的相容性檢查。已恢復原分支字串、將即時制判斷改用 state 欄位，不更改測試或 PvE 行為；最新 CI 待驗收。

- f8f7ec3 最終 CI：3923/3919 pass/3 unchanged failures/1 skip；兩新增 PvE 回歸修復；Sparring Browser 與 Mobile Battle 完整工作流程通過，Workers 既有 failure。全部武器實際動畫、平手 UI 及網路故障情境仍留 B19/B20。
