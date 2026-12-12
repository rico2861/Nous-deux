import { useState } from 'react';
import { api, Icon } from '../lib.jsx';
import Modal from './Modal.jsx';

// Confirmation de majorité avant un jeu « Coquin 18+ ». La confirmation est enregistrée par le serveur.
export default function AgeGate({ onDone, onCancel }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function confirm() {
    setBusy(true); setErr('');
    try { const d = await api('/profile/adult', { confirm: true }); onDone(d.user); }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal onClose={onCancel} labelledBy="age-title" art={{ bg: 'linear-gradient(150deg,#be123c,#7c3aed)', icon: <span className="game-ic xl"><Icon.flame /></span> }}
      footer={<>
        <button className="btn ghost" onClick={onCancel}>Annuler</button>
        <button className="btn" disabled={!ok || busy} onClick={confirm}>{busy ? 'Un instant…' : 'Confirmer'}</button>
      </>}>
          <span className="tag">Coquin 18+</span>
          <h2 id="age-title" className="h2">Réservé aux adultes</h2>
          <p className="muted" style={{ marginTop: 6 }}>Ces jeux contiennent des questions séduisantes, destinées à des adultes consentants. Rien d'explicite, mais ça peut faire rougir.</p>
          <label className="chk" style={{ color: 'var(--ink)', fontWeight: 700 }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>J'ai 18 ans ou plus et je choisis de voir ces jeux.</span></label>
          {err && <p className="err">{err}</p>}
    </Modal>
  );
}
