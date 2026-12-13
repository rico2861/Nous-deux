// Réseau, signalement, blocage, profil progressif, niveaux, centre d'intelligence de l'admin.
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
  for (const [w, p, e] of [['A', 'Richo', 'a@t.local'], ['B', 'Nadia', 'b@t.local'], ['C', 'Marc', 'c@t.local']]) {
    assert.equal((await call(w, '/auth/register', { prenom: p, email: e, password: 'motdepasse1', consent: true })).s, 201);
    me[w] = (await call(w, '/auth/me')).d.user;
  }
  await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' });
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

test('réseau : joueurs en ligne avec leur sexe, profil public à son propre lien', async () => {
  assert.equal((await call('B', '/me/settings', { gender: 'femme' })).s, 200);
  await call('B', '/network'); // présence
  const n = (await call('A', '/network?f=online')).d;
  const nadia = n.players.find(p => p.pseudo === me.B.pseudo);
  assert.ok(nadia && nadia.online && nadia.gender === 'femme', 'Nadia en ligne, sexe affiché');
  assert.equal(n.players.some(p => p.pseudo === me.A.pseudo), false, 'pas soi-même');
  assert.equal(JSON.stringify(n).includes('@t.local'), false, 'aucun email');
  assert.equal((await call('A', '/network?f=all&g=homme')).d.players.some(p => p.pseudo === me.B.pseudo), false, 'filtre par sexe');
  const p = (await call('A', '/users/' + me.B.pseudo)).d.user;
  assert.equal(p.prenom, 'Nadia'); assert.equal(p.level.level, 1); assert.equal(p.played, 0, 'chiffres réels : aucune partie');
});

test('signaler puis bloquer : profil invisible, invitation impossible, l\'admin voit qui a signalé et bloqué qui', async () => {
  assert.equal((await call('A', `/users/${me.C.pseudo}/report`, { reason: 'nope' })).s, 400, 'motif obligatoire');
  assert.equal((await call('A', `/users/${me.C.pseudo}/report`, { reason: 'harass', details: 'Messages insultants', block: true })).s, 200);
  assert.equal((await call('A', `/users/${me.C.pseudo}/report`, { reason: 'harass' })).s, 409, 'un seul signalement ouvert');
  assert.equal((await call('A', '/users/' + me.C.pseudo)).s, 404, 'profil invisible pour celui qui bloque');
  assert.equal((await call('C', '/users/' + me.A.pseudo)).s, 404, 'et pour la personne bloquée');
  assert.equal((await call('A', '/network?f=all')).d.players.some(p => p.pseudo === me.C.pseudo), false, 'absent du réseau');
  assert.equal((await call('A', '/users/search?q=' + me.C.pseudo)).d.users.length, 0, 'absent de la recherche');
  const g = (await call('C', '/games', { mode: 'tot' })).d.game.id;
  assert.equal((await call('C', `/games/${g}/invite-user`, { pseudo: me.A.pseudo })).s, 404, 'invitation impossible');
  assert.equal((await call('A', `/games/${g}/join`, {})).s, 403, 'impossible de rejoindre sa partie');
  assert.deepEqual((await call('A', '/blocks')).d.blocks.map(x => x.pseudo), [me.C.pseudo]);
  const m = (await call('ADM', '/admin/moderation')).d;
  assert.equal(m.reports[0].from.pseudo, me.A.pseudo); assert.equal(m.reports[0].to.pseudo, me.C.pseudo); assert.equal(m.reports[0].status, 'open');
  assert.equal(m.blocks[0].by.pseudo, me.A.pseudo); assert.equal(m.blocks[0].to.pseudo, me.C.pseudo);
  assert.equal((await call('A', '/admin/moderation')).s, 403, 'réservé à l\'admin');
  // avertir, puis bannir
  assert.equal((await call('ADM', `/admin/reports/${m.reports[0].id}`, { action: 'warn', note: 'Reste respectueux.' })).s, 200);
  assert.ok((await call('C', '/notifications')).d.notifications.some(x => x.kind === 'warning'), 'le joueur averti est prévenu');
  await call('B', `/users/${me.C.pseudo}/report`, { reason: 'spam' });
  const m2 = (await call('ADM', '/admin/moderation')).d;
  assert.equal(m2.mostReported[0].pseudo, me.C.pseudo); assert.equal(m2.mostReported[0].people, 2);
  await call('ADM', `/admin/reports/${m2.reports.find(x => x.status === 'open').id}`, { action: 'ban', note: 'Récidive' });
  assert.equal((await call('C', '/auth/me')).d.user, null, 'banni : session coupée');
  const d = (await call('ADM', `/admin/users/${me.C.id}/dossier`)).d;
  assert.equal(d.user.banned, true); assert.equal(d.safety.reportsAbout.length, 2); assert.deepEqual(d.safety.mods.map(x => x.action), ['ban', 'warn']);
  await call('A', `/users/${me.C.pseudo}/unblock`, {});
  assert.equal((await call('A', '/blocks')).d.blocks.length, 0);
});

test('profil progressif : question facultative, réponse, modification, effacement, visible par l\'admin', async () => {
  const nq = (await call('A', '/me/next-question?mode=riddle')).d.question;
  assert.equal(nq.key, 'defis', 'question liée au jeu joué'); assert.ok(nq.why);
  assert.equal((await call('A', '/me/next-question?mode=riddle')).d.question, null, 'une seule question à la fois');
  assert.equal((await call('A', '/me/profile', { key: 'defis', value: 'N\'importe quoi' })).s, 400);
  let p = (await call('A', '/me/profile', { key: 'defis', value: 'Intellectuels' })).d;
  assert.equal(p.completion.done, 1);
  p = (await call('A', '/me/profile', { key: 'reve', value: 'Voir les aurores boréales' })).d;
  assert.equal(p.completion.done, 2);
  await call('A', '/me/profile', { key: 'reve', clear: true });
  const mine = (await call('A', '/me/profile')).d;
  assert.equal(mine.answers.reve, undefined, 'réponse effacée'); assert.ok(mine.history.length >= 3, 'historique des changements');
  // l'administration voit le profil déclaré ; chaque consultation est journalisée
  let d = (await call('ADM', `/admin/users/${me.A.id}/dossier`)).d;
  d = (await call('ADM', `/admin/users/${me.A.id}/dossier`)).d;
  assert.equal(d.profile.answers.defis.value, 'Intellectuels');
  const pa = await call('ADM', `/admin/users/${me.A.id}/ai`, { question: 'Résume' });
  assert.equal(pa.s, 200, 'IA intégrée : aucune clé nécessaire'); assert.match(pa.d.text, /intellectuels/i, 'le portrait reprend ses déclarations');
  assert.ok(d.access.length >= 2, 'chaque consultation est journalisée');
  const recs = (await call('A', '/recommendations')).d.recs;
  assert.ok(recs.length && recs.every(r => r.why), 'recommandations justifiées');
  assert.ok(recs.some(r => /défis intellectuels/.test(r.why)), 'tient compte du profil déclaré');
  await call('A', '/me/profile/erase', {});
  assert.equal((await call('A', '/me/profile')).d.completion.done, 0);
});

test('statistiques réelles des jeux, entonnoir, avis, alertes, niveau et trophée', async () => {
  const id = (await call('A', '/games', { mode: 'rps', maxPlayers: 2 })).d.game.id;
  await call('A', '/events', { events: [{ kind: 'game_shown', mode: 'rps', id: 'shown-' + crypto.randomUUID() }, { kind: 'game_open', mode: 'rps', id: 'open-' + crypto.randomUUID() }, { kind: 'hack', mode: 'rps' }] });
  await call('B', `/games/${id}/join`, {});
  const act = (w, type, payload) => call(w, `/games/${id}/action`, { action_id: crypto.randomUUID(), type, payload });
  await act('A', 'ready'); const r = (await act('B', 'ready')).d;
  for (let k = 0; k < 6; k++) {
    let v = (await call('A', `/games/${id}`)).d; if (v.live.phase === 'results') break;
    await new Promise(ok => setTimeout(ok, Math.max(0, v.live.opened_at - v.serverNow) + 40));
    v = (await call('A', `/games/${id}`)).d;
    if (v.live.phase !== 'open') { await new Promise(ok => setTimeout(ok, 400)); continue; }
    await act('A', 'answer', { round: v.live.round, choice: 0 }); await act('B', 'answer', { round: v.live.round, choice: 2 }); // pierre bat ciseaux
    for (const w of ['A', 'B']) await act(w, 'next');
  }
  const end = (await call('A', `/games/${id}`)).d;
  assert.equal(end.game.status, 'done');
  assert.equal((await call('A', `/games/${id}/feedback`, { liked: true, comment: 'Rapide et drôle' })).s, 200);
  assert.equal((await call('C2', `/games/${id}/feedback`, { liked: true })).s, 401);
  const intel = (await call('ADM', '/admin/intel?days=7')).d;
  const g = intel.analytics.games.find(x => x.mode === 'rps');
  assert.equal(g.created, 1); assert.equal(g.started, 1); assert.equal(g.completed, 1); assert.equal(g.players, 2);
  assert.equal(g.funnel.shown, 1); assert.equal(g.funnel.opened, 1); assert.equal(g.funnel.first, 1);
  assert.equal(g.likes, 1); assert.equal(g.health.score, null, 'pas de score sur une seule partie');
  assert.ok(intel.overview.week >= 2); assert.ok(intel.system.events24h > 0);
  const lv = (await call('A', '/users/' + me.A.pseudo)).d.user;
  assert.equal(lv.completed, 1); assert.ok(lv.trophies.some(t => t.id === 'first'), 'trophée « Première partie »');
  assert.equal((await call('ADM', '/admin/reports/daily')).d.report.totals.terminees >= 1, true);
  const ask = await call('ADM', '/admin/ai/ask', { question: 'Quels jeux sont les plus joués et que faire ?' });
  assert.equal(ask.s, 200); assert.match(ask.d.text, /les plus joués/); assert.match(ask.d.text, /recommande/);
  assert.ok((await call('ADM', '/admin/reports/daily?force=1')).d.report.text.includes('Ce qui s\'est passé'), 'briefing rédigé sans service extérieur');
});

test('éditeur de questions : une question ajoutée est tirée, une question retirée ne l\'est plus', async () => {
  assert.equal((await call('ADM', '/admin/content', { mode: 'tot', q: 'Mangue ou ananas ?', o: ['Mangue'] })).s, 400, 'deux réponses pour Ceci ou cela');
  for (let k = 0; k < 12; k++) assert.equal((await call('ADM', '/admin/content', { mode: 'who', q: `Qui de nous deux danse le mieux le kompa, version ${k} ?` })).s, 200);
  const c = (await call('ADM', '/admin/content')).d;
  assert.equal(c.items.length, 12);
  let found = 0;
  for (let k = 0; k < 4; k++) { const g = (await call('B', '/games', { mode: 'who' })).d.game; found += g.qs.filter(x => x.custom).length; }
  assert.ok(found > 0, 'questions ajoutées tirées');
  await call('ADM', '/admin/content/' + c.items[0].id + '/off', {});
  assert.equal((await call('ADM', '/admin/content')).d.items.find(x => x.id === c.items[0].id).active, false);
  assert.equal((await call('A', '/admin/content')).s, 403);
});

test('résultats : chaque manche du Morpion gardée, vainqueur, face-à-face, statistiques joueur et admin, tout visible par l\'admin', async () => {
  const before = { A: (await call('A', '/me/results')).d.total, B: (await call('B', '/me/results')).d.total };
  const id = (await call('A', '/games', { mode: 'ttt' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  const v = (await call('A', `/games/${id}`)).d;
  const ids = v.players.map(p => p.id), first = v.board.turn, who = k => (ids[k] === me.A.id ? 'A' : 'B');
  const P = who(first), O = who(1 - first);
  for (const [w, c] of [[P, 0], [O, 3], [P, 1], [O, 4], [P, 2]]) assert.equal((await call(w, `/games/${id}/move`, { cell: c })).s, 200);
  const h = (await call('A', `/games/${id}/h2h`)).d.h2h;
  assert.equal(h.rounds.length, 1); assert.equal(h.rounds[0].winner, ids[first], 'vainqueur de la manche gardé');
  const winnerW = P;
  const mr = (await call(winnerW, '/me/results')).d;
  const L = winnerW === 'A' ? 'B' : 'A';
  assert.equal(mr.total.win, before[winnerW].win + 1); assert.ok(mr.byMode.some(x => x.mode === 'ttt' && x.win === 1)); assert.ok(mr.vs[0].win >= 1);
  assert.equal((await call(L, '/me/results')).d.total.loss, before[L].loss + 1);
  assert.ok((await call('ADM', '/admin/intel?days=7')).d.results.top[0].win >= 1);
  const ag = (await call('ADM', '/admin/games/' + id)).d;
  assert.equal(ag.results.length, 1); assert.equal(ag.g.state.history.length, 1, 'l\'admin voit l\'état complet du plateau');
  const prof = (await call(L, '/users/' + me[winnerW].pseudo)).d.user;
  assert.equal(prof.results.win, before[winnerW].win + 1); assert.ok(prof.h2h.loss >= 1);
});

test('cron quotidien protégé ; portrait et connexion produits par l\'IA intégrée', async () => {
  assert.equal((await call(null, '/cron/daily')).s, 401);
  const sm = (await call('ADM', `/admin/users/${me.A.id}/summary?force=1`)).d, cn = (await call('ADM', `/admin/users/${me.A.id}/connect?force=1`)).d;
  assert.match(sm.text, /Portrait de Richo/); assert.match(sm.text, /Observé dans ses parties/); assert.match(sm.text, /confiance/);
  assert.match(cn.text, /connexion authentique/); assert.match(cn.text, /Jeux Nous Deux à lui proposer/); assert.match(cn.text, /manipuler/);
  assert.equal((await call('A', `/admin/users/${me.A.id}/summary`)).s, 403);
});

test('« Cette question me gêne » et « Passer » remontent à l\'admin, qui peut retirer la question', async () => {
  const id = (await call('A', '/games', { mode: 'q36' })).d.game?.id || (await call('A', '/games', { mode: 'tot' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  const r = await call('A', `/games/${id}/uneasy`, { round: 0 });
  assert.equal(r.s, 200, JSON.stringify(r.d));
  assert.notEqual((await call('C', `/games/${id}/uneasy`, { round: 0 })).s, 200);
  const c = (await call('ADM', '/admin/content')).d;
  assert.equal(c.uneasy.length >= 1, true); const x = c.uneasy[0];
  assert.ok(x.q.length > 3 && x.n === 1 && !x.blocked);
  assert.equal((await call('ADM', '/admin/content/block', { q: x.q, mode: x.mode })).s, 200);
  assert.equal((await call('ADM', '/admin/content')).d.uneasy[0].blocked, true);
});

test('carnet du duo : niveau, parties, souvenirs retirés pour les deux et remis seulement par celui qui les a retirés', async () => {
  const d = (await call('A', '/duo/' + me.B.pseudo)).d;
  assert.ok(d.duo.games >= 1 && d.duo.level.level >= 1 && d.duo.level.xp >= 1, JSON.stringify(d.duo));
  assert.ok(Array.isArray(d.moments) && Array.isArray(d.photos) && d.games.length >= 1);
  assert.equal((await call('A', '/duo/' + me.A.pseudo)).s, 404, 'pas de carnet avec soi-même');
  const k = d.moments[0]?.k || `r:${d.games[0].id}:0`;
  if (d.moments[0]) {
    assert.equal((await call('A', `/duo/${me.B.pseudo}/hide`, { k })).s, 200);
    assert.ok(!(await call('B', '/duo/' + me.A.pseudo)).d.moments.some(x => x.k === k), 'retiré pour l\'autre aussi');
    assert.equal((await call('B', `/duo/${me.A.pseudo}/show`, { k })).s, 403);
    assert.equal((await call('A', `/duo/${me.B.pseudo}/show`, { k })).s, 200);
  }
  assert.equal((await call('A', `/duo/${me.B.pseudo}/hide`, { k: 'r:XXXXX:0' })).s, 404);
});

test('défi de la semaine : objectif du moment, progression réelle', async () => {
  const w = (await call('A', '/me/weekly')).d.weekly;
  assert.ok(w.t && w.n > 0 && w.got >= 0 && w.got <= w.n && w.ends > Date.now() && w.mode);
});

test('prévisions avec fourchette et laboratoire A/B : groupe stable, exposition, mesure, verdict prudent', async () => {
  const f = (await call('ADM', '/admin/forecast')).d;
  assert.equal(f.days.length, 7); assert.equal(f.history.length, 28); assert.ok(f.method && Array.isArray(f.risk) && f.trend.label);
  assert.equal((await call('A', '/admin/forecast')).s, 403);
  assert.equal((await call('ADM', '/admin/lab', { name: 'Titre', kind: 'home_title', metric: 'game_create' })).s, 400, 'la variante B est obligatoire');
  const id = (await call('ADM', '/admin/lab', { name: 'Titre accueil', kind: 'home_title', b: 'Prêts pour un jeu à deux ?', metric: 'game_create' })).d.id;
  assert.equal((await call('ADM', '/admin/lab', { name: 'Doublon', kind: 'home_title', b: 'x y', metric: 'game_create' })).s, 409);
  const e1 = (await call('A', '/me/experiments')).d.experiments.home_title, e2 = (await call('A', '/me/experiments')).d.experiments.home_title;
  assert.equal(e1.id, id); assert.equal(e1.v, e2.v, 'groupe stable'); assert.equal(e1.v === 'B', e1.text === 'Prêts pour un jeu à deux ?');
  await call('A', '/me/experiments/seen', { id }); await call('A', '/me/experiments/seen', { id });
  await call('A', '/games', { mode: 'tot' });
  const x = (await call('ADM', '/admin/lab')).d.experiments.find(z => z.id === id);
  const arm = x[e1.v]; assert.equal(arm.n, 1, 'exposition comptée une fois'); assert.equal(arm.k, 1, 'conversion mesurée');
  assert.equal(x.enough, false); assert.match(x.verdict, /Pas encore assez/);
  assert.equal((await call('ADM', `/admin/lab/${id}/stop`, {})).s, 200);
  assert.equal((await call('A', '/me/experiments')).d.experiments.home_title, undefined);
});

test('journal d\'erreurs du navigateur sans donnée personnelle, questions fixes jamais marquées vues', async () => {
  await call('A', '/events', { events: [{ kind: 'client_error', id: 'err-12345678', data: { msg: 'Échec pour richo@gmail.com dans ND-7K3QP, id 1234567', where: '/assets/x.js:12', page: '/partie/ND-7K3QP' } }] });
  const h = (await call('ADM', '/admin/intel?days=7')).d.system;
  assert.ok(h.clientErrors24h >= 1);
  const e = h.recentErrors.find(x => x.side === 'navigateur');
  assert.ok(e && !/gmail|7K3QP|1234567/.test(e.msg + e.where), JSON.stringify(e));
  const { seenKeysOf, FIXED_KEYS } = await import('../shared/gen.js');
  assert.deepEqual(seenKeysOf('mash', [{ q: 'Où mange-t-on ?', o: ['a'] }]), []);
  assert.equal(seenKeysOf('askme', [{ q: 'Pose-moi une question', cards: [{ q: 'Ton plus beau souvenir ?' }, { q: 'Ta peur ?' }] }]).length, 2);
  assert.ok(FIXED_KEYS.length > 36);
  const { wilson, twoProp } = await import('../lib/lab.js');
  const [lo, hi] = wilson(50, 100); assert.ok(lo > 0.39 && lo < 0.41 && hi > 0.59 && hi < 0.61);
  assert.ok(twoProp(60, 100, 40, 100) < 0.01 && twoProp(51, 100, 49, 100) > 0.5);
});

test('relance par e-mail : aperçu personnalisé des joueurs avec une partie en cours, admin seulement, désabonnement signé', async () => {
  const id = (await call('A', '/games', { mode: 'ttt' })).d.game.id;
  await call('B', `/games/${id}/join`, {});
  assert.equal((await call('A', '/admin/mail/nudge')).s, 403);
  const L = (await call('ADM', '/admin/mail/nudge')).d;
  const a = L.list.find(x => x.prenom === 'Richo'), b = L.list.find(x => x.prenom === 'Nadia');
  assert.ok(a && b, 'les deux joueurs de la partie en cours sont proposés');
  assert.match(a.subject, /^Richo, /); assert.match(b.subject, /^Nadia, /);
  const g = a.games.find(x => x.id === id);
  assert.ok(g && g.title === 'Morpion' && g.with === 'Nadia' && g.url.endsWith('/partie/' + id), JSON.stringify(g));
  assert.match(g.line, /C'est à toi de jouer|C'est au tour de Nadia/);
  assert.notEqual(a.games.find(x => x.id === id).mine, b.games.find(x => x.id === id).mine, 'un seul des deux a la main');
  assert.equal((await call('ADM', '/admin/mail/nudge', { ids: [me.A.id] })).s, 503, 'sans Resend ni SMTP, rien ne part');
  // désabonnement : lien signé, faux lien refusé, puis le joueur n'est plus proposé
  const stop = new URL(a.stop);
  assert.equal((await fetch(B + '/mail/stop?u=' + me.A.id + '&t=faux')).status, 400);
  assert.equal((await fetch(B + stop.pathname.replace('/api', '') + stop.search)).status, 200);
  assert.ok(!(await call('ADM', '/admin/mail/nudge')).d.list.some(x => x.prenom === 'Richo'), 'désabonné : plus de relance');
  assert.equal((await call('A', '/me/profile')).d.settings.mailReminders, false);
  await call('A', '/me/settings', { mailReminders: true });
  assert.ok((await call('ADM', '/admin/mail/nudge')).d.list.some(x => x.prenom === 'Richo'), 'réactivé depuis le profil');
});
