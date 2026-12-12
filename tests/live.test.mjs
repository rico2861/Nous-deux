// Moteur « en direct » et règles de Ceci ou cela (cahier des charges, jeu 1, sections 1.2 et 1.7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { init, advance, act, view, turnOf, RULES, T, mult } from '../shared/live.js';

const P = [{ id: 'r' }, { id: 'n' }];
const items = Array.from({ length: 10 }, () => ({ q: 'A ou B ?', o: ['A', 'B'] })).concat([{ q: 'A, B ou C ?', o: ['A', 'B', 'C'], final: true }]);
const score = RULES.tot.score;

test('multiplicateur de série : ×1, ×1,5, ×2, ×2,5 puis ×3', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(mult), [1, 1.5, 2, 2.5, 3, 3, 3]);
});

test('T1.2 : série de 4, accord en 3 s → série 5, 300 points', () => {
  const r = score({ choices: [0, 0], times: [3000, 1000], live: true, flash: false, final: false, streak: 4 });
  assert.equal(r.streak, 5); assert.equal(r.points, 300);
});

test('T1.3 : finale, accord en 2 s → (100 + 20) × 2 = 240', () => {
  assert.equal(score({ choices: [2, 2], times: [2000, 1500], live: true, flash: false, final: true, streak: 0 }).points, 240);
});

test('désaccord ou absence : 0 point, série remise à 0', () => {
  assert.deepEqual([score({ choices: [0, 1], times: [1, 1], live: true, streak: 3 }), score({ choices: [0, null], times: [1, null], live: true, streak: 3 })].map(x => [x.points, x.streak]), [[0, 0], [0, 0]]);
});

test('à ton rythme : ni bonus de vitesse ni manche éclair', () => {
  assert.equal(score({ choices: [1, 1], times: [null, null], live: false, flash: true, final: false, streak: 0 }).points, 100);
});

test('plus de 2 joueurs : accord partiel = 100 × (groupe − 1) / (n − 1), série perdue', () => {
  const r = score({ choices: [0, 0, 1], times: [1, 1, 1], live: true, streak: 2 });
  assert.equal(r.points, 50); assert.equal(r.streak, 0);
});

// Rejoue la partie d'exemple du cahier : 1 300 points, meilleure série 3, 8 accords
test('partie complète du cahier : 1 300 points, « En phase »', () => {
  const plan = [['A', 'A', 1800, 2200], ['B', 'B', 2900, 1500], ['A', 'B', 1200, 3000], ['A', 'A', 1400, 2000], ['B', 'B', 2600, 2800],
    ['B', 'B', 2000, 1900], ['A', null, 2200, null], ['A', 'A', 1100, 1600], ['A', 'A', 2400, 2300], ['A', 'B', 3900, 4100], ['A', 'A', 4200, 5000]];
  let t = 1_000_000;
  let st = init('tot', P, { live: true, now: t, rand: () => 0.3, n: 11 }); // 3 + floor(0,3 × 5) = 4 → manche éclair = 5e manche
  assert.equal(st.flash, 4);
  const seen = () => ({ r: t, n: t });
  for (const p of ['r', 'n']) st = act(st, p, 'ready', {}, t, items).state;
  st = advance(st, t, seen());
  plan.forEach(([a, b, ta, tb], r) => {
    assert.equal(st.phase, 'open'); assert.equal(st.round, r);
    const o = st.opened_at;
    const c = x => (x === null ? null : 'ABC'.indexOf(x));
    if (a !== null) { t = o + ta; st = act(st, 'r', 'answer', { round: r, choice: c(a) }, t, items).state; }
    if (b !== null) { t = o + tb; st = act(st, 'n', 'answer', { round: r, choice: c(b) }, t, items).state; }
    t = Math.max(t, st.deadline_at + T.GRACE_MS + 1);
    st = advance(st, t, seen());
    assert.equal(st.phase, 'reveal');
    t = st.phase_until; st = advance(st, t, seen());
  });
  assert.equal(st.phase, 'results');
  assert.equal(st.score.total, 1300); assert.equal(st.score.best, 3); assert.equal(st.score.matches, 8);
  assert.equal(RULES.tot.title(st.score.total), 'En phase');
  assert.deepEqual(st.results.map(x => x.points), [120, 150, 0, 120, 200, 220, 0, 120, 170, 0, 200]);
});

test('réponse secrète, unique, refusée après l\'échéance + 500 ms', () => {
  let t = 0;
  let st = advance(init('tot', P, { live: true, now: t, n: 11 }), T.INTRO_MS, {});
  t = st.opened_at + 100;
  st = act(st, 'r', 'answer', { round: 0, choice: 1 }, t, items).state;
  const vn = view(st, 'n');
  assert.deepEqual(vn.answered, ['r']); assert.equal(vn.mine, null);
  assert.equal(JSON.stringify(vn).includes('"c":1'), false, 'le choix de Richo n\'apparaît nulle part pour Nadia');
  assert.equal(act(st, 'r', 'answer', { round: 0, choice: 0 }, t, items).error.code, 'ALREADY_ANSWERED');
  assert.equal(act(st, 'n', 'answer', { round: 0, choice: 5 }, t, items).error.code, 'INVALID_ANSWER');
  assert.equal(act(st, 'n', 'answer', { round: 0, choice: 0 }, st.deadline_at + 501, items).error.code, 'DEADLINE_PASSED');
  assert.ok(act(st, 'n', 'answer', { round: 0, choice: 0 }, st.deadline_at + 499, items).state, 'tolérance réseau de 500 ms');
  assert.equal(act(st, 'x', 'answer', { round: 0, choice: 0 }, t, items).error.code, 'NOT_PLAYER');
});

test('pause si un joueur disparaît en direct, reprise avec une échéance pleine, ou passage à ton rythme', () => {
  let t = 0;
  let st = advance(init('tot', P, { live: true, now: 0, n: 11 }), T.INTRO_MS, {});
  t = st.opened_at + 200; st = act(st, 'r', 'answer', { round: 0, choice: 0 }, t, items).state;
  t += 1000;
  st = advance(st, t, { r: t, n: t - T.AWAY_MS - 1 });
  assert.equal(st.phase, 'paused');
  assert.equal(turnOf(st, 'r')[0], 'me');
  const back = advance(st, t + 5000, { r: t + 5000, n: t + 4000 });
  assert.equal(back.phase, 'open'); assert.equal(back.round, 0);
  assert.equal(back.deadline_at - back.opened_at, 5000, 'nouvelle échéance pleine');
  assert.ok(back.ans['0:r'], 'la réponse déjà donnée est gardée');
  const asy = act(st, 'r', 'async', {}, t + 60000, items).state;
  assert.equal(asy.rhythm, 'async'); assert.equal(asy.deadline_at, null); assert.equal(asy.flash, null);
});

test('à ton rythme : pas d\'échéance, la manche se révèle quand tout le monde a répondu', () => {
  let st = init('tot', P, { live: false, now: 0, n: 11 });
  assert.equal(st.flash, null);
  st = advance(st, T.INTRO_MS, {});
  st = act(st, 'r', 'answer', { round: 0, choice: 0 }, st.opened_at + 1, items).state;
  st = advance(st, 10 * 86400000, {});
  assert.equal(st.round, 0, 'rien ne bouge sans la réponse de Nadia, même des jours plus tard');
  st = act(st, 'n', 'answer', { round: 0, choice: 0 }, 10 * 86400000, items).state;
  st = advance(st, 10 * 86400000, {});
  assert.equal(st.round, 1); assert.equal(st.results[0].points, 100);
});

test('réactions : seulement sur une manche révélée, une par joueur', () => {
  let st = advance(init('tot', P, { live: true, now: 0, n: 11 }), T.INTRO_MS, {});
  assert.equal(act(st, 'r', 'react', { round: 0, emoji: '🔥' }, 1, items).error.code, 'NOT_REVEALED');
  st = act(st, 'r', 'answer', { round: 0, choice: 0 }, st.opened_at, items).state;
  st = advance(act(st, 'n', 'answer', { round: 0, choice: 0 }, st.opened_at, items).state, st.opened_at, {});
  st = act(st, 'n', 'react', { round: 0, emoji: '🔥' }, st.opened_at, items).state;
  assert.equal(st.reactions['0:n'], '🔥');
  assert.equal(act(st, 'n', 'react', { round: 0, emoji: '😂' }, 1, items).error.code, 'ALREADY_REACTED');
  assert.equal(act(st, 'r', 'react', { round: 0, emoji: '💩' }, 1, items).error.code, 'INVALID_REACTION');
});

/* ---------------- Qui de nous deux ? ---------------- */
const W = Array.from({ length: 9 }, (_, k) => ({ q: k === 5 ? 'Qui de nous deux est le plus têtu ?' : 'Qui s\'endort devant les films ?' })).concat([{ q: 'Qui de nous deux a fait le premier pas ?', final: true }]);

test('Qui de nous deux : cartes surprises sur deux manches distinctes, « À l\'envers » seulement sur « le plus »', () => {
  for (let k = 0; k < 200; k++) {
    const st = init('who', P, { live: true, now: 0, n: 10, items: W });
    const rs = Object.keys(st.cards).map(Number);
    assert.equal(rs.length, 2); assert.notEqual(rs[0], rs[1]);
    for (const r of rs) { assert.ok(r >= 2 && r <= 7); if (st.cards[r] === 'flip') assert.equal(r, 5); }
  }
});

test('Qui de nous deux : partie complète, 900 points, désignations et aveux', () => {
  let t = 0;
  let st = init('who', P, { live: true, now: 0, n: 10, items: W });
  st = { ...st, cards: { 2: 'double', 5: 'flip' } };
  const plan = [[0, 0], [1, 0], [1, 1], [0, 0], [0, 1], [1, 1], [1, 1], [0, null], [0, 0], [1, 1]];
  st = advance(st, T.INTRO_MS, {}); t = T.INTRO_MS;
  plan.forEach(([a, b], r) => {
    assert.equal(st.round, r); t = st.opened_at + 1000;
    st = act(st, 'r', 'answer', { round: r, choice: a }, t, W).state;
    if (b != null) st = act(st, 'n', 'answer', { round: r, choice: b }, t, W).state;
    t = Math.max(t, st.deadline_at + T.GRACE_MS + 1); st = advance(st, t, {});
    assert.equal(st.phase, 'reveal');
    if (r === 1) { // désaccord : chacun peut se justifier, puis « Continuer » pour tous
      assert.equal(st.phase_until - st.reveal_at, 9000, 'temps de discussion après un désaccord');
      st = act(st, 'n', 'say', { round: 1, text: '  Tu sais très bien que c\'est toi ! ' }, t, W).state;
      assert.equal(st.says['1:n'], 'Tu sais très bien que c\'est toi !');
      assert.equal(act(st, 'n', 'say', { round: 1, text: 'encore' }, t, W).error.code, 'ALREADY_SAID');
      st = act(st, 'r', 'next', {}, t, W).state; st = act(st, 'n', 'next', {}, t, W).state;
      st = advance(st, t, {}); assert.equal(st.phase, 'open', 'tout le monde a continué : manche suivante sans attendre');
      return;
    }
    if (r === 0) assert.equal(act(st, 'r', 'say', { round: 0, text: 'pas juste' }, t, W).error.code, 'NO_DEBATE');
    t = st.phase_until; st = advance(st, t, {});
  });
  assert.equal(st.phase, 'results');
  assert.deepEqual(st.results.map(x => x.points), [100, 0, 200, 100, 0, 100, 100, 0, 100, 200]);
  assert.equal(st.score.total, 900); assert.equal(RULES.who.title(900), 'Même version des faits');
  const ex = RULES.who.extra(st);
  assert.deepEqual(ex, { r: { named: 9, self: 5 }, n: { named: 10, self: 5 } });
  assert.equal(RULES.who.legacy(st, 1), 'n', 'historique : identifiant du joueur désigné');
});

test('Qui de nous deux : on ne peut désigner qu\'un joueur de la partie', () => {
  let st = advance(init('who', P, { live: true, now: 0, n: 10, items: W }), T.INTRO_MS, {});
  assert.equal(act(st, 'r', 'answer', { round: 0, choice: 2 }, st.opened_at, W).error.code, 'INVALID_ANSWER');
  assert.ok(act(st, 'r', 'answer', { round: 0, choice: 1 }, st.opened_at, W).state);
});
