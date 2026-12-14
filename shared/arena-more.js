/* Nous Deux Arena — jeux supplémentaires branchés sur le même moteur (serveur autoritaire, robots, chrono, mises).
   Fonctions pures, état JSON. Le serveur décide de tout ; la vue d'un joueur ne contient jamais ce qu'il ne doit pas voir
   (choix secrets des autres, cartes retournées face cachée, bonnes réponses avant la révélation).

   Wòch Papye Sizo (rpsx) — 2 à 8 joueurs
   • À chaque lancer, tous les joueurs encore en jeu choisissent en secret Pierre, Feuille ou Ciseaux avant la fin du chrono.
   • Révélation simultanée. Si exactement deux signes différents sont joués, ceux qui ont le signe gagnant marquent 1 point
     (Pierre bat Ciseaux, Ciseaux bat Feuille, Feuille bat Pierre). Un seul signe, ou les trois : lancer nul, personne ne marque.
   • Pas de choix avant la fin du chrono : le serveur choisit au hasard et compte un retard ; 3 retards = éliminé.
   • Le premier à atteindre le score cible, seul en tête, est champion. À égalité en tête, on continue (mort subite).

   Quiz Ayiti (quiz) — 2 à 8 joueurs
   • Les mêmes questions pour tous, une à la fois, 4 réponses, chrono. Bonne réponse : 100 points + bonus de rapidité (jusqu'à 50).
   • Après la dernière question, le meilleur total gagne ; à égalité, le plus rapide (temps cumulé des bonnes réponses).

   Othello (othello) — 2 joueurs, 8×8
   • On pose un pion qui encadre au moins une ligne de pions adverses (horizontale, verticale ou diagonale) : ils sont retournés.
   • Sans coup possible on passe ; quand personne ne peut jouer, le plus de pions gagne la manche (égalité possible).

   Dames (dames) — 2 joueurs, 10×10 (règles internationales) ou 8×8 (mêmes règles)
   • Les pions avancent d'une case en diagonale ; la prise est obligatoire, en avant comme en arrière, et il faut prendre le
     plus grand nombre de pièces possible. Les pièces prises sont retirées à la fin de la rafle et ne se sautent qu'une fois.
   • Un pion qui termine son coup sur la dernière rangée devient dame ; la dame se déplace et prend à longue distance.
   • Perd la manche celui qui n'a plus de pièce ou plus de coup. 50 coups de suite sans prise ni mouvement de pion : nulle.

   Défi Mémoire (memory) — 2 à 6 joueurs
   • Des paires de cartes face cachée. À ton tour, retourne deux cartes : une paire est gagnée et tu rejoues ; sinon les cartes
     se referment et c'est au suivant. Quand toutes les paires sont trouvées, le plus de paires gagne la manche. */

import { QUIZ_BANK } from './quiz-ht.js';

const clamp = (v, a, b, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const pick = (opts, v, d) => (opts.includes(Number(v)) ? Number(v) : d);
const TURN_TIMERS = [0, 15, 30, 60];
const alive = st => st.seats.map((_, i) => i).filter(i => !st.out.includes(i));
const nextSeat = (st, from) => { for (let d = 1; d <= st.seats.length; d++) { const s = (from + d) % st.seats.length; if (!st.out.includes(s)) return s; } return from; };
function shuffle(a, rand) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// fin de manche « au nombre de manches gagnées » (Othello, Dames, Mémoire)
function endRound(st, winnerSeat, now, how) {
  const s = { ...st, phase: 'roundover', nextAt: now + 4500 };
  if (winnerSeat == null) { s.roundWinner = { draw: true, how: how || null }; s.history = [...st.history, { round: st.round, winner: 'draw', how: how || null, at: now }].slice(-60); return s; }
  s.roundWinner = { seat: winnerSeat, how: how || null };
  s.scores = s.scores.map((v, i) => (i === winnerSeat ? v + 1 : v));
  s.history = [...st.history, { round: st.round, winner: { seat: winnerSeat }, how: how || null, at: now }].slice(-60);
  if (s.scores[winnerSeat] >= s.config.target || how === 'forfait') { s.over = true; s.phase = 'over'; s.winner = { seat: winnerSeat }; }
  return s;
}
const firstSeat = st => { const q = st.quit || []; for (let d = 0; d < st.seats.length; d++) { const t = (st.round + d) % st.seats.length; if (!q.includes(t)) return t; } return 0; };

/* =============================== Wòch Papye Sizo =============================== */
export const RPS = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const RPS_TIMERS = [10, 15, 20];
function rpsResolve(st, now) {
  const picks = st.picks, used = [...new Set(Object.values(picks))];
  let winners = [], sign = null;
  if (used.length === 2) { sign = BEATS[used[0]] === used[1] ? used[0] : used[1]; winners = Object.keys(picks).filter(k => picks[k] === sign).map(Number); }
  const scores = st.scores.map((v, i) => (winners.includes(i) ? v + 1 : v));
  const s = { ...st, scores, phase: 'roundover', nextAt: now + 2200, reveal: { ...picks }, roundWinner: winners.length ? { seats: winners, sign } : { draw: true } };
  // un lancer nul n'est pas un résultat : seuls les lancers gagnants sont enregistrés
  if (winners.length) s.history = [...st.history, { round: st.round, winner: winners.length === 1 ? { seat: winners[0] } : { seats: winners }, sign, at: now }].slice(-80);
  const inPlay = alive(s), top = Math.max(...inPlay.map(i => scores[i])), leaders = inPlay.filter(i => scores[i] === top);
  if (top >= s.config.target && leaders.length === 1) { s.over = true; s.phase = 'over'; s.winner = { seat: leaders[0] }; }
  return s;
}
const rps = {
  config(raw, bots) {
    const players = clamp(raw.players, 2, 8, 2);
    return { mode: 'rpsx', players, target: clamp(raw.target, 1, 7, 3), timer: pick(RPS_TIMERS, raw.timer, 10), teams: false, bots: Math.min(bots, players - 1) };
  },
  describe: c => `${c.players} joueurs · premier à ${c.target} point${c.target > 1 ? 's' : ''} · ${c.timer} s pour choisir`,
  round: (st, now) => ({ ...st, round: st.round + 1, phase: 'play', picks: {}, reveal: null, roundWinner: null, turn: null, turnAt: now, deadline: now + st.config.timer * 1000 }),
  move(st, seat, m, now) {
    if (m.type !== 'pick') return { error: 'Coup inconnu.' };
    if (!RPS.includes(m.choice)) return { error: 'Choisis Pierre, Feuille ou Ciseaux.' };
    if (st.picks[seat]) return { error: 'Tu as déjà choisi.' };
    const s = { ...st, picks: { ...st.picks, [seat]: m.choice }, strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
    return { state: alive(s).every(i => s.picks[i]) ? rpsResolve(s, now) : s };
  },
  tick(s, now, rand) {
    for (let guard = 0; guard < 40 && !s.over; guard++) {
      if (s.phase === 'roundover') { if (now < s.nextAt) break; s = { ...rps.round(s, s.nextAt), seq: s.seq + 1 }; continue; }
      const bots = alive(s).filter(i => s.seats[i].startsWith('bot:') && !s.picks[i]);
      if (bots.length) { const picks = { ...s.picks }; for (const i of bots) picks[i] = RPS[Math.floor(rand() * 3)]; s = { ...s, picks, seq: s.seq + 1 }; if (alive(s).every(i => s.picks[i])) s = rpsResolve(s, Math.max(now, s.turnAt)); continue; }
      if (now > s.deadline + 1200) {
        // temps écoulé : choix au hasard pour les absents, un retard chacun ; 3 retards = éliminé
        const late = alive(s).filter(i => !s.picks[i]);
        const strikes = s.strikes.map((v, i) => (late.includes(i) ? v + 1 : v));
        const out = [...s.out, ...late.filter(i => strikes[i] >= 3)];
        const picks = { ...s.picks }; for (const i of late) if (!out.includes(i)) picks[i] = RPS[Math.floor(rand() * 3)];
        s = { ...s, strikes, out, picks, seq: s.seq + 1, log: [...s.log, ...late.map(i => ({ seat: i, why: strikes[i] >= 3 ? 'éliminé (3 retards)' : 'temps écoulé', at: s.deadline }))].slice(-40) };
        const left = alive(s);
        if (left.length <= 1) { s = { ...s, phase: 'over', over: true, winner: left.length ? { seat: left[0] } : null, roundWinner: left.length ? { seat: left[0], how: 'forfait' } : { draw: true } }; break; }
        s = rpsResolve(s, s.deadline);
        continue;
      }
      break;
    }
    return s;
  },
  endRound(st, seat, now, how) { return seat == null ? { ...st, phase: 'over', over: true, winner: null } : { ...st, phase: 'over', over: true, winner: { seat }, roundWinner: { seat, how } }; },
  view(st, me) {
    const { picks, ...v } = st;
    return { ...v, picked: Object.keys(picks || {}).map(Number), myPick: me >= 0 ? picks?.[me] || null : null };
  },
};

/* =============================== Quiz Ayiti =============================== */
const QUIZ_TIMERS = [15, 20, 30];
function quizReveal(st, now) {
  const q = st.qs[st.round - 1], total = st.config.timer * 1000;
  const gained = st.seats.map((_, i) => { const a = st.answers[i]; if (!a || a.c !== q.a) return 0; return 100 + Math.round(50 * Math.max(0, total - (a.at - st.turnAt)) / total); });
  const scores = st.scores.map((v, i) => v + gained[i]);
  const speed = st.speed.map((v, i) => (gained[i] ? v + (st.answers[i].at - st.turnAt) : v));
  const s = { ...st, scores, speed, phase: 'roundover', nextAt: now + 3000, reveal: { a: q.a, answers: st.answers, gained } };
  if (st.round >= st.qs.length) {
    const inPlay = alive(s), top = Math.max(...inPlay.map(i => scores[i]));
    let lead = inPlay.filter(i => scores[i] === top);
    if (lead.length > 1) { const best = Math.min(...lead.map(i => speed[i])); lead = lead.filter(i => speed[i] === best); }
    s.over = true; s.phase = 'over';
    s.winner = lead.length === 1 ? { seat: lead[0] } : null;
    s.roundWinner = lead.length === 1 ? { seat: lead[0] } : { draw: true };
    s.history = [...st.history, { round: 1, winner: lead.length === 1 ? { seat: lead[0] } : 'draw', points: top, at: now }];
  }
  return s;
}
const quiz = {
  config(raw, bots) {
    const players = clamp(raw.players, 2, 8, 2);
    return { mode: 'quiz', players, count: pick([5, 10, 15], raw.count, 10), timer: pick(QUIZ_TIMERS, raw.timer, 20), target: 1, teams: false, bots: Math.min(bots, players - 1) };
  },
  describe: c => `${c.players} joueurs · ${c.count} questions · ${c.timer} s par question`,
  init: (st, rand) => ({ ...st, qs: shuffle(QUIZ_BANK, rand).slice(0, st.config.count).map(q => { const order = shuffle([0, 1, 2, 3], rand); return { q: q.q, c: order.map(k => q.c[k]), a: order.indexOf(0), cat: q.cat }; }), speed: st.seats.map(() => 0) }),
  round: (st, now, rand) => ({ ...st, round: st.round + 1, phase: 'play', answers: {}, reveal: null, roundWinner: null, turn: null, turnAt: now, deadline: now + st.config.timer * 1000, botAt: Object.fromEntries(st.seats.map((id, i) => [i, id.startsWith('bot:') ? now + 2500 + Math.floor(rand() * st.config.timer * 600) : null]).filter(x => x[1])) }),
  move(st, seat, m, now) {
    if (m.type !== 'answer') return { error: 'Coup inconnu.' };
    const c = Number(m.choice);
    if (!Number.isInteger(c) || c < 0 || c > 3) return { error: 'Réponse invalide.' };
    if (st.answers[seat]) return { error: 'Tu as déjà répondu.' };
    if (now > st.deadline + 1000) return { error: 'Temps écoulé.' };
    const s = { ...st, answers: { ...st.answers, [seat]: { c, at: Math.min(now, st.deadline) } } };
    return { state: alive(s).every(i => s.answers[i]) ? quizReveal(s, now) : s };
  },
  tick(s, now, rand) {
    for (let guard = 0; guard < 40 && !s.over; guard++) {
      if (s.phase === 'roundover') { if (now < s.nextAt) break; s = { ...quiz.round(s, s.nextAt, rand), seq: s.seq + 1 }; continue; }
      const due = Object.entries(s.botAt || {}).filter(([i, t]) => !s.answers[i] && t <= now && !s.out.includes(Number(i)));
      if (due.length) {
        const q = s.qs[s.round - 1], answers = { ...s.answers };
        for (const [i, t] of due) answers[i] = { c: rand() < 0.62 ? q.a : Math.floor(rand() * 4), at: Math.min(t, s.deadline) };
        s = { ...s, answers, seq: s.seq + 1 };
        if (alive(s).every(i => s.answers[i])) s = quizReveal(s, Math.max(...due.map(d => d[1])));
        continue;
      }
      if (now > s.deadline + 1000) { s = { ...quizReveal(s, s.deadline), seq: s.seq + 1 }; continue; }
      break;
    }
    return s;
  },
  endRound(st, seat, now, how) { return seat == null ? { ...st, phase: 'over', over: true, winner: null } : { ...st, phase: 'over', over: true, winner: { seat }, roundWinner: { seat, how } }; },
  view(st, me) {
    const { qs, answers, botAt, ...v } = st;
    const q = qs?.[st.round - 1];
    return { ...v, total: qs?.length || 0, question: q ? { q: q.q, c: q.c, cat: q.cat } : null, answered: Object.keys(answers || {}).map(Number), myAnswer: me >= 0 ? answers?.[me]?.c ?? null : null };
  },
};

/* =============================== Othello =============================== */
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export function othelloFlips(cells, i, seat) {
  if (cells[i] != null) return [];
  const x0 = i % 8, y0 = Math.floor(i / 8), out = [];
  for (const [dx, dy] of D8) {
    const run = [];
    let x = x0 + dx, y = y0 + dy;
    while (x >= 0 && y >= 0 && x < 8 && y < 8 && cells[y * 8 + x] != null && cells[y * 8 + x] !== seat) { run.push(y * 8 + x); x += dx; y += dy; }
    if (run.length && x >= 0 && y >= 0 && x < 8 && y < 8 && cells[y * 8 + x] === seat) out.push(...run);
  }
  return out;
}
export const othelloMoves = (cells, seat) => cells.map((_, i) => i).filter(i => othelloFlips(cells, i, seat).length);
const othelloCount = (cells, seat) => cells.filter(c => c === seat).length;
function othelloEnd(st, now) {
  const a = othelloCount(st.cells, 0), b = othelloCount(st.cells, 1);
  return endRound({ ...st, final: [a, b] }, a === b ? null : a > b ? 0 : 1, now, 'pions');
}
const CORNERS = [0, 7, 56, 63], XSQ = { 9: 0, 14: 7, 49: 56, 54: 63 };
const othello = {
  config(raw, bots) { return { mode: 'othello', players: 2, target: clamp(raw.target, 1, 3, 1), timer: pick(TURN_TIMERS, raw.timer, 0), teams: false, bots: Math.min(bots, 1) }; },
  describe: c => `8×8 · 2 joueurs${c.target > 1 ? ` · ${c.target} manches gagnantes` : ''}${c.timer ? ` · ${c.timer} s par coup` : ''}`,
  round(st, now) {
    const first = firstSeat(st), other = 1 - first, cells = Array(64).fill(null);
    cells[27] = other; cells[36] = other; cells[28] = first; cells[35] = first;
    return { ...st, round: st.round + 1, phase: 'play', cells, first, last: null, flipped: [], passed: null, final: null, roundWinner: null, out: [...(st.quit || [])], strikes: [0, 0], turn: first, turnAt: now };
  },
  move(st, seat, m, now) {
    if (m.type !== 'place') return { error: 'Coup inconnu.' };
    if (st.turn !== seat) return { error: 'Ce n\'est pas ton tour.' };
    const i = Number(m.cell);
    if (!Number.isInteger(i) || i < 0 || i > 63) return { error: 'Case invalide.' };
    const flips = othelloFlips(st.cells, i, seat);
    if (!flips.length) return { error: 'Ce coup ne retourne aucun pion.' };
    const cells = st.cells.slice(); cells[i] = seat; for (const f of flips) cells[f] = seat;
    let s = { ...st, cells, last: i, flipped: flips, passed: null, strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
    const other = 1 - seat;
    if (othelloMoves(cells, other).length) return { state: { ...s, turn: other, turnAt: now } };
    if (othelloMoves(cells, seat).length) return { state: { ...s, turn: seat, turnAt: now, passed: other } };
    return { state: othelloEnd(s, now) };
  },
  bot(st, seat) {
    const moves = othelloMoves(st.cells, seat);
    let best = moves[0], score = -1e9;
    for (const i of moves) {
      const n = othelloFlips(st.cells, i, seat).length;
      const x = i % 8, y = Math.floor(i / 8), edge = x === 0 || y === 0 || x === 7 || y === 7;
      let v = n + (CORNERS.includes(i) ? 50 : 0) + (edge ? 6 : 0) - (XSQ[i] != null && st.cells[XSQ[i]] == null ? 25 : 0);
      const after = st.cells.slice(); after[i] = seat; for (const f of othelloFlips(st.cells, i, seat)) after[f] = seat;
      v -= othelloMoves(after, 1 - seat).some(j => CORNERS.includes(j)) ? 30 : 0;
      if (v > score) { score = v; best = i; }
    }
    return { type: 'place', cell: best };
  },
  endRound,
  view(st) { return { ...st, legal: st.phase === 'play' ? othelloMoves(st.cells, st.turn) : [], counts: [othelloCount(st.cells || [], 0), othelloCount(st.cells || [], 1)] }; },
};

/* =============================== Dames =============================== */
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ownerOf = c => (c == null ? null : c.toLowerCase() === 'a' ? 0 : 1);
const isKing = c => c != null && c === c.toUpperCase();
export function damesSetup(n) {
  const rows = n === 10 ? 4 : 3, cells = Array(n * n).fill(null);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if ((r + c) % 2 === 1) { if (r < rows) cells[r * n + c] = 'b'; else if (r >= n - rows) cells[r * n + c] = 'a'; }
  return cells;
}
// toutes les rafles possibles depuis une case (pièces prises retirées seulement à la fin, jamais sautées deux fois)
function captures(cells, n, from, piece) {
  const me = ownerOf(piece), king = isKing(piece), res = [];
  const at = (r, c) => (r >= 0 && c >= 0 && r < n && c < n ? r * n + c : -1);
  const dfs = (pos, path, caps) => {
    const r0 = Math.floor(pos / n), c0 = pos % n;
    let ext = false;
    for (const [dr, dc] of DIAG) {
      let r = r0 + dr, c = c0 + dc;
      if (king) while (at(r, c) >= 0 && (cells[at(r, c)] == null || at(r, c) === from) && !caps.includes(at(r, c))) { r += dr; c += dc; }
      const mid = at(r, c);
      if (mid < 0 || mid === from || caps.includes(mid) || cells[mid] == null || ownerOf(cells[mid]) === me) continue;
      let lr = r + dr, lc = c + dc;
      while (at(lr, lc) >= 0 && (cells[at(lr, lc)] == null || at(lr, lc) === from)) {
        ext = true;
        dfs(at(lr, lc), [...path, at(lr, lc)], [...caps, mid]);
        if (!king) break;
        lr += dr; lc += dc;
      }
    }
    if (!ext && caps.length) res.push({ path, caps });
  };
  dfs(from, [from], []);
  return res;
}
export function damesMoves(cells, n, seat) {
  let all = [];
  for (let i = 0; i < cells.length; i++) if (ownerOf(cells[i]) === seat) all.push(...captures(cells, n, i, cells[i]));
  if (all.length) { const max = Math.max(...all.map(m => m.caps.length)); return all.filter(m => m.caps.length === max); }
  const fwd = seat === 0 ? -1 : 1;
  for (let i = 0; i < cells.length; i++) {
    if (ownerOf(cells[i]) !== seat) continue;
    const r0 = Math.floor(i / n), c0 = i % n, king = isKing(cells[i]);
    for (const [dr, dc] of DIAG) {
      if (!king && dr !== fwd) continue;
      let r = r0 + dr, c = c0 + dc;
      while (r >= 0 && c >= 0 && r < n && c < n && cells[r * n + c] == null) { all.push({ path: [i, r * n + c], caps: [] }); if (!king) break; r += dr; c += dc; }
    }
  }
  return all;
}
function damesApply(cells, n, mv) {
  const out = cells.slice(), from = mv.path[0], to = mv.path[mv.path.length - 1];
  let p = out[from]; out[from] = null;
  for (const c of mv.caps) out[c] = null;
  const last = ownerOf(p) === 0 ? 0 : n - 1;
  if (!isKing(p) && Math.floor(to / n) === last) p = p.toUpperCase();
  out[to] = p;
  return out;
}
const dames = {
  config(raw, bots) { return { mode: 'dames', players: 2, size: pick([8, 10], raw.size, 10), target: clamp(raw.target, 1, 3, 1), timer: pick(TURN_TIMERS, raw.timer, 0), teams: false, bots: Math.min(bots, 1) }; },
  describe: c => `${c.size}×${c.size} · prise obligatoire et maximale · dames volantes${c.target > 1 ? ` · ${c.target} manches gagnantes` : ''}${c.timer ? ` · ${c.timer} s par coup` : ''}`,
  round(st, now) {
    const first = firstSeat(st);
    // le joueur qui commence a les pions blancs (en bas de son écran) : on inverse les rôles d'une manche à l'autre
    return { ...st, round: st.round + 1, phase: 'play', cells: damesSetup(st.config.size), white: first, last: null, quiet: 0, roundWinner: null, out: [...(st.quit || [])], strikes: [0, 0], turn: first, turnAt: now, moves: [] };
  },
  move(st, seat, m, now) {
    if (m.type !== 'move') return { error: 'Coup inconnu.' };
    if (st.turn !== seat) return { error: 'Ce n\'est pas ton tour.' };
    const side = seat === st.white ? 0 : 1, n = st.config.size;
    const path = Array.isArray(m.path) ? m.path.map(Number) : [];
    const legal = damesMoves(st.cells, n, side);
    const mv = legal.find(x => x.path.length === path.length && x.path.every((v, k) => v === path[k]))
      || (path.length === 2 ? legal.filter(x => x.path[0] === path[0] && x.path[x.path.length - 1] === path[1])[0] : null);
    if (!mv) return { error: legal.some(x => x.caps.length) ? 'La prise est obligatoire (et il faut prendre le plus de pièces possible).' : 'Coup impossible.' };
    const manMove = !isKing(st.cells[mv.path[0]]);
    const cells = damesApply(st.cells, n, mv);
    const s = { ...st, cells, last: mv, quiet: mv.caps.length || manMove ? 0 : st.quiet + 1, moves: [...(st.moves || []), { seat, path: mv.path, caps: mv.caps.length, at: now }].slice(-200), strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
    const other = 1 - seat, oside = 1 - side;
    if (!cells.some(c => ownerOf(c) === oside) || !damesMoves(cells, n, oside).length) return { state: endRound(s, seat, now, cells.some(c => ownerOf(c) === oside) ? 'bloqué' : 'plus de pièces') };
    if (s.quiet >= 50) return { state: endRound(s, null, now, '50 coups sans prise') };
    return { state: { ...s, turn: other, turnAt: now } };
  },
  bot(st, seat) {
    const side = seat === st.white ? 0 : 1, n = st.config.size;
    const legal = damesMoves(st.cells, n, side);
    let best = legal[0], score = -1e9;
    for (const mv of legal) {
      const after = damesApply(st.cells, n, mv);
      const reply = damesMoves(after, n, 1 - side);
      const risk = reply.length ? Math.max(...reply.map(r => r.caps.length)) : 0;
      const promo = !isKing(st.cells[mv.path[0]]) && isKing(after[mv.path[mv.path.length - 1]]) ? 3 : 0;
      const v = mv.caps.length * 10 - risk * 9 + promo * 4 + (Math.floor(mv.path[mv.path.length - 1] / n) * (side === 0 ? -0.1 : 0.1)) + Math.random() * 0.5;
      if (v > score) { score = v; best = mv; }
    }
    return { type: 'move', path: best.path };
  },
  endRound,
  view(st) {
    if (!st.cells) return st;
    const side = st.turn === st.white ? 0 : 1;
    return { ...st, legal: st.phase === 'play' ? damesMoves(st.cells, st.config.size, side).map(m => ({ path: m.path, caps: m.caps })) : [], counts: [st.cells.filter(c => ownerOf(c) === 0).length, st.cells.filter(c => ownerOf(c) === 1).length] };
  },
};

/* =============================== Défi Mémoire =============================== */
export const MEMO_FACES = ['sun', 'moon', 'star', 'heart', 'leaf', 'drop', 'bolt', 'crown', 'anchor', 'bell', 'key', 'cloud', 'flame', 'fish', 'note', 'gem', 'flower', 'ball'];
const memory = {
  config(raw, bots) {
    const players = clamp(raw.players, 2, 6, 2);
    return { mode: 'memory', players, pairs: pick([8, 12, 18], raw.pairs, 12), target: clamp(raw.target, 1, 3, 1), timer: pick(TURN_TIMERS, raw.timer, 0), teams: false, bots: Math.min(bots, players - 1) };
  },
  describe: c => `${c.pairs} paires · ${c.players} joueurs${c.target > 1 ? ` · ${c.target} manches gagnantes` : ''}${c.timer ? ` · ${c.timer} s par carte` : ''}`,
  round(st, now, rand) {
    const deck = shuffle([...MEMO_FACES.slice(0, st.config.pairs), ...MEMO_FACES.slice(0, st.config.pairs)], rand);
    return { ...st, round: st.round + 1, phase: 'play', deck, found: deck.map(() => null), open: [], peek: null, seen: {}, pairs: st.seats.map(() => 0), roundWinner: null, out: [...(st.quit || [])], strikes: st.seats.map(() => 0), turn: firstSeat(st), turnAt: now };
  },
  move(st, seat, m, now) {
    if (m.type !== 'flip') return { error: 'Coup inconnu.' };
    if (st.turn !== seat) return { error: 'Ce n\'est pas ton tour.' };
    if (st.peek) return { error: 'Les cartes se referment…' };
    const i = Number(m.cell);
    if (!Number.isInteger(i) || i < 0 || i >= st.deck.length || st.found[i] != null || st.open.includes(i)) return { error: 'Choisis une carte face cachée.' };
    const open = [...st.open, i], seen = { ...st.seen, [i]: st.deck[i] };
    const s = { ...st, open, seen, strikes: st.strikes.map((v, j) => (j === seat ? 0 : v)) };
    if (open.length < 2) return { state: { ...s, turnAt: now } };
    const [a, b] = open;
    if (st.deck[a] === st.deck[b]) {
      const found = st.found.slice(); found[a] = seat; found[b] = seat;
      const pairs = st.pairs.map((v, j) => (j === seat ? v + 1 : v));
      const t = { ...s, found, pairs, open: [], lastPair: [a, b], turnAt: now };
      if (found.every(f => f != null)) {
        const inPlay = alive(t), top = Math.max(...inPlay.map(j => pairs[j])), lead = inPlay.filter(j => pairs[j] === top);
        return { state: endRound(t, lead.length === 1 ? lead[0] : null, now, 'paires') };
      }
      return { state: t };
    }
    return { state: { ...s, peek: { cells: [a, b], until: now + 1700 }, turnAt: now } };
  },
  pre(s, now) {
    if (!s.peek) return { state: s };
    if (now < s.peek.until) return { state: s, wait: true };
    return { state: { ...s, peek: null, open: [], turn: nextSeat(s, s.turn), turnAt: s.peek.until, seq: s.seq + 1 } };
  },
  bot(st, seat, rand = Math.random) {
    const hidden = st.deck.map((_, i) => i).filter(i => st.found[i] == null && !st.open.includes(i));
    const known = Object.entries(st.seen).map(([k, v]) => [Number(k), v]).filter(([k]) => st.found[k] == null);
    if (st.open.length === 1) {
      const v = st.deck[st.open[0]], mate = known.find(([k, f]) => f === v && k !== st.open[0]);
      if (mate && rand() < 0.85) return { type: 'flip', cell: mate[0] };
      const unseen = hidden.filter(i => !(i in st.seen));
      const pool = unseen.length ? unseen : hidden;
      return { type: 'flip', cell: pool[Math.floor(rand() * pool.length)] };
    }
    const byFace = {}; for (const [k, f] of known) (byFace[f] ||= []).push(k);
    const pair = Object.values(byFace).find(l => l.length >= 2);
    if (pair && rand() < 0.85) return { type: 'flip', cell: pair[0] };
    const unseen = hidden.filter(i => !(i in st.seen));
    const pool = unseen.length ? unseen : hidden;
    return { type: 'flip', cell: pool[Math.floor(rand() * pool.length)] };
  },
  endRound,
  view(st) {
    if (!st.deck) return st;
    const { deck, seen, ...v } = st;
    return { ...v, cards: deck.map((f, i) => (st.found[i] != null || st.open.includes(i) || st.phase !== 'play' ? f : null)) };
  },
};

export const MORE = { rpsx: rps, quiz, othello, dames, memory };
export const MORE_MODES = Object.keys(MORE);
