# 玩家切磋 V2.0 B9 回合制戰鬥操作
承接 060b6e5。B8 專項360×640/1280×720成功，完整 mobile-battle success（各原玩法步驟成功）；全站3839 tests／3835 pass／3既有獎勵失敗／1 skip，Workers failure。
- B7 quiz.board 作為獨立 server-only持久戰場，B6 immutable powerSnapshots建立一次；保留 match envelope pending、actors=[]、clocks=null，避免未完成B10/B19被當作正式對戰。已存在B8 quiz無board的預覽草稿拒絕繼續，需重新建立房間；先前未啟用正式gate，無公開玩家遷移。
- B7 唯一回合時計，absolute90秒、後手50秒、每人30秒、60行動窗；共用 tactical-rules begin/end/effect/Rules.apply，僅 sparringCombat marker 跳過既有PvP nextAction，防止雙時鐘。共用移動、飛劍、攻擊、技能、擊退、物件、護盾吸收、恢復、控制、回合開始及動畫事件；未新增退休金丹或未授權技能。標準兩次攻擊、16次行動；原蓄勢技能允許三次攻擊的特例保留。公平/自由用凍結 skillStats，有效等級與星級不變，真實catalog無法自行產生未授權恢復技能。
- command API 只接受座標、合法技能、操作ID、round及revision/actionRevision；戰場動作版本與對手獨立答題分離。原子交易驗證場次/雙席/身分/時鐘及收據，競爭只提交一次，回放不重扣體力。舊B7 end helper供單元測試，正式註冊改command；不接正式tactical API。端點 production gate=false。
- 勝負沿用HP歸零／60窗剩餘HP比；只保存場內結果，不發放永久資源、不進正式排行、不改users/manuals。B10正式結算隔離審查尚待。背景前景可見時行動窗2秒/答題窗5秒讀取、失敗退避、無心跳寫入；後續B19需全域限流與低延遲正式同步/壓測。舊B6自由戰力上游來源與B7真實AI/自適應逾時、Firestore權限等仍為公開阻礙。
- 新增單元/交易/D1測試：移動與攻擊、重放與競爭、傷害/護盾吸收/擊退、飛劍、期限/KO/上限、資料隔離；瀏覽器在B8驗收後透過原canvas實際移動並確認雙帳號體力和位置、重新進入。CI以正式紀錄為準。未合併main、不部署Render。
