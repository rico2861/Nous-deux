/* Wallet Nous Deux : argent réel uniquement (HTG), registre en partie double, dépôts vérifiés côté serveur.
   Règles absolues :
   • aucun paiement n'est réussi sans confirmation vérifiée côté serveur (DealPAM signé, ou MonCash direct) ;
   • aucun solde n'est crédité deux fois (idempotence à chaque couche + fonction SQL atomique payment_credit) ;
   • un solde ne change que par une écriture équilibrée (nous_deux.ledger_post) ;
   • un montant en attente ou réservé n'est jamais présenté comme disponible ;
   • le navigateur ne décide de rien : ni montant, ni statut, ni référence.
   Comptes : disponible (cash), réservé (cash_reserved) ; en attente et remboursement en cours sont calculés à partir
   des paiements. L'ancien compte « gains retirables » (cash_won) est compté dans le disponible. */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { settings } from './settings.js';
import * as gw from './gateway.js';
import * as mc from './moncash.js';
import { track } from './intel.js';

const now = () => Date.now();
const uid = p => p + crypto.randomBytes(9).toString('base64url');
const E = (status, message, code) => Object.assign(new Error(message), { status, code });
export const htg = c => Math.round(Number(c || 0)) / 100;       // centimes → gourdes
export const cents = g => Math.round(Number(g) * 100);          // gourdes → centimes
export const ACC = { cash: 'Solde disponible', cash_reserved: 'Solde réservé', cash_won: 'Disponible (gains)', referral_cash: 'Récompenses de parrainage' };
export const acc = (u, k) => ({ acc: `u:${u}:${k}`, owner: u, kind: k, cur: 'HTG' });
export const plat = k => ({ acc: `platform:${k}`, owner: '', kind: k, cur: 'HTG', neg: true });
export const PAY_STATUS = { CREATED: 'Créé', PENDING: 'En attente', PROCESSING: 'Vérification', SUCCESS: 'Réussi', FAILED: 'Échoué', EXPIRED: 'Expiré', CANCELLED: 'Annulé', REFUND_PENDING: 'Remboursement en cours', REFUNDED: 'Remboursé', UNDER_REVIEW: 'En vérification' };
const OPEN = ['CREATED', 'PENDING', 'PROCESSING'];
const LATE = ['EXPIRED', 'CANCELLED', 'UNDER_REVIEW'];

export async function audit(actor, action, target, detail) {
  await q('insert into nous_deux.audit_logs (actor, action, target, detail, at) values ($1, $2, $3, $4::jsonb, $5)', [actor || null, action, target || null, JSON.stringify(detail ?? null), now()]);
}
export async function alert(userId, rule, severity, detail, key = new Date().toISOString().slice(0, 10)) {
  const id = `${rule}:${userId || '-'}:${key}`;
  await q(`insert into nous_deux.fraud_alerts (id, user_id, rule, severity, detail, created_at) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict (id) do nothing`, [id, userId, rule, severity, JSON.stringify(detail ?? null), now()]);
}

// écriture comptable ; fonds insuffisants → erreur lisible (aucun solde négatif possible : contrôle dans ledger_post)
export async function post({ kind, user, ref, memo, idem, by, meta, legs }, executor = null) {
  const id = uid('tx_');
  try {
    const r = await one('select nous_deux.ledger_post($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10) as id',
      [id, kind, user || null, ref || null, memo || null, idem, by || null, JSON.stringify(meta ?? null), JSON.stringify(legs.map(l => ({ ...l, amt: Math.round(l.amt) }))), now()], executor);
    return r.id;
  } catch (e) {
    if (/INSUFFICIENT_FUNDS/.test(e.message)) throw E(409, 'Solde insuffisant.', 'INSUFFICIENT_FUNDS');
    if (/LEDGER_UNBALANCED/.test(e.message)) throw E(500, 'Écriture déséquilibrée.');
    throw e;
  }
}

export async function balances(u) {
  const rows = await all('select kind, balance from nous_deux.wallet_accounts where owner = $1 and currency = \'HTG\'', [u]);
  const k = Object.fromEntries(rows.map(r => [r.kind, Number(r.balance)]));
  const p = await one(`select coalesce(sum(amount) filter (where status in ('CREATED','PENDING','PROCESSING','UNDER_REVIEW')), 0)::bigint as pending,
    coalesce(sum(amount) filter (where status = 'REFUND_PENDING'), 0)::bigint as refund from nous_deux.payment_transactions where user_id = $1`, [u]);
  return { available: (k.cash || 0) + (k.cash_won || 0) + (k.referral_cash || 0), reserved: k.cash_reserved || 0, pending: Number(p.pending), refundPending: Number(p.refund) };
}
export const balancesHtg = async u => Object.fromEntries(Object.entries(await balances(u)).map(([a, v]) => [a, htg(v)]));

// éligibilité aux fonctions d'argent réel (âge confirmé, pays autorisé, compte non banni)
export async function eligibility(user) {
  const S = await settings(), why = [];
  if (!user.adultAt) why.push('Confirme que tu as 18 ans ou plus.');
  if (!user.country) why.push('Indique ton pays de résidence.');
  else if (!S['finance.allowedCountries'].includes(user.country)) why.push('Les fonctions financières ne sont pas disponibles dans ton pays.');
  if (user.bannedAt) why.push('Compte suspendu.');
  return { ok: !why.length, why };
}

/* ================= paiements : journal, transitions ================= */
async function event(payId, from, to, source, reason, actor) {
  await q(`insert into nous_deux.payment_events (payment_id, event_id, from_status, to_status, source, reason, actor, at) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [payId, uid('pe_'), from, to, source, reason || null, actor || null, now()]);
}
async function attempt(pay, source, outcome, detail) {
  await q(`insert into nous_deux.payment_attempts (payment_id, source, provider, outcome, detail, at) values ($1, $2, $3, $4, $5::jsonb, $6)`, [pay.id, source, pay.gateway || 'moncash', outcome, JSON.stringify(detail ?? null), now()]);
  await q(`update nous_deux.payment_transactions set checked_at = $2, check_count = check_count + 1 where id = $1`, [pay.id, now()]);
}
// transition conditionnelle : ne s'applique que si le statut n'a pas changé entre-temps (sûr en concurrence)
async function transition(pay, from, to, source, reason, actor, set = {}) {
  const keys = Object.keys(set);
  const r = await one(`update nous_deux.payment_transactions set status = $2, updated_at = $4, fail_reason = coalesce($5, fail_reason)${keys.map((k, i) => `, ${k} = $${i + 6}`).join('')}
    where id = $1 and status = any($3::text[]) returning *`, [pay.id, to, from, now(), to === 'SUCCESS' ? null : reason || null, ...keys.map(k => set[k])]);
  if (r) await event(pay.id, pay.status, to, source, reason, actor);
  return r;
}
export const maskTxn = t => (t ? String(t).replace(/^(.{3}).*(.{3})$/, '$1•••$2') : null);
export function payView(p, admin = false) {
  const ledgerCredited = !!p.ledger_txn;
  const effectiveStatus = ledgerCredited ? 'SUCCESS' : p.status;
  const usable = effectiveStatus === 'PENDING' && !p.session_used_at && p.expires_at > now() && !!p.redirect_url;
  return {
    id: p.id, type: p.type || 'deposit', method: 'MonCash', gateway: p.gateway, amount: htg(p.amount), currency: p.currency || 'HTG',
    status: effectiveStatus, statusLabel: ledgerCredited ? 'Crédité' : PAY_STATUS[effectiveStatus] || effectiveStatus, paid: p.paid_amount == null ? null : htg(p.paid_amount),
    createdAt: Number(p.created_at), initiatedAt: p.initiated_at ? Number(p.initiated_at) : null, confirmedAt: p.confirmed_at ? Number(p.confirmed_at) : null,
    expiresAt: p.expires_at ? Number(p.expires_at) : null, checkedAt: p.checked_at ? Number(p.checked_at) : null,
    failReason: p.fail_reason || null, payUrl: usable ? `/api/pay/go/${p.id}` : null, sessionUsed: !!p.session_used_at,
    moncashId: admin ? p.provider_txn : maskTxn(p.provider_txn), dealpamId: admin ? p.gateway_id : null, orderId: admin ? p.order_id : null,
    ...(admin ? { userId: p.user_id, payer: p.payer, checkCount: p.check_count, source: p.source, gameRef: p.game_ref, ledgerTxn: p.ledger_txn, updatedAt: Number(p.updated_at) } : {}),
  };
}

/* ================= dépôt : création ================= */
async function depositLimits(u, amount, S) {
  if (amount < cents(S['finance.minDeposit'])) throw E(400, `Le dépôt minimum est de ${S['finance.minDeposit']} HTG.`, 'MIN_DEPOSIT');
  if (amount > cents(S['finance.maxDeposit'])) throw E(400, `Le dépôt maximum est de ${S['finance.maxDeposit']} HTG.`, 'MAX_DEPOSIT');
  const sum = async ms => Number((await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payment_transactions where user_id = $1 and type = 'deposit' and status in ('SUCCESS','CREATED','PENDING','PROCESSING','UNDER_REVIEW') and created_at > $2`, [u, now() - ms])).n);
  if (await sum(86400000) + amount > cents(S['finance.dailyDepositLimit'])) throw E(429, `Limite de dépôts sur 24 h atteinte (${S['finance.dailyDepositLimit']} HTG).`, 'DAILY_LIMIT');
  if (await sum(30 * 86400000) + amount > cents(S['finance.monthlyDepositLimit'])) throw E(429, `Limite de dépôts sur 30 jours atteinte (${S['finance.monthlyDepositLimit']} HTG).`, 'MONTHLY_LIMIT');
}
export async function startDeposit(user, amountHtg, idemKey) {
  const S = await settings();
  if (!S['finance.depositsEnabled']) throw E(403, 'Les dépôts ne sont pas encore ouverts.', 'DEPOSITS_DISABLED');
  if (!gw.gatewayReady()) throw E(503, 'Le paiement MonCash n\'est pas configuré sur le serveur.', 'GATEWAY_NONE');
  const el = await eligibility(user); if (!el.ok) throw E(403, el.why[0], 'NOT_ELIGIBLE');
  const key = String(idemKey || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw E(400, 'Requête invalide (clé d\'idempotence manquante).', 'IDEMPOTENCY_REQUIRED');
  // même demande renvoyée (double clic, actualisation) : même paiement, jamais un second
  const same = await one('select * from nous_deux.payment_transactions where user_id = $1 and idempotency_key = $2', [user.id, key]);
  if (same) return payView(same);
  const n = Number(amountHtg);
  if (!Number.isInteger(n) || n <= 0) throw E(400, 'Indique un montant en gourdes entières.', 'BAD_AMOUNT');
  const amount = cents(n);
  await depositLimits(user.id, amount, S);
  // un paiement identique encore utilisable : on le renvoie au lieu d'en créer un autre
  const live = await one(`select * from nous_deux.payment_transactions where user_id = $1 and type = 'deposit' and status = 'PENDING' and amount = $2 and session_used_at is null and expires_at > $3 order by created_at desc limit 1`, [user.id, amount, now() + 60000]);
  if (live) return payView(live);
  const open = Number((await one(`select count(*)::int as n from nous_deux.payment_transactions where user_id = $1 and status = any($2::text[]) and coalesce(expires_at, 0) > $3`, [user.id, OPEN, now()])).n);
  if (open >= S['finance.maxPendingPayments']) throw E(429, 'Tu as déjà des paiements en attente. Termine-les ou attends leur expiration.', 'TOO_MANY_PENDING');
  const rapid = Number((await one(`select count(*)::int as n from nous_deux.payment_transactions where user_id = $1 and created_at > $2`, [user.id, now() - S['risk.rapidWindowMinutes'] * 60000])).n);
  if (rapid + 1 >= S['risk.rapidDeposits']) await alert(user.id, 'rapid_deposits', 'warning', { count: rapid + 1, minutes: S['risk.rapidWindowMinutes'] }, new Date().toISOString().slice(0, 13));
  if (n >= S['risk.depositAlert']) await alert(user.id, 'high_value_deposit', 'info', { amount: n }, uid(''));

  const id = 'NDW-' + crypto.randomUUID(), t = now(), exp = t + S['finance.paymentExpiryMinutes'] * 60000;
  let pay = await one(`insert into nous_deux.payment_transactions (id, user_id, provider, gateway, amount, currency, type, status, idempotency_key, source, created_at, updated_at, expires_at)
    values ($1, $2, 'moncash', $3, $4, 'HTG', 'deposit', 'CREATED', $5, 'nous_deux', $6, $6, $7) on conflict do nothing returning *`, [id, user.id, gw.gatewayMode(), amount, key, t, exp]);
  if (!pay) return payView(await one('select * from nous_deux.payment_transactions where user_id = $1 and idempotency_key = $2', [user.id, key]));
  await event(id, null, 'CREATED', 'nous_deux', 'deposit_requested', user.id);
  try {
    const r = await gw.initiate(pay);
    pay = await transition(pay, ['CREATED'], 'PENDING', r.gateway, 'payment_initialized', null, {
      gateway_id: r.gatewayId, order_id: r.orderId, redirect_url: r.redirectUrl, initiated_at: now(), expires_at: Math.min(exp, r.expiresAt || exp),
    }) || pay;
    await track('deposit_start', { userId: user.id, data: { amount: n } });
    return payView(pay);
  } catch (e) {
    // délai dépassé : DealPAM a peut-être créé le paiement ; la vérification planifiée tranchera (jamais de crédit sans preuve)
    if (e.code === 'GATEWAY_DOWN') { await q(`update nous_deux.payment_transactions set fail_reason = 'gateway_timeout' where id = $1`, [id]); throw E(503, 'Le service de paiement ne répond pas. Réessaie dans un instant.', 'GATEWAY_DOWN'); }
    await transition(pay, ['CREATED'], 'FAILED', 'nous_deux', String(e.code || 'gateway_error').toLowerCase(), null);
    throw E(502, 'Le paiement n\'a pas pu être créé. Réessaie dans un instant.', 'GATEWAY_ERROR');
  }
}

// lien de paiement à usage unique : vérifie le propriétaire, l'état et l'échéance, puis le consomme
export async function openSession(user, id) {
  const p = await one('select * from nous_deux.payment_transactions where id = $1', [id]);
  if (!p || p.user_id !== user.id) throw E(404, 'Paiement introuvable.', 'NOT_FOUND');
  if (p.status !== 'PENDING' || !p.redirect_url) throw E(409, 'Ce paiement n\'est plus en attente.', 'NOT_PENDING');
  if (!(p.expires_at > now())) throw E(410, 'Ce paiement a expiré.', 'EXPIRED');
  const r = await one(`update nous_deux.payment_transactions set session_used_at = $2 where id = $1 and session_used_at is null and status = 'PENDING' returning redirect_url`, [id, now()]);
  if (!r) throw E(409, 'Ce lien de paiement a déjà été utilisé.', 'SESSION_USED');
  await event(id, 'PENDING', 'PENDING', 'nous_deux', 'payment_page_opened', user.id);
  return r.redirect_url;
}

/* ================= vérification et crédit ================= */
async function review(pay, source, reason, actor, extra = {}) {
  const r = await transition(pay, [...OPEN, 'EXPIRED', 'CANCELLED', 'FAILED'], 'UNDER_REVIEW', source, reason, actor, extra);
  await alert(pay.user_id, 'payment_review', 'high', { payment: pay.id, reason }, pay.id);
  return r || pay;
}
async function credit(pay, n, source, actor) {
  try {
    await one('select nous_deux.payment_credit($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as t',
      [pay.id, n.providerTxn, n.paid, n.payer || null, source, LATE.includes(pay.status) ? 'late_confirmation' : 'verified', actor || null, uid('tx_'), uid('pe_'), now()]);
  } catch (e) {
    if (/PROVIDER_REF_REUSED|ALREADY_SUCCESS_OTHER_REF/.test(e.message)) { await alert(pay.user_id, 'provider_reference_reused', 'high', { payment: pay.id, providerTxn: n.providerTxn }, pay.id); return review(pay, source, 'provider_reference_reused', actor); }
    if (/AMOUNT_MISMATCH/.test(e.message)) return review(pay, source, 'amount_mismatch', actor, { paid_amount: n.paid });
    if (/CURRENCY/.test(e.message)) return review(pay, source, 'currency_mismatch', actor);
    throw e;
  }
  const done = await one('select * from nous_deux.payment_transactions where id = $1', [pay.id]);
  if (done.status === 'SUCCESS' && pay.status !== 'SUCCESS') {
    await track('deposit_ok', { userId: pay.user_id, data: { amount: htg(pay.amount) } }).catch(() => {});
  }
  return done;
}
let notifier = null;
export const setPaymentNotifier = f => { notifier = f; };
export const notifyUser = (u, text) => (notifier ? notifier(u, text).catch(() => {}) : null);

// applique un résultat vérifié (DealPAM signé ou MonCash). Ne crédite qu'après tous les contrôles.
export async function applyResult(pay, n, source, actor) {
  if (!n) return pay;
  if (pay.status === 'SUCCESS' || pay.status === 'REFUNDED' || pay.status === 'REFUND_PENDING') return pay;
  const expired = now() > (pay.expires_at || 0);
  if (n.state === 'success') {
    if (!n.providerTxn) return review(pay, source, 'missing_provider_reference', actor);
    if (n.currency && n.currency !== 'HTG') return review(pay, source, 'currency_mismatch', actor);
    if (n.paid !== pay.amount) return review(pay, source, 'amount_mismatch', actor, { paid_amount: n.paid });
    if (pay.gateway === 'dealpam' && ((n.partnerTxnId && n.partnerTxnId !== pay.id) || (pay.gateway_id && n.gatewayId && n.gatewayId !== pay.gateway_id))) return review(pay, source, 'reference_mismatch', actor);
    if (n.reference && n.reference !== (pay.order_id || pay.id)) return review(pay, source, 'reference_mismatch', actor);
    const ind = await gw.independent(pay).catch(e => ({ state: 'error', reason: e.message }));
    if (ind) {
      await attempt(pay, source, 'independent_' + ind.state, { providerTxn: maskTxn(ind.providerTxn), paid: ind.paid });
      if (ind.state !== 'success' || ind.providerTxn !== n.providerTxn || ind.paid !== pay.amount) return review(pay, source, 'independent_check_mismatch', actor);
    }
    return credit(pay, n, source, actor);
  }
  if (n.state === 'expired') return (await transition(pay, OPEN, 'EXPIRED', source, n.reason || 'no_confirmation_before_expiry', actor)) || pay;
  if (n.state === 'cancelled') return (await transition(pay, OPEN, 'CANCELLED', source, n.reason || 'cancelled', actor)) || pay;
  if (n.state === 'failed') return (await transition(pay, OPEN, 'FAILED', source, n.reason || 'provider_failed', actor)) || pay;
  if (n.state === 'review') return OPEN.includes(pay.status) ? review(pay, source, n.reason || 'provider_review', actor) : pay;
  if (n.state === 'unknown') {
    if (pay.status === 'CREATED' && now() - pay.created_at > 120000) return (await transition(pay, ['CREATED'], 'FAILED', source, 'not_created_at_gateway', actor)) || pay;
    return pay;
  }
  // toujours en attente chez le fournisseur
  if (expired && OPEN.includes(pay.status)) {
    if (pay.gateway !== 'dealpam') return (await transition(pay, OPEN, 'EXPIRED', source, 'no_confirmation_before_expiry', actor)) || pay;
    if (now() > pay.expires_at + 30 * 60000) return review(pay, source, 'provider_status_undetermined', actor);
  }
  return pay;
}

export async function verifyPayment(id, source = 'nous_deux', actor = null) {
  const pay = await one('select * from nous_deux.payment_transactions where id = $1', [id]);
  if (!pay) throw E(404, 'Paiement introuvable.', 'NOT_FOUND');
  if (['SUCCESS', 'REFUND_PENDING', 'REFUNDED'].includes(pay.status)) return pay;
  if (source !== 'cron' && source !== 'admin' && pay.checked_at && now() - pay.checked_at < 3000) return pay;
  let n;
  try { n = await gw.check(pay); }
  catch (e) {
    await attempt(pay, source, 'provider_error', { message: String(e.message).slice(0, 160) });
    // fournisseur injoignable : jamais d'échec ni de crédit automatique ; vérification humaine si cela dure
    if (OPEN.includes(pay.status) && now() > (pay.expires_at || 0) + 30 * 60000) return review(pay, source, 'provider_unreachable', actor);
    return pay;
  }
  await attempt(pay, source, n.state, { providerTxn: maskTxn(n.providerTxn), paid: n.paid, reason: n.reason });
  return applyResult(pay, n, source, actor);
}

// notification signée de DealPAM : vérifiée, dédupliquée, puis confrontée au statut actuel chez DealPAM
export async function handleWebhook(headers, body) {
  const v = gw.verify(headers, body);
  const nid = String(body?.notificationId || '');
  const valid = v.ok && /^[0-9a-f-]{36}$/.test(nid) && body?.event === 'payment.updated' && body?.payment;
  if (!valid) {
    if (/^[0-9a-f-]{36}$/.test(nid)) await q(`insert into nous_deux.payment_provider_events (id, provider, signature_ok, payload, result, received_at) values ($1, 'dealpam', false, $2::jsonb, $3, $4) on conflict do nothing`, ['bad:' + nid + ':' + now(), JSON.stringify(body ?? null), v.reason || 'invalid', now()]).catch(() => {});
    throw E(401, 'Notification refusée.', 'BAD_SIGNATURE');
  }
  const n = gw.fromDealpam(body.payment);
  const fresh = await one(`insert into nous_deux.payment_provider_events (id, provider, payment_id, signature_ok, payload, received_at) values ($1, 'dealpam', $2, true, $3::jsonb, $4) on conflict (id) do nothing returning id`, [nid, n.partnerTxnId, JSON.stringify(body), now()]);
  if (!fresh) return { duplicate: true };
  const pay = n.partnerTxnId && await one('select * from nous_deux.payment_transactions where id = $1', [n.partnerTxnId]);
  let result = 'unknown_payment';
  if (pay && pay.gateway === 'dealpam' && (!pay.gateway_id || pay.gateway_id === n.gatewayId)) {
    // défense en profondeur : on redemande le statut à DealPAM par le canal signé de Nous Deux
    let cur = n;
    try { const fresh = await gw.check(pay); if (fresh && fresh.state !== 'unknown') cur = fresh; } catch { /* DealPAM momentanément injoignable : la notification signée fait foi */ }
    const after = await applyResult(pay, cur, 'webhook', null);
    result = after.status;
  } else if (pay) result = 'gateway_mismatch';
  await q('update nous_deux.payment_provider_events set result = $2, processed_at = $3 where id = $1', [nid, result, now()]);
  return { ok: true, result };
}

// vérification planifiée : expirations, paiements créés mais non initialisés, confirmations tardives
export async function sweepPayments(limit = 40) {
  const t = now();
  const rows = await all(`select id from nous_deux.payment_transactions where
      (status = 'CREATED' and created_at < $1)
      or (status in ('PENDING','PROCESSING') and (expires_at < $2 or coalesce(checked_at, 0) < $3))
      or (status in ('EXPIRED','CANCELLED','UNDER_REVIEW') and gateway is not null and created_at > $4 and coalesce(checked_at, 0) < $5 and check_count < 80)
    order by created_at limit $6`, [t - 120000, t, t - 5 * 60000, t - 48 * 3600000, t - 30 * 60000, limit]);
  let n = 0;
  for (const r of rows) { try { await verifyPayment(r.id, 'cron'); n++; } catch { /* suivante */ } }
  return n;
}
// garde-fou : une vérification MonCash lente ne doit jamais bloquer l'affichage d'une page (au plus `ms` d'attente)
const within = (ms, job) => Promise.race([Promise.resolve().then(job).catch(() => {}), new Promise(r => setTimeout(r, ms))]);
let lastSweep = 0;
export async function maybeSweep() { if (now() - lastSweep < 60000) return; lastSweep = now(); await sweepPayments(10).catch(() => {}); }

export async function cancelPayment(user, id) {
  const p = await one('select * from nous_deux.payment_transactions where id = $1', [id]);
  if (!p || p.user_id !== user.id) throw E(404, 'Paiement introuvable.', 'NOT_FOUND');
  if (!OPEN.includes(p.status)) return payView(p);
  // dernière vérification : un paiement déjà encaissé ne s'annule pas, il se crédite
  const v = await verifyPayment(id, 'nous_deux', user.id);
  if (!OPEN.includes(v.status)) return payView(v);
  if (v.gateway === 'dealpam') { const c = await gw.cancel(v).catch(() => null); if (c) { const a = await applyResult(v, c, 'dealpam', user.id); if (!OPEN.includes(a.status)) return payView(a); } }
  return payView((await transition(v, OPEN, 'CANCELLED', 'nous_deux', 'cancelled_by_user', user.id)) || v);
}

// réconciliation : revérifie les paiements non finalisés récents, contrôle registre et paiements
export async function reconcile(by, days = 7) {
  const rows = await all(`select id from nous_deux.payment_transactions where status in ('CREATED','PENDING','PROCESSING','EXPIRED','CANCELLED','UNDER_REVIEW','FAILED') and created_at > $1 order by created_at desc limit 200`, [now() - days * 86400000]);
  let fixed = 0, checked = 0, errors = 0;
  for (const r of rows) {
    checked++;
    try { const before = await one('select status from nous_deux.payment_transactions where id = $1', [r.id]); const a = await verifyPayment(r.id, 'admin', by); if (a.status !== before.status) fixed++; } catch { errors++; }
  }
  const confirmed = Number((await one(`select coalesce(sum(paid_amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'SUCCESS'`)).n);
  const ledger = -Number((await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id where e.account_id = 'platform:moncash' and t.kind = 'deposit'`)).n);
  const sums = await all(`select currency, coalesce(sum(balance), 0)::bigint as n from nous_deux.wallet_accounts group by currency`);
  const orphanSuccess = await all(`select id from nous_deux.payment_transactions where status = 'SUCCESS' and ledger_txn is null limit 20`);
  const orphanLedger = await all(`select t.id, t.ref from nous_deux.ledger_txns t left join nous_deux.payment_transactions p on p.id = t.ref where t.kind = 'deposit' and (p.id is null or p.status <> 'SUCCESS') limit 20`);
  const negative = await all(`select id from nous_deux.wallet_accounts where balance < 0 and not allow_negative limit 20`);
  const ok = confirmed === ledger && sums.every(s => Number(s.n) === 0) && !orphanSuccess.length && !orphanLedger.length && !negative.length;
  const detail = { confirmed: htg(confirmed), ledger: htg(ledger), sums: sums.map(s => ({ currency: s.currency, total: Number(s.n) })), orphanSuccess: orphanSuccess.map(r => r.id), orphanLedger: orphanLedger.map(r => r.id), negative: negative.map(r => r.id) };
  if (!ok) await alert(null, 'reconciliation_mismatch', 'high', detail, uid(''));
  await q(`insert into nous_deux.payment_reconciliation_logs (by_user, checked, fixed, errors, ok, detail, at) values ($1, $2, $3, $4, $5, $6::jsonb, $7)`, [by || null, checked, fixed, errors, ok, JSON.stringify(detail), now()]);
  await audit(by, 'payments.reconcile', null, { checked, fixed, errors, ok });
  return { checked, fixed, errors, ok, ...detail };
}

/* ================= retraits ================= */
export const withdrawalsOpen = S => !!S['finance.withdrawalsEnabled'] && (!!S['finance.manualPayout'] || mc.payoutEnabled());
// règle de mise : avant tout retrait, le joueur doit avoir misé au moins 75 % (réglable) de tout ce qu'il a déposé.
// Comptent : les mises de parties réglées et les inscriptions de tournoi non remboursées. Montants en centimes.
export async function wagerStatus(userId, S) {
  S = S || await settings();
  const r = await one(`select
      (select coalesce(sum(amount), 0) from nous_deux.payment_transactions where user_id = $1 and type = 'deposit' and status = 'SUCCESS')::bigint as deposited,
      (select coalesce(sum(amount), 0) from nous_deux.game_stakes where user_id = $1 and status = 'SETTLED')::bigint as stakes,
      (select coalesce(sum(-e.amount), 0) from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
         where a.owner = $1 and t.kind = 'entry_fee' and a.kind in ('cash', 'cash_won', 'referral_cash'))::bigint as entries,
      (select coalesce(sum(e.amount), 0) from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
         where a.owner = $1 and t.kind = 'entry_refund' and a.kind in ('cash', 'cash_won', 'referral_cash'))::bigint as refunds`, [userId]);
  const deposited = Number(r.deposited), played = Number(r.stakes) + Math.max(0, Number(r.entries) - Number(r.refunds));
  const pctRule = Number(S['finance.wagerPct'] ?? 75);
  const required = Math.ceil(deposited * pctRule / 100), remaining = Math.max(0, required - played);
  return { pct: pctRule, deposited: htg(deposited), played: htg(played), required: htg(required), remaining: htg(remaining), ok: remaining === 0 };
}
export async function requestWithdrawal(user, amountHtg, phone) {
  const S = await settings();
  if (!withdrawalsOpen(S)) throw E(403, 'Les retraits sont temporairement indisponibles.', 'WITHDRAWALS_DISABLED');
  const el = await eligibility(user); if (!el.ok) throw E(403, el.why[0]);
  if (S['finance.kycRequired'] && user.kycStatus !== 'verified') throw E(403, 'Vérifie ton identité avant ton premier retrait.', 'KYC_REQUIRED');
  const amount = cents(amountHtg);
  const minW = Math.max(100, Number(S['finance.minWithdrawal']) || 100);
  if (!Number.isInteger(Number(amountHtg)) || !(amount >= cents(minW))) throw E(400, `Minimum de retrait : ${minW} HTG, en gourdes entières.`);
  const bal = await balancesHtg(user.id);
  if (amount > cents(bal.available)) throw E(400, `Tu ne peux pas retirer plus que ton solde disponible (${bal.available} HTG).`, 'INSUFFICIENT_FUNDS');
  const referralBalance = Number((await one('select balance from nous_deux.wallet_accounts where id = $1', [`u:${user.id}:referral_cash`]))?.balance || 0);
  if (amount > referralBalance) {
    const w = await wagerStatus(user.id, S);
    if (!w.ok) throw E(403, `Avant de retirer les fonds issus de dépôts, mise encore ${w.remaining} HTG en jouant (règle : ${w.pct} % de tes dépôts doivent être joués). Les récompenses de parrainage peuvent être retirées séparément.`, 'WAGER_REQUIRED');
  }
  const day = Number((await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payout_requests where user_id = $1 and status not in ('REJECTED','CANCELLED','FAILED') and created_at > $2`, [user.id, now() - 86400000])).n);
  if (day + amount > cents(S['finance.dailyWithdrawalLimit'])) throw E(429, `Limite de retraits sur 24 h : ${S['finance.dailyWithdrawalLimit']} HTG.`);
  if (!/^(\+?509)?[0-9]{8}$/.test(String(phone || '').replace(/\s/g, ''))) throw E(400, 'Numéro MonCash invalide.');
  const id = uid('wd_'), k = await one(`select kind, balance from nous_deux.wallet_accounts where id = $1`, [`u:${user.id}:cash_won`]);
  const referralFrom = Math.min(referralBalance, amount);
  const remaining = amount - referralFrom;
  const fromWon = Math.min(Number(k?.balance || 0), remaining), fromCash = remaining - fromWon;
  await post({ kind: 'withdrawal_hold', user: user.id, ref: id, memo: 'Retrait demandé (montant réservé)', idem: 'wdhold:' + id, by: user.id, legs: [...(referralFrom ? [{ ...acc(user.id, 'referral_cash'), amt: -referralFrom }] : []), ...(fromWon ? [{ ...acc(user.id, 'cash_won'), amt: -fromWon }] : []), ...(fromCash ? [{ ...acc(user.id, 'cash'), amt: -fromCash }] : []), { ...acc(user.id, 'cash_reserved'), amt: amount }] });
  await q(`insert into nous_deux.payout_requests (id, user_id, amount, referral_amount, phone, status, created_at, updated_at) values ($1, $2, $3, $4, $5, 'REQUESTED', $6, $6)`, [id, user.id, amount, referralFrom, String(phone).replace(/\s/g, ''), now()]);
  if (amount >= cents(S['risk.withdrawalAlert'])) await alert(user.id, 'high_value_withdrawal', 'info', { amount: htg(amount), request: id }, id);
  await audit(user.id, 'withdrawal.request', id, { amount: htg(amount) });
  return { id, status: 'REQUESTED' };
}

/* ================= historique du joueur ================= */
export const OP_LABEL = {
  deposit: 'Dépôt', stake_reserve: 'Mise réservée', stake_refund: 'Mise remboursée', stake_settle: 'Règlement de partie',
  entry_fee: 'Inscription tournoi', entry_refund: 'Remboursement inscription', prize: 'Gain de tournoi',
  withdrawal_hold: 'Retrait demandé', withdrawal_release: 'Retrait refusé (rendu)', withdrawal: 'Retrait payé', adjustment: 'Correction',
};
export async function history(u, limit = 100) {
  return (await all(`select t.id, t.kind, t.memo, t.ref, t.created_at,
      coalesce(sum(e.amount) filter (where a.kind in ('cash', 'cash_won', 'referral_cash')), 0)::bigint as available,
      coalesce(sum(e.amount) filter (where a.kind = 'cash_reserved'), 0)::bigint as reserved
    from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
    where a.owner = $1 and e.currency = 'HTG' group by t.id order by t.created_at desc limit $2`, [u, limit]))
    .map(r => ({ id: r.id, kind: r.kind, label: OP_LABEL[r.kind] || r.kind, memo: r.memo, ref: r.ref, at: Number(r.created_at), available: htg(r.available), reserved: htg(r.reserved) }));
}


// totaux du joueur, calculés depuis le registre et les paiements confirmés (jamais stockés à part)
export async function totals(u) {
  const r = await one(`select
      (select coalesce(sum(amount), 0) from nous_deux.payment_transactions where user_id = $1 and type = 'deposit' and status = 'SUCCESS')::bigint as deposited,
      (select coalesce(sum(amount), 0) from nous_deux.payout_requests where user_id = $1 and status = 'PAID')::bigint as withdrawn,
      (select coalesce(sum(amount), 0) from nous_deux.game_stakes where user_id = $1 and status <> 'REFUNDED')::bigint as staked,
      (select coalesce(sum(-e.amount), 0) from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
         where a.owner = $1 and t.kind = 'entry_fee' and a.kind in ('cash', 'cash_won') and e.amount < 0)::bigint as entries,
      (select coalesce(sum(e.amount), 0) from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
         where a.owner = $1 and t.kind in ('stake_settle', 'prize') and a.kind in ('cash', 'cash_won') and e.amount > 0)::bigint as won`, [u]);
  const c = await one(`select coalesce(sum((w->>'gross')::numeric - (w->>'net')::numeric), 0) as commission, count(*)::int as wins
    from nous_deux.game_settlements s, jsonb_array_elements(s.winners) w where w->>'userId' = $1`, [u]).catch(() => ({ commission: 0, wins: 0 }));
  return { deposited: htg(r.deposited), withdrawn: htg(r.withdrawn), staked: htg(Number(r.staked) + Number(r.entries)), won: htg(r.won), commission: Math.round(Number(c.commission) * 100) / 100, moneyWins: Number(c.wins) };
}

/* ===== confirmation synchrone par DealPAM (modèle PeguyTBN ↔ DealPAM) =====
   Le compte marchand MonCash a une seule URL de retour : la page de DealPAM. Quand le client y revient,
   DealPAM appelle POST /api/payments/external/confirm { transactionId } signé HMAC-SHA256 (corps brut,
   en-tête X-Cross-Signature, secret DEALPAM_PAYMENT_CONFIRM_SECRET). On ne croit pas DealPAM sur parole :
   la transaction est relue chez MonCash avec nos propres identifiants, puis appliquée une seule fois. */
export function crossSignatureOk(raw, sig, secret = process.env.DEALPAM_PAYMENT_CONFIRM_SECRET) {
  if (!secret || String(secret).length < 32 || typeof raw !== 'string' || !/^[0-9a-f]{64}$/i.test(String(sig || ''))) return false;
  const a = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'), 'hex'), b = Buffer.from(String(sig), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// retour MonCash (navigateur ou DealPAM) : la transaction est relue chez MonCash avec nos identifiants, puis appliquée une seule fois.
// Retourne { pay, after } si c'est un paiement Nous Deux, sinon { http, body } (introuvable, MonCash injoignable…).
export async function confirmByTransaction(txId, source) {
  if (!mc.moncashReady()) return { http: 503, body: { status: 'failed', error: 'MonCash non configuré.' } };
  const evId = 'xc:' + txId + ':' + now();
  const log = (pid, result) => q(`insert into nous_deux.payment_provider_events (id, provider, payment_id, signature_ok, payload, result, received_at, processed_at) values ($1, $2, $3, true, $4::jsonb, $5, $6, $6) on conflict do nothing`, [evId, source, pid, JSON.stringify({ transactionId: maskTxn(txId) }), result, now()]).catch(() => {});
  let m;
  try { m = await mc.byTransaction(txId); }
  catch { await log(null, 'moncash_unreachable'); return { http: 502, body: { status: 'failed', error: 'Vérification MonCash impossible pour le moment.' } }; }
  const ref = m?.reference ? String(m.reference) : '';
  const pay = ref && await one(`select * from nous_deux.payment_transactions where (order_id = $1 or id = $1) and gateway = 'moncash' limit 1`, [ref]);
  if (!pay) { await log(null, 'unknown_payment'); return { http: 404, body: { status: 'failed', error: 'Paiement introuvable.' } }; }
  const after = await applyResult(pay, gw.fromMoncash(m, pay), source, null);
  await log(pay.id, after.status);
  return { pay, after };
}
export async function externalConfirm(sig, raw, body) {
  if (!crossSignatureOk(raw, sig)) return { http: 401, body: { status: 'failed', error: 'Signature manquante ou service non configuré.' } };
  const txId = String(body?.transactionId || '').trim();
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(txId)) return { http: 400, body: { status: 'failed', error: 'transactionId requis.' } };
  const r = await confirmByTransaction(txId, 'dealpam_return');
  if (r.http) return r;
  const pay = r.pay, after = r.after;
  const u = await one('select pseudo from nous_deux.users where id = $1', [pay.user_id]).catch(() => null);
  const base = (process.env.APP_URL || 'https://nous-deux-jet.vercel.app').replace(/\/$/, '');
  return { http: 200, body: {
    status: after.status === 'SUCCESS' ? 'success' : OPEN.includes(after.status) ? 'pending' : 'failed',
    appName: 'Nous Deux', planType: 'Dépôt wallet', amountHtg: htg(pay.amount), customerName: u?.pseudo || null,
    redirectUrl: `${base}/wallet?pay=${encodeURIComponent(pay.id)}`, paymentId: pay.id,
  } };
}

/* ================= routes du joueur ================= */
export async function walletRoutes({ method, path, b, u, res, json, req }) {
  let m;
  if (method === 'GET' && path === '/wallet') {
    await within(2500, maybeSweep);
    // les paiements en attente du joueur sont revérifiés à l'ouverture du wallet
    const mine = await all(`select id from nous_deux.payment_transactions where user_id = $1 and (status = any($2::text[]) or (status in ('EXPIRED','CANCELLED') and gateway is not null and created_at > $3 and coalesce(checked_at, 0) < $4)) order by created_at desc limit 3`, [u.id, OPEN, now() - 48 * 3600000, now() - 60000]);
    await within(4000, () => Promise.all(mine.map(p => verifyPayment(p.id, 'nous_deux').catch(() => {}))));
    const S = await settings();
    const pays = await all(`select * from nous_deux.payment_transactions where user_id = $1 order by created_at desc limit 500`, [u.id]);
    const wds = await all(`select id, amount, status, reason, provider_txn, phone, created_at, updated_at from nous_deux.payout_requests where user_id = $1 order by created_at desc limit 300`, [u.id]);
    const stakes = await all(`select s.game_id, s.amount, s.status, s.created_at, g.mode, g.status as game_status from nous_deux.game_stakes s join nous_deux.games g on g.id = s.game_id where s.user_id = $1 order by s.created_at desc limit 30`, [u.id]);
    return json(res, 200, {
      balances: await balancesHtg(u.id), totals: await totals(u.id), operations: await history(u.id, 1000), payments: pays.map(p => payView(p)),
      withdrawals: wds.map(w => ({ ...w, phone: String(w.phone || '').replace(/^(\+?509)?(\d{2})\d{4}(\d{2})$/, '$2••••$3'), amount: htg(w.amount), created_at: Number(w.created_at), updated_at: Number(w.updated_at) })),
      stakes: stakes.map(s => ({ gameId: s.game_id, amount: htg(s.amount), status: s.status, mode: s.mode, gameStatus: s.game_status, at: Number(s.created_at) })),
      eligibility: await eligibility(u),
      depositStatus: !S['finance.depositsEnabled'] ? 'closed' : !gw.gatewayReady() ? 'gateway' : 'open',
      features: { deposits: S['finance.depositsEnabled'] && gw.gatewayReady(), stakes: S['finance.stakesEnabled'], withdrawals: withdrawalsOpen(S), paidEntry: S['finance.paidEntryEnabled'] },
      rules: { minDeposit: S['finance.minDeposit'], maxDeposit: S['finance.maxDeposit'], dailyDepositLimit: S['finance.dailyDepositLimit'], expiryMinutes: S['finance.paymentExpiryMinutes'], minWithdrawal: Math.max(100, Number(S['finance.minWithdrawal']) || 100), dailyWithdrawalLimit: S['finance.dailyWithdrawalLimit'] },
      wager: await wagerStatus(u.id, S),
      country: u.country || null, phone: u.phone || null,
    });
  }
  // solde affiché partout dans l'application (en-tête) ; un dépôt en attente est revérifié automatiquement
  if (method === 'GET' && path === '/wallet/balance') {
    // dépôts en attente, et dépôts expirés ou annulés depuis moins de 48 h (payés en retard) : revérifiés chez MonCash
    const open = await all(`select id from nous_deux.payment_transactions where user_id = $1 and (status = any($2::text[]) or (status in ('EXPIRED','CANCELLED') and gateway is not null and created_at > $3 and coalesce(checked_at, 0) < $4)) order by created_at desc limit 3`, [u.id, OPEN, now() - 48 * 3600000, now() - 60000]);
    await within(4000, () => Promise.all(open.map(p => verifyPayment(p.id, 'nous_deux').catch(() => {}))));
    return json(res, 200, { balances: await balancesHtg(u.id), pending: open.length > 0 });
  }
  // le joueur ouvre la fenêtre de dépôt : on prépare le jeton MonCash pour que le paiement s'ouvre plus vite
  if (method === 'GET' && path === '/wallet/deposit/warm') {
    if (gw.gatewayMode() === 'moncash') await mc.getToken().catch(() => {});
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/wallet/profile') {
    const c = String(b.country || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) throw E(400, 'Pays invalide.');
    await q('update nous_deux.users set country = $2 where id = $1', [u.id, c]);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/wallet/deposit') return json(res, 200, { payment: await startDeposit(u, b.amount, req?.headers?.['idempotency-key'] || b.idempotencyKey) });
  if (method === 'POST' && (m = path.match(/^\/wallet\/deposit\/(NDW-[0-9a-f-]{36})\/(verify|cancel)$/))) {
    const p = await one('select user_id from nous_deux.payment_transactions where id = $1', [m[1]]);
    if (!p || p.user_id !== u.id) throw E(404, 'Paiement introuvable.');
    if (m[2] === 'cancel') return json(res, 200, { payment: await cancelPayment(u, m[1]) });
    return json(res, 200, { payment: payView(await verifyPayment(m[1], 'nous_deux', u.id)) });
  }
  if (method === 'POST' && path === '/wallet/withdraw') return json(res, 200, await requestWithdrawal(u, Number(b.amount), b.phone));
  return false;
}
