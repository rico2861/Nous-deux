import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initBoard, applyMove, publicBoard, tickBoard, C4_TURN_MS, HANG_MAX, HANG_CATS } from '../shared/boards.js';

const play = (s, moves, secret) => { for (const [p, b] of moves) { const r = applyMove(s, p, b, secret); assert.ok(r.state, r.error); s = r.state; if (r.secret !== undefined) secret = r.secret; } return [s, secret]; };

test('Morpion Chaos : le 4e pion efface le plus ancien, match en 3 manches gagnantes', () => {
  let s = initBoard('ttt', 0);
  s = applyMove(s, 0, { action: 'option', variant: 'chaos' }).state;
  [s] = play(s, [[0, { cell: 0 }], [1, { cell: 4 }], [0, { cell: 8 }], [1, { cell: 2 }], [0, { cell: 6 }], [1, { cell: 7 }]]);
  assert.equal(s.cells[0], 0);
  [s] = play(s, [[0, { cell: 1 }]]); // 4e pion de Richo : la case 0 se libère
  assert.equal(s.cells[0], null); assert.deepEqual(s.order[0], [8, 6, 1]);
  assert.equal(applyMove(s, 1, { action: 'option', variant: 'classic' }).error, 'Les réglages se choisissent avant le premier coup du match.');
  // match : premier à 3 manches
  let m = initBoard('ttt', 0);
  for (let k = 0; k < 3; k++) {
    // Richo (0) gagne chaque manche, qu'il commence ou non
    [m] = play(m, m.turn === 0 ? [[0, { cell: 0 }], [1, { cell: 3 }], [0, { cell: 1 }], [1, { cell: 4 }], [0, { cell: 2 }]] : [[1, { cell: 3 }], [0, { cell: 0 }], [1, { cell: 4 }], [0, { cell: 1 }], [1, { cell: 8 }], [0, { cell: 2 }]]);
    if (k < 2) { assert.equal(m.match, undefined); m = applyMove(m, 0, { action: 'next' }).state; }
  }
  assert.equal(m.match, 0, 'match gagné au 3e point'); assert.deepEqual(m.scores, [3, 0]);
  const n = applyMove(m, 0, { action: 'next' }).state;
  assert.deepEqual(n.scores, [0, 0], 'nouveau match'); assert.equal(n.matches[m.match], 1);
});

test('Puissance 4 Duel : chrono par coup, objectif secret caché, match en 2 manches', () => {
  let s = initBoard('c4', 0, { now: 0, goals: ['centre', 'bords'] });
  s = applyMove(s, 0, { action: 'option', timer: true, now: 1000 }).state;
  assert.equal(tickBoard(s, 1000 + C4_TURN_MS - 1), s);
  const t = tickBoard(s, 1000 + C4_TURN_MS + 1);
  assert.equal(t.turn, 1, 'sans coup à temps, le tour passe'); assert.equal(t.skips, 1);
  assert.equal(publicBoard(s, 0).goals[1], null, 'l\'objectif de l\'autre reste secret');
  // Richo joue 4 fois au centre : victoire en colonne, objectif « centre » réussi
  [s] = play(s, [[0, { col: 3, now: 2 }], [1, { col: 0, now: 3 }], [0, { col: 3, now: 4 }], [1, { col: 6, now: 5 }], [0, { col: 3, now: 6 }], [1, { col: 0, now: 7 }], [0, { col: 3, now: 8 }]]);
  assert.equal(s.winner, 0); assert.deepEqual(s.got, [true, true]); assert.deepEqual(s.bonus, [1, 1]);
  assert.equal(s.match, undefined, 'il faut 2 manches');
  assert.deepEqual(publicBoard(s, 0).goals, ['centre', 'bords'], 'révélés en fin de manche');
});

test('Pendu : catégorie, indice payant, points selon les cœurs restants', () => {
  let s = initBoard('hang', 0), secret;
  assert.equal(applyMove(s, 0, { action: 'word', cat: 'Inconnue' }).error, 'Catégorie inconnue.');
  let r = applyMove(s, 0, { action: 'word', cat: 'Voyage', rand: 0 });
  s = r.state; secret = r.secret;
  assert.equal(secret, HANG_CATS.Voyage[0]); assert.equal(s.cat, 'Voyage');
  assert.equal(publicBoard(s, 1, secret).word, null);
  r = applyMove(s, 1, { action: 'hint', rand: 0 }, secret); s = r.state;
  assert.equal(s.wrong, 1); assert.ok(s.hint);
  assert.equal(applyMove(s, 1, { action: 'hint' }, secret).error, 'Un seul indice par manche.');
  s = applyMove(s, 1, { guess: secret }, secret).state;
  assert.equal(s.winner, 1); assert.equal(s.points, HANG_MAX - 1); assert.equal(s.scores[1], HANG_MAX - 1);
  // échec : celui qui a choisi le mot marque autant que de lettres encore cachées
  let h = initBoard('hang', 0); r = applyMove(h, 0, { action: 'word', word: 'Mangue' }); h = r.state;
  for (const L of 'BCDFHIJ') h = applyMove(h, 1, { letter: L }, 'Mangue').state;
  assert.equal(h.winner, 0); assert.equal(h.points, 6); assert.equal(h.scores[0], 6);
});
