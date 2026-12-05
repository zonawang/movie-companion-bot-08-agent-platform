# 電影夥伴 Bot 08：Node.js ADK × Agent Runtime

將部署於 Google Compute Engine 的電影夥伴 LINE Bot，遷移為 Gemini Enterprise Agent Platform 的 Agent Runtime 與既有 gateway 協作。保留 Node.js、Google ADK、LINE Rich Menu／Flex、票根確認與 LIFF 私人票匣。

本專案由 Bot 07 commit `2875b2cd7046f66306db1cfce4311409ebf5f32d` 的遷移工作副本獨立建立，沒有攜入舊 `.git` 歷史或修改 Bot 01～07 Repository。

- [遷移實作與操作指南](migration/README.md)
- [繼承的 Bot 07 功能](docs/bot-07-features.md)
- [資料保存政策](docs/privacy.md)

## 本機驗證

需要 Node.js 24.13+、npm 11.8+。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
cp .env.example .env
```

憑證只填入本機或受保護的部署環境；`.env.example` 僅保留空白憑證欄位。Runtime 與 gateway 的設定請見遷移指南。

## 驗證狀態

目前正在重新驗證繼承的程式與既有雲端資源；歷史報告不作為本次驗證通過的依據。最終結果將記錄於 `docs/presentation/11-verification-report.md`。
