# B20 1v1 專項驗收與發布候選

- aac89c6：3985 tests / 3981 pass / 3 既有獎勵失敗 / 1 skipped；B19 5/5、B20 50/50、36/36 即時公平雙端技能繪製、新手切磋、兩 browser workflow 通過。Workers branch preview failure；未證實根因。
- 主分支 c0f3f74 已新增 30 commits（主頁重設計、學習範圍等）。整合至切磋分支，唯一共同衝突 public/module-versions.json 依合併後資源 blob 重建。此合併候選尚未完成 CI。
- 保留三個既有失敗；不改既有測試或正式獎勵。仍須驗證自由切磋可信戰力來源、正式資料權限、全域限流、清理及正式流量。兩端公開開關保持 false；未開始團隊切磋。
