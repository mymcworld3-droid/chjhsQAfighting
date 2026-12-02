# 青山仙門 V2.0 — 第 5 階段最終驗收

## 範圍與版本
- PR #278: https://github.com/mymcworld3-droid/chjhsQAfighting/pull/278
- 已驗證程式提交 `70238d63a73b3dbc04f987a965c4aec2a3dee19e`；原版 main 基準 `5160c263e5ed5e12d42addc0807fdb545def3228`。
- D0 v0.2 凍結設計及 29 個正式素材不變；僅原 1280×720、360×640 兩種邏輯畫布。未新增替代美術、未修改共用導覽或遊戲規則、獎勵寫入、後端及正式資料。未合併 main 或部署 Render。

## 全站對照測試
- https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46783825210 — paired-regression 成功。
- main：3777 測試、3773 通過、3 失敗、1 略過；candidate：3786 測試、3782 通過、3 失敗、1 略過。兩邊取消及 todo 均 0；新增失敗 0、消除既有失敗 0。新增 9 項測試通過。
- 完整 TAP/JSON：https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46783825210/artifacts/15558342609
- 既有失敗完整名稱：
  1. four active reward flows delegate rendering while preserving their original operations
  2. confirmed path claims open the shared reward modal instead of adding inline cards
  3. weekly task display uses same claim pathway, keyboard tab and independent red-dot
- PR 觸發的原有 test 工作亦為 3786/3782/3/1，相同三項失敗：https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46784015520/job/143129206333 。不將原有失敗當作通過，不停用測試、不改獎勵規則來取得綠燈。
- Workers Builds: qingyun-d1-gateway failure 在 pinned main 同樣存在，Worker 及其建置配置無本次變更。未取得 Cloudflare 內部日誌，不能斷言精確原因相同；獨立於首頁驗收，仍列為未解決。

## 視覺、互動與效能
- https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46783825098 — visual-audit 全步驟成功，70/70 targeted tests。
- 29/29 SHA-256、module-versions、九組原版與新版畫面及像素差異、9 Chromium viewport、4 Chromium DPR3、4 WebKit viewport 全部通過。
- 原始截圖及 JSON：https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46783825098/artifacts/15558955651 (37,873,586 bytes; expires 2027-03-02).
- 九組尺寸：1280×720、390×844、844×390、1440×900、768×1024、430×932、320×568、568×320、1024×768；comparison/pair-*.png 左原右新，diff-*.png 為絕對 RGB 差異而非缺陷判定。
- Browser fixture：11 徽章及真仙資格、7 快捷入口/9 stub 呼叫、試煉與自由問道鍵盤事件、紅點顯示/清除、修行紀錄鍵盤開合、合法 disabled、空資料槽、橫直往返、五秘境切換、404 回退、錯帳號事件忽略及圖片幾何穩定。VM 測試涵蓋過期跨帳號請求、模擬伺服器快照與重連、雙重圖片失敗、同一場景資源預算；既有任務防重複/領獎測試未改。
- 動畫 80s/18s/4.8s，確認境界提升 650ms、重複忽略、離開首頁、模擬 document.hidden、減少動態全部通過。
- 44 CSS px 縮放操作區、瀏覽器模擬觸控、長數值不水平溢出。四種主要文字保守配色對比檢查 ≥4.5:1，非完整 WCAG。
- Chromium fixture CLS 最大 0.0005684407552083333；DPR3 為 0；WebKit 不提供 layout-shift API，記錄 null。
- 首屏新增美術 encodedBodySize：標準橫式 409705 B、窄橫式 254435 B、手機直式 248043 B、DPR3 直式 297023 B；WebKit 直式 248133 B/窄橫式 254525 B。均低於 450000/300000 B 門檻。不是整個網站流量或正式網路 LCP。
- 九組截圖已取出，確認原版／新版與現有比例框架。直式支援捲動，今日進度與紀錄可能位於第一屏下方；未登入測試頭像空白。

## PR 其他 CI（記錄時點）
- mobile-battle: https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46784015446/job/143129206098 — completed; see individual step conclusions。
  - Run npm ci --no-audit --no-fund: completed / success
  - Run npm install --no-save --no-audit --no-fund playwright@1.62.1: completed / success
  - Run npx playwright install --with-deps chromium webkit: completed / success
  - Portrait and landscape battle acceptance: completed / success
  - Manual training artwork stability: completed / success
  - Manual training WebKit cross-device acceptance: completed / success
  - Weapon dungeon entry, signed quiz, resume and victory: completed / success
  - Private prism animation on real Chromium in both battle painters: completed / success
  - Adaptive learning Beta preview on phone and tablet: completed / success
  - Shared question visual zoom and answer safety on phone and tablet: completed / success
  - Browser screenshots: completed / success

## 剩餘限制與審閱門檻
- 首頁專屬 CI 與完整對照無新增失敗，程式可供審閱；原有 test/Workers failure 尚在，不能宣稱所有 CI 全綠。
- 正式帳號、真實伺服器重連、實體 iPhone Safari/觸控、200% browser zoom（既有框架限制）、螢幕閱讀器及完整 WCAG/正式效能未驗證。Chromium/WebKit 使用隔離 fixture，不是正式玩家資料，不應造假為實機。
- 若 PR 其他 CI 尚未結束，須核對其最終結果及任何新增失敗；文件提交後觸發的新 CI 亦需區分其狀態與已測程式 SHA。
- PR 保持 open，不自動合併、不部署。使用者核准是獨立決策，未包含在本驗收中。
