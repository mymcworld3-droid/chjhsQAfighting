# 第六階段：仙道地圖與晉升演出
基準 3e3ce10：修行回歸 4402 通過、0 失敗、1 跳過；仙道 Chromium/WebKit、武器副本、原生劇情通過。切磋 bow-browser WebKit bow-star-core teammate 再次逾時（日誌僅見先前 bow-star-side 動畫）；弓模擬器取消。保留所有原測試，尚未確定弓技能根因。
依煉氣至真仙順序，既有紋章與 SVG 浮空島交錯排列及虛線；橫式橫向、直式縱向捲動，任務及境界資訊獨立捲動。當前與檢視境界分離，回到當前境界、前置任務與未完成優先排列。晉升按鈕只使用權威資料。
quest-api 同一晉升交易提供 promotionSummary，原 promotion from/to 不變。比較實際有效修為、暫存、現行 TrainingAccess.hpBonus 及已開放玩法；沙盒 planned 排除。僅接受符合來源/目標/權威境界的 POST，演出按帳號及境界去重，手動大境界不因同步重播；遇已知阻擋介面延後。原一秒鎖保留。
未完成：自適應答題、舊鬥法結算完整端到端、Safari 實機及跨裝置提醒去重。無數值修改、無主頁新增區塊、無 main 合併、無 Render 部署。最新 CI 另行查核。
補遺：adaptive-learning-game-mode 與 beta-practice 的遊戲專用 callback 接入已確認正確答題獎勵（presentationId 一致），下一題及離開清除，不在教材編輯器顯示；舊 battle-mode-v2 的 featureReady 在 QA_TACTICAL_BATTLE_ENABLED=true 時直接返回，故不啟用退役入口。新增 browser fixture 的 adaptive 結算白名單驗證；正式自適應服務端到端仍待驗收。
