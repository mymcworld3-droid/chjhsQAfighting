# 青雲問道 1.0 開服慶典

## 排程與驗收

在 `Online` 分支上，慶典預設關閉。正式 D1 玩家資料庫內的草稿可由管理後台「慶典營運」設定開始日期、產出、價格、共築門檻及庫存上限。所有日期使用台灣時間，活動期間 14 日，接續 3 日只開放兌換。伺服器旗標 `LAUNCH_CELEBRATION_ENABLED=1` 及已公告的草稿須同時有效，公告後草稿及測試紀念名單即鎖定。

管理員可在「慶典營運」開啟「預覽完整慶典」，切換活動期間、最後兌換與常駐祖庭。預覽採用已儲存草稿或預設規則，試玩與模擬兌換的進度只保存於當次預覽。

- 營運面板的先行者名單採認伺服器上的測試戰場代碼。文件須顯示該玩家在開服前實際答題或行動。
- 上線前要在隔離 D1 試跑開始及結束邊界、重送兌換、跨分頁同時兌換、先收藏後晉升、首鑄標記及每五次常駐試煉的升星複本。
- 使用 iPhone 及 iPad Safari 驗收首頁寬度、活動側欄及橫向標籤、寶閣結算、頭像框對齊和祖庭的效能。另驗證 Chromium、WebKit、自動化回歸及化神劍在 PvE 與正式切磋的平衡。
- 製作正式資產時，保留透明區域實測小尺寸可讀性，確認色弱辨識、攻擊預警及較少動態效果模式。
- 回滾時可關閉伺服器旗標並保留已完成的交易與收藏。重新啟用仍使用原活動定義和台灣時間。保留相關 D1 文件，以便核帳和確認原有玩家資產。

## 遊戲美術

資源放在 `public/assets/launch-celebration/`。正在接入的資產可用同名檔直接替換。武器技能的戰鬥預警由戰鬥引擎繪製，特效組應交付透明分層，方便保留既有預警和命中時序。

| 資源 | 檔名或命名 | 建議輸出 |
| --- | --- | --- |
| 令印 | `seal-mark.webp` | 256 × 256 透明 WebP |
| 紀念信物 | `founder-token.webp` | 512 × 512 透明 WebP，外形與令印明顯不同 |
| 青雲初啟頭像框 | `frame-first-light.png` | 512 × 512 透明 PNG，中央角色區透明 |
| 青雲開山劍 | `founder-sword.webp` | 1024 × 1024 透明 WebP，寶閣、武器庫與結算共用 |
| 開山劍三招圖示 | `qingyun-cut-cloud.webp`、`qingyun-return-wind.webp`、`qingyun-open-sky.webp` | 每張 512 × 512 WebP |
| 青雲・流風、青雲・玄嶽、青雲・牽星 | `skin-liuguang.webp`、`skin-zhenyue.webp`、`skin-zhuxing.webp` | 各自專用於流風靈劍、玄嶽圖騰、牽星靈弓。每張 1024 × 1024 透明 WebP |
| 首頁慶典入口與慶典主視覺 | `hero-landscape.webp` | 已接入橫式原畫，直式視窗使用同圖取景。獨立直式與首頁橫幅如要替換，建議 1080 × 1440、1080 × 360、960 × 480，左側留文字區 |
| 開山寶閣背景 | `shop-landscape.webp`、`shop-portrait.webp` | 1600 × 900、1080 × 1440 WebP |
| 祖庭入口、戰場 | `ancestral-hall-entry.webp`、`ancestral-hall-board.webp` | 1280 × 720、1440 × 1120 WebP。戰場為 9 × 7，格線由遊戲繪製 |
| 劍靈・守山 | `guardian-portrait.webp`、`guardian-idle.webp`、`guardian-windup.webp`、`guardian-attack.webp` | 透明 WebP。承受傷害時維持目前姿勢，血條顯示傷害 |
| 技能及限定皮膚特效 | 開山劍 3 組、限定系列 3 組 | 透明 PNG 分層，平面劍氣、殘影、震波、碎片、箭光及拖尾 |
| 活動圖示、共築階段、稱號裝飾 | `activity-*.webp`、`community-stage-1.webp` 至 `community-stage-5.webp`、`title-*.webp` | 256 × 256 圖示、768 × 432 靈脈、640 × 213 稱號裝飾 |
| 宣傳圖 | `hero-landscape.webp`、`promo-collection.webp`、`promo-seals.webp` | 慶典入口與總覽、寶閣限定收藏、最後兌換提醒 |

主色使用玄青 `#172B22`、青玉 `#416A50`、靈光 `#A5C7AF`、古金 `#CDB078`、玉白 `#EDE5CD`。

## 自動化檢查

```sh
npm run check:module-versions
node --test tests/launch-celebration.test.cjs
node scripts/test-launch-celebration-browser.cjs
npm test
```
