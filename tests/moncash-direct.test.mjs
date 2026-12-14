// Mode « MonCash direct » (modèle PeguyTBN) : Nous Deux crée le paiement avec son compte marchand,
// MonCash renvoie le client sur la page de retour de DealPAM, qui nous appelle (signé) pour confirmer.
// Un faux MonCash répond ; rien ne part sur le réseau.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

delete process.env.DATABASE_URL;
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'VERCEL', 'DEALPAM_GATEWAY_URL', 'DEALPAM_PARTNER_ID', 'DEALPAM_PARTNER_SECRET', 'MONCASH_INDEPENDENT_CHECK']) delete process.env[k];
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'MotDePasseAdmin2026';
process.env.MONCASH_CLIENT_ID = 'id-de-test';
process.env.MONCASH_CLIENT_SECRET = 'secret-de-test';
process.env.DEALPAM_PAYMENT_CONFIRM_SECRET = 'c'.repeat(48);

let srv, B, mc;
const jar = {};
async function call(who, path, body, opt = {}) {
  const headers = { ...(body ? { 'content-type': 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}), ...(opt.h || {}) };
  const r = await fetch(B + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d };
}
// faux MonCash : paiements par orderId ; une transaction « payée » est enregistrée à la main
const M = { byOrder: {}, byTxn: {} };
async function fakeMoncash(url, opts) {
  const res = (status, d) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
  if (url.endsWith('/oauth/token')) return res(200, { access_token: 'tok', expires_in: 59 });
  const body = JSON.parse(opts.body);
  if (url.endsWith('/v1/CreatePayment')) { M.byOrder[body.orderId] = { amount: body.amount }; return res(202, { payment_token: { token: 'pt-' + body.orderId } }); }
  if (url.endsWith('/v1/RetrieveTransactionPayment')) return M.byTxn[body.transactionId] ? res(200, { payment: M.byTxn[body.transactionId] }) : res(404, {});
  if (url.endsWith('/v1/RetrieveOrderPayment')) { const t = Object.values(M.byTxn).find(p => p.reference === body.orderId); return t ? res(200, { payment: t }) : res(404, {}); }
  return res(404, {});
}
const pay = (orderId, cost, txn = String(1e9 + Math.floor(Math.random() * 1e8))) => { M.byTxn[txn] = { reference: orderId, transaction_id: txn, cost, message: 'successful', payer: '50937001234' }; return txn; };
// DealPAM appelle exactement comme pour PeguyTBN : corps compact, HMAC du corps brut
async function confirm(transactionId, secret = process.env.DEALPAM_PAYMENT_CONFIRM_SECRET) {
  const raw = JSON.stringify({ transactionId });
  const r = await fetch(B + '/payments/external/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cross-Signature': crypto.createHmac('sha256', secret).update(raw).digest('hex') }, body: raw });
  return { s: r.status, d: await r.json() };
}

before(async () => {
  const { default: api } = await import('../api/index.js');
  mc = await import('../lib/moncash.js');
  mc.__setTransport(fakeMoncash);
  srv = http.createServer((req, res) => api(req, res)).listen(0);
  B = `http://localhost:${srv.address().port}/api`;
  assert.equal((await call('A', '/auth/register', { prenom: 'Richo', email: 'md@t.local', password: 'motdepasse1', consent: true })).s, 201);
  await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' });
  await call('ADM', '/admin/settings', { 'finance.depositsEnabled': true });
  await call('A', '/profile/adult', { confirm: true }); await call('A', '/wallet/profile', { country: 'HT' });
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

test('MonCash direct : dépôt créé avec notre compte, confirmé par DealPAM, crédité une seule fois', async () => {
  const w = (await call('A', '/wallet')).d;
  assert.equal(w.features.deposits, true, 'le bouton Déposer est actif dès que MonCash est configuré');
  const p = (await call('A', '/wallet/deposit', { amount: 250 }, { h: { 'idempotency-key': crypto.randomUUID() } })).d.payment;
  assert.equal(p.status, 'PENDING');
  assert.ok(M.byOrder[p.id], 'orderId MonCash = notre référence NDW-…');
  // retour non payé : inconnu chez MonCash
  assert.equal((await confirm('123456789')).s, 404);
  assert.equal((await call('A', '/wallet')).d.balances.available, 0, 'rien tant que MonCash n\'a pas encaissé');
  const txn = pay(p.id, 250);
  // signature fausse ou absente : refusée, aucun crédit
  assert.equal((await confirm(txn, 'x'.repeat(48))).s, 401);
  const r0 = await fetch(B + '/payments/external/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transactionId: txn }) });
  assert.equal(r0.status, 401);
  const ok = await confirm(txn);
  assert.equal(ok.s, 200); assert.equal(ok.d.status, 'success'); assert.equal(ok.d.appName, 'Nous Deux'); assert.equal(ok.d.amountHtg, 250);
  assert.match(ok.d.redirectUrl, /\/wallet\?pay=NDW-/);
  // la même URL de retour rejouée : jamais un second crédit
  assert.equal((await confirm(txn)).d.status, 'success');
  assert.equal((await call('A', '/wallet')).d.balances.available, 250);
});

test('MonCash direct : montant payé différent → vérification humaine, aucun crédit', async () => {
  const p = (await call('A', '/wallet/deposit', { amount: 300 }, { h: { 'idempotency-key': crypto.randomUUID() } })).d.payment;
  const r = await confirm(pay(p.id, 30));
  assert.equal(r.d.status, 'failed');
  const w = (await call('A', '/wallet')).d;
  assert.equal(w.payments.find(x => x.id === p.id).status, 'UNDER_REVIEW');
  assert.equal(w.balances.available, 250);
});

test('MonCash direct : sans retour DealPAM, l\'ouverture du wallet suffit à créditer (vérification par orderId)', async () => {
  const p = (await call('A', '/wallet/deposit', { amount: 100 }, { h: { 'idempotency-key': crypto.randomUUID() } })).d.payment;
  pay(p.id, 100);
  await new Promise(r => setTimeout(r, 3100)); // anti-rafale de la revérification
  assert.equal((await call('A', '/wallet')).d.balances.available, 350);
});

test('retour MonCash dans le navigateur : crédit vérifié puis wallet ; transaction d\'une autre application renvoyée vers sa page', async () => {
  process.env.MONCASH_FORWARD_URL = 'https://dealpam.example';
  const p = (await call('A', '/wallet/deposit', { amount: 75 }, { h: { 'idempotency-key': crypto.randomUUID() } })).d.payment;
  const txn = pay(p.id, 75);
  const r = await fetch(B + '/moncash/return?transactionId=' + txn, { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/wallet?pay=' + p.id);
  const b = (await call('A', '/wallet/balance')).d;
  assert.equal(b.balances.available, 425); assert.equal(b.pending, false);
  const other = await fetch(B + '/moncash/return?transactionId=55555555', { redirect: 'manual' });
  assert.equal(other.headers.get('location'), 'https://dealpam.example/?transactionId=55555555', 'paiement DealPAM : renvoyé chez DealPAM');
  assert.equal((await fetch(B + '/moncash/return?transactionId=' + txn, { redirect: 'manual' })).headers.get('location'), '/wallet?pay=' + p.id, 'rejouer l\'URL : aucun second crédit');
  assert.equal((await call('A', '/wallet/balance')).d.balances.available, 425);
});
