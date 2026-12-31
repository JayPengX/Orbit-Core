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
    what: 'The person’s school timetable, homework, exams, to-dos and countdowns.',
    ask: [['明天有什麼課？', 'class_timetable'], ['這週有什麼作業和考試？', 'class_todos'], ['記下：數學習作 p.30 週五交', 'class_todo_add'], ['距離學測還有幾天？', 'class_countdown_add']],
    app: 'Printing, sharing and photographing a timetable.'
  },
  money: {
    name: 'Orbit Money 記帳',
    what: 'The person’s own accounts, spending, income and budgets, as they entered them.',
    ask: [['這個月花了多少？ 花在哪裡？', 'money_summary'], ['午餐 85 元，記一筆', 'money_add'], ['我的帳戶還有多少？', 'money_accounts'], ['上週買了什麼？', 'money_entries'], ['餐飲預算設 6000', 'money_budget_set']],
    app: 'Scanning receipts and invoices.'
  },
  news: {
    name: 'Orbit News 新聞',
    what: 'Taiwan’s and the world’s stories, each grouped from many outlets.',
    ask: [['今天有什麼新聞？', 'news_headlines'], ['我追蹤了什麼新聞？', 'news_follows'], ['追蹤這則新聞', 'news_follow']]
  },
  words: {
    name: 'Orbit Words 單字',
    what: 'English vocabulary for 學測 and 英檢, and how well the person knows each word.',
    ask: [['abandon 是什麼意思？', 'words_word'], ['今天要複習哪些單字？', 'words_list'], ['我背了幾個字？', 'words_progress']],
    app: 'Hearing a word said.'
  },
  beats: {
    name: 'Orbit Beats 音樂',
    what: 'The person’s made songs and playlists.',
    ask: [['我有哪些歌和歌單？', 'beats_library'], ['做一個讀書歌單', 'beats_list_save']],
    app: 'Playing sound, and the beat games.'
  },
  law: {
    name: 'Orbit Law 法律',
    what: 'Taiwan’s laws and the Legislative Yuan. Here for now: what the person follows and has read.',
    ask: [['我收藏了哪些法條？', 'law_mine'], ['追蹤這個法案', 'law_follow']],
    app: '問法律, Orbit’s own AI answer: read the law here and answer yourself.'
  },
  securities: {
    name: 'Orbit Securities 證券',
    what: 'A simulated brokerage with play money: real prices, never real trades.',
    ask: [['台積電現在多少？ (2330)', 'securities_quote'], ['我的模擬帳戶賺多少？', 'securities_account'], ['用模擬資金買 10 股 0050', 'securities_order'], ['我的委託成交了嗎？', 'securities_orders']]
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
- Tools are named by app: sports_*, transit_*, weather_*… Pick the one whose description matches the question. Unsure: orbit_guide (app optional) lists real questions with their tools; orbit_search finds a team, player, word, stock or 校系 by name and says which tool opens it.
- Give names as the person says them, in Chinese or English (曼聯, “Man United”, 2330). Ids come from other tools’ answers; never invent one.
- Days and times are Taiwan’s (UTC+8). Dates are YYYY-MM-DD, or today / tomorrow / yesterday.
- Answers are what the app shows now. If something couldn’t be read, the answer says so: tell the person, don’t fill it in. \`link\` opens it in the app.
- Change data only when the person asks for that change, with the app’s own tool; say what was changed. It can be undone (orbit_history, orbit_restore). orbit_read and orbit_change are the raw stored data: a last resort.
- Securities is play money. Money, Class and saved places are private: use them only for what was asked.`;
