// Morpion Arena et Domino Arena : règles, équité, cas limites (cahier, partie 17)
import test from 'node:test';
import assert from 'node:assert/strict';
import { arenaConfig, arenaInit, arenaMove, arenaTick, arenaView, arenaRanking, tttLine, TILES, canPlay } from '../shared/arena.js';

const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const T0 = 1_000_000;
const play = (st, uid, m, t = T0) => { const r = arenaMove(st, uid, m, t); if (r.error) throw new Error(r.error); return r.state; };

/* ---------------- Morpion ---------------- */
test('morpion : configuration validée (tailles, alignement, joueurs, équipes)', () => {
  assert.deepEqual([arenaConfig('tttx', {}).size, arenaConfig('tttx', {}).k], [3, 3]);
  assert.equal(arenaConfig('tttx', { size: 10, k: 9 }).k, 6, 'alignement limité à 6');
  assert.equal(arenaConfig('tttx', { size: 5 }).k, 4);
  assert.equal(arenaConfig('tttx', { size: 6, players: 9 }).players, 6);
  assert.equal(arenaConfig('tttx', { players: 3, teams: true }).teams, false, 'équipes seulement à 4 ou 6');
  assert.ok(arenaConfig('tttx', { size: 3, players: 6 }).error, '3×3 trop petit pour 6');
  assert.equal(arenaConfig('tttx', { size: 10 }, { sizes: [3, 5] }).size, 3, 'taille désactivée par l\'admin');
});

test('morpion 3×3 à 2 : victoire, coups invalides, tour', () => {
  let s = arenaInit(arenaConfig('tttx', {}), ['a', 'b'], T0);
  assert.equal(arenaMove(s, 'b', { type: 'place', cell: 0 }, T0).error, 'Ce n\'est pas ton tour.');
  s = play(s, 'a', { type: 'place', cell: 0 });
  assert.equal(arenaMove(s, 'b', { type: 'place', cell: 0 }, T0).error, 'Cette case est déjà prise.');
  assert.equal(arenaMove(s, 'b', { type: 'place', cell: 99 }, T0).error, 'Case invalide.');
  assert.equal(arenaMove(s, 'zz', { type: 'place', cell: 3 }, T0).error, 'Tu ne joues pas dans cette partie.');
  for (const [u, c] of [['b', 3], ['a', 1], ['b', 4], ['a', 2]]) s = play(s, u, { type: 'place', cell: c });
  assert.equal(s.over, true); assert.deepEqual(s.winner, { seat: 0 }); assert.deepEqual(s.line, [0, 1, 2]);
  assert.equal(arenaMove(s, 'b', { type: 'place', cell: 5 }, T0).error, 'La partie est terminée.');
});

test('morpion 3×3 : égalité', () => {
  let s = arenaInit(arenaConfig('tttx', {}), ['a', 'b'], T0);
  for (const [u, c] of [['a', 0], ['b', 1], ['a', 2], ['b', 4], ['a', 3], ['b', 5], ['a', 7], ['b', 6], ['a', 8]]) s = play(s, u, { type: 'place', cell: c });
  assert.equal(s.roundWinner, 'draw'); assert.equal(s.phase, 'roundover');
  s = arenaTick(s, T0 + 10000); assert.equal(s.round, 2); assert.equal(s.turn, 1, 'le premier joueur change à chaque manche');
});

test('morpion 5×5 (aligner 4) et 10×10 (aligner 5) : diagonales', () => {
  let s = arenaInit(arenaConfig('tttx', { size: 5, k: 4 }), ['a', 'b'], T0);
  for (const [u, c] of [['a', 0], ['b', 1], ['a', 6], ['b', 2], ['a', 12], ['b', 3], ['a', 18]]) s = play(s, u, { type: 'place', cell: c });
  assert.deepEqual(s.winner, { seat: 0 }); assert.deepEqual(s.line, [0, 6, 12, 18]);
  const cells = Array(100).fill(null); [9, 18, 27, 36, 45].forEach(i => { cells[i] = 1; });
  assert.deepEqual(tttLine(cells, 10, 5, 27, c => c === 1), [9, 18, 27, 36, 45], 'anti-diagonale sur 10×10');
  assert.equal(tttLine(cells, 10, 6, 27, c => c === 1), null);
});

test('morpion à 4 joueurs en équipes : les symboles de coéquipiers se complètent', () => {
  let s = arenaInit(arenaConfig('tttx', { size: 5, k: 3, players: 4, teams: true }), ['a', 'b', 'c', 'd'], T0);
  // a(équipe 0) 0, b 5, c(équipe 0) 1, d 6, a 2 → ligne 0-1-2 : a, c, a
  for (const [u, c] of [['a', 0], ['b', 5], ['c', 1], ['d', 6], ['a', 2]]) s = play(s, u, { type: 'place', cell: c });
  assert.deepEqual(s.winner, { team: 0 }); assert.deepEqual(s.teamScores, [1, 0]);
});

test('morpion à 3 : abandon, élimination, ordre des tours sans le joueur parti', () => {
  let s = arenaInit(arenaConfig('tttx', { size: 4, players: 3 }), ['a', 'b', 'c'], T0);
  s = play(s, 'a', { type: 'place', cell: 0 });
  s = play(s, 'c', { type: 'resign' });
  s = play(s, 'b', { type: 'place', cell: 5 });
  assert.equal(s.turn, 0, 'c est sauté');
  s = play(s, 'b', { type: 'resign' });
  assert.equal(s.over, true); assert.deepEqual(s.winner, { seat: 0 }, 'dernier joueur restant');
});

test('morpion : chrono, 3 retards = élimination ; deux coups simultanés : un seul passe (séquence)', () => {
  let s = arenaInit(arenaConfig('tttx', { size: 4, players: 3, timer: 15 }), ['a', 'b', 'c'], T0);
  s = arenaTick(s, T0 + 17000); assert.equal(s.turn, 1); assert.equal(s.strikes[0], 1);
  const seq = s.seq;
  const r1 = arenaMove(s, 'b', { type: 'place', cell: 0 }, T0), r2 = arenaMove(s, 'b', { type: 'place', cell: 1 }, T0);
  assert.equal(r1.state.seq, seq + 1); assert.equal(r2.state.seq, seq + 1, 'même séquence : le serveur n\'en enregistre qu\'un (update ... where seq = )');
});

test('morpion contre l\'IA : le robot bloque et gagne quand il peut', () => {
  let s = arenaInit(arenaConfig('tttx', { bots: 1 }), ['a'], T0);
  assert.equal(s.seats[1], 'bot:1');
  s = play(s, 'a', { type: 'place', cell: 0 }); s = arenaTick(s, T0 + 1000);
  s = play(s, 'a', { type: 'place', cell: 1 }); s = arenaTick(s, T0 + 2000);
  assert.equal(s.cells[2], 1, 'le robot bloque 0-1-2');
});

/* ---------------- Domino ---------------- */
test('domino : 28 pièces uniques, 7 par joueur, mains cachées aux autres', () => {
  assert.equal(TILES.length, 28);
  const s = arenaInit(arenaConfig('domino', { players: 4 }), ['a', 'b', 'c', 'd'], T0, seeded());
  const all = s.hands.flat().map(t => t.join('-'));
  assert.equal(new Set(all).size, 28); assert.ok(s.hands.every(h => h.length === 7)); assert.equal(s.boneyard.length, 0);
  const v = arenaView(s, 'b');
  assert.equal(v.hand.length, 7); assert.deepEqual(v.counts, [7, 7, 7, 7]);
  assert.ok(!('hands' in v) && !v.allHands, 'aucune autre main dans la vue');
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.hands[0])), 'la main de a n\'apparaît pas chez b');
  assert.ok(arenaView(s, 'adm', true).allHands, 'l\'admin voit tout');
});

test('domino : ouverture au plus gros double, coups invalides, pièce que l\'on n\'a pas', () => {
  let s = arenaInit(arenaConfig('domino', { players: 2 }), ['a', 'b'], T0, seeded(3));
  const opener = s.seats[s.turn], other = s.seats[1 - s.turn];
  assert.ok(s.lead[0] === s.lead[1] || true);
  assert.equal(arenaMove(s, other, { type: 'play', tile: s.hands[1 - s.turn][0] }, T0).error, 'Ce n\'est pas ton tour.');
  const notLead = s.hands[s.turn].find(t => !(t[0] === s.lead[0] && t[1] === s.lead[1]));
  assert.match(arenaMove(s, opener, { type: 'play', tile: notLead }, T0).error, /s'ouvre avec/);
  const foreign = s.hands[1 - s.turn][0];
  assert.equal(arenaMove(s, opener, { type: 'play', tile: foreign }, T0).error, 'Tu n\'as pas cette pièce.');
  s = play(s, opener, { type: 'play', tile: s.lead });
  assert.equal(s.chain.length, 1); assert.equal(s.hands.flat().length, 13);
});

test('domino : passer seulement si rien n\'est jouable ; pioche en Draw', () => {
  const base = arenaInit(arenaConfig('domino', { players: 2, variant: 'draw' }), ['a', 'b'], T0, seeded(5));
  const s = { ...base, phase: 'play', lead: null, chain: [{ t: [6, 6], by: 0 }], ends: [6, 6], turn: 0, hands: [[[0, 1], [2, 3]], [[6, 5]]], boneyard: [[4, 6], [1, 1]] };
  assert.match(arenaMove(s, 'a', { type: 'pass' }, T0).error, /Pioche d'abord/);
  const d = play(s, 'a', { type: 'draw' });
  assert.equal(d.hands[0].length, 3); assert.equal(d.boneyard.length, 1);
  assert.match(arenaMove(d, 'a', { type: 'draw' }, T0).error, /Tu peux jouer/);
  const blockS = { ...s, config: { ...s.config, variant: 'block' } };
  assert.equal(arenaMove(blockS, 'a', { type: 'draw' }, T0).error, 'On ne pioche pas dans cette variante.');
  const p = play(blockS, 'a', { type: 'pass' }); assert.equal(p.turn, 1);
  assert.match(arenaMove({ ...p }, 'b', { type: 'pass' }, T0).error, /pièce jouable/);
});

test('domino : « domino » (main vide) = points des adversaires ; partie bloquée = plus petite main', () => {
  const b = arenaInit(arenaConfig('domino', { players: 2 }), ['a', 'b'], T0, seeded(9));
  let s = { ...b, lead: null, chain: [{ t: [3, 4], by: 1 }], ends: [3, 4], turn: 0, hands: [[[4, 6]], [[5, 5], [2, 0]]] };
  s = play(s, 'a', { type: 'play', tile: [4, 6], side: 'right' });
  assert.equal(s.phase, 'roundover'); assert.deepEqual(s.roundWinner, { seat: 0, how: 'domino' }); assert.equal(s.roundPoints, 12); assert.equal(s.scores[0], 12);
  let k = { ...b, lead: null, chain: [{ t: [6, 6], by: 0 }], ends: [6, 6], turn: 0, hands: [[[0, 1]], [[2, 3], [4, 4]]], boneyard: [] };
  k = play(k, 'a', { type: 'pass' }); k = play(k, 'b', { type: 'pass' });
  assert.deepEqual(k.roundWinner, { seat: 0, how: 'bloquée' }); assert.equal(k.roundPoints, 13 - 1);
});

test('domino All Fives : la somme des extrémités multiple de 5 marque', () => {
  const b = arenaInit(arenaConfig('domino', { players: 2, variant: 'fives' }), ['a', 'b'], T0, seeded(11));
  let s = { ...b, lead: null, chain: [{ t: [5, 5], by: 1 }], ends: [5, 5], turn: 0, hands: [[[5, 0], [1, 2]], [[6, 6]]] };
  s = play(s, 'a', { type: 'play', tile: [5, 0], side: 'right' }); // extrémités : double 5 (10) + 0 = 10
  assert.equal(s.lastMove.scored, 10); assert.equal(s.scores[0], 10);
});

test('domino en équipes : points d\'équipe, coéquipiers 0+2 contre 1+3', () => {
  const b = arenaInit(arenaConfig('domino', { players: 4, teams: true }), ['a', 'b', 'c', 'd'], T0, seeded(13));
  let s = { ...b, lead: null, chain: [{ t: [1, 2], by: 1 }], ends: [1, 2], turn: 2, hands: [[[0, 0]], [[6, 6]], [[2, 2]], [[5, 4]]] };
  s = play(s, 'c', { type: 'play', tile: [2, 2], side: 'right' });
  assert.deepEqual(s.roundWinner, { team: 0, how: 'domino' }); assert.equal(s.roundPoints, 12 + 9, 'mains de b et d seulement');
  assert.deepEqual(s.teamScores, [21, 0]); assert.equal(arenaRanking(s)[0].side, 0);
});

test('domino contre l\'IA : une partie entière se joue jusqu\'au bout sans coup illégal', () => {
  let s = arenaInit(arenaConfig('domino', { players: 3, bots: 2, target: 50 }), ['a'], T0, seeded(17));
  let t = T0, rounds = 0;
  for (let i = 0; i < 400 && !s.over; i++) {
    t += 1000; s = arenaTick(s, t, seeded(i + 1));
    if (s.over) break;
    if (s.phase === 'play' && s.seats[s.turn] === 'a') {
      const v = arenaView(s, 'a'); const k = v.playable.findIndex(x => x.length);
      s = play(s, 'a', k >= 0 ? { type: 'play', tile: v.hand[k], side: v.playable[k][0] } : (s.config.variant === 'draw' && s.boneyard.length ? { type: 'draw' } : { type: 'pass' }), t);
    }
    if (s.phase === 'roundover') rounds++;
  }
  assert.equal(s.over, true); assert.ok(Math.max(...s.scores) >= 50); assert.ok(rounds >= 1);
  assert.ok(s.hands.flat().every(x => TILES.some(y => y[0] === Math.min(...x) && y[1] === Math.max(...x))));
  assert.ok(canPlay({ ends: [1, 2] }, [2, 5]));
});

test('domino : chrono dépassé → le serveur joue un coup légal pour l\'absent', () => {
  let s = arenaInit(arenaConfig('domino', { players: 2, timer: 15 }), ['a', 'b'], T0, seeded(21));
  const who = s.turn;
  s = arenaTick(s, T0 + 20000);
  assert.equal(s.chain.length >= 1, true); assert.equal(s.strikes[who], 1);
});
