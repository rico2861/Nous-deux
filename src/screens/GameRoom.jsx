import { useCallback, useEffect, useRef, useState } from 'react';
import { MODE, MODES, range, itemOf, pickQs, labelOf as labelRaw, compute, titleFor, isAdult, isDuel, canCustom, twoOnly, seatsOf } from '../../shared/content.js';
import { useConfirm } from '../components/ui.jsx';
import { api, store, burst, useToast, Avatar, Icon, copyText, artOf, META, GameIcon } from '../lib.jsx';
import { PseudoField } from '../components/Invite.jsx';
import Rules from '../components/Rules.jsx';
import Q25 from './Q25.jsx';
import Duel from './Duel.jsx';
import Board from './Board.jsx';
import Arena from './Arena.jsx';
import { TTT_SIZES, DOMINO_VARIANTS, TIMERS } from '../../shared/arena.js';
import Live from './Live.jsx';
import AgeGate from '../components/AgeGate.jsx';
import { Seats } from './Find.jsx';
import { PhotoPicker, Photo } from '../components/Photo.jsx';
import { AfterGame } from '../components/Social.jsx';

// Une partie en direct : salle d'attente, questions, révélation, résultats.
export default function GameRoom({ id, me, setMe, onExit, onOpen, bell }) {
  const ask = useConfirm();
  const toast = useToast();
  const [view, setView] = useState(null); // { game, players, analysis, ai, mail }
  const [err, setErr] = useState('');
  const [stakeOffer, setStakeOffer] = useState(null);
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
  const base = useRef(1500);
  const idle = useRef(0);
  const view0 = useRef(false);
  const finished = useRef(false); // partie terminée : on rafraîchit moins souvent // 25 questions : rafraîchissement plus rapide, comme une messagerie

  const setIdx = v => { setIdxState(v); store.set('nd-v-' + id, v); window.scrollTo(0, 0); };
  const apply = useCallback(d => {
    if (d.same) { idle.current++; return; }
    if (!d.member && !d.spectator) return;
    idle.current = 0;
    ver.current = d.game.updatedAt || 0;
    fast.current = MODE[d.game.mode]?.k === 'q25' || MODE[d.game.mode]?.k === 'board' || MODE[d.game.mode]?.k === 'arena' || isDuel(d.game) || (!!d.live && d.live.phase !== 'results');
    // rythme selon la phase : rapide quand une manche est ouverte, plus lent quand on attend quelqu'un
    const L = d.live;
    base.current = d.game.status === 'lobby' ? 2000
      : L ? (L.phase === 'results' ? 5000 : L.phase === 'paused' || (L.rhythm === 'async' && L.phase === 'open' && L.mine) ? 3000 : 900)
        : fast.current ? 900 : 1500;
    view0.current = !!L && L.phase !== 'results'; // manche en direct : jamais ralentie (les chronos comptent)
    finished.current = d.game.status === 'done' && !d.game.nextId;
    setView(d);
    setPending(p => { const mine = d.players.find(x => x.id === me.id); const q = { ...p }; for (const k of Object.keys(q)) if (mine?.answered.includes(+k)) delete q[k]; return q; });
  }, [me.id]);

  // entrer dans la partie, puis suivre en direct
  useEffect(() => {
    let stop = false, t;
    api('/notifications/read', { gameId: id }).catch(() => {}); // ouvrir la partie = ses notifications sont lues
    api(`/games/${id}/join`, {}).then(apply).catch(async x => {
      if (x.code === 'adult_required') return setNeedAdult(true);
      // partie avec mise : on montre d'abord les conditions ; on n'entre qu'après acceptation explicite
      if (x.code === 'TERMS_REQUIRED') { try { const v = await api(`/games/${id}`); if (v.money) return setStakeOffer(v); } catch { /* on affiche l'erreur */ } }
      // match de tournoi public : on le regarde en spectateur
      try { const v = await api(`/games/${id}`); if (v.spectator) return apply(v); } catch { /* pas spectateur */ }
      setErr({ msg: x.message, code: x.code });
    });
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        try { apply(await api(`/games/${id}?v=${ver.current}`)); setOnline(true); }
        catch (x) { setOnline(false); if (x.status === 401) return exitRef.current(); }
      }
      // sans changement depuis longtemps : on ralentit doucement (jusqu'à ×3), et on revient vite au moindre changement
      t = setTimeout(tick, finished.current ? 6000 : Math.round(base.current * (base.current < 1000 && view0.current ? 1 : Math.min(3, 1 + Math.max(0, idle.current - 15) / 15))));
    };
    t = setTimeout(tick, 1500);
    return () => { stop = true; clearTimeout(t); };
  }, [id, apply, joinKey]);

  if (stakeOffer && !view) return (
    <div className="room"><Top title={MODE[stakeOffer.game.mode]?.t || 'Partie'} sub={id} onBack={onExit} />
      <StakeJoin offer={stakeOffer} onCancel={onExit} onJoin={async () => { const r = await api(`/games/${id}/join`, { acceptStake: stakeOffer.money.stake, acceptTerms: true }); setStakeOffer(null); apply(r); }} />
    </div>
  );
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
    {/* les règles restent accessibles par le bouton « Règles » de l’en-tête, sans bloc imposé dans la partie */}
    {G.status === 'done' && <NextUp mode={G.mode} gameId={G.id} onOpen={onOpen} />}
  </>;

  /* ----- salle d'attente ----- */
  async function choose(mode, adultOk) {
    if (isAdult(mode) && !me.adult && !adultOk) return setChooseGate(mode);
    try { apply(await api(`/games/${id}/choose`, { mode })); toast('Jeu choisi : ' + MODE[mode].t); } catch (x) { toast(x.message, false); }
  }
  if (G.status === 'lobby') return (
    <div className="room">{top}
      {view.money && <MoneyBanner money={view.money} me={me} players={players} lobby isHost={G.host === me.id} onLeave={async () => { if (!(await ask({ title: 'Quitter le salon', text: 'Ta mise te sera rendue intégralement.', ok: 'Quitter' }))) return; try { await api(`/games/${id}/leave`, {}); toast('Mise rendue sur ton solde disponible'); onExit(); } catch (x) { toast(x.message, false); } }} />}
      <Lobby G={G} players={players} me={me} mail={view.mail} arena={view.arena} onChoose={choose} onSettings={async body => { try { apply(await api(`/games/${id}/settings`, body)); } catch (x) { toast(x.message, false); } }} onStart={async () => { try { apply(await api(`/games/${id}/start`, {})); } catch (x) { toast(x.message, false); } }}
        onCancel={async () => { try { await api(`/games/${id}/cancel`, {}); toast('Partie annulée'); onExit(); } catch (x) { toast(x.message, false); } }} />
      {chooseGate && <AgeGate onCancel={() => setChooseGate(null)} onDone={u => { setMe?.(u); const g = chooseGate; setChooseGate(null); setTimeout(() => choose(g, true), 0); }} />}
    </div>
  );

  /* ----- 25 questions ----- */
  // après une partie terminée : avis et question facultative du profil
  const after = G.status === 'done' && me.role !== 'admin' && <AfterGame key={'after' + id} id={id} mode={G.mode} />;
  if (m.k === 'q25') return <><Q25 id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />{after}</>;

  /* ----- à tour de rôle : action ou vérité, défi photo, questions libres ou écrites par vous ----- */
  if (view.live) return <><Live id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />{after}</>;
  if (m.k === 'arena') return <><Arena id={id} view={view} me={me} apply={apply} top={view.money ? <>{top}<MoneyBanner money={view.money} me={me} players={players} done={G.status === 'done'} /></> : top} onOpen={onOpen} onExit={onExit} />{after}</>;
  if (m.k === 'board') return <><Board id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />{after}</>;
  if (isDuel(G) && view.duel) return <><Duel id={id} view={view} me={me} apply={apply} top={top} onOpen={onOpen} onExit={onExit} />{after}</>;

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

function Lobby({ G, players, me, mail, arena, onStart, onChoose, onSettings, onCancel }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [more, setMore] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  const link = `${location.origin}/?game=${G.id}`;
  const m = MODE[G.mode];
  const msg = `Je t'invite à jouer à « ${m.t} » avec moi sur Nous Deux. Ouvre ce lien, la partie commence dès que tu arrives : ${link}`;
  const host = G.host === me.id;
  const open = m.k === 'open';
  const max = seatsOf(G);
  const full = players.length >= max;
  const [who, setWho] = useState(null);
  const relGame = !['q25', 'board', 'open', 'arena'].includes(m.k) && !m.order && !m.spicy && !m.adult;
  async function inviteUser() {
    if (!who) return;
    try { await api(`/games/${G.id}/invite-user`, { pseudo: who.pseudo }); toast(`Invitation envoyée à ${who.prenom}`); setWho(null); } catch (x) { toast(x.message, false); }
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: 'Nous Deux', text: msg }); return; } catch { /* annulé */ } }
    toast(await copyText(msg) ? 'Invitation copiée : colle-la dans WhatsApp, SMS…' : 'Copie impossible', true);
  }
  async function copyLink() { toast(await copyText(link) ? 'Lien copié : envoie-le pour jouer' : 'Copie impossible', true); }
  async function invite(e) {
    e.preventDefault(); if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast('Écris un email valide', false);
    setSending(true);
    try { await api(`/games/${G.id}/invite`, { email: email.trim() }); toast('Invitation envoyée à ' + email.trim()); setEmail(''); } catch (x) { toast(x.message, false); }
    setSending(false);
  }
  const picker = open && (
    <section className="lb-card picker">
      <h2 className="lb-t"><span className="lb-n">{host ? '2' : '1'}</span>Choisissez le jeu</h2>
      <p className="muted">{players.length > 1 ? 'Le premier qui choisit décide : la partie commence aussitôt.' : 'Tu peux choisir maintenant, ou laisser ton invité(e) choisir en arrivant.'}</p>
      <div className="mini-games">{MODES.filter(x => !(twoOnly(x.id) && players.length > 2)).map(x => (
        <button key={x.id} className="mini" onClick={() => onChoose(x.id)}>
          <span className="mini-ic" style={{ background: artOf(x.id) }}><GameIcon mode={x.id} /></span>
          <span><b>{x.t}</b><small>{META[x.id].cat}{x.adult ? ' · 18+' : ''}</small></span>
        </button>
      ))}</div>
    </section>
  );
  // les places : avatars des joueurs présents, places libres en pointillés
  const seats = (
    <div className="seats-row" aria-label={`${players.length} joueur${players.length > 1 ? 's' : ''} sur ${max}`}>
      {players.map(p => <div key={p.id} className="seat taken"><Avatar id={p.id} name={p.name} /><b>{p.id === me.id ? 'Toi' : p.name}</b><small>{p.id === G.host ? 'a lancé' : 'a rejoint'}</small></div>)}
      {Array.from({ length: Math.max(0, max - players.length) }, (_, k) => <div key={'f' + k} className="seat free"><span className="seat-empty"><Icon.plus /></span><b>Libre</b><small>{G.isPublic ? 'en recherche' : 'à inviter'}</small></div>)}
    </div>
  );
  const head = (
    <section className="lb-hero" style={{ '--g': artOf(G.mode) }}>
      <div className="lb-top">
        <span className="lb-ic"><GameIcon mode={G.mode} /></span>
        <div className="lb-ttl"><span className="lb-status"><i />{full ? 'Tout le monde est là' : 'En attente de joueurs'}</span><h1>{open ? 'Invitation à jouer' : m.t}</h1></div>
        <span className="lb-code" title="Code de la partie">{G.id}</span>
      </div>
      {seats}
      {!open && <p className="lb-how">{META[G.mode]?.how}</p>}
    </section>
  );

  if (!host) return (
    <div className="lobby fade">
      {head}
      {picker}
      {!open && <div className="lb-card center"><p className="pulse" style={{ fontWeight: 800, margin: 0 }}>{full ? 'La partie démarre…' : `${G.hostName} attend les autres joueurs…`}</p><p className="muted" style={{ margin: '6px 0 0' }}>La partie commence toute seule dès que toutes les places sont prises. En attendant, lis les règles (bouton en haut).</p></div>}
    </div>
  );

  return (
    <div className="lobby fade">
      {head}

      {!full && (
        <section className="lb-card">
          <h2 className="lb-t"><span className="lb-n">1</span>Invite {max - players.length > 1 ? 'des joueurs' : 'quelqu\'un'}</h2>
          <p className="muted">La partie commence toute seule dès que {max - players.length > 1 ? 'toutes les places sont prises' : 'l\'autre arrive'}.</p>
          <div className="lb-share">
            <button className="btn" onClick={copyLink}><Icon.link />Copier le lien</button>
            <button className="btn ghost" onClick={share}><Icon.send />Partager</button>
          </div>
          <div className="lb-or"><span>ou par son pseudo</span></div>
          <div className="lb-pseudo"><PseudoField value={who} onPick={setWho} /><button className="btn dark" disabled={!who} onClick={inviteUser}>Inviter</button></div>
          <button type="button" className="link sm lb-more" aria-expanded={more} onClick={() => setMore(v => !v)}>{more ? 'Moins d\'options' : 'Plus d\'options (email, lien complet)'}</button>
          {more && <div className="fade">
            <div className="linkbox"><span>{link}</span></div>
            {mail && <form className="join" onSubmit={invite} noValidate>
              <label htmlFor="inv" className="sr">Email de la personne à inviter</label>
              <input id="inv" className="field" type="email" placeholder="Son adresse email" value={email} onChange={e => setEmail(e.target.value)} maxLength={200} />
              <button className="btn dark" disabled={sending}>{sending ? '…' : 'Envoyer'}</button>
            </form>}
          </div>}
        </section>
      )}

      {picker}

      <section className="lb-card">
        <h2 className="lb-t"><span className="lb-n">{open ? '3' : '2'}</span>Réglages</h2>
        {relGame && (
          <div className="rs-row">
            <div className="rs-txt"><b>Vous êtes…</b><span>{G.rel === 'new' ? 'Des questions pour faire connaissance' : 'Des questions pensées pour un couple'}</span></div>
            <div className="mini-seg" role="group" aria-label="Votre relation">
              <button type="button" aria-pressed={G.rel !== 'new'} onClick={() => onSettings({ rel: 'couple' })}>En couple</button>
              <button type="button" aria-pressed={G.rel === 'new'} onClick={() => onSettings({ rel: 'new' })}>On se découvre</button>
            </div>
          </div>
        )}
        {canCustom(G.mode) && (
          <div className="rs-row">
            <div className="rs-txt"><b>Les questions</b><span>{G.custom ? 'Chacun son tour, vous écrivez vos propres questions' : 'Tirées au hasard, jamais les mêmes'}</span></div>
            <div className="mini-seg" role="group" aria-label="Les questions">
              <button type="button" aria-pressed={!G.custom} onClick={() => onSettings({ custom: false })}>Au hasard</button>
              <button type="button" aria-pressed={!!G.custom} onClick={() => onSettings({ custom: true })}>On les écrit</button>
            </div>
          </div>
        )}
        {m.k === 'arena' && G.money && <div className="rs-row"><div className="rs-txt"><b>{arena?.label}</b><span>Réglages fixés à la création : chacun a accepté ces conditions.</span></div></div>}
        {m.k === 'arena' && !G.money && <ArenaSetup cfg={arena?.config} label={arena?.label} players={players.length} onChange={c => onSettings({ config: c })} />}
        {!twoOnly(G.mode) && !open && m.k !== 'arena' && (
          <div className="rs-row">
            <div className="rs-txt"><b>Nombre de joueurs</b><span>{players.length}/{max} · la partie démarre quand c'est complet</span></div>
            <Seats value={max} min={Math.max(2, players.length)} onChange={v => onSettings({ maxPlayers: v })} />
          </div>
        )}
        <label className="rs-row switch-row">
          <div className="rs-txt"><b>Trouver un partenaire en ligne</b><span>{G.isPublic ? 'Ta partie est visible par les joueurs connectés' : 'Privée : seulement les personnes invitées'}</span></div>
          <input type="checkbox" className="toggle" checked={!!G.isPublic} onChange={e => onSettings({ public: e.target.checked })} />
        </label>
      </section>

      {host && players.length < 2 && !G.money && !open && <WaitHelp G={G} msg={msg} arena={m.k === 'arena'} onPublic={() => onSettings({ public: true })} onStart={onStart} />}
      <div className="lb-foot">
        {m.k === 'arena' && G.money && players.length < (arena?.config?.players || 2)
          ? <p className="lb-wait"><span className="typing"><i /><i /><i /></span>Partie avec mise : elle démarre seule quand les {arena?.config?.players} joueurs ont misé (pas de robot).</p>
          : m.k === 'arena' && players.length < (arena?.config?.players || 2)
          ? <><button className="btn full" onClick={onStart}>{players.length >= 2 ? `Lancer à ${players.length}` : 'Jouer maintenant'} · {(arena?.config?.players || 2) - players.length} robot{(arena?.config?.players || 2) - players.length > 1 ? 's' : ''} IA</button>
            <p className="lb-wait small">Ou attends tes amis : la partie démarre seule quand les {arena?.config?.players} places sont prises.</p></>
          : players.length >= 2 && !open
          ? <button className="btn full" onClick={onStart}>Lancer maintenant ({players.length} joueurs)</button>
          : <p className="lb-wait"><span className="typing"><i /><i /><i /></span>{open ? 'Choisissez un jeu pour commencer' : G.isPublic ? 'Recherche d\'un partenaire en ligne…' : 'En attente de ton invité(e)…'}</p>}
        {players.length < 2 && <button className={'link sm lb-cancel' + (armed ? ' armed' : '')} onClick={() => (armed ? onCancel() : setArmed(true))}>{armed ? 'Sûr ? Touche encore pour annuler la partie' : 'Annuler cette partie'}</button>}
      </div>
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

function Results({ G, players, view, me, has, valOf, label, aiBusy, aiErr, onAI, onMail, onReplay, onSolo, onExit }) {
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

/* Configuration Arena dans la salle d'attente (validée de nouveau par le serveur) */
function ArenaSetup({ cfg, label, players, onChange }) {
  if (!cfg) return null;
  const set = patch => onChange({ ...cfg, ...patch });
  const Seg = ({ name, value, opts, fmt = x => x }) => (
    <div className="mini-seg wrap" role="group" aria-label={name}>{opts.map(o => <button key={String(o)} type="button" aria-pressed={value === o} onClick={() => set({ [name]: o })}>{fmt(o)}</button>)}</div>
  );
  const ttt = cfg.mode === 'tttx';
  const kOpts = ttt ? [3, 4, 5, 6].filter(k => k <= Math.min(cfg.size, 6)) : [];
  return (
    <div className="arena-setup">
      <p className="ar-cfg">{label}</p>
      {cfg.mode === 'rpsx' ? <>
        <div className="rs-row col"><div className="rs-txt"><b>Joueurs</b><span>{cfg.players} au total, robots compris</span></div><Seg name="players" value={cfg.players} opts={[2, 3, 4, 5, 6, 7, 8]} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Score cible</b><span>premier à {cfg.target} point{cfg.target > 1 ? 's' : ''}</span></div><Seg name="target" value={cfg.target} opts={[1, 2, 3, 5, 7]} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Temps pour choisir</b><span>{cfg.timer} secondes</span></div><Seg name="timer" value={cfg.timer} opts={[10, 15, 20]} fmt={t => `${t} s`} /></div>
      </> : cfg.mode === 'quiz' ? <>
        <div className="rs-row col"><div className="rs-txt"><b>Joueurs</b><span>{cfg.players} au total, robots compris</span></div><Seg name="players" value={cfg.players} opts={[2, 3, 4, 5, 6, 7, 8]} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Questions</b><span>{cfg.count} questions</span></div><Seg name="count" value={cfg.count} opts={[5, 10, 15]} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Temps par question</b><span>{cfg.timer} secondes</span></div><Seg name="timer" value={cfg.timer} opts={[15, 20, 30]} fmt={t => `${t} s`} /></div>
      </> : ['othello', 'dames', 'memory'].includes(cfg.mode) ? <>
        {cfg.mode === 'dames' && <div className="rs-row col"><div className="rs-txt"><b>Damier</b><span>{cfg.size} × {cfg.size}</span></div><Seg name="size" value={cfg.size} opts={[10, 8]} fmt={n => `${n}×${n}`} /></div>}
        {cfg.mode === 'memory' && <>
          <div className="rs-row col"><div className="rs-txt"><b>Joueurs</b><span>{cfg.players} au total, robots compris</span></div><Seg name="players" value={cfg.players} opts={[2, 3, 4, 5, 6]} /></div>
          <div className="rs-row col"><div className="rs-txt"><b>Paires</b><span>{cfg.pairs} paires ({cfg.pairs * 2} cartes)</span></div><Seg name="pairs" value={cfg.pairs} opts={[8, 12, 18]} /></div>
        </>}
        <div className="rs-row col"><div className="rs-txt"><b>Manches gagnantes</b><span>le premier à {cfg.target}</span></div><Seg name="target" value={cfg.target} opts={[1, 2, 3]} /></div>
      </> : ttt ? <>
        <div className="rs-row col"><div className="rs-txt"><b>Plateau</b><span>{cfg.size} × {cfg.size}</span></div><Seg name="size" value={cfg.size} opts={TTT_SIZES} fmt={n => `${n}×${n}`} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Pour gagner</b><span>aligner {cfg.k} symboles</span></div><Seg name="k" value={cfg.k} opts={kOpts} fmt={k => `${k} alignés`} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Joueurs</b><span>{cfg.players} au total, robots compris</span></div><Seg name="players" value={cfg.players} opts={[2, 3, 4, 5, 6]} /></div>
        {(cfg.players === 4 || cfg.players === 6) && <label className="rs-row switch-row"><div className="rs-txt"><b>En 2 équipes</b><span>Sièges alternés : rouge contre bleu</span></div><input type="checkbox" className="toggle" checked={!!cfg.teams} onChange={e => set({ teams: e.target.checked })} /></label>}
        <div className="rs-row col"><div className="rs-txt"><b>Manches gagnantes</b><span>le premier à {cfg.target}</span></div><Seg name="target" value={cfg.target} opts={[1, 2, 3]} /></div>
      </> : <>
        <div className="rs-row col"><div className="rs-txt"><b>Variante</b><span>{DOMINO_VARIANTS[cfg.variant]}</span></div><Seg name="variant" value={cfg.variant} opts={Object.keys(DOMINO_VARIANTS)} fmt={v => DOMINO_VARIANTS[v].split(' ')[0]} /></div>
        <div className="rs-row col"><div className="rs-txt"><b>Joueurs</b><span>{cfg.players} au total, robots compris</span></div><Seg name="players" value={cfg.players} opts={[2, 3, 4]} /></div>
        {cfg.players === 4 && <label className="rs-row switch-row"><div className="rs-txt"><b>2 contre 2</b><span>Partenaires face à face</span></div><input type="checkbox" className="toggle" checked={!!cfg.teams} onChange={e => set({ teams: e.target.checked })} /></label>}
        <div className="rs-row col"><div className="rs-txt"><b>Score cible</b><span>{cfg.target} points</span></div><Seg name="target" value={cfg.target} opts={[50, 100, 150, 200]} /></div>
      </>}
      {!['rpsx', 'quiz'].includes(cfg.mode) && <div className="rs-row col"><div className="rs-txt"><b>Chrono par coup</b><span>{cfg.timer ? `${cfg.timer} secondes` : 'Sans chrono'}</span></div><Seg name="timer" value={cfg.timer} opts={TIMERS} fmt={t => (t ? `${t} s` : 'Aucun')} /></div>}
      <div className="rs-row col"><div className="rs-txt"><b>Robots IA</b><span>{cfg.bots ? `${cfg.bots} place${cfg.bots > 1 ? 's' : ''} pour l'IA` : 'Seulement des humains'} · {players} humain{players > 1 ? 's' : ''} déjà là</span></div><Seg name="bots" value={cfg.bots} opts={Array.from({ length: cfg.players }, (_, i) => i).filter(b => cfg.players - b >= players)} /></div>
    </div>
  );
}

/* ----- parties avec mise réelle ----- */
const htg = n => `${Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} HTG`;
function Terms({ t }) {
  return (
    <table className="tbl terms"><tbody>
      <tr><td>Ta mise</td><td className="num"><b>{htg(t.stake)}</b></td></tr>
      <tr><td>Joueurs</td><td className="num">{t.players}</td></tr>
      <tr><td>Pot (toutes les mises)</td><td className="num">{htg(t.pot)}</td></tr>
      <tr><td>Commission Nous Deux ({t.commissionPct} % du pot)</td><td className="num">− {htg(t.commission)}</td></tr>
      <tr><td>Si tu gagnes{t.winners > 1 ? ` (partagé entre ${t.winners})` : ''} : tu reçois</td><td className="num"><b>{htg(t.netPerWinner)}</b></td></tr>
      <tr><td>Soit un gain net de</td><td className="num">{htg(t.profitPerWinner)}</td></tr>
      <tr><td>Si tu perds</td><td className="num">− {htg(t.stake)}</td></tr>
    </tbody></table>
  );
}
function StakeJoin({ offer, onJoin, onCancel }) {
  const toast = useToast();
  const [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [bal, setBal] = useState(null);
  useEffect(() => { api('/wallet').then(w => setBal(w.balances)).catch(() => {}); }, []);
  const M = offer.money, t = M.terms, short = bal && bal.available < M.stake;
  return (
    <div className="card stake-join">
      <p className="eyebrow">Partie avec mise réelle</p>
      <h2 className="h2">{offer.game.hostName} t'invite à jouer pour {htg(M.stake)}</h2>
      {offer.arenaLabel && <p className="muted">{offer.arenaLabel} · chrono obligatoire</p>}
      <Terms t={t} />
      <ul className="small">{t.rules.map(r => <li key={r}>{r}</li>)}</ul>
      <p className="small">Ton solde disponible : <b>{bal ? htg(bal.available) : '…'}</b>{short && <> — insuffisant. <a href="/wallet">Ajouter de l'argent</a></>}</p>
      <label className="check-row"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> J'accepte de miser {htg(M.stake)} selon ces règles. La somme sera réservée sur mon solde jusqu'à la fin de la partie.</label>
      <div className="row start"><button className="btn" disabled={!ok || busy || short} onClick={async () => { setBusy(true); try { await onJoin(); } catch (x) { toast(x.message, false); setBusy(false); } }}>{busy ? 'Réservation…' : `Miser ${htg(M.stake)} et rejoindre`}</button><button className="btn ghost" onClick={onCancel}>Non merci</button></div>
      <p className="small muted">Tu préfères sans argent ? Propose une partie gratuite : elles restent toujours disponibles.</p>
    </div>
  );
}
function MoneyBanner({ money, me, players, lobby, isHost, onLeave, done }) {
  const S = money.settlement;
  if (S) {
    const mine = S.winners.find(w => w.userId === me.id);
    return <div className={'money-banner ' + (mine ? 'win' : S.outcome === 'win' ? 'lose' : '')}>
      {S.outcome === 'win' ? <><b>{mine ? `Tu remportes ${htg(mine.net)}` : 'Partie réglée'}</b><span>Pot {htg(S.pot)} · commission {S.commissionPct} % ({htg(S.commission)}) · {S.winners.length > 1 ? `${S.winners.length} gagnants` : 'gain net versé au gagnant'}</span></>
        : <><b>{S.outcome === 'draw' ? 'Égalité : mises rendues' : 'Partie annulée : mises rendues'}</b><span>{S.reason}</span></>}
    </div>;
  }
  return (
    <div className="money-banner">
      <b>Mise : {htg(money.stake)} par joueur · pot {htg(money.terms.pot)}</b>
      <span>{lobby ? `${money.reserved.length}/${money.terms.players} mises réservées · la partie démarre quand tout le monde a misé` : done ? 'Règlement en cours…' : `Gagnant : ${htg(money.terms.netPerWinner)} après commission ${money.commissionPct} %`}</span>
      {lobby && !isHost && money.mine === 'RESERVED' && <button className="link sm" onClick={onLeave}>Quitter et récupérer ma mise</button>}
      {lobby && isHost && <small className="muted">Annuler la partie rembourse tout le monde.</small>}
      {players && null}
    </div>
  );
}

/* ----- donner envie de jouer : règles claires, aide quand personne n'arrive, jeu suivant ----- */
// la première fois qu'un joueur lance un jeu : les règles en 3 étapes (les abandons avant la première réponse viennent souvent de là)
function FirstRules({ mode }) {
  const key = 'nd-rules-seen';
  const [show, setShow] = useState(() => { try { return !(JSON.parse(localStorage.getItem(key) || '[]')).includes(mode); } catch { return true; } });
  const rules = (META[mode]?.rules || []).slice(0, 3);
  if (!show || !rules.length) return null;
  const done = () => { try { const l = JSON.parse(localStorage.getItem(key) || '[]'); localStorage.setItem(key, JSON.stringify([...new Set([...l, mode])].slice(-60))); } catch { /* stockage indisponible */ } setShow(false); };
  return (
    <div className="first-rules" role="dialog" aria-label={`Comment jouer à ${MODE[mode]?.t}`}>
      <p className="eyebrow">Première partie de {MODE[mode]?.t}</p>
      <h2 className="h3">Comment jouer, en 3 étapes</h2>
      <ol>{rules.map((r, k) => <li key={k}>{r}</li>)}</ol>
      <button className="btn full" onClick={done}>C'est parti !</button>
    </div>
  );
}
// salon où personne n'arrive : après une minute, trois façons de lancer quand même la partie
function WaitHelp({ G, msg, arena, onPublic, onStart }) {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), Math.max(0, 60000 - (Date.now() - (G.createdAt || Date.now())))); return () => clearTimeout(t); }, [G.createdAt]);
  if (!late) return null;
  return (
    <section className="lb-card wait-help" aria-live="polite">
      <h2 className="lb-t">Personne encore ? Lance-la autrement</h2>
      <div className="wh-actions">
        <a className="btn sm" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">Envoyer sur WhatsApp</a>
        {!G.isPublic && <button className="btn sm ghost" onClick={onPublic}>Rendre la partie publique</button>}
        {arena && <button className="btn sm ghost" onClick={onStart}>Jouer contre l'IA</button>}
      </div>
      <p className="small muted">{G.isPublic ? 'Ta partie est visible par les joueurs connectés : quelqu\'un peut la rejoindre à tout moment.' : 'Une partie publique est proposée aux joueurs en ligne dans « Trouver un partenaire ».'}</p>
    </section>
  );
}
// fin de partie : un jeu voisin à essayer, pour ne pas toujours rejouer au même
function NextUp({ mode, gameId, onOpen }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const cat = META[mode]?.cat, adult = isAdult(mode);
  const pool = MODES.filter(x => x.id !== mode && x.id !== 'open' && isAdult(x.id) === adult && (META[x.id]?.cat === cat || x.k === MODE[mode]?.k));
  const alt = pool.length ? pool[[...gameId].reduce((a, c) => a + c.charCodeAt(0), 0) % pool.length] : null;
  if (!alt) return null;
  return (
    <div className="next-up">
      <span className="mini-ic" style={{ background: artOf(alt.id) }}><GameIcon mode={alt.id} /></span>
      <span><small className="muted">Encore une ? Essaie aussi</small><b>{alt.t}</b></span>
      <button className="btn sm" disabled={busy} onClick={async () => { setBusy(true); try { const d = await api('/games', { mode: alt.id, qs: pickQs(alt.id) }); onOpen(d.game.id); } catch (x) { toast(x.message, false); setBusy(false); } }}>Jouer</button>
    </div>
  );
}

