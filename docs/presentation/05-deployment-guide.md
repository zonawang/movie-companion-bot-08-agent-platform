# 實際部署步驟

本次沿用專案 `free-9000`、Runtime 區域 `us-central1`、GCE `movie-bot-03 / us-west1-b`。Runtime 資源 ID 為 `2991418470823886848`。這些是本次資源，讀者應換成自己的設定。憑證留在既有受保護環境，未下載 Service Account JSON。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
export DEPLOY_PROJECT=free-9000
export DEPLOY_REGION=us-central1
export DEPLOY_ACCOUNT=zonawang0804@gmail.com
export DEPLOY_RESOURCE=projects/87090621268/locations/us-central1/reasoningEngines/2991418470823886848
export DEPLOY_BRIDGE_URL=https://movie-agent-platform.136-67-154-252.sslip.io/internal/agent-tools
export DEPLOY_ENABLE_TRACING=true
node migration/deploy-runtime.mjs          # 只封裝與產生 review
node migration/deploy-runtime.mjs --apply  # 明確部署／更新，可能產生費用
```

本次實際使用 Dockerfile／inline source archive，平台建置容器。完成標準包含 LRO `done=true` 與真實 query 成功，不能只看 create／PATCH 回 200。[部署 receipt](evidence/runtime-deployment-receipt.json)、[最終作業](evidence/runtime-final-operation.json) 保留來源 SHA-256 與作業名稱。

Gateway 封裝只納入 package＋lock、`src/`、`migration/`、`public/`、公開測試 assets，再透過 IAP 上傳至既有 VM。`migration/setup-vm.py` 安裝獨立 release、3003 port、service 與持久 DB。`deploy/install-agent-gateway-ops.py` 安裝每日備份、保留最近七份並檢查完整性。

正式切換工具預設唯讀：

```sh
sudo python3 /tmp/cutover-vm.py
# 確認隔離測試與備份，並先告知使用者後：
sudo python3 /tmp/cutover-vm.py --apply
```

工具備份原資料、環境與 Caddy，核對票根列雜湊，再複製 LIFF 設定及切換 upstream。切換後須安裝 `deploy/bot08-startup.sh` 為 VM startup metadata，防止重開機又執行舊 Bot 07 provisioning。原 startup script 備份留在忽略的 `build/`，不提交雲端環境或私人 DB。

本次已執行 metadata 更新及 startup script：

```sh
gcloud compute instances add-metadata movie-bot-03 \
  --zone=us-west1-b --project=free-9000 \
  --account=zonawang0804@gmail.com \
  --metadata-from-file=startup-script=deploy/bot08-startup.sh \
  --metadata=bot08-release=6f73916
gcloud compute ssh movie-bot-03 \
  --zone=us-west1-b --project=free-9000 \
  --account=zonawang0804@gmail.com --tunnel-through-iap \
  --command='sudo google_metadata_script_runner startup'
```

Script exit0，未重新啟動整台 VM。metadata runner 自身的 Cloud Logging 匯出因既有 VM 身分權限被拒，限制與驗證結果見 [實測報告](11-verification-report.md)。

回復使用切換 receipt：`sudo python3 /tmp/cutover-vm.py --rollback /opt/movie-agent-platform/backups/cutover-TIMESTAMP/receipt.json`。它會先保存新服務接受的票根，再回復舊路由；另需還原 VM startup metadata。未實演的回復步驟不能標成已驗證。
