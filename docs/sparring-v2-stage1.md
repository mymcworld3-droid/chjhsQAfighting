# 玩家切磋 V2.0 — A1 入口與大廳（未公開）

承接 A0 41ee45fda975eeb9911d7fe4a901c015a4a4953b / PR #274。A1 只做介面，不開放建立房間、加入、配對、邀請或歷史服務。主程式沿用既有啟動旗標慣例，以 window.QA_SPARRING_PUBLIC_ENABLED=false 排除載入；直接 import 模組也不會建立 DOM。預覽只能由測試明確呼叫 mountSparringPreview，不使用 URL、localStorage、帳號或管理員旗標。後端仍 ENABLED=false；未新增 API、資料庫、權限或部署。

## UI
- 歷練頁既有 gameplay-entries 追加玩家切磋入口，共用 gameplay-dungeon-entry 類別；不更改導覽、武器副本、atlas 或現有戰場。
- 原生 dialog 限於既有遊戲 iframe，古金與黑褐色，直式單欄、橫式設定雙欄；可捲動、鍵盤焦點、Escape、關閉後返回原入口。
- 切磋大廳／好友／對戰紀錄三分頁；公開房清單顯示尚未接入，絕不偽造真人或房間。
- 建立房間進入設定：私人／公開／好友、回合／即時、公平／自由、三張現有地圖、1v1 單場。確認僅顯示設定摘要，不建立房間。
- 快速切磋／房間代碼只回報未開放。好友資料 hook 僅對既有好友觸發，預覽安裝後才插入入口；不送通知，關閉或帳號資料更新清除對象。
- 回合制說明維持同時各答兩題、先完成者先行動、對+4錯+1、30秒行動與50秒後手答題；即時無題目、10體力、每秒+1、180秒。設定與 A0 契約對照。
- A1 不改問道試煉戰場、按鍵、滑軌或生命顯示；B8 直接共用，兩方 HP 與護盾獨立顯示。

## 驗收
新增 tests/sparring-lobby.test.cjs（載入隔離、A0 契約、UI 作用域）；scripts/test-sparring-lobby-browser.cjs 由現有 tactical-browser 驗收呼叫，使用本地 route + 真實模組與CSS，在360×640／1280×720驗證開關、操作、焦點、無 API、好友清除及不影響原有入口，截圖進既有 artifact。同步更新 module-versions 的四個靜態資源（main、profile、lobby、CSS）。正式 CI 結果以 PR Checks 為準。

首輪 A1 CI 發現既有合作副本測試獨立解析啟動模組清單，不能取得新區域常數；已改為既有 window 啟動旗標模式（預設 false），保留原測試與合作副本行為。重新執行 CI。

進度：A0程式已提交，8項測試通過；A0 browser acceptance已通過，原main三項獎勵測試與外部Workers失敗仍未排除。依本輪指示先完成A1，再查CI；不修改獎勵或降低測試、不部署Render、不合併未驗收PR。A2私人房間與代碼尚未開始，須先處理CI驗收。
