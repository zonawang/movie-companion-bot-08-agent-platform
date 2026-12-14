# 一個週末、兩場演講：我在共聚年會與 DevFest Taichung 分享的 ADK 實戰

**人生第一次解鎖週末連續兩天、兩場演講！🏆**

11 月 22 日，在 Google DevFest Taichung 講完，我才真的回過神來。昨天我還在共聚年會講怎麼改一個已經做好的咖啡 Bot，今天居然又站上了 DevFest 的舞台，和大家聊我怎麼從一個空專案做出電影 Bot。兩場都講 Google ADK，準備的時候，腦袋卻要一直在兩個問題之間切換。

一個是「我的 Bot 已經能用了，再加功能要從哪裡改？」另一個是「我連 Bot 都還沒做，第一步要先做到什麼？」

為了把這兩件事講清楚，那陣子我把不少下班時間和假日都留給了 Demo 和練講。咖啡那場要回頭確認改寫後的統計有沒有對上，電影那場要從 LINE 裡的一句話，一路講到工具真的有執行。碰到一張圖自己講了好幾遍還是很卡，我就重排順序，再講一次。兩場一起準備，比我原先想的難很多。

![11 月 22 日 DevFest Taichung 投影片封面，LINE Bot 不只會聊天](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/01-devfest-taichung-cover.png)

*11/22 Google DevFest Taichung｜LINE Bot 不只會聊天！用 Google ADK 打造我的 AI Agent。*

## 11/21 共聚年會｜同一份咖啡護照，換個組法

謝謝 Recca Chao 邀請我到共聚年會。我帶去的是一個已經會找咖啡廳、收藏、排行程，也有咖啡護照的 LINE Bot。做久了，每次想到「再幫我加一個功能」，我得先想清楚新功能要插在哪裡，會碰到哪些原本就能用的流程。

我用咖啡護照來講這次改寫。原本的程式先讀造訪紀錄、算統計，再看有沒有資料，決定要回空狀態，還是請 Gemini 整理一份摘要。我沿用原本的資料讀取和計算，把執行順序和分支交給 Google ADK（Agent Development Kit）的 **Workflow**。這樣一來，打開流程就看得到，資料先去哪裡、什麼時候要分岔、最後在哪裡收尾。

![共聚年會投影片：咖啡護照在原本程式與 ADK Workflow 中的流程對照](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/02-cafe-passport-workflow.png)

*共聚年會簡報第 15 頁。同一份資料和統計，用 ADK Workflow 把步驟和分支排出來。*

之後要做出發提醒，就可以把「查今天有沒有營業」接成一個 Tool，固定在提醒發出前執行。我在簡報裡用離線案例示範怎麼驗收，分別測店家營業、休息、來源不足和查詢失敗。像是找不到可靠來源，就回「待確認」，把原本的行程留著。對我來說，這就是改框架最實際的理由。下一次想到新功能，我知道該從哪一段接進去，也知道要測什麼。

## 11/22 DevFest Taichung｜從一個 Agent、一個查片工具開始

隔天換我帶著一個全新的專案站上台。謝謝 ATai Lin 的邀請，能到 DevFest Taichung 分享自己從零做的作品，我真的很興奮。

準備這場時，我花了一些時間想，第一句要講什麼。我想讓第一次聽到 ADK 的人，也聽得懂 Agent、Tool、Runner 這些詞在同一個專案裡各做了什麼。後來我把開場留給一個很日常的問題。**你平常怎麼挑電影？** 有人先看影城網站，有人滑 IG 找預告，也有人交給朋友決定，自己負責出現。🤣 我喜歡用這個問題開場，因為我平常也真的會這樣跟朋友聊電影。

電影 Bot 的起點很日常。想看一部片，我會先找簡介、看評論，再去查附近哪間影城有場次。看完以後，又想記一下是跟誰去的、當時有什麼感想。我想試試看，這些事能不能在同一個 LINE 聊天室慢慢做起來。

所以第一版，我只給自己一個任務。**在 LINE 問一個片名，Bot 能查到簡介、附上資料來源，再把結果回給我。** 像是「《泥面人》在演什麼？」這句，LINE Webhook 收到後交給 ADK。Agent 用 Gemini 理解問題、選出 `search_movies`，Tool 去 TMDB 查資料，Runner 負責跑完模型和工具之間的往返。如果我再問「那，有評論嗎？」，同一個 Session 裡的前文就能讓 Bot 接著聊那部片。

![DevFest Taichung 投影片：LINE Webhook、Agent、Tool、Runner 與電影資料來源的分工](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/03-movie-agent-flow.png)

*DevFest Taichung 簡報第 10 頁。從 LINE 的一句話開始，看 ADK 怎麼把查詢跑完。*

我準備 Demo 時，還特別把「使用者最後看見什麼」和「背後怎麼跑」放在同一張投影片上。左邊看 LINE 回覆裡的電影簡介和 TMDB 來源，右邊跟著離線示範去看 ADK 怎麼呼叫工具、拿回資料，再交給模型整理。這也變成我做第一版時的驗收方式。除了自己讀一遍回答，我也回去看它到底有沒有用到我接進來的工具。

![DevFest Taichung 投影片：LINE 的查片結果與 ADK 工具執行示範](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/04-movie-lookup-demo.png)

*DevFest Taichung 簡報第 8 頁。左邊是 LINE 裡附來源的查片回覆，右邊用模擬模型和虛構片名示範 ADK 執行過程。*

現在回頭看，準備 Demo 讓我重新看見自己做這個 Bot 的過程。平常自己在電腦前，看到 LINE 回了一句話，下一個念頭常常是「好，那再加場次」。為了上台，我得把這句回覆倒回去看，從工具查到的資料、模型怎麼整理，一段一段說清楚。我很喜歡這種被演講逼著慢下來的感覺。原來做完一個功能之後，還可以再花點時間，弄懂自己究竟做對了什麼。

### 查得到一部片之後，我才開始想怎麼留下那一場

第一條流程跑通後，我才把場次和票根接上來。想問「今晚老虎城威秀 23:00 後有什麼？」就讓 Agent 選查場次的 Tool，到影城時刻表找資料。散場後想記下這場電影，可以打字，也可以傳票根照片，沿用同一個 `prepare_ticket` 先建草稿。

這個功能裡，我最在意的是按下「確認」的那一下。**Agent 負責把片名、日期等資訊整理成草稿，使用者確認後，程式才把它存進正式票匣。** 日期看不清楚就先請使用者補充，確認按了兩次也只該留一筆。這些情況我會寫進驗收，真的用 ADK Runner 跑一遍，再去看工具有沒有選對、票匣最後多了幾筆。

![DevFest Taichung 投影片：ADK 先建立票根草稿，使用者確認後才存入正式票匣](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/05-ticket-draft-confirmation.png)

*DevFest Taichung 簡報第 18 頁。從票根草稿到正式收藏，中間要經過本人確認。*

如果你也想試 ADK，我很喜歡從這種小任務開始。把「查電影」換成你平常會做的事，像是找一則讀書筆記、查一家收藏的餐廳。先用一個 Agent 和一個 Tool，讓一句問題有一個你能核對的結果，接下來要加什麼，做過一輪自然會比較有感覺。

## 到了 Q&A，終於可以跟大家聊聊了

兩場的提問都很踴躍，不知道是不是「問問題送 LINE 貼圖」真的有效。🤣 台中場我特別享受 Q&A。準備時，我反覆練的是怎麼照著自己的順序把故事講完。等到有人舉手，換台下的人決定接下來聊什麼，那個時候我也可以放下「下一張要講什麼」，好好聽大家對這個作品的反應。

最開心的是，講完後還有人留下來給我回饋。下班後和假日一遍遍練習時，我只能靠自己判斷哪裡有沒有講清楚。到了現場，聽見台下的人哪裡想多聽一點、哪裡有不同的看法，我也有機會從他們的角度再想一次。這種來回，是我很喜歡做 DevRel 的一部分。

## 一個人到台中，最後和新朋友一起吃晚餐

DevFest Taichung 也是我第一次自己一個人出席社群活動。以前大多有主管一起，這次自己來，在台中認識了好多新朋友，講完還一起去參加晚宴。這趟出門是為了演講，回頭想這一天，最鮮明的畫面之一是和剛認識的人坐在一起吃飯、聊天。以後再遇到有興趣的社群活動，就算只有我有空，我也更想自己去看看了。

到週日真的把第二場講完，我才敢跟自己說：「欸，我真的兩場都講完了耶！」🥹 一整個週末下來累翻，更多的是開心。回想那些 Demo 重跑了幾遍、投影片順序換了幾次，最後能把兩個專案裡實際做過的事講給大家聽，我真的很替自己高興。**兩天兩場，挑戰成功！也謝謝那個一直願意再練一遍的自己。💪🏻**

## 這個週末，也接到了後來的 DevFest Taipei

在台中，我講的是怎麼用 ADK 把電影 Agent 做出來。接著我碰到的是上線後的問題。伺服器重啟了，Bot 怎麼接上剛才的對話？如果查電影變慢，我能去哪裡看是哪一步花了時間？這些問題讓我把同一個電影 Agent 搬到 Google Agent Platform，也成了 12/13 DevFest Taipei 的分享主題。

如果你先讀了上一篇，這場台中分享就是電影 Agent 最早的樣子。從 LINE 裡一句「這部片在演什麼？」開始，到後來能在雲端找回同一筆查詢的執行紀錄，我在兩場演講裡各講了一段。 [上一篇｜從做出電影 Bot，到把 Agent 搬上平台：我的 DevFest Taipei 演講心得](https://github.com/zonawang/movie-companion-bot-08-agent-platform/blob/main/medium.md)

## 簡報與延伸閱讀

- [11/21 共聚年會｜做 Agent，一定要用框架嗎？從 LINE Bot 實戰看 Google ADK 的價值](https://speakerdeck.com/line_developers_tw/zona-gong-ju-nian-hui-fen-xiang)
- [11/22 DevFest Taichung｜LINE Bot 不只會聊天！用 Google ADK 打造我的 AI Agent](https://speakerdeck.com/line_developers_tw/movie-adk-slides-tech-light)
- [從咖啡 Bot 到電影夥伴：用 Google ADK 做出第一個查電影功能](https://medium.com/@zonawang/dd48e5f89979)
- 當時的兩天兩場紀錄。[LinkedIn](https://lnkd.in/p/gSc3-jiD) · [Instagram](https://www.instagram.com/p/DgDJGyNkmdc/)
