import { test } from 'node:test';
import assert from 'node:assert/strict';
import { init, advance, act, view, stats, RULES, T } from '../shared/live.js';
import { LIVE_GEN } from '../shared/gen.js';
import { MODE } from '../shared/content.js';

const P = [{ id: 'r', name: 'Richo' }, { id: 'n', name: 'Nadia' }];
let k = 0; const rnd = n => (k = (k * 1103515245 + 12345) & 0x7fffffff) % n;
const BOT = {
  wyl: () => ({ choice: rnd(4), predict: rnd(4), trend: ['better', 'same', 'worse'][rnd(3)] }),
  flag: s => (s === 0 ? { vote: 'GRD'[rnd(3)], predict: 'GRD'[rnd(3)], devil: rnd(3) === 0 } : s === 1 ? { text: 'Parce que c\'est évident, voyons !', side: 'G' } : { convinced: rnd(2) === 0 }),
  guessnum: () => ({ value: rnd(11) }),
  sync: s => (s === 0 ? { text: ['pomme', 'Pommes', 'banane'][rnd(3)], bet: rnd(5) === 0 } : { same: rnd(2) === 0 }),
  riddle: () => ({ choice: rnd(4) }),
  photo: s => (s === 0 ? { media: 'm_x', trusted: true } : { stars: 1 + rnd(5) }),
  askme: s => (s === 0 ? (rnd(4) === 0 ? { forbidden: true } : { card: rnd(3) }) : s === 2 ? { text: 'Et pourquoi ?' } : { text: 'Parce que voilà.' }),
  fid: () => ({ choice: rnd(4), predict: rnd(4) }),
  mash: s => (s === 0 ? { choice: rnd(4), veto: rnd(3) === 0 ? 3 : null } : { rally: rnd(2) === 0 }),
  q36: s => (s === 0 ? { go: true } : { text: 'Une réponse sincère.' }),
  flirt: s => (s === 0 ? { pick: rnd(3) } : { text: 'Oui, sûrement', heat: rnd(3), predict: rnd(3) }),
  avhot: s => (s === 0 ? { pick: ['wheel', 'action', 'verite'][rnd(3)] } : s === 1 ? { text: 'Un défi qui fait rougir' } : s === 2 ? { text: 'Fait !', media: 'm_y', trusted: true } : { ok: true }),
};
const itemsFor = g => (RULES[g].items ? RULES[g].items(RULES[g].rounds) : LIVE_GEN[g](RULES[g].rounds, new Set(), 'couple'));

for (const g of Object.keys(BOT)) {
  test(`partie complète simulée : ${g} (en direct et à ton rythme)`, () => {
    for (const live of [true, false]) for (let run = 0; run < 15; run++) {
      const items = itemsFor(g);
      assert.ok(items.length >= RULES[g].rounds || g === 'q36', 'assez de questions');
      let st = init(g, P, { live, now: 0, n: items.length, items, rand: () => rnd(1000) / 1000 });
      for (const p of P) { const a = act(st, p.id, 'ready', { level: ['doux', 'intime', 'audacieux'][rnd(3)], short: run % 2 === 0 }, 0, items); assert.ok(a.state, JSON.stringify(a.error)); st = a.state; }
      let t = 1;
      st = advance(st, t, {});
      for (let guard = 0; guard < 500 && st.phase !== 'results'; guard++) {
        if (st.phase === 'reveal') { t = st.phase_until; st = advance(st, t, {}); continue; }
        assert.equal(st.phase, 'open', 'phase ' + st.phase);
        t = Math.max(t, st.opened_at) + 100;
        for (const p of P) {
          const v = view(st, p.id);
          assert.equal('ans' in v, false);
          if (!v.needs || v.mine) continue;
          if (rnd(9) === 0) continue; // parfois, pas de réponse : échéance ou rythme libre
          const a = act(st, p.id, 'answer', { round: st.round, step: st.step, ...BOT[g](st.step) }, t, items);
          if (a.error && ['CARD_USED', 'NO_BET_LEFT', 'NO_VETO', 'NO_PASS', 'INVALID_ANSWER'].includes(a.error.code)) continue;
          assert.ok(a.state, g + ' ' + JSON.stringify(a.error) + ' step ' + st.step);
          st = a.state;
        }
        const n2 = advance(st, t, {});
        if (n2 === st) { t = live ? st.deadline_at + T.GRACE_MS + 1 : t; st = live ? advance(st, t, {}) : (() => { // à ton rythme sans réponse : on force les réponses manquantes
          for (const p of P) { const v = view(st, p.id); if (v.needs && !v.mine) { const a = act(st, p.id, 'answer', { round: st.round, step: st.step, ...BOT[g](st.step), choice: 0, predict: 0, value: 5, pick: 0, card: 0, forbidden: false, go: true, same: true, rally: true, convinced: false, text: 'Une réponse assez longue.' }, t, items); if (a.state) st = a.state; } }
          return advance(st, t, {}); })(); }
        else st = n2;
      }
      assert.equal(st.phase, 'results', `${g} ${live ? 'direct' : 'rythme'} : la partie se termine`);
      for (const p of P) assert.ok(Number.isFinite(st.score.per[p.id]), 'score');
      assert.ok(Number.isFinite(st.score.total));
      stats(st); RULES[g].title(st.score.total, st);
    }
  });
}

test('Action ou vérité coquin : la roue donne Action, Vérité, Compliment ou Confidence, jamais de Duel ; les cartes ne s\'écrivent pas', () => {
  const c = { action: 0, verite: 0, compliment: 0, confidence: 0, duel: 0 };
  const items = RULES.avhot.items(6);
  for (let s = 1; s <= 2000; s++) {
    let st = init('avhot', P, { live: false, now: 0, rand: () => s / 2001, items });
    st = advance({ ...st, cap: 2 }, T.INTRO_MS + 50000, {});
    st = act(st, 'r', 'answer', { round: 0, step: 0, pick: 'wheel' }, st.opened_at, items).state;
    st = advance(st, st.opened_at, {});
    const tv = st.tv[0]; c[tv.duel ? 'duel' : tv.card || tv.kind]++;
    if (tv.card) { assert.equal(st.step, 2, 'pas d\'écriture pour une carte'); assert.ok(tv.prompt); assert.equal(tv.swap, false); }
  }
  assert.equal(c.duel, 0);
  for (const [k, want] of Object.entries({ action: .3, verite: .3, compliment: .2, confidence: .2 })) assert.ok(Math.abs(c[k] / 2000 - want) < 0.04, k + ' ' + c[k]);
});
