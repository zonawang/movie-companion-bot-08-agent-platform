# 遷移策略及技術選型

保留 Node.js，不移植 Python。官方 Dockerfile／BYOC 已支援本案語言；既有電影來源、票根護欄、LINE UI 與測試都能繼續使用。

實作順序是：獨立建立 Bot 08 → 原有回歸測試 → 更新既有 Runtime → 更新隔離 gateway → 真實模型／資料／Sessions／追蹤測試 → 備份及正式切換 → LINE 驗證。

| 邊界 | 決策 |
| --- | --- |
| Runtime | `LlmAgent`、Runner、工具選擇與模型呼叫 |
| Gateway | 驗簽、LINE reply、LIFF、Flex、確認按鈕、SQLite |
| 工具 bridge | 固定 allowlist、Zod 參數驗證、AES-GCM invocation context、120 秒有效期 |
| 使用者身分 | LINE 驗證後由 gateway 綁定；傳入 Runtime 的 ID 使用 HMAC |
| 文字對話 | 符合保存條件才 append 至受管 Sessions |
| 圖片／定位／私人票根回合 | 短效 runner；不 append 私人事件到受管 Sessions |
| 清除 | 持久刪除佇列＋Runtime ownership check＋刪除後讀回 |

來源封裝使用 Dockerfile 與明確的原始碼目錄，壓縮包小於官方 8 MB 限制。容器監聽 `0.0.0.0:8080`，實作 query／streamQuery contract。`stream_query` 為完成後的一筆 NDJSON，尚非逐 token 串流。

Runtime 沿用既有實驗資源，配置 min 0／max 1、CPU 1、2 GiB RAM。這是控制本次實驗規模的配置，沒有驗證高負載或高可用，也不是費用上限。

正式切換以原網址的 upstream 由 3002 改為 3003，保留 LINE webhook 與 Published MINI App URL；先備份、比較完整票根列的 SHA-256，再啟動新 gateway。切換與最終驗證狀態以 [驗證報告](11-verification-report.md) 為準。
