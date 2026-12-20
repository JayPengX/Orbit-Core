# How Orbit looks

The design rules for every Orbit screen. The kit (`kit/orbit.css`,
`kit/ui.mjs`) carries the tokens; this page says how to use them. The test
for every rule is the same: hold the phone at arm's length and squint. One
thing should still stand out, and it should be the thing the person opened
the tab for.

Why this page exists (Jay, 2026-10-27): the apps looked "AI-made". Not from
any one mistake, but from the same few habits on every screen: a glowing
gradient card on every tab, every fact in a capsule, every number bold, every
group in its own box with the same radius, the app's colour sprinkled on
everything. Each habit is fine once. Repeated, they flatten the screen so
nothing leads. The fix is not another app's look; it's restraint, so the few
loud things mean something.

## 1. One focal point per screen

- Every tab answers one question (RULEBOOK §2). The answer is the focal point:
  the biggest type on the screen, with the most space around it. Money's
  月曆: what I spent this month. Weather: how warm it is now. Sports: the
  game on now.
- **The focus is a card.** The focal block (`.q-focus`: a quiet label, the
  number at `--q-t-focal`, one line under it, at most three small figures)
  is a graphite card, the same surface as `.q-hero-card`, with colour only
  inset on what it names (§11; until 2026-11-03 it wore the app's colour).
  What's *on* it stays calm: one big number, plain words, no capsules. Jay
  2026-10-27: an open, card-less focus made every screen "feel so empty".
- At most **one** coloured surface per screen. A second one means two
  things are shouting; demote one.
- Everything else steps down: section heads, then rows, then captions. If
  two things on one screen are the same size and weight, ask which matters
  more and shrink the other.

## 2. Type: few sizes, two weights

| Role | Token | Use |
| --- | --- | --- |
| Focal | `--q-t-focal` (44/50 rounded 700) | the one number a screen is about |
| Large title | `--q-t-large` (34, 700) | a tab's name, non-home tabs only |
| Section | `--q-t-title3` (20, 600) | a part of the page |
| List label | `.q-list-head` (15, 600, grey) | the name of a group of rows |
| Body | 16–17, 400 / 500 | row titles, values |
| Secondary | `--q-t-subhead` (15, 400, `--q-label-2`) | the line under something |
| Caption | `--q-t-footnote` / `--q-t-caption` (13 / 12, grey) | labels over figures, small print |
| Figure | `--q-t-figure` (17, 600 rounded) | a number beside the focal one |

- **700 is for two things only:** the focal number and a large title. A
  screen with five bold numbers has no bold number.
- Row values are 500, not bold: the row's *name* is what you scan for.
- Grey (`--q-label-2`) is the second voice: labels, units, the line under.
  Never grey on grey (grey text on a `--q-fill` box); put grey text on the
  page or a white cell.
- Numbers are tabular (`font-variant-numeric: tabular-nums`) and
  right-aligned in one column, so they line up down a list.
- No letter-spaced caps over-lines (`700 13px, 0.04em`): they read as a
  template. A label is a plain word in grey.

## 3. Colour with a meaning

- **Neutral by default.** Text is black (white in dark) and grey; surfaces
  are the grouped background and white cells.
- **The app's colour is a pointer, not paint.** It marks: the chosen tab,
  the primary action, the selected item, what is live, and *one* highlight that
  tells the person something (Money's big days). If a screen uses the
  accent on more than about four things, take it off the ones that only
  decorate.
- **Meaning colours** only where the value carries the meaning: red/green
  for up/down (Taiwan's way, `--q-up` / `--q-down`), `--q-good` for money
  in, red for over budget or empty, `--q-live` for live. Never as decoration.
- **Keep the surfaces.** The hero and focus cards are graphite cards lit
  from above (§11); a class, a subject, a team or a line wears its own
  colour as an inset band or badge on them. Calm comes from what's on a card
  (fewer capsules, weights and accent marks), never from stripping cards
  away (Jay 2026-10-27).
- **AI is quiet** (Jay 2026-11-14: the purple AI button was "disruptive and
  ugly"). An AI action on a tap (重點摘要, 白話解釋) is the app's own grey
  bordered button with Orbit AI's mark (kit `aiTap`, `.q-ai-tap`): the mark
  is its one touch of colour. Never a gradient, a filled AI colour or a
  purple bubble; what AI wrote sits on the page's own cells.
- Icon tiles (white glyph on a colour squircle) say *which kind* (a
  category, an account). Not on every row or heading, and a group that's all
  the same kind needs none.

## 4. Space: a 4-point scale, used as a rhythm

Tokens `--q-s-1` … `--q-s-7` = 4, 8, 12, 16, 24, 32, 48.

- 16: the page margin and a card's padding. Everything lines up on that
  one left edge (16 + 16 inside a card).
- 4–8: things that belong together (a label over its number, a list label
  over its rows).
- 16: after the focal block, and between groups of one list (現金 / 銀行帳戶).
- 24: between sections (`.q-section`). Never more between two parts of
  one page: a gap bigger than the thing it separates reads as a hole
  (Jay 2026-10-27, "so much gap for IDK what" on Money 帳戶 and Sports
  首頁). A line naming what follows (Sports' 今天 · 11 場) sits 8 above it.
- **Group by space before lines, and by lines before boxes.** Closer = related.
  If a hairline already separates two rows, they don't also need two cards.
- Equal gaps for equal relationships. A random 14 here and 10 there is
  what makes a screen feel assembled rather than designed.

## 5. Shapes: one family

- One container radius, `--q-r-card` (22): the hero, row cards, lists,
  cards. `--q-r-cell` (12) for tiles and cells inside. Capsules for
  controls only (buttons, chips, the segmented control, search).
- **Don't box single things.** A card holds rows that belong together. One
  number doesn't need a card; one row can sit in a list with its siblings.
- No card inside a card. No box around a section head.

## 6. A chip or plain text?

A capsule says "tap me" or "this is a state". So:

| It is… | Use |
| --- | --- |
| a filter or a choice you tap | chip (`.q-chip`); chosen = accent text on its wash |
| switching a whole tab's view (≤ 4) | segmented (`.q-seg`) |
| a status that's the exception (逾期, 直播中, 已停售) | one tag (`.q-tag`) |
| a fact (平均每天 NT$645, 3 站, 20 日繳款) | plain text, grey |
| on every row | not a tag: it's a column, write it as text |

At most one tag per row. A row of three tags is a sentence; write the
sentence.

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
- Same idea for any map or chart: the reader's own data loud, context quiet.

## 8. Do and don't, from real Orbit screens

- **Money 月曆, before:** a black-and-gold gradient card with four bold
  numbers, then 31 day squares each tinted gold, each with a bold date and a
  bold amount. Nothing led. **After:** the month's spending on its focus card
  at the focal size, a 4 px budget bar, one grey line, income and 結餘 as two
  small figures. Days are plain numerals with the amount small and grey;
  only the month's few biggest days (over twice the budget's daily share,
  top five) carry the accent. Today is accent text; the picked day the one
  filled circle.
- **Money 帳戶:** the net worth on its black-and-gold focus card; 現金 / 銀行帳戶 / 信用卡 are
  list labels (15, grey), not section titles competing with it; balances 500.
- **Money 統計:** "平均每天 NT$645" was a gold capsule: a fact, so plain text.
- **Law 首頁:** the 問法律 card kept (it's an action) in its indigo; the
  over-line a plain grey word, not spaced caps.
- **Putting a list in order (Weather 版面, Sports 我的聯賽, before):** ↑ ↓
  buttons beside a switch on every row, or tap a logo then 往後 again and
  again. **After:** one quiet grip (three lines) at each row's end; held, the
  row lifts on a lighter plate with a soft shadow and follows the finger,
  the others slide aside, and it settles where it's let go (kit `reorder`).
  A row's own tap still opens it (`.q-row-open`); a ✕ lets go of one with
  復原 in the toast. One short line under the list says how (按住 ≡ 拖曳).
- **Don't:** strip a card's colour to make it calm (it reads empty); a
  gap bigger than what it separates; a colour tile on every row; a tag on
  every row; bold values in every row; 3 radii on one screen; accent on
  icons, labels, numbers and buttons all at once.

## 9. Checking a screen

Before pushing a visible change: every screen (320 and 390 upright, a
phone on its side, a tablet, a computer), light and dark
(`tools/shots.mjs <app> --before main`; WebKit where it's installed). Then ask, in order:

1. Squinting, what stands out? Is it the answer to the tab's question?
2. How many bold things, how many accent things, how many boxes? Can one go?
3. Do the left edges line up, and the numbers down their column?
4. Is every capsule something to tap or a real exception?
5. Same gap for the same relationship everywhere?
6. On a wide screen: is the space used (columns, a grid), or is it one
   phone's column with empty sides or one row stretched across?
7. Is any area emptier than the spacing rule allows (a tall card holding
   little, a blank half row, a band of nothing)? Shrink it.
8. Is every piece in proportion: no bar or button fatter than its words, no
   icon tiny beside its text, like pieces the same size?
9. Does any label, name or number wrap at 320? Is anything left of an older
   look (RULEBOOK §3 "No old look left")?
10. Can any line of explanation go? Read every string aloud in Chinese and
    in English: is it what a person in Taiwan (or an English speaker) would
    say, and is the same thing named the same way everywhere?

## 10. Every screen, either way up

Jay 2026-10-31: every app works on a phone upright or on its side, a
tablet and a computer, each laid out for its own space with today's look.
The kit reads the screen (`orbit.mjs` `screenFit()`, `onScreen(fn)`) and
marks `<html>`:

| Mark | When | What the kit does |
| --- | --- | --- |
| `q-tabrail` | a phone on its side (520 px tall or less), or 1100 px wide and up | the tab bar stands down the left side as a slim rail (60 wide: 22 px icons, the pick a capsule hugging its tab; `--q-tabrail-bw`); the app's round action under it; nothing floats along the foot but an accessory |
| `q-float` | 600 px wide and up, taller than 520 | sheets are cards in the middle of the screen, every corner round |
| `q-desk` | a computer: a mouse or a trackpad, 1000 px wide and up | the rail is a side bar down the whole left edge (224 wide, `--q-desk-w`): the app's mark and name at its top, the tabs as rows, the app's action a row under them, the account and round buttons along its foot; the page beside it. A tablet keeps the rail |
| `q-wide` | the page has 640 px or more | the app lays the page out in two columns |
| `q-w3` | the page has 1000 px or more | three columns where there's content for them |

The page sits between the safe edges (the notch on a phone on its side)
and the rail, no wider than `--q-page-max` (720 by default: one readable
column), centred. Fixed things use `--q-vw` (the page's width), `--q-col-l`
and `--q-col-r` (beside it), `--q-mid` (its middle); never `100vw`.

**Laying a page out wide.** An app that lays out raises its own
`--q-page-max` (`:root.q-wide { --q-page-max: var(--q-wide-max, 1180px) }`) and then:

- **Pieces that fit their own width** (Jay 2026-11-06: "such a work to
  adjust UI design constantly over three kind of devices"). `.q-cols`,
  `.q-flow`, `.q-grid` and `.q-split` read the box they are in, never the
  screen, so one layout holds on a phone, an iPad, a computer, in a sheet
  and in one side of a split. Build a wide page from them, not from
  `q-wide` rules of your own.

- **Keeps the phone's order.** Reading left to right, top to bottom gives
  the same order as the phone's one column. The focus stays first: top
  left, or across the top.
- **Two columns of phone width, not one wide one.** The tab's answer and
  its list on the left; what goes with it (related lists, tools, the next
  thing) on the right. `.q-cols` (two once each is 290 wide, `.q-cols-3` three, `.q-span`
  runs across). Each column is laid out as on a phone, so nothing inside
  needs a wide version.
- **A list and what it opens, side by side** where a tab is a list of
  things that each open a page (games, laws, entries): on a wide screen
  the opened one can fill the right pane instead of a sheet: `.q-split` >
  `.q-split-list` (300) + `.q-split-main` (420 at least), one over the
  other when both don't fit.
- **Like cards become a grid** (`.q-grid`, `--q-grid-min` 240 by default),
  never a list row 1200 px long. A sideways rail of cards shows more cards,
  never a lone half card at the end.
- **Reading stays narrow.** Running text (a law, a ruling, a word's
  meaning) keeps lines under about 40 Chinese characters (720 px).
- **A phone on its side is short** (330–390 px): no hero taller than half
  the screen, nothing extra pinned to the top or foot, sheets up from the
  foot, 600 wide at most. A page in a sheet keeps its head to one row (a
  game's: the sides, the time and the stage in one line; its follow star in
  the sheet's head across from ✕) and, once the head has scrolled away, the
  sheet's title says what it is (a game's score), as iOS's.
- **No empty band at the top.** On the rail's screens the top line's round
  buttons (the account, refresh) stand in the rail, so the page starts at
  the top; the rail stands at the top beside the page. On a tablet they sit
  straight under the tabs and the app's action, one column, the pick inside
  the capsule (Jay 12-18, iPad: alone at the foot they left a long empty
  run); a phone on its side keeps them at the foot.
- **Columns of even height** (Jay 2026-11-01). A tab's sections go in a
  `.q-flow` and the kit's `flowColumns(root)` deals them (after drawing, and
  on `onScreen()`): each, at a column's width, to the shortest column so far,
  so the tops read in the phone's order and no column is left one shelf long
  beside a long one. A small one (a link row) stays under the one before it.
  It goes by its own width (two from 600, three from 960, `.q-flow-2` two
  at most) and deals itself again when that crosses one, so a game's 概況 has level tops and even ends (CSS columns
  left one side a card lower: Jay 2026-11-01). Sections drawn after the deal
  (a list read later) want `.q-flow-refit`: dealt again when that would move
  one, never while typing (Class's 今天 left one class on the left beside a
  long right column: Jay's iPad 2026-11-11). A fixed two-column split of a
  page's sections is the same mistake: deal them. Drawn again (a live
  game's every few seconds): `flowPut(f, parts)`, so a part that is the same
  stays where it is and a new one takes its place; dealt again only when a
  part would move (Jay 12-18: a game's sheet jumped every few seconds).
- **A phone on its side shows more**: heads, day strips and rows a size
  tighter so the first cards are on the first screen; nothing a hero.
- **A sheet** stays a phone's width (600 at most, one column), except one
  that holds a whole page (a game, a team, a player, a race, a law):
  `.q-sheet-wide` takes the screen's width on a phone on its side and up to
  1080 on a tablet or a computer, and is a size container (`q-sheet`), so its
  insides lay out by the sheet's width: `.q-sheet-cols` (cards in two columns
  from 600, three from 1000; `.q-sheet-cols-2` two at most), `.q-sheet-pair`
  (two things side by side: each side's line-up, two conferences' tables).
- Charts, maps and canvases redraw at the new size on `onScreen()`.


## 11. Orbit's own look: every app

Jay 2026-11-03 (RULEBOOK §3): a whole UX redesign of all nine apps, every
tab, sheet, detail page, settings and empty screen, every feature kept,
shown to Jay beside today's; he said go for all nine ("Ship all nine",
09:12Z) and they shipped together. The apps share one design system (this
kit: type, spacing, components, tabs, the dark theme, motion); each app's
home is laid out for its own job, in its own colour: Sports' live game
cards, Weather's forecast, Transit's one board, Money's budget and entries,
Words' practice, Law's search, Class's next class, Beats' player,
Securities' 總資產 and markets. Every app's page is `<html
data-look="native">`, its own look CSS linked after its stylesheet (no
switch); the kit's layer (the end of `orbit.css`) applies there. A later
pass may fold the layer into the kit's own rules and drop the mark.

- **Today's dark page is the base.** The page is the app's own background,
  never a sky, a photo or a colour filling the screen.
- **Colour is information, inset on a dark card.** Cards are graphite
  (`--nv-card`, `--nv-edge`: white with a soft lift in light). Colour goes
  only on what identifies something inside a card (a team, a bus line, a
  spending category, a class, a market), as an inset row, band or badge
  (`.q-band` with `--band`). Never a whole card filled with the app's
  colour, never two colours blended on one surface (Jay: the Sports hero's
  two rows, each club on its own colour, beat the orange-filled card). The
  app's colour is for what's live or now and the main action.
- **A card is shaped like its content.** Two teams, two rows; a line, its
  badge and its stops; a day, one line with now lit.
- **Big numbers are light.** A temperature, a score, the focus: the display
  face, light, tabular (`--nv-display`). Names and labels carry the weight.
- **Filters are text tabs.** A single-choice filter row is text with the
  chosen one underlined (`.q-chips.q-texttabs`); a multiple choice stays chips.
- **The day strip is quiet.** The chosen day on a soft plate, today's date
  in the app's colour (`dayBar`).
- **Tags are text.** Grey for a fact, its colour for an exception; only
  `.q-tag.solid` is filled.
- **Icons are tinted glyphs**: the glyph in its colour on a faint wash of it,
  never a filled square, and never a grid of them as a home's menu.
- **Nothing drawn after another app.** No layout or signature look taken
  from Apple's Weather, Sports or Stocks, or anyone's.
- **A logo is on its tile.** Every logo sits on the logo tile
  (`--q-logo-bg`), never see-through on a colour (the Rockets' red mark
  vanished on their red row; Jay, 11-03).
- **Live is said, not shouted.** 進站中, 即將進站, 正在進行: the words at the
  size of those around them, in the live colour; a live bus is a dot of its
  line's colour a size up from a stop's. Never a red pill: red is for
  trouble (停駛, late, over budget). (Jay, 11-03: Transit's red pills and
  bus "disproportional… terrible hard to read".)
- **Nothing empty on a quiet day.** A reading with nothing to show today
  says the next thing worth knowing in one line, never an empty bar or
  chart (Weather's rain on a dry day: when rain comes next, or how long it
  stays dry; Jay, 11-03).
- **A home is a home.** It opens on what's worth seeing and the one main
  action, never straight into the task (Words: a start button, not the
  first question; Jay, 11-03).
- **Accent is for meaning.** The tab you're on, what's live, a chart's
  line. Buttons (追蹤, 收看), numbers, links and section heads are grey or
  the label colour. Never an accent-coloured text link: a way on to more is
  the quiet bar at a card's foot (`.q-more`, a ›), a list's more the same bar
  (再看 N 則 / 收起). (Jay, 11-03: "Why this orange text design still exist".)
- **A name stays on one line** at its row's size: the short form where it
  fits (G. Antetokounmpo), never wrapped, never shrunk, never cut (`fitNames`).
- **No part rows.** A grid of like things (a team's stats, leagues to pick)
  is filled to whole rows (`fullRows`, `.q-rows-full`), never a lone tile at
  the end (Jay, 11-03: "I hate uneven grid").
- **Adding is the plus alone.** An add row is a `+` and its words in the
  row's own colours (`.q-add`), never a filled pill; icon and close buttons
  sit flat inside sheets and cards (glass only over a map).
- **Flat, bold, no slab.** Every button is a solid fill that gives a little
  when pressed: no edge or shadow under it, no shine, no gradient (Jay
  12-17: "I don't like this kind of fat button"); no stripe along a card's
  edge, no line-and-dot track ("abandon the line or dot or orbit design").
- **A team's head is its gradient** (Sports' team, player and driver heads):
  its club's colour in the corner fading into the card, as before the flat
  look; never a solid fill of it (Jay 12-20: "ugly as fuck, bring back the
  original 漸層"). The one gradient in the family.
- **A card on a sheet** is a shade lifted from the sheet in dark, with a
  stronger edge, so it never blends into it.
- **Switches move like a switch** (`.q-switch`): the knob glides on a
  spring, stretches while pressed, can be dragged across, and is felt
  (`haptic`). Never an app's own switch.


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
