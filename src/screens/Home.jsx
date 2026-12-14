import { useEffect, useRef, useState } from 'react';
import { MODES, pickQs, isAdult } from '../../shared/content.js';
import AgeGate from '../components/AgeGate.jsx';
import InviteFlow, { InvitesInbox } from '../components/Invite.jsx';
import { api, ART, META, normId, greet, store, useToast, Icon, GameIcon, artOf } from '../lib.jsx';
import { MODE } from '../../shared/content.js';
import { track } from '../components/Social.jsx';

// Accueil du joueur : guide en 3 étapes, cartes de jeux à faire glisser, rejoindre avec un code.
export default function Home({ me, setMe, onOpen, goGames, goFind }) {
  const [recs, setRecs] = useState(null);
  useEffect(() => { api('/recommendations').then(d => { setRecs(d.recs); d.recs.forEach(r => track('rec_shown', r.mode)); }).catch(() => setRecs([])); }, []);
  // laboratoire A/B : variante attribuée par le serveur, exposition notée quand l'élément est réellement affiché
  const [exp, setExp] = useState({});
  useEffect(() => { api('/me/experiments').then(d => setExp(d.experiments || {})).catch(() => {}); }, []);
  const seenExp = useRef(new Set());
  const expose = k => { const e = exp[k]; if (e && !seenExp.current.has(e.id)) { seenExp.current.add(e.id); api('/me/experiments/seen', { id: e.id }).catch(() => {}); } };
  const [wk, setWk] = useState(null);
  const [disc, setDisc] = useState(null);
  useEffect(() => { api('/games/discover').then(d => setDisc(d.games)).catch(() => {}); }, []);
  useEffect(() => { api('/me/weekly').then(d => setWk(d.weekly)).catch(() => {}); }, []);
  useEffect(() => { expose('home_title'); if (wk) expose('weekly_pos'); if (recs?.length) expose('rec_label'); }, [exp, wk, recs]); // eslint-disable-line react-hooks/exhaustive-deps
  const [live, setLive] = useState(null);
  useEffect(() => { const f = () => api('/lobby').then(d => setLive(d.open.length)).catch(() => {}); f(); const t = setInterval(f, 15000); return () => clearInterval(t); }, []);
  const toast = useToast();
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [guide, setGuide] = useState(() => !store.get('nd-guide-closed', false));
  const start = useRef(null);
  const [gate, setGate] = useState(null);
  const [inviting, setInviting] = useState(false);
  const n = MODES.length, m = MODES[i % n], next = MODES[(i + 1) % n];

  const move = d => { setDx(0); setI(x => (x + d + n) % n); };
  async function play(mode, adultOk) {
    if (busy) return;
    if (isAdult(mode) && !me.adult && !adultOk) return setGate(mode);
    setBusy(true);
    try { const d = await api('/games', { mode, qs: pickQs(mode) }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); }
    finally { setBusy(false); }
  }
  function join(e) {
    e.preventDefault();
    const id = normId(code);
    if (!id) return setCodeErr('Ce code ne semble pas valide. Il ressemble à ND-7K3QP.');
    setCodeErr(''); onOpen(id);
  }
  const onDown = e => { if (e.target.closest('button')) return; start.current = e.clientX; setDrag(true); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = e => { if (start.current != null) setDx(e.clientX - start.current); };
  const onUp = () => {
    if (start.current == null) return; start.current = null; setDrag(false);
    if (dx > 90) { const id = m.id; setDx(600); setTimeout(() => { setDx(0); play(id); }, 220); }
    else if (dx < -90) { setDx(-600); setTimeout(() => move(1), 220); }
    else setDx(0);
  };

  return (
    <>
      <section className="hero-hello">
        <p className="eyebrow">{greet()}, {me.prenom}</p>
        <h1 className="h1">{exp.home_title?.text || 'On joue à quoi ?'}</h1>
        <p className="lead">Choisis un jeu, invite tes amis ou trouve des adversaires en ligne. À deux ou à plusieurs, chacun joue sur son téléphone.</p>
      </section>

      <InvitesInbox onOpen={onOpen} />
      {wk && exp.weekly_pos?.v !== 'B' && <Weekly w={wk} onPlay={() => play(wk.mode)} busy={busy} />}
      {recs?.length > 0 && (
        <section className="recs">
          <h2 className="sect">{exp.rec_label?.text || 'Pour toi'}</h2>
          <div className="rec-list">{recs.map(r => (
            <button key={r.mode} className="rec-item" onClick={() => { track('rec_click', r.mode); play(r.mode); }}>
              <span className="mini-ic" style={{ background: artOf(r.mode) }}><GameIcon mode={r.mode} /></span>
              <span><b>{MODE[r.mode]?.t}</b><small>{r.why}</small></span>
            </button>
          ))}</div>
        </section>
      )}
      {disc?.filter(x => !recs?.some(r => r.mode === x.mode)).length > 0 && (
        <section className="recs discover">
          <h2 className="sect">À découvrir</h2>
          <div className="rec-list">{disc.filter(x => MODE[x.mode] && !recs?.some(r => r.mode === x.mode)).map(x => (
            <button key={x.mode} className="rec-item" onClick={() => { track('rec_click', x.mode); play(x.mode); }}>
              <span className="mini-ic" style={{ background: artOf(x.mode) }}><GameIcon mode={x.mode} /></span>
              <span><b>{MODE[x.mode].t}{x.isNew && <em className="new-badge">Nouveau</em>}</b><small>{META[x.mode]?.cat || ''}{x.isNew ? ' · sois le premier à l\'essayer' : ' · encore peu connu'}</small></span>
            </button>
          ))}</div>
        </section>
      )}
      {wk && exp.weekly_pos?.v === 'B' && <Weekly w={wk} onPlay={() => play(wk.mode)} busy={busy} />}
      <section className="invite-cta">
        <div><h2 className="h3">Inviter quelqu'un à jouer</h2><p>Par son pseudo ou par un lien. Tu choisis le jeu, ou vous le choisissez ensemble.</p></div>
        <button className="btn light" onClick={() => setInviting(true)}><Icon.users />Inviter à jouer</button>
      </section>
      <button className="find-cta" onClick={goFind}>
        <span className="fc-ic"><Icon.users /></span>
        <span className="fc-txt"><b>Trouver un partenaire</b><span>{live ? `${live} partie${live > 1 ? 's' : ''} en attente d'un joueur` : 'Joue maintenant avec quelqu\'un en ligne'}</span></span>
        {live > 0 && <span className="live-dot" aria-hidden="true" />}<Icon.chev />
      </button>
      {inviting && <InviteFlow me={me} setMe={setMe} onClose={() => setInviting(false)} onOpen={onOpen} />}

      {guide && (
        <section className="guide card" aria-label="Comment ça marche">
          <div className="guide-head"><h2 className="h3">Comment ça marche</h2><button className="link sm" onClick={() => { setGuide(false); store.set('nd-guide-closed', true); }}>Masquer</button></div>
          <ol className="steps">
            <li><span>1</span><div><b>Choisis un jeu</b><p>Glisse la carte vers la droite, ou parcours la liste complète.</p></div></li>
            <li><span>2</span><div><b>Invite qui tu veux</b><p>Envoie le lien ou le code : chacun entre directement dans la partie.</p></div></li>
            <li><span>3</span><div><b>Jouez et découvrez</b><p>Chacun répond en secret, puis vous comparez vos réponses et votre score.</p></div></li>
          </ol>
        </section>
      )}

      <div className="home-grid">
        <section aria-label="Jeu à la une">
          <div className="deck" tabIndex={0} onKeyDown={e => { if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); }} aria-label="Jeux : flèches pour changer, glisse à droite pour jouer" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <GameCard m={next} back />
            <GameCard m={m} style={{ transform: `translateX(${dx}px) rotate(${dx / 18}deg)` }} dragging={drag} stamp={dx} onPlay={() => play(m.id)} busy={busy} />
          </div>
          <div className="deckctl">
            <button className="round" onClick={() => move(-1)} aria-label="Jeu précédent"><Icon.prev /></button>
            <button className="round big" onClick={() => play(m.id)} aria-label={'Jouer à ' + m.t} disabled={busy}><Icon.play /></button>
            <button className="round" onClick={() => move(1)} aria-label="Jeu suivant"><Icon.x /></button>
          </div>
          <p className="hint">Glisse à droite pour jouer, à gauche pour passer</p>
        </section>

        {gate && <AgeGate onCancel={() => setGate(null)} onDone={u => { setMe(u); const g = gate; setGate(null); setTimeout(() => play(g, true), 0); }} />}
        <aside className="home-side">
          <div className="card">
            <h2 className="h3">Tu as reçu un code ?</h2>
            <p className="muted">Entre le code reçu pour rejoindre la partie.</p>
            <form className="join" onSubmit={join} noValidate>
              <label htmlFor="code" className="sr">Code de la partie</label>
              <input id="code" className="field" placeholder="ND-XXXXX" maxLength={20} value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoComplete="off" />
              <button className="btn">Rejoindre</button>
            </form>
            {codeErr && <p className="err">{codeErr}</p>}
          </div>
          <button className="card browse" onClick={goGames}>
            <span className="browse-ic"><Icon.grid /></span>
            <span><b>Voir les {MODES.length} jeux</b><span className="muted">Fidélité, complicité, soirée, souvenirs…</span></span>
            <Icon.chev />
          </button>
        </aside>
      </div>
    </>
  );
}

export function GameCard({ m, back, style, dragging, stamp = 0, onPlay, busy }) {
  const [a, b] = ART[m.id] || ART.sync;
  const meta = META[m.id];
  return (
    <article className={'gcard' + (back ? ' back' : '') + (dragging ? ' dragging' : '')} style={style} aria-hidden={back || undefined}>
      <div className="art" style={{ background: `radial-gradient(circle at 82% 14%, #ffffff40 0 17%, transparent 18%), radial-gradient(circle at 12% 72%, #ffffff22 0 25%, transparent 26%), linear-gradient(150deg, ${a}, ${b})` }} />
      <GameIcon mode={m.id} className="card-ic" />
      <div className="shade" />
      {!back && <span className="stamp" style={{ opacity: Math.min(1, Math.abs(stamp) / 90) }}>{stamp > 0 ? 'JOUER' : 'SUIVANT'}</span>}
      <div className="in">
        <div className="pills"><span className="pill glass">{meta.cat}</span>{m.trend && <span className="pill glass">Tendance</span>}<span className="pill glass">{meta.q} questions</span><span className="pill glass">{meta.min} min</span></div>
        <h2>{m.t}</h2>
        <p>{m.s}</p>
        {!back && <button className="btn full light" onClick={onPlay} disabled={busy}>{busy ? 'Création de la partie…' : 'Lancer une partie'}</button>}
      </div>
    </article>
  );
}

/* Défi de la semaine : un jeu imposé et un objectif, le même pour tout le monde, renouvelé chaque lundi */
function Weekly({ w, onPlay, busy }) {
  const pct = Math.round(100 * w.got / w.n), left = Math.max(0, Math.ceil((w.ends - Date.now()) / 86400000));
  return (
    <section className={'card weekly' + (w.done ? ' done' : '')}>
      <span className="mini-ic" style={{ background: artOf(w.mode) }}><GameIcon mode={w.mode} /></span>
      <div className="weekly-body">
        <p className="eyebrow">Défi de la semaine{w.total > 0 ? ` · ${w.total} réussi${w.total > 1 ? 's' : ''}` : ''}</p>
        <h2 className="h3">{w.t}</h2>
        <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
        <small className="muted">{w.done ? '🏆 Défi relevé ! Un nouveau défi arrive lundi.' : `${w.got} / ${w.n} · encore ${left} jour${left > 1 ? 's' : ''}`}</small>
      </div>
      {!w.done && <button className="btn sm" disabled={busy} onClick={onPlay}>Jouer</button>}
    </section>
  );
}
