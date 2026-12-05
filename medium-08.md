# 電影夥伴 Bot 08：保留 Node.js ADK，將 Agent 搬到 Gemini Enterprise Agent Platform

電影夥伴原本已經能在 LINE 查電影、找附近影院、顯示 Flex 卡片，甚至從票根照片建立待確認草稿。程式使用 Google ADK，部署在 Compute Engine，私人票匣存在持久磁碟上的 SQLite。

這次要處理的是：同一顆 Agent 如何搬到受管 Runtime，同時保住使用者原本熟悉的確認按鈕、圖片補述、Rich Menu 與 MINI App。

## 先確認 Node.js 能不能留下來

Google 現行部署文件將 local source files、Dockerfile、container image 等方式分開說明。Local source files 的 Python 限制不能套用到所有方式；Dockerfile 與 container image 明確支援任意語言，文件也提供 TypeScript 範例。

因此，本案繼續使用 Node.js 24.18 與 `@google/adk` 2.3.0，讓容器監聽 `0.0.0.0:8080`，實作平台 query contract。沒有為了部署重新移植 Python。

## 要搬的是 Agent 執行邊界

```mermaid
flowchart LR
  LINE --> Gateway[GCE LINE gateway]
  Gateway -->|Google OAuth| Runtime[Node ADK on Agent Runtime]
  Runtime --> Gemini
  Runtime --> Sessions
  Runtime -->|authenticated tool bridge| Gateway
  Gateway --> SQLite[(私人票匣)]
  Gateway --> Sources[TMDB／影院／Maps]
  Runtime --> Trace[OTLP Trace＋Logging]
```

Agent 的模型呼叫與工具編排在 Runtime 執行。Gateway 繼續負責 LINE 驗簽、事件佇列、reply、Flex、MINI App 與私人 SQLite。工具 bridge 只接受已定義的工具與參數，短效加密 context 綁定 gateway 已驗證的使用者及請求。

最後確認仍由使用者按下 LINE 按鈕。模型可以準備草稿，不能自己把「準備好了」變成「已確認儲存」。

## Sessions 的 24 小時，與清除對話是兩件事

原程式的記憶體對話可以在重啟時消失；搬到受管 Sessions 後，API 的 TTL 下限是24小時。把 gateway 閒置時間設成30分鐘，只會斷開本機連結，不會刪掉雲端歷史。

Bot 08 因此加入 SQLite 刪除佇列。閒置或手動清除時，先持久記下待刪 Session，再由 Runtime 核對 owner、呼叫 delete 並讀回確認不存在。API 失敗會保留工作，程序重啟後繼續重試；使用者會看到尚待完成的提示。

我們實際以兩個獨立程序測試：第一個建立雲端 Session，第二個從 SQLite 恢復 mapping，再透過 Runtime 刪除。雲端回覆 `deleted`，本機佇列也清空。這是實際刪除驗證；完整30分鐘的牆鐘到期實驗仍未執行。

圖片、精確定位與私人票根回合走短效 runner。對一般文字回合，也先 buffer 事件，等工具選擇確定後才決定是否 append。真實雲端事件抽查沒有原圖、私人心得或私人工具事件；圖片測試使用者沒有建立 managed Session。

## 看見模型與工具，但不把私人內容放進 Trace

自訂 Node BYOC 需要自行初始化 OpenTelemetry。本案採 Google 現行建議的原生 OTLP endpoint，透過可更新的 OAuth headers 匯出。

ADK 的訊息擷取被明確停用；exporter 再以 allowlist 去掉提示、回覆、工具參數／結果及 events。保留的資訊包括工具與模型名稱、耗時、token 數，以及關聯 ID。

第一次讀回 Trace 時得到 `_Trace bucket not found`。當時只有關聯日誌，不能宣稱追蹤已完成。系統自動建立儲存區後，後續查詢成功讀回6個 spans：整輪請求、Agent invocation、兩次模型呼叫與一次 `search_movies`。Console 截圖也保存了同一條時間軸。

## 真正切換前，先證明資料還在

隔離環境完成六項真雲端測試：TMDB 搜尋、跨 client 上下文、待確認草稿、跨使用者確認拒絕、圖片辨識與第二輪逐字補述。170項本機測試也全部通過。

正式切換沿用原 LINE webhook 與 Published MINI App 網址，只改 Caddy upstream。原有4筆票根在搬移前後的完整列 SHA-256 一致，SQLite integrity check 正常。原服務、原資料與回復備份保留；新 gateway 的每日備份與 VM startup 設定也納入遷移，避免重開機回到舊部署。

正式切換後，使用者已在自己的 LINE 聊天室確認收到正常電影回覆。後端同時段的 `search_movies` 請求為 `ok`，Runtime 耗時5543ms；這是單次 Runtime 執行紀錄，並非手機完整延遲。手機 Rich Menu、Flex 與 MINI App 完整互動仍待重新實測，詳細層級記錄在 [實測報告](docs/presentation/11-verification-report.md)。

## 為什麼這次沒有開 Memory Bank

Memory Bank 適合跨 Session 的長期偏好。票根與逐字心得則需要使用者明確確認、編輯與刪除，仍以 SQLite 為準。本版沒有偏好同意與管理流程，因此沒有自動把私人對話萃取成長期記憶。

目前仍保留單機 gateway 與 SQLite，尚未完成多區高可用、異地還原、負載容量或告警配置。Runtime min0／max1 有冷啟動取捨；模型、Runtime、Sessions、建置與觀測資料仍可能產生費用。小量成功測試不能轉換成未量測的效能或成本承諾。

原始碼、部署 receipt、11份技術素材與真實截圖都在 [GitHub Repository](https://github.com/zonawang/movie-companion-bot-08-agent-platform)。這次的成果是可運作、可核對的 Node ADK 遷移案例；後續30分鐘技術分享會以這些證據說明平台與應用程式各自負責的工作。
