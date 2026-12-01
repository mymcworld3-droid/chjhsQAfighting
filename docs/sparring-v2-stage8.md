# B8 共用戰場與雙方血量
承接 aeaa1a3；B7 最終 browser success，3834 pass/3 基準失敗/1 skipped，Workers failure。
- 伺服器 sparring-battle-view.cjs 直接調用 tactical-rules.create 使用 B6 快照構造既有地圖/actor，再投影 B7 的雙方體力、題數、回合、行動時計和本人的題目/解析。不返回原始 match、seed、對方題目/答案。場次仍 pending，actors=[]、clocks=null；目前僅視覺場景，生命為快照上限、護盾初始0，不執行傷害。
- 既有 tactical-combat.js buildGame、paint、TacticalRenderer、renderModernWeaponWheel、selectWheel、resource orb、鍵盤與事件皆重用；新 sparring adapter 採試煉 direct 非正式PvP confirm。僅加入雙方HUD，左我右敵、生命 current/max、護盾數字和體力。HUD在答題視窗上方。技能仍取已解鎖白名單，普通攻擊保留空武器情況。原按鍵位置/資產不另建。
- 預覽 openTacticalCombat('sparring-preview') 及大廳按鈕只在隱藏 gate 開啟時連接；正式server gate=false。回合狀態透過認證 state POST，前景5秒背景讀取、版本/帳號/場次/epoch驗證；不鎖整體按鈕、不顯示同步。非串流戰鬥階段，B9須考慮低延遲及成本。題目重用 questionSheet；直接呼叫 B7 答題/結束時段，不走正式試煉獎勵或操作API；題目助手、回報、白板暫隱藏，待切磋合法權限介面接入。移動/攻擊/護身僅允許選擇預覽，禁止實際提交。B9接持久化戰鬥狀態。
- 新增雙帳號QA真實本地handler測試，題目使用明示測試fixture，不呼叫正式AI；360×640/1280×720、雙血量、問答更新、武器鎖定與原雙滑軌、收起/帳號隔離。CI以實際結果為準。
- 未合併 main、不部署 Render；B6資料來源加固、B7真實AI/自適應逾時、Firestore規則、限流清理等正式開放阻礙保留。

首輪CI：B8投影測試通過；三個原玩法測試因共用函式新增條件的位置而失敗。補強保留原 canQuestion、preload guard、close 清理順序，並禁止預覽進入正式結算、隱藏工具操作，加上背景讀取失敗退避。

B8補驗收：前次完整log確認測試記憶體doc沒有set；改用既有records fixture。唯讀配置沿用原入口，顯示鎖定武器/技能且無修改按鈕。HUD ResizeObserver 更新答題modal頂端，等版號/時間防倒退；補控制幾何、唯讀、答題HUD、重新進入及帳號切換測試。未通過前不進B9。

獨立 B8 CI：使用既有實際local API/Playwright/舞台iframe測試入口，新增 TACTICAL_SPARRING_ONLY；原完整回歸仍照常執行。完整測試中 A5 與 B8 fixture 之間還原初始DB，避免其他測試的成員/限流紀錄干擾。補預覽錯誤診斷，不弱化任何驗收斷言。

01b4b75 瀏覽器log：360×640畫布、雙血量及原控制底部位置通過；測試錯誤假定左右圓環等寬，現有試煉CSS左180／右172.797。不得為了測試改動原操作位置。本次改以同一Playwright實際進入問道試煉、同尺寸同武器配置，逐項比較左右圓環、充能與結束回合按鈕x/y/w/h/right/bottom，保留所有其他斷言。
