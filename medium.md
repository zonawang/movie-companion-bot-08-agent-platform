# 從做出電影 Bot，到把 Agent 搬上平台：我的 DevFest Taipei 演講心得

**今年第二場 DevFest，解鎖！🚀**

DevFest Taipei 當天，我一抬頭，能坐 200 人的教室坐了將近九成。現在回想起來還是很興奮。能站上 Google 全球開發者社群一年一度的盛會，跟這麼多人分享自己動手做出來的專案，我真的覺得好榮幸！

這次我分享的是 **LINE Bot 進化論：從 GenAI 到 Agent Platform**。回頭看，前一次我帶著已經做好的咖啡 Bot 認識 Google ADK，後來用 ADK 從零做了一個自己真的會用的電影 Bot。到了 DevFest Taipei，我想接著講電影 Bot 做好以後的事。

![DevFest Taipei 演講封面：LINE Bot 進化論，從 GenAI 到 Agent Platform](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/devfest-taipei/01-talk-cover.png)

*這是我在 DevFest Taipei 的分享「LINE Bot 進化論：從 GenAI 到 Agent Platform」。*

## 在上台前，我把這四十分鐘講了又講

這兩個月接連準備了三場技術分享，幾乎所有下班後的時間和假日都留給了演講。下班後看文件、重跑電影 Bot，再到雲端對照執行紀錄。週末就改投影片、練講。看到一筆查片慢了十幾秒，就再往下查一層。遇到一段自己講起來都會打結的地方，就換個順序，再從頭講一次。

簡報曾經縮到二十頁，後來我又把搬遷的六個步驟和真實的 Dashboard 加回來。因為我希望第一次聽到 Agent Platform 的人，也能跟著我從一個 LINE 訊息走到平台上，看懂每一段是誰在處理。最後我選了自己真的遇過的問題來開場。**伺服器一重啟，剛剛那段對話去哪了？**

## 伺服器重啟後，Bot 還記得我們聊到哪嗎？

想像一下，你剛在 LINE 問完「幫我查《星際效應》」，接著打「那它是哪一年上映的？」對你來說，這兩句明明是連在一起的。但如果伺服器剛好重啟，原本放在程式記憶體裡的對話就會消失。Bot 再收到「那它呢？」，連「它」指的是哪部片都不知道。

這是我自己遇過的狀況。已經確認儲存的票根有另外寫進 SQLite，出問題的是**正在聊的那一段**。當時我才意識到，平常在 LINE 上看似很自然的一句追問，其實依賴伺服器上那份隨時可能消失的前文。

![搬遷前的架構圖：ADK Agent 跑在原本的 GCE 服務，對話放在 App Memory](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/devfest-taipei/02-before-agent-platform.png)

*搬遷前的架構。下方的 App Memory 就是當初放對話的地方。*

## Agent Platform 在這裡接手了哪些事？

**Gemini 是模型，ADK 是我用來寫 Agent 的開發框架，Google 的 Gemini Enterprise Agent Platform 則負責部署、管理和觀察 Agent。** 用電影 Bot 的例子看，我用 ADK 定義它會用哪些工具，再把寫好的 Node.js Agent 打包成容器，部署到平台的 Agent Runtime。

我把遷移拆成六步。先釐清 Agent 和原應用各自負責什麼，再部署 Agent、把可以保留的對話交給 Sessions。接著接回 LINE 入口和原有工具，用 Cloud IAM 設定哪個服務帳號可以呼叫 Runtime，最後串起日誌和 Trace，確認一筆請求從哪裡進來、經過了什麼。

搬完以後，原本的 Compute Engine 服務負責 LINE 收訊息、驗簽和回覆，也負責到 TMDB 查電影，以及用 SQLite 保存票根。我沿用這些原本就跑得動的功能，這樣可以先專心處理 Agent 的執行和對話保存。最大的改變是，**允許保存的對話有自己的保存位置和期限**。下一則訊息進來時，就算換了一個執行程序，Agent 也可以從同一個 Session 拿回前文。

![遷移後的電影 Bot 架構圖，呈現 GCE、Agent Runtime、Sessions、Cloud IAM 與觀測的分工](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/devfest-taipei/03-after-agent-platform.png)

*搬遷後，同一個 LINE 聊天室照常使用。圖上 GCE 的 Tools 指的是查片等仍由原服務執行的工具實作。*

## 有一筆查片花了 15 秒，時間都去哪了？

準備演講時，我特別想放一筆真的慢的查片紀錄。遇到這種狀況，我會先開 Dashboard，看哪段時間的請求比較慢或出錯，再把範圍縮小到單筆 Trace，看看這次到底走了哪些步驟。

![電影 Agent 在 Agent Platform 上的實際 Dashboard，顯示請求量、延遲與錯誤率](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/devfest-taipei/04-agent-platform-dashboard.png)

*Dashboard 提供一段時間的整體變化。畫面來自簡報，帳號和資源識別資訊已遮蔽。*

12 月 5 日有一筆成功的查片，整個 Runtime 花了 **15.108 秒**。我原本很容易猜「是不是查電影的 API 很慢？」但攤開那筆 Trace，`search_movies` 只花了 **0.810 秒**。橘框裡長達 **11.648 秒**的那段，是工具已經拿到資料後，第二次呼叫 Gemini，把結果整理成回覆的步驟。Trace 記下了這整段的長度，也讓我知道下一個值得問的問題。

> 如果片名已經對上了，為什麼還要等模型把同一份資料再寫一遍？

![12 月 5 日成功查片的 Trace，標出耗時 11.648 秒的第二次模型呼叫](https://raw.githubusercontent.com/zonawang/movie-companion-bot-08-agent-platform/main/docs/images/devfest-taipei/05-search-movies-trace.png)

*這是演講用的實際 Trace。第二次模型呼叫負責整理回覆，圖上量到的是整段耗時。*

於是我挑了一條很單純的路徑先改：像「幫我查《魔法壞女巫》」這種明確查片，讓 Gemini 理解需求、選工具。工具找到單一符合的結果後，程式就直接把片名、簡介和來源組成 LINE 卡片，少一次模型呼叫。

12 月 11 日，我用同一道問題、同一個模型和 Runtime，比較修改前後的結果。兩組各暖機一次，再測七次。各組取排在正中間的那筆，**Runtime 的處理時間從 10.96 秒降到 6.67 秒，少了約 4.3 秒**。前面那筆 15 秒的紀錄，則是讓我看見該改哪裡的起點。

這也是我很想讓台下帶走的部分。我在平台上看到的是一筆怎麼跑完的請求，真正省下時間的改動，是回到程式裡，重新想一遍哪一步真的需要模型。

## 講完那一刻，我真的覺得這些時間都值得了

講完的第一個念頭是「期末報告終於交了！」🤣 鬆了一口氣之後，看到有人特地留下來找我交流，那股興奮又回來了。原來那些下班後反覆確認過的細節、假日裡講不順就重來的段落，現在真的變成可以和別人聊下去的東西。**那一刻，我很替自己高興。這兩個月花的時間，真的沒有白費。**

當天還解鎖了另一件事。平常身為 DevRel，比較常是我在訪問別人，這次換成自己接受 DevFest 的訪談。沒有事前彩排，就這樣聊完了十分鐘。晚上又在晚宴認識了不同領域的講者。對一個有點 I 的 E 人來說，一天下來很累，也真的很開心。😆

特別謝謝 Evan Lin 給我的建議，還特地到現場陪我做最後衝刺。也謝謝每一位來聽、願意在散場後多留一下聊聊的人。我很喜歡透過分享逼自己學習。從一開始還在查文件，到後來可以把這段經驗講給別人聽，那份信心是做過一次又一次之後，才慢慢長出來的。

最後也想跟自己說，這兩個月辛苦了。謝謝自己願意花這些時間，把一開始還在摸索的題目，講成一場我自己也很喜歡的分享。**又一次，做到了！💪🏻**

如果你手上也有一個做好的 Agent，可以先挑一個自己常用的任務試試。把它部署上去，用有權限的服務帳號送出一筆查詢，再回到平台找出同一次執行的紀錄。等你能沿著一筆結果，說清楚它從哪裡來、在哪裡慢下來，你就開始知道怎麼照顧這個 Agent 了。

> 做出 Agent 是起點，接住使用者才是上線。

## 專案與延伸閱讀

- [電影夥伴 Bot 08｜原始碼與遷移實作](https://github.com/zonawang/movie-companion-bot-08-agent-platform)
- [從咖啡 Bot 到電影夥伴：用 Google ADK 做出第一個查電影功能](https://medium.com/@zonawang/dd48e5f89979)
- [Google 官方文件｜將 Agent 部署到 Agent Runtime](https://docs.cloud.google.com/gemini-enterprise-agent-platform/scale/runtime/deploy-an-agent)
- 現場花絮與短版心得：[LinkedIn](https://lnkd.in/p/g5m_uBTE) · [Instagram](https://www.instagram.com/p/Dg6ARfJklhM/)
