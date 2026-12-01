# B11 即時 PvP 時間軸（待 CI 驗收）
- 接續 b2beef4。B10 3850 tests / 3846 pass / 3 unchanged failures / 1 skip；所有 B10 專項與 B9 治療護盾、兩個瀏覽器 workflow 均成功。Workers failure 仍無可讀診斷。
- 即時場次在房主按開始且雙方已準備的同一交易凍結戰力並建立獨立 realtime v1 時間軸。以伺服器建立時間為起點，絕對 deadline=start+180000；房間 TTL 不延長，剩餘期限不足時拒絕開始。先前尚未啟用的 pending 即時草稿不遷移，需重建。
- 獨立 `POST /api/sparring/realtime/state`，僅驗證身分、席位及讀取狀態，不能提交客戶端時間、傷害、行動或題目。正常讀取不寫場次、不每秒輪詢寫入；以 serverNow、startedAt、deadline、elapsed/remaining、單調事件 sequence 為基礎。逾時由狀態/房間 status/leave 原子懶結算，事件時間固定為 deadline（不是讀取時刻）；無常駐 timer。跨主機時鐘同步仍需正式部署驗證。
- 沿用 B10 每場唯一收據命名空間，獨立即時結算資料，不呼叫回合制 quiz/戰鬥或正式獎勵。180 秒後剩餘 HP 比判定，現階段無攻擊所以通常平手。開始、deadline、提前取消事件由伺服器依序記錄，暫不開放任何操作事件；B12 體力恢復、B13 移動、B14 攻擊、B15 技能轉換、B16 戰場介面另行實作。
- 提前退出沿用取消規則，deadline 後不得取消已完成場次。已結算可獨立返回、重讀原收據，原 TTL 內有效；完全無請求時無背景結算，下一次合法狀態/房間請求才持久化。B19 完整掛機、斷線策略仍待。
- 保留 S.ENABLED=false；即時戰場 UI 仍未接入，未新增技能、不改正式玩法、不合併 main、不部署 Render。測試以實際 CI 為準。
