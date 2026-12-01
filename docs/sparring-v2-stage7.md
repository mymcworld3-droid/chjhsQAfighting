# 玩家切磋 V2.0 — B7 雙方同時答題與回合體力
承接 57b6f55 / PR #274。B6 正式 Actions 至本次查詢未出現、Workers failure；B6 先前6項獨立檢查不等於全站CI。
- 使用獨立 sparringMatches.quiz 狀態與 sparringOperationReceipts；B6 immutable powerSnapshots 必須存在且與兩隊席位一致。match 仍 pending、actors=[]、clocks=null，僅 QA 隱藏答題子狀態。兩席準備完成保留場次後，第一個有效 state/prepare 開始絕對90秒（暫定）；先答完兩題者立即取得30秒行動，另一方期限為 min(90秒絕對期限,首位完成+50秒)。未答題+0，正確+4、錯誤+1，初始2、上限10，跨輪保留。兩者均逾時按回合奇偶交替；逾時依時間順序延遲結算、每個行動窗30秒、最多60個行動窗。不啟動實戰、無傷害、B9接實際行動。無背景計時寫入。
- 重用 trial-tower-scope snapshot/key/pick、學習範圍與學科難度、server /api/generate-quiz 的 tactical 已驗證 pipeline（既有授權題庫 ready 選取、focused 排除/診斷、AI生成與品質檢查、approved AI bank、beta game bridge）。sparring 模式先硬關閉、僅接受 matchId/seatId；改用獨立 prepare/commit，從伺服器讀取範圍，不信任客戶端題目、答案、難度或體力。兩人各自題目依已儲存範圍，拒絕本場近期相同題幹；缺題不以無關題替代。Beta 保留既有授權、presentation binding 與 transaction finish；學習紀錄依既有 bridge，拒絕永久 reward。Beta 逾時 presentation 回收/跨玩法重新領取及正式AI端到端尚須專項驗證，不能宣稱已完成。
- 每人每場同時只一個生成 lease；每分鐘最多6次新生成（含失敗），在共享 DB 交易計數，已保存題目重用。完成/失敗釋放 lease，逾時不能提交，場次/回合/席位/範圍重新驗證。生成在交易之外；答案索引及解析僅服務端，已作答後僅本人 review。重複提交同選項回傳目前狀態，不重發體力；不同選項拒絕。先後手並行依資料庫原子交易。切磋端不呼叫正式 reward/settlement，不改 users、weapon mastery、任務、貨幣。自適應合法學習紀錄例外（由既有 bridge 管理）。
- /api/sparring/quiz/state|answer|end 僅 QA handler 可注入 gate，正式註冊仍 false；無新前端入口。B8接問道試煉原戰場按鍵、雙滑軌、雙方HP。B9接實際行動/戰鬥結算。前置自由戰力來源加固、Firestore rules、實體清理、限流及正式環境驗收仍待處理。沒有 Render 部署或 main 合併。

首輪CI：B6 7/7、B7 8/9；原有3個獎勵失敗以外，6個出題處理器相容性失敗（抽取函式的VM缺少tacticalCombat、原approved bank路徑靜態驗證），另1個B7測試誤用第1輪ID。已將普通出題保持惰性選擇及原approved bank分支，修正第2輪測試ID，保留既有測試。兩個原CI push分支列表加入sparring-v2-stage0，以便正式CI觸發。
