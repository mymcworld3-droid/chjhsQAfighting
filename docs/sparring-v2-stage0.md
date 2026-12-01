# 玩家切磋 V2.0 — A0 架構盤點與資料契約

基準 main：fc743d71547dc71edd9cdce0037196b8bd67b53d（2026-12-01）。依專案來源《青雲問道》玩家切磋完整開發規格 V2.0；本階段只建立未啟用的伺服器資料契約及測試，不開放入口、API、資料庫寫入或部署。

## 已核對的現行架構

| 模組 | 現況／後續切磋整合 |
|---|---|
| public/cultivation/tactical-rules.js | LIMITS 與 MAPS、create/questionRound/answer/nextAction/expire。PvP 同時各兩題，先完成第二題者立即行動，後手 50 秒答題期限及獨立 30 秒行動。初始2／上限10、對+4錯+1、每回合2次出手與16次操作、60玩家行動回合。B7重用，另設切磋雙方掛機期限，不能改正式PvP。 |
| public/cultivation/demon-domain-rules.js | 本機單人探索，create/replenish/createClock；36×26、每秒體力、單人安全區／怪物／復活。tactical-rules.js 的 demonRealtime 路徑仍以目前行動者／單人模式為主，不能直接當雙人即時引擎。C11–C16建立權威多人時間軸。 |
| public/cultivation/tactical-combat.js | buildGame() 使用原戰場DOM；mountResourceOrb、tc-quarter-energy、tc-quarter-action、mountBattleShell，原答題、移動、攻擊、護身、結束、配置。PvP另有confirm dock；B8應使用試煉互動adapter而不是複製按鍵或採用舊PvP確認按鍵排版。 |
| public/cultivation/tactical-wheel-rails.js、battle-shell.js、tactical-quarter-controls.css、tactical-quarter-weapons.css | 現成雙滑軌及模式adapter；保留原圖片、弧度、尺寸、位置、順序、點擊拖曳、鍵盤與觸控。即時只隱藏答題與結束回合，不重排。 |
| tactical-renderer.js、tactical-animation.js、battle-presentation.js | 共用畫布、事件動畫、health/healthMarkup。原data-actors已渲染角色血量；B8新增固定我左敵右雙方HP，名稱、境界、目前／最大HP、比例及獨立護盾；答題覆層、收起、重連亦保留資訊。A0僅有duelVitals資料投影。 |
| tactical-combat-api.cjs | playerRepository、verifyMainIdentity；tacticalBattleRooms／tacticalBattlePlayers／tacticalManuals；currentRoomId、roomChannel、snapshot、settle。現有snapshot有學習範圍隔離，但共用settle會進入既有成長路徑，切磋不得呼叫。 |
| server-repositories.cjs | player=A、battle/raid=C、dongtian=BD；透過adminProject選擇Firestore/D1適配。切磋後續優先評估A的server-only玩家repository，避免跨庫交易；A0不選定生產遷移、不建表。A2前驗證實際部署資料權限、D1 allowlist與私有文件規則。 |
| friend-requests-api.cjs、invitation-api.cjs、docs/friend-requests.md | /api/friends驗證主帳號，users.friends、私人friendRequestInboxes/Outboxes，/api/invitations/listen已有通知連線。A3共用已驗證好友及通知；切磋邀請與好友申請分開，另行檢查收件者、房間類型、撤銷、拒收及限流。 |
| dungeon-room-api.cjs、dungeon-room-stream.cjs | 現有dungeonRooms、dungeonRoomCodes、dungeonRoomMemberships、交易與串流可作A2/A5參考；不直接共享房間集合或改副本規則。 |

實際現有地圖：演武庭 courtyard 7×7、青竹幽徑 bamboo 9×7、古陣遺墟 ruins 11×9。只允許這三個ID；不以舊示意方形地圖覆寫。新地圖待後續階段。

## 資料契約

sparring-contract.cjs 為純伺服器模組，ENABLED=false；無路由或前端入口，亦無環境變數可意外開啟。資料版本1，模式sparring（與正式pvp分離）。

- sparringRooms：id、mode、rulesVersion、visibility、hostUid、settings、members（UID／team／ready）、matchId、revision、時間戳。初始waiting；預留waiting/ready/active/finished/closed/cancelled/expired。
- sparringMemberships：獨立UID→roomId，禁止借用tacticalBattlePlayers指標；A2交易保證唯一席位。
- sparringMatches：獨立matchId、roomId、settings、teams、seed、actors、clocks、revision、eventSequence、events、result。A0僅產生pending草稿；A4/B6需原子開始與可信快照，不能將草稿視為可戰鬥。
- sparringRoomCodes、sparringInvitations、sparringOperationReceipts、sparringHistory：保留獨立命名空間，尚未建表或持久化。操作收據以matchId+已驗證UID+operationId生成雜湊；A4後再加交易、過期、重送與跨場驗證。
- memberRoomView採允許清單與成員驗證；公開房清單另做最小投影。duelVitals依當前UID定位我方、對手，HP限制於0～最大HP、護盾不併入、未知私人欄位不輸出。這不是UI也不保證後續API授權。
- 1v1、單場、三個既有地圖；回合參數沿用；即時10/10、每秒1點、180秒為V2預設。公平最終戰力、技能秒數、護身成本、絕對答題期限、斷線期限、解鎖境界、儲存期限待後續階段，不提前定案。

## 隔離及驗收

本次僅新增伺服器模組、測試及文件。沒有修改server.js、public、正式PvP、試煉、魔域、武器、副本、現有權限、獎勵路徑或資料庫。切磋不發靈石、修為、功法經驗、武器、掉落、正式排行／勝率、日常任務；回合有效學習足跡僅在B7/B10以獨立去重路徑接入。正常同步不顯示灰色或正在同步，D19落實並驗證。

測試：node --test tests/sparring-contract.test.cjs。全站既有CI：.github/workflows/tests.yml（Node24、module versions、tests/*.test.cjs）及tactical-browser.yml（直橫式與原玩法回歸）。本階段不碰live AI、資料庫或Render。CI結果與提交以PR的實際Checks為準；不得將排隊或未執行寫作通過。

## 進度

A0：架構與契約已提交待CI驗收。A1–E24未開始。A0必要檢查通過後才能進A1（入口與大廳，未完成模式保持隱藏）。開發分支sparring-v2-stage0，以PR對main觸發既有CI，未通過不得合併；不部署Render。後續階段逐次記錄基準、提交、測試、CI與阻礙。
