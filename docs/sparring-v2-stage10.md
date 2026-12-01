# B10 切磋結算及獎勵隔離（待 CI 驗收）
- 承接 407ace0；B9 兩項瀏覽器驗收成功。全站 3844 tests / 3840 pass / 3 fail / 1 skip；相同三項獎勵回歸失敗在 B8 已存在。Workers Builds failure 無可讀錯誤詳細，仍阻擋公開。
- 以 B9 server-only board 為唯一依據，HP/60 行動窗比較剩餘 HP 比，使用原規則平手容差；獨立 match receipt 與房間、場次同交易。雙席身分綁定，已結算只能讀取/重放，不再接受新操作。原房間 TTL 保留。
- 房間結算後保留兩席，玩家可獨立返回；最後一人返回才關閉房間。既有主動取消未結算場次規則保留；完整斷線／逾期／重連策略留 B19。
- 不呼叫正式 settlement/reward/quest/ranking API；普通答題保存去重的既有操作收據與正確性，自適應維持既有 game binding 的獨立 ledger，不重複寫入一般學習統計或永久資源。未新增來源資格、未啟用新模型。
- 增加雙帳號結算、D1 雙實例、返回與重連、獎勵隔離、退休技能拒絕測試；正向治療/護盾生成因現役目錄無授權技能不以復活退休招式補測，既有盾吸收測試保留。
- 保留 hard gate=false，PR 維持 draft，未部署 Render。CI 結果須以 GitHub 實際執行為準。
- 4f268c4 首次 B10 CI：3847 tests / 3843 pass / 3 unchanged fail / 1 skip；新增三測試全通過，專項瀏覽器 success，Workers 仍 failure。後續補上末回合退出競爭、不同最大 HP 比較、雙 KO、終結指令重放、原效果函數治療與護盾上限（不新增技能）、雙方結果及返回瀏覽器驗收。共享 restoreVitals 只提取原計算，技能授權不變。
