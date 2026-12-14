# 青雲問道 V3 介面清冊

候選版基於 Online `1f4becfa67a775e09ddbc33a6662d9e978fb35ed`。頁面由 `public/index.html` 與各 owner 在執行期間掛載。宗門令只列實際可用的入口，沿用來源控制的處理程序。下表區分畫面、局部覆層和獨立頁，實測範圍見驗收紀錄。

| 畫面 | 實際入口與 owner | 候選版調整 |
|---|---|---|
| 標題、登入、進場 | `title-screen/title-screen.js`、`main-legacy.js` | 沿用標題場景、驗證、踏入與雲幕；入口在全屏流程結束後顯示 |
| 教學 | `first-visit.js`、`first-answer-guide.js`、`#page-home[data-home-novice]` | 教學保有原操作與目標；一般首頁以問道試煉及遊戲角色為焦點 |
| 宗門 | `#page-home`、`home-wireframe.js` | 依方向使用既有底圖與原作角色，問道試煉及八個常用功能直接呈現；保留修為、靈石與當期活動 |
| 藏經樓 | `#page-learning` | 藏經樓場景內可開啟單字、自由問道與學習設定 |
| 每日英文 | `#page-daily-vocabulary`、`daily-vocabulary-page.js` | 保留字卡、測驗與複習步驟，調整標題、操作與資訊面板 |
| 問道、助手、解析 | `#page-quiz`、`quiz-helper-panel`、`scope-fullscreen.js` | 答題流程自有返回；助手、回報與白板使用墨玉閱讀面板 |
| 歷史與分析 | `#page-history`、`quiz-insight`、`ability-insights-ui.js` | 保留紀錄分頁，調整版面間距與面板 |
| 修煉與武器 | `#page-training`、`manual-training-page.js` | 沿用原畫和武器配置，詳情保有獨立返回及武器選擇器 |
| 仙道 | `#page-path`、`quest-system.js` | 原晉升門檻、節點及解鎖內容，更新節點選中狀態 |
| 閉關 | `#daily-meditation-overlay`、`daily-meditation-rewards.js` | 選單呼叫原閉關操作，更新閉關與收益收據面板 |
| 金丹、元嬰、煉器、契器台、舊背包 | `cultivation-training-v4.js`、`cultivation-refinery-v2.js`、`soulbound-draw.js`、`unified-inventory-grid.js` | 遵守目前的舊系統關閉與境界條件。已對留存詳情、警示、選擇和拆解元件加上局部樣式 |
| 歷練 | `#page-gameplay`、`weapon-dungeons-page.js` | 沿用實際浮島路徑和難度入口，更新場景框與活動入口 |
| 尖峰石域、萬獸險域、妖藤密林 | `weapon-dungeons-page.js`、`tactical-combat.js` | 沿用副本與原畫，更新歷練入口與戰鬥結算框 |
| 問道試煉、墨淵、戰鬥與結算 | `tactical-combat.js`、`#page-battle`、獨立試煉頁 | 宗門令讓位給戰鬥動線；保留原棋盤、操作、題目與角色 |
| 玩家切磋 | `#gameplay-sparring-entry`、`sparring-lobby.js`、`sparring-invite-popup.js` | 仍走原伺服器准入，調整房間資訊及操作區；邀請採原生對話框 |
| 任務 | `#quest-dialog`、`quest-system.js` | 原任務頁籤及領獎，更新對話框、焦點和領取色 |
| 慶典、共築、收藏 | `#page-launch-celebration`、`launch-celebration.js` | 沿用原活動分頁與階段；新增宗門事務入口與選中樣式 |
| 幻化 | `#page-launch-wardrobe`、`launch-celebration.js` | 沿用原武器配對及套用，更新選中與詳情 |
| 寶閣、祖庭 | `#page-launch-shop`、`#page-launch-trial` | 沿用活動／常駐判斷、兌換及試煉；更新操作區及獎勵揭曉 |
| 坊市、交易 | `#page-store`、`player-marketplace.js` | 更新分類、商店表頭；交易入口依原開關 |
| 九州仙榜 | `#page-rank`、`main-legacy.js` | 手機寬度下刷新可換行，保留完整排名 |
| 好友、班級、聊天 | `#page-social`、`alliance-friend-chat.js`、`friend-requests.js`、`classroom.js` | 更新分頁、好友邀請與聊天視窗，沿用年級與身份判斷 |
| 教師洞天 | `#page-teacher-dongtian`、`teacher-dongtian.js` | 依原教師身分顯示，保留洞天表單與提交 |
| 設定 | `#page-settings`、`main-legacy.js` | 更新資料／學習設定表單及狀態資訊，沿用自動儲存 |
| 管理 | `#page-admin`、`admin-*.js` | 宗門令與既有路由檢查管理權限；調整表單與法寶／材料彈窗 |
| 系統提醒、確認、錯誤 | `#custom-alert-modal`、`#custom-confirm-modal`、`#report-modal`、`#game-issue-dialog`、`QADialogs` | 折行、長內容捲動、鍵盤焦點；確認與取消呼叫原處理程序 |
| 劇情、突破與獎勵 | `#xiuxian-story-layer`、`story/story-engine.js`、`realm-breakthrough-feedback.js` | 保留原演出與舞臺順序；更新邊框、讀字與繼續操作 |
| 維護 | `public/maintenance.html` | 橫直式山門原畫，保有重新檢查 |
| 功法演武及獨立試煉 | `skill-simulator.html`、`stage2-simulator.html`、`stage5-simulator.html`、`trial-moyuan.html`、`trial-shen.html` | 更新原有共用外框；第三關轉址與舞臺框架各保有現行用途 |
| 沙盒、魔域與關閉的團本 | `tactical-combat.js`、`dungeon-lobby.js` | 維持正式導航的現行顯示條件 |

現有 `main.js` 將 `QA_MANUAL_TRAINING_ONLY` 與 `QA_LEGACY_CULTIVATION_DISABLED` 設為 true，將 `QA_COOP_DUNGEON_ENABLED`、`QA_PLAYER_MARKET_ENABLED` 與 `QA_WEAPON_SYSTEM_ENABLED` 設為 false。這些條件用於區分現行玩家功能與留存程式。實際權限仍由各原有服務驗證。

- [控制清冊](full-control-inventory.json)
- [素材清冊](full-art-asset-manifest.json)
- [生成提示詞](full-art-generation-prompts.md)
- [驗收紀錄](v3-release-review.md)
