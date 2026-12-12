import { useState } from 'react';
import { api, useToast, Avatar, Icon } from '../lib.jsx';

export default function Profile({ me, setMe, onLogout }) {
  const toast = useToast();
  const admin = me.role === 'admin';
  const [f, setF] = useState({ prenom: me.prenom, nom: me.nom, city: me.city || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const changed = f.prenom !== me.prenom || f.nom !== me.nom || f.city !== (me.city || '');

  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.prenom.trim() || !f.nom.trim()) return setErr('Le prénom et le nom sont obligatoires.');
    setBusy(true);
    try { const d = await api('/profile', { prenom: f.prenom.trim(), nom: f.nom.trim(), city: f.city.trim() }, 'PATCH'); setMe(d.user); toast('Profil enregistré'); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <section className="profile-head card">
        <Avatar id={me.id} name={me.prenom} size="lg" />
        <div>
          <h1 className="h2">{me.prenom} {me.nom}</h1>
          <p className="muted">{me.email}</p>
          <span className={'badge ' + (admin ? 'live' : 'done')}>{admin ? 'Administrateur' : 'Joueur'}</span>
        </div>
      </section>

      <div className="two-col">
        <form className="card" onSubmit={save} noValidate>
          <h2 className="h3">Mes informations</h2>
          <p className="muted">Ton prénom est visible par les personnes avec qui tu joues.</p>
          <div className="two">
            <div><label className="lbl" htmlFor="pp">Prénom</label><input className="field" id="pp" maxLength={30} value={f.prenom} onChange={set('prenom')} /></div>
            <div><label className="lbl" htmlFor="pn">Nom</label><input className="field" id="pn" maxLength={40} value={f.nom} onChange={set('nom')} /></div>
          </div>
          <label className="lbl" htmlFor="pc">Ville</label>
          <input className="field" id="pc" maxLength={40} value={f.city} onChange={set('city')} placeholder="Facultatif" />
          {err && <p className="err">{err}</p>}
          <button className="btn full" style={{ marginTop: 16 }} disabled={busy || !changed}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </form>

        <div className="card">
          <h2 className="h3">Confidentialité et sécurité</h2>
          <ul className="checks">
            <li><Icon.shield />Ton mot de passe est chiffré : il n'est jamais stocké en clair.</li>
            <li><Icon.check />Rien n'est gardé dans ce navigateur après la fermeture de la fenêtre, sauf si tu as coché « Se souvenir de moi ».</li>
            <li><Icon.check />Tes réponses ne sont visibles que par les joueurs de tes parties et par l'administrateur.</li>
          </ul>
          <button className="btn ghost full" onClick={onLogout}><Icon.logout />Se déconnecter</button>
        </div>
      </div>
    </>
  );
}
