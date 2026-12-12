# 青雲問道登入後標題頁

Firebase 確認登入後顯示標題頁。既有首頁圖片已從頁首開始預載，玩家資料與功能模組在標題頁背後繼續準備。按「踏入青雲」時，若工作尚在進行，顯示原有載入畫面和實際進度。若預載已完成，沿用雲幕直接揭開宗門首頁或新手流程。快速連點只接受一次，換帳號時會取消上一段等待。預載失敗時，原有載入畫面提供重新整理入口。

## 素材和配置

| 圖層 | 位置 | 來源與動態 |
| --- | --- | --- |
| 晨光天空 | `public/styles/title-screen.css` | 天空漸層與右上晨光 |
| 遠山、中山、遠雲、中霧、前霧 | `public/assets/training/layers/` | 沿用遊戲素材。橫直式各用一組 WebP，分層視差和移動 |
| 宗門、石台、左右山崖 | `public/assets/title-screen/` | 獨立透明 WebP，可分別替換 |
| 古劍 | `public/assets/title-screen/sword.webp` | 透明 WebP，CSS 懸浮與劍身遮罩流光 |
| 靈陣、靈氣、按鈕 | `public/styles/title-screen.css` | CSS 旋轉、粒子與互動 |
| 題字 | `public/assets/title-screen/wordmark.svg` | 依 LXGW WenKai TC 的四個字形排版，原授權附於同目錄 |

`public/cultivation/title-screen/title-assets.js` 是素材清單。更換主題時可在清單中調整路徑，沿用圖層名稱及透明通道。手機版可以替任何一列指定第三個欄位作為直式圖檔。修改正式資源後執行 `npm run build:module-versions` 並一併提交更新後的版本清單。

音量與音效沿用遊戲設定。公告使用已公告的青雲慶典時程。系統降低動態設定會停止標題頁的視差和動態，且背景分頁會暫停動畫。離開標題頁後會移除 DOM、事件監聽和排程。

## 驗證與量測

登入觀察器的回歸測試涵蓋預載先完成、玩家先點擊、預載失敗、訪客新手流程和既有帳號。Chromium 使用實際標題頁元件和素材，在獨立測試頁驗證十種尺寸、橫直式切換、鍵盤進入、三個選單和低動態設定。量測使用同一工作環境的無頭 Chromium，兩次量測各觀察三秒。

| 視窗 | 圖像檔總量 | `requestAnimationFrame` 樣本 | 測試頁 JS 堆積 |
| --- | ---: | ---: | ---: |
| 1366 × 768 | 1,338,058 bytes | 60 FPS | 3,128,400 bytes |
| 390 × 844 | 1,294,070 bytes | 60 FPS | 6,544,256 bytes |

JS 堆積是測試頁的單次抽樣，未涵蓋解碼圖像、GPU 或完整遊戲服務。Safari、實機手機和正式登入的驗收待補。

## 回滾

在 `Online` 對這次標題頁提交執行 Git revert，將啟動順序與對應 `module-versions.json` 一併還原。回滾也會移除標題頁專用的美術、樣式和程式，不需遷移玩家資料。
