// An account's 紀錄 in the admin panel (Jay 2026-12-10: "record should really be record"; it listed
// only Securities' play money): what happened to the account, newest first, from the account lookup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { accountLog } from '../site/admin/acct-log.mjs';

test("an account's record: the Pass, its email and passkeys, its sign-ins, each app's first day, its 聯絡 Orbit; no play money", () => {
  const d = day => Date.parse(`2026-12-${String(day).padStart(2, '0')}T12:00:00+08:00`);
  const a = {
    created: d(1),
    name: 'Jay',
    mail: { shown: 'pe•••@icloud.com', t: d(2) },
    passkeys: [{ id: 'k1', via: 'iCloud 鑰匙圈', sync: true, t: d(2), used: d(9) }],
    apps: [{ app: 'match', first: d(3), last: d(10) }, { app: 'stock', first: d(4), last: d(5) }],
    cases: [{ id: 'c1', at: d(8), subject: '比分沒更新', kind: 'bug', state: 'answered' }],
    recent: [{ id: 'e1', t: d(7), app: 'eco', kind: 'pay', amount: 10_000 }]
  };
  const log = accountLog(a, { appName: x => ({ match: 'Sports', stock: 'Securities' })[x] });
  assert.deepEqual(log.map(x => x.title), ['用通行密鑰登入', '聯絡 Orbit：比分沒更新', '開始用 Securities', '開始用 Sports', '連結信箱', '加入通行密鑰', '建立 Orbit Pass']);
  assert.equal(log.find(x => x.kind === 'case').sub, '已回覆');
  assert.equal(log.at(-1).sub, '取名「Jay」');
  assert.ok(!log.some(x => /週薪|NT\$/.test(x.title)), 'the play money stays in 證券的錢');
  assert.deepEqual(accountLog({}), []);
});
