import { useEffect, useMemo, useRef, useState } from 'react';
import { itemOf } from '../../shared/content.js';
import { api, burst, useToast, Avatar, Icon, store } from '../lib.jsx';

/* Jeux « en direct » : le serveur ouvre les manches, tient le chrono et révèle les réponses.
   L'écran ne décide rien : il affiche l'état reçu, à l'heure du serveur. (Ceci ou cela pour commencer.) */
const EMOJIS = ['😂', '❤️', '😳', '🔥'];
const GRACE = 500;
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
const sec = ms => Math.max(0, Math.ceil(ms / 1000));
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const split = q => { const k = q.indexOf(' : '); return k > 0 ? [q.slice(0, k), q.slice(k + 3)] : ['', q]; };

export default function Live({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players, live: L } = view;
  const nameOf = pid => (pid === me.id ? 'Toi' : players.find(p => p.id === pid)?.name || 'L\'autre');
  const others = players.filter(p => p.id !== me.id);
  const other = others[0];

  // horloge du serveur : jamais celle du téléphone pour les chronos
  const offset = useRef(0);
  useEffect(() => { if (view.serverNow) offset.current = view.serverNow - Date.now(); }, [view]);
  const [, setTick] = useState(0);
  const now = Date.now() + offset.current;
  const moving = L.phase === 'open' || L.phase === 'intro' || L.phase === 'reveal' || L.phase === 'paused';
  useEffect(() => { if (!moving) return; const t = setInterval(() => setTick(x => x + 1), 100); return () => clearInterval(t); }, [moving]);

  // relire l'état pile aux moments où le serveur va changer de phase (en plus du rafraîchissement régulier)
  useEffect(() => {
    const at = L.phase === 'open' ? (L.deadline_at ? L.deadline_at + GRACE + 120 : null) : L.phase === 'reveal' ? L.phase_until + 80 : L.phase === 'intro' ? L.intro_until + 80 : null;
    if (!at) return;
    const t = setTimeout(() => api(`/games/${id}`).then(apply).catch(() => {}), Math.max(50, at - (Date.now() + offset.current)));
    return () => clearTimeout(t);
  }, [L.phase, L.round, L.deadline_at, L.phase_until, L.intro_until]); // eslint-disable-line react-hooks/exhaustive-deps

  // envoyer une action : même identifiant en cas de nouvel essai, donc jamais deux fois
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null); // choix affiché tout de suite, avant la réponse du serveur
  async function act(type, payload) {
    const action_id = uid();
    setBusy(true);
    for (let k = 0; k < 4; k++) {
      try { apply(await api(`/games/${id}/action`, { action_id, type, payload })); setBusy(false); return true; }
      catch (x) {
        if (x.status) { toast(x.message, false); setBusy(false); return false; }
        await new Promise(ok => setTimeout(ok, 1000 * 2 ** k)); // réseau coupé : on réessaie
      }
    }
    toast('Connexion perdue. Réessaie dans un instant.', false); setBusy(false); return false;
  }
  useEffect(() => setPicked(null), [L.round, L.phase]);

  // à ton rythme : chacun voit les révélations qu'il a manquées, une par une
  const seenKey = 'nd-live-seen-' + id;
  const [seen, setSeen] = useState(() => Number(store.get(seenKey) || 0));
  const markSeen = n => { setSeen(n); store.set(seenKey, n); };
  useEffect(() => { if (L.rhythm === 'live' && L.phase !== 'results') markSeen(L.results.length); }, [L.results.length, L.rhythm]); // eslint-disable-line react-hooks/exhaustive-deps

  // effets de révélation (une fois par manche)
  const cheered = useRef(-1);
  const last = L.results[L.results.length - 1];
  const revealOn = L.phase === 'reveal' && now >= L.reveal_at;
  useEffect(() => {
    if (!revealOn || !last || cheered.current === last.r) return;
    cheered.current = last.r;
    if (last.match) { burst(last.final ? 90 : 36); buzz([30, 40, 30]); } else buzz(60);
  }, [revealOn, last?.r]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = G.qs;
  const scoreBar = (
    <div className="lv-bar">
      <span className="lv-total" aria-label={`Score du duo : ${L.score.total} points`}><Icon.star />{fmt(L.score.total)}</span>
      {L.score.streak >= 2 && <span className="lv-streak"><Icon.flame />Série {L.score.streak} · prochain accord ×{String(Math.min(3, 1 + 0.5 * L.score.streak)).replace('.', ',')}</span>}
      <span className="lv-rhythm">{L.rhythm === 'live' ? 'En direct' : 'À ton rythme'}</span>
    </div>
  );

  /* ---------- introduction ---------- */
  if (L.phase === 'intro') {
    const ready = !!L.ready[me.id];
    return (
      <div className="room lv">{top}
        <div className="card lv-intro fade">
          <span className="lv-kicker">Ceci ou cela · le choix sous pression</span>
          <h2>Pensez pareil, et vite.</h2>
          <ol className="lv-rules">
            <li><b>{L.rhythm === 'live' ? '5 secondes' : 'Sans chrono'}</b> pour choisir entre deux options, en secret.</li>
            <li><b>Même choix = points</b> pour le duo. Vous jouez ensemble, pas l'un contre l'autre.</li>
            <li><b>La série multiplie</b> : ×1,5, ×2… jusqu'à ×3. La finale vaut double.</li>
          </ol>
          <div className="lv-ready">
            {players.map(p => <span key={p.id} className={'lv-chip' + (L.ready[p.id] ? ' on' : '')}><Avatar id={p.id} name={p.name} />{p.id === me.id ? 'Toi' : p.name}{L.ready[p.id] && <Icon.check />}</span>)}
          </div>
          <button className="btn full" disabled={ready || busy} onClick={() => act('ready')}>{ready ? 'Prêt ! On attend ' + (other?.name || 'l\'autre') + '…' : 'Je suis prêt'}</button>
          <p className="small lv-center">Départ automatique dans {sec(L.intro_until - now)} s</p>
        </div>
      </div>
    );
  }

  /* ---------- fin de partie ---------- */
  if (L.phase === 'results') return <Results {...{ G, L, players, me, nameOf, top, onOpen, onExit, toast, id }} />;

  /* ---------- à ton rythme : révélation manquée ---------- */
  if (L.rhythm === 'async' && seen < L.results.length) {
    const res = L.results[seen];
    return (
      <div className="room lv">{top}{scoreBar}
        <RevealCard res={res} it={itemOf(G, res.r)} players={players} me={me} nameOf={nameOf} reactions={L.reactions} onReact={e => act('react', { round: res.r, emoji: e })} n={L.n} />
        <button className="btn full lv-next" onClick={() => markSeen(seen + 1)}>Continuer</button>
      </div>
    );
  }

  /* ---------- pause : quelqu'un a disparu ---------- */
  if (L.phase === 'paused') {
    const long = now - L.paused_at > 60000;
    return (
      <div className="room lv">{top}{scoreBar}
        <div className="card lv-pause fade">
          <span className="empty-ic"><Icon.clock /></span>
          <h2 className="h3">{other ? other.name : 'L\'autre joueur'} semble parti{long ? '' : '…'}</h2>
          <p className="muted">{long ? 'Vous pouvez continuer chacun à votre rythme : la partie reprendra quand il ou elle reviendra.' : `La manche ${L.round + 1} reprendra dès son retour, avec un chrono complet. Ta réponse est gardée.`}</p>
          {long && <div className="row"><button className="btn" disabled={busy} onClick={() => act('async')}>Continuer à notre rythme</button><button className="btn ghost" onClick={onExit}>Revenir plus tard</button></div>}
          {!long && <p className="small">Encore {sec(60000 - (now - L.paused_at))} s avant de proposer autre chose.</p>}
        </div>
      </div>
    );
  }

  /* ---------- révélation (en direct) ---------- */
  if (L.phase === 'reveal') {
    if (now < L.reveal_at || !last) return <div className="room lv">{top}{scoreBar}<p className="pulse lv-center" style={{ marginTop: 60 }}>Révélation…</p></div>;
    return (
      <div className="room lv">{top}{scoreBar}
        <RevealCard res={last} it={itemOf(G, last.r)} players={players} me={me} nameOf={nameOf} reactions={L.reactions} onReact={e => act('react', { round: last.r, emoji: e })} n={L.n} />
        <div className="lv-progress" aria-hidden="true"><i style={{ width: Math.min(100, 100 * (now - L.reveal_at) / (L.phase_until - L.reveal_at)) + '%' }} /></div>
      </div>
    );
  }

  /* ---------- manche ouverte ---------- */
  const r = L.round, it = itemOf(G, r) || { q: '', o: [] };
  const final = r === L.n - 1, flash = r === L.flash;
  if (now < L.opened_at - 150) {
    const left = L.opened_at - now;
    return (
      <div className="room lv">{top}{scoreBar}
        <div className={'lv-banner fade' + (final ? ' final' : flash ? ' flash' : '')} role="status">
          {r === 0 ? <><span className="lv-count" key={sec(left)}>{sec(left)}</span><p>Préparez-vous…</p></>
            : final ? <><strong>Finale</strong><p>3 options · 7 secondes · points doublés</p></>
            : flash ? <><strong><Icon.spark /> Manche éclair</strong><p>3 secondes · +50 si vous êtes d'accord</p></>
            : <><strong>Manche {r + 1}</strong><p>sur {L.n}</p></>}
        </div>
      </div>
    );
  }
  const mine = L.mine ? L.mine.c : picked;
  const [theme, q] = split(it.q);
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <div className="lv-q fade" key={'q' + r}>
        <span className="tag">{final ? 'Finale · points doublés' : flash ? 'Manche éclair' : `Manche ${r + 1} / ${L.n}`}{theme ? ' · ' + theme : ''}</span>
        <h2>{q}</h2>
        {L.deadline_at && <div className={'lv-timer' + (left < 1500 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
      </div>
      <div className={'lv-opts n' + it.o.length}>
        {it.o.map((o, k) => (
          <button key={k} className={'lv-opt' + (mine === k ? ' sel' : mine != null ? ' off' : '')} disabled={mine != null || busy || late}
            onClick={async () => { setPicked(k); buzz(15); if (!(await act('answer', { round: r, choice: k }))) setPicked(null); }}>
            <span>{o}</span>
          </button>
        ))}
      </div>
      <div className="lv-who" aria-live="polite">
        {mine == null && late && <p className="lv-late">Trop tard !</p>}
        {others.map(p => (
          <span key={p.id} className={'lv-chip' + (L.answered.includes(p.id) ? ' on' : '')}><Avatar id={p.id} name={p.name} />
            {L.answered.includes(p.id) ? `${p.name} a choisi` : mine != null ? `${p.name} réfléchit…` : p.name}{L.answered.includes(p.id) && <Icon.check />}</span>
        ))}
        {mine != null && L.rhythm === 'async' && others.some(p => !L.answered.includes(p.id)) && <p className="small">{other?.name || 'L\'autre'} répondra quand il ou elle pourra : on te prévient.</p>}
      </div>
    </div>
  );
}

// « Tu n'as pas choisi à temps », « Nadia n'a pas… », « Personne n'a… »
function lateText(late, n, meId, nameOf) {
  if (late.length === n) return 'Personne n\'a choisi à temps.';
  if (late.length === 1) return late[0].id === meId ? 'Tu n\'as pas choisi à temps.' : `${nameOf(late[0].id)} n'a pas choisi à temps.`;
  return late.map(p => (p.id === meId ? 'toi' : nameOf(p.id))).join(', ').replace(/^./, c => c.toUpperCase()) + ' n\'ont pas choisi à temps.';
}

/* La révélation d'une manche : les choix de chacun, les points, les réactions */
function RevealCard({ res, it, players, me, nameOf, reactions, onReact, n }) {
  const [theme, q] = split(it?.q || '');
  const myReact = reactions[res.r + ':' + me.id];
  return (
    <div className={'lv-reveal fade' + (res.match ? ' ok' : ' ko')}>
      <span className="tag">{res.final ? 'Finale' : res.flash ? 'Manche éclair' : `Manche ${res.r + 1} / ${n}`}{theme ? ' · ' + theme : ''}</span>
      <h2>{q}</h2>
      <div className="lv-opts">
        {(it?.o || []).map((o, k) => {
          const who = players.filter(p => res.a[p.id] === k);
          return (
            <div key={k} className={'lv-opt shown' + (who.length ? ' sel' : ' off')}>
              <span>{o}</span>
              <span className="lv-avs">{who.map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span>
            </div>
          );
        })}
      </div>
      <p className="lv-verdict" role="status">
        {res.match ? <><b>Pareil !</b> +{res.points} {res.mult > 1 && <span className="small">(×{String(res.mult).replace('.', ',')}{res.speed ? ', +20 vitesse' : ''}{res.bonus ? ', +50 éclair' : ''}{res.final ? ', doublé' : ''})</span>}</>
          : players.some(p => res.a[p.id] == null) ? <><b>Trop tard…</b> {lateText(players.filter(p => res.a[p.id] == null), players.length, me.id, nameOf)}</>
          : <><b>Pas cette fois.</b> La série repart de zéro.</>}
      </p>
      <div className="lv-react">
        {EMOJIS.map(e => <button key={e} className={'lv-emo' + (myReact === e ? ' on' : '')} disabled={!!myReact} onClick={() => onReact(e)} aria-label={'Réagir ' + e}>{e}</button>)}
        {players.filter(p => p.id !== me.id && reactions[res.r + ':' + p.id]).map(p => <span key={p.id} className="lv-got">{p.name} : {reactions[res.r + ':' + p.id]}</span>)}
      </div>
    </div>
  );
}

function Results({ G, L, players, me, nameOf, top, onOpen, onExit, toast, id }) {
  const total = L.score.total;
  const beaten = L.record == null ? null : total > L.record;
  useEffect(() => { if (beaten || L.record == null) burst(beaten ? 90 : 50); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(0);
  useEffect(() => { // le compteur défile jusqu'au total
    if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setShown(total);
    let raf, t0;
    const run = t => { t0 ??= t; const k = Math.min(1, (t - t0) / 1500); setShown(Math.round(total * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(run); };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [total]);
  const best = useMemo(() => L.results.filter(x => x.match).sort((a, b) => b.points - a.points)[0], [L.results]);
  async function rematch() { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }
  const other = players.find(p => p.id !== me.id);
  return (
    <div className="room lv">{top}
      <div className="card lv-end fade">
        <span className="lv-kicker">{L.rhythm === 'live' ? 'Partie en direct' : 'Partie à votre rythme'}</span>
        <h2 className="lv-title">{L.title}</h2>
        <strong className="lv-big">{fmt(shown)}<small> points</small></strong>
        <p className="lv-rec">{L.record == null ? 'Premier score enregistré pour votre duo.' : beaten ? `Nouveau record ! L'ancien : ${fmt(L.record)}.` : `Votre record : ${fmt(L.record)}.`}</p>
        <div className="lv-stats">
          <span><b>{L.score.matches}<small> / {L.n}</small></b><small>accords</small></span>
          <span><b>{L.score.best}</b><small>meilleure série</small></span>
          {L.rhythm === 'live' && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.avg_ms != null ? String((L.stats[p.id].avg_ms / 1000).toFixed(1)).replace('.', ',') + ' s' : '—'}</b><small>vitesse de {p.id === me.id ? 'toi' : p.name}</small></span>)}
        </div>
        {best && <p className="small">Moment fort : manche {best.r + 1}, {itemOf(G, best.r)?.o[Object.values(best.a)[0]]} pour tous les deux, +{best.points}.</p>}
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">Les {L.n} manches</h3>
        <ol>{L.results.map(x => { const it = itemOf(G, x.r); return (
          <li key={x.r} className={x.match ? 'ok' : ''}><span>{it?.q}</span><span className="small">{players.map(p => `${nameOf(p.id)} : ${x.a[p.id] != null ? it.o[x.a[p.id]] : '—'}`).join(' · ')}</span><b>{x.points ? '+' + x.points : '0'}</b></li>
        ); })}</ol>
      </div>
    </div>
  );
}
