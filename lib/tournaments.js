/* Nous Deux Tournament Arena — moteur de compétitions indépendant des jeux (cahier, partie 6).
   • Machine à états stricte ; chaque transition est une mise à jour conditionnelle (… where status = X) : idempotente,
     sans risque si deux requêtes arrivent en même temps ou si le serveur redémarre. Le temps avance à chaque lecture
     (page tournois, accueil, administration) et chaque jour (tâche programmée).
   • Formats : élimination directe (têtes de série tirées au sort, exemptions au premier tour si le nombre n'est pas
     une puissance de 2) ; championnat toutes rondes (victoire 3 pts, nul 1, défaite 0 ; départage : confrontation
     directe, nombre de victoires, puis tirage au sort enregistré).
   • Match : une partie du jeu avec la configuration du tournoi. Délai dépassé : le joueur qui mène gagne ; égalité →
     celui qui a joué le plus de coups ; sinon la tête de série la mieux classée (décision « délai », contestable).
   • Clôture seulement quand tous les matchs sont joués et qu'aucun litige n'est ouvert ; les récompenses sont
     attribuées une seule fois (clé d'idempotence par place), commission annoncée prélevée au moment du gain.
   • Inscriptions payantes et cagnottes en argent : seulement si l'administrateur les a activées (validation juridique). */
import crypto from 'node:crypto';
import { q, one, all, transaction } from './db.js';
import { settings } from './settings.js';
import { post, audit, eligibility, htg, cents } from './wallet.js';
import { can } from './roles.js';
import { commissionBp } from './commission.js';
import { MODE } from '../shared/content.js';
import { arenaConfig, describeConfig } from '../shared/arena.js';

const now = () => Date.now();
const E = (status, message, code) => Object.assign(new Error(message), { status, code });
export const T_STATUS = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', REGISTRATION_OPEN: 'Inscriptions ouvertes', REGISTRATION_CLOSED: 'Inscriptions closes', READY: 'Prêt', LIVE: 'En cours', COMPLETED: 'Terminé', PAUSED: 'En pause', CANCELLED: 'Annulé', DISPUTED: 'Litige en cours', SETTLING: 'Versement des récompenses en cours', REFUND_PENDING: 'Remboursement en cours', REFUNDED: 'Remboursé' };
export const FORMATS = { single_elim: 'Élimination directe', round_robin: 'Championnat toutes rondes' };
export const T_GAMES = ['tttx', 'domino', 'dames', 'othello', 'rpsx', 'memory', 'quiz'];
let hooks = { createMatchGame: null, winnerOf: null, notify: async () => {} };
export const setTournamentHooks = h => { hooks = { ...hooks, ...h }; };

const slugify = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tournoi';
const token = () => crypto.randomBytes(18).toString('base64url');
const pub = t => ({
  id: t.id, slug: t.slug, name: t.name, description: t.description, image: t.image, mode: t.mode, game: MODE[t.mode]?.t, config: t.config, configLabel: describeConfig(t.config),
  format: t.format, formatLabel: FORMATS[t.format], minPlayers: t.min_players, maxPlayers: t.max_players,
  entryFee: htg(t.entry_fee), prizeMode: t.prize_mode, prizeSponsor: htg(t.prize_sponsor), prizeSplit: t.prize_split, commissionPct: Number(t.commission_pct),
  visibility: t.visibility, manualApproval: t.manual_approval, regOpenAt: Number(t.reg_open_at), regCloseAt: Number(t.reg_close_at), startAt: Number(t.start_at), endAt: t.end_at ? Number(t.end_at) : null, timezone: t.timezone, matchMinutes: t.match_minutes,
  rules: t.rules, conditions: t.conditions, refundPolicy: t.refund_policy, status: t.status, statusLabel: T_STATUS[t.status], statusReason: t.status_reason, champion: t.champion, createdAt: Number(t.created_at),
});

/* ---------------- répartition financière, affichée AVANT l'inscription ---------------- */
export function breakdown(t, registered) {
  const n = Math.max(registered, 0), fee = Number(t.entry_fee || 0);
  const gross = fee * n + Number(t.prize_sponsor || 0);
  const split = (t.prize_split || [100]).map(Number);
  const pct = Number(t.commission_pct || 0);
  const places = split.map((p, i) => { const g = Math.floor(gross * p / 100); const c = Math.floor(g * pct / 100); return { place: i + 1, pct: p, gross: htg(g), commission: htg(c), net: htg(g - c) }; });
  const maxGross = fee * t.max_players + Number(t.prize_sponsor || 0);
  return { entryFee: htg(fee), participants: n, collected: htg(fee * n), sponsor: htg(t.prize_sponsor), gross: htg(gross), commissionPct: pct, places, maxIfFull: htg(maxGross), guaranteed: Number(t.prize_sponsor || 0) > 0 ? htg(t.prize_sponsor) : 0, note: 'Récompense calculée sur les inscriptions réellement payées ; elle n\'est garantie que pour la part financée par l\'organisateur.' };
}

/* ---------------- création / modification (administration) ---------------- */
export async function saveTournament(u, b, id = null) {
  if (!can(u, 'tournaments.manage')) throw E(403, 'Tu n\'as pas la permission de gérer les tournois.');
  const S = await settings();
  const name = String(b.name || '').trim().slice(0, 80);
  if (name.length < 3) throw E(400, 'Donne un nom au tournoi.');
  if (!T_GAMES.includes(b.mode)) throw E(400, 'Jeu non disponible en tournoi.');
  const cfg = arenaConfig(b.mode, { ...(b.config || {}), players: 2, bots: 0, teams: false }, { sizes: S['arena.tttSizes'] });
  if (cfg.error) throw E(400, cfg.error);
  const format = FORMATS[b.format] ? b.format : 'single_elim';
  const minP = Math.max(2, Math.min(256, Number.parseInt(b.minPlayers, 10) || 2)), maxP = Math.max(minP, Math.min(format === 'round_robin' ? 16 : 256, Number.parseInt(b.maxPlayers, 10) || 16));
  const fee = cents(b.entryFee || 0);
  if (fee < 0 || fee > cents(100000)) throw E(400, 'Frais d\'inscription invalides.');
  if (fee > 0 && !S['finance.paidEntryEnabled']) throw E(403, 'Les tournois payants ne sont pas activés (validation juridique requise).', 'PAID_DISABLED');
  // inscriptions payantes : le pot (moins la commission) revient toujours aux gagnants, jamais gardé pour un trophée
  const prizeMode = fee > 0 || b.prizeMode === 'cash' ? 'cash' : 'trophy';
  if (prizeMode === 'cash' && !S['finance.paidEntryEnabled']) throw E(403, 'Les récompenses en argent ne sont pas activées.', 'PAID_DISABLED');
  const split = Array.isArray(b.prizeSplit) && b.prizeSplit.length ? b.prizeSplit.slice(0, 8).map(Number) : [100];
  if (split.some(x => !Number.isFinite(x) || x < 0 || x > 100) || Math.abs(split.reduce((s, x) => s + x, 0) - 100) > 0.000001) throw E(400, 'La répartition des prix doit totaliser exactement 100 %.');
  const t0 = now(), reg = Number(b.regOpenAt) || t0, close = Number(b.regCloseAt), start = Number(b.startAt);
  if (!(close > reg) || !(start >= close)) throw E(400, 'Dates incohérentes : ouverture < clôture des inscriptions ≤ début.');
  const row = {
    name, description: String(b.description || '').slice(0, 2000), image: String(b.image || '🏆').slice(0, 16), mode: b.mode, config: cfg, format, min_players: minP, max_players: maxP,
    entry_fee: fee, prize_mode: prizeMode, prize_coins: 0, prize_sponsor: Math.max(0, cents(b.prizeSponsor || 0)), prize_split: split,
    commission_pct: (await commissionBp({ mode: b.mode, competition: 'tournament' })) / 100, /* taux en vigueur, figé à la création */ visibility: b.visibility === 'private' ? 'private' : 'public', manual_approval: !!b.manualApproval,
    reg_open_at: reg, reg_close_at: close, start_at: start, end_at: Number(b.endAt) || null, timezone: String(b.timezone || 'America/Port-au-Prince').slice(0, 60), match_minutes: Math.max(5, Math.min(10080, Number.parseInt(b.matchMinutes, 10) || 60)),
    rules: String(b.rules || '').slice(0, 4000), conditions: String(b.conditions || '').slice(0, 2000), refund_policy: String(b.refundPolicy || 'Remboursement intégral si le tournoi est annulé ou si le nombre minimum de participants n\'est pas atteint.').slice(0, 2000),
  };
  if (id) {
    const t = await one('select * from nous_deux.tournaments where id = $1', [id]);
    if (!t) throw E(404, 'Tournoi introuvable.');
    if (!['DRAFT', 'PUBLISHED'].includes(t.status)) throw E(409, 'On ne modifie plus un tournoi dont les inscriptions sont ouvertes.');
    const keys = Object.keys(row);
    await q(`update nous_deux.tournaments set ${keys.map((k, i) => `${k} = $${i + 2}${['config', 'prize_split'].includes(k) ? '::jsonb' : ''}`).join(', ')}, updated_at = $${keys.length + 2} where id = $1`, [id, ...keys.map(k => (['config', 'prize_split'].includes(k) ? JSON.stringify(row[k]) : row[k])), t0]);
    await audit(u.id, 'tournament.update', id, { name });
    return id;
  }
  const tid = 't_' + crypto.randomBytes(8).toString('base64url');
  let slug = slugify(name); if (await one('select 1 from nous_deux.tournaments where slug = $1', [slug])) slug += '-' + crypto.randomBytes(2).toString('hex');
  const keys = Object.keys(row);
  await q(`insert into nous_deux.tournaments (id, slug, ${keys.join(', ')}, invite_token, status, created_by, created_at, updated_at) values ($1, $2, ${keys.map((k, i) => `$${i + 3}${['config', 'prize_split'].includes(k) ? '::jsonb' : ''}`).join(', ')}, $${keys.length + 3}, 'DRAFT', $${keys.length + 4}, $${keys.length + 5}, $${keys.length + 5})`,
    [tid, slug, ...keys.map(k => (['config', 'prize_split'].includes(k) ? JSON.stringify(row[k]) : row[k])), row.visibility === 'private' ? token() : null, u.id, t0]);
  await audit(u.id, 'tournament.create', tid, { name, mode: row.mode, format, fee: htg(fee) });
  return tid;
}

// actions de cycle de vie (administration)
export async function lifecycle(u, id, action, b = {}) {
  if (!can(u, 'tournaments.manage')) throw E(403, 'Permission refusée.');
  const t = await one('select * from nous_deux.tournaments where id = $1', [id]);
  if (!t) throw E(404, 'Tournoi introuvable.');
  const move = async (from, to, reason = null) => { const r = await one(`update nous_deux.tournaments set status = $3, status_reason = coalesce($4, status_reason), updated_at = $5 where id = $1 and status = any($2::text[]) returning id`, [id, from, to, reason, now()]); if (!r) throw E(409, `Action impossible : le tournoi est « ${T_STATUS[t.status]} ».`); };
  if (action === 'publish') await move(['DRAFT'], 'PUBLISHED');
  else if (action === 'pause') await move(['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE'], 'PAUSED', String(b.reason || 'Pause décidée par l\'organisateur').slice(0, 200));
  else if (action === 'resume') { await move(['PAUSED'], t.start_at <= now() && (await one('select 1 from nous_deux.tournament_matches where tournament_id = $1 limit 1', [id])) ? 'LIVE' : 'PUBLISHED'); }
  else if (action === 'cancel') {
    const reason = String(b.reason || '').trim(); if (reason.length < 5) throw E(400, 'Indique la raison de l\'annulation.');
    await move(['DRAFT', 'PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE', 'PAUSED', 'DISPUTED'], 'REFUND_PENDING', reason);
    await refundAll(id, u.id);
  } else if (action === 'revoke_link') {
    if (t.visibility !== 'private') throw E(400, 'Seul un tournoi privé a un lien d\'invitation.');
    await q('update nous_deux.tournaments set invite_token = $2, invite_expires = $3, updated_at = $4 where id = $1', [id, token(), Number(b.expires) || null, now()]);
  } else if (action === 'close') {
    // clôture : tous les matchs joués, aucun litige ouvert
    await finalize(id, u.id, true);
  } else throw E(400, 'Action inconnue.');
  await audit(u.id, 'tournament.' + action, id, b.reason ? { reason: b.reason } : null);
  await tick(id);
  return pub(await one('select * from nous_deux.tournaments where id = $1', [id]));
}

/* ---------------- inscriptions ---------------- */
export async function register(user, id, tok) {
  await tick(id);
  const feeInfo = await one('select entry_fee from nous_deux.tournaments where id = $1', [id]);
  if (!feeInfo) throw E(404, 'Tournoi introuvable.');
  const fee = Number(feeInfo.entry_fee);
  if (fee > 0) {
    const S = await settings();
    if (!S['finance.paidEntryEnabled']) throw E(403, 'Les inscriptions payantes ne sont pas disponibles.', 'PAID_DISABLED');
    const el = await eligibility(user); if (!el.ok) throw E(403, el.why[0], 'NOT_ELIGIBLE');
  }
  return transaction(async tx => {
    const t = await one('select * from nous_deux.tournaments where id = $1 for update', [id], tx);
    if (!t) throw E(404, 'Tournoi introuvable.');
    if (t.visibility === 'private' && !(await one('select 1 from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2', [id, user.id], tx))) {
      if (!tok || tok !== t.invite_token || (t.invite_expires && now() > t.invite_expires)) throw E(403, 'Ce tournoi est privé : il faut un lien d\'invitation valide.');
    }
    if (t.status !== 'REGISTRATION_OPEN' || now() < Number(t.reg_open_at) || now() >= Number(t.reg_close_at)) throw E(409, 'Les inscriptions ne sont pas ouvertes.');
    if (user.role === 'admin') throw E(403, 'L\'administrateur ne participe pas.');
    const existing = await one('select status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 for update', [id, user.id], tx);
    if (existing) throw E(409, 'Tu es déjà inscrit(e).');
    const cnt = Number((await one(`select count(*)::int as n from nous_deux.tournament_participants where tournament_id = $1 and status in ('registered', 'pending_approval')`, [id], tx)).n);
    if (cnt >= t.max_players) throw E(409, 'Le tournoi est complet.');
    const status = t.manual_approval ? 'pending_approval' : 'registered';
    await q('insert into nous_deux.tournament_participants (tournament_id, user_id, status, registered_at) values ($1, $2, $3, $4)', [id, user.id, status, now()], tx);
    if (fee > 0) {
      const rows = await all(`select id, kind, balance from nous_deux.wallet_accounts where owner = $1 and kind in ('cash', 'cash_won') and currency = 'HTG' order by id for update`, [user.id], tx);
      const balances = Object.fromEntries(rows.map(r => [r.kind, Number(r.balance)]));
      const available = (balances.cash || 0) + (balances.cash_won || 0);
      if (available < fee) throw E(409, 'Solde insuffisant.', 'INSUFFICIENT_FUNDS');
      const fromCash = Math.min(balances.cash || 0, fee), fromWon = fee - fromCash;
      const txn = await post({ kind: 'entry_fee', user: user.id, ref: id, memo: `Inscription : ${t.name}`, idem: `entry:${id}:${user.id}:${crypto.randomUUID()}`, by: user.id,
        legs: [{ acc: `u:${user.id}:cash`, owner: user.id, kind: 'cash', cur: 'HTG', amt: -fromCash }, ...(fromWon ? [{ acc: `u:${user.id}:cash_won`, owner: user.id, kind: 'cash_won', cur: 'HTG', amt: -fromWon }] : []), { acc: `tournament:${id}:pool`, owner: '', kind: 'tournament_pool', cur: 'HTG', amt: fee }] }, tx);
      await q('update nous_deux.tournament_participants set fee_txn = $3 where tournament_id = $1 and user_id = $2', [id, user.id, txn], tx);
    }
    return { status };
  });
}
export async function unregister(user, id) {
  return transaction(async tx => {
    const t = await one('select * from nous_deux.tournaments where id = $1 for update', [id], tx);
    if (!t) throw E(404, 'Tournoi introuvable.');
    if (!['REGISTRATION_OPEN', 'PUBLISHED'].includes(t.status)) throw E(409, 'Trop tard pour se désinscrire.');
    const p = await one('select fee_txn, status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 for update', [id, user.id], tx);
    if (!p || !['registered', 'pending_approval'].includes(p.status)) throw E(404, 'Tu n\'es pas inscrit(e).');
    if (p.fee_txn) await refundOne(t, user.id, p.fee_txn, tx);
    await q('delete from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2', [id, user.id], tx);
    return { ok: true };
  });
}
async function refundOne(t, uid, feeTxn, tx) {
  if (!feeTxn) return;
  const already = await one('select id from nous_deux.ledger_txns where idem = $1', [`refund:${t.id}:${uid}:${feeTxn}`], tx);
  if (already) return already.id;
  const original = await all(`select e.account_id, e.amount, a.kind from nous_deux.ledger_entries e
    join nous_deux.wallet_accounts a on a.id = e.account_id
    where e.txn_id = $1 and a.owner = $2 and a.kind in ('cash', 'cash_won') and e.amount < 0 order by e.account_id`, [feeTxn, uid], tx);
  const refunded = original.reduce((sum, entry) => sum - Number(entry.amount), 0);
  if (!refunded) throw E(409, 'Écriture d\'inscription introuvable : remboursement suspendu pour vérification.');
  const legs = [{ acc: `tournament:${t.id}:pool`, owner: '', kind: 'tournament_pool', cur: 'HTG', amt: -refunded },
    ...original.map(entry => ({ acc: entry.account_id, owner: uid, kind: entry.kind, cur: 'HTG', amt: -Number(entry.amount) }))];
  return post({ kind: 'entry_refund', user: uid, ref: t.id, memo: `Remboursement : ${t.name}`, idem: `refund:${t.id}:${uid}`, by: 'system', meta: { originalFeeTxn: feeTxn, refunded }, legs }, tx);
}
async function refundAll(id, by) {
  const refundedUsers = await transaction(async tx => {
    const t = await one('select * from nous_deux.tournaments where id = $1 for update', [id], tx);
    if (!t) throw E(404, 'Tournoi introuvable.');
    if (!['REFUND_PENDING', 'REFUNDED', 'CANCELLED'].includes(t.status)) throw E(409, 'Le tournoi n\'est pas en attente de remboursement.');
    const participants = await all(`select user_id, fee_txn from nous_deux.tournament_participants where tournament_id = $1 and fee_txn is not null order by user_id for update`, [id], tx);
    for (const p of participants) await refundOne(t, p.user_id, p.fee_txn, tx);
    await q(`update nous_deux.tournaments set status = case when entry_fee = 0 then 'CANCELLED' else 'REFUNDED' end, updated_at = $2 where id = $1 and status in ('REFUND_PENDING', 'REFUNDED')`, [id, now()], tx);
    return { t, users: (await all('select user_id from nous_deux.tournament_participants where tournament_id = $1', [id], tx)).map(p => p.user_id) };
  });
  for (const uid of refundedUsers.users) await hooks.notify(uid, 'tournament', `Tournoi annulé : ${refundedUsers.t.name}`, Number(refundedUsers.t.entry_fee) ? 'Tes frais d\'inscription te sont remboursés.' : refundedUsers.t.status_reason || '', null, null);
  await audit(by, 'tournament.refunds', id, null);
}
/* ---------------- génération des rencontres ---------------- */
function rng(seed) { let x = parseInt(crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8), 16) || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1e6) / 1e6; }; }
async function generate(t) {
  const ps = await all(`select user_id from nous_deux.tournament_participants where tournament_id = $1 and status = 'registered' order by registered_at`, [t.id]);
  const r = rng(t.id + ':seed'), ids = ps.map(p => p.user_id).sort(() => r() - 0.5);
  for (let i = 0; i < ids.length; i++) await q('update nous_deux.tournament_participants set seed = $3 where tournament_id = $1 and user_id = $2', [t.id, ids[i], i + 1]);
  const ins = (round, slot, a, b, status = 'pending', winner = null, how = null) => q(`insert into nous_deux.tournament_matches (id, tournament_id, round, slot, a, b, status, winner, how, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) on conflict do nothing`, [`${t.id}:${round}:${slot}`, t.id, round, slot, a, b, status, winner, how, now()]);
  if (t.format === 'single_elim') {
    let size = 1; while (size < ids.length) size *= 2;
    // têtes de série : 1 contre la dernière place, etc. ; les places manquantes sont des exemptions pour les meilleures têtes de série
    const order = [1]; while (order.length < size) { const n = order.length * 2 + 1; const next = []; for (const s of order) next.push(s, n - s); order.splice(0, order.length, ...next); }
    for (let k = 0; k < size / 2; k++) {
      const a = ids[order[2 * k] - 1] || null, b = ids[order[2 * k + 1] - 1] || null;
      if (a && b) await ins(1, k, a, b); else await ins(1, k, a || b, null, 'bye', a || b, 'exempt');
    }
  } else {
    // toutes rondes (méthode du cercle) : chaque joueur rencontre chaque autre une fois
    const list = ids.length % 2 ? [...ids, null] : ids.slice(), n = list.length;
    for (let round = 0; round < n - 1; round++) {
      for (let k = 0; k < n / 2; k++) { const a = list[k], b = list[n - 1 - k]; if (a && b) await ins(round + 1, k, a, b); }
      list.splice(1, 0, list.pop());
    }
  }
}
async function launchMatches(t) {
  // en élimination directe : seulement le tour en cours ; en toutes rondes : tous les matchs (on joue à son rythme)
  const pending = await all(`select * from nous_deux.tournament_matches where tournament_id = $1 and status = 'pending' and a is not null and b is not null order by round, slot`, [t.id]);
  const cur = t.format === 'single_elim' ? Math.min(...pending.map(m => m.round)) : null;
  for (const m of pending) {
    if (cur != null && m.round !== cur) continue;
    const claim = await one(`update nous_deux.tournament_matches set status = 'live', deadline = $2, updated_at = $3 where id = $1 and status = 'pending' returning id`, [m.id, now() + t.match_minutes * 60000, now()]);
    if (!claim) continue;
    const gid = await hooks.createMatchGame(t, m);
    await q('update nous_deux.tournament_matches set game_id = $2 where id = $1', [m.id, gid]);
    for (const p of [m.a, m.b]) await hooks.notify(p, 'tournament', `Ton match est prêt : ${t.name}`, `Tour ${m.round} · tu as ${t.match_minutes} min pour le jouer.`, gid, null);
  }
}
// une partie de tournoi vient de se terminer (ou le délai est dépassé) : on enregistre et on avance
export async function onGameDone(gameId) {
  const m = await one(`select * from nous_deux.tournament_matches where game_id = $1 and status = 'live'`, [gameId]);
  if (!m) return;
  const w = await hooks.winnerOf(gameId, m);
  if (!w) return;
  await settleMatch(m, w.winner, w.how || 'jeu', w.score || null);
  await tick(m.tournament_id);
}
async function settleMatch(m, winner, how, score) {
  const r = await one(`update nous_deux.tournament_matches set status = 'done', winner = $2, how = $3, score = $4::jsonb, updated_at = $5 where id = $1 and status in ('live', 'pending') returning id`, [m.id, winner, how, JSON.stringify(score), now()]);
  if (!r) return;
  const t = await one('select format from nous_deux.tournaments where id = $1', [m.tournament_id]);
  const loser = winner === m.a ? m.b : m.a;
  if (winner) {
    await q(`update nous_deux.tournament_participants set wins = wins + 1, points = points + 3 where tournament_id = $1 and user_id = $2`, [m.tournament_id, winner]);
    await q(`update nous_deux.tournament_participants set losses = losses + 1 ${t.format === 'single_elim' ? ", status = 'eliminated'" : ''} where tournament_id = $1 and user_id = $2`, [m.tournament_id, loser]);
  } else {
    await q(`update nous_deux.tournament_participants set draws = draws + 1, points = points + 1 where tournament_id = $1 and user_id = any($2::text[])`, [m.tournament_id, [m.a, m.b]]);
  }
}
async function advanceBracket(t) {
  const ms = await all(`select * from nous_deux.tournament_matches where tournament_id = $1 order by round, slot`, [t.id]);
  const last = Math.max(...ms.map(m => m.round));
  const cur = ms.filter(m => m.round === last);
  if (cur.some(m => !['done', 'bye'].includes(m.status))) return false;
  if (cur.length === 1) return true; // finale jouée
  for (let k = 0; k < cur.length / 2; k++) {
    const a = cur[2 * k].winner, b = cur[2 * k + 1]?.winner || null;
    const id = `${t.id}:${last + 1}:${k}`;
    if (a && b) await q(`insert into nous_deux.tournament_matches (id, tournament_id, round, slot, a, b, status, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, 'pending', $7, $7) on conflict do nothing`, [id, t.id, last + 1, k, a, b, now()]);
    else await q(`insert into nous_deux.tournament_matches (id, tournament_id, round, slot, a, b, status, winner, how, created_at, updated_at) values ($1, $2, $3, $4, $5, null, 'bye', $5, 'exempt', $6, $6) on conflict do nothing`, [id, t.id, last + 1, k, a || b, now()]);
  }
  return false;
}
// classement final
export async function standings(t) {
  const ps = await all(`select p.*, us.prenom, us.pseudo from nous_deux.tournament_participants p join nous_deux.users us on us.id = p.user_id where p.tournament_id = $1 and p.status in ('registered', 'eliminated', 'disqualified')`, [t.id]);
  const ms = await all(`select * from nous_deux.tournament_matches where tournament_id = $1`, [t.id]);
  if (t.format === 'single_elim') {
    const reach = id => Math.max(0, ...ms.filter(m => m.a === id || m.b === id).map(m => m.round + (m.winner === id ? 1 : 0)));
    return ps.map(p => ({ ...p, reach: reach(p.user_id) })).sort((a, b) => b.reach - a.reach || a.seed - b.seed).map((p, i) => ({ userId: p.user_id, prenom: p.prenom, pseudo: p.pseudo, rank: i + 1, wins: p.wins, losses: p.losses, points: p.points, seed: p.seed, status: p.status }));
  }
  const h2h = (a, b) => { const m = ms.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)); return m?.winner === a ? -1 : m?.winner === b ? 1 : 0; };
  return ps.sort((a, b) => b.points - a.points || h2h(a.user_id, b.user_id) || b.wins - a.wins || a.seed - b.seed).map((p, i) => ({ userId: p.user_id, prenom: p.prenom, pseudo: p.pseudo, rank: i + 1, wins: p.wins, losses: p.losses, draws: p.draws, points: p.points, seed: p.seed, status: p.status }));
}
// Clôture et versements repris de façon idempotente.
async function finalize(id, by, manual = false) {
  const t = await one('select * from nous_deux.tournaments where id = $1', [id]);
  if (!t) { if (manual) throw E(404, 'Tournoi introuvable.'); return; }
  const current = now();
  if (!['LIVE', 'DISPUTED', 'SETTLING'].includes(t.status)) { if (manual) throw E(409, 'Le tournoi n\'est pas en cours.'); return; }
  if (t.status !== 'SETTLING') {
    if (await one(`select 1 from nous_deux.tournament_matches where tournament_id = $1 and status in ('pending', 'live') limit 1`, [id])) { if (manual) throw E(409, 'Des matchs restent à jouer.'); return; }
    if (await one(`select 1 from nous_deux.tournament_disputes where tournament_id = $1 and status = 'open' limit 1`, [id])) { await q(`update nous_deux.tournaments set status = 'DISPUTED', updated_at = $2 where id = $1 and status = 'LIVE'`, [id, current]); if (manual) throw E(409, 'Un litige est ouvert : règle-le avant de clôturer.'); return; }
  }
  const claim = await one(`update nous_deux.tournaments set status = 'SETTLING', updated_at = $2 where id = $1 and (status in ('LIVE', 'DISPUTED') or (status = 'SETTLING' and updated_at < $3)) returning id`, [id, current, current - 5 * 60000]);
  if (!claim) { if (manual) throw E(409, 'Le versement est déjà en cours.'); return; }
  const st = await standings(t);
  const split = (t.prize_split || [100]).map(Number);
  const snapshot = await transaction(async tx => {
    const locked = await one(`select * from nous_deux.tournaments where id = $1 for update`, [id], tx);
    if (!locked || locked.status !== 'SETTLING') throw E(409, 'Règlement déjà pris en charge.');
    const old = locked.settlement_gross != null;
    const poolNow = Number((await one(`select coalesce(balance, 0)::bigint as b from nous_deux.wallet_accounts where id = $1`, [`tournament:${id}:pool`], tx))?.b || 0);
    const gross = old ? Number(locked.settlement_gross) : poolNow + Number(locked.prize_sponsor || 0);
    const savedPool = old ? Number(locked.settlement_pool) : poolNow;
    const savedSplit = old && Array.isArray(locked.settlement_split) ? locked.settlement_split.map(Number) : split;
    if (locked.prize_mode === 'cash' && gross > 0 && (savedSplit.some(x => !Number.isFinite(x) || x < 0 || x > 100) || Math.abs(savedSplit.reduce((sum, p) => sum + p, 0) - 100) > 0.000001 || !Number.isFinite(Number(locked.commission_pct)) || Number(locked.commission_pct) < 0 || Number(locked.commission_pct) > 50)) throw E(500, 'Configuration financière invalide : versements suspendus.');
    await q(`update nous_deux.tournaments set settlement_gross = $2, settlement_pool = $3, settlement_split = $4::jsonb, updated_at = $5 where id = $1`, [id, gross, savedPool, JSON.stringify(savedSplit), now()], tx);
    for (const s of st) await q('update nous_deux.tournament_participants set rank = $3 where tournament_id = $1 and user_id = $2', [id, s.userId, s.rank], tx);
    return { gross, pool: savedPool, split: savedSplit, commission: Number(locked.commission_pct), prizeMode: locked.prize_mode, name: locked.name };
  });
  for (let i = 0; i < Math.min(snapshot.split.length, st.length); i++) {
    const w = st[i].userId, g = Math.floor(snapshot.gross * snapshot.split[i] / 100);
    const commission = Math.floor(g * snapshot.commission / 100);
    await transaction(async tx => {
      const lock = await one(`select status from nous_deux.tournaments where id = $1 for update`, [id], tx);
      if (!lock || lock.status !== 'SETTLING') throw E(409, 'Règlement interrompu.');
      await q(`insert into nous_deux.user_trophies (user_id, trophy, at) values ($1, $2, $3) on conflict do nothing`, [w, `tournament:${id}:${i + 1}`, now()], tx);
      if (snapshot.prizeMode === 'cash' && snapshot.gross > 0 && g > 0) {
        const prior = await one('select id from nous_deux.ledger_txns where idem = $1', [`prize:${id}:${i + 1}`], tx);
        if (!prior) {
          const alreadyAllocated = snapshot.split.slice(0, i).reduce((sum, p) => sum + Math.floor(snapshot.gross * p / 100), 0);
          const fromPool = Math.min(g, Math.max(0, snapshot.pool - alreadyAllocated));
          await post({ kind: 'prize', user: w, ref: id, memo: `${i + 1}e place : ${snapshot.name}`, idem: `prize:${id}:${i + 1}`, by: by || 'system', meta: { gross: g, commission, commissionPct: snapshot.commission, net: g - commission },
            legs: [...(fromPool ? [{ acc: `tournament:${id}:pool`, owner: '', kind: 'tournament_pool', cur: 'HTG', amt: -fromPool }] : []), ...(g - fromPool ? [{ acc: 'platform:sponsorship', owner: '', kind: 'sponsorship', cur: 'HTG', neg: true, amt: -(g - fromPool) }] : []), { acc: `u:${w}:cash`, owner: w, kind: 'cash', cur: 'HTG', amt: g - commission }, ...(commission ? [{ acc: 'platform:revenue', owner: '', kind: 'revenue', cur: 'HTG', neg: true, amt: commission }] : [])] }, tx);
        }
      }
    });
    await hooks.notify(w, 'tournament', i === 0 ? `🏆 Tu remportes ${snapshot.name} !` : `Tu termines ${i + 1}e de ${snapshot.name}`, snapshot.prizeMode === 'trophy' ? 'Ton trophée est dans ton profil.' : 'Ta récompense est créditée dans ton wallet.', null, null);
  }
  const completed = await one(`update nous_deux.tournaments set status = 'COMPLETED', champion = $2, updated_at = $3 where id = $1 and status = 'SETTLING' returning id`, [id, st[0]?.userId || null, now()]);
  if (completed) await audit(by || 'system', 'tournament.completed', id, { champion: st[0]?.userId || null });
}

/* ---------------- le temps avance : transitions automatiques ---------------- */
export async function tick(id = null) {
  const t0 = now();
  const rows = await all(`select * from nous_deux.tournaments where (status in ('PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE', 'REFUND_PENDING') or (status = 'SETTLING' and updated_at < $1)) ${id ? 'and id = $2' : ''} limit 50`, id ? [t0 - 5 * 60000, id] : [t0 - 5 * 60000]);
  for (const t of rows) {
    const step = async (from, to, reason = null) => !!(await one(`update nous_deux.tournaments set status = $3, status_reason = coalesce($4, status_reason), updated_at = $5 where id = $1 and status = $2 returning id`, [t.id, from, to, reason, t0]));
    let s = t.status;
    if (s === 'PUBLISHED' && t0 >= t.reg_open_at && await step(s, 'REGISTRATION_OPEN')) s = 'REGISTRATION_OPEN';
    if (s === 'REGISTRATION_OPEN' && t0 >= t.reg_close_at && await step(s, 'REGISTRATION_CLOSED')) s = 'REGISTRATION_CLOSED';
    if (s === 'REGISTRATION_CLOSED') {
      await q(`update nous_deux.tournament_participants set status = 'withdrawn' where tournament_id = $1 and status = 'pending_approval'`, [t.id]);
      const n = Number((await one(`select count(*)::int as n from nous_deux.tournament_participants where tournament_id = $1 and status = 'registered'`, [t.id])).n);
      if (n >= t.min_players && await step(s, 'READY')) s = 'READY';
      else if (n < t.min_players && await step(s, 'REFUND_PENDING', `Nombre minimum de participants non atteint (${n} sur ${t.min_players}).`)) { await refundAll(t.id, 'system'); continue; }
    }
    if (s === 'READY' && t0 >= t.start_at && await step(s, 'LIVE')) { await generate(t); s = 'LIVE'; }
    if (s === 'REFUND_PENDING') { await refundAll(t.id, 'system'); continue; }
    if (s === 'SETTLING') { await finalize(t.id); continue; }
    if (s === 'LIVE') {
      // délais dépassés : décision automatique (contestable par un litige)
      for (const m of await all(`select * from nous_deux.tournament_matches where tournament_id = $1 and status = 'live' and deadline < $2`, [t.id, t0])) {
        const w = await hooks.winnerOf(m.game_id, m, true);
        await settleMatch(m, w?.winner || (await one('select user_id from nous_deux.tournament_participants where tournament_id = $1 and user_id = any($2::text[]) order by seed limit 1', [t.id, [m.a, m.b]]))?.user_id, 'délai', w?.score || null);
      }
      if (t.format === 'single_elim') { const done = await advanceBracket(t); if (done) await finalize(t.id); }
      else if (!(await one(`select 1 from nous_deux.tournament_matches where tournament_id = $1 and status in ('pending', 'live') limit 1`, [t.id]))) await finalize(t.id);
      await launchMatches(t);
    }
  }
}

/* ---------------- lecture ---------------- */
async function view(t, u, admin) {
  const parts = await all(`select p.user_id, p.status, p.seed, p.points, p.wins, p.losses, p.draws, p.rank, us.prenom, us.pseudo from nous_deux.tournament_participants p join nous_deux.users us on us.id = p.user_id where p.tournament_id = $1 order by coalesce(p.rank, 999), p.points desc, p.registered_at`, [t.id]);
  const ms = await all(`select * from nous_deux.tournament_matches where tournament_id = $1 order by round, slot`, [t.id]);
  const registered = parts.filter(p => ['registered', 'eliminated', 'disqualified'].includes(p.status)).length;
  const mine = u ? parts.find(p => p.user_id === u.id) : null;
  const name = id => parts.find(p => p.user_id === id)?.prenom || null;
  const showList = t.visibility === 'public' || admin || mine;
  return {
    ...pub(t), registered, placesLeft: Math.max(0, t.max_players - parts.filter(p => p.status !== 'withdrawn').length),
    finance: breakdown(t, registered),
    me: mine ? { status: mine.status, rank: mine.rank, points: mine.points } : null,
    participants: showList ? parts.map(p => ({ userId: p.user_id, prenom: p.prenom, pseudo: p.pseudo, status: p.status, seed: p.seed, points: p.points, wins: p.wins, losses: p.losses, draws: p.draws, rank: p.rank })) : [],
    matches: showList ? ms.map(m => ({ id: m.id, round: m.round, slot: m.slot, a: m.a, b: m.b, aName: name(m.a), bName: name(m.b), status: m.status, winner: m.winner, how: m.how, gameId: m.game_id, deadline: m.deadline ? Number(m.deadline) : null, score: m.score })) : [],
    standings: showList && ['COMPLETED', 'LIVE', 'DISPUTED'].includes(t.status) ? await standings(t) : [],
    myMatch: mine ? ms.find(m => m.status === 'live' && (m.a === u.id || m.b === u.id)) || null : null,
    ...(admin ? { inviteToken: t.invite_token, inviteExpires: t.invite_expires ? Number(t.invite_expires) : null, disputes: await all('select * from nous_deux.tournament_disputes where tournament_id = $1 order by created_at desc', [t.id]) } : {}),
  };
}
export async function tournamentRoutes({ method, path, b, u, res, json, url }) {
  let m;
  const admin = can(u, 'tournaments.view');
  // vitrine de l'accueil : jeux les plus joués, tournois en cours ou ouverts, derniers gagnants, parties avec mise
  if (method === 'GET' && path === '/home/feed') {
    const since = now() - 30 * 86400000;
    const popular = (await all(`select mode, count(*)::int as n from nous_deux.games where created_at > $1 group by mode order by n desc limit 12`, [since])).filter(r => MODE[r.mode]).map(r => ({ mode: r.mode, n: r.n }));
    const tours = (await all(`select t.*, (select count(*)::int from nous_deux.tournament_participants p where p.tournament_id = t.id and p.status in ('registered', 'eliminated', 'disqualified')) as n
      from nous_deux.tournaments t where t.visibility = 'public' and t.status in ('LIVE', 'REGISTRATION_OPEN', 'PUBLISHED', 'READY', 'REGISTRATION_CLOSED') order by case t.status when 'LIVE' then 0 when 'REGISTRATION_OPEN' then 1 else 2 end, t.start_at limit 6`)).map(t => ({ ...pub(t), registered: t.n, finance: breakdown(t, t.n) }));
    const paidWinners = await all(`
      select e.txn_id as id, us.prenom, us.nom, g.mode, null::text as tournament_name,
        e.amount::bigint as won, x.created_at as at, 'stake_settle'::text as source
      from nous_deux.ledger_entries e
      join nous_deux.ledger_txns x on x.id = e.txn_id and x.kind = 'stake_settle'
      join nous_deux.wallet_accounts a on a.id = e.account_id
      join nous_deux.users us on us.id = a.owner
      join nous_deux.games g on g.id = x.ref
      where e.amount > 0 and a.kind in ('cash', 'cash_won') and x.created_at > $1 and us.role <> 'admin' and us.banned_at is null
      union all
      select e.txn_id as id, us.prenom, us.nom, t.mode, t.name as tournament_name,
        e.amount::bigint as won, x.created_at as at, 'prize'::text as source
      from nous_deux.ledger_entries e
      join nous_deux.ledger_txns x on x.id = e.txn_id and x.kind = 'prize'
      join nous_deux.wallet_accounts a on a.id = e.account_id
      join nous_deux.users us on us.id = a.owner
      join nous_deux.tournaments t on t.id = x.ref and t.prize_mode = 'cash'
      where e.amount > 0 and a.owner is not null and a.kind in ('cash', 'cash_won')
        and x.created_at > $1 and us.role <> 'admin' and us.banned_at is null
      order by at desc limit 8
    `, [since]).catch(() => []);
    const winners = paidWinners.map(w => ({
      id: w.id,
      displayName: `${String(w.prenom || 'J').slice(0, 1).toUpperCase()}***`,
      game: w.tournament_name || MODE[w.mode]?.t || w.mode,
      mode: w.mode,
      at: Number(w.at),
      won: Number(w.won),
      source: w.source,
    }));
    const champs = [];
    const S = await settings();
    const mine = await one(`select count(*) filter (where winner = $1 or (detail->'winners') ? $1)::int as wins,
        count(*) filter (where (loser = $1 or (detail->'losers') ? $1) and not draw)::int as losses,
        count(*) filter (where draw and (detail->'losers') ? $1)::int as draws
      from nous_deux.results where at > $2 and (winner = $1 or loser = $1 or (detail->'winners') ? $1 or (detail->'losers') ? $1)`, [u.id, since]).catch(() => ({ wins: 0, losses: 0, draws: 0 }));
    const myT = await one(`select count(*)::int as n from nous_deux.tournament_participants where user_id = $1 and status <> 'withdrawn'`, [u.id]).catch(() => ({ n: 0 }));
    return json(res, 200, { me: { ...mine, points: mine.wins * 3 + mine.draws, tournaments: myT.n }, popular, tournaments: tours, winners, champions: champs, stakes: { enabled: !!S['finance.stakesEnabled'], games: S['stakes.games'], min: S['stakes.min'] } });
  }
  if (method === 'GET' && path === '/tournaments') {
    await tick();
    const rows = await all(`select t.*, (select count(*)::int from nous_deux.tournament_participants p where p.tournament_id = t.id and p.status in ('registered', 'eliminated', 'disqualified')) as n,
      exists(select 1 from nous_deux.tournament_participants p where p.tournament_id = t.id and p.user_id = $1) as mine
      from nous_deux.tournaments t where t.status <> 'DRAFT' and (t.visibility = 'public' or exists(select 1 from nous_deux.tournament_participants p where p.tournament_id = t.id and p.user_id = $1)) order by t.start_at desc limit 100`, [u.id]);
    return json(res, 200, { tournaments: rows.map(t => ({ ...pub(t), registered: t.n, mine: t.mine, finance: breakdown(t, t.n) })) });
  }
  if (method === 'GET' && (m = path.match(/^\/tournaments\/([A-Za-z0-9_-]{2,60})\/share$/))) {
    const t = await one('select * from nous_deux.tournaments where id = $1 or slug = $1', [m[1]]);
    if (!t || t.status === 'DRAFT') throw E(404, 'Tournoi introuvable.');
    const member = await one("select 1 from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 and status <> 'withdrawn'", [t.id, u.id]);
    if (t.visibility === 'private' && !admin && !member && t.created_by !== u.id) throw E(403, 'Seuls les participants peuvent partager ce tournoi privé.');
    const pathUrl = '/tournois/' + t.slug + (t.visibility === 'private' ? '?invite=' + encodeURIComponent(t.invite_token || '') : '');
    return json(res, 200, { url: pathUrl, visibility: t.visibility });
  }
  if (method === 'POST' && (m = path.match(/^\/tournaments\/(t_[A-Za-z0-9_-]+)\/invite-player$/))) {
    const t = await one('select * from nous_deux.tournaments where id = $1', [m[1]]);
    if (!t || !['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status)) throw E(409, 'Les invitations sont fermées pour ce tournoi.');
    const member = await one("select 1 from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 and status = 'registered'", [t.id, u.id]);
    if (!admin && !member && t.created_by !== u.id) throw E(403, 'Inscris-toi au tournoi pour inviter un joueur.');
    if (Number(t.entry_fee) > 0) throw E(409, 'Les invitations directes sont désactivées pour les tournois payants. Partage le lien pour laisser chaque joueur effectuer son inscription et son paiement.');
    const targetId = String(b.userId || '').trim().slice(0, 80);
    if (!targetId || targetId === u.id) throw E(400, 'Identifiant de joueur invalide.');
    const target = await one("select id, prenom from nous_deux.users where (id = $1 or lower(pseudo) = lower($1)) and role <> 'admin' and banned_at is null", [targetId]);
    if (!target) throw E(404, 'Aucun joueur actif ne correspond à cet identifiant.');
    const existing = await one("select status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2", [t.id, target.id]);
    if (existing && existing.status !== 'withdrawn') throw E(409, 'Ce joueur est déjà inscrit ou invité à participer.');
    const invitePath = '/tournois/' + t.slug + (t.visibility === 'private' ? '?invite=' + encodeURIComponent(t.invite_token || '') : '');
    const recent = await one("select 1 from nous_deux.notifications where user_id = $1 and from_user = $2 and kind = 'tournament_invite' and url = $3 and created_at > $4 limit 1", [target.id, u.id, invitePath, now() - 86400000]);
    if (recent) throw E(429, 'Tu as déjà invité ce joueur à ce tournoi au cours des dernières 24 heures.');
    const sent = await one("select count(*)::int as n from nous_deux.notifications where from_user = $1 and kind = 'tournament_invite' and created_at > $2", [u.id, now() - 86400000]);
    if (Number(sent.n) >= 20) throw E(429, 'Limite quotidienne de 20 invitations atteinte.');
    await hooks.notify(target.id, 'tournament_invite', 'Invitation à un tournoi', (u.prenom || 'Un joueur') + ' t’invite à rejoindre « ' + t.name + ' ». Ouvre l’invitation pour voir les détails.', null, u.id, invitePath);
    return json(res, 200, { ok: true, invited: target.prenom });
  }
  if (method === 'GET' && (m = path.match(/^\/tournaments\/([A-Za-z0-9_-]{2,60})$/))) {
    const t0 = await one('select * from nous_deux.tournaments where slug = $1 or id = $1', [m[1]]);
    if (!t0) throw E(404, 'Tournoi introuvable.');
    await tick(t0.id);
    const t = await one('select * from nous_deux.tournaments where id = $1', [t0.id]);
    const tok = url.searchParams.get('invite');
    const member = await one('select 1 from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2', [t.id, u.id]);
    if ((t.status === 'DRAFT' && !admin) || (t.visibility === 'private' && !admin && !member && (tok !== t.invite_token || (t.invite_expires && now() > t.invite_expires)))) throw E(404, 'Tournoi introuvable.');
    return json(res, 200, { tournament: await view(t, u, admin) });
  }
  if (method === 'POST' && (m = path.match(/^\/tournaments\/(t_[A-Za-z0-9_-]+)\/(register|unregister|dispute)$/))) {
    if (m[2] === 'register') return json(res, 200, await register(u, m[1], b.invite));
    if (m[2] === 'unregister') return json(res, 200, await unregister(u, m[1]));
    const match = await one(`select * from nous_deux.tournament_matches where id = $1 and tournament_id = $2 and ($3 in (a, b))`, [String(b.match || ''), m[1], u.id]);
    if (!match) throw E(404, 'Match introuvable.');
    const reason = String(b.reason || '').trim(); if (reason.length < 10) throw E(400, 'Explique le problème (10 caractères minimum).');
    await q(`insert into nous_deux.tournament_disputes (id, tournament_id, match_id, by_user, reason, created_at) values ($1, $2, $3, $4, $5, $6)`, ['d_' + crypto.randomBytes(8).toString('base64url'), m[1], match.id, u.id, reason.slice(0, 1000), now()]);
    return json(res, 200, { ok: true });
  }
  // ---- classements (manches et parties gagnées, champions de tournois) ----
  if (method === 'GET' && path === '/leaderboards') return json(res, 200, await leaderboards(u, url.searchParams));
  // ---- administration ----
  if (path.startsWith('/admin/tournaments')) {
    if (!admin) throw E(403, 'Permission refusée.');
    if (method === 'GET' && path === '/admin/tournaments') {
      await tick();
      const rows = await all(`select t.*, (select count(*)::int from nous_deux.tournament_participants p where p.tournament_id = t.id and p.status <> 'withdrawn') as n, (select count(*)::int from nous_deux.tournament_disputes d where d.tournament_id = t.id and d.status = 'open') as disputes from nous_deux.tournaments t order by t.created_at desc limit 200`);
      return json(res, 200, { tournaments: rows.map(t => ({ ...pub(t), registered: t.n, openDisputes: t.disputes })), statuses: T_STATUS, formats: FORMATS, games: T_GAMES.map(id => ({ id, t: MODE[id].t })), paidEnabled: (await settings())['finance.paidEntryEnabled'] });
    }
    if (method === 'POST' && path === '/admin/tournaments') return json(res, 201, { id: await saveTournament(u, b) });
    if (method === 'GET' && (m = path.match(/^\/admin\/tournaments\/(t_[A-Za-z0-9_-]+)$/))) { await tick(m[1]); const t = await one('select * from nous_deux.tournaments where id = $1', [m[1]]); if (!t) throw E(404, 'Tournoi introuvable.'); return json(res, 200, { tournament: await view(t, u, true) }); }
    if (method === 'POST' && (m = path.match(/^\/admin\/tournaments\/(t_[A-Za-z0-9_-]+)$/))) return json(res, 200, { id: await saveTournament(u, b, m[1]) });
    if (method === 'POST' && (m = path.match(/^\/admin\/tournaments\/(t_[A-Za-z0-9_-]+)\/(publish|pause|resume|cancel|close|revoke_link)$/))) return json(res, 200, { tournament: await lifecycle(u, m[1], m[2], b) });
    if (method === 'POST' && (m = path.match(/^\/admin\/tournaments\/(t_[A-Za-z0-9_-]+)\/participants$/))) {
      if (!can(u, 'tournaments.manage')) throw E(403, 'Permission refusée.');
      const t = await one('select * from nous_deux.tournaments where id = $1', [m[1]]);
      const target = await one('select id from nous_deux.users where lower(pseudo) = lower($1) or id = $1', [String(b.user || '').replace(/^@/, '')]);
      if (!t || !target) throw E(404, 'Introuvable.');
      if (b.action === 'add') await transaction(async tx => {
        const locked = await one('select * from nous_deux.tournaments where id = $1 for update', [t.id], tx);
        if (!locked || !['PUBLISHED', 'REGISTRATION_OPEN'].includes(locked.status)) throw E(409, 'Les inscriptions ne sont pas ouvertes.');
        if (Number(locked.entry_fee)) throw E(409, 'Un tournoi payant ne permet pas l'ajout manuel.');
        const count = Number((await one(`select count(*)::int as n from nous_deux.tournament_participants where tournament_id = $1 and status in ('registered', 'pending_approval')`, [t.id], tx)).n);
        const existing = await one('select status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 for update', [t.id, target.id], tx);
        if (existing && ['registered', 'pending_approval'].includes(existing.status)) throw E(409, 'Ce joueur est déjà inscrit.');
        if (count >= locked.max_players) throw E(409, 'Le tournoi est complet.');
        await q(`insert into nous_deux.tournament_participants (tournament_id, user_id, status, registered_at) values ($1, $2, 'registered', $3) on conflict (tournament_id, user_id) do update set status = 'registered', registered_at = excluded.registered_at`, [t.id, target.id, now()], tx);
      });
      else if (b.action === 'approve') await transaction(async tx => {
        const locked = await one('select * from nous_deux.tournaments where id = $1 for update', [t.id], tx);
        if (!locked || !['REGISTRATION_OPEN', 'PUBLISHED'].includes(locked.status)) throw E(409, 'Les inscriptions ne sont plus ouvertes.');
        const pending = await one(`select status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 for update`, [t.id, target.id], tx);
        if (!pending || pending.status !== 'pending_approval') throw E(409, 'Cette inscription ne peut pas être validée.');
        const count = Number((await one(`select count(*)::int as n from nous_deux.tournament_participants where tournament_id = $1 and status = 'registered'`, [t.id], tx)).n);
        if (count >= locked.max_players) throw E(409, 'Le tournoi est complet.');
        await q(`update nous_deux.tournament_participants set status = 'registered' where tournament_id = $1 and user_id = $2 and status = 'pending_approval'`, [t.id, target.id], tx);
      });
      else if (b.action === 'remove') await transaction(async tx => {
        const locked = await one('select * from nous_deux.tournaments where id = $1 for update', [t.id], tx);
        if (!locked) throw E(404, 'Tournoi introuvable.');
        const p = await one('select fee_txn, status from nous_deux.tournament_participants where tournament_id = $1 and user_id = $2 for update', [t.id, target.id], tx);
        if (!p) throw E(404, 'Participant introuvable.');
        if (p.fee_txn && locked.status !== 'LIVE') await refundOne(locked, target.id, p.fee_txn, tx);
        await q(`update nous_deux.tournament_participants set status = $3 where tournament_id = $1 and user_id = $2`, [t.id, target.id, locked.status === 'LIVE' ? 'disqualified' : 'withdrawn'], tx);
      });
      else throw E(400, 'Action inconnue.');
      await audit(u.id, 'tournament.participant.' + b.action, t.id, { user: target.id });
      return json(res, 200, { ok: true });
    }
    if (method === 'POST' && (m = path.match(/^\/admin\/tournaments\/(t_[A-Za-z0-9_-]+)\/disputes\/(d_[A-Za-z0-9_-]+)$/))) {
      if (!can(u, 'tournaments.manage')) throw E(403, 'Permission refusée.');
      const d = await one('select * from nous_deux.tournament_disputes where id = $1 and tournament_id = $2', [m[2], m[1]]);
      if (!d) throw E(404, 'Litige introuvable.');
      const decision = String(b.decision || '').trim(); if (decision.length < 5) throw E(400, 'Motive la décision.');
      if (b.winner) {
        // arbitrage : on corrige le vainqueur d'un match (seulement s'il n'y a pas eu de tour suivant joué)
        const match = await one('select * from nous_deux.tournament_matches where id = $1', [d.match_id]);
        if (!match || ![match.a, match.b].includes(b.winner)) throw E(400, 'Vainqueur invalide.');
        if (match.winner !== b.winner) {
          await q(`update nous_deux.tournament_matches set status = 'live' where id = $1`, [match.id]);
          const old = match.winner;
          if (old) await q(`update nous_deux.tournament_participants set wins = wins - 1, points = points - 3 where tournament_id = $1 and user_id = $2`, [m[1], old]);
          if (old) await q(`update nous_deux.tournament_participants set losses = greatest(losses - 1, 0), status = 'registered' where tournament_id = $1 and user_id = $2`, [m[1], b.winner]);
          await settleMatch({ ...match, status: 'live' }, b.winner, 'arbitrage', match.score);
        }
      }
      await q(`update nous_deux.tournament_disputes set status = 'closed', decision = $2, decided_by = $3, decided_at = $4 where id = $1`, [d.id, decision, u.id, now()]);
      await audit(u.id, 'tournament.dispute', m[1], { dispute: d.id, decision, winner: b.winner || null });
      if (!(await one(`select 1 from nous_deux.tournament_disputes where tournament_id = $1 and status = 'open' limit 1`, [m[1]]))) { await q(`update nous_deux.tournaments set status = 'LIVE' where id = $1 and status = 'DISPUTED'`, [m[1]]); await tick(m[1]); }
      return json(res, 200, { ok: true });
    }
  }
  return false;
}


/* ===== Classements : points = 3 par victoire, 1 par nul ; mes stats, par jeu, hebdo, mensuel, tournois, mes championnats, mon historique =====
   Une ligne de résultats = une manche ou une partie décidée par le serveur (jamais par le navigateur). */
const PERIOD = { week: 7, month: 30, general: 365 };
const involve = `(r.winner = $U or r.loser = $U or coalesce(r.detail->'winners', '[]'::jsonb) ? $U or coalesce(r.detail->'losers', '[]'::jsonb) ? $U)`;
async function rankTable(since, mode, limit = 50) {
  const p = [since]; if (mode) p.push(mode);
  const rows = await all(`with r as (select r.* from nous_deux.results r left join nous_deux.games g on g.id = r.game_id where r.at > $1 ${mode ? 'and r.mode = $2' : ''} and coalesce((g.state->'config'->>'bots')::int, 0) = 0), part as (
      select r.winner as uid, 'w' as k from r where r.winner is not null and jsonb_typeof(r.detail->'winners') is distinct from 'array'
      union all select jsonb_array_elements_text(r.detail->'winners'), 'w' from r where jsonb_typeof(r.detail->'winners') = 'array' and not r.draw
      union all select r.loser, 'l' from r where r.loser is not null and jsonb_typeof(r.detail->'losers') is distinct from 'array'
      union all select jsonb_array_elements_text(r.detail->'losers'), case when r.draw then 'd' else 'l' end from r where jsonb_typeof(r.detail->'losers') = 'array')
    select us.id, us.prenom, us.pseudo, count(*) filter (where k = 'w')::int as wins, count(*) filter (where k = 'l')::int as losses, count(*) filter (where k = 'd')::int as draws
    from part join nous_deux.users us on us.id = part.uid where us.role <> 'admin' and us.banned_at is null
    group by us.id, us.prenom, us.pseudo`, p);
  return rows.map(r => ({ ...r, played: r.wins + r.losses + r.draws, points: r.wins * 3 + r.draws, rate: r.wins + r.losses + r.draws ? Math.round(100 * r.wins / (r.wins + r.losses + r.draws)) : 0 }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses).map((r, i) => ({ rank: i + 1, ...r })).slice(0, limit === Infinity ? undefined : 100000);
}
export async function leaderboards(u, sp) {
  const tab = ['general', 'game', 'week', 'month', 'tournaments', 'mine', 'history'].includes(sp.get('tab')) ? sp.get('tab') : 'general';
  const mode = MODE[sp.get('mode')] ? sp.get('mode') : '';
  const days = PERIOD[tab] || 365, since = now() - days * 86400000;
  const all365 = await rankTable(now() - 365 * 86400000, '', Infinity);
  const mine = all365.find(r => r.id === u.id) || { rank: null, played: 0, wins: 0, losses: 0, draws: 0, points: 0, rate: 0 };
  const tstats = await one(`select count(*)::int as played, count(*) filter (where t.champion = $1)::int as won from nous_deux.tournament_participants p join nous_deux.tournaments t on t.id = p.tournament_id where p.user_id = $1 and p.status <> 'withdrawn'`, [u.id]);
  const rewards = await one(`select coalesce(sum(e.amount) filter (where t.kind = 'prize'), 0)::bigint as prizes, coalesce(sum(e.amount) filter (where t.kind = 'stake_settle'), 0)::bigint as stakes
    from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
    where a.owner = $1 and a.kind in ('cash', 'cash_won') and e.amount > 0 and t.kind in ('prize', 'stake_settle')`, [u.id]).catch(() => ({ prizes: 0, stakes: 0 }));
  const me = { ...mine, id: u.id, tournaments: tstats.played, tournamentsWon: tstats.won, rewards: htg(Number(rewards.prizes) + Number(rewards.stakes)), prizes: htg(rewards.prizes) };
  const out = { tab, mode, days, me, games: Object.keys(MODE).filter(k => MODE[k].k === 'arena' || ['ttt', 'c4', 'hang', 'rps'].includes(k)).map(id => ({ id, t: MODE[id].t })) };
  const pub = r => ({ rank: r.rank, id: r.id, prenom: r.prenom, pseudo: r.pseudo, played: r.played, wins: r.wins, losses: r.losses, draws: r.draws, points: r.points, rate: r.rate, me: r.id === u.id });
  if (['general', 'week', 'month', 'game'].includes(tab)) {
    const list = tab === 'general' && !mode ? all365 : await rankTable(since, tab === 'game' ? mode : mode, Infinity);
    out.players = list.slice(0, 50).map(pub);
    const my = list.find(r => r.id === u.id); if (my && my.rank > 50) out.myRow = pub(my);
  }
  if (tab === 'game' && !mode) {
    // un podium par jeu
    out.perGame = [];
    for (const g of out.games) { const l = await rankTable(since, g.id, 3); if (l.length) out.perGame.push({ ...g, top: l.slice(0, 3).map(pub) }); }
  }
  if (tab === 'tournaments') {
    out.champions = (await all(`
      select t.name, t.slug, t.image, t.mode, us.prenom, t.updated_at,
        coalesce(sum(e.amount), 0)::bigint as paid_net
      from nous_deux.tournaments t
      join nous_deux.users us on us.id = t.champion
      join nous_deux.ledger_txns x on x.ref = t.id and x.kind = 'prize'
      join nous_deux.ledger_entries e on e.txn_id = x.id and e.amount > 0
      join nous_deux.wallet_accounts a on a.id = e.account_id and a.owner = us.id and a.kind in ('cash', 'cash_won')
      where t.status = 'COMPLETED' and t.visibility = 'public' and t.prize_mode = 'cash'
      group by t.id, us.id, us.prenom
      having coalesce(sum(e.amount), 0) > 0
      order by t.updated_at desc limit 30
    `)).map(c => ({ ...c, displayName: `${String(c.prenom || 'J').slice(0, 1).toUpperCase()}***`, game: MODE[c.mode]?.t, at: Number(c.updated_at) }));
    out.titles = (await all(`
      select us.id, us.prenom, count(distinct t.id)::int as titles
      from nous_deux.tournaments t
      join nous_deux.users us on us.id = t.champion
      join nous_deux.ledger_txns x on x.ref = t.id and x.kind = 'prize'
      join nous_deux.ledger_entries e on e.txn_id = x.id and e.amount > 0
      join nous_deux.wallet_accounts a on a.id = e.account_id and a.owner = us.id and a.kind in ('cash', 'cash_won')
      where t.status = 'COMPLETED' and t.prize_mode = 'cash'
      group by us.id, us.prenom
      having count(distinct t.id) > 0
      order by titles desc limit 20
    `)).map((r, i) => ({ rank: i + 1, ...r, displayName: `${String(r.prenom || 'J').slice(0, 1).toUpperCase()}***`, me: r.id === u.id }));
  }
  if (tab === 'mine') {
    const rows = await all(`select t.id, t.name, t.slug, t.image, t.mode, t.status, t.format, t.champion, t.entry_fee, t.prize_mode, t.start_at, p.status as my_status, p.wins, p.losses, p.draws, p.points, p.rank,
        (select count(*)::int from nous_deux.tournament_participants x where x.tournament_id = t.id and x.status <> 'withdrawn') as players,
        (select coalesce(sum(e.amount), 0)::bigint from nous_deux.ledger_txns lt join nous_deux.ledger_entries e on e.txn_id = lt.id join nous_deux.wallet_accounts a on a.id = e.account_id where lt.kind = 'prize' and lt.ref = t.id and a.owner = $1 and a.kind in ('cash', 'cash_won') and e.amount > 0) as prize,
        (select us.prenom from nous_deux.users us where us.id = t.champion) as champion_name
      from nous_deux.tournament_participants p join nous_deux.tournaments t on t.id = p.tournament_id where p.user_id = $1 and p.status <> 'withdrawn' order by coalesce(t.start_at, t.created_at) desc limit 50`, [u.id]);
    const next = await all(`select m.tournament_id, m.round, m.a, m.b, m.game_id, m.status, m.deadline, (select prenom from nous_deux.users where id = case when m.a = $1 then m.b else m.a end) as opponent
      from nous_deux.tournament_matches m where (m.a = $1 or m.b = $1) and m.status in ('pending', 'live') order by m.round`, [u.id]);
    // classement réel de chaque championnat, calculé depuis les matchs joués (3 pts victoire, 1 nul ; exemptions non comptées)
    const ids = rows.map(t => t.id);
    const matches = ids.length ? await all(`select tournament_id, round, a, b, status, winner, how from nous_deux.tournament_matches where tournament_id = any($1::text[])`, [ids]) : [];
    const people = ids.length ? await all(`select p.tournament_id, p.user_id, p.status, us.prenom, us.pseudo from nous_deux.tournament_participants p join nous_deux.users us on us.id = p.user_id where p.tournament_id = any($1::text[]) and p.status <> 'withdrawn'`, [ids]) : [];
    const standingsOf = t => {
      const st = new Map(people.filter(x => x.tournament_id === t.id).map(x => [x.user_id, { id: x.user_id, prenom: x.prenom, pseudo: x.pseudo, status: x.status, played: 0, wins: 0, draws: 0, losses: 0, points: 0, round: 0, me: x.user_id === u.id }]));
      for (const m of matches.filter(x => x.tournament_id === t.id)) {
        for (const pid of [m.a, m.b]) { const r = st.get(pid); if (r && m.round > r.round) r.round = m.round; }
        if (!['done', 'forfeit'].includes(m.status) || !m.a || !m.b) continue;
        const A = st.get(m.a), B = st.get(m.b);
        for (const r of [A, B]) if (r) r.played++;
        if (!m.winner) { for (const r of [A, B]) if (r) { r.draws++; r.points += 1; } continue; }
        const W = st.get(m.winner), L = m.winner === m.a ? B : A;
        if (W) { W.wins++; W.points += 3; } if (L) L.losses++;
      }
      const list = [...st.values()].sort((x, y) => (y.id === t.champion) - (x.id === t.champion) || y.points - x.points || y.round - x.round || y.wins - x.wins || x.losses - y.losses || x.prenom.localeCompare(y.prenom));
      return list.map((r, i) => ({ ...r, rank: i + 1, champion: r.id === t.champion, out: ['eliminated', 'disqualified'].includes(r.status) }));
    };
    out.championships = rows.map(t => ({
      standings: standingsOf(t), rounds: Math.max(0, ...matches.filter(x => x.tournament_id === t.id).map(x => x.round)), id: t.id, name: t.name, slug: t.slug, image: t.image, mode: t.mode, game: MODE[t.mode]?.t, status: t.status, format: t.format, players: t.players, myStatus: t.my_status, wins: t.wins, losses: t.losses, draws: t.draws, points: t.points, rank: t.rank,
      champion: t.champion === u.id ? 'toi' : t.champion_name, won: t.champion === u.id, prize: htg(t.prize), paid: Number(t.entry_fee) > 0, entry: htg(t.entry_fee), at: Number(t.start_at) || null,
      next: next.filter(n => n.tournament_id === t.id).map(n => ({ round: n.round, opponent: n.opponent || 'à déterminer', gameId: n.game_id, status: n.status, deadline: Number(n.deadline) || null })) }));
    out.championships = out.championships.map(c => { const m = c.standings.find(x => x.me); return { ...c, wins: m?.wins ?? 0, losses: m?.losses ?? 0, draws: m?.draws ?? 0, points: m?.points ?? 0, rank: m?.rank ?? null }; });
  }
  if (tab === 'history') {
    const rows = await all(`select r.id, r.game_id, r.mode, r.round, r.winner, r.loser, r.draw, r.detail, r.at, (select prenom from nous_deux.users where id = case when r.winner = $1 then r.loser else r.winner end) as opp
      from nous_deux.results r where ${involve.replaceAll('$U', '$1')} order by r.at desc limit 60`, [u.id]);
    out.history = rows.map(r => {
      const won = r.winner === u.id || (Array.isArray(r.detail?.winners) && r.detail.winners.includes(u.id) && !r.draw);
      return { id: r.id, gameId: r.game_id, game: MODE[r.mode]?.t || r.mode, round: r.round, outcome: r.draw ? 'draw' : won ? 'win' : 'loss', opponent: r.opp || null, how: r.detail?.how || null, at: Number(r.at) };
    });
  }
  return out;
}
