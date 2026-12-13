/* Jeux classiques à deux, en direct : Morpion, Puissance 4, Pendu, Pierre-feuille-ciseaux.
   Logique partagée : le serveur l'applique (et refuse les coups invalides), l'écran l'utilise pour l'affichage.
   L'état est un objet JSON ; p = 0 ou 1, l'index du joueur (ordre d'arrivée dans la partie). */

const LINES3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const C4W = 7, C4H = 6;
export const HANG_MAX = 7;
export const RPS = ['pierre', 'feuille', 'ciseaux'];
const BEATS = { pierre: 'ciseaux', feuille: 'pierre', ciseaux: 'feuille' };
export const normWord = w => String(w || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/* Matchs : Morpion en 3 manches gagnantes, Puissance 4 en 2. Le match gagné, « next » en relance un nouveau.
   Morpion Chaos : 3 pions maximum par joueur, le plus ancien disparaît. Puissance 4 Duel : chrono par coup
   facultatif (15 s, sinon le tour passe) et un objectif secret bonus par manche.
   Pendu « Le mot sous tension » : catégories, mot personnalisé ou tiré au sort, indice payant, points par cœurs restants. */
export const MATCH = { ttt: 3, c4: 2 };
export const C4_TURN_MS = 15000;
export const C4_GOALS = { centre: 'Poser 3 jetons dans la colonne du milieu', bords: 'Jouer dans les deux colonnes du bord', diagonale: 'Gagner avec une diagonale', rapide: 'Gagner en 8 coups ou moins' };
export const HANG_CATS = {
  'Amour': ['TENDRESSE', 'BAISER', 'CÂLIN', 'ROMANTIQUE', 'FIANÇAILLES', 'COMPLICITÉ', 'RENDEZ-VOUS', 'SÉRÉNADE', 'DÉCLARATION', 'COUP DE FOUDRE'],
  'Haïti': ['JACMEL', 'LABADEE', 'KOMPA', 'GRIOT', 'CITADELLE', 'PIKLIZ', 'KREYÒL', 'CAP-HAÏTIEN', 'TAP-TAP', 'SOUP JOUMOU'],
  'Voyage': ['VALISE', 'PASSEPORT', 'AVENTURE', 'CROISIÈRE', 'MONTAGNE', 'PLAGE', 'AÉROPORT', 'RANDONNÉE', 'BOUSSOLE', 'HORIZON'],
  'Cuisine': ['CHOCOLAT', 'MANGUE', 'ANANAS', 'CANNELLE', 'GÂTEAU', 'BANANE PESÉE', 'CONFITURE', 'VANILLE', 'CROISSANT', 'LIMONADE'],
  'Musique': ['GUITARE', 'TAMBOUR', 'REFRAIN', 'MÉLODIE', 'CONCERT', 'SAXOPHONE', 'KARAOKÉ', 'VIOLON', 'PLAYLIST', 'SLOW'],
};

function base(v, starter = 0) {
  return { v, seq: 0, round: 1, scores: [0, 0], starter, turn: starter, over: false, winner: null, line: null };
}
export function initBoard(v, starter = 0, opts = {}) {
  const s = base(v, starter);
  if (v === 'ttt') { s.cells = Array(9).fill(null); s.variant = opts.variant || 'classic'; s.order = [[], []]; s.target = MATCH.ttt; }
  if (v === 'c4') { s.cells = Array(C4W * C4H).fill(null); s.last = null; s.target = MATCH.c4; s.timer = !!opts.timer; s.turnAt = opts.now || null; s.goals = opts.goals || null; s.moves = [0, 0]; s.bonus = opts.bonus || [0, 0]; s.got = [false, false]; }
  if (v === 'rps') { s.picks = [null, null]; s.history = []; s.target = 3; }
  if (v === 'hang') { s.phase = 'word'; s.setter = starter; s.guessed = []; s.wrong = 0; s.mask = ''; s.len = 0; s.cat = null; s.hint = false; }
  return s;
}
const fresh = (s, now, rand = Math.random) => {
  const matchOver = s.match != null;
  const n = initBoard(s.v, 1 - s.starter, { variant: s.variant, timer: s.timer, now, bonus: matchOver ? [0, 0] : s.bonus, goals: s.v === 'c4' ? drawGoals(rand) : null });
  n.scores = matchOver ? [0, 0] : s.scores.slice(); n.round = matchOver ? 1 : s.round + 1; n.seq = s.seq; n.matches = s.matches || [0, 0];
  n.history = (s.history || []).slice(-60); n.match_no = (s.match_no || 1) + (matchOver ? 1 : 0);
  if (s.v === 'rps') n.history = [];
  return n;
};
export function drawGoals(rand = Math.random) { const k = Object.keys(C4_GOALS); const a = Math.floor(rand() * k.length); let b = Math.floor(rand() * k.length); if (b === a) b = (b + 1) % k.length; return [k[a], k[b]]; }
// fin de manche : point au gagnant, match gagné au premier qui atteint l'objectif
function endRound(s, w) {
  s.over = true; s.winner = w;
  if (w === 0 || w === 1) { s.scores[w]++; if (s.target && s.scores[w] >= s.target) { s.match = w; s.matches = (s.matches || [0, 0]).slice(); s.matches[w]++; } }
  logRound(s);
}
// chaque manche jouée est gardée : qui l'a gagnée, le score à ce moment, la fin d'un match
function logRound(s) {
  s.history = (s.history || []).concat([{ round: s.round, match: s.match_no || 1, winner: s.winner, scores: s.scores.slice(), matchWon: s.match ?? null, points: s.points ?? null }]).slice(-60);
}

function c4win(cells, i) {
  const p = cells[i], r0 = Math.floor(i / C4W), c0 = i % C4W;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const line = [i];
    for (const sg of [1, -1]) for (let k = 1; k < 4; k++) {
      const r = r0 + dr * k * sg, c = c0 + dc * k * sg;
      if (r < 0 || r >= C4H || c < 0 || c >= C4W || cells[r * C4W + c] !== p) break;
      line.push(r * C4W + c);
    }
    if (line.length >= 4) return line;
  }
  return null;
}
export function maskOf(word, guessed) {
  return [...String(word)].map(ch => { const n = normWord(ch); return /[A-Z]/.test(n) ? (guessed.includes(n) ? ch.toUpperCase() : '_') : ch; }).join('');
}

/* applique un coup ; renvoie { state, secret? } ou { error } */
export function applyMove(st, p, b, secret) {
  const s = JSON.parse(JSON.stringify(st));
  const E = error => ({ error });
  if (b.action === 'next') { if (!s.over && !(s.v === 'rps' && s.done)) return E('La manche n\'est pas finie.'); const n = fresh(s, b.now); n.seq++; return { state: n, secret: null }; }
  // réglages avant le premier coup d'un match : variante Chaos (morpion), chrono par coup (Puissance 4)
  if (b.action === 'option') {
    const fresh0 = s.round === 1 && s.scores[0] + s.scores[1] === 0 && (s.cells || []).every(x => x == null);
    if (!fresh0) return E('Les réglages se choisissent avant le premier coup du match.');
    if (s.v === 'ttt' && ['classic', 'chaos'].includes(b.variant)) s.variant = b.variant;
    else if (s.v === 'c4' && typeof b.timer === 'boolean') { s.timer = b.timer; s.turnAt = b.now || null; }
    else return E('Réglage inconnu.');
    s.seq++;
    return { state: s };
  }

  if (s.v === 'ttt' || s.v === 'c4') {
    if (s.over) return E('La manche est finie : lancez la suivante.');
    if (s.turn !== p) return E('Ce n\'est pas ton tour.');
    let i;
    if (s.v === 'ttt') {
      i = Number(b.cell); if (!Number.isInteger(i) || i < 0 || i > 8 || s.cells[i] != null) return E('Case invalide.');
      // Chaos : au 4e pion, le plus ancien disparaît
      if (s.variant === 'chaos') { s.order = s.order || [[], []]; if (s.order[p].length >= 3) s.cells[s.order[p].shift()] = null; s.order[p].push(i); }
    } else {
      const c = Number(b.col); if (!Number.isInteger(c) || c < 0 || c >= C4W) return E('Colonne invalide.');
      i = -1; for (let r = C4H - 1; r >= 0; r--) if (s.cells[r * C4W + c] == null) { i = r * C4W + c; break; }
      if (i < 0) return E('Cette colonne est pleine.');
      s.last = i;
    }
    s.cells[i] = p;
    if (s.v === 'c4') { s.moves = s.moves || [0, 0]; s.moves[p]++; }
    const line = s.v === 'ttt' ? (LINES3.find(l => l.every(k => s.cells[k] === p)) || null) : c4win(s.cells, i);
    if (line) { s.line = line; endRound(s, p); }
    else if (s.cells.every(x => x != null)) endRound(s, 'draw');
    else { s.turn = 1 - p; if (s.v === 'c4') s.turnAt = b.now || null; }
    if (s.v === 'c4' && s.over && s.goals) for (const q of [0, 1]) if (!s.got?.[q] && goalDone(s, q)) { s.got[q] = true; s.bonus[q]++; }
    s.seq++;
    return { state: s };
  }

  if (s.v === 'rps') {
    if (s.done) return E('La manche est finie : lancez la suivante.');
    if (!RPS.includes(b.pick)) return E('Choisis pierre, feuille ou ciseaux.');
    if (s.picks[p]) return E('Tu as déjà choisi.');
    s.picks[p] = b.pick;
    if (s.picks[0] && s.picks[1]) {
      const [a, c] = s.picks, w = a === c ? 'draw' : BEATS[a] === c ? 0 : 1;
      if (w !== 'draw') s.scores[w]++;
      s.history.push({ a, b: c, w });
      s.last = { a, b: c, w };
      s.picks = [null, null];
      const tally = [0, 1].map(k => s.history.filter(h => h.w === k).length);
      if (tally[0] >= s.target || tally[1] >= s.target) { s.done = true; s.winner = tally[0] >= s.target ? 0 : 1; s.over = true; logRound(s); }
    }
    s.seq++;
    return { state: s };
  }

  if (s.v === 'hang') {
    const guesser = 1 - s.setter;
    if (b.action === 'word') {
      if (p !== s.setter) return E('C\'est l\'autre joueur qui choisit le mot.');
      if (s.phase !== 'word') return E('Le mot est déjà choisi.');
      // un mot personnalisé, ou un mot tiré au sort dans une catégorie (la catégorie est montrée à celui qui devine)
      if (b.cat != null && !HANG_CATS[b.cat]) return E('Catégorie inconnue.');
      const pool = b.cat && !b.word ? HANG_CATS[b.cat] : null;
      const w = pool ? pool[Math.floor((b.rand ?? Math.random()) * pool.length)] : String(b.word || '').trim().replace(/\s+/g, ' ');
      s.cat = b.cat || null;
      const letters = normWord(w).replace(/[^A-Z]/g, '');
      if (letters.length < 3 || w.length > 24 || !/^[\p{L} '-]+$/u.test(w)) return E('Choisis un mot de 3 à 24 lettres (lettres, espaces, tirets).');
      s.phase = 'guess'; s.len = w.length; s.mask = maskOf(w, []); s.seq++;
      return { state: s, secret: w };
    }
    if (s.phase !== 'guess') return E(s.phase === 'word' ? 'Attends que le mot soit choisi.' : 'La manche est finie.');
    if (p !== guesser) return E('C\'est l\'autre joueur qui devine.');
    const word = secret || '', target = normWord(word);
    if (b.action === 'hint') {
      // indice : une lettre du mot est révélée, contre un cœur ; une fois par manche
      if (s.hint) return E('Un seul indice par manche.');
      if (s.wrong >= HANG_MAX - 1) return E('Plus assez de cœurs pour un indice.');
      const miss = [...new Set(target.replace(/[^A-Z]/g, ''))].filter(x => !s.guessed.includes(x));
      if (!miss.length) return E('Plus rien à révéler.');
      const L = miss[Math.floor((b.rand ?? Math.random()) * miss.length)];
      s.guessed.push(L); s.hint = L; s.wrong++;
      s.mask = maskOf(word, s.guessed);
      if (!s.mask.includes('_')) { s.over = true; s.winner = guesser; }
    } else if (b.guess) {
      const g = normWord(String(b.guess).trim());
      if (g.length < 2) return E('Propose un mot.');
      if (g.replace(/[^A-Z]/g, '') === target.replace(/[^A-Z]/g, '')) { s.mask = word.toUpperCase(); s.over = true; s.winner = guesser; }
      else s.wrong = Math.min(HANG_MAX, s.wrong + 2);
    } else {
      const L = normWord(b.letter).replace(/[^A-Z]/g, '');
      if (L.length !== 1) return E('Choisis une lettre.');
      if (s.guessed.includes(L)) return E('Lettre déjà proposée.');
      s.guessed.push(L);
      if (!target.includes(L)) s.wrong++;
      s.mask = maskOf(word, s.guessed);
      if (!s.mask.includes('_')) { s.over = true; s.winner = guesser; }
    }
    if (!s.over && s.wrong >= HANG_MAX) { s.over = true; s.winner = s.setter; }
    // points : qui devine gagne autant de points que de cœurs restants ; sinon, qui a choisi le mot gagne
    // autant de points que de lettres encore cachées
    if (s.over) { s.phase = 'over'; s.points = s.winner === guesser ? HANG_MAX - s.wrong : (s.mask.match(/_/g) || []).length; s.scores[s.winner] += s.points; logRound(s); }
    s.seq++;
    return { state: s };
  }
  return E('Jeu inconnu.');
}

// objectif secret du Puissance 4, vérifié en fin de manche
function goalDone(s, q) {
  const g = s.goals?.[q], mine = s.cells.map((x, i) => (x === q ? i : -1)).filter(i => i >= 0);
  if (g === 'centre') return mine.filter(i => i % C4W === 3).length >= 3;
  if (g === 'bords') return mine.some(i => i % C4W === 0) && mine.some(i => i % C4W === C4W - 1);
  if (g === 'diagonale') { if (s.winner !== q || !s.line) return false; const r = s.line.map(i => Math.floor(i / C4W)), c = s.line.map(i => i % C4W); return new Set(r).size > 1 && new Set(c).size > 1; }
  if (g === 'rapide') return s.winner === q && s.moves[q] <= 8;
  return false;
}
// le temps qui passe (Puissance 4 avec chrono) : sans coup après 15 s, le tour passe à l'autre
export function tickBoard(st, now) {
  if (!st || st.v !== 'c4' || !st.timer || st.over || !st.turnAt || now < st.turnAt + C4_TURN_MS) return st;
  return { ...st, turn: 1 - st.turn, turnAt: now, skips: (st.skips || 0) + 1, seq: st.seq + 1 };
}

/* ce qu'un joueur a le droit de voir */
export function publicBoard(st, p, secret, isAdmin) {
  if (!st) return null;
  const s = { ...st };
  if (s.v === 'rps' && !isAdmin) s.picks = s.picks.map((x, k) => (k === p ? x : x ? 'hidden' : null));
  if (s.v === 'hang') s.word = (isAdmin || p === s.setter || s.phase === 'over') ? secret || null : null;
  // objectif secret : chacun ne voit que le sien, jusqu'à la fin de la manche
  if (s.v === 'c4' && s.goals && !s.over && !isAdmin) s.goals = s.goals.map((g, k) => (k === p ? g : null));
  return s;
}
