import { useCallback, useEffect, useRef, useState } from 'react';
import { MODE, MODES, range, itemOf, pickQs, labelOf as labelRaw, compute, titleFor, isAdult, isDuel, canCustom, twoOnly, seatsOf } from '../../shared/content.js';
import { api, store, burst, useToast, Avatar, Icon, copyText, artOf, META, GameIcon } from '../lib.jsx';
import { PseudoField } from '../components/Invite.jsx';
import Rules from '../components/Rules.jsx';
import Q25 from './Q25.jsx';
import Duel from './Duel.jsx';
import Board from './Board.jsx';
import AgeGate from '../components/AgeGate.jsx';
import { Seats } from './Find.jsx';
import { PhotoPicker, Photo } from '../components/Photo.jsx';

// Une partie en direct : salle d'attente, questions, révélation, résultats.
export default function GameRoom({ id, me, setMe, onExit, onOpen, bell }) {
  const toast = useToast();
  const [view, setView] = useState(null); // { game, players, analysis, ai, mail }
  const [err, setErr] = useState('');
  const [online, setOnline] = useState(true);
  const [idx, setIdxState] = useState(() => store.get('nd-v-' + id, 0));
  const [pending, setPending] = useState({}); // réponses envoyées pas encore confirmées
  const [temp, setTemp] = useState(null);
  const [text, setText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [needAdult, setNeedAdult] = useState(false);
  const [joinKey, setJoinKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [chooseGate, setChooseGate] = useState(null); // jeu 18+ choisi avant confirmation d'âge
  const ver = useRef(0); // version de la partie déjà affichée
  const cheered = useRef('');
  const exitRef = useRef(onExit); exitRef.current = onExit;
  const fast = useRef(false);
  const finished = useRef(false); // partie terminée : on rafraîchit moins souvent // 25 questions : rafraîchissement plus rapide, comme une messagerie

  const setIdx = v => { setIdxState(v); store.set('nd-v-' + id, v); window.scrollTo(0, 0); };
  const apply = useCallback(d => {
    if (!d.member || d.same) return;
    ver.current = d.game.updatedAt || 0;
    fast.current = MODE[d.game.mode]?.k === 'q25' || MODE[d.game.mode]?.k === 'board' || isDuel(d.game);
    finished.current = d.game.status === 'done' && !d.game.nextId;
    setView(d);
    setPending(p => { const mine = d.players.find(x => x.id === me.id); const q = { ...p }; for (const k of Object.keys(q)) if (mine?.answered.includes(+k)) delete q[k]; return q; });
  }, [me.id]);

  // entrer dans la partie, puis suivre en direct
  useEffect(() => {
    let stop = false, t;
    api('/notifications/read', { gameId: id }).catch(() => {}); // ouvrir la partie = ses notifications sont lues
    api(`/games/${id}/join`, {}).then(apply).catch(x => { if (x.code === 'adult_required') setNeedAdult(true); else setErr({ msg: x.message, code: x.code }); });
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        try { apply(await api(`/games/${id}?v=${ver.current}`)); setOnline(true); }
        catch (x) { setOnline(false); if (x.status === 401) return exitRef.current(); }
      }
      t = setTimeout(tick, finished.current ? 5000 : fast.current ? 900 : 1500);
    };
    t = setTimeout(tick, 1500);
    return () => { stop = true; clearTimeout(t); };
  }, [id, apply, joinKey]);

  if (needAdult) return (
    <div className="room"><Top title="Jeu 18+" sub={id} onBack={onExit} />
      <AgeGate onCancel={onExit} onDone={u => { setMe?.(u); setNeedAdult(false); setJoinKey(k => k + 1); }} />
    </div>
  );

  if (err) {
    const E = {
      finished: ['done', Icon.check, 'Cette partie est terminée', 'Elle a déjà été jouée jusqu\'au bout : on ne peut plus la rejoindre. Lance une nouvelle partie pour jouer à ton tour.'],
      full: ['wait', Icon.users, 'Cette partie est complète', 'Toutes les places sont prises. Demande une nouvelle invitation, ou trouve un autre partenaire en ligne.'],
      started: ['wait', Icon.clock, 'La partie a déjà commencé', 'Les joueurs ont commencé sans toi. Demande-leur une nouvelle partie, ou trouve un autre partenaire en ligne.'],
    }[err.code] || ['bad', Icon.x, 'Impossible d\'ouvrir cette partie', err.msg + ' Vérifie le code (' + id + ') ou demande un nouveau lien.'];
    const [tone, Ic, title, text] = E;
    return (
      <div className="room"><Top title="Partie" sub={id} onBack={onExit} />
        <div className={'empty card fade state-' + tone}>
          <span className="empty-ic"><Ic /></span>
          <h2 className="h3">{title}</h2>
          <p className="muted">{text}</p>
          <div className="row"><button className="btn" onClick={onExit}>Retour à l'accueil</button></div>
        </div>
      </div>
    );
  }
  if (!view) return <div className="room"><Top title="Chargement…" sub={id} onBack={onExit} /><p className="pulse" style={{ textAlign: 'center', marginTop: 60 }}>Connexion à la partie…</p></div>;

  const { game: G, players } = view;
  const m = MODE[G.mode], N = G.qs.length;
  const has = (p, i) => p.answered.includes(i) || (p.id === me.id && pending[i] !== undefined);
  const valOf = (p, i) => (p.id === me.id && pending[i] !== undefined ? pending[i] : p.ans?.[i]);
  const label = (i, v) => labelRaw(G, players, i, v);
  const targetOf = pid => { const k = players.findIndex(p => p.id === pid); return players.length > 1 ? players[(k + 1) % players.length] : null; };
  const mine = players.find(p => p.id === me.id) || { answered: [], ans: {} };

  async function answer(value) {
    const i = idx;
    setPending(p => ({ ...p, [i]: value })); setTemp(null); setText(''); // affiché tout de suite
    try { apply(await api(`/games/${id}/answer`, { i, value })); }
    catch (x) { if (x.status !== 409) setPending(p => { const q = { ...p }; delete q[i]; return q; }); toast(x.message, false); }
  }

  async function sendPhoto(data, caption) {
    const i = idx; setSending(true);
    setPending(p => ({ ...p, [i]: { media: 'pending', caption } }));
    try { apply(await api(`/games/${id}/photo`, { i, data, caption })); }
    catch (x) { setPending(p => { const q = { ...p }; delete q[i]; return q; }); toast(x.message, false); }
    setSending(false);
  }

  const top = <>
    <Top title={m.t} sub={G.id} onBack={onExit} online={online} onRules={() => setShowRules(true)} bell={bell} />
    {showRules && <Rules mode={G.mode} onClose={() => setShowRules(false)} />}
  </>;

  /* ----- salle d'attente ----- */
  async function choose(mode, adultOk) {
    if (isAdult(mode) && !me.adult && !adultOk) return setChooseGate(mode);
    try { apply(await api(`/games/${id}/choose`, { mode })); toast('Jeu choisi : ' + MODE[mode].t); } catch (x) { toast(x.message, false); }
  }
  if (G.status === 'lobby') return (
    <div className="room">{top}
      <Lobby G={G} players={players} me={me} mail={view.mail} onChoose={choose} onSettings={async body => { try { apply(await api(`/games/${id}/settings`, body)); } catch (x) { toast(x.message, false); } }} onStart={async () => { try { apply(await api(`/games/${id}/start`, {})); } catch (x) { toast(x.message, false); } }} />
      {chooseGate && <AgeGate onCancel={() => setChooseGate(null)} onDone={u => { setMe?.(u); const g = chooseGate; setChooseGate(null); setTimeout(() => choose(g, true), 0); }} />}
    </div>
  );

  /* ----- 25 questions ----- */
  if (m.k === 'q25') return <Q25 id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />;

  /* ----- à tour de rôle : action ou vérité, défi photo, questions libres ou écrites par vous ----- */
  if (m.k === 'board') return <Board id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />;
  if (isDuel(G) && view.duel) return <Duel id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />;

  /* ----- résultats ----- */
  if (idx >= N) return (
    <div className="room">{top}
      <Results G={G} players={players} view={view} me={me} has={has} valOf={valOf} label={label} aiBusy={aiBusy} aiErr={aiErr}
        onAI={async () => { setAiBusy(true); setAiErr(''); try { const d = await api(`/games/${id}/analyze`, {}); setView(v => ({ ...v, analysis: d.analysis })); } catch (x) { setAiErr(x.message); } setAiBusy(false); }}
        onMail={async () => { try { const d = await api(`/games/${id}/email-results`, {}); toast(d.sent ? 'Résultats envoyés par email' : 'Personne n\'a encore confirmé son email', !!d.sent); } catch (x) { toast(x.message, false); } }}
        onReplay={async () => { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }}
        onSolo={async () => { try { const d = await api('/games', { mode: G.mode, qs: pickQs(G.mode) }); onOpen(d.game.id); } catch (x) { toast(x.message, false); } }}
        onExit={onExit} />
    </div>
  );

  /* ----- question ----- */
  const i = idx, it = itemOf(G, i);
  const progress = <div className="progress" aria-label={`Question ${i + 1} sur ${N}`}><i style={{ width: (i / N * 100) + '%' }} /></div>;
  // série d'accords d'affilée jusqu'à la question en cours
  let streak = 0;
  if (m.k !== 'text' && m.sc !== 'quiz' && m.sc !== 'fid' && players.length > 1) for (let k = i - (players.every(p => has(p, i)) ? 0 : 1); k >= 0; k--) {
    const vs = players.map(p => valOf(p, k)); if (vs.some(x => x == null)) break;
    const a = vs.map(x => (m.k === 'know' ? x.s : x)); if (a.every(x => x === a[0])) streak++; else break;
  }
  const qcard = <div className="qcard fade" key={'q' + i}><span className="tag">{it.tag || `Question ${i + 1} / ${N}`}</span>{streak >= 2 && <span className="streak"><Icon.flame />{streak} accords d'affilée</span>}<h2>{it.q}</h2>
    {m.timer && !has(mine, i) && <div className="timer" aria-hidden="true"><i style={{ animationDuration: m.timer + 's' }} /></div>}</div>;
  const waiting = <People players={players} me={me} done={p => has(p, i)} />;

  if (!has(mine, i)) {
    let body;
    if (m.k === 'photo') body = <PhotoPicker key={'p' + i} busy={sending} onSend={sendPhoto} />;
    else if (m.k === 'text') body = (
      <form onSubmit={e => { e.preventDefault(); if (text.trim()) answer(text.trim().slice(0, 600)); }}>
        <label className="lbl" htmlFor="txt">Ta réponse</label>
        <textarea id="txt" className="field" maxLength={600} placeholder="Écris ta réponse…" value={text} onChange={e => setText(e.target.value)} />
        <button className="btn full" style={{ marginTop: 12 }} disabled={!text.trim()}>Envoyer ma réponse</button>
      </form>
    );
    else if (m.k === 'know') {
      const tg = targetOf(me.id);
      body = <>
        <p className="lbl">Pour toi</p>
        <div className="opts">{it.o.map((o, k) => <button key={k} className={'opt' + (temp?.s === k ? ' sel' : '')} onClick={() => setTemp({ s: k })}>{o}</button>)}</div>
        {temp && <><p className="lbl" style={{ marginTop: 18 }}>Et {tg ? tg.name : 'l\'autre'}, à ton avis ?</p>
          <div className="opts fade">{it.o.map((o, k) => <button key={k} className="opt" onClick={() => answer({ s: temp.s, g: k })}>{o}</button>)}</div></>}
      </>;
    } else {
      const opts = m.k === 'who' ? players.map(p => ({ v: p.id, t: p.name })) : it.o.map((t, k) => ({ v: k, t }));
      body = <div className="opts">{opts.map(o => <button key={o.v} className="opt" onClick={() => answer(o.v)}>{o.t}</button>)}</div>;
    }
    return <div className="room">{top}{progress}{i === 0 && <HowTo mode={G.mode} />}{qcard}{body}{waiting}</div>;
  }

  const all = players.length > 1 && players.every(p => has(p, i));
  if (!all) return (
    <div className="room">{top}{progress}{qcard}
      <div className="card"><span className="small">Ta réponse</span><p style={{ margin: '4px 0 0', fontWeight: 800 }}>{label(i, valOf(mine, i))}</p></div>
      {players.length < 2 ? <p className="small" style={{ marginTop: 16 }}>En attente d'un autre joueur. Partage le code {G.id}.</p> : waiting}
      <SkipButton onSkip={() => setIdx(i + 1)} />
    </div>
  );
  if (players.some(p => p.id !== me.id && p.ans?.[i] == null)) return <div className="room">{top}{progress}<p className="pulse" style={{ textAlign: 'center', marginTop: 50 }}>Révélation des réponses…</p></div>;

  return (
    <div className="room">{top}{progress}{qcard}
      <Suspense3 k={G.id + i}>
        <Reveal G={G} m={m} i={i} it={it} players={players} valOf={valOf} label={label} targetOf={targetOf} cheered={cheered} me={me} />
        <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={() => setIdx(i + 1)}>{i + 1 < N ? 'Question suivante' : 'Voir les résultats'}</button></div>
      </Suspense3>
    </div>
  );
}

// Avant de dévoiler les réponses : 3, 2, 1… (une seule fois par question)
const revealed = new Set();
function Suspense3({ k, children }) {
  const [n, setN] = useState(() => (revealed.has(k) ? 0 : 3));
  useEffect(() => {
    if (n <= 0) { revealed.add(k); return; }
    const t = setTimeout(() => setN(x => x - 1), 380);
    return () => clearTimeout(t);
  }, [n, k]);
  if (n > 0) return <div className="count3" aria-live="polite"><span key={n}>{n}</span><p>On découvre vos réponses…</p></div>;
  return children;
}

// Les règles en bref, au début de la partie
function HowTo({ mode }) {
  const [open, setOpen] = useState(true);
  const rules = (META[mode]?.rules || []).slice(0, 3);
  if (!rules.length) return null;
  return (
    <div className={'howto' + (open ? '' : ' closed')}>
      <button type="button" className="howto-t" aria-expanded={open} onClick={() => setOpen(o => !o)}><Icon.book />Comment on joue<span>{open ? 'Masquer' : 'Voir'}</span></button>
      {open && <ol>{rules.map((r, k) => <li key={k}>{r}</li>)}</ol>}
    </div>
  );
}

function Top({ title, sub, onBack, online = true, onRules, bell }) {
  return (
    <header className="room-top">
      <button className="back" onClick={onBack} aria-label="Retour"><Icon.back /></button>
      <div className="t">{title}<small>{sub}</small></div>
      {!online && <span className="live bad"><i />Hors ligne</span>}
      {onRules && <button className="btn ghost sm" onClick={onRules} aria-label="Règles du jeu"><Icon.book /><span className="hide-xs">Règles</span></button>}
      {bell}
    </header>
  );
}

function People({ players, me, done }) {
  return (
    <div className="people">{players.map(p => (
      <div key={p.id} className="person"><span className="av-wrap"><Avatar id={p.id} name={p.name} />{p.online && <i className="dot-on" title="En ligne" />}</span>{p.name}{p.id === me.id ? ' (toi)' : ''}
        <span className={'st ' + (done(p) ? 'ok' : 'pulse')}>{done(p) ? 'a répondu' : 'réfléchit…'}</span></div>
    ))}</div>
  );
}

function Lobby({ G, players, me, mail, onStart, onChoose, onSettings }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const link = `${location.origin}/?game=${G.id}`;
  const msg = `Je t'invite à jouer à « ${MODE[G.mode].t} » avec moi sur Nous deux.\nCode de la partie : ${G.id}\nOuvre ce lien, tu entreras directement dans la partie : ${link}`;
  const host = G.host === me.id;
  const open = MODE[G.mode].k === 'open';
  const max = seatsOf(G);
  const [who, setWho] = useState(null);
  async function inviteUser() {
    if (!who) return;
    try { await api(`/games/${G.id}/invite-user`, { pseudo: who.pseudo }); toast(`Invitation envoyée à ${who.prenom}`); setWho(null); } catch (x) { toast(x.message, false); }
  }
  const picker = open && (
    <section className="card picker">
      <h2 className="h3">Choisissez le jeu</h2>
      <p className="muted">{players.length > 1 ? 'Le premier qui choisit décide : discutez-en si besoin !' : 'Tu peux choisir maintenant, ou attendre ton invité(e) pour choisir ensemble.'}</p>
      <div className="mini-games">{MODES.filter(m => !(twoOnly(m.id) && players.length > 2)).map(m => (
        <button key={m.id} className="mini" onClick={() => onChoose(m.id)}>
          <span className="mini-ic" style={{ background: artOf(m.id) }}><GameIcon mode={m.id} /></span>
          <span><b>{m.t}</b><small>{META[m.id].cat}{m.adult ? ' · 18+' : ''}</small></span>
        </button>
      ))}</div>
    </section>
  );
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: 'Nous deux', text: msg }); return; } catch { /* annulé */ } }
    toast(await copyText(msg) ? 'Invitation copiée : colle-la dans WhatsApp, SMS…' : 'Copie impossible, sélectionne le texte', true);
  }
  async function copyLink() { toast(await copyText(link) ? 'Lien copié : envoie-le à ton amour' : 'Copie impossible', true); }
  if (!host) return (
    <div style={{ textAlign: 'center' }} className="fade">
      <div className="match"><div className="pair">{players.slice(0, 3).map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</div></div>
      <h1 className="title">Tu as rejoint la partie de {G.hostName}</h1>
      <p className="muted">« {open ? 'Jeu à choisir' : MODE[G.mode].t} » · code {G.id} · {players.length}/{seatsOf(G)} joueurs</p>
      {picker}
      {!open && <div className="card" style={{ marginTop: 18 }}><p className="pulse" style={{ fontWeight: 800 }}>{G.hostName} va lancer la partie…</p><p className="muted" style={{ marginTop: 6 }}>Pendant ce temps, lis les règles avec le bouton en haut à droite.</p></div>}
    </div>
  );
  async function invite(e) {
    e.preventDefault(); if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast('Écris un email valide', false);
    setSending(true);
    try { await api(`/games/${G.id}/invite`, { email: email.trim() }); toast('Invitation envoyée à ' + email.trim()); setEmail(''); } catch (x) { toast(x.message, false); }
    setSending(false);
  }
  return (
    <div style={{ textAlign: 'center' }} className="fade">
      <h1 className="title">Ta partie est prête</h1>
      <div className="code">{G.id}</div>
      <section className="room-settings card">
        <div className="rs-row">
          <div className="rs-txt"><b>Places</b><span>{players.length}/{max} joueurs{players.length >= max ? ' · complet' : ''}</span></div>
          {twoOnly(G.mode) || open ? <span className="small">{twoOnly(G.mode) ? 'Se joue à 2' : ''}</span>
            : <Seats value={max} min={Math.max(2, players.length)} onChange={v => onSettings({ maxPlayers: v })} />}
        </div>
        {canCustom(G.mode) && (
          <div className="rs-row">
            <div className="rs-txt"><b>Les questions</b><span>{G.custom ? 'Chacun son tour, vous écrivez vos propres questions' : 'Tirées au hasard, jamais les mêmes'}</span></div>
            <div className="seg mini-seg" role="group" aria-label="Les questions">
              <button type="button" aria-pressed={!G.custom} onClick={() => onSettings({ custom: false })}>Au hasard</button>
              <button type="button" aria-pressed={!!G.custom} onClick={() => onSettings({ custom: true })}>On les écrit</button>
            </div>
          </div>
        )}
        <label className="rs-row switch-row">
          <div className="rs-txt"><b>Trouver un partenaire</b><span>{G.isPublic ? 'Visible par les joueurs en ligne sur Nous Deux' : 'Privée : seulement sur invitation'}</span></div>
          <input type="checkbox" className="toggle" checked={!!G.isPublic} onChange={e => onSettings({ public: e.target.checked })} />
        </label>
      </section>
      <ol className="steps compact">
        <li className={players.length > 1 ? 'ok' : 'now'}><span>1</span><div><b>Invite ton amour</b><p>En ouvrant le lien, il ou elle entre directement dans la partie.</p></div></li>
        <li className={players.length > 1 ? 'now' : ''}><span>2</span><div><b>Attends son arrivée</b><p>Son prénom s'affiche ici dès qu'il ou elle a rejoint.</p></div></li>
        <li><span>3</span><div><b>Lancez la partie</b><p>{MODE[G.mode].k === 'q25' ? 'Tu choisis un mot secret, l\'autre a 25 questions pour le trouver.' : 'Répondez chacun en secret, les réponses se dévoilent ensemble.'}</p></div></li>
      </ol>
      <div className="invite-actions">
        <button className="btn" onClick={copyLink}><Icon.link />Copier le lien</button>
        <button className="btn ghost" onClick={share}>Partager l'invitation</button>
      </div>
      <div className="linkbox"><span>{link}</span></div>
      <div className="invite-pseudo">
        <p className="lbl" style={{ textAlign: 'left' }}>Ou invite un joueur de Nous deux par son pseudo</p>
        <div className="join" style={{ marginTop: 0 }}><PseudoField value={who} onPick={setWho} /><button className="btn dark" disabled={!who} onClick={inviteUser}>Inviter</button></div>
      </div>
      {picker}
      {mail && <form className="join" style={{ marginTop: 12 }} onSubmit={invite} noValidate>
        <label htmlFor="inv" style={{ position: 'absolute', left: -9999 }}>Email de la personne à inviter</label>
        <input id="inv" className="field" type="email" placeholder="Ou par email : son adresse" value={email} onChange={e => setEmail(e.target.value)} maxLength={200} />
        <button className="btn dark" disabled={sending}>{sending ? '…' : 'Envoyer'}</button>
      </form>}
      <textarea className="invite" readOnly value={msg} aria-label="Message d'invitation" style={{ marginTop: 12 }} />
      <div className="people" style={{ textAlign: 'left' }}>
        {players.map(p => <div key={p.id} className="person"><Avatar id={p.id} name={p.name} />{p.name}{p.id === G.host ? ' · crée la partie' : ''}<span className="st ok">connecté(e)</span></div>)}
        {players.length < max && <div className="person pulse" style={{ color: 'var(--mute)' }}>{G.isPublic ? 'Recherche d\'un partenaire en ligne…' : 'En attente de ton invité(e)…'} ({players.length}/{max})</div>}
      </div>
      {host ? <button className="btn full" disabled={players.length < 2 || open} onClick={onStart}>{open ? 'Choisissez d\'abord le jeu' : players.length < 2 ? (G.isPublic ? 'En attente d\'un partenaire…' : 'En attente de ton invité(e)…') : 'Lancer la partie'}</button>
        : <p className="pulse" style={{ fontWeight: 800 }}>{G.hostName} va lancer la partie…</p>}
    </div>
  );
}

function Reveal({ G, m, i, it, players, valOf, label, targetOf, cheered, me }) {
  const vals = players.map(p => valOf(p, i));
  if (m.k === 'photo') return (
    <div className="photo-grid fade">{players.map(p => { const v = valOf(p, i); return (
      <div key={p.id}><small className="who-label">{p.name}</small>{v ? <Photo mid={v.media} caption={v.caption} own={p.id === me.id} name={p.name} /> : <div className="photo-box pending">Pas de photo</div>}</div>
    ); })}</div>
  );
  let verdict = '', color = 'var(--ink)', same = false;
  if (m.k === 'know') {
    return <div className="card fade"><div className="answers">{players.map(p => {
      const tg = targetOf(p.id), a = valOf(p, i), tv = tg && valOf(tg, i), ok = tv && a.g === tv.s;
      return <div key={p.id}><small>{p.name}</small>{it.o[a.s]}<br /><span className="small">A deviné pour {tg?.name} : {it.o[a.g]} — <b style={{ color: ok ? 'var(--leaf)' : 'var(--rose)' }}>{ok ? 'juste' : 'raté'}</b></span></div>;
    })}</div></div>;
  }
  if (m.sc === 'quiz') verdict = 'Bonne réponse : ' + it.o[it.ok];
  else if (m.sc === 'fid') { const mn = Math.min(...vals.map(v => it.p[v])); verdict = mn >= 3 ? 'Réponses très fidèles' : mn >= 2 ? 'Plutôt rassurant' : 'À en parler ensemble'; color = mn >= 2 ? 'var(--leaf)' : 'var(--rose)'; }
  else if (m.sc === 'same') { const n = vals.map(v => String(v).toLowerCase().replace(/[^a-z0-9à-ÿ]/g, '')); same = n.every(x => x && x === n[0]); verdict = same ? 'Même chanson\u00a0!' : 'Chacun sa chanson'; }
  else if (m.k !== 'text') { same = vals.every(v => v === vals[0]); verdict = same ? "C'est un match\u00a0!" : 'Pas pareil'; color = same ? 'var(--rose)' : 'var(--mute)'; }
  if (same && cheered.current !== G.id + i) { cheered.current = G.id + i; setTimeout(() => burst(40), 50); try { navigator.vibrate?.([30, 40, 30]); } catch { /* ignore */ } }
  return (
    <div className="card fade">
      {same && <div className="match"><div className="pair">{players.slice(0, 3).map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</div></div>}
      {verdict && <p className="verdict" style={{ color, textAlign: same ? 'center' : 'left' }}>{verdict}</p>}
      <div className="answers">{players.map(p => {
        const v = valOf(p, i);
        return <div key={p.id}><small>{p.name}</small>{label(i, v)}{m.sc === 'quiz' && <> — <b style={{ color: v === it.ok ? 'var(--leaf)' : 'var(--rose)' }}>{v === it.ok ? 'juste' : 'faux'}</b></>}</div>;
      })}</div>
      {m.k === 'text' && <p className="small" style={{ margin: '10px 0 0' }}>Prenez un moment pour réagir à vos réponses.</p>}
    </div>
  );
}

function Results({ G, players, view, has, valOf, label, aiBusy, aiErr, onAI, onMail, onReplay, onSolo, onExit }) {
  const m = MODE[G.mode], N = G.qs.length, r = compute(G, players);
  const d = view.analysis?.data;
  const head = r.headline != null ? r.headline : d ? d.score : null;
  const bars = r.per.length ? r.per : r.pairs.map(p => ({ n: `${p.a} et ${p.b}`, v: p.pct }));
  const fired = useRef(false);
  useEffect(() => { if (!fired.current && head != null && head >= 50) { fired.current = true; burst(70); } }, [head]);
  return (
    <div className="fade">
      <div style={{ textAlign: 'center' }}>
        <div className="match"><div className="pair">{players.slice(0, 3).map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</div></div>
        {head != null && <><div className="ring" style={{ '--p': head }}><span>{head}%</span></div><p className="small" style={{ margin: 0 }}>{r.headline != null ? r.label : 'score de la relation'}</p></>}
        <h1 className="title" style={{ marginTop: 10 }}>{titleFor(m, head)}</h1>
        {G.status !== 'done' && <p className="small pulse">Certaines réponses manquent encore : les résultats se mettent à jour en direct.</p>}
      </div>
      {m.plan && <div className="card plan"><h3 className="h3">Votre date night</h3><ul>{range(N).map(i => {
        const vs = players.map(p => valOf(p, i)).filter(v => v != null), same = vs.length === players.length && vs.every(v => v === vs[0]);
        return <li key={i} className={same ? 'ok' : ''}><span>{itemOf(G, i).q.replace(' ?', '')}</span><b>{same ? label(i, vs[0]) : vs.length ? 'À décider : ' + [...new Set(vs)].map(v => label(i, v)).join(' ou ') : '…'}</b></li>;
      })}</ul></div>}
      {bars.length > 0 && (m.k !== 'text' || m.sc === 'same') && <div className="card"><div className="bars">{bars.map(x => <div key={x.n}><span>{x.n}</span><i><b style={{ width: x.v + '%' }} /></i><span>{x.v}%</span></div>)}</div></div>}
      {d ? (
        <div className="ai">
          <h3>{d.titre || 'Analyse de la relation'}</h3><p>{d.resume}</p>
          {d.forces?.length > 0 && <><b>Vos forces</b><ul>{d.forces.map((x, k) => <li key={k}>{x}</li>)}</ul></>}
          {d.a_travailler?.length > 0 && <><b>À travailler ensemble</b><ul>{d.a_travailler.map((x, k) => <li key={k}>{x}</li>)}</ul></>}
          {d.conseil && <p><b>Conseil :</b> {d.conseil}</p>}
          {d.prochain_jeu && <p><b>Prochain jeu conseillé :</b> {d.prochain_jeu}</p>}
          <p className="small" style={{ color: 'inherit', opacity: .75 }}>Analyse faite à partir de vos réponses uniquement. Elle peut se tromper.</p>
          {view.ai && <button className="btn sm" disabled={aiBusy} onClick={onAI}>{aiBusy ? 'Analyse en cours…' : 'Refaire l\'analyse'}</button>}
        </div>
      ) : view.ai && (
        <div className="ai">
          <h3>Analyse intelligente</h3>
          <p>Une lecture réaliste et bienveillante de vos réponses : forces, points à travailler et un conseil concret.</p>
          {aiErr && <p><b>{aiErr}</b></p>}
          <button className="btn" disabled={aiBusy || players.length < 2} onClick={onAI}>{aiBusy ? 'Analyse en cours…' : 'Analyser notre relation'}</button>
        </div>
      )}
      {view.mail && <div className="row"><button className="btn ghost" onClick={onMail}>Recevoir les résultats par email</button></div>}
      <h3 className="sect">Toutes les réponses</h3>
      <div className="list">{range(N).map(i => (
        <details key={i} className="rq"><summary>{itemOf(G, i).q}</summary><div className="answers">{players.map(p => {
          const v = valOf(p, i);
          if (m.k === 'photo' && v) return <div key={p.id}><small>{p.name}</small><Photo mid={v.media} caption={v.caption} own={p.id === me.id} name={p.name} /></div>;
          return <div key={p.id}><small>{p.name}</small>{v != null ? label(i, v) : <i>{has(p, i) ? 'réponse cachée tant que tu n\'as pas répondu' : 'pas encore répondu'}</i>}{m.k === 'know' && v != null && <><br /><span className="small">Devine : {itemOf(G, i).o[v.g]}</span></>}</div>;
        })}</div></details>
      ))}</div>
      {m.sc === 'fid' && <p className="small">Ce test aide à parler de vos limites et de votre vision de la fidélité. Il ne prouve rien : la confiance se voit surtout dans les actes, au quotidien.</p>}
      <div className="row" style={{ marginTop: 18 }}>
        {G.status === 'done' && players.length > 1
          ? <button className="btn" onClick={onReplay}>{G.nextId ? 'Rejoindre la revanche' : 'Rejouer ensemble'}</button>
          : <button className="btn" onClick={onSolo}>Nouvelle partie</button>}
        <button className="btn ghost" onClick={onExit}>Autres jeux</button>
      </div>
      {G.status === 'done' && players.length > 1 && <p className="hint">« Rejouer ensemble » relance le même jeu avec de nouvelles questions, sans réinviter.</p>}
    </div>
  );
}

// Passer sans attendre : deux appuis pour éviter de sauter une question par erreur.
function SkipButton({ onSkip }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return (
    <div className="row">
      <button className="btn ghost" onClick={() => (armed ? onSkip() : setArmed(true))}>{armed ? 'Sûr ? Appuie encore pour passer' : 'Continuer sans attendre'}</button>
    </div>
  );
}
