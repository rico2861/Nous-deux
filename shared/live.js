import { sameAnswer } from './lang.js';
/* Moteur « en direct » des jeux à manches (Livrable 3, socle commun).
   Fonctions pures : aucune base de données, aucun accès au temps réel. Le serveur leur passe
   l'heure (now), les joueurs et les questions, puis enregistre l'état renvoyé.
   L'état vit dans games.state (jsonb) ; il est la seule source de vérité :
   échéances, réponses, scores et révélations sont décidés ici, jamais par le navigateur.

   Phases : intro → open → reveal → open … → results
            open ⇄ paused (en direct, joueur absent)
   Rythmes : 'live' (chronos serveur) ou 'async' (chacun joue quand il veut, pas de chrono). */

export const T = {
  INTRO_MS: 15000,   // délai maximum de l'écran d'introduction
  COUNT_MS: 3000,    // 3, 2, 1 avant la première manche
  GAP_MS: 900,       // petite respiration avant une manche ordinaire
  BANNER_MS: 1500,   // bandeau « manche éclair » ou « finale »
  GRACE_MS: 500,     // tolérance réseau après l'échéance
  REVEAL_DELAY: 400, // les deux écrans lancent la révélation au même instant
  REVEAL_MS: 2500,   // durée de la révélation
  STEP_MS: 700,      // respiration entre deux étapes d'une même manche
  AWAY_MS: 22000,    // sans nouvelles d'un joueur depuis ce délai : pause (la présence est notée toutes les 10 s)
  BACK_MS: 12000,    // un joueur est « revenu » s'il s'est manifesté depuis moins que ce délai
};

export const REACTIONS = ['😂', '❤️', '😳', '🔥'];
import { register as registerMore } from './live-more.js';

const err = (status, code, message) => ({ error: { status, code, message } });

/* ---------------- règles propres à chaque jeu ---------------- */
// multiplicateur de série : ×1, ×1,5, ×2, ×2,5 puis ×3
export const mult = s => Math.min(3, 1 + 0.5 * (s - 1));

// accord partiel à plus de 2 joueurs : 100 × (taille du plus grand groupe − 1) / (n − 1)
function partial(choices) {
  const n = choices.length;
  if (n <= 2) return 0;
  const count = {};
  for (const c of choices) if (c != null) count[c] = (count[c] || 0) + 1;
  const g = Math.max(0, ...Object.values(count));
  return g >= 2 ? Math.round(100 * (g - 1) / (n - 1)) : 0;
}
const shuffle = (a, rand) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/* Chaque jeu fournit : rounds (manches, finale comprise), duration (ms en direct), options (nombre de
   réponses possibles), setup (tirages au départ), special (manche annoncée par un bandeau), score,
   revealMs (durée de la révélation), title (titre de fin), extra (statistiques de fin), legacy (valeur
   recopiée dans players.ans pour l'historique et l'admin). */
export const RULES = {
  tot: {
    rounds: 11, // 10 manches + la finale
    duration(round, st) { return round === st.n - 1 ? 7000 : round === st.flash ? 3000 : 5000; },
    options: (st, it) => (it && it.o ? it.o.length : 0),
    setup: (st, { live, rand }) => ({ flash: live ? 3 + Math.floor(rand() * 5) : null }), // une des manches 4 à 8
    special: (r, st) => r === st.flash || r === st.n - 1,
    // Score d'une manche, pour tous les joueurs ensemble (jeu coopératif). Spécification 1.7.
    score({ choices, times, live, flash, final, streak }) {
      const n = choices.length;
      const allSame = choices.every(c => c != null && c === choices[0]);
      if (!allSame) return { points: partial(choices), streak: 0, match: false, mult: null, speed: 0, bonus: 0 };
      const s = streak + 1, m = mult(s);
      const speed = live && times.every(t => t != null && t <= 2500) ? 20 : 0;
      const bonus = live && flash ? 50 : 0;
      let points = 100 * m + speed + bonus;
      if (final) points *= 2;
      return { points: Math.round(points), streak: s, match: true, mult: m, speed, bonus };
    },
    title: total => (total >= 2000 ? 'Télépathes' : total >= 1000 ? 'En phase' : 'Esprits libres'),
    extra: st => speeds(st),
  },

  /* Qui de nous deux ? — Accusation secrète. Chacun désigne en secret un joueur (choix = rang du joueur).
     Même désignation pour tous : +100 au duo. Deux cartes surprises (Double, À l'envers), une finale doublée.
     En cas de désaccord, chacun peut se justifier en une phrase avant de continuer. */
  who: {
    rounds: 10, // 9 manches + la finale
    duration: (round, st) => (round === st.n - 1 ? 10000 : 8000),
    options: st => st.players.length,
    setup(st, { rand, items }) {
      // cartes surprises sur deux manches distinctes parmi les manches 3 à 8 (index 2 à 7)
      const pool = shuffle([2, 3, 4, 5, 6, 7].filter(r => r < st.n - 1), rand);
      const flipOk = pool.filter(r => / le plus /.test(items?.[r]?.q || ''));
      const flip = flipOk.length ? flipOk[0] : null;
      const dbl = pool.find(r => r !== flip);
      const cards = {};
      if (dbl != null) cards[dbl] = 'double';
      if (flip != null) cards[flip] = 'flip';
      return { cards };
    },
    special: (r, st) => !!st.cards?.[r] || r === st.n - 1,
    score({ choices, final, st, r }) {
      const allSame = choices.every(c => c != null && c === choices[0]);
      const k = (st.cards?.[r] === 'double' ? 2 : 1) * (final ? 2 : 1);
      if (!allSame) return { points: partial(choices) * k, streak: 0, match: false, mult: k > 1 ? k : null };
      return { points: 100 * k, streak: 0, match: true, mult: k > 1 ? k : null, target: choices[0] };
    },
    revealMs: (res, st) => (st.rhythm === 'live' && !res.match ? 9000 : 3500),
    talk: true, // se justifier après un désaccord
    title: total => (total >= 800 ? 'Même version des faits' : total >= 400 ? 'Témoignages divergents' : 'Chacun sa vérité'),
    extra(st) {
      const out = {};
      st.players.forEach((p, k) => {
        out[p] = {
          named: st.results.reduce((n, x) => n + Object.values(x.a).filter(c => c === k).length, 0), // fois où il a été désigné
          self: st.results.filter(x => x.a[p] === k).length, // fois où il s'est désigné lui-même
        };
      });
      return out;
    },
    legacy: (st, c) => st.players[c], // l'ancien format enregistrait l'identifiant du joueur désigné
  },

  /* Je n'ai jamais — Confession ou bluff. Chaque manche a deux temps :
     1) chacun donne sa vraie réponse (Déjà fait / Jamais) et peut bluffer : l'autre verra alors l'inverse ;
     2) chacun juge l'annonce de l'autre : « Je te crois » ou « Bluff ! ».
     Bon jugement +100 ; bluff cru +150 pour le bluffeur ; vérité prise pour un bluff +50 pour celui qu'on a soupçonné.
     3 bluffs par joueur et par partie. Finale doublée. Après la révélation, chacun peut raconter son anecdote. */
  never: {
    rounds: 8, // 7 manches + la finale
    steps: 2,
    duration: (round, st, s) => (s === 1 ? 10000 : round === st.n - 1 ? 15000 : 12000),
    options: () => 2,
    special: (r, st) => r === st.n - 1,
    needs(st, s, p) { return s === 0 || !!st.ans[akey(st.round, 0, target(st, p))]; }, // pas d'annonce = rien à juger
    validate(st, uid, s, pl) {
      if (s === 0) {
        if (!['done', 'never'].includes(pl.truth)) return { error: [400, 'INVALID_ANSWER', 'Choisis ta vraie réponse.'] };
        const bluff = pl.bluff === true;
        if (bluff && bluffsUsed(st, uid) >= NEVER_BLUFFS) return { error: [409, 'NO_BLUFF_LEFT', 'Tu n\'as plus de bluff.'] };
        return { value: { truth: pl.truth, bluff, claim: bluff ? flipTruth(pl.truth) : pl.truth } };
      }
      if (typeof pl.believe !== 'boolean') return { error: [400, 'INVALID_ANSWER', 'Tu le crois, ou c\'est un bluff ?'] };
      return { value: { believe: pl.believe } };
    },
    // ce que chacun voit pendant la manche : sa propre réponse ; à l'étape du jugement, les annonces (jamais la vérité des autres)
    pub(st, uid, get) {
      const out = { mine: get(0, uid), target: target(st, uid), bluffs_left: NEVER_BLUFFS - bluffsUsed(st, uid) };
      if ((st.step || 0) >= 1) out.claims = Object.fromEntries(st.players.map(p => [p, get(0, p) ? get(0, p).claim : null]));
      return out;
    },
    score({ st, get, final }) {
      const k = final ? 2 : 1, per = {}, a = {}, claims = {}, judge = {}, verdict = {};
      for (const p of st.players) { per[p] = 0; const c = get(0, p); a[p] = c ? (c.truth === 'done' ? 0 : 1) : null; claims[p] = c ? { truth: c.truth, bluff: c.bluff, claim: c.claim } : null; }
      for (const J of st.players) {
        const P = target(st, J), c = get(0, P), j = get(1, J);
        judge[J] = j ? j.believe : null;
        if (!c || !j) continue;
        const right = j.believe === !c.bluff;
        if (right) per[J] += 100 * k;
        else if (c.bluff) per[P] += 150 * k; // bluff cru
        else per[P] += 50 * k;               // vérité prise pour un bluff
        verdict[J] = right ? 'right' : c.bluff ? 'fooled' : 'wrong';
      }
      return { points: Object.values(per).reduce((x, y) => x + y, 0), match: false, per, a, claims, judge, verdict, mult: final ? 2 : null };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 9000 : 3500),
    talk: true,
    canTalk: () => true, // raconter son anecdote, même quand tout le monde a dit vrai
    talkMax: 140,
    duel: true,
    title(total, st) {
      const w = duelWinner(st);
      return w ? 'Maître du bluff' : 'Égalité parfaite';
    },
    extra(st) {
      const out = {};
      for (const p of st.players) {
        const mine = st.results.map(x => x.claims?.[p]).filter(Boolean);
        out[p] = {
          bluffs: mine.filter(c => c.bluff).length,
          fooled: st.results.filter(x => x.claims?.[p]?.bluff && st.players.some(J => target(st, J) === p && x.judge?.[J] === true)).length,
          right: st.results.filter(x => x.verdict?.[p] === 'right').length,
          done: mine.filter(c => c.truth === 'done').length,
        };
      }
      out.winner = duelWinner(st);
      return out;
    },
  },
};

/* Tu me connais ? — Mission : devine-moi. Rôles alternés : la cible répond en secret pour elle-même,
   puis l'autre devine sa réponse. Les manches valent de plus en plus (100, 100, 150, 150, 200, 200).
   Indice : retire 2 mauvaises réponses, divise les points par deux. Deux bonnes réponses d'affilée : +50.
   Finale à question ouverte : chacun écrit sa réponse et celle qu'il prête à l'autre ; c'est la personne
   concernée qui valide (Exact 300, Presque 150, Non 0), sauf si les textes sont identiques. */
const KNOW_VALUE = [100, 100, 150, 150, 200, 200, 200, 200];
const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(le|la|les|l'|un|une|des|du|de)\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const knowCible = (st, r) => st.players[r % st.players.length];
const isOpen = (st, r) => r === st.n - 1;
RULES.know = {
  rounds: 7, // 6 manches à choix + la finale ouverte
  steps: 2,
  duration: (r, st, s) => (isOpen(st, r) ? (s === 0 ? 30000 : 15000) : 10000),
  options: (st, it) => (it && it.o ? it.o.length : 0),
  special: (r, st) => isOpen(st, r),
  needs(st, s, p) {
    const r = st.round;
    if (isOpen(st, r)) {
      if (s === 0) return true;
      // valider la supposition de l'autre sur moi, sauf texte identique (validé d'office)
      const g = st.players.find(q => target(st, q) === p), mine = st.ans[akey(r, 0, p)], theirs = g && st.ans[akey(r, 0, g)];
      return !!(mine && theirs && !sameAnswer(mine.own, theirs.guess));
    }
    const c = knowCible(st, r);
    return s === 0 ? p === c : p !== c && !!st.ans[akey(r, 0, c)]; // pas de réponse de la cible : rien à deviner
  },
  validate(st, uid, s, pl, it) {
    const r = st.round;
    if (isOpen(st, r)) {
      if (s === 0) {
        const own = String(pl.own || '').replace(/\s+/g, ' ').trim(), guess = String(pl.guess || '').replace(/\s+/g, ' ').trim();
        if (!own || !guess || own.length > 40 || guess.length > 40) return { error: [400, 'INVALID_ANSWER', 'Écris ta réponse et ta supposition (40 caractères au plus).'] };
        return { value: { own, guess } };
      }
      if (!['yes', 'close', 'no'].includes(pl.verdict)) return { error: [400, 'INVALID_ANSWER', 'Exact, presque ou non ?'] };
      return { value: { verdict: pl.verdict } };
    }
    const c = Number(pl.choice);
    if (!Number.isInteger(c) || c < 0 || c >= (it.o || []).length) return { error: [400, 'INVALID_ANSWER', 'Choisis une réponse.'] };
    if (s === 1 && (st.hints?.[key(r, uid)] || []).includes(c)) return { error: [400, 'INVALID_ANSWER', 'Cette réponse a été retirée par l\'indice.'] };
    return { value: { c, hint: s === 1 && !!st.hints?.[key(r, uid)] } };
  },
  actions: {
    // indice : retire 2 mauvaises réponses (seulement pour le devineur, à l'étape de devinette)
    hint(st, uid, pl, now, items) {
      const r = st.round, c = knowCible(st, r);
      if (st.phase !== 'open' || (st.step || 0) !== 1 || isOpen(st, r) || uid === c) return err(409, 'NO_HINT', 'Pas d\'indice possible maintenant.');
      if (st.hints?.[key(r, uid)]) return err(409, 'ALREADY_HINTED', 'Indice déjà utilisé.');
      if (st.ans[akey(r, 1, uid)]) return err(409, 'ALREADY_ANSWERED', 'Tu as déjà répondu.');
      const ans = st.ans[akey(r, 0, c)];
      if (!ans) return err(409, 'NO_HINT', 'Pas d\'indice possible maintenant.');
      const wrong = (items[r]?.o || []).map((_, k) => k).filter(k => k !== ans.c);
      const removed = wrong.sort((a, b) => ((a * 31 + r * 17) % 97) - ((b * 31 + r * 17) % 97)).slice(0, Math.max(0, wrong.length - 1)).slice(0, 2);
      return { state: { ...st, hints: { ...(st.hints || {}), [key(r, uid)]: removed }, ver: st.ver + 1 } };
    },
  },
  pub(st, uid, get) {
    const r = st.round;
    if (isOpen(st, r)) {
      const out = { open: true, mine: get(0, uid) };
      if ((st.step || 0) >= 1) {
        const g = st.players.find(q => target(st, q) === uid);
        out.judge = g && get(0, g) ? { from: g, guess: get(0, g).guess, own: get(0, uid)?.own || null } : null;
      }
      return out;
    }
    return { cible: knowCible(st, r), hint: st.hints?.[key(r, uid)] || null, value: KNOW_VALUE[r] || 100 };
  },
  score({ st, r, get, final }) {
    const per = {}, a = {};
    for (const p of st.players) { per[p] = 0; a[p] = null; }
    if (isOpen(st, r)) {
      const open = {};
      for (const g of st.players) {
        const q = target(st, g), mine = get(0, g), theirs = get(0, q);
        if (!mine || !theirs) { open[g] = { guess: mine?.guess || null, own: theirs?.own || null, verdict: null }; continue; }
        const same = sameAnswer(mine.guess, theirs.own), v = same ? 'yes' : get(1, q)?.verdict || null;
        per[g] += v === 'yes' ? 300 : v === 'close' ? 150 : 0;
        open[g] = { about: q, guess: mine.guess, own: theirs.own, verdict: v, auto: same };
      }
      return { points: Object.values(per).reduce((x, y) => x + y, 0), match: false, per, a, open, final: true };
    }
    const c = knowCible(st, r), ans = get(0, c), value = KNOW_VALUE[r] || 100;
    const guesses = {};
    for (const g of st.players) {
      if (g === c) continue;
      const x = get(1, g);
      const right = !!(ans && x && x.c === ans.c);
      // série : la devinette précédente de ce joueur était juste aussi
      const prev = [...st.results].reverse().find(y => y.guesses && y.guesses[g]);
      const streak = right && prev && prev.guesses[g].right ? 50 : 0;
      per[g] += right ? (x.hint ? value / 2 : value) + streak : 0;
      guesses[g] = { c: x ? x.c : null, right, hint: !!(x && x.hint), streak };
    }
    if (ans) a[c] = { s: ans.c };
    return { points: Object.values(per).reduce((x, y) => x + y, 0), match: Object.values(guesses).some(x => x.right), per, a, cible: c, answer: ans ? ans.c : null, guesses, value };
  },
  revealMs: (res, st) => (st.rhythm === 'live' ? (res.open ? 9000 : 4000) : 3500),
  talk: true, canTalk: res => !!res.open, talkMax: 140, // commenter la finale
  duel: true,
  title: (total, st) => (duelWinner(st) ? 'Celui qui connaît le mieux l\'autre' : 'Égalité parfaite'),
  extra(st) {
    const out = {};
    for (const p of st.players) {
      const gs = st.results.map(x => x.guesses?.[p]).filter(Boolean);
      const fin = st.results.find(x => x.open)?.open?.[p];
      out[p] = { right: gs.filter(g => g.right).length, tries: gs.length, hints: gs.filter(g => g.hint).length, final: fin ? fin.verdict : null };
    }
    out.winner = duelWinner(st);
    return out;
  },
};

/* Pierre, feuille, ciseaux — Le duel des réflexes. Choix secret en 3 secondes, révélation simultanée.
   Premier à 3 points. Égalité ou personne n'a joué : on rejoue. Un « coup inversé » (le plus faible gagne)
   tombe au hasard entre le 3e et le 6e coup. Sans choix à temps, on perd le coup. 15 coups au plus. */
const RPS_MOVES = ['pierre', 'feuille', 'ciseaux'];
const beats = (a, b) => (a - b + 3) % 3 === 1; // feuille bat pierre, ciseaux bat feuille, pierre bat ciseaux
RULES.rps = {
  rounds: 15,
  items: n => Array.from({ length: n }, () => ({ q: 'Pierre, feuille, ciseaux', o: ['Pierre', 'Feuille', 'Ciseaux'] })),
  duration: () => 3000,
  options: () => 3,
  setup: (st, { rand }) => ({ flip: 2 + Math.floor(rand() * 4), target: 3 }), // coup inversé : 3e à 6e coup
  special: (r, st) => r === st.flip,
  over: st => st.players.some(p => (st.score.per?.[p] || 0) >= st.target),
  score({ choices, st, r }) {
    const per = Object.fromEntries(st.players.map(p => [p, 0]));
    const [a, b] = choices, [pa, pb] = st.players, flip = r === st.flip;
    let win = null;
    if (a != null && b == null) win = pa;
    else if (b != null && a == null) win = pb;
    else if (a != null && b != null && a !== b) win = (flip ? beats(b, a) : beats(a, b)) ? pa : pb;
    if (win) per[win] = 1;
    return { points: win ? 1 : 0, match: false, per, win, flip, tie: !win };
  },
  revealMs: () => 2200,
  duel: true,
  title: (total, st) => (duelWinner(st) ? 'Réflexes de champion' : 'Égalité parfaite'),
  extra(st) {
    const out = {};
    for (const p of st.players) {
      const mv = st.results.map(x => x.a[p]).filter(c => c != null);
      const count = [0, 1, 2].map(k => mv.filter(c => c === k).length);
      const fav = Math.max(...count);
      out[p] = { wins: st.results.filter(x => x.win === p).length, played: mv.length, fav: fav ? RPS_MOVES[count.indexOf(fav)] : null, count };
    }
    out.winner = duelWinner(st);
    return out;
  },
  legacy: (st, c) => RPS_MOVES[c],
};

/* Tu préfères… version coquine — Le choix qui fait rougir (18+).
   Avant de commencer, chacun choisit en secret sa limite : doux, intime ou audacieux. La partie suit la plus douce,
   sans dire qui l'a choisie. L'intensité monte doucement (3 manches douces, 3 intimes, 2 audacieuses) sans dépasser
   cette limite. Chacun peut baisser l'intensité ou passer une manche à tout moment, sans pénalité.
   Chaque manche : ton choix + ta prédiction du choix de l'autre (+ pari facultatif, 2 par partie).
   Prédiction juste +100 (pari : +200, pari perdu −50). Même envie : +50 chacun. Finale doublée. */
const LEVELS = ['doux', 'intime', 'audacieux'];
const HOT_PLAN = [0, 0, 0, 1, 1, 1, 2, 2];
RULES.wyrhot = {
  rounds: 8,
  introMs: 40000,
  duration: (r, st) => (r === st.n - 1 ? 20000 : 15000),
  options: () => 2,
  special: (r, st) => r === st.n - 1,
  onReady(st, uid, pl) {
    const lv = LEVELS.indexOf(pl.level);
    if (lv < 0) return err(400, 'LEVEL_REQUIRED', 'Choisis ta limite d\'intensité.');
    return { state: { ...st, levels: { ...(st.levels || {}), [uid]: lv } } };
  },
  // départ : la limite de la partie est la plus douce de toutes (doux si quelqu'un n'a rien choisi)
  start: st => ({ ...st, cap: Math.min(...st.players.map(p => (st.levels?.[p] ?? 0))), roundTier: {} }),
  onOpen: (st, r) => ({ ...st, roundTier: { ...(st.roundTier || {}), [r]: Math.min(HOT_PLAN[r] ?? 2, st.cap ?? 0) } }),
  validate(st, uid, s, pl) {
    const c = Number(pl.choice), pr = Number(pl.predict);
    if (![0, 1].includes(c) || ![0, 1].includes(pr)) return { error: [400, 'INVALID_ANSWER', 'Choisis pour toi, puis devine l\'autre.'] };
    const bet = pl.bet === true;
    if (bet && betsUsed(st, uid) >= 2) return { error: [409, 'NO_BET_LEFT', 'Tu as déjà utilisé tes 2 paris.'] };
    return { value: { c, predict: pr, bet } };
  },
  actions: {
    // passer la manche : personne ne voit les réponses, aucun point, aucune pénalité
    skip(st, uid, pl) {
      if (st.phase !== 'open' || Number(pl.round) !== st.round) return err(409, 'WRONG_ROUND', 'Cette manche n\'est plus ouverte.');
      return { state: { ...dropRound(st, st.round), skipped: { ...(st.skipped || {}), [st.round]: true }, ver: st.ver + 1 } };
    },
    // baisser l'intensité pour la suite ; si la manche en cours dépasse la nouvelle limite, elle est passée
    lower(st, uid) {
      if (st.phase === 'results' || st.phase === 'intro') return err(409, 'NOT_NOW', 'Pas maintenant.');
      if ((st.cap ?? 0) === 0) return { state: st };
      const cap = st.cap - 1;
      let next = { ...st, cap, lowered: (st.lowered || 0) + 1, ver: st.ver + 1 };
      if (st.phase === 'open' && (st.roundTier?.[st.round] ?? 0) > cap) next = { ...dropRound(next, st.round), skipped: { ...(st.skipped || {}), [st.round]: true } };
      return { state: next };
    },
  },
  score({ st, r, get, final }) {
    const per = {}, a = {}, pred = {}, bets = {};
    for (const p of st.players) { per[p] = 0; a[p] = null; }
    if (st.skipped?.[r]) return { points: 0, match: false, per, a, skipped: true, tier: st.roundTier?.[r] ?? 0 };
    const k = final ? 2 : 1;
    for (const p of st.players) { const x = get(0, p); a[p] = x ? x.c : null; }
    for (const J of st.players) {
      const P = target(st, J), x = get(0, J);
      if (!x || a[P] == null) continue;
      const ok = x.predict === a[P];
      pred[J] = ok; bets[J] = x.bet;
      per[J] += (x.bet ? (ok ? 200 : -50) : ok ? 100 : 0) * k;
    }
    const same = st.players.every(p => a[p] != null && a[p] === a[st.players[0]]);
    if (same) for (const p of st.players) per[p] += 50 * k;
    return { points: Object.values(per).reduce((x, y) => x + y, 0), match: same, per, a, pred, bets, tier: st.roundTier?.[r] ?? 0, mult: final ? 2 : null };
  },
  revealMs: () => 4000,
  duel: true,
  title: (total, st) => (duelWinner(st) ? 'Celui qui lit le mieux les envies de l\'autre' : 'Égalité parfaite'),
  extra(st) {
    const out = {};
    for (const p of st.players) {
      out[p] = {
        right: st.results.filter(x => x.pred?.[p]).length,
        bets: st.results.filter(x => x.bets?.[p]).length,
        betsWon: st.results.filter(x => x.bets?.[p] && x.pred?.[p]).length,
      };
    }
    out.same = st.results.filter(x => x.match).length;
    out.skipped = st.results.filter(x => x.skipped).length;
    out.winner = duelWinner(st);
    return out;
  },
};
function betsUsed(st, uid) { return st.results.filter(x => x.bets?.[uid]).length; }
// efface les réponses d'une manche (passée) : elles ne seront jamais révélées
function dropRound(st, r) {
  const ans = {};
  for (const [k, v] of Object.entries(st.ans)) if (!k.startsWith(r + ':') && !k.startsWith(r + '~')) ans[k] = v;
  return { ...st, ans };
}

/* Action ou vérité — La roulette infernale. 6 tours, le « joueur » alterne. Chaque tour en 4 temps :
   0) le joueur choisit Action, Vérité, ou lance la roue (points doublés ; la roue peut tomber sur Duel ou Surprise) ;
   1) l'autre écrit le défi (des idées sont proposées) ;
   2) le joueur relève le défi : réponse écrite (vérité) ou photo (action). Il peut passer (0 point) ou jouer
      son joker (1 par partie) pour demander un autre défi ;
   3) l'autre valide le défi relevé.
   Défi validé : 100 (200 si la roue a été lancée). Écrire le défi : +20. Duel : les deux répondent à la même vérité
   et se valident l'un l'autre. Surprise : les rôles s'inversent pour ce tour. */
const TV_FALLBACK = { verite: ['Quel est le moment où tu as été le plus heureux(se) cette année ?', 'Qu\'est-ce que tu n\'as jamais osé me dire ?', 'Quelle est ta plus grande peur en ce moment ?', 'Quel est ton plus beau souvenir avec moi ?'],
  action: ['Envoie une photo de ce que tu vois en ce moment', 'Fais ta meilleure grimace et envoie-la', 'Prends en photo un objet qui te fait penser à moi', 'Envoie un selfie avec ton plus beau sourire'] };
// hasard reproductible (le moteur n'a pas d'horloge ni de hasard propre) : graine de la partie + numéro du tirage
function seeded(seed, k) { let t = (seed + k * 0x6d2b79f5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const tvPlayer = (st, r) => st.players[r % st.players.length];
const tvOf = (st, r) => (st.tv && st.tv[r]) || null;
RULES.truth = {
  rounds: 6,
  steps: 4,
  items: n => Array.from({ length: n }, () => ({ q: 'Action ou vérité' })),
  // étape où l'on peut envoyer une photo (preuve d'une action) ; -1 : pas de photo attendue
  photoStep: (st, uid) => { const tv = tvOf(st, st.round); return (st.step || 0) === 2 && tv && tv.kind === 'action' && tv.doers.includes(uid) ? 2 : -1; },
  setup: (st, { rand }) => ({ seed: Math.floor(rand() * 2 ** 31), tv: {}, jokers: Object.fromEntries(st.players.map(p => [p, 1])) }),
  duration: (r, st, s) => [20000, 45000, 90000, 30000][s] || 30000,
  options: () => 0,
  special: (r, st) => r === st.n - 1,
  onStep(st, s) {
    const r = st.round, ans = (k, p) => st.ans[akey(r, k, p)];
    if (s === 1) {
      if (tvOf(st, r)) return st; // joker : le défi est réécrit, le choix reste le même
      // résoudre le choix (ou la roue) ; sans choix à temps : vérité
      const P = tvPlayer(st, r), other = target(st, P), pick = ans(0, P)?.pick || 'verite';
      let kind = pick, spun = pick === 'wheel', swap = false, duel = false;
      if (spun) {
        const x = seeded(st.seed, r * 10 + 1);
        if (x < 0.35) kind = 'action'; else if (x < 0.7) kind = 'verite';
        else if (x < 0.85) { duel = true; kind = 'verite'; } else { swap = true; kind = seeded(st.seed, r * 10 + 2) < 0.5 ? 'action' : 'verite'; }
      }
      const doer = swap ? other : P, writer = swap ? P : other;
      return { ...st, tv: { ...st.tv, [r]: { kind, spun, duel, swap, writer, doers: duel ? [doer, writer] : [doer], prompt: null } } };
    }
    if (s === 2) {
      const tv = tvOf(st, r), w = ans(1, tv.writer);
      const list = RULES[st.game].fallback ? RULES[st.game].fallback(st, r, tv.kind) : TV_FALLBACK[tv.kind];
      const prompt = w ? w.text : list[Math.floor(seeded(st.seed, r * 10 + 3 + (tv.retries || 0)) * list.length)];
      return { ...st, tv: { ...st.tv, [r]: { ...tv, prompt, wrote: !!w } } };
    }
    return st;
  },
  needs(st, s, p) {
    const r = st.round, tv = tvOf(st, r);
    if (s === 0) return p === tvPlayer(st, r);
    if (!tv) return false;
    if (s === 1) return p === tv.writer;
    if (s === 2) return tv.doers.includes(p);
    // validation : le joueur valide le défi de celui qu'il juge (l'auteur du défi, ou l'autre en duel)
    return tv.doers.some(d => validatorOf(st, tv, d) === p && st.ans[akey(r, 2, d)] && !st.ans[akey(r, 2, d)].pass);
  },
  validate(st, uid, s, pl) {
    const tv = tvOf(st, st.round);
    if (s === 0) {
      if (!['action', 'verite', 'wheel'].includes(pl.pick)) return { error: [400, 'INVALID_ANSWER', 'Action, vérité ou la roue ?'] };
      return { value: { pick: pl.pick } };
    }
    if (s === 1) {
      const text = String(pl.text || '').replace(/\s+/g, ' ').trim();
      if (text.length < 5 || text.length > 200) return { error: [400, 'INVALID_ANSWER', 'Écris un défi de 5 à 200 caractères.'] };
      return { value: { text } };
    }
    if (s === 2) {
      if (pl.pass === true) return { value: { pass: true } };
      if (tv.kind === 'action') {
        if (typeof pl.media !== 'string' || !pl.trusted) return { error: [400, 'PHOTO_REQUIRED', 'Envoie une photo comme preuve.'] };
        return { value: { media: pl.media, caption: String(pl.caption || '').trim().slice(0, 140) } };
      }
      const text = String(pl.text || '').replace(/\s+/g, ' ').trim();
      if (text.length < 1 || text.length > 300) return { error: [400, 'INVALID_ANSWER', 'Ta réponse : 1 à 300 caractères.'] };
      return { value: { text } };
    }
    if (typeof pl.ok !== 'boolean') return { error: [400, 'INVALID_ANSWER', 'Validé ou pas ?'] };
    return { value: { ok: pl.ok, emoji: REACTIONS.includes(pl.emoji) ? pl.emoji : null } };
  },
  actions: {
    // joker : demander un autre défi (une fois par partie)
    joker(st, uid) {
      const r = st.round, tv = tvOf(st, r);
      if (st.phase !== 'open' || (st.step || 0) !== 2 || !tv || !tv.doers.includes(uid)) return err(409, 'NO_JOKER', 'Pas de joker possible maintenant.');
      if (!st.jokers?.[uid]) return err(409, 'NO_JOKER', 'Tu as déjà utilisé ton joker.');
      if (st.ans[akey(r, 2, uid)]) return err(409, 'ALREADY_ANSWERED', 'Tu as déjà répondu.');
      const ans = { ...st.ans };
      for (const p of st.players) { delete ans[akey(r, 1, p)]; delete ans[akey(r, 2, p)]; }
      const next = { ...st, ans, jokers: { ...st.jokers, [uid]: 0 }, tv: { ...st.tv, [r]: { ...tv, prompt: null, retries: (tv.retries || 0) + 1, joker: uid } }, ver: st.ver + 1 };
      return { state: { ...next, step: 1, opened_at: null, deadline_at: null, rewind: true } };
    },
  },
  pub(st, uid, get) {
    const r = st.round, tv = tvOf(st, r), step = st.step || 0;
    const out = { player: tvPlayer(st, r), jokers: st.jokers?.[uid] ?? 0, pick: step === 0 ? get(0, uid) : null };
    if (tv) out.tv = { kind: tv.kind, spun: tv.spun, duel: tv.duel, swap: tv.swap, writer: tv.writer, doers: tv.doers, prompt: step >= 2 ? tv.prompt : null, joker: tv.joker || null };
    if (step >= 3 && tv) out.answers = Object.fromEntries(tv.doers.map(d => [d, get(2, d)]));
    return out;
  },
  score({ st, r, get, final }) {
    const per = Object.fromEntries(st.players.map(p => [p, 0])), a = Object.fromEntries(st.players.map(p => [p, null]));
    const tv = tvOf(st, r);
    if (!tv) return { points: 0, match: false, per, a };
    const done = {};
    if (tv.wrote) per[tv.writer] += 20;
    for (const d of tv.doers) {
      const x = get(2, d), v = validatorOf(st, tv, d), ok = x && !x.pass ? get(3, v)?.ok ?? true : false; // sans verdict à temps : validé
      done[d] = { answer: x || null, ok, emoji: x && !x.pass ? get(3, v)?.emoji || null : null };
      if (ok) per[d] += 100 * (tv.spun ? 2 : 1);
    }
    return { points: Object.values(per).reduce((x, y) => x + y, 0), match: false, per, a, tv: { ...tv }, done };
  },
  revealMs: (res, st) => (st.rhythm === 'live' ? 7000 : 3500),
  talk: true, canTalk: () => true, talkMax: 140,
  duel: true,
  title: (total, st) => (duelWinner(st) ? 'Le plus audacieux' : 'Égalité parfaite'),
  extra(st) {
    const out = {};
    for (const p of st.players) {
      const mine = st.results.map(x => x.done?.[p]).filter(Boolean);
      out[p] = { done: mine.filter(d => d.ok).length, tries: mine.length, passes: mine.filter(d => d.answer?.pass).length, spins: st.results.filter(x => x.tv?.spun && tvPlayer(st, x.r) === p).length, actions: st.results.filter(x => x.tv?.kind === 'action' && x.done?.[p]?.ok).length };
    }
    out.winner = duelWinner(st);
    return out;
  },
};
/* Action ou vérité coquin — même roulette, avec la limite d'intensité secrète de Tu préfères coquin :
   chacun choisit sa limite au départ, la partie suit la plus douce, l'intensité monte au fil des tours
   (doux, doux, intime, intime, audacieux, audacieux) sans jamais dépasser la limite. Chacun peut la baisser
   à tout moment : si le défi en cours n'est pas encore relevé, il est réécrit au nouveau niveau.
   Suggestif, jamais explicite ; les photos restent habillées. */
const AV_PLAN = [0, 0, 1, 1, 2, 2];
const AV_FALLBACK = [
  { verite: ['Qu\'est-ce qui t\'a attiré(e) chez moi en premier ?', 'Quel est ton rendez-vous de rêve avec moi ?', 'Quel compliment rêves-tu que je te fasse ?', 'Quelle chanson mettrais-tu pour un slow avec moi ?'],
    action: ['Envoie un selfie avec ton plus beau sourire, juste pour moi', 'Écris « je pense à toi » sur ta main et envoie la photo', 'Prends une photo de ta main posée sur ton cœur', 'Envoie une photo de l\'endroit où tu aimerais qu\'on se retrouve'] },
  { verite: ['Quel détail de moi te reste en tête la nuit ?', 'Qu\'est-ce que tu n\'as encore jamais osé me dire ?', 'Qu\'est-ce qui te fait te sentir désiré(e) ?', 'Quel moment de nous voudrais-tu revivre, seconde par seconde ?'],
    action: ['Envoie une photo de ton regard, en gros plan', 'Prends en photo tes lèvres qui envoient un bisou', 'Envoie une photo de ton parfum', 'Prends une photo de toi dans ta lumière préférée'] },
  { verite: ['Quel geste de moi te donne immédiatement chaud ?', 'Quel mot, chuchoté par moi, te ferait fondre ?', 'Décris notre baiser parfait, sans détails crus.', 'Quelle tenue de moi te ferait perdre le fil de la conversation ?'],
    action: ['Prends un selfie avec ton regard le plus charmeur', 'Envoie une photo de ta tenue préférée pour un date', 'Envoie une photo en noir et blanc de ton plus beau profil', 'Envoie un selfie miroir dans ton plus bel habit'] },
];
const avTier = (st, r) => st.roundTier?.[r] ?? 0;
// la roue coquine : Action, Vérité, Compliment ou Confidence (pas de Duel ni de Surprise). Compliment et
// Confidence ne s'écrivent pas : la carte donne la consigne, celui qui joue répond, l'autre valide.
const AV_CARDS = {
  compliment: [['Fais-moi un compliment sincère que tu ne m\'as encore jamais fait.', 'Dis-moi ce que tu préfères dans mon sourire, et pourquoi.', 'Dis-moi le détail de moi que tu remarques toujours.'],
    ['Dis-moi ce qui te trouble chez moi.', 'Décris ce que tu ressens quand je te prends la main.', 'Dis-moi ce que tu aimes quand je te regarde.'],
    ['Dis-moi ce qui me rend irrésistible à tes yeux.', 'Décris la tenue dans laquelle tu me trouves le plus séduisant(e).', 'Dis-moi quel geste de moi te fait le plus d\'effet.']],
  confidence: [['Confie-moi un rêve que tu n\'as jamais dit à personne.', 'Confie-moi ce que tu as pensé de moi la première fois.', 'Confie-moi un petit secret qui te fait sourire.'],
    ['Confie-moi un moment où tu as eu envie de m\'embrasser sans le dire.', 'Confie-moi ce qui te rend timide avec moi.', 'Confie-moi le message de moi que tu as relu plusieurs fois.'],
    ['Confie-moi ton rendez-vous parfait, sans détails crus.', 'Confie-moi le moment où tu m\'as trouvé(e) le plus séduisant(e).', 'Confie-moi ce que tu n\'oserais me dire qu\'à voix basse.']],
};
const AV_KIND = x => (x < 0.3 ? 'action' : x < 0.6 ? 'verite' : x < 0.8 ? 'compliment' : 'confidence');
RULES.avhot = {
  ...RULES.truth,
  introMs: 40000,
  onReady: RULES.wyrhot.onReady,
  start: RULES.wyrhot.start,
  onOpen: (st, r) => ({ ...st, roundTier: { ...(st.roundTier || {}), [r]: Math.min(AV_PLAN[r] ?? 2, st.cap ?? 0) } }),
  fallback: (st, r, kind) => AV_FALLBACK[avTier(st, r)][kind],
  onStep(st, s) {
    const r = st.round;
    if (s === 1) {
      if (tvOf(st, r)) return st;
      let next = RULES.truth.onStep(st, 1); const tv = tvOf(next, r);
      if (!tv.spun) return next;
      const P = tvPlayer(st, r), kind = AV_KIND(seeded(st.seed, r * 10 + 1)), card = kind === 'compliment' || kind === 'confidence' ? kind : null;
      return { ...next, tv: { ...next.tv, [r]: { ...tv, kind: card ? 'verite' : kind, card, duel: false, swap: false, doers: [P], writer: target(st, P) } } };
    }
    if (s === 2) {
      const tv = tvOf(st, r);
      if (!tv?.card) return RULES.truth.onStep(st, 2);
      if (tv.prompt) return st;
      const list = AV_CARDS[tv.card][avTier(st, r)];
      return { ...st, tv: { ...st.tv, [r]: { ...tv, prompt: list[Math.floor(seeded(st.seed, r * 10 + 5 + (tv.retries || 0)) * list.length)], wrote: false } } };
    }
    return st;
  },
  needs(st, s, p) { const tv = tvOf(st, st.round); if (s === 1 && tv?.card) return false; return RULES.truth.needs(st, s, p); },
  actions: {
    ...RULES.truth.actions,
    lower(st, uid) {
      if (st.phase === 'results' || st.phase === 'intro') return err(409, 'NOT_NOW', 'Pas maintenant.');
      if ((st.cap ?? 0) === 0) return { state: st };
      const cap = st.cap - 1, r = st.round, step = st.step || 0, tv = tvOf(st, r);
      let next = { ...st, cap, lowered: (st.lowered || 0) + 1, ver: st.ver + 1 };
      if (st.phase !== 'open' || avTier(st, r) <= cap) return { state: next };
      next = { ...next, roundTier: { ...next.roundTier, [r]: cap } };
      // défi déjà écrit mais pas encore relevé : on le réécrit au nouveau niveau (le joker n'est pas consommé)
      const relevé = tv && tv.doers.some(d => st.ans[akey(r, 2, d)]);
      if (step >= 1 && step <= 2 && tv && !relevé) {
        const ans = { ...st.ans };
        for (const p of st.players) { delete ans[akey(r, 1, p)]; delete ans[akey(r, 2, p)]; }
        next = { ...next, ans, tv: { ...st.tv, [r]: { ...tv, prompt: null, retries: (tv.retries || 0) + 1 } }, step: 1, opened_at: null, deadline_at: null, rewind: true };
      }
      return { state: next };
    },
  },
  pub(st, uid, get) { const o = RULES.truth.pub(st, uid, get), tv = tvOf(st, st.round); if (o.tv && tv?.card) o.tv.card = tv.card; return { ...o, tier: avTier(st, st.round) }; },
  // aucun point pour l'intimité (Livrable 2) : seuls les tours au palier doux comptent ; aux paliers intime
  // et audacieux, on relève les défis pour le plaisir, jamais pour gagner
  score(a) {
    const res = RULES.truth.score(a), tier = avTier(a.st, a.r);
    if (tier === 0) return { ...res, tier };
    const per = Object.fromEntries(Object.keys(res.per).map(p => [p, 0]));
    return { ...res, per, points: 0, tier, noPoints: true };
  },
  title: (total, st) => (duelWinner(st) ? 'Le plus brûlant' : 'Égalité parfaite'),
  extra(st) { return { ...RULES.truth.extra(st), lowered: st.lowered || 0 }; },
};
// celui qui valide le défi relevé par d : l'auteur du défi, ou l'autre joueur en duel
function validatorOf(st, tv, d) { return tv.duel ? tv.doers.find(x => x !== d) : tv.writer; }

const NEVER_BLUFFS = 3;
const flipTruth = t => (t === 'done' ? 'never' : 'done');
// le joueur que l'on juge : le suivant dans l'ordre (à deux : l'autre)
function target(st, p) { const i = st.players.indexOf(p); return st.players[(i + 1) % st.players.length]; }
function bluffsUsed(st, uid) { return st.results.filter(x => x.claims?.[uid]?.bluff).length; }
// vainqueur d'un duel : plus de points, puis plus de bons jugements ; null = égalité
export function duelWinner(st) {
  const per = st.score.per || {};
  const right = p => st.results.filter(x => x.verdict?.[p] === 'right' || x.guesses?.[p]?.right || x.open?.[p]?.verdict === 'yes' || x.pred?.[p]).length;
  const order = st.players.slice().sort((a, b) => (per[b] || 0) - (per[a] || 0) || right(b) - right(a));
  const [x, y] = order;
  if (!y) return x || null;
  return (per[x] || 0) === (per[y] || 0) && right(x) === right(y) ? null : x;
}

// vitesse moyenne de chacun (manches sans réponse exclues)
function speeds(st) {
  const out = {};
  for (const p of st.players) {
    const t = st.results.map(x => x.ms?.[p]).filter(v => v != null);
    out[p] = { avg_ms: t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : null };
  }
  return out;
}

/* ---------------- création ---------------- */
// players : [{id}] dans l'ordre d'arrivée ; rand : nombre dans [0,1[ (pour la manche éclair)
export function init(game, players, { live, now, rand = Math.random, n, items = [] }) {
  const R = RULES[game];
  const rounds = n || R.rounds;
  const base = { players: players.map(p => p.id), n: rounds };
  return {
    engine: 'live', game, ver: 1, rhythm: live ? 'live' : 'async', ...base, flash: null,
    ...(R.setup ? R.setup(base, { live, rand, items }) : {}),
    says: {}, next: {},
    phase: 'intro', round: -1, ready: {}, intro_until: now + (R.introMs || T.INTRO_MS),
    opened_at: null, deadline_at: null, reveal_at: null, phase_until: null, paused_at: null,
    ans: {},        // "manche:joueur" → { c: choix, ms: temps de réponse }
    results: [],    // une entrée par manche révélée
    reactions: {},  // "manche:joueur" → emoji
    score: { total: 0, streak: 0, best: 0, matches: 0, per: Object.fromEntries(base.players.map(p => [p, 0])) },
    step: 0,
  };
}

const key = (r, uid) => r + ':' + uid;
// réponse d'une étape de manche (étape 0 : même clé qu'avant, pour les parties déjà commencées)
const akey = (r, s, uid) => (s ? r + '~' + s : r) + ':' + uid;
const cur = st => st.step || 0;
// qui doit agir à l'étape en cours (par défaut : tout le monde)
const needs = (st, p) => (RULES[st.game].needs ? RULES[st.game].needs(st, cur(st), p) : true);
const pending = st => st.players.filter(p => needs(st, p) && st.ans[akey(st.round, cur(st), p)] == null);
const answeredAll = st => pending(st).length === 0;
const durationOf = (st, r, s) => RULES[st.game].duration(r, st, s);

function openRound(st, r, now) {
  const live = st.rhythm === 'live';
  const special = RULES[st.game].special(r, st);
  const lead = r === 0 ? T.COUNT_MS : live && special ? T.BANNER_MS : T.GAP_MS;
  const opened = now + lead;
  if (RULES[st.game].onOpen) st = RULES[st.game].onOpen(st, r);
  return {
    ...st, phase: 'open', round: r, step: 0, opened_at: opened,
    deadline_at: live ? opened + durationOf(st, r, 0) : null,
    reveal_at: null, phase_until: null, paused_at: null,
  };
}

// étape suivante d'une manche à plusieurs temps (ex. annoncer, puis juger)
function openStep(st, s, now) {
  if (RULES[st.game].onStep) st = RULES[st.game].onStep(st, s);
  const opened = now + T.STEP_MS;
  return { ...st, phase: 'open', step: s, opened_at: opened, deadline_at: st.rhythm === 'live' ? opened + durationOf(st, st.round, s) : null, paused_at: null };
}
function endStep(st, now) {
  const steps = RULES[st.game].steps || 1;
  return cur(st) + 1 < steps ? openStep(st, cur(st) + 1, now) : closeRound(st, now);
}

function closeRound(st, now) {
  const R = RULES[st.game], r = st.round, live = st.rhythm === 'live';
  const picks = st.players.map(p => st.ans[akey(r, 0, p)] || null);
  const res = R.score({
    choices: picks.map(a => (a ? a.c : null)), times: picks.map(a => (a ? a.ms : null)),
    live, flash: live && r === st.flash, final: r === st.n - 1, streak: st.score.streak, st, r,
    get: (s, p) => st.ans[akey(r, s, p)] || null,
  });
  const a = {}, ms = {};
  st.players.forEach((p, k) => { a[p] = picks[k] ? picks[k].c : null; ms[p] = picks[k] ? picks[k].ms : null; });
  const per = { ...(st.score.per || {}) };
  if (res.per) for (const [p, v] of Object.entries(res.per)) per[p] = (per[p] || 0) + v;
  const score = {
    total: st.score.total + res.points, streak: res.streak || 0,
    best: Math.max(st.score.best, res.streak || 0), matches: st.score.matches + (res.match ? 1 : 0), per,
  };
  const entry = { r, a, ms, ...res, flash: live && r === st.flash, final: r === st.n - 1, card: st.cards?.[r] || null, total: score.total };
  const results = st.results.concat([entry]);
  const reveal = now + T.REVEAL_DELAY;
  const dur = R.revealMs ? R.revealMs(entry, st) : T.REVEAL_MS;
  const next = { ...st, results, score, phase: 'reveal', reveal_at: reveal, phase_until: live ? reveal + dur : reveal };
  // à ton rythme : on enchaîne tout de suite, chacun verra la révélation en revenant
  return live ? next : afterReveal(next, now);
}

function afterReveal(st, now) {
  const R = RULES[st.game];
  if (st.round + 1 < st.n && !(R.over && R.over(st))) return openRound(st, st.round + 1, now);
  return { ...st, phase: 'results', phase_until: null, deadline_at: null, opened_at: null };
}

/* ---------------- le temps qui passe ----------------
   Appelée à chaque lecture et à chaque action. Renvoie le même objet si rien ne change.
   seen : { joueur: dernière présence (ms) } */
export function advance(st, now, seen = {}) {
  if (!st || st.engine !== 'live') return st;
  let cur = st;
  for (let guard = 0; guard < 30; guard++) {
    const nx = step(cur, now, seen);
    if (nx === cur) break;
    cur = nx;
  }
  return cur === st ? st : { ...cur, ver: st.ver + 1 };
}

function step(st, now, seen) {
  const live = st.rhythm === 'live';
  const away = p => live && seen[p] != null && now - seen[p] > T.AWAY_MS;
  switch (st.phase) {
    case 'intro':
      if (st.players.every(p => st.ready[p]) || now >= st.intro_until) return openRound(RULES[st.game].start ? RULES[st.game].start(st) : st, 0, now);
      return st;
    case 'open':
      if (st.rewind) { const { rewind, ...rest } = st; return openStep(rest, cur(st), now); } // joker : l'étape rouvre avec un délai plein
      if (answeredAll(st) || st.skipped?.[st.round]) return st.skipped?.[st.round] ? closeRound(st, now) : endStep(st, now);
      if (live && now > st.deadline_at + T.GRACE_MS) return endStep(st, now);
      // en direct, quelqu'un qui n'a pas encore répondu a disparu : on met en pause
      if (live && pending(st).some(away)) return { ...st, phase: 'paused', paused_at: now };
      return st;
    case 'paused':
      if (st.players.every(p => seen[p] == null || now - seen[p] < T.BACK_MS)) // reprise, échéance pleine, réponses gardées
        return cur(st) ? openStep(st, cur(st), now) : openRound(st, st.round, now);
      return st;
    case 'reveal':
      // fin du temps de révélation, ou tout le monde a touché « Continuer »
      if (now >= st.phase_until || st.players.every(p => st.next?.[key(st.round, p)])) return afterReveal(st, now);
      return st;
    default:
      return st;
  }
}

/* ---------------- les actions des joueurs ----------------
   items : questions de la partie (pour vérifier le nombre d'options). Renvoie { state } ou { error }. */
export function act(st, uid, type, payload = {}, now, items = []) {
  if (!st || st.engine !== 'live') return err(409, 'NOT_LIVE', 'Cette partie n\'utilise pas ce mode.');
  if (!st.players.includes(uid)) return err(403, 'NOT_PLAYER', 'Tu ne fais pas partie de cette partie.');
  if (st.phase === 'results') return err(409, 'FINISHED', 'Cette partie est terminée.');

  if (type === 'ready') {
    if (st.phase !== 'intro') return { state: st };
    let base = st;
    if (RULES[st.game].onReady) { const o = RULES[st.game].onReady(st, uid, payload); if (o.error) return o; base = o.state; }
    return { state: { ...base, ready: { ...base.ready, [uid]: true }, ver: st.ver + 1 } };
  }

  if (type === 'answer') {
    const r = Number(payload.round), s = Number(payload.step || 0), c = Number(payload.choice);
    const R = RULES[st.game];
    if (st.phase !== 'open' || r !== st.round || s !== cur(st)) return err(409, 'WRONG_ROUND', 'Cette manche n\'est plus ouverte.');
    if (now < st.opened_at - 250) return err(409, 'NOT_OPEN', 'Attends le signal de départ.');
    if (st.rhythm === 'live' && now > st.deadline_at + T.GRACE_MS) return err(410, 'DEADLINE_PASSED', 'Trop tard !');
    const it = items[r];
    if (!it) return err(400, 'INVALID_ANSWER', 'Choisis une réponse.');
    if (!needs(st, uid)) return err(409, 'NOTHING_TO_DO', 'Rien à faire pour toi à cette étape.');
    if (st.ans[akey(r, s, uid)] != null) return err(409, 'ALREADY_ANSWERED', 'Tu as déjà répondu.');
    let value;
    if (R.validate) { const v = R.validate(st, uid, s, payload, it); if (v.error) return err(...v.error); value = v.value; }
    else { if (!Number.isInteger(c) || c < 0 || c >= R.options(st, it)) return err(400, 'INVALID_ANSWER', 'Choisis une réponse.'); value = { c }; }
    const ms = Math.min(st.rhythm === 'live' ? durationOf(st, r, s) : Infinity, Math.max(0, now - st.opened_at));
    return { state: { ...st, ans: { ...st.ans, [akey(r, s, uid)]: { ...value, ms: st.rhythm === 'live' ? ms : null } }, ver: st.ver + 1 } };
  }

  if (type === 'react') {
    const r = Number(payload.round);
    if (!REACTIONS.includes(payload.emoji)) return err(400, 'INVALID_REACTION', 'Réaction inconnue.');
    if (!st.results.some(x => x.r === r)) return err(409, 'NOT_REVEALED', 'Cette manche n\'est pas encore révélée.');
    if (st.reactions[key(r, uid)]) return err(409, 'ALREADY_REACTED', 'Tu as déjà réagi.');
    return { state: { ...st, reactions: { ...st.reactions, [key(r, uid)]: payload.emoji }, ver: st.ver + 1 } };
  }

  if (RULES[st.game].actions && RULES[st.game].actions[type]) return RULES[st.game].actions[type](st, uid, payload, now, items);

  if (type === 'say') {
    // se justifier après un désaccord (jeux avec talk), une phrase par manche
    const r = Number(payload.round), text = String(payload.text || '').replace(/\s+/g, ' ').trim();
    const res = st.results.find(x => x.r === r);
    if (!RULES[st.game].talk) return err(400, 'UNKNOWN_ACTION', 'Action inconnue.');
    if (!res) return err(409, 'NOT_REVEALED', 'Cette manche n\'est pas encore révélée.');
    if (!(RULES[st.game].canTalk ? RULES[st.game].canTalk(res, uid) : !res.match)) return err(409, 'NO_DEBATE', 'Vous étiez d\'accord !');
    if (st.rhythm === 'live' && !(st.phase === 'reveal' && st.round === r)) return err(409, 'TOO_LATE', 'La manche suivante a commencé.');
    const maxLen = RULES[st.game].talkMax || 100;
    if (text.length < 2 || text.length > maxLen) return err(400, 'INVALID_TEXT', `Une phrase de 2 à ${maxLen} caractères.`);
    if (st.says[key(r, uid)]) return err(409, 'ALREADY_SAID', 'Tu t\'es déjà justifié.');
    return { state: { ...st, says: { ...st.says, [key(r, uid)]: text }, ver: st.ver + 1 } };
  }

  if (type === 'next') {
    // « Continuer » : la révélation se termine quand tout le monde a touché le bouton
    if (st.phase !== 'reveal') return { state: st };
    return { state: { ...st, next: { ...st.next, [key(st.round, uid)]: true }, ver: st.ver + 1 } };
  }

  if (type === 'async') {
    // C6 : un joueur a disparu, l'autre choisit de continuer chacun à son rythme
    if (st.rhythm !== 'live' || st.phase !== 'paused') return err(409, 'NOT_PAUSED', 'La partie n\'est pas en pause.');
    const s = { ...st, rhythm: 'async', flash: null }; // plus de chrono, donc plus de manche éclair
    return { state: { ...openRound(s, st.round, now), ver: st.ver + 1 } };
  }

  return err(400, 'UNKNOWN_ACTION', 'Action inconnue.');
}

/* ---------------- ce que voit un joueur ----------------
   Les choix des autres pour la manche ouverte restent secrets : seulement « a répondu ». */
export function view(st, uid) {
  if (!st || st.engine !== 'live') return null;
  const r = st.round;
  const opened = st.phase === 'open' || st.phase === 'paused';
  const answered = opened ? st.players.filter(p => st.ans[akey(r, cur(st), p)] != null) : [];
  const mine = st.ans[akey(r, cur(st), uid)] || null;
  const R = RULES[st.game];
  return {
    game: st.game, rhythm: st.rhythm, phase: st.phase, round: r, n: st.n, flash: st.rhythm === 'live' ? st.flash : null,
    players: st.players, ready: st.ready, intro_until: st.intro_until,
    opened_at: st.opened_at, deadline_at: st.deadline_at, reveal_at: st.reveal_at, phase_until: st.phase_until, paused_at: st.paused_at,
    answered, mine: st.phase === 'open' || st.phase === 'paused' ? mine : null,
    results: st.results, reactions: st.reactions, score: st.score, ver: st.ver,
    roundTier: st.roundTier || {}, myLevel: st.levels?.[uid] ?? null, canLower: (st.cap ?? 0) > 0, skipped: st.skipped || {},
    cards: st.cards || {}, flip: st.flip ?? null, target: st.target ?? null, says: st.says || {}, next: st.phase === 'reveal' ? st.players.filter(p => st.next?.[key(r, p)]) : [],
    step: cur(st), waiting: opened ? pending(st) : [], needs: opened ? needs(st, uid) : false,
    pub: R.pub && opened ? R.pub(st, uid, (s, p) => st.ans[akey(r, s, p)] || null) : null,
  };
}

/* à qui c'est de jouer (pour « Mes parties ») */
export function turnOf(st, uid) {
  if (!st || st.engine !== 'live') return null;
  if (st.phase === 'results') return [null, 'Terminée'];
  if (st.phase === 'intro') return st.ready[uid] ? ['them', 'On attend les autres'] : ['me', 'La partie commence'];
  if (st.phase === 'paused') return ['me', 'Partie en pause'];
  if (st.phase === 'open' && pending(st).includes(uid)) return ['me', `Manche ${st.round + 1} sur ${st.n}`];
  return ['them', 'On attend les autres'];
}

/* statistiques de fin propres au jeu */
export function stats(st) {
  const R = RULES[st.game];
  return R.extra ? R.extra(st) : {};
}

// jeux P1 et P2 (shared/live-more.js)
registerMore(RULES, { akey, err, target, seeded, REACTIONS, duelWinner });
