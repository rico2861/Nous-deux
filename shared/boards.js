/* Jeux classiques à deux, en direct : Morpion, Puissance 4, Pendu, Pierre-feuille-ciseaux.
   Logique partagée : le serveur l'applique (et refuse les coups invalides), l'écran l'utilise pour l'affichage.
   L'état est un objet JSON ; p = 0 ou 1, l'index du joueur (ordre d'arrivée dans la partie). */

const LINES3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const C4W = 7, C4H = 6;
export const HANG_MAX = 7;
export const RPS = ['pierre', 'feuille', 'ciseaux'];
const BEATS = { pierre: 'ciseaux', feuille: 'pierre', ciseaux: 'feuille' };
export const normWord = w => String(w || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function base(v, starter = 0) {
  return { v, seq: 0, round: 1, scores: [0, 0], starter, turn: starter, over: false, winner: null, line: null };
}
export function initBoard(v, starter = 0) {
  const s = base(v, starter);
  if (v === 'ttt') s.cells = Array(9).fill(null);
  if (v === 'c4') s.cells = Array(C4W * C4H).fill(null), s.last = null;
  if (v === 'rps') { s.picks = [null, null]; s.history = []; s.target = 3; }
  if (v === 'hang') { s.phase = 'word'; s.setter = starter; s.guessed = []; s.wrong = 0; s.mask = ''; s.len = 0; }
  return s;
}
const fresh = s => { const n = initBoard(s.v, 1 - s.starter); n.scores = s.scores.slice(); n.round = s.round + 1; n.seq = s.seq; if (s.v === 'rps') n.history = []; return n; };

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
  if (b.action === 'next') { if (!s.over && !(s.v === 'rps' && s.done)) return E('La manche n\'est pas finie.'); const n = fresh(s); n.seq++; return { state: n, secret: null }; }

  if (s.v === 'ttt' || s.v === 'c4') {
    if (s.over) return E('La manche est finie : lancez la suivante.');
    if (s.turn !== p) return E('Ce n\'est pas ton tour.');
    let i;
    if (s.v === 'ttt') { i = Number(b.cell); if (!Number.isInteger(i) || i < 0 || i > 8 || s.cells[i] != null) return E('Case invalide.'); }
    else {
      const c = Number(b.col); if (!Number.isInteger(c) || c < 0 || c >= C4W) return E('Colonne invalide.');
      i = -1; for (let r = C4H - 1; r >= 0; r--) if (s.cells[r * C4W + c] == null) { i = r * C4W + c; break; }
      if (i < 0) return E('Cette colonne est pleine.');
      s.last = i;
    }
    s.cells[i] = p;
    const line = s.v === 'ttt' ? (LINES3.find(l => l.every(k => s.cells[k] === p)) || null) : c4win(s.cells, i);
    if (line) { s.over = true; s.winner = p; s.line = line; s.scores[p]++; }
    else if (s.cells.every(x => x != null)) { s.over = true; s.winner = 'draw'; }
    else s.turn = 1 - p;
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
      if (tally[0] >= s.target || tally[1] >= s.target) { s.done = true; s.winner = tally[0] >= s.target ? 0 : 1; s.over = true; }
    }
    s.seq++;
    return { state: s };
  }

  if (s.v === 'hang') {
    const guesser = 1 - s.setter;
    if (b.action === 'word') {
      if (p !== s.setter) return E('C\'est l\'autre joueur qui choisit le mot.');
      if (s.phase !== 'word') return E('Le mot est déjà choisi.');
      const w = String(b.word || '').trim().replace(/\s+/g, ' ');
      const letters = normWord(w).replace(/[^A-Z]/g, '');
      if (letters.length < 3 || w.length > 24 || !/^[\p{L} '-]+$/u.test(w)) return E('Choisis un mot de 3 à 24 lettres (lettres, espaces, tirets).');
      s.phase = 'guess'; s.len = w.length; s.mask = maskOf(w, []); s.seq++;
      return { state: s, secret: w };
    }
    if (s.phase !== 'guess') return E(s.phase === 'word' ? 'Attends que le mot soit choisi.' : 'La manche est finie.');
    if (p !== guesser) return E('C\'est l\'autre joueur qui devine.');
    const word = secret || '', target = normWord(word);
    if (b.guess) {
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
    if (s.over) { s.phase = 'over'; s.scores[s.winner]++; }
    s.seq++;
    return { state: s };
  }
  return E('Jeu inconnu.');
}

/* ce qu'un joueur a le droit de voir */
export function publicBoard(st, p, secret, isAdmin) {
  if (!st) return null;
  const s = { ...st };
  if (s.v === 'rps' && !isAdmin) s.picks = s.picks.map((x, k) => (k === p ? x : x ? 'hidden' : null));
  if (s.v === 'hang') s.word = (isAdmin || p === s.setter || s.phase === 'over') ? secret || null : null;
  return s;
}
