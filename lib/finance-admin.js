/* Administration financière : réglages, MonCash, wallets, registre, revenus, retraits, antifraude, audit.
   Chaque route exige une permission précise ; chaque action sensible est écrite dans le journal d'audit.
   Un administrateur ne modifie jamais un solde directement : il passe une écriture d'ajustement justifiée. */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { settings, setSettings, DEFAULTS } from './settings.js';
import * as mc from './moncash.js';
import { post, audit, reconcile, verifyPayment, creditDeposit, htg, cents, ACC, balances } from './wallet.js';
import { can, ROLES, roleOfAdmin, permsOf } from './roles.js';

const now = () => Date.now();
const need = (u, p) => { if (!can(u, p)) throw Object.assign(new Error('Tu n\'as pas la permission pour cette action.'), { status: 403, code: 'FORBIDDEN' }); };

export async function financeAdminRoutes({ method, path, b, u, res, json, url }) {
  let m;
  // ---- qui suis-je (menu de l'admin) ----
  if (method === 'GET' && path === '/admin/me') return json(res, 200, { role: roleOfAdmin(u), roleTitle: ROLES[roleOfAdmin(u)]?.t, perms: permsOf(u) });

  // ---- réglages (jeux, limites, drapeaux financiers, devises) ----
  if (path === '/admin/settings') {
    if (method === 'GET') { need(u, 'overview.view'); return json(res, 200, { settings: await settings(), defaults: DEFAULTS }); }
    if (method === 'POST') {
      const fin = Object.keys(b || {}).some(k => k.startsWith('finance.'));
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
    return json(res, 200, { roles: ROLES, staff });
  }
  if (method === 'POST' && path === '/admin/roles') {
    need(u, 'roles.manage');
    const role = b.role == null ? null : String(b.role);
    if (role && (!ROLES[role] || role === 'owner')) throw Object.assign(new Error('Rôle invalide.'), { status: 400 });
    const t = await one('select id, role from nous_deux.users where lower(pseudo) = lower($1) or id = $1', [String(b.user || '').replace(/^@/, '')]);
    if (!t || t.role === 'admin') throw Object.assign(new Error('Joueur introuvable.'), { status: 404 });
    await q('update nous_deux.users set admin_role = $2 where id = $1', [t.id, role]);
    await audit(u.id, 'roles.set', t.id, { role });
    return json(res, 200, { ok: true });
  }

  // ---- MonCash ----
  if (method === 'GET' && path === '/admin/moncash') {
    need(u, 'finance.view');
    const status = url.searchParams.get('status');
    const rows = await all(`select p.*, us.prenom, us.pseudo from nous_deux.payment_transactions p join nous_deux.users us on us.id = p.user_id ${status ? 'where p.status = $1' : ''} order by p.created_at desc limit 200`, status ? [status] : []);
    const counts = await all(`select status, count(*)::int as n, coalesce(sum(coalesce(paid_amount, amount)), 0)::bigint as total from nous_deux.payment_transactions group by status`);
    return json(res, 200, {
      connection: await mc.ping(), mode: mc.moncashMode(), configured: mc.moncashReady(), payout: mc.payoutEnabled(),
      returnUrl: `${process.env.APP_URL || ''}/api/moncash/return`,
      counts: counts.map(c => ({ ...c, total: htg(c.total) })),
      payments: rows.map(r => ({ id: r.id, user: { id: r.user_id, prenom: r.prenom, pseudo: r.pseudo }, amount: htg(r.amount), paid: r.paid_amount != null ? htg(r.paid_amount) : null, status: r.status, providerTxn: r.provider_txn, failReason: r.fail_reason, at: Number(r.created_at), checkedAt: r.checked_at ? Number(r.checked_at) : null })),
    });
  }
  if (method === 'POST' && path === '/admin/moncash/reconcile') { need(u, 'finance.manage'); return json(res, 200, await reconcile(u.id, Number(b.days) || 7)); }
  if (method === 'POST' && (m = path.match(/^\/admin\/moncash\/(NDW-[0-9a-f-]{36})\/(verify|approve)$/))) {
    need(u, 'finance.manage');
    if (m[2] === 'verify') { const r = await verifyPayment(m[1]); await audit(u.id, 'moncash.verify', m[1], r); return json(res, 200, r); }
    // paiement en revue (montant différent) : on crédite ce qui a réellement été reçu, avec justification
    need(u, 'payouts.approve');
    const reason = String(b.reason || '').trim(); if (reason.length < 5) throw Object.assign(new Error('Indique une justification.'), { status: 400 });
    const p = await one(`select * from nous_deux.payment_transactions where id = $1 and status = 'REVIEW'`, [m[1]]);
    if (!p) throw Object.assign(new Error('Aucun paiement en revue avec cette référence.'), { status: 404 });
    await q(`update nous_deux.payment_transactions set status = 'PENDING' where id = $1`, [p.id]);
    const r = await creditDeposit(p, p.provider_txn, p.paid_amount, p.payer, u.id);
    await audit(u.id, 'moncash.approve_review', p.id, { credited: htg(p.paid_amount), reason });
    return json(res, 200, r);
  }

  // ---- wallets et registre ----
  if (method === 'GET' && path === '/admin/wallets') {
    need(u, 'finance.view');
    const totals = await all(`select kind, currency, count(*)::int as n, coalesce(sum(balance), 0)::bigint as total from nous_deux.wallet_accounts group by kind, currency order by kind`);
    const top = await all(`select a.owner, us.prenom, us.pseudo, sum(case when a.currency = 'HTG' then a.balance else 0 end)::bigint as cash, sum(case when a.currency = 'COIN' then a.balance else 0 end)::bigint as coins
      from nous_deux.wallet_accounts a join nous_deux.users us on us.id = a.owner group by a.owner, us.prenom, us.pseudo order by cash desc limit 50`);
    return json(res, 200, { labels: ACC, totals: totals.map(t => ({ ...t, total: t.currency === 'HTG' ? htg(t.total) : Number(t.total) })), top: top.map(t => ({ ...t, cash: htg(t.cash), coins: Number(t.coins) })) });
  }
  if (method === 'GET' && path === '/admin/ledger') {
    need(u, 'finance.view');
    const kind = url.searchParams.get('kind');
    const rows = await all(`select t.*, us.prenom, us.pseudo, (select json_agg(json_build_object('acc', e.account_id, 'amount', e.amount, 'cur', e.currency, 'after', e.balance_after)) from nous_deux.ledger_entries e where e.txn_id = t.id) as lines
      from nous_deux.ledger_txns t left join nous_deux.users us on us.id = t.user_id ${kind ? 'where t.kind = $1' : ''} order by t.created_at desc limit 200`, kind ? [kind] : []);
    return json(res, 200, { txns: rows.map(r => ({ id: r.id, kind: r.kind, memo: r.memo, ref: r.ref, by: r.created_by, user: r.user_id ? { id: r.user_id, prenom: r.prenom, pseudo: r.pseudo } : null, at: Number(r.created_at), lines: r.lines })) });
  }
  if (method === 'GET' && (m = path.match(/^\/admin\/wallets\/(u_[A-Za-z0-9_-]+)$/))) {
    need(u, 'finance.view');
    const rows = await all(`select t.id, t.kind, t.memo, t.created_at, e.account_id, e.amount, e.currency, e.balance_after from nous_deux.ledger_entries e join nous_deux.ledger_txns t on t.id = e.txn_id join nous_deux.wallet_accounts a on a.id = e.account_id where a.owner = $1 order by e.id desc limit 200`, [m[1]]);
    return json(res, 200, { balances: await balances(m[1]), entries: rows.map(r => ({ ...r, created_at: Number(r.created_at) })) });
  }
  // ajustement : jamais de modification directe ; une écriture équilibrée contre le compte « ajustements », justifiée et auditée
  if (method === 'POST' && path === '/admin/wallets/adjust') {
    need(u, 'finance.configure');
    const target = String(b.user || ''), kind = String(b.account || ''), amount = Math.round(Number(b.amount) * (String(kind).startsWith('coins') ? 1 : 100)), reason = String(b.reason || '').trim();
    if (!ACC[kind] || kind === 'cash_reserved') throw Object.assign(new Error('Compte invalide.'), { status: 400 });
    if (!Number.isFinite(amount) || !amount) throw Object.assign(new Error('Montant invalide.'), { status: 400 });
    if (reason.length < 10) throw Object.assign(new Error('Justification obligatoire (10 caractères minimum).'), { status: 400 });
    if (!(await one('select 1 from nous_deux.users where id = $1', [target]))) throw Object.assign(new Error('Joueur introuvable.'), { status: 404 });
    const cur = kind.startsWith('coins') ? 'COIN' : 'HTG';
    const t = await post({ kind: 'adjustment', user: target, memo: 'Ajustement : ' + reason, idem: 'adj:' + crypto.randomUUID(), by: u.id, meta: { reason }, legs: [{ acc: `u:${target}:${kind}`, owner: target, kind, cur, amt: amount }, { acc: `platform:adjustments${cur === 'COIN' ? '_coins' : ''}`, owner: '', kind: 'adjustments', cur, neg: true, amt: -amount }] });
    await audit(u.id, 'wallet.adjust', target, { account: kind, amount: b.amount, reason, txn: t });
    return json(res, 200, { txn: t });
  }

  // ---- revenus ----
  if (method === 'GET' && path === '/admin/finance') {
    need(u, 'finance.view');
    const acc = await all(`select id, kind, currency, balance from nous_deux.wallet_accounts where owner is null order by id`);
    const byMonth = await all(`select to_char(to_timestamp(t.created_at / 1000), 'YYYY-MM') as month, t.kind, sum(case when e.account_id in ('platform:revenue', 'platform:coin_sales') then e.amount else 0 end)::bigint as revenue
      from nous_deux.ledger_txns t join nous_deux.ledger_entries e on e.txn_id = t.id where e.currency = 'HTG' group by 1, 2 order by 1 desc limit 60`);
    const deposits = await one(`select count(*)::int as n, coalesce(sum(paid_amount), 0)::bigint as total from nous_deux.payment_transactions where status = 'CONFIRMED'`);
    return json(res, 200, {
      platform: acc.map(a => ({ ...a, balance: a.currency === 'HTG' ? htg(a.balance) : Number(a.balance) })),
      revenue: { commissions: htg(acc.find(a => a.id === 'platform:revenue')?.balance || 0), coinSales: htg(acc.find(a => a.id === 'platform:coin_sales')?.balance || 0) },
      deposits: { count: deposits.n, total: htg(deposits.total) },
      byMonth: byMonth.filter(r => Number(r.revenue)).map(r => ({ month: r.month, kind: r.kind, revenue: htg(r.revenue) })),
    });
  }

  // ---- retraits ----
  if (method === 'GET' && path === '/admin/payouts') {
    need(u, 'finance.view');
    const rows = await all(`select p.*, us.prenom, us.pseudo from nous_deux.payout_requests p join nous_deux.users us on us.id = p.user_id order by p.created_at desc limit 200`);
    return json(res, 200, { enabled: (await settings())['finance.withdrawalsEnabled'] && mc.payoutEnabled(), payoutConfigured: mc.payoutEnabled(), requests: rows.map(r => ({ ...r, amount: htg(r.amount), created_at: Number(r.created_at) })) });
  }
  if (method === 'POST' && (m = path.match(/^\/admin\/payouts\/(wd_[A-Za-z0-9_-]+)\/(review|approve|reject|pay)$/))) {
    const p = await one('select * from nous_deux.payout_requests where id = $1', [m[1]]);
    if (!p) throw Object.assign(new Error('Demande introuvable.'), { status: 404 });
    const step = m[2], reason = String(b.reason || '').slice(0, 300);
    const move = async (from, to) => { const r = await one(`update nous_deux.payout_requests set status = $3, reviewed_by = $4, reason = coalesce($5, reason), updated_at = $6 where id = $1 and status = $2 returning id`, [p.id, from, to, u.id, reason || null, now()]); if (!r) throw Object.assign(new Error(`Statut actuel : ${p.status}.`), { status: 409 }); };
    if (step === 'review') { need(u, 'finance.manage'); await move('REQUESTED', 'UNDER_REVIEW'); }
    else if (step === 'reject') {
      need(u, 'finance.manage'); if (!['REQUESTED', 'UNDER_REVIEW'].includes(p.status)) throw Object.assign(new Error('Trop tard pour refuser.'), { status: 409 });
      await move(p.status, 'REJECTED');
      await post({ kind: 'withdrawal_release', user: p.user_id, ref: p.id, memo: 'Retrait refusé : montant rendu', idem: 'wdrel:' + p.id, by: u.id, legs: [{ acc: `u:${p.user_id}:cash_reserved`, owner: p.user_id, kind: 'cash_reserved', cur: 'HTG', amt: -p.amount }, { acc: `u:${p.user_id}:cash_won`, owner: p.user_id, kind: 'cash_won', cur: 'HTG', amt: p.amount }] });
    } else if (step === 'approve') { need(u, 'payouts.approve'); await move('UNDER_REVIEW', 'APPROVED'); }
    else if (step === 'pay') {
      need(u, 'payouts.approve');
      if (!mc.payoutEnabled()) throw Object.assign(new Error('Payout MonCash non activé : aucun paiement ne peut être simulé.'), { status: 503 });
      await move('APPROVED', 'PROCESSING');
      try {
        const t = await mc.payout(p.phone, p.amount / 100, 'Nous Deux', p.id);
        await q(`update nous_deux.payout_requests set status = 'PAID', provider_txn = $2, updated_at = $3 where id = $1`, [p.id, String(t.transaction_id || ''), now()]);
        await post({ kind: 'withdrawal', user: p.user_id, ref: p.id, memo: 'Retrait MonCash', idem: 'wdpay:' + p.id, by: u.id, legs: [{ acc: `u:${p.user_id}:cash_reserved`, owner: p.user_id, kind: 'cash_reserved', cur: 'HTG', amt: -p.amount }, { acc: 'platform:moncash', owner: '', kind: 'moncash', cur: 'HTG', neg: true, amt: p.amount }] });
      } catch (e) { await q(`update nous_deux.payout_requests set status = 'FAILED', reason = $2, updated_at = $3 where id = $1`, [p.id, String(e.message).slice(0, 200), now()]); }
    }
    await audit(u.id, 'payout.' + step, p.id, { reason });
    return json(res, 200, { ok: true });
  }

  // ---- antifraude ----
  if (method === 'GET' && path === '/admin/fraud') {
    need(u, 'fraud.manage');
    const rows = await all(`select f.*, us.prenom, us.pseudo from nous_deux.fraud_alerts f left join nous_deux.users us on us.id = f.user_id order by (f.status = 'open') desc, f.created_at desc limit 200`);
    return json(res, 200, { alerts: rows.map(r => ({ ...r, created_at: Number(r.created_at) })) });
  }
  if (method === 'POST' && (m = path.match(/^\/admin\/fraud\/([^/]{3,120})$/))) {
    need(u, 'fraud.manage');
    const status = ['reviewing', 'cleared', 'confirmed'].includes(b.status) ? b.status : null, decision = String(b.decision || '').trim();
    if (!status || decision.length < 5) throw Object.assign(new Error('Statut et décision motivée requis.'), { status: 400 });
    await q(`update nous_deux.fraud_alerts set status = $2, decision = $3, decided_by = $4, decided_at = $5 where id = $1`, [decodeURIComponent(m[1]), status, decision, u.id, now()]);
    await audit(u.id, 'fraud.decide', decodeURIComponent(m[1]), { status, decision });
    return json(res, 200, { ok: true });
  }

  // ---- journal d'audit ----
  if (method === 'GET' && path === '/admin/audit') {
    need(u, 'audit.view');
    const rows = await all(`select a.*, us.prenom from nous_deux.audit_logs a left join nous_deux.users us on us.id = a.actor order by a.id desc limit 300`);
    return json(res, 200, { logs: rows.map(r => ({ ...r, at: Number(r.at) })) });
  }
  return false;
}
