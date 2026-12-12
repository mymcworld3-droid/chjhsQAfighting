# 《問道》AI 題庫：Google Drive 儲存與補題

此功能僅影響一般問道的 **自動出題** 及 **專注練習**；自訂 JSON 題庫維持原始題目，不生成 AI 題庫、不額外 AI 審核，也不會在檔案失效時默默切換成 AI。

## 位置與啟用

AI 題庫唯一指定 Google Drive 目錄：

https://drive.google.com/drive/folders/1Z8TgddizbBKYA2h1Ij6nPqXjhGUAVTqF

Drive 會按**學制／科目／年級／觀念**建立目錄，例如 `Ai題庫／高中／物理／高二／碰撞與動量守恆／`。每題一份 `aiq_<scope-hash>_<question-hash>.json`，通過一次獨立審核才上傳。資料夾名稱由原始題目 metadata 推導，仍保留完整 `catalog.level / subject / topic / difficulty` 供匹配。原始 Prompt 位於 `server.js` 的 `generationPrompt` 和 `fast-quiz-prompt.cjs`，本次不修改。

**部署環境需另外設定 Google Drive API 認證。ChatGPT 已連線的 Google Drive 不會自動授權 Render 主機讀寫。**

建議在 Google Cloud 設定具備 Drive scope（`https://www.googleapis.com/auth/drive`）的 OAuth 連線，取得長期 refresh token，並放入 Render 的 Secret Environment Variables：

```
AI_QUESTION_BANK_ENABLED=1
AI_QUESTION_BANK_DRIVE_FOLDER_ID=1Z8TgddizbBKYA2h1Ij6nPqXjhGUAVTqF
AI_QUESTION_BANK_GOOGLE_CLIENT_ID=...
AI_QUESTION_BANK_GOOGLE_CLIENT_SECRET=...
AI_QUESTION_BANK_GOOGLE_REFRESH_TOKEN=...
```

也支援 `AI_QUESTION_BANK_SERVICE_ACCOUNT_JSON`；若未提供會嘗試 Firebase A 的 service account，但必須授予該帳號指定資料夾編輯權，而且一般個人 My Drive 的服務帳號可能遇到配額限制。Google Drive API 必須在使用的 Cloud 專案啟用。**絕對不要將私鑰、refresh token 或 client secret 寫入 GitHub。**

啟用前後，`.env.example` 的預設值 `AI_QUESTION_BANK_ENABLED=0` 保證普通 AI 出題不受未配置的 Drive 影響。


### 單一憑證包（建議排除 Render 舊值混用時使用）

如果 Cloud Shell 已使用 `~/drive_oauth_result.json` 成功向 Google 交換 access token，
但 Render 使用三個分開的欄位仍發生 `HTTP 401 invalid_client`，
可改為只新增 **一個** Render 環境變數 `AI_QUESTION_BANK_GOOGLE_OAUTH_B64`。

在 Google Cloud Shell 執行（此指令會印出**可逆 Base64 編碼的全部私密憑證**，切勿截圖、貼至聊天或 commit）：

```bash
python3 - <<'PY'
import base64, json
from pathlib import Path
data = json.loads((Path.home() / 'drive_oauth_result.json').read_text())
required = {key: data[key] for key in ('client_id','client_secret','refresh_token')}
encoded = base64.b64encode(json.dumps(required, separators=(',',':')).encode()).decode()
print(encoded)
PY
```

將輸出的一整行貼入 Render 的 `AI_QUESTION_BANK_GOOGLE_OAUTH_B64`，
選擇 **Save and deploy** 或 **Save, rebuild, and deploy**。
應在 Render Logs 看到 `[AI bank] OAuth source: AI_QUESTION_BANK_GOOGLE_OAUTH_B64`。
當 bundle 有效時，伺服器忽略舊的三個 OAuth 欄位，避免混用不同 OAuth Clients；
如果 bundle 格式不合法，會安全停用 AI 題庫、回退既有即時出題並提供不含秘密的錯誤訊息。
Base64 **不是加密**，仍必須視為 secret；成功後可移除 Render 舊三欄位並
清理 Cloud Shell 終端機顯示紀錄。

### 平板較容易操作：直接貼單行 JSON

若 Base64 在 iPad／Chrome 複製到 Render 時一直無法解析，可改用
`AI_QUESTION_BANK_GOOGLE_OAUTH_JSON`。本變數優先於有錯誤的
`AI_QUESTION_BANK_GOOGLE_OAUTH_B64` 與三個舊 OAuth 變數。

Cloud Shell（**會在螢幕上印出秘密憑證，禁止截圖、分享與 commit**）：

```bash
python3 - <<'PY'
import json
from pathlib import Path
d=json.loads((Path.home()/'drive_oauth_result.json').read_text())
keys=('client_id','client_secret','refresh_token')
print(json.dumps({k:d[k] for k in keys},separators=(',',':')))
PY
```

複製輸出的**完整單行 JSON** 到 Render Environment 新增的
`AI_QUESTION_BANK_GOOGLE_OAUTH_JSON`。不要貼 Cloud Shell 指令、
任何說明文字或引號；單行 JSON 自己本身有 `{"client_id":...}` 大括號。
執行 Save, rebuild, and deploy。成功時 Logs 顯示
`[AI bank] OAuth source: AI_QUESTION_BANK_GOOGLE_OAUTH_JSON`。
如果新欄位有效，舊 Base64 不必先刪除，但安全起見完成後可以移除失效變數。
若新欄位無效，系統將安全停用 AI 題庫但原本即時 AI 出題繼續運作。

## 供題規則

1. **自訂題庫**：依原本 /banks 的 JSON 選擇題目；絕不額外產生題庫，不審核已匯入題目。
2. **專注練習**：由伺服器檢查玩家目前選擇的細觀念、考法、用途、難度、課程版本，優先讀取對應的 Google Drive 已核准題目。
3. **自動模式**：隨機選科目與範圍；可共用同科目、同程度、同完整主題名稱、同難度的題目。未確認相同的觀念不跨範圍借題。
4. 若沒有適用的題目，**原本出題 Prompt** 照常生成當次題目（不強制等 Google Drive）；新題在背景進行 **一次** 獨立審核。審核通過才上傳到 Google Drive。
5. 抽到已核准的 AI 題時直接顯示，不再送 AI 審核。若同條件可用且未答過的題數少於 4，額外觸發一次背景補題；背景補題使用同一個原本的生成 Prompt，加一次獨立審核，通過再上傳。
6. 完成中的題目不被替換；原本本機未答題佇列仍生效。已出過或相似題依原本機制過濾。
7. 不需要 AI 題庫、Drive 沒權限、無法連線時，保留既有的即時 AI 出題，不將未審核題目寫進題庫。

## 品質與限制

原本的程式檢查（正解唯一、TeX 公式、數值與解析一致性、避免重複）照常執行，這些是 deterministic validation，**不是第二次 AI 審核**。

目前補題是單一 Node 伺服器內的非同步工作，使用同一用途的任務去重、最多同時 2 件和每執行個體每小時 24 件限制。Render 重啟時，尚未完成的補題可能中斷，但下一位玩家觸發缺題時會重試。跨執行個體的全域工作鎖、持久化補題佇列、增量匯入和管理員人工覆核可作為後續強化。

AI 題庫索引會讀取對應觀念的分類資料夾，並暫時相容舊根目錄的 JSON，避免搬移期間漏題或重複存入，伺服器快取 2 分鐘。沒有啟用 Drive 認證就不會建立任何檔案。

## 回歸測試

`npm test` 會執行 `tests/ai-question-bank.test.cjs`，檢查使用範圍、審核狀態、Drive 寫入、去重及無認證關閉行為。啟用前還需要部署端實際測試：OAuth 是否有權限寫入目標資料夾、讀取 Drive JSON、同時玩家補題與自訂題庫隔離。

## 專注練習快速供題

一般專注練習冷啟動優先準備第一題，新觀念從中等難度診斷開始，不再強制簡單暖身題；連續答錯時保留簡單補強，但同一並行備題波次僅第 0 槽可使用簡單難度，其餘至少中等。中等題應考查條件判斷、方法選擇或推理，困難題應有實質多步推理、逆向分析或範圍內遷移。之後依既有適性學習排程補至 10 題（緊急挑戰保留一個額外名額），每個瀏覽器最多 3 個同時補題請求。只有簡單、無圖表、無個人排除規則且非訂正／延伸的題可略過獨立 AI 審核；仍須通過原範圍、格式、答案一致性、參考相似度與去重驗證。不將這些未審核題直接儲存或標記為已核准。中／難題和 Beta 審核維持原有規則。

全站 AI 僅允許既有 Gemini Flash-Lite 白名單，不再使用非 Lite 升級或其他供應商；以 MINIMAL/LOW/MEDIUM/HIGH 依難度調整。舊環境設定的非 Lite 型號及 OpenAI 相容設定不生效。真實 API 支援與延遲仍須另行驗收。

## 跨學習模式統一供題（2026-11-30）

專注與綜合 AI 練習共用 10 題、最多 3 個補題請求的供應流程。綜合冷啟動先提供一題簡單題，之後回到原跨科選擇及 getSmartDifficulty；專注維持原細觀念診斷、複習、補強及挑戰。兩者符合簡單題快速通道的條件一致，均不得未審核直接入共用題庫。檔案題庫依原抽題流程，不呼叫 AI。Beta 的五級難度依序 MINIMAL／LOW／MEDIUM／HIGH／HIGH；盲解與品質審核前兩級 MEDIUM、其餘 HIGH，仍保留完整審核、權利與持久配額驗證。Beta 庫存水位依原答題速度公式調整至最多 10 題，每人至多 3 個備題工作，不解除正式發題鎖。

### 知識王（原綜合練習）
一般單人 random 模式送出 knowledgeKing:true，改為百科、生活、科普與文化知識；保留原科目標籤及程度難度，不再以課本章節選題。新題全部獨立審查，使用 bankMode: knowledge-king-v1，Drive 路徑為 Ai題庫／知識王／學制／科目／年級／觀念。舊資料不搬移或刪除，舊題庫與知識王互不匹配。瀏覽器 random 範圍加入專屬版本，使舊待答佇列失效，不更動專注練習的範圍鍵。
