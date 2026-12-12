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

/* ---------------- Je n'ai jamais — Confession ou bluff ---------------- */
const NV = Array.from({ length: 8 }, (_, k) => ({ q: 'Je n\'ai jamais… dansé sous la pluie', o: ['Je l\'ai déjà fait', 'Jamais'], final: k === 7 }));

test('Je n\'ai jamais : annonce, jugement, bluffs, partie complète de l\'exemple', () => {
  // [vérité R, bluff R, vérité N (null = pas d'annonce), bluff N, R croit N ?, N croit R ?]
  const plan = [['done', false, 'never', false, true, true], ['never', true, 'done', false, true, true], ['done', false, 'done', true, false, true],
    ['never', false, 'never', false, false, true], ['done', true, 'never', true, true, false], ['never', false, null, false, null, true],
    ['done', false, 'never', false, true, false], ['never', true, 'done', false, true, true]];
  let st = advance(init('never', P, { live: true, now: 0, n: 8, items: NV }), T.INTRO_MS, {});
  let t;
  plan.forEach(([tr, br, tn, bn, jr, jn], r) => {
    assert.equal(st.round, r); assert.equal(st.step, 0);
    t = st.opened_at + 500;
    assert.equal(view(st, 'r').pub.claims, undefined, 'à l\'annonce, rien n\'est public');
    st = act(st, 'r', 'answer', { round: r, step: 0, truth: tr, bluff: br }, t, NV).state;
    if (tn) st = act(st, 'n', 'answer', { round: r, step: 0, truth: tn, bluff: bn }, t, NV).state;
    else { t = st.deadline_at + T.GRACE_MS + 1; }
    st = advance(st, t, {});
    assert.equal(st.step, 1, 'étape du jugement'); t = st.opened_at + 300;
    const vr = view(st, 'r');
    if (tn) {
      assert.equal(vr.pub.claims.n, bn ? (tn === 'done' ? 'never' : 'done') : tn, 'Richo voit l\'annonce de Nadia');
      assert.equal(typeof vr.pub.claims.n, 'string', 'seulement son annonce, jamais sa vérité ni son bluff');
      assert.equal(vr.pub.mine.truth, tr); assert.equal('ans' in vr, false);
    } else assert.equal(vr.needs, false, 'rien à juger sans annonce');
    if (jr !== null) st = act(st, 'r', 'answer', { round: r, step: 1, believe: jr }, t, NV).state;
    else assert.equal(act(st, 'r', 'answer', { round: r, step: 1, believe: true }, t, NV).error.code, 'NOTHING_TO_DO');
    st = act(st, 'n', 'answer', { round: r, step: 1, believe: jn }, t, NV).state;
    st = advance(st, t, {});
    assert.equal(st.phase, 'reveal');
    if (r === 0) assert.ok(act(st, 'n', 'say', { round: 0, text: 'C\'était à Jacmel, sous une averse !' }, t, NV).state, 'anecdote possible même sans désaccord');
    st = advance(st, st.phase_until, {});
  });
  assert.equal(st.phase, 'results');
  assert.deepEqual(st.results.map(x => [x.per.r, x.per.n]), [[100, 100], [250, 0], [100, 100], [0, 150], [0, 250], [0, 100], [150, 0], [500, 0]]);
  assert.deepEqual(st.score.per, { r: 1100, n: 700 });
  assert.equal(RULES.never.title(0, st), 'Maître du bluff');
  const ex = RULES.never.extra(st);
  assert.equal(ex.winner, 'r');
  assert.deepEqual(ex.r, { bluffs: 3, fooled: 2, right: 5, done: 4 });
  assert.deepEqual(ex.n, { bluffs: 2, fooled: 1, right: 5, done: 3 });
  assert.equal(RULES.never.validate(st, 'r', 0, { truth: 'done', bluff: true }).error[1], 'NO_BLUFF_LEFT', '3 bluffs maximum');
  assert.deepEqual(st.results[1].a, { r: 1, n: 0 }, 'historique : vraie réponse au format existant (0 = déjà fait, 1 = jamais)');
});

/* ---------------- Tu me connais ? — Mission : devine-moi ---------------- */
const KN = Array.from({ length: 6 }, () => ({ q: 'Mon choix pour ce soir ?', o: ['Pizza', 'Griot', 'Sushi', 'Salade'] })).concat([{ q: 'Mon plat préféré ?', o: null, open: true, final: true }]);

test('Tu me connais ? : rôles alternés, valeur croissante, indice, série, finale ouverte validée par l\'autre', () => {
  // [réponse de la cible, devinette, indice ?] ; cible : r aux manches 1, 3, 5 ; n aux manches 2, 4, 6
  const plan = [[1, 1, false], [0, 2, false], [3, 3, false], [2, 2, true], [0, 0, false], [1, 1, false]];
  let st = advance(init('know', P, { live: true, now: 0, n: 7, items: KN }), T.INTRO_MS, {});
  let t;
  plan.forEach(([ans, guess, hint], r) => {
    const c = r % 2 ? 'n' : 'r', g = r % 2 ? 'r' : 'n';
    t = st.opened_at + 300;
    assert.equal(act(st, g, 'answer', { round: r, step: 0, choice: 0 }, t, KN).error.code, 'NOTHING_TO_DO', 'le devineur attend la réponse de la cible');
    st = advance(act(st, c, 'answer', { round: r, step: 0, choice: ans }, t, KN).state, t, {});
    assert.equal(st.step, 1); t = st.opened_at + 300;
    assert.equal(view(st, g).pub.cible, c);
    assert.equal(JSON.stringify(view(st, g)).includes('"c":' + ans + ',"hint"'), false, 'la réponse de la cible reste cachée');
    if (hint) {
      st = act(st, g, 'hint', {}, t, KN).state;
      const removed = view(st, g).pub.hint;
      assert.equal(removed.length, 2); assert.ok(!removed.includes(ans), 'l\'indice ne retire jamais la bonne réponse');
      assert.equal(act(st, g, 'answer', { round: r, step: 1, choice: removed[0] }, t, KN).error.code, 'INVALID_ANSWER');
    }
    assert.equal(act(st, c, 'hint', {}, t, KN).error.code, 'NO_HINT');
    st = advance(act(st, g, 'answer', { round: r, step: 1, choice: guess }, t, KN).state, t, {});
    assert.equal(st.phase, 'reveal'); st = advance(st, st.phase_until, {});
  });
  // finale : Richo « Griot » (pense que Nadia dira « lambi ») ; Nadia « Lambi en sauce » (pense que Richo dira « le griot »)
  assert.equal(st.round, 6); t = st.opened_at + 300;
  st = act(st, 'r', 'answer', { round: 6, step: 0, own: 'Griot', guess: 'lambi' }, t, KN).state;
  st = advance(act(st, 'n', 'answer', { round: 6, step: 0, own: 'Lambi en sauce', guess: 'le griot' }, t, KN).state, t, {});
  assert.equal(st.step, 1);
  assert.equal(view(st, 'r').needs, false, '« le griot » = « Griot » : validé d\'office');
  assert.equal(view(st, 'n').pub.judge.guess, 'lambi', 'Nadia juge la supposition de Richo à son sujet');
  st = advance(act(st, 'n', 'answer', { round: 6, step: 1, verdict: 'close' }, st.opened_at + 10, KN).state, st.opened_at + 10, {});
  assert.equal(st.phase, 'reveal');
  st = advance(st, st.phase_until, {});
  assert.equal(st.phase, 'results');
  // n devine aux manches 1, 3, 5 : 100, 150 (+50 série), 200 (+50) ; r aux manches 2, 4, 6 : 0, 75 (indice), 200 (+50)
  assert.deepEqual(st.results.map(x => [x.per.r, x.per.n]), [[0, 100], [0, 0], [0, 200], [75, 0], [0, 250], [250, 0], [150, 300]]);
  assert.deepEqual(st.score.per, { r: 475, n: 850 });
  const ex = RULES.know.extra(st);
  assert.equal(ex.winner, 'n'); assert.deepEqual(ex.r, { right: 2, tries: 3, hints: 1, final: 'close' }); assert.deepEqual(ex.n, { right: 3, tries: 3, hints: 0, final: 'yes' });
});

/* ---------------- Pierre, feuille, ciseaux — Le duel des réflexes ---------------- */
test('Pierre, feuille, ciseaux : premier à 3, égalités rejouées, coup inversé, absence = coup perdu', () => {
  const items = RULES.rps.items(15);
  let st = init('rps', P, { live: true, now: 0, rand: () => 0, items }); // coup inversé au 3e coup (index 2)
  assert.equal(st.flip, 2);
  st = advance(st, T.INTRO_MS, {});
  // 0 pierre, 1 feuille, 2 ciseaux : [Richo, Nadia]
  const plan = [[1, 0], [0, 0], [0, 1], [2, null], [2, 0], [1, 2], [0, 2]];
  const winners = [];
  for (const [a, b] of plan) {
    if (st.phase === 'results') break;
    const r = st.round, t = st.opened_at + 400;
    st = act(st, 'r', 'answer', { round: r, choice: a }, t, items).state;
    if (b != null) st = act(st, 'n', 'answer', { round: r, choice: b }, t, items).state;
    st = advance(st, b == null ? st.deadline_at + T.GRACE_MS + 1 : t, {});
    winners.push(st.results.at(-1).win);
    st = advance(st, st.phase_until, {});
  }
  // feuille>pierre : R ; égalité ; coup inversé, pierre contre feuille : la pierre gagne : R ; Nadia absente : R → 3-0
  assert.deepEqual(winners.slice(0, 4), ['r', null, 'r', 'r']);
  assert.equal(st.phase, 'results', 'Richo atteint 3 points : fin du match sans jouer la suite');
  assert.equal(st.results.length, 4);
  assert.deepEqual(st.score.per, { r: 3, n: 0 });
  const ex = RULES.rps.extra(st);
  assert.equal(ex.winner, 'r'); assert.equal(ex.r.fav, 'pierre'); assert.equal(ex.n.played, 3);
  assert.equal(RULES.rps.legacy(st, 2), 'ciseaux');
});

/* ---------------- Tu préfères… version coquine (18+) ---------------- */
const WH = Array.from({ length: 8 }, (_, k) => ({ q: 'Tu préfères… a ou b ?', o: ['A', 'B'], tiers: [0, 1, 2].map(t => ({ q: 'palier ' + t, o: ['A', 'B'] })), final: k === 7 }));

test('Tu préfères coquin : limite secrète la plus douce, montée progressive, passer et baisser sans pénalité, paris', () => {
  let st = init('wyrhot', P, { live: true, now: 0, n: 8, items: WH });
  assert.equal(act(st, 'r', 'ready', {}, 1, WH).error.code, 'LEVEL_REQUIRED');
  st = act(st, 'r', 'ready', { level: 'audacieux' }, 1, WH).state;
  st = act(st, 'n', 'ready', { level: 'intime' }, 1, WH).state;
  assert.equal(view(st, 'r').myLevel, 2); assert.equal(JSON.stringify(view(st, 'r')).includes('"levels"'), false, 'la limite de l\'autre reste secrète');
  st = advance(st, 2, {});
  assert.equal(st.cap, 1, 'la partie suit la limite la plus douce');
  // [choix R, prédit R, pari R, choix N, prédit N, pari N]
  const plan = [[0, 0, false, 0, 0, false], [1, 1, true, 0, 1, false], [0, 1, false, 1, 0, false], 'skip', [1, 1, true, 1, 1, false], 'lower', [0, 0, false, 0, 1, false], [1, 0, false, 1, 1, true]];
  const tiers = [];
  plan.forEach((x, r) => {
    assert.equal(st.round, r); const t = st.opened_at + 500;
    tiers.push(st.roundTier[r]);
    if (x === 'skip') {
      st = act(st, 'r', 'answer', { round: r, choice: 1, predict: 1 }, t, WH).state;
      st = act(st, 'n', 'skip', { round: r }, t, WH).state;
      assert.equal(st.ans[r + ':r'], undefined, 'les réponses d\'une manche passée sont effacées');
    } else if (x === 'lower') {
      st = act(st, 'r', 'lower', {}, t, WH).state; // la manche en cours (intime) dépasse la nouvelle limite (doux) : passée
      assert.equal(st.cap, 0);
    } else {
      const [cr, pr, br, cn, pn, bn] = x;
      st = act(st, 'r', 'answer', { round: r, choice: cr, predict: pr, bet: br }, t, WH).state;
      st = act(st, 'n', 'answer', { round: r, choice: cn, predict: pn, bet: bn }, t, WH).state;
    }
    st = advance(st, t, {});
    assert.equal(st.phase, 'reveal'); st = advance(st, st.phase_until, {});
  });
  assert.deepEqual(tiers, [0, 0, 0, 1, 1, 1, 0, 0], 'montée progressive, plafonnée puis abaissée');
  assert.equal(st.phase, 'results');
  // manche 1 : même envie, deux prédictions justes : 150 / 150 ; 2 : R pari perdu −50, N juste 100 ; 3 : R juste 100, N juste 100 ;
  // 4 passée ; 5 : R pari gagné 200 + même envie 50, N juste 100 + 50 ; 6 passée (intensité baissée) ;
  // 7 : R juste 100 + 50, N faux 50 ; finale ×2 : R faux 0 + même envie 100, N pari gagné 400 + 100
  assert.deepEqual(st.results.map(x => [x.per.r, x.per.n]), [[150, 150], [-50, 100], [100, 100], [0, 0], [250, 150], [0, 0], [150, 50], [100, 500]]);
  assert.ok(st.results[3].skipped && st.results[5].skipped);
  assert.deepEqual(st.score.per, { r: 700, n: 1050 });
  assert.equal(RULES.wyrhot.validate({ ...st, results: [{ bets: { r: true } }, { bets: { r: true } }] }, 'r', 0, { choice: 0, predict: 0, bet: true }).error[1], 'NO_BET_LEFT');
  const ex = RULES.wyrhot.extra(st);
  assert.equal(ex.winner, 'n'); assert.equal(ex.same, 4); assert.equal(ex.skipped, 2);
});

/* ---------------- Action ou vérité — La roulette infernale ---------------- */
test('Action ou vérité : choix ou roue, défi écrit par l\'autre, photo obligatoire pour une action, joker, duel, surprise, validation', () => {
  const items = RULES.truth.items(6);
  let st = init('truth', P, { live: true, now: 0, items });
  // graine choisie pour que la roue donne un duel au tour 4 et une surprise au tour 5
  let seed = 1;
  const sd = (k) => { let t = (seed + k * 0x6d2b79f5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  while (!(sd(31) >= 0.7 && sd(31) < 0.85 && sd(41) >= 0.85)) seed++;
  st = advance({ ...st, seed }, T.INTRO_MS, {});
  let t = 0;
  const go = (who, payload) => { t = st.opened_at + 200; const a = act(st, who, 'answer', { round: st.round, step: st.step, ...payload }, t, items); assert.ok(a.state, JSON.stringify(a.error)); st = advance(a.state, t, {}); };
  const timeout = () => { t = st.deadline_at + T.GRACE_MS + 1; st = advance(st, t, {}); };
  const endTour = () => { assert.equal(st.phase, 'reveal'); st = advance(st, st.phase_until, {}); };

  // tour 1 : Richo choisit vérité, Nadia écrit, Richo répond, Nadia valide
  assert.equal(view(st, 'r').pub.player, 'r');
  assert.equal(act(st, 'n', 'answer', { round: 0, step: 0, pick: 'verite' }, st.opened_at, items).error.code, 'NOTHING_TO_DO');
  go('r', { pick: 'verite' }); assert.equal(st.tv[0].writer, 'n');
  assert.equal(view(st, 'r').pub.tv.prompt, null, 'le défi reste secret pendant qu\'il est écrit');
  go('n', { text: 'Quel est ton plus grand rêve ?' });
  assert.equal(view(st, 'r').pub.tv.prompt, 'Quel est ton plus grand rêve ?');
  go('r', { text: 'Ouvrir un restaurant à Jacmel' });
  go('n', { ok: true, emoji: '❤️' }); endTour();

  // tour 2 : Nadia choisit action ; une réponse écrite est refusée : il faut une photo
  go('n', { pick: 'action' }); go('r', { text: 'Envoie une photo de ton café' });
  assert.equal(act(st, 'n', 'answer', { round: 1, step: 2, text: 'voilà' }, st.opened_at, items).error.code, 'PHOTO_REQUIRED');
  assert.equal(act(st, 'n', 'answer', { round: 1, step: 2, media: 'm_x' }, st.opened_at, items).error.code, 'PHOTO_REQUIRED', 'une photo déclarée par le client ne compte pas');
  go('n', { media: 'm_abc', caption: 'Mon café', trusted: true });
  go('r', { ok: false }); endTour();

  // tour 3 : Richo choisit vérité, Nadia n'écrit rien à temps (défi de secours), Richo joue son joker, puis passe
  go('r', { pick: 'verite' }); timeout();
  assert.ok(view(st, 'r').pub.tv.prompt, 'défi de secours');
  st = act(st, 'r', 'joker', {}, t, items).state; st = advance(st, t, {});
  assert.equal(st.step, 1, 'le joker renvoie à l\'écriture du défi'); assert.equal(st.jokers.r, 0);
  assert.equal(act({ ...st, step: 2 }, 'r', 'joker', {}, t, items).error.code, 'NO_JOKER', 'un seul joker');
  go('n', { text: 'Qu\'est-ce qui te fait rougir ?' });
  go('r', { pass: true }); endTour();

  // tour 4 : Nadia lance la roue : duel, les deux répondent et se valident, points doublés
  go('n', { pick: 'wheel' });
  assert.equal(st.tv[3].duel, true); assert.equal(st.tv[3].spun, true);
  go('r', { text: 'Ton meilleur souvenir de nous ?' });
  go('n', { text: 'Notre premier slow' }); go('r', { text: 'La plage de Labadee' });
  go('n', { ok: true }); go('r', { ok: true }); endTour();

  // tour 5 : Richo lance la roue : surprise, les rôles s'inversent (Nadia relève, Richo écrit)
  go('r', { pick: 'wheel' });
  assert.equal(st.tv[4].swap, true); assert.equal(st.tv[4].writer, 'r'); assert.deepEqual(st.tv[4].doers, ['n']);
  const kind = st.tv[4].kind;
  go('r', { text: kind === 'action' ? 'Prends en photo ton sourire' : 'Ton plus gros fou rire ?' });
  go('n', kind === 'action' ? { media: 'm_def', trusted: true } : { text: 'Hier soir' });
  go('r', { ok: true }); endTour();

  // tour 6 (finale) : Nadia choisit vérité, Richo écrit, Nadia répond, Richo ne valide pas à temps : validé d'office
  go('n', { pick: 'verite' }); go('r', { text: 'Que changerais-tu chez moi ?' }); go('n', { text: 'Rien du tout' }); timeout(); endTour();

  assert.equal(st.phase, 'results');
  assert.deepEqual(st.results.map(x => [x.per.r, x.per.n]), [[100, 20], [20, 0], [0, 20], [220, 200], [20, 200], [20, 100]]);
  assert.deepEqual(st.score.per, { r: 380, n: 540 });
  const ex = RULES.truth.extra(st);
  assert.equal(ex.winner, 'n'); assert.equal(ex.r.passes, 1); assert.equal(ex.n.spins, 1); assert.equal(ex.r.spins, 1);
});

test('Action ou vérité : la roue tombe sur action et vérité 35 % du temps chacune, duel et surprise 15 %', () => {
  const c = { action: 0, verite: 0, duel: 0, swap: 0 };
  for (let s = 1; s <= 4000; s++) {
    let st = init('truth', P, { live: false, now: 0, rand: () => s / 4001, items: RULES.truth.items(6) });
    st = advance(st, T.INTRO_MS, {});
    st = act(st, 'r', 'answer', { round: 0, step: 0, pick: 'wheel' }, st.opened_at, RULES.truth.items(6)).state;
    st = advance(st, st.opened_at, {});
    const tv = st.tv[0]; c[tv.duel ? 'duel' : tv.swap ? 'swap' : tv.kind]++;
  }
  for (const [k, want] of Object.entries({ action: .35, verite: .35, duel: .15, swap: .15 })) assert.ok(Math.abs(c[k] / 4000 - want) < 0.03, k + ' ' + c[k]);
});

test('Action ou vérité coquin : limite secrète la plus douce, intensité qui monte, baisser réécrit le défi sans coûter le joker', () => {
  const items = RULES.avhot.items(6);
  let st = init('avhot', P, { live: true, now: 0, items });
  assert.equal(act(st, 'r', 'ready', {}, 0, items).error.code, 'LEVEL_REQUIRED');
  st = act(st, 'r', 'ready', { level: 'audacieux' }, 0, items).state;
  st = act(st, 'n', 'ready', { level: 'intime' }, 0, items).state;
  st = advance(st, 1, {});
  assert.equal(st.cap, 1, 'la partie suit la limite la plus douce');
  assert.equal(view(st, 'r').levels, undefined); assert.equal(view(st, 'r').myLevel, 2);
  let t = 0;
  const go = (who, payload) => { t = st.opened_at + 200; const a = act(st, who, 'answer', { round: st.round, step: st.step, ...payload }, t, items); assert.ok(a.state, JSON.stringify(a.error)); st = advance(a.state, t, {}); };
  const timeout = () => { t = st.deadline_at + T.GRACE_MS + 1; st = advance(st, t, {}); };
  const tour = (P1, P2) => { go(P1, { pick: 'verite' }); go(P2, { text: 'Une question qui chauffe ?' }); go(P1, { text: 'Oui' }); go(P2, { ok: true }); st = advance(st, st.phase_until, {}); };
  tour('r', 'n'); tour('n', 'r');
  // tour 3 : palier intime (plafonné par la limite) ; Nadia n'écrit rien : défi de secours au palier intime
  assert.equal(view(st, 'r').pub.tier, 1);
  go('r', { pick: 'verite' }); timeout();
  const p1 = st.tv[2].prompt;
  assert.ok(['Quel détail de moi te reste en tête la nuit ?', 'Qu\'est-ce que tu n\'as encore jamais osé me dire ?', 'Qu\'est-ce qui te fait te sentir désiré(e) ?', 'Quel moment de nous voudrais-tu revivre, seconde par seconde ?'].includes(p1));
  // Richo baisse l'intensité avant de relever : le défi est réécrit au palier doux, le joker reste
  st = act(st, 'r', 'lower', {}, t, items).state; st = advance(st, t, {});
  assert.equal(st.step, 1); assert.equal(st.roundTier[2], 0); assert.equal(st.jokers.r, 1);
  assert.equal(view(st, 'n').canLower, false);
  timeout();
  assert.notEqual(st.tv[2].prompt, null);
  go('r', { text: 'Réponse douce' }); go('n', { ok: true }); st = advance(st, st.phase_until, {});
  // la suite reste douce pour tout le monde
  assert.equal(st.roundTier[3], 0);
  tour('n', 'r'); tour('r', 'n'); tour('n', 'r');
  assert.equal(st.phase, 'results');
  assert.deepEqual(Object.values(st.roundTier), [0, 0, 0, 0, 0, 0]);
  assert.equal(RULES.avhot.extra(st).lowered, 1);
  assert.deepEqual(st.score.per, { r: 360, n: 340 }, 'pas de +20 quand le défi de secours est utilisé');
  assert.equal(RULES.avhot.title(0, st), 'Le plus brûlant');
});
