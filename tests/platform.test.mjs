// Plateforme multijoueur : Arena (Morpion, Domino), tournois, wallet et MonCash, administration.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

delete process.env.DATABASE_URL;
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'VERCEL']) delete process.env[k];
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'MotDePasseAdmin2026';

let srv, B;
const jar = {};
async function call(who, path, body, opt = {}) {
  const headers = { ...(body ? { 'content-type': 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}) };
  const r = await fetch(B + path, { method: opt.m || (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  let d = null; try { d = await r.json(); } catch { /* vide */ }
  return { s: r.status, d };
}
const me = {};
before(async () => {
  const { default: api } = await import('../api/index.js');
  srv = http.createServer((req, res) => api(req, res)).listen(0);
  B = `http://localhost:${srv.address().port}/api`;
  for (const [w, p, e] of [['A', 'Richo', 'a@t.local'], ['B', 'Nadia', 'b@t.local'], ['C', 'Marc', 'c@t.local'], ['D', 'Lovah', 'd@t.local']]) {
    assert.equal((await call(w, '/auth/register', { prenom: p, email: e, password: 'motdepasse1', consent: true })).s, 201);
    me[w] = (await call(w, '/auth/me')).d.user;
  }
  await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' });
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

/* ---------------- Arena ---------------- */
test('Morpion Arena à 3 : configuration, départ quand c\'est complet, coups, tour, résultats', async () => {
  const c = await call('A', '/games', { mode: 'tttx', config: { size: 5, k: 4, players: 3 } });
  assert.equal(c.s, 201); const id = c.d.game.id;
  assert.equal(c.d.arena.pending, true); assert.match(c.d.arena.label, /5×5 · aligner 4 · 3 joueurs/);
  assert.equal((await call('A', '/games', { mode: 'tttx', config: { size: 3, players: 6 } })).s, 400, '3×3 trop petit pour 6');
  await call('B', `/games/${id}/join`, {});
  const j = await call('C', `/games/${id}/join`, {});
  assert.equal(j.d.game.status, 'play', 'départ automatique quand les 3 places sont prises');
  let v = (await call('A', `/games/${id}`)).d.arena;
  assert.equal(v.seats.length, 3); assert.equal(v.turn, 0); assert.deepEqual(v.symbols, ['X', 'O', '△']);
  assert.equal((await call('B', `/games/${id}/arena`, { move: { type: 'place', cell: 0 } })).s, 400, 'pas son tour');
  const order = v.seats.map(s => Object.keys(me).find(k => me[k].id === s));
  // le premier aligne 4 sur la première ligne, les autres jouent ailleurs
  const plan = [[0, 0], [1, 10], [2, 20], [0, 1], [1, 11], [2, 21], [0, 2], [1, 12], [2, 22], [0, 3]];
  for (const [seat, cell] of plan) { const r = await call(order[seat], `/games/${id}/arena`, { move: { type: 'place', cell } }); assert.equal(r.s, 200, JSON.stringify(r.d)); }
  const end = (await call('A', `/games/${id}`)).d;
  assert.equal(end.game.status, 'done'); assert.deepEqual(end.arena.winner, { seat: 0 });
  const res = (await call(order[0], '/me/results')).d;
  assert.ok(res.byMode.some(x => x.mode === 'tttx' && x.win === 1));
});

test('entraînement contre l\'IA : la partie démarre seule et le robot répond', async () => {
  const c = await call('D', '/games', { mode: 'tttx', config: { size: 3, bots: 1 } });
  assert.equal(c.d.game.status, 'play'); assert.equal(c.d.arena.seats[1], 'bot:1'); assert.match(c.d.arena.names['bot:1'], /Robo/);
  const r = await call('D', `/games/${c.d.game.id}/arena`, { move: { type: 'place', cell: 4 } });
  assert.equal(r.s, 200); assert.equal(r.d.arena.cells.filter(x => x != null).length, 2, 'le robot a joué');
});

test('Domino Arena : les mains des adversaires ne quittent jamais le serveur', async () => {
  const c = await call('A', '/games', { mode: 'domino', config: { players: 2 } });
  const id = c.d.game.id; await call('B', `/games/${id}/join`, {});
  const a = (await call('A', `/games/${id}`)).d, b = (await call('B', `/games/${id}`)).d;
  assert.equal(a.arena.hand.length, 7); assert.equal(b.arena.hand.length, 7);
  // aucun champ ne porte les mains des autres pendant la manche
  assert.ok(!('hands' in b.arena) && !b.arena.allHands && !b.arena.reveal, 'pas de mains adverses');
  for (const t of a.arena.hand) assert.ok(!b.arena.hand.some(x => x[0] === t[0] && x[1] === t[1]), 'mains disjointes');
  const opener = a.arena.turn === a.arena.me ? a : b, waiting = opener === a ? b : a;
  assert.equal(waiting.arena.lead, null, 'la pièce d\'ouverture reste cachée aux autres');
  assert.ok(!('state' in b.game), 'l\'état brut n\'est jamais envoyé');
  assert.ok((await call('ADM', `/games/${id}`)).d.arena.allHands, 'l\'admin voit toutes les mains');
  // le joueur qui ouvre doit poser la pièce imposée
  const who = opener === a ? 'A' : 'B';
  const lead = opener.arena.lead; const r = await call(who, `/games/${id}/arena`, { move: { type: 'play', tile: lead } });
  assert.equal(r.s, 200); assert.equal(r.d.arena.chain.length, 1);
  assert.equal((await call(who, `/games/${id}/arena`, { move: { type: 'play', tile: [9, 9] } })).s, 400);
});

/* ---------------- Wallet et MonCash (faux MonCash, jamais le vrai) ---------------- */
const fake = { payments: {}, next: 9000 }; // orderId → { cost, message, transaction_id }
async function fakeMoncash(url, opts) {
  const body = opts.body && opts.body.startsWith('{') ? JSON.parse(opts.body) : {};
  const ok = d => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });
  if (url.endsWith('/oauth/token')) return ok({ access_token: 'tok' });
  if (url.endsWith('/v1/CreatePayment')) { fake.payments[body.orderId] = { reference: body.orderId, cost: body.amount, message: 'pending', transaction_id: String(fake.next++) }; return ok({ payment_token: { token: 'pt_' + body.orderId } }); }
  if (url.endsWith('/v1/RetrieveOrderPayment')) { const p = fake.payments[body.orderId]; return p ? ok({ payment: p }) : { ok: false, status: 404, text: async () => '' }; }
  if (url.endsWith('/v1/RetrieveTransactionPayment')) { const p = Object.values(fake.payments).find(x => x.transaction_id === body.transactionId) || fake.foreign?.[body.transactionId]; return p ? ok({ payment: p }) : { ok: false, status: 404, text: async () => '' }; }
  return { ok: false, status: 500, text: async () => 'inconnu' };
}

test('wallet : dépôts fermés par défaut, éligibilité, crédit seulement après confirmation MonCash, jamais deux fois', async () => {
  process.env.MONCASH_CLIENT_ID = 'test-id'; process.env.MONCASH_CLIENT_SECRET = 'test-secret';
  (await import('../lib/moncash.js')).__setTransport(fakeMoncash);
  let w = (await call('A', '/wallet')).d;
  assert.equal(w.balances.cash, 0); assert.equal(w.features.deposits, false); assert.equal(w.features.withdrawals, false); assert.equal(w.features.coinsToCash, false);
  assert.equal((await call('A', '/wallet/deposit', { amount: 500 })).d.code, 'DEPOSITS_DISABLED');
  assert.equal((await call('ADM', '/admin/settings', { 'finance.depositsEnabled': true })).s, 200);
  assert.equal((await call('A', '/wallet/deposit', { amount: 500 })).d.code, 'NOT_ELIGIBLE', 'âge et pays requis');
  await call('A', '/profile/adult', { confirm: true }); await call('A', '/wallet/profile', { country: 'HT' });
  assert.equal((await call('A', '/wallet/deposit', { amount: 10 })).s, 400, 'minimum 25 HTG');
  const d = (await call('A', '/wallet/deposit', { amount: 500 })).d;
  assert.match(d.redirectUrl, /Payment\/Redirect\?token=pt_NDW-/); assert.match(d.id, /^NDW-/);
  // retour navigateur falsifié / paiement pas encore payé : rien n'est crédité
  assert.equal((await call('A', `/wallet/deposit/${d.id}/verify`, {})).d.status, 'PENDING');
  const fakeReturn = await fetch(B + '/moncash/return?transactionId=123456', { redirect: 'manual' });
  assert.equal(fakeReturn.status, 302); assert.match(fakeReturn.headers.get('location'), /depot=(inconnu|attente)/);
  assert.equal((await call('A', '/wallet')).d.balances.cash, 0);
  assert.equal((await call('A', '/wallet')).d.balances.cash_pending, 50000, 'montant en attente affiché');
  // MonCash confirme : crédit atomique, puis idempotence (retour + vérification + réconciliation)
  fake.payments[d.id].message = 'successful';
  const back = await fetch(B + `/moncash/return?transactionId=${fake.payments[d.id].transaction_id}`, { redirect: 'manual' });
  assert.match(back.headers.get('location'), /depot=ok/);
  assert.equal((await call('A', `/wallet/deposit/${d.id}/verify`, {})).d.changed, false, 'déjà crédité');
  await call('ADM', '/admin/moncash/reconcile', {});
  w = (await call('A', '/wallet')).d;
  assert.equal(w.balances.cash, 50000, '500 HTG une seule fois'); assert.equal(w.history[0].kind, 'deposit');
  // un autre joueur ne peut pas vérifier le paiement de A
  assert.equal((await call('B', `/wallet/deposit/${d.id}/verify`, {})).s, 404);
  // montant payé inférieur : mis en revue, pas de crédit
  await call('B', '/profile/adult', { confirm: true }); await call('B', '/wallet/profile', { country: 'HT' });
  const d2 = (await call('B', '/wallet/deposit', { amount: 1000 })).d;
  Object.assign(fake.payments[d2.id], { message: 'successful', cost: 100 });
  assert.equal((await call('B', `/wallet/deposit/${d2.id}/verify`, {})).d.status, 'REVIEW');
  assert.equal((await call('B', '/wallet')).d.balances.cash, 0);
  // paiement d'une autre application sur le compte marchand partagé : refusé
  fake.foreign = { 7777: { reference: 'sub-123', cost: 500, message: 'successful', transaction_id: '7777' } };
  assert.match((await fetch(B + '/moncash/return?transactionId=7777', { redirect: 'manual' })).headers.get('location'), /depot=inconnu/);
});

test('wallet : pièces achetées avec le solde, conversion et retraits désactivés, registre équilibré et immuable', async () => {
  const pk = (await call('A', '/wallet')).d.packages[0];
  const r = await call('A', '/wallet/coins', { pkg: pk.id });
  assert.equal(r.s, 200); assert.equal(r.d.coins, pk.coins);
  const w = (await call('A', '/wallet')).d;
  assert.equal(w.balances.cash, 50000 - pk.htg * 100); assert.equal(w.balances.coins_bought, pk.coins);
  assert.equal((await call('C', '/wallet/coins', { pkg: pk.id })).d.code, 'INSUFFICIENT_FUNDS', 'pas de solde, pas de pièces');
  assert.equal((await call('A', '/wallet/convert', { coins: 1000 })).d.code, 'CONVERSION_DISABLED');
  assert.equal((await call('A', '/wallet/withdraw', { amount: 100, phone: '50937000000' })).d.code, 'WITHDRAWALS_DISABLED');
  const rec = (await call('ADM', '/admin/moncash/reconcile', {})).d;
  assert.equal(rec.ok, true, JSON.stringify(rec)); assert.ok(rec.balanced.every(x => x.total === 0), 'somme de tous les comptes = 0 par devise');
  const { q, one } = await import('../lib/db.js');
  await q('update nous_deux.ledger_entries set amount = amount * 10'); await q('delete from nous_deux.ledger_txns');
  assert.ok(Number((await one('select count(*)::int as n from nous_deux.ledger_txns')).n) >= 2, 'le registre ne se modifie ni ne s\'efface');
});
