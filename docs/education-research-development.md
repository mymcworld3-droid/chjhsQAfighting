# 青雲問道｜教育研究與 D1 資料治理（Online）
基準程式：5015f6388a1b567939b3fab419b2d26f6f8ae30b（2026-12-11）。第一階段為程式盤點、量測與預設拒絕研究資料存取；不是正式資料庫稽核簽核。後續階段不可因降低成本而丟失可信證據。不改獎勵、遊戲平衡、正式資料、部署或 main。

## 1. 資料流與邊界
瀏覽器 → Firebase A 身分／Render domain API → server-repositories → A（玩家／結算／經濟）、BD（洞天）、C（團本／戰鬥）→ D1Store / ReadBatcher → private Worker /query → D1。Firestore fallback 仍存在，正式後端與拓撲須由授權維運者核對。A/C 跨庫投影非同一 SQL 交易時可能漏送，不視為全量。
可信題目／收據 → 伺服器驗證身份、題目、提交、防重放 → 原有遊戲交易 → writeVerifiedSample → playerAnalyticsEvents → 管理 API 依日查詢、learning-analytics.summarize → 學習分析。遊戲交易/收據是權威，分析投影不得反向影響獎勵。
非可信客戶端行為 → player-analytics-client → /api/analytics/{visit,event,presence,realm-reminder} → 日摘要／逐筆事件。出題與助手服務結果 → learning-analytics.observe → 非阻塞營運事件。分析資料、教學用途、運營用途、研究授權三者分離。

## 2. 儲存清冊（程式依據；非正式庫完整清單）
SQL migration 0001–0006；現有 documents(namespace,path,collection_path,id,data,version,updated_at)、document_versions（含 tombstones）、collection_versions、d1_version_guard；管理搬遷 jobs/tasks/documents；collection_inventory、players、caves、battle_rooms 檢視。保留版本與收據，不得當垃圾清除。
詳細逐檔字面 collection/doc 與 API 路徑、動態引用位置、分析寫入位置由 scripts/audit-education-data.cjs 產生 JSON。它不讀正式資料、不取出題目正文或玩家欄位值；動態名稱、歷史遷移集合與外部寫入需額外核對。以下為用途及權威資料字典，涵蓋已核實的重要來源；實際集合筆數、大小及未使用集合尚未知。

| 類別／代表集合 | 主鍵／重要欄位 | 來源／用途 | 分級／保留 |
|---|---|---|---|
| A users、playerProfiles | UID、stats、設定、教育程度 | 角色權威、學習範圍；不是研究成績 | 核心個資，既有帳號生命週期 |
| A exam_logs | 收據或日／場次 ID、uid、時間、題目／答案（依路徑）、正誤；部分舊路徑含 email | 教學履歷、結算；和分析事件可能重疊 | 私有業務資料，不整批複製至研究庫；逐路徑驗證 |
| A tacticalManuals、tacticalBattlePlayers、tacticalBattleRooms、questStates | UID／room、裝備、狀態、收據 | 戰棋、任務、試煉；非學習事件 | 核心遊戲資料，不改 |
| A/BD/C rooms、raidRooms、dungeonRooms、sparringRooms、sparringMatches、sparringInviteIndex | 場次、參與者、版本、結算／邀請 | 權威玩法狀態、即時讀取 | 原有業務生命週期；禁止以分析 TTL 刪除 |
| A products、marketListings、gameConfig、worldImmortals、system | 商品／設定／公告 | 遊戲與運營 | 核心設定／帳務，不改 |
| A/BD 好友、allianceFriendChats/messages、friendRequestInboxes/Outboxes、global_chat | 對話、邀請、身份 | 社交；不收正文作教育研究 | 私有或依原規則公開，獨立生命週期 |
| BD dongtians、dongtianIndex、dongtianPlays、dongtianReports | 洞天／索引／作答／回報 | 教學、玩家內容 | 分清作者、遊玩者與公開範圍；待驗證可信作答 |
| A launchCelebrationDefinitions/Players/Totals/Testers/Audit | R.ID、uid、16 分片、grant/receipt、答題 hash、資格 | 慶典交易與總量 | 核心活動帳本，不刪、不複製作答；分片唯讀展示待優化 |
| A playerAnalyticsVisitors | 伺服器 visitor ID、first/lastDay、首題 | 訪客轉換 | 假名化運營，非研究；目前未有完整 TTL |
| A playerAnalyticsPlayers | uid、first/lastDay、seenDays、totalAnswers、firstQuestionAt/firstThreeAt、socialDays | 營運留存／漏斗 | 現有累計有客戶端自報，不作可信分數；未有完整 TTL |
| A playerAnalyticsDaily | hash(uid:day)、uid/day、answers/starts/social/loadFailures、presenceAtMs/Seconds/Hours、verifiedBattles/Wins | 日摘要，部分自報與可信混合 | 聚合；既有未有完整 TTL，未來分欄、核准後分級保存 |
| A playerAnalyticsEvents | 收據／事件雜湊、type、uid（部分無 UID）、day/at/expireAt、mode、learning/balance | 可信與營運混存，詳見第3節 | 現有 90 日原始事件；已索引分批清理 |
| A playerAnalyticsDeletionFences | hash(uid)、blocked/complete/version | 防刪除後復活 | 安全 metadata，非匿名；不得任意清除 |
| A questionQualityQuestions / questionQualityTotals | questionKey、confirmed、問題分類、分片總量 | 已確認錯題排除與品質 | 不保存額外題文於研究事件；品質更正需要對帳 |
| A questionErrorCompensations | 回報收據、補償 | 獎勵權威 | 不重算、不刪收據 |
| A adaptiveScopePlans、users.stats.adaptiveLearningV1 等 | scope／策略、學習狀態 | legacy 自適應 | 研究接入／可信性待核實 |
| A adaptiveEngineBetaV1_* | scope/job/queue/attempt/mastery/report、scopeHead/work/delivery/dispatchState/prefetchControl、studyHead/Event/Scheduler/Correction/ReportMeta/Rebuild/LocalWrong/Feedback、deletionFence；共享 edition/section/concept/source/reference/question/review | Beta 私有／共享資料契約；動態前綴見 adaptive-learning-engine-beta-store.cjs | server-only；不可假定正式已開啟；獨立清除與資料版本 |
| A sparringQuestionBuffers、其他題目緩衝 | 題目、有效期限、UID或範圍 | 出題供給，非答題 | 不複製題庫；到期依原規則 |
| Firebase Auth／Storage | 身分／媒體物件 | 不屬 D1 文件搬遷 | 不另收研究身份或媒體 |

## 3. 事件資料字典與可信度
| type／來源 | 欄位與語意 | 分級／處置建議 |
|---|---|---|
| verified_answer | uid,day,at,mode,correct:boolean,learning?；ID hash(analytics-v2,kind,mode,uid,receipt) | B 可信觀察，不是正式考試；不可按客戶端 answer_completed 重算 |
| verified_battle／verified_exit | mode,outcome,balance? | 遊戲參與／結算，非學習分數 |
| battle_completed／dungeon_started／dungeon_exit | mode/outcome/phase,收據雜湊，balance? | 已驗證結算／跨庫投影，覆蓋不完整；防重 |
| question_started／answer_completed | uid,mode,at,eventId-derived ID | C/D 客戶端自報，只供漏斗；獨立可信作答已覆蓋的路徑待停逐筆雙寫 |
| social_participated | uid,mode,at | C 自報參與，不是合作學習證據 |
| question_load_failed／app_load_success／app_load_failed | uid,mode,at；可選 device 粗類別/loadMs | C 診斷；改日／時分桶，不保存逐次成功 |
| presence | playerAnalyticsDaily 的 presenceAtMs,Seconds,Hours | C 活動估計，非實際思考時間；60秒取樣、45秒跨頁去重 |
| learning_operation | kind:generation/helper/report,day,at,expireAt,source,status,subject,issue,durationMs,review | 無 UID，非阻塞最多120次/分鐘、32在途，可能漏記；適合分時聚合，不是助手學習成效 |
| economy_flow | source,day,at,amounts,loot?；收據 ID | 遊戲經濟，不納學習結果 |
| realm guidance events | 日觀測／提醒目標、類型、任務與動作，固定 ID | 引導使用，非教育成果 |
| research assessment（未實作） | 計畫版本、同意、平行題、前/後/延遲測驗、固定評分 | A 研究證據；正式研究授權前禁止寫入／匯出 |

learning metadata v1: qualityHash（確認錯題排除）、subject、grade（課程年級，不等同實際年齡）、publisher/chapter（唯一教材符合時）、concept（核對課綱）、points（最多8）、form、difficulty、questionHash（正規化題幹）、elapsedMs（建立至作答，含預載）、version。缺值為未知；期間內首次不是終身首次；知識點可重疊；同題不同版本仍需品質版本欄位。原始問答、AI 對話、email、IP、UID 不匯出。

## 4. 可信作答接入查核
| 路徑 | 已確認的程式／收據 | 待處理 |
|---|---|---|
| 問道試煉、武器副本、戰棋鬥法 | tactical-combat-api.cjs: logId + writeVerifiedSample（trial/weaponDungeon/duel） | 正常、重送、失敗、中止、各類型完整對帳 |
| 多人副本作答 | dungeon-quiz-api.cjs: q.id，既有驗證交易 | 核對 C→A 分離、同題跨場次 ID |
| 切磋 | sparring-quiz-service.cjs: hash(match.id,round,q.id)；sparring-history.cjs 結算 | 雙方各一份，不能重算戰鬥事件 |
| 閉關 | daily-meditation-api.cjs: runId:q.id | 舊日摘要 exam_logs 非逐題，分開 |
| 試煉之塔 | martial-trial-api.cjs: settled.logKey | 錯題重審與原始作答分開 |
| 化身問鼎 | immortal-challenge-api.cjs: logKey | 不複製舊 log 中 email |
| 悟道 | enlightenment-trial-api.cjs: pending.id | 核對各題型、異常收據 |
| 一般問道／慶典 | solo-question-receipt.cjs HMAC 綁 UID、題幹與選項；launch-celebration-api/store 的 freeAnswer/prepareActivity | 目前未找到一般問道統一 verified_answer 寫點；不能把慶典貢獻或客戶端自報視為完整可信資料；第二階段驗證防重及補點 |
| 問道助手 | server.js /api/question-helper observe('helper') | 目前只有匿名營運結果，不能與後續個人表現連接 |
| 出題／回報 | server.js generation、question-report-api.cjs observe('report')、quiz-scope-exclusions.cjs | 服務結果不是學生作答；重送可能重算 |
| 自適應／洞天／舊玩法 | adaptive-learning-api.cjs、Beta study ledger、dongtian/teacher routes | 驗證權威收據、上線狀態及跨庫覆蓋後接入 |
| 慶典開山試煉 | 正式 tactical 戰場；legacy trial-start/action API 410 | 核對是否落入既有 weaponDungeon/trial，不另造學習事件 |

每個路徑後續須核對 accepted unique receipts、分析投影、缺失、重放、跨分頁、測試帳號排除。現有 writeVerifiedSample 確定性 ID 可覆蓋同 ID；不是已證明跨模式全域唯一，也不能靠 ID 推定 exactly-once 聚合。

## 5. 成本風險優先清單
- P0 player-analytics-api.recordEvent：先讀 player，再交易讀 event/player/visitor/daily/fence；新事件寫 player（有變更才更新）、visitor（有變更）、daily、event。每題的 question_started + answer_completed 可能與 verified_answer 重疊；不先關閉，以免破壞漏斗。
- P0 launch-celebration.js：refresh(false) 30秒、refreshPromise 合併；page-home/gameplay onHome(live(state)) 期間強制刷新；status transact 設定1 + owner/fence/user3 + evidence4 + allShards16 =24 邏輯文件，另可能有 native room 和寫入/索引/retry。collection 仍讀 config/owner/fence/user/單分片；稱號客戶端60秒快取、每批最多50、server publicTitles 無共用快取。倒數、CSS 動畫、靜態資源預載不讀 D1。
- P0 d1-store._watch：預設5秒，集合版本不變省全查詢，文件仍讀；共用 watcher、unsubscribe、backoff 已存在。單寫者模式至少60秒須先驗證部署拓撲；多寫者不得任意延長活躍戰鬥讀取。watch-many 最大64、SSE 5分鐘重驗、初始讀及斷線續接成本待量測。
- P0 /api/admin/player-analytics/{learning,system,insights,...} 大量 scan 型報表（每主要集合上限12000，部分2000），learning 查 confirmed 2000；超限不代表完整。依 type/day、uid/day 與實際 EXPLAIN 專用索引；改增量聚合前先定義正確性。
- P1 recordOperational 每次服務回應另寫事件；有界但非必然去重；將高頻成功改分時聚合，失敗率分母不丟。
- P1 /api/data 已認證 API、profile、status 專用頻率/併發限制；不可把登入或單次批量上限當作防濫用已完成。第四階段處理。
- P1 analytics retention 原始事件90日、有界500筆、登入觸發/冷卻；Worker cron 預設空，正式需核對是否仍有舊排程。刪除本身有讀寫成本；第一階段不改清理。
- P1 D1 gateway 交易含版本 guard、collection version、index 寫入，不以 logical writes 或 HTTP 數推論計費列。

## 6. 本階段量測契約
d1-usage.cjs process-local bounded counters；不寫 D1、不保留 SQL、bindings、UID、路徑參數、token、內容。gateway:all 實際 Worker 回傳 metadata（成功部分）與批次數、SQL 敘述數、錯誤批次數、耗時；gateway-feature:<固定功能> 每敘述已知 read/write、缺 metadata 敘述、失敗敘述、觸及批次數。跨功能合併相同 SELECT 計入 shared-read 一次；同批不同 SELECT 分別歸因；批次觸及數不可加總，已知列數及敘述數可對帳。d1-watch 背景輪詢與 analytics-retention 分開；sparring-websocket 保留。transaction-attempt/retry 計現有兩層交易重試，不新增重試，不涵蓋所有外部服務交易。API latency 由 system-analytics 固定標籤統計，P95 是直方圖上界。失敗或 missing metadata 的實際計費未知；不將零當完整數字。程序重啟歸零、跨 instance 未合併；Worker 自身 cron/搬遷或外部 SQL 可能不經 Render 監控，需 Cloudflare 對帳。
原有 POST /api/admin/d1-usage 及系統管理報表仍須有效 A token 與 fresh users.isAdmin；無新增公開 API。管理介面區分總量、功能列及重試。

### 隔離基準
- node scripts/audit-education-data.cjs > education-inventory.json
- node scripts/baseline-education-d1.cjs > education-d1-baseline.json
- node --test tests/d1-feature-usage.test.cjs tests/game-d1-realtime-optimization.test.cjs tests/d1-store.test.cjs tests/operations-insights.test.cjs
- 新 CI workflow 在 fresh checkout Node 24，SQLite :memory: 套用 repository migrations，真實 D1Store/慶典 service 及題稱號讀取。測量 first-status、20次 unchanged-status、20次 collection、5次 50-title batch：SQL statements、transport、SQLite returned rows/changes、交易重試與 elapsed；無 Worker meta 就輸出 null，不以 SQLite changes 或返回筆數充當 Cloudflare 計費。fixture 不是學生資料；不可寫入正式庫。
- 基準須記錄 commit、node/runner、workload version、樣本數、metadata coverage、錯誤；後續同條件前後比較。真實隔離 Cloudflare D1 同樣工作負載（另建 database/Worker、明確授權，禁止 prod id/token）、真實瀏覽器活躍/閒置/多分頁/斷線、管理報表與受控答題/助手流程、p50/p95、各 feature SQL rows、Worker request；正式資料僅查聚合及帳單，不取明文學生資料。尚無 Cloudflare 權限、正式拓撲/用量與實際基準結果簽核；CI artifact 產生後方可記實測。不存在實測即標未測，不能先填示意成本。

## 7. 保留政策與研究隱私（提案，尚未生效）
| 類別 | 現況 | 擬定政策 |
|---|---|---|
| 操作成功、重複 UI 事件 | 原始90日 | 不逐筆保存，必要聚合；一般操作7日 |
| 系統錯誤／營運聚合 | 混合90日／程序記憶體 | 錯誤14日、聚合180日 |
| 可信逐題原始資料 | 90日 | 一般90日，先完成對帳聚合；授權研究按核准期間（180日為提案） |
| 每日個人學習 | 尚未完整TTL | 365日提案、可撤回與刪除 |
| 研究前後測、假名化縱向資料 | 尚無正式研究集合 | 按研究計畫同意、到期刪除、不得無期限 |
| 真正匿名群組結果 | 未驗證 | 核准後依研究需求；小群組及差分披露檢查 |
| 權威交易、帳號、版本、刪除 fence | 原系統規則 | 不套分析 TTL；明確備份/重放證據後審核 |

未成年保護：正式研究與一般遊戲運營目的分離。研究角色需額外授權，不以 isAdmin 自動取得研究匯出權；知情同意、監護人同意（依適用情況）、倫理審查及退出/刪除程序由研究主持人確認。研究 ID 為計畫專用隨機假名，映射表另行受限；hash UID 非真正匿名。預設不採集姓名、email、IP、自由文字、AI 對話或裝置指紋。公開群組預設至少10人、內部至少5人，仍須防交叉篩選差分。不得將研究同意綁獎勵或限制一般遊戲。
第一階段已在 D1 通用 browser API 對 learningEvidence/learningDaily/learningConceptState/learningFollowup、research*、analyticsOperationsDaily 預設拒絕（包含 generic admin）；未開放研究寫入、讀取、匯出或建立新集合。這不是完整研究授權系統。正式 Firebase Rules、研究 consent/withdrawal、專用角色、刪除 fence 與新增資料清除、備份恢復需第三/七階段完成並獨立驗證。現有運營個別履歷仍受既有管理權限，不得直接當研究資料。
 
## 8. 十階段路線及門檻
1. 盤點、量測、字典、成本基準；取得隔離基準、動態集合清單、既有CI、正式環境阻擋清單。
2. 可信作答統一，逐路徑收據對帳、跨玩法防重、舊客戶端逐步退場；缺失不填零。
3. 分級保存、增量聚合與 checkpoint、品質更正重算、刪除/fence/備份；先隔離 migration，不改正式庫。
4. 全站節流：慶典讀寫分離、共用統計、稱號快取、頻率/併發限制、背景 watcher、管理查詢；保留戰鬥即時性，對照基準。
5. 知識點模型：長期首次、新題、難度、樣本量與不確定性；不以重複題推論掌握。
6. 錯題修正、新題遷移、1/7/30日保留及助手後獨立作答；無追蹤不算錯、輔助作答不當獨立。
7. 研究計畫及授權、角色、測驗版本、前後測與退出、倫理審查；先審查再收集，非研究玩家不受影響。
8. 教育研究區：十個子區、真實資料、樣本／缺失、配對分析與效果量；觀察不等同因果。
9. 匯出：群組 CSV、MATLAB 可讀假名配對（另授權）、圖表、報告、字典、稽核；不帶 UID/email、避免公式注入與重識別。
10. 完整回歸、隱私/安全、成本、效能、資料統計與真機驗收；獨立批准發布、回滾、禁止自動合併或部署。
建議門檻（需第一階段基準確認）：重複/無效/測試樣本混入0，可信收據對帳≥99.9%，標準題庫知識點≥95%，低價值逐筆事件減少≥80%，非必要讀減少≥50%，分析額外寫減少≥40%，報表p95≤3s，答題交易p95增加≤5%。不得降低證據或測試標準。

## 9. 第一階段驗收狀態
已實作：source inventory runner、資料字典/路徑盤點、功能監控、測試與隔離基準 runner、研究保留命名空間預設拒絕。未變更事件採集行為、遊戲交易、TTL、正式 D1、研究資料及部署。
待核實：完整分支 inventory artifact、CI 結果、隔離 SQLite artifact；正式 D1/Worker meta、帳單、資料集合實際數量/bytes、索引 EXPLAIN、Render 確切部署 SHA、真機/跨 instance 工作負載、研究授權及 Firebase 正式規則。尚未取得不能簽核第一階段全部門檻。第二階段開發前保留此差異清單，不使用假資料作實測或對外報告。


### 2026-12-11 第一階段隔離驗收紀錄
- 受測提交：`fc4cea900e386a65b35fdf9ea952eaead9c793ab`；[Education research D1 baseline](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48707913068)，Node.js 24.22.3，fresh checkout、SQLite :memory:。
- 專項測試 55/55 通過；已產生 [education-isolated-baseline](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48707913068/artifacts/16483892737)（含來源盤點與成本基準）。這是隔離實測，不是正式學生資料。
- 首次慶典查詢：1 次操作、3 批、30 SQL、8 SQLite 變更列；重複查詢：20 次、40 批、480 SQL、0 變更列；收藏：20 次、40 批、100 SQL、0 變更列；50 人稱號：5 次、10 批、250 SQL、0 變更列。共 46 次操作、93 批、860 SQL、8 變更列。Cloudflare rows read/written 未取得，不以 SQLite 數字替代。
- [完整回歸](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48707912944) 尚未通過，9 項失敗：快取版本契約2、開山劍退身動畫1（-0/0）、副本鏡頭 fixture2（export 語法）、武器副本頁面4（含恢復入口／境界選擇）。[武器副本專項](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48707912853) 亦未通過。未降低門檻或更改測試以宣稱全綠。盤點階段前 Online 的全站回歸也為失敗，但不能據此證明目前每項失敗均屬既有。後續需逐項修復與重新驗證。
- 第一階段程式與隔離證據已交付；正式 D1 及全站驗收仍阻擋完整簽核。未修改遊戲平衡、正式資料或 TTL，未開放研究匯出、未部署 Render、未合併 main。


## 10. 第二階段：可信學習證據整合（開發中）
### 實作與相容性
- 原有 playerAnalyticsEvents 保持單一營運分析集合，不新建平行研究資料庫，不改 90 日 TTL。新權威作答增加 evidence.schemaVersion=2、source、receiptHash、assistance、authority；舊資料仍可辨識為原始版本。現有固定 mode/receipt ID 不重新命名、不回填不明來源。非答題結算保持原有格式。
- 一般問道新 HMAC 收據加入伺服器 issuedAtMs。題幹、完整選項集合、UID、收據皆由 HMAC 綁定；7 日有效期僅限新增分析提交，不改既有題目結算／慶典有效期。未簽發時間的舊收據、客戶端任意 bank draw ID 不當新可信提交。選項正誤由伺服器計算，不接受前端 isCorrect。signed-submission 不是權威結算，報表分列，無法證明獨立作答或學生未抄答案。
- 保留原慶典 earning 路徑與獎勵；活動之外，原有已驗證 /api/launch-celebration/solo 路徑可 evidenceOnly=true，絕不結算活動獎勵。前端舊慶典路徑已排隊時不再另發 evidenceOnly；非慶典於既有作答保存後送出。仍屬 best-effort 網路回報，不能宣稱完整覆蓋。
- 同一新簽章共享題於一般問道／問道試煉共用 uid+簽章的 canonical hash；交易讀既有紀錄，重送不覆蓋先前提交；權威戰場結算可升格該文件並以實際結算正誤為準。先結算後重送一般問道不降格。不改戰場 exam_logs、skip、修為、令印與防重領規則。
- Beta standalone finishStudy 對真實 terminal answer 新增投影，與原 attempt/studyEvent/terminal 同交易；跳過、invalid、重播不新增；game-bound 路徑由既有戰鬥 writeVerifiedSample 投影，不雙計。保留 registry questionId、revision、概念 ID、伺服器已觀測提示，未知輔助不當獨立作答。Beta 後續撤銷／品質修正尚未與全站品質對帳，標記 beta-correction-unreconciled，排除於知識點成效比較；原始可信結算數仍是觀測到的交易數。Beta 清除流程追加僅限 owner 且明確 betaEvidence 標記的投影清理；不執行正式清除。一般 analytics fence 持續有效。研究授權／匯出仍未開放。
- 已修正第一階段九個全站回歸失敗對應的快取版本同步、測試 fixture ESM 載入、動態 tactical import 版本與 -0/0 比較。保留原本所有行為斷言，另補新對帳測試。最後 CI 尚待查核，不以提交推定通過。

### 逐玩法對帳與剩餘限制
| 路徑 | 第二階段狀態 | 仍需驗收 |
|---|---|---|
| 一般問道（新簽章題） | 已驗證提交、與共享戰場去重 | 正式權威獎勵結算遷移、斷線可靠投遞、簽發覆蓋率；未將客戶端題庫 UUID 視為權威 |
| 慶典 | 既有活動收據與一般簽章共用投影；evidenceOnly 不發獎 | 活動期／非活動期真機、正式帳本對帳 |
| 自適應 Beta | standalone 新投影，game-bound 沿用戰場；提示／題目版本 | 撤銷／修正投影對帳、正式開啟狀態與真實資料 |
| 問道試煉／武器副本／戰棋 | 原有權威樣本加 provenance；共享簽章 canonical | 全遊戲逐路徑對帳、測試帳號過濾舊資料 |
| 多人副本、切磋、閉關、塔、悟道、化身問鼎 | 原有權威交易經共同 writeVerifiedSample 增加來源與收據雜湊 | 正式覆蓋率及跨庫／同題跨場次鍵稽核 |
| 清霜團本 raid-room-api | 已定位 C 交易的 lastPlayerResolution、actionId、加密題票 | 尚未接入 A 分析：需 durable cross-store outbox、刪除 fence 及重送對帳，不能僅靠 post-response best-effort 宣稱完整 |
| 洞天、legacy duel、舊題庫／舊自適應 | 尚未確認完整可信結算 | 後續補權威收據，不從 exam_logs 或客戶端自報推造 |
| 問道助手 | 仍僅營運觀測 | 第六階段接入伺服器提示與後續獨立新題；不保存對話 |
保留既有 question_started/answer_completed、exam_logs 及營運事件；現時未達完整替代門檻，不停止寫入，不宣稱 D1 減量。新簽章證據增加必要的讀寫成本；後續依實測取捨。

### 第二階段驗收
- tests/learning-evidence.test.cjs：真實 HMAC 驗證、改題/跨帳號、過期、SQLite concurrent/replay、管理員與刪除 fence、不改獎勵、共享題升格及小群組；既有 Beta stage21/22 測試追加 terminal/replay/hint/skip/清除對帳。
- scripts/baseline-education-d1.cjs：保留第一階段四個 workload（共46次、93批、860 SQL、8 SQLite changes 基準），新增一次新簽章與20次重送，要求1筆證據、重送零 SQLite 變更。Cloudflare meta 缺失維持 null；不得把 SQLite 變更當正式計費。
- 尚無正式 D1、全玩家收據或研究同意資料；完整第二階段驗收尚待 CI、跨玩法對帳、正式環境隔離驗證。未合併 main、未部署 Render、未操作正式資料。


### 第二階段 CI 複核（2026-12-11）
受測提交 0f6d6a30621a5dcce1f6bf26687a6588735e3135。Education research D1 baseline 150/150 通過（run 48716133540）；Cultivation regression、weapon dungeon preload Chromium/WebKit、realm guidance 皆通過。切磋 browser run 48716133532 查核時仍進行中。第一階段九項回歸失敗已排除。隔離四項原基準仍為93批、860 SQL、8 SQLite changes；簽章首次作答4批、9 SQL、5 SQLite changes，重送20次60批、60 SQL、0 changes，仍只有一份證據。正式 D1 列數未知。第二階段未完成一般問道權威結算、跨庫團本 outbox、洞天與舊題庫等覆蓋，不停用舊事件。

## 11. 第三階段：分級保存與每日聚合（隔離候選）
- learning-daily-aggregation.cjs：只供內部隔離驗證，無 HTTP route、無排程、自動執行或管理報表接入；預設 enabled=false。使用既有 D1 A repository，僅接受過去89日內已結束的台灣日期。現有 90 日原始事件 TTL 不變。無法證明完整歷史，coverage=observed-retained-source-only；不能推論正式學生全量。
- learningDaily 每位 owner/day 一個有界文件（schemaVersion、uid、day、status、cursor、sourceVersion、qualityVersion、scanned、counters、coverage、updatedAt）。每批最多100筆，預設50，掃描原始 event ID 排序；交易同時讀取來源與品質集合 revision、owner、deletion fence，原子提交計數及 cursor。重啟從 durable checkpoint 繼續，相同版本完成後重跑不寫入；若來源或品質 revision 改變，從頭重算而非加總到舊結果。因目前使用全集合 revision，其他帳號的寫入也會失效，高流量可能頻繁重啟，須在下一階段改細粒度 dirty-day/outbox 或封存契約後才允許正式排程。
- 不將 verified_submission 混進 verified_answer；各自保存 observed/correct、notFlagged/notFlaggedCorrect、confirmedInvalid、unresolved、missingQuality、unknownMetadata、固定難度/玩法/輔助分桶；客戶端自報僅 ignored，不重算作答。notFlagged 表示未被目前品質資料標記，不代表人工審核有效。未解決 Beta 品質修正及缺少 hash 不計入 notFlagged。尚未建長期首次或精確知識點聚合，不儲存題幹、答案、完整對話、題目 hash 清單。原始 canonical receipt 仍是唯一來源。
- migration 0007_learning_daily.sql：窄索引 uid/day/id，支援 owner 清除；只在 CI SQLite 套用，未執行正式 migration。現有 source uid/day 索引沿用。既有 analytics-privacy.purgeOwnerBatch 增列 learningDaily，原 fence 阻止刪除中／已刪除帳號重建；通用 browser API 仍拒絕 learningDaily（包括 admin）。隔離備份模擬驗證保留較新 fence 可阻止重建；真正備份復原須先重放 fence 並清掉已恢復的私有原始資料、完成對帳，才可開放。尚無正式備份/restore 授權或演練。
- RETENTION/retentionDecision 僅提出分類審核結果：操作7日、錯誤14日、營運聚合180日、可信作答90日、每日摘要365日。未核准或未對帳不得列為到期候選；權威/研究/fence 保護，不觸發實際清除，不變更目前 TTL。舊原始證據在現行90日清理前若未完成可驗證封存，不能宣稱365日歷史可重建。第三階段正式啟用前需設計封存、品質後續更正、政策授權、停止/回滾與來源逐日對帳。
- 修正第一階段實際 D1Store 建立 ReadBatcher 時未轉交 features options 的缺口；加入真實 adapter 跨功能合併測試（shared-read 只計一次）。
- tests/learning-daily-aggregation.test.cjs：分頁／重啟、重跑、來源升格、品質更正、owner 刪除與隔離、較新 fence 防重建、保存政策、真實 read-batch 功能歸因。scripts/baseline-learning-daily.cjs：120 筆隔離樣本的原始查詢、三頁建置、重跑、直接讀摘要（僅 fixture，非正式 freshness 安全報表）、品質修正重建，紀錄 SQL/批次/SQLite 變更；無 Cloudflare meta 則 null。既有第二階段 workload 與測試保留。
- 本階段尚未啟用正式聚合、清理、研究授權、匯出；須完成 CI 與成本量測後才簽核隔離候選。正式跨玩法收據覆蓋、權限及保留政策、Cloudflare D1 實測、高流量細粒度 checkpoint 與封存仍為發布阻擋事項。未修改遊戲平衡、未合併 main、未部署 Render。


### 第三階段隔離驗收（2026-12-11）
受測 SHA 11cc7aa83b36e0dd46f7f3977610655d3c052d74：五個 push workflow（教育專項 48718125908、全站回歸 48718126425、武器副本 48718125937、仙道引導 48718126754、切磋 48718126105）全部成功。教育專項155/155。原四情境仍為860 SQL/93批/8 SQLite變更列；簽章首次9 SQL、20次重送60 SQL/0變更列。每日120筆原始查詢1 SQL/120返回列，建置45 SQL/15批/21 SQLite變更列，重跑9 SQL/0變更列，品質重建44 SQL/13批/21變更列。摘要直接讀取1 SQL/1返回列但非正式 freshness 驗證。Cloudflare rows_read/rows_written 未知。

## 12. 第四階段：成本最佳化候選（未正式部署）
- 聚合：以 owner/day 的有界事件 ID/version/相關 confirmed 品質旗標快照取代整個集合 revision。最多2000筆，超限拒絕而非截斷。交易內以 SQL 版本 guard 再核對快照，保留個別來源版本與 owner/deletion fence；每批最多100筆，IN 查詢每組30。無關玩家／品質變更不重啟；相關插入、修正、刪除或簽章升格使 checkpoint 重建。每頁仍讀整個 owner/day 的輕量識別與版本，不能宣稱 O(1) 成本；超大日資料須另設分區。原有摘要沒有 fingerprint 時重新建置。無正式排程。
- 封存：verifyForArchive 檢查當前完整摘要與來源/品質指紋是否吻合，始終返回 deletionAuthorized:false。僅表示當下對帳完成，不是持久封存，不可在原始90日到期後重建已過期證據；仍需經授權的保留與品質更正證據、備份/restore 演練。未改既有清理與 TTL。
- 慶典：一般回首頁/歷練沿用30秒前端快取，隱藏頁面停止非必要刷新，錯誤退避（429 60秒）。明確兌換、戰場結束、時間邊界仍保留必要刷新；不變更結算／獎勵。
- 全服統計：D1 status 對貢獻未達20題者使用15秒共用展示快取，16 shard 以一個有界 IN 查詢載入；自己的 shard 始終交易即時讀。符合20題者與所有兌換仍交易內讀完整權威 shard，禁止使用展示快取決定獎勵。提交後依集合失效；其他程序最長15秒展示延遲。稱號共用同一有界快取，公開名稱之外不快取私有資料；local commit/delete 失效。LAUNCH_DISPLAY_CACHE=0 可關閉。既有權威結算未變更。
- 慶典 API：驗證身份後僅 status/collection/profile 套用 per-process 帳號頻率及併發限制（前兩者30/分鐘、profile90/分鐘；每帳號每端點4個在途、全程序128；最大8192個 key，過期回收；429 Retry-After 60）。不對答題、獎勵兌換或戰鬥施加這些限制。LAUNCH_READ_LIMIT=0 可回滾；非分散式防護，不能抵擋所有高頻登入或多帳號濫用。
- 即時監聽：沿用 hidden/pagehide 暫停、活躍戰鬥正常頻率；重複 pause/resume 和不變 visibility 不重建連線。不調整戰鬥 pollMs，不宣稱全站監聽減量。需實機比較多頁/斷線。
- 學習與系統報表：僅查各自使用的事件 type 與日期範圍，保留原 cap 和 truncated 標誌；0008_analytics_event_type_day.sql 為隔離索引候選，尚未在正式庫套用。未全面改寫營運/經濟/平衡報表；不以仍有品質 cap 的報表作完整研究證據。
- 分析寫入：recordEvent 改在交易確認 player 不存在時才取建立日期，移除重複 player 預讀，不改事件計數與收據。保留所有既有客戶端事件直到可信覆蓋對帳完成；未實施逐筆停寫。
- 隔離比較：原 workloadVersion=1 四情境及簽章 first/replay 保留；加入 phase1-3 已測基準與第四階段 unchanged status <=200 SQL、title-batch-50 <=50 SQL 減量斷言（正確性斷言保留），新增共享快取獎勵資格、title invalidation、頻率/併發、跨 owner/day 噪聲、相關 race、封存拒絕測試。每日 build/rebuild 原 workload 仍保留。第四階段數字須以 CI log/artifact 實測確認，不能先宣稱達標。
- 阻擋：新 CI、Cloudflare 實際用量/部署拓撲、細粒度長期封存及品質修正、全站權威收據完整覆蓋、分散式限流及管理報表全量、研究授權尚未完成。未操作正式玩家資料、未套用正式 migration、未改戰鬥平衡、未合併 main 或部署 Render。


### 第四階段實測複核（2026-12-11）
受測 SHA 170c15f8ed2285172a21b0e3d2fcc8cf2aab5ba1，五項 push CI 成功，教育專項 [48719801673](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48719801673) 182/182。相同 workloadVersion=1 四情境：首次狀態16 SQL/4批/8 SQLite變更列；20次重複狀態181 SQL/41批/0變更列；收藏100 SQL/40批/0變更列；五次50人稱號50 SQL/2批/0變更列。合計347 SQL/87批/8變更列（原860 SQL/93批/8變更列，SQL減59.65%，不是Cloudflare費用減幅）。簽章首次9 SQL，20次重送60 SQL/0變更列維持不變。每日120筆建置41 SQL/12批/21變更列（原45）；重跑6 SQL/3批/0變更列（原9）；品質重建41 SQL/12批/21變更列（原44）。正式 D1 rows metadata 未取得。
另查 23379e8 的 Launch celebration browser Chromium/WebKit 均失敗：舊斷言只允許3盞燈籠。0cab65d 更新為3主+2遠景、全部動畫及 reduced-motion 驗證後，兩瀏覽器一般玩家流程通過，但管理員仍在舊「所有兌換按鈕禁用」斷言失敗。現行需求/服務規則明確允許管理員專用錢包兌換本人商品，不計入全服；1dd201f 改為逐商品驗證真實資格、按鈕狀態、一般玩家兌換路徑403及開啟預覽不寫入，保留其他正式瀏覽器斷言。專用 browser 測試原已實際測管理員購買及獨立帳本；不以改斷言宣稱瀏覽器已通過，新 run 48730069540 尚待結果。

## 13. 第五階段：個人知識點模型及歷史證據（隔離候選）
- learning-analytics.metadata 在原事件內增添經 registry subject/grade 驗證的 conceptId 與 conceptRegistryRevision，不新增逐題文件或交易。舊資料僅允許唯一標準名稱映射，標示 unique-name；不從任意 points、自由文字、未知或跨年級觀念推定標準ID；registry 版本不符列未知。現 registry 4 個 scope-reviewed、574 個 candidate，candidate 僅描述統計，不誤稱已審核。正式識別覆蓋須另測。
- learning-mastery.project 最小欄位：canonical source key 雜湊、文件版本、台灣日/可信時間、settled/signed、正誤、題幹正規化雜湊、品質雜湊、未對帳旗標、知識點ID/映射/審核狀態、難度、已觀測輔助。不保存題文、選項、答案內容、AI對話或額外個資。題幹雜湊只保證既有正規化相同題識別，不能判斷語意近似或換數字的題目；缺失hash不視為新題。
- summarize 在報表起始日前仍讀取已提供歷史，canonical 同收據依最高文件版本去重、同版本衝突拒絕；同時間同題無法分先後則標 ambiguousOrder；先前可信簽章、已確認錯題等仍算可能接觸，不能把後續同題當首次。簽章提交獨立排除於正式掌握樣本，權威升格只計一筆。首次意義為「提供的已觀測歷史內首次」，不是帳號終身首次；未覆蓋玩法及已過期未封存資料不可補造，升格時間以現有 canonical 事件為準。
- 按 conceptId × difficulty 分層，逐日 first/repeat、各輔助狀態、樣本數/正確數、累計 learning curve，映射來源分列。已確認無效、缺品質hash、未對帳Beta品質、缺題目/觀念、先後不明排除於有效估計；未被標記不等於人工審核正確。只有正式結算、已觀測歷史首次、已知難度、scope-reviewed 觀念且 no-observed-hint 的未標記樣本納入掌握估計。no-observed-hint 僅代理指標，非獨立完成的證明；unknown/client-reported/observed-hint 分開。不同難度不得直接混合或聲稱校準成等值能力；正式 IRT/題目難度校準尚未實作。
- Beta(1+C,1+N-C) 後驗平均 (C+1)/(N+2)，95% 等尾可信區間（regularized incomplete beta，continued fraction + bisection）；n=0 顯示 null，n<10 為 insufficient；n>=10 且下界>=0.75 為 strong-evidence、上界<0.60 為 needs-practice、其他 developing。屬工程提案非教育診斷或因果推論；同一學生不同題仍可能相依，區間為模型條件下可信區間。只顯示有觀測的日，不補零。閉式 Beta(2,1)、Beta(1,2)、Beta(11,1) 及大型對稱樣本測試。
- learning-history.stageDay：必須 enabled=true、isolated=true、非 production、A store、有效 owner、無 fence、非 admin/test；限過去89日閉合日，使用原 owner/day scope fingerprint、已完成 learningDaily 對帳、交易內逐版本核對及最後CAS。每日期一份 learningEvidence 候選快照（最多2000 source、1.1MB資料），保存最小投影供後續品質更正，重跑相同 fingerprint 與 registry 版本不寫入；任何源修正須先重建 daily 再重封存。deletionAuthorized 始終 false，不以此延長原始TTL、不執行正式清除。
- learning-history.profile：同樣隔離門檻，最多365日觀測範圍、10000 retained source、20000 combined 投影；近期直接讀原事件，絕不優先用舊快照；早期快照須 includeArchived 明確開啟，列出 actual archiveDays 及 coverage=incomplete-history，不將沒有快照的日當無活動；版本變更或溢出拒絕。按最多30個品質hash分批重新查 confirmed 並驗證 read versions，再計算歷史曲線；可修正已有快照的題目品質標記，不能復原未封存或到期前未同步的收據更正。查詢使用既有集合 revision 保守驗證，極高併發仍可能重試；正式報表要做細粒度一致性與有界預聚合。profile 完全唯讀，不將模型再寫回逐題、不新增公開 API。
- analytics-privacy.purgeOwnerBatch 增列 learningEvidence，原有 fencing 阻止已刪除帳號封存與讀取；其他 owner 保留；0009_learning_evidence_archive.sql 為 owner/day 窄索引候選，learningEvidence 已由通用 browser API 預設拒絕。現有正式90日TTL不變。實際長期保存同意、封存跨日完整性、原始TTL邊界前對帳、題目撤銷/修正、正式備份重放 fence、研究角色與撤回流程均仍為正式啟用阻擋；不對外匯出任何識別碼。
- 隔離驗收：提交 f2a1eeab8c29d1445eee405006d71e9d22344bd8，[Education research D1 baseline 48729851886](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48729851886) 188/188 通過，[artifact 16493607814](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48729851886/artifacts/16493607814)。兩日120題（90個題幹hash、30重複）profile 12 SQL/6批/124返回列/0 SQLite變更列；60筆已對帳候選快照 15 SQL/4批/7變更列；重跑7 SQL/3批/0變更列；確認一題品質錯誤後 profile 12 SQL/6批/0變更列，排除兩次作答，有效首次90→89。均為隔離 fixture 工程實測，非學生研究結果。前三至四階段原 workload 維持；Cloudflare實際讀寫列仍為 null。
- 第五階段尚未正式啟用 profile/封存、未開放報表或匯出、未正式 migration、未改 TTL、未刪除正式資料、未改遊戲平衡、未合併 main、未部署 Render。全站最新 CI 及修正後 production browser 仍需驗收；第六階段錯題/助手分析必須延續 evidence authority、未觀測輔助限制、延遲追蹤未完成不算答錯、同題與新題區分。


### 第五階段全站複核（2026-12-11）
bb8bf0e 的教育專項、全站回歸、武器副本、仙道引導通過；[慶典 Chromium/WebKit 48730069540](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48730069540) 均成功。切磋 48730359925 的 B20 新手座標失敗（預期[2,4]、實際[2,5]）。32100d5 改用實際 iframe 顯示尺寸與內部 viewport 尺寸換算實體點擊，保留指定落點、移動、攻擊、結算及歷史的所有原斷言；[切磋 48741851970](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48741851970)、全站回歸、武器副本、仙道引導均通過。未更改戰鬥規則。

## 14. 第六階段：錯題、AI輔助及觀察性保留（隔離候選）
- learning-followup.cjs 共用 mastery/history 的可信收據、版本去重、品質與標準概念映射。每位學習者、每個已審核 conceptId × 已知 difficulty、每個報表期間只取最早符合條件的錯題作基準；不以重疊錯題重算分母。只納入正式結算、品質未標記且有可辨識題目、未觀測提示的代理樣本；同題第一次後續有效作答為原題訂正，首次觀測到的不同題為遷移。不強迫使用者參加額外測驗。
- 新題遷移答對後，按台灣日期精確+1/+7/+30日，尋找同觀念與難度的首次不同新題（未觀測提示代理）；不採用原題、已接觸題、其他難度、輔助作答或確認無效題。每個延遲期分別回傳 due/completed/correct/missing/pending、completion=completed/due、accuracy=correct/completed；分母0為null；沒有回來或沒有合格新題=missing，不計錯。未到期=pending。這是實際遊玩機會的觀察性 proxy，非排定正式延遲測驗；須第七階段研究計畫固定測驗藍圖/題目及授權。
- learning-helper-evidence.cjs：只在 enabled/isolated 且非 production、A D1、有效 UID、通過已簽發7日內題目的 HMAC（題幹及完整選項綁定）時允許成功教學回應標記。server.js 只在 NODE_ENV=test 且 EDUCATION_HELPER_EVIDENCE=1 啟用，需 verifyMainIdentity、實際回應題幹/選項與證據一致；原本介面異常、失敗請求不寫。soloResponse 只在此模式向簽章題回傳 helperEvidenceEnabled，main-legacy 只在收到旗標時送原簽章與登入 token，平常不增送。部分 legacy/bank/戰場無簽章不採集；瀏覽器正規化後若不能對上原簽章題，寧可不記。未取得正式研究同意前不啟用此收集。
- 以 uid+canonical receipt+kind 固定 ID 去重，每個類型每收據最多1筆 learning_helper（沿用 playerAnalyticsEvents 原90日保存）。只存日期/時間、題幹/品質雜湊、canonical receipt key、種類及權威來源；不存完整對話、題目正文、選項、答案、提示內容或 proof。以權威結算存在判斷 explanation-after-settlement；未知結算前 discussion-before-known-settlement 不是已證實的提示而是教學討論代理；check-question 獨立統計。記錄成功伺服器回應，不表示學生實際閱讀理解。前期討論/檢查視為接觸，不能將同題列為首次未接觸。後續表現只比較有原錯題同一收據、嚴格時間先後的解析回應與未知助手暴露；無紀錄不等於沒用助手，非控制組，causal=false。無法追蹤的舊助手資料保持匿名營運統計。
- 跨日期識別：signed canonical 由提交升格結算時保存 priorExposureAtMs，不額外增加作答事件或交易；歷史重建可將較早的提交及已觀測助手接觸列為先前接觸。舊無日期/已過期資料仍未知，不宣稱終身首次。若報告截止後才升格且先前事件已被覆蓋，無法重現當時完整快照。
- 知識點：無明確ID時只在教材範圍已驗證且唯一匹配下嘗試 registry 唯一標準名稱；錯誤明確ID不回退猜測。掌握模型新增 settled/identified/reviewed/unknown 映射覆蓋分母，與品質及有效樣本不同。4 reviewed／574 candidate 的審核現況不擅自更改；實際正式覆蓋率未知。
- 自適應：只從原伺服器出題 metadata 中擷取有界整數 policyVersion、白名單 role、targetDifficulty，隨原作答文件與封存投影保存，不另寫事件。比較 policyVersion×role×指定/實際難度的新題、正式結算、未觀測提示樣本，回傳 n/correct/accuracy/matched/targetMatchRate。難度相符是策略執行一致性，不是 IRT 校準或程度適配因果；Beta 未對帳的品質資料仍排除。沒有策略版本則未知，不回填。
- learning-history 封存投影升至 projectionVersion=2，helpers 陣列與原 rows 共享每日1份候選文件；原始 sourceCount=rows+helpers+rejected；同 fingerprint 同 projection 版本重跑無寫入。舊快照讀取相容（無 helper 代表未知）；近期權威來源優先，過期快照仍須重新查品質、owner/deletion fence、registry 版本核對。刪除流程沿用 playerAnalyticsEvents 與 learningEvidence 已有 owner fence，無新集合、無新正式 migration、無改 TTL、deletionAuthorized=false。未完成正式長期保留授權、還原演練與跨庫完整性，禁止正式封存或清除。
- H.profile followup:true 利用同一次讀取與品質核對，無重複資料庫查詢或分析寫入。隔離測試 scripts/baseline-learning-followup.cjs 使用120筆合成工程 fixture，對照同資料 mastery-only 與 mastery+followup。[48742592691](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/48742592691) 的所有成本 runner 成功：兩組均14 SQL/0 SQLite變更列，原 phase1–5 workload 亦成功。此數字非正式學生資料、非 Cloudflare 計費，實際助手標記有必要的交易寫入，不能說全站新增功能零成本。
- 同一 CI 191/192 通過；助手交易測試缺 E.ref export，730338d 修正共用 canonical ref，並新增 normal/opt-in 前端測試及納入既有教育CI。新 CI 尚須核實；不得稱全站完成。正式助教收集及研究報表仍未開啟，現階段未刪除正式資料、未改獎勵/遊戲平衡、未合併 main、未部署 Render。下一階段須先確認最新全部 CI，再建研究授權、研究群組與正式測驗，避免將觀察性資料視為因果證據。

### 2026-12-15 六項 D1 候選第一批
- 任務登入讀取、10 秒一般事件合併、戰鬥中延遲非必要重讀；結算優先同步，領取/晉升仍權威交易。尚未全面將 quest API projection 附加到每一種操作。
- 武器唯讀 cache 共用、5 分鐘 TTL、開始/續戰沿用原交易已讀取的武器資料；戰鬥交易保留本玩家已確認變動的武器紀錄，快取與經驗顯示優先利用回應，舊版本缺資料時回退查詢。
- 閉關登入僅讀個人狀態，進入畫面才查好友共修，取消閉關頁外定時好友掃描；個人及共修領獎維持原交易。
- 公開設定目錄監聽使用本程序 commit 即時通知及最長60秒健康回查，私有及即時戰鬥監聽維持原頻率。跨分頁 leader 尚未實作，須先驗證多寫者/瀏覽器相容。
- 管理 overview 短期共用合併及消除未截斷時重複玩家集合讀取，保留管理員 fresh 權限驗證；永久按日聚合/刪除一致性需獨立驗收，不啟用正式新集合。正式 D1 成本尚無實測。

### 2026-12-15 第二批 D1 減量候選 07–11
- 武器副本：不變狀態不重寫 pointer；開始與結算附權威展示投影，副本券領取回應更新現有快取；5分鐘帳號/日界快取，異常、舊回應或開發隱藏島仍走權威讀取。
- 慶典：活動狀態60秒、非活動300秒前端 TTL，保留日期邊界、管理員及兌換驗證；已確認的個人答題令印變動由原交易回應帶回，公共全服統計保持既有交易正確性與15秒共用快取。幻化與收藏共用5分鐘在途請求及快取。
- 名片：同一公開 endpoint 使用原本裝備查詢已讀取的玩家文件輸出 allowlist，瀏覽器只保留公開投影及短期快取，稱號與列表共用公開結果；不讀第二次完整 users 文件。
- 私訊：按時間與訊息 ID 增量合併，60則有界回退，較舊記錄按需讀取（最多240則 UI），仍逐次驗證互為好友與讀取確認；非社交頁停世界聊天監聽、私訊60秒備援檢查，活躍多寫者保留12秒。尚未做跨分頁 leader 或在線狀態架構改造。
- 學習：每帳號每範圍最多12份5分鐘報表快取，最近160筆歷史增量讀取、30分鐘全量核對、帳號隔離；不變更可信作答證據及統計公式。每日永久摘要、歷史全量分頁與正式D1成本驗證未完成。
