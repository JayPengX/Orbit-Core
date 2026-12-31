// ---- Orbit Beats (音樂) --------------------------------------------------------------
import { dayOf, text, rid, obj, fail, schema, S, RO, RW, DEL } from './common.js';

export function beatsTools({ view, edit }) {
  // (Orbit-Beats lib/songsync.mjs: songs { id: { n, t, u, r, i } | { g } }, lists { id: { n, s, t, u } | { g } }, the later change winning.)
  const liveOf = col => Object.entries(obj(col)).filter(([, e]) => e && !Number.isFinite(e.g));
  const beatsSong = (id, e) => ({ id, name: e.n, ...(e.i?.style ? { style: e.i.style } : {}), ...(e.i?.bpm ? { bpm: e.i.bpm } : {}), ...(e.i?.seconds ? { seconds: Math.round(e.i.seconds) } : {}) });
  const songsIn = (v, ids) => (ids || []).filter(id => obj(v.songs)[id] && !Number.isFinite(v.songs[id].g));
  const beats = [
    {
      name: 'beats_library',
      title: 'Orbit Beats: songs and playlists',
      description: 'Orbit Beats (音樂): the songs kept in its 資料庫 (made on the app’s instruments) and the playlists (清單) with their songs, plus the rhythm game’s level and bests.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'beats', v => {
          const songs = liveOf(v.songs).sort((x, y) => (y[1].t || 0) - (x[1].t || 0)).map(([id, e]) => beatsSong(id, e));
          const name = id => obj(v.songs)[id]?.n || id;
          // (A best's key is the song's own id without its source, then the level: 158887401:all:punk:hard. One of a
          // song made its own way, a remix, holds its title: it's still told by name when it isn't kept.)
          const LEVEL = { easy: '簡單', normal: '普通', hard: '困難', expert: '專家' };
          const bestOf = ([k, b]) => {
            const parts = k.split(':');
            const level = parts.pop();
            const id = Object.keys(obj(v.songs)).find(x => x.endsWith(`:${parts.join(':')}`) || x === parts.join(':'));
            return { song: id ? name(id) : b?.title || parts.join(':'), level: LEVEL[level] || level, score: b?.score, grade: b?.grade, ...(b?.full ? { fullCombo: true } : {}), combo: b?.combo, ...(b?.at ? { on: dayOf(b.at) } : {}) };
          };
          return { songs, lists: liveOf(v.lists).map(([id, l]) => ({ id, name: l.n, songs: songsIn(v, l.s).map(s => ({ id: s, name: name(s) })) })), game: v.game ? { level: LEVEL[v.game.level] || v.game.level, plays: v.game.plays, bests: Object.entries(obj(v.game.bests)).map(bestOf) } : null };
        })
    },
    {
      name: 'beats_list_save',
      title: 'Orbit Beats: make or change a playlist',
      description: 'Make a playlist (清單) in Orbit Beats (no id: a new one), or change one (its id): its name and its songs in order (song ids from beats_library; the list given replaces the old order).',
      inputSchema: schema({ id: S('The playlist’s id (leave out for a new one)'), name: S('Name, ≤40 characters'), songs: { type: 'array', items: { type: 'string' }, description: 'Song ids, in order' } }),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          v.lists = obj(v.lists);
          const had = a.id ? v.lists[a.id] : null;
          if (a.id && (!had || Number.isFinite(had.g))) fail(`No playlist ${a.id}.`);
          const s = a.songs ? a.songs.map(String) : had?.s || [];
          const bad = s.filter(id => !songsIn(v, [id]).length);
          if (bad.length) fail(`Not songs in the library: ${bad.join(', ')}.`);
          const id = a.id || rid('l', 10);
          const name = a.name != null ? text(a.name, 40) || fail('name can’t be empty.') : had?.n || fail('name is needed for a new playlist.');
          v.lists[id] = { n: name, s: s.slice(0, 500), t: had?.t || now, u: now };
          return { value: v, result: { playlist: { id, name, songs: s.length } } };
        })
    },
    {
      name: 'beats_list_delete',
      title: 'Orbit Beats: remove a playlist',
      description: 'Remove a playlist from Orbit Beats by id (its songs stay in the library).',
      inputSchema: schema({ id: S('The playlist’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const l = obj(v.lists)[a.id];
          if (!l || Number.isFinite(l.g)) fail(`No playlist ${a.id}.`);
          v.lists[a.id] = { g: now };
          return { value: v, result: { removed: l.n } };
        })
    },
    {
      name: 'beats_song_rename',
      title: 'Orbit Beats: rename a song',
      description: 'Rename a song in Orbit Beats’ library by its id.',
      inputSchema: schema({ id: S('The song’s id'), name: S('New name, ≤80 characters') }, ['id', 'name']),
      annotations: RW,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const e = obj(v.songs)[a.id];
          if (!e || Number.isFinite(e.g)) fail(`No song ${a.id}.`);
          v.songs[a.id] = { ...e, n: text(a.name, 80) || fail('name can’t be empty.'), u: now };
          return { value: v, result: { song: beatsSong(a.id, v.songs[a.id]) } };
        })
    },
    {
      name: 'beats_song_delete',
      title: 'Orbit Beats: remove a song',
      description: 'Remove a song from Orbit Beats’ library (and every playlist) by its id. Confirm with the person first.',
      inputSchema: schema({ id: S('The song’s id') }, ['id']),
      annotations: DEL,
      run: (a, ctx) =>
        edit(ctx, 'beats', (v, now) => {
          const e = obj(v.songs)[a.id];
          if (!e || Number.isFinite(e.g)) fail(`No song ${a.id}.`);
          v.songs[a.id] = { g: now };
          for (const [id, l] of liveOf(v.lists)) if ((l.s || []).includes(a.id)) v.lists[id] = { ...l, s: l.s.filter(x => x !== a.id), u: now };
          return { value: v, result: { removed: e.n } };
        })
    }
  ];
  return beats;
}
