# 實際問題與處理

| 問題 | 觀察到的事實 | 處理與結果 |
| --- | --- | --- |
| 本機沒有同名資料夾 | 找到的是 remote 指向 Bot 07 的遷移副本 | 經使用者確認，另複製獨立 Bot 08；未改原 remote |
| 同名 GitHub repo 已存在 | 使用者已建立公開空 repo，沒有任何提交 | 保留其可見性；確認空白後正常 push，未 force push |
| npm cache 權限錯誤 | `EACCES`／rename 失敗 | 使用獨立 `/private/tmp/movie-bot08-npm-cache`；鎖定安裝成功 |
| 測試無法 listen | 沙箱回 `EPERM 127.0.0.1` | 取得執行許可後跑整合測試；170 項通過 |
| 舊官方網址跳轉 | `/agent-builder/...` 部分頁面轉到總覽 | 改讀 `gemini-enterprise-agent-platform/scale/runtime/...` 現行文件 |
| Google Trace exporter 已棄用 | 官方 migration guide 指出 2026-10 後改用 OTLP | 採原生 OTLP HTTP exporter＋async OAuth headers |
| 首次 Trace 讀回 404 | `_Trace bucket not found`，但關聯日誌已存在 | 等待系統自動建立 bucket；後續真實查詢讀回 200／6 spans，保留首次失敗 receipt |
| 雲端 TTL 不是本機 idle timeout | REST 最低 TTL／expireTime 為 24h | 加入 durable delete queue；真雲端刪除後讀回不存在已通過 |
| 自訂 Node BYOC 沒有自動 tracing | Console 的 ADK 自動收集設定不等於自訂容器的 Node 初始化 | 在程式內明確設定 provider、root span、內容過濾與 forceFlush |
| VM startup runner的日誌匯出被拒 | script本身exit0，但VM身分沒有`logging.logEntries.create` | 未擴大IAM；保留journal操作方式，與已驗證的Runtime Cloud Logging分開記錄 |
| LINE桌面操作逾時 | 共享桌面切換到其他聊天室，無法安全確認送出目標 | 停止自動輸入，由使用者在自己的Bot傳送問題並確認正常回覆；後端找到對應成功紀錄 |

證據包含 [首次 Trace 失敗](evidence/cloud-observability.json)、[後續成功](evidence/cloud-observability-final.json)、[Session 清除](evidence/cloud-session-cleanup.json)。失敗結果沒有刪掉或改寫成成功。
