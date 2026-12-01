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
