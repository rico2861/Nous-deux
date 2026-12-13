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
        {sent ? <p className="muted">Merci pour ton avis {liked ? '💚' : '🙏'} : il aide à améliorer Nous deux.</p> : (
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
      <ul className="trophies">{(compact ? got : trophies).map(t => <li key={t.id} className={t.at ? 'on' : ''} title={t.d}><span>{t.at ? '🏆' : '🔒'}</span><b>{t.t}</b><small>{t.at ? new Date(t.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : t.d}</small></li>)}</ul>
      {compact && !got.length && <p className="small">Aucun trophée pour l'instant.</p>}
    </section>
  );
}

export const GameChip = ({ mode, n }) => MODE[mode] ? <span className="game-chip"><span className="mini-ic" style={{ background: artOf(mode) }}><GameIcon mode={mode} /></span>{MODE[mode].t}{n != null ? <small> · {n}</small> : null}</span> : null;
export { Avatar, Icon };
