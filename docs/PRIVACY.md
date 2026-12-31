# Privacy: what Orbit can and can't read

The one home of how a person's data is kept from everyone but them (Jay
2026-11-15; RULEBOOK 11-15). What usage is counted: `kit/usage.mjs` and the
privacy policy. The code: `kit/vault.mjs` (its header), `kit/orbit.mjs`
(`makeSession`: `openReply`, `vaultPass`, `keyFor`, `keyWait`), `eco.js` (`ecoVault`, `ecoVaultEscrow`,
`overSealed`).

## Every account sealed (11-15, Jay: "it should apply now to everyone including existing data")

The Worker gives every account a data key (`vaultOfAccount`) and seals each
app's data in place but Securities' (`sealAccount`; the cron's `vault-sweep`
every 10 minutes, `sealSweep`, 25 accounts a run, marked `vault.sealed`). The
key is kept only as the recovery copy below, sealed by `ECO_TOKEN_SECRET`; a
signed-in device of the account takes it with `vault-key` (`fetchKey` in the
session) and opens its data with nothing to type. So: the database, its
backups and the admin page see only locked data; the Worker's code, holding
its secret, can open it, and gives it only to the account's own devices.
Older copies kept before 11-15 were plain: D1 `history` aged out after 30
days; the nightly R2 copies from before 11-16 are dropped by the next night's
backup, monthly ones too (`backupsToDrop`, Jay 12-11).

## Locked on the phone


Since 2026-11-15 (Jay: "prevent from our cloud be able to read the detail";
"no way to lose data unless the pass is actually lost"; RULEBOOK 11-15) each
app's data is locked on the phone before it reaches the Pass, and the cloud
holds no key that opens it.

- **One data key an account** (AES-256-GCM), made on a phone. The Pass keeps
  it only locked: `wallet.vault` = `{ v: 1, id, rounds, salt, iv, pass }`, the
  key wrapped by a key made from the Orbit Pass (PBKDF2-SHA256, 600,000 rounds,
  a salt of its own: not the Pass's id, `passKey`, which is peppered and
  100,000 rounds). A wrong pass fails to unwrap (AES-GCM), so a pass is
  checked by trying it. About 0.1 s a try on a phone.
- **Held on each signed-in device** in IndexedDB `orbit-vault` by the vault's
  id (an account's id moves with a new pass; its vault doesn't). Signing out
  here forgets every key (`wipeDevice` → `forgetKeys`); signed out by the
  Pass (a new pass made elsewhere, the recovery email, 登出所有裝置) the keys
  stay (`keepKeys`), so signing in again with the new pass locks the same key
  by it (`relock`) and the data is back.
- **The session does it all** (`orbit.mjs` `makeSession`): every reply's
  `payload` opened as it comes (`openReply`, the session's `call`), every
  `q.write` sealed as it goes. Locked under a vault the account no longer has
  (a lost pass's): read as nothing. Locked and no key here: `q.locked`, the
  `locked` event, the payload passed on as it is (the app can't decode it, so
  `passSync` writes nothing) and `q.write` refuses (`ECO_PAYLOAD_LOCKED`).
- **The pass, when it's typed** (`vaultPass`): signing in with it opens the
  vault or, with none yet, makes it (`op: 'vault'`); a new account's makes it;
  `rotate` locks the same key again with the new pass (`relock`), and is
  refused on a device without the key (`ECO_VAULT_LOCKED`: it would leave the
  key under the old pass). Nothing is ever asked to read one's own data (Jay 11-15: a
  Pass page for it "should never exist"): a device without the key takes it
  from the Worker (`vault-key`), quietly again every minute and when the app
  comes back while it can't (`keyWait`); a vault a phone made before the
  Worker kept its copy gets that copy from the first device holding the key
  (`op: 'vault-escrow'`, taken only if the key opens the account's sealed
  data). Unlocked, every app of the device opens again
  with its data (`BroadcastChannel('orbit-vault')`, a reload).
- **The Worker** (`eco.js`): `op: 'vault'` stores it only with the account's
  own pass (`passAccount(passcode) === docId`: a stolen session can't lock the
  owner out, a mistyped pass is never what locks it) and replaces it only with
  itself locked again or, `fresh`, with a new one (a lost pass: what the old
  locked is gone). A write of an open copy over a locked one is refused
  (`overSealed`, `ECO_PAYLOAD_LOCKED`).
- **Recovery email, seamless** (Jay 11-15: "user feel no data locked or
  missing but … the data is still not readable server side"): the phone also
  gives the Worker the data key once (`op: 'vault'`, `key`), which it keeps
  only sealed by a key made from `ECO_TOKEN_SECRET` (HKDF; a Worker secret,
  never in the database): `vault.escrow`, shown to devices only as `true`
  (`publicVault`). A recovery email's code marks the account (`sec.recovered`,
  15 minutes); that session alone may take the key, once (`op: 'vault-key'`,
  `ecoVaultKey`), and its device locks it again by the new pass it makes next
  (`freshGate` → `rotate` → `relock`). So: the database, its backups, the
  admin page and anyone reading them can't open anyone's data; the Worker's
  code, holding its secret, could, and does only for a verified recovery.
  That is the one place it isn't strictly end to end, chosen on purpose.
- **The admin panel's 幫他登入** (a device code for someone who lost their pass) signs them in with
  their data on the owner's trust (Jay 12-01: "if I trust them it's my thing"): the one way, besides
  the recovery email, the Worker hands an account's key to a device not proven by it.
- **Signed out by the Pass** (a new pass elsewhere, 登出所有裝置) a device
  keeps its key (`wipeDevice` `keepKeys`); signed out by the person, it
  forgets it. With no pass, no recovery email and no device: the sheet says
  the data stays locked and offers to start over (`fresh`).
- **The wallet's own parts locked too** (Jay 11-15: "encrypted as much as
  possible, only keep minimum"): every setting's value (places, interests,
  follows, links, Orbits, looks) and an app's figures go up as `{ t, e }`
  (kit `vault.mjs` `sealParts`; the session opens them for the apps,
  `openParts`); the Worker merges by `t` and never reads a value, and the
  sweep locks any left open (`eco.js` `sealWalletParts`).
- **The owner's own copy** (privacy@'s data request, a verified ask: the
  recovery email's link or the pass typed) comes unlocked: `privacy-mail.js`
  `exportOf` opens each locked part with the account's vault (`eco.js`
  `openText`), and says so in the file. The admin page's download stays locked.
- **Open on purpose, the minimum the Worker works with:** Securities' data
  (`PLAIN_APPS`: `stock-fill.js` and `stock-auto.js` trade it, the app closed) and its figures money's
  books count (`SNAP_OPEN`: cash, cost, result and taxes by market), the
  play money's entries (pay, overdraft, levels), the apps' first and last
  use and live sessions (sign-in), the recovery email (the mail sent to it),
  the Pass's name (Jay 12-09: his panel finds accounts by it; a name its owner
  chose, `sec.name`), notices to send (`/push`, their switches; on a bus ride being navigated, the stop to get off at and the bus's plate, till the bell to press is sent or its time lapses), and a Class timetable shared
  (`share-create` takes the copy the phone sends). The admin page shows
  locked data as 🔒 (its 匯出 › 在這裡看 decodes the rest).
- **Notices only while signed in** (`push.js`, 11-17): a device is on an
  account's notice lists only while that account is signed in on it. Signing
  out there takes it off (`/push/forget`, before the wipe); 登出其他所有裝置
  and a new pass keep only the device that asked (`keepDevices`, the kit's
  `keep`), the admin's 登出, 清除資料 and 復原 none; signing in as someone else
  takes the device off every other account's lists (`unclaim`). Signed out
  offline, it stays until one of those or until its subscription ends.
- **A link never changes who is signed in** (kit `takeHandoff`, `sitePage`, 11-17): a sign-in handed over in
  an address (`#qh=`) is used only by a device with no sign-in of its own, and an Orbit link (`/app/?open=`)
  opens only Orbit's own pages, never another site's page or a script.
- **Bug reports** (除錯紀錄, sent on the person's tap: the Pass sheet's 傳給 Orbit, or 聯絡 Orbit's
  附上除錯資料; kept beside the mailbox thread in R2 `private/mail/`, 90 days, `pruneReports`): kept
  without any address's query values, sign-in token, email address or coordinates, whatever a phone
  sent (`rec-report.js` `scrubText`, 12-01), so the store never gets a place or a search. (Reports
  sent before 12-09 sit in `private/bugs/` until their 90 days are out.)
- **聯絡 Orbit** (12-07, `inbox.js`): what a person writes, their pictures and,
  if left on, their diagnostics (scrubbed and kept 90 days, as above) are kept plain in D1
  `orbit-mail` and R2 `private/mail/`, for Jay to read and answer at `mail.`;
  the person sees only their own threads; deleting the account deletes them,
  a new pass moves them, and the data copy (`exportOf`) holds them.
  Only when Jay taps AI 擬稿 on a thread (12-09, `mail-ai.js`) are its last 8 messages' words
  (no pictures, files or diagnostics) sent to the AI model to draft his answer; nothing is kept.
  12-29: a thread Jay deletes leaves the person's list at once and waits in his 垃圾桶 30 days, then goes with
  its files (`emptyTrash`); an account deleted takes its threads with it at once, those in the 垃圾桶 too.
- **Jay's own sign-in** (12-29, `owner-keys.js`): the panel and the mailbox open with the admin key or a passkey
  made there. A passkey belongs to its one site (RP ID `admin.` or `mail.`), can be added only with the key itself,
  stops with a new key, and each challenge is used once; the sign-in lives in the tab alone.
- **App errors** (12-07, `app-errors.js`): an error's words, place, page (no
  query), kit and browser, never an account or an address; grouped, 21 days.
- **Not yet:** a passkey unlocking it (WebAuthn PRF), and a merge of two
  passes (`merge`) keeps only the target's locked data.

## A side tool on the Pass (12-08)

大學選系 (`jaypengx.com/apply/`, the Apply-116 repo) is not an Orbit app;
the Pass only keeps its data (Jay: "orbit just there to support and save
data"). Its page signs in through `site/connect/` in a frame (`orbitSession`
with `side`), so its payload (`eco.js` ECO_APPS `apply`) is locked on the
phone like any app's. Signing out there removes only Orbit's own keys
(`wipeDevice` with `side`): the tool's own record on that device stays.
The Pass is the tool's only way to keep data past one browser: its transfer
link, code and backup file are gone (Jay: "make orbit the only way to save
progress that last more than a local"). A passkey made in any Orbit app signs
in there too (`passkey.js` PASSKEY_PAGES: the same RP ID, `jaypengx.com`).
Its Orbit AI (12-08, `apply-ai.js`) goes through the same frame and the Pass's
own AI door, so the allowance decides as in any app: a 非選擇題 sends
the question, 大考中心's guide, the person's answer (typed, or pictures of the box they wrote it in by hand:
the rest of their handwriting never leaves the device) and the printed question's and guide's pictures;
升學顧問 sends the tool's own report (scores, 志願, 落點, 學習歷程; no name or
school) and the chat's last turns. Only on a tap; Orbit keeps none of it, only the count.

## The door for a person's AI apps (12-18)

Jay: "你其實可以直接開門給自己" (Claude, which runs Orbit, let in to their own data for their
everyday needs), then "開放給大家，放在Orbit Pass的選項" and "開放接給所有外部來源". `mcp.js`: a
person adds Orbit to Claude or any app that takes an MCP connector (`https://api.<DOMAIN>/mcp`,
the Pass's 接到 AI 助理 row), signs in on the Pass's own page (`site/app/mcp/`, the kit's sign-in) and
taps 允許, proved as for a new pass (`proven`: Face ID or the pass). The page shows the app's name
as the app gave it (only Claude's own callbacks are named by Orbit) and where it sends the person
back; a code goes only to an https address, the computer's own loopback or an app's own scheme,
PKCE always. The app then reads that one account's app data opened with the account's vault, as
the owner's own data request does (`openText`), and changes it sealed again (`sealText`, the
app's own packed form) over the version it read, each version replaced kept (`orbit_history`,
`orbit_restore`). Each app also has tools of its own (`mcp-apps.js`, such as 記一筆 or 新增待辦), which change
the same data the same way; Securities' are its play money (模擬資金), an order placed through
the app's own rules and filled by the Worker as one placed on the phone is. This is the second place, after the recovery email
and the owner's own copy, where the Worker opens an account's data, and only on that account's
owner's own yes. What the app reads is then the app's to keep, under its own policy: Orbit can't
take it back, so the page and the row say to connect only an app the person trusts. Tokens carry
the account's generation: 登出所有裝置 or a new pass cut every connected app off (access an hour,
refresh 60 days). Nothing of the data is kept by the door. `MCP=off` (a Worker var) closes it.

What an app shows of the world (a game's channels, a trip, a law) the door asks of that app's own
code: its `ask.mjs`, run as a private Worker, `orbit-ask-<slug>` (`deploy/ask-worker.mjs`), with no
address, reached only by the door. It is sent the question alone (a team's name, two points, a
day; for 我的行程, the pinned places of the day with their hours) and a short token no account can be read from, never the account, its id or its data; it
keeps public answers only, and one person's question never mixes with another's
(`tests/ask-worker.test.mjs`). The door joins the answer to the person's own data itself.
News' 你可能錯過 and 追蹤 are picked from what's read, so their question carries the topics and outlets
followed, how often each side's outlets were opened and the stories already read, with nothing that says
whose they are (`tests/mcp-law-news.test.mjs`).
大學選系 judges chances, so its question carries the 級分 to judge by (with the 五標 they count against)
and the 校系 asked about, with nothing that says whose they are (`tests/mcp-apply.test.mjs`).
Class, Money and Words are answered in the door itself, by the apps' own rules in the kit: a timetable,
the books and a person's words never go to an app's Worker. 學校公告 reads the school's public site by its address
alone; Beats' Worker gets a style, a mood and a tempo; 停班停課 a county. `orbit_today` reads each part through
the same tools, so it can tell nothing they can't. The page a browser gets at `mcp.<DOMAIN>` holds no data and reads no account.

開發版's door (Jay: "如果開發版需要一個worker就給他") is its own Worker, `orbit-mcp-dev`
(`dev-mcp-worker.js`, deployed with the shared 開發版 by `mcp-dev.yml`). It answers
`mcp-dev.<DOMAIN>` alone; `mcp.<DOMAIN>`, the one address people add, is the live server's (Jay: "無縫接入正式版"). It reads and changes the same accounts' data in the same D1 with the same
signing secret, so it is held to the same rules and is as open: any account using 開發版 may
connect its own data (Jay: "任何人使用開發版都要能使用").
