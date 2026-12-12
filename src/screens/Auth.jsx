import { useState } from 'react';
import { api, greet, burst, useToast } from '../lib.jsx';

function strength(p) { let s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++; return Math.min(4, s); }

export function Password({ id, value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input className="field" id={id} type={show ? 'text' : 'password'} maxLength={128} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} />
      <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Cacher le mot de passe' : 'Afficher le mot de passe'}>{show ? 'Cacher' : 'Voir'}</button>
    </div>
  );
}

export default function Auth({ invite, resetToken, offline, onDone }) {
  const toast = useToast();
  const [tab, setTab] = useState(resetToken ? 'reset' : invite ? 'register' : 'login');
  const [f, setF] = useState({ prenom: '', nom: '', email: '', password: '', password2: '', city: '', consent: false, remember: false });
  const [err, setErr] = useState(offline ? 'Le serveur ne répond pas. Vérifie ta connexion internet.' : '');
  const [busy, setBusy] = useState(false);
  const set = k => v => setF(x => ({ ...x, [k]: typeof v === 'object' && v?.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v }));
  const go = t => { setTab(t); setErr(''); };
  const s = strength(f.password);

  async function submit(e) {
    e.preventDefault(); setErr('');
    try {
      if (tab === 'register') {
        if (!f.prenom.trim() || !f.nom.trim()) return setErr('Écris ton prénom et ton nom.');
        if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('Écris un email valide.');
        if (f.password.length < 8) return setErr('Le mot de passe doit faire au moins 8 caractères.');
        if (f.password !== f.password2) return setErr('Les deux mots de passe ne sont pas identiques.');
        if (!f.consent) return setErr('Coche la case pour continuer.');
        setBusy(true);
        const d = await api('/auth/register', { prenom: f.prenom.trim(), nom: f.nom.trim(), email: f.email.trim(), password: f.password, city: f.city.trim(), consent: true, remember: f.remember });
        burst(50); toast(`Bienvenue ${d.user.prenom} ! Ton compte est prêt.`);
        onDone(d.user);
      } else if (tab === 'login') {
        if (!f.email.trim() || !f.password) return setErr('Écris ton email et ton mot de passe.');
        setBusy(true);
        const d = await api('/auth/login', { email: f.email.trim(), password: f.password, remember: f.remember });
        toast(d.user.role === 'admin' ? 'Connecté en tant qu\'administrateur' : `${greet()} ${d.user.prenom} !`);
        onDone(d.user);
      } else if (tab === 'forgot') {
        setBusy(true);
        await api('/auth/forgot', { email: f.email.trim() });
        toast('Si un compte existe avec cet email, le lien vient d\'être envoyé.'); go('login');
      } else if (tab === 'reset') {
        if (f.password.length < 8) return setErr('Au moins 8 caractères.');
        if (f.password !== f.password2) return setErr('Les deux mots de passe ne sont pas identiques.');
        setBusy(true);
        const d = await api('/auth/reset', { token: resetToken, password: f.password });
        toast('Mot de passe changé'); onDone(d.user);
      }
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <div className="cover">
        <div className="side-brand"><span className="logo-mark light"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg></span></div>
        <h1>Nous deux</h1>
        <p>Le jeu des couples complices. Répondez chacun de votre côté, comparez vos réponses et découvrez ce qui vous rapproche.</p>
        <ul className="cover-points"><li>11 jeux : fidélité, complicité, 36 questions…</li><li>Chacun joue sur son téléphone, en direct</li><li>Score et analyse de votre relation</li></ul>
        <svg className="cover-heart" viewBox="0 0 120 110" aria-hidden="true"><path d="M60 100C20 72 6 50 12 30 18 10 44 6 60 28 76 6 102 10 108 30c6 20-8 42-48 70z" fill="#fff" /></svg>
      </div>
      <div className="sheet fade">
        {invite && tab !== 'reset' && <div className="invite-note">Tu es invité(e) à la partie {invite}. Connecte-toi ou crée ton compte : tu entreras directement dans le jeu.</div>}
        {(tab === 'login' || tab === 'register') && (
          <div className="seg" role="group" aria-label="Connexion ou inscription">
            <button type="button" aria-pressed={tab === 'login'} onClick={() => go('login')}>Se connecter</button>
            <button type="button" aria-pressed={tab === 'register'} onClick={() => go('register')}>Créer un compte</button>
          </div>
        )}
        <form onSubmit={submit} noValidate>
          {tab === 'login' && <>
            <h2 className="title" style={{ marginTop: 20 }}>{greet()} !</h2>
            <p className="muted" style={{ marginTop: -6 }}>Connecte-toi pour retrouver tes parties.</p>
            <label className="lbl" htmlFor="email">Email</label>
            <input className="field" id="email" type="email" autoComplete="email" maxLength={200} value={f.email} onChange={set('email')} />
            <label className="lbl" htmlFor="pw">Mot de passe</label>
            <Password id="pw" value={f.password} onChange={set('password')} placeholder="Ton mot de passe" autoComplete="current-password" />
          </>}
          {tab === 'register' && <>
            <h2 className="title" style={{ marginTop: 20 }}>Crée ton compte</h2>
            <p className="muted" style={{ marginTop: -6 }}>Gratuit, en moins d'une minute.</p>
            <div className="two">
              <div><label className="lbl" htmlFor="pre">Prénom</label><input className="field" id="pre" maxLength={30} autoComplete="given-name" placeholder="Sarah" value={f.prenom} onChange={set('prenom')} /></div>
              <div><label className="lbl" htmlFor="nom">Nom</label><input className="field" id="nom" maxLength={40} autoComplete="family-name" placeholder="Joseph" value={f.nom} onChange={set('nom')} /></div>
            </div>
            <label className="lbl" htmlFor="email">Email</label>
            <input className="field" id="email" type="email" autoComplete="off" maxLength={200} placeholder="sarah@exemple.com" value={f.email} onChange={set('email')} />
            <label className="lbl" htmlFor="pw">Mot de passe</label>
            <Password id="pw" value={f.password} onChange={set('password')} placeholder="Au moins 8 caractères" autoComplete="new-password" />
            <div className="meter" aria-hidden="true"><i style={{ width: s * 25 + '%', background: ['#e5484d', '#e5484d', '#f5a524', '#3cb371', '#2f7a57'][s] }} /></div>
            <p className="small" style={{ margin: '4px 0 0' }}>{f.password ? ['Trop faible', 'Faible', 'Correct', 'Solide', 'Excellent'][s] : ' '}</p>
            <label className="lbl" htmlFor="pw2">Confirme le mot de passe</label>
            <Password id="pw2" value={f.password2} onChange={set('password2')} placeholder="Encore une fois" autoComplete="new-password" />
            <label className="lbl" htmlFor="city">Ville (facultatif)</label>
            <input className="field" id="city" maxLength={40} placeholder="Port-au-Prince" value={f.city} onChange={set('city')} />
            <label className="chk"><input type="checkbox" checked={f.consent} onChange={set('consent')} /><span>J'accepte que mes réponses soient visibles par les joueurs de mes parties et par l'administrateur du site.</span></label>
          </>}
          {tab === 'forgot' && <>
            <h2 className="title" style={{ marginTop: 6 }}>Mot de passe oublié</h2>
            <p>Écris ton email : on t'envoie un lien pour choisir un nouveau mot de passe.</p>
            <label className="lbl" htmlFor="email">Email</label>
            <input className="field" id="email" type="email" autoComplete="email" maxLength={200} value={f.email} onChange={set('email')} />
          </>}
          {tab === 'reset' && <>
            <h2 className="title" style={{ marginTop: 6 }}>Nouveau mot de passe</h2>
            <label className="lbl" htmlFor="pw">Nouveau mot de passe</label>
            <Password id="pw" value={f.password} onChange={set('password')} placeholder="Au moins 8 caractères" autoComplete="new-password" />
            <label className="lbl" htmlFor="pw2">Confirme</label>
            <Password id="pw2" value={f.password2} onChange={set('password2')} placeholder="Encore une fois" autoComplete="new-password" />
          </>}
          {(tab === 'login' || tab === 'register') && <label className="chk remember"><input type="checkbox" checked={f.remember} onChange={set('remember')} /><span>Se souvenir de moi sur cet appareil</span></label>}
          <p className="err" role="alert">{err}</p>
          <button className="btn full" disabled={busy}>{busy ? 'Un instant…' : { login: 'Se connecter', register: 'Créer mon compte', forgot: 'Recevoir le lien', reset: 'Enregistrer' }[tab]}</button>
          {tab === 'login' && <p style={{ textAlign: 'center' }}><button type="button" className="link" onClick={() => go('forgot')}>Mot de passe oublié ?</button></p>}
          {tab === 'forgot' && <p style={{ textAlign: 'center' }}><button type="button" className="link" onClick={() => go('login')}>Retour à la connexion</button></p>}
        </form>
        <p className="secure"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /><rect x="4.5" y="10" width="15" height="11" rx="3" fill="currentColor" /></svg>Connexion sécurisée · Mot de passe chiffré, jamais stocké en clair</p>
      </div>
    </div>
  );
}
