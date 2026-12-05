# 關鍵程式碼與 Before／After

本次接手前的遷移副本已包含 `migration/full-agent.mjs`、`full-client.mjs` 與 tool bridge；這些不是本次從零新增。Bot 08 重新驗證它們，另補上可觀測性、可重試的雲端清除及部署操作。

| 主題 | Bot 07 | Bot 08 |
| --- | --- | --- |
| Agent 執行 | GCE 程序內 `InMemoryRunner` | Runtime 的 `Runner`＋`VertexAiSessionService`；私人回合使用 ephemeral runner |
| 私人工具 | 直接呼叫本機 Store | Runtime → 已認證 bridge → gateway Store |
| 確認票根 | gateway 已驗簽 postback | 保持同一路徑，模型仍不能確認 |
| 對話到期 | 程序記憶體清理 | 本機 journal 清理＋持久刪除工作＋雲端讀回 |
| 追蹤 | 工具名稱日誌 | ADK 原生 model／tool spans、整輪 root span、關聯日誌 |

原程式建立記憶體 runner：

```js
const runner = new InMemoryRunner({ agent, appName: 'movie_companion' });
```

Full Runtime 透過共用 Session service 讀回歷史，私人工具可能被選中前先 buffer：

```js
buffer = new BufferedSessionService({ session: state, upstream: sessions });
const runner = new Runner({ agent, appName: resource, sessionService: buffer });
// 確定整輪可保存後才 commit；私人或失敗回合丟棄 pending events。
```

新增的 `managed_session_cleanup` 表不存訊息。到期時先排入 `(actor, session_id)` 再移除本機連結；Runtime `delete_session` 透過 bridge 驗證請求身分，SDK 核對 Session owner，刪除後讀回不存在才讓 gateway 移除工作。

`migration/observability.mjs` 設定 `ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS=false`，再以 exporter allowlist 移除內容欄位、events 與錯誤文字。OAuth headers 每次匯出取得短效 token，不把金鑰放進容器來源。

可核對檔案：`src/server.mjs`、`migration/full-agent.mjs`、`full-client.mjs`、`tool-bridge.mjs`、`gateway-state.mjs`、`observability.mjs`，及 `test/session-cleanup.test.mjs`、`test/observability.test.mjs`。
