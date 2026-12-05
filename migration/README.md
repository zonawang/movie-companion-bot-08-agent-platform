# 電影 Bot 08 → Gemini Enterprise Agent Platform

此目錄是從 GitHub `zonawang/movie-companion-bot-07` commit `2875b2cd7046f66306db1cfce4311409ebf5f32d` 延伸的遷移實作。保留 JavaScript 與 `@google/adk` 2.3.0，使用官方 any-language custom-container contract；不使用 Python ADK 的部署模板假裝已支援所有 Node 功能。

## 安裝與本機驗證

需要 Node >=24.13、npm >=11.8。測試中的模型/網路 fixture 不等於真雲端成功。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
# 啟動唯讀 runtime contract，仍需有效模型認證才能查詢
node migration/runtime-server.mjs
```

Runtime 固定綁 `0.0.0.0:8080`，GET `/` 為健康狀態。`/api/reasoning_engine` 接收 `{class_method,input}`；`/api/stream_reasoning_engine` 輸出 NDJSON。Streaming 目前是完成後的一筆結果，沒有逐 token 串流。

## 三個模式

|模式|設定|行為|
|---|---|---|
|legacy|不設定 AGENT_RUNTIME_RESOURCE|原電影 Bot 07、原 SQLite 與記憶體 ADK runner|
|pilot|AGENT_RUNTIME_RESOURCE + AGENT_ACTOR_HMAC_SECRET|只有 `/agent ...` 文字路由到唯讀 runtime；其餘功能維持 legacy|
|full|上述設定 + AGENT_MIGRATION_MODE=full + bridge設定|所有 Agent 編排走 Runtime；原資料工具、LINE UI、確認及 SQLite 留在 gateway|

Gateway 啟動仍是 `npm start`。Full 模式不需要 gateway 的 GEMINI_API_KEY；模型透過 runtime 的 Google Cloud attached identity 存取。LINE secret/token 不會傳到 runtime，亦不得放入 source archive。

## 認證與環境變數

只填入自己的環境，不要把真值提交到 Git：

- Gateway 原有設定：`LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`、`MOVIE_DATA_MODE`、`TMDB_READ_ACCESS_TOKEN`、`GOOGLE_MAPS_API_KEY`、`SQLITE_PATH`、`PUBLIC_BASE_URL`；如用 LIFF，另有 `LIFF_ID`、`LINE_LOGIN_CHANNEL_ID`、`LIFF_APP_TYPE`。
- Gateway 遷移設定：`AGENT_RUNTIME_RESOURCE`（完整 `projects/.../locations/.../reasoningEngines/...`）、`AGENT_ACTOR_HMAC_SECRET`（隨機至少32字元）、`AGENT_MIGRATION_MODE=full`、`AGENT_BRIDGE_URL=https://固定主機/internal/agent-tools`、`AGENT_BRIDGE_CONTEXT_SECRET`（另一組隨機至少32字元）。
- Runtime 非機密設定：`MOVIE_GCP_PROJECT`、`MOVIE_GCP_REGION`（Sessions所在區域）、`MOVIE_MODEL_LOCATION=global`、`GEMINI_MODEL=gemini-3.8-flash`、`GOOGLE_GENAI_USE_ENTERPRISE=true`、`MOVIE_RUNTIME_RESOURCE`、`MOVIE_BRIDGE_URL`。不要把平台保留的 GOOGLE_CLOUD_PROJECT/LOCATION/PORT 放進 deployment env。
- `MOVIE_DIAGNOSTICS` 預設不開。這是暫時除錯用途；正式/最終部署不得以它回傳模型上游內文。

Gateway-to-runtime 使用 `google-auth-library` ADC OAuth access token。GCE 上使用 attached service account；本機使用自己的 ADC。不要複製 bearer token到設定檔。LINE token、LIFF ID token、Google OAuth token用途不同。

本次測試資源：`free-9000`、runtime region `us-central1`、resource `projects/87090621268/locations/us-central1/reasoningEngines/2991418470823886848`。模型另用 `gemini-3.8-flash/global`、LOW thinking；舊 2.5 Flash 對此專案實測404。Full runner45s、client50s、單次模型HTTP30s、attempts1；仍須從真LINE驗證整體延遲，不宣稱此配置保證所有訊息在時限內完成。

## 打包與部署

```sh
# 只建立 build/create-runtime.json 與 deployment-review.json，不呼叫雲端
DEPLOY_PROJECT=free-9000 DEPLOY_REGION=us-central1 node migration/deploy-runtime.mjs

# 明確 account/project；以下才會建立新資源
DEPLOY_PROJECT=free-9000 DEPLOY_REGION=us-central1 \
DEPLOY_ACCOUNT=zonawang0804@gmail.com node migration/deploy-runtime.mjs --apply
```

更新既有資源時加 `DEPLOY_RESOURCE`；full 模式另加 `DEPLOY_BRIDGE_URL`。腳本預設 min0/max1、CPU1/memory2Gi、concurrency8，沒有自動啟用 API/擴大 IAM。縮放上限不是帳單上限。打包僅 Dockerfile/package+lock/src/migration，不含 env、node_modules、SQLite、原始私人圖片。

必要 API 包括 `aiplatform.googleapis.com` 與 `cloudresourcemanager.googleapis.com`；建置/紀錄依平台需現有 Cloud Build、Artifact Registry、Logging 等服務。呼叫者需要指定 engine 的 query 權限。本案 custom role `movieAgentRuntimeInvoker` 只有 `aiplatform.reasoningEngines.query`，直接綁在單一 engine 的 IAM policy；未保留 project-wide invoker grant。

`node migration/runtime-iam.mjs --grant`/`--revoke` 使用明確 DEPLOY_ACCOUNT/PROJECT、AGENT_RUNTIME_RESOURCE，get/merge/set 保留既有 policy/etag；僅在授權管理IAM時使用。

## Sessions、私人資料與保存政策

**受管 Sessions API 的最短 TTL 是24小時，本案設86400s，另有主動刪除與可重試佇列。** Gateway 閒置30分鐘後移除本機連結/journal，先持久記錄待刪 Session，再由背景工作每分鐘透過認證過的 `delete_session` Runtime 方法處理。重啟後可繼續重試。手動「清除位置」也會執行雲端刪除，讀回不存在才回覆完成；失敗時明確回覆待重試。斷線時不能保證30分鐘內刪完。詳見 [privacy.md](../docs/privacy.md)。

## Bot 08 Observability

Node BYOC 自行設定 OpenTelemetry：`MOVIE_ENABLE_TRACING=true`、`ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS=false`。使用原生 OTLP HTTP、短效 ADC OAuth 動態認證，匯出至 `telemetry.googleapis.com/v1/traces`。模型與工具 spans 保留耗時、名稱及 token 數；匯出 allowlist 移除訊息與私人工具結果。JSON 日誌透過 `logging.googleapis.com/trace` 關聯同一請求。

`DEPLOY_ENABLE_TRACING=true` 會由部署腳本加入設定。API 與權限應先查核；不要因缺資料就擴大 IAM。`node migration/verify-observability.mjs` 讀回真實追蹤與日誌，需明確設定 `DEPLOY_PROJECT`、`DEPLOY_ACCOUNT`。首次寫入可能等待 `_Trace` bucket 自動佈建；首次 404 不能當作已驗證。

Memory Bank 已評估，這版不自動啟用；私人票根以 SQLite 為準，短期上下文使用 Sessions。[完整實測與演講素材](../docs/presentation/11-verification-report.md) 記錄本次證據與未執行項目。

圖片、定位、既有私人草稿補述回合使用 ephemeral runner。一般回合先buffer事件，若模型選到任何私人tool，整輪user/tool/final文字均不寫入managed Sessions。這不會把SQLite票匣當成雲端session資料，也不會自動刪除使用者已確認的票根。

Gateway必須有持久磁碟；不要把 SQLite 放進 Cloud Run/Agent Runtime 的暫存檔案系統後稱為可擴展持久DB。本案保留既有GCE VM，新增獨立service/user/port3003與獨立測試DB。尚未搬移原正式DB時，LIFF與正式資料都不得宣稱已切換。

## 雲端驗證與操作

```sh
# 取得新runtime狀態，明確帳號且不輸出token
DEPLOY_PROJECT=free-9000 DEPLOY_ACCOUNT=zonawang0804@gmail.com \
AGENT_RUNTIME_RESOURCE=projects/87090621268/locations/us-central1/reasoningEngines/2991418470823886848 \
node migration/cloud-check.mjs
# 加 --query 才會執行真Gemini+ADK tools
```

VM上的 `migration/cloud-full-smoke.mjs` 只用synthetic actor，測真TMDB、重建client後的managed session、草稿及跨使用者確認；公開 sample-ticket 圖片可測辨識/補述。不發LINE訊息、不讀正式票匣。使用 `node --env-file=/etc/movie-agent-platform/environment /tmp/cloud-full-smoke.mjs`，必要時設定 GATEWAY_APP_ROOT 指向已部署release。每次真實失敗亦應保存receipt，不能重跑到成功就抹掉前次timeout。

新gateway安裝腳本 `setup-vm.py` 會新增隔離service、隨機context key、新HTTPS host與獨立持久DB，不切正式webhook。僅在已授權該VM/主機配置後執行；本次 VM 經 IAP 連線，未升級 e2-micro。

## 正式切換與回復

`cutover-vm.py` 預設唯讀，僅列aggregate數量/integrity/path，不列私人rows。

```sh
sudo python3 /tmp/cutover-vm.py
# 經本次PM/QA/root gate後才執行；目前沒有自動套用
sudo python3 /tmp/cutover-vm.py --apply
# 使用apply所產生的receipt，先保存新writes再回復舊服務
sudo python3 /tmp/cutover-vm.py --rollback /opt/movie-agent-platform/backups/cutover-TIMESTAMP/receipt.json
```

切換保留原LINE webhook/LIFF網址，只將原Caddy host的upstream由3002改3003；先停止寫入、SQLite backup、遷移同一票匣與LIFF設定，再health驗證。回復會把切換後新接受的writes保存回舊DB，避免還原成過時snapshot。實際切換/rollback演練若未執行，報告應列NOT RUN。
