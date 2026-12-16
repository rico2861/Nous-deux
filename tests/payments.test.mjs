// Paiements (DealPAM → MonCash), wallet en argent réel, mises entre joueurs, commission, administration financière.
// Aucun appel réel : un faux DealPAM vérifie VRAIMENT nos signatures, et l'on joue le rôle de ses webhooks signés.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

delete process.env.DATABASE_URL;
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'VERCEL', 'MONCASH_CLIENT_ID', 'MONCASH_CLIENT_SECRET', 'MONCASH_INDEPENDENT_CHECK']) delete process.env[k];
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'MotDePasseAdmin2026';
process.env.DEALPAM_GATEWAY_URL = 'https://dealpam.test';
process.env.DEALPAM_PARTNER_ID = 'nousdeux';
process.env.DEALPAM_PARTNER_SECRET = 's'.repeat(48);
process.env.CRON_SECRET = 'cron-secret-de-test';

let srv, B, gw, db, stakesLib, walletLib;
const jar = {};
async function call(who, path, body, opt = {}) {
  const headers = { ...(body ? { 'content-type': 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}), ...(opt.h || {}) };
  const r = await fetch(B + path, { method: opt.m || (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  let d = null; const txt = await r.text(); try { d = JSON.parse(txt); } catch { d = txt; }
  return { s: r.status, d, loc: r.headers.get('location') };
}
const me = {};
const key = () => crypto.randomUUID();
const deposit = (who, amount, k = key()) => call(who, '/wallet/deposit', { amount }, { h: { 'idempotency-key': k } });

/* ---------- faux DealPAM : vérifie la signature de chaque requête de Nous Deux ---------- */
const dp = { pays: {}, down: false, tamper: null, calls: 0, badSig: 0 };
async function fakeDealpam(url, opts) {
  dp.calls++;
  if (dp.down) { const e = new Error('timeout'); e.name = 'AbortError'; throw e; }
  const body = JSON.parse(opts.body), h = opts.headers;
  const expected = gw.sign(process.env.DEALPAM_PARTNER_SECRET, 'req', h['x-pgw-partner'], h['x-pgw-timestamp'], h['x-pgw-nonce'], body);
  const res = (status, d) => ({ ok: status < 400, status, json: async () => d });
  if (expected !== h['x-pgw-signature'] || h['x-pgw-partner'] !== 'nousdeux') { dp.badSig++; return res(401, { message: 'Signature refusée' }); }
  const path = url.split('/v1/partner-gateway')[1];
  if (path === '/payments') {
    let p = dp.pays[body.partnerTxnId];
    if (!p) {
      const id = crypto.randomUUID();
      p = dp.pays[body.partnerTxnId] = { gatewayPaymentId: id, partnerTxnId: body.partnerTxnId, orderId: 'NDX-' + id, amount: body.amount, currency: body.currency, status: 'PENDING', redirectUrl: `https://moncash.test/Payment/Redirect?token=tok-${id}`, expiresAt: new Date(Date.now() + 15 * 60000).toISOString(), moncashTransactionId: null, paidAmount: null };
    }
    return res(200, p);
  }
  const p = dp.pays[body.partnerTxnId];
  if (!p) return res(404, { message: 'Paiement inconnu.' });
  if (path === '/payments/status') return res(200, dp.tamper ? dp.tamper(p) : p);
  if (path === '/payments/cancel') { if (p.status === 'PENDING') p.status = 'CANCELLED'; return res(200, p); }
  return res(404, {});
}
// DealPAM nous notifie (webhook signé « evt »)
async function webhook(payment, { secret = process.env.DEALPAM_PARTNER_SECRET, id = crypto.randomUUID(), ts = Date.now() } = {}) {
  const body = { notificationId: id, event: 'payment.updated', payment };
  const nonce = crypto.randomBytes(18).toString('base64url');
  const headers = { 'content-type': 'application/json', 'x-pgw-partner': 'nousdeux', 'x-pgw-timestamp': String(ts), 'x-pgw-nonce': nonce, 'x-pgw-signature': gw.sign(secret, 'evt', 'nousdeux', String(ts), nonce, body) };
  const r = await fetch(B + '/pay/webhook', { method: 'POST', headers, body: JSON.stringify(body) });
  return { s: r.status, d: await r.json(), body, headers };
}
const confirmAtDealpam = (txn, mc = 'MC-' + crypto.randomBytes(4).toString('hex'), paid) => Object.assign(dp.pays[txn], { status: 'SUCCESS', moncashTransactionId: mc, paidAmount: paid ?? dp.pays[txn].amount });
async function fund(who, amount) {
  const r0 = await deposit(who, amount); const p = r0.d.payment;
  assert.ok(p, JSON.stringify(r0.d));
  confirmAtDealpam(p.id);
  const r = await webhook(dp.pays[p.id]);
  assert.equal(r.d.result, 'SUCCESS', JSON.stringify(r.d));
  return p.id;
}
const bal = async who => (await call(who, '/wallet')).d.balances;

before(async () => {
  const { default: api } = await import('../api/index.js');
  gw = await import('../lib/gateway.js'); db = await import('../lib/db.js'); stakesLib = await import('../lib/stakes.js'); walletLib = await import('../lib/wallet.js');
  gw.__setTransport(fakeDealpam);
  srv = http.createServer((req, res) => api(req, res)).listen(0);
  B = `http://localhost:${srv.address().port}/api`;
  for (const [w, p, e] of [['A', 'Richo', 'pa@t.local'], ['B', 'Nadia', 'pb@t.local'], ['C', 'Marc', 'pc@t.local'], ['D', 'Lovah', 'pd@t.local'], ['S', 'Sonia', 'ps@t.local']]) {
    assert.equal((await call(w, '/auth/register', { prenom: p, email: e, password: 'motdepasse1', consent: true })).s, 201);
    me[w] = (await call(w, '/auth/me')).d.user;
  }
  await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' });
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

test('dépôt : fermable par l\'admin, éligibilité, minimum 25 HTG, clé d\'idempotence obligatoire, aucune pièce', async () => {
  const w = (await call('A', '/wallet')).d;
  assert.deepEqual(w.balances, { available: 0, reserved: 0, pending: 0, refundPending: 0 });
  assert.equal(w.features.deposits, true, 'ouvert dès que la passerelle est configurée'); assert.equal(w.depositStatus, 'open');
  await call('ADM', '/admin/settings', { 'finance.depositsEnabled': false });
  assert.equal((await call('A', '/wallet')).d.depositStatus, 'closed'); assert.ok(!('packages' in w) && !JSON.stringify(w).includes('coin'), 'aucune trace de pièces');
  assert.equal((await deposit('A', 500)).d.code, 'DEPOSITS_DISABLED');
  assert.equal((await call('A', '/admin/settings', { 'finance.depositsEnabled': true })).s, 403, 'un joueur ne change pas les réglages');
  assert.equal((await call('ADM', '/admin/settings', { 'finance.depositsEnabled': true, 'finance.minDeposit': 10 })).d.settings['finance.minDeposit'], 25, 'jamais sous 25 HTG');
  assert.equal((await deposit('A', 500)).d.code, 'NOT_ELIGIBLE');
  for (const k of ['A', 'B', 'C', 'D']) { await call(k, '/profile/adult', { confirm: true }); await call(k, '/wallet/profile', { country: 'HT' }); }
  assert.equal((await deposit('A', 24)).d.code, 'MIN_DEPOSIT');
  assert.equal((await deposit('A', 25.5)).d.code, 'BAD_AMOUNT');
  assert.equal((await call('A', '/wallet/deposit', { amount: 100 })).d.code, 'IDEMPOTENCY_REQUIRED');
  for (const p of ['/wallet/coins', '/wallet/convert']) assert.equal((await call('A', p, { pkg: 'p50' })).s, 404, 'fonction des pièces supprimée');
});

test('dépôt : un seul paiement par demande, URL MonCash jamais exposée, lien à usage unique et réservé au propriétaire', async () => {
  const k = key();
  const a = (await deposit('A', 500, k)).d.payment, again = (await deposit('A', 500, k)).d.payment;
  assert.equal(a.id, again.id, 'même clé = même paiement'); assert.equal(a.status, 'PENDING');
  assert.equal((await deposit('A', 500)).d.payment.id, a.id, 'actualisation : le paiement identique encore ouvert est réutilisé');
  assert.ok(!JSON.stringify((await call('A', '/wallet')).d).includes('moncash.test'), 'l\'URL MonCash ne quitte pas le serveur');
  assert.equal(a.payUrl, `/api/pay/go/${a.id}`);
  assert.equal((await call('B', `/pay/go/${a.id}`)).loc, '/wallet?depot=inconnu', 'pas le paiement de B');
  const go = await call('A', `/pay/go/${a.id}`);
  assert.equal(go.s, 302); assert.match(go.loc, /^https:\/\/moncash\.test\/Payment\/Redirect\?token=/);
  assert.equal((await call('A', `/pay/go/${a.id}`)).loc, '/wallet?depot=session', 'lien déjà consommé');
  // une fois le lien consommé, une nouvelle demande crée un autre paiement (jamais le même lien deux fois)
  assert.notEqual((await deposit('A', 500)).d.payment.id, a.id);
  // retour navigateur depuis MonCash : simple redirection, aucun crédit
  const ret = await call('A', '/moncash/return?transactionId=999999');
  assert.equal(ret.loc, '/wallet?depot=retour');
  assert.equal((await bal('A')).available, 0); assert.equal((await bal('A')).pending, 1000, 'en attente, jamais disponible');
});

test('webhook DealPAM : signature, montant, devise, références — crédit unique, doublons et rejeux ignorés', async () => {
  const p = (await call('A', '/wallet')).d.payments.find(x => x.status === 'PENDING');
  // signature fausse ou expirée : refusée, rien ne bouge
  confirmAtDealpam(p.id, 'MC-100');
  assert.equal((await webhook(dp.pays[p.id], { secret: 'x'.repeat(48) })).s, 401);
  assert.equal((await webhook(dp.pays[p.id], { ts: Date.now() - 10 * 60000 })).s, 401);
  assert.equal((await bal('A')).available, 0);
  // vraie notification : crédit
  const ok = await webhook(dp.pays[p.id]);
  assert.equal(ok.d.result, 'SUCCESS'); assert.equal((await bal('A')).available, 500);
  // même notification renvoyée, autre notification du même succès, vérification manuelle, réconciliation : jamais deux fois
  const again = await fetch(B + '/pay/webhook', { method: 'POST', headers: ok.headers, body: JSON.stringify(ok.body) });
  assert.equal((await again.json()).duplicate, true);
  assert.equal((await webhook(dp.pays[p.id])).d.result, 'SUCCESS');
  await call('A', `/wallet/deposit/${p.id}/verify`, {}); await call('ADM', '/admin/reconcile', {});
  assert.equal((await bal('A')).available, 500, '500 HTG une seule fois');
  const { n } = await db.one(`select count(*)::int as n from nous_deux.ledger_txns where kind = 'deposit' and ref = $1`, [p.id]);
  assert.equal(n, 1);
  // la même référence MonCash pour un autre paiement : vérification humaine, aucun crédit
  const p2 = (await deposit('B', 500)).d.payment;
  confirmAtDealpam(p2.id, 'MC-100');
  assert.equal((await webhook(dp.pays[p2.id])).d.result, 'UNDER_REVIEW');
  assert.equal((await bal('B')).available, 0);
  // montant modifié / devise incorrecte : vérification humaine
  const p3 = (await deposit('B', 300)).d.payment;
  confirmAtDealpam(p3.id, 'MC-300', 30);
  assert.equal((await webhook(dp.pays[p3.id])).d.result, 'UNDER_REVIEW');
  const p4 = (await deposit('C', 200)).d.payment;
  confirmAtDealpam(p4.id, 'MC-400'); dp.pays[p4.id].currency = 'USD';
  assert.equal((await webhook(dp.pays[p4.id])).d.result, 'UNDER_REVIEW');
  assert.equal((await bal('B')).available + (await bal('C')).available, 0);
  // réponse DealPAM falsifiée (statut « succès » avec un autre montant) : refusée
  const p5 = (await deposit('C', 250)).d.payment;
  dp.tamper = x => ({ ...x, status: 'SUCCESS', moncashTransactionId: 'MC-FAKE', paidAmount: 2500 });
  assert.equal((await call('C', `/wallet/deposit/${p5.id}/verify`, {})).d.payment.status, 'UNDER_REVIEW');
  dp.tamper = null;
  assert.equal((await bal('C')).available, 0);
  // un autre joueur ne peut ni vérifier ni annuler le paiement de A
  assert.equal((await call('B', `/wallet/deposit/${p.id}/verify`, {})).s, 404);
  const alerts = (await call('ADM', '/admin/fraud')).d.alerts.map(a => a.rule);
  assert.ok(alerts.includes('provider_reference_reused') && alerts.includes('payment_review'));
});

test('expiration automatique, DealPAM indisponible, confirmation tardive acceptée une seule fois', async () => {
  // DealPAM injoignable à la création : aucun paiement exploitable ; la vérification planifiée le passe en échec s'il n'existe pas chez DealPAM
  dp.down = true;
  const r = await deposit('D', 100);
  assert.equal(r.d.code, 'GATEWAY_DOWN');
  dp.down = false;
  const created = await db.one(`select * from nous_deux.payment_transactions where user_id = $1 and status = 'CREATED'`, [me.D.id]);
  delete dp.pays[created.id];
  await db.q('update nous_deux.payment_transactions set created_at = created_at - 300000 where id = $1', [created.id]);
  assert.equal((await call('X', '/cron/payments')).s, 401, 'tâche planifiée protégée');
  await call('X', '/cron/payments', null, { h: { authorization: 'Bearer cron-secret-de-test' } });
  assert.equal((await db.one('select status from nous_deux.payment_transactions where id = $1', [created.id])).status, 'FAILED');
  // paiement jamais payé : à l'échéance, DealPAM répond EXPIRED → expiré tout seul
  const p = (await deposit('D', 150)).d.payment;
  await db.q('update nous_deux.payment_transactions set expires_at = $2, checked_at = null where id = $1', [p.id, Date.now() - 1000]);
  dp.pays[p.id].status = 'EXPIRED';
  await call('X', '/cron/payments', null, { h: { authorization: 'Bearer cron-secret-de-test' } });
  assert.equal((await db.one('select status from nous_deux.payment_transactions where id = $1', [p.id])).status, 'EXPIRED');
  // pas de réponse du tout pendant longtemps : vérification humaine, jamais échec ni crédit automatique
  const q2 = (await deposit('D', 175)).d.payment;
  await db.q('update nous_deux.payment_transactions set expires_at = $2, checked_at = null where id = $1', [q2.id, Date.now() - 40 * 60000]);
  dp.down = true;
  await call('X', '/cron/payments', null, { h: { authorization: 'Bearer cron-secret-de-test' } });
  dp.down = false;
  assert.equal((await db.one('select status from nous_deux.payment_transactions where id = $1', [q2.id])).status, 'UNDER_REVIEW');
  // confirmation tardive : créditée une seule fois, événement « late_confirmation »
  confirmAtDealpam(p.id, 'MC-LATE');
  assert.equal((await webhook(dp.pays[p.id])).d.result, 'SUCCESS');
  assert.equal((await webhook(dp.pays[p.id])).d.result, 'SUCCESS');
  assert.equal((await bal('D')).available, 150);
  const ev = (await call('ADM', `/admin/transactions/${p.id}`)).d.events.map(e => e.reason);
  assert.ok(ev.includes('late_confirmation'), JSON.stringify(ev));
});

test('admin : centre des transactions (recherche, filtres, détail, historique, export), rôles, aucune modification arbitraire', async () => {
  const pay = (await call('A', '/wallet')).d.payments.find(x => x.status === 'SUCCESS');
  const all = (await call('ADM', '/admin/transactions?period=all')).d;
  const row = all.rows.find(r => r.id === pay.id);
  for (const f of ['id', 'dealpamId', 'moncashId', 'userId', 'player', 'amount', 'currency', 'method', 'typeLabel', 'status', 'createdAt', 'initiatedAt', 'confirmedAt', 'expiresAt', 'checkedAt', 'source']) assert.ok(row[f] != null, 'champ ' + f);
  assert.equal((await call('ADM', `/admin/transactions?period=all&q=${row.moncashId}`)).d.rows.length, 1, 'recherche par référence MonCash');
  assert.ok((await call('ADM', `/admin/transactions?period=all&q=${row.dealpamId}`)).d.rows.some(r => r.id === pay.id), 'par référence DealPAM');
  assert.ok((await call('ADM', '/admin/transactions?period=all&q=@' + me.A.pseudo)).d.rows.every(r => r.userId === me.A.id), 'par joueur');
  assert.ok((await call('ADM', '/admin/transactions?period=all&view=intervention')).d.rows.every(r => r.status === 'UNDER_REVIEW' || ['CREATED', 'PENDING', 'PROCESSING'].includes(r.status)));
  assert.ok((await call('ADM', '/admin/transactions?period=all&status=EXPIRED')).d.rows.every(r => r.status === 'EXPIRED'));
  const det = (await call('ADM', `/admin/transactions/${pay.id}`)).d;
  const tos = det.events.map(e => e.to);
  assert.deepEqual(tos.slice(0, 2), ['CREATED', 'PENDING']); assert.equal(tos.at(-1), 'SUCCESS');
  assert.ok(det.attempts.length >= 1 && det.notifications.length >= 1 && det.ledger.length === 2);
  const csv = await call('ADM', '/admin/transactions/export.csv?period=all');
  assert.match(csv.d, /Transaction ID;DealPAM ID;MonCash ID/); assert.ok(csv.d.includes(pay.id)); assert.ok(!csv.d.includes('pa@t.local'), 'pas d\'e-mail dans l\'export');
  // l'événement d'un paiement ne se modifie pas, l'audit non plus
  await db.q(`update nous_deux.payment_events set to_status = 'FAILED' where payment_id = $1`, [pay.id]); await db.q('delete from nous_deux.audit_logs');
  assert.equal((await call('ADM', `/admin/transactions/${pay.id}`)).d.events.at(-1).to, 'SUCCESS');
  assert.ok(Number((await db.one('select count(*)::int as n from nous_deux.audit_logs')).n) > 0);
  // support : consulte, n'exporte pas, ne vérifie pas, ne règle rien
  await call('ADM', '/admin/roles', { user: me.S.id, role: 'support' });
  assert.equal((await call('S', '/admin/transactions?period=all')).s, 200);
  assert.equal((await call('S', '/admin/transactions/export.csv')).s, 403);
  assert.equal((await call('S', `/admin/transactions/${pay.id}/verify`, {})).s, 403);
  assert.equal((await call('S', '/admin/commission', { scope: 'default', ratePct: 1 })).s, 403);
  assert.equal((await call('S', '/admin/wallets/adjust', { user: me.S.id, amount: 1000, reason: 'je me fais un cadeau' })).s, 403);
});

test('mises : solde vérifié côté serveur, conditions acceptées, réservations concurrentes, règlement unique avec commission', async () => {
  // A a 500 HTG ; B et C sont alimentés
  await fund('B', 400); await fund('C', 300);
  const create = (who, stake, extra = {}) => call(who, '/games', { mode: 'tttx', config: { size: 3, k: 3, players: 2, target: 1 }, money: true, stake, acceptStake: stake, acceptTerms: true, ...extra });
  assert.notEqual((await create('A', 10)).d.code, 'STAKES_DISABLED', 'ouvertes dès le déploiement');
  await call('ADM', '/admin/settings', { 'finance.stakesEnabled': false });
  assert.equal((await create('A', 100)).d.code, 'STAKES_DISABLED', 'l\'admin peut couper');
  await call('ADM', '/admin/settings', { 'finance.stakesEnabled': true });
  assert.equal((await create('A', 100, { config: { size: 3, players: 2, bots: 1 } })).d.code, 'NO_BOTS');
  assert.equal((await create('A', 10)).d.code, 'BAD_STAKE');
  assert.equal((await create('A', 100, { acceptTerms: false })).d.code, 'TERMS_REQUIRED');
  assert.equal((await create('D', 5000)).d.code, 'INSUFFICIENT_FUNDS', 'D n\'a pas 5000 HTG');
  assert.equal((await call('D', '/games/mine')).d.games.filter(g => g.status === 'lobby').length, 0, 'aucune partie fantôme');
  const g = (await create('A', 200)).d;
  assert.equal(g.money.stake, 200); assert.equal(g.money.commissionPct, 15); assert.equal(g.money.terms.pot, 400); assert.equal(g.money.terms.netPerWinner, 340);
  const ba = await bal('A'); assert.equal(ba.available, 300); assert.equal(ba.reserved, 200);
  const id = g.game.id;
  // le joueur voit les conditions AVANT d'entrer ; il doit accepter le montant décidé par le serveur
  const peek = (await call('B', `/games/${id}`)).d;
  assert.equal(peek.member, false); assert.equal(peek.money.stake, 200);
  assert.equal((await call('B', `/games/${id}/join`, {})).d.code, 'TERMS_REQUIRED');
  assert.equal((await call('B', `/games/${id}/join`, { acceptStake: 1, acceptTerms: true })).d.code, 'TERMS_REQUIRED', 'montant modifié par le client : refusé');
  assert.equal((await call('D', `/games/${id}/join`, { acceptStake: 200, acceptTerms: true })).d.code, 'INSUFFICIENT_FUNDS');
  // C a 300 HTG : deux réservations simultanées de 200 → une seule passe
  const g2 = (await create('B', 200)).d.game.id;
  const both = await Promise.all([call('C', `/games/${id}/join`, { acceptStake: 200, acceptTerms: true }), call('C', `/games/${g2}/join`, { acceptStake: 200, acceptTerms: true })]);
  assert.deepEqual(both.map(x => x.s).sort(), [200, 409], JSON.stringify(both.map(x => x.d.code || x.d.game?.status)));
  const bc = await bal('C'); assert.equal(bc.available, 100); assert.equal(bc.reserved, 200);
  const cid = both[0].s === 200 ? id : g2, other = cid === id ? g2 : id;
  // annulation d'un salon : remboursement intégral
  const host = other === id ? 'A' : 'B';
  const cancel = await call(host, `/games/${other}/cancel`, {});
  assert.equal(cancel.d.refunded, true, JSON.stringify(cancel.d));
  assert.equal((await bal(host)).reserved, 0);
  // la partie complète démarre ; le résultat vient du moteur serveur
  const v0 = (await call('C', `/games/${cid}`)).d;
  assert.equal(v0.game.status, 'play'); assert.equal(v0.arena.config.timer, 30, 'chrono imposé : un absent ne bloque pas l\'argent');
  const seats = v0.arena.seats, who = s => Object.keys(me).find(k => me[k].id === s);
  const P = [who(seats[0]), who(seats[1])];
  for (const [i, cell] of [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]]) assert.equal((await call(P[i], `/games/${cid}/arena`, { move: { type: 'place', cell } })).s, 200);
  const end = (await call(P[0], `/games/${cid}`)).d;
  assert.equal(end.game.status, 'done'); assert.equal(end.money.settlement.outcome, 'win');
  assert.equal(end.money.settlement.pot, 400); assert.equal(end.money.settlement.commission, 60); assert.equal(end.money.settlement.winners[0].net, 340);
  const winner = P[0], loser = P[1];
  const wb = await bal(winner), lb = await bal(loser);
  assert.equal(wb.reserved, 0); assert.equal(lb.reserved, 0);
  // règlement impossible deux fois (entretien planifié, appel direct)
  await call('X', '/cron/payments', null, { h: { authorization: 'Bearer cron-secret-de-test' } });
  await stakesLib.settle({ id: cid, mode: 'tttx', commissionBp: 1500 }, [me[loser].id], 'jeu');
  assert.deepEqual(await bal(winner), wb); assert.deepEqual(await bal(loser), lb);
  const rev = await db.one(`select balance from nous_deux.wallet_accounts where id = 'platform:revenue'`);
  assert.equal(Number(rev.balance), 6000, 'commission versée une seule fois à la trésorerie');
  assert.equal((await call(P[0], `/games/${cid}/rematch`, {})).d.code, 'STAKE_REMATCH');
});

test('commission historisée, égalité remboursée, solde jamais négatif, vue financière et trésorerie séparées', async () => {
  const future = Date.now() + 3600000;
  assert.equal((await call('ADM', '/admin/commission', { scope: 'default', ratePct: 10, effectiveAt: future, note: 'promotion' })).s, 200);
  assert.equal((await call('ADM', '/admin/commission', { scope: 'game:tttx', ratePct: 12 })).s, 200);
  assert.equal((await call('ADM', '/admin/commission', { scope: 'default', ratePct: 80 })).s, 400);
  const c = (await call('ADM', '/admin/commission')).d;
  assert.equal(c.current.default, 15, 'le taux programmé n\'est pas encore en vigueur'); assert.equal(c.current.games.tttx.stake, 12);
  assert.ok(c.history.some(h => h.note === 'promotion' && !h.active));
  const st = await db.one(`select commission_bp from nous_deux.game_settlements where outcome = 'win' limit 1`);
  assert.equal(st.commission_bp, 1500, 'l\'ancien règlement garde son taux');
  // nouvelle partie : taux du moment (12 %) figé à la création ; égalité → chacun récupère sa mise
  await fund('D', 100); const dBefore = (await bal('D')).available;
  const g = (await call('D', '/games', { mode: 'tttx', config: { size: 3, players: 2 }, money: true, stake: 50, acceptStake: 50, acceptTerms: true })).d;
  assert.equal(g.money.commissionPct, 12);
  const avail = (await bal('A')).available;
  await call('A', `/games/${g.game.id}/join`, { acceptStake: 50, acceptTerms: true });
  const G = { id: g.game.id, mode: 'tttx', commissionBp: 1200 };
  await stakesLib.settle(G, [], 'égalité');
  assert.equal((await bal('A')).available, avail); assert.equal((await bal('D')).available, dBefore);
  assert.equal((await db.one('select outcome from nous_deux.game_settlements where game_id = $1', [g.game.id])).outcome, 'draw');
  // solde jamais négatif, même par une écriture directe
  const { post } = await import('../lib/wallet.js');
  await assert.rejects(post({ kind: 'test', user: me.D.id, idem: 'neg:' + key(), legs: [{ acc: `u:${me.D.id}:cash`, owner: me.D.id, kind: 'cash', cur: 'HTG', amt: -999999 }, { acc: 'platform:test', owner: '', kind: 'test', cur: 'HTG', neg: true, amt: 999999 }] }), /Solde insuffisant/);
  // vue financière : chiffres réels, revenus = commissions (jamais le volume des mises)
  const o = (await call('ADM', '/admin/finance/overview?period=all')).d;
  assert.equal(o.kpis.commissions, 60); assert.ok(o.kpis.stakes >= 400); assert.notEqual(o.kpis.commissions, o.kpis.stakes);
  assert.ok(o.deposits.count >= 5); assert.ok(o.series.length >= 1); assert.equal(o.betting.byGame[0].mode, 'tttx');
  const t = (await call('ADM', '/admin/treasury')).d;
  assert.equal(t.name, 'NOUS DEUX PLATFORM TREASURY'); assert.equal(t.revenue.total, 60);
  assert.equal(t.separation.find(x => x.k === 'revenue').amount, 60);
  assert.ok(t.separation.find(x => x.k === 'players').amount > 0, 'l\'argent des joueurs est compté à part');
  const rec = (await call('ADM', '/admin/reconcile', {})).d;
  assert.equal(rec.ok, true, JSON.stringify(rec));
  assert.match((await call('ADM', '/admin/finance/report.csv?period=all&kind=commissions')).d, /Parties avec mise/);
});

test('Wòch Papye Sizo avec mise : mise débitée puis réservée, gagnant crédité du pot moins la commission, totaux du wallet', async () => {
  await fund('B', 300); await fund('C', 300);
  const before = { B: await bal('B'), C: await bal('C') };
  const g = (await call('B', '/games', { mode: 'rpsx', config: { players: 2, target: 1 }, money: true, stake: 100, acceptStake: 100, acceptTerms: true })).d;
  assert.ok(g.game, JSON.stringify(g));
  const pct = g.money.commissionPct, pot = 200, net = pot - Math.round(pot * pct) / 100;
  assert.equal((await bal('B')).available, before.B.available - 100); assert.equal((await bal('B')).reserved, 100);
  assert.equal((await call('C', `/games/${g.game.id}/join`, { acceptStake: 100, acceptTerms: true })).s, 200);
  const v = (await call('B', `/games/${g.game.id}`)).d;
  assert.equal(v.game.status, 'play');
  const seats = v.arena.seats, who = s => Object.keys(me).find(k => me[k].id === s);
  assert.equal((await call(who(seats[0]), `/games/${g.game.id}/arena`, { move: { type: 'pick', choice: 'rock' } })).s, 200);
  assert.equal((await call(who(seats[1]), `/games/${g.game.id}/arena`, { move: { type: 'pick', choice: 'scissors' } })).s, 200);
  const end = (await call('B', `/games/${g.game.id}`)).d;
  assert.equal(end.game.status, 'done'); assert.equal(end.money.settlement.outcome, 'win');
  const W = who(seats[0]), L = who(seats[1]);
  assert.equal((await bal(W)).available, before[W].available - 100 + net, 'gagnant crédité automatiquement');
  assert.equal((await bal(L)).available, before[L].available - 100, 'perdant débité de sa mise');
  const t = (await call(W, '/wallet')).d.totals;
  assert.ok(t.won >= net && t.staked >= 100 && t.commission > 0, JSON.stringify(t));
});

test('classements : mes stats, onglets général / par jeu / semaine / mois / tournois / mes championnats / historique', async () => {
  for (const tab of ['general', 'game', 'week', 'month', 'tournaments', 'mine', 'history']) {
    const r = await call('B', `/leaderboards?tab=${tab}`);
    assert.equal(r.s, 200, tab + ' ' + JSON.stringify(r.d));
    assert.ok(r.d.me && typeof r.d.me.played === 'number', tab);
  }
  const g = (await call('B', '/leaderboards?tab=general')).d;
  assert.ok(g.players.length >= 2 && g.players[0].points >= g.players[1].points);
  const w = g.players.find(p => p.wins > 0); assert.equal(w.points, w.wins * 3 + w.draws);
  assert.ok((await call('B', '/leaderboards?tab=game')).d.perGame.some(x => x.id === 'rpsx'));
  assert.ok((await call('B', '/leaderboards?tab=game&mode=rpsx')).d.players.length >= 1);
  const h = (await call('B', '/leaderboards?tab=history')).d.history;
  assert.ok(h.length >= 1 && ['win', 'loss', 'draw'].includes(h[0].outcome));
});

test('retrait : minimum 100 HTG, jamais plus que le solde, 75 % des dépôts à jouer, puis paiement manuel avec ID MonCash', async () => {
  // S : 1 000 HTG déposés, rien joué
  await call('S', '/profile/adult', { confirm: true }); await call('S', '/wallet/profile', { country: 'HT' });
  await fund('S', 1000);
  let w = (await call('S', '/wallet')).d;
  assert.equal(w.features.withdrawals, true);
  assert.deepEqual([w.wager.required, w.wager.played, w.wager.remaining, w.wager.ok], [750, 0, 750, false]);
  assert.match((await call('S', '/wallet/withdraw', { amount: 50, phone: '37001234' })).d.error, /Minimum de retrait : 100/);
  assert.match((await call('S', '/wallet/withdraw', { amount: 5000, phone: '37001234' })).d.error, /plus que ton solde disponible/);
  assert.match((await call('S', '/wallet/withdraw', { amount: 200, phone: '37001234' })).d.error, /mise encore 750 HTG/);
  // S joue 750 HTG (mises réglées)
  const g0 = await db.one(`select id from nous_deux.games where id not in (select game_id from nous_deux.game_stakes where user_id = $1) limit 1`, [me.S.id]);
  await db.q(`insert into nous_deux.game_stakes (game_id, user_id, amount, status, reserve_txn, accepted_terms, created_at, updated_at) values ($1, $2, 75000, 'SETTLED', 'tx_test_wager', '{}'::jsonb, $3, $3)`, [g0.id, me.S.id, Date.now()]);
  w = (await call('S', '/wallet')).d;
  assert.equal(w.wager.ok, true, JSON.stringify(w.wager));
  const req = await call('S', '/wallet/withdraw', { amount: 300, phone: '37001234' });
  assert.equal(req.s, 200, JSON.stringify(req.d));
  w = (await call('S', '/wallet')).d;
  assert.equal(w.balances.available, 700); assert.equal(w.balances.reserved, 300, 'montant réservé dès la demande');
  const id = req.d.id || w.withdrawals[0].id;
  // l'admin ne peut pas marquer payé sans approuver, ni sans ID MonCash
  assert.equal((await call('ADM', `/admin/payouts/${id}/pay`, { moncashTxn: '1234567' })).s, 409);
  assert.equal((await call('ADM', `/admin/payouts/${id}/approve`, {})).s, 200);
  assert.equal((await call('ADM', `/admin/payouts/${id}/pay`, {})).s, 400);
  assert.equal((await call('ADM', `/admin/payouts/${id}/pay`, { moncashTxn: '9876543210' })).s, 200);
  w = (await call('S', '/wallet')).d;
  assert.equal(w.balances.reserved, 0); assert.equal(w.balances.available, 700);
  assert.equal(w.withdrawals[0].status, 'PAID'); assert.equal(w.withdrawals[0].provider_txn, '9876543210', 'le joueur voit l\'ID MonCash');
  // un refus rend le montant, avec le motif
  const r2 = await call('S', '/wallet/withdraw', { amount: 100, phone: '37001234' });
  const id2 = r2.d.id || (await call('S', '/wallet')).d.withdrawals[0].id;
  assert.equal((await call('ADM', `/admin/payouts/${id2}/reject`, {})).s, 400, 'motif obligatoire');
  assert.equal((await call('ADM', `/admin/payouts/${id2}/reject`, { reason: 'Numéro incorrect' })).s, 200);
  w = (await call('S', '/wallet')).d;
  assert.equal(w.balances.available, 700); assert.equal(w.withdrawals[0].status, 'REJECTED');
  // un même ID MonCash ne peut pas servir deux fois
  const r3 = await call('S', '/wallet/withdraw', { amount: 100, phone: '37001234' });
  const id3 = r3.d.id || (await call('S', '/wallet')).d.withdrawals[0].id;
  await call('ADM', `/admin/payouts/${id3}/approve`, {});
  assert.equal((await call('ADM', `/admin/payouts/${id3}/pay`, { moncashTxn: '9876543210' })).s, 409);
});

test('retrait des récompenses de parrainage : indépendant du wagering des dépôts, mais pas les retraits mixtes', async () => {
  assert.equal((await call('R', '/auth/register', { prenom: 'Récompense', email: 'referral-withdraw@test.local', password: 'motdepasse1', consent: true })).s, 201);
  me.R = (await call('R', '/auth/me')).d.user;
  await call('R', '/profile/adult', { confirm: true });
  await call('R', '/wallet/profile', { country: 'HT' });
  await fund('R', 100);
  await walletLib.post({
    kind: 'test_referral_reward',
    user: me.R.id,
    ref: 'referral-withdraw-test',
    memo: 'Récompense de parrainage de test',
    idem: 'test-referral-reward:' + me.R.id,
    by: me.R.id,
    legs: [
      { ...walletLib.acc(me.R.id, 'referral_cash'), amt: 20000 },
      { ...walletLib.plat('referral_reserve'), amt: -20000 },
    ],
  });
  let w = (await call('R', '/wallet')).d;
  assert.deepEqual([w.wager.required, w.wager.played, w.wager.remaining, w.wager.ok], [75, 0, 75, false]);
  const request = await call('R', '/wallet/withdraw', { amount: 100, phone: '37001234' });
  assert.equal(request.s, 200, JSON.stringify(request.d));
  const payout = await db.one('select referral_amount, amount from nous_deux.payout_requests where id = $1', [request.d.id]);
  assert.equal(Number(payout.referral_amount), 10000);
  assert.equal(Number(payout.amount), 10000);
  assert.equal((await call('ADM', `/admin/payouts/${request.d.id}/approve`, {})).s, 200);
  assert.equal((await call('ADM', `/admin/payouts/${request.d.id}/pay`, { moncashTxn: 'REFERRAL-REWARD-001' })).s, 200);
  w = (await call('R', '/wallet')).d;
  assert.equal(w.balances.available, 200);
  assert.equal(w.wager.ok, false, 'le dépôt reste soumis à la règle des 75 %');
  const mixed = await call('R', '/wallet/withdraw', { amount: 150, phone: '37001234' });
  assert.equal(mixed.s, 403);
  assert.equal(mixed.d.code, 'WAGER_REQUIRED');
  assert.match(mixed.d.error, /mise encore 75 HTG/);
});

test('commission par jeu : 10 % réglés pour un jeu, 15 % par défaut pour les autres, calcul en centimes', async () => {
  const commission = await import('../lib/commission.js');
  await call('ADM', '/admin/commission', { scope: 'game:rpsx', ratePct: 10 });
  assert.equal(await commission.commissionBp({ mode: 'rpsx', competition: 'stake' }), 1000);
  assert.equal(await commission.commissionBp({ mode: 'dames', competition: 'stake' }), 1500);
  // pot 333,33 HTG à 10 % : 33,33 HTG (arrondi au centime inférieur, jamais au détriment du joueur)
  assert.equal(commission.commissionOf(33333, 1000), 3333);
  assert.equal(commission.commissionOf(20000, 1500), 3000);
});

test('inviter un ami avec mise : chaque jeu à mise accepte une partie à deux, l\'ami voit la mise et doit miser pour entrer', async () => {
  await call('ADM', '/admin/settings', { 'finance.stakesEnabled': true });
  await fund('A', 2000); await fund('B', 2000);
  const t = (await call('A', '/stakes/terms?mode=domino&players=2&stake=50')).d;
  assert.equal(t.open, true); assert.ok(t.games.includes('domino')); assert.equal(t.terms.pot, 100);
  // exactement ce qu'envoie la fenêtre « Inviter à jouer » en mode « Avec mise »
  for (const mode of t.games) {
    const r = await call('A', '/games', { mode, config: { players: 2, bots: 0 }, money: true, stake: 25, acceptStake: 25, acceptTerms: true });
    assert.equal(r.s, 201, mode + ' : ' + JSON.stringify(r.d));
    assert.equal(r.d.money.stake, 25);
    await call('A', `/games/${r.d.game.id}/cancel`, {});
  }
  const g = (await call('A', '/games', { mode: 'domino', config: { players: 2, bots: 0 }, money: true, stake: 50, acceptStake: 50, acceptTerms: true })).d.game.id;
  assert.equal((await call('A', `/games/${g}/invite-user`, { pseudo: me.B.pseudo })).s, 200);
  const inv = (await call('B', '/invites')).d.invites.find(i => i.gameId === g);
  assert.equal(inv.stake, 50, 'l\'invitation annonce la mise');
  await call('B', `/invites/${inv.id}/accept`, {});
  // l'ami n'entre pas sans miser, et la partie ne démarre pas tant que tout le monde n'a pas misé
  assert.equal((await call('B', `/games/${g}/join`, {})).d.code, 'TERMS_REQUIRED');
  assert.equal((await call('A', `/games/${g}/start`, {})).s, 409);
  const before = (await call('B', '/wallet/balance')).d.balances.available;
  assert.equal((await call('B', `/games/${g}/join`, { acceptStake: 50, acceptTerms: true })).s, 200);
  assert.equal((await call('B', '/wallet/balance')).d.balances.available, before - 50);
});

test('parties avec mise activées dès le déploiement (une seule fois), puis seul l\'admin décide ; 18 ans et pays réglés sur place', async () => {
  const { settings } = await import('../lib/settings.js');
  const { MIGRATIONS_SQL } = await import('../lib/schema.js');
  // la migration a posé le marqueur et allumé les mises, sans action de l'admin
  assert.ok(await db.one(`select 1 from nous_deux.settings where key = '_once.stakes_on_202612'`));
  assert.equal((await db.one(`select value from nous_deux.settings where key = 'finance.stakesEnabled'`)).value, true);
  // l'admin coupe : un redémarrage (migrations rejouées) ne rallume pas
  await call('ADM', '/admin/settings', { 'finance.stakesEnabled': false });
  await (await db.db()).exec(MIGRATIONS_SQL);
  assert.equal((await db.one(`select value from nous_deux.settings where key = 'finance.stakesEnabled'`)).value, false);
  await call('ADM', '/admin/settings', { 'finance.stakesEnabled': true });
  await new Promise(r => setTimeout(r, 5100)); // cache des réglages
  assert.equal((await settings())['finance.stakesEnabled'], true);
  // nouveau joueur : l'écran de mise lui dit quoi régler, il le règle sans quitter l'écran
  assert.equal((await call('Z', '/auth/register', { prenom: 'Zoé', email: 'pz@t.local', password: 'motdepasse1', consent: true })).s, 201);
  let t = (await call('Z', '/stakes/terms?mode=domino&players=2&stake=50')).d;
  assert.equal(t.open, true);
  if (!t.eligibility.ok) {
    if (!t.country) assert.equal((await call('Z', '/wallet/profile', { country: 'HT' })).s, 200);
    if (t.eligibility.why.some(w => /18 ans/.test(w))) assert.equal((await call('Z', '/profile/adult', { confirm: true })).s, 200);
    t = (await call('Z', '/stakes/terms?mode=domino&players=2&stake=50')).d;
  }
  assert.equal(t.eligibility.ok, true, JSON.stringify(t.eligibility));
});

test('règles des mises : annuler sans adversaire rembourse, une fois les deux mises posées pas de retour, abandon = l\'autre gagne, salon expiré rendu', async () => {
  await fund('A', 1000); await fund('B', 1000); await fund('C', 1000);
  const mk = (who, extra = {}) => call(who, '/games', { mode: 'rpsx', config: { players: 2, target: 3, bots: 0 }, money: true, stake: 100, acceptStake: 100, acceptTerms: true, ...extra });
  // 1. je mise, personne ne vient, j'annule : mise rendue en entier
  let a0 = (await bal('A')).available;
  let g = (await mk('A')).d.game.id;
  assert.equal((await bal('A')).available, a0 - 100);
  assert.equal((await call('A', `/games/${g}/cancel`, {})).d.refunded, true);
  assert.equal((await bal('A')).available, a0, 'mise rendue');
  // 2. salon à plusieurs : dès qu'un autre a misé, ni annulation ni sortie
  const big = (await call('A', '/games', { mode: 'rpsx', config: { players: 3, target: 3, bots: 0 }, money: true, stake: 100, acceptStake: 100, acceptTerms: true })).d.game.id;
  assert.equal((await call('B', `/games/${big}/join`, { acceptStake: 100, acceptTerms: true })).s, 200);
  assert.equal((await call('A', `/games/${big}/cancel`, {})).d.code, 'STAKES_LOCKED');
  assert.equal((await call('B', `/games/${big}/leave`, {})).d.code, 'STAKES_LOCKED');
  // 3. jamais complété : au bout de 2 h, tout le monde est remboursé automatiquement
  a0 = (await bal('A')).available; const b0 = (await bal('B')).available;
  await db.q('update nous_deux.games set created_at = created_at - 7300000 where id = $1', [big]);
  await new Promise(r => setTimeout(r, 61000)); // l'entretien passe au plus une fois par minute
  await call('C', '/wallet/balance');
  assert.equal((await call('A', `/games/${big}`)).d.game.status, 'done');
  assert.equal((await bal('A')).available, a0 + 100); assert.equal((await bal('B')).available, b0 + 100);
  // 4. les deux ont misé : la partie démarre, celui qui abandonne perd, l'autre gagne automatiquement
  g = (await mk('A')).d.game.id;
  assert.equal((await call('B', `/games/${g}/join`, { acceptStake: 100, acceptTerms: true })).s, 200);
  assert.equal((await call('A', `/games/${g}`)).d.game.status, 'play');
  assert.equal((await call('A', `/games/${g}/cancel`, {})).s, 409, 'plus d\'annulation une fois lancée');
  a0 = (await bal('A')).available; const b1 = (await bal('B')).available;
  assert.equal((await call('B', `/games/${g}/arena`, { move: { type: 'resign' } })).s, 200);
  const end = (await call('A', `/games/${g}`)).d;
  assert.equal(end.game.status, 'done'); assert.equal(end.money.settlement.outcome, 'win');
  assert.equal((await bal('A')).available, a0 + end.money.terms.netPerWinner, 'gagnant par abandon payé');
  assert.equal((await bal('B')).available, b1, 'celui qui abandonne perd sa mise');
});
