# B13 即時同步移動（專項驗收通過）
- 接續 d0952a3，B12 6/6，3865 tests / 3861 pass / 3 unchanged failures / 1 skip；兩個 browser workflow 通過，Workers failure 尚未解決。
- 重用 tactical-rules 的 PvP create 地圖（演武庭/青竹幽徑/古陣遺墟）、path、canOccupy，不執行回合制 apply。單次指定目的格，以最短合法四方向路徑每格扣 1 體力；不可穿障礙、對手或超出體力。無輪流行動；同位置競爭採伺服器先成功提交者優先，不允許兩人重疊、交換穿越。尚無持續逐格動畫/移動時間限制。
- 私有 POST /api/sparring/realtime/move，matchId/seatId/operationId/x/y/expectedPositionRevision；伺服器授權且依自己的位置版本拒絕過期分頁，不以全場 revision 阻擋另一玩家正常動作。D1 CAS 交易原子寫位置、B12 stamina checkpoint、move event、操作收據；同 ID 同內容重播原操作+最新狀態，不再扣體力；同 ID 不同內容拒絕。終止前已成功操作可在原 TTL 內重播，截止不准新移動。事件包含完整路徑、sequence、時間與消耗，雙方 state 讀取同一場次；未新增 SSE 即時戰場推送或 UI（B16）。
- 舊 B11/B12 尚無位置事件的隱藏場次可從合法出生點讀取，首次移動原子初始化；伺服器驗證事件順序、路徑與終點。B13 移動數自然受每場雙方 378 格上限約束，完整保留事件；B14 新事件需擴展驗證。沒有攻擊、技能、題目、永久獎勵或正式遊戲改動。S.ENABLED=false，PR draft，不合併 main、不部署 Render。
- 測試雙方移動、同格競爭、地圖障礙、錯誤帳號、過期位置、操作重播、體力不足/恢復、截止、跨 D1 交易及事件防偽。CI 結果見 PR。

- 7dcebc4 最終 CI：3871 tests / 3867 pass / 3 unchanged failures / 1 skip；B13 6/6、sparring-browser、mobile-battle 通過；Workers build 仍失敗。
