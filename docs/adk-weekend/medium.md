# 週六共聚，週日 DevFest Taichung：我用兩個 LINE Bot 講 Google ADK

**一個週末，能完成多少事？**

11 月 21 日，我在台北講完共聚年會那一場，就直接往台中趕。隔天登上 Google DevFest Taichung 的舞台，簡報和 Demo 也換了一整套。週六我講怎麼用 ADK 改寫已經做好的咖啡 Bot，週日則帶大家看，怎麼用同一個框架從零做出電影 Bot。

**兩天、兩座城市、兩場演講。** 人生第一次這樣趕場，現在回想起來還是覺得很過癮。🚀

準備的那陣子，下班後，我一邊對咖啡護照改寫前後的統計，一邊重跑電影 Bot 的查片流程。假日再把兩套簡報打開，從頭講一遍。常常覺得某張圖改好了，真的開口才發現，自己腦中已經跳到下一步，台下的人還少聽了一段。那就回去調順序，再講一次。

## 11/21 台北共聚年會｜咖啡 Bot 做好了，下一個功能要接在哪？

謝謝 Recca Chao 邀請我到共聚年會。我拿自己做的咖啡 Bot 當例子。它已經會找店、收藏和排行程，也能把造訪紀錄整理成一份咖啡護照。原本的程式先讀紀錄、算統計，再依照有沒有資料，決定要回空狀態，還是請 Gemini 寫摘要。

我保留讀資料和算統計的程式，用 Google ADK（Agent Development Kit）的 **Workflow** 把步驟和分支排清楚。這樣我想在出發提醒前加上「查店家今天有沒有營業」，就知道要把這個 Tool 接在哪裡。我也用離線案例示範怎麼驗收。查不到可靠來源時，回覆「待確認」，原本的行程照樣保留。

![共聚年會投影片：咖啡護照在原本程式與 ADK Workflow 中的流程對照](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/02-cafe-passport-workflow.png)

*共聚年會簡報第 15 頁。同一份資料和統計，用 ADK Workflow 把步驟和分支排出來。*

## 11/22 DevFest Taichung｜用 ADK 從零做出電影 Bot

謝謝 ATai Lin 的邀請，能在 DevFest Taichung 分享這個自己從零做出來的作品，我真的很興奮。

![11 月 22 日 DevFest Taichung 投影片封面，LINE Bot 不只會聊天](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/01-devfest-taichung-cover.png)

*11/22 Google DevFest Taichung｜LINE Bot 不只會聊天！用 Google ADK 打造我的 AI Agent。*

電影 Bot 的靈感來自我自己的習慣。看電影前，我常在簡介、評論和影城場次之間切來切去。看完了，又想記下和誰一起去、散場時在想什麼。我想把這些事放進同一個 LINE 聊天室。開始寫程式時，我先讓 Bot 查對一部片就好。

> 《泥面人》在演什麼？

LINE Webhook 收到這句話，就交給 ADK。Agent 用 Gemini 理解問題，選出 `search_movies`，工具去 TMDB 查片名和簡介。Runner 跑完模型和工具之間的往返，電影 Bot 再把結果回傳到 LINE。如果我接著問「那，有評論嗎？」，Bot 就能用同一個 Session 裡的前文，知道我還在聊《泥面人》。

![DevFest Taichung 投影片：LINE Webhook、Agent、Tool、Runner 與電影資料來源的分工](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/03-movie-agent-flow.png)

*DevFest Taichung 簡報第 10 頁。從 LINE 的一句話開始，看 ADK 怎麼把查詢跑完。*

準備 Demo 時，我花了一些時間想要給大家看什麼。聊天畫面看得出 Bot 回了什麼，執行紀錄看得出它當時做了什麼。最後我把兩邊並排。左邊是附上 TMDB 來源的 LINE 回覆，右邊用離線示範，把選工具、拿資料和回覆走一遍。

![DevFest Taichung 投影片：LINE 的查片結果與 ADK 工具執行示範](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/04-movie-lookup-demo.png)

*DevFest Taichung 簡報第 8 頁。左邊是 LINE 裡附來源的查片回覆，右邊用模擬模型和虛構片名示範 ADK 執行過程。*

平常在手機上看到 Bot 回覆，我很快就開始想可以加什麼。備課時，我得停下來順著一則回覆往回找。哪個欄位是 TMDB 提供的？哪句話是 Gemini 整理的？把這段練熟，我才知道怎麼帶第一次接觸 ADK 的人，自己核對 Bot 查到的結果。

### 從查電影，到散場後存一張票根

查片跑通後，我才把場次和票根接進來。想知道今晚老虎城威秀 23:00 後有什麼，Agent 就選查場次的 Tool，到影城時刻表找資料。散場後想留一張票根，可以打字，也可以傳照片，兩種方式都會走 `prepare_ticket` 先建草稿。

我最想讓大家留意的是「確認」按鈕。Agent 可以幫我把看得清楚的片名、日期整理好，**等我看過草稿、按下確認，程式才會把它存進正式票匣。** 所以我也會驗收照片缺日期時會不會先請我補充，以及連按兩次會不會存出兩筆。用同一個 Runner 把這些情境跑過，再去看工具和票匣的結果，我才知道功能真的有照我想的方式工作。

![DevFest Taichung 投影片：ADK 先建立票根草稿，使用者確認後才存入正式票匣](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/adk-weekend/05-ticket-draft-confirmation.png)

*DevFest Taichung 簡報第 18 頁。從票根草稿到正式收藏，中間要經過本人確認。*

如果你也想試 ADK，我會建議先挑一件自己真的會做的事。查一家收藏的餐廳、找一則讀書筆記都可以。用一個 Agent 和一個 Tool，先讓一句問題有一個你能核對的結果。

## 台中場講完，我才敢說「我真的兩場都講完了耶！」

兩場的提問都很踴躍，不知道是不是「問問題送 LINE 貼圖」奏效了。🤣 台中場我特別享受 Q&A。準備演講時，我一直在練自己下一句要怎麼接。到了有人舉手的時候，終於可以先放下講稿，聽大家對這個作品好奇什麼。

講完後還有人留下來給我回饋。那些在家對著投影片反覆練過的段落，到了現場，終於有了台下的人一起討論。我很喜歡做 DevRel 的這一部分。講者準備的是自己怎麼做、怎麼想，聽眾帶來的是他們各自的經驗。光是聽大家對哪一段有興趣，我就會想到，下次還有哪個地方值得多花一點時間講。

台中場一結束，我真的很替自己高興。一路從星期六講到星期天，前面那些重跑 Demo、重練講稿的時間，都花得值得。🥹

DevFest Taichung 還有一個我想記下來的第一次。以前參加社群活動，大多有主管一起。這次我自己來，認識了好多新朋友，演講結束還一起去參加晚宴。一天開始時，我想的是等一下上台要說什麼。到晚上，坐下來跟剛認識的人吃飯、聊天，我已經開始期待下次還能在哪場活動見到大家。現在再遇到有興趣的活動，就算身邊沒人能一起去，我也更願意自己報名了。

謝謝台下願意聽、願意發問的人。這個週末能跟你們聊到這些我做過的事，真的很開心。

## 同一個電影 Bot，後來去了 DevFest Taipei

在台中，我讓大家看這個 Agent 怎麼查到第一部電影。到了 12/13 的 DevFest Taipei，我帶著同一個電影 Bot，接著講它做完以後遇到的問題。伺服器重啟，對話怎麼接下去？查詢慢了，哪一步花了最多時間？這也是我把 Agent 搬到 Google Agent Platform 的起點。 [上一篇｜從做出電影 Bot，到把 Agent 搬上平台：我的 DevFest Taipei 演講心得](https://github.com/zonawang/movie-companion-bot-08-agent-platform/blob/main/medium.md)

## 謝謝那個敢答應的自己

回頭看，我還滿佩服當時的自己，敢接下連續兩天、兩個不同題目的演講。答應之後，就用一個個下班後和假日，把 Demo 跑熟，把講不順的地方再練一遍。最後，我真的從台北講到了台中，把兩場都講完了！🥹

以後再遇到一件很想試、又有點怕自己做不到的事，我會想起這個週末。**我曾經鼓起勇氣答應，認真準備，最後真的做到了。下一次，我也想再給自己一個機會。🏆**

## 簡報與延伸閱讀

- [11/21 共聚年會｜做 Agent，一定要用框架嗎？從 LINE Bot 實戰看 Google ADK 的價值](https://speakerdeck.com/line_developers_tw/zona-gong-ju-nian-hui-fen-xiang)
- [11/22 DevFest Taichung｜LINE Bot 不只會聊天！用 Google ADK 打造我的 AI Agent](https://speakerdeck.com/line_developers_tw/movie-adk-slides-tech-light)
- [從咖啡 Bot 到電影夥伴：用 Google ADK 做出第一個查電影功能](https://medium.com/@zonawang/dd48e5f89979)
- 當時的兩天兩場紀錄。[LinkedIn](https://lnkd.in/p/gSc3-jiD) · [Instagram](https://www.instagram.com/p/DgDJGyNkmdc/)
