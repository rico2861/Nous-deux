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
  AWAY_MS: 22000,    // sans nouvelles d'un joueur depuis ce délai : pause (la présence est notée toutes les 10 s)
  BACK_MS: 12000,    // un joueur est « revenu » s'il s'est manifesté depuis moins que ce délai
};

export const REACTIONS = ['😂', '❤️', '😳', '🔥'];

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
};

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
    phase: 'intro', round: -1, ready: {}, intro_until: now + T.INTRO_MS,
    opened_at: null, deadline_at: null, reveal_at: null, phase_until: null, paused_at: null,
    ans: {},        // "manche:joueur" → { c: choix, ms: temps de réponse }
    results: [],    // une entrée par manche révélée
    reactions: {},  // "manche:joueur" → emoji
    score: { total: 0, streak: 0, best: 0, matches: 0 },
  };
}

const key = (r, uid) => r + ':' + uid;
const answeredAll = st => st.players.every(p => st.ans[key(st.round, p)] != null);

function openRound(st, r, now) {
  const live = st.rhythm === 'live';
  const special = RULES[st.game].special(r, st);
  const lead = r === 0 ? T.COUNT_MS : live && special ? T.BANNER_MS : T.GAP_MS;
  const opened = now + lead;
  return {
    ...st, phase: 'open', round: r, opened_at: opened,
    deadline_at: live ? opened + RULES[st.game].duration(r, st) : null,
    reveal_at: null, phase_until: null, paused_at: null,
  };
}

function closeRound(st, now) {
  const R = RULES[st.game], r = st.round, live = st.rhythm === 'live';
  const picks = st.players.map(p => st.ans[key(r, p)] || null);
  const res = R.score({
    choices: picks.map(a => (a ? a.c : null)), times: picks.map(a => (a ? a.ms : null)),
    live, flash: live && r === st.flash, final: r === st.n - 1, streak: st.score.streak, st, r,
  });
  const a = {}, ms = {};
  st.players.forEach((p, k) => { a[p] = picks[k] ? picks[k].c : null; ms[p] = picks[k] ? picks[k].ms : null; });
  const score = {
    total: st.score.total + res.points, streak: res.streak,
    best: Math.max(st.score.best, res.streak), matches: st.score.matches + (res.match ? 1 : 0),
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
  if (st.round + 1 < st.n) return openRound(st, st.round + 1, now);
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
      if (st.players.every(p => st.ready[p]) || now >= st.intro_until) return openRound(st, 0, now);
      return st;
    case 'open':
      if (answeredAll(st)) return closeRound(st, now);
      if (live && now > st.deadline_at + T.GRACE_MS) return closeRound(st, now);
      // en direct, quelqu'un qui n'a pas encore répondu a disparu : on met en pause
      if (live && st.players.some(p => st.ans[key(st.round, p)] == null && away(p))) return { ...st, phase: 'paused', paused_at: now };
      return st;
    case 'paused':
      if (st.players.every(p => seen[p] == null || now - seen[p] < T.BACK_MS)) return openRound(st, st.round, now); // reprise, échéance pleine, réponses gardées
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
    return { state: { ...st, ready: { ...st.ready, [uid]: true }, ver: st.ver + 1 } };
  }

  if (type === 'answer') {
    const r = Number(payload.round), c = Number(payload.choice);
    if (st.phase !== 'open' || r !== st.round) return err(409, 'WRONG_ROUND', 'Cette manche n\'est plus ouverte.');
    if (now < st.opened_at - 250) return err(409, 'NOT_OPEN', 'Attends le signal de départ.');
    if (st.rhythm === 'live' && now > st.deadline_at + T.GRACE_MS) return err(410, 'DEADLINE_PASSED', 'Trop tard !');
    const it = items[r];
    if (!Number.isInteger(c) || !it || c < 0 || c >= RULES[st.game].options(st, it)) return err(400, 'INVALID_ANSWER', 'Choisis une réponse.');
    if (st.ans[key(r, uid)] != null) return err(409, 'ALREADY_ANSWERED', 'Tu as déjà répondu.');
    const ms = Math.min(st.rhythm === 'live' ? RULES[st.game].duration(r, st) : Infinity, Math.max(0, now - st.opened_at));
    return { state: { ...st, ans: { ...st.ans, [key(r, uid)]: { c, ms: st.rhythm === 'live' ? ms : null } }, ver: st.ver + 1 } };
  }

  if (type === 'react') {
    const r = Number(payload.round);
    if (!REACTIONS.includes(payload.emoji)) return err(400, 'INVALID_REACTION', 'Réaction inconnue.');
    if (!st.results.some(x => x.r === r)) return err(409, 'NOT_REVEALED', 'Cette manche n\'est pas encore révélée.');
    if (st.reactions[key(r, uid)]) return err(409, 'ALREADY_REACTED', 'Tu as déjà réagi.');
    return { state: { ...st, reactions: { ...st.reactions, [key(r, uid)]: payload.emoji }, ver: st.ver + 1 } };
  }

  if (type === 'say') {
    // se justifier après un désaccord (jeux avec talk), une phrase par manche
    const r = Number(payload.round), text = String(payload.text || '').replace(/\s+/g, ' ').trim();
    const res = st.results.find(x => x.r === r);
    if (!RULES[st.game].talk) return err(400, 'UNKNOWN_ACTION', 'Action inconnue.');
    if (!res) return err(409, 'NOT_REVEALED', 'Cette manche n\'est pas encore révélée.');
    if (res.match) return err(409, 'NO_DEBATE', 'Vous étiez d\'accord !');
    if (st.rhythm === 'live' && !(st.phase === 'reveal' && st.round === r)) return err(409, 'TOO_LATE', 'La manche suivante a commencé.');
    if (text.length < 2 || text.length > 100) return err(400, 'INVALID_TEXT', 'Une phrase de 2 à 100 caractères.');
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
  const answered = st.phase === 'open' || st.phase === 'paused' ? st.players.filter(p => st.ans[key(r, p)] != null) : [];
  const mine = st.ans[key(r, uid)] || null;
  return {
    game: st.game, rhythm: st.rhythm, phase: st.phase, round: r, n: st.n, flash: st.rhythm === 'live' ? st.flash : null,
    players: st.players, ready: st.ready, intro_until: st.intro_until,
    opened_at: st.opened_at, deadline_at: st.deadline_at, reveal_at: st.reveal_at, phase_until: st.phase_until, paused_at: st.paused_at,
    answered, mine: st.phase === 'open' || st.phase === 'paused' ? mine : null,
    results: st.results, reactions: st.reactions, score: st.score, ver: st.ver,
    cards: st.cards || {}, says: st.says || {}, next: st.phase === 'reveal' ? st.players.filter(p => st.next?.[key(r, p)]) : [],
  };
}

/* à qui c'est de jouer (pour « Mes parties ») */
export function turnOf(st, uid) {
  if (!st || st.engine !== 'live') return null;
  if (st.phase === 'results') return [null, 'Terminée'];
  if (st.phase === 'intro') return st.ready[uid] ? ['them', 'On attend les autres'] : ['me', 'La partie commence'];
  if (st.phase === 'paused') return ['me', 'Partie en pause'];
  if (st.phase === 'open' && st.ans[key(st.round, uid)] == null) return ['me', `Manche ${st.round + 1} sur ${st.n}`];
  return ['them', 'On attend les autres'];
}

/* statistiques de fin propres au jeu */
export function stats(st) {
  const R = RULES[st.game];
  return R.extra ? R.extra(st) : {};
}
