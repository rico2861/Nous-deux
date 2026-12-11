// API de Nous deux : une seule fonction Vercel qui route toutes les requêtes /api/*.
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { kv } from '../lib/store.js';
import { currentUser, setSession, clearSession, publicUser, roleOf, adminEmail } from '../lib/auth.js';
import { sendMail, layout, mailReady } from '../lib/mail.js';
import { analyze, aiReady } from '../lib/ai.js';
import { MODE, range, compute, titleFor, validAnswer } from '../public/content.js';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (s, m) => { throw new HttpError(s, m); };
const now = () => Date.now();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const GID_RE = /^ND-[A-Z0-9]{5}$/;
const DUMMY_HASH = bcrypt.hashSync('compte-inexistant', 11); // garde le même temps de réponse si l'email n'existe pas

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 50000) fail(413, 'Requête trop grande.'); }
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

const str = (v, max, name, required = true) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(400, `${name} est obligatoire.`);
  if (s.length > max) fail(400, `${name} est trop long.`);
  return s;
};
const ip = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'local';
async function limit(key, max, sec, msg) { if ((await kv.hit('rl:' + key, sec)) > max) fail(429, msg || 'Trop de tentatives. Réessaie un peu plus tard.'); }
function baseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}
async function needUser(req) { const u = await currentUser(req); if (!u) fail(401, 'Connecte-toi pour continuer.'); return u; }
async function needAdmin(req) { const u = await needUser(req); if (roleOf(u) !== 'admin') fail(403, 'Accès réservé à l\'administrateur.'); return u; }

/* ---------- comptes ---------- */
async function sendVerify(req, u) {
  const t = token();
  await kv.set('verify:' + sha(t), u.id, { ex: 3 * 24 * 3600 });
  const link = `${baseUrl(req)}/api/auth/verify?token=${t}`;
  return sendMail(u.email, 'Confirme ton email - Nous deux', layout({
    title: `Bienvenue ${u.prenom} !`, lines: ['Ton compte Nous deux est créé. Confirme ton adresse email pour recevoir tes invitations et tes résultats.'],
    button: 'Confirmer mon email', link, foot: 'Ce lien est valable 3 jours. Si tu n\'as pas créé de compte, ignore ce message.',
  }));
}

async function register(req, res, b) {
  await limit('reg:' + ip(req), 10, 3600);
  const prenom = str(b.prenom, 30, 'Le prénom'), nom = str(b.nom, 40, 'Le nom'), city = str(b.city, 40, 'La ville', false);
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'Cet email ne semble pas valide.');
  const pw = typeof b.password === 'string' ? b.password : '';
  if (pw.length < 8 || pw.length > 128) fail(400, 'Le mot de passe doit faire entre 8 et 128 caractères.');
  if (!b.consent) fail(400, 'Il faut accepter les conditions pour continuer.');
  const id = 'u_' + crypto.randomBytes(9).toString('base64url');
  // réserve l'email de façon atomique : impossible de créer deux comptes avec le même
  if (!(await kv.set('email:' + email, id, { nx: true }))) fail(409, 'Un compte existe déjà avec cet email.');
  const u = { id, prenom, nom, email, city, hash: await bcrypt.hash(pw, 11), verified: false, createdAt: now(), pwAt: now(), games: [] };
  await kv.setJSON('user:' + id, u);
  await kv.zadd('users', u.createdAt, id);
  await setSession(req, res, id);
  let mailed = false; try { mailed = await sendVerify(req, u); } catch (e) { console.error('mail', e.message); }
  json(res, 201, { user: publicUser(u), mailed });
}

async function login(req, res, b) {
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  await limit('login:' + ip(req), 30, 600);
  await limit('login:' + email, 6, 300, 'Trop d\'essais pour ce compte. Patiente 5 minutes.');
  const id = await kv.get('email:' + email);
  const u = id && await kv.getJSON('user:' + id);
  // même réponse et même durée que le compte existe ou non
  const ok = await bcrypt.compare(String(b.password || ''), u ? u.hash : DUMMY_HASH);
  if (!u || !ok) fail(401, 'Email ou mot de passe incorrect.');
  await setSession(req, res, u.id);
  json(res, 200, { user: publicUser(u) });
}

async function forgot(req, res, b) {
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  await limit('forgot:' + email, 3, 3600); await limit('forgot:' + ip(req), 10, 3600);
  const id = await kv.get('email:' + email);
  const u = id && await kv.getJSON('user:' + id);
  if (u) {
    const t = token();
    await kv.set('reset:' + sha(t), u.id, { ex: 3600 });
    try {
      await sendMail(u.email, 'Nouveau mot de passe - Nous deux', layout({
        title: 'Choisis un nouveau mot de passe', lines: [`Bonjour ${u.prenom}, tu as demandé à changer ton mot de passe.`],
        button: 'Choisir un nouveau mot de passe', link: `${baseUrl(req)}/?reset=${t}`, foot: 'Ce lien est valable 1 heure. Si ce n\'est pas toi, ignore ce message : ton mot de passe ne change pas.',
      }));
    } catch (e) { console.error('mail', e.message); }
  }
  json(res, 200, { ok: true }); // ne révèle pas si l'email existe
}

async function reset(req, res, b) {
  const t = str(b.token, 100, 'Le lien');
  const pw = typeof b.password === 'string' ? b.password : '';
  if (pw.length < 8 || pw.length > 128) fail(400, 'Le mot de passe doit faire entre 8 et 128 caractères.');
  const key = 'reset:' + sha(t), id = await kv.get(key);
  if (!id) fail(400, 'Ce lien a expiré. Refais une demande.');
  const u = await kv.getJSON('user:' + id); if (!u) fail(400, 'Compte introuvable.');
  u.hash = await bcrypt.hash(pw, 11); u.pwAt = now(); u.verified = true; // le lien prouve l'accès à la boîte mail
  await kv.setJSON('user:' + id, u); await kv.del(key);
  await setSession(req, res, id);
  json(res, 200, { user: publicUser(u) });
}

async function verify(req, res, q) {
  const id = await kv.get('verify:' + sha(String(q.get('token') || '')));
  if (id) {
    const u = await kv.getJSON('user:' + id);
    if (u) { u.verified = true; await kv.setJSON('user:' + id, u); }
    await kv.del('verify:' + sha(String(q.get('token'))));
  }
  res.statusCode = 302; res.setHeader('Location', '/?verified=' + (id ? '1' : '0')); res.end();
}

/* ---------- parties ---------- */
const gKey = id => 'game:' + id, pKey = id => `game:${id}:players`, aKey = id => `game:${id}:analysis`;
async function loadGame(id) { if (!GID_RE.test(id)) fail(404, 'Partie introuvable.'); const g = await kv.getJSON(gKey(id)); if (!g) fail(404, 'Partie introuvable.'); return g; }
async function loadPlayers(id) { return Object.values(await kv.hgetallJSON(pKey(id))).sort((a, b) => a.joinedAt - b.joinedAt); }
async function remember(u, g) {
  const fresh = await kv.getJSON('user:' + u.id); if (!fresh) return;
  fresh.games = [{ id: g.id, mode: g.mode, at: now() }, ...(fresh.games || []).filter(x => x.id !== g.id)].slice(0, 40);
  await kv.setJSON('user:' + u.id, fresh);
}

async function createGame(req, res, u, b) {
  await limit('create:' + u.id, 40, 3600);
  const m = MODE[b.mode]; if (!m) fail(400, 'Jeu inconnu.');
  const n = m.items.length;
  const qs = Array.isArray(b.qs) ? b.qs.filter(i => Number.isInteger(i) && i >= 0 && i < n) : [];
  if (!qs.length || qs.length > 12 || new Set(qs).size !== qs.length) fail(400, 'Questions invalides.');
  let id;
  for (let t = 0; t < 8; t++) {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; id = 'ND-' + Array.from(crypto.randomBytes(5), x => a[x % a.length]).join('');
    if (await kv.set(gKey(id) + ':lock', '1', { nx: true })) break; id = null;
  }
  if (!id) fail(500, 'Réessaie.');
  const g = { id, mode: m.id, qs, status: 'lobby', createdAt: now(), host: u.id, hostName: u.prenom };
  await kv.setJSON(gKey(id), g);
  await kv.hsetJSON(pKey(id), u.id, { id: u.id, name: u.prenom, joinedAt: now(), ans: {} });
  await kv.zadd('games', g.createdAt, id);
  await remember(u, g);
  json(res, 201, await gameView(g, u));
}

// Ce que voit un joueur : les réponses des autres seulement pour les questions auxquelles il a déjà répondu.
async function gameView(g, u) {
  const pl = await loadPlayers(g.id);
  const mine = pl.find(p => p.id === u.id);
  const isAdmin = roleOf(u) === 'admin';
  if (!mine && !isAdmin) return { game: { id: g.id, mode: g.mode, status: g.status, hostName: g.hostName }, players: pl.map(p => ({ id: p.id, name: p.name })), member: false };
  const done = g.status === 'done';
  const players = pl.map(p => {
    const answered = Object.keys(p.ans || {}).map(Number);
    const ans = {};
    for (const i of answered) if (p.id === u.id || isAdmin || done || (mine && mine.ans?.[i] != null)) ans[i] = p.ans[i];
    return { id: p.id, name: p.name, joinedAt: p.joinedAt, answered, ans };
  });
  return { game: g, players, analysis: await kv.getJSON(aKey(g.id)), member: true, ai: aiReady(), mail: mailReady() };
}

async function joinGame(req, res, u, id) {
  const g = await loadGame(id);
  const existing = await kv.hgetJSON(pKey(id), u.id);
  if (!existing) {
    const pl = await loadPlayers(id);
    if (pl.length >= 8) fail(409, 'Cette partie est complète (8 joueurs maximum).');
    if (g.status === 'done') fail(409, 'Cette partie est terminée.');
    await kv.hsetJSON(pKey(id), u.id, { id: u.id, name: u.prenom, joinedAt: now(), ans: {} });
  }
  await remember(u, g);
  json(res, 200, await gameView(g, u));
}

async function answerQ(req, res, u, id, b) {
  await limit('ans:' + u.id, 240, 60);
  const g = await loadGame(id);
  if (g.status === 'lobby') fail(409, 'La partie n\'a pas encore commencé.');
  const p = await kv.hgetJSON(pKey(id), u.id); if (!p) fail(403, 'Tu ne fais pas partie de cette partie.');
  const i = Number(b.i);
  if (!Number.isInteger(i) || i < 0 || i >= g.qs.length) fail(400, 'Question invalide.');
  if (p.ans?.[i] != null) fail(409, 'Tu as déjà répondu à cette question.');
  const pl = await loadPlayers(id);
  let v = b.value; if (typeof v === 'string') v = v.trim().slice(0, 600);
  if (!validAnswer(g, i, v, pl)) fail(400, 'Réponse invalide.');
  p.ans = { ...(p.ans || {}), [i]: v };
  await kv.hsetJSON(pKey(id), u.id, p);
  // partie terminée quand tout le monde a tout répondu
  pl.forEach(x => { if (x.id === u.id) x.ans = p.ans; });
  if (pl.length > 1 && pl.every(x => range(g.qs.length).every(k => x.ans?.[k] != null)) && g.status !== 'done') {
    g.status = 'done'; g.doneAt = now(); await kv.setJSON(gKey(id), g);
  }
  json(res, 200, await gameView(g, u));
}

async function startGame(req, res, u, id) {
  const g = await loadGame(id);
  if (g.host !== u.id) fail(403, 'Seule la personne qui a créé la partie peut la lancer.');
  if ((await loadPlayers(id)).length < 2) fail(409, 'Attends qu\'au moins une autre personne rejoigne.');
  if (g.status === 'lobby') { g.status = 'play'; g.startedAt = now(); await kv.setJSON(gKey(id), g); }
  json(res, 200, await gameView(g, u));
}

async function invite(req, res, u, id, b) {
  const g = await loadGame(id);
  if (!(await kv.hgetJSON(pKey(id), u.id))) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (!u.verified) fail(403, 'Confirme d\'abord ton email pour pouvoir envoyer des invitations.');
  const to = str(b.email, 200, 'L\'email').toLowerCase();
  if (!EMAIL_RE.test(to)) fail(400, 'Cet email ne semble pas valide.');
  await limit('invite:' + u.id, 15, 24 * 3600, 'Limite d\'invitations atteinte pour aujourd\'hui.');
  const link = `${baseUrl(req)}/?game=${g.id}`;
  const sent = await sendMail(to, `${u.prenom} t'invite à jouer à « ${MODE[g.mode].t} »`, layout({
    title: `${u.prenom} t'invite à jouer`, lines: [`${u.prenom} ${u.nom} t'attend sur Nous deux pour une partie de « ${MODE[g.mode].t} ».`, `Code de la partie : ${g.id}`],
    button: 'Rejoindre la partie', link, foot: 'Crée ton compte ou connecte-toi : tu entreras directement dans la partie.',
  }));
  if (!sent) fail(503, 'L\'envoi d\'emails n\'est pas configuré sur le serveur.');
  json(res, 200, { ok: true });
}

async function runAnalysis(req, res, u, id) {
  if (!aiReady()) fail(503, 'L\'analyse intelligente n\'est pas configurée sur le serveur.');
  const g = await loadGame(id);
  const pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (pl.length < 2) fail(409, 'Il faut au moins deux joueurs.');
  await limit('ai:' + id, 4, 3600, 'Analyse déjà demandée plusieurs fois. Réessaie dans une heure.');
  const data = await analyze(g, pl);
  const a = { by: u.id, at: now(), data };
  await kv.setJSON(aKey(id), a);
  json(res, 200, { analysis: a });
}

async function emailResults(req, res, u, id) {
  const g = await loadGame(id), pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  await limit('resmail:' + id, 2, 600, 'Résultats déjà envoyés. Réessaie dans quelques minutes.');
  const m = MODE[g.mode], r = compute(g, pl), an = await kv.getJSON(aKey(id));
  const lines = [];
  if (r.headline != null) lines.push(`${titleFor(m, r.headline)} : ${r.headline} % ${r.label}.`);
  (r.per.length ? r.per : r.pairs.map(x => ({ n: `${x.a} et ${x.b}`, v: x.pct }))).forEach(x => lines.push(`${x.n} : ${x.v} %`));
  if (an?.data?.resume) lines.push(an.data.resume);
  if (an?.data?.conseil) lines.push('Conseil : ' + an.data.conseil);
  let sent = 0;
  for (const p of pl) {
    const pu = await kv.getJSON('user:' + p.id);
    if (!pu?.verified) continue;
    try { if (await sendMail(pu.email, `Vos résultats « ${m.t} » - Nous deux`, layout({ title: `${pu.prenom}, voici vos résultats`, lines: [`Partie ${g.id} avec ${pl.map(x => x.name).join(', ')}.`, ...lines], button: 'Voir toutes les réponses', link: `${baseUrl(req)}/?game=${g.id}` }))) sent++; } catch (e) { console.error('mail', e.message); }
  }
  if (!mailReady()) fail(503, 'L\'envoi d\'emails n\'est pas configuré sur le serveur.');
  json(res, 200, { sent });
}

async function myGames(req, res, u) {
  json(res, 200, { games: (u.games || []).filter(x => MODE[x.mode]) });
}

/* ---------- admin ---------- */
async function adminOverview(req, res) {
  const ids = await kv.zrev('games', 300);
  const games = (await Promise.all(ids.map(async id => {
    const g = await kv.getJSON(gKey(id)); if (!g || !MODE[g.mode]) return null;
    const pl = (await loadPlayers(id)).map(p => ({ id: p.id, name: p.name, joinedAt: p.joinedAt, ans: p.ans || {}, answered: Object.keys(p.ans || {}).map(Number) }));
    return { g, pl, an: await kv.getJSON(aKey(id)) };
  }))).filter(Boolean);
  const uids = await kv.zrev('users', 1000);
  const users = (await Promise.all(uids.map(id => kv.getJSON('user:' + id)))).filter(Boolean).map(u => ({ ...publicUser(u), games: (u.games || []).length }));
  json(res, 200, { games, users });
}

/* ---------- routeur ---------- */
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname.replace(/^\/api/, '').replace(/\/$/, '') || '/';
    const method = req.method;
    // protection CSRF : les écritures doivent être du JSON venant de notre propre page
    if (method !== 'GET' && method !== 'HEAD') {
      if (!(req.headers['content-type'] || '').includes('application/json')) fail(415, 'Format non accepté.');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== (req.headers['x-forwarded-host'] || req.headers.host)) fail(403, 'Origine refusée.');
    }
    const b = method === 'POST' || method === 'PATCH' ? await readBody(req) : {};
    let mm;
    if (method === 'GET' && path === '/health') return json(res, 200, { ok: true, mail: mailReady(), ai: aiReady(), admin: !!adminEmail() });
    if (method === 'POST' && path === '/auth/register') return await register(req, res, b);
    if (method === 'POST' && path === '/auth/login') return await login(req, res, b);
    if (method === 'POST' && path === '/auth/logout') { clearSession(req, res); return json(res, 200, { ok: true }); }
    if (method === 'POST' && path === '/auth/forgot') return await forgot(req, res, b);
    if (method === 'POST' && path === '/auth/reset') return await reset(req, res, b);
    if (method === 'GET' && path === '/auth/verify') return await verify(req, res, url.searchParams);
    if (method === 'GET' && path === '/auth/me') { const u = await currentUser(req); return json(res, 200, { user: u ? publicUser(u) : null }); }

    const u = await needUser(req);
    if (method === 'POST' && path === '/auth/resend') { await limit('resend:' + u.id, 3, 3600); if (u.verified) return json(res, 200, { ok: true }); const ok = await sendVerify(req, u); return json(res, ok ? 200 : 503, ok ? { ok } : { error: 'L\'envoi d\'emails n\'est pas configuré sur le serveur.' }); }
    if (method === 'PATCH' && path === '/profile') {
      const fresh = await kv.getJSON('user:' + u.id);
      fresh.prenom = str(b.prenom, 30, 'Le prénom'); fresh.nom = str(b.nom, 40, 'Le nom'); fresh.city = str(b.city, 40, 'La ville', false);
      await kv.setJSON('user:' + u.id, fresh); return json(res, 200, { user: publicUser(fresh) });
    }
    if (method === 'GET' && path === '/games/mine') return await myGames(req, res, u);
    if (method === 'POST' && path === '/games') return await createGame(req, res, u, b);
    if ((mm = path.match(/^\/games\/(ND-[A-Z0-9]{5})(\/[a-z-]+)?$/))) {
      const [, id, action = ''] = mm;
      if (method === 'GET' && !action) return json(res, 200, await gameView(await loadGame(id), u));
      if (method === 'POST' && action === '/join') return await joinGame(req, res, u, id);
      if (method === 'POST' && action === '/start') return await startGame(req, res, u, id);
      if (method === 'POST' && action === '/answer') return await answerQ(req, res, u, id, b);
      if (method === 'POST' && action === '/invite') return await invite(req, res, u, id, b);
      if (method === 'POST' && action === '/analyze') return await runAnalysis(req, res, u, id);
      if (method === 'POST' && action === '/email-results') return await emailResults(req, res, u, id);
    }
    if (method === 'GET' && path === '/admin/overview') { await needAdmin(req); return await adminOverview(req, res); }
    fail(404, 'Route inconnue.');
  } catch (e) {
    if (e instanceof HttpError) return json(res, e.status, { error: e.message });
    console.error(e);
    json(res, 500, { error: 'Erreur du serveur. Réessaie dans un instant.' });
  }
}
