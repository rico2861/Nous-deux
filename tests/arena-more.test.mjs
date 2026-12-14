// Nouveaux jeux Arena : Wòch Papye Sizo (2–8), Quiz Ayiti, Othello, Dames, Défi Mémoire.
// Moteur pur : règles, secret des choix, fin de partie avec un gagnant, robots qui terminent toujours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenaConfig, arenaInit, arenaMove, arenaTick, arenaView } from '../shared/arena.js';
import { othelloMoves, damesMoves, damesSetup } from '../shared/arena-more.js';
import { QUIZ_BANK } from '../shared/quiz-ht.js';

const play = (st, uid, m, t = 1000) => { const r = arenaMove(st, uid, m, t); if (r.error) throw new Error(r.error); return r.state; };
const run = st => { let t = 1e6; for (let n = 0; n < 30000 && !st.over; n++) { t += 700; st = arenaTick(st, t); } return st; };

test('chaque nouveau jeu va jusqu\'au bout avec des robots et désigne un gagnant', () => {
  for (const [mode, raw] of [['rpsx', { players: 8 }], ['quiz', { players: 4, count: 5 }], ['othello', { target: 2 }], ['dames', { size: 8 }], ['dames', { size: 10 }], ['memory', { players: 4, pairs: 8 }]]) {
    const c = arenaConfig(mode, raw);
    const st = run(arenaInit({ ...c, bots: c.players }, [], 1e6));
    assert.equal(st.over, true, mode + ' terminé');
    if (mode !== 'quiz') assert.ok(st.winner && st.winner.seat != null, mode + ' a un gagnant');
  }
});

test('Wòch Papye Sizo : choix secret, révélation, points au signe gagnant, lancer nul, champion seul en tête', () => {
  let st = arenaInit(arenaConfig('rpsx', { players: 3, target: 2 }), ['a', 'b', 'c'], 0);
  st = play(st, 'a', { type: 'pick', choice: 'rock' });
  assert.ok(!JSON.stringify(arenaView(st, 'b')).includes('rock'), 'le choix de a reste secret pour b');
  assert.equal(arenaView(st, 'a').myPick, 'rock');
  assert.deepEqual(arenaView(st, 'c').picked, [0]);
  assert.match(arenaMove(st, 'a', { type: 'pick', choice: 'paper' }).error, /déjà/);
  st = play(st, 'b', { type: 'pick', choice: 'scissors' });
  st = play(st, 'c', { type: 'pick', choice: 'scissors' });
  assert.deepEqual(st.roundWinner.seats, [0]); assert.deepEqual(st.scores, [1, 0, 0]);
  st = arenaTick(st, st.nextAt);
  for (const u of ['a', 'b', 'c']) st = play(st, u, { type: 'pick', choice: 'paper' }, st.turnAt);
  assert.equal(st.roundWinner.draw, true, 'un seul signe : nul');
  st = arenaTick(st, st.nextAt);
  st = play(st, 'a', { type: 'pick', choice: 'rock' }, st.turnAt); st = play(st, 'b', { type: 'pick', choice: 'paper' }, st.turnAt); st = play(st, 'c', { type: 'pick', choice: 'scissors' }, st.turnAt);
  assert.equal(st.roundWinner.draw, true, 'trois signes : nul');
  st = arenaTick(st, st.nextAt);
  st = play(st, 'a', { type: 'pick', choice: 'rock' }, st.turnAt); st = play(st, 'b', { type: 'pick', choice: 'scissors' }, st.turnAt); st = play(st, 'c', { type: 'pick', choice: 'scissors' }, st.turnAt);
  assert.equal(st.over, true); assert.deepEqual(st.winner, { seat: 0 });
});

test('Wòch Papye Sizo : absent au chrono → choix au hasard et retard ; 3 retards = éliminé', () => {
  let st = arenaInit(arenaConfig('rpsx', { players: 2, target: 5, timer: 10 }), ['a', 'b'], 0);
  for (let k = 0; k < 3 && !st.over; k++) {
    st = play(st, 'a', { type: 'pick', choice: 'rock' }, st.turnAt);
    st = arenaTick(st, st.deadline + 1500);
    if (!st.over) st = arenaTick(st, st.nextAt);
  }
  assert.equal(st.over, true, 'b éliminé après 3 retards'); assert.deepEqual(st.winner, { seat: 0 });
});

test('Quiz Ayiti : la bonne réponse n\'est jamais envoyée avant la révélation, points et rapidité', () => {
  assert.ok(QUIZ_BANK.length >= 40 && QUIZ_BANK.every(q => q.c.length === 4 && new Set(q.c).size === 4));
  let st = arenaInit(arenaConfig('quiz', { players: 2, count: 5, timer: 20 }), ['a', 'b'], 0);
  const v = arenaView(st, 'a');
  assert.equal(v.qs, undefined); assert.ok(!('a' in v.question)); assert.equal(v.total, 5);
  const good = st.qs[0].a;
  st = play(st, 'a', { type: 'answer', choice: good }, 2000);
  st = play(st, 'b', { type: 'answer', choice: (good + 1) % 4 }, 3000);
  assert.equal(st.phase, 'roundover'); assert.ok(st.scores[0] > 100 && st.scores[0] <= 150); assert.equal(st.scores[1], 0);
  assert.equal(arenaView(st, 'b').reveal.a, good, 'révélée après la question');
});

test('Othello : ouverture standard, coups légaux, retournement', () => {
  let st = arenaInit(arenaConfig('othello', {}), ['a', 'b'], 0);
  assert.equal(othelloMoves(st.cells, st.turn).length, 4);
  assert.match(arenaMove(st, st.seats[st.turn], { type: 'place', cell: 0 }).error, /retourne/);
  const cell = othelloMoves(st.cells, st.turn)[0], who = st.turn;
  st = play(st, st.seats[who], { type: 'place', cell });
  assert.equal(st.cells.filter(c => c === who).length, 4);
});

test('Dames : prise obligatoire et maximale, promotion en dame', () => {
  assert.equal(damesSetup(10).filter(Boolean).length, 40); assert.equal(damesSetup(8).filter(Boolean).length, 24);
  // position construite : un pion blanc peut prendre deux pions noirs d'affilée ; une prise simple existe aussi
  const n = 8, cells = Array(64).fill(null), at = (r, c) => r * n + c;
  cells[at(6, 1)] = 'a'; cells[at(5, 2)] = 'b'; cells[at(3, 4)] = 'b'; cells[at(6, 7)] = 'a'; cells[at(5, 6)] = 'b'; cells[at(0, 1)] = 'b';
  const mv = damesMoves(cells, n, 0);
  assert.ok(mv.length >= 1 && mv.every(m => m.caps.length === 2), 'seule la rafle la plus longue est permise');
  let st = arenaInit(arenaConfig('dames', { size: 8 }), ['a', 'b'], 0);
  st = { ...st, cells, white: 0, turn: 0 };
  assert.match(arenaMove(st, 'a', { type: 'move', path: [at(6, 7), at(4, 5)] }).error, /obligatoire/);
  st = play(st, 'a', { type: 'move', path: mv[0].path });
  assert.equal(st.cells.filter(c => c === 'b').length, 2);
  // promotion
  const c2 = Array(64).fill(null); c2[at(1, 2)] = 'a'; c2[at(7, 0)] = 'b';
  let s2 = { ...arenaInit(arenaConfig('dames', { size: 8 }), ['a', 'b'], 0), cells: c2, white: 0, turn: 0 };
  s2 = play(s2, 'a', { type: 'move', path: [at(1, 2), at(0, 1)] });
  assert.equal(s2.cells[at(0, 1)], 'A', 'pion devenu dame');
});

test('Défi Mémoire : cartes cachées, paire = rejouer, erreur = cartes refermées puis joueur suivant', () => {
  let st = arenaInit(arenaConfig('memory', { players: 2, pairs: 8 }), ['a', 'b'], 0);
  assert.ok(arenaView(st, 'b').cards.every(c => c === null)); assert.equal(arenaView(st, 'b').deck, undefined);
  const p = st.turn, u = st.seats[p], d = st.deck;
  const i = 0, j = d.indexOf(d[0], 1), k = d.findIndex(f => f !== d[0]);
  st = play(st, u, { type: 'flip', cell: i }); st = play(st, u, { type: 'flip', cell: j });
  assert.equal(st.pairs[p], 1); assert.equal(st.turn, p, 'paire : il rejoue');
  const x = d.findIndex((f, n) => n !== i && n !== j && st.found[n] == null), y = d.findIndex((f, n) => n !== x && st.found[n] == null && f !== d[x]);
  st = play(st, u, { type: 'flip', cell: x }); st = play(st, u, { type: 'flip', cell: y });
  assert.ok(st.peek); assert.match(arenaMove(st, u, { type: 'flip', cell: k }).error || '', /referment|tour|cachée/);
  st = arenaTick(st, st.peek.until + 10);
  assert.equal(st.turn, 1 - p); assert.equal(st.open.length, 0);
});
