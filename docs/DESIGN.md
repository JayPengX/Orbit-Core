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
  the biggest type on the screen, with the most space around it. Weather: now.
  Transit: the next trip or the chosen way. Sports: the live or next game.
  Money: 還能花. Class: the class now. News: the lead story. Words: today's
  practice. Beats: the player. Law: search. Securities: 總資產.
- **The focus is a card** (`.q-focus`, `.q-hero-card`): a quiet label, the
  number at `--q-t-focal`, one line under it, at most three small figures.
- **Colour fills one thing per screen at most: the focus** (or the main
  action). Everything else is a tint or neutral. Two filled surfaces are two
  things shouting; demote one.
- Everything else steps down: section heads, then rows, then captions.

## 2. Type: one face, one scale

Orbit 2 (Jay 2026-12-21, "calm premium"): one face (`--q-font`) for words and
numbers; `--q-font-rounded` is the same face.

| Role | Size / weight | Use |
| --- | --- | --- |
| Focal | `--q-t-focal` (44/50, 600) | the one number a screen is about |
| Title | 32/38, 700 | a tab's name (`.q-nav-title`, `.q-page-head h1`) |
| Section | 20/26, 700 | a part of the page (`.q-section-head h2`) |
| Sheet title | 19/24, 700 | a sheet's head |
| Headline | 17, 600 | a card's or row's name |
| Body | 16–17, 400 / 500 | row titles, values |
| Secondary | 14–15, 400, `--q-label-2` | the line under something |
| Caption | 12–13, `--q-label-2` | labels over figures, small print; a list's label (13, 600) |

- **Big numbers are semibold and tabular**, never light or thin (a weight-300
  number beside 800 titles was half of why screens looked unfinished).
- Secondary text is `--q-label-2`, strong enough to read (4.5:1); never grey
  on grey.
- Numbers are tabular and right-aligned in one column.
- No letter-spaced caps over-lines; a label is a plain word in grey.

## 3. Colour: one tuned palette

- **The palette is tuned** (`--q-red` … `--q-brown`): every hue at one
  lightness in OKLCH, chroma capped, so any two sit together (raw iOS colours
  differed wildly in brightness and clashed). Each app's colour is tuned the
  same way (`kit/brand.mjs` `UI_ACCENT`, written by `tools/accent-css.mjs`);
  the brand colour stays the icon's.
- **Each colour has four uses:** a *fill* (solid, white words), a *tint*
  (about 12–16 % over the card, `--o2-tint`), an *ink* (its words on the
  tint, `--o2-ink`) and nothing else. A subject, a category, a topic, a line
  is a tint with a mark in its fill; it is a fill only where it is the focus.
- **Real-world colours stay exact on their own mark** (an MRT or bus line's
  badge, a club's crest and gradient head), never as a whole surface.
- **Meaning colours** only where the value carries the meaning: red/green
  for up/down (`--q-up` / `--q-down`), `--q-good` for money in, red for over
  budget or trouble, `--q-live` for live.
- **AI is quiet**: the app's own grey bordered button with Orbit AI's mark
  (`aiTap`, `.q-ai-tap`); never a gradient or a purple bubble.

## 4. Surfaces, space and rhythm

- **Four surface levels, opaque, soft depth.** Dark: page `#0c0d10` (never
  pure black), card `#16181c`, raised `#1f2126`, sheet `#121418`; a card has
  a faint light top edge and a hairline (`--o2-depth`). Light: page
  `#f3f4f6`, white cards with a hairline and a two-layer soft shadow. On a
  sheet a card is the raised step. No glass, nothing see-through.
- Tokens `--q-s-1` … `--q-s-7` = 4, 8, 12, 16, 24, 32, 48.
- **20: the page margin** (`--q-margin`); 16 inside a card; 4–8 between
  things that belong together; 24–28 between sections. Never a gap bigger
  than the thing it separates.
- **Group by space before lines, and by lines before boxes.** Equal gaps for
  equal relationships.

## 5. Shapes: three radii

- 12 for a cell or a control inside a card (`--q-r-cell`), 20 for a card
  (`--q-r-card`), 28 for a sheet (`--q-r-sheet`). Buttons and chips are
  capsules.
- **Don't box single things.** No card inside a card, no box around a
  section head.

## 6. Controls

| It is… | Use |
| --- | --- |
| the screen's main action | a capsule in the app's colour (`.q-btn.primary`) |
| a second action | a capsule tint (`.q-btn.tint`) or plain |
| a filter or a choice you tap | chip (`.q-chip`); the chosen one is the label colour, solid |
| switching a whole tab's view (≤ 4) | segmented (`.q-seg`) |
| a single-choice filter row | text tabs (`.q-chips.q-texttabs`) |
| a status that's the exception (逾期, 直播中) | one tag (`.q-tag`) |
| a fact (平均每天 NT$645, 3 站) | plain text, grey |

- **The tab bar** is opaque and raised; the chosen tab a tint pill of the
  app's colour. **The day strip** is one quiet track; the chosen day a raised
  tile, today's date in the app's ink.
- **Icon tiles** are one size family: the glyph in its ink on its tint.
- At most one tag per row; a row of three tags is a sentence.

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

Orbit 2 (Jay 2026-12-21: the look was "oddly ugly, plain, simple, not
professional"; he chose calm premium, all apps at once, built on 開發版).
The old layers (原生 native and its `data-look` mark, Premium, Shell,
Adaptive, the bold flat look) said different things: colour only inset, then
solid colour blocks, then flat grey slabs on black. They are replaced by the
one system in §1–§6, the last layer of `kit/orbit.css` ("Orbit 2"), at the
strength of an app's own rules so an app's later rule still wins. Each app's
home is laid out for its own job in its own colour (§1's focus list).

- **The page is the app's own background**, never a sky, a photo or a
  colour filling the screen.
- **A card is shaped like its content.** Two teams, two rows; a line, its
  badge and its stops; a day, one line with now lit.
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
- **No slab.** A button gives a little when pressed: no edge or shadow
  under it, no shine, no gradient (Jay 12-17: "I don't like this kind of fat
  button"); no stripe along a card's edge, no line-and-dot track ("abandon
  the line or dot or orbit design").
- **A team's head is its gradient** (Sports' team, player and driver heads):
  its club's colour in the corner fading into the card, as before the flat
  look; never a solid fill of it (Jay 12-20: "ugly as fuck, bring back the
  original 漸層"). The one gradient in the family.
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
