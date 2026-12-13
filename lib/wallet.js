/* Nous Deux Wallet : comptes séparés, registre en partie double, dépôts MonCash vérifiés côté serveur.
   Règles (cahier, parties 8 à 11) :
   • un solde ne change que par une écriture équilibrée et idempotente (nous_deux.ledger_post) ;
   • le retour du navigateur depuis MonCash ne prouve rien : seul l'appel serveur à serveur fait foi ;
   • un même transaction_id MonCash ne crédite qu'un seul paiement (contrainte unique) ;
   • retraits, inscriptions payantes et conversion pièces → argent : désactivés par défaut, activables par l'admin
     seulement après validation juridique (et, pour les retraits, un payout MonCash officiellement autorisé). */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { settings } from './settings.js';
import * as mc from './moncash.js';
import { track } from './intel.js';

const now = () => Date.now();
const uid = p => p + crypto.randomBytes(9).toString('base64url');
export const htg = c => Math.round(Number(c || 0)) / 100;       // centimes → gourdes
export const cents = g => Math.round(Number(g) * 100);          // gourdes → centimes
export const ACC = {
  cash: 'Solde disponible', cash_won: 'Gains retirables', cash_reserved: 'Solde réservé',
  coins_bought: 'Pièces achetées', coins_promo: 'Pièces offertes', coins_won: 'Pièces gagnées',
};
const acc = (u, k) => ({ acc: `u:${u}:${k}`, owner: u, kind: k, cur: k.startsWith('coins') ? 'COIN' : 'HTG' });
const plat = (k, cur = 'HTG') => ({ acc: `platform:${k}`, owner: '', kind: k, cur, neg: true });

export async function audit(actor, action, target, detail) {
  await q('insert into nous_deux.audit_logs (actor, action, target, detail, at) values ($1, $2, $3, $4::jsonb, $5)', [actor || null, action, target || null, JSON.stringify(detail ?? null), now()]);
}
export async function alert(userId, rule, severity, detail) {
  const id = `${rule}:${userId || '-'}:${new Date().toISOString().slice(0, 10)}`;
  await q(`insert into nous_deux.fraud_alerts (id, user_id, rule, severity, detail, created_at) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict (id) do nothing`, [id, userId, rule, severity, JSON.stringify(detail ?? null), now()]);
}

// écriture comptable ; en cas de fonds insuffisants : erreur lisible
export async function post({ kind, user, ref, memo, idem, by, meta, legs }) {
  const id = uid('tx_');
  try {
    const r = await one('select nous_deux.ledger_post($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10) as id',
      [id, kind, user || null, ref || null, memo || null, idem, by || null, JSON.stringify(meta ?? null), JSON.stringify(legs.map(l => ({ ...l, amt: Math.round(l.amt) }))), now()]);
    return r.id;
  } catch (e) {
    if (/INSUFFICIENT_FUNDS/.test(e.message)) throw Object.assign(new Error('Solde insuffisant.'), { status: 409, code: 'INSUFFICIENT_FUNDS' });
    if (/LEDGER_UNBALANCED/.test(e.message)) throw Object.assign(new Error('Écriture déséquilibrée.'), { status: 500 });
    throw e;
  }
}

export async function balances(u) {
  const rows = await all('select kind, balance from nous_deux.wallet_accounts where owner = $1', [u]);
  const b = Object.fromEntries(Object.keys(ACC).map(k => [k, 0]));
  for (const r of rows) if (r.kind in b) b[r.kind] = Number(r.balance);
  const pending = (await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.payment_transactions where user_id = $1 and status = 'PENDING'`, [u])).n;
  return { ...b, cash_pending: Number(pending), coins: b.coins_bought + b.coins_promo + b.coins_won };
}

// éligibilité aux fonctions financières (âge confirmé, pays autorisé, compte non banni)
export async function eligibility(user) {
  const S = await settings(), why = [];
  if (!user.adultAt) why.push('Confirme que tu as 18 ans ou plus.');
  if (!user.country) why.push('Indique ton pays de résidence.');
  else if (!S['finance.allowedCountries'].includes(user.country)) why.push('Les fonctions financières ne sont pas disponibles dans ton pays.');
  if (user.bannedAt) why.push('Compte suspendu.');
  return { ok: !why.length, why };
}

/* ---------------- dépôts MonCash ---------------- */
async function depositLimits(u, amount) {
  const S = await settings();
  if (amount < cents(S['finance.minDeposit'])) throw Object.assign(new Error(`Montant minimum : ${S['finance.minDeposit']} HTG.`), { status: 400 });
  if (amount > cents(S['finance.maxDeposit'])) throw Object.assign(new Error(`Montant maximum par dépôt : ${S['finance.maxDeposit']} HTG.`), { status: 400 });
  const sum = async ms => Number((await one(`select coalesce(sum(coalesce(paid_amount, amount)), 0)::bigint as n from nous_deux.payment_transactions where user_id = $1 and status in ('CONFIRMED', 'PENDING', 'REVIEW') and created_at > $2`, [u, now() - ms])).n);
  if (await sum(86400000) + amount > cents(S['finance.dailyDepositLimit'])) throw Object.assign(new Error(`Limite de dépôts sur 24 h atteinte (${S['finance.dailyDepositLimit']} HTG).`), { status: 429 });
  if (await sum(30 * 86400000) + amount > cents(S['finance.monthlyDepositLimit'])) throw Object.assign(new Error(`Limite mensuelle atteinte (${S['finance.monthlyDepositLimit']} HTG).`), { status: 429 });
}
export async function startDeposit(user, amountHtg) {
  const S = await settings();
  if (!S['finance.depositsEnabled']) throw Object.assign(new Error('Les dépôts ne sont pas encore ouverts.'), { status: 403, code: 'DEPOSITS_DISABLED' });
  if (!mc.moncashReady()) throw Object.assign(new Error('MonCash n\'est pas configuré sur le serveur.'), { status: 503 });
  const el = await eligibility(user); if (!el.ok) throw Object.assign(new Error(el.why[0]), { status: 403, code: 'NOT_ELIGIBLE' });
  const amount = cents(amountHtg);
  if (!Number.isInteger(amount) || amount <= 0 || amount % 100) throw Object.assign(new Error('Montant en gourdes entières.'), { status: 400 });
  await depositLimits(user.id, amount);
  const recent = Number((await one(`select count(*)::int as n from nous_deux.payment_transactions where user_id = $1 and created_at > $2`, [user.id, now() - 3600000])).n);
  if (recent >= 5) await alert(user.id, 'many_deposit_attempts', 'warning', { lastHour: recent + 1 });
  const id = 'NDW-' + crypto.randomUUID();            // préfixe propre à Nous Deux (compte marchand MonCash partagé)
  await q(`insert into nous_deux.payment_transactions (id, user_id, amount, status, created_at, updated_at) values ($1, $2, $3, 'PENDING', $4, $4)`, [id, user.id, amount, now()]);
  try {
    const { redirectUrl } = await mc.createPayment(amount / 100, id);
    await track('deposit_start', { userId: user.id, data: { amount: amount / 100 } });
    return { id, redirectUrl };
  } catch (e) {
    await q(`update nous_deux.payment_transactions set status = 'FAILED', fail_reason = $2, updated_at = $3 where id = $1`, [id, String(e.message).slice(0, 200), now()]);
    throw Object.assign(new Error('MonCash n\'a pas pu créer le paiement. Réessaie dans un instant.'), { status: 502 });
  }
}

// confirmation : uniquement à partir de la réponse de MonCash (montant, statut, référence) ; idempotente
async function settle(pay, m) {
  if (!m) return { status: pay.status, changed: false };
  if (m.reference && m.reference !== pay.id) throw Object.assign(new Error('Référence de paiement incohérente.'), { status: 409 });
  if (m.message !== 'successful') {
    if (pay.status === 'PENDING' && now() - pay.created_at > 2 * 3600000) await q(`update nous_deux.payment_transactions set status = 'FAILED', fail_reason = $2, updated_at = $3, checked_at = $3 where id = $1 and status = 'PENDING'`, [pay.id, String(m.message || 'échec').slice(0, 120), now()]);
    return { status: 'PENDING', changed: false };
  }
  const paid = cents(m.cost);
  const txn = String(m.transaction_id);
  // un transaction_id MonCash déjà utilisé ailleurs : refus (rejeu)
  const other = await one('select id from nous_deux.payment_transactions where provider_txn = $1 and id <> $2', [txn, pay.id]);
  if (other) { await alert(pay.user_id, 'moncash_replay', 'high', { payment: pay.id, transaction: txn }); throw Object.assign(new Error('Transaction déjà utilisée.'), { status: 409 }); }
  if (paid < pay.amount) {
    // montant inférieur à la demande : encaissé mais crédit suspendu jusqu'à la revue d'un responsable financier
    const r = await one(`update nous_deux.payment_transactions set status = 'REVIEW', provider_txn = $2, paid_amount = $3, payer = $4, fail_reason = 'AMOUNT_MISMATCH', updated_at = $5, checked_at = $5 where id = $1 and status in ('PENDING', 'EXPIRED', 'FAILED') returning id`, [pay.id, txn, paid, m.payer || null, now()]);
    if (r) await alert(pay.user_id, 'amount_mismatch', 'high', { payment: pay.id, asked: pay.amount / 100, paid: paid / 100 });
    return { status: 'REVIEW', changed: !!r };
  }
  return creditDeposit(pay, txn, pay.amount, m.payer, 'moncash');
}
export async function creditDeposit(pay, txn, amount, payer, by) {
  // le premier qui passe ce verrou crédite ; les autres reçoivent le statut déjà enregistré
  const claim = await one(`update nous_deux.payment_transactions set status = 'CONFIRMED', provider_txn = $2, paid_amount = $3, payer = $4, updated_at = $5, checked_at = $5 where id = $1 and status <> 'CONFIRMED' returning id`, [pay.id, txn, amount, payer || null, now()]);
  if (!claim) return { status: 'CONFIRMED', changed: false };
  const t = await post({ kind: 'deposit', user: pay.user_id, ref: pay.id, memo: 'Dépôt MonCash', idem: 'deposit:' + pay.id, by, meta: { provider_txn: txn }, legs: [{ ...plat('moncash'), amt: -amount }, { ...acc(pay.user_id, 'cash'), amt: amount }] });
  await q('update nous_deux.payment_transactions set ledger_txn = $2 where id = $1', [pay.id, t]);
  await track('deposit_ok', { userId: pay.user_id, data: { amount: amount / 100 } });
  const big = await settings();
  if (amount >= cents(big['finance.maxDeposit']) * 0.9) await alert(pay.user_id, 'large_deposit', 'info', { amount: amount / 100 });
  return { status: 'CONFIRMED', changed: true, amount };
}
export async function verifyPayment(id) {
  const pay = await one('select * from nous_deux.payment_transactions where id = $1', [id]);
  if (!pay) throw Object.assign(new Error('Paiement introuvable.'), { status: 404 });
  if (pay.status === 'CONFIRMED') return { status: 'CONFIRMED', changed: false };
  const m = await mc.byOrder(pay.id);
  return settle(pay, m);
}
// retour du navigateur (?transactionId=) : on vérifie chez MonCash, on retrouve NOTRE paiement par la référence renvoyée
export async function verifyReturn(transactionId) {
  if (!/^[0-9A-Za-z-]{4,40}$/.test(String(transactionId || ''))) throw Object.assign(new Error('Référence invalide.'), { status: 400 });
  const m = await mc.byTransaction(transactionId);
  if (!m || !String(m.reference || '').startsWith('NDW-')) throw Object.assign(new Error('Ce paiement n\'appartient pas à Nous Deux.'), { status: 404 });
  const pay = await one('select * from nous_deux.payment_transactions where id = $1', [m.reference]);
  if (!pay) throw Object.assign(new Error('Paiement introuvable.'), { status: 404 });
  return { ...(await settle(pay, m)), userId: pay.user_id, id: pay.id };
}
// vérifie les dépôts en attente d'un joueur (à l'ouverture du wallet) ; expire ceux qui ont plus de 2 h
export async function refreshPending(u) {
  const rows = await all(`select * from nous_deux.payment_transactions where user_id = $1 and status = 'PENDING' order by created_at desc limit 5`, [u]);
  for (const p of rows) {
    try { await settle(p, mc.moncashReady() ? await mc.byOrder(p.id) : null); } catch { /* MonCash indisponible : on réessaiera */ }
    if (now() - p.created_at > 2 * 3600000) await q(`update nous_deux.payment_transactions set status = 'EXPIRED', updated_at = $2 where id = $1 and status = 'PENDING'`, [p.id, now()]);
  }
}
// réconciliation (admin) : on revérifie chez MonCash les paiements non confirmés récents, et on contrôle le registre
export async function reconcile(by, days = 7) {
  const rows = await all(`select * from nous_deux.payment_transactions where status in ('PENDING', 'EXPIRED', 'FAILED') and created_at > $1 order by created_at desc limit 200`, [now() - days * 86400000]);
  let fixed = 0, checked = 0, errors = 0;
  for (const p of rows) {
    checked++;
    try { const r = await settle({ ...p, status: p.status === 'EXPIRED' || p.status === 'FAILED' ? p.status : 'PENDING' }, await mc.byOrder(p.id)); if (r.changed) fixed++; } catch { errors++; }
  }
  const confirmed = Number((await one(`select coalesce(sum(paid_amount), 0)::bigint as n from nous_deux.payment_transactions where status = 'CONFIRMED'`)).n);
  const ledger = -Number((await one(`select coalesce(sum(amount), 0)::bigint as n from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id where e.account_id = 'platform:moncash' and t.kind = 'deposit'`)).n);
  const sums = await all(`select currency, coalesce(sum(balance), 0)::bigint as n from nous_deux.wallet_accounts group by currency`);
  const ok = confirmed === ledger && sums.every(s => Number(s.n) === 0);
  if (!ok) await alert(null, 'reconciliation_mismatch', 'high', { confirmed: confirmed / 100, ledger: ledger / 100, sums });
  await audit(by, 'moncash.reconcile', null, { checked, fixed, errors, ok });
  return { checked, fixed, errors, confirmed: confirmed / 100, ledger: ledger / 100, balanced: sums.map(s => ({ currency: s.currency, total: Number(s.n) })), ok };
}

/* ---------------- pièces ---------------- */
export async function coinPackages() {
  const S = await settings(), r = S['finance.coinRate'];
  return [50, 100, 250, 500, 1000].map(h => ({ id: 'p' + h, htg: h, coins: Math.round(h * r * (h >= 500 ? 1.1 : h >= 250 ? 1.05 : 1)) }));
}
export async function buyCoins(user, pkgId) {
  const S = await settings();
  if (!S['finance.cashToCoinsEnabled']) throw Object.assign(new Error('L\'achat de pièces est momentanément fermé.'), { status: 403 });
  const p = (await coinPackages()).find(x => x.id === pkgId);
  if (!p) throw Object.assign(new Error('Formule inconnue.'), { status: 400 });
  const price = cents(p.htg), b = await balances(user.id);
  // on paie d'abord avec le solde disponible, puis avec les gains
  const fromCash = Math.min(b.cash, price), fromWon = price - fromCash;
  const legs = [{ ...acc(user.id, 'cash'), amt: -fromCash }, ...(fromWon ? [{ ...acc(user.id, 'cash_won'), amt: -fromWon }] : []), { ...plat('coin_sales'), amt: price }, { ...plat('coins_mint', 'COIN'), amt: -p.coins }, { ...acc(user.id, 'coins_bought'), amt: p.coins }];
  const t = await post({ kind: 'coin_purchase', user: user.id, ref: p.id, memo: `Achat de ${p.coins} pièces`, idem: `coins:${user.id}:${pkgId}:${crypto.randomUUID()}`, by: user.id, meta: p, legs });
  return { txn: t, ...p };
}
// pièces → argent : uniquement les pièces GAGNÉES, uniquement si l'admin l'a activé après validation juridique
export async function convertCoins(user, coins) {
  const S = await settings();
  if (!S['finance.coinsToCashEnabled']) throw Object.assign(new Error('La conversion de pièces en argent n\'est pas disponible.'), { status: 403, code: 'CONVERSION_DISABLED' });
  const n = Math.floor(Number(coins));
  if (!(n >= S['finance.coinRate'] * 10)) throw Object.assign(new Error(`Minimum : ${S['finance.coinRate'] * 10} pièces gagnées.`), { status: 400 });
  const value = Math.floor((n / S['finance.coinRate']) * 100);
  return post({ kind: 'conversion', user: user.id, memo: `Conversion de ${n} pièces gagnées`, idem: `conv:${user.id}:${crypto.randomUUID()}`, by: user.id, meta: { coins: n }, legs: [{ ...acc(user.id, 'coins_won'), amt: -n }, { ...plat('coins_mint', 'COIN'), amt: n }, { ...plat('conversion_fund'), amt: -value }, { ...acc(user.id, 'cash_won'), amt: value }] });
}

/* ---------------- retraits ---------------- */
export async function requestWithdrawal(user, amountHtg, phone) {
  const S = await settings();
  if (!S['finance.withdrawalsEnabled'] || !mc.payoutEnabled()) throw Object.assign(new Error('Les retraits sont temporairement indisponibles.'), { status: 403, code: 'WITHDRAWALS_DISABLED' });
  const el = await eligibility(user); if (!el.ok) throw Object.assign(new Error(el.why[0]), { status: 403 });
  if (user.kycStatus !== 'verified') throw Object.assign(new Error('Vérifie ton identité avant ton premier retrait.'), { status: 403, code: 'KYC_REQUIRED' });
  const amount = cents(amountHtg);
  if (!(amount >= cents(S['finance.minWithdrawal']))) throw Object.assign(new Error(`Minimum : ${S['finance.minWithdrawal']} HTG.`), { status: 400 });
  if (!/^(\+?509)?[0-9]{8}$/.test(String(phone || '').replace(/\s/g, ''))) throw Object.assign(new Error('Numéro MonCash invalide.'), { status: 400 });
  const id = uid('wd_');
  // l'argent quitte les gains retirables et attend dans un compte réservé pendant la revue
  await post({ kind: 'withdrawal_hold', user: user.id, ref: id, memo: 'Retrait demandé', idem: 'wdhold:' + id, by: user.id, legs: [{ ...acc(user.id, 'cash_won'), amt: -amount }, { ...acc(user.id, 'cash_reserved'), amt: amount }] });
  await q(`insert into nous_deux.payout_requests (id, user_id, amount, phone, status, created_at, updated_at) values ($1, $2, $3, $4, 'REQUESTED', $5, $5)`, [id, user.id, amount, String(phone).replace(/\s/g, ''), now()]);
  await audit(user.id, 'withdrawal.request', id, { amount: amount / 100 });
  return { id, status: 'REQUESTED' };
}

/* ---------------- historique d'un joueur ---------------- */
export async function history(u, limit = 50) {
  return (await all(`select t.id, t.kind, t.memo, t.ref, t.created_at, json_agg(json_build_object('kind', a.kind, 'amount', e.amount, 'cur', e.currency)) as lines
    from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id join nous_deux.wallet_accounts a on a.id = e.account_id
    where a.owner = $1 group by t.id order by t.created_at desc limit $2`, [u, limit])).map(r => ({ id: r.id, kind: r.kind, memo: r.memo, ref: r.ref, at: Number(r.created_at), lines: r.lines }));
}

// routes du joueur
export async function walletRoutes({ method, path, b, u, res, json, url }) {
  if (method === 'GET' && path === '/wallet') {
    await refreshPending(u.id).catch(() => {});
    const S = await settings();
    const pays = await all(`select id, amount, status, paid_amount, fail_reason, created_at from nous_deux.payment_transactions where user_id = $1 order by created_at desc limit 20`, [u.id]);
    const wds = await all(`select id, amount, status, created_at, updated_at from nous_deux.payout_requests where user_id = $1 order by created_at desc limit 20`, [u.id]);
    return json(res, 200, {
      balances: await balances(u.id), labels: ACC, history: await history(u.id), payments: pays.map(p => ({ ...p, created_at: Number(p.created_at) })), withdrawals: wds,
      eligibility: await eligibility(u), packages: await coinPackages(),
      features: { deposits: S['finance.depositsEnabled'] && mc.moncashReady(), coinsToCash: S['finance.coinsToCashEnabled'], cashToCoins: S['finance.cashToCoinsEnabled'], withdrawals: S['finance.withdrawalsEnabled'] && mc.payoutEnabled(), paidEntry: S['finance.paidEntryEnabled'] },
      rules: { commissionPct: S['finance.commissionPct'], coinRate: S['finance.coinRate'], minDeposit: S['finance.minDeposit'], maxDeposit: S['finance.maxDeposit'], dailyDepositLimit: S['finance.dailyDepositLimit'], usdRate: S['finance.usdRate'], minWithdrawal: S['finance.minWithdrawal'] },
      country: u.country || null,
    });
  }
  if (method === 'POST' && path === '/wallet/profile') {
    const c = String(b.country || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) throw Object.assign(new Error('Pays invalide.'), { status: 400 });
    await q('update nous_deux.users set country = $2 where id = $1', [u.id, c]);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/wallet/deposit') return json(res, 200, await startDeposit(u, Number(b.amount)));
  let m;
  if (method === 'POST' && (m = path.match(/^\/wallet\/deposit\/(NDW-[0-9a-f-]{36})\/verify$/))) {
    const p = await one('select user_id from nous_deux.payment_transactions where id = $1', [m[1]]);
    if (!p || p.user_id !== u.id) throw Object.assign(new Error('Paiement introuvable.'), { status: 404 });
    return json(res, 200, await verifyPayment(m[1]));
  }
  if (method === 'POST' && path === '/wallet/coins') return json(res, 200, await buyCoins(u, String(b.pkg || '')));
  if (method === 'POST' && path === '/wallet/convert') return json(res, 200, { txn: await convertCoins(u, b.coins) });
  if (method === 'POST' && path === '/wallet/withdraw') return json(res, 200, await requestWithdrawal(u, Number(b.amount), b.phone));
  return false;
}
