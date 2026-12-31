// ---- Orbit Class (課表) --------------------------------------------------------------
import { DAY, dayOf, isDay, text, rid, fail, schema, S, N, B, RO, RW, DEL, WEEK } from './common.js';

export function classTools({ view, edit }) {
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
  // One day's periods, the swaps for that date applied.
  function dayLessons(v, day) {
    const wd = weekdayOf(day);
    const base = arr(v, 2)[wd] || [];
    const bells = arr(v, 3);
    const out = base.map(code => code || '');
    for (const s of arr(v, 11)) {
      if (!Array.isArray(s)) continue;
      const [da, pa, db, pb] = s;
      const other = (d, p) => (arr(v, 2)[weekdayOf(d)] || [])[p] || '';
      if (da === day && db) out[pa] = other(db, pb);
      if (db === day && da) out[pb] = other(da, pa);
    }
    return out.map((code, i) => ({ period: i + 1, subject: subjectName(v, code), ...(code ? { code } : {}), ...(bells[i] ? { time: `${bells[i][0]}–${bells[i][1]}` } : {}) }));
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

  const klass = [
    {
      name: 'class_timetable',
      title: 'Orbit Class: the timetable',
      description: 'Orbit Class (課表): one day’s lessons (a date, with that date’s 調課 swaps applied, default today in Taiwan) or the whole week, with bell times and the subjects (name, teacher, room). Periods count from 1 (第1節).',
      inputSchema: schema({ date: S('YYYY-MM-DD (default today)'), week: B('The whole week instead of one day') }),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'orbit', (v, now) => {
          if (!Array.isArray(v)) fail('Not a timetable this version knows.');
          const subjects = subjectsOf(v).map(s => ({ code: s[0], name: s[1], ...(s[2] ? { teacher: s[2] } : {}), ...(s[3] ? { room: s[3] } : {}) }));
          if (a.week) return { week: arr(v, 2).map((codes, wd) => ({ weekday: `星期${WEEK[wd]}`, lessons: (codes || []).map((c, i) => ({ period: i + 1, subject: subjectName(v, c) })) })).filter(d => d.lessons.some(l => l.subject)), subjects };
          const day = isDay(a.date) ? a.date : dayOf(now);
          return { date: day, weekday: `星期${WEEK[weekdayOf(day)]}`, lessons: dayLessons(v, day), subjects, ...(v[15] ? { school: v[15] } : {}) };
        })
    },
    {
      name: 'class_todos',
      title: 'Orbit Class: to-dos',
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
      title: 'Orbit Class: add a to-do',
      description: 'Add a to-do in Orbit Class: kind hw (作業), test (考試), bring (要帶), do (要做) or study (讀書); text up to 60 characters; the subject (name or code from class_timetable, optional) and the due day.',
      inputSchema: schema({ text: S('What it is, ≤60 characters'), kind: S('hw | test | bring | do | study', { enum: Object.keys(TODO_KINDS) }), subject: S('Subject name or code'), due: S('YYYY-MM-DD') }, ['text']),
      annotations: RW,
      run: (a, ctx) =>
        classEdit(ctx, (v, now) => {
          const t = text(a.text, 60) || fail('text is needed.');
          const kind = TODO_KINDS[a.kind] ? a.kind : 'hw';
          const due = a.due ? (isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.')) : '';
          const id = `${now.toString(36)}${rid('', 3)}`.slice(-10);
          const row = [id, kind, findSubject(v, a.subject), t, due, 0, 0, '', ''];
          arr(v, 14).push(row);
          return { value: v, result: { added: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_update',
      title: 'Orbit Class: change or finish a to-do',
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
          if (a.subject != null) row[2] = findSubject(v, a.subject);
          if (a.due != null) row[4] = a.due === '' ? '' : isDay(a.due) ? a.due : fail('due is YYYY-MM-DD.');
          return { value: v, result: { changed: shownTodo(v, row) } };
        })
    },
    {
      name: 'class_todo_delete',
      title: 'Orbit Class: remove a to-do',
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
      title: 'Orbit Class: add a countdown',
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
      title: 'Orbit Class: remove a countdown',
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
      title: 'Orbit Class: change a lesson in the weekly timetable',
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
  return klass;
}
