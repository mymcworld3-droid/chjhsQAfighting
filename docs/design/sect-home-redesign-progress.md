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

## 第 4 階段（2026-12-01）
- 起點 d7c99f73acdf70f9351c7f5a0c46e4ec245edf6c，繼續 PR #275，未合併 main、未部署 Render。第 3 階段 Tactical browser acceptance 46603546612 最終通過。
- ff74647、53e68c5：新增主頁內容安全區域與滾動尾端留白、關卡名稱/階段/悟道文字暗底、主要操作 44 CSS px 最低高度、120ms 按壓回饋，主入口仍採 52–82px；窄直式及短橫式場景高度。以兩層徑向漸層實作 24s 雲霧動畫，僅主頁 active 且 prefers-reduced-motion:no-preference 時運作；reduce 停止本次動效。無新增圖檔、影片、即時模糊、API 或 JS 同步。
- 4a196cc：既有唯一場景圖片改 loading=lazy，保留 decoding=async、原 src 與錯誤回退機制；僅首頁圖片及 CSS 版本字串變更。未重壓縮原 PNG、未量測生產環境網路/LCP/耗電。
- 6196d5f、9cf03d4、84be6af、d5f7bca：新增獨立 scripts/test-sect-home-browser.cjs 與 .github/workflows/sect-home-browser.yml，沿用前階段契約，更新資源版本清單。使用真實 index.html、原樣式與圖片、遊戲外層 stage.html，移除執行登入/API 的腳本並填入測試資料；本機 Tailwind、Font Awesome、Noto CJK 字型替代網路依賴。以第 3 階段 CSS 為對照檢查導覽及四個工具入口的計算樣式；測試點擊為 fixture 回呼，不等同正式登入/領獎/戰鬥驗收。
- 第一輪 home browser CI [46605655638](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46605655638)：Chromium 六種尺寸、WebKit 桌面皆通過，其後 WebKit 平板 img.decode() 回傳 EncodingError: Aborted by source change；已保留首輪截圖並修正測試等待。1933d2e、933ea92、89a9f9e：強化名稱暗底全幅對比、主按鈕副標色、修正 fixture 導覽文字與等待圖片 complete/naturalWidth、增加代表性文字對比檢查、更新實際 CSS blob SHA。
- 最終程式提交 89a9f9e11c70decd7c4466ec78444ffa98320878：獨立 [Sect home browser acceptance 46606102349](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46606102349) success。Chromium、WebKit 各六種外層/直接 viewport（1440×900、1180×820、820×1180、390×844、320×568、844×390），共 12/12 組通過。無文件/主滾動區水平溢出；指定控制可捲動到導覽上方且命中、44px 邏輯高度、fixture 點擊及展開紀錄、正常/減少動態效果、離開主頁停動、圖片載入、既有畫布 fit 與受保護計算樣式對比通過。11 組代表性前景/保守背景色×12=132 次 WCAG 對比計算皆≥4.5，最低 5.04:1；並非全頁逐像素或完整無障礙認證。
- 最終截圖 artifact [15466485739](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46606102349/artifacts/15466485739)：36 張 PNG 與 geometry.json。截圖含桌面、平板、手機直接視窗、展開記錄、實際外層畫布。視覺抽查 iPad 橫式與手機直式；場景頂部尚可見橫向接縫，下一階段可微調。測試導覽為模擬七個入口，實際動態權限、圖示與字型非完整正式環境；未做像素級導覽比對。未取得實體 iPad/iPhone Safari。固定邏輯畫布縮放沿用舊系統：320×568 約 0.8875 倍，844×390 約 0.5417 倍，44 CSS px 不等於實機 44px 觸控區；不得宣稱已解決小型手機橫式實體觸控尺寸，若需改善必須保留導覽並另驗收畫布/內容策略。
- 最終 [Cultivation regression tests 46606102329](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46606102329)：靜態版本驗證通過；3782 項、3778 通過、3 失敗、1 跳過；home-wireframe 22/22 通過。既有失敗仍為 daily-meditation-rewards.test.cjs:110、quest-entry-split.test.cjs:50、weekly-quest.test.cjs:94；未改獎勵系統及斷言。首輪 Tactical browser acceptance 46605655418 success，最終 [46606102340](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46606102340) 截至查核仍執行中。
- 靜態差異：舊 CSS 完整保留，追加只限主頁內容；頂/底導覽與四快捷入口未新增樣式規則；home-wireframe.js 完全相同，HTML 只有場景 lazy 與版本號不同。階段 4 實作及主頁測試完成；全套 CI 仍非全綠，第 5 階段須完整驗收、追蹤三項既有失敗、補足真實裝置及效能資料，不合併/部署。此紀錄提交不改已測資源。

## 第 5 階段（2026-12-01）— 最終精修與驗收
- 起點 7fbc82276bcfbd2ca4e860bad2a9c3702124e476，PR #275；第 4 階段最終 Tactical browser acceptance 46606102340 通過。
- 98ed631、fd57ffc、635c5bb、1f9c688、81afbe9、7e16fc4、9265d1f：場景上緣 14% 淡入、尾端淡出、名稱暗底柔化；在主頁根節點讀取既有同源 iframe 實際縮放比例，僅對許可修改的主頁控制補償 min-height 與必要寬度（ceil(44/scale)，最小尺度計算下限 .25），不改外層畫布或頂底導覽及四個工具入口。利用 ResizeObserver 監看既有外層尺寸、resize/pageshow/visibilitychange，不增加輪詢、請求或同步訊息；頁面不可見暫停雲霧；維持 reduced motion。新增尺寸與七個快捷入口原始 action owner VM 回歸；擴充真實瀏覽器 fixture 驗收至四個受保護快捷鍵點擊、縮放後控制尺寸、導覽全項計算樣式及邊界、場景 resource timing 與 rAF 抽樣。
- 首輪 [Sect home browser acceptance 46607787348](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46607787348)：Chromium 6/6、WebKit 2/6 已完成，WebKit iPad 直式內層 360×640 測得最後一列訂正紀錄可被 dock 遮擋；不將部分成功視為全過。首輪 artifact 15467695189：八組已完成的允許修改控制最小高度 44.25px、最小寬度 44.375px；Chromium 844×390 外層縮放 0.5417 時九個允許控制均達至少 44px（主要試煉、自由問道、紀錄與三個活動多為 44.4px）。四個受保護快捷鍵約 35.2×36.7px，按要求不改。首輪八組截圖頂端30px與底端58px的 RGB 像素逐點比對差異為零；這是固定區段與 fixture 比對，不是完整正式權限/字型/動態資料下的實機驗證。
- f22c09c、75afee8、7713381：直式主頁自有尾端增加 96px + safe-area；測試若原生 scrollIntoView 將控制留在 dock 下方，使用實際 main 捲動再執行原有嚴格 bounding/elementFromPoint 驗收，不改 dock 或降低 hit/尺寸條件。新增 1280×720、1024×768、360×800，合計九種尺寸×雙引擎；加入同一 fixture 的第4階段資源/動畫抽樣對照。已同步 index/CSS/JS 資源 SHA。
- 全改版靜態稽核：相對 fc743d7，header、nav、四個工具入口 HTML 完全相同；原 CSS 完整保留、原 forward/activate 路由相同；game-stage.js、game-stage-rules.js、game-stage.css、quest-system.js 及三項既有失敗測試的 Git blob SHA 不變。無主頁以外的正式遊戲 JS/CSS 修改。
- 最終程式提交 771338197ea2c7ee5f5772ccc2706ace6b435622：[Cultivation regression tests 46608342666](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46608342666) 靜態版本驗證通過；3784 項／3780 通過／3 失敗／1 跳過；home-wireframe 24/24 通過。失敗仍為 daily-meditation-rewards.test.cjs:110、quest-entry-split.test.cjs:50、weekly-quest.test.cjs:94，未改原規則或斷言。首輪 Tactical browser acceptance 46607787449 通過。
- 最終 [Sect home browser acceptance 46608343170](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46608343170) 與 [Tactical browser acceptance 46608342838](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46608342838) 已觸發，截至本紀錄查核尚執行中；以對應程式提交的最終 workflow 結論為準，不宣稱全綠。
- 效能限制：原竹林 PNG 本輪 Chromium fixture 解碼 1672×941、encodedBodySize 2,418,049 bytes，未更動素材或重壓縮；抽樣僅本地瀏覽器，不等同生產網路 LCP、實機耗電或正式帳號端到端驗收。實體 iPad/iPhone Safari、正式登入及角色權限、全頁逐像素/無障礙驗證未取得。階段實作完成，最終驗收仍受上述限制及既有回歸失敗阻擋；未合併 main、未部署 Render。

### 第 5 階段最終主頁驗收結果
- 程式提交 771338197ea2c7ee5f5772ccc2706ace6b435622 的 [Sect home browser acceptance 46608343170](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46608343170) 已確認 success；Chromium、WebKit 各 9/9，總計 18/18。先前 WebKit iPad 直式末列遮擋未再發生。
- [完整驗收 artifact 15467286663](https://github.com/mymcworld3-droid/chjhsQAfighting/actions/runs/46608343170/artifacts/15467286663)：72 張 PNG（第4階段同裝置基準、最終直接視窗、展開紀錄、真實固定畫布）及 geometry.json。解析實際資料：18 組皆無水平溢出；代表性文字對比 198/198、最低 5.04:1；許可修改的九個控制×18 共162次縮放後寬、高量測均≥44px，最小寬44.375px、最小高44px。兩引擎 844×390 主入口與自由問道等高度44.4px；原四快捷鍵約35.2×36.7px，不調整。
- 對18組 before/after PNG 另做 RGB 逐像素比較：頂端30px與底端58px固定區段均零差異；這是第4至第5階段同 fixture 的比較，並非基準 main 至最終全導覽區逐像素或真實帳號證明。全改版原 header/nav/四快捷按鈕 HTML 不變；第5階段受保護項計算樣式及 header/dock 幾何均通過。
- 效能抽樣：原場景 encodedBodySize 2,418,049 bytes，未重新壓縮；18組動畫期間均無額外場景請求、主按鈕幾何不變。Chromium 9組 rAF 間隔中位數前後皆16.7ms；WebKit 最終各組中位數17–23ms（基準16–45ms），最大間隔受 CI 排程、前景狀態及抽樣影響，不能視為正式效能提升百分比或實機 FPS 保證。資源載入為本地 fixture，不代表正式網路速度。
- 最終主頁程式與雙引擎 fixture 驗收通過；全專案 regression 仍有上述3項既有失敗，最後一次 Tactical workflow 46608342838 查核尚在進行中。未取得正式登入、實體 Safari、完整無障礙及正式網路效能驗收，故不宣告全專案驗收全綠。不合併 main、不部署 Render；本次追加紀錄不變更正式程式或資源。

## V1.2（2026-12-01）— 依第三張參考圖重新調整美術
- 起點 main f778b8d；使用者指定修改主分支，保留頂底導覽及遊戲操作。針對正式 iPad 截圖中粗黑字、平面黃金色、硬黑文字底與室內場景進行改善。
- 問道試煉改用無文字的可縮放 SVG 六角金匾：暖金、銅金暗邊、象牙高光、雙層輪廓、雲紋；標題仍為真實 HTML 文字。沿用既有 MasaFont CDN 來源與楷體/宋體備援，僅首頁指定標題採書法字體，取消過粗的合成粗體。外部字型未載入時使用系統備援，離線 fixture 不等同正式字型。
- 活動按鈕採同一細金框與角紋，閉關重用既有冥想 cutout，學習/魔域使用內嵌 SVG 書卷/山峰裝飾；手機維持七個左右入口同一尺寸及字體，保留紅點與原事件。金匾與角紋為本次程式繪製的向量圖，不是直接裁切第三張效果圖。
- 竹影溪谷及預設畫面改用既有室外宗門廣場 CG，原五種地形辨識及關卡名稱仍由既有資料決定。碧水庭苑仍沿用同一廣場圖；未新製完整五套專屬背景，不宣稱還原效果圖所有細節。原故事素材不刪改。
- 更新測試及靜態版本清單，保留 V1.1 規則測試的原範圍；瀏覽器對照改為 V1.1 與 V1.2。尚需確認本次 CI 及真實 iPad 字型效果。未手動觸發 Render 部署。

## 原版主頁還原（2026-12-01）
依使用者最新指示，撤回 V1.0–V1.2 主頁美術改版。以 fc743d7 為原版基準，還原 CSS、首頁結構、關卡圖片映射及原有測試；保留獨立的精通顯示去同步文字改善及其測試。更新快取版本及資源清單。移除僅適用改版的瀏覽器驗收腳本與 workflow，保留歷史開發紀錄。未更動遊戲規則、獎勵或導覽，未手動部署。
