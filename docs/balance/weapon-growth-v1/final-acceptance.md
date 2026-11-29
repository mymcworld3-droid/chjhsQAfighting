# 武器熟練度與成長平衡：第六階段最終驗收

基準 main `792401033b74631d3206c2d244d75a5dadc0c6f8`。使用者已決定維持現有十二把武器，不再追求固定境界比例。正式技能倍率、體力、特殊機制、熟練度、靈石報價、掉落、永久攻擊與答題修為加成都不更改。本次沒有操作線上玩家資料或部署後端。

## 已核對基準

- 9fbde3d 六項CI、8226c0d 五項CI、7924010 三項CI均通過。
- [前20關72條路徑](summary-9fbde3d.json)：一般情境8/8第三關Lv5；48條正常路徑20條通過20關，107次失敗亦保留；最高武器永久攻擊+41。
- [360場混合及144場單體](../realm-growth-single-target-8226c0d.json)：334/360、144/144；全12款各30/12場。保留實測輸出與戰術差異，不再設定固定效率驗收門檻。
- 720場固定工作量長期帳本及48場晚期對照：12把滿級+240攻擊、+360%答題修為；候選+308未實裝。這不是玩家真實取得全部武器的耗時。

## 新增驗收

- `tests/weapon-final-acceptance.test.cjs`：同一份舊版帳號跨三種PvE輪換所有十二把武器，透過正式戰鬥與領取函式驗證，保留舊擊殺轉EXP、技能強化、精煉與裝備；同時發送重送命令、跨資料庫延遲及舊帳本；核對每把增量、滿級上限、隊友個別資格、基礎攻擊力不重複累加。
- 試煉與武器副本採受控低血量結算場景；合作部分使用正式技能結算及可信勝利存檔函式，勝利證明為測試fixture；不是18場自然戰鬥通關率。另由既有完整實戰、合作副本API及瀏覽器測試驗證真實流程。
- 合作副本瀏覽器在實際勝利面板變更五組手機/平板直橫視窗，驗證領取控制可操作；既有試煉、修煉、武器副本瀏覽器驗收維持。
- 本次CI待結果；未確認前不宣稱完整通過。無真人設備、正式Firebase或Render驗收。

## 實測結果（程式驗收提交 0efb0d1）

| CI | 結果 |
|---|---|
| [New weapon release candidate acceptance](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794400) | 通過（15/15 jobs通過） |
| [Cultivation regression tests](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794318) | 通過 |
| [Dungeon co-op browser acceptance](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794339) | 通過 |
| [Weapon realm numerical acceptance](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794367) | 通過 |
| [Tactical browser acceptance](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794354) | 通過 |
| [Weapon mastery growth acceptance](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277794290) | 通過 |
| [pages build and deployment](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46277793772) | 通過 |

- 完整回歸及十二武器候選版回歸各3573項通過、0失敗；候選版1項既有跳過。靜態資源版本檢查通過。合作副本及戰鬥瀏覽器通過，包含實際獎勵按鈕的320×568、390×844、844×390、768×1024、1180×820五組視窗；兩玩家流程及重送領獎成功。
- 18組受控結算場景、6組雙武器：舊版擊殺8/3轉1080/280 EXP；強化與精煉保留；前4組分別+270/+224，織界與蜃影+315/+261，歲輪與星隕因滿級上限各實收10；隊友非擊殺者+420，未參與者0；基礎攻擊200不變。完整紀錄見 [final-cross-mode-0efb0d1.json](final-cross-mode-0efb0d1.json)。
- 本次重跑前20關72條路徑：8/8一般情境第3關Lv5、平均330靈石；48條正常路徑723場嘗試、107場失敗，最高永久攻擊+41，結果與凍結前相同。重跑360場334勝、144場144勝、48場晚期對照全勝；720場長期帳本於240場全12把滿級，此後+240攻擊封頂。正式技能與玩家數值未變更。
- 全部必要七項CI已通過，完成本次程式層面最終驗收。 報告提交僅更動文件，可能觸發例行CI。瀏覽器為Chromium測試視窗及測試資料庫，未直接驗證真機Safari、正式線上資料庫或真實玩家長期行為。

結案確認：程式驗收提交 0efb0d1 的七個工作流程全部完成且成功；候選版十五個jobs全數通過。後續僅文件存檔，不再修改遊戲平衡或執行程式。
