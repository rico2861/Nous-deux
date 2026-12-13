import { useEffect, useRef, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { C4W, C4H, HANG_MAX, RPS, C4_GOALS, C4_TURN_MS, HANG_CATS } from '../../shared/boards.js';
import { api, burst, useToast, Avatar, Icon } from '../lib.jsx';
import { Outcome, HeadToHead } from '../components/Social.jsx';

/* Jeux classiques en direct : Morpion, Puissance 4, Pendu, Pierre-feuille-ciseaux. */
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
const WORD_IDEAS = ['mangue', 'girafe', 'parapluie', 'chocolat', 'plage', 'guitare', 'papillon', 'volcan', 'bisou', 'soleil', 'kompa', 'astronaute', 'pikliz', 'cocotier', 'valise', 'arc-en-ciel', 'baleine', 'trompette', 'confiture', 'Labadee'];
const RPS_L = { pierre: 'Pierre', feuille: 'Feuille', ciseaux: 'Ciseaux' };

export default function Board({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players, board: s } = view;
  const v = MODE[G.mode].v;
  const p = players.findIndex(x => x.id === me.id);
  const other = players[1 - p];
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const lastOver = useRef(s?.over ? s.round : 0);
  const done = G.status === 'done';

  useEffect(() => {
    if (!s) return;
    if (s.over && lastOver.current !== s.round) {
      lastOver.current = s.round;
      if (s.winner === p) { burst(s.match != null ? 140 : 70); buzz([40, 50, 40]); } else buzz(120);
      // écran de fin de manche : trophée pour le gagnant, « Perdu » pour l'autre
      const opp = players[1 - p]?.name || 'L\'autre';
      const sc = s.v === 'rps' ? null : `${s.scores[p]} – ${s.scores[1 - p]}`;
      if (s.winner === 'draw') setOutcome({ kind: 'draw', title: 'Égalité', sub: 'Personne ne gagne cette manche.', score: sc });
      else if (s.winner === p) setOutcome({ kind: 'win', title: s.match != null ? 'Match gagné !' : 'Gagné !', sub: s.match != null ? `Tu remportes le match contre ${opp}.` : s.v === 'hang' ? `+${s.points} point${s.points > 1 ? 's' : ''}` : 'Tu remportes la manche.', score: sc });
      else setOutcome({ kind: 'lose', title: 'Perdu', sub: s.match != null ? `${opp} remporte le match.` : `${opp} remporte la manche.`, score: sc });
    }
  }, [s?.over, s?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  const myTurnKey = s && !s.over && ((v === 'ttt' || v === 'c4') ? s.turn === p : v === 'hang' ? (s.phase === 'word' ? s.setter === p : s.phase === 'guess' && s.setter !== p) : !s.picks?.[p]);
  useEffect(() => { if (myTurnKey) buzz(20); }, [myTurnKey, s?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  const [, tick] = useState(0);
  useEffect(() => { if (!(v === 'c4' && s?.timer && !s?.over)) return; const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t); }, [v, s?.timer, s?.over]);
  const offset = useRef(0);
  useEffect(() => { if (view.serverNow) offset.current = view.serverNow - Date.now(); }, [view.serverNow]);
  async function move(body) {
    setBusy(true);
    try { apply(await api(`/games/${id}/move`, body)); return true; }
    catch (x) { toast(x.message, false); return false; }
    finally { setBusy(false); }
  }
  if (!s) return <div className="room">{top}<p className="pulse" style={{ textAlign: 'center', marginTop: 40 }}>Préparation du plateau…</p></div>;
  const nm = k => (k === p ? 'Toi' : players[k]?.name || 'L\'autre');

  // le bandeau qui dit clairement quoi faire
  let say = '', mine = false;
  if (v === 'ttt' || v === 'c4') { mine = !s.over && s.turn === p; say = s.over ? '' : mine ? (v === 'ttt' ? 'À toi ! Touche une case.' : 'À toi ! Touche une colonne pour lâcher ton jeton.') : `${nm(s.turn)} réfléchit…`; }
  if (v === 'hang') { const setter = s.setter === p; mine = (s.phase === 'word' && setter) || (s.phase === 'guess' && !setter); say = s.phase === 'word' ? (setter ? 'Choisis un mot secret : l\'autre doit le deviner.' : `${nm(s.setter)} choisit un mot secret…`) : s.phase === 'guess' ? (setter ? `${nm(1 - s.setter)} devine ton mot, lettre par lettre…` : 'Devine le mot : touche une lettre, ou propose le mot entier.') : ''; }
  if (v === 'rps') { mine = !s.done && !s.picks[p]; say = s.done ? '' : mine ? 'Choisis en secret : pierre, feuille ou ciseaux ?' : `Choix envoyé. On attend ${nm(1 - p)}…`; }

  const match = s.match != null;
  const result = s.over ? (match ? (s.match === p ? 'Tu remportes le match !' : `${nm(s.match)} remporte le match`) : s.winner === 'draw' ? 'Match nul !' : s.winner === p ? 'Tu gagnes la manche !' : `${nm(s.winner)} gagne la manche`) : '';
  const fresh0 = s.round === 1 && s.scores[0] + s.scores[1] === 0 && (s.cells || []).every(x => x == null) && !done;
  // Puissance 4 avec chrono : temps restant pour le coup en cours (heure du serveur)
  const left = v === 'c4' && s.timer && s.turnAt && !s.over ? Math.max(0, Math.ceil((s.turnAt + C4_TURN_MS - (Date.now() + offset.current)) / 1000)) : null;

  return (
    <div className="room board-room">{top}
      <div className="board-score">
        {[0, 1].map(k => (
          <div key={k} className={'bs-p p' + k + (!s.over && ((v === 'ttt' || v === 'c4') ? s.turn === k : false) ? ' on' : '')}>
            <Avatar id={players[k]?.id} name={players[k]?.name} />
            <span><b>{nm(k)}</b><small>{v === 'ttt' ? (k === 0 ? 'Croix' : 'Rond') : v === 'c4' ? (k === 0 ? 'Rouge' : 'Jaune') : v === 'hang' ? (s.setter === k ? 'Fait deviner' : 'Devine') : ' '}</small></span>
            <strong>{s.scores[k]}</strong>
          </div>
        ))}
        <span className="bs-round">{s.target && v !== 'rps' ? `Manche ${s.round} · premier à ${s.target}` : `Manche ${s.round}`}{v === 'hang' ? ' · points' : ''}</span>
      </div>

      {fresh0 && v === 'ttt' && (
        <div className="board-opts">
          <button className={'chip' + (s.variant !== 'chaos' ? ' on' : '')} disabled={busy} onClick={() => move({ action: 'option', variant: 'classic' })}>Classique</button>
          <button className={'chip' + (s.variant === 'chaos' ? ' on' : '')} disabled={busy} onClick={() => move({ action: 'option', variant: 'chaos' })}>🌀 Chaos : 3 pions max</button>
        </div>
      )}
      {fresh0 && v === 'c4' && (
        <div className="board-opts">
          <button className={'chip' + (!s.timer ? ' on' : '')} disabled={busy} onClick={() => move({ action: 'option', timer: false })}>Sans chrono</button>
          <button className={'chip' + (s.timer ? ' on' : '')} disabled={busy} onClick={() => move({ action: 'option', timer: true })}>⏱️ 15 s par coup</button>
        </div>
      )}
      {v === 'ttt' && s.variant === 'chaos' && !s.over && <p className="small board-note">Chaos : au 4e pion, ton plus ancien disparaît (il clignote).</p>}
      {v === 'c4' && s.goals?.[p] && !s.over && <p className="small board-note">🎯 Ton objectif secret : {C4_GOALS[s.goals[p]]} (+1 étoile bonus)</p>}
      {left != null && <p className={'board-say' + (left <= 5 ? ' mine' : '')}>⏱️ {left} s {s.turn === p ? 'pour jouer' : `pour ${nm(s.turn)}`}</p>}
      {!done && !s.over && say && <p className={'board-say' + (mine ? ' mine' : '')}>{mine && <span className="dot-live" />}{say}</p>}
      {s.over && <div className={'board-result fade' + (s.winner === p ? ' win' : s.winner === 'draw' ? '' : ' lose')}>
        <b>{result}</b>
        {v === 'hang' && s.word && <span>Le mot était <em className="word-reveal">{s.word}</em>{s.points ? ` · +${s.points} point${s.points > 1 ? 's' : ''}` : ''}</span>}
        {v === 'c4' && s.goals && <span className="small">Objectifs : toi « {C4_GOALS[s.goals[p]]} » {s.got?.[p] ? '✓' : '✗'} · {nm(1 - p)} « {C4_GOALS[s.goals[1 - p]]} » {s.got?.[1 - p] ? '✓' : '✗'}{s.bonus ? ` · étoiles ${s.bonus[p]} – ${s.bonus[1 - p]}` : ''}</span>}
        {match && s.matches && <span className="small">Matchs gagnés : toi {s.matches[p]} · {nm(1 - p)} {s.matches[1 - p]}</span>}
        {!done && <button className="btn" disabled={busy} onClick={() => move({ action: 'next' })}>{match ? 'Nouveau match' : 'Manche suivante'}</button>}
      </div>}

      {outcome && <Outcome {...outcome} onClose={() => setOutcome(null)} />}
      {v === 'ttt' && <TTT s={s} p={p} busy={busy} move={move} />}
      {v === 'c4' && <C4 s={s} p={p} busy={busy} move={move} />}
      {v === 'hang' && <Hang s={s} p={p} busy={busy} move={move} nm={nm} />}
      {v === 'rps' && <Rps s={s} p={p} busy={busy} move={move} nm={nm} />}

      {done ? (
        <div className="endcard fade won" style={{ marginTop: 16 }}>
          <span className="eyebrow">Partie terminée</span>
          <h2 className="h2">{s.scores[0] === s.scores[1] ? 'Égalité parfaite' : `${nm(s.scores[0] > s.scores[1] ? 0 : 1)} ${s.scores[0] > s.scores[1] ? (p === 0 ? 'gagnes' : 'gagne') : (p === 1 ? 'gagnes' : 'gagne')} ${Math.max(...s.scores)} à ${Math.min(...s.scores)}`}</h2>
          <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
            <button className="btn" onClick={async () => { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }}>{G.nextId ? 'Rejoindre la revanche' : 'Revanche'}</button>
            <button className="btn ghost" onClick={onExit}>Autres jeux</button>
          </div>
        </div>
      ) : <EndLink onEnd={() => move({ action: 'end' })} />}
      {!other && <p className="small" style={{ textAlign: 'center' }}>En attente du deuxième joueur.</p>}
      {s.history?.length > 0 && (
        <section className="card round-log">
          <h3 className="h3">Toutes les manches de la partie</h3>
          <ol>{s.history.slice().reverse().map((h, k) => (
            <li key={k} className={h.winner === 'draw' ? 'draw' : h.winner === p ? 'win' : 'lose'}>
              <span>{h.match > 1 ? `Match ${h.match} · ` : ''}Manche {h.round}</span>
              <b>{h.winner === 'draw' ? 'Égalité' : <>🏆 {nm(h.winner)}</>}</b>
              <small>{v === 'hang' && h.points != null ? `+${h.points} pts · ` : ''}{h.scores ? `${h.scores[p]} – ${h.scores[1 - p]}` : ''}{h.matchWon != null ? ` · match pour ${nm(h.matchWon)}` : ''}</small>
            </li>
          ))}</ol>
        </section>
      )}
      {other && <HeadToHead id={id} me={me} players={players} refresh={s.history?.length || 0} />}
    </div>
  );
}

function TTT({ s, p, busy, move }) {
  return (
    <div className="ttt" role="grid" aria-label="Plateau du morpion">
      {s.cells.map((c, i) => (
        <button key={i} className={'ttt-c' + (s.line?.includes(i) ? ' win' : '') + (s.variant === 'chaos' && !s.over && s.turn === c && s.order?.[c]?.length >= 3 && s.order[c][0] === i ? ' fading' : '')} disabled={busy || s.over || s.turn !== p || c != null} onClick={() => move({ cell: i })} aria-label={c == null ? `Case ${i + 1} libre` : c === 0 ? 'Croix' : 'Rond'}>
          {c === 0 && <svg viewBox="0 0 40 40" className="mk x"><path d="M10 10L30 30M30 10L10 30" /></svg>}
          {c === 1 && <svg viewBox="0 0 40 40" className="mk o"><circle cx="20" cy="20" r="11" /></svg>}
        </button>
      ))}
    </div>
  );
}

function C4({ s, p, busy, move }) {
  const can = !busy && !s.over && s.turn === p;
  return (
    <div className="c4" role="grid" aria-label="Plateau de Puissance 4">
      {Array.from({ length: C4W }, (_, c) => (
        <button key={c} className="c4-col" disabled={!can || s.cells[c] != null} onClick={() => move({ col: c })} aria-label={`Colonne ${c + 1}`}>
          {Array.from({ length: C4H }, (_, r) => {
            const i = r * C4W + c, x = s.cells[i];
            return <span key={r} className={'c4-h' + (x === 0 ? ' r' : x === 1 ? ' y' : '') + (s.line?.includes(i) ? ' win' : '') + (s.last === i ? ' drop' : '')} style={s.last === i ? { '--r': r + 1 } : undefined} />;
          })}
        </button>
      ))}
    </div>
  );
}

function Hang({ s, p, busy, move, nm }) {
  const [w, setW] = useState('');
  const [guess, setGuess] = useState('');
  const setter = s.setter === p;
  const lives = HANG_MAX - s.wrong;
  if (s.phase === 'word') {
    if (!setter) return <div className="turn-wait"><span className="typing"><i /><i /><i /></span><p>{nm(s.setter)} choisit un mot secret pour toi…</p></div>;
    return (
      <form className="turn-box fade" onSubmit={e => { e.preventDefault(); if (w.trim().length >= 3) move({ action: 'word', word: w.trim() }); }}>
        <p className="turn-k">C'est toi qui fais deviner</p>
        <h2 className="turn-h sm">Quel mot va-t-il falloir trouver ?</h2>
        <div className="write-row">
          <input className="field" maxLength={24} value={w} onChange={e => setW(e.target.value)} placeholder="Ex : parapluie" autoComplete="off" autoFocus />
          <button type="button" className="dice" onClick={() => setW(WORD_IDEAS[Math.floor(Math.random() * WORD_IDEAS.length)])}><Icon.dice /><span>Au hasard</span></button>
        </div>
        <p className="small">L'autre verra seulement le nombre de lettres. Il ou elle a 7 cœurs : chaque mauvaise lettre en coûte un.</p>
        <button className="btn full" disabled={busy || w.trim().length < 3}>Valider ce mot</button>
        <p className="lv-nv-label">Ou un mot tiré au sort dans une catégorie (la catégorie sera montrée à l'autre) :</p>
        <div className="board-opts">{Object.keys(HANG_CATS).map(c => <button type="button" key={c} className="chip" disabled={busy} onClick={() => move({ action: 'word', cat: c })}>{c}</button>)}</div>
      </form>
    );
  }
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  return (
    <div className="hang fade">
      {s.cat && <p className="small board-note">Catégorie : <b>{s.cat}</b></p>}
      <div className="hearts" aria-label={`${lives} cœurs restants`}>{Array.from({ length: HANG_MAX }, (_, k) => <span key={k} className={k < lives ? 'full' : 'lost'}><Icon.heart /></span>)}</div>
      <div className="mask" aria-label="Le mot à deviner">{[...(s.over && s.word ? s.word.toUpperCase() : s.mask)].map((ch, k) => <span key={k} className={ch === ' ' ? 'sp' : ch === '_' ? 'blank' : 'got'}>{ch === '_' ? '' : ch}</span>)}</div>
      {setter && s.word && !s.over && <p className="small" style={{ textAlign: 'center' }}>Ton mot : <b>{s.word}</b></p>}
      {!setter && !s.over && <>
        <div className="keys">{letters.map(L => {
          const used = s.guessed.includes(L), ok = used && s.mask.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(L);
          return <button key={L} className={'key' + (used ? (ok ? ' ok' : ' ko') : '')} disabled={busy || used} onClick={() => move({ letter: L })}>{L}</button>;
        })}</div>
        <form className="join" onSubmit={e => { e.preventDefault(); if (guess.trim().length >= 2) { move({ guess: guess.trim() }); setGuess(''); } }}>
          <input className="field" maxLength={24} value={guess} onChange={e => setGuess(e.target.value)} placeholder="Je pense que c'est…" autoComplete="off" />
          <button className="btn dark" disabled={busy || guess.trim().length < 2}>Proposer</button>
        </form>
        <p className="small" style={{ textAlign: 'center' }}>Un mot proposé faux coûte 2 cœurs. Trouvé : autant de points que de cœurs restants.</p>
        {!s.hint && lives > 1 && <button className="link" style={{ display: 'block', margin: '6px auto 0' }} disabled={busy} onClick={() => move({ action: 'hint' })}>💡 Indice : révéler une lettre (1 cœur)</button>}
      </>}
      {setter && !s.over && <p className="small" style={{ textAlign: 'center' }}>Lettres déjà proposées : {s.guessed.join(' ') || 'aucune'}</p>}
    </div>
  );
}

const RpsIcon = ({ k }) => k === 'pierre'
  ? <svg viewBox="0 0 48 48" className="rps-ic"><path d="M12 28c-2-6 1-13 8-15 5-2 11 0 14 4 4 5 3 13-2 17-5 3-12 3-16 0-2-2-3-4-4-6z" /></svg>
  : k === 'feuille'
    ? <svg viewBox="0 0 48 48" className="rps-ic"><rect x="12" y="8" width="24" height="32" rx="3" /><path d="M17 16h14M17 22h14M17 28h10" /></svg>
    : <svg viewBox="0 0 48 48" className="rps-ic"><circle cx="14" cy="33" r="5" /><circle cx="14" cy="15" r="5" /><path d="M18 30L38 12M18 18l20 18" /></svg>;

function Rps({ s, p, busy, move, nm }) {
  const tally = [0, 1].map(k => s.history.filter(h => h.w === k).length);
  const last = s.last;
  return (
    <div className="rps fade">
      <p className="small" style={{ textAlign: 'center', margin: '0 0 8px' }}>Premier à {s.target} points · {nm(0)} {tally[0]} – {tally[1]} {nm(1)}</p>
      {last && (
        <div className="rps-last" key={s.history.length}>
          <div><RpsIcon k={p === 0 ? last.a : last.b} /><small>Toi : {RPS_L[p === 0 ? last.a : last.b]}</small></div>
          <b>{last.w === 'draw' ? 'Égalité' : last.w === p ? 'Gagné !' : 'Perdu'}</b>
          <div><RpsIcon k={p === 0 ? last.b : last.a} /><small>{nm(1 - p)} : {RPS_L[p === 0 ? last.b : last.a]}</small></div>
        </div>
      )}
      {!s.done && (s.picks[p]
        ? <div className="turn-wait"><span className="typing"><i /><i /><i /></span><p>Tu as choisi {RPS_L[s.picks[p]]}. On attend {nm(1 - p)}…</p></div>
        : <div className="rps-pick">{RPS.map(k => <button key={k} className={'rps-b ' + k} disabled={busy} onClick={() => move({ pick: k })}><RpsIcon k={k} /><span>{RPS_L[k]}</span></button>)}</div>)}
    </div>
  );
}

function EndLink({ onEnd }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <button className={'link sm end-link' + (armed ? ' armed' : '')} style={{ display: 'block', margin: '18px auto 0' }} onClick={() => (armed ? onEnd() : setArmed(true))}>{armed ? 'Sûr ? Touche encore pour terminer' : 'Terminer la partie'}</button>;
}
