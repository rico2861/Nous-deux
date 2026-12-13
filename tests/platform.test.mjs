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
