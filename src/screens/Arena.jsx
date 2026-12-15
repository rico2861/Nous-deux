import { useEffect, useMemo, useRef, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { api, burst, useToast, Avatar, Icon } from '../lib.jsx';
import { Outcome } from '../components/Social.jsx';
import { Hand, MemoIcon, ReactIcon } from '../art.jsx';
import { useConfirm } from '../components/ui.jsx';

/* Nous Deux Arena : Morpion Arena (N×N, 2 à 6 joueurs, équipes) et Domino Arena (Block, Draw, All Fives).
   L'écran n'affiche que ce que le serveur lui envoie : jamais les pièces des adversaires. */
const COLORS = ['#ef4444', '#3b82f6', '#16a34a', '#f59e0b', '#8b5cf6', '#0ea5e9'];
const TEAM_COLORS = ['#ef4444', '#3b82f6'];
const REACTS = ['👏', '😂', '🔥', '😮', '😤', '❤️', '🤝', '👀'];
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };

// petits sons synthétisés (aucun fichier), désactivables ; réglage gardé sur l'appareil
let ctx = null;
const soundOn = () => { try { return localStorage.getItem('nd-sound') !== 'off'; } catch { return true; } };
function tone(f = 520, d = 0.07, type = 'triangle', vol = 0.06) {
  if (!soundOn()) return;
  try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + d); } catch { /* son indisponible */ }
}
const clack = () => { tone(180, 0.05, 'square', 0.05); setTimeout(() => tone(120, 0.06, 'square', 0.04), 30); };
const fanfare = () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.07), i * 120));

export default function Arena({ id, view, me, apply, top, onOpen, onExit }) {
  const ask = useConfirm();
  const toast = useToast();
  const { game: G } = view;
  const A = view.arena && !view.arena.pending ? { ...view.arena, playerNames: view.arena.seats.map(sid => view.players.find(p => p.id === sid)?.name) } : view.arena;
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [sound, setSound] = useState(soundOn());
  const [now, setNow] = useState(Date.now());
  const skew = useRef(0);
  useEffect(() => { if (view.serverNow) skew.current = view.serverNow - Date.now(); }, [view.serverNow]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + skew.current), 250); return () => clearInterval(t); }, []);
  const seen = useRef({ round: A?.round, over: A?.over, moves: 0 });

  // sons, vibrations et écran Gagné / Perdu à chaque fin de manche
  useEffect(() => {
    if (!A || A.pending) return;
    const n = A.game === 'tttx' ? (A.moves?.length || 0) : A.game === 'domino' ? (A.chain?.length || 0) : (A.seq || 0);
    if (n > seen.current.moves) clack();
    seen.current.moves = n;
    const ended = (A.phase === 'roundover' || A.over) && (seen.current.round !== A.round || seen.current.over !== A.over);
    if (ended) {
      seen.current.round = A.round; seen.current.over = A.over;
      const w = A.over ? A.winner : A.roundWinner, mine = A.me >= 0 && w && (Array.isArray(w.seats) ? w.seats.includes(A.me) : w.team != null ? A.me % 2 === w.team : w.seat === A.me);
      if (!A.over && SIMUL.includes(A.game)) { if (mine) { tone(880, 0.12); buzz(30); } return; }   // lancers et questions : pas d'écran à chaque fois
      const draw = !w || w === 'draw' || w.draw;
      if (mine) { burst(A.over ? 160 : 70); fanfare(); buzz([40, 50, 40]); } else if (!draw && A.me >= 0) buzz(120);
      if (A.me >= 0) setOutcome(draw ? { kind: 'draw', title: 'Égalité', sub: A.over ? 'Partie nulle.' : 'Manche nulle : personne ne marque.' }
        : mine ? { kind: 'win', title: A.over ? 'Partie gagnée !' : 'Manche gagnée !', sub: A.game === 'domino' && A.roundPoints ? `+${A.roundPoints} points` : 'Bien joué.' }
          : { kind: 'lose', title: A.over ? 'Partie perdue' : 'Manche perdue', sub: `${who(A, w)} ${A.over ? 'remporte la partie' : 'prend la manche'}.` });
    } else { seen.current.round = A.round; seen.current.over = A.over; }
  }, [A?.round, A?.phase, A?.over, A?.moves?.length, A?.chain?.length, A?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // fin de lancer ou de manche : on va chercher la suite pile au bon moment, sans attendre le prochain rafraîchissement
  useEffect(() => {
    if (!A || A.phase !== 'roundover' || A.over || !A.nextAt) return undefined;
    const t = setTimeout(() => api(`/games/${id}`).then(apply).catch(() => {}), Math.max(60, A.nextAt - Date.now() + 80));
    return () => clearTimeout(t);
  }, [A?.phase, A?.nextAt, A?.over]); // eslint-disable-line react-hooks/exhaustive-deps
  // un robot doit jouer : même chose, pour voir son coup dès qu'il est posé
  useEffect(() => {
    if (!A || A.phase !== 'play' || A.over || !String(A.seats?.[A.turn] || '').startsWith('bot:')) return undefined;
    const t = setTimeout(() => api(`/games/${id}`).then(apply).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [A?.seq, A?.turn, A?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!A) return <div className="room">{top}<div className="skeleton" /></div>;
  if (A.pending) return <div className="room">{top}<p className="muted">La partie va commencer…</p></div>;

  async function act(move) {
    if (busy) return; setBusy(true);
    let ok = true;
    try { apply(await api(`/games/${id}/arena`, { move })); } catch (x) { ok = false; toast(x.message, false); buzz(60); }
    setBusy(false);
    return ok;
  }
  const simul = SIMUL.includes(A.game);
  const myTurn = simul ? A.phase === 'play' && !A.over && A.me >= 0 && !A.out.includes(A.me) && !(A.picked || A.answered || []).includes(A.me) : A.phase === 'play' && A.turn === A.me && !A.over;
  const left = A.config.timer && A.phase === "play" ? Math.min(A.config.timer * 1000, Math.max(0, A.config.timer * 1000 - (now - A.turnAt))) : null;

  return (
    <div className={'room arena ' + A.game}>
      {top}
      <div className="ar-head">
        <div><p className="eyebrow">{MODE[G.mode].t} · manche {A.round}</p><p className="ar-cfg">{A.label}</p></div>
        <button className="ar-sound" onClick={() => { const v = !sound; setSound(v); try { localStorage.setItem('nd-sound', v ? 'on' : 'off'); } catch { /* ignore */ } if (v) tone(660); }} aria-label={sound ? 'Couper le son' : 'Activer le son'} aria-pressed={sound}><SoundIcon on={sound} /></button>
      </div>
      {view.spectator && <p className="notice small">Tu regardes ce match en spectateur.</p>}
      <Players A={A} now={now} left={left} />
      <p className={'ar-status' + (myTurn ? ' mine' : '')} aria-live="polite">
        {A.over ? (A.winner ? (A.me >= 0 && (Array.isArray(A.winner.seats) ? A.winner.seats.includes(A.me) : A.winner.team != null ? A.me % 2 === A.winner.team : A.winner.seat === A.me) ? 'Tu gagnes la partie' : `${who(A, A.winner)} gagne la partie`) : 'Partie nulle') : A.phase === 'roundover' ? roundText(A) : simul ? (myTurn ? (A.game === 'quiz' ? 'Choisis ta réponse' : 'Choisis en secret !') : `En attente : ${(A.picked || A.answered || []).length}/${A.seats.length - A.out.length} ont joué`) : myTurn ? (A.game === 'tttx' ? `À toi : place ton ${A.symbols[A.me]}` : 'À toi de jouer') : `Au tour de ${nameOf(A, A.turn)}…`}
        {left != null && !A.over && A.phase === 'play' && <span className={'ar-clock' + (left < 5000 ? ' hot' : '')}>{Math.ceil(left / 1000)} s</span>}
      </p>
      {A.game === 'tttx' ? <TttBoard A={A} myTurn={myTurn} busy={busy} onPlace={cell => act({ type: 'place', cell })} />
        : A.game === 'domino' ? <DominoTable A={A} myTurn={myTurn} busy={busy} act={act} />
          : A.game === 'rpsx' ? <RpsBoard A={A} myTurn={myTurn} busy={busy} act={act} now={now} />
            : A.game === 'quiz' ? <QuizBoard A={A} myTurn={myTurn} busy={busy} act={act} />
              : A.game === 'othello' ? <OthelloBoard A={A} myTurn={myTurn} busy={busy} act={act} />
                : A.game === 'dames' ? <DamesBoard A={A} myTurn={myTurn} busy={busy} act={act} />
                  : <MemoryBoard A={A} myTurn={myTurn} busy={busy} act={act} />}
      {A.me >= 0 && !A.over && (
        <div className="ar-tools">
          <div className="ar-reacts" role="group" aria-label="Réactions rapides">{REACTS.map(e => <button key={e} onClick={() => act({ type: 'react', emoji: e })} aria-label="Réagir"><ReactIcon e={e} /></button>)}</div>
          {A.phase === 'play' && !A.out.includes(A.me) && <button className="link sm" onClick={async () => { if (await ask(view.money ? { title: 'Abandonner la partie', text: `Tu perds ta mise de ${Number(view.money.stake).toLocaleString('fr-FR')} HTG et ton adversaire gagne. C'est définitif.`, ok: 'Abandonner et perdre ma mise', danger: true } : { title: 'Abandonner la partie', text: 'Tu quittes la partie et tu perds la manche. Continuer ?', ok: 'Abandonner', danger: true })) act({ type: 'resign' }); }}>Abandonner</button>}
        </div>
      )}
      <History A={A} />
      {A.over && (
        <div className="ar-end">
          {!view.game.money && <button className="btn" onClick={async () => { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Retour</button>
        </div>
      )}
      {outcome && <Outcome {...outcome} score={scoreLine(A)} onClose={() => setOutcome(null)} auto={A.over ? 7000 : 3200} />}
    </div>
  );
}

const SIMUL = ['rpsx', 'quiz'];
const nameOf = (A, seat) => (seat === A.me ? 'toi' : A.names?.[A.seats[seat]] || A.playerNames?.[seat] || `Joueur ${seat + 1}`);
const who = (A, w) => (!w || w === 'draw' || w.draw ? 'Personne' : Array.isArray(w.seats) ? w.seats.map(i => nameOf(A, i).replace(/^toi$/, 'Toi')).join(' et ') : w.team != null ? `L'équipe ${w.team === 0 ? 'rouge' : 'bleue'}` : nameOf(A, w.seat).replace(/^toi$/, 'Toi'));
function roundText(A) {
  const w = A.roundWinner;
  if (A.game === 'quiz') return 'Question suivante…';
  if (!w || w === 'draw' || w.draw) return A.game === 'domino' ? 'Partie bloquée à égalité : manche nulle. Nouvelle manche…' : A.game === 'rpsx' ? 'Lancer nul ! On rejoue…' : 'Égalité ! Nouvelle manche…';
  if (Array.isArray(w.seats)) return `${who(A, w)} ${w.seats.length > 1 ? 'marquent' : 'marque'} avec ${SIGN[w.sign]?.[1] || ''}. Lancer suivant…`;
  const how = w.how === 'domino' ? ' fait domino' : w.how === 'bloquée' ? ' gagne la partie bloquée' : w.how === 'forfait' ? ' gagne par forfait' : ' gagne la manche';
  return `${who(A, w)}${how}${A.roundPoints ? ` (+${A.roundPoints})` : ''}. Nouvelle manche…`;
}
const SIGN = { rock: ['rock', 'Wòch'], paper: ['paper', 'Papye'], scissors: ['scissors', 'Sizo'] };
const SoundIcon = ({ on }) => <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />{on ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /> : <path d="M17 9l5 6M22 9l-5 6" />}</svg>;
const scoreLine = A => (A.teamScores ? `Rouge ${A.teamScores[0]} – ${A.teamScores[1]} Bleu` : A.seats.map((_, i) => A.scores[i]).join(' – '));

/* ---------------- joueurs, scores, chrono, réactions ---------------- */
function Players({ A, now, left }) {
  return (
    <div className="ar-players" role="list">
      {A.seats.map((sid, i) => {
        const active = A.turn === i && A.phase === 'play' && !A.over, out = A.out.includes(i);
        const color = A.config.teams ? TEAM_COLORS[i % 2] : COLORS[i];
        const react = A.reactions?.[i] && now - A.reactions[i].at < 4000 ? A.reactions[i].e : null;
        return (
          <div key={sid} role="listitem" className={'ar-p' + (active ? ' active' : '') + (out ? ' out' : '') + (i === A.me ? ' me' : '')} style={{ '--pc': color }}>
            {react && <span className="ar-bubble" aria-live="polite"><ReactIcon e={react} size={26} /></span>}
            <span className="ar-sym" aria-hidden="true">{chipSym(A, i)}</span>
            <span className="ar-pn"><b>{i === A.me ? 'Toi' : nameOf(A, i)}</b><small>{chipSub(A, i)}</small></span>
            <span className="ar-sc">{A.teamScores ? A.teamScores[i % 2] : A.scores[i]}</span>
            {active && left != null && <i className="ar-timer" style={{ width: `${100 * left / (A.config.timer * 1000)}%` }} />}
          </div>
        );
      })}
    </div>
  );
}

function chipSym(A, i) {
  if (A.game === 'tttx') return A.symbols[i];
  if (A.game === 'domino') return A.counts?.[i] ?? '';
  if (A.game === 'othello') return <i className={'oth-dot ' + (i === A.first ? 'b' : 'w')} />;
  if (A.game === 'dames') return <i className={'dm-dot ' + (i === A.white ? 'w' : 'b')} />;
  if (A.game === 'rpsx') return A.phase === 'roundover' && A.reveal?.[i] ? <Hand sign={A.reveal[i]} size={26} tone="#0f766e" /> : (A.picked || []).includes(i) ? '✓' : '…';
  if (A.game === 'quiz') return (A.answered || []).includes(i) ? '✓' : '?';
  if (A.game === 'memory') return A.pairs?.[i] ?? 0;
  return '';
}
function chipSub(A, i) {
  if (A.seats[i].startsWith('bot:')) return 'IA';
  if (A.config.teams) return `Équipe ${i % 2 === 0 ? 'rouge' : 'bleue'}`;
  if (A.game === 'domino') return `${A.counts?.[i] ?? 0} pièce${(A.counts?.[i] ?? 0) > 1 ? 's' : ''}`;
  if (A.game === 'othello') return `${i === A.first ? 'Noirs' : 'Blancs'} · ${A.counts?.[i] ?? 0} pions`;
  if (A.game === 'dames') return `${i === A.white ? 'Blancs' : 'Noirs'} · ${A.counts?.[i === A.white ? 0 : 1] ?? 0} pièces`;
  if (A.game === 'memory') return `${A.pairs?.[i] ?? 0} paire${(A.pairs?.[i] ?? 0) > 1 ? 's' : ''}`;
  if (A.game === 'quiz') return 'points';
  if (A.game === 'rpsx') return A.out.includes(i) ? 'éliminé' : 'points';
  return '';
}

/* ---------------- Wòch Papye Sizo ---------------- */
function RpsBoard({ A, myTurn, busy, act, now }) {
  const left = A.deadline ? Math.max(0, Math.ceil((A.deadline - now) / 1000)) : null;
  const reveal = A.phase !== 'play' && A.reveal;
  const win = A.roundWinner?.seats || [];
  return (
    <div className="rps-x">
      {A.phase === 'play' && <div className={'rps-clock' + (left != null && left <= 3 ? ' hot' : '')} aria-live="polite">{left} s</div>}
      {reveal ? (
        <div className="rps-reveal" role="list">{A.seats.map((sid, i) => A.reveal[i] && (
          <div key={sid} role="listitem" className={'rps-card' + (win.includes(i) ? ' win' : '') + (i === A.me ? ' me' : '')}><span className="rps-big"><Hand sign={A.reveal[i]} size={64} /></span><b>{i === A.me ? 'Toi' : nameOf(A, i)}</b><small>{SIGN[A.reveal[i]][1]}{win.includes(i) ? ' · +1' : ''}</small></div>))}</div>
      ) : A.me >= 0 && !A.out.includes(A.me) ? (
        <div className="rps-picks" role="group" aria-label="Ton choix">
          {Object.entries(SIGN).map(([k, [e, l]]) => <button key={k} className={'rps-pick' + (A.myPick === k ? ' on' : '')} disabled={!myTurn || busy} onClick={() => act({ type: 'pick', choice: k })}><span><Hand sign={k} size={78} /></span><b>{l}</b></button>)}
        </div>
      ) : <p className="muted center">Tu regardes la partie.</p>}
      {A.myPick && A.phase === 'play' && <p className="small center muted">Ton choix est enregistré en secret : {SIGN[A.myPick][1]}. Les autres ne le voient pas avant la révélation.</p>}
      <p className="small muted center">Premier à {A.config.target} point{A.config.target > 1 ? 's' : ''}, seul en tête. Wòch bat Sizo, Sizo bat Papye, Papye bat Wòch.</p>
    </div>
  );
}

/* ---------------- Quiz Ayiti ---------------- */
function QuizBoard({ A, myTurn, busy, act }) {
  const q = A.question, rv = A.phase !== 'play' && A.reveal;
  if (!q) return null;
  const mine = A.myAnswer;
  return (
    <div className="quiz-x">
      <div className="quiz-top"><span className="quiz-cat">{q.cat}</span><span>Question {A.round} / {A.total}</span></div>
      <h2 className="quiz-q">{q.q}</h2>
      <div className="quiz-opts">{q.c.map((c, k) => {
        const cls = rv ? (k === rv.a ? ' good' : k === mine ? ' bad' : ' dim') : k === mine ? ' on' : '';
        return <button key={k} className={'quiz-opt' + cls} disabled={!myTurn || busy || !!rv} onClick={() => act({ type: 'answer', choice: k })}><i>{'ABCD'[k]}</i><span>{c}</span></button>;
      })}</div>
      {rv && <p className="small center">{rv.gained?.[A.me] ? <b className="w">+{rv.gained[A.me]} points !</b> : A.me >= 0 ? 'Pas de point sur cette question.' : ''} {A.seats.map((_, i) => i).filter(i => i !== A.me && rv.gained?.[i]).map(i => `${nameOf(A, i)} +${rv.gained[i]}`).join(' · ')}</p>}
      {!rv && mine != null && <p className="small muted center">Réponse enregistrée. En attente des autres…</p>}
    </div>
  );
}

/* ---------------- Othello ---------------- */
function OthelloBoard({ A, myTurn, busy, act }) {
  const legal = new Set(myTurn ? A.legal || [] : []), flipped = new Set(A.flipped || []);
  return (
    <div className="oth-wrap">
      <div className="oth" role="grid" aria-label="Plateau d'Othello 8 par 8">
        {A.cells.map((c, i) => (
          <button key={i} role="gridcell" className={'oth-c' + (legal.has(i) ? ' can' : '') + (i === A.last ? ' last' : '')} disabled={!legal.has(i) || busy} onClick={() => act({ type: 'place', cell: i })} aria-label={c == null ? (legal.has(i) ? 'Case jouable' : 'Case vide') : c === A.first ? 'Pion noir' : 'Pion blanc'}>
            {c != null && <i className={'oth-dot ' + (c === A.first ? 'b' : 'w') + (flipped.has(i) ? ' flip' : '')} />}
          </button>))}
      </div>
      {A.passed != null && A.phase === 'play' && <p className="small center">{nameOf(A, A.passed).replace(/^toi$/, 'Tu')} {A.passed === A.me ? 'passes' : 'passe'} : aucun coup possible.</p>}
      <p className="small muted center">Noirs {A.counts?.[A.first] ?? 0} – {A.counts?.[1 - A.first] ?? 0} Blancs{myTurn ? ' · les points montrent tes coups possibles' : ''}</p>
    </div>
  );
}

/* ---------------- Dames ---------------- */
function DamesBoard({ A, myTurn, busy, act }) {
  const [sel, setSel] = useState(null);
  useEffect(() => setSel(null), [A.seq]);
  const n = A.config.size, flip = A.me >= 0 && A.me !== A.white;
  const legal = myTurn ? A.legal || [] : [];
  const from = new Set(legal.map(m => m.path[0]));
  const dests = sel != null ? legal.filter(m => m.path[0] === sel) : [];
  const destSet = new Set(dests.map(m => m.path[m.path.length - 1]));
  const lastSet = new Set(A.last?.path || []);
  const order = [...Array(n * n).keys()]; if (flip) order.reverse();
  const tap = i => {
    if (!myTurn || busy) return;
    if (destSet.has(i)) { const mv = dests.find(m => m.path[m.path.length - 1] === i); setSel(null); act({ type: 'move', path: mv.path }); return; }
    if (from.has(i)) setSel(i); else setSel(null);
  };
  const mustTake = legal.some(m => m.caps.length);
  return (
    <div className="dm-wrap">
      <div className="dm" style={{ '--n': n }} role="grid" aria-label={`Damier ${n} par ${n}`}>
        {order.map(i => {
          const dark = (Math.floor(i / n) + (i % n)) % 2 === 1, c = A.cells[i];
          const side = c == null ? null : c.toLowerCase() === 'a' ? 'w' : 'b', king = c != null && c === c.toUpperCase();
          return (
            <button key={i} role="gridcell" className={'dm-c' + (dark ? ' dark' : '') + (sel === i ? ' sel' : '') + (destSet.has(i) ? ' dest' : '') + (from.has(i) && sel == null ? ' can' : '') + (lastSet.has(i) ? ' last' : '')} disabled={!dark || !myTurn || busy} onClick={() => tap(i)} aria-label={c ? `${king ? 'Dame' : 'Pion'} ${side === 'w' ? 'blanc' : 'noir'}` : dark ? 'Case vide' : ''}>
              {c && <i className={'dm-dot ' + side + (king ? ' king' : '')} />}
            </button>
          );
        })}
      </div>
      <p className="small muted center">{myTurn ? (mustTake ? 'Prise obligatoire : touche la pièce qui doit prendre, puis la case d\'arrivée.' : 'Touche une de tes pièces, puis la case d\'arrivée.') : `Blancs ${A.counts?.[0] ?? 0} – ${A.counts?.[1] ?? 0} Noirs`}</p>
    </div>
  );
}

/* ---------------- Défi Mémoire ---------------- */
function MemoryBoard({ A, myTurn, busy, act }) {
  const cols = A.cards.length <= 16 ? 4 : A.cards.length <= 24 ? 6 : 6;
  return (
    <div className="mem-wrap">
      <div className="mem" style={{ '--cols': cols }} role="grid" aria-label="Cartes">
        {A.cards.map((f, i) => {
          const owner = A.found?.[i], open = f != null && owner == null;
          return (
            <button key={i} role="gridcell" className={'mem-c' + (f != null ? ' up' : '') + (owner != null ? ' found' : '') + (open && A.peek ? ' miss' : '')} style={owner != null ? { '--pc': COLORS[owner % COLORS.length] } : undefined}
              disabled={!myTurn || busy || f != null || !!A.peek} onClick={() => act({ type: 'flip', cell: i })} aria-label={f != null ? `Carte ${f}` : 'Carte face cachée'}>
              <span>{f ? <MemoIcon k={f} /> : null}</span>
            </button>
          );
        })}
      </div>
      <p className="small muted center">{myTurn ? (A.open?.length === 1 ? 'Retourne une deuxième carte.' : 'Retourne deux cartes.') : A.peek ? 'Pas de paire : les cartes se referment…' : `${A.cards.filter((_, i) => A.found?.[i] != null).length / 2} / ${A.cards.length / 2} paires trouvées`}</p>
    </div>
  );
}

/* ---------------- Morpion Arena ---------------- */
function TttBoard({ A, myTurn, busy, onPlace }) {
  const n = A.config.size, last = A.moves?.[A.moves.length - 1]?.cell;
  const line = new Set(A.line || []);
  const color = s => (A.config.teams ? TEAM_COLORS[s % 2] : COLORS[s]);
  return (
    <div className="ttx-wrap">
      <div className={'ttx' + (myTurn ? ' my' : '')} style={{ '--n': n, '--mine': color(Math.max(0, A.me)) }} role="grid" aria-label={`Plateau ${n} par ${n}`}>
        {A.cells.map((c, i) => (
          <button key={i} role="gridcell" className={'ttx-c' + (c != null ? ' on' : '') + (line.has(i) ? ' win' : '') + (i === last ? ' last' : '')}
            style={c != null ? { '--c': color(c) } : undefined} disabled={!myTurn || c != null || busy} onClick={() => onPlace(i)}
            aria-label={c != null ? `Case ${i + 1} : ${A.symbols[c]}` : `Case ${i + 1} libre`} data-sym={myTurn && c == null ? A.symbols[A.me] : undefined}>
            {c != null && <span>{A.symbols[c]}</span>}
          </button>
        ))}
      </div>
      <p className="small muted center">Aligne {A.config.k} {A.config.teams ? 'symboles de ton équipe' : 'symboles'} : en ligne, en colonne ou en diagonale.</p>
    </div>
  );
}

/* ---------------- Domino Arena ---------------- */
const PIPS = { 0: [], 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]] };
export function Tile({ t, vertical, size = 1, glow, dim, back, onClick, label, drag, cls = '' }) {
  const W = vertical ? 30 : 60, H = vertical ? 60 : 30;
  const half = (v, ox, oy) => (PIPS[v] || []).map(([r, c], k) => <circle key={k} cx={ox + 5 + c * 10} cy={oy + 5 + r * 10} r="2.6" />);
  const body = (
    <svg viewBox={`0 0 ${W} ${H}`} width={W * size} height={H * size} aria-hidden="true">
      <rect x="0.75" y="1.5" width={W - 1.5} height={H - 2.25} rx="5" className="tile-edge" />
      <rect x="0.75" y="0.75" width={W - 1.5} height={H - 2.5} rx="5" className="tile-body" />
      <rect x="2.5" y="2.5" width={W - 5} height={H - 6} rx="4" className="tile-shine" />
      {back ? <><rect x="6" y="6" width={W - 12} height={H - 14} rx="3" className="tile-back" /><circle cx={W / 2} cy={H / 2 - 1} r="3.2" className="tile-back-dot" /></> : <>
        <line x1={vertical ? 4 : 30} y1={vertical ? 30 : 4} x2={vertical ? 26 : 30} y2={vertical ? 30 : 26} className="tile-mid" />
        <circle cx={vertical ? 15 : 30} cy={vertical ? 30 : 15} r="1.6" className="tile-pin" />
        <g className="tile-pips">{vertical ? <>{half(t[0], 0, 0)}{half(t[1], 0, 30)}</> : <>{half(t[0], 0, 0)}{half(t[1], 30, 0)}</>}</g>
      </>}
    </svg>
  );
  if (!onClick) return <span className={'tile' + (glow ? ' glow' : '') + (dim ? ' dim' : '') + (cls ? ' ' + cls : '')} aria-label={label}>{body}</span>;
  return <button className={'tile' + (glow ? ' glow' : '') + (dim ? ' dim' : '') + (cls ? ' ' + cls : '')} onClick={onClick} aria-label={label} {...drag}>{body}</button>;
}

function DominoTable({ A, myTurn, busy, act }) {
  // Le joueur cherche lui-même la pièce à jouer : aucune pièce n'est signalée comme jouable.
  // Il la choisit (toucher) puis la pose sur un bout, ou la fait glisser jusqu'au bout voulu ; le serveur valide.
  const [pick, setPick] = useState(null);
  const [drag, setDrag] = useState(null); // { k, x, y, sx, sy, over }
  const [shake, setShake] = useState(null);
  useEffect(() => { setPick(null); }, [A.seq]);
  const hand = A.hand || [], playable = A.playable || hand.map(() => []);
  const canMove = playable.some(p => p.length);
  const empty = !A.chain.length;
  const play = async (k, side) => {
    setPick(null);
    const ok = await act({ type: 'play', tile: hand[k], side });
    if (ok === false) { setShake(k); setTimeout(() => setShake(null), 500); }
  };
  const tap = k => { if (!myTurn || busy) return; setPick(p => (p === k ? null : k)); };
  const dropOn = (k, side) => { if (!myTurn || busy) return; play(k, empty ? 'right' : side); };
  const dragProps = k => ({
    onPointerDown: e => { if (!myTurn || busy) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDrag({ k, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }); },
  });
  useEffect(() => {
    if (!drag) return;
    const zone = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-end]')?.dataset.end || null;
    const mv = e => setDrag(d => d && { ...d, x: e.clientX, y: e.clientY, over: zone(e) });
    const up = e => {
      const d = drag; setDrag(null);
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) return; // simple toucher : géré par le clic
      const side = zone(e);
      if (side) dropOn(d.k, side);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up, { once: true });
    return () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  }, [drag]); // eslint-disable-line react-hooks/exhaustive-deps
  const dragging = drag && Math.hypot(drag.x - drag.sx, drag.y - drag.sy) > 12;
  const armed = myTurn && (pick != null || dragging);
  const lm = A.lastMove;
  // dernière pièce posée : animée depuis le côté du joueur qui l'a posée
  const fresh = lm?.type === 'play' ? (lm.side === 'left' ? 0 : A.chain.length - 1) : -1;
  const from = lm ? (lm.seat === A.me ? 'me' : 'opp') : '';
  const opponents = A.seats.map((_, i) => i).filter(i => i !== A.me);
  const showHands = A.phase !== 'play' && A.reveal;
  const endBtn = side => (
    <button data-end={side} className={'dom-end' + (armed ? ' armed' : '') + (drag?.over === side ? ' over' : '')} disabled={!armed}
      onClick={() => pick != null && dropOn(pick, side)} aria-label={side === 'left' ? 'Poser au bout gauche' : 'Poser au bout droit'}>
      <span>{A.ends?.[side === 'left' ? 0 : 1]}</span>
    </button>
  );
  return (
    <div className="dom">
      <div className="dom-opps">
        {opponents.map(i => (
          <div key={i} className={'dom-opp' + (A.turn === i && A.phase === 'play' ? ' active' : '') + (A.config.teams && i % 2 === A.me % 2 ? ' mate' : '') + (lm?.seat === i ? ' just' : '')}>
            <span className="dom-seat"><Avatar id={A.seats[i]} name={nameOf(A, i)} /><span><b>{nameOf(A, i)}</b><small>{A.turn === i && A.phase === 'play' ? 'réfléchit…' : `${A.counts[i]} pièce${A.counts[i] > 1 ? 's' : ''}`}{A.config.teams && i % 2 === A.me % 2 ? ' · partenaire' : ''}</small></span></span>
            <span className="dom-backs">{showHands ? A.reveal[i].map((t, k) => <Tile key={k} t={t} vertical size={0.55} />) : Array.from({ length: A.counts[i] }, (_, k) => <Tile key={k} t={[0, 0]} vertical back size={0.45} />)}</span>
          </div>
        ))}
      </div>
      <div className={'dom-felt' + (armed ? ' armed' : '')}>
        <div className="dom-info"><span className="dom-chip">Pioche <b>{A.boneyard}</b></span>{A.config.variant === 'fives' && A.ends && <span className="dom-chip">Bouts <b>{A.ends.join(' · ')}</b></span>}<span className="dom-chip">Objectif <b>{A.config.target} pts</b></span></div>
        <span className="dom-mark" aria-hidden="true">NOUS DEUX</span>
        <div className="dom-line">
          {!empty && endBtn('left')}
          {A.chain.map((c, k) => <span key={A.chain.length + ':' + k + ':' + c.t.join('')} className={'dom-link' + (k === fresh ? ' fresh ' + from : '')}><Tile t={c.t} vertical={c.t[0] === c.t[1]} /></span>)}
          {!empty ? endBtn('right')
            : <button data-end="right" className={'dom-empty' + (armed ? ' armed' : '') + (drag?.over === 'right' ? ' over' : '')} disabled={!armed} onClick={() => pick != null && dropOn(pick, 'right')}>{A.turn === A.me ? (A.lead ? `Ouvre la manche : pose ton plus gros double ici` : 'Pose ta première pièce ici') : `${nameOf(A, A.turn)} ouvre la manche…`}</button>}
        </div>
        {lm && <p key={A.seq} className={'dom-last ' + from} aria-live="polite"><Avatar id={A.seats[lm.seat]} name={nameOf(A, lm.seat)} /><span>{nameOf(A, lm.seat).replace(/^toi$/, 'Tu')} {lm.type === 'play' ? <>{lm.seat === A.me ? 'as posé' : 'a posé'} <b>{lm.tile[0]}|{lm.tile[1]}</b>{lm.scored ? <b className="w"> +{lm.scored}</b> : null}</> : lm.type === 'draw' ? (lm.seat === A.me ? 'as pioché' : 'a pioché') : (lm.seat === A.me ? 'passes' : 'passe')}</span></p>}
      </div>
      {A.me >= 0 && (
        <div className={'dom-hand' + (myTurn ? ' my' : '')}>
          <div className="dom-tiles">
            {hand.map((t, k) => <Tile key={t.join('-') + k} t={t} vertical size={1.15} cls={'mine' + (pick === k ? ' picked' : '') + (dragging && drag.k === k ? ' lifted' : '') + (shake === k ? ' nope' : '')} onClick={() => tap(k)} label={`Pièce ${t[0]}|${t[1]}`} drag={dragProps(k)} />)}
          </div>
          {myTurn && !canMove && (
            <div className="dom-actions">{A.config.variant === 'draw' && A.boneyard > 0
              ? <button className="btn" disabled={busy} onClick={() => act({ type: 'draw' })}>Piocher</button>
              : <button className="btn" disabled={busy} onClick={() => act({ type: 'pass' })}>Je ne peux pas jouer : passer</button>}</div>
          )}
          <p className="small center dom-help">{myTurn ? (pick != null ? `Touche le bout où poser ${hand[pick][0]}|${hand[pick][1]}, ou fais glisser la pièce.` : 'À toi : fais glisser une pièce sur le bout qui correspond.') : `${hand.length} pièce${hand.length > 1 ? 's' : ''} · ${hand.reduce((s, x) => s + x[0] + x[1], 0)} points en main`}</p>
        </div>
      )}
      {dragging && <div className="dom-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true"><Tile t={hand[drag.k]} vertical size={1.15} /></div>}
    </div>
  );
}

/* ---------------- historique de la partie ---------------- */
function History({ A }) {
  const rows = useMemo(() => {
    const out = (A.history || []).map(h => ({ at: h.at, text: `Manche ${h.round} : ${h.winner === 'draw' || h.winner?.draw ? 'égalité' : `${who(A, h.winner)} gagne`}${h.points ? ` (+${h.points})` : ''}${h.how === 'forfait' ? ' par forfait' : ''}` }));
    for (const l of A.log || []) out.push({ at: l.at, text: `${nameOf(A, l.seat).replace(/^toi$/, 'Toi')} : ${l.why}` });
    return out.sort((a, b) => b.at - a.at).slice(0, 30);
  }, [A.history?.length, A.log?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length && !(A.moves?.length)) return null;
  return (
    <details className="card ar-hist">
      <summary>Historique{A.game === 'tttx' && A.moves?.length ? ` · ${A.moves.length} coup${A.moves.length > 1 ? 's' : ''} cette manche` : ''}</summary>
      {A.game === 'tttx' && A.moves?.length > 0 && <p className="small">{A.moves.map((m, k) => <span key={k} className="ar-mv" style={{ color: A.config.teams ? TEAM_COLORS[m.seat % 2] : COLORS[m.seat] }}>{A.symbols[m.seat]}{String.fromCharCode(65 + (m.cell % A.config.size))}{Math.floor(m.cell / A.config.size) + 1}</span>)}</p>}
      <ul className="small">{rows.map((r, k) => <li key={k}>{r.text}</li>)}</ul>
    </details>
  );
}
