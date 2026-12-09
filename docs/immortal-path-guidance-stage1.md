# 仙道晉升與修行引導：第一階段實際程式盤點
日期：2026-12-09。分支 Online。盤點期間讀取的 Online HEAD 為 01514a20da11de81fadaf1f8f33f8f36ca50ae2a；下列關鍵檔案 blob 可供比對。此階段只提交盤點文件，不修改運行程式、數值、獎勵、任務、資源版本或部署設定。第二階段開始前須重讀最新分支並檢查差異。

## 1. 現有權威資料與晉升流程
- `public/cultivation/quest-rules.js` (640cbebcd805b75fa81d2ad92e9919b98954c30e)：PATH/ PATH_REALMS/ PATH_STAGE、pathUnmetPrerequisites、earnedPathScore、projectPathCultivation、view。現行有效修為 totalScore 加 reserve 為累計修為；手動大境界晉升前有效修為最多停在下一門檻減一。不能以畫面百分比或 reserve>0 單獨判定可晉升。
- `realm-dungeon-gate.cjs` (ef23661cfcd09c96392d1f0ff9229275582a6548)：status 回傳 currentId、reserve、earned、next（id/realm/score/missingTasks/needsSeat/ready/locked）；locked 在此物件表示 earned 已達門檻，不是任務鎖定。next=null 表示無下一個晉升目標。真仙特例：next.score=1920，但前置任務及仙榜仙位仍須驗證；2640 是真仙階段的仙道精進任務門檻，不能當作一般下一境界門檻。
- `quest-api.cjs` (8ec3647e7c55d66b37bf4b67db564bc28915b91f)：GET /api/quests 及 POST /api/quests/claim 同一交易讀 users、questStates、tacticalBattlePlayers、tacticalManuals 等。API 回傳 quests.pathRows、quests.realmGate、balances。kind=promote 要求目標 ID 及伺服器 ready，原子更新 totalScore、realmDungeonGateV1、rankLevel、pathSatisfied；不等同領獎、不寫 pathClaimed。一般領獎另有去重。舊境界未完成條件可能仍阻擋新晉升；不可只看當前 group.completed。
- 真仙使用同學制 worldImmortals 仙位驗證。若已無 next，停止晉升提醒但不禁止既有未領任務獎勵。

## 2. 現行 26 項任務對應（非舊目錄 LEGACY_PATH）
依 PATH_STAGE 及實際 catalog 排列。下列門檻只記錄現況，不調整數值。武器副本任意難度皆計成功通關，不應標記成某個特定副本或難度。
| 所屬階段 | 固定 ID | 真實條件 | 現有 destination |
|---|---|---|---|
| 煉氣 | path-first-answer | 累計問道答對 1 題 | solo |
| 煉氣 | path-qi-five | 累計修為 20（含暫存） | solo |
| 煉氣 | path-meditation | 累計成功升級武器 3 次（靈兵精進；保留舊 ID） | weaponTraining |
| 築基 | path-foundation | 累計修為 80 | solo |
| 築基 | path-trial-first | 問道試煉第 1 關 | trial |
| 築基 | path-weapon-level-five-one | 持有至少 1 件 Lv.5 以上武器 | weaponTraining |
| 築基 | path-solo-ten | 累計問道答對 10 題 | solo |
| 築基 | path-weapon-dungeon-first | 累計成功通關武器副本 1 次 | weaponDungeon |
| 金丹 | path-golden | 累計修為 120 | solo |
| 金丹 | path-trial-five | 問道試煉第 5 關 | trial |
| 金丹 | path-weapon-level-five-two | 持有至少 2 件不同 Lv.5 以上武器 | weaponTraining |
| 金丹 | path-gate-nascent | 累計成功通關武器副本 3 次 | weaponDungeon |
| 元嬰 | path-nascent | 累計修為 240 | solo |
| 元嬰 | path-trial-ten | 問道試煉第 10 關 | trial |
| 元嬰 | path-gate-spirit | 累計成功通關武器副本 6 次 | weaponDungeon |
| 化神 | path-spirit | 累計修為 480 | solo |
| 化神 | path-solo-hundred | 累計問道答對 100 題 | solo |
| 化神 | path-gate-void | 累計成功通關武器副本 10 次 | weaponDungeon |
| 煉虛 | path-void | 累計修為 840 | solo |
| 煉虛 | path-gate-union | 累計成功通關武器副本 15 次 | weaponDungeon |
| 合體 | path-union | 累計修為 1320 | solo |
| 合體 | path-gate-tribulation | 累計成功通關武器副本 21 次 | weaponDungeon |
| 渡劫 | path-mahayana | 累計修為 1920 | solo |
| 渡劫 | path-gate-half-immortal | 累計成功通關武器副本 28 次 | weaponDungeon |
| 半仙 | path-tribulation | 累計修為 1920 | solo |
| 真仙／仙道精進 | path-immortal | 累計修為 2640 | solo |

資料依 metric 而不是 ID 字面或舊描述：score=earnedPathScore；solo=max(questProgress.totals.solo,totalCorrect)；weaponUpgrade=questProgress.totals.weaponUpgrade；trialStage=tacticalBattlePlayers.trial.best；weaponDungeonClear=weaponDungeonV1.clears 及 byDungeon 各 clears 加總；weaponLevelFive=tacticalManuals 的規則等級計數。claimed/pathSatisfied 可證明舊條件已達標。未解鎖任務只預覽。已達標但未領獎不應標為尚未完成。
文件差異：docs/quests.md 仍有每日閉關仙道任務及不再發副本券的敘述，但現行 PATH 將 path-meditation 改為 weaponUpgrade，兩項 weaponLevelFive 有 ticket 獎勵且 API 確實入帳。此階段不修改規則或獎勵；以現行程式為準，文件修訂待確認。劇情、洞天、已退役團本/舊鬥法不是有效仙道任務。

## 3. 既有 UI、導航、同步與缺口
- `public/cultivation/quest-system.js` (86d7cec7d7e173484012f0d0093cd00f4f6df9b0)：serverSnapshot 與 optimisticSnapshot 分離；promotionReady 只允許當前帳號的 serverSnapshot.next.ready。syncQuestIndicator 設 html.qa-realm-promotion-ready，首頁仙道紅點仍由可領獎判定；尚無滿溢/未完成條件的獨立提示。
- openView('path') 切 page-path、清除 selectedStage，journey 優先以 realmGate.currentId 選取，已有自動定位基礎；go(destination,q) 具 solo/trial/startQuizFlow、weaponTraining/openWeaponTraining、weaponDungeon/openWeaponDungeons。下一階段沿用，不新建導航或重複事件。pathMarkup 目前按當前 group 顯示進度與晉升按鈕，needsSeat 顯示仙位提示。
- `public/cultivation/quest-path-journey.js` (17767eed5768491bcbf3543928d19d2d5d0e4a7a)：分組與解鎖只讀資料；沙盒探索 planned=true，不得宣稱現已開放。
- `public/cultivation/home-wireframe.js` (6ec782625d4b7fe08d20913a58f433625884443b)：現有首頁仙道快捷入口轉接 openCultivationPathQuests；保持原位置。
- `public/cultivation/cultivation-theme.js` (6621f2d6b340dec83234a18d530f06b6cde02548) 和 `public/cultivation/xiuxian-live-sync.js` (0660d08da1aa17945cfd3cc4f26a9ce026158444) 都會寫 xiuxian-progress、xiuxian-progress-label、xiuxian-next 等現有 DOM。前者每 1200ms render，後者 stats-updated 更新；兩者只靠有效修為及小境界，可能在 19/20 等門檻前長期顯示尚差 1 點、或覆蓋新提示。第三階段須協調共同 renderer，不能以額外輪詢或單次 DOM 改寫掩蓋問題。
- `public/styles/quest-system.css` (975b98670dead3512272ea12b9d4880a7418f807)：已有金色 promotion-ready 動畫和 reduced-motion；需補滿溢區分及戰鬥/劇情抑制，保留原佈局。
- quest-system refresh 使用登入 UID、revision、busy、dirty，失效後 350ms debounce；非強制刷新僅首頁/仙道可見時請求。既有事件：user-data-ready、user-ready、quest-progress-updated、enlightenment-updated、story-chapter-completed、tactical-trial-updated、manual-growth-updated、manual-battle-settled、manual-loot、material-system-updated、stats-updated、visibilitychange；日期變更檢查不持續輪詢 API。第四階段須逐一追蹤實際結算 producer 與安全呈現點（尚未逐個驗證），不能假設這些事件涵蓋所有副本/玩法。
- promoteRealm 成功後套用 server balances、呼叫 showPathRealmPromotion、更新 UI 及 stats-updated，已有 `realm-breakthrough-feedback.js` 演出；失敗 dirty 重同步。後續需防止未確認成功、帳號切換、競態、重播等問題。

## 4. 第二階段實作契約
共用純狀態選擇器讀同帳號最新 serverSnapshot；缺失/過期/切換 UID 時不得聲稱可晉升。以 next.ready、earned>=next.score、missingTasks、needsSeat 區分 normal/tasks-complete/capped/ready/promoting/max；修為任務可列在 missingTasks，判斷其他條件完成需區分 metric=score 與非修為任務及仙位。保留 unknown/loading 安全狀態。使用 missingTasks 的 ID 對應 pathRows，不從紅點、已領數、當前 group 或 reserve 單獨推斷。下一階段先補純函式、單元測試及與現有 controller 的相容整合，確保舊 UI/規則不改；不要在此階段提前做新主頁區塊、結算彈窗或 analytics。提醒去重須使用 UID/目前與目標境界/事件或任務 ID，未實際呈現不應記為已讀；延後到安全 UI，劇情中禁止提示。跨裝置持久化須評估既有儲存能力，不可擅自新增不安全的客戶端寫入。

## 5. 驗收狀態
已完成：權威狀態、任務目錄及 destination、原有導航與主要 UI/刷新/晉升路徑的靜態盤點。現有測試入口 package.json: npm test、npm run check:module-versions；既有 quest-spotlight.test.cjs 包含 server-ready/帳號隔離的光效測試。第二階段應補滿溢邊界、任務先完成/未領獎、舊境界未完成、真仙仙位、最高境界、過期資料、切換帳號、重複事件測試。
尚未驗證：所有結算事件實際 producer、實機、CI、正式資料庫及部署；不宣告通過。第一階段沒有 runtime 改動，因此不需要更新資源版本。本文件的盤點不是正式發布核准。不合併 main，不主動部署 Render。
