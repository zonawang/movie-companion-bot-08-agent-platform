# 最終部署架構

以下架構已部署，正式 LINE upstream 已切到3003；原4筆票根內容雜湊一致，使用者已確認實際電影查詢正常回覆。驗證範圍與尚未驗證的手機UI操作請看 [驗證報告](11-verification-report.md)。

```mermaid
flowchart LR
  L[LINE／Published MINI App] --> C[GCE Caddy：既有 HTTPS origin]
  C --> G[Node gateway：身分／佇列／LINE UI]
  G -->|短效 Google OAuth| R[Agent Runtime：Node ADK]
  R --> M[Gemini：global endpoint]
  R --> S[(Managed Sessions)]
  R -->|加密 invocation context| B[Gateway tool bridge]
  B --> D[(持久 SQLite：票根／journal／刪除佇列)]
  B --> Q[TMDB／Maps／影院來源]
  G -->|delete_session：重試直到讀回不存在| R
  R --> O[Cloud Trace＋Logging]
  R --> P[Runtime Monitoring 指標]
```

Runtime 僅執行 Agent／模型／工具編排。Gateway 保管 LINE token、reply token、登入、最後確認、Flex 分頁及 SQLite；Runtime 不持有 LINE 憑證，也不把私人票匣放進暫存容器磁碟。

符合保存條件的文字回合使用受管 Sessions；圖片、精確定位與私人資料回合不 append。Session 設 24h TTL，另以 gateway 的持久佇列在閒置或手動清除時提早刪除。追蹤只保留技術中繼資料，Cloud Trace 保存 30 天。

GCE gateway 仍是單機、單程序與 SQLite，尚未改成可水平擴展的資料服務。Runtime 可調整縮放，但這不代表整個 Bot 已有多區高可用或可無限制增加 gateway replicas。
