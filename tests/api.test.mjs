// Tests automatiques de l'API : sécurité, règles du jeu et rôles.
// Lancer : npm test  (base Postgres en mémoire, aucun email envoyé, rien ne touche la vraie base)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

delete process.env.DATABASE_URL;
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'VERCEL']) delete process.env[k];
process.env.DEBUG_API_ERRORS = '1';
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
  const db = await import('../lib/db.js');
  srv = http.createServer((req, res) => api(req, res)).listen(0);
  B = `http://localhost:${srv.address().port}/api`;
  for (const [w, p, e] of [['A', 'Richo', 'a@test.local'], ['B', 'Sarah', 'b@test.local'], ['C', 'Intrus', 'c@test.local']]) {
    const result = await call(w, '/auth/register', { prenom: p, email: e, password: 'motdepasse1', consent: true });
    if (result.s !== 201) {
      const errors = await db.all('select message, stack, route from nous_deux.error_logs order by at desc limit 5').catch(() => []);
      console.error('REGISTER_DEBUG', JSON.stringify({ result, errors }));
    }
    assert.equal(result.s, 201, JSON.stringify(result.d));
  }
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
test('jeu inconnu refusé ; questions générées par le serveur, uniques, jamais revues', async () => {
  assert.equal((await call('A', '/games', { mode: 'hack' })).s, 400);
  const seen = new Set();
  for (let k = 0; k < 6; k++) {
    const g = (await call('A', '/games', { mode: 'tot' })).d.game;
    assert.equal(g.qs.length, 11, 'Ceci ou cela : 10 manches + la finale');
    g.qs.forEach((it, k) => { assert.ok(typeof it === 'object' && it.q && it.o.length === (k === 10 ? 3 : 2), 'question complète'); assert.ok(!seen.has(it.q), 'jamais la même question deux fois : ' + it.q); seen.add(it.q); });
  }
  const q36 = (await call('A', '/games', { mode: 'q36' })).d.game;
  assert.equal(q36.qs.length, 36); assert.ok(q36.qs[0].tag.startsWith('Porte 1'), 'les 36 questions gardent leur ordre, porte par porte');
  assert.ok(q36.qs[35].tag.startsWith('Porte 6'));
});

test('partie en direct : réponses cachées, uniques et valides', async () => {
  const id = (await call('A', '/games', { mode: 'fid', maxPlayers: 2 })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await act('A', 'ready'); const r = (await act('B', 'ready')).d;
  await new Promise(ok => setTimeout(ok, Math.max(0, r.live.opened_at - r.serverNow) + 60));
  assert.equal((await call('A', `/games/${id}/answer`, { i: 0, value: 1 })).s, 409, 'l\'ancienne route est fermée pour une partie en direct');
  assert.equal((await act('A', 'answer', { round: 0, choice: 99, predict: 0 })).s, 400, 'réponse hors liste');
  assert.equal((await act('A', 'answer', { round: 0, choice: 1, predict: 2 })).s, 200);
  assert.equal((await act('A', 'answer', { round: 0, choice: 0, predict: 2 })).s, 409, 'impossible de changer sa réponse');
  const vb = (await call('B', `/games/${id}`)).d;
  assert.equal(JSON.stringify(vb).includes('"predict":2'), false, 'la réponse de l\'autre reste cachée');
  assert.equal((await act('C', 'answer', { round: 0, choice: 1, predict: 0 })).s, 403, 'non-membre');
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

test('25 questions : mode rapide, catégorie annoncée, indice payant écrit par celui qui connaît le mot', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('B', `/games/${id}/join`, {}); await call('A', `/games/${id}/start`, {});
  await call('A', `/games/${id}/secret`, { word: 'mangue', quick: true, cat: 'Nourriture' });
  let v = (await call('B', `/games/${id}`)).d.q25;
  assert.equal(v.max, 10); assert.equal(v.cat, 'Nourriture'); assert.equal(v.used, 0);
  assert.equal((await call('A', `/games/${id}/clue`, { text: 'jaune' })).s, 409, 'pas d\'indice sans demande');
  v = (await call('B', `/games/${id}/clue`, {})).d.q25;
  assert.equal(v.used, 3, 'l\'indice coûte 3 questions');
  assert.equal((await call('B', `/games/${id}/clue`, {})).s, 409, 'un seul indice');
  assert.equal((await call('A', `/games/${id}/clue`, { text: 'une mangue bien mûre' })).s, 400, 'l\'indice ne contient pas le mot');
  v = (await call('A', `/games/${id}/clue`, { text: 'Un fruit jaune et sucré' })).d.q25;
  assert.equal(v.hint.text, 'Un fruit jaune et sucré');
  for (let k = 0; k < 7; k++) { const m = (await call('B', `/games/${id}/ask`, { text: 'Question ' + k })).d.q25.moves.at(-1); await call('A', `/games/${id}/reply`, { moveId: m.id, answer: 'non' }); }
  const end = (await call('B', `/games/${id}`)).d;
  assert.equal(end.game.status, 'done', '10 questions (dont 3 pour l\'indice) : partie finie'); assert.equal(end.q25.result, 'chooser');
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

test('pseudo unique et identifiant pour chaque compte', async () => {
  const me = (await call('A', '/auth/me')).d.user;
  assert.match(me.id, /^u_/); assert.match(me.pseudo, /^[a-z0-9_.]{3,20}$/);
  const b0 = (await call('B', '/auth/me')).d.user.pseudo;
  assert.equal((await call('B', '/profile', { prenom: 'Sarah', pseudo: me.pseudo }, { m: 'PATCH' })).s, 403, 'le pseudo ne se modifie pas');
  assert.equal((await call('B', '/profile', { prenom: 'Sarah', pseudo: 'sarah.love' }, { m: 'PATCH' })).s, 403, 'le pseudo ne se modifie pas');
  const ok = await call('B', '/profile', { prenom: 'Sarah', pseudo: '@' + b0 }, { m: 'PATCH' });
  assert.equal(ok.s, 200, 'renvoyer son propre pseudo reste accepté'); assert.equal(ok.d.user.pseudo, b0);
  assert.equal((await call('B', '/profile', { prenom: 'Sarah' }, { m: 'PATCH' })).d.user.pseudo, b0, 'les autres informations restent modifiables');
});

test('jeux 18+ : confirmation de majorité exigée par le serveur', async () => {
  assert.equal((await call('C', '/games', { mode: 'flirt', qs: [0] })).d.code, 'adult_required');
  await call('A', '/profile/adult', { confirm: true });
  const id = (await call('A', '/games', { mode: 'flirt', qs: [0] })).d.game.id;
  assert.equal((await call('C', `/games/${id}/join`, {})).d.code, 'adult_required', 'rejoindre aussi');
  assert.equal((await call('C', `/games/${id}`)).d.code, 'adult_required', 'et voir la partie');
});

test('photos : vraies images seulement, privées, notées par l\'autre, supprimables par leur auteur', async () => {
  const id = (await call('A', '/games', { mode: 'photo', maxPlayers: 2 })).d.game.id;
  const j = (await call('B', `/games/${id}/join`, {})).d; // complet : la partie démarre seule
  assert.equal(j.game.status, 'play', 'départ automatique'); assert.equal(j.live.game, 'photo'); assert.ok(j.game.qs[0].q.startsWith('Montre-moi'));
  const [pa, pb] = j.live.players;
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await act('A', 'ready'); const r = (await act('B', 'ready')).d;
  await new Promise(ok => setTimeout(ok, Math.max(0, r.live.opened_at - r.serverNow) + 60));
  assert.equal((await act('A', 'answer', { round: 0, media: 'm_faux', trusted: true })).s, 400, 'impossible de déclarer une photo sans l\'envoyer');
  const fake = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>'.repeat(20)).toString('base64');
  assert.equal((await call('A', `/games/${id}/photo`, { data: fake })).s, 400, 'faux fichier refusé');
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 1)]).toString('base64');
  await call('A', `/games/${id}/photo`, { data: png, caption: 'Ma vue' });
  assert.equal((await call('A', `/games/${id}/photo`, { data: png })).s, 409, 'une seule photo par défi');
  let d = (await call('B', `/games/${id}/photo`, { data: png })).d;
  await new Promise(ok => setTimeout(ok, Math.max(0, d.live.opened_at - d.serverNow) + 60));
  d = (await call('B', `/games/${id}`)).d;
  assert.equal(d.live.step, 1, 'à vous de noter');
  const mid = d.live.pub.photos[pa].media;
  assert.ok(mid.startsWith('m_')); assert.equal(d.live.pub.photos[pb], undefined, 'on ne se note pas soi-même');
  await act('A', 'answer', { round: 0, step: 1, stars: 3 });
  const rv = (await act('B', 'answer', { round: 0, step: 1, stars: 5 })).d.live;
  assert.equal(rv.phase, 'reveal'); assert.deepEqual(rv.results[0].per, { [pa]: 120, [pb]: 80 }, '20 pour la photo + 20 par étoile');
  assert.equal((await call('C', `/media/${mid}`)).s, 403, 'un inconnu ne voit pas la photo');
  assert.equal((await call('B', `/media/${mid}/delete`, {})).s, 403, 'on ne supprime pas la photo d\'un autre');
  assert.equal((await call('A', `/media/${mid}/delete`, {})).s, 200);
  assert.equal((await call('B', `/media/${mid}`)).s, 410, 'photo supprimée');
});

test('rafraîchissement léger quand rien n\'a changé', async () => {
  const id = (await call('A', '/games', { mode: 'sync', qs: [0] })).d.game.id;
  const v = (await call('A', `/games/${id}`)).d.game.updatedAt;
  assert.equal((await call('A', `/games/${id}?v=${v}`)).d.same, true);
});

test('invitation par pseudo, jeu choisi ensuite par l\'invité', async () => {
  const sarah = (await call('B', '/auth/me')).d.user;
  const found = (await call('A', '/users/search?q=' + sarah.pseudo.slice(0, 5))).d.users;
  assert.ok(found.some(x => x.pseudo === sarah.pseudo) && found.every(x => !('email' in x) && !('id' in x)), 'recherche sans email ni identifiant');
  const id = (await call('A', '/games', { mode: 'open' })).d.game.id;
  assert.equal((await call('A', `/games/${id}/start`, {})).s, 409, 'pas de lancement sans jeu');
  assert.equal((await call('A', `/games/${id}/invite-user`, { pseudo: '@' + sarah.pseudo })).s, 200);
  const inv = (await call('B', '/invites')).d.invites.find(i => i.gameId === id);
  assert.ok(inv && inv.fromPrenom === 'Richo');
  assert.equal((await call('C', `/invites/${inv.id}/accept`, {})).s, 404, 'on ne peut pas accepter l\'invitation d\'un autre');
  assert.equal((await call('B', `/invites/${inv.id}/accept`, {})).d.gameId, id);
  await call('B', `/games/${id}/join`, {});
  assert.equal((await call('C', `/games/${id}/choose`, { mode: 'sync' })).s, 403, 'un non-membre ne choisit pas');
  const ch = (await call('B', `/games/${id}/choose`, { mode: 'sync' })).d.game;
  assert.equal(ch.mode, 'sync', 'l\'invitée choisit le jeu');
  assert.equal(ch.status, 'play', 'tout le monde est là : la partie démarre seule');
  assert.equal((await call('A', `/games/${id}/choose`, { mode: 'fid' })).s, 409, 'une seule fois');
});

test('admin : fiche complète d\'un utilisateur et test du stockage', async () => {
  const sarah = (await call('B', '/auth/me')).d.user;
  assert.equal((await call('A', `/admin/users/${sarah.id}`)).s, 403);
  const d = (await call('ADM', `/admin/users/${sarah.id}`)).d;
  assert.ok(d.games.length > 0 && Array.isArray(d.invites));
  const st = (await call('ADM', '/admin/storage-test', {})).d;
  assert.ok(st.upload && st.read && st.delete && st.simulated, 'test du stockage (simulé sans R2)');
});

test('admin : bannir un compte coupe ses sessions et la connexion', async () => {
  for (const [w, e] of [['D', 'd@test.local']]) await call(w, '/auth/register', { prenom: 'Dylan', email: e, password: 'motdepasse1', consent: true });
  const d = (await call('D', '/auth/me')).d.user;
  assert.equal((await call('A', `/admin/users/${d.id}/ban`, { reason: 'test' })).s, 403, 'un joueur ne bannit pas');
  assert.equal((await call('ADM', `/admin/users/${d.id}/ban`, { reason: 'Comportement abusif' })).s, 200);
  assert.equal((await call('D', '/auth/me')).d.user, null, 'session coupée');
  assert.equal((await call('D2', '/auth/login', { email: 'd@test.local', password: 'motdepasse1' })).d.code, 'banned', 'connexion refusée');
  assert.equal((await call('A', '/users/search?q=' + d.pseudo)).d.users.length, 0, 'invisible dans la recherche');
  const adm = (await call('ADM', '/auth/me')).d.user;
  assert.equal((await call('ADM', `/admin/users/${adm.id}/ban`, {})).s, 400, 'l\'admin ne peut pas être banni');
  assert.equal((await call('ADM', `/admin/users/${d.id}/unban`, {})).s, 200);
  assert.equal((await call('D3', '/auth/login', { email: 'd@test.local', password: 'motdepasse1' })).s, 200, 'réactivé');
});

test('admin : page d\'une partie avec participants et échanges', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('B', `/games/${id}/join`, {}); await call('A', `/games/${id}/start`, {}); await call('A', `/games/${id}/secret`, { word: 'lune' });
  await call('B', `/games/${id}/ask`, { text: 'Dans le ciel ?' });
  assert.equal((await call('A', `/admin/games/${id}`)).s, 403, 'réservé à l\'admin');
  const d = (await call('ADM', `/admin/games/${id}`)).d;
  assert.equal(d.pl.length, 2); assert.ok(d.pl.every(p => p.pseudo && p.email)); assert.equal(d.moves[0].text, 'Dans le ciel ?'); assert.equal(d.g.secret, 'lune');
});

test('25 questions : laisser l\'autre choisir le mot, ou le reprendre', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('B', `/games/${id}/join`, {}); await call('A', `/games/${id}/start`, {});
  assert.equal((await call('B', `/games/${id}/secret`, { word: 'chat' })).s, 403, 'B ne fait pas deviner');
  assert.equal((await call('A', `/games/${id}/setter`, {})).s, 200, 'A passe la main');
  assert.equal((await call('A', `/games/${id}/secret`, { word: 'lune' })).s, 403);
  assert.equal((await call('A', `/games/${id}/setter`, { me: true })).s, 200, 'A reprend');
  assert.equal((await call('B', `/games/${id}/setter`, { me: true })).s, 200, 'B prend le rôle');
  const v = (await call('B', `/games/${id}/secret`, { word: 'girafe' })).d;
  assert.equal(v.q25.secret, 'girafe');
  assert.equal((await call('A', `/games/${id}`)).d.q25.secret, null, 'A ne voit pas le mot');
  assert.equal((await call('B', `/games/${id}/setter`, { me: false })).s, 409, 'plus de changement après le mot');
  assert.equal((await call('A', `/games/${id}/ask`, { text: 'Un animal ?' })).s, 200, 'A devine maintenant');
});

test('notifications : invitation reçue, lue = effacée ; liste de mes joueurs', async () => {
  const me = id => call(id, '/auth/me').then(r => r.d.user);
  const b = await me('B');
  await call('B', '/notifications/read', { all: true });
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('A', `/games/${id}/invite-user`, { pseudo: b.pseudo });
  let n = (await call('B', '/notifications')).d.notifications;
  assert.equal(n[0].kind, 'invite'); assert.equal(n[0].gameId, id);
  assert.equal((await call('A', '/notifications/read', { id: n[0].id })).s, 200);
  assert.equal((await call('B', '/notifications')).d.notifications.length, n.length, 'A ne peut pas lire les notifications de B');
  await call('B', '/notifications/read', { id: n[0].id });
  assert.equal((await call('B', '/notifications')).d.notifications.filter(x => x.id === n[0].id).length, 0, 'lue = effacée');
  const inv = (await call('B', '/invites')).d.invites.find(i => i.gameId === id);
  await call('B', `/invites/${inv.id}/accept`, {});
  assert.ok((await call('A', '/notifications')).d.notifications.some(x => x.kind === 'accepted' && x.gameId === id), 'l\'hôte est prévenu');
  const pl = (await call('A', '/players')).d.players;
  assert.ok(pl.some(p => p.pseudo === b.pseudo && p.games >= 1), 'B est dans mes joueurs');
  assert.equal((await call('X', '/players')).s, 401);
});

test('push : clé publique et validation des abonnements', async () => {
  const k = (await call('X', '/push/key')).d;
  assert.ok('key' in k);
  assert.equal((await call('X', '/push/subscribe', { subscription: {} })).s, 401, 'connexion obligatoire');
  const bad = { endpoint: 'https://evil.example.com/x', keys: { p256dh: 'BAAA', auth: 'AAAA' } };
  assert.equal((await call('A', '/push/subscribe', { subscription: bad })).s, 400, 'service push inconnu refusé');
  assert.equal((await call('A', '/push/subscribe', { subscription: { endpoint: 'http://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'B', auth: 'A' } } })).s, 400, 'http refusé');
  const ok = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
  assert.equal((await call('A', '/push/subscribe', { subscription: ok })).s, 200);
  assert.equal((await call('A', '/push/unsubscribe', { endpoint: ok.endpoint })).s, 200);
});

test('trouver un partenaire : partie publique, places limitées, recommandations', async () => {
  for (const [w, e, n] of [['P1', 'p1@test.local', 'Paul'], ['P2', 'p2@test.local', 'Nina'], ['P3', 'p3@test.local', 'Léo']]) await call(w, '/auth/register', { prenom: n, email: e, password: 'motdepasse1', consent: true });
  const g = (await call('P1', '/games', { mode: 'sync', qs: [0, 1, 2], public: true, maxPlayers: 2 })).d.game;
  await call('P1', `/games/${g.id}/settings`, { custom: true }); // questions écrites par les joueurs : on peut terminer à la main
  assert.equal(g.isPublic, true); assert.equal(g.maxPlayers, 2);
  let lb = (await call('P2', '/lobby')).d;
  const it = lb.open.find(x => x.id === g.id);
  assert.ok(it, 'visible dans le salon'); assert.equal(it.host.prenom, 'Paul'); assert.equal(it.players, 1); assert.equal(it.max, 2);
  assert.equal(it.host.email, undefined, 'pas d\'email exposé');
  assert.ok((await call('P1', '/lobby')).d.mine.some(x => x.id === g.id), 'l\'hôte voit sa partie à part');
  assert.equal((await call('P2', `/games/${g.id}/join`, {})).s, 200);
  assert.ok((await call('P1', '/notifications')).d.notifications.some(n => n.kind === 'joined'), 'l\'hôte est prévenu');
  assert.equal((await call('P1', `/games/${g.id}`)).d.game.status, 'play', 'complet : la partie démarre seule');
  const late = await call('P3', `/games/${g.id}/join`, {});
  assert.equal(late.s, 409); assert.equal(late.d.code, 'started', 'personne d\'autre ne peut entrer');
  assert.ok(!(await call('P3', '/lobby')).d.open.some(x => x.id === g.id), 'disparaît du salon');
  // 3 places : on attend la 3e personne avant de commencer
  const g3 = (await call('P1', '/games', { mode: 'sync', qs: [0, 1], public: true, maxPlayers: 3 })).d.game;
  assert.equal((await call('P2', `/games/${g3.id}/settings`, { maxPlayers: 2 })).s, 403, 'seul l\'hôte règle les places');
  await call('P2', `/games/${g3.id}/join`, {});
  assert.equal((await call('P1', `/games/${g3.id}`)).d.game.status, 'lobby', '2/3 : on attend');
  await call('P3', `/games/${g3.id}/join`, {});
  assert.equal((await call('P1', `/games/${g3.id}`)).d.game.status, 'play', '3/3 : c\'est parti');
  assert.equal((await call('P1', `/games/${g.id}/turn`, { action: 'end' })).d.game.status, 'done');
  const done = await call('X', `/games/${g.id}/join`, {});
  assert.equal(done.s, 401);
  await call('P4', '/auth/register', { prenom: 'Zoé', email: 'p4@test.local', password: 'motdepasse1', consent: true });
  const r = await call('P4', `/games/${g.id}/join`, {});
  assert.equal(r.d.code, 'finished', 'partie terminée : message clair');
  assert.equal((await call('P4', `/games/${g.id}/preview`)).d.status, 'done');
  // partie privée : jamais dans le salon
  const priv = (await call('P1', '/games', { mode: 'sync', qs: [0, 1] })).d.game;
  assert.ok(!(await call('P2', '/lobby')).d.open.some(x => x.id === priv.id));
});

test('Action ou vérité coquin en direct : réservé aux adultes, limite secrète, idées et défis au palier de la partie', async () => {
  await call('A', '/profile/adult', { confirm: true }); await call('B', '/profile/adult', { confirm: true });
  const id = (await call('A', '/games', { mode: 'avhot', maxPlayers: 2 })).d.game.id;
  assert.equal((await call('C', `/games/${id}/join`, {})).d.code, 'adult_required', 'sans confirmation d\'âge, impossible de rejoindre');
  const j = (await call('B', `/games/${id}/join`, {})).d;
  assert.equal(j.live.game, 'avhot'); assert.equal(j.game.qs.length, 6); assert.equal(j.duel, undefined);
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  assert.equal((await act('A', 'ready', {})).s, 400, 'limite obligatoire');
  await act('A', 'ready', { level: 'intime' });
  const r = (await act('B', 'ready', { level: 'audacieux' })).d;
  assert.equal(JSON.stringify(r).includes('"levels"'), false, 'les limites restent secrètes');
  assert.equal(r.live.myLevel, 2); assert.equal(r.live.canLower, true); assert.equal(r.live.pub.tier, 0, 'on commence doux');
  const lw = (await act('B', 'lower')).d.live;
  assert.equal(lw.canLower, false, 'baisser une fois ramène la partie au palier doux');
  assert.equal((await act('C', 'lower')).s, 403, 'un inconnu ne peut rien changer');
});

test('questions écrites par les joueurs : réponses cachées puis révélation', async () => {
  const id = (await call('A', '/games', { mode: 'tot' })).d.game.id;
  assert.equal((await call('A', `/games/${id}/settings`, { custom: true })).d.game.custom, true);
  await call('B', `/games/${id}/join`, {});
  let d = (await call('A', `/games/${id}`)).d;
  const names = { [d.players[0].id]: 'A', [d.players[1].id]: 'B' }, K = names[d.duel.rounds[0].asker], T = K === 'A' ? 'B' : 'A';
  assert.equal((await call(K, `/games/${id}/turn`, { action: 'prompt', text: 'Plage ou montagne ?', options: ['Plage'] })).s, 400, 'au moins 2 réponses');
  await call(K, `/games/${id}/turn`, { action: 'prompt', text: 'Plage ou montagne ?', options: ['Plage', 'Montagne'] });
  await call(K, `/games/${id}/turn`, { action: 'answer', option: 0 });
  d = (await call(T, `/games/${id}`)).d;
  assert.deepEqual(d.duel.rounds[0].answers, {}, 'réponse de l\'autre cachée');
  d = (await call(T, `/games/${id}/turn`, { action: 'answer', option: 0 })).d;
  assert.equal(d.duel.rounds[0].status, 'done'); assert.equal(d.duel.matched, 1, 'match !');
  assert.equal(d.duel.rounds.length, 2, 'question suivante');
  const r = await call('A', '/games', { mode: 'riddle' });
  assert.equal((await call('A', `/games/${r.d.game.id}/settings`, { custom: true })).s, 400, 'pas pour les énigmes');
});

test('25 questions : « tu chauffes » et score entre vous', async () => {
  const id = (await call('A', '/games', { mode: 'q25' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  assert.equal((await call('A', `/games/${id}`)).d.game.status, 'play', 'départ automatique');
  await call('A', `/games/${id}/secret`, { word: 'soleil' });
  const mv = (await call('B', `/games/${id}/ask`, { text: 'Est-ce chaud ?' })).d.q25.moves[0];
  assert.equal((await call('A', `/games/${id}/reply`, { moveId: mv.id, answer: 'chaud' })).s, 200);
  await call('B', `/games/${id}/ask`, { text: 'soleil', guess: true });
  const v = (await call('A', `/games/${id}`)).d.q25;
  assert.equal(v.result, 'guesser'); assert.ok(v.series.find(s => s.name === 'Sarah').wins >= 1);
});

test('jeux classiques : morpion, tour par tour, victoire, manche suivante, triche refusée', async () => {
  const id = (await call('A', '/games', { mode: 'ttt', maxPlayers: 5 })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  assert.equal((await call('C', `/games/${id}/join`, {})).s, 409, 'deux joueurs seulement');
  let d = (await call('A', `/games/${id}`)).d;
  assert.equal(d.game.status, 'play'); assert.equal(d.board.turn, 0);
  const P = d.players[0].id === (await call('A', '/auth/me')).d.user.id ? ['A', 'B'] : ['B', 'A'];
  assert.equal((await call(P[1], `/games/${id}/move`, { cell: 0 })).s, 400, 'pas son tour');
  for (const [w, c] of [[0, 0], [1, 3], [0, 1], [1, 4]]) await call(P[w], `/games/${id}/move`, { cell: c });
  assert.equal((await call(P[0], `/games/${id}/move`, { cell: 3 })).s, 400, 'case déjà prise');
  d = (await call(P[0], `/games/${id}/move`, { cell: 2 })).d;
  assert.equal(d.board.winner, 0); assert.deepEqual(d.board.scores, [1, 0]);
  d = (await call(P[1], `/games/${id}/move`, { action: 'next' })).d;
  assert.equal(d.board.round, 2); assert.equal(d.board.turn, 1, 'l\'autre commence'); assert.deepEqual(d.board.scores, [1, 0]);
});

test('pendu : mot caché pour celui qui devine ; pierre-feuille-ciseaux : choix secret', async () => {
  const id = (await call('A', '/games', { mode: 'hang' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  let d = (await call('A', `/games/${id}`)).d;
  const P = d.players[0].id === (await call('A', '/auth/me')).d.user.id ? ['A', 'B'] : ['B', 'A'];
  await call(P[0], `/games/${id}/move`, { action: 'word', word: 'Mangue' });
  d = (await call(P[1], `/games/${id}`)).d;
  assert.equal(d.board.word, null, 'mot caché'); assert.equal(d.board.mask, '______');
  d = (await call(P[1], `/games/${id}/move`, { letter: 'a' })).d;
  assert.equal(d.board.mask, '_A____');
  d = (await call(P[1], `/games/${id}/move`, { guess: 'mangue' })).d;
  assert.equal(d.board.winner, 1); assert.equal(d.board.word, 'Mangue', 'révélé à la fin');
  // pierre-feuille-ciseaux passe par le moteur en direct
  const r = (await call('A', '/games', { mode: 'rps' })).d.game.id;
  const jr = (await call('B', `/games/${r}/join`, {})).d;
  assert.equal(jr.live.game, 'rps'); assert.equal(jr.game.qs.length, 15);
  assert.equal((await call('A', `/games/${r}/move`, { pick: 'pierre' })).s, 409, 'l\'ancienne route ne contourne pas le moteur');
  const act = (w, type, payload) => call(w, `/games/${r}/action`, { action_id: crypto.randomUUID(), type, payload });
  await act('A', 'ready'); const go = (await act('B', 'ready')).d;
  await new Promise(ok => setTimeout(ok, go.live.opened_at - go.serverNow + 50));
  await act('A', 'answer', { round: 0, choice: 0 });
  assert.equal(JSON.stringify((await call('B', `/games/${r}`)).d.live.results), '[]', 'choix de l\'autre caché');
  d = (await act('B', 'answer', { round: 0, choice: 1 })).d;
  assert.equal(d.live.results[0].win, d.live.players[1], 'la feuille bat la pierre');
  assert.equal((await call('A', '/games', { mode: 'emoji' })).s, 400, 'jeu retiré');
});

test('pseudos : initiales + 5 chiffres, jamais attribués deux fois', async () => {
  await call('PS1', '/auth/register', { prenom: 'Richo Brézault', email: 'ps1@test.local', password: 'motdepasse1', consent: true });
  const u = (await call('PS1', '/auth/me')).d.user;
  assert.match(u.pseudo, /^rb\d{5}$/, 'rb + 5 chiffres : ' + u.pseudo);
  // le pseudo est définitif
  assert.equal((await call('PS1', '/profile', { prenom: 'Richo', pseudo: 'richo.b' }, { m: 'PATCH' })).s, 403);
  assert.equal((await call('PS1', '/auth/me')).d.user.pseudo, u.pseudo, 'inchangé');
});

test('mes parties : à qui le tour ; annuler une partie en attente', async () => {
  const g = (await call('A', '/games', { mode: 'ttt' })).d.game.id;
  let mine = (await call('A', '/games/mine')).d.games.find(x => x.id === g);
  assert.equal(mine.turn, 'wait'); assert.equal(mine.canCancel, true);
  await call('B', `/games/${g}/join`, {});
  const a = (await call('A', '/games/mine')).d.games.find(x => x.id === g), b = (await call('B', '/games/mine')).d.games.find(x => x.id === g);
  assert.ok([a.turn, b.turn].includes('me') && [a.turn, b.turn].includes('them'), 'un seul des deux doit jouer');
  assert.equal(a.canCancel, false);
  assert.equal((await call('A', `/games/${g}/cancel`, {})).s, 409, 'déjà commencée');
  const w = (await call('A', '/games', { mode: 'sync' })).d.game.id;
  assert.equal((await call('B', `/games/${w}/cancel`, {})).s, 403, 'seul l\'hôte annule');
  assert.equal((await call('A', `/games/${w}/cancel`, {})).s, 200);
  assert.equal((await call('A', `/games/${w}`)).s, 404, 'partie supprimée');
});

test('Ceci ou cela en direct : manche ouverte par le serveur, choix secret, idempotence, révélation', async () => {
  const id = (await call('A', '/games', { mode: 'tot', maxPlayers: 2 })).d.game.id;
  const j = await call('B', `/games/${id}/join`, {});
  assert.equal(j.d.game.status, 'play', 'démarrage automatique quand les places sont prises');
  assert.equal(j.d.live.rhythm, 'live', 'les deux sont en ligne : en direct');
  assert.equal(j.d.live.phase, 'intro');
  assert.ok(j.d.serverNow > 0, 'l\'heure du serveur est fournie');
  const A = (type, payload, aid) => call('A', `/games/${id}/action`, { action_id: aid || crypto.randomUUID(), type, payload });
  const Bx = (type, payload) => call('B', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  assert.equal((await call('C', `/games/${id}/action`, { action_id: crypto.randomUUID(), type: 'ready' })).s, 403, 'un intrus ne peut pas jouer');
  assert.equal((await call('A', `/games/${id}/action`, { type: 'ready' })).s, 400, 'identifiant d\'action obligatoire');
  await A('ready'); const r = await Bx('ready');
  assert.equal(r.d.live.phase, 'open'); assert.equal(r.d.live.round, 0);
  assert.equal((await A('answer', { round: 0, choice: 0 })).s, 409, 'pas de réponse avant le signal de départ');
  await new Promise(ok => setTimeout(ok, r.d.live.opened_at - r.d.serverNow + 50));
  const aid = crypto.randomUUID();
  assert.equal((await A('answer', { round: 0, choice: 1 }, aid)).s, 200);
  assert.equal((await A('answer', { round: 0, choice: 1 }, aid)).s, 200, 'même action renvoyée : acceptée sans double effet');
  assert.equal((await A('answer', { round: 0, choice: 0 })).s, 409, 'impossible de changer sa réponse');
  assert.equal((await call('A', `/games/${id}/answer`, { i: 0, value: 0 })).s, 409, 'l\'ancienne route ne contourne pas le moteur');
  const vb = (await call('B', `/games/${id}`)).d;
  assert.deepEqual(vb.live.answered, [vb.players[0].id]);
  assert.equal(JSON.stringify(vb).includes('"state"'), false, 'l\'état complet n\'est jamais envoyé');
  assert.deepEqual(vb.players.map(p => p.ans), [{}, {}], 'le choix de Richo reste caché');
  assert.equal((await call('B', '/games/mine')).d.games.find(x => x.id === id).turn, 'me', 'Mes parties : à toi de jouer');
  const rv = (await Bx('answer', { round: 0, choice: 1 })).d.live;
  assert.equal(rv.phase, 'reveal');
  assert.equal(rv.results[0].match, true); assert.ok(rv.results[0].points >= 100);
  assert.deepEqual(Object.values(rv.results[0].a), [1, 1]);
  assert.equal((await Bx('react', { round: 0, emoji: '🔥' })).d.live.reactions['0:' + vb.players[1].id], '🔥');
});

test('Qui de nous deux en direct : désignation par rang, justification, historique au format existant', async () => {
  const id = (await call('A', '/games', { mode: 'who', maxPlayers: 2 })).d.game.id;
  const j = await call('B', `/games/${id}/join`, {});
  assert.equal(j.d.live.game, 'who'); assert.equal(j.d.live.n, 10);
  assert.equal(Object.keys(j.d.live.cards).length, 2, 'deux cartes surprises');
  const [pa, pb] = j.d.live.players;
  const A = (type, payload) => call('A', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  const Bx = (type, payload) => call('B', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await A('ready'); const r = await Bx('ready');
  await new Promise(ok => setTimeout(ok, r.d.live.opened_at - r.d.serverNow + 50));
  assert.equal((await A('answer', { round: 0, choice: 2 })).s, 400, 'seulement les joueurs de la partie');
  await A('answer', { round: 0, choice: 1 }); // Richo désigne Nadia
  const v = (await Bx('answer', { round: 0, choice: 0 })).d; // Nadia désigne Richo : ils s'accusent mutuellement
  assert.equal(v.live.phase, 'reveal'); assert.equal(v.live.results[0].match, false);
  assert.equal((await Bx('say', { round: 0, text: 'Tu boudes toujours, avoue !' })).s, 200);
  const va = (await call('A', `/games/${id}`)).d;
  assert.equal(va.live.says['0:' + pb], 'Tu boudes toujours, avoue !');
  assert.equal(va.players.find(p => p.id === pa).ans[0], pb, 'historique : identifiant du joueur désigné, comme avant');
  await A('next'); const n2 = await Bx('next');
  assert.equal(n2.d.live.phase, 'open'); assert.equal(n2.d.live.round, 1, 'tout le monde a continué');
});

test('Je n\'ai jamais en direct : annonce secrète, jugement, vérité cachée jusqu\'à la révélation', async () => {
  const id = (await call('A', '/games', { mode: 'never', maxPlayers: 2 })).d.game.id;
  const j = await call('B', `/games/${id}/join`, {});
  assert.equal(j.d.live.game, 'never'); assert.equal(j.d.live.n, 8);
  const [pa, pb] = j.d.live.players;
  const A = (type, payload) => call('A', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  const Bx = (type, payload) => call('B', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await A('ready'); const r = await Bx('ready');
  await new Promise(ok => setTimeout(ok, r.d.live.opened_at - r.d.serverNow + 50));
  await A('answer', { round: 0, step: 0, truth: 'never', bluff: true }); // Richo bluffe : il annonce « déjà fait »
  const s1 = (await Bx('answer', { round: 0, step: 0, truth: 'done', bluff: false })).d.live;
  assert.equal(s1.step, 1);
  await new Promise(ok => setTimeout(ok, s1.opened_at - Date.now() + 900));
  const vb = (await call('B', `/games/${id}`)).d;
  assert.equal(vb.live.pub.claims[pa], 'done', 'Nadia voit l\'annonce de Richo…');
  assert.equal(JSON.stringify(vb).includes('"truth":"never"'), false, '…mais jamais sa vraie réponse');
  await A('answer', { round: 0, step: 1, believe: true });
  const rv = (await Bx('answer', { round: 0, step: 1, believe: true })).d.live; // Nadia croit Richo : bluff réussi
  assert.equal(rv.phase, 'reveal');
  assert.deepEqual(rv.results[0].per, { [pa]: 250, [pb]: 0 }, 'Richo : bon verdict 100 + bluff cru 150');
  assert.equal((await Bx('say', { round: 0, text: 'Bien joué… mais je te surveille.' })).s, 200);
});

test('Tu me connais ? en direct : la cible répond, l\'autre devine avec indice, réponse cachée jusqu\'à la révélation', async () => {
  const id = (await call('A', '/games', { mode: 'know', maxPlayers: 2 })).d.game.id;
  const j = await call('B', `/games/${id}/join`, {});
  assert.equal(j.d.live.game, 'know'); assert.equal(j.d.live.n, 7);
  assert.equal(j.d.game.qs[6].open, true, 'finale à question ouverte');
  const [pa, pb] = j.d.live.players;
  const A = (type, payload) => call('A', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  const Bx = (type, payload) => call('B', `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await A('ready'); const r = await Bx('ready');
  assert.equal(r.d.live.pub.cible, pa, 'manche 1 : Richo est la cible');
  await new Promise(ok => setTimeout(ok, r.d.live.opened_at - r.d.serverNow + 50));
  assert.equal((await Bx('answer', { round: 0, step: 0, choice: 1 })).s, 409, 'Nadia attend la réponse de Richo');
  const s1 = (await A('answer', { round: 0, step: 0, choice: 2 })).d.live;
  assert.equal(s1.step, 1);
  await new Promise(ok => setTimeout(ok, s1.opened_at - Date.now() + 900));
  const h = (await Bx('hint')).d;
  assert.equal(h.live.pub.hint.length, 2); assert.ok(!h.live.pub.hint.includes(2));
  assert.equal(JSON.stringify(h).includes('"c":2'), false, 'la réponse de Richo reste cachée');
  const rv = (await Bx('answer', { round: 0, step: 1, choice: 2 })).d.live;
  assert.equal(rv.phase, 'reveal'); assert.equal(rv.results[0].per[pb], 50, '100 divisé par deux avec l\'indice');
});

test('Tu préfères coquin en direct : réservé aux adultes, limite secrète, palier choisi par le serveur', async () => {
  // A et B ont confirmé leur âge plus haut dans ces tests ; sinon la création est refusée
  const g = await call('A', '/games', { mode: 'wyrhot', maxPlayers: 2 });
  if (g.s >= 300) { assert.equal(g.s, 403, 'réservé aux adultes'); return; }
  const id = g.d.game.id;
  assert.equal((await call('C', `/games/${id}/join`, {})).d.code, 'adult_required', 'sans confirmation d\'âge, impossible de rejoindre');
  await call('B', '/profile/adult', { confirm: true });
  const j = await call('B', `/games/${id}/join`, {});
  assert.equal(j.s, 200, 'après confirmation, elle peut rejoindre');
  assert.equal(j.d.live.game, 'wyrhot'); assert.equal(j.d.game.qs[0].tiers.length, 3);
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  assert.equal((await act('A', 'ready', {})).s, 400, 'limite obligatoire');
  await act('A', 'ready', { level: 'audacieux' });
  const r = (await act('B', 'ready', { level: 'doux' })).d;
  assert.equal(JSON.stringify(r).includes('"levels"'), false, 'les limites restent secrètes');
  assert.equal(r.live.myLevel, 0); assert.equal(r.live.canLower, false, 'la partie suit la limite la plus douce');
  assert.equal(r.live.roundTier[0], 0);
});

test('Action ou vérité en direct : roue et défis par le serveur, photo de preuve vérifiée, réponses cachées', async () => {
  const id = (await call('A', '/games', { mode: 'truth', maxPlayers: 2 })).d.game.id;
  const j = (await call('B', `/games/${id}/join`, {})).d;
  assert.equal(j.live.game, 'truth'); assert.equal(j.game.qs.length, 6); assert.equal(j.duel, undefined, 'plus de manche « à tour de rôle » pour cette partie');
  const [pa, pb] = j.live.players;
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await act('A', 'ready'); const r = (await act('B', 'ready')).d;
  assert.equal(r.live.pub.player, pa);
  const wait = async d => new Promise(ok => setTimeout(ok, Math.max(0, d.live.opened_at - d.serverNow) + 60));
  await wait(r);
  let d = (await act('A', 'answer', { round: 0, step: 0, pick: 'action' })).d; await wait(d);
  d = (await act('B', 'answer', { round: 0, step: 1, text: 'Envoie une photo de ton café' })).d; await wait(d);
  assert.equal(d.live.pub.tv.prompt, 'Envoie une photo de ton café');
  assert.equal((await act('A', 'answer', { round: 0, step: 2, media: 'm_faux', trusted: true })).s, 400, 'impossible de déclarer une photo sans l\'envoyer');
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 1)]).toString('base64');
  assert.equal((await call('B', `/games/${id}/photo`, { data: png })).s, 409, 'seul celui qui relève le défi envoie la photo');
  d = (await call('A', `/games/${id}/photo`, { data: png, caption: 'Mon café' })).d; await wait(d);
  assert.equal(d.live.step, 3);
  const vb = (await call('B', `/games/${id}`)).d;
  assert.ok(vb.live.pub.answers[pa].media.startsWith('m_'), 'Nadia voit la preuve pour valider');
  assert.equal((await call('C', `/media/${vb.live.pub.answers[pa].media}`)).s, 403, 'un inconnu ne voit pas la photo');
  const rv = (await act('B', 'answer', { round: 0, step: 3, ok: true })).d.live;
  assert.equal(rv.phase, 'reveal'); assert.deepEqual(rv.results[0].per, { [pa]: 100, [pb]: 20 });
});
