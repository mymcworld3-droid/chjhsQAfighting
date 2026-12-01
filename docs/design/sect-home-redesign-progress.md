# 宗門主頁改版 V1.0 — 開發紀錄
規格：使用者專案來源《青雲問道》宗門主頁視覺改版完整規劃 V1.0（2026-12-01）。本分支只做主頁內容，鎖定頂部／底部導覽及仙道、排行、任務、商店樣式。禁止變更遊戲規則、合併 main 或部署 Render。

## 第 0–1 階段
- 基準 main：fc743d71547dc71edd9cdce0037196b8bd67b53d。
- 第 1 階段：9e61753807202faaccdf358cf0eced8240944d01；三欄 1:2:1、中等橫式雙欄、窄橫式單欄；直式保留快捷欄與主要入口。初次 CI 版本清單過期已修正。PR #275。
- 依使用者最新指示，第 2 階段完成後才統一檢查 CI；第 1 階段不先宣告驗收通過。

## 第 2 階段（2026-12-01）
- HTML：fe5124830386edbc1c506bd530ec23a1fe4c2963。將原 home-trial-ecology-image 移到 home-layout 內獨立裝飾層，不新增第二張背景，不改關卡名稱、按鈕、導覽 DOM 或回呼。
- CSS：6754925e125d45884dc97970889afb40d7bea8f9。獨立堆疊上下文、全內容寬度場景、側邊與下方暖黑褐漸層、中央柔光、透明無圓框場景名區；橫直式裁切、短橫式高度調整。背景與遮罩不攔截點擊，無動畫／大型即時模糊；不修改導覽或快捷入口選擇器。
- JS：b42c8d53f61858f2cc0c6660fd00921fc2bb8579。沿用既有 Ecology.fromProgress、fromBattle、原有 API 與狀態事件；同步場景資料至裝飾層，圖片失敗時隱藏破圖並保留真實名稱、關卡、操作，後續有效載入可恢復。無新增 API、輪詢、資料庫或獎勵邏輯。
- 素材：沿用 home-trial-ecology.js 的五種場景（竹林、荒漠、雪嶺、水庭、古陣）及預設圖，不新增或重複下載素材檔、不引入外部來源。保留原檔與對應規則，未另外驗證原始素材授權與尺寸／壓縮品質。原有圖片不是新生成美術。
- 測試：89a8998189f4f67f2e4f77f9ed451c77a54e8ff7。新增裝飾層與樣式隔離、真實地形與失敗回退測試；保留階段 1 與所有既有入口測試，更新已變更的場景結構與 CSS 版本斷言。
- 版本清單：f49ea759add190a4cb6567ceb29fe558c0169228。更新 index.html、home-wireframe.css、home-wireframe.js 的實際 Git blob SHA。
- 驗收狀態：程式已提交；待最新 CI 結果與實際桌機／iPad Safari／手機畫面、導覽計算樣式及像素比對、對比及效能測量。未取得實機或截圖前不可宣告視覺驗收通過。
- 下一階段：面板精修，繼續保留所有資料與導覽。尚未開始第 3 階段。未合併 main、未部署 Render。

## 第 1、2 階段 CI 查核（完成第 2 階段後）
- 第 1 階段 9e61753：Cultivation regression tests [46600780825](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46600780825) 3777 項／3773 通過／3 失敗／1 跳過；Tactical browser acceptance [46600780819](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46600780819) 通過。
- 第 2 階段 d062d78：Cultivation regression tests [46601602551](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46601602551) 靜態版本清單校驗通過；3779 項／3775 通過／3 失敗／1 跳過；home-wireframe 19 項全部通過（1751–1769），含兩項新增場景測試。
- 兩階段的失敗相同：daily-meditation-rewards.test.cjs:110（result.awarded?result.reward:null 斷言）、quest-entry-split.test.cjs:50（presentation.show 斷言）、weekly-quest.test.cjs:94（weeklyKey:snapshot.weeklyKey 斷言）。四個相關檔案（quest-system.js 與這三個測試）與基準 fc743d7 的 Git blob SHA 相同；不在本次純視覺改版改寫任務領獎規則或放寬斷言。全套 CI 尚未全綠。
- 第 2 階段 Tactical browser acceptance [46601602554](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46601602554)：截至本次查核仍執行中；已通過橫直式戰鬥、修煉美術、修煉 WebKit 跨裝置、武器副本入口與結算步驟。以最終 workflow 結論為準。
- 檔案差異核對：相對第 1 階段，除 CSS 版本字串外，主頁外的 HTML 完全相同，四個快捷按鈕 HTML 完全相同；原 CSS 完整保留，僅追加主頁作用域場景規則；activate(action) 行為完全相同。仍須實機與計算樣式驗收，不能把靜態差異核對視作像素驗收。
- 本段追加為文件紀錄，不改已測試程式與資源；若另觸發文件提交 CI，以對應 SHA 區分。

## 第 3 階段（2026-12-01）
- 起點：26c3219a9d2114a4ce062eb59571aeb528345137，繼續同一分支與 PR #275；先完成實作再確認 CI。
- 30630d9：追加主頁限定 CSS。境界採橫向頭像、暖黑褐卡面與古金修為條；今日進度保留真實任務、領獎狀態與收據；修行紀錄及動態訂正面板統一細框與展開樣式；靈石維持原權限及橫直式顯示條件。試煉為唯一亮金主入口，閉關／學習／魔域採深褐次級樣式，魔域以低飽和紅銅區別；不改四個工具快捷鍵與導覽，不改背景圖、布局責任或遊戲規則。
- 608f093：僅調整 renderAnswerBonus 顯示，尚無武器資料時只顯示已有悟道／頓悟數值，不呈現「武器精通同步中」或假造 0%；已有資料時原計算不變，保留原帳號隔離及事件。
- 66be308：index.html 僅變更 CSS 版本；0cbf032：更新被替代的舊境界卡視覺斷言，限定前兩階段 CSS 測試範圍，新增第三階段樣式作用域、唯一真實資料節點及精通標籤 VM 測試。70c564a：更新三項資源 Git blob SHA 與 build。
- 差異核對：HTML 僅 CSS 版本字串變動；舊 CSS 全部原樣保留，新增規則僅主頁指定面板與三個明確 data-home-action；JS 除 renderAnswerBonus 外完全相同。無新增圖片、API、資料庫、權限、領獎邏輯、同步提示或部署。
- 第 2 階段 Tactical browser acceptance [46601602554](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46601602554) 最終通過。
- 第 3 階段程式提交 70c564ab515a98d960536534e7d4129912cac2de：Cultivation regression tests [46603546565](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46603546565) 3781 項／3777 通過／3 失敗／1 跳過；靜態版本清單通過；home-wireframe 21/21 通過（1751–1771）。三項失敗與前兩階段相同，仍是 daily-meditation-rewards.test.cjs:110、quest-entry-split.test.cjs:50、weekly-quest.test.cjs:94；不改任務或放寬既有非主頁測試。
- 第 3 階段 Tactical browser acceptance [46603546612](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46603546612) 截至查核執行中，未宣告通過。尚無主頁真實瀏覽器截圖、iPad Safari 實機結果、全尺寸像素對照與對比驗收；以上為程式及靜態/VM 測試證據，非實機視覺驗收。第 4 階段再做動效、跨裝置、效能驗證；保持未合併 main、未部署 Render。
- 本文件提交不改任何已測試資源；CI 依程式 SHA 與文件 SHA 區分。
