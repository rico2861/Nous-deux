/* Réseau de joueurs, sécurité entre joueurs (signaler, bloquer), profil progressif, niveaux et trophées,
   et centre d'intelligence de l'administration (statistiques réelles, dossiers, IA, rapports, contenu).
   Principe : toutes les données affichées viennent de la base ; rien n'est estimé ni inventé.
   Les données « produit » (parties, événements) et les données « personnelles » (réponses du profil)
   sont rangées à part ; l'administration (et elle seule) voit les deux, chaque consultation est journalisée. */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { askClaude, aiReady } from './ai.js';
import { sendMail, templates, mailReady } from './mail.js';
import { MODE, MODES, isAdult } from '../shared/content.js';
import { qkey, FIXED_KEYS } from '../shared/gen.js';
import { deleteObject } from './storage.js';
import { PROFILE_Q, profileQ, completion, SECTIONS, levelOf, xpOf, TROPHIES, GAME_CAT, REPORT_REASONS, GENDERS } from '../shared/profile.js';

const now = () => Date.now();
const DAY = 86400000;
const ONLINE_MS = 90000; // présence notée toutes les 20 s au plus ; l'écran interroge le serveur toutes les 4 à 15 s
const rid = () => crypto.randomBytes(9).toString('base64url');

/* ---------------- journal d'événements ----------------
   Chaque événement a un identifiant : envoyé deux fois, il n'est enregistré qu'une fois. */
export async function track(kind, { userId = null, mode = null, gameId = null, data = null, id = null, at = null } = {}) {
  try {
    await q('insert into nous_deux.events (id, kind, user_id, mode, game_id, data, at) values ($1, $2, $3, $4, $5, $6::jsonb, $7) on conflict (id) do nothing',
      [id || kind + ':' + rid(), kind, userId, mode, gameId, data ? JSON.stringify(data) : null, at || now()]);
  } catch (e) { console.error('[events]', e.message); } // la collecte ne doit jamais casser une action de jeu
}
// événements envoyés par l'écran (seulement ceux-ci)
const CLIENT_EVENTS = ['game_shown', 'catalog_view', 'game_open', 'rec_shown', 'rec_click', 'profile_view', 'network_view', 'client_error'];
// message d'erreur du navigateur sans données personnelles : adresses e-mail, nombres longs et codes de partie masqués
export const scrub = t => String(t || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<e-mail>').replace(/ND-[A-Z0-9]{5}/g, '<code>').replace(/\d{4,}/g, '<n>').replace(/\s+/g, ' ').slice(0, 200);

// relations de blocage dans les deux sens
export async function blockedIds(uid) {
  const rows = await all('select blocked_id as id from nous_deux.blocks where user_id = $1 union select user_id as id from nous_deux.blocks where blocked_id = $1', [uid]);
  return new Set(rows.map(r => r.id));
}
export async function isBlocked(a, b) {
  return !!(await one('select 1 from nous_deux.blocks where (user_id = $1 and blocked_id = $2) or (user_id = $2 and blocked_id = $1)', [a, b]));
}

/* ---------------- statistiques d'un joueur (réelles) ---------------- */
async function playerStats(uid) {
  const g = await one(`select count(*) filter (where g.started_at is not null)::int as started,
      count(*) filter (where g.status = 'done' and (coalesce(g.state->>'engine', '') <> 'live' or g.state->>'phase' = 'results'))::int as completed,
      count(distinct g.mode) filter (where g.status = 'done')::int as distinct_modes,
      count(*) filter (where g.next_id is not null)::int as rematches
    from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1`, [uid]);
  const partners = (await one(`select count(distinct p2.user_id)::int as n from nous_deux.players p1 join nous_deux.players p2 on p2.game_id = p1.game_id and p2.user_id <> p1.user_id where p1.user_id = $1`, [uid])).n;
  const dayRows = await all(`select distinct floor(g.created_at / 86400000)::bigint as d from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 and g.started_at is not null order by d`, [uid]);
  let streak = 0, run = 0, prev = null;
  for (const r of dayRows) { const d = Number(r.d); run = prev != null && d === prev + 1 ? run + 1 : 1; streak = Math.max(streak, run); prev = d; }
  const doors = (await one(`select count(*)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 and g.mode = 'q36' and g.state->>'phase' = 'results' and g.state->>'stopped' is null and coalesce(g.state->>'isShort', 'false') = 'false'`, [uid])).n;
  const photos = (await one('select count(*)::int as n from nous_deux.media where user_id = $1', [uid])).n;
  const profile = (await one('select count(*)::int as n from nous_deux.profile_answers where user_id = $1 and value is not null', [uid])).n;
  const classics = (await one(`select count(distinct g.mode)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 and g.status = 'done' and g.mode in ('ttt', 'c4', 'hang', 'rps')`, [uid])).n;
  const byMode = await all(`select g.mode, count(*)::int as n, count(*) filter (where g.status = 'done')::int as done from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 group by g.mode order by n desc`, [uid]);
  return { started: g.started, completed: g.completed, distinct: g.distinct_modes, rematches: g.rematches, partners, days: dayRows.length, streak, doors, photos, profile, classics, byMode };
}
// niveau + trophées ; un trophée nouvellement atteint est enregistré avec sa date réelle
async function progress(uid) {
  const s = await playerStats(uid);
  const lv = levelOf(xpOf(s));
  const have = new Map((await all('select trophy, at from nous_deux.user_trophies where user_id = $1', [uid])).map(r => [r.trophy, Number(r.at)]));
  const t = now();
  for (const tr of TROPHIES) if (tr.ok(s) && !have.has(tr.id)) { await q('insert into nous_deux.user_trophies (user_id, trophy, at) values ($1, $2, $3) on conflict do nothing', [uid, tr.id, t]); have.set(tr.id, t); await track('trophy', { userId: uid, data: { trophy: tr.id }, id: `trophy:${uid}:${tr.id}` }); }
  return { stats: s, level: lv, trophies: TROPHIES.map(tr => ({ id: tr.id, t: tr.t, d: tr.d, at: have.get(tr.id) || null })) };
}

/* ---------------- résultats : victoires, défaites, face-à-face (données réelles) ---------------- */
export async function resultsOf(uid) {
  const byMode = await all(`select mode, count(*) filter (where winner = $1)::int as win, count(*) filter (where loser = $1)::int as loss,
      count(*) filter (where draw and game_id in (select game_id from nous_deux.players where user_id = $1))::int as draw
    from nous_deux.results where winner = $1 or loser = $1 or (draw and game_id in (select game_id from nous_deux.players where user_id = $1)) group by mode order by win desc`, [uid]);
  const vs = await all(`select o.pseudo, o.prenom, count(*) filter (where r.winner = $1)::int as win, count(*) filter (where r.loser = $1)::int as loss
    from nous_deux.results r join nous_deux.users o on o.id = case when r.winner = $1 then r.loser else r.winner end
    where (r.winner = $1 or r.loser = $1) and o.banned_at is null group by o.pseudo, o.prenom order by count(*) desc limit 20`, [uid]);
  const total = byMode.reduce((t, x) => ({ win: t.win + x.win, loss: t.loss + x.loss, draw: t.draw + x.draw }), { win: 0, loss: 0, draw: 0 });
  return { total, byMode: byMode.filter(x => MODE[x.mode]), vs };
}
async function headToHead(a, b) {
  const r = await one(`select count(*) filter (where winner = $1)::int as win, count(*) filter (where winner = $2)::int as loss from nous_deux.results where (winner = $1 and loser = $2) or (winner = $2 and loser = $1)`, [a, b]);
  return { win: r.win, loss: r.loss };
}

/* ---------------- routes des joueurs ---------------- */
export async function userRoutes(ctx) {
  const { method, path, b, u, json, fail, str, limit, url, notify } = ctx;
  let mm;

  // événements de l'écran (catalogue affiché, jeu consulté, recommandation vue ou suivie)
  if (method === 'POST' && path === '/events') {
    await limit('events:' + u.id, 240, 60);
    const list = Array.isArray(b.events) ? b.events.slice(0, 40) : [];
    for (const e of list) {
      if (!CLIENT_EVENTS.includes(e.kind)) continue;
      const mode = e.mode && MODE[e.mode] ? e.mode : null;
      const id = typeof e.id === 'string' && /^[A-Za-z0-9:_-]{8,80}$/.test(e.id) ? 'c:' + e.id : null;
      if (e.kind === 'client_error') { const d = e.data || {}; await track('client_error', { id, data: { msg: scrub(d.msg), where: scrub(d.where).slice(0, 80), page: String(d.page || '').replace(/\/(partie|joueurs|admin\/utilisateurs|admin\/parties)\/[^/]+/, '/$1/…').slice(0, 60) } }); continue; }
      await track(e.kind, { userId: u.id, mode, id, data: e.data && typeof e.data === 'object' ? { src: String(e.data.src || '').slice(0, 30) } : null });
    }
    return json(res(ctx), 200, { ok: true });
  }

  // réseau : joueurs en ligne et tous les joueurs (sans les comptes bloqués dans un sens ou l'autre)
  if (method === 'GET' && path === '/network') {
    const block = await blockedIds(u.id);
    const filter = url.searchParams.get('f') || 'online', gender = url.searchParams.get('g');
    const t = now();
    const rows = await all(`select u.id, u.prenom, u.pseudo, u.gender, u.city, u.seen_at, u.created_at,
        (select count(*)::int from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = u.id and g.status = 'done') as done
      from nous_deux.users u where u.role <> 'admin' and u.banned_at is null and u.id <> $1
        and ($2::boolean is false or u.seen_at > $3) and ($4::text is null or u.gender = $4)
      order by u.seen_at desc limit 120`, [u.id, filter === 'online', t - ONLINE_MS, GENDERS[gender] ? gender : null]);
    const online = (await one(`select count(*)::int as n from nous_deux.users where role <> 'admin' and banned_at is null and seen_at > $1`, [t - ONLINE_MS])).n; // toi compris
    await track('network_view', { userId: u.id });
    return json(res(ctx), 200, { online, players: rows.filter(r => !block.has(r.id)).map(r => ({ pseudo: r.pseudo, prenom: r.prenom, gender: r.gender || null, city: r.city || '', online: t - Number(r.seen_at) < ONLINE_MS, seenAt: Number(r.seen_at) || null, done: r.done, since: Number(r.created_at) })) });
  }

  // profil public d'un joueur (introuvable s'il y a un blocage)
  if (method === 'GET' && (mm = path.match(/^\/users\/([a-z0-9_.]{3,20})$/)) && mm[1] !== 'search') {
    const o = await one(`select id, prenom, pseudo, gender, city, seen_at, created_at from nous_deux.users where lower(pseudo) = $1 and role <> 'admin' and banned_at is null`, [mm[1]]);
    if (!o || (o.id !== u.id && await isBlocked(u.id, o.id))) fail(404, 'Ce profil n\'est pas disponible.');
    const pr = await progress(o.id);
    const common = o.id === u.id ? 0 : (await one('select count(*)::int as n from nous_deux.players a join nous_deux.players b on b.game_id = a.game_id where a.user_id = $1 and b.user_id = $2', [u.id, o.id])).n;
    const iBlocked = !!(await one('select 1 from nous_deux.blocks where user_id = $1 and blocked_id = $2', [u.id, o.id]));
    return json(res(ctx), 200, { user: {
      pseudo: o.pseudo, prenom: o.prenom, gender: o.gender || null, city: o.city || '', since: Number(o.created_at), online: now() - Number(o.seen_at) < ONLINE_MS, seenAt: Number(o.seen_at) || null, me: o.id === u.id,
      level: pr.level, trophies: pr.trophies.filter(x => x.at), results: (await resultsOf(o.id)).total, h2h: o.id === u.id ? null : await headToHead(u.id, o.id), played: pr.stats.started, completed: pr.stats.completed, favorites: pr.stats.byMode.filter(x => MODE[x.mode] && !isAdult(x.mode)).slice(0, 3).map(x => ({ mode: x.mode, n: x.n })), common, iBlocked,
    } });
  }

  // signaler un joueur
  if (method === 'POST' && (mm = path.match(/^\/users\/([a-z0-9_.]{3,20})\/report$/))) {
    await limit('report:' + u.id, 10, 3600, 'Tu as envoyé beaucoup de signalements. Réessaie plus tard.');
    const o = await one(`select id from nous_deux.users where lower(pseudo) = $1 and role <> 'admin'`, [mm[1]]);
    if (!o || o.id === u.id) fail(404, 'Joueur introuvable.');
    if (!REPORT_REASONS[b.reason]) fail(400, 'Choisis un motif.');
    const details = str(b.details, 500, 'Le détail', false);
    if (await one(`select 1 from nous_deux.reports where from_user = $1 and to_user = $2 and status = 'open'`, [u.id, o.id])) fail(409, 'Tu as déjà signalé ce joueur : l\'équipe va regarder.');
    const r = await one('insert into nous_deux.reports (from_user, to_user, reason, details, game_id, created_at) values ($1, $2, $3, $4, $5, $6) returning id', [u.id, o.id, b.reason, details || null, typeof b.gameId === 'string' ? b.gameId.slice(0, 12) : null, now()]);
    await track('report', { userId: u.id, data: { reason: b.reason }, id: 'report:' + r.id });
    if (b.block === true) await q('insert into nous_deux.blocks (user_id, blocked_id, created_at) values ($1, $2, $3) on conflict do nothing', [u.id, o.id, now()]);
    return json(res(ctx), 200, { ok: true, blocked: b.block === true });
  }
  // bloquer / débloquer
  if (method === 'POST' && (mm = path.match(/^\/users\/([a-z0-9_.]{3,20})\/(block|unblock)$/))) {
    const o = await one(`select id from nous_deux.users where lower(pseudo) = $1 and role <> 'admin'`, [mm[1]]);
    if (!o || o.id === u.id) fail(404, 'Joueur introuvable.');
    if (mm[2] === 'block') {
      await q('insert into nous_deux.blocks (user_id, blocked_id, created_at) values ($1, $2, $3) on conflict do nothing', [u.id, o.id, now()]);
      await q(`update nous_deux.invites set status = 'declined', answered_at = $3 where status = 'pending' and ((from_user = $1 and to_user = $2) or (from_user = $2 and to_user = $1))`, [u.id, o.id, now()]);
      await track('block', { userId: u.id });
    } else await q('delete from nous_deux.blocks where user_id = $1 and blocked_id = $2', [u.id, o.id]);
    return json(res(ctx), 200, { ok: true, blocked: mm[2] === 'block' });
  }
  if (method === 'GET' && path === '/blocks') {
    const rows = await all('select u.pseudo, u.prenom, b.created_at from nous_deux.blocks b join nous_deux.users u on u.id = b.blocked_id where b.user_id = $1 order by b.created_at desc', [u.id]);
    return json(res(ctx), 200, { blocks: rows.map(r => ({ pseudo: r.pseudo, prenom: r.prenom, at: Number(r.created_at) })) });
  }

  // mon profil progressif, mes réglages de confidentialité, mon niveau et mes trophées
  if (method === 'GET' && path === '/me/profile') {
    const ans = await answersOf(u.id);
    const pr = await progress(u.id);
    const log = await all('select key, value, at from nous_deux.profile_log where user_id = $1 order by at desc limit 40', [u.id]);
    return json(res(ctx), 200, { questions: PROFILE_Q, sections: SECTIONS, answers: ans, completion: completion(ans), level: pr.level, trophies: pr.trophies, history: log.map(r => ({ key: r.key, value: r.value, at: Number(r.at) })),
      settings: { gender: u.gender || null, consentPerso: u.consentPerso !== false, consentAdmin: !!u.consentAdmin, profilePrompts: u.profilePrompts !== false } });
  }
  if (method === 'POST' && path === '/me/profile') {
    // répondre, modifier, passer ou effacer une réponse
    const qd = profileQ(b.key); if (!qd) fail(400, 'Question inconnue.');
    let value = null;
    if (b.skip !== true && b.clear !== true) {
      value = str(b.value, 200, 'La réponse');
      if (!qd.text && !qd.options.includes(value)) fail(400, 'Choisis une des réponses proposées.');
    }
    if (b.clear === true) await q('delete from nous_deux.profile_answers where user_id = $1 and key = $2', [u.id, qd.key]);
    else await q(`insert into nous_deux.profile_answers (user_id, key, value, skipped, at) values ($1, $2, $3, $4, $5)
      on conflict (user_id, key) do update set value = excluded.value, skipped = excluded.skipped, at = excluded.at`, [u.id, qd.key, value, b.skip === true, now()]);
    await q('insert into nous_deux.profile_log (user_id, key, value, at) values ($1, $2, $3, $4)', [u.id, qd.key, b.clear ? '(effacée)' : b.skip ? '(passée)' : value, now()]);
    await track(b.skip ? 'profile_skip' : b.clear ? 'profile_clear' : 'profile_answer', { userId: u.id, data: { key: qd.key } });
    const ans = await answersOf(u.id);
    return json(res(ctx), 200, { answers: ans, completion: completion(ans) });
  }
  if (method === 'POST' && path === '/me/settings') {
    const sets = [], vals = [u.id];
    const add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if ('gender' in b) add('gender', GENDERS[b.gender] ? b.gender : null);
    for (const [k, col] of [['consentPerso', 'consent_perso'], ['consentAdmin', 'consent_admin'], ['profilePrompts', 'profile_prompts']]) if (typeof b[k] === 'boolean') add(col, b[k]);
    if (sets.length) await q(`update nous_deux.users set ${sets.join(', ')} where id = $1`, vals);
    if (b.consentAdmin === false || b.consentPerso === false) await track('consent_change', { userId: u.id, data: { consentAdmin: b.consentAdmin, consentPerso: b.consentPerso } });
    return json(res(ctx), 200, { ok: true });
  }
  // effacer tout mon profil déclaré
  if (method === 'POST' && path === '/me/profile/erase') {
    await q('delete from nous_deux.profile_answers where user_id = $1', [u.id]);
    await q('delete from nous_deux.profile_log where user_id = $1', [u.id]);
    await track('profile_erase', { userId: u.id });
    return json(res(ctx), 200, { ok: true });
  }
  // une question facultative après une partie (jamais plus d'une toutes les 12 heures, jamais après un refus récent)
  if (method === 'GET' && path === '/me/next-question') {
    if (u.profilePrompts === false) return json(res(ctx), 200, { question: null });
    const recent = await one(`select 1 from nous_deux.events where user_id = $1 and kind in ('profile_prompt', 'profile_skip') and at > $2 limit 1`, [u.id, now() - 12 * 3600000]);
    if (recent) return json(res(ctx), 200, { question: null });
    const mode = url.searchParams.get('mode'), cat = GAME_CAT[mode];
    const done = new Set((await all('select key from nous_deux.profile_answers where user_id = $1', [u.id])).map(r => r.key));
    const cand = PROFILE_Q.filter(x => !done.has(x.key) && (x.after.includes(cat) || x.after.includes('*')));
    const pick = cand.find(x => x.after.includes(cat)) || cand[0];
    if (!pick) return json(res(ctx), 200, { question: null });
    await track('profile_prompt', { userId: u.id, mode, data: { key: pick.key } });
    return json(res(ctx), 200, { question: { ...pick, why: pick.after.includes(cat) ? pick.why : 'Pour mieux te connaître, si tu veux.' }, completion: completion(await answersOf(u.id)) });
  }

  if (method === 'GET' && path === '/me/results') return json(res(ctx), 200, await resultsOf(u.id));
  // face-à-face entre les joueurs d'une partie : toutes leurs manches et parties décidées, ce jeu et tous les jeux
  if (method === 'GET' && (mm = path.match(/^\/games\/(ND-[A-Z0-9]{5})\/h2h$/))) {
    const g = await one('select mode from nous_deux.games where id = $1', [mm[1]]);
    const pl = await all('select user_id from nous_deux.players where game_id = $1 order by joined_at', [mm[1]]);
    if (!g || (!pl.some(p => p.user_id === u.id) && u.role !== 'admin')) fail(403, 'Tu ne fais pas partie de cette partie.');
    if (pl.length !== 2) return json(res(ctx), 200, { h2h: null });
    const [a, b2] = pl.map(p => p.user_id);
    const all2 = await headToHead(a, b2);
    const r2 = await one(`select count(*) filter (where winner = $1)::int as win, count(*) filter (where winner = $2)::int as loss, count(*) filter (where draw)::int as draw from nous_deux.results where mode = $3 and ((winner = $1 and loser = $2) or (winner = $2 and loser = $1) or (draw and game_id in (select game_id from nous_deux.players where user_id = $1 intersect select game_id from nous_deux.players where user_id = $2)))`, [a, b2, g.mode]);
    const thisGame = await all('select round, winner, draw, detail, at from nous_deux.results where game_id = $1 order by at', [mm[1]]);
    return json(res(ctx), 200, { h2h: { players: [a, b2], all: [all2.win, all2.loss], mode: [r2.win, r2.loss, r2.draw], rounds: thisGame.map(x => ({ round: x.round, winner: x.winner, draw: x.draw, at: Number(x.at), detail: x.detail })) } });
  }
  // recommandations personnelles, toutes justifiées par une donnée réelle
  if (method === 'GET' && path === '/recommendations') return json(res(ctx), 200, { recs: await recommend(u) });

  // avis sur une partie terminée
  if (method === 'POST' && (mm = path.match(/^\/games\/(ND-[A-Z0-9]{5})\/feedback$/))) {
    const g = await one(`select g.mode, g.status from nous_deux.games g join nous_deux.players p on p.game_id = g.id and p.user_id = $2 where g.id = $1`, [mm[1], u.id]);
    if (!g) fail(403, 'Tu ne fais pas partie de cette partie.');
    if (typeof b.liked !== 'boolean') fail(400, 'Tu as aimé, ou pas ?');
    await q(`insert into nous_deux.feedback (game_id, user_id, mode, liked, comment, at) values ($1, $2, $3, $4, $5, $6)
      on conflict (game_id, user_id) do update set liked = excluded.liked, comment = excluded.comment, at = excluded.at`, [mm[1], u.id, g.mode, b.liked, str(b.comment, 300, 'Le commentaire', false) || null, now()]);
    await track('feedback', { userId: u.id, mode: g.mode, gameId: mm[1], data: { liked: b.liked }, id: `feedback:${mm[1]}:${u.id}` });
    return json(res(ctx), 200, { ok: true });
  }
  return false;
}
const res = ctx => ctx.res;

async function answersOf(uid) {
  const rows = await all('select key, value, skipped, at from nous_deux.profile_answers where user_id = $1', [uid]);
  return Object.fromEntries(rows.map(r => [r.key, { value: r.value, skipped: r.skipped, at: Number(r.at) }]));
}

async function recommend(u) {
  const played = await all(`select g.mode, count(*)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 group by g.mode order by n desc`, [u.id]);
  const ok = m => MODE[m] && !MODE[m].retired && m !== 'open' && (!isAdult(m) || u.adultAt);
  const seen = new Set(played.map(x => x.mode));
  const out = [], add = (mode, why) => { if (ok(mode) && !out.some(x => x.mode === mode) && out.length < 3) out.push({ mode, why }); };
  const ans = u.consentPerso !== false ? await answersOf(u.id) : {};
  const pref = k => ans[k]?.value;
  if (pref('conversation') === 'Profondes') { add(seen.has('q36') ? 'askme' : 'q36', 'Tu as dit préférer les discussions profondes.'); }
  if (pref('conversation') === 'Légères') add('who', 'Tu as dit préférer les conversations légères.');
  if (pref('defis') === 'Intellectuels') add(seen.has('riddle') ? 'guessnum' : 'riddle', 'Tu as dit aimer les défis intellectuels.');
  if (pref('defis') === 'Spontanés') add('tot', 'Tu as dit aimer les défis spontanés.');
  if (pref('duree') === '2 à 3 minutes') add('rps', 'Tu préfères les parties courtes.');
  if (played[0] && ok(played[0].mode)) {
    const cat = GAME_CAT[played[0].mode];
    const sib = Object.keys(GAME_CAT).find(m => GAME_CAT[m] === cat && !seen.has(m) && ok(m));
    if (sib) add(sib, `Tu joues souvent à ${MODE[played[0].mode].t} ; ${MODE[sib].t} est de la même famille et tu ne l'as jamais essayé.`);
  }
  // découverte : jeux jamais essayés, les plus terminés par les autres joueurs ces 30 derniers jours
  const pop = await all(`select g.mode, count(*)::int as n from nous_deux.games g where g.status = 'done' and g.done_at > $1 group by g.mode order by n desc`, [now() - 30 * DAY]);
  for (const r of pop) if (!seen.has(r.mode)) add(r.mode, `Tu ne l'as jamais essayé ; ${r.n} partie${r.n > 1 ? 's' : ''} terminée${r.n > 1 ? 's' : ''} sur Nous deux ces 30 derniers jours.`);
  for (const m of MODES.map(x => x.id)) if (!seen.has(m)) add(m, 'Tu ne l\'as jamais essayé.');
  return out;
}

/* ================= administration ================= */
const PERIODS = { 1: 'Aujourd\'hui', 7: '7 derniers jours', 30: '30 derniers jours', 90: '90 derniers jours', 0: 'Depuis le lancement' };

// performances réelles de chaque jeu sur une période (et la période précédente pour l'évolution)
export async function gameAnalytics(days) {
  const t = now(), from = days ? t - days * DAY : 0, prevFrom = days ? from - days * DAY : null;
  const done = `g.status = 'done' and (coalesce(g.state->>'engine', '') <> 'live' or g.state->>'phase' = 'results')`;
  const abandoned = `((g.status = 'play' and g.updated_at < ${t - DAY}) or (g.status = 'done' and g.state->>'engine' = 'live' and coalesce(g.state->>'phase', '') <> 'results'))`;
  const rows = await all(`select g.mode, count(*)::int as created, count(g.started_at)::int as started,
      count(*) filter (where ${done})::int as completed, count(*) filter (where ${abandoned})::int as abandoned,
      count(*) filter (where g.status = 'lobby')::int as waiting,
      avg(g.done_at - g.started_at) filter (where ${done} and g.started_at is not null) as avg_ms,
      count(*) filter (where g.next_id is not null)::int as rematched,
      max(g.updated_at) as last
    from nous_deux.games g where g.created_at >= $1 and g.mode <> 'open' group by g.mode`, [from]);
  const prev = days ? new Map((await all(`select mode, count(*)::int as n from nous_deux.games where created_at >= $1 and created_at < $2 group by mode`, [prevFrom, from])).map(r => [r.mode, r.n])) : new Map();
  const uniq = new Map((await all(`select g.mode, count(distinct p.user_id)::int as n from nous_deux.games g join nous_deux.players p on p.game_id = g.id where g.created_at >= $1 group by g.mode`, [from])).map(r => [r.mode, r.n]));
  const ev = await all(`select mode, kind, count(*)::int as n, count(distinct game_id)::int as games from nous_deux.events where at >= $1 and mode is not null group by mode, kind`, [from]);
  const evOf = (m, k, f = 'n') => ev.find(e => e.mode === m && e.kind === k)?.[f] || 0;
  const fb = new Map((await all(`select mode, count(*)::int as n, count(*) filter (where liked)::int as likes from nous_deux.feedback where at >= $1 group by mode`, [from])).map(r => [r.mode, r]));
  const lastEver = new Map((await all('select mode, max(updated_at) as last from nous_deux.games group by mode')).map(r => [r.mode, Number(r.last)]));
  const total = rows.reduce((s, r) => s + r.created, 0) || 1;
  const list = MODES.filter(m => m.id !== 'open').map(m => {
    const r = rows.find(x => x.mode === m.id) || { created: 0, started: 0, completed: 0, abandoned: 0, waiting: 0, avg_ms: null, rematched: 0 };
    const f = fb.get(m.id);
    const errors = evOf(m.id, 'error');
    const x = {
      mode: m.id, title: m.t, cat: GAME_CAT[m.id] || '—', adult: isAdult(m.id),
      created: r.created, started: r.started, completed: r.completed, abandoned: r.abandoned, waiting: r.waiting,
      players: uniq.get(m.id) || 0, prev: days ? prev.get(m.id) || 0 : null,
      completion: r.started ? r.completed / r.started : null, abandonRate: r.started ? r.abandoned / r.started : null,
      replay: r.completed ? r.rematched / r.completed : null, avgMs: r.avg_ms != null ? Math.round(Number(r.avg_ms)) : null,
      last: lastEver.get(m.id) || null, likes: f?.likes || 0, votes: f?.n || 0, errors,
      funnel: { shown: evOf(m.id, 'game_shown'), opened: evOf(m.id, 'game_open'), selected: r.created, started: r.started, first: evOf(m.id, 'first_action', 'games'), completed: r.completed, rematched: r.rematched },
      recShown: evOf(m.id, 'rec_shown'), recClicked: evOf(m.id, 'rec_click'),
    };
    x.health = health(x, total);
    return x;
  });
  return { days, label: PERIODS[days] ?? `${days} jours`, from, games: list };
}
/* Score de santé (0 à 100) : popularité 30 %, complétion 30 %, rejouabilité 15 %, satisfaction 15 %, stabilité 10 %.
   Sans assez de données (moins de 5 parties commencées), pas de score : on ne juge pas un jeu sur trois parties. */
function health(x, total) {
  if (x.started < 5) return { score: null, reason: 'Pas assez de parties pour juger (moins de 5 commencées).' };
  const pop = Math.min(1, (x.created / total) * 23 / 2); // un jeu joué deux fois plus que la moyenne = plein score
  const sat = x.votes >= 3 ? x.likes / x.votes : 0.5;
  const stab = 1 - Math.min(1, x.errors / Math.max(1, x.started));
  const s = 30 * pop + 30 * (x.completion ?? 0) + 15 * Math.min(1, (x.replay ?? 0) * 2) + 15 * sat + 10 * stab;
  return { score: Math.round(s), parts: { popularite: Math.round(100 * pop), completion: Math.round(100 * (x.completion ?? 0)), rejouabilite: Math.round(100 * Math.min(1, (x.replay ?? 0) * 2)), satisfaction: x.votes >= 3 ? Math.round(100 * sat) : null, stabilite: Math.round(100 * stab) } };
}

async function modSummary() {
  const open = (await one(`select count(*)::int as n from nous_deux.reports where status = 'open'`)).n;
  const top = await all(`select o.pseudo, count(*)::int as n from nous_deux.reports r join nous_deux.users o on o.id = r.to_user where r.created_at > $1 group by o.pseudo order by n desc limit 5`, [now() - 30 * DAY]);
  const blocks = (await one('select count(*)::int as n from nous_deux.blocks where created_at > $1', [now() - 30 * DAY])).n;
  return { signalements_ouverts: open, plus_signales_30j: top, blocages_30j: blocks };
}

/* Tâche quotidienne (Vercel Cron) : l'intelligence travaille seule chaque matin.
   Rapport du jour (et de la semaine le lundi, du mois le 1er), briefing par e-mail à l'admin, conservation des données. */
export async function dailyJob(adminEmailAddr) {
  const t = new Date();
  const daily = await report('daily', null, true);
  if (t.getUTCDay() === 1) await report('weekly', null, true);
  if (t.getUTCDate() === 1) await report('monthly', null, true);
  // conservation : les événements de plus de 13 mois sont effacés (les statistiques des parties restent)
  await q('delete from nous_deux.events where at < $1', [now() - 395 * DAY]);
  // photos des parties terminées depuis plus de 90 jours : effacées du stockage R2 (vie privée, coût)
  const purged = await purgeMedia(90);
  // questions fixes autrefois marquées « vues » : nettoyage
  await q('delete from nous_deux.seen_q where k = any($1::text[])', [FIXED_KEYS]);
  let mailed = false;
  if (adminEmailAddr && mailReady()) { try { mailed = !!(await sendMail(adminEmailAddr, templates.briefing(daily))); } catch (e) { console.error('[briefing]', e.message); } }
  await track('cron_daily', { data: { mailed, purged } });
  return { ok: true, report: daily.key, mailed, purged };
}

// efface du stockage les photos des parties terminées (ou abandonnées) depuis plus de `days` jours
export async function purgeMedia(days = 90, max = 500) {
  const before = now() - days * DAY;
  const rows = await all(`select m.id, m.key from nous_deux.media m join nous_deux.games g on g.id = m.game_id
    where m.deleted_at is null and coalesce(g.done_at, g.updated_at, g.created_at) < $1 and (g.status = 'done' or g.updated_at < $1) limit $2`, [before, max]);
  let n = 0;
  for (const r of rows) {
    try { await deleteObject(r.key); } catch (e) { console.error('[purge]', e.message); continue; }
    await q('update nous_deux.media set deleted_at = $2 where id = $1', [r.id, now()]); n++;
  }
  if (n) await track('media_purge', { data: { n, days } });
  return n;
}

// statistiques de victoires pour l'administration : qui gagne le plus, matchs par jeu, derniers résultats
async function resultStats(days) {
  const from = days ? now() - days * DAY : 0;
  const top = await all(`select u.id, u.pseudo, u.prenom, count(*) filter (where r.winner = u.id)::int as win, count(*) filter (where r.loser = u.id)::int as loss
    from nous_deux.results r join nous_deux.users u on u.id = r.winner or u.id = r.loser where r.at >= $1 group by u.id, u.pseudo, u.prenom order by win desc, loss asc limit 10`, [from]);
  const byMode = await all(`select mode, count(*)::int as n, count(*) filter (where draw)::int as draws from nous_deux.results where at >= $1 group by mode order by n desc`, [from]);
  const recent = await all(`select r.mode, r.round, r.draw, r.at, r.game_id, w.pseudo as winner, l.pseudo as loser from nous_deux.results r left join nous_deux.users w on w.id = r.winner left join nous_deux.users l on l.id = r.loser order by r.at desc limit 15`);
  return { top: top.map(x => ({ id: x.id, pseudo: x.pseudo, prenom: x.prenom, win: x.win, loss: x.loss })), byMode: byMode.filter(x => MODE[x.mode]).map(x => ({ mode: x.mode, title: MODE[x.mode].t, n: x.n, draws: x.draws })), recent: recent.map(x => ({ mode: x.mode, title: MODE[x.mode]?.t, round: x.round, draw: x.draw, at: Number(x.at), gameId: x.game_id, winner: x.winner, loser: x.loser })) };
}

export async function overview() {
  const t = now(), dayStart = t - DAY;
  const n = async (sql, p = []) => (await one(sql, p)).n;
  const o = {
    users: await n(`select count(*)::int as n from nous_deux.users where role <> 'admin'`),
    newUsers7: await n(`select count(*)::int as n from nous_deux.users where role <> 'admin' and created_at > $1`, [t - 7 * DAY]),
    online: await n(`select count(*)::int as n from nous_deux.users where role <> 'admin' and seen_at > $1`, [t - ONLINE_MS]),
    active1: await n(`select count(distinct p.user_id)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where g.updated_at > $1`, [dayStart]),
    active7: await n(`select count(distinct p.user_id)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where g.updated_at > $1`, [t - 7 * DAY]),
    active30: await n(`select count(distinct p.user_id)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where g.updated_at > $1`, [t - 30 * DAY]),
    playing: await n(`select count(*)::int as n from nous_deux.games where status = 'play' and updated_at > $1`, [t - 30 * 60000]),
    today: await n(`select count(*)::int as n from nous_deux.games where created_at > $1 and mode <> 'open'`, [dayStart]),
    week: await n(`select count(*)::int as n from nous_deux.games where created_at > $1 and mode <> 'open'`, [t - 7 * DAY]),
    month: await n(`select count(*)::int as n from nous_deux.games where created_at > $1 and mode <> 'open'`, [t - 30 * DAY]),
    total: await n(`select count(*)::int as n from nous_deux.games where mode <> 'open'`),
    openReports: await n(`select count(*)::int as n from nous_deux.reports where status = 'open'`),
  };
  // activité des 14 derniers jours (parties créées par jour)
  const days = await all(`select floor((created_at - $1) / 86400000)::int as d, count(*)::int as n from nous_deux.games where created_at >= $1 and mode <> 'open' group by d`, [t - 14 * DAY]);
  o.daily = Array.from({ length: 14 }, (_, i) => days.find(x => x.d === i)?.n || 0);
  return o;
}

// parties par semaine sur 8 semaines, par jeu
async function weekly() {
  const t = now(), start = t - 8 * 7 * DAY;
  const rows = await all(`select mode, floor((created_at - $1) / 604800000)::int as w, count(*)::int as n from nous_deux.games where created_at >= $1 and mode <> 'open' group by mode, w`, [start]);
  const total = Array.from({ length: 8 }, (_, w) => rows.filter(r => r.w === w).reduce((s, r) => s + r.n, 0));
  const byCat = {};
  for (const r of rows) { const c = GAME_CAT[r.mode] || '—'; byCat[c] ??= Array(8).fill(0); byCat[c][r.w] += r.n; }
  return { total, byCat };
}

// alertes calculées sur les données réelles ; seuils volontairement prudents pour éviter le bruit
export async function alerts(a7) {
  const out = [];
  for (const g of a7.games) {
    if (g.prev >= 5 && g.created <= g.prev * 0.5) out.push({ level: 'warn', text: `${g.title} : ${g.created} parties en 7 jours contre ${g.prev} la semaine d'avant (−${Math.round(100 * (1 - g.created / g.prev))} %).` });
    if (g.started >= 5 && g.abandonRate > 0.5) out.push({ level: 'warn', text: `${g.title} : ${Math.round(100 * g.abandonRate)} % des parties commencées sont abandonnées (${g.abandoned} sur ${g.started}).` });
    if (g.errors >= 3) out.push({ level: 'error', text: `${g.title} : ${g.errors} erreurs serveur en 7 jours.` });
    if (g.prev != null && g.prev >= 3 && g.created >= g.prev * 2) out.push({ level: 'good', text: `${g.title} progresse : ${g.created} parties contre ${g.prev} la semaine d'avant.` });
  }
  const t = now();
  const games24 = (await one(`select count(*)::int as n from nous_deux.games where updated_at > $1`, [t - DAY])).n;
  const ev24 = (await one(`select count(*)::int as n from nous_deux.events where at > $1`, [t - DAY])).n;
  if (games24 > 0 && ev24 === 0) out.push({ level: 'error', text: 'Des parties ont eu lieu ces 24 heures mais aucun événement n\'a été enregistré : la collecte semble arrêtée.' });
  const rep = (await one(`select count(*)::int as n from nous_deux.reports where status = 'open'`)).n;
  if (rep) out.push({ level: 'warn', text: `${rep} signalement${rep > 1 ? 's' : ''} de joueur en attente.` });
  const tok = (await one(`select coalesce(sum((data->>'in')::int + (data->>'out')::int), 0)::int as n from nous_deux.events where kind = 'ai_call' and at > $1`, [t - DAY])).n;
  const cap = Number(process.env.AI_DAILY_TOKENS || 200000);
  if (tok > cap) out.push({ level: 'warn', text: `L'IA a utilisé ${tok} jetons en 24 heures (seuil : ${cap}).` });
  return out;
}

async function systemHealth() {
  const t = now();
  const n = async (sql, p) => (await one(sql, p)).n;
  const last = await one('select max(at) as at from nous_deux.events');
  return {
    events1h: await n('select count(*)::int as n from nous_deux.events where at > $1', [t - 3600000]),
    events24h: await n('select count(*)::int as n from nous_deux.events where at > $1', [t - DAY]),
    lastEvent: last?.at ? Number(last.at) : null,
    errors24h: await n(`select count(*)::int as n from nous_deux.events where kind = 'error' and at > $1`, [t - DAY]),
    errors7d: await n(`select count(*)::int as n from nous_deux.events where kind = 'error' and at > $1`, [t - 7 * DAY]),
    // suivi des parties : 2 % des lectures sont notées ; on extrapole (×50) et on rapporte au nombre de parties suivies
    polls24h: 50 * await n(`select count(*)::int as n from nous_deux.events where kind = 'poll' and at > $1`, [t - DAY]),
    polledGames24h: await n(`select count(distinct game_id)::int as n from nous_deux.events where kind = 'poll' and at > $1`, [t - DAY]),
    pollSame24h: await n(`select count(*)::int as n from nous_deux.events where kind = 'poll' and at > $1 and (data->>'same')::boolean`, [t - DAY]),
    clientErrors24h: await n(`select count(*)::int as n from nous_deux.events where kind = 'client_error' and at > $1`, [t - DAY]),
    recentErrors: (await all(`select kind, data, at from nous_deux.events where kind in ('error', 'client_error') order by at desc limit 15`)).map(x => ({ side: x.kind === 'error' ? 'serveur' : 'navigateur', msg: x.data?.msg || x.data?.message || x.data?.path || '', where: x.data?.where || x.data?.path || x.data?.page || '', at: Number(x.at) })),
    aiCalls30d: await n(`select count(*)::int as n from nous_deux.events where kind = 'ai_call' and at > $1`, [t - 30 * DAY]),
    aiTokens30d: await n(`select coalesce(sum((data->>'in')::int + (data->>'out')::int), 0)::int as n from nous_deux.events where kind = 'ai_call' and at > $1`, [t - 30 * DAY]),
    aiFailures30d: await n(`select count(*)::int as n from nous_deux.events where kind = 'ai_error' and at > $1`, [t - 30 * DAY]),
    stalledGames: await n(`select count(*)::int as n from nous_deux.games where status = 'play' and updated_at < $1 and updated_at > $2`, [t - DAY, t - 30 * DAY]),
    ai: aiReady(),
  };
}

// une question à l'IA, en gardant la trace réelle des jetons utilisés
async function ai(system, prompt, max, meta) {
  if (!aiReady()) throw Object.assign(new Error('L\'IA n\'est pas configurée sur le serveur (ANTHROPIC_API_KEY).'), { status: 503 });
  try {
    const r = await askClaude(system, prompt, max);
    await track('ai_call', { userId: meta.admin, data: { what: meta.what, in: r.usage.input_tokens || 0, out: r.usage.output_tokens || 0 } });
    return r.text;
  } catch (e) { await track('ai_error', { userId: meta.admin, data: { what: meta.what, msg: String(e.message).slice(0, 120) } }); throw Object.assign(new Error(e.message), { status: 502 }); }
}
const ANALYST = `Tu es l'analyste produit de Nous Deux, une application de jeux pour couples et pour personnes qui font connaissance (23 jeux).
Tu réponds en français, clairement, pour l'administrateur. Règles absolues :
- Tu t'appuies UNIQUEMENT sur les chiffres fournis. Tu n'inventes aucun chiffre, aucun jeu, aucun fait.
- Si les données sont trop peu nombreuses pour conclure, tu le dis explicitement et tu indiques ce qu'il faudrait mesurer.
- Tu n'attribues jamais une cause certaine sans preuve ; tu parles d'hypothèses à vérifier.
- Pour chaque recommandation, donne : Constat, Données utilisées, Interprétation, Confiance (faible / moyenne / élevée), Action recommandée, Impact attendu, Difficulté, Priorité.
- Tu ne recommandes jamais de supprimer automatiquement un jeu : la décision reste humaine.
- Pas de données personnelles : tu ne travailles que sur des chiffres agrégés.`;

async function snapshot() {
  const [a7, a30, a90, ov, wk] = [await gameAnalytics(7), await gameAnalytics(30), await gameAnalytics(90), await overview(), await weekly()];
  const slim = a => a.games.map(g => ({ jeu: g.title, cat: g.cat, parties: g.created, avant: g.prev, joueurs: g.players, commencees: g.started, terminees: g.completed, abandonnees: g.abandoned, completion: g.completion == null ? null : Math.round(100 * g.completion), duree_moy_s: g.avgMs == null ? null : Math.round(g.avgMs / 1000), rejouee: g.replay == null ? null : Math.round(100 * g.replay), avis: g.votes ? `${g.likes}/${g.votes} positifs` : 'aucun', erreurs: g.errors, sante: g.health.score, entonnoir: g.funnel }));
  return { date: new Date().toISOString().slice(0, 10), plateforme: ov, semaines: wk, jeux_7j: slim(a7), jeux_30j: slim(a30), jeux_90j: slim(a90), alertes: await alerts(a7) };
}

// rapports automatiques : calculés à la demande, puis gardés pour la période (aucune tâche de fond)
async function report(kind, admin, force) {
  const d = new Date(), pad = x => String(x).padStart(2, '0');
  const key = kind === 'daily' ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` : kind === 'weekly' ? `${d.getUTCFullYear()}-S${pad(Math.ceil((((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY) + 1) / 7))}` : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  const id = `${kind}:${key}`;
  if (!force) { const c = await one('select data, created_at from nous_deux.ai_reports where id = $1', [id]); if (c) return { ...c.data, cached: true, at: Number(c.created_at) }; }
  const days = kind === 'daily' ? 1 : kind === 'weekly' ? 7 : 30;
  const a = await gameAnalytics(days);
  const ranked = a.games.filter(g => g.created > 0).sort((x, y) => y.created - x.created);
  const data = {
    kind, key, days,
    totals: { parties: a.games.reduce((s, g) => s + g.created, 0), terminees: a.games.reduce((s, g) => s + g.completed, 0), abandonnees: a.games.reduce((s, g) => s + g.abandoned, 0), joueurs: (await overview())[days === 1 ? 'active1' : days === 7 ? 'active7' : 'active30'] },
    top: ranked.slice(0, 5).map(g => ({ mode: g.mode, title: g.title, n: g.created, prev: g.prev })),
    least: a.games.slice().sort((x, y) => x.created - y.created).slice(0, 5).map(g => ({ mode: g.mode, title: g.title, n: g.created, last: g.last })),
    rising: a.games.filter(g => g.prev != null && g.created > g.prev).sort((x, y) => (y.created - y.prev) - (x.created - x.prev)).slice(0, 3).map(g => ({ title: g.title, n: g.created, prev: g.prev })),
    falling: a.games.filter(g => g.prev != null && g.created < g.prev).sort((x, y) => (x.created - x.prev) - (y.created - y.prev)).slice(0, 3).map(g => ({ title: g.title, n: g.created, prev: g.prev })),
    alerts: await alerts(await gameAnalytics(7)),
    errors: (await one(`select count(*)::int as n from nous_deux.events where kind = 'error' and at > $1`, [now() - days * DAY])).n,
  };
  data.text = null;
  if (aiReady()) {
    try {
      const label = kind === 'daily' ? 'Rapport quotidien (Executive Intelligence Briefing)' : kind === 'weekly' ? 'Rapport hebdomadaire produit' : 'Rapport stratégique mensuel';
      data.text = await ai(ANALYST, `${label}. Données réelles de la période (${a.label}) et des périodes précédentes :\n${JSON.stringify({ rapport: data, details: await snapshot() })}\n\nÉcris une synthèse courte : ce qui s'est passé, ce qui a changé, les problèmes détectés, puis les trois actions prioritaires (avec le format demandé). Si l'activité est trop faible pour conclure, dis-le simplement.`, 1600, { admin, what: 'report_' + kind });
    } catch (e) { data.aiError = e.message; }
  }
  await q('insert into nous_deux.ai_reports (id, kind, data, created_at) values ($1, $2, $3::jsonb, $4) on conflict (id) do update set data = excluded.data, created_at = excluded.created_at', [id, kind, JSON.stringify(data), now()]);
  return { ...data, cached: false, at: now() };
}

// dossier d'un joueur : comportement (toujours) et profil déclaré (seulement avec son accord) ; chaque ouverture est journalisée
async function dossier(uid, admin) {
  const u = await one('select id, prenom, nom, pseudo, email, gender, city, created_at, seen_at, adult_at, banned_at, ban_reason, warned_at, consent_admin, consent_perso from nous_deux.users where id = $1', [uid]);
  if (!u) return null;
  await q('insert into nous_deux.admin_access_log (admin_id, user_id, what, at) values ($1, $2, $3, $4)', [admin, uid, 'dossier', now()]);
  const pr = await progress(uid);
  const ans = await answersOf(uid);
  const log = await all('select key, value, at from nous_deux.profile_log where user_id = $1 order by at desc limit 60', [uid]);
  const t = now();
  const activity = await one(`select count(*) filter (where g.created_at > $2)::int as d7, count(*) filter (where g.created_at > $3)::int as d30, min(g.created_at) as first, max(g.updated_at) as last
    from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1`, [uid, t - 7 * DAY, t - 30 * DAY]);
  const abandoned = (await one(`select count(*)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 and ((g.status = 'play' and g.updated_at < $2) or (g.status = 'done' and g.state->>'engine' = 'live' and coalesce(g.state->>'phase', '') <> 'results'))`, [uid, t - DAY])).n;
  const fb = await all('select mode, liked, comment, at from nous_deux.feedback where user_id = $1 order by at desc limit 20', [uid]);
  const reportsAbout = await all(`select r.id, r.reason, r.details, r.status, r.created_at, f.pseudo as from_pseudo from nous_deux.reports r join nous_deux.users f on f.id = r.from_user where r.to_user = $1 order by r.created_at desc limit 30`, [uid]);
  const reportsBy = await all(`select r.reason, r.status, r.created_at, o.pseudo as to_pseudo from nous_deux.reports r join nous_deux.users o on o.id = r.to_user where r.from_user = $1 order by r.created_at desc limit 30`, [uid]);
  const blockedBy = await all('select u.pseudo, b.created_at from nous_deux.blocks b join nous_deux.users u on u.id = b.user_id where b.blocked_id = $1', [uid]);
  const blocking = await all('select u.pseudo, b.created_at from nous_deux.blocks b join nous_deux.users u on u.id = b.blocked_id where b.user_id = $1', [uid]);
  const mods = await all('select action, reason, created_at from nous_deux.mod_actions where user_id = $1 order by created_at desc limit 20', [uid]);
  const access = await all('select what, at from nous_deux.admin_access_log where user_id = $1 order by at desc limit 10', [uid]);
  return {
    user: { id: u.id, prenom: u.prenom, nom: u.nom, pseudo: u.pseudo, email: u.email, gender: u.gender, city: u.city, since: Number(u.created_at), seenAt: Number(u.seen_at) || null, adult: !!u.adult_at, banned: !!u.banned_at, banReason: u.ban_reason, warnedAt: u.warned_at ? Number(u.warned_at) : null, consentAdmin: !!u.consent_admin, consentPerso: u.consent_perso !== false },
    behavior: { ...pr.stats, d7: activity.d7, d30: activity.d30, first: activity.first ? Number(activity.first) : null, last: activity.last ? Number(activity.last) : null, abandoned, feedback: fb.map(f => ({ mode: f.mode, liked: f.liked, comment: f.comment, at: Number(f.at) })) },
    level: pr.level, trophies: pr.trophies.filter(x => x.at), results: await resultsOf(uid),
    profile: { answers: ans, completion: completion(ans), history: log.map(r => ({ key: r.key, value: r.value, at: Number(r.at) })) },
    safety: { reportsAbout: reportsAbout.map(r => ({ id: Number(r.id), reason: r.reason, details: r.details, status: r.status, at: Number(r.created_at), from: r.from_pseudo })), reportsBy: reportsBy.map(r => ({ reason: r.reason, status: r.status, at: Number(r.created_at), to: r.to_pseudo })), blockedBy: blockedBy.map(r => ({ pseudo: r.pseudo, at: Number(r.created_at) })), blocking: blocking.map(r => ({ pseudo: r.pseudo, at: Number(r.created_at) })), mods: mods.map(m => ({ action: m.action, reason: m.reason, at: Number(m.created_at) })) },
    access: access.map(a => ({ what: a.what, at: Number(a.at) })),
  };
}

const CUSTOM_SHAPES = { tot: { o: 2 }, who: {}, never: {}, flag: {}, sync: {}, guessnum: {}, photo: {}, know: { o: [2, 4] }, fid: { o: 4 }, riddle: { o: 4, ok: true } };
export { CUSTOM_SHAPES };

export async function adminRoutes(ctx) {
  const { method, path, b, admin, json, fail, str, url, notify } = ctx;
  const r = ctx.res;
  let mm;
  if (method === 'GET' && path === '/admin/intel') {
    const days = [1, 7, 30, 90, 0].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 7;
    const a = await gameAnalytics(days);
    return json(r, 200, { overview: await overview(), analytics: a, weekly: await weekly(), alerts: await alerts(days === 7 ? a : await gameAnalytics(7)), system: await systemHealth(), periods: PERIODS, results: await resultStats(days) });
  }
  if (method === 'POST' && path === '/admin/ai/ask') {
    const question = str(b.question, 600, 'La question');
    // l'assistant voit toute la plateforme : jeux, résultats, modération, et les joueurs cités par @pseudo
    const ctx2 = { ...(await snapshot()), victoires: await resultStats(30), moderation: await modSummary() };
    const mentioned = [...new Set((question.match(/@([a-z0-9_.]{3,20})/gi) || []).map(x => x.slice(1).toLowerCase()))].slice(0, 3);
    for (const ps of mentioned) {
      const o = await one('select id from nous_deux.users where lower(pseudo) = $1', [ps]);
      if (!o) continue;
      const d = await dossier(o.id, admin);
      ctx2['joueur_' + ps] = { prenom: d.user.prenom, inscrit: new Date(d.user.since).toISOString().slice(0, 10), comportement: { commencees: d.behavior.started, terminees: d.behavior.completed, abandonnees: d.behavior.abandoned, jeux: d.behavior.byMode.slice(0, 8) }, victoires: d.results.total, declarations: Object.entries(d.profile.answers).filter(([, a]) => a.value != null).map(([k, a]) => ({ question: profileQ(k)?.q, reponse: a.value })), signale: d.safety.reportsAbout.length, bloque_par: d.safety.blockedBy.length };
    }
    const sysAll = ANALYST.replace('- Pas de données personnelles : tu ne travailles que sur des chiffres agrégés.', '- Quand un joueur est cité (@pseudo), tu peux utiliser ses informations fournies ; jamais de diagnostic ni de déduction sensible.') + '\n- Réfléchis étape par étape avant de conclure, puis donne une réponse claire.';
    const text = await ai(sysAll, `Question de l'administrateur : « ${question} »\n\nDonnées réelles de la plateforme (JSON) :\n${JSON.stringify(ctx2)}`, 2000, { admin, what: 'ask' });
    await q('insert into nous_deux.ai_reports (id, kind, data, created_at) values ($1, $2, $3::jsonb, $4)', ['ask:' + rid(), 'ask', JSON.stringify({ question, text }), now()]);
    return json(r, 200, { text });
  }
  if (method === 'GET' && path === '/admin/ai/history') {
    const rows = await all(`select data, created_at from nous_deux.ai_reports where kind = 'ask' order by created_at desc limit 20`);
    return json(r, 200, { items: rows.map(x => ({ ...x.data, at: Number(x.created_at) })) });
  }
  if (method === 'GET' && (mm = path.match(/^\/admin\/reports\/(daily|weekly|monthly)$/))) return json(r, 200, { report: await report(mm[1], admin, url.searchParams.get('force') === '1') });

  // dossier d'un joueur et assistant IA (seulement avec l'accord du joueur)
  if (method === 'GET' && (mm = path.match(/^\/admin\/users\/(u_[A-Za-z0-9_-]{4,40})\/dossier$/))) {
    const d = await dossier(mm[1], admin); if (!d) fail(404, 'Utilisateur introuvable.');
    return json(r, 200, d);
  }
  if ((method === 'POST' && (mm = path.match(/^\/admin\/users\/(u_[A-Za-z0-9_-]{4,40})\/ai$/))) || (method === 'GET' && (mm = path.match(/^\/admin\/users\/(u_[A-Za-z0-9_-]{4,40})\/(summary|connect)$/)))) {
    const d = await dossier(mm[1], admin); if (!d) fail(404, 'Utilisateur introuvable.');
    const kind = method === 'GET' ? mm[2] : 'ask';
    const question = kind === 'summary' ? 'Fais le portrait de cette personne : ce qu\'elle aime, ses passions, sa vision de la vie, ses rêves et ambitions déclarés, ce qu\'elle recherche, sa façon de communiquer, sa façon de jouer, ce qui a changé récemment, ce qui reste inconnu.'
      : kind === 'connect' ? 'Comment créer une connexion authentique avec cette personne ? Propose des sujets de conversation, des questions intéressantes, des jeux Nous Deux à lui proposer, des activités à deux, des idées de rendez-vous, et deux ou trois messages naturels pour engager la conversation.'
      : str(b.question, 400, 'La question');
    // résumé et idées de connexion : générés automatiquement une fois par jour et gardés
    const cacheId = kind === 'ask' ? null : `player:${kind}:${mm[1]}:${new Date().toISOString().slice(0, 10)}`;
    if (cacheId && url.searchParams.get('force') !== '1') { const c = await one('select data, created_at from nous_deux.ai_reports where id = $1', [cacheId]); if (c) return json(r, 200, { ...c.data, cached: true, at: Number(c.created_at) }); }
    await q('insert into nous_deux.admin_access_log (admin_id, user_id, what, at) values ($1, $2, $3, $4)', [admin, mm[1], 'ia : ' + question.slice(0, 80), now()]);
    const declared = Object.entries(d.profile.answers).filter(([, a]) => a.value != null).map(([k, a]) => ({ rubrique: SECTIONS[profileQ(k)?.section], question: profileQ(k)?.q, reponse: a.value, date: new Date(a.at).toISOString().slice(0, 10) }));
    const changes = d.profile.history.slice(0, 20).map(h => ({ question: profileQ(h.key)?.q, valeur: h.value, date: new Date(h.at).toISOString().slice(0, 10) }));
    const behavior = { parties_commencees: d.behavior.started, terminees: d.behavior.completed, abandonnees: d.behavior.abandoned, jeux: d.behavior.byMode.map(x => ({ jeu: MODE[x.mode]?.t || x.mode, parties: x.n, terminees: x.done })), jours_actifs: d.behavior.days, partenaires: d.behavior.partners, premiere_partie: d.behavior.first && new Date(d.behavior.first).toISOString().slice(0, 10), derniere: d.behavior.last && new Date(d.behavior.last).toISOString().slice(0, 10), avis: d.behavior.feedback.slice(0, 10), victoires: d.results.total };
    const sys = `Tu es l'assistant de l'administrateur de Nous Deux (jeux pour couples et pour faire connaissance). Tu l'aides à comprendre un joueur et, s'il le demande, à créer une connexion authentique avec lui. Réponds en français, en texte naturel et chaleureux, bien structuré.
Règles absolues :
- Tu t'appuies uniquement sur les informations fournies : ses déclarations (rubriques et dates) et ses statistiques de jeu. Tu distingues toujours « il/elle a déclaré » et « observé dans ses parties ».
- Tu indiques la période couverte et ton niveau de confiance ; si une information manque, tu le dis (« inconnu pour l'instant ») au lieu de l'inventer.
- Chaque idée ou suggestion est reliée explicitement à une préférence déclarée ou à une observation précise.
- Jamais de diagnostic psychologique ni de certitude sur la personnalité ; jamais de déduction sur la santé, l'orientation, la religion, la politique ou d'autres caractéristiques sensibles.
- Pour la connexion : sincérité, respect, curiosité pour ses passions, laisser la personne libre de son rythme. Tu refuses toute technique de manipulation, toute exploitation d'une vulnérabilité ou d'une émotion, et toute stratégie qui créerait une dépendance affective.`;
    const text = await ai(sys, `Demande : « ${question} »\n\nDéclarations du joueur :\n${JSON.stringify(declared)}\n\nÉvolution récente des déclarations :\n${JSON.stringify(changes)}\n\nStatistiques de jeu :\n${JSON.stringify(behavior)}\n\nPrénom : ${d.user.prenom}. Compte créé le ${new Date(d.user.since).toISOString().slice(0, 10)}.`, 1400, { admin, what: 'player_' + kind });
    const out = { text, sources: { declared: declared.length, games: d.behavior.started } };
    if (cacheId) await q('insert into nous_deux.ai_reports (id, kind, data, created_at) values ($1, $2, $3::jsonb, $4) on conflict (id) do update set data = excluded.data, created_at = excluded.created_at', [cacheId, 'player_' + kind, JSON.stringify(out), now()]);
    return json(r, 200, { ...out, at: now() });
  }

  // modération : qui a signalé qui, qui a bloqué qui, actions
  if (method === 'GET' && path === '/admin/moderation') {
    const reports = await all(`select r.*, f.pseudo as from_pseudo, f.prenom as from_prenom, o.pseudo as to_pseudo, o.prenom as to_prenom, o.id as to_id, o.banned_at as to_banned,
        (select count(*)::int from nous_deux.reports x where x.to_user = r.to_user) as to_total
      from nous_deux.reports r join nous_deux.users f on f.id = r.from_user join nous_deux.users o on o.id = r.to_user order by (r.status = 'open') desc, r.created_at desc limit 200`);
    const blocks = await all(`select a.pseudo as by_pseudo, a.id as by_id, o.pseudo as to_pseudo, o.id as to_id, b.created_at from nous_deux.blocks b join nous_deux.users a on a.id = b.user_id join nous_deux.users o on o.id = b.blocked_id order by b.created_at desc limit 200`);
    const mostReported = await all(`select o.id, o.pseudo, o.prenom, count(*)::int as n, count(distinct r.from_user)::int as people, o.banned_at from nous_deux.reports r join nous_deux.users o on o.id = r.to_user group by o.id, o.pseudo, o.prenom, o.banned_at order by n desc limit 10`);
    const mostBlocked = await all(`select o.id, o.pseudo, count(*)::int as n from nous_deux.blocks b join nous_deux.users o on o.id = b.blocked_id group by o.id, o.pseudo order by n desc limit 10`);
    const actions = await all(`select m.*, u.pseudo from nous_deux.mod_actions m join nous_deux.users u on u.id = m.user_id order by m.created_at desc limit 50`);
    return json(r, 200, {
      reasons: REPORT_REASONS,
      reports: reports.map(x => ({ id: Number(x.id), reason: x.reason, details: x.details, gameId: x.game_id, status: x.status, action: x.action, note: x.note, at: Number(x.created_at), resolvedAt: x.resolved_at ? Number(x.resolved_at) : null, from: { pseudo: x.from_pseudo, prenom: x.from_prenom }, to: { id: x.to_id, pseudo: x.to_pseudo, prenom: x.to_prenom, banned: !!x.to_banned, total: x.to_total } })),
      blocks: blocks.map(x => ({ by: { id: x.by_id, pseudo: x.by_pseudo }, to: { id: x.to_id, pseudo: x.to_pseudo }, at: Number(x.created_at) })),
      mostReported: mostReported.map(x => ({ id: x.id, pseudo: x.pseudo, prenom: x.prenom, n: x.n, people: x.people, banned: !!x.banned_at })),
      mostBlocked: mostBlocked.map(x => ({ id: x.id, pseudo: x.pseudo, n: x.n })),
      actions: actions.map(x => ({ action: x.action, reason: x.reason, pseudo: x.pseudo, at: Number(x.created_at) })),
    });
  }
  if (method === 'POST' && (mm = path.match(/^\/admin\/reports\/(\d{1,12})$/))) {
    const rep = await one('select * from nous_deux.reports where id = $1', [Number(mm[1])]);
    if (!rep) fail(404, 'Signalement introuvable.');
    const action = b.action;
    if (!['dismiss', 'warn', 'ban', 'resolve'].includes(action)) fail(400, 'Action inconnue.');
    const note = str(b.note, 300, 'La note', false);
    const target = await one('select id, role from nous_deux.users where id = $1', [rep.to_user]);
    if (action === 'ban') {
      if (target.role === 'admin') fail(400, 'Le compte administrateur ne peut pas être banni.');
      await q('update nous_deux.users set banned_at = $2, ban_reason = $3 where id = $1', [rep.to_user, now(), note || REPORT_REASONS[rep.reason]]);
      await q(`update nous_deux.invites set status = 'declined', answered_at = $2 where (from_user = $1 or to_user = $1) and status = 'pending'`, [rep.to_user, now()]);
    }
    if (action === 'warn') {
      await q('update nous_deux.users set warned_at = $2 where id = $1', [rep.to_user, now()]);
      await notify(rep.to_user, 'warning', 'Avertissement de l\'équipe Nous deux', note || 'Un comportement signalé ne respecte pas les règles de la communauté. Merci de rester respectueux : en cas de récidive, le compte peut être suspendu.', null, null);
    }
    const status = action === 'dismiss' ? 'dismissed' : 'resolved';
    // une sanction règle tous les signalements ouverts sur ce joueur
    if (action === 'ban' || action === 'warn') await q(`update nous_deux.reports set status = 'resolved', action = $2, note = $3, resolved_by = $4, resolved_at = $5 where to_user = $1 and status = 'open'`, [rep.to_user, action, note || null, admin, now()]);
    else await q('update nous_deux.reports set status = $2, action = $3, note = $4, resolved_by = $5, resolved_at = $6 where id = $1', [rep.id, status, action, note || null, admin, now()]);
    await q('insert into nous_deux.mod_actions (admin_id, user_id, action, reason, report_id, created_at) values ($1, $2, $3, $4, $5, $6)', [admin, rep.to_user, action, note || null, rep.id, now()]);
    if (rep.from_user && action !== 'dismiss') await notify(rep.from_user, 'report', 'Merci pour ton signalement', 'L\'équipe a examiné ton signalement et a pris des mesures.', null, null);
    return json(r, 200, { ok: true });
  }

  // purge des photos à la demande (parties terminées depuis au moins N jours)
  if (method === 'POST' && path === '/admin/media/purge') {
    const days = Math.max(0, Math.min(3650, Math.floor(Number(b.days ?? 90))));
    return json(r, 200, { ok: true, purged: await purgeMedia(days, 2000), days });
  }

  // éditeur de questions
  if (method === 'GET' && path === '/admin/content') {
    const items = await all('select * from nous_deux.content_items order by updated_at desc limit 500');
    const blocked = await all('select * from nous_deux.content_blocked order by at desc limit 200');
    const sig = kind => all(`select data->>'k' as k, max(data->>'q') as q, max(mode) as mode, count(*)::int as n, max(at) as at from nous_deux.events where kind = $1 and data ? 'k' group by data->>'k' order by n desc, at desc limit 40`, [kind]);
    const [uneasy, passes] = [await sig('q_uneasy'), await sig('q_pass')];
    const bk = new Set(blocked.map(x => x.k));
    const flagRow = x => ({ k: x.k, q: x.q, mode: x.mode, n: x.n, at: Number(x.at), blocked: bk.has(x.k) });
    return json(r, 200, { uneasy: uneasy.map(flagRow), passes: passes.map(flagRow), shapes: CUSTOM_SHAPES, items: items.map(x => ({ id: Number(x.id), mode: x.mode, q: x.q, o: x.o, ok: x.ok, active: x.active, at: Number(x.updated_at) })), blocked: blocked.map(x => ({ k: x.k, mode: x.mode, q: x.q, at: Number(x.at) })) });
  }
  if (method === 'POST' && path === '/admin/content') {
    const shape = CUSTOM_SHAPES[b.mode]; if (!shape) fail(400, 'Ce jeu n\'accepte pas de questions ajoutées.');
    const text = str(b.q, 300, 'La question');
    if (text.length < 5) fail(400, 'La question est trop courte.');
    let o = null, ok = null;
    if (shape.o) {
      o = (Array.isArray(b.o) ? b.o : []).map(x => String(x || '').trim()).filter(Boolean).map(x => x.slice(0, 80));
      const [mn, mx] = Array.isArray(shape.o) ? shape.o : [shape.o, shape.o];
      if (o.length < mn || o.length > mx) fail(400, mn === mx ? `Il faut exactement ${mn} réponses.` : `Il faut de ${mn} à ${mx} réponses.`);
    }
    if (shape.ok) { ok = Number(b.ok); if (!Number.isInteger(ok) || ok < 0 || ok >= o.length) fail(400, 'Indique la bonne réponse.'); }
    const t = now();
    if (b.id) await q('update nous_deux.content_items set q = $2, o = $3::jsonb, ok = $4, active = $5, updated_at = $6 where id = $1', [Number(b.id), text, o ? JSON.stringify(o) : null, ok, b.active !== false, t]);
    else await q('insert into nous_deux.content_items (mode, q, o, ok, active, created_by, created_at, updated_at) values ($1, $2, $3::jsonb, $4, true, $5, $6, $6)', [b.mode, text, o ? JSON.stringify(o) : null, ok, admin, t]);
    return json(r, 200, { ok: true });
  }
  if (method === 'POST' && (mm = path.match(/^\/admin\/content\/(\d{1,12})\/(on|off|delete)$/))) {
    if (mm[2] === 'delete') await q('delete from nous_deux.content_items where id = $1', [Number(mm[1])]);
    else await q('update nous_deux.content_items set active = $2, updated_at = $3 where id = $1', [Number(mm[1]), mm[2] === 'on', now()]);
    return json(r, 200, { ok: true });
  }
  // retirer (ou remettre) une question générée : elle ne sera plus jamais tirée
  if (method === 'POST' && path === '/admin/content/block') {
    const text = str(b.q, 300, 'La question');
    const k = qkey(text);
    if (b.unblock === true) await q('delete from nous_deux.content_blocked where k = $1', [k]);
    else await q('insert into nous_deux.content_blocked (k, mode, q, by_user, at) values ($1, $2, $3, $4, $5) on conflict do nothing', [k, MODE[b.mode] ? b.mode : null, text, admin, now()]);
    return json(r, 200, { ok: true });
  }
  return false;
}

/* ---------------- questions ajoutées et retirées, appliquées à la création d'une partie ---------------- */
export async function applyContent(mode, items, seen = new Set()) {
  if (!Array.isArray(items) || !items.length || typeof items[0] !== 'object') return items;
  const blocked = new Set((await all('select k from nous_deux.content_blocked')).map(r => r.k));
  const custom = CUSTOM_SHAPES[mode] ? (await all('select q, o, ok from nous_deux.content_items where mode = $1 and active', [mode])).filter(c => !seen.has(qkey(c.q))) : [];
  const pool = custom.slice().sort(() => Math.random() - 0.5);
  return items.map((it, i) => {
    const last = i === items.length - 1 && it.final;
    const bad = it && it.q && blocked.has(qkey(it.q));
    // les questions ajoutées remplacent d'abord les questions retirées, puis environ une question sur trois
    if (!last && pool.length && (bad || Math.random() < 0.3)) {
      const c = pool.pop();
      const o = c.o || it.o;
      return { ...it, q: c.q, ...(o ? { o } : {}), ...(c.ok != null ? { ok: c.ok } : {}), custom: true, tiers: undefined };
    }
    return it;
  });
}

/* ---------------- Red flag : ce que disent les autres joueurs (D10) ---------------- */
export async function countFlagVotes(g) {
  const st = g.state;
  if (g.mode !== 'flag' || !st?.results) return;
  for (const res of st.results) {
    const it = g.qs[res.r]; if (!it?.q) continue;
    const k = qkey(it.q);
    for (const v of Object.values(res.court?.votes || {})) if (['G', 'R', 'D'].includes(v)) await q('insert into nous_deux.flag_votes (k, vote, n) values ($1, $2, 1) on conflict (k, vote) do update set n = nous_deux.flag_votes.n + 1', [k, v]);
  }
}
export async function flagCrowd(g) {
  if (g.mode !== 'flag' || !Array.isArray(g.qs)) return null;
  const keys = g.qs.map(it => (it?.q ? qkey(it.q) : null));
  const rows = await all('select k, vote, n from nous_deux.flag_votes where k = any($1::text[])', [keys.filter(Boolean)]);
  const out = {};
  keys.forEach((k, i) => {
    const c = { G: 0, R: 0, D: 0 }; for (const r of rows) if (r.k === k) c[r.vote] = r.n;
    const total = c.G + c.R + c.D;
    if (total >= 50) out[i] = { ...c, total };
  });
  return out;
}
