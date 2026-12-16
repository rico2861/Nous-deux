/* Administration financière de Nous Deux (argent réel, HTG).
   • Chaque route exige une permission précise ; chaque action sensible est écrite dans le journal d'audit (protégé).
   • Tous les chiffres viennent des paiements et des écritures comptables réelles : rien n'est simulé ni calculé
     dans le navigateur. Les montants sont stockés en centimes entiers, affichés en gourdes.
   • Le volume des mises n'est jamais présenté comme un revenu : le revenu de la plateforme = commissions validées.
   • Aucun administrateur ne modifie un solde ni n'efface une transaction : une correction est une écriture
     compensatoire justifiée (propriétaire uniquement). Un paiement échoué ne devient réussi que sur preuve du fournisseur. */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { settings, setSettings, DEFAULTS } from './settings.js';
import * as mc from './moncash.js';
import * as gw from './gateway.js';
import { post, audit, reconcile, verifyPayment, payView, htg, cents, ACC, balancesHtg, PAY_STATUS, OP_LABEL, maybeSweep, notifyUser, withdrawalsOpen, wagerStatus } from './wallet.js';
import { can, ROLES, roleOfAdmin, permsOf } from './roles.js';
import { commissionBp, setRate, rateHistory, COMPETITIONS } from './commission.js';
import { MODE } from '../shared/content.js';

const now = () => Date.now();
const E = (status, message, code) => Object.assign(new Error(message), { status, code });
const need = (u, p) => { if (!can(u, p)) throw E(403, 'Tu n\'as pas la permission pour cette action.', 'FORBIDDEN'); };
const TZ = 'America/Port-au-Prince';
const DAY = 86400000;

/* ---------------- périodes (fuseau de la plateforme ; horodatages stockés en UTC) ---------------- */
function tzOffset(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}
const localParts = t => { const d = new Date(t + tzOffset(t)); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }; };
const localMidnight = (y, m, d) => { const g = Date.UTC(y, m, d); return g - tzOffset(g - tzOffset(g)); };
export function period(key, fromQ, toQ, t = now()) {
  const { y, m, d } = localParts(t), today = localMidnight(y, m, d);
  const P = {
    today: [today, t], yesterday: [localMidnight(y, m, d - 1), today], '7d': [t - 7 * DAY, t], '30d': [t - 30 * DAY, t],
    month: [localMidnight(y, m, 1), t], prevmonth: [localMidnight(y, m - 1, 1), localMidnight(y, m, 1)],
    year: [localMidnight(y, 0, 1), t], prevyear: [localMidnight(y - 1, 0, 1), localMidnight(y, 0, 1)], all: [0, t],
  };
  if (key === 'custom') {
    const a = Date.parse(fromQ), b = Date.parse(toQ);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) throw E(400, 'Période personnalisée invalide.');
    const pa = localParts(a + 12 * 3600000), pb = localParts(b + 12 * 3600000);
    return { key, from: localMidnight(pa.y, pa.m, pa.d), to: Math.min(t, localMidnight(pb.y, pb.m, pb.d + 1)) };
  }
  const [from, to] = P[key] || P['30d'];
  return { key: P[key] ? key : '30d', from, to };
}
const windows = (t = now()) => { const { y, m, d } = localParts(t); return { today: localMidnight(y, m, d), week: t - 7 * DAY, month: localMidnight(y, m, 1), year: localMidnight(y, 0, 1) }; };

/* ---------------- transactions : paiements MonCash, retraits, opérations du wallet ---------------- */
const TYPES = { deposit: 'Dépôt', withdrawal: 'Retrait', stake: 'Mise / règlement', entry: 'Inscription tournoi', refund: 'Remboursement', prize: 'Gain', adjustment: 'Correction' };
const LEDGER_TYPE = { stake_reserve: 'stake', stake_settle: 'stake', stake_refund: 'refund', entry_fee: 'entry', entry_refund: 'refund', prize: 'prize', adjustment: 'adjustment', withdrawal_hold: 'withdrawal', withdrawal_release: 'refund', withdrawal: 'withdrawal' };

async function txList(f, limit = 200) {
  const out = [];
  const qs = String(f.q || '').trim();
  const users = qs && !/^(NDW-|wd_|tx_|ND-)/i.test(qs) ? (await all(`select id from nous_deux.users where lower(pseudo) = lower($1) or lower(email) = lower($1) or id = $1 or lower(prenom) = lower($1) limit 20`, [qs.replace(/^@/, '')])).map(r => r.id) : [];
  const want = t => !f.type || f.type === 'all' || f.type === t;
  const min = f.min != null && f.min !== '' ? cents(f.min) : null, max = f.max != null && f.max !== '' ? cents(f.max) : null;
  const from = Number(f.from) || 0, to = Number(f.to) || now() + 1;
  if (want('deposit') && (!f.method || f.method === 'moncash')) {
    const w = ['p.created_at >= $1', 'p.created_at < $2'], a = [from, to];
    const add = (sql, v) => { a.push(v); w.push(sql.replace('?', '$' + a.length)); };
    if (f.status) add('p.status = ?', f.status);
    if (min != null) add('p.amount >= ?', min);
    if (max != null) add('p.amount <= ?', max);
    if (qs) { if (users.length) add('p.user_id = any(?::text[])', users); else { a.push(qs); const k = '$' + a.length; w.push(`(p.id = ${k} or p.provider_txn = ${k} or p.gateway_id = ${k} or p.order_id = ${k})`); } }
    if (f.view === 'pending') w.push(`p.status in ('CREATED','PENDING','PROCESSING')`);
    if (f.view === 'expired') w.push(`p.status = 'EXPIRED'`);
    if (f.view === 'intervention') w.push(`(p.status = 'UNDER_REVIEW' or (p.status in ('CREATED','PENDING','PROCESSING') and p.expires_at < ${now() - 30 * 60000}))`);
    if (f.view === 'inconsistent') w.push(`((p.status = 'SUCCESS' and (p.ledger_txn is null or p.paid_amount is distinct from p.amount)) or p.status = 'UNDER_REVIEW')`);
    if (f.view === 'duplicates') w.push(`exists (select 1 from nous_deux.payment_transactions x where x.user_id = p.user_id and x.id <> p.id and x.amount = p.amount and x.status = 'SUCCESS' and p.status = 'SUCCESS' and abs(x.created_at - p.created_at) < 600000)`);
    a.push(limit);
    for (const r of await all(`select p.*, us.prenom, us.pseudo from nous_deux.payment_transactions p join nous_deux.users us on us.id = p.user_id where ${w.join(' and ')} order by p.created_at desc limit $${a.length}`, a)) {
      out.push({ ...payView(r, true), kind: 'payment', type: 'deposit', typeLabel: TYPES.deposit, player: `${r.prenom} @${r.pseudo}`, source: r.gateway === 'dealpam' ? 'DealPAM' : 'MonCash' });
    }
  }
  if (want('withdrawal') && !['expired', 'duplicates'].includes(f.view) && (!f.method || f.method === 'moncash')) {
    const w = ['p.created_at >= $1', 'p.created_at < $2'], a = [from, to];
    const add = (sql, v) => { a.push(v); w.push(sql.replace('?', '$' + a.length)); };
    if (f.status) add('p.status = ?', f.status);
    if (min != null) add('p.amount >= ?', min);
    if (max != null) add('p.amount <= ?', max);
    if (qs) { if (users.length) add('p.user_id = any(?::text[])', users); else { a.push(qs); const k = '$' + a.length; w.push(`(p.id = ${k} or p.provider_txn = ${k})`); } }
    if (f.view === 'pending') w.push(`p.status in ('REQUESTED','UNDER_REVIEW','APPROVED','PROCESSING')`);
    if (f.view === 'intervention' || f.view === 'inconsistent') w.push(`p.status in ('UNDER_REVIEW','FAILED')`);
    a.push(limit);
    for (const r of await all(`select p.*, us.prenom, us.pseudo from nous_deux.payout_requests p join nous_deux.users us on us.id = p.user_id where ${w.join(' and ')} order by p.created_at desc limit $${a.length}`, a)) {
      out.push({ kind: 'payout', id: r.id, type: 'withdrawal', typeLabel: TYPES.withdrawal, method: 'MonCash', amount: htg(r.amount), currency: 'HTG', status: r.status, statusLabel: r.status, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), confirmedAt: r.status === 'PAID' ? Number(r.updated_at) : null, failReason: r.reason, moncashId: r.provider_txn, userId: r.user_id, player: `${r.prenom} @${r.pseudo}`, source: 'Nous Deux' });
    }
  }
  const ledgerKinds = Object.entries(LEDGER_TYPE).filter(([k, t]) => want(t) && !['withdrawal_hold', 'withdrawal'].includes(k)).map(([k]) => k);
  if (ledgerKinds.length && !f.status && !f.view && (!f.method || f.method === 'wallet')) {
    const w = ['t.created_at >= $1', 't.created_at < $2', 't.kind = any($3::text[])'], a = [from, to, ledgerKinds];
    const add = (sql, v) => { a.push(v); w.push(sql.replace('?', '$' + a.length)); };
    if (qs) { if (users.length) add('t.user_id = any(?::text[])', users); else { a.push(qs); const k = '$' + a.length; w.push(`(t.id = ${k} or t.ref = ${k})`); } }
    a.push(limit);
    const rows = await all(`select t.*, us.prenom, us.pseudo, (select coalesce(sum(abs(e.amount)), 0)::bigint from nous_deux.ledger_entries e where e.txn_id = t.id and e.currency = 'HTG') / 2 as volume
      from nous_deux.ledger_txns t left join nous_deux.users us on us.id = t.user_id where ${w.join(' and ')} order by t.created_at desc limit $${a.length}`, a);
    for (const r of rows) {
      const amount = htg(r.volume);
      if ((min != null && cents(amount) < min) || (max != null && cents(amount) > max)) continue;
      out.push({ kind: 'ledger', id: r.id, type: LEDGER_TYPE[r.kind], typeLabel: OP_LABEL[r.kind] || r.kind, method: 'Wallet', amount, currency: 'HTG', status: 'SUCCESS', statusLabel: 'Enregistré', createdAt: Number(r.created_at), confirmedAt: Number(r.created_at), userId: r.user_id, player: r.prenom ? `${r.prenom} @${r.pseudo}` : 'Plateforme', gameRef: r.ref, memo: r.memo, source: 'Nous Deux' });
    }
  }
  return out.sort((x, y) => y.createdAt - x.createdAt).slice(0, limit);
}
const filtersOf = url => Object.fromEntries(['q', 'status', 'type', 'method', 'min', 'max', 'view', 'period', 'from', 'to'].map(k => [k, url.searchParams.get(k) || '']));
function withPeriod(f) {
  if (!f.period || f.period === 'all') return { ...f, from: 0, to: now() + 1 };
  const p = period(f.period, f.from, f.to);
  return { ...f, from: p.from, to: p.to };
}
const csvCell = v => { const s = v == null ? '' : String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const iso = t => (t ? new Date(t).toISOString() : '');
const local = t => (t ? new Date(t).toLocaleString('fr-FR', { timeZone: TZ }) : '');

async function txDetail(id) {
  if (/^NDW-/.test(id)) {
    const p = await one('select p.*, us.prenom, us.pseudo from nous_deux.payment_transactions p join nous_deux.users us on us.id = p.user_id where p.id = $1', [id]);
    if (!p) throw E(404, 'Transaction introuvable.');
    const events = await all('select * from nous_deux.payment_events where payment_id = $1 order by id', [id]);
    const attempts = await all('select * from nous_deux.payment_attempts where payment_id = $1 order by id desc limit 100', [id]);
    const notes = await all('select id, signature_ok, result, received_at, processed_at, payload from nous_deux.payment_provider_events where payment_id = $1 order by received_at', [id]);
    const lines = p.ledger_txn ? await all('select account_id, amount, balance_after, created_at from nous_deux.ledger_entries where txn_id = $1', [p.ledger_txn]) : [];
    const dupes = await all(`select id, status, amount, created_at from nous_deux.payment_transactions where user_id = $1 and id <> $2 and amount = $3 and abs(created_at - $4) < 1800000 order by created_at`, [p.user_id, id, p.amount, p.created_at]);
    return {
      kind: 'payment', payment: { ...payView(p, true), player: `${p.prenom} @${p.pseudo}` },
      events: events.map(e => ({ id: e.event_id, from: e.from_status, to: e.to_status, source: e.source, reason: e.reason, actor: e.actor, at: Number(e.at) })),
      attempts: attempts.map(a => ({ source: a.source, provider: a.provider, outcome: a.outcome, detail: a.detail, at: Number(a.at) })),
      notifications: notes.map(n => ({ id: n.id, signatureOk: n.signature_ok, result: n.result, receivedAt: Number(n.received_at), processedAt: n.processed_at ? Number(n.processed_at) : null, status: n.payload?.payment?.status })),
      ledger: lines.map(l => ({ account: l.account_id, amount: htg(l.amount), balanceAfter: htg(l.balance_after) })), nearby: dupes.map(d => ({ id: d.id, status: d.status, amount: htg(d.amount), at: Number(d.created_at) })),
    };
  }
  if (/^wd_/.test(id)) {
    const p = await one('select p.*, us.prenom, us.pseudo from nous_deux.payout_requests p join nous_deux.users us on us.id = p.user_id where p.id = $1', [id]);
    if (!p) throw E(404, 'Transaction introuvable.');
    const txns = await all(`select t.id, t.kind, t.memo, t.created_at from nous_deux.ledger_txns t where t.ref = $1 order by t.created_at`, [id]);
    return { kind: 'payout', payout: { ...p, amount: htg(p.amount), created_at: Number(p.created_at), updated_at: Number(p.updated_at), player: `${p.prenom} @${p.pseudo}` }, ledger: txns.map(t => ({ ...t, label: OP_LABEL[t.kind], created_at: Number(t.created_at) })) };
  }
  const t = await one('select t.*, us.prenom, us.pseudo from nous_deux.ledger_txns t left join nous_deux.users us on us.id = t.user_id where t.id = $1', [id]);
  if (!t) throw E(404, 'Transaction introuvable.');
  const lines = await all('select account_id, amount, balance_after from nous_deux.ledger_entries where txn_id = $1', [id]);
  const settlement = t.ref ? await one('select * from nous_deux.game_settlements where game_id = $1', [t.ref]) : null;
  return { kind: 'ledger', txn: { id: t.id, kind: t.kind, label: OP_LABEL[t.kind] || t.kind, memo: t.memo, ref: t.ref, meta: t.meta, by: t.created_by, at: Number(t.created_at), player: t.prenom ? `${t.prenom} @${t.pseudo}` : null },
    ledger: lines.map(l => ({ account: l.account_id, amount: htg(l.amount), balanceAfter: htg(l.balance_after) })),
    settlement: settlement && { outcome: settlement.outcome, pot: htg(settlement.pot), commissionPct: settlement.commission_bp / 100, commission: htg(settlement.commission), winners: settlement.winners, reason: settlement.reason } };
}

/* ---------------- vue financière (période) ---------------- */
const sumQ = async (sql, a) => Number((await one(sql, a)).n || 0);
async function overview(from, to) {
  const S = await settings();
  const dep = await one(`select count(*) filter (where status = 'SUCCESS')::int as ok, count(*) filter (where status = 'FAILED')::int as failed, count(*) filter (where status = 'EXPIRED')::int as expired,
      count(*) filter (where status in ('CREATED','PENDING','PROCESSING'))::int as pending, count(*) filter (where status = 'UNDER_REVIEW')::int as review, count(*) filter (where status = 'CANCELLED')::int as cancelled,
      count(*)::int as all, coalesce(sum(paid_amount) filter (where status = 'SUCCESS'), 0)::bigint as total, coalesce(max(paid_amount) filter (where status = 'SUCCESS'), 0)::bigint as biggest,
      count(*) filter (where status = 'SUCCESS' and gateway = 'dealpam')::int as via_dealpam, count(*) filter (where status = 'SUCCESS' and coalesce(gateway, 'moncash') = 'moncash')::int as via_moncash
    from nous_deux.payment_transactions where type = 'deposit' and created_at >= $1 and created_at < $2`, [from, to]);
  const W = windows();
  const depWin = {};
  for (const [k, t0] of Object.entries(W)) depWin[k] = htg(await sumQ(`select coalesce(sum(paid_amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'SUCCESS' and confirmed_at >= $1`, [t0]));
  const wd = await one(`select count(*)::int as all, count(*) filter (where status in ('REQUESTED','UNDER_REVIEW'))::int as pending, count(*) filter (where status = 'REJECTED')::int as rejected,
      count(*) filter (where status = 'FAILED')::int as failed, count(*) filter (where status in ('APPROVED','PROCESSING'))::int as processing, count(*) filter (where status = 'PAID')::int as paid_n,
      coalesce(sum(amount), 0)::bigint as requested, coalesce(sum(amount) filter (where status in ('APPROVED','PROCESSING','PAID')), 0)::bigint as approved,
      coalesce(sum(amount) filter (where status = 'PAID'), 0)::bigint as paid, coalesce(max(amount), 0)::bigint as biggest,
      coalesce(avg(updated_at - created_at) filter (where status = 'PAID'), 0)::bigint as avg_ms
    from nous_deux.payout_requests where created_at >= $1 and created_at < $2`, [from, to]);
  const bet = await one(`select count(distinct s.game_id)::int as games, count(distinct s.user_id)::int as players, coalesce(sum(s.amount), 0)::bigint as stakes, coalesce(avg(s.amount), 0)::bigint as avg, coalesce(max(s.amount), 0)::bigint as biggest
    from nous_deux.game_stakes s where s.created_at >= $1 and s.created_at < $2`, [from, to]);
  const settle = await one(`select count(*) filter (where outcome = 'win')::int as won, count(*) filter (where outcome = 'cancelled')::int as cancelled, count(*) filter (where outcome = 'draw')::int as draws,
      coalesce(sum(pot) filter (where outcome = 'win'), 0)::bigint as pots, coalesce(sum(commission), 0)::bigint as commission,
      count(*) filter (where reason like 'annulée par l''administration%')::int as disputed
    from nous_deux.game_settlements where created_at >= $1 and created_at < $2`, [from, to]);
  const byGame = await all(`select g.mode, count(distinct st.game_id)::int as games, coalesce(sum(st.pot) filter (where st.outcome = 'win'), 0)::bigint as pots, coalesce(sum(st.commission), 0)::bigint as commission
    from nous_deux.game_settlements st join nous_deux.games g on g.id = st.game_id where st.created_at >= $1 and st.created_at < $2 group by g.mode order by commission desc`, [from, to]);
  // revenus : uniquement les commissions validées (écritures sur platform:revenue)
  const revenue = await sumQ(`select coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e where e.account_id = 'platform:revenue' and e.created_at >= $1 and e.created_at < $2`, [from, to]);
  const revByKind = await all(`select t.kind, coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id where e.account_id = 'platform:revenue' and e.created_at >= $1 and e.created_at < $2 group by t.kind`, [from, to]);
  const sponsorship = -(await sumQ(`select coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e where e.account_id = 'platform:sponsorship' and e.created_at >= $1 and e.created_at < $2`, [from, to]));
  const adjustments = -(await sumQ(`select coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e where e.account_id = 'platform:adjustments' and e.created_at >= $1 and e.created_at < $2`, [from, to]));
  const gainsNet = await sumQ(`select coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id join nous_deux.wallet_accounts a on a.id = e.account_id
    where t.kind in ('stake_settle', 'prize') and a.owner is not null and a.kind in ('cash', 'cash_won') and e.amount > 0 and e.created_at >= $1 and e.created_at < $2`, [from, to]);
  const refunds = await one(`select count(*)::int as n, coalesce(sum(volume), 0)::bigint as total from (select t.id, (select coalesce(sum(e.amount), 0) from nous_deux.ledger_entries e join nous_deux.wallet_accounts a on a.id = e.account_id where e.txn_id = t.id and a.kind = 'cash' and e.amount > 0) as volume
    from nous_deux.ledger_txns t where t.kind in ('stake_refund', 'entry_refund', 'withdrawal_release') and t.created_at >= $1 and t.created_at < $2) x`, [from, to]);
  const txCount = await sumQ(`select (select count(*) from nous_deux.payment_transactions where created_at >= $1 and created_at < $2) + (select count(*) from nous_deux.ledger_txns where created_at >= $1 and created_at < $2) + (select count(*) from nous_deux.payout_requests where created_at >= $1 and created_at < $2) as n`, [from, to]);
  const paidTournaments = await sumQ(`select count(*)::int as n from nous_deux.tournaments where (entry_fee > 0 or prize_mode = 'cash') and created_at >= $1 and created_at < $2`, [from, to]);
  const reservedNow = await sumQ(`select coalesce(sum(balance), 0)::bigint as n from nous_deux.wallet_accounts where kind = 'cash_reserved'`);
  // séries quotidiennes (fuseau de la plateforme)
  const days = `to_char(to_timestamp(x / 1000.0) at time zone '${TZ}', 'YYYY-MM-DD')`;
  const series = async (sql, a) => Object.fromEntries((await all(sql, a)).map(r => [r.d, htg(r.n)]));
  const sDep = await series(`select ${days.replace(/x/g, 'confirmed_at')} as d, sum(paid_amount)::bigint as n from nous_deux.payment_transactions where status = 'SUCCESS' and confirmed_at >= $1 and confirmed_at < $2 group by 1`, [from, to]);
  const sWd = await series(`select ${days.replace(/x/g, 'updated_at')} as d, sum(amount)::bigint as n from nous_deux.payout_requests where status = 'PAID' and updated_at >= $1 and updated_at < $2 group by 1`, [from, to]);
  const sStake = await series(`select ${days.replace(/x/g, 'created_at')} as d, sum(amount)::bigint as n from nous_deux.game_stakes where created_at >= $1 and created_at < $2 group by 1`, [from, to]);
  const sRev = await series(`select ${days.replace(/x/g, 'created_at')} as d, sum(amount)::bigint as n from nous_deux.ledger_entries where account_id = 'platform:revenue' and created_at >= $1 and created_at < $2 group by 1`, [from, to]);
  const sGain = await series(`select ${days.replace(/x/g, 'e.created_at')} as d, sum(e.amount)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id join nous_deux.wallet_accounts a on a.id = e.account_id where t.kind in ('stake_settle', 'prize') and a.owner is not null and e.amount > 0 and a.kind in ('cash', 'cash_won') and e.created_at >= $1 and e.created_at < $2 group by 1`, [from, to]);
  const keys = [...new Set([...Object.keys(sDep), ...Object.keys(sWd), ...Object.keys(sStake), ...Object.keys(sRev), ...Object.keys(sGain)])].sort();
  const monthly = (await all(`select to_char(to_timestamp(created_at / 1000.0) at time zone '${TZ}', 'YYYY-MM') as m, sum(amount)::bigint as n from nous_deux.ledger_entries where account_id = 'platform:revenue' group by 1 order by 1 desc limit 24`)).map(r => ({ month: r.m, revenue: htg(r.n) })).reverse();
  // risques : gros montants et activité inhabituelle (seuils réglables)
  const big = cents(S['risk.depositAlert']), bigW = cents(S['risk.withdrawalAlert']), bigS = cents(S['risk.stakeAlert']);
  const topDeposits = await all(`select p.id, p.paid_amount as amount, p.confirmed_at as at, us.prenom, us.pseudo, p.user_id from nous_deux.payment_transactions p join nous_deux.users us on us.id = p.user_id where p.status = 'SUCCESS' and p.confirmed_at >= $1 and p.confirmed_at < $2 order by p.paid_amount desc limit 10`, [from, to]);
  const topWd = await all(`select p.id, p.amount, p.created_at as at, p.status, us.prenom, us.pseudo, p.user_id from nous_deux.payout_requests p join nous_deux.users us on us.id = p.user_id where p.created_at >= $1 and p.created_at < $2 order by p.amount desc limit 10`, [from, to]);
  const topStakes = await all(`select s.game_id as id, s.amount, s.created_at as at, us.prenom, us.pseudo, s.user_id from nous_deux.game_stakes s join nous_deux.users us on us.id = s.user_id where s.created_at >= $1 and s.created_at < $2 order by s.amount desc limit 10`, [from, to]);
  const topGains = await all(`select t.id, e.amount, e.created_at as at, us.prenom, us.pseudo, a.owner as user_id, t.ref from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id join nous_deux.wallet_accounts a on a.id = e.account_id join nous_deux.users us on us.id = a.owner
    where t.kind in ('stake_settle', 'prize') and a.kind in ('cash', 'cash_won') and e.amount > 0 and e.created_at >= $1 and e.created_at < $2 order by e.amount desc limit 10`, [from, to]);
  const volume = await all(`select x.user_id, us.prenom, us.pseudo, sum(x.n)::bigint as total from (
      select user_id, paid_amount as n from nous_deux.payment_transactions where status = 'SUCCESS' and confirmed_at >= $1 and confirmed_at < $2
      union all select user_id, amount from nous_deux.game_stakes where created_at >= $1 and created_at < $2
      union all select user_id, amount from nous_deux.payout_requests where created_at >= $1 and created_at < $2) x join nous_deux.users us on us.id = x.user_id
    group by x.user_id, us.prenom, us.pseudo having sum(x.n) >= $3 order by total desc limit 20`, [from, to, cents(S['risk.highVolumeDaily']) * Math.max(1, Math.round((to - from) / DAY))]);
  const rapid = await all(`select p.user_id, us.prenom, us.pseudo, count(*)::int as n, min(p.created_at) as first from nous_deux.payment_transactions p join nous_deux.users us on us.id = p.user_id
    where p.created_at >= $1 and p.created_at < $2 and exists (select 1 from nous_deux.payment_transactions y where y.user_id = p.user_id and y.id <> p.id and abs(y.created_at - p.created_at) < $3)
    group by p.user_id, us.prenom, us.pseudo having count(*) >= $4 order by n desc limit 20`, [from, to, S['risk.rapidWindowMinutes'] * 60000, S['risk.rapidDeposits']]);
  const fmt = r => ({ id: r.id, amount: htg(r.amount), at: Number(r.at), player: `${r.prenom} @${r.pseudo}`, userId: r.user_id, status: r.status, ref: r.ref, flagged: false });
  // comparaison avec la période précédente de même durée
  const len = to - from, pf = from - len;
  const prev = {
    deposits: htg(await sumQ(`select coalesce(sum(paid_amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'SUCCESS' and confirmed_at >= $1 and confirmed_at < $2`, [pf, from])),
    stakes: htg(await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.game_stakes where created_at >= $1 and created_at < $2`, [pf, from])),
    revenue: htg(await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.ledger_entries where account_id = 'platform:revenue' and created_at >= $1 and created_at < $2`, [pf, from])),
  };
  return {
    kpis: {
      deposits: htg(dep.total), withdrawals: htg(wd.paid), stakes: htg(bet.stakes), gainsPaid: htg(gainsNet), commissions: htg(revenue),
      netRevenue: htg(revenue - sponsorship - adjustments), transactions: txCount, paymentsOk: dep.ok, paymentsFailed: dep.failed + dep.expired, paymentsPending: dep.pending + dep.review,
      refunds: refunds.n, refundsAmount: htg(refunds.total), paidGames: settle.won + settle.draws + settle.cancelled, paidTournaments, reservedNow: htg(reservedNow),
    },
    deposits: { total: htg(dep.total), count: dep.ok, attempts: dep.all, average: dep.ok ? htg(Math.round(Number(dep.total) / dep.ok)) : 0, biggest: htg(dep.biggest), ...depWin, ok: dep.ok, failed: dep.failed, expired: dep.expired, pending: dep.pending, review: dep.review, cancelled: dep.cancelled, methods: [{ method: 'MonCash via DealPAM', count: dep.via_dealpam }, { method: 'MonCash direct', count: dep.via_moncash }] },
    withdrawals: { requested: htg(wd.requested), approved: htg(wd.approved), paid: htg(wd.paid), count: wd.all, pending: wd.pending, rejected: wd.rejected, failed: wd.failed, processing: wd.processing, paidCount: wd.paid_n, average: wd.paid_n ? htg(Math.round(Number(wd.paid) / wd.paid_n)) : 0, biggest: htg(wd.biggest), avgHours: Math.round(Number(wd.avg_ms) / 360000) / 10 },
    betting: { games: bet.games, players: bet.players, stakes: htg(bet.stakes), average: htg(bet.avg), biggest: htg(bet.biggest), pots: htg(settle.pots), grossGains: htg(Number(settle.pots)), netPaid: htg(Number(settle.pots) - Number(settle.commission)), commissions: htg(settle.commission), won: settle.won, cancelled: settle.cancelled, draws: settle.draws, disputed: settle.disputed,
      byGame: byGame.map(r => ({ mode: r.mode, game: MODE[r.mode]?.t || r.mode, games: r.games, pots: htg(r.pots), commission: htg(r.commission) })) },
    revenue: { total: htg(revenue), byKind: revByKind.map(r => ({ kind: r.kind, label: r.kind === 'stake_settle' ? 'Parties avec mise' : r.kind === 'prize' ? 'Tournois' : OP_LABEL[r.kind] || r.kind, amount: htg(r.n) })), sponsorship: htg(sponsorship), adjustments: htg(adjustments), monthly },
    risk: {
      thresholds: { deposit: S['risk.depositAlert'], withdrawal: S['risk.withdrawalAlert'], stake: S['risk.stakeAlert'], rapid: S['risk.rapidDeposits'], rapidMinutes: S['risk.rapidWindowMinutes'], highVolumeDaily: S['risk.highVolumeDaily'] },
      topDeposits: topDeposits.map(r => ({ ...fmt(r), flagged: Number(r.amount) >= big })), topWithdrawals: topWd.map(r => ({ ...fmt(r), flagged: Number(r.amount) >= bigW })),
      topStakes: topStakes.map(r => ({ ...fmt(r), flagged: Number(r.amount) >= bigS })), topGains: topGains.map(fmt),
      highVolume: volume.map(r => ({ userId: r.user_id, player: `${r.prenom} @${r.pseudo}`, total: htg(r.total) })), rapid: rapid.map(r => ({ userId: r.user_id, player: `${r.prenom} @${r.pseudo}`, count: r.n, first: Number(r.first) })),
      openAlerts: Number((await one(`select count(*)::int as n from nous_deux.fraud_alerts where status = 'open'`)).n),
    },
    series: keys.map(d => ({ day: d, deposits: sDep[d] || 0, withdrawals: sWd[d] || 0, stakes: sStake[d] || 0, gains: sGain[d] || 0, revenue: sRev[d] || 0 })),
    previous: prev,
  };
}

/* ---------------- trésorerie de la plateforme ---------------- */
async function treasury() {
  const W = windows();
  const rev = async t0 => htg(await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.ledger_entries where account_id = 'platform:revenue' and created_at >= $1`, [t0]));
  const bal = async id => Number((await one(`select coalesce(balance, 0)::bigint as n from nous_deux.wallet_accounts where id = $1`, [id]))?.n || 0);
  const players = await one(`select coalesce(sum(balance) filter (where kind in ('cash', 'cash_won')), 0)::bigint as available, coalesce(sum(balance) filter (where kind = 'cash_reserved'), 0)::bigint as reserved from nous_deux.wallet_accounts where owner is not null`);
  const pools = await sumQ(`select coalesce(sum(balance), 0)::bigint as n from nous_deux.wallet_accounts where kind = 'tournament_pool'`);
  const pending = await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payment_transactions where status in ('CREATED','PENDING','PROCESSING','UNDER_REVIEW')`);
  const refundPending = await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'REFUND_PENDING'`);
  const stakeReserved = await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.game_stakes where status = 'RESERVED'`);
  const moncash = -(await bal('platform:moncash'));
  const revenue = await bal('platform:revenue'), sponsorship = -(await bal('platform:sponsorship')), adjustments = -(await bal('platform:adjustments'));
  const refunds = await sumQ(`select coalesce(sum(e.amount), 0)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id where t.kind in ('stake_refund', 'entry_refund') and e.amount > 0 and e.account_id like 'u:%'`);
  const movements = await all(`select e.txn_id, e.amount, e.balance_after, e.created_at, t.kind, t.ref, t.memo from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id where e.account_id = 'platform:revenue' order by e.id desc limit 100`);
  const confirmed = await sumQ(`select coalesce(sum(paid_amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'SUCCESS'`);
  const paidOut = await sumQ(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payout_requests where status = 'PAID'`);
  return {
    name: 'NOUS DEUX PLATFORM TREASURY',
    revenue: { total: htg(revenue), today: await rev(W.today), week: await rev(W.week), month: await rev(W.month), year: await rev(W.year) },
    accountingBalance: htg(revenue - sponsorship - adjustments), sponsorship: htg(sponsorship), corrections: htg(adjustments), refunds: htg(refunds),
    pendingRevenue: 0, pendingNote: 'Une commission n\'est enregistrée qu\'au règlement validé d\'une partie ou à l\'attribution d\'un prix : il n\'existe donc pas de revenu en attente.',
    separation: [
      { k: 'players', label: 'Argent appartenant aux joueurs (disponible)', amount: htg(players.available) },
      { k: 'reserved', label: 'Argent réservé pour des mises ou retraits', amount: htg(players.reserved), detail: `dont mises en cours : ${htg(stakeReserved)} HTG` },
      { k: 'pending', label: 'Argent en attente de confirmation (dépôts)', amount: htg(pending) },
      { k: 'owed', label: 'Argent dû aux gagnants (cagnottes de tournois en cours)', amount: htg(pools) },
      { k: 'revenue', label: 'Revenus de commissions de la plateforme', amount: htg(revenue) },
      { k: 'refund', label: 'Fonds en cours de remboursement', amount: htg(refundPending) },
    ],
    // rapprochement : l'argent réellement reçu sur MonCash doit couvrir les fonds des joueurs + les revenus
    merchant: { receivedConfirmed: htg(confirmed), paidOut: htg(paidOut), ledgerMoncash: htg(moncash), expectedHeld: htg(confirmed - paidOut), coverage: htg(Number(players.available) + Number(players.reserved) + pools + revenue - sponsorship - adjustments) },
    availableRule: 'Disponible pour la plateforme = commissions encaissées − frais de prix offerts − corrections. L\'argent des joueurs, les mises réservées et les dépôts en attente ne sont jamais des revenus.',
    movements: movements.map(m => ({ txn: m.txn_id, amount: htg(m.amount), balanceAfter: htg(m.balance_after), at: Number(m.created_at), kind: m.kind, label: m.kind === 'stake_settle' ? 'Commission · partie avec mise' : m.kind === 'prize' ? 'Commission · tournoi' : OP_LABEL[m.kind] || m.kind, ref: m.ref, memo: m.memo })),
  };
}

export async function financeAdminRoutes({ method, path, b, u, res, json, url }) {
  let m;
  if (method === 'GET' && path === '/admin/me') return json(res, 200, { role: roleOfAdmin(u), roleTitle: ROLES[roleOfAdmin(u)]?.t, perms: permsOf(u) });

  // ---- réglages (jeux, limites, drapeaux financiers, seuils d'alerte) ----
  if (path === '/admin/settings') {
    if (method === 'GET') { need(u, 'overview.view'); return json(res, 200, { settings: await settings(), defaults: DEFAULTS, gateway: { mode: gw.gatewayMode(), ready: gw.gatewayReady() } }); }
    if (method === 'POST') {
      const fin = Object.keys(b || {}).some(k => /^(finance|stakes|risk)\./.test(k));
      need(u, fin ? 'finance.configure' : 'games.manage');
      const done = await setSettings(b, u.id);
      for (const [k, v] of Object.entries(done)) await audit(u.id, 'settings.update', k, v);
      return json(res, 200, { settings: await settings(), changed: Object.keys(done) });
    }
  }
  // ---- rôles ----
  if (method === 'GET' && path === '/admin/roles') {
    need(u, 'roles.manage');
    const staff = await all(`select id, prenom, pseudo, email, admin_role from nous_deux.users where admin_role is not null order by prenom`);
    return json(res, 200, { roles: ROLES, staff: staff.map(s => ({ ...s, admin_role: roleOfAdmin({ adminRole: s.admin_role }) })) });
  }
  if (method === 'POST' && path === '/admin/roles') {
    need(u, 'roles.manage');
    const role = b.role == null ? null : String(b.role);
    if (role && (!ROLES[role] || role === 'owner')) throw E(400, 'Rôle invalide.');
    const t = await one('select id, role from nous_deux.users where lower(pseudo) = lower($1) or id = $1', [String(b.user || '').replace(/^@/, '')]);
    if (!t || t.role === 'admin') throw E(404, 'Joueur introuvable.');
    await q('update nous_deux.users set admin_role = $2 where id = $1', [t.id, role]);
    await audit(u.id, 'roles.set', t.id, { role });
    return json(res, 200, { ok: true });
  }

  // ---- transactions ----
  if (method === 'GET' && path === '/admin/transactions') {
    need(u, 'transactions.view');
    await Promise.race([maybeSweep().catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
    const f = withPeriod(filtersOf(url));
    const rows = await txList(f, 300);
    const counts = await all(`select status, count(*)::int as n from nous_deux.payment_transactions group by status`);
    const flags = await one(`select count(*) filter (where status in ('CREATED','PENDING','PROCESSING'))::int as pending, count(*) filter (where status = 'EXPIRED')::int as expired,
      count(*) filter (where status = 'UNDER_REVIEW' or (status in ('CREATED','PENDING','PROCESSING') and expires_at < $1))::int as intervention,
      count(*) filter (where status = 'SUCCESS' and ledger_txn is null)::int as inconsistent from nous_deux.payment_transactions`, [now() - 30 * 60000]);
    return json(res, 200, { rows, counts, flags, types: TYPES, statuses: PAY_STATUS, from: f.from, to: f.to, canExport: can(u, 'finance.export'), canVerify: can(u, 'finance.manage') });
  }
  if (method === 'GET' && path === '/admin/transactions/export.csv') {
    need(u, 'finance.export');
    const f = withPeriod(filtersOf(url));
    const rows = await txList(f, 5000);
    const head = ['Transaction ID', 'DealPAM ID', 'MonCash ID', 'User ID', 'Joueur', 'Montant', 'Devise', 'Méthode', 'Type', 'Statut', 'Création (UTC)', 'Création (Haïti)', 'Initialisation', 'Confirmation', 'Expiration', 'Dernière vérification', 'Motif d\'échec', 'Source', 'Référence jeu'];
    const lines = [head, ...rows.map(r => [r.id, r.dealpamId, r.moncashId, r.userId, r.player, r.amount.toFixed(2), r.currency, r.method, r.typeLabel, r.status, iso(r.createdAt), local(r.createdAt), iso(r.initiatedAt), iso(r.confirmedAt), iso(r.expiresAt), iso(r.checkedAt), r.failReason, r.source, r.gameRef])];
    await audit(u.id, 'transactions.export', null, { rows: rows.length, filters: f });
    res.statusCode = 200; res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="nous-deux-transactions-${new Date().toISOString().slice(0, 10)}.csv"`); res.setHeader('Cache-Control', 'no-store');
    return res.end('﻿' + lines.map(l => l.map(csvCell).join(';')).join('\r\n'));
  }
  if (method === 'GET' && (m = path.match(/^\/admin\/transactions\/((?:NDW-[0-9a-f-]{36})|(?:wd_[A-Za-z0-9_-]+)|(?:tx_[A-Za-z0-9_-]+))$/))) { need(u, 'transactions.view'); return json(res, 200, await txDetail(m[1])); }
  if (method === 'POST' && (m = path.match(/^\/admin\/transactions\/(NDW-[0-9a-f-]{36})\/verify$/))) {
    need(u, 'finance.manage');
    const before = await one('select status from nous_deux.payment_transactions where id = $1', [m[1]]);
    const r = await verifyPayment(m[1], 'admin', u.id);
    await audit(u.id, 'payment.verify', m[1], { before: before?.status, after: r.status });
    return json(res, 200, { payment: payView(r, true) });
  }
  if (method === 'POST' && path === '/admin/reconcile') { need(u, 'finance.manage'); return json(res, 200, await reconcile(u.id, Math.min(90, Number(b.days) || 7))); }
  if (method === 'GET' && path === '/admin/reconciliations') {
    need(u, 'finance.view');
    return json(res, 200, { logs: (await all(`select r.*, us.prenom from nous_deux.payment_reconciliation_logs r left join nous_deux.users us on us.id = r.by_user order by r.id desc limit 50`)).map(r => ({ ...r, id: Number(r.id), at: Number(r.at) })) });
  }
  if (method === 'GET' && path === '/admin/gateway') {
    need(u, 'finance.view');
    const S = await settings();
    return json(res, 200, { status: await gw.status(), mode: gw.gatewayMode(), independent: gw.independentCheck(), moncash: { configured: mc.moncashReady(), mode: mc.moncashMode(), payout: mc.payoutEnabled() },
      webhookUrl: `${process.env.APP_URL || ''}/api/pay/webhook`, returnUrl: `${process.env.APP_URL || ''}/wallet`, expiryMinutes: S['finance.paymentExpiryMinutes'],
      notifications: (await all(`select id, signature_ok, result, received_at, payment_id from nous_deux.payment_provider_events order by received_at desc limit 30`)).map(r => ({ ...r, received_at: Number(r.received_at) })) });
  }

  // ---- vue financière, commissions, trésorerie ----
  if (method === 'GET' && path === '/admin/finance/overview') {
    need(u, 'finance.view');
    const p = period(url.searchParams.get('period') || '30d', url.searchParams.get('from'), url.searchParams.get('to'));
    return json(res, 200, { period: p, timezone: TZ, ...(await overview(p.from, p.to)) });
  }
  if (method === 'GET' && path === '/admin/finance/report.csv') {
    need(u, 'finance.export');
    const p = period(url.searchParams.get('period') || '30d', url.searchParams.get('from'), url.searchParams.get('to'));
    const o = await overview(p.from, p.to), kind = url.searchParams.get('kind') || 'summary';
    let lines;
    if (kind === 'daily') lines = [['Jour', 'Dépôts', 'Retraits', 'Mises', 'Gains versés', 'Commissions'], ...o.series.map(s => [s.day, s.deposits, s.withdrawals, s.stakes, s.gains, s.revenue])];
    else if (kind === 'commissions') lines = [['Source', 'Montant HTG'], ...o.revenue.byKind.map(r => [r.label, r.amount]), ['Total', o.revenue.total], [], ['Jeu', 'Parties', 'Pots', 'Commission'], ...o.betting.byGame.map(r => [r.game, r.games, r.pots, r.commission])];
    else lines = [['Indicateur', 'Valeur'], ['Période', `${local(p.from)} → ${local(p.to)}`], ...Object.entries(o.kpis).map(([k, v]) => [k, v]), [], ['Dépôts', ''], ...Object.entries(o.deposits).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, v]), [], ['Retraits', ''], ...Object.entries(o.withdrawals).map(([k, v]) => [k, v]), [], ['Mises', ''], ...Object.entries(o.betting).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, v])];
    await audit(u.id, 'finance.report', kind, { period: p });
    res.statusCode = 200; res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="nous-deux-rapport-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.end('﻿' + lines.map(l => l.map(csvCell).join(';')).join('\r\n'));
  }
  if (method === 'GET' && path === '/admin/commission') {
    need(u, 'finance.view');
    const p = period(url.searchParams.get('period') || 'month', url.searchParams.get('from'), url.searchParams.get('to'));
    const games = [...new Set([...(await settings())['stakes.games'], ...Object.keys(MODE).filter(k => MODE[k].k === 'arena')])];
    const current = { default: (await commissionBp({})) / 100, competitions: {}, games: {} };
    for (const c of Object.keys(COMPETITIONS)) current.competitions[c] = (await commissionBp({ competition: c })) / 100;
    for (const g of games) current.games[g] = { game: MODE[g]?.t || g, stake: (await commissionBp({ mode: g, competition: 'stake' })) / 100, tournament: (await commissionBp({ mode: g, competition: 'tournament' })) / 100 };
    const report = await all(`select g.mode, st.commission_bp, count(*)::int as n, sum(st.commission)::bigint as total from nous_deux.game_settlements st join nous_deux.games g on g.id = st.game_id where st.outcome = 'win' and st.created_at >= $1 and st.created_at < $2 group by g.mode, st.commission_bp order by total desc`, [p.from, p.to]);
    const tour = await all(`select t.name, t.commission_pct, sum(e.amount)::bigint as total from nous_deux.ledger_entries e join nous_deux.ledger_txns x on x.id = e.txn_id join nous_deux.tournaments t on t.id = x.ref where e.account_id = 'platform:revenue' and x.kind = 'prize' and e.created_at >= $1 and e.created_at < $2 group by t.name, t.commission_pct`, [p.from, p.to]);
    return json(res, 200, { current, history: await rateHistory(), competitions: COMPETITIONS, canEdit: can(u, 'commission.manage'), period: p,
      report: report.map(r => ({ game: MODE[r.mode]?.t || r.mode, ratePct: r.commission_bp / 100, settlements: r.n, total: htg(r.total) })), tournaments: tour.map(r => ({ name: r.name, ratePct: Number(r.commission_pct), total: htg(r.total) })) });
  }
  if (method === 'POST' && path === '/admin/commission') {
    need(u, 'commission.manage');
    const r = await setRate({ scope: b.scope, ratePct: b.ratePct, effectiveAt: b.effectiveAt, note: b.note }, u.id);
    await audit(u.id, 'commission.set', r.scope, { ratePct: r.rateBp / 100, effectiveAt: r.effectiveAt, note: b.note || null });
    return json(res, 200, r);
  }
  if (method === 'GET' && path === '/admin/treasury') { need(u, 'finance.view'); return json(res, 200, await treasury()); }

  // ---- wallets et registre ----
  if (method === 'GET' && path === '/admin/wallets') {
    need(u, 'finance.view');
    const totals = await all(`select kind, count(*)::int as n, coalesce(sum(balance), 0)::bigint as total from nous_deux.wallet_accounts where currency = 'HTG' and owner is not null group by kind order by kind`);
    const top = await all(`select a.owner, us.prenom, us.pseudo, coalesce(sum(a.balance) filter (where a.kind in ('cash', 'cash_won')), 0)::bigint as available, coalesce(sum(a.balance) filter (where a.kind = 'cash_reserved'), 0)::bigint as reserved
      from nous_deux.wallet_accounts a join nous_deux.users us on us.id = a.owner where a.currency = 'HTG' group by a.owner, us.prenom, us.pseudo order by available desc limit 100`);
    return json(res, 200, { labels: ACC, totals: totals.map(t => ({ ...t, total: htg(t.total) })), top: top.map(t => ({ ...t, available: htg(t.available), reserved: htg(t.reserved) })), canAdjust: can(u, 'finance.configure') });
  }
  if (method === 'GET' && path === '/admin/ledger') {
    need(u, 'finance.view');
    const kind = url.searchParams.get('kind');
    const rows = await all(`select t.*, us.prenom, us.pseudo, (select json_agg(json_build_object('acc', e.account_id, 'amount', e.amount, 'cur', e.currency, 'after', e.balance_after)) from nous_deux.ledger_entries e where e.txn_id = t.id) as lines
      from nous_deux.ledger_txns t left join nous_deux.users us on us.id = t.user_id ${kind ? 'where t.kind = $1' : ''} order by t.created_at desc limit 200`, kind ? [kind] : []);
    return json(res, 200, { txns: rows.map(r => ({ id: r.id, kind: r.kind, label: OP_LABEL[r.kind] || r.kind, memo: r.memo, ref: r.ref, by: r.created_by, user: r.user_id ? { id: r.user_id, prenom: r.prenom, pseudo: r.pseudo } : null, at: Number(r.created_at), lines: r.lines })), kinds: OP_LABEL });
  }
  if (method === 'GET' && (m = path.match(/^\/admin\/wallets\/(u_[A-Za-z0-9_-]+)$/))) {
    need(u, 'transactions.view');
    const rows = await all(`select t.id, t.kind, t.memo, t.created_at, e.account_id, e.amount, e.balance_after from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id join nous_deux.wallet_accounts a on a.id = e.account_id where a.owner = $1 order by e.id desc limit 200`, [m[1]]);
    const pays = await all('select * from nous_deux.payment_transactions where user_id = $1 order by created_at desc limit 50', [m[1]]);
    return json(res, 200, { balances: await balancesHtg(m[1]), entries: rows.map(r => ({ ...r, label: OP_LABEL[r.kind] || r.kind, amount: htg(r.amount), balance_after: htg(r.balance_after), created_at: Number(r.created_at) })), payments: pays.map(p => payView(p, true)) });
  }
  // correction exceptionnelle : écriture compensatoire justifiée (jamais une modification de solde, jamais un effacement)
  if (method === 'POST' && path === '/admin/wallets/adjust') {
    need(u, 'finance.configure');
    const target = String(b.user || ''), amount = cents(b.amount), reason = String(b.reason || '').trim(), ref = String(b.ref || '').trim().slice(0, 80) || null;
    if (!Number.isInteger(amount) || !amount) throw E(400, 'Montant invalide.');
    if (reason.length < 15) throw E(400, 'Justification obligatoire (15 caractères minimum).');
    if (!(await one('select 1 from nous_deux.users where id = $1', [target]))) throw E(404, 'Joueur introuvable.');
    const t = await post({ kind: 'adjustment', user: target, ref, memo: 'Correction : ' + reason, idem: 'adj:' + crypto.randomUUID(), by: u.id, meta: { reason, ref },
      legs: [{ acc: `u:${target}:cash`, owner: target, kind: 'cash', cur: 'HTG', amt: amount }, { acc: 'platform:adjustments', owner: '', kind: 'adjustments', cur: 'HTG', neg: true, amt: -amount }] });
    await audit(u.id, 'wallet.adjust', target, { amount: htg(amount), reason, ref, txn: t });
    return json(res, 200, { txn: t });
  }

  // ---- retraits ----
  if (method === 'GET' && path === '/admin/payouts') {
    need(u, 'finance.view');
    const S = await settings();
    const rows = await all(`select p.*, us.prenom, us.pseudo, rv.prenom as reviewer from nous_deux.payout_requests p join nous_deux.users us on us.id = p.user_id left join nous_deux.users rv on rv.id = p.reviewed_by order by (p.status in ('REQUESTED','UNDER_REVIEW','APPROVED')) desc, p.created_at desc limit 200`);
    const out = [];
    for (const r of rows) out.push({ ...r, amount: htg(r.amount), created_at: Number(r.created_at), updated_at: Number(r.updated_at), wager: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status) ? await wagerStatus(r.user_id, S) : null });
    return json(res, 200, { enabled: withdrawalsOpen(S), manual: !!S['finance.manualPayout'], payoutConfigured: mc.payoutEnabled(), requests: out });
  }
  /* Cycle d'un retrait : demandé → approuvé → payé (l'admin envoie l'argent depuis MonCash et saisit l'ID de transaction)
     ou refusé (montant rendu au joueur). Le montant est réservé dès la demande : il ne peut pas être joué ni retiré deux fois. */
  if (method === 'POST' && (m = path.match(/^\/admin\/payouts\/(wd_[A-Za-z0-9_-]+)\/(review|approve|reject|pay)$/))) {
    const p = await one('select * from nous_deux.payout_requests where id = $1', [m[1]]);
    if (!p) throw E(404, 'Demande introuvable.');
    const S = await settings();
    const step = m[2], reason = String(b.reason || '').trim().slice(0, 300);
    const move = async (from, to) => { const r = await one(`update nous_deux.payout_requests set status = $3, reviewed_by = $4, reason = coalesce($5, reason), updated_at = $6 where id = $1 and status = any($2::text[]) returning id`, [p.id, [].concat(from), to, u.id, reason || null, now()]); if (!r) throw E(409, `Action impossible : statut actuel ${p.status}.`); };
    if (step === 'review') { need(u, 'finance.manage'); await move('REQUESTED', 'UNDER_REVIEW'); }
    else if (step === 'reject') {
      need(u, 'finance.manage'); if (!['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(p.status)) throw E(409, 'Trop tard pour refuser.');
      if (reason.length < 3) throw E(400, 'Indique le motif du refus (il est montré au joueur).');
      await move(['REQUESTED', 'UNDER_REVIEW', 'APPROVED'], 'REJECTED');
      await post({ kind: 'withdrawal_release', user: p.user_id, ref: p.id, memo: 'Retrait refusé : montant rendu', idem: 'wdrel:' + p.id, by: u.id, legs: [{ acc: `u:${p.user_id}:cash_reserved`, owner: p.user_id, kind: 'cash_reserved', cur: 'HTG', amt: -p.amount }, ...(Number(p.referral_amount || 0) ? [{ acc: `u:${p.user_id}:referral_cash`, owner: p.user_id, kind: 'referral_cash', cur: 'HTG', amt: Number(p.referral_amount) }] : []), ...(Number(p.amount) > Number(p.referral_amount || 0) ? [{ acc: `u:${p.user_id}:cash`, owner: p.user_id, kind: 'cash', cur: 'HTG', amt: Number(p.amount) - Number(p.referral_amount || 0) }] : [])] });
      await notifyUser(p.user_id, `Retrait de ${htg(p.amount)} HTG refusé : ${reason}. Le montant est revenu sur ton solde.`);
    } else if (step === 'approve') { need(u, 'payouts.approve'); await move(['REQUESTED', 'UNDER_REVIEW'], 'APPROVED'); }
    else if (step === 'pay') {
      need(u, 'payouts.approve');
      if (S['finance.manualPayout']) {
        // paiement manuel : l'admin a envoyé l'argent depuis MonCash ; il saisit l'ID de transaction MonCash (preuve)
        const txn = String(b.moncashTxn || '').trim();
        if (!/^[A-Za-z0-9-]{4,40}$/.test(txn)) throw E(400, 'Saisis l\'ID de la transaction MonCash (chiffres et lettres).');
        if (await one(`select id from nous_deux.payout_requests where provider_txn = $1 and id <> $2`, [txn, p.id])) throw E(409, 'Cet ID MonCash est déjà utilisé pour un autre retrait.');
        if (await one(`select id from nous_deux.payment_transactions where provider_txn = $1`, [txn]).catch(() => null)) throw E(409, 'Cet ID MonCash correspond à un dépôt, pas à un envoi.');
        await move('APPROVED', 'PAID');
        await q(`update nous_deux.payout_requests set provider_txn = $2 where id = $1`, [p.id, txn]);
        await post({ kind: 'withdrawal', user: p.user_id, ref: p.id, memo: `Retrait MonCash · ID ${txn}`, idem: 'wdpay:' + p.id, by: u.id, legs: [{ acc: `u:${p.user_id}:cash_reserved`, owner: p.user_id, kind: 'cash_reserved', cur: 'HTG', amt: -p.amount }, { acc: 'platform:moncash', owner: '', kind: 'moncash', cur: 'HTG', neg: true, amt: p.amount }] });
        await notifyUser(p.user_id, `Retrait de ${htg(p.amount)} HTG envoyé sur ton MonCash. ID de transaction MonCash : ${txn}.`);
      } else {
        if (!mc.payoutEnabled()) throw E(503, 'Payout MonCash non activé : aucun retrait ne peut être simulé.');
        await move('APPROVED', 'PROCESSING');
        try {
          const t = await mc.payout(p.phone, p.amount / 100, 'Nous Deux', p.id);
          await q(`update nous_deux.payout_requests set status = 'PAID', provider_txn = $2, updated_at = $3 where id = $1`, [p.id, String(t.transaction_id || ''), now()]);
          await post({ kind: 'withdrawal', user: p.user_id, ref: p.id, memo: 'Retrait MonCash', idem: 'wdpay:' + p.id, by: u.id, legs: [{ acc: `u:${p.user_id}:cash_reserved`, owner: p.user_id, kind: 'cash_reserved', cur: 'HTG', amt: -p.amount }, { acc: 'platform:moncash', owner: '', kind: 'moncash', cur: 'HTG', neg: true, amt: p.amount }] });
          await notifyUser(p.user_id, `Retrait de ${htg(p.amount)} HTG envoyé sur ton MonCash.`);
        } catch (e) { await q(`update nous_deux.payout_requests set status = 'FAILED', reason = $2, updated_at = $3 where id = $1`, [p.id, String(e.message).slice(0, 200), now()]); }
      }
    }
    await audit(u.id, 'payout.' + step, p.id, { reason, moncashTxn: b.moncashTxn ? String(b.moncashTxn).slice(0, 40) : undefined });
    return json(res, 200, { ok: true });
  }

  // ---- antifraude ----
  if (method === 'GET' && path === '/admin/fraud') {
    need(u, 'fraud.manage');
    const rows = await all(`select f.*, us.prenom, us.pseudo from nous_deux.fraud_alerts f left join nous_deux.users us on us.id = f.user_id order by (f.status = 'open') desc, f.created_at desc limit 300`);
    return json(res, 200, { alerts: rows.map(r => ({ ...r, created_at: Number(r.created_at) })) });
  }
  if (method === 'POST' && (m = path.match(/^\/admin\/fraud\/([^/]{3,160})$/))) {
    need(u, 'fraud.manage');
    const status = ['reviewing', 'cleared', 'confirmed'].includes(b.status) ? b.status : null, decision = String(b.decision || '').trim();
    if (!status || decision.length < 5) throw E(400, 'Statut et décision motivée requis.');
    await q(`update nous_deux.fraud_alerts set status = $2, decision = $3, decided_by = $4, decided_at = $5 where id = $1`, [decodeURIComponent(m[1]), status, decision, u.id, now()]);
    await audit(u.id, 'fraud.decide', decodeURIComponent(m[1]), { status, decision });
    return json(res, 200, { ok: true });
  }
  // ---- journal d'audit (lecture seule ; la table refuse modifications et suppressions) ----
  if (method === 'GET' && path === '/admin/audit') {
    need(u, 'audit.view');
    const rows = await all(`select a.*, us.prenom from nous_deux.audit_logs a left join nous_deux.users us on us.id = a.actor order by a.id desc limit 300`);
    return json(res, 200, { logs: rows.map(r => ({ ...r, id: Number(r.id), at: Number(r.at) })) });
  }
  return false;
}
