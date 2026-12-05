# 電影夥伴 Bot 08：Node.js ADK × Agent Runtime

已將電影夥伴 LINE Bot 的 Agent 執行遷移至 Gemini Enterprise Agent Platform Agent Runtime，保留 Node.js、Google ADK、既有 LINE／Published MINI App 網址及 GCE 持久票匣。

本專案由 Bot 07 commit `2875b2cd7046f66306db1cfce4311409ebf5f32d` 的遷移工作副本獨立建立，沒有攜入舊 `.git` 歷史或修改 Bot 01～07 Repository。

- [遷移實作與操作指南](migration/README.md)
- [繼承的 Bot 07 功能](docs/bot-07-features.md)
- [資料保存政策](docs/privacy.md)
- [30分鐘技術演講素材](docs/presentation/08-demo-guide.md)
- [實際驗證報告與未完成項目](docs/presentation/11-verification-report.md)
- [開發文章 medium-08.md](medium-08.md)
- [Google Cloud 真實截圖](screenshots/README.md)

## 本機驗證

需要 Node.js 24.13+、npm 11.8+。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
cp .env.example .env
```

憑證只填入本機或受保護的部署環境；`.env.example` 僅保留空白憑證欄位。Runtime 與 gateway 的設定請見遷移指南。

## 目前成果

| 功能 | 本次結果 |
| --- | --- |
| Node.js ADK BYOC | 真實 Runtime 部署完成；Node 24.18、ADK 2.3.0 |
| GCE gateway 整合 | 六項真雲端功能測試通過 |
| Sessions | 多輪延續、跨程序恢復、實際刪除與讀回通過 |
| 私人資料隔離 | 雲端事件抽查未含原圖、私人心得或私人工具事件 |
| Observability | 真實6 spans、關聯日誌、要求數與延遲指標 |
| 正式入口與票匣 | 已切換；原4筆票根完整列雜湊一致，MINI App設定保留 |
| 本機測試 | 170項全通過 |
| LINE 實際對話 | 使用者確認正常電影回覆；Runtime對應`search_movies`成功 |
| Memory Bank | 已評估，本版未啟用自動長期記憶 |

LINE官方webhook測試亦為200。手機Rich Menu／Flex／MINI App的完整互動尚未重新實測，待補畫面列於截圖清單；詳細驗證層級見完整報告。

```mermaid
flowchart LR
  LINE --> Gateway[GCE gateway：LINE UI／持久票匣]
  Gateway -->|OAuth| Runtime[Agent Runtime：Node ADK]
  Runtime --> Gemini
  Runtime --> Sessions
  Runtime -->|authenticated tools| Gateway
  Runtime --> Observability[Cloud Trace／Logging／Monitoring]
```

Runtime min0／max1，gateway 仍是單機 SQLite。已實作閒置／手動清除的持久刪除佇列，失敗時重試；斷線期間不保證30分鐘內刪完。受管 Session 另設24h TTL，Trace中繼資料依平台保存30天。尚未實作多區高可用、異地備援、負載容量與自動告警。

## 安全與專案範圍

Gitleaks掃描提交內容未發現金鑰；僅提交空白憑證欄位的 `.env.example`，未包含 `.env`、Service Account JSON、私鑰或私人SQLite。147份來源檔案雜湊核對無變更，Bot01～07 Repository未修改。詳見 [安全檢查紀錄](docs/presentation/evidence/repository-security.json)。

`docs/presentation/01`～`11` 記錄架構、選型、Before／After、實際部署、除錯、展示、平台比較、成本及實測。現階段沒有製作投影片。
