/* Carnet du duo et défi de la semaine (Livrable 5).
   Carnet : tout ce que deux joueurs ont vécu ensemble, calculé à partir des vraies parties (rien n'est inventé).
   Chacun des deux peut retirer un souvenir : il disparaît pour les deux ; seul celui qui l'a retiré peut le remettre. */
import { q, one, all } from './db.js';
import { MODE, isAdult, itemOf } from '../shared/content.js';
import { duoLevel, weekOf } from '../shared/profile.js';
import { isBlocked, track } from './intel.js';

const now = () => Date.now();
const pairOf = (a, b) => [a, b].sort().join(':');
const NO_MOMENT = new Set(['rps', 'guessnum']); // un coup de duel n'est pas un souvenir

// manches jouées dans une partie, quel que soit le moteur
function roundsOf(g) {
  const st = g.state || {};
  if (Array.isArray(st.results)) return st.results.length;
  if (Array.isArray(st.history)) return st.history.length;
  if (g.status === 'done') return Array.isArray(g.qs) ? g.qs.length : 1;
  return 0;
}
const scoreOf = (g, uid) => Number(g.state?.score?.per?.[uid] ?? 0) || 0;

export async function duoRoutes(ctx) {
  const { method, path, b, u, json, fail, str, res } = ctx;
  let mm;

  // carnet du duo
  if (method === 'GET' && (mm = path.match(/^\/duo\/([a-z0-9_.]{3,20})$/))) {
    const o = await one(`select id, prenom, pseudo from nous_deux.users where lower(pseudo) = $1 and role <> 'admin' and banned_at is null`, [mm[1]]);
    if (!o || o.id === u.id || await isBlocked(u.id, o.id)) fail(404, 'Ce carnet n\'est pas disponible.');
    const games = await all(`select g.id, g.mode, g.status, g.qs, g.state, g.created_at, g.done_at from nous_deux.games g
      join nous_deux.players a on a.game_id = g.id and a.user_id = $1 join nous_deux.players b on b.game_id = g.id and b.user_id = $2
      order by g.created_at desc limit 200`, [u.id, o.id]);
    const pair = pairOf(u.id, o.id);
    const hidden = await all('select k, by_user from nous_deux.duo_hidden where pair = $1', [pair]);
    const hid = new Map(hidden.map(h => [h.k, h.by_user]));
    let xp = 0;
    const moments = [], answers = [];
    for (const g of games) {
      const n = roundsOf(g); xp += n * (g.status === 'done' ? 2 : 1);
      const st = g.state || {};
      for (const x of st.results || []) {
        const per = x.per || {}, pts = (per[u.id] || 0) + (per[o.id] || 0);
        const k = `r:${g.id}:${x.r}`;
        const item = itemOf(g, x.item ?? (st.plan ? st.plan[x.r] : x.r));
        const qtext = (typeof item === 'string' ? item : item?.q) || st.tv?.[x.r]?.prompt || st.asks?.[x.r]?.q || st.fl?.[x.r]?.q || '';
        if (g.mode === 'q36' && x.answers) {
          const a = x.answers[u.id]?.text, c = x.answers[o.id]?.text;
          if (a && c) answers.push({ k, gameId: g.id, q: qtext, me: a, them: c, at: Number(g.done_at || g.created_at), hiddenBy: hid.get(k) || null });
        } else if (pts > 0 && !isAdult(g.mode) && !NO_MOMENT.has(g.mode) && qtext) moments.push({ k, gameId: g.id, mode: g.mode, title: MODE[g.mode]?.t, round: x.r + 1, q: qtext, points: pts, match: !!x.match, at: Number(g.done_at || g.created_at), hiddenBy: hid.get(k) || null });
      }
    }
    moments.sort((a, b) => b.points - a.points);
    const photos = await all(`select m.id, m.game_id, m.user_id, m.created_at, g.mode from nous_deux.media m join nous_deux.games g on g.id = m.game_id
      where m.deleted_at is null and m.game_id = any($1::text[]) order by m.created_at desc limit 60`, [games.map(g => g.id)]);
    const vis = x => !x.hiddenBy;
    const mine = x => ({ ...x, hiddenBy: x.hiddenBy ? (x.hiddenBy === u.id ? 'me' : 'them') : null });
    const results = await one(`select count(*) filter (where winner = $1)::int as me, count(*) filter (where winner = $2)::int as them, count(*) filter (where draw)::int as draws
      from nous_deux.results r where (winner in ($1, $2) and loser in ($1, $2)) or (draw and game_id = any($3::text[]))`, [u.id, o.id, games.map(g => g.id)]);
    return json(res, 200, {
      duo: { with: { pseudo: o.pseudo, prenom: o.prenom }, level: duoLevel(xp), games: games.length, done: games.filter(g => g.status === 'done').length, since: games.length ? Number(games[games.length - 1].created_at) : null, results },
      games: games.slice(0, 30).map(g => ({ id: g.id, mode: g.mode, title: MODE[g.mode]?.t || g.mode, status: g.status, at: Number(g.done_at || g.created_at), me: scoreOf(g, u.id), them: scoreOf(g, o.id), rounds: roundsOf(g) })),
      moments: moments.slice(0, 40).map(mine).filter(x => vis(x) || x.hiddenBy === 'me').slice(0, 8),
      answers: answers.map(mine).filter(x => vis(x) || x.hiddenBy === 'me').slice(0, 12),
      photos: photos.map(p => { const k = `m:${p.id}`; return { k, id: p.id, gameId: p.game_id, mine: p.user_id === u.id, at: Number(p.created_at), adult: isAdult(p.mode), hiddenBy: hid.has(k) ? (hid.get(k) === u.id ? 'me' : 'them') : null }; }).filter(x => !x.hiddenBy || x.hiddenBy === 'me'),
    });
  }

  // retirer / remettre un souvenir du carnet
  if (method === 'POST' && (mm = path.match(/^\/duo\/([a-z0-9_.]{3,20})\/(hide|show)$/))) {
    const o = await one(`select id from nous_deux.users where lower(pseudo) = $1`, [mm[1]]);
    if (!o || o.id === u.id) fail(404, 'Ce carnet n\'est pas disponible.');
    const k = str(b.k, 80, 'Le souvenir');
    if (!/^(r:[A-Za-z0-9_-]+:\d{1,3}|m:m_[A-Za-z0-9_-]{8,40})$/.test(k)) fail(400, 'Souvenir inconnu.');
    const gid = k.startsWith('r:') ? k.split(':')[1] : (await one('select game_id from nous_deux.media where id = $1', [k.slice(2)]))?.game_id;
    const both = gid && await one('select count(*)::int as n from nous_deux.players where game_id = $1 and user_id in ($2, $3)', [gid, u.id, o.id]);
    if (!both || both.n !== 2) fail(404, 'Souvenir introuvable.');
    const pair = pairOf(u.id, o.id);
    if (mm[2] === 'hide') await q('insert into nous_deux.duo_hidden (pair, k, by_user, at) values ($1, $2, $3, $4) on conflict do nothing', [pair, k, u.id, now()]);
    else {
      const h = await one('select by_user from nous_deux.duo_hidden where pair = $1 and k = $2', [pair, k]);
      if (h && h.by_user !== u.id) fail(403, 'Seule la personne qui a retiré ce souvenir peut le remettre.');
      await q('delete from nous_deux.duo_hidden where pair = $1 and k = $2', [pair, k]);
    }
    return json(res, 200, { ok: true });
  }

  // défi de la semaine
  if (method === 'GET' && path === '/me/weekly') return json(res, 200, { weekly: await weekly(u.id) });

  return false;
}

export async function weekly(uid, t = now()) {
  const w = weekOf(t), c = w.challenge;
  let got = 0;
  if (c.goal === 'wins') got = (await one('select count(*)::int as n from nous_deux.results where winner = $1 and mode = $2 and at >= $3 and at < $4', [uid, c.mode, w.start, w.end])).n;
  else if (c.goal === 'finish' || c.goal === 'play') {
    got = (await one(`select count(*)::int as n from nous_deux.games g join nous_deux.players p on p.game_id = g.id and p.user_id = $1
      where g.mode = $2 and ${c.goal === 'finish' ? `g.status = 'done' and g.done_at >= $3 and g.done_at < $4` : `p.joined_at >= $3 and p.joined_at < $4`}`, [uid, c.mode, w.start, w.end])).n;
  } else if (c.goal === 'score') {
    const rows = await all(`select g.state from nous_deux.games g join nous_deux.players p on p.game_id = g.id and p.user_id = $1
      where g.mode = $2 and g.created_at >= $3 and g.created_at < $4 limit 100`, [uid, c.mode, w.start - 86400000, w.end]);
    got = rows.reduce((m, r) => Math.max(m, Number(r.state?.score?.per?.[uid] || 0)), 0);
  }
  const done = got >= c.n;
  let at = null;
  if (done) {
    const id = 'weekly:' + w.key;
    const ins = await one('insert into nous_deux.user_trophies (user_id, trophy, at) values ($1, $2, $3) on conflict do nothing returning at', [uid, id, now()]);
    if (ins) await track('weekly_done', { userId: uid, mode: c.mode, id: `weekly:${w.key}:${uid}`, data: { week: w.key } });
    at = Number(ins?.at || (await one('select at from nous_deux.user_trophies where user_id = $1 and trophy = $2', [uid, id]))?.at);
  }
  const streak = (await all(`select trophy from nous_deux.user_trophies where user_id = $1 and trophy like 'weekly:%'`, [uid])).length;
  return { week: w.key, ends: w.end, mode: c.mode, title: MODE[c.mode]?.t, goal: c.goal, n: c.n, t: c.t, got: Math.min(got, c.n), raw: got, done, at, total: streak };
}
