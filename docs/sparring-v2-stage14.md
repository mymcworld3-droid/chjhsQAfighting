# B14 即時同步攻擊（專項驗收通過）
- 接續 7dcebc4：B13 6/6，3871 tests / 3867 pass / 3 unchanged failures / 1 skip；兩個 browser workflow 通過；Workers failure 持續。
- 新增獨立 POST /api/sparring/realtime/attack；只接收場次、席位、操作 ID、自身位置版本、技能 ID、目標格（織界牽絲可有第一端點）。依伺服器戰力快照和現役目錄授權，無武器才可普通攻擊。重用原 tactical cast（幾何、實際技能倍率、多段傷害、護盾、擊退及物件），不經回合制 apply、begin/end、答題或獎勵。每次 fresh detached board 僅執行一個合法技能，無回合攻擊上限或額外冷卻。
- 直接且不改變位置/物件/自身生命的攻擊以 100 ms 伺服器窗口合併：對手的同窗攻擊從共同未受傷狀態計算；雙方均扣體力，可雙 KO 平手。單方重複合法操作、移動、空間或物件變更技能先結算已接受攻擊，再依序處理（不是逐格或動畫同時）。窗口到期由合法 state/command/room 終止請求懶結算，無背景 timer；截止前最後 100 ms 不開新窗口，直接結算。此為本階段選擇，正式延遲與公平性仍需 B16/B20 驗收。
- 蓄勢、引力星核、萬象星隕（依賴星核）明確拒絕，留 B15 時間語義轉換；未啟用退休技能。召劍物件保留，但額外飛劍移動控制尚未接入。未接即時戰場 UI、推送或真實動畫，B16。
- 原子記錄攻擊意圖、結果、體力、位置版本、KO/平手、單一收據。提前 KO 封存體力，原截止仍保留供參考；結算後禁止新命令，原成功操作可重播。原玩法、帳號、任務、排名、掉落均無永久寫入。
- S.ENABLED=false，PR draft，不合併 main、不部署 Render。測試及 CI 以實際結果為準。

- 7e9f0c8 首輪 CI：3877 tests / 3873 pass / 3 unchanged failures / 1 skip；B14 6/6、sparring-browser 通過。額外修正原四步連推擊殺後可踏入死亡格的事件驗證（存活角色仍不得重疊）；攻擊結果生命與護盾一致性；追加位移版本、時間殘影、截止 KO 及退休/回合技能隔離測試。最新 CI 待驗收。

- fc0a5e5 最終 CI：3881 tests / 3877 pass / 3 unchanged failures / 1 skip；B14 10/10、兩個 browser workflow 通過。Workers failure 持續。
