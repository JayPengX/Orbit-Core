// An account's 紀錄 in the admin panel (Jay 12-10: "record should really be record"; the play
// money of Securities is one app's and no longer the account's story): what the server knows
// happened, newest first, from the account lookup (eco-admin.js `wallet`). Everything a person
// keeps is locked on their phone, so this is only the outline: the Pass made, its email and
// passkeys, each app's first day, each passkey's last sign-in, their 聯絡 Orbit conversations.
//   accountLog(a, { appName, keyName }) → [{ t, group: 'pass'|'app'|'case', kind, title, sub, app }]
export const LOG_GROUPS = { all: '全部', pass: '帳號', app: 'App', case: '聯絡' };
const CASE_STATE = { open: '等回覆', answered: '已回覆', done: '已結束', closed: '已結束' };

export function accountLog(a, { appName = x => x, keyName = k => k.via || '通行密鑰' } = {}) {
  const out = [];
  const add = (t, group, kind, title, sub = '', app = '') => Number.isFinite(t) && t > 0 && out.push({ t, group, kind, title, sub, app });
  add(a.created, 'pass', 'made', '建立 Orbit Pass', a.name ? `取名「${a.name}」` : '');
  if (a.mail) add(a.mail.t, 'pass', 'mail', '連結信箱', a.mail.shown || '');
  for (const k of a.passkeys || []) {
    add(k.t, 'pass', 'key', '加入通行密鑰', `${keyName(k)}${k.sync ? '' : ' · 只在這台裝置'}`);
    if (k.used && k.used !== k.t) add(k.used, 'pass', 'signin', '用通行密鑰登入', keyName(k));
  }
  for (const x of a.apps || []) add(x.first, 'app', 'app', `開始用 ${appName(x.app)}`, '', x.app);
  for (const c of a.cases || []) add(c.at, 'case', 'case', `聯絡 Orbit：${c.subject || '（沒有主旨）'}`, CASE_STATE[c.state] || '');
  // (On the same moment, the Pass made is the oldest: it came first.)
  return out.sort((x, y) => y.t - x.t || (x.kind === 'made') - (y.kind === 'made'));
}
