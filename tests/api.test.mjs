// Tests automatiques de l'API : sécurité, règles du jeu et rôles.
// Lancer : npm test  (base Postgres en mémoire, aucun email envoyé, rien ne touche la vraie base)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

delete process.env.DATABASE_URL;
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'ANTHROPIC_API_KEY', 'VERCEL']) delete process.env[k];
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'MotDePasseAdmin2026';

let srv, B;
const jar = {};
async function call(who, path, body, opt = {}) {
  const headers = { ...(body ? { 'content-type': opt.ct || 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}), ...(opt.h || {}) };
  const r = await fetch(B + path, { method: opt.m || (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  let d = null; try { d = await r.json(); } catch { /* vide */ }
  return { s: r.status, d };
}

before(async () => {
  const { default: api } = await import('../api/index.js');
  srv = http.createServer((req, res) => api(req, res)).listen(0);
  B = `http://localhost:${srv.address().port}/api`;
  for (const [w, p, e] of [['A', 'Richo', 'a@test.local'], ['B', 'Sarah', 'b@test.local'], ['C', 'Intrus', 'c@test.local']])
    assert.equal((await call(w, '/auth/register', { prenom: p, email: e, password: 'motdepasse1', consent: true })).s, 201);
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

test('sans session, on ne peut rien créer', async () => assert.equal((await call('X', '/games', { mode: 'sync', qs: [0] })).s, 401));
test('CSRF : requête non-JSON refusée', async () => assert.equal((await call('A', '/games', { mode: 'sync', qs: [0] }, { ct: 'text/plain' })).s, 415));
test('CSRF : autre site refusé', async () => assert.equal((await call('A', '/games', { mode: 'sync', qs: [0] }, { h: { origin: 'https://evil.example' } })).s, 403));
test('jeton de session falsifié refusé', async () => { jar.F = 'nd_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.faux'; assert.equal((await call('F', '/auth/me')).d.user, null); });
test('mot de passe jamais renvoyé', async () => { const { d } = await call('A', '/auth/me'); assert.ok(!('hash' in d.user)); });
test('inscription avec l\'email admin refusée', async () => assert.equal((await call('X', '/auth/register', { prenom: 'X', email: 'admin@test.local', password: 'motdepasse1', consent: true })).s, 409));
test('un joueur n\'a pas accès à l\'admin', async () => assert.equal((await call('A', '/admin/overview')).s, 403));
test('l\'admin se connecte avec ses identifiants dédiés', async () => {
  assert.equal((await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'mauvais' })).s, 401);
  assert.equal((await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' })).d.user.role, 'admin');
  assert.equal((await call('ADM', '/admin/overview')).s, 200);
});
test('jeu inconnu et questions en double refusés', async () => {
  assert.equal((await call('A', '/games', { mode: 'hack', qs: [0] })).s, 400);
  assert.equal((await call('A', '/games', { mode: 'sync', qs: [0, 0] })).s, 400);
});

test('partie : réponses cachées, uniques et valides', async () => {
  const id = (await call('A', '/games', { mode: 'fid', qs: [0, 1] })).d.game.id;
  await call('B', `/games/${id}/join`, {}); await call('A', `/games/${id}/start`, {});
  await call('A', `/games/${id}/answer`, { i: 0, value: 3 });
  assert.deepEqual((await call('B', `/games/${id}`)).d.players.map(p => p.ans), [{}, {}], 'la réponse de l\'autre reste cachée');
  assert.equal((await call('A', `/games/${id}/answer`, { i: 0, value: 1 })).s, 409, 'impossible de changer sa réponse');
  assert.equal((await call('A', `/games/${id}/answer`, { i: 1, value: 99 })).s, 400, 'réponse hors liste');
  assert.equal((await call('C', `/games/${id}/answer`, { i: 1, value: 0 })).s, 403, 'non-membre');
  assert.equal((await call('ADM', `/games/${id}/join`, {})).d.players.length, 2, 'l\'admin observe sans devenir joueur');
});

test('25 questions : mot secret protégé et tours respectés', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  assert.equal((await call('C', `/games/${id}/join`, {})).s, 409, 'pas de 3e joueur');
  await call('A', `/games/${id}/start`, {});
  assert.equal((await call('B', `/games/${id}/secret`, { word: 'x' })).s, 403, 'seul le créateur choisit le mot');
  await call('A', `/games/${id}/secret`, { word: 'girafe' });
  const v = (await call('B', `/games/${id}`)).d;
  assert.equal(v.q25.secret, null); assert.ok(!JSON.stringify(v).includes('girafe'), 'mot jamais envoyé au devineur');
  assert.ok(!JSON.stringify((await call('C', `/games/${id}`)).d).includes('girafe'), 'ni aux non-membres');
  const m = (await call('B', `/games/${id}/ask`, { text: 'Vivant ?' })).d.q25.moves[0];
  assert.equal((await call('B', `/games/${id}/ask`, { text: 'Encore ?' })).s, 409, 'attendre la réponse');
  assert.equal((await call('B', `/games/${id}/reply`, { moveId: m.id, answer: 'oui' })).s, 403, 'le devineur ne répond pas');
  await call('A', `/games/${id}/reply`, { moveId: m.id, answer: 'oui' });
  const end = (await call('B', `/games/${id}/ask`, { text: 'Girafes', guess: true })).d;
  assert.equal(end.game.status, 'done'); assert.equal(end.q25.result, 'guesser');
  const r = (await call('B', `/games/${id}/rematch`, {})).d;
  assert.equal((await call('A', `/games/${r.id}`)).d.game.hostName, 'Sarah', 'revanche : rôles inversés');
});

test('mes parties : lancées et reçues, avec l\'invitant', async () => {
  const { d } = await call('B', '/games/mine');
  assert.ok(d.games.some(g => !g.mine && g.hostName === 'Richo'), 'invitation reçue de Richo');
  assert.ok(d.games.some(g => g.mine), 'partie lancée par Sarah (revanche)');
});
test('aperçu public d\'une invitation sans secret', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  const { d } = await call('X', `/games/${id}/preview`);
  assert.equal(d.hostName, 'Richo'); assert.ok(!('secret' in d) && !('players' in d && Array.isArray(d.players)));
});
test('un inconnu ne peut pas bloquer le compte de quelqu\'un', async () => {
  for (let k = 0; k < 8; k++) await call('Z', '/auth/login', { email: 'b@test.local', password: 'faux' }, { h: { 'x-forwarded-for': '9.9.9.' + k } });
  assert.equal((await call('B2', '/auth/login', { email: 'b@test.local', password: 'motdepasse1' })).s, 200);
});
test('/api/health ne publie pas de détail d\'erreur', async () => assert.ok(!('error' in (await call('X', '/health')).d)));
