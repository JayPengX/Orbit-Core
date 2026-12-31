// Orbit Sports for the AI apps (mcp/sports.js): the games come from Orbit Sports' own code (its
// ask.mjs, tested there); here, what's the person's: the day's picks, their services, their follows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sportsDay, recordOf, yours } from '../mcp/sports-read.js';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';

const day = '2026-12-20';
const game = (league, id, away, home, extra = {}) => ({ league, id, start: `${day}T20:00+08:00`, away: { id: away, name: `隊${away}`, en: `Team ${away}` }, home: { id: home, name: `隊${home}`, en: `Team ${home}` }, status: '未開始', channels: [{ svc: 'dazn', service: 'DAZN' }, { svc: 'elta', service: '愛爾達 ELTA.tv', url: 'https://example.com' }], ...extra });
const boards = { nba: [game('nba', '1', '10', '11'), game('nba', '2', '12', '13')], epl: [game('epl', '7', '30', '31', { start: `${day}T19:00+08:00` })] };
// Orbit Sports' answers, as its ask.mjs gives them.
const asked = [];
const answers = {
  games: ({ leagues }) => ({ from: day, to: day, leagues: leagues.filter(k => boards[k]).map(k => ({ key: k, name: k, games: structuredClone(boards[k]) })), couldNotRead: leagues.filter(k => !boards[k]).map(k => ({ key: k, name: k })) }),
  follow: ({ team, game: g }) => (g ? { kind: 'game', name: 'A vs B', put: { league: 'epl', id: g } } : { kind: 'team', name: team, put: { league: 'epl', id: '360', name: 'Example United' } }),
  find: ({ q }) => ({ teams: q === '示範聯' ? [{ league: 'epl', leagueName: '英超', id: '360', name: '示範聯' }] : [] }),
  guide: () => ({ services: [{ service: 'dazn', name: 'DAZN', programs: [] }, { service: 'elta', name: '愛爾達', programs: [] }] })
};

async function rig(match) {
  let text = match === undefined ? null : await pack(formatOf('{}'), match);
  const { tools, finders } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async () => ({ doc: { exists: text != null, updateTime: 'u' }, text: text ?? '', value: text == null ? null : await unpack(text) }),
    writeApp: async (ctx, app, doc, t) => ((text = t), 'u2')
  });
  const ctx = { env: {}, docId: 'account-of-someone', deps: { now: () => Date.parse(`${day}T04:00:00Z`), sha256Hex: async s => Buffer.from(s).toString('hex').split('').reverse().join('').padEnd(64, '0'), ask: async (env, slug, app, q, args, who) => (asked.push({ slug, app, q, args, who }), answers[q] ? answers[q](args) : { q, args }) } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, ctx, finders, saved: async () => unpack(text) };
}

test('a day’s picks: followed teams and the app’s choices first, each said once, with why', async () => {
  const data = { leagues: ['nba', 'epl'], follows: [{ league: 'epl', id: '31', name: 'Team 31' }], games: [], services: ['elta'], picks: { [day]: { nba: ['@1798600000000', '*2', '1'] } } };
  const out = await sportsDay({ day, data, ask: async leagues => answers.games({ leagues }) });
  assert.deepEqual(out.picks.map(g => [g.id, g.why]), [['7', '你追蹤的 隊31'], ['2', '今日推薦']]);
  assert.deepEqual(out.leagues.map(l => [l.key, l.games.map(g => g.id)]), [['nba', ['1']]]);
  assert.equal(out.picksNote, undefined);
  // Their own service first and marked; the service's key isn't the reader's business.
  assert.deepEqual(out.picks[0].channels.map(c => [c.service, c.yours]), [['愛爾達 ELTA.tv', true], ['DAZN', undefined]]);
});

test('a day with nothing saved says so; a league not read is named, never empty', async () => {
  const out = await sportsDay({ day, data: { leagues: ['nba', 'mlb'] }, ask: async leagues => answers.games({ leagues }) });
  assert.ok(out.picksNote);
  assert.deepEqual(out.couldNotRead.map(x => x.key), ['mlb']);
  assert.equal(recordOf({}, day, 'epl'), null);
  assert.deepEqual([...recordOf({ [day]: { nba: ['@1', '*7', '8'] } }, day, 'nba').chosen], ['7']);
  assert.equal(yours({ sessions: [{ channels: [{ svc: 'f1tv' }] }] }, []).sessions[0].channels[0].svc, undefined);
});

test('leagues, days and services by the names people use; only the question leaves, never the account', async () => {
  const r = await rig({ leagues: ['nba'], services: ['dazn'] });
  asked.length = 0;
  const week = await r.call('sports_games', { league: '英超', from: '明天', days: 3, team: '隊30' });
  assert.deepEqual(asked[0].args, { leagues: ['epl'], from: '2026-12-21', days: 3 });
  assert.equal(week.games.length, 1);
  assert.deepEqual((await r.call('sports_guide', { service: '愛爾達' })).services.map(s => [s.service, s.yours]), [['dazn', true], ['elta', undefined]]);
  assert.equal(asked.at(-1).args.service, 'elta');
  assert.deepEqual((await r.call('sports_game', { league: 'F1', race: 'next' })).q, 'race');
  assert.deepEqual((await r.call('sports_game', { team: '曼聯', date: 'today' })).args.date, day);
  assert.equal((await r.call('sports_standings', { league: 'nba', view: 'odds' })).q, 'odds');
  assert.equal((await r.call('sports_standings', { league: 'nba', stat: '得分' })).q, 'leaders');
  for (const [name, args] of [['sports_games', { league: 'nope' }], ['sports_game', {}], ['sports_game', { id: '3' }], ['sports_team', {}], ['sports_player', {}], ['sports_day', { date: '12/20' }], ['sports_guide', { service: 'zzz' }]]) assert.ok((await r.call(name, args)).error, name);
  assert.ok(asked.every(a => a.slug === 'sports' && a.app === 'match' && !JSON.stringify(a).includes('account-of-someone')));
});

test('follow and unfollow: kept as the app keeps them, by name in either language', async () => {
  const r = await rig({ leagues: ['nba'], follows: [], games: [] });
  const got = await r.call('sports_follow', { team: '示範聯' });
  assert.equal(got.leagueAdded, '英超');
  const v = await r.saved();
  assert.deepEqual([v.leagues, v.follows], [['nba', 'epl'], [{ league: 'epl', id: '360', name: 'Example United' }]]);
  assert.ok(v.t > 0);
  assert.match((await r.call('sports_follow', { team: '示範聯' })).error, /Already/);
  assert.ok((await r.call('sports_follow', { team: 'a', game: '9' })).error);
  await r.call('sports_follow', { game: '9', league: 'epl' });
  assert.equal((await r.saved()).games.length, 1);
  await r.call('sports_unfollow', { game: '9' });
  await r.call('sports_unfollow', { name: '示範聯' });
  assert.deepEqual([(await r.saved()).games, (await r.saved()).follows], [[], []]);
  assert.ok((await r.call('sports_unfollow', { name: 'Nobody' })).error);
});

test('leagues, their order, services and quiet hours: only what is given changes', async () => {
  const r = await rig({ leagues: ['nba', 'mlb'], services: ['elta'], loud: true });
  await r.call('sports_leagues', { add: ['中職'], order: ['mlb'], quiet: { from: 23, to: 7 } });
  let v = await r.saved();
  assert.deepEqual([v.leagues, v.services, v.quiet, v.loud], [['mlb', 'nba', 'cpbl'], ['elta'], { from: 23, to: 7 }, true]);
  await r.call('sports_leagues', { remove: ['nba'], services: ['Netflix', '愛爾達'], loud: false });
  v = await r.saved();
  assert.deepEqual([v.leagues, v.services, v.loud], [['mlb', 'cpbl'], ['elta', 'netflix'], undefined]);
  for (const bad of [{}, { quiet: { from: 30, to: 1 } }, { services: ['cable'] }, { add: ['nope'] }]) assert.ok((await r.call('sports_leagues', bad)).error);
});
