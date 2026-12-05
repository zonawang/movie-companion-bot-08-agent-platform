# 開發心得、限制、成本與取捨

本次最主要的修改在部署及資料邊界：Node ADK 可以留用，但程序記憶體、短效圖片、最後確認、持久票匣與雲端歷史要分別處理。把原 Bot 放進容器，無法自動解決這些問題。

Sessions 適合此案的短期上下文。Memory Bank 適合跨 Session 的長期偏好；本版沒有明確的偏好管理與同意流程，因此未啟用自動萃取。私人票根與逐字心得由 SQLite 保存，不能改用模型摘要當來源。若後續新增 Memory Bank，應有明確的記住／查閱／刪除偏好操作、使用者隔離與真實測試，再決定保存期限。

24h 是 Sessions API 的 TTL 下限，不是必須等 24h 才能呼叫 delete。Bot 08 另外建立 durable cleanup：正常情況在閒置30分鐘後的背景清理處理；服務或 API 斷線時持久排隊重試。平台 TTL 作為另一層到期設定，不能對使用者保證斷線期間一定在30分鐘內刪完。

Observability 使用官方現行 OTLP 介面與可更新的 OAuth headers。可觀測性也有資料保存需求：本版捨棄提示、回覆與工具 payload，只保存模型／工具名稱、耗時、token 數與關聯 ID。這限制了從 Trace 直接查看完整提示的能力，是刻意的資料取捨。

本次沿用既有 GCE 與 Runtime，沒有擴大 IAM；Runtime min0／max1、CPU1／RAM2Gi，可能冷啟動。實驗有模型推論、Runtime、建置、Sessions 與 trace 儲存用量，並非保證免費。Trace 平台保留30天；每日 SQLite 備份保留7份且在同一磁碟，不等於異地備援。

未實作或未驗證：多區高可用、自動告警、負載容量、gateway 水平擴展、異地災難還原、Memory Bank、自動長期偏好、逐 token streaming。最終票根與正式服務驗證以 [11-verification-report.md](11-verification-report.md) 為準。

費率參考：[Agent Platform pricing](https://cloud.google.com/products/agent-builder/pricing)、[Google Cloud Observability pricing](https://cloud.google.com/stackdriver/pricing)、[Compute Engine pricing](https://cloud.google.com/compute/all-pricing)。本次尚未完成帳單歸因，因此不填入推估節省百分比。
