import { useRef, useState } from 'react';
import { MODES, pickQs } from '../../shared/content.js';
import { api, artOf, ART, normId, greet, useToast, Avatar, Icon } from '../lib.jsx';

// Écran principal : les jeux en cartes à faire glisser, comme une app de rencontre.
export default function Discover({ me, onOpen }) {
  const toast = useToast();
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const start = useRef(null);
  const n = MODES.length, m = MODES[i % n], next = MODES[(i + 1) % n];

  const move = d => { setDx(0); setI(x => (x + d + n) % n); };
  async function play(mode) {
    if (busy) return; setBusy(true);
    try { const d = await api('/games', { mode, qs: pickQs(mode) }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); }
    finally { setBusy(false); }
  }
  function join(e) {
    e.preventDefault();
    const id = normId(code);
    if (!id) return setCodeErr('Code invalide. Il ressemble à ND-7K3QP.');
    setCodeErr(''); onOpen(id);
  }

  const onDown = e => { if (e.target.closest('button')) return; start.current = e.clientX; setDrag(true); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = e => { if (start.current != null) setDx(e.clientX - start.current); };
  const onUp = () => {
    if (start.current == null) return; start.current = null; setDrag(false);
    if (dx > 90) { const id = m.id; setDx(600); setTimeout(() => { setDx(0); play(id); }, 220); } // à droite : on joue
    else if (dx < -90) { setDx(-600); setTimeout(() => move(1), 220); } // à gauche : jeu suivant
    else setDx(0);
  };
  const onKey = e => { if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); };

  return (
    <>
      <div className="hello"><Avatar id={me.id} name={me.prenom} /><div><span className="small">{greet()}</span><b>{me.prenom}, on joue à quoi ?</b></div></div>
      <div className="deck" tabIndex={0} onKeyDown={onKey} aria-label="Jeux : flèches pour changer, glisse à droite pour jouer" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <GameCard m={next} back />
        <GameCard m={m} style={{ transform: `translateX(${dx}px) rotate(${dx / 18}deg)` }} dragging={drag} stamp={dx} onPlay={() => play(m.id)} busy={busy} />
      </div>
      <div className="deckctl">
        <button className="round" onClick={() => move(-1)} aria-label="Jeu précédent"><Icon.prev /></button>
        <button className="round big" onClick={() => play(m.id)} aria-label={'Jouer à ' + m.t} disabled={busy}><Icon.heart /></button>
        <button className="round" onClick={() => move(1)} aria-label="Jeu suivant"><Icon.x /></button>
      </div>
      <div className="dots" aria-hidden="true">{MODES.map((x, k) => <i key={x.id} className={k === i % n ? 'on' : ''} />)}</div>
      <p className="small" style={{ textAlign: 'center' }}>Glisse à droite pour jouer, à gauche pour passer.</p>

      <h3 className="sect">Tous les jeux</h3>
      <div className="chips">{MODES.map((x, k) => (
        <button key={x.id} className="chip" onClick={() => setI(k)}><span style={{ background: artOf(x.id) }}>{x.m}</span>{x.t}</button>
      ))}</div>

      <h3 className="sect">Rejoindre avec un code</h3>
      <form className="join" onSubmit={join} noValidate>
        <label htmlFor="code" style={{ position: 'absolute', left: -9999 }}>Code de la partie</label>
        <input id="code" className="field" placeholder="ND-XXXXX" maxLength={20} value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoComplete="off" />
        <button className="btn">Rejoindre</button>
      </form>
      <p className="err">{codeErr}</p>
    </>
  );
}

function GameCard({ m, back, style, dragging, stamp = 0, onPlay, busy }) {
  const [a, b] = ART[m.id] || ART.sync;
  return (
    <article className={'gcard' + (back ? ' back' : '') + (dragging ? ' dragging' : '')} style={style} aria-hidden={back || undefined}>
      <div className="art" style={{ background: `radial-gradient(circle at 80% 15%, #ffffff40 0 18%, transparent 19%), radial-gradient(circle at 15% 70%, #ffffff26 0 26%, transparent 27%), linear-gradient(150deg, ${a}, ${b})` }} />
      <div className="mono">{m.m}</div>
      <div className="shade" />
      {!back && <span className="stamp" style={{ opacity: Math.min(1, Math.abs(stamp) / 90) }}>{stamp > 0 ? 'JOUER' : 'SUIVANT'}</span>}
      <div className="in">
        {m.hot && <span className="badge">Populaire</span>}
        <h2>{m.t}</h2>
        <p>{m.s}</p>
        {!back && <button className="btn full" onClick={onPlay} disabled={busy}>{busy ? 'Création…' : 'Lancer une partie'}</button>}
      </div>
    </article>
  );
}
