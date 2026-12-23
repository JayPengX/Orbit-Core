// What /law-chat finds besides the articles: judgments, 釋字, 行政規則, legislators, votes, meetings, the reader's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { voteTopic, matchRulings, matchCons, judgmentGist, readMine, matchVotes, lawNamed, matchMeets, matchRules, caseLabel, ruleTitle, vendorHits, vendorText, localRows, citiesIn } from '../law-more.js';

test('judgments: 3 for each article found they cite, the 案由 sharing the question; 3 at least, newer first', () => {
  const rows = [['TPSV,114,台上,1,20250101,1', '2025-01-01', '請求返還押金', ['B0000001:456']], ['TPSV,114,台上,2,20260101,1', '2026-01-01', '請求返還押金', ['B0000001:456']], ['TPSM,115,台上,3,20260101,1', '2026-01-01', '加重詐欺', ['C0000001:339']], ['bad', '', '押金', []]];
  assert.deepEqual(matchRulings(rows, ['B0000001:456'], '房東不還押金').map(r => r.jid), ['TPSV,114,台上,2,20260101,1', 'TPSV,114,台上,1,20250101,1']);
  assert.deepEqual(matchRulings(rows, ['C0000001:339'], '詐欺被抓會判多久').map(r => r.jid), ['TPSM,115,台上,3,20260101,1']);
  assert.equal(caseLabel('TPSM,115,台上,3,20260101,1'), '最高法院刑事 115年度台上字第3號');
  // (Articles alone aren't enough: a 詐欺 case citing 刑法 第212條 isn't like a fake plate.)
  const fraud = [['TPSM,114,台上,6464,20250813,1', '2025-08-13', '加重詐欺', ['C0000001:212', 'C0000001:216', 'C0000001:339-4']]];
  assert.deepEqual(matchRulings(fraud, ['C0000001:212', 'C0000001:216', 'K0040012:12'], '掛假牌汽車會怎麼樣 偽造 牌照'), []);
  assert.equal(caseLabel('s748'), '司法院釋字第748號');
});

test('釋字 and 憲判字 by the articles they read and their name', () => {
  const rows = [['s748', '2017-05-24', '同婚案', '民法未使相同性別二人得成立婚姻關係是否違憲', ['B0000001:972'], [], []], ['j111-10', '2022-01-01', '其他', '', ['A0000001:8'], [], []]];
  assert.deepEqual(matchCons(rows, ['B0000001:972'], '同性可以結婚嗎').map(r => r.jid), ['s748']);
  assert.deepEqual(matchCons(rows, [], '同性婚姻 婚姻關係 違憲').map(r => r.jid), ['s748']);
});

test('a judgment page read in brief: 主文, then the reasons', () => {
  assert.equal(judgmentGist('<div class="htmlcontent"><div>主　文</div><div>原判決撤銷。</div><div>理　由</div><div>一、本件上訴人主張。</div></div>'), '主文：原判決撤銷。／理由：一、本件上訴人主張。');
  assert.equal(judgmentGist('<html>no content</html>'), '');
});

test('the reader\'s own: checked, capped, used only when asked about', () => {
  assert.deepEqual(readMine({ laws: ['B0000001', 'x'], items: ['11:01126'], people: [1261], marks: ['B0000001:184'] }), { laws: ['B0000001'], items: ['11:01126'], people: ['1261'], marks: ['B0000001:184'] });
  assert.equal(readMine({ laws: 'B0000001' }), 'mine');
});

test('votes: a law found first; a named legislator\'s newest; none without vote words or names', () => {
  const data = { names: ['甲', '乙'], votes: [['v1', '2026-01-01', '民法修正', 'a', [0], [], [], ['B0000001']], ['v2', '2026-02-01', '其他', 'a', [1], [], [], []]] };
  assert.deepEqual(matchVotes(data, '民法修法表決結果', ['B0000001'], []).map(v => v[0]), ['v1']);
  assert.deepEqual(matchVotes(data, '乙最近投了什麼', [], [{ n: '乙' }]).map(v => v[0]), ['v2']);
  assert.deepEqual(matchVotes(data, '押金怎麼辦', ['B0000001'], []), []);
});

test('my legislators\' votes: a law the search found but the question doesn\'t name doesn\'t pin them to old votes', () => {
  assert.ok(lawNamed('徐欣瑩對民法怎麼投', '民法'));
  assert.ok(lawNamed('勞基法修正誰贊成', '勞動基準法') === false);
  assert.ok(lawNamed('長照服務的表決', '長期照顧服務法') === false);
  assert.ok(lawNamed('長期照顧服務的表決', '長期照顧服務法'));
  assert.ok(!lawNamed('我追蹤的立委投了什麼票？', '公職人員選舉罷免法'));
});

test('votes both big parties backed: most of each voted yes; a vote says what it was on', () => {
  const names = [...Array.from({ length: 12 }, (_, i) => `綠${i}`), ...Array.from({ length: 12 }, (_, i) => `藍${i}`)];
  const partyOf = new Map(names.map(n => [n, n[0] === '綠' ? '民主進步黨' : '中國國民黨']));
  const green = [...Array(12).keys()];
  const blue = green.map(i => i + 12);
  const data = { names, agendas: [['a1', '老人福利法修正草案─完成三讀─']], votes: [['both', '2026-10-16', '全案表決', 'a1', [...green, ...blue], [], [], []], ['split', '2026-10-17', '全案表決', 'a2', green, blue, [], []]] };
  assert.deepEqual(matchVotes(data, '最近有什麼兩大黨的支持通過的法案', [], [], partyOf).map(v => v[0]), ['both']);
  assert.equal(voteTopic(data.votes[0], data), '老人福利法修正草案：全案表決');
});

test('meetings: only on a question about when, coming ones, soonest first', () => {
  const meets = [{ id: 'b', title: '審查民法', days: [{ d: '2026-11-02' }] }, { id: 'a', title: '審查民法', days: [{ d: '2026-10-25' }] }, { id: 'old', title: '審查民法', days: [{ d: '2026-01-01' }] }];
  assert.deepEqual(matchMeets(meets, '民法什麼時候審查', ['民法'], '2026-10-21').map(m => m.id), ['a', 'b']);
  assert.deepEqual(matchMeets(meets, '民法押金', ['民法'], '2026-10-21'), []);
});

test('行政規則: by their name\'s pairs and the articles they rest on', () => {
  const rows = [['教育部:1', '高級中等學校輔導學生會及其他相關自治組織運作注意事項', '教育部', '2024-01-01', 'https://edu.law.moe.gov.tw/LawContent.aspx?id=1', [], []], ['教育部:2', '校園安全注意事項', '教育部', '2024-01-01', '', [], []]];
  assert.deepEqual(matchRules(rows, '高中學生會可以自己選會長嗎？學生自治組織', []).map(r => r.id), ['教育部:1']);
});

test('a rule named in the question, found on a ministry site and read', () => {
  assert.equal(ruleTitle('高級中等學校訂定學生服裝儀容規定之原則有哪些？'), '高級中等學校訂定學生服裝儀容規定之原則');
  assert.equal(ruleTitle('請問高級中等學校輔導學生會及其他相關自治組織運作注意事項怎麼規定'), '高級中等學校輔導學生會及其他相關自治組織運作注意事項');
  assert.equal(ruleTitle('加班費怎麼算'), '');
  assert.deepEqual(vendorHits('<a href="LawContent.aspx?id=GL002011&amp;kw=x" title="t"><span>高級中等學校訂定學生服裝儀容規定之原則</span></a>'), [{ id: 'GL002011', name: '高級中等學校訂定學生服裝儀容規定之原則' }]);
  assert.equal(vendorText('<div id="ctl00_cp_content_divLawContent1">一、目的。<br>二、範圍&amp;對象。</div>'), '一、目的。\n二、範圍&對象。');
});

test('a city 自治條例 is found with the ministries rules, its text read from local/', () => {
  const rows = [...localRows([['NTPC:1C0130046', '新北市營業衛生管理自治條例', '新北市', '2026-10-21', 'https://web.law.ntpc.gov.tw/a', ['L0040001']]]), ['MOE:GL1', '學生會注意事項', '教育部', '', '', [], []]];
  const [r] = matchRules(rows, '新北市營業衛生管理自治條例罰多少', []);
  assert.deepEqual([r.id, r.agency, r.dir], ['NTPC:1C0130046', '新北市', 'local']);
  assert.equal(matchRules(rows, '學生會注意事項', [])[0].dir, 'agency');
});

test('a city\'s rules only for the reader\'s city, or one the question names', () => {
  const local = [['KHH:1', '高雄市政府警察局執行交通違規車輛移置與保管作業規定', '高雄市', '2025-12-08', '', []], ['TNN:1', '臺南市政府警察局執行交通違規車輛移置與保管作業規定', '臺南市', '2025-02-05', '', []]];
  assert.deepEqual(localRows(local, new Set(['臺南市'])).map(r => r[0]), ['TNN:1']);
  assert.deepEqual(localRows(local, new Set()).map(r => r[0]), []);
  assert.equal(localRows(local).length, 2);
  assert.deepEqual(citiesIn('台南違停被拖吊怎麼領車', local), ['臺南市']);
  assert.deepEqual(citiesIn('違停被拖吊怎麼領車', local), []);
});

// Jay 11-11: 「起徵點是多少？」 was answered 「由財政部定，金額未載明」. The figure is 財政部's
// own 令 (小規模營業人營業稅起徵點, resting on 營業稅法 第26條), kept by Law's build: it comes first,
// over the 函釋 that only mention 起徵點, and with or without the article found.
test('a rule that sets what an article leaves to a ministry comes first: 起徵點', () => {
  const u = id => `https://law-out.mof.gov.tw/LawContent.aspx?id=${id}`;
  const rows = [
    ['MOF:FL006090', '小規模營業人營業稅起徵點', '財政部', '2024-12-12', u('FL006090'), ['G0340080:26'], ['G0340080']],
    ['MOF:GL010768', '透過網路銷售貨物或勞務月銷售額達起徵點者應即辦理稅籍登記', '財政部', '2020-01-31', u('GL010768'), [], []],
    ['MOF:GL009256', '調減攤販查定銷售額案件是否已達起徵點之認定標準', '財政部', '2009-10-01', u('GL009256'), [], []],
    ['MOF:GL1', '統一發票給獎辦法作業要點', '財政部', '2020-01-01', u('GL1'), ['G0340080:58'], ['G0340080']],
    ...Array.from({ length: 400 }, (_, i) => [`MOE:GL${i}`, `某校學生${i}輔導作業要點`, '教育部', '2020-01-01', u('x'), [], []])
  ];
  assert.equal(matchRules(rows, '起徵點是多少？', ['G0340080:26', 'G0340080:13', 'J0080004:5'])[0].id, 'MOF:FL006090');
  assert.equal(matchRules(rows, '起徵點是多少？', [])[0].id, 'MOF:FL006090');
  assert.ok(!matchRules(rows, '起徵點是多少？', ['G0340080:26']).some(r => r.id === 'MOF:GL1'), 'a rule on another article of the same law stays out');
});

test('a vote’s topic from votes.json as it is ({ 議程編號: 案由 })', () => {
  const data = { agendas: { 'rec-11-6-6-i4': '老年農民福利津貼暫行條例' } };
  assert.equal(voteTopic(['rec-11-6-6-4', '2026-11-06', '討論事項第四案復議案不予通過', 'rec-11-6-6-i4'], data), '老年農民福利津貼暫行條例：討論事項第四案復議案不予通過');
});

// (12-07 and 12-14: 7.5 and 6.5 s between the plan and the answer, the outside pages read one after another.)
test('a slow judgment page never holds the answer up: the case goes in by its 案由 when the time is up, and its gist read later is kept for the next reader', async () => {
  const { useLawSite, DATA } = await import('../law.js');
  const { forgetGround } = await import('../law-ground.js');
  const { moreFor } = await import('../law-more.js');
  const jid = 'TPSV,114,台上,2031,20260514,1';
  const files = { 'rulings/all.json': { rulings: [[jid, '2026-05-14', '請求返還押金', ['B0000001:456']]] } };
  useLawSite({ fetch: async url => (files[url.slice(DATA.length)] ? Response.json(files[url.slice(DATA.length)]) : new Response('', { status: 404 })) });
  forgetGround();
  try {
    const kept = new Map();
    const gists = { get: async k => kept.get(k) ?? null, put: (k, t) => kept.set(k, t) };
    const later = [];
    let release;
    const fetcher = () => new Promise(r => (release = () => r(new Response('<div class="htmlcontent"><div>主文</div><div>上訴駁回。</div><div>理由</div><div>一、押金應返還。</div></div>'))));
    const t0 = Date.now();
    const more = await moreFor('房東不還押金', [{ p: 'B0000001', n: '民法', key: '456' }], { fetcher, gists, later: p => later.push(p), outsideMs: 30 });
    assert.ok(Date.now() - t0 < 1000);
    assert.deepEqual(more.cases.map(c => [c.jid, c.gist]), [[jid, '']]);
    release();
    await Promise.all(later);
    assert.match(kept.get(jid), /上訴駁回/);
    // (Kept: the next reader's answer has it at once.)
    const again = await moreFor('房東不還押金', [{ p: 'B0000001', n: '民法', key: '456' }], { fetcher: () => new Promise(() => {}), gists, outsideMs: 30 });
    assert.match(again.cases[0].gist, /上訴駁回/);
  } finally {
    useLawSite(null);
    forgetGround();
  }
});
