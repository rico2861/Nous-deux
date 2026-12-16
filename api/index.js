// API de Nous deux : une seule fonction Vercel qui route toutes les requêtes /api/*.
// Données dans Postgres (Supabase), tables créées automatiquement (voir lib/schema.js).
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { q, one, all, hit, db } from '../lib/db.js';
import { currentUser, setSession, clearSession, publicUser, roleOf, adminEmail, adminConfigured, toUser } from '../lib/auth.js';
import { sendMail, templates, mailReady } from '../lib/mail.js';
import { analyzeGame } from '../lib/brain.js';
import { MODE, compute, titleFor, validAnswer, pickQs, isAdult, isDuel, duelVariant, canCustom, twoOnly, seatsOf, itemOf, roundQ, isArena } from '../shared/content.js';
import { initBoard, applyMove, publicBoard, tickBoard, drawGoals } from '../shared/boards.js';
import { arenaConfig, arenaInit, arenaMove, arenaTick, arenaView, arenaRanking, isBot, describeConfig } from '../shared/arena.js';
import { settings, setting } from '../lib/settings.js';
import { generate, itemKey, qkey, seenKeysOf, COUNT, LIVE_FINAL, LIVE_GEN } from '../shared/gen.js';
import { init as liveInit, advance as liveAdvance, act as liveAct, view as liveView, turnOf as liveTurn, stats as liveStats, RULES as LIVE_RULES } from '../shared/live.js';
import { putObject, deleteObject, getObject, signedUrl, localObject, sniff, PREFIX, storageReady } from '../lib/storage.js';
import { pushReady, publicKey, saveSub, removeSub, sendPush } from '../lib/push.js';
import { duoRoutes } from '../lib/duo.js';
import { labUserRoutes, labAdminRoutes } from '../lib/lab.js';
import { nudgeList, nudgeSend, mailStop } from '../lib/nudge.js';
import { walletRoutes, handleWebhook, openSession, sweepPayments, setPaymentNotifier, externalConfirm, confirmByTransaction, alert as walletAlert } from '../lib/wallet.js';
import * as stakes from '../lib/stakes.js';
import { commissionBp } from '../lib/commission.js';
import { can } from '../lib/roles.js';
import { sameAnswer } from '../shared/lang.js';
import { logError, logWarn, logsRoutes, purgeLogs, ref as errRef } from '../lib/logs.js';
import { financeAdminRoutes } from '../lib/finance-admin.js';
import { attachReferral, validateReferralCode, referralRoutes } from '../lib/referrals.js';
import { tournamentRoutes, setTournamentHooks, onGameDone, tick as tournamentTick } from '../lib/tournaments.js';
import { track, userRoutes, adminRoutes, dailyJob, blockedIds, isBlocked, applyContent, countFlagVotes, flagCrowd } from '../lib/intel.js';

class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const fail = (s, m, code) => { throw new HttpError(s, m, code); };
const now = () => Date.now();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const GID_RE = /^ND-[A-Z0-9]{5}$/;
let dummy = null; // calculé au premier besoin : démarrage du serveur plus rapide
const dummyHash = async () => (dummy ??= await bcrypt.hash('compte-inexistant', 11)); // même temps de réponse si l'email n'existe pas

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
async function readBody(req, max = 50000) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > max) fail(413, 'Requête trop grande.'); }
  req.rawBody = raw; // gardé pour les signatures calculées sur le corps brut (confirmation DealPAM)
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
const str = (v, max, name, required = true) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(400, `${name} est obligatoire.`);
  if (s.length > max) fail(400, `${name} est trop long.`);
  return s;
};
// IP du client : sur Vercel, x-real-ip / x-vercel-forwarded-for sont posés par la plateforme (non falsifiables)
const ip = req => (req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || (process.env.VERCEL ? '' : (req.headers['x-forwarded-for'] || '').split(',')[0]) || req.socket?.remoteAddress || 'local').toString().trim();
async function limit(key, max, sec, msg) { if ((await hit(key, sec)) > max) fail(429, msg || 'Trop de tentatives. Réessaie un peu plus tard.'); }
function baseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}
async function needUser(req) {
  const u = await currentUser(req); if (!u) fail(401, 'Connecte-toi pour continuer.');
  // présence sur la plateforme (réseau « en ligne ») : notée au plus toutes les 20 s
  if (now() - (u.seenAt || 0) > 20000) { u.seenAt = now(); await q('update nous_deux.users set seen_at = $2 where id = $1', [u.id, u.seenAt]); }
  return u;
}
async function needAdmin(req) { const u = await needUser(req); if (roleOf(u) !== 'admin') fail(403, 'Accès réservé à l\'administrateur.'); return u; }
async function mailSafe(to, mail) { try { return await sendMail(to, mail); } catch (e) { logError({ level: 'warning', err: e, path: '/interne/mail' }); return false; } }

/* ---------- jetons (confirmation email, mot de passe oublié) ---------- */
async function makeToken(kind, userId, seconds) {
  const t = newToken();
  await q('insert into nous_deux.tokens (token_hash, kind, user_id, expires_at) values ($1, $2, $3, $4)', [sha(t), kind, userId, now() + seconds * 1000]);
  return t;
}
async function useToken(kind, t) {
  const r = await one('delete from nous_deux.tokens where token_hash = $1 and kind = $2 returning user_id, expires_at', [sha(String(t || '')), kind]);
  return r && r.expires_at > now() ? r.user_id : null;
}

/* ---------- comptes ---------- */
async function sendVerify(req, u) {
  const t = await makeToken('verify', u.id, 3 * 24 * 3600);
  return mailSafe(u.email, templates.verify(u, `${baseUrl(req)}/api/auth/verify?token=${t}`));
}


/* ---------- pseudos : initiales + 5 chiffres, uniques pour toujours ---------- */
const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\s'-]/g, ' ');
function initials(prenom, nom) {
  const words = (plain(prenom) + ' ' + plain(nom)).split(/[\s'-]+/).filter(Boolean);
  if (words.length >= 2) return words[0][0] + words[1][0];
  if (words.length === 1) return (words[0] + 'x').slice(0, 2);
  return 'nd';
}
async function claimPseudo(prenom, nom, userId) {
  const ini = initials(prenom, nom);
  for (let t = 0; t < 30; t++) {
    const p = ini + crypto.randomInt(10000, 100000); // ex. rb74829
    const ok = await one('insert into nous_deux.pseudo_used (pseudo, user_id, at) values ($1, $2, $3) on conflict do nothing returning pseudo', [p, userId, now()]);
    if (ok && !(await one('select 1 from nous_deux.users where lower(pseudo) = $1', [p]))) return p;
  }
  const p = ini + crypto.randomInt(100000, 10000000); // presque impossible d'arriver ici
  await q('insert into nous_deux.pseudo_used (pseudo, user_id, at) values ($1, $2, $3) on conflict do nothing', [p, userId, now()]);
  return p;
}
// anciens pseudos automatiques (prenom_12345) : passés au nouveau format, une seule fois
let pseudoMigrated = false;
async function migratePseudos() {
  if (pseudoMigrated) return; pseudoMigrated = true;
  try {
    const rows = await all(`select id, prenom, nom from nous_deux.users where role <> 'admin' and pseudo ~ '^[a-z0-9]+_[0-9a-f]{4,5}$' limit 500`);
    for (const r of rows) { const p = await claimPseudo(r.prenom, r.nom, r.id); await q('update nous_deux.users set pseudo = $2 where id = $1', [r.id, p]); }
  } catch (e) { pseudoMigrated = false; logError({ err: e, path: '/interne/pseudos' }); }
}

async function register(req, res, b) {
  await limit('reg:' + ip(req), 10, 3600);
  const prenom = str(b.prenom, 30, 'Le prénom'), nom = str(b.nom, 40, 'Le nom', false), city = str(b.city, 40, 'La ville', false);
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'Cet email ne semble pas valide.');
  const pw = typeof b.password === 'string' ? b.password : '';
  if (pw.length < 8 || pw.length > 128) fail(400, 'Le mot de passe doit faire entre 8 et 128 caractères.');
  if (!b.consent) fail(400, 'Il faut accepter les conditions pour continuer.');
  if (adminEmail() && email === adminEmail()) fail(409, 'Cet email est réservé. Choisis-en un autre.');
  const referralCode = str(b.referralCode, 20, 'Le code de parrainage', false).toUpperCase();
  const referrerId = referralCode ? await validateReferralCode(referralCode) : null;
  const id = 'u_' + crypto.randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(pw, 11);
  let row = null;
  for (let t = 0; t < 6 && !row; t++) {
    const pseudo = await claimPseudo(prenom, nom, id);
    const ownReferralCode = 'ND' + crypto.randomBytes(4).toString('hex').toUpperCase();
    try {
      row = await one(
        `insert into nous_deux.users (id, prenom, nom, email, city, hash, verified, role, pseudo, referral_code, referred_by, created_at, pw_at)
         values ($1, $2, $3, $4, $5, $6, true, 'user', $7, $8, $9, $10, $10) on conflict (email) do nothing returning *`,
        [id, prenom, nom, email, city, hash, pseudo, ownReferralCode, referrerId, now()]);
      if (!row) fail(409, 'Un compte existe déjà avec cet email.');
    } catch (e) { if (e.code !== '23505') throw e; } // pseudo déjà pris : on en tire un autre
  }
  if (!row) fail(500, 'Réessaie.');
  const u = toUser(row);
  if (referralCode) await attachReferral(u.id, referralCode);
  await setSession(req, res, u.id, !!b.remember);
  const mailed = await mailSafe(u.email, templates.welcome(u));
  await track('register', { userId: u.id, id: 'register:' + u.id });
  json(res, 201, { user: publicUser(u), mailed });
}

async function login(req, res, b) {
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  await limit('login:' + ip(req), 30, 600);
  // par email ET par IP : un attaquant ne peut pas bloquer le compte de quelqu'un depuis une autre adresse
  await limit('login:' + email + ':' + ip(req), 6, 300, 'Trop d\'essais. Patiente 5 minutes.');
  await limit('login:' + email, 50, 3600, 'Trop d\'essais sur ce compte. Réessaie dans une heure ou utilise « Mot de passe oublié ».');
  const password = String(b.password || '');
  if (adminConfigured() && email === adminEmail()) {
    const admin = await adminLogin(email, password);
    if (!admin) fail(401, 'Email ou mot de passe incorrect.');
    await setSession(req, res, admin.id, false); // session admin : jamais mémorisée
    return json(res, 200, { user: publicUser(admin) });
  }
  const u = toUser(await one('select * from nous_deux.users where email = $1', [email]));
  const ok = await bcrypt.compare(password, u ? u.hash : await dummyHash());
  if (!u || !ok) fail(401, 'Email ou mot de passe incorrect.');
  if (u.bannedAt) fail(403, 'Ce compte a été suspendu par l\'administrateur.', 'banned');
  await setSession(req, res, u.id, !!b.remember);
  json(res, 200, { user: publicUser(u) });
}

// Le compte administrateur est défini par ADMIN_EMAIL + ADMIN_PASSWORD (variables Vercel) :
// il est créé au premier login, et son mot de passe suit toujours la variable.
async function adminLogin(email, password) {
  const expected = Buffer.from(process.env.ADMIN_PASSWORD || '');
  const given = Buffer.from(password);
  const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);
  await dummyHash(); // même durée que pour un mauvais mot de passe
  if (!ok) return null;
  let row = await one('select * from nous_deux.users where email = $1', [email]);
  if (!row) {
    row = await one(`insert into nous_deux.users (id, prenom, nom, email, city, hash, verified, role, created_at, pw_at)
      values ($1, 'Admin', 'Nous deux', $2, '', $3, true, 'admin', $4, $4) returning *`,
      ['u_admin_' + crypto.randomBytes(6).toString('base64url'), email, await bcrypt.hash(password, 11), now()]);
  } else if (row.role !== 'admin') {
    row = await one(`update nous_deux.users set role = 'admin', hash = $2 where id = $1 returning *`, [row.id, await bcrypt.hash(password, 11)]);
  }
  return toUser(row);
}

async function forgot(req, res, b) {
  const email = str(b.email, 200, 'L\'email').toLowerCase();
  await limit('forgot:' + email, 3, 3600); await limit('forgot:' + ip(req), 10, 3600);
  const u = toUser(await one('select * from nous_deux.users where email = $1', [email]));
  if (u && u.role !== 'admin') {
    const t = await makeToken('reset', u.id, 3600);
    await mailSafe(u.email, templates.reset(u, `${baseUrl(req)}/?reset=${t}`));
  }
  json(res, 200, { ok: true }); // ne révèle pas si l'email existe
}

async function reset(req, res, b) {
  const t = str(b.token, 100, 'Le lien');
  const pw = typeof b.password === 'string' ? b.password : '';
  if (pw.length < 8 || pw.length > 128) fail(400, 'Le mot de passe doit faire entre 8 et 128 caractères.');
  const id = await useToken('reset', t);
  if (!id) fail(400, 'Ce lien a expiré ou a déjà servi. Refais une demande.');
  // le lien prouve l'accès à la boîte mail : l'email est aussi confirmé
  const u = toUser(await one(`update nous_deux.users set hash = $2, pw_at = $3, verified = true where id = $1 and role <> 'admin' returning *`, [id, await bcrypt.hash(pw, 11), now()]));
  if (!u) fail(400, 'Compte introuvable.');
  await setSession(req, res, id);
  await mailSafe(u.email, templates.passwordChanged(u));
  json(res, 200, { user: publicUser(u) });
}

async function verify(req, res, params) {
  const id = await useToken('verify', params.get('token'));
  if (id) {
    const u = toUser(await one('update nous_deux.users set verified = true where id = $1 and verified = false returning *', [id]));
    if (u) await mailSafe(u.email, templates.welcome(u));
  }
  res.statusCode = 302; res.setHeader('Location', '/?verified=' + (id ? '1' : '0')); res.end();
}

/* ---------- parties ---------- */
const toGame = r => r && { id: r.id, mode: r.mode, qs: r.qs, status: r.status, host: r.host, hostName: r.host_name, setter: r.setter || r.host, isPublic: !!r.public, maxPlayers: r.max_players || 2, custom: !!r.custom, rel: r.rel || 'couple', state: r.state || null, createdAt: r.created_at, startedAt: r.started_at, doneAt: r.done_at, secret: r.secret, result: r.result, nextId: r.next_id, updatedAt: r.updated_at, money: !!r.money, stake: r.stake == null ? null : Number(r.stake), commissionBp: r.commission_bp == null ? null : Number(r.commission_bp) };
async function loadGame(id) {
  if (!GID_RE.test(id)) fail(404, 'Partie introuvable.');
  const g = toGame(await one('select * from nous_deux.games where id = $1', [id]));
  if (!g || !MODE[g.mode]) fail(404, 'Partie introuvable.');
  return g;
}
async function loadPlayers(id) {
  return (await all('select user_id, name, joined_at, ans, last_seen from nous_deux.players where game_id = $1 order by joined_at', [id]))
    .map(r => ({ id: r.user_id, name: r.name, joinedAt: r.joined_at, ans: r.ans || {}, lastSeen: r.last_seen }));
}
// chaque changement fait avancer la version de la partie : les autres joueurs ne rechargent que si elle a bougé
const touch = id => q('update nous_deux.games set updated_at = $2 where id = $1', [id, now()]);
function needAdult(u, mode) {
  if (isAdult(mode) && !u.adultAt && roleOf(u) !== 'admin') fail(403, 'Ce jeu est réservé aux adultes. Confirme que tu as 18 ans ou plus.', 'adult_required');
}

// anti-triche des parties avec mise : deux comptes qui misent l'un contre l'autre depuis la même connexion
// sont signalés à l'équipe (Admin → Fraude) ; l'adresse IP n'est jamais gardée en clair (empreinte salée)
async function stakeNetwork(gameId, u, req) {
  try {
    const h = crypto.createHash('sha256').update((process.env.JWT_SECRET || 'nd') + '|' + ip(req)).digest('hex').slice(0, 32);
    await q(`create table if not exists nous_deux.stake_network (game_id text not null, user_id text not null, net text not null, at bigint not null, primary key (game_id, user_id))`);
    const same = await all(`select user_id from nous_deux.stake_network where game_id = $1 and net = $2 and user_id <> $3`, [gameId, h, u.id]);
    await q(`insert into nous_deux.stake_network (game_id, user_id, net, at) values ($1, $2, $3, $4) on conflict do nothing`, [gameId, u.id, h, now()]);
    if (same.length) await walletAlert(u.id, 'same_network_stake', 'high', { gameId, others: same.map(x => x.user_id) }, gameId);
  } catch (e) { logError({ err: e, path: '/interne/anti-triche' }); }
}
async function createGame(req, res, u, b) {
  await limit('create:' + u.id, 40, 3600);
  const m = MODE[b.mode]; if (!m || m.retired) fail(400, 'Jeu inconnu.');
  needAdult(u, m.id);
  if ((await setting('games.disabled')).includes(m.id)) fail(403, 'Ce jeu est momentanément désactivé.', 'GAME_DISABLED');
  // jeux Arena : configuration validée par le serveur (tailles et variantes autorisées par l'admin)
  let arena = null;
  if (isArena(m.id)) {
    const S = await settings();
    arena = arenaConfig(m.id, b.config || {}, { sizes: S['arena.tttSizes'] });
    if (arena.error) fail(400, arena.error);
    if (m.id === 'domino' && !S['arena.dominoVariants'].includes(arena.variant)) fail(400, 'Cette variante de domino est désactivée.');
  }
  // partie avec mise réelle : choisie AVANT la création, montant fixé ici par le serveur, chrono obligatoire (abandon ≠ blocage)
  let money = null;
  if (b.money === true) {
    if (!arena) fail(400, 'Ce jeu ne se joue pas avec mise.');
    if (!arena.timer) arena.timer = 30;
    money = await stakes.checkCreate(u, m.id, arena, b.stake);
  }
  // questions tirées au hasard côté serveur, parmi des milliers, sans reprendre celles déjà vues
  // en public, on joue souvent avec quelqu'un qu'on ne connaît pas encore
  const rel = b.rel === 'new' || b.rel === 'couple' ? b.rel : b.public ? 'new' : 'couple';
  const qs = await buildQs(m.id, [u.id], Array.isArray(b.qs) ? b.qs.length : 0, rel);
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let g = null;
  for (let t = 0; t < 8 && !g; t++) {
    const id = 'ND-' + Array.from(crypto.randomBytes(5), x => A[x % A.length]).join('');
    g = toGame(await one(
      `insert into nous_deux.games (id, mode, qs, status, host, host_name, created_at, updated_at) values ($1, $2, $3::jsonb, 'lobby', $4, $5, $6, $6)
       on conflict (id) do nothing returning *`, [id, m.id, JSON.stringify(qs), u.id, u.prenom, now()]));
  }
  if (!g) fail(500, 'Réessaie.');
  const seats = arena ? Math.max(1, arena.players - arena.bots) : twoOnly(m.id) ? 2 : Math.min(8, Math.max(2, Number.parseInt(b.maxPlayers, 10) || 2));
  await q('update nous_deux.games set max_players = $2, public = $3, rel = $4 where id = $1', [g.id, seats, !!b.public, rel]);
  g.maxPlayers = seats; g.isPublic = !!b.public; g.rel = rel;
  await q('insert into nous_deux.players (game_id, user_id, name, joined_at, last_seen) values ($1, $2, $3, $4, $4)', [g.id, u.id, u.prenom, now()]);
  await track('game_create', { userId: u.id, mode: g.mode, gameId: g.id, id: 'create:' + g.id });
  if (arena) {
    await q('update nous_deux.games set state = $2::jsonb where id = $1', [g.id, JSON.stringify({ engine: 'arena', pending: true, config: arena })]);
    if (money) {
      await q('update nous_deux.games set money = true, stake = $2, commission_bp = $3 where id = $1', [g.id, money.stake, money.bp]);
      // la mise de l'hôte est réservée tout de suite ; si son solde ne suffit pas, la partie n'existe pas
      try { await stakes.reserve(u, await loadGame(g.id), b.acceptStake, b.acceptTerms === true); }
      catch (e) { await q('delete from nous_deux.games where id = $1 and not exists (select 1 from nous_deux.game_stakes where game_id = $1)', [g.id]); throw e; }
      await stakeNetwork(g.id, u, req);
      await track('stake_game_create', { userId: u.id, mode: g.mode, gameId: g.id, id: 'stake:' + g.id });
    }
    if (seats === 1 && !money) await startNow(g.id, u); // entraînement contre l'IA : on joue tout de suite
    return json(res, 201, await gameView(await loadGame(g.id), u));
  }
  json(res, 201, await gameView(g, u));
}

// Ce que voit un joueur : les réponses des autres seulement pour les questions auxquelles il a déjà répondu.
async function gameView(g, u) {
  needAdult(u, g.mode); // jeux 18+ : même l'aperçu est réservé aux adultes confirmés
  const pl = await loadPlayers(g.id);
  const mine = pl.find(p => p.id === u.id);
  const isAdmin = roleOf(u) === 'admin';
  // spectateurs : les matchs des tournois publics se regardent (sans jamais voir les dominos cachés)
  if (!mine && !isAdmin && g.state?.engine === 'arena' && !g.state.pending && (await one(`select 1 from nous_deux.games g join nous_deux.tournaments t on t.id = g.tournament_id where g.id = $1 and t.visibility = 'public'`, [g.id]))) {
    return { game: (({ secret, state, ...x }) => x)(g), players: pl.map(p => ({ id: p.id, name: p.name })), member: false, spectator: true, arena: { ...arenaView(g.state, null, false), label: describeConfig(g.state.config) }, serverNow: now() };
  }
  if (!mine && !isAdmin) return { game: { id: g.id, mode: g.mode, status: g.status, hostName: g.hostName, money: g.money }, players: pl.map(p => ({ id: p.id, name: p.name })), member: false, ...(g.money ? { money: await stakes.stakeView(g, u), arenaLabel: g.state?.config ? describeConfig(g.state.config) : null } : {}) };
  const done = g.status === 'done';
  const live = g.state && g.state.engine === 'live';
  const players = pl.map(p => {
    const answered = Object.keys(p.ans).map(Number);
    const ans = {};
    for (const i of answered) if (p.id === u.id || isAdmin || done || (!live && mine && mine.ans[i] != null)) ans[i] = p.ans[i];
    return { id: p.id, name: p.name, joinedAt: p.joinedAt, answered, ans, online: now() - (p.lastSeen || 0) < 25000 };
  });
  const an = await one('select by_user, data, created_at from nous_deux.analyses where game_id = $1', [g.id]);
  let { secret, state, ...pub } = g; // le mot secret n'est jamais envoyé à celui qui doit deviner
  // Puissance 4 avec chrono : le tour passe tout seul après 15 s, constaté à la lecture
  if (MODE[g.mode].k === 'board' && g.status === 'play') { const t = tickBoard(state, now()); if (t !== state && await one(`update nous_deux.games set state = $2::jsonb, updated_at = $4 where id = $1 and (state->>'seq')::int = $3 returning id`, [g.id, JSON.stringify(t), state.seq, now()])) state = t; }
  // Arena : le temps passe à la lecture (manche suivante, robots, chrono), enregistré sans écraser un coup concurrent
  if (isArena(g.mode) && g.status === 'play' && state && !state.pending) { const t = arenaTick(state, now()); if (t !== state && await one(`update nous_deux.games set state = $2::jsonb, updated_at = $4 where id = $1 and (state->>'seq')::int = $3 returning id`, [g.id, JSON.stringify(t), state.seq, now()])) { await arenaRecord(g, state, t); state = t; } }
  // jeux en direct : la bonne réponse (énigmes) reste au serveur jusqu'à la fin de la partie
  if (live && state.phase !== 'results' && Array.isArray(pub.qs)) pub.qs = pub.qs.map(it => (it && typeof it === 'object' && 'ok' in it ? (({ ok, ...x }) => x)(it) : it));
  return {
    game: pub, players, analysis: an && { by: an.by_user, at: an.created_at, data: an.data }, member: true, ai: true, mail: mailReady(),
    ...(g.money ? { money: await stakes.stakeView(g, u) } : {}),
    ...(live ? { live: { ...liveView(state, u.id), ...(state.phase === 'results' ? { stats: liveStats(state), record: await liveRecord(g, state), title: LIVE_RULES[state.game].title?.(state.score.total, state) } : {}) }, serverNow: now() } : {}),
    ...(MODE[g.mode].k === 'q25' ? { q25: await q25View(g, u, isAdmin) } : {}),
    ...(g.mode === 'flag' && live ? { crowd: await flagCrowd(g) } : {}),
    ...(isDuel(g) && !live ? { duel: await duelView(g, u, isAdmin, pl) } : {}),
    ...(isArena(g.mode) ? { arena: state?.pending ? { pending: true, config: state.config, label: describeConfig(state.config) } : { ...arenaView(state, u.id, isAdmin), label: describeConfig(state.config) }, serverNow: now() } : {}),
    ...(MODE[g.mode].k === 'board' ? { board: publicBoard(state, pl.findIndex(p => p.id === u.id), secret, isAdmin), serverNow: now() } : {}),
  };
}

/* ---------- jeu « 25 questions » ---------- */
const Q25_MAX = 25;
/* 25 questions « Le mot mystère » : mode classique (25) ou rapide (10), catégorie annoncée, indice payant
   (l'indice, écrit par celui qui connaît le mot, coûte 3 questions). Options rangées dans games.state. */
export const Q25_CATS = ['Personne', 'Animal', 'Objet', 'Lieu', 'Nourriture', 'Film ou série', 'Métier', 'Souvenir à nous'];
const Q25_HINT_COST = 3;
const q25Max = g => (g.state && g.state.max) || Q25_MAX;
const q25Used = (g, moves) => moves.length + (g.state && g.state.hint ? Q25_HINT_COST : 0);
const QA = ['oui', 'non', 'parfois', 'chaud', 'sais-pas'], GA = ['correct', 'faux'];
const normWord = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|un|une|l|des|du|de la|d) /, '').replace(/s$/, '');
async function loadMoves(id) {
  return (await all('select id, user_id, kind, text, answer, created_at from nous_deux.moves where game_id = $1 order by id', [id]))
    .map(r => ({ id: Number(r.id), by: r.user_id, kind: r.kind, text: r.text, answer: r.answer, at: r.created_at }));
}
async function q25View(g, u, isAdmin) {
  const moves = await loadMoves(g.id);
  const show = g.setter === u.id || g.status === 'done' || isAdmin;
  // le score entre ces deux joueurs, toutes parties de 25 questions confondues
  const pl = await loadPlayers(g.id);
  let series = null;
  if (pl.length === 2) {
    const rows = await all(`select g.result, coalesce(g.setter, g.host) as setter from nous_deux.games g
       where g.mode = 'q25' and g.status = 'done' and g.result is not null
         and exists (select 1 from nous_deux.players p where p.game_id = g.id and p.user_id = $1)
         and exists (select 1 from nous_deux.players p where p.game_id = g.id and p.user_id = $2)`, [pl[0].id, pl[1].id]);
    const w = { [pl[0].id]: 0, [pl[1].id]: 0 };
    for (const r of rows) { const win = r.result === 'chooser' ? r.setter : pl.find(p => p.id !== r.setter)?.id; if (win in w) w[win]++; }
    series = pl.map(p => ({ id: p.id, name: p.name, wins: w[p.id] }));
  }
  const o = g.state || {};
  return { secretSet: !!g.secret, secret: show ? g.secret : null, moves, used: q25Used(g, moves), max: q25Max(g), cat: o.cat || null, hint: o.hint || null, hintCost: Q25_HINT_COST, cats: Q25_CATS, result: g.result, nextId: g.nextId, series };
}
async function needQ25(id, u) {
  const g = await loadGame(id);
  if (MODE[g.mode].k !== 'q25') fail(400, 'Action réservée au jeu 25 questions.');
  if (!(await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]))) fail(403, 'Tu ne fais pas partie de cette partie.');
  return g;
}
async function finish(g, result) {
  const r = await one(`update nous_deux.games set status = 'done', done_at = $2, result = $3, updated_at = $2 where id = $1 and status <> 'done' returning id, tournament_id`, [g.id, now(), result]);
  if (r) await notifyDone(g.id);
  if (r?.tournament_id) await onGameDone(g.id).catch(e => logError({ err: e, path: '/interne/tournoi', gameId: g.id }));
  if (r) await settleMoney(g.id).catch(e => logError({ err: e, path: '/interne/mises', gameId: g.id }));
}
setPaymentNotifier((uid2, text) => notify(uid2, 'wallet', 'Wallet', text, null, null));
/* ---------- parties avec mise : règlement à partir du seul état serveur du moteur de jeu ---------- */
async function settleMoney(id) {
  const g = await loadGame(id);
  if (!g.money) return null;
  if (g.result === 'cancelled') return stakes.cancelAll(id, 'partie annulée');
  const st = g.state;
  if (!st || st.engine !== 'arena' || st.pending || !st.over) return null;
  const seats = st.winner ? (st.winner.team != null ? st.seats.map((_, i) => i).filter(i => i % 2 === st.winner.team) : [st.winner.seat]) : [];
  const winners = seats.map(i => st.seats[i]).filter(x => x && !isBot(x));
  return stakes.settle(g, winners, st.roundWinner?.how === 'forfait' ? 'forfait' : winners.length ? 'jeu' : 'égalité');
}
// annule une partie avec mise (jamais commencée, interrompue ou invalidée) : chaque mise est rendue
async function cancelMoneyGame(id, reason, by) {
  await q(`update nous_deux.games set status = 'done', done_at = $2, result = 'cancelled', updated_at = $2 where id = $1 and status <> 'done'`, [id, now()]);
  const r = await stakes.cancelAll(id, reason, by);
  for (const p of await loadPlayers(id)) await notify(p.id, 'done', 'Partie avec mise annulée', `${reason} : ta mise t'a été rendue.`, id, null);
  return r;
}
// entretien : salons avec mise jamais complétés (2 h), parties figées (le chrono avance), règlements manquants
let maintAt = 0;
const within = (ms, job) => Promise.race([Promise.resolve().then(job).catch(() => {}), new Promise(r => setTimeout(r, ms))]);
const LOBBY_TTL = 2 * 3600_000; // salon avec mise jamais complété : annulé et remboursé au bout de 2 h
async function moneyMaintenance() {
  const t = now();
  for (const r of await all(`select id from nous_deux.games where money and status = 'lobby' and created_at < $1 limit 20`, [t - LOBBY_TTL])) await cancelMoneyGame(r.id, 'partie jamais complétée', null).catch(() => {});
  for (const r of await all(`select id from nous_deux.games where money and status = 'play' and updated_at < $1 limit 20`, [t - 120_000])) {
    const g = await loadGame(r.id); const st = g.state;
    if (!st || st.pending) continue;
    const nx = arenaTick(st, t);
    if (nx !== st && await one(`update nous_deux.games set state = $2::jsonb, updated_at = $4 where id = $1 and (state->>'seq')::int = $3 returning id`, [g.id, JSON.stringify(nx), st.seq, t])) await arenaRecord(g, st, nx).catch(() => {});
  }
  for (const r of await all(`select g.id from nous_deux.games g where g.money and g.status = 'done' and not exists (select 1 from nous_deux.game_settlements s where s.game_id = g.id and (s.ledger_txn is not null or s.outcome <> 'win')) limit 20`)) await settleMoney(r.id).catch(() => {});
}
// un joueur quitte un salon avec mise avant le début : sa mise lui est rendue
async function leaveLobby(req, res, u, id) {
  const g = await loadGame(id);
  if (g.status !== 'lobby') fail(409, 'La partie a commencé : tu peux abandonner depuis la partie.');
  if (g.host === u.id) fail(409, 'Tu as créé la partie : annule-la pour récupérer ta mise (possible tant que personne d\'autre n\'a misé).');
  if (g.money) fail(409, 'Tu as misé : on ne peut plus revenir en arrière. Si la partie ne se complète pas dans les 2 h, toutes les mises sont rendues.', 'STAKES_LOCKED');
  const r = await one('delete from nous_deux.players where game_id = $1 and user_id = $2 and (select status from nous_deux.games where id = $1) = \'lobby\' returning user_id', [id, u.id]);
  if (!r) fail(409, 'Tu ne fais pas partie de ce salon.');
  if (g.money) await stakes.refundOne(id, u.id, 'salon quitté', u.id);
  await touch(id);
  json(res, 200, { ok: true });
}
/* ---------- tournois : le moteur demande au serveur de créer les parties et de lire leur vainqueur ---------- */
setTournamentHooks({
  notify: (...a) => notify(...a),
  async createMatchGame(t, m) {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const id = 'ND-' + Array.from(crypto.randomBytes(5), x => A[x % A.length]).join('');
    const names = Object.fromEntries((await all('select id, prenom from nous_deux.users where id = any($1::text[])', [[m.a, m.b]])).map(r => [r.id, r.prenom]));
    await q(`insert into nous_deux.games (id, mode, qs, status, host, host_name, created_at, updated_at, max_players, tournament_id, state) values ($1, $2, '[]'::jsonb, 'lobby', $3, $4, $5, $5, 2, $6, $7::jsonb)`,
      [id, t.mode, m.a, names[m.a] || 'Joueur', now(), t.id, JSON.stringify({ engine: 'arena', pending: true, config: { ...t.config, players: 2, bots: 0, teams: false } })]);
    let k = 0; for (const p of [m.a, m.b]) await q('insert into nous_deux.players (game_id, user_id, name, joined_at, last_seen) values ($1, $2, $3, $4, 0)', [id, p, names[p] || 'Joueur', now() + k++]);
    await startNow(id, null);
    return id;
  },
  // vainqueur d'une partie de match ; au délai : celui qui mène, sinon celui qui a joué le plus de coups
  async winnerOf(gid, m, deadline = false) {
    if (!gid) return null;
    const g = await loadGame(gid), st = g.state;
    if (!st || st.engine !== 'arena' || st.pending) return null;
    const scoreOf = i => (st.teamScores ? st.teamScores[i % 2] : st.scores[i]);
    if (st.over && st.winner) { const w = st.seats[st.winner.seat ?? st.winner.team]; return { winner: w, how: st.roundWinner?.how === 'forfait' ? 'forfait' : 'jeu', score: { [st.seats[0]]: scoreOf(0), [st.seats[1]]: scoreOf(1) } }; }
    if (!deadline) return null;
    const s0 = scoreOf(0), s1 = scoreOf(1);
    let w = s0 > s1 ? 0 : s1 > s0 ? 1 : null;
    if (w == null) { const mv = i => (st.moves || st.history || []).filter(x => x.seat === i).length + (st.chain || []).filter(x => x.by === i).length; w = mv(0) > mv(1) ? 0 : mv(1) > mv(0) ? 1 : null; }
    await finish(g, w == null ? null : st.seats[w]).catch(() => {});
    return w == null ? null : { winner: st.seats[w], how: 'délai', score: { [st.seats[0]]: s0, [st.seats[1]]: s1 } };
  },
});

/* ---------- notifications (lues = effacées de la liste) ---------- */
async function notify(userId, kind, title, body, gameId, fromUser, urlPath = null) {
  if (!userId) return;
  try {
    await q(`insert into nous_deux.notifications (id, user_id, kind, title, body, game_id, from_user, url, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      ['n_' + crypto.randomBytes(9).toString('base64url'), userId, kind, String(title).slice(0, 120), body ? String(body).slice(0, 200) : null, gameId || null, fromUser || null, urlPath || null, now()]);
    // push : arrive aussi sur le téléphone quand l'application est fermée
    await sendPush(userId, { title: String(title).slice(0, 120), body: body ? String(body).slice(0, 200) : '', tag: gameId ? 'game-' + gameId : kind, url: urlPath || (gameId ? '/?game=' + gameId : '/') });
  } catch (e) { logError({ level: 'warning', err: e, path: '/interne/notification' }); }
}
async function recordResult(x) {
  await q(`insert into nous_deux.results (id, game_id, mode, round, winner, loser, draw, detail, at) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) on conflict (id) do nothing`,
    [x.id, x.gameId, x.mode, x.round || 0, x.winner || null, x.loser || null, !!x.draw, JSON.stringify(x.detail || null), now()]);
}
async function notifyDone(gid) {
  const g = await loadGame(gid);
  {
    // vainqueur de la partie (duels en direct, 25 questions) : gardé pour les statistiques de victoires
    const pl = await loadPlayers(gid), st = g.state;
    if (st && st.engine === 'live' && st.phase === 'results' && LIVE_RULES[st.game]?.duel && pl.length === 2) {
      const w = liveStats(st).winner || null;
      await recordResult({ id: gid + ':game', gameId: gid, mode: g.mode, winner: w, loser: w ? pl.find(p => p.id !== w)?.id : null, draw: !w, detail: { scores: st.score.per } });
    }
    if (MODE[g.mode].k === 'q25' && g.result && pl.length === 2) {
      const setter = g.setter || g.host, guesser = pl.find(p => p.id !== setter)?.id;
      const w = g.result === 'guesser' ? guesser : setter;
      await recordResult({ id: gid + ':game', gameId: gid, mode: g.mode, winner: w, loser: pl.find(p => p.id !== w)?.id, detail: { result: g.result } });
    }
  }
  const completed = !g.state || g.state.engine !== 'live' || g.state.phase === 'results';
  await track(completed ? 'game_end' : 'game_abandon', { mode: g.mode, gameId: gid, id: 'end:' + gid, data: { ms: g.startedAt ? now() - g.startedAt : null } });
  if (completed) await countFlagVotes(g);
  for (const p of await loadPlayers(gid)) await notify(p.id, 'done', `Partie terminée : ${MODE[g.mode].t}`, 'Les résultats sont prêts.', gid, null);
}
async function myNotifications(req, res, u) {
  const rows = await all(`select n.id, n.kind, n.title, n.body, n.game_id, n.url, n.created_at, f.prenom as from_prenom, f.pseudo as from_pseudo
     from nous_deux.notifications n left join nous_deux.users f on f.id = n.from_user
     where n.user_id = $1 and n.read_at is null order by n.created_at desc limit 30`, [u.id]);
  json(res, 200, { notifications: rows.map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, gameId: r.game_id, url: r.url || null, at: Number(r.created_at), from: r.from_pseudo ? { prenom: r.from_prenom, pseudo: r.from_pseudo } : null })) });
}
// Marque comme lues : une notification ({id}), celles d'une partie ({gameId}) ou toutes ({all:true}).
async function readNotifications(req, res, u, b) {
  const t = now();
  if (b.all) await q('update nous_deux.notifications set read_at = $2 where user_id = $1 and read_at is null', [u.id, t]);
  else if (b.gameId) await q('update nous_deux.notifications set read_at = $3 where user_id = $1 and game_id = $2 and read_at is null', [u.id, String(b.gameId).slice(0, 12), t]);
  else await q('update nous_deux.notifications set read_at = $3 where user_id = $1 and id = $2 and read_at is null', [u.id, String(b.id || '').slice(0, 40), t]);
  json(res, 200, { ok: true });
}

/* ---------- trouver un partenaire : parties publiques en attente de joueurs ---------- */
// Réglages de la salle d'attente (hôte seulement) : nombre de places et visibilité.
async function gameSettings(req, res, u, id, b) {
  const g = await loadGame(id);
  if (g.host !== u.id) fail(403, 'Seule la personne qui a lancé la partie peut changer ces réglages.');
  if (g.status !== 'lobby') fail(409, 'La partie a déjà commencé.');
  if (g.money && (b.config || b.maxPlayers != null)) fail(409, 'Les réglages d\'une partie avec mise sont fixés à sa création : chacun a accepté ces conditions.');
  const count = (await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id])).n;
  let seats = g.maxPlayers;
  if (b.maxPlayers != null) {
    seats = twoOnly(g.mode) ? 2 : Math.min(8, Math.max(2, Number.parseInt(b.maxPlayers, 10) || 2));
    if (seats < count) fail(409, `Il y a déjà ${count} joueurs dans la partie.`);
  }
  if (isArena(g.mode)) {
    // Arena : la configuration (plateau, joueurs, robots…) fixe le nombre de places
    const S = await settings();
    const cfg = b.config ? arenaConfig(g.mode, { ...(g.state?.config || {}), ...b.config }, { sizes: S['arena.tttSizes'] }) : g.state?.config;
    if (!cfg || cfg.error) fail(400, cfg?.error || 'Configuration invalide.');
    if (g.mode === 'domino' && !S['arena.dominoVariants'].includes(cfg.variant)) fail(400, 'Cette variante de domino est désactivée.');
    seats = Math.max(1, cfg.players - cfg.bots);
    if (seats < count) fail(409, `Il y a déjà ${count} joueurs dans la partie : ajoute des places ou retire des robots.`);
    await q('update nous_deux.games set state = $2::jsonb where id = $1', [id, JSON.stringify({ engine: 'arena', pending: true, config: cfg })]);
  }
  const pub = b.public == null ? g.isPublic : !!b.public;
  let custom = g.custom;
  if (b.custom != null) { if (b.custom && !canCustom(g.mode)) fail(400, 'Ce jeu ne propose pas de questions personnalisées.'); custom = !!b.custom; }
  let rel = g.rel;
  if (b.rel === 'new' || b.rel === 'couple') rel = b.rel;
  await q('update nous_deux.games set max_players = $2, public = $3, custom = $5, rel = $6, updated_at = $4 where id = $1', [id, seats, pub, now(), custom, rel]);
  // le type de relation change : on retire des questions adaptées
  if (rel !== g.rel && !['q25', 'open', 'duel', 'board'].includes(MODE[g.mode].k) && !MODE[g.mode].order) {
    const ids = (await loadPlayers(id)).map(p => p.id);
    await q('update nous_deux.games set qs = $2::jsonb where id = $1', [id, JSON.stringify(await buildQs(g.mode, ids, g.qs.length, rel))]);
  }
  json(res, 200, await gameView(await loadGame(id), u));
}

// Les parties ouvertes : en attente, places libres, hôte actif ces 15 dernières minutes. Triées par recommandation.
async function lobby(req, res, u) {
  const t = now();
  const rows = await all(
    `select g.id, g.mode, g.created_at, g.max_players, g.host, g.money, g.stake, h.prenom, h.pseudo, hp.last_seen,
            (select count(*)::int from nous_deux.players p where p.game_id = g.id) as n,
            exists (select 1 from nous_deux.players p where p.game_id = g.id and p.user_id = $1) as mine
     from nous_deux.games g join nous_deux.users h on h.id = g.host
     left join nous_deux.players hp on hp.game_id = g.id and hp.user_id = g.host
     where g.public and g.status = 'lobby' and g.created_at > $2 and h.banned_at is null
     order by g.created_at desc limit 80`, [u.id, t - 3 * 3600_000]);
  // mes habitudes : jeux joués et partenaires connus, pour recommander
  const fav = await all(`select g.mode, count(*)::int as n from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1 group by g.mode order by n desc limit 5`, [u.id]);
  const known = new Set((await all(`select distinct p2.user_id from nous_deux.players p1 join nous_deux.players p2 on p2.game_id = p1.game_id and p2.user_id <> p1.user_id where p1.user_id = $1`, [u.id])).map(r => r.user_id));
  const favModes = fav.map(f => f.mode);
  const open = [], mine = [];
  const block = await blockedIds(u.id);
  for (const r of rows) {
    if (!MODE[r.mode] || block.has(r.host)) continue;
    const seen = Number(r.last_seen || 0), online = t - seen < 60_000;
    const max = twoOnly(r.mode) ? 2 : r.max_players;
    const item = { id: r.id, mode: r.mode, at: Number(r.created_at), host: { prenom: r.prenom, pseudo: r.pseudo, online, known: known.has(r.host) }, players: r.n, max, adult: isAdult(r.mode), stake: r.money ? Number(r.stake) / 100 : null };
    if (r.host === u.id) { mine.push(item); continue; }
    if (r.mine || r.n >= max || t - seen > 15 * 60_000) continue;
    if (item.adult && !u.adultAt) continue; // 18+ : visible seulement pour les adultes confirmés
    const why = [];
    let score = online ? 30 : 0;
    if (favModes.includes(r.mode)) { score += 12 - favModes.indexOf(r.mode) * 2; why.push('un de tes jeux préférés'); }
    if (item.host.known) { score += 8; why.push('vous avez déjà joué ensemble'); }
    if (online) why.unshift('en ligne maintenant');
    score += Math.max(0, 10 - (t - item.at) / 60_000 / 3); // les plus récentes d'abord
    open.push({ ...item, score, why });
  }
  open.sort((a, b) => b.score - a.score);
  open.forEach((x, i) => { x.recommended = i < 3 && x.score >= 30; delete x.score; });
  // jeux à proposer pour lancer sa propre partie publique
  const trending = (await all(`select mode, count(*)::int as n from nous_deux.games where created_at > $1 group by mode order by n desc limit 6`, [t - 7 * 86400_000])).map(r => r.mode);
  const suggest = [...new Set([...favModes, ...trending, 'q25', 'sync', 'wyl', 'flag'])].filter(m => MODE[m] && m !== 'open' && (!isAdult(m) || u.adultAt)).slice(0, 4);
  // vraies personnes connectées en ce moment (toi compris), pas seulement les hôtes des parties ouvertes
  const online = (await one(`select count(*)::int as n from nous_deux.users where role <> 'admin' and banned_at is null and seen_at > $1`, [t - 90_000])).n;
  json(res, 200, { open, mine, suggest, online });
}

/* ---------- mes joueurs : les personnes avec qui on a déjà joué ---------- */
async function myPlayers(req, res, u) {
  const rows = await all(
    `select o.id, o.prenom, o.pseudo, count(distinct p1.game_id)::int as games, max(g.created_at) as last, max(o.seen_at) as seen
     from nous_deux.players p1
     join nous_deux.players p2 on p2.game_id = p1.game_id and p2.user_id <> p1.user_id
     join nous_deux.users o on o.id = p2.user_id
     join nous_deux.games g on g.id = p1.game_id
     where p1.user_id = $1 and o.banned_at is null and o.role <> 'admin'
     group by o.id, o.prenom, o.pseudo order by count(distinct p1.game_id) desc, max(g.created_at) desc limit 60`, [u.id]);
  const t = now(), block = await blockedIds(u.id);
  json(res, 200, { players: rows.filter(r => !block.has(r.id)).map(r => ({ id: r.id, prenom: r.prenom, pseudo: r.pseudo, games: r.games, last: Number(r.last), online: !!r.seen && t - Number(r.seen) < 90000 })) });
}


/* ---------- questions générées ---------- */
async function seenKeys(ids) {
  if (!ids.length) return new Set();
  return new Set((await all('select k from nous_deux.seen_q where user_id = any($1::text[])', [ids])).map(r => r.k));
}
async function markSeen(ids, items, mode) {
  const keys = seenKeysOf(mode, items);
  if (!keys.length) return;
  for (const uid of ids) {
    await q('insert into nous_deux.seen_q (user_id, k, at) select $1, unnest($2::text[]), $3 on conflict do nothing', [uid, keys, now()]);
    if (Math.random() < 0.05) await q(`delete from nous_deux.seen_q where user_id = $1 and at < coalesce((select at from nous_deux.seen_q where user_id = $1 order by at desc offset 3000 limit 1), 0)`, [uid]);
  }
}
async function buildQs(mode, ids, wanted, rel = 'couple') {
  const m = MODE[mode];
  if (m && LIVE_RULES[mode] && LIVE_RULES[mode].items) return LIVE_RULES[mode].items(LIVE_RULES[mode].rounds); // ex. pierre-feuille-ciseaux, action ou vérité : pas de questions tirées
  if (m && LIVE_RULES[mode] && LIVE_GEN[mode]) { const seen = await seenKeys(ids); const items = await applyContent(mode, LIVE_GEN[mode](LIVE_RULES[mode].rounds, seen, rel), seen); await markSeen(ids, items, mode); return items; }
  if (!m || m.k === 'q25' || m.k === 'open' || m.k === 'duel') return [];
  if (m.order) return m.items.map((_, i) => i); // 36 questions, 5-4-3-2-1 : un ordre qui a du sens
  if (LIVE_RULES[mode]) { // jeux du moteur « en direct » : nombre de manches fixé par leurs règles
    const seen = await seenKeys(ids);
    const items = await applyContent(mode, generate(mode, m.items, LIVE_RULES[mode].rounds - 1, seen, rel).concat([LIVE_FINAL[mode](seen, rel)]), seen);
    await markSeen(ids, items, mode);
    return items;
  }
  const n = Math.min(12, Math.max(3, wanted || COUNT[mode] || (m.k === 'text' ? 8 : 10)));
  const items = generate(mode, m.items, n, await seenKeys(ids), rel);
  await markSeen(ids, items, mode);
  return items;
}

/* ---------- départ d'une partie (bouton, ou automatiquement quand toutes les places sont prises) ---------- */
async function startNow(id, by) {
  const g0 = await loadGame(id);
  if (g0.money && !(await stakes.ready(g0))) return false;   // toutes les places prises, toutes les mises réservées
  const s = await one(`update nous_deux.games set status = 'play', started_at = $2, updated_at = $2 where id = $1 and status = 'lobby' and mode <> 'open' returning id`, [id, now()]);
  if (!s) return false;
  const g = await loadGame(id);
  await track('game_start', { userId: by ? by.id : null, mode: g.mode, gameId: id, id: 'start:' + id });
  if (isDuel(g) && !isLive(g)) await newRound(g, 0);
  if (MODE[g.mode].k === 'board') await q('update nous_deux.games set state = $2::jsonb where id = $1', [id, JSON.stringify(initBoard(MODE[g.mode].v, 0, { now: now(), goals: drawGoals() }))]);
  if (isLive(g)) await startLive(g);
  if (isArena(g.mode)) await startArena(g);
  for (const p of await loadPlayers(id)) if (!by || p.id !== by.id) await notify(p.id, 'start', `La partie commence : ${MODE[g.mode].t}`, by ? `${by.prenom} a lancé la partie.` : 'Tout le monde est là : à vous de jouer !', id, by ? by.id : null);
  return true;
}

/* ---------- Nous Deux Arena (Morpion Arena, Domino Arena) : N joueurs, robots, équipes ---------- */
async function startArena(g) {
  const cfg = g.state?.config || arenaConfig(g.mode, {});
  const humans = (await loadPlayers(g.id)).map(p => p.id);
  // places non occupées par un humain : prises par des robots (au plus 5)
  const st = arenaTick(arenaInit({ ...cfg, players: Math.max(cfg.players, humans.length) }, humans, now()), now());
  await q('update nous_deux.games set state = $2::jsonb, updated_at = $3 where id = $1', [g.id, JSON.stringify(st), now()]);
}
// enregistre les manches terminées et la fin de partie (résultats, statistiques, tournois)
async function arenaRecord(g, before, after) {
  const pl = after.seats, uid = i => (isBot(pl[i]) ? null : pl[i]);
  for (const h of after.history.slice((before.history || []).length)) {
    const w = h.winner || {};
    const seatsWon = w.team != null ? pl.map((_, i) => i).filter(i => i % 2 === w.team) : Array.isArray(w.seats) ? w.seats : w.seat != null ? [w.seat] : [];
    const losers = pl.map((_, i) => i).filter(i => !seatsWon.includes(i));
    const duel = seatsWon.length === 1 && losers.length === 1;
    await recordResult({ id: `${g.id}:a${h.round}`, gameId: g.id, mode: g.mode, round: h.round, winner: seatsWon.length ? uid(seatsWon[0]) : null, loser: duel ? uid(losers[0]) : null, draw: !seatsWon.length,
      detail: { team: w.team ?? null, winners: seatsWon.map(uid), losers: losers.map(uid), points: h.points ?? null, how: h.how || null } });
  }
  if (after.over && !before.over) {
    const rank = arenaRanking(after);
    await finish(g, rank[0] ? rank[0].seats.map(i => (isBot(pl[i]) ? after.names[pl[i]] : pl[i])).join(',') : null);
  }
}
async function arenaAct(req, res, u, id, b) {
  await limit('arena:' + u.id, 240, 60);
  const g = await loadGame(id);
  if (!isArena(g.mode)) fail(400, 'Ce jeu n\'est pas un jeu Arena.');
  if (g.status !== 'play' || !g.state || g.state.pending) fail(409, 'La partie n\'a pas commencé.');
  const base = arenaTick(g.state, now());
  const r = arenaMove(base, u.id, b.move || {}, now());
  if (r.error) fail(400, r.error);
  const next = arenaTick(r.state, now());
  // ordre des coups garanti : un coup joué sur un état périmé est refusé (deux coups simultanés : un seul passe)
  const ok = await one(`update nous_deux.games set state = $2::jsonb, updated_at = $4 where id = $1 and (state->>'seq')::int = $3 returning id`, [id, JSON.stringify(next), g.state.seq, now()]);
  if (!ok) fail(409, 'Quelqu\'un vient de jouer : la page se met à jour.');
  if (b.move?.type !== 'react') { await track('first_action', { userId: u.id, mode: g.mode, gameId: id, id: `first:${id}:${u.id}` }); await arenaRecord(g, g.state, next); }
  json(res, 200, await gameView(await loadGame(id), u));
}

/* ---------- moteur « en direct » (Ceci ou cela pour commencer) ----------
   L'état de la partie vit dans games.state ; le serveur seul fait avancer le temps, compte les points
   et décide des révélations. Pas de tâche de fond : le temps avance à chaque lecture ou action (lazy). */
const isLive = g => !!LIVE_RULES[g.mode] && !g.custom;
const ONLINE_MS = 25000;
async function startLive(g) {
  const pl = await loadPlayers(g.id);
  const t = now();
  // « En direct » si tout le monde est là au départ, sinon « À ton rythme »
  const live = pl.length > 1 && pl.every(p => p.lastSeen && t - p.lastSeen < ONLINE_MS);
  const st = liveInit(g.mode, pl, { live, now: t, n: g.qs.length, items: g.qs.map((_, i) => { const it = itemOf(g, i); return typeof it === 'string' ? { q: it } : it; }) });
  await q('update nous_deux.games set state = $2::jsonb, updated_at = greatest(updated_at + 1, $3) where id = $1', [g.id, JSON.stringify(st), t]);
}
const seenOf = pl => Object.fromEntries(pl.map(p => [p.id, p.lastSeen || null]));
// écriture sûre : on relit, on applique, on n'écrit que si personne n'a écrit entre-temps (version)
async function mutateLive(id, fn) {
  for (let t = 0; t < 8; t++) {
    const row = await one('select state, status from nous_deux.games where id = $1', [id]);
    const st = row && row.state;
    if (!st || st.engine !== 'live') return { state: st };
    const out = fn(st);
    if (out.error) return out;
    if (out.state === st) return { state: st };
    const ok = await one(`update nous_deux.games set state = $2::jsonb, updated_at = greatest(updated_at + 1, $3)
      where id = $1 and (state->>'ver')::int = $4 returning id`, [id, JSON.stringify(out.state), now(), st.ver]);
    if (ok) { await afterLive(id, st, out.state); return { state: out.state }; }
  }
  fail(409, 'Trop d\'actions en même temps : réessaie.', 'BUSY');
}
// conséquences d'un changement d'état : réponses recopiées pour l'historique, fin de partie
async function afterLive(id, before, st) {
  for (const res of st.results.slice(before.results.length))
    for (const [uid, c] of Object.entries(res.a)) if (c != null) {
      const v = LIVE_RULES[st.game].legacy ? LIVE_RULES[st.game].legacy(st, c) : c;
      await q(`update nous_deux.players set ans = ans || jsonb_build_object($3::text, $4::jsonb) where game_id = $1 and user_id = $2 and not (ans ? $3::text)`, [id, uid, String(res.r), JSON.stringify(v)]);
    }
  if (st.phase === 'results' && before.phase !== 'results') {
    if (await one(`update nous_deux.games set status = 'done', done_at = $2 where id = $1 and status <> 'done' returning id`, [id, now()])) await notifyDone(id);
  }
}
async function tickLive(id) {
  const pl = await loadPlayers(id);
  return mutateLive(id, st => ({ state: liveAdvance(st, now(), seenOf(pl)) }));
}
async function liveAction(req, res, u, id, b) {
  await limit('act:' + u.id, 300, 60);
  const g = await loadGame(id);
  const pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.', 'NOT_PLAYER');
  if (!g.state || g.state.engine !== 'live') fail(409, 'Cette partie n\'utilise pas ce mode.', 'NOT_LIVE');
  const aid = String(b.action_id || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(aid)) fail(400, 'Identifiant d\'action manquant.', 'BAD_ACTION_ID');
  // idempotence : une action renvoyée (réseau coupé) n'a jamais d'effet deux fois
  if (Math.random() < 0.02) await q('delete from nous_deux.actions_done where created_at < $1', [now() - 86400000]);
  const fresh = await one('insert into nous_deux.actions_done (id, game_id, user_id, created_at) values ($1, $2, $3, $4) on conflict do nothing returning id', [g.id + ':' + aid, id, u.id, now()]);
  if (b.type === 'answer') await track('first_action', { userId: u.id, mode: g.mode, gameId: id, id: `first:${id}:${u.id}` });
  // « Passer » : compté par question pour repérer celles qu'on évite
  if (b.type === 'answer' && b.payload?.pass === true && fresh) { const r = Number(b.payload.round ?? g.state.round), text = roundQ(g, g.state, r); if (text) await track('q_pass', { userId: u.id, mode: g.mode, gameId: id, id: `pass:${id}:${r}:${u.id}`, data: { q: text.slice(0, 300), k: qkey(text) } }); }
  if (!fresh) return json(res, 200, await gameView(await loadGame(id), u));
  const seen = seenOf(pl);
  const out = await mutateLive(id, st => {
    const t = now();
    const a = liveAct(liveAdvance(st, t, seen), u.id, String(b.type || ''), clientPayload(b.payload), t, g.qs.map((_, i) => itemOf(g, i) || null));
    return a.error ? a : { state: liveAdvance(a.state, t, seen) };
  });
  if (out.error) {
    await q('delete from nous_deux.actions_done where id = $1', [g.id + ':' + aid]);
    fail(out.error.status, out.error.message, out.error.code);
  }
  json(res, 200, await gameView(await loadGame(id), u));
}
// « Cette question me gêne » : signal anonyme pour l'équipe ; la question n'est plus proposée à ce joueur
async function uneasy(res, u, id, b) {
  await limit('uneasy:' + u.id, 30, 3600);
  const g = await loadGame(id);
  const pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.', 'NOT_PLAYER');
  let text = '';
  if (g.state?.engine === 'live') text = roundQ(g, g.state, Number(b.round ?? g.state.round));
  else { const i = Number(b.index); const it = Number.isInteger(i) && i >= 0 && i < g.qs.length ? itemOf(g, i) : null; text = typeof it === 'string' ? it : it?.q || ''; }
  if (!text) fail(400, 'Question introuvable.', 'NO_Q');
  const k = qkey(text);
  await track('q_uneasy', { userId: u.id, mode: g.mode, gameId: id, id: `uneasy:${k}:${u.id}`, data: { q: text.slice(0, 300), k } });
  await q(`insert into nous_deux.seen_q (user_id, k, at) values ($1, $2, $3) on conflict do nothing`, [u.id, k, now()]).catch(() => {});
  json(res, 200, { ok: true });
}
// un client ne peut jamais déclarer lui-même une photo : elle passe par l'envoi de photo, vérifié côté serveur
function clientPayload(p) { const out = { ...(p && typeof p === 'object' ? p : {}) }; delete out.trusted; delete out.media; return out; }
// photo comme preuve d'une action (Action ou vérité en direct) : enregistrée, puis jouée comme réponse
async function livePhoto(req, res, u, g, b) {
  const st = g.state, r = st.round, pl = await loadPlayers(g.id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  const ps = st.phase === 'open' && LIVE_RULES[st.game].photoStep ? LIVE_RULES[st.game].photoStep(st, u.id) : -1;
  if (ps < 0) fail(409, 'Ce n\'est pas le moment d\'envoyer une photo.');
  const { bytes, mime } = await readImage(b);
  const caption = typeof b.caption === 'string' ? b.caption.trim().slice(0, 140) : '';
  const mid = 'm_' + crypto.randomBytes(12).toString('base64url');
  const key = `${PREFIX}media/${g.id}/${u.id}/${mid}.${mime.split('/')[1]}`;
  await putObject(key, bytes, mime);
  await q('insert into nous_deux.media (id, game_id, user_id, q, key, mime, size, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)', [mid, g.id, u.id, r, key, mime, bytes.length, now()]);
  const seen = seenOf(pl);
  const out = await mutateLive(g.id, s0 => {
    const t = now();
    const a = liveAct(liveAdvance(s0, t, seen), u.id, 'answer', { round: r, step: ps, media: mid, caption, trusted: true }, t, g.qs.map((_, i) => itemOf(g, i) || null));
    return a.error ? a : { state: liveAdvance(a.state, t, seen) };
  });
  if (out.error) { await deleteObject(key); await q('delete from nous_deux.media where id = $1', [mid]); fail(out.error.status, out.error.message, out.error.code); }
  json(res, 200, await gameView(await loadGame(g.id), u));
}

// meilleur score passé de ce duo, au même rythme (record)
async function liveRecord(g, st) {
  if (st.players.length !== 2) return null;
  const r = await one(`select max((x.state->'score'->>'total')::int) as best from nous_deux.games x
     where x.mode = $1 and x.status = 'done' and x.id <> $2 and x.state->>'engine' = 'live' and x.state->>'phase' = 'results' and x.state->>'rhythm' = $3
       and exists (select 1 from nous_deux.players a where a.game_id = x.id and a.user_id = $4)
       and exists (select 1 from nous_deux.players b where b.game_id = x.id and b.user_id = $5)`, [g.mode, g.id, st.rhythm, st.players[0], st.players[1]]);
  return r && r.best != null ? Number(r.best) : null;
}

/* ---------- jeux à tour de rôle ----------
   av    : la cible choisit action/vérité → l'autre écrit → la cible répond (texte, ou photo pour une action) → réaction
   photo : l'un écrit un défi photo → l'autre envoie la photo → réaction
   ask   : l'un écrit une question → l'autre répond → réaction
   match : l'un écrit une question à choix → tout le monde répond en secret → révélation
   Puis on passe au tour suivant, en inversant les rôles. */
const REACTIONS = ['love', 'fire', 'laugh', 'wow', 'clap'];
async function newRound(g, n) {
  const pl = await loadPlayers(g.id);
  if (pl.length < 2) return;
  const target = pl[n % pl.length], asker = pl[(n + 1) % pl.length];
  const v = duelVariant(g);
  await q(`insert into nous_deux.rounds (game_id, n, asker, target, status, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $6) on conflict do nothing`,
    [g.id, n, asker.id, target.id, v === 'av' ? 'choose' : 'prompt', now()]);
}
async function duelView(g, u, isAdmin, pl) {
  const v = duelVariant(g);
  const rows = await all('select * from nous_deux.rounds where game_id = $1 order by n', [g.id]);
  const stats = Object.fromEntries(pl.map(p => [p.id, { done: 0, passes: 0, love: 0, matches: 0 }]));
  let rounds = 0, matched = 0;
  const list = rows.map(r => {
    const answers = r.answers || {};
    const hide = v === 'match' && r.status !== 'done' && !isAdmin;
    if (r.status === 'done') {
      rounds++;
      if (v === 'match') { const vals = Object.values(answers); if (vals.length > 1 && vals.every(x => x === vals[0])) matched++; }
      else if (r.answer?.pass) stats[r.target] && stats[r.target].passes++;
      else if (stats[r.target]) { stats[r.target].done++; if (r.reaction) stats[r.target].love++; }
    }
    return {
      n: r.n, asker: r.asker, target: r.target, status: r.status, choice: r.choice, prompt: r.prompt, options: r.options,
      answer: r.answer, reaction: r.reaction, at: Number(r.updated_at),
      answers: hide ? (answers[u.id] != null ? { [u.id]: answers[u.id] } : {}) : answers,
      answered: Object.keys(answers),
    };
  });
  return { variant: v, rounds: list.slice(-80), count: rounds, matched, stats };
}
async function turn(req, res, u, id, b) {
  await limit('turn:' + u.id, 240, 60);
  const g = await loadGame(id);
  if (!isDuel(g)) fail(400, 'Ce jeu ne se joue pas à tour de rôle.');
  if (g.state && g.state.engine === 'live') fail(409, 'Cette partie se joue avec le moteur en direct.', 'LIVE');
  const pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (g.status !== 'play') fail(409, 'La partie n\'est pas en cours.');
  const v = duelVariant(g);
  if (b.action === 'end') { await finish(g, null); return json(res, 200, await gameView(await loadGame(id), u)); }
  const r = await one('select * from nous_deux.rounds where game_id = $1 order by n desc limit 1', [id]);
  if (!r) fail(409, 'La partie n\'a pas encore commencé.');
  const t = now();
  const other = id2 => pl.find(p => p.id === id2);
  const next = async () => newRound(g, r.n + 1);
  const set = async (sql, args, msg) => { const ok = await one(`update nous_deux.rounds set ${sql}, updated_at = $3 where id = $1 and status = $2 returning id`, [r.id, r.status, t, ...args]); if (!ok) fail(409, msg || 'Quelqu\'un vient de jouer : la page se met à jour.'); };

  if (b.action === 'choose') {
    if (v !== 'av') fail(400, 'Action invalide.');
    if (r.target !== u.id) fail(403, 'C\'est à l\'autre joueur de choisir.');
    if (r.status !== 'choose') fail(409, 'Le choix est déjà fait.');
    const c = b.choice === 'action' ? 'action' : b.choice === 'verite' ? 'verite' : null;
    if (!c) fail(400, 'Choisis action ou vérité.');
    await set(`choice = $4, status = 'prompt'`, [c]);
    await notify(r.asker, 'turn', `${u.prenom} a choisi ${c === 'action' ? 'Action' : 'Vérité'}`, c === 'action' ? 'À toi de lui donner un défi à relever en photo.' : 'À toi de lui poser une question.', id, u.id);
  } else if (b.action === 'prompt') {
    if (r.asker !== u.id) fail(403, 'C\'est à l\'autre joueur d\'écrire.');
    if (r.status !== 'prompt') fail(409, 'Ce n\'est pas le moment d\'écrire.');
    const text = str(b.text, 300, v === 'photo' ? 'Le défi photo' : v === 'match' ? 'La question' : 'Le texte');
    let options = null;
    if (v === 'match') {
      if (MODE[g.mode].k === 'who') options = pl.map(p => p.name);
      else {
        options = (Array.isArray(b.options) ? b.options : []).map(o => String(o || '').trim().slice(0, 80)).filter(Boolean);
        if (options.length < 2 || options.length > 4 || new Set(options.map(o => o.toLowerCase())).size !== options.length) fail(400, 'Donne entre 2 et 4 réponses différentes.');
      }
    }
    await set(`prompt = $4, options = $5::jsonb, status = 'answer'`, [text, JSON.stringify(options)]);
    const what = v === 'photo' ? 'te lance un défi photo' : v === 'match' ? 'pose une question' : r.choice === 'action' ? 'te donne un défi' : 'te pose une question';
    for (const p of pl) if (p.id !== u.id && (v === 'match' || p.id === r.target)) await notify(p.id, 'turn', `${u.prenom} ${what}`, text.slice(0, 120), id, u.id);
  } else if (b.action === 'answer') {
    if (r.status !== 'answer') fail(409, 'Ce n\'est pas le moment de répondre.');
    if (v === 'match') {
      const k = Number(b.option);
      if (!Number.isInteger(k) || k < 0 || k >= (r.options || []).length) fail(400, 'Choisis une réponse.');
      const up = await one(`update nous_deux.rounds set answers = answers || jsonb_build_object($2::text, $3::int), updated_at = $4
         where id = $1 and status = 'answer' and not (answers ? $2::text) returning answers`, [r.id, u.id, k, t]);
      if (!up) fail(409, 'Tu as déjà répondu.');
      if (pl.every(p => up.answers[p.id] != null) && await one(`update nous_deux.rounds set status = 'done', updated_at = $2 where id = $1 and status = 'answer' returning id`, [r.id, t])) await next();
    } else {
      if (r.target !== u.id) fail(403, 'C\'est à l\'autre joueur de répondre.');
      let answer;
      if (b.pass) answer = { pass: true };
      else {
        if (v === 'photo' || r.choice === 'action') fail(400, 'Envoie une photo pour relever le défi.');
        answer = { text: str(b.text, 600, 'Ta réponse') };
      }
      await set(`answer = $4::jsonb, status = 'react'`, [JSON.stringify(answer)]);
      await notify(r.asker, 'turn', answer.pass ? `${u.prenom} a passé son tour` : `${u.prenom} a répondu`, answer.pass ? 'Réagis, puis c\'est à toi.' : answer.text.slice(0, 120), id, u.id);
    }
  } else if (b.action === 'react') {
    if (v === 'match') fail(400, 'Action invalide.');
    if (r.asker !== u.id) fail(403, 'C\'est à l\'autre joueur de réagir.');
    if (r.status !== 'react') fail(409, 'Rien à quoi réagir pour l\'instant.');
    const re = REACTIONS.includes(b.reaction) ? b.reaction : null;
    await set(`reaction = $4, status = 'done'`, [re]);
    await next();
    const nt = other(pl[(r.n + 1) % pl.length].id);
    if (nt && nt.id !== u.id) await notify(nt.id, 'turn', 'C\'est ton tour !', v === 'av' ? 'Choisis : action ou vérité ?' : 'À toi de répondre au prochain défi.', id, u.id);
  } else fail(400, 'Action inconnue.');
  await touch(id);
  json(res, 200, await gameView(await loadGame(id), u));
}

/* ---------- jeux classiques (Morpion, Puissance 4, Pendu, Pierre-feuille-ciseaux) ---------- */
async function boardMove(req, res, u, id, b) {
  await limit('move:' + u.id, 300, 60);
  const g = await loadGame(id);
  if (g.state && g.state.engine === 'live') fail(409, 'Cette partie se joue avec le moteur en direct.', 'LIVE');
  if (MODE[g.mode].k !== 'board') fail(400, 'Ce jeu n\'a pas de plateau.');
  const pl = await loadPlayers(id);
  const p = pl.findIndex(x => x.id === u.id);
  if (p < 0 || p > 1) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (b.action === 'end') { if (g.status === 'play') await finish(g, null); return json(res, 200, await gameView(await loadGame(id), u)); }
  if (g.status !== 'play' || !g.state) fail(409, 'La partie n\'est pas en cours.');
  const r = applyMove(tickBoard(g.state, now()), p, { ...b, now: now(), rand: Math.random() }, g.secret);
  if (r.error) fail(400, r.error);
  if (b.action !== 'option') await track('first_action', { userId: u.id, mode: g.mode, gameId: id, id: `first:${id}:${u.id}` });
  // l'ordre des coups est garanti : si quelqu'un a joué entre-temps, on refuse et l'écran se met à jour
  const ok = await one(`update nous_deux.games set state = $2::jsonb, secret = case when $4::boolean then $5 else secret end, updated_at = $6
     where id = $1 and (state->>'seq')::int = $3 returning id`,
    [id, JSON.stringify(r.state), g.state.seq, r.secret !== undefined, r.secret ?? null, now()]);
  if (!ok) fail(409, 'L\'autre joueur vient de jouer : la page se met à jour.');
  // une manche vient de se terminer : on garde le vainqueur pour les statistiques
  if (r.state.over && !g.state.over) {
    const last = (r.state.history || []).slice(-1)[0] || {};
    const w = r.state.winner, ids = pl.map(x => x.id);
    await recordResult({ id: `${id}:${r.state.match_no || 1}:${r.state.round}`, gameId: id, mode: g.mode, round: r.state.round, winner: w === 0 || w === 1 ? ids[w] : null, loser: w === 0 || w === 1 ? ids[1 - w] : null, draw: w === 'draw', detail: { scores: last.scores, match: last.match, matchWon: last.matchWon != null ? ids[last.matchWon] : null, points: last.points } });
  }
  json(res, 200, await gameView(await loadGame(id), u));
}

async function setSecret(req, res, u, id, b) {
  const g = await needQ25(id, u);
  if (g.setter !== u.id) fail(403, 'C\'est l\'autre joueur qui choisit le mot.');
  if (g.status !== 'play') fail(409, 'La partie n\'a pas commencé.');
  const word = str(b.word, 40, 'Le mot');
  if (word.length < 2) fail(400, 'Choisis un mot d\'au moins 2 lettres.');
  const opts = { max: b.quick === true ? 10 : Q25_MAX, cat: Q25_CATS.includes(b.cat) ? b.cat : null, hint: null };
  const r = await one('update nous_deux.games set secret = $2, state = $4::jsonb, updated_at = $3 where id = $1 and secret is null returning id', [id, word, now(), JSON.stringify(opts)]);
  if (!r) fail(409, 'Le mot est déjà choisi.');
  for (const p of await loadPlayers(id)) if (p.id !== u.id) await notify(p.id, 'turn', `${u.prenom} a choisi son mot`, 'À toi de poser tes questions pour le deviner.', id, u.id);
  json(res, 200, await gameView(await loadGame(id), u));
}

// 25 questions : qui fait deviner ? Avant que le mot soit choisi, on peut prendre le rôle ou le laisser à l'autre.
async function setSetter(req, res, u, id, b) {
  const g = await needQ25(id, u);
  if (g.status !== 'play' || g.secret) fail(409, 'Le mot est déjà choisi.');
  const other = (await loadPlayers(id)).find(p => p.id !== u.id);
  if (!other) fail(409, 'Attends que l\'autre joueur arrive.');
  let to;
  if (b.me) to = u.id;
  else { if (g.setter !== u.id) fail(403, 'Ce n\'est pas toi qui fais deviner.'); to = other.id; }
  await q('update nous_deux.games set setter = $2, updated_at = $3 where id = $1 and secret is null', [id, to, now()]);
  if (to !== u.id) await notify(to, 'turn', `${u.prenom} te laisse choisir le mot`, 'Choisis un mot secret pour 25 questions.', id, u.id);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function ask(req, res, u, id, b) {
  await limit('ask:' + u.id, 120, 60);
  const g = await needQ25(id, u);
  if (g.setter === u.id) fail(403, 'Tu connais le mot : c\'est à l\'autre de poser les questions.');
  if (g.status !== 'play' || !g.secret) fail(409, 'Attends que le mot soit choisi.');
  const kind = b.guess ? 'guess' : 'question';
  const text = str(b.text, 140, kind === 'guess' ? 'Ta proposition' : 'Ta question');
  const moves = await loadMoves(id);
  if (moves.some(m => !m.answer)) fail(409, 'Attends la réponse à ta dernière question.');
  if (q25Used(g, moves) >= q25Max(g)) fail(409, 'Toutes les questions sont utilisées.');
  // une proposition exacte est validée tout de suite
  // français ou créole, petites fautes comprises : « chen » valide « chien » ; sinon le maître du jeu juge
  const auto = kind === 'guess' && (normWord(text) === normWord(g.secret) || sameAnswer(text, g.secret));
  await q(`insert into nous_deux.moves (game_id, user_id, kind, text, answer, created_at, answered_at) values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, u.id, kind, text, auto ? 'correct' : null, now(), auto ? now() : null]);
  if (auto) await finish(g, 'guesser'); else await touch(id);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function reply(req, res, u, id, b) {
  const g = await needQ25(id, u);
  if (g.setter !== u.id) fail(403, 'Seule la personne qui connaît le mot peut répondre.');
  if (g.status !== 'play') fail(409, 'La partie est terminée.');
  const mv = await one('select id, kind from nous_deux.moves where id = $1 and game_id = $2 and answer is null', [Number(b.moveId) || 0, id]);
  if (!mv) fail(409, 'Cette question a déjà une réponse.');
  const answer = String(b.answer || '');
  if (!(mv.kind === 'guess' ? GA : QA).includes(answer)) fail(400, 'Réponse invalide.');
  await q('update nous_deux.moves set answer = $2, answered_at = $3 where id = $1', [mv.id, answer, now()]);
  await touch(id);
  if (answer === 'correct') await finish(g, 'guesser');
  else if (q25Used(g, await loadMoves(id)) >= q25Max(g)) await finish(g, 'chooser');
  json(res, 200, await gameView(await loadGame(id), u));
}

// indice payant : celui qui devine le demande (3 questions), celui qui connaît le mot l'écrit
async function hint25(req, res, u, id, b) {
  const g = await needQ25(id, u);
  if (g.status !== 'play' || !g.secret) fail(409, 'Attends que le mot soit choisi.');
  const st = g.state || {};
  if (g.setter !== u.id) {
    if (st.hint) fail(409, 'Un seul indice par partie.');
    if (q25Used(g, await loadMoves(id)) + Q25_HINT_COST >= q25Max(g)) fail(409, 'Plus assez de questions pour un indice.');
    await q('update nous_deux.games set state = $2::jsonb, updated_at = $3 where id = $1', [id, JSON.stringify({ ...st, hint: { asked: now(), text: null } }), now()]);
    const setter = (await loadPlayers(id)).find(p => p.id === g.setter);
    if (setter) await notify(setter.id, 'turn', `${u.prenom} demande un indice`, 'Écris un petit indice sur ton mot.', id, u.id);
  } else {
    if (!st.hint || st.hint.text) fail(409, 'Aucun indice à écrire.');
    const text = str(b.text, 80, 'L\'indice');
    if (text.length < 2) fail(400, 'Écris un indice.');
    if (normWord(text).includes(normWord(g.secret))) fail(400, 'L\'indice ne doit pas contenir le mot.');
    await q('update nous_deux.games set state = $2::jsonb, updated_at = $3 where id = $1', [id, JSON.stringify({ ...st, hint: { ...st.hint, text } }), now()]);
  }
  json(res, 200, await gameView(await loadGame(id), u));
}

async function giveUp(req, res, u, id) {
  const g = await needQ25(id, u);
  if (g.setter === u.id || g.status !== 'play' || !g.secret) fail(409, 'Impossible maintenant.');
  await finish(g, 'chooser');
  json(res, 200, await gameView(await loadGame(id), u));
}

// Revanche (tous les jeux) : nouvelle partie avec les mêmes joueurs, lancée directement.
// Pour 25 questions, les rôles s'inversent : c'est l'autre qui choisit le mot.
async function rematch(req, res, u, id) {
  const g = await loadGame(id);
  if (!(await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]))) fail(403, 'Tu ne fais pas partie de cette partie.');
  await limit('rematch:' + u.id, 30, 3600);
  if (g.status !== 'done') fail(409, 'Termine d\'abord cette partie.');
  if (g.money) fail(409, 'Pour rejouer avec mise, crée une nouvelle partie : chacun doit accepter la mise à nouveau.', 'STAKE_REMATCH');
  if (g.nextId) return json(res, 200, { id: g.nextId });
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const nid = 'ND-' + Array.from(crypto.randomBytes(5), x => A[x % A.length]).join('');
  const claimed = await one('update nous_deux.games set next_id = $2, updated_at = $3 where id = $1 and next_id is null returning next_id', [id, nid, now()]);
  if (!claimed) return json(res, 200, { id: (await loadGame(id)).nextId });
  const pl = await loadPlayers(id);
  const q25 = MODE[g.mode].k === 'q25';
  const duel = isDuel(g);
  // 25 questions : les rôles s'inversent ; à tour de rôle : c'est l'autre qui commence
  const board = MODE[g.mode].k === 'board';
  const chooser = q25 ? (pl.find(p => p.id !== g.setter) || { id: u.id, name: u.prenom }) : (duel || board) && pl.length > 1 ? pl[1] : { id: u.id, name: u.prenom };
  await q(`insert into nous_deux.games (id, mode, qs, status, host, host_name, created_at, started_at, updated_at, max_players, custom) values ($1, $2, $3::jsonb, 'play', $4, $5, $6, $6, $6, $7, $8)`,
    [nid, g.mode, JSON.stringify(await buildQs(g.mode, pl.map(p => p.id), 0, g.rel)), chooser.id, chooser.name, now(), Math.max(2, pl.length), !!g.custom]);
  await q('update nous_deux.games set rel = $2 where id = $1', [nid, g.rel]);
  for (const p of pl) await q('insert into nous_deux.players (game_id, user_id, name, joined_at, last_seen) values ($1, $2, $3, $4, $5) on conflict do nothing', [nid, p.id, p.name, p.id === chooser.id ? now() - 1 : now(), p.id === u.id ? now() : p.lastSeen || null]);
  if (duel && !isLive(g)) await newRound(await loadGame(nid), 0);
  if (board) await q('update nous_deux.games set state = $2::jsonb where id = $1', [nid, JSON.stringify(initBoard(MODE[g.mode].v, 0, { now: now(), goals: drawGoals() }))]);
  if (isLive(g)) await startLive(await loadGame(nid));
  if (isArena(g.mode) && g.state?.config) { await q('update nous_deux.games set state = $2::jsonb, max_players = $3 where id = $1', [nid, JSON.stringify({ engine: 'arena', pending: true, config: g.state.config }), Math.max(1, pl.length)]); await startArena(await loadGame(nid)); }
  for (const p of pl) if (p.id !== u.id) await notify(p.id, 'invite', `${u.prenom} propose une revanche`, MODE[g.mode].t, nid, u.id);
  await track('rematch', { userId: u.id, mode: g.mode, gameId: id, id: 'rematch:' + id });
  json(res, 201, { id: nid });
}

/* ---------- photos (défi photo) ---------- */
// Envoi + réponse en une seule requête (moins d'allers-retours). L'image est vérifiée, rangée sous une clé unique.

async function readImage(b) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
  if (!m) fail(400, 'Image invalide.');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length < 200 || bytes.length > 2_500_000) fail(413, 'Image trop lourde (2,5 Mo maximum).');
  const mime = sniff(bytes);
  if (!mime) fail(400, 'Seules les images JPEG, PNG ou WebP sont acceptées.');
  return { bytes, mime };
}
async function duelPhoto(req, res, u, g, b) {
  const id = g.id;
  if (g.status !== 'play') fail(409, 'La partie n\'est pas en cours.');
  const r = await one('select * from nous_deux.rounds where game_id = $1 order by n desc limit 1', [id]);
  const v = duelVariant(g);
  if (!r || r.status !== 'answer' || r.target !== u.id || !(v === 'photo' || r.choice === 'action')) fail(409, 'Ce n\'est pas le moment d\'envoyer une photo.');
  const { bytes, mime } = await readImage(b);
  const caption = typeof b.caption === 'string' ? b.caption.trim().slice(0, 140) : '';
  const mid = 'm_' + crypto.randomBytes(12).toString('base64url');
  const key = `${PREFIX}media/${id}/${u.id}/${mid}.${mime.split('/')[1]}`;
  await putObject(key, bytes, mime);
  await q('insert into nous_deux.media (id, game_id, user_id, q, key, mime, size, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)', [mid, id, u.id, r.n, key, mime, bytes.length, now()]);
  const answer = caption ? { media: mid, caption } : { media: mid };
  const ok = await one(`update nous_deux.rounds set answer = $2::jsonb, status = 'react', updated_at = $3 where id = $1 and status = 'answer' returning id`, [r.id, JSON.stringify(answer), now()]);
  if (!ok) { await deleteObject(key); await q('delete from nous_deux.media where id = $1', [mid]); fail(409, 'Tu as déjà répondu.'); }
  await notify(r.asker, 'turn', `${u.prenom} a relevé ton défi`, 'Sa photo est arrivée : viens la découvrir.', id, u.id);
  await touch(id);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function uploadPhoto(req, res, u, id, b) {
  await limit('upload:' + u.id, 40, 3600, 'Trop de photos envoyées. Réessaie plus tard.');
  const g = await loadGame(id);
  if (g.state && g.state.engine === 'live') return await livePhoto(req, res, u, g, b);
  if (isDuel(g)) return await duelPhoto(req, res, u, g, b);
  if (MODE[g.mode].k !== 'photo') fail(400, 'Ce jeu ne demande pas de photo.');
  if (g.status !== 'play') fail(409, 'La partie n\'est pas en cours.');
  const me = await one('select ans from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]);
  if (!me) fail(403, 'Tu ne fais pas partie de cette partie.');
  const i = Number(b.i);
  if (!Number.isInteger(i) || i < 0 || i >= g.qs.length) fail(400, 'Défi invalide.');
  if (me.ans?.[i] != null) fail(409, 'Tu as déjà répondu à ce défi.');
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
  if (!m) fail(400, 'Image invalide.');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length < 200 || bytes.length > 2_500_000) fail(413, 'Image trop lourde (2,5 Mo maximum).');
  const mime = sniff(bytes);
  if (!mime) fail(400, 'Seules les images JPEG, PNG ou WebP sont acceptées.');
  const caption = typeof b.caption === 'string' ? b.caption.trim().slice(0, 140) : '';
  const mid = 'm_' + crypto.randomBytes(12).toString('base64url');
  const key = `${PREFIX}media/${id}/${u.id}/${mid}.${mime.split('/')[1]}`;
  await putObject(key, bytes, mime);
  await q('insert into nous_deux.media (id, game_id, user_id, q, key, mime, size, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)', [mid, id, u.id, i, key, mime, bytes.length, now()]);
  const value = caption ? { media: mid, caption } : { media: mid };
  const r = await one(`update nous_deux.players set ans = ans || jsonb_build_object($3::text, $4::jsonb)
     where game_id = $1 and user_id = $2 and not (ans ? $3::text) returning ans`, [id, u.id, String(i), JSON.stringify(value)]);
  if (!r) { await deleteObject(key); await q('delete from nous_deux.media where id = $1', [mid]); fail(409, 'Tu as déjà répondu à ce défi.'); }
  const { remaining } = await one(`select count(*)::int as remaining from nous_deux.players p, generate_series(0, $2::int - 1) k
     where p.game_id = $1 and not (p.ans ? k::text)`, [id, g.qs.length]);
  const { n } = await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id]);
  if (remaining === 0 && n > 1 && await one(`update nous_deux.games set status = 'done', done_at = $2 where id = $1 and status <> 'done' returning id`, [id, now()])) await notifyDone(id);
  await touch(id);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function mediaRow(mid, u) {
  if (!/^m_[A-Za-z0-9_-]{8,40}$/.test(mid)) fail(404, 'Photo introuvable.');
  const row = await one('select * from nous_deux.media where id = $1', [mid]);
  if (!row) fail(404, 'Photo introuvable.');
  const member = await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [row.game_id, u.id]);
  if (!member && roleOf(u) !== 'admin') fail(403, 'Accès refusé.');
  return row;
}
async function getMedia(req, res, u, mid) {
  const row = await mediaRow(mid, u);
  if (row.deleted_at) fail(410, 'Photo supprimée.');
  // par défaut : lien signé temporaire vers le stockage ; ?direct=1 : l'image passe par le serveur (plan B)
  const direct = new URL(req.url, 'http://x').searchParams.get('direct') === '1';
  const url = direct ? null : await signedUrl(row.key, 300);
  if (url) { res.statusCode = 302; res.setHeader('Location', url); res.setHeader('Cache-Control', 'private, max-age=240'); return res.end(); }
  const obj = direct ? await getObject(row.key) : localObject(row.key); if (!obj) fail(404, 'Photo introuvable.');
  res.statusCode = 200; res.setHeader('Content-Type', obj.mime); res.setHeader('Cache-Control', 'private, max-age=240'); res.end(obj.bytes);
}
async function deleteMedia(req, res, u, mid) {
  const row = await mediaRow(mid, u);
  if (row.user_id !== u.id && roleOf(u) !== 'admin') fail(403, 'Tu ne peux supprimer que tes propres photos.');
  if (!row.deleted_at) { await deleteObject(row.key); await q('update nous_deux.media set deleted_at = $2 where id = $1', [mid, now()]); await touch(row.game_id); }
  json(res, 200, { ok: true });
}
async function reportMedia(req, res, u, mid) {
  const row = await mediaRow(mid, u);
  await limit('report:' + u.id, 20, 3600);
  await q('update nous_deux.media set reported_at = coalesce(reported_at, $2) where id = $1', [mid, now()]);
  json(res, 200, { ok: true, game: row.game_id });
}

/* ---------- invitations et choix du jeu ---------- */
// Dans une partie « jeu libre », n'importe quel joueur (hôte ou invité) choisit le jeu, tant qu'elle n'a pas commencé.
async function chooseGame(req, res, u, id, b) {
  const g = await loadGame(id);
  if (!(await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]))) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (MODE[g.mode].k !== 'open' || g.status !== 'lobby') fail(409, 'Le jeu est déjà choisi.');
  const m = MODE[b.mode];
  if (!m || m.k === 'open' || m.retired) fail(400, 'Jeu inconnu.');
  needAdult(u, m.id);
  if (twoOnly(m.id) && (await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id])).n > 2) fail(409, m.t + ' se joue à 2 seulement.');
  const r = await one(`update nous_deux.games set mode = $2, qs = $3::jsonb, updated_at = $4 where id = $1 and mode = 'open' and status = 'lobby' returning id`,
    [id, m.id, JSON.stringify(await buildQs(m.id, (await loadPlayers(id)).map(p => p.id), 0, g.rel)), now()]);
  if (!r) fail(409, 'Le jeu vient d\'être choisi par l\'autre joueur.');
  // tout le monde est là : la partie commence sans attendre
  const { n: cnt } = await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id]);
  if (cnt >= seatsOf({ mode: m.id, maxPlayers: g.maxPlayers })) await startNow(id, u);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function searchUsers(req, res, u, qtext) {
  await limit('search:' + u.id, 120, 60);
  // pseudo OU prénom, sans tenir compte des majuscules ni des accents ; d'abord les personnes avec qui on a déjà joué
  const raw = String(qtext || '').trim().replace(/^@/, '').slice(0, 40);
  const t = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (t.length < 2) return json(res, 200, { users: [] });
  const like = t.replace(/[%_\\]/g, m => '\\' + m) + '%';
  const rows = await all(
    `select u.id, u.pseudo, u.prenom,
            exists (select 1 from nous_deux.players a join nous_deux.players b on b.game_id = a.game_id where a.user_id = $1 and b.user_id = u.id) as known
     from nous_deux.users u
     where u.role <> 'admin' and u.banned_at is null and u.id <> $1
       and (lower(u.pseudo) like $2 or translate(lower(u.prenom), 'àâäáãéèêëíìîïóòôöõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') like $2
            or lower(u.pseudo) like $3)
     order by (lower(u.pseudo) = $4) desc, known desc, (lower(u.pseudo) like $2) desc, length(u.pseudo) limit 10`,
    [u.id, like, '%' + like, t]);
  const block = await blockedIds(u.id);
  json(res, 200, { users: rows.filter(r => !block.has(r.id)).map(r => ({ pseudo: r.pseudo, prenom: r.prenom, known: !!r.known })) }); // ni email ni identifiant interne
}

async function inviteUser(req, res, u, id, b) {
  const g = await loadGame(id);
  if (!(await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]))) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (g.status === 'done') fail(409, 'Cette partie est terminée.');
  await limit('invite-user:' + u.id, 40, 24 * 3600, 'Limite d\'invitations atteinte pour aujourd\'hui.');
  const pseudo = str(b.pseudo, 21, 'Le pseudo').replace(/^@/, '').toLowerCase();
  const to = await one(`select id, prenom, pseudo from nous_deux.users where lower(pseudo) = $1 and role <> 'admin' and banned_at is null`, [pseudo]);
  if (!to) fail(404, 'Aucun joueur avec ce pseudo.');
  if (to.id === u.id) fail(400, 'Tu ne peux pas t\'inviter toi-même.');
  if (await isBlocked(u.id, to.id)) fail(404, 'Aucun joueur avec ce pseudo.');
  if (await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, to.id])) fail(409, `@${to.pseudo} est déjà dans la partie.`);
  await q(`insert into nous_deux.invites (id, game_id, from_user, to_user, status, created_at) values ($1, $2, $3, $4, 'pending', $5)
           on conflict (game_id, to_user) do update set status = 'pending', created_at = excluded.created_at, answered_at = null`,
    ['i_' + crypto.randomBytes(9).toString('base64url'), id, u.id, to.id, now()]);
  await q(`update nous_deux.notifications set read_at = $3 where user_id = $1 and game_id = $2 and kind = 'invite' and read_at is null`, [to.id, id, now()]);
  await notify(to.id, 'invite', `${u.prenom} t'invite à jouer`, g.mode === 'open' ? 'Vous choisirez le jeu ensemble.' : MODE[g.mode].t, id, u.id);
  json(res, 200, { ok: true, to: { pseudo: to.pseudo, prenom: to.prenom } });
}

async function myInvites(req, res, u) {
  const rows = await all(
    `select i.id, i.game_id, i.created_at, g.mode, g.status, g.money, g.stake, f.prenom as from_prenom, f.pseudo as from_pseudo
     from nous_deux.invites i join nous_deux.games g on g.id = i.game_id join nous_deux.users f on f.id = i.from_user
     where i.to_user = $1 and i.status = 'pending' and g.status <> 'done' order by i.created_at desc limit 20`, [u.id]);
  json(res, 200, { invites: rows.filter(r => MODE[r.mode]).map(r => ({ id: r.id, gameId: r.game_id, at: r.created_at, mode: r.mode, fromPrenom: r.from_prenom, fromPseudo: r.from_pseudo, stake: r.money ? Number(r.stake) / 100 : null })) });
}

async function answerInvite(req, res, u, iid, accept) {
  const inv = await one(`update nous_deux.invites set status = $3, answered_at = $4 where id = $1 and to_user = $2 and status = 'pending' returning game_id, from_user`,
    [iid, u.id, accept ? 'accepted' : 'declined', now()]);
  if (!inv) fail(404, 'Invitation introuvable ou déjà traitée.');
  await q(`update nous_deux.notifications set read_at = $3 where user_id = $1 and game_id = $2 and kind = 'invite' and read_at is null`, [u.id, inv.game_id, now()]);
  await notify(inv.from_user, accept ? 'accepted' : 'declined', accept ? `${u.prenom} a accepté ton invitation` : `${u.prenom} a refusé ton invitation`, accept ? 'Rejoins la partie pour jouer ensemble.' : 'Tu peux inviter quelqu\'un d\'autre.', inv.game_id, u.id);
  json(res, 200, { ok: true, gameId: inv.game_id });
}

/* ---------- admin : test du stockage et fiche complète d'un joueur ---------- */
async function storageTest(req, res) {
  const t0 = now();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const key = `${PREFIX}healthcheck/${crypto.randomBytes(8).toString('hex')}.png`;
  const steps = { configured: storageReady() };
  try {
    await putObject(key, png, 'image/png'); steps.upload = true;
    const url = await signedUrl(key, 60);
    if (url) { const r = await fetch(url); steps.read = r.ok; steps.readStatus = r.status; } else steps.read = !!localObject(key);
    await deleteObject(key); steps.delete = true;
  } catch (e) { steps.error = e.message.slice(0, 200); }
  // « ok » seulement avec un vrai R2 : en local sans R2, le test tourne en mémoire (simulé)
  json(res, 200, { ok: !!(steps.configured && steps.upload && steps.read && steps.delete), simulated: !steps.configured, ms: now() - t0, ...steps });
}

async function adminUser(req, res, uid) {
  const user = await one('select * from nous_deux.users where id = $1', [uid]);
  if (!user) fail(404, 'Utilisateur introuvable.');
  const games = (await all(`select g.* from nous_deux.games g join nous_deux.players p on p.game_id = g.id where p.user_id = $1 order by g.created_at desc limit 500`, [uid])).map(toGame).filter(g => MODE[g.mode]);
  const ids = games.map(g => g.id);
  const players = ids.length ? await all('select game_id, user_id, name, joined_at, ans from nous_deux.players where game_id = any($1::text[]) order by joined_at', [ids]) : [];
  const moves = ids.length ? await all('select game_id, user_id, kind, text, answer from nous_deux.moves where game_id = any($1::text[]) order by id', [ids]) : [];
  const media = ids.length ? await all('select id, game_id, user_id, q, size, created_at, reported_at, deleted_at from nous_deux.media where game_id = any($1::text[]) order by created_at', [ids]) : [];
  const invites = await all(`select i.status, i.created_at, i.game_id, f.pseudo as from_pseudo, t.pseudo as to_pseudo, i.from_user = $1 as sent
     from nous_deux.invites i join nous_deux.users f on f.id = i.from_user join nous_deux.users t on t.id = i.to_user
     where i.from_user = $1 or i.to_user = $1 order by i.created_at desc limit 100`, [uid]);
  json(res, 200, {
    user: { ...publicUser(toUser(user)), banned: !!user.banned_at, bannedAt: user.banned_at, banReason: user.ban_reason },
    games: games.map(g => ({
      g,
      pl: players.filter(p => p.game_id === g.id).map(p => ({ id: p.user_id, name: p.name, joinedAt: p.joined_at, ans: p.ans || {}, answered: Object.keys(p.ans || {}).map(Number) })),
      moves: moves.filter(m => m.game_id === g.id).map(m => ({ by: m.user_id, kind: m.kind, text: m.text, answer: m.answer })),
      media: media.filter(m => m.game_id === g.id).map(m => ({ id: m.id, by: m.user_id, q: m.q, reported: !!m.reported_at, deleted: !!m.deleted_at })),
    })),
    invites: invites.map(i => ({ status: i.status, at: i.created_at, gameId: i.game_id, from: i.from_pseudo, to: i.to_pseudo, sent: i.sent })),
  });
}

// Bannir / réactiver un compte (jamais l'administrateur).
async function banUser(req, res, uid, ban, b) {
  const target = await one('select id, role from nous_deux.users where id = $1', [uid]);
  if (!target) fail(404, 'Utilisateur introuvable.');
  if (target.role === 'admin') fail(400, 'Le compte administrateur ne peut pas être banni.');
  const reason = ban ? str(b.reason, 200, 'La raison', false) : null;
  await q('update nous_deux.users set banned_at = $2, ban_reason = $3 where id = $1', [uid, ban ? now() : null, reason || null]);
  if (ban) await q(`update nous_deux.invites set status = 'declined', answered_at = $2 where (from_user = $1 or to_user = $1) and status = 'pending'`, [uid, now()]);
  json(res, 200, { ok: true, banned: ban });
}

// Page détaillée d'une partie pour l'admin : participants (prénom, pseudo, email), réponses, échanges, photos.
async function adminGame(req, res, gid) {
  const g = await loadGame(gid);
  const pl = await all(`select p.user_id, p.name, p.joined_at, p.ans, p.last_seen, u.pseudo, u.email, u.banned_at
     from nous_deux.players p left join nous_deux.users u on u.id = p.user_id where p.game_id = $1 order by p.joined_at`, [gid]);
  const moves = await all('select user_id, kind, text, answer, created_at from nous_deux.moves where game_id = $1 order by id', [gid]);
  const media = await all('select id, user_id, q, size, created_at, reported_at, deleted_at from nous_deux.media where game_id = $1 order by created_at', [gid]);
  const an = await one('select data from nous_deux.analyses where game_id = $1', [gid]);
  const rounds = await all('select n, asker, target, status, choice, prompt, options, answer, answers, reaction, updated_at from nous_deux.rounds where game_id = $1 order by n', [gid]);
  const results = await all('select round, winner, loser, draw, detail, at from nous_deux.results where game_id = $1 order by at', [gid]);
  const feedback = await all('select f.user_id, f.liked, f.comment, f.at from nous_deux.feedback f where f.game_id = $1', [gid]);
  const invites = await all(`select i.status, i.created_at, f.pseudo as from_pseudo, t.pseudo as to_pseudo from nous_deux.invites i
     join nous_deux.users f on f.id = i.from_user join nous_deux.users t on t.id = i.to_user where i.game_id = $1 order by i.created_at`, [gid]);
  json(res, 200, {
    g,
    pl: pl.map(p => ({ id: p.user_id, name: p.name, pseudo: p.pseudo, email: p.email, banned: !!p.banned_at, joinedAt: p.joined_at, lastSeen: p.last_seen, ans: p.ans || {}, answered: Object.keys(p.ans || {}).map(Number) })),
    moves: moves.map(m => ({ by: m.user_id, kind: m.kind, text: m.text, answer: m.answer, at: m.created_at })),
    media: media.map(m => ({ id: m.id, by: m.user_id, q: m.q, size: m.size, at: m.created_at, reported: !!m.reported_at, deleted: !!m.deleted_at })),
    an: an && { data: an.data },
    rounds: rounds.map(r => ({ ...r, at: Number(r.updated_at) })),
    invites: invites.map(i => ({ status: i.status, at: i.created_at, from: i.from_pseudo, to: i.to_pseudo })),
    results: results.map(r => ({ round: r.round, winner: r.winner, loser: r.loser, draw: r.draw, detail: r.detail, at: Number(r.at) })),
    feedback: feedback.map(f => ({ by: f.user_id, liked: f.liked, comment: f.comment, at: Number(f.at) })),
  });
}

async function preview(req, res, id) {
  const g = await loadGame(id);
  const { count } = await one('select count(*)::int as count from nous_deux.players where game_id = $1', [id]);
  json(res, 200, { id: g.id, title: MODE[g.mode].t, desc: MODE[g.mode].s, hostName: g.hostName, players: count, max: seatsOf(g), status: g.status, adult: isAdult(g.mode) });
}

async function joinGame(req, res, u, id, b = {}) {
  await limit('join:' + u.id, 60, 600);
  const g = await loadGame(id);
  needAdult(u, g.mode);
  // l'administrateur regarde la partie sans y entrer comme joueur
  if (roleOf(u) === 'admin') return json(res, 200, await gameView(g, u));
  const exists = await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]);
  if (!exists) {
    if (g.status === 'done') fail(409, 'Cette partie est terminée.', 'finished');
    const max = seatsOf(g);
    if (g.status !== 'lobby') fail(409, 'Cette partie a déjà commencé sans toi.', 'started');
    const block = await blockedIds(u.id);
    if ((await loadPlayers(id)).some(p => block.has(p.id))) fail(403, 'Tu ne peux pas rejoindre cette partie.', 'blocked');
    // partie avec mise : la mise est réservée AVANT d'entrer (solde vérifié en base, conditions acceptées)
    if (g.money) {
      if ((await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id])).n >= max) fail(409, `Cette partie est déjà complète (${max} joueurs).`, 'full');
      await stakes.reserve(u, g, b.acceptStake, b.acceptTerms === true);
      await stakeNetwork(id, u, req);
    }
    // insertion conditionnelle : deux arrivées simultanées ne peuvent pas dépasser la limite
    const r = await one(
      `insert into nous_deux.players (game_id, user_id, name, joined_at, last_seen)
       select $1, $2, $3, $4, $4 where (select count(*) from nous_deux.players where game_id = $1) < $5
         and (select status from nous_deux.games where id = $1) = 'lobby'
       on conflict do nothing returning user_id`, [id, u.id, u.prenom, now(), max]);
    if (!r) { if (g.money) await stakes.refundOne(id, u.id, 'place déjà prise'); fail(409, `Cette partie est déjà complète (${max} joueurs).`, 'full'); }
    await track('game_join', { userId: u.id, mode: g.mode, gameId: id, id: `join:${id}:${u.id}` });
    await q(`update nous_deux.invites set status = 'accepted', answered_at = $3 where game_id = $1 and to_user = $2 and status = 'pending'`, [id, u.id, now()]);
    await touch(id);
    const { n: cnt } = await one('select count(*)::int as n from nous_deux.players where game_id = $1', [id]);
    const full = cnt >= max && MODE[g.mode].k !== 'open';
    await notify(g.host, 'joined', `${u.prenom} a rejoint ta partie`, full ? `${MODE[g.mode].t} · la partie commence !` : `${MODE[g.mode].t} · tu peux lancer quand vous êtes prêts.`, id, u.id);
    // lien d'invitation : dès que toutes les places sont prises, la partie démarre toute seule
    if (full && await startNow(id, null)) return json(res, 200, await gameView(await loadGame(id), u));
  }
  json(res, 200, await gameView(g, u));
}

async function answerQ(req, res, u, id, b) {
  await limit('ans:' + u.id, 240, 60);
  const g = await loadGame(id);
  if (g.status === 'lobby') fail(409, 'La partie n\'a pas encore commencé.');
  if (g.state && g.state.engine === 'live') fail(409, 'Cette partie se joue manche par manche.', 'LIVE');
  const pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  const i = Number(b.i);
  if (!Number.isInteger(i) || i < 0 || i >= g.qs.length) fail(400, 'Question invalide.');
  let v = b.value; if (typeof v === 'string') v = v.trim().slice(0, 600);
  if (!validAnswer(g, i, v, pl)) fail(400, 'Réponse invalide.');
  // écriture atomique : impossible de répondre deux fois à la même question
  const r = await one(
    `update nous_deux.players set ans = ans || jsonb_build_object($3::text, $4::jsonb)
     where game_id = $1 and user_id = $2 and not (ans ? $3::text) returning ans`, [id, u.id, String(i), JSON.stringify(v)]);
  if (!r) fail(409, 'Tu as déjà répondu à cette question.');
  await touch(id);
  // partie terminée quand tout le monde a tout répondu
  const { remaining } = await one(
    `select count(*)::int as remaining from nous_deux.players p, generate_series(0, $2::int - 1) k
     where p.game_id = $1 and not (p.ans ? k::text)`, [id, g.qs.length]);
  if (remaining === 0 && pl.length > 1 && g.status !== 'done') {
    if (await one(`update nous_deux.games set status = 'done', done_at = $2 where id = $1 and status <> 'done' returning id`, [id, now()])) await notifyDone(id);
    g.status = 'done';
  }
  json(res, 200, await gameView(g, u));
}

async function startGame(req, res, u, id) {
  const g = await loadGame(id);
  if (g.host !== u.id) fail(403, 'Seule la personne qui a créé la partie peut la lancer.');
  if (MODE[g.mode].k === 'open') fail(409, 'Choisissez d\'abord le jeu.');
  const { count } = await one('select count(*)::int as count from nous_deux.players where game_id = $1', [id]);
  // Arena : on peut lancer seul ; les places libres sont prises par des robots
  if (count < 2 && !isArena(g.mode)) fail(409, 'Attends qu\'au moins une autre personne rejoigne.');
  if (g.money && !(await stakes.ready(g))) fail(409, 'Partie avec mise : toutes les places doivent être prises par des joueurs dont la mise est réservée.', 'STAKES_NOT_READY');
  await startNow(id, u);
  json(res, 200, await gameView(await loadGame(id), u));
}

async function invite(req, res, u, id, b) {
  const g = await loadGame(id);
  if (!(await one('select 1 from nous_deux.players where game_id = $1 and user_id = $2', [id, u.id]))) fail(403, 'Tu ne fais pas partie de cette partie.');
  const to = str(b.email, 200, 'L\'email').toLowerCase();
  if (!EMAIL_RE.test(to)) fail(400, 'Cet email ne semble pas valide.');
  if (to === u.email) fail(400, 'Ça, c\'est ton propre email : écris celui de la personne à inviter.');
  if (!mailReady()) fail(503, 'L\'envoi d\'emails n\'est pas configuré sur le serveur.');
  await limit('invite:' + u.id, 15, 24 * 3600, 'Limite d\'invitations atteinte pour aujourd\'hui.');
  await limit('invite-ip:' + ip(req), 30, 24 * 3600, 'Limite d\'invitations atteinte pour aujourd\'hui.');
  await limit('invite-to:' + to, 5, 24 * 3600, 'Cette personne a déjà reçu plusieurs invitations aujourd\'hui.');
  const m = MODE[g.mode];
  const ok = await mailSafe(to, templates.invite({ from: u, gameTitle: m.t, gameDesc: m.s, gameId: g.id, link: `${baseUrl(req)}/?game=${g.id}` }));
  if (!ok) fail(502, 'L\'email n\'a pas pu partir. Vérifie les réglages SMTP.');
  json(res, 200, { ok: true });
}

async function runAnalysis(req, res, u, id) {
  const g = await loadGame(id), pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (pl.length < 2) fail(409, 'Il faut au moins deux joueurs.');
  await limit('ai:' + id, 4, 3600, 'Analyse déjà demandée plusieurs fois. Réessaie dans une heure.');
  const data = analyzeGame(g, pl);
  const at = now();
  await touch(id);
  await q(`insert into nous_deux.analyses (game_id, by_user, data, created_at) values ($1, $2, $3::jsonb, $4)
           on conflict (game_id) do update set by_user = excluded.by_user, data = excluded.data, created_at = excluded.created_at`, [id, u.id, JSON.stringify(data), at]);
  json(res, 200, { analysis: { by: u.id, at, data } });
}

async function emailResults(req, res, u, id) {
  const g = await loadGame(id), pl = await loadPlayers(id);
  if (!pl.some(p => p.id === u.id)) fail(403, 'Tu ne fais pas partie de cette partie.');
  if (!mailReady()) fail(503, 'L\'envoi d\'emails n\'est pas configuré sur le serveur.');
  await limit('resmail:' + id, 2, 600, 'Résultats déjà envoyés. Réessaie dans quelques minutes.');
  const m = MODE[g.mode], r = compute(g, pl);
  const an = await one('select data from nous_deux.analyses where game_id = $1', [id]);
  const rows = r.per.length ? r.per : r.pairs.map(x => ({ n: `${x.a} et ${x.b}`, v: x.pct }));
  const names = pl.map(x => x.name).join(' et ');
  const users = await all('select * from nous_deux.users where id = any($1::text[])', [pl.map(p => p.id)]);
  let sent = 0;
  for (const row of users) {
    const pu = toUser(row);
    if (await mailSafe(pu.email, templates.results({ u: pu, gameTitle: m.t, gameId: g.id, names, headline: r.headline, label: r.label, verdict: titleFor(m, r.headline), rows: m.k !== 'text' || m.sc === 'same' ? rows : [], analysis: an?.data, link: `${baseUrl(req)}/?game=${g.id}` }))) sent++;
  }
  json(res, 200, { sent });
}

async function myGames(req, res, u) {
  // toutes mes parties, avec les autres joueurs et surtout : à qui c'est le tour
  const rows = await all(
    `select g.id, g.mode, g.status, g.host, g.host_name, g.created_at, g.done_at, g.updated_at, g.result, g.custom, g.state, g.max_players, g.money, g.stake,
            coalesce(g.setter, g.host) as setter, (g.secret is not null) as has_secret, jsonb_array_length(coalesce(g.qs, '[]'::jsonb)) as nq, p.joined_at,
            (select coalesce(json_agg(json_build_object('id', o.user_id, 'name', o.name, 'n', (select count(*) from jsonb_object_keys(o.ans))) order by o.joined_at), '[]'::json)
               from nous_deux.players o where o.game_id = g.id) as players,
            (select row_to_json(r) from (select status, asker, target, answers from nous_deux.rounds rr where rr.game_id = g.id order by n desc limit 1) r) as round,
            (select count(*)::int from nous_deux.moves mv where mv.game_id = g.id and mv.answer is null) as pending
     from nous_deux.players p join nous_deux.games g on g.id = p.game_id
     where p.user_id = $1 order by g.updated_at desc nulls last limit 200`, [u.id]);
  const turnOf = r => {
    if (r.status === 'done') return [null, 'Terminée'];
    const pl = r.players || [], me = pl.findIndex(x => x.id === u.id), others = pl.filter(x => x.id !== u.id);
    const nm = id => (pl.find(x => x.id === id) || {}).name || 'l\'autre';
    if (r.status === 'lobby') return others.length ? ['them', r.host === u.id ? 'Prête : tu peux lancer' : `${r.host_name} va lancer`] : ['wait', 'En attente d\'un joueur'];
    const m = MODE[r.mode];
    if (m.k === 'q25') {
      if (!r.has_secret) return r.setter === u.id ? ['me', 'Choisis ton mot secret'] : ['them', `${nm(r.setter)} choisit un mot`];
      if (r.pending) return r.setter === u.id ? ['me', 'Réponds à sa question'] : ['them', `${nm(r.setter)} réfléchit`];
      return r.setter === u.id ? ['them', `${nm(others[0]?.id)} pose une question`] : ['me', 'Pose ta question'];
    }
    if (r.state && r.state.engine === 'live') { const t = liveTurn(r.state, u.id); if (t) return t; }
    if (r.state && r.state.engine === 'arena' && !r.state.pending) { const s = r.state, me2 = s.seats.indexOf(u.id); if (s.phase !== 'play') return ['them', 'Manche suivante dans un instant']; return s.turn === me2 ? ['me', 'C\'est ton tour'] : ['them', `Au tour de ${s.names?.[s.seats[s.turn]] || nm(s.seats[s.turn])}`]; }
    if (m.k === 'board' && r.state) {
      const s = r.state;
      if (s.over || s.done) return ['me', 'Manche finie : lance la suivante'];
      if (s.v === 'rps') return s.picks?.[me] ? ['them', `${nm(others[0]?.id)} choisit`] : ['me', 'À toi de choisir'];
      if (s.v === 'hang') { const mine = s.phase === 'word' ? s.setter === me : s.setter !== me; return mine ? ['me', s.phase === 'word' ? 'Choisis le mot secret' : 'Devine le mot'] : ['them', `${nm(others[0]?.id)} joue`]; }
      return s.turn === me ? ['me', 'C\'est ton tour'] : ['them', `Au tour de ${nm(pl[s.turn]?.id)}`];
    }
    if ((m.k === 'duel' || r.custom) && r.round) {
      const d = r.round, who = d.status === 'choose' || (d.status === 'answer' && m.k === 'duel') ? d.target : d.asker;
      if (d.status === 'answer' && (r.custom || m.v === 'match')) return d.answers && d.answers[u.id] != null ? ['them', 'On attend les autres réponses'] : ['me', 'Réponds à la question'];
      const what = { choose: 'Action ou vérité ?', prompt: 'Écris le défi ou la question', answer: 'Réponds au défi', react: 'Réagis à sa réponse' }[d.status] || 'C\'est ton tour';
      return who === u.id ? ['me', what] : ['them', `Au tour de ${nm(who)}`];
    }
    const mine = pl[me]?.n || 0, n = r.nq || 0;
    if (mine < n) return ['me', `${n - mine} question${n - mine > 1 ? 's' : ''} pour toi`];
    return ['them', 'On attend les réponses des autres'];
  };
  json(res, 200, {
    games: rows.filter(r => MODE[r.mode]).map(r => {
      const [turn, turnText] = turnOf(r);
      return {
        id: r.id, mode: r.mode, status: r.status, at: r.created_at, updatedAt: Number(r.updated_at) || r.created_at, joinedAt: r.joined_at, doneAt: r.done_at,
        mine: r.host === u.id, hostName: r.host_name, turn, turnText, canCancel: r.host === u.id && r.status === 'lobby' && ((r.players || []).length < 2 || r.money), stake: r.money ? Number(r.stake) / 100 : null,
        players: (r.players || []).map(x => ({ id: x.id, name: x.name })), others: (r.players || []).filter(x => x.id !== u.id).map(x => x.name),
      };
    }),
  });
}
// Annuler une partie que personne n'a encore rejointe : elle disparaît, les invitations aussi
async function cancelGame(req, res, u, id) {
  const g = await loadGame(id);
  if (g.host !== u.id) fail(403, 'Seule la personne qui a lancé la partie peut l\'annuler.');
  if (g.status !== 'lobby') fail(409, 'La partie a déjà commencé : tu peux la terminer, mais plus l\'annuler.');
  if (g.money) {
    const others = Number((await one(`select count(*)::int as n from nous_deux.game_stakes where game_id = $1 and user_id <> $2 and status = 'RESERVED'`, [id, u.id])).n);
    if (others) fail(409, 'Un autre joueur a déjà misé : la partie ne peut plus être annulée. Si elle ne se complète pas dans les 2 h, toutes les mises sont rendues.', 'STAKES_LOCKED');
    await cancelMoneyGame(id, 'partie annulée par son créateur', u.id); return json(res, 200, { ok: true, refunded: true });
  }
  const ok = await one(`delete from nous_deux.games where id = $1 and status = 'lobby' and (select count(*) from nous_deux.players where game_id = $1) < 2 returning id`, [id]);
  if (!ok) fail(409, 'Quelqu\'un vient de rejoindre la partie : elle ne peut plus être annulée.');
  await q('delete from nous_deux.notifications where game_id = $1', [id]);
  await track('game_cancel', { userId: u.id, mode: g.mode, gameId: id, id: 'cancel:' + id });
  json(res, 200, { ok: true });
}

/* ---------- admin ---------- */
async function adminOverview(req, res) {
  const games = (await all('select * from nous_deux.games order by created_at desc limit 300')).map(toGame).filter(g => MODE[g.mode]);
  const ids = games.map(g => g.id);
  const players = ids.length ? await all('select game_id, user_id, name, joined_at, ans from nous_deux.players where game_id = any($1::text[]) order by joined_at', [ids]) : [];
  const analyses = ids.length ? await all('select game_id, data from nous_deux.analyses where game_id = any($1::text[])', [ids]) : [];
  const moves = ids.length ? await all('select game_id, user_id, kind, text, answer from nous_deux.moves where game_id = any($1::text[]) order by id', [ids]) : [];
  const media = ids.length ? await all('select id, game_id, user_id, q, size, created_at, reported_at, deleted_at from nous_deux.media where game_id = any($1::text[]) order by created_at', [ids]) : [];
  const out = games.map(g => ({
    moves: moves.filter(m => m.game_id === g.id).map(m => ({ by: m.user_id, kind: m.kind, text: m.text, answer: m.answer })),
    media: media.filter(m => m.game_id === g.id).map(m => ({ id: m.id, by: m.user_id, q: m.q, size: m.size, at: m.created_at, reported: !!m.reported_at, deleted: !!m.deleted_at })),
    g,
    pl: players.filter(p => p.game_id === g.id).map(p => ({ id: p.user_id, name: p.name, joinedAt: p.joined_at, ans: p.ans || {}, answered: Object.keys(p.ans || {}).map(Number) })),
    an: (a => a && { data: a.data })(analyses.find(a => a.game_id === g.id)),
  }));
  const users = (await all(
    `select u.*, (select count(*)::int from nous_deux.players p where p.user_id = u.id) as games
     from nous_deux.users u where u.role <> 'admin' order by u.created_at desc limit 1000`)).map(r => ({ ...publicUser(toUser(r)), games: r.games, banned: !!r.banned_at, bannedAt: r.banned_at, banReason: r.ban_reason }));
  json(res, 200, { games: out, users });
}

/* ---------- routeur ---------- */
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname.replace(/^\/api/, '').replace(/\/$/, '') || '/';
    const method = req.method;
    // protection CSRF : les écritures doivent être du JSON venant de notre propre site
    if (method !== 'GET' && method !== 'HEAD') {
      if (!(req.headers['content-type'] || '').includes('application/json')) fail(415, 'Format non accepté.');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== (req.headers['x-forwarded-host'] || req.headers.host)) fail(403, 'Origine refusée.');
    }
    const b = method === 'POST' || method === 'PATCH' ? await readBody(req, /\/photo$/.test(path) ? 3_600_000 : 50000) : {};
    let mm;
    if (!pseudoMigrated && path !== '/health') { await db(); await migratePseudos(); }
    if (method === 'GET' && path === '/health') {
      let database = false, error, code;
      const t0 = Date.now();
      try { await db(); await one('select 1 as ok'); database = true; } catch (e) { error = e.message; code = e.code; }
      // toujours 200 : la page reste lisible pour diagnostiquer (aucun secret n'est affiché)
      if (error) logError({ level: 'warning', message: `${code} : ${error}`, path: '/interne/sante' }); // détail dans Admin → Journal des erreurs
      const hint = !error ? undefined : /allow_list|EADDRNOTALLOWED/i.test(error) ? 'network_restrictions' : /DATABASE_URL/.test(error) ? 'missing_database_url' : /password|28P01/i.test(error) ? 'bad_credentials' : 'unreachable';
      return json(res, 200, { ok: database, database, ms: Date.now() - t0, mail: mailReady(), storage: storageReady(), ai: true, push: pushReady(), admin: adminConfigured(), jwt: (process.env.JWT_SECRET || '').length >= 32, app_url: !!process.env.APP_URL, ...(hint ? { hint } : {}) });
    }
    if (method === 'GET' && path === '/push/key') return json(res, 200, { key: pushReady() ? publicKey() : null });
    if (method === 'POST' && path === '/auth/register') return await register(req, res, b);
    if (method === 'POST' && path === '/auth/login') return await login(req, res, b);
    if (method === 'POST' && path === '/auth/logout') { clearSession(req, res); return json(res, 200, { ok: true }); }
    if (method === 'POST' && path === '/auth/forgot') return await forgot(req, res, b);
    if (method === 'POST' && path === '/auth/reset') return await reset(req, res, b);
    if (method === 'GET' && path === '/auth/verify') return await verify(req, res, url.searchParams);
    if (method === 'GET' && (mm = path.match(/^\/games\/(ND-[A-Z0-9]{5})\/preview$/))) { await limit('preview:' + ip(req), 60, 60); return await preview(req, res, mm[1]); }
    // tâche quotidienne lancée par Vercel Cron (protégée par CRON_SECRET)
    // retour du navigateur depuis MonCash : on vérifie chez MonCash (jamais sur la seule foi de l'URL), puis on renvoie vers le wallet
    // erreurs du navigateur : enregistrées côté serveur, lues dans l'admin (jamais affichées dans la console)
    if (method === 'POST' && path === '/log/client') return void await logsRoutes({ method, path, b, u: await currentUser(req).catch(() => null), res, json, url, ip: ip(req), limit });
    // notification signée de DealPAM (serveur à serveur) : vérifiée, dédupliquée, jamais crue sur parole
    if (method === 'POST' && path === '/pay/webhook') {
      try { return json(res, 200, await handleWebhook(req.headers, b)); }
      catch (e) { return json(res, e.status || 500, { error: e.status === 401 ? 'Notification refusée.' : 'Erreur.' }); }
    }
    // confirmation synchrone envoyée par DealPAM (page de retour MonCash partagée, même modèle que PeguyTBN)
    if (method === 'POST' && path === '/payments/external/confirm') {
      await limit('xconfirm:' + ip(req), 60, 60);
      const r = await externalConfirm(req.headers['x-cross-signature'], typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(b), b);
      return json(res, r.http, r.body);
    }
    if (path === '/cron/payments') {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.authorization !== 'Bearer ' + secret) fail(401, 'Non autorisé.');
      const checked = await sweepPayments(40);
      await moneyMaintenance();
      return json(res, 200, { ok: true, checked });
    }
    if (method === 'GET' && path === '/moncash/return') {
      // retour du navigateur depuis MonCash : l'URL n'est jamais une preuve ; on relit la transaction chez MonCash.
      // Paiement Nous Deux → crédit unique puis wallet. Paiement d'une autre application du même compte marchand
      // (DealPAM, PeguyTBN) → renvoyé vers sa page de retour habituelle, avec les mêmes paramètres.
      const tx = String(url.searchParams.get('transactionId') || url.searchParams.get('transaction_id') || '').trim();
      let to = '/wallet?depot=retour';
      if (/^[A-Za-z0-9_-]{4,64}$/.test(tx)) {
        await limit('mcret:' + ip(req), 30, 60);
        const r = await confirmByTransaction(tx, 'browser_return').catch(() => ({ http: 502 }));
        if (r.pay) to = '/wallet?pay=' + encodeURIComponent(r.pay.id);
        else if (r.http === 404 && process.env.MONCASH_FORWARD_URL) to = process.env.MONCASH_FORWARD_URL.replace(/\/$/, '') + '/' + url.search;
      }
      res.statusCode = 302; res.setHeader('Location', to); res.setHeader('Cache-Control', 'no-store'); return res.end();
    }
    // désabonnement des rappels (lien signé dans l'e-mail, sans connexion)
    if (method === 'GET' && path === '/mail/stop') {
      const ok = await mailStop(url.searchParams.get('u'), url.searchParams.get('t'));
      res.statusCode = ok ? 200 : 400; res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nous deux</title><body style="font-family:system-ui,sans-serif;max-width:480px;margin:60px auto;padding:0 20px;text-align:center;color:#221d26"><h1 style="color:#ff5a6e">Nous deux</h1><p>${ok ? 'C\'est noté : tu ne recevras plus de rappels de parties par e-mail. Tu peux les réactiver dans ton profil.' : 'Ce lien n\'est pas valide.'}</p><p><a href="/" style="color:#ff5a6e">Ouvrir Nous deux</a></p></body>`);
    }
    if (path === '/cron/daily') {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.authorization !== 'Bearer ' + secret) fail(401, 'Non autorisé.');
      const out = await dailyJob(adminEmail());
      await purgeLogs();
      await sweepPayments(40).catch(() => {}); await moneyMaintenance().catch(() => {});
      return json(res, 200, out);
    }
    // règles publiques (page /regles) : les chiffres viennent des réglages en vigueur
    if (method === 'GET' && path === '/rules') {
      const S = await settings();
      return json(res, 200, { stakes: { enabled: !!S['finance.stakesEnabled'], min: S['stakes.min'], max: S['stakes.max'], daily: S['stakes.dailyLimit'], games: S['stakes.games'].map(m => MODE[m]?.t).filter(Boolean), lobbyHours: LOBBY_TTL / 3600_000, rules: stakes.STAKE_RULES },
        deposit: { min: S['finance.minDeposit'], max: S['finance.maxDeposit'], daily: S['finance.dailyDepositLimit'], expiry: S['finance.paymentExpiryMinutes'] },
        withdrawal: { enabled: !!S['finance.withdrawalsEnabled'], min: S['finance.minWithdrawal'], daily: S['finance.dailyWithdrawalLimit'], wagerPct: S['finance.wagerPct'], kyc: !!S['finance.kycRequired'] },
        countries: S['finance.allowedCountries'] });
    }
    if (method === 'GET' && path === '/auth/me') { const u = await currentUser(req); return json(res, 200, { user: u ? publicUser(u) : null }); }

    // lien de paiement à usage unique : propriétaire, statut et échéance vérifiés, puis consommé
    if (method === 'GET' && /^\/pay\/go\/NDW-[0-9a-f-]{36}$/.test(path)) {
      const pu = await currentUser(req);
      let to = '/wallet?depot=session';
      if (!pu) to = '/?login=1';
      else { try { to = await openSession(pu, path.slice(8)); } catch (e) { to = `/wallet?depot=${({ SESSION_USED: 'session', EXPIRED: 'expire', NOT_PENDING: 'termine' })[e.code] || 'inconnu'}`; } }
      res.statusCode = 302; res.setHeader('Location', to); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); return res.end();
    }
    const u = await needUser(req);
    req._uid = u.id;
    // entretien des mises pendant la navigation (au plus une fois par minute et par instance, 2 s max) :
    // salons jamais complétés remboursés, parties figées avancées au chrono, règlements manquants rattrapés
    if (Date.now() - maintAt > 60_000) { maintAt = Date.now(); await within(2000, moneyMaintenance); }
    if (path.startsWith('/admin/logs')) { if ((await logsRoutes({ method, path, b, u, res, json, url, ip: ip(req), limit })) !== false) return; }
    if (method === 'POST' && path === '/auth/resend') {
      await limit('resend:' + u.id, 3, 3600);
      if (u.verified) return json(res, 200, { ok: true });
      if (!mailReady()) fail(503, 'L\'envoi d\'emails n\'est pas configuré sur le serveur.');
      return json(res, 200, { ok: await sendVerify(req, u) });
    }
    if (method === 'POST' && path === '/profile/adult') {
      if (b.confirm !== true) fail(400, 'Confirmation requise.');
      const row = await one('update nous_deux.users set adult_at = coalesce(adult_at, $2) where id = $1 returning *', [u.id, now()]);
      return json(res, 200, { user: publicUser(toUser(row)) });
    }
    if (method === 'PATCH' && path === '/profile') {
      // le pseudo est définitif : attribué à l'inscription, jamais modifiable par le joueur
      if (b.pseudo != null && String(b.pseudo).replace(/^@/, '').toLowerCase() !== String(u.pseudo).toLowerCase()) fail(403, 'Le pseudo ne peut pas être modifié.');
      const pseudo = u.pseudo;
      let row;
      try {
        row = await one('update nous_deux.users set prenom = $2, nom = $3, city = $4, pseudo = $5 where id = $1 returning *',
          [u.id, str(b.prenom, 30, 'Le prénom'), str(b.nom, 40, 'Le nom', false), str(b.city, 40, 'La ville', false), pseudo]);
      } catch (e) { if (e.code === '23505') fail(409, 'Ce pseudo est déjà pris. Choisis-en un autre.'); throw e; }
      await q('update nous_deux.players set name = $2 where user_id = $1', [u.id, row.prenom]);
      await q('update nous_deux.games set host_name = $2 where host = $1', [u.id, row.prenom]);
      return json(res, 200, { user: publicUser(toUser(row)) });
    }
    if (path === '/referrals/me' || path === '/referrals/convert' || path === '/admin/referrals' || path === '/admin/referrals/config' || path.startsWith('/admin/referrals/')) {
      const adminAccess = roleOf(u) === 'admin';
      if (path.startsWith('/admin/') && !adminAccess) fail(403, 'Accès réservé à l’administration.');
      if ((await referralRoutes({ method, path, b, u, res, json, baseUrl: baseUrl(req), admin: adminAccess })) !== false) return;
    }
    if (path === '/tournaments' || path === '/leaderboards' || path === '/home/feed' || path.startsWith('/tournaments/') || path.startsWith('/admin/tournaments')) { if ((await tournamentRoutes({ method, path, b, u, res, json, url })) !== false) return; }
    if (path === '/wallet' || path.startsWith('/wallet/')) { if ((await walletRoutes({ method, path, b, u, res, json, url, req })) !== false) return; }
    if (roleOf(u) !== 'admin' && path.startsWith('/me/experiments')) { if ((await labUserRoutes({ method, path, b, u, res, json })) !== false) return; }
    if (roleOf(u) !== 'admin' && (path.startsWith('/duo/') || path === '/me/weekly')) { if ((await duoRoutes({ method, path, b, u, res, json, fail, str })) !== false) return; }
    if (roleOf(u) !== 'admin' || !path.startsWith('/admin/')) { if ((await userRoutes({ method, path, b, u, res, url, json, fail, str, limit, notify })) !== false) return; }
    // administration par rôles (propriétaire et équipe) : chaque route vérifie sa permission
    // partie avec mise invalidée ou interrompue techniquement : annulation et remboursement intégral, motivés et audités
    if (method === 'POST' && /^\/admin\/games\/ND-[A-Z0-9]{5}\/cancel-stakes$/.test(path)) {
      if (!can(u, 'finance.manage')) fail(403, 'Permission requise : finances.');
      const reason = String(b.reason || '').trim();
      if (reason.length < 10) fail(400, 'Justification obligatoire (10 caractères minimum).');
      const id = path.split('/')[3], g = await loadGame(id);
      if (!g.money) fail(400, 'Cette partie n\'est pas jouée avec mise.');
      if (await one(`select 1 from nous_deux.game_settlements where game_id = $1 and outcome = 'win' and ledger_txn is not null`, [id])) fail(409, 'Partie déjà réglée : une correction passe par une écriture compensatoire.');
      return json(res, 200, await cancelMoneyGame(id, 'annulée par l\'administration : ' + reason, u.id));
    }
    if (path.startsWith('/admin/') && (roleOf(u) === 'admin' || u.adminRole)) { if ((await financeAdminRoutes({ method, path, b, u, res, json, url })) !== false) return; }
    if (path.startsWith('/admin/mail/nudge')) {
      await needAdmin(req);
      if (method === 'GET') { const list = await nudgeList(baseUrl(req)); return json(res, 200, { ready: mailReady(), list }); }
      if (method === 'POST') { await limit('nudge:' + u.id, 10, 3600); return json(res, 200, await nudgeSend(baseUrl(req), u.id, { ids: Array.isArray(b.ids) ? b.ids.map(String).slice(0, 500) : null })); }
    }
    if (path.startsWith('/admin/')) { await needAdmin(req); if ((await labAdminRoutes({ method, path, b, admin: u.id, res, json, fail, str })) !== false) return; if ((await adminRoutes({ method, path, b, admin: u.id, res, url, json, fail, str, notify })) !== false) return; }
    if (method === 'GET' && path === '/games/mine') return await myGames(req, res, u);
    if (method === 'GET' && path === '/users/search') return await searchUsers(req, res, u, url.searchParams.get('q'));
    if (method === 'GET' && path === '/invites') return await myInvites(req, res, u);
    if (method === 'GET' && path === '/notifications') return await myNotifications(req, res, u);
    if (method === 'POST' && path === '/notifications/read') return await readNotifications(req, res, u, b);
    if (method === 'GET' && path === '/players') return await myPlayers(req, res, u);
    if (method === 'GET' && path === '/lobby') return await lobby(req, res, u);
    if (method === 'POST' && path === '/push/subscribe') { await limit('push:' + u.id, 30, 3600); if (!(await saveSub(u.id, b.subscription, req.headers['user-agent']))) fail(400, 'Abonnement invalide.'); return json(res, 200, { ok: true }); }
    if (method === 'POST' && path === '/push/unsubscribe') { await removeSub(u.id, b.endpoint); return json(res, 200, { ok: true }); }
    if ((mm = path.match(/^\/invites\/(i_[A-Za-z0-9_-]{8,20})\/(accept|decline)$/)) && method === 'POST') return await answerInvite(req, res, u, mm[1], mm[2] === 'accept');
    if (method === 'POST' && path === '/games') return await createGame(req, res, u, b);
    // conditions d'une partie avec mise, calculées par le serveur AVANT la création (taux en vigueur, pot, gain net)
    if (method === 'GET' && path === '/stakes/terms') {
      const S = await settings(), mode = url.searchParams.get('mode') || 'tttx';
      const players = Math.max(2, Math.min(6, Number(url.searchParams.get('players')) || 2)), teams = url.searchParams.get('teams') === '1';
      const stake = Math.round(Number(url.searchParams.get('stake')) || S['stakes.min']);
      const bp = await commissionBp({ mode, competition: 'stake' });
      const { balancesHtg, eligibility } = await import('../lib/wallet.js');
      return json(res, 200, { eligibility: await eligibility(u), country: u.country || null, enabled: S['finance.stakesEnabled'] && S['stakes.games'].includes(mode), open: !!S['finance.stakesEnabled'], games: S['stakes.games'], min: S['stakes.min'], max: S['stakes.max'], balance: await balancesHtg(u.id),
        terms: stakes.terms({ stake: stake * 100, players, bp, teams: teams && players % 2 === 0 }) });
    }
    if ((mm = path.match(/^\/games\/(ND-[A-Z0-9]{5})(\/[a-z-]+)?$/))) {
      const [, id, action = ''] = mm;
      if (method === 'GET' && !action) {
        // version : si rien n'a changé depuis la dernière lecture, on répond en une seule requête légère
        const t = now();
        const seen = await one('update nous_deux.players set last_seen = $3 where game_id = $1 and user_id = $2 and last_seen < $4 returning 1', [id, u.id, t, t - 10000]);
        if (seen) await touch(id); // présence : les autres voient qui est en ligne
        const v = Number(url.searchParams.get('v') || 0);
        const head = await one(`select status, (state->>'engine') as engine from nous_deux.games where id = $1`, [id]);
        if (!head) fail(404, 'Partie introuvable.');
        if (head.engine === 'live' && head.status === 'play') await tickLive(id); // échéances, pauses, révélations
        const row = await one('select updated_at from nous_deux.games where id = $1', [id]);
        if (Math.random() < 0.02) track('poll', { mode: row.mode || null, gameId: id, data: { same: !!(v && row.updated_at === v) } }).catch(() => {}); // échantillon de 2 % : coût du suivi
        if (v && row.updated_at === v) return json(res, 200, { same: true, v });
        return json(res, 200, await gameView(await loadGame(id), u));
      }
      if (method === 'POST' && action === '/photo') return await uploadPhoto(req, res, u, id, b);
      if (method === 'POST' && action === '/choose') return await chooseGame(req, res, u, id, b);
      if (method === 'POST' && action === '/invite-user') return await inviteUser(req, res, u, id, b);
      if (method === 'POST' && action === '/join') return await joinGame(req, res, u, id, b);
      if (method === 'POST' && action === '/leave') return await leaveLobby(req, res, u, id);
      if (method === 'POST' && action === '/start') return await startGame(req, res, u, id);
      if (method === 'POST' && action === '/answer') return await answerQ(req, res, u, id, b);
      if (method === 'POST' && action === '/action') return await liveAction(req, res, u, id, b);
      if (method === 'POST' && action === '/uneasy') return await uneasy(res, u, id, b);
      if (method === 'POST' && action === '/invite') return await invite(req, res, u, id, b);
      if (method === 'POST' && action === '/analyze') return await runAnalysis(req, res, u, id);
      if (method === 'POST' && action === '/email-results') return await emailResults(req, res, u, id);
      if (method === 'POST' && action === '/secret') return await setSecret(req, res, u, id, b);
      if (method === 'POST' && action === '/setter') return await setSetter(req, res, u, id, b);
      if (method === 'POST' && action === '/settings') return await gameSettings(req, res, u, id, b);
      if (method === 'POST' && action === '/turn') return await turn(req, res, u, id, b);
      if (method === 'POST' && action === '/move') return await boardMove(req, res, u, id, b);
      if (method === 'POST' && action === '/arena') return await arenaAct(req, res, u, id, b);
      if (method === 'POST' && action === '/cancel') return await cancelGame(req, res, u, id);
      if (method === 'POST' && action === '/ask') return await ask(req, res, u, id, b);
      if (method === 'POST' && action === '/reply') return await reply(req, res, u, id, b);
      if (method === 'POST' && action === '/give-up') return await giveUp(req, res, u, id);
      if (method === 'POST' && action === '/clue') return await hint25(req, res, u, id, b);
      if (method === 'POST' && action === '/rematch') return await rematch(req, res, u, id);
    }
    if ((mm = path.match(/^\/media\/(m_[A-Za-z0-9_-]{8,40})(\/[a-z]+)?$/))) {
      if (method === 'GET' && !mm[2]) return await getMedia(req, res, u, mm[1]);
      if (method === 'POST' && mm[2] === '/delete') return await deleteMedia(req, res, u, mm[1]);
      if (method === 'POST' && mm[2] === '/report') return await reportMedia(req, res, u, mm[1]);
    }
    if (method === 'POST' && (mm = path.match(/^\/admin\/users\/(u_[A-Za-z0-9_-]{4,40})\/(ban|unban)$/))) { await needAdmin(req); return await banUser(req, res, mm[1], mm[2] === 'ban', b); }
    if (method === 'GET' && (mm = path.match(/^\/admin\/games\/(ND-[A-Z0-9]{5})$/))) { await needAdmin(req); return await adminGame(req, res, mm[1]); }
    if (method === 'POST' && path === '/admin/storage-test') { await needAdmin(req); return await storageTest(req, res); }
    if (method === 'GET' && (mm = path.match(/^\/admin\/users\/(u_[A-Za-z0-9_-]{4,40})$/))) { await needAdmin(req); return await adminUser(req, res, mm[1]); }
    if (method === 'GET' && path === '/admin/overview') { await needAdmin(req); return await adminOverview(req, res); }
    fail(404, 'Route inconnue.');
  } catch (e) {
    if (process.env.DEBUG_API_ERRORS === '1') console.error('API_ERROR_DEBUG', e);
    if (e instanceof HttpError) return json(res, e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) });
    // erreurs métier des modules (wallet, tournois…) : message clair, jamais de détail technique
    if (e.status >= 400 && e.status < 500 && e.message) return json(res, e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) });
    // journal d'erreurs (admin) : référence donnée au joueur, détail technique gardé côté serveur seulement
    const rid = errRef(), gw5 = e.status === 503 || e.status === 502;
    await logError({ id: rid, side: 'serveur', level: gw5 ? 'warning' : 'error', err: e, method: req.method, path: String(req.url || ''), status: e.status || 500, code: e.code, userId: req._uid });
    if (!(e.status >= 500 && e.status < 600 && e.message)) track('error', { data: { path: String(req.url || '').split('?')[0].slice(0, 80), msg: String(e.message || '').slice(0, 120), ref: rid } }).catch(() => {});
    if (gw5) return json(res, e.status, { error: e.message, ref: rid, ...(e.code && /^[A-Z_]+$/.test(e.code) ? { code: e.code } : {}) });
    // base injoignable ou mal configurée : message clair au lieu d'une erreur générique
    const dbDown = ['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', '28P01', '28000', '3D000', 'XX000'].includes(e.code) || /DATABASE_URL|connect|timeout|tenant|password authentication/i.test(e.message || '');
    if (dbDown) return json(res, 503, { error: 'Service momentanément indisponible (base de données). Réessaie dans un instant.', ref: rid });
    if (/JWT_SECRET/.test(e.message || '')) return json(res, 503, { error: 'Service mal configuré (JWT_SECRET). Contacte l\'administrateur.' });
    json(res, 500, { error: `Erreur du serveur. Réessaie dans un instant. (réf. ${rid})`, ref: rid });
  }
}
