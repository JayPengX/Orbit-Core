// What an AI that has never seen Orbit is told of it (mcp.js instructions, orbit_guide): what each
// app answers, questions as a person asks them with the tool that answers each, and what stays in
// the app. An app's new tool or feature gets its line here in the same push (docs/RULEBOOK.md).
//
//   `ask`   [question, tool]; a tool named here must exist (tests/mcp-guide.test.mjs)
//   `app`   what only the app does
export const GUIDE = {
  sports: {
    name: 'Orbit Sports 運動',
    what: 'Games, scores, Taiwan TV channels, teams, players, tables and odds for the NBA, MLB, 中職, TPBL, NFL, football’s leagues and cups, and F1.',
    ask: [
      ['今天有什麼比賽？ What should I watch tonight?', 'sports_day'],
      ['曼聯今晚在哪一台？ Where can I watch the Lakers?', 'sports_game'],
      ['愛爾達今天播什麼？ What sport is on Netflix this week?', 'sports_guide'],
      ['勇士下一場什麼時候？誰受傷？', 'sports_team'],
      ['Doncic 這季平均幾分？', 'sports_player'],
      ['英超排名、NBA 得分王、歐冠對戰表、誰會奪冠', 'sports_standings'],
      ['下週中職賽程', 'sports_games'],
      ['F1 下一站幾點？ Who won the last grand prix?', 'sports_game'],
      ['幫我追蹤阿森納', 'sports_follow']
    ],
    app: 'Watching a game’s live tracker, and playing its video.'
  },
  transit: {
    name: 'Orbit Transit 交通',
    what: 'Taiwan’s public transport, live: how to get anywhere, buses, 台鐵, 高鐵, metro, YouBike, what isn’t running, and the person’s saved places, trips and stops.',
    ask: [
      ['怎麼從台中車站去逢甲夜市？ How do I get home by 6 pm?', 'transit_plan'],
      ['307 什麼時候到捷運西門站？末班車幾點？', 'transit_bus'],
      ['台北到台中的高鐵、自強 139 誤點嗎、淡水站末班車', 'transit_rail'],
      ['公館站有哪些公車快到了？附近有 YouBike 嗎？今天台鐵正常嗎？', 'transit_near'],
      ['我存了哪些地點和行程？', 'transit_saved'],
      ['每天早上八點前到學校，存成行程', 'transit_trip_add']
    ],
    app: 'Live navigation step by step, the map, and booking tickets.'
  },
  weather: {
    name: 'Orbit Weather 天氣',
    what: 'The weather anywhere in Taiwan (中央氣象署): now, rain in the next two hours, hour by hour, ten days, warnings, air, and typhoon days off.',
    ask: [['等一下會下雨嗎？ Do I need an umbrella tomorrow?', 'weather_forecast'], ['我今天一整天的天氣（家、學校）', 'weather_forecast'], ['明天放颱風假嗎？', 'weather_dayoff'], ['把公司加到天氣，早晨天氣改成六點', 'weather_pin_edit']],
    app: 'The graphs, and choosing which cards show.'
  },
  class: {
    name: 'Orbit Class 課表',
    what: 'The person’s school timetable as each day is really held (單雙週, 調課, days off), homework, exams, countdowns, and their school’s announcements.',
    ask: [
      ['明天有什麼課？ 下週三放假嗎？ What’s my week like?', 'class_timetable'],
      ['這週有什麼作業和考試？ 距離學測還有幾天？', 'class_todos'],
      ['記下：數學習作 p.30 週五交', 'class_todo_add'],
      ['明天第2節和週五第3節調課；數學換老師了；改鐘點', 'class_manage'],
      ['學校最近有什麼公告？ 選課什麼時候？', 'class_news']
    ],
    app: 'Photographing or sharing a timetable, a subject’s icon and colour, and 專注飛行 (the focus timer).'
  },
  money: {
    name: 'Orbit Money 記帳',
    what: 'The person’s own accounts, spending, income and budgets, as they entered them.',
    ask: [
      ['這個月花了多少、花在哪裡？ 跟平常比多嗎？ 接下來要扣什麼款？', 'money_summary'],
      ['午餐 85 元，記一筆', 'money_add'],
      ['我的帳戶還有多少？', 'money_accounts'],
      ['上週買了什麼？ 今年在星巴克花多少？', 'money_entries'],
      ['餐飲預算設 6000', 'money_budget_set'],
      ['加一個帳戶；Netflix 每月 390 自動記；朋友還我 200；餘額對不上，改成 1500', 'money_manage']
    ],
    app: 'Scanning receipts and invoices.'
  },
  news: {
    name: 'Orbit News 新聞',
    what: 'Taiwan’s and the world’s stories, each gathered from many outlets and compared by side.',
    ask: [
      ['今天有什麼新聞？ What’s in the news?', 'news_headlines'],
      ['藍綠媒體怎麼報這件事？', 'news_story'],
      ['最近有台積電的新聞嗎？ 三立偏哪一邊？', 'news_search'],
      ['我可能錯過什麼新聞？（我都看哪一邊的媒體）', 'news_headlines'],
      ['幫我追蹤「學測」的新聞', 'news_follow'],
      ['我追蹤了什麼？', 'news_follows']
    ],
    app: 'Playing clips and reading the outlets’ own pages (links are given).'
  },
  words: {
    name: 'Orbit Words 單字',
    what: 'English vocabulary for 學測 and 英檢, and how well the person knows each word.',
    ask: [
      ['考我十個單字。 Quiz me on today’s words.', 'words_quiz'],
      ['abandon 是什麼意思？ 容易跟哪些字搞混？', 'words_word'],
      ['今天要複習哪些單字？ 我最常錯的字？', 'words_list'],
      ['我背了幾個字？ 這週有每天背嗎？', 'words_progress'],
      ['把 resilient 收藏起來', 'words_bookmark'],
      ['1 選 B，2 不知道，3 abandon', 'words_answer']
    ],
    app: 'Hearing a word said, and the timed 單字比賽 paper.'
  },
  beats: {
    name: 'Orbit Beats 音樂',
    what: 'Songs made to order in a style, mood and tempo (instrumental), and the person’s songs and playlists.',
    ask: [
      ['做一首 80 BPM 的 lofi。 Make me five chill songs for studying.', 'beats_make'],
      ['我有哪些歌和歌單？ 能做哪些曲風？', 'beats_library'],
      ['把這三首做成讀書歌單', 'beats_list_save']
    ],
    app: 'Playing sound, and the beat games.'
  },
  law: {
    name: 'Orbit Law 法律',
    what: 'Taiwan’s laws, cities’ rules, court rulings, bills, 立法院 and the councils.',
    ask: [
      ['房東可以不退押金嗎？ How many days of annual leave do I get?', 'law_search'],
      ['民法第184條、勞基法最近改了什麼、釋字748', 'law_read'],
      ['囤房稅修法到哪了？ 誰投贊成？', 'law_read'],
      ['這週立法院通過了什麼？ 新竹縣的立委是誰？', 'law_now'],
      ['追蹤勞基法、收藏民法184', 'law_follow'],
      ['我收藏了哪些法條？', 'law_mine']
    ],
    app: '問法律, Orbit’s own AI answer: read the law here and answer yourself, naming the articles.'
  },
  securities: {
    name: 'Orbit Securities 證券',
    what: 'Real prices, companies and markets, and a simulated brokerage with play money: never real trades.',
    ask: [
      ['台積電現在多少？ 0056 配息多少？ How has Apple done this year?', 'securities_quote'],
      ['台股今天怎樣？ 誰漲最多？ 有什麼新股可以抽？', 'securities_market'],
      ['我的模擬帳戶賺多少？ 下次配息什麼時候？', 'securities_account'],
      ['用模擬資金買 10 股 0050', 'securities_order'],
      ['0050 每月定期定額 3000；台積電跌到 2000 通知我；換 100 美元', 'securities_manage'],
      ['我的委託成交了嗎？', 'securities_orders']
    ],
    app: 'Opening a 信用, 期貨 or 複委託 account and signing its papers, lending shares, and the order book.'
  },
  apply: {
    name: '大學選系',
    what: 'University applications for Taiwan’s 高三 (申請入學 and 分發入學): all departments with the person’s chance at each, their scores and choices, and 大考中心’s past exam questions.',
    ask: [
      ['我能上哪些南部公立的法律系？', 'apply_find'],
      ['政大法律怎麼考？甄試是哪一天？ 比較這兩個系', 'apply_dept'],
      ['我該先讀哪一科？ 英文考到 13 差多少？ 申請還是分科？', 'apply_improve'],
      ['我的志願穩嗎？ 我模考進步了嗎？', 'apply_saved'],
      ['考我五題數A。 複習我的錯題', 'apply_questions'],
      ['我選 B，對嗎？', 'apply_answer'],
      ['第三次模考國文 12、英文 9，記下來', 'apply_scores_set'],
      ['把中央資工加到候選，政大排第一志願', 'apply_list_set']
    ],
    app: '像真的考試: a whole paper by hand, timed, on the real pages.'
  }
};
// (The Pass's app ids, and the names people use, to the guide's own.)
export const APP_ALIAS = { match: 'sports', orbit: 'class', vocab: 'words', stock: 'securities' };

export const INSTRUCTIONS = `Orbit is a family of apps for Taiwan. This connector answers from them and changes the signed-in person’s own data in them.

${Object.entries(GUIDE).map(([id, g]) => `- ${id} (${g.name}): ${g.what}`).join('\n')}

How to use it:
- Tools are named by app: sports_*, transit_*, weather_*… Pick the one whose description matches the question. Unsure: orbit_guide (app optional) lists real questions with their tools; orbit_search finds a team, law, story, word, stock or 校系 by name and says which tool opens it. The person’s whole day: orbit_today.
- Give names as the person says them, in Chinese or English (曼聯, “Man United”, 2330). Ids come from other tools’ answers; never invent one.
- Days and times are Taiwan’s (UTC+8). Dates are YYYY-MM-DD, or today / tomorrow / yesterday.
- Answers are what the app shows now. If something couldn’t be read, the answer says so: tell the person, don’t fill it in. \`link\` opens it in the app.
- Change data only when the person asks for that change, with the app’s own tool; say what was changed. It can be undone (orbit_history, orbit_restore). orbit_read and orbit_change are the raw stored data: a last resort.
- Securities is play money. Money, Class and saved places are private: use them only for what was asked.`;
