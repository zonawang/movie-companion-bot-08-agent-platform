# Compute Engine、Cloud Run 與 Agent Runtime

| 比較 | Compute Engine | Cloud Run | Agent Runtime |
| --- | --- | --- | --- |
| 部署單位 | VM、OS、程序／容器 | HTTP 容器／服務 | Agent 受管 runtime；支援 Dockerfile／BYOC |
| Node.js | 自行安裝與維運 | 容器內執行 | 本案已實測 Node ADK BYOC |
| 主機管理 | 自行維護 OS、服務與容量 | 平台管理基礎設施 | 平台管理 Agent runtime 基礎設施 |
| API 邊界 | 應用自行定義 | 應用 HTTP endpoint | 遵守 runtime contract，透過平台 query／proxy 使用 |
| 本機 SQLite | 可使用持久磁碟；須處理備份 | 暫存檔案不能作持久票匣 | 暫存容器檔案不能作持久票匣 |
| 對話保存 | 自建，或另外接 Sessions | 自建，或另外接 Sessions | 可接平台 Sessions；自訂 Node 程式仍須整合 |
| 觀測能力 | 自建 log／trace／metrics 匯出 | 平台服務指標＋應用 instrumentation | Runtime 指標＋應用 instrumentation；本案明確初始化 OTLP |
| 本案使用 | LINE gateway、UI、私有資料 | 未部署 | ADK Agent、模型與工具編排 |

遷移的價值是將 Agent 的執行、上下文與觀測接上受管能力。選擇 Agent Runtime 不會自動搬走 LINE 身分驗證、交易資料或 UI，也不會自動讓 SQLite 成為跨實例資料庫。

官方的「從 local source files 部署僅支援 Python」是特定部署方式的限制；Dockerfile／Container image 文件明列 any language，不能據此判定 Node ADK 必須改寫 Python。

成本須一起看 gateway、外部 IP／磁碟、Runtime CPU／RAM、Gemini tokens、Sessions、追蹤與外部 API。沒有以此小量測試宣稱某平台一定比較便宜。
