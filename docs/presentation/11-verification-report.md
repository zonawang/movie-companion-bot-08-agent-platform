# 實際驗證報告

更新日期：2026-12-06（Asia/Taipei）；雲端 receipt 使用 UTC。只有本次實際執行的結果列為已驗證；繼承的歷史文件不作為本次驗收證據。

| 項目 | 實作狀態 | 本次驗證 |
| --- | --- | --- |
| 獨立 Bot 08 Git／GitHub | 已實作 | 初始 main 已推送；原 Bot 01～07 Repository 未修改 |
| Node.js ADK BYOC | 已實作 | Runtime 更新 LRO done=true，真實 Gemini＋tool 回覆成功 |
| 原功能回歸 | 已保留 | 170 項本機單元／整合測試全通過 |
| GCE→Runtime→tool bridge | 已實作 | 六項真雲端測試全通過 |
| 受管 Sessions | 已實作 | 同一 Session 跨 client 延續已驗證 |
| 圖片／私人回合隔離 | 已實作 | 真圖片辨識及補述為 ephemeral；雲端6個事件抽查不含原圖、私人心得或私人工具事件，圖片測試者沒有 managed Session |
| Session 主動刪除 | 已實作 | 真雲端 delete＋讀回不存在；不同程序恢復 mapping；佇列清空 |
| 到期佇列、斷線重試 | 已實作 | 本機持久 SQLite／時鐘前移／失敗後重試測試通過；未等待完整30分鐘牆鐘實驗 |
| Cloud Trace／Logging | 已實作 | 讀回6 spans＋同一trace日誌；Console 時間軸截圖已保存 |
| Runtime 指標 | 平台提供 | Monitoring API要求數／延遲均HTTP200；Console圖表有真實資料 |
| 每日備份 | 已實作 | 新服務即時備份 integrity=ok；未做異地還原演練 |
| VM 開機設定 | 已實作 | startup script實際執行exit0；雲端腳本SHA-256與本機一致，Bot08／Caddy／備份timer為active＋enabled；未整機reboot |
| 正式流量切換 | 已完成 | 原host upstream改3003；原4筆票根完整列雜湊一致、integrity=ok，舊服務與備份保留 |
| LINE 官方 webhook | 已驗證 | 官方test success=true／statusCode=200；Rich Menu ID仍存在 |
| 真實 LINE 文字查詢 | 已驗證 | 使用者確認收到正常電影回覆；對應Runtime `search_movies`／status=ok／5543ms |
| Published MINI App | 設定已保留 | 原ID與URL、lineLoginReady=true及靜態頁HTTP200；手機完整登入／CRUD尚未重新實測 |
| Memory Bank | 已評估、未啟用 | 沒有宣稱長期記憶已完成 |

隔離真雲端測試包含 TMDB 搜尋、重新建立 client 後的上下文、待確認草稿、跨使用者確認拒絕、公開樣本圖片辨識、第二輪同伴與逐字心得。這些測試不發 LINE reply、不讀正式私人票匣；另外在正式切換後，由使用者實際傳送電影問題並確認正常回覆，後端取得同時段唯一的正式 `search_movies` 請求成功紀錄。

正式文字查詢 request ID：`01M93ERRA0X58NVGWYR8WARQNM`；trace：`50cb6ab7cfd23ebfd0d0fc9fb77b7d50`。這筆5543ms為Runtime日誌耗時，不是手機端完整延遲或效能保證。

主要證據：

- [Runtime LRO](evidence/runtime-final-operation.json)、[部署來源 receipt](evidence/runtime-deployment-receipt.json)、[gateway release](evidence/gateway-deployment.json)
- [六項雲端測試](evidence/cloud-full-smoke.json)、[實際 Session 刪除](evidence/cloud-session-cleanup.json)
- [Trace／Logging 讀回](evidence/cloud-observability-final.json)、[首次 Trace 404](evidence/cloud-observability.json)
- [初始正式／隔離設定](evidence/cloud-inventory.json)、[截圖清單](../../screenshots/README.md)
- [雲端私人資料與指標抽查](evidence/cloud-data-and-metrics.json)、[正式切換與票根雜湊](evidence/production-cutover.json)
- [正式HTTP檢查](evidence/production-http.json)、[LINE官方驗證](evidence/line-webhook-verification.json)、[真人確認與Runtime紀錄](evidence/line-runtime.json)
- [正式服務、備份與開機腳本核對](evidence/production-ops.json)

尚未驗證：手機Rich Menu／Flex互動、手機票根圖片→確認→MINI App完整流程、完整VM重開機、30分鐘牆鐘到期、正式回復及異地還原演練、負載與高可用。既有自動測試及隔離雲端測試不能替代這些驗證層級。

開機script已實際執行成功，但metadata runner將自身輸出匯入Cloud Logging時，既有VM service account缺少`logging.logEntries.create`。本次未擴大IAM；gateway可用systemd journal查閱，Runtime的Cloud Logging／Trace則已驗證。這不等於gateway日誌已集中匯出。
