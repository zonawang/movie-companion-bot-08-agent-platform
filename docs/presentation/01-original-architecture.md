# 原始專案架構

基準為 Bot 07 commit `2875b2cd7046f66306db1cfce4311409ebf5f32d`，Node.js、`@google/adk` 2.3.0。接手的遷移工作副本已有 Runtime／bridge prototype；本次先建立獨立 Bot 08 Git 歷史，再重新部署與驗證。Bot 01～07 Repository 未修改。

```mermaid
flowchart LR
  LINE[LINE 聊天室] --> Caddy[GCE：Caddy HTTPS]
  Caddy --> Gateway[Node webhook／工作佇列]
  Gateway --> ADK[LlmAgent＋InMemoryRunner]
  ADK --> Gemini[Gemini]
  ADK --> Tools[電影／影院／定位／票根工具]
  Tools --> Sources[TMDB／影院公開資料／Maps]
  Tools --> SQLite[(持久磁碟 SQLite)]
  Gateway --> UI[Rich Menu／Flex／LIFF 私人票匣]
  UI --> SQLite
```

`src/app.mjs` 驗證 LINE 簽章，先將事件落盤並回 200，再處理 Agent 與 LINE reply。`src/agent.mjs` 定義電影及票根工具。`src/store.mjs` 的草稿與確認分開，最後確認由已驗簽 postback 觸發，模型沒有直接確認工具。

`src/shelf*.mjs` 與 `public/` 實作私人票匣、LINE 身分驗證、CSRF 與 CRUD；`src/cinema-cards.mjs` 保留 Flex 分頁及使用者綁定。資料查詢與畫面呈現不應因遷移而重寫。

原 GCE 為 `movie-bot-03 / us-west1-b / e2-micro`，正式 gateway 使用 3002，SQLite 在 `/var/lib/movie-bot/movie-bot.sqlite`。原始對話存在程序記憶體，重啟後無法延續；票根則留在持久磁碟。初始實際設定見 [cloud-inventory.json](evidence/cloud-inventory.json)。
