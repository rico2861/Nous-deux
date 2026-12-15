/* Parties avec mise réelle (argent du wallet, HTG).
   • Le montant de la mise est fixé par le serveur à la création de la partie ; un joueur rejoint en acceptant
     explicitement CE montant et les règles affichées (le montant envoyé par le navigateur sert seulement à vérifier
     qu'il a vu le bon chiffre, jamais à décider).
   • Chaque mise est réservée dans le registre (disponible → réservé) AVANT d'entrer dans la partie ; deux réservations
     simultanées ne peuvent pas dépasser le solde (contrôle atomique dans ledger_post) ; une même réservation n'est
     jamais faite deux fois (clé d'idempotence + clé primaire).
   • La partie ne démarre que quand toutes les places sont prises par des humains dont la mise est réservée (pas de robots).
   • Le résultat vient uniquement du moteur de jeu côté serveur. Règlement unique (clé primaire game_settlements +
     écriture idempotente) : pot = somme des mises ; commission = taux figé à la création × pot ; le reste va au(x) gagnant(s).
   • Égalité, partie annulée ou jamais démarrée : chaque mise est rendue intégralement, sans commission. */
import { q, one, all } from './db.js';
import { settings } from './settings.js';
import { post, acc, plat, htg, cents, alert, audit, eligibility } from './wallet.js';
import { commissionBp, commissionOf } from './commission.js';

const now = () => Date.now();
const E = (status, message, code) => Object.assign(new Error(message), { status, code });

export const STAKE_RULES = [
  'Ta mise est réservée sur ton wallet dès que tu mises ; la partie démarre quand tous les joueurs ont misé le même montant.',
  'Personne n\'a misé contre toi ? Tu annules et ta mise t\'est rendue en entier. Sans adversaire au bout de 2 h, c\'est automatique.',
  'Une fois que tout le monde a misé, pas de retour en arrière : celui qui abandonne perd, l\'autre gagne automatiquement.',
  'Ne plus jouer compte comme un abandon : trois retards au chrono et la partie est perdue.',
  'Le gagnant reçoit le gain annoncé, versé sur son wallet ; en équipe, il est partagé à parts égales. Égalité : chacun récupère sa mise.',
  'Le résultat est décidé uniquement par le serveur ; personne ne peut le modifier.',
];

// conditions financières affichées AVANT d'accepter (et enregistrées avec l'acceptation)
export function terms({ stake, players, bp, teams }) {
  const pot = stake * players, commission = commissionOf(pot, bp), winners = teams ? players / 2 : 1;
  const share = Math.floor((pot - commission) / winners);
  return {
    stake: htg(stake), players, pot: htg(pot), commissionPct: bp / 100, commission: htg(commission), winners,
    netPerWinner: htg(share), profitPerWinner: htg(share - stake), basis: 'pot', rules: STAKE_RULES,
  };
}

export async function checkCreate(u, mode, cfg, stakeHtg) {
  const S = await settings();
  if (!S['finance.stakesEnabled']) throw E(403, 'Les parties avec mise ne sont pas encore ouvertes.', 'STAKES_DISABLED');
  if (!S['stakes.games'].includes(mode)) throw E(400, 'Ce jeu ne se joue pas avec mise.', 'STAKES_GAME');
  const el = await eligibility(u); if (!el.ok) throw E(403, el.why[0], 'NOT_ELIGIBLE');
  const n = Number(stakeHtg);
  if (!Number.isInteger(n) || n < S['stakes.min'] || n > S['stakes.max']) throw E(400, `Mise entre ${S['stakes.min']} et ${S['stakes.max']} HTG, en gourdes entières.`, 'BAD_STAKE');
  if (cfg.bots) throw E(400, 'Pas de robot dans une partie avec mise.', 'NO_BOTS');
  if (cfg.players < 2) throw E(400, 'Au moins deux joueurs.', 'PLAYERS');
  return { stake: cents(n), bp: await commissionBp({ mode, competition: 'stake' }) };
}

async function dailyCheck(u, amount) {
  const S = await settings();
  const day = Number((await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.game_stakes where user_id = $1 and created_at > $2`, [u, now() - 86400000])).n);
  if (day + amount > cents(S['stakes.dailyLimit'])) throw E(429, `Limite de mises sur 24 h atteinte (${S['stakes.dailyLimit']} HTG).`, 'STAKE_DAILY_LIMIT');
  if (amount >= cents(S['risk.stakeAlert'])) await alert(u, 'high_value_stake', 'info', { amount: htg(amount) }, `${u}:${now()}`);
}

// réserve la mise du joueur pour cette partie (idempotent) ; refuse si le solde disponible ne suffit pas
export async function reserve(u, g, acceptedHtg, accepted) {
  if (!g.money || !g.stake) throw E(400, 'Cette partie n\'est pas jouée avec mise.');
  const existing = await one('select * from nous_deux.game_stakes where game_id = $1 and user_id = $2', [g.id, u.id]);
  if (existing?.status === 'RESERVED') return existing;
  if (existing) throw E(409, 'Ta mise pour cette partie a déjà été réglée ou rendue.');
  if (accepted !== true || Number(acceptedHtg) !== htg(g.stake)) throw E(400, `Accepte d'abord les conditions : mise de ${htg(g.stake)} HTG.`, 'TERMS_REQUIRED');
  const el = await eligibility(u); if (!el.ok) throw E(403, el.why[0], 'NOT_ELIGIBLE');
  await dailyCheck(u.id, g.stake);
  const rows = await all(`select kind, balance from nous_deux.wallet_accounts where owner = $1 and kind in ('cash', 'cash_won')`, [u.id]);
  const b = Object.fromEntries(rows.map(r => [r.kind, Number(r.balance)]));
  if ((b.cash || 0) + (b.cash_won || 0) < g.stake) throw E(409, `Solde insuffisant : il faut ${htg(g.stake)} HTG disponibles pour rejoindre cette partie.`, 'INSUFFICIENT_FUNDS');
  const fromCash = Math.min(b.cash || 0, g.stake), fromWon = g.stake - fromCash;
  const txn = await post({
    kind: 'stake_reserve', user: u.id, ref: g.id, memo: `Mise réservée · partie ${g.id}`, idem: `stake:${g.id}:${u.id}`, by: u.id, meta: { game: g.id, mode: g.mode },
    legs: [...(fromCash ? [{ ...acc(u.id, 'cash'), amt: -fromCash }] : []), ...(fromWon ? [{ ...acc(u.id, 'cash_won'), amt: -fromWon }] : []), { ...acc(u.id, 'cash_reserved'), amt: g.stake }],
  });
  const t = terms({ stake: g.stake, players: g.state?.config?.players || 2, bp: g.commissionBp, teams: !!g.state?.config?.teams });
  await q(`insert into nous_deux.game_stakes (game_id, user_id, amount, status, reserve_txn, accepted_terms, created_at, updated_at) values ($1, $2, $3, 'RESERVED', $4, $5::jsonb, $6, $6) on conflict do nothing`,
    [g.id, u.id, g.stake, txn, JSON.stringify({ ...t, acceptedAt: now() }), now()]);
  return one('select * from nous_deux.game_stakes where game_id = $1 and user_id = $2', [g.id, u.id]);
}

export async function refundOne(gameId, userId, reason, by = null) {
  const s = await one(`select * from nous_deux.game_stakes where game_id = $1 and user_id = $2 and status = 'RESERVED'`, [gameId, userId]);
  if (!s) return null;
  const txn = await post({ kind: 'stake_refund', user: userId, ref: gameId, memo: `Mise rendue · ${reason}`, idem: `stakerefund:${gameId}:${userId}`, by, meta: { reason },
    legs: [{ ...acc(userId, 'cash_reserved'), amt: -Number(s.amount) }, { ...acc(userId, 'cash'), amt: Number(s.amount) }] });
  await q(`update nous_deux.game_stakes set status = 'REFUNDED', release_txn = $3, updated_at = $4 where game_id = $1 and user_id = $2 and status = 'RESERVED'`, [gameId, userId, txn, now()]);
  return txn;
}

// tous les joueurs sont-ils là, avec leur mise réservée ?
export async function ready(g) {
  const need = g.state?.config?.players || 2;
  const r = await one(`select (select count(*)::int from nous_deux.players where game_id = $1) as players, (select count(*)::int from nous_deux.game_stakes where game_id = $1 and status = 'RESERVED') as stakes`, [g.id]);
  return r.players === need && r.stakes === need;
}

// partie annulée (jamais commencée, interrompue, invalidée) : tout le monde est remboursé, une seule fois
export async function cancelAll(gameId, reason, by = null, outcome = 'cancelled') {
  const first = await one(`insert into nous_deux.game_settlements (game_id, outcome, pot, commission_bp, commission, winners, reason, created_at)
    select $1, $4, coalesce(sum(amount), 0), 0, 0, '[]'::jsonb, $2, $3 from nous_deux.game_stakes where game_id = $1 and status = 'RESERVED' on conflict do nothing returning game_id`, [gameId, reason, now(), outcome]);
  const ss = await all(`select user_id from nous_deux.game_stakes where game_id = $1 and status = 'RESERVED'`, [gameId]);
  for (const s of ss) await refundOne(gameId, s.user_id, reason, by);
  if (first && by) await audit(by, 'stakes.cancel', gameId, { reason, refunded: ss.length });
  return { refunded: ss.length, first: !!first };
}

/* règlement à partir du résultat du moteur de jeu (liste des humains gagnants ; vide = égalité) */
export async function settle(g, winnerIds, how) {
  const stakes = await all(`select * from nous_deux.game_stakes where game_id = $1`, [g.id]);
  const held = stakes.filter(s => s.status === 'RESERVED');
  const done = await one('select * from nous_deux.game_settlements where game_id = $1', [g.id]);
  if (done && done.ledger_txn) return done;                       // déjà réglée : jamais deux fois
  if (done && done.outcome !== 'win') { await cancelAll(g.id, done.reason || 'annulée'); return done; }
  if (!held.length) return done;
  const holders = new Set(stakes.map(s => s.user_id));
  const winners = [...new Set(winnerIds || [])].filter(id => holders.has(id));
  if (!winners.length) { await cancelAll(g.id, how === 'cancelled' ? 'partie annulée' : 'égalité', null, how === 'cancelled' ? 'cancelled' : 'draw'); return one('select * from nous_deux.game_settlements where game_id = $1', [g.id]); }
  const pot = held.reduce((a, s) => a + Number(s.amount), 0), bp = Number(g.commissionBp ?? 0);
  const commission = commissionOf(pot, bp), net = pot - commission;
  const share = Math.floor(net / winners.length), rest = net - share * winners.length;
  const payout = winners.map((w, i) => ({ userId: w, gross: htg(Math.floor(pot / winners.length)), net: htg(share + (i === 0 ? rest : 0)), cents: share + (i === 0 ? rest : 0) }));
  // la ligne de règlement est le verrou : un seul appel l'insère ; l'écriture comptable est elle-même idempotente
  await q(`insert into nous_deux.game_settlements (game_id, outcome, pot, commission_bp, commission, winners, reason, created_at) values ($1, 'win', $2, $3, $4, $5::jsonb, $6, $7) on conflict do nothing`,
    [g.id, pot, bp, commission, JSON.stringify(payout.map(({ cents: _c, ...p }) => p)), how || 'jeu', now()]);
  const s = await one('select * from nous_deux.game_settlements where game_id = $1', [g.id]);
  if (s.outcome !== 'win') return s;
  const legs = [...held.map(h => ({ ...acc(h.user_id, 'cash_reserved'), amt: -Number(h.amount) })), ...payout.map(p => ({ ...acc(p.userId, 'cash'), amt: p.cents })), ...(commission ? [{ ...plat('revenue'), amt: commission }] : [])];
  const txn = await post({ kind: 'stake_settle', user: winners[0], ref: g.id, memo: `Règlement · partie ${g.id}`, idem: `settle:${g.id}`, by: null,
    meta: { game: g.id, mode: g.mode, pot, commissionBp: bp, commission, winners: payout.map(p => ({ userId: p.userId, net: p.cents })), how }, legs });
  await q(`update nous_deux.game_settlements set ledger_txn = $2 where game_id = $1`, [g.id, txn]);
  await q(`update nous_deux.game_stakes set status = 'SETTLED', release_txn = $2, updated_at = $3 where game_id = $1 and status = 'RESERVED'`, [g.id, txn, now()]);
  // collusion : les mêmes joueurs qui se rencontrent souvent pour de l'argent
  if (held.length === 2) {
    const [a, b] = held.map(h => h.user_id).sort();
    const n = Number((await one(`select count(*)::int as n from nous_deux.game_settlements gs where gs.created_at > $3 and gs.outcome = 'win'
      and exists (select 1 from nous_deux.game_stakes x where x.game_id = gs.game_id and x.user_id = $1) and exists (select 1 from nous_deux.game_stakes y where y.game_id = gs.game_id and y.user_id = $2)`, [a, b, now() - 86400000])).n);
    if (n >= 6) await alert(a, 'collusion_pattern', 'warning', { with: b, gamesLast24h: n }, `${a}:${b}:${new Date().toISOString().slice(0, 10)}`);
  }
  return one('select * from nous_deux.game_settlements where game_id = $1', [g.id]);
}

export async function stakeView(g, u) {
  if (!g.money) return null;
  const ss = await all(`select s.user_id, s.amount, s.status from nous_deux.game_stakes s where s.game_id = $1`, [g.id]);
  const st = await one('select * from nous_deux.game_settlements where game_id = $1', [g.id]);
  const cfg = g.state?.config || {};
  return {
    stake: htg(g.stake), commissionPct: (g.commissionBp ?? 0) / 100, terms: terms({ stake: g.stake, players: cfg.players || 2, bp: g.commissionBp ?? 0, teams: !!cfg.teams }),
    reserved: ss.filter(s => s.status === 'RESERVED').map(s => s.user_id), mine: ss.find(s => s.user_id === u?.id)?.status || null,
    settlement: st && { outcome: st.outcome, pot: htg(st.pot), commission: htg(st.commission), commissionPct: st.commission_bp / 100, winners: st.winners, reason: st.reason, at: Number(st.created_at) },
  };
}
