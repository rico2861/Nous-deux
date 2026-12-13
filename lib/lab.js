/* Prévisions et laboratoire d'expériences (Livrable 12).
   Prévisions : uniquement à partir des données réelles, toujours avec une fourchette, et « données insuffisantes »
   plutôt qu'un chiffre inventé. Laboratoire : tests A/B de présentation, chaque joueur reste dans le même groupe,
   résultat jugé par un test statistique (jamais « significatif » sans assez de joueurs). */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { gameAnalytics, track } from './intel.js';

const now = () => Date.now();
const DAY = 86400000;
const TZ_OFFSET = -5 * 3600000; // les jours sont comptés à l'heure d'Haïti

/* ---------------- statistiques ---------------- */
// intervalle de Wilson à 95 % pour une proportion
export function wilson(k, n) {
  if (!n) return [0, 1];
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
// test de deux proportions (bilatéral) : valeur p
export function twoProp(k1, n1, k2, n2) {
  if (!n1 || !n2) return 1;
  const p = (k1 + k2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return 1;
  const z = Math.abs(k1 / n1 - k2 / n2) / se;
  return 2 * (1 - phi(z));
}
function phi(x) { // fonction de répartition de la loi normale (approximation d'Abramowitz-Stegun)
  const t = 1 / (1 + 0.2316419 * x), d = 0.3989423 * Math.exp(-x * x / 2);
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
}

/* ---------------- prévisions ---------------- */
export async function forecast() {
  const t = now(), dayIdx = x => Math.floor((Number(x) + TZ_OFFSET) / DAY), today = dayIdx(t);
  const rows = await all('select created_at from nous_deux.games where created_at >= $1', [t - 35 * DAY]);
  const counts = new Map();
  for (const r of rows) { const d = dayIdx(r.created_at); counts.set(d, (counts.get(d) || 0) + 1); }
  const first = await one('select min(created_at) as t from nous_deux.games');
  const age = first?.t ? today - dayIdx(first.t) : 0;
  // prochain 7 jours : pour chaque jour, les 4 mêmes jours de la semaine précédents (moyenne et écart)
  const days = [];
  for (let k = 1; k <= 7; k++) {
    const d = today + k, past = [1, 2, 3, 4].map(w => d - 7 * w).filter(x => x < today && x >= today - age);
    const obs = past.map(x => counts.get(x) || 0);
    const mean = obs.length ? obs.reduce((a, b) => a + b, 0) / obs.length : null;
    const sd = obs.length > 1 ? Math.sqrt(obs.reduce((a, b) => a + (b - mean) ** 2, 0) / (obs.length - 1)) : null;
    days.push({ day: new Date(d * DAY - TZ_OFFSET + DAY / 2).toISOString().slice(0, 10), mean: mean == null ? null : Math.round(mean * 10) / 10, low: mean == null ? null : Math.max(0, Math.floor(mean - 1.96 * (sd ?? mean))), high: mean == null ? null : Math.ceil(mean + 1.96 * (sd ?? Math.max(1, mean))), basis: obs.length });
  }
  const enough = age >= 14;
  const week = enough ? { mean: Math.round(days.reduce((a, d) => a + (d.mean || 0), 0)), low: days.reduce((a, d) => a + (d.low || 0), 0), high: days.reduce((a, d) => a + (d.high || 0), 0) } : null;
  const history = Array.from({ length: 28 }, (_, i) => { const d = today - 27 + i; return { day: new Date(d * DAY - TZ_OFFSET + DAY / 2).toISOString().slice(0, 10), n: counts.get(d) || 0 }; });
  // tendance : 14 derniers jours contre les 14 précédents
  const sum = (a, b) => { let s = 0; for (let d = a; d < b; d++) s += counts.get(d) || 0; return s; };
  const cur = sum(today - 13, today + 1), prev = sum(today - 27, today - 13);
  // risque d'abandon par jeu, avec intervalle de confiance (90 derniers jours)
  const g = await gameAnalytics(90);
  const risk = g.games.filter(x => x.started >= 3).map(x => { const [lo, hi] = wilson(x.abandoned, x.started); return { mode: x.mode, title: x.title, started: x.started, abandoned: x.abandoned, rate: x.abandoned / x.started, lo, hi, level: lo > 0.3 ? 'élevé' : hi < 0.15 ? 'faible' : 'incertain' }; }).sort((a, b) => b.lo - a.lo);
  // joueurs qui décrochent : actifs entre 8 et 28 jours, plus rien depuis 7 jours
  const drifting = await all(`select u.id, u.prenom, u.pseudo, max(p.joined_at) as last from nous_deux.users u join nous_deux.players p on p.user_id = u.id
    where u.role <> 'admin' and u.banned_at is null group by u.id having max(p.joined_at) between $1 and $2 and coalesce(max(u.seen_at), 0) < $2 order by last desc limit 30`, [t - 28 * DAY, t - 7 * DAY]);
  return {
    enough, age, week, days, history,
    trend: { cur, prev, change: prev ? (cur - prev) / prev : null, label: prev < 5 && cur < 5 ? 'trop peu de parties pour juger' : cur > prev * 1.15 ? 'en hausse' : cur < prev * 0.85 ? 'en baisse' : 'stable' },
    risk, drifting: drifting.map(x => ({ id: x.id, prenom: x.prenom, pseudo: x.pseudo, last: Number(x.last) })),
    method: 'Pour chaque jour à venir : moyenne des 4 mêmes jours de la semaine précédents, fourchette à 95 % (± 1,96 écart-type). Risque d\'abandon : intervalle de Wilson à 95 % sur les 90 derniers jours.',
  };
}

/* ---------------- laboratoire A/B ---------------- */
// ce que l'écran sait faire varier (une seule expérience active par type)
export const EXP_KINDS = {
  home_title: { t: 'Titre de l\'accueil', a: 'À quoi on joue ce soir ?', text: true },
  rec_label: { t: 'Titre des recommandations', a: 'Pour toi', text: true },
  weekly_pos: { t: 'Place du défi de la semaine', a: 'Au-dessus des recommandations', b: 'Sous les recommandations', text: false },
};
export const EXP_METRICS = { game_create: 'Crée une partie', game_end: 'Termine une partie', rec_click: 'Clique une recommandation', rematch: 'Lance une revanche' };
export const variantOf = (expId, uid) => (crypto.createHash('sha256').update(expId + ':' + uid).digest()[0] % 2 ? 'B' : 'A');

export async function experimentsFor(uid) {
  const rows = await all(`select id, kind, b_text from nous_deux.experiments where status = 'on'`);
  const out = {};
  for (const e of rows) { const v = variantOf(e.id, uid); out[e.kind] = { id: e.id, v, text: v === 'B' ? e.b_text : null }; }
  return out;
}

async function expResults(e) {
  const seen = await all(`select user_id, min(at) as at, data->>'v' as v from nous_deux.events where kind = 'exp_seen' and data->>'exp' = $1 group by user_id, data->>'v'`, [e.id]);
  const conv = new Set((await all(`select distinct ev.user_id from nous_deux.events ev join (select user_id, min(at) as at from nous_deux.events where kind = 'exp_seen' and data->>'exp' = $1 group by user_id) s
    on s.user_id = ev.user_id and ev.at >= s.at where ev.kind = $2 and ev.at <= $3`, [e.id, e.metric, Number(e.ended_at) || now()])).map(r => r.user_id));
  const arm = v => { const us = seen.filter(s => s.v === v); const k = us.filter(s => conv.has(s.user_id)).length, n = us.length; const [lo, hi] = wilson(k, n); return { n, k, rate: n ? k / n : null, lo, hi }; };
  const A = arm('A'), B = arm('B'), p = twoProp(A.k, A.n, B.k, B.n);
  const enough = A.n >= 30 && B.n >= 30;
  const verdict = !enough ? `Pas encore assez de joueurs (il en faut au moins 30 par groupe : ${A.n} et ${B.n}).`
    : p < 0.05 ? `${B.rate > A.rate ? 'B' : 'A'} fait mieux, et l'écart est significatif (p = ${p.toFixed(3)}).`
      : `Pas de différence significative pour l'instant (p = ${p.toFixed(2)}).`;
  return { A, B, p, enough, verdict };
}

export async function labUserRoutes({ method, path, b, u, res, json }) {
  if (method === 'GET' && path === '/me/experiments') return json(res, 200, { experiments: await experimentsFor(u.id) });
  if (method === 'POST' && path === '/me/experiments/seen') {
    const exps = await experimentsFor(u.id);
    const e = Object.values(exps).find(x => x.id === String(b.id || ''));
    if (e) await track('exp_seen', { userId: u.id, id: `exp:${e.id}:${u.id}`, data: { exp: e.id, v: e.v } });
    return json(res, 200, { ok: true });
  }
  return false;
}

export async function labAdminRoutes({ method, path, b, admin, res, json, fail, str }) {
  let mm;
  if (method === 'GET' && path === '/admin/forecast') return json(res, 200, await forecast());
  if (method === 'GET' && path === '/admin/lab') {
    const rows = await all('select * from nous_deux.experiments order by created_at desc limit 50');
    const list = [];
    for (const e of rows) list.push({ id: e.id, name: e.name, kind: e.kind, kindTitle: EXP_KINDS[e.kind]?.t, a: EXP_KINDS[e.kind]?.a, b: e.b_text || EXP_KINDS[e.kind]?.b, metric: e.metric, metricTitle: EXP_METRICS[e.metric], status: e.status, created: Number(e.created_at), ended: e.ended_at ? Number(e.ended_at) : null, ...(await expResults(e)) });
    return json(res, 200, { kinds: EXP_KINDS, metrics: EXP_METRICS, experiments: list });
  }
  if (method === 'POST' && path === '/admin/lab') {
    const kind = String(b.kind || ''), metric = String(b.metric || '');
    if (!EXP_KINDS[kind]) fail(400, 'Type d\'expérience inconnu.');
    if (!EXP_METRICS[metric]) fail(400, 'Mesure inconnue.');
    const name = str(b.name, 80, 'Le nom');
    if (name.length < 3) fail(400, 'Donne un nom à l\'expérience.');
    let bText = null;
    if (EXP_KINDS[kind].text) { bText = str(b.b, 80, 'La variante B'); if (bText.length < 2) fail(400, 'Écris la variante B.'); }
    if (await one(`select 1 from nous_deux.experiments where kind = $1 and status = 'on'`, [kind])) fail(409, 'Une expérience de ce type est déjà en cours : arrête-la d\'abord.');
    const id = 'x_' + crypto.randomBytes(6).toString('base64url');
    await q(`insert into nous_deux.experiments (id, name, kind, b_text, metric, status, created_by, created_at) values ($1, $2, $3, $4, $5, 'on', $6, $7)`, [id, name, kind, bText, metric, admin, now()]);
    return json(res, 200, { ok: true, id });
  }
  if (method === 'POST' && (mm = path.match(/^\/admin\/lab\/(x_[A-Za-z0-9_-]{4,20})\/(stop|delete)$/))) {
    if (mm[2] === 'stop') await q(`update nous_deux.experiments set status = 'off', ended_at = $2 where id = $1 and status = 'on'`, [mm[1], now()]);
    else await q('delete from nous_deux.experiments where id = $1', [mm[1]]);
    return json(res, 200, { ok: true });
  }
  return false;
}
