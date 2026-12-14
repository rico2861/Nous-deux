// Moteur d'analyse intégré : aucune dépendance extérieure, rien d'inventé, garde-fous présents
import test from 'node:test';
import assert from 'node:assert/strict';
import { portrait, connect, answer, answerPlayer, briefing, analyzeGame, recommendations } from '../lib/brain.js';

const t = Date.now(), D = 86400000;
const empty = { user: { prenom: 'Léa', gender: 'femme', since: t }, behavior: { started: 0, completed: 0, abandoned: 0, byMode: [], feedback: [] }, results: { total: { win: 0, loss: 0, draw: 0 } }, profile: { answers: {}, history: [] } };
const rich = { ...empty, behavior: { started: 12, completed: 10, abandoned: 1, partners: 2, days: 6, d7: 3, first: t - 20 * D, last: t - D, byMode: [{ mode: 'q36', n: 6, done: 5 }, { mode: 'tot', n: 4, done: 4 }], feedback: [{ mode: 'q36', liked: true }] },
  results: { total: { win: 4, loss: 2, draw: 0 } },
  profile: { answers: { conversation: { value: 'Profondes', at: t }, passion: { value: 'la danse', at: t }, musique: { value: 'Kompa', at: t }, valeur: { value: 'Le respect', at: t }, rdv: { value: 'Un dîner tranquille', at: t }, humour: { value: 'Absurde', at: t } }, history: [{ key: 'musique', value: 'Kompa', at: t - D }, { key: 'musique', value: 'Zouk', at: t - 5 * D }] } };

test('portrait : sans données, il le dit ; avec données, il distingue déclaré et observé', () => {
  const p0 = portrait(empty);
  assert.match(p0, /Rien pour l'instant/); assert.match(p0, /impossible de décrire/); assert.match(p0, /confiance faible/); assert.match(p0, /Rien n'est supposé/);
  const p = portrait(rich);
  assert.match(p, /Ce qu'elle a déclaré/); assert.match(p, /Observé dans ses parties/); assert.match(p, /la danse/);
  assert.match(p, /avant « Zouk », maintenant « Kompa »/, 'un vrai changement est repéré');
  assert.match(p, /confiance élevée/);
});

test('connexion authentique : idées reliées aux déclarations, garde-fou éthique, aucun jeu 18+', () => {
  const c = connect(rich);
  assert.match(c, /la danse/); assert.match(c, /Les 36 questions \(déclaré/); assert.match(c, /Écris-le en emojis \(déclaré : humour absurde\)/);
  assert.match(c, /respecte son rythme/); assert.match(c, /jamais à la manipuler/);
  assert.doesNotMatch(c, /coquin|Flirt/i);
  assert.match(connect(empty), /Inconnu pour l'instant/);
  assert.match(answerPlayer('Comment l\'approcher ?', rich), /connexion authentique/);
  assert.match(answerPlayer('Que reste-t-il d\'inconnu ?', rich), /Encore inconnu/);
});

const g = (jeu, cat, p, c, a, extra = {}) => ({ jeu, cat, parties: p, avant: 0, joueurs: 2, commencees: c, terminees: c - a, abandonnees: a, completion: c ? Math.round(100 * (c - a) / c) : null, duree_moy_s: 300, rejouee: 0, avis: 'aucun', erreurs: 0, sante: null, entonnoir: { started: c, first: c }, ...extra });
const snap = { plateforme: { users: 40, newUsers7: 5, online: 3, active1: 4, active7: 12, active30: 30, playing: 1, today: 3, week: 20, month: 60 }, semaines: { total: [5, 6, 8, 10, 12, 9, 14, 20] },
  jeux_7j: [g('Morpion', 'Classiques', 12, 12, 1), g('Les 36 questions', 'Intime', 5, 5, 3)],
  jeux_30j: [g('Morpion', 'Classiques', 40, 38, 2), g('Les 36 questions', 'Intime', 20, 18, 9, { duree_moy_s: 1500 }), g('Ceci ou cela', 'Tendance', 0, 0, 0)], alertes: [] };
const mod = { signalements_ouverts: 2, plus_signales_30j: [{ pseudo: 'marc', n: 2 }], blocages_30j: 1 };

test('assistant : comprend la question et répond avec les vrais chiffres', () => {
  const a = answer('Quels jeux sont les plus joués ?', { snap, mod });
  assert.match(a, /les jeux les plus joués/); assert.match(a, /1\. Morpion : 40 parties/);
  const b = answer('Pourquoi les joueurs abandonnent les 36 questions ?', { snap, mod });
  assert.match(b, /Les 36 questions : 50 % abandonnées/); assert.match(b, /parties longues/); assert.match(b, /pas des certitudes/);
  assert.match(answer('Il y a des signalements ?', { snap, mod }), /2 signalements ouverts/);
  assert.doesNotMatch(answer('Quels jeux sont abandonnés ?', { snap, mod }), /Modération/, '« abandonnés » ne déclenche pas la modération');
  assert.match(answer('bonjour', { snap, mod }), /bilan général/);
});

test('recommandations et briefing : priorités explicites, prudence si peu de données', () => {
  const r = recommendations(snap, mod);
  assert.equal(r[0].prio, 'haute'); assert.ok(r.some(x => /36 questions/.test(x.constat) && /abandonnées/.test(x.constat)));
  const rep = { kind: 'daily', key: '2026-12-13', totals: { parties: 2, terminees: 1, abandonnees: 0, joueurs: 2 }, top: [{ title: 'Morpion', n: 2 }], rising: [], falling: [], alerts: [], errors: 0 };
  const b = briefing(rep, snap, mod);
  assert.match(b, /Ce qui s'est passé/); assert.match(b, /actions prioritaires/i); assert.match(b, /trop faible pour tirer des conclusions/);
});

test('analyse de partie pour les joueurs : forces, différences, conseil', () => {
  const a = analyzeGame({ mode: 'tot', qs: [0, 1, 2, 3] }, [{ name: 'A', ans: { 0: 0, 1: 1, 2: 0, 3: 0 } }, { name: 'B', ans: { 0: 0, 1: 0, 2: 0, 3: 1 } }]);
  assert.equal(a.score, 50); assert.equal(a.forces.length, 2); assert.equal(a.a_travailler.length, 2); assert.match(a.conseil, /Cette semaine/); assert.ok(a.prochain_jeu);
});
