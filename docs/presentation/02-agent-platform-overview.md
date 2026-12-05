# 平台定位與本案服務

核對日期：2026-12-05。Google ADK 是 Agent 開發框架，Gemini 是模型；Gemini Enterprise Agent Platform 提供 Agent 部署、上下文與觀測等受管服務。API 中的 `reasoningEngines` 是資源介面名稱。

| 元件 | 本案用途 | 狀態 |
| --- | --- | --- |
| Agent Runtime | 執行 Node.js ADK Agent 與工具編排 | 已部署、真實呼叫驗證 |
| Sessions | 保存符合條件的文字上下文 | 已整合、跨 client 延續與實際刪除已驗證 |
| Memory Bank | 跨 Session 的長期偏好與事實萃取 | 已評估；本版未啟用 |
| Cloud Trace | 模型、工具與整輪請求時間軸 | 已讀回 6 個真實 spans |
| Cloud Logging／Monitoring | 關聯日誌、要求數與延遲 | 日誌及 Console 指標已驗證 |
| GCE gateway | LINE 身分、UI、持久 SQLite、工具 bridge | 持續保留 |

Memory Bank 不能替代票根資料庫。票根需要逐字心得、明確確認、更新與刪除；模型萃取的長期記憶不適合當作這些資料的來源。本版也沒有「記住偏好」的同意／管理流程，因此不自動生成長期記憶。

官方文件：

- [部署方式與 Dockerfile／Container image](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/runtime/deploy-an-agent)：這兩種方式支援 any language，並提供 TypeScript Dockerfile 範例。
- [Runtime contract](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/runtime/runtime-contract)
- [Sessions](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/sessions/manage-with-api)；[REST Session 的 TTL 下限](https://docs.cloud.google.com/vertex-ai/docs/reference/rest/v1/projects.locations.reasoningEngines.sessions)
- [Memory Bank](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/memory-bank)
- [Runtime tracing](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/runtime/tracing)；[Google 官方 OTLP 遷移指南](https://github.com/GoogleCloudPlatform/opentelemetry-operations-js/blob/main/MIGRATION.md)

Python 的 `AdkApp` 部署與自動整合範例，不等於 Node BYOC 會自動取得相同功能；本案自行接上 Sessions 與 OpenTelemetry。
