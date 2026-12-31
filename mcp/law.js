// ---- Orbit Law (法律) ----------------------------------------------------------------
import { dayOf, obj, fail, schema, S, B, RO, RW } from './common.js';

export function lawTools({ pub, view, edit }) {
  // (Orbit-Law: laws { pcode: day }, items { bill: day }, people { legislator id: day }, cc { 'code:name': day }, the newer `t` winning.)
  const LAW_KINDS = { law: 'laws', bill: 'items', legislator: 'people', councillor: 'cc' };
  const law = [
    {
      name: 'law_mine',
      title: 'Orbit Law: what is followed',
      description: 'Orbit Law (法律): what the person follows, by name: laws (name, 全國法規資料庫 pcode, last amended), bills (name and where it stands: 一讀, 委員會, 三讀…), legislators (name, party, district, how many bills), councillors, with the day each was followed, and their bookmarked articles (law and 條).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'law', async v => {
          const list = col => Object.entries(obj(v[col])).map(([id, day]) => ({ id, since: day }));
          const laws = list('laws').slice(0, 40);
          const marks = (v.marks || []).slice(0, 100).map(String);
          const codes = [...new Set([...laws.map(x => x.id), ...marks.map(m => m.split(':')[0])])].filter(c => /^[A-Z]\d{7}$/.test(c)).slice(0, 40);
          const [people, bills, ...lawDocs] = await Promise.all([
            list('people').length ? pub(ctx, 'lawData', 'ly/people.json') : null,
            list('items').length ? pub(ctx, 'lawData', 'bills/items.json') : null,
            ...codes.map(c => pub(ctx, 'lawData', `law/${c}.json`))
          ]);
          const lawName = new Map(codes.map((c, i) => [c, lawDocs[i] ? { n: String(lawDocs[i].n || ''), m: lawDocs[i].m } : null]));
          const person = new Map((people?.people || []).map(p => [String(p.id), p]));
          const bill = new Map((bills?.items || []).map(b => [String(b.k), b]));
          const STAGES = ['提案', '一讀', '委員會審查', '審查完畢', '黨團協商', '二讀', '三讀', '總統公布'];
          return {
            laws: laws.map(x => ({ ...x, name: lawName.get(x.id)?.n || null, ...(lawName.get(x.id)?.m ? { amended: lawName.get(x.id).m } : {}) })),
            bills: list('items').map(x => {
              const b = bill.get(x.id);
              return { ...x, name: b?.n || null, ...(b ? { stage: b.dropped ? '已撤回或屆期不續審' : STAGES[b.stage] || null, ...(b.held ? { held: true } : {}) } : {}) };
            }),
            legislators: list('people').map(x => {
              const p = person.get(x.id);
              return { ...x, name: p?.n || null, ...(p ? { party: p.party || '無黨籍', district: p.area || '', ...(p.counts ? { bills: p.counts.bills, cosigned: p.counts.cosign, votes: p.counts.votes } : {}) } : {}) };
            }),
            councillors: list('cc').map(x => ({ ...x, name: x.id.includes(':') ? x.id.slice(x.id.indexOf(':') + 1) : x.id })),
            bookmarks: marks.map(m => {
              const [c, key] = m.split(':');
              return { id: m, law: lawName.get(c)?.n || c, article: key ? `第 ${key.replace('-', ' 條之 ')} 條`.replace(/ 條之 (\d+) 條$/, ' 條之 $1') : null };
            }),
            ...(list('people').length && !people ? { note: 'Legislators’ names couldn’t be read just now.' } : {})
          };
        })
    },
    {
      name: 'law_follow',
      title: 'Orbit Law: follow or stop following',
      description: 'Follow (on: true) or stop following (on: false) in Orbit Law: a law by its 全國法規資料庫 pcode (e.g. A0030055 for 民法), a bill, a legislator or a councillor, by the exact id as law_mine shows it or as the app uses it. Don’t invent ids: to stop following, use one from law_mine.',
      inputSchema: schema({ kind: S('law | bill | legislator | councillor', { enum: Object.keys(LAW_KINDS) }), id: S('The exact id'), on: B('true to follow, false to stop') }, ['kind', 'id', 'on']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'law', (v, now) => {
          const col = LAW_KINDS[a.kind] || fail('kind is law, bill, legislator or councillor.');
          const id = String(a.id || '').trim().slice(0, 80);
          if (!id) fail('id is needed.');
          if (a.kind === 'law' && !/^[A-Z]\d{7}$/.test(id)) fail('A law’s pcode is a letter and 7 digits, e.g. A0030055.');
          v[col] = { ...obj(v[col]) };
          if (a.on) v[col][id] = dayOf(now);
          else if (id in v[col]) delete v[col][id];
          else fail(`Not following ${id}.`);
          v.t = now;
          return { value: v, result: { kind: a.kind, id, following: Boolean(a.on) } };
        })
    }
  ];
  return law;
}
