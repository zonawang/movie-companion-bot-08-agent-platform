# 實際驗證報告

更新日期：2026-12-05。只有本次實際執行的結果列為已驗證；繼承的歷史文件不作為本次驗收證據。

| 項目 | 實作狀態 | 本次驗證 |
| --- | --- | --- |
| 獨立 Bot 08 Git／GitHub | 已實作 | 初始 main 已推送；原 Bot 01～07 Repository 未修改 |
| Node.js ADK BYOC | 已實作 | Runtime 更新 LRO done=true，真實 Gemini＋tool 回覆成功 |
| 原功能回歸 | 已保留 | 170 項本機單元／整合測試全通過 |
| GCE→Runtime→tool bridge | 已實作 | 六項真雲端測試全通過 |
| 受管 Sessions | 已實作 | 同一 Session 跨 client 延續已驗證 |
| 圖片／私人回合隔離 | 已實作 | 真圖片辨識及補述為 ephemeral；本機 append spy 驗證不寫私人內容 |
| Session 主動刪除 | 已實作 | 真雲端 delete＋讀回不存在；不同程序恢復 mapping；佇列清空 |
| 到期佇列、斷線重試 | 已實作 | 本機持久 SQLite／時鐘前移／失敗後重試測試通過；未等待完整30分鐘牆鐘實驗 |
| Cloud Trace／Logging | 已實作 | 讀回6 spans＋同一trace日誌；Console 時間軸截圖已保存 |
| Runtime 指標 | 平台提供 | Console 要求數／延遲圖表有真實資料 |
| 每日備份 | 已實作 | 新服務即時備份 integrity=ok；未做異地還原演練 |
| 正式流量切換 | 已準備 | 尚未執行；原 LINE 仍走3002 |
| 真實 LINE／MINI App | 待正式切換後驗證 | 尚未驗證本次最終部署 |
| Memory Bank | 已評估、未啟用 | 沒有宣稱長期記憶已完成 |

真雲端測試包含 TMDB 搜尋、重新建立 client 後的上下文、待確認草稿、跨使用者確認拒絕、公開樣本圖片辨識、第二輪同伴與逐字心得。這些測試不發 LINE reply、不讀正式私人票匣，不能直接當作手機 LINE 端到端成功。

主要證據：

- [Runtime LRO](evidence/runtime-final-operation.json)、[部署來源 receipt](evidence/runtime-deployment-receipt.json)、[gateway release](evidence/gateway-deployment.json)
- [六項雲端測試](evidence/cloud-full-smoke.json)、[實際 Session 刪除](evidence/cloud-session-cleanup.json)
- [Trace／Logging 讀回](evidence/cloud-observability-final.json)、[首次 Trace 404](evidence/cloud-observability.json)
- [初始正式／隔離設定](evidence/cloud-inventory.json)、[截圖清單](../../screenshots/README.md)

後續正式切換、LINE 真機測試與 API 抽查會在本報告更新後才提升狀態。尚未驗證的項目不列為 PASS。
