# 第五階段：仙道任務與玩法連動
基準 a42064f。原六組 CI 全部通過；Sparring focused browser acceptance 的 bow-browser 工作確認 Chromium 及 WebKit 均 18/18 雙端動畫與 authenticated replay 通過，包含 bow-star-core。此前逾時未再現，未聲稱根因已修復，保留所有斷言。
- activeTasks 只讀當前帳號、有效 revision 的 serverSnapshot.pathRows，六種 metric 對應四個真實入口；全部 26 項現行 catalog 測試。complete/claimed/locked/realmLocked 或不一致資料排除；不以領獎紅點代替未完成條件。未滿修為亦標記，已達最高境界仍可完成已解鎖的仙道精進。
- 現有自由問道、問道試煉、武器修煉與武器副本入口原地加精簡標記；武器副本任意難度皆計，只標類別/地圖標題，不誤導為指定島或難度；武器修煉底部圖示使用小菱形。試煉依真實階段 1/5/10，不跳關；前往按鈕分開自由問道與問道試煉，不再共用錯誤導航。原有武器副本進入、票券及鎖定驗證保留。
- 仙道任務提供精確前往文案、舊境界未完成條件快捷定位、可選 taskId 的 openCultivationPathQuests；到達後捲動/聚焦，資料過期則不執行失效任務導航。未領已達標任務保留領獎。
- 補機緣洞天已完成獎勵頁、自由問道成功答題且資料已儲存、演出完成後的原解析區提醒；導航關閉機緣且不重新啟動答題。未確認結算、戰鬥題、劇情、新手演出、機緣進行中仍不提示。丹藥 toast 不另加彈窗，待安全結算；合作副本旗標仍關閉（main.js QA_COOP_DUNGEON_ENABLED=false），不新增正式入口。Adaptive 模式、舊正式鬥法結算實際可達性、所有結算端到端及跨裝置/多頁去重仍待驗證。
- 既有測試導航 regex 配合可選 taskId API 更新；新增真實 catalog/route 單元測試、Chromium/WebKit 入口及安全結算 fixture；維持既有測試標準。資源版本更新，不改數值/任務/獎勵，不合併 main、不部署 Render。最新 CI 結果須查驗，不宣告未完成項目通過。第六階段優化仙道地圖、任務可讀性、晉升按鈕與成功演出；保持原浮空島、虛線與捲動方向。
