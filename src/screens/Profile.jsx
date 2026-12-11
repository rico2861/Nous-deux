import { useState } from 'react';
import { api, useToast, Avatar } from '../lib.jsx';

export default function Profile({ me, setMe, onLogout }) {
  const toast = useToast();
  const [f, setF] = useState({ prenom: me.prenom, nom: me.nom, city: me.city || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.prenom.trim() || !f.nom.trim()) return setErr('Le prénom et le nom sont obligatoires.');
    setBusy(true);
    try { const d = await api('/profile', { prenom: f.prenom.trim(), nom: f.nom.trim(), city: f.city.trim() }, 'PATCH'); setMe(d.user); toast('Profil enregistré'); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }
  async function resend() { try { await api('/auth/resend', {}); toast('Email de confirmation envoyé'); } catch (x) { toast(x.message, false); } }

  return (
    <>
      <div style={{ textAlign: 'center', margin: '10px 0 22px' }}>
        <Avatar id={me.id} name={me.prenom} size="lg" />
        <h1 className="title" style={{ marginTop: 16, marginBottom: 2 }}>{me.prenom} {me.nom}</h1>
        <p className="small" style={{ margin: 0 }}>{me.email}{me.role === 'admin' ? ' · administrateur' : ''}</p>
      </div>
      {!me.verified && (
        <div className="card" style={{ borderColor: 'var(--sun)', marginBottom: 16 }}>
          <b>Confirme ton email</b>
          <p className="small" style={{ margin: '4px 0 12px' }}>Clique le lien reçu à {me.email} pour recevoir tes invitations et tes résultats.</p>
          <button className="btn ghost sm" onClick={resend}>Renvoyer l'email</button>
        </div>
      )}
      <form className="card" onSubmit={save} noValidate>
        <h3>Mes informations</h3>
        <div className="two">
          <div><label className="lbl" htmlFor="pp">Prénom</label><input className="field" id="pp" maxLength={30} value={f.prenom} onChange={set('prenom')} /></div>
          <div><label className="lbl" htmlFor="pn">Nom</label><input className="field" id="pn" maxLength={40} value={f.nom} onChange={set('nom')} /></div>
        </div>
        <label className="lbl" htmlFor="pc">Ville</label>
        <input className="field" id="pc" maxLength={40} value={f.city} onChange={set('city')} />
        <p className="err">{err}</p>
        <button className="btn full" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      </form>
      <div className="row" style={{ marginTop: 18 }}><button className="btn ghost" onClick={onLogout}>Se déconnecter</button></div>
    </>
  );
}
