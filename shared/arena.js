/* Nous Deux Arena : moteur des jeux à N joueurs (Morpion Arena, Domino Arena).
   Fonctions pures : l'état est rangé dans games.state (jsonb). Le serveur est la seule source de vérité :
   il distribue, valide chaque coup, calcule les scores et la victoire. Le client ne reçoit que sa propre vue
   (les dominos des adversaires ne quittent jamais le serveur).

   Morpion Arena — règles
   • Plateau N×N (3 à 12 ; tailles proposées : 3, 4, 5, 6, 7, 8, 10). Victoire : aligner K symboles
     (horizontal, vertical ou diagonal), K entre 3 et min(N, 6).
   • 2 à 6 joueurs, symboles X O △ □ ★ ◆. Ordre des tours : ordre des sièges ; le premier joueur change à chaque manche.
   • Équipes (4 ou 6 joueurs) : sièges alternés A B A B… Une ligne de K cases occupées par des membres d'une même équipe
     fait gagner l'équipe (les symboles de coéquipiers se complètent).
   • Égalité : plateau plein sans alignement.
   • Chrono (facultatif : 15, 30 ou 60 s) : à expiration le tour passe et compte un retard ; 3 retards = joueur éliminé.
     Abandon = élimination. S'il ne reste qu'un joueur (ou une équipe), il gagne la manche.
   • Match : premier à gagner M manches (1, 2 ou 3).

   Domino Arena — règles (jeu Double-Six, 28 pièces)
   • 2, 3 ou 4 joueurs, 7 pièces chacun ; 4 joueurs en équipes : sièges 0+2 contre 1+3.
   • Première manche : le joueur qui a le plus gros double l'ouvre avec ce double (à défaut, la plus grosse pièce).
     Manches suivantes : le gagnant de la manche précédente ouvre avec la pièce de son choix.
   • On pose une pièce dont un côté correspond à une extrémité ouverte de la chaîne (ligne simple, sans « spinner »).
   • Block : un joueur qui ne peut pas jouer passe. Draw : il pioche jusqu'à pouvoir jouer ; s'il n'y a plus de pioche, il passe.
     (À 4 joueurs toutes les pièces sont distribuées : Draw se joue comme Block.)
   • All Fives : après chaque pose, si la somme des extrémités ouvertes (un double en bout compte pour ses deux moitiés)
     est un multiple de 5, le joueur (ou son équipe) marque cette somme.
   • Fin de manche : « Domino » quand un joueur pose sa dernière pièce : il marque la somme des points restant chez les
     adversaires (en All Fives, arrondie au multiple de 5 le plus proche). Partie bloquée (tout le monde passe) : le plus
     petit total en main gagne (en équipes, total de l'équipe) et marque la différence avec les autres mains ; égalité :
     manche nulle, personne ne marque.
   • Partie : premier joueur (ou équipe) à atteindre le score cible (50 à 500 ; 100 par défaut, 150 en All Fives).
   • Chrono (facultatif) : à expiration, le serveur joue le premier coup légal (ou pioche/passe) pour le joueur absent. */

import { MORE } from './arena-more.js';
const BOT_MS = { domino: 1400, tttx: 700, othello: 1000, dames: 1100, memory: 900 };
export const ARENA_MODES = ['tttx', 'domino', ...Object.keys(MORE)];
export const TTT_SIZES = [3, 4, 5, 6, 7, 8, 10];
export const SYMBOLS = ['X', 'O', '△', '□', '★', '◆'];
export const DOMINO_VARIANTS = { block: 'Block (classique)', draw: 'Draw (avec pioche)', fives: 'All Fives (multiples de 5)' };
export const TIMERS = [0, 15, 30, 60];
const clamp = (v, a, b, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
export const isBot = id => typeof id === 'string' && id.startsWith('bot:');
const BOT_NAMES = ['Robo Ti Jan', 'Robo Manmie', 'Robo Bòs', 'Robo Zanmi', 'Robo Pitit'];

/* ---------------- configuration (validée côté serveur) ---------------- */
export function arenaConfig(mode, raw = {}, allowed = {}) {
  const bots = clamp(raw.bots, 0, 5, 0);
  if (mode === 'tttx') {
    const sizes = (allowed.sizes || TTT_SIZES).filter(n => n >= 3 && n <= 12);
    let size = clamp(raw.size, 3, 12, 3); if (!sizes.includes(size)) size = sizes.includes(3) ? 3 : sizes[0];
    const players = clamp(raw.players, 2, 6, 2);
    const teams = !!raw.teams && (players === 4 || players === 6);
    const maxK = Math.min(size, 6), defK = size <= 3 ? 3 : size <= 4 ? 3 : size <= 6 ? 4 : 5;
    const k = clamp(raw.k, 3, maxK, Math.min(defK, maxK));
    if (size * size < players * 2) return { error: 'Plateau trop petit pour autant de joueurs.' };
    return { mode, size, k, players, teams, timer: TIMERS.includes(Number(raw.timer)) ? Number(raw.timer) : 0, target: clamp(raw.target, 1, 3, 1), bots: Math.min(bots, players - 1) };
  }
  if (mode === 'domino') {
    const players = clamp(raw.players, 2, 4, 2);
    const variant = DOMINO_VARIANTS[raw.variant] ? raw.variant : 'block';
    const teams = !!raw.teams && players === 4;
    return { mode, variant, players, teams, timer: TIMERS.includes(Number(raw.timer)) ? Number(raw.timer) : 0, target: clamp(raw.target, 50, 500, variant === 'fives' ? 150 : 100), bots: Math.min(bots, players - 1) };
  }
  if (MORE[mode]) return MORE[mode].config(raw, bots);
  return { error: 'Jeu inconnu.' };
}
export const describeConfig = c => (MORE[c.mode] ? MORE[c.mode].describe(c) : c.mode === 'tttx'
  ? `${c.size}×${c.size} · aligner ${c.k} · ${c.players} joueurs${c.teams ? ' en 2 équipes' : ''}${c.timer ? ` · ${c.timer} s par coup` : ''}${c.target > 1 ? ` · ${c.target} manches gagnantes` : ''}`
  : `${DOMINO_VARIANTS[c.variant]} · ${c.players} joueurs${c.teams ? ' en équipes' : ''} · ${c.target} points${c.timer ? ` · ${c.timer} s par coup` : ''}`);

const teamOf = (st, seat) => (st.config.teams ? seat % 2 : seat);
const sideCount = st => (st.config.teams ? 2 : st.seats.length);

/* ---------------- création de l'état (au départ de la partie) ---------------- */
export function arenaInit(config, humans, now, rand = Math.random) {
  const seats = [...humans];
  for (let i = 0; seats.length < config.players && i < 5; i++) seats.push('bot:' + (i + 1));
  const names = {}; seats.forEach((id, i) => { if (isBot(id)) names[id] = BOT_NAMES[i % BOT_NAMES.length]; });
  const st = { engine: 'arena', game: config.mode, config, seats, names, seq: 0, round: 0, scores: seats.map(() => 0), teamScores: config.teams ? [0, 0] : null, strikes: seats.map(() => 0), out: [], quit: [], history: [], log: [], reactions: {}, over: false, winner: null };
  if (MORE[config.mode]) { const E = MORE[config.mode]; return E.round(E.init ? E.init(st, rand) : st, now, rand); }
  return config.mode === 'tttx' ? tttRound(st, now, rand) : domRound(st, now, rand, true);
}

/* ======================= Morpion Arena ======================= */
function tttRound(st, now) {
  const n = st.config.size;
  return { ...st, round: st.round + 1, phase: 'play', cells: Array(n * n).fill(null), moves: [], line: null, roundWinner: null, out: [...(st.quit || [])], strikes: st.seats.map(() => 0), turn: (() => { const q = st.quit || []; for (let d = 0; d < st.seats.length; d++) { const t = (st.round + d) % st.seats.length; if (!q.includes(t)) return t; } return 0; })(), turnAt: now };
}
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
export function tttLine(cells, n, k, i, same) {
  const x0 = i % n, y0 = Math.floor(i / n);
  for (const [dx, dy] of DIRS) {
    const line = [i];
    for (const s of [1, -1]) for (let t = 1; t < k; t++) {
      const x = x0 + dx * t * s, y = y0 + dy * t * s;
      if (x < 0 || y < 0 || x >= n || y >= n) break;
      const j = y * n + x;
      if (cells[j] == null || !same(cells[j])) break;
      line.push(j);
    }
    if (line.length >= k) return line.sort((a, b) => a - b);
  }
  return null;
}
const nextSeat = (st, from) => { for (let d = 1; d <= st.seats.length; d++) { const s = (from + d) % st.seats.length; if (!st.out.includes(s)) return s; } return from; };
const alive = st => st.seats.map((_, i) => i).filter(i => !st.out.includes(i));

function tttEndRound(st, winnerSeat, now, line) {
  const s = { ...st, phase: 'roundover', line: line || null, nextAt: now + 4500 };
  if (winnerSeat == null) { s.roundWinner = 'draw'; s.history = [...st.history, { round: st.round, winner: 'draw', at: now }].slice(-60); return s; }
  const side = teamOf(s, winnerSeat);
  s.roundWinner = s.config.teams ? { team: side } : { seat: winnerSeat };
  if (s.config.teams) { s.teamScores = s.teamScores.map((v, t) => (t === side ? v + 1 : v)); s.seats.forEach((_, i) => { if (teamOf(s, i) === side) s.scores = s.scores.map((v, j) => (j === i ? v + 1 : v)); }); }
  else s.scores = s.scores.map((v, i) => (i === winnerSeat ? v + 1 : v));
  s.history = [...st.history, { round: st.round, winner: s.config.teams ? { team: side } : { seat: winnerSeat }, at: now }].slice(-60);
  const best = s.config.teams ? s.teamScores[side] : s.scores[winnerSeat];
  if (best >= s.config.target) { s.over = true; s.phase = 'over'; s.winner = s.config.teams ? { team: side } : { seat: winnerSeat }; }
  return s;
}
function tttMove(st, seat, m, now) {
  if (m.type === 'resign') return eliminate(st, seat, now, 'abandon');
  if (m.type !== 'place') return { error: 'Coup inconnu.' };
  if (st.turn !== seat) return { error: 'Ce n\'est pas ton tour.' };
  const i = Number(m.cell), n = st.config.size;
  if (!Number.isInteger(i) || i < 0 || i >= n * n) return { error: 'Case invalide.' };
  if (st.cells[i] != null) return { error: 'Cette case est déjà prise.' };
  const cells = st.cells.slice(); cells[i] = seat;
  const s = { ...st, cells, moves: [...st.moves, { seat, cell: i, at: now }], strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
  const mySide = teamOf(s, seat);
  const line = tttLine(cells, n, s.config.k, i, c => teamOf(s, c) === mySide);
  if (line) return { state: tttEndRound(s, seat, now, line) };
  if (cells.every(c => c != null)) return { state: tttEndRound(s, null, now) };
  return { state: { ...s, turn: nextSeat(s, seat), turnAt: now } };
}
function eliminate(st, seat, now, why) {
  if (st.out.includes(seat) || st.phase !== 'play') return { error: 'Impossible maintenant.' };
  let s = { ...st, out: [...st.out, seat], quit: why === 'abandon' ? [...(st.quit || []), seat] : (st.quit || []), log: [...st.log, { seat, why, at: now }].slice(-40) };
  const left = alive(s), sides = new Set(left.map(i => teamOf(s, i)));
  // abandon : s'il ne reste qu'un camp dans la partie, elle est gagnée par ce camp
  const stay = s.seats.map((_, i) => i).filter(i => !s.quit.includes(i)), staySides = new Set(stay.map(i => teamOf(s, i)));
  if (why === 'abandon' && staySides.size <= 1) {
    const side = teamOf(s, stay[0]);
    return { state: { ...s, phase: 'over', over: true, winner: s.config.teams ? { team: side } : { seat: stay[0] }, roundWinner: s.config.teams ? { team: side, how: 'forfait' } : { seat: stay[0], how: 'forfait' }, history: [...s.history, { round: s.round, winner: s.config.teams ? { team: side } : { seat: stay[0] }, how: 'forfait', at: now }].slice(-60) } };
  }
  if (sides.size <= 1) {
    const w = left[0];
    if (MORE[s.game]) return { state: MORE[s.game].endRound(s, w ?? null, now, 'forfait') };
    if (s.game === 'tttx') return { state: tttEndRound(s, w ?? null, now) };
    return { state: domEnd(s, w ?? null, now, 'forfait') };
  }
  if (s.turn === seat) s = { ...s, turn: nextSeat(s, seat), turnAt: now };
  return { state: s };
}

// IA du Morpion : gagner si possible, sinon bloquer un adversaire, sinon la case la plus utile (proche de ses pions et du centre)
export function tttBot(st, seat) {
  const n = st.config.size, k = st.config.k, me = teamOf(st, seat), free = st.cells.map((c, i) => (c == null ? i : -1)).filter(i => i >= 0);
  const wins = side => free.find(i => { const c = st.cells.slice(); c[i] = side === me ? seat : st.seats.findIndex((_, j) => teamOf(st, j) === side); return tttLine(c, n, k, i, x => teamOf(st, x) === side); });
  const w = wins(me); if (w !== undefined) return { type: 'place', cell: w };
  for (const side of new Set(st.seats.map((_, j) => teamOf(st, j)).filter(t => t !== me))) { const b = wins(side); if (b !== undefined) return { type: 'place', cell: b }; }
  let best = free[0], bv = -1;
  for (const i of free) {
    const x = i % n, y = Math.floor(i / n); let v = n - (Math.abs(x - (n - 1) / 2) + Math.abs(y - (n - 1) / 2)) / 2;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if ((dx || dy) && xx >= 0 && yy >= 0 && xx < n && yy < n) { const c = st.cells[yy * n + xx]; if (c != null) v += teamOf(st, c) === me ? 3 : 1.5; } }
    v += ((i * 7919) % 13) / 100; // départage stable
    if (v > bv) { bv = v; best = i; }
  }
  return { type: 'place', cell: best };
}

/* ======================= Domino Arena ======================= */
export const TILES = (() => { const t = []; for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) t.push([a, b]); return t; })();
const pips = t => t[0] + t[1];
const handPips = h => h.reduce((s, t) => s + pips(t), 0);
const sameTile = (x, y) => (x[0] === y[0] && x[1] === y[1]) || (x[0] === y[1] && x[1] === y[0]);
function shuffle(a, rand) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

function domRound(st, now, rand, first) {
  const deck = shuffle(TILES.map(t => t.slice()), rand), n = st.seats.length;
  const hands = st.seats.map((_, i) => deck.slice(i * 7, i * 7 + 7));
  const boneyard = deck.slice(n * 7);
  let turn, lead = null;
  if (first || st.lastRoundWinner == null) {
    // le plus gros double ouvre ; à défaut la plus grosse pièce
    let best = -1;
    hands.forEach((h, i) => h.forEach(t => { const v = (t[0] === t[1] ? 100 : 0) + pips(t) * 2 + Math.max(...t) / 10; if (v > best) { best = v; turn = i; lead = t; } }));
  } else turn = st.lastRoundWinner;
  return { ...st, round: st.round + 1, phase: 'play', hands, boneyard, chain: [], ends: null, lead, turn, turnAt: now, passes: 0, out: [...(st.quit || [])], strikes: st.seats.map(() => 0), roundWinner: null, roundPoints: 0, lastMove: null, reveal: null };
}
export const canPlay = (st, t) => !st.ends || t[0] === st.ends[0] || t[1] === st.ends[0] || t[0] === st.ends[1] || t[1] === st.ends[1];
export const sidesFor = (st, t) => { if (!st.ends) return ['right']; const s = []; if (t[0] === st.ends[0] || t[1] === st.ends[0]) s.push('left'); if (t[0] === st.ends[1] || t[1] === st.ends[1]) s.push('right'); return s; };
const fivesCount = (chain, ends) => {
  if (!chain.length) return 0;
  if (chain.length === 1) return pips(chain[0].t);
  const l = chain[0], r = chain[chain.length - 1];
  return (l.t[0] === l.t[1] ? l.t[0] * 2 : ends[0]) + (r.t[0] === r.t[1] ? r.t[0] * 2 : ends[1]);
};
function award(st, seat, pts) {
  if (!pts) return st;
  const side = teamOf(st, seat);
  const s = { ...st, scores: st.scores.map((v, i) => (teamOf(st, i) === side && (st.config.teams || i === seat) ? v + pts : v)) };
  if (st.config.teams) s.teamScores = st.teamScores.map((v, t) => (t === side ? v + pts : v));
  return s;
}
const sideTotal = (st, side) => (st.config.teams ? st.teamScores[side] : st.scores[side]);
function domEnd(st, winSeat, now, how) {
  let s = { ...st, phase: 'roundover', nextAt: now + 6000, reveal: st.hands.map(h => h.map(t => t.slice())) };
  let pts = 0;
  if (winSeat != null) {
    const side = teamOf(s, winSeat);
    pts = s.hands.reduce((sum, h, i) => sum + (teamOf(s, i) !== side ? handPips(h) : 0), 0);
    if (how === 'bloquée') pts = Math.max(0, pts - (s.config.teams ? s.hands.reduce((sum, h, i) => sum + (teamOf(s, i) === side ? handPips(h) : 0), 0) : handPips(s.hands[winSeat])));
    if (s.config.variant === 'fives') pts = Math.round(pts / 5) * 5;
    s = award(s, winSeat, pts);
    s.roundWinner = s.config.teams ? { team: side, how } : { seat: winSeat, how };
    s.lastRoundWinner = winSeat;
  } else s.roundWinner = { draw: true, how };
  s.roundPoints = pts;
  s.history = [...st.history, { round: st.round, winner: s.roundWinner, points: pts, at: now }].slice(-60);
  for (let side = 0; side < sideCount(s); side++) if (sideTotal(s, side) >= s.config.target) {
    const lead = [...Array(sideCount(s)).keys()].sort((a, b) => sideTotal(s, b) - sideTotal(s, a))[0];
    s.over = true; s.phase = 'over'; s.winner = s.config.teams ? { team: lead } : { seat: lead };
    break;
  }
  return s;
}
function blockedWinner(st) {
  if (st.config.teams) { const t = [0, 1].map(side => st.hands.reduce((s, h, i) => s + (teamOf(st, i) === side ? handPips(h) : 0), 0)); return t[0] === t[1] ? null : (t[0] < t[1] ? 0 : 1); }
  const p = st.hands.map(handPips), min = Math.min(...p);
  return p.filter(x => x === min).length > 1 ? null : p.indexOf(min);
}
function domMove(st, seat, m, now) {
  if (m.type === 'resign') return eliminate(st, seat, now, 'abandon');
  if (st.turn !== seat) return { error: 'Ce n\'est pas ton tour.' };
  const hand = st.hands[seat];
  if (m.type === 'draw') {
    if (st.config.variant !== 'draw') return { error: 'On ne pioche pas dans cette variante.' };
    if (hand.some(t => canPlay(st, t))) return { error: 'Tu peux jouer : pas besoin de piocher.' };
    if (!st.boneyard.length) return { error: 'La pioche est vide : passe ton tour.' };
    const hands = st.hands.map((h, i) => (i === seat ? [...h, st.boneyard[0]] : h));
    return { state: { ...st, hands, boneyard: st.boneyard.slice(1), turnAt: now, lastMove: { seat, type: 'draw', at: now } } };
  }
  if (m.type === 'pass') {
    if (hand.some(t => canPlay(st, t))) return { error: 'Tu as une pièce jouable : tu ne peux pas passer.' };
    if (st.config.variant === 'draw' && st.boneyard.length) return { error: 'Pioche d\'abord.' };
    const passes = st.passes + 1;
    const s = { ...st, passes, lastMove: { seat, type: 'pass', at: now }, log: [...st.log, { seat, why: 'passe', at: now }].slice(-40) };
    if (passes >= alive(s).length) return { state: domEnd(s, (() => { const w = blockedWinner(s); return w == null ? null : s.config.teams ? s.seats.findIndex((_, i) => teamOf(s, i) === w) : w; })(), now, 'bloquée') };
    return { state: { ...s, turn: nextSeat(s, seat), turnAt: now } };
  }
  if (m.type !== 'play') return { error: 'Coup inconnu.' };
  const t = Array.isArray(m.tile) ? m.tile.map(Number) : null;
  const idx = t ? hand.findIndex(h => sameTile(h, t)) : -1;
  if (idx < 0) return { error: 'Tu n\'as pas cette pièce.' };
  const tile = hand[idx];
  if (!st.chain.length && st.lead && !sameTile(tile, st.lead)) return { error: `La manche s'ouvre avec ${st.lead[0]}-${st.lead[1]}.` };
  const sides = sidesFor(st, tile);
  if (!sides.length) return { error: 'Cette pièce ne correspond à aucune extrémité.' };
  const side = sides.includes(m.side) ? m.side : sides[0];
  let chain, ends;
  if (!st.chain.length) { chain = [{ t: tile.slice(), by: seat }]; ends = [tile[0], tile[1]]; }
  else if (side === 'left') { const v = st.ends[0]; const o = tile[1] === v ? [tile[0], tile[1]] : [tile[1], tile[0]]; chain = [{ t: o, by: seat }, ...st.chain]; ends = [o[0], st.ends[1]]; }
  else { const v = st.ends[1]; const o = tile[0] === v ? [tile[0], tile[1]] : [tile[1], tile[0]]; chain = [...st.chain, { t: o, by: seat }]; ends = [st.ends[0], o[1]]; }
  const hands = st.hands.map((h, i) => (i === seat ? h.filter((_, j) => j !== idx) : h));
  let s = { ...st, chain, ends, hands, passes: 0, lead: null, lastMove: { seat, type: 'play', tile: tile.slice(), side, at: now }, strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
  if (s.config.variant === 'fives') { const f = fivesCount(chain, ends); if (f && f % 5 === 0) { s = award(s, seat, f); s.lastMove = { ...s.lastMove, scored: f }; } }
  if (!hands[seat].length) return { state: domEnd(s, seat, now, 'domino') };
  // All Fives : le score cible est atteint en cours de manche → la partie s'arrête là
  for (let side2 = 0; side2 < sideCount(s); side2++) if (sideTotal(s, side2) >= s.config.target) {
    return { state: { ...s, phase: 'over', over: true, reveal: hands.map(h => h.map(t => t.slice())), winner: s.config.teams ? { team: side2 } : { seat: side2 }, roundWinner: s.config.teams ? { team: side2, how: 'score' } : { seat: side2, how: 'score' }, history: [...s.history, { round: s.round, winner: s.config.teams ? { team: side2 } : { seat: side2 }, how: 'score', points: s.lastMove.scored || 0, at: now }].slice(-60) } };
  }
  return { state: { ...s, turn: nextSeat(s, seat), turnAt: now } };
}
// IA du domino : pièce jouable la plus lourde (en All Fives, celle qui marque le plus) ; sinon pioche ou passe
export function domBot(st, seat) {
  const hand = st.hands[seat];
  const playable = hand.filter(t => canPlay(st, t) && (!st.lead || st.chain.length || sameTile(t, st.lead)));
  if (!playable.length) return st.config.variant === 'draw' && st.boneyard.length ? { type: 'draw' } : { type: 'pass' };
  let best = null, bv = -1;
  for (const t of playable) for (const side of sidesFor(st, t)) {
    const r = domMove({ ...st, config: { ...st.config, target: 1e9 } }, seat, { type: 'play', tile: t, side }, 0);
    let v = pips(t) + (t[0] === t[1] ? 3 : 0);
    if (st.config.variant === 'fives' && r.state?.lastMove?.scored) v += r.state.lastMove.scored * 2;
    if (v > bv) { bv = v; best = { type: 'play', tile: t, side }; }
  }
  return best;
}

/* ======================= commun ======================= */
export function arenaMove(st, uid, m, now) {
  if (!st || st.engine !== 'arena') return { error: 'Partie introuvable.' };
  if (m && m.type === 'react') { const seat = st.seats.indexOf(uid); if (seat < 0) return { error: 'Tu ne joues pas.' }; const e = String(m.emoji || '').slice(0, 8); if (!['👏', '😂', '🔥', '😮', '😤', '❤️', '🤝', '👀'].includes(e)) return { error: 'Réaction inconnue.' }; return { state: { ...st, seq: st.seq + 1, reactions: { ...st.reactions, [seat]: { e, at: now } } } }; }
  if (st.over) return { error: 'La partie est terminée.' };
  if (st.phase !== 'play') return { error: 'La manche est terminée : la suivante arrive.' };
  const seat = st.seats.indexOf(uid);
  if (seat < 0) return { error: 'Tu ne joues pas dans cette partie.' };
  if (st.out.includes(seat)) return { error: 'Tu as été éliminé de cette manche.' };
  const r = m?.type === 'resign' && MORE[st.game] ? eliminate(st, seat, now, 'abandon') : MORE[st.game] ? MORE[st.game].move(st, seat, m || {}, now) : st.game === 'tttx' ? tttMove(st, seat, m || {}, now) : domMove(st, seat, m || {}, now);
  return r.error ? r : { state: { ...r.state, seq: st.seq + 1 } };
}
// le temps passe (constaté à chaque lecture) : manche suivante, coups des robots, chrono dépassé
export function arenaTick(st, now, rand = Math.random) {
  if (!st || st.engine !== 'arena' || st.over) return st;
  const E = MORE[st.game];
  if (E?.tick) return E.tick(st, now, rand);                 // jeux à choix simultanés (Wòch Papye Sizo, Quiz)
  const bot = (s, seat) => (E ? E.bot(s, seat, rand) : s.game === 'tttx' ? tttBot(s, seat) : domBot(s, seat));
  let s = st, guard = 0;
  while (guard++ < 400) {
    if (s.over) break;
    if (s.phase === 'roundover') { if (now < s.nextAt) break; s = { ...(E ? E.round(s, now, rand) : s.game === 'tttx' ? tttRound(s, now) : domRound(s, now, rand, false)), seq: s.seq + 1 }; continue; }
    if (E?.pre) { const p = E.pre(s, now); s = p.state; if (p.wait) break; if (s.over || s.phase !== 'play') continue; }
    const id = s.seats[s.turn];
    // le robot joue après un court délai, pour que les joueurs voient chaque coup arriver
    if (isBot(id)) { const due = s.turnAt + (BOT_MS[s.game] || 800); if (now < due) break; const r = arenaMove(s, id, bot(s, s.turn), due); if (r.error) break; s = r.state; continue; }
    if (s.config.timer && now - s.turnAt > s.config.timer * 1000 + 1500) {
      const seat = s.turn, at = s.turnAt + s.config.timer * 1000;
      if (s.game === 'domino' || E) {
        // temps écoulé : le serveur joue un coup légal à la place de l'absent et compte un retard ; 3 retards = éliminé
        const strikes = (s.strikes[seat] || 0) + 1;
        if (E && strikes >= 3) { const r = eliminate({ ...s, strikes: s.strikes.map((v, j) => (j === seat ? strikes : v)) }, seat, at, 'temps écoulé 3 fois'); if (r.error) break; s = { ...r.state, seq: s.seq + 1 }; continue; }
        const r = arenaMove(s, id, bot(s, seat), at); if (r.error) break; s = { ...r.state, strikes: r.state.strikes.map((v, j) => (j === seat ? strikes : v)) };
      }
      else {
        const strikes = s.strikes.map((v, j) => (j === seat ? v + 1 : v));
        if (strikes[seat] >= 3) { const r = eliminate({ ...s, strikes }, seat, at, 'temps écoulé 3 fois'); s = { ...r.state, seq: s.seq + 1 }; }
        else s = { ...s, strikes, turn: nextSeat(s, seat), turnAt: at, seq: s.seq + 1, log: [...s.log, { seat, why: 'temps écoulé', at }].slice(-40) };
      }
      continue;
    }
    break;
  }
  return s;
}
// ce que voit un joueur : jamais les pièces des autres (sauf en fin de manche, quand on les révèle)
export function arenaView(st, uid, isAdmin = false) {
  if (!st || st.engine !== 'arena') return null;
  const me = st.seats.indexOf(uid);
  if (MORE[st.game]) { const base = MORE[st.game].view ? MORE[st.game].view(st, me, isAdmin) : st; return { ...base, me, names: st.names, symbols: SYMBOLS.slice(0, st.seats.length) }; }
  const { hands, boneyard, ...pub } = st;
  const v = { ...pub, me, names: st.names, symbols: SYMBOLS.slice(0, st.seats.length) };
  if (st.game === 'domino') {
    // la pièce d'ouverture est dans la main de celui qui ouvre : seul lui (et l'admin) la voit avant qu'elle soit posée
    if (st.lead && me !== st.turn && !isAdmin) v.lead = null;
    v.hand = me >= 0 ? hands[me] : null;
    v.counts = hands.map(h => h.length);
    v.boneyard = boneyard.length;
    v.playable = me >= 0 && st.turn === me && st.phase === 'play' ? hands[me].map(t => (st.lead && !st.chain.length ? (sameTile(t, st.lead) ? ['right'] : []) : sidesFor(st, t))) : null;
    if (isAdmin) v.allHands = hands;
  }
  return v;
}
// classement final (pour les résultats et les tournois)
export function arenaRanking(st) {
  const sides = [...Array(sideCount(st)).keys()].map(side => ({ side, score: sideTotal(st, side), seats: st.seats.map((_, i) => i).filter(i => teamOf(st, i) === side) }));
  return sides.sort((a, b) => b.score - a.score);
}
