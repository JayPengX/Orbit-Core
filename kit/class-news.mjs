// ---- kit/class-news.mjs: which of a school's announcements are a student's (Orbit Class) ----
// By code, the same on the phone (Orbit-Class school-news.js: 跟你有關) and on
// the Worker (class-news.js newsCheck: a notice when the school posts one of
// them, Jay 12-08). An item: { title, line?, who? } as /class-news gives it
// (who: the AI's [] | 'all' | '1' '2' '3' | 'jh' | 'some'; none yet: guessed
// from the title). A grade: '1' '2' '3' (高一–高三) or 'j1' 'j2' 'j3' (國中).

export const isNight = it => /進修部|夜間部|進修學校|補校/.test(it?.title || '');
// 轉知 (Jay 11-11, "a lot is 轉知"): another body's notice the school passes on
// (a university's camp, a contest, a show): never "for you", its own tab.
// (Some schools mark it 【轉】 or 轉： alone.)
export const isRelay = it => /轉知|轉發|函轉|轉陳|^\s*[【[<〔(（]?轉[】\]>〕)）:：-]/.test(it?.title || '');
// The thing first: a title's 【轉知】, <公告>, 公告本校 and its end's 。 off.
export function cleanTitle(t = '') {
  let s = String(t).trim();
  for (let i = 0; i < 3; i++) s = s.replace(/^\s*(?:【[^】」]{1,8}[】」]|\[[^\]]{1,8}\]|<[^>]{1,8}>|〔[^〕]{1,8}〕|（[^）]{1,6}）)\s*/, '');
  return s.replace(/^公告(?:本校)?/, '').replace(/[。．.！!]+$/, '').trim() || String(t).trim();
}
// Not for students, whatever the AI says: teachers', staff's, grown-ups' degrees.
const ADULTS = /教師|教職員|研習(?!營)|招標|採購|公開觀課|人事|會議紀錄|家長會|碩士|博士|在職專班|進修推廣/;
// Who, from the title alone, for one the AI hasn't worded yet (null: can't tell).
export function guessWho(it) {
  const t = it?.title || '';
  if (ADULTS.test(t)) return [];
  const who = [];
  if (/高一|一年級/.test(t) || classes(t, 1)) who.push('1');
  if (/高二|二年級/.test(t) || classes(t, 2)) who.push('2');
  if (/高三|三年級|畢業班|學測|分科測驗/.test(t) || classes(t, 3)) who.push('3');
  if (/國中部|國一|國二|國三|[七八九]年級/.test(t)) who.push('jh');
  if (!who.length && /全校|全體|同學|學生/.test(t)) who.push('all');
  return who.length ? who : null;
}
// For this student: everyone's, their grade's (1–3), or 國中部 (jh) for a 國中
// grade; never the night school's, a 轉知 or grown-ups'; 'some' (sign-ups) not.
// One school's own admission (屏東科技大學公費生單獨招生, 臺北藝術大學學士班單獨招生): for those who pick that
// school, never everyone in 高三's 跟你有關 (Jay 11-26); the AI says 'some' for it since, this for older words.
const ONE_SCHOOL = /(大學|科大|學院|醫學院|警專|軍校|專科學校).{0,20}(單獨招生|單招|獨招|公費生|學士班|專班)|(單獨招生|單招|獨招)/;
// A university named with its own event (Jay 12-03, "other schools' deadlines in"): 南華大學特殊選才說明會,
// 臺師大營養營, 中信金融管理學院繁星推薦及申請入學招生: for those who pick that school, never 跟你有關.
// (Not 各大學, 升大學, 116學年度大學…, a school's 附中 or the 大學入學考試中心: the national ones stay.)
const NAMED_UNI = /(?:[\u4e00-\u9fff]{1,9}(?<![各升度年等及與之、的含入考上讀到念端])(?:科技大學|師範大學|大學|科大|學院)|臺師大|台師大|臺大|台大|政大|成大|清大|交大|陽明交大)(?!附|入學考試|考試入學|入學考)/;
const UNI_OWN = /說明會|發表|活動|展|研習|特殊選才|招生|營|體驗|探索|講座|工作坊|學系|學程|專班|課程|徵|競賽|甄選|報名/;
export const otherSchool = it => {
  const t = `${it?.title || ''} ${it?.line || ''}`;
  return NAMED_UNI.test(t) && UNI_OWN.test(t);
};
// 選課 (Jay 12-03, "選課 missing"): picking next term's courses is the grade's, every student does it, even when
// the AI took it for a sign-up ('some'): 115-1彈性學習C時段選課通知《選課班級：101-119》, 高三自主學習開始申請.
const COURSES = /選課|選修|加退選|彈性學習|自主學習|課程規劃|課程地圖/;
// A grade from its classes: 1xx班, 101-119, 301~318.
function classes(t, g) {
  return new RegExp(`(^|\\D)${g}\\d\\d\\s*(班|[-~～－至、]\\s*${g}\\d\\d(?!\\d|學年|年))`).test(t);
}
export function forMe(item, grade = '') {
  if (isNight(item) || isRelay(item) || ADULTS.test(item?.title || '') || ONE_SCHOOL.test(`${item?.title || ''} ${item?.line || ''}`) || otherSchool(item)) return false;
  let who = Array.isArray(item.who) ? item.who : guessWho(item);
  if (COURSES.test(item?.title || '') && !(who || []).some(w => w !== 'some')) who = guessWho(item) || ['all'];
  if (!who) return false;
  if (who.includes('all')) return true;
  if (!grade) return who.includes('1') || who.includes('2') || who.includes('3') || who.includes('jh');
  if (grade.startsWith('j')) return who.includes('jh'); // a 完全中學's "1" is its 高一
  return who.includes(grade);
}
export const isSome = item => Array.isArray(item.who) && item.who.length === 1 && item.who[0] === 'some';
