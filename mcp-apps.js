// The AI apps' door, app by app (Jay 12-18: "大幅增加支援範圍，支援所有10個app的眾多功能"):
// tools named for what a person does in each Orbit app (記一筆, 新增待辦, 釘選地點, 追蹤…),
// beside mcp.js's general ones (orbit_read / orbit_change on a whole app's data).
//
// Each change is made the way that app itself makes it, so the app keeps it when it
// merges the Pass's copy with a phone's own (read in each app's own code, 12-18):
//   money    each record by id, newest `u` wins; a removal a tombstone { id, u, del: 1 }
//   orbit    (Orbit Class) the whole timetable, the copy a device last saw or newer
//   transit  the newer copy by `t`        sports  the newer copy by `t`
//   weather  each pin by its own `t`, a removal kept in `gone`, the copy's `t`
//   news     each follow's later word (minutes, negative: let go)
//   vocab    each bookmark's later choice (seconds)
//   beats    each song and list by `u`, a removal a mark { g }
//   law      the newer copy's set of what's followed (`t`)
//   apply    (大學選系) the newer copy by `at`
//   stock    (Orbit Securities) read only: its account is replayed, never written here
// Every write goes over the version just read (doc-store's precondition) and the one it
// replaces is kept, so orbit_history / orbit_restore undo it.
import { toolkit, fail, schema, RO } from './mcp/common.js';
import { moneyTools } from './mcp/money.js';
import { classTools } from './mcp/class.js';
import { transitTools } from './mcp/transit.js';
import { weatherTools } from './mcp/weather.js';
import { newsTools } from './mcp/news.js';
import { wordsTools } from './mcp/words.js';
import { sportsTools } from './mcp/sports.js';
import { beatsTools } from './mcp/beats.js';
import { lawTools } from './mcp/law.js';
import { securitiesTools } from './mcp/securities.js';
import { applyTools } from './mcp/apply.js';

export function makeAppTools(h) {
  const k = toolkit(h);

  const tools = [...moneyTools(k), ...classTools(k), ...transitTools(k), ...weatherTools(k), ...newsTools(k), ...wordsTools(k), ...sportsTools(k), ...beatsTools(k), ...lawTools(k), ...securitiesTools(k), ...applyTools(k)];
  return { tools, finders: k.finders };
}
