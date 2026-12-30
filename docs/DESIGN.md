# How Orbit looks

The design rules for every Orbit screen, the how-to for RULEBOOK §3. The kit
(`kit/orbit.css`, `kit/ui.mjs`) carries the pieces; this page says how to use
them. The test for every screen: at arm's length, the hero is the first thing
you see and it answers what you opened the tab for; everything under it is
easy to scan; nothing looks grey, empty or out of place.

Why this page reads as it does (Jay, 2026-12-22): Orbit 2's first round was
"plain, simple, not professional": the old rules kept colour to a pointer and
turned every card grey, so every screen looked like a Settings list on a dark
page. Jay chose **rich hero + glow**: colour that means something, used with
confidence, on an Orbit page that stays calm. (The glow went on 12-24, Jay:
"maybe remove that background": a layer under the page made Safari paint
grey and black blocks over rows and controls; the page is plain.)

## 1. One hero per screen

Every screen, top to bottom:

1. **The page.** Plain: no wash, no layer under it (12-24). The strip
   under the status bar is the page's colour.
2. **The header.** The tab's title, then one line of real facts under it:
   `navTitle(title, { line })` or `pageHead(title, { line })`. 週二 12/22 ·
   2 段行程; 今天 13 場; 6,169 字 · 精熟 128. Never an explanation, never the
   app's name. The account pill and at most one action across from it; a
   tab's own action sits beside its title (`navTitle(title, { act })`: an
   icon and a word on the app's colour, Transit's 偏好). A first tab may open
   straight onto its hero with no title.
3. **The hero.** The screen's answer, as one card in its colour
   (`hero()`, `heroCardHtml()`, `.q-hero-card`): a short label, the big
   figure, one line, at most three small figures and one or two actions.
   Weather: now. Transit: the next trip. Sports: the live or next game.
   Money: 還能花. Class: the class now. News: the lead story. Words: today's
   practice. Beats: the player. Law: 問法律. Securities: 總資產. A screen
   whose content is one big object (a map, the week grid, a month, the
   player) makes that object its hero. Each app's heroes, tab by tab: §11.
4. **Sections.** A section head (`sectionHead`, `section`: the name, a quiet
   全部 › at its end), then rows or tiles.
5. **Rows** (`rowCard`, `list`, `cell`): a coloured icon tile, the name,
   one quiet line under it, a value at the end.
6. **Tile grids** (`tileGrid`): tools, places, leagues and kinds as tiles,
   two across on a phone and three or four when wide (`evenGrid`): an icon
   tile, a name and one live line (26 個, 2 天後, 猜中 24 %, 今天 10 場);
   a tile alone, or alone in its row, lies on its side. A tools tab's hero is its ways in (`heroWays`: Money's 拍照記帳 / 用說的 /
   問我的帳, Class's 編輯課表 / AI 課表編輯 / 拍照匯入) as big tiles on it.
7. **Empty states** (`empty({ art })`): a picture (§13), one line, one
   main action. Never a sentence alone.

Two heroes on one screen is two things shouting: one of them is a section.

## 2. Type: one face, one scale

One face (`--q-font`) for words and numbers; `--q-font-rounded` is the same
face.

| Role | Size / weight | Use |
| --- | --- | --- |
| Hero | `--q-t-focal` (44/50, 600) | the hero's figure |
| Title | 32/38, 700 | a tab's name (`.q-nav-title`, `.q-page-head h1`) |
| Header line | 15/20, 500, `--q-label-2` | the facts under the title (`.q-nav-line`, `.q-page-line`) |
| Section | 20/26, 700 | a part of the page (`.q-section-head h2`) |
| Sheet title | 19/24, 700 | a sheet's head; a long one wraps, never cut |
| Headline | 17, 600 | a card's, tile's or row's name |
| Body | 16–17, 400 / 500 | row titles, values |
| Secondary | 14–15, 400, `--q-label-2` | the line under something |
| Caption | 12–13, `--q-label-2` | labels over figures, small print; a list's label (13, 600) |

- **Big numbers are semibold and tabular**, never light or thin; right-
  aligned in one column.
- Secondary text is `--q-label-2`, 4.5:1 on its surface; never grey on grey.
- On colour, words are white (§3), the quiet line the same at 88 %, mixed
  solid (`--q-hc-quiet`).
- No letter-spaced caps over-lines; a label is a plain word.

## 3. Colour: meaningful, confident, tuned

- **The palette is tuned** (`--q-red` … `--q-brown`): every hue at one
  lightness in OKLCH, chroma capped, so any two sit together. Each app's
  colour is tuned the same way (`kit/brand.mjs` `UI_ACCENT`, written by
  `tools/accent-css.mjs`); the brand colour stays the icon's.
- **Where colour goes:**
  - the hero: the colour, deepening toward its foot (`--q-hc-b` →
    `--q-hc-a`), no shine;
  - every icon tile: the colour as a solid fill, the glyph white (near-black
    on a colour too light for it, `--t-on`);
  - the main action (`.q-btn.primary`) and the round action, in the hero's
    colour and words; the chosen tab's pill, a chart's line;
  - meaning: red/green for up/down (`--q-up` / `--q-down`), `--q-good` for
    money in, red for over budget or trouble, `--q-live` for live.
- **Whose colour.** The app's by default; the content's where the screen is
  about one thing: a club (Sports, its gradient head), a subject (Class), the
  sky (Weather), a category (Money), a topic (News), a song's cover (Beats).
  Real-world colours stay exact on their own mark (an MRT or bus line's
  badge, a club's crest).
- **One colour per thing, the same everywhere.** A category, subject, league
  or kind keeps its colour on its tile, its hero, its chart slice and its
  sheet. A colour never decorates: two tiles side by side differ in colour
  because they are different kinds.
- **An icon alone that does something** has a round quiet fill
  (`--q-fill-3`), 32–40 px drawn in a 44 px target (Jay 12-29: with no shape
  it looked ugly and not like a button). Bare: a grip, a row's ✕ or chevron,
  a player's own controls.
- **Words on colour** are picked, not hoped for: `heroColors(color)` in
  `kit/brand.mjs` gives the hero's colour, its deep foot and its words,
  always white (Jay 12-23: near-black words on a bright card were hard to
  read): the colour is deepened in its own hue (OKLCH, its chroma kept) just
  far enough that even the quiet line (the words at 88 %, `QUIET`, solid)
  reads 4.5:1 (`onColor`, `contrast` beside it; `tests/kit-colour.test.mjs`
  runs it over 4,096 colours). Amber and yellow lean to burnt orange as they go
  deep, never olive or brown (so never a colour mixed with black or navy:
  gold turns brown, 12-29). A block in a colour that isn't ours (a club, a
  line) too light for white, under 2.25:1, keeps its colour and takes dark
  words; Money's gold buttons too. A well on the card (a field, a pill, a block:
  `--q-hc-well`) is the foot a step toward white (its `lift`), the quiet line
  4.5:1 on it too.
  `hero({ color })`, `heroCardHtml({ color })` and `heroStyle(color)` use it;
  each app's own is written into orbit.css (`--q-hero-b`, `--q-hero-a`,
  `--q-hero-on`, `--q-hero-lift`). Dense grids (the week) use a
  tint with ink words (`--o2-tint`, `--o2-ink`).
- **AI is quiet**: the app's own bordered button with Orbit AI's mark
  (`aiTap`, `.q-ai-tap`; an ask on top of a tab as a field, `.field`:
  問我的帳); never a gradient or a purple bubble.

## 4. Surfaces, space and rhythm

- **The page** is calm: dark `#0c0d10` (never pure black), light `#f3f4f6`,
  plain, no wash or layer under it (12-24). Never a sky, a photo or a colour filling
  the screen.
- **Four surface levels, opaque, soft depth.** Dark: card `#16181c`, raised
  `#1f2126`, sheet `#121418`; a card has a faint light top edge and a
  hairline (`--o2-depth`). Light: white cards with a hairline and a two-layer
  soft shadow. The hero has a soft shadow of its own colour. No glass,
  nothing see-through.
- Tokens `--q-s-1` … `--q-s-7` = 4, 8, 12, 16, 24, 32, 48.
- **20: the page margin** (`--q-margin`); 16 inside a card; 4–8 between
  things that belong together; 16 after the hero; 24 between sections. Never
  a gap bigger than the thing it separates.
- **Group by space before lines, and by lines before boxes.** Equal gaps for
  equal relationships.

## 5. Shapes: three radii

- 12 for a cell, a control or an icon tile's card (`--q-r-cell`), 20 for a
  card or a hero (`--q-r-card`), 28 for a sheet (`--q-r-sheet`). Buttons and
  chips are capsules; icon tiles are rounded squares at a third of their
  size.
- **Don't box single things.** No card inside a card, no box around a
  section head.

## 6. Controls

| It is… | Use |
| --- | --- |
| the screen's main action | a capsule in the colour (`.q-btn.primary`); on a hero, the hero's `on` colour |
| a second action | a capsule tint (`.q-btn.tint`) or plain |
| a filter or a choice you tap | chip (`.q-chip`), a count as its badge (`count`); the chosen one solid |
| switching a whole tab's view (≤ 4) | segmented (`.q-seg`) |
| a single-choice filter row | text tabs (`.q-chips.q-texttabs`) |
| a status that's the exception (逾期, 直播中) | one tag (`.q-tag`) |
| a place to go or a tool | a tile in a `tileGrid` |
| a thing with a value | a row with its icon tile |
| a row's own action (加入, 更換) | a small pill in its colour's wash (`.q-cell-act`), never bare accent words |
| a fact (平均每天 NT$645, 3 站) | plain text, quiet |

- **Icon tiles** (`tile(icon, color, size)`): the colour solid, the glyph
  white; one size family: 28 in a dense one-line list (`sm`), 40 on a row
  or a card (the default), 48 in a tile grid (`lg`).
- **The tab bar** is opaque and raised; the chosen tab a tint pill of the
  app's colour; at most four tabs and one round action. **The day strip**
  is one quiet track: the weekday small and grey over the date big and
  bold; the chosen day a solid tile of the hero's colour with white words;
  today's 今天 bold in the app's ink (no dot).
- At most one tag per row; a row of three tags is a sentence.
- **Adding is the plus alone**: an add row is a `+` and its words in the
  row's own colours (`.q-add`), an add tile a `+` tile in the grid's last
  place.
- **No slab.** A button gives a little when pressed: no edge or shadow under
  it, no shine. No stripe along a card's edge, no line-and-dot track, no
  dashed outline.
- **Switches move like a switch** (`.q-switch`): the knob glides on a spring,
  stretches while pressed, can be dragged across, and is felt (`haptic`).

## 7. Maps: weight by relevance

Jay's example (Transit 地圖, 2026-10-27): a dozen identical yellow bubbles,
each with a bike icon, a number, a bolt and another number, all as loud as
each other and louder than the streets, the bus stops and your own position.
The map's question is "where am I and what can I use near me". So:

- **Three weights for markers.**
  1. *Quiet* (the default): a small dot in the kind's colour with a white
     ring, no text. YouBike: a 12 px yellow dot. Bus stops the same in green.
  2. *Informative*: the count appears, in a small white capsule with dark
     text and only a yellow edge, for the stations nearest you (3–5) and
     for all stations once zoomed into street level (≥ 17).
  3. *Alert*: a station with 0 bikes is the exception worth seeing: its
     dot goes grey and hollow (nothing to take), never red-loud; a station
     you've chosen or are walking to is the one filled yellow capsule.
- E-bike counts (⚡) belong to the station's sheet, not the map: one number
  per marker.
- Your position and your saved places sit above everything; markers never
  cover the blue dot.
- YouBike stays always visible and reliable (YOUBIKE CRUCIAL): quieter, not
  hidden.
- Over a map, buttons and sheets are solid, never see-through.
- Same idea for any map or chart: the reader's own data loud, context quiet.

## 8. Do and don't, from real Orbit screens

- **Money 更多, before:** eleven grey rows, each a muted glyph, a name and a
  line of explanation, the same as a Settings page. **After (工具):** the
  three ways to log (拍照, 用說的, 問) as big coloured tiles, then the tools as
  a tile grid, each showing its state (分類 26 個, 到期提醒 2 天後, 預算 2 個).
- **Transit 我的, before:** 行程, 地點, 釘選 and 規劃 as grey lists, while
  交通 repeated the same trips as 我的路線. **After:** one 交通: the next
  trip as the hero, places as tiles, trips and pinned stops as cards, the
  planning choices in a 偏好 sheet.
- **Weather 地點, before:** grey rows with a small temperature. **After:**
  the place you're in as the hero in its sky's colour, the others one list,
  each its colour's tile, its sky and when rain comes, now over the range.
- **Putting a list in order:** one quiet grip (three lines) at each row's
  end; held, the row lifts and follows the finger, the others slide aside,
  and it settles where it's let go (kit `reorder`); the row's own tap still
  opens it (`.q-row-open`); a ✕ lets go with 復原 in the toast.
- **Don't:** a grey list for anything that isn't settings; strip a card's
  colour to make it calm (it reads empty); two heroes; colours that mean
  nothing (a rainbow of tiles for one kind of thing); a gap bigger than what
  it separates; a tag on every row; bold values in every row; three radii on
  one card.

## 9. Checking a screen

Before pushing a visible change: every screen (320 and 390 upright, a phone
on its side, a tablet, a computer), light and dark
(`tools/shots.mjs <app> --before main`; WebKit where it's installed;
`tools/layout-check.mjs`; `tools/gate.mjs`). Then ask, in order:

1. Squinting, what stands out? Is it the hero, and does it answer the tab's
   question?
2. Does the header line say real facts in one line?
3. Is any list grey that isn't settings? Does every row and tile carry its
   kind's colour, and is the same kind the same colour everywhere?
4. Are words on colour readable (white, never grey or black on colour)?
5. Do the left edges line up, and the numbers down their column? Same gap
   for the same relationship everywhere?
6. On a wide screen: is it a board (hero and list wide, the rest beside, tile
   grids three or four across), or a phone's column with empty sides?
7. Is any area emptier than the spacing rule allows, or any empty state a
   sentence without its picture?
8. Is every piece in proportion: no bar or button fatter than its words, no
   icon tiny beside its text, like pieces the same size?
9. Does any label, name or number wrap at 320, or anything get cut?
10. Can any line of explanation go? Read every string aloud in Chinese and in
    English: is it what a person in Taiwan (or an English speaker) would say,
    and is the same thing named the same way everywhere?

## 10. Every screen, either way up

Jay 2026-10-31: every app works on a phone upright or on its side, a
tablet and a computer, each laid out for its own space. The kit reads the
screen (`orbit.mjs` `screenFit()`, `onScreen(fn)`) and marks `<html>`:

| Mark | When | What the kit does |
| --- | --- | --- |
| `q-tabrail` | a phone on its side (520 px tall or less), or 1100 px wide and up | the tab bar stands down the left side as a slim rail (60 wide: 22 px icons, the pick a capsule hugging its tab; `--q-tabrail-bw`); the app's round action under it; nothing floats along the foot but an accessory |
| `q-side` | a phone on its side: wider than tall, 520 px tall or less | the slim row, closer margins (12) and gaps (14), lower heads, day strips and buttons |
| `q-float` | 600 px wide and up, taller than 520 | sheets are cards in the middle of the screen, every corner round |
| `q-desk` | a computer: a mouse or a trackpad, 1000 px wide and up | the rail is a side bar down the whole left edge (200 wide, `--q-desk-w`): Orbit's mark and name at its top, the tabs as rows, the app's action a row under them, this Orbit's apps under those, the account and round buttons along its foot; the page beside it. A tablet keeps the rail |
| `q-wide` | the page has 640 px or more (540 on its side: every iPhone) | the app lays the page out as a board |
| `q-w3` | the page has 1000 px or more | three columns where there's content for them |

The page sits between the safe edges (the notch on a phone on its side)
and the rail, no wider than `--q-page-max` (720 by default: one readable
column), centred. Fixed things use `--q-vw` (the page's width), `--q-col-l`
and `--q-col-r` (beside it), `--q-mid` (its middle); never `100vw`.

**A wide screen is a board** (Jay 12-22: iPad "is still the UI's weakness").
An app that lays out raises its own `--q-page-max`
(`:root.q-wide { --q-page-max: var(--q-wide-max, 1180px) }`) and builds the
page from pieces that read their own box, never the screen (`.q-cols`,
`.q-flow`, `.q-grid`, `.q-split`; Jay 11-06), so one layout holds on a phone,
an iPad, a computer, in a sheet and in one side of a split:

- **The hero leads**: across the top, or top left with the first list under
  it and the secondary cards (tools, places, the next thing) beside. Read
  left to right, top to bottom, it is the phone's order.
- **The app places its sections** (Jay 12-29, "differ quite from mobile and
  just lack quality": dealt by height, they changed places and left holes):
  `board({ phone, cols3, cols2 })` (`kit/wide.mjs`), the same section in the
  same place every day, a wide one across two or three columns
  (`span`) over columns of its own, lists across the page under them (`foot`). Three columns only where each is a phone's width
  (325), else two; a phone's own order below that. Called again it moves only
  what changed.
- **A phone on its side** (Jay 12-30, "improve phone's landscape view") is two
  columns on every iPhone, each section in its place: `cols2`, or `side` where
  its own order reads better. Reading starts by 145 px and a hero is whole on
  the screen (`tools/layout-faults.mjs`).
- **The slim row**: on its side a tab's title, its facts line, its picker and
  its search or chips share one row 38 tall. The app marks what stands in it,
  in order: `.q-slim` (the title, a picker: its own width), `.q-slim-rest` (the
  search, the chips: what's left; a button in a plain box). Elsewhere they mean
  nothing.
- **Columns end together**: a section marked `.q-fill` (a calendar, a chart)
  takes the height left; rows marked `.q-extra`, real ones a phone doesn't
  show, come in while their column is the shorter. Never padding.
- **A timeline or a row of cards gets the width it needs** (two columns, or
  the page), or becomes rows; never a phone's sideways rail cut off inside a
  column. **A card across the page is full**, or it's one column's.
- **A sheet's cards** are a `.q-flow` (`flowColumns(root)`, `flowPut`), dealt
  by height: two from 600, three from 960. A page's sections never are.
- **A list and what it opens, side by side**: the thing opens beside the list
  (§12). A list that never leaves (a law's 目錄) is `.q-split` >
  `.q-split-list` (300) + `.q-split-main` (420 at least).
- **Like cards are a grid** (`.q-grid`, `--q-grid-min` 240; tile grids three
  or four across), never a row 1200 px long; a sideways rail shows more
  cards, never a lone half card at its end.
- **Reading stays narrow**: running text keeps lines under about 40 Chinese
  characters (720 px).
- **No empty band at the top**: on the rail's screens the round buttons (the
  account, refresh) stand in the rail, so the page starts at the top; on a
  tablet straight under the tabs, one column (Jay 12-18); a phone on its
  side keeps them at the foot. Its first line sits 20 below the edge.
- **A phone on its side is short** (330–390 px): heads, day strips and rows a
  size tighter, the hero compact, nothing extra pinned to the top or foot,
  sheets up from the foot, 600 wide at most; a page in a sheet over the whole
  screen, its foot's buttons 44, a pager in its head beside ✕. It keeps its
  head to one row, and once it has scrolled away the sheet's title says what
  it is (a game's score), as iOS's.
- **A sheet** stays a phone's width (600 at most), except one that holds a
  whole page (a game, a team, a player, a race, a law): `.q-sheet-wide`, up
  to 1080 on a tablet or a computer, a size container whose insides lay out
  by its width (`.q-sheet-cols`: two from 600, three from 1000,
  `.q-sheet-cols-2` two at most; `.q-sheet-pair`: two things side by side).
- Charts, maps and canvases redraw at the new size on `onScreen()`.

## 11. Orbit's own look: every app

Every app is built from §1–§6, in its own colour, around its own job. The
older layers of `kit/orbit.css` (原生 native, Premium, Shell, Adaptive, the
flat look, calm premium) are folded into one set of components; anything
they left behind is a bug.

| App | Tabs | The hero of each tab |
| --- | --- | --- |
| Weather | 天氣 · 地點 | now, in the sky's colour · the place you're in, the others one list |
| Transit | 地圖 · 交通 · 查時刻 | the map · the next trip (time, from → to, 再 N 分) · the from/to card |
| Sports | 首頁 · 賽事 · 轉播 · 追蹤 | the lead game (team heads) · the day's biggest game, when one stands out · what's on now or next · your next game |
| Money | 月曆 · 帳戶 · 統計 · 工具 | 還能花 · 總資產 · the month's 支出 with its chart · the three ways to log |
| Class | 今天 · 課表 · 工具 | the class now, in its subject's colour · the week grid · the ways to change it (its parts as tiles under) |
| News | 頭條 · 台灣 · 國際 · 媒體 | the lead stories · the first story · the first story · what you read |
| Words | 今天 · 單字 · 進度 | today's practice · the search · 精熟 with its ring |
| Beats | 首頁 · 創作 · 資料庫 | the player · the jam · your songs |
| Law | 首頁 · 法規 · 立法 · 我的 | 問法律 · the search (法規 \| 裁判) · the bill funnel · what you follow |
| Securities | 首頁 · 市場 · 資產 · 紀錄 | 總資產 · an index · 總報酬 · the record |
| Orbit (`/app/`) | one page | the app to pick up, in its colour (接著用, 進行中 when live); the first time, a welcome |
| The Pass sheet | Pass · 外觀 · App · 說明 | your Pass in Orbit's colour (the avatar, the name, 帳號, 里程碑) · … |
| 聯絡 Orbit | one sheet | 直接寫給 Jay, in Orbit's colour; the three kinds as tiles, the chosen one solid |

- **A card is shaped like its content.** Two teams, two rows; a line, its
  badge and its stops; a day, one line with now lit.
- **A logo is on its tile.** Every logo sits on the logo tile
  (`--q-logo-bg`), never see-through on a colour (the Rockets' red mark
  vanished on their red row; Jay, 11-03).
- **A team's head is its gradient** (Sports' team, player and driver heads):
  its club's colour in the corner fading into the card; never a solid fill of
  it (Jay 12-20: "bring back the original 漸層").
- **Live is said, not shouted.** 進站中, 即將進站, 正在進行: the words at the
  size of those around them, in the live colour; a live bus is a dot of its
  line's colour a size up from a stop's. Never a red pill: red is for
  trouble (停駛, late, over budget). (Jay, 11-03.)
- **Nothing empty on a quiet day.** A reading with nothing to show today
  says the next thing worth knowing in one line, never an empty bar or
  chart (Weather's rain on a dry day: when rain comes next, or how long it
  stays dry; Jay, 11-03).
- **A home is a home.** It opens on what's worth seeing and the one main
  action, never straight into the task (Words: a start button, not the
  first question; Jay, 11-03).

## 12. One way to move: places, pages, sheets

Jay 2026-12-07: "Cross all the apps we need a unified way to navigate cause
it's messy as fuck, some transition tab, some open a separate pop up". Every
app was read first (tabs, pages pushed in a tab, sheets, sheets over sheets,
a sheet's page changed in place, a sheet put away to open the next, a jump
to another tab from a sheet); what was mixed is now one set of rules, as
iOS's:

- **A tab is a place.** Only the tab bar, a home card's 全部 › and a sheet's
  head naming its place (Sports' league name over a game: 賽事 on that
  league, Jay 2026-10-30) move between places, the tab lighting as it goes;
  a page of its own (a shared link, a tab tapped) puts every sheet away.
- **A level of the tab's own list is a page in that tab** (a law in 法規, a
  league in 賽事, a kind, a topic): it slides in with ‹ at its top left, the
  kit's `edgeBack` swipe goes back, and back is where the list was scrolled.
- **A thing opens as a sheet over where you are**, whatever tab it was
  tapped on (a game, a bill, an article, an entry, a story), and ✕, a swipe
  down or Escape is back exactly there.
- **On a wide screen it opens beside the list** (Jay 12-29, like Mail on an
  iPad): a page of a thing (a game, a story, a stock, a law) passes
  `beside: true` to `sheet()`, and where the page has 900 px (an iPad on its
  side, a computer) it docks down the right, 520 to 760 wide. The list goes
  on beside it, the row it's of lit and where it was; another row takes its
  place, a link inside opens over it, ✕ and Escape go back, another tab puts
  it away. The iPad turned upright, it goes on as a sheet. Settings, pickers
  and forms stay sheets over the page. "Is something over the page?" is
  `covered()`, never `dialog[open]`.
- **A sheet's link opens over it.** Sheets stack: closing the top one shows
  the one under it as it was, drawn again when what changed it was saved
  (an account's balance after 轉帳, 固定收支's list after a repeat). A sheet
  never puts itself away to open the next; only a picker closes on its
  choice, and a sheet whose job is done (saved, deleted).
- **The same thing's own steps stay in its sheet** (an account → 編輯 → a
  card; a permission's page in 資格): its page changes in place with ‹ in
  the head, and a swipe in from the sheet's left edge goes back.
- **"The whole thing" from a sheet opens over it too, working as its page
  does**: Law's 打開整部法規 and a law tapped in 問法律 open the reader itself
  in a full sheet (`readOver`), never a jump to 法規. What is read over
  something is looked at, not read: it isn't 最近看過 or 繼續閱讀.
- **Out of the app** only for what the app can't show (an outlet's page,
  another site); another Orbit app opens that app.
- **A content sheet opens on its hero** (`sheetHero`, in the content's
  colour: a game's team heads, a category's colour, a line's badge); a
  sheet's head is plain.

## 13. Pictures

Jay draws them in ChatGPT from prompts Claude writes (12-21: "you give me
prompt I do it for you"); Claude picks from the batch and places them. Never
an image API, never a key asked for.

- **Where:** an empty state (one per app's main empty screens), Orbit's
  welcome, a share card's background. Never behind a page or a list.
- **Style:** one simple object, soft rounded shapes with gentle depth in
  the app's colours, a soft glow of its colour behind it, on a transparent
  background; matte, no words, no faces, no brands.
  The prompts and their shared style line: the latest send in the project's
  shared folder (`image-prompts.md`).
- **Files:** `kit/art/<app>-<what>.webp`, transparent, drawn at 2× for
  their largest size (about 240 px shown, 480 drawn), 60 KB at most, one file
  for light and dark (it sits on a card, not the page). Loaded only when
  shown (`empty({ art })` uses `loading="lazy"`).
- **Until a picture exists** the empty state shows its large icon tile in
  the app's colour, so nothing waits on art.
