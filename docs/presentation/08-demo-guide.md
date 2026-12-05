# 30 分鐘演講與展示流程

| 時間 | 主題 | 直接使用的素材 |
| --- | --- | --- |
| 0–3 分 | 從 LINE 電影問題、拍票根與私人收藏出發 | Bot 原有畫面與公開 sample ticket |
| 3–8 分 | 原本已經有 ADK，為何還需要部署平台 | 原始架構、記憶體對話與持久票匣的差別 |
| 8–14 分 | ADK、Gemini、Agent Runtime、Sessions 各自負責什麼 | 平台概觀與三種部署平台比較 |
| 14–20 分 | 保留 Node.js 的遷移：Runtime contract＋authenticated bridge | 真實程式 Before／After、最終架構 |
| 20–26 分 | 真實證據：查詢、圖片多輪、Session 清除、Trace | receipts、Cloud Console 與 LINE 截圖 |
| 26–30 分 | TTL、私人資料、成本與技術取捨 | 限制、Memory Bank 為何暫不啟用、Q&A |

建議展示順序：

1. 查詢「請用工具搜尋魔法壞女巫，簡短說明並附來源」，確認電影資料真的來自 TMDB。
2. 問「剛才查的是哪一部電影」，說明這一輪會讀回同一個 managed Session。
3. 以公開 `assets/sample-ticket.png` 展示圖片辨識、補述與確認按鈕；確認前沒有正式票根。
4. 輸入「清除位置」，對照成功刪除的 receipt；不要把清除本機連結說成雲端已刪。
5. 開啟 Trace `9ebe01cdfa4119f5e2de7b0c0a672e25`，查看兩次 `call_llm` 與 `search_movies` 的時間。

演講當天先以截圖／錄影保存成功路徑，現場查詢作為可選展示。外部電影片單會改變、模型與冷啟動延遲會變動；使用已保存的真實結果時明確標示錄製日期。不要現場切換正式服務、改 IAM 或啟用未測試的付費元件。

這份素材不包含 AIDD 或 AI Coding，也沒有製作投影片。手機 LINE 與 MINI App 的待補畫面見 [screenshots 清單](../../screenshots/README.md)。
