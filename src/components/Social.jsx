import { useEffect, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { GENDERS, REPORT_REASONS } from '../../shared/profile.js';
import { api, Avatar, Icon, GameIcon, artOf, useToast } from '../lib.jsx';
import Modal from './Modal.jsx';

/* Composants du réseau : carte d'après-partie (avis + question facultative du profil),
   signalement, niveau et trophées. */

const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
// journal d'événements de l'écran (catalogue affiché, jeu consulté…), envoyé par petits paquets
let queue = [], timer = null;
export function track(kind, mode, data) {
  queue.push({ kind, mode, data, id: kind + '-' + uid() });
  clearTimeout(timer);
  timer = setTimeout(() => { const events = queue.splice(0, 40); if (events.length) api('/events', { events }).catch(() => {}); }, 800);
}

export const genderLabel = g => GENDERS[g] || null;
export const ago = t => {
  if (!t) return 'jamais vu(e)';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'en ligne' : m < 60 ? `vu(e) il y a ${m} min` : m < 1440 ? `vu(e) il y a ${Math.round(m / 60)} h` : `vu(e) il y a ${Math.round(m / 1440)} j`;
};

/* Après une partie : « Tu as aimé ? » puis, parfois, une question facultative du profil */
export function AfterGame({ id, mode }) {
  const toast = useToast();
  const [liked, setLiked] = useState(null);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const [qn, setQn] = useState(undefined);
  const [text, setText] = useState('');
  useEffect(() => { api('/me/next-question?mode=' + mode).then(d => setQn(d.question)).catch(() => setQn(null)); }, [mode]);
  async function send(l) { setLiked(l); try { await api(`/games/${id}/feedback`, { liked: l, comment: comment.trim() || undefined }); setSent(true); } catch (x) { toast(x.message, false); } }
  async function answer(value, skip) { try { await api('/me/profile', skip ? { key: qn.key, skip: true } : { key: qn.key, value }); setQn(null); if (!skip) toast('Merci ! C\'est noté dans ton profil.'); } catch (x) { toast(x.message, false); } }
  return (
    <div className="after-game">
      <section className="card fade">
        <h2 className="h3">Tu as aimé ce jeu ?</h2>
        {sent ? <p className="muted">Merci pour ton avis : il aide à améliorer Nous deux.</p> : (
          <>
            <input className="field" maxLength={300} value={comment} onChange={e => setComment(e.target.value)} placeholder="Un mot ? (facultatif)" aria-label="Ton commentaire" />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" onClick={() => send(true)}>👍 J'ai aimé</button>
              <button className="btn ghost" onClick={() => send(false)}>👎 Bof</button>
            </div>
          </>
        )}
      </section>
      {qn && (
        <section className="card fade profile-q">
          <p className="eyebrow">Question facultative</p>
          <h2 className="h3">{qn.q}</h2>
          <p className="small">{qn.why} Tu peux la passer : on ne te la reposera pas.</p>
          {qn.text ? (
            <form className="join" onSubmit={e => { e.preventDefault(); if (text.trim()) answer(text.trim()); }}>
              <input className="field" maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse…" aria-label={qn.q} />
              <button className="btn">OK</button>
            </form>
          ) : <div className="chips wrap">{qn.options.map(o => <button key={o} className="chip" onClick={() => answer(o)}>{o}</button>)}</div>}
          <button className="link sm" onClick={() => answer(null, true)}>Passer</button>
        </section>
      )}
    </div>
  );
}

/* Signaler un joueur (et le bloquer en même temps si on veut) */
export function ReportModal({ user, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try { await api(`/users/${user.pseudo}/report`, { reason, details: details.trim() || undefined, block }); toast(block ? 'Signalement envoyé. Tu ne verras plus ce joueur.' : 'Signalement envoyé à l\'équipe.'); onDone?.(block); onClose(); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  return (
    <Modal title={`Signaler ${user.prenom}`} onClose={onClose}>
      <p className="muted">Ton signalement est confidentiel : {user.prenom} ne saura pas que c'est toi. L'équipe l'examine et peut avertir ou bannir le compte.</p>
      <div className="chips wrap" role="radiogroup" aria-label="Motif">{Object.entries(REPORT_REASONS).map(([k, l]) => <button key={k} role="radio" aria-checked={reason === k} className="chip" aria-pressed={reason === k} onClick={() => setReason(k)}>{l}</button>)}</div>
      <textarea className="field" rows={3} maxLength={500} value={details} onChange={e => setDetails(e.target.value)} placeholder="Ce qui s'est passé (facultatif)" aria-label="Détails" style={{ marginTop: 12 }} />
      <label className="check-row"><input type="checkbox" checked={block} onChange={e => setBlock(e.target.checked)} /> Bloquer aussi {user.prenom} : vous ne verrez plus vos profils et ne pourrez plus vous inviter.</label>
      <button className="btn full" disabled={!reason || busy} onClick={send}>Envoyer le signalement</button>
    </Modal>
  );
}

export function LevelCard({ level, trophies, compact }) {
  const pct = level.next ? Math.round(100 * (level.xp - level.from) / (level.next - level.from)) : 100;
  const got = trophies.filter(t => t.at);
  return (
    <section className="card level-card">
      <div className="lvl-row"><span className="lvl-badge">{level.level}</span><div><b>Niveau {level.level} · {level.name}</b><div className="lvl-bar" aria-label={`${pct} % vers le niveau suivant`}><i style={{ width: pct + '%' }} /></div><small className="muted">{level.xp} points d'expérience{level.next ? ` · niveau suivant à ${level.next}` : ' · niveau maximum'}</small></div></div>
      <h3 className="sect" style={{ marginTop: 14 }}>Trophées {got.length} / {trophies.length}</h3>
      <ul className="trophies">{(compact ? got : trophies).map(t => <li key={t.id} className={t.at ? 'on' : ''} title={t.d}><span className={'tr-ic' + (t.at ? ' on' : '')}>{t.at ? <Icon.trophy /> : <Icon.shield />}</span><b>{t.t}</b><small>{t.at ? new Date(t.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : t.d}</small></li>)}</ul>
      {compact && !got.length && <p className="small">Aucun trophée pour l'instant.</p>}
    </section>
  );
}

export const GameChip = ({ mode, n }) => MODE[mode] ? <span className="game-chip"><span className="mini-ic" style={{ background: artOf(mode) }}><GameIcon mode={mode} /></span>{MODE[mode].t}{n != null ? <small> · {n}</small> : null}</span> : null;
export { Avatar, Icon };

/* Écran de fin façon jeux iMessage : trophée qui brille pour le gagnant, « Perdu » doux pour l'autre.
   kind : win | lose | draw. Se ferme d'un toucher ou tout seul après quelques secondes. */
export function Outcome({ kind, title, sub, score, onClose, auto = 6000 }) {
  useEffect(() => { const t = setTimeout(onClose, auto); const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => { clearTimeout(t); removeEventListener('keydown', k); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={'outcome ' + kind} role="dialog" aria-live="assertive" aria-label={title} onClick={onClose}>
      <div className="oc-card" onClick={e => e.stopPropagation()}>
        <div className="oc-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--a': i * 30 + 'deg' }} />)}</div>
        <div className="oc-art" aria-hidden="true">
          {kind === 'win' ? (
            <svg viewBox="0 0 64 64" className="oc-trophy"><defs><linearGradient id="tg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffe27a" /><stop offset=".55" stopColor="#f5b301" /><stop offset="1" stopColor="#c98a00" /></linearGradient></defs>
              <path d="M18 8h28v10c0 9-6 16-14 16s-14-7-14-16z" fill="url(#tg)" /><path d="M18 12H9c0 8 4 12 10 13M46 12h9c0 8-4 12-10 13" fill="none" stroke="#f5b301" strokeWidth="4" strokeLinecap="round" />
              <rect x="28" y="33" width="8" height="10" fill="#e0a100" /><rect x="20" y="43" width="24" height="7" rx="2" fill="#c98a00" /><rect x="16" y="50" width="32" height="7" rx="3" fill="#8a5a00" />
              <path d="M27 14l3 4 5-7" fill="none" stroke="#fff8d6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".9" /></svg>
          ) : kind === 'lose' ? <span className="oc-emoji">🥀</span> : <span className="oc-emoji">🤝</span>}
        </div>
        <strong className="oc-title">{title}</strong>
        {score && <span className="oc-score">{score}</span>}
        {sub && <p>{sub}</p>}
        <button className="btn" onClick={onClose}>{kind === 'win' ? 'Trop fort !' : kind === 'lose' ? 'La prochaine sera la bonne' : 'Continuer'}</button>
      </div>
    </div>
  );
}

/* Statistiques de victoires entre les deux joueurs d'une partie (toutes leurs parties, ce jeu, cette partie) */
export function HeadToHead({ id, me, players, refresh }) {
  const [d, setD] = useState(null);
  useEffect(() => { api(`/games/${id}/h2h`).then(x => setD(x.h2h)).catch(() => {}); }, [id, refresh]);
  if (!d) return null;
  const i = d.players.indexOf(me.id), o = players.find(p => p.id !== me.id);
  const mine = k => (i === 1 ? [d[k][1], d[k][0]] : [d[k][0], d[k][1]]);
  const [aw, al] = mine('all'), [mw, ml] = mine('mode');
  const name = uid => (uid === me.id ? 'Toi' : players.find(p => p.id === uid)?.name || '—');
  return (
    <section className="h2h card fade">
      <h3 className="h3">Toi contre {o?.name || 'l\'autre'}</h3>
      <div className="h2h-row"><span><b>{mw}</b><small>victoires à ce jeu</small></span><em>–</em><span><b>{ml}</b><small>pour {o?.name}</small></span></div>
      <p className="small lv-center">Tous jeux confondus : {aw} – {al}{d.mode[2] ? ` · ${d.mode[2]} égalité${d.mode[2] > 1 ? 's' : ''} à ce jeu` : ''}</p>
      {d.rounds.length > 0 && <ol className="h2h-rounds">{d.rounds.map((r, k) => <li key={k} className={r.draw ? 'draw' : r.winner === me.id ? 'win' : 'lose'}><span>{r.round ? `Manche ${r.round}` : 'Partie'}</span><b>{r.draw ? 'Égalité' : `Victoire : ${name(r.winner)}`}</b>{r.detail?.matchWon && <small>match pour {name(r.detail.matchWon)}</small>}</li>)}</ol>}
    </section>
  );
}

/* Mes victoires : total, par jeu, face-à-face (manches des jeux classiques et parties en duel) */
export function ResultsCard({ r, title = 'Mes victoires' }) {
  const t = r.total, n = t.win + t.loss + t.draw;
  return (
    <section className="card results-card">
      <h2 className="h3">{title}</h2>
      {!n ? <p className="muted">Pas encore de manche ou de partie gagnée ou perdue : lance un Morpion, un Puissance 4 ou un duel !</p> : (
        <>
          <div className="wl"><span className="w"><b>{t.win}</b><small>victoires</small></span><span className="l"><b>{t.loss}</b><small>défaites</small></span><span><b>{t.draw}</b><small>égalités</small></span><span><b>{Math.round(100 * t.win / Math.max(1, t.win + t.loss))} %</b><small>de victoires</small></span></div>
          <h3 className="sect">Par jeu</h3>
          <ul className="wl-list">{r.byMode.map(x => <li key={x.mode}><GameChip mode={x.mode} /><span><b className="w">{x.win} V</b> · <b className="l">{x.loss} D</b>{x.draw ? ` · ${x.draw} N` : ''}</span></li>)}</ul>
          {r.vs?.length > 0 && <><h3 className="sect">Face-à-face</h3><ul className="wl-list">{r.vs.map(x => <li key={x.pseudo}><span><b>{x.prenom}</b> <small className="muted">@{x.pseudo}</small></span><span><b className="w">{x.win}</b> – <b className="l">{x.loss}</b></span></li>)}</ul></>}
        </>
      )}
    </section>
  );
}
