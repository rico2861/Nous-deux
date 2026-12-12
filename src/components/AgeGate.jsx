import { useEffect, useState } from 'react';
import { api, Icon } from '../lib.jsx';

// Confirmation de majorité avant un jeu « Coquin 18+ ». La confirmation est enregistrée par le serveur.
export default function AgeGate({ onDone, onCancel }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { const k = e => { if (e.key === 'Escape') onCancel(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onCancel]);
  async function confirm() {
    setBusy(true); setErr('');
    try { const d = await api('/profile/adult', { confirm: true }); onDone(d.user); }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <div className="modal-back" onClick={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="age-title">
        <div className="modal-art" style={{ background: 'linear-gradient(150deg,#be123c,#7c3aed)' }}><span className="game-ic xl"><Icon.flame /></span></div>
        <div className="modal-body">
          <span className="tag">Coquin 18+</span>
          <h2 id="age-title" className="h2">Réservé aux adultes</h2>
          <p className="muted" style={{ marginTop: 6 }}>Ces jeux contiennent des questions séduisantes, destinées à des adultes consentants. Rien d'explicite, mais ça peut faire rougir.</p>
          <label className="chk" style={{ color: 'var(--ink)', fontWeight: 700 }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>J'ai 18 ans ou plus et je choisis de voir ces jeux.</span></label>
          {err && <p className="err">{err}</p>}
          <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={onCancel}>Annuler</button>
            <button className="btn" disabled={!ok || busy} onClick={confirm}>{busy ? 'Un instant…' : 'Confirmer'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
