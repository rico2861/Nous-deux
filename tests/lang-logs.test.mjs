// Français ↔ créole (réponses des joueurs, questions à l'assistant), journal des erreurs de l'administration.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { sameAnswer, detectLang } from '../shared/lang.js';
import { answer, briefing, recommendations } from '../lib/brain.js';

test('réponses : même chose en français et en créole, articles, accents, petites fautes', () => {
  for (const [a, b] of [['chien', 'chen'], ['Le chien', 'yon chen'], ['voiture', 'machin'], ['ordinateur', 'òdinatè'], ['téléphone', 'telefòn'], ['riz', 'diri'], ['la lune', 'lalin'], ['mangue', 'mango'], ['professeur', 'profeseur'], ['Éléphant', 'elephant'], ['soupe joumou', 'soup joumou']]) assert.ok(sameAnswer(a, b), `${a} = ${b}`);
  for (const [a, b] of [['chat', 'chien'], ['mangue', 'manje'], ['riz', 'pain'], ['lune', 'soleil'], ['', 'chien'], ['baleine', 'bougie']]) assert.ok(!sameAnswer(a, b), `${a} ≠ ${b}`);
});

test('langue détectée : créole ou français', () => {
  assert.equal(detectLang('Ki jwèt ki pi jwe a ?'), 'ht');
  assert.equal(detectLang('Kisa pou m fè pou moun jwe plis ?'), 'ht');
  assert.equal(detectLang('Quels jeux sont les plus joués ?'), 'fr');
});

const g = (jeu, cat, p, c, a, extra = {}) => ({ mode: 'x', jeu, cat, parties: p, avant: 0, joueurs: 2, commencees: c, terminees: c - a, abandonnees: a, completion: c ? Math.round(100 * (c - a) / c) : null, duree_moy_s: 300, rejouee: 0, avis: 'aucun', erreurs: 0, sante: null, entonnoir: { started: c, first: Math.round(c / 3) }, ...extra });
const err = { fingerprint: 'abcd', side: 'serveur', level: 'error', route: '/games/:partie/arena', method: 'POST', message: "Cannot read properties of undefined (reading 'seats')", status: 'open', n: 3, users: 2, last: Date.now(), ref: 'ERR-1A2B3C4D', stack: 'shared/arena.js:212 ← api/index.js:640', regressions: 0, cause: 'Une donnée attendue est absente.', fix: 'Ajouter une vérification.' };
const snap = { plateforme: { users: 31, newUsers7: 31, online: 0, active1: 21, active7: 29, active30: 29, playing: 0, today: 29, week: 60, month: 74 }, semaines: { total: [1, 2, 74] },
  jeux_7j: [g('25 questions', 'Devinette', 9, 6, 2, { avant: 16 }), g('Énigmes et devinettes', 'Réflexion', 4, 4, 0, { avant: 1 })],
  jeux_30j: [g('25 questions', 'Devinette', 25, 9, 3), g('Action ou vérité', 'À tour de rôle', 5, 4, 2, { duree_moy_s: 720 }), g('Morpion', 'Classiques', 6, 4, 0), g('Morpion Arena', 'Stratégie', 0, 0, 0), g('Domino Arena', 'Stratégie', 0, 0, 0), g('Le pendu', 'Devinette', 0, 0, 0)],
  alertes: [], erreurs_7j: [err] };
const mod = { signalements_ouverts: 0, plus_signales_30j: [], blocages_30j: 0 };

test('assistant : une question en créole est comprise et la réponse vient en créole', () => {
  const a = answer('Ki jwèt ki pi jwe a ?', { snap, mod });
  assert.match(a, /Mwen konprann ou vle konnen : jwèt ki pi jwe yo/); assert.match(a, /1\. 25 questions : 25 pati/);
  const b = answer('Kisa pou m fè pou moun jwe plis ?', { snap, mod });
  assert.match(b, /Estrateji nou rekòmande/); assert.match(b, /Estrateji :/);
  const c = answer('Èske gen erè sou platfòm nan ?', { snap, mod });
  assert.match(c, /Sante teknik/); assert.match(c, /ERR-1A2B3C4D/);
  assert.match(answer('Quels jeux sont abandonnés et pourquoi ?', { snap, mod }), /Hypothèses à vérifier/);
});

test('stratégies : constats chiffrés, actions concrètes, ce qui est déjà appliqué est signalé', () => {
  const r = recommendations(snap, mod);
  assert.ok(r.some(x => /Erreur serveur répétée 3 fois/.test(x.constat) && /Journal des erreurs/.test(x.action)));
  assert.ok(r.some(x => /ne commencent jamais/.test(x.constat) && x.auto));
  assert.ok(r.some(x => /dépend d'un seul jeu/.test(x.constat)));
  assert.ok(r.some(x => /jamais lancés/.test(x.constat) && /À découvrir/.test(x.action)));
});

test('briefing : les points d\'attention montrent quoi, où, combien, la cause et la correction', () => {
  const rep = { kind: 'daily', key: '2026-12-13', totals: { parties: 29, commencees: 12, terminees: 3, abandonnees: 2, joueurs: 21 }, top: [{ title: '25 questions', n: 9 }], rising: [], falling: [], alerts: [], errors: 3, errorGroups: [err] };
  const b = briefing(rep, snap, mod);
  assert.match(b, /3 erreurs serveur aujourd'hui, détail ci-dessous/);
  assert.match(b, /POST \/games\/:partie\/arena/); assert.match(b, /reading 'seats'/); assert.match(b, /2 joueurs touchés/); assert.match(b, /réf\. ERR-1A2B3C4D/); assert.match(b, /fichier shared\/arena\.js:212/);
  assert.match(b, /Cause probable/); assert.match(b, /Correction/);
  assert.match(b, /Entonnoir : 41 % des parties créées ont commencé/);
  assert.match(b, /Stratégies et actions prioritaires/);
});

/* ---------- journal des erreurs : API ---------- */
delete process.env.DATABASE_URL;
process.env.ADMIN_EMAIL = 'admin@test.local'; process.env.ADMIN_PASSWORD = 'MotDePasseAdmin2026';
let srv, B, logs;
const jar = {};
async function call(who, path, body) {
  const r = await fetch(B + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  return { s: r.status, d: await r.json().catch(() => null) };
}
before(async () => {
  const { default: api } = await import('../api/index.js');
  logs = await import('../lib/logs.js');
  srv = http.createServer((q, s) => api(q, s)).listen(0); B = `http://localhost:${srv.address().port}/api`;
  await call('A', '/auth/register', { prenom: 'Joueur', email: 'j@t.local', password: 'motdepasse1', consent: true });
  await call('ADM', '/auth/login', { email: 'admin@test.local', password: 'MotDePasseAdmin2026' });
});
after(() => { srv?.close(); setTimeout(() => process.exit(0), 50); });

test('journal : erreurs serveur et navigateur enregistrées, nettoyées, regroupées, lisibles seulement dans l\'admin', async () => {
  const e = new Error('connexion refusée pour admin@nousdeux.ht avec token=abcdef123456 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl et clé 4f3c2a1b9e8d7c6b5a4f3c2a1b9e8d7c');
  e.stack = 'Error: x\n    at f (/var/task/lib/wallet.js:120:5)\n    at g (/var/task/api/index.js:900:3)\n    at node:internal/x:1:1';
  const ref = await logs.logError({ err: e, method: 'POST', path: '/games/ND-AB123/arena', status: 500 });
  await logs.logError({ err: e, method: 'POST', path: '/games/ND-ZZ999/arena', status: 500 });
  assert.match(ref, /^ERR-[0-9A-F]{8}$/);
  // le navigateur envoie ses erreurs au serveur, pas à la console
  assert.equal((await call('A', '/log/client', { msg: 'TypeError: x is undefined pour 50937001122', where: '/assets/index.js:1', page: '/partie/ND-AB123' })).s, 200);
  assert.equal((await call('A', '/admin/logs')).s, 403, 'un joueur ne lit pas le journal');
  const l = (await call('ADM', '/admin/logs?days=7')).d;
  const srvG = l.groups.find(x => x.side === 'serveur' && /connexion refusée/.test(x.message));
  assert.ok(srvG, JSON.stringify(l.groups.map(x => x.message)));
  assert.equal(srvG.count, 2, 'deux occurrences de la même erreur regroupées');
  assert.equal(srvG.route, '/games/:partie/arena');
  for (const secret of ['admin@nousdeux.ht', 'abcdef123456', 'eyJhbGci', '4f3c2a1b9e8d7c6b5a4f3c2a1b9e8d7c']) assert.ok(!srvG.message.includes(secret), 'secret masqué : ' + secret);
  const cli = l.groups.find(x => x.side === 'navigateur');
  assert.ok(cli && !cli.message.includes('50937001122'));
  const det = (await call('ADM', `/admin/logs/${srvG.fingerprint}`)).d;
  assert.equal(det.occurrences.length, 2); assert.equal(det.occurrences[0].stack, 'lib/wallet.js:120 ← api/index.js:900'); assert.ok(det.occurrences.some(o => o.gameId === 'ND-AB123'));
  // recherche par référence donnée par un joueur
  assert.equal((await call('ADM', `/admin/logs?q=${ref}`)).d.found, srvG.fingerprint);
  // corrigée, puis elle revient : rouverte automatiquement, régression comptée
  await call('ADM', `/admin/logs/${srvG.fingerprint}/resolve`, { note: 'garde ajoutée' });
  await logs.logError({ err: e, method: 'POST', path: '/games/ND-AB123/arena', status: 500 });
  const again = (await call('ADM', '/admin/logs?days=7')).d.groups.find(x => x.fingerprint === srvG.fingerprint);
  assert.equal(again.status, 'open'); assert.equal(again.regressions, 1);
  assert.ok((await call('ADM', '/admin/logs')).d.kpis.srv24 >= 3);
});
