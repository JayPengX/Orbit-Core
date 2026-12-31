// ---- Orbit Class (課表) --------------------------------------------------------------
// The person's timetable read and changed as the app does (which half of 單/雙週 a week is, 調課,
// holidays, 寒暑假: kit/class-days.mjs, the app's own), and their school's announcements.
import { DAY, dayOf, isDay, isClock, text, rid, fail, schema, S, N, B, L, RO, RW, DEL, WEEK, dayArg, askFor } from './common.js';
import { weekHalf, isSplit, splitText, halfOf, schoolBreak, SWAP_BACK_DAYS, MAX_SWAPS } from '../kit/class-days.mjs';
import { twHoliday } from '../kit/holidays.mjs';
import { forMe, isSome, isNight, isRelay, cleanTitle } from '../kit/class-news.mjs';
import { sessionLimited } from '../orbit-token.js';

export function classTools({ view, edit, current, pub }) {
  // The stored timetable (Orbit-Class's v2 array): [0] order, [1] subjects [[code, name, teacher, room]],
  // [2] week by weekday (0 Sun) [[code per period]], [3] bells [[start, end]], [5] countdowns
  // [[name, start, end]], [11] swaps [[dayA, periodA, dayB, periodB]] (periods from 0), [14] todos
  // [[id, kind, subject, text, due, done, min, plan, doneOn]], [15] school.
  const TODO_KINDS = { hw: '作業', test: '考試', bring: '要帶', do: '要做', study: '讀書' };
  const arr = (v, i) => (Array.isArray(v[i]) ? v[i] : (v[i] = []));
  const subjectsOf = v => arr(v, 1).filter(Array.isArray);
  const subjectName = (v, code) => subjectsOf(v).find(s => s[0] === code)?.[1] || code || '';
  const findSubject = (v, ref) => {
    if (ref == null || ref === '') return '';
    const r = String(ref).trim();
    const hit = subjectsOf(v).find(s => s[0] === r) || subjectsOf(v).find(s => s[1] === r) || subjectsOf(v).find(s => String(s[1] || '').includes(r));
    return hit ? hit[0] : fail(`No subject "${r}" in the timetable. Call class_timetable for the subjects.`);
  };
  const weekdayOf = day => new Date(`${day}T00:00:00Z`).getUTCDay();
  const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const slotName = (day, p) => `${+day.slice(5, 7)}/${+day.slice(8)} 星期${WEEK[weekdayOf(day)]}第 ${p + 1} 節`;
  // The timetable's class in a period of a date, its 單 or 雙 half that week; null: free.
  const classAt = (v, day, p) => {
    const row = subjectsOf(v).find(x => x[0] === (arr(v, 2)[weekdayOf(day)] || [])[p]);
    if (!row) return null;
    const half = weekHalf(day, v[6] === 1);
    return { subject: halfOf(row[1], half), ...(row[2] ? { teacher: halfOf(row[2], half) } : {}), ...(row[3] ? { room: row[3] } : {}) };
  };
  const swapAt = (v, day, p) => arr(v, 11).findIndex(x => Array.isArray(x) && ((x[0] === day && x[1] === p) || (x[2] === day && x[3] === p)));
  const otherSide = (x, day, p) => (x[0] === day && x[1] === p ? [x[2], x[3]] : [x[0], x[1]]);
  // The day off a date is: a holiday by its name, 寒暑假, or a typhoon's 停課 (all day, or from an hour).
  const offOn = (day, typhoon) => {
    const h = twHoliday(day) || schoolBreak(day);
    if (h) return { dayOff: h.zh };
    const said = typhoon?.[day] || '';
    if (!said.startsWith('停課')) return {};
    const from = /(\d\d:\d\d) 起/.exec(said)?.[1];
    return !from || from <= '08:00' ? { dayOff: '颱風停課' } : { offFrom: from, note: `颱風停課（${from} 起）` };
  };
  // One date's classes as they are held: 單/雙週, 調課, and none on a day off (as the app's classesOn).
  function dayLessons(v, day, typhoon) {
    const bells = arr(v, 3);
    const off = offOn(day, typhoon);
    const n = Math.max((arr(v, 2)[weekdayOf(day)] || []).length, bells.length);
    const lessons = [];
    for (let p = 0; p < n && !off.dayOff; p++) {
      const i = swapAt(v, day, p);
      const from = i < 0 ? null : otherSide(arr(v, 11)[i], day, p);
      const c = from ? classAt(v, ...from) : classAt(v, day, p);
      if (!c || (off.offFrom && bells[p]?.[0] >= off.offFrom)) continue;
      lessons.push({ period: p + 1, ...(bells[p] ? { time: `${bells[p][0]}–${bells[p][1]}` } : {}), ...c, ...(from ? { swappedFrom: slotName(...from) } : {}) });
    }
    return { date: day, weekday: `星期${WEEK[weekdayOf(day)]}`, week: `${weekHalf(day, v[6] === 1)}週`, ...off, lessons };
  }
  // 停課 as announced for the school's place (the one pinned in Orbit Weather, else home's), when a
  // day asked is today or tomorrow. → { day: words } ; {} when no place is known or it can't be read.
  async function typhoonFor(ctx, days, now) {
    const today = dayOf(now);
    if (!days.some(d => d === today || d === plusDays(today, 1))) return {};
    try {
      const w = (await current(ctx, 'weather')).value;
      const pins = (Array.isArray(w?.pins) ? w.pins : []).filter(p => !((w.gone || {})[p.id] >= (p.t || 0)));
      const at = pins.find(p => p.cls) || pins.find(p => !p.home && /學校|高中|國中|國小|高職|附中|school/i.test(p.name || '')) || pins.find(p => p.home);
      if (!at) return {};
      const out = await askFor(ctx, 'weather', 'weather', 'dayoff', { lat: at.lat, lon: at.lon, name: at.name });
      return Object.fromEntries((out.days || []).map(d => [d.date, d.school || '']));
    } catch {
      return {};
    }
  }
  // Bells and 特殊時段 never overlap (the app's validateTimeIntervals): a 特殊時段 may cross midnight.
  function checkTimes(v) {
    const min = t => +t.slice(0, 2) * 60 + +t.slice(3);
    const spans = [];
    const add = (from, to, name, night) => {
      if (!isClock(from) || !isClock(to) || (night ? from === to : to <= from)) fail(`${name}: times are HH:MM, the end after the start.`);
      const [s, e] = [min(from), min(to)];
      spans.push(...(e > s ? [[s, e, name]] : [[s, 1440, name], [0, e, name]]));
    };
    arr(v, 3).forEach((x, i) => add(x[0], x[1], `第 ${i + 1} 節`, false));
    arr(v, 4).forEach(x => add(x[1], x[2], x[0], true));
    spans.sort((a, b) => a[0] - b[0]);
    spans.forEach((x, i) => i && x[0] < spans[i - 1][1] && fail(`${spans[i - 1][2]} and ${x[2]} overlap.`));
  }
  const shownTodo = (v, t) => ({ id: t[0], kind: t[1], kindName: TODO_KINDS[t[1]] || t[1], ...(t[2] ? { subject: subjectName(v, t[2]) } : {}), text: t[3], ...(t[4] ? { due: t[4] } : {}), done: Boolean(t[5]) });
  const todoAt = (v, id) => {
    const list = arr(v, 14);
    const i = list.findIndex(t => Array.isArray(t) && t[0] === id);
    return i < 0 ? fail(`No to-do ${id}. Call class_todos.`) : i;
  };
  const classEdit = (ctx, fn) =>
    edit(ctx, 'orbit', (v, now) => {
      if (!Array.isArray(v)) fail('Orbit Class’s data isn’t a timetable this version knows.');
      return fn(v, now);
    });

  // A to-do keeps its subject's name (the app draws it by the name); a split class is two subjects.
  const todoSubject = (v, ref) => {
    if (ref == null || ref === '') return '';
    const r = String(ref).trim();
    const row = subjectsOf(v).find(x => x[0] === findSubject(v, r));
    return isSplit(row[1]) ? ['單', '雙'].map(h => halfOf(row[1], h)).find(n => n === r || n.includes(r)) || halfOf(row[1], '單') : row[1];
  };
  // The Ministry's list of 高中職 with their sites (the app's own file), by name.
  const schoolBy = async (ctx, name) => {
    const all = (await pub(ctx, 'siteJson', 'class/schools.json')) || fail('The list of schools can’t be read just now. Try again in a minute.');
    const q = text(name, 40).replace(/台/g, '臺');
    const same = x => x[0].replace(/台/g, '臺');
    const hits = all.filter(x => same(x) === q);
    const some = hits.length ? hits : all.filter(x => same(x).includes(q));
    if (some.length === 1) return { name: some[0][0], url: some[0][1] };
    return fail(some.length ? `Which school: ${some.slice(0, 8).map(x => `${x[0]}（${x[2]}）`).join('、')}?` : `No 高中職 called "${name}" in the list. Give its name as it is written, e.g. 臺北市立…高級中學, or its site (an edu.tw address).`);
  };
  const GRADES = { 1: '高一', 2: '高二', 3: '高三', j1: '國一', j2: '國二', j3: '國三' };
  const gradeOf = g => (GRADES[g] ? String(g) : Object.keys(GRADES).find(k => GRADES[k] === g) ?? fail('grade is 1, 2 or 3 (高一–高三), or j1, j2, j3 (國一–國三).'));
  const eduSite = url => {
    let u = null;
    try {
      u = new URL(/^https?:/.test(url) ? url : `https://${url}`);
    } catch {}
    return u && /\.edu\.tw$/i.test(u.hostname) ? { name: u.hostname, url: u.href } : null;
  };
  const schoolArg = async (ctx, s) => eduSite(s) || (await schoolBy(ctx, s));

  const klass = [
    {
      name: 'class_timetable',
      title: 'Class: the timetable, a day or a week',
      description:
        'The person’s school classes on a date (default today), as they’ll really be held: which half of 單週/雙週 it is, one-time swaps (調課), holidays, 寒暑假 and typhoon 停課, with times, teachers and rooms. `week: true` gives the whole week around that date, plus the subjects, 特殊時段 (lunch…) and swaps still to come. For “明天有什麼課”, “下週三第幾節是數學”, “這週有補假嗎”. Periods count from 1 (第1節).',
      inputSchema: schema({ date: S('YYYY-MM-DD, or today / tomorrow'), week: B('The whole week (Monday to Sunday) around the date') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'orbit', async (v, now) => {
          if (!Array.isArray(v)) fail('Not a timetable this version knows.');
          const day = dayArg(a.date, now);
          const link = 'https://orbit.jaypengx.com/class/';
          if (!a.week) return { ...dayLessons(v, day, await typhoonFor(ctx, [day], now)), link };
          const monday = plusDays(day, -((weekdayOf(day) + 6) % 7));
          const days = Array.from({ length: 7 }, (_, i) => plusDays(monday, i));
          const typhoon = await typhoonFor(ctx, days, now);
          const today = dayOf(now);
          return {
            week: `${weekHalf(monday, v[6] === 1)}週`,
            days: days.map(d => dayLessons(v, d, typhoon)).filter((d, i) => i < 5 || d.lessons.length),
            subjects: subjectsOf(v).map(x => ({ code: x[0], name: x[1], ...(x[2] ? { teacher: x[2] } : {}), ...(x[3] ? { room: x[3] } : {}) })),
            bells: arr(v, 3).map(x => `${x[0]}–${x[1]}`),
            specialTimes: arr(v, 4).filter(Array.isArray).map(x => ({ name: x[0], time: `${x[1]}–${x[2]}` })),
            swaps: arr(v, 11).filter(x => Array.isArray(x) && (x[0] >= today || x[2] >= today)).map(x => `${slotName(x[0], x[1])} ↔ ${slotName(x[2], x[3])}`),
            ...(Array.isArray(v[15]) ? { school: v[15][0], ...(GRADES[v[15][2]] ? { grade: GRADES[v[15][2]] } : {}) } : {}),
            link
          };
        })
    },
    {
      name: 'class_todos',
      title: 'Class: to-dos',
      description: 'Orbit Class’s to-dos (作業, 考試, 要帶, 要做, 讀書) with subject and due day, and its countdowns (段考, 學測…). Not done first; done ones only when asked.',
      inputSchema: schema({ done: B('Include finished ones') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'orbit', (v, now) => {
          const todos = arr(v, 14).filter(t => Array.isArray(t) && (a.done || !t[5])).map(t => shownTodo(v, t)).sort((x, y) => String(x.due || '9').localeCompare(String(y.due || '9')));
          const today = dayOf(now);
          const countdowns = arr(v, 5).filter(Array.isArray).map(c => ({ name: c[0], start: c[1], ...(c[2] ? { end: c[2] } : {}), daysLeft: isDay(c[1]) ? Math.round((Date.parse(c[1]) - Date.parse(today)) / DAY) : null }));
          return { todos, countdowns };
        })
    },
    {
      name: 'class_todo_add',
      title: 'Class: add a to-do',
      description: 'Add a to-do in Orbit Class: kind hw (作業), test (考試), bring (要帶), do (要做) or study (讀書); text up to 60 characters; the subject (name or code from class_timetable, optional) and the due day.',
      inputSchema: schema({ text: S('What it is, ≤60 characters'), kind: S('hw | test | bring | do | study', { enum: Object.keys(TODO_KINDS) }), subject: S('Subject name or code'), due: S('YYYY-MM-DD') }, ['text']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, (v, now) => {
          const t = text(a.text, 60) || fail('text is needed.');
          const kind = TODO_KINDS[a.kind] ? a.kind : 'hw';
          const due = a.due ? (isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.')) : '';
          const id = `${now.toString(36)}${rid('', 3)}`.slice(-10);
          const row = [id, kind, todoSubject(v, a.subject), t, due, 0, 0, '', ''];
          arr(v, 14).push(row);
          return { value: v, result: { added: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_update',
      title: 'Class: change or finish a to-do',
      description: 'Change an Orbit Class to-do by id (from class_todos): mark it done (done: true) or not, or change its text, kind, subject or due day.',
      inputSchema: schema({ id: S('The to-do’s id'), done: B('Finished'), text: S('New text'), kind: S('hw | test | bring | do | study', { enum: Object.keys(TODO_KINDS) }), subject: S('Subject name or code ("" for none)'), due: S('YYYY-MM-DD ("" for none)') }, ['id']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, (v, now) => {
          const row = arr(v, 14)[todoAt(v, a.id)];
          while (row.length < 9) row.push(row.length === 5 || row.length === 6 ? 0 : '');
          if (a.done != null) {
            row[5] = a.done ? 1 : 0;
            row[8] = a.done ? dayOf(now) : '';
          }
          if (a.text != null) row[3] = text(a.text, 60) || fail('text can’t be empty.');
          if (a.kind != null) row[1] = TODO_KINDS[a.kind] ? a.kind : fail('kind is hw, test, bring, do or study.');
          if (a.subject != null) row[2] = todoSubject(v, a.subject);
          if (a.due != null) row[4] = a.due === '' ? '' : isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.');
          return { value: v, result: { changed: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_delete',
      title: 'Class: remove a to-do',
      description: 'Remove an Orbit Class to-do by id. (To mark one finished, use class_todo_update with done: true instead.)',
      inputSchema: schema({ id: S('The to-do’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const list = arr(v, 14);
          const [row] = list.splice(todoAt(v, a.id), 1);
          return { value: v, result: { removed: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_countdown_add',
      title: 'Class: add a countdown',
      description: 'Add a countdown in Orbit Class (e.g. 第二次段考, 學測): its name and the day it starts (and ends, for an event over several days).',
      inputSchema: schema({ name: S('Name, ≤20 characters'), start: S('YYYY-MM-DD'), end: S('YYYY-MM-DD (optional)') }, ['name', 'start']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const name = text(a.name, 20) || fail('name is needed.');
          if (!isDay(a.start) || (a.end && !isDay(a.end))) fail('Days are YYYY-MM-DD.');
          arr(v, 5).push([name, a.start, a.end || a.start]);
          return { value: v, result: { added: { name, start: a.start, end: a.end || a.start } } };
        })
    },
    {
      name: 'class_countdown_delete',
      title: 'Class: remove a countdown',
      description: 'Remove an Orbit Class countdown by its exact name (from class_todos).',
      inputSchema: schema({ name: S('The countdown’s name') }, ['name']),
      annotations: DEL,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const list = arr(v, 5);
          const i = list.findIndex(c => Array.isArray(c) && c[0] === a.name);
          if (i < 0) fail(`No countdown "${a.name}".`);
          list.splice(i, 1);
          return { value: v, result: { removed: a.name } };
        })
    },
    {
      name: 'class_lesson_set',
      title: 'Class: change a lesson in the weekly timetable',
      description: 'Set which subject is in one period of the regular weekly timetable (every week, not one date): weekday 1–5 (星期一 to 五; 6 星期六), period from 1, and a subject already in the timetable (name or code), or "" to leave it empty.',
      inputSchema: schema({ weekday: N('1 Monday … 6 Saturday (0 Sunday)'), period: N('第幾節, from 1'), subject: S('Subject name or code, or "" for none') }, ['weekday', 'period', 'subject']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, v => {
          const wd = Number(a.weekday);
          const p = Number(a.period) - 1;
          if (!(wd >= 0 && wd <= 6 && Number.isInteger(wd))) fail('weekday is 0–6.');
          if (!(p >= 0 && p < 14 && Number.isInteger(p))) fail('period is 1 or more.');
          const week = arr(v, 2);
          while (week.length <= wd) week.push([]);
          const day = Array.isArray(week[wd]) ? week[wd] : (week[wd] = []);
          while (day.length <= p) day.push('');
          const was = subjectName(v, day[p]);
          day[p] = a.subject === '' ? '' : findSubject(v, a.subject);
          return { value: v, result: { weekday: `星期${WEEK[wd]}`, period: p + 1, was, now: subjectName(v, day[p]) } };
        })
    }
  ];
  klass.push(
    {
      name: 'class_manage',
      title: 'Class: 調課, subjects, bell times and the rest',
      description:
        'Change the timetable’s other parts, one `what` a call: swap (調課: two periods on two dates change places, once), swap_undo (by either side), subject (add one, or change its name, teacher or room; “國文/公民” is 單週/雙週), subject_delete (its periods go empty), bells (the whole list of period times), special (a 特殊時段 such as lunch: add or change), special_delete, countdown (change a countdown’s name or days), week_flip (單週 and 雙週 the other way round), school (their school and grade, for 學校公告). A class in the weekly timetable itself: class_lesson_set. For “明天第2節和週五第3節調課”.',
      inputSchema: schema(
        {
          what: S('What to change', { enum: ['swap', 'swap_undo', 'subject', 'subject_delete', 'bells', 'special', 'special_delete', 'countdown', 'week_flip', 'school'] }),
          date: S('swap: the first date, YYYY-MM-DD or today / tomorrow'),
          period: N('swap: its 第幾節, from 1'),
          with_date: S('swap: the other date (default the same day)'),
          with_period: N('swap: the other 第幾節'),
          name: S('The subject, 特殊時段, countdown or school meant (a new one: its name)'),
          new_name: S('Its new name'),
          teacher: S('subject: the teacher ("" for none)'),
          room: S('subject: the room ("" for none)'),
          start: S('special: HH:MM; countdown: YYYY-MM-DD'),
          end: S('special: HH:MM; countdown: YYYY-MM-DD'),
          bells: L('bells: every period in order, each “HH:MM-HH:MM”'),
          grade: S('school: 1, 2, 3 (高一–高三) or j1, j2, j3 (國一–國三)')
        },
        ['what']
      ),
      annotations: { ...RW, destructiveHint: true },
      run: async (a, ctx) => {
        const school = a.what === 'school' && a.name ? await schoolArg(ctx, a.name) : null;
        return classEdit(ctx, (v, now) => {
          const today = dayOf(now);
          const named = () => text(a.name, 80) || fail('name is needed.');
          const slot = (d, p, else_) => {
            const day = d == null && else_ ? else_ : dayArg(d ?? fail('date is needed.'), now);
            const i = Number(p) - 1;
            if (!Number.isInteger(i) || i < 0 || i >= Math.max(arr(v, 3).length, 1)) fail(`There are ${arr(v, 3).length} periods a day: period is 1–${arr(v, 3).length}.`);
            return [day, i];
          };
          const done = {
            swap() {
              const x = slot(a.date, a.period);
              const y = slot(a.with_date, a.with_period, x[0]);
              if (x.join() === y.join()) fail('Those are the same period.');
              if (x[0] < plusDays(today, -SWAP_BACK_DAYS) || y[0] < plusDays(today, -SWAP_BACK_DAYS)) fail(`調課 reaches back ${SWAP_BACK_DAYS} days at most.`);
              for (const d of [x[0], y[0]]) if (offOn(d).dayOff) fail(`${d} is ${offOn(d).dayOff}: no classes to swap.`);
              for (const z of [x, y]) if (swapAt(v, ...z) >= 0) fail(`${slotName(...z)} is already in a 調課: undo that one first (swap_undo).`);
              if (!classAt(v, ...x) && !classAt(v, ...y)) fail('Both periods are free: nothing to swap.');
              const from = plusDays(today, -SWAP_BACK_DAYS);
              v[11] = [...arr(v, 11).filter(z => Array.isArray(z) && (z[0] >= from || z[2] >= from)), [...x, ...y]].slice(-MAX_SWAPS);
              return { swapped: [x, y].map(z => `${slotName(...z)}: ${classAt(v, ...z)?.subject || '空堂'}`) };
            },
            swap_undo() {
              const x = slot(a.date, a.period);
              const i = swapAt(v, ...x);
              if (i < 0) fail(`${slotName(...x)} is in no 調課. class_timetable (week) lists them.`);
              const [z] = arr(v, 11).splice(i, 1);
              return { undone: `${slotName(z[0], z[1])} ↔ ${slotName(z[2], z[3])}` };
            },
            subject() {
              let row = subjectsOf(v).find(x => x[0] === named() || splitText(x[1]) === splitText(named()));
              const isNew = !row;
              if (isNew && a.new_name != null) findSubject(v, named());
              if (isNew) {
                row = [rid('c', 6), named(), '', ''];
                arr(v, 1).push(row);
                arr(v, 0).push(row[0]);
              }
              const was = row[1];
              if (a.new_name != null) row[1] = text(a.new_name, 40) || fail('new_name can’t be empty.');
              if (a.teacher != null) row[2] = text(a.teacher, 40);
              if (a.room != null) row[3] = text(a.room, 40);
              // (Its icon, colour and to-dos go by its name.)
              if (was !== row[1]) {
                for (const i of [12, 13]) if (v[i] && v[i][was] && !v[i][row[1]]) (v[i][row[1]] = v[i][was]), delete v[i][was];
                for (const t of arr(v, 14)) if (Array.isArray(t) && t[2] === was) t[2] = row[1];
              }
              const out = { code: row[0], name: row[1], ...(row[2] ? { teacher: row[2] } : {}), ...(row[3] ? { room: row[3] } : {}) };
              const like = subjectsOf(v).filter(x => x !== row && splitText(x[1]).includes(splitText(row[1]))).map(x => x[1]);
              return isNew ? { added: out, ...(like.length ? { alreadyThere: like, ask: 'If one of these was meant, delete the new one and use that name.' } : {}), next: 'Put it in the week with class_lesson_set.' } : { changed: out };
            },
            subject_delete() {
              const code = findSubject(v, named());
              const name = subjectName(v, code);
              let periods = 0;
              v[2] = arr(v, 2).map(d => (Array.isArray(d) ? d.map(c => (c === code ? (periods++, '') : c)) : d));
              v[1] = subjectsOf(v).filter(x => x[0] !== code);
              v[0] = arr(v, 0).filter(c => c !== code);
              return { removed: name, periodsNowFree: periods };
            },
            bells() {
              const next = (a.bells || []).map(x => String(x).trim().split(/\s*[-–~～]\s*/)).filter(x => x.length === 2);
              if (!next.length || next.length !== a.bells.length || next.length > 14) fail('bells is every period in order, 1 to 14 of them, each “08:10-09:00”.');
              next.sort((x, y) => (x[0] < y[0] ? -1 : 1));
              const before = arr(v, 3);
              const lost = arr(v, 2).some(d => Array.isArray(d) && d.slice(next.length).some(Boolean));
              if (lost) fail(`There are classes after period ${next.length}: empty them first (class_lesson_set), or keep ${before.length} periods.`);
              v[3] = next;
              checkTimes(v);
              v[2] = arr(v, 2).map(d => (Array.isArray(d) ? d.slice(0, next.length) : d));
              v[11] = arr(v, 11).filter(x => Array.isArray(x) && x[1] < next.length && x[3] < next.length);
              return { bells: next.map((x, i) => `第 ${i + 1} 節 ${x[0]}–${x[1]}`), was: before.map(x => `${x[0]}–${x[1]}`) };
            },
            special() {
              const name = named();
              let row = arr(v, 4).find(x => Array.isArray(x) && x[0] === name);
              if (!row) arr(v, 4).push((row = [name, '', '']));
              if (a.new_name != null) row[0] = text(a.new_name, 40) || fail('new_name can’t be empty.');
              if (a.start != null) row[1] = a.start;
              if (a.end != null) row[2] = a.end;
              checkTimes(v);
              return { special: { name: row[0], time: `${row[1]}–${row[2]}` } };
            },
            special_delete() {
              const i = arr(v, 4).findIndex(x => Array.isArray(x) && x[0] === named());
              if (i < 0) fail(`No 特殊時段 "${a.name}". There are: ${arr(v, 4).map(x => x[0]).join('、') || 'none'}.`);
              arr(v, 4).splice(i, 1);
              return { removed: a.name };
            },
            countdown() {
              const row = arr(v, 5).find(x => Array.isArray(x) && x[0] === named()) || fail(`No countdown "${a.name}". class_todos lists them; class_countdown_add adds one.`);
              for (const d of [a.start, a.end]) if (d != null && !isDay(d)) fail('Days are YYYY-MM-DD.');
              if (a.new_name != null) row[0] = text(a.new_name, 80) || fail('new_name can’t be empty.');
              // (Moved to another day: an event of one day stays one day.)
              const oneDay = row[1] === row[2];
              if (a.start != null) row[1] = a.start;
              row[2] = a.end ?? (oneDay ? row[1] : row[2]);
              if (row[2] < row[1]) fail('It ends before it starts.');
              return { changed: { name: row[0], start: row[1], end: row[2] } };
            },
            week_flip() {
              v[6] = v[6] === 1 ? 0 : 1;
              return { thisWeek: `${weekHalf(today, v[6] === 1)}週` };
            },
            school() {
              const was = Array.isArray(v[15]) ? v[15] : null;
              if (!school && !was) fail('Name the school.');
              v[15] = [school?.name || was[0], school?.url || was[1], a.grade != null ? gradeOf(a.grade) : was?.[2] || ''];
              return { school: v[15][0], grade: GRADES[v[15][2]] || 'not set', next: 'class_news reads its announcements.' };
            }
          }[a.what];
          if (!done) fail('what is one of the listed changes.');
          return { result: done(), value: v };
        });
      }
    },
    {
      name: 'class_news',
      title: 'Class: the school’s announcements (學校公告)',
      description: 'A 高中職’s own announcements, newest first, with when, which office and the link: by default the person’s school, and only those that matter to their grade. `all: true` for every one; `school` for another school. For “學校最近有什麼公告”, “選課什麼時候”, “北一女最近公告”. Answer from the titles, and give the link for the details.',
      inputSchema: schema({ school: S('Another school, by name, or its site (default: the person’s own)'), grade: S('Whose: 1, 2, 3 (高一–高三) or j1, j2, j3 (default: the person’s)'), all: B('Every announcement, not only the grade’s'), find: S('Only those with these words'), limit: N('At most this many (default 12)') }),
      annotations: RO,
      run: async (a, ctx) => {
        const v = await current(ctx, 'orbit').then(r => r.value, () => null);
        const own = Array.isArray(v?.[15]) ? { name: v[15][0], url: v[15][1], grade: v[15][2] || '' } : null;
        const at = a.school ? await schoolArg(ctx, a.school) : own || fail('Which school? None is set in Orbit Class yet: ask the person, then give `school` (class_manage what: school keeps it).');
        const grade = a.grade != null ? gradeOf(a.grade) : (!a.school && own?.grade) || '';
        if (!ctx.deps.classNews) fail('School announcements can’t be read on this server.');
        if (sessionLimited(`mcp-class-news:${ctx.docId}`, 6, 60_000, ctx.deps.now())) fail('That’s a lot of schools in a minute: wait a moment, then ask again.');
        const r = await ctx.deps.classNews(ctx.env, at.url);
        if (!r || r.unread) fail(`${at.name}’s site can’t be read just now: ${at.url}`);
        const words = text(a.find, 40);
        const items = (r.items || []).filter(it => (words ? `${it.title} ${it.line || ''}`.includes(words) : a.all || (forMe(it, grade) || (isSome(it) && !isNight(it) && !isRelay(it)))));
        const n = Math.min(Math.max(Number(a.limit) || 12, 1), 60);
        return {
          school: at.name,
          ...(grade ? { grade: GRADES[grade] } : {}),
          found: items.length,
          of: (r.items || []).length,
          announcements: items.slice(0, n).map(it => ({ date: it.date, title: cleanTitle(it.title), ...(it.line ? { says: it.line } : {}), ...(it.act ? { todo: it.act } : {}), ...(it.by ? { by: it.by } : {}), ...(it.unit || it.kind ? { office: it.unit || it.kind } : {}), ...(isSome(it) ? { signUp: true } : {}), url: it.url })),
          ...(items.length ? {} : { note: (r.items || []).length ? 'None match: try all: true.' : 'The school’s site lists none that can be read.' }),
          site: at.url,
          link: 'https://orbit.jaypengx.com/class/#news'
        };
      }
    }
  );
  return klass;
}
