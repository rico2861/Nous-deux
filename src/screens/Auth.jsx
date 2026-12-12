import { useEffect, useState } from 'react';
import { api, greet, burst, useToast, Avatar, artOf } from '../lib.jsx';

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

const Heart = props => <svg viewBox="0 0 24 24" aria-hidden="true" {...props}><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg>;

export default function Auth({ invite, resetToken, offline, onDone }) {
  const toast = useToast();
  const [tab, setTab] = useState(resetToken ? 'reset' : invite ? 'register' : 'login');
  const [f, setF] = useState({ prenom: '', email: '', password: '', remember: false });
  const [err, setErr] = useState(offline ? 'Le serveur ne répond pas. Vérifie ta connexion internet.' : '');
  const [busy, setBusy] = useState(false);
  const [inv, setInv] = useState(null); // aperçu de l'invitation : qui invite, à quel jeu
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const go = t => { setTab(t); setErr(''); };
  const s = strength(f.password);

  useEffect(() => { if (invite) api(`/games/${invite}/preview`).then(setInv).catch(() => {}); }, [invite]);

  async function submit(e) {
    e.preventDefault(); setErr('');
    const email = f.email.trim();
    try {
      if (tab === 'register') {
        if (!f.prenom.trim()) return setErr('Comment tu t\'appelles ?');
        if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Cet email ne semble pas valide.');
        if (f.password.length < 8) return setErr('Choisis un mot de passe d\'au moins 8 caractères.');
        setBusy(true);
        const d = await api('/auth/register', { prenom: f.prenom.trim(), email, password: f.password, consent: true, remember: f.remember });
        burst(60); toast(`Bienvenue ${d.user.prenom} !`); onDone(d.user);
      } else if (tab === 'login') {
        if (!email || !f.password) return setErr('Écris ton email et ton mot de passe.');
        setBusy(true);
        const d = await api('/auth/login', { email, password: f.password, remember: f.remember });
        toast(d.user.role === 'admin' ? 'Connecté en tant qu\'administrateur' : `${greet()} ${d.user.prenom} !`); onDone(d.user);
      } else if (tab === 'forgot') {
        if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Écris l\'email de ton compte.');
        setBusy(true);
        await api('/auth/forgot', { email });
        toast('Si un compte existe avec cet email, un lien vient de partir.'); go('login');
      } else if (tab === 'reset') {
        if (f.password.length < 8) return setErr('Au moins 8 caractères.');
        setBusy(true);
        const d = await api('/auth/reset', { token: resetToken, password: f.password });
        toast('Mot de passe changé'); onDone(d.user);
      }
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }

  const titles = {
    login: [`${greet()} !`, 'Content de te revoir. Connecte-toi pour retrouver tes parties.'],
    register: [inv && inv.status !== 'done' ? `Rejoins ${inv.hostName}` : 'Bienvenue sur Nous deux', 'Trois infos et c\'est parti. Gratuit, en 30 secondes.'],
    forgot: ['Mot de passe oublié', 'On t\'envoie un lien pour en choisir un nouveau.'],
    reset: ['Nouveau mot de passe', 'Choisis un mot de passe que tu retiendras.'],
  };

  return (
    <div className="auth2">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />

      <section className="showcase" aria-hidden="true">
        <div className="side-brand"><span className="logo-mark light"><Heart /></span><span className="wordmark">Nous deux</span></div>
        <h1>Les jeux qui rapprochent les couples.</h1>
        <p>Répondez chacun sur votre téléphone, découvrez vos réponses ensemble, et voyez à quel point vous vous connaissez.</p>
        <div className="floaters">
          {[['q25', '25 questions', 'Devine son mot secret'], ['fid', 'Test de fidélité', 'Que ferait-il, que ferait-elle ?'], ['know', 'Tu me connais ?', 'Qui connaît le mieux l\'autre ?']].map(([id, t, d], k) => (
            <div key={id} className={'floater f' + k}><span style={{ background: artOf(id) }} />{t}<small>{d}</small></div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-brand"><span className="logo-mark"><Heart /></span><span className="brand">Nous deux</span></div>

        {inv && tab !== 'reset' && (
          <div className="invite-card fade">
            <Avatar id={inv.hostName} name={inv.hostName} />
            <div>{inv.status === 'done' ? <><b>Cette partie est terminée</b><span>{inv.title} · code {inv.id} · tu peux quand même créer ton compte et jouer</span></>
              : inv.max && inv.players >= inv.max ? <><b>Cette partie est complète</b><span>{inv.title} · {inv.players}/{inv.max} joueurs</span></>
              : <><b>{inv.hostName} t'invite à jouer</b><span>{inv.title} · code {inv.id}</span></>}</div>
          </div>
        )}

        <h2 className="h1 auth-title">{titles[tab][0]}</h2>
        <p className="muted auth-sub">{titles[tab][1]}</p>

        <form onSubmit={submit} noValidate className="auth-form">
          {tab === 'register' && <>
            <label className="lbl" htmlFor="pre">Ton prénom</label>
            <input className="field" id="pre" maxLength={30} autoComplete="given-name" placeholder="Sarah" value={f.prenom} onChange={set('prenom')} />
          </>}
          {tab !== 'reset' && <>
            <label className="lbl" htmlFor="email">Email</label>
            <input className="field" id="email" type="email" inputMode="email" autoComplete={tab === 'register' ? 'off' : 'email'} maxLength={200} placeholder="toi@exemple.com" value={f.email} onChange={set('email')} />
          </>}
          {tab !== 'forgot' && <>
            <div className="lbl-row"><label className="lbl" htmlFor="pw">{tab === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}</label>{tab === 'login' && <button type="button" className="link sm" onClick={() => go('forgot')}>Oublié ?</button>}</div>
            <Password id="pw" value={f.password} onChange={set('password')} placeholder={tab === 'login' ? 'Ton mot de passe' : 'Au moins 8 caractères'} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} />
            {tab !== 'login' && f.password && <div className="meter-row"><div className="meter" aria-hidden="true"><i style={{ width: s * 25 + '%', background: ['#e5484d', '#e5484d', '#f5a524', '#3cb371', '#23845a'][s] }} /></div><span>{['Trop court', 'Faible', 'Correct', 'Solide', 'Excellent'][s]}</span></div>}
          </>}
          {(tab === 'login' || tab === 'register') && (
            <label className="switch"><input type="checkbox" checked={f.remember} onChange={set('remember')} /><span className="track" aria-hidden="true" /><span>Rester connecté sur cet appareil</span></label>
          )}
          <p className="err" role="alert">{err}</p>
          <button className="btn full big" disabled={busy}>{busy ? 'Un instant…' : { login: 'Se connecter', register: inv ? 'Créer mon compte et jouer' : 'Créer mon compte', forgot: 'Recevoir le lien', reset: 'Enregistrer' }[tab]}</button>
          {tab === 'register' && <p className="fine">En continuant, tu acceptes que tes réponses soient visibles par les personnes avec qui tu joues et par l'administrateur du site.</p>}
        </form>

        <p className="switch-line">
          {tab === 'login' && <>Pas encore de compte ? <button className="link" onClick={() => go('register')}>Créer un compte</button></>}
          {tab === 'register' && <>Déjà un compte ? <button className="link" onClick={() => go('login')}>Se connecter</button></>}
          {tab === 'forgot' && <button className="link" onClick={() => go('login')}>Retour à la connexion</button>}
        </p>
        <p className="secure"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /><rect x="4.5" y="10" width="15" height="11" rx="3" fill="currentColor" /></svg>Connexion sécurisée · Mot de passe chiffré, jamais stocké en clair</p>
      </section>
    </div>
  );
}
