# 玩家切磋 V2.0 — B6 公平／自由戰力快照
承接 PR #274 / 513ed81。A5 最終 mobile-battle success，3818 pass／3 基準獎勵失敗／1 skipped，Workers failure。

## 盤點與決策
- tactical-combat-api.cjs playerActor 使用 raid-authority.cjs trustedRaidPlayerSnapshot + manual-rules.js weaponCombatStats + weaponize；沿用相同 server functions，不使用 display-only tactical-power-rules。
- 基礎攻擊預設200、生命1000；training-access-rules.hpBonus 自金丹起每達成一階永久+100 HP。裝備限定兩把已持有不同武器；煉氣100/25、築基125/40、金丹160/60（攻擊/生命），每星+5%逐項取整，最多5星。技能Lv1/5/10解鎖，Lv20傷害+50%，星級本武器傷害+5%每星，使用v4境界校正。金丹/元嬰/法寶舊能力已退休。
- 公平模式暫定最終攻擊400／生命2000，技能傷害有效熟練度1、星級0；只保留真正已解鎖技能、原有v4倍率、距離、消耗、控制、召喚和武器機制。不永久解鎖技能，不額外加算裝備。高階技能可用性仍依已掌握武器；不是所有人完全相同。自由模式沿用實際已保存的基礎/境界/裝備和熟練度、星級。安全數值上限100萬攻擊、1000萬生命，超出拒絕。這些公平數字與上限為暫定。
- start 交易驗證雙人準備、revision、兩會員席位；同交易讀取兩人 users / tacticalManuals，生成 versioned powerSnapshots（包括技術白名單、effective level/stars、已解析 skillStats、未啟動的 actor template）。獨立 match pending，actors仍[]，clocks null。重送沿用原場次，既有快照不重算；其他帳號不能取得，房間投影不包含快照/seed/學習範圍。外部升級／換裝只影響下一場。B7/B8須使用快照，不可呼叫戰場即時刷新武器成長，且須重驗 pending 期限及席位，拒絕舊A4無快照草稿。公平有效熟練度不得再作為解鎖門檻。尚未執行戰鬥或技能效果；後續需驗證召喚、固定傷害、護盾等均不繞過正規化。
- **正式上線阻礙**：現有 D1 browser API 對本人 users 的 stats.attack/maxHp/totalScore 等欄位並非全部 server-only；本階段不改既有帳號寫入政策，以避免破壞現有學習及修行。使用現有伺服器讀取、catalog 正規化與邊界驗證，拒絕所有客戶端 start 戰力 payload，但無法證明歷史帳號基礎值未被上游客戶端寫入。自由模式正式公開前必須加固來源、遷移與驗證；Firestore 正式 rules 同樣待確認。前後端 gate 均 false。未合併 main，不部署 Render。
- 新增 B6 單元、交易、D1 競爭測試；現有瀏覽器測試應維持場次 pending。CI 以 PR checks 為準。

補充：房間投影只回傳 powerCaptured 布林值，不公開雙方詳細戰力，A5串流同步已鎖定提示。新增雙帳號browser驗證及帳號／武器原始資料不變的斷言。
